"""Real WebGL loss and restore, offline and isolated, no changed GPU flags.
Run: python -B webgl_recovery_qa.py [--contact]
No synthetic loss events, real profile, permission grants or output files.
The optional contact sheet is in-memory only and contains the game page.
"""
import argparse
from base64 import b64encode
from io import BytesIO
from json import loads
from pathlib import Path
from time import monotonic
from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright


# Block, count and fail on permission requests; never present a real prompt.
GUARD="""(()=>{
  window.permissionCalls=[];
  for (const [obj,key] of [[Element.prototype,'requestPointerLock'],
      [navigator.mediaDevices,'getDisplayMedia'],[navigator.mediaDevices,'getUserMedia']]) {
    if(obj&&typeof obj[key]==='function')obj[key]=function(){
      window.permissionCalls.push(key);throw Error('unexpected '+key);
    };
  }
  for(const key of ['pointerlockchange','pointerlockerror'])
    document.addEventListener(key,()=>window.permissionCalls.push(key));
})()"""

PROBE="""()=>{
  const el=document.getElementById('game');
  const gl=el.getContext('webgl2')||el.getContext('webgl');
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  const ext=()=>gl.getExtension('WEBGL_lose_context');
  let handle=null;
  const events=[];
  for(const name of ['webglcontextlost','webglcontextrestored'])
    el.addEventListener(name,e=>events.push({name,trusted:e.isTrusted,
      lost:gl.isContextLost(),prevented:e.defaultPrevented}));
  window.resetProbe={
    lose(){handle=ext();if(!handle)throw Error('extension unavailable');handle.loseContext();},
    restore(){handle.restoreContext();},
    lost:()=>gl.isContextLost(),
    events,
    pixels:()=>[gl.drawingBufferWidth,gl.drawingBufferHeight]
  };
  return {available:!!ext(),renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'hidden'};
}"""


def run(page,contact):
    start=monotonic()
    errors=[]
    problems=[]
    images=[]
    page.set_default_timeout(6500)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('download',lambda d:errors.append('unexpected download'))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.add_init_script(GUARD)
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.wait_for_function("!!window.neonDrift")
    info=page.evaluate(PROBE)
    print('renderer',info,flush=True)
    if not info['available']:
        print('SKIP: test-only extension not available');return

    def snap():
        return page.evaluate('neonDrift.snapshot()')
    def raw():
        return page.evaluate("localStorage.getItem('neondrift:run:v1')")
    def wait(condition):
        page.wait_for_function("()=>(s=>"+condition+")(neonDrift.snapshot())")
    def still():
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))")
    def scene(label,with_hud=False):
        # Hide UI only for this image so menu, text, and radar cannot mask a
        # blank WebGL surface. Use no desktop captures or browser UI images.
        shot=page.screenshot(style=None if with_hud else "#overlay {visibility:hidden!important}")
        img=Image.open(BytesIO(shot)).convert('RGB')
        stats=ImageStat.Stat(img)
        entropy=round(img.convert('L').entropy(),2)
        print(label,img.size,'entropy',entropy,'stddev',round(max(stats.stddev),1),flush=True)
        if with_hud:
            assert ImageStat.Stat(img.crop((img.width*3//4,img.height//2,img.width,img.height))).mean[1]<112,'white flash'
        if not with_hud:
            assert entropy>3.6 and max(stats.stddev)>14,'flat webgl canvas '+label
        if contact:
            img.thumbnail((480,270),Image.Resampling.LANCZOS)
            images.append(img)
    def unlocked():
        assert page.evaluate("!document.pointerLockElement&&!permissionCalls.length")
        s=snap()
        assert not s['pointerLocked'] and not s['dragging'] and not s['edgeTurn']
    def mission(a,b):
        for k in ('hp','credits','stage','mission','objective','activities','firstPerson','attacks'):
            assert a[k]==b[k],(k,a[k],b[k])
        assert a['stage']=='02 / 04'
    def reset_screen(number,mode):
        before=snap();saved=raw();assert before['mode']==mode
        page.evaluate('resetProbe.lose()')
        page.wait_for_function('(n)=>resetProbe.events.length===n&&resetProbe.lost()',arg=number*2-1)
        assert page.evaluate('resetProbe.events.at(-1).trusted')
        assert snap()['graphics']=='lost'
        assert page.locator('#nd-render-status').is_visible()
        page.keyboard.press('Enter')
        if mode=='dialog':
            page.keyboard.press('1')
            page.keyboard.press('Escape')
        page.wait_for_timeout(240)
        a=snap()
        assert a['mode']==mode and a['time']==before['time'] and a['stage']==before['stage']
        assert raw()==saved
        page.evaluate('resetProbe.restore()')
        page.wait_for_function('(n)=>resetProbe.events.length===n&&!resetProbe.lost()',arg=number*2)
        still()
        b=snap()
        assert b['mode']==mode and b['graphics']=='ready' and b['stage']==before['stage']
        assert b['dialogName']==before['dialogName'] and raw()==saved
        assert page.evaluate('resetProbe.events.at(-1).trusted')
        assert not page.locator('#nd-render-status').count()
        print('safe',mode,'frozen, no premature Enter, preserved stage',b['stage'],flush=True)
    def reset(number,photo=False):
        before=snap()
        saved=raw()
        page.evaluate('resetProbe.lose()')
        page.wait_for_function('(n)=>resetProbe.events.length===n&&resetProbe.lost()',arg=number*2-1)
        lost=page.evaluate('resetProbe.events.at(-1)')
        assert lost['trusted'] and lost['prevented'] and lost['lost'],lost
        paused=snap()
        unlocked();mission(before,paused)
        assert paused['mode']=='paused' and not paused.get('photo') and not paused['motion']['moving']
        assert not page.locator('#nd-photo').count()
        assert not page.locator('#overlay').evaluate('el=>el.hidden')
        if photo:
            assert raw()==saved and paused['ride']==before['ride']
        else:
            page.keyboard.up('w')
            page.mouse.up(button='right')
        progress=loads(raw())
        assert progress['progress']['stage']==1 and progress['player']['hp']==before['hp']
        assert '已暂停' in page.locator('#nd-screen').inner_text()
        assert page.locator('#nd-screen button').first.is_visible()
        assert '图形' in page.locator('#nd-render-status').inner_text()
        assert paused['graphics']=='lost'
        scene('lost / pause panel',True)
        page.wait_for_timeout(175)
        assert snap()['time']==paused['time']
        # Probe a premature resume: an unavailable renderer must never leave
        # the simulation moving invisibly behind a completely black canvas.
        page.keyboard.press('Escape')
        page.wait_for_timeout(180)
        premature=snap()
        if premature['mode']=='playing':
            page.keyboard.down('w')
            page.wait_for_timeout(180)
            page.keyboard.up('w')
            hidden=snap()
            problems.append(dict(path='photo' if photo else 'play',premature=hidden['mode'],
               lost=page.evaluate('resetProbe.lost()'),seconds=round(hidden['time']-paused['time'],3),
               movement=round(abs(hidden['z']-paused['z'])+abs(hidden['x']-paused['x']),3)))
            print('ISSUE',problems[-1],flush=True)
            page.keyboard.press('Escape')
            paused=snap()
        else:
            assert premature['time']==paused['time']
            page.keyboard.press('Enter');page.keyboard.press('k')
            assert snap()['mode']=='paused' and not snap().get('photo')
        if photo:
            page.set_viewport_size(dict(width=960,height=540))
            still()
        stable=raw()
        page.evaluate('resetProbe.restore()')
        page.wait_for_function('(n)=>resetProbe.events.length===n&&!resetProbe.lost()',arg=number*2)
        still()
        assert page.evaluate('resetProbe.events.at(-1).trusted')
        recovered=snap();unlocked();mission(before,recovered)
        assert recovered['mode']=='paused' and raw()==stable
        assert recovered['graphics']=='ready' and not page.locator('#nd-render-status').count()
        for k in ['x','z','time','yaw','pitch','ride']:
            assert recovered[k]==paused[k],(k,recovered[k],paused[k])
        assert page.evaluate('resetProbe.pixels()')==list(page.viewport_size.values())
        scene('restored / paused')
        page.keyboard.press('Escape')
        wait("s.mode==='playing'&&s.drawCalls>20&&s.triangles>10000&&s.chunkCount===25")
        page.wait_for_timeout(190)
        now=snap();mission(before,now);unlocked()
        assert now['time']>paused['time']
        for k in ['x','z','yaw','pitch']:
            assert now[k]==paused[k],('stuck input',k,now[k],paused[k])
        scene('recovered / '+('first-person rider' if photo else 'third-person'))
        print('trusted restoration',number,now['stage'],now['drawCalls'],now['triangles'],flush=True)
    key=page.keyboard.press
    reset_screen(1,'title')
    page.locator('#nd-screen button').first.click()
    wait("s.mode==='playing'&&!!s.prompt")
    key('e');wait("s.mode==='dialog'")
    reset_screen(2,'dialog')
    key('1');wait("s.mode==='playing'&&s.stage==='02 / 04'")
    page.mouse.move(400,200)
    page.mouse.down(button='right');page.mouse.move(429,211)
    page.keyboard.down('w');wait("s.z<4.55&&s.dragging")
    reset(3)
    page.keyboard.down('w')
    page.mouse.move(560,225);page.mouse.move(959,229)
    wait("s.edgeTurn!==0")
    page.set_viewport_size(dict(width=1280,height=720))
    page.keyboard.up('w')
    wait("!s.edgeTurn&&!s.motion.moving")
    still();unlocked()
    assert page.evaluate("document.querySelector('#game').style.cursor")==''
    yaw=snap()['yaw'];page.wait_for_timeout(140)
    assert snap()['yaw']==yaw
    print('live resize cleared edge turn and cursor',flush=True)
    key('v');key('b')
    wait("s.firstPerson&&s.ride?.active")
    key('p');key('k');wait("s.photo&&s.mode==='paused'")
    key('l');key('g');still()
    reset(4,True)
    key('k');wait("!!s.photo");key('Escape');wait("s.mode==='playing'")
    key('b');key('v');key('p')
    checkpoint=loads(raw());assert checkpoint['progress']['stage']==1
    unlocked()
    print(page.evaluate("resetProbe.events"),flush=True)
    page.reload()
    page.wait_for_function("!!window.neonDrift")
    page.locator('#nd-screen button').first.click()
    wait("s.mode==='playing'&&s.stage==='02 / 04'")
    final=snap();unlocked()
    assert final['hp']==checkpoint['player']['hp'] and not final['firstPerson']
    assert final['x']==checkpoint['player']['x'] and final['z']==checkpoint['player']['z']
    scene('continue after reload')
    if images:
        sheet=Image.new('RGB',(960,270*((len(images)+1)//2)))
        for i,img in enumerate(images):
            sheet.paste(img,(i%2*480,i//2*270))
        buf=BytesIO();sheet.save(buf,format='JPEG',quality=84)
        print('DATA='+b64encode(buf.getvalue()).decode('ascii')+';END',flush=True)
    assert not errors,errors
    assert not problems,problems
    print('PASS real render losses, pause, viewport, two views, scooter, mission, reload, permission guards, %.1fs'%(monotonic()-start))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--contact',action='store_true')
    args=parser.parse_args()
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',headless=True,args=['--disable-background-networking'])
        try:
            ctx=browser.new_context(offline=True,accept_downloads=False,viewport=dict(width=960,height=540))
            run(ctx.new_page(),args.contact)
            ctx.close()
        finally:
            browser.close()
