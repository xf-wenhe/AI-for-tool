"""Offline cross-provider repro: same code, different wording; no project files or AI calls."""
import itertools
import unittest
from unittest.mock import patch

import reviews


FILE = 'deps/sl_core/lib/ewei_mgr/model/ewei_feedback.dart'
BATCH = [dict(file=1, path=FILE, status='modified')]
Q = ('导入语句与 `class FeedbackAuth` 声明之间原本的空行被替换为孤立的中文语气词 `啊`。'
     '根因：误输入/剪贴板残留字符直接提交，未经过 `dart analyze` 或格式化检查。'
     '触发条件：任何编译、`flutter build` 或 IDE 分析加载该文件时。'
     '影响：解析器在顶层遇到独立语素，无法编译。最小修正：恢复空行。')
M = ('根因：文件顶层新增了孤立字符「啊」，不构成有效的 Dart 声明或指令。'
     '触发条件：编译或分析该文件时。影响：Dart 解析失败。')
W = ('根因：补丁在 import 语句与 class FeedbackAuth 声明之间插入了一个孤立的非 ASCII 标识符/字符「啊」。'
     '触发条件：编译、分析或导入该库。影响：顶层语句无法通过编译。')
ROUTES = {'Qoder': (Q, 'critical', ''), 'CC': (M, 'high', 'test-model'), 'WorkBuddy': (W, 'critical', '')}


def reply(name):
    text, severity, model = ROUTES[name]
    return dict(reviewed=[1], reported_model=model, findings=[
        dict(file=1, start_line=2, end_line=2, content=text, severity=severity, category='other')])


def observe(text, **kwargs):
    return dict(reviews.validate(reply('CC'), BATCH)['findings'][0], content=text, **kwargs)


def merge(*entries, old=()):
    results = [(name, dict(findings=[row], reviewed=[1], checks={})) for name, row in entries]
    return reviews.track(old, results, [name for name, _ in entries], {1: FILE})


class ContentDedupe(unittest.TestCase):
    def test_same_token_different_severity_and_order_reaches_report(self):
        plan = dict(root='test', snap=dict(head='0123', branch='test'), target=reviews.TARGETS[0],
                    preview=dict(reviewable_files=BATCH, excluded_files=[]), old=[], skip={}, folder='test',
                    batches=[BATCH], payloads=['local fixture'])
        for names in (('Qoder', 'CC'), tuple(ROUTES)):
            expected = None
            for order in itertools.permutations(names):
                with patch.object(reviews, 'unchanged', return_value=True), patch.object(reviews, 'save') as save:
                    report, _ = reviews.dispatch(plan, order, notify=lambda _: None, reviewer=lambda name, *_: reply(name))
                data = save.call_args.args[1]
                self.assertTrue(data['complete'])
                self.assertEqual(len(data['issues']), 1)
                row = data['issues'][0]
                self.assertEqual(row['severity'], 'critical')
                self.assertEqual(set(row['sources']), set(names))
                self.assertEqual(data['coverage'], {name: [1] for name in names})
                for name, result in data['successes']:
                    self.assertEqual(row['sources'][name], result['findings'][0])
                    self.assertIn(ROUTES[name][0], report)
                if expected is not None:
                    self.assertEqual(expected, row)
                expected = row

    def test_not_limited_to_one_literal_language_or_path(self):
        for token in ('NOT_CODE', ';', '空格'):
            a = observe(Q.replace('啊', token), path='lib/x.ts', category='bug', start_line=14, end_line=14)
            b = observe('Unexpected token "' + token + '" at top level; parse error.',
                        path='lib/x.ts', start_line=14, end_line=14)
            self.assertEqual(len(merge(('A', a), ('B', b))), 1, token)

    def test_reject_unrelated_or_ambiguous_evidence(self):
        for other in (observe(M.replace('啊', '嗯')), observe(M, start_line=3, end_line=3),
                      observe(M, path='other.dart'), observe(M, category='security'),
                      observe('根因：字符串「啊」没有本地化。影响：界面显示异常。'),
                      observe('根因：解析 `啊` 失败，缺少导入。影响：Dart 编译失败。'),
                      observe('根因：顶层孤立字符「啊」与孤立字符「呃」均导致编译失败。'),
                      observe('根因：顶层孤立字符「啊」是注释中的示例，并非编译失败原因。')):
            self.assertEqual(len(merge(('A', observe(Q)), ('B', other))), 2, other['content'])
        for token in ('[已隐藏]', '[敏感字段已隐藏]'):
            self.assertEqual(len(merge(('A', observe(Q.replace('啊', token))),
                                       ('B', observe(M.replace('啊', token))))), 2)
        self.assertEqual(len(merge(('A', observe(Q, start_line=0, end_line=0)),
                                   ('B', observe(M, start_line=0, end_line=0)))), 2)

    def test_other_defects_same_operation_and_cause_only(self):
        cause = '；根因：refreshView 写回未比较请求编号；触发条件：refreshView() 跨请求回调；影响：旧响应覆盖当前页面的进度'
        a = observe('列表回退' + cause + '。最小修正：核对请求编号。')
        b = observe('进度丢失' + cause + '。最小修复：拒绝过期回调。')
        c = observe('进度丢失' + cause.replace('refreshView()', 'saveView()'))
        d = observe('进度丢失' + cause.replace('写回未比较请求编号', '错误复用旧文件缓存键'))
        rows = merge(('A', a), ('B', b), ('C', c), ('D', d))
        self.assertEqual(set(rows[0]['sources']), {'A', 'B'})
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows, merge(('D', d), ('C', c), ('B', b), ('A', a)))

    def test_historical_duplicate_is_not_shown_twice_or_counted_as_fixed(self):
        old = [dict(observe(text), id=name, state='待核实', sources={name: observe(text)})
               for name, text in [('first', Q), ('second', M)]]
        rows = merge(('A', observe(W)), old=old)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['id'], 'first')
        self.assertEqual(rows[0]['state'], '仍存在')
        checks = dict(first=dict(status='fixed', evidence='ok'), second=dict(status='open', evidence='not fixed'))
        response = dict(reviewed=[1], findings=[], checks=checks)
        rows = reviews.track(old, [('B', response)], ['B'], {1: FILE})
        self.assertEqual([(r['state'], r['checks']['B']['status']) for r in rows], [('仍存在', 'open')])
        self.assertIn('not fixed', rows[0]['checks']['B']['evidence'])
        checks['second'] = checks['first']
        self.assertEqual(reviews.track(old, [('B', response)], ['B'], {1: FILE})[0]['state'], '已复验修复')
        self.assertEqual(reviews.track(old, [('B', response)], ['A', 'B'], {1: FILE})[0]['state'], '需复验')
        self.assertEqual(reviews.track(old, [('B', response)], ['B'], {1: 'missing.dart'})[0]['state'], '未覆盖')
        del checks['second']
        self.assertEqual(reviews.track(old, [('B', response)], ['B'], {1: FILE})[0]['state'], '需复验')
