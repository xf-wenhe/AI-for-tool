"""Synthetic desktop reader tests. Never write the system clipboard or open an account."""
import os
import unittest
from pathlib import Path
from unittest.mock import patch
os.environ.setdefault('QT_QPA_PLATFORM','offscreen')

from studio_theme import QApplication, Qt, STYLE
from PySide6.QtGui import QFontDatabase, QPalette, QColor
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QPlainTextEdit
from readable_text import ReadingPane, _DARK, spans, pages
from review_results import ReviewResults

LINE = ('P0  待核实  #153fe5acf2  组件/metrics/src/界面.dart:2  correctness\n'
        'WorkBuddy · 本地 / DeepSeek / 高频  回报 deepseek  P1  触发条件：关闭面板。影响：重启。修复建议：先停止。\n\n')


class ReaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])
        if os.name == 'nt':
            for fn in ('msyh.ttc','msyhbd.ttc','segoeui.ttf','consola.ttf'):
                QFontDatabase.addApplicationFont(str(Path(os.environ['WINDIR'])/'Fonts'/fn))
        cls.app.setStyle('Fusion')
        cls.app.setStyleSheet(STYLE)

    def drain(self):
        for _ in range(4):
            self.app.processEvents()

    def setUp(self):
        self.board = ReviewResults(QPlainTextEdit())
        self.board.resize(640, 270)
        self.board.setAttribute(Qt.WA_DontShowOnScreen, self.app.platformName() != "offscreen")
        self.board.show()
        self.board.activateWindow()
        self.addCleanup(self.board.close)
        self.pane = self.board.raw
        self.drain()

    def raw(self, text):
        self.board.key = (None,text)
        self.board.setCurrentIndex(1)
        self.pane.clear()
        self.board.select(3)
        self.drain()

    def test_path_colors_and_formatted_non_html(self):
        path = '组件/子项目 1/📕 目录/源文件.dart:17'
        text = '问题与复验跟踪\nP0  待核实  #114be4  '+path+'  bug\n'+LINE+'<script>literal</script>'
        self.raw(text)
        painted = self.pane.editor.extraSelections()
        self.assertTrue(any(item.cursor.selectedText()==path and not item.format.isAnchor()
                            for item in painted))
        self.assertTrue(all(not item.format.isAnchor() for item in painted))
        self.assertIn('<script>', self.pane.editor.toPlainText())
        kinds = {k for s in text.splitlines() for a,b,k in spans(s)}
        self.assertTrue({'title','P0','P1','file','note','source'} <= kinds)
        for p in (r'D:\项目\源代码\测试.cpp:82', 'src/组件/路径.ts:2:10', 'README.md'):
            self.assertIn((0,len(p),'file'), list(spans(p)))

    def test_exact_full_copy_long_single_line_and_reset(self):
        raw = ('🧪\r\nA\u00a0B\u2029C\u2028D\r\n' + '长文本<&>abc123'*25000 + '\n')
        self.raw(raw)
        self.assertGreater(len(self.pane.offsets),2)
        self.assertLess(self.pane.editor.document().characterCount(),9000)
        self.pane.forward.click()
        self.assertEqual(self.pane.page,1)
        with patch('readable_text.QApplication.clipboard') as clipboard:
            self.pane.copy.click()
            clipboard.return_value.setText.assert_called_once()
            self.assertEqual(clipboard.return_value.setText.call_args.args[0].encode(),raw.encode())
        self.assertEqual(self.pane.toPlainText(),raw)
        self.board.show_report(None,'旧报告')
        self.assertFalse(self.pane.toPlainText())
        self.assertFalse(self.pane.copy.isEnabled())
        self.assertEqual(self.board.legacy.toPlainText(),'旧报告')

    def test_search_navigation_utf16_crlf_and_page_edge(self):
        raw = 'A'*8190+'定位🌏目标'+ 'B'*68000+'\r\n🎄定位🌏目标'
        self.raw(raw)
        p = self.pane
        self.assertEqual(pages(raw)[1],8192)
        p.editor.setFocus()
        self.drain()
        QTest.keyClick(p.editor,Qt.Key_F,Qt.ControlModifier)
        self.drain()
        self.assertTrue(p.query.hasFocus())
        p.query.setText('定位🌏目标')
        QTest.keyClick(p.query,Qt.Key_Return)
        self.assertEqual(p.hit,8190)
        self.assertEqual(p.editor.textCursor().selectedText(),p.query.text())
        QTest.keyClick(p.query,Qt.Key_Return)
        self.assertEqual(p.hit,raw.rfind(p.query.text()))
        self.assertEqual(p.editor.textCursor().selectedText(),p.query.text())
        QTest.keyClick(p.query,Qt.Key_Return,Qt.ShiftModifier)
        self.assertEqual(p.hit,8190)
        p.query.setText('不存在的词')
        QTest.keyClick(p.query,Qt.Key_Return)
        self.assertTrue(p.no_match.isVisible())
        QTest.keyClick(p.query,Qt.Key_Escape)
        self.assertTrue(p.editor.hasFocus())
        self.assertFalse(p.no_match.isVisible())

    def test_rapid_replacement_250_then_50k_lines(self):
        for i in range(250):
            self.raw(LINE*(i%50+1))
            self.assertTrue(self.pane.editor.extraSelections())
        raw = LINE*16667+'最后一条'
        self.raw(raw)
        self.pane.query.setText('最后一条')
        self.pane.next.click()
        self.assertEqual(self.pane.editor.textCursor().selectedText(),'最后一条')
        self.assertEqual(self.pane.page,len(self.pane.offsets)-1)

    def test_dark_reader_and_short_multi_line(self):
        palette=QPalette(self.app.palette())
        palette.setColor(QPalette.Window,QColor('#272839'))
        with patch('readable_text.QApplication.palette',return_value=palette):
            pane=ReadingPane('审查原文')
        pane.setAttribute(Qt.WA_DontShowOnScreen)
        pane.resize(650,240)
        pane.show()
        self.addCleanup(pane.close)
        pane.setPlainText(LINE*160)
        self.drain()
        self.assertEqual(pane.offsets,[0])
        self.assertIs(pane.tones,_DARK)
        self.assertGreater(len(pane.editor.extraSelections()),0)
        self.assertEqual(pane.editor.horizontalScrollBar().maximum(),0)
        if os.getenv('AI_RELAY_READER_QA'):
            self.assertTrue(pane.grab().save(str(Path(os.environ['AI_RELAY_READER_QA'])/'dark.png')))


if __name__=='__main__':
    unittest.main()
