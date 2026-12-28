
"""Local DevMemory SQLite engine. No network, model service, or implicit truth inference."""
from __future__ import annotations
import collections
import hashlib
import json
import math
import re
import sqlite3
import time
from pathlib import Path
from .privacy import is_private_value, _validation_sets, _FIXED_SAFE_STRINGS

KINDS = ("record", "bug", "failure", "rule", "requirement", "preference",
         "environment", "review", "map")
GRADES = ("A", "B", "C", "D", "F", "Archived")
STATUS = ("active", "proposed", "failed", "invalidated", "archived")
CONCEPTS = {
    "performance": ("performance", "slow", "latency", "fps", "性能", "卡顿", "延迟", "加速", "帧率"),
    "failure": ("failure", "failed", "error", "bug", "crash", "崩溃", "失败", "报错", "异常", "故障"),
    "configuration": ("settings", "configuration", "config", "设置", "配置", "参数"),
    "network": ("network", "connect", "socket", "网络", "连接", "通信", "联网"),
    "authentication": ("authentication", "login", "sign-in", "登录", "认证", "鉴权"),
    "storage": ("storage", "database", "sqlite", "persist", "存储", "数据库", "持久化"),
    "validation": ("verification", "test", "validation", "acceptance", "测试", "验证", "验收"),
    "rendering": ("render", "gpu", "graphics", "渲染", "图形", "显卡"),
    "rollback": ("rollback", "restore", "revert", "回滚", "恢复", "撤销"),
    "compatibility": ("compatibility", "compatible", "migration", "兼容", "迁移"),
}
# The shared detector handles assignments, including Chinese/ASCII adjacency.
# Preserve legacy provider-key coverage until all adapters share these prefixes.
_SECRET_PREFIX=re.compile(r"(?<![A-Za-z0-9_])(?:AKIA[A-Z0-9]{16}|gh[opstu]_[A-Za-z0-9]{20,})|-----BEGIN [^-]*SECRET[^-]*-----",re.I)
CJK = re.compile(r"[\u3400-\u9fff]+")
WORDS = re.compile(r"[a-z0-9_]+")
FILE = re.compile(r"[\w./\\-]+\.(?:py|cpp|h|hpp|dart|js|ts|tsx|json|xml|md|html|css|rs|go|java|cs|toml)\b", re.I)
GIT = re.compile(r"\b[a-f0-9]{7,40}\b", re.I)
RULES = (
    ("failure", r"(失败|报错|未通过|无法|复现失败|failed|failure|error|crash|did not work)"),
    ("bug", r"(冲突|矛盾|不一致|contradict|conflict|incompatible|修复|解决|bug|fix|workaround)"),
    ("requirement", r"(要求|需要|必须|需求|务必|requirement|must|shall)"),
    ("rule", r"(禁止|不要|仅限|限制|不得|只允许|never|constraint|do not|only|业务规则)"),
    ("preference", r"(偏好|喜欢|优先|更倾向|prefer|preference)"),
    ("requirement", r"(决定|选择|采用|确认方案|decided|decision|choose|selected)"),
    ("environment", r"(构建|环境|版本|依赖|配置|build|version|environment|dependency|config)"),
    ("review", r"(验收|测试|验证|通过|verified|test|passed|acceptance|审查|review)"),
    ("map", r"(入口|模块|文件|路径|目录|架构|module|entry point|architecture|directory)"),
)
def _key(value):
    return str(value or "").strip().replace("\\", "/").rstrip("/").casefold()

def normalize_project_scope(value):
    """Use the collector's exact portable path canonicalization."""
    raw=str(value or "").strip()
    if not raw:return ""
    if re.search(r"@[0-9a-f]{12}$",raw,re.I):return raw
    if raw=="." or raw.startswith(("./","../",".\\","..\\")):
        raw=str(Path(raw).resolve())
    if "/" in raw or "\\" in raw:
        from .collect import _project
        return _project(raw)
    return raw

def _scope(value): return _key(normalize_project_scope(value))

def _fingerprint(source,session,ref,kind,text):
    # Not project/path dependent: a source record's stable identity must survive
    # deterministic legacy-key migration and parent row-id changes.
    return hashlib.sha256(json.dumps([source,session,ref,kind,text],ensure_ascii=False).encode()).hexdigest()

def _has_legacy_prefix(value,checked=None):
    if type(value) in (int,float,bool,type(None)):return False
    if isinstance(value,dict):
        return any(_has_legacy_prefix(k,checked) or _has_legacy_prefix(v,checked) for k,v in value.items())
    if isinstance(value,(list,tuple,set,frozenset)):
        return any(_has_legacy_prefix(v,checked) for v in value)
    if not isinstance(value,str):return False
    if checked is not None and type(value) is str and value in checked:return False
    matched=bool(_SECRET_PREFIX.search(value))
    if not matched and checked is not None and type(value) is str:checked.add(value)
    return matched

_STATIC_LEGACY_SAFE=frozenset(v for v in _FIXED_SAFE_STRINGS if not _SECRET_PREFIX.search(v))

def _plain_snapshot(value):
    # No arbitrary mapping methods, mutable leaf objects or user callbacks.
    # The optional fast path owns all its built-in containers. Other Python
    # inputs retain the original per-insert validation/normalization path.
    kind=type(value)
    if kind in (str,int,float,bool,type(None)):return value
    if kind is list:return [_plain_snapshot(v) for v in value]
    if kind is tuple:return tuple(_plain_snapshot(v) for v in value)
    if kind is dict and all(type(k) is str for k in value):
        return {k:_plain_snapshot(v) for k,v in value.items()}
    raise TypeError("not a plain private ingestion snapshot")

# Exact persisted SQL observed for the product schema trigger. It is
# AFTER DELETE records and only removes feedback. Ingestion never invokes
# DELETE records. Other/custom or TEMP triggers always disable the proof.
_INGEST_BUILTIN_TRIGGER=("purge_feedback","records",
    "CREATE TRIGGER purge_feedback AFTER DELETE ON records BEGIN DELETE FROM feedback_log WHERE item_id=OLD.id; END")

def _ingest_triggers_safe(conn):
    main=[tuple(r) for r in conn.execute("SELECT name,tbl_name,sql FROM sqlite_master WHERE type='trigger'")]
    if main not in ([],[_INGEST_BUILTIN_TRIGGER]):return False
    return conn.execute("SELECT 1 FROM sqlite_temp_master WHERE type='trigger' LIMIT 1").fetchone() is None

class _IngestFamily:
    """Ephemeral exact-validation and indexing memo for one source family."""
    def __init__(self,existing=None):
        self.privacy=_validation_sets()
        self.legacy=set(_STATIC_LEGACY_SAFE)
        self.terms={}
        self.existing=existing
        self.owns_snapshot=False
        self.accepted=None
        self.common=None
    def fts(self,text,branch,platform,file,git,mentioned):
        # Source snippet and derived lessons often share exact indexed text.
        # No result or raw input caching; all inputs are already accepted.
        key=" ".join((text,branch,platform,file,git,mentioned))
        value=self.terms.get(key)
        if value is None:
            value=" ".join(_tokens(key))
            self.terms[key]=value
        return value

def _safe(value, family=None):
    return not is_private_value(value,_family=family.privacy if family else None) and not _has_legacy_prefix(value,family.legacy if family else None)

# Existing English concepts are literal prefixes on Unicode word
# boundaries. One compiled expression per concept is equivalent to
# evaluating each form independently; CJK forms remain literal substrings.
_CONCEPT_INDEX=tuple((label,tuple(f for f in forms if CJK.search(f)),
    re.compile(r"\b(?:"+"|".join(re.escape(f) for f in forms if not CJK.search(f))+r")\w*\b")
    if any(not CJK.search(f) for f in forms) else None)
    for label,forms in CONCEPTS.items())

def _tokens(s):
    s = s.casefold()
    tokens = set(WORDS.findall(s)) - {"a","the","to","and","of","in","is","it","for","on","with","what","how","why","can"} 
    for block in CJK.findall(s):
        if len(block)==1:
            tokens.add(block)
        else:
            tokens.update(block[i:i+n] for n in (2,3) for i in range(len(block)-n+1))
    for label, chinese, english in _CONCEPT_INDEX:
        if any(f in s for f in chinese) or (english is not None and english.search(s)):
            tokens.add("concept_"+label)
    return sorted(tokens)

def _match_tokens(s):
    return [x for x in _tokens(s) if len(x)>1 or CJK.fullmatch(x)]

_VERSION_QUERY=re.compile(r"v?[0-9]+(?:\.[0-9]+)+(?:[-+][0-9a-z][0-9a-z.-]*)?",re.I)
_ROOT_BUILD_FILES={"makefile","gnumakefile","dockerfile","containerfile","jenkinsfile","rakefile","gemfile","procfile","cmakelists.txt"}

def _query_is_path(value):
    v=str(value).strip().replace(chr(92),"/")
    if not v or any(ch in v for ch in ('"', "\r","\n","\x00",":","?","*","<",">","|")):return False
    if v.startswith("/") or any(part in ("",".","..") for part in v.split("/")):return False
    if _VERSION_QUERY.fullmatch(v):return False
    if "/" in v:
        return not any(c.isspace() for c in v) or bool(re.fullmatch(r"[^/]+/[^\r\n]+\.[A-Za-z0-9][A-Za-z0-9_-]*",v))
    if v.casefold() in _ROOT_BUILD_FILES:return True
    if re.search(r"(?:^|\s)v?[0-9]+(?:\.[0-9]+)+(?:[-+][0-9a-z][0-9a-z.-]*)?$",v,re.I):return False
    return bool(re.fullmatch(r"[\w. +\[\]-]+\.[A-Za-z0-9][A-Za-z0-9_-]*",v) or re.fullmatch(r"\.[A-Za-z0-9][\w.-]*",v))

def _file_has(values,needle):
    if not values:return 0
    key=_key(needle)
    # An opaque scalar is exactly one path; whitespace is not a separator.
    if str(values).startswith("["):
        # A real scalar filename may begin with [ (e.g. route paths).
        # Only a valid JSON *list* is the encoded path-array representation.
        try:
            parsed=json.loads(values)
            if isinstance(parsed,list):return int(key in {_key(v) for v in parsed})
        except (ValueError,TypeError):pass
    return int(_key(values)==key)
def _flat_paths(value):
    if isinstance(value,(list,tuple)):return json.dumps(list(value),ensure_ascii=False)
    return str(value or "")
def _scope_path_set(value):
    text=str(value or "")
    if text.startswith("["):
        try:
            parsed=json.loads(text)
            if isinstance(parsed,list):return tuple(sorted({_key(v) for v in parsed if _key(v)}))
        except (ValueError,TypeError):pass
    return (_key(text),) if _key(text) else ()

def _verification_scope(scope):
    return (_key(scope["project_key"]),_key(scope["branch"]),_key(scope["platform"]),
            _scope_path_set(scope["file"]),tuple(sorted(str(scope["git"]).casefold().split())),
            scope["scope_provenance"])

def _git_has(values,needle):
    if not values: return 0
    return int(any(v.casefold().startswith(str(needle).casefold()) for v in str(values).split()))
def _ts(x):
    val = float(x if x is not None else time.time())
    if not math.isfinite(val): raise ValueError("invalid timestamp")
    return val

def _flat(value):
    if isinstance(value, (list, tuple)):
        return " ".join(map(str,value))
    return str(value or "")

# An extensionless root lookup cannot match a dotted scalar path or the
# serialized empty list. Keep all other scalars/arrays (including malformed
# bracket-prefixed names) and let the original exact matching logic decide.
# The partial B-tree only stores project/time/id, not source text or paths.
_ROOT_FILE_CANDIDATES = ("((file NOT IN ('','[]') AND (instr(file,'.')=0 OR substr(file,1,1)='[')) OR "
                         "(mentioned_files NOT IN ('','[]') AND (instr(mentioned_files,'.')=0 OR substr(mentioned_files,1,1)='[')))")

class Engine:
    def __init__(self, db_path):
        self.db_path = str(db_path)
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True,exist_ok=True)
        self.conn = sqlite3.connect(self.db_path, timeout=15)
        self.conn.row_factory = sqlite3.Row
        self.conn.create_function("scope_file",2,_file_has,deterministic=True)
        self.conn.create_function("scope_git",2,_git_has,deterministic=True)
        self.conn.execute("PRAGMA foreign_keys=ON")
        self.conn.execute("PRAGMA secure_delete=ON")
        names={r[0] for r in self.conn.execute("SELECT name FROM sqlite_master WHERE name IN ('records','memory_fts','history','suppression','relations','scope_idx','parent_idx','suppression_idx','deleted_items','source_identity_idx','deleted_source_anchors')")}
        if len(names)!=11:
            self.conn.executescript("""
        CREATE TABLE IF NOT EXISTS records(
          id INTEGER PRIMARY KEY AUTOINCREMENT, digest TEXT UNIQUE NOT NULL,
          source TEXT NOT NULL, session TEXT NOT NULL, ts REAL NOT NULL, project TEXT NOT NULL,
          project_key TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, ref TEXT NOT NULL,
          kind TEXT NOT NULL, grade TEXT NOT NULL, status TEXT NOT NULL,
          branch TEXT NOT NULL, platform TEXT NOT NULL, file TEXT NOT NULL, git TEXT NOT NULL,
          evidence TEXT NOT NULL, reason TEXT NOT NULL, parent_id INTEGER REFERENCES records(id) ON DELETE CASCADE,
          valid_until REAL, revised_at REAL NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS scope_idx ON records(project_key,ts);
        CREATE INDEX IF NOT EXISTS parent_idx ON records(parent_id);
        CREATE INDEX IF NOT EXISTS source_identity_idx ON records(source,session,ref,ts,kind);
        CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(tokens, tokenize='unicode61');
        CREATE TABLE IF NOT EXISTS history(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          record_id INTEGER REFERENCES records(id) ON DELETE CASCADE,
          ts REAL NOT NULL, action TEXT NOT NULL, grade TEXT NOT NULL, evidence TEXT NOT NULL,
          evidence_type TEXT NOT NULL, reason TEXT NOT NULL, metadata TEXT NOT NULL DEFAULT '{}'
        );
        CREATE INDEX IF NOT EXISTS history_scope_epoch ON history(record_id,ts) WHERE action IN ('scope_changed','scope_observed');
        CREATE TABLE IF NOT EXISTS deleted_items(fingerprint TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS deleted_source_anchors(anchor TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS suppression(
          record_id INTEGER REFERENCES records(id) ON DELETE CASCADE,
          trigger_id INTEGER NOT NULL,
          since REAL NOT NULL, until REAL, cause TEXT NOT NULL DEFAULT 'legacy',
          PRIMARY KEY(record_id,trigger_id,since)
        );
        CREATE INDEX IF NOT EXISTS suppression_idx ON suppression(record_id,until,since);
        CREATE TABLE IF NOT EXISTS relations(
          src INTEGER REFERENCES records(id) ON DELETE CASCADE,
          dst INTEGER REFERENCES records(id) ON DELETE CASCADE,
          label TEXT NOT NULL, PRIMARY KEY (src,dst,label)
        );
        """)
        self.conn.execute("CREATE TABLE IF NOT EXISTS deleted_source_event_anchors_v8(anchor TEXT PRIMARY KEY)")
        self.conn.execute("CREATE INDEX IF NOT EXISTS history_scope_epoch ON history(record_id,ts) WHERE action IN ('scope_changed','scope_observed')")
        # R9: exact history seek, ordered recent browse and reverse relation.
        # Additive indexes store only existing scalar row identifiers/timestamps.
        self.conn.execute("CREATE INDEX IF NOT EXISTS history_record_ts_v9 ON history(record_id,ts,id)")
        self.conn.execute("CREATE INDEX IF NOT EXISTS records_recency_v9 ON records(ts,id)")
        self.conn.execute("CREATE INDEX IF NOT EXISTS relations_reverse_v9 ON relations(dst,src,label)")
        # Existing databases get additive migration only; unknown legacy causes
        # stay explicitly "legacy" rather than being reconstructed from guesses.
        with self.conn:
            if "cause" not in {r[1] for r in self.conn.execute("PRAGMA table_info(suppression)")}:
                self.conn.execute("ALTER TABLE suppression ADD COLUMN cause TEXT NOT NULL DEFAULT 'legacy'")
            if "metadata" not in {r[1] for r in self.conn.execute("PRAGMA table_info(history)")}:
                self.conn.execute("ALTER TABLE history ADD COLUMN metadata TEXT NOT NULL DEFAULT '{}'")
        # A lifecycle determination belongs to the surviving evidence family,
        # not the optional row that triggered it. Preserve existing facts exactly
        # while removing ONLY the trigger foreign key. The target still cascades
        # on true deletion or exclusion; no body or fingerprint is retained here.
        if any(r[3]=="trigger_id" for r in self.conn.execute("PRAGMA foreign_key_list(suppression)")):
            with self.conn:
                self.conn.execute("""CREATE TABLE suppression_durable(
                    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
                    trigger_id INTEGER NOT NULL,
                    since REAL NOT NULL,until REAL,cause TEXT NOT NULL DEFAULT 'legacy',
                    PRIMARY KEY(record_id,trigger_id,since))""")
                self.conn.execute("""INSERT INTO suppression_durable(record_id,trigger_id,since,until,cause)
                    SELECT record_id,trigger_id,since,until,cause FROM suppression""")
                self.conn.execute("DROP TABLE suppression")
                self.conn.execute("ALTER TABLE suppression_durable RENAME TO suppression")
                self.conn.execute("CREATE INDEX suppression_idx ON suppression(record_id,until,since)")
        record_columns={r[1] for r in self.conn.execute("PRAGMA table_info(records)")}
        with self.conn:
            for name,decl in (("scope_provenance","TEXT NOT NULL DEFAULT 'legacy_unknown'"),("mentioned_files","TEXT NOT NULL DEFAULT ''"),("branch_snapshot","TEXT NOT NULL DEFAULT ''"),("git_snapshot","TEXT NOT NULL DEFAULT ''"),("snapshot_observed_at","REAL"),("snapshot_scope","TEXT NOT NULL DEFAULT ''")):
                if name not in record_columns:self.conn.execute("ALTER TABLE records ADD COLUMN "+name+" "+decl)
        self.conn.execute("CREATE INDEX IF NOT EXISTS root_file_candidates_v8 ON records(project_key,ts) WHERE "+_ROOT_FILE_CANDIDATES)
        # Record the unlocated legacy-deletion cutoff before new explicit
        # deletes can be mistaken for legacy tombstones.
        from .source_aliases import legacy_guard_setup,legacy_discard_mirror_setup
        with self.conn:
            self.conn.execute("CREATE TABLE IF NOT EXISTS app_kv(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
            self._legacy_guard=legacy_guard_setup(self.conn)
            self._legacy_mirror_scopes=legacy_discard_mirror_setup(self.conn)
            from . import origin_decisions
            self._has_origin_decisions=origin_decisions.setup(self.conn)
            self._repair_legacy_archives()
        # Supported from SQLite 3.42; older builds are scrubbed by optimize/VACUUM.
        if sqlite3.sqlite_version_info >= (3,42,0):
            secure=self.conn.execute("SELECT v FROM memory_fts_config WHERE k='secure-delete'").fetchone()
            if not secure or secure[0]!=1:
                with self.conn:
                    self.conn.execute("INSERT INTO memory_fts(memory_fts,rank) VALUES('secure-delete',1)")
    def close(self):
        self.conn.close()
    def __enter__(self): return self
    def __exit__(self,*exc): self.close()
    def _row(self,row):
        if row is None: return None
        d = dict(row)
        d.pop("digest",None)
        d.pop("project_key",None)
        d["scope_state"]="exact" if re.search(r"@[0-9a-f]{12}$",d.get("project",""),re.I) else ("unresolved_legacy" if d.get("source") in {"codex","claude","workbuddy","qoder"} else "manual")
        return d
    def get(self,id):
        d=self._row(self.conn.execute("SELECT * FROM records WHERE id=?",(id,)).fetchone())
        if d is None: return None
        d["history"]=[dict(r) for r in self.conn.execute("SELECT ts,action,grade,evidence,evidence_type,reason,metadata FROM history WHERE record_id=? ORDER BY ts,id",(id,))]
        for event in d["history"]:
            event["metadata"]=json.loads(event["metadata"])
            # Preserve the public verification metadata contract (the three
            # authorization flags); expose the additional scope binding as a
            # separate evidence field rather than changing that dictionary.
            if "verified_scope" in event["metadata"]:
                event["verification_scope"]=event["metadata"].pop("verified_scope")
        latest=next((event for event in reversed(d["history"]) if event["action"]=="verify"),None) if d["status"]=="active" else None
        cutoff=max((event["ts"] for event in d["history"] if event["action"]=="scope_changed"),default=0)
        d["latest_verification"]={**latest,"historical_scope":latest["ts"]<cutoff} if latest else None
        d["relations"]=[dict(r) for r in self.conn.execute("SELECT src,dst,label FROM relations WHERE src=? OR dst=?",(id,id))]
        # Keep the public failure/correction cause stable for older clients;
        # the materialization scope explicitly exposes the narrower container rule.
        d["suppression_history"]=[dict(r) for r in self.conn.execute("""SELECT s.trigger_id,s.since,s.until,
            CASE s.cause WHEN 'failure_parent' THEN 'failure' WHEN 'correction_parent' THEN 'correction' ELSE s.cause END AS cause,
            s.cause AS internal_cause,
            CASE WHEN s.cause IN ('failure_parent','correction_parent','archive_parent') THEN 'container_only' ELSE 'record' END AS scope,
            CASE WHEN t.id IS NULL THEN 1 ELSE 0 END AS trigger_deleted
            FROM suppression s LEFT JOIN records t ON t.id=s.trigger_id WHERE s.record_id=? ORDER BY s.since,s.trigger_id""",(id,))]
        d["suppressed"]=any(v["until"] is None for v in d["suppression_history"])
        clauses,args=self._filter_plan("",{})
        d["visible_in_default_recall"]=bool(self.conn.execute("SELECT 1 FROM records r WHERE r.id=?"+(" AND "+" AND ".join(clauses) if clauses else ""),(id,*args)).fetchone())
        return d
    def _known_projection_blocked(self,row,kind=None,parent_id=None,projection_index=None,existing=None):
        """Shared authoritative deletion/quarantine check at write/resume boundary."""
        from .trust_upgrade import record_projection_blocked
        # Locator values read by the guard must not invoke caller callbacks
        # after the current projection snapshot is fetched. Normal collected
        # refs are strings; plain embedded values are copied, and an arbitrary
        # legacy locator object cannot prove that an event is live.
        if "legacy_ref" in row:
            try:row={**row,"legacy_ref":_plain_snapshot(row["legacy_ref"])}
            except (TypeError,RecursionError):return True
        source,session,ref,txt,project=row["source"],row["session"],row["ref"],row["text"],row["project"]
        kind=kind or row.get("kind","record")
        fingerprints=None
        if existing is None or existing["deleted"]:
            fingerprints={_fingerprint(source,session,ref or _scope(project),kind,txt)}
            if row.get("legacy_ref"):fingerprints.add(_fingerprint(source,session,str(row["legacy_ref"]),kind,txt))
        if existing is None or existing["anchors"]:
            from .source_identity import source_deletion_anchors, source_deletion_matches
            anchors=source_deletion_anchors({**row,"kind":kind})
            if source_deletion_matches(self.conn,anchors,source):return True
        if record_projection_blocked(self,row,kind,parent_id,index=projection_index):
            return True
        if fingerprints is not None and any(self.conn.execute("SELECT 1 FROM deleted_items WHERE fingerprint=?",(f,)).fetchone() for f in fingerprints):
            return True
        return False

    def _transition_projection(self,row,validation=None):
        """Apply the same normalized raw-source safety gates before resume."""
        txt=str(row.get("text") or "").strip()
        if not txt or not _safe(row,validation):return None
        source=str(row.get("source") or "unknown")
        session=str(row.get("session") or "")
        ref=str(row.get("ref") or "")
        project=normalize_project_scope(row.get("project"))
        role=str(row.get("role","unknown")).casefold()
        ts=_ts(row.get("ts"))
        evidence=str(row.get("evidence",""))
        branch,platform=_flat(row.get("branch")),_flat(row.get("platform"))
        file=_flat_paths(row.get("file") or row.get("files"))
        git=_flat(row.get("git") or row.get("commit"))
        mentioned=_flat_paths(row.get("mentioned_files")) or (_flat_paths([v for v in dict.fromkeys(FILE.findall(txt)) if not re.match(r"^[a-z]:|^[/\\\\]",v,re.I)]) if not file else "")
        branch_snapshot=_flat(row.get("branch_snapshot"))
        git_snapshot=_flat(row.get("git_snapshot"))
        snapshot_scope=_flat(row.get("snapshot_scope")) if branch_snapshot or git_snapshot else ""
        snapshot_at=row.get("snapshot_observed_at") if snapshot_scope else None
        if snapshot_at is not None:_ts(snapshot_at)
        if not _safe([txt,source,session,ref,role,branch,platform,file,git,project,evidence,mentioned,branch_snapshot,git_snapshot,snapshot_scope],validation):
            return None
        return {**row,"source":source,"session":session,"project":project,"role":role,"ts":ts,"text":txt,"ref":ref}

    def _transition_allowed(self,row,projection_index=None,validation=None,existing=None):
        try:normalized=self._transition_projection(row,validation)
        except (ValueError,TypeError,OverflowError):return False
        return normalized is not None and not self._known_projection_blocked(normalized,"record",None,projection_index,existing)

    def _insert(self,r,kind=None,parent_id=None,projection_index=None,legacy_aliases=None,validation=None):
        txt = str(r.get("text") or "").strip()
        approved=(validation is not None and validation.owns_snapshot and validation.accepted is r)
        if not txt or (not approved and not _safe(r,validation)): return None,False
        kind = kind or r.get("kind","record")
        if kind not in KINDS: kind = "record"
        cached=validation.common if approved else None
        if cached is None:
            role = str(r.get("role","unknown")).casefold()
            evidence = str(r.get("evidence",""))
            project = normalize_project_scope(r.get("project"))
            project_key = _scope(project)
            ts = _ts(r.get("ts"))
            source = str(r.get("source") or "unknown")
            session = str(r.get("session") or "")
            ref = str(r.get("ref") or "")
            branch, platform = _flat(r.get("branch")), _flat(r.get("platform"))
            file = _flat_paths(r.get("file") or r.get("files"))
            git = _flat(r.get("git") or r.get("commit"))
            explicit_mentions=_flat_paths(r.get("mentioned_files"))
            branch_snapshot=_flat(r.get("branch_snapshot"))
            git_snapshot=_flat(r.get("git_snapshot"))
            snapshot_scope=_flat(r.get("snapshot_scope")) if branch_snapshot or git_snapshot else ""
            snapshot_at=r.get("snapshot_observed_at") if snapshot_scope else None
            if snapshot_at is not None:snapshot_at=_ts(snapshot_at)
            # All normalized metadata still passes the original detector.
            # Only immutable, already normalized values are shared.
            if not _safe([source,session,ref,role,branch,platform,file,git,project,evidence,branch_snapshot,git_snapshot,snapshot_scope],validation):
                return None,False
            raw_project=r.get("project")
            if (approved and r.get("ts") is not None and isinstance(raw_project,str)
                and (raw_project=="unknown" or re.fullmatch(r"[\w .-]{1,64}@[a-f0-9]{12}",raw_project,re.I))):
                validation.common=(role,evidence,project,project_key,ts,source,session,ref,branch,platform,file,git,
                                   explicit_mentions,branch_snapshot,git_snapshot,snapshot_scope,snapshot_at)
        else:
            (role,evidence,project,project_key,ts,source,session,ref,branch,platform,file,git,
             explicit_mentions,branch_snapshot,git_snapshot,snapshot_scope,snapshot_at)=cached
        # A raw report of a failed attempt must not leak into normal guidance.
        failed = kind=="failure" or ((kind=="record" or r.get("source")=="manual") and bool(re.search(RULES[0][1],txt,re.I)))
        grade = "F" if failed else ("C" if role in {"user","tool"} else "D")
        status = "failed" if failed else ("active" if kind=="record" else "proposed")
        mentioned=explicit_mentions or (_flat_paths([v for v in dict.fromkeys(FILE.findall(txt)) if not re.match(r"^[a-z]:|^[/\\]",v,re.I)]) if not file else "")
        # Text and inferred mentions depend on the actual lesson. They are
        # always checked independently, including boundary changes from
        # sentence extraction. No proof is carried from the whole body.
        if not _safe([txt,mentioned],validation): return None,False
        if kind=="record" and source=="claude" and r.get("_claude_history_mirror") and self._legacy_mirror_scopes:
            from .source_aliases import legacy_discard_mirror_hold
            if legacy_discard_mirror_hold(self.conn,{**r,"source":source,"session":session,"project":project,"role":role,"ts":ts,"text":txt,"ref":ref,"kind":kind},self._legacy_mirror_scopes):return None,False
        if kind=="record" and self._legacy_guard.get("cutoff") is not None and source in {"codex","claude","workbuddy","qoder"}:
            from .source_aliases import legacy_unmatched_hold,prepare
            aliases=legacy_aliases if legacy_aliases is not None else prepare(self.conn)
            if legacy_unmatched_hold(self.conn,{**r,"source":source,"session":session,"project":project,"role":role,"ts":ts,"text":txt,"ref":ref,"kind":kind},aliases,self._legacy_guard):return None,False
        existing=validation.existing if validation is not None else None
        normalized={**r,"source":source,"session":session,"ref":ref,"ts":ts,"project":project,"role":role,"text":txt}
        if self._known_projection_blocked(normalized,kind,parent_id,projection_index,existing):
            return None,False
        identity = json.dumps([source,session,ts,project_key,role,txt,ref,kind,parent_id,branch,platform,file,git],ensure_ascii=False)
        digest = hashlib.sha256(identity.encode()).hexdigest()
        old = self.conn.execute("SELECT id FROM records WHERE digest=?",(digest,)).fetchone()
        def update_family(root):
            from .origin_decisions import resume_observed_source
            now=time.time()
            # A locked, trigger-free batch can inspect the root in its same
            # family query. Archived roots still run the full restore routine;
            # its changes must be re-read before applying any scope update.
            def load_family():
                return self.conn.execute("WITH RECURSIVE derived(id) AS (SELECT ? UNION SELECT r.id FROM records r JOIN derived d ON r.parent_id=d.id) SELECT r.* FROM records r JOIN derived d ON r.id=d.id",(root,)).fetchall()
            if existing is not None:
                family=load_family()
                root_row=next(item for item in family if item["id"]==root)
                if root_row["status"]=="archived":
                    resume_observed_source(self,root,now)
                    family=load_family()
            else:
                resume_observed_source(self,root,now)
                family=load_family()
            # Reprojection is exact identity only; snapshots are observations.
            prior_project=next(item["project"] for item in family if item["id"]==root)
            for item in family:
                if item["id"]!=root and (item["source"] in ("manual","correction") or item["ref"].startswith("quarantine:")):continue
                child_mention=mentioned if item["id"]==root else (_flat_paths(list(dict.fromkeys(FILE.findall(item["text"])))) if not file else "")
                fields=(project,project_key,branch,platform,file,git,child_mention,branch_snapshot,git_snapshot,snapshot_scope,snapshot_at)
                prev=(item["project"],item["project_key"],item["branch"],item["platform"],item["file"],item["git"],item["mentioned_files"],item["branch_snapshot"],item["git_snapshot"],item["snapshot_scope"],item["snapshot_observed_at"])
                if fields==prev and item["scope_provenance"]=="explicit":continue
                old_scope={k:item[k] for k in ("project","project_key","branch","platform","file","git","mentioned_files","scope_provenance")}
                new_scope=dict(zip(("project","project_key","branch","platform","file","git","mentioned_files"),fields[:7]))
                new_scope["scope_provenance"]="explicit"
                if old_scope!=new_scope:
                    now=time.time()
                    scope_changed=_verification_scope(old_scope)!=_verification_scope(new_scope)
                    action="scope_changed" if scope_changed else "scope_observed"
                    # Same source identity is not the same verification scope.
                    # Keep original verification evidence in history; never
                    # promote a newly observed file/commit via its old grade.
                    grade,status,ev,reason=item["grade"],item["status"],item["evidence"],item["reason"]
                    if scope_changed and grade in ("A","B"):
                        grade="C" if item["role"] in ("user","tool") else "D"
                        status="active" if item["kind"]=="record" else "proposed"
                        ev=""
                        reason="Verification scope changed; new scope requires explicit review"
                    self.conn.execute("UPDATE records SET grade=?,status=?,evidence=?,reason=?,revised_at=? WHERE id=?",
                                      (grade,status,ev,reason,now,item["id"]))
                    revision={"old_scope":old_scope,"new_scope":new_scope,"previous_grade":item["grade"],"current_status":status,"automatic":True}
                    if not scope_changed and grade in ("A","B"):
                        prior=self.conn.execute("SELECT metadata FROM history WHERE record_id=? ORDER BY ts DESC,id DESC LIMIT 1",(item["id"],)).fetchone()
                        try:
                            binding=json.loads(prior[0]).get("verified_scope") if prior else None
                            if isinstance(binding,dict) and _verification_scope(binding)==_verification_scope(new_scope):revision["verified_scope"]=binding
                        except (ValueError,TypeError,KeyError):pass
                    self.conn.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason,metadata) VALUES(?,?,?,?,?,?,?,?)",
                        (item["id"],now,action,grade,ev,"observation",reason,json.dumps(revision,ensure_ascii=False)))
                data=json.dumps([item["source"],item["session"],item["ts"],project_key,item["role"],item["text"],item["ref"],item["kind"],item["parent_id"],branch,platform,file,git],ensure_ascii=False)
                updated_digest=hashlib.sha256(data.encode()).hexdigest()
                if (existing is not None and fields[:7]==prev[:7] and item["scope_provenance"]=="explicit"
                        and updated_digest==item["digest"]):
                    # Only changed snapshot observations. Avoid touching
                    # indexed semantic columns; stale legacy digests still
                    # take the original full repair path below.
                    self.conn.execute("UPDATE records SET branch_snapshot=?,git_snapshot=?,snapshot_scope=?,snapshot_observed_at=? WHERE id=?",
                                      (*fields[7:],item["id"]))
                else:
                    self.conn.execute("UPDATE records SET project=?,project_key=?,branch=?,platform=?,file=?,git=?,mentioned_files=?,branch_snapshot=?,git_snapshot=?,snapshot_scope=?,snapshot_observed_at=?,scope_provenance='explicit',digest=? WHERE id=?",(*fields,updated_digest,item["id"]))
                if fields[:7]!=prev[:7] or item["scope_provenance"]!="explicit":
                    self.conn.execute("DELETE FROM memory_fts WHERE rowid=?",(item["id"],))
                    self.conn.execute("INSERT INTO memory_fts(rowid,tokens) VALUES(?,?)",(item["id"]," ".join(_tokens(" ".join([item["text"],branch,platform,file,git,child_mention])))))
            if _scope(prior_project)!=project_key:
                # Explicit corrected edges carry the project identity, not the
                # newly observed file/branch/Git metadata. Corrections remain
                # independent records with their own evidence and deletion policy.
                related=self.conn.execute("""WITH RECURSIVE chain(id) AS
                  (SELECT ? UNION SELECT r.id FROM records r JOIN chain c ON r.parent_id=c.id
                   UNION SELECT x.dst FROM relations x JOIN chain c ON x.src=c.id WHERE x.label='corrected')
                  SELECT r.* FROM records r JOIN chain c ON r.id=c.id WHERE r.source='correction'""",(root,)).fetchall()
                for item in related:
                    if _scope(item["project"])!=_scope(prior_project):continue
                    data=json.dumps([item["source"],item["session"],item["ts"],project_key,item["role"],item["text"],item["ref"],item["kind"],item["parent_id"],item["branch"],item["platform"],item["file"],item["git"]],ensure_ascii=False)
                    self.conn.execute("UPDATE records SET project=?,project_key=?,digest=? WHERE id=?",(project,project_key,hashlib.sha256(data.encode()).hexdigest(),item["id"]))
        if old:
            if kind=="record":update_family(old["id"])
            return old["id"],False
        # Exact source identity can refresh metadata or migrate a legacy basename.
        if kind=="record" and ref:
            matches=self.conn.execute("""SELECT id,project FROM records WHERE kind='record'
              AND source=? AND session=? AND ref=? AND text=? AND role=? AND ts=?""",(source,session,ref,txt,role,ts)).fetchall()
            exact=[v for v in matches if _key(v["project"])==_key(project)]
            if len(exact)==1:
                update_family(exact[0]["id"]);return exact[0]["id"],False
            if re.search(r"@[0-9a-f]{12}$",project,re.I):
                base=project.rsplit("@",1)[0]
                legacy=[v for v in matches if _key(v["project"])==_key(base)]
                if len(matches)==1 and len(legacy)==1:
                    update_family(legacy[0]["id"]);return legacy[0]["id"],False
        cur=self.conn.execute("""INSERT INTO records
        (digest,source,session,ts,project,project_key,role,text,ref,kind,grade,status,branch,platform,file,git,evidence,reason,parent_id,
         scope_provenance,mentioned_files,branch_snapshot,git_snapshot,snapshot_observed_at,snapshot_scope)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (digest,source,session,ts,project,project_key,role,txt,ref,kind,grade,status,branch,platform,file,git,evidence,"",parent_id,
         "explicit",mentioned,branch_snapshot,git_snapshot,snapshot_at,snapshot_scope))
        id=cur.lastrowid
        tokens=validation.fts(txt,branch,platform,file,git,mentioned) if validation is not None else " ".join(_tokens(" ".join([txt,branch,platform,file,git,mentioned])))
        self.conn.execute("INSERT INTO memory_fts(rowid,tokens) VALUES(?,?)",(id,tokens))
        self.conn.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason) VALUES(?,?,?,?,?,?,?)",(id,ts,"ingest",grade,evidence,role,""))
        if parent_id:
            self.conn.execute("INSERT OR IGNORE INTO relations VALUES(?,?,?)",(parent_id,id,"derived"))
        if existing is None or existing["decisions"]:
            from .origin_decisions import apply_record
            apply_record(self,id,history=(source=="claude" and r.get("_claude_history_mirror") is True))
        return id,True
    def ingest(self, records):
        stats={"inserted":0,"duplicates":0,"skipped":0,"lessons":0}
        from .trust_upgrade import source_projection_index
        from .source_aliases import prepare
        from .projection_transitions import match_transition
        with self.conn:
            # Read these negative proofs only under the batch write lock. No
            # ingestion helper creates a deletion/decision; new human decisions
            # from another process will be observed on the next transaction.
            # For arbitrary iterators supplied by callers, avoid trusting a
            # negative proof across external Python callbacks.
            existing=None
            owned_batch=None
            # Negative proofs are valid only if no caller-owned nested object
            # can execute a callback during this batch. Bound the copy to the
            # existing service batch maximum; large/stream/custom inputs use
            # the ordinary per-record checks.
            if type(records) in (list,tuple) and all(type(rec) is dict for rec in records):
                if not self.conn.in_transaction:self.conn.execute("BEGIN IMMEDIATE")
                if len(records)<=512:
                    try:owned_batch=[_plain_snapshot(rec) for rec in records]
                    except (TypeError,RecursionError):pass
            if owned_batch is not None:
                records=owned_batch
                # Only the exact product AFTER DELETE trigger is harmless on
                # this write path. Any other main or TEMP trigger may mutate
                # state, so retain every per-record check.
                if _ingest_triggers_safe(self.conn):
                    names={v[0] for v in self.conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                    def any_row(*tables):
                        return any(table in names and self.conn.execute("SELECT 1 FROM "+table+" LIMIT 1").fetchone() for table in tables)
                    existing={"anchors":any_row("deleted_source_anchors","deleted_source_event_anchors_v8"),
                              "deleted":any_row("deleted_items"),
                              "decisions":any_row("origin_decision"),
                              "transition":any_row("projection_transition_v7")}
            # A pending/discarded source projection may be added by a
            # callback or untrusted trigger during a fallback batch. Only
            # the already-proved private, trigger-safe write transaction can
            # reuse the projection snapshot across records. Passing None
            # into _insert makes its write-boundary check fetch live anchors.
            index=source_projection_index(self) if existing is not None else None
            aliases=prepare(self.conn) if existing is not None and self._legacy_guard.get("cutoff") is not None else None
            for rec in records:
                validation=_IngestFamily(existing)
                if owned_batch is not None:
                    validation.owns_snapshot=True
                elif type(rec) is dict:
                    try:
                        rec=_plain_snapshot(rec)
                        validation.owns_snapshot=True
                    except (TypeError,RecursionError):
                        pass
                if not isinstance(rec,dict) or rec.get("excluded") or rec.get("private") or not _safe(rec,validation):
                    stats["skipped"]+=1; continue
                if validation.owns_snapshot:validation.accepted=rec
                transition=None
                if rec.get("source") in ("codex","claude","workbuddy","qoder") and rec.get("kind","record")=="record":
                    # Do not pay additional normalization on the common
                    # proven-empty transition table. A live fallback probe
                    # is never reused across untrusted records.
                    possible=(existing["transition"] if existing is not None
                        else (self.conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projection_transition_v7'").fetchone()
                              and self.conn.execute("SELECT 1 FROM projection_transition_v7 LIMIT 1").fetchone()))
                    if possible:
                        if not self._transition_allowed(rec,index,validation,existing):
                            stats["skipped"]+=1;continue
                        transition=match_transition(self.conn,rec,
                            accept=lambda candidate:self._transition_allowed(candidate,index,validation,existing))
                if transition is not None:
                    if transition.get("_retained_id") is not None:
                        # A same-connection trigger on the proof insertion
                        # might itself add pending/discard state. Re-check
                        # both locators before making any record visible.
                        if (not self._transition_allowed(rec,index,validation,existing)
                                or not self._transition_allowed(transition,index,validation,existing)):
                            stats["skipped"]+=1;continue
                        from .origin_decisions import resume_observed_source
                        resume_observed_source(self,transition["_retained_id"],time.time())
                    stats["duplicates" if transition.get("_retained_id") is not None else "skipped"]+=1
                    continue
                try: id,new=self._insert(rec,projection_index=index,legacy_aliases=aliases,validation=validation)
                except (ValueError, TypeError, OverflowError):
                    stats["skipped"]+=1; continue
                if id is None: stats["skipped"]+=1; continue
                if not new: stats["duplicates"]+=1; continue
                stats["inserted"]+=1
                if rec.get("kind","record")!="record": continue
                for sentence in re.split(r"(?<=[。！？!?;；])|\n+",str(rec.get("text",""))):
                    sentence=sentence.strip()
                    if not 6<=len(sentence)<=1200: continue
                    matched_failure=bool(re.search(RULES[0][1],sentence,re.I))
                    for kind,pattern in RULES:
                        if matched_failure and kind not in {"failure","bug"}: continue
                        if re.search(pattern,sentence,re.I):
                            child={**rec,"text":sentence}
                            if validation.owns_snapshot:
                                # The top-level text field was present and
                                # valid on the fully checked nonempty source.
                                # All other fields are our private unchanged
                                # snapshot. Validate the replacement string.
                                if not _safe(sentence,validation):continue
                                validation.accepted=child
                            _,created=self._insert(child,kind,id,projection_index=index,validation=validation)
                            stats["lessons"]+=int(created)
        return stats
    def propose(self,text,project="",kind="rule",source="manual",ref="",ts=None,**metadata):
        rec={**metadata,"text":text,"project":project,"kind":kind,"source":source,"ref":ref,"ts":ts,"role":metadata.get("role","unknown")}
        with self.conn: id,_=self._insert(rec)
        if id is None: raise ValueError("empty or excluded memory")
        return self.get(id)
    def _family_ids(self,id):
        row=self.conn.execute("SELECT id,parent_id FROM records WHERE id=?",(id,)).fetchone()
        root=id;seen=set()
        while row and row["parent_id"] and row["id"] not in seen:
            seen.add(row["id"]);root=row["parent_id"]
            row=self.conn.execute("SELECT id,parent_id FROM records WHERE id=?",(root,)).fetchone()
        return [r[0] for r in self.conn.execute("WITH RECURSIVE family(id) AS (SELECT ? UNION SELECT r.id FROM records r JOIN family f ON r.parent_id=f.id) SELECT id FROM family",(root,))]
    def _suppress_family(self,id,now,cause):
        from .origin_decisions import remember,independent_verified_sibling
        remember(self,id,now,cause)
        pending=[]
        for i in self._family_ids(id):
            other=self.conn.execute("SELECT grade,status,evidence FROM records WHERE id=?",(i,)).fetchone()
            if (other and other["grade"] in ("A","B") and other["status"]=="active" and other["evidence"]
                    and independent_verified_sibling(self,id,i)):
                continue
            pending.append((i,id,now,cause))
        self.conn.executemany("INSERT OR IGNORE INTO suppression(record_id,trigger_id,since,until,cause) VALUES(?,?,?,NULL,?)",pending)
    def verify(self,id,grade="B",evidence="",correction=None,**metadata):
        row=self.get(id)
        if not row: raise KeyError(id)
        if grade not in GRADES or grade=="Archived": raise ValueError("unsupported verification grade")
        if isinstance(evidence,(list,tuple)): evidence=json.dumps(evidence,ensure_ascii=False)
        if grade in {"A","B"} and (not evidence.strip() or not _safe(evidence)):
            raise ValueError("explicit evidence is required")
        if grade=="A" and (metadata.get("user_confirmed") is not True or metadata.get("evidence_type") not in {"user","tool","test","artifact"}):
            raise ValueError("A requires explicit user confirmation AND evidence type user/tool/test/artifact")
        if grade=="B" and (metadata.get("code_changed") is not True or metadata.get("tests_passed") is not True):
            raise ValueError("B requires code change AND passed tests AND checkable evidence")
        if not _safe([correction,evidence,metadata]): raise ValueError("excluded correction")
        restore=metadata.get("restore_suppression") is True
        if restore and (correction is not None or grade!="A" or metadata.get("user_confirmed") is not True):
            raise ValueError("orphaned lifecycle decisions require explicit A-grade user-confirmed re-verification")
        if correction is None and grade!="F" and not evidence.strip() and self.conn.execute("SELECT 1 FROM suppression WHERE trigger_id=? AND until IS NULL",(id,)).fetchone():
            raise ValueError("withdrawing an active lifecycle decision requires explicit review evidence")
        now=time.time()
        with self.conn:
            from .origin_decisions import withdraw
            withdraw(self,id,now,restore)
            if restore:
                # A new explicit verification may withdraw orphaned decisions,
                # but never dismiss another live failed/corrected trigger.
                self.conn.executemany("""UPDATE suppression SET until=? WHERE record_id=? AND until IS NULL
                    AND NOT EXISTS(SELECT 1 FROM records t WHERE t.id=suppression.trigger_id)
                    AND NOT EXISTS(SELECT 1 FROM origin_decision d WHERE d.trigger_id=suppression.trigger_id
                                    AND d.since=suppression.since AND d.until IS NULL)""",
                    [(now,i) for i in self._family_ids(id)])
            self.conn.execute("UPDATE suppression SET until=? WHERE trigger_id=? AND until IS NULL",(now,id))
            if correction is not None or grade=="F":
                self._suppress_family(id,now,"correction" if correction is not None else "failure")
            if correction is not None:
                new={**row,"text":correction,"ts":now,"source":"correction","role":metadata.get("role","unknown"),"evidence":evidence}
                new_id,_=self._insert(new,row["kind"])
                self.conn.execute("UPDATE records SET status='invalidated',valid_until=?,reason=?,revised_at=? WHERE id=?",(now,"superseded",now,id))
                self.conn.execute("INSERT OR IGNORE INTO relations VALUES(?,?,?)",(id,new_id,"corrected"))
                self.conn.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason) VALUES(?,?,?,?,?,?,?)",(id,now,"invalidated",row["grade"],evidence,metadata.get("evidence_type",""),"superseded"))
                id=new_id
            self.conn.execute("UPDATE records SET grade=?,evidence=?,status=?,revised_at=?,valid_until=NULL WHERE id=?",(grade,evidence,"failed" if grade=="F" else "active",now,id))
            if grade in ("A","B"):
                from .origin_decisions import release_independently_verified_sibling
                release_independently_verified_sibling(self,id,now)
            verification={k:metadata.get(k) is True for k in ("user_confirmed","code_changed","tests_passed")} | ({"restore_suppression":True} if restore else {})
            if grade in ("A","B"):
                current=self.conn.execute("SELECT project_key,branch,platform,file,git,scope_provenance FROM records WHERE id=?",(id,)).fetchone()
                verification["verified_scope"]=dict(current)
            self.conn.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason,metadata) VALUES(?,?,?,?,?,?,?,?)",(id,now,"verify",grade,evidence,metadata.get("evidence_type",""),"",json.dumps(verification)))
        return self.get(id)
    def _archive_family(self,id,since,until=None):
        row=self.conn.execute("SELECT id,parent_id,text,source,ref FROM records WHERE id=?",(id,)).fetchone()
        if not row:return
        parent=row["parent_id"];reviewed_origin=False
        original_clause=None
        if parent is None and row["source"]=="manual" and row["ref"].startswith("quarantine:"):
            from .trust_upgrade import restored_origin_parent
            parent=restored_origin_parent(self,id)
            reviewed_origin=parent is not None
            if reviewed_origin:
                # The reviewed body may have been rewritten. Origin is proved
                # by the restored quarantine identity, not a fuzzy text match.
                try:
                    qid=int(row["ref"].split(":",1)[1])
                    q=self.conn.execute("SELECT payload FROM privacy_quarantine WHERE id=? AND original_id=? AND entity='record' AND state='restored'",(qid,id)).fetchone()
                    original=json.loads(q[0]).get("record",{}) if q else {}
                    if original.get("parent_id")==parent and isinstance(original.get("text"),str) and _safe(original["text"]):
                        original_clause=" ".join(original["text"].split())
                except (ValueError,TypeError,AttributeError):
                    original_clause=None
        parent_row=self.conn.execute("SELECT text FROM records WHERE id=?",(parent,)).fetchone() if parent is not None else None
        if parent_row is None:return
        part=" ".join(row["text"].split()) if not reviewed_origin else original_clause
        parent_text=" ".join(parent_row["text"].split())
        if reviewed_origin and (not part or part not in parent_text):part=None
        if not part and not reviewed_origin:return
        for item_id in self._family_ids(parent):
            item=self.conn.execute("SELECT id,text FROM records WHERE id=?",(item_id,)).fetchone()
            if not item or item_id==id:continue
            target=" ".join(item["text"].split())
            if (reviewed_origin and item_id==parent) or (part and (target==part or (item_id==parent and part in target))):
                cause="archive_parent" if reviewed_origin and item_id==parent else ("archive" if target==part else "archive_parent")
                # Existing R5 entries may start a few milliseconds before the
                # recorded archive event. Preserve that interval unchanged.
                exists=self.conn.execute("SELECT 1 FROM suppression WHERE record_id=? AND trigger_id=? AND cause=? AND since<=? AND (until IS NULL OR until>?)",(item_id,id,cause,since,since)).fetchone()
                if not exists:self.conn.execute("INSERT OR IGNORE INTO suppression(record_id,trigger_id,since,until,cause) VALUES(?,?,?,?,?)",(item_id,id,since,until,cause))
    def _repair_legacy_archives(self):
        key="derived_archive_intervals_v6"
        if self.conn.execute("SELECT 1 FROM app_kv WHERE key=?",(key,)).fetchone():return
        rows=self.conn.execute("SELECT id,status,revised_at FROM records WHERE parent_id IS NOT NULL AND (status='archived' OR id IN (SELECT record_id FROM history WHERE action='archive'))").fetchall()
        for row in rows:
            events=self.conn.execute("SELECT ts,action FROM history WHERE record_id=? ORDER BY ts,id",(row["id"],)).fetchall()
            archives=[i for i,h in enumerate(events) if h["action"]=="archive"]
            for i in archives:
                end=next((h["ts"] for h in events[i+1:] if h["action"] in ("verify","invalidated","archive")),None)
                self._archive_family(row["id"],events[i]["ts"],end)
            if not archives and row["status"]=="archived":
                # If the historical date was never stored, record only the
                # current observation, not an invented earlier judgment.
                self._archive_family(row["id"],row["revised_at"] if row["revised_at"]>0 else time.time())
        self.conn.execute("INSERT OR IGNORE INTO app_kv VALUES(?,?)",(key,"true"))
    def archive(self,id,reason="",automatic=False):
        row=self.get(id)
        if not row:raise KeyError(id)
        if not _safe(reason):raise ValueError("excluded reason")
        with self.conn:
            now=time.time()
            self._archive_family(id,now)
            if not automatic:
                from .origin_decisions import remember
                remember(self,id,now,"archive")
            self.conn.execute("UPDATE records SET grade='Archived',status='archived',reason=?,valid_until=?,revised_at=? WHERE id=?",(reason,now,now,id))
            self.conn.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason,metadata) VALUES(?,?,?,?,?,?,?,?)",(id,now,"archive","Archived","","",reason,json.dumps({"automatic":True} if automatic else {})))
        return self.get(id)
    def remove(self,id,remember=False):
        return bool(self.remove_many([id],remember=remember))
    def remove_many(self,ids,remember=False):
        """Delete requested records and derived descendants; return rows deleted."""
        requested={int(i) for i in ids}
        if not requested: return 0
        with self.conn:
            if remember:
                for item_id in requested:
                    row=self.conn.execute("SELECT source,session,ref,project,kind,text,role,ts FROM records WHERE id=?",(item_id,)).fetchone()
                    if row:
                        from .source_identity import source_content_anchor,source_deletion_anchors
                        direct=dict(row);content=source_content_anchor(direct)
                        if content:
                            self.conn.execute("INSERT OR IGNORE INTO deleted_source_anchors VALUES(?)",(content,))
                            self.conn.executemany("INSERT OR IGNORE INTO deleted_source_event_anchors_v8 VALUES(?)",
                                ((a,) for a in source_deletion_anchors(direct,writing=True) if a!=content))
                        self.conn.execute("INSERT OR IGNORE INTO deleted_items VALUES(?)",(_fingerprint(row["source"],row["session"],row["ref"] or _scope(row["project"]),row["kind"],row["text"]),))
            self.conn.execute("CREATE TEMP TABLE IF NOT EXISTS removal_ids(id INTEGER PRIMARY KEY)")
            self.conn.execute("DELETE FROM removal_ids")
            self.conn.executemany("INSERT OR IGNORE INTO removal_ids SELECT id FROM records WHERE id=?",[(i,) for i in requested])
            # An older restored manual draft might still carry a legacy FK.
            # Detach only when the original restored quarantine audit confirms
            # that exact parent, never for arbitrary source-derived children.
            candidates=self.conn.execute("""WITH RECURSIVE family(id) AS
                (SELECT id FROM removal_ids UNION SELECT r.id FROM records r JOIN family f ON r.parent_id=f.id)
                SELECT r.* FROM records r JOIN family f ON r.id=f.id
                WHERE r.source='manual' AND r.ref LIKE 'quarantine:%' AND r.parent_id IS NOT NULL
                  AND r.id NOT IN (SELECT id FROM removal_ids)""").fetchall()
            if candidates:
                from .trust_upgrade import restored_origin_parent
                for item in candidates:
                    if restored_origin_parent(self,item["id"])!=item["parent_id"]:continue
                    data=json.dumps([item["source"],item["session"],item["ts"],_scope(item["project"]),item["role"],item["text"],item["ref"],item["kind"],None,item["branch"],item["platform"],item["file"],item["git"]],ensure_ascii=False)
                    self.conn.execute("UPDATE records SET parent_id=NULL,digest=? WHERE id=?",(hashlib.sha256(data.encode()).hexdigest(),item["id"]))
            self.conn.execute("""WITH RECURSIVE descendants(id) AS
                (SELECT id FROM removal_ids UNION SELECT r.id FROM records r JOIN descendants d ON r.parent_id=d.id)
                INSERT OR IGNORE INTO removal_ids SELECT id FROM descendants""")
            count=self.conn.execute("SELECT count(*) FROM removal_ids").fetchone()[0]
            if not count: return 0
            self.conn.execute("DELETE FROM memory_fts WHERE rowid IN (SELECT id FROM removal_ids)")
            self.conn.execute("DELETE FROM records WHERE id IN (SELECT id FROM removal_ids)")
            self.conn.execute("DELETE FROM removal_ids")
            self.conn.execute("INSERT INTO memory_fts(memory_fts) VALUES('optimize')")
        # One scrub/checkpoint for the entire operation, no per-row VACUUM.
        self.conn.execute("VACUUM")
        self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        return count
    @staticmethod
    def _visibility_flags(filters):
        history=bool(filters.get("include_history"))
        failed=history or bool(filters.get("include_failed") or filters.get("kind")=="failure" or filters.get("failures_only") or "failure" in (filters.get("kinds") or []) or filters.get("grade")=="F" or filters.get("status")=="failed")
        archived=history or bool(filters.get("include_archived") or filters.get("grade")=="Archived" or filters.get("status")=="archived")
        invalidated=history or bool(filters.get("include_invalidated") or filters.get("status")=="invalidated")
        return history,failed,archived,invalidated
    def _scope_field(self,field,as_of=None):
        assert field in ("branch","platform","file","git","mentioned_files","scope_provenance")
        if as_of is None:return "r."+field
        stamp=float(_ts(as_of))
        if not math.isfinite(stamp):raise ValueError("invalid as_of")
        return ("COALESCE((SELECT json_extract(h.metadata,'$.old_scope."+field+"') FROM history h "
                "WHERE h.record_id=r.id AND h.action IN ('scope_changed','scope_observed') AND h.ts>"+repr(stamp)+
                " ORDER BY h.ts,h.id LIMIT 1),r."+field+")")

    def _scope_ref_guard(self,alias,as_of=None):
        assert alias=="x"
        upper=""
        if as_of is not None:
            stamp=float(_ts(as_of))
            if not math.isfinite(stamp):raise ValueError("invalid as_of")
            upper=" AND h.ts<="+repr(stamp)
        return (" AND x.checked_at>=COALESCE((SELECT max(h.ts) FROM history h "
                "WHERE h.record_id=x.record_id AND h.action='scope_changed'"+upper+"),0)")

    def _link_schema(self):
        return {"record_id","sha","file","checked_at","evidence_kind","reference_kind"} <= {r[1] for r in self.conn.execute("PRAGMA table_info(refs)")}
    def _ref_source(self,as_of):
        # Current reads keep the original indexed query. Direct Engine readers
        # of an old database also work before the service upgrades its schema.
        if as_of is None:return "refs"
        has_history=self.conn.execute("SELECT 1 FROM sqlite_master WHERE type='view' AND name='ref_observations_v8'").fetchone()
        return "ref_observations_v8" if has_history else "refs"
    def _linked_clause(self,field,value,as_of=None):
        if not self._link_schema():return "0",[]
        op="replace(x.file,char(92),'/')=?" if field=="file" else "lower(x.sha)=?"
        q="EXISTS(SELECT 1 FROM "+self._ref_source(as_of)+" x WHERE x.record_id=r.id AND x.checked_at>0 AND x.reference_kind IN ('explicit','mentioned') AND x.evidence_kind "+("='git_change'" if field=="file" else "IN ('git_change','commit_reference_only')")+" AND "+op
        args=[str(value).replace("\\","/") if field=="file" else str(value).casefold()]
        if as_of is not None:q+=" AND x.checked_at<=?";args.append(_ts(as_of))
        q+=self._scope_ref_guard("x",as_of)
        return q+")",args
    def _resolve_sha(self,value,project,as_of):
        prefix=str(value).lower()
        if not re.fullmatch(r"[0-9a-f]{7,64}",prefix):return None
        args=[];scope=""
        if project:scope=" AND r.project_key=?";args=[_scope(project)]
        if as_of is not None:scope+=" AND r.ts<=?";args.append(_ts(as_of))
        found=set()
        for row in self.conn.execute("SELECT "+self._scope_field("git",as_of)+" FROM records r WHERE "+self._scope_field("scope_provenance",as_of)+"='explicit'"+scope,args):
            found.update(v.lower() for v in row[0].split() if re.fullmatch(r"[0-9a-fA-F]{7,64}",v) and v.lower().startswith(prefix))
        if self._link_schema():
            q="SELECT DISTINCT lower(x.sha) FROM "+self._ref_source(as_of)+" x JOIN records r ON r.id=x.record_id WHERE x.checked_at>0 AND x.reference_kind IN ('explicit','mentioned') AND x.evidence_kind IN ('git_change','commit_reference_only') AND lower(x.sha) LIKE ?"+scope
            pa=[prefix+"%",*args]
            if as_of is not None:q+=" AND x.checked_at<=?";pa.append(_ts(as_of))
            q+=self._scope_ref_guard("x",as_of)
            found.update(r[0] for r in self.conn.execute(q,pa))
        # If a historical abbreviated event matches a known full SHA, it is not
        # independent evidence of another commit. Otherwise ambiguous prefixes fail closed.
        full={v for v in found if not any(w!=v and w.startswith(v) for w in found)}
        return next(iter(full)) if len(full)==1 else None
    def _association(self,d,filters,scope_cache=None):
        # A SHA prefix has project- and time-dependent ambiguity. Cache only
        # within this result materialization, never between calls or writes.
        # An unscoped search can encounter multiple projects independently.
        def lookup_git(value):
            key=(str(value),d["project"],filters.get("as_of"))
            if scope_cache is None:return self._resolve_sha(*key)
            if key not in scope_cache:scope_cache[key]=self._resolve_sha(*key)
            return scope_cache[key]
        val=filters.get("file") or filters.get("path")
        git=filters.get("git") or filters.get("commit")
        if val and git:
            sha=lookup_git(git)
            if sha and self._link_schema():
                q="SELECT 1 FROM "+self._ref_source(filters.get("as_of"))+" x WHERE x.record_id=? AND x.checked_at>0 AND x.evidence_kind='git_change' AND x.reference_kind IN ('explicit','mentioned') AND lower(x.sha)=? AND replace(x.file,char(92),'/')=?"
                args=[d["id"],sha,str(val).replace("\\","/")]
                if filters.get("as_of") is not None:q+=" AND x.checked_at<=?";args.append(_ts(filters["as_of"]))
                q+=self._scope_ref_guard("x",filters.get("as_of"))
                if self.conn.execute(q,args).fetchone():
                    d["association"]="commit_link";d["causal_claim"]=False;return
            d["association"]="event";d["causal_claim"]=False;return
        for field,value in (("file",val),("git",git)):
            if value:
                if field=="git":value=lookup_git(value)
                if value:
                    q,args=self._linked_clause(field,value,filters.get("as_of"))
                    if self.conn.execute("SELECT 1 FROM records r WHERE r.id=? AND "+q,(d["id"],*args)).fetchone():
                        d["association"]="commit_link";d["causal_claim"]=False;return
        if val:d["association"]="event" if d.get("scope_provenance")=="explicit" and _file_has(d["file"],val) else "mention"
    def _filter_plan(self,project,filters):
        clauses=[];params=[]
        if project:
            clauses.append("r.project_key=?");params.append(_scope(project))
        if not filters.get("include_history") and (filters.get("require_scoped") or filters.get("verified_only") or project):
            clauses.append("(r.source NOT IN ('codex','claude','workbuddy','qoder') OR r.project_key GLOB '*@"+"[0-9a-f]"*12+"')")
        for f in ("source","session","kind","grade","status"):
            if f=="kind" and filters.get("kind")=="failure":continue
            if filters.get("as_of") is not None and f in ("grade","status"):continue
            if filters.get(f) is not None:
                clauses.append("r."+f+"=?");params.append(filters[f])
        if (filters.get("kind")=="failure" or filters.get("failures_only")) and filters.get("as_of") is None:
            clauses.append("(r.kind='failure' OR r.grade='F' OR r.status='failed')")
        if filters.get("kinds"):
            kinds=list(filters["kinds"])
            if "failure" in kinds:
                if filters.get("as_of") is None:
                    clauses.append("(r.kind IN ("+",".join("?" for _ in kinds)+") OR r.grade='F' OR r.status='failed')");params.extend(kinds)
            else:
                clauses.append("r.kind IN ("+",".join("?" for _ in kinds)+")");params.extend(kinds)
        as_of=filters.get("as_of")
        upper=min(_ts(filters["before"]),_ts(as_of)) if filters.get("before") is not None and as_of is not None else filters.get("before",as_of)
        if upper is not None:clauses.append("r.ts<=?");params.append(_ts(upper))
        if filters.get("after") is not None:clauses.append("r.ts>=?");params.append(_ts(filters["after"]))
        prov=self._scope_field("scope_provenance",as_of)
        event_file=self._scope_field("file",as_of)
        event_git=self._scope_field("git",as_of)
        event_mentions=self._scope_field("mentioned_files",as_of)
        for f in ("branch","platform"):
            if filters.get(f):
                clauses.append("("+prov+"='explicit' AND lower("+self._scope_field(f,as_of)+")=?)")
                params.append(str(filters[f]).casefold())
        file_value=filters.get("file") or filters.get("path")
        git_value=filters.get("git") or filters.get("commit")
        if file_value and not git_value:
            link,la=self._linked_clause("file",file_value,as_of)
            if filters.get("strict_scope") or filters.get("verified_only"):
                clauses.append("(("+prov+"='explicit' AND scope_file("+event_file+",?)=1) OR "+link+")");params.extend([file_value,*la])
            else:
                clauses.append("(scope_file("+event_file+",?)=1 OR scope_file("+event_mentions+",?)=1 OR "+link+")");params.extend([file_value,file_value,*la])
        if git_value:
            sha=self._resolve_sha(git_value,project,as_of)
            if sha is None:clauses.append("0")
            else:
                link,la=self._linked_clause("git",sha,as_of)
                if file_value:
                    if self._link_schema():
                        link="EXISTS(SELECT 1 FROM "+self._ref_source(as_of)+" x WHERE x.record_id=r.id AND x.checked_at>0 AND x.evidence_kind='git_change' AND x.reference_kind IN ('explicit','mentioned') AND lower(x.sha)=? AND replace(x.file,char(92),'/')=?"
                        la=[sha,str(file_value).replace("\\","/")]
                        if as_of is not None:link+=" AND x.checked_at<=?";la.append(_ts(as_of))
                        link+=self._scope_ref_guard("x",as_of)+")"
                    else:link="0";la=[]
                    clauses.append("(("+prov+"='explicit' AND scope_git("+event_git+",?)=1 AND scope_file("+event_file+",?)=1) OR "+link+")");params.extend([sha,file_value,*la])
                else:
                    clauses.append("(("+prov+"='explicit' AND scope_git("+event_git+",?)=1) OR "+link+")");params.extend([sha,*la])
        history,failed,archived,invalidated=self._visibility_flags(filters)
        if as_of is None:
            if filters.get("verified_only"):clauses.append("r.grade IN ('A','B') AND r.status='active'")
            if not history:
                blocked=[]
                if not failed:blocked.append("(status='failed' OR grade='F' OR kind='failure')")
                # An explicit failure search still cannot bypass archive or correction.
                if not archived:blocked.append("(status='archived' OR grade='Archived')")
                if not invalidated:blocked.append("status='invalidated'")
                causes=["legacy"]
                if not failed:causes.append("failure")
                if not invalidated:causes.append("correction")
                if not archived:causes.append("archive")
                blocked.append("id IN (SELECT record_id FROM suppression WHERE until IS NULL AND cause IN ("+",".join("'"+a+"'" for a in causes)+"))")
                parent_causes=[cause for enabled,cause in ((archived,"archive_parent"),(failed,"failure_parent"),(invalidated,"correction_parent")) if not enabled]
                if parent_causes:
                    clauses.append("r.id NOT IN (SELECT record_id FROM suppression WHERE until IS NULL AND cause IN ("+",".join("'"+c+"'" for c in parent_causes)+"))")
                if "failure" in (filters.get("kinds") or []) and not filters.get("include_failed"):
                    clauses.append("(r.grade='F' OR r.status='failed' OR r.kind='failure' OR r.id NOT IN (WITH RECURSIVE fb(id) AS (SELECT id FROM records WHERE status='failed' OR grade='F' OR kind='failure' OR id IN (SELECT record_id FROM suppression WHERE until IS NULL AND cause='failure') UNION SELECT r2.id FROM records r2 JOIN fb ON r2.parent_id=fb.id) SELECT id FROM fb))")
                clauses.append("r.id NOT IN (WITH RECURSIVE blocked(id) AS (SELECT id FROM records WHERE "+" OR ".join(blocked)+" UNION SELECT r2.id FROM records r2 JOIN blocked b ON r2.parent_id=b.id) SELECT id FROM blocked)")
        return clauses,params
    def _effective(self,row,as_of,cache):
        d=self._row(row)
        if d is None:return None
        id=d["id"]
        if id in cache:return {**cache[id],**({"features":d["features"]} if "features" in d else {}),**({"rank":d["rank"]} if "rank" in d else {})}
        if as_of is not None:
            stamp=_ts(as_of)
            if d["ts"]>stamp:return None
            if d["revised_at"]>stamp:
                h=self.conn.execute("SELECT ts,grade,action,evidence,reason,metadata FROM history WHERE record_id=? AND ts<=? ORDER BY ts DESC,id DESC LIMIT 1",(id,stamp)).fetchone()
                if not h:return None
                d["grade"]=h["grade"];d["evidence"]=h["evidence"];d["reason"]=h["reason"]
                d["status"]="archived" if h["action"]=="archive" else ("invalidated" if h["action"]=="invalidated" else ("failed" if h["grade"]=="F" else ("active" if h["action"]=="verify" or d["kind"]=="record" else "proposed")))
                if h["action"] in ("scope_changed","scope_observed"):
                    try:d["status"]=json.loads(h["metadata"]).get("current_status",d["status"])
                    except (TypeError,ValueError):pass
                d["revised_at"]=h["ts"] if h["action"]!="ingest" else 0
                d["valid_until"]=None
            future=self.conn.execute("SELECT metadata FROM history WHERE record_id=? AND action IN ('scope_changed','scope_observed') AND ts>? ORDER BY ts,id LIMIT 1",(id,stamp)).fetchone()
            if future:
                try:
                    change=json.loads(future[0])
                    previous=change.get("old_scope",{})
                    if change.get("old_scope_unproven"):d["historical_scope_unproven"]=True
                    for field in ("branch","platform","file","git","mentioned_files","scope_provenance"):
                        if field in previous:d[field]=previous[field]
                except (TypeError,ValueError):pass
        if as_of is not None and d.get("snapshot_observed_at") is not None and d["snapshot_observed_at"]>_ts(as_of):
            d["branch_snapshot"]=d["git_snapshot"]=d["snapshot_scope"]=""
            d["snapshot_observed_at"]=None
        cache[id]=dict(d)
        return d
    def _effective_visible(self,row,filters,cache,scope_cache=None):
        as_of=filters.get("as_of")
        d=self._effective(row,as_of,cache)
        if d is None:return None
        if (filters.get("kind")=="failure" or filters.get("failures_only")) and not (d["kind"]=="failure" or d["grade"]=="F" or d["status"]=="failed"):return None
        if filters.get("kinds") and d["kind"] not in filters["kinds"] and not ("failure" in filters["kinds"] and (d["grade"]=="F" or d["status"]=="failed")):return None
        if filters.get("grade") is not None and d["grade"]!=filters["grade"]:return None
        if filters.get("status") is not None and d["status"]!=filters["status"]:return None
        if filters.get("verified_only") and (d["grade"] not in ("A","B") or d["status"]!="active"):return None
        if filters.get("verified_only") and d.get("historical_scope_unproven") and any(filters.get(k) for k in ("branch","platform","file","path","git","commit")):return None
        file_value=filters.get("file") or filters.get("path")
        if file_value or filters.get("git") or filters.get("commit"):self._association(d,filters,scope_cache)
        if as_of is None:return d
        history,failed,archived,invalidated=self._visibility_flags(filters)
        if history:return d
        if "failure" in (filters.get("kinds") or []) and not filters.get("include_failed") and not (d["grade"]=="F" or d["status"]=="failed" or d["kind"]=="failure"):failed=False
        ancestor=d;seen=set();stamp=_ts(as_of)
        while ancestor is not None:
            id=ancestor["id"]
            if id in seen:return None
            seen.add(id)
            if not failed and (ancestor["status"]=="failed" or ancestor["grade"]=="F" or ancestor["kind"]=="failure"):return None
            if not archived and (ancestor["status"]=="archived" or ancestor["grade"]=="Archived"):return None
            if not invalidated and ancestor["status"]=="invalidated":return None
            causes=["legacy"]
            if not failed:causes.append("failure")
            if not invalidated:causes.append("correction")
            if not archived:causes.append("archive")
            if id==d["id"]:
                if not archived:causes.append("archive_parent")
                if not failed:causes.append("failure_parent")
                if not invalidated:causes.append("correction_parent")
            if self.conn.execute("SELECT 1 FROM suppression WHERE record_id=? AND since<=? AND (until IS NULL OR until>?) AND cause IN ("+",".join("?" for _ in causes)+")",(id,stamp,stamp,*causes)).fetchone():return None
            parent=ancestor["parent_id"]
            if not parent:break
            ancestor=cache.get(parent)
            if ancestor is None:
                ancestor=self._effective(self.conn.execute("SELECT * FROM records WHERE id=?",(parent,)).fetchone(),stamp,cache)
                if ancestor is None:return None
        return d
    def active_records(self,project="",limit=None,**filters):
        """Shared lexical-free listing and lifecycle view; historical filters apply to as-of state."""
        if limit is not None and int(limit)<=0:return []
        clauses,params=self._filter_plan(project,filters)
        query="SELECT r.* FROM records r"+(" WHERE "+" AND ".join(clauses) if clauses else "")+" ORDER BY r.ts DESC,r.id DESC"
        if limit is not None and filters.get("as_of") is None:
            query+=" LIMIT ?";params.append(max(0,int(limit)))
        cache={};scope_cache={};output=[]
        for row in self.conn.execute(query,params):
            # Current-state filters are already enforced by SQL; do not cache or
            # copy every current row twice. Temporal reads need full state replay.
            if filters.get("as_of") is None:
                d=self._row(row)
                value=filters.get("file") or filters.get("path")
                if value or filters.get("git") or filters.get("commit"):self._association(d,filters,scope_cache)
            else:d=self._effective_visible(row,filters,cache,scope_cache)
            if d is not None:output.append(d)
            if limit is not None and len(output)>=limit:break
        return output
    def _known_root_file(self,value,project,as_of):
        """Recognize arbitrary extensionless names from source metadata, not prose.
        Project/time-restricted evidence establishes intent; the full query
        (including commit, lifecycle and verification) still decides visibility.
        """
        # Exact stored locators also establish intent for Git file names with
        # spaces, brackets, plus signs and extensionless subdirectories.
        value=str(value).strip().replace(chr(92),"/")
        if not value or len(value)>4096 or value.startswith("/") or any(q in value for q in ('"', "\r", "\n", "\x00", ":", "?", "*", "<", ">", "|")):return False
        if any(part in ("",".","..") for part in value.split("/")):return False
        scope=" AND r.project_key=?" if project else ""
        args=[_scope(project)] if project else []
        if as_of is not None:scope+=" AND r.ts<=?";args.append(_ts(as_of))
        if self._link_schema():
            stamp=" AND x.checked_at<=?" if as_of is not None else ""
            if self.conn.execute("SELECT 1 FROM "+self._ref_source(as_of)+" x JOIN records r ON r.id=x.record_id WHERE replace(x.file,char(92),'/')=? AND x.checked_at>0 AND x.evidence_kind='git_change' AND x.reference_kind IN ('explicit','mentioned')"+scope+stamp+self._scope_ref_guard("x",as_of)+" LIMIT 1",
                                 [value,*args,*([_ts(as_of)] if stamp else [])]).fetchone():return True
        f,m=self._scope_field("file",as_of),self._scope_field("mentioned_files",as_of)
        # Historical scope may deliberately differ from current fields. Never
        # prefilter history, nor dotted queries, with this current-row index.
        lookup=("SELECT 1 FROM records r INDEXED BY root_file_candidates_v8 WHERE "+_ROOT_FILE_CANDIDATES
                if as_of is None and "." not in value else "SELECT 1 FROM records r WHERE ("+f+"<>'' OR "+m+"<>'')")
        return self.conn.execute(lookup+scope+
                                 " AND ((instr(lower("+f+"),lower(?))>0 AND scope_file("+f+",?)) OR (instr(lower("+m+"),lower(?))>0 AND scope_file("+m+",?))) LIMIT 1",
                                 [*args,value,value,value,value]).fetchone() is not None

    def search(self,query,project="",limit=5,**filters):
        if not isinstance(query,str) or not query.strip() or not _safe(query): return []
        limit=max(0,min(int(limit),100))
        if not limit: return []
        value=query.strip()
        file_value=filters.get("file") or filters.get("path")
        git_value=filters.get("git") or filters.get("commit")
        version=_VERSION_QUERY.fullmatch(value)
        sha_query=re.fullmatch(r"[0-9a-fA-F]{7,64}",value)
        query_file=_query_is_path(value) or (not version and not sha_query and self._known_root_file(value,project,filters.get("as_of")))
        if query_file:
            if file_value and _key(value)!=_key(file_value):return []
            if not file_value:file_value=value;filters={**filters,"file":value}
        if not git_value and re.fullmatch(r"[0-9a-fA-F]{7,64}",value):git_value=value;filters={**filters,"git":value}
        same_git=False
        if git_value and re.fullmatch(r"[0-9a-fA-F]{7,64}",value):
            # A standalone SHA query represents a commit evidence key, not a
            # textual substring. Resolve both inputs independently in the same
            # project/time scope: ambiguous or different keys do not match.
            query_sha=self._resolve_sha(value,project,filters.get("as_of"))
            filter_sha=self._resolve_sha(git_value,project,filters.get("as_of"))
            if not query_sha or not filter_sha or query_sha!=filter_sha:return []
            same_git=True
        if (file_value and (_key(value)==_key(file_value) or value.casefold()==Path(str(file_value).replace("\\","/")).stem.casefold())) or same_git:
            return [{**r,"score":1.0,"match_type":"scope","search_mode":"keyword"} for r in self.active_records(project,limit,**filters)]
        mode=str(filters.get("mode",filters.get("search_mode","hybrid"))).casefold()
        if mode not in {"hybrid","keyword"}: raise ValueError("mode must be hybrid or keyword")
        terms=_tokens(value) if version else _match_tokens(query)
        if mode=="keyword": terms=[t for t in terms if not t.startswith("concept_")]
        if not terms: return []
        # FTS5 OR query uses only internally extracted/quoted terms.
        match=" OR ".join('"'+t.replace('"','""')+'"' for t in terms[:512])
        clauses,params=self._filter_plan(project,filters)
        clause=["memory_fts MATCH ?",*clauses];params=[match,*params]
        if version:
            # Indexed tokens supply candidates; punctuation and component order
            # must still occur in the source text (e.g. 3.27.1, not 1.27.3).
            clause.append("(lower(' '||r.text||' ') GLOB ? OR lower(' '||r.text||' ') GLOB ?)")
            term=value.casefold()
            params.extend(("*[^0-9.]"+term+"[^0-9.]*","*[^0-9.]"+term+".[^0-9]*"))
        as_of=filters.get("as_of")
        where_sql=" FROM memory_fts CROSS JOIN records r ON r.id=memory_fts.rowid WHERE "+" AND ".join(clause)
        # Broad queries: FTS shortlist before expensive Python reranking. When all
        # matching records fit the original 5,000 cap, retain every candidate and
        # skip BM25 calculation altogether; exact hybrid scores/order are unchanged.
        # Historical candidates cannot be shortlisted by a future grade/status.
        # For current reads, fetch only fields required for scoring; complete row
        # materialization happens once for top-K.
        projection=("SELECT r.id,r.ts,r.project,r.session,r.text,r.grade,memory_fts.tokens AS features" if as_of is None else "SELECT r.*,memory_fts.tokens AS features")
        if as_of is not None:
            candidates=self.conn.execute(projection+where_sql,params);count=0
        elif self.conn.execute("SELECT count(*) FROM records").fetchone()[0]<=10000:
            # Common-sized stores can eliminate a redundant match/visibility scan.
            # If the cap overflows, discard the probe and run the usual shortlist.
            candidates=self.conn.execute(projection+where_sql+" LIMIT 5001",params).fetchall()
            count=len(candidates)
        else:
            count=self.conn.execute("SELECT count(*)"+where_sql,params).fetchone()[0]
            if count<=5000:candidates=self.conn.execute(projection+where_sql,params)
        if count>5000:
            shortlist=max(512,min(5000,limit*64))
            # Broad candidate set: bound the expensive full score stage. Promote
            # exact phrase, complete lexical coverage via FTS AND, grade, recency.
            # Use two inexpensive shortlists instead of materializing BM25 over
            # every posting. All narrower queries keep their original exact order.
            rank_sql=" ORDER BY (instr(lower(r.text),?)>0) DESC, CASE r.grade WHEN 'A' THEN 3 WHEN 'B' THEN 2 WHEN 'C' THEN 1 ELSE 0 END DESC, length(r.text) ASC, r.ts DESC,r.id ASC LIMIT ?"
            broad=self.conn.execute(projection+where_sql+rank_sql,[*params,query.casefold().strip(),shortlist]).fetchall()
            lexical=[t for t in terms if not t.startswith("concept_")]
            lexical_set=set(lexical)
            if len(lexical)>1 and not (len(broad)>=limit and all(lexical_set.issubset(r["features"].split()) for r in broad)):
                and_match=" AND ".join('"'+t.replace('"','""')+'"' for t in lexical[:512])
                exact_set=self.conn.execute(projection+where_sql+rank_sql,[and_match,*params[1:],query.casefold().strip(),shortlist]).fetchall()
                candidates=list({r["id"]:r for r in [*broad,*exact_set]}.values())
            else:
                candidates=broad
        qset=set(terms);concept_set={t for t in qset if t.startswith("concept_")}
        query_lower=query.casefold().strip();qsize=len(qset)
        bonuses={"A":.10,"B":.08,"C":.03,"D":0,"F":0,"Archived":0}
        scored=[];cache={};scope_cache={}
        for row in candidates:
            d=row if as_of is None else self._effective_visible(row,filters,cache,scope_cache)
            if d is None:continue
            dt=set(d["features"].split())
            common=qset&dt
            if not common:continue
            concepts=len(common&concept_set);lexical=len(common)-concepts
            coverage=(lexical+concepts*0.8)/qsize
            cosine=(lexical+concepts*0.7)/math.sqrt(max(1,qsize*len(dt)))
            exact=query_lower in d["text"].casefold()
            score=round(0.7*coverage+0.3*cosine+(.25 if exact else 0)+bonuses[d["grade"]],6)
            scored.append((score,d["ts"],d["id"],d,"exact" if exact else ("lexical" if lexical else "concept")))
        scored.sort(key=lambda v:(-v[0],-v[1],v[2]))
        chosen=[];seen=set()
        for score,ts,id,d,match_type in scored:
            key=(_key(d["project"]),d["session"],d["text"].strip(),ts)
            if key in seen:continue
            seen.add(key);chosen.append((score,id,d,match_type))
            if len(chosen)>=limit:break
        if as_of is None and chosen:
            ids=[v[1] for v in chosen]
            full={r["id"]:self._row(r) for r in self.conn.execute("SELECT * FROM records WHERE id IN ("+",".join("?" for _ in ids)+")",ids)}
        else:full={}
        result=[]
        for score,id,d,match_type in chosen:
            result_row=full.get(id) if as_of is None else d
            if result_row is None:continue
            result_row.pop("features",None);result_row.pop("rank",None)
            value=filters.get("file") or filters.get("path")
            if value or filters.get("git") or filters.get("commit"):self._association(result_row,filters,scope_cache)
            result_row.update(score=score,match_type=match_type,search_mode=mode)
            result.append(result_row)
        return result
    def link(self,src,dst,label="related"):
        left,right=self.get(src),self.get(dst)
        if not left or not right: raise KeyError("unknown record")
        if left.get("scope_state")=="unresolved_legacy" or right.get("scope_state")=="unresolved_legacy":raise ValueError("link requires resolved project scope")
        if _key(left["project"])!=_key(right["project"]): raise ValueError("cross-project link")
        if not _safe(label): raise ValueError("excluded label")
        with self.conn: self.conn.execute("INSERT OR IGNORE INTO relations VALUES(?,?,?)",(src,dst,label))
        return True
    def related(self,id,limit=5,include_history=False):
        row=self.get(id)
        if not row:return []
        limit=max(0,min(int(limit),100))
        if not limit:return []
        filters={"include_history":bool(include_history)}
        clauses,args=self._filter_plan(row["project"],filters)
        q="""SELECT DISTINCT r.* FROM records r WHERE r.id IN
             (SELECT CASE WHEN src=? THEN dst ELSE src END FROM relations WHERE src=? OR dst=?)"""
        if clauses:q+=" AND "+" AND ".join(clauses)
        q+=" ORDER BY r.ts DESC,r.id DESC LIMIT ?"
        connected=[self._row(r) for r in self.conn.execute(q,(id,id,id,*args,limit))]
        ids={id,*[r["id"] for r in connected]}
        connected.extend(r for r in self.search(row["text"],row["project"],limit=min(100,limit+len(ids)),**filters) if r["id"] not in ids)
        return connected[:limit]
    def has_manual_history(self,id):
        """Retain actual human decisions when an automatic source disappears."""
        retained=[]
        if self.conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='facts'").fetchone():
            retained.append("""EXISTS(SELECT 1 FROM facts x WHERE x.record_id=r.id
               AND x.name IN ('root_cause','implemented','tests_passed','device_verified','committed','released','recurred')
               AND x.value IN ('yes','no','unknown') AND x.at>0 AND trim(coalesce(x.evidence,''))!='')""")
        if self._link_schema():
            retained.append("""EXISTS(SELECT 1 FROM refs x WHERE x.record_id=r.id AND x.checked_at>0
              AND x.evidence_kind IN ('git_change','commit_reference_only') AND x.reference_kind IN ('explicit','mentioned'))""")
        return bool(self.conn.execute("""WITH RECURSIVE family(id) AS
          (SELECT ? UNION SELECT r.id FROM records r JOIN family f ON r.parent_id=f.id)
          SELECT 1 FROM family f JOIN records r ON r.id=f.id WHERE r.grade IN ('A','B')
          OR EXISTS(SELECT 1 FROM history h WHERE h.record_id=r.id AND (
            h.action IN ('verify','invalidated','quarantine_restore') OR
            (h.action='archive' AND h.reason!='Source changed or no longer reproducible; prior verification preserved'
             AND NOT (json_valid(h.metadata) AND coalesce(json_extract(h.metadata,'$.automatic'),0)=1))
          ))
          OR EXISTS(SELECT 1 FROM suppression s WHERE s.record_id=r.id AND s.cause IN ('failure','correction','archive','archive_parent','failure_parent','correction_parent','legacy'))
          """+(" OR "+" OR ".join(retained) if retained else "")+" LIMIT 1",(id,)).fetchone())
    def has_verified_history(self,id):
        """Protect human-verified evidence on genuine source withdrawal."""
        return bool(self.conn.execute("""WITH RECURSIVE family(id) AS
          (SELECT ? UNION SELECT r.id FROM records r JOIN family f ON r.parent_id=f.id)
          SELECT 1 FROM records r JOIN family f ON r.id=f.id WHERE r.grade IN ('A','B')
          OR EXISTS(SELECT 1 FROM history h WHERE h.record_id=r.id AND h.action='verify' AND
            (h.grade IN ('A','B') OR (json_valid(h.metadata) AND json_extract(h.metadata,'$.user_confirmed')=1))) LIMIT 1""",(id,)).fetchone())
    def stats(self):
        def grouped(col):
            return {r[0]:r[1] for r in self.conn.execute("SELECT "+col+",count(*) FROM records GROUP BY "+col)}
        return {"total":self.conn.execute("SELECT count(*) FROM records").fetchone()[0],
                "by_kind":grouped("kind"),"by_grade":grouped("grade"),"by_status":grouped("status"),
                "by_source":grouped("source"),"by_project":grouped("project"),
                "index":"SQLite FTS5 + CJK ngram + sparse offline concept vocabulary (non-neural)"}
