"""Local UTF-8 transports for DevMemory; no networking, subprocesses or model calls."""
from __future__ import annotations

import json
import sys
from typing import Any, Callable, TextIO

SUPPORTED_PROTOCOLS = ("2025-06-18", "2025-03-26", "2024-11-05")
SERVICE_VERSION = "1.0.0"
MAX_LINE = 2_000_000


def _string(description: str) -> dict:
    return {"type": "string", "description": description, "minLength": 1}


def _integer(description: str, maximum=1000) -> dict:
    return {"type": "integer", "minimum": 1, "maximum": maximum, "description": description}


PROJECT = _string("Project identifier used by the local database.")
QUERY = _string("Search query; avoid credentials and secret values.")
SCOPE = {"project": PROJECT, "platform": _string("Platform filter."), "branch": _string("Git branch filter."), "file": _string("Exact repository-relative file filter."), "commit": _string("Verified immutable Git commit (or unambiguous prefix) filter.")}
ID = {"anyOf": [{"type": "integer", "minimum": 1}, {"type": "string", "pattern": "^[1-9][0-9]*$"}], "description": "Positive local memory identifier."}
LIMIT = _integer("Maximum number of results.", 100)
TOKEN_BUDGET = _integer("Maximum estimated context tokens.", 10000)
TYPES = {"type": "array", "items": {"type": "string", "enum": ["record","bug","failure","rule","requirement","preference","environment","review","map"]}, "minItems": 1, "maxItems": 16, "description": "Union of memory types; failure includes any failed record, but never broadens the failed-attempts tool."}
READ_DISCLOSURE = (
    "Reads local memory only. Before supplying historical summaries to this MCP "
    "client/model, obtain the user's permission to bring the returned summary into "
    "the current client. Do not submit raw conversations or secrets."
)


def _tool(name, method, description, properties, required=(), defaults=None, read=True):
    return {
        "name": name,
        "description": description + (" " + READ_DISCLOSURE if read else ""),
        "inputSchema": {
            "type": "object",
            "properties": properties,
            "required": list(required),
            "additionalProperties": False,
        },
        "annotations": {
            "readOnlyHint": read,
            "destructiveHint": False,
            "openWorldHint": False,
        },
        "_method": method,
        "_defaults": defaults or {},
    }


TOOLS = [
    _tool("memory_search", "search", "Search local memory for candidate and verified evidence; C/D/proposed results are not approved facts. Check status and grade before use.",
          {"query": QUERY, "limit": LIMIT, **SCOPE, "types": TYPES, "max_tokens": {**TOKEN_BUDGET, "minimum": 2}}, ("query",)),
    _tool("memory_get", "get", "Read a particular sanitized memory and evidence metadata for local verification. Status and grade are not authorization; C/D/proposed records are candidates, never approved rules.",
          {"id": ID}, ("id",)),
    _tool("memory_related", "related", "Find memories related to an existing item.",
          {"id": ID, "limit": LIMIT}, ("id",)),
    _tool("memory_project_context", "context", "Get budgeted, ranked project context.",
          {**SCOPE, "query": QUERY, "max_tokens": TOKEN_BUDGET}, ("project",)),
    _tool("memory_find_similar_bug", "search", "Find prior similar bug records.",
          {"query": QUERY, **SCOPE, "limit": LIMIT}, ("query",),
          {"types": ["bug"]}),
    _tool("memory_get_failed_attempts", "failures", "Find recorded unsuccessful attempts.",
          {**SCOPE, "query": QUERY, "limit": LIMIT, "types": TYPES}),
    _tool("memory_get_business_rules", "rules", "Find only current applicable verified A/B business rules. C/D/F, proposals, replaced and revoked records are not approved rules. Use memory_search to review candidates separately.",
          {**SCOPE, "query": QUERY, "limit": LIMIT}),
    _tool("memory_get_preferences", "preferences", "Find recorded user/project preferences.",
          {**SCOPE, "query": QUERY, "limit": LIMIT}),
    _tool("memory_get_recent_tasks", "recent", "Find recent tasks for session recovery.",
          {**SCOPE, "limit": LIMIT}),
    _tool("memory_propose", "propose", "Create a local candidate, not a verified fact. Use a sanitized summary, never raw chat or credentials.",
          {"content": _string("Sanitized candidate summary."),
           "type": _string("Memory type."), "project": PROJECT,
           "title": _string("Short descriptive title."),
           "source": _string("Non-secret provenance reference.")},
          ("content", "type"), read=False),
    _tool("memory_verify", "verify", "Verify a candidate only after explicit user confirmation and supporting local evidence.",
          {"id": ID, "grade": {"type": "string", "enum": ["A", "B", "C", "D", "F"]},
           "evidence": _string("Sanitized supporting evidence."), "evidence_type": _string("Evidence category."),
           "correction": _string("Optional corrected content."), "user_confirmed": {"type": "boolean"},
           "tests_passed": {"type": "boolean"}, "code_changed": {"type": "boolean"}},
          ("id",), read=False),
    _tool("memory_mark_outdated", "outdated", "Mark memory outdated with a rationale; do not erase history.",
          {"id": ID, "reason": _string("Why this information is no longer current.")},
          ("id", "reason"), read=False),
]
TOOLS_BY_NAME = {tool["name"]: tool for tool in TOOLS}
# A file/commit filter is independently useful even when its name never occurs in prose.
TOOLS_BY_NAME["memory_search"]["inputSchema"].update(required=[],anyOf=[{"required":[k]} for k in ("query","file","commit","types")])


def _validate(args: Any, schema: dict) -> None:
    if not isinstance(args, dict):
        raise ValueError("arguments must be an object")
    properties = schema["properties"]
    unknown = args.keys() - properties.keys()
    missing = set(schema["required"]) - args.keys()
    if unknown:
        raise ValueError("unknown arguments: " + ", ".join(sorted(unknown)))
    if "anyOf" in schema and not any(all(name in args for name in v["required"]) for v in schema["anyOf"]):
        raise ValueError("provide a search query, exact file or commit, or memory types")
    if missing:
        raise ValueError("missing arguments: " + ", ".join(sorted(missing)))
    for name, value in args.items():
        spec = properties[name]
        typ = spec.get("type", "identifier")
        if typ == "string":
            valid = isinstance(value, str) and bool(value.strip()) and ("enum" not in spec or value in spec["enum"])
        elif typ == "integer":
            valid = type(value) is int and spec["minimum"] <= value <= spec["maximum"]
        elif typ == "array":
            valid = (isinstance(value, list) and spec["minItems"] <= len(value) <= spec["maxItems"]
                     and all(isinstance(item, str) and item.strip() and ("enum" not in spec.get("items",{}) or item in spec["items"]["enum"]) for item in value))
        elif typ == "boolean":
            valid = type(value) is bool
        elif typ == "identifier":
            valid = (type(value) is int and value > 0) or (isinstance(value, str) and value.isascii() and value.isdigit() and not value.startswith("0"))
        else:
            valid = False
        if not valid:
            raise ValueError(f"invalid argument: {name} (expected {typ})")


def rpc_response(request: Any, call: Callable, db_path=None) -> dict:
    try:
        if not isinstance(request, dict):
            raise ValueError("request must be an object")
        method = request.get("method")
        params = request.get("params", {})
        if not isinstance(method, str) or not method.strip():
            raise ValueError("method must be a nonempty string")
        if not isinstance(params, dict):
            raise ValueError("params must be an object")
        return {"ok": True, "result": call(method, params, db_path=db_path)}
    except Exception as exc:
        return {"ok": False, "error": {"type": type(exc).__name__, "message": str(exc)}}


def budget_search(items, cap):
    """Budget the exact compact UTF-8 JSON payload; bytes conservatively bound tokens.
    Keep whole records, dropping verbose metadata; truncate only content if needed.
    The MCP envelope duplicates this payload in structuredContent when supported;
    the budget covers one logical payload, not transport framing or tool schemas.
    """
    def size(value):
        return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    out = []
    for item in items:
        if not isinstance(item, dict):
            continue
        keys = ("id", "grade", "status", "kind", "project", "source", "ref", "association", "causal_claim", "title", "text")
        row = {key: item[key] for key in keys if key in item}
        if size(out + [row]) > cap:
            row.pop("title", None)
            body = str(row.pop("text", ""))
            if size(out + [row]) > cap:
                break
            low, high = 0, len(body)
            while low < high:
                middle = (low + high + 1) // 2
                row["text"] = body[:middle]
                if size(out + [row]) <= cap:
                    low = middle
                else:
                    high = middle - 1
            if low:
                row["text"] = body[:low]
            else:
                row.pop("text", None)
        out.append(row)
    return out

def _result(request_id, result):
    return {"jsonrpc": "2.0", "id": request_id, "result": result}


def _error(request_id, code, message):
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


class MCPServer:
    def __init__(self, call: Callable, db_path=None):
        self.call = call
        self.db_path = db_path
        self.initialized = False
        self.protocol = SUPPORTED_PROTOCOLS[0]

    def handle(self, req):
        if not isinstance(req, dict) or req.get("jsonrpc") != "2.0" or not isinstance(req.get("method"), str):
            return _error(None, -32600, "Invalid Request")
        has_id = "id" in req
        rid = req.get("id")
        if has_id and (isinstance(rid, bool) or not isinstance(rid, (str, int, float, type(None)))):
            return _error(None, -32600, "Invalid Request")
        method = req["method"]
        params = req.get("params", {})
        if not has_id:
            if method == "notifications/initialized" and isinstance(params, dict):
                self.initialized = True
            return None
        if not isinstance(params, dict):
            return _error(rid, -32602, "Invalid params")
        if method == "initialize":
            requested = params.get("protocolVersion", SUPPORTED_PROTOCOLS[0])
            if not isinstance(requested, str):
                return _error(rid, -32602, "Invalid protocolVersion")
            self.protocol = requested if requested in SUPPORTED_PROTOCOLS else SUPPORTED_PROTOCOLS[0]
            return _result(rid, {
                "protocolVersion": self.protocol,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "devmemory-local", "version": SERVICE_VERSION},
                "instructions": READ_DISCLOSURE,
            })
        if method == "ping":
            return _result(rid, {})
        if method == "tools/list":
            return _result(rid, {"tools": [
                {key: value for key, value in tool.items() if not key.startswith("_")}
                for tool in TOOLS
            ]})
        if method != "tools/call":
            return _error(rid, -32601, "Method not found")
        name = params.get("name")
        if not isinstance(name, str) or name not in TOOLS_BY_NAME:
            return _error(rid, -32602, "Unknown tool")
        tool = TOOLS_BY_NAME[name]
        args = params.get("arguments", {})
        try:
            _validate(args, tool["inputSchema"])
            if args.get("project") == ".":
                from pathlib import Path
                from .collect import _project
                args = {**args, "project": _project(str(Path.cwd()))}
            result = self.call(tool["_method"], {**tool["_defaults"], **args}, db_path=self.db_path)
            if name == "memory_search" and "max_tokens" in args:
                result = budget_search(result, args["max_tokens"])
            payload = {"content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False, separators=(",", ":"))}], "isError": False}
            if self.protocol == "2025-06-18":
                payload["structuredContent"] = {"result": result}
            return _result(rid, payload)
        except Exception as exc:
            return _result(rid, {"content": [{"type": "text", "text": str(exc)}], "isError": True})


def serve(mode: str, call: Callable, db_path=None, stdin: TextIO | None = None,
          stdout: TextIO | None = None) -> int:
    """Process UTF-8 JSON per line until EOF; only protocol output is written."""
    stdin = stdin if stdin is not None else sys.stdin
    stdout = stdout if stdout is not None else sys.stdout
    server = MCPServer(call, db_path) if mode == "mcp" else None
    while True:
        line = stdin.readline(MAX_LINE + 1)
        if not line:
            break
        if len(line) > MAX_LINE:
            while not line.endswith("\n"):
                line = stdin.readline(MAX_LINE + 1)
                if not line:
                    break
            response = (_error(None, -32700, "Request exceeds size limit") if server
                        else {"ok": False, "error": {"type": "ValueError", "message": "Request exceeds size limit"}})
        elif not line.strip():
            continue
        else:
            try:
                obj = json.loads(line)
            except (ValueError, RecursionError):
                response = (_error(None, -32700, "Parse error") if server
                            else {"ok": False, "error": {"type": "ValueError", "message": "Invalid JSON"}})
            else:
                response = server.handle(obj) if server else rpc_response(obj, call, db_path)
        if response is not None:
            try:
                encoded = json.dumps(response, ensure_ascii=False, allow_nan=False)
            except (TypeError, ValueError, RecursionError):
                encoded = json.dumps(_error(None, -32603, "Internal error") if server else
                                     {"ok": False, "error": {"type": "ValueError", "message": "Result is not JSON serializable"}})
            stdout.write(encoded + "\n")
            stdout.flush()
    return 0