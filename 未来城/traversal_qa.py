"""Real-keyboard streaming benchmark, offline Edge, 100% display scaling.

python -B traversal_qa.py --size 960 1280 --route both

Keep other GPU workloads idle when comparing results. Tests use a disposable
profile with the default hardware backend. Reporting is RAF frame pacing,
not GPU timer queries. No network or changes to player saves or game scripts.
"""
import argparse
import json
from math import hypot
from pathlib import Path

from playwright.sync_api import sync_playwright


# Stream small frame timestamps; sample the read-only game diagnostics about
# 12 times/second. Never monkeypatch RAF, WebGL methods or the simulation.
PROBE = """() => {
  const canvas = document.querySelector('#game');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const info = {
    renderer:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'hidden',
    dpr:devicePixelRatio, pixels:[gl.drawingBufferWidth, gl.drawingBufferHeight],
    quality:window.neonDrift.snapshot().quality,
    places:(window.CityWorld?.places || []).map(p=>p.id),
  };
  const frames=[], samples=[], errors=[], longTasks=[];
  let observer;
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer=new PerformanceObserver(list=>{
      for(const e of list.getEntries()) longTasks.push([e.startTime,e.duration]);
    });
    observer.observe({type:'longtask'});
  }
  let prev, last, phase='spawn', started=performance.now(), stop=false;
  canvas.addEventListener('webglcontextlost',()=>errors.push('lost WebGL'));
  document.addEventListener('pointerlockchange',()=>errors.push('mouse lock'));
  const read=(t)=>{
    const s=window.neonDrift.snapshot();
    if (s.mode!=='playing' || !s.drawCalls || !s.triangles || s.chunkCount!==25 ||
        s.blockX!==Math.floor(s.x/96) || s.blockZ!==Math.floor(s.z/96)) {
      if (!errors.length) errors.push([s.mode,s.drawCalls,s.triangles,s.chunkCount,s.x,s.z]);
    }
    last={t,x:s.x,z:s.z,bx:s.blockX,bz:s.blockZ,draw:s.drawCalls,tri:s.triangles,
          stage:phase,clock:s.clock,weather:s.weather?.label};
    samples.push(last);
  };
  const step=t=>{
    if(stop)return;
    if(!last || t-last.t>=80 || phase!==last.stage)read(t);
    if(prev!==undefined) frames.push([+(t-prev).toFixed(2),samples.length-1]);
    prev=t; requestAnimationFrame(step);
  };
  window.__routeProbe = {
    phase:label=>{phase=label;},
    last:()=>last,
    done:()=>{stop=true;observer?.disconnect();return {frames,samples,errors,longTasks,ms:performance.now()-started};}
  };
  requestAnimationFrame(step);
  return info;
}"""


def stats(data):
    if not data:
        return {}
    values = sorted(data)
    quantile = lambda f: values[min(len(values)-1, int(len(values)*f))]
    return dict(n=len(values), fps=round(len(values)*1000/sum(values), 1),
                p50=quantile(.50), p95=quantile(.95), p99=quantile(.99),
                worst=max(values), over_33=sum(v>33 for v in values),
                over_50=sum(v>50 for v in values))


def report(result):
    samples, frames = result["samples"], result["frames"]
    changes = [b for a, b in zip(samples, samples[1:]) if (a["bx"], a["bz"]) != (b["bx"], b["bz"])]
    near = {i for i, s in enumerate(samples) if any(abs(s["t"]-c["t"]) < 250 for c in changes)}
    phases = {}
    for dt, i in frames:
        phases.setdefault(samples[i]["stage"], []).append(dt)
    distance = sum(hypot(b["x"]-a["x"], b["z"]-a["z"]) for a, b in zip(samples, samples[1:]))
    slow = []
    for dt, i in sorted(frames, reverse=True):
        s = samples[i]
        if dt < 30 or len(slow) == 6:
            break
        if all(abs(s["t"]-w["t"]) > 450 for w in slow):
            slow.append(dict(t=round(s["t"]), ms=dt, phase=s["stage"], x=round(s["x"], 1),
                             z=round(s["z"], 1), crossing=i in near, draw=s["draw"], tri=s["tri"]))
    tasks = []
    for t, elapsed in sorted(result["longTasks"], key=lambda event: -event[1])[:3]:
        s = min(samples, key=lambda entry: abs(entry["t"] - t))
        tasks.append(dict(ms=round(elapsed, 1), phase=s["stage"], x=round(s["x"], 1), z=round(s["z"], 1)))
    return dict(seconds=round(result["ms"]/1000, 1), distance_m=round(distance, 1),
                weather=sorted({s["weather"] for s in samples if s.get("weather")}),
                samples=len(samples), boundaries=len(changes), overall=stats([d for d, _ in frames]),
                within_250ms_of_boundary=stats([d for d, i in frames if i in near]),
                other=stats([d for d, i in frames if i not in near]),
                peak_draw=max(s["draw"] for s in samples), peak_tri=max(s["tri"] for s in samples),
                phases={name: stats(intervals) for name, intervals in phases.items()},
                slow_spots=slow, long_tasks=len(result["longTasks"]), longest_tasks=tasks)


def drive(page, route):
    key = page.keyboard
    def phase(label):
        page.evaluate("name=>window.__routeProbe.phase(name)", label)

    def pos():
        return page.evaluate("window.__routeProbe.last()")

    def axis(way, target):
        for _ in range(4):
            before = pos()
            delta = target - before[way]
            if abs(delta) <= 1.25:
                return
            sign = 1 if delta > 0 else -1
            control = ("d" if sign > 0 else "a") if way == "x" else ("s" if sign > 0 else "w")
            sprint = abs(delta) > 4
            threshold = target - sign * (.86 if sprint else .48)
            if sprint:
                key.down("Shift")
            key.down(control)
            try:
                page.wait_for_function(
                    "([axis,lim,sign])=>sign*(window.__routeProbe.last()[axis]-lim)>=0",
                    arg=[way, threshold, sign], timeout=int(6000+abs(delta)*370))
            except Exception:
                print(f"Blocked? {control} toward {way}={target}, before={before}, now={pos()}", flush=True)
                raise
            finally:
                key.up(control)
                if sprint:
                    key.up("Shift")
            page.wait_for_timeout(300)
        if abs(pos()[way] - target) > 1.4:
            raise AssertionError(f"Missed {way}={target}: {pos()}")

    def checkpoint(label):
        loc = pos()
        print(f"  {label} ({loc['x']:.1f},{loc['z']:.1f}) "
              f"clock={loc['clock']} draw={loc['draw']} tri={loc['tri']}", flush=True)

    page.wait_for_timeout(2700)
    phase("walk")
    key.down("w")
    page.wait_for_timeout(2700)
    key.up("w")
    phase("return_street")
    axis("z", 5)
    if route == "seams":
        phase("repeat_seam")
        for _ in range(12):
            axis("x", -2.7)
            axis("x", 2.7)
        checkpoint("24 origin recrossings")
    if route in ("west", "both"):
        phase("west")
        axis("x", -193)
        axis("z", 27)
        phase("canal")
        axis("x", -165)
        axis("z", 18)
        checkpoint("canal mural")
        page.wait_for_timeout(1800)
        axis("z", 27)
        axis("x", -193)
        phase("return_east")
        axis("z", 5)
        axis("x", 3)
        checkpoint("return crossing")
    if route in ("north", "both"):
        phase("north")
        axis("x", 96)
        axis("z", -219)
        phase("observatory")
        axis("x", 128)
        checkpoint("observatory west entrance")
        page.wait_for_timeout(1800)
    if route != "baseline":
        phase("panorama")
        key.down("ArrowUp")
        page.wait_for_timeout(180)
        key.up("ArrowUp")
        key.down("ArrowLeft")
        page.wait_for_timeout(3150)
        key.up("ArrowLeft")
    return page.evaluate("window.__routeProbe.done()")


def effects_check(p):
    # Run after collecting the route. Opening menus should not pollute the
    # frame-pacing sample with deliberate pauses or settings UI transitions.
    def inspect(label):
        p.wait_for_function("""() => {
            const s = neonDrift.snapshot(), tag = document.querySelector('#nd-weather');
            if (!tag || !s.weather?.label || tag.innerText.trim() !== s.weather.label) return false;
            const r = tag.getBoundingClientRect();
            return s.mode==='playing' && !tag.hidden && r.width>0 && r.height>0 &&
                   r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;
        }""")
        p.locator("#nd-weather").wait_for(state="visible")
        values = p.evaluate("""() => {
            const s=neonDrift.snapshot();
            return {label:s.weather.label, rain:+s.weather.rain.toFixed(3), quality:s.quality,
                    reduced:s.reducedEffects, hudReduced:document.querySelector('#overlay').classList.contains('nd-reduce')};
        }""")
        if values["reduced"] != values["hudReduced"]:
            raise AssertionError("HUD effect preference mismatch")
        print(label, json.dumps(values, ensure_ascii=False), flush=True)
        return values

    initial = inspect("weather before settings")
    if initial["quality"] != "medium":
        raise AssertionError(initial)
    for quality, text, reduced in [("low", "低", True), ("medium", "中", False)]:
        p.keyboard.press("Escape")
        p.locator(".nd-btn:visible").filter(has_text="游戏设置").first.click()
        p.locator("[data-mode=quality] button").filter(has_text=text).click()
        p.locator("[data-mode=reducedEffects] button").filter(has_text="开" if reduced else "关").click()
        p.locator("#nd-extra .nd-btn:visible").filter(has_text="完成").click()
        p.locator(".nd-btn.primary:visible").first.click()
        actual = inspect("applied")
        if actual["quality"] != quality or actual["reduced"] != reduced:
            raise AssertionError(actual)
        p.keyboard.press("p")
        p.reload()
        p.locator("#boot").wait_for(state="hidden")
        p.locator(".nd-btn.primary:visible").filter(has_text="继续旅程").first.click()
        actual = inspect("after reload")
        if actual["quality"] != quality or actual["reduced"] != reduced:
            raise AssertionError(actual)


def measure(browser, width, route, effects):
    size = dict(width=width, height=width*9//16)
    context = browser.new_context(offline=True, viewport=size, device_scale_factor=1)
    try:
        p = context.new_page()
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        p.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        p.goto(Path(__file__).with_name("index.html").resolve().as_uri())
        p.locator("#boot").wait_for(state="hidden")
        p.locator(".nd-btn.primary:visible").first.click()
        p.wait_for_function("window.neonDrift.snapshot().mode === 'playing'")
        p.wait_for_timeout(850)
        if effects:
            p.locator("#nd-weather").wait_for(state="visible")
            start = p.locator("#nd-weather").inner_text().strip()
            if not start:
                raise AssertionError("Missing initial weather")
            print("weather at spawn:", start, flush=True)
        info = p.evaluate(PROBE)
        print(json.dumps(dict(route=route, viewport=size, **info), ensure_ascii=False), flush=True)
        required = {"west": ["canal"], "north": ["observatory"],
                    "both": ["canal", "observatory"], "baseline": [], "seams": []}[route]
        if set(required) - set(info["places"]):
            raise RuntimeError("Missing venue(s) in CityWorld.places")
        if info["dpr"] != 1 or info["pixels"] != [size["width"], size["height"]]:
            raise RuntimeError("Resolution mismatch")
        result = drive(p, route)
        if errors or result["errors"]:
            raise RuntimeError((errors + result["errors"])[:3])
        metrics = report(result)
        if metrics["boundaries"] < {"baseline": 2, "seams": 26, "west": 6, "north": 4, "both": 8}[route]:
            raise AssertionError("Too few chunk crossings")
        print(json.dumps(dict(width=width, **metrics), ensure_ascii=False), flush=True)
        if effects:
            effects_check(p)
            if errors:
                raise RuntimeError(errors[:3])
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", type=int, choices=(960, 1280, 1920), nargs="+", default=[960, 1280])
    parser.add_argument("--route", choices=("west", "north", "both", "baseline", "seams"), default="both")
    parser.add_argument("--effects", action="store_true", help="Also test low/medium, reduced effects and visible weather")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=["--disable-background-networking"])
        try:
            print("Offline Edge", browser.version, flush=True)
            for width in args.size:
                measure(browser, width, args.route, args.effects)
        finally:
            browser.close()
