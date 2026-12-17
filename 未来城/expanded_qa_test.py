"""Independent NEON//DRIFT expansion QA. Run: python -B expanded_qa_test.py
Cases: camera (default browser + lock audit), signals, legacy.
Only legacy injects a fixture: one pre-expansion v1 save in a disposable profile.
No player profile, network, coverage cheats, runtime patches or permission grants.
"""
import argparse
import re

from playwright.sync_api import sync_playwright
from full_qa_test import Session, check, run_case


class Expanded(Session):
    def reload_save(self):
        self.key.press("p")
        self.wait("s.hasSave")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")

    def book(self, key="j"):
        self.key.press(key)
        self.page.locator("#nd-extra.nd-atlas .nd-book").wait_for(state="visible")
        self.mode("paused")

    def page_num(self, n):
        self.key.press(str(n))
        self.page.locator(f"#nd-page-{n-1}[aria-selected=true]").wait_for(state="visible")

    def track(self, title, uid, tab=1):
        self.book()
        self.page_num(tab)
        self.click(title, ".nd-book .nd-row")
        self.page.locator(f'.nd-book button[data-track="{uid}"]').click()
        self.page.locator(".nd-book .nd-row[data-tracked=true]").filter(has_text=title).first.wait_for()
        self.key.press("Escape")
        self.mode()

    def frozen(self):
        before = self.state()
        self.mouse.move(2, 120, steps=4)
        self.mouse.move(958, 320, steps=5)
        after = self.state()
        for k in ("time", "x", "z", "yaw", "pitch"):
            check(after[k] == before[k], f"{k} changed while {before['mode']}")
        check(not after["edgeTurn"], "edge still rotating")

    def camera(self):
        self.title()
        self.frozen()
        self.play()
        k, m = self.key, self.mouse
        s = self.note("default mouse")
        check(s["lookMode"] == "move" and not s["invertY"], "not free look by default")
        m.move(400, 210)
        self.progress()
        check(self.state()["yaw"] == s["yaw"], "calibration jumped")
        m.move(560, 290, steps=7)
        self.progress()
        moved = self.state()
        check(moved["yaw"] < s["yaw"]-.2 and moved["pitch"] < s["pitch"]-.1,
              "mouse movement did not turn view")
        for x, sign in [(958, 1), (1, -1)]:
            m.move(x, 270, steps=4)
            self.wait(f"s.edgeTurn*({sign})>.8")
            self.progress(.35)
            yaw = self.state()["yaw"]
            self.progress(.26)
            turn = (yaw - self.state()["yaw"]) * sign
            check(turn > .2 or turn < -5, "no continuous edge turn")
            m.move(480, 270, steps=5)
            self.wait("s.edgeTurn===0")
        self.progress(.4)
        self.note("both edge turns, recenter")
        self.talk("织雾")
        self.frozen()
        k.press("Escape")
        self.mode()
        self.book("Tab")
        self.frozen()
        for n in (2, 3, 4, 1):
            self.page_num(n)
        k.press("j")
        self.mode()
        k.press("Escape")
        self.mode("paused")
        self.frozen()
        self.click("城市手账")
        self.page.locator("#nd-extra.nd-atlas .nd-book").wait_for()
        k.press("Escape")
        self.mode("paused")
        self.click("游戏设置")
        self.click("反转", "[data-mode=invertY] button")
        self.click("开", "[data-mode=reducedEffects] button")
        self.click("完成")
        self.click("继续游戏")
        self.mode()
        self.reload_save()
        self.wait("s.invertY && s.reducedEffects && s.lookMode==='move'")
        start = self.state()
        m.move(440, 175)
        m.move(440, 265, steps=6)
        self.progress()
        check(self.state()["pitch"] > start["pitch"]+.1, "inverted Y did not persist")
        self.note("menus and dialogs freeze, J/Tab, inverted Y and reduced effects persisted")

    def paper_retry(self):
        self.track("三盏纸星", "lantern")
        self.walk(-5, 21)
        self.talk("南枝")
        self.pick("看三灯换位")
        # Read the HUD, never private puzzle state. Intentionally pick a wrong
        # answer, then test that the refusal and negotiation paths stay usable.
        self.wait("s.signals.clue.includes('纸星藏在')")
        side = re.search(r"藏在([西中东])灯", self.state()["signals"]["clue"])[1]
        for n in (1, 2, 3):
            self.wait(f"s.signals.clue.includes('第 {n} 次')")
            a, b = re.findall(r"([西中东])灯", self.state()["signals"]["clue"])
            side = {a: b, b: a}.get(side, side)
        self.wait("s.prompt.includes('回答纸星位置')")
        self.talk("南枝")
        self.pick(("西" if side != "西" else "东")+"灯", "dialog")
        self.wait("s.signals.missedShows===1 && !s.signals.stageShow")
        self.page.locator(".nd-response").filter(has_text="再试一次").wait_for()
        self.key.press("Escape")
        self.mode()
        self.reload_save()
        self.wait("s.signals.missedShows===1 && !s.signals.stageShow && s.credits===120")
        self.talk("南枝")
        self.pick("先谈谈场地", "dialog")
        self.pick("让大家都回家", "dialog")
        self.pick("换个主意", "dialog")
        self.pick("孩子演影戏")
        self.wait("s.signals.stageShow===2 && s.credits===190")
        self.note("paper wrong answer persisted; second chance by negotiation")

    def secret(self, count):
        s = self.note(f"{count} distinct readings")
        info = s["signals"]
        check(info["count"] == count and len(info["samples"]) == count, "bad reading count")
        check(info["solved"] == (count == 3), "secret gating")
        if count == 3:
            check(info["fix"] and "调频器" in str(s["target"]), "lost receiver marker")
            return info["fix"]
        check("fix" not in info, "receiver exposed in diagnostics")
        for key in ("target", "sites", "journal", "mapPoints"):
            check("失落的调频器" not in str(s[key]), "receiver exposed in " + key)
        saved = self.page.evaluate("JSON.parse(localStorage.getItem('neondrift:run:v1'))")
        run = saved["progress"]["spectrum"]["run"]
        check(not any(k in run for k in ("fix", "x", "z", "receiver")), "receiver in save")

    def signals(self):
        self.title()
        self.play()
        self.paper_retry()
        self.track("频谱测绘", "radio")
        # Before the fixer, walk west. No fixtures or teleports in this case.
        self.axis("z", 5)
        self.walk(-91, 5)
        self.talk("测绘台")
        self.pick("潮声")
        self.talk("测绘台")
        self.pick("开启自动定向")
        self.wait("s.signals.count===1")
        self.secret(1)
        self.talk("测绘台")
        self.pick("标记下一座台站")
        self.secret(1)
        self.walk(-187, 5)
        self.talk("测绘台")
        self.pick("开启辅助")
        self.wait("s.signals.count===2")
        self.secret(2)
        self.reload_save()
        self.secret(2)
        self.walk(-187, 101)
        self.talk("测绘台")
        self.pick("开启辅助")
        self.wait("s.signals.count===3")
        fix = self.secret(3)
        self.axis("z", 48)
        self.walk(fix["x"], fix["z"])
        self.talk("调频器")
        self.pick("先听两边条件", "dialog")
        self.pick("我决定了", "dialog")
        self.pick("云轨专频")
        self.wait("s.signals.tags[0]?.owner==='云轨专频' && s.credits===400")
        self.reload_save()
        self.wait("s.signals.tags[0]?.mode==='潮声' && !s.signals.active && s.credits===400")
        self.wait("s.signals.stageShow===2 && s.journal.factions.some(f=>f.name==='云轨专频' && f.value===1)")
        self.note("cold start: cloud rail channel, reward and archive persisted")

    def legacy(self):
        self.title()
        # Representative original save from the broadcast ending, predating
        # civic and spectrum. Only the isolated browser context receives this.
        old = {
            "version": 1, "yaw": 0, "pitch": -.09, "time": 42,
            "firstPerson": False, "attacks": 4,
            "player": dict(x=5.4, y=0, z=-93.6, hp=88, maxHp=100, stamina=100, credits=300, heat=0),
            "progress": dict(stage=4, path=2, ending=1, rep=57, jobs=0, wins=1, echoes=0,
                             health=0, power=0, rescued=False, job=None, found=[]),
        }
        self.page.evaluate("v=>localStorage.setItem('neondrift:run:v1', JSON.stringify(v))", old)
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        s = self.note("v1 save without expansions")
        check(s["credits"] == 300 and s["hp"] == 88 and s["reputation"] == 57 and
              s["attacks"] == 4 and s["x"] == 5.4 and s["z"] == -93.6, "v1 checkpoint changed")
        self.track("没有末班车", "night")
        self.reload_save()
        self.wait("s.target.x===14 && s.target.z===-102 && s.journal.entries.some(t=>t.id==='night' && t.tracked)")
        self.walk(14, -100)
        self.talk("闻笛")
        self.pick("接下委托")
        self.note("station")
        self.axis("z", -96)
        self.walk(48, -123)
        self.axis("x", 69)
        self.talk("青禾")
        self.pick("带走联署")
        self.note("glasshouse")
        self.walk(96, -69)
        self.axis("x", 69)
        self.talk("岑铁")
        self.pick("代付押金")
        self.wait("s.credits===225")
        self.note("dock permit")
        self.walk(48, -27)
        self.axis("x", 27)
        self.talk("阿萍")
        self.pick("鲜蔬专列", "dialog")
        self.pick("现在就搭车", "dialog")
        self.pick("前往云上花房")
        self.wait("s.x===69 && s.z===-121 && s.credits===485")
        self.note("fresh produce ending: immediate free rail")
        self.talk("青禾")
        self.pick("出示车票", "dialog")
        self.pick("前往北环站台")
        self.wait("s.x===14 && s.z===-100")
        self.reload_save()
        self.wait("s.journal.stats.some(t=>t.label==='乘车' && t.value===2) && s.credits===485")
        self.wait("s.journal.entries.some(t=>t.id==='night' && t.state==='done')")
        self.note("rail pass, trip count and ending persisted")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases", nargs="*", default=["camera", "signals", "legacy"])
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, channel="msedge", args=[
            "--disable-background-networking", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
        ])
        try:
            print("Offline Edge", browser.version, flush=True)
            for name in args.cases:
                check(name in ("camera", "signals", "legacy"), "unknown test")
                if name == "camera":
                    run_case(browser, name, False, Expanded)
                run_case(browser, name, True, Expanded)
        finally:
            browser.close()
