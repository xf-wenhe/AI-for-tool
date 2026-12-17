"""Direct dispatch: Qt offscreen, fake files/routes/transports, never open a user's profile."""
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import studio
import reviews
from PySide6.QtTest import QTest
from test_review_results import A, C, FILE, mixed, plan


class Fixture(studio.Window):
    def init_data(self):
        pass


class Dispatch(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home=Path(tmp.name)
        self.enterContext(patch.object(Path,'home',return_value=home))
        self.enterContext(patch.object(studio,'SETTINGS',home/'settings.json'))
        self.still=self.enterContext(patch.object(reviews,'unchanged',return_value=True))
        self.send=self.enterContext(patch('client_review.invoke',side_effect=mixed))
        self.probe=self.enterContext(patch.object(studio,'inspect_routes'))
        self.ask=self.enterContext(patch.object(studio,'prompt',return_value=False))
        self.warn=self.enterContext(patch.object(studio.QMessageBox,'warning'))
        self.job=plan(home)
        self.job['dirs']=[]
        self.job['batches'][0][0].update(patch='+ offline',prior=[])
        self.job['payloads']=[reviews.RULE+json.dumps(dict(rules=[],patches=self.job['batches'][0]))]
        self.prepare=self.enterContext(patch.object(studio,'prepare',return_value=self.job))
        self.app=studio.QApplication.instance() or studio.QApplication([])
        self.app.setStyle('Fusion')
        self.app.setStyleSheet(studio.STYLE)
        w=self.w=Fixture(home)
        self.addCleanup(w.close)
        self.release=threading.Event()
        self.addCleanup(self.release.set)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.resize(1210,830)
        w.show()
        self.app.processEvents()
        another=studio.Route(studio.Provider('团队 B','openai_chat','https://example.invalid',{}),
                             'beta',studio.DEFAULT)
        self.routes=(A,another,C)
        w.providers={r.provider.name:r.provider for r in self.routes}
        for r in self.routes:
            w.add(dict(provider=r.provider.name,model=r.model,effort=r.effort))
        w.state=self.job['snap']
        self.items=[(FILE,'',None),('private.txt','',None)]
        w.review_scopes=[(self.items,set()),([],set())]
        w.reset_plan()
        w.selections[w.scope_key()].add(FILE)
        w.fill_tree(self.items)
        self.app.processEvents()

    def pump(self,done,timeout=7):
        end=time.monotonic()+timeout
        while not done() and time.monotonic()<end:
            self.app.processEvents()
            time.sleep(.01)
        self.app.processEvents()
        self.assertTrue(done(),self.w.msg.text())

    def complete(self):
        self.pump(lambda:not self.w.active)
        self.assertFalse(self.w.waiting.clock.isActive())
        self.assertFalse(self.w.cancelbtn.isVisible())
        self.probe.assert_not_called()
        self.ask.assert_not_called()

    def click(self):
        QTest.mouseClick(self.w.sendbtn,studio.Qt.LeftButton)

    def block_last(self,r,*args):
        if r==C:
            self.release.wait(15)
        return mixed(r,*args)

    def test_one_click_fresh_plan_and_three_terminals(self):
        w=self.w
        self.send.side_effect=self.block_last
        self.send.assert_not_called()
        self.click()
        self.assertTrue(w.active)
        self.assertTrue(w.waiting.clock.isActive())
        self.assertIs(w.stack.currentWidget(),w.waiting)
        self.assertFalse(w.review.isEnabled())
        self.assertFalse(w.tree.panel.isEnabled())
        self.assertFalse(w.sendbtn.isEnabled())
        self.click()
        w.send()
        self.pump(lambda:w.waiting.bar.value()==2 and self.send.call_count==3)
        self.assertIn('团队 C',w.waiting.line.text())
        self.assertNotIn('团队 A',w.waiting.line.text())
        self.assertIsNone(w.latest)
        self.assertFalse(list(w.root.rglob('result.json')))
        self.pump(lambda:w.waiting.time.text()!='00:00')
        self.release.set()
        self.complete()
        self.warn.assert_not_called()
        self.prepare.assert_called_once()
        self.assertEqual(self.prepare.call_args.kwargs['selected'],{FILE})
        self.assertEqual(self.send.call_count,3)
        self.assertCountEqual([x.args[0] for x in self.send.call_args_list],self.routes)
        for call in self.send.call_args_list:
            body=call.args[1]
            patches=json.loads(body.split(reviews.RULE,1)[1])['patches']
            self.assertEqual([p['path'] for p in patches],[FILE])
            self.assertNotIn('private.txt',body)
        data=json.loads((w.latest/'result.json').read_text(encoding='utf8'))
        self.assertEqual([r['state'] for r in data['route_results']],['已返回','已返回','超时'])
        self.assertEqual(sorted(len(i['sources']) for i in data['issues']),[1,2])
        self.assertNotIn('dummy_marker',w.lastreport)
        self.assertIs(w.stack.currentWidget(),w.report)
        self.assertEqual(w.report.table.rows.rowCount(),2)
        self.assertIn('团队 C',w.report.alert.text())

    def test_cancel_blocking_transport_keeps_finished_and_ignores_late_reply(self):
        w=self.w
        self.send.side_effect=self.block_last
        self.click()
        self.pump(lambda:w.waiting.bar.value()==2 and self.send.call_count==3)
        token=w.stop
        w.cancelbtn.click()
        self.pump(lambda:not w.active,timeout=3)
        self.complete()
        self.assertFalse(self.release.is_set())
        self.assertIs(w.stack.currentWidget(),w.report)
        data=json.loads((w.latest/'result.json').read_text(encoding='utf8'))
        self.assertTrue(data['cancelled'])
        self.assertFalse(data['complete'])
        self.assertEqual([r['state'] for r in data['route_results']],['已返回','已返回','已取消'])
        self.assertEqual(len(data['issues']),2)
        self.release.set()
        report=w.latest
        self.send.side_effect=mixed
        self.click()
        w.bus.review.emit(token,'notice','OLD')
        self.assertNotEqual(w.msg.text(),'OLD')
        self.complete()
        self.assertNotEqual(w.latest,report)
        self.assertEqual(self.send.call_count,6)

    def test_cancel_before_preparation_returns(self):
        entered=threading.Event()
        def blocked(*args,**kw):
            entered.set()
            self.release.wait(8)
            return self.job
        self.prepare.side_effect=blocked
        self.click()
        self.pump(entered.is_set)
        self.w.cancelbtn.click()
        self.release.set()
        self.complete()
        self.send.assert_not_called()
        self.assertIsNone(self.w.latest)
        self.assertIn('取消',self.w.msg.text())

    def test_programmatic_route_change_while_preparing_aborts(self):
        self.click()
        self.w.rows[-1].on.setChecked(False)
        self.complete()
        self.assertIn('线路已变化',self.w.msg.text())
        self.send.assert_not_called()

    def test_programmatic_scope_change_while_preparing_aborts(self):
        self.click()
        self.w.selections[self.w.scope_key()].add('private.txt')
        self.complete()
        self.assertIn('范围已变化',self.w.msg.text())
        self.send.assert_not_called()

    def test_preview_and_route_switch_are_local_then_send_exactly_once(self):
        w=self.w
        w.views[1].click()
        self.complete()
        w.raw.setChecked(True)
        texts=[]
        for i in range(len(self.routes)):
            w.reviewLine.setCurrentIndex(i)
            self.assertTrue(w.raw.isChecked())
            texts.append(w.payload.toPlainText())
        self.send.assert_not_called()
        self.click()
        self.complete()
        self.prepare.assert_called_once()
        self.assertEqual({c.args[0].label:c.args[1] for c in self.send.call_args_list},
                         {r.label:text for r,text in zip(self.routes,texts)})
        w.view(0)
        w.mark_files(False)
        self.assertFalse(w.raw.isChecked())
        self.assertFalse(w.sendbtn.isEnabled())

    def test_duplicate_route_blocked_before_preparing(self):
        self.w.add(self.w.rows[0].config())
        self.click()
        self.complete()
        self.assertIn('重复配置',self.w.msg.text())
        self.prepare.assert_not_called()
        self.send.assert_not_called()

    def test_stale_snapshot_and_failed_preparation_redacted(self):
        self.still.return_value=False
        self.click()
        self.complete()
        self.assertIn('代码已变化',self.w.msg.text())
        self.send.assert_not_called()
        self.w.plan=None
        self.prepare.side_effect=RuntimeError('读取失败 Authorization: Bearer uncensored_marker')
        self.click()
        self.complete()
        self.send.assert_not_called()
        self.assertIn('读取失败',self.w.msg.text())
        self.assertNotIn('uncensored_marker',str(self.warn.call_args))
        self.assertNotIn('uncensored_marker',self.w.msg.text())

    def test_manual_handoff_can_cancel_without_touching_clipboard(self):
        from PySide6.QtWidgets import QPushButton
        w=self.w
        with patch.object(studio.Reviewer,'refresh_desktop'), patch('client_review.auto_send') as auto:
            for row in w.rows:row.on.setChecked(False)
            tool=studio.Provider('手动模拟','qoder_desktop','desktop://qoder',{})
            w.providers[tool.name]=tool
            w.add(dict(provider=tool.name))
            w.automatic.setChecked(False)
            clicks=[]
            def cancel_dialog():
                d=studio.QApplication.activeModalWidget()
                if d is not None:
                    for button in d.findChildren(QPushButton):
                        if button.text()=='取消整次审查':
                            clicks.append(True)
                            button.click()
                            return
                    d.reject()
                elif w.active:studio.QTimer.singleShot(30,cancel_dialog)
            self.click()
            studio.QTimer.singleShot(30,cancel_dialog)
            self.complete()
            self.assertEqual(clicks,[True])
            auto.assert_not_called()
            self.send.assert_not_called()
            self.assertIn('已取消',w.lastreport)
            self.assertNotIn('超时',w.lastreport)
            self.assertNotIn('已跳过客户端',w.lastreport)

    def test_manual_quota_stays_opt_in(self):
        self.probe.return_value=(self.routes,[('本地模拟','')]*3)
        self.w.check(False)
        self.pump(lambda:not self.w.active)
        self.probe.assert_called_once()
        self.assertIs(self.probe.call_args.args[1],False)
        self.send.assert_not_called()
        self.prepare.assert_not_called()
        self.ask.assert_not_called()


if __name__=='__main__':
    unittest.main()
