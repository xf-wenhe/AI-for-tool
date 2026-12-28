"""Build a local macOS application using the current framework Python and Qt."""
import json
import os
import plistlib
from pathlib import Path
import shutil
import struct
import subprocess
import sys

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[1]))
os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
from studio_theme import QApplication
from desktop_icons import APP_ID,NAME,png

def build(archive):
    app=QApplication([])
    runtime=Path(sys.base_prefix)
    if not (runtime/'Python').is_file():raise RuntimeError('需要 macOS framework Python')
    version=json.loads(subprocess.check_output([sys.executable,str(archive),'--check']))['release'].lstrip('R')
    contents=archive.parent/(NAME+'.app')/'Contents'
    resources=contents/'Resources'
    binary=contents/'MacOS'/NAME
    for path in (resources,binary.parent):path.mkdir(parents=True,exist_ok=True)
    subprocess.run(['/usr/bin/clang',str(here/'mac_launcher.c'),'-o',str(binary),
        '-DRELAY_PYTHON='+json.dumps(sys.executable),'-F'+str(runtime.parents[2]),
        str(runtime/'Python'),'-Wl,-rpath,'+str(runtime.parents[2])],check=True)
    shutil.copyfile(archive,resources/'AI-Relay-Review.pyz')
    chunks=b''
    for name,size in [('icp4',16),('icp5',32),('icp6',64),('ic07',128),('ic08',256),('ic09',512),('ic10',1024)]:
        data=png(size)
        chunks+=struct.pack('>4sI',name.encode(),len(data)+8)+data
    (resources/'Review.icns').write_bytes(struct.pack('>4sI',b'icns',len(chunks)+8)+chunks)
    (contents/'Info.plist').write_bytes(plistlib.dumps(dict(CFBundleExecutable=NAME,
        CFBundleName=NAME,CFBundleDisplayName=NAME,CFBundleIdentifier=APP_ID,CFBundleIconFile='Review.icns',
        CFBundleShortVersionString=version,CFBundleVersion=version,CFBundlePackageType='APPL',NSHighResolutionCapable=True)))
    subprocess.run(['/usr/bin/codesign','--force','--sign','-',str(contents.parent)],check=True)
    subprocess.run([str(binary),'--check'],check=True)

if __name__=='__main__':build(Path(sys.argv[1]).resolve())
