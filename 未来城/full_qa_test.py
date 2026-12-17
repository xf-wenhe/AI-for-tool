"""Offline Edge regression suite. Run python -B full_qa_test.py [inputs duel peace ...].
Optional lighting case adjusts only a synthetic save timestamp.
Each case uses a disposable profile; none opens or overwrites the player's save.
'inputs' tests native defaults then rejects and counts any pointer-lock attempts.
"""
import argparse
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright
from smoke_test import check, run as smoke


URL = Path(__file__).with_name("index.html").resolve().as_uri()
LOCK_AUDIT = """
(() => {
  // Never request or grant the permission. Report even a swallowed failure.
  const reject = function() {
    console.error("QA: requestPointerLock attempted", this.tagName);
    throw new DOMException('Pointer lock attempt forbidden', 'NotAllowedError');
  };
  for (const proto of [Element.prototype, HTMLCanvasElement.prototype]) {
    Object.defineProperty(proto, 'requestPointerLock', {value: reject, configurable: true});
  }
  document.addEventListener('pointerlockchange', () => console.error("QA: lock changed"));
})();
"""


class Session:
    def __init__(self, browser, audit=True):
        self.context = browser.new_context(offline=True, viewport=dict(width=960, height=540))
        if audit:
            self.context.add_init_script(LOCK_AUDIT)
        self.page = p = self.context.new_page()
        self.audit = audit
        self.errors = []
        self.lock_attempts = 0
        self.start = monotonic()
        p.set_default_timeout(15000)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", self.log)
        p.on("request", lambda r: self.errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        self.key, self.mouse = p.keyboard, p.mouse

    def log(self, message):
        if message.type == "error":
            self.errors.append(message.text)
            if message.text.startswith("QA: requestPointerLock"):
                self.lock_attempts += 1

    def state(self):
        return self.page.evaluate("window.neonDrift?.snapshot()")

    def wait(self, test, timeout=20000):
        self.page.wait_for_function("()=>window.neonDrift && (s=>" + test +
                                    ")(window.neonDrift.snapshot())", timeout=timeout)

    def mode(self, mode="playing"):
        self.wait(f"s.mode === '{mode}'")

    def note(self, label):
        check(not self.errors, self.errors[:4])
        check(self.page.evaluate("!document.pointerLockElement"), "mouse locked")
        s = self.state()
        print(f"  {monotonic()-self.start:.1f}s {label}: {s['mode']} "
              f"({s['x']:.1f},{s['z']:.1f}) HP={s['hp']} CR={s['credits']} "
              f"clock={s['clock']} {s['objective']}", flush=True)
        return s

    def click(self, label, selector=".nd-btn:visible"):
        self.page.locator(selector).filter(has_text=label).first.click()

    def title(self):
        self.page.goto(URL)
        self.mode("title")
        self.page.locator("#boot").wait_for(state="hidden")

    def play(self, button="进入霓城"):
        self.click(button)
        self.mode()
        self.wait("s.drawCalls>0 && s.triangles>0 && s.chunkCount===25")

    def progress(self, seconds=.25):
        self.wait(f"s.time > {self.state()['time']+seconds}")

    def talk(self, label):
        self.wait("!!s.prompt")
        self.key.press("e")
        self.mode("dialog")
        check(label in self.state()["dialogName"], "expected dialog with " + label)

    def pick(self, label, follow="playing"):
        self.click(label, ".nd-response:visible")
        self.mode(follow)

    def hold(self, key, test, sprint=False):
        if sprint:
            self.key.down("Shift")
        self.key.down(key)
        try:
            self.wait(test, 100000)
        finally:
            self.key.up(key)
            if sprint:
                self.key.up("Shift")

    def inputs(self):
        self.title()
        k, m = self.key, self.mouse
        self.click("操作指南")
        check("右键" in self.page.locator("#nd-extra").inner_text(), "missing look controls")
        k.press("Escape")
        self.click("游戏设置")
        k.press("Home")
        k.press("Tab")
        k.press("End")
        self.click("右键拖动", ".nd-choices[data-mode=lookMode] button")
        self.click("低", ".nd-choices[data-mode=quality] button")
        self.click("完成")
        self.wait("s.quality==='low' && s.sensitivity===.5 && s.volume===1")
        self.play()
        self.note("start & settings")
        m.click(480, 270)
        self.wait("s.attacks===1")
        yaw = self.state()["yaw"]
        m.move(530, 250)
        check(self.state()["yaw"] == yaw, "unheld mouse rotates camera")
        m.down(button="right")
        self.wait("s.dragging")
        m.move(665, 315, steps=5)
        self.wait(f"Math.abs(s.yaw-({yaw}))>.05")
        m.up(button="right")
        self.wait("!s.dragging")
        yaw = self.state()["yaw"]
        m.move(520, 310)
        check(self.state()["yaw"] == yaw, "rotation after right button release")
        self.hold("ArrowLeft", f"s.yaw > {yaw+.03}")
        self.note("left attack, right drag, arrows")
        for i in range(4):
            if i == 0:
                m.down(button="right")
            k.press("Escape")
            self.mode("paused")
            if i == 0:
                m.up(button="right")
                self.wait("!s.dragging")
            if i % 2:
                self.click("继续游戏")
            else:
                k.press("Escape")
            self.mode()
            self.progress()
        self.talk("织雾")
        k.press("Escape")
        self.mode()
        self.talk("织雾")
        k.press("1")
        self.mode()
        self.wait("s.target.z < -20")
        self.note("four resumes, Escape & numbered dialogue")
        k.press("p")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        self.wait("s.target.z < -20 && s.sensitivity===.5 && s.quality==='low' && s.attacks===1")
        k.press("Escape")
        self.mode("paused")
        self.click("返回主菜单")
        self.mode("title")
        self.click("新的旅程")
        self.click("保留原进度")
        self.click("新的旅程")
        self.click("确定重新开始")
        self.mode()
        self.progress()
        self.wait("s.target.z > 0 && s.attacks===0")
        self.note("continue, cancel & restart")

    def duel(self):
        smoke(self.page, True)

    def axis(self, axis, target):
        # Straight roads, initial yaw. Coast to a stop before the final approach.
        for _ in range(5):
            delta = target - self.state()[axis]
            if abs(delta) <= 1.35:
                return
            positive = delta > 0
            key = ("d" if positive else "a") if axis == "x" else ("s" if positive else "w")
            sprint = abs(delta) > 8
            stop = target - (4.5 if sprint else .6) * (1 if positive else -1)
            self.hold(key, f"s.{axis} {'>' if positive else '<'} {stop}", sprint)
            self.progress(.16)
        check(abs(self.state()[axis] - target) < 1.6, "missed approach")

    def walk(self, x, z):
        self.axis("x", x)
        self.axis("z", z)

    def courier(self, label):
        self.wait("s.stamina>95")
        self.talk("中继站")
        self.pick(label)
        order = self.note(label)
        check(order["timer"] and order["timer"] > 0, "no countdown")
        self.walk(order["target"]["x"], order["target"]["z"])
        self.talk("中继站")
        self.pick("稍事休整")
        done = self.note("delivery")
        check(done["timer"] is None and done["credits"] > order["credits"], "delivery failed")
        check(done["reputation"] == order["reputation"] + 15, "reputation not paid")
        check(done["chunkCount"] == 25, "streamed chunks out of bounds")

    def peace(self):
        self.title()
        self.play()
        self.talk("织雾")
        self.pick("接下委托")
        self.walk(2, -22.6)
        self.talk("锈鸦")
        self.pick("和谈")
        self.note("peace")
        self.walk(-5, -54)
        self.talk("记忆井")
        self.pick("修复全部录音")
        repaired = self.note("archive repaired")
        check(repaired["credits"] == 75, "incorrect repair cost")
        self.walk(5, -94)
        self.talk("广播阵列")
        self.pick("售予公司", "dialog")
        self.pick("继续探索城市")
        ending = self.note("alternate ending")
        check(ending["credits"] == 435 and ending["attacks"] == 0, "incorrect ending")
        self.walk(-6, -90)
        self.courier("邻街急件")
        self.courier("跨区专送")
        far = self.state()
        check(abs(far["z"]) > 200 and far["blockZ"] < -2, "did not reach distant relay")
        self.talk("中继站")
        self.pick("免费乘环线返回起点")
        self.wait("s.x===0 && s.z===5 && s.chunkCount===25")
        self.note("relay trip home")
        self.key.press("p")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        restored = self.note("reload after return")
        check(restored["x"] == 0 and restored["z"] == 5 and restored["stage"] == "OPEN"
              and restored["credits"] == far["credits"], "lost save on return")

    def lighting(self):
        # Explicit opt-in ONLY. A natural trip from midnight to noon takes 7m12s.
        # Change only the clock of our disposable profile, never a player's data.
        from io import BytesIO
        from PIL import Image, ImageStat

        self.title()
        self.play()
        brightness = []
        for t, label in [(153, "00"), (585, "12")]:
            self.key.press("Escape")
            self.mode("paused")
            self.click("返回主菜单")
            self.mode("title")
            self.page.evaluate("""t => {
                const k='neondrift:run:v1', s=JSON.parse(localStorage.getItem(k));
                s.time=t;
                localStorage.setItem(k,JSON.stringify(s));
            }""", t)
            self.page.reload()
            self.mode("title")
            self.play("继续旅程")
            self.progress(.65)
            now = self.note("isolated timestamp " + label)
            check(now["clock"].startswith(label + ":"), "wrong clock")
            frame = self.page.screenshot(clip=dict(x=300, y=10, width=360, height=290))
            brightness.append(ImageStat.Stat(Image.open(BytesIO(frame)).convert("L")).mean[0])
        print("  Mean luma at midnight vs noon:", brightness, flush=True)
        check(brightness[1] > brightness[0]+2, "no change to daytime luminance")

def run_case(browser, name, audit, runner=Session):
    print(f"\n{name}: {'reject and count pointer lock' if audit else 'native browser defaults'}", flush=True)
    test = runner(browser, audit)
    try:
        getattr(test, name)()
        check(not test.errors, test.errors[:5])
        if audit:
            check(test.lock_attempts == 0, "pointer permission requested")
        print(f"PASS {name}" + (f", lock attempts={test.lock_attempts}" if audit else ""), flush=True)
    except Exception:
        print("Errors:", test.errors[:5], "lock attempts:", test.lock_attempts)
        print("State:", str(test.state())[:1000])
        print("UI:", test.page.locator("body").inner_text()[:850])
        raise
    finally:
        test.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases", nargs="*", default=["inputs", "duel", "peace"])
    parser.add_argument("--channel", choices=("msedge", "chrome"), default="msedge")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, channel=args.channel, args=[
            "--disable-background-networking", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
        ])
        try:
            print(args.channel, browser.version, flush=True)
            for name in args.cases:
                check(name in ("inputs", "duel", "peace", "lighting"), "unknown case")
                if name == "inputs":
                    run_case(browser, name, False)
                run_case(browser, name, True)
        finally:
            browser.close()
