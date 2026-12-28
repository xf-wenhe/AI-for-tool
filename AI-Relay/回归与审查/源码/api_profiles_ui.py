"""Qt editor for a deliberately configured, user-selected HTTP review route."""
import queue
import threading
from PySide6.QtCore import QTimer, Qt
from PySide6.QtWidgets import (QCheckBox,QDialog,QDialogButtonBox,QFormLayout,QHBoxLayout,
                               QLabel,QLineEdit,QPushButton,QVBoxLayout,QWidget)
from studio_theme import Combo
from connection import storage_name, persist, probe
from providers import DEFAULT, Route, credential, via_claude, claude_proxy, independent_claude
from api_profiles import endpoint, FORMATS, SessionProvider, checked_model, list_models, public_levels, protocol_levels

class ApiDialog(QDialog):
    def __init__(self,parent=None):
        super().__init__(parent)
        self.setWindowTitle('添加直连线路')
        self.setStyleSheet('QDialog {background:#f8fafc;} QLabel {color:#23364d;} QLineEdit,QComboBox {background:white; min-height:36px; padding:0 10px; border:1px solid #ccd8e5; border-radius:6px;} QComboBox {padding-right:30px;} QComboBox::drop-down {width:28px; border:0;} QComboBox::down-arrow {image:none;} QComboBox QLineEdit {min-height:24px; border:0; padding:0;} QComboBox:disabled {background:#eff3f7; color:#627389;} QPushButton {min-height:36px;} QLineEdit:focus,QComboBox:focus {border-color:#5066df;} QPushButton#probe {background:#4559ce; color:white; border-radius:7px; padding:0 16px;} QPushButton#probe:disabled {background:#9aa7cf;}')
        self.setMinimumWidth(570)
        self.verified=False
        self.imported=None
        self.setModal(True)
        self.route=None
        self.models={}
        self.pending=None
        v=QVBoxLayout(self);v.setContentsMargins(18,16,18,16);v.setSpacing(14)
        tip=QLabel('获取模型只查目录。测试连接会发送一条简短消息，可能计费，不发送项目代码。')
        tip.setWordWrap(True); v.addWidget(tip)
        f=QFormLayout(); v.addLayout(f)
        f.setVerticalSpacing(12)
        self.source=Combo()
        self.source.addItem('手动填写',None)
        for p in getattr(parent,'providers',{}).values():
            if p.source[:1] in (('claude',),('codex',)) and not p.reason and p.api in FORMATS:
                self.source.addItem('CC Switch · '+p.name,p)
        f.addRow('配置来源',self.source)
        self.transport=Combo(['API 直连','Claude Code → CC Switch 本机代理','独立 Claude Code（不切换供应商）'])
        self.transport.setCurrentIndex(0)
        f.addRow('接入方式',self.transport)
        self.transport_label=f.labelForField(self.transport)
        self.routes=getattr(parent,'providers',{})
        self.protocol=Combo()
        for code,(label,_) in FORMATS.items():self.protocol.addItem(label,code)
        f.addRow('上游协议',self.protocol)
        self.url=QLineEdit(FORMATS[self.code()][1]); f.addRow('基础地址',self.url)
        self.key=QLineEdit(); self.key.setEchoMode(QLineEdit.Password)
        self.key.setMaxLength(4096); self.key.setPlaceholderText('输入本次使用的 API Key')
        self.auth=Combo()
        for title,value in [('自动匹配','auto'),('Authorization · Bearer','bearer'),('x-api-key','key')]:
            self.auth.addItem(title,value)
        f.addRow('鉴权方式',self.auth)
        self.auth_label=f.labelForField(self.auth)
        keys=QHBoxLayout();keys.setSpacing(10)
        keys.addWidget(self.key)
        self.show_key=QPushButton('显示密钥')
        self.show_key.setCheckable(True)
        self.show_key.setAutoDefault(False)
        self.show_key.setMinimumWidth(98)
        self.show_key.toggled.connect(lambda on:self.show_key.setText('隐藏密钥' if on else '显示密钥'))
        self.show_key.toggled.connect(lambda on:self.key.setEchoMode(QLineEdit.Normal if on else QLineEdit.Password))
        keys.addWidget(self.show_key)
        f.addRow('API Key',keys)
        field=QWidget(); h=QHBoxLayout(field);h.setContentsMargins(0,0,0,0);h.setSpacing(10)
        self.model=Combo(editable=True)
        self.model.lineEdit().setPlaceholderText('可手动输入模型 ID');self.model.lineEdit().setMaxLength(153)
        self.fetch=QPushButton('获取模型');self.fetch.setMinimumWidth(98);h.addWidget(self.model,1);h.addWidget(self.fetch)
        f.addRow('模型',field)
        self.effort=Combo();f.addRow('推理强度',self.effort)
        self.manual=QCheckBox('按供应商说明手动指定强度（未核验）')
        self.manual.setToolTip('仅用于此地址、协议和模型。服务端可能拒绝，不会降级或重试。')
        f.addRow('',self.manual)
        self.status=QLabel('可直接手填模型。只有能确认支持的强度才会列出，默认不传参数。')
        self.status.setWordWrap(True);self.status.setTextFormat(Qt.PlainText);v.addWidget(self.status)
        self.storage=QLabel()
        f.addRow('',self.storage)
        self.test=QPushButton('测试连接')
        self.test.setObjectName('probe')
        self.status.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self.status.setStyleSheet('background:#eaf0fa; padding:10px; border-radius:7px;')
        self.test.setAutoDefault(False)
        self.test.clicked.connect(lambda:self.load(True))
        self.buttons=QDialogButtonBox(QDialogButtonBox.Ok|QDialogButtonBox.Cancel)
        self.buttons.button(QDialogButtonBox.Ok).setText('添加线路')
        self.buttons.button(QDialogButtonBox.Cancel).setText('取消')
        # Enter should not unintentionally authenticate and fetch models.
        self.fetch.setAutoDefault(False)
        footer=QHBoxLayout()
        footer.addWidget(self.test);footer.addStretch();footer.addWidget(self.buttons)
        v.addLayout(footer)
        self.timer=QTimer(self);self.timer.setInterval(40);self.timer.timeout.connect(self.poll)
        self.fetch.clicked.connect(lambda:self.load(False));self.buttons.accepted.connect(self.add_route)
        self.buttons.rejected.connect(self.reject);self.url.textChanged.connect(self.changed_target)
        self.key.textChanged.connect(self.invalidate);self.protocol.currentIndexChanged.connect(self.changed_protocol)
        self.model.currentTextChanged.connect(self.model_changed);self.manual.toggled.connect(self.levels)
        self.levels()

        self.effort.currentTextChanged.connect(self.reset_test)
        self.auth.currentIndexChanged.connect(self.invalidate)
        self.transport.currentIndexChanged.connect(self.change_transport)
        self.source.currentIndexChanged.connect(self.select_source)
        self.select_source()

    def feedback(self,text,state='idle'):
        colors={'idle':('#eaf0fa','#304966','#d6e2f4'),
                'ok':('#dcfce7','#116135','#65c991'),
                'error':('#fff0ee','#a42822','#f1aaa3')}
        bg,fg,border=colors[state]
        weight='700' if state!='idle' else '500'
        self.status.setStyleSheet(f'background:{bg};color:{fg};border:1px solid {border};border-radius:7px;padding:10px;font-weight:{weight};')
        self.status.setText(text)
        self.test.setText('重新测试' if self.verified else '测试连接')

    def reset_test(self,*_):
        self.verified=False
        self.stop_fetch()
        self.feedback('待验证 · 请核对目标地址后点击测试连接。')

    def use_proxy(self):
        return self.transport.currentIndex() in (1,2) and self.imported is not None

    def change_transport(self,*_):
        self.reset_test()
        proxy=self.use_proxy()
        self.fetch.setVisible(not proxy)
        self.storage.setText('通过 Claude Code 发送，需与 CC Switch 当前供应商一致' if proxy else
                             '只读引用 CC Switch，不复制密钥' if self.imported else '添加时存入 '+storage_name())
        if proxy and self.transport.currentIndex()==2:
            self.storage.setText('独立 CLI · 只读使用此供应商，不经过 CC Switch 当前代理')
            self.feedback('仅向所选上游发送本次内容，不切换全局配置。请测试连接。')
        elif proxy:
            try:claude_proxy(self.provider())
            except (ValueError,RuntimeError) as exc:self.feedback(str(exc),'error')
            else:self.feedback('本机代理与供应商匹配，点击测试连接验证模型。')

    def select_source(self,*_):
        p=self.imported=self.source.currentData()
        self.transport.setCurrentIndex(0)
        available=bool(p and p.source[:1]==('claude',) and via_claude(p).name in self.routes)
        self.transport.setVisible(available)
        self.transport_label.setVisible(available)
        self.show_key.setChecked(False)
        self.key.clear()
        for w in (self.protocol,self.url,self.key,self.show_key):w.setEnabled(not p)
        self.key.setPlaceholderText('使用供应商凭据' if p else '输入 API Key')
        self.protocol.setCurrentIndex(self.protocol.findData(p.api) if p else 0)
        try:base=endpoint(p.api,p.url) if p else FORMATS[self.code()][1]
        except ValueError:base=p.url
        self.url.setText(base)
        self.auth.setCurrentIndex(self.auth.findData(p.auth) if p else 0)
        self.auth.setVisible(self.code()=='anthropic')
        self.auth_label.setVisible(self.code()=='anthropic')
        self.auth.setEnabled(not p and self.code()=='anthropic')
        self.invalidate()
        self.model.clear()
        self.manual.setChecked(False)
        self.manual.setVisible(not p)
        if p:
            self.models=p.models
            self.model.addItems(list(p.models))
            self.levels()

        if available and p.host=='agentrouter.org' and independent_claude(p).name in self.routes:
            self.transport.setCurrentIndex(2)
        self.change_transport()

    def code(self):return self.protocol.currentData()

    def stop_fetch(self):
        if self.pending:self.pending[0].set()
        self.pending=None;self.timer.stop();self.fetch.setEnabled(True);self.test.setEnabled(True);self.buttons.button(QDialogButtonBox.Ok).setEnabled(True)

    def invalidate(self,*_):
        self.reset_test()
        self.models={}
        current=self.model.currentText()
        self.model.clear()
        self.model.setEditText(current)
        self.levels()

    def changed_target(self,*_):
        self.invalidate()
        self.feedback('目标地址已改变。请核对地址，密钥将发送到该地址。')

    def changed_protocol(self,*_):
        self.auth.setVisible(self.code()=='anthropic')
        self.auth_label.setVisible(self.code()=='anthropic')
        self.auth.setCurrentIndex(0)
        self.auth.setEnabled(not self.imported and self.code()=='anthropic')
        if self.url.text() in [v[1] for v in FORMATS.values()]:
            self.url.setText(FORMATS[self.code()][1])
        self.changed_target()

    def model_changed(self,*_):
        self.reset_test();self.manual.setChecked(False);self.levels()

    def levels(self,*_):
        value=self.model.currentText().strip().removeprefix('models/') if self.code()=='gemini_native' else self.model.currentText().strip()
        items=self.models.get(value,public_levels(self.code(),self.url.text(),value))
        can_specify=bool(value and len(items)==1 and value not in getattr(self.models,'declared',()))
        self.manual.setEnabled(can_specify and not self.imported)
        if self.manual.isChecked() and can_specify:items=protocol_levels(self.code())
        old=self.effort.currentText()
        self.effort.clear();self.effort.addItems(items)
        self.effort.setCurrentText(old if old in items else DEFAULT)
        self.effort.setEnabled(len(items)>1)

    def provider(self):
        if self.use_proxy():
            candidate=(independent_claude if self.transport.currentIndex()==2 else via_claude)(self.imported)
            if self.routes.get(candidate.name)!=candidate:raise ValueError('未找到对应代理线路')
            return candidate
        if self.imported:return self.imported
        return SessionProvider(self.code(),self.url.text().strip(),self.key.text().strip(),self.models,self.auth.currentData())

    def make_route(self):
        m=checked_model(self.code(),self.model.currentText())
        p=self.provider()
        effort=self.effort.currentText()
        if not self.imported:
            if m not in p.models:p.models[m]=p.levels(m)
            if self.manual.isEnabled() and self.manual.isChecked() and effort!=DEFAULT:p.specify_effort(m,effort)
        return Route(p,m,effort)

    def load(self,testing=False):
        if self.use_proxy() and not testing:return
        self.reset_test()
        try:
            route=self.make_route() if testing else None
            p=route.provider if testing else self.provider()
        except ValueError as e:self.feedback(str(e),'error');return
        stop=threading.Event();q=queue.SimpleQueue()
        self.pending=stop,q,testing
        self.fetch.setEnabled(False);self.test.setEnabled(False)
        self.buttons.button(QDialogButtonBox.Ok).setEnabled(False)
        self.feedback(('正在测试 ' if testing else '正在读取模型 · ')+p.host)
        def run():
            temp=p if isinstance(p,SessionProvider) else None
            try:
                if testing:q.put((probe(route,stop),None))
                else:
                    if not temp:temp=SessionProvider(p.api,p.url,credential(p),p.models,p.auth)
                    q.put((list_models(temp,stop),None))
            except (ValueError,RuntimeError) as e:q.put((None,str(e)))
            except Exception:q.put((None,'无法读取供应商凭据或模型。'))
            finally:
                if temp:temp.forget()
        threading.Thread(target=run,daemon=True).start()
        self.timer.start()

    def poll(self):
        if not self.pending:return
        try:result,error=self.pending[1].get_nowait()
        except queue.Empty:return
        testing=self.pending[2]
        self.stop_fetch()
        if error:self.feedback(error,'error');return
        if testing:
            self.verified,message=result
            if self.verified:self.feedback('✓  连接成功   ·   '+message.removeprefix('已连接 · ')+'   ·   可添加线路','ok')
            else:
                if '客户端授权' in message and not self.transport.isHidden() and not self.use_proxy():
                    message+='。若 Claude Code 已可用，可在「接入方式」选择独立 Claude Code。'
                self.feedback('连接失败 · '+message,'error')
            return
        models,partial=result;current=self.model.currentText().strip()
        self.models=self.imported.models if self.imported else models
        self.model.blockSignals(True);self.model.clear();self.model.addItems(models)
        if current:self.model.setCurrentText(current)
        self.model.blockSignals(False);self.model_changed()
        self.feedback(f'读取 {len(models)} 个模型'+('（列表已截断）' if partial else '')+'。没有列出的模型仍可手填。')

    def add_route(self):
        try:self.route=self.make_route()
        except ValueError as e:self.feedback(str(e),'error');return
        if not self.imported:
            try:persist(self.route.provider)
            except Exception:
                self.route.provider.forget()
                self.route=None
                hint={'Linux Secret Service':'请安装 secret-tool 并解锁服务',
                      'Windows 凭据管理器':'请检查 pywin32 和系统权限'}.get(storage_name(),'请解锁并检查权限')
                self.feedback(storage_name()+'写入失败，未保存线路。'+hint,'error')
                return
        self.accept()

    def done(self,status):
        self.stop_fetch();self.key.blockSignals(True);self.key.clear()
        super().done(status)
