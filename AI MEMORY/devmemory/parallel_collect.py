"""Bounded, local, source-separated full scan.

Workers read only the existing allowlisted adapters. They send their already
sanitized projections through private inherited stdio pipes; no raw history is
spooled to disk, no socket/service is started, and workers never open the
DevMemory index. The parent preserves the original source/row order and writes
the database through the unchanged ingestion/reconciliation path.
"""
from __future__ import annotations
from collections import Counter, deque
from pathlib import Path
import json
import os
import math
import re
import subprocess
import sys
import threading

_BUFFER_BYTES=2*1024*1024
_PROTOCOL=1

class _PipeBuffer:
    """A byte-budgeted in-process queue. A single large row is allowed in an
    otherwise empty queue, matching the serial adapter's per-row semantics."""
    def __init__(self):
        self.condition=threading.Condition()
        self.items=deque()
        self.bytes=0
        self.stopped=False
        self.ended=False

    def push(self,value,size):
        with self.condition:
            while not self.stopped and self.items and self.bytes+size>_BUFFER_BYTES:
                self.condition.wait()
            if self.stopped:return False
            self.items.append((value,size));self.bytes+=size
            self.condition.notify_all()
            return True

    def finish(self):
        with self.condition:
            self.ended=True
            self.condition.notify_all()

    def pop(self):
        with self.condition:
            while not self.items and not self.ended and not self.stopped:
                self.condition.wait()
            if not self.items:return None
            value,size=self.items.popleft();self.bytes-=size
            self.condition.notify_all()
            return value

    def stop(self):
        with self.condition:
            self.stopped=True;self.items.clear();self.bytes=0
            self.condition.notify_all()

def _can_parallelize(root,source):
    """Cheap scheduling hint ONLY. Negative hints still run the actual adapter
    serially, so an installation arriving during sync is not silently skipped."""
    try:
        if source=="codex":
            return (root/".codex/state_5.sqlite").is_file() and (root/".codex/thread_history_1.sqlite").is_file()
        if source in ("claude","workbuddy"):
            return (root/("."+source)/"projects").is_dir()
        candidates=[root/"AppData/Roaming/com.qoder.app.stable/main.sqlite",
                    root/".config/com.qoder.app.stable/main.sqlite",
                    root/"Library/Application Support/com.qoder.app.stable/main.sqlite"]
        if root==Path.home() and os.environ.get("APPDATA"):
            candidates.insert(0,Path(os.environ["APPDATA"])/"com.qoder.app.stable/main.sqlite")
        return any(p.is_file() for p in candidates)
    except OSError:return False

def _encode_native_scalar(value):
    # Native identity is transient and may be a SQLite BLOB or non-finite REAL.
    # All other projected fields remain subject to normal JSON/row validation.
    if value is None or type(value) in (str,int,bool):
        return value
    if type(value) is bytes:
        return {"type":"bytes","hex":value.hex()}
    if type(value) is float:
        if math.isfinite(value):
            return value
        return {"type":"float","value":"nan" if math.isnan(value) else "inf" if value>0 else "-inf"}
    raise ValueError("unsupported native coordinate")

def _decode_native_scalar(value):
    if value is None or type(value) in (str,int,bool):
        return value
    if type(value) is float and math.isfinite(value):
        return value
    if isinstance(value,dict):
        if set(value)=={"type","hex"} and value["type"]=="bytes" and type(value["hex"]) is str and re.fullmatch(r"(?:[a-f0-9]{2})*",value["hex"]):
            return bytes.fromhex(value["hex"])
        if set(value)=={"type","value"} and value["type"]=="float" and type(value["value"]) is str and value["value"] in ("inf","-inf","nan"):
            return float(value["value"])
    raise ValueError("invalid native coordinate")

def _encode_wire_row(row):
    native=row["_projection_native_id"]
    if row["source"]=="codex":
        if not isinstance(native,tuple) or len(native)!=2:
            raise ValueError("invalid Codex coordinate")
        encoded=[_encode_native_scalar(v) for v in native]
    else:
        encoded=_encode_native_scalar(native)
    return {**row,"_projection_native_id":encoded}

def _valid_row(row,source):
    """Reject malformed wire projections before passing them to the writer."""
    if not isinstance(row,dict) or row.get("source")!=source:
        return False
    required={"source","session","ts","project","role","text","legacy_ref","identity","ref","_projection_native_id"}
    optional={"branch","branch_snapshot","platform","file","git","git_snapshot","snapshot_observed_at","snapshot_scope","mentioned_files","_claude_history_mirror"}
    if not required.issubset(row) or not set(row).issubset(required|optional):
        return False
    if type(row["ts"]) is not int or row["ts"]<=0 or row["role"] not in ("user","assistant"):
        return False
    if not all(type(row[k]) is str and row[k] for k in ("session","project","text","legacy_ref","identity","ref")):
        return False
    if len(row["text"])>600 or not re.fullmatch(r"[a-f0-9]{24}",row["session"]):
        return False
    if not re.fullmatch(re.escape(source)+r":[a-f0-9]{24}",row["legacy_ref"]):
        return False
    for k in ("branch","branch_snapshot","platform","file","git","git_snapshot","snapshot_scope"):
        if k in row and type(row[k]) is not str:
            return False
    if "snapshot_observed_at" in row and type(row["snapshot_observed_at"]) is not int:
        return False
    if "mentioned_files" in row and (not isinstance(row["mentioned_files"],list) or any(type(v) is not str for v in row["mentioned_files"])):
        return False
    if "_claude_history_mirror" in row and (source!="claude" or type(row["_claude_history_mirror"]) is not bool):
        return False
    native=row["_projection_native_id"]
    try:
        if source=="codex":
            if not isinstance(native,(list,tuple)) or len(native)!=2:
                return False
            native=tuple(_decode_native_scalar(v) for v in native)
        else:
            native=_decode_native_scalar(native)
    except (ValueError,TypeError):
        return False
    row["_projection_native_id"]=native
    from .source_identity import record_identity,stable_ref
    return row["identity"]==record_identity(row) and row["ref"]==stable_ref(row,native)

class _SourceWorker:
    def __init__(self,source,root,since,exclude_projects,exclude_sessions):
        self.source=source
        self.buffer=_PipeBuffer()
        self.proc=None
        self.reader=None
        self.receipt=None
        self.protocol_error=False
        self.closed=False
        env={k:v for k,v in os.environ.items() if k not in ("PYTHONHOME","PYTHONPATH","DEVMEMORY_DB")}
        env["PYTHONUTF8"]="1";env["PYTHONIOENCODING"]="utf-8"
        try:
            self.proc=subprocess.Popen([sys.executable,"-B","-m","devmemory.parallel_collect","--worker"],
                cwd=Path(__file__).resolve().parents[1],env=env,stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=0,
                creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
            request={"protocol":_PROTOCOL,"source":source,"home":str(root),"since":since,
                     "exclude_projects":list(exclude_projects),"exclude_sessions":list(exclude_sessions)}
            # Keep stdin alive for the child's parent-death guard until it exits.
            wire=(json.dumps(request,ensure_ascii=False,allow_nan=False)+"\n").encode("utf8")
            view=memoryview(wire)
            while view:
                n=self.proc.stdin.write(view)
                if not n:raise OSError("worker input closed")
                view=view[n:]
            self.reader=threading.Thread(target=self._read,daemon=True,name="DevMemory-source-reader")
            self.reader.start()
        except BaseException:
            self.close()
            raise

    def _read(self):
        seen_refs=set()
        try:
            # Buffered lines reduce per-byte Windows pipe overhead. Only one
            # decoded row per queued frame; serialized source data is never logged.
            from io import BufferedReader
            with BufferedReader(self.proc.stdout) as stream:
                for raw in stream:
                    obj=json.loads(raw)
                    if not isinstance(obj,dict) or self.receipt is not None:
                        self.protocol_error=True;break
                    if set(obj)=={"row"}:
                        row=obj["row"]
                        if not _valid_row(row,self.source) or row["ref"] in seen_refs:
                            self.protocol_error=True;break
                        seen_refs.add(row["ref"])
                        if not self.buffer.push(row,len(raw)):break
                    elif set(obj)=={"done"}:
                        stats=obj["done"]
                        if not isinstance(stats,dict) or not all(isinstance(k,str) and type(v) is int and v>=0 for k,v in stats.items()):
                            self.protocol_error=True;break
                        self.receipt=stats
                    else:self.protocol_error=True;break
        except (OSError,ValueError,TypeError,UnicodeError,RecursionError):
            self.protocol_error=True
        finally:
            if self.protocol_error and self.proc.poll() is None:
                try:self.proc.terminate()
                except OSError:pass
            self.buffer.finish()

    def rows(self):
        while True:
            item=self.buffer.pop()
            if item is None:break
            yield item

    def final_counts(self,delivered):
        """A complete trailer must agree with every received row, and the
        process must exit normally. Crash/partial protocol can never reconcile."""
        self.reader.join()
        try:exitcode=self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.terminate();exitcode=self.proc.wait()
            self.protocol_error=True
        if not self.protocol_error and exitcode==0 and self.receipt is not None and self.receipt.get("accepted",0)==delivered:
            return dict(self.receipt)
        return None

    def close(self):
        if self.closed:return
        self.closed=True;self.buffer.stop()
        if self.proc is not None:
            # Normal exit leaves a completed process; cancellation kills ONLY
            # this own child and releases its pipes. No detached daemon exists.
            try:
                if self.proc.poll() is None:self.proc.terminate()
                self.proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.proc.kill();self.proc.wait()
            except OSError:pass
            try:
                if self.proc.stdin:self.proc.stdin.close()
            except OSError:pass
            if self.reader is not None:self.reader.join(timeout=3)
            try:
                if self.proc.stdout and not self.proc.stdout.closed:self.proc.stdout.close()
            except OSError:pass

def scan(root,per,exclude_projects,exclude_sessions,stats,workers=2):
    """Overlap independent source scans with parent ingestion, while yielding
    the exact serial source order. Spawn only when at least two sources look
    available. Every negative hint is still read through the serial adapter."""
    from .collect import SOURCE_ORDER,_iter_source
    # API callers may supply mutable/exotic iterables. The product passes plain
    # settings lists. To preserve prior serial semantics for direct callers only
    # run parallel with stable built-in string sequences.
    stable=all(type(v) in (tuple,list) and all(type(x) is str for x in v) for v in (exclude_projects,exclude_sessions))
    if stable:
        # All children see the same settings snapshot, never different list
        # contents because one worker happened to start later.
        exclude_projects=tuple(exclude_projects);exclude_sessions=tuple(exclude_sessions)
    eligible=[s for s in SOURCE_ORDER if stable and _can_parallelize(root,s)]
    limit=max(2,min(3,int(workers)))
    active={};failed_starts=set()
    def fill():
        for source in eligible:
            if len(active)>=limit:break
            if source in active or source in failed_starts or source in processed:continue
            try:active[source]=_SourceWorker(source,root,per[source],exclude_projects,exclude_sessions)
            except (OSError,ValueError,TypeError,AttributeError):
                failed_starts.add(source)
    processed=set()
    try:
        if len(eligible)>=2:fill()
        for source in SOURCE_ORDER:
            scanner=active.pop(source,None)
            if scanner is None:
                counts=Counter()
                try:yield from _iter_source(root,source,per[source],exclude_projects,exclude_sessions,counts)
                finally:
                    if stats is not None:stats[source]=dict(counts)
            else:
                delivered=0
                try:
                    for row in scanner.rows():
                        delivered+=1;yield row
                    counts=scanner.final_counts(delivered)
                finally:scanner.close()
                # Safe fallback before any projection reached the writer.
                # After partial delivery, fail closed: no cursor advance and
                # no cleanup of missing rows. A later retry rereads them all.
                if counts is None and not delivered:
                    serial=Counter()
                    try:yield from _iter_source(root,source,per[source],exclude_projects,exclude_sessions,serial)
                    finally:
                        if stats is not None:stats[source]=dict(serial)
                elif stats is not None:
                    stats[source]=counts if counts is not None else {"accepted":delivered,"adapter_error":1}
            processed.add(source)
            if len(eligible)>=2:fill()
    finally:
        for scanner in active.values():scanner.close()

def _worker():
    # Internal protocol: no arbitrary code, no remote endpoints, no DB writing.
    from .collect import SOURCE_ORDER,_iter_source
    request=json.loads(sys.stdin.buffer.readline())
    if not isinstance(request,dict) or request.get("protocol")!=_PROTOCOL or request.get("source") not in SOURCE_ORDER:
        os._exit(1)
    source=request["source"]
    root=Path(request["home"])
    def parent_guard():
        # Parent retains this pipe for the entire worker lifetime. If it dies
        # abruptly (desktop cancellation/timeout), EOF ends the isolated
        # source reader; nothing runs detached or continues reading indefinitely.
        try:sys.stdin.buffer.read(1)
        except (OSError,ValueError):pass
        os._exit(2)
    threading.Thread(target=parent_guard,daemon=True,name="DevMemory-parent-guard").start()
    counts=Counter()
    def emit(value):
        data=(json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode("utf8")
        sys.stdout.buffer.write(data)
    try:
        # Internal stdio request already owns an immutable settings snapshot.
        projects=request["exclude_projects"];sessions=request["exclude_sessions"]
        if type(projects) is list and all(type(v) is str for v in projects):projects=tuple(projects)
        if type(sessions) is list and all(type(v) is str for v in sessions):sessions=tuple(sessions)
        for row in _iter_source(root,source,request["since"],projects,sessions,counts):
            emit({"row":_encode_wire_row(row)})
        emit({"done":dict(counts)})
        sys.stdout.buffer.flush()
    except BaseException:
        os._exit(1)
    # All adapter context managers have closed and output is flushed. Avoid
    # interpreter finalization racing the deliberately blocked guard thread.
    os._exit(0)

if __name__=="__main__":
    if sys.argv[1:]==["--worker"]:_worker()
    else:raise SystemExit(2)
