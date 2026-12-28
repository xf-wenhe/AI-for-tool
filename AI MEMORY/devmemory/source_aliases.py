"""Keep prior row IDs and manual decisions when source coordinates become stable.

Only opaque locators are persisted. New/ambiguous messages never adopt a
different project's identity; no fuzzy corpus-wide text matching.
"""
import re
import json
import time

def prepare(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS source_ref_alias(stable_ref TEXT PRIMARY KEY, retained_ref TEXT NOT NULL)")
    conn.execute("CREATE INDEX IF NOT EXISTS source_ref_reverse ON source_ref_alias(retained_ref)")
    return dict(conn.execute("SELECT stable_ref,retained_ref FROM source_ref_alias"))

def _matching_rows(conn,row,mirror=False):
    from .source_identity import record_identity,source_content_anchor
    if mirror:
        sql="SELECT id,source,session,project,role,ts,text,ref,status FROM records WHERE kind='record' AND source=? AND session=? AND role=? AND project_key=? AND text=?"
        args=(row["source"],row["session"],row["role"],str(row["project"]).casefold(),row["text"])
        return [dict(v) for v in conn.execute(sql,args) if source_content_anchor(dict(v))==source_content_anchor(row)]
    sql="SELECT id,source,session,project,role,ts,text,ref,status FROM records WHERE kind='record' AND source=? AND session=? AND ts=? AND role=? AND project_key=? AND text=?"
    args=(row["source"],row["session"],row["ts"],row["role"],str(row["project"]).casefold(),row["text"])
    return [dict(v) for v in conn.execute(sql,args) if record_identity(dict(v))==record_identity(row)]

def reuse(conn, row, aliases, *, accept=None):
    stable=row.get("ref","");legacy=row.get("legacy_ref","");source=row.get("source","")
    if not re.fullmatch(re.escape(source)+":v2:[0-9a-f]{24}",stable) or not re.fullmatch(re.escape(source)+":[0-9a-f]{24}",legacy):
        return row
    # The native event outranks any untyped R5/R6 alias with the same key.
    if conn.execute("SELECT 1 FROM records WHERE kind='record' AND source=? AND session=? AND ref=? AND ts=? AND role=? AND project_key=? AND text=?",
                    (source,row["session"],stable,row["ts"],row["role"],str(row["project"]).casefold(),row["text"])).fetchone():
        return row
    from .projection_transitions import match_transition
    matched=match_transition(conn,row,accept=accept)
    if matched is not None:return matched
    from .source_identity import record_identity,stable_ref
    mirror=source=="claude" and row.get("_claude_history_mirror") is True
    if mirror:
        # Content-only equivalence is allowed ONLY for a genuine history.jsonl
        # projection and a unique retained primary, not another history entry.
        existing=[v for v in _matching_rows(conn,row,mirror=True) if v["ref"]!=stable_ref(v,"history")]
        if len(existing)==1 and (stable not in aliases or aliases[stable]==existing[0]["ref"]):
            old=existing[0]["ref"]
            retained={**row,"ref":old,"_retained_id":existing[0]["id"]}
            if accept is not None and not accept(retained):
                return {**row,"_projection_identity_held":True,"_projection_policy_held":True,"_projection_held_refs":[old]}
            conn.execute("INSERT OR IGNORE INTO source_ref_alias VALUES(?,?)",(stable,old))
            aliases[stable]=old
            return retained
    # Old untyped aliases can't identify a primary with a different v2 ref.
    # Legacy coordinates are adopted below, after complete identity validation.
    # Narrow via indexed (source,session), then check exact immutable components.
    candidates=conn.execute("""SELECT source,session,project,role,ts,text,ref FROM records
        WHERE kind='record' AND source=? AND session=? AND ts=? AND role=? AND project_key=? AND text=?
        AND ref NOT LIKE '%:v2:%'""",(source,row["session"],row["ts"],row["role"],str(row["project"]).casefold(),row["text"]))
    matches=[item["ref"] for item in candidates if record_identity(dict(item))==record_identity(row)]
    old=legacy if legacy in matches and matches.count(legacy)==1 else (matches[0] if len(matches)==1 else None)
    if old is None:
        # v3 may have already deleted the source at this still-known legacy locator.
        from .engine import _fingerprint
        fp=_fingerprint(source,row["session"],legacy,"record",row["text"])
        if conn.execute("SELECT 1 FROM deleted_items WHERE fingerprint=?",(fp,)).fetchone():
            old=legacy
    if old:
        conn.execute("INSERT OR IGNORE INTO source_ref_alias VALUES(?,?)",(stable,old))
        aliases[stable]=old
        return {**row,"ref":old}
    return row

def deleted_claude_mirror(conn, row):
    """Can a deleted original explain this unidentifiable history body?"""
    from .source_identity import source_content_anchor
    anchor = source_content_anchor(row)
    return bool(anchor and conn.execute(
        "SELECT 1 FROM deleted_source_anchors WHERE anchor=?", (anchor,)).fetchone())


def evidence_row(conn,row):
    if not row:return None
    if row.get("parent_id") is not None:
        parent=conn.execute("SELECT * FROM records WHERE id=?",(row["parent_id"],)).fetchone()
        if not parent:return None
        row=dict(parent)
    exists=conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='source_ref_alias'").fetchone()
    if exists:
        choices=[x[0] for x in conn.execute("SELECT stable_ref FROM source_ref_alias WHERE retained_ref=?",(row["ref"],))]
        # Keep the exact original identity/locator. The resolver can first
        # prove it again even after another Claude mirror has been observed.
        # A recorded alias is only a candidate, never evidence by itself.
        choices=[v for v in choices if re.fullmatch(re.escape(row["source"])+":v2:[0-9a-f]{24}",v)]
        if choices and row["source"]=="claude":
            from .source_identity import stable_ref
            candidates=[v for v in _matching_rows(conn,row,mirror=True) if v["ref"]!=stable_ref(v,"history")]
            # Reusing a once-unique mirror alias becomes ambiguous when an
            # independent primary enters the index. Exact/native proof still
            # takes precedence, including for those independent primary rows.
            if len(candidates)==1 and candidates[0]["id"]==row["id"] and not deleted_claude_mirror(conn,row):
                from .trust_upgrade import connection_projection_index, projection_matches_index
                # Absence from the active table isn't uniqueness if another
                # matching origin lives in quarantine/discard tombstones.
                mirror={**row,"_claude_history_mirror":True}
                if not projection_matches_index(mirror,connection_projection_index(conn),kind="record"):
                    row={**row,"_verified_mirror_refs":choices}
    from .projection_transitions import verified_projection_refs
    proven=verified_projection_refs(conn,row)
    return {**row,"_verified_projection_refs":proven} if proven else row

_GUARD_KEY="legacy_unlocated_delete_guard_v5"

def legacy_guard_setup(conn):
    """One-time v5 marker, before new deletions. No digest reversal or guesses."""
    row=conn.execute("SELECT value FROM app_kv WHERE key=?",(_GUARD_KEY,)).fetchone()
    if row:
        try:
            result=json.loads(row[0])
            if isinstance(result,dict) and "cutoff" in result:
                return result
        except (TypeError,ValueError):
            pass
    # Legacy digest carries no source scope. Even a manual deletion digest
    # cannot be distinguished. Preserve history conservatively, but never
    # suppress events after this fixed migration cutoff.
    n=conn.execute("SELECT COUNT(*) FROM deleted_items").fetchone()[0]
    result={"cutoff":int(time.time()) if n else None,"unlocated_deleted_fingerprints":n}
    conn.execute("INSERT OR REPLACE INTO app_kv(key,value) VALUES(?,?)",(_GUARD_KEY,json.dumps(result)))
    return result

def legacy_unmatched_hold(conn,row,aliases,guard):
    cutoff=guard.get("cutoff") if isinstance(guard,dict) else None
    if cutoff is None or row.get("kind","record")!="record" or row.get("source") not in ("codex","claude","workbuddy","qoder"):
        return False
    try:
        if float(row["ts"])>float(cutoff):
            return False
    except (KeyError,TypeError,ValueError):
        return True
    stable=row.get("ref","")
    if row.get("_retained_id") is not None:
        return False
    # The complete safe projection does not include the native ID. A different
    # stable ref with the same text/time is not proof of the same event.
    if any(v["ref"]==stable for v in _matching_rows(conn,row)):
        return False
    # A known deleted legacy offset is still recognized so the engine can
    # honor its precise tombstone. Untyped aliases alone cannot clear the hold.
    if re.fullmatch(re.escape(row["source"])+":[0-9a-f]{24}",stable):
        from .engine import _fingerprint
        fp=_fingerprint(row["source"],row["session"],stable,"record",row["text"])
        if conn.execute("SELECT 1 FROM deleted_items WHERE fingerprint=?",(fp,)).fetchone():
            return False
    from .source_identity import source_deletion_anchors
    anchors=source_deletion_anchors(row)
    exists=conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_source_anchors'").fetchone()
    from .source_identity import source_deletion_matches
    has_events=bool(conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_source_event_anchors_v8'").fetchone())
    if exists and source_deletion_matches(conn,anchors,row["source"],has_events):
        return False  # engine's known tombstone does the actual rejection
    return True



_LEGACY_MIRROR_GUARD="legacy_discard_mirror_scopes_v6"

def legacy_discard_mirror_setup(conn):
    """Capture only pre-v6 opaque discard scopes, before creating v6 tombstones.

    Old opaque digests cannot reveal whether a later mirror is the same deleted
    message. For a legacy affected scope, an unmatched Claude history-only
    projection cannot prove its origin. The primary event is still supported.
    This does not guess, reverse, recover or write any historical source text.
    """
    row=conn.execute("SELECT value FROM app_kv WHERE key=?",(_LEGACY_MIRROR_GUARD,)).fetchone()
    if row:return json.loads(row[0])
    exists=conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='privacy_source_tombstones'").fetchone()
    scopes=sorted({str(x[0] or "") for x in conn.execute("SELECT scope FROM privacy_source_tombstones WHERE kind IN ('ref_v5','redacted_ref_v5','content_v5','ref','content')")}) if exists else []
    conn.execute("INSERT INTO app_kv(key,value) VALUES(?,?)",(_LEGACY_MIRROR_GUARD,json.dumps(scopes)))
    return scopes

def legacy_discard_mirror_hold(conn,row,scopes):
    if not scopes or row.get("source")!="claude" or not row.get("_claude_history_mirror"):return False
    from .trust_upgrade import _source_scope,_compatible_scope,REDACTED
    scope=_source_scope(row.get("project"))
    if not any(old in ("",REDACTED) or _compatible_scope(scope,old) for old in scopes):return False
    if row.get("_retained_id") is not None:return False
    if any(v["ref"]==row.get("ref") for v in _matching_rows(conn,row)):return False
    return True
