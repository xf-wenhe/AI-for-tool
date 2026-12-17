import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import tkinter as tk

import providers as pr
import review_cli as clients
import reviews
import routing_ui
from workbench import Bench


class ClientTests(unittest.TestCase):
    def test_session_required_even_on_zero_exit(self):
        with self.assertRaisesRegex(RuntimeError,'未登录'):
            clients.decode('workbuddy',0,'','Authentication required. Please use /login command')
        with patch.object(clients,'qoder_status',return_value=False),patch.object(clients,'run') as run:
            with self.assertRaisesRegex(RuntimeError,'未登录'):
                clients.call(pr.Route(pr.catalog()['Qoder'],'auto','默认'),'private')
            run.assert_not_called()

    def test_noninteractive(self):
        with patch.object(clients,'qoder_status',return_value=True),patch.object(clients,'command',return_value=['node','mock.js']):
            for name in ['WorkBuddy','Qoder','CodeBuddy Code']:
                p=pr.catalog()[name]
                route=pr.Route(p,next(iter(p.models)),'high')
                reply=json.dumps(dict(result='{"reviewed":[1],"findings":[]}',modelUsage={'demo-model':{}}))
                with patch.object(clients,'run',return_value=(0,reply,'')) as call:
                    obj=reviews.invoke(route,'private')
                    self.assertEqual('demo-model',obj['reported_model'])
                    args=call.call_args.args[1]
                    self.assertIn('--no-session-persistence',args)
                    self.assertEqual('',args[args.index('--tools')+1])
                    self.assertIn('--strict-mcp-config',args)
                    self.assertEqual(route.model,args[args.index('--model')+1])
                    flag='--reasoning-effort' if name=='Qoder' else '--effort'
                    self.assertEqual('high',args[args.index(flag)+1])
                    self.assertNotIn('private',args)
                    self.assertEqual(call.call_args.kwargs['stdin'],'private')

    def test_no_response_is_not_success(self):
        for response in ('','{}','{"is_error":true,"result":"oops"}'):
            with self.assertRaises(RuntimeError):
                clients.decode('workbuddy',0,response,'')

    def test_add_remove_restore(self):
        win=tk.Tk()
        win.withdraw()
        self.addCleanup(win.destroy)
        with tempfile.TemporaryDirectory() as d,patch.object(routing_ui,'SETTINGS',Path(d)/'test.json'):
            choices=Bench(win).choices
            for i in range(5):
                choices.add()
            self.assertEqual(len(choices.lines),7)
            for i in range(3):
                choices.remove(choices.lines[-1])
            choices.remove(choices.lines[1])
            choices.lines[1][2].set('custom-model-id')
            choices.save()
            restored=Bench(tk.Toplevel(win)).choices
            self.assertEqual([r.provider.api for r in restored.read()],['codex','workbuddy','qoder'])
            self.assertEqual(restored.lines[1][2].get(),'custom-model-id')
            restored.lines[1][0].set(False)
            self.assertEqual(len(restored.read()),2)
            self.assertTrue(all(widget.winfo_exists() for widget,_ in choices.locked))

    def test_four_routes(self):
        import threading
        providers=pr.catalog()
        routes=[pr.Route(providers[k],next(iter(providers[k].models)),'默认')
                for k in (pr.CODEX,'WorkBuddy','Qoder','CodeBuddy Code')]
        with patch('routing_ui.quota',return_value=('unknown',[])),patch('routing_ui.routed_call',
                return_value=('OK','mock')) as invoke:
            result,values=routing_ui.inspect_routes(routes,True,threading.Event(),lambda _:None)
            self.assertEqual(len(values),4)
            self.assertEqual(invoke.call_count,3)
            self.assertEqual(result,routes)


if __name__=='__main__':
    unittest.main()
