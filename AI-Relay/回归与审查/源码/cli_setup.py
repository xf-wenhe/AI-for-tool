"""Explicit Windows setup for the two review CLIs; no dispatch, credentials or shell installers."""
from contextlib import contextmanager
import base64
import hashlib
import os
from pathlib import Path
import platform
import shutil
import stat
import subprocess
import sys
import tempfile
from threading import Lock
import time
import urllib.error
import urllib.request
import zipfile

from jobs import run
from relay_platform import APP_HOME, WINDOWS
import review_cli

NAMES = {'qoder':'Qoder','workbuddy':'WorkBuddy'}
QODER_VERSION = '1.2.0'
QODER_URL = ('https://qoder-ide.oss-accelerate.aliyuncs.com/qodercli/releases/'
             + QODER_VERSION + '/qodercli-windows-x64.zip')
QODER_BYTES = 114_997_011
QODER_SHA = '7cff96b24782d7cd88f6fb85dc979e619336b62afad3a7e650792d64ef3ed322'
QODER_FILES = {'qodercli.exe':270_000_000,'LICENSE':20_000,'NOTICE':20_000,
               'PDF-THIRD-PARTY-NOTICES.txt':200_000,'THIRD-PARTY-LICENSES':80_000}
WORKBUDDY_VERSION = '5.13.1'
WORKBUDDY_URL = ('https://acc-1258344699.cos.ap-guangzhou.myqcloud.com/workbuddy/saas/win32-x64-user/'
                 'WorkBuddy-win32-x64-user-5.13.1.46203104-61cd03a9.exe')
WORKBUDDY_BYTES = 469_805_736
WORKBUDDY_SIGNER = 'Tencent Technology (Shenzhen) Company Limited'

PACKAGES = {
    'qoder': ('Qoder 原生 CLI '+QODER_VERSION, '约 115 MB；安装到 AI Relay 私有目录，不修改 PATH。'),
    'workbuddy': ('WorkBuddy '+WORKBUDDY_VERSION, '约 470 MB；通过腾讯官方安装向导安装含 CLI 的 WorkBuddy。'),
}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*_):
        return None


def _check(api,cancel):
    if api not in NAMES:
        raise ValueError('不支持的自动接入工具。')
    if cancel and cancel.is_set():
        raise RuntimeError('任务已取消。')


# This marker remembers a deliberate route choice, not authentication. It is never used
# to skip a status check, trigger review, or replace an account.
_MARK=b'ai-relay-cli-connected-v1\n'


def was_connected(api):
    if api not in NAMES:
        return False
    path=APP_HOME/'cli'/('connected-'+api)
    try:
        return path.stat().st_size==len(_MARK) and path.read_bytes()==_MARK
    except OSError:
        return False


_MARK_WRITER=Lock()  # Workers only; the Qt thread never waits for disk.


def remember_connection(api, *, cancelled=None):
    _check(api,None)
    if cancelled is not None and cancelled():
        return False
    home=APP_HOME/'cli'
    home.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='connected-',dir=home) as tmp:
        p=Path(tmp)/'mark'
        p.write_bytes(_MARK)
        with _MARK_WRITER:
            # Authorize the one atomic promotion after staging. Once promotion
            # starts, the idempotent consent marker is never rolled back.
            if cancelled is not None and cancelled():
                return False
            p.replace(home/('connected-'+api))
    return True


def inspect(api,cancel=None):
    """No model request. Auth is unknown until confirmed by a safe source."""
    _check(api,cancel)
    try:
        args=review_cli.command(api)
    except review_cli.WorkBuddyIncomplete:
        return 'incomplete'
    except (RuntimeError,OSError):
        if api=='workbuddy':
            try:
                review_cli.workbuddy_cli()
            except review_cli.WorkBuddyIncomplete:
                return 'incomplete'
            except (RuntimeError,OSError):
                # An invalid configured override is not a missing install.
                return 'config' if os.environ.get('AI_RELAY_WORKBUDDY_CLI') else 'missing'
            return 'runtime'  # Bundled WorkBuddy exists but its Node runtime is unavailable.
        return 'missing'
    if api=='workbuddy':
        try:
            return 'unknown' if review_cli.workbuddy_interactive(Path(args[-1])) else 'headless'
        except (RuntimeError,OSError):
            return 'headless'
    try:
        logged=review_cli.qoder_status(cancel)
    except (RuntimeError,ValueError,OSError):
        _check(api,cancel)
        return 'unknown'
    return 'ready' if logged is True else ('signin' if logged is False else 'unknown')


def _support(api):
    if not WINDOWS or platform.machine().lower() not in ('amd64','x86_64'):
        raise RuntimeError('内置自动安装仅支持 Windows x64。其他平台请通过厂商安装当前工具。')
    if sys.getwindowsversion().build < 17763:
        raise RuntimeError('此版本自动安装要求 Windows 10 1809 或更新系统。')
    if api=='workbuddy' and not shutil.which('node.exe'):
        raise RuntimeError('WorkBuddy CLI 还需要 Node.js。请通过 nodejs.org 安装后再连接。')


def _transfer(url,target,size,cancel,sha=None):
    """Fixed vendor request. Never follow even an HTTPS redirect."""
    opener=urllib.request.build_opener(_NoRedirect())
    digest=hashlib.sha256()
    count=0
    until=time.monotonic()+480
    try:
        with opener.open(url,timeout=20) as source,target.open('xb') as dest:
            if source.geturl()!=url or source.status!=200:
                raise RuntimeError('官方安装包地址不匹配，已停止。')
            length=source.headers.get('Content-Length')
            if length and length!=str(size):
                raise RuntimeError('官方安装包大小不匹配，已停止。')
            while True:
                if cancel and cancel.is_set():
                    raise RuntimeError('任务已取消。')
                if time.monotonic()>=until:
                    raise RuntimeError('下载安装包超时。')
                chunk=source.read1(1_048_576)
                if not chunk:
                    break
                count+=len(chunk)
                if count>size:
                    raise RuntimeError('官方安装包超出固定大小，已停止。')
                if sha:
                    digest.update(chunk)
                dest.write(chunk)
    except (urllib.error.URLError,OSError):
        raise RuntimeError('官方安装包下载失败，请核对网络、可用磁盘空间与权限。') from None
    if count!=size or sha and digest.hexdigest()!=sha:
        raise RuntimeError('官方安装包未通过完整性验证，未执行。')


def _qoder_unpack(archive,folder,cancel):
    with zipfile.ZipFile(archive) as z:
        items=z.infolist()
        if len(items)!=len(QODER_FILES) or {x.filename for x in items}!=QODER_FILES.keys():
            raise RuntimeError('Qoder 安装包内容不符合固定清单。')
        for info in items:
            mode=stat.S_IFMT(info.external_attr>>16)
            if mode not in (0,stat.S_IFREG) or info.is_dir() or info.file_size>QODER_FILES[info.filename]:
                raise RuntimeError('Qoder 安装包包含意外文件或超出大小。')
        for info in items:
            with z.open(info) as source,(folder/info.filename).open('xb') as target:
                while True:
                    _check('qoder',cancel)
                    chunk=source.read(1_048_576)
                    if not chunk:
                        break
                    target.write(chunk)


@contextmanager
def _install_lock(api):
    import msvcrt
    where=APP_HOME/'cli'
    where.mkdir(parents=True,exist_ok=True)
    with (where/(api+'.lock')).open('a+b') as f:
        try:
            f.seek(0)
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:
            raise RuntimeError(NAMES[api]+' 正在另一窗口安装。请等待结束后重新连接。') from None
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)


def _native_ready(exe,work,cancel):
    code,out,_=run(work,[str(exe),'--help'],timeout=30,check=False,cancel=cancel)
    required=('--tools','--strict-mcp-config','--no-session-persistence','--permission-mode',
              '--input-format','--settings','--setting-sources','--reasoning-effort',
              '--max-model-request-retries','--mcp-config','--output-format')
    if code or any(flag not in out for flag in required):
        raise RuntimeError('原生 Qoder CLI 未通过只读审查参数检查，未启用。')


def _verify_signer(path,cancel,kind='安装包'):
    # The installer path is read as data from stdin; no string interpolation or remote source.
    ps=Path(os.environ.get('SystemRoot',r'C:\Windows'))/'System32/WindowsPowerShell/v1.0/powershell.exe'
    script=('$ErrorActionPreference="Stop"; $p=[Console]::In.ReadToEnd();'
            '$s=Get-AuthenticodeSignature -LiteralPath $p;'
            'if($s.Status -ne "Valid"){exit 1};'
            '$n=$s.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false);'
            'if($n -cne "'+WORKBUDDY_SIGNER+'"){exit 2}')
    # -EncodedCommand transports exactly this application-owned local verification command.
    # Console.In follows the default code page. Force UTF-8 for arbitrary user profile paths.
    script='[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);'+script
    cmd=[str(ps),'-NoProfile','-NonInteractive','-EncodedCommand',
         base64.b64encode(script.encode('utf-16le')).decode('ascii')]
    code,_,_=run(path.parent,cmd,stdin=str(path),timeout=45,check=False,cancel=cancel)
    if code:
        raise RuntimeError('WorkBuddy '+kind+'没有通过腾讯 Authenticode 签名校验，未运行。')


def install(api,cancel=None):
    """Called exclusively after explicit product choice + an install confirmation."""
    _check(api,cancel)
    _support(api)
    with _install_lock(api):
        try:
            review_cli.command(api)
        except (OSError,RuntimeError):
            pass
        else:
            return  # No reinstall or overwrite of an already supplied tool.
        parent=APP_HOME/'cli/managed'
        parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=api+'-',dir=parent,ignore_cleanup_errors=True) as tmp:
            work=Path(tmp)
            if api=='qoder':
                target=review_cli.QODER_NATIVE.parent
                if target.exists():
                    raise RuntimeError('发现不完整的 Qoder 安装目录，未覆盖。')
                archive=work/'vendor.zip'
                _transfer(QODER_URL,archive,QODER_BYTES,cancel,QODER_SHA)
                content=work/'verified'
                content.mkdir()
                try:
                    _qoder_unpack(archive,content,cancel)
                except (OSError,zipfile.BadZipFile):
                    raise RuntimeError('Qoder 安装包无法安全解包。') from None
                _native_ready(content/'qodercli.exe',work,cancel)
                _check(api,cancel)
                content.rename(target)
            else:
                executable=work/'WorkBuddy-Setup.exe'
                _transfer(WORKBUDDY_URL,executable,WORKBUDDY_BYTES,cancel)
                _verify_signer(executable,cancel)
                _check(api,cancel)
                try:
                    proc=subprocess.Popen([str(executable)],cwd=work)
                except OSError:
                    raise RuntimeError('不能启动 WorkBuddy 官方安装窗口，请核对系统权限。') from None
                until=time.monotonic()+900
                while proc.poll() is None:
                    if time.monotonic()>=until or cancel and cancel.wait(.3):
                        raise RuntimeError('已停止在 Relay 中等待；如官方向导仍开着，请在向导中完成或取消。')
                    if cancel is None:
                        time.sleep(.3)
                if proc.returncode:
                    raise RuntimeError('WorkBuddy 官方安装向导已取消或安装失败。')
                try:
                    review_cli.command(api)
                except (RuntimeError,OSError):
                    raise RuntimeError('尚未检测到 WorkBuddy 内置 CLI。请完成向导，使用默认位置后重新连接。') from None

def open_workbuddy_app(cancel):
    """Explicitly open the verified vendor app. Never substitute its session for CLI auth."""
    from client_review import launcher
    _check('workbuddy',cancel)
    exe=launcher('workbuddy_desktop')
    if not WINDOWS or not exe:
        raise RuntimeError('未找到可验证的 WorkBuddy 官方应用。请从系统应用列表手动打开。')
    _verify_signer(exe,cancel,kind='应用')
    _check('workbuddy',cancel)
    try:
        os.startfile(exe)
    except OSError:
        raise RuntimeError('无法打开 WorkBuddy 官方应用；当前 CLI 线路未改变。') from None


def signin(api,cancel):
    """Start the vendor login in its own user-visible console; never collect its I/O."""
    _check(api,cancel)
    proc=review_cli.login(api,waitable=True)
    if isinstance(proc,str):
        return proc  # Non-Windows returns official run instructions, not shell execution.
    until=time.monotonic()+900
    while proc.poll() is None:
        if time.monotonic()>=until or cancel.wait(.3):
            raise RuntimeError('已停止等待登录；请在官方窗口完成登录或关闭窗口。')
    if proc.returncode:
        if api=='workbuddy':
            raise RuntimeError(f'WorkBuddy CLI 终端未正常结束（退出码 {proc.returncode}），未确认登录。')
        raise RuntimeError(NAMES[api]+' 官方登录已取消或未完成。')
    return None
