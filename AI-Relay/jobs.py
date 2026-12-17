"""Shared local process, Git snapshot and report storage."""
import hashlib
import json
import os
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path

from handoff import mask

DEFAULT = Path('D:/work/flutter/sunloginclient_biweekly')
HOME = Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'AI-Relay' / 'reports'
FLAGS = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def run(root, cmd, *, stdin=None, timeout=90, cancel=None, check=True, isolated=None):
    env = dict(os.environ, FLUTTER_SUPPRESS_ANALYTICS='true', DART_SUPPRESS_ANALYTICS='true',
               NO_COLOR='1', GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0')
    if isolated:
        for name in list(env):
            if name.startswith(('ANTHROPIC_', 'CLAUDE_CODE_USE_', 'OPENAI_', 'CODEX_API_')):
                env.pop(name)
    if cancel and cancel.is_set():
        raise RuntimeError('已取消')
    with subprocess.Popen(cmd, cwd=root, env=env, creationflags=FLAGS, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE) as p:
        started = time.monotonic()
        while True:
            try:
                out, err = p.communicate(stdin.encode() if stdin is not None else None, timeout=.6)
                break
            except subprocess.TimeoutExpired:
                stdin = None
                stopped = cancel and cancel.is_set()
                if stopped or time.monotonic() - started > timeout:
                    if os.name == 'nt':
                        subprocess.run(['taskkill.exe', '/PID', str(p.pid), '/T', '/F'],
                                       capture_output=True, creationflags=FLAGS)
                    if p.poll() is None:
                        p.kill()
                    p.communicate()
                    raise RuntimeError('已取消' if stopped else f'超时 {timeout}s')
    text, error = (b.decode('utf-8', 'replace') for b in (out, err))
    if check and p.returncode:
        raise RuntimeError(f'{Path(cmd[0]).name} 退出 {p.returncode}  ' + mask(error or text)[-800:])
    return p.returncode, text, error


def cli(name):
    native = shutil.which(name + '.exe')
    shim = shutil.which(name + '.cmd')
    if shim and name in ('ocr', 'codex'):
        js = {'ocr': '@alibaba-group/open-code-review/bin/ocr.js',
              'codex': '@openai/codex/bin/codex.js'}[name]
        script = Path(shim).parent / 'node_modules' / js
        if script.is_file() and shutil.which('node.exe'):
            return [shutil.which('node.exe'), str(script)]
    if native:
        return [native]
    raise RuntimeError('找不到可用命令 ' + name)


def git(root, *args):
    return run(root, ['git', '--no-pager', '-c', 'core.quotepath=false', '--literal-pathspecs', *args])[1]


def repo(folder):
    if not str(folder).strip() or not Path(folder).is_dir():
        raise ValueError('请选择本地 Git 项目目录')
    return Path(git(folder, 'rev-parse', '--show-toplevel').strip()).resolve()


def local_file(root, name):
    p = (root / name).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        raise ValueError('路径不在项目内或文件不存在 ' + name)
    return p


def snapshot(root):
    head = git(root, 'rev-parse', 'HEAD').strip()
    branch = git(root, 'rev-parse', '--abbrev-ref', 'HEAD').strip()
    if git(root, 'ls-files', '-u'):
        raise ValueError('检测到未解决的合并冲突，请先解决冲突。')
    files = git(root, 'diff', '--no-ext-diff', '--no-textconv', '--no-renames',
                '--name-only', '-z', 'HEAD').split('\0')
    new = git(root, 'ls-files', '--others', '--exclude-standard', '-z').split('\0')
    names = sorted(set(files + new) - {''})
    digest = hashlib.sha256((branch + '\0' + head).encode())
    for name in names:
        path = root / name
        digest.update(name.encode() + b'\0')
        if path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError('不处理符号链接或仓库外路径 ' + name)
        if path.is_file():
            with path.open('rb') as f:
                digest.update(hashlib.file_digest(f, 'sha256').digest())
        else:
            digest.update(b'missing-or-submodule')
    return dict(head=head, branch=branch, files=names, fingerprint=digest.hexdigest())


def history(root, branch, kind):
    code = hashlib.sha256((str(root).casefold() + '\0' + branch).encode()).hexdigest()[:16]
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
