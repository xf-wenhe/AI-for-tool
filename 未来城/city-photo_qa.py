"""Offline Edge: python -B city-photo_qa.py [--fixture] [--contact]

Real browser input and local PNG validation. --fixture isolates six actual world
sites without the simulation. Otherwise test the integrated index.html.
No personal profile, network or user download folder: Playwright owns and
discards its private downloads; --contact returns a JPEG montage on stdout.
"""
import argparse
from base64 import b64encode
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

STAGE = """()=>{
  const canvas=document.querySelector('#game');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(66,1,.045,375);
  const world=new CityWorld(scene);
  const ambient=new THREE.HemisphereLight(0xd4edff,0xb394be,1.8);
  const key=new THREE.DirectionalLight(0xffcab7,1.7),rim=new THREE.DirectionalLight(0x81cfff,.84);
  key.position.set(-6,5,5);rim.position.set(-4,3,-6);scene.add(camera,ambient,key,rim);
  const photo=new CityPhoto({scene,camera,renderer});
  const resize=()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
    if(photo.active)photo.render();
  };
  window.addEventListener('resize',resize);resize();
  window.fixture=([x,z])=>{
    world.update(x,z,0,107);
    world.sky.material.uniforms.daylight.value=.1;
    scene.fog.color.setHex(0x3f4872);
    camera.position.set(x,1.58,z);camera.rotation.set(-.07,0,0,'YXZ');
    renderer.render(scene,camera);document.querySelector('#test-pause').focus();
    return photo.open({x,z,clock:'22:43',district:world.districtAt(x,z),places:world.places});
  };
  window.view=()=>photo.state();
}"""


def emit_contact(images):
    sheet=Image.new("RGB",(1120,315*((len(images)+1)//2)))
    for idx,img in enumerate(images):
        img.thumbnail((560,315),Image.Resampling.LANCZOS)
        sheet.paste(img,(idx%2*560,idx//2*315))
    with BytesIO() as buf:
        sheet.save(buf,format="JPEG",quality=85)
        print("DATA="+b64encode(buf.getvalue()).decode("ascii")+";END")


def suite(page,fixture,contact):
    errors=[]
    downloads=[]
    images=[]
    page.set_default_timeout(4800)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('download',lambda d:downloads.append(d.suggested_filename))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    key=page.keyboard.press
    modal=page.locator('#nd-photo')
    def state():
        return page.evaluate('window.view ? view() : neonDrift.snapshot().photo')
    def shot():
        if contact:
            images.append(Image.open(BytesIO(page.screenshot())).convert("RGB"))
    def save():
        b=modal.locator('[data-action=save]')
        b.focus()
        with page.expect_download() as pending:
            key("Enter")
        result=pending.value
        assert result.suggested_filename.startswith('NEON-DRIFT_') and result.suggested_filename.endswith('.png')
        with Image.open(result.path()) as f:
            assert f.format=='PNG'
            img=f.convert("RGB")
        result.delete()
        assert max(ImageStat.Stat(img).stddev)>15,'blank image'
        assert img.size==(state()['w'],state()['h'])
        return img
    def controls():
        modal.wait_for()
        assert not page.locator('#overlay').is_visible()
        start=state()
        key('ArrowRight');key('ArrowUp');key('=')
        assert state()['yaw']!=start['yaw'] and state()['pitch']>start['pitch'] and state()['fov']<start['fov']
        key('r');assert state()==start
        page.mouse.move(300,200)
        page.mouse.down();page.mouse.move(344,216,steps=3);page.mouse.up()
        assert state()['yaw']!=start['yaw'] and state()['pitch']!=start['pitch']
        page.mouse.wheel(0,120)
        page.wait_for_function('(v)=>(window.view ? view() : neonDrift.snapshot().photo).fov>v',arg=start['fov'])
        key('r');key('l');key('g');shot()
        key('h');assert state()['clean'];key('Tab')
        assert page.evaluate('document.activeElement.dataset.action')=='chrome'
        key('h')
        modal.locator('[data-action=save]').evaluate('button=>button.click()')
        page.wait_for_timeout(150)
        assert not downloads,downloads
        full=save()
        key('g');key('c')
        square=save()
        assert full.size==(960,540) and square.size==(540,540)
        diff=ImageChops.difference(full.crop((210,0,750,540)),square)
        assert diff.getbbox() is None,'HUD or grid present, or moving simulation'
        key('c');assert state()['w']==959 and state()['h']==411
        key('c');assert state()['w']==432 and state()['h']==540
        page.set_viewport_size(dict(width=1280,height=720))
        page.wait_for_function("document.querySelector('#game').height===720")
        assert state()['w']==576 and state()['h']==720
        shot();key('r')
        assert state()['w']==1280 and state()['crop']==0
        assert page.evaluate('!document.pointerLockElement')
        assert len(downloads)==2
    if fixture:
        page.set_content('<meta charset="utf-8"><canvas id="game"></canvas><div id="overlay"><button id="test-pause">暂停</button></div>')
        page.add_style_tag(path='style.css')
        for path in ('vendor/three.min.js','world.js','city-photo.js'):
            page.add_script_tag(path=path)
        page.evaluate(STAGE)
        assert page.evaluate('fixture([128,-219])')
        controls()
        key("Escape")
        for x,z in ((0,5),(27,-27),(-27,-69),(69,-69),(69,-123),(-165,20),(128,-219)):
            assert page.evaluate('document.activeElement.id')=='test-pause'
            assert page.evaluate('pos=>fixture(pos)',[x,z])
            key('l')
            page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
            assert state()['subject']
            shot()
            print('site',x,z,state()['subject'],'fov',round(state()['fov'],1))
            key('Escape')
        assert not modal.count()
        assert page.evaluate('fixture([0,5])')
        page.evaluate("""()=>{document.querySelector('#game').dispatchEvent(
             new Event('webglcontextlost',{cancelable:true}));}""")
        assert not modal.count()
    else:
        page.goto(Path('index.html').resolve().as_uri())
        page.wait_for_function("!!window.neonDrift")
        def snap():
            return page.evaluate('neonDrift.snapshot()')
        key("k");assert snap()['mode']=='title' and not modal.count()
        page.locator('#nd-screen button').first.click()
        page.wait_for_function("neonDrift.snapshot().mode==='playing'")
        key("b");key("v")
        page.wait_for_function("neonDrift.snapshot().firstPerson&&neonDrift.snapshot().ride?.active")
        old=page.evaluate('JSON.stringify(localStorage)')
        key("k");modal.wait_for();a=snap()
        assert a['mode']=='paused' and a['ride']['active']
        controls()
        for k in ('w','b','f','p','j','e','v'):
            key(k)
        b=snap()
        for field in ('player','yaw','pitch','time','clock','attacks','motion','ride','firstPerson','weather'):
            assert a[field]==b[field],field
        assert page.evaluate('JSON.stringify(localStorage)')==old
        key("Escape")
        assert snap()['mode']=='playing' and snap()['ride']['active']
        assert page.evaluate('document.activeElement.id')=='game'
        key("Escape")
        menu=page.locator('#nd-screen button').filter(has_text="摄影")
        paused=snap();stored=page.evaluate('JSON.stringify(localStorage)')
        menu.click();modal.wait_for();key("l");key("k")
        assert page.evaluate('JSON.stringify(localStorage)')==stored
        assert snap()==paused,'menu view changed during photo inspection'
        assert snap()['mode']=='paused' and menu.evaluate('el=>el===document.activeElement')
        key("Escape");key("v");key("b")
        assert snap()['mode']=='playing' and not snap()['ride'] and not snap()['firstPerson']
        key("k");modal.wait_for();shot()
        modal.locator('[data-action=exit]').click()
        assert snap()['mode']=='playing' and not modal.count()
        # Seed only this test context with an existing post-story courier run.
        page.add_init_script("""(()=>{
          const k='neondrift:run:v1', v=JSON.parse(localStorage.getItem(k));
          Object.assign(v.progress,{stage:4,path:1,ending:1,job:{
            x:-6,z:-90,type:'delivery',name:'交付声波样本',timer:27,pay:85
          }});
          localStorage.setItem(k,JSON.stringify(v));
        })()""")
        page.reload()
        page.wait_for_function("!!window.neonDrift")
        page.locator('#nd-screen button').first.click()
        page.wait_for_function("neonDrift.snapshot().timer>0")
        t0=snap()['timer']
        key('k');modal.wait_for()
        parked=snap();persisted=page.evaluate('JSON.stringify(localStorage)')
        page.wait_for_timeout(1340)
        assert snap()==parked and t0-1<=parked['timer']<=t0
        assert page.evaluate('JSON.stringify(localStorage)')==persisted
        key('Escape')
        page.wait_for_function('(t)=>neonDrift.snapshot().timer<t',arg=parked['timer'])
        print('timer paused',parked['timer'],'after resume',snap()['timer'])
    assert len(downloads)==2 and not errors,(errors,downloads)
    print('PASS offline, controls, native keyboard, ignored synthetic click, full/crop pixel match, resize, focus, clean teardown',downloads)
    if contact:emit_contact(images)


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--fixture',action='store_true')
    ap.add_argument('--contact',action='store_true')
    args=ap.parse_args()
    with TemporaryDirectory(prefix='nd-photo-qa-') as d,sync_playwright() as runner:
        browser=runner.chromium.launch(channel='msedge',headless=True,
            downloads_path=d,args=['--disable-background-networking'])
        try:
            context=browser.new_context(offline=True,accept_downloads=True,
                viewport=dict(width=960,height=540),device_scale_factor=1)
            suite(context.new_page(),args.fixture,args.contact)
            context.close()
        finally:
            browser.close()
