"""Per-job routing. Never change CC Switch's global selection or keep tokens in job records."""
import json
import os
import re
import sys
import time
import sqlite3
import subprocess
import tempfile
import threading
import tomllib
from contextlib import closing, contextmanager
from dataclasses import dataclass, field, replace
from datetime import datetime
from pathlib import Path
from urllib import request, error, parse

from jobs import FLAGS, cli
from relay_platform import WINDOWS, stop_tree, which_tool, process_environment

DB = Path.home() / '.cc-switch/cc-switch.db'
CACHE = Path(os.environ.get('CODEX_HOME') or Path.home()/'.codex') / 'models_cache.json'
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

    def levels(self, model):
        if model in self.models:
            return self.models[model]
        if self.api=='qoder':
            from review_cli import qoder_levels
            return qoder_levels(model)
        return (DEFAULT,)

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
        if p.source[:1]==('manual-session',):
            from api_profiles import checked_model
            if checked_model(p.api,self.model)!=self.model or p.key() in self.model:
                raise ValueError('API 线路的模型 ID 无效，请核对输入。')
        if not MODEL.fullmatch(self.model):
            raise ValueError('请输入有效模型 ID')
        if p.api.endswith('_desktop') and (self.model!='client' or self.effort!=DEFAULT):
            raise ValueError('桌面端只能沿用客户端的模型与强度')
        if self.effort not in p.levels(self.model):
            raise ValueError(f'{self.model} 不支持所选强度')

    @property
    def label(self):
        if self.provider.api.endswith('_desktop'):
            return self.provider.name+' / 客户端内选择模型'
        return f'{self.provider.name} / {self.model} / {self.effort}'


def _declared_levels(values):
    if not isinstance(values,list):
        return (DEFAULT,)
    # Only per-model capability declarations, never a provider-wide guess.
    allowed=('none','minimal','low','medium','high','xhigh','max','ultra','persistent')
    return (DEFAULT, *(v for v in allowed if v in values))


def codex_models():
    try:
        if not CACHE.is_absolute() or CACHE.stat().st_size > 8_388_608:
            return {}
        models = json.loads(CACHE.read_text(encoding='utf-8-sig'))['models']
    except (ValueError, KeyError, OSError, TypeError, RecursionError):
        return {}
    result={}
    for m in models if isinstance(models,list) else []:
        if not isinstance(m,dict) or m.get('visibility')!='list':
            continue
        key=m.get('slug')
        if not isinstance(key,str) or not MODEL.fullmatch(key):
            continue
        raw=m.get('supported_reasoning_levels')
        result[key]=_declared_levels([v.get('effort') for v in raw if isinstance(v,dict)]
                                     if isinstance(raw,list) else [])
    return result


def provider_record(app, sid, name, settings, meta):
    obj = json.loads(settings)
    metadata = json.loads(meta or '{}')
    if app == 'codex':
        cfg = tomllib.loads(obj.get('config',''))
        entry = cfg.get('model_providers',{}).get(cfg.get('model_provider'),{})
        url = entry.get('base_url','')
        api = 'openai_responses' if entry.get('wire_api') == 'responses' else 'openai_chat'
        token = (obj.get('auth') or {}).get('OPENAI_API_KEY')
        models = {cfg.get('model'): (DEFAULT,)}
        auth = 'bearer'
    else:
        env = obj.get('env') or {}
        api = metadata.get('apiFormat') or 'anthropic'
        url = env.get('ANTHROPIC_BASE_URL','')
        auth = 'key' if env.get('ANTHROPIC_API_KEY') and not env.get('ANTHROPIC_AUTH_TOKEN') else 'bearer'
        token = env.get('ANTHROPIC_AUTH_TOKEN') or env.get('ANTHROPIC_API_KEY')
        names = [env.get('ANTHROPIC_MODEL'), obj.get('model')]
        names.extend(v for k,v in env.items() if k.startswith('ANTHROPIC_DEFAULT_') and k.endswith('_MODEL'))
        models = {m:(DEFAULT,) for m in names if m not in ('opus','sonnet','haiku','default')}
    for m in (obj.get('modelCatalog') or {}).get('models', []):
        if isinstance(m,dict) and isinstance(m.get('model'),str):
            models[m['model']] = _declared_levels(m.get('reasoningLevels'))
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
    label = name + (' · Responses' if app == 'codex' else ' · CC')
    return Provider(label, api, url.rstrip('/') if not reason else '', models, (app,sid), auth, reason), token



# AI Relay exposes only adapters it implements, not every CC Switch profile.
# https://github.com/farion1231/cc-switch · https://ccswitch.io/docs
FAMILIES = {'codex':'Codex', 'workbuddy_desktop':'WorkBuddy', 'qoder_desktop':'Qoder',
            'claude':'Claude Code', 'workbuddy':'WorkBuddy', 'qoder':'Qoder', 'codebuddy':'CodeBuddy'}


def family_choices(routes, selected=None):
    """One row per family. Keep the exact selected transport; prefer desktop for a new row."""
    choices = {}
    for api, family in FAMILIES.items():
        for key, p in routes.items():
            if p.api == api and not p.reason and (family not in choices or key == selected):
                choices[family] = key
    return choices


def route_binding(p):
    """Don't restore a renamed/replaced gateway solely because its display name still matches."""
    import hashlib
    if not p.source:
        return ''
    fields = json.dumps([p.source, p.api, p.url, p.auth], ensure_ascii=False)
    return hashlib.sha256(fields.encode()).hexdigest()


def _desktop_installed(api):
    from client_review import launcher, APPS
    if WINDOWS:
        return bool(launcher(api))
    title = APPS[api]
    if sys.platform == 'darwin':
        return any((base / (title+'.app') / 'Contents/MacOS' / title).is_file()
                   for base in (Path('/Applications'), Path.home()/'Applications'))
    # Don't confuse a command-line package with the desktop app.
    return bool(which_tool(title.lower()+'-desktop')) or (Path('/opt')/title/title).is_file()


def _installed(api):
    import review_cli
    try:
        if api.endswith('_desktop'):
            return _desktop_installed(api)
        # Use the *dispatcher's* own resolver (including packaged and platform
        # paths). Codex checks local CLI capabilities without a model call.
        args = cli(api) if api in ('codex','claude') else review_cli.command(api)
        return bool(args) and all(Path(arg).is_file() for arg in args)
    except (OSError, RuntimeError, ValueError):
        return False


def _desktop_used(api):
    from client_review import WB, QDB
    if api == 'workbuddy_desktop':
        path, table = WB.parent/'workbuddy.db', 'sessions'
    elif api == 'qoder_desktop':
        path, table = QDB, 'chat_sessions'
    else:
        return False
    try:
        if not path.is_file():
            return False
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=.08)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            deadline = time.monotonic()+.12
            db.set_progress_handler(lambda: time.monotonic()>deadline, 2000)
            return bool(db.execute(f"""SELECT 1 FROM {table} WHERE deleted_at IS NULL
                AND typeof(model)='text' AND length(trim(model))>0 LIMIT 1""").fetchone())
    except (OSError, ValueError, sqlite3.Error):
        return False


def _marked(path):
    """Check history presence only; do not open conversation or credential files."""
    try:
        return path.is_file() and path.stat().st_size > 4
    except OSError:
        return False


def _configured(api):
    if api.endswith('_desktop'):
        return _desktop_used(api)
    if api in ('qoder','workbuddy'):
        from cli_setup import was_connected
        if was_connected(api):
            return True
        if api=='workbuddy':
            # Explicit Relay configuration, not vendor desktop credentials or an unauthenticated catalog.
            return False
    home = Path.home()/('.'+api)
    if api=='codebuddy':
        from review_cli import custom_models
        if custom_models(api):
            return True
    if api=='qoder':
        home = Path(os.environ.get('QODER_CONFIG_DIR') or home)
    if api == 'codex':
        home = Path(os.environ.get('CODEX_HOME') or home)
        if _marked(home/'session_index.jsonl'):
            return True
    if api == 'claude':
        home = Path(os.environ.get('CLAUDE_CONFIG_DIR') or home)
        if _marked(home/'history.jsonl'):
            return True
    path = home/('config.toml' if api=='codex' else 'settings.json')
    if not home.is_absolute() or not _marked(path):
        return False
    try:
        if path.stat().st_size > 1_048_576:
            return False
        # Explicit public model / endpoint choices only. Never inspect credential files,
        # use the presence of an installation directory, or run a live status command.
        text = path.read_text(encoding='utf-8-sig')
        if api=='codex':
            data = tomllib.loads(text)
            keys = ('model','model_provider','profile','base_url')
        else:
            data = json.loads(text)
            keys = ('model','modelId','defaultModel','modelName','baseUrl','proxy','modelProvider')
        if not isinstance(data,dict):
            return False
        prefix = 'ANTHROPIC' if api=='claude' else api.upper()
        env = data.get('env')
        def chosen(d, names):
            return isinstance(d,dict) and any(isinstance(d.get(k),str) and
                d[k].strip().lower() not in ('','null','none','placeholder') for k in names)
        return (chosen(data,keys) or chosen(env,(prefix+'_MODEL',prefix+'_BASE_URL'))
                or (api=='qoder' and chosen(data.get('model'),('name',))))
    except (OSError,ValueError,RecursionError):
        return False


def detected_routes(routes):
    """No network or CLI invocation. Installed + configured is not a login guarantee."""
    usable = {api for api in FAMILIES if any(p.api == api for p in routes.values())
              and _installed(api) and (api in ("codex","claude") or _configured(api))}
    return {key:p for key,p in routes.items() if not p.reason and (p.api in usable or p.source)}


def _gateway_records(db):
    # Only project routing metadata and *presence* flags; only credential()
    # (on a later explicit request) needs the real token. Fail closed on duplicate keys.
    def marker(key):
        field = "json_extract(settings_config,'$."+key+"')"
        return f"CASE WHEN typeof({field})='text' AND trim({field}) NOT IN ('','PROXY_MANAGED','placeholder') THEN 'configured' END"
    return db.execute(f"""
        SELECT app_type,id,name,
          CASE WHEN app_type='codex' THEN json_object(
            'config', json_extract(settings_config,'$.config'),
            'modelCatalog', json_extract(settings_config,'$.modelCatalog'),
            'auth', json_object('OPENAI_API_KEY', {marker('auth.OPENAI_API_KEY')}))
          ELSE json_object(
            'model', json_extract(settings_config,'$.model'),
            'modelCatalog', json_extract(settings_config,'$.modelCatalog'),
            'env', json_patch(
              (SELECT json_group_object(key,value) FROM json_each(settings_config,'$.env')
               WHERE key IN ('ANTHROPIC_BASE_URL','ANTHROPIC_MODEL')
                  OR key GLOB 'ANTHROPIC_DEFAULT_*_MODEL'),
              json_object('ANTHROPIC_API_KEY', {marker('env.ANTHROPIC_API_KEY')},
                          'ANTHROPIC_AUTH_TOKEN', {marker('env.ANTHROPIC_AUTH_TOKEN')})))
          END,
          CASE WHEN json_valid(meta) THEN json_object('apiFormat',json_extract(meta,'$.apiFormat')) END
        FROM providers WHERE app_type IN ('codex','claude') AND coalesce(category,'')!='official'
          AND json_valid(settings_config)
        ORDER BY app_type,sort_index,name""")


def catalog():
    from review_cli import NAMES, model_catalog
    # https://code.claude.com/docs/en/model-config#adjust-effort-level
    claude = {m:LEVELS for m in ('claude-opus-5','claude-sonnet-5','claude-haiku-5-5',
                                  'claude-opus-5-5','claude-sonnet-5-5')}
    out = {CODEX:Provider(CODEX, 'codex', 'https://chatgpt.com', codex_models()),
           CLAUDE:Provider(CLAUDE, 'claude', 'https://api.anthropic.com',claude)}
    for api in ('workbuddy','qoder','codebuddy'):
        key=NAMES[api]
        out[key]=Provider(key,api,'cli://'+key.removesuffix(' Code'),model_catalog(api))
    if DB.is_file():
        try:
            with closing(sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True,timeout=.15)) as db:
                db.execute('PRAGMA query_only=ON')
                db.execute('PRAGMA trusted_schema=OFF')
                seen = set(out)
                for record in _gateway_records(db):
                    try:
                        p, _ = provider_record(*record)
                    except (TypeError, ValueError, AttributeError, KeyError, RecursionError):
                        continue
                    if p.name in seen:
                        out.pop(p.name,None)
                        continue
                    seen.add(p.name)
                    out[p.name] = p
        except sqlite3.Error:
            pass  # A busy/missing optional profile store must not hide the actual tools.
    seen=set(out)
    for provider in tuple(out.values()):
        if provider.source[:1]==('claude',) and not provider.reason:
            for via in (via_claude(provider),independent_claude(provider)):
                if via.name not in seen:
                    out[via.name]=via
    return out


def independent_claude(provider):
    return replace(provider,name=provider.name+' · 独立 Claude Code',
                   source=('independent-claude',provider.source[1]))


def via_claude(provider):
    return replace(provider,name=provider.name+' · Claude Code 代理',
                   source=('cc-claude',provider.source[1]))


def claude_proxy(provider):
    """Bind a real Claude Code run to the selected CC Switch route. Never change it."""
    if provider.source[:1]!=('cc-claude',):raise ValueError('非 Claude Code 代理线路')
    sid=provider.source[1]
    try:
        with closing(sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True,timeout=1)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            row=db.execute("SELECT proxy_enabled,enabled,auto_failover_enabled,listen_address,listen_port FROM proxy_config WHERE app_type='claude'").fetchone()
            active=db.execute("SELECT id FROM providers WHERE app_type='claude' AND is_current=1").fetchall()
            record=next((r for r in _gateway_records(db) if r[:2]==('claude',sid)),None)
        if not record or via_claude(provider_record(*record)[0])!=provider:
            raise RuntimeError('CC Switch 线路已变化，请重启后重新核对。')
        prefs=DB.with_name('settings.json')
        current=json.loads(prefs.read_text(encoding='utf-8-sig')).get('currentProviderClaude') if prefs.is_file() else None
        if active!=[(sid,)] or current not in (None,sid):
            raise RuntimeError('CC Switch 的 Claude Code 当前未选中此供应商。请核对当前供应商，未发送。')
        if not row or not row[0] or not row[1]:
            raise RuntimeError('CC Switch 未启用 Claude Code 代理，未发送。')
        if row[2]:
            raise RuntimeError('CC Switch 启用了自动故障转移，无法保证目标供应商，未发送。')
        folder=Path(os.environ.get('CLAUDE_CONFIG_DIR') or Path.home()/'.claude')
        if not folder.is_absolute():raise ValueError
        live=json.loads((folder/'settings.json').read_text(encoding='utf-8-sig'))['env']
        url=live.get('ANTHROPIC_BASE_URL','').rstrip('/')
        if (row[3] not in ('127.0.0.1','localhost') or not 0<int(row[4])<65536 or
            url!=f'http://{row[3]}:{row[4]}' or live.get('ANTHROPIC_AUTH_TOKEN')!='PROXY_MANAGED'):
            raise RuntimeError('Claude Code 未指向已核对的 CC Switch 本机代理，未发送。')
        return url
    except (OSError,sqlite3.Error,ValueError,TypeError,KeyError,AttributeError):
        raise RuntimeError('无法只读核对 CC Switch 和 Claude Code 代理设置，未发送。') from None


def credential(p):
    if p.source[:1] in (('cc-claude',),('independent-claude',)):raise ValueError('代理线路不能读取直连凭据')
    if p.source[:1]==('manual-session',):
        return p.key()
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
                              env=process_environment(),stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                              creationflags=FLAGS, start_new_session=not WINDOWS) as proc:
            def stop():
                if proc.poll() is None:
                    stop_tree(proc)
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


@contextmanager
def open_response(req, timeout, cancel, *handlers):
    # Keep urllib's TLS, proxy and redirect policies. Interrupt only the
    # connected socket belonging to this request, including header waits.
    import http.client
    import io

    class Reader(io.RawIOBase):
        def __init__(self,sock):
            self.sock=sock
            # Keep the socket alive after HTTPConnection relinquishes it.
            self.owner=sock.makefile('rb',buffering=0)
        def readable(self):return True
        def close(self):
            self.owner.close()
            super().close()
        def readinto(self,buffer):
            deadline=time.monotonic()+timeout
            original=self.sock.gettimeout()
            try:
                self.sock.settimeout(.25)
                while not cancel.is_set():
                    try:return self.sock.recv_into(buffer)
                    except TimeoutError:
                        if time.monotonic()>=deadline:raise
                raise RuntimeError('已取消')
            finally:
                self.sock.settimeout(original)

    class SocketView:
        def __init__(self,sock):self.sock=sock
        def makefile(self,mode):return io.BufferedReader(Reader(self.sock))

    class Response(http.client.HTTPResponse):
        def __init__(self,sock,*args,**kwargs):
            super().__init__(SocketView(sock),*args,**kwargs)

    class Connection:
        response_class=Response
        def send(self,data):
            if cancel.is_set():raise RuntimeError('已取消')
            super().send(data)

    class Plain(Connection,http.client.HTTPConnection):pass
    class Secure(Connection,http.client.HTTPSConnection):pass
    class PlainHandler(request.HTTPHandler):
        def http_open(self,req):
            return self.do_open(Plain,req)
    class SecureHandler(request.HTTPSHandler):
        def https_open(self,req):
            return self.do_open(Secure,req,context=self._context)

    if cancel is not None:
        handlers=(*handlers,PlainHandler(),SecureHandler())
    with request.build_opener(*handlers,NoRedirect()).open(req,timeout=timeout) as response:
        yield response


def http(url, headers, body=None, timeout=15, cancel=None):
    req = request.Request(url, data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None,
                          headers={'Content-Type':'application/json', **headers})
    try:
        with open_response(req,timeout,cancel) as response:
            return json.loads(response.read(12_000_000))
    except error.HTTPError as exc:
        raise RuntimeError(f'HTTP {exc.code}，请核对供应商、模型、强度及账户权限') from None
    except (OSError, ValueError) as exc:
        raise RuntimeError(f'接口无有效响应（{type(exc).__name__}）') from None


def quota(p):
    if p.source[:1] in (('cc-claude',),('independent-claude',)):return '请在对应供应商查看用量。',[]
    if p.source[:1]==('manual-session',):
        return 'API Key 线路不自动查询余额；实际费用请在供应商处查看。', []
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


REVIEW_LIMITS = (8192, 32768)


def build_request(route, payload, probe, limit=None):
    p, effort, model = route.provider, route.effort, route.model
    from api_profiles import endpoint
    base = endpoint(p.api,p.url)
    n = limit if limit is not None else (512 if probe else 8192)
    data = {'model':model}
    if p.api == 'openai_responses':
        path = '/responses'
        data.update(input=payload, store=False, max_output_tokens=n)
        if effort != DEFAULT:
            data['reasoning'] = {'effort':effort}
    elif p.api == 'gemini_native':
        path = '/models/'+parse.quote(model,safe='')+':generateContent'
        data = dict(contents=[{'role':'user','parts':[{'text':payload}]}],generationConfig={'maxOutputTokens':n})
        if effort != DEFAULT:
            data['generationConfig']['thinkingConfig']={'thinkingLevel':effort.upper() if p.source[:1]==('manual-session',) else effort}
    else:
        data.update(messages=[dict(role='user',content=payload)],max_tokens=n)
        if p.api == 'anthropic':
            path = '/messages' if base.endswith('/v1') else '/v1/messages'
            if effort != DEFAULT:
                data['output_config']={'effort':effort}
        elif p.api == 'openai_chat':
            path = '/chat/completions'
            if p.source[:1]==('manual-session',):
                data['max_completion_tokens']=data.pop('max_tokens')
            if effort != DEFAULT:
                data['reasoning_effort']=effort
        else:
            raise ValueError('不支持的接口')
    return base+path, data


def auth_headers(p,key):
    headers = {'Authorization':'Bearer '+key}
    if p.api == 'anthropic':
        if p.auth == 'key':
            headers = {'x-api-key':key}
        headers['anthropic-version']='2023-06-01'
    if p.api == 'gemini_native':
        headers = {'x-goog-api-key':key}
    return headers


def direct(route, payload, probe=False, cancel=None):
    p = route.provider
    if p.source[:1] in (('codex',),('claude',)):
        from api_profiles import SessionProvider
        bound=SessionProvider(p.api,p.url,credential(p),p.models,p.auth)
        try:return direct(Route(bound,route.model,route.effort),payload,probe,cancel)
        finally:bound.forget()
    session=p.source[:1]==('manual-session',)
    limits = (2048,) if probe else REVIEW_LIMITS
    for index, limit in enumerate(limits):
        if cancel and cancel.is_set():
            raise RuntimeError('已取消；已发出的请求无法撤回。')
        url, body = build_request(route, payload, probe, limit)
        obj=p.read(url,body,cancel) if session else http(url,auth_headers(p,credential(p)),body,50 if probe else 300,cancel)
        if obj.get('error') or obj.get('type')=='error':
            if session and probe:
                from api_profiles import error_detail
                raise RuntimeError('供应商拒绝请求 · '+error_detail(obj,p.key()))
            raise RuntimeError('供应商拒绝请求，请核对模型和强度。')
        from api_profiles import check_completion, truncated
        if not probe and index+1 < len(limits) and truncated(p.api, obj):
            # Reasoning tokens can exhaust a small output budget before the JSON
            # answer starts; retry once with a larger budget instead of failing.
            continue
        if session or probe:
            check_completion(p.api,obj,probe=probe)
        break
    actual = str(obj.get('model') or obj.get('modelVersion') or '')
    if actual and not MODEL.fullmatch(actual):
        actual = ''
    if p.api == 'anthropic':
        blocks=obj.get('content') or []
        text = ''.join(x['text'] for x in blocks if x['type']=='text')
        if probe and not text.strip():
            reason='仅收到推理内容' if any(x.get('type')=='thinking' for x in blocks) else '未收到文本内容'
            raise RuntimeError('服务已响应 · '+reason+'，无法验证模型输出')
    elif p.api == 'openai_chat':
        text = obj['choices'][0]['message']['content']
    elif p.api == 'openai_responses':
        text = ''.join(x['text'] for y in obj['output'] for x in y.get('content',[]) if x['type']=='output_text')
    else:
        text = ''.join(x.get('text','') for x in obj['candidates'][0]['content']['parts'] if not x.get('thought'))
    if session and (not isinstance(text,str) or p.key() in text or p.key() in actual):
        raise RuntimeError('接口返回了无效结果或认证信息，已丢弃。')
    return text, actual
