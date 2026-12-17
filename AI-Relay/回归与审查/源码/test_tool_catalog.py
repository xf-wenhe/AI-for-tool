"""Local adapter discovery and exact transport restore. Never log in or read user credentials."""
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from contextlib import closing
from dataclasses import replace
from unittest.mock import patch

import providers as pr


class Isolated(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(Path, 'home', return_value=self.home))
        self.enterContext(patch.dict(os.environ, CODEX_HOME='', CLAUDE_CONFIG_DIR='', QODER_CONFIG_DIR=''))
        self.enterContext(patch.object(pr, 'DB', self.home/'cc.db'))
        self.enterContext(patch.object(pr, 'CACHE', self.home/'cache.json'))
        import client_review
        self.enterContext(patch.object(client_review,'QDB',self.home/'qoder.sqlite'))
        self.enterContext(patch.object(client_review,'WB',self.home/'projects'))
        self.wb = pr.Provider('WorkBuddy · 客户端','workbuddy_desktop','desktop://WorkBuddy',{'client':(pr.DEFAULT,)})
        self.qd = pr.Provider('Qoder · 客户端','qoder_desktop','desktop://Qoder',{'client':(pr.DEFAULT,)})
        self.cli = pr.Provider('WorkBuddy','workbuddy','cli://WorkBuddy',{'auto':(pr.DEFAULT,)})
        self.codex = pr.Provider(pr.CODEX,'codex','https://example.invalid',{'m':pr.LEVELS})
        self.proxy = pr.Provider('Local · CC','openai_chat','https://local.invalid',{'m':pr.LEVELS},('claude','x'),'bearer')
        self.routes = {p.name:p for p in (self.cli,self.qd,self.wb,self.codex,self.proxy)}

    def put(self,path,data):
        file=self.home/path
        file.parent.mkdir(parents=True,exist_ok=True)
        file.write_text(data,encoding='utf8')
        return file


class Catalog(Isolated):
    def test_requires_both_installation_and_configuration_for_exact_tool(self):
        self.put('.codex/config.toml','model="local"')
        self.put('.claude/settings.json','{"model":null}')
        with patch.object(pr,'_installed',side_effect=lambda api:api=='claude'):
            self.assertEqual(pr.detected_routes(pr.catalog()),{})
        with patch.object(pr,'_installed',side_effect=lambda api:api in ('claude','codex')):
            self.assertEqual(set(pr.detected_routes(pr.catalog())),{pr.CODEX})
            self.put('.claude/settings.json','{"env":{"ANTHROPIC_BASE_URL":"https://example.invalid"}}')
            self.assertEqual(set(pr.detected_routes(pr.catalog())),{pr.CODEX,pr.CLAUDE})
            self.put('.codex/config.toml','[unrelated]\nmodel="not-an-active-choice"')
            self.assertEqual(set(pr.detected_routes(pr.catalog())),{pr.CLAUDE})

    def test_null_malformed_unrelated_overrides_and_nested_qoder(self):
        for text in ('', 'null','{}','[]','{bad','{"model":null}', '{"model":" "}',
                     '{"model":"placeholder"}','{"env":{"X":"other"}}','{"model":{"name":false}}'):
            self.put('.qoder/settings.json',text)
            self.assertFalse(pr._configured('qoder'),text)
        self.put('qoder-home/settings.json','{"model":{"name":"configured"}}')
        with patch.dict(os.environ,QODER_CONFIG_DIR=str(self.home/'qoder-home')):
            self.assertTrue(pr._configured('qoder'))
        self.assertFalse(pr._configured('qoder'))

    def test_only_matching_non_deleted_session_and_real_executable(self):
        dbpath=self.home/'qoder.sqlite'
        with closing(sqlite3.connect(dbpath)) as db:
            db.executescript("""CREATE TABLE chat_sessions(model,deleted_at);
                INSERT INTO chat_sessions VALUES ('hidden',1),(NULL,NULL),(' ',NULL);""")
            self.assertFalse(pr._desktop_used('qoder_desktop'))
            db.execute("INSERT INTO chat_sessions VALUES ('used',NULL)")
            db.commit()
        self.assertTrue(pr._desktop_used('qoder_desktop'))
        self.assertFalse(pr._desktop_used('workbuddy_desktop'))
        with patch.object(pr,'_installed',return_value=False):
            self.assertFalse(pr.detected_routes({self.qd.name:self.qd}))
        with patch.object(pr,'cli',return_value=[str(self.home/'gone.exe')]):
            self.assertFalse(pr._installed('codex'))
        with patch.object(pr,'cli',return_value=[str(self.put('tool.exe','fixture'))]), \
             patch.object(pr.subprocess,'Popen',side_effect=AssertionError):
            self.assertTrue(pr._installed('codex'))

    def test_mac_and_linux_desktop_not_command_line(self):
        with patch.object(pr,'WINDOWS',False),patch.object(pr.sys,'platform','darwin'):
            self.put('Applications/Qoder.app/Contents/MacOS/Qoder','fake')
            self.assertTrue(pr._desktop_installed('qoder_desktop'))
        with patch.object(pr,'WINDOWS',False),patch.object(pr.sys,'platform','linux'), \
             patch.object(pr.shutil,'which',side_effect=lambda x:x=='workbuddy-desktop'):
            self.assertTrue(pr._desktop_installed('workbuddy_desktop'))
            with patch.object(Path,'is_file',return_value=False):
                self.assertFalse(pr._desktop_installed('qoder_desktop'))

    def test_gateway_sanitized_projection_and_ambiguous_names(self):
        with closing(sqlite3.connect(pr.DB)) as db:
            db.execute('CREATE TABLE providers(app_type,id,name,settings_config,meta,category,sort_index)')
            env={'ANTHROPIC_API_KEY':'secret-value','ANTHROPIC_BASE_URL':'https://local.invalid',
                 'ANTHROPIC_MODEL':'m','ANTHROPIC_DEFAULT_SECOND_MODEL':'n','OTHER':'do-not-import'}
            cfg={'config':'model = "m"\nmodel_provider = "first"\n[model_providers.first]\n'
                          'base_url = "https://local.invalid"\nwire_api = "responses"',
                 'auth':{'OPENAI_API_KEY':'secret-value'}}
            for i in (1,2):
                db.execute("INSERT INTO providers VALUES ('claude',?,'dup',?,'{}','custom',1)",
                           (i,json.dumps({'env':env})))
            db.execute("INSERT INTO providers VALUES ('codex',3,'saved',?,'{}','custom',2)",(json.dumps(cfg),))
            db.execute("INSERT INTO providers VALUES ('codex',4,'broken','{','{}','custom',3)")
            db.commit()
            rows=list(pr._gateway_records(db))
            self.assertEqual(len(rows),3)
            self.assertNotIn('secret-value',repr(rows))
            self.assertNotIn('do-not-import',repr(rows))
            self.assertEqual(set(pr.provider_record(*rows[0])[0].models),{'m','n'})
        routes=pr.catalog()
        self.assertNotIn('dup · CC',routes)
        self.assertEqual(routes['saved · Responses'],pr.provider_record('codex',3,'saved',json.dumps(cfg),'{}')[0])
        self.assertNotIn('saved · Responses',pr.family_choices(routes).values())

    def test_busy_optional_db_does_not_remove_native_tools(self):
        self.put('cc.db','not sqlite')
        self.assertIn(pr.CODEX,pr.catalog())

    def test_order_independent_dedup_and_explicit_cli(self):
        self.assertEqual(pr.family_choices(self.routes),
                         {'Codex':pr.CODEX,'WorkBuddy':self.wb.name,'Qoder':self.qd.name})
        self.assertEqual(pr.family_choices(self.routes,self.cli.name)['WorkBuddy'],self.cli.name)
        self.assertEqual(pr.family_choices({self.proxy.name:self.proxy}),{})


class Picker(Isolated):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        cls.s=studio
        cls.app=studio.QApplication.instance() or studio.QApplication([])

    def setUp(self):
        super().setUp()
        with patch.object(self.s.Window,'init_data',lambda w:None):
            self.w=self.s.Window(self.home)
        self.addCleanup(self.w.close)
        self.w.setAttribute(self.s.Qt.WA_DontShowOnScreen)
        self.w.providers=self.routes
        self.w.show()
        self.w.buttons()
        self.app.processEvents()

    def test_real_add_button_menu_select_cli_and_advance_to_gateway(self):
        from PySide6.QtWidgets import QPushButton
        from PySide6.QtTest import QTest
        w=self.w
        w.add({'provider':pr.CODEX})
        add=next(b for b in w.findChildren(QPushButton) if b.text()=='添加审查')
        QTest.mouseClick(add,self.s.Qt.LeftButton)
        row=w.rows[-1]
        self.assertEqual(row.p,self.wb)
        combo=row.provider
        self.assertEqual([combo.itemText(i) for i in range(combo.count())],['Codex','WorkBuddy','Qoder'])
        menu=self.s.QMenu(row.row)
        row._route_menu(menu)
        groups={g.title():g for g in menu.findChildren(self.s.QMenu)}
        self.enterContext(patch('review_cli.cli_models',return_value=[]))
        next(a for a in groups['接入方式'].actions() if 'CLI' in a.text()).trigger()
        self.assertEqual(row.p,self.cli)
        self.assertEqual(combo.currentText(),'WorkBuddy')
        self.assertEqual(row.config()['provider'],self.cli.name)
        groups['直连网关（高级）'].actions()[0].trigger()
        self.assertEqual(row.p,self.proxy)
        self.assertEqual(combo.currentIndex(),-1)
        self.assertIn('直连',combo.placeholderText())
        self.assertEqual(row.config()['provider'],self.proxy.name)
        self.assertEqual(combo.count(),3)
        combo.setCurrentIndex(combo.findData(pr.CODEX))
        self.assertEqual(row.p,self.codex)
        self.assertNotIn('binding',row.config())

    def test_legacy_gateway_exact_route_and_changed_address_disabled(self):
        w=self.w
        w.add(dict(provider=self.proxy.name,enabled=True,model='m',effort='high'))
        record=w.rows[-1].config()
        self.assertEqual(record['binding'],pr.route_binding(self.proxy))
        self.assertEqual(w.routes()[0].provider,self.proxy)
        self.assertNotIn('local.invalid',repr(record))
        w.providers[self.proxy.name]=replace(self.proxy,url='https://new.invalid')
        w.add(record)
        row=w.rows[-1]
        self.assertIsNone(row.p)
        self.assertFalse(row.on.isChecked())
        self.assertFalse(row.on.isEnabled())
        self.assertFalse(row.config()['enabled'])
        self.assertIn('变更',row.note.text())
        self.assertEqual(row.config()['binding'],record['binding'])

    def test_missing_saved_disabled_not_in_picker_no_automatic_sender(self):
        w=self.w
        w.providers={pr.CODEX:self.codex}
        old=dict(provider='Deleted · CC',enabled=True,model='custom-v1',effort='high')
        w.add(old)
        row=w.rows[-1]
        self.assertEqual(row.config(),dict(old,enabled=False))
        self.assertEqual(row.provider.count(),1)
        self.assertEqual(row.provider.currentIndex(),-1)
        self.assertFalse(row.on.isEnabled())
        with self.assertRaises(ValueError):
            w.routes()
        row.provider.setCurrentIndex(0)
        self.assertTrue(row.on.isEnabled())
        self.assertFalse(row.on.isChecked())
        self.assertEqual(row.p,self.codex)
        row.on.setChecked(True)
        w.use_client(None)
        self.assertTrue(row.on.isChecked())
        self.assertFalse(self.s.default_reviewers({self.proxy.name:self.proxy})[0]['enabled'])
        self.assertEqual(self.s.default_reviewers({}),[])


if __name__=='__main__':
    unittest.main()
