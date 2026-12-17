import json
import threading
import unittest
from unittest.mock import patch
from pathlib import Path

import providers as pr
import reviews as rv
import routing_ui as ui
from workbench import preview_pages


def route(api='anthropic'):
    return pr.Route(pr.Provider('Demo',api,'https://example.invalid/v1',{'model-a':pr.LEVELS}),
                    'model-a','high')


class RoutingTests(unittest.TestCase):
    def test_api_formats(self):
        for api, suffix, field in [('anthropic','/v1/messages','output_config'),
                                   ('openai_chat','/v1/chat/completions','reasoning_effort'),
                                   ('openai_responses','/v1/responses','reasoning'),
                                   ('gemini_native','/v1beta/models/model-a:generateContent','generationConfig')]:
            url,body=pr.build_request(route(api),'one',False)
            self.assertTrue(url.endswith(suffix))
            self.assertIn('high',str(body[field]))
            self.assertIn('model-a',url+str(body))
            self.assertIn('one',str(body))

    def test_token_not_kept(self):
        p,token=pr.provider_record('claude','demo','Test',json.dumps({'env':{
            'ANTHROPIC_BASE_URL':'https://api.deepseek.com/anthropic',
            'ANTHROPIC_MODEL':'model-a','ANTHROPIC_AUTH_TOKEN':'sample-local-placeholder'}}),'{}')
        self.assertNotIn(token,str(vars(p)))
        with self.assertRaises(ValueError):
            pr.Route(p,'model-a','medium')
        with self.assertRaises(ValueError):
            pr.Route(p,'a\nb','high')

    def test_codex_command(self):
        def fake(work,cmd,**kw):
            self.assertEqual(cmd[cmd.index('--model')+1],'model-a')
            self.assertIn('model_reasoning_effort="high"',cmd)
            self.assertEqual(kw['isolated'],'codex')
            Path(cmd[cmd.index('-o')+1]).write_text('{"findings":[],"reviewed":[1]}')
            return 0,'',''
        with patch('reviews.run',side_effect=fake),patch('reviews.cli',return_value=['codex']):
            self.assertEqual(rv.invoke(route('codex'),'review')['reviewed'],[1])

    def test_claude_command(self):
        with patch('reviews.cli',return_value=['claude']),patch('reviews.run',return_value=(0,
            '{"modelUsage":{"model-b":{}},"result":"OK"}','')) as run:
            text,actual=rv.routed_call(route('claude'),'prompt',probe=True)
            self.assertEqual(actual,'model-b')
            cmd=run.call_args.args[1]
            self.assertIn('--effort',cmd)
            self.assertEqual(cmd[cmd.index('--setting-sources')+1],'local')

    def test_rate_windows(self):
        caps={'rateLimits':{'primary':{'usedPercent':72,'windowDurationMins':300},
                            'secondary':{'usedPercent':57,'windowDurationMins':10080}}}
        self.assertIn('28%',pr.windows(caps))
        self.assertIn('43%',pr.windows(caps))
        self.assertIn('未知',pr.windows({}))

    def test_probe_rewrite_and_unavailable_quota(self):
        with patch('routing_ui.quota',side_effect=TimeoutError),patch('routing_ui.routed_call',
                return_value=('OK','model-b')) as probe:
            _,result=ui.inspect_routes([route()],True,threading.Event(),lambda s:None)
            self.assertEqual(probe.call_args.args[1],'Reply with OK only.')
            self.assertIn('型号不同',result[0][0])
            self.assertIn('未知',result[0][0])
            self.assertFalse(result[0][1])

    def test_probe_failure_blocks(self):
        with patch('routing_ui.routed_call',side_effect=RuntimeError('refused')):
            _,result=ui.inspect_routes([route()],True,threading.Event(),lambda s:None)
            self.assertEqual(result[0][1],'refused')

    def test_model_reported(self):
        with patch('providers.credential',return_value='dummy'),patch('providers.http',return_value={
                'model':'model-b','content':[{'type':'text','text':'{"reviewed":[1],"findings":[]}'}]}):
            self.assertEqual(rv.invoke(route(),'check')['reported_model'],'model-b')

    def test_pages_preserve_raw(self):
        raw=rv.RULE+json.dumps({'rules':[],'patches':[dict(file=1,path='a',status='added',
            patch='a'*39000+'END',prior=[])]})
        pages=preview_pages(raw,False)
        self.assertIn('END',pages[-1])
        self.assertLessEqual(max(len(x) for page in pages for x in page.splitlines()),155)
        self.assertEqual(''.join(preview_pages(raw,True)),raw)


if __name__ == '__main__':
    unittest.main()
