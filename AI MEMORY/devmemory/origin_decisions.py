"""Durable lifecycle provenance. Only opaque exact event/claim keys are persisted."""
import hashlib
import json
import re

from .privacy import is_private_value


def setup(c):
    c.execute("""CREATE TABLE IF NOT EXISTS origin_decision(
        event_key TEXT NOT NULL, claim_key TEXT NOT NULL, root_claim INTEGER NOT NULL,
        trigger_id INTEGER NOT NULL, since REAL NOT NULL, until REAL, cause TEXT NOT NULL,
        PRIMARY KEY(event_key,trigger_id,since))""")
    if "mirror_scope" not in {r[1] for r in c.execute("PRAGMA table_info(origin_decision)")}:
        c.execute("ALTER TABLE origin_decision ADD COLUMN mirror_scope TEXT NOT NULL DEFAULT ''")
    c.execute("CREATE INDEX IF NOT EXISTS origin_mirror ON origin_decision(mirror_scope)")
    c.execute("CREATE INDEX IF NOT EXISTS origin_trigger ON origin_decision(trigger_id,until)")
    return bool(c.execute("SELECT 1 FROM origin_decision LIMIT 1").fetchone())


def _digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()


def _clause(value):
    return _digest(" ".join(value.split()))


def _original(c,r):
    if r["source"]!="manual":
        return r if r["source"]!="correction" else None
    m=re.fullmatch(r"quarantine:(\d+)",r["ref"])
    if not m or not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='privacy_quarantine'").fetchone():
        return None
    q=c.execute("""SELECT payload FROM privacy_quarantine
        WHERE id=? AND entity='record' AND state='restored' AND original_id=?""",(int(m[1]),r["id"])).fetchone()
    if q:
        try:
            original=json.loads(q[0])["record"]
            if isinstance(original,dict) and original.get("source") not in ("manual","correction"):
                return original
        except (TypeError,ValueError,KeyError):
            pass
    return None


def _event(r):
    if not r:return None
    try:
        parts=[r["source"],r["session"],r["project"].strip().casefold(),r["role"],r["ref"],float(r["ts"])]
        if any(v in ("","[redacted]") for v in parts[:5]) or is_private_value(parts) or not r["text"] or r["text"]=="[redacted]" or is_private_value(r["text"]):
            return None
        return _digest(parts)
    except (KeyError,TypeError,ValueError,AttributeError,IndexError):
        return None


def _root(r):
    return r["kind"]=="record" and r["parent_id"] is None

def _mirror_scope(r):
    if not r or r["source"]!="claude" or not _event(r):return ""
    return _digest(["claude-history-r7",r["session"],r["project"].strip().casefold(),r["role"]])


def _is_history_projection(c,r):
    """Only the actual stable history identity can broaden event matching."""
    from .source_identity import stable_ref
    primary=r if _root(r) else c.execute("SELECT * FROM records WHERE id=? AND kind='record'",(r["parent_id"],)).fetchone()
    return primary is not None and primary["source"]=="claude" and primary["ref"]==stable_ref(dict(primary),"history")


def _decisions(c,r,history=False):
    key=_event(r);scope=_mirror_scope(r)
    if history and scope:
        return c.execute("SELECT * FROM origin_decision WHERE event_key=? OR mirror_scope=?",(key,scope)).fetchall()
    return c.execute("SELECT * FROM origin_decision WHERE event_key=?",(key,)).fetchall()



def _matching(c,decision,original):
    """Whole source decisions cover all projections; clause decisions only the clause and its container."""
    if decision["root_claim"]:
        if _root(original):
            return _clause(original["text"])==decision["claim_key"]
        # A nonempty exact source reference identifies one version of this event.
        # If present, check the actual parent to avoid contamination on reused refs.
        parent=c.execute("SELECT text FROM records WHERE kind='record' AND id=?",(original["parent_id"],)).fetchone()
        return not parent or _clause(parent[0])==decision["claim_key"]
    if not _root(original):
        return _clause(original["text"])==decision["claim_key"]
    return any(_clause(part)==decision["claim_key"] for part in
               re.split(r"(?<=[。！？!?;；])|\n+",original["text"]) if part.strip())


def _apply(c,r,original,decision):
    if not _matching(c,decision,original):return
    cause=decision["cause"]
    if _root(original) and not decision["root_claim"]:cause+="_parent"
    c.execute("""INSERT OR IGNORE INTO suppression(record_id,trigger_id,since,until,cause)
        VALUES(?,?,?,?,?)""",(r["id"],decision["trigger_id"],decision["since"],decision["until"],cause))


def apply_record(e,id,history=False):
    c=e.conn
    if not e._has_origin_decisions:
        e._has_origin_decisions=bool(c.execute("SELECT 1 FROM origin_decision LIMIT 1").fetchone())
        if not e._has_origin_decisions:return
    r=c.execute("SELECT * FROM records WHERE id=?",(id,)).fetchone()
    if not r:return
    original=_original(c,r); key=_event(original)
    if not key:return
    for d in _decisions(c,original,history or _is_history_projection(c,original)):
        _apply(c,r,original,d)


def _repair_legacy_broad(c,r,original,d):
    """R4 attached reviewed drafts used blanket family F/correction suppression.

    Narrow only the exact interval from this proven reviewed draft. The
    historical judgment itself and all other causes/trigger intervals remain.
    """
    if d["cause"] not in ("failure","correction"):return
    parent_id=dict(original).get("parent_id") if original is not None else None
    if not parent_id:return
    parent=c.execute("SELECT * FROM records WHERE id=? AND kind='record'",(parent_id,)).fetchone()
    if parent is None or _event(parent)!=d["event_key"]:return
    targets=c.execute("""SELECT r.* FROM suppression s JOIN records r ON r.id=s.record_id
        WHERE s.trigger_id=? AND s.since=? AND s.cause=? AND r.id<>?""",
        (r["id"],d["since"],d["cause"],r["id"])).fetchall()
    for target in targets:
        target_original=_original(c,target)
        if _event(target_original)!=d["event_key"]:continue
        if target["id"]==parent_id:
            # Suppress the original container itself, not every descendant.
            c.execute("UPDATE suppression SET cause=? WHERE record_id=? AND trigger_id=? AND since=?",
                      (d["cause"]+"_parent",target["id"],r["id"],d["since"]))
        elif target_original["parent_id"]==parent_id and _clause(target_original["text"])!=d["claim_key"]:
            # A detached reviewed clause never owns an unrelated sibling.
            # For an old directly coupled family, retain conservative holds on
            # *unreviewed* siblings but not separate independently verified A/B.
            if r["source"]=="manual":
                c.execute("DELETE FROM suppression WHERE record_id=? AND trigger_id=? AND since=?",
                          (target["id"],r["id"],d["since"]))
            elif target["grade"] in ("A","B") and target["status"]=="active" and target["evidence"]:
                # Do not backdate a later independent verification. The
                # old interval was conservative until that review really
                # happened; only an already independently verified sibling
                # was wrongfully suppressed from its very start.
                prior=c.execute("""SELECT action,grade,evidence FROM history
                    WHERE record_id=? AND ts<=? ORDER BY ts DESC,id DESC LIMIT 1""",
                    (target["id"],d["since"])).fetchone()
                if prior and prior["grade"] in ("A","B") and prior["evidence"] and prior["action"] in ("verify","source_reappeared","scope_observed"):
                    c.execute("DELETE FROM suppression WHERE record_id=? AND trigger_id=? AND since=?",
                              (target["id"],r["id"],d["since"]))
                else:
                    reviewed=c.execute("""SELECT min(ts) FROM history WHERE record_id=?
                        AND ts>? AND action='verify' AND grade IN ('A','B') AND evidence<>''""",
                        (target["id"],d["since"])).fetchone()[0]
                    if reviewed is not None:
                        c.execute("""UPDATE suppression SET until=? WHERE record_id=? AND trigger_id=? AND since=?
                            AND (until IS NULL OR until>?)""",
                            (reviewed,target["id"],r["id"],d["since"],reviewed))


def remember(e,id,since,cause,until=None,repair_legacy=False):
    c=e.conn;r=c.execute("SELECT * FROM records WHERE id=?",(id,)).fetchone()
    if not r:return
    original=_original(c,r); key=_event(original)
    if not key:return
    root=_root(original)
    scope=_mirror_scope(original)
    c.execute("""INSERT OR IGNORE INTO origin_decision(event_key,claim_key,root_claim,trigger_id,since,until,cause,mirror_scope)
                VALUES(?,?,?,?,?,?,?,?)""",
              (key,_clause(original["text"]),int(root),id,since,until,cause,scope))
    if scope:
        c.execute("UPDATE origin_decision SET mirror_scope=? WHERE event_key=? AND trigger_id=? AND since=? AND mirror_scope=''",(scope,key,id,since))
    e._has_origin_decisions=True
    d=c.execute("SELECT * FROM origin_decision WHERE event_key=? AND trigger_id=? AND since=?",(key,id,since)).fetchone()
    if repair_legacy:
        _repair_legacy_broad(c,r,original,d)
    # Live source projections use the existing source identity index. Restored
    # projections are few, and require a matching reviewed quarantine row.
    candidates=c.execute("""SELECT * FROM records WHERE source=? AND session=? AND ref=? AND ts=?
        UNION ALL SELECT * FROM records WHERE source='manual' AND ref LIKE 'quarantine:%'""",
        (original["source"],original["session"],original["ref"],float(original["ts"]))).fetchall()
    if scope:
        candidates+=c.execute("""SELECT * FROM records WHERE source='claude' AND session=? AND project_key=? AND role=?
              AND ref<>?""",(original["session"],original["project"].strip().casefold(),original["role"],original["ref"])).fetchall()
    for other in candidates:
        ref=_original(c,other)
        if _event(ref)==key or (ref and scope and _mirror_scope(ref)==scope and _is_history_projection(c,ref)):
            _apply(c,other,ref,d)


def independent_verified_sibling(e, trigger_id, target_id):
    """A different clause with its own reviewed evidence is not in the bad claim."""
    c=e.conn
    trigger=c.execute("SELECT * FROM records WHERE id=?",(trigger_id,)).fetchone()
    target=c.execute("SELECT * FROM records WHERE id=?",(target_id,)).fetchone()
    if not trigger or not target or not target["parent_id"]:return False
    origin=_original(c,trigger);other=_original(c,target)
    origin=dict(origin) if origin else None;other=dict(other) if other else None
    return bool(origin and other and origin.get("parent_id") is not None
                and other.get("parent_id")==origin.get("parent_id")
                and _event(other) is not None and _event(other)==_event(origin)
                and _clause(other["text"])!=_clause(origin["text"]))


def release_independently_verified_sibling(e,id,now):
    """After a separate A/B review, close only proven unrelated blanket holds."""
    c=e.conn
    for hold in c.execute("SELECT trigger_id,since,cause FROM suppression WHERE record_id=? AND until IS NULL AND cause IN ('failure','correction')",(id,)).fetchall():
        if independent_verified_sibling(e,hold["trigger_id"],id):
            c.execute("UPDATE suppression SET until=? WHERE record_id=? AND trigger_id=? AND since=? AND cause=?",
                      (now,id,hold["trigger_id"],hold["since"],hold["cause"]))


def resume_observed_source(e,id,now):
    """Automatic withdrawal means unavailable, not a permanent human rejection."""
    c=e.conn;r=c.execute("SELECT * FROM records WHERE id=?",(id,)).fetchone()
    if not r or r["source"] in ("manual","correction") or not _root(r) or r["status"]!="archived":
        return
    events=c.execute("""SELECT * FROM history WHERE record_id=? ORDER BY ts DESC,id DESC LIMIT 2""",(id,)).fetchall()
    if len(events)!=2:return
    last,previous=events
    try:meta=json.loads(last["metadata"])
    except (ValueError,TypeError):return
    if last["action"]!="archive" or not isinstance(meta,dict) or meta.get("automatic") is not True:
        return
    if previous["action"] not in ("ingest","verify","source_reappeared","scope_changed","scope_observed") or previous["grade"] not in ("A","B","C","D","F"):
        return
    grade=previous["grade"]
    ev,reason=previous["evidence"],previous["reason"]
    new_metadata={"automatic":True}
    try:prev_metadata=json.loads(previous["metadata"] or "{}")
    except (ValueError,TypeError):prev_metadata={}
    binding=prev_metadata.get("verified_scope") if isinstance(prev_metadata,dict) else None
    if grade in ("A","B"):
        from .engine import _verification_scope
        current={k:r[k] for k in ("project_key","branch","platform","file","git","scope_provenance")}
        meaningful=any(current[k] for k in ("branch","platform","file","git"))
        valid=bool(isinstance(binding,dict) and set(current)<=set(binding)
                   and _verification_scope(binding)==_verification_scope(current))
        if meaningful and not valid:
            grade="C" if r["role"] in ("user","tool") else "D"
            ev="";reason="Older verification scope could not be proved; explicit review required"
            new_metadata["old_scope_unproven"]=True
        elif valid:new_metadata["verified_scope"]=binding
    c.execute("""UPDATE records SET grade=?,status=?,evidence=?,reason=?,valid_until=NULL,revised_at=? WHERE id=?""",
              (grade,"failed" if grade=="F" else "active",ev,reason,now,id))
    action="source_reappeared"
    if new_metadata.get("old_scope_unproven"):
        action="scope_changed"
        scope={k:r[k] for k in ("project","project_key","branch","platform","file","git","mentioned_files","scope_provenance")}
        new_metadata.update(old_scope=scope,new_scope=scope,current_status="active",previous_grade=previous["grade"])
    c.execute("""INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason,metadata)
                 VALUES(?,?,?,?,?,?,?,?)""",
              (id,now,action,grade,ev,previous["evidence_type"],reason,json.dumps(new_metadata)))


def repair_unbound_automatic_scope(e):
    """R7 automatic restores with no recorded scope cannot attest new files."""
    import time
    c=e.conn
    for row in c.execute("""SELECT * FROM records WHERE source IN ('codex','claude','workbuddy','qoder')
            AND grade IN ('A','B') AND status='active' AND (file<>'' OR git<>'' OR branch<>'' OR platform<>'')""").fetchall():
        h=c.execute("SELECT * FROM history WHERE record_id=? ORDER BY ts DESC,id DESC LIMIT 1",(row["id"],)).fetchone()
        if not h or h["action"]!="source_reappeared":continue
        try:metadata=json.loads(h["metadata"] or "{}")
        except (ValueError,TypeError):metadata={}
        if isinstance(metadata,dict) and metadata.get("verified_scope"):continue
        stamp=time.time();grade="C" if row["role"] in ("user","tool") else "D"
        status="active" if row["kind"]=="record" else "proposed"
        scope={k:row[k] for k in ("project","project_key","branch","platform","file","git","mentioned_files","scope_provenance")}
        reason="Historical automatic restore lacks verification scope; explicit review required"
        c.execute("UPDATE records SET grade=?,status=?,evidence='',reason=?,revised_at=? WHERE id=?",
                  (grade,status,reason,stamp,row["id"]))
        c.execute("INSERT INTO history(record_id,ts,action,grade,evidence,evidence_type,reason,metadata) VALUES(?,?,'scope_changed',?,?,?,?,?)",
                  (row["id"],stamp,grade,"","observation",reason,json.dumps({"old_scope":scope,"new_scope":scope,"current_status":status,"previous_grade":row["grade"],"old_scope_unproven":True,"automatic":True},ensure_ascii=False)))


def withdraw(e,id,now,restore):
    c=e.conn
    if restore:
        r=c.execute("SELECT * FROM records WHERE id=?",(id,)).fetchone()
        original=_original(c,r)
        for d in _decisions(c,original,original is not None and _is_history_projection(c,original)):
            if d["until"] is not None or c.execute("SELECT 1 FROM records WHERE id=?",(d["trigger_id"],)).fetchone():continue
            if original and _matching(c,d,original):
                c.execute("UPDATE origin_decision SET until=? WHERE trigger_id=? AND since=?",(now,d["trigger_id"],d["since"]))
                c.execute("UPDATE suppression SET until=? WHERE trigger_id=? AND since=? AND until IS NULL",(now,d["trigger_id"],d["since"]))
    c.execute("UPDATE origin_decision SET until=? WHERE trigger_id=? AND until IS NULL",(now,id))


def backfill(e):
    """Only replay dated human decisions with known provenance, never infer intent from grade."""
    c=e.conn
    ids=c.execute("""SELECT DISTINCT record_id FROM history WHERE action IN ('archive','invalidated')
                      OR (action='verify' AND grade='F')""").fetchall()
    for (id,) in ids:
        events=c.execute("""SELECT * FROM history WHERE record_id=? AND action IN ('archive','invalidated','verify')
                        ORDER BY ts,id""",(id,)).fetchall()
        for i,h in enumerate(events):
            cause={"invalidated":"correction","archive":"archive"}.get(h["action"])
            if h["action"]=="verify" and h["grade"]=="F":cause="failure"
            if not cause:continue
            if cause=="archive":
                try:meta=json.loads(h["metadata"] or "{}")
                except (TypeError,ValueError):meta={}
                if h["reason"]=="Source changed or no longer reproducible; prior verification preserved" or (isinstance(meta,dict) and meta.get("automatic")):continue
            end=next((n["ts"] for n in events[i+1:] if n["action"] in ("verify","invalidated")),None)
            remember(e,id,h["ts"],cause,end,repair_legacy=True)
