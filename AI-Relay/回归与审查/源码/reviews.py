"""OCR delegation. Fixed read-only review scope, explicit provider dispatch and verification."""
import hashlib
import json
import re
import tempfile
import threading
import time
from queue import Queue, Empty
from pathlib import Path

from jobs import cli, history, mask, previous, run, save
from review_scope import review_scope, unchanged
from providers import Route, DEFAULT, direct, MODEL
import review_policy

TARGETS = ('未提交改动', '最近提交')
MODELS = ('Codex', 'Claude')
SEVERITY = ['critical', 'high', 'medium', 'low']
SECRET = re.compile(r'(?im)-----BEGIN .{0,20}PRIVATE KEY-----|(?:api[_-]?key|password|secret|access[_-]?token)\s*["\x27]?\s*[:=]\s*["\x27][^"\x27\n]{8,}|(?:sk-|ghp_|AKIA)[a-zA-Z0-9_-]{16,}')
RULE = review_policy.READ_ONLY+"""
只报有证据的问题。每条用中文分段写明「根因：」「触发条件：」「影响：」「最小修复：」。

只返回一个 JSON 对象，以下均为数组，无内容填 []：
reviewed 已审编号；skipped 跳过项 {file,reason}。本批文件编号 file 用正整数，不重不漏。
findings 问题 {file,start_line,end_line,severity,category,content}，限已审文件。
新行号未知填 0；severity 取 critical/high/medium/low。
impact 行为变化（字符串数组）；checks 复核本批旧意见 {id,status,evidence}，status 取 open/fixed/unknown。

审查资料：
"""


def review_rules(groups):
    rows=[]
    for group in groups:
        if SECRET.search(group['rule']):
            raise ValueError('审查规则含疑似凭证，未派发。')
        rows.append(dict(files=group['files'],rule=group['rule']))
    return rows


def cli_failure(stderr,stdout):
    # CLI output can contain prompts, account details and tokens. Only emit fixed labels.
    if 'unauthorized client detected' in (stderr+stdout).lower():return '供应商拒绝当前客户端，请核对客户端授权'
    lines=[line for line in (stderr+'\n'+stdout).splitlines()
           if re.search(r'(?i)\berror\b|unexpected status|^fatal:|^unauthorized',line)]
    detail='\n'.join(lines)
    for pattern,hint in [
        ('refresh_token_reused','刷新凭据已被使用，请重新授权'),
        ('token_expired|token has expired','登录凭据过期，请重新授权'),
        ('invalidated|revoked','凭据已失效，请重新授权'),
        ('model_not_found|model .*not supported','当前账号或 CLI 不支持所选模型'),
        ('unknown feature|unexpected argument|upgrade your client','CLI 版本不兼容'),
        ('usage_limit_reached|usage limit|rate limit|insufficient_quota','额度或速率受限'),
        ('certificate|tls handshake','TLS 证书校验或握手失败'),
        ('dns error|failed to lookup','域名解析失败')]:
        if re.search(pattern,detail,re.I):return hint
    status=re.findall(r'(?i)\b(?:HTTP(?:/[\d.]+)?|status(?: code)?|response)[: =]+([45]\d\d)\b',detail)
    if status:
        code=status[-1]
        return 'HTTP '+code+' · '+{'400':'请求参数无效','401':'服务拒绝凭据，请重新授权',
            '403':'无访问权限','404':'接口或模型不存在','429':'额度或速率受限'}.get(code,'上游请求失败')
    if re.search(r'(?i)unauthorized|not logged in',detail):return '需要授权'
    if re.search(r'(?i)connection|network|timed out|stream disconnected',detail):return '网络连接中断或超时'
    return '未确认失败原因，请核对 CLI 版本、模型和授权'


def routed_call(route, payload, cancel=None, probe=False):
    via_proxy=route.provider.source[:1]==('cc-claude',)
    independent=route.provider.source[:1]==('independent-claude',)
    api = 'claude' if via_proxy or independent else route.provider.api
    if api in ('qoder','workbuddy','codebuddy'):
        from review_cli import call
        return call(route,payload,cancel,probe)
    if api not in ('codex','claude'):
        return direct(route,payload,probe,cancel)
    # No project path or working tree is exposed as the CLI working directory.
    with tempfile.TemporaryDirectory(prefix='relay-review-') as work:
        if api == 'codex':
            output = Path(work) / 'answer.txt'
            cmd = [*cli('codex'), 'exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check',
                   '--sandbox', 'read-only', '--disable', 'shell_tool', '--disable', 'apps',
                   '--disable', 'plugins', '--disable', 'multi_agent', '-c', 'web_search="disabled"',
                   '--color', 'never', '-o', str(output), '--model',route.model]
            if route.effort != DEFAULT:
                cmd += ['-c', 'model_reasoning_effort='+json.dumps(route.effort)]
            cmd.append('-')
        else:
            cmd = [*cli('claude'), '-p', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
                   '--permission-mode', 'dontAsk', '--output-format','json','--setting-sources','local',
                   '--model',route.model]
            if route.effort != DEFAULT:
                cmd += ['--effort',route.effort]
        options={}
        if via_proxy:
            from providers import claude_proxy
            options['claude_proxy_url']=claude_proxy(route.provider)
            cmd.append('--bare')
        if independent:
            from claude_bridge import invoke as bridge_call
            (code,text,err),reported=bridge_call(work,cmd,route,payload,cancel,probe,run)
        else:
            code, text, err = run(work, cmd, stdin=payload, timeout=60 if probe else 480, cancel=cancel,
                                  check=False, isolated=api,**options)
        if code:
            raise RuntimeError(f'{api} CLI 退出 {code} · '+cli_failure(err,text))
        if api == 'codex':
            return output.read_text(encoding='utf8'), ''
        obj = json.loads(text)
        if obj.get('is_error'):
            if via_proxy or independent:raise RuntimeError('Claude Code 代理调用失败 · '+cli_failure(err,text))
            raise RuntimeError('Claude 官方账号调用失败，请检查独立登录态。')
        actual = reported if independent else next(iter(obj.get('modelUsage') or {}),'')
        return obj['result'], actual if MODEL.fullmatch(actual) else ''


def invoke(route, payload, cancel=None):
    text, actual = routed_call(route, payload, cancel)
    text = re.sub(r'^' + chr(96)*3 + r'(?:json)?\s*|\s*' + chr(96)*3 + r'$', '', text.strip(), flags=re.I)
    try:
        data = json.loads(text)
        data['reported_model'] = actual
        return data
    except (ValueError,TypeError):
        raise ValueError('模型未返回合法 JSON 审查结果') from None


def _masked(text):
    # Avoid leaving the value after "Authorization: Bearer" or a multi-cookie header.
    text = re.sub(r'(?im)\b(?:authorization|(?:set-)?cookie)["\x27]?\s*[:=][^\r\n]+', '[敏感字段已隐藏]', text)
    return mask(SECRET.sub('[敏感字段已隐藏]', text))


class InvalidFileReference(ValueError):
    """Report fixed field/type metadata without keeping a model's rejected value."""
    def __init__(self, field, value):
        super().__init__('文件编号必须是本批有效整数')
        self.field = field
        self.reason = {
            int: '整数不在本批范围',
            str: '文本不是本批整数编号',
            bool: '布尔值不是编号',
            float: '浮点数不是编号',
            dict: '对象不是编号',
            list: '数组不是编号',
            type(None): '编号缺失或为 null',
        }.get(type(value), '编号类型无效')


def validate(obj, batch):
    """Trust only explicit integer IDs from this batch; never persist arbitrary reply fields."""
    allowed = {p['file']: p for p in batch}
    if not isinstance(obj, dict) or any(not isinstance(obj.get(k), list) for k in ('reviewed', 'findings')):
        raise ValueError('审查结果缺少覆盖范围或问题列表')
    if any(not isinstance(obj.get(k, []), list) for k in ('checks', 'skipped', 'impact')):
        raise ValueError('审查结果列表格式不正确')

    def file_id(i, field):
        if type(i) is not int or i <= 0 or i not in allowed:
            raise InvalidFileReference(field, i)
        return i

    def content(text):
        if not isinstance(text, str) or not text.strip():
            raise ValueError('审查意见或证据为空')
        return _masked(text.strip())

    reviewed = [file_id(i, f'reviewed[{n}]') for n, i in enumerate(obj['reviewed'])]
    seen = set(reviewed)
    if len(seen) != len(reviewed):
        raise ValueError('已审文件编号重复')
    skipped = {}
    for n, s in enumerate(obj.get('skipped', [])):
        i = file_id(s.get('file') if isinstance(s, dict) else None, f'skipped[{n}].file')
        if i in seen or i in skipped:
            raise ValueError('已审与跳过的文件编号重复或冲突')
        skipped[i] = content(s.get('reason'))
    if not reviewed and not skipped:
        raise ValueError('未返回任何文件的审查状态')

    actual = obj.get('reported_model')
    actual = actual if isinstance(actual, str) and MODEL.fullmatch(actual) and not SECRET.search(actual) else ''
    findings = []
    for n, f in enumerate(obj['findings']):
        i = file_id(f.get('file') if isinstance(f, dict) else None, f'findings[{n}].file')
        if i not in seen or f.get('severity') not in SEVERITY:
            raise ValueError('问题不属于已审文件，或缺少有效的严重级别')
        start, end = f.get('start_line', 0), f.get('end_line', 0)
        if type(start) is not int or type(end) is not int or min(start, end) < 0:
            raise ValueError('问题行号须为非负整数')
        category = f.get('category')
        if category not in ('bug','security','performance','maintainability','test','style','documentation','other'):
            category = 'other'
        findings.append(dict(file=i, path=allowed[i]['path'], start_line=start, end_line=max(start, end),
                             category=category, severity=f['severity'], content=content(f.get('content')),
                             reported_model=actual))
    checks = {}
    prior = {x['id'] for item in batch for x in item.get('prior', [])}
    for c in obj.get('checks', []):
        if (not isinstance(c, dict) or not isinstance(c.get('id'), str) or c['id'] not in prior
                or c['id'] in checks or c.get('status') not in ('open', 'fixed', 'unknown')):
            raise ValueError('复验编号或状态无效')
        checks[c['id']] = dict(status=c['status'], evidence=content(c.get('evidence')))
    return dict(reviewed=reviewed, findings=findings, skipped=skipped, checks=checks,
                reported_model=actual, impact=[content(x) for x in obj.get('impact', [])])


def latest(folder):
    return next((x['issues'] for x in previous(folder) if not x['stale'] and x.get('successes')), [])


def patch_problem(patch):
    if patch is None:
        return '敏感文件名'
    if not patch.strip() or len(patch) > 40000:
        return '空补丁或补丁过大'
    if '\x00' in patch or 'GIT binary patch' in patch or re.search(r'(?m)^Binary files .* differ$', patch):
        return '二进制文件'
    if SECRET.search(patch):
        return '疑似敏感补丁'
    return ''


def prepare(root, target, cancel=None, selected=None, progress=None):
    if selected is not None and not selected:
        raise ValueError('请至少勾选一个审查文件')
    if target not in TARGETS:
        raise ValueError('未知审查范围')
    recent = target == TARGETS[1]
    scope = review_scope(root,recent,selected,cancel,progress)
    if progress:progress(0,0,'生成所选文件补丁')
    snap = scope.snap
    preview = scope.preview(selected, cancel)
    files = preview['reviewable_files']
    if not files:
        raise ValueError(('未选出可审查文件。请检查工作区、排除规则或选择最近提交。' if scope.ocr_fallback
                          else 'OCR 未选出可审查文件。请检查工作区、排除规则或选择最近提交。'))
    folder = history(root, snap['branch'], 'reviews')
    old = [x for x in latest(folder) if x['state'] != '已复验修复']
    patches, skip = [], {}
    diffs = scope.diffs((entry['path'] for entry in files), cancel)
    for index, entry in enumerate(files, 1):
        path = entry['path']
        patch=diffs[index-1]
        problem = patch_problem(patch)
        if problem:
            skip[index] = problem
            continue
        patches.append(dict(file=index, path=path, status=entry['status'], patch=patch,
                            prior=[{k:x[k] for k in ('id','content','start_line')} for x in old if x['path'] == path]))
    batches, pack, size = [], [], 0
    for patch in patches:
        n = len(json.dumps(patch, ensure_ascii=False))
        if pack and (size+n > 42000 or len(pack) >= 10):
            batches.append(pack)
            pack, size = [], 0
        pack.append(patch)
        size += n
    if pack:
        batches.append(pack)
    payloads = []
    for batch in batches:
        groups = scope.rules([x['path'] for x in batch], cancel)
        if {p['path'] for p in batch} != {path for g in groups for path in g['files']}:
            raise RuntimeError('OCR 未返回全部文件规则')
        body = json.dumps(dict(rules=review_rules(groups), patches=batch),
                          ensure_ascii=False, separators=(',', ':'))
        if SECRET.search(body):
            raise ValueError('规则或补丁含疑似凭证，未派发。')
        # Qt normalizes these five characters when selecting/copying text. Escape
        # only those in JSON, leaving paths readable and the decoded diff exact.
        for ch in '\xa0\u2028\u2029\ufdd0\ufdd1':
            body = body.replace(ch, f'\\u{ord(ch):04x}')
        payloads.append(RULE + body)
    if progress:progress(0,0,'复核补丁与 Git 状态')
    if not unchanged(root, snap, recent, cancel, progress):
        raise ValueError('准备期间代码已变化，请重新预览。')
    plan=dict(root=root, target=target, snap=snap, preview=preview, folder=folder, old=old,
                batches=batches, payloads=payloads, skip=skip, dirs=sorted(scope.dirs),
                ocr_fallback=scope.ocr_fallback,
                selected_excluded=[f for f in preview['excluded_files']
                                   if selected is not None and f['path'] in selected])

    review_policy.load_profiles(plan)
    return plan

def describe(plan):
    preview, snap = plan['preview'], plan['snap']
    kind = ('本地 Git 选取范围（未检测到 OCR，交由当前模型直接审查）' if plan.get('ocr_fallback')
            else 'OCR 本地选取范围与规则')
    lines = [f"{plan['root']}    {snap['branch']}    {snap['head'][:12]}",
             f"{kind} · {plan['target']}    可审 {len(preview['reviewable_files'])}    排除 {len(preview['excluded_files'])}    {len(plan['batches'])} 批",
             '']
    for i, f in enumerate(preview['reviewable_files'], 1):
        lines.append(f"{i}. {f['status']}  {f['path']}  {plan['skip'].get(i, '')}")
    for f in preview['excluded_files']:
        lines.append(f"排除 {f['path']}  {f.get('reason','OCR')}")
    return '\n'.join(lines)


# A concrete token at file scope is stronger evidence than two models' different
# guesses about how it got there. Keep the literal case-sensitive; do not infer
# the language's syntax, translate identifiers, or generalise across locations.
_STRAY = re.compile(
    r'(?:孤立|多余|游离|残留|意外|额外|非法|误插入|混入|多出|独立|stray|unexpected|extraneous)'
    r'(?:的|一个|单个|中文|非 *ASCII|英文|顶层|标识符|符号|全角|字符|语气词|文字|token|character|identifier|/| ){0,10}'
    r"""([`"'「『“‘])(\w{1,64}|[^\s\w`"'「」『』“”‘’]{1,3})([`"'」』”’])""", re.I)
_PAIRS = {'「': '」', '『': '』', '“': '”', '‘': '’'}


def _stray_token(text):
    if len(text) > 4096 or '已隐藏' in text:
        return None
    if not re.search(r'编译|语法|解析|有效[^\n，。；]{0,30}声明|syntax|compile|parse error|unexpected token', text, re.I):
        return None
    # Ignore examples or commands in suggested fixes, not evidence from the title/root.
    description = re.split(r'(?:触发条件|影响|建议|修复|最小修正)\s*[:：]', text, maxsplit=1)[0]
    if re.search(r'并非|不是因为|注释|示例|字符串|\b(?:comment|string|not (?:a |an )?(?:stray|unexpected))\b', description, re.I):
        return None
    if not re.search(r'顶层|(?:导入|import).{0,64}(?:声明|class)|top[- ]level|file scope', description, re.I):
        return None
    tokens = {token for left, token, right in _STRAY.findall(description) if _PAIRS.get(left, left) == right}
    return next(iter(tokens)) if len(tokens) == 1 else None


def _issue_key(f, model=''):
    # A shared line or category alone is never proof that two defects are identical.
    text = f['content'].strip()
    if model and text.startswith(model):
        text = re.sub(r'^'+re.escape(model)+r'[\s:：]+', '', text, count=1)
    def normal(s):
        return re.sub(r'\s+', ' ', s).strip().rstrip('。.!！ ')

    location = f['path'], f['start_line'], f.get('end_line') or f['start_line']
    if f['start_line'] and f.get('category', 'other') in ('other', 'bug', 'correctness'):
        token = _stray_token(text)
        if token:
            return (*location, ('stray-token', token))

    parts = re.split(r'(?:^|[\n。；;])[ \t]*(根因|触发条件|影响|证据|复现|验证建议|修复建议|最小修正|最小修复)[ \t]*[:：]', text)
    words = dict(zip(parts[1::2], map(normal, parts[2::2])))
    key = normal(text) or f['content']
    if f['start_line'] and len(words) == len(parts)//2:
        cause, trigger, impact = (words.get(s,'') for s in ('根因','触发条件','影响'))
        # A shared symptom and trigger are not evidence of a shared root cause.
        if (min(len(cause),len(trigger),len(impact)) >= 8
                and re.search(r'[A-Za-z_]\w{2,}', trigger, re.ASCII)
                and '已隐藏' not in cause + trigger + impact):
            key = (cause, trigger, impact)
        elif not cause and not trigger and not impact and len(normal(parts[0])) >= 12:
            key = normal(parts[0])
    return (*location, key)


def _observation_rank(f):
    return SEVERITY.index(f['severity']), f['content'], f.get('category', ''), f.get('reported_model', '')


def _prior_checks(group, ids, results):
    """Older reports can have several IDs for one issue. Never assume an omitted check passed."""
    checks = {}
    for model, res in results:
        if not ids.intersection(res['reviewed']):
            continue
        votes = {x['id']: res['checks'][x['id']] for x in group if x['id'] in res['checks']}
        if not votes:
            continue
        if len(group) == 1:
            checks[model] = next(iter(votes.values()))
        else:
            states = {v['status'] for v in votes.values()}
            fixed = states == {'fixed'} and len(votes) == len(group)
            status = 'open' if 'open' in states else 'fixed' if fixed else 'unknown'
            evidence = '\n'.join(f"#{k} {v['status']}  {v['evidence']}" for k, v in votes.items())
            checks[model] = dict(status=status, evidence=evidence)
    return checks


def track(prior, results, models, paths):
    """Merge evidence deterministically, retaining the full per-route observations."""
    by_key, groups, file_ids = {}, {}, {}
    for i, path in paths.items():
        file_ids.setdefault(path, set()).add(i)
    for old in prior:
        origin = next((m for m, f in old.get('sources', {}).items() if f.get('content') == old['content']), '')
        groups.setdefault(_issue_key(old, origin), []).append(old)
    for key, group in groups.items():
        old = min(group, key=lambda x: (SEVERITY.index(x['severity']), x['id']))
        ids = file_ids.get(old['path'], set())
        checks = _prior_checks(group, ids, results)
        x = dict(old, state='需复验' if ids else '未覆盖', checks=checks, sources={})
        votes = [v['status'] for v in checks.values()]
        if 'open' in votes:
            x['state'] = '仍存在'
        elif set(checks) == set(models) and votes and all(v == 'fixed' for v in votes):
            x['state'] = '已复验修复'
        by_key[key] = x
    for model, res in results:
        for f in res['findings']:
            key = _issue_key(f, model)
            match = by_key.get(key)
            if not match:
                identity = hashlib.sha256(json.dumps(key, ensure_ascii=False).encode()).hexdigest()[:10]
                match = dict(f, id=identity, state='待核实', checks={}, sources={})
                by_key[key] = match
            elif match['state'] != '待核实':
                match['state'] = '仍存在'
            rank = _observation_rank(f)
            if not match['sources'] or rank < _observation_rank(match):
                match.update(f)
            old = match['sources'].get(model)
            if not old or rank < _observation_rank(old):
                match['sources'][model] = f
    return sorted(by_key.values(), key=lambda f: (SEVERITY.index(f['severity']), f['path'], f['start_line'],
                                                  -len(f['sources']), f['id']))


class _NotDispatched(RuntimeError):
    """A batch that never reached its transport."""


def _error(exc, cancel):
    reason = _masked(str(exc)).strip()[:540] or type(exc).__name__
    if isinstance(exc, _NotDispatched):
        return '已取消', '取消前尚未派发'
    if reason == '已取消' or (cancel and cancel.is_set() and reason=='已取消或等待客户端超时'):
        return '已取消', '任务已取消，已发送的请求无法撤回'
    if isinstance(exc, TimeoutError) or re.search('超时|timed? ?out', reason, re.I):
        return '超时', reason
    return '失败', reason


ROUTE_TIMEOUT = 480


def _run_routes(models, batches, worker, cancel, timeout, progress, returned):
    # Keep at most two active routes. Each owns a deadline spanning all its
    # batches. Queued routes do not consume their time budget.
    queued=list(models)
    events=Queue()
    active={}
    starts={}
    ends={}
    states=dict.fromkeys(models,'等待')
    attempts={}
    replied=set()
    threads=[]

    def execute(m,stop):
        for i in range(batches):
            if stop.is_set():return
            try:
                result=worker(m,i,stop),'',''
            except Exception as exc:
                result=None,*_error(exc,stop)
            events.put((m,i,result,time.monotonic()))
            if result[1]=='超时':return

    def finish(m,state,when):
        states[m]=state
        ends[m]=when
        if m in active:active.pop(m).set()
        for i in range(batches):
            if (m,i) not in attempts:
                reason='线路超时，已停止剩余批次' if state=='超时' else (
                    '任务已取消，已发送的请求无法撤回' if m in starts else '取消前尚未派发')
                attempts[m,i]=None,state,reason

    def accept(m,i,result,when):
        if m not in active:return
        if when>=starts[m]+timeout:
            finish(m,'超时',starts[m]+timeout)
            return
        attempts[m,i]=result
        if result[0] is not None and m not in replied:
            replied.add(m)
            if returned:returned(len(replied),len(models))
        if result[1]=='超时':
            finish(m,'超时',when)
        elif i+1==batches:
            failed=any(attempts[m,j][0] is None for j in range(batches))
            finish(m,'失败' if failed else '成功',when)

    def snapshot():
        now=time.monotonic()
        return tuple((m,states[m],round(ends.get(m,now)-starts[m],2) if m in starts else None)
                     for m in models)

    last=None
    try:
        while queued or active:
            while not events.empty():accept(*events.get_nowait())
            if cancel and cancel.is_set():
                for m in list(active)+queued:finish(m,'已取消',time.monotonic())
                queued.clear()
                break
            now=time.monotonic()
            for m in list(active):
                if now>=starts[m]+timeout:finish(m,'超时',starts[m]+timeout)
            while queued and len(active)<2:
                m=queued.pop(0)
                starts[m]=time.monotonic()
                active[m]=threading.Event()
                thread=threading.Thread(target=execute,args=(m,active[m]),daemon=True)
                threads.append(thread)
                thread.start()
            rows=snapshot()
            key=tuple((m,state,None if elapsed is None else int(elapsed)) for m,state,elapsed in rows)
            if progress and key!=last:
                progress(rows,bool(replied))
                last=key
            if active:
                try:accept(*events.get(timeout=.05))
                except Empty:pass
        if progress and not (cancel and cancel.is_set()):progress(snapshot(),bool(replied))
    finally:
        for stop in active.values():stop.set()
        # Pipe supervisors terminate their own process trees independently of
        # worker I/O. A stuck network library must not hold the report hostage.
        until=time.monotonic()+3
        for thread in threads:thread.join(max(0,until-time.monotonic()))
    return attempts,snapshot()


def dispatch(plan, models, notify=print, cancel=None, reviewer=invoke, progress=None, returned=None, merge=None, checking=None, route_timeout=ROUTE_TIMEOUT):
    routes = {r.label if isinstance(r,Route) else r:r for r in models}
    if reviewer is invoke and not all(isinstance(r, Route) for r in routes.values()):
        raise ValueError('请明确选择供应商、模型与强度')
    models = list(routes)
    if not models or not plan['batches']:
        raise ValueError('没有可派发的模型或补丁。')
    if not unchanged(plan['root'], plan['snap'], plan['target'] == TARGETS[1],cancel,checking):
        raise ValueError('代码已变化，未发送，请重新预览。')
    paths = {i:f['path'] for i,f in enumerate(plan['preview']['reviewable_files'], 1)}
    successes, failures = [], []
    cover = {m:set() for m in models}
    reasons = {m:dict(plan['skip']) for m in models}

    def worker(m,i,stop):
        if stop.is_set() or (cancel and cancel.is_set()):
            raise _NotDispatched('已取消')
        notify(f'{m}  审查第 {i+1}/{len(plan["batches"])} 批…')
        api=routes[m].provider.api if isinstance(routes[m],Route) else 'direct'
        payload=review_policy.message(plan,api,i)
        if stop.is_set() or (cancel and cancel.is_set()):
            raise _NotDispatched('已取消')
        response=reviewer(routes[m],payload,stop)
        if stop.is_set() or (cancel and cancel.is_set()):raise RuntimeError('已取消')
        return validate(response,plan['batches'][i])

    attempts,timings=_run_routes(models,len(plan['batches']),worker,cancel,route_timeout,progress,returned)
    outcomes={m:(state,elapsed) for m,state,elapsed in timings}
    route_results = []
    for m in models:
        route = routes[m]
        name = route.provider.name if isinstance(route, Route) else m
        chosen = route.model if isinstance(route, Route) and not route.provider.api.endswith('_desktop') else ''
        api = route.provider.api if isinstance(route, Route) else ''
        errors, reported, count = [], [], 0
        uncovered = {paths[n]:dict(kind='未派发', reason=reason)
                     for n, reason in plan['skip'].items() if n in paths}
        for i, batch in enumerate(plan['batches']):
            obj, state, reason = attempts[m, i]
            if obj is None:
                if reason == '取消前尚未派发':
                    kind = '未派发'
                elif api.endswith('_desktop') and reason in (
                        '已跳过客户端', '本批未继续客户端手动交接，未自动重发。'):
                    kind = '跳过'
                elif api in ('workbuddy', 'qoder', 'codebuddy', 'codex', 'claude') and re.match(
                        r'^(?:WorkBuddy|Qoder|CodeBuddy Code|Codex|Claude(?: Code)?) CLI 未登录(?:[，。或]|$)', reason):
                    kind = '需登录'
                else:
                    kind = state
                failures.append(f'{m} 第 {i+1} 批{kind}  {reason}')
                errors.append(dict(batch=i+1, state=state, reason=reason, kind=kind))
                reasons[m].update({p['file']:state for p in batch})
                uncovered.update({p['path']:dict(kind=kind, reason=reason) for p in batch})
                continue
            successes.append((m, obj))
            cover[m].update(obj['reviewed'])
            reasons[m].update(obj['skipped'])
            for item in batch:
                n = item['file']
                if n in obj['skipped']:
                    uncovered[item['path']] = dict(kind='跳过', reason=obj['skipped'][n])
                elif n not in obj['reviewed']:
                    uncovered[item['path']] = dict(kind='未确认', reason='模型未确认覆盖')
            count += len(obj['findings'])
            if obj['reported_model'] and obj['reported_model'] not in reported:
                reported.append(obj['reported_model'])
        missing = {paths[n]:reasons[m].get(n, '模型未确认覆盖') for n in paths if n not in cover[m]}
        state = ('部分失败' if cover[m] else errors[0]['state']) if errors else ('有跳过' if missing else '已返回')
        route_results.append(dict(label=m, name=name, selected=chosen, reported=reported, state=state,
                                  outcome=outcomes[m][0],elapsed_seconds=outcomes[m][1],
                                  errors=errors, missing=missing, reviewed=len(cover[m]), count=count,
                                  api=api, uncovered={path:uncovered.get(path, dict(kind='未确认', reason=reason))
                                                      for path, reason in missing.items()}))
    early = bool(merge and merge.is_set())
    try:
        stale = not unchanged(plan['root'], plan['snap'], plan['target'] == TARGETS[1],
                              None if early else cancel)
    except (RuntimeError, ValueError, OSError):
        stale = True
    issues = track(plan['old'], successes, models, paths)
    cancelled = bool(cancel and cancel.is_set())
    excluded = plan.get('selected_excluded', [])
    complete = bool(paths) and not (stale or cancelled or failures or excluded) and all(set(paths) == v for v in cover.values())
    status = '过期，未更新跟踪' if stale else '审查完成' if complete else '覆盖不完整，请勿视为通过'
    if cancelled and not stale:
        status = '已提前合并，覆盖不完整' if early else '已取消，覆盖不完整'
    status += '    '+'  '.join(f'{kind} {sum(state==kind for _,state,_ in timings)}'
                                for kind in ('成功','失败','超时','已取消') if kind!='已取消' or cancelled)
    lines = [status + '    模型意见需核实，未执行修复或提交。']
    lines.extend(f"已选未发送  {f['path']}  {f.get('reason', '本机排除')}" for f in excluded)
    for result in route_results:
        m = result['label']
        n = result['reviewed']
        rate = n/len(paths) if paths else 0
        duration=result['elapsed_seconds']
        clock='未启动' if duration is None else f'{int(duration)//60:02d}:{int(duration)%60:02d}'
        lines.append(f"{m}    {result['outcome']}  {clock}    可审 {len(paths)}    已审 {n}    未覆盖 {len(paths)-n}    覆盖率 {rate:.1%}")
        actual = sorted({s['reported_model'] for k,s in successes if k==m and s.get('reported_model')})
        if actual:
            lines.append('  审查响应模型  ' + ', '.join(actual))
        if m in plan.get('preflight',{}):
            lines.append('  派发前  ' + plan['preflight'][m])
        for path, detail in result['uncovered'].items():
            lines.append(f"  {path}  {detail['kind']}  {detail['reason']}")
    lines += failures + ['', '问题与复验跟踪']
    if not issues:
        lines.append('已返回的结果中没有问题记录。' if successes else '没有有效审查结果。')
    for x in issues:
        lines.append(f"\nP{SEVERITY.index(x['severity'])}  {x['state']}  #{x['id']}  {x['path']}:{x['start_line']}  {x['category']}")
        if not x['sources']:
            lines.append('上次意见  ' + x['content'])
        for m, f in x['sources'].items():
            actual = '回报 '+f['reported_model'] if f.get('reported_model') else '未回报实际型号'
            lines.append(f"{m}  {actual}  P{SEVERITY.index(f['severity'])}  {f['content']}")
        for m, v in x['checks'].items():
            lines.append(f"{m}  {v['status']}  {v['evidence']}")
    lines += ['', '行为变化']
    lines += [f'{m}  {s}' for m,obj in successes for s in obj['impact']] or ['未报告具体变化。']
    lines += ['', describe(plan)]
    out = '\n'.join(lines)
    return out, save(plan['folder'], dict(stale=stale, complete=complete, issues=issues,
        route_results=route_results, selected_excluded=excluded, cancelled=cancelled, early_merge=early,
        snapshot=plan['snap'], scope=plan['target'], preflight=plan.get('preflight',{}), successes=successes, failures=failures,
        coverage={m:sorted(v) for m,v in cover.items()}, files=paths, excluded=plan['preview']['excluded_files']), out)
