"""Local privacy migration preserving safe projections, never duplicating secrets.

The v2 removal audit is historical only; this migration cannot restore records
already deleted by that release. Quarantine contains exclusively sanitized
projections and is intentionally outside records/FTS. Original secrets are not
retained, encrypted or otherwise; re-check the original read-only source if
necessary. No automatic restore or upgrade of trust is permitted.
"""
import json
import hashlib
import time
from collections import defaultdict

LEGACY_KEY = "privacy_review_2"
PREVIOUS_KEY = "privacy_review_3"
ROUND4_KEY = "privacy_review_4"
ROUND5_KEY = "privacy_review_5"
ROUND6_KEY = "privacy_review_6"
ROUND7_KEY = "privacy_review_7"
KEY = "privacy_review_8"
REDACTED = "[redacted]"
_TABLE_LINKS = {
    "history": ("record_id",), "facts": ("record_id",), "refs": ("record_id",), "ref_checks_v8": ("record_id",),
    "feedback_log": ("item_id",), "relations": ("src", "dst"),
    "suppression": ("record_id", "trigger_id"),
}
_JSON_FIELDS = {("history", "metadata"), ("snapshots", "data"), ("app_kv", "value")}


def _secret(value, validation=None):
    from .privacy import is_private_value
    return is_private_value(value,_family=validation)

def _load_json(value):
    try:
        return json.loads(value)
    except (ValueError, TypeError):
        return value


def _encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _redact(value, validation=None):
    """Return secret-free projection and count; no credential-bearing keys."""
    if type(value) in (int,float,bool,type(None)):return value,0
    if not _secret(value,validation):
        return value, 0
    if isinstance(value, str):
        from .privacy import contains_secret, is_sensitive_metadata, deidentify
        if not contains_secret(value) and not is_sensitive_metadata(value):
            replacement = deidentify(value)
            if replacement != value and not _secret(replacement,validation):
                return replacement, 1
    if isinstance(value, dict):
        out, total = {}, 0
        for k, v in value.items():
            if _secret(k,validation) or _secret({k: "fixture-value"},validation):
                total += 1
                continue
            clean, count = _redact(v,validation)
            out[k] = clean
            total += count
        if not _secret(out,validation):
            return out, max(1, total)
    elif isinstance(value, list):
        entries = [_redact(v,validation) for v in value]
        out = [v for v, _ in entries]
        if not _secret(out,validation):
            return out, max(1, sum(n for _, n in entries))
    return REDACTED, 1


def _projection(table, row):
    # Share exact safe string validation only within this row's migration.
    # Every structured field is still checked in its new mapping context.
    from .privacy import _validation_sets, is_private_value
    validation=_validation_sets()
    out, fields = {}, []
    restricted_role = table == "records" and str(row.get("role") or "").casefold() in {"system","developer"}
    # Plain SQLite rows can prove that the existing output is already the
    # unchanged safe projection in one mapping walk. For encoded JSON fields
    # the parsed structure also needs its independent credential-field check.
    # Never use this shortcut for custom/nested row values or restricted roles.
    if not restricted_role and type(row) is dict:
        seen, fields_proved = validation
        for key,value in row.items():
            if type(key) is not str or type(value) not in (str,int,float,bool,type(None)):
                break
            # Only skip the outer context check for field names proved by the
            # current detector rules. Unknown keys use the exact mapping check.
            if key not in seen or key not in fields_proved:
                if is_private_value({key:value},_family=validation):
                    break
            elif type(value) is str and value not in seen:
                if is_private_value(value,_family=validation):
                    break
            if (table,key) in _JSON_FIELDS and is_private_value(_load_json(value),_family=validation):
                break
        else:
            return dict(row), []
        # Any failure retains the original projection order and row-local
        # validation state from before the shortcut, including custom values.
        validation=_validation_sets()
    for key, value in dict(row).items():
        if restricted_role and key in {"text","evidence","reason","role"}:
            out[key] = REDACTED
            fields.append(key)
            continue
        parsed = _load_json(value) if (table, key) in _JSON_FIELDS else value
        clean, count = _redact(parsed,validation)
        if count:
            fields.append(key)
            if (table, key) in _JSON_FIELDS:
                clean = _encoded(clean)
        else:
            clean = value
        out[key] = clean
    # Guard against newly formed key-value patterns after individual redaction.
    if _secret(out,validation):
        for k in list(out):
            if _secret({k: out[k]},validation):
                out[k] = REDACTED
                if k not in fields:
                    fields.append(k)
        if _secret(out,validation):
            raise ValueError("unsafe quarantine projection")
    return out, fields


def _tables(c):
    return {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _rows(c, table):
    return [dict(r) for r in c.execute("SELECT * FROM " + table)]


def _schema(c):
    c.execute("""CREATE TABLE IF NOT EXISTS privacy_quarantine(
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL,
      original_id INTEGER, at REAL NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
      redacted_count INTEGER NOT NULL, payload TEXT NOT NULL, identity_fingerprint TEXT)""")
    if "identity_fingerprint" not in {r[1] for r in c.execute("PRAGMA table_info(privacy_quarantine)")}:
        c.execute("ALTER TABLE privacy_quarantine ADD COLUMN identity_fingerprint TEXT")
        c.execute("UPDATE privacy_quarantine SET identity_fingerprint=json_extract(payload,'$.identity_fingerprint') WHERE entity='record'")
    c.execute("CREATE INDEX IF NOT EXISTS privacy_fingerprint ON privacy_quarantine(identity_fingerprint)")
    c.execute("CREATE TABLE IF NOT EXISTS privacy_source_tombstones(kind TEXT, anchor TEXT, scope TEXT, PRIMARY KEY(kind,anchor,scope))")


def projection_blocked(engine, fingerprint):
    """Reject exact original source projection while a quarantine draft exists."""
    c = engine.conn
    import sqlite3
    try:
        return c.execute("SELECT 1 FROM privacy_quarantine WHERE identity_fingerprint=? LIMIT 1",
                         (fingerprint,)).fetchone() is not None
    except sqlite3.OperationalError as exc:
        if "no such table" in str(exc):
            return False
        if "no such column" not in str(exc):
            raise
        return c.execute("SELECT 1 FROM privacy_quarantine WHERE json_extract(payload,'$.identity_fingerprint')=? LIMIT 1",
                         (fingerprint,)).fetchone() is not None


def _source_scope(value):
    return str(value or "").strip().casefold()


def _compatible_scope(a, b):
    if a == b:
        return True
    if "@" in a and "@" in b:
        return False
    return bool(a and b and a.rsplit("@", 1)[0] == b.rsplit("@", 1)[0])


def _content_key(row):
    try:
        return (str(row.get("source") or ""), str(row.get("session") or ""),
                str(row.get("role") or "").casefold(), float(row.get("ts")),
                hashlib.sha256(str(row.get("text") or "").encode()).hexdigest())
    except (TypeError, ValueError):
        return None


def _anchor(value):
    return hashlib.sha256(_encoded(value).encode()).hexdigest()


def _record_layer(row, kind=None, parent_id=None):
    return "derived:" + str(kind or row.get("kind") or "record") if (
        parent_id is not None or row.get("parent_id") is not None) else "root"


def _source_anchors(row):
    source, session, ref = (row.get(k) for k in ("source","session","ref"))
    project = _source_scope(row.get("project"))
    if not source or not session or REDACTED in {source,session}:
        return
    layer = _record_layer(row)
    try:
        ts = float(row.get("ts"))
    except (TypeError, ValueError):
        return
    role = str(row.get("role") or "").casefold()
    content = row.get("text")
    if content and content != REDACTED:
        key = _content_key(row)
        if key:
            yield "content_v5", _anchor((layer,key)), project
        if source == "claude":
            from .source_identity import claude_content_only
            if key and claude_content_only(row):
                # A known old offset/history ref does not prove a primary
                # UUID after input moves. Hold that exact timed projection;
                # unlike a mirror, different-time primaries stay independent.
                yield "claude_untyped_v8", _anchor(("claude_untyped_v8",layer,key)), project
            yield "claude_mirror_v6", _anchor((layer,source,session,role,hashlib.sha256(str(content).encode()).hexdigest())), project
        if ref and ref != REDACTED:
            yield "ref_v5", _anchor((layer,source,session,ref,role,ts,hashlib.sha256(str(content).encode()).hexdigest())), project
    elif ref and ref != REDACTED:
        # Exact time/role anchor only where original body cannot be retained.
        yield "redacted_ref_v5", _anchor((layer,source,session,ref,role,ts)), project


def source_projection_index(engine):
    """Opaque record-layer anchors; never block a root for a derived lesson."""
    return connection_projection_index(engine.conn)


def connection_projection_index(c):
    refs, contents = defaultdict(set), defaultdict(set)
    if "privacy_quarantine" not in _tables(c):
        return refs, contents
    for raw, in c.execute("SELECT payload FROM privacy_quarantine WHERE entity='record'"):
        payload = _load_json(raw)
        if not isinstance(payload, dict):
            continue
        for kind, anchor, project in _source_anchors(payload.get("record", {})):
            (contents if kind in {"content_v5","claude_mirror_v6","claude_untyped_v8"} else refs)[anchor].add(project)
    if "privacy_source_tombstones" in _tables(c):
        for kind, anchor, project in c.execute("SELECT kind,anchor,scope FROM privacy_source_tombstones WHERE kind IN ('ref_v5','redacted_ref_v5','content_v5','claude_mirror_v6','claude_untyped_v8')"):
            (contents if kind in {"content_v5","claude_mirror_v6","claude_untyped_v8"} else refs)[anchor].add(project)
    return refs, contents


def record_projection_blocked(engine, row, kind=None, parent_id=None, index=None):
    index = index if index is not None else source_projection_index(engine)
    return projection_matches_index(row,index,kind,parent_id)


def projection_matches_index(row, index, kind=None, parent_id=None):
    refs, contents = index
    if not refs and not contents:return False
    source, session = row.get("source"), row.get("session")
    project = _source_scope(row.get("project"))
    layer = _record_layer(row, kind, parent_id)
    try:
        ts = float(row.get("ts"))
    except (TypeError, ValueError):
        return False
    role = str(row.get("role") or "").casefold()
    digest = hashlib.sha256(str(row.get("text") or "").encode()).hexdigest()
    for ref in (row.get("ref"),row.get("legacy_ref")):
        if not ref:
            continue
        keys = (_anchor((layer,source,session,ref,role,ts,digest)),
                _anchor((layer,source,session,ref,role,ts)))
        if any(old in {"",REDACTED} or _compatible_scope(project,old)
               for key in keys for old in refs.get(key,())):
            return True
    if source == "claude":
        from .source_identity import claude_content_only
        if not claude_content_only(row):
            # Distinct native events may share the entire safe text and exact
            # timestamp. A quarantine applies to the proven ref above, not all
            # such primary events. History-only mirrors have no such proof.
            unknown = _anchor(("claude_untyped_v8",layer,_content_key(row)))
            return any(_compatible_scope(project,old) for old in contents.get(unknown,()))
        mirror = _anchor((layer,source,session,role,digest))
        if any(_compatible_scope(project,old) for old in contents.get(mirror,())):
            return True
    key = _content_key(row)
    return bool(key and any(_compatible_scope(project,old) for old in contents.get(_anchor((layer,key)),())))


def source_projection_blocked(engine, row, index=None):
    """Service raw source gate; derived entries cannot mask their parent."""
    return record_projection_blocked(engine,row,kind="record",parent_id=None,index=index)

def _put_quarantine(c, entity, original_id, payload, redacted_count):
    if _secret(payload):
        raise ValueError("unsafe quarantine projection")
    c.execute("INSERT INTO privacy_quarantine(entity,original_id,at,redacted_count,payload,identity_fingerprint) VALUES(?,?,?,?,?,?)",
              (entity, original_id, time.time(), redacted_count, _encoded(payload), payload.get("identity_fingerprint")))


def _rebuild_fts(c):
    from .engine import _tokens
    c.execute("DELETE FROM memory_fts")
    cols = {r[1] for r in c.execute("PRAGMA table_info(records)")}
    names = [n for n in ("text", "branch", "platform", "file", "git", "mentioned_files") if n in cols]
    for row in c.execute("SELECT id," + ",".join(names) + " FROM records"):
        c.execute("INSERT INTO memory_fts(rowid,tokens) VALUES(?,?)",
                  (row[0], " ".join(_tokens(" ".join(str(v or "") for v in row[1:])))))
    c.execute("INSERT INTO memory_fts(memory_fts) VALUES('optimize')")


def scrub_legacy(engine):
    """Atomically isolate sensitive legacy data; legitimate records unchanged.

    The marker is committed with the isolation, not before it. Secure deletion
    is enabled by Engine; after commit, optimize/VACUUM/checkpoint scrub SQLite
    logical storage. Physical media/backup remnants are outside this guarantee.
    """
    c = engine.conn
    c.execute("PRAGMA secure_delete=ON")
    quick = c.execute("SELECT value FROM app_kv WHERE key=?", (KEY,)).fetchone()
    if quick:
        complete = _load_json(quick[0])
        if isinstance(complete, dict) and not complete.get("cleanup_pending"):
            if "identity_fingerprint" in {r[1] for r in c.execute("PRAGMA table_info(privacy_quarantine)")}:
                return complete
    # Serialize the marker check, full scan, isolation and marker write against
    # concurrent UI/CLI opens. A competing opener rechecks KEY after locking.
    c.execute("BEGIN IMMEDIATE")
    try:
        audit = _migrate_locked(c)
        from .origin_decisions import backfill,repair_unbound_automatic_scope
        backfill(engine)
        repair_unbound_automatic_scope(engine)
        c.commit()
    except BaseException:
        c.rollback()
        raise
    if audit.get("cleanup_pending"):
        # Another connection may have already compacted; repeated compaction is
        # safe, but a busy connection must not turn committed isolation into a
        # false failure. Pending remains durable for the next open to retry.
        import sqlite3
        try:
            fresh = _load_json(c.execute("SELECT value FROM app_kv WHERE key=?", (KEY,)).fetchone()[0])
            if fresh.get("cleanup_pending"):
                c.execute("VACUUM")
                checkpoint = c.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
                if not checkpoint or checkpoint[0] == 0:
                    fresh["cleanup_pending"] = False
                    with c:
                        c.execute("UPDATE app_kv SET value=? WHERE key=?", (_encoded(fresh), KEY))
            audit = fresh
        except sqlite3.OperationalError:
            pass
    return audit

def _migrate_locked(c):
    _schema(c)
    prior = c.execute("SELECT value FROM app_kv WHERE key=?", (KEY,)).fetchone()
    if prior:
        return _load_json(prior[0])
    legacy = c.execute("SELECT value FROM app_kv WHERE key=?", (LEGACY_KEY,)).fetchone()
    history_audit = _load_json(legacy[0]) if legacy else {}
    if not isinstance(history_audit, dict):
        history_audit = {}
    audit = {"legacy_removed_unsafe": int(history_audit.get("removed_unsafe", 0) or 0),
             "legacy_removed_snapshots": int(history_audit.get("removed_snapshots", 0) or 0),
             "legacy_restored": 0, "quarantined_records": 0, "quarantined_snapshots": 0,
             "quarantined_other": 0}
    existing = _tables(c)
    # Previously quarantined safe projections may contain newly recognized
    # metadata envelopes. Re-redact in place without changing their review state.
    audit["re_redacted_drafts"] = 0
    audit["legacy_restored_detached"] = 0
    from .engine import _scope, _key, RULES
    import re
    for q in _rows(c, "privacy_quarantine"):
        if q["entity"] != "record" or q["state"] != "restored":
            continue
        payload = _load_json(q["payload"])
        original = payload.get("record", {}) if isinstance(payload, dict) else {}
        live = c.execute("SELECT * FROM records WHERE id=?", (q["original_id"],)).fetchone()
        if live is None or not original:
            continue
        live = dict(live)
        already_manual = live["source"] == "manual" and live["ref"] == "quarantine:" + str(q["id"])
        if not already_manual and any(live.get(k) != original.get(k) for k in ("source","session","ref","project")):
            continue  # Never detach an unrelated id.
        was_parent = live.get("parent_id")
        live.update(source="manual",session="manual",ref="quarantine:"+str(q["id"]),parent_id=None)
        if was_parent is not None:
            audit["legacy_restored_reindexed"] = audit.get("legacy_restored_reindexed",0)+1
        changed_text = live.get("text") != original.get("text")
        if changed_text:
            restore_at = c.execute("SELECT min(ts) FROM history WHERE record_id=? AND action='quarantine_restore'",(live["id"],)).fetchone()[0]
            if restore_at is not None:
                live["ts"] = max(float(live["ts"]),float(restore_at))
                live["revised_at"] = max(float(live.get("revised_at") or 0),float(restore_at))
            for key in ("file","git","mentioned_files","branch","platform","branch_snapshot","git_snapshot","snapshot_scope","snapshot_observed_at"):
                if key in live:
                    live[key] = None if key == "snapshot_observed_at" else ""
            # Delete only exact stale copies of the old proof. A subsequent
            # user's corrected fact/history is independent and must survive.
            for entry in payload.get("attached",[]):
                table, old_row = entry.get("table"),entry.get("row",{})
                if table not in {"facts","refs","ref_checks_v8","history","feedback_log"} or entry.get("redacted_fields"):
                    continue
                cols = {r[1] for r in c.execute("PRAGMA table_info("+table+")")}
                match = {k:v for k,v in old_row.items() if k in cols}
                if match:
                    c.execute("DELETE FROM "+table+" WHERE "+" AND ".join(k+" IS ?" for k in match),tuple(match.values()))
            later = c.execute("SELECT 1 FROM history WHERE record_id=? AND action='verify' AND ts>? LIMIT 1",(live["id"],restore_at or 0)).fetchone()
            if not later and live["status"] not in {"archived","invalidated"}:
                if live["kind"] == "failure" or re.search(RULES[0][1],live["text"],re.I) or live["grade"] == "F":
                    live.update(grade="F",status="failed",evidence="")
                else:
                    live.update(grade="C",evidence="")
                    if live["status"] in {"active","proposed"}:
                        live["status"]="proposed"
            audit["legacy_restored_reindexed"] = audit.get("legacy_restored_reindexed",0)+1
        restore_event = c.execute("SELECT min(ts) FROM history WHERE record_id=? AND action='quarantine_restore'",(live["id"],)).fetchone()[0]
        later_trust = c.execute("SELECT 1 FROM history WHERE record_id=? AND action='verify' AND ts>? LIMIT 1",(live["id"],restore_event or 0)).fetchone()
        if not later_trust and live["status"] not in {"archived","invalidated"} and (live["kind"] == "failure" or re.search(RULES[0][1],live["text"],re.I)):
            live.update(grade="F",status="failed",evidence="")
        if live["status"] == "archived" and original.get("parent_id") is not None:
            origin_parent = original["parent_id"]
            if c.execute("SELECT 1 FROM records WHERE id=?",(origin_parent,)).fetchone() and not c.execute("SELECT 1 FROM suppression WHERE record_id=? AND trigger_id=? AND cause='archive_parent' AND until IS NULL",(origin_parent,live["id"])).fetchone():
                stamp = c.execute("SELECT max(ts) FROM history WHERE record_id=? AND action='archive'",(live["id"],)).fetchone()[0] or live["revised_at"] or live["ts"]
                c.execute("INSERT OR IGNORE INTO suppression(record_id,trigger_id,since,until,cause) VALUES(?,?,?,NULL,'archive_parent')",(origin_parent,live["id"],stamp))
        identity = json.dumps([live["source"],live["session"],live["ts"],_scope(live["project"]),live["role"],live["text"],live["ref"],live["kind"],live.get("parent_id"),live["branch"],live["platform"],live["file"],live["git"]],ensure_ascii=False)
        live["digest"] = hashlib.sha256(identity.encode()).hexdigest()
        cols = [k for k in live if k != "id"]
        c.execute("UPDATE records SET "+",".join(k+"=?" for k in cols)+" WHERE id=?",
                  (*[live[k] for k in cols],live["id"]))
        audit["legacy_restored_detached"] += 1
    for draft in _rows(c, "privacy_quarantine"):
        payload = _load_json(draft["payload"])
        if not isinstance(payload, dict):
            continue
        count = 0
        if draft["entity"] == "record" and isinstance(payload.get("record"), dict):
            clean, fields = _projection("records", payload["record"])
            payload["record"] = clean
            payload["redacted_fields"] = sorted(set(payload.get("redacted_fields", ())) | set(fields))
            count += len(fields)
            for entry in payload.get("attached", []):
                if isinstance(entry.get("row"), dict):
                    clean, fields = _projection(entry["table"], entry["row"])
                    entry["row"] = clean
                    entry["redacted_fields"] = sorted(set(entry.get("redacted_fields", ())) | set(fields))
                    count += len(fields)
        elif isinstance(payload.get("row"), dict):
            table = "snapshots" if draft["entity"] == "snapshot" else draft["entity"]
            clean, fields = _projection(table, payload["row"])
            payload["row"] = clean
            payload["redacted_fields"] = sorted(set(payload.get("redacted_fields", ())) | set(fields))
            count += len(fields)
        if count or _secret(payload):
            if _secret(payload):
                payload, more = _redact(payload)
                count += more
            if not isinstance(payload, dict) or _secret(payload):
                raise ValueError("unsafe existing quarantine projection")
            c.execute("UPDATE privacy_quarantine SET payload=?,redacted_count=redacted_count+? WHERE id=?",
                      (_encoded(payload), count, draft["id"]))
            audit["re_redacted_drafts"] += 1
    # Email-only technical prose remains active after targeted de-identification;
    # restricted envelopes and credential-bearing fields continue to quarantine.
    from .privacy import deidentify, contains_identifier, contains_secret, is_sensitive_metadata
    from .projection_transitions import note_transition,note_prior_redactions
    audit["deidentified_records"] = 0
    for row in _rows(c,"records"):
        text = row["text"]
        if not contains_identifier(text) or contains_secret(text) or is_sensitive_metadata(text):
            continue
        new_text = deidentify(text)
        if contains_identifier(new_text):
            continue
        candidate = {**row,"text":new_text}
        projected, fields = _projection("records",candidate)
        if fields:
            continue
        identity = json.dumps([row["source"],row["session"],row["ts"],_scope(row["project"]),row["role"],new_text,row["ref"],row["kind"],row.get("parent_id"),row["branch"],row["platform"],row["file"],row["git"]],ensure_ascii=False)
        digest = hashlib.sha256(identity.encode()).hexdigest()
        if c.execute("SELECT 1 FROM records WHERE digest=? AND id!=?",(digest,row["id"])).fetchone():
            continue
        note_transition(c,row,candidate)
        c.execute("UPDATE records SET text=?,digest=? WHERE id=?",(new_text,digest,row["id"]))
        audit["deidentified_records"] += 1
    audit["held_prior_redacted_duplicates"] = note_prior_redactions(c)
    records = {r["id"]: r for r in _rows(c, "records")}
    projections = {}
    children = defaultdict(list)
    bad = set()
    for rid, row in records.items():
        projected, fields = _projection("records", row)
        projections[rid] = (projected, fields)
        if fields:
            bad.add(rid)
        if row.get("parent_id") is not None:
            children[row["parent_id"]].append(rid)
    attached = defaultdict(list)
    standalone = []
    for table, keys in _TABLE_LINKS.items():
        if table not in existing:
            continue
        for row in _rows(c, table):
            clean, fields = _projection(table, row)
            ids = {row.get(k) for k in keys} & records.keys()
            entry = {"table": table, "row": clean, "redacted_fields": fields}
            for rid in ids:
                attached[rid].append(entry)
            if fields:
                if ids:
                    bad.update(ids)
                else:
                    standalone.append((table, row, entry))
    # A derived child cannot keep a reference to an isolated parent.
    todo = list(bad)
    while todo:
        rid = todo.pop()
        for child in children[rid]:
            if child not in bad:
                bad.add(child)
                todo.append(child)
    # Remove the live projection only after a sanitized, restorable draft is
    # stored, in the same transaction. Never serialize the unredacted row.
    from .engine import _fingerprint, _scope
    for rid in sorted(bad):
        clean, fields = projections[rid]
        original = records[rid]
        # Preserve only the same opaque deletion identity used by Engine. This
        # lets an explicit discard suppress re-projection even when the actual
        # source fields were redacted, without retaining credential plaintext.
        fp = _fingerprint(original["source"], original["session"], original["ref"] or _scope(original["project"]), original["kind"], original["text"])
        payload = {"record": clean, "redacted_fields": fields,
                   "attached": attached.get(rid, []), "identity_fingerprint": fp}
        count = len(fields) + sum(len(e["redacted_fields"]) for e in payload["attached"])
        _put_quarantine(c, "record", rid, payload, count)
    if bad:
        c.execute("CREATE TEMP TABLE IF NOT EXISTS privacy_isolated_ids(id INTEGER PRIMARY KEY)")
        c.execute("DELETE FROM privacy_isolated_ids")
        c.executemany("INSERT INTO privacy_isolated_ids VALUES(?)", [(rid,) for rid in sorted(bad)])
        c.execute("DELETE FROM memory_fts WHERE rowid IN (SELECT id FROM privacy_isolated_ids)")
        c.execute("DELETE FROM records WHERE id IN (SELECT id FROM privacy_isolated_ids)")
        c.execute("DELETE FROM privacy_isolated_ids")
    audit["quarantined_records"] = len(bad)
    for table, row, entry in standalone:
        _put_quarantine(c, table, row.get("id"), entry, len(entry["redacted_fields"]))
        # Only feedback has no mandatory FK; malformed old orphan metadata
        # may exist on legacy stores with foreign_keys disabled.
        keys = _TABLE_LINKS[table]
        if row.get("id") is not None:
            c.execute("DELETE FROM " + table + " WHERE id=?", (row["id"],))
        else:
            condition = " AND ".join(k + " IS ?" for k in keys)
            c.execute("DELETE FROM " + table + " WHERE " + condition, tuple(row.get(k) for k in keys))
        audit["quarantined_other"] += 1
    if "snapshots" in existing:
        for row in _rows(c, "snapshots"):
            clean, fields = _projection("snapshots", row)
            if fields:
                _put_quarantine(c, "snapshot", row["id"], {"row": clean, "redacted_fields": fields}, len(fields))
                c.execute("DELETE FROM snapshots WHERE id=?", (row["id"],))
                audit["quarantined_snapshots"] += 1
    # Any unrelated settings are kept when safely redactable, not discarded.
    for table in ("app_kv", "deleted_refs", "deleted_items"):
        if table not in existing:
            continue
        for row in _rows(c, table):
            clean, fields = _projection(table, row)
            if not fields:
                continue
            _put_quarantine(c, table, None, {"row": clean, "redacted_fields": fields}, len(fields))
            key = next(iter(row))
            c.execute("DELETE FROM " + table + " WHERE " + key + "=?", (row[key],))
            if table == "app_kv" and "key" not in fields:
                c.execute("INSERT INTO app_kv(key,value) VALUES(?,?)", (clean["key"], clean["value"]))
            audit["quarantined_other"] += 1
    # Rebuild only when live records or stale/orphan index rows require it.
    orphan = c.execute("SELECT 1 FROM memory_fts f LEFT JOIN records r ON r.id=f.rowid WHERE r.id IS NULL LIMIT 1").fetchone()
    missing = c.execute("SELECT 1 FROM records r LEFT JOIN memory_fts f ON f.rowid=r.id WHERE f.rowid IS NULL LIMIT 1").fetchone()
    dirty = bool(audit["quarantined_records"] or audit["quarantined_snapshots"] or audit["quarantined_other"] or audit["re_redacted_drafts"] or audit.get("legacy_restored_reindexed") or audit["deidentified_records"] or orphan or missing)
    if audit["quarantined_records"] or audit.get("legacy_restored_reindexed") or audit["deidentified_records"] or orphan or missing:
        _rebuild_fts(c)
    audit["cleanup_pending"] = dirty
    c.execute("INSERT INTO app_kv(key,value) VALUES(?,?)", (KEY, _encoded(audit)))
    return audit


def quarantine_list(engine):
    c = engine.conn
    _schema(c)
    return [dict(r) for r in c.execute(
        "SELECT id,entity,original_id,at,state,redacted_count FROM privacy_quarantine ORDER BY id")]


def _quarantine_item(engine, quarantine_id):
    c = engine.conn
    row = c.execute("SELECT id,entity,original_id,state,payload FROM privacy_quarantine WHERE id=?",
                    (int(quarantine_id),)).fetchone()
    if row is None:
        return None
    result = dict(row)
    result["payload"] = _load_json(result["payload"])
    if _secret(result):
        raise ValueError("unsafe quarantine projection")
    return result


def quarantine_review(engine, quarantine_id):
    item = _quarantine_item(engine, quarantine_id)
    if item and isinstance(item["payload"], dict):
        # The internal deletion fingerprint is not part of user-facing review.
        item["payload"].pop("identity_fingerprint", None)
    return item


def _insert_row(c, table, row, ignore=False):
    columns = {r[1] for r in c.execute("PRAGMA table_info(" + table + ")")}
    values = {k: v for k, v in row.items() if k in columns}
    c.execute("INSERT " + ("OR IGNORE " if ignore else "") + "INTO " + table + "(" +
              ",".join(values) + ") VALUES(" + ",".join("?" for _ in values) + ")",
              tuple(values.values()))


def restored_origin_parent(engine, record_id):
    c = engine.conn
    if "privacy_quarantine" not in _tables(c):
        return None
    for qid,raw in c.execute("SELECT id,payload FROM privacy_quarantine WHERE entity='record' AND state='restored' AND original_id=?",(int(record_id),)):
        if not c.execute("SELECT 1 FROM records WHERE id=? AND source='manual' AND ref=?",(int(record_id),"quarantine:"+str(qid))).fetchone():
            continue
        payload = _load_json(raw)
        if isinstance(payload,dict):
            return payload.get("record",{}).get("parent_id")
    return None


def _scope_excluded(project, session, cfg):
    projects = {str(x).casefold() for x in cfg.get("exclude_projects", ())}
    sessions = {str(x).casefold() for x in cfg.get("exclude_sessions", ())}
    p, s = str(project or "").casefold(), str(session or "").casefold()
    if p == REDACTED or s == REDACTED:
        # Cannot establish exclusion compliance for a redacted scope.
        return bool(projects or sessions)
    base = p.rsplit("@", 1)[0]
    return p in projects or base in projects or (
        "@" not in p and p in {x.rsplit("@", 1)[0] for x in projects}) or s in sessions


def _scope_of(item):
    payload = item["payload"]
    if item["entity"] == "record":
        row = payload.get("record", {})
        return row.get("project"), row.get("session"), row.get("ref")
    if item["entity"] == "snapshot":
        row = payload.get("row", {})
        data = _load_json(row.get("data"))
        data = data if isinstance(data, dict) else {}
        return row.get("project"), data.get("session"), data.get("ref")
    row = payload.get("row", {})
    return row.get("project"), row.get("session"), row.get("ref")


def _current_cfg(c, supplied):
    row = c.execute("SELECT value FROM app_kv WHERE key=?", ("settings",)).fetchone()
    current = _load_json(row[0]) if row else {}
    if not isinstance(current, dict):
        current = {}
    return {k: list(set(current.get(k, ()) or ()) | set((supplied or {}).get(k, ()) or ()))
            for k in ("exclude_projects", "exclude_sessions")}


def _blocked(engine, item, cfg):
    project, session, ref = _scope_of(item)
    if _scope_excluded(project, session, cfg):
        return True
    c = engine.conn
    existing = _tables(c)
    if ref and ref != REDACTED and "deleted_refs" in existing:
        digest = hashlib.sha256(str(ref).encode()).hexdigest()
        if c.execute("SELECT 1 FROM deleted_refs WHERE ref=?", (digest,)).fetchone():
            return True
    if item["entity"] == "record" and "deleted_items" in existing:
        fingerprint = item["payload"].get("identity_fingerprint")
        if fingerprint and c.execute("SELECT 1 FROM deleted_items WHERE fingerprint=?", (fingerprint,)).fetchone():
            return True
        from .engine import _fingerprint, _scope
        row = item["payload"]["record"]
        # Fingerprint tombstones survive safe projection, but if the original
        # identity fields were redacted we cannot reconstruct them. Such items
        # are not automatically restored.
        fields = set(item["payload"].get("redacted_fields", ()))
        if not fields & {"source", "session", "ref", "kind", "text"}:
            fp = _fingerprint(row["source"], row["session"], row["ref"] or _scope(row["project"]), row["kind"], row["text"])
            if c.execute("SELECT 1 FROM deleted_items WHERE fingerprint=?", (fp,)).fetchone():
                return True
    return False


def purge_excluded(engine, cfg=None, original_ids=(), quarantine_ids=()):
    """Permanently discard explicitly deleted or now excluded projections."""
    c = engine.conn
    c.execute("BEGIN IMMEDIATE")
    try:
        result = _purge_locked(engine, cfg, original_ids, quarantine_ids)
        c.commit()
        return result
    except BaseException:
        c.rollback()
        raise


def _purge_locked(engine, cfg, original_ids, quarantine_ids):
    c = engine.conn
    cfg = _current_cfg(c, cfg)
    ids, qids = {int(i) for i in original_ids}, {int(i) for i in quarantine_ids}
    entries = [_quarantine_item(engine, e["id"]) for e in quarantine_list(engine)]
    explicit = set(ids)
    explicit.update(item["original_id"] for item in entries if item["entity"] == "record" and item["id"] in qids)
    changed = True
    while changed:
        changed = False
        for item in entries:
            if item["entity"] == "record" and item["payload"]["record"].get("parent_id") in explicit and item["original_id"] not in explicit:
                explicit.add(item["original_id"])
                changed = True
    changed = True
    while changed:
        changed = False
        for item in entries:
            payload = item["payload"]
            if item["entity"] == "record" and (
                item["original_id"] in ids or payload["record"].get("parent_id") in ids or
                item["id"] in qids or _blocked(engine, item, cfg)
            ):
                if item["original_id"] not in ids:
                    ids.add(item["original_id"])
                    changed = True
    remove = {item["id"] for item in entries if item["id"] in qids or
              (item["entity"] == "record" and item["original_id"] in ids) or
              _blocked(engine, item, cfg)}
    if remove:
        with c:
            restore_ids = [item["original_id"] for item in entries if item["id"] in remove and item["entity"] == "record" and item["state"] == "restored" and c.execute("SELECT 1 FROM records WHERE id=? AND source='manual' AND ref=?", (item["original_id"], "quarantine:" + str(item["id"]))).fetchone()]
            if restore_ids:
                c.execute("CREATE TEMP TABLE IF NOT EXISTS privacy_purge_ids(id INTEGER PRIMARY KEY)")
                c.execute("DELETE FROM privacy_purge_ids")
                c.executemany("INSERT INTO privacy_purge_ids VALUES(?)", [(i,) for i in restore_ids])
                c.execute("WITH RECURSIVE d(id) AS (SELECT id FROM privacy_purge_ids UNION SELECT r.id FROM records r JOIN d ON r.parent_id=d.id) INSERT OR IGNORE INTO privacy_purge_ids SELECT id FROM d")
                c.execute("DELETE FROM memory_fts WHERE rowid IN (SELECT id FROM privacy_purge_ids)")
                c.execute("DELETE FROM records WHERE id IN (SELECT id FROM privacy_purge_ids)")
                c.execute("DELETE FROM privacy_purge_ids")
                c.execute("INSERT INTO memory_fts(memory_fts) VALUES('optimize')")
            for item in entries:
                if item["entity"] == "record" and item["original_id"] in explicit:
                    fp = item["payload"].get("identity_fingerprint")
                    if fp:
                        c.execute("INSERT OR IGNORE INTO deleted_items(fingerprint) VALUES(?)", (fp,))
                    c.executemany("INSERT OR IGNORE INTO privacy_source_tombstones(kind,anchor,scope) VALUES(?,?,?)",
                                  list(_source_anchors(item["payload"]["record"])))
            c.executemany("DELETE FROM privacy_quarantine WHERE id=?", [(i,) for i in sorted(remove)])
        c.execute("VACUUM")
        c.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    return len(remove)


def restore_quarantine(engine, quarantine_id, reviewed=False, text=None, cfg=None):
    """Manual restoration of a reviewed safe draft only; no plaintext recovery."""
    if reviewed is not True:
        raise ValueError("explicit review confirmation required")
    c = engine.conn
    c.execute("BEGIN IMMEDIATE")
    try:
        result = _restore_locked(engine, quarantine_id, text, _current_cfg(c, cfg))
        c.commit()
        return result
    except BaseException:
        c.rollback()
        raise


def _restore_locked(engine, quarantine_id, text, cfg):
    from .engine import _scope, _key, _tokens, RULES
    import re
    c = engine.conn
    item = _quarantine_item(engine, quarantine_id)
    if not item or item["state"] != "pending" or item["entity"] not in {"record", "snapshot"}:
        raise ValueError("quarantine item is not restorable")
    if _blocked(engine, item, cfg or {}):
        raise ValueError("quarantine scope excluded or deleted")
    project, session, _ = _scope_of(item)
    if project == REDACTED or session == REDACTED:
        raise ValueError("unknown original scope; make a new reviewed proposal instead")
    payload = item["payload"]
    if text is not None:
        from .collect import sanitize
        if not isinstance(text, str) or not text.strip() or _secret(text):
            raise ValueError("unsafe replacement")
        # Human review provides technical context; use the same collection
        # redactor, including personal paths, links and private address rules.
        clean = sanitize("review " + text)
        if not clean.startswith("review ") or not clean[7:].strip():
            raise ValueError("replacement rejected by collection privacy policy")
        text = clean[7:].strip()
    with c:
        if item["entity"] == "snapshot":
            if text is not None:
                raise ValueError("replacement text applies to records only")
            row = dict(payload["row"])
            data = _load_json(row["data"])
            if not isinstance(data, dict) or row["project"] == REDACTED:
                raise ValueError("snapshot needs new safe evidence")
            if "data" in payload["redacted_fields"] or "project" in payload["redacted_fields"]:
                data.pop("evidence", None)
                data["grade"] = "C"
                data.pop("result", None)
            row["data"] = _encoded(data)
            _insert_row(c, "snapshots", row)
        else:
            row = dict(payload["record"])
            if text is None and row["text"] != REDACTED:
                from .collect import sanitize
                cleaned = sanitize("review " + row["text"])
                if not cleaned.startswith("review ") or not cleaned[7:].strip():
                    raise ValueError("existing正文 requires a safe replacement")
                if cleaned[7:].strip() != row["text"]:
                    text = cleaned[7:].strip()
            fields = set(payload["redacted_fields"])
            history_changed = any(e["table"] == "history" and e["redacted_fields"] for e in payload["attached"])
            truth_changed = bool(fields & {"text", "evidence", "reason", "grade", "status", "source", "session", "ref", "project"}) or history_changed or text is not None
            if row["kind"] not in {"record","bug","failure","rule","requirement","preference","environment","review","map"}:
                raise ValueError("record type requires a new reviewed proposal")
            if row["status"] not in {"active","proposed","failed","invalidated","archived"}:
                raise ValueError("record status requires a new reviewed proposal")
            if row["text"] == REDACTED and text is None:
                raise ValueError("redacted record requires safe replacement text")
            if text is not None:
                row["text"] = text
                row["ts"] = time.time()
                row["revised_at"] = row["ts"]
                for name in ("file","git","mentioned_files","branch","platform","branch_snapshot","git_snapshot","snapshot_scope"):
                    if name in row:
                        row[name] = ""
                if "snapshot_observed_at" in row:
                    row["snapshot_observed_at"] = None
                if "scope_provenance" in row:
                    row["scope_provenance"] = "manual"
            rid, parent = row["id"], row.get("parent_id")
            # Manual record is independent of source deletion. Parent remains
            # in the sanitized quarantine provenance, not a cascading FK.
            row["parent_id"] = None
            for entry in payload["attached"]:
                if entry["table"] == "suppression" and entry["row"].get("until") is None:
                    if entry["redacted_fields"]:
                        raise ValueError("incomplete suppression metadata; cannot restore")
                    # Durable suppression permits a missing trigger. Restore
                    # parent first without restoring the failure child or
                    # making the parent visible; the trigger remains pending.
            row.update(source="manual", session="manual", ref="quarantine:" + str(quarantine_id))
            if row["role"] == REDACTED:
                row["role"] = "user"
            if row["project"] == REDACTED:
                row["project"] = "unassigned"
            row["project_key"] = _key(row["project"])
            if truth_changed:
                if row["grade"] != "F" and row.get("status") != "failed":
                    row["grade"] = "C"
                else:
                    row["grade"], row["status"] = "F", "failed"
                if row.get("status") in {"active", "proposed"}:
                    row["status"] = "proposed"
                row["evidence"] = ""
            if row["status"] not in {"archived","invalidated"} and (row["kind"] == "failure" or re.search(RULES[0][1], row["text"], re.I)):
                row.update(grade="F",status="failed",evidence="")
            # Safe projections can restore the original digest when untouched;
            # replacements get a derived fingerprint, never a credential digest.
            identity = json.dumps([row["source"], row["session"], row["ts"], _scope(row["project"]),
                row["role"], row["text"], row["ref"], row["kind"], row.get("parent_id"),
                row["branch"], row["platform"], row["file"], row["git"]], ensure_ascii=False)
            row["digest"] = hashlib.sha256(identity.encode()).hexdigest()
            if _secret(row):
                raise ValueError("unsafe restored record")
            _insert_row(c, "records", row)
            for entry in payload["attached"]:
                table = entry["table"]
                attached = dict(entry["row"])
                if table not in _TABLE_LINKS:
                    continue
                if text is not None and table in {"history","facts","refs","ref_checks_v8","feedback_log"}:
                    continue
                if entry["redacted_fields"]:
                    # Keep the previous safe projection in quarantine for human
                    # audit, but do not reinsert incomplete evidence/metadata.
                    continue
                ids = [attached.get(k) for k in _TABLE_LINKS[table] if attached.get(k) is not None]
                if table == "suppression":
                    ids = [attached["record_id"]]
                if not all(c.execute("SELECT 1 FROM records WHERE id=?", (v,)).fetchone() for v in ids):
                    continue
                if table == "ref_checks_v8" and not c.execute("SELECT 1 FROM refs WHERE record_id=? AND sha=? AND file=?",
                        (attached["record_id"],attached["sha"],attached["file"])).fetchone():
                    continue  # An excluded/incomplete current reference cannot own historical proofs.
                if table == "history" and truth_changed and attached.get("grade") in {"A", "B"}:
                    continue
                _insert_row(c, table, attached, ignore=True)
            c.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason) VALUES(?,?,?,?,?,?,?)",
                      (rid, time.time(), "quarantine_restore", row["grade"], "", "", "reviewed safe projection"))
            content = " ".join(str(row.get(k) or "") for k in ("text", "branch", "platform", "file", "git", "mentioned_files"))
            c.execute("INSERT INTO memory_fts(rowid,tokens) VALUES(?,?)", (rid, " ".join(_tokens(content))))
        c.execute("UPDATE privacy_quarantine SET state='restored' WHERE id=?", (int(quarantine_id),))
        if item["entity"]=="record":
            from .origin_decisions import apply_record
            apply_record(engine,rid)
    return {"restored": True, "entity": item["entity"], "original_id": item["original_id"],
            "grade": row.get("grade"), "safe_projection_only": True}


def ensure_feedback_scope(engine):
    c=engine.conn
    if c.execute("SELECT 1 FROM app_kv WHERE key='feedback_scope_v2'").fetchone():return
    with c:
        if "project" not in {r[1] for r in c.execute("PRAGMA table_info(feedback_log)")}:
            c.execute("ALTER TABLE feedback_log ADD COLUMN project TEXT NOT NULL DEFAULT ''")
        c.execute("INSERT OR IGNORE INTO app_kv VALUES('feedback_scope_v2','true')")

















