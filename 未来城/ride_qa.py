"""Offline CityRide exercise: python -B ride_qa.py
Normal browser controls only. No permission grants, save injection, or runtime edits.
"""
import argparse
from io import BytesIO

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

from full_qa_test import Session, check, run_case


class RideSession(Session):
    def picture(self):
        return Image.open(BytesIO(self.page.screenshot())).convert("RGB")

    def brake(self):
        self.key.down("Space")
        try:
            self.wait("s.ride && s.ride.braking && s.ride.speed===0 && !s.y")
        finally:
            self.key.up("Space")

    def press_b(self, active):
        self.key.press("b")
        self.wait(f"!!s.ride==={str(active).lower()} && s.motion.vehicle==={str(active).lower()}")
        self.page.locator("#nd-ride").wait_for(state="visible" if active else "hidden")

    def ride(self):
        self.title()
        self.play()
        k=self.key
        self.wait("s.ride===null && !s.motion.vehicle")
        k.press("Space")
        self.wait("s.y>.22")
        k.press("b")
        check(not self.state()["ride"],"mounted during jump")
        self.wait("s.y===0")

        self.press_b(True)
        self.progress(.4)
        parked=self.note("deployed")
        self.page.locator("#nd-ride-speed").filter(has_text="0 km/h").wait_for()
        third=self.picture()
        k.press("v")
        self.wait("s.firstPerson && !!s.ride")
        self.progress(.5)
        cockpit=self.picture()
        centre=ImageChops.difference(third,cockpit).convert("L").crop((310,320,650,512))
        change=ImageStat.Stat(centre).mean[0]
        check(change>6,"no dashboard in first person")
        print(f"  third vs cockpit mean absolute image difference = {change:.1f}")
        k.press("v")
        self.wait("!s.firstPerson")
        k.press("f")
        self.mouse.click(480,270)
        check(self.state()["attacks"]==parked["attacks"],"punch while mounted")
        check(abs(self.state()["yaw"])<.01,"first look jumped")

        # Still in reach of the fixer. Moving E must not interrupt the ride;
        # once stopped E folds the scooter and the dialog opens normally.
        k.down("w")
        self.wait("s.ride.speed>1")
        k.press("e")
        k.up("w")
        check(self.state()["mode"]=="playing" and self.state()["ride"],"moving interaction")
        self.brake()
        self.talk("织雾")
        check(not self.state()["ride"],"did not fold at interaction")
        self.pick("接下委托")
        self.wait("s.stage==='02 / 04'")
        self.press_b(True)
        k.down("w")
        self.wait("s.ride.kmh===52 && s.motion.moving && !s.motion.sprinting")
        k.press("Escape")
        self.mode("paused")
        k.up("w")
        paused=self.note("paused at cruise")
        check(paused["ride"]["speed"]==0,"paused without braking")
        k.press("Escape")
        self.mode()
        self.progress(.3)
        check(self.state()["z"]==paused["z"],"drift on resume")

        k.down("w")
        k.down("Shift")
        self.wait("s.ride.boosting && s.ride.kmh===76 && s.ride.boost<95")
        self.note("boosted")
        self.page.locator("#nd-ride-speed").filter(has_text="76 km/h").wait_for()
        k.up("Shift")
        self.wait("s.z<=-175",timeout=85000)
        k.up("w")
        self.brake()
        travelled=self.note("open road stop")
        check(travelled["stage"]=="02 / 04" and travelled["chunkCount"]==25,"story/stream regression")
        check(travelled["ride"]["distance"]>140,"trip meter")
        k.down("s")
        self.wait("s.ride.reverse && s.ride.speed>3 && s.z>"+str(travelled["z"]+.15))
        k.up("s")
        self.brake()
        self.press_b(False)

        # A fixed street-facing building starts near z=-203.8 at x=20.
        # First brake in the open and then approach it under throttle.
        self.axis("z",-192)
        self.axis("x",20)
        self.press_b(True)
        k.down("w")
        self.wait("s.z< -194")
        k.up("w")
        self.brake()
        approach=self.note("controlled stop before wall")
        check(3 < approach["z"]+203.8 < 10,"missed safe braking zone")
        k.down("w")
        self.wait("s.ride.blocked && s.ride.speed===0")
        self.progress(.28)
        wall=self.note("blocked at facade")
        k.up("w")
        check(-203 < wall["z"] < -202.45 and not wall["y"],"bike crossed wall")
        self.press_b(False)
        self.hold("w","s.z < -203.1")
        self.progress(.25)
        k.press("b")
        check(not self.state()["ride"],"folding clearance not enforced")
        self.axis("z",-197)
        self.press_b(True)

        # Actual save/reload from the mounted state: load walking, same spot.
        k.press("p")
        self.wait("s.hasSave")
        saved=self.note("parked checkpoint")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        restored=self.note("restored on foot")
        check(not restored["ride"] and restored["stage"]==saved["stage"],"save schema")
        check(restored["credits"]==parked["credits"],"charged for transit")
        for name in ("x","z","yaw"):
            check(abs(saved[name]-restored[name])<.05,"changed "+name)
        self.press_b(True)
        k.down("a")
        self.wait("s.yaw>.12")
        k.up("a")
        k.down("d")
        self.wait("s.yaw<.05")
        k.up("d")
        self.mouse.move(420,255)
        self.mouse.move(548,230,steps=6)
        self.wait("s.yaw<-.18 && s.motion.vehicle")
        self.note("A/D plus free mouse")
        self.press_b(False)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel",choices=("msedge","chrome"),default="msedge")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=args.channel,headless=True,
                                    args=["--disable-background-networking"])
        try:
            run_case(browser,"ride",False,RideSession)
        finally:
            browser.close()
