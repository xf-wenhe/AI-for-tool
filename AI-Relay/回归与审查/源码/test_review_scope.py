"""Offline regression fixtures: local Git, real OCR, simulated recipients, offscreen Qt."""
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

import jobs
from jobs import git, scan, snapshot
import reviews
from review_scope import Changes, _checkout, unchanged


def commit(folder, msg):
    git(folder, 'add', '-A')
    git(folder, '-c', 'user.name=Test', '-c', 'user.email=relay@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '-qm', msg)


def write(folder, name, value):
    (folder / name).write_text(value+'\n', encoding='utf8')


def init(folder):
    folder.mkdir(parents=True)
    git(folder, 'init', '-q')
    git(folder, 'config', 'core.hooksPath', str(folder / '.git/no-test-hooks'))
    write(folder, 'main.py', 'a=1')


MODULE = '包含/模 块'
NESTED = MODULE + '/nested'
LEAF = NESTED + '/记录 初稿.py'


class ScopeTests(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.base = Path(t.name).resolve()
        self.root = self.base / '主 仓'
        self.sub = self.root / MODULE
        self.deep = self.root / NESTED
        for folder in (self.root, self.sub, self.deep):
            init(folder)
        write(self.sub, '.gitmodules', '[submodule "sub"]\n\tpath = nested\n\turl = ../nested')
        write(self.root, '.gitmodules', '[submodule "demo"]\n\tpath = '+MODULE+'\n\turl = ../demo')
        for folder in (self.deep, self.sub, self.root):
            commit(folder, 'base')
        storage = patch.object(jobs,'HOME',self.base/'reports')
        storage.start()
        self.addCleanup(storage.stop)

    def dirty(self):
        write(self.root, 'main.py', 'a=91')
        write(self.sub, 'main.py', 'a=72')
        git(self.sub, 'add', 'main.py')
        write(self.sub, 'main.py', 'a=73')
        write(self.sub, 'private.py', 'NEVER_SELECTED=123')
        write(self.deep, '记录 初稿.py', 'new_content=55')

    def test_mixed_selection_and_stale_content(self):
        self.dirty()
        git(self.sub,'checkout','--detach','-q','HEAD')
        chosen = {'main.py', MODULE+'/main.py', LEAF}
        plan = reviews.prepare(self.root, reviews.TARGETS[0], selected=chosen)
        self.assertEqual(set(plan['dirs']), {MODULE, NESTED})
        entries = [p for batch in plan['batches'] for p in batch]
        self.assertEqual(len(entries), 3)
        self.assertEqual({p['path'] for p in entries}, chosen)
        payload = ''.join(plan['payloads'])
        for marker in ('private.py','NEVER_SELECTED','a=72'):
            self.assertNotIn(marker, payload)
        for marker in ('a=73','a=91','new_content=55'):
            self.assertIn(marker, payload)
        def verify(model, text, cancel):
            data = json.loads(text.removeprefix(reviews.RULE))
            self.assertEqual({p for g in data['rules'] for p in g['files']}, chosen)
            return dict(reviewed=[p['file'] for p in data['patches']],findings=[])
        summary, _ = reviews.dispatch(plan, ['Fake'], reviewer=verify)
        self.assertIn('审查完成',summary)
        write(self.deep, '记录 初稿.py', 'new_content=56')
        with self.assertRaisesRegex(ValueError,'代码已变化'):
            reviews.dispatch(plan, ['Fake'], reviewer=verify)

    def test_pointer_and_dirty_overlap(self):
        write(self.sub,'main.py','a=2')
        write(self.sub,'提交.py','b=4')
        commit(self.sub, 'advance')
        write(self.sub,'main.py','a=3')
        write(self.sub,'未提交.py','draft=1')
        scope = Changes(self.root,snapshot(self.root))
        self.assertIn('+a=3',scope.diff(MODULE+'/main.py'))
        self.assertIn('-a=1',scope.diff(MODULE+'/main.py'))
        commit(self.root,'pointer')
        plan = reviews.prepare(self.root,reviews.TARGETS[1],selected={MODULE+'/main.py'})
        payload = ''.join(plan['payloads'])
        self.assertIn('+a=2',payload)
        self.assertNotIn('+a=3',payload)
        self.assertNotIn('draft',payload)
        self.assertNotIn('提交.py',payload)

    def test_pointer_rollback(self):
        old=git(self.sub,'rev-parse','HEAD').strip()
        write(self.sub, 'main.py', 'a=2')
        write(self.sub, 'extra.py', 'extra=4')
        commit(self.sub, 'advance')
        commit(self.root, 'pin newer')
        git(self.sub,'switch','--detach','-q',old)
        plan=reviews.prepare(self.root,reviews.TARGETS[0],selected={MODULE+'/main.py',MODULE+'/extra.py'})
        entries={p['path']:p for b in plan['batches'] for p in b}
        self.assertIn('-a=2',entries[MODULE+'/main.py']['patch'])
        self.assertIn('+a=1',entries[MODULE+'/main.py']['patch'])
        self.assertEqual(entries[MODULE+'/extra.py']['status'],'deleted')

    def test_unregistered_and_missing_are_not_files(self):
        stray = self.root/'other'
        init(stray)
        commit(stray, 'other')
        write(stray, 'main.py','outside_scope=1')
        write(self.root, '.gitmodules',(self.root/'.gitmodules').read_text(encoding='utf8')+
              '[submodule "gone"]\n\tpath = gone\n\turl = ../gone')
        (self.root/'gone').mkdir()
        git(self.root,'update-index','--add','--cacheinfo','160000',
            git(self.sub,'rev-parse','HEAD').strip(),'gone')
        changes = Changes(self.root,scan(self.root))
        self.assertFalse(any(p.startswith(('gone','other')) for p in changes.files))
        self.assertIn('gone',changes.blocked)
        with self.assertRaises(ValueError):
            _checkout(self.root,'gone')
        with self.assertRaises(ValueError):
            changes.diff('../other/main.py')
        with self.assertRaises(ValueError):
            changes.preview({'gone'},None)

    def test_exclusions_and_binary(self):
        write(self.deep,'.env','SAMPLE=not-credentials')
        (self.deep/'bin.py').write_bytes(b'\x00\xff\n')
        write(self.deep,'large.py','r'*100001)
        write(self.root,'main.py','a=5')
        scope=Changes(self.root,snapshot(self.root))
        for leaf in ('.env','bin.py','large.py'):
            self.assertTrue(reviews.patch_problem(scope.diff(NESTED+'/'+leaf)))
        plan=reviews.prepare(self.root,reviews.TARGETS[0])
        self.assertEqual([p['path'] for b in plan['batches'] for p in b],['main.py'])

    def test_managed_checkout(self):
        git(self.root, 'submodule','absorbgitdirs','--', MODULE)
        self.assertTrue((self.sub/'.git').is_file())
        self.assertEqual(_checkout(self.root,MODULE),self.sub)
        self.dirty()
        changes=Changes(self.root,snapshot(self.root))
        self.assertIn(LEAF,changes.files)
        self.assertTrue(unchanged(self.root,changes.snap,False))

    def test_submodule_ignore_all_is_still_an_explicit_choice(self):
        git(self.root, 'config', 'submodule.demo.ignore', 'all')
        write(self.sub, 'main.py', 'configured_ignore_change=7')
        write(self.sub, 'unselected.py', 'NOT_SELECTED=99')
        change = Changes(self.root,scan(self.root))
        self.assertIn(MODULE+'/main.py',change.files)
        chosen = {MODULE+'/main.py'}
        plan = reviews.prepare(self.root,reviews.TARGETS[0],selected=chosen)
        self.assertEqual({p['path'] for batch in plan['batches'] for p in batch},chosen)
        body = ''.join(plan['payloads'])
        self.assertIn('configured_ignore_change=7',body)
        self.assertNotIn('NOT_SELECTED',body)
        write(self.sub,'main.py','configured_ignore_change=8')
        receiver = Mock()
        with self.assertRaisesRegex(ValueError,'代码已变化'):
            reviews.dispatch(plan,['Fake'],reviewer=receiver)
        receiver.assert_not_called()

    def test_ui(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        from studio import QApplication, Window, Qt, CODEX, Provider, DEFAULT, STYLE
        from PySide6.QtWidgets import QDialog, QPlainTextEdit
        from PySide6.QtTest import QTest
        self.dirty()
        app = QApplication.instance() or QApplication([])
        app.setStyle('Fusion')
        app.setStyleSheet(STYLE)
        settings = self.base/'settings.json'
        settings.write_text(json.dumps([dict(provider=CODEX,model='local',effort=DEFAULT)]))
        only_local = {CODEX:Provider(CODEX,'codex','https://example.invalid',{'local':(DEFAULT,)})}
        with patch.object(studio,'SETTINGS',settings), patch.object(studio,'discover_providers',return_value=only_local), \
                patch.object(studio.QMessageBox, 'warning') as warning:
            w = Window(self.root)
            self.addCleanup(w.close)
            w.setAttribute(Qt.WA_DontShowOnScreen)
            w.show()
            def finish():
                limit=time.monotonic()+90
                for _ in range(4):
                    app.processEvents()
                while w.active and time.monotonic()<limit:
                    app.processEvents()
                    time.sleep(.02)
                self.assertFalse(w.active)
                warning.assert_not_called()
            finish()
            self.assertEqual(w.review_dirs,{MODULE,NESTED})
            tree=w.tree
            model=tree.model()
            def find(path):
                for i in range(model.rowCount()):
                    item=model.index(i,0)
                    if item.data(Qt.UserRole)==path:
                        return item
                self.fail(f'Missing {path}, got {[model.index(i,0).data(Qt.UserRole) for i in range(model.rowCount())]}')
            def check(path):
                self.assertTrue(model.setData(find(path),Qt.Checked,Qt.CheckStateRole))
            def open_item(path):
                idx=find(path)
                tree.scrollTo(idx)
                app.processEvents()
                pos=tree.visualRect(idx).center()
                QTest.mouseClick(tree.viewport(),Qt.LeftButton,pos=pos)
                QTest.mouseDClick(tree.viewport(),Qt.LeftButton,pos=pos)
                finish()
            def assert_diff(marker):
                d=w.findChild(QDialog,'local_diff')
                self.assertTrue(d and d.isVisible())
                text=d.findChild(QPlainTextEdit).toPlainText()
                self.assertIn(marker,text)
                self.assertNotIn('NEVER_SELECTED',text)
                d.close()
                app.processEvents()
            check('main.py')
            open_item(MODULE)
            check(MODULE+'/main.py')
            open_item(MODULE+'/main.py')
            assert_diff('+a=73')
            open_item(NESTED)
            check(LEAF)
            tree.up()
            tree.up()
            self.assertEqual(find(MODULE).data(Qt.CheckStateRole),Qt.PartiallyChecked)
            wanted={'main.py',MODULE+'/main.py',LEAF}
            self.assertEqual(w.selections[w.scope_key()],wanted)
            w.previewbtn.click()
            finish()
            self.assertEqual({p['path'] for b in w.plan['batches'] for p in b},wanted)
            self.assertNotIn('NEVER_SELECTED',''.join(w.plan['payloads']))
            open_item('main.py')
            assert_diff('+a=91')
            with patch.object(studio,'inspect_routes') as probe, patch.object(studio,'prompt') as ask, \
                    patch('client_review.invoke',return_value=dict(reviewed=[1,2,3],findings=[])) as send:
                w.sendbtn.click()
                finish()
                probe.assert_not_called()
                ask.assert_not_called()
                send.assert_called_once()
                body=send.call_args.args[1]
                self.assertNotIn('NEVER_SELECTED',body)
                paths=[p['path'] for p in json.loads(body.split(reviews.RULE,1)[1])['patches']]
                self.assertCountEqual(paths,wanted)
                self.assertTrue(w.latest)
                w.view(0)
            tree.setCurrentIndex(find(MODULE))
            QTest.keyClick(tree,Qt.Key_Return)
            self.assertEqual(model.folder,MODULE)
            w.mark_files(False)
            self.assertEqual(w.selections[w.scope_key()],{'main.py'})
            self.assertIsNone(w.plan)
            self.assertFalse(w.payload.toPlainText())
            check(MODULE+'/main.py')
            check(NESTED)
            QTest.keyClick(tree,Qt.Key_Backspace)
            self.assertEqual(model.folder,'')
            self.assertEqual(w.selections[w.scope_key()],wanted)
            w.scope.setCurrentIndex(1)
            w.scope.setCurrentIndex(0)
            self.assertEqual(w.selections[w.scope_key()],wanted)
            w.refresh()
            finish()
            self.assertEqual(w.selections[w.scope_key()],wanted)
            open_item(MODULE)
            check(MODULE+'/private.py')
            tree.up()
            self.assertEqual(find(MODULE).data(Qt.CheckStateRole),Qt.Checked)
            self.assertIsNone(w.plan)
            w.close()


if __name__=='__main__':
    unittest.main()
