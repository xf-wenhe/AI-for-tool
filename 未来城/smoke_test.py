"""NEON//DRIFT offline smoke test. python smoke_test.py [--extended]

Requires Python Playwright, Pillow and installed Edge (or --channel chrome).
No web server, global profile, network access, game patches or teleportation.
"""
import argparse
from io import BytesIO
from pathlib import Path
from time import monotonic

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def run(page, extended):
    start = monotonic()
    key = page.keyboard
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.set_default_timeout(15000)

    def read():
        return page.evaluate("window.neonDrift?.snapshot()")

    def wait(condition, timeout=15000):
        page.wait_for_function("() => window.neonDrift && (s => " + condition +
                               ")(window.neonDrift.snapshot())", timeout=timeout)

    def report(step):
        check(not errors, errors[:5])
        s = read()
        print(f"{monotonic()-start:.1f}s {step}: {s['mode']} ({s['x']:.1f}, {s['z']:.1f}) "
              f"HP={s['hp']} credits={s['credits']} chunks={s['chunkCount']} {s['objective']}",
              flush=True)
        return s

    def frame():
        # Exclude most of the HUD, so a blank scene cannot pass on the UI overlay alone.
        w, h = page.viewport_size["width"], page.viewport_size["height"]
        shot = page.screenshot(clip=dict(x=w//3, y=h//3, width=w//3, height=h//3))
        image = Image.open(BytesIO(shot)).convert("RGB")
        check(image.convert("L").entropy() > 2, "blank/flat scene in center")
        return image

    def hold(button, until, sprint=False, timeout=15000):
        if sprint:
            key.down("Shift")
        key.down(button)
        try:
            wait(until, timeout)
        finally:
            key.up(button)
            if sprint:
                key.up("Shift")

    def enter(label):
        wait("s.mode === 'title'")
        page.locator("#boot").wait_for(state="hidden")
        page.locator(".nd-btn.primary:visible").filter(has_text=label).first.click()
        wait("s.mode === 'playing' && s.drawCalls > 0 && s.triangles > 0")
        page.locator("#nd-live:not([hidden])").wait_for(state="attached")
        check(page.locator("#nd-objective").inner_text().strip(), "missing HUD objective")

    def choose(name, option=1, ending=False):
        wait("!!s.prompt")
        key.press("e")
        wait("s.mode === 'dialog'")
        check(name in read()["dialogName"], "unexpected NPC; expected " + name)
        choice = page.locator(".nd-response:visible").nth(option - 1)
        print(f"  {name}: {choice.inner_text().strip()}", flush=True)
        choice.click()
        if ending:
            wait("s.mode === 'dialog' && s.credits >= 300")
            page.locator(".nd-response:visible").first.click()
        wait("s.mode === 'playing'")

    try:
        page.goto(Path(__file__).with_name("index.html").resolve().as_uri())
        enter("进入霓城")
        spawn = report("start")
        print(f"  draw calls: {spawn['drawCalls']}; triangles: {spawn['triangles']}", flush=True)
        check(spawn["hp"] > 0 and spawn["objective"] and spawn["prompt"], "bad spawn")
        old = frame()
        key.press("v")
        wait("s.firstPerson !== " + str(spawn["firstPerson"]).lower())
        check(ImageChops.difference(old, frame()).convert("L").getextrema()[1] > 10, "unchanged view")
        key.press("v")
        key.press("Space")
        wait("s.y > .1")
        wait("s.y < .05")
        key.press("m")
        wait("s.muted")
        key.press("Escape")
        wait("s.mode === 'paused'")
        page.locator(".nd-btn.primary:visible").first.click()
        wait("s.mode === 'playing'")
        choose("织雾")
        wait("s.target && s.target.z < -15")
        accepted = report("accepted")
        check(accepted["objective"] != spawn["objective"], "objective did not change")
        hold("d", "s.x >= 1.85")
        hold("w", "s.z <= -18", sprint=True, timeout=45000)
        hold("w", "s.z <= -22.25")
        # Let movement inertia settle before checking the persisted position.
        wait(f"s.time > {read()['time'] + .3}")
        saved = report("arrived at rival")
        save = "localStorage.getItem('neondrift:run:v1')"
        before = page.evaluate(save)
        key.press("p")
        page.wait_for_function("v => " + save + " && " + save + " !== v", arg=before)
        wait("s.hasSave")
        page.reload()
        enter("继续旅程")
        restored = report("restored")
        for axis in ("x", "z"):
            check(abs(restored[axis] - saved[axis]) < 0.6, "save lost position")
        check(restored["target"]["z"] == saved["target"]["z"], "save lost mission state")
        choose("锈鸦", 2)
        previous = read()["attacks"]
        deadline = monotonic() + 45
        while monotonic() < deadline:
            key.press("f")
            page.wait_for_timeout(125)
            state = read()
            if state["mode"] != "playing" or (state["target"] and state["target"]["z"] < -45):
                break
        result = report("duel")
        check(result["attacks"] > previous, "no melee feedback")
        check(result["hp"] > 0 and result["target"]["z"] < -45, "duel did not advance")

        if extended:
            hold("a", "s.x <= -4.9")
            hold("w", "s.z <= -53.35", sprint=True, timeout=55000)
            choose("记忆井")
            report("recovered")
            hold("d", "s.x >= 4.9")
            hold("w", "s.z <= -93.4", sprint=True, timeout=65000)
            choose("广播阵列", ending=True)
            ending = report("ending")
            check(ending["credits"] > result["credits"], "no mission reward")
            for boundary in (-150, -250):
                hold("w", f"s.z <= {boundary}", sprint=True, timeout=180000)
                moved = report("streaming")
                check(moved["chunkCount"] == 25, "unexpected chunk count")
                check(moved["triangles"] > 0 and moved["blockZ"] == boundary//96, "scene did not stream")
            frame()
        hold("ArrowLeft", f"s.yaw > {read()['yaw'] + .02}")
        report("PASS")
    except Exception:
        print("Snapshot:", str(read())[:1300], "\nBrowser errors:", errors[:5])
        print("Visible UI:", page.locator("body").inner_text()[:600])
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extended", action="store_true", help="finish the quest and sprint across districts")
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="msedge")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True, args=[
            "--disable-background-networking", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
        ])
        try:
            context = browser.new_context(offline=True, viewport=dict(width=960, height=540))
            run(context.new_page(), args.extended)
        finally:
            browser.close()
