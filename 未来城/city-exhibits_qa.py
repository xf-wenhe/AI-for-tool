"""Run with python -B city-exhibits_qa.py from game1.
Offline keyboard integration using the real HUD + gameplay with a simulated
clock, actor location and memory-only save. No WebGL, user profile or network.
"""
from playwright.sync_api import sync_playwright

SETUP = """([hour,reduced])=>{
  const map=Object.assign(Object.create(CityWorld.prototype),{
    seed:2077,chunks:new Map(),effects:{reducedEffects:reduced},time:0
  });
  const p={x:128,z:-219,y:0,hp:100,maxHp:100,credits:120,stamina:100,heat:0};
  const hud=new CityHUD({closeDialog:()=>hud.closeDialog()});
  hud.play();
  let progress=null;
  const g=new CityGameplay(new THREE.Group(),map,{
    player:p,motion:()=>({hours:hour}),notice(){},sound(){},
    save(){progress=JSON.parse(JSON.stringify(g.serialize()));},
    dialog(d){hud.dialog({...d,choices:d.choices.map(c=>({...c,action(){
      hud.closeDialog();c.action?.();
    }}))});}
  });
  const move=(x,z)=>{p.x=x;p.z=z;g.update(0,0);};
  move(128,-219);
  window.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.repeat)return;
    if(hud.mode==='dialog'&&e.code==='Escape')hud.closeDialog();
    else if(hud.mode==='play'&&e.code==='KeyE')g.interact();
  });
  window.testExhibits={
    status(){return {mode:hud.mode,credits:p.credits,...g.getHUD().exhibits};},
    reload(){hud.closeDialog();g.restore(progress);g.update(0,0);},
    pier(){move(-165,20);}
  };
}"""

def run(page,hour,reduced):
    page.set_content('<meta charset="utf-8"><div id="overlay"></div>')
    page.add_style_tag(path="style.css")
    for path in ("vendor/three.min.js","world.js","signals.js","districts.js",
                 "city-contracts.js","city-exhibits.js","gameplay.js","ui.js"):
        page.add_script_tag(path=path)
    page.evaluate(SETUP,[hour,reduced])
    page.set_default_timeout(1800)
    def state():
        return page.evaluate("testExhibits.status()")
    def keys(*seq):
        for button in seq:
            page.keyboard.press(str(button))
    def check(needle):
        panel=page.locator(".nd-dialogbox")
        assert needle in panel.inner_text(),panel.inner_text()
        assert panel.locator(".nd-exhibit-art svg[role=img]").count()==1
        assert panel.locator("svg").get_attribute("aria-label")
        assert panel.evaluate("e=>e.scrollWidth<=e.clientWidth+2")
        assert panel.evaluate("e=>e.scrollHeight<=e.clientHeight+3"),panel.inner_text()
        if reduced:
            assert panel.locator("svg animateTransform").count()==0
    keys("e")
    check("星潮望远镜")
    assert ("日间模式" in page.locator(".nd-line").inner_text())==(6<=hour<18)
    keys("Enter",3)
    check("还差一点")
    keys(2,"Escape")
    assert state()["mode"]=="play"
    page.evaluate("testExhibits.reload()")
    keys("e",1,2,3)
    check("仰角")
    keys(4,3)
    check("曝光完成")
    keys("Escape")
    for i in (2,3):
        keys("e",i,4,3,4,3,"Escape")
    assert state()["plates"]==3 and state()["credits"]==174
    page.evaluate("testExhibits.pier()")
    keys("e","ArrowDown","Enter")
    check("末班渡船")
    keys(1,3,2)
    check("确认后不可改写")
    keys("Escape")
    assert state()["note"] is None
    keys("e",2,1,3,2,1)
    check("归航印")
    keys("Escape")
    page.evaluate("testExhibits.reload()")
    keys("e",4)
    check("归航印")
    assert state()["credits"]==206 and state()["seal"] and state()["note"]==dict(i=1,to=2,path=1)
    print("PASS real keyboard, SVG, ESC, reload, rewards",page.viewport_size,"hour",hour,"reduced",reduced)

if __name__=="__main__":
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel="msedge",headless=True,args=[
            "--disable-gpu","--disable-webgl","--disable-background-networking"])
        try:
            for width,height,hour,reduced in ((1280,720,21,False),(960,540,10,True)):
                ctx=browser.new_context(offline=True,viewport=dict(width=width,height=height),
                                        reduced_motion="reduce" if reduced else "no-preference")
                page=ctx.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
                run(page,hour,reduced)
                assert not errors,errors
                ctx.close()
        finally:
            browser.close()
