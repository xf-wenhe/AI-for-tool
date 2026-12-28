"""Platform boundaries for the Qt review app. No desktop automation on POSIX."""
import os
import posixpath
import shutil
from pathlib import Path
import signal
import subprocess
import sys


WINDOWS = sys.platform == 'win32'
MAC = sys.platform == 'darwin'
OS_LABEL = 'Windows' if WINDOWS else 'macOS' if MAC else 'Linux'


def posix_search_path(path, home, system):
    # Desktop launchers may not inherit the login-shell PATH. Preserve absolute
    # entries; append standard user/system install directories, never a repo or
    # relative/empty entry. Never source shell scripts.
    home=str(home).rstrip('/')
    fallback = [home+'/.local/bin',home+'/bin',home+'/.cargo/bin'] if posixpath.isabs(home) and ':' not in home else []
    if system=='darwin':
        fallback.extend(('/opt/homebrew/bin','/opt/homebrew/sbin'))
    fallback.extend(('/usr/local/bin','/usr/local/sbin','/usr/bin','/bin','/usr/sbin','/sbin'))
    return ':'.join(dict.fromkeys(p for p in (*path.split(':'),*fallback)
                                  if posixpath.isabs(p)))


def tool_path():
    if WINDOWS:
        return os.environ.get('PATH')
    return posix_search_path(os.environ.get('PATH',''),Path.home(),sys.platform)


def which_tool(name):
    if WINDOWS:
        return shutil.which(name)
    # A direct POSIX CLI must really be executable, including script shims.
    return shutil.which(name,path=tool_path())


def process_environment():
    env=dict(os.environ)
    if not WINDOWS:
        env['PATH']=tool_path()
    return env


def directories(system, home, env):
    """Keep Windows installs intact. Ignore relative XDG variables, per XDG."""
    def base(name, fallback):
        value = Path(env.get(name) or '')
        return value if value.is_absolute() else fallback

    if system == 'win32':
        data = base('LOCALAPPDATA', home / 'AppData/Local')
        config = base('APPDATA', home / 'AppData/Roaming')
    elif system == 'darwin':
        data = config = home / 'Library/Application Support'
    else:
        data = base('XDG_DATA_HOME', home / '.local/share')
        config = base('XDG_CONFIG_HOME', home / '.config')
    return data / 'AI-Relay', config / 'com.qoder.app.stable/main.sqlite'


APP_HOME, QODER_DB = directories(sys.platform, Path.home(), os.environ)


def initial_project(args=()):
    # Explicit project parameters are authoritative. Do not probe a different
    # repository or even inspect the current directory when one is supplied.
    if args:
        return args[0] or None
    try:
        cwd=Path.cwd().resolve()
        home=Path.home().resolve()
        release=getattr(sys,'_ai_relay_release',None)
        launch_dir=Path(release).resolve().parent if release else Path(__file__).resolve().parent
    except (OSError,RuntimeError,TypeError,ValueError):
        return None
    # File association launchers commonly use the artifact directory as cwd.
    # Don't climb from a release/source folder into the developer's monorepo.
    reserved=launch_dir.name.casefold() in ('release','源码')
    if (cwd==home or cwd==launch_dir
            or (reserved and (cwd.is_relative_to(launch_dir) or cwd==launch_dir.parent))):
        return None
    # A genuine terminal working directory may be inside a selected repo,
    # including worktrees with a plain .git reference file. Don't infer a
    # project from the user's home or drive root on a no-argument startup.
    for folder in (cwd,*cwd.parents):
        if folder==home or folder.parent==folder:
            return None
        try:
            if (folder/'.git').exists():
                return folder
        except OSError:
            return None
    return None


def stop_tree(proc):
    """Only for children launched with start_new_session=True on POSIX."""
    if WINDOWS:
        if proc.poll() is not None:
            return
        try:
            subprocess.run(['taskkill.exe', '/PID', str(proc.pid), '/T', '/F'],
                           capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW,
                           timeout=5)
        except (OSError, subprocess.TimeoutExpired):
            pass
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            return
    if proc.poll() is None:
        proc.kill()
