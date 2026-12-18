"""Synthetic Windows/offscreen Qt pixel and content equivalence against full-row highlighting."""
import os
os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
import unittest
from unittest.mock import patch
from diff_editor import _pane, _ComparePane
from PySide6.QtCore import Qt
from PySide6.QtGui import QColor,QTextCursor,QTextFormat
from PySide6.QtWidgets import QApplication,QTextEdit


class ViewportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app=QApplication.instance() or QApplication([])
    def test_scrolling_zoom_selection_and_resize_keep_every_visible_mark(self):
        from studio_theme import STYLE
        prior=self.app.styleSheet()
        self.addCleanup(self.app.setStyleSheet,prior)
        self.app.setStyleSheet(STYLE)
        pane=_pane('diff',colors=('#ffeded','#ffceca','#942a2d'))
        pane.setAttribute(Qt.WA_DontShowOnScreen);pane.resize(410,343);pane.show()
        self.addCleanup(pane.close)
        rows=tuple((f'row {i}: example',i%19 < 16) for i in range(1440))
        full='\n'.join(r[0] for r in rows)
        pane.setPlainText(full);pane.marks(rows,1190,1290)
        def events():
            for _ in range(3):self.app.processEvents()
        for target,height,zoom in [(0,343,0),(903,117,0),(1208,600,2),(1439,343,-2),(0,343,0)]:
            with self.subTest(target=target,height=height):
                pane.resize(410,height);pane.zoomIn(zoom);pane.verticalScrollBar().setValue(target);events()
                got=pane.viewport().grab().toImage().copy()
                self.assertFalse(got.isNull())
                self.assertLess(len(pane.extraSelections()),80)
                with patch.object(_ComparePane,'_decorate',lambda self:None):
                    # Reproduce the previous complete-document ExtraSelection renderer.
                    all_marks=[]
                    for i,r in enumerate(rows):
                        if r[-1]:
                            mark=QTextEdit.ExtraSelection()
                            mark.cursor=QTextCursor(pane.document().findBlockByNumber(i))
                            mark.format.setProperty(QTextFormat.FullWidthSelection,True)
                            mark.format.setBackground(QColor('#ffceca' if 1190<=i<1290 else '#ffeded'))
                            mark.format.setForeground(QColor('#942a2d'))
                            all_marks.append(mark)
                    pane.setExtraSelections(all_marks);events()
                    self.assertEqual(got,pane.viewport().grab().toImage())
                pane._window=None
                pane._decorate()
                self.assertEqual(pane.toPlainText(),full)
        # Replacing the full document must not let a stale cursor color the wrong line.
        pane.marks((),-1,-1);pane.setPlainText('direct edit');events()
        self.assertEqual(pane.extraSelections(),[])
if __name__=='__main__':unittest.main()
