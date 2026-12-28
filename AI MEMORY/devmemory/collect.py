"""Allowlisted, read-only local conversation adapters. No raw payload persistence."""
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import os
import ntpath
import posixpath
import time
import re
import sqlite3
from .privacy import SECRET, contains_secret, normalize_detection, is_sensitive_metadata, sensitive_metadata_match, deidentify, _secret_normalized, _metadata_normalized
from .source_identity import record_identity, stable_ref

# High precision over recall: retain only short, explicitly technical prose.
TECH = re.compile(r"(?i)\b(?:bug|fix|test|regression|build|compile|compiler|review|refactor|design|implementation|runtime|api|sdk|framework|performance|compatibility|migration|database|sqlite|cache|thread|async|memory|render|ui|ux|git|branch|rollback|release|assertion|validation|benchmark|development|diagnos|security)\w*\b|开发|代码|修复|测试|回归|编译|构建|版本|架构|性能|兼容|调试|排查|审查|重构|验收|实现|方案|缓存|渲染|线程|回退|部署|异常|接口|日志|数据库|状态")
_CONTEXT_DROP = re.compile(r"(?i)(?:\b(?:tool result|agent instructions|chain of thought|private reasoning)\b|账号|帐号|用户编号|账户编号|身份证|银行卡|账单|邮箱|手机号码|手机号|电话号码|内部地址|思维链|</?(?:system|developer|assistant_instructions|tool|analysis|thinking|environment|runtime)\b|\[(?:system|developer)\]|(?:^|\n)\s*(?:system|developer)\s*[:：])")
def _context_sensitive(value):
    # Redacted email placeholders carry no address and are stable across sync.
    return _CONTEXT_DROP.search(normalize_detection(value).replace("[邮箱]",""))

class _DropMatcher:
    # Preserve existing service DROP.search(...) API; credential checks are
    # shared with every persistence boundary while broad prose exclusions
    # remain collect-specific.
    @staticmethod
    def search(value):
        normal=normalize_detection(value)
        return (_CONTEXT_DROP.search(normal.replace("[邮箱]","")) or
                _secret_normalized(normal) or _metadata_normalized(normal))
DROP = _DropMatcher()

PRIVATE = [
    (r"(?i)\b(?:https?|ftp|ssh|file|git)://\S+", "[地址]"),
    (r"(?i)\bwww\.\S+", "[地址]"),
    (r"(?i)\b[A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", "[邮箱]"),
    (r"(?i)(?:[A-Z]:[\\/]|\\\\|/(?:home|Users|tmp|var|etc|mnt|opt|private)/|~/)\S+", "[路径]"),
    (r"(?i)\b(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{12,})\b", "[标识]"),
    (r"(?i)\b(?:sk|pk|ghp|gho|xox[baprs]|rk)[_-][A-Za-z0-9_-]{8,}\b", "[凭证]"),
    (r"(?i)\b[A-Za-z0-9_-]{25,}(?:\.[A-Za-z0-9_-]{10,})*\b", "[标识]"),
    (r"(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?!\d)", "[地址]"),
    (r"(?i)\b(?:[a-f0-9]{2}[:-]){5}[a-f0-9]{2}\b", "[标识]"),
    (r"(?i)\b(?:[0-9a-f]{1,4}:){2,}[0-9a-f:]{0,39}\b", "[地址]"),
    (r"(?i)\b(?:[a-z0-9-]+\.)+(?:local|lan|internal|corp|intranet|com|net|org|io|cn|jp|dev|test)(?:\:\d+)?\b", "[地址]"),
    (r"(?i)(?<![\w:])(?:[\w.-]+[\\/]){1,}[\w.-]+(?:\.[\w-]+)?", "[路径]"),
    (r"(?i)\b[\w-]+\.(?:cpp|hpp|cxx|hxx|c|h|py|js|ts|tsx|jsx|dart|json|xml|yaml|yml|ini|toml|md|log|sql|sqlite|exe|dll|pem|key|env)\b", "[文件]"),
    (r"(?i)\b(?:oraytest|user|account|device|machine|host)[_-]?\d{3,}\b", "[标识]"),
    (r"(?i)\b(?=[A-Za-z0-9_-]{18,}\b)(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]+\b", "[标识]"),
    (r"(?i)\b(?:DESKTOP|LAPTOP|HOST|DEVICE|PC)-[A-Z0-9-]+\b", "[设备]"),
    (r"(?<!\d)(?:\+?\d[\s().-]*){7,15}(?!\d)", "[数字标识]"),
]
# Preserve sequential redaction ordering. Compile each expression once; this
# does NOT merge substitutions (which would change overlapping matches).
# These are necessary literal separators, not approximations of the regex
# content. Retain the original regex whenever it might match, including
# Unicode words/digits. Re-check current text after each ordered redaction.
_PRIVATE_REQUIRED=(":",".","@","/",None,None,None,".",":-",":",".","/",".",None,None,"-",None)
assert len(_PRIVATE_REQUIRED)==len(PRIVATE)
_PRIVATE_REQUIRED=tuple("/\\" if i in (3,11) else c for i,c in enumerate(_PRIVATE_REQUIRED))
_PRIVATE_COMPILED=tuple((re.compile(pattern),replacement,required)
                        for (pattern,replacement),required in zip(PRIVATE,_PRIVATE_REQUIRED))
COMMAND = re.compile(r"(?i)^\s*(?:[$>]\s*|(?:git|npm|npx|pip|python|node|cargo|curl|wget|ssh|sudo|docker|kubectl|powershell|pwsh|cmd|rm|del|cd|flutter|dart|cmake|make|ls|Get-ChildItem|Set-Content)\s+[-/\w]|(?:PS\s+[^>]*>))|^\s*(?:import\s+\w|from\s+\w+\s+import|#include|def\s+\w|class\s+\w|function\s+\w|return\s+|const\s+\w|let\s+\w|var\s+\w|(?:public|private|static)\s+\w)|[{};]|=>|</?\w+[^>]*>|(?:\w+\s*=\s*[\x22\x27]|\bSELECT\s+.+\bFROM\b)")
SENSITIVE_CONTEXT = re.compile(r"(?i)(?:^|\s)(?:log output|file contents|terminal output|stack trace|transcript|environment context|tool output|raw response)\s*[:：]|(?:以下|如下)(?:日志|代码|文件内容|终端输出|命令)|文件内容[：:]|日志内容[：:]")

def sanitize(text):
    """Return at most 3 short, technical prose segments; empty means reject."""
    if not isinstance(text, str) or not text or len(text)>20000:
        return ""
    # No projection is possible until a technical prose piece survives the
    # unchanged preliminary filters. For exact built-in strings, defer the
    # expensive whole-original privacy check until the first such piece.
    # Every retained piece, including a mention-only line, still must pass
    # the complete original detector, even if a secret is on a removed line.
    # Exotic str subclasses keep the original validation order.
    original=text
    def whole_ok():
        normal=normalize_detection(original)
        return not (_secret_normalized(normal) or _metadata_normalized(normal)
            or _CONTEXT_DROP.search(normal.replace("[邮箱]","")) or SENSITIVE_CONTEXT.search(original))
    checked=type(text) is not str
    if checked and not whole_ok():return ""
    text=re.sub(r"(?s)\x60\x60\x60.*?(?:\x60\x60\x60|$)", " ", text)
    text=re.sub(r"(?s)~~~.*?(?:~~~|$)", " ", text)
    text=re.sub(r"\x60[^\x60\n]*\x60", "[代码]",text)
    parts=[]
    for line in text.splitlines():
        line=line.strip(" \t#*-•")
        # File/command/code lines are never retained.
        if not line or len(line)>500 or COMMAND.search(line) or line.count("|")>=2 or re.search(r"^\[?\d{4}[-/]\d\d[-/]\d\d(?:T|\s+\d)",line):
            continue
        for piece in re.split(r"(?<=[。！？!?])\s*|(?<=\.)\s+",line):
            if not TECH.search(piece) or len(piece)>320 or len(piece)<8:
                continue
            if not checked:
                if not whole_ok():return ""
                checked=True
            piece=deidentify(piece)
            for pattern,replacement,required in _PRIVATE_COMPILED:
                if required is None or any(c in piece for c in required):
                    piece=pattern.sub(replacement,piece)
            piece=re.sub(r"[\x00-\x1f\x7f]"," ",piece)
            piece=" ".join(piece.split()).strip()
            if len(piece)>=8 and TECH.search(piece) and not DROP.search(piece):
                parts.append(piece)
                if len(parts)==3:
                    return " ".join(parts)[:600]
    return " ".join(parts)[:600]

def _hash(value):
    return hashlib.sha256(str(value).encode("utf-8","replace")).hexdigest()[:24]

def _ts(value):
    try:
        if isinstance(value, (int,float)) or (isinstance(value,str) and re.fullmatch(r"\d+(?:\.\d+)?",value)):
            n=float(value)
            return int(n/1000 if n>100000000000 else n)
        dt=datetime.fromisoformat(value.replace("Z","+00:00"))
        return int((dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp())
    except (AttributeError, TypeError, ValueError, OverflowError):
        return 0

def _canonical_path(raw):
    if not isinstance(raw,str) or not raw.strip():
        return None
    raw=raw.strip()
    if re.match(r"^[A-Za-z]:[\\/]",raw) or raw.startswith(("\\\\","//")):
        return ntpath.normcase(ntpath.normpath(raw)).replace("\\","/")
    if raw.startswith("/"):
        return posixpath.normpath(raw)
    return None

def _project(raw):
    if not isinstance(raw,str) or not raw.strip():
        return "unknown"
    raw=raw.strip()
    if re.fullmatch(r"[\w .-]{1,64}@[a-f0-9]{12}",raw):
        return raw
    canonical=_canonical_path(raw)
    if canonical is None:
        return raw if re.fullmatch(r"[\w .-]{1,64}",raw) and not DROP.search(raw) else "unknown"
    name=canonical.rstrip("/").rsplit("/",1)[-1]
    if not re.fullmatch(r"[\w .-]{1,64}",name) or DROP.search(name) or re.search(r"\d{7,}|[a-f0-9]{12,}",name,re.I):
        name="project"
    if name.lower() in ("desktop","documents","downloads","users","home","tmp","root","unknown") or not name:
        name="project"
    return name+"@"+hashlib.sha256(canonical.encode("utf8")).hexdigest()[:12]

def _meta(cwd, event=None, snapshot_branch=None, snapshot_git=None):
    event=event if isinstance(event,dict) else {}
    result={}
    branch=event.get("gitBranch") or event.get("git_branch")
    if isinstance(branch,str) and re.fullmatch(r"[\w./-]{1,128}",branch) and not DROP.search(branch):
        result["branch"]=branch
    elif isinstance(snapshot_branch,str) and re.fullmatch(r"[\w./-]{1,128}",snapshot_branch) and not DROP.search(snapshot_branch):
        result["branch_snapshot"]=snapshot_branch
    explicit=event.get("platform")
    if explicit in ("win32","windows","darwin","macos","linux"):
        result["platform"]={"win32":"windows","darwin":"macos"}.get(explicit,explicit)
    elif isinstance(cwd,str) and re.match(r"^[a-zA-Z]:[\\/]",cwd):
        result["platform"]="windows"
    # Only explicit event metadata; no scanning text or today's repository state.
    f=event.get("filePath") or event.get("file_path")
    if isinstance(f,str) and _canonical_path(f) and _canonical_path(cwd):
        path,root=_canonical_path(f),_canonical_path(cwd)
        if path.startswith(root.rstrip("/")+"/"):
            rel=path[len(root.rstrip("/"))+1:]
            if re.fullmatch(r"[\w ./-]{1,180}",rel) and not DROP.search(rel):
                result["file"]=rel
    g=event.get("gitSha") or event.get("git_sha")
    if isinstance(g,str) and re.fullmatch(r"[0-9a-fA-F]{40,64}",g):
        result["git"]=g.lower()
    elif isinstance(snapshot_git,str) and re.fullmatch(r"[0-9a-fA-F]{40,64}",snapshot_git):
        result["git_snapshot"]=snapshot_git.lower()
    if "branch_snapshot" in result or "git_snapshot" in result:
        result["snapshot_observed_at"]=int(time.time())
        result["snapshot_scope"]="thread_snapshot_not_historical"
    return result

_MENTION_ABSOLUTE=re.compile('(?:[a-zA-Z]:[\\/]|\\\\|https?://|(?:^|\\s)/)')
_MENTION_FILE=re.compile('(?<![\\w./\\\\:-])(?:[\\w.-]+/)*[\\w-]+\\.(?:cpp|hpp|c|h|py|js|ts|tsx|jsx|dart|json|xml|yaml|yml|md|sql)(?![\\w/\\\\-]|\\.[\\w])',re.I)

def _mentions(text, *, eligible=False):
    # Only relative source names in eligible prose; never absolute paths or
    # credential-bearing material. A mention is NOT proof of edit or commit.
    if not isinstance(text,str) or "." not in text or (not eligible and not sanitize(text)):
        return ""
    plain=type(text) is str and type(eligible) is bool
    text=re.sub(r"(?s)```.*?(?:```|$)", " ",text)
    found=[]
    for line in text.splitlines():
        if "." not in line:continue
        if plain:
            # A line with no possible relative file match or an absolute path
            # cannot contribute any mention. All possible output still passes
            # the same complete line privacy/technical projection as before.
            if _MENTION_ABSOLUTE.search(line):continue
            first=_MENTION_FILE.search(line)
            if first is None:continue
            if (not eligible or line!=text) and not sanitize(line):continue
            matches=_MENTION_FILE.finditer(line,first.start())
        else:
            # Preserve the original call order for exotic direct API values.
            if (not eligible or line!=text) and not sanitize(line):continue
            if _MENTION_ABSOLUTE.search(line):continue
            matches=_MENTION_FILE.finditer(line)
        for m in matches:
            name=m.group()
            if ".." in name or DROP.search(name) or name.startswith("."):
                continue
            if name not in found:
                found.append(name)
            if len(found)==8:
                return " ".join(found)
    return " ".join(found)


def _workbuddy_user(text):
    if not isinstance(text,str):
        return ""
    if not re.search(r"(?i)<[^>]+>",text):
        return text
    if text.count("<user_query>")!=1 or text.count("</user_query>")!=1:
        return ""
    match=re.search(r"(?s)<user_query>(.*?)</user_query>",text)
    if not match:
        return ""
    body=match.group(1)
    if re.search(r"(?i)</?(?:system|developer|assistant|tool|user_query|environment|runtime|context|instructions)\b",body):
        return ""
    return body

def _db(path):
    db=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=2)
    db.execute("PRAGMA query_only=ON")
    return db

def _blocks(content, types):
    if isinstance(content,str):
        return content
    if not isinstance(content,list):
        return ""
    return "\n".join(b["text"] for b in content if isinstance(b,dict) and b.get("type") in types and not b.get("parentToolUseId") and isinstance(b.get("text"),str))

def _json_lines(path, stats):
    try:
        if path.is_symlink() or not path.is_file():
            stats["unsafe_path"]+=1
            return
        with path.open("r",encoding="utf-8-sig",errors="replace") as f:
            for i,line in enumerate(f,1):
                try:
                    v=json.loads(line)
                    if not isinstance(v,dict):
                        raise ValueError
                    yield i,v
                except (ValueError, RecursionError):
                    stats["malformed"]+=1
    except OSError:
        stats["read_error"]+=1

def _codex(home, since, stats):
    state=home/".codex"/"state_5.sqlite"
    history=home/".codex"/"thread_history_1.sqlite"
    if not state.is_file() or not history.is_file():
        stats["missing"]+=1
        return
    with closing(_db(state)) as s,closing(_db(history)) as h:
        cols={r[1] for r in s.execute("PRAGMA table_info(threads)")}
        filters=["source IN ('vscode','cli','exec')"]
        for col in ("agent_path","agent_role","attached_thread_parent_id"):
            if col in cols:
                filters.append(f"({col} IS NULL OR {col}='')")
        if "thread_source" in cols:
            filters.append("(thread_source IS NULL OR thread_source='user')")
        sql="SELECT id,cwd,"+("git_branch" if "git_branch" in cols else "NULL")+","+("git_sha" if "git_sha" in cols else "NULL")+" FROM threads WHERE "+" AND ".join(filters)
        sessions={r[0]:r[1:] for r in s.execute(sql)}
        stats["excluded_sessions"]+=s.execute("SELECT COUNT(*) FROM threads").fetchone()[0]-len(sessions)
        for sess, turn, item, ordinal, dt, raw, typ in h.execute(
          "SELECT thread_id,turn_id,item_id,rollout_ordinal,created_at_ms,item_json,item_type FROM thread_items WHERE item_type IN ('userMessage','agentMessage') AND (created_at_ms IS NULL OR created_at_ms>=?) ORDER BY thread_id,rollout_ordinal",(int(since*1000),)):
            session_meta=sessions.get(sess)
            if session_meta is None:
                stats["excluded_session_items"]+=1
                continue
            try:d=json.loads(raw)
            except (ValueError,TypeError):
                stats["malformed"]+=1
                continue
            if typ=="agentMessage":
                if d.get("phase") not in (None,"final_answer") or d.get("delivery") or d.get("memoryCitation"):
                    stats["non_final"]+=1
                    continue
                role,text="assistant",d.get("text")
            else:
                role,text="user",_blocks(d.get("content"),{"text"})
            cwd,branch,git=session_meta
            yield sess,cwd,dt,role,text,("thread_items",sess,turn,item,ordinal),_meta(cwd,d,branch,git)

def _unchanged(path,since,stats):
    # A five-minute overlap tolerates normal clock skew and concurrent append.
    # Restored files with preserved old mtime require a deliberate full scan.
    try:
        if since>300 and path.stat().st_mtime<since-300:
            stats["unchanged_file"]+=1
            return True
    except OSError:
        pass
    return False

def _json_adapter(home, source, stats, since=0):
    base=home/("."+source)/"projects"
    if not base.is_dir():
        stats["missing"]+=1
        return
    # Only conventional project/session.jsonl; no recursive subagent or arbitrary stores.
    for folder in sorted(base.iterdir()):
        if folder.is_symlink() or not folder.is_dir() or folder.name.startswith("."):
            continue
        for path in sorted(folder.glob("*.jsonl")):
            if path.name.lower().startswith(("agent-","subagent-")):
                stats["excluded_file"]+=1
                continue
            if _unchanged(path,since,stats):
                continue
            for i,d in _json_lines(path,stats):
                if any(d.get(k) for k in ("isSidechain","agentId","isMeta","isImported","imported","isSynthetic","isSubagent","sourceToolAssistantUUID","toolUseResult","isReplay","isCompactSummary","isVisibleInTranscriptOnly")):
                    stats["excluded_item"]+=1
                    continue
                if source in ("claude","qoder"):
                    role=d.get("type")
                    if role not in ("user","assistant"):
                        continue
                    message=d.get("message")
                    if not isinstance(message,dict) or message.get("role")!=role:
                        continue
                    text=_blocks(message.get("content"),{"text"})
                else:
                    if d.get("type")!="message":
                        continue
                    role=d.get("role")
                    if role not in ("user","assistant"):
                        continue
                    text=_blocks(d.get("content"),{"input_text"} if role=="user" else {"output_text"})
                if source=="workbuddy" and role=="user":
                    text=_workbuddy_user(text)
                sess=d.get("sessionId") or path.stem
                cwd=d.get("cwd")
                metadata=_meta(cwd,d)
                native=d.get("uuid") or d.get("id")
                if isinstance(native,str) and native:
                    metadata["_native_id"]=native
                yield sess,cwd,d.get("timestamp"),role,text,(folder.name,path.name,i),metadata
    if source=="claude":
        # History entries duplicate primary session prompts; global dedup at iter_records.
        history=home/".claude"/"history.jsonl"
        if _unchanged(history,since,stats):
            return
        for i,d in _json_lines(history,stats):
            if d.get("sessionId") and d.get("project") and not d.get("pastedContents"):
                yield d["sessionId"],d["project"],d.get("timestamp"),"user",d.get("display"),("history.jsonl",i),{**_meta(d["project"]),"_native_id":"history"}

def _qoder(home,since,stats):
    candidates=[home/"AppData"/"Roaming"/"com.qoder.app.stable"/"main.sqlite", home/".config"/"com.qoder.app.stable"/"main.sqlite",home/"Library"/"Application Support"/"com.qoder.app.stable"/"main.sqlite"]
    if home==Path.home() and os.environ.get("APPDATA"):
        candidates.insert(0,Path(os.environ["APPDATA"])/"com.qoder.app.stable"/"main.sqlite")
    path=next((p for p in candidates if p.is_file()),None)
    if path is None:
        stats["sqlite_absent_fallback"]+=1
        yield from _json_adapter(home,"qoder",stats,since)
        return
    with closing(_db(path)) as db:
        stats["excluded_import"]+=db.execute("SELECT count(*) FROM chat_session_messages WHERE source='cli-import' AND created_at>=?",(int(since*1000),)).fetchone()[0]
        cols={r[1] for r in db.execute("PRAGMA table_info(chat_sessions)")}
        branch_expr="s.git_branch" if "git_branch" in cols else "NULL"
        for sess,cwd,mid,dt,role,payload,branch in db.execute(f"""
            SELECT s.session_id,s.cwd,m.message_id,m.created_at,m.role,m.payload_json,{branch_expr}
            FROM chat_sessions s JOIN chat_session_messages m ON s.session_id=m.session_id
            WHERE s.session_kind='standard' AND s.origin_session_id IS NULL
            AND s.owner_session_id IS NULL AND s.product_mode='coding'
            AND s.deleted_at IS NULL AND m.role IN ('user','assistant')
            AND m.source IN ('sdk-projection','host-projection')
            AND coalesce(m.is_compaction_boundary,0)=0 AND m.created_at>=?
            ORDER BY s.session_id,m.sequence
            """,(int(since*1000),)):
            try:d=json.loads(payload)
            except (ValueError,TypeError):
                stats["malformed"]+=1
                continue
            if not isinstance(d,dict):
                stats["malformed"]+=1
                continue
            text=_blocks(d.get("parts"),{"text"})
            yield sess,cwd,dt,role,text,("chat_session_messages",sess,mid),_meta(cwd,d,branch)

class _ProjectionPolicy:
    """Stable built-in tuple settings; no source payload or record caching."""
    def __init__(self,root,projects,sessions):
        self.root_key=_canonical_path(str(root))
        self.projects=frozenset(x.casefold().rstrip("\\/") for x in projects)
        self.normalized_projects=frozenset(_project(x).casefold() for x in projects)
        self.sessions=frozenset(x.casefold() for x in sessions)

def _prepare_projection_policy(root,projects,sessions):
    # Direct callers with mutable/exotic iterables preserve the previous
    # per-row semantics. Product workers receive immutable settings snapshots.
    if type(root) is not type(Path()) or not all(type(values) is tuple and all(type(v) is str for v in values)
               for values in (projects,sessions)):
        return None
    try:return _ProjectionPolicy(root,projects,sessions)
    except (TypeError,ValueError,OverflowError,RecursionError):
        return None

def _project_record(root,source,sess,cwd,dt,role,text,loc,metadata,exclude_projects,exclude_sessions,*,_policy=None):
    t=_ts(dt)
    if not t:
        return None,"outside_since"
    if _policy is None or type(cwd) is not str:
        project="unknown" if not _canonical_path(cwd) or _canonical_path(cwd)==_canonical_path(str(root)) else _project(cwd)
    else:
        # Raw cwd remains independently inspected for every event.
        canonical=_canonical_path(cwd)
        project="unknown" if not canonical or canonical==_policy.root_key else _project(cwd)
    session=_hash(source+":"+str(sess))
    if _policy is None:
        ex_p={str(x).casefold().rstrip("\\/") for x in exclude_projects}
        ex_s={str(x).casefold() for x in exclude_sessions}
        if project.casefold() in ex_p or project.split("@",1)[0].casefold() in ex_p or project.casefold() in {_project(x).casefold() for x in exclude_projects} or str(sess).casefold() in ex_s or session in ex_s:
            return None,"excluded"
    elif (project.casefold() in _policy.projects or project.split("@",1)[0].casefold() in _policy.projects
          or project.casefold() in _policy.normalized_projects or str(sess).casefold() in _policy.sessions or session in _policy.sessions):
        return None,"excluded"
    safe=sanitize(text)
    if not safe:
        return None,"privacy_or_irrelevant"
    metadata=dict(metadata)
    native=metadata.pop("_native_id",None)
    if source=="codex":
        native=(loc[2],loc[3])
    elif source=="qoder" and loc[0]=="chat_session_messages":
        native=loc[2]
    result={"source":source,"session":session,"ts":t,"project":project,"role":role,"text":safe,"legacy_ref":source+":"+_hash(loc),**metadata}
    if source=="claude":
        result["_claude_history_mirror"]=len(loc)==2 and loc[0]=="history.jsonl"
    result["identity"]=record_identity(result)
    result["ref"]=stable_ref(result,native)
    result["_projection_native_id"]=native  # transient; sync drops this before ingestion
    return result,None

def _rows(root,source,since,counts):
    if source=="codex":
        return _codex(root,since,counts)
    if source=="qoder":
        return _qoder(root,since,counts)
    return _json_adapter(root,source,counts,since)

SOURCE_ORDER=("codex","claude","workbuddy","qoder")

def _iter_source(root,source,since,exclude_projects,exclude_sessions,counts):
    """The source-local R9 policy; independent primaries/mirrors retain order."""
    seen=set();claude_primary_content=set()
    policy=_prepare_projection_policy(root,exclude_projects,exclude_sessions)
    try:
        for sess,cwd,dt,role,text,loc,metadata in _rows(root,source,since,counts):
            counts["candidate"]+=1
            if _ts(dt)<since:
                counts["outside_since"]+=1
                continue
            result,reason=_project_record(root,source,sess,cwd,dt,role,text,loc,metadata,exclude_projects,exclude_sessions,_policy=policy)
            if result is None:
                counts[reason]+=1
                continue
            key=(source,result["session"],result["project"],role,result["text"])
            if source=="claude":
                # Only the physical history adapter is a content-only mirror.
                if result.get("_claude_history_mirror"):
                    if key in claude_primary_content:
                        counts["duplicate"]+=1
                        continue
                else:claude_primary_content.add(key)
            # All primary adapters retain independently identified events,
            # including messages made text-identical by deidentification.
            key=(source,result["ref"])
            if key in seen:
                counts["duplicate"]+=1
                continue
            seen.add(key)
            mentions=_mentions(text,eligible=True)
            if mentions:
                result["mentioned_files"]=mentions.split()
            counts["accepted"]+=1
            yield result
    except (OSError,sqlite3.Error,ValueError,TypeError,RecursionError):
        counts["adapter_error"]+=1

def iter_records(home=None,since=0,exclude_projects=(),exclude_sessions=(),stats=None,since_by_source=None,parallel=0):
    """Read all sources, in fixed order. Optional workers only project source data;
    the caller continues all reconciliation, verification and SQLite writes in order.
    """
    root=Path(home) if home is not None else Path.home()
    base_since=_ts(since)
    if parallel>=2 and root.is_absolute():
        per={source:_ts((since_by_source or {}).get(source,base_since)) for source in SOURCE_ORDER}
        from .parallel_collect import scan
        yield from scan(root,per,exclude_projects,exclude_sessions,stats,parallel)
        return
    for source in SOURCE_ORDER:
        counts=Counter()
        try:
            yield from _iter_source(root,source,_ts((since_by_source or {}).get(source,base_since)),exclude_projects,exclude_sessions,counts)
        finally:
            if stats is not None:stats[source]=dict(counts)


def _locator(root,source,sess,loc,preview):
    if source=="codex":
        return {"source":source,"preview":preview,"thread":str(sess),"link":"codex://threads/"+str(sess),"table":"thread_items","turn":loc[2],"item":loc[3],"ordinal":loc[4]}
    if source=="qoder" and loc[0]=="chat_session_messages":
        return {"source":source,"preview":preview,"table":"chat_session_messages","session":str(sess),"message":loc[2]}
    file=(root/("."+source)/loc[0]) if len(loc)==2 else (root/("."+source)/"projects"/loc[0]/loc[1])
    return {"source":source,"preview":preview,"file":str(file),"line":loc[-1],"session":str(sess)}

def resolve_evidence(record,home=None,exclude_projects=(),exclude_sessions=()):
    """Verify selected stored projection against current source and exclusions.
    Old row-offset references are only resolved with exact full identity, and
    ambiguous candidates fail closed. Never return unprojected source text.
    """
    if not isinstance(record,dict):
        return {"found":False}
    source=record.get("source")
    ref=record.get("ref")
    if source not in ("codex","claude","workbuddy","qoder") or not isinstance(ref,str):
        return {"found":False}
    if not re.fullmatch(re.escape(source)+r":(?:v2:)?[a-f0-9]{24}",ref):
        return {"found":False}
    identity=record_identity(record)
    if identity is None:
        return {"found":False}
    result=_resolve(source,ref,home,exclude_projects,exclude_sessions,identity,record)
    return {"found":True,**result} if result else {"found":False}

def lookup_evidence(ref,home=None,since=0):
    """Compatibility for stable v2 references only; never bare legacy offsets."""
    if not isinstance(ref,str) or not re.fullmatch(r"(codex|claude|workbuddy|qoder):v2:[a-f0-9]{24}",ref):
        return None
    return _resolve(ref.split(":",1)[0],ref,home,(),(),None)

def _resolve(source,ref,home,exclude_projects,exclude_sessions,identity,expected=None):
    root=Path(home) if home is not None else Path.home()
    rows=_rows(root,source,0,Counter())
    primary=[];moved_legacy=[];mirrors=[];mirror_conflict=False
    verified=set()
    projections=set((expected or {}).get("_verified_projection_refs") or ())
    if source=="claude" and expected is not None:
        values=expected.get("_verified_mirror_refs",[])
        if isinstance(values,(list,tuple,set)):
            verified={v for v in values if isinstance(v,str) and re.fullmatch(r"claude:v2:[a-f0-9]{24}",v)}
    # The full source identity contains the normalized timestamp. Reject
    # provably different timestamps before redacting their bodies; continue
    # scanning the entire source for collisions. Verified Claude body-only
    # aliases may legitimately have different timestamps, so retain its
    # original complete scope/content scan in that case.
    from decimal import Decimal
    expected_ts=Decimal(str(expected["ts"])) if expected is not None else None
    try:
        for sess,cwd,dt,role,text,loc,metadata in rows:
            if expected is not None:
                if role!=expected.get("role") or _hash(source+":"+str(sess))!=expected.get("session"):
                    continue
                if not verified and _ts(dt)!=expected_ts:
                    continue
            result,_=_project_record(root,source,sess,cwd,dt,role,text,loc,metadata,exclude_projects,exclude_sessions)
            if not result:
                continue
            exact=identity is None or result["identity"]==identity
            if exact and (result["ref"]==ref or result["legacy_ref"]==ref or result["ref"] in projections):
                primary.append(_locator(root,source,sess,loc,result["text"]))
                if len(primary)>1:
                    return None
                continue
            if exact and ":v2:" not in ref:
                moved_legacy.append(_locator(root,source,sess,loc,result["text"]))
                continue
            # The source may have changed after the last DB sync. A newly
            # discovered independent same-body primary makes old history-only
            # fallback ambiguous even if its alias was unique when recorded.
            same_body=bool(verified) and all(result[k]==expected.get(k) for k in ("source","session","project","role","text"))
            if same_body and not result.get("_claude_history_mirror"):
                mirror_conflict=True
            if same_body and result.get("_claude_history_mirror") and result["ref"] in verified:
                if len(mirrors)<2:
                    mirrors.append({**_locator(root,source,sess,loc,result["text"]),"matched_mirror":True,"actual_ts":result["ts"],"actual_ref":result["ref"]})
    except (OSError,sqlite3.Error,ValueError,TypeError,RecursionError):
        return None
    finally:
        rows.close()
    # Exact stored locator/identity wins. Moved legacy must be unique; never
    # downgrade primary ambiguity to a mirror. Aliases are internal DB metadata.
    if primary:
        return primary[0]
    if moved_legacy:
        return moved_legacy[0] if len(moved_legacy)==1 else None
    return mirrors[0] if len(mirrors)==1 and not mirror_conflict else None

