"""Render the eight epilogue designs against unchanged baseline geometry.
Run python -B city-afterglow_qa.py [--contact]. Uses the actual World and
Gameplay modules in an isolated blank Edge document. No user profiles,
network or saves; --contact prints only a game-canvas montage.
"""
import argparse
from base64 import b64encode
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

INIT="""()=>{
  const canvas=document.querySelector('#game');
  const r=new THREE.WebGLRenderer({canvas,antialias:true});
  r.setSize(innerWidth,innerHeight,false);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(73,innerWidth/innerHeight,.045,375);
  scene.add(camera);
  const a=new THREE.HemisphereLight(0xd4edff,0xb394be,1.72);
  const key=new THREE.DirectionalLight(0xffcab7,1.56),rim=new THREE.DirectionalLight(0x81cfff,.84);
  key.position.set(-6,5,5);rim.position.set(-4,3,-6);scene.add(a,key,rim);
  const w=new CityWorld(scene),p={x:0,z:5,y:0,hp:100,heat:0,credits:120,maxHp:100,stamina:100};
  const g=new CityGameplay(scene,w,{player:p,motion:()=>({hours:22}),save(){},notice(){},sound(){},
    look:()=>new THREE.Vector3(0,0,-1),dialog(){}});
  if(!String(g.art.draw).includes('CityAfterglow'))throw Error('missing renderer hook');
  // Cold title uses restore(null). Check each prop location too, where a
  // spurious design could not be concealed by the normal distance cutoff.
  for(const [x,z] of [[0,5],[-8,-60.88],[15,-95],[27,-25]]) {
    Object.assign(p,{x,z});w.update(x,z,0,0);
    g.restore(null);g.update(0,0);
    const batches=g.art.all.map(mesh=>mesh.count);
    CityAfterglow.draw(g,g.art);
    if(g.art.all.some((mesh,k)=>mesh.count!==batches[k]))throw Error('premature display on cold title');
  }
  window.paint=([x,z,yaw,pitch,ending,policy,reduced])=>{
    Object.assign(p,{x,z});
    w.setEffects({quality:'medium',reducedEffects:reduced});
    w.update(x,z,0,107);
    w.sky.material.uniforms.daylight.value=.1;
    scene.fog.color.setHex(0x405274);
    g.restore({stage:ending?4:3,path:1,ending,
      civic:{night:policy?4:3,permit:1,policy,shelf:policy===3}});
    g.update(0,107);
    camera.position.set(x,1.58,z);camera.rotation.set(pitch,yaw,0,'YXZ');
    r.render(scene,camera);
    return {draw:r.info.render.calls,tri:r.info.render.triangles,chunks:w.chunks.size};
  };
}"""

views=[
    ('library',[-8,-60.88,1.570796,.264],[(0,0),(1,0),(2,0)]),
    ('station',[15,-95,0,.365],[(1,0),(1,1),(1,2),(1,3)]),
    ('teahouse',[18.6,-33,0,.046],[(1,0),(1,1)]),
    ('produce',[35.4,-33,0,.045],[(1,0),(1,2)]),
    ('market-path',[27,-25,0,.04],[(1,0),(1,1),(1,2),(1,3)]),
]

def run(page,contact):
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
    page.set_content('<meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><canvas id="game"></canvas>')
    for name in ('vendor/three.min','world','signals','districts','city-contracts','city-exhibits',
                 'city-street-life','city-trials','city-afterglow','gameplay'):
        page.add_script_tag(path=str(Path(__file__).with_name('gameplay.js').parent/(name+'.js')))
    page.evaluate(INIT)
    shots=[]
    for title,pose,states in views:
        old=None
        for ending,policy in states:
            stats=page.evaluate('s=>paint(s)',pose+[ending,policy,title=='market-path'])
            f=Image.open(BytesIO(page.screenshot())).convert('RGB')
            assert stats['chunks']==25
            if old:
                assert stats['draw']==before['draw'],(title,stats,before)
                diff=ImageChops.difference(f,old).convert('L')
                changed=sum(diff.histogram()[18:])
                print(title,ending,policy,'pixels',changed,'calls',stats['draw'],
                      'delta triangles',stats['tri']-before['tri'],flush=True)
                if contact:shots.append(f)
                assert changed>180,(title,policy,'no visible difference')
            old=f
            before=stats
    assert not errors,errors
    print('PASS 8 variants + decision-point vista, no draw-call increase, fixed 25-block stream')
    if shots:
        thumb=Image.new('RGB',(1120,315*((len(shots)+1)//2)))
        for i,f in enumerate(shots):
            thumb.paste(f.resize((560,315),Image.Resampling.LANCZOS),(560*(i%2),315*(i//2)))
        buf=BytesIO();thumb.save(buf,format='JPEG',quality=88)
        print('DATA='+b64encode(buf.getvalue()).decode('ascii')+';END')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--contact',action='store_true')
    args=parser.parse_args()
    with sync_playwright() as runner:
        browser=runner.chromium.launch(channel='msedge',headless=True,args=['--disable-background-networking'])
        try:
            ctx=browser.new_context(offline=True,accept_downloads=False,viewport=dict(width=960,height=540))
            run(ctx.new_page(),args.contact)
            ctx.close()
        finally:
            browser.close()
