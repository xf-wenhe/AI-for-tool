"""Offline regression coverage: no real desktops, clipboard, accounts or provider calls."""
from contextlib import nullcontext
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import time
from types import SimpleNamespace as NS
import unittest
from unittest.mock import Mock, patch

import client_review as client


def route(api):
    return NS(provider=NS(api=api))


def answer(req):
    return json.dumps({'relay_id': req.tag, 'reviewed': [1], 'findings': []})


BATCH = [{'file': 1, 'path': 'demo.py'}]


class Collect(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.log = self.root / 'demo' / 'log.jsonl'
        self.log.parent.mkdir()
        self.enterContext(patch.object(client, 'WB', self.root))
        self.enterContext(patch.object(client, 'QDB', self.root / 'test.sqlite'))
        self.req = client.Request(route('workbuddy_desktop'), 'synthetic', BATCH)
        self.req.arm()

    def record(self, role, text, **fields):
        data = dict(fields, role=role, timestamp=int(time.time()*1000), status='completed',
                    content=[{'type': 'input_text' if role=='user' else 'output_text', 'text': text}])
        return json.dumps(data).encode() + b'\n'

    def append(self, *lines):
        with self.log.open('ab') as f:
            f.writelines(lines)
        self.req.workbuddy()

    def test_split_user_and_reply_before_tag(self):
        user = self.record('user', self.req.prompt)
        reply = self.record('assistant', answer(self.req))
        self.append(user[:40])
        self.append(user[40:], reply[:70])
        self.assertFalse(self.req.done.is_set())
        self.append(reply[70:])
        self.assertEqual(self.req.response['reviewed'], [1])

    def test_other_turn_with_long_metadata_clears_match(self):
        self.append(self.record('user', self.req.prompt),
                    self.record('user', 'other turn', metadata='x'*350),
                    self.record('assistant', answer(self.req)))
        self.assertFalse(self.req.done.is_set())

    def test_truncated_log_clears_match(self):
        self.append(self.record('user', self.req.prompt))
        self.log.write_bytes(self.record('assistant', answer(self.req)))
        self.req.workbuddy()
        self.assertFalse(self.req.done.is_set())

    def test_damaged_record_does_not_mask_later_reply(self):
        self.append(b'{broken '+self.req.tag.encode()+b'\n',
                    self.record('user', self.req.prompt), self.record('assistant', answer(self.req)))
        self.assertTrue(self.req.done.is_set())

    def test_qoder_bad_row_does_not_prevent_same_turn_result(self):
        req = client.Request(route('qoder_desktop'), 'synthetic', BATCH)
        req.arm()
        db = sqlite3.connect(client.QDB)
        self.addCleanup(db.close)
        db.execute('create table chat_sessions(session_id,deleted_at)')
        db.execute('insert into chat_sessions values (1,null)')
        db.execute('create table chat_session_messages(session_id,turn_id,role,payload_json,status,created_at)')
        def add(turn, role, body):
            db.execute('insert into chat_session_messages values (1,?,?,?,"completed",?)',
                       (turn,role,body,int(time.time()*1000)))
            db.commit()
        def body(text):
            return json.dumps({'parts':[{'type':'text','text':text}]})
        add(1, 'user', body(req.prompt))
        add(2, 'assistant', body(answer(req)))
        req.qoder()
        self.assertFalse(req.done.is_set())
        add(1, 'assistant', '{damaged '+req.tag)
        add(1, 'assistant', body(answer(req)))
        req.qoder()
        self.assertEqual(req.response['reviewed'], [1])

    def test_competing_or_late_answer_cannot_replace_cancellation(self):
        self.req.skip('已取消')
        self.assertFalse(self.req.submit(answer(self.req)))
        self.assertIsNone(self.req.response)

    def test_ambiguous_helper_result_never_offers_resend(self):
        manual = Mock()
        plan = {'payloads': ['synthetic'], 'batches': [BATCH]}
        reviewer = client.reviewer_for(plan, manual, automatic=True)
        with patch.dict(sys.modules, {'win32event': Mock()}), patch.object(client.subprocess, 'Popen') as launch:
            child = launch.return_value.__enter__.return_value
            child.returncode = 2
            child.communicate.return_value = (b'SUBMITTING\nCOMError\n', None)
            with patch.object(client.Request, 'wait', return_value='poll only'):
                result = reviewer(route('qoder_desktop'), 'synthetic', threading.Event())
            self.assertEqual(result, 'poll only')
            launch.assert_called_once()
            child.communicate.side_effect = OSError('lost pipe')
            with self.assertRaisesRegex(RuntimeError, '发送状态未知'):
                reviewer(route('qoder_desktop'), 'synthetic', threading.Event())
            manual.assert_not_called()

    def test_cancelled_before_manual_or_auto(self):
        cancel = threading.Event()
        cancel.set()
        plan = {'payloads': ['synthetic'], 'batches': [BATCH]}
        with patch.object(client, 'auto_send') as send:
            manual = Mock()
            for automatic in (True, False):
                reviewer = client.reviewer_for(plan, manual, automatic)
                with self.assertRaisesRegex(RuntimeError, '取消'):
                    reviewer(route('qoder_desktop'), 'synthetic', cancel)
            manual.assert_not_called()
            send.assert_not_called()

    def test_preflight_stop_restores_manual_fallback_only_once(self):
        plan = {'payloads': ['synthetic'], 'batches': [BATCH]}
        def receive(req):
            self.assertEqual(req.fallback, 'draft')
            req.submit(answer(req))
        manual = Mock(side_effect=receive)
        with patch.dict(sys.modules, {'win32event': Mock()}), patch.object(client.subprocess, 'Popen') as launch:
            child = launch.return_value.__enter__.return_value
            child.returncode = 2
            child.communicate.return_value = (b'draft\n', None)
            result = client.reviewer_for(plan, manual, True)(route('workbuddy_desktop'), 'synthetic', None)
            self.assertEqual(result['reviewed'], [1])
            manual.assert_called_once()
            launch.assert_called_once()

    def test_synthetic_both_desktops_end_to_end(self):
        plan = {'payloads': ['synthetic'], 'batches': [BATCH]}
        manual = Mock()
        dispatched = []
        def send(req, stop):
            dispatched.append(req.api)
            self.assertTrue(req.pending.is_set())
            self.assertFalse(req.submit(answer(self.req)))
            self.assertTrue(req.submit(answer(req)))
        with patch.object(client, 'auto_send', side_effect=send):
            reviewer = client.reviewer_for(plan, manual, automatic=True)
            for name in ('workbuddy_desktop', 'qoder_desktop'):
                self.assertEqual(reviewer(route(name), 'synthetic', threading.Event())['reviewed'], [1])
        self.assertEqual(dispatched, ['workbuddy_desktop', 'qoder_desktop'])
        manual.assert_not_called()


class Stale(Exception):
    pass


class Composer(unittest.TestCase):
    """Load UIA bindings as fakes even on Windows; exercise the actual submit gate."""
    def setUp(self):
        fake = {k: Mock() for k in ('win32api','win32gui','win32process','win32event',
                                    'win32clipboard','uiautomation')}
        fake['comtypes'] = NS(COMError=Stale)
        spec = importlib.util.spec_from_file_location('fake_helper', Path(__file__).with_name('desktop_send.py'))
        self.d = d = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, fake), patch.object(sys, 'path', sys.path[:]), \
                patch.dict(os.environ, LOCALAPPDATA='test'):
            spec.loader.exec_module(d)
        d.time = NS(sleep=lambda _:None, monotonic=time.monotonic)
        d.prepare_window = Mock(return_value=('window', 42))
        d.check_foreground = Mock()
        d.win32api.GetAsyncKeyState.return_value = 0
        d.clip.GetClipboardSequenceNumber.return_value = 5
        self.edit = NS(HasKeyboardFocus=True, text='')
        self.action = Mock()
        self.button = Mock()
        self.button.GetInvokePattern.return_value = self.action
        d.new_editor = Mock(return_value=self.edit)
        d.value = lambda e:e.text
        d.composer = Mock(return_value=self.edit)
        d.send_button = Mock(return_value=self.button)
        def clipboard(s):
            self.chunk = s
            return nullcontext(5)
        def paste(*a, **kw):
            self.edit.text += self.chunk
        d.clipboard = clipboard
        d.u.SendKeys.side_effect = paste
        self.marker = self.enterContext(patch('sys.stdout', new_callable=io.StringIO))

    def issue(self, api='qoder_desktop', suffix=''):
        self.d.issue(api, 'relay_f0 synthetic'+suffix, 'relay_f0')

    def test_stale_query_reacquires_only_read_side(self):
        self.d.send_button.side_effect = [Stale(), self.button]
        self.issue()
        self.d.u.SendKeys.assert_called_once()
        self.action.Invoke.assert_called_once()

    def test_workbuddy_chunking(self):
        self.issue('workbuddy_desktop', '中文'*5600)
        self.assertEqual(self.edit.text, 'relay_f0 synthetic'+'中文'*5600)
        self.assertEqual(self.d.u.SendKeys.call_count, 7)
        self.action.Invoke.assert_called_once()

    def test_post_lookup_focus_change_stops_before_submit(self):
        def lookup():
            self.edit.HasKeyboardFocus = False
            return self.action
        self.button.GetInvokePattern.side_effect = lookup
        with self.assertRaises(self.d.Stopped):
            self.issue()
        self.action.Invoke.assert_not_called()

    def test_uncertain_click_never_retried(self):
        self.action.Invoke.side_effect = Stale()
        with self.assertRaises(Stale):
            self.issue()
        self.assertIn('SUBMITTING', self.marker.getvalue())
        self.action.Invoke.assert_called_once()

    def test_existing_draft_aborts_before_paste(self):
        self.edit.text = 'original draft'
        with self.assertRaises(self.d.Stopped):
            self.issue()
        self.d.u.SendKeys.assert_not_called()
        self.action.Invoke.assert_not_called()


if __name__=='__main__':
    unittest.main()
