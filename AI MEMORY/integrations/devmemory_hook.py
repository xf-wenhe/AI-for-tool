"""Opt-in local hook: accept a JSON request, emit minimal context or candidate receipt."""
import argparse
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from devmemory.service import call, context_result


def run(action, payload, db_path=None):
    if not isinstance(payload, dict):
        raise ValueError("payload must be an object")
    project = payload.get("project", "")
    if not isinstance(project, str) or not project.strip():
        raise ValueError("explicit project required")
    if project == ".":
        from devmemory.collect import _project
        project = _project(str(Path.cwd()))
    if action == "task-end":
        if payload.get("allow_propose") is not True:
            raise PermissionError("explicit host authorization required to propose")
        proposal = payload.get("proposal")
        if not isinstance(proposal, dict):
            raise ValueError("proposal must be an object")
        # Accept only a short pre-sanitized summary, not a conversation/log payload.
        content = proposal.get("content", "")
        if not isinstance(content, str) or not content.strip() or len(content) > 600:
            raise ValueError("proposal content must be a sanitized summary of at most 600 characters")
        if set(proposal) - {"content", "type", "title", "source"}:
            raise ValueError("unknown proposal fields")
        result = call("propose", {**proposal, "project": project}, db_path=db_path)
        return {"id": result.get("id"), "status": result.get("status"),
                "grade": result.get("grade")}
    if payload.get("allow_memory_context") is not True:
        raise PermissionError("explicit host authorization required to disclose local context")
    budget = payload.get("max_tokens", 1000)
    if type(budget) is not int or not 0 <= budget <= 10000:
        raise ValueError("max_tokens must be an integer between 0 and 10000")
    params = {"project": project, "max_tokens": budget}
    for key in ("platform", "branch", "file"):
        if key in payload:
            val = payload[key]
            if not isinstance(val, str) or not val.strip() or len(val) > 180:
                raise ValueError(f"invalid {key} scope")
            params[key] = val
    if payload.get("query"):
        if not isinstance(payload["query"], str) or len(payload["query"]) > 300:
            raise ValueError("query must be a short search phrase")
        params["query"] = payload["query"]
    # The service is responsible for ranking and context budgeting; never expose
    # item bodies, source conversations, database paths, or unbudgeted metadata.
    if action == "restore":
        result = context_result(call("restore", {**params, "limit": 20}, db_path=db_path), budget)
    else:
        result = call("context", params, db_path=db_path)
    return {"text": result["text"], "estimated_tokens": result["estimated_tokens"],
            "max_tokens": result["max_tokens"]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("task-start", "task-end", "review", "restore"))
    parser.add_argument("--db", default=os.environ.get("DEVMEMORY_DB"))
    args = parser.parse_args(argv)
    for stream in (sys.stdin, sys.stdout):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    try:
        raw = sys.stdin.read(20001)
        if len(raw) > 20000:
            raise ValueError("payload too long")
        result = {"ok": True, "result": run(args.action, json.loads(raw), args.db)}
    except Exception as exc:
        result = {"ok": False, "error": {"type": type(exc).__name__, "message": str(exc)}}
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())