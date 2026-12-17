"""Platform boundaries for the Qt review app. No desktop automation on POSIX."""
import os
from pathlib import Path
import signal
import subprocess
import sys


WINDOWS = sys.platform == 'win32'
MAC = sys.platform == 'darwin'
OS_LABEL = 'Windows' if WINDOWS else 'macOS' if MAC else 'Linux'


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


def initial_project():
    """Select the previous Windows project, or a Git work tree containing cwd."""
    if WINDOWS:
        legacy = Path('D:/work/flutter/sunloginclient_biweekly')
        if (legacy / '.git').exists():
            return legacy
    cwd = Path.cwd()
    return next((p for p in (cwd, *cwd.parents) if (p / '.git').exists()), None)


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
