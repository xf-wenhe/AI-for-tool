"""Local browser check for the neighbourhood board. No fixture or save edits.
Run: python -B contracts_qa.py [--extended] [--channel msedge|chrome]
The main check plays one complete job, including retry, reload and the journal.
The extended route plays two additional jobs on foot and verifies the bonus.
"""
import argparse

from playwright.sync_api import sync_playwright
from expanded_qa_test import Expanded
from full_qa_test import check, run_case


class Contracts(Expanded):
    def board(self, title):
        self.axis("x", 0)
        self.axis("z", -3)
        self.axis("x", -9)
        self.talk("公告板")
        self.pick(title, "dialog")
        self.pick("接下")
        self.wait("s.contracts.active && s.contracts.tracked")
        self.note(title + " accepted")

    def side(self, x, z):
        # Enter the covered market / archive / greenhouse from its open aisle.
        self.axis("x", 96 if x > 60 else 0)
        self.axis("z", z)
        self.axis("x", x)

    def paid(self, amount, count):
        self.pick("继续逛逛")
        s = self.note("paid #" + str(count))
        check(s["credits"] == amount, "unexpected payout")
        check(s["contracts"]["completed"] == count, "completion count")
        check(not s["contracts"]["active"], "repeat payout risk")
        check(s["stage"] == "01 / 04", "lost initial main story")
        check(s["chunkCount"] == 25 and s["triangles"] > 0, "city not rendering")

    def lamp(self):
        self.title()
        self.play()
        self.track("邻里公告板", "contracts")
        self.wait("s.contracts.tracked && s.target.x===-9")
        self.board("倒着走")
        # A pinned live job must be removable without abandoning progress.
        self.book()
        self.click("倒着走", ".nd-book .nd-row")
        track = self.page.locator('.nd-book button[data-track="contracts"]')
        check(track.get_attribute("aria-pressed") == "true", "missing initial pin")
        track.click()
        self.wait("s.contracts.active && !s.contracts.tracked && s.target.z===2.1")
        track.click()
        self.wait("s.contracts.active && s.contracts.tracked && s.target.z===25")
        self.key.press("Escape")
        self.mode()
        self.note("journal pin, clear and re-pin")
        self.walk(8.5, 25)
        self.talk("门房")
        self.pick("先去夜市")
        self.reload_save()
        self.wait("s.contracts.step===1 && s.contracts.tracked && s.target.x===15")
        self.side(15, -27)
        self.talk("磅秤")
        self.pick("柿橙", "dialog")
        check(self.state()["credits"] == 120, "failed guess paid out")
        self.pick("重新选色", "dialog")
        self.pick("海蓝", "dialog")
        self.paid(195, 1)
        self.reload_save()
        self.wait("s.contracts.completed===1 && s.contracts.badges===1")
        self.talk("磅秤")
        self.pick("改天")
        check(self.note("loaded settlement")["credits"] == 195, "paid twice")

    def extended(self):
        self.lamp()
        self.board("早班最后")
        self.axis("z", 0)
        self.side(81, -123)
        self.talk("合作社")
        self.pick("锁定船坞")
        self.side(81, -69)
        self.talk("更衣柜")
        self.pick("签收", "dialog")
        self.paid(269, 2)
        self.axis("x", 96)
        self.axis("z", -96)
        self.board("谁偷走")
        self.side(-15, -69)
        self.talk("拓印台")
        self.pick("再听听")
        self.axis("x", 0)
        self.axis("z", -96)
        self.side(81, -69)
        self.talk("更衣柜")
        self.pick("带两份")
        self.axis("x", 96)
        self.axis("z", 0)
        self.walk(8.5, 25)
        self.talk("门房")
        self.pick("换软轮", "dialog")
        self.paid(419, 3)
        self.reload_save()
        check(self.note("three jobs reloaded")["credits"] == 419, "bonus did not persist")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extended", action="store_true")
    parser.add_argument("--channel", choices=("msedge", "chrome"), default="msedge")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True,
                                    args=["--disable-background-networking"])
        try:
            run_case(browser, "extended" if args.extended else "lamp", False, Contracts)
        finally:
            browser.close()
