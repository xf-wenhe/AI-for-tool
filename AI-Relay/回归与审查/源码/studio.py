"""Native review and regression workbench for AI Relay."""
import sys
import os
import subprocess
from relay_platform import WINDOWS, OS_LABEL, initial_project
import json
import time
import threading
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

from studio_theme import STYLE, label, btn, frame, icon, Combo, Qt, QSize, QApplication, WorkspaceSplit

# studio_theme adds the user's existing private desktop dependency directory.
# Check Win32 only afterwards, including installations with private pywin32.
win32gui = None
if WINDOWS:
    try:
        from ctypes.wintypes import MSG
        import win32gui
        import win32api
    except ImportError:
        win32gui = None
from PySide6.QtCore import Signal, QObject, QTimer, QUrl
from importlib.util import find_spec

AUTO_SEND = WINDOWS and win32gui is not None and all(
    find_spec(name) is not None for name in ('win32event', 'win32clipboard', 'win32process', 'comtypes', 'uiautomation'))

from relay_performance import ChangeTree
from PySide6.QtWidgets import (QMainWindow,QWidget,QVBoxLayout,QHBoxLayout,QButtonGroup,QStackedWidget,
    QCheckBox,QFrame,QScrollArea,QPlainTextEdit,QMessageBox,QFileDialog,QMenu,QDialog,QProgressBar,QSizePolicy)
from PySide6.QtGui import QDesktopServices,QTextOption,QFont,QTextCursor,QPainter,QColor
from providers import CODEX,DEFAULT,LEVELS,Provider,Route,MODEL,catalog
from providers import FAMILIES, detected_routes, family_choices, route_binding
from jobs import HOME, repo, snapshot, scan, history
from review_scope import Changes
from change_browser import show_patch, PreviewView
from reviews import patch_problem, _masked
from review_results import ReviewResults
from readable_text import ReadingPane
from reviews import TARGETS,prepare,describe,dispatch,ROUTE_TIMEOUT
from routing_ui import inspect_routes,SETTINGS
from regression import SUITES, regression
from client_review import APPS,reviewer_for,launcher
import review_cli
import cli_setup
import review_policy
import connection
import codex_runtime


def providers():
    result=catalog()
    for api,title in APPS.items():
        name=title+' · 客户端'
        result[name]=Provider(name,api,'desktop://'+title,{'client':(DEFAULT,)})
    return result


def discover_providers():
    # Called by the startup worker, never while opening a combo or adding a row.
    return detected_routes(providers())


def default_reviewers(routes):
    keys=list(family_choices(routes).values())
    if not keys:
        # A direct gateway is never a default sender, even when it's the sole route.
        return [dict(provider='',enabled=False)] if routes else []
    first=dict(provider=keys[0])
    if keys[0]==CODEX:
        first['effort']='medium'
    return [first]+[dict(provider=key,enabled=False) for key in keys[1:2]]


def clear(box):
    while box.count():
        i=box.takeAt(0)
        if i.widget():
            i.widget().hide()
            i.widget().deleteLater()


def line():
    w,_=frame('line')
    w.setFixedHeight(1)
    return w


def scroll():
    sc=QScrollArea()
    sc.setWidgetResizable(True)
    sc.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
    panel,b=frame('',True,0,0)
    b.setAlignment(Qt.AlignTop)
    sc.setWidget(panel)
    return sc,b


def editor():
    w=QPlainTextEdit()
    w.setReadOnly(True)
    w.setUndoRedoEnabled(False)
    w.setWordWrapMode(QTextOption.WrapAnywhere)
    w.setCenterOnScroll(False)
    return w


def prompt(parent,title,text,action):
    d=QDialog(parent)
    d.setWindowTitle(title)
    d.resize(660,425)
    b=QVBoxLayout(d)
    b.setContentsMargins(22,20,22,20)
    b.setSpacing(15)
    b.addWidget(label(title,'h'))
    view=editor()
    view.setPlainText(text)
    b.addWidget(view)
    bar=QHBoxLayout()
    bar.addStretch()
    bar.addWidget(btn('取消',d.reject))
    yes=btn(action,d.accept,'check','primary')
    bar.addWidget(yes)
    b.addLayout(bar)
    return d.exec()==QDialog.Accepted


def show_help_text(parent,text):
    # The guide must remain readable independently of the release extraction
    # lifetime. Keep its copied, plain text inside the app, not in an external
    # viewer opening a path asynchronously. ReadingPane also provides search.
    d=QDialog(parent)
    d.setWindowTitle('AI Relay · 使用说明')
    d.resize(800,580)
    layout=QVBoxLayout(d)
    layout.setContentsMargins(12,12,12,12)
    body=ReadingPane('使用说明',copy_label='复制说明')
    body.setPlainText(text)
    layout.addWidget(body,1)
    actions=QHBoxLayout()
    actions.addStretch()
    actions.addWidget(btn('关闭',d.accept,'check','primary'))
    layout.addLayout(actions)
    try:
        d.exec()
    finally:
        d.deleteLater()


class Events(QObject):
    result=Signal(object,object,object,object)
    notice=Signal(str)
    review=Signal(object,str,object)


class ReviewWait(QWidget):
    """Show progress while the previous report stays out of view."""
    def __init__(self):
        super().__init__()
        v=QVBoxLayout(self)
        v.setSpacing(6)
        v.addStretch()
        self.title=label('','h')
        self.time=label('','green')
        header=QHBoxLayout()
        header.addStretch()
        header.addWidget(self.title)
        header.addSpacing(8)
        header.addWidget(self.time)
        header.addStretch()
        v.addLayout(header)
        self.scope=label('','muted')
        v.addWidget(self.scope,0,Qt.AlignHCenter)
        self.bar=QProgressBar()
        self.bar.setFixedSize(260,5)
        self.bar.setTextVisible(False)
        v.addWidget(self.bar,0,Qt.AlignHCenter)
        self.line=label('','muted')
        self.line.setAlignment(Qt.AlignCenter)
        self.line.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        v.addWidget(self.line)
        self.route_list=QScrollArea()
        self.route_list.setFrameShape(QFrame.NoFrame)
        self.route_list.setWidgetResizable(True)
        self.route_list.setMinimumHeight(44)
        self.route_list.setMaximumHeight(92)
        self.details=label('','muted')
        self.details.setAlignment(Qt.AlignCenter)
        self.route_list.setWidget(self.details)
        v.addWidget(self.route_list)
        actions=QHBoxLayout()
        actions.addStretch()
        self.counts=label('','green')
        actions.addWidget(self.counts)
        self.merge=btn('合并已返回结果并取消其余任务',kind='primary',
                       tip='保留已返回的有效批次，停止其余本地任务。已发送的请求无法撤回。')
        actions.addWidget(self.merge)
        actions.addStretch()
        v.addLayout(actions)
        v.addWidget(label(f'每路限时 {ROUTE_TIMEOUT//60} 分钟，排队不计时。提前合并仅保留有效回复。','quiet'),0,Qt.AlignHCenter)
        v.addStretch()
        self.clock=QTimer(self)
        self.clock.timeout.connect(self.tick)

    def tick(self):
        seconds=int(time.monotonic()-self.start)
        self.time.setText(f'{seconds//60:02d}:{seconds%60:02d}')

    def begin(self,files,routes):
        self.start=time.monotonic()
        self.tick()
        self.clock.start(500)
        self.title.setText('正在本地准备补丁')
        self.counts.setText(f'成功 0    失败 0    超时 0    等待 {routes}')
        self.route_list.hide()
        self.line.show()
        self.merge.setEnabled(False)
        self.bar.setRange(0,0)
        self.scope.setText(f'已选 {files} 个文件  ·  {routes} 路启用')
        self.line.setText('仅处理勾选范围，尚未发送')
        self.line.setToolTip('')

    def preparing(self,done,total,name):
        self.title.setText('正在本地准备补丁')
        self.bar.setRange(0,total)
        self.bar.setValue(done)
        text=f'文件指纹 {done}/{total}  {name}' if total else name
        self.line.setToolTip(text)
        self.line.setText(self.line.fontMetrics().elidedText(text,Qt.ElideMiddle,max(300,self.width()-52)))

    def progress(self,rows,can_merge):
        counts=dict.fromkeys(('成功','失败','超时','等待'),0)
        lines=[]
        for name,state,elapsed in rows:
            counts[state]+=1
            clock='排队' if elapsed is None else f'{int(elapsed)//60:02d}:{int(elapsed)%60:02d}'
            lines.append(f'{state}   {clock}     {name}')
        self.line.hide()
        self.details.setText('\n'.join(lines))
        self.route_list.show()
        self.counts.setText('    '.join(f'{key} {value}' for key,value in counts.items()))
        self.merge.setEnabled(can_merge and bool(counts['等待']))
        self.title.setText('审查中' if counts['等待'] else '正在合并审查结果')
        self.bar.setRange(0,len(rows))
        self.bar.setValue(len(rows)-counts['等待'])


class Switch(QCheckBox):
    before_enable=None

    def nextCheckState(self):
        if not self.isChecked() and self.before_enable and not self.before_enable():
            return
        super().nextCheckState()

    def hitButton(self,point):
        return self.rect().contains(point)

    def paintEvent(self,event):
        p=QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor('#0a8979' if self.isChecked() else '#b3becb'))
        y=(self.height()-17)//2
        p.drawRoundedRect(0,y,29,17,8,8)
        p.setBrush(QColor('white'))
        p.drawEllipse(14 if self.isChecked() else 2,y+2,13,13)
        p.end()


class Reviewer:
    def __init__(self,ui,entry):
        self.ui=ui
        self.row,b=frame('row',True,(16,8,12,7),3)
        self.snapshot_timer=QTimer(self.row)
        self.snapshot_timer.setSingleShot(True)
        self.snapshot_timer.timeout.connect(self._read_desktop)
        self.snapshot_job=None
        self.snapshot_source=''
        self.cli_timer=QTimer(self.row)
        self.cli_timer.setInterval(90)
        self.cli_timer.timeout.connect(self._poll_cli_models)
        self.cli_job=None
        self.cli_cancel=None
        self.cli_attempt=None
        self.row.destroyed.connect(self._stop_cli_models)
        self.row.destroyed.connect(self._stop_cli_attempt)
        self.row.setSizePolicy(QSizePolicy.Expanding,QSizePolicy.Fixed)
        top,h=frame(gap=12)
        b.addWidget(top)
        self.on=Switch()
        self.on.before_enable=self.confirm_enable
        self.on.setAccessibleName('启用审查')
        self.on.setCursor(Qt.PointingHandCursor)
        self.on.setChecked(entry.get('enabled',True))
        self.on.toggled.connect(ui.count)
        self.on.setFixedSize(30,26)
        h.addWidget(self.on)
        self.provider=Combo()
        self.provider.setAccessibleName('AI 工具')
        self.provider.setToolTip('工具列表不代表已登录。接入方式与直连网关见右侧 … 菜单。')
        self.model=Combo(editable=True)
        self.model.setAccessibleName('模型')
        self.transport=Combo()
        self.transport.setAccessibleName('桌面或自动 CLI 接入方式')
        self.transport.setMinimumWidth(130)
        self.transport.setToolTip('桌面由客户端决定模型；自动 CLI 独立登录并回收结果。')
        self.transport.activated.connect(self._set_transport)
        self.effort=Combo()
        self.effort.setAccessibleName('推理强度')
        self.effort.setFixedWidth(114)
        self.options=btn('',self.menu,'more','flat','接入方式、直连网关、模型与行设置')
        h.addWidget(self.provider,4)
        h.addWidget(self.transport,2)
        h.addWidget(self.model,5)
        h.addWidget(self.effort)
        h.addWidget(self.options)
        self.note=label('','muted')
        self.note.setContentsMargins(43,0,0,0)
        self.note.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        self.verified=None
        self.failure=''
        bottom=QHBoxLayout()
        bottom.addWidget(self.note,1)
        self.authorize=btn('授权',self.authorize_account,kind='flat')
        self.test_button=btn('测试连接',self.test_connection,kind='flat',tip='发送一条简短消息，不发送项目代码，可能计费')
        bottom.addWidget(self.authorize)
        bottom.addWidget(self.test_button)
        b.addLayout(bottom)
        self._restore_provider(entry)
        if self.p and self.p.api not in APPS:
            if isinstance(entry.get('model'),str):
                self.model.setCurrentText(entry['model'])
            self.levels()
            saved=entry.get('effort')
            if isinstance(saved,str) and saved:
                if self.effort.findText(saved)>=0:
                    self.effort.setCurrentText(saved)
                else:
                    # Do not silently run an old request at a different effort.
                    self._stale_effort=saved
                    self.on.setChecked(False)
                    self.hint()
        if self.needs_test() and not self._stale_effort:
            # Legacy configs saved before the verified flag were enabled only
            # after a passed connection test, so keep them enabled once.
            if entry.get('verified', bool(entry.get('enabled'))):
                self.verified=self.fingerprint()
                self.last_key=self.verified
                self.on.setChecked(bool(entry.get('enabled',True)))
                self.hint()
        self.provider.currentIndexChanged.connect(self._family_changed)
        self.provider.activated.connect(self._family_activated)
        self.model.currentTextChanged.connect(self.levels)
        self.effort.currentTextChanged.connect(self._accept_effort)
        self.on.toggled.connect(self._enabled)
        if self.on.isChecked():
            self._refresh_qoder()

    def _refresh_qoder(self):
        if self.p and self.p.api=='qoder':
            self._read_cli_models()

    def fingerprint(self):
        return (self.route_key(),self.model.currentText().strip(),self.effort.currentText())

    def needs_test(self):
        return bool(self.p and (self.p.source or self.p.api in ('codex','claude')))

    def authorize_account(self):
        api=self.p.api
        for row in self.ui.rows:
            if row.p and row.p.api==api:
                row.verified=None
                row.failure=''
                row.hint()
        def done(status):
            self.ui.accounts[api]=status
            for row in self.ui.rows:
                if row.p and row.p.api==api:row.hint()
            self.ui.notice(status+' · 点击测试连接验证实际调用')
        self.ui.task('请在浏览器完成官方授权',lambda:connection.account(api,True),done)

    def confirm_enable(self):
        if not self.needs_test() or self.verified==self.fingerprint():return True
        box=QMessageBox(self.ui)
        box.setWindowTitle('启用审查线路')
        box.setTextFormat(Qt.PlainText)
        box.setText('启用前需要测试连接')
        box.setInformativeText(self.model.currentText()+' · '+self.p.host+
            '\n将发送一条简短测试消息，可能计费，不发送项目代码。通过后自动启用。')
        test=box.addButton('测试连接并启用',QMessageBox.AcceptRole)
        cancel=box.addButton('取消',QMessageBox.RejectRole)
        box.setDefaultButton(test)
        box.setEscapeButton(cancel)
        box.exec()
        if box.clickedButton() is test:self.test_connection()
        return False

    def test_connection(self):
        try:route=Route(self.p,self.model.currentText().strip(),self.effort.currentText())
        except ValueError as e:self.info(str(e));return
        key=self.fingerprint()
        self.verified=None
        self.failure=''
        self.hint()
        def done(result):
            if key!=self.fingerprint():return
            ok,msg=result
            self.verified=key if ok else None
            self.failure='' if ok else '连接失败 · '+msg
            self.hint()
            self.on.setChecked(ok)
            # Persist the verified route so the next launch keeps it enabled.
            self.ui.save()
            self.ui.notice(msg)
        self.ui.task('正在测试连接',lambda stop:connection.probe(route,stop),done,with_token=True)

    def _enabled(self,on):
        if on:
            self._accept_effort()
            self.refresh_desktop()
            self._refresh_qoder()

    def _accept_effort(self,*_):
        self._stale_effort=None
        self.hint()

    def route_key(self):
        return self.provider.currentData() or self._outside

    @property
    def p(self):
        return None if self._unavailable is not None else self.ui.providers.get(self.route_key())

    def _restore_provider(self,entry):
        key=entry.get('provider','')
        if not isinstance(key,str):
            key=''
        p=self.ui.providers.get(key)
        changed=bool(p and entry.get('binding') and entry['binding']!=route_binding(p))
        self._unavailable=None if p and not p.reason and not changed else dict(
            provider=key,enabled=False,model=entry.get('model',''),effort=entry.get('effort',DEFAULT))
        if self._unavailable is not None and entry.get('keychain'):
            self._unavailable['keychain']=entry['keychain']
        if self._unavailable is not None and entry.get('binding'):
            self._unavailable['binding']=entry['binding']
        self._outside=key
        self._stable_family_key=key
        self._pending_family_cli=None
        self.provider.blockSignals(True)
        self.provider.clear()
        for family,route in family_choices(self.ui.providers,key).items():
            self.provider.addItem(family,route)
        # Non-family routes and unavailable settings are placeholders, never
        # extra dropdown entries. No index -1 -> first tool fallback.
        self.provider.setPlaceholderText(('直连 · '+key) if self._unavailable is None and p.source
                                         else (key+' · 不可用' if key else '请选择工具或直连网关'))
        self.provider.setCurrentIndex(self.provider.findData(key) if self._unavailable is None else -1)
        self.provider.blockSignals(False)
        self.on.setEnabled(self._unavailable is None)
        if self._unavailable is not None:
            self.on.setChecked(False)
        self.change()
        if self._unavailable is not None:
            self.info(connection.storage_name()+'读取失败，请解锁或检查权限。' if entry.get('locked') else
                      '网关地址或配置已变更，已停用。请重新选择。' if changed else
                      ('未找到原工具或配置，已停用。请重新选择。' if key else '在右侧 … 菜单中选择直连网关。'))

    def _family_changed(self):
        if self.provider.currentIndex()<0:
            return
        key=self.provider.currentData()
        candidate=self.ui.providers.get(key)
        if candidate and candidate.api in cli_setup.NAMES and key!=self._stable_family_key:
            # Qt updates the combo before activated; hold the previous route until setup succeeds.
            self._pending_family_cli=candidate.api
            self.provider.blockSignals(True)
            mark=self.provider.findData(self._stable_family_key) if self._unavailable is None else -1
            self.provider.setCurrentIndex(mark)
            self.provider.blockSignals(False)
            return
        self._pending_family_cli=None
        self._stable_family_key=key
        self._outside=''
        self._unavailable=None
        self.on.setEnabled(True)
        self.change()

    def _family_activated(self,*_):
        # Restoring preferences is never an install/login gesture.
        api,self._pending_family_cli=self._pending_family_cli,None
        if api:
            self._connect_cli(api)
        else:
            self._refresh_qoder()

    def _choose_route(self,key):
        if key==self.route_key() and self.p:
            return
        self._restore_provider({'provider':key})
        self.ui.count()

    def _route_menu(self,menu):
        family=FAMILIES.get(self.p.api) if self.p else None
        alternatives=[(key,p) for key,p in self.ui.providers.items()
                      if family and FAMILIES.get(p.api)==family and not p.reason]
        gateways=[(key,p) for key,p in self.ui.providers.items() if p.source and not p.reason]
        for title,items in (('接入方式',alternatives if len(alternatives)>1 else []),
                            ('直连网关（高级）',gateways)):
            if not items:
                continue
            group=menu.addMenu(title)
            for key,p in items:
                label=key if p.source else family+(' · 桌面客户端' if p.api in APPS else ' · 自动 CLI')
                action=group.addAction(label.replace('&','&&'))
                action.setCheckable(True)
                action.setChecked(p==self.p)
                action.triggered.connect(lambda checked=False,k=key:self._choose_with_catalog(k))

    def info(self,text):
        if self.snapshot_source:
            text=self.snapshot_source+'   ·   '+text
        self.note.setText(text)
        self.note.setToolTip(text)

    def _cli_choice(self):
        if self.p and self.p.api in APPS:
            api=self.p.api.removesuffix('_desktop')
            return next((p for p in self.ui.providers.values() if p.api==api and not p.reason),None)

    def _tool_cli(self):
        if self.p:
            api=self.p.api.removesuffix('_desktop')
            return api if api in cli_setup.NAMES else None
        key=(self._unavailable or {}).get('provider')
        return next((api for api,title in cli_setup.NAMES.items() if title==key),None)

    def _choose_with_catalog(self,key):
        p=self.ui.providers.get(key)
        if p and p.api in cli_setup.NAMES:
            self._connect_cli(p.api)
        else:
            self._choose_route(key)

    def _show_transports(self):
        p=self.p
        api=self._tool_cli()
        box=self.transport
        box.clear()
        box.setVisible(bool(api))
        if not api:return
        family=cli_setup.NAMES[api]
        for key,candidate in self.ui.providers.items():
            if FAMILIES.get(candidate.api)==family and not candidate.reason:
                box.addItem('桌面客户端' if candidate.api in APPS else '自动 CLI',key)
        if not self.p or (self.p.api in APPS and not self._cli_choice()):
            box.addItem('连接自动 CLI…',None)
        box.setPlaceholderText('选择或重新连接 CLI')
        box.setCurrentIndex(box.findData(self.route_key()))
        box.setEnabled(box.count()>1 or not p)

    def _set_transport(self,index):
        key=self.transport.itemData(index)
        current=self.route_key()
        if key and key==current and self.p:
            self._refresh_qoder()
            return
        self.transport.setCurrentIndex(self.transport.findData(current))
        if key:
            self._choose_with_catalog(key)
        elif self._tool_cli():
            self._connect_cli(self._tool_cli())

    def _login_choice(self,api,allow_confirmed):
        title=cli_setup.NAMES[api]
        box=QMessageBox(self.ui)
        box.setWindowTitle(title+' 官方 CLI 登录')
        box.setText('自动 CLI 需要独立登录，不能用桌面会话代替。')
        box.setInformativeText('请在厂商自己的窗口登录。AI Relay 不会索取密码、验证码或密钥。'
                               '连接成功也不会开始审查，需要你再点「派发审查」。')
        login=box.addButton('打开官方登录' if WINDOWS else '查看官方登录命令',QMessageBox.AcceptRole)
        known=box.addButton('我已登录，继续配置',QMessageBox.ActionRole) if allow_confirmed else None
        box.addButton(QMessageBox.Cancel)
        box.exec()
        clicked=box.clickedButton()
        return 'login' if clicked is login else ('confirmed' if known and clicked is known else '')

    def _workbuddy_headless_choice(self, allow_continue):
        box=QMessageBox(self.ui)
        box.setWindowTitle('WorkBuddy 内置 CLI · 无交互登录')
        box.setText('此版本的 WorkBuddy CLI 只有无界面运行组件，不能在这里打开 CLI 登录。')
        box.setInformativeText(('可打开厂商官方应用，' if WINDOWS else '请从系统应用列表手动打开厂商官方应用，')+
                               '应用的账号与模型不会自动用于 Relay 的 CLI。'
                               '若你已在其他受支持的方式完成 CLI 配置，可继续，但 Relay 不标记登录成功。')
        app=box.addButton('打开 WorkBuddy 官方应用',QMessageBox.ActionRole) if WINDOWS else None
        known=box.addButton('继续配置已知可用的 CLI',QMessageBox.AcceptRole) if allow_continue else None
        box.addButton(QMessageBox.Cancel)
        box.exec()
        clicked=box.clickedButton()
        return 'app' if app is not None and clicked is app else ('confirmed' if known and clicked is known else '')

    def _stop_cli_attempt(self,*_):
        if self.cli_attempt is not None:
            self.cli_attempt.set()
            self.cli_attempt=None

    def _connect_cli(self,api,sign_in=False):
        if api not in cli_setup.NAMES or self.ui.active or self.ui.stopping:return
        self._stop_cli_attempt()
        attempt=self.cli_attempt=threading.Event()
        title=cli_setup.NAMES[api]
        source,key=self.p,self.route_key()
        restore=dict(self._unavailable) if self._unavailable is not None else None
        if api=='workbuddy':
            self.info('正在检查本机 WorkBuddy CLI 类型；当前接入方式和型号尚未更改。')

        def current():
            present=self in self.ui.rows or self.ui.cli_setup_pending is self
            return present and not attempt.is_set() and self.p is source and self.route_key()==key

        def apply(verified):
            if not current():return
            known=next((p for p in self.ui.providers.values() if p.api==api and not p.reason),None)

            def persist(stop):
                cancelled=lambda:stop.is_set() or attempt.is_set()
                if cancelled():return None
                choice=known or Provider(title,api,'cli://'+title,review_cli.model_catalog(api))
                try:
                    if cli_setup.remember_connection(api,cancelled=cancelled) is False:return None
                except OSError:
                    if cancelled():return None
                    raise RuntimeError('无法保存 CLI 接入状态；已保留原接入方式。') from None
                return choice

            def commit(choice):
                if choice is None or not current():return
                self.ui.providers[choice.name]=choice
                self._choose_route(choice.name)
                if restore:
                    if restore.get('model'):
                        self.model.setCurrentText(restore['model'])
                    if self.effort.findText(restore['effort'])>=0:
                        self.effort.setCurrentText(restore['effort'])
                    else:
                        self._stale_effort=restore['effort']
                    self.on.setChecked(False)  # A saved disconnected row stays disabled.
                if self.ui.cli_setup_pending is self:
                    self.ui.cli_setup_pending=None
                    self.ui._add_reviewer(self)
                    self.ui.sc.ensureWidgetVisible(self.row)
                self.ui.count()
                message=title+(' CLI 登录通过' if verified else ' CLI 已选择；登录未由 Relay 验证')
                self.ui.notice(message+'；未派发审查。')
                self._read_cli_models()

            self.ui.task('正在配置 '+title+' CLI（不派发审查）',persist,commit,with_token=True)

        def check():
            return cli_setup.inspect(api,self.ui.stop)

        def after_login(terminal):
            if not current():return
            if terminal:
                self.ui.notice('请完成官方 CLI 登录，随后重新连接。')
                if prompt(self.ui,'在终端完成 CLI 登录',terminal+'\n\n仅复制，不会执行。','复制命令'):
                    QApplication.clipboard().setText(terminal)
                return
            if api=='qoder':
                self.ui.task('正在核对 '+title+' 登录',check,
                             lambda state:apply(True) if state=='ready' else
                             self.ui.notice(title+' CLI 尚未确认登录，未切换线路。请重新连接。'))
            elif prompt(self.ui,'确认 WorkBuddy CLI 登录',
                        'CLI 终端已正常退出。若你已在该终端完成登录，可继续配置；Relay 无法读取认证，不会派发审查。',
                        '已完成，继续配置'):
                apply(False)
            else:
                self.ui.notice(title+' CLI 登录未确认，保留原接入方式。')

        def launch():
            action = '等待 '+title+' 官方登录（完成后关闭终端）' if WINDOWS else '生成 '+title+' 官方登录命令（不执行）'
            self.ui.task(action,
                         lambda:cli_setup.signin(api,self.ui.stop),after_login)

        def checked(state,installed=False):
            if not current():return
            if state=='missing':
                if installed:
                    self.ui.notice('未检测到 '+title+' CLI；请检查官方安装，未切换线路。')
                    return
                if not WINDOWS:
                    extra=('必要时设置 AI_RELAY_WORKBUDDY_CLI 指向官方 .mjs 文件。'
                           if api=='workbuddy' else '将官方 qodercli 加入 PATH 或 ~/.local/bin。')
                    self.ui.notice('未检测到 '+title+' CLI。请在 '+OS_LABEL+' 依厂商说明安装后重连。'+extra)
                    return
                name,detail=cli_setup.PACKAGES[api]
                app_only=api=='workbuddy'
                caption='安装 WorkBuddy 官方应用' if app_only else '安装 '+title+' 自动 CLI'
                next_step=('内置组件可能只有无界面模式，安装不等于可独立登录 CLI。' if app_only
                           else '完成后仍需登录。')
                if prompt(self.ui,caption,name+'\n\n'+detail+'\n\n仅从固定官方地址安装；'+next_step+'不会发送任何文件。',
                          '安装官方应用' if app_only else '安装并连接'):
                    self.ui.task('正在下载、校验并安装 '+name,lambda:cli_setup.install(api,self.ui.stop),
                                 lambda _:self.ui.task('安装结束，正在检测 '+title,check,
                                                       lambda ready:checked(ready,True)))
                else:
                    self.ui.notice('未安装 '+title+'；保留原接入方式。')
            elif state=='runtime':
                self.ui.notice('WorkBuddy 内置 CLI 已安装，但需要 Node.js。请通过 nodejs.org 安装后再连接。')
            elif state=='config':
                self.ui.notice('WorkBuddy CLI 的自定义安装路径无效；请改正后重新连接。')
            elif state=='incomplete':
                self.ui.notice('已检测到 WorkBuddy，但 CLI 安装组件不完整。未打开登录窗口，原接入方式未改。')
            elif state=='headless':
                msg='WorkBuddy 内置 CLI 无交互登录。没有启动 CLI 终端，原接入方式未改。'
                self.info(msg)
                self.ui.notice(msg)
                action=self._workbuddy_headless_choice(not sign_in)
                if WINDOWS and action=='app' and current():
                    self.ui.task('正在打开 WorkBuddy 官方应用（不是 CLI 登录）',
                                 lambda:cli_setup.open_workbuddy_app(self.ui.stop),
                                 lambda _:self.ui.notice('已打开 WorkBuddy 官方应用。原 CLI 路线和登录验证状态未改变。'))
                elif action=='confirmed' and not sign_in:
                    apply(False)
            elif state=='ready' and not sign_in:
                apply(True)
            else:
                action=self._login_choice(api,state in ('unknown','ready'))
                if action=='login':
                    launch()
                elif action=='confirmed':
                    apply(state=='ready')
                else:
                    self.ui.notice(title+' CLI '+('未登录' if state=='signin' else '登录未确认')+'；保留原接入方式。')

        self.ui.task('正在检测 '+title+' 自动 CLI',check,checked)

    def _stop_cli_models(self,*_):
        if self.cli_cancel is not None:
            self.cli_cancel.set()
            self.cli_cancel=None
        if self.cli_job is not None:
            self.cli_job.cancel()
            self.cli_job=None

    def _read_cli_models(self):
        # Automatic and manual refreshes share one cancellable request per row.
        if self.cli_job is not None or not self.p:
            return
        if self.p.api=='workbuddy':
            self.info(review_cli.WORKBUDDY_MODELS_NOTE)
            return
        self.cli_cancel=threading.Event()
        self.cli_source=self.p
        try:
            self.cli_job=self.ui.snapshot_pool.submit(review_cli.cli_models,self.p.api,self.cli_cancel)
        except RuntimeError:
            self._stop_cli_models()
            return
        self.info('正在读取此 CLI 的可用模型；可继续操作。')
        self.cli_timer.start()

    def _poll_cli_models(self):
        if self.cli_job is None or self not in self.ui.rows or self.p is not self.cli_source:
            self.cli_timer.stop()
            self._stop_cli_models()
            return
        if not self.cli_job.done():
            return
        job,self.cli_job=self.cli_job,None
        self.cli_cancel=None
        self.cli_timer.stop()
        try:
            self._apply_model_names(job.result())
        except Exception:
            self.info('CLI 未返回目录；保留本机候选和手动输入。请核对独立 CLI 登录。')

    def hint(self,*_):
        p=self.p
        if self.needs_test():
            key=self.fingerprint()
            if getattr(self,'last_key',None)!=key:
                self.failure=''
                self.verified=None
            self.last_key=key
            ok=self.verified==key
            if not ok:self.on.setChecked(False)
            self.on.setEnabled(True)
            self.on.setToolTip('启用或停用线路' if ok else '点击测试连接，成功后自动启用')
            color='#087846' if ok else '#b42318' if self.failure else '#635225'
            self.note.setStyleSheet(f'color:{color};font-weight:600;')
            status=self.ui.accounts.get(p.api,'') if not p.source else ''
            title='✓  已连接' if ok else self.failure or ' · '.join(filter(None,[status,'待验证']))
            runtime=self.ui.accounts.get('codex_runtime','') if p.api=='codex' else ''
            if p.source[:1]==('independent-claude',):runtime='独立 Claude Code · '+p.api
            if p.source[:1]==('cc-claude',):runtime='Claude Code → CC Switch · '+p.api
            self.info(title+'  ·  '+p.host+'  ·  '+(runtime or p.api))
            return
        if not p:
            self.info('配置不可用，请重新选择工具')
        elif self._stale_effort:
            self.info('原推理强度未确认支持，已停用。重新启用即采用当前显示的强度。')
        elif p.api in APPS:
            clue = ('选择「自动 CLI」可免手动交接；CLI 独立登录，账号可能不同。'
                    if self._cli_choice() else ('未发现已配置的 CLI。可选择「连接自动 CLI…」安装或登录。' if WINDOWS else '未发现已配置的 CLI，请按厂商说明安装后连接。'))
            self.info('模型在客户端内选择；目录只读。'+clue)
        else:
            if p.api=='workbuddy':
                self.info(review_cli.WORKBUDDY_MODELS_NOTE)
                return
            if p.api=='qoder':
                text='自动 CLI · 自动读取模型 · 可在 … 刷新'
            elif p.api in review_cli.NAMES:
                text='自动 CLI · 独立登录 · 自动派发/回收 · 可在 … 读取可用模型'
            else:
                text=p.reason or p.host + ('   ·   ChatGPT 订阅' if p.api=='codex' else '   ·   '+p.api)
            if self.effort.count()==1:
                text+='   ·   无可确认的强度选项，沿用默认'
            if getattr(p,'manual_model',None)==self.model.currentText().strip():text+='   ·   手动强度（未核验）'
            self.info(text)

    def change(self,*_):
        self._stop_cli_attempt()
        self.verified=None
        self.failure=''
        p=self.p
        self.on.setToolTip('启用或停用线路')
        self.note.setStyleSheet('')
        self.test_button.setVisible(self.needs_test())
        self.authorize.setVisible(bool(p and p.api in ('codex','claude')))
        self.snapshot_timer.stop()
        self.cli_timer.stop()
        self._stop_cli_models()
        if self.snapshot_job is not None:
            self.snapshot_job.cancel()
            self.snapshot_job=None
        self.snapshot_source=''
        self._stale_effort=None
        self._show_transports()
        if p and p.api in APPS:
            self.refresh_desktop()
            return
        self.model.blockSignals(True)
        self.model.clear()
        self.model.setEditable(True)
        if p:
            self.model.addItems(list(p.models))
        for box in (self.model,self.effort):
            box.setEnabled(bool(p))
            box.setToolTip('')
            box.setStyleSheet('')
        self.model.blockSignals(False)
        self.effort.clear()
        self.levels()
        self.effort.setCurrentText('medium' if p and p.api=='codex' else DEFAULT)
        self.hint()

    def _desktop_fields(self,model,effort,source,catalog=(),catalog_source=''):
        # The desktop selector remains native. Read-only catalog rows never alter
        # the dispatched model; transport changes are a separate explicit control.
        self.snapshot_source=(f'{source}：{model} / {effort}（仅供参考）'
                              if model not in ('未提供','读取中…') else source)
        if catalog:
            self.snapshot_source+=f' · {catalog_source} {len(catalog)} 项（非权益证明）'
        for box,title in ((self.model,'沿用客户端设置'),(self.effort,'客户端')):
            box.blockSignals(True)
            box.setEditable(False)
            box.clear()
            box.addItem(title)
            if box is self.model:
                for name,key in catalog:
                    box.addItem(name if name==key else f'{name}  ·  {key}')
                    item=box.model().item(box.count()-1)
                    item.setEnabled(False)
                    item.setToolTip('只读目录；请在客户端内选择。')
            box.setEnabled(box is self.model and bool(catalog))
            box.setStyleSheet('QComboBox:disabled{background:#f2f8f7;color:#20564e}')
            box.setToolTip(('以下为缓存目录，不代表当前选择或账号权益；请在客户端内选模。'
                            if catalog else '没有可核对的本机目录；实际型号与强度在客户端内选择。'))
            box.blockSignals(False)
        self.hint()

    def refresh_desktop(self):
        if not self.p or self.p.api not in APPS or self.snapshot_job is not None:
            return
        self._desktop_fields('读取中…','读取中…','读取本机记录')
        self.snapshot_deadline=time.monotonic()+2
        self.snapshot_timer.start(60)

    def _read_desktop(self):
        from client_models import read_snapshot
        from client_review import QDB,WB
        if self not in self.ui.rows or not self.p or self.p.api not in APPS:
            return
        if self.snapshot_job is None:
            api=self.p.api
            path=QDB if api=='qoder_desktop' else WB.parent/'workbuddy.db'
            try:
                pool=getattr(self.ui,'snapshot_pool',self.ui.pool)
                self.snapshot_job=pool.submit(read_snapshot,api,path)
            except RuntimeError:  # Window already closed.
                return
        if not self.snapshot_job.done() and time.monotonic()<self.snapshot_deadline:
            self.snapshot_timer.start(35)
            return
        job,self.snapshot_job=self.snapshot_job,None
        try:
            data=job.result(timeout=0)
        except Exception:
            # Metadata is optional. Never stall manual/default client dispatch on it.
            job.cancel()
            self._desktop_fields('未提供','未提供','读取失败或超时，沿用客户端设置')
        else:
            self._desktop_fields(data.model,data.effort,data.source,data.catalog,data.catalog_source)

    def levels(self,*_):
        p=self.p
        if not p or p.api in APPS:
            return
        self._stale_effort=None
        old=self.effort.currentText()
        levels=p.levels(self.model.currentText().strip())
        self.effort.blockSignals(True)
        self.effort.clear()
        self.effort.addItems(levels)
        self.effort.setCurrentText(old if old in levels else DEFAULT)
        self.effort.setEnabled(len(levels)>1)
        self.effort.setToolTip('默认：本次不传入推理强度参数。' if len(levels)>1 else
                               '没有可确认的其他强度，派发时不传入强度参数。')
        self.effort.blockSignals(False)
        self.hint()
        if getattr(p,'manual_model',None)==self.model.currentText().strip():
            self.effort.setToolTip('本次手动指定，供应商未核验。不支持时按原错误返回，不降级重发。')

    def config(self):
        if self._unavailable is not None:
            return dict(self._unavailable)
        client=self.p and self.p.api in APPS
        result=dict(provider=self.route_key(),enabled=self.on.isChecked(),
                    model='client' if client else self.model.currentText().strip(),
                    effort=DEFAULT if client else self._stale_effort or self.effort.currentText(),
                    verified=bool(self.needs_test() and self.verified==self.fingerprint()))
        if self.p and self.p.source:
            result['binding']=route_binding(self.p)
            if self.p.source[0]=='manual-session':
                result['keychain']=self.p.source[1]
        return result

    def menu(self):
        menu=QMenu(self.row)
        self._route_menu(menu)
        p=self.p
        if p and p.api in review_cli.NAMES:
            menu.addAction('检查 WorkBuddy CLI 登录方式' if p.api=='workbuddy' else '登录 CLI',self.login)
            menu.addAction('WorkBuddy CLI 型号说明' if p.api=='workbuddy' else '读取可用模型',self.fetch)
        elif self._tool_cli():
            menu.addAction('连接自动 CLI…',lambda:self._connect_cli(self._tool_cli()))
        if p and p.api in APPS:
            menu.addAction('刷新客户端目录与最近记录（只读）',self.refresh_desktop)
            menu.addAction('打开客户端',lambda:self.ui.launch(p.api))
        menu.addAction('复制此行',lambda:self.ui.add(dict(self.config(),enabled=False)))
        menu.addAction('移除审查',lambda:self.ui.remove(self))
        menu.exec(self.options.mapToGlobal(self.options.rect().bottomLeft()))

    def login(self):
        if self._tool_cli():
            self._connect_cli(self._tool_cli(),True)
            return
        try:
            terminal=review_cli.login(self.p.api)
            if terminal:
                if prompt(self.ui,'在终端完成 CLI 登录','请在终端中运行以下命令。工具不会自动执行。\n\n'+terminal,'复制命令'):
                    QApplication.clipboard().setText(terminal)
                    self.info('已复制登录命令。请在终端运行后再读取模型。')
                return
            self.info('请按 CLI 窗口提示登录，必要时输入 /login')
        except Exception as e:
            self.info(str(e))

    def _apply_model_names(self,names):
        if self.p and self.p.api=='workbuddy':
            self.info(review_cli.WORKBUDDY_MODELS_NOTE)
            return
        choices=list(dict.fromkeys(v for v in names if isinstance(v,str) and MODEL.fullmatch(v)))[:256]
        if not choices:
            self.info('未读到完整模型 ID；保留本机候选和手动输入。')
            return
        current=self.model.currentText()
        self.model.blockSignals(True)
        self.model.clear()
        self.model.addItems(choices)
        self.model.setCurrentText(current)
        self.model.blockSignals(False)
        if not self._stale_effort:
            self.info(f'此 CLI 返回 {len(choices)} 个候选；保留当前选择。')

    def fetch(self):
        source=self.p
        if source and source.api=='qoder':
            self._refresh_qoder()
            return
        if source and source.api=='workbuddy':
            self.info(review_cli.WORKBUDDY_MODELS_NOTE)
            self.ui.notice(review_cli.WORKBUDDY_MODELS_NOTE)
            return
        def done(names):
            if self in self.ui.rows and self.p is source:
                self._apply_model_names(names)
        self.ui.task('读取模型',lambda:review_cli.cli_models(source.api,self.ui.stop),done)


class Window(QMainWindow):
    def __init__(self,folder):
        super().__init__()
        self.setWindowTitle('AI Relay  ·  回归与审查')
        self.setWindowIcon(QApplication.windowIcon())
        area=QApplication.primaryScreen().availableGeometry()
        self.resize(min(1210,area.width()-48),min(830,area.height()-60))
        self.setMinimumSize(850,600)
        self.pool=ThreadPoolExecutor(max_workers=3)
        # Optional model history must not occupy workers needed for an authorized send.
        self.snapshot_pool=ThreadPoolExecutor(max_workers=2)
        self.bus=Events()
        self.bus.result.connect(self.receive)
        self.bus.notice.connect(self.notice)
        self.bus.review.connect(self.review_event)
        self.rows=[]
        self.cli_setup_pending=None
        self.providers={}
        self.accounts={}
        self.stopping=False
        self.loading=''
        self.active=False
        self.stop=threading.Event()
        self.root=Path(folder)
        self.state=None
        self.plan=None
        self.stamp=None
        self.latest=None
        self.requests=[]
        self.selections={}
        self.review_dirs=set()
        self.page=0
        self.lastreport=''
        self.ui()
        self.timer=QTimer(self)
        self.timer.timeout.connect(self.tick)
        self.timer.start(4000)
        # Start the worker before first paint. No deferred callback survives close.
        self.init_data()

    _drag=None

    def nativeEvent(self,kind,message):
        if not WINDOWS or win32gui is None:
            return super().nativeEvent(kind,message)
        # Avoid Windows' native drag threshold on a restored title bar.
        msg=MSG.from_address(int(message))
        event=msg.message
        if event==0xA1 and msg.wParam==2 and not self.isMaximized() and not self.isFullScreen():
            h=msg.hWnd
            x,y=win32gui.GetCursorPos()
            left,top=win32gui.GetWindowRect(h)[:2]
            win32gui.SetCapture(h)
            if win32gui.GetCapture()==h:
                self._drag=(h,x,y,left,top,win32api.GetMonitorInfo(win32api.MonitorFromWindow(h,2))['Work'])
                return True,0
        elif self._drag:
            h,x,y,left,top,work=self._drag
            if event==0x200 and msg.wParam & 1 and win32gui.GetCapture()==h:
                cx,cy=win32gui.GetCursorPos()
                if cx<=work[0]+2 or cy<=work[1]+2 or cx>=work[2]-3 or cy>=work[3]-3:
                    # Resume the native loop for edge snapping and monitor changes.
                    self._drag=None
                    win32gui.ReleaseCapture()
                    win32gui.PostMessage(h,0x112,0xF012,(cx&65535)|((cy&65535)<<16))
                else:
                    win32gui.SetWindowPos(h,0,left+cx-x,top+cy-y,0,0,0x215)
                return True,0
            if event in (0x202,0x1F,0x215,0x200) or event==0x100 and msg.wParam==27:
                self._drag=None
                if win32gui.GetCapture()==h:win32gui.ReleaseCapture()
                if event==0x100:win32gui.SetWindowPos(h,0,left,top,0,0,0x215)
                if event in (0x202,0x100):return True,0
        return super().nativeEvent(kind,message)

    def ui(self):
        host,h=frame('main',gap=0)
        self.setCentralWidget(host)
        rail,r=frame('rail',True,(12,21,12,16),5)
        rail.setFixedWidth(165)
        h.addWidget(rail)
        brand,b=frame(margin=(6,0,0,18),gap=8)
        stamp=label('','brandMark')
        stamp.setAlignment(Qt.AlignCenter)
        stamp.setFixedSize(36,36)
        stamp.setPixmap(icon('logo','white',36).pixmap(36,36))
        b.addWidget(stamp)
        b.addWidget(label('AI Relay','brand'))
        b.addStretch()
        r.addWidget(brand)
        e=label('本地工作区','eyebrow')
        e.setMargin(10)
        r.addWidget(e)
        self.nav=[]
        self.tabs=QButtonGroup(self)
        for index,(title,symbol) in enumerate([('模型审查','review'),('回归测试','test'),('运行记录','clock')]):
            w=btn('  '+title,lambda i=index:self.switch(i),symbol,'nav')
            w.setCheckable(True)
            self.tabs.addButton(w)
            r.addWidget(w)
            self.nav.append(w)
        self.nav[0].setChecked(True)
        r.addStretch()
        self.api_key_btn=btn('  API Key 直连',self.add_api_key,'plus','dark','选择 CC Switch 供应商或手动配置密钥')
        r.addWidget(self.api_key_btn)
        self.setup_cli_btn=btn('  连接自动 CLI…',self.cli_setup_menu,'plus','dark',
                               '新安装也可用。为所选的 Qoder 或 WorkBuddy 从官方安装并登录。' if WINDOWS else '连接已安装的 Qoder 或 WorkBuddy CLI，登录在终端完成。')
        self.setup_cli_btn.setAccessibleName('安装并连接自动 CLI' if WINDOWS else '连接已安装的官方 CLI')
        r.addWidget(self.setup_cli_btn)
        r.addWidget(btn('  报告目录',self.open_folder,'folder','dark'))
        r.addWidget(btn('  使用说明',self.open_help,'paper','dark'))
        rule,_=frame('rule')
        rule.setFixedHeight(1)
        r.addWidget(rule)
        info=label(f'  {OS_LABEL}   /   本地版','railInfo')
        info.setMargin(5)
        r.addWidget(info)
        right,v=frame('main',True,0,0)
        h.addWidget(right,1)
        top,t=frame('top',margin=(25,11,23,11),gap=14)
        self.project=btn(self.root.name,self.choose,'folder','flat','切换项目目录')
        self.project.setMaximumWidth(310)
        t.addWidget(self.project)
        t.addStretch()
        self.branch=label('正在读取项目…','mono')
        self.branch.setSizePolicy(QSizePolicy.Expanding,QSizePolicy.Preferred)
        self.branch.setMaximumWidth(320)
        self.branch.setAlignment(Qt.AlignRight|Qt.AlignVCenter)
        t.addWidget(self.branch,1)
        self.refreshbtn=btn('',self.refresh,'refresh','flat','刷新工作区；没有可用工具时重新扫描')
        t.addWidget(self.refreshbtn)
        v.addWidget(top)
        self.progress=QProgressBar()
        self.progress.setTextVisible(False)
        self.progress.setFixedHeight(3)
        self.progress.setRange(0,1)
        v.addWidget(self.progress)
        content,c=frame('main',True,(18,12,18,10),10)
        v.addWidget(content,1)
        header,a=frame('workspaceHeader',margin=(12,6,10,6),gap=8)
        title_group, titles=frame(vertical=True,gap=0)
        self.title=label('模型审查','title')
        self.work_hint=label('核对所选改动，再派发给已启用的线路','workspaceHint')
        titles.addWidget(self.title)
        titles.addWidget(self.work_hint)
        a.addWidget(title_group)
        a.addStretch()
        self.scope=Combo(TARGETS)
        self.scope.setFixedWidth(145)
        self.scope.currentIndexChanged.connect(self.reset_plan)
        a.addWidget(self.scope)
        self.previewbtn=btn('本地预览',self.preview,'code')
        self.sendbtn=btn('派发审查',self.send,'send','primary')
        self.sendbtn.setAccessibleName('派发审查')
        a.addWidget(self.previewbtn)
        a.addWidget(self.sendbtn)
        self.runbtn=btn('运行测试',self.run_tests,'play','primary')
        a.addWidget(self.runbtn)
        self.runbtn.hide()
        c.addWidget(header)
        self.split=WorkspaceSplit()
        c.addWidget(self.split,1)
        self.review,rb=frame('card',True,1,0)
        self.split.addWidget(self.review)
        actions,k=frame('sectionHead',margin=(12,5,9,5),gap=6)
        k.addWidget(label('01','sectionNo'))
        k.addWidget(label('审查线路','h'))
        self.countText=label('','green')
        k.addWidget(self.countText)
        k.addStretch()
        self.automatic=QCheckBox('客户端自动发送' if AUTO_SEND else '客户端手动发送')
        self.automatic.setChecked(AUTO_SEND)
        self.automatic.setEnabled(AUTO_SEND)
        self.automatic.setToolTip('点击派发后自动打开新任务，临时使用剪贴板。关闭则手动发送。'
                                  if AUTO_SEND else '自动发送需要 Windows 桌面组件。请复制内容到客户端，必要时手动导入回复。')
        k.addWidget(self.automatic)
        k.addWidget(btn('查额度',lambda:self.check(False),'wallet','flat'))
        k.addWidget(btn('保存配置',self.save,'save','flat'))
        self.clients=btn('用客户端',self.client_menu,'users','flat','仅列出本机已安装、有使用记录的客户端，不代表已登录')
        k.addWidget(self.clients)
        k.addWidget(btn('添加审查',self.add,'plus','accent'))
        rb.addWidget(actions)
        head,z=frame('header',margin=(16,5,12,5),gap=12)
        for title,stretch,width in [('启用',0,31),('AI 工具',4,0),('模型',5,0),('推理强度',0,111),('',0,36)]:
            lab=label(title,'muted')
            if width:lab.setFixedWidth(width)
            z.addWidget(lab,stretch)
        rb.addWidget(head)
        self.sc,self.listing=scroll()
        rb.addWidget(self.sc,1)
        self.review.setMinimumHeight(137)
        self.tests,tb=frame('card',True,18,13)
        self.split.addWidget(self.tests)
        f,l=frame()
        l.addWidget(label('测试范围','h'))
        self.suite=Combo(SUITES)
        self.suite.setFixedWidth(220)
        self.suite.currentIndexChanged.connect(self.reset_watch)
        l.addWidget(self.suite)
        l.addStretch()
        self.watch=QCheckBox('监听变化，自动回归')
        self.watch.toggled.connect(self.watch_changed)
        l.addWidget(self.watch)
        tb.addWidget(f)
        tb.addWidget(label('自动匹配优先检查未提交的改动，工作区干净时检查最近提交。仅在可信仓库运行。','muted'))
        self.tests.hide()
        self.out,ob=frame('card',True,1,0)
        self.out.setMinimumHeight(158)
        self.split.addWidget(self.out)
        control,cc=frame('workspaceTabs',margin=(9,2,8,0),gap=5)
        cc.addWidget(label('02','sectionNo'),0,Qt.AlignVCenter)
        self.views=[]
        self.group=QButtonGroup(self)
        for i,title in enumerate(['变更清单','发送内容','审查结果']):
            w=btn(title,lambda idx=i:self.view(idx),kind='tab')
            w.setCheckable(True)
            self.group.addButton(w)
            self.views.append(w)
            cc.addWidget(w)
        cc.addStretch()
        self.choose_all=btn('全选',lambda:self.mark_files(True),kind='flat')
        self.choose_none=btn('清空',lambda:self.mark_files(False),kind='flat')
        cc.addWidget(self.choose_all)
        cc.addWidget(self.choose_none)
        self.reviewLine=Combo()
        self.reviewLine.setAccessibleName('预览审查线路')
        self.reviewLine.setMaximumWidth(184)
        self.reviewLine.currentIndexChanged.connect(self.render_payload)
        cc.addWidget(self.reviewLine)
        self.raw=QCheckBox('查看原文')
        self.raw.setToolTip('查看此线路与批次实际提交的提示词、规则、补丁和回复格式')
        self.raw.toggled.connect(self.render_payload)
        cc.addWidget(self.raw)
        self.batch=Combo()
        self.batch.currentIndexChanged.connect(self.render_payload)
        self.batch.setFixedWidth(112)
        cc.addWidget(self.batch)
        self.meta=label('','muted')
        self.meta.setSizePolicy(QSizePolicy.Preferred,QSizePolicy.Preferred)
        cc.addWidget(self.meta)
        self.focus_result=btn('',self.split.toggle_result,'open','flat','扩大下方工作区')
        self.focus_result.setAccessibleName('扩大下方工作区')
        def result_focus(active):
            text='恢复双区比例' if active else '扩大下方工作区'
            self.focus_result.setToolTip(text)
            self.focus_result.setAccessibleName(text)
        self.split.focused.connect(result_focus)
        cc.addWidget(self.focus_result)
        ob.addWidget(control)
        ob.addWidget(line())
        self.stack=QStackedWidget()
        self.changes,self.files=scroll()
        self.file_stack=QStackedWidget()
        self.file_stack.addWidget(self.changes)
        self.tree=ChangeTree()
        self.tree.changes.changed.connect(self.selection_changed)
        self.tree.openFile.connect(self.open_file)
        self.choose_all.setToolTip('全选当前目录及其子模块的可审文件')
        self.choose_none.setToolTip('仅清空当前目录及其子模块的勾选')
        self.file_stack.addWidget(self.tree.panel)
        self.stack.addWidget(self.file_stack)
        self.payload=PreviewView(self)
        self.stack.addWidget(self.payload)
        self.report=ReviewResults(editor())
        self.report.open_route.connect(self.focus_review_route)
        self.stack.addWidget(self.report)
        self.waiting=ReviewWait()
        self.waiting.merge.clicked.connect(self.merge_now)
        self.stack.addWidget(self.waiting)
        ob.addWidget(self.stack,1)
        self.split.use_page(0)
        footer,fl=frame('foot',margin=(20,5,20,5))
        self.msg=label('正在加载…','muted')
        self.msg.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        fl.addWidget(self.msg,1)
        self.cancelbtn=btn('取消任务',self.cancel,'stop','flat')
        fl.addWidget(self.cancelbtn)
        self.cancelbtn.hide()
        fl.addWidget(label('●  本机运行','green'))
        v.addWidget(footer)
        self.view(0)

    def notice(self,msg):
        self.msg.setText(msg)
        self.msg.setToolTip(msg)

    def task(self,text,fn,done,quiet=False,*,loading='',with_token=False):
        if self.active or self.stopping:return
        self.active=True
        self.loading=loading
        token=self.stop=threading.Event()
        self.quiet=quiet
        if not quiet:
            self.progress.setRange(0,0)
            self.cancelbtn.show()
            self.notice(text+'…')
        self.buttons()
        def worker():
            result=error=None
            try:
                result=fn(token) if loading or with_token else fn()
            except Exception as exc:
                error=exc
            if not (loading and token.is_set()):
                self.bus.result.emit(token,done,result,error)
        self.pool.submit(worker)

    def receive(self,token,done,result,error):
        # Cancelled discovery can finish after a new scan. Never apply it.
        if token is not self.stop or not self.active:return
        loading,self.loading=self.loading,''
        self.active=False
        self.progress.setRange(0,1)
        self.cancelbtn.hide()
        if self.stopping:
            self.close()
            return
        if loading and error:
            self.load_failed(_masked(str(error))[:540] or type(error).__name__)
            return
        if self.waiting.clock.isActive() and (done==self.finished or error or self.stop.is_set()):
            # A dispatch rejected before producing a report may have a stale preview.
            # Rebuild only on the user's next explicit click, not automatically.
            if done==self.finished and error:self.discard_preview()
            self.end_wait()
        if not loading:self.buttons()
        if self.stop.is_set() and not (done==self.finished and result is not None and not error):
            self.notice('任务已取消' if not error else '任务已取消：'+_masked(str(error))[:540])
            return
        if error:
            self.reset_watch()
            msg=_masked(str(error))[:540] or type(error).__name__
            self.notice(msg)
            if not self.quiet:
                QMessageBox.warning(self,'任务未完成',msg)
            return
        if not self.quiet:self.notice('就绪')
        try:done(result)
        except Exception as e:
            msg=_masked(str(e))[:540] or type(e).__name__
            if loading:self.load_failed(msg)
            else:
                self.notice(msg)
                QMessageBox.warning(self,'操作未完成',msg)
        finally:
            if not self.active and self.waiting.clock.isActive():self.end_wait()
            if not self.active:self.buttons()

    def load_failed(self,reason):
        self.branch.setText('未就绪 · 请刷新')
        self.notice(reason+'。点击右上角刷新重试。')
        self.buttons()

    def end_wait(self):
        self.waiting.clock.stop()
        self.views[2].setText('审查结果')
        for tab in self.views:tab.setEnabled(True)
        self.view(0)
        self.buttons()

    def review_event(self,stop,kind,value):
        # Ignore late notices/replies from a cancelled transport, even after a new click.
        if stop is not self.stop or stop.is_set() or not self.waiting.clock.isActive():
            if kind=='request':value.skip()
            return
        if kind=='preparing':self.waiting.preparing(*value)
        elif kind=='progress':self.waiting.progress(*value)
        elif kind=='request':self.request(value)
        else:self.notice(_masked(value))

    def dispatch_block(self):
        if self.loading:
            return self.loading, '初始化尚未完成。请等待，或取消后点击右上角刷新。'
        if self.waiting.clock.isActive():
            return '审查进行中…', '本次审查尚未结束。等待结果或点击取消任务，不会重复派发。'
        if self.active or self.stopping:
            return '正在处理…', '请等待当前操作结束，再派发审查。'
        if not self.state:
            return '项目未就绪', '请选择 Git 项目，或点击右上角刷新重试。'
        if self.page!=0:
            return '前往模型审查', '请先切换到模型审查页。'
        if not self.providers:
            return '尚无可用工具', '点击「API Key 直连」即可添加线路，无需安装客户端。也可以安装并配置审查工具后刷新。'
        if self.plan and not any(self.plan['batches']):
            return '无可发补丁', '预览没有可发送的补丁。请查看排除原因，重新勾选或刷新后预览。'
        if not self.selections.get(self.scope_key()):
            return '请勾选文件', '请在「变更清单」中勾选至少一个可审查文件。'
        if not any(r.on.isChecked() and r.p for r in self.rows):
            return '请启用线路', '请先点击「测试连接」，验证通过后启用线路。'
        return '', ''

    def buttons(self):
        idle=not (self.active or self.stopping)
        ready=idle and bool(self.state)
        for w in (self.project,self.refreshbtn,*self.nav):w.setEnabled(idle)
        for w in (self.choose_all,self.choose_none,self.tree.panel,self.scope,self.tests,self.runbtn):
            w.setEnabled(ready)
        self.review.setEnabled(idle and bool(self.providers))
        chosen=ready and self.page==0 and bool(self.selections.get(self.scope_key()))
        block,reason=self.dispatch_block()
        self.sendbtn.setText(block or '派发审查')
        self.sendbtn.setEnabled(not block)
        hint=reason or ('将勾选的可审查补丁、规则和匹配的审查技能全文发送给启用线路，可能消耗额度。'
                        '可先点「发送内容」核对；客户端自动发送会使用剪贴板。')
        self.sendbtn.setToolTip(hint)
        self.sendbtn.setAccessibleDescription(hint)
        self.previewbtn.setEnabled(chosen)
        self.api_key_btn.setEnabled(ready)
        self.setup_cli_btn.setEnabled(idle)

    def init_data(self):
        if self.active or self.providers or self.stopping:return
        self.state=None
        def load(stop):
            if stop.is_set():return
            p=discover_providers()
            if stop.is_set():return
            try:
                current=json.loads(SETTINGS.read_text(encoding='utf8'))
                if not isinstance(current,list):current=[]
            except (ValueError,OSError):current=[]
            current=[item for item in current if isinstance(item,dict)]
            for item in current:
                if item.get('keychain'):
                    try:
                        saved=connection.restore(item)
                        p[saved.name]=saved
                    except Exception:item['locked']=True
            accounts={v.api:connection.account(v.api) for v in p.values() if v.api in ('codex','claude')}
            accounts['codex_runtime']=codex_runtime.description()
            return p,current,accounts
        def ready(result):
            self.providers,current,self.accounts=result
            if self.providers or current:
                for item in current or default_reviewers(self.providers):self.add(item)
            else:
                self.countText.setText(self.accounts['codex_runtime'])
            self.read_project()
        self.task('正在查找已安装并配置的 AI 工具',load,ready,loading='读取工具…')

    def count(self,*_):
        n=sum(r.on.isChecked() for r in self.rows)
        self.countText.setText(f'{n} 路启用')
        self.buttons()
        if self.stack.currentIndex()==1:self.preview_lines()

    def client_routes(self):
        return {p.api:key for key,p in self.providers.items() if p.api in APPS and not p.reason}

    def client_menu(self):
        routes=self.client_routes()
        if not routes:
            self.notice('未检测到已安装且有使用记录的客户端。')
            return
        menu=QMenu(self)
        for api in routes:
            menu.addAction(APPS[api]+'  ·  无需 CLI',lambda checked=False,k=api:self.use_client(k))
        menu.addSeparator()
        menu.addAction('仅启用以上客户端',lambda:self.use_client(None))
        menu.exec(self.clients.mapToGlobal(self.clients.rect().bottomLeft()))

    def use_client(self,api):
        routes=self.client_routes()
        if not routes or (api and api not in routes):
            self.notice('客户端不可用，请先安装并完成配置。')
            return
        if not api:
            for r in self.rows:
                r.on.setChecked(False)
        for key in ([api] if api else routes):
            row=next((r for r in self.rows if r.p and r.p.api==key),None)
            if row is None:
                self.add({'provider':routes[key]})
                row=self.rows[-1]
            row.on.setChecked(True)
        QTimer.singleShot(80,lambda:self.sc.ensureWidgetVisible(row.row) if row in self.rows else None)
        self.notice('已启用客户端。请核对其他已选线路，点「保存配置」可保留下次使用。')

    def cli_setup_menu(self):
        if self.active or self.stopping:return
        menu=QMenu(self)
        for api,title in cli_setup.NAMES.items():
            menu.addAction(title+' · 自动 CLI',
                           lambda checked=False,tool=api:self.begin_cli_setup(tool))
        menu.exec(self.setup_cli_btn.mapToGlobal(self.setup_cli_btn.rect().bottomLeft()))

    def begin_cli_setup(self,api):
        if self.active or self.stopping or api not in cli_setup.NAMES:return
        if self.page!=0:self.switch(0)
        row=next((r for r in self.rows if r.p and r.p.api==api),None)
        if row:
            self.sc.ensureWidgetVisible(row.row)
        else:
            if self.cli_setup_pending:
                self.cli_setup_pending._stop_cli_attempt()
                self.cli_setup_pending.row.deleteLater()
            # Keep the provisional row off-screen and out of config until setup succeeds.
            row=Reviewer(self,dict(provider=cli_setup.NAMES[api],enabled=False))
            self.cli_setup_pending=row
        row._connect_cli(api)

    def add_api_key(self):
        if self.active or self.stopping:return
        from api_profiles_ui import ApiDialog
        form=ApiDialog(self)
        try:
            if not form.exec() or not form.route:return
            route=form.route
            self.providers[route.provider.name]=route.provider
            self.add(dict(provider=route.provider.name,model=route.model,effort=route.effort,enabled=True))
            self.discard_preview()
            self.buttons()
            row=self.rows[-1]
            if form.verified:
                row.verified=row.fingerprint()
                row.hint()
                row.on.setChecked(True)
            if not self.save():return
            self.notice('线路已连接' if form.verified else '已添加 · 请点击测试连接后启用')
        finally:form.deleteLater()

    def add(self,item=None):
        follow=item is None
        if follow:
            if not self.providers:
                self.notice('未检测到已安装并配置的审查工具。')
                return
            choices=family_choices(self.providers)
            existing={FAMILIES.get(r.p.api) for r in self.rows if r.p}
            pick=next((key for family,key in choices.items() if family not in existing),None)
            item={'provider':pick or next(iter(choices.values()),''),'enabled':bool(pick)}
        row=Reviewer(self,item)
        self._add_reviewer(row)
        if follow:
            QTimer.singleShot(70,lambda:self.sc.ensureWidgetVisible(row.row) if row in self.rows else None)
            self.notice('已添加，请核对工具与型号。接入方式和直连网关在右侧 … 菜单。')

    def _add_reviewer(self,row):
        row.provider.currentIndexChanged.connect(self.count)
        self.rows.append(row)
        self.listing.addWidget(row.row)
        self.count()

    def remove(self,r):
        if len(self.rows)==1:
            self.notice('至少保留一行，可取消勾选。')
            return
        r._stop_cli_attempt()
        self.rows.remove(r)
        self.listing.removeWidget(r.row)
        r.row.hide()
        r.row.deleteLater()
        self.count()

    def save(self):
        if not self.rows or not self.providers:
            self.notice('没有可保存的审查工具，已保留原配置。')
            return False
        data=[r.config() for r in self.rows]
        if not data:
            return False
        if any(r.p and r.p.source[:1]==('manual-session',) and r.p.key() in r.model.currentText() for r in self.rows):
            self.notice('模型 ID 含有密钥，已阻止保存。')
            return False
        if any(x['enabled'] and x['model'] and not MODEL.fullmatch(x['model']) for x in data):
            self.notice('模型 ID 不合法')
            return False
        try:
            SETTINGS.parent.mkdir(exist_ok=True,parents=True)
            tmp=SETTINGS.with_suffix(f'.{os.getpid()}.tmp')
            tmp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
            tmp.replace(SETTINGS)
        except OSError as e:
            self.notice(str(e))
            return False
        self.notice('已保存审查配置')
        return True

    def switch(self,i):
        self.page=i
        self.reset_watch()
        self.nav[i].setChecked(True)
        self.title.setText(['模型审查','回归测试','运行记录'][i])
        for w in [self.scope,self.previewbtn,self.sendbtn,self.review]:
            w.setVisible(i==0)
        self.runbtn.setVisible(i==1)
        self.tests.setVisible(i==1)
        for n,w in enumerate(self.views):
            w.setVisible(i==0 or n!=1)
        self.views[0].setText(['变更清单','变更清单','近期报告'][i])
        self.views[2].setText(['审查结果','测试结果','报告详情'][i])
        self.work_hint.setText(('核对所选改动，再派发给已启用的线路','选择回归范围，运行后查看日志','从本机报告快速恢复上次上下文')[i])
        self.focus_result.setVisible(i!=2)
        self.split.use_page(i)
        if i==2:
            self.view(0)
            self.read_history()
        else:self.reset_plan()

    def view(self,i):
        waiting=self.waiting.clock.isActive()
        if waiting:i=2
        self.stack.setCurrentIndex(3 if waiting else i)
        self.views[i].setChecked(True)
        for w in (self.batch,self.raw,self.reviewLine):w.setVisible(i==1 and bool(self.plan))
        self.meta.setVisible(i==0)
        self.file_stack.setCurrentIndex(1 if self.page==0 else 0)
        for w in (self.choose_all,self.choose_none):w.setVisible(self.page==0 and i==0)
        if i==1:
            if not self.plan and self.state and not self.active and self.selections.get(self.scope_key()):
                self.payload.setPlainText('正在本地生成审查范围，尚未发送…')
                self.preview(lambda:self.view(1))
            else:
                self.preview_lines()
        if i==2 and not waiting:
            self.report.show_report(self.latest,self.lastreport)

    def preview_lines(self):
        choice=self.reviewLine
        old=choice.currentText()
        choice.blockSignals(True)
        choice.clear()
        for number,row in enumerate(self.rows,1):
            if row.on.isChecked() and row.p:
                choice.addItem(f'{number} · {row.p.name}',row.p.api)
        if choice.count():choice.setCurrentIndex(max(0,choice.findText(old)))
        choice.blockSignals(False)
        self.render_payload()

    def render_payload(self,*_):
        if not self.plan or not self.plan['payloads']:
            self.payload.setPlainText('没有可派发的差异，请在变更清单核对排除原因。' if self.plan
                                      else '请先在变更清单勾选文件，再查看发送内容。')
            return
        api=self.reviewLine.currentData()
        if not api:
            self.payload.setPlainText('请启用一路审查后查看对应的发送内容。')
            return
        idx=max(0,self.batch.currentIndex())
        title=review_policy.profile(self.plan,api,idx).title
        self.reviewLine.setToolTip(self.reviewLine.currentText()+'\n'+title)
        self.payload.show_batch(self.plan,api,idx,self.raw.isChecked())

    def preview_diff(self,url):
        if not self.plan or self.raw.isChecked() or url.scheme()!='review-diff':return
        row=url.path()
        idx=self.batch.currentIndex()
        if not (row.isascii() and row.isdigit() and len(row)<=4 and 0<=idx<len(self.plan['batches'])):return
        batch=self.plan['batches'][idx]
        if int(row)<len(batch):
            self.open_file(batch[int(row)]['path'],idx)

    def choose(self):
        if self.active or self.stopping:return
        name=QFileDialog.getExistingDirectory(self,'选择 Git 仓库',str(self.root))
        if name:
            self.root=Path(name)
            self.state=None
            self.latest=None
            self.lastreport=''
            self.project.setText(self.root.name)
            self.branch.setText('正在读取…')
            self.refresh()

    def refresh(self):
        if self.active or self.stopping:return
        if not self.providers:return self.init_data()
        self.read_project()

    def read_project(self):
        self.reset_watch()
        self.plan=None
        self.raw.setChecked(False)
        self.stamp=None
        self.state=None
        self.tree.clear()
        self.payload.clear()
        clear(self.files)
        self.view(0)
        folder=self.root
        self.branch.setText('正在读取项目…')
        self.meta.clear()
        def read(stop):
            if stop.is_set():return
            root=repo(folder)
            if stop.is_set():return
            state=scan(root)
            scopes=[]
            for recent in (False, True):
                if stop.is_set():return
                changes=Changes(root,state,recent,stop)
                scopes.append((changes.rows(),changes.dirs))
            return root,state,scopes
        def done(result):
            if self.root!=folder:
                self.load_failed('项目目录已更改')
                return
            self.root,self.state,self.review_scopes=result
            self.project.setText(self.root.name)
            self.project.setToolTip(str(self.root))
            self.branch.setText(self.state['branch']+'    /    '+self.state['head'][:10])
            self.scope.blockSignals(True)
            self.scope.setCurrentIndex(0 if self.state['files'] else 1)
            self.scope.blockSignals(False)
            if self.page==2:self.read_history()
            else:self.reset_plan()
            scope='工作区干净，已选最近提交。' if not self.state['files'] else '正在查看未提交改动。'
            if not self.providers:
                self.notice('未检测到已安装并配置的审查工具。配置后点击右上角刷新重新扫描。')
            else:
                self.notice(scope+('勾选要审查的文件。双击子模块进入，双击文件查看差异。' if self.page==0 else ''))
        self.task('读取项目',read,done,loading='读取项目…')

    def reset_plan(self,*_):
        self.plan=None
        self.raw.setChecked(False)
        self.payload.clear()
        self.buttons()
        self.view(0)
        clear(self.files)
        if not self.state:return
        use_last=self.scope.currentIndex()==1 if self.page==0 else not self.state['files']
        items,self.review_dirs=self.review_scopes[int(use_last)]
        if self.page==1 and not use_last:
            items=[(s,'',None) for s in self.state['files']]
        self.meta.setText(('最近提交' if use_last else '工作区')+f'    ·    {len(items)} 个文件')
        self.file_rows(items)

    def scope_key(self):
        return (str(self.root),self.state['branch'],self.scope.currentText(),self.state['head'])

    def fill_tree(self,items):
        key=self.scope_key()
        selectable={path for path,detail,_ in items if not detail.startswith('排除 · ')}
        chosen=self.selections.get(key,selectable if len(selectable)==1 else set()) & selectable
        self.selections[key]=chosen
        self.tree.replace(items,getattr(self,'review_dirs',set()),selectable,chosen,
                          keep_folder=bool(self.plan))
        self.show_count()

    def show_count(self):
        n=len(self.selections.get(self.scope_key(),()))
        self.meta.setText(f'已选 {n} / {len(self.tree.changes.available)} 个文件')
        self.buttons()

    def discard_preview(self):
        if self.plan:
            self.tree.changes.stale=True
            self.tree.changes.repaint_rows()
        self.plan=None
        self.raw.setChecked(False)
        self.payload.clear()

    def selection_changed(self):
        self.discard_preview()
        self.show_count()
        self.notice('范围已更新。将仅为勾选文件重新生成补丁和规则。')

    def mark_files(self,checked):
        if self.state and not self.active:
            self.tree.changes.mark_all(checked)

    def open_file(self,path,index):
        if self.active or not self.state:return
        scope=self.scope.currentText()
        if self.plan and index is not None and self.stack.currentIndex()==1:
            from diff_editor import DiffDialog, open_live_preview
            plan=self.plan
            if not 0<=index<len(plan['batches']):return
            for item in plan['batches'][index]:
                if item['path']!=path:continue
                patch=item['patch']
                dialog=show_patch(self,path,scope+' · 预览快照',patch)
                if not isinstance(dialog,DiffDialog):return
                root,key=self.root,self.scope_key()
                expected=plan.get('snap',{})
                def same_selection():
                    return (self.plan is plan and self.root==root and self.state is not None
                            and self.scope_key()==key and path in self.selections.get(key,()))
                if scope==TARGETS[1]:
                    dialog.note='历史提交快照，只读。编辑当前文件请切换到「未提交改动」。'
                elif item.get('status') in ('deleted','renamed'):
                    dialog.note='删除或改名文件仅可查看原始快照。'
                elif (plan.get('target')==TARGETS[0] and plan.get('root')==root and
                      'fingerprint' in expected and item.get('status') in ('modified','added','untracked')
                      and same_selection()):
                    dialog.offer_live(lambda:open_live_preview(root,path,expected,patch),same_selection)
                else:
                    dialog.note='文件不在当前勾选范围或工作区快照无法验证；请重新勾选并预览。'
                dialog._actions()
                return
            return
        from diff_editor import DiffDialog, inspect_change
        root,head,branch=self.root,self.state['head'],self.state['branch']
        def read():
            state=scan(root)
            if state['head']!=head or state['branch']!=branch:
                raise ValueError('分支或提交已变化，请先刷新工作区。')
            return inspect_change(root,state,path,scope==TARGETS[1],self.stop)
        def done(result):
            DiffDialog(self,path,scope,*result).show()
        self.task('读取文件差异',read,done)

    def file_rows(self,items):
        if self.page==0:return self.fill_tree(items)
        if not items:
            self.files.addWidget(label('    当前范围没有可显示的改动。','muted'))
        if len(items)>120:
            self.files.addWidget(label('    仅展示前 120 项，实际范围以 OCR 预览为准。','muted'))
        for path,detail,idx in items[:120]:
            item,b=frame('row',margin=(16,6,14,6),gap=10)
            ico=label('')
            ico.setPixmap(icon('code','#528290',17).pixmap(17,17))
            b.addWidget(ico)
            base=Path(path)
            name=label(base.name)
            name.setToolTip(path)
            name.setMaximumWidth(385)
            b.addWidget(name)
            folder=label(base.parent.as_posix(),'quiet')
            folder.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
            folder.setToolTip(path)
            b.addWidget(folder,1)
            b.addWidget(label(detail,'green' if idx is not None else 'muted'))
            if idx is not None:
                b.addWidget(btn('',lambda n=idx:self.open_batch(n),'right','flat','查看本批次补丁'))
            self.files.addWidget(item)

    def open_batch(self,n):
        self.batch.setCurrentIndex(n)
        self.view(1)

    def preview(self,after=None):
        if self.active:return
        self.reset_watch()
        if not self.state:return
        chosen=frozenset(self.selections.get(self.scope_key(),()))
        if not chosen:
            self.notice('请至少勾选一个文件')
            return
        root,target=self.root,self.scope.currentText()
        key=self.scope_key()
        self.plan=None
        self.raw.setChecked(False)
        def done(plan):
            if (self.page!=0 or not self.state or key!=self.scope_key() or
                    chosen!=self.selections.get(key)):
                self.notice('文件选择或范围已变化，未发送。请重新选择。')
                return
            if any(self.state[k]!=plan['snap'][k] for k in ('branch','head')):
                self.notice('分支或提交已变化，请先刷新项目再预览。')
                return
            self.plan=plan
            self.state=plan['snap']
            self.review_dirs=set(plan['dirs'])
            self.branch.setText(self.state['branch']+'    /    '+self.state['head'][:10])
            self.buttons()
            self.view(0)
            clear(self.files)
            self.batch.blockSignals(True)
            self.batch.clear()
            self.batch.addItems([f'第 {i+1} / {len(plan["batches"])} 批' for i in range(len(plan['batches']))])
            self.batch.blockSignals(False)
            pv=plan['preview']
            index={p['file']:i for i,pack in enumerate(plan['batches']) for p in pack}
            items=[(f['path'],plan['skip'].get(i,f"+{f.get('insertions',0)}   −{f.get('deletions',0)}"),index.get(i))
                   for i,f in enumerate(pv['reviewable_files'],1)]
            items.extend((f['path'],'未勾选' if f.get('reason')=='未勾选，未审查' else '排除 · '+str(f.get('reason','OCR')),None) for f in pv['excluded_files'])
            self.review_scopes[self.scope.currentIndex()]=(
                [(p,d if d.startswith('排除 · ') else '',None) for p,d,_ in items], self.review_dirs)
            self.file_rows(items)
            self.meta.setText(f"已选 {len(pv['reviewable_files'])}    ·    可发送 {len(index)}")
            self.notice(f'本地预览就绪    ·    {len(plan["batches"])} 批    ·    请核对技能全文与补丁，尚未发送')
            if plan.get('ocr_fallback'):
                self.notice('未检测到 OCR，已交由当前线路模型直接审查所选文件    ·    '
                            f'{len(plan["batches"])} 批    ·    尚未发送')
            if not index:
                self.buttons()
                self.notice('没有可发送的补丁。请核对排除原因或重新生成本地预览。')
            elif after:after()
        def build(token):
            def progress(*args):
                if after:self.bus.review.emit(token,'preparing',args)
                else:
                    n,total,name=args
                    self.bus.notice.emit(f'文件指纹 {n}/{total}  {name}' if total else name)
            return prepare(root,target,token,selected=chosen,progress=progress)
        self.task('生成 OCR 预览',build,done,with_token=True)

    def focus_review_route(self,label):
        if self.active or self.stopping:
            self.notice('请等当前任务结束后定位线路。')
            return
        for row in self.rows:
            p=row.p
            if not p:
                continue
            if row.needs_test() and row.verified!=row.fingerprint():raise ValueError('请先测试连接')
            rec=row.config()
            try:
                same=Route(p,rec['model'],rec['effort']).label==label
            except ValueError:
                same=False
            if not same:
                continue
            if self.page!=0:
                self.switch(0)
            self.sc.ensureWidgetVisible(row.row)
            row.options.setFocus(Qt.OtherFocusReason)
            if p.api=='workbuddy':
                self.notice('已定位 '+p.name+'，在该行 … 菜单查明适用的 CLI 登录方式。')
            else:
                self.notice('已定位 '+p.name+('，可在该行 … 菜单打开官方 CLI 登录。' if p.api in cli_setup.NAMES
                                            else '；未改配置或重发。'))
            return
        self.notice('找不到与报告相同的线路。若模型、强度或工具已变更，请在模型审查页重新选择。')

    def routes(self):
        routes=[]
        for row in self.rows:
            if not row.on.isChecked():continue
            if not row.p:raise ValueError('供应商已不存在')
            if row.needs_test() and row.verified!=row.fingerprint():raise ValueError('请先测试连接')
            rec=row.config()
            routes.append(Route(row.p,rec['model'],rec['effort']))
        if not routes:raise ValueError('请至少启用一路审查')
        if len({r.label for r in routes})!=len(routes):raise ValueError('存在重复配置，请修改型号或强度')
        return tuple(routes)

    def send(self):
        block,reason=self.dispatch_block()
        if block:
            if not (self.active or self.waiting.clock.isActive()):self.notice(reason)
            return
        self.reset_watch()
        key=self.scope_key()
        chosen=frozenset(self.selections[key])
        try:routes=self.routes()
        except ValueError as e:
            self.notice(_masked(str(e)))
            return
        # Use only this click's in-memory route choices. Saving preferences is separate.
        automatic=AUTO_SEND and self.automatic.isChecked()
        self.merge_requested=threading.Event()
        self.waiting.begin(len(chosen),len(routes))
        self.views[2].setText('审查进度')
        for tab in self.views:tab.setEnabled(False)
        self.view(2)

        def start():
            plan=self.plan
            try:
                if (self.page!=0 or not self.state or self.scope_key()!=key or routes!=self.routes()
                        or automatic!=(AUTO_SEND and self.automatic.isChecked())):
                    raise ValueError('范围或线路已变化，未发送。请重新派发。')
                if not plan or not plan['batches']:raise ValueError('没有可发送的补丁')
                paths=[p['path'] for b in plan['batches'] for p in b]
                excluded={f['path'] for f in plan.get('selected_excluded',[])}
                current=self.selections.get(key,set())
                if (plan['root']!=self.root or plan['target']!=key[2] or
                        any(plan['snap'][k]!=self.state[k] for k in ('branch','head')) or
                        current!=chosen-excluded or len(paths)!=len(set(paths)) or not set(paths)<=current):
                    raise ValueError('补丁与选择范围不符，未发送。请重新预览。')
                job=review_policy.take_job(plan,routes)
            except Exception as e:
                self.notice(_masked(str(e))[:540] or type(e).__name__)
                self.end_wait()
                return
            self.requests=[]
            self.waiting.scope.setText(f'已选 {len(chosen)} 个文件  ·  可发送 {len(paths)} 个  ·  {len(routes)} 路启用')
            self.waiting.preparing(0,0,'派发前核对 Git 状态')
            def run():
                stop=self.stop
                def event(kind,value):
                    if not stop.is_set():self.bus.review.emit(stop,kind,value)
                    elif kind=='request':value.skip()
                def notify(msg):event('notice',msg)
                reviewer=reviewer_for(job,lambda req:event('request',req),automatic,notify)
                def checking(n,total,name):
                    event('preparing',(n,total,name))
                return dispatch(job,routes,notify,stop,reviewer,
                                progress=lambda *args:event('progress',args),
                                merge=self.merge_requested,checking=checking)
            self.task('派发审查',run,self.finished)
        if self.plan:start()
        else:self.preview(start)

    def check(self,verify=False):
        if verify:return self.send()
        if self.active:return
        self.reset_watch()
        selected=[r for r in self.rows if r.on.isChecked()]
        try:routes=self.routes()
        except ValueError as e:
            self.notice(_masked(str(e)))
            return
        if not self.save():return
        def ready(result):
            _,values=result
            for row,(info,problem) in zip(selected,values):
                row.info((problem+'   ' if problem else '')+info)
            self.notice('额度已更新。未知额度请在对应客户端查看。')
        self.task('查询账号与额度',lambda:inspect_routes(routes,False,self.stop,self.bus.notice.emit),ready)

    def launch(self,api):
        path=launcher(api)
        if WINDOWS and path:
            try:os.startfile(path)
            except OSError:self.notice('未能打开客户端，请手动切换。')
        else:self.notice('请手动切换至客户端。')

    def request(self,req):
        if self.stop.is_set():
            req.skip()
            return
        self.requests.append(req)
        if len(self.requests)==1:self.handoff()

    def handoff(self):
        if not self.requests:return
        req=self.requests[0]
        d=QDialog(self)
        d.setWindowTitle(req.name+'  /  客户端审查')
        d.resize(695,500)
        layout=QVBoxLayout(d)
        layout.setContentsMargins(20,20,20,18)
        layout.setSpacing(13)
        layout.addWidget(label('使用 '+req.name+' 当前账号','title'))
        tip=label(req.fallback+'复制后在客户端新建会话，选择模型，粘贴并发送。请保持此窗口打开。AI Relay 会按本批编号匹配回复。客户端使用自身的订阅、积分和工具权限。','muted')
        tip.setWordWrap(True)
        layout.addWidget(tip)
        view=editor()
        view.setPlainText(req.prompt)
        layout.addWidget(view)
        info=label('等待复制  ·  '+req.tag,'muted')
        layout.addWidget(info)
        actions=QHBoxLayout()
        def copy():
            req.arm()
            QApplication.clipboard().setText(req.prompt)
            info.setText('已复制。等待客户端回复，未自动发送。未识别时请复制完整 JSON 并导入。')
            self.launch(req.api)
        def paste():
            if not req.submit(QApplication.clipboard().text()):
                info.setText('未匹配编号或 JSON 不完整。请复制本批次完整回复。')
        def cancel_all():
            self.cancel()
            d.reject()
        actions.addWidget(btn('取消整次审查',cancel_all))
        actions.addWidget(btn('跳过本批',d.reject))
        actions.addStretch()
        actions.addWidget(btn('从剪贴板导入回复',paste,'paper'))
        actions.addWidget(btn(('复制并打开 ' if WINDOWS else '复制后请切换至 ')+req.name,copy,'copy','primary'))
        layout.addLayout(actions)
        clock=QTimer(d)
        clock.timeout.connect(lambda:d.accept() if req.done.is_set() else None)
        clock.start(300)
        if not d.exec():req.skip()
        clock.stop()
        if self.requests and self.requests[0] is req:self.requests.pop(0)
        d.deleteLater()
        if self.requests:QTimer.singleShot(0,self.handoff)

    def run_tests(self):
        if self.active or not self.state or self.page!=1:return
        suite=self.suite.currentText()
        self.task('运行 Flutter 测试',lambda:regression(self.root,suite,self.bus.notice.emit,self.stop),self.finished)

    def finished(self,result):
        self.lastreport,self.latest=result
        for line in self.rows:
            if not line.needs_test() or not line.on.isChecked():continue
            try:name=Route(line.p,line.model.currentText().strip(),line.effort.currentText()).label
            except ValueError:continue
            if any(s.startswith(name+' 第') and any(k in s for k in ('HTTP 401','HTTP 403','需要授权','访问被拒绝'))
                   for s in self.lastreport.splitlines()):
                line.verified=None
                line.failure='授权或权限失效，请重新测试'
                line.hint()
        self.view(2)
        self.notice(self.lastreport.splitlines()[0]+'   ·   报告已保存')

    def reset_watch(self,*_):
        self.watch.setChecked(False)
        self.pending=None
        self.stamp=None

    def watch_changed(self,on):
        self.pending=None
        self.stamp=None
        self.notice('监听已开启。连续两次状态稳定后自动测试。' if on else '监听已关闭')

    def tick(self):
        if self.active or not self.watch.isChecked() or self.page!=1:return
        def done(stamp):
            if stamp==self.pending and stamp!=self.stamp:
                self.stamp=stamp
                self.run_tests()
            self.pending=stamp
        self.task('检查变更',lambda:snapshot(self.root)['fingerprint'],done,True)

    def read_history(self):
        clear(self.files)
        if not self.state:return
        records=[]
        for kind,title in [('tests','回归测试'),('reviews','模型审查')]:
            parent=history(self.root,self.state['branch'],kind)
            records.extend((p.parent.name,title,p) for p in parent.glob('*/report.txt'))
        self.meta.setText('当前分支   ·   '+str(len(records))+' 份报告')
        if not records:
            self.files.addWidget(label('    当前分支暂无运行记录。','muted'))
        for stamp,title,path in sorted(records,reverse=True)[:60]:
            day=f'{stamp[0:4]}-{stamp[4:6]}-{stamp[6:8]}   {stamp[9:11]}:{stamp[11:13]}:{stamp[13:15]}'
            w,b=frame('row',margin=(12,5,10,5))
            b.addWidget(label(title,'green'))
            b.addWidget(label(day,'mono'))
            b.addStretch()
            b.addWidget(btn('打开报告',lambda p=path:self.open_report(p),'right','flat'))
            self.files.addWidget(w)

    def open_report(self,p):
        self.latest=p.parent
        self.lastreport=p.read_text(encoding='utf-8-sig')
        self.view(2)

    def open_help(self):
        guide=Path(__file__).resolve().with_name('README.md')
        if not guide.is_file() and guide.parent.name=='app':
            guide=guide.parent.parent/'README.md'
        try:
            text=guide.read_text(encoding='utf-8-sig')
        except (OSError,UnicodeError):
            self.notice('无法读取使用说明，请检查正式发行文件或源码目录中的 README.md。')
            return
        show_help_text(self,text)

    def open_folder(self):
        here=self.latest or HOME
        here.mkdir(exist_ok=True,parents=True)
        QDesktopServices.openUrl(QUrl.fromLocalFile(str(here)))

    def merge_now(self):
        if not self.active or not self.waiting.clock.isActive() or not self.waiting.merge.isEnabled():return
        self.merge_requested.set()
        self.cancel()
        self.waiting.title.setText('正在合并已返回结果')
        self.cancelbtn.hide()
        self.notice('正在停止未完成的任务并合并有效回复…')

    def cancel(self):
        self.waiting.merge.setEnabled(False)
        self.stop.set()
        self.reset_watch()
        if self.loading:
            # These workers only read local data. Detach immediately; their own
            # token remains cancelled even when Refresh starts another task.
            self.active=False
            self.loading=''
            self.progress.setRange(0,1)
            self.cancelbtn.hide()
            self.load_failed('加载已取消')
            return
        for req in self.requests:req.skip('已取消')
        if self.waiting.clock.isActive():
            self.waiting.route_list.hide()
            self.waiting.line.show()
            self.waiting.title.setText('正在取消审查')
            self.waiting.line.setText('已停止派发，正在整理已收到的回复')
        self.notice('正在取消…')

    def closeEvent(self,event):
        self.stopping=True
        self.timer.stop()
        if self.active:self.cancel()
        if self.active:
            event.ignore()
            return
        if self.cli_setup_pending:
            self.cli_setup_pending._stop_cli_attempt()
            self.cli_setup_pending.row.deleteLater()
            self.cli_setup_pending=None
        for row in self.rows:
            row.snapshot_timer.stop()
            row.cli_timer.stop()
            row._stop_cli_models()
        self.snapshot_pool.shutdown(wait=False,cancel_futures=True)
        self.pool.shutdown(wait=False,cancel_futures=True)
        for p in self.providers.values():
            if getattr(p,'source',())[:1]==('manual-session',):p.forget()
        event.accept()


def main():
    import desktop_icons
    desktop_icons.prepare()
    app=QApplication([])
    desktop_icons.apply(app)
    app.setStyle('Fusion')
    app.setStyleSheet(STYLE)
    folder=initial_project(sys.argv[1:])
    if folder is None:
        folder=QFileDialog.getExistingDirectory(None,'选择 Git 仓库',str(Path.home()))
        if not folder:
            return 0
    ui=Window(folder)
    ui.show()
    return app.exec()


if __name__=='__main__':
    sys.exit(main())
