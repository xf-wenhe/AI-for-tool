#!/usr/bin/env python3
"""DevMemory CLI: UTF-8 local RPC, MCP stdio, and one-shot JSON commands."""
import argparse
import json
import os
import sys

from devmemory.bridge import rpc_response, serve


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=os.environ.get("DEVMEMORY_DB"), help="Local database path (or DEVMEMORY_DB)")
    parser.add_argument("command", help="rpc, mcp, or any supported service method")
    parser.add_argument("--params", default="{}", help="JSON object for one-shot mode")
    parser.add_argument("query", nargs="?", help="Search phrase or item id")
    for key in ("project", "module", "file", "branch", "platform", "source", "session", "grade", "status", "type", "reason", "content", "title"):
        parser.add_argument("--"+key)
    parser.add_argument("--types", nargs="+", choices=("record","bug","failure","rule","requirement","preference","environment","review","map"), help="Filter a union of memory types; failure includes any failed record. Use --type for one type.")
    parser.add_argument("--path", help="Explicit local repository root")
    parser.add_argument("--commit", help="Explicit commit hash")
    parser.add_argument("--files", nargs="+", help="Exact relative changed file(s)")
    parser.add_argument("--reference-kind", choices=("explicit", "mentioned"))
    parser.add_argument("--confirm", action="store_true", default=None, help="Confirm persistence of an explicit Git link")
    for key in ("max-tokens", "limit", "id"):
        parser.add_argument("--"+key, type=int)
    args = parser.parse_args(argv)

    # Windows console/pipes must share the same UTF-8 encoding.
    for stream in (sys.stdin, sys.stdout):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    from devmemory.service import call

    if args.command in ("rpc", "mcp"):
        return serve(args.command, call, args.db)
    try:
        params = json.loads(args.params)
    except ValueError:
        result = {"ok": False, "error": {"type": "ValueError", "message": "Invalid --params JSON"}}
    else:
        if isinstance(params, dict):
            for key in ("project", "file", "branch", "platform", "source", "session", "grade", "status", "type", "types", "reason", "content", "title", "max_tokens", "limit", "id", "path", "commit", "files", "reference_kind"):
                value = getattr(args, key)
                if value is not None:
                    params[key] = value
            if args.confirm is True:
                params["confirmed"] = True
            if params.get("project") == ".":
                from devmemory.collect import _project
                params["project"] = _project(os.getcwd())
            if args.module is not None:
                params.setdefault("query", args.module)
            if args.query is not None:
                key = "id" if args.command in ("get", "related", "verify", "archive", "remove", "outdated") else "query"
                params[key] = args.query
        result = rpc_response({"method": args.command, "params": params}, call, args.db)
    print(json.dumps(result, ensure_ascii=False, allow_nan=False), flush=True)
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())