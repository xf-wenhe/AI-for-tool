"""Offline model metadata and Qt reviewer tests. No real profiles, CLI calls or requests."""
import os
import sqlite3
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from unittest.mock import patch

from client_models import Snapshot, read_snapshot


class LocalData(unittest.TestCase):
    def setUp(self):
        space = tempfile.TemporaryDirectory()
        self.addCleanup(space.cleanup)
        self.home = Path(space.name) / '中文 # +'
        self.home.mkdir()
        self.qdb = self.home / 'main.sqlite'
        self.wdb = self.home / 'workbuddy.db'

    @staticmethod
    def sql(path, text):
        with closing(sqlite3.connect(path)) as connection:
            connection.executescript(text)

    def qoder(self):
        self.sql(self.qdb, """
            CREATE TABLE chat_sessions(model,updated_at,deleted_at,archived,session_kind,
                                       origin_session_id,owner_session_id);
            CREATE TABLE chat_model_preferences(model_key,reasoning_effort,visible);
            INSERT INTO chat_sessions VALUES
            ('qmodel_latest',100,NULL,0,'standard',NULL,NULL),
            ('deleted',105,105,0,'standard',NULL,NULL),
            ('archived',104,NULL,1,'standard',NULL,NULL),
            ('child',103,NULL,0,'standard',NULL,3),
            ('import',102,NULL,0,'standard',1,NULL),
            ('discussion',101,NULL,0,'discussion',NULL,NULL);
            INSERT INTO chat_model_preferences VALUES
            ('qmodel_latest','xhigh',1),('qmodel_latest','bad',0),('other','high',1);
        """)

    def wb(self):
        self.sql(self.wdb, """
            CREATE TABLE sessions(model,thought_level,updated_at,deleted_at,
                                  is_background_automation,is_playground);
            INSERT INTO sessions VALUES
            ('model-1','high',1,NULL,NULL,0),
            ('deleted','high',2,1,NULL,0),
            ('automation','low',3,NULL,1,0),
            ('playground','low',4,NULL,NULL,1);
        """)

    def read_q(self):
        return read_snapshot('qoder_desktop',self.qdb)


class MetadataTests(LocalData):
    def test_preferences_not_live_or_written(self):
        self.qoder()
        before = self.qdb.read_bytes()
        snap = self.read_q()
        self.assertEqual((snap.model,snap.effort),('qmodel_latest','xhigh'))
        self.assertIn('偏好',snap.source)
        self.assertEqual(before,self.qdb.read_bytes())

    def test_null_multiple_hidden_and_missing_preferences(self):
        self.qoder()
        for statement in (
            "UPDATE chat_model_preferences SET reasoning_effort=NULL",
            "UPDATE chat_model_preferences SET reasoning_effort='medium',visible=1",
            "UPDATE chat_model_preferences SET visible=0",
            "DROP TABLE chat_model_preferences",
        ):
            with self.subTest(statement):
                self.sql(self.qdb,statement)
                snap = self.read_q()
                self.assertEqual((snap.model,snap.effort),('qmodel_latest','未提供'))

    def test_workbuddy_uses_only_recent_regular_session(self):
        self.wb()
        snap = read_snapshot('workbuddy_desktop',self.wdb)
        self.assertEqual((snap.model,snap.effort),('model-1','high'))
        self.sql(self.wdb,"UPDATE sessions SET thought_level=NULL")
        self.assertEqual(read_snapshot('workbuddy_desktop',self.wdb).effort,'未提供')

    def test_database_busy_then_recovers(self):
        self.qoder()
        with closing(sqlite3.connect(self.qdb)) as db:
            db.execute('BEGIN EXCLUSIVE')
            start = time.monotonic()
            self.assertEqual(self.read_q().model,'未提供')
            self.assertLess(time.monotonic()-start,1.5)
            db.rollback()
        self.assertEqual(self.read_q().model,'qmodel_latest')

    def test_missing_schema_change_and_corrupt(self):
        self.assertEqual(self.read_q().model,'未提供')
        self.assertFalse(self.qdb.exists())
        self.sql(self.qdb,"CREATE TABLE chat_sessions(model,updated_at)")
        self.assertEqual(self.read_q().model,'未提供')
        self.qdb.write_bytes(b'not a database')
        self.assertEqual(self.read_q().model,'未提供')
        self.assertEqual(read_snapshot('api',self.qdb).model,'未提供')

    def test_untrusted_values_or_ambiguous_order(self):
        self.qoder()
        self.sql(self.qdb,"UPDATE chat_model_preferences SET reasoning_effort='<html>'")
        self.assertEqual(self.read_q().effort,'未提供')
        self.sql(self.qdb,"UPDATE chat_sessions SET model='bad input' WHERE updated_at=100")
        self.assertEqual(self.read_q().model,'未提供')
        self.sql(self.qdb,"""UPDATE chat_sessions SET model='good' WHERE updated_at=100;
                            INSERT INTO chat_sessions VALUES ('tie',100,NULL,0,'standard',NULL,NULL);""")
        self.assertIn('不唯一',self.read_q().source)


class ReviewerTests(LocalData):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        cls.studio = studio
        cls.app = studio.QApplication.instance() or studio.QApplication([])

    def setUp(self):
        super().setUp()
        self.qoder()
        self.wb()
        import client_review
        self.enterContext(patch.object(client_review,'QDB',self.qdb))
        self.enterContext(patch.object(client_review,'WB',self.home/'projects'))
        self.cli = self.enterContext(patch('studio.review_cli.cli_models',side_effect=AssertionError))
        s = self.studio
        self.ui = SimpleNamespace(rows=[],count=lambda *_:None,pool=self.enterContext(ThreadPoolExecutor(3)),
            providers={
                'Qoder · 客户端':s.Provider('Qoder · 客户端','qoder_desktop','desktop://Qoder',{'client':(s.DEFAULT,)}),
                'WorkBuddy · 客户端':s.Provider('WorkBuddy · 客户端','workbuddy_desktop','desktop://WorkBuddy',{'client':(s.DEFAULT,)}),
                s.CODEX:s.Provider(s.CODEX,'codex','https://example.invalid',{'test-a':(s.DEFAULT,'medium','ultra'),
                                                                            'test-b':(s.DEFAULT,'low')}),
            })
        self.row = s.Reviewer(self.ui,dict(provider='Qoder · 客户端',enabled=True,model='client',effort=s.DEFAULT))
        self.ui.rows.append(self.row)
        self.addCleanup(self.row.row.deleteLater)

    def wait_for(self,condition):
        end = time.monotonic()+3
        while not condition() and time.monotonic()<end:
            self.app.processEvents()
            time.sleep(.005)
        self.assertTrue(condition())

    def select(self,name):
        self.row.provider.setCurrentIndex(self.row.provider.findData(name))

    def test_change_refresh_persist_and_switch_to_api(self):
        row = self.row
        self.wait_for(lambda: 'qmodel_latest / xhigh' in row.note.text())
        self.assertEqual(row.model.currentText(),'沿用客户端设置')
        self.assertEqual(row.effort.currentText(),'客户端')
        self.assertIn('偏好',row.note.text())
        self.assertTrue(row.model.isEnabled())  # visible preference keys are reference-only
        self.assertFalse(row.model.model().item(1).isEnabled())
        self.assertEqual((row.config()['model'],row.config()['effort']),('client',self.studio.DEFAULT))
        self.sql(self.qdb,"UPDATE chat_model_preferences SET reasoning_effort=NULL")
        row.refresh_desktop()
        self.wait_for(lambda: 'qmodel_latest / 未提供' in row.note.text())
        self.select('WorkBuddy · 客户端')
        self.wait_for(lambda: 'model-1 / high' in row.note.text())
        self.assertEqual(row.effort.currentText(),'客户端')
        self.assertIn('最近会话',row.note.text())
        self.select(self.studio.CODEX)
        self.assertTrue(row.model.isEditable())
        self.assertTrue(row.effort.isEnabled())
        row.effort.setCurrentText('ultra')
        self.assertEqual(row.config()['effort'],'ultra')
        row.model.setCurrentText('test-b')
        self.assertEqual(row.effort.currentText(),self.studio.DEFAULT)
        self.assertEqual(row.effort.count(),2)
        self.assertNotIn('最近会话',row.note.text())
        self.cli.assert_not_called()

    def test_stale_result_ignored_after_provider_change(self):
        started,release = Event(),Event()
        def slow(api,path):
            started.set()
            release.wait(3)
            return Snapshot('stale','low','stale')
        with patch('client_models.read_snapshot',side_effect=slow):
            try:
                self.wait_for(started.is_set)
                previous = self.row.snapshot_job
                self.select(self.studio.CODEX)
            finally:
                release.set()
        self.wait_for(previous.done)
        self.app.processEvents()
        self.assertEqual(self.row.model.currentText(),'test-a')
        self.assertEqual(self.row.effort.currentText(),'medium')

    def test_row_removed_before_read_and_no_submission_after_close(self):
        self.ui.rows.remove(self.row)
        with patch('client_models.read_snapshot') as read:
            self.wait_for(lambda:not self.row.snapshot_timer.isActive())
            read.assert_not_called()
            self.ui.rows.append(self.row)
            self.ui.pool.shutdown(wait=False,cancel_futures=True)
            self.row.refresh_desktop()
            self.wait_for(lambda:not self.row.snapshot_timer.isActive())
            read.assert_not_called()


if __name__ == '__main__':
    unittest.main()
