"""Route-aware restricted review. Fixtures use local marker metadata, never a real account."""
import json
import os
from pathlib import Path
from types import SimpleNamespace
import stat
import tempfile
import unittest
from unittest.mock import patch

import review_policy as policy
import reviews
from test_review_policy import route, sample


class ToolDefaults(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.project = self.home / '工程'
        self.enterContext(patch.object(Path, 'home', return_value=self.home))
        self.enterContext(patch.dict(os.environ, {k:'' for k in policy._CONFIG_DIR.values()}))

    def marker(self, folder, *skills):
        for name in skills:
            file = folder / 'skills' / name / 'SKILL.md'
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text('DO_NOT_FORWARD_PRIVATE_SKILL_OR_RUN_COMMANDS', encoding='utf8')

    def mixed(self):
        plan = sample()
        plan['root'] = self.project
        plan['batches'][1][0]['path'] = '模块/2.py'
        plan['payloads'][1] = reviews.RULE+json.dumps(dict(rules=[], patches=plan['batches'][1]))
        return plan

    def test_one_applicable_tool_and_one_project_not_a_list_of_everything_installed(self):
        self.marker(self.home/'.agents', 'code-review', 'flutter-code-review')
        self.marker(self.project/'.agents', 'second-review')
        self.marker(self.project/'.orayui2', 'second-review')
        for tool in ['codex', 'qoder', 'workbuddy', 'claude', 'codebuddy']:
            self.marker(self.home/('.'+tool), 'open-code-review-delegate', 'open-code-review',
                        'code-review', 'flutter-code-review', 'receiving-code-review')
        with patch.object(Path, 'open', side_effect=AssertionError('must use marker metadata only')):
            for api in [*policy._TOOLS, *policy.CLIENTS]:
                with self.subTest(api=api):
                    rule = policy.resolve(api, True, project=self.project)
                    self.assertEqual(rule.project, ('second-review',))
                    self.assertEqual(rule.user, ('open-code-review-delegate',))
                    self.assertIn('按默认规范', rule.title)
                    self.assertIn('调用方', rule.instruction)
                    self.assertIn('50行', rule.instruction)
                    self.assertNotIn('flutter-code-review', rule.instruction)
                    self.assertNotIn('DO_NOT_FORWARD', rule.instruction)
                    self.assertNotIn(str(self.home), rule.instruction)

    def test_gateway_never_borrows_an_agent_or_launches_ocr_with_another_provider(self):
        self.marker(self.home/'.agents', 'code-review')
        self.marker(self.home/'.claude', 'flutter-code-review')
        self.marker(self.home/'.codex', 'open-code-review-delegate')
        for api in ['openai_responses','openai_chat','anthropic','gemini_native']:
            with self.subTest(api=api):
                rule = policy.resolve(api, True)
                self.assertIn('API 直连 · 无工具端技能', rule.title)
                self.assertEqual(rule.user, ('code-review',))
                self.assertIn('共享全局', rule.title)
                self.assertNotIn('open-code-review-delegate', rule.instruction)
        self.assertFalse(policy.resolve('other_desktop', True).user)
        self.marker(self.home/'.qoder', 'open-code-review', 'receiving-code-review')
        fallback = policy.resolve('qoder', False)
        self.assertEqual(fallback.user, ('code-review',))
        self.assertIn('共享全局', fallback.title)

    def test_configured_cli_directory_is_not_desktop_or_another_tools_setting(self):
        self.marker(self.home/'.qoder', 'code-review')
        self.marker(self.home/'other', 'open-code-review-delegate')
        with patch.dict(os.environ, QODER_CONFIG_DIR=str(self.home/'other')):
            self.assertEqual(policy.resolve('qoder', True).user, ('open-code-review-delegate',))
            self.assertEqual(policy.resolve('qoder_desktop', True).user, ('code-review',))
            self.assertFalse(policy.resolve('codex', True).user)

    def test_nonlocal_empty_reparse_and_not_applicable_are_skipped(self):
        self.marker(self.home/'.workbuddy', 'code-review', 'flutter-code-review')
        (self.home/'.workbuddy/skills/code-review/SKILL.md').write_bytes(b'')
        self.assertFalse(policy.resolve('workbuddy', False).user)
        with patch.object(Path, 'lstat', return_value=SimpleNamespace(
                st_mode=stat.S_IFDIR, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT)) as inspect:
            self.assertFalse(policy._installed(self.home/'.workbuddy', 'flutter-code-review'))
            inspect.assert_called_once()
        with patch.object(Path, 'lstat', side_effect=AssertionError('no UNC probe')):
            self.assertFalse(policy._installed(Path('//example.invalid/share/tool'), 'code-review'))

    def test_batch_language_and_preview_frozen_until_next_plan(self):
        self.marker(self.home/'.qoder', 'code-review', 'flutter-code-review')
        plan = self.mixed()
        api = 'qoder_desktop'
        expected = [policy.message(plan, api, i) for i in (0,1)]
        self.assertIn('flutter-code-review', expected[0])
        self.assertNotIn('flutter-code-review', expected[1])
        self.assertIn('code-review', expected[1])
        self.marker(self.home/'.qoder', 'open-code-review-delegate')
        job = policy.take_job(plan, [route(api)])
        for i, text in enumerate(expected):
            self.assertEqual(text, policy.message(job, api, i))
            self.assertEqual(policy.client_batch(job, api, text)[0], plan['batches'][i])
        self.assertIn('open-code-review-delegate', policy.message(self.mixed(), api, 0))

    def test_many_batches_resolve_only_once_per_distinct_language_profile(self):
        plan = self.mixed()
        plan['batches'] *= 500
        with patch.object(policy, 'resolve', wraps=policy.resolve) as resolve:
            job = policy.take_job(plan, [route('codex')])
            for i in range(1000):
                policy.profile(job, 'codex', i)
            self.assertEqual(resolve.call_count, 2)

    def test_actual_preview_shows_adaptation_and_switches_per_batch(self):
        os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
        from studio_theme import QApplication
        from change_browser import PreviewView
        app = QApplication.instance() or QApplication([])
        self.marker(self.home/'.workbuddy', 'code-review', 'flutter-code-review')
        plan = self.mixed()
        view = PreviewView(SimpleNamespace(preview_diff=lambda *_: None))
        self.addCleanup(view.close)
        for api, idx, marker in [('workbuddy_desktop',0,'flutter-code-review'),
                                 ('workbuddy',1,'全局：code-review'),
                                 ('openai_responses',0,'API 直连 · 无工具端技能')]:
            view.show_batch(plan, api, idx, False)
            app.processEvents()
            shown = view.toPlainText()
            self.assertIn(marker, shown)
            self.assertIn('本机 OCR', shown)
            self.assertNotIn('DO_NOT_FORWARD', shown)
            view.show_batch(plan, api, idx, True)
            self.assertEqual(view.toPlainText(), policy.message(plan, api, idx))


if __name__ == '__main__':
    unittest.main()
