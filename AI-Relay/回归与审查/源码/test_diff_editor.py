"""Synthetic repositories only: no credentials, providers, live projects, or GUI focus."""
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')

import diff_editor as diff
from jobs import git, scan
from test_review_scope import init, commit, write, MODULE, NESTED
from PySide6.QtCore import Qt
from PySide6.QtWidgets import QApplication, QPlainTextEdit, QMessageBox
from PySide6.QtTest import QTest


FILE = '记录 初稿.py'
OLD = '首行\u00a0🌆\n第 2 行\nA\nB\nC\nD\nE\nF\n尾巴'
NEW = OLD.replace('第 2 行','啊').replace('尾巴','尾巴改')


def encoded(value):
    return diff._BOM + value.replace('\n','\r\n').encode('utf8')


class DiffTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / '主 仓'
        self.enterContext(patch.dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1'))
        self.target = self.root / FILE
        init(self.root)
        self.target.write_bytes(encoded(OLD))
        commit(self.root,'base')
        self.target.write_bytes(encoded(NEW))

    def open(self,path=FILE,recent=False):
        return diff.inspect_change(self.root, scan(self.root), path, recent)

    def document(self,path=FILE):
        _, doc, reason = self.open(path)
        self.assertIsNotNone(doc,reason)
        return doc

    def test_nested_registered_gitlinks_partial_restore_and_index(self):
        sub,deep = self.root / MODULE,self.root / NESTED
        init(sub)
        init(deep)
        target = deep / FILE
        target.write_bytes(encoded(OLD))
        write(sub,'.gitmodules','[submodule "leaf"]\n\tpath = nested\n\turl = ../nested')
        write(self.root,'.gitmodules','[submodule "demo"]\n\tpath = '+MODULE+'\n\turl = ../demo')
        for folder in (deep,sub,self.root):
            commit(folder,'fixture')
        target.write_bytes(encoded(NEW))
        inline = self.document(NESTED+'/'+FILE)
        self.assertTrue(diff.save_draft(inline,NEW+'草稿'))
        self.assertEqual(target.read_bytes(),encoded(NEW+'草稿'))
        git(self.root,'submodule','absorbgitdirs','--',MODULE)
        with self.assertRaises(ValueError):
            diff.save_draft(inline,'不应覆盖移动后的仓库')
        target.write_bytes(encoded(OLD+'\n暂存内容'))
        git(deep,'add','--',FILE)
        index = git(deep,'ls-files','--stage')
        target.write_bytes(encoded(NEW))
        doc = self.document(NESTED+'/'+FILE)
        self.assertTrue(doc.staged)
        self.assertEqual(doc.left, OLD)
        self.assertEqual(doc.right, NEW)
        rows, chunks = diff.aligned(doc.left,doc.right)
        self.assertEqual(len(chunks),2)
        self.assertEqual(rows[1][:4], (2,'第 2 行\n',2,'啊\n'))
        draft = diff.restored(doc.left,doc.right,chunks[0])
        self.assertEqual(target.read_bytes(),encoded(NEW))
        self.assertTrue(diff.save_draft(doc,draft))
        self.assertEqual(target.read_bytes(),encoded(NEW.replace('啊','第 2 行')))
        self.assertEqual(index,git(deep,'ls-files','--stage'))
        self.assertEqual(self.target.read_bytes(),encoded(NEW))
        self.assertFalse(list(target.parent.glob('.relay-*')))

    def test_snapshot_separate_changes(self):
        doc = self.document()
        self.target.write_bytes(encoded('别人的最新编辑'))
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'不应写出')
        self.assertEqual(self.target.read_bytes(),encoded('别人的最新编辑'))
        doc = self.document()
        git(self.root,'add','--',FILE)
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'不应写出')
        doc = self.document()
        git(self.root,'switch','-q','-c','new-test')
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'不应写出')
        doc = self.document()
        git(self.root,'mv','--',FILE,'改名.py')
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'不应写出')
        self.assertFalse(self.target.exists())
        self.assertEqual((self.root/'改名.py').read_bytes(),encoded('别人的最新编辑'))

    def test_edit_while_temp_is_flushing_preserves_newer_disk(self):
        doc = self.document()
        with patch.object(diff.os,'fsync',side_effect=lambda _:self.target.write_bytes(b'newer\n')):
            with self.assertRaisesRegex(ValueError,'未覆盖'):
                diff.save_draft(doc,'draft')
        self.assertEqual(self.target.read_bytes(),b'newer\n')
        self.assertFalse(list(self.root.glob('.relay-*')))

    def test_index_change_during_flush_conflicts(self):
        doc = self.document()
        with patch.object(diff.os,'fsync',side_effect=lambda _:git(self.root,'add','--',FILE)):
            with self.assertRaisesRegex(ValueError,'未覆盖'):
                diff.save_draft(doc,'draft')
        self.assertEqual(self.target.read_bytes(),encoded(NEW))
        self.assertFalse(list(self.root.glob('.relay-*')))

    def test_repeating_lines_are_separate_blocks(self):
        left = ['abc\n'] * 500
        right = left.copy()
        right[33], right[198] = 'one\n', 'two\n'
        _,blocks = diff.aligned(''.join(left),''.join(right))
        self.assertEqual([b[:2] for b in blocks],[(33,34),(198,199)])
        self.assertIn('two\n',diff.restored(''.join(left),''.join(right),blocks[0]))

    def test_history_and_untracked_are_readonly(self):
        commit(self.root,'changed')
        self.target.write_bytes(encoded('unrelated live change'))
        raw,doc,_ = self.open(recent=True)
        self.assertIsNone(doc)
        self.assertIn('啊',raw)
        self.assertNotIn('unrelated',raw)
        rows,blocks = diff.patch_rows(raw)
        self.assertEqual(len(blocks),2)
        self.assertEqual(rows[1][0:4],(2,'第 2 行\r\n',2,'啊\r\n'))
        write(self.root,'未跟踪.py','abc')
        self.assertIsNone(self.open('未跟踪.py')[1])

    def test_new_hardlink_while_open_is_rejected(self):
        fstat = os.fstat
        first = True
        def linked(fd):
            nonlocal first
            info = fstat(fd)
            if first:
                first = False
                os.link(self.target, self.root.parent/'second-link')
            return info
        with patch.object(os,'fstat',side_effect=linked):
            with self.assertRaisesRegex(ValueError,'未覆盖'):
                diff._read(self.root,FILE)

    def test_stale_scope_and_hardlink(self):
        for path in ('../other.py','/x.py','x\\other.py','.git/config','.env','main.py:zone.identifier'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.open(path)
        doc = self.document()
        other = self.root.parent / 'outside'
        os.link(self.target, other)
        self.assertIsNone(self.open()[1])
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'do not write')
        self.assertEqual(other.read_bytes(),encoded(NEW))

    @unittest.skipIf(os.name=='nt','Windows developer-mode link permission is not assumed')
    def test_symlink_and_fifo_rejected(self):
        doc = self.document()
        outside = self.root.parent / 'outside'
        self.target.rename(outside)
        self.target.symlink_to(outside)
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'oops')
        self.target.unlink()
        os.mkfifo(self.target)
        with self.assertRaises(ValueError):
            diff._read(self.root,FILE)

    def test_unsafe_content_stays_readonly_or_blocked(self):
        doc = self.document()
        with self.assertRaises(ValueError):
            diff.save_draft(doc,'password = "test-placeholder"')
        for data in (b'\x00\xff',b'old\r\nmix\neol',b'\xff\xff',b'A'*(diff._MAX+1),
                     b'secret = "test-placeholder"\n'):
            self.target.write_bytes(data)
            try:
                self.assertIsNone(self.open()[1])
            except ValueError:
                pass
            self.assertEqual(self.target.read_bytes(),data)

    def test_unchanged_sensitive_lines_outside_patch(self):
        protected = 'password = "test-placeholder"\n'+'ok\n'*10
        self.target.write_bytes((protected+'old\n').encode())
        commit(self.root,'fixture')
        self.target.write_bytes((protected+'new\n').encode())
        raw,doc,_ = self.open()
        self.assertNotIn('test-placeholder',raw)
        self.assertIsNone(doc)

    def test_non_bom_and_permissions(self):
        if os.name != 'nt':
            self.target.chmod(0o750)
        self.target.write_bytes(b'hello\nworld\n')
        mode = self.target.stat().st_mode
        doc = self.document()
        self.assertFalse(diff.save_draft(doc, doc.right))
        self.assertTrue(diff.save_draft(doc, 'hello\nchanged\n'))
        self.assertEqual(self.target.read_bytes(),b'hello\nchanged\n')
        self.assertEqual(self.target.stat().st_mode, mode)

    def test_alignment_add_remove_and_final_newline(self):
        for left,right in [('a\nb\n','a\n'),('a','a\n'),('a\n','b\na\n'),
                           ('','\n'),('a\nb',''),('a\nb\nc\n','a\nc\n'),('a','b\nc'),('a\nb','c')]:
            with self.subTest(left=left,right=right):
                rows,blocks = diff.aligned(left,right)
                self.assertEqual(len(blocks),1)
                self.assertEqual(diff.restored(left,right,blocks[0]),left)
                self.assertEqual(''.join(r[1] for r in rows),left)
                self.assertEqual(''.join(r[3] for r in rows),right)

    def window(self):
        import studio
        self.app = QApplication.instance() or QApplication([])
        self.app.setStyleSheet(studio.STYLE)
        class Window(studio.Window):
            def init_data(self): pass
        w = Window(self.root)
        w.providers = {'offline':studio.Provider('offline','codex','https://example.invalid',{})}
        self.addCleanup(w.close)
        w.setAttribute(Qt.WA_DontShowOnScreen)
        w.show()
        self.warn = self.enterContext(patch.object(QMessageBox,'warning'))
        self.confirm = self.enterContext(patch.object(diff,'_ask',return_value=False))
        w.refresh()
        self.wait_for(lambda:not w.active)
        self.warn.assert_not_called()
        return w

    def wait_for(self,condition):
        until = time.monotonic()+40
        while time.monotonic()<until:
            self.app.processEvents()
            if condition():
                self.app.processEvents()
                return
            time.sleep(.01)
        self.fail('Qt did not settle')

    def test_window_doubleclick_restore_undo_edit_confirm_and_refresh(self):
        w = self.window()
        row = w.tree.model().index(0,0)
        spot = w.tree.visualRect(row).center()
        QTest.mouseClick(w.tree.viewport(),Qt.LeftButton,pos=spot)
        QTest.mouseDClick(w.tree.viewport(),Qt.LeftButton,pos=spot)
        self.wait_for(lambda:not w.active)
        d = w.findChild(diff.DiffDialog,'local_diff')
        self.assertTrue(d and d.isVisible())
        self.assertIn('+啊',d.findChild(QPlainTextEdit).toPlainText())
        self.assertTrue(d.left.isVisible() and d.right.isVisible())
        self.assertEqual(d._text(),NEW)
        self.assertEqual(len(d.blocks),2)
        self.assertEqual(len(d.left.extraSelections()),2)
        self.assertEqual(len(d.right.extraSelections()),2)
        d.following.click()
        self.assertEqual(d.block,1)
        d.previous.click()
        d.restore.click()
        self.assertEqual(d._text(),NEW.replace('啊','第 2 行'))
        d.undo.click()
        self.assertEqual(d._text(),NEW)
        d.redo.click()
        d.edit.click()
        self.assertTrue(d.draft.isVisible())
        d.draft.moveCursor(diff.QTextCursor.End)
        d.draft.insertPlainText('：保留')
        d.compare.click()
        d.write.click()
        self.assertEqual(self.target.read_bytes(),encoded(NEW))
        self.assertFalse(d.close())
        self.assertTrue(d.isVisible())
        self.confirm.return_value=True
        w.plan = {'stale':'old'}
        d.write.click()
        self.wait_for(lambda:not w.active and not w.findChild(diff.DiffDialog,'local_diff'))
        self.warn.assert_not_called()
        self.assertIsNone(w.plan)
        self.assertIsNotNone(w.state)
        self.assertEqual(self.target.read_bytes(),encoded(NEW.replace('啊','第 2 行')+'：保留'))

    def test_preview_only_and_conflict_retains_draft(self):
        w = self.window()
        patch_text = self.open()[0]
        w.plan = {'batches':[[dict(path=FILE,patch=patch_text)]]}
        w.stack.setCurrentIndex(1)
        w.open_file(FILE,0)
        d = w.findChild(diff.DiffDialog,'local_diff')
        self.assertIsNone(d.doc)
        self.assertFalse(d.write.isVisible())
        d.original.click()
        self.assertTrue(d.raw.isVisible())
        d.close()
        self.app.processEvents()
        w.stack.setCurrentIndex(0)
        w.open_file(FILE,0)
        self.wait_for(lambda:not w.active)
        d = w.findChild(diff.DiffDialog,'local_diff')
        d.restore.click()
        self.target.write_bytes(b'a newer edit\n')
        self.confirm.return_value=True
        d.write.click()
        self.wait_for(lambda:not d.busy)
        self.warn.assert_called_once()
        self.assertTrue(d.isVisible())
        self.assertEqual(d._text(),NEW.replace('啊','第 2 行'))
        self.assertEqual(self.target.read_bytes(),b'a newer edit\n')
        d.close()


if __name__ == '__main__':
    unittest.main()
