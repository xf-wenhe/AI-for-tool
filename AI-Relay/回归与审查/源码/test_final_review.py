"""Independent review: no real profiles, clipboard, repositories or providers."""
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import client_review as client
import diff_editor as diff
from jobs import git, scan
from test_desktop_roundtrip import BATCH, route
from test_review_scope import init, commit
from test_workbuddy_receipts import row, result


class FinalReview(unittest.TestCase):
    def test_workbuddy_error_never_counts_as_coverage(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(client, 'WB', Path(folder)):
            root = Path(folder) / 'fixture'
            root.mkdir()
            for n, state in enumerate(('failed', 'error', 'cancelled', 'canceled', 'ERROR')):
                with self.subTest(state=state):
                    req = client.Request(route('workbuddy_desktop'), 'local', BATCH)
                    req.arm()
                    # Valid-looking placeholder results must not erase the explicit failure.
                    data = result(req, status=state, error='hidden_demo', findings=[])
                    path = root / f'{n}.jsonl'
                    path.write_bytes(row(req) + row(req, data, turn='wrong') +
                                     row(req, data, status='streaming') + row(req, data, kind='reasoning'))
                    req.workbuddy()
                    self.assertFalse(req.done.is_set())
                    with path.open('ab') as f:
                        f.write(row(req, data))
                    req.workbuddy()
                    self.assertTrue(req.done.is_set())
                    self.assertIsNone(req.response)
                    self.assertIn('取消' if state.startswith('cancel') else '失败', req.error)
                    self.assertNotIn('hidden_demo', req.error)
                    with self.assertRaises(RuntimeError):
                        req.wait(threading.Event())

    def test_workbuddy_progress_then_completed(self):
        req = client.Request(route('workbuddy_desktop'), 'local', BATCH)
        req.arm()
        for status in ('pending', 'in_progress', 'streaming'):
            self.assertFalse(req.submit(json.dumps(result(req,status=status)), final=True))
        self.assertFalse(req.done.is_set())
        self.assertTrue(req.submit(json.dumps(result(req,status='completed')), final=True))
        self.assertEqual(req.response['impact'], ['无法编译'])

    def test_reserved_qt_markers_are_readonly_with_index_and_raw_bytes_preserved(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1'):
            root = Path(folder).resolve() / '标记'
            init(root)
            file = root / 'main.py'
            file.write_bytes(b'\xef\xbb\xbfA\r\nB\r\n')
            commit(root, 'fixture')
            before = git(root, 'ls-files', '-s', '-z')
            for marker in ('\ufdd0','\ufdd1'):
                with self.subTest(marker=ascii(marker)):
                    raw = ('\ufeffA'+marker+'B\r\n改动\r\n').encode()
                    file.write_bytes(raw)
                    _, document, reason = diff.inspect_change(root,scan(root),file.name)
                    self.assertIsNone(document)
                    self.assertIn('只读', reason)
                    self.assertEqual(file.read_bytes(),raw)
                    self.assertEqual(git(root, 'ls-files', '-s', '-z'),before)
                    self.assertFalse(diff._plain('x'+marker+'y'))
