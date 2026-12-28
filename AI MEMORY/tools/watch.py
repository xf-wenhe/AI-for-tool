"""Opt-in foreground watcher; no background service, startup task, or network. Ctrl+C stops."""
import argparse, hashlib, json, os, sys,time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from devmemory.service import call
def fingerprint(home):
    sources=[home/".codex"/"thread_history_1.sqlite",home/".codex"/"state_5.sqlite",home/"AppData"/"Roaming"/"com.qoder.app.stable"/"main.sqlite",home/".claude"/"history.jsonl"]
    sources+= [Path(str(f)+"-wal") for f in sources[:3]]
    for folder in (".claude/projects",".workbuddy/projects",".qoder/projects"):
        sources.extend(f for f in (home/folder).glob("*/*.jsonl") if not f.is_symlink())
    h=hashlib.sha256()
    for f in sorted(sources):
        try: stat=f.stat()
        except OSError:continue
        h.update(f.as_posix().encode());h.update(f":{stat.st_mtime_ns}:{stat.st_size}".encode())
    return h.hexdigest()
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("--db");ap.add_argument("--interval",type=int,default=300);ap.add_argument("--once",action="store_true");p=ap.parse_args();prev=None
    try:
        while True:
            new=fingerprint(Path.home())
            if new!=prev:
                v=call("sync",{},p.db);print(json.dumps({k:v.get(k) for k in ("elapsed_ms","inserted","duplicates","incremental")}),flush=True);prev=new
            if p.once:return
            time.sleep(max(30,p.interval))
    except KeyboardInterrupt:return
if __name__=="__main__":main()

