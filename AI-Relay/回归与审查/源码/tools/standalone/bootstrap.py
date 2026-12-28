"""Portable, one-file launcher. Python and Qt remain externally supplied.

Manifest is an integrity check for accidental corruption, not code signing.
Keep the physical source directory alive through interpreter shutdown for the
existing desktop helper. A detached login console starts the verified original
archive and gets its own extraction.
"""
import atexit
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import zipfile

MODULES = frozenset("""
studio desktop_icons studio_theme relay_mask relay_performance relay_platform
claude_bridge codex_runtime connection providers api_profiles api_profiles_ui client_models client_review desktop_send review_cli cli_setup
jobs process_guard regression review_scope change_browser diff_editor readable_text reviews routing_ui review_policy review_results
""".split())
PAYLOAD = frozenset(f"app/{name}.py" for name in MODULES) | {
    "__main__.py", "README.md", "requirements.txt"
}
MANIFEST = "SHA256SUMS.txt"
VERSION = "R6.7"


def verified_payload(archive):
    """Read only exact, small, non-duplicate entries in the release allowlist."""
    with zipfile.ZipFile(archive) as z:
        entries = z.infolist()
        if len(entries) != len(PAYLOAD) + 1 or {x.filename for x in entries} != PAYLOAD | {MANIFEST}:
            raise ValueError("Unexpected or duplicate release entries")
        if any(x.is_dir() or x.file_size > 2 * 1024 * 1024 for x in entries):
            raise ValueError("Invalid release entry size")
        if sum(x.file_size for x in entries) > 4 * 1024 * 1024:
            raise ValueError("Release payload exceeds size limit")
        data = {x.filename: z.read(x) for x in entries}
    expected = "".join(f"{hashlib.sha256(data[n]).hexdigest()}  {n}\n" for n in sorted(PAYLOAD))
    if data[MANIFEST] != expected.encode("ascii"):
        raise ValueError("Release checksum mismatch; obtain the intact Release file")
    return data


def write_utf8(data):
    if sys.stdout is None:
        raise RuntimeError("Run information commands in a console or terminal")
    # No locale-dependent conversion (e.g. Windows cp1252 redirected output).
    if hasattr(sys.stdout, "buffer"):
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()
    else:
        sys.stdout.write(data.decode("utf-8"))
        sys.stdout.flush()


def launch(archive, args):
    archive = archive.resolve(strict=True)
    data = verified_payload(archive)
    # Information-only operations do not load Qt or examine user data.
    if args == ["--check"]:
        write_utf8((json.dumps({"release": VERSION, "platform": sys.platform,
                                "python": ".".join(map(str, sys.version_info[:3])),
                                "modules": len(MODULES), "entries": len(data),
                                "integrity": "ok"}, ensure_ascii=True) + "\n").encode("utf-8"))
        return 0
    if args == ["--guide"]:
        write_utf8(data["README.md"])
        return 0
    if args == ["--requirements"]:
        write_utf8(data["requirements.txt"])
        return 0
    console = args == ["--workbuddy-login-console"]
    if args != ["--install-desktop"] and not console and (len(args) > 1 or (args and args[0].startswith("--"))):
        raise ValueError("Usage: AI-Relay-Review.pyz [git-repository-path] | --check | --guide | --requirements")
    # Resolve nothing from the archive names other than this immutable allowlist.
    # A private, random directory prevents shared writable extraction races.
    session = tempfile.TemporaryDirectory(prefix="ai-relay-release-")
    atexit.register(session.cleanup)
    root = Path(session.name).resolve()
    (root / "app").mkdir()
    for key in sorted(PAYLOAD - {"__main__.py"}):
        with (root / key).open("xb") as f:
            f.write(data[key])
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(root / "app"))
    readme = root / "README.md"
    if not readme.is_file():
        raise RuntimeError("Embedded guide missing")
    # Process-local origin survives the parent extraction ending; never sourced
    # from environment or repository data. The detached child re-verifies it.
    sys._ai_relay_release = str(archive)
    if args == ["--install-desktop"]:
        from desktop_icons import install
        write_utf8((str(install(archive))+"\n").encode("utf-8"))
        return 0
    if console:
        sys.argv = [str(root / "app" / "review_cli.py"), *args]
        from review_cli import _workbuddy_login_console
        return _workbuddy_login_console()
    sys.argv = [str(root / "app" / "studio.py"), *args]
    # Import from the physically validated package, preserving child launch by file.
    import studio
    return studio.main()


def report(message):
    # pythonw / .pyz file association may have no console; report failures visibly.
    if sys.stderr is not None:
        if hasattr(sys.stderr, "buffer"):
            sys.stderr.buffer.write((message + "\n").encode("utf-8", errors="replace"))
            sys.stderr.buffer.flush()
        else:
            print(message, file=sys.stderr)
    elif sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, message, "AI Relay", 0x10)
        except Exception:
            pass


def main():
    if sys.version_info < (3, 11):
        report("AI Relay requires Python 3.11 or newer.")
        return 2
    try:
        return launch(Path(sys.argv[0]).resolve(), sys.argv[1:])
    except (OSError, ValueError, RuntimeError, ImportError, zipfile.BadZipFile) as exc:
        report(f"AI Relay: {exc}\nRun with --guide to view setup; install requirements in a private venv.")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
