"""WorkBuddy / Qoder: independent CLI sessions, stdin prompts and native sign-in."""
import json
import os
import re
import shutil
import shlex
import subprocess
import tempfile
from pathlib import Path

from jobs import run
from providers import DEFAULT, MODEL
from relay_platform import APP_HOME, WINDOWS, MAC

ROOT = APP_HOME
PACKAGES = ROOT/'cli/node_modules'
NAMES = {'qoder':'Qoder', 'workbuddy':'WorkBuddy', 'codebuddy':'CodeBuddy Code'}


def workbuddy_cli():
    override = os.environ.get('AI_RELAY_WORKBUDDY_CLI')
    if override:
        script = Path(override)
        if script.is_absolute() and script.suffix == '.mjs' and script.is_file():
            return script
        raise RuntimeError('AI_RELAY_WORKBUDDY_CLI 必须指向已安装的 WorkBuddy .mjs 绝对路径。')
    if MAC:
        for base in (Path('/Applications'), Path.home() / 'Applications'):
            script = base / 'WorkBuddy.app/Contents/Resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs'
            if script.is_file():
                return script
    if not WINDOWS:
        raise RuntimeError('请设置 AI_RELAY_WORKBUDDY_CLI 指向 WorkBuddy 内置的 .mjs 文件。')
    locations = [Path('D:/软件/WorkBuddy'), APP_HOME.parent/'Programs/WorkBuddy']
    for base in locations:
        paths = list(base.glob('versions/*/resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs'))
        if paths:
            return max(paths,key=lambda x: tuple(map(int,re.findall(r'\d+',x.parents[4].name))))
    raise RuntimeError('未找到 WorkBuddy 内置审查 CLI，请检查安装目录。')


def command(api):
    node = shutil.which('node.exe' if WINDOWS else 'node')
    if not node:
        raise RuntimeError('需要 Node.js')
    if api=='workbuddy':
        script=workbuddy_cli()
    elif api=='qoder':
        script=PACKAGES/'@qoder-ai/qodercli/bundle/qodercli.js'
    elif api=='codebuddy':
        script=PACKAGES/'@tencent-ai/codebuddy-code/bin/codebuddy'
    else:
        raise ValueError('未知 CLI')
    if not script.is_file():
        raise RuntimeError('未安装 '+NAMES[api]+'，请按使用说明安装。')
    return [node,str(script)]


def login(api):
    args=command(api)
    if api=='qoder':
        args.append('login')
    # Interactive login belongs to the user. No access token is read by Relay.
    cwd=ROOT/'login'/api
    cwd.mkdir(parents=True,exist_ok=True)
    if not WINDOWS:
        # Display only. Never invoke a shell or launch an interactive login invisibly.
        return 'cd ' + shlex.quote(str(cwd)) + ' && ' + shlex.join(args)
    subprocess.Popen(args,cwd=cwd,creationflags=subprocess.CREATE_NEW_CONSOLE)


def qoder_status(cancel=None):
    with tempfile.TemporaryDirectory(prefix='relay-qoder-') as work:
        code,out,_=run(work,command('qoder')+['status','-o','json'],timeout=25,check=False,cancel=cancel)
        if code:
            raise RuntimeError('Qoder 状态查询失败，请检查 CLI 登录。')
        return json.loads(out).get('logged_in') is True



# WorkBuddy/CodeBuddy expose the same model settings as their embedded CLI.
# Only read the CLI agent's IDs (not other agents, sessions, auth, endpoints or prompts).
# https://www.workbuddy.cn/docs/cli/models ; https://docs.qoder.com/cli/model
_BUDDY_LEVELS = ('minimal','low','medium','high','xhigh','max')
_QODER_LEVELS = {
    'auto': (), 'efficient': (), 'performance': (), 'ultimate': (),
    'Qwen3.8-Max': ('low','medium','xhigh'),
    'Kimi-K3': ('low','high','max'), 'GLM-5.3': ('low','high','max'),
    'GLM-5.2': ('high','max'), 'DeepSeek-V4-Pro': ('high','max'),
    'DeepSeek-V4-Flash': ('low','high','max'),
}


def _metadata(path):
    try:
        if path.is_absolute() and path.is_file() and path.stat().st_size <= 2_097_152:
            return json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError, RecursionError):
        pass
    return None


def _buddy_levels(row):
    if row.get('supportsReasoning') is False:
        return (DEFAULT,)
    reasoning=row.get('reasoning')
    limits=reasoning.get('supportedEfforts') if isinstance(reasoning,dict) else None
    if limits is None and isinstance(row.get('thinkingLevelMap'),dict):
        limits=row['thinkingLevelMap']
    if limits is not None:
        return (DEFAULT, *(e for e in _BUDDY_LEVELS if isinstance(limits,(list,dict)) and e in limits))
    # The bundled picker falls back to low–xhigh only for reasoning models.
    return (DEFAULT,'low','medium','high','xhigh') if row.get('supportsReasoning') is True else (DEFAULT,)


def _buddy_rows(data,custom=False):
    rows={}
    if not isinstance(data,list):
        return rows
    for r in data:
        if not isinstance(r,dict) or r.get('enabled') is False or r.get('disabled') is True:
            continue
        key=r.get('id')
        if not isinstance(key,str):
            continue
        if custom:
            key='custom-local:'+key.removeprefix('custom-local:')
        if MODEL.fullmatch(key) and not key.endswith(':'):
            rows[key]=_buddy_levels(r)
    return rows


def custom_models(api):
    if api not in ('workbuddy','codebuddy'):
        return {}
    data=_metadata(Path.home()/('.'+api)/'models.json')
    return _buddy_rows(data.get('models') if isinstance(data,dict) else data,True)


def qoder_levels(name):
    efforts=next((v for k,v in _QODER_LEVELS.items() if k.casefold()==name.casefold()),())
    return (DEFAULT,*efforts)


def model_catalog(api):
    """Local candidate list only. No login, subprocess, quota call or remote model-list request."""
    if api=='qoder':
        home=Path(os.environ.get('QODER_CONFIG_DIR') or Path.home()/'.qoder')
        settings=_metadata(home/'settings.json')
        model=settings.get('model') if isinstance(settings,dict) else None
        key=model.get('name') if isinstance(model,dict) else model
        names=[key] if isinstance(key,str) and MODEL.fullmatch(key) else []
        # The documented effort map is not a per-account model listing.
        return {k:qoder_levels(k) for k in dict.fromkeys([*names,'auto'])}
    if api not in ('workbuddy','codebuddy'):
        return {}
    try:
        product=_metadata(Path(command(api)[-1]).parent.parent/'product.json')
    except (OSError, RuntimeError):
        product=None
    available={}
    if isinstance(product,dict) and isinstance(product.get('agents'),list):
        rows=_buddy_rows(product.get('models'))
        cli=next((a for a in product['agents'] if isinstance(a,dict) and a.get('name')=='cli'),{})
        ids=cli.get('models')
        if isinstance(ids,list):
            available={k:rows[k] for k in ids if isinstance(k,str) and k in rows}
    if not available:
        available['auto' if api=='workbuddy' else 'default-model']=(DEFAULT,)
    available.update(custom_models(api))
    return available


def _model_names(api,output):
    clean=re.sub(r'\x1b\[[\d;]*m','',output)
    if api!='qoder':
        match=re.search(r'--model\b[^\r\n]*?Currently supported:\s*\(([^)]+)\)',clean)
        candidates=match[1].split(',') if match else []
    else:
        try:
            data=json.loads(clean)
        except ValueError:
            # Qoder prints "MODEL\nDisplay name (dispatch-key)\nkey-only".
            # Long keys are truncated with an ellipsis; never dispatch that prefix.
            rows=clean.splitlines()
            start=next((i for i,line in enumerate(rows) if line.strip().upper()=='MODEL'),len(rows))
            candidates=[v.strip().rsplit(' (',1)[-1].removesuffix(')') for v in rows[start+1:]]
        else:
            records=data.get('models') if isinstance(data,dict) else data
            candidates=[] if not isinstance(records,list) else [
                x if isinstance(x,str) else x.get('key') or x.get('id') or x.get('name')
                for x in records if isinstance(x,str) or isinstance(x,dict) and x.get('enabled') is not False]
    return list(dict.fromkeys(k.strip() for k in candidates if isinstance(k,str) and MODEL.fullmatch(k.strip())))


def cli_models(api,cancel=None):
    """Only invoked from the explicit model-list menu. Never part of dispatch."""
    with tempfile.TemporaryDirectory(prefix='relay-catalog-') as work:
        args=['--list-models'] if api=='qoder' else ['--help']
        code,out,_=run(work,command(api)+args,timeout=35,check=False,cancel=cancel)
        if code:
            raise RuntimeError('无法读取模型列表，请核对 CLI 登录。')
        return _model_names(api,out)


def _terminal(stdout):
    """Do not accept an assistant/echo event as the CLI's final receipt."""
    def terminal(obj):
        return isinstance(obj,dict) and (obj.get('type') in ('result','error') or
               obj.get('type') is None and bool(obj.keys() & {'result','text','reviewed','error','is_error'}))
    raw=stdout.strip().lstrip('\ufeff')
    try:
        obj=json.loads(raw)
    except (ValueError,RecursionError):
        for line in reversed(raw.splitlines()):
            try:
                obj=json.loads(line)
            except (ValueError,RecursionError):
                continue
            if terminal(obj):
                return obj
        return {}
    if isinstance(obj,list):
        return next((item for item in reversed(obj) if terminal(item)),{})
    return obj if terminal(obj) else {}


def _failure(title,code,data,out,err):
    # Only classify transport diagnostics. Never include raw CLI output in a report.
    detail=data.get('error') or data.get('errors') or data.get('subtype') or ''
    if isinstance(detail,(dict,list)):
        detail=json.dumps(detail,ensure_ascii=False)
    diagnostic=err[:4000]+' '+str(detail)[:4000]+' '+(out[:600] if not data else '')
    options=(
        (r'unknown option|unrecognized option|invalid (?:option|choice)|unknown argument',
         '不支持必需的审查参数，请更新已选 CLI。未降低限制重试。'),
        (r'authentication[_ ]required|not logged in|please (?:log|sign) in|/login command|unauthenticated|401\b|需要登录|未登录',
         '未登录或登录已失效。请用该 CLI 的登录，不会借用桌面账号。'),
        (r'rate[_ -]limit|quota[_ -]exceeded|too many requests|429\b|限流|额度不足',
         '达到限流或额度上限。未重发。'),
        (r'permission[_ -]denied|access[_ -]denied|forbidden|403\b|权限不足',
         '模型或账号权限不足。未重发。'),
    )
    for pattern,message in options:
        if re.search(pattern,diagnostic,re.I):
            return f'{title} CLI {message}'
    if code:
        return f'{title} CLI 退出 {code}，未收到有效结果。请核对登录、模型与思考程度。'
    return f'{title} CLI 未返回有效的最终结果。'


def decode(api,code,out,err):
    title=NAMES[api]
    data=_terminal(out)
    subtype=data.get('subtype','')
    if (code or not data or data.get('type')=='error' or data.get('is_error') or data.get('error') or data.get('errors')
            or isinstance(subtype,str) and subtype.startswith(('error','failed','cancel'))):
        raise RuntimeError(_failure(title,code,data,out,err))
    result=data.get('structured_output',data.get('result',data.get('text')))
    if 'reviewed' in data and 'findings' in data:
        result=data
    if isinstance(result,dict):
        result=json.dumps(result,ensure_ascii=False)
    if not isinstance(result,str) or not result.strip():
        raise RuntimeError(f'{title} CLI 已结束，但未返回可用文本。')
    used=data.get('modelUsage') or data.get('model_usage') or {}
    model=data.get('model') or (next(iter(used)) if isinstance(used,dict) and len(used)==1 else '')
    return result,model if isinstance(model,str) and MODEL.fullmatch(model) else ''


def call(route,payload,cancel=None,probe=False):
    api=route.provider.api
    if cancel and cancel.is_set():
        raise RuntimeError('已取消')
    if probe and api=='qoder' and not qoder_status(cancel):
        raise RuntimeError('Qoder CLI 未登录，请点击「登录」。')
    args=command(api)+['--print','--model',route.model,'--output-format','json','--tools','',
                       '--strict-mcp-config','--no-session-persistence','--permission-mode',
                       'dont_ask' if api=='qoder' else 'dontAsk']
    if api in ('workbuddy','qoder'):
        args += ['--input-format','text','--mcp-config','{"mcpServers":{}}',
                 '--setting-sources','user','--settings','{"disableAllHooks":true}']
        if api=='qoder':
            args += ['--max-model-request-retries','0']
    if route.effort!=DEFAULT:
        args.extend(['--reasoning-effort' if api=='qoder' else '--effort',route.effort])
    # Only the selected review documents, not file paths/arguments to any shell or clipboard.
    with tempfile.TemporaryDirectory(prefix='relay-'+api+'-') as work:
        rc,out,err=run(work,args,stdin=payload,cancel=cancel,check=False,timeout=75 if probe else 480)
    if cancel and cancel.is_set():
        raise RuntimeError('已取消')
    return decode(api,rc,out,err)
