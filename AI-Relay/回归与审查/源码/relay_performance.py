"""Virtual, scoped Git change list. Only visible cells need Qt item data."""
from studio_theme import btn, frame, icon, label
from PySide6.QtCore import QAbstractTableModel, QEvent, QModelIndex, QPointF, QRectF, QSize, Qt, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPainterPath, QPen
from PySide6.QtWidgets import QHeaderView, QSizePolicy, QStyle, QStyledItemDelegate, QTableView

DISPLAY, CHECK, ICON = Qt.DisplayRole.value, Qt.CheckStateRole.value, Qt.DecorationRole.value
TIP, DATA, COLOR = Qt.ToolTipRole.value, Qt.UserRole.value, Qt.ForegroundRole.value
ROLES = (DISPLAY, CHECK, ICON, TIP, DATA, COLOR)
NORMAL = Qt.ItemIsEnabled | Qt.ItemIsSelectable
CHECKABLE = NORMAL | Qt.ItemIsUserCheckable


def parent_module(path, directories):
    """A submodule may be mounted below several ordinary folders."""
    parent = path.rpartition('/')[0]
    while parent and parent not in directories:
        parent = parent.rpartition('/')[0]
    return parent


class ChangeModel(QAbstractTableModel):
    changed = Signal()

    def __init__(self, view):
        super().__init__(view)
        self.file_icon = icon('code', '#528290', 17)
        self.folder_icon = icon('folder', '#087568', 17)
        self.muted, self.green = QColor('#697b8d'), QColor('#087568')
        self.replace([], set(), set(), set())

    def replace(self, items, directories, selectable, chosen, current=''):
        self.beginResetModel()
        self.available = selectable
        self.chosen = chosen
        self.members = {path:set() for path in directories}
        self.parents = {d:parent_module(d,directories) for d in directories}
        self.groups = {'':items}
        if directories:
            self.groups = {d:[] for d in directories}
            self.groups[''] = []
            ordered = sorted(directories)
            for path in ordered:
                self.groups[self.parents[path]].append((path,'',None))
            # Files often share a directory. Resolve nearest module once per
            # bucket, and propagate complete membership sets bottom-up.
            owners = {}
            for item in items:
                path = item[0]
                parent = path.rpartition('/')[0]
                folder = owners.get(parent)
                if folder is None:
                    folder = owners[parent] = parent_module(path,directories)
                self.groups[folder].append(item)
                if folder and path in selectable:
                    self.members[folder].add(path)
            for folder in reversed(ordered):
                parent = self.parents[folder]
                if parent:
                    self.members[parent].update(self.members[folder])
        self.folder = current if current in self.groups else ''
        self.rows = self.groups[self.folder]
        self.counts = {}
        self.stale = False
        self.endResetModel()

    def enter(self, folder):
        self.beginResetModel()
        self.folder = folder
        self.rows = self.groups[folder]
        self.endResetModel()

    def rowCount(self, parent=QModelIndex()):
        return 0 if parent.isValid() else len(self.rows)

    def columnCount(self, parent=QModelIndex()):
        return 0 if parent.isValid() else 3

    def flags(self, index):
        if not index.isValid():
            return Qt.NoItemFlags
        path = self.rows[index.row()][0]
        if path not in self.members and path not in self.available:
            return Qt.NoItemFlags
        if index.column() or (path in self.members and not self.members[path]):
            return NORMAL
        return CHECKABLE

    def count(self, path):
        if path not in self.counts:
            self.counts[path] = len(self.members[path] & self.chosen)
        return self.counts[path]

    def data(self, index, role=DISPLAY):
        if role not in ROLES or not index.isValid():
            return None
        path, detail, batch = self.rows[index.row()]
        col = index.column()
        folder = path in self.members
        if role == CHECK:
            if col:
                return None
            if folder:
                n = self.count(path)
                if not self.members[path]:
                    return None
                if 0 < n < len(self.members[path]):
                    return Qt.PartiallyChecked
                return Qt.Checked if n else Qt.Unchecked
            if path in self.available:
                return Qt.Checked if path in self.chosen else Qt.Unchecked
            return None
        if role == ICON:
            return (self.folder_icon if folder else self.file_icon) if col==0 else None
        if self.stale and path in self.available:
            detail, batch = '', None
        if role == DATA:
            return path if col==0 else batch if col==2 else None
        if role == COLOR:
            if folder or (col==2 and batch is not None):
                return self.green
            return self.muted if col else None
        if role == TIP:
            if folder:
                return path + '\n双击进入子模块 · 勾选包含全部可审文件'
            return detail if col==2 else path
        if col == 2:
            return f'子模块  {self.count(path)} / {len(self.members[path])}' if folder else detail
        short = path[len(self.folder)+1:] if self.folder else path
        directory, _, name = short.rpartition('/')
        return name if col==0 else directory or '.'

    def setData(self, index, value, role=Qt.EditRole):
        if role!=CHECK or index.column()!=0 or self.flags(index)!=CHECKABLE:
            return False
        path = self.rows[index.row()][0]
        paths = self.members[path] if path in self.members else (path,)
        self._mark(paths, value in (Qt.Checked, Qt.Checked.value), index)
        return True

    def mark_all(self, checked):
        paths = self.members[self.folder] if self.folder else self.available
        self._mark(paths, checked)

    def _mark(self, paths, checked, index=None):
        size = len(self.chosen)
        if checked:
            self.chosen.update(paths)
        else:
            self.chosen.difference_update(paths)
        if len(self.chosen)==size:
            return
        self.counts.clear()
        self.changed.emit()
        if index is None:
            self.repaint_rows()
        else:
            self.dataChanged.emit(index, self.index(index.row(),2))

    def repaint_rows(self):
        if self.rows:
            self.dataChanged.emit(self.index(0,0), self.index(len(self.rows)-1,2))


BOX_SIZE = 18
BOX_LEFT = 12
BOX_HOT_RIGHT = 46
ROW_HEIGHT = 36


class ChangeDelegate(QStyledItemDelegate):
    """High-contrast checkboxes and clean rows for the scoped change table."""

    def __init__(self, tree):
        super().__init__(tree)
        self.tree = tree

    def sizeHint(self, option, index):
        return QSize(super().sizeHint(option, index).width(), ROW_HEIGHT)

    def editorEvent(self, event, model, option, index):
        if index.column() == 0 and event.type() == QEvent.MouseButtonRelease:
            if event.button() != Qt.LeftButton:
                return False
            x = event.position().x() - option.rect.left()
            if 0 <= x <= BOX_HOT_RIGHT:
                if index.flags() & Qt.ItemIsUserCheckable:
                    cur = model.data(index, CHECK)
                    checked = cur in (Qt.Checked, Qt.Checked.value)
                    value = Qt.Unchecked if checked else Qt.Checked
                    model.setData(index, value, CHECK)
                return True
        return super().editorEvent(event, model, option, index)

    def paint(self, painter, option, index):
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing, True)
        rect = option.rect
        row = index.row()
        enabled = bool(index.flags() & Qt.ItemIsEnabled)
        selected = bool(option.state & QStyle.State_Selected)
        hovered = self.tree._hover_row == row

        if selected:
            bg = QColor('#e5f5f0')
        elif hovered and enabled:
            bg = QColor('#f1f8f6')
        else:
            bg = QColor('#ffffff')
        painter.fillRect(rect, bg)
        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor('#e7eef3'))
        painter.drawRect(rect.left(), rect.bottom(), rect.width(), 1)

        col = index.column()
        if col == 0:
            self._checkbox(painter, QRectF(rect.left() + BOX_LEFT,
                           rect.center().y() - BOX_SIZE / 2, BOX_SIZE, BOX_SIZE),
                           index, enabled, hovered and enabled)
            ico = index.data(Qt.DecorationRole)
            if ico is not None:
                ico.paint(painter, rect.left() + 40, int(rect.center().y() - 8), 16, 16)
            text = str(index.data(DISPLAY) or '')
            font = painter.font()
            font.setPixelSize(13)
            folder = index.data(DATA) in self.tree.changes.members
            font.setWeight(QFont.DemiBold if folder else QFont.Normal)
            painter.setFont(font)
            if not enabled:
                color = QColor('#9aa7b5')
            else:
                fg = index.data(COLOR)
                color = QColor(fg) if isinstance(fg, QColor) else QColor('#1b2f42')
            painter.setPen(color)
            left = rect.left() + 64
            box = QRectF(left, rect.top(), max(10, rect.right() - left - 8), rect.height())
            elided = painter.fontMetrics().elidedText(text, Qt.ElideMiddle, int(box.width()))
            painter.drawText(box, int(Qt.AlignVCenter | Qt.AlignLeft), elided)
        else:
            text = str(index.data(DISPLAY) or '')
            if col == 1 and text == '.':
                text = ''
            font = painter.font()
            font.setPixelSize(12)
            painter.setFont(font)
            fg = index.data(COLOR)
            color = QColor(fg) if isinstance(fg, QColor) else QColor('#61748a')
            if not enabled:
                color = QColor('#9aa7b5')
            painter.setPen(color)
            box = QRectF(rect.left() + 4, rect.top(), max(10, rect.width() - 16), rect.height())
            elided = painter.fontMetrics().elidedText(text, Qt.ElideRight, int(box.width()))
            painter.drawText(box, int(Qt.AlignVCenter | Qt.AlignLeft), elided)
        painter.restore()

    @staticmethod
    def _checkbox(painter, box, index, enabled, hovered):
        state = index.data(CHECK) if enabled else None
        if state is None:
            painter.setBrush(QColor('#f2f5f8'))
            painter.setPen(QPen(QColor('#d8e0e8'), 1.2))
            painter.drawRoundedRect(box, 4.5, 4.5)
            return
        if state in (Qt.Checked, Qt.PartiallyChecked, Qt.Checked.value, Qt.PartiallyChecked.value):
            accent = QColor('#087e70') if enabled else QColor('#9dbbb6')
            painter.setBrush(accent)
            painter.setPen(QPen(accent.darker(105), 1))
            painter.drawRoundedRect(box, 4.5, 4.5)
            painter.setBrush(Qt.NoBrush)
            painter.setPen(QPen(QColor('#ffffff'), 2.1, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
            if state in (Qt.PartiallyChecked, Qt.PartiallyChecked.value):
                painter.drawLine(QPointF(box.left() + 4.3, box.center().y()),
                                 QPointF(box.right() - 4.3, box.center().y()))
            else:
                path = QPainterPath(QPointF(box.left() + 3.8, box.top() + 9.4))
                path.lineTo(box.left() + 7.4, box.top() + 12.9)
                path.lineTo(box.right() - 3.4, box.top() + 5.1)
                painter.drawPath(path)
        else:
            painter.setBrush(QColor('#ffffff'))
            painter.setPen(QPen(QColor('#0a8979') if hovered else QColor('#8b9cb0'), 1.5))
            painter.drawRoundedRect(box, 4.5, 4.5)


class ChangeTree(QTableView):
    openFile = Signal(str, object)

    def __init__(self):
        super().__init__()
        self._hover_row = -1
        self.changes = ChangeModel(self)
        self.setModel(self.changes)
        self.setItemDelegate(ChangeDelegate(self))
        self.setMouseTracking(True)
        self.horizontalHeader().hide()
        self.verticalHeader().hide()
        self.verticalHeader().setSectionResizeMode(QHeaderView.Fixed)
        self.verticalHeader().setDefaultSectionSize(ROW_HEIGHT)
        self.setShowGrid(False)
        self.setWordWrap(False)
        self.setSelectionBehavior(QTableView.SelectRows)
        self.setSelectionMode(QTableView.SingleSelection)
        self.setAlternatingRowColors(False)
        self.setStyleSheet('QTableView{border:none;background:white;outline:0;}'
                           'QTableView::item{padding:0px;}')
        self.horizontalHeader().setStretchLastSection(False)
        self.horizontalHeader().setSectionResizeMode(1,QHeaderView.Stretch)
        self.setColumnWidth(0,316)
        self.setColumnWidth(2,155)
        self.doubleClicked.connect(self._open)
        self.panel, layout = frame(vertical=True, gap=0)
        self.nav, bar = frame('header', margin=(10,1,14,1))
        self.back = btn('返回上层', self.up, 'left', 'flat')
        self.home = btn('项目根目录', lambda:self.enter(''), 'folder', 'flat')
        self.trail = label('', 'mono')
        self.trail.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Preferred)
        bar.addWidget(self.back)
        bar.addWidget(self.home)
        bar.addWidget(self.trail, 1)
        bar.addWidget(label('双击进入子模块或查看差异', 'muted'))
        self.nav.hide()
        layout.addWidget(self.nav)
        layout.addWidget(self, 1)

    def showEvent(self, event):
        super().showEvent(event)
        # The global style disables automatic fills while polishing. With a solid
        # table background Qt can blit the old rows and paint just the exposed strip.
        self.viewport().setAutoFillBackground(True)

    def viewportEvent(self, event):
        et = event.type()
        if et == QEvent.MouseMove:
            index = self.indexAt(event.position().toPoint())
            row = index.row() if index.isValid() else -1
        elif et in (QEvent.Leave, QEvent.Hide):
            row = -1
        else:
            return super().viewportEvent(event)
        if row != self._hover_row:
            self._hover_row = row
            self.viewport().update()
        return super().viewportEvent(event)

    def clear(self):
        self.changes.replace([],set(),set(),set())
        self.nav.hide()

    def replace(self, items, directories, selectable, chosen, keep_folder=False):
        current = self.changes.folder if keep_folder else ''
        self.changes.replace(items, directories, selectable, chosen, current)
        self._path()

    def _path(self):
        path = self.changes.folder
        self.nav.setVisible(bool(self.changes.members))
        self.back.setEnabled(bool(path))
        self.home.setEnabled(bool(path))
        self.trail.setText(' / ' + path if path else '')
        self.trail.setToolTip(path)

    def _open(self, index):
        if not index.isValid() or not index.flags() & Qt.ItemIsEnabled:
            return
        path = index.siblingAtColumn(0).data(DATA)
        if path in self.changes.members:
            self.enter(path)
        else:
            self.openFile.emit(path, index.siblingAtColumn(2).data(DATA))

    def enter(self, folder):
        self.changes.enter(folder)
        self._path()
        self.scrollToTop()
        self.setFocus()

    def up(self):
        if self.changes.folder:
            self.enter(self.changes.parents[self.changes.folder])

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Enter, Qt.Key_Return):
            self._open(self.currentIndex())
            return
        if event.key()==Qt.Key_Backspace and self.changes.folder:
            self.up()
            return
        super().keyPressEvent(event)
