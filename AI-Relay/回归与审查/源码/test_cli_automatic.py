"""Headless review transport: real child process with a synthetic executable, zero provider use."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import client_review
import review_cli
from providers import DEFAULT, Provider, Route
import reviews
import review_policy as policy


TAG='relay_08d7b6fce8a2aa01d4e9c31a'
BODY='本批审查编号 '+TAG+'。\n仅供本地测试\n+差异内容'
FILE='case.dart'

def plan(root):
    item=dict(file=1,path=FILE,status='modified',patch='+差异内容',prior=[])
    return dict(root=root, snap=dict(branch='fixture',head='b'*40),
        target=reviews.TARGETS[0], folder=root/'report', dirs=[],
        preview=dict(reviewable_files=[item],excluded_files=[]), old=[],skip={},batches=[[item]],
        payloads=[reviews.RULE+json.dumps(dict(rules=[],patches=[item]),ensure_ascii=False)])
CHILD='''
import json, os, re, sys, time
from pathlib import Path
mode, api, *args = sys.argv[1:]
assert Path.cwd() != Path(__file__).parent and not any(Path.cwd().iterdir())
assert args[args.index('--model')+1] == 'explicit-v1'
assert args[args.index('--tools')+1] == ''
assert args[args.index('--permission-mode')+1] == ('dont_ask' if api=='qoder' else 'dontAsk')
assert '--strict-mcp-config' in args and '--no-session-persistence' in args
assert args[args.index('--setting-sources')+1] == 'user'
assert args[args.index('--input-format')+1] == 'text'
assert json.loads(args[args.index('--mcp-config')+1]) == {'mcpServers':{}}
if api=='qoder':
    assert args[args.index('--max-model-request-retries')+1] == '0'
assert json.loads(args[args.index('--settings')+1])['disableAllHooks'] is True
assert args[args.index('--reasoning-effort' if api=='qoder' else '--effort')+1] == 'high'
text=sys.stdin.buffer.read().decode('utf8')
assert chr(24046)+chr(24322) in text and not any(chr(24046)+chr(24322) in x for x in args)
tag=re.search(r'relay_[0-9a-f]+',text)[0]
answer=dict(reviewed=[1],findings=[],relay_id=tag,impact='observed' if api=='workbuddy' else [])
if mode=='auth':
    print('Authentication required. token=hidden-test-token',file=sys.stderr)
    sys.exit(1)
if mode=='stale':
    answer['relay_id']='relay_stale'
if mode=='missing':
    del answer['relay_id']
if mode=='denied':
    print(json.dumps(dict(type='result',is_error=True,error={'code':'permission_denied','message':'hidden-test-token'})))
    sys.exit(1)
if mode=='limited':
    print(json.dumps(dict(type='result',is_error=True,error={'code':'rate_limit_exceeded','message':'hidden-test-token'})))
    sys.exit(1)
if mode=='sleep':
    time.sleep(30)
reply=dict(type='result',subtype='success',is_error=False,result=json.dumps(answer),modelUsage={'actual-v1':{}})
if api=='qoder':
    print(json.dumps([dict(type='assistant',model='must-not-attribute',result=answer),reply]))
else:
    print('fake startup line')
    print(json.dumps(reply))
'''


def route(api):
    return Route(Provider(api,api,'cli://fixture',{'explicit-v1':(DEFAULT,'high')}),'explicit-v1','high')


class AutomaticCLI(unittest.TestCase):
    def setUp(self):
        d=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.base=d
        self.enterContext(patch.object(Path,'home',return_value=d))
        self.child=d/'fixture.py'
        self.child.write_text(CHILD,encoding='utf8')
        self.manual=Mock(side_effect=AssertionError('manual UI must not be used by CLI'))
        self.notify=Mock()
        self.routes=tuple(map(route, ('workbuddy','qoder')))
        review_plan=plan(d)
        self.payloads={r.provider.api:policy.message(review_plan,r.provider.api,0) for r in self.routes}
        self.job=policy.take_job(review_plan,self.routes)
        self.review=client_review.reviewer_for(self.job,self.manual,True,self.notify)

    def run_cli(self,api,mode,cancel=None):
        with patch.object(review_cli,'command',return_value=[sys.executable,'-I','-B',str(self.child),mode,api]) as cmd:
            try:
                return self.review(route(api),self.payloads[api],cancel)
            finally:
                cmd.assert_called_once_with(api)
                self.manual.assert_not_called()

    def test_both_cli_transport_processes_and_model(self):
        for api in ('workbuddy','qoder'):
            with self.subTest(api=api):
                obj=self.run_cli(api,'success')
                self.assertEqual(obj['reviewed'],[1])
                self.assertEqual(obj['reported_model'],'actual-v1')
                self.assertEqual(obj['impact'],['observed'] if api=='workbuddy' else [])
                self.assertNotIn('relay_id',obj)
                self.assertEqual(self.payloads[api],policy.message(self.job,api,0))
                self.assertIn('relay_',self.payloads[api])

    def test_bad_receipts_auth_permission_rate_limits_and_stale_are_failures(self):
        for api in ('workbuddy','qoder'):
            for mode,reason in (('auth','未登录'),('denied','权限'),('limited','限流'),('stale','编号不符'),('missing','缺少本批编号')):
                with self.subTest(api=api,mode=mode):
                    with self.assertRaisesRegex((ValueError,RuntimeError),reason) as err:
                        self.run_cli(api,mode)
                    self.assertNotIn('hidden-test-token',str(err.exception))

    def test_running_cli_cancel_stops_child_no_retry(self):
        stop=threading.Event()
        timer=threading.Timer(.35,stop.set)
        timer.start()
        started=time.monotonic()
        try:
            with self.assertRaisesRegex(RuntimeError,'已取消'):
                self.run_cli('qoder','sleep',stop)
        finally:
            timer.cancel()
        self.assertLess(time.monotonic()-started,7)

    def test_nonterminal_or_malformed_exit_is_not_result(self):
        preview={'type':'assistant','result':{'reviewed':[1],'findings':[]}}
        tmp={'type':'result','result':{'reviewed':[1],'findings':[]},'subtype':'success'}
        error={'type':'result','subtype':'error_max_turns','result':{'reviewed':[1],'findings':[]}}
        for records in ([preview], [tmp,error], [tmp,{'type':'error','error':'permission_denied'}]):
            with self.assertRaises(RuntimeError):
                review_cli.decode('qoder',0,json.dumps(records),'')
        # A genuine finding may contain auth-looking prose; it is not a transport error.
        tmp['result']['findings']=[{'content':'Reproduction: authentication required'}]
        self.assertIn('authentication required',review_cli.decode('qoder',0,json.dumps(tmp),'')[0])

    def test_optional_model_must_not_be_fabricated_from_multiple_reported_ids(self):
        obj={'type':'result','result':{'reviewed':[1],'findings':[]},'modelUsage':{'x':{},'y':{}}}
        self.assertEqual(review_cli.decode('workbuddy',0,json.dumps(obj),'')[1],'')

    def test_desk_manual_decline_and_cancel_are_distinct(self):
        desktop=Route(Provider('WorkBuddy desktop','workbuddy_desktop','desktop://fixture',{}),'client',DEFAULT)
        notified=Mock()
        review=client_review.reviewer_for({'payloads':[BODY],'batches':[[{'file':1,'path':FILE}]]},
                                          lambda req:req.skip(),False,notified)
        with self.assertRaisesRegex(RuntimeError,'手动交接'):
            review(desktop,BODY,threading.Event())
        self.assertTrue(any('等待手动交接' in c.args[0] for c in notified.call_args_list))
        stopped=threading.Event()
        stopped.set()
        with self.assertRaisesRegex(RuntimeError,'^已取消$'):
            review(desktop,BODY,stopped)

    def test_edited_or_earlier_preview_is_not_sent(self):
        later=policy.take_job(plan(self.base),self.routes)
        with patch.object(review_cli,'command') as command:
            api='workbuddy'
            text=self.payloads[api]
            with self.assertRaises(ValueError):
                self.review(route(api),text+' changed',None)
            replay=client_review.reviewer_for(later,self.manual,True)
            with self.assertRaises(ValueError):
                replay(route(api),text,None)
            command.assert_not_called()

    def test_qt_dispatch_uses_both_explicit_review_transports(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        from PySide6.QtTest import QTest
        class Fixture(studio.Window):
            def init_data(self):
                pass
        bars=[]
        app=studio.QApplication.instance() or studio.QApplication([])
        self.enterContext(patch.object(studio,'SETTINGS',self.base/'settings.json'))
        self.enterContext(patch.object(studio.Reviewer,'refresh_desktop'))
        self.enterContext(patch.object(studio,'AUTO_SEND',True))
        self.enterContext(patch.object(reviews,'unchanged',return_value=True))
        self.enterContext(patch.object(studio.QMessageBox,'warning'))
        self.enterContext(patch.object(studio,'inspect_routes',side_effect=AssertionError('no preflight')))
        self.enterContext(patch.object(studio.Window,'request',side_effect=AssertionError('no manual handoff')))
        self.enterContext(patch.object(client_review,'auto_send',side_effect=AssertionError('no GUI automation')))
        def cmd(api):
            return [sys.executable,'-I','-B',str(self.child),'success',api]
        cli=self.enterContext(patch.object(review_cli,'command',side_effect=cmd))
        w=Fixture(self.base)
        self.addCleanup(w.close)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.resize(1210,830)
        w.show()
        w.automatic.setChecked(True)
        w.providers={r.provider.name:r.provider for r in self.routes}
        for r in self.routes:
            w.add(dict(provider=r.provider.name,model=r.model,effort=r.effort))
        job=plan(self.base)
        w.state=job['snap']
        rows=[(FILE,'',None)]
        w.review_scopes=[(rows,set()),([],set())]
        w.reset_plan()
        w.selections[w.scope_key()].add(FILE)
        w.fill_tree(rows)
        w.plan=job
        preview={r.provider.api:policy.message(job,r.provider.api,0) for r in self.routes}
        self.assertNotEqual(*preview.values())
        w.waiting.bar.valueChanged.connect(bars.append)
        app.processEvents()
        QTest.mouseClick(w.sendbtn,studio.Qt.LeftButton)
        deadline=time.monotonic()+9
        while w.active and time.monotonic()<deadline:
            app.processEvents()
            time.sleep(.02)
        app.processEvents()
        self.assertIsNotNone(w.latest,w.msg.text())
        self.assertIn(2,bars)
        results=json.loads((w.latest/'result.json').read_text(encoding='utf8'))
        self.assertTrue(results['complete'],results['failures'])
        self.assertEqual([line['reported'] for line in results['route_results']],[['actual-v1'],['actual-v1']])
        self.assertCountEqual([c.args for c in cli.call_args_list],[('workbuddy',),('qoder',)])
        self.assertFalse(w.waiting.clock.isActive())
