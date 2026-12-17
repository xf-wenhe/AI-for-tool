"""QTest click through the real OCR summary into a live, exact Dart child file."""
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

os.environ.setdefault('QT_QPA_PLATFORM','offscreen')

import studio
import diff_editor as diff
import jobs
from jobs import git
from test_review_scope import init, commit, write
from PySide6.QtCore import QPoint, QTimer, Qt
from PySide6.QtGui import QTextCursor
from PySide6.QtWidgets import QApplication, QMessageBox
from PySide6.QtTest import QTest


MODULE = 'deps/测试模块'
FILE = 'lib/example.dart'
REL = f'{MODULE}/{FILE}'
PURE = 'class Sample {\n  String title = "第一行";\n}\n' + '\n'.join(f'// Indexed {x}' for x in range(8)) + '\n'
NEW = PURE.replace('class Sample {','class Sample {\n  void test123() {}').replace('// Indexed 7','// Second change')
BOM_CRLF = lambda s:b'\xef\xbb\xbf'+s.replace('\n','\r\n').encode('utf8')
NATIVE_ASK = diff._ask


class PreviewLiveTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base=Path(tmp.name).resolve()
        self.root=self.base/'示例 repo'
        self.sub=self.root/MODULE
        self.file=self.sub/FILE
        self.enterContext(patch.dict(os.environ,GIT_CONFIG_GLOBAL=os.devnull,GIT_CONFIG_NOSYSTEM='1'))
        self.enterContext(patch.object(jobs,'HOME',self.base/'reports'))
        self.enterContext(patch.object(Path,'home',return_value=self.base))
        self.enterContext(patch.object(studio,'SETTINGS',self.base/'settings.json'))
        self.enterContext(patch.object(studio.Reviewer,'refresh_desktop'))
        self.route=studio.Provider('Fixture','codex','https://example.invalid',{'fixture':(studio.DEFAULT,)})
        self.enterContext(patch.object(studio,'discover_providers',return_value={'Fixture':self.route}))
        self.confirm=self.enterContext(patch.object(diff,'_ask',return_value=False))
        self.warn=self.enterContext(patch.object(QMessageBox,'warning'))
        self.network=self.enterContext(patch('reviews.routed_call',side_effect=AssertionError('no network in fixture')))
        init(self.root)
        init(self.sub)
        self.file.parent.mkdir()
        self.file.write_bytes(BOM_CRLF(PURE))
        write(self.root,'.gitmodules','[submodule "dart"]\n\tpath = '+MODULE+'\n\turl = ../dart')
        commit(self.sub,'Dart baseline')
        commit(self.root,'track synthetic child')
        self.app=QApplication.instance() or QApplication([])
        self.app.setStyle('Fusion')
        self.app.setStyleSheet(studio.STYLE)

    def start(self,recent=False,added=False):
        if added:
            self.file=self.file.parent/'new.dart'
        self.file.write_bytes(BOM_CRLF(NEW))
        if recent:
            commit(self.sub,'historical edit')
            commit(self.root,'pin historical child')
            self.file.write_bytes(BOM_CRLF('live disk unrelated\n'))
        self.w=studio.Window(self.root)
        self.addCleanup(self.w.close)
        self.w.setAttribute(Qt.WA_DontShowOnScreen)
        self.w.show()
        self.wait(lambda:self.w.state is not None and not self.w.active)
        if recent:
            self.w.scope.setCurrentIndex(1)
        path=REL if not added else f'{MODULE}/lib/new.dart'
        self.w.selections[self.w.scope_key()]={path}
        self.w.views[1].click()
        self.wait(lambda:self.w.plan is not None and self.w.stack.currentIndex()==1 and not self.w.active)
        self.plan=self.w.plan
        self.assertCountEqual([x['path'] for batch in self.plan['batches'] for x in batch],[path])

    def wait(self,check):
        limit=time.monotonic()+60
        while time.monotonic()<limit:
            self.app.processEvents()
            if check():
                return
            time.sleep(.012)
        self.fail(self.w.msg.text())

    def summary_click(self):
        summary=self.w.payload.summary
        anchor=summary.document().find('查看差异')
        self.assertFalse(anchor.isNull(),summary.toPlainText())
        anchor.setPosition(anchor.selectionStart()+1)
        summary.setTextCursor(anchor)
        summary.ensureCursorVisible()
        self.app.processEvents()
        pt=summary.cursorRect(anchor).center()+QPoint(2,0)
        self.assertEqual(summary.anchorAt(pt),'review-diff:0')
        QTest.mouseClick(summary.viewport(),Qt.LeftButton,pos=pt)
        d=self.w.findChild(diff.DiffDialog,'local_diff')
        self.assertTrue(d and d.isVisible())
        return d

    def launch_editor(self,d):
        control=getattr(d,'live',None)
        self.assertTrue(control and control.isVisible(),d.status.text())
        QTest.mouseClick(control,Qt.LeftButton)
        self.wait(lambda:not d.busy)
        return d

    def test_live_preview_click_choice_right_and_left_no_index_write(self):
        self.start()
        d=self.summary_click()
        original=self.plan['batches'][0][0]['patch']
        self.assertIsNone(d.doc)
        self.assertIn('test123()',d.raw.toPlainText())
        self.assertEqual(self.file.read_bytes(),BOM_CRLF(NEW))
        index=git(self.sub,'ls-files','--stage')
        self.launch_editor(d)
        self.assertIsNotNone(d.doc,d.status.text())
        self.assertTrue(d.restore.isVisible() and d.keep.isVisible() and d.edit.isVisible())
        self.assertEqual(d.doc.patch,original)
        self.assertEqual(len(d.blocks),2)
        self.assertFalse(d.write.isEnabled())
        d.restore.click()
        self.assertNotIn('test123()',d._text())
        self.assertIn('Second change',d._text())
        d.keep.click()
        self.assertEqual(d._text(),NEW)
        d.undo.click()
        self.assertNotIn('test123()',d._text())
        d.redo.click()
        self.assertEqual(d._text(),NEW)
        d.restore.click()
        d.edit.click()
        d.draft.moveCursor(QTextCursor.End)
        d.draft.insertPlainText('// 用户草稿\n')
        d.compare.click()
        self.assertFalse(d.keep.isEnabled() or d.restore.isEnabled())
        d.original.click()
        self.assertIn('test123()',d.raw.toPlainText())
        self.assertNotIn('用户草稿',d.raw.toPlainText())
        d.write.click()
        self.assertEqual(self.file.read_bytes(),BOM_CRLF(NEW))
        self.confirm.return_value=True
        d.write.click()
        self.wait(lambda:not self.w.active and not self.w.findChild(diff.DiffDialog,'local_diff'))
        expected=NEW.replace('  void test123() {}\n','')+'// 用户草稿\n'
        self.assertEqual(self.file.read_bytes(),BOM_CRLF(expected))
        self.assertEqual(index,git(self.sub,'ls-files','--stage'))
        self.assertIsNone(self.w.plan)
        self.warn.assert_not_called()
        self.network.assert_not_called()

    def test_real_confirmation_no_then_yes(self):
        self.start()
        d=self.launch_editor(self.summary_click())
        d.restore.click()
        seen=[]
        def choose(answer):
            box=next((w for w in self.app.topLevelWidgets()
                      if isinstance(w,QMessageBox) and w.parent() is d and w.isVisible()),None)
            if not box:
                d.reject()
                return
            seen.append((box.defaultButton().text(),box.text()))
            box.button(answer).click()
        with patch.object(diff,'_ask',NATIVE_ASK):
            QTimer.singleShot(100,lambda:choose(QMessageBox.No))
            d.write.click()
            self.assertEqual(self.file.read_bytes(),BOM_CRLF(NEW))
            QTimer.singleShot(100,lambda:choose(QMessageBox.Yes))
            d.write.click()
        self.wait(lambda:not self.w.active and not self.w.findChild(diff.DiffDialog,'local_diff'))
        self.assertEqual(len(seen),2)
        self.assertTrue(all(label=='返回' and REL in text and '不变' in text for label,text in seen))
        self.assertNotIn(b'test123()',self.file.read_bytes())
        self.warn.assert_not_called()

    def test_changed_disk_while_preview_opened_keeps_snapshot_readonly(self):
        self.start()
        d=self.summary_click()
        self.file.write_bytes(BOM_CRLF('another process edit\n'))
        self.launch_editor(d)
        self.assertIsNone(d.doc)
        self.assertIn('重新生成预览',d.status.text())
        self.assertIn('test123()',d.raw.toPlainText())
        self.assertFalse(d.write.isVisible())
        self.assertEqual(self.file.read_bytes(),BOM_CRLF('another process edit\n'))
        d.close()

    def test_selection_rechecked_before_live_transition(self):
        self.start()
        d=self.summary_click()
        self.w.selections[self.w.scope_key()].clear()
        self.launch_editor(d)
        self.assertIsNone(d.doc)
        self.assertIn('文件选择已变化',d.status.text())
        self.assertEqual(self.file.read_bytes(),BOM_CRLF(NEW))
        self.assertFalse(d.write.isVisible())
        d.close()

    def test_historical_snapshot_no_editor_even_if_disk_modified(self):
        self.start(recent=True)
        d=self.summary_click()
        self.assertIsNone(d.doc)
        self.assertFalse(d.live.isVisible())
        self.assertIn('test123()',d.raw.toPlainText())
        self.assertNotIn('unrelated',d.raw.toPlainText())
        self.assertFalse(d.write.isVisible())
        d.close()

    def test_added_file_stays_readonly(self):
        self.start(added=True)
        d=self.summary_click()
        self.assertIsNone(d.doc)
        self.assertFalse(d.live.isVisible())
        self.assertIn('新增',d.status.text())
        d.close()


if __name__=='__main__':
    unittest.main()
