"""Model selection end to end, using synthetic model catalogs, Qt and captured calls only."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import jobs
import providers as pr
import review_cli as cli
import reviews


class Models(unittest.TestCase):
    def setUp(self):
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(Path,'home',return_value=self.root))
        self.enterContext(patch.object(pr,'CACHE',self.root/'codex.json'))
        self.enterContext(patch.object(pr,'DB',self.root/'none.db'))
        self.enterContext(patch.dict(os.environ,QODER_CONFIG_DIR=''))
        self.enterContext(patch.object(cli,'command',side_effect=lambda a:['node',str(self.root/a/'bin/cli')]))
        self.enterContext(patch.object(pr,'quota',side_effect=AssertionError))
        self.enterContext(patch.object(pr,'http',side_effect=AssertionError))
        self.enterContext(patch.object(cli,'qoder_status',side_effect=AssertionError))
        self.enterContext(patch.object(cli,'run',side_effect=AssertionError))

    def write(self,file,obj):
        path=self.root/file
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps(obj),encoding='utf-8-sig')
        return path

    def test_only_cli_and_configured_model_metadata_without_launch(self):
        self.write('workbuddy/product.json',dict(agents=[dict(name='other',models=['hidden']),
            dict(name='cli',models=['auto','small','off','reason','gone'])],models=[
            dict(id='auto'),dict(id='small',reasoning={'supportedEfforts':['max','high','xhigh','wrong']}),
            dict(id='off',supportsReasoning=False,reasoning={'supportedEfforts':['high']}),
            dict(id='reason',supportsReasoning=True),dict(id='hidden')]))
        cfg=self.write('.workbuddy/models.json',[
            dict(id='one',supportsReasoning=True,reasoning={'supportedEfforts':['high']}),
            dict(id='two',supportsReasoning=False),dict(id='ignored',enabled=False),dict(id='bad input')])
        before=cfg.read_bytes()
        with patch.object(jobs.subprocess,'Popen',side_effect=AssertionError):
            p=pr.catalog()['WorkBuddy']
        self.assertEqual(list(p.models),['auto','small','off','reason','custom-local:one','custom-local:two'])
        self.assertEqual(p.levels('small'),(pr.DEFAULT,'high','xhigh','max'))
        self.assertEqual(p.levels('reason'),(pr.DEFAULT,'low','medium','high','xhigh'))
        self.assertEqual(p.levels('custom-local:one'),(pr.DEFAULT,'high'))
        for model in ['off','no-such-model','auto','custom-local:two']:
            self.assertEqual(p.levels(model),(pr.DEFAULT,))
            with self.assertRaises(ValueError):
                pr.Route(p,model,'high')
        self.assertEqual(cfg.read_bytes(),before)

    def test_codex_cache_levels_allow_only_this_model_and_no_invalid_siblings(self):
        self.write('codex.json',dict(models=[dict(slug='m1',visibility='list',supported_reasoning_levels=[
            dict(effort='ultra'),dict(effort='high'),dict(effort='ultra'),dict(effort='bad input')]),
            dict(slug='m2',visibility='list'),dict(slug='gone',visibility='hide'),None]))
        expected={'m1':(pr.DEFAULT,'high','ultra'),'m2':(pr.DEFAULT,)}
        self.assertEqual(pr.codex_models(),expected)
        p=pr.catalog()[pr.CODEX]
        self.assertEqual(pr.Route(p,'m1','ultra').effort,'ultra')
        with self.assertRaises(ValueError):
            pr.Route(p,'m2','ultra')

    def test_qoder_list_key_parsing_explicit_read_only_and_per_model(self):
        self.write('.qoder/settings.json',dict(model={'name':'configured-model'}))
        p=pr.catalog()['Qoder']
        self.assertIn('configured-model',p.models)
        text='MODEL\nDisplay Name (deepseek-v4-pro)\nKimi-K3\nauto\nShort (invalid…)\nfoo bar\n'
        with patch.object(cli,'run',return_value=(0,text,'')) as run:
            self.assertEqual(cli.cli_models('qoder'),['deepseek-v4-pro','Kimi-K3','auto'])
            self.assertEqual(run.call_args.args[1][-1],'--list-models')
            run.assert_called_once()
        self.assertEqual(p.levels('deepseek-v4-pro'),(pr.DEFAULT,'high','max'))
        self.assertEqual(p.levels('configured-model'),(pr.DEFAULT,))
        self.assertEqual(cli._model_names('qoder','[{"key":"k","name":"title"},{"id":"bad","enabled":false}]'),['k'])
        self.assertEqual(cli._model_names('workbuddy',' --model <model> Currently supported: (a, custom-local:b, bad name, a)'),['a','custom-local:b'])

    def test_gateway_no_cross_tool_guess_and_explicit_overrides_only(self):
        obj=dict(config='model="unknown"\nmodel_provider="gw"\n[model_providers.gw]\n'
                        'base_url="https://example.invalid"\nwire_api="responses"',
                 auth=dict(OPENAI_API_KEY='fixture'),
                 modelCatalog=dict(models=[dict(model='m',reasoningLevels=['low','max','invalid'])]))
        p,_=pr.provider_record('codex','gw','fixture',json.dumps(obj),'{}')
        self.assertEqual(p.models,{'unknown':(pr.DEFAULT,),'m':(pr.DEFAULT,'low','max')})
        self.assertEqual(pr.build_request(pr.Route(p,'m','max'),'demo',False)[1]['reasoning'],{'effort':'max'})
        self.assertNotIn('reasoning',pr.build_request(pr.Route(p,'unknown',pr.DEFAULT),'demo',False)[1])
        with self.assertRaises(ValueError):
            pr.Route(p,'m','medium')

    def test_claude_override_is_process_local_and_explicit_only(self):
        with patch.dict(os.environ,CLAUDE_CODE_EFFORT_LEVEL='max'), \
                patch.object(jobs.subprocess,'Popen') as spawn,patch.object(reviews,'cli',return_value=['mock']):
            proc=spawn.return_value.__enter__.return_value
            proc.returncode=0
            proc.communicate.return_value=(b'{"result":"fixture"}',b'')
            p=pr.catalog()[pr.CLAUDE]
            for value in ('low',pr.DEFAULT):
                route=pr.Route(p,'claude-opus-5',value)
                self.assertEqual(reviews.routed_call(route,'test')[0],'fixture')
                argv=spawn.call_args.args[0]
                inherited=spawn.call_args.kwargs['env'].get('CLAUDE_CODE_EFFORT_LEVEL')
                if value==pr.DEFAULT:
                    self.assertNotIn('--effort',argv)
                    self.assertEqual(inherited,'max')
                else:
                    self.assertEqual(argv[argv.index('--effort')+1],value)
                    self.assertIsNone(inherited)
                self.assertEqual(os.environ['CLAUDE_CODE_EFFORT_LEVEL'],'max')


class WindowModels(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        cls.s=studio
        cls.app=studio.QApplication.instance() or studio.QApplication([])

    def setUp(self):
        root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.settings=root/'reviewers.json'
        self.enterContext(patch.object(self.s,'SETTINGS',self.settings))
        self.enterContext(patch('client_models.read_snapshot',side_effect=AssertionError))
        self.enterContext(patch.object(cli,'cli_models',side_effect=AssertionError))
        self.enterContext(patch.object(cli,'qoder_status',side_effect=AssertionError))
        self.enterContext(patch.object(pr,'quota',side_effect=AssertionError))
        with patch.object(self.s.Window,'init_data',lambda w:None):
            self.w=self.s.Window(root)
        self.addCleanup(self.w.close)
        self.w.setAttribute(self.s.Qt.WA_DontShowOnScreen)
        self.desktop=pr.Provider('WorkBuddy · 客户端','workbuddy_desktop','desktop://WorkBuddy',{'client':(pr.DEFAULT,)})
        self.cli=pr.Provider('WorkBuddy','workbuddy','cli://WorkBuddy',
                             {'auto':(pr.DEFAULT,),'model-a':(pr.DEFAULT,'high'),'model-b':(pr.DEFAULT,'low','max')})
        self.qoder=pr.Provider('Qoder','qoder','cli://Qoder',{'q':(pr.DEFAULT,'high','max')})
        self.w.providers={p.name:p for p in (self.desktop,self.cli,self.qoder)}
        self.w.show()
        self.w.buttons()
        self.app.processEvents()

    def row(self,p,**kw):
        self.w.add(dict(provider=p.name,**kw))
        r=self.w.rows[-1]
        if p==self.desktop:
            r.snapshot_timer.stop()
            r._desktop_fields('unrelated-history-model','max','本机最近会话')
        return r

    def test_explicit_desktop_to_cli_keyboard_choice_persists_and_dispatches(self):
        from PySide6.QtTest import QTest
        r=self.row(self.desktop)
        self.assertEqual(r.model.currentText(),'沿用客户端设置')
        self.assertIn('账号可能不同',r.note.text())
        self.assertEqual(self.w.routes()[0].model,'client')
        self.assertFalse(r.model.isEnabled())  # no known desktop catalog in this fixture
        self.assertEqual(r.model.findData('unrelated-history-model'),-1)
        with self.assertRaises(ValueError):
            pr.Route(self.desktop,'unrelated-history-model',pr.DEFAULT)
        # Explicit route selection and independent CLI model, via actual Qt controls.
        index=r.transport.findData(self.cli.name)
        self.assertGreaterEqual(index,0)
        self.assertEqual(r.transport.itemText(index),'自动 CLI')
        r.transport.showPopup()
        r.transport.view().setCurrentIndex(r.transport.model().index(index,0))
        QTest.keyClick(r.transport.view(),self.s.Qt.Key_Return)
        self.app.processEvents()
        self.assertEqual(r.p,self.cli)
        r.model.setCurrentText('model-a')
        self.assertTrue(r.effort.isEnabled())
        self.assertEqual(r.model.currentText(),'model-a')
        r.effort.setCurrentText('high')
        self.assertTrue(self.w.save())
        record=json.loads(self.settings.read_text(encoding='utf8'))[0]
        self.assertEqual(record,dict(provider=self.cli.name,model='model-a',enabled=True,effort='high'))
        self.w.add(record)
        restored=self.w.rows[-1]
        self.assertEqual(restored.config(),record)
        self.w.remove(r)
        route=self.w.routes()[0]
        with patch.object(cli,'command',return_value=['mock-cli']), \
                patch.object(cli,'run',return_value=(0,'{"result":"ok","model":"reported"}','')) as run:
            self.assertEqual(reviews.routed_call(route,'fixture'),('ok','reported'))
            argv=run.call_args.args[1]
            self.assertEqual(argv[argv.index('--model')+1],'model-a')
            self.assertEqual(argv[argv.index('--effort')+1],'high')
            self.assertEqual(run.call_args.kwargs['stdin'],'fixture')
            run.assert_called_once()
        restored.model.setCurrentText('model-b')
        self.assertEqual(restored.config()['effort'],pr.DEFAULT)
        self.assertEqual(restored.effort.findText('high'),-1)
        restored.model.setCurrentText('unknown')
        self.assertFalse(restored.effort.isEnabled())
        self.assertEqual(restored.effort.count(),1)

    def test_qoder_argv_and_default_omit(self):
        r=self.row(self.qoder,model='q',effort='max')
        with patch.object(cli,'command',return_value=['mock-cli']), \
                patch.object(cli,'run',return_value=(0,'{"result":"ok"}','')) as run:
            for value in ('max',pr.DEFAULT):
                r.effort.setCurrentText(value)
                reviews.routed_call(self.w.routes()[0],'fixture')
                argv=run.call_args.args[1]
                if value==pr.DEFAULT:
                    self.assertNotIn('--reasoning-effort',argv)
                else:
                    self.assertEqual(argv[argv.index('--reasoning-effort')+1],value)
                self.assertNotIn('--effort',argv)
                self.assertEqual(argv[argv.index('--model')+1],'q')

    def test_no_cli_does_not_claim_to_select_desktop_and_uses_placeholder(self):
        del self.w.providers[self.cli.name]
        r=self.row(self.desktop)
        self.assertFalse(r.model.isEnabled())
        self.assertIn('未发现已配置的 CLI',r.note.text())
        self.assertEqual(r.config()['model'],'client')
        self.assertEqual(r.config()['effort'],pr.DEFAULT)

    def test_invalid_stored_effort_disabled_and_preserved_until_explicitly_enabled(self):
        r=self.row(self.cli,model='model-a',effort='ultra')
        self.assertFalse(r.on.isChecked())
        self.assertIn('停用',r.note.text())
        self.assertEqual(r.config()['effort'],'ultra')
        self.assertTrue(self.w.save())
        self.assertFalse(json.loads(self.settings.read_text(encoding='utf8'))[0]['enabled'])
        with self.assertRaises(ValueError):
            self.w.routes()
        r.on.setChecked(True)
        self.assertEqual(self.w.routes()[0].effort,pr.DEFAULT)

    def test_fetch_keeps_selection_and_ignores_stale_results(self):
        r=self.row(self.cli,model='model-a',effort='high')
        with patch.object(self.w,'task') as task:
            r.fetch()
            done=task.call_args.args[2]
            done(['model-a','other'])
            self.assertEqual(r.config()['effort'],'high')
            done([])
            self.assertEqual(r.model.count(),2)
            r._choose_route(self.qoder.name)
            done(['stale'])
            self.assertEqual(r.model.currentText(),'q')
            self.assertEqual(r.model.findText('stale'),-1)


if __name__=='__main__':
    unittest.main()
