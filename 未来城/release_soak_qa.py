"""Offline shipping ZIP endurance test, with a clean temporary Edge profile.

python -B release_soak_qa.py [--shots] [--verify-only]
No synthetic save, clock or motion. Playwright sends keys and normal pointer
moves. RAF is measured in this browser session, not GPU or native FPS.
--shots keeps only isolated in-game screenshots in a new temporary directory.
"""

import argparse
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp
from time import monotonic

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

from continuity_qa import blank
from display_qa import GUARDS
from full_qa_test import Session, check
from tools.verify_release import extract_checked
from traversal_qa import report

ROOT=Path(__file__).resolve().parent
ZIP=ROOT/"build"/"releases"/"NEON-DRIFT-Windows-expanded-20261214T140558Z.zip"
EXPECTED="2CCF271922EB0198EAABE45FFA0E8E531BC3F3E1F86A4C354C25E4C189428F2C"
ROUTE=(("z",-384),("x",1824),("z",768),("x",-864),("z",-192))


def log(*args):
    print(*args,flush=True)


# Observe only the canvas and the read-only diagnostic snapshot. Keep slow
# frame metadata separate from the real-time driving code. No RAF overrides.
SAMPLE="""() => {
  const canvas = document.querySelector('#game');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const state=()=>neonDrift.snapshot();
  const hw = {
    renderer:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'hidden',
    dpr:devicePixelRatio, pixels:[gl.drawingBufferWidth, gl.drawingBufferHeight],
    quality:state().quality
  };
  const frames=[],samples=[],errors=[],longTasks=[],heaps=[];
  const start=performance.now();
  let last,prev,stage='prepare',stopped=false,watch,lastMoved;
  const fail=reason=>{if(!errors.length) errors.push(reason)};
  canvas.addEventListener('webglcontextlost',()=>fail('lost WebGL'));
  document.addEventListener('pointerlockchange',()=>fail('pointer lock'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!stopped) fail('hidden')});
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    watch=new PerformanceObserver(list=>{
      for(const e of list.getEntries()) longTasks.push([e.startTime,e.duration]);
    });
    watch.observe({type:'longtask'});
  }
  function sample(t){
    const s=state();
    const row={t,x:s.x,z:s.z,bx:s.blockX,bz:s.blockZ,draw:s.drawCalls,tri:s.triangles,
      stage,clock:s.clock,weather:s.weather?.label,speed:s.ride?.speed,
      chunks:s.chunkCount,visible:s.mapPoints.length,mode:s.mode,ride:s.ride?.distance};
    if(s.mode!=='playing'||!s.drawCalls||!s.triangles||s.chunkCount!==25||
       s.blockX!==Math.floor(s.x/96)||s.blockZ!==Math.floor(s.z/96)||
       s.heat!==0||s.hp<=0||s.pointerLocked||s.dragging||s.ride?.blocked||!s.ride)fail(row);
    if(last) {
      const d=Math.hypot(last.x-s.x,last.z-s.z);
      if(d>22*(t-last.t)/1000+1.5)fail(['discontinuity',last,row]);
      if(d>.05)lastMoved=t;
      if(stage.startsWith('run')&&t-lastMoved>1800)fail(['stall',row]);
    } else lastMoved=t;
    if(!heaps.length||t-heaps[heaps.length-1][0]>15000)
      heaps.push([t,performance.memory?.usedJSHeapSize??null]);
    samples.push(row);last=row;
  }
  function step(t){
    if(stopped)return;
    if(!last||t-last.t>=80||stage!==last.stage)sample(t);
    if(prev!==undefined)frames.push([+(t-prev).toFixed(2),samples.length-1]);
    prev=t;requestAnimationFrame(step);
  }
  window.__road={
    phase:label=>{stage=label;lastMoved=performance.now()},
    status:()=>({last,errors}),
    done:()=>{stopped=true;watch?.disconnect();return {samples,frames,errors,longTasks,heaps,ms:performance.now()-start}}
  };
  requestAnimationFrame(step);
  return hw;
}"""


class Soak(Session):
    def __init__(self,browser,folder):
        super().__init__(browser,audit=False)
        self.folder=folder
        self.context.add_init_script(GUARDS)
        self.page.on("dialog",lambda d:(self.errors.append("browser dialog "+d.type),d.dismiss()))
        self.page.on("popup",lambda q:(self.errors.append("unexpected new tab"),q.close()))
        self.page.on("crash",lambda *_:self.errors.append("page crashed"))
        self.page.on("download",lambda *_:self.errors.append("unexpected download"))
        self.logs=[]
        self.start_time=monotonic()
        self.counter=0

    def assert_ok(self):
        check(not self.errors and self.lock_attempts==0, self.errors[:5])
        check(monotonic()-self.start_time < 570, "exceeded soak time budget")

    def phase(self,label):
        self.page.evaluate("k=>__road.phase(k)",label)

    def begin_leg(self):
        self.key.press("b")
        self.wait("s.ride?.active && s.motion.vehicle && s.lookMode==='move'")
        log("Hardware / starting buffer", self.page.evaluate(SAMPLE))
        self.page.wait_for_function("()=>!!__road.status().last")

    def end_leg(self):
        data=self.page.evaluate("__road.done()")
        check(not data["errors"],data["errors"][:1])
        self.logs.append(data)
        n=self.state()["ride"]["distance"]
        self.counter+=n
        info=report(data)
        log("Leg",len(self.logs),"odometer",n,"sampled",info["distance_m"],
            "m; RAF",info["overall"],"boundary",info["within_250ms_of_boundary"],
            "heap bytes every ~15s (coarse)",[h[1] for h in data["heaps"]])
        self.assert_ok()

    def shot(self,label):
        # Viewport, not the desktop, with the HUD for map and distance context.
        image=self.page.screenshot(scale="css")
        with Image.open(BytesIO(image)) as src:
            im=src.convert("RGB")
            w,h=im.size
            contrast=max(ImageStat.Stat(im.crop((w//3,h//3,2*w//3,2*h//3))).stddev)
            check(contrast>4,("empty centre",label,contrast))
        if self.folder:
            (self.folder/(label+".png")).write_bytes(image)
        log("Frame",label,(w,h),"centre stdev",round(contrast,1))

    def resize(self,w,h):
        self.page.set_viewport_size(dict(width=w,height=h))
        self.page.wait_for_function("""([w,h])=>{
          const c=document.querySelector('#game');
          return c.width===w && c.height===h;
        }""",arg=[w,h])

    def turn(self,heading):
        # Reset hover calibration with a normal keyboard event; no drag, no lock.
        def gap():
            d=heading-self.state()["yaw"]
            return math.atan2(math.sin(d),math.cos(d))
        w,h=self.page.viewport_size.values()
        y=h//2
        for _ in range(3):
            d=gap()
            if abs(d)<.0005:
                return
            n=round(-d/.0042)
            if not n:
                break
            check(abs(n)<=395,("unexpected turn",d))
            self.key.press("ArrowUp")
            x=w//2-n//2
            self.mouse.move(x,y)
            # Small groups leave time for damped input even at a slow frame.
            for i in range(1,5):
                self.mouse.move(x+round(n*i/4),y,steps=4)
                self.page.wait_for_timeout(75)
            self.page.wait_for_timeout(380)
        check(abs(gap())<.0022,("steering error",gap()))
    def until(self,axis,target,direction):
        self.page.wait_for_function("""([axis,to,sign])=>{
          const {last,errors}=__road.status();
          return errors.length || (last[axis]-to)*sign>=0;
        }""",arg=[axis,target,direction],timeout=53500)
        current=self.page.evaluate("__road.status()")
        check(not current["errors"],current["errors"])
        self.assert_ok()
        return current["last"]

    def ride_leg(self,i):
        axis,dest=ROUTE[i]
        self.phase("turn-"+str(i))
        self.turn(-math.pi*i/2)
        before=self.state()
        check(before["ride"] and not before["edgeTurn"] and not before["dragging"],"bad turn")
        start=before[axis]
        sign=1 if dest>start else -1
        log(f"Road {i+1}: {axis}={start:.2f} -> {dest}, yaw={before['yaw']:.5f},",
            "first" if before["firstPerson"] else "third",self.page.viewport_size)
        self.phase("run-"+str(i))
        self.key.down("Shift")
        self.key.down("w")
        try:
            # Limit each awaited segment and flush progress without lifting throttle.
            for step in range(360,int(abs(dest-start)-45),360):
                r=self.until(axis,start+sign*step,sign)
                log(" ",round(monotonic()-self.start_time,1),"s",
                    (round(r["x"],1),round(r["z"],1)), "chunks",r["chunks"],
                    "draw",r["draw"],"markers",r["visible"],"metres",r["ride"]+self.counter)
            self.until(axis,dest-sign*26,sign)
            self.key.up("Shift")
            # Coast down to cruise, then brake ~3.8 m before the intersection.
            self.until(axis,dest-sign*3.8,sign)
            self.key.down("Space")
            self.wait("s.ride && s.ride.braking && s.ride.speed===0",timeout=3500)
        finally:
            self.key.up("w")
            self.key.up("Shift")
            self.key.up("Space")
        self.phase("park-"+str(i))
        s=self.note("corner "+str(i+1))
        check(abs(s[axis]-dest)<3,("brake position",axis,dest,s["x"],s["z"]))
        check(abs(s["ride"]["distance"]-before["ride"]["distance"]-abs(dest-start))<4,
              ("route deviation",i))

    def resume(self):
        self.end_leg()
        before=self.state()
        self.key.press("p")
        self.wait("s.hasSave")
        self.key.press("Escape")
        self.mode("paused")
        saved=self.page.evaluate("JSON.parse(localStorage.getItem('neondrift:run:v1'))")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        after=self.state()
        for key in ("x","z","hp","credits","heat"):
            check(abs(before[key]-after[key])<.01 and abs(after[key]-saved["player"][key])<.01,
                  ("save mismatch",key,before[key],after[key]))
        check(before["firstPerson"]==after["firstPerson"] and abs(before["yaw"]-after["yaw"])<.003,
              "camera not restored")
        check(not after["ride"] and after["chunkCount"]==25 and after["time"]>=before["time"]-.01,
              "far load failure")
        self.note("checkpoint restored, local file after reload")
        self.begin_leg()

    def conclude(self):
        self.end_leg()
        rows=[s for d in self.logs for s in d["samples"]]
        blocks={(r["bx"],r["bz"]) for r in rows}
        signs={(math.copysign(1,r["x"]),math.copysign(1,r["z"])) for r in rows
               if abs(r["x"])>96 and abs(r["z"])>96}
        peak=max(rows,key=lambda r:math.hypot(r["x"],r["z"]))
        counts={r["chunks"] for r in rows}
        heaps=[h[1] for data in self.logs for h in data["heaps"] if h[1] is not None]
        result={key:[] for key in ("frames","samples","longTasks")}
        elapsed=0
        for d in self.logs:
            offset=len(result["samples"])
            shift=elapsed-d["samples"][0]["t"]
            result["frames"].extend([dt,idx+offset] for dt,idx in d["frames"])
            result["samples"].extend(dict(s,t=s["t"]+shift) for s in d["samples"])
            result["longTasks"].extend([t+shift,dur] for t,dur in d["longTasks"])
            elapsed+=d["ms"]
        info=report(dict(result,ms=elapsed))
        info.update(unique_blocks=len(blocks),quadrants=len(signs),chunk_counts=sorted(counts),
                    marker_range=[min(r["visible"] for r in rows),max(r["visible"] for r in rows)],
                    furthest_m=round(math.hypot(peak["x"],peak["z"]),1),odometer_m=self.counter,
                    heap_bytes_range=[min(heaps),max(heaps)] if heaps else None,
                    permission_attempts=0,errors=self.errors)
        log("MEASURED",json.dumps(info,ensure_ascii=False))
        check(counts=={25} and len(blocks)>=70 and len(signs)==4,"coverage")
        check(6900<info["distance_m"]<7110 and abs(info["distance_m"]-self.counter)<4,
              "unexpected route distance")
        check(info["furthest_m"]>1850,"short of outer districts")
        self.assert_ok()

    def run(self,url):
        blank(self.page)
        self.page.goto(url)
        self.mode("title")
        check(not self.state()["hasSave"],"must start a clean profile")
        self.play()
        self.begin_leg()
        self.ride_leg(0)
        self.key.press("v")
        self.wait("s.firstPerson")
        self.ride_leg(1)
        self.resize(1280,720)
        self.phase("checkpoint")
        self.progress(.5)
        self.shot("far-cockpit")
        self.resume()
        self.ride_leg(2)
        self.key.press("v")
        self.wait("!s.firstPerson")
        self.progress(.5)
        self.shot("far-third")
        self.resize(800,450)
        self.ride_leg(3)
        self.resize(960,540)
        self.ride_leg(4)
        self.progress(.4)
        self.shot("finish")
        self.conclude()


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--verify-only",action="store_true")
    ap.add_argument("--shots",action="store_true")
    args=ap.parse_args()
    started=monotonic()
    digest=hashlib.sha256(ZIP.read_bytes()).hexdigest().upper()
    check(digest==EXPECTED,"wrong game release")
    with TemporaryDirectory(prefix="release-soak-",dir=ROOT/"build") as tmp:
        dest=Path(tmp).resolve()
        check(dest.parent==(ROOT/"build").resolve(),"bad extraction path")
        version=extract_checked(ZIP,dest)
        log("Verified",version,digest,"relocated to",dest)
        if args.verify_only:
            return
        folder=Path(mkdtemp(prefix="nd-soak-")) if args.shots else None
        if folder:
            log("Game-only frames",folder)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel="msedge",headless=True,args=["--disable-background-networking"])
            try:
                log("Private offline Edge",browser.version)
                trial=Soak(browser,folder)
                try:
                    trial.run((dest/"index.html").as_uri())
                except Exception:
                    log("Game/browser errors",trial.errors[:4])
                    if not trial.page.is_closed():
                        log("State",str(trial.state())[:650])
                    raise
                finally:
                    trial.context.close()
            finally:
                browser.close()
    log("PASS end-to-end seconds",round(monotonic()-started,1))


if __name__=="__main__":
    main()
