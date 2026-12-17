"""Cross-platform tests: no real accounts, providers, reviews, or business projects."""
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import client_review
import jobs
import providers
import regression
import relay_platform as platform
import review_cli


class PortableTests(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()

    def test_directories(self):
        home = self.home
        data = home / 'custom data'
        config = home / 'custom prefs'
        win = platform.directories('win32', home, {'LOCALAPPDATA':str(data),'APPDATA':str(config)})
        self.assertEqual(win, (data/'AI-Relay', config/'com.qoder.app.stable/main.sqlite'))
        mac = platform.directories('darwin', home, {})
        self.assertEqual(mac[0], home/'Library/Application Support/AI-Relay')
        self.assertEqual(mac[1].parent.parent, mac[0].parent)
        linux = platform.directories('linux', home, {'XDG_DATA_HOME':str(data),'XDG_CONFIG_HOME':str(config)})
        self.assertEqual(linux, win)
        self.assertEqual(platform.directories('linux',home,{'XDG_DATA_HOME':'relative'})[0],
                         home/'.local/share/AI-Relay')

    def test_choose_git_root(self):
        here = self.home / 'git' / 'src'
        here.mkdir(parents=True)
        (here.parent/'.git').mkdir()
        with patch.object(platform,'WINDOWS',False),patch.object(Path,'cwd',return_value=here):
            self.assertEqual(platform.initial_project(),here.parent)
            (here/'.git').write_text('gitdir: external-worktree')
            self.assertEqual(platform.initial_project(),here)

    def test_posix_no_automatic_launch(self):
        path = self.home / "a b ' app"
        with patch.object(client_review,'WINDOWS',False), patch.object(review_cli,'WINDOWS',False), \
             patch.object(review_cli,'ROOT',path), patch.object(review_cli,'command',return_value=['node',str(path)]), \
             patch('subprocess.Popen') as run:
            self.assertIsNone(client_review.launcher('qoder_desktop'))
            command = review_cli.login('qoder')
            self.assertEqual(shlex.split(command),['cd',str(path/'login/qoder'),'&&','node',str(path),'login'])
            run.assert_not_called()

    def test_executable_discovery(self):
        node, cli = self.home/'node', self.home/'ocr'
        script = self.home/'real wb.mjs'
        script.touch()
        with patch.object(jobs,'WINDOWS',False),patch.object(review_cli,'WINDOWS',False), \
             patch('shutil.which',side_effect={'ocr':str(cli),'node':str(node)}.get), \
             patch.dict(os.environ, AI_RELAY_WORKBUDDY_CLI=str(script)):
            self.assertEqual(jobs.cli('ocr'),[str(cli)])
            self.assertEqual(review_cli.command('workbuddy'),[str(node),str(script)])
            with self.assertRaises(RuntimeError):
                jobs.cli('not-found')

    def test_repository_names(self):
        with patch.object(jobs,'WINDOWS',False):
            self.assertNotEqual(jobs.history(self.home/'Repo','main','tests').name,
                                jobs.history(self.home/'Repo','main','reviews').name)
            self.assertNotEqual(jobs.history(self.home/'Repo','main','tests').parent.name.split('-')[-1],
                                jobs.history(self.home/'repo','main','tests').parent.name.split('-')[-1])

    def test_process_isolation_and_timeout(self):
        with patch.dict(os.environ, OPENAI_RELAY_SYNTHETIC='not-a-key'):
            args = [sys.executable,'-B','-c',
                    'import os; print(os.getenv("OPENAI_RELAY_SYNTHETIC","absent"),os.getenv("GIT_OPTIONAL_LOCKS"))']
            self.assertEqual(jobs.run(self.home,args,isolated='codex')[1].strip(),'absent 0')
        with self.assertRaisesRegex(RuntimeError,'超时'):
            jobs.run(self.home,[sys.executable,'-B','-c','import time;time.sleep(10)'],timeout=.1)

    @unittest.skipIf(platform.WINDOWS, 'POSIX process groups only')
    def test_cancel_reaps_subprocess_group(self):
        marker = self.home / 'orphan'
        grandchild = 'import time,pathlib;time.sleep(2);pathlib.Path("orphan").touch()'
        script = ('import subprocess,sys,time;'
                  'subprocess.Popen([sys.executable,"-B","-c",'+repr(grandchild)+']);'
                  'time.sleep(15)')
        cancel = threading.Event()
        timer = threading.Timer(.2,cancel.set)
        timer.start()
        try:
            with self.assertRaisesRegex(RuntimeError,'已取消'):
                jobs.run(self.home,[sys.executable,'-B','-c',script],cancel=cancel)
        finally:
            timer.cancel()
        time.sleep(2)
        self.assertFalse(marker.exists())

    def test_regression_command(self):
        names = ['test/'+('a'*70)+str(i)+'_test.dart' for i in range(120)]
        snap = dict(branch='main',fingerprint='synthetic')
        flutter = str(self.home / 'sdk (local)' / 'flutter')
        with patch.object(regression,'WINDOWS',False), patch.object(regression,'snapshot',return_value=snap), \
             patch.object(regression,'candidates',return_value=(names,'demo')), \
             patch.object(regression,'run',side_effect=RuntimeError('stop before execution')) as run, \
             patch('shutil.which',return_value=flutter) as locate:
            with self.assertRaisesRegex(RuntimeError,'stop before execution'):
                regression.regression(self.home,regression.SUITES[0],notify=lambda *_:None)
            self.assertEqual(run.call_args.args[1][0],flutter)
            self.assertEqual(run.call_args.args[1][-len(names):],names)
            locate.assert_called_once_with('flutter')

    def test_codex_exit(self):
        # Simulate an app-server, not an installed CLI.
        stub = self.home / 'fake_server.py'
        stub.write_text('import json,sys\nfor line in sys.stdin:\n'
                        ' p=json.loads(line)\n if "id" in p:print(json.dumps({"id":p["id"],'
                        '"result":{"data":[{"id":"synthetic"}]}}),flush=True)\n',encoding='utf8')
        with patch.object(providers,'cli',return_value=[sys.executable,'-B',str(stub)]):
            self.assertEqual(providers.codex_info()[1],[{'id':'synthetic'}])

    def test_qt_without_tk_or_windows(self):
        # Load any private wheel location before removing Windows dependencies.
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio_theme
        script = """
import os,sys
from pathlib import Path
import studio_theme, relay_platform
os.environ.pop('APPDATA',None)
os.environ.pop('LOCALAPPDATA',None)
relay_platform.WINDOWS=False
for name in ('win32gui','win32api','win32event','tkinter'):
    sys.modules[name]=None
import studio
from unittest.mock import patch
assert not studio.AUTO_SEND
app=studio.QApplication([])
app.setStyle('Fusion')
app.setStyleSheet(studio.STYLE)
with patch.object(studio.Window,'init_data',lambda _:None):
    w=studio.Window(Path.cwd())
    w.setAttribute(studio.Qt.WA_DontShowOnScreen)
    w.show()
    app.processEvents()
    assert not w.automatic.isEnabled() and not w.automatic.isChecked()
    assert '手动发送' in w.automatic.text()
    w.close()
"""
        p = subprocess.run([sys.executable,'-B','-E','-c',script],cwd=Path(__file__).resolve().parent,
                           capture_output=True,timeout=20,creationflags=jobs.FLAGS)
        self.assertEqual(p.returncode,0,p.stderr.decode('utf8','replace')[-1500:])


if __name__ == '__main__':
    unittest.main()
