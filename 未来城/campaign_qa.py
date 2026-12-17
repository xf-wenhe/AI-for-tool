"""python -B campaign_qa.py
Both campaigns in one fresh, disposable offline Edge session. No fixtures,
runtime patches or permission grants. Every trip uses WASD except two in-game
ticket dialogues; the only storage access is reading the game's own save.
"""
from time import monotonic

from playwright.sync_api import sync_playwright

from expanded_qa_test import Expanded
from full_qa_test import check, run_case


class CityRun(Expanded):
    def saved(self):
        return self.page.evaluate("JSON.parse(localStorage.getItem('neondrift:run:v1'))")

    @staticmethod
    def stats(s):
        return {row["label"]: row["value"] for row in s["journal"]["stats"]}

    @staticmethod
    def entry(s, name):
        return next(row for row in s["journal"]["entries"] if row["id"] == name)

    def checkpoint(self, label):
        self.progress(.35)
        self.key.press("p")
        self.wait("s.hasSave && !s.motion.moving")
        before = self.saved()
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        self.key.press("p")
        after = self.saved()
        state = self.note(label)
        check(before["progress"] == after["progress"], "campaign state changed on continue")
        for key in ("firstPerson", "yaw", "pitch", "attacks"):
            check(abs(before[key] - after[key]) < .0001, "lost " + key)
        for key in ("hp", "maxHp", "credits", "x", "z", "heat"):
            check(abs(before["player"][key] - after["player"][key]) < .001, "lost " + key)
        check(after["time"] >= before["time"] and state["chunkCount"] == 25, "clock or stream")
        check(state["lookMode"] == "move" and not state["ride"], "changed controls")
        return state, after["progress"]

    def controls(self):
        m = self.mouse
        s = self.note("fresh third-person start")
        check(not s["firstPerson"] and s["lookMode"] == "move" and s["attacks"] == 0,
              "wrong initial controls")
        check(s["stage"] == "01 / 04" and s["credits"] == 120, "not the beginning")
        check(self.entry(s, "night")["state"] == "locked", "sequel already open")
        m.move(430, 245)
        self.progress(.15)
        check(abs(self.state()["yaw"]) < .001, "initial pointer jump")
        m.move(550, 245, steps=6)
        self.progress(.3)
        turned = self.state()["yaw"]
        check(turned < -.42 and not self.state()["dragging"], "free look unavailable")
        # Undo that turn with the right-drag fallback and face up the avenue.
        m.down(button="right")
        self.wait("s.dragging")
        m.move(550 + round(turned/.0045), 245, steps=6)
        m.up(button="right")
        self.wait("!s.dragging && Math.abs(s.yaw)<.003")
        self.key.press("v")
        self.wait("s.firstPerson")
        self.note("first person; hover and right drag")

    def duel(self, name, take_hit=False):
        self.wait("s.stamina>92")
        start = self.state()
        self.talk(name)
        if "岑铁" in name:
            self.pick("拿出街坊的证词", "dialog")
            self.page.locator(".nd-response").filter(has_text="街坊联署").wait_for()
            self.pick("再谈条件", "dialog")
        self.pick("公平对练")
        self.wait("!!s.hostile")
        check(name in self.state()["hostile"]["name"], "wrong opponent")
        # A controlled hit lets us verify the second ending's free treatment.
        if take_hit:
            self.wait("s.hp < " + str(start["hp"]))
        deadline = monotonic() + 25
        while monotonic() < deadline:
            s = self.state()
            if not s["hostile"] or s["mode"] != "playing":
                break
            self.key.press("f")
            self.page.wait_for_timeout(115)
        done = self.note("won fair duel: " + name)
        check(done["hp"] > 0 and not done["hostile"] and done["heat"] == 0,
              "stuck, defeated or wanted")
        check(done["attacks"] > start["attacks"] and self.stats(done)["对练"] ==
              self.stats(start)["对练"] + 1, "no actual duel win")
        return done

    def echo(self):
        self.talk("织雾")
        self.pick("接下委托")
        self.walk(2, -22)
        rival = self.duel("锈鸦", take_hit=True)
        check(rival["stage"] == "03 / 04" and rival["reputation"] == 8, "lost key")
        self.walk(-5, -54)
        self.talk("记忆井")
        self.pick("修复全部录音")
        self.wait("s.credits===75 && s.reputation===28")
        self.note("paid to restore lost voices")
        self.walk(5, -94)
        self.talk("广播阵列")
        self.pick("免费归还", "dialog")
        check("孩子" in self.page.locator(".nd-line").inner_text(), "no restoration consequence")
        self.note("public broadcast outcome")
        self.pick("追踪新委托")
        self.wait("s.target.x===14 && s.target.z===-102")
        s, d = self.checkpoint("chapter boundary: echo -> last train")
        check(s["credits"] == 255 and s["reputation"] == 73 and s["firstPerson"], "echo reward")
        check((d["stage"], d["path"], d["ending"], d["rescued"]) == (4, 2, 1, True),
              "wrong echo history")
        check(self.entry(s, "echo")["state"] == "done" and self.entry(s, "night")["tracked"],
              "lost night objective")
        check(s["target"]["x"] == 14 and s["target"]["z"] == -102, "wrong station")
        self.key.press("v")
        self.wait("!s.firstPerson")

    def night(self):
        self.walk(14, -100)
        self.talk("闻笛")
        check("报站声" in self.page.locator(".nd-line").inner_text(), "wrong broadcast remembered")
        self.pick("你还留着车票", "dialog")
        self.pick("再听听委托", "dialog")
        self.pick("接下委托")
        self.note("station ticket backstory and second campaign")
        self.axis("z", -96)
        self.walk(48, -123)
        self.axis("x", 69)
        self.talk("青禾")
        self.pick("带走联署")
        self.note("carried the garden petition")
        self.walk(96, -69)
        self.axis("x", 69)
        self.axis("z", -67)
        dock = self.duel("岑铁")
        check(dock["credits"] == 255 and dock["reputation"] == 82, "permit fee or reward")
        check("阿萍" in dock["target"]["label"], "permit did not advance story")
        self.axis("z", -69)
        self.walk(48, -27)
        self.axis("x", 27)
        self.talk("阿萍")
        self.pick("夜班通勤", "dialog")
        check("终身票" in self.page.locator(".nd-line").inner_text(), "missing ticket")
        self.note("night commuter ending")
        self.pick("现在就搭车", "dialog")
        self.pick("前往北环站台")
        self.wait("s.x===14 && s.z===-100")
        self.talk("闻笛")
        check("医疗免费" in self.page.locator(".nd-line").inner_text(), "missing policy")
        self.pick("出示车票", "dialog")
        self.pick("前往灯汐夜市")
        self.wait("s.x===27 && s.z===-25")
        s, d = self.checkpoint("both campaigns and two ticket journeys")
        check(s["credits"] == 395 and s["reputation"] == 117 and not s["firstPerson"],
              "night outcome or camera lost")
        civic = d["civic"]
        check((civic["night"], civic["permit"], civic["policy"], civic["rides"]) == (4, 2, 1, 2),
              "wrong civic history")
        check(self.stats(s)["对练"] == 2 and self.stats(s)["乘车"] == 2, "statistics lost")
        check(all(self.entry(s, x)["state"] == "done" for x in ("echo", "night")), "story rolled back")
        seen = {row["name"] for row in s["journal"]["discoveries"]}
        check({"无日期车票", "北环站台", "云上花房", "云轨船坞", "灯汐夜市"} <= seen,
              "missing itinerary: " + str(seen))

    def treatment(self):
        self.axis("z", -27)
        self.walk(6.5, -7)
        self.talk("栗")
        self.page.locator(".nd-response").filter(has_text="恢复全部生命 · 免费").wait_for()
        self.pick("恢复全部生命")
        self.wait("s.hp===s.maxHp && s.credits===395")
        final, saved = self.checkpoint("night policy honored: no-cost healing")
        check(final["hp"] == 100 and saved["wins"] == 2 and saved["civic"]["rides"] == 2,
              "treatment not saved")
        print("  Final: CR", final["credits"], "rep", final["reputation"],
              "wins", saved["wins"], "rides", saved["civic"]["rides"], "F attacks", final["attacks"])

    def campaigns(self):
        self.title()
        check(self.saved() is None and not self.state()["hasSave"], "expected a fresh browser context")
        self.play()
        self.controls()
        self.echo()
        self.night()
        self.treatment()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True,
                                     args=["--disable-background-networking"])
        try:
            print("Offline Edge", browser.version, flush=True)
            run_case(browser, "campaigns", False, CityRun)
        finally:
            browser.close()