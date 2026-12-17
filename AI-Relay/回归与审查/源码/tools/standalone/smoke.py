"""Offline self-check of the extracted Qt application's real event loop."""
import json
import os
from pathlib import Path
import subprocess
import sys
import traceback
from unittest.mock import patch

folder, desktop = (Path(arg).resolve() for arg in sys.argv[1:])
assert sys.flags.isolated and folder.parent == Path.cwd().resolve()
profile = folder.parent / "隔离账户"
profile.mkdir()
for key in list(os.environ):
    if key.startswith(("GIT_", "OPENAI_", "CLAUDE_", "ANTHROPIC_", "CODEX_")):
        del os.environ[key]
os.environ.update(HOME=str(profile), USERPROFILE=str(profile), LOCALAPPDATA=str(profile / "Local"),
                  APPDATA=str(profile / "Roaming"), XDG_DATA_HOME=str(profile / "data"),
                  XDG_CONFIG_HOME=str(profile / "config"), GIT_CONFIG_NOSYSTEM="1",
                  GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT="0", QT_QPA_PLATFORM="offscreen")
assert Path.home() == profile
src = folder / "app"
sys.path.insert(0, str(src))
if (desktop / "PySide6").is_dir():
    sys.path.append(str(desktop))
# Do not allow a hidden dependency on the original Tk/history feature.
for key in ("relay", "history_local", "handoff", "workbench", "tkinter"):
    sys.modules[key] = None


def offline(event, args):
    if event == "socket.connect":
        raise RuntimeError("Network forbidden in standalone smoke")
    if event == "subprocess.Popen":
        # On Windows CreateProcess receives a command line and often no explicit executable.
        cmd = args[1]
        exe = args[0] or (cmd.split()[0].strip('"') if isinstance(cmd, str) else cmd[0])
        if Path(exe).name.lower() not in ("git", "git.exe"):
            raise RuntimeError("Only local Git is allowed in this smoke")


sys.addaudithook(offline)
repo = folder.parent / "独立仓库 有空格"
repo.mkdir()


def git(*args):
    subprocess.run(["git", "-c", "user.name=Demo", "-c", "user.email=test@example.invalid",
                    "-C", str(repo), *args], check=True, timeout=10, capture_output=True)


git("init", "-q")
(repo / "main.py").write_text("x = 1\n", encoding="utf8")
git("add", ".")
git("commit", "-qm", "Offline fixture")
(repo / "main.py").write_text("x = 2\n", encoding="utf8")
(repo / "未跟踪.py").write_text("y = 3\n", encoding="utf8")

import studio
import sqlite3
from contextlib import closing
import client_review
import jobs
import relay_mask

assert studio.SETTINGS.is_relative_to(profile) and jobs.HOME.is_relative_to(profile)
assert jobs.mask is relay_mask.mask
assert "demo" not in jobs.mask("password=demo https://example.invalid/demo")
assert (src / "desktop_send.py").is_file()
assert b"app\\studio.py" in (folder / "启动回归与审查.cmd").read_bytes()
assert b"app/studio.py" in (folder / "start.command").read_bytes()
assert (folder / "README.md").is_file()
# Simulate the presence of the executable, not detection or account data.
# Only this isolated fixture has a non-deleted local Qoder session.
assert client_review.QDB.is_relative_to(profile)
client_review.QDB.parent.mkdir(parents=True, exist_ok=True)
with closing(sqlite3.connect(client_review.QDB)) as db:
    db.execute("CREATE TABLE chat_sessions(model,updated_at,deleted_at,archived,session_kind,origin_session_id,owner_session_id)")
    db.execute("INSERT INTO chat_sessions VALUES ('fixture',1,NULL,0,'standard',NULL,NULL)")
    db.commit()
studio.SETTINGS.parent.mkdir(parents=True, exist_ok=True)
old = [{"provider": "Qoder · 客户端", "model": "client", "effort": "默认", "enabled": True}]
studio.SETTINGS.write_text(json.dumps(old), encoding="utf8")
sys.argv = [str(src / "studio.py"), str(repo)]
warnings = []
passed = False
show = studio.Window.show


def check(w):
    global passed
    if warnings:
        raise AssertionError(warnings)
    if w.active or not w.state:
        studio.QTimer.singleShot(20, lambda: check(w))
        return
    assert len(w.rows) == 1 and w.rows[0].p.api == "qoder_desktop"
    assert w.isVisible() and not w.grab().isNull()
    assert w.root == repo and set(w.state["files"]) == {"main.py", "未跟踪.py"}
    with patch.object(studio, "QDesktopServices") as desktop:
        w.open_help()
        desktop.openUrl.assert_called_once()
        assert Path(desktop.openUrl.call_args.args[0].toLocalFile()).resolve() == folder / "README.md"
    assert not w.selections[w.scope_key()]
    w.mark_files(True)
    assert w.selections[w.scope_key()] == {"main.py", "未跟踪.py"}
    w.mark_files(False)
    assert not w.selections[w.scope_key()]
    for page in (1, 2, 0):
        w.nav[page].click()
        assert w.page == page
    assert w.save() and json.loads(studio.SETTINGS.read_text(encoding="utf8"))[0]["model"] == "client"
    for name in ("studio", "jobs", "reviews", "regression", "client_review", "providers", "relay_mask"):
        assert Path(sys.modules[name].__file__).resolve().parent == src
    passed = True
    w.close()


def shown(w):
    show(w)
    studio.QTimer.singleShot(100, lambda: check(w))
    studio.QTimer.singleShot(35000, lambda: studio.QApplication.instance().exit(3))


def failed(kind, value, tb):
    traceback.print_exception(kind, value, tb)
    if studio.QApplication.instance():
        studio.QApplication.instance().exit(2)


sys.excepthook = failed
with patch("providers._desktop_installed", side_effect=lambda api: api == "qoder_desktop"), \
     patch.object(studio.Window, "show", shown), \
     patch.object(studio.QMessageBox, "warning", side_effect=lambda w, t, msg: warnings.append(msg)):
    code = studio.main()
assert code == 0 and passed and not warnings, (code, warnings)
print("PASS: unpacked source, isolated Qt entry, 3 tabs, Git, selection, old settings, masking; no account/network.")
