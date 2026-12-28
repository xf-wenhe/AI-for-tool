"""Read-only review dashboard. Model replies and file names are always plain text."""
import json
import re
from dataclasses import dataclass
from collections import Counter
from html import escape

from studio_theme import Qt, label, btn, frame
from PySide6.QtCore import QAbstractTableModel, QModelIndex, Signal
from PySide6.QtGui import QColor, QFont
from PySide6.QtWidgets import (QTableView, QHeaderView, QAbstractItemView, QDialog,
                               QVBoxLayout, QHBoxLayout, QStackedWidget, QSizePolicy,
                               QStyledItemDelegate, QStyleOptionViewItem)
from reviews import SEVERITY
from readable_text import ReadingPane

LEVELS = ('P0 严重', 'P1 高', 'P2 中', 'P3 低')
TONES = ('#ad2138', '#a7490e', '#785900', '#27599d', '#087568')
PALE = ('#ffeff1', '#fff2e6', '#fff9df', '#eef4ff', '#e3f6ef')


def source(route, actual=''):
    if actual:
        return route['name']+' · 回报 '+actual
    return route['name']+(' · 选用 '+route['selected'] if route['selected'] else ' · 型号未回报')


_FIELDS = re.compile(
    r'(?:^|[。；;\n])[ \t]*\*{0,2}'
    r'(标题|根因|触发条件|影响|证据|复现|验证建议|验证方法|修复建议|最小修正|最小修复|建议)'
    r'\*{0,2}[ \t]*[:：]\*{0,2}')
_REMEDY = ('最小修复', '最小修正', '修复建议', '验证方法', '验证建议', '建议', '复现')
_MISSING = dict(未派发='未派发', 跳过='跳过', 失败='失败', 需登录='需登录',
                超时='超时', 已取消='取消', 未确认='未确认')


@dataclass(frozen=True)
class Detail:
    text: str
    raw: str = ''
    route: str = ''
    observations: tuple = ()


def _one_line(text, limit):
    clean = ' '.join(text.split())
    return clean if len(clean) <= limit else clean[:limit-1].rstrip()+'…'


def _finding(text):
    # Use explicit model statements from the representative observation only.
    # Incomplete or unstructured feedback stays unverified; no facts are filled in.
    sample = text[:12000]
    names = list(_FIELDS.finditer(sample))
    fields = {}
    for i, m in enumerate(names):
        value = sample[m.end():names[i+1].start() if i+1 < len(names) else None].strip()
        if value:
            fields.setdefault(m[1], value)
    leading = sample[:names[0].start()] if names else sample
    title = fields.get('标题') or leading.strip() or fields.get('根因') or fields.get('影响') or '模型未提供简短标题'
    title = _one_line(re.split(r'[。；;\n]', title, maxsplit=1)[0] or title, 76)
    detail = [title, '模型意见 · 待核实；以下只摘录已提供的内容。', '']
    for key in ('根因', '触发条件', '影响', '证据'):
        if key in fields:
            detail.append(key+'：'+_one_line(fields[key], 340))
    remedy = next((fields[k] for k in _REMEDY if k in fields), '')
    detail.append(('下一步：'+_one_line(remedy, 340)) if remedy else '下一步：模型未给出明确的修改或验证方法，请对照原文和代码核实。')
    if len(detail) == 4:
        detail.insert(3, '未提供结构化事实，请展开各路原文。')
    return title, detail


def issue_row(issue, routes):
    rank = SEVERITY.index(issue['severity'])
    path, _, leaf = issue['path'].replace('\\', '/').rpartition('/')
    where = (':'+str(issue['start_line'])) if issue['start_line'] else ''
    file = leaf+where+('\n'+path if path else '')
    title, detail = _finding(issue['content'])
    detail[1] = '位置：'+issue['path']+where+'    '+LEVELS[rank]+'    '+issue['state']+'（模型意见）'
    long, names = [], []
    for key, f in issue.get('sources', {}).items():
        caption = source(routes[key], f.get('reported_model')) if key in routes else key+' · 历史来源'
        names.append(caption.replace(' · 客户端 · ', ' · '))
        long.extend(['来源：'+caption+'    '+LEVELS[SEVERITY.index(f['severity'])], '线路：'+key, f['content'], ''])
    if not names:
        names.append('上次记录 · '+issue['state'])
        long.extend([issue['content'], ''])
    for key, check in issue.get('checks', {}).items():
        long.extend([key+'    '+check['status'], check['evidence'], ''])
    detail.extend(['', '反馈来源：'+'；'.join(names), '展开原文可按线路查看完整反馈。'])
    short = names[:2]
    if len(names)>2:
        short[1] = '另有 '+str(len(names)-1)+' 路 · 查看详情'
    return (LEVELS[rank], title, file, '\n'.join(short)), rank, Detail('\n'.join(detail), '\n'.join(long))


def _route_hint(api, kinds):
    if '需登录' in kinds and api in ('workbuddy', 'qoder', 'codex', 'claude', 'codebuddy'):
        return '先用这条 CLI 线路自身的账号登录。不会借用桌面账号，也不会自动重发。'
    if '已取消' in kinds or '超时' in kinds:
        return '先核对该工具中是否已有回执；超时或取消不代表未发送。不要重复派发已完成线路。'
    if '失败' in kinds:
        return '核对这条线路的具体失败原因与配置。处理后如需补审，只启用本线路及未覆盖文件。'
    if '未派发' in kinds:
        return '核对本机排除原因或取消状态；不可发送的文件不应绕过保护。'
    return '检查未覆盖文件及跳过原因。如需补审，只启用本线路及未覆盖文件。'


def _route_observations(issues, routes):
    """Index only evidence explicitly attributed to a route in this report."""
    observed = {key:[] for key in routes}
    for issue in issues:
        for key, finding in issue.get('sources', {}).items():
            if key in observed:
                observed[key].append((issue, finding))
    return observed


def _route_detail(item):
    text, raw = [item.text], []
    for issue, finding in item.observations:
        path = issue.get('path', '')
        line = finding.get('start_line') or issue.get('start_line', 0)
        where = f'{path}:{line}' if line else path+'（未回报行号）'
        severity = LEVELS[SEVERITY.index(finding.get('severity', issue['severity']))]
        title, lines = _finding(finding['content'])
        text.extend(['', severity+' · '+title, '位置：'+where, *lines[2:]])
        raw.extend([severity+' · '+where, finding['content'], ''])
    return '\n'.join(text), '\n'.join(raw)


def route_row(r, n, observations=(), ambiguous=False):
    details = [r['label'], '已审：'+str(r['reviewed'])+' / '+str(n)+' 个文件',
               '实际回报型号：'+('、'.join(r['reported']) or '未提供')]
    failed = [f"第 {e['batch']} 批 · {e.get('kind', e['state'])}：{e['reason']}" for e in r['errors']]
    missed = r.get('uncovered', {})
    kinds = list(dict.fromkeys([e.get('kind',e['state']) for e in r['errors']]+
                              [m['kind'] for m in missed.values()]))
    if failed:
        details.extend(['', '批次情况', *failed])
    if r['missing']:
        details.extend(['', '未覆盖文件'])
        for path, reason in r['missing'].items():
            value = missed.get(path)
            details.append(path+' · '+(value['kind']+'：'+value['reason'] if value else reason))
    action = bool(failed or r['missing'])
    if action:
        details.extend(['', '下一步：'+_route_hint(r.get('api',''), kinds)])
    else:
        details.extend(['', '本线路已完整返回，不需要重新派发。'])
    if ambiguous:
        details.extend(['', '该报告重复使用了相同线路标签，无法区分发现归属。请查看整份结果。'])
    elif observations:
        details.extend(['', f'本线路已保留 {len(observations)} 条发现（归并后）。'])
    elif r['count']:
        details.extend(['', '本报告未保留可归属到此线路的原意见，不能视为无发现。'])
    elif not r['reviewed']:
        details.extend(['', '没有确认已审文件；不能判断是否存在问题。'])
    elif action:
        details.extend(['', '该线路已审范围未报告问题；未覆盖文件无法判断。'])
    else:
        details.extend(['', '该线路未报告任何发现；这不等于代码已验证通过。'])
    if ambiguous:
        state = '归属不明'
    elif not action:
        state = '已审'
    elif len(kinds)==1 and (not r['reviewed'] or kinds[0] in ('跳过','未派发','未确认')):
        state = kinds[0]
    else:
        state = r['state'] if failed or not kinds else '未完整'
    notes = failed or [path+' · '+(missed[path]['kind']+'：'+missed[path]['reason'] if path in missed else reason)
                       for path, reason in r['missing'].items()]
    message = '重复线路标签，无法区分' if ambiguous else notes[0] if notes else f"返回 {r['count']} 条意见（合并前）"
    if len(notes)>1:
        message += f' · 另有 {len(notes)-1} 项'
    caption = source(r, '、'.join(r['reported']))
    elapsed=r.get('elapsed_seconds')
    if isinstance(elapsed,(int,float)) and 0<=elapsed<1e8:
        clock=f'{int(elapsed)//60:02d}:{int(elapsed)%60:02d}'
        caption+=f'  ·  {clock}'
        details.insert(1,f"线路结果：{r.get('outcome',state)}  ·  用时 {clock}")
    rank = 0 if any(k in ('失败','超时') for k in kinds) else 1 if action or ambiguous else 4
    return (state, _one_line(message, 160), f"{r['reviewed']} / {n} 个文件", caption), rank, Detail(
        '\n'.join(details), route=r['label'] if action and not ambiguous else '', observations=tuple(observations))


class Rows(QAbstractTableModel):
    def __init__(self, parent):
        super().__init__(parent)
        self.rows = []
        self.headers = ()

    def replace(self, rows, headers):
        self.beginResetModel()
        self.rows, self.headers = rows, headers
        self.endResetModel()

    def rowCount(self, parent=QModelIndex()):
        return 0 if parent.isValid() else len(self.rows)

    def columnCount(self, parent=QModelIndex()):
        return 0 if parent.isValid() else len(self.headers)

    def headerData(self, index, orientation, role=Qt.DisplayRole):
        if orientation == Qt.Horizontal and role == Qt.DisplayRole:
            return self.headers[index]

    def data(self, index, role=Qt.DisplayRole):
        if not index.isValid():
            return
        cells, rank, detail = self.rows[index.row()]
        col = index.column()
        if role == Qt.DisplayRole:
            return cells[col]
        if role == Qt.ToolTipRole:
            return '<qt>'+escape(detail.text[:850]).replace('\n','<br>')+'</qt>'
        if role == Qt.ForegroundRole:
            return QColor((TONES[rank],'#1a3046','#294e78','#145d58')[col])
        if role == Qt.FontRole and col in (0, 1):
            font = QFont(self.parent().font())
            font.setWeight(QFont.DemiBold if col==1 else QFont.Bold)
            return font
        if col == 0:
            if role == Qt.BackgroundRole:
                return QColor(PALE[rank])
            if role == Qt.TextAlignmentRole:
                return Qt.AlignCenter


class Summary(QStyledItemDelegate):
    def initStyleOption(self, option, index):
        super().initStyleOption(option,index)
        option.features |= QStyleOptionViewItem.WrapText


class OutcomeTable(QTableView):
    def __init__(self):
        super().__init__()
        self.rows = Rows(self)
        self.setModel(self.rows)
        self.setAccessibleName('审查结果列表；双击或回车查看各路依据')
        self.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.setSelectionMode(QAbstractItemView.SingleSelection)
        self.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.setShowGrid(False)
        self.setAlternatingRowColors(True)
        self.setWordWrap(False)
        self.setItemDelegateForColumn(1, Summary(self))
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self.verticalHeader().hide()
        self.verticalHeader().setDefaultSectionSize(54)
        self.horizontalHeader().setSectionsClickable(False)
        self.horizontalHeader().setDefaultAlignment(Qt.AlignLeft | Qt.AlignVCenter)
        self.setStyleSheet("""
            QTableView {border:0;alternate-background-color:#f7fafc;}
            QTableView::item {padding:4px 9px;border-bottom:1px solid #e2ebf2;}
            QTableView::item:hover {background:#eaf4f7;}
            QTableView::item:selected {background:#d4ebe6;color:#164945;}
            QHeaderView::section {background:#eaf1f7;color:#345068;font-size:12px;font-weight:600;
                                  padding:6px 9px;border:0;border-bottom:1px solid #d8e3ed;}
        """)

    def fit(self):
        if self.rows.headers:
            self.horizontalHeader().setSectionResizeMode(1, QHeaderView.Stretch)
            width = self.viewport().width()
            self.setColumnWidth(0, 90 if width<700 else 96)
            self.setColumnWidth(2, max(110, min(250,int(width*.21))))
            self.setColumnWidth(3, max(145, min(316,int(width*.27))))

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.fit()


class ReviewResults(QStackedWidget):
    """Keep old plain reports and Flutter regression output readable."""
    open_route = Signal(str)
    def __init__(self, plain):
        super().__init__()
        self.plain = plain
        self.legacy = ReadingPane('报告正文', plain)
        self.addWidget(self.legacy)
        panel, box = frame(vertical=True, gap=0)
        panel.setObjectName('reviewPanel')
        panel.setStyleSheet('QFrame#reviewPanel{background:#fff}')
        self.addWidget(panel)
        bar, row = frame('outcomeToolbar', margin=(12,5,10,5), gap=6)
        bar.setStyleSheet('QFrame#outcomeToolbar{background:#fff;border-bottom:1px solid #e2ebf1;}')
        box.addWidget(bar)
        self.state = label('')
        row.addWidget(self.state)
        self.tabs = []
        for i in range(4):
            b = btn(' ', lambda j=i:self.select(j), kind='flat')
            b.setCheckable(True)
            b.setStyleSheet('QPushButton#flat{font-weight:bold} QPushButton#flat:checked{color:#086a60;background:#e0f3ee}')
            row.addWidget(b)
            self.tabs.append(b)
        row.addStretch()
        self.open = btn('查看详情',self.details,'right','flat','双击或回车查看原始反馈')
        row.addWidget(self.open)
        self.notice_bar, notice = frame(margin=(12,4,10,4), gap=7)
        self.notice_bar.setObjectName('coverageNotice')
        self.notice_bar.setStyleSheet('QFrame#coverageNotice{background:#fff5e8;border-left:3px solid #c97424;border-bottom:1px solid #efd8be;}')
        self.alert = label('')
        self.alert.setTextFormat(Qt.PlainText)
        self.alert.setWordWrap(True)
        self.alert.setStyleSheet('color:#71370b; padding:2px 0;')
        self.alert.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        notice.addWidget(self.alert, 1)
        self.coverage_link = btn('查看未覆盖', lambda:self.select(1), 'right', 'accent', '显示每路已审数量、失败原因及未覆盖文件')
        notice.addWidget(self.coverage_link)
        box.addWidget(self.notice_bar)
        self.body = QStackedWidget()
        box.addWidget(self.body,1)
        self.table = OutcomeTable()
        self.table.activated.connect(self.details)
        self.empty = label('', 'muted')
        self.empty.setAlignment(Qt.AlignCenter)
        self.raw = ReadingPane('审查原文')
        for child in (self.table, self.empty, self.raw):
            self.body.addWidget(child)
        self.key = None

    def show_report(self, folder, text):
        if self.key and self.key == (folder,text):
            return
        self.key = None
        self.setCurrentIndex(0)
        self.raw.clear()
        try:
            if not folder or not text:
                raise ValueError()
            data = json.loads((folder/'result.json').read_text(encoding='utf8'))
            route_rows = data['route_results']
            counts = Counter(r['label'] for r in route_rows)
            routes = {r['label']:r for r in route_rows if counts[r['label']]==1}
            if not route_rows or type(data['complete']) is not bool or type(data['stale']) is not bool:
                raise ValueError()
            current, past = [], []
            for x in data['issues']:
                (current if x.get('sources') else past).append(issue_row(x, routes))
            observed = _route_observations(data['issues'], routes)
            status = [route_row(r, len(data['files']), observed.get(r['label'],()), counts[r['label']]>1)
                      for r in route_rows]
            for f in data.get('selected_excluded', []):
                note = f['path']+' · '+f.get('reason','本机排除')
                status.append((('未派发', note, '本机排除', '所选文件'), 1,
                               Detail(note+'\n\n下一步：核对本机排除原因，不绕过发送保护。')))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            self.legacy.setPlainText(text or '暂无结果。完成任务后会在此显示，过往记录可在左侧查看。')
            return
        self.key = folder,text
        self.groups = [current, status, past]
        self.legacy.clear()
        complete = data['complete'] and not (data['stale'] or data.get('cancelled') or
                                                 any(rank != 4 for _,rank,_ in status))
        self.complete = complete
        message = ('结果已过期' if data['stale'] else '提前合并' if data.get('early_merge') else '已取消' if data.get('cancelled') else
                   '覆盖完整' if complete else '覆盖不完整')
        fg,bg = (TONES[4],PALE[4]) if complete else (TONES[1],PALE[1])
        self.state.setText(message)
        self.state.setStyleSheet(f'background:{bg};color:{fg};border-radius:6px;padding:5px 8px;font-weight:bold')
        warnings = [f'{cells[3]} · {cells[1]}' for cells, rank, _ in status if rank != 4]
        self.notice_bar.setVisible(not complete)
        self.coverage_link.setVisible(bool(warnings))
        if not complete:
            reviewed = sum(r['reviewed'] for r in route_rows)
            possible = (len(data['files'])+len(data.get('selected_excluded',[])))*len(route_rows)
            if data['stale']:
                headline = '结果来自旧快照，不能判断当前代码。'
            elif data.get('early_merge'):
                count=len({item[0] for item in data.get('successes',[]) if isinstance(item,list) and item and isinstance(item[0],str)})
                headline=f'已提前合并 {count}/{len(route_rows)} 路有效回复，剩余任务已取消。覆盖不完整，不能视为通过。'
            elif data.get('cancelled'):
                headline = '已取消。可能仍有已发送的请求，此结果不能视为通过。'
            elif len(routes)!=len(route_rows):
                headline = '部分报告线路无法区分，覆盖状态不能视为通过。'
            else:
                headline = f'已确认 {reviewed}/{possible} 个「文件 × 线路」；不能视为通过。'
            first = list(dict.fromkeys(_one_line(text, 96) for text in warnings))
            self.alert.setText(headline+('\n'+'；'.join(first[:2]) if first else ''))
            self.alert.setToolTip('<qt>'+escape('\n'.join(warnings)[:850]).replace('\n','<br>')+'</qt>')
        self.tabs[0].setText(f'问题  {len(current)}')
        self.tabs[1].setText(f'线路  {len(route_rows)}'+(f' · 异常 {len(warnings)}' if warnings else ''))
        self.tabs[2].setText(f'历史复验  {len(past)}')
        self.tabs[2].setVisible(bool(past))
        self.tabs[3].setText('原文')
        self.setCurrentIndex(1)
        self.select(0 if current else 1 if warnings else 2 if past else 0)

    def select(self, mode):
        for i,b in enumerate(self.tabs):
            b.setChecked(i==mode)
        self.open.setVisible(mode!=3 and bool(self.groups[mode]))
        if mode == 3:
            self.body.setCurrentWidget(self.raw)
            if self.raw.toPlainText():
                return
            self.raw.setPlainText(self.key[1])
            return
        rows = self.groups[mode]
        if not rows:
            self.empty.setText('所有已选线路均返回，本轮未报告问题。不代表代码已验证通过。' if self.complete else
                               '已返回的结果中未报告问题；还有未覆盖范围，不能视为通过。')
            self.body.setCurrentWidget(self.empty)
            return
        headers = ('状态','结果与原因','已审文件','工具与型号') if mode==1 else ('级别','发现的问题','文件与位置','反馈来源')
        self.table.rows.replace(rows,headers)
        self.body.setCurrentWidget(self.table)
        self.table.fit()
        self.table.setCurrentIndex(self.table.rows.index(0, 1))
        self.table.clearSelection()
        self.table.scrollToTop()

    def details(self, *_):
        index = self.table.currentIndex()
        if not index.isValid():
            return
        cells, _, text = self.table.rows.rows[index.row()]
        popup = QDialog(self)
        popup.setWindowTitle('审查详情')
        popup.resize(min(860, self.window().width()-48),min(540,self.window().height()-48))
        layout = QVBoxLayout(popup)
        layout.setContentsMargins(18,16,18,16)
        layout.addWidget(label('审查详情     '+cells[0], 'h'))
        body = ReadingPane('反馈详情', copy_label='复制当前内容')
        summary, route_raw = _route_detail(text) if text.observations else (text.text,'')
        original = route_raw or text.raw
        original_label = '展开本线路原文' if route_raw else '展开各路原文'
        body.setPlainText(summary)
        layout.addWidget(body,1)
        actions = QHBoxLayout()
        layout.addLayout(actions)
        if original:
            def toggle():
                showing = show_raw.isChecked()
                body.setPlainText(original if showing else summary)
                show_raw.setText('返回摘要' if showing else original_label)
            show_raw = btn(original_label,toggle,kind='flat')
            show_raw.setCheckable(True)
            actions.addWidget(show_raw)
        if text.route:
            def jump():
                popup.accept()
                self.open_route.emit(text.route)
            actions.addWidget(btn('定位这条线路',jump,kind='flat'))
        actions.addStretch()
        actions.addWidget(btn('关闭',popup.accept,kind='primary'))
        popup.exec()
