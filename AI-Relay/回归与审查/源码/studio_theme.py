"""AI Relay native desktop style and line icons."""
import os
import sys
import tempfile
from pathlib import Path
from functools import lru_cache
from relay_platform import APP_HOME, MAC, WINDOWS
if (APP_HOME / 'desktop').is_dir():
    sys.path.insert(0, str(APP_HOME / 'desktop'))
from PySide6.QtCore import Qt, QSize, QRectF, QByteArray, Signal
from PySide6.QtWidgets import (QFrame,QLabel,QPushButton,QHBoxLayout,QVBoxLayout,QToolButton,
                              QComboBox,QStyle,QStyledItemDelegate,QProxyStyle,QApplication,QSplitter,QSplitterHandle)
from PySide6.QtGui import QPixmap,QIcon,QPainter,QColor,QPen
from PySide6.QtSvg import QSvgRenderer

PATHS={
 'logo':'M4 6h11l4 4-4 4H4 M20 18H9l-4-4 4-4h11',
 'review':'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 12l3 3 5-6',
 'test':'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
 'clock':'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2',
 'folder':'M3 7V5q0-1 2-1h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2Z M3 10h18',
 'branch':'M6 3v13 M6 17a2 2 0 1 1 0 4 2 2 0 1 1 0-4M18 3a2 2 0 1 1 0 4 2 2 0 1 1 0-4M18 7q0 9-12 9',
 'play':'M6 4l14 8-14 8z','plus':'M12 5v14M5 12h14',
 'save':'M5 3h11l5 5v13H3V3zM8 3v6h8V3M8 20v-6h8v6',
 'refresh':'M3 5v6h6M21 19v-6h-6M3 11a9 9 0 0 1 16-5M21 13a9 9 0 0 1-16 5',
 'more':'M5 12h.1M12 12h.1M19 12h.1',
 'paper':'M6 3h8l5 5v13H5V3zM13 3v6h6M9 13h6M9 17h5',
 'code':'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
 'box':'M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 4 8-4M12 11v10',
 'users':'M3 6h18v12H3zM8 21h8M12 18v3M7 10l2 2-2 2M12 14h4',
 'copy':'M9 9h11v12H9zM5 16H3V3h11v2',
 'wallet':'M20 8H4q-2-3 2-4h12v4M3 6v12q0 2 2 2h15V8M21 12h-6v4h6z',
 'close':'M6 6l12 12M18 6L6 18','down':'M7 9l5 5 5-5','up':'M7 15l5-5 5 5',
 'left':'M15 6l-6 6 6 6','right':'M9 6l6 6-6 6',
 'lock':'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 'check':'M5 12l5 5 9-10','send':'M3 10L21 3l-7 18-3-8zM11 13L21 3',
 'stop':'M6 6h12v12H6z','open':'M14 4h6v6M20 4L9 15M10 4H4v16h16v-6'
}

@lru_cache(maxsize=180)
def icon(name,color='#465569',size=18):
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="{PATHS[name]}" stroke="{color}" stroke-width="{3.5 if name=="more" else 1.8}" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg>'
    if name=='logo':
        svg="""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
        <defs><linearGradient id="bg" x1="0%" y1="0%" x2="90%" y2="100%">
        <stop stop-color="#20beff"/><stop offset=".48" stop-color="#4359f2"/>
        <stop offset="1" stop-color="#9b35df"/></linearGradient></defs>
        <rect width="64" height="64" rx="15" fill="url(#bg)"/>
        <g stroke="#cdf5ff" stroke-width="3" stroke-linecap="round" fill="none">
        <path d="M23 11v6m9-6v6m9-6v6M23 47v6m9-6v6m9-6v6M11 23h6m-6 9h6m-6 9h6M47 23h6m-6 9h6m-6 9h6"/>
        <rect x="17" y="17" width="30" height="30" rx="6" stroke="white"/>
        <path d="M24 32l6 6 11-12" stroke="#fff" stroke-width="4.5" stroke-linejoin="round"/></g></svg>"""
    pix=QPixmap(size*2,size*2)
    pix.fill(Qt.transparent)
    painter=QPainter(pix)
    QSvgRenderer(QByteArray(svg.encode())).render(painter)
    painter.end()
    pix.setDevicePixelRatio(2)
    return QIcon(pix)

def label(text,kind=''):
    w=QLabel(text)
    w.setTextFormat(Qt.PlainText)
    w.setObjectName(kind)
    return w

def frame(kind='',vertical=False,margin=0,gap=8):
    w=QFrame()
    w.setObjectName(kind)
    b=(QVBoxLayout if vertical else QHBoxLayout)(w)
    b.setContentsMargins(*((margin,)*4 if type(margin)==int else margin))
    b.setSpacing(gap)
    return w,b

def btn(text,fn=None,symbol=None,kind='btn',tip=''):
    w=QPushButton(text)
    w.setObjectName(kind)
    w.setCursor(Qt.PointingHandCursor)
    if symbol:
        color={'primary':'#ffffff','accent':'#057b6c','nav':'#a9b8cc','dark':'#a9b8cc'}.get(kind,'#4b6078')
        w.setIcon(icon(symbol,color,17))
        w.setIconSize(QSize(17,17))
    if not text:
        w.setFixedSize(31,31)
    if fn:
        w.clicked.connect(lambda checked=False:fn())
    if tip:
        w.setToolTip(tip)
    return w

class Combo(QComboBox):
    def __init__(self,values=(),editable=False):
        super().__init__()
        self.addItems(list(values))
        self.setEditable(editable)
        self.setInsertPolicy(QComboBox.NoInsert)
        self.setSizeAdjustPolicy(QComboBox.AdjustToMinimumContentsLengthWithIcon)
        self.setItemDelegate(QStyledItemDelegate(self))
        self.view().setMinimumWidth(218)
        self.setMinimumWidth(92)
        self.setMaxVisibleItems(13)
        self.setCursor(Qt.PointingHandCursor)
    def wheelEvent(self,event):
        event.ignore()
    def paintEvent(self,event):
        super().paintEvent(event)
        p=QPainter(self)
        icon('down','#667990',16).paint(p,self.width()-24,(self.height()-16)//2,16,16)
        p.end()

class WorkspaceHandle(QSplitterHandle):
    """Paint the full drag target independent of the platform splitter style."""
    def __init__(self, orientation, splitter):
        super().__init__(orientation, splitter)
        self.setFocusPolicy(Qt.StrongFocus)
        self.setCursor(Qt.SplitVCursor)
        self.setAccessibleName('调整结果区高度')
        tip = '上下拖动；Tab 聚焦后按 ↑ ↓，Home 扩大结果，End 扩大配置，双击恢复'
        self.setToolTip(tip)
        self.setAccessibleDescription(tip)
        self.setAttribute(Qt.WA_Hover)

    def paintEvent(self, _):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        active = self.underMouse() or self.hasFocus()
        middle = self.height()/2
        scale = self.width()/2
        painter.setPen(QPen(QColor('#c1cfdb'), 1))
        painter.drawLine(6, round(middle), max(6,round(scale)-66), round(middle))
        painter.drawLine(round(scale)+66, round(middle), max(0,self.width()-6), round(middle))
        painter.setPen(QPen(QColor('#247968' if active else '#b9c8d4'), 1.15))
        painter.setBrush(QColor('#ccefe6' if active else '#ecf3f6'))
        painter.drawRoundedRect(QRectF(scale-62,middle-9,min(self.width(),124),18),6,6)
        painter.setPen(QColor('#164b43' if active else '#425d70'))
        x,y = round(scale-41), round(middle)
        painter.drawLine(x,y-4,x,y+4)
        painter.drawLine(x,y-4,x-2,y-2)
        painter.drawLine(x,y-4,x+2,y-2)
        painter.drawLine(x,y+4,x-2,y+2)
        painter.drawLine(x,y+4,x+2,y+2)
        painter.drawText(QRectF(scale-32,middle-9,88,18), Qt.AlignCenter, '拖动调整高度')
        painter.end()

    def enterEvent(self, event):
        super().enterEvent(event)
        self.update()

    def leaveEvent(self, event):
        super().leaveEvent(event)
        self.update()

    def focusInEvent(self, event):
        super().focusInEvent(event)
        self.update()

    def focusOutEvent(self, event):
        super().focusOutEvent(event)
        self.update()

    def mouseDoubleClickEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.splitter().reset_split()
            event.accept()
        else:
            super().mouseDoubleClickEvent(event)

    def keyPressEvent(self, event):
        key = event.key()
        splitter = self.splitter()
        i = splitter.indexOf(self)
        if i > 0 and key in (Qt.Key_Up, Qt.Key_Down, Qt.Key_Home, Qt.Key_End):
            low, high = splitter.getRange(i)
            step = 42 if event.modifiers() & Qt.ShiftModifier else 18
            pos = low if key==Qt.Key_Home else high if key==Qt.Key_End else self.y()+(step if key==Qt.Key_Down else -step)
            self.moveSplitter(self.closestLegalPosition(pos))
            event.accept()
        else:
            super().keyPressEvent(event)


class WorkspaceSplit(QSplitter):
    """Two visible panes; remember drag ratios per page, never in user settings."""
    focused = Signal(bool)
    DEFAULT = (0.43, 0.27)

    def __init__(self):
        super().__init__(Qt.Vertical)
        self.setChildrenCollapsible(False)
        self.setHandleWidth(24)
        self.setOpaqueResize(True)
        self.page = 0
        self.ratio = {}
        self.expanded = None
        self.splitterMoved.connect(self.remember)

    def createHandle(self):
        return WorkspaceHandle(self.orientation(), self)

    def use_page(self, page):
        self.expanded = None
        self.focused.emit(False)
        self.page = page
        if page == 2:
            self.setSizes([0,0,1000])
        else:
            self.apply_ratio(self.ratio.get(page, self.DEFAULT[page]))

    def apply_ratio(self, ratio):
        top = round(max(0.18,min(0.68,ratio))*1000)
        self.setSizes([top if self.page==0 else 0,top if self.page==1 else 0,1000-top])

    def remember(self, *_):
        if self.page not in (0,1):
            return
        if self.expanded is not None:
            self.expanded = None
            self.focused.emit(False)
        sizes = self.sizes()
        total = sizes[self.page]+sizes[2]
        if total > 0:
            self.ratio[self.page]=sizes[self.page]/total

    def reset_split(self):
        if self.page in (0,1):
            self.ratio.pop(self.page,None)
            self.use_page(self.page)

    def toggle_result(self):
        if self.page not in (0,1):
            return
        if self.expanded is None:
            self.expanded = self.ratio.get(self.page,self.DEFAULT[self.page])
            self.setSizes([1 if self.page==0 else 0, 1 if self.page==1 else 0, 1000])
            self.focused.emit(True)
        else:
            ratio, self.expanded = self.expanded, None
            self.apply_ratio(ratio)
            self.focused.emit(False)


def _checkbox_assets():
    """Write white check/dash SVGs so QSS checkboxes keep crisp marks on dark fill."""
    try:
        folder = Path(tempfile.gettempdir()) / 'ai-relay-review-ui'
        folder.mkdir(parents=True, exist_ok=True)
        assets = {
            'check-white.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">'
                               '<path d="M4 9.3l3.3 3.3L14 5.4" fill="none" stroke="#ffffff" stroke-width="2.2" '
                               'stroke-linecap="round" stroke-linejoin="round"/></svg>',
            'dash-white.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">'
                              '<rect x="4" y="7.8" width="10" height="2.4" rx="1.2" fill="#ffffff"/></svg>',
        }
        urls = {}
        for name, svg in assets.items():
            path = folder / name
            data = svg.encode('utf-8')
            if not path.is_file() or path.read_bytes() != data:
                path.write_bytes(data)
            urls[name] = path.as_posix()
        return urls
    except OSError:
        return {}


_CB = _checkbox_assets()
_CB_CHECK = f'image:url("{_CB["check-white.svg"]}");' if 'check-white.svg' in _CB else ''
_CB_DASH = f'image:url("{_CB["dash-white.svg"]}");' if 'dash-white.svg' in _CB else ''

STYLE="""
QWidget{font: 13px "Microsoft YaHei UI";color:#192c41;}
QMainWindow,QDialog,QFrame#main{background:#edf2f6;}
QLabel,QFrame{border:none;background:transparent}
QFrame#rail{background:#15273b} QLabel#brand{font:bold 21px "Segoe UI";color:#fff}
QLabel#brandMark{background:transparent;border-radius:10px}
QLabel#eyebrow{color:#889bb3;font-size:11px;font-weight:600;letter-spacing:1px}
QLabel#railInfo{color:#aac0d4;font-size:12px;}
QFrame#rule{background:#2a3a51} QFrame#line{background:#d3dee8}
QFrame#card,QFrame#top{background:white;border:1px solid #b8c8d6;border-radius:11px}
QFrame#top{border-radius:0;border:none;border-bottom:1px solid #d3dfe9}
QFrame#header{background:#ffffff;border-bottom:1px solid #d5e1ec}
QFrame#row{background:white;border-bottom:1px solid #dde7ef}
QFrame#row:hover{background:#f2f9f7}
QFrame#foot{background:#fff;border-top:1px solid #d3dee8}
QFrame#workspaceHeader{background:#fff;border:1px solid #b8c8d6;border-radius:11px}
QFrame#sectionHead{background:#f1f6f9;border-bottom:1px solid #d7e3ec}
QFrame#workspaceTabs{background:#f6f9fc}
QLabel#sectionNo{color:#1c665b;background:#e4f4ef;padding:3px 7px;border-radius:5px;font:bold 11px "Segoe UI"}
QLabel#workspaceHint{font-size:12px;color:#51687c}
QLabel#title{font-size:23px;font-weight:bold;letter-spacing:1px}
QLabel#h{font-size:15px;font-weight:bold}
QLabel#muted{font-size:12px;color:#5f7287}
QLabel#quiet{font-size:12px;color:#748498;}
QLabel#green{font-size:12px;font-weight:600;color:#087568;background:#e2f6f1;border-radius:6px;padding:4px 8px}
QLabel#number{font:bold 23px 'Segoe UI';color:#182e45}
QLabel#mono{font:13px Consolas;color:#53677c}
QPushButton{background:white;border:1px solid #bcc9d6;border-radius:7px;min-height:32px;padding:0 12px;font-weight:500}
QPushButton:hover{background:#f0f6f8;border-color:#90a7ba}
QPushButton:pressed{background:#dce9ed}
QPushButton:disabled{color:#97a4b3;background:#f3f5f8;border-color:#dfe7ee}
QPushButton#nav,QPushButton#dark{background:transparent;border:none;min-height:42px;border-radius:8px;text-align:left;padding:0 13px;color:#c2cde0;font-size:14px}
QPushButton#dark{padding-left:9px;padding-right:6px}
QPushButton#nav:hover,QPushButton#dark:hover{background:#20324c}
QPushButton#nav:checked{background:#245268;color:#fff;font-weight:bold;border-left:3px solid #86e0c7;padding-left:10px}
QPushButton#primary{background:#087e70;border:1px solid #087e70;color:white;font-weight:bold;padding:0 16px}
QPushButton#primary:hover{background:#08695f}
QPushButton#primary:disabled{background:#87bcb5;border-color:#87bcb5}
QPushButton#flat,QPushButton#accent,QPushButton#tab{border:none;background:transparent;min-height:30px;border-radius:6px;padding:0 7px;color:#465a71}
QPushButton#accent{color:#007769;font-weight:bold}
QPushButton#flat:hover,QPushButton#accent:hover,QPushButton#tab:hover{background:#eaf1f4}
QPushButton#tab{font-size:14px;min-height:39px;padding:0 10px;border-radius:0;color:#6a798b;}
QPushButton#tab:checked{font-weight:bold;color:#006354;background:#e9f7f3;border-bottom:2px solid #008c7c}
QPushButton:focus{outline:0;border-color:#0a8979}
QComboBox,QLineEdit{background:#fff;border:1px solid #b4c3d2;border-radius:6px;min-height:31px;padding:0 9px;}
QComboBox{padding-right:24px}QComboBox::drop-down{border:0;width:23px;}QComboBox::down-arrow{image:none}
QComboBox QLineEdit{border:0;padding:0;min-height:23px;}
QComboBox:hover,QLineEdit:hover{border-color:#7f99ad}
QComboBox:focus,QLineEdit:focus{border:1px solid #0a8979}
QComboBox:disabled{background:#f4f6f9;color:#75859a;border-color:#d8e1ea}
QAbstractItemView,QMenu{background:white;border:1px solid #b4c3d2;selection-background-color:#def2ee;selection-color:#11645b;outline:0;}
QAbstractItemView::item,QMenu::item{min-height:25px;padding:4px 10px}
QMenu::item:selected{background:#e2f5f0}
QCheckBox{spacing:8px}
QCheckBox::indicator{width:18px;height:18px;border-radius:4px;border:1.5px solid #7d8fa3;background:#ffffff;}
QCheckBox::indicator:hover{border-color:#0a8979;}
QCheckBox::indicator:checked{background:#087e70;border:1.5px solid #087e70;""" + _CB_CHECK + """}
QCheckBox::indicator:indeterminate{background:#087e70;border:1.5px solid #087e70;""" + _CB_DASH + """}
QCheckBox::indicator:disabled{background:#f2f5f8;border-color:#d8e0e8;}
QCheckBox::indicator:checked:disabled{background:#9cc4be;border-color:#9cc4be;}
QScrollArea,QScrollArea>QWidget>QWidget{border:none;background:white}
QPlainTextEdit{border:0;background:white;selection-background-color:#b8ebe1;selection-color:#132c3e;font:13px "Cascadia Mono","Consolas","Microsoft YaHei UI";padding:10px;}
QScrollBar:vertical{background:transparent;width:9px;margin:1px}
QScrollBar::handle:vertical{background:#c4cfd9;min-height:30px;border-radius:4px}
QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical{height:0}
QScrollBar::add-page:vertical,QScrollBar::sub-page:vertical{background:none}
QToolTip{background:#192c41;color:white;border:none;padding:6px}
QProgressBar{border:none;background:#e8edf2}QProgressBar::chunk{background:#0b9c89}
"""
if not WINDOWS:
    STYLE = (STYLE.replace("Microsoft YaHei UI", "PingFang SC" if MAC else "Noto Sans CJK SC")
             .replace("Segoe UI", "Helvetica Neue" if MAC else "Noto Sans")
             .replace("Consolas", "Menlo" if MAC else "monospace"))

