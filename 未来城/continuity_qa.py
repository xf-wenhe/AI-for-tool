"""python -B continuity_qa.py --extended
Real offline mixed city route. No synthetic saves or motion. Change directory
and disposable browser context halfway through a manual telescope exposure.
Only the test's temporary copy of the runtime is removed at exit.
"""
import argparse
import json
import math
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from playwright.sync_api import sync_playwright
from full_qa_test import check
from save_io_qa import Portable
from trials_qa import Trial
from traversal_qa import PROBE, report, stats

ROOT = Path(__file__).resolve().parent


def copy_build(dst):
    check(dst.parent == ROOT and dst.name.startswith(".qa-green-"), "unexpected test workspace")
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(r'<script defer src="([^"]+)"', html)
    check(scripts[-1] == "game.js" and "city-save-io.js" in scripts, "runtime layout changed")
    (dst / "vendor").mkdir()
    for item in ["index.html", "style.css", "favicon.svg", "vendor/THREE-LICENSE.txt", *scripts]:
        check(re.fullmatch(r"(?:vendor/)?[\w.-]+\.(?:html|css|svg|js|txt)", item), "unknown runtime item")
        source = (ROOT / item).resolve(strict=True)
        check(source.is_relative_to(ROOT), "external runtime item")
        shutil.copyfile(source, dst / item)
    return (dst / "index.html").as_uri()


def blank(page):
    data = page.evaluate("""()=>new Promise(resolve=>{
        let last; const dt=[];
        function sample(t){
            if(last!==undefined)dt.push(+(t-last).toFixed(2));
            last=t;
            if(dt.length>=120)resolve(dt);else requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
    })""")
    print("Same-session blank RAF", stats(data), flush=True)


class Journey(Portable, Trial):
    def answer_lantern(self):
        self.track("三盏纸星", "lantern")
        self.walk(-5, 21)
        self.talk("南枝")
        self.pick("看三灯换位")
        self.wait("s.signals.clue.includes('纸星藏在')")
        side = re.search(r"藏在([西中东])灯", self.state()["signals"]["clue"])[1]
        for n in (1, 2, 3):
            self.wait(f"s.signals.clue.includes('第 {n} 次')")
            a, b = re.findall(r"([西中东])灯", self.state()["signals"]["clue"])
            side = {a: b, b: a}.get(side, side)
        self.wait("s.prompt.includes('回答纸星位置')")
        self.talk("南枝")
        self.pick(side + "灯")
        self.wait("s.signals.stageShow===1 && s.credits===210 && s.reputation===16")
        self.note("three paper-lamp movements solved")

    def mount(self, riding):
        self.key.press("b")
        self.wait("s.motion.vehicle===" + str(riding).lower())

    def ride_to(self, heading, axis, dest, sampled=False):
        self.turn_right(heading)
        start = self.state()[axis]
        sign = 1 if dest > start else -1
        target = dest - sign * 4.2
        tag = axis + str(dest)
        if sampled:
            self.page.evaluate("name=>window.__routeProbe.phase(name)", tag)
        self.key.down("w")
        try:
            timeout = int(10000 + abs(start-dest)*175)
            if sampled:
                self.page.wait_for_function("""([axis,end,sign])=>{
                    const s=window.__routeProbe.last();
                    return s && (s[axis]-end)*sign>=0;
                }""", arg=[axis,target,sign], timeout=timeout)
            else:
                self.wait(f"(s.{axis}-({target}))*({sign})>=0",timeout)
            self.key.down("Space")
            self.wait("s.ride.speed===0 && s.ride.braking")
        finally:
            self.key.up("w")
            self.key.up("Space")
        here = self.note("stop " + tag)
        check(abs(here[axis]-dest)<4 and here["chunkCount"]==25 and here["heat"]==0,
              "missed open street or lost streaming")
        return here

    def aim(self, axis):
        line = self.page.locator(".nd-line")
        line.filter(has_text=axis+"：目标").wait_for()
        check(self.page.locator(".nd-exhibit-art svg[role=img]").count()==1, "missing telescope")
        # Read only the visible printed dial; never choose automatic focus (4).
        text = line.inner_text()
        direction, steps = re.search(r"建议(左转|右转|压低|抬高)(\d+)格", text).groups()
        for _ in range(int(steps)):
            self.key.press("1" if direction in ("左转","压低") else "2")
        line.filter(has_text="已对准").wait_for()
        check("辅助" not in line.inner_text(), "expected manual adjustment")
        print("  manual", axis, direction, steps, flush=True)
        self.key.press("3")

    def capture(self, plate, resume=False, pause=False):
        self.talk("星潮望远镜")
        self.key.press(str(plate))
        if not resume:
            self.aim("方位")
        self.page.locator(".nd-line").filter(has_text="仰角：目标").wait_for()
        if not pause:
            self.aim("仰角")
            self.page.locator(".nd-line").filter(has_text="曝光完成").wait_for()
        self.note("locked azimuth" if pause else "manual plate "+str(plate))
        self.key.press("Escape")
        self.mode()

    def depart(self):
        self.title()
        check(self.raw() is None, "source is not a clean context")
        self.play()
        self.answer_lantern()
        self.axis("x",0)
        self.mount(True)
        self.ride_to(0,"z",0)
        self.ride_to(-math.pi/2,"x",96)
        here = self.ride_to(0,"z",-219)
        check(here["ride"]["distance"] > 310,"skipped a street")
        self.mount(False)
        self.axis("z",-219)
        self.axis("x",127)
        self.axis("z",-217)
        self.capture(1)
        self.capture(2,pause=True)
        self.track("未寄出的风铃","letters")
        self.key.press("v")
        self.wait("s.firstPerson && s.exhibits.plates===1 && s.credits===228")
        self.note("letter goal with second plate half focused")
        self.key.press("p")
        self.key.press("Escape")
        self.mode("paused")
        self.press("返回主菜单")
        self.mode("title")
        self.open_files()
        raw = self.export("导出当前进度")
        progress = json.loads(raw)["progress"]
        plates = progress["exhibits"]["plates"]
        check(plates[0]["stage"]==2 and plates[1]["stage"]==1 and plates[2] is None,
              "partial focus not saved")
        check(progress["spectrum"]["showEnd"]==1 and progress["civic"]["track"]=="letters",
              "side activity not saved")
        return raw

    def transfer(self,url,raw):
        self.page.goto(url)
        self.mode("title")
        check(self.raw() is None, "destination should have no save")
        self.open_files()
        self.review(raw)
        self.confirm.click()
        self.page.locator("[data-save-source]").wait_for(state="detached")
        stored = json.loads(raw)
        check(json.loads(self.raw())==stored,"export and imported v1 objects differ")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        self.progress(.3)
        s = self.note("new game directory and new profile")
        check(s["firstPerson"] and s["signals"]["stageShow"]==1 and s["exhibits"]["plates"]==1,
              "camera or progress missing")
        check(s["credits"]==228 and s["reputation"]==21 and not s["ride"], "reward duplicated")
        check(s["target"]["x"]==-27 and s["target"]["z"]==-69, "letter goal lost")
        check("书库" in self.page.locator("#nd-objective").inner_text(), "HUD lost letter goal")
        for axis in ("x","z"):
            check(abs(s[axis]-stored["player"][axis])<.01,"arrival moved")
        self.capture(2,resume=True)
        self.capture(3)
        self.wait("s.exhibits.plates===3 && s.credits===264 && s.reputation===31")
        self.key.press("v")
        self.wait("!s.firstPerson")
        self.axis("z",-219)
        self.axis("x",96)
        self.mount(True)

    def streets(self, extended):
        baseline = self.page.evaluate(PROBE)
        print("  sampler", baseline, flush=True)
        self.page.wait_for_function("()=>!!window.__routeProbe.last()")
        heap = []
        def mark():
            heap.append(self.page.evaluate("performance.memory?.usedJSHeapSize??null"))
        mark()
        half = math.pi/2
        if extended:
            road = [(0,"z",-384),(-half,"x",480),(-math.pi,"z",192),(half,"x",-384),
                    (0,"z",-192),(-half,"x",-192),(-math.pi,"z",27)]
        else:
            self.turn_right(-half)
            road = [(-math.pi,"z",0),(half,"x",-192)]
        for heading,axis,end in road:
            self.ride_to(heading,axis,end,True)
            mark()
        readings = self.page.evaluate("window.__routeProbe.done()")
        info = report(readings)
        print("  road RAF", info["overall"], "distance", info["distance_m"],
              "metres; elapsed", info["seconds"], "seconds; seams", info["boundaries"],
              "samples", info["samples"], "peak draws", info["peak_draw"],
              "weather", info["weather"], "coarse heap bytes", heap,flush=True)
        check(not readings["errors"], readings["errors"][:2])
        check(info["distance_m"] > (2680 if extended else 465), "insufficient real travel")
        check(info["boundaries"] >= (23 if extended else 4), "insufficient transitions")
        if extended:
            self.turn_right(half)
        self.turn_right(0)
        self.mount(False)

    def harbour(self):
        self.axis("x",-192)
        self.axis("z",27)
        self.walk(-165,20)
        self.axis("x",-167)
        self.talk("归流灯笺")
        for _ in range(4):
            self.key.press("1")
        self.page.locator(".nd-line").filter(has_text="确认后不可改写").wait_for()
        self.key.press("1")
        self.page.locator(".nd-line").filter(has_text="归航印已收录").wait_for()
        self.note("water letter and return seal")
        self.key.press("Escape")
        self.mode()
        self.reload_save()
        final = self.note("continued with all discoveries")
        check(final["credits"]==296 and final["reputation"]==39 and final["chunkCount"]==25,
              "wrong final reward/stream")
        check(final["signals"]["stageShow"]==1 and final["exhibits"]["seal"] and
              final["exhibits"]["note"]==dict(i=0,to=0,path=0), "wrong gallery state")
        check(any("归航印" in x["name"] for x in final["journal"]["discoveries"]),
              "journal seal missing")
        check(final["target"]["x"]==-27 and final["target"]["z"]==-69 and final["triangles"]>0,
              "letter objective or rendering lost")


def run(browser,url,extended):
    payload = None
    for leg in ("before","after"):
        session = Journey(browser,audit=True)
        try:
            if leg=="before":
                blank(session.page)
                payload=session.depart()
            else:
                session.transfer(url,payload)
                session.streets(extended)
                session.harbour()
            check(not session.errors and not session.lock_attempts,session.errors[:4])
            print("PASS", leg, "pointer-lock requests",session.lock_attempts,flush=True)
        except Exception:
            print("Errors",session.errors[:4])
            print("Snapshot",str(session.state())[:500])
            print("UI",session.page.locator("body").inner_text()[:820])
            raise
        finally:
            session.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extended",action="store_true")
    args=parser.parse_args()
    start=monotonic()
    with TemporaryDirectory(prefix=".qa-green-",dir=ROOT) as directory:
        index=copy_build(Path(directory).resolve())
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel="msedge",headless=True,
                                        args=["--disable-background-networking"])
            try:
                print("Offline Edge",browser.version,flush=True)
                run(browser,index,args.extended)
            finally:
                browser.close()
    print("PASS continuity total",round(monotonic()-start,1),"seconds",flush=True)
