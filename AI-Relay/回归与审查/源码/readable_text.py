"""Local read-only report/preview. Formatting never changes the payload or follows links."""
from bisect import bisect_right
import re

from studio_theme import Qt, QApplication, label, btn, frame, icon
from PySide6.QtCore import QEvent, QTimer
from PySide6.QtGui import QColor, QKeySequence, QShortcut, QTextCursor, QTextOption
from PySide6.QtWidgets import QLineEdit, QPlainTextEdit, QTextEdit, QVBoxLayout, QWidget


# Only style visible blocks. All offsets below refer to the unmodified text.
_TOKENS = re.compile(
    r'(?P<level>(?<!\w)P[0-3](?!\w))'
    r'|(?P<bad>已取消|未发送|超时|部分失败|失败|覆盖不完整|结果已过期|未确认覆盖)'
    r'|(?P<good>覆盖完整|已通过|已修复)'
    r'|(?P<note>(?:触发条件|根因|影响|证据|建议|修复建议|最小修复|验证方法|来源|线路|实际回报型号)[：:]'
    r'|未回报实际型号|未提供|审查响应模型|回报 |"(?:path|status|patch|rules|patches|file)"\s*:)'
    r'|(?P<code>`[^`\n]{1,120}`)'
    r'|(?P<file>(?<![\w.@-])(?:[a-zA-Z]:[\\/]|[\\/]{1,2})?(?:[\w.@+~()-]+[\\/])+[\w.@+()~-]+(?::\d+){0,2}'
    r'|(?<![\w.-])[\w.-]+\.[a-zA-Z]\w{0,11}\b(?::\d+){0,2})'
)
_SOURCE = re.compile(r'^.{1,180}?(?=  (?:可审 |回报 |未回报实际型号|第 \d+ 批|P[0-3] ))')
_PATH = re.compile(r'^(?:P[0-3]  [^\n]{1,32}  #[\w-]+  (.+?:\d+)  |(.+?:\d+)    P[0-3])'
                   r'|"path"\s*:\s*"([^"\n]+)"')
_HEADINGS = {'问题与复验跟踪', '行为变化', '未覆盖文件'}
_LIGHT = dict(title=('#143761', '#e8eff9'), source=('#006655', '#e6f6f1'),
              file=('#154eaa', '#e8f1ff'), code=('#663892', '#f4edfb'),
              note=('#505073', '#f0eff9'), bad=('#9c440c', '#fff1df'), good=('#136844', '#e6f6e9'),
              P0=('#a51832', '#ffe1e7'), P1=('#9d370b', '#ffe8d7'),
              P2=('#745204', '#fff1c4'), P3=('#164e91', '#dfedff'))
_DARK = dict(title=('#e6efff', '#344662'), source=('#a1eddd', '#17423f'),
             file=('#bcd9ff', '#203f65'), code=('#ddc0ff', '#432e58'),
             note=('#d8d1ff', '#393653'), bad=('#ffd3a3', '#64381c'), good=('#9cf4bf', '#204333'),
             P0=('#ffbccb', '#652539'), P1=('#ffc4a1', '#613522'),
             P2=('#ffe18c', '#584621'), P3=('#c7deff', '#243f62'))


def spans(text):
    if text in _HEADINGS or text.startswith('OCR 本地选取范围'):
        yield 0, len(text), 'title'
        return
    source = _SOURCE.match(text)
    if source:
        yield 0, source.end(), 'source'
    for m in _TOKENS.finditer(text):
        if m[0] == 'critical/high/medium/low':
            continue
        yield m.start(), m.end(), m[0] if m.lastgroup == 'level' else m.lastgroup
    # The report and serialized patch can carry spaces and punctuation in paths.
    for m in _PATH.finditer(text):
        yield m.start(m.lastindex), m.end(m.lastindex), 'file'


def qt_length(text):
    """QTextCursor counts UTF-16 units; a CRLF becomes a single paragraph break."""
    return len(text.replace('\r\n', '\n').encode('utf-16-le', 'surrogatepass')) // 2


def pages(text):
    # A single unbroken JSON/diff block can cost seconds in the Qt line breaker.
    if len(text) <= 49152 and (len(text) <= 12288 or max(map(len, text.split('\n'))) <= 12288):
        return [0]
    start = 0
    offsets = [0]
    while len(text) - start > 8192:
        cut = text.rfind('\n', start + 6144, start + 8192)
        start = cut+1 if cut >= 0 else start+8192
        if text[start-1:start+1] == '\r\n':
            start += 1
        offsets.append(start)
    return offsets


class ReadingPane(QWidget):
    """Plain text only, with explicit full-copy and cross-page literal search."""
    def __init__(self, title, editor=None, *, copy_label='复制原文'):
        super().__init__()
        self.copy_label = copy_label
        self.source = ''
        self.offsets = [0]
        self.page = 0
        self.hit = None
        self._visible = None
        self.editor = editor or QPlainTextEdit()
        self.editor.setAccessibleName(title)
        self.editor.setReadOnly(True)
        self.editor.setUndoRedoEnabled(False)
        self.editor.setWordWrapMode(QTextOption.WrapAtWordBoundaryOrAnywhere)
        self.editor.setTabChangesFocus(True)
        self.setFocusProxy(self.editor)
        box = QVBoxLayout(self)
        box.setContentsMargins(0, 0, 0, 0)
        box.setSpacing(0)
        bar, row = frame('readingBar', margin=(12, 3, 10, 3), gap=4)
        box.addWidget(bar)
        box.addWidget(self.editor, 1)
        self.title = label(title)
        row.addWidget(self.title)
        self.back = btn('', lambda: self.jump(self.page-1), 'left', 'flat', '上一段')
        self.info = label('')
        self.forward = btn('', lambda: self.jump(self.page+1), 'right', 'flat', '下一段')
        for w in (self.back, self.info, self.forward):
            row.addWidget(w)
            w.hide()
        row.addStretch()
        self.query = QLineEdit()
        self.query.setAccessibleName('在完整原文中查找')
        self.query.setPlaceholderText('查找原文  '+QKeySequence(QKeySequence.Find).toString(QKeySequence.NativeText))
        self.query.setToolTip('精确查找 · Enter 下一处，Shift+Enter 上一处，Esc 退出')
        self.query.setClearButtonEnabled(True)
        self.query.setMaxLength(512)
        self.query.setMaximumWidth(208)
        self.query.installEventFilter(self)
        self.query.textChanged.connect(self.reset_search)
        row.addWidget(self.query, 2)
        self.previous = btn('', lambda: self.find(True), 'up', 'flat', '上一处 (Shift+Enter)')
        self.next = btn('', self.find, 'down', 'flat', '下一处 (Enter)')
        self.copy = btn(self.copy_label, self.copy_all, 'copy', 'accent', '复制当前视图的全部内容，含所有分段')
        for w in (self.previous, self.next, self.copy):
            row.addWidget(w)
        for w in (self.back, self.forward, self.previous, self.next, self.copy):
            w.setAccessibleName(w.toolTip())
            w.setAutoDefault(False)
        self.no_match = label('未找到')
        self.no_match.setStyleSheet('color:#ac4423;background:#fff2df;padding:3px;border-radius:4px')
        self.no_match.hide()
        row.insertWidget(row.indexOf(self.query), self.no_match)
        self.timer = QTimer(self, singleShot=True, interval=1400)
        self.timer.timeout.connect(lambda: self.copy.setText(self.copy_label))
        self.search = QShortcut(QKeySequence.Find, self)
        self.search.setContext(Qt.WindowShortcut)
        self.search.activated.connect(self.focus_search)
        # Never alter QTextDocument selections during Qt's block replacement.
        self.paint = QTimer(self, singleShot=True, interval=0)
        self.paint.timeout.connect(self.highlight)
        self.editor.updateRequest.connect(lambda *_: self.paint.start())
        dark = QApplication.palette().window().color().lightness() < 128
        self.tones = _DARK if dark else _LIGHT
        bg, panel, fg, edge = ('#1c2636', '#243246', '#ecf1fa', '#394a60') if dark else (
            '#ffffff', '#f7f9fc', '#22384b', '#e6edf3')
        self.setStyleSheet(f"""
            QFrame#readingBar {{ background:{panel}; border-bottom:1px solid {edge}; }}
            QFrame#readingBar QLabel {{ color:{fg};font-size:12px; }}
            QPlainTextEdit {{ background:{bg};color:{fg};border:0;padding:8px 12px;font-size:14px;
                font-family:"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif;
                selection-color:#fff;selection-background-color:#087568; }}
            QLineEdit {{ min-height:25px;background:{bg};color:{fg};border:1px solid {edge}; }}
            QLineEdit:focus {{ border-color:#087e70; }}
            QPushButton:focus {{ border:1px solid #087e70; }}
        """)
        if dark:
            for w, code in ((self.back, 'left'), (self.forward, 'right'), (self.previous, 'up'),
                            (self.next, 'down'), (self.copy, 'copy')):
                w.setIcon(icon(code, '#bde9df'))
            self.setStyleSheet(self.styleSheet()+'''
                QPushButton#accent {color:#acf3e1;}
                QPushButton#flat:hover, QPushButton#accent:hover {background:#344662;}
            ''')
        self.title.setStyleSheet('font-weight:bold')
        self.reset_search()

    def toPlainText(self):
        return self.source

    def clear(self):
        self.setPlainText('')

    def setPlainText(self, text):
        self.source = text
        self.offsets = pages(text)
        self.query.clear()
        self.copy.setEnabled(bool(text))
        self.copy.setText(self.copy_label)
        self.jump(0)

    def jump(self, page, through=0):
        if not 0 <= page < len(self.offsets):
            return
        self.page, self._visible = page, None
        count = len(self.offsets)
        for w in (self.back, self.info, self.forward):
            w.setVisible(count > 1)
        self.info.setText(f'第 {page+1}/{count} 段')
        self.back.setEnabled(page > 0)
        self.forward.setEnabled(page+1 < count)
        end = self.offsets[page+1] if page+1 < count else len(self.source)
        self.editor.setExtraSelections([])
        self.editor.setPlainText(self.source[self.offsets[page]:max(end, through)])
        self.hit = None
        self._visible = None
        self.paint.start()

    def highlight(self, *_):
        if not self.isVisible():
            return
        edit = self.editor
        first = edit.firstVisibleBlock()
        rect = edit.viewport().rect()
        top = edit.cursorForPosition(rect.topLeft()).position()
        end = edit.cursorForPosition(rect.bottomRight())
        last = end.blockNumber()
        visible = (top, end.position())
        if self._visible == visible:
            return
        self._visible = visible
        picks = []
        block = first
        while block.isValid() and block.blockNumber() <= last:
            text = block.text()
            for a, b, kind in spans(text):
                start = block.position() + qt_length(text[:a])
                if start > end.position() or start + qt_length(text[a:b]) < top:
                    continue
                item = QTextEdit.ExtraSelection()
                item.cursor = QTextCursor(block)
                item.cursor.setPosition(start)
                item.cursor.setPosition(start+qt_length(text[a:b]), QTextCursor.KeepAnchor)
                fg, bg = self.tones[kind]
                item.format.setForeground(QColor(fg))
                item.format.setBackground(QColor(bg))
                picks.append(item)
                if len(picks) >= 300:
                    break
            if len(picks) >= 300:
                break
            block = block.next()
        edit.setExtraSelections(picks)

    def copy_all(self):
        QApplication.clipboard().setText(self.source)
        self.copy.setText('复制成功')
        self.timer.start()

    def focus_search(self):
        self.query.setFocus()
        self.query.selectAll()

    def reset_search(self):
        self.hit = None
        self.no_match.hide()
        for w in (self.previous, self.next):
            w.setEnabled(bool(self.query.text()))

    def eventFilter(self, obj, event):
        if obj is self.query and event.type() == QEvent.KeyPress:
            if event.key() in (Qt.Key_Return, Qt.Key_Enter):
                self.find(bool(event.modifiers() & Qt.ShiftModifier))
                return True
            if event.key() == Qt.Key_Escape:
                self.query.clear()
                self.editor.setFocus()
                return True
        return super().eventFilter(obj, event)

    def find(self, backwards=False):
        needle = self.query.text()
        if not needle:
            return
        start = self.offsets[self.page]
        if backwards:
            end = self.hit if self.hit is not None else start
            pos = self.source.rfind(needle, 0, end)
            if pos < 0:
                pos = self.source.rfind(needle)
        else:
            begin = self.hit+len(needle) if self.hit is not None else start
            pos = self.source.find(needle, begin)
            if pos < 0:
                pos = self.source.find(needle)
        if pos < 0:
            self.no_match.show()
            return
        page = bisect_right(self.offsets, pos) - 1
        if page != self.page or (page+1 < len(self.offsets) and pos+len(needle) > self.offsets[page+1]):
            self.jump(page, pos+len(needle))
        self.hit = pos
        cursor = self.editor.textCursor()
        offset = qt_length(self.source[self.offsets[page]:pos])
        cursor.setPosition(offset)
        cursor.setPosition(offset + qt_length(needle), QTextCursor.KeepAnchor)
        self.editor.setTextCursor(cursor)
        self.editor.ensureCursorVisible()
