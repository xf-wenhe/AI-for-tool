"""Stable safe projection identity, independent of JSONL line offsets."""
import hashlib
import json
import re
from decimal import Decimal, InvalidOperation

def record_identity(record):
    keys=("source","session","project","role","ts","text")
    values=[record.get(k) for k in keys]
    if any(v is None for v in values):
        return None
    try:
        ts=Decimal(str(values[4]))
        if not ts.is_finite(): return None
        values[4]=int(ts) if ts==ts.to_integral_value() else str(ts.normalize())
    except (InvalidOperation,ValueError,TypeError,OverflowError):
        return None
    return hashlib.sha256(json.dumps(values,ensure_ascii=False,separators=(",",":")).encode("utf8")).hexdigest()[:24]

def stable_ref(record,native_id=None):
    identity=record_identity(record)
    if not identity:
        return None
    payload=json.dumps([identity,native_id],ensure_ascii=False,separators=(",",":"),default=str)
    return record["source"]+":v2:"+hashlib.sha256(payload.encode("utf8")).hexdigest()[:24]


def source_content_anchor(record):
    """Opaque content key, not a primary-event identity. Claude mirrors can differ in
    timestamp, source location and native ID; never cross session/project."""
    if record.get("kind","record")!="record" or record.get("source") not in ("codex","claude","workbuddy","qoder"):
        return None
    if record.get("source")!="claude":
        return record_identity(record)
    values=[record.get(k) for k in ("source","session","project","role","text")]
    if any(v is None or v=="" for v in values):
        return None
    return hashlib.sha256(json.dumps(["claude-mirror-v1",*values],ensure_ascii=False,separators=(",",":")).encode("utf8")).hexdigest()[:24]


def claude_content_only(record):
    """Only actual history projections lack a primary event identity.

    New collection always labels the physical adapter. Embedded callers and
    old rows can still identify the exact history ref; if a noncanonical old
    ref reveals no origin, keep the conservative mirror guard.
    """
    marker = record.get("_claude_history_mirror")
    if isinstance(marker, bool):
        return marker
    ref = record.get("ref") or ""
    return not isinstance(ref, str) or not re.fullmatch(r"claude:v2:[0-9a-f]{24}", ref) or ref == stable_ref(record, "history")


def source_deletion_anchors(record, *, writing=False):
    """Exact event for Claude originals; body-only anchor is mirror-only on read.

    Write both so an older history-only copy with a shifted timestamp cannot
    resurrect a deletion. Existing ref-bound deleted_items remain authoritative.
    Other adapters retain their existing projection identity.
    """
    if record.get("source") != "claude":
        anchor = source_content_anchor(record)
        return (anchor,) if anchor else ()
    if record.get("kind", "record") != "record":
        return ()
    ref, identity = record.get("ref"), record_identity(record)
    anchors = []
    if ref and identity:
        # Stable refs include the native UUID; identity also binds the exact
        # projection for legacy offset refs which can later be reused.
        data = json.dumps(["claude-event-v8", ref, identity], separators=(",", ":"))
        anchors.append(hashlib.sha256(data.encode("utf8")).hexdigest()[:24])
    if identity and (not writing or claude_content_only(record)):
        # Old offset-only or history entries cannot be proved distinct at an
        # identical timestamp after relocation. Store only that narrow hold.
        anchors.append("untyped-v8:" + identity)
    if writing or claude_content_only(record):
        mirror = source_content_anchor(record)
        if mirror:
            anchors.append(mirror)
    return tuple(anchors)


def source_deletion_matches(conn, anchors, source, has_events=True):
    if not anchors:
        return False
    slots = ",".join("?" for _ in anchors)
    sql = "SELECT 1 FROM deleted_source_anchors WHERE anchor IN (" + slots + ")"
    args = tuple(anchors)
    if source == "claude" and has_events:
        sql += " UNION ALL SELECT 1 FROM deleted_source_event_anchors_v8 WHERE anchor IN (" + slots + ")"
        args += args
    return bool(conn.execute(sql + " LIMIT 1", args).fetchone())
