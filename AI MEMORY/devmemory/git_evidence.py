"""Explicit, read-only Git object evidence; does not infer resolution from a commit."""
from __future__ import annotations

import os
from pathlib import Path
import re
import shutil
import subprocess

from .collect import _project
from .privacy import contains_secret

MAX_OUTPUT = 8 * 1024 * 1024
HASH = re.compile(r"[0-9a-fA-F]{7,64}")


def _git(repo, *args):
    executable = shutil.which("git")
    if not executable:
        raise ValueError("local Git executable not available")
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("GIT_")}
    env.update(GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0",
               GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
               GIT_NO_REPLACE_OBJECTS="1", LC_ALL="C")
    try:
        result = subprocess.run([executable, "--no-replace-objects", "-C", str(repo), *args],
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, env=env, timeout=20,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.TimeoutExpired):
        raise ValueError("local Git verification failed") from None
    if result.returncode or len(result.stdout) > MAX_OUTPUT:
        raise ValueError("local Git verification failed")
    return result.stdout


def _file(value):
    # Historical Git object names are POSIX paths. No drive, absolute, traversal,
    # pathspec magic, ADS, line breaks, or ambiguous Unicode/control delimiters.
    if not isinstance(value, str) or not value or len(value) > 512:
        raise ValueError("invalid repository-relative file")
    if "\\" in value or ":" in value or value.startswith("/") or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError("invalid repository-relative file")
    if any(not part or part in (".", "..") or part.casefold() == ".git" for part in value.split("/")):
        raise ValueError("invalid repository-relative file")
    if contains_secret(value):
        raise ValueError("credential-like repository-relative file rejected")
    return value


def _commit(repo, ref):
    if not isinstance(ref, str) or not HASH.fullmatch(ref):
        raise ValueError("explicit Git commit hash required, not a branch or timestamp")
    # Resolve object prefixes only; a same-named branch/tag is not evidence.
    ref = ref.lower()
    candidates = _git(repo, "rev-parse", "--disambiguate=" + ref).decode("ascii").splitlines()
    if len(candidates) != 1:
        raise ValueError("commit hash missing or ambiguous in selected repository")
    sha = candidates[0]
    if not re.fullmatch(r"(?:[0-9a-f]{40}|[0-9a-f]{64})", sha):
        raise ValueError("invalid local object")
    if _git(repo, "cat-file", "-t", sha).strip() != b"commit":
        raise ValueError("selected object is not a commit")
    return sha


def verify_link(path, commit, files, record, *, reference_kind="explicit"):
    """Verify specified files really changed in a selected repository commit.

    Nothing is persisted here; the caller can persist the resulting change facts.
    'mentioned' requires a commit and exact file tokens in the same selected
    record's sanitized technical message; it does not promote the record.
    For merge commits a file is changed relative to at least one parent.
    A change alone never establishes root cause, a fix, or passing tests.
    """
    if not isinstance(record, dict) or not record.get("id") or not record.get("project"):
        raise ValueError("explicit existing memory record required")
    if reference_kind not in ("explicit", "mentioned"):
        raise ValueError("unsupported reference kind")
    if not isinstance(files, (list, tuple)) or not 0 <= len(files) <= 100:
        raise ValueError("files must be an array of up to 100 exact relative paths")
    paths = list(dict.fromkeys(_file(f) for f in files))
    try:
        repo = Path(path).resolve(strict=True)
    except (TypeError, OSError, RuntimeError):
        raise ValueError("selected repository does not exist") from None
    if not repo.is_dir():
        raise ValueError("select the exact repository root")
    if str(record["project"]).casefold() != _project(str(repo)).casefold():
        raise ValueError("selected repository does not match memory project")
    root = Path(os.fsdecode(_git(repo, "rev-parse", "--show-toplevel").rstrip(b"\r\n"))).resolve()
    if root != repo:
        raise ValueError("select the exact repository root, not a parent or subdirectory")
    sha = _commit(repo, commit)
    if reference_kind == "mentioned":
        text = record.get("text", "")
        if not isinstance(text, str) or not re.search(r"(?<![0-9a-fA-F])" + re.escape(commit) + r"(?![0-9a-fA-F])", text, re.I):
            raise ValueError("selected message does not mention the exact commit")
        for name in paths:
            # Do not match a suffix/basename of a different path.
            if not re.search(r"(?<![\w./\\-])" + re.escape(name) + r"(?![\w./\\-])", text):
                raise ValueError("selected message does not mention the exact relative file")
    if paths:
        raw = _git(repo, "--literal-pathspecs", "diff-tree", "--root", "-m", "--no-commit-id", "--name-only",
               "-r", "-z", "--no-renames", "--no-ext-diff", "--no-textconv", sha, "--", *paths)
        changed = set(raw.split(b"\0"))
        if any(name.encode("utf-8") not in changed for name in paths):
            raise ValueError("one or more selected files did not change in that commit")
    stamp = _git(repo, "show", "-s", "--format=%ct", "--no-show-signature", sha, "--").strip()
    if not stamp.isdigit():
        raise ValueError("invalid commit timestamp")
    return {"state":"verified","evidence_kind":"git_change" if paths else "commit_reference_only","causal_claim":False,
            "commit":sha,"commit_timestamp":int(stamp),"files":paths,
            "reference_kind":reference_kind,"merge_semantics":"changed relative to at least one parent"}