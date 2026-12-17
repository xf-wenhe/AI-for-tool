"""Isolated Windows Edge frame pacing probe. No profile or save files are reused."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

FRAME_PROBE = """({duration}) => new Promise(resolve => {
 const frames = [];
 const start = performance.now();
 let prior = start;
 function next(ts) {
   frames.push(ts - prior); prior = ts;
   if (ts - start < duration) { requestAnimationFrame(next); return; }
   const ordered = frames.slice(2).sort((a,b)=>a-b);
   const q = p => ordered[Math.min(ordered.length - 1, Math.floor(ordered.length*p))] || 0;
   resolve({frames: ordered.length, median_ms:+q(.5).toFixed(2),
            p95_ms:+q(.95).toFixed(2),
            estimated_fps:+(1000/(q(.5)||1000)).toFixed(1)});
 }
 requestAnimationFrame(next);
})"""

def sample(browser, size, duration):
    w, h = size
    context = browser.new_context(viewport={"width": w, "height": h}, offline=True)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((Path(__file__).resolve().parent / "index.html").as_uri(), wait_until="load")
    page.locator("#boot").wait_for(state="hidden")
    renderer = page.evaluate("""() => {
        const c = document.getElementById('game');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (!gl) return 'Unavailable';
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'Renderer hidden';
    }""")
    page.locator(".nd-btn.primary:visible").first.click()
    page.wait_for_function("window.neonDrift.snapshot().mode==='playing'")
    page.wait_for_timeout(850)
    start = page.evaluate("window.neonDrift.snapshot()")
    still = page.evaluate(FRAME_PROBE, {"duration": duration})
    page.keyboard.down("KeyW")
    try:
        moving = page.evaluate(FRAME_PROBE, {"duration": duration})
    finally:
        page.keyboard.up("KeyW")
    end = page.evaluate("window.neonDrift.snapshot()")
    context.close()
    travel = ((start["x"]-end["x"])**2 + (start["z"]-end["z"])**2)**0.5
    if errors or not end["drawCalls"] or travel < 1 or end["chunkCount"] > 25:
        raise RuntimeError(f"Unhealthy runtime: errors={errors[:3]}, travel={travel:g}, metrics={end}")
    return {"size": f"{w}x{h}", "renderer": renderer, "idle": still, "walk": moving,
            "walk_m": round(travel, 2), "draw_calls": end["drawCalls"],
            "triangles": end["triangles"], "active_chunks": end["chunkCount"]}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--swiftshader", action="store_true", help="Explicitly use software rendering for comparison")
    parser.add_argument("--ms", type=int, default=2700)
    args = parser.parse_args()
    if not 1000 <= args.ms <= 12000:
        parser.error("--ms must be between 1000 and 12000")
    flags = ["--disable-background-networking"]
    if args.swiftshader:
        flags += ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
    with sync_playwright() as tools:
        b = tools.chromium.launch(channel="msedge", headless=True, args=flags)
        try:
            for size in ((960, 540), (1280, 720)):
                print(json.dumps(sample(b, size, args.ms), ensure_ascii=False), flush=True)
        finally:
            b.close()
