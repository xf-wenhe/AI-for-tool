"""Synthetic only: reports, mixed routes and the real Qt results tab, no network or accounts."""
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import reviews
from providers import Provider, Route, DEFAULT
from client_review import decode_reply

FILE = 'includes/子项目/clock.dart'
TITLE = '异步响应覆盖新状态，导致下一次操作丢失'
OTHER = '关闭窗口后未释放定时器'
A = Route(Provider('团队 A','openai_chat','https://example.invalid',{}),'alpha',DEFAULT)
B = Route(Provider('WorkBuddy · 客户端','workbuddy_desktop','desktop://workbuddy',{}),'client',DEFAULT)
C = Route(Provider('团队 C','codex','https://example.invalid',{}),'gamma',DEFAULT)


def plan(folder):
    change = dict(file=1,path=FILE,status='modified')
    return dict(snap=dict(branch='main',head='a'*40),folder=folder,root=folder,target=reviews.TARGETS[0],
                preview=dict(reviewable_files=[change],excluded_files=[]), old=[],skip={},
                batches=[[change]],payloads=['local-only'])


def finding(text, severity='high', file=1):
    return dict(content=text, file=file, start_line=17, category='bug', severity=severity)


def mixed(route, *args):
    if route==C:
        raise TimeoutError('等待客户端超时；token=dummy_marker_for_test')
    if route==A:
        return dict(reviewed=[1], findings=[finding(TITLE+'。证据：迟到的回调覆盖了第二次结果', 'medium'),
                                           finding(OTHER, 'low')], reported_model='alpha-2')
    return dict(reviewed=[1], findings=[finding(TITLE+'。修复建议：核对请求编号后再更新界面')], extra='not saved')


class Results(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.job=plan(Path(tmp.name))
        self.enterContext(patch.object(reviews,'unchanged',return_value=True))

    def run_routes(self, func, routes=(A,B,C), stop=None):
        result=reviews.dispatch(self.job,routes,notify=lambda _:None,cancel=stop,reviewer=func)
        return result, json.loads((result[1]/'result.json').read_text(encoding='utf8'))

    def test_strict_desktop_batch_ids(self):
        batch=self.job['batches'][0]
        def accept(**reply):
            return decode_reply(json.dumps(dict(relay_id='tag',**reply)),'tag',batch)
        for invalid in (True,1.,'1',0,-1,2,None):
            self.assertIsNone(accept(reviewed=[invalid],findings=[]))
            self.assertIsNone(accept(reviewed=[1],findings=[finding('bad',file=invalid)]))
            self.assertIsNone(accept(reviewed=[],findings=[],skipped=[dict(file=invalid,reason='bad')]))
        self.assertIsNone(accept(reviewed=[1,1],findings=[]))
        self.assertIsNone(accept(reviewed=[1],findings=[],skipped=[dict(file=1,reason='bad')]))
        self.assertIsNone(accept(reviewed=[],findings=[],skipped=[dict(file=1,reason='bad')]*2))
        self.assertIsNone(accept(reviewed=[],findings=[]))
        self.assertIsNone(accept(reviewed=[1],findings=[None]))
        self.assertTrue(accept(reviewed=[1], findings=[finding(TITLE),finding(OTHER)]))

    def test_only_batch_checks_and_masked_evidence(self):
        secret='test-credential-sample'
        old=dict(id='93d537fe2f',content=TITLE,start_line=17)
        self.job['batches'][0][0]['prior']=[old]
        def reply(*_):
            return dict(reviewed=[1], findings=[finding('Authorization: Bearer '+secret)],
                        checks=[dict(id=old['id'], status='open', evidence='cookie: ab=1; id='+secret)],
                        impact=['密钥 sk-'+secret])
        result,data=self.run_routes(reply,[A])
        self.assertTrue(data['complete'])
        self.assertNotIn(secret,result[0]+str(data))
        self.job['batches'][0][0]['prior']=[]
        _,data=self.run_routes(reply,[A])
        self.assertFalse(data['complete'])
        self.assertFalse(data['successes'])

    def test_same_explicit_condition_and_impact_not_similar_subject(self):
        cause='；触发条件：refreshView() 回调晚于下一次请求；影响：旧结果覆盖当前项目导致进度丢失；根因：refreshView 写回未比较当前请求编号'
        def reply(route,*_):
            if route == A:
                rows=[finding('旧回复覆盖界面'+cause),finding('旧回复覆盖界面'+cause.replace('refreshView','openFile'))]
            else:
                rows=[finding('项目进度丢失'+cause+'。证据：第 17 行未核对任务编号')]
            return dict(reviewed=[1], findings=rows)
        _,data=self.run_routes(reply,[A,B])
        self.assertEqual([len(i['sources']) for i in data['issues']], [2,1])
        with patch.object(reviews,'unchanged',side_effect=[True,False]):
            _,data=self.run_routes(reply,[A,B])
        self.assertTrue(data['stale'])
        self.assertFalse(data['complete'])

    def test_same_trigger_and_impact_do_not_merge_clear_distinct_causes(self):
        facts = '；触发条件：refreshView() 响应任务切换；影响：旧结果覆盖当前项目导致进度丢失'
        def reply(route,*_):
            cause = '回写缺少请求编号检查' if route==A else '复用了已切换项目的数据键'
            return dict(reviewed=[1],findings=[finding('响应污染当前项目；根因：'+cause+facts)])
        _,data = self.run_routes(reply,[A,B])
        self.assertEqual(sorted(len(x['sources']) for x in data['issues']),[1,1])

    def test_previous_observation_continues_if_model_prefix_changes(self):
        def reply(model,*_):
            return dict(reviewed=[1],findings=[finding(model+' '+TITLE)])
        _,data=self.run_routes(reply,['A'])
        self.job['old']=data['issues']
        _,data=self.run_routes(reply,['B'])
        self.assertEqual(len(data['issues']),1)
        self.assertEqual(data['issues'][0]['state'],'仍存在')

    def test_all_settled_reversed_timing_and_timeout(self):
        both=[]
        for slow in (A,B):
            early, release = threading.Event(), threading.Event()
            def reply(r,*_):
                if r==slow:
                    if not release.wait(4):
                        raise TimeoutError('fixture stalled')
                if r==C:
                    early.set()
                return mixed(r)
            results=[]
            worker=threading.Thread(target=lambda: results.append(self.run_routes(reply)))
            with patch.object(reviews, 'save', wraps=reviews.save) as save:
                worker.start()
                try:
                    self.assertTrue(early.wait(3))
                    self.assertFalse(results)
                    save.assert_not_called()
                finally:
                    release.set()
                    worker.join(6)
            self.assertFalse(worker.is_alive())
            result, data=results[0]
            both.append(data['issues'])
            self.assertFalse(data['complete'])
            self.assertEqual(len(data['issues']),2)
            main,other=data['issues']
            self.assertEqual(main['severity'],'high')
            self.assertEqual(list(main['sources']),[A.label,B.label])
            self.assertEqual(main['sources'][A.label]['reported_model'],'alpha-2')
            self.assertEqual(main['sources'][B.label]['reported_model'],'')
            self.assertEqual(list(other['sources']),[A.label])
            self.assertEqual(data['route_results'][2]['state'],'超时')
            self.assertEqual(data['coverage'][C.label],[])
            self.assertIn('覆盖不完整',result[0])
            self.assertNotIn('dummy_marker',result[0]+str(data))
            self.assertNotIn('not saved',str(data))
        self.assertEqual(*both)

    def test_no_false_pass_on_fail_skip_or_cancel(self):
        for obj in (dict(reviewed=[True],findings=[]),dict(reviewed=[],findings=[]),{},
                    dict(reviewed=[],findings=[],skipped=[dict(file=1,reason='无权限')])):
            _,data=self.run_routes(lambda *_:obj,[A])
            self.assertFalse(data['complete'])
            self.assertFalse(data['coverage'][A.label])
        self.assertEqual(data['route_results'][0]['missing'][FILE],'无权限')
        stop=threading.Event()
        stop.set()
        _,data=self.run_routes(lambda *_:self.fail('must not call'),[A],stop)
        self.assertFalse(data['complete'])
        self.assertTrue(data['cancelled'])
        self.assertEqual(data['route_results'][0]['state'],'已取消')
        self.job['selected_excluded']=[dict(path='secret',reason='敏感')]
        _,data=self.run_routes(mixed,[A])
        self.assertFalse(data['complete'])

    def test_separate_line_and_same_route_duplicates(self):
        one=finding(TITLE)
        two=dict(one,start_line=18)
        _,data=self.run_routes(lambda *_: dict(reviewed=[1],findings=[one,two,dict(one,severity='critical')]),[A])
        self.assertTrue(data['complete'])
        self.assertEqual([i['start_line'] for i in data['issues']],[17,18])
        self.assertEqual(data['issues'][0]['sources'][A.label]['severity'],'critical')
        self.assertEqual(len(data['successes'][0][1]['findings']),3)

    def test_partial_multi_batch_does_not_drop_completed_findings(self):
        self.job['batches'].append([dict(file=2,path='two',status='modified')])
        self.job['preview']['reviewable_files'].append(self.job['batches'][1][0])
        self.job['payloads'].append('second')
        def reply(r,body,_):
            if body=='second':
                raise RuntimeError('CLI 退出 1，无法登录')
            return mixed(r)
        _,data=self.run_routes(reply,[A])
        self.assertEqual(len(data['issues']),2)
        self.assertFalse(data['complete'])
        route=data['route_results'][0]
        self.assertEqual(route['state'],'部分失败')
        self.assertEqual(route['errors'][0]['batch'],2)
        self.assertEqual(route['missing'],{'two':'失败'})

    def test_studio_dashboard_and_legacy_history(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        from PySide6.QtGui import QFontDatabase
        from PySide6.QtCore import QTimer, Qt
        from PySide6.QtWidgets import QDialog, QPlainTextEdit
        from PySide6.QtTest import QTest
        app=studio.QApplication.instance() or studio.QApplication([])
        if os.name=='nt':
            QFontDatabase.addApplicationFont(r'C:\Windows\Fonts\msyh.ttc')
        app.setStyle('Fusion')
        app.setStyleSheet(studio.STYLE)
        class Fixture(studio.Window):
            def init_data(self):pass
        w=Fixture(self.job['root'])
        self.addCleanup(w.close)
        w.setAttribute(Qt.WA_DontShowOnScreen)
        w.show()
        app.processEvents()
        result,_=self.run_routes(mixed)
        w.finished(result)
        app.processEvents()
        board=w.report
        self.assertEqual(w.stack.currentIndex(),2)
        self.assertEqual(board.table.rows.rowCount(),2)
        self.assertIn('团队 C',board.alert.text())
        self.assertIn('超时',board.alert.text())
        self.assertIn('回报 alpha-2',board.table.rows.rows[0][0][3])
        self.assertIn('WorkBuddy',board.table.rows.rows[0][0][3])
        self.assertIn('型号未回报',board.table.rows.rows[0][0][3])
        shots=os.environ.get('AI_RELAY_REPORT_QA')
        for width,height in ((910,640),(1426,920)):
            w.resize(width,height)
            app.processEvents()
            self.assertEqual(w.width(),width)
            self.assertEqual(board.table.horizontalScrollBar().maximum(),0)
            self.assertGreater(board.table.columnWidth(1),150)
            if shots:
                self.assertTrue(board.grab().save(str(Path(shots)/f'report-{width}.png')))
        details=[]
        def read_dialog():
            d=app.activeModalWidget()
            if isinstance(d,QDialog):
                details.append(d.findChild(QPlainTextEdit).toPlainText())
                d.accept()
        QTimer.singleShot(60,read_dialog)
        QTest.keyClick(board.table,Qt.Key_Return)
        self.assertIn('迟到的回调',details[0])
        self.assertIn('修复建议',details[0])
        board.tabs[1].click()
        self.assertEqual(board.table.rows.rowCount(),3)
        self.assertEqual(board.table.rows.rows[-1][0][0],'超时')
        if shots:
            self.assertTrue(board.grab().save(str(Path(shots)/'routes.png')))
        board.tabs[3].click()
        self.assertEqual(board.raw.toPlainText(),result[0])
        board.show_report(None,'旧版文本')
        self.assertEqual(board.plain.toPlainText(),'旧版文本')
        w.open_report(result[1]/'report.txt')
        self.assertEqual(board.currentIndex(),1)
        self.assertEqual(board.table.rows.rowCount(),2)
        ok,_=self.run_routes(lambda *_:dict(reviewed=[1],findings=[]),[A])
        w.finished(ok)
        self.assertEqual(board.body.currentWidget(),board.empty)
        self.assertFalse(board.alert.isVisible())
        self.assertEqual(board.state.text(),'覆盖完整')


if __name__=='__main__':
    unittest.main()
