"""Local-only change-list benchmark. Run from this directory: python -B benchmark_performance.py."""
import hashlib
import json
import math
import os
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

os.environ['QT_QPA_PLATFORM'] = 'offscreen'
import studio
from PySide6.QtCore import QTimer, Qt
from PySide6.QtGui import QFont, QFontDatabase, QRawFont
from PySide6.QtWidgets import QApplication, QMessageBox


def stats(samples):
    return {k:round(v, 3) for k,v in {
        'median_ms': statistics.median(samples),
        'p95_ms': sorted(samples)[math.ceil(len(samples) * .95)-1],
        'max_ms':max(samples)}.items()} | {'n':len(samples)}


def fixture(root, n):
    def git(*args):
        subprocess.run(['git','-c','core.hooksPath=','-c','user.name=fixture',
                        '-c','user.email=fixture@invalid.invalid','-c','commit.gpgSign=false',*args],
                       cwd=root,check=True,capture_output=True,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    git('init','-q')
    (root/'seed.txt').write_bytes(b'seed\n')
    git('add','seed.txt')
    git('commit','-q','-m','fixture')
    for i in range(n):
        path=root/f'pkg {i % 16:02d}'/f'文件 {i:05d}.py'
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(b'number = 1\n' * 40)


def run(root, count=10000, rounds=21, git_count=1024):
    app=QApplication.instance() or QApplication([])
    # The offscreen plugin on Windows does not discover installed fonts.
    if os.name=='nt' and 'Microsoft YaHei UI' not in QFontDatabase.families():
        fonts = Path(os.environ.get('WINDIR',r'C:\Windows'))/'Fonts'
        for font in ('msyh.ttc','msyhbd.ttc','segoeui.ttf','consola.ttf'):
            if (fonts/font).is_file():
                QFontDatabase.addApplicationFont(str(fonts/font))
    face=QRawFont.fromFont(QFont('Microsoft YaHei UI',13))
    if not face.isValid() or not face.supportsCharacter('审'):
        raise RuntimeError('A font with CJK glyphs is required for a comparable render')
    app.setStyle('Fusion')
    app.setStyleSheet(studio.STYLE)
    errors=[]
    def drain():
        for _ in range(3):
            app.processEvents()
        # Require a real layout and paint, not just queued work.
        if ui.tree.viewport().grab().isNull():
            raise RuntimeError('empty viewport')
        if errors:
            raise AssertionError(errors)
    def finish():
        start=time.perf_counter()
        while ui.active:
            app.processEvents()
            if time.perf_counter()-start > 30:
                raise RuntimeError('refresh timeout')
            time.sleep(.001)
        drain()
    with patch.object(studio.Window,'init_data',lambda self:None), \
         patch.object(QMessageBox,'warning',lambda p,t,m:errors.append(str(m))):
        ui=studio.Window(root)
        ui.setAttribute(Qt.WA_DontShowOnScreen)
        ui.resize(1210,830)
        ui.providers={studio.CODEX:object()}
        ui.show()
        drain()
        report={'studio_sha256':hashlib.sha256(Path(studio.__file__).read_bytes()).hexdigest(),
                'font':face.familyName(),'qt_platform':app.platformName(),'synthetic_rows':count,'git_files':git_count}
        if git_count:
            fixture(root,git_count)
            ui.refresh()
            finish()
            assert ui.state and len(ui.state['files'])==git_count, ui.msg.text()
            assert ui.tree.model().rowCount()==git_count
            values=[]
            for _ in range(11):
                start=time.perf_counter()
                ui.refresh()
                finish()
                values.append((time.perf_counter()-start)*1000)
            report['git_refresh_including_paint']=stats(values)
            report['git_samples_ms']=[round(v,3) for v in values]
        else:
            ui.state={'files':[],'branch':'fixture','head':'a'*40}
        ui.review_dirs=set()
        items=[(f'pkg {i%31:02d}/nested/文件 {i:05d}.py',f'+1   −{i%6}',i//10) for i in range(count)]
        focus=items[count//2][0]
        def measure(name,f):
            fired=[]
            start=time.perf_counter()
            QTimer.singleShot(0,lambda:fired.append(1000*(time.perf_counter()-start)))
            f()
            drain()
            assert fired
            if trial:
                data.setdefault(name,[]).append((time.perf_counter()-start)*1000)
                data.setdefault(name+'_next_event',[]).append(fired[0])
        def uncheck():
            model=ui.tree.model()
            idx=model.index(count//2,0)
            assert idx.data(Qt.UserRole)==focus
            assert model.setData(idx,Qt.Unchecked,Qt.CheckStateRole)
        def scroll():
            bar=ui.tree.verticalScrollBar()
            bar.setValue(bar.maximum()*(trial%2))
        data={}
        for trial in range(rounds+1):
            measure('replace',lambda:ui.fill_tree(list(items)))
            assert ui.tree.model().rowCount()==count
            measure('select_all',lambda:ui.mark_files(True))
            assert len(ui.selections[ui.scope_key()])==count
            ui.plan={'batches':[[]]}
            measure('uncheck_after_preview',uncheck)
            assert not ui.plan and focus not in ui.selections[ui.scope_key()]
            assert len(ui.selections[ui.scope_key()])==count-1
            measure('scroll',scroll)
            measure('clear_selection',lambda:ui.mark_files(False))
            assert not ui.selections[ui.scope_key()]
        report.update({name:stats(x) for name,x in data.items()})
        report['samples_ms']={name:[round(v,3) for v in x] for name,x in data.items()}
        ui.close()
        return report


if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='relay-perf-') as folder:
        result=run(Path(folder))
    print(json.dumps(result,indent=2))
