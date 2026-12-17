"""Windows offscreen fixture; actual Qt click/keyboard and synthetic-only Git."""
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import jobs
import studio
import reviews
from PySide6.QtTest import QTest
from client_models import Snapshot
from review_scope import Changes


class Availability(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app=studio.QApplication.instance() or studio.QApplication([])
        cls.app.setStyle('Fusion')
        cls.app.setStyleSheet(studio.STYLE)

    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base=Path(tmp.name).resolve()
        self.root=self.base/'审查 工作区'
        self.home=self.base/'账户'
        self.root.mkdir()
        self.home.mkdir()
        self.enterContext(patch.object(Path,'home',return_value=self.home))
        self.enterContext(patch.object(studio,'SETTINGS',self.home/'reviewers.json'))
        self.enterContext(patch.object(jobs,'HOME',self.home/'reports'))
        self.enterContext(patch.dict(os.environ,GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL=os.devnull,
                                     GIT_TERMINAL_PROMPT='0'))
        self.warn=self.enterContext(patch.object(studio.QMessageBox,'warning'))
        self.probe=self.enterContext(patch.object(studio,'inspect_routes'))
        self.external=self.enterContext(patch('client_review.invoke',side_effect=self.reply))
        self.manual=self.enterContext(patch.object(studio.Window,'handoff',lambda w:self.handoff(w)))
        self.automatic=self.enterContext(patch('client_review.auto_send',side_effect=self.auto_reply))
        self.snapshot=self.enterContext(patch('client_models.read_snapshot',
                                               return_value=Snapshot('hint','high','fixture')))
        self.enterContext(patch.object(studio,'AUTO_SEND',True))
        self.enterContext(patch.object(Changes,'preview',self.ocr_preview))
        self.enterContext(patch.object(Changes,'rules',self.ocr_rules))
        self.prepare=self.enterContext(patch.object(studio,'prepare',wraps=reviews.prepare))
        self.git('init','-q')
        self.git('config','core.hooksPath',str(self.root/'disabled-hooks'))
        self.write('safe.py','released = 1\n')
        self.git('add','safe.py')
        self.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
                 '-c','commit.gpgsign=false','commit','-qm','test-only')
        self.write('safe.py','released = 2\n')
        self.write('private.py','NEVER_SEND_PRIVATE = 1\n')
        self.q=studio.Provider('Qoder · 客户端','qoder_desktop','desktop://fixture',{'client':(studio.DEFAULT,)})
        self.c=studio.Provider(studio.CODEX,'codex','https://example.invalid',{'fixture':(studio.DEFAULT,)})
        self.catalog={self.q.name:self.q,self.c.name:self.c}
        self.enterContext(patch.object(studio,'discover_providers',side_effect=lambda:self.catalog))
        self.received=[]
        self.release=threading.Event()
        self.entered=threading.Event()

    def git(self,*args):
        return jobs.git(self.root,*args)

    def write(self,name,text):
        (self.root/name).write_text(text,encoding='utf8')

    @staticmethod
    def ocr_preview(scope,selected,cancel):
        # No OCR executable or review tool: return the allowed synthetic rows.
        return dict(reviewable_files=[dict(path=p,status='M') for p in sorted(selected)],
                    excluded_files=[dict(path=p,reason='未勾选，未审查') for p in scope.files if p not in selected])

    @staticmethod
    def ocr_rules(scope,paths,cancel):
        return [dict(files=paths,source='system',rule='Fixture lint only')]

    def response(self,text,tag=None):
        obj=json.loads(text.split(reviews.RULE,1)[1])
        self.received.append((tag,obj))
        result=dict(reviewed=[p['file'] for p in obj['patches']],findings=[])
        if tag:result['relay_id']=tag
        return result

    def reply(self,route,text,cancel):
        return self.response(text)

    def auto_reply(self,req,stop):
        self.assertTrue(req.submit(json.dumps(self.response(req.prompt,req.tag))))

    def handoff(self,w):
        req=w.requests.pop(0)
        self.auto_reply(req,w.stop)

    def window(self,p=None):
        p=p or self.q
        studio.SETTINGS.write_text(json.dumps([dict(provider=p.name,model='fixture' if p==self.c else 'client',
                                                   effort=studio.DEFAULT)]),encoding='utf8')
        w=self.w=studio.Window(self.root)
        self.addCleanup(w.close)
        self.addCleanup(self.release.set)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.resize(1210,830)
        w.show()
        self.assertFalse(w.sendbtn.isEnabled())
        self.pump(lambda:bool(w.state) and not w.active)
        self.select('safe.py')
        return w

    def pump(self,done,timeout=10):
        end=time.monotonic()+timeout
        while not done() and time.monotonic()<end:
            self.app.processEvents()
            time.sleep(.01)
        self.app.processEvents()
        self.assertTrue(done(),self.w.msg.text())

    def click(self,button=None):
        QTest.mouseClick(button or self.w.sendbtn,studio.Qt.LeftButton)

    def select(self,path):
        tree=self.w.tree
        model=tree.model()
        for row in range(model.rowCount()):
            i=model.index(row,0)
            if i.data(studio.Qt.UserRole)==path:
                tree.scrollTo(i)
                tree.setCurrentIndex(i)
                tree.setFocus()
                QTest.keyClick(tree,studio.Qt.Key_Space)
                return
        self.fail('missing '+path)

    def check_selected(self):
        self.assertEqual(self.w.selections[self.w.scope_key()],{'safe.py'})

    def assert_sent(self,n):
        self.assertEqual(len(self.received),n)
        for _,obj in self.received:
            self.assertEqual([p['path'] for p in obj['patches']],['safe.py'])
            self.assertNotIn('NEVER_SEND_PRIVATE',json.dumps(obj))
        self.probe.assert_not_called()

    def slow_snapshot(self,*args):
        self.entered.set()
        self.release.wait(15)
        return Snapshot('late','low','fixture')

    def test_pending_history_does_not_swallow_valid_manual_click(self):
        self.snapshot.side_effect=self.slow_snapshot
        w=self.window()
        self.check_selected()
        w.automatic.setChecked(False)
        self.pump(self.entered.is_set)
        self.assertIsNotNone(w.rows[0].snapshot_job)
        self.assertIsNone(w.plan)
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        self.assertFalse(self.release.is_set())
        self.automatic.assert_not_called()
        self.external.assert_not_called()

    def test_late_history_and_repeat_click_during_automatic_prepare_are_safe(self):
        self.snapshot.side_effect=self.slow_snapshot
        started=threading.Event()
        allow=threading.Event()
        self.addCleanup(allow.set)
        def slow(*args,**kw):
            started.set()
            self.assertTrue(allow.wait(15))
            return reviews.prepare(*args,**kw)
        self.prepare.side_effect=slow
        w=self.window()
        self.check_selected()
        w.automatic.setChecked(True)
        self.pump(self.entered.is_set)
        self.click()
        self.pump(started.is_set,3)
        self.assertFalse(w.sendbtn.isEnabled())
        self.click()
        self.release.set()
        self.pump(lambda:w.rows[0].snapshot_job is None)
        allow.set()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        self.automatic.assert_called_once()
        self.external.assert_not_called()
        self.assertEqual(self.prepare.call_count,1)

    def test_stale_preview_does_not_poison_next_click(self):
        w=self.window(self.c)
        self.check_selected()
        self.click(w.previewbtn)
        self.pump(lambda:not w.active)
        self.assertTrue(w.plan)
        self.write('safe.py','released = 3\n')
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(0)
        self.assertIn('代码已变化',w.msg.text())
        self.assertTrue(w.sendbtn.isEnabled())
        w.sendbtn.setFocus()
        QTest.keyClick(w.sendbtn,studio.Qt.Key_Space)
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        self.assertIn('+released = 3',self.received[0][1]['patches'][0]['patch'])

    def test_cancel_error_retry_and_no_send_when_scope_changed(self):
        w=self.window(self.c)
        self.check_selected()
        def slow(*args,**kw):
            self.entered.set()
            self.release.wait(15)
            return reviews.prepare(*args,**kw)
        self.prepare.side_effect=slow
        self.click()
        self.pump(self.entered.is_set)
        self.click(w.cancelbtn)
        self.release.set()
        self.pump(lambda:not w.active)
        self.assert_sent(0)
        self.assertIn('取消',w.msg.text())
        self.prepare.side_effect=RuntimeError('fixture preview failed')
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(0)
        self.assertIn('fixture preview failed',w.msg.text())
        self.prepare.side_effect=lambda *a,**kw:reviews.prepare(*a,**kw)
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        w.scope.setCurrentIndex(1)
        self.assertTrue(w.sendbtn.isEnabled())  # Recent commit has the same single file.
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(2)
        self.assertNotIn('+released = 2',self.received[-1][1]['patches'][0]['patch'])

    def test_in_memory_dispatch_does_not_require_writable_settings(self):
        w=self.window(self.c)
        self.check_selected()
        locked=self.home/'read-only-config'
        locked.write_text('not a directory',encoding='utf8')
        with patch.object(studio,'SETTINGS',locked/'preferences.json'):
            self.click()
            self.pump(lambda:not w.active)
            self.assert_sent(1)
            self.assertFalse((locked/'preferences.json').exists())
            self.assertEqual(locked.read_text(encoding='utf8'),'not a directory')

    def test_programmatic_scope_change_while_active_does_not_send_old_approval(self):
        w=self.window(self.c)
        self.check_selected()
        def slow(*args,**kw):
            self.entered.set()
            self.release.wait(10)
            return reviews.prepare(*args,**kw)
        self.prepare.side_effect=slow
        self.click()
        self.pump(self.entered.is_set)
        self.assertFalse(w.scope.isEnabled())
        w.scope.setCurrentIndex(1)  # Force the race a user cannot trigger through a locked combo.
        self.release.set()
        self.pump(lambda:not w.active)
        self.assert_sent(0)
        self.assertIn('变化',w.msg.text())
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        self.assertNotIn('+released = 2',self.received[0][1]['patches'][0]['patch'])

    def test_project_change_requires_a_fresh_selection_and_approval(self):
        w=self.window(self.c)
        self.check_selected()
        self.click(w.previewbtn)
        self.pump(lambda:not w.active)
        old=self.root
        new=self.base/'第二个 工作区'
        new.mkdir()
        self.root=new
        self.git('init','-q')
        self.git('config','core.hooksPath',str(new/'disabled-hooks'))
        self.write('safe.py','fresh = 1\n')
        self.git('add','safe.py')
        self.git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
                 '-c','commit.gpgsign=false','commit','-qm','independent-fixture')
        self.write('safe.py','fresh = 8\n')
        self.write('private.py','NEVER_SEND_PRIVATE = 8\n')
        with patch.object(studio.QFileDialog,'getExistingDirectory',return_value=str(new)):
            self.click(w.project)
        self.assertFalse(w.sendbtn.isEnabled())
        self.pump(lambda:not w.active)
        self.assertEqual(w.root,new)
        self.assertIsNone(w.plan)
        self.assertFalse(w.sendbtn.isEnabled())
        self.click()
        self.assert_sent(0)
        self.select('safe.py')
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
        self.assertIn('+fresh = 8',self.received[0][1]['patches'][0]['patch'])
        self.assertNotIn(str(old),json.dumps(self.received[0][1]))

    def test_cannot_press_invalid_no_selection_no_route_with_recovery(self):
        w=self.window(self.c)
        self.check_selected()
        self.select('safe.py')
        self.assertFalse(w.sendbtn.isEnabled())
        self.assertIn('勾选',w.sendbtn.toolTip())
        self.click()
        self.prepare.assert_not_called()
        self.select('safe.py')
        w.rows[0].on.setChecked(False)
        self.assertFalse(w.sendbtn.isEnabled())
        self.assertIn('启用',w.sendbtn.toolTip())
        self.click()
        self.prepare.assert_not_called()
        w.rows[0].on.setChecked(True)
        self.assertTrue(w.sendbtn.isEnabled())
        self.click()
        self.pump(lambda:not w.active)
        self.assert_sent(1)
