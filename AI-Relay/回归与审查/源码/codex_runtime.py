"""Resolve one compatible Codex runtime per launch, without model requests."""
import os
import re
import tempfile
from functools import lru_cache
from pathlib import Path
from relay_platform import WINDOWS, MAC, tool_path


def candidates():
    home=Path.home()
    if MAC:
        for directory in (Path('/Applications'),home/'Applications'):
            for app in ('ChatGPT','Codex'):
                root=directory/(app+'.app')/'Contents/Resources'
                yield (root/'codex-cli/CodexCLI.app/Contents/MacOS/codex',)
                yield (root/'codex',)
    paths=[]
    for raw in (tool_path() or '').split(os.pathsep):
        directory=Path(raw.strip('"'))
        if directory.is_absolute() and directory!=Path.cwd():
            paths.append(directory)
    if WINDOWS:
        for var in ('LOCALAPPDATA','ProgramFiles'):
            base=Path(os.environ.get(var,''))
            if not base.is_absolute():continue
            for app in ('Codex','ChatGPT'):
                for root in (base/app,base/'Programs'/app):
                    yield (root/'resources/codex.exe',)
                    yield (root/'app/resources/codex.exe',)
        for var,sub in (('APPDATA','npm'),('LOCALAPPDATA','Microsoft/WindowsApps'),('ProgramFiles','nodejs')):
            base=Path(os.environ.get(var,''))
            if base.is_absolute():paths.append(base/sub)
        node=next((x/'node.exe' for x in paths if (x/'node.exe').is_file()),None)
        for directory in paths:
            yield (directory/'codex.exe',)
            if node:yield (node,directory/'node_modules/@openai/codex/bin/codex.js')
    else:
        for directory in paths+[home/'.npm-global/bin',Path('/snap/bin'),Path('/opt/codex/resources')]:
            yield (directory/'codex',)


def inspect_command(command,work):
    from jobs import run
    def query(*args):
        code,out,_=run(work,[*command,*args],timeout=4,check=False,isolated='codex')
        return out if not code else ''
    version=re.search(r'(?m)^codex(?:-cli)?\s+(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)',query('--version'))
    if not version:return None
    help_text=query('exec','--help')
    flags=('--ignore-user-config','--ephemeral','--skip-git-repo-check','--sandbox','--output-last-message')
    if not all(flag in help_text.split() for flag in flags):return None
    features={line.split()[0] for line in query('features','list').splitlines() if line.strip()}
    if not {'apps','shell_tool','plugins','multi_agent'}<=features:return None
    return version[1]


@lru_cache(maxsize=1)
def selected():
    best=None
    seen=set()
    with tempfile.TemporaryDirectory() as work:
        for paths in candidates():
            try:
                if not all(p.is_file() for p in paths) or not os.access(paths[0],os.X_OK):continue
                identity=tuple(p.resolve() for p in paths)
                if identity in seen:continue
                seen.add(identity)
                command=tuple(map(str,paths))
                version=inspect_command(command,work)
                if not version:continue
                score=tuple(map(int,version.split('-')[0].split('+')[0].split('.')))+('-' not in version,)
                if not best or score>best[0]:best=(score,command,version)
            except (OSError,RuntimeError,ValueError):
                continue
    return best[1:] if best else ((),'')


def description():
    command,version=selected()
    return f'Codex {version} · {command[-1]}' if command else '未找到兼容的 Codex CLI，请安装或升级'
