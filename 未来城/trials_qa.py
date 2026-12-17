"""Actual 576 m lap from a new offline save: python -B trials_qa.py

No runtime injection or fast travel. The scooter follows ordinary W/Space
controls with four right-button mouse turns. Timings are local personal bests.
"""
import argparse
import math

from playwright.sync_api import sync_playwright

from expanded_qa_test import Expanded
from full_qa_test import check, run_case


class Trial(Expanded):
    def board(self, practice):
        self.axis("z", 42)
        self.axis("x", 8)
        self.talk("环街计时站")
        self.pick("霓环初航", "dialog")
        self.pick("自由练习" if practice else "个人计时")
        self.wait("s.trials.active && !s.trials.started")
        self.axis("x", 0)
        self.key.press("b")
        self.wait("s.motion.vehicle && s.ride.kmh===0")
        self.progress(.3)
        trial=self.note("free practice" if practice else "armed")["trials"]
        check(trial["practice"]==practice and trial["total"]==6,"wrong event")
        check(trial["elapsedMs"]==(None if practice else 0),"premature timer")

    def go(self, condition, passed=None):
        k=self.key
        k.down("w")
        try:
            self.wait(condition,timeout=60000)
            k.down("Space")
            self.wait("s.ride.speed===0 && s.ride.braking")
        finally:
            k.up("w")
            k.up("Space")
        current=self.state()
        if passed is not None:
            t=current["trials"]
            check(t["active"] and t["started"] and t["passed"]==passed and not t["missed"],
                  "missed a gate "+str(t))
            self.note("through gate "+str(passed))
        return current

    def turn_right(self, direction):
        # Align with the next street using only real mouse input.
        def gap():
            a=direction-self.state()["yaw"]
            return math.atan2(math.sin(a),math.cos(a))
        for _ in range(3):
            if abs(gap())<.003:
                break
            delta=round(-gap()/.0045)
            check(abs(delta)<=390,"unexpected steering correction")
            self.mouse.move(480,250)
            self.mouse.down(button="right")
            self.mouse.move(480+delta,250,steps=5)
            self.mouse.up(button="right")
        check(abs(gap())<.004,"could not steer into next road")

    def unpin(self):
        self.book()
        self.page_num(1)
        self.click("潮行计时赛", ".nd-book .nd-row")
        button=self.page.locator('.nd-book button[data-track="trials"]')
        check(button.get_attribute("aria-pressed")=="true","lost the trial pin")
        before=self.state()["trials"]
        button.click()
        check(button.get_attribute("aria-pressed")=="false","could not clear pin")
        check(before==self.state()["trials"],"journal changed race while paused")
        self.key.press("Escape")
        self.mode()

    def lap(self):
        self.title()
        self.play()
        initial=self.state()
        self.track("潮行计时赛", "trials")
        self.board(True)
        trial=self.go("s.z<24",0)["trials"]
        check(trial["elapsedMs"] is None,"practice clock active")
        self.unpin()
        self.reload_save()
        old=self.note("aborted practice, previous main objective")
        check(not old["trials"]["active"] and old["stage"]==initial["stage"],"abort recovery")
        self.track("潮行计时赛", "trials")
        self.board(False)
        first=self.go("s.z<=-91",1)
        check(first["trials"]["elapsedMs"]>5000,"missing timed split")
        self.key.press("Escape")
        self.mode("paused")
        frozen=self.state()["trials"]["elapsedMs"]
        self.page.wait_for_timeout(350)
        check(self.state()["trials"]["elapsedMs"]==frozen,"clock advanced in pause")
        self.key.press("Escape")
        self.mode()
        self.unpin()
        self.turn_right(-math.pi/2)
        self.go("s.x>=91",2)
        self.turn_right(-math.pi)
        self.go("s.z>=91",4)  # Includes the straight checkpoint at (96,0).
        self.turn_right(math.pi/2)
        self.go("s.x<=5",5)
        self.turn_right(0)
        self.go("s.z<30")
        end=self.note("crossed the finish line")
        rec=end["trials"]["records"][0]
        check(not end["trials"]["active"] and rec["bestMs"]>25000 and rec["medal"]>=1,
              "no recorded lap")
        check(end["credits"]==initial["credits"] and end["stage"]==initial["stage"],
              "main story or currency changed")
        check(end["chunkCount"]==25 and end["ride"]["distance"]>535,"route not traversed")
        self.reload_save()
        final=self.note("reopened record")
        check(rec==final["trials"]["records"][0] and not final["ride"],"record not restored")
        print("  Personal best:",rec["bestMs"],"ms; medal tier",rec["medal"])


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel",choices=("msedge","chrome"),default="msedge")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel,headless=True,
                                    args=["--disable-background-networking"])
        try:
            run_case(browser,"lap",False,Trial)
        finally:
            browser.close()
