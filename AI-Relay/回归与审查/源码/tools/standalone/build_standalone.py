"""Build a reproducible, allowlisted review-only source ZIP, then test the ZIP.

Run from any location: python -B tools/standalone/build_standalone.py
Add --output 独立版 to publish to a NEW directory under the source root.
"""
import argparse
import ast
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NAME = "AI-Relay-Review"
# Flat module allowlist. Neither user home nor runtime data trees are walked.
MODULES = frozenset("""
studio studio_theme relay_mask relay_performance relay_platform
providers api_profiles api_profiles_ui client_models client_review desktop_send review_cli cli_setup
jobs regression review_scope change_browser diff_editor readable_text reviews routing_ui review_policy review_results
""".split())
EXTERNAL = frozenset("""
PySide6 win32gui win32api win32event win32process win32clipboard uiautomation comtypes
""".split())
ASSETS = ("启动回归与审查.cmd", "start.command", "README.md", "requirements.txt")


def content(base, name):
    path = base / name
    if path.resolve() != path or not path.is_file():
        raise ValueError(f"Not a local source file: {path}")
    return path.read_bytes()


def collect():
    tree = {}
    pending = ["studio", "desktop_send"]  # Windows helper starts by filename.
    while pending:
        module = pending.pop()
        name = f"app/{module}.py"
        if name in tree:
            continue
        data = content(ROOT, module + ".py")
        syntax = ast.parse(data, name)
        compile(syntax, name, "exec")
        tree[name] = data
        for node in ast.walk(syntax):
            if isinstance(node, ast.Import):
                names = (item.name for item in node.names)
            elif isinstance(node, ast.ImportFrom):
                names = (node.module or "",)
            else:
                continue
            for target in names:
                ref = target.partition(".")[0]
                if ref in MODULES:
                    pending.append(ref)
                elif ref not in sys.stdlib_module_names and ref not in EXTERNAL:
                    raise ValueError(f"Check dependency before packaging {name}: {target}")
    for name in ASSETS:
        data = content(HERE, name).replace(b"\r\n", b"\n")
        tree[name] = data.replace(b"\n", b"\r\n") if name.endswith(".cmd") else data
    listing = "".join(f"{sha256(tree[k]).hexdigest()}  {k}\n" for k in sorted(tree))
    tree["SHA256SUMS.txt"] = listing.encode()
    return tree


def bundle(tree):
    output = BytesIO()
    with ZipFile(output, "w") as z:
        for name, data in sorted(tree.items()):
            entry = ZipInfo(f"{NAME}/{name}", date_time=(2026, 12, 17, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100755 if name == "start.command" else 0o100644) << 16
            z.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return output.getvalue()


def unpack(blob, tree, output):
    with ZipFile(BytesIO(blob)) as z:
        if z.namelist() != [f"{NAME}/{name}" for name in sorted(tree)] or z.testzip():
            raise ValueError("Unexpected ZIP contents")
        for name, data in tree.items():
            path = output / NAME / name
            path.parent.mkdir(parents=True, exist_ok=True)
            if z.read(f"{NAME}/{name}") != data:
                raise ValueError(f"ZIP payload mismatch: {name}")
            with path.open("xb") as f:
                f.write(data)
            if name == "start.command" and os.name != "nt":
                path.chmod(0o755)
    check_files(output / NAME, tree)


def check_files(folder, tree):
    actual = {p.relative_to(folder).as_posix(): p.read_bytes()
              for p in folder.rglob("*") if p.is_file()}
    if actual != tree:
        raise ValueError(f"Unexpected files or content changes in {folder}")


def check_launchers(work, tree):
    """Exercise the exact scripts against an argv recorder, separately from Qt."""
    fixture = work / "启动测试 示例"
    (fixture / "app").mkdir(parents=True)
    probe = fixture / "app/studio.py"
    probe.write_text(
        "import json, os, sys, pathlib\n"
        "p = pathlib.Path(os.environ['RELAY_TEST_RESULT'])\n"
        "tmp = p.with_suffix('.tmp')\n"
        "tmp.write_text(json.dumps([str(pathlib.Path.cwd()), *sys.argv]), encoding='utf8')\n"
        "tmp.replace(p)\n", encoding="utf8")
    repo = work / "独立仓库 有空格"

    def check(name, cmd):
        result = fixture / f"{name}.json"
        env = dict(os.environ, RELAY_TEST_RESULT=str(result), RELAY_TEST_PY=Path(sys.executable).as_posix())
        if name == "POSIX" and os.name == "nt":
            env["PATH"] = str(Path(cmd[0]).parent) + os.pathsep + env["PATH"]
        subprocess.run([*cmd, str(repo)], env=env, cwd=work, check=True, timeout=15,
                       stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        until = monotonic() + 10
        while not result.exists() and monotonic() < until:
            sleep(.05)
        paths = json.loads(result.read_text(encoding="utf8"))
        if [Path(p).resolve() for p in paths] != [work, probe, repo]:
            raise ValueError(f"Launcher mangled cwd, filename or repository: {paths}")
        print(f"PASS: {name} launcher -> isolated Unicode/space argv recorder")

    if os.name == "nt":
        import venv
        venv.EnvBuilder(with_pip=False).create(fixture / ".venv")
        cmd = fixture / "启动回归与审查.cmd"
        cmd.write_bytes(tree[cmd.name])
        check("Windows", [os.environ["COMSPEC"], "/d", "/c", "call", str(cmd)])
        git = Path(shutil.which("git")).resolve()
        sh = git.parents[1] / "usr/bin/sh.exe"
        if not sh.is_file():
            return
    else:
        sh = Path("/bin/sh")
    launcher = fixture / "start.command"
    launcher.write_bytes(tree[launcher.name])
    python = fixture / ".venv/bin/python"
    python.parent.mkdir(parents=True)
    python.write_bytes(b'#!/bin/sh\nexec "$RELAY_TEST_PY" "$@"\n')
    python.chmod(0o755)
    check("POSIX", [str(sh), launcher.as_posix()])


def main():
    if not __debug__:
        raise ValueError("Run QA without Python -O; validation assertions are required")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, help="New output folder relative to AI-Relay")
    args = p.parse_args()
    if args.output:
        target = (ROOT / args.output).resolve()
        if target == ROOT or not target.is_relative_to(ROOT) or target.exists():
            p.error("--output must be a new folder under AI-Relay")
    tree = collect()
    blob = bundle(tree)
    print(f"{NAME}: {len(tree)} entries, {len(blob)} bytes; SHA256={sha256(blob).hexdigest()}", flush=True)
    trusted = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "AI-Relay/desktop"
    with TemporaryDirectory(prefix="AI Relay 独立验收 ") as tmp:
        work = Path(tmp).resolve()
        unpack(blob, tree, work)
        subprocess.run([sys.executable, "-B", "-I", "-X", "utf8",
                        str(HERE / "smoke.py"), str(work / NAME), str(trusted)],
                       check=True, timeout=75, cwd=work)
        check_files(work / NAME, tree)
        check_launchers(work, tree)
    if collect() != tree:
        raise RuntimeError("Source files changed while testing, rerun after convergence")
    if args.output:
        target.mkdir(parents=True, exist_ok=False)
        unpack(blob, tree, target)
        archive = target / (NAME + ".zip")
        with archive.open("xb") as f:
            f.write(blob)
        if archive.read_bytes() != blob:
            raise ValueError("Published ZIP differs")
        print("Verified:", archive)


if __name__ == "__main__":
    main()
