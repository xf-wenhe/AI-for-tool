"""Read-only review dashboard. Model replies and file names are always plain text."""
import json
from html import escape

from studio_theme import Qt, label, btn, frame
from PySide6.QtCore import QAbstractTableModel, QModelIndex
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (QTableView, QHeaderView, QAbstractItemView, QDialog,
                               QVBoxLayout, QStackedWidget, QSizePolicy,
                               QStyledItemDelegate, QStyleOptionViewItem)
from reviews import SEVERITY
from readable_text import ReadingPane

LEVELS = ('P0  严重', 'P1  高', 'P2  中', 'P3  低')
TONES = ('#ad2138', '#a7490e', '#785900', '#27599d', '#087568')
PALE = ('#ffeff1', '#fff2e6', '#fff9df', '#eef4ff', '#e3f6ef')


def source(route, actual=''):
    if actual:
        return route['name']+' · 回报 '+actual
    return route['name']+(' · 选用 '+route['selected'] if route['selected'] else ' · 型号未回报')


def issue_row(issue, routes):
    rank = SEVERITY.index(issue['severity'])
    path, _, leaf = issue['path'].replace('\\', '/').rpartition('/')
    where = (':'+str(issue['start_line'])) if issue['start_line'] else ''
    file = leaf+where+('\n'+path if path else '')
    long = [issue['path']+where+'    '+LEVELS[rank]+'    '+issue['state'], '']
    names = []
    for key, f in issue['sources'].items():
        caption = source(routes[key], f.get('reported_model'))
        names.append(caption.replace(' · 客户端 · ', ' · '))
        long.extend(['来源：'+caption+'    '+LEVELS[SEVERITY.index(f['severity'])], '线路：'+key, f['content'], ''])
    if not names:
        names.append('上次记录 · '+issue['state'])
        long.extend([issue['content'], ''])
    for key, check in issue.get('checks', {}).items():
        long.extend([key+'    '+check['status'], check['evidence'], ''])
    text = ' '.join(issue['content'].split())
    short = names[:2]
    if len(names)>2:
        short[1] = '另有 '+str(len(names)-1)+' 路 · 查看详情'
    return (LEVELS[rank], text, file, '\n'.join(short)), rank, '\n'.join(long)


def route_row(r, n):
    details = [r['label'], '实际回报型号：'+('、'.join(r['reported']) or '未提供'), '']
    failed = [f"第 {e['batch']} 批{e['state']} · {e['reason']}" for e in r['errors']]
    missed = [p+' · '+reason for p, reason in r['missing'].items()]
    details.extend(failed)
    if missed:
        details.extend(['', '未覆盖文件', *missed])
    message = (failed or missed or [f"返回 {r['count']} 条意见（合并前）"])[0]
    caption = source(r, '、'.join(r['reported']))
    rank = 0 if failed else 1 if missed else 4
    return (r['state'], message, f"{r['reviewed']} / {n} 个文件", caption), rank, '\n'.join(details)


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
            return '<qt>'+escape(detail[:850]).replace('\n','<br>')+'</qt>'
        if role == Qt.ForegroundRole:
            return QColor((TONES[rank],'#1b3147','#315889','#146a62')[col])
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
            QTableView {border:0;alternate-background-color:#f7f9fc;}
            QTableView::item {padding:4px 9px;border-bottom:1px solid #e8eef4;}
            QHeaderView::section {background:#f2f6fa;color:#455d76;font-size:12px;
                                  padding:6px 9px;border:0;border-bottom:1px solid #dee6ef;}
        """)

    def fit(self):
        if self.rows.headers:
            self.horizontalHeader().setSectionResizeMode(1, QHeaderView.Stretch)
            width = self.viewport().width()
            self.setColumnWidth(0, 86)
            self.setColumnWidth(2, max(120, int(width*.21)))
            self.setColumnWidth(3, max(177, int(width*.29)))

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.fit()


class ReviewResults(QStackedWidget):
    """Keep old plain reports and Flutter regression output readable."""
    def __init__(self, plain):
        super().__init__()
        self.plain = plain
        self.legacy = ReadingPane('报告正文', plain)
        self.addWidget(self.legacy)
        panel, box = frame(vertical=True, gap=0)
        panel.setObjectName('reviewPanel')
        panel.setStyleSheet('QFrame#reviewPanel{background:#fff}')
        self.addWidget(panel)
        bar, row = frame(margin=(12,5,12,5), gap=7)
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
        self.alert = label('')
        self.alert.setStyleSheet('padding:5px 14px;background:#fff5e8;color:#914311')
        self.alert.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        box.addWidget(self.alert)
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
            routes = {r['label']:r for r in data['route_results']}
            if not routes or type(data['complete']) is not bool or type(data['stale']) is not bool:
                raise ValueError()
            current, past = [], []
            for x in data['issues']:
                (current if x['sources'] else past).append(issue_row(x, routes))
            status = [route_row(r, len(data['files'])) for r in routes.values()]
            for f in data.get('selected_excluded', []):
                note = f['path']+' · '+f.get('reason','本机排除')
                status.append((('未发送', note, '本机排除', '所选文件'), 1, note))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            self.legacy.setPlainText(text or '暂无结果。完成任务后会在此显示，过往记录可在左侧查看。')
            return
        self.key = folder,text
        self.groups = [current, status, past]
        self.legacy.clear()
        complete = data['complete']
        message = ('结果已过期' if data['stale'] else '已取消' if data.get('cancelled') else
                   '覆盖完整' if complete else '覆盖不完整')
        fg,bg = (TONES[4],PALE[4]) if complete else (TONES[1],PALE[1])
        self.state.setText(message)
        self.state.setStyleSheet(f'background:{bg};color:{fg};border-radius:6px;padding:5px 8px;font-weight:bold')
        warnings = [f'{cells[3]}  ·  {cells[1]}' for cells, rank, _ in status if rank != 4]
        self.alert.setVisible(bool(warnings))
        if warnings:
            self.alert.setText((f'{len(warnings)} 项异常，查看线路   ' if len(warnings)>1 else '')+warnings[0].splitlines()[0])
            self.alert.setToolTip('<qt>'+escape('\n'.join(warnings)[:850]).replace('\n','<br>')+'</qt>')
        self.tabs[0].setText(f'问题  {len(current)}')
        self.tabs[1].setText(f'线路  {len(routes)}'+(f' · 异常 {len(warnings)}' if warnings else ''))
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
            self.empty.setText('本轮未返回问题；请结合覆盖状态与线路结果判断。')
            self.body.setCurrentWidget(self.empty)
            return
        headers = ('状态','返回情况','已审文件','工具与型号') if mode==1 else ('级别','问题摘要','文件与位置','反馈来源')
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
        body = ReadingPane('反馈详情')
        body.setPlainText(text)
        layout.addWidget(body,1)
        layout.addWidget(btn('关闭',popup.accept,kind='primary'),0,Qt.AlignRight)
        popup.exec()
