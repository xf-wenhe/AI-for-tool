"""Same-origin offline Edge acceptance. python -B save_conflict_qa.py

Two pages, same disposable context and same file URL. Only ordinary game inputs
and the real file chooser alter game progress. No installed profiles, permission
grants, network or personal downloads. Storage faults affect just one test page.
"""
import json
from playwright.sync_api import sync_playwright

from save_io_qa import Portable
from full_qa_test import URL, check

KEY = "neondrift:run:v1"
# Original broadcast ending, deliberately missing optional player/camera/quest fields.
OLD = dict(version=1, time=42, player=dict(x=5.4, z=-93.6, hp=88, credits=300),
           progress=dict(stage=4, path=2, ending=1, rep=57, wins=1))
FILE = dict(name="old-v1.json", mimeType="application/json", buffer=json.dumps(OLD).encode())

# Exceptions only. No fixtures are written to localStorage, and B sees every
# persistent byte via uninstrumented Web Storage throughout A's fault tests.
FAULTS = """key => {
  const store = localStorage;
  let fault = '';
  window.fault = v => { fault=v; };
  for (const name of ['getItem','setItem']) {
    const method=Storage.prototype[name];
    Storage.prototype[name]=function(k,...args) {
      const active=this===store && String(k)===key ? fault : '';
      const write=name==='setItem';
      if (!write && ['deny','read'].includes(active))
        throw new DOMException('test read denied','SecurityError');
      if (write && ['deny','write'].includes(active))
        throw new DOMException('test quota','QuotaExceededError');
      const result=method.call(this,k,...args);
      if (write && active==='late') {
        fault='';
        throw new DOMException('test interrupted','AbortError');
      }
      return result;
    };
  }
}"""


class Twins(Portable):
    def menu(self):
        self.key.press("Escape")
        self.mode("paused")
        self.press("返回主菜单")
        self.mode("title")

    def focused(self, control):
        check(control.evaluate("e=>e===document.activeElement && !e.closest('[hidden],[inert]')"),
              "focus escaped: " + self.page.evaluate("document.activeElement.outerHTML.slice(0,110)"))

    def choose(self):
        self.source_input = self.page.locator("[data-save-source]")
        self.focused(self.source_input)
        with self.page.expect_file_chooser() as f:
            self.key.press("Enter")
        f.value.set_files(FILE)

    def prepare(self):
        self.choose()
        self.next.wait_for()
        self.focused(self.next)
        self.key.press("Enter")
        self.confirm.wait_for()
        self.focused(self.confirm)
        check("回声协议已完成" in self.msg.inner_text() and "替换" in self.msg.inner_text(), "preview")
        self.key.press("Tab")
        self.focused(self.page.locator("#nd-extra .nd-btn").filter(has_text="关闭"))
        self.key.press("Shift+Tab")
        self.focused(self.confirm)

    def rejected(self, reason):
        self.msg.filter(has_text=reason).wait_for()
        print("  rejected:", self.msg.inner_text(), flush=True)
        self.focused(self.source_input)
        check(not self.next.is_visible() and not self.confirm.is_visible(), "reusable confirmation")
        check(self.source_input.input_value() == "", "file selection not cleared")

    def backup(self):
        with self.page.expect_download() as dl:
            self.press("导出当前进度")
        item = dl.value
        check(item.failure() is None, "backup failed")
        return json.loads(item.path().read_bytes())

    def foreign_raw(self):
        return self.peer.evaluate("key=>localStorage.getItem(key)", KEY)

    def compete(self):
        self.issues = []
        self.title()
        check(self.raw() is None, "not a clean profile")
        self.play()
        self.menu()
        first = self.raw()
        check(json.loads(first)["progress"]["stage"] == 0, "unexpected initial chapter")
        self.open_files()
        self.prepare()
        check(self.raw() == first, "file review changed existing save")
        # Both tabs have byte-identical URLs; no sharing via injected fixtures.
        b = self.peer = self.context.new_page()
        b.set_default_timeout(9000)
        b.on("console", self.log)
        b.on("pageerror", lambda e:self.errors.append(str(e)))
        b.on("request", lambda r:self.errors.append(r.url) if r.url.startswith(("http:","https:")) else None)
        b.goto(URL)
        b.bring_to_front()
        check(b.url == self.page.url and b.context is self.context and self.foreign_raw() == first,
              "not the same origin")
        def click(label, selector=".nd-btn:visible"):
            b.locator(selector).filter(has_text=label).first.click()
        click("继续旅程")
        b.wait_for_function("()=>!!window.neonDrift.snapshot().prompt")
        b.keyboard.press("e")
        click("接下委托", ".nd-response:visible")
        b.keyboard.press("v")
        b.keyboard.down("w")
        try:
            b.wait_for_function("()=>window.neonDrift.snapshot().z < -3")
        finally:
            b.keyboard.up("w")
        b.keyboard.press("p")
        b.keyboard.press("Escape")
        click("返回主菜单")
        updated = self.foreign_raw()
        latest = json.loads(updated)
        check(updated != first and latest["progress"]["stage"] == 1 and latest["firstPerson"]
              and latest["player"]["z"] < -3, "B did not progress")
        self.page.bring_to_front()
        self.page.wait_for_function("p=>localStorage.getItem(p[0])===p[1]", arg=[KEY, updated])
        self.focused(self.confirm)
        self.key.press("Enter")
        self.rejected("本地进度已变化")
        check(updated == self.raw() == self.foreign_raw(), "stale import overwrote B")
        exported = self.backup()
        print("  B progress:", latest["progress"]["stage"], latest["player"]["z"],
              "A backup:", exported["progress"]["stage"], exported["player"]["z"], flush=True)
        if exported != latest:
            self.issues.append("A exported stale data instead of B's progress")
        self.key.press("Escape")
        self.focused(self.page.locator(".nd-btn:visible").filter(has_text="存档工具"))
        self.play("继续旅程")
        s = self.note("A continue after B's actual dialog, walk, V & save")
        if not (s["firstPerson"] and s["stage"] == "02 / 04" and abs(s["z"]-latest["player"]["z"]) < .01):
            self.issues.append("A continued stale data despite B's save")
        self.menu()
        print("  A after menu:", json.loads(self.raw())["progress"]["stage"], flush=True)
        if json.loads(self.foreign_raw())["progress"]["stage"] != 1:
            self.issues.append("A's menu save reverted B's chapter")
        print("  conflicts:", self.issues, flush=True)

    def suspended(self):
        # A paused session can still save on pagehide or when leaving to menu.
        self.play("继续旅程")
        before=self.state()
        self.key.press("Escape")
        self.mode("paused")
        b=self.peer
        b.bring_to_front()
        b.locator(".nd-btn:visible").filter(has_text="继续旅程").first.click()
        b.keyboard.down("w")
        try:
            b.wait_for_function("z=>window.neonDrift.snapshot().z<z-3", arg=before["z"])
        finally:
            b.keyboard.up("w")
        b.keyboard.press("Escape")
        b.locator(".nd-btn:visible").filter(has_text="返回主菜单").first.click()
        later=self.foreign_raw()
        check(json.loads(later)["player"]["z"] < before["z"]-3, "B did not change paused slot")
        self.page.bring_to_front()
        self.page.wait_for_function("p=>localStorage.getItem(p[0])===p[1]",arg=[KEY,later])
        self.press("返回主菜单")
        self.mode("title")
        check(self.raw()==later and "仅保留在此页" in self.page.locator("body").inner_text(),
              "older suspended run overwrote B or did not warn")
        self.open_files()
        backup=self.backup()
        check(abs(backup["player"]["z"]-before["z"])<.01,"suspended local copy not exportable")
        self.key.press("Escape")
        self.play("继续旅程")
        self.menu()
        check(self.foreign_raw()==later,"memory-only continue adopted a foreign baseline")
        self.page.reload()
        self.mode("title")
        check(self.raw()==later,"pagehide overwrote B")
        print("  suspended A backup z",backup["player"]["z"],"preserved B z",
              json.loads(later)["player"]["z"],flush=True)

    def faults(self):
        self.page.evaluate(FAULTS, KEY)
        raw = self.foreign_raw()
        self.open_files()
        def fault(kind):
            self.page.evaluate("v=>window.fault(v)", kind)
        fault("read")
        self.choose()
        self.rejected("无法读取")
        check(raw == self.foreign_raw(), "read denial changed original")
        for issue, warning in [("read","无法读取"),("write","原进度已保留"),("late","原进度已保留")]:
            fault("")
            self.prepare()
            fault(issue)
            self.key.press("Enter")
            self.rejected(warning)
            check(raw == self.foreign_raw(), issue+" changed original")
        fault("")
        self.prepare()
        check(self.raw() == raw, "premature replacement")
        self.key.press("Enter")
        self.page.locator("[data-save-source]").wait_for(state="detached")
        check(json.loads(self.raw()) == OLD, "not the reviewed bytes")
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        s=self.note("accepted original sparse v1 after fresh review and reload")
        check(s["credits"]==300 and s["hp"]==88 and s["reputation"]==57 and s["attacks"]==0 and
              not s["firstPerson"] and s["x"]==5.4 and s["z"]==-93.6, "lost sparse fields/defaults")
        self.menu()
        current=self.foreign_raw()
        p=json.loads(current)["progress"]
        check(p["stage"]==4 and p["wins"]==1 and p["ending"]==1 and
              all(k in p for k in ("civic","spectrum","contracts","trials")) and
              "exhibits" not in p, "migration: "+repr(p))  # Empty exhibits are deliberately sparse.
        # Save while reads and writes fail, then prove memory-only changes can
        # still be exported, even if an older persistent save exists.
        self.page.evaluate(FAULTS, KEY)
        fault("deny")
        self.play("继续旅程")
        self.key.press("v")
        self.hold("s","s.z > -89")
        self.menu()
        self.open_files()
        self.choose()
        self.rejected("无法读取")
        backup=self.backup()
        check(backup["firstPerson"] and backup["player"]["z"] > -89 and backup["progress"]["stage"]==4,
              "lost in-memory save while denied")
        check(self.foreign_raw()==current, "denied writes changed disk")
        fault("write")
        check(self.backup()==backup, "older disk hid unsaved memory once reads recovered")
        self.key.press("Escape")
        self.play("继续旅程")
        s=self.note("denied I/O: memory backup and continue")
        check(s["firstPerson"] and abs(s["z"]-backup["player"]["z"])<.01, "memory-only lost")
        self.menu()
        check(not self.errors, self.errors[:5])
        check(not self.issues, self.issues)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=["--disable-background-networking"])
        a=Twins(browser, audit=True)
        a.page.set_default_timeout(9000)
        try:
            print("Offline Edge",browser.version,flush=True)
            a.compete()
            a.suspended()
            a.faults()
            print("PASS two real tabs, conflict, keyboard, faults, sparse v1 and ephemeral backup")
        except Exception:
            print("UI:", a.page.locator("body").inner_text()[:680])
            raise
        finally:
            a.context.close()
            browser.close()
