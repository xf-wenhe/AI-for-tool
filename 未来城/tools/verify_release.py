"""Verify and play a package outside its source folder with no existing browser profile."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
from uuid import uuid4
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent

def extract_checked(archive, dest):
    with ZipFile(archive) as zip_:
        names = zip_.namelist()
        if len(names) != len(set(names)) or len(names) > 64:
            raise ValueError("unexpected or duplicate ZIP entries")
        items = json.loads(zip_.read("release-manifest.json").decode("utf-8"))
        records = {item["name"]: item for item in items["files"]}
        if set(names) != set(records) | {"release-manifest.json"}:
            raise ValueError("archive members do not match the manifest")
        for name in names:
            relative = PurePosixPath(name)
            entry = zip_.getinfo(name)
            if len(relative.parts) > 2 or relative.is_absolute() or "\\" in name or "\x00" in name or \
                    ".." in relative.parts or ":" in name or entry.is_dir() or entry.file_size > 16_000_000:
                raise ValueError("unsafe archive member: " + name)
            raw = zip_.read(name)
            if name in records:
                r = records[name]
                if r["bytes"] != len(raw) or hashlib.sha256(raw).hexdigest().upper() != r["sha256"]:
                    raise ValueError("manifest mismatch: " + name)
            target = dest.joinpath(*relative.parts)
            if not target.resolve().is_relative_to(dest):
                raise ValueError("member escapes destination: " + name)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
        return items["version"]

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("archive", type=Path)
    ap.add_argument("--extended", action="store_true", help="complete first storyline and cross multiple districts")
    ap.add_argument("--channel", choices=("msedge", "chrome"), default="msedge")
    ap.add_argument("--verify-only", action="store_true", help="check bytes and extract; skip browser QA")
    args = ap.parse_args()
    path = args.archive.resolve(strict=True)
    releases = (ROOT / "build" / "releases").resolve()
    if not path.is_relative_to(releases) or path.suffix.lower() != ".zip":
        ap.error("choose a ZIP under this project's build/releases folder")
    bench = ROOT / "build" / "qa-relocations" / ("Neon Drift " + uuid4().hex[:12])
    dest = bench.resolve()
    if not dest.is_relative_to(ROOT / "build"):
        raise ValueError("relocation stays under project build")
    dest.mkdir(parents=True, exist_ok=False)
    version = extract_checked(path, dest)
    print(f"RELOCATED={dest} version={version}", flush=True)
    if args.verify_only:
        return
    test = dest / "package_test_only.py"
    shutil.copyfile(ROOT / "smoke_test.py", test)
    command = [sys.executable, "-B", str(test), "--channel", args.channel]
    if args.extended:
        command.append("--extended")
    subprocess.run(command, cwd=bench.parent, check=True)
    print(f"RELOCATED_BROWSER_OK={version}", flush=True)

if __name__ == "__main__":
    main()
