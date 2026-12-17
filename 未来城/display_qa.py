"""Edge display/focus QA. python -B display_qa.py [--shots] [--effective] [--tools]
Only test saves are touched: the two exhibit visits replace the x/z position
in the new game's disposable profile. Controls always use real keyboard/mouse.
--tools checks title/import/photo and long guidance instead of the focus/exhibit tour.
Default cases are CSS viewport × DPR. --effective adds 125% CSS equivalents.
"""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout
from full_qa_test import LOCK_AUDIT, Session, check


GUARDS = LOCK_AUDIT + """
(() => {
  const stop = (obj, key) => {
    if (!obj || typeof obj[key] !== 'function') return;
    const fn=()=>{console.error('QA: attempted permission '+key); throw Error(key);};
    Object.defineProperty(obj,key,{value:fn,configurable:true});
  };
  stop(window.Notification,'requestPermission');
  stop(navigator.mediaDevices,'getUserMedia');
  stop(navigator.mediaDevices,'getDisplayMedia');
  stop(navigator.geolocation,'getCurrentPosition');
  stop(navigator.geolocation,'watchPosition');
  stop(Element.prototype,'requestFullscreen');
  stop(navigator.clipboard,'read');
  stop(navigator.clipboard,'readText');
})();
"""

# A visible center is not enough for a button clipped at the first/last row.
# Distinguish intentional scroll panes from controls with lost focus or overlap.
CHECK_LAYOUT = """() => {
  const selectors = document.querySelector("#nd-photo[open]") ? "#nd-photo" :
                    !document.querySelector('#nd-extra').hidden ? '#nd-extra' :
                    !document.querySelector('#nd-screen').hidden ? '#nd-screen' : '#nd-live';
  const panel = document.querySelector(selectors), playing=selectors==='#nd-live';
  const labels = playing ? '.nd-task,.nd-wealth,.nd-radar,.nd-state,#nd-hint,#nd-prompt,#nd-aim' :
      'button:not(:disabled),input,.nd-exhibit-art';
  const rows=[...panel.querySelectorAll(labels)].filter(e=>e.getClientRects().length);
  const names=e=>e.id||e.getAttribute('aria-label')||e.textContent.trim().slice(0,14)||e.className;
  const box=e=>e.getBoundingClientRect();
  const screen={left:0,top:0,right:innerWidth,bottom:innerHeight};
  const clip=(a,b)=>({left:Math.max(a.left,b.left),top:Math.max(a.top,b.top),
                       right:Math.min(a.right,b.right),bottom:Math.min(a.bottom,b.bottom)});
  const area=r=>Math.max(0,r.right-r.left)*Math.max(0,r.bottom-r.top);
  const coverage=[],outside=[],focusErrors=[],clashes=[],obscured=[],overflow=[];
  const rendered=[];
  let buttonCount=0;
  for (const e of rows) {
    const rect=box(e),name=names(e),current=e===document.activeElement;
    let visible=clip(rect,screen),scroller='';
    for(let p=e.parentElement;p;p=p.parentElement) {
      const c=getComputedStyle(p);
      if(c.overflowX==='visible' && c.overflowY==='visible')continue;
      const r=box(p),left=r.left+p.clientLeft,top=r.top+p.clientTop;
      const before=area(visible);
      visible=clip(visible,{left,top,right:left+p.clientWidth,bottom:top+p.clientHeight});
      if(before-area(visible)>2 && p.scrollHeight>p.clientHeight+1 && c.overflowY==='auto')
        scroller=p.id||p.className;
    }
    const fraction=area(visible)/Math.max(1,area(rect));
    coverage.push([name,Math.round(1000*fraction)/10,Math.round(rect.bottom)]);
    const point=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
    const hit=playing || e.contains(point);
    if(!e.classList.contains('nd-row') && fraction<.96) {
      const reason=[name,Math.round(100*fraction)+'%',scroller||'edge',Math.round(rect.bottom)];
      outside.push(reason);
      if(current)focusErrors.push(reason);
    }
    if(!playing && !hit && fraction>.96)obscured.push(name);
    if(e.matches('button,input')) buttonCount++;
    if(e.scrollWidth>e.clientWidth+3 && e.matches('button'))overflow.push(name);
    if(area(visible)<1)continue;
    for(const [b,bounds] of rendered) {
      if(e.contains(b)||b.contains(e))continue;
      const intersect=clip(visible,bounds);
      if(intersect.right-intersect.left>3 && intersect.bottom-intersect.top>3)
        clashes.push([name,names(b),Math.round(area(intersect))]);
    }
    rendered.push([e,visible]);
  }
  const pane=panel.querySelector('.nd-dialogbox,.nd-slab,.nd-book')||panel;
  return {coverage,outside,focusErrors,clashes,obscured,overflow,n:buttonCount,
      scroll:[Math.max(0,pane.scrollWidth-pane.clientWidth),Math.max(0,pane.scrollHeight-pane.clientHeight)],
      focus:names(document.activeElement)};
}"""


class Display(Session):
    def __init__(self, browser, size, shots):
        width, height, ratio, self.reduce = size
        self.tag=f"{width}x{height}@{ratio}x reduce={self.reduce}"
        self.folder=shots
        self.context=browser.new_context(offline=True, viewport=dict(width=width, height=height),
            device_scale_factor=ratio, reduced_motion="reduce" if self.reduce else "no-preference")
        self.context.add_init_script(GUARDS)
        self.page=p=self.context.new_page()
        self.errors, self.lock_attempts, self.problems = [], 0, []
        self.key, self.mouse=p.keyboard, p.mouse
        p.set_default_timeout(6000)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", self.log)
        p.on("request", lambda r: self.errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        p.on("dialog", lambda d: (self.errors.append(d.type),d.dismiss()))
        self.ratio=ratio

    def audit(self, label, shot=False):
        p=self.page
        if not self.reduce:
            p.wait_for_timeout(480 if label=="title" else 260)
        report=p.evaluate(CHECK_LAYOUT)
        coverage=report.pop("coverage")
        if label in ("has-save-title","save-next","save-warning","save-export","save-cancel"):
            print(" ",label,"visible % / bottom",coverage,flush=True)
            if p.viewport_size["height"]>=450 and report["outside"]:
                self.problems.append((label,"pre-scroll cutoff",report["outside"]))
        issues={k:v for k,v in report.items() if k in ("outside","focusErrors","clashes","obscured","overflow") and v}
        if issues or max(report["scroll"])>2:
            print("  "+label, json.dumps(report,ensure_ascii=False),flush=True)
        if any(k in issues for k in ("focusErrors","clashes","obscured","overflow")):
            self.problems.append((label,issues))
        if self.folder and (shot or issues):
            p.screenshot(path=str(self.folder/(label+".png")),scale="css")
        check(not self.errors, self.errors)
        check(p.evaluate("!document.pointerLockElement"), "pointer locked")

    def focus(self, selector):
        focused=self.page.evaluate("s=>document.activeElement.matches(s)",selector)
        if not focused:
            self.problems.append(("keyboard focus",selector))

    def nav(self):
        p,k=self.page,self.key
        self.title()
        self.audit("title")
        check(p.evaluate("devicePixelRatio")==self.ratio,"DPR mismatch")
        k.press("Tab")
        self.focus("#nd-screen button.primary")
        k.press("Shift+Tab")
        k.press("ArrowUp")
        k.press("Enter")
        p.locator("#nd-extra input").first.wait_for()
        self.focus("input[type=range]")
        self.audit("settings",True)
        k.press("Shift+Tab")
        self.focus("#nd-extra .nd-btn")
        self.audit("settings-back")
        k.press("Escape")
        self.focus("#nd-screen .nd-stack button:nth-last-child(2)")
        k.press("ArrowUp")
        k.press("Enter")
        p.locator(".nd-guide").wait_for()
        self.audit("guide",True)
        self.focus("#nd-extra .nd-btn")
        k.press("Shift+Tab")
        self.focus(".nd-guide-content")
        for key, end in (("End",True),("Home",False)):
            k.press(key)
            p.wait_for_function("""atEnd=>{
                const g=document.querySelector('.nd-guide-content'), r=g.getBoundingClientRect();
                const row=g.querySelector(atEnd?'p:last-child':'.nd-guide>div:first-child');
                const a=row.getBoundingClientRect();
                return a.top>=r.top-1 && a.bottom<=r.bottom+1 &&
                    (atEnd?g.scrollTop+g.clientHeight>=g.scrollHeight-2:g.scrollTop<2);
            }""",arg=end)
            self.audit("guide-"+key,end)
        k.press("Tab")
        self.focus("#nd-extra .nd-btn")
        k.press("Enter")
        p.locator("#nd-extra").wait_for(state="hidden")
        k.press("ArrowUp")
        k.press("Enter")
        self.mode()
        self.wait("s.prompt && s.drawCalls>0")
        self.focus("#game")
        self.audit("hud",True)
        for sel in ("#nd-objective","#nd-prompt","#nd-weather","#nd-hp","#nd-clock"):
            p.locator(sel).wait_for(state="visible")
        check(self.state()["reducedEffects"]==self.reduce, "motion setting")
        k.press("Escape")
        self.mode("paused")
        self.audit("pause",True)
        k.press("Tab")
        self.focus("#nd-screen button.primary")
        k.press("ArrowDown")
        k.press("Enter")
        p.locator(".nd-book").wait_for()
        self.audit("pause-book")
        k.press("Escape")
        self.mode("paused")
        self.focus("#nd-screen button:nth-child(2)")
        k.press("Escape")
        self.mode()
        self.focus("#game")
        self.talk("织雾")
        self.audit("fixer")
        self.focus(".nd-response:first-child")
        k.press("Escape")
        self.mode()
        self.focus("#game")

    def journal(self):
        k,p=self.key,self.page
        k.press("j")
        p.locator(".nd-book").wait_for()
        self.focus("#nd-page-0")
        k.press("ArrowRight")
        self.focus("#nd-page-1")
        self.click("灯汐夜市", ".nd-row:visible")
        self.audit("journal-market",True)
        button=p.locator("button[data-track=market]")
        button.click()
        self.wait("s.sites.some(u=>u.id==='market' && u.tracked)")
        self.focus("button[data-track=market]")
        self.audit("journal-track")
        k.press("Escape")
        self.mode()
        self.focus("#game")
        k.press("Tab")
        p.locator(".nd-book").wait_for()
        k.press("2")
        check(button.get_attribute("aria-pressed")=="true","market tracking lost")
        button.click()
        self.wait("s.sites.every(u=>!u.tracked)")
        check(button.get_attribute("aria-pressed")=="false","stale cancel button")
        self.audit("journal-cleared")
        for n in ("3","4","1"):
            k.press(n)
            self.focus("#nd-page-"+str(int(n)-1))
            self.audit("book-"+n)
        k.press("j")
        self.mode()
        self.focus("#game")
        self.wait("s.target && s.target.z>0")

    def visit(self, x, z, name):
        # Position fixture only, after exiting to title so pagehide can't replace it.
        self.key.press("Escape")
        self.mode("paused")
        self.click("返回主菜单")
        self.mode("title")
        self.page.evaluate("""([x,z])=>{
            const k='neondrift:run:v1',v=JSON.parse(localStorage.getItem(k));
            v.player.x=x; v.player.z=z;
            localStorage.setItem(k,JSON.stringify(v));
        }""", [x,z])
        self.page.reload()
        self.mode("title")
        self.play("继续旅程")
        self.wait(f"s.x==={x} && s.z==={z}")
        self.talk(name)
        self.focus(".nd-response:first-child")

    def art(self,label,shot=False):
        svg=self.page.locator(".nd-exhibit-art svg[role=img]")
        check(svg.count()==1 and svg.get_attribute("aria-label"), "missing SVG alt")
        if self.reduce:
            check(svg.locator("animateTransform,animate").count()==0,"motion in reduced mode")
            check(not self.page.evaluate("document.querySelector('#overlay').getAnimations({subtree:true}).some(a=>a.playState==='running')"),"UI animation despite reduced mode")
        self.audit(label,shot)

    def exhibits(self):
        k=self.key
        self.visit(128,-219,"星潮望远镜")
        self.art("observatory",True)
        for _ in range(3):
            k.press("ArrowDown")
        self.focus(".nd-response:last-child")
        self.audit("observatory-last")
        k.press("Enter")
        self.art("guide-sky")
        k.press("1")
        k.press("1")
        self.art("aim")
        for v in ("4","3","4","3"):
            k.press(v)
        self.art("plate")
        self.wait("s.exhibits.plates===1")
        k.press("Escape")
        self.mode()
        self.focus("#game")
        self.visit(-165,20,"归流灯笺")
        self.wait("s.exhibits.plates===1")
        self.art("canal",True)
        k.press("ArrowDown")
        k.press("Enter")
        self.art("canal-story")
        k.press("1")
        self.art("reader")
        k.press("3")
        self.art("launch")
        for _ in range(3):
            k.press("ArrowDown")
        self.focus(".nd-response:last-child")
        self.audit("launch-last",True)
        k.press("2")
        self.art("preview",True)
        self.key.press("Escape")
        self.mode()
        self.focus("#game")
        self.wait("!s.exhibits.note")

    def cycle(self,panel,where):
        """Exercise all shown tab stops in order and wrap, then reverse one."""
        p=self.page
        current="""root=>{
          const children=[...root.querySelectorAll('button,input,[tabindex="0"]')].filter(
            e=>!e.disabled && e.tabIndex>=0 && !e.closest('[hidden],[inert]') && e.getClientRects().length);
          const a=document.activeElement, r=a.getBoundingClientRect();
          const onTop=a.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));
          return [children.length,children.indexOf(a),a.dataset.action||a.innerText?.slice(0,12)||a.type,
                  onTop && r.top>=-1 && r.left>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1];
        }"""
        q=p.locator(panel)
        total,start,_,_=q.evaluate(current)
        check(total>0 and start>=0,(where,"no initial focus",total,start))
        for step in [*range(1,total+1),-1,0]:
            self.key.press("Shift+Tab" if step==-1 else "Tab")
            count,index,name,ok=q.evaluate(current)
            check((count,index)==(total,(start+step)%total),(where,"trapped tab",count,index,name))
            if not ok:
                self.problems.append((where,"focus clipped",name))
                self.audit(where+"-"+str(index),True)
        return total

    def save_panel(self,payload=None):
        p,k=self.page,self.key
        old=p.evaluate("localStorage.getItem('neondrift:run:v1')")
        if payload:
            check(old and json.loads(payload)!=json.loads(old),"need a distinct local run")
        self.click("存档工具")
        panel=p.locator("#nd-extra")
        picker=panel.locator("[data-save-source]")
        picker.wait_for()
        self.focus("[data-save-source]")
        next_btn=panel.locator("button",has_text="核对导入")
        commit=panel.locator("button",has_text="确认导入并替换")
        status=panel.locator(".nd-save-status:not([data-save-feedback])")
        check(not next_btn.is_visible() and not commit.is_visible(),"stale next or commit")
        check(self.cycle("#nd-extra","save-tab")== (3 if payload else 2),"unexpected tab stop")
        self.audit("save-open" if payload else "save-empty",True)
        selection=dict(name="霓城_进度回读_2026-12-14_001.json",
            mimeType="application/json",buffer=payload or b"{fail")
        method="Enter" if not payload else "click"
        try:
            with p.expect_file_chooser(timeout=3000) as fc:
                check(picker.evaluate("b=>b===document.activeElement && document.hasFocus()"),
                      "file input lost focus before "+method)
                if payload:
                    picker.click()
                else:
                    k.press("Enter")
            check(fc.value.element.evaluate("b=>b.hasAttribute('data-save-source')"),"wrong picker")
            fc.value.set_files(selection)
            print("  file chooser:",method,"OK",flush=True)
        except PlaywrightTimeout:
            self.problems.append(("no file chooser",method))
            print("  chooser timeout",method,picker.evaluate("b=>[b===document.activeElement,document.hasFocus()]"))
            picker.set_input_files(selection)  # Diagnostic only; the case still fails.
        if payload:
            next_btn.wait_for()
            check(next_btn.evaluate("b=>b===document.activeElement") and
                  "回声协议" in status.inner_text() and not commit.is_visible(),"review")
            self.audit("save-next",True)
            check(self.cycle("#nd-extra","import-review")==4,"hidden confirm focusable")
            k.press("Enter")
            commit.wait_for()
            check(commit.evaluate("b=>b===document.activeElement") and not next_btn.is_visible(),"commit focus")
            check("替换" in status.inner_text() and "备份" in status.inner_text(),"missing overwrite warning")
            self.audit("save-warning",True)
            self.readable(status,"save-warning")
            check(self.cycle("#nd-extra","confirm-tabs")==4,"hidden next focusable")
            k.press("Shift+Tab")
            self.focus("#nd-extra .nd-btn:first-child")
            with p.expect_download() as transfer:
                k.press("Enter")
            item=transfer.value
            check(item.failure() is None,"backup failed")
            check(json.loads(item.path().read_bytes())==json.loads(old),"wrong backup")
            item.delete()
            self.audit("save-export",True)
            k.press("Tab")
            check(commit.evaluate("b=>b===document.activeElement"),"export returns to confirmation")
            self.readable(status,"save-after-export")
        else:
            status.filter(has_text="JSON").wait_for()
            self.readable(status,"malformed-json")
            check(not next_btn.is_visible() and not commit.is_visible(),"bad file accepted")
        k.press("Escape")
        panel.wait_for(state="hidden")
        self.focus("#nd-screen .nd-stack button:last-child")
        self.audit("save-cancel",True)
        check(p.evaluate("localStorage.getItem('neondrift:run:v1')")==old,
              "cancel must not store changes")

    def readable(self,element,where):
        info=element.evaluate("""el=>{
          const r=el.getBoundingClientRect(),modal=el.closest('#nd-extra,.nd-task')?.getBoundingClientRect();
          const onScreen=r.top>=Math.max(-1,modal.top-1)&&r.bottom<=Math.min(innerHeight+1,modal.bottom+1)&&
             r.right<=Math.min(innerWidth+1,modal.right+1)&&r.left>=Math.max(-1,modal.left-1)&&
             el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1;
          return [onScreen,el.innerText,Math.round(r.top),Math.round(r.bottom)];
        }""")
        if not info[0]:
            self.problems.append((where,"text out of bounds",info))
            self.audit(where+"-text",True)

    def new_panels(self):
        p,k=self.page,self.key
        # Keep interception enabled before any browser input, including the first key.
        p.on("filechooser",lambda event: None)
        self.title()
        check(p.evaluate("devicePixelRatio")==self.ratio,"DPR mismatch")
        self.audit("no-save-title",True)
        k.press("Tab")
        check(self.cycle("#nd-screen","fresh-title")>=4,"title entries missing")
        self.save_panel()
        k.press("ArrowDown")
        self.focus("#nd-screen .nd-btn.primary")
        k.press("Enter")
        self.mode()
        self.wait("s.prompt && s.drawCalls>0")
        prior=p.evaluate("localStorage.getItem('neondrift:run:v1')")
        check(prior,"no initial save")
        k.press("j")
        p.locator(".nd-book").wait_for()
        k.press("2")
        self.click("云上花房", ".nd-row:visible")
        p.locator("button[data-track=garden]").click()
        self.wait("s.sites.some(u=>u.id==='garden' && u.tracked)")
        k.press("Escape")
        self.mode()
        label=p.locator("#nd-distance")
        label.filter(has_text="沿街").wait_for()
        self.readable(label,"route")
        self.audit("route",True)
        print("  route:",label.inner_text(),flush=True)
        k.press("Escape")
        self.mode("paused")
        self.audit("pause-menu",True)
        k.press("Tab")
        check(self.cycle("#nd-screen","pause")>=6,"pause entries missing")
        for _ in range(2):
            k.press("ArrowDown")
        photo=p.locator("#nd-screen .nd-btn",has_text="城市摄影")
        check(photo.evaluate("b=>b===document.activeElement"),"photo not focused")
        k.press("Enter")
        frame=p.locator("#nd-photo[open]")
        frame.wait_for()
        self.focus("#nd-photo [data-action=reset]")
        self.audit("photo",True)
        frozen=self.state()
        check(self.cycle("#nd-photo","photo-tabs")>=8,"unreachable photo controls")
        for key in ("ArrowRight","ArrowUp","=","c","g","h"):
            k.press(key)
        self.audit("photo-clean",True)
        check(self.cycle("#nd-photo","photo-clean")==1,"hidden controls reachable")
        self.focus("#nd-photo [data-action=chrome]")
        k.press("Enter")
        self.audit("photo-adjusted",True)
        for key in ("w","p","j","v","b","f","e"):
            k.press(key)
        changed=self.state()
        a,b=frozen["photo"],changed["photo"]
        check(not b["clean"] and b["grid"] and a["yaw"]!=b["yaw"] and a["fov"]>b["fov"] and
              a["crop"]!=b["crop"],"photo controls")
        for field in ("player","yaw","pitch","time","motion","clock","weather","firstPerson","attacks"):
            check(frozen[field]==changed[field],"simulation advanced: "+field)
        k.press("Escape")
        frame.wait_for(state="detached")
        self.mode("paused")
        check(photo.evaluate("b=>b===document.activeElement"),"Escape lost photo entry")
        self.audit("photo-exit")
        k.press("Escape")
        self.mode()
        k.press("k")
        frame.wait_for()
        self.focus("#nd-photo [data-action=reset]")
        k.press("Escape")
        self.mode()
        self.focus("#game")
        k.press("Escape")
        self.mode("paused")
        self.click("返回主菜单")
        self.mode("title")
        raw=p.evaluate("localStorage.getItem('neondrift:run:v1')")
        check(raw,"nothing saved")
        self.audit("has-save-title",True)
        k.press("Tab")
        check(self.cycle("#nd-screen","saved-title")>=5,"continue entries missing")
        self.save_panel(prior.encode("utf-8"))
        k.press("ArrowDown")
        k.press("Enter")
        self.mode()
        label.filter(has_text="沿街").wait_for()

    def run(self,tools=False):
        print("TEST", self.tag,flush=True)
        if tools:
            self.new_panels()
        else:
            self.nav()
            self.journal()
            self.exhibits()
        check(not self.errors,self.errors)
        print("CHECKED",self.tag,"permission calls=0","attention:",len(self.problems),flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shots",action="store_true",help="temporary game-only PNGs from first case")
    parser.add_argument("--narrow",action="store_true",help="also check narrow 400x450")
    parser.add_argument("--effective",action="store_true",help="also 640×360 and 1093×614 CSS at DPR 1.25")
    parser.add_argument("--compact",action="store_true",help="first small case only")
    parser.add_argument("--tools",action="store_true",help="short controls, backup, photo and route audit")
    opts=parser.parse_args()
    cases=[(800,450,1.25,True),(800,450,1,False),(1366,768,1,True),(1366,768,1.25,False)]
    if opts.effective:
        cases += [(1093,614,1.25,True),(640,360,1.25,True)]
    if opts.compact:
        cases=cases[:1]
    if opts.narrow:
        cases.append((400,450,1.25,True))
    shots=Path(tempfile.mkdtemp(prefix="neon-ui-")) if opts.shots else None
    if shots:
        print("Temporary game-only captures",shots,flush=True)
    problems=[]
    with sync_playwright() as driver:
        b=driver.chromium.launch(channel="msedge",headless=True,args=["--disable-background-networking"])
        try:
            for i,case in enumerate(cases):
                folder=shots/str(case[0]) if shots and (i==0 or case[0]==400) else None
                if folder:
                    folder.mkdir(exist_ok=True)
                d=Display(b,case,folder)
                try:
                    d.run(opts.tools)
                    if d.problems:
                        problems.append((d.tag,d.problems))
                except Exception as exc:
                    print("FAIL",d.tag,exc,d.errors[:5],flush=True)
                    print(d.page.locator("body").inner_text()[:500],flush=True)
                    problems.append((d.tag,str(exc)[:250]))
                finally:
                    d.context.close()
        finally:
            b.close()
    check(not problems,problems)
