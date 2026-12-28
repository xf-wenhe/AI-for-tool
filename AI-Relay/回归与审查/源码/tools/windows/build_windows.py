"""Build and verify the Windows x64 executable without touching other releases."""
import argparse
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1]
NAME = "AI-Relay.exe"


def verify(exe):
    from PyInstaller.archive.readers import CArchiveReader

    archive = CArchiveReader(str(exe))
    modules = archive.open_embedded_archive("PYZ.pyz")
    required = {"studio", "reviews", "process_guard", "desktop_send", "review_cli"}
    missing = required.difference(modules.toc)
    for suffix in ("win32job.pyd", "UIAutomationClient_VC140_X64.dll", "Qt6Core.dll", "README.md"):
        if not any(Path(name).name == suffix for name in archive.toc):
            missing.add(suffix)
    if missing:
        raise RuntimeError("Missing files: " + ", ".join(sorted(missing)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Build and verify without replacing the release")
    args = parser.parse_args()
    if sys.platform != "win32" or sys.maxsize <= 2**32 or platform.machine().lower() not in ("amd64", "x86_64"):
        parser.error("Use 64-bit Python on Windows x64")
    release = SOURCE.parent / "Release"
    release.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="relay-build-") as tmp:
        work = Path(tmp)
        subprocess.run([
            sys.executable, "-B", "-m", "PyInstaller", "--onefile", "--windowed",
            "--name", "AI-Relay", "--paths", str(SOURCE), "--hidden-import", "desktop_send",
            "--collect-all", "uiautomation", "--add-data", f"{SOURCE / 'README.md'};.",
            "--specpath", tmp, "--workpath", str(work / "work"),
            "--distpath", str(work / "dist"), "--log-level", "WARN", str(HERE / "start.py")
        ], cwd=SOURCE, check=True)
        exe = work / "dist" / NAME
        verify(exe)
        if not args.check:
            # Stage on the destination volume so a locked EXE stays intact.
            with tempfile.TemporaryDirectory(dir=release) as stage:
                staged = Path(stage) / NAME
                shutil.copyfile(exe, staged)
                os.replace(staged, release / NAME)
            print(release / NAME)
        print("Windows x64 package verified")


if __name__ == "__main__":
    main()
