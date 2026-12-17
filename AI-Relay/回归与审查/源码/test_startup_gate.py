"""Startup regression tests. Synthetic Qt providers, repositories and UIA; no live clients."""
from contextlib import nullcontext
import importlib.util
import io
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
from types import SimpleNamespace as NS
import unittest
from unittest.mock import Mock, patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import studio
from client_models import Snapshot


class Startup(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app=studio.QApplication.instance() or studio.QApplication([])
        cls.app.setStyle('Fusion')
        cls.app.setStyleSheet(studio.STYLE)

    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        self.enterContext(patch.object(studio,'SETTINGS',self.home/'settings.json'))
        self.catalog={studio.CODEX:studio.Provider(studio.CODEX,'codex','https://example.invalid',
                                                  {'fixture':(studio.DEFAULT,'medium')})}
        self.discover=Mock(side_effect=lambda:self.catalog)
        for name in ('providers','discover_providers'):
            self.enterContext(patch.object(studio,name,self.discover,create=True))
        self.enterContext(patch.object(studio,'default_reviewers',
                                      lambda p:[dict(provider=k) for k in p],create=True))
        self.enterContext(patch.object(studio,'repo',side_effect=lambda root:root))
        self.state=dict(branch='fixture',head='a'*40,files=['safe.py'])
        self.scan=self.enterContext(patch.object(studio,'scan',return_value=self.state))
        changes=self.enterContext(patch.object(studio,'Changes')).return_value
        changes.rows.return_value=[('safe.py','',None)]
        changes.dirs=set()
        self.prepare=self.enterContext(patch.object(studio,'prepare'))
        self.probe=self.enterContext(patch.object(studio,'inspect_routes'))
        self.enterContext(patch.object(studio.QMessageBox,'warning'))
        self.snapshot=self.enterContext(patch('client_models.read_snapshot',return_value=Snapshot()))
        self.entered=threading.Event()
        self.release=threading.Event()

    def window(self):
        w=studio.Window(self.home)
        self.addCleanup(w.close)
        self.addCleanup(self.release.set)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.show()
        return w

    def pump(self,condition):
        end=time.monotonic()+3
        while not condition() and time.monotonic()<end:
            self.app.processEvents()
            time.sleep(.005)
        self.app.processEvents()
        self.assertTrue(condition())

    def slow(self,result):
        def wait(*args):
            self.entered.set()
            self.release.wait(5)
            return result
        return wait

    def test_before_first_paint_and_during_discovery(self):
        self.discover.side_effect=self.slow(self.catalog)
        w=self.window()
        self.assertFalse(w.sendbtn.isEnabled())
        self.assertFalse(w.previewbtn.isEnabled())
        self.assertFalse(w.runbtn.isEnabled())
        self.pump(self.entered.is_set)
        self.assertIn('工具',w.sendbtn.text())
        pulse=[]
        studio.QTimer.singleShot(0,lambda:pulse.append(True))
        self.pump(lambda:pulse==[True])  # A blocked lookup must not block the Qt event loop.
        w.sendbtn.click()
        w.send()
        self.release.set()
        self.pump(lambda:not w.active)
        self.assertTrue(w.sendbtn.isEnabled())
        self.assertEqual(w.sendbtn.text(),'派发审查')
        self.prepare.assert_not_called()
        self.probe.assert_not_called()

    def test_project_cancel_and_retry_cannot_apply_late_result(self):
        stale=dict(self.state,branch='STALE')
        self.scan.side_effect=self.slow(stale)
        w=self.window()
        self.pump(self.entered.is_set)
        self.assertFalse(w.sendbtn.isEnabled())
        self.assertIn('项目',w.sendbtn.text())
        w.cancelbtn.click()
        self.assertFalse(w.active)
        self.assertIn('刷新',w.msg.text())
        self.scan.side_effect=None
        w.refresh()
        self.pump(lambda:not w.active)
        self.assertEqual(w.state,self.state)
        self.release.set()
        w.pool.shutdown(wait=True)
        self.app.processEvents()
        self.assertEqual(w.state,self.state)
        self.assertTrue(w.sendbtn.isEnabled())
        self.prepare.assert_not_called()

    def test_failed_discovery_and_no_tools_are_retryable(self):
        self.discover.side_effect=[RuntimeError('初始化失败'),{},self.catalog]
        w=self.window()
        self.pump(lambda:self.discover.call_count>0 and not w.active)
        self.assertIn('刷新',w.msg.text())
        self.assertFalse(w.sendbtn.isEnabled())
        w.refresh()
        self.pump(lambda:not w.active)
        self.assertIn('未检测到',w.msg.text())
        self.assertIsNotNone(w.state)
        self.assertFalse(w.sendbtn.isEnabled())
        w.refresh()
        self.pump(lambda:not w.active)
        self.assertTrue(w.sendbtn.isEnabled())
        self.assertEqual(len(w.rows),1)
        self.assertEqual(self.discover.call_count,3)
        self.probe.assert_not_called()

    def test_enabled_desktop_metadata_is_optional_even_when_unavailable(self):
        w=self.window()
        self.pump(lambda:w.state and not w.active)
        self.snapshot.side_effect=self.slow(Snapshot())
        title='WorkBuddy · 客户端'
        w.providers[title]=studio.Provider(title,'workbuddy_desktop','desktop://fixture',{})
        w.add(dict(provider=title,enabled=False))
        self.pump(self.entered.is_set)
        self.assertTrue(w.sendbtn.isEnabled())
        row=w.rows[-1]
        row.on.setChecked(True)
        self.assertTrue(w.sendbtn.isEnabled())
        w.show_count()
        self.assertTrue(w.sendbtn.isEnabled())
        self.release.set()
        self.pump(lambda:row.snapshot_job is None)
        self.snapshot.side_effect=ValueError('fixture')
        row.refresh_desktop()
        self.assertTrue(w.sendbtn.isEnabled())
        self.pump(lambda:not row.snapshot_timer.isActive() and row.snapshot_job is None)
        self.assertNotIn('读取中',row.model.currentText())
        self.prepare.assert_not_called()
        self.probe.assert_not_called()

    def test_retry_ignores_queued_old_signal_and_preserves_settings(self):
        self.discover.side_effect=self.slow({})
        w=self.window()
        self.pump(self.entered.is_set)
        token=w.stop
        w.cancel()
        self.assertFalse(w.save())
        self.assertFalse(studio.SETTINGS.exists())
        self.discover.side_effect=lambda:self.catalog
        w.refreshbtn.click()
        previous=Mock()
        w.bus.result.emit(token,previous,{},None)
        self.pump(lambda:not w.active)
        self.assertTrue(w.sendbtn.isEnabled())
        self.assertEqual(len(w.rows),1)
        previous.assert_not_called()
        self.release.set()

    def test_metadata_timeout_does_not_lock_or_later_replace_default(self):
        w=self.window()
        self.pump(lambda:w.state and not w.active)
        self.snapshot.side_effect=self.slow(Snapshot('stale','low','stale'))
        title='Qoder · 客户端'
        w.providers[title]=studio.Provider(title,'qoder_desktop','desktop://fixture',{})
        w.add(dict(provider=title))
        self.pump(self.entered.is_set)
        row=w.rows[-1]
        self.assertTrue(w.sendbtn.isEnabled())
        job=row.snapshot_job
        row.snapshot_deadline=0  # Expire the same bounded timer without a real two-second stall.
        self.pump(lambda:row.snapshot_job is None)
        self.assertTrue(w.sendbtn.isEnabled())
        self.release.set()
        self.pump(job.done)
        self.assertNotIn('stale',row.model.currentText())
        self.prepare.assert_not_called()
        self.probe.assert_not_called()

    def test_first_failed_preparation_does_not_require_reselection(self):
        w=self.window()
        self.pump(lambda:w.state and not w.active)
        self.prepare.side_effect=ValueError('synthetic preparation error')
        for i in (1,2):
            self.assertTrue(w.sendbtn.isEnabled())
            w.sendbtn.click()
            self.pump(lambda:not w.active)
            self.assertEqual(self.prepare.call_count,i)
            self.assertFalse(w.waiting.clock.isActive())
        self.probe.assert_not_called()

    def test_close_before_first_event_never_restarts_load(self):
        self.discover.side_effect=self.slow(self.catalog)
        w=self.window()
        w.close()
        self.release.set()
        w.pool.shutdown(wait=True)
        self.app.processEvents()
        self.assertFalse(w.active)
        self.scan.assert_not_called()


class Stale(Exception):
    pass


class DesktopStartup(unittest.TestCase):
    def setUp(self):
        fake={k:Mock() for k in ('win32api','win32gui','win32process','win32event',
                                  'win32clipboard','uiautomation')}
        fake['comtypes']=NS(COMError=Stale)
        spec=importlib.util.spec_from_file_location('startup_helper',Path(__file__).with_name('desktop_send.py'))
        self.d=d=importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules,fake),patch.object(sys,'path',sys.path[:]),patch.dict(os.environ,LOCALAPPDATA='test'):
            spec.loader.exec_module(d)
        self.now=0.
        self.advance=lambda:None
        def sleep(seconds):
            self.now+=seconds
            self.advance()
        d.time=NS(sleep=sleep,monotonic=lambda:self.now)
        d.windows=Mock(return_value=[42])
        d.win32gui.GetForegroundWindow.return_value=42
        d.win32gui.IsIconic.return_value=False
        d.check_foreground=Mock()
        d.clipboard=Mock(side_effect=AssertionError('cannot paste before verified readiness'))
        self.nodes=[]
        d.find=lambda w,**filters:[n for n in self.nodes
                                   if all(getattr(n,k,None)==v for k,v in filters.items())]
        self.nav=self.node(50019,'新建任务')
        self.nav.GetSelectionItemPattern.return_value.IsSelected=True
        self.edit=self.node(50004)
        self.edit.GetValuePattern.return_value=NS(Value='',IsReadOnly=False)
        self.send=self.node(50000,'发送')
        self.send.IsEnabled=False  # Normal for an empty editor.

    def node(self,kind,name=''):
        n=Mock(ControlType=kind,IsEnabled=True,IsOffscreen=False,HasKeyboardFocus=True,
               IsKeyboardFocusable=True,IsPassword=False,ClassName='',AriaRole='')
        n.Name=name
        n.GetRuntimeId.return_value=[1,len(self.nodes)+1]
        self.nodes.append(n)
        return n

    def qoder(self):
        self.nav.Name='新的任务 Ctrl+N'
        self.nav.ControlType=50005
        self.edit.ClassName='loop-rich-editor'
        self.send.Name='发送消息'
        self.node(50000,'切换新对话的执行者')

    def test_first_open_waits_for_overlay_and_stable_blank_input(self):
        overlay=self.node(50000,'开始使用')
        def advance():
            if self.now>1.6:overlay.IsOffscreen=True
        self.advance=advance
        w,hwnd=self.d.prepare_window('workbuddy_desktop')
        self.assertIs(self.d.new_editor(w,hwnd,False),self.edit)
        self.assertGreaterEqual(self.now,1.85)
        overlay.GetInvokePattern.assert_not_called()
        self.d.clipboard.assert_not_called()

    def test_qoder_waits_through_temporarily_readonly_editor(self):
        self.qoder()
        field=self.edit.GetValuePattern.return_value
        field.IsReadOnly=True
        self.advance=lambda:setattr(field,'IsReadOnly',self.now<1)
        self.assertIs(self.d.new_editor(None,42,True),self.edit)
        self.assertGreaterEqual(self.now,1.25)

    def test_visible_account_dialog_never_navigates_or_pastes(self):
        self.qoder()
        overlay=self.node(50032,'登录')
        overlay.AriaRole='dialog'
        with self.assertRaises(self.d.Stopped):
            self.d.issue('qoder_desktop','relay_test abc','relay_test')
        self.d.clipboard.assert_not_called()
        self.nav.GetInvokePattern.assert_not_called()
        self.edit.SetFocus.assert_not_called()

    def test_duplicate_send_target_is_not_a_valid_empty_composer(self):
        self.node(50000,'发送')
        with self.assertRaises(self.d.Stopped):
            self.d.new_editor(None,42,False)
        self.edit.SetFocus.assert_not_called()

    def test_draft_and_password_are_never_focused(self):
        self.edit.GetValuePattern.return_value.Value='existing draft'
        with self.assertRaises(self.d.Stopped):
            self.d.new_editor(None,42,False)
        self.edit.GetValuePattern.return_value.Value=''
        self.edit.IsPassword=True
        with self.assertRaises(self.d.Stopped):
            self.d.new_editor(None,42,False)
        self.edit.SetFocus.assert_not_called()

    def test_replaced_input_requires_new_stable_observations(self):
        self.edit.GetRuntimeId.side_effect=lambda:[1,1 if self.now<.2 else 2]
        self.assertIs(self.d.new_editor(None,42,False),self.edit)
        self.assertGreaterEqual(self.now,.5)

    def test_missing_first_render_value_and_send_control_wait_without_navigation(self):
        field=self.edit.GetValuePattern.return_value
        field.Value=None
        self.send.IsOffscreen=True
        def advance():
            if self.now>=.7:field.Value=''
            if self.now>=1.5:self.send.IsOffscreen=False
        self.advance=advance
        self.assertIs(self.d.new_editor(None,42,False),self.edit)
        self.assertGreaterEqual(self.now,2)
        self.nav.GetLegacyIAccessiblePattern.assert_not_called()

    def test_old_chat_navigates_once_even_if_action_result_is_uncertain(self):
        selection=self.nav.GetSelectionItemPattern.return_value
        selection.IsSelected=False
        action=self.nav.GetLegacyIAccessiblePattern.return_value.DoDefaultAction
        action.side_effect=Stale()
        self.advance=lambda:setattr(selection,'IsSelected',self.now>=1.5)
        self.assertIs(self.d.new_editor(None,42,False),self.edit)
        action.assert_called_once()

    def issue_fixture(self,api,after_paste):
        d=self.d
        text='relay_test offline only'
        d.clipboard=Mock(return_value=nullcontext(12))
        d.clip.GetClipboardSequenceNumber.return_value=12
        d.win32api.GetAsyncKeyState.return_value=0
        def paste(*args,**kwargs):
            self.edit.GetValuePattern.return_value.Value=text
            after_paste()
        d.u.SendKeys.side_effect=paste
        with patch.object(sys,'stdout',io.StringIO()):
            d.issue(api,text,'relay_test')

    def test_qoder_after_first_render_submits_once_only_after_send_enabled(self):
        self.qoder()
        self.node(50004,'sidebar search')  # Not a loop-rich-editor.
        self.advance=lambda:setattr(self.send,'IsEnabled',self.now>=3)
        self.issue_fixture('qoder_desktop',lambda:None)
        self.assertGreaterEqual(self.now,3)
        self.d.u.SendKeys.assert_called_once()
        self.send.GetInvokePattern.return_value.Invoke.assert_called_once()

    def test_modal_after_paste_blocks_submit_and_never_repastes(self):
        def popup():
            self.send.IsEnabled=True
            self.node(50000,'同意并继续')
        with self.assertRaises(self.d.Stopped):
            self.issue_fixture('workbuddy_desktop',popup)
        self.d.u.SendKeys.assert_called_once()
        self.send.GetInvokePattern.assert_not_called()

    def test_user_switch_during_startup_stops_without_refocusing(self):
        self.advance=lambda:setattr(self.d.win32gui.GetForegroundWindow,'return_value',77)
        with self.assertRaises(self.d.Stopped):
            self.d.prepare_window('workbuddy_desktop')
        self.d.u.ControlFromHandle.return_value.SetFocus.assert_not_called()


if __name__=='__main__':
    unittest.main()
