"""Offline Edge portable progress regression. Run: python -B save_io_qa.py

Two fresh profiles. Only UI input creates or replaces their game saves. All
downloads are managed and discarded by Playwright, not a user's Downloads folder.
"""
import json

from playwright.sync_api import sync_playwright

from expanded_qa_test import Expanded
from full_qa_test import check


class Portable(Expanded):
    def raw(self):
        return self.page.evaluate("localStorage.getItem('neondrift:run:v1')")

    def press(self, text):
        self.page.locator(".nd-btn:visible").filter(has_text=text).first.click()

    def export(self, label):
        with self.page.expect_download() as event:
            self.press(label)
        item = event.value
        check(item.failure() is None and item.suggested_filename.endswith(".json"), "no JSON")
        blob = item.path().read_bytes()
        check(0 < len(blob) <= 128*1024 and "霓城" in item.suggested_filename, "bad backup")
        check(json.loads(blob) == json.loads(self.raw()), "backup does not match local progress")
        print("  backup:", item.suggested_filename, len(blob), "bytes", flush=True)
        return blob

    def input_file(self, data):
        with self.page.expect_file_chooser() as event:
            self.page.locator("[data-save-source]").click()
        event.value.set_files(dict(name="test.json", mimeType="application/json", buffer=data))

    def source(self):
        self.title()
        check(self.raw() is None, "source not fresh")
        self.play()
        self.talk("织雾")
        self.pick("接下委托")
        self.key.press("v")
        self.wait("s.firstPerson")
        self.axis("z", -12)
        self.key.press("Escape")
        self.mode("paused")
        self.press("返回主菜单")
        self.mode("title")
        self.open_files()
        data = self.export("导出当前进度")
        obj = json.loads(data)
        check(obj["firstPerson"] and obj["progress"]["stage"] == 1, "source progress missing")
        check(not self.errors, str(self.errors[:3]))
        return data

    def compare(self, data):
        wanted = json.loads(data)
        check(json.loads(self.raw()) == wanted, "imported bytes changed")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        s = self.note("continued from another browser context")
        check(s["firstPerson"] and s["stage"] == "02 / 04" and s["credits"] == 120, "lost progress")
        check(abs(s["z"]-wanted["player"]["z"]) < .01, "lost physical position")
        check(s["target"]["z"] == -24 and s["chunkCount"] == 25, "lost objective")
        check(not self.errors, str(self.errors[:3]))

    # UI contract methods below.
    def open_files(self):
        self.press("存档工具")
        self.page.locator("[data-save-source]").wait_for()
        self.confirm = self.page.locator("#nd-extra .nd-btn").filter(has_text="确认导入并替换")
        self.next = self.page.locator("#nd-extra .nd-btn").filter(has_text="核对导入")
        self.msg = self.page.locator(".nd-save-status:not([data-save-feedback])")
        check(not self.confirm.is_visible() and not self.next.is_visible(), "stale confirmation")

    def review(self, data):
        old = self.raw()
        self.input_file(data)
        self.next.wait_for()
        check("回声协议" in self.msg.inner_text(), "missing preview")
        check(not self.confirm.is_visible() and self.raw() == old, "wrote during review")
        self.next.click()
        self.confirm.wait_for()
        check("替换" in self.msg.inner_text() and self.raw() == old, "no confirmation or premature write")
        return old

    def target(self, data):
        self.title()
        check(self.raw() is None, "destination not fresh")
        self.open_files()
        check(self.page.locator("#nd-extra .nd-btn").filter(has_text="导出当前进度").is_disabled(),
              "export available with no data")
        self.review(data)
        self.key.press("Escape")
        check(self.raw() is None, "cancel from empty profile created a save")
        self.play()
        self.axis("z", 15)
        self.key.press("Escape")
        self.mode("paused")
        self.press("返回主菜单")
        self.mode("title")
        self.open_files()
        old = self.raw()
        for payload, expected in [
            (b"\x80\xfe", "UTF-8"),
            (b"x" * 131073, "128"),
            (b'{"version":2}', "v1"),
            (b'{"version":1,"player":{}}', "无效")
        ]:
            self.input_file(payload)
            self.msg.filter(has_text=expected).wait_for()
            check(not self.next.is_visible() and not self.confirm.is_visible() and old == self.raw(),
                  "malformed file reached confirmation")
        self.review(data)
        self.press("关闭")
        check(old == self.raw(), "closing a review changed the original")
        self.open_files()
        self.page.set_viewport_size(dict(width=400, height=740))
        self.review(data)
        backup = self.export("导出当前进度")
        check(json.loads(backup) == json.loads(old), "selected file replaced backup")
        if self.next.is_visible():
            self.next.click()
        self.confirm.wait_for()
        check("替换" in self.msg.inner_text() and "回声协议" in self.msg.inner_text(),
              "export obscured pending overwrite details")
        check(self.raw() == old, "backup already committed import")
        self.confirm.click()
        self.page.locator("[data-save-source]").wait_for(state="detached")
        check(self.page.locator(".nd-btn:visible").filter(has_text="继续旅程").count() == 1,
              "missing continue after import")
        self.page.set_viewport_size(dict(width=960,height=540))
        self.compare(data)
        self.key.press("Escape")
        self.mode("paused")
        self.press("返回主菜单")
        self.mode("title")
        self.open_files()
        self.review(backup)
        self.confirm.click()
        self.play("继续旅程")
        restored = self.note("reinstated destination backup")
        check(not restored["firstPerson"] and restored["stage"]=="01 / 04" and restored["z"] > 13,
              "could not return to original destination save")

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True,
                                     args=["--disable-background-networking"])
        try:
            print("Offline Edge", browser.version, flush=True)
            payload = None
            for stage in ("source", "target"):
                trial = Portable(browser, audit=False)
                try:
                    if stage == "source":
                        payload = trial.source()
                    else:
                        trial.target(payload)
                    check(not trial.errors, trial.errors[:4])
                except Exception:
                    print("State:", str(trial.state())[:550])
                    print("UI:", trial.page.locator("body").inner_text()[:950])
                    raise
                finally:
                    trial.context.close()
            print("PASS portable progress")
        finally:
            browser.close()