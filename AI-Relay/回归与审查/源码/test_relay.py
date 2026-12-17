"""Local acceptance tests. No provider calls or business repository changes."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import jobs
import regression as reg
import reviews as rev

FILE = 'test/unit_test.dart'


def events(fail=False, skip=False):
    rows = [dict(type='suite', suite=dict(id=1, path=FILE)),
            dict(type='testStart', test=dict(id=2, suiteID=1, name='sum'))]
    if fail:
        rows.append(dict(type='error', testID=2, error='expected 6'))
    rows += [dict(type='testDone', testID=2, result='failure' if fail else 'success', skipped=skip),
             dict(type='done', success=not fail)]
    return '\n'.join(map(json.dumps, rows))


def review(model, prompt, cancel):
    severity = 'critical' if model == 'Codex' else 'high'
    return dict(reviewed=[1], findings=[dict(file=1, start_line=1, category='bug',
                severity=severity, content=model+' division by zero')])


class LocalTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / 'demo'
        self.root.mkdir()
        storage = patch.object(jobs, 'HOME', Path(tmp.name) / 'reports')
        storage.start()
        self.addCleanup(storage.stop)
        def git(*args):
            subprocess.run(['git', '-C', str(self.root), *args], check=True, capture_output=True)
        git('init','-q')
        self.src = self.root / 'unit.dart'
        self.src.write_text('int get value => 10;\n')
        (self.root/'pubspec.yaml').touch()
        (self.root/'.dart_tool').mkdir()
        (self.root/'.dart_tool/package_config.json').write_text('{}')
        (self.root/'test').mkdir()
        (self.root/FILE).touch()
        git('add','.')
        git('-c','user.name=Demo','-c','user.email=demo@example.invalid','commit','-qm','test')
        self.src.write_text('int get value => 10 ~/ 0;\n')

    def test_missing_skipped_failed(self):
        self.assertEqual(reg.parse(events(skip=True), [FILE])['skipped'], 1)
        self.assertEqual(reg.parse(events(True), [FILE])['failures'][0]['path'], FILE)
        self.assertEqual(reg.parse('', [FILE])['missing'], [FILE])

    def test_failure_rerun(self):
        with patch.object(reg, 'run', return_value=(1, events(True), '')):
            text, _ = reg.regression(self.root, reg.SUITES[0])
            self.assertIn('失败 1', text)
        with patch.object(reg, 'run', return_value=(0, events(), '')):
            text, _ = reg.regression(self.root, reg.SUITES[4])
            self.assertIn('回归通过', text)
            self.assertIn('新增失败 0', text)

    def test_stale_test(self):
        def change(*a, **kw):
            self.src.write_text('int get value => 2;\n')
            return 0, events(), ''
        with patch.object(reg, 'run', side_effect=change):
            text, _ = reg.regression(self.root, reg.SUITES[0])
            self.assertIn('已过期',text)

    def test_selected_only(self):
        (self.root/'omitted.dart').write_text('int omittedMarker = 500;\n')
        old=dict(id='omitted-id',state='待核实',path='omitted.dart',content='HIDDEN_REVIEW',start_line=1)
        with patch.object(rev,'latest',return_value=[old]):
            plan=rev.prepare(self.root,rev.TARGETS[0],selected={'unit.dart'})
        self.assertEqual([p['path'] for batch in plan['batches'] for p in batch],['unit.dart'])
        self.assertTrue(any(f['path']=='omitted.dart' and '未勾选' in f['reason']
                            for f in plan['preview']['excluded_files']))
        for text in ('omitted.dart','omittedMarker','HIDDEN_REVIEW'):
            self.assertNotIn(text,''.join(plan['payloads']))
        with self.assertRaises(ValueError):
            rev.prepare(self.root,rev.TARGETS[0],selected=set())
        with self.assertRaises(ValueError):
            rev.prepare(self.root,rev.TARGETS[0],selected={'gone.dart'})

    def test_selected_commit(self):
        plan=rev.prepare(self.root,rev.TARGETS[1],selected={'unit.dart'})
        self.assertEqual([p['path'] for batch in plan['batches'] for p in batch],['unit.dart'])
        self.assertNotIn(FILE,''.join(plan['payloads']))
        self.assertNotIn('10 ~/ 0',''.join(plan['payloads']))

    def test_changed_after_preview(self):
        plan = rev.prepare(self.root, rev.TARGETS[0])
        self.src.write_text('unrelated\n')
        with self.assertRaisesRegex(ValueError,'代码已变化'):
            rev.dispatch(plan, rev.MODELS, reviewer=review)

    def test_merge_and_verification(self):
        plan = rev.prepare(self.root, rev.TARGETS[0])
        text, out = rev.dispatch(plan, rev.MODELS, reviewer=review)
        data = json.loads((out/'result.json').read_text(encoding='utf8'))
        self.assertTrue(data['complete'])
        self.assertEqual(len(data['issues']), 1)
        issue = data['issues'][0]
        self.assertEqual(issue['severity'], 'critical')
        self.assertEqual(len(issue['sources']), 2)
        self.src.write_text('int get value => 5;\n')
        def verify(model, prompt, cancel):
            self.assertIn(issue['id'], prompt)
            return dict(reviewed=[1], findings=[], checks=[dict(id=issue['id'],status='fixed',evidence='constant')])
        plan = rev.prepare(self.root, rev.TARGETS[0])
        text, _ = rev.dispatch(plan, rev.MODELS, reviewer=verify)
        self.assertIn('已复验修复', text)

    def test_failure_is_not_pass(self):
        def fail(m,p,c):
            if m == 'Claude':
                raise RuntimeError('offline')
            return dict(reviewed=[1],findings=[])
        plan = rev.prepare(self.root, rev.TARGETS[0])
        text, _ = rev.dispatch(plan, rev.MODELS, reviewer=fail)
        self.assertIn('覆盖不完整', text)
        self.assertIn('offline', text)

    def test_secret_block(self):
        self.src.write_text('const api_key = "dummy-placeholder-value";\n')
        plan = rev.prepare(self.root, rev.TARGETS[0])
        self.assertEqual(plan['payloads'], [])

    def test_watch_stable_change(self):
        import tkinter as tk
        from workbench import Bench
        win = tk.Tk()
        win.withdraw()
        self.addCleanup(win.destroy)
        w = Bench(win, self.root)
        w.watch.set(True)
        with patch.object(w, 'test') as run:
            for state in ['a','a','a','b','c','c','c']:
                w.events.put(('watch',state))
                w.poll()
            self.assertEqual(run.call_count,2)


if __name__ == '__main__':
    unittest.main()
