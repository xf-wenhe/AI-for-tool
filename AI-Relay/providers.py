"""Per-job routing. Never change CC Switch's global selection or keep tokens in job records."""
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import threading
import tomllib
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from urllib import request, error, parse

from jobs import FLAGS, cli

DB = Path.home() / '.cc-switch/cc-switch.db'
CACHE = Path.home() / '.codex/models_cache.json'
CODEX = 'OpenAI · ChatGPT'
CLAUDE = 'Anthropic · Claude Code'
DEFAULT = '默认'
LEVELS = (DEFAULT, 'low', 'medium', 'high', 'xhigh', 'max')
MODEL = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9:/._+-]{0,150}(?:\[1[Mm]\])?')


@dataclass(frozen=True)
class Provider:
    name: str
    api: str
    url: str
    models: dict = field(repr=False)
    source: tuple = ()
    auth: str = ''
    reason: str = ''

    @property
    def host(self):
        return parse.urlsplit(self.url).netloc


@dataclass(frozen=True)
class Route:
    provider: Provider
    model: str
    effort: str

    def __post_init__(self):
        p = self.provider
        if p.reason:
            raise ValueError(p.reason)
        if not MODEL.fullmatch(self.model):
            raise ValueError('请输入有效模型 ID')
        if self.effort not in p.models.get(self.model, LEVELS):
            raise ValueError(f'{self.model} 不支持所选强度')

    @property
    def label(self):
        return f'{self.provider.name} / {self.model} / {self.effort}'


def codex_models():
    try:
        models = json.loads(CACHE.read_text(encoding='utf8'))['models']
        return {m['slug']:(DEFAULT, *(v['effort'] for v in m['supported_reasoning_levels']))
                for m in models if m.get('visibility') == 'list'}
    except (ValueError, KeyError, OSError, TypeError):
        return {}


def provider_record(app, sid, name, settings, meta):
    obj = json.loads(settings)
    metadata = json.loads(meta or '{}')
    if app == 'codex':
        cfg = tomllib.loads(obj.get('config',''))
        entry = cfg.get('model_providers',{}).get(cfg.get('model_provider'),{})
        url = entry.get('base_url','')
        api = 'openai_responses' if entry.get('wire_api') == 'responses' else 'openai_chat'
        token = (obj.get('auth') or {}).get('OPENAI_API_KEY')
        models = {cfg.get('model'): LEVELS}
        for m in (obj.get('modelCatalog') or {}).get('models', []):
            models[m.get('model')] = (DEFAULT, *(m.get('reasoningLevels') or LEVELS[1:]))
        auth = 'bearer'
    else:
        env = obj.get('env') or {}
        api = metadata.get('apiFormat') or 'anthropic'
        url = env.get('ANTHROPIC_BASE_URL','')
        auth = 'key' if env.get('ANTHROPIC_API_KEY') and not env.get('ANTHROPIC_AUTH_TOKEN') else 'bearer'
        token = env.get('ANTHROPIC_AUTH_TOKEN') or env.get('ANTHROPIC_API_KEY')
        names = [env.get('ANTHROPIC_MODEL'), obj.get('model')]
        names.extend(v for k,v in env.items() if k.startswith('ANTHROPIC_DEFAULT_') and k.endswith('_MODEL'))
        models = {m:LEVELS for m in names if m not in ('opus','sonnet','haiku','default')}
    models = {m:v for m,v in models.items() if m and MODEL.fullmatch(m)}
    u = parse.urlsplit(url)
    reason = ''
    if not token or not str(token).strip() or token in ('PROXY_MANAGED','placeholder'):
        reason = '此配置没有可直连的凭证，不能使用专属 OAuth 转接。'
    elif not u.hostname or not (u.scheme == 'https' or
            (u.scheme == 'http' and u.hostname in ('localhost','127.0.0.1','::1'))):
        reason = '仅支持 HTTPS 或本机回环地址'
    elif u.username or u.password or u.query or u.fragment:
        reason = '不支持 URL 中携带认证或参数'
    elif api not in ('anthropic','openai_chat','openai_responses','gemini_native'):
        reason = '暂不支持该协议'
    if api == 'gemini_native':
        models = {k:(DEFAULT,'low','medium','high') for k in models}
    if u.hostname == 'api.deepseek.com':
        models = {k:(DEFAULT,'low','high','max') for k in models}
    label = name + (' · Responses' if app == 'codex' else ' · CC')
    return Provider(label, api, url.rstrip('/') if not reason else '', models, (app,sid), auth, reason), token


def catalog():
    out = {CODEX:Provider(CODEX, 'codex', 'https://chatgpt.com', codex_models()),
           CLAUDE:Provider(CLAUDE, 'claude', 'https://api.anthropic.com',
                           {m:LEVELS for m in ('claude-opus-5','claude-sonnet-5','claude-haiku-5-5')})}
    wb = {m:(DEFAULT,'minimal',*LEVELS[1:]) for m in
          ('auto','glm-5v-turbo','glm-5.1','glm-5.0-turbo','glm-5.0','glm-4.7',
           'kimi-k2.5','minimax-m2.7','deepseek-v3-2-volc')}
    out['WorkBuddy']=Provider('WorkBuddy','workbuddy','cli://WorkBuddy',wb)
    out['Qoder']=Provider('Qoder','qoder','cli://Qoder',{
        **{m:LEVELS for m in ('auto','efficient','ultimate')},
        'Qwen3.8-Max':(DEFAULT,'low','medium','xhigh'),
        'Kimi-K3':(DEFAULT,'low','high','max'),
        'GLM-5.3':(DEFAULT,'low','high','max'),
        'DeepSeek-V4-Pro':(DEFAULT,'high','max')})
    out['CodeBuddy Code']=Provider('CodeBuddy Code','codebuddy','cli://CodeBuddy',
                                  {m:(DEFAULT,'minimal',*LEVELS[1:]) for m in
                                   ('default-model','fast-model','balanced-model','primary-model','deep-model')})
    if DB.exists():
        with closing(sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True,timeout=1)) as db:
            for record in db.execute("""select app_type,id,name,settings_config,meta from providers
                  where app_type in ('codex','claude') and coalesce(category,'')!='official'
                  order by app_type,sort_index,name"""):
                try:
                    p, _ = provider_record(*record)
                    out[p.name] = p
                except (TypeError, ValueError, AttributeError, KeyError):
                    continue
    return out


def credential(p):
    with closing(sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True)) as db:
        row = db.execute('select app_type,id,name,settings_config,meta from providers where app_type=? and id=?',
                         p.source).fetchone()
    if row:
        current, token = provider_record(*row)
        if not current.reason and current == p:
            return token
    raise ValueError('供应商配置已变化，请重新加载后核对。')


def codex_info():
    """Query the authenticated Codex RPC, without a chat request."""
    with tempfile.TemporaryDirectory(prefix='relay-limits-') as work:
        with subprocess.Popen([*cli('codex'),'app-server','--listen','stdio://'], cwd=work,
                              stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                              creationflags=FLAGS) as proc:
            def stop():
                if proc.poll() is None:
                    subprocess.run(['taskkill.exe','/PID',str(proc.pid),'/T','/F'],
                                   capture_output=True,creationflags=FLAGS)
            timer = threading.Timer(18,stop)
            timer.start()
            def call(i,method,params):
                packet = dict(method=method,params=params)
                if i:
                    packet['id'] = i
                proc.stdin.write((json.dumps(packet)+'\n').encode())
                proc.stdin.flush()
                if i:
                    for line in proc.stdout:
                        event = json.loads(line)
                        if event.get('id') == i:
                            return event.get('result') or {}
                    raise TimeoutError('Codex 额度查询超时')
            try:
                call(1,'initialize',dict(clientInfo=dict(name='airelay',version='2.0')))
                call(None,'initialized',{})
                caps = call(2,'account/rateLimits/read',{})
                menu = call(3,'model/list',{})
                return caps, menu.get('data',[])
            finally:
                try:
                    proc.stdin.close()
                    proc.wait(timeout=2)
                except (OSError,subprocess.TimeoutExpired):
                    stop()
                timer.cancel()


def windows(caps):
    info = caps.get('rateLimits') or {}
    out = []
    for key in ('primary','secondary'):
        w = info.get(key)
        if not w or w.get('usedPercent') is None:
            continue
        mins = w.get('windowDurationMins')
        label = {300:'5小时',10080:'周'}.get(mins, f'{mins}分钟' if mins else key)
        reset = datetime.fromtimestamp(w['resetsAt']).strftime('%m/%d %H:%M') if w.get('resetsAt') else ''
        out.append(f"{label}剩余 {max(0,100-w['usedPercent']):g}%" + (f'（{reset} 重置）' if reset else ''))
    if caps.get('ordinaryUsageAllowed') is False:
        out.append('常规额度不可用')
    return '  '.join(out) or '未知（Codex 未返回用量窗口）'


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None


def http(url, headers, body=None, timeout=15):
    req = request.Request(url, data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None,
                          headers={'Content-Type':'application/json', **headers})
    try:
        with request.build_opener(NoRedirect).open(req,timeout=timeout) as response:
            return json.loads(response.read(12_000_000))
    except error.HTTPError as exc:
        raise RuntimeError(f'HTTP {exc.code}，请核对供应商、模型、强度及账户权限') from None
    except (OSError, ValueError) as exc:
        raise RuntimeError(f'接口无有效响应（{type(exc).__name__}）') from None


def quota(p):
    if p.api=='qoder':
        from review_cli import qoder_status
        return ('余额未知，请在 Qoder 输入 /usage' if qoder_status() else 'CLI 未登录，请点击「登录」'), []
    if p.api in ('workbuddy','codebuddy'):
        return '余额未知，请在客户端查看积分', []
    if p.api == 'codex':
        caps, menu = codex_info()
        return windows(caps), menu
    if p.host == 'api.deepseek.com' and p.url.startswith('https://'):
        data = http('https://api.deepseek.com/user/balance', {'Authorization':'Bearer '+credential(p)})
        return '  '.join(f"余额 {r['total_balance']} {r['currency']}" for r in data['balance_infos']) or '未知', []
    if p.host in ('ai-api.orayer.com','openminds.one','agentrouter.org') and p.url.startswith('https://'):
        d = http('https://'+p.host+'/api/usage/token/',{'Authorization':'Bearer '+credential(p)},timeout=8)
        info = d.get('data') or {}
        if info.get('unlimited_quota') is True:
            return '令牌不限额，账户余额未知', []
        for field in ('total_available','remain_quota'):
            value = info.get(field)
            if isinstance(value,(int,float)):
                return f'令牌剩余 {value:g} 配额单位', []
    return '未知（供应商未提供可用余额接口）', []


def build_request(route, payload, probe):
    p, effort, model = route.provider, route.effort, route.model
    base = p.url
    n = 32 if probe else 8192
    data = {'model':model}
    if p.api == 'openai_responses':
        path = '/responses'
        data.update(input=payload, store=False, max_output_tokens=n)
        if effort != DEFAULT:
            data['reasoning'] = {'effort':effort}
    elif p.api == 'gemini_native':
        base = re.sub(r'/v1(beta)?$', '',base)
        path = '/v1beta/models/'+parse.quote(model,safe='')+':generateContent'
        data = dict(contents=[{'role':'user','parts':[{'text':payload}]}],generationConfig={'maxOutputTokens':n})
        if effort != DEFAULT:
            data['generationConfig']['thinkingConfig']={'thinkingLevel':effort}
    else:
        data.update(messages=[dict(role='user',content=payload)],max_tokens=n)
        if p.api == 'anthropic':
            path = '/messages' if base.endswith('/v1') else '/v1/messages'
            if effort != DEFAULT:
                data['output_config']={'effort':effort}
        elif p.api == 'openai_chat':
            path = '/chat/completions'
            if effort != DEFAULT:
                data['reasoning_effort']=effort
        else:
            raise ValueError('不支持的接口')
    return base+path, data


def direct(route, payload, probe=False):
    p = route.provider
    url, body = build_request(route, payload, probe)
    key = credential(p)
    headers = {'Authorization':'Bearer '+key}
    if p.api == 'anthropic':
        if p.auth == 'key':
            headers = {'x-api-key':key}
        headers['anthropic-version']='2023-06-01'
    if p.api == 'gemini_native':
        headers = {'x-goog-api-key':key}
    obj = http(url, headers, body, 50 if probe else 300)
    if obj.get('error') or obj.get('type')=='error':
        raise RuntimeError('供应商拒绝请求，请核对模型和强度。')
    actual = str(obj.get('model') or obj.get('modelVersion') or '')
    if actual and not MODEL.fullmatch(actual):
        actual = ''
    if probe:
        return '', actual
    if p.api == 'anthropic':
        text = ''.join(x['text'] for x in obj['content'] if x['type']=='text')
    elif p.api == 'openai_chat':
        text = obj['choices'][0]['message']['content']
    elif p.api == 'openai_responses':
        text = ''.join(x['text'] for y in obj['output'] for x in y.get('content',[]) if x['type']=='output_text')
    else:
        text = ''.join(x.get('text','') for x in obj['candidates'][0]['content']['parts'] if not x.get('thought'))
    return text, actual
