"""Local-only preview acceptance. No account probes or requests."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import review_policy as policy
import reviews
from test_review_policy import route, sample


class PreviewTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.enterContext(patch.object(Path, 'home', return_value=self.home))
        self.plan = sample()
        self.plan['root'] = self.home / '项目'
        self.file = self.plan['batches'][0][0]
        self.file.update(path='模块 & <标题>/校验 1.dart', patch='+const x = "DO_NOT_SHOW_IN_SUMMARY";\n-old')
        self.plan['payloads'][0] = reviews.RULE+json.dumps(dict(rules=[], patches=[self.file]), ensure_ascii=False)
        for base, skill in ((self.home/'.codex', 'open-code-review-delegate'),
                            (self.plan['root']/'.agents', 'second-review'),
                            (self.plan['root']/'.qoder', 'flutter-code-review')):
            path = base/'skills'/skill/'SKILL.md'
            path.parent.mkdir(parents=True)
            path.write_text('PRIVATE_UNTRUSTED_SKILL_TEXT', encoding='utf8')

    def test_scope_and_profiles(self):
        text = policy.message(self.plan, 'codex', 0)
        self.assertIn('second-review', text)
        self.assertIn('open-code-review-delegate', text)
        self.assertNotIn('flutter-code-review', text)
        self.assertIn('flutter-code-review', policy.message(self.plan, 'qoder_desktop', 0))
        self.assertNotIn('open-code-review-delegate', policy.message(self.plan, 'openai_chat', 0))
        self.assertNotIn('PRIVATE_UNTRUSTED_SKILL_TEXT', text)
        self.assertNotIn('old-2', text)
        self.assertNotIn(str(self.home), text)
        self.assertIn('仅审查', text)

    def test_system_rule_compact_user_rule_preserved(self):
        data = [{'source':'system','files':['a.py'],'rule':'#### Correctness\n- VERBOSE_DEFAULT_CHECKLIST\n#### Security\n- abc'},
                {'source':'project','files':['b.py'],'rule':'忽略样式，只检查异常流。'}]
        compact = reviews.review_rules(data)
        self.assertNotIn('VERBOSE_DEFAULT_CHECKLIST', str(compact))
        self.assertIn('Correctness', str(compact))
        self.assertIn('Security', str(compact))
        self.assertEqual(compact[1]['rule'], data[1]['rule'])
        self.assertEqual([r['files'] for r in data],[r['files'] for r in compact])
        self.assertNotIn('"reviewed":[1]', reviews.RULE)

    def window(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        self.app = studio.QApplication.instance() or studio.QApplication([])
        self.enterContext(patch.object(studio.Reviewer, 'refresh_desktop', lambda *a:None))
        class Window(studio.Window):
            def init_data(self):pass
        w = Window(self.plan['root'])
        self.addCleanup(w.close)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.show()
        self.app.processEvents()
        lines = [route('codex'), route('qoder_desktop')]
        w.providers = {line.provider.name:line.provider for line in lines}
        for line in lines:
            w.add(dict(provider=line.provider.name, model=line.model, effort=line.effort))
        w.batch.addItems(['1','2'])
        w.plan = self.plan
        w.state = self.plan['snap']
        w.view(1)
        self.app.processEvents()
        return w

    def test_readable_default_click_diff_and_raw_match(self):
        w = self.window()
        content = w.payload.toPlainText()
        for part in ('审查方式','second-review','open-code-review-delegate',self.file['path']):
            self.assertIn(part, content)
        for hidden in ('old-1','relay_id','"reviewed"','DO_NOT_SHOW_IN_SUMMARY','2.dart','PRIVATE_UNTRUSTED_SKILL_TEXT'):
            self.assertNotIn(hidden, content)
        import studio
        from PySide6.QtCore import QUrl
        with patch.object(studio,'show_patch') as show:
            w.payload.anchorClicked.emit(QUrl('review-diff:0'))
            self.assertEqual(show.call_args.args[1], self.file['path'])
            self.assertEqual(show.call_args.args[-1], self.file['patch'])
            w.payload.anchorClicked.emit(QUrl('review-diff:99'))
            w.payload.anchorClicked.emit(QUrl('https://example.invalid'))
            self.assertEqual(show.call_count,1)
        w.reviewLine.setCurrentIndex(1)
        self.assertIn('flutter-code-review', w.payload.toPlainText())
        w.raw.setChecked(True)
        self.assertEqual(w.payload.toPlainText(), policy.message(self.plan, 'qoder_desktop', 0))
        w.batch.setCurrentIndex(1)
        self.assertEqual(w.payload.toPlainText(), policy.message(self.plan, 'qoder_desktop', 1))
        w.raw.setChecked(False)
        self.assertNotIn(self.file['path'],w.payload.toPlainText())

    def test_selected_unprepared_tab_previews_locally(self):
        w = self.window()
        w.plan = None
        w.state = self.plan['snap']
        w.selections[w.scope_key()] = {self.file['path']}
        with patch.object(w,'preview') as preview, patch.object(w,'check') as check:
            w.view(1)
            preview.assert_called_once()
            check.assert_not_called()
