"""WorkBuddy / Qoder: independent CLI sessions, stdin prompts and native sign-in."""
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from jobs import run

ROOT = Path(os.environ.get('LOCALAPPDATA',Path.home()))/'AI-Relay'
PACKAGES = ROOT/'cli/node_modules'
NAMES = {'qoder':'Qoder', 'workbuddy':'WorkBuddy', 'codebuddy':'CodeBuddy Code'}


def workbuddy_cli():
    locations = [Path('D:/软件/WorkBuddy'), Path(os.environ.get('LOCALAPPDATA',Path.home()))/'Programs/WorkBuddy']
    for base in locations:
        paths = list(base.glob('versions/*/resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs'))
        if paths:
            return max(paths,key=lambda x: tuple(map(int,re.findall(r'\d+',x.parents[4].name))))
    raise RuntimeError('未找到 WorkBuddy 内置审查 CLI，请检查安装目录。')


def command(api):
    node = shutil.which('node.exe')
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
    subprocess.Popen(args,cwd=cwd,creationflags=subprocess.CREATE_NEW_CONSOLE)


def qoder_status(cancel=None):
    with tempfile.TemporaryDirectory(prefix='relay-qoder-') as work:
        code,out,_=run(work,command('qoder')+['status','-o','json'],timeout=25,check=False,cancel=cancel)
        if code:
            raise RuntimeError('Qoder 状态查询失败，请检查 CLI 登录。')
        return json.loads(out).get('logged_in') is True


def cli_models(api,cancel=None):
    with tempfile.TemporaryDirectory(prefix='relay-catalog-') as work:
        if api=='qoder' and not qoder_status(cancel):
            raise RuntimeError('Qoder CLI 未登录，请点击「登录」。')
        args=['--list-models'] if api=='qoder' else ['--help']
        code,out,_=run(work,command(api)+args,timeout=35,check=False,cancel=cancel)
        if code:
            raise RuntimeError('无法读取模型列表')
        if api!='qoder':
            match=re.search(r'Currently supported:\s*\(([^)]+)\)',out)
            return [v.strip() for v in match[1].split(',')] if match else []
        clean=re.sub(r'\x1b\[[\d;]*m','',out)
        try:
            records=json.loads(clean)
            if isinstance(records,dict):
                records=records.get('models',[])
            names=[x if isinstance(x,str) else x.get('id') or x.get('name') for x in records if isinstance(x,(str,dict))]
        except ValueError:
            names=re.findall(r'(?m)^\s*[-*│]?\s*([\w./:-]+)(?=\s{2,}|\s*$|\s*│)',clean)
        return list(dict.fromkeys(s for s in names if s and s.lower() not in {'model','name','id','models'}))


def decode(api,code,out,err):
    title=NAMES[api]
    if re.search(r'authentication required|not logged in|please (?:log|sign) in|/login command|需要登录|未登录',
                 err+' '+out[:300],re.I):
        raise RuntimeError(f'{title} CLI 未登录，请点该行「登录」后重试。')
    if code:
        raise RuntimeError(f'{title} CLI 退出 {code}，请核对账号、模型和强度。')
    try:
        data=json.loads(out)
    except ValueError:
        data=None
        for line in reversed(out.splitlines()):
            try:
                candidate=json.loads(line)
                if isinstance(candidate,dict) and ('result' in candidate or 'reviewed' in candidate):
                    data=candidate
                    break
            except ValueError:
                continue
    if not isinstance(data,dict) or data.get('is_error') or data.get('error'):
        raise RuntimeError(f'{title} 没有返回有效结果，请检查 CLI 登录和模型权限。')
    result=data.get('result',data.get('text'))
    if 'reviewed' in data and 'findings' in data:
        result=data
    if isinstance(result,dict):
        result=json.dumps(result,ensure_ascii=False)
    if not isinstance(result,str) or not result.strip():
        raise RuntimeError(f'{title} 未返回可用文本。')
    used=data.get('modelUsage') or data.get('model_usage') or {}
    model=data.get('model') or (next(iter(used),'') if isinstance(used,dict) else '')
    if not isinstance(model,str) or not re.fullmatch(r'[\w./:\[\]-]{1,150}',model):
        model=''
    return result,model


def call(route,payload,cancel=None,probe=False):
    api=route.provider.api
    if api=='qoder' and not qoder_status(cancel):
        raise RuntimeError('Qoder CLI 未登录，请点击「登录」。')
    args=command(api)+['--print','--model',route.model,'--output-format','json','--tools','',
                       '--strict-mcp-config','--no-session-persistence','--permission-mode',
                       'dont_ask' if api=='qoder' else 'dontAsk']
    if route.effort!='默认':
        args.extend(['--reasoning-effort' if api=='qoder' else '--effort',route.effort])
    with tempfile.TemporaryDirectory(prefix='relay-'+api+'-') as work:
        rc,out,err=run(work,args,stdin=payload,cancel=cancel,check=False,timeout=75 if probe else 480)
    return decode(api,rc,out,err)
