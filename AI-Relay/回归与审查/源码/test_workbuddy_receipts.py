"""WorkBuddy desktop receipts: synthetic IDs/content, no accounts, clients or clipboard."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import tempfile
import unittest
import threading
import time
from unittest.mock import patch

import client_review as client
import reviews
from test_desktop_roundtrip import BATCH, route
from test_review_results import A, B, C, DEFAULT, Provider, Route, plan


def row(req, reply=None, *, turn='current', session='desk', status='completed', stamp=None,
        kind='message', marker='', chunks=False):
    incoming=reply is not None
    data=dict(type=kind,role='assistant' if incoming else 'user',
              timestamp=stamp if stamp is not None else int(time.time()*1000),
              sessionId=session,providerData=dict(conversationRequestId=turn))
    if incoming:
        text=reply if isinstance(reply,str) else json.dumps(reply,ensure_ascii=False)
        data['status']=status
        parts=[text[:20],text[20:]] if chunks else [text]
        data['content']=[dict(type='output_text',text=s) for s in parts]
    else:
        data['content']=[dict(type='input_text',text=s) for s in ('header','intro',marker or req.prompt)]
    return json.dumps(data,ensure_ascii=False).encode()+b'\n'


def result(req, **overrides):
    data=dict(relay_id=req.tag,reviewed=[1],skipped=[],checks=[],impact='无法编译',
              findings=[dict(file=1,start_line=2,end_line=2,severity='critical',
                             category='correctness',content='行首多余字符')])
    data.update(overrides)
    return data


class WorkBuddyReceipts(unittest.TestCase):
    def setUp(self):
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.log=self.root/'desk'/'session.jsonl'
        self.log.parent.mkdir()
        self.enterContext(patch.object(client,'WB',self.root))
        self.req=client.Request(route('workbuddy_desktop'),'local',BATCH)
        self.req.arm()

    def append(self,*lines):
        with self.log.open('ab') as f:
            f.writelines(lines)
        self.req.workbuddy()

    def test_workbuddy_scalar_impact_split_record_and_reasoning(self):
        req=self.req
        sent=row(req)  # Timestamp the user turn before the reply, even across a millisecond boundary.
        output=row(req,result(req),chunks=True)
        self.append(sent,row(req,result(req,impact=['not final']),kind='reasoning'),
                    row(req,result(req),status='streaming'),row(req,dict(relay_id=req.tag,status='pending',result=None)),
                    row(req,json.dumps(result(req))[:-1]),
                    output[:-20])
        self.assertFalse(req.done.is_set())
        self.append(output[-20:])
        self.assertTrue(req.done.is_set())
        self.assertEqual(req.response['impact'],['无法编译'])
        self.assertEqual(req.response['findings'],result(req)['findings'])

    def test_no_weakening_other_clients_or_shared_validation(self):
        req=client.Request(route('qoder_desktop'),'local',BATCH)
        payload=result(req)
        self.assertFalse(req.submit(json.dumps(payload)))
        with self.assertRaises(ValueError):
            reviews.validate(payload,BATCH)
        self.assertTrue(self.req.submit(json.dumps(result(self.req))))
        self.assertEqual(self.req.response['impact'],['无法编译'])

    def test_session_turn_order_and_tag(self):
        req=self.req
        valid=result(req,impact=[])
        stamp=int(time.time()*1000)
        self.append(row(req,stamp=stamp),row(req,valid,stamp=stamp-1),
                    row(req,valid,turn='other'),row(req,valid,session='other'),
                    row(req,dict(valid,relay_id=req.tag+'1')),row(req,dict(nested=valid)),row(req,[valid]))
        self.assertFalse(req.done.is_set())
        self.append(row(req,valid))
        self.assertEqual(req.response['reviewed'],[1])

    def test_stale_or_metadata_only_user_does_not_arm(self):
        req=self.req
        self.append(row(req,stamp=int((req.since-1)*1000)),row(req,result(req,impact=[])),
                    row(req,marker='other prompt',turn=req.tag),
                    row(req,result(req,impact=[]),turn=req.tag))
        self.assertFalse(req.done.is_set())

    def test_completed_invalid_coverage_is_terminal_without_exposing_content(self):
        for shape in (dict(reviewed=[True]),dict(reviewed=[2]),dict(checks='hidden_data'),
                      dict(impact={'malformed':'hidden_data'}),dict(findings=[None])):
            with self.subTest(shape=shape):
                req=self.req=client.Request(route('workbuddy_desktop'),'local',BATCH)
                req.arm()
                self.append(row(req),row(req,result(req,**shape)))
                self.assertTrue(req.done.is_set())
                with self.assertRaisesRegex(RuntimeError,'WorkBuddy 已回复'):
                    req.wait(threading.Event())
                self.assertIsNone(req.response)
                self.assertNotIn('hidden_data',req.error)
                self.assertFalse(req.submit(json.dumps(result(req,impact=[]))))

    def test_explicit_final_without_review_fields_fails_not_ack(self):
        req=self.req
        self.append(row(req),row(req,dict(relay_id=req.tag,status='completed',unknown='sensitive')))
        self.assertTrue(req.done.is_set())
        self.assertIn('缺少覆盖',req.error)
        self.assertNotIn('sensitive',req.error)

    def test_bad_final_marks_route_failed_without_resending(self):
        stop=threading.Event()
        job=plan(self.root)
        def deliver(req,_stop):
            self.log.write_bytes(row(req)+row(req,result(req,impact={'unexpected':'hidden_data'})))
        send=self.enterContext(patch.object(client,'auto_send',side_effect=deliver))
        self.enterContext(patch.object(reviews,'unchanged',return_value=True))
        self.enterContext(patch.object(reviews,'save',side_effect=lambda folder,data,out:data))
        reviewer=client.reviewer_for(job,self.fail,automatic=True)
        timer=threading.Timer(4,stop.set)
        timer.start()
        try:
            _,report=reviews.dispatch(job,[B],lambda _:None,stop,reviewer)
        finally:
            timer.cancel()
        self.assertFalse(report['complete'])
        self.assertEqual(report['coverage'][B.label],[])
        self.assertEqual(report['route_results'][0]['state'],'失败')
        self.assertIn('impact 应为文字或列表',report['failures'][0])
        self.assertNotIn('hidden_data',str(report))
        send.assert_called_once()

    def test_qt_four_routes_merge_as_soon_as_receipt_arrives(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        app=studio.QApplication.instance() or studio.QApplication([])
        panel=studio.ReviewWait()
        self.addCleanup(panel.close)
        stop=threading.Event()
        panel.begin(1,4)
        job=plan(self.root)
        routes=(A,C,Route(Provider('D','openai_chat','https://example.invalid',{}),'delta',DEFAULT),B)
        entered,release=threading.Event(),threading.Event()
        def deliver(req,_stop):
            self.log.write_bytes(row(req)+row(req,result(req,impact=[]),turn='other'))
            req.workbuddy()
            self.assertFalse(req.done.is_set())
            entered.set()
            if not release.wait(6):
                raise RuntimeError('fixture did not release')
            with self.log.open('ab') as f:
                f.write(row(req,result(req)))
        self.enterContext(patch.object(client,'invoke',return_value=dict(reviewed=[1],findings=[])))
        send=self.enterContext(patch.object(client,'auto_send',side_effect=deliver))
        self.enterContext(patch.object(reviews,'unchanged',return_value=True))
        self.enterContext(patch.object(reviews,'save',side_effect=lambda folder,data,out:data))
        reviewer=client.reviewer_for(job,self.fail,automatic=True)
        bus=studio.Events()
        bus.review.connect(lambda token,kind,args:panel.progress(*args))
        def pump(done):
            limit=time.monotonic()+5
            while not done() and time.monotonic()<limit:
                app.processEvents()
                time.sleep(.01)
            app.processEvents()
            self.assertTrue(done())
        with ThreadPoolExecutor(max_workers=1) as pool:
            future=pool.submit(reviews.dispatch,job,routes,lambda _:None,stop,reviewer,
                               progress=lambda *args:bus.review.emit(stop,'progress',args))
            try:
                pump(lambda:entered.is_set() and panel.bar.value()==3)
                self.assertIn('WorkBuddy',panel.line.toolTip())
                release.set()
                pump(lambda:future.done() and panel.bar.value()==4)
                _,report=future.result()
                self.assertTrue(report['complete'],report['failures'])
                self.assertEqual(report['route_results'][-1]['state'],'已返回')
                self.assertEqual(report['issues'][0]['sources'][B.label]['severity'],'critical')
                send.assert_called_once()
            finally:
                release.set()
                stop.set()
                panel.clock.stop()
