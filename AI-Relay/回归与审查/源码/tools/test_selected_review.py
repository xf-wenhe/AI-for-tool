import os,sys,time,json,threading,tempfile,subprocess,unittest
from pathlib import Path
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
os.environ['QT_QPA_PLATFORM']='offscreen'
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import jobs,reviews,studio,review_scope,providers,review_results
from PySide6.QtWidgets import QApplication,QPlainTextEdit
app=QApplication.instance() or QApplication([])
class Test(unittest.TestCase):
 def setUp(self):
    tmp=tempfile.TemporaryDirectory()
    self.addCleanup(tmp.cleanup)
    self.root=r=Path(tmp.name).resolve()
    self.enterContext(patch.object(reviews,'history',return_value=r/'.git'/'testreports'))
    self.enterContext(patch.object(review_scope,'_ocr_missing',return_value=True))
    self.git('init','-q')
    (r/'a.txt').write_text('hello\n')
    self.git('add','.')
    self.git('commit','-qm','init')
    (r/'a.txt').write_text('updated\n')
    (r/'b.txt').write_text('ignore\n')
 def git(self,*args):
    subprocess.run(['git','-c','user.name=Test','-c','user.email=t@example.invalid',*args],cwd=self.root,check=True,capture_output=True)
 def plan(self):
    return reviews.prepare(self.root,reviews.TARGETS[0],selected={'a.txt'})
 def test_ocr_scope(self):
    r=self.root
    for n in range(110):(r/f'other{n}').write_text('ignore')
    name='nested dir/中文/[file].txt'
    (r/name).parent.mkdir(parents=True)
    (r/name).write_text('keep')
    (r/name).with_name('other.txt').write_text('ignore')
    s=jobs.scan(r)
    src=review_scope.Source(r,'','','','',set(s['untracked']))
    src.narrow_untracked({name,'b.txt','a.txt'})
    ignore=r/'.git'/'narrow'
    ignore.write_bytes(src.ignore)
    files=jobs.run(r,['git','ls-files','--others','--exclude-standard','-z'],git_excludes=ignore)[1]
    self.assertEqual(set(files.rstrip('\0').split('\0')),{name,'b.txt'})
    self.assertEqual(jobs.scan(r),s)
 def test_submodule(self):
    r=self.root
    sub=r/'module'
    self.git('-c','protocol.file.allow=always','submodule','add','-q',str(r),'module')
    self.git('commit','-qm','module')
    (sub/'a.txt').write_text('change\n')
    snap=review_scope.review_scope(r,False,{'module/a.txt'}).snap
    self.assertTrue(review_scope.unchanged(r,snap,False))
    (sub/'a.txt').write_text('later\n')
    self.assertFalse(review_scope.unchanged(r,snap,False))
 def test_scope(self):
    r=self.root
    orig=Path.open
    def guard(p,*a,**kw):
        self.assertNotEqual(p,r/'b.txt')
        return orig(p,*a,**kw)
    with patch.object(Path,'open',guard):plan=self.plan()
    snap=plan['snap']
    before=jobs.snapshot(r)
    (r/'b.txt').write_text('unrelated\n')
    self.assertTrue(review_scope.unchanged(r,snap,False))
    self.assertNotEqual(before,jobs.snapshot(r))
    (r/'a.txt').write_text('changed\n')
    self.assertFalse(review_scope.unchanged(r,snap,False))
    with self.assertRaises(ValueError):reviews.dispatch(plan,['A'],reviewer=lambda *a:self.fail())
    (r/'a.txt').write_text('updated\n')
    self.git('checkout','-qb','other')
    self.assertFalse(review_scope.unchanged(r,snap,False))
 def test_cancel(self):
    ev=threading.Event()
    with self.assertRaisesRegex(RuntimeError,'已取消'):
        reviews.prepare(self.root,reviews.TARGETS[0],ev,{'a.txt'},lambda n,t,f:ev.set() if t else None)
 def test_merge(self):
    plan=self.plan()
    ev,merge,ready=threading.Event(),threading.Event(),threading.Event()
    pid=self.root/'.git'/'pid'
    def fake(m,p,c):
        if m=='A':
            for _ in range(100):
                if pid.exists() and pid.stat().st_size:break
                time.sleep(.03)
            return dict(reviewed=[1],findings=[],impact=['kept'])
        try:jobs.run(self.root,[sys.executable,'-c',"import os,time;open('.git/pid','w').write(str(os.getpid()));time.sleep(30)"],cancel=c)
        finally:ready.set()
    counts=[]
    def got(n,t):
        counts.append((n,t))
        merge.set()
        ev.set()
    text,folder=reviews.dispatch(plan,['A','B'],lambda *_:None,ev,fake,returned=got,merge=merge)
    self.assertEqual(counts,[(1,2)])
    data=json.loads((folder/'result.json').read_text('utf8'))
    self.assertTrue(data['early_merge'] and not data['complete'] and not data['stale'])
    self.assertIn('kept',text)
    self.assertTrue(ready.wait(5))
    self.assertTrue(pid.exists())
    view=review_results.ReviewResults(QPlainTextEdit())
    view.show_report(folder,text)
    self.assertFalse(view.complete)
 def test_full(self):
    plan=self.plan()
    counts=[]
    text,folder=reviews.dispatch(plan,['A','B'],lambda *_:None,threading.Event(),lambda *a:dict(reviewed=[1],findings=[]),returned=lambda *a:counts.append(a))
    self.assertEqual(counts,[(1,2),(2,2)])
    self.assertTrue(json.loads((folder/'result.json').read_text('utf8'))['complete'])
 def test_ui(self):
    w=studio.ReviewWait()
    w.begin(2,3)
    self.assertFalse(w.merge.isEnabled())
    w.preparing(1,2,'a')
    self.assertEqual(w.bar.value(),1)
    from types import SimpleNamespace
    stop=threading.Event()
    ui=SimpleNamespace(active=True,waiting=w,stop=stop,merge_requested=threading.Event(),cancelbtn=studio.btn('cancel'),notice=lambda *_:None,reset_watch=lambda:None,requests=[],loading='')
    ui.cancel=lambda:studio.Window.cancel(ui)
    w.merge.clicked.connect(lambda:studio.Window.merge_now(ui))
    rows=[('A','成功',3),('B','超时',480),('C','等待',7)]
    studio.Window.review_event(ui,stop,'progress',(rows,True))
    self.assertEqual(w.counts.text(),'成功 1    失败 0    超时 1    等待 1')
    self.assertIn('08:00',w.details.text())
    self.assertTrue(w.merge.isEnabled())
    w.merge.click()
    self.assertTrue(stop.is_set() and ui.merge_requested.is_set())
    self.assertFalse(w.merge.isEnabled())
    w.clock.stop()
 def test_status(self):
    def fake(m,i,stop):
        if m=='bad':raise ValueError('invalid')
        if m=='slow':
            stop.wait(4)
            return {'late':True}
        return {'ok':True}
    frames=[]
    attempts,rows=reviews._run_routes(['good','bad','slow'],1,fake,None,.35,
        lambda rows,ok:frames.append(rows),None)
    self.assertEqual([state for m,state,t in rows],['成功','失败','超时'])
    self.assertIsNone(attempts['slow',0][0])
    self.assertTrue(any(row[2] is None for row in frames[0]))
    self.assertAlmostEqual(rows[-1][2],.35)
 def test_partial(self):
    def fake(m,i,stop):
        if i==1:raise RuntimeError('bad batch')
        return {'ok':True}
    attempts,rows=reviews._run_routes(['A'],2,fake,None,1,None,None)
    self.assertEqual(rows[0][1],'失败')
    self.assertTrue(attempts['A',0][0])
 @unittest.skipUnless(os.name=='nt','Windows job objects')
 def test_tree(self):
    import win32api,win32event
    for mode in ['cancel','timeout']:
        path=self.root/mode
        code="import os,subprocess,sys,time; child=subprocess.Popen([sys.executable,'-c','import time;time.sleep(30)']);open(sys.argv[1],'w').write(str(os.getpid())+' '+str(child.pid));time.sleep(30)"
        def blocked(m,i,stop):
            jobs.run(self.root,[sys.executable,'-c',code,str(path)],stdin='x'*2000000,
                     timeout=20,cancel=stop)
        ev=threading.Event()
        def wait_pids():
            for _ in range(100):
                if path.exists() and path.stat().st_size:break
                time.sleep(.02)
            if mode=='cancel':ev.set()
        t=threading.Thread(target=wait_pids)
        t.start()
        start=time.monotonic()
        attempts,rows=reviews._run_routes(['A'],1,blocked,ev,1.5,None,None)
        t.join()
        self.assertLess(time.monotonic()-start,4)
        self.assertEqual(rows[0][1],'超时' if mode=='timeout' else '已取消')
        for pid in map(int,path.read_text().split()):
            try:h=win32api.OpenProcess(0x100000,False,pid)
            except win32api.error as exc:
                self.assertEqual(exc.winerror,87)
            else:
                self.assertEqual(win32event.WaitForSingleObject(h,0),0)
                h.Close()
 def test_tls(self):self.test_http(True)
 def test_http(self,tls=False):
    start=threading.Event()
    done=threading.Event()
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_GET(self):
            if self.path in ('/wait','/body'):
                if self.path=='/body':
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(b'{')
                start.set()
                done.wait(5)
                return
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{}')
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    if tls:
        import ssl
        cert=self.root/'cert.pem'
        key=self.root/'key.pem'
        import shutil
        openssl=shutil.which('openssl') or Path(shutil.which('git')).parents[1]/'usr/bin/openssl.exe'
        if not Path(openssl).exists():self.skipTest('OpenSSL unavailable')
        subprocess.run([str(openssl),'req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-days','1'],capture_output=True,check=True)
        ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert,key)
        server.socket=ctx.wrap_socket(server.socket,server_side=True)
        self.enterContext(patch.object(ssl,'_create_default_https_context',lambda:ssl.create_default_context(cafile=str(cert))))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    self.addCleanup(server.server_close)
    self.addCleanup(server.shutdown)
    self.addCleanup(done.set)
    url=('https' if tls else 'http')+'://127.0.0.1:'+str(server.server_port)
    ev=threading.Event()
    self.assertEqual(providers.http(url,{},cancel=ev),{})
    threading.Thread(target=lambda:(start.wait(3),ev.set()),daemon=True).start()
    t=time.monotonic()
    with self.assertRaises(RuntimeError):providers.http(url+'/wait',{},cancel=ev)
    self.assertLess(time.monotonic()-t,2)
    ev.clear(); start.clear()
    threading.Timer(.4,ev.set).start()
    t=time.monotonic()
    with self.assertRaises(RuntimeError):providers.http(url+'/body',{},cancel=ev)
    self.assertLess(time.monotonic()-t,2)
if __name__=='__main__':unittest.main(verbosity=2)
