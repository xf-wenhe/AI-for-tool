"""Create a checked private snapshot of the Stillwater project's editable source.
Never include user profiles, generated builds, importer caches, crash logs, or executable toolchains.
"""
from argparse import ArgumentParser
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import stat
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile

BASE = ("DESIGN.md", "README.md", "RELEASE_CHECKLIST.md", "STORE_DRAFT.zh-CN.md", "STEAM_HANDOFF.zh-CN.md",
        "Main.tscn", "project.godot", "export_presets.cfg")
GROUPS = {
    "assets": {".gd", ".gdshader", ".gdshaderinc", ".uid", ".wav", ".import", ".otf", ".ttf", ".svg", ".png", ".md", ".txt", ".tres", ".tscn", ".json"},
    "licenses": {".txt", ".md"},
    "scripts": {".gd", ".uid", ".tres"},
    "tests": {".gd", ".uid", ".py", ".ps1", ".md"},
    "tools": {".ps1", ".py"},
    "marketing/source": {".ps1", ".cs", ".svg", ".txt", ".md", ".py"},
    "marketing/steam": {".png", ".jpg", ".jpeg"},
}
REPARSE = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
RULE_MARKERS = ("tests/.gdignore", "marketing/.gdignore", "marketing/README.md",
                "marketing/SCREENSHOT_CHECKLIST.md", "marketing/TRAILER_PLAN.md")
MAX_BYTES = 250_000_000


def checked(root, path):
    item = path.lstat()
    if not path.resolve().is_relative_to(root) or stat.S_ISLNK(item.st_mode) or getattr(item, "st_file_attributes", 0) & REPARSE:
        raise ValueError("unexpected input link or external path: " + str(path))
    return item


def expand(root, folder, allowed, strict=False):
    checked(root, folder)
    for item in sorted(folder.iterdir(), key=lambda x: x.name.casefold()):
        if item.name.startswith("."):
            continue
        mode = checked(root, item).st_mode
        if stat.S_ISDIR(mode):
            yield from expand(root, item, allowed, strict)
        elif stat.S_ISREG(mode) and item.suffix.lower() in allowed:
            yield item
        elif strict:
            raise ValueError("update the runtime source inventory for " + item.relative_to(root).as_posix())


def check_runtime_references(root, files):
    rels = {p.relative_to(root).as_posix() for p in files}
    # Direct, quoted Godot paths: dynamic assembly is covered by a clean restore
    # and runtime smoke test. Imported cache paths are intentionally not required.
    pattern = re.compile(r'["\x27]res://([^"\x27\\\r\n]+\.[A-Za-z0-9_]+)["\x27]')
    for rel in sorted(rels):
        if rel not in ("project.godot", "Main.tscn") and not (
            rel.startswith(("assets/", "scripts/")) and
            Path(rel).suffix in (".gd", ".gdshader", ".gdshaderinc", ".tscn", ".tres")
        ):
            continue
        for match in pattern.findall((root / rel).read_text(encoding="utf-8-sig")):
            if match not in rels:
                raise ValueError("runtime resource absent from source archive: " + match + " (referenced by " + rel + ")")


def make(root, version):
    root = root.resolve(strict=True)
    files = {root / rel for rel in BASE + RULE_MARKERS if (root / rel).exists()}
    if not set(BASE).issubset({p.name for p in files}):
        raise ValueError("not the Stillwater source tree")
    for group, allowed in GROUPS.items():
        d = root / group
        if d.exists():
            files.update(expand(root, d, allowed, strict=group in ("assets", "scripts")))
    check_runtime_references(root, files)
    out = root / "build"
    checked(root, out)
    target = out / ("stillwater-source-" + version + ".zip")
    if target.exists():
        raise FileExistsError(target)
    staging = out / ("source-snapshot-tmp-" + uuid4().hex + ".zip")
    manifest = {"title": "Stillwater Signal", "version": version, "private_source_snapshot": True, "files": []}
    total = 0
    try:
        with ZipFile(staging, "x", ZIP_DEFLATED, compresslevel=5) as z:
            for p in sorted(files, key=lambda f: f.relative_to(root).as_posix()):
                meta = checked(root, p)
                if not stat.S_ISREG(meta.st_mode) or meta.st_size > MAX_BYTES:
                    raise ValueError("invalid source path " + str(p))
                body = p.read_bytes()
                total += len(body)
                new = checked(root, p)
                if len(body) != meta.st_size or new.st_size != meta.st_size or new.st_mtime_ns != meta.st_mtime_ns or total > MAX_BYTES:
                    raise ValueError("source changed during snapshot or exceeded bound: " + str(p))
                rel = p.relative_to(root).as_posix()
                digest = hashlib.sha256(body).hexdigest().upper()
                z.writestr(rel, body)
                manifest["files"].append({"path": rel, "bytes": len(body), "sha256": digest})
            z.writestr("source-manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False).encode("utf-8"))
        with ZipFile(staging) as z:
            if z.testzip() is not None or len(z.namelist()) != len(files) + 1 or len(set(z.namelist())) != len(files) + 1:
                raise ValueError("wrong or damaged archive member list")
            for item in manifest["files"]:
                body = z.read(item["path"])
                source = root / item["path"]
                checked(root, source)
                if len(body) != item["bytes"] or hashlib.sha256(body).hexdigest().upper() != item["sha256"]:
                    raise ValueError("ZIP verification failed: " + item["path"])
                if hashlib.sha256(source.read_bytes()).hexdigest().upper() != item["sha256"]:
                    raise ValueError("source changed before snapshot sealed: " + item["path"])
        # Windows rename fails instead of overwriting an existing tagged snapshot.
        staging.rename(target)
    finally:
        if staging.is_file():
            staging.unlink()
    print(f"SOURCE_SNAPSHOT={target}", flush=True)
    print(f"FILE_COUNT={len(files)} ZIP_BYTES={target.stat().st_size} SHA256={hashlib.sha256(target.read_bytes()).hexdigest().upper()}", flush=True)


if __name__ == "__main__":
    ap = ArgumentParser(description=__doc__)
    ap.add_argument("--version", default=datetime.now(timezone.utc).strftime("wip-%Y%m%dT%H%M%SZ"))
    a = ap.parse_args()
    if not 3 <= len(a.version) <= 44 or not a.version[0].isalnum() or not all(c.isascii() and (c.isalnum() or c in ".-") for c in a.version):
        ap.error("version uses letters, digits, dot and hyphen")
    make(Path(__file__).resolve().parent.parent, a.version)
