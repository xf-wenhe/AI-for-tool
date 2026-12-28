"""Reproducible one-file Release; explicit allowlist, no user-data collection.

python -B tools/standalone/build_standalone.py --output <new .pyz file>
Without output, run archive and launcher self-checks only. Use --gui-smoke
explicitly on a suitable isolated QA machine to test the real offscreen Qt UI.
"""
import argparse
import ast
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from bootstrap import MODULES, PAYLOAD, MANIFEST, VERSION

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NAME = "AI-Relay-Review.pyz"
EXTERNAL = frozenset("PySide6 win32gui win32api win32event win32process win32clipboard uiautomation comtypes".split())


def content(base, name):
    path = base / name
    if path.resolve() != path or not path.is_file():
        raise ValueError(f"Not a local source file: {path}")
    return path.read_bytes()


def with_manifest(tree):
    tree = dict(tree)
    tree.pop(MANIFEST, None)
    if set(tree) != PAYLOAD:
        raise ValueError("Release must include exactly the allowlisted payload")
    tree[MANIFEST] = "".join(f"{sha256(tree[k]).hexdigest()}  {k}\n"
                            for k in sorted(tree)).encode("ascii")
    return tree


def collect():
    tree = {}
    for module in sorted(MODULES):
        name = f"app/{module}.py"
        data = content(ROOT, module + ".py")
        syntax = ast.parse(data, name)
        compile(syntax, name, "exec")
        for node in ast.walk(syntax):
            if isinstance(node, ast.Import):
                names = (item.name for item in node.names)
            elif isinstance(node, ast.ImportFrom):
                names = (node.module or "",)
            else:
                continue
            for ref in (target.partition(".")[0] for target in names):
                if ref not in MODULES and ref not in sys.stdlib_module_names and ref not in EXTERNAL:
                    raise ValueError(f"Check dependency before packaging {name}: {ref}")
        tree[name] = data
    for asset in ("README.md", "requirements.txt"):
        tree[asset] = content(ROOT if asset == "README.md" else HERE, asset).replace(b"\r\n", b"\n")
    tree["__main__.py"] = content(HERE, "bootstrap.py").replace(b"\r\n", b"\n")
    compile(tree["__main__.py"], "__main__.py", "exec")
    return with_manifest(tree)


def bundle(tree):
    output = BytesIO()
    output.write(b"#!/usr/bin/env python3\n")
    with ZipFile(output, "w") as z:
        for name, data in sorted(tree.items()):
            entry = ZipInfo(name, date_time=(2026, 12, 28, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return output.getvalue()


def check_archive(blob, tree):
    with ZipFile(BytesIO(blob)) as z:
        if z.namelist() != sorted(tree) or z.testzip():
            raise ValueError("Unexpected ZIP structure/CRC")
        if any(z.read(name) != data for name, data in tree.items()):
            raise ValueError("ZIP payload differs from locked source")


def write_new(path, blob):
    with path.open("xb") as f:
        f.write(blob)
    if os.name != "nt":
        path.chmod(0o755)
    if path.read_bytes() != blob:
        raise ValueError("Written archive differs")


def check_launchers(work, tree, blob):
    # No Qt, user discovery, actual CLI, network, or Git project needed.
    fixture = work / "启动测试 示例"
    fixture.mkdir()
    release = fixture / NAME
    write_new(release, blob)
    repo = work / "独立仓库 有空格"
    cmd = [sys.executable, "-B", "-I", "-X", "utf8"]

    def run(path, *args, expected=0):
        result = subprocess.run([*cmd, str(path), *map(str, args)], cwd=work,
                                stdin=subprocess.DEVNULL, capture_output=True,
                                timeout=15, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if result.returncode != expected:
            raise ValueError(f"Launcher exit={result.returncode}, expected={expected}: {result.stderr!r}")
        return result

    status = json.loads(run(release, "--check").stdout)
    assert status == {"release": VERSION, "platform": sys.platform,
                      "python": ".".join(map(str, sys.version_info[:3])),
                      "modules": len(MODULES), "entries": len(tree), "integrity": "ok"}
    assert run(release, "--requirements").stdout == tree["requirements.txt"]
    assert run(release, "--guide").stdout == tree["README.md"]
    assert b"Usage:" in run(release, "--not-valid", expected=2).stderr
    assert b"Usage:" in run(release, "--workbuddy-login-console", "unexpected", expected=2).stderr
    # Force non-UTF8 stdout and verify raw guide bytes, bypassing user locale.
    ascii_env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PYTHON")}
    ascii_env["PYTHONIOENCODING"] = "ascii"
    ascii_result = subprocess.run([sys.executable, "-B", "-s", str(release), "--guide"],
                                  env=ascii_env, cwd=work, stdin=subprocess.DEVNULL,
                                  capture_output=True, timeout=15, check=True,
                                  creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    assert ascii_result.stdout == tree["README.md"]
    print("PASS: exact release --check/--requirements/--guide, ASCII stdout, invalid arguments", flush=True)

    # Same real bootstrap exercised with a synthetic studio main, to validate
    # materialized source/resources, native Unicode argv, working dir and cleanup.
    probe_tree = dict(tree)
    probe_tree["app/studio.py"] = b"""import json,sys,pathlib
def main():
    app=pathlib.Path(__file__).resolve().parent
    print(json.dumps([str(app),str(pathlib.Path.cwd()),*sys.argv,
                      (app/'desktop_send.py').is_file(),(app/'review_cli.py').is_file(),
                      (app.parent/'README.md').is_file(),sys._ai_relay_release],ensure_ascii=True))
    return 0
"""
    probe_tree["app/review_cli.py"] = b"""import json,sys,pathlib
def _workbuddy_login_console():
    module=pathlib.Path(__file__).resolve()
    print(json.dumps([str(module),str(pathlib.Path.cwd()),sys._ai_relay_release,
                      sys.argv,(module.with_name('desktop_send.py')).is_file()],ensure_ascii=True))
    return 0
"""
    probe = fixture / "probe.pyz"
    write_new(probe, bundle(with_manifest(probe_tree)))
    app, cwd, entry, arg, desktop, cli, guide, origin = json.loads(run(probe, repo).stdout)
    if Path(cwd).resolve() != work or Path(entry) != Path(app) / "studio.py" or Path(arg) != repo:
        raise ValueError("Launcher changed cwd, file identity, or argument")
    if not all((desktop, cli, guide)) or Path(app).parent.exists():
        raise ValueError("Child/helper/help paths missing or extraction not removed")
    assert Path(origin) == probe and Path(origin).is_absolute()
    print("PASS: exact bootstrap synthetic physical paths and native Unicode/space argv; cleanup", flush=True)

    # Parent extraction has already been removed. Launch the same stable archive
    # by the origin reported by that parent, with only the exact internal flag.
    module, child_cwd, child_origin, child_argv, helper = json.loads(
        run(Path(origin), "--workbuddy-login-console").stdout)
    child = Path(module)
    if (child.name != "review_cli.py" or child.parent == Path(app)
            or Path(child_origin) != probe or Path(child_cwd) != work
            or child_argv != [str(child), "--workbuddy-login-console"]
            or not helper or child.parent.parent.exists()):
        raise ValueError("Detached console did not independently verify/extract/clean up")
    print("PASS: detached synthetic console starts original PYZ after parent extraction disappears", flush=True)

    for variant, marker in (
        (dict(tree, **{"app/jobs.py": b"changed"}), b"checksum mismatch"),
        (dict(tree, **{"../outside.py": b"bad"}), b"Unexpected or duplicate"),
    ):
        bad = fixture / "tampered.pyz"
        write_new(bad, bundle(variant))
        assert marker in run(bad, "--check", expected=2).stderr
        bad.unlink()
    print("PASS: reject modified contents and path traversal", flush=True)
    dup = fixture / "duplicate.pyz"
    write_new(dup, blob)
    with ZipFile(dup, "a") as z:
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            z.writestr("app/jobs.py", tree["app/jobs.py"])
    assert b"Unexpected or duplicate" in run(dup, "--check", expected=2).stderr
    print("PASS: reject duplicate member", flush=True)
    if os.name != "nt":
        # Verify the release shebang, not a separate script.
        env = os.environ.copy()
        env["PATH"] = str(Path(sys.executable).parent) + os.pathsep + env.get("PATH", "")
        result = subprocess.run([str(release), "--check"], env=env, cwd=work,
                                check=True, capture_output=True, timeout=15)
        assert json.loads(result.stdout)["integrity"] == "ok"
        print("PASS: POSIX executable shebang", flush=True)
    return release


def main():
    if not __debug__:
        raise ValueError("Run QA without Python -O; validation assertions are required")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="New .pyz path (will not overwrite)")
    parser.add_argument("--gui-smoke", action="store_true", help="Optional isolated Qt/Git smoke")
    args = parser.parse_args()
    if args.output and (args.output.suffix.lower() != ".pyz" or args.output.exists()):
        parser.error("Output must be a new .pyz file")
    tree = collect()
    blob = bundle(tree)
    check_archive(blob, tree)
    assert bundle(tree) == blob
    print(f"{NAME} {VERSION}: {len(tree)} entries, {len(blob)} bytes; SHA256={sha256(blob).hexdigest()}", flush=True)
    with TemporaryDirectory(prefix="AI Relay Release QA ") as tmp:
        work = Path(tmp).resolve()
        release = check_launchers(work, tree, blob)
        if args.gui_smoke:
            trusted = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "AI-Relay/desktop"
            subprocess.run([sys.executable, "-B", "-I", "-X", "utf8",
                            str(HERE / "smoke.py"), str(release), str(trusted)],
                           check=True, timeout=75, cwd=work)
    if collect() != tree:
        raise RuntimeError("Source files changed during checks; rerun after convergence")
    if args.output:
        write_new(args.output.resolve(), blob)
        print("Verified:", args.output.resolve())


if __name__ == "__main__":
    main()
