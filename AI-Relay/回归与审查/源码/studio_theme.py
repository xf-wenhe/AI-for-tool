"""AI Relay native desktop style and line icons."""
import os
import sys
from pathlib import Path
from functools import lru_cache
from relay_platform import APP_HOME, MAC, WINDOWS
if (APP_HOME / 'desktop').is_dir():
    sys.path.insert(0, str(APP_HOME / 'desktop'))
from PySide6.QtCore import Qt, QSize, QRectF, QByteArray
from PySide6.QtWidgets import (QFrame,QLabel,QPushButton,QHBoxLayout,QVBoxLayout,QToolButton,
                              QComboBox,QStyle,QStyledItemDelegate,QProxyStyle,QApplication)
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

STYLE="""
QWidget{font: 13px "Microsoft YaHei UI";color:#192c41;}
QMainWindow,QDialog,QFrame#main{background:#f4f6f9;}
QLabel,QFrame{border:none;background:transparent}
QFrame#rail{background:#142339} QLabel#brand{font:bold 21px "Segoe UI";color:#fff}
QLabel#brandMark{background:#0c9584;border-radius:10px}
QLabel#eyebrow{color:#889bb3;font-size:11px;font-weight:600;letter-spacing:1px}
QLabel#railInfo{color:#aac0d4;font-size:12px;}
QFrame#rule{background:#2a3a51} QFrame#line{background:#e6ebf0}
QFrame#card,QFrame#top{background:white;border:1px solid #e0e6ee;border-radius:12px}
QFrame#top{border-radius:0;border:none;border-bottom:1px solid #e1e7ef}
QFrame#header{background:#f6f8fb;border-bottom:1px solid #e7ebef}
QFrame#row{background:white;border-bottom:1px solid #ecf0f4}
QFrame#row:hover{background:#f7fbfb}
QFrame#foot{background:#fff;border-top:1px solid #e3e9ef}
QLabel#title{font-size:23px;font-weight:bold;letter-spacing:1px}
QLabel#h{font-size:15px;font-weight:bold}
QLabel#muted{font-size:12px;color:#67788b}
QLabel#quiet{font-size:12px;color:#748498;}
QLabel#green{font-size:12px;font-weight:600;color:#087568;background:#e2f6f1;border-radius:6px;padding:4px 8px}
QLabel#number{font:bold 23px 'Segoe UI';color:#182e45}
QLabel#mono{font:13px Consolas;color:#53677c}
QPushButton{background:white;border:1px solid #d6dee8;border-radius:7px;min-height:32px;padding:0 12px;font-weight:500}
QPushButton:hover{background:#f0f6f8;border-color:#a6b9c9}
QPushButton:pressed{background:#dce9ed}
QPushButton:disabled{color:#97a4b3;background:#f3f5f8;border-color:#e2e8ef}
QPushButton#nav,QPushButton#dark{background:transparent;border:none;min-height:42px;border-radius:8px;text-align:left;padding:0 13px;color:#c2cde0;font-size:14px}
QPushButton#nav:hover,QPushButton#dark:hover{background:#20324c}
QPushButton#nav:checked{background:#244858;color:#fff;font-weight:bold}
QPushButton#primary{background:#087e70;border:1px solid #087e70;color:white;font-weight:bold;padding:0 16px}
QPushButton#primary:hover{background:#08695f}
QPushButton#primary:disabled{background:#87bcb5;border-color:#87bcb5}
QPushButton#flat,QPushButton#accent,QPushButton#tab{border:none;background:transparent;min-height:30px;border-radius:6px;padding:0 7px;color:#465a71}
QPushButton#accent{color:#007769;font-weight:bold}
QPushButton#flat:hover,QPushButton#accent:hover,QPushButton#tab:hover{background:#eaf1f4}
QPushButton#tab{font-size:14px;min-height:39px;padding:0 10px;border-radius:0;color:#6a798b;}
QPushButton#tab:checked{font-weight:bold;color:#007768;border-bottom:2px solid #008c7c}
QComboBox,QLineEdit{background:#fff;border:1px solid #dbe2eb;border-radius:6px;min-height:31px;padding:0 9px;}
QComboBox{padding-right:24px}QComboBox::drop-down{border:0;width:23px;}QComboBox::down-arrow{image:none}
QComboBox QLineEdit{border:0;padding:0;min-height:23px;}
QComboBox:hover,QLineEdit:hover{border-color:#98acbb}
QComboBox:focus,QLineEdit:focus{border:1px solid #198b7d}
QComboBox:disabled{background:#f6f8fa;color:#75859a}
QAbstractItemView,QMenu{background:white;border:1px solid #dbe2eb;selection-background-color:#def2ee;selection-color:#11645b;outline:0;}
QAbstractItemView::item,QMenu::item{min-height:25px;padding:4px 10px}
QMenu::item:selected{background:#e2f5f0}
QCheckBox{spacing:7px}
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

