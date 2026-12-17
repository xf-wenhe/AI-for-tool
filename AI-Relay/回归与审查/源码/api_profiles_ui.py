"""Qt editor for a deliberately configured, session-only HTTP review route."""
import queue
import threading
from PySide6.QtCore import QTimer, Qt
from PySide6.QtWidgets import (QCheckBox,QComboBox,QDialog,QDialogButtonBox,QFormLayout,QHBoxLayout,
                               QLabel,QLineEdit,QPushButton,QVBoxLayout,QWidget)
from providers import DEFAULT
from api_profiles import FORMATS, SessionProvider, checked_model, list_models, public_levels, protocol_levels

class ApiDialog(QDialog):
    def __init__(self,parent=None):
        super().__init__(parent)
        self.setWindowTitle('添加 API Key 直连线路')
        self.setMinimumWidth(460)
        self.setModal(True)
        self.route=None
        self.models={}
        self.pending=None
        v=QVBoxLayout(self)
        tip=QLabel('密钥只用于下方地址，本次退出即忘记，不写入配置或报告。获取模型只查询目录，不发送代码。')
        tip.setWordWrap(True); v.addWidget(tip)
        f=QFormLayout(); v.addLayout(f)
        self.protocol=QComboBox()
        for code,(label,_) in FORMATS.items():self.protocol.addItem(label,code)
        f.addRow('上游协议',self.protocol)
        self.url=QLineEdit(FORMATS[self.code()][1]); f.addRow('基础地址',self.url)
        self.key=QLineEdit(); self.key.setEchoMode(QLineEdit.Password)
        self.key.setMaxLength(4096); self.key.setPlaceholderText('输入本次使用的 API Key')
        f.addRow('API Key',self.key)
        field=QWidget(); h=QHBoxLayout(field);h.setContentsMargins(0,0,0,0)
        self.model=QComboBox();self.model.setEditable(True);self.model.setInsertPolicy(QComboBox.NoInsert)
        self.model.lineEdit().setPlaceholderText('可手动输入模型 ID');self.model.lineEdit().setMaxLength(153)
        self.fetch=QPushButton('获取模型');h.addWidget(self.model,1);h.addWidget(self.fetch)
        f.addRow('模型',field)
        self.effort=QComboBox();f.addRow('推理强度',self.effort)
        self.manual=QCheckBox('按供应商说明手动指定强度（未核验）')
        self.manual.setToolTip('仅用于此地址、协议和模型。服务端可能拒绝，不会降级或重试。')
        f.addRow('',self.manual)
        self.status=QLabel('可直接手填模型。只有能确认支持的强度才会列出，默认不传参数。')
        self.status.setWordWrap(True);self.status.setTextFormat(Qt.PlainText);v.addWidget(self.status)
        self.buttons=QDialogButtonBox(QDialogButtonBox.Ok|QDialogButtonBox.Cancel)
        self.buttons.button(QDialogButtonBox.Ok).setText('添加本次线路')
        self.buttons.button(QDialogButtonBox.Cancel).setText('取消')
        # Enter should not unintentionally authenticate and fetch models.
        self.fetch.setAutoDefault(False)
        v.addWidget(self.buttons)
        self.timer=QTimer(self);self.timer.setInterval(40);self.timer.timeout.connect(self.poll)
        self.fetch.clicked.connect(self.load);self.buttons.accepted.connect(self.add_route)
        self.buttons.rejected.connect(self.reject);self.url.textChanged.connect(self.changed_target)
        self.key.textChanged.connect(self.invalidate);self.protocol.currentIndexChanged.connect(self.changed_protocol)
        self.model.currentTextChanged.connect(self.model_changed);self.manual.toggled.connect(self.levels)
        self.levels()

    def code(self):return self.protocol.currentData()

    def stop_fetch(self):
        if self.pending:self.pending[0].set()
        self.pending=None;self.timer.stop();self.fetch.setEnabled(True)

    def invalidate(self,*_):
        self.stop_fetch()
        self.models={}
        self.model.clear()
        self.levels()

    def changed_target(self,*_):
        self.key.clear();self.invalidate()
        self.status.setText('目标地址已改变。请重新输入密钥，旧目录不会用于新地址。')

    def changed_protocol(self,*_):
        self.url.setText(FORMATS[self.code()][1])
        self.changed_target()

    def model_changed(self,*_):
        self.manual.setChecked(False);self.levels()

    def levels(self,*_):
        value=self.model.currentText().strip().removeprefix('models/') if self.code()=='gemini_native' else self.model.currentText().strip()
        items=self.models.get(value,public_levels(self.code(),self.url.text(),value))
        can_specify=bool(value and len(items)==1 and value not in getattr(self.models,'declared',()))
        self.manual.setEnabled(can_specify)
        if self.manual.isChecked() and can_specify:items=protocol_levels(self.code())
        old=self.effort.currentText()
        self.effort.clear();self.effort.addItems(items)
        self.effort.setCurrentText(old if old in items else DEFAULT)
        self.effort.setEnabled(len(items)>1)

    def load(self):
        try:p=SessionProvider(self.code(),self.url.text(),self.key.text())
        except ValueError as e:self.status.setText(str(e));return
        self.stop_fetch()
        stop=threading.Event();q=queue.SimpleQueue()
        self.pending=stop,q
        self.fetch.setEnabled(False);self.status.setText('正在从 '+p.host+' 获取模型，可取消或手动填写。')
        def run():
            try:q.put((list_models(p,stop),None))
            except (ValueError,RuntimeError) as e:q.put((None,str(e)))
            except Exception:q.put((None,'读取模型失败。'))
            finally:p.forget()
        threading.Thread(target=run,daemon=True).start()
        self.timer.start()

    def poll(self):
        if not self.pending:return
        try:result,error=self.pending[1].get_nowait()
        except queue.Empty:return
        self.stop_fetch()
        if error:self.status.setText(error);return
        models,partial=result;current=self.model.currentText().strip()
        self.models=models
        self.model.blockSignals(True);self.model.clear();self.model.addItems(models)
        if current:self.model.setCurrentText(current)
        self.model.blockSignals(False);self.model_changed()
        self.status.setText(f'读取 {len(models)} 个模型'+('（列表已截断）' if partial else '')+'。没有列出的模型仍可手填。')

    def add_route(self):
        try:
            m=checked_model(self.code(),self.model.currentText())
            p=SessionProvider(self.code(),self.url.text(),self.key.text(),self.models)
            if p.key() in m:raise ValueError('请勿在模型 ID 中填写密钥。')
            if m not in p.models:p.models[m]=p.levels(m)
            effort=self.effort.currentText()
            if self.manual.isEnabled() and self.manual.isChecked() and effort!=DEFAULT:p.specify_effort(m,effort)
            from providers import Route
            self.route=Route(p,m,effort)
        except ValueError as e:self.status.setText(str(e));return
        self.accept()

    def done(self,status):
        self.stop_fetch();self.key.clear()
        super().done(status)
