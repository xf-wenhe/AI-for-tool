"""Qt/offscreen smoke through the exact released zip application's entrypoint.

Explicit QA only. Uses a private home, synthetic local Git, and an import hook
to install tiny UI probes before the true studio.main runs. No AI/CLI dispatch.
"""
from contextlib import ExitStack, closing
import importlib.abc
import importlib.machinery
import json
import os
from pathlib import Path
import runpy
import shutil
import sqlite3
import subprocess
import sys
import traceback
from unittest.mock import patch

release, desktop = (Path(arg).resolve() for arg in sys.argv[1:])
work = Path.cwd().resolve()
assert sys.flags.isolated and release.is_relative_to(work)
profile = work / "隔离账户"
profile.mkdir()
tmp = profile / "temp"
tmp.mkdir()
git_exe = shutil.which("git")
assert git_exe, "Git is required for the isolated Qt smoke"
for key in list(os.environ):
    if key.startswith(("GIT_", "OPENAI_", "CLAUDE_", "ANTHROPIC_", "CODEX_", "QODER_",
                       "WORKBUDDY_", "CODEBUDDY_", "GEMINI_", "GOOGLE_", "DEEPSEEK_")):
        del os.environ[key]
os.environ.update(HOME=str(profile), USERPROFILE=str(profile), LOCALAPPDATA=str(profile / "Local"),
                  APPDATA=str(profile / "Roaming"), XDG_DATA_HOME=str(profile / "data"),
                  XDG_CONFIG_HOME=str(profile / "config"), GIT_CONFIG_NOSYSTEM="1",
                  GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT="0", QT_QPA_PLATFORM="offscreen",
                  TEMP=str(tmp), TMP=str(tmp), TMPDIR=str(tmp))
assert Path.home() == profile
if (desktop / "PySide6").is_dir():
    sys.path.append(str(desktop))
for key in ("relay", "history_local", "handoff", "workbench", "tkinter"):
    sys.modules[key] = None


def offline(event, args):
    if event == "socket.connect":
        raise RuntimeError("Network forbidden in standalone smoke")
    if event == "subprocess.Popen":
        cmd = args[1]
        exe = args[0] or (cmd.split()[0].strip('"') if isinstance(cmd, str) else cmd[0])
        if Path(exe).name.lower() not in ("git", "git.exe"):
            raise RuntimeError("Only local Git is allowed in this smoke")


sys.addaudithook(offline)
repo = work / "独立仓库 有空格"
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
warnings = []
passed = False
src = None
studio = None
patches = ExitStack()


def configure_studio(module):
    global studio, src
    studio = module
    src = Path(studio.__file__).resolve().parent
    assert src.name == "app" and src.parent.is_relative_to(tmp)
    assert Path(sys._ai_relay_release) == release
    assert (src / "desktop_send.py").is_file() and (src / "review_cli.py").is_file()
    assert (src.parent / "README.md").is_file()
    import client_review
    import jobs
    import relay_mask
    assert studio.SETTINGS.is_relative_to(profile) and jobs.HOME.is_relative_to(profile)
    assert jobs.mask is relay_mask.mask
    assert "demo" not in jobs.mask("password=demo https://example.invalid/demo")
    assert client_review.QDB.is_relative_to(profile)
    # Simulate an installed client and a local database in the isolated account.
    client_review.QDB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(client_review.QDB)) as db:
        db.execute("CREATE TABLE chat_sessions(model,updated_at,deleted_at,archived,session_kind,origin_session_id,owner_session_id)")
        db.execute("INSERT INTO chat_sessions VALUES ('fixture',1,NULL,0,'standard',NULL,NULL)")
        db.commit()
    studio.SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    old = [{"provider": "Qoder · 客户端", "model": "client", "effort": "默认", "enabled": True}]
    studio.SETTINGS.write_text(json.dumps(old), encoding="utf8")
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
        assert sys.argv == [str(src / "studio.py"), str(repo)]
        # Exercise the real modal help dialog, not a mock of its text/content.
        # The test timer runs inside the nested Qt event loop then clicks Close.
        from PySide6.QtWidgets import QPushButton
        expected_guide = (src.parent / "README.md").read_text(encoding="utf-8-sig")
        before_help = (studio.SETTINGS.read_bytes(), client_review.QDB.read_bytes())
        help_receipt = []
        def inspect_help():
            dialog = studio.QApplication.activeModalWidget()
            try:
                assert isinstance(dialog, studio.QDialog)
                assert dialog.windowTitle() == "AI Relay · 使用说明"
                panes = dialog.findChildren(studio.ReadingPane)
                assert len(panes) == 1 and panes[0].source == expected_guide
                assert panes[0].editor.isReadOnly()
                closers = [b for b in dialog.findChildren(QPushButton) if b.text() == "关闭"]
                assert len(closers) == 1 and closers[0].isEnabled()
                closers[0].click()
                assert dialog.result() == studio.QDialog.Accepted
                help_receipt.append(True)
            except Exception as e:
                help_receipt.append(repr(e))
                if isinstance(dialog, studio.QDialog):
                    dialog.reject()
        help_timer = studio.QTimer(w)
        help_timer.setSingleShot(True)
        help_timer.timeout.connect(inspect_help)
        with patch.object(studio, "QDesktopServices") as desktop_mock:
            help_timer.start(50)
            w.open_help()
            help_timer.stop()
            desktop_mock.openUrl.assert_not_called()
        assert help_receipt == [True], help_receipt
        assert before_help == (studio.SETTINGS.read_bytes(), client_review.QDB.read_bytes())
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

    patches.enter_context(patch("providers._desktop_installed", side_effect=lambda api: api == "qoder_desktop"))
    patches.enter_context(patch.object(studio.Window, "show", shown))
    patches.enter_context(patch.object(studio.QMessageBox, "warning", side_effect=lambda w, t, msg: warnings.append(msg)))


class StudioLoader(importlib.abc.Loader):
    def __init__(self, real):
        self.real = real

    def create_module(self, spec):
        return self.real.create_module(spec)

    def exec_module(self, module):
        self.real.exec_module(module)
        configure_studio(module)


class StudioFinder(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname != "studio":
            return None
        spec = importlib.machinery.PathFinder.find_spec(fullname, path)
        if spec is None or spec.loader is None:
            raise ImportError("Exact Release studio not found")
        spec.loader = StudioLoader(spec.loader)
        return spec


def failed(kind, value, tb):
    traceback.print_exception(kind, value, tb)
    if studio is not None and studio.QApplication.instance():
        studio.QApplication.instance().exit(2)


sys.excepthook = failed
sys.meta_path.insert(0, StudioFinder())
sys.argv = [str(release), str(repo)]
code = None
with patches:
    try:
        runpy.run_path(str(release), run_name="__main__")
    except SystemExit as e:
        code = e.code
assert code == 0 and passed and not warnings, (code, warnings)
assert src is not None and src.parent.is_dir()
print("PASS: exact PYZ release entry, isolated Qt offscreen, 3 tabs, Git, selection, actual readonly help dialog/close, old settings, masking; no account/network.")
