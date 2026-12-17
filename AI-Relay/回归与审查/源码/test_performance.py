"""No user projects, real API calls, system-wide cursor moves or account state."""
import ctypes
import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import jobs
import reviews
import studio
from PySide6.QtCore import Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication


class ScanTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.status = '# branch.oid ' + '2'*40 + '\0# branch.head work\0'
        p = patch.object(jobs,'git',side_effect=lambda *args:self.status)
        p.start()
        self.addCleanup(p.stop)

    def test_gitlinks_come_from_git_not_directory_tests(self):
        self.status += ('1 .M S.M. 160000 160000 160000 c d includes/嵌套 库\0'
                        '1 .D N... 160000 000000 000000 c d removed\0'
                        '1 A. N... 000000 160000 160000 c d added\0'
                        '1 .M N... 100644 100644 100644 a b plain file.py\0'
                        '? new.py\0')
        with patch.object(Path,'open',side_effect=AssertionError('display opened a worktree file')):
            info = jobs.scan(self.root)
        self.assertNotIn('fingerprint',info)
        self.assertEqual(info['gitlinks'],['added','includes/嵌套 库','removed'])
        self.assertEqual(info['untracked'],['new.py'])
        self.assertEqual(info['files'],sorted(info['gitlinks']+['plain file.py','new.py']))

    def test_snapshot_keeps_original_digest_and_prevents_stale_dispatch(self):
        path = self.root/'same.py'
        path.write_bytes(b'print(1)\n')
        self.status += '? same.py\0'
        snap = jobs.snapshot(self.root)
        expected = hashlib.sha256(('work\0'+'2'*40).encode())
        expected.update(b'same.py\0'+hashlib.sha256(b'print(1)\n').digest())
        self.assertEqual(snap['fingerprint'],expected.hexdigest())
        plan = dict(root=self.root,snap=snap,batches=[[]],target=reviews.TARGETS[0])
        path.write_bytes(b'print(2)\n')
        self.assertNotEqual(jobs.snapshot(self.root)['fingerprint'],snap['fingerprint'])
        invoke = Mock(side_effect=AssertionError('sent stale content'))
        with self.assertRaisesRegex(ValueError,'代码已变化'):
            reviews.dispatch(plan,['fake'],reviewer=invoke)
        invoke.assert_not_called()

    def test_scan_never_hides_conflicts(self):
        self.status+='u 0\0'
        for read in (jobs.scan,jobs.snapshot):
            with self.assertRaisesRegex(ValueError,'冲突'):
                read(self.root)


class ChangeListTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])
        cls.app.setStyle('Fusion')
        cls.app.setStyleSheet(studio.STYLE)

    def setUp(self):
        p = patch.object(studio.Window,'init_data',lambda self:None)
        p.start()
        self.addCleanup(p.stop)
        w = self.w = studio.Window(Path.cwd())
        self.addCleanup(w.close)
        w.setAttribute(Qt.WA_DontShowOnScreen)
        w.resize(1210,830)
        w.show()
        w.state = dict(head='2'*40,branch='main')
        w.providers = {studio.CODEX:object()}
        w.review_dirs = {'libs/m','libs/m/inner/n'}
        self.rows = [('a.py','',0),('libs/m/a.py','',1),
                     ('libs/m/inner/n/a.py','+2',2),('libs/m/禁止.py','排除 · 规则',None)]
        w.fill_tree(self.rows)
        self.model = w.tree.model()
        self.drain()

    def drain(self):
        for _ in range(3):
            self.app.processEvents()

    def row(self,path):
        for i in range(self.model.rowCount()):
            idx=self.model.index(i,0)
            if idx.data(Qt.UserRole)==path:
                return idx
        self.fail('missing '+path)

    def double(self,path):
        widget = self.w.tree.viewport()
        pos = self.w.tree.visualRect(self.row(path)).center()
        QTest.mouseClick(widget,Qt.LeftButton,pos=pos)
        QTest.mouseDClick(widget,Qt.LeftButton,pos=pos)
        self.drain()

    def test_root_and_nested_checks_remain_combined(self):
        w=self.w
        self.double('libs/m')
        self.assertEqual(self.model.folder,'libs/m')
        self.assertFalse(self.model.setData(self.row('libs/m/禁止.py'),Qt.Checked,Qt.CheckStateRole))
        self.double('libs/m/inner/n')
        self.assertTrue(self.model.setData(self.row('libs/m/inner/n/a.py'),Qt.Checked,Qt.CheckStateRole))
        QTest.keyClick(w.tree,Qt.Key_Backspace)
        self.assertEqual(self.row('libs/m/inner/n').data(Qt.CheckStateRole),Qt.Checked)
        w.tree.home.click()
        self.assertEqual(self.row('libs/m').data(Qt.CheckStateRole),Qt.PartiallyChecked)
        self.model.setData(self.row('a.py'),Qt.Checked,Qt.CheckStateRole)
        self.assertEqual(w.selections[w.scope_key()],{'a.py','libs/m/inner/n/a.py'})
        self.double('libs/m')
        w.mark_files(True)
        self.assertEqual(w.selections[w.scope_key()],{'a.py','libs/m/a.py','libs/m/inner/n/a.py'})
        w.mark_files(False)
        self.assertEqual(w.selections[w.scope_key()],{'a.py'})
        w.tree.back.click()
        self.assertEqual(self.row('libs/m').data(Qt.CheckStateRole),Qt.Unchecked)
        self.assertEqual(self.row('a.py').data(Qt.CheckStateRole),Qt.Checked)

    def test_preview_change_clears_indices_and_keeps_navigation(self):
        w=self.w
        self.double('libs/m')
        w.mark_files(True)
        w.plan={'batches':[[]]}
        w.fill_tree(self.rows)
        self.assertEqual(self.model.folder,'libs/m')
        w.payload.setPlainText('old')
        self.model.setData(self.row('libs/m/a.py'),Qt.Unchecked,Qt.CheckStateRole)
        self.assertIsNone(w.plan)
        self.assertFalse(w.payload.toPlainText())
        self.double('libs/m/inner/n')
        self.assertIsNone(self.row('libs/m/inner/n/a.py').siblingAtColumn(2).data(Qt.UserRole))
        self.assertEqual(self.row('libs/m/inner/n/a.py').siblingAtColumn(2).data(),'')
        w.tree.up()
        self.assertTrue(self.row('libs/m/禁止.py').siblingAtColumn(2).data().startswith('排除'))

    def test_single_scope_and_refresh_pruning(self):
        w=self.w
        w.mark_files(True)
        w.review_dirs=set()
        w.fill_tree([('a.py','',0),('foo','排除 · 规则',None)])
        self.assertEqual(w.selections[w.scope_key()],{'a.py'})
        w.scope.blockSignals(True)
        w.scope.setCurrentIndex(1)
        w.scope.blockSignals(False)
        w.fill_tree([('b.py','',0)])
        self.assertEqual(w.selections[w.scope_key()],{'b.py'})
        w.mark_files(False)
        w.fill_tree([('b.py','',0)])
        self.assertEqual(w.selections[w.scope_key()],set())
        self.assertFalse(w.previewbtn.isEnabled())

    def test_directory_check_updates_descendants_not_siblings(self):
        self.model.setData(self.row('libs/m'),Qt.Checked,Qt.CheckStateRole)
        self.assertEqual(self.row('a.py').data(Qt.CheckStateRole),Qt.Unchecked)
        self.assertEqual(self.row('libs/m').data(Qt.CheckStateRole),Qt.Checked)
        self.assertEqual(len(self.model.chosen),2)
        self.w.tree.setCurrentIndex(self.row('libs/m'))
        QTest.keyClick(self.w.tree, Qt.Key_Return)
        self.assertEqual(self.model.folder,'libs/m')
        self.assertEqual(self.row('libs/m/a.py').data(Qt.CheckStateRole),Qt.Checked)

    def test_group_index_preserves_nearest_mount_exclusions_and_order(self):
        w=self.w
        child='库/模块/普通目录/嵌套'
        parent='库/模块'
        sibling='库/模块备份'
        w.review_dirs={parent,sibling,child}
        chosen=child+'/dir/b.py'
        excluded=child+'/dir/a.py'
        outside=sibling+'/b.py'
        near=parent+'/普通目录/top.py'
        root='库/模块没有分隔符/普通.py'
        rows=[(chosen,'+2',0),(excluded,'排除 · 本地规则',None),(outside,'',1),
              (near,'',2),(root,'',3)]
        w.fill_tree(rows)
        self.assertEqual(self.model.parents[child],parent)
        self.assertEqual([p for p,_,_ in self.model.rows],[parent,sibling,root])
        self.assertEqual(self.model.members,{parent:{near,chosen},sibling:{outside},child:{chosen}})
        w.tree.enter(parent)
        self.assertEqual([p for p,_,_ in self.model.rows],[child,near])
        w.tree.enter(child)
        self.assertEqual([p for p,_,_ in self.model.rows],[chosen,excluded])
        self.assertFalse(self.model.setData(self.row(excluded),Qt.Checked,Qt.CheckStateRole))
        w.mark_files(True)
        self.assertEqual(w.selections[w.scope_key()],{chosen})
        w.tree.enter('')
        self.assertEqual(self.row(parent).data(Qt.CheckStateRole),Qt.PartiallyChecked)
        self.assertEqual(self.row(sibling).data(Qt.CheckStateRole),Qt.Unchecked)

    def test_scroll_reuses_rows_without_changing_pixels(self):
        from PySide6.QtGui import QImage
        tree=self.w.tree
        self.w.review_dirs=set()
        self.w.fill_tree([(f'dir/{i}.py','',None) for i in range(100)])
        self.drain()
        self.assertTrue(tree.viewport().autoFillBackground())
        tree.verticalScrollBar().setValue(31)
        self.drain()
        def pixels():
            return tree.viewport().grab().toImage().convertToFormat(QImage.Format_ARGB32)
        for items in (None,self.rows[:1],[]):
            if items is not None:
                self.w.fill_tree(items)
                self.drain()
            before=pixels()
            tree.viewport().setAutoFillBackground(False)
            self.drain()
            self.assertEqual(before,pixels())
            tree.viewport().setAutoFillBackground(True)

    @unittest.skipUnless(getattr(studio,'win32gui',None), 'Windows title-bar emulation')
    def test_first_drag_move_escape_and_release(self):
        # Only emulated messages and a fake window handle. No real OS input.
        def msg(what,param):
            value=studio.MSG()
            value.hWnd=7
            value.message=what
            value.wParam=param
            return self.w.nativeEvent(b'windows_generic_MSG',ctypes.addressof(value))
        with patch.object(studio,'win32gui') as gui, patch.object(studio,'win32api') as api:
            gui.GetCapture.return_value=7
            gui.GetWindowRect.return_value=(10,20,100,200)
            gui.GetCursorPos.side_effect=[(40,50),(41,52),(40,50)]
            api.GetMonitorInfo.return_value={'Work':(0,0,1000,700)}
            self.assertEqual(msg(0xA1,2),(True,0))
            self.assertEqual(msg(0x200,1),(True,0))
            gui.SetWindowPos.assert_called_once_with(7,0,11,22,0,0,0x215)
            self.assertEqual(msg(0x100,27),(True,0))
            gui.SetWindowPos.assert_called_with(7,0,10,20,0,0,0x215)
            self.assertIsNone(self.w._drag)
            msg(0xA1,2)
            msg(0x202,0)
            self.assertIsNone(self.w._drag)
            self.assertEqual(gui.ReleaseCapture.call_count,2)


if __name__=='__main__':
    unittest.main()
