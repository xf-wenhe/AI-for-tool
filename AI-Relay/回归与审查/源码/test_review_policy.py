"""Offline selected-route policy tests. No live CLI, account, git workspace or desktop."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import review_policy as policy
import client_review as clients
from providers import Provider, Route, DEFAULT
import reviews


def route(api):
    model = 'client' if api in policy.CLIENTS else 'fixture'
    return Route(Provider(api, api, 'https://example.invalid', {model:(DEFAULT,)}), model, DEFAULT)


def sample():
    batches = [[dict(file=i, path=f'sub 中文/{i}.dart', status='changed', patch=f'+ demo{i}',
                     prior=[dict(id=f'old-{i}', content='prior')])] for i in (1, 2)]
    payloads = [reviews.RULE+json.dumps(dict(rules=[],patches=b),ensure_ascii=False) for b in batches]
    return dict(root=Path('.'), target=reviews.TARGETS[0], snap=dict(branch='demo',head='a'*40),
                preview=dict(reviewable_files=[b[0] for b in batches],excluded_files=[]),
                old=[],folder=None,batches=batches,payloads=payloads,skip={})


class Selection(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name)
        self.enterContext(patch.object(Path, 'home', return_value=self.home))
        self.plan = sample()

    def install(self, tool, skill):
        f = self.home/tool/'skills'/skill/'SKILL.md'
        f.parent.mkdir(parents=True)
        f.write_text('DO NOT INCLUDE THIS UNTRUSTED TEXT',encoding='utf8')

    def test_gateway_is_not_a_local_agent(self):
        self.install('.claude','code-review')
        for api in ('openai_responses','openai_chat','anthropic','gemini_native'):
            self.assertIn('API 直连 · 无工具端技能',policy.profile(self.plan,api).title)
            self.assertNotIn('Claude',policy.message(self.plan,api,0))
        self.assertIn('code-review',policy.profile(self.plan,'claude').title)
        self.assertIn('未匹配',policy.profile(self.plan,'codebuddy').title)

    def test_installed_tools_and_selected_language_only(self):
        self.install('.qoder','flutter-code-review')
        self.install('.workbuddy','open-code-review-delegate')
        for api in ('qoder','qoder_desktop'):
            self.assertIn('flutter-code-review',policy.profile(self.plan,api).title)
            self.assertNotIn('flutter-code-review',policy.resolve(api, False).title)
            self.assertNotIn('UNTRUSTED',policy.message(self.plan,api,0))
        for api in ('workbuddy','workbuddy_desktop'):
            self.assertIn('open-code-review-delegate',policy.profile(self.plan,api).title)
            self.assertNotIn('flutter-code-review',policy.message(self.plan,api,0))
        self.assertIn('未匹配',policy.profile(self.plan,'codex').title)

    def test_plan_profile_frozen_and_fresh_on_next_preview(self):
        first=policy.message(self.plan,'codex',0)
        self.install('.codex','open-code-review-delegate')
        job=policy.take_job(self.plan,[route('codex')])
        self.assertEqual(first,policy.message(job,'codex',0))
        self.assertNotEqual(first,policy.message(sample(),'codex',0))

    def test_client_batch_forged_and_replayed_envelopes(self):
        api='workbuddy_desktop'
        msg=policy.message(self.plan,api,1)
        job=policy.take_job(self.plan,[route(api),route('qoder_desktop')])
        self.assertEqual(policy.client_batch(job,api,msg)[0],self.plan['batches'][1])
        with self.assertRaises(ValueError):policy.client_batch(job,'qoder_desktop',msg)
        with self.assertRaises(ValueError):policy.client_batch(job,api,msg+'other')
        with self.assertRaises(ValueError):policy.client_batch(job,api,self.plan['payloads'][1])
        later=policy.take_job(self.plan,[route(api)])
        self.assertNotEqual(msg,policy.message(later,api,1))
        with self.assertRaises(ValueError):policy.client_batch(later,api,msg)

    def test_dispatch_exactly_as_previewed_and_prior_in_scope(self):
        self.install('.codex','open-code-review-delegate')
        self.install('.qoder','flutter-code-review')
        routes=[route(a) for a in ('codex','claude','qoder','codebuddy','workbuddy',
                                    'openai_chat','qoder_desktop','workbuddy_desktop')]
        expected={(r.provider.api,i):policy.message(self.plan,r.provider.api,i)
                  for r in routes for i in (0,1)}
        for (api,i),text in expected.items():
            self.assertTrue(text.endswith(self.plan['payloads'][i]))
            self.assertNotIn('old-'+str(2-i),text)
        job=policy.take_job(self.plan,routes)
        received={}
        def desktop(req):
            i=req.batch[0]['file']
            received[(req.api,i-1)]=req.prompt
            req.submit(json.dumps(dict(relay_id=req.tag,reviewed=[i],findings=[])))
        def model(r,payload,_):
            i=json.loads(payload.split(reviews.RULE,1)[1])['patches'][0]['file']
            received[(r.provider.api,i-1)]=payload
            answer=dict(reviewed=[i],findings=[])
            if r.provider.api in policy.TAGGED:
                answer['relay_id']=policy.client_batch(job,r.provider.api,payload)[1]
            return answer
        with patch.object(clients,'invoke',side_effect=model), patch.object(reviews,'unchanged',return_value=True), \
                patch.object(reviews,'save',side_effect=lambda folder,data,out:data):
            _,data=reviews.dispatch(job,routes,lambda _:None,reviewer=clients.reviewer_for(job,desktop))
        self.assertTrue(data['complete'],data['failures'])
        self.assertEqual(received,expected)
        self.assertNotIn('relay_',json.dumps(data))
        self.assertNotIn('+ demo',json.dumps(data))

    def test_qt_route_switch_and_direct_dispatch(self):
        os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
        import studio
        app=studio.QApplication.instance() or studio.QApplication([])
        self.enterContext(patch.object(studio.Reviewer,'refresh_desktop',lambda *a:None))
        class FixtureWindow(studio.Window):
            def init_data(self):pass
            def save(self):return True
            def task(self,title,job,done):job()
        w=FixtureWindow(self.home)
        self.addCleanup(w.close)
        w.setAttribute(studio.Qt.WA_DontShowOnScreen)
        w.show()
        app.processEvents()
        routes=[route(a) for a in ('codex','qoder_desktop','workbuddy_desktop')]
        w.providers={r.provider.name:r.provider for r in routes}
        for r in routes:
            w.add(dict(provider=r.provider.name,model=r.model,effort=DEFAULT))
        w.batch.addItems(['1','2'])
        self.plan['root']=self.home
        w.plan=self.plan
        w.state=self.plan['snap']
        w.selections[w.scope_key()]={b[0]['path'] for b in self.plan['batches']}
        w.view(1)
        self.assertIn('审查方式',w.payload.toPlainText())
        w.raw.setChecked(True)
        w.batch.setCurrentIndex(1)
        w.reviewLine.setCurrentIndex(1)
        shown=w.payload.toPlainText()
        self.assertEqual(shown,policy.message(self.plan,'qoder_desktop',1))
        w.rows[1].on.setChecked(False)
        self.assertEqual(w.reviewLine.count(),2)
        self.assertNotIn(shown[:32],w.payload.toPlainText())
        w.rows[1].on.setChecked(True)
        w.reviewLine.setCurrentIndex(1)
        with patch.object(studio,'dispatch') as dispatch, patch.object(studio,'inspect_routes') as probe, \
                patch.object(studio,'prompt') as ask:
            w.send()
            probe.assert_not_called()
            ask.assert_not_called()
            dispatch.assert_called_once()
            job=dispatch.call_args.args[0]
            self.assertEqual(shown,policy.message(job,'qoder_desktop',1))
            self.assertNotEqual(shown,policy.message(self.plan,'qoder_desktop',1))
            self.assertNotIn('preflight',job)


if __name__=='__main__':
    unittest.main()
