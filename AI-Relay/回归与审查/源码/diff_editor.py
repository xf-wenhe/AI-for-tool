"""Local comparison. The draft never becomes a review payload or changes Git's index."""
from dataclasses import dataclass
from difflib import SequenceMatcher
from hashlib import sha256
import os
from pathlib import Path
import re
import stat
import tempfile

from studio_theme import Qt, label, btn, frame
from PySide6.QtCore import QPoint, Signal
from PySide6.QtGui import QColor, QTextCharFormat, QTextFormat, QTextCursor, QKeySequence, QShortcut
from PySide6.QtWidgets import (QDialog, QHBoxLayout, QVBoxLayout, QPlainTextEdit,
                               QStackedWidget, QSplitter, QTextEdit, QMessageBox, QSizePolicy)
from jobs import git, scan, snapshot
from review_scope import Changes, _linked, _safe, _SENSITIVE
from reviews import SECRET, patch_problem
from change_browser import DiffColors


_MAX = 192 * 1024
_CONFLICT = '文件、分支或暂存区已变化，未覆盖。请复制所需草稿，关闭并刷新后重新比较。'
_BOM = b'\xef\xbb\xbf'
_HASH = re.compile(r'(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})')
_HEADER = re.compile(r'^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@')


def _plain(text):
    # Qt converts paragraph separators to newlines. Never round-trip these silently.
    return (not re.search(r'[\x00-\x08\x0b-\x1f\x7f\x85\u2028\u2029\ud800-\udfff\ufdd0\ufdd1\ufffd\ufeff]', text)
            and not SECRET.search(text) and text.count('\n') <= 3500
            and all(len(line) <= 4096 for line in text.split('\n')))


def _decode(data):
    bom = data.startswith(_BOM)
    raw = data[3:] if bom else data
    text = raw.decode('utf8')
    eol = '\r\n' if '\r\n' in text else '\n'
    normalized = text.replace(eol, '\n')
    if not _plain(normalized) or normalized.replace('\n', eol) != text:
        raise ValueError('文件包含敏感、混合换行或不支持的内容')
    return normalized, eol, bom


def _safe_name(path):
    return (_safe(path) and not _SENSITIVE.search(path)
            and not any(p.endswith((' ', '.')) or p.casefold() in ('.netrc', '.npmrc', '.pypirc')
                        for p in path.split('/')))


def _absolute(root, path):
    if not _safe_name(path):
        raise ValueError('敏感或不安全的文件路径')
    file = root / path
    if not root.is_absolute() or root.resolve(strict=True) != root or _linked(root):
        raise ValueError('项目路径已变更')
    folder = root
    for part in path.split('/')[:-1]:
        folder /= part
        if not folder.exists() and not folder.is_symlink():
            break  # A deleted directory can still have a read-only Git patch.
        if not folder.is_dir() or _linked(folder):
            raise ValueError('文件目录不是本地普通目录')
    if file.is_symlink() or (file.exists() and (_linked(file) or not stat.S_ISREG(file.lstat().st_mode))):
        raise ValueError('只支持本地普通文件')
    if file.resolve() != file or not file.is_relative_to(root):
        raise ValueError('文件路径不可验证')
    return file


def _stamp(st):
    # Windows fstat and path.stat report different ctime semantics on Python 3.13.
    changed = getattr(st, 'st_birthtime_ns', None) if os.name == 'nt' else st.st_ctime_ns
    return (st.st_dev, st.st_ino, st.st_mode, st.st_size, st.st_mtime_ns, changed)


def _proof(st):
    # Only compare timestamps with the same API: fstat→fstat or lstat→lstat.
    return (*_stamp(st), st.st_ctime_ns, st.st_nlink)


def _read(root, path):
    target = _absolute(root, path)
    item = target.lstat()
    if item.st_nlink != 1 or item.st_size > _MAX or not stat.S_ISREG(item.st_mode):
        raise ValueError('不支持链接或超大文件')
    flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
    with os.fdopen(os.open(target, flags), 'rb') as handle:
        opened = os.fstat(handle.fileno())
        if _stamp(opened) != _stamp(item) or opened.st_nlink != 1:
            raise ValueError(_CONFLICT)
        data = handle.read(_MAX + 1)
        if (len(data) != item.st_size or _proof(os.fstat(handle.fileno())) != _proof(opened)
                or _proof(_absolute(root, path).lstat()) != _proof(item)):
            raise ValueError(_CONFLICT)
    return data, _proof(item)


def _entry(line, name, mode):
    # Require one exact tracked file, never an unresolved index or pathspec expansion.
    key, _, found = line.rstrip('\0').partition('\t')
    bits = key.split()
    if found != name or len(bits) != 3 or bits[0] not in ('100644', '100755'):
        raise ValueError('新增、移动或非普通文件')
    if mode == 'index':
        if bits[2] != '0':
            raise ValueError('暂存区存在冲突')
        return bits[1]
    return bits[2]


@dataclass(frozen=True)
class Document:
    root: Path
    path: str
    patch: str
    disk: bytes
    stamp: tuple
    provenance: tuple
    left: str
    right: str
    eol: str
    bom: bool
    base: str
    staged: bool
    guards: tuple


def _guard(paths):
    def stamp(p):
        try:
            return _stamp(p.lstat())
        except FileNotFoundError:
            return None
    return tuple((p, stamp(p)) for p in paths)


def _document(root, changes, path, patch, before):
    src = changes.files[path]
    name = path[len(src.prefix):]
    if (src.new or name in src.untracked or not _HASH.fullmatch(src.old)
            or name.split('/')[-1].casefold() in ('.gitmodules', '.gitattributes')):
        raise ValueError('非现有工作区文件')
    # Reconstruct the full chain on every save. A child is editable only under
    # its exact registered gitlink and its exact checkout.
    chain, guards = [], []
    for prefix, owner in changes.sources.items():
        if not src.prefix.startswith(prefix):
            continue
        folder = owner.root
        if folder != root / prefix or _linked(folder):
            raise ValueError('子模块根路径已变化')
        top, meta, ref = git(folder, 'rev-parse', '--show-toplevel', '--absolute-git-dir',
                             '--symbolic-full-name', 'HEAD').splitlines()
        if Path(top).resolve() != folder:
            raise ValueError('项目根路径已变化')
        guards.extend((Path(meta)/'index',Path(meta)/'HEAD',Path(meta)/'packed-refs'))
        if ref.startswith('refs/') and _safe(ref):
            guards.append(Path(meta)/ref)
        if prefix != src.prefix:
            guards.append(folder/'.gitmodules')
        ident = folder.stat()
        chain.append((prefix, owner.head, owner.old, ref, meta, ident.st_dev, ident.st_ino))
        if prefix:
            link = changes._states[prefix[:-1]]
            if not link[0].strip('0'):
                raise ValueError('新增的子模块')
            parent_prefix = max((p for p in changes.sources if prefix.startswith(p) and p!=prefix),key=len)
            parent = changes.sources[parent_prefix].root
            relative = prefix[len(parent_prefix):-1]
            index = git(parent,'ls-files','-s','-z','--',relative)
            if not re.fullmatch(r'160000 [0-9a-f]{40,64} 0\t'+re.escape(relative)+'\0',index):
                raise ValueError('父仓库子模块引用不可验证')
            # The review snapshot fingerprints every dirty child file, whereas
            # saving uses cheap status plus the exact file and index proof.
            chain.append((*link[:4], index))
    entry = git(src.root, 'ls-tree', '-z', src.old, '--', name)
    blob = _entry(entry, name, 'tree')
    staged = git(src.root, 'ls-files', '-s', '-z', '--', name)
    indexed = _entry(staged, name, 'index')
    if (not _HASH.fullmatch(blob) or not _HASH.fullmatch(indexed)
            or git(src.root, 'ls-files', '-v', '-z', '--', name) != 'H '+name+'\0'):
        raise ValueError('暂存区文件不可验证')
    attrs = git(src.root, 'check-attr', '-z', 'filter', 'working-tree-encoding', 'ident', '--', name)
    if any(v not in ('unspecified','unset') for v in attrs.split('\0')[2::3]):
        raise ValueError('文件启用了 Git 编码或过滤器')
    if int(git(src.root, 'cat-file', '-s', blob)) > _MAX:
        raise ValueError('基准过大')
    base = git(src.root, 'cat-file', 'blob', blob).encode('utf8')
    data, stamp = _read(root, path)
    if (data, stamp) != before:
        raise ValueError(_CONFLICT)
    if not stamp[2] & stat.S_IWUSR or stamp[2] & 0o7000:
        raise ValueError('文件只读或权限特殊')
    left, _, _ = _decode(base)
    right, eol, bom = _decode(data)
    chain.append((entry, staged, attrs))
    return Document(root, path, patch, data, stamp, tuple(chain), left, right, eol, bom,
                    src.old[:10], indexed != blob or entry[:6] != staged[:6], _guard(guards))


def inspect_change(root, state, path, recent=False, cancel=None, *, changes=None):
    """Worker only. Return the original patch even if a safe edit is not possible."""
    if not recent:
        _absolute(root, path)
    changes = changes or Changes(root, state, recent, cancel)
    src = changes.files.get(path)
    if not src or not _safe_name(path):
        raise ValueError('文件不在可查看的审查范围内')
    before = None
    if not recent:
        try:
            before = _read(root, path)
        except (ValueError, OSError):
            pass
    patch = changes.diff(path)
    reason = patch_problem(patch)
    if reason:
        raise ValueError('不能显示此文件：'+reason)
    if recent:
        return patch, None, '历史提交 · 只读'
    if before is not None:
        try:
            doc = _document(root, changes, path, patch, before)
            if doc.left != doc.right:
                return patch, doc, ''
        except (ValueError, RuntimeError, OSError):
            pass
    return patch, None, '仅支持编辑已跟踪且能无损回写的常规 UTF-8 文本 · 此项只读'


def open_live_preview(root, path, expected, patch):
    """An audit snapshot never supplies bytes for editing a worktree file."""
    stale = '预览对应的工作区已变化。请关闭后重新生成预览，再编辑工作区。'
    try:
        state = snapshot(root)
        scope = Changes(root,state)
        if scope.snap != expected:
            return None,stale
        live,doc,reason = inspect_change(root,state,path,changes=scope)
        if live != patch:
            return None,stale
    except (ValueError,OSError,RuntimeError):
        return None,stale
    return doc,reason


def _replace(source, target):
    if os.name == 'nt':
        # Preserve the original Windows security descriptor and alternate streams.
        import ctypes
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        if not kernel.ReplaceFileW(str(target), str(source), None, 0, None, None):
            raise ctypes.WinError(ctypes.get_last_error())
    else:
        os.replace(source, target)


def save_draft(doc, draft):
    if draft == doc.right:
        return False
    data = (_BOM if doc.bom else b'') + draft.replace('\n', doc.eol).encode('utf8')
    if len(data) > _MAX or not _plain(draft):
        raise ValueError('草稿过大或包含不支持的字符、敏感内容，未保存。')
    target = _absolute(doc.root, doc.path)
    try:
        _, current, _ = inspect_change(doc.root, scan(doc.root), doc.path)
    except (ValueError, RuntimeError, OSError) as exc:
        raise ValueError(_CONFLICT) from exc
    if current != doc:
        raise ValueError(_CONFLICT)
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.relay-', delete=False) as handle:
        temporary = Path(handle.name)
        try:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            if os.name != 'nt':
                os.fchmod(handle.fileno(), stat.S_IMODE(doc.stamp[2]))
        except BaseException:
            handle.close()
            temporary.unlink(missing_ok=True)
            raise
    try:
        # A final bounded read after fsync catches edits made during validation.
        # Replace is atomic, not a portable compare-and-swap with external editors.
        if (_guard(p for p,_ in doc.guards) != doc.guards
                or _read(doc.root, temporary.relative_to(doc.root).as_posix())[0] != data
                or _read(doc.root, doc.path) != (doc.disk, doc.stamp)):
            raise ValueError(_CONFLICT)
        _replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return True


def _edits(old, new):
    # SequenceMatcher ignores popular lines in large files. Do not let that
    # turn a one-line modification surrounded by repeated rows into one huge hunk.
    for tag, a, b, c, d in SequenceMatcher(None, old, new).get_opcodes():
        if tag != 'replace':
            yield tag, a, b, c, d
            continue
        end = min(b-a, d-c)
        tail = 0
        while tail < end and old[b-tail-1] == new[d-tail-1]:
            tail += 1
        # An unequal-length replacement is one operation. Splitting a
        # non-newline-terminated last row could join two unrelated lines.
        shared = end-tail if b-a == d-c else 0
        i = 0
        while i < shared:
            equal = old[a+i] == new[c+i]
            start = i
            while i < shared and (old[a+i] == new[c+i]) == equal:
                i += 1
            yield 'equal' if equal else 'replace', a+start, a+i, c+start, c+i
        if a+i < b-tail or c+i < d-tail:
            yield 'replace', a+i, b-tail, c+i, d-tail
        if tail:
            yield 'equal', b-tail, b, d-tail, d


def aligned(left, right):
    """Equal-length display rows; padding and numbers never enter the draft."""
    old, new = left.splitlines(True), right.splitlines(True)
    rows, blocks = [], []
    for tag, a, b, c, d in _edits(old,new):
        first = len(rows)
        if tag != 'equal':
            blocks.append((first, first+max(b-a, d-c), a, b, c, d))
        for offset in range(max(b-a, d-c)):
            i, j = a+offset, c+offset
            rows.append((i+1 if i < b else 0, old[i] if i < b else '',
                         j+1 if j < d else 0, new[j] if j < d else '', tag != 'equal'))
    return rows, blocks


def patch_rows(patch):
    """Align original Git context without consulting a possibly newer working copy."""
    rows, blocks = [], []
    old, new = [], []
    active = False

    def flush():
        count = max(len(old), len(new))
        if count:
            blocks.append((len(rows), len(rows)+count, 0, 0, 0, 0))
            for i in range(count):
                rows.append((*(old[i] if i < len(old) else (0,'')),
                             *(new[i] if i < len(new) else (0,'')), True))
        old.clear()
        new.clear()

    for line in patch.splitlines(True):
        header = _HEADER.match(line)
        if header:
            flush()
            a, b = map(int, header.groups())
            if rows:
                rows.append((0, '⋯', 0, '⋯', False))
            active = True
        elif not active:
            continue
        elif line.startswith('-'):
            old.append((a,line[1:]))
            a += 1
        elif line.startswith('+'):
            new.append((b,line[1:]))
            b += 1
        elif line.startswith(' '):
            flush()
            rows.append((a,line[1:],b,line[1:],False))
            a += 1
            b += 1
        elif not line.startswith('\\'):
            flush()
            active = False
    flush()
    return rows, blocks


def restored(left, draft, block):
    _, _, a, b, c, d = block
    lines = draft.splitlines(True)
    lines[c:d] = left.splitlines(True)[a:b]
    return ''.join(lines)


class _ComparePane(QPlainTextEdit):
    # Plain text / selection / clipboard retain the full document. Only decorations
    # are viewport-local; recompute before paint after scrolling, zoom or resize.
    def __init__(self, colors):
        super().__init__()
        self._rows = ()
        self._range = (-1,-1)
        self._window = None
        self._formats = []
        for background in colors[:2]:
            fmt = QTextCharFormat()
            fmt.setProperty(QTextFormat.FullWidthSelection, True)
            fmt.setBackground(QColor(background))
            fmt.setForeground(QColor(colors[2]))
            self._formats.append(fmt)

    def marks(self, rows, start, end):
        if self._rows is not rows or self._range != (start,end):
            self._window = None
        self._rows, self._range = rows,(start,end)
        self._decorate()

    def _decorate(self):
        rows = self._rows
        if len(rows) <= 100:
            lo,hi = 0,len(rows)
        else:
            lo = max(0,self.firstVisibleBlock().blockNumber()-2)
            last = self.cursorForPosition(QPoint(0,max(0,self.viewport().height()-1)))
            hi = min(len(rows),last.blockNumber()+3)
        if self._window == (lo,hi):
            return
        self._window = lo,hi
        start,end = self._range
        selected = []
        for n in range(lo,hi):
            if rows[n][-1]:
                mark = QTextEdit.ExtraSelection()
                mark.cursor = QTextCursor(self.document().findBlockByNumber(n))
                mark.format = self._formats[start<=n<end]
                selected.append(mark)
        self.setExtraSelections(selected)

    def paintEvent(self,event):
        self._decorate()
        super().paintEvent(event)


def _pane(name, readonly=True, colors=None):
    pane = _ComparePane(colors) if colors else QPlainTextEdit()
    # Qt zoom uses point sizes: a pixel-only theme font otherwise zooms from -1 pt.
    pane.setStyleSheet("QPlainTextEdit{font-size:9.75pt;}")
    pane.setAccessibleName(name)
    pane.setReadOnly(readonly)
    pane.setLineWrapMode(QPlainTextEdit.NoWrap)
    pane.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOn)
    pane.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOn)
    pane.setTabStopDistance(pane.fontMetrics().horizontalAdvance(' ')*4)
    return pane


def _ask(parent, title, text):
    box = QMessageBox(QMessageBox.Question, title, '', QMessageBox.Yes | QMessageBox.No, parent)
    box.setTextFormat(Qt.PlainText)
    box.setText(text)
    box.setDefaultButton(QMessageBox.No)
    box.button(QMessageBox.Yes).setText('确认保存' if '保存' in title else '放弃草稿')
    box.button(QMessageBox.No).setText('返回')
    return box.exec() == QMessageBox.Yes


class DiffDialog(QDialog):
    saved = Signal(object)
    verified = Signal(object,str)

    def __init__(self, parent, path, scope, patch, document=None, reason='预览快照 · 只读'):
        super().__init__(parent)
        if not _safe_name(path) or patch_problem(patch):
            raise ValueError('不显示敏感或不可审查的文件')
        self.setWindowTitle('文件差异  ·  '+path)
        self.setObjectName('local_diff')
        self.setAttribute(Qt.WA_DeleteOnClose)
        self.setWindowModality(Qt.WindowModal)
        self.resize(min(parent.width(),1220), min(parent.height(),780))
        self.doc, self.busy, self.block = None, False, -1
        self.path = path
        self.rows, self.blocks = [], []
        self._read_live = self._live_valid = None
        self._picked = None
        self._review_draft = False
        self.raw = _pane('原始 Git 补丁')
        self.raw.setPlainText(patch)
        self.raw.colors = DiffColors(self.raw.document())
        self.left = _pane('左侧基准', colors=('#ffeded','#ffceca','#942a2d'))
        self.right = _pane('右侧改动', colors=('#e3f8f0','#abefd7','#055741'))
        self.draft = None
        self.tabs = QStackedWidget()
        self.tabs.addWidget(self.raw)
        self.pair = QSplitter(Qt.Horizontal)
        self.tabs.addWidget(self.pair)
        self.pair.setChildrenCollapsible(False)
        self.old_title, self.new_title = label('基准', 'h'), label('改动', 'h')
        self.right_tabs = QStackedWidget()
        self.right_tabs.addWidget(self.right)
        for title, widget, color in ((self.old_title,self.left,'#943532'),
                                     (self.new_title,self.right_tabs,'#056a58')):
            card, column = frame('card',vertical=True,margin=1,gap=0)
            title.setStyleSheet('color:'+color+';padding:8px 12px;')
            column.addWidget(title)
            column.addWidget(widget,1)
            self.pair.addWidget(card)
        self.pair.setSizes([1,1])
        self.left.verticalScrollBar().valueChanged.connect(self._sync_right)
        self.right.verticalScrollBar().valueChanged.connect(self._sync_left)
        for pane in (self.left,self.right):
            pane.cursorPositionChanged.connect(lambda p=pane:self.pick(p.textCursor().blockNumber()))

        self.compare = btn('左右对比',self._compare,kind='tab')
        self.original = btn('原始补丁',self._original,kind='tab')
        self.edit = btn('编辑工作区',self._edit,kind='tab')
        self.live = btn('编辑工作区…',self._load_live,kind='primary',
                        tip='先核对选中的预览是否仍与本机文件一致；不会写盘')
        self.review_draft = btn('核对草稿',self._toggle_draft,kind='flat',
                                tip='比较左侧基准和将要保存的实际草稿')
        self.previous = btn('',lambda:self.go(self.block-1),'up','flat','上一处差异')
        self.following = btn('',lambda:self.go(self.block+1),'down','flat','下一处差异')
        self.location = label('', 'green')
        self.restore = btn('采用左侧',self.revert,kind='accent',tip='将选中的这一段替换为左侧版本，仅改草稿')
        self.keep = btn('采用右侧',lambda:self._choose(False),kind='accent',tip='将选中的这一段采用打开时的工作区版本，仅改草稿')
        self.undo = btn('撤销',lambda:self._undo(False),kind='flat')
        self.redo = btn('重做',lambda:self._undo(True),kind='flat')
        self.write = btn('保存…',self._save,'save','primary')
        self.status = label('', 'muted')
        self.status.setWordWrap(True)
        self.note = reason
        self.head = label(path,'mono')
        self.head.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        self.head.setToolTip(path)
        body = QVBoxLayout(self)
        body.setContentsMargins(14,10,14,12)
        heading = QHBoxLayout()
        self.badge = label(scope,'green')
        heading.addWidget(self.badge)
        heading.addWidget(self.head,1)
        heading.addWidget(self.live)
        heading.addWidget(btn('关闭',self.close,'close','flat'))
        body.addLayout(heading)
        bar = QHBoxLayout()
        bar.setSpacing(4)
        for tab in (self.compare,self.edit,self.original):
            tab.setCheckable(True)
            bar.addWidget(tab)
        bar.addStretch()
        for control in (self.previous,self.location,self.following,self.review_draft):
            bar.addWidget(control)
        body.addLayout(bar)
        body.addWidget(self.tabs,1)
        actions = QHBoxLayout()
        actions.addWidget(self.restore)
        actions.addWidget(self.keep)
        actions.addStretch()
        for control in (self.undo,self.redo,self.write):
            actions.addWidget(control)
        body.addLayout(actions)
        body.addWidget(self.status)
        self.live.hide()
        for control in (self.edit,self.restore,self.keep,self.review_draft,self.undo,self.redo,self.write):
            control.hide()
        from PySide6.QtWidgets import QPushButton
        for button in self.findChildren(QPushButton):
            button.setAutoDefault(False)
        self.saved.connect(self._finished)
        self.verified.connect(self._live_result)
        if document:
            self._attach(document)
        self._compare()

    def offer_live(self,read,valid):
        self._read_live, self._live_valid = read,valid
        self.live.show()
        self.note = '这是原始预览。要编辑或采用某一段，请先核对当前工作区。'
        self._actions()

    def _load_live(self):
        if self.busy or not self._read_live:
            return
        if not self._live_valid():
            self._live_result(None,'项目或文件选择已变化。请关闭后重新生成预览。')
            return
        self.busy = True
        self.live.setEnabled(False)
        self._actions()

        def work():
            try:
                doc, reason = self._read_live()
            except Exception:
                doc, reason = None,'无法验证当前工作区。请关闭后重新生成预览。'
            self.verified.emit(doc,reason)
        self.parent().pool.submit(work)

    def _live_result(self,doc,reason):
        self.busy = False
        self.live.hide()
        if doc and self._live_valid():
            self.badge.setText('当前工作区 · 可编辑')
            self.original.setText('原始预览')
            self._attach(doc)
            self._compare()
        else:
            self.note = reason or '文件选择已变化。请关闭后重新生成预览。'
            self._actions()

    def _attach(self,doc):
        self.doc = doc
        self._original_rows,self._original_blocks = aligned(doc.left,doc.right)
        self._versions = {sha256(doc.right.encode('utf8')).digest():frozenset()}
        self.draft = _pane('编辑工作区草稿', False)
        self.draft.setPlainText(doc.right)
        self.right_tabs.addWidget(self.draft)
        self.draft.verticalScrollBar().valueChanged.connect(self._sync_left)
        self.draft.textChanged.connect(self._actions)
        self.draft.undoAvailable.connect(self._actions)
        self.draft.redoAvailable.connect(self._actions)
        for control in (self.edit,self.undo,self.redo,self.write):
            control.show()
        QShortcut(QKeySequence.Save,self,activated=self._save)

    def _sync_right(self,value):
        self.right_tabs.currentWidget().verticalScrollBar().setValue(value)

    def _sync_left(self,value):
        if self.sender() is self.right_tabs.currentWidget().verticalScrollBar():
            self.left.verticalScrollBar().setValue(value)

    def _text(self):
        # toPlainText() silently converts NBSP to ordinary space.
        return self.draft.document().toRawText().replace('\u2029','\n')

    def _mode(self,button):
        for tab in (self.compare,self.edit,self.original):
            tab.setChecked(button is tab)
        self.tabs.setCurrentWidget(self.raw if button is self.original else self.pair)
        if self.doc:
            self.right_tabs.setCurrentWidget(self.draft if button is self.edit else self.right)
        self._actions()

    def _actions(self,*_):
        comparing = self.compare.isChecked()
        navigating = comparing and bool(self.blocks)
        valid = self.block >= 0 and self.block < len(self.blocks)
        self.location.setText(f'{self.block+1 if valid else "–"} / {len(self.blocks)} 处')
        self.location.setVisible(comparing)
        self.previous.setVisible(navigating)
        self.following.setVisible(navigating)
        self.restore.setVisible(bool(self.doc) and comparing)
        self.restore.setEnabled(navigating and valid and self._picked is not None and not self._review_draft)
        self.keep.setVisible(bool(self.doc) and comparing)
        self.keep.setEnabled(navigating and valid and self._picked is not None and not self._review_draft)
        self.review_draft.setVisible(comparing and self._picked is not None)
        self.review_draft.setText('对比原始两侧' if self._review_draft else '核对草稿')
        if not self.doc:
            self.status.setText('正在核对预览和当前工作区…' if self.busy else self.note)
            return
        self.undo.setEnabled(self.draft.document().isUndoAvailable())
        self.redo.setEnabled(self.draft.document().isRedoAvailable())
        dirty = self.draft.document().isModified() and self._text()!=self.doc.right
        self.write.setEnabled(dirty and not self.busy)
        if self.busy:
            self.status.setText('正在核对文件和 Git 基线…')
        elif self.original.isChecked():
            self.status.setText('打开时的 Git 原始补丁，不含草稿中的修改。')
        else:
            state = '草稿未保存 · ' if dirty else ''
            if self.edit.isChecked():
                tip = '切回左右对比可核对草稿。'
            elif self._picked is None:
                tip = '右侧为手动编辑后的草稿。为保留手改，两侧采用暂不可用；撤销到手改前可重新选择。'
            elif self._review_draft:
                tip = '显示实际草稿。若需重新选择原始左/右版本，请点击「对比原始两侧」。'
            else:
                side = ('左侧基准' if self.block in self._picked else '右侧原版') if valid else '未选差异'
                tip = '此段草稿采用：'+side+'。原始两侧固定，点「核对草稿」查看组合结果。'
            index = '此文件有暂存改动，' if self.doc.staged else ''
            self.status.setText(state+tip+index+'保存仅更新工作区，不改变暂存区。')

    def _original(self):
        self._mode(self.original)

    def _toggle_draft(self):
        self._review_draft = not self._review_draft
        self._compare()

    def _compare(self):
        if self.doc and (self.draft.blockCount() > 3501 or self.draft.document().characterCount() > _MAX+1):
            self._mode(self.edit)
            self.status.setText('草稿超出比较限制，请撤销粘贴或缩短内容。')
            return
        last,self.block = self.block,-1
        if self.doc:
            text = self._text()
            self._picked = self._versions.get(sha256(text.encode('utf8','surrogatepass')).digest())
            if self._picked is None:
                self._review_draft = False
            if self._picked is None or self._review_draft:
                self.rows,self.blocks = aligned(self.doc.left,text)
            else:
                self.rows,self.blocks = self._original_rows,self._original_blocks
        else:
            self.rows,self.blocks = patch_rows(self.raw.toPlainText())
        if not self.doc and not self.rows:
            self.compare.setEnabled(False)
            self._original()
            return
        self.old_title.setText('基准提交  ·  '+self.doc.base if self.doc else '改动前')
        self.new_title.setText(('右侧草稿' if self._picked is None or self._review_draft else
                                '打开时的工作区') if self.doc else '改动后')
        self._mode(self.compare)
        for side,pane in ((0,self.left),(2,self.right)):
            def display(row):
                number, content = row[side:side+2]
                sign = ('−' if not side else '+') if number and row[4] else ' '
                text = content.rstrip('\r\n')
                if number and not content.endswith('\n'):
                    text += '  ⟵ 无末尾换行'
                return f'{number or "":>4}  {sign}  {text}'
            pane.blockSignals(True)
            pane._window = None
            pane.setPlainText('\n'.join(map(display,self.rows)))
            pane.blockSignals(False)
        self.go(max(0,min(last,len(self.blocks)-1)))

    def _edit(self):
        if not self.doc:
            return
        line = self.blocks[self.block][4] if self.block >= 0 and self.compare.isChecked() else None
        if line is not None and self._picked is not None and not self._review_draft:
            line += sum(b-a-d+c for i,(_,_,a,b,c,d) in enumerate(self.blocks[:self.block])
                        if i in self._picked)
        self._mode(self.edit)
        self.old_title.setText('基准提交  ·  '+self.doc.base)
        self.new_title.setText('工作区草稿  ·  '+('CRLF' if self.doc.eol=='\r\n' else 'LF')
                               +(' · UTF-8 BOM' if self.doc.bom else ' · UTF-8'))
        self.left.marks((),-1,-1)
        self.left.blockSignals(True)
        self.left.setPlainText(self.doc.left)
        self.left.blockSignals(False)
        if line is not None:
            cursor = QTextCursor(self.draft.document().findBlockByNumber(min(line,self.draft.blockCount()-1)))
            self.draft.setTextCursor(cursor)
            self.draft.centerCursor()
        self.left.verticalScrollBar().setValue(self.draft.verticalScrollBar().value())
        self.draft.setFocus()

    def pick(self,line):
        if not self.compare.isChecked():
            return
        selected = next((i for i,b in enumerate(self.blocks) if b[0]<=line<b[1]),-1)
        if selected != self.block:
            self.block = selected
            self._paint()

    def go(self,index):
        if self.blocks:
            self.block = index % len(self.blocks)
            line = self.blocks[self.block][0]
            self.left.verticalScrollBar().setValue(max(0,line-4))
        self._paint()

    def _paint(self):
        start,end = self.blocks[self.block][:2] if self.block>=0 else (-1,-1)
        for pane in (self.left,self.right):
            pane.marks(self.rows,start,end)
        self._actions()

    def _choose(self,left):
        if (self.block < 0 or not self.compare.isChecked() or not self.doc
                or self._picked is None or self._review_draft):
            return
        block = self.blocks[self.block]
        old = self._text()
        indices = (self._picked | {self.block}) if left else (self._picked - {self.block})
        original = self.doc.right.splitlines(True)
        base = self.doc.left.splitlines(True)
        for i in sorted(indices,reverse=True):
            _,_,a,b,c,d = self._original_blocks[i]
            original[c:d] = base[a:b]
        text = ''.join(original)
        key = sha256(text.encode('utf8')).digest()
        if key not in self._versions and len(self._versions)>=192:
            candidates = iter(self._versions)
            next(candidates)  # Retain the original working-copy decision state.
            del self._versions[next(candidates)]
        self._versions[key] = indices
        if text == old:
            return
        cursor = self.draft.textCursor()
        cursor.select(QTextCursor.Document)
        cursor.insertText(text)
        self._compare()
        self.left.verticalScrollBar().setValue(max(0,block[0]-4))

    def revert(self):
        self._choose(True)

    def _undo(self,redo):
        (self.draft.redo if redo else self.draft.undo)()
        if not self.edit.isChecked():
            self._compare()

    def _save(self):
        if self.busy or not self.doc or not self.write.isEnabled():
            return
        draft = self._text()
        if draft == self.doc.right:
            self.draft.document().setModified(False)
            self._actions()
            return
        if not _plain(draft) or len(draft.encode('utf8'))>_MAX:
            QMessageBox.warning(self,'未保存','草稿超出限制或包含不支持的字符或敏感内容。')
            return
        self._review_draft = True
        self._compare()
        if not _ask(self,'保存工作区文件？',
                    self.path+'\n\n将右侧草稿写入这个文件，覆盖工作区中的内容。Git 暂存区保持不变，原审查预览将失效。'):
            return
        self.busy = True
        self._actions()
        self.setEnabled(False)

        def save():
            try:
                save_draft(self.doc,draft)
            except (OSError,ValueError,RuntimeError) as exc:
                self.saved.emit(str(exc) if isinstance(exc,ValueError) else '保存失败，请检查文件权限后重试。')
            except Exception:
                self.saved.emit('保存发生异常，请重新核对文件。')
            else:
                self.saved.emit(None)
        self.parent().pool.submit(save)

    def _finished(self,error):
        self.busy = False
        self.setEnabled(True)
        self._actions()
        if error:
            QMessageBox.warning(self,'未保存',error)
            return
        parent = self.parent()
        parent.plan = None
        parent.latest = None
        parent.lastreport = ''
        self.accept()
        parent.refresh()

    def reject(self):
        if self.busy:
            return
        if (self.doc and self.draft.document().isModified() and self._text()!=self.doc.right
                and not _ask(self,'放弃草稿？','关闭后将丢失未保存的编辑和还原。')):
            return
        super().reject()
