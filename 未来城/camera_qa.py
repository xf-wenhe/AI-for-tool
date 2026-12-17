"""Official Edge runtime, keyboard and mouse only: the west gate and gallery.
python -B camera_qa.py [--contact]. A fresh player rides from the actual
spawn: no imported progress, changed settings, teleportation or GPU flags.
The optional contact sheet is in memory and includes only the game page.
"""
import argparse
from base64 import b64encode
from io import BytesIO
from math import pi,ceil,sin,cos,acos,atan2,hypot
from pathlib import Path
from time import monotonic
from PIL import Image
from playwright.sync_api import sync_playwright

# Observe the actual camera sent to Three without changing simulation, view
# or shader state. OBB tests use the rendered block's real instance matrices.
OBSERVE="""()=>{
  const original=THREE.Scene.prototype.onBeforeRender;
  let visible=null,lens=null;
  THREE.Scene.prototype.onBeforeRender=function(renderer,scene,camera,...rest){
    visible=scene;lens=camera;
    return original.call(this,renderer,scene,camera,...rest);
  };
  const frames=[],samples=[];
  let last=null;
  function observe(t) {
    if(last!==null)frames.push(t-last);
    if(!samples.length||t-samples[samples.length-1].t>=180) {
      const s=neonDrift.snapshot();samples.push({t,blocks:s.chunkCount,calls:s.drawCalls,tri:s.triangles});
    }
    last=t;requestAnimationFrame(observe);
  }
  requestAnimationFrame(observe);
  window.cameraStats=()=>{
    const sorted=frames.slice().sort((a,b)=>a-b);
    return {frames:frames.length,samples:samples.length,blocks:[...new Set(samples.map(s=>s.blocks))],
      peakDraw:Math.max(...samples.map(s=>s.calls)),peakTri:Math.max(...samples.map(s=>s.tri)),
      p50:+sorted[Math.floor(.5*sorted.length)].toFixed(1),
      p95:+sorted[Math.floor(.95*sorted.length)].toFixed(1)};
  };
  window.cameraWitness=()=>{
    const s=neonDrift.snapshot(),eye=lens.position.clone();
    const head=new THREE.Vector3(s.x,s.y+1.58,s.z),reach=head.distanceTo(eye);
    const ray=new THREE.Ray(eye,new THREE.Vector3(0,0,-1).applyQuaternion(lens.quaternion));
    const boom=new THREE.Ray(eye,head.clone().sub(eye).normalize());
    const chunk=visible.children.find(g=>g.position.x===-192&&g.position.z===0&&g.isGroup);
    const mesh=chunk?.children.find(b=>b.isInstancedMesh&&b.count>250&&b.geometry.type==='BoxGeometry');
    if(!mesh)throw Error('missing rendered canal scenery');
    const unit=new THREE.Box3(new THREE.Vector3(-.5,-.5,-.5),new THREE.Vector3(.5,.5,.5));
    const box=new THREE.Matrix4(),inverse=new THREE.Matrix4(),local=new THREE.Ray(),p=new THREE.Vector3();
    let nearest=999,inside=null,obstruction=null;
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,box);box.premultiply(mesh.matrixWorld);
      inverse.copy(box).invert();
      if(unit.containsPoint(p.copy(eye).applyMatrix4(inverse)))inside=i;
      if(local.copy(ray).applyMatrix4(inverse).intersectBox(unit,p))
        nearest=Math.min(nearest,p.applyMatrix4(box).distanceTo(eye));
      if(reach>.1&&local.copy(boom).applyMatrix4(inverse).intersectBox(unit,p)) {
        const depth=p.applyMatrix4(box).distanceTo(eye);
        if(depth<reach-.03&&(!obstruction||depth<obstruction.depth))
          obstruction={index:i,depth,xyz:box.elements.slice(12,15)};
      }
    }
    return {eye:eye.toArray(),euler:lens.rotation.toArray().slice(0,3),fov:lens.fov,
      player:[s.x,s.z],yaw:s.yaw,pitch:s.pitch,firstPerson:s.firstPerson,
      rider:!!s.ride,reach,nearest,inside,obstruction};
  };
}"""


def suite(page,contact):
    t=monotonic()
    page.set_default_timeout(5400)
    errors=[];issues=[];frames=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.on('download',lambda d:errors.append('unexpected download'))
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.wait_for_function('!!window.neonDrift')
    page.evaluate(OBSERVE)
    k=page.keyboard;m=page.mouse
    def state():return page.evaluate('neonDrift.snapshot()')
    def wait(cond,ms=4200):
        page.wait_for_function("()=>(s=>"+cond+")(neonDrift.snapshot())",timeout=ms)
    def still(ms=80):
        page.wait_for_timeout(ms)
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))")
    def read():return page.evaluate('cameraWitness()')
    def point(name,validate=True):
        still(120)
        obs=read()
        if contact:
            frames.append(Image.open(BytesIO(page.screenshot())).convert('RGB'))
        short=lambda v:[round(x,3) for x in v]
        print(name,'player',short(obs['player']),'eye',short(obs['eye']),
              'camera reach',round(obs['reach'],3),'near hit',round(obs['nearest'],3),
              'blocker',obs['obstruction'],'inside',obs['inside'],flush=True)
        if validate and (obs['inside'] is not None or obs['obstruction'] or obs['nearest']<.65):
            issues.append(name)
        assert not state()['dragging'] and not state()['pointerLocked']
        assert page.evaluate('!document.pointerLockElement')
        return obs
    def aim(yaw,pitch=-.09):
        # The ordinary right drag is active in both mouse settings. Multiple
        # samples keep changes smaller than the production per-event clamp.
        for _ in range(4):
            s=state()
            dx=round(-((yaw-s['yaw']+pi)%(2*pi)-pi)/.0045)
            dy=round((s['pitch']-pitch)/.0045)
            if abs(dx)+abs(dy)==0:return
            x=round(480-dx/2);y=round(270-dy/2)
            m.move(x,y);m.down(button='right')
            m.move(x+dx,y+dy,steps=max(1,ceil(max(abs(dx),abs(dy))/122)))
            m.up(button='right')
        raise AssertionError(('drag mismatch',yaw,pitch,state()['yaw'],state()['pitch']))
    def foot(axis,target):
        for _ in range(4):
            diff=target-state()[axis]
            if abs(diff)<.16:return
            key=('d' if diff>0 else 'a') if axis=='x' else ('s' if diff>0 else 'w')
            sign=1 if diff>0 else -1
            cutoff=target-sign*min(.263,abs(diff)*.71)
            k.down(key)
            try:wait("s."+axis+(">=" if sign>0 else "<=")+str(cutoff),int(abs(diff)*270+1200))
            finally:k.up(key)
            page.wait_for_timeout(185)
        raise AssertionError(('missed waypoint',axis,target,state()[axis]))
    page.locator('#nd-screen button').first.click()
    wait("s.mode==='playing'")
    k.press('b');wait('!!s.ride')
    aim(pi/2)
    k.down('Shift');k.down('w')
    try:wait('s.x<=-191',22000)
    finally:k.up('w');k.up('Shift')
    k.press('b');wait('!s.ride')
    assert abs(state()['x']+192)<3.5
    print('cold ride reached west road',round(state()['x'],2),round(state()['z'],2),flush=True)
    aim(0)
    foot('z',27);foot('x',-179.49)
    aim(-pi/2,-1.15)
    point('gate/walk')
    k.press('b');wait('!!s.ride')
    point('gate/ride')
    k.press('v');wait('s.firstPerson')
    fp=point('gate/direct first-person')
    assert fp['reach']<.05
    k.press('v');wait('!s.firstPerson')
    still(290)
    prior=read()
    k.press('k');wait('!!s.photo')
    k.press('ArrowRight');k.press('=');still()
    assert state()['photo']['fov']!=prior['fov']
    k.press('Escape');wait("s.mode==='playing'&&s.ride?.active")
    still(140)
    restored=read()
    for field in ('player','eye','euler','pitch','yaw','firstPerson','rider'):
        assert prior[field]==restored[field],(field,prior[field],restored[field])
    print('photo restores camera and parked scooter',flush=True)
    k.press('b');wait('!s.ride');aim(0)
    foot('x',-165);foot('z',16.5)
    k.press('b');wait('!!s.ride');aim(pi,-1.15)
    point('roof/ride')
    k.press('b');wait('!s.ride');aim(0)
    foot('z',13.11);foot('x',-173.58)
    k.down('w');page.wait_for_timeout(400);k.up('w');still()
    # The north wall's face is at z=12.235. Place the lens on the fourth
    # legacy boom sample, then make ten ordinary tiny pointer movements.
    z=state()['z'];assert 12.61<z<12.78,z
    length=hypot(3.3*cos(-.09),.53)
    angle=acos(-(z-12.235-.23)*4.5/length)-atan2(.53,3.3*cos(-.09))
    aim(angle+.024)
    point('wall/initial',False)
    seq=[]
    for i in range(10):
        aim(angle+(.024 if i%2 else -.024))
        still(42);obs=read()
        assert not obs['firstPerson']
        seq.append(round(obs['reach'],3))
        if i<2 and contact:frames.append(Image.open(BytesIO(page.screenshot())).convert('RGB'))
    pops=sum(abs(a-b)>.54 for a,b in zip(seq,seq[1:]))
    print('wall yaw ±1.38 deg, reach',seq,'pops',pops,flush=True)
    if pops>2:issues.append('rapid wall first/third popping')
    aim(0)
    foot('z',13.11);foot('x',-165);foot('z',26)
    assert point('open court')['reach']>2.8
    k.press('v');still();assert read()['reach']<.05 and state()['firstPerson']
    k.press('v');still();assert read()['reach']>2.8 and not state()['firstPerson']
    telemetry=page.evaluate('cameraStats()')
    print('route samples incl screenshot overhead, pacing not raw GPU time:',telemetry,flush=True)
    assert telemetry['blocks']==[25] and state()['chunkCount']==25
    if frames:
        montage=Image.new('RGB',(960,270*((len(frames)+1)//2)))
        for i,img in enumerate(frames):
            montage.paste(img.resize((480,270),Image.Resampling.LANCZOS),(i%2*480,i//2*270))
        buf=BytesIO();montage.save(buf,format='JPEG',quality=85)
        print("DATA="+b64encode(buf.getvalue()).decode("ascii")+";END",flush=True)
    assert not errors,errors
    assert not issues,issues
    print('PASS physical camera route, gate, roof, narrow wall, photos, %.1fs'%(monotonic()-t))


if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--contact',action='store_true');args=a.parse_args()
    with sync_playwright() as client:
        browser=client.chromium.launch(channel='msedge',headless=True,args=['--disable-background-networking'])
        try:
            ctx=browser.new_context(offline=True,accept_downloads=False,viewport=dict(width=960,height=540))
            suite(ctx.new_page(),args.contact)
            ctx.close()
        finally:
            browser.close()
