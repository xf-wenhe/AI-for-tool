"""Maintain safe projection continuity across privacy revisions.

Old raw content is never retained. An opaque identity generated before a
one-time redaction permits exact revalidation of the old stable reference
using the *current* native message ID, without reconstructing private text.
For already-redacted older indexes missing this identity, fail closed on
ambiguous source projections rather than transfer or resurrect judgments.
"""
import hashlib
import json
import time
from .source_identity import record_identity

SOURCES=("codex","claude","workbuddy","qoder")

def _schema(c):
    c.execute("""CREATE TABLE IF NOT EXISTS projection_transition_v7(
        record_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
        old_ref TEXT NOT NULL,old_identity TEXT NOT NULL,safe_identity TEXT NOT NULL)""")
    c.execute("CREATE INDEX IF NOT EXISTS projection_transition_identity ON projection_transition_v7(safe_identity)")
    c.execute("""CREATE TABLE IF NOT EXISTS projection_transition_proof_v7(
        stable_ref TEXT PRIMARY KEY,record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE)""")

def note_transition(c,old,new):
    if old.get("kind")!="record" or old.get("source") not in SOURCES:return
    before,after=record_identity(old),record_identity(new)
    if not before or not after or before==after:return
    _schema(c)
    c.execute("INSERT OR REPLACE INTO projection_transition_v7 VALUES(?,?,?,?)",
              (old["id"],old["ref"],before,after))

def note_prior_redactions(c):
    """R5/R6 already overwrote some source identities before keeping a bridge."""
    _schema(c)
    for row in c.execute("SELECT * FROM records WHERE kind='record' AND source IN ('codex','claude','workbuddy','qoder') AND instr(text,'[邮箱]')>0"):
        row=dict(row);identity=record_identity(row)
        if identity:
            c.execute("INSERT OR IGNORE INTO projection_transition_v7 VALUES(?,?,?,?)",
                      (row["id"],row["ref"],"",identity))
    return _hold_prior_duplicate_judgments(c)

def _hold_prior_duplicate_judgments(c):
    """Protect older indexes which had already created a duplicate C copy.

    Identically redacted old projections can no longer prove their distinct
    native IDs. Keep both audit rows, but don't let an unreviewed duplicate
    bring a prior explicitly rejected conclusion back into normal context.
    """
    count=0
    groups=c.execute("""SELECT safe_identity FROM projection_transition_v7
        GROUP BY safe_identity HAVING count(*)>1""").fetchall()
    for (identity,) in groups:
        rows=[dict(r) for r in c.execute("""SELECT r.* FROM records r
             JOIN projection_transition_v7 t ON t.record_id=r.id WHERE t.safe_identity=?
             AND t.old_ref=r.ref""",(identity,)) if record_identity(dict(r))==identity]
        blocked=[]
        for row in rows:
            if row["status"] not in ("archived","failed","invalidated") and row["grade"] not in ("F","Archived"):continue
            stamps=[]
            for event in c.execute("""SELECT ts,action,grade,reason,metadata FROM history WHERE record_id=?
                    AND (action='archive' OR action='invalidated' OR (action='verify' AND grade='F'))""",(row["id"],)):
                if event["action"]=="archive":
                    try:metadata=json.loads(event["metadata"] or "{}")
                    except (TypeError,ValueError):metadata={}
                    if event["reason"]=="Source changed or no longer reproducible; prior verification preserved" or (isinstance(metadata,dict) and metadata.get("automatic")):continue
                stamps.append(event["ts"])
            if stamps:blocked.append((row["id"],max(stamps)))
        if not blocked:continue
        for row in rows:
            if row["status"] in ("archived","failed","invalidated") or row["grade"] in ("F","Archived","A","B"):continue
            # An ambiguous duplicate is its own review hold, not a proven
            # member of the old negative decision's family. Do not backdate
            # the uncertainty or let re-review of the older record release it.
            if not c.execute("SELECT 1 FROM suppression WHERE record_id=? AND trigger_id=? AND cause='legacy'",
                             (row["id"],row["id"])).fetchone():
                c.execute("INSERT INTO suppression(record_id,trigger_id,since,until,cause) VALUES(?,?,?,NULL,'legacy')",
                          (row["id"],row["id"],time.time()))
                count+=1
    return count

def _stable_for_identity(source,identity,native):
    payload=json.dumps([identity,native],ensure_ascii=False,separators=(",",":"),default=str)
    return source+":v2:"+hashlib.sha256(payload.encode("utf8")).hexdigest()[:24]

def _exists(c):
    return c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projection_transition_v7'").fetchone() is not None

def match_transition(c,row,*,accept=None):
    """Exact old-to-new source bridge or conservative ambiguous hold.

    Raw native ID is transient collection metadata; never persist it.
    A new independent event with different time, role or source scope
    never matches the bridge. No evidence is asserted for a legacy guess.
    """
    if row.get("source") not in SOURCES or row.get("kind","record")!="record" or not _exists(c):return None
    identity=record_identity(row)
    if not identity:return None
    rows=[dict(v) for v in c.execute("""SELECT t.old_ref,t.old_identity,t.safe_identity,r.*
        FROM projection_transition_v7 t JOIN records r ON r.id=t.record_id
        WHERE t.safe_identity=? AND t.old_ref=r.ref AND r.kind='record'""",(identity,))
        if record_identity(dict(v))==identity]
    stable=row.get("ref")
    if not rows or any(v["ref"]==stable for v in rows):return None
    native=row.get("_projection_native_id")
    proven=[v for v in rows if (v["old_identity"] and
              _stable_for_identity(row["source"],v["old_identity"],native)==v["old_ref"])]
    # Proof of original native identity takes priority over other equally
    # redacted historical events. Never turn projection similarity into a ref.
    if len(proven)==1:
        old=proven[0]
        matched={**row,"ref":old["ref"],"_retained_id":old["id"],"_verified_projection_transition":True}
        # A known native identity is not permission to resurrect it.
        # The engine may require the retained locator to pass the same
        # current deletion/quarantine gate before any durable proof.
        if accept is not None and not accept(matched):
            return {**row,"_projection_identity_held":True,"_projection_policy_held":True,
                    "_projection_held_refs":[v["ref"] for v in rows]}
        c.execute("INSERT OR IGNORE INTO projection_transition_proof_v7 VALUES(?,?)",(stable,old["id"]))
        actual=c.execute("SELECT record_id FROM projection_transition_proof_v7 WHERE stable_ref=?",(stable,)).fetchone()
        if actual and actual[0]==old["id"]:
            return matched
    # A mismatch alone cannot prove that the *old* stored reference was
    # constructed correctly by a previous release. When source/session/scope,
    # role, time and safe redacted body are identical, preserve the old review
    # without introducing a possible duplicate C or assigning false evidence.
    # Distinct timestamp/native events not sharing this complete safe identity
    # are unaffected.
    return {**row,"_projection_identity_held":True,
            "_projection_held_refs":[v["ref"] for v in rows]}

def verified_projection_refs(c,row):
    if not row or not _exists(c):return []
    identity=record_identity(row)
    if not identity:return []
    return [r[0] for r in c.execute("""SELECT p.stable_ref FROM projection_transition_proof_v7 p
        JOIN projection_transition_v7 t ON t.record_id=p.record_id
        WHERE p.record_id=? AND t.safe_identity=? AND t.old_ref=?""",
        (row.get("id"),identity,row.get("ref")))]
