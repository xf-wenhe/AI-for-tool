"""Final acceptance: real Git, OCR and Qt; artificial providers and no clipboard."""
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import jobs
import reviews
from test_review_scope import init, commit, write


class WindowEndToEnd(unittest.TestCase):
    def test_root_submodule_review_wait_merge_and_resubmit(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        from PySide6.QtCore import QUrl
        from PySide6.QtWidgets import QDialog, QPlainTextEdit
        from PySide6.QtTest import QTest
        from providers import Provider, DEFAULT
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name).resolve()
        root, leaf = base/'主 仓', 'deps/demo'
        sub = root/leaf
        for folder, source in ((root,'a.py'),(sub,'b.py')):
            init(folder)
            (folder/'src').mkdir()
            write(folder,'src/'+source,'answer = 1')
        write(root,'.gitmodules','[submodule "demo"]\n\tpath = deps/demo\n\turl = ../fixture')
        settings = base/'settings.json'
        for skill, folder in (('code-review',root/'.agents'), ('open-code-review-delegate',base/'.workbuddy')):
            marker = folder/'skills'/skill/'SKILL.md'
            marker.parent.mkdir(parents=True)
            marker.write_text('NEVER_SEND_RAW_SKILL_FILE',encoding='utf8')
        commit(sub,'source baseline')
        commit(root,'root baseline')
        write(root,'src/a.py','answer = 17')
        write(sub,'src/b.py','answer = 33')
        write(root,'private.py','NEVER_SEND_UNSELECTED_FILE = 99')
        sources = {'A':Provider('A','codex','https://example.invalid',{'alpha':(DEFAULT,)}),
                   'B':Provider('B','workbuddy_desktop','desktop://fixture',{}),
                   'C':Provider('C','openai_chat','https://example.invalid',{'gamma':(DEFAULT,)})}
        settings.write_text(json.dumps([dict(provider=k,model=m,effort=DEFAULT)
                                       for k,m in zip(sources,('alpha','client','gamma'))]))
        for target in ('HOME',):
            self.enterContext(patch.object(jobs,target,base/'reports'))
        self.enterContext(patch.object(Path,'home',return_value=base))
        self.enterContext(patch.object(studio,'SETTINGS',settings))
        self.enterContext(patch.object(studio,'discover_providers',return_value=sources))
        self.enterContext(patch.object(studio.Reviewer,'refresh_desktop'))
        self.enterContext(patch.object(studio,'AUTO_SEND',True))
        probe = self.enterContext(patch.object(studio,'inspect_routes'))
        quota = self.enterContext(patch('routing_ui.quota'))
        external = self.enterContext(patch.object(reviews,'routed_call'))
        warning = self.enterContext(patch.object(studio.QMessageBox,'warning'))
        app = studio.QApplication.instance() or studio.QApplication([])
        app.setStyle('Fusion')
        app.setStyleSheet(studio.STYLE)
        w = studio.Window(root)
        self.addCleanup(w.close)
        w.automatic.setChecked(True)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.show()

        def pump(done, timeout=60):
            limit = time.monotonic()+timeout
            while not done() and time.monotonic()<limit:
                app.processEvents()
                time.sleep(.015)
            app.processEvents()
            self.assertTrue(done(),w.msg.text())
            warning.assert_not_called()

        pump(lambda: bool(w.state) and not w.active)
        tree, model = w.tree,w.tree.model()
        self.assertEqual(w.review_dirs,{leaf})
        def row(path):
            return next(model.index(i,0) for i in range(model.rowCount())
                        if model.index(i,0).data(studio.Qt.UserRole)==path)
        def open_row(path):
            index = row(path)
            tree.scrollTo(index)
            app.processEvents()
            pos = tree.visualRect(index).center()
            QTest.mouseClick(tree.viewport(),studio.Qt.LeftButton,pos=pos)
            QTest.mouseDClick(tree.viewport(),studio.Qt.LeftButton,pos=pos)
            pump(lambda:not w.active)
        def check(path):
            self.assertTrue(model.setData(row(path),studio.Qt.Checked,studio.Qt.CheckStateRole))
        def close_diff(marker):
            d = w.findChild(QDialog,'local_diff')
            self.assertTrue(d and d.isVisible())
            raw = d.findChild(QPlainTextEdit).toPlainText()
            self.assertIn(marker,raw)
            self.assertNotIn('NEVER_SEND_UNSELECTED_FILE',raw)
            d.close()
            app.processEvents()

        root_file, child_file = 'src/a.py',leaf+'/src/b.py'
        check(root_file)
        check(leaf)          # Chooses b.py through the folder.
        open_row(leaf)
        check(child_file)    # Re-selecting the leaf must not append a duplicate.
        open_row(child_file)
        close_diff('+answer = 33')
        tree.up()
        self.assertEqual(row(leaf).data(studio.Qt.CheckStateRole),studio.Qt.Checked)
        self.assertEqual(w.selections[w.scope_key()],{root_file,child_file})
        w.view(1)
        pump(lambda:w.plan is not None and not w.active)
        self.assertIn('工程：code-review',w.payload.toPlainText())
        batches = w.plan['batches']
        self.assertEqual(len(batches),1)
        self.assertCountEqual([x['path'] for x in batches[0]],[root_file,child_file])
        child_index = next(i for i,x in enumerate(batches[0]) if x['path']==child_file)
        w.preview_diff(QUrl(f'review-diff:{child_index}'))
        close_diff('+answer = 33')

        both = []
        for slow in ('A','B'):
            w.view(1)
            w.raw.setChecked(True)
            preview={}
            for i,name in enumerate(sources):
                w.reviewLine.setCurrentIndex(i)
                preview[name]=w.payload.toPlainText()
            self.assertIn('open-code-review-delegate',preview['B'])
            self.assertTrue(preview['B'].startswith('本批审查编号 relay_'))
            sent, tags = {}, {}
            lock = threading.Lock()
            release = threading.Event()
            self.addCleanup(release.set)
            def response(name,text,tag=''):
                with lock:
                    if name in sent:raise AssertionError('double send')
                    sent[name],tags[name]=text,tag
                if name == slow:
                    if not release.wait(15):raise RuntimeError('fixture synchronization')
                if name == 'C':raise TimeoutError('synthetic timeout')
                data=json.loads(text.split(reviews.RULE,1)[1])
                number=next(x['file'] for x in data['patches'] if x['path']==child_file)
                shared='；根因：refreshData 使用未切换的旧项目键；触发条件：refreshData() 回调晚于下一次请求；影响：旧响应覆盖当前项目导致进度丢失'
                details=({'A':'旧数据覆盖界面','B':'进度状态被早先请求重置'}[name])+shared
                finds=[dict(file=number,start_line=1,end_line=1,severity='medium' if name=='A' else 'high',
                            category='bug',content=details)]
                if name=='A':
                    finds.append(dict(finds[0],severity='low',content='关闭窗口后未释放计时器'))
                result=dict(reviewed=[x['file'] for x in data['patches']],findings=finds)
                if tag:result['relay_id']=tag
                else:result['reported_model']='alpha-actual'
                return result
            def manual_cli(route,text,_cancel):
                return response(route.provider.name,text)
            def fake_desktop(req,_cancel):
                self.assertEqual(req.api,'workbuddy_desktop')
                result=response('B',req.prompt,req.tag)
                self.assertTrue(req.submit(json.dumps(result,ensure_ascii=False)))

            with patch('client_review.invoke',side_effect=manual_cli) as cli, \
                    patch('client_review.auto_send',side_effect=fake_desktop) as desktop:
                old = w.latest
                w.sendbtn.click()
                w.send()  # A second trigger while busy cannot resend.
                try:
                    pump(lambda: w.waiting.bar.value()==2,timeout=10)
                    self.assertIs(w.stack.currentWidget(),w.waiting)
                    self.assertEqual(w.latest,old)
                finally:
                    release.set()
                pump(lambda:not w.active and w.latest!=old)
                self.assertEqual((cli.call_count,desktop.call_count),(2,1))

            self.assertEqual(sent,preview)
            for message in sent.values():
                self.assertNotIn('NEVER_SEND_',message)
                obj=json.loads(message.split(reviews.RULE,1)[1])
                self.assertCountEqual([x['path'] for x in obj['patches']],[root_file,child_file])
            report=json.loads((w.latest/'result.json').read_text(encoding='utf8'))
            self.assertEqual([r['state'] for r in report['route_results']],['已返回','已返回','超时'])
            self.assertEqual(report['route_results'][0]['reported'],['alpha-actual'])
            self.assertEqual(report['route_results'][1]['reported'],[])
            self.assertFalse(report['complete'])
            self.assertEqual([len(x['sources']) for x in report['issues']],[2,1])
            self.assertEqual(report['issues'][0]['severity'],'high')
            self.assertIn('超时',w.report.alert.text())
            both.append((report['issues'],tags['B']))
        self.assertEqual(both[0][0],both[1][0])
        self.assertNotEqual(both[0][1],both[1][1])
        w.view(0)
        w.mark_files(False)
        w.send()
        self.assertFalse(w.active)
        probe.assert_not_called()
        quota.assert_not_called()
        external.assert_not_called()


if __name__=='__main__':
    unittest.main()
