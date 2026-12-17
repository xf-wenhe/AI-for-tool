"""Offline real Edge guidance from a fresh save. Run: python -B guidance_qa.py

Read the displayed direction, radar and target, rotate the camera with ordinary
mouse events, follow the turn, then speak to the shopkeeper. No save injection.
"""
import math
import re

from playwright.sync_api import sync_playwright

from full_qa_test import check, run_case
from trials_qa import Trial


class GuidedWalk(Trial):
    def course(self):
        self.progress(.28)
        label = self.page.locator("#nd-distance").inner_text()
        angle = self.page.locator("#nd-bearing").evaluate("el=>el.style.transform")
        bearing = float(re.search(r"rotate\(([-.0-9]+)rad", angle)[1])
        s = self.state()
        dx, dz = s["target"]["x"]-s["x"], s["target"]["z"]-s["z"]
        aim = bearing-s["yaw"]
        direct = math.atan2(dx, -dz)
        self.note(label + " :: cue %.3f, direct %.3f" % (aim, direct))
        return label, aim, direct

    def picture(self, tag):
        # Verify the real painted canvas. Do not intercept draw commands.
        pixels = self.page.locator("#nd-map").evaluate("""canvas=>{
            const c=canvas.getContext('2d');
            const skin=c.getImageData(0,0,320,320).data;
            let n=0;
            // Spawn -> market path travels roughly (27 east, 18 north),
            // then straight north. A direct diagonal misses this strip.
            for(let x=13;x<=23;x++) for(let offset=-2;offset<=2;offset++){
                const i=((160+2*x)+320*(160-Math.round(4*x/3)+offset))*4;
                if(skin[i]>160 && skin[i+1]>192 && skin[i+2]<177)n++;
            }
            return n;
        }""")
        check(pixels >= 14, "missing solid turning line: "+str(pixels))
        screen = self.page.locator("#nd-distance").evaluate("""el=>{
            const line=el.getBoundingClientRect(),task=el.closest('.nd-task').getBoundingClientRect();
            const stats=document.querySelector('.nd-wealth').getBoundingClientRect();
            return [innerWidth,Math.ceil(line.height),line.right<=task.right+1,
                    task.right<=stats.left+1,el.scrollWidth<=el.clientWidth+1];
        }""")
        print(" ",tag,"radar stroke pixels", pixels, "route layout",screen,flush=True)
        check(all(screen[2:]) and screen[1]<26,"wrapped task label or overlap")

    def guidance(self):
        self.title()
        self.play()
        self.track("回声书库", "archive", 2)
        label, cue, direct = self.course()
        check("沿街" in label and cue<0 and abs(cue-direct)>.05,"archive bearing is direct")
        self.track("灯汐夜市", "market", 2)
        label, cue, direct = self.course()
        check("沿街" in label and cue>0 and abs(cue-direct)>.15,"market bearing is direct")
        self.picture("desktop")
        self.page.set_viewport_size(dict(width=400,height=740))
        self.progress(.3)
        self.picture("narrow")
        self.page.set_viewport_size(dict(width=960,height=540))
        self.reload_save()
        again, restored, _ = self.course()
        check(label==again and abs(restored-cue)<.003,"route changed on reload")
        self.turn_right(-restored)
        self.hold("w","s.x>26",sprint=True)
        self.progress(.42)
        left, aim, direct = self.course()
        check("沿街" not in left and abs(aim-direct)<.02,"missed the north turn")
        self.turn_right(-aim)
        self.hold("w","s.z < -24.1")
        self.progress(.3)
        self.wait("s.target.distance<3.4")
        self.talk("阿萍")
        self.note("reached market NPC")
        self.key.press("Escape")
        self.mode()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True,
                                   args=["--disable-background-networking"])
        try:
            run_case(browser,"guidance",False,GuidedWalk)
        finally:
            browser.close()