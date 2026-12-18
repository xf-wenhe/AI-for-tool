"""Session API contract and Windows-capable Qt entrypoint; loopback fixtures only."""
import dataclasses
import json
import os
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit
os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import providers
from api_profiles import FORMATS,SessionProvider,checked_model,endpoint,list_models
import reviews

FAKE='fake-relay-fixture-key-9d47'
MODEL='fixture-api-v2'

class HTTP(BaseHTTPRequestHandler):
    def log_message(self,*_):pass
    def reply(self,obj,code=200):
        body=json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        self.server.calls.append(('GET',self.path,dict(self.headers),None))
        path=urlsplit(self.path).path
        if path.startswith('/redirect/') or path.startswith('/redirect-post/'):
            self.send_response(307);self.send_header('Location',self.server.trap);self.end_headers();return
        if path.startswith('/unauthorized/'):return self.reply({'error':FAKE},401)
        if path.startswith('/echo/'):return self.reply({'data':[{'id':FAKE}]})
        if path.startswith('/oversize/'):return self.reply({'junk':'x'*2_100_000})
        if path.startswith('/gemini_native/'):
            rows=[dict(name='models/'+MODEL,supportedGenerationMethods=['generateContent'],
                       reasoningLevels=['high','unknown']),dict(name='models/embed-only',supportedGenerationMethods=['embedContent'])]
            return self.reply({'models':rows,'nextPageToken':'next-1'} if '?' not in self.path else
                              {'models':[dict(name='models/next-one',supportedGenerationMethods=['generateContent'])]})
        if path.startswith('/anthropic/'):
            rows=[dict(id=MODEL,capabilities={'effort':{'supported':True,'high':{'supported':True},
                        'max':{'supported':False}}})]
            return self.reply({'data':rows,'has_more':True,'last_id':'cursor'} if '?' not in self.path else
                              {'data':[{'id':'next-one'}],'has_more':False})
        return self.reply({'data':[dict(id=MODEL,supported_reasoning_levels=[{'effort':'high'}]),
                                  {'id':'no-declared-effort'}]})
    def do_POST(self):
        obj=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.calls.append(('POST',self.path,dict(self.headers),obj))
        if '/redirect-post/' in self.path:
            self.send_response(307);self.send_header('Location',self.server.trap);self.end_headers();return
        if '/echo/' in self.path:return self.reply({'model':FAKE})
        if '/incomplete/' in self.path:
            return self.reply({'status':'incomplete','output':[{'content':[{'type':'output_text','text':'{}'}]}]})
        text=json.dumps({'reviewed':[1],'findings':[]})
        if self.path.endswith('/responses'):
            return self.reply(dict(model='actual-reported',output=[{'content':[dict(type='output_text',text=text)]}]))
        if self.path.endswith('/chat/completions'):
            return self.reply(dict(model='actual-reported',choices=[{'message':{'content':text}}]))
        if self.path.endswith('/messages'):
            return self.reply(dict(model='actual-reported',content=[dict(type='text',text=text)]))
        if self.path.endswith(':generateContent'):
            return self.reply(dict(modelVersion='actual-reported',candidates=[{'content':{'parts':[
                {'thought':True,'text':'do not include'},{'text':text}]}}]))
        return self.reply({},404)

class Contracts(unittest.TestCase):
    def setUp(self):
        self.http=ThreadingHTTPServer(('127.0.0.1',0),HTTP)
        self.http.daemon_threads=True
        self.http.calls=[]
        self.base='http://127.0.0.1:'+str(self.http.server_port)
        self.http.trap=self.base+'/must-not-receive'
        th=threading.Thread(target=lambda:self.http.serve_forever(.03),daemon=True)
        th.start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
    def provider(self,api,root=None):
        return SessionProvider(api,self.base+'/'+(root or api)+'/v1',FAKE)
    def test_endpoint_and_memory_only(self):
        for url in ('file:///tmp/data','http://192.0.2.1','http://example.invalid','https://u:p@example.invalid',
                    'https://example.invalid?q=a','https://example.invalid#x','https://example.invalid/a/../b',
                    'https://example.invalid/%2f','https://example.invalid:90000','https://example.invalid\\x'):
            with self.subTest(url=url),self.assertRaises(ValueError):endpoint('openai_chat',url)
        for url in ('http://localhost:1991/base','http://[::1]:1991/v1','https://example.invalid/v1'):
            self.assertTrue(endpoint('openai_chat',url).startswith(url))
        p=self.provider('openai_chat')
        self.assertNotIn(FAKE,str((p,vars(p),dataclasses.asdict(p))))
        with self.assertRaises(ValueError):providers.Route(p,FAKE,'默认')
        with self.assertRaises(ValueError):SessionProvider('openai_chat',self.base,'abc\rkey')
        self.assertEqual(self.http.calls,[])
        p.forget()
        with self.assertRaisesRegex(ValueError,'清除'):p.key()
    def test_four_formats_list_and_review(self):
        for api in FORMATS:
            with self.subTest(api=api):
                p=self.provider(api)
                items,partial=list_models(p)
                self.assertFalse(partial)
                self.assertEqual(items[MODEL],('默认','high'))
                if api in ('gemini_native','anthropic'):self.assertIn('next-one',items)
                if api=='gemini_native':self.assertNotIn('embed-only',items)
                p.models.update(items)
                result=reviews.invoke(providers.Route(p,MODEL,'high'),'SYNTHETIC_ONLY')
                self.assertEqual(result,{'reviewed':[1],'findings':[],'reported_model':'actual-reported'})
                _,path,headers,obj=self.http.calls[-1]
                hdr={k.lower():v for k,v in headers.items()}
                self.assertNotIn(FAKE,path+str(obj))
                if api=='openai_responses':
                    self.assertTrue(path.endswith('/v1/responses'));self.assertFalse(obj['store'])
                    self.assertEqual(obj['input'],'SYNTHETIC_ONLY');self.assertEqual(obj['reasoning'],{'effort':'high'})
                if api=='openai_chat':
                    self.assertTrue(path.endswith('/v1/chat/completions'))
                    self.assertEqual(obj['reasoning_effort'],'high');self.assertIn('max_completion_tokens',obj)
                if api.startswith('openai'):self.assertEqual(hdr['authorization'],'Bearer '+FAKE)
                if api=='anthropic':
                    self.assertTrue(path.endswith('/v1/messages'));self.assertEqual(obj['output_config'],{'effort':'high'})
                    self.assertEqual(hdr['x-api-key'],FAKE);self.assertIn('anthropic-version',hdr)
                    self.assertNotIn('authorization',hdr)
                if api=='gemini_native':
                    self.assertTrue(path.endswith('/v1/models/'+MODEL+':generateContent'))
                    self.assertEqual(hdr['x-goog-api-key'],FAKE);self.assertNotIn('authorization',hdr)
                    self.assertEqual(obj['generationConfig']['thinkingConfig']['thinkingLevel'],'HIGH')
        gets=[c for c in self.http.calls if c[0]=='GET']
        self.assertEqual(len(gets),6)
        for _,path,h,body in gets:
            self.assertNotIn(FAKE,path);self.assertIsNone(body)
    def test_refusal_size_mask_and_no_redirect(self):
        for part,error in [('redirect','HTTP 307'),('unauthorized','HTTP 401'),('echo','认证信息'),('oversize','响应过大')]:
            with self.subTest(part=part):
                with self.assertRaisesRegex(RuntimeError,error) as e:list_models(self.provider('openai_chat',part))
                self.assertNotIn(FAKE,str(e.exception))
        with self.assertRaisesRegex(RuntimeError,'HTTP 307'):
            reviews.invoke(providers.Route(self.provider('openai_chat','redirect-post'),MODEL,'默认'),'local')
        self.assertFalse(any('/must-not-receive' in i[1] for i in self.http.calls))
    def test_default_does_not_invent_effort_or_remote_models(self):
        p=self.provider('openai_chat')
        self.assertEqual(p.levels('gpt-5.2'),('默认',))
        with self.assertRaises(ValueError):providers.Route(p,MODEL,'high')
        self.assertEqual(providers.Route(p,'user-model','默认').model,'user-model')
        p=SessionProvider('openai_responses',FORMATS['openai_responses'][1],FAKE)
        self.assertIn('high',p.levels('gpt-5.2'))
        self.assertEqual(p.levels('gpt-unknown'),('默认',))
        self.assertEqual(self.http.calls,[])
    def test_manual_incomplete_is_not_success(self):
        with self.assertRaisesRegex(RuntimeError,'未完整'):
            reviews.invoke(providers.Route(self.provider('openai_responses','incomplete'),MODEL,'默认'),'local')

    def test_cancel_before_request_and_no_automatic_retry(self):
        p=self.provider('openai_chat')
        stop=threading.Event();stop.set()
        with self.assertRaisesRegex(RuntimeError,'取消'):reviews.routed_call(providers.Route(p,MODEL,'默认'),'test',stop)
        with self.assertRaisesRegex(RuntimeError,'取消'):list_models(p,stop)
        self.assertEqual(self.http.calls,[])

    def test_dialog_drops_old_directory_and_key_when_target_changes(self):
        import studio,api_profiles_ui
        from PySide6.QtTest import QTest
        app=studio.QApplication.instance() or studio.QApplication([])
        d=api_profiles_ui.ApiDialog();self.addCleanup(d.close)
        done=threading.Event();release=threading.Event();self.addCleanup(release.set)
        def delayed(p,stop):
            release.wait(2);done.set()
            return {'old-account':('默认','high')},False
        with patch.object(api_profiles_ui,'list_models',side_effect=delayed):
            d.url.setText(self.base+'/first');d.key.setText(FAKE)
            d.model.setEditText('alpha')
            d.manual.setChecked(True);d.effort.setCurrentText('high')
            d.model.setEditText('beta')
            self.assertFalse(d.manual.isChecked())
            self.assertEqual(d.effort.currentText(),'默认')
            d.load();self.assertIsNotNone(d.pending)
            d.url.setText(self.base+'/next')
            self.assertEqual(d.key.text(),'')
            self.assertIsNone(d.pending)
            d.key.setText(FAKE+'-2');d.model.setEditText('new-selection')
            release.set();self.assertTrue(done.wait(2));QTest.qWait(100)
            self.assertEqual(d.model.currentText(),'new-selection')
            self.assertNotIn('old-account',d.models)
            self.assertEqual(d.effort.count(),1)
            self.assertEqual(self.http.calls,[])

    def test_real_qt_add_fetch_dispatch_and_report(self):
        import studio, api_profiles_ui
        from PySide6.QtWidgets import QDialogButtonBox
        from PySide6.QtCore import QTimer
        from PySide6.QtTest import QTest
        from test_review_results import FILE,plan
        class Fixture(studio.Window):
            def init_data(self):pass
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        home=Path(tmp.name).resolve()
        self.enterContext(patch.object(Path,'home',return_value=home))
        self.enterContext(patch.object(studio,'SETTINGS',home/'preferences.json'))
        self.enterContext(patch.object(reviews,'unchanged',return_value=True))
        self.enterContext(patch.object(studio,'inspect_routes',side_effect=AssertionError('unexpected preflight')))
        app=studio.QApplication.instance() or studio.QApplication([])
        w=Fixture(home);self.addCleanup(w.close)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen);w.resize(1210,830);w.show()
        job=plan(home);job['dirs']=[]
        job['batches'][0][0].update(patch='+ fixture',prior=[])
        job['payloads']=[reviews.RULE+json.dumps(dict(rules=[],patches=job['batches'][0]))]
        w.state=job['snap'];rows=[(FILE,'',None),('NEVER_SELECTED','',None)]
        w.review_scopes=[(rows,set()),([],set())];w.reset_plan();w.selections[w.scope_key()].add(FILE);w.fill_tree(rows)
        w.buttons()
        self.assertTrue(w.api_key_btn.isEnabled());self.assertFalse(w.sendbtn.isEnabled())
        self.assertIn('API Key',w.sendbtn.toolTip());self.assertIn('API Key',w.sendbtn.accessibleDescription())
        self.assertEqual(self.http.calls,[])
        def wait(fn):
            start=time.monotonic()
            while not fn() and time.monotonic()-start<7:
                app.processEvents();QTest.qWait(5)
            self.assertTrue(fn(),w.msg.text())
        for api in FORMATS:
            errors=[]
            def fill():
                d=app.activeModalWidget()
                try:
                    self.assertIsInstance(d,api_profiles_ui.ApiDialog)
                    d.protocol.setCurrentIndex(d.protocol.findData(api));d.url.setText(self.base+'/'+api+'/v1')
                    d.key.setText(FAKE);d.key.setFocus()
                    if api!='openai_chat':
                        QTest.mouseClick(d.fetch,studio.Qt.LeftButton)
                        wait(lambda:d.pending is None)
                        self.assertIn(MODEL,d.models,d.status.text())
                        d.model.setCurrentText(MODEL);d.effort.setCurrentText('high')
                    else:
                        d.model.setEditText('hand-entered-model');self.assertTrue(d.manual.isEnabled())
                        d.manual.setChecked(True);d.effort.setCurrentText('medium')
                    QTest.mouseClick(d.buttons.button(QDialogButtonBox.Ok),studio.Qt.LeftButton)
                    self.assertTrue(d.result(),d.status.text())
                except Exception as e:
                    errors.append(e)
                    if d:d.reject()
            QTimer.singleShot(0,fill);QTest.mouseClick(w.api_key_btn,studio.Qt.LeftButton)
            if errors:raise errors[0]
        self.assertEqual(len(w.rows),4)
        self.assertFalse([e for e in self.http.calls if e[0]=='POST'])
        self.assertTrue(w.save())
        self.assertFalse(studio.SETTINGS.exists())
        w.plan=job;w.buttons()
        self.assertTrue(w.sendbtn.isEnabled())
        QTest.mouseClick(w.sendbtn,studio.Qt.LeftButton);wait(lambda:not w.active)
        self.assertIsNotNone(w.latest,w.msg.text())
        raw=(w.latest/'result.json').read_text(encoding='utf8')
        result=json.loads(raw)
        self.assertTrue(result['complete'],result['failures'])
        self.assertEqual(len(result['route_results']),4)
        for route in result['route_results']:self.assertEqual(route['reported'],['actual-reported'])
        for f in w.latest.iterdir():
            if f.is_file():self.assertNotIn(FAKE.encode(),f.read_bytes())
        posts=[e for e in self.http.calls if e[0]=='POST']
        self.assertEqual(len(posts),4)
        for _,path,_,body in posts:
            if path.endswith('/chat/completions'):self.assertEqual(body['reasoning_effort'],'medium')
            payload=(body.get('input') or (body.get('messages') or [{}])[0].get('content') or
                     body['contents'][0]['parts'][0]['text'])
            packet=json.loads(payload.split(reviews.RULE,1)[1]);self.assertEqual([p['path'] for p in packet['patches']],[FILE])
            self.assertNotIn('NEVER_SELECTED',payload);self.assertNotIn(FAKE,payload)
        self.assertFalse(w.waiting.clock.isActive())
        profiles=list(w.providers.values());w.close()
        for p in profiles:
            with self.assertRaisesRegex(ValueError,'清除'):p.key()
