// Model floors, not an assertion of real-world access. The count and elevations
// come from the facade renderer, not from guessing a storey count from a roof.
// The curated landmarks, exhibition decks and private interiors stay separate.
import * as T from 'three';
import {localPoint,streetPoint,rectInStreet} from 'city/tokyo-doors';
const unit=new T.BoxGeometry(),quad=new T.PlaneGeometry();
const satin=new T.MeshStandardMaterial({roughness:.74,metalness:.08}),
      light=new T.MeshBasicMaterial(),pane=new T.MeshStandardMaterial({transparent:true,opacity:.125,roughness:.32,metalness:.15,color:0xafcbd2,depthWrite:false});
const palettes=[
 [0x3d5f59,0xd1b581,0x8b6040,0xddd1b5,0x775348],
 [0x40596a,0xc79266,0x775246,0xcfc7bb,0x9a795b],
 [0x884736,0xcfb283,0x634934,0xddcfbf,0x576f66],
 [0x49465f,0xcab485,0x937157,0xd9cbba,0x86735d],
 [0x426369,0xb5a685,0x80583c,0xe4dccc,0x634445]
];
const uses=[
 ['风物书廊','装帧 · 街区藏书'],['工艺展室','陶器 · 陈列台'],['窗景茶席','木色 · 茶器'],['灯下画室','色样 · 构成'],['阅读工坊','长桌 · 笔记']
];
const themes={restaurant:2,office:4,hotel:2,store:1,library:0,gallery:3};
const restricted=/警察|交番|病院|署$|大学|保育|住宅|保安|消防|病棟|マンション|診療|学校|社宅|寮$|医院|郵便|国立|税務|役所|庁舎|本社|大使館|銀行|教会|神社|寺院|私有|保健|クリニック|メディカル|病室|レジデンス|アパート|ハイツ|コーポ|荘$|住宅|社屋|管理棟|変電|倉庫|裁判所/;
export function riseSpec(b,{height,ground,podium,podiumRows,tower}){
 if(!b.walkableDoor||!Object.hasOwn(themes,b.type)||b.venue||b.civic||b.precinct||b.privateDeck||b.entry?.inaccessible||
   b.sharedFootprint||b.private||b.access==='private'||b.access==='no'||b.id==='osm-137626370'||!b.generatedName&&restricted.test(b.name))return null;
 const n=tower?Math.max(1,Math.round((height-2.85-podium)/3.58)):0,count=1+podiumRows+n;
 const dy=(podium-ground)/podiumRows,step=n?(height-2.85-podium)/n:0;
 if(!Number.isInteger(count)||count<3||count>91||!Number.isFinite(dy)||dy<2.48||dy>4.56||n&&(!Number.isFinite(step)||step<2.48))return null;
 const frame=b.walkableDoor;
 // The lift panel fits on the back section of the left wall. Only an
 // already accepted, continuously walkable street entrance can opt in.
 if(frame.roomWidth<1.70||frame.roomDepth<2.35)return null;
 // The inset tower is not a vertical extrusion of the street lobby. Fit an
 // axis-aligned rectangle in its own rotated envelope in the door's frame.
 let inset=null;
 if(n){
   const pts=tower.map(([x,z])=>localPoint(frame,b.x+x,b.z+z));
   const [a,c,d]=pts,u=c.x-a.x,v=c.z-a.z,w=Math.hypot(u,v),h=Math.hypot(d.x-c.x,d.z-c.z);
   const cos=Math.abs(u)/w,sin=Math.abs(v)/w;
   const narrow=frame.roomWidth<2.34;
   const rw=narrow?4:Math.min(frame.roomWidth,17),rd=Math.min(frame.roomDepth,narrow?8:18);
   const scale=Math.min(1,(w-.56)/(rw*cos+rd*sin),(h-.56)/(rd*cos+rw*sin));
   if(!Number.isFinite(scale)||rw*scale<2.34||rd*scale<2.35)return null;
   inset={ox:(a.x+d.x)/2,oz:(a.z+d.z)/2,w:scale*rw,d:scale*rd};
 }
 return {count,ground,dy,podium,podiumRows,n,step,inset};
}
export function makeStack(source){
 const s=source.riseSpec;
 if(!s)return null;
 return Array.from({length:s.count},(_,i)=>{
   const k=i-s.podiumRows-1,tower=k>=0;
   const base=i===0?0:tower?s.podium+k*s.step:s.ground+(i-1)*s.dy;
   const span=i===0?s.ground:tower?s.step:s.dy;
   const theme=i<2?themes[source.type]:(i+(source.seed>>>0))%uses.length;
   const [title,subtitle]=uses[theme];
   return {i,base,feet:base+.13,ceil:base+span-.16,theme,title:i===0?'沿街门厅':i===1?'二层公共厅':title,
     subtitle:i===0?'街道出口':i===1?'公共空间':subtitle,inset:tower?s.inset:null};
 });
}
function batch(root){
 const a=[],glow=[],glass=[];
 const box=(x,y,z,w,h,d,tint,kind=0,rot=0)=>{
  if(w>.001&&h>.001&&d>.001)(kind===1?glow:kind===2?glass:a).push([x,y,z,w,h,d,tint,rot]);
 };
 function finish(){
  const dummy=new T.Object3D(),color=new T.Color();
  for(const [data,material] of [[a,satin],[glow,light],[glass,pane]]){
   if(!data.length)continue;
   const mesh=new T.InstancedMesh(unit,material,data.length);
   for(const [i,[x,y,z,w,h,d,tint,rot]] of data.entries()){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.y=rot;dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.set(tint));
   }
   root.add(mesh);
  }
 }
 return {box,finish};
}
// A private per-floor sign. release(root) owns the texture and material, not the shared plane.
function plaque(root,w,x,y,z,level){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;
 const g=canvas.getContext('2d');
 g.fillStyle='#243c3d';g.fillRect(0,0,512,160);g.fillStyle='#ebc382';g.fillRect(10,12,6,136);
 g.font='600 73px Georgia';g.fillText((level.i+1)+'F',32,102,148);
 g.font='600 45px system-ui';g.fillStyle='#fff4dd';g.fillText(level.title,195,78,298);
 g.font='22px system-ui';g.fillStyle='#ddccb2';g.fillText('模 拟 空 间     /     LIFT',196,122,300);
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 const sign=new T.Mesh(quad,new T.MeshBasicMaterial({map:tex,toneMapped:false}));
 sign.userData.ownedSurface=true;sign.position.set(x,y,z);sign.scale.set(w,w*.3125,1);root.add(sign);
}
export function skyRoom(p,level){
 const {frame,b}=p;
 const {w,d,ox,oz}=level.inset??{w:frame.roomWidth,d:frame.roomDepth,ox:0,oz:p.offset};
 const sx=w/b.width,sz=d/b.depth,W=w*.5,D=d*.5,H=level.ceil-level.feet;
 const root=new T.Group(),local=[],world=[],anchors=[],zones=[];
 root.name='sim-floor-'+(level.i+1)+'-'+level.title;
 root.scale.set(1/p.sx,1,1/p.sz);root.position.set(ox/p.sx,level.feet,(oz-p.offset)/p.sz);
 const {box,finish}=batch(root);
 const [accent,brass,oak,wall,cloth]=palettes[level.theme],dark=0x303c40,trim=0x685346;
 const hit=(x,z,w,d)=>{
    local.push({minX:b.x+(x-w/2)/sx,maxX:b.x+(x+w/2)/sx,minZ:b.z+(z-d/2)/sz,maxZ:b.z+(z+d/2)/sz});
    world.push(rectInStreet(frame,x-w/2+ox,x+w/2+ox,z-d/2+oz,z+d/2+oz));
 };
 const zone=(z,depth,label)=>zones.push({x:0,z:z/sz,w:(w-.18)/sx,d:depth/sz,label});
 const stops=[];
 const point=(key,label,x,z,yaw)=>stops.push({key,label,x:b.x+x/sx,z:b.z+z/sz,yaw});
 const spot=(x,z,yaw)=>anchors.push({x:x/sx,z:z/sz,yaw});
 // Unbroken slab, closed sides, full glass barrier facing the city. On a
 // recessed tower the entire room moves inside the tower, including lift.
 box(0,-.048,0,w,.096,d,oak);box(0,H-.034,0,w,.068,d,0xeee7d9);
 const boards=Math.ceil(w/.31);
 if(d>3.14&&w>=2.6){
   const width=Math.min(w*.43,2.35),length=d-1.22;
   box(0,.006,0,width,.006,length,accent);
   for(const s of [-1,1]){
     box(s*(width*.5-.031),.011,0,.022,.003,length-.04,brass);
     box(s*(width*.5-.079),.011,0,.008,.003,length-.146,wall);
     box(0,.011,s*(length*.5-.031),width-.08,.003,.022,brass);
     box(0,.011,s*(length*.5-.079),width-.166,.003,.008,wall);
   }
   const ornament=Math.min(width*.127,.25);
   for(const s of [-1,1]){
     const z=s*(length*.5-.58);
     box(0,.011,z,ornament,.003,ornament,brass,0,Math.PI/4);
     box(0,.014,z,ornament*.66,.003,ornament*.66,accent,0,Math.PI/4);
   }
 }
 for(let i=1;i<boards;i++)box(-W+i*w/boards,.001,0,.009,.002,d-.10,trim);
 for(const side of [-1,1]){
   const x=side*(W-.048);
   box(x,H/2,0,.094,H,d,wall);hit(x,0,.094,d);
   box(x-side*.056,.09,0,.033,.18,d-.06,trim);
   box(x-side*.058,H-.18,0,.033,.083,d-.06,brass);
  box(x-side*.067,H-.125,0,.044,.029,d-.07,trim);
  box(x-side*.098,H-.114,0,.018,.012,d-.08,0xffedce,1);
 }
 box(0,H*.5,-D+.052,w,H,.104,wall);hit(0,-D+.052,w,.104);
 const sill=.66,cap=H-.31,n=Math.max(1,Math.round((w/1.66-1)*.5)*2+1);
 box(0,sill/2,D-.07,w,sill,.133,accent);box(0,cap+.155,D-.07,w,.31,.133,accent);
 box(0,sill+.026,D-.12,w-.1,.052,.22,oak);
 box(0,(cap+sill)/2,D-.065,w-.14,cap-sill,.018,0xe2f3fa,2);
 for(let j=0;j<=n;j++){
   const x=-W+.09+(w-.18)*j/n;box(x,(cap+sill)/2,D-.096,.056,cap-sill,.095,dark);
   box(x,(cap+sill)/2,D-.148,.014,cap-sill,.013,brass);
 }
 hit(0,D-.114,w,.228);
 // Shared clear spine: elevator -> centre -> full-width overlook. Sets of
 // side bays change by floor while keeping a wide, obstacle-free route.
 const q=Math.max(1,Math.min(8,Math.round(d/2.53)));
 for(let i=0;i<q;i++){
   const z=-D+d*(i+.5)/q,ww=Math.min(w*.52,2.73);
   box(0,H-.089,z,ww+.081,.068,.206,trim);box(0,H-.126,z,ww,.012,.133,0xffeed6,1);
 }
 const liftZ=b.compact||p.plan?-D+Math.max(.62,Math.min(d*.3,1.7))*.83:D-Math.min(2.11,d*.24);
 const liftX=-W+.818,portal=Math.min(1.33,Math.max(.84,2*(D-Math.abs(liftZ))-.31)),top=Math.min(2.25,H-.18);
 box(-W+.129,top*.5,liftZ,.082,top,portal+.13,dark);
 for(const s of [-1,1]){
   box(-W+.176,top*.5,liftZ+s*portal*.25,.042,top-.112,portal*.5-.022,0x899191);
   box(-W+.202,top*.5,liftZ+s*(portal*.5+.047),.08,top,.07,brass);
 }
 box(-W+.204,top-.094,liftZ,.048,.034,portal-.12,0xffda78,1);
 hit(-W+.143,liftZ,.242,portal+.148);
 plaque(root,Math.min(w-.68,2.27),0,Math.min(1.53,H-.52),-D+.111,level);
 root.userData.lift={x:liftX/sx,z:liftZ/sz};
 point('lift','楼层电梯 · '+b.storeys+' 层',liftX,liftZ,Math.PI*.5);
 point('main',level.title,0,0,Math.PI);
 point('view','城市观景窗',0,D-.74,Math.PI);
 zone(-D*.67,d*.33,'换乘厅');zone(0,d*.34,level.title);zone(D*.67,d*.33,'城市观景窗');
 const lo=-D+.92,hi=D-1.19;
 const sideDepth=Math.min(1.25,W-.94),slots=Math.floor((hi-lo)/1.95);
 // Narrow towers are still furnished: wall-hung works need no floor area.
 const art=(x,y,z,s,length)=>{
  box(x,y,z,.06,.93,length,oak);
  box(x-s*.041,y,z,.032,.834,length-.088,0xf4e6cb);
  for(let j=0;j<4;j++){
   box(x-s*.066,y-.22+j*.105,z+(j-2)*length*.14,.021,.18+j*.087,length*.116,[brass,cloth,accent,trim][j]);
  }
 };
 for(const s of [-1,1]){
   const x=s*(W-.137);
   if(!slots||sideDepth<.61){
      if(s===1){
        const leaves=Math.max(1,Math.floor(d/2.4));
        for(let j=0;j<leaves;j++){
          const z=d*((j+.5)/leaves-.5),size=Math.min(d/leaves-.80,1.48);
          art(x,1.43,z,s,size);
          box(x-.045,.83,z,.07,.047,size+.074,trim);
          box(x-.069,.837,z,.045,.012,size+.064,brass);
          box(x-.055,1.987,z,.086,.034,.378,dark);
          box(x-.056,1.963,z,.072,.014,.32,0xffe6ba,1);
        }
      }
      continue;
   }
   for(let j=0;j<slots;j++){
     const z=lo+(hi-lo)*(j+.5)/slots;
     if(s<0&&Math.abs(z-liftZ)<1.91)continue;
     const depth=sideDepth,cx=s*(W-.13-depth/2),near=cx-s*depth*.43,style=level.theme;
     hit(cx,z,depth,1.59);
     const plank=(y,t,color)=>box(cx,y,z,depth,t,1.56,color);
     if(style===0){
       box(x-s*.024,1.011,z,.086,1.94,1.56,oak);
       for(let k=0;k<5;k++){
        const y=.174+k*.332;
        plank(y,.039,trim);
        for(let l=0;l<9;l++){
         const v=((k+3)*(l+7)*11+(j+1)*7+level.i*3+(s===1?4:0))%13,hh=.133+v*.012;
         box(near+s*(.117+.011*(v%3)),y+.019+hh/2,z+(l-4)*.161,.217,hh,.124+.011*(v%3),[accent,brass,wall,cloth,trim,dark][v%6]);
        }
       }
       plank(1.98,.062,trim);
     }else if(style===1){
       plank(.357,.714,oak);plank(.755,.084,wall);
       for(let i=-1;i<2;i++){
        const zz=z+i*.448;
        for(let k=0;k<6;k++){
         const ww=.18+.092*Math.sin(k*.69+i*.42);
         box(cx,.83+k*.069,zz,ww,.073,ww,[accent,cloth,brass][i+1],0,k*.144);
        }
       }
       art(x,1.745,z,s,1.105);
     }else if(style===2){
       plank(.228,.456,cloth);plank(.478,.088,accent);
       box(x-s*.066,.684,z,.174,.468,1.54,accent);
       box(near+s*.086,.378,z,.098,.756,.106,trim);
       box(near+s*.086,.783,z,.392,.074,.642,oak);
       box(near+s*.086,.843,z,.236,.05,.378,brass);
       box(near+s*.086,.932,z,.123,.129,.132,wall);
       art(x,1.56,z,s,1.12);
     }else{
       plank(.778,.058,oak);
       for(const a of [-1,1])for(const b of [-1,1])
         box(cx+a*(depth*.5-.074),.378,z+b*.68,.074,.756,.074,trim);
       if(style===3){
         art(x,1.491,z,s,1.28);
         for(let i=0;i<5;i++)box(cx,.84,z+(i-2)*.236,.415,.062,.182,[accent,wall,brass,cloth,dark][i]);
       }else{
         box(cx,.834,z,.484,.048,.642,wall,0,.117);
         box(cx,.868,z,.30,.019,.155,brass);
         box(cx,.883,z-.309,.028,.028,.241,dark);
         box(x-s*.153,1.08,z+.41,.087,.601,.067,dark);
         box(x-s*.192,1.386,z+.41,.282,.12,.336,accent);
         box(x-s*.192,1.32,z+.41,.246,.035,.296,0xffeabc,1);
       }
     }
   }
 }
 if(W>=2.98&&D>=2.11){
    spot(W-sideDepth-.79,D-1.35,0);
    if(D>4.23)spot(W-sideDepth-.79,-D+1.22,.84);
 }
 finish();
 root.userData.riseAnchors=anchors;
 root.userData.riseScale={sx,sz,ox,oz};
 root.userData.riseStops=stops;
 root.userData.roomZones=zones;
 root.userData.riseIndex=level.i;
 return {interior:root,colliders:world,roomColliders:local};
}

// Surface-space coordinates are local to the current room. Keep the origin
// and the vertical offset on the destination layer, never on the map parcel.
export function riseLanding(p,index,layer){
 const {b,frame}=p,u=layer.interior.userData;
 const {sx,sz,ox,oz}=u.riseScale??{sx:p.sx,sz:p.sz,ox:0,oz:p.offset};
 const lift=u.lift??(!b.compact&&!p.plan?{x:-7.60,z:8.89}:null);
 if(!lift)return null;
 const start=u.riseScale?0:.207;
 const safe=(x,z)=>{
   if(Math.abs(x*sx)>b.width*sx*.5-.38||Math.abs(z*sz)>b.depth*sz*.5-.38)return false;
   for(const a of layer.roomColliders){
     const dx=Math.max(a.minX-b.x-x,x+b.x-a.maxX,0)*sx,dz=Math.max(a.minZ-b.z-z,z+b.z-a.maxZ,0)*sz;
     if(dx*dx+dz*dz<.344*.344)return false;
   }
   return true;
 };
 for(const dx of [start,0,.097,.34,-.1,.48,-.19,.62])for(const dz of [0,.109,-.109,.24,-.24,.39,-.39]){
   const x=lift.x+dx/sx,z=lift.z+dz/sz;
   if(!safe(x,z))continue;
   return {...streetPoint(frame,ox+x*sx,oz+z*sz),yaw:u.riseScale?frame.yaw-Math.PI+Math.atan2(-x*sx,(b.depth*.5-z)*sz-.47):frame.yaw-Math.PI*.5,pitch:-.058,
    localX:x,localZ:z,index,feet:b.riseGrid[index].feet};
 }
 return null;
}
// A moving cabin in the same scene. The two doors and the counter are drawn
// last so the streaming shell cannot cross the view as the car passes a deck.
export function liftCar(){
 const shell=new T.Group(),leaves=[];
 shell.name='rise-car';
 const basic=(color,order,map)=>{
    const material=new T.MeshBasicMaterial({color,map:map??null,transparent:true,depthWrite:false,depthTest:false,toneMapped:false});
    const m=new T.Mesh(quad,material);m.userData.ownedSurface=true;m.renderOrder=21000+order;
    return m;
 };
 const plate=(parent,x,y,z,w,h,c,n)=>{
    const m=basic(c,n);m.scale.set(w,h,1);m.position.set(x,y,z);parent.add(m);return m;
 };
 for(const s of [-1,1]){
   const leaf=new T.Group();leaves.push(leaf);shell.add(leaf);
   plate(leaf,s*2.49,1.4,-1.17,5.01,4.9,0x3a4448,1);
   plate(leaf,s*.39,1.36,-1.16,.73,2.72,0x627075,2);
   plate(leaf,s*.022,1.36,-1.15,.009,2.72,0xd1ab78,4);
   plate(leaf,s*.385,1.41,-1.14,.61,1.66,0x576467,3);
   for(let i=-2;i<=2;i++)plate(leaf,s*.385+i*.113,1.41,-1.13,.006,1.66,0x647479,5);
   plate(leaf,s*.39,1.016,-1.125,.73,.058,0x293538,6);
   plate(leaf,s*.39,1.031,-1.12,.73,.011,0xe7c696,7);
   plate(leaf,s*.879,1.36,-1.10,.264,3.7,0x4f392e,2);
   for(let i=-2;i<=2;i++)plate(leaf,s*.879+i*.049,1.36,-1.09,.018,3.7,0x675044,3);
   plate(leaf,s*.749,1.36,-1.07,.012,3.7,0xfedfac,8);
 }
 const surface=document.createElement('canvas');surface.width=640;surface.height=184;
 const g=surface.getContext('2d'),map=new T.CanvasTexture(surface);map.colorSpace=T.SRGBColorSpace;
 const display=basic(0xffffff,10,map);display.scale.set(.865,.248,1);display.position.set(0,1.84,-1.03);shell.add(display);
 let prev='';
 return {shell,update(t,r,open,from,to,now,changing){
   shell.position.set(t.x,r,t.z);shell.rotation.y=t.yaw;
   const shift=open*3.14;
   leaves[0].position.x=-shift;leaves[1].position.x=shift;
   display.visible=open<.19;
   const key=now+':'+to+':'+changing;
   if(prev===key)return;
   prev=key;
   g.fillStyle='#1e2829';g.fillRect(0,0,640,184);
   g.fillStyle='#d0aa79';g.fillRect(0,0,640,6);g.fillRect(0,178,640,6);
   g.font='bold 95px Georgia';g.fillStyle='#f2d9ac';g.fillText((now+1)+' F',42,126,218);
   g.font='bold 47px system-ui';g.fillStyle='#ebefdb';g.fillText(changing?'→  换乘':(now===to?'到达':to>from?'↑ 上行':'↓ 下行')+'   '+(to+1)+'F',301,98,305);
   g.fillStyle='#aabcb7';g.font='27px system-ui';g.fillText('東 京   /   模 拟 楼 层',302,144,309);map.needsUpdate=true;
 }};
}
