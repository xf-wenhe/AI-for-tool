"""Desktop integration for the current user's installed Python runtime."""
import os
import struct
import subprocess
import sys
from pathlib import Path

APP_ID='org.airelay.Review'
NAME='AI-Relay'


def prepare():
    if sys.platform=='win32':
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(ctypes.c_wchar_p(APP_ID))


def apply(app):
    from studio_theme import icon
    app.setApplicationName(NAME)
    app.setApplicationDisplayName(NAME)
    app.setDesktopFileName(APP_ID)
    app.setWindowIcon(icon('logo',size=256))


def png(size):
    from studio_theme import icon
    from PySide6.QtCore import QBuffer,QIODevice
    buf=QBuffer()
    buf.open(QIODevice.WriteOnly)
    image=icon('logo',size=size//2).pixmap(size,size).toImage()
    if image.width()!=size or not image.save(buf,'PNG'):
        raise RuntimeError('无法生成图标')
    return bytes(buf.data())


def ico():
    sizes=(16,24,32,48,64,128,256)
    header=struct.pack('<HHH',0,1,len(sizes))
    images=b''
    for size in sizes:
        data=png(size)
        header+=struct.pack('<BBBBHHII',size%256,size%256,0,0,1,32,len(data),6+16*len(sizes)+len(images))
        images+=data
    return header+images


def linux_entry(exe,archive):
    def quote(value):
        s=str(value)
        if any(c in s for c in '\r\n'):raise ValueError('启动路径包含换行')
        for c in ('\\','"','`','$'):s=s.replace(c,'\\'+c)
        return '"'+s.replace('\\','\\\\').replace('%','%%')+'"'
    return (f'[Desktop Entry]\nType=Application\nName={NAME}\nIcon={APP_ID}\n'
            f'Exec={quote(exe)} {quote(archive)}\nTerminal=false\n'
            f'StartupWMClass={NAME}\nCategories=Development;\n')


def install_linux(archive):
    base=Path(os.environ.get('XDG_DATA_HOME',''))
    if not base.is_absolute():base=Path.home()/'.local/share'
    for size in (48,128,256,512):
        path=base/f'icons/hicolor/{size}x{size}/apps/{APP_ID}.png'
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(png(size))
    entry=base/'applications'/(APP_ID+'.desktop')
    entry.parent.mkdir(parents=True,exist_ok=True)
    entry.write_text(linux_entry(sys.executable,archive),encoding='utf8')
    return entry


def install_windows(archive):
    import pythoncom
    from win32com.shell import shell,shellcon
    from win32com.propsys import propsys,pscon
    from relay_platform import APP_HOME
    exe=Path(sys.executable).with_name('pythonw.exe')
    if not exe.is_file():exe=Path(sys.executable)
    APP_HOME.mkdir(parents=True,exist_ok=True)
    image=APP_HOME/'AI-Relay.ico'
    image.write_bytes(ico())
    for folder in (shellcon.CSIDL_PROGRAMS,shellcon.CSIDL_DESKTOPDIRECTORY):
        root=Path(shell.SHGetFolderPath(0,folder,0,0))
        link=pythoncom.CoCreateInstance(shell.CLSID_ShellLink,None,pythoncom.CLSCTX_INPROC_SERVER,shell.IID_IShellLink)
        link.SetPath(str(exe))
        link.SetArguments(subprocess.list2cmdline([str(archive)]))
        link.SetWorkingDirectory(str(archive.parent))
        link.SetIconLocation(str(image),0)
        store=link.QueryInterface(propsys.IID_IPropertyStore)
        store.SetValue(pscon.PKEY_AppUserModel_ID,propsys.PROPVARIANTType(APP_ID,pythoncom.VT_LPWSTR))
        store.Commit()
        link.QueryInterface(pythoncom.IID_IPersistFile).Save(str(root/(NAME+'.lnk')),True)
    return root/(NAME+'.lnk')


def install(archive):
    from studio_theme import QApplication
    prepare()
    app=QApplication([])
    apply(app)
    if sys.platform=='win32':return install_windows(archive)
    if sys.platform=='linux':return install_linux(archive)
    raise RuntimeError('macOS 请打开 AI-Relay.app')
