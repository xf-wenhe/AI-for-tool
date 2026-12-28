"""WorkBuddy / Qoder: independent CLI sessions, stdin prompts and native sign-in."""
import ctypes
import json
import os
import re
import shlex
import stat
import subprocess
import sys
import tempfile
from pathlib import Path, PureWindowsPath

from jobs import run
from providers import DEFAULT, MODEL
from relay_platform import APP_HOME, WINDOWS, MAC, which_tool

ROOT = APP_HOME
PACKAGES = ROOT/'cli/node_modules'
QODER_NATIVE = ROOT/'cli/managed/qoder-1.2.0/qodercli.exe'
NAMES = {'qoder':'Qoder', 'workbuddy':'WorkBuddy', 'codebuddy':'CodeBuddy Code'}
WORKBUDDY_MODELS_NOTE = ('未核验此 CLI 账号的型号。auto 由 WorkBuddy 分配；仅手输已确认可用的完整型号 ID。'
                         '桌面型号与内置帮助示例不等同。')


class WorkBuddyIncomplete(RuntimeError):
    """A known WorkBuddy install location exists, but its CLI files are incomplete."""


_WORKBUDDY_VERSION = re.compile(
    r'v?([0-9]+(?:\.[0-9]+)*)(?:-([a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*))?'
    r'(?:\+([a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*))?', re.I)


def _workbuddy_version_key(name):
    version=_WORKBUDDY_VERSION.fullmatch(name)
    if not version:
        return None
    core,prerelease,build=version.groups()
    identifiers=() if prerelease is None else tuple(
        (0,int(part)) if part.isdecimal() else (1,part.casefold()) for part in prerelease.split('.'))
    return (tuple(map(int,core.split('.'))),prerelease is None,identifiers,
            build is None,not name.lower().startswith('v'),name.casefold())


def _workbuddy_drive_letter(value):
    drive=PureWindowsPath(value).drive.removeprefix('\\\\?\\')
    return drive if re.fullmatch(r'[A-Za-z]:',drive) else None


def _workbuddy_local_override(value):
    return not WINDOWS or _workbuddy_drive_letter(value) is not None


def _workbuddy_drive_type(root):
    # GetDriveTypeW asks Windows about the drive; it does not open the target file.
    return ctypes.windll.kernel32.GetDriveTypeW(ctypes.c_wchar_p(root))


def _workbuddy_path(path, *, directory=False):
    if not path.is_absolute() or '..' in path.parts:
        return False
    if WINDOWS:
        drive=_workbuddy_drive_letter(path)
        try:
            if drive is None or _workbuddy_drive_type(drive+'\\') != 3:  # DRIVE_FIXED
                return False
        except (OSError, AttributeError, ValueError):
            return False
    # Probe ancestors in order. A junction can otherwise redirect a later lstat/open.
    try:
        for current in (*reversed(path.parents),path):
            info=current.lstat()
            if (stat.S_ISLNK(info.st_mode)
                    or getattr(info,'st_file_attributes',0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                return False
            if current!=path or directory:
                if not stat.S_ISDIR(info.st_mode):
                    return False
            elif not stat.S_ISREG(info.st_mode) or info.st_size<=0:
                return False
    except (OSError, ValueError):
        return False
    return True


def _workbuddy_install_roots():
    if MAC:
        for base in (Path('/Applications'), Path.home() / 'Applications'):
            app=base/'WorkBuddy.app'
            if app.is_dir():
                yield (app/'Contents/Resources/app.asar.unpacked/cli',)
    elif WINDOWS:
        for base in (Path('D:/软件/WorkBuddy'), APP_HOME.parent/'Programs/WorkBuddy'):
            if _workbuddy_path(base,directory=True):
                versions=base/'versions'
                versioned=[]
                if _workbuddy_path(versions,directory=True):
                    for child in versions.glob('*'):
                        key=_workbuddy_version_key(child.name)
                        if key is not None and _workbuddy_path(child,directory=True):
                            versioned.append((key,child))
                versioned.sort(key=lambda item:item[0],reverse=True)
                yield tuple(child/'resources/app.asar.unpacked/cli' for _,child in versioned)


def _workbuddy_file(path):
    if WINDOWS:
        return _workbuddy_path(path)
    try:
        info=path.lstat()
        return (stat.S_ISREG(info.st_mode) and info.st_size > 0
                and not (getattr(info,'st_file_attributes',0) & stat.FILE_ATTRIBUTE_REPARSE_POINT))
    except (OSError, ValueError):
        return False


def _workbuddy_full(root):
    # Check the package tree before reading its product manifest.
    if not _workbuddy_path(root,directory=True):
        return None
    # Windows checks each parent in _workbuddy_file; POSIX checks only the leaf there.
    if not WINDOWS and any(not _workbuddy_path(root/sub,directory=True) for sub in ('dist','bin')):
        return None
    launcher=root/'bin/codebuddy'
    metadata=root/'product.json'
    if not all(_workbuddy_file(p) for p in (metadata,root/'dist/codebuddy.js',launcher)):
        return None
    product=_metadata(metadata)
    if (isinstance(product,dict) and product.get('productName')=='WorkBuddy'
            and product.get('dataFolderName')=='.workbuddy'):
        return launcher
    return None


def workbuddy_cli():
    override = os.environ.get('AI_RELAY_WORKBUDDY_CLI')
    if override:
        if _workbuddy_local_override(override):
            script = Path(override)
            if script.is_absolute() and script.suffix == '.mjs':
                valid=_workbuddy_path(script) if WINDOWS else script.is_file()
                if valid:
                    return script
        raise RuntimeError('AI_RELAY_WORKBUDDY_CLI 必须指向已安装的 WorkBuddy 本机 .mjs 绝对路径。')
    found=False
    for roots in _workbuddy_install_roots():
        found=True
        for root in roots:
            lite=root/'dist/codebuddy-lite-wb.mjs'
            if _workbuddy_file(lite):
                return lite  # Keep the existing non-interactive transport when both files are present.
            launcher=_workbuddy_full(root)
            if launcher:
                return launcher
    if found:
        raise WorkBuddyIncomplete('已检测到 WorkBuddy 安装目录，但缺少可用 CLI 组件。')
    if not WINDOWS:
        raise RuntimeError('请设置 AI_RELAY_WORKBUDDY_CLI 指向 WorkBuddy 内置的 .mjs 文件。')
    raise RuntimeError('未找到 WorkBuddy 内置审查 CLI，请检查安装目录。')


def command(api):
    if api=='qoder':
        if WINDOWS:
            if QODER_NATIVE.is_file():
                return [str(QODER_NATIVE)]
            native=Path.home()/'.local/bin/qodercli.exe'
            if native.is_file():
                return [str(native)]
        else:
            native=which_tool('qodercli')
            if native:
                return [native]
    node = which_tool('node.exe' if WINDOWS else 'node')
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


def workbuddy_interactive(script=None):
    """The desktop's lite/headless artifact does not have an interactive UI."""
    script=script or workbuddy_cli()
    return _workbuddy_full(script.parent.parent)


def _workbuddy_login_args():
    installed=command('workbuddy')
    launcher=workbuddy_interactive(Path(installed[-1]))
    if not launcher:
        raise RuntimeError('此 WorkBuddy 内置 CLI 仅支持无界面运行，没有可交互的 CLI 登录；没有启动窗口。')
    return [installed[0],str(launcher),'--tools','','--strict-mcp-config',
            '--mcp-config','{"mcpServers":{}}','--setting-sources','user','--settings','{"disableAllHooks":true}']


def _workbuddy_login_console():
    if not (sys.stdin and sys.stdin.isatty() and sys.stdout and sys.stdout.isatty()):
        return 3
    print('WorkBuddy 独立 CLI   ·   输入 /login 后按厂商提示完成；/model list 查看型号。',flush=True)
    try:
        env={k:v for k,v in os.environ.items() if k.upper() not in
             {'CODEBUDDY_FORCE_HEADLESS_BUNDLE','CODEBUDDY_FORCE_LITE_WB_BUNDLE','NODE_OPTIONS','NODE_PATH'}}
        code=subprocess.call(_workbuddy_login_args(),cwd=Path.cwd(),env=env)
    except (RuntimeError,OSError):
        code=2
    if code:
        print('WorkBuddy CLI 终端启动或运行失败（退出码 '+str(code)+'）。已保留窗口以便查看。',flush=True)
        try:
            input('按 Enter 返回 AI Relay：')
        except (EOFError,KeyboardInterrupt):
            pass
    return code


def _workbuddy_console_entry():
    # A packaged parent extracts its modules privately. The official login
    # console can outlive that parent; restart the verified durable release
    # (the child bootstrap verifies it again) rather than its extracted file.
    release=getattr(sys,'_ai_relay_release',None)
    if release is None:
        return Path(__file__).resolve()
    try:
        if isinstance(release,str):
            path=Path(release)
            if (path.is_absolute() and path.suffix.casefold()=='.pyz'
                    and path.resolve(strict=True)==path and path.is_file()):
                return path
    except (OSError,ValueError):
        pass
    raise RuntimeError('正式发行文件已移动或不存在，不能启动独立登录终端。请重新打开 AI Relay。')


def login(api, *, waitable=False):
    args=_workbuddy_login_args() if api=='workbuddy' else command(api)
    if api=='qoder':
        args.append('login')
    # Interactive login belongs to the user. No access token is read by Relay.
    cwd=ROOT/'login'/api
    cwd.mkdir(parents=True,exist_ok=True)
    if not WINDOWS:
        # Display only. Never invoke a shell or launch an interactive login invisibly.
        return 'cd ' + shlex.quote(str(cwd)) + ' && ' + shlex.join(args)
    if api=='workbuddy':
        # The visible console runs a fixed local entry point, no shell or captured credential I/O.
        exe=Path(sys.executable)
        if exe.name.lower()=='pythonw.exe':
            exe=exe.with_name('python.exe')
        args=[str(exe),'-B','-E','-s','-X','utf8',str(_workbuddy_console_entry()),'--workbuddy-login-console']
    proc=subprocess.Popen(args,cwd=cwd,creationflags=subprocess.CREATE_NEW_CONSOLE)
    return proc if waitable else None


def qoder_status(cancel=None):
    with tempfile.TemporaryDirectory(prefix='relay-qoder-') as work:
        code,out,_=run(work,command('qoder')+['status','-o','json'],timeout=25,check=False,cancel=cancel)
        if code:
            raise RuntimeError('Qoder 状态查询失败，请检查 CLI 登录。')
        status=json.loads(out).get('logged_in')
        return status if isinstance(status,bool) else None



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
    if api=='workbuddy':
        # The lite bundle's help/product/SDK compatibility lists are not an
        # authenticated entitlement. Even with an empty profile they report old IDs.
        return {'auto':(DEFAULT,)}
    if api!='codebuddy':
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
        available['default-model']=(DEFAULT,)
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
    if api=='workbuddy':
        return []  # --help and get_available_models can both return an offline seed.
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
            if title=='WorkBuddy' and message.startswith('未登录'):
                return 'WorkBuddy CLI 未登录或登录已失效。在该路线查明适用的 CLI 登录方式；不会借用桌面账号。'
            return f'{title} CLI {message}'
    if code:
        return f'{title} CLI 退出 {code}，未收到有效结果。请核对登录、模型与思考程度。'
    return f'{title} CLI 未返回有效的最终结果。'


def receipt_state(data, *, inner=False):
    """An absent marker is legacy-compatible; an explicit marker must be understood."""
    states=[]
    for key in ('status','subtype','type') if inner else ('status','subtype'):
        if key in data:
            value=data[key]
            normalized=('_'.join(value.casefold().replace('-', ' ').replace('_', ' ').split())
                        if isinstance(value, str) else None)
            # A nested result kind denotes a valid receipt, but "result" does
            # not by itself describe an accepted status or subtype.
            if key=='type' and normalized=='result':
                normalized='success'
            states.append(normalized)
    if any(state in ('cancelled','canceled') for state in states):
        return 'cancelled'
    if any(state in ('timeout','timed_out','timedout') for state in states):
        return 'timeout'
    if (any(state not in ('success','succeeded','completed','final') for state in states)
            or ('success' in data and data['success'] is not True)
            or data.get('is_error') or data.get('error') or data.get('errors')):
        return 'failed'
    return 'complete'


def require_receipt_progress(state,title):
    if state=='timeout':
        raise TimeoutError(title+' CLI 本批回执标记为超时，未计入覆盖，未重发。')
    if state=='cancelled':
        raise RuntimeError('已取消')


def decode(api,code,out,err):
    title=NAMES[api]
    data=_terminal(out)
    state=receipt_state(data)
    require_receipt_progress(state,title)
    if code or not data or data.get('type')=='error' or state!='complete':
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


if __name__=='__main__' and sys.argv[1:]==['--workbuddy-login-console']:
    raise SystemExit(_workbuddy_login_console())
