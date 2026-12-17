"""18:57 selected-tool review acceptance. Tests create local synthetic fixtures only."""
import os
from pathlib import Path
from types import SimpleNamespace
import stat
import tempfile
import unittest
from unittest.mock import patch

import review_policy as p
from test_review_policy import sample, route


class Binding(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.project = self.home/'fixture'
        self.enterContext(patch.object(Path, 'home', return_value=self.home))
        self.enterContext(patch.dict(os.environ, {k:'' for k in p._CONFIG_DIR.values()}))

    def marker(self, root, name):
        path = root/'skills'/name/'SKILL.md'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('PRIVATE_SKILL_TEXT_MUST_NOT_BE_SENT', encoding='utf8')

    def test_four_api_protocols_adapt_shared_globals_never_private_client_profiles(self):
        self.marker(self.project/'.agents','second-review')
        self.marker(self.home/'.agents','code-review')
        self.marker(self.home/'.agents','flutter-code-review')
        self.marker(self.project/'.codex','open-code-review-delegate')
        self.marker(self.home/'.claude','open-code-review-delegate')
        for api in ('openai_chat','openai_responses','anthropic','gemini_native'):
            with self.subTest(api=api), patch.object(Path, 'open', side_effect=AssertionError('skill read')):
                for dart,name in ((False,'code-review'), (True,'flutter-code-review')):
                    rule=p.resolve(api,dart,project=self.project)
                    self.assertEqual(rule.user,(name,))
                    self.assertEqual(rule.project,('second-review',))
                    self.assertIn('共享全局',rule.title)
                    self.assertIn('API',rule.title)
                    self.assertIn('只读',rule.title)
                    self.assertNotIn('Claude',rule.title)
                    self.assertNotIn('open-code-review-delegate',rule.instruction)
                    self.assertNotIn('PRIVATE_SKILL_TEXT',rule.instruction)
                self.assertFalse(p.resolve('unsupported_desktop',True).user)

    def test_cli_and_desktop_summary_names_and_origins_not_interchangeable(self):
        plan = sample()
        plan['root'] = self.project
        self.marker(self.home/'.qoder','code-review')
        self.marker(self.home/'qoder-cli','open-code-review-delegate')
        self.marker(self.home/'.workbuddy','code-review')
        with patch.dict(os.environ,QODER_CONFIG_DIR=str(self.home/'qoder-cli')):
            for app in ('qoder','workbuddy'):
                cli,desktop = p.profile(plan,app),p.profile(plan,app+'_desktop')
                self.assertIn('CLI',cli.title)
                self.assertIn('桌面',desktop.title)
                self.assertIn('只读',cli.title)
                self.assertIn('只读',desktop.title)
                self.assertNotEqual(cli.title,desktop.title)
                self.assertEqual(desktop.user,('code-review',))
            self.assertEqual(p.profile(plan,'qoder').user,('open-code-review-delegate',))
            for app in ('codex','claude','codebuddy'):
                self.assertIn('CLI',p.profile(plan,app).title)
        tags={api:p.message(plan,api,0) for api in p.TAGGED}
        job=p.take_job(plan,[route(api) for api in tags])
        for api, sent in tags.items():
            _,tag=p.client_batch(job,api,sent)
            self.assertTrue(tag and tag in sent)
            self.assertEqual(sent,p.message(job,api,0))
            self.assertNotIn('PRIVATE_SKILL_TEXT',sent)
        self.assertEqual(len(set(job['_review_tags'][api][0] for api in tags)),len(tags))

    def test_real_ocr_selected_file_all_eleven_route_previews_and_receipts(self):
        import json
        import jobs
        import reviews
        from client_review import reviewer_for
        from test_review_scope import init, commit, write
        init(self.project)
        write(self.project,'unselected.py','ignored=0')
        commit(self.project,'baseline')
        write(self.project,'main.py','selected_marker=7')
        write(self.project,'unselected.py','never_send_this_marker=1')
        self.marker(self.home/'.agents','code-review')
        with patch.object(jobs,'HOME',self.home/'reports'):
            plan=reviews.prepare(self.project,reviews.TARGETS[0],selected={'main.py'})
        apis=(*p._TOOLS, *sorted(p.CLIENTS), *sorted(p._DIRECT))
        routes=[route(api) for api in apis]
        expected={api:p.message(plan,api,0) for api in apis}
        for text in expected.values():
            self.assertIn('selected_marker=7',text)
            self.assertNotIn('never_send_this_marker',text)
            self.assertNotIn('unselected.py',text)
            self.assertNotIn('PRIVATE_SKILL_TEXT',text)
        job=p.take_job(plan,routes)
        got={}
        def answer(r,text,cancel):
            api=r.provider.api
            got[api]=text
            result={'reviewed':[1],'findings':[]}
            if api in p.TAGGED:
                result['relay_id']=p.client_batch(job,api,text)[1]
            return result
        def desktop(req):
            got[req.api]=req.prompt
            self.assertTrue(req.submit(json.dumps(dict(reviewed=[1],findings=[],relay_id=req.tag))))
        with patch('client_review.invoke',side_effect=answer), patch.object(reviews,'save',side_effect=lambda folder,data,out:data):
            _,report=reviews.dispatch(job,routes,notify=lambda _:None,reviewer=reviewer_for(job,desktop))
        self.assertTrue(report['complete'],report['failures'])
        self.assertEqual(got,expected)
        self.assertEqual(len(got),11)

    def test_marker_under_linked_project_parent_not_inspected(self):
        root=self.project/'linked-parent'
        marker=root/'nested'/'.codex'/'skills'/'code-review'/'SKILL.md'
        calls=[]
        def lstat(path):
            calls.append(path)
            return SimpleNamespace(st_mode=stat.S_IFREG if path==marker else stat.S_IFDIR,
                st_size=10,st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT if path==root else 0)
        with patch.object(Path,'lstat',lstat):
            self.assertFalse(p._installed(marker.parents[2],'code-review'))
        self.assertNotIn(marker,calls)

if __name__=='__main__':
    unittest.main()
