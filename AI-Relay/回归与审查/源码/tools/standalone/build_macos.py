"""Build a local macOS application using the current framework Python and Qt."""
import json
import os
import plistlib
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[1]))
os.environ.setdefault('QT_QPA_PLATFORM','offscreen')
from studio_theme import QApplication
from desktop_icons import APP_ID,NAME,png

def sign_identity():
    override=os.environ.get('RELAY_SIGN_IDENTITY','').strip()
    if override:return override
    try:
        out=subprocess.run(['/usr/bin/security','find-identity','-v','-p','codesigning'],
                           capture_output=True,text=True,check=False).stdout
    except OSError:
        return ''
    for line in out.splitlines():
        if 'Developer ID Application:' in line and '"' in line:
            return line.split('"',2)[1]
    return ''

def sign(app, identity):
    if not identity:
        subprocess.run(['/usr/bin/codesign','--force','--sign','-',str(app)],check=True)
        return
    # Hardened runtime validates library Team IDs; Homebrew Python is signed separately.
    entitlements='''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>com.apple.security.cs.disable-library-validation</key><true/>
</dict></plist>
'''
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'entitlements.plist'
        path.write_text(entitlements,encoding='utf8')
        base=['/usr/bin/codesign','--force','--options','runtime','--entitlements',str(path)]
        if subprocess.run([*base,'--timestamp','--sign',identity,str(app)],check=False).returncode:
            subprocess.run([*base,'--sign',identity,str(app)],check=True)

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
    identity=sign_identity()
    sign(contents.parent,identity)
    subprocess.run([str(binary),'--check'],check=True)

if __name__=='__main__':build(Path(sys.argv[1]).resolve())
