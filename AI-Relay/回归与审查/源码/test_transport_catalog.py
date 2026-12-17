"""18:57 route 5: two desktop catalogs and two distinct opt-in, automatic CLI routes."""
import json
import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from contextlib import closing
from threading import Event
from unittest.mock import patch

from client_models import _workbuddy_catalog, _qoder_catalog
import providers as pr
import review_cli as cli


class Catalog(unittest.TestCase):
    def setUp(self):
        self.home=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cache=self.home/'cache'
        self.cache.mkdir()
        self.path=self.cache/'acc-product-config-v3-100-00000000-0000-0000-0000-000000000000.json'

    def fixture(self):
        return dict(productName='WorkBuddy',dataFolderName='.workbuddy',
                    agents=[dict(name='cli',models=['b','a','off','a','gone','invalid'])],
                    models=[dict(id='a',name='均衡'),dict(id='b',name='Hy4'),
                            dict(id='off',name='Hidden',disabled=True),dict(id='other',name='Other agent'),
                            dict(id='invalid',name='\x01prefix')])

    def test_only_real_named_desktop_cache_and_ranked_list(self):
        data=self.fixture()
        self.path.write_text(json.dumps(data),encoding='utf8')
        self.assertEqual(_workbuddy_catalog(self.cache),(('Hy4','b'),('均衡','a')))
        self.assertNotIn('Other agent',str(_workbuddy_catalog(self.cache)))
        for key,value in [('productName','Qoder'),('agents',[dict(name='other',models=['b'])])]:
            self.path.write_text(json.dumps(data|{key:value}),encoding='utf8')
            self.assertEqual(_workbuddy_catalog(self.cache),())

    def test_absent_stale_newer_invalid_or_oversize_never_fake(self):
        self.assertEqual(_workbuddy_catalog(self.cache),())
        self.path.write_text(json.dumps(self.fixture()),encoding='utf8')
        yesterday=time.time()-8*86400
        os.utime(self.path,(yesterday,yesterday))
        self.assertEqual(_workbuddy_catalog(self.cache),())
        self.path.write_text('{bad',encoding='utf8')
        self.assertEqual(_workbuddy_catalog(self.cache),())
        self.path.write_bytes(b' '*2097153)
        self.assertEqual(_workbuddy_catalog(self.cache),())

    def test_qoder_preferences_visible_no_private_profiles(self):
        db=self.home/'main.sqlite'
        with closing(sqlite3.connect(db)) as con:
            con.executescript("""create table chat_model_preferences(model_key,visible);
            insert into chat_model_preferences values ('real',1),('hidden',0),('bad input',1),('real',1);
            create table byok_model_credentials(secret);""")
        self.assertEqual(_qoder_catalog(db),(('real','real'),))
        self.assertFalse((self.home/'none').exists())
        self.assertEqual(_qoder_catalog(self.home/'none'),())


class NativeMenus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        cls.s=studio
        cls.app=studio.QApplication.instance() or studio.QApplication([])

    def setUp(self):
        from client_models import Snapshot
        self.home=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(self.s,'SETTINGS',self.home/'reviewers.json'))
        self.enterContext(patch('client_models.read_snapshot',return_value=Snapshot('past','high','最近会话',
                           (('原生 Hy4','hy4std'),('均衡','balanced-model')),'本机缓存')))
        self.enterContext(patch.object(cli,'model_catalog',return_value={'auto':(pr.DEFAULT,)}))
        with patch.object(self.s.Window,'init_data',lambda w:None):
            self.w=self.s.Window(self.home)
        self.addCleanup(self.w.close)
        self.w.setAttribute(self.s.Qt.WA_DontShowOnScreen)
        self.ds=[pr.Provider(family+' · 客户端',name+'_desktop','desktop:'+name,{'client':(pr.DEFAULT,)})
                 for family,name in [('WorkBuddy','workbuddy'),('Qoder','qoder')]]
        self.wb=pr.Provider('WorkBuddy','workbuddy','cli:workbuddy',{'cli-only':(pr.DEFAULT,'high')})
        self.w.providers={p.name:p for p in [*self.ds,self.wb]}
        self.w.show()

    def pump(self,check):
        until=time.monotonic()+5
        while not check() and time.monotonic()<until:
            self.app.processEvents()
            time.sleep(.005)
        self.assertTrue(check())

    def pick(self,box,i):
        from PySide6.QtTest import QTest
        box.showPopup()
        box.view().setCurrentIndex(box.model().index(i,0))
        QTest.keyClick(box.view(),self.s.Qt.Key_Return)
        self.app.processEvents()

    def row(self,p):
        self.w.add(dict(provider=p.name))
        row=self.w.rows[-1]
        self.pump(lambda:row.model.count()==3)
        return row

    def test_desktop_cache_display_only_and_cli_list_exact_independent(self):
        before=Event(); release=Event()
        def listing(api,cancel):
            before.set(); release.wait(3)
            return ['live-cli','cli-only','bad token']
        with patch.object(cli,'cli_models',side_effect=listing) as listed,patch.object(cli,'qoder_status') as status:
            row=self.row(self.ds[0])
            self.assertEqual(row.model.currentText(),'沿用客户端设置')
            self.assertEqual(row.model.itemText(1),'原生 Hy4  ·  hy4std')
            self.assertFalse(row.model.model().item(1).isEnabled())
            self.assertEqual(row.model.findText('cli-only'),-1)
            self.assertEqual(row.config()['model'],'client')
            listed.assert_not_called();status.assert_not_called()
            try:
                self.pick(row.transport,row.transport.findData(self.wb.name))
                self.assertTrue(before.wait(1))
                self.assertFalse(self.w.active)  # optional model list never blocks dispatch
                self.assertIs(row.p,self.wb)
                self.assertEqual(row.model.findData('hy4std'),-1)
                row.model.setCurrentText('manual-v2')
            finally:release.set()
            self.pump(lambda:row.cli_job is None)
            self.assertEqual(row.model.itemText(0),'live-cli')
            self.assertEqual(row.model.currentText(),'manual-v2')
            self.assertEqual(row.config()['provider'],self.wb.name)
            self.assertEqual(row.model.findText('bad token'),-1)
            listed.assert_called_once()

    def test_explicit_connect_status_only_then_autofetch_no_account_switch_on_denial(self):
        row=self.row(self.ds[1])
        with patch.object(cli,'qoder_status',side_effect=[False,True]) as check, \
             patch.object(cli,'cli_models',return_value=['real-q']) as listed, \
             patch.object(self.s.QMessageBox,'warning') as warning:
            self.assertNotIn('Qoder',self.w.providers)
            self.assertEqual(row.config()['model'],'client')
            self.pick(row.transport,row.transport.findText('连接自动 CLI…'))
            self.pump(lambda:not self.w.active)
            self.assertIs(row.p,self.ds[1])
            self.assertNotIn('Qoder',self.w.providers)
            self.assertIn('未登录',self.w.msg.text())
            listed.assert_not_called()
            self.pick(row.transport,row.transport.findText('连接自动 CLI…'))
            self.pump(lambda:row.p.api=='qoder' and row.cli_job is None)
            self.assertFalse(self.w.active)
            self.assertEqual(row.model.itemText(0),'real-q')
            self.assertEqual(check.call_count,2)
            listed.assert_called_once()

    def test_route_change_cancels_pending_cli_without_overwriting_desktop(self):
        before=Event(); stopped=Event()
        def delayed(api,token):
            before.set(); token.wait(2)
            if token.is_set(): stopped.set()
            return ['do-not-show']
        with patch.object(cli,'cli_models',side_effect=delayed):
            row=self.row(self.ds[0])
            self.pick(row.transport,row.transport.findData(self.wb.name))
            self.assertTrue(before.wait(1))
            self.pick(row.transport,row.transport.findData(self.ds[0].name))
            self.assertTrue(stopped.wait(1))
            self.pump(lambda:row.model.count()==3)
            self.assertEqual(row.config()['model'],'client')
            self.assertEqual(row.model.findText('do-not-show'),-1)

    def test_saved_unavailable_cli_reconnects_without_replacing_choice_or_auto_enabling(self):
        self.w.add(dict(provider='Qoder',model='saved-model',effort='默认',enabled=True))
        row=self.w.rows[-1]
        self.assertIsNone(row.p)
        self.assertFalse(row.on.isChecked())
        self.assertNotIn('Qoder',self.w.providers)
        with patch.object(cli,'qoder_status',return_value=True),patch.object(cli,'cli_models',return_value=['live']):
            self.pick(row.transport,row.transport.findText('连接自动 CLI…'))
            self.pump(lambda:row.p is not None and row.cli_job is None)
            self.assertFalse(row.on.isChecked())
            self.assertEqual(row.config()['model'],'saved-model')
            self.assertEqual(row.p.api,'qoder')
