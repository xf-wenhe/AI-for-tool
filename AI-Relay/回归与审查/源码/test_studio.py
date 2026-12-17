"""Offline tests for the desktop client path. Only synthetic reviews are used."""
import json
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import patch
from studio import QApplication, Window, Qt, STYLE, providers, Route, DEFAULT, PROJECT, QTimer
from client_review import Request
import client_review
from routing_ui import inspect_routes
import threading


class DesktopTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)
        self.enterContext(patch('providers.DB',self.root/'missing.db'))
        self.enterContext(patch('providers.CACHE',self.root/'empty.json'))
        self.enterContext(patch.object(client_review,'WB',self.root/'projects'))
        self.enterContext(patch.object(client_review,'QDB',self.root/'main.sqlite'))
        self.sources=providers()

    def req(self,name):
        return Request(Route(self.sources[name+' · 客户端'],'client',DEFAULT),'example',[dict(file=1,path='a.py')])

    def answer(self,req):
        return json.dumps(dict(relay_id=req.tag,reviewed=[1],findings=[]))

    def test_wb(self):
        req=self.req('WorkBuddy')
        req.arm()
        f=self.root/'demo'/'example.jsonl'
        f.parent.mkdir()
        def write(role,text):
            with f.open('a',encoding='utf8') as file:
                file.write(json.dumps(dict(role=role,timestamp=int(time.time()*1000),status='completed',
                          content=[dict(type='output_text' if role=='assistant' else 'input_text',text=text)]))+'\n')
        with patch.object(client_review,'WB',self.root):
            write('assistant',self.answer(req))
            req.workbuddy()
            self.assertFalse(req.done.is_set())
            write('user',req.prompt)
            write('assistant','result pending')
            req.workbuddy()
            self.assertFalse(req.done.is_set())
            write('assistant',self.answer(req))
            req.workbuddy()
            self.assertEqual(req.response['reviewed'],[1])

    def test_qoder(self):
        req=self.req('Qoder')
        req.arm()
        dbpath=self.root/'mock.sqlite'
        db=sqlite3.connect(dbpath)
        db.execute('create table chat_sessions(session_id,deleted_at)')
        db.execute('insert into chat_sessions values (1,null)')
        db.execute('create table chat_session_messages(session_id,turn_id,role,payload_json,status,created_at)')
        def put(turn,role,text):
            db.execute('insert into chat_session_messages values (?,?,?,?,?,?)',
                       (1,turn,role,json.dumps(dict(parts=[dict(type='text',text=text)])),'completed',int(time.time()*1000)))
            db.commit()
        with patch.object(client_review,'QDB',dbpath):
            put(1,'user',req.prompt)
            put(2,'assistant',self.answer(req))
            req.qoder()
            self.assertFalse(req.done.is_set())
            put(1,'assistant',self.answer(req))
            req.qoder()
            self.assertEqual(req.response['reviewed'],[1])
        db.close()

    def test_tag(self):
        a=self.req('Qoder')
        b=self.req('Qoder')
        self.assertFalse(a.submit(self.answer(b)))
        self.assertFalse(a.submit('{"relay_id":"'+a.tag+'","reviewed":[999],"findings":[]}'))
        self.assertTrue(a.submit(self.answer(a)))

    def test_auto_dispatch(self):
        route=Route(self.sources['WorkBuddy · 客户端'],'client',DEFAULT)
        plan={'payloads':['synthetic'],'batches':[[dict(file=1,path='a.py')]]}
        manual=[]
        review=client_review.reviewer_for(plan,manual.append,True)
        def send(req,stop):
            self.assertTrue(req.pending.is_set())
            req.submit(self.answer(req))
        with patch('client_review.auto_send',side_effect=send) as auto:
            self.assertEqual(review(route,'synthetic',threading.Event())['reviewed'],[1])
            auto.assert_called_once()
            self.assertFalse(manual)
            stop=threading.Event()
            stop.set()
            with self.assertRaises(RuntimeError):review(route,'synthetic',stop)
            auto.assert_called_once()

    def test_auto_fallback(self):
        route=Route(self.sources['Qoder · 客户端'],'client',DEFAULT)
        plan={'payloads':['synthetic'],'batches':[[dict(file=1,path='a.py')]]}
        def manual(req):
            self.assertTrue(req.fallback)
            req.submit(self.answer(req))
        with patch('client_review.auto_send',side_effect=lambda r,c:setattr(r,'fallback','draft')) as auto:
            result=client_review.reviewer_for(plan,manual,True)(route,'synthetic',threading.Event())
            self.assertEqual(result['reviewed'],[1])
            auto.assert_called_once()

    def test_no_cli_no_quota_probe(self):
        items=[Route(self.sources[x+' · 客户端'],'client',DEFAULT) for x in ('Qoder','WorkBuddy')]
        with patch('routing_ui.routed_call') as call,patch('routing_ui.quota') as quota:
            routes,values=inspect_routes(items,True,threading.Event(),lambda _:None)
            call.assert_not_called()
            quota.assert_not_called()
            self.assertTrue(all(not e for info,e in values))

    def test_window(self):
        app=QApplication.instance() or QApplication([])
        app.setStyle('Fusion')
        app.setStyleSheet(STYLE)
        from jobs import git
        repo=(self.root/'项目 A').resolve()
        repo.mkdir()
        git(repo,'init','-q')
        git(repo,'config','core.hooksPath',str(repo/'.git/no-test-hooks'))
        git(repo,'-c','user.name=Test','-c','user.email=qa@example.invalid',
            '-c','commit.gpgsign=false','commit','--allow-empty','-qm','init')
        with patch('studio.SETTINGS',self.root/'settings.json'), patch(
                'studio.discover_providers',return_value=self.sources):
            w=Window(repo)
            w.setAttribute(Qt.WA_DontShowOnScreen)
            w.show()
            def finish():
                end=time.time()+30
                for _ in range(4):app.processEvents()
                while w.active and time.time()<end:
                    app.processEvents()
                    time.sleep(.02)
                self.assertFalse(w.active)
            finish()
            self.assertTrue(w.state)
            w.add()
            self.assertEqual(w.rows[-1].p.api,'qoder_desktop')
            w.use_client(None)
            self.assertEqual([x.p.api for x in w.rows if x.on.isChecked()],['workbuddy_desktop','qoder_desktop'])
            w.use_client('qoder_desktop')
            self.assertEqual(len(w.rows),3)
            w.rows[0].on.setChecked(False)
            w.rows[1].on.setChecked(True)
            self.assertTrue(w.save())
            for n in (1,2,0):
                w.switch(n)
                app.processEvents()
                self.assertEqual(w.page,n)
            w.fill_tree([('a.py','',0),('b.py','',1),('c.py','排除 · OCR',None)])
            w.mark_files(False)
            self.assertFalse(w.sendbtn.isEnabled())
            self.assertFalse(w.previewbtn.isEnabled())
            w.plan={'batches':[[]]}
            w.payload.setPlainText('old')
            self.assertTrue(w.tree.model().setData(w.tree.model().index(1,0),Qt.Checked,Qt.CheckStateRole))
            self.assertIsNone(w.plan)
            self.assertFalse(w.payload.toPlainText())
            limit=time.monotonic()+3
            while not w.sendbtn.isEnabled() and time.monotonic()<limit:
                app.processEvents()
                time.sleep(.01)
            self.assertTrue(w.sendbtn.isEnabled())
            self.assertEqual(w.selections[w.scope_key()],{'b.py'})
            w.mark_files(True)
            self.assertEqual(w.selections[w.scope_key()],{'a.py','b.py'})
            from studio import AUTO_SEND
            self.assertEqual(w.automatic.isChecked(), AUTO_SEND)
            self.assertEqual(w.automatic.isEnabled(), AUTO_SEND)
            w.close()


if __name__=='__main__':
    unittest.main()
