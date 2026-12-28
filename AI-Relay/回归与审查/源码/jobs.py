"""Shared local process, Git snapshot and report storage."""
import hashlib
import json
import os
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path

from relay_mask import mask

from relay_platform import APP_HOME, WINDOWS, which_tool, process_environment

HOME = APP_HOME / 'reports'
FLAGS = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def run(root, cmd, *, stdin=None, timeout=90, cancel=None, check=True, isolated=None, claude_proxy_url=None, bridge_token=None, git_excludes=None):
    env = dict(process_environment(), FLUTTER_SUPPRESS_ANALYTICS='true', DART_SUPPRESS_ANALYTICS='true',
               NO_COLOR='1', GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0')
    if git_excludes is not None:
        index=int(env.get('GIT_CONFIG_COUNT') or 0)
        env[f'GIT_CONFIG_KEY_{index}']='core.excludesFile'
        env[f'GIT_CONFIG_VALUE_{index}']=str(git_excludes)
        env['GIT_CONFIG_COUNT']=str(index+1)
    if isolated:
        # The parent override otherwise silently wins over an explicit per-job flag.
        if isolated == 'claude' and '--effort' in cmd:
            env.pop('CLAUDE_CODE_EFFORT_LEVEL', None)
        for name in list(env):
            if name.startswith(('ANTHROPIC_', 'CLAUDE_CODE_USE_', 'OPENAI_', 'CODEX_API_')):
                env.pop(name)
    if bridge_token:
        if not claude_proxy_url or not claude_proxy_url.startswith('http://127.0.0.1:'):
            raise ValueError('独立 Claude Code 需要回环地址')
        env={k:v for k,v in env.items() if k.upper() in {
            'PATH','LANG','LC_ALL','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','TERM','NO_COLOR'}}
        for k in ('HOME','USERPROFILE','APPDATA','LOCALAPPDATA','TMPDIR','TMP','TEMP','XDG_CONFIG_HOME','XDG_CACHE_HOME','CLAUDE_CONFIG_DIR'):
            env[k]=str(root)
        env['DISABLE_AUTOUPDATER']='1'
    if claude_proxy_url:
        if isolated!='claude':raise ValueError('代理仅用于 Claude Code')
        env.pop('CLAUDE_CODE_OAUTH_TOKEN',None)
        env.update(ANTHROPIC_BASE_URL=claude_proxy_url,ANTHROPIC_API_KEY=bridge_token or 'PROXY_MANAGED',
                   CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1',NO_PROXY='localhost,127.0.0.1',
                   no_proxy='localhost,127.0.0.1')
    if cancel and cancel.is_set():
        raise RuntimeError('已取消')
    from process_guard import communicate
    code,out,err=communicate(cmd,root,env,stdin.encode() if stdin is not None else None,
                             timeout,cancel,FLAGS)
    text, error = (b.decode('utf-8', 'replace') for b in (out, err))
    if check and code:
        raise RuntimeError(f'{Path(cmd[0]).name} 退出 {code}  ' + mask(error or text)[-800:])
    return code, text, error


def cli(name):
    if name=='codex':
        from codex_runtime import selected
        command,_=selected()
        if not command:raise RuntimeError('未找到兼容的 Codex CLI，请安装或升级')
        return list(command)
    if not WINDOWS:
        native = which_tool(name)
        if native:
            return [str(Path(native).absolute())]
        raise RuntimeError('找不到可用命令 ' + name)
    native = shutil.which(name + '.exe')
    shim = shutil.which(name + '.cmd')
    if shim and name=='ocr':
        exe=Path(shim).parent/'node_modules/@alibaba-group/open-code-review/node_modules/@alibaba-group/ocr-win32-x64/bin/opencodereview.exe'
        if exe.is_file():
            return [str(exe)]
        script=Path(shim).parent/'node_modules/@alibaba-group/open-code-review/bin/ocr.js'
        if script.is_file() and shutil.which('node.exe'):
            return [shutil.which('node.exe'), str(script)]
    if native:
        return [native]
    raise RuntimeError('找不到可用命令 ' + name)


def git(root, *args, cancel=None):
    return run(root, ['git', '--no-pager', '-c', 'core.quotepath=false', '--literal-pathspecs', *args], cancel=cancel)[1]


def repo(folder):
    if not str(folder).strip() or not Path(folder).is_dir():
        raise ValueError('请选择本地 Git 项目目录')
    return Path(git(folder, 'rev-parse', '--show-toplevel').strip()).resolve()


def local_file(root, name):
    p = (root / name).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        raise ValueError('路径不在项目内或文件不存在 ' + name)
    return p


def scan(root, cancel=None):
    """Display-only Git metadata. Never authorize a review or a test with this."""
    # One NUL-delimited status captures HEAD, branch, conflicts and both file lists.
    # A repository's status display preferences must not hide a registered
    # submodule's real changes from the explicitly selectable inventory.
    state=git(root,'status','--porcelain=v2','--branch','--no-ahead-behind','--no-renames',
              '--ignore-submodules=none','-uall','-z',cancel=cancel)
    head,branch,files,new,links='','',[],[],set()
    for record in state.split('\0'):
        if record.startswith('# branch.oid '):
            head=record[13:]
        elif record.startswith('# branch.head '):
            branch=record[14:]
        elif record.startswith('u '):
            raise ValueError('检测到未解决的合并冲突，请先解决冲突。')
        elif record.startswith('1 '):
            fields=record.split(' ',8)
            files.append(fields[8])
            if fields[2].startswith('S') or '160000' in fields[3:5]:
                links.add(fields[8])
        elif record.startswith('? '):
            new.append(record[2:])
    if not head or head=='(initial)' or not branch:
        raise ValueError('仓库尚无可审查的提交')
    if branch=='(detached)':
        branch='HEAD'
    return dict(head=head,branch=branch,files=sorted(set(files+new)),
                untracked=sorted(new),gitlinks=sorted(links))


def snapshot(root):
    """Fresh content proof for preview, dispatch, regression and watch checks."""
    state=scan(root)
    return fingerprint(root,state,state['files'])


def fingerprint(root,state,names,cancel=None,progress=None):
    head,branch=state['head'],state['branch']
    digest = hashlib.sha256((branch + '\0' + head).encode())
    last_update=0
    for index,name in enumerate(names,1):
        if cancel and cancel.is_set():
            raise RuntimeError('已取消')
        if progress and (len(names)<=50 or time.monotonic()-last_update>=.1):
            progress(index-1,len(names),name)
            last_update=time.monotonic()
        path = root / name
        digest.update(name.encode() + b'\0')
        if path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError('不处理符号链接或仓库外路径 ' + name)
        if path.is_file():
            with path.open('rb') as f:
                content=hashlib.sha256()
                while True:
                    if cancel and cancel.is_set():
                        raise RuntimeError('已取消')
                    chunk=f.read(1024*1024)
                    if not chunk:break
                    content.update(chunk)
                    if progress and time.monotonic()-last_update>=.25:
                        progress(index-1,len(names),f'{name}  ·  已读 {f.tell()/1048576:.1f} MiB')
                        last_update=time.monotonic()
                digest.update(content.digest())
        else:
            digest.update(b'missing-or-submodule')
    if progress:
        progress(len(names),len(names),'')
    return dict(state, fingerprint=digest.hexdigest())


def history(root, branch, kind):
    identity = str(root).casefold() if WINDOWS else str(root)
    code = hashlib.sha256((identity + '\0' + branch).encode()).hexdigest()[:16]
    return HOME / f'{root.name}-{code}' / kind


def previous(folder):
    for path in sorted(folder.glob('*/result.json'), reverse=True):
        try:
            yield json.loads(path.read_text(encoding='utf8'))
        except (OSError, ValueError):
            continue


def save(folder, data, report):
    out = folder / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    out.mkdir(parents=True, exist_ok=False)
    data['time'] = datetime.now().isoformat(timespec='seconds')
    (out / 'report.txt').write_text(report, encoding='utf-8-sig')
    (out / 'result.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf8')
    return out
