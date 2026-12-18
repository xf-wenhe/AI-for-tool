// The two guideways use the coordinates of the bundled OSM Yamanote tracks.
// Heights, rolling stock, boarding and speed are game scenery, not timetable data.
import * as THREE from 'three';
import { FEATURES } from 'city/tokyo-features';
import { bake } from 'city/world';

export const STOPS=[
 {name:'新宿站',x:-348.9,z:349.2,yaw:1.09,pitch:.13},
 {name:'大久保南口',x:-364,z:-687.4,yaw:-1.54,pitch:.08}
];

// A ground concourse runs beneath the elevated scenic service. Nothing here
// is intended to model the operating layout or platform assignments of JR.
export function stationArea(x,z){return x> -409&&x< -303&&z>251&&z<401;}
export function paintStation(c,b){
 if(b.maxX< -410||b.minX> -305||b.maxZ<251||b.minZ>401)return;
 c.save();c.beginPath();c.rect(-404,262,91,132);c.clip();
 c.fillStyle='#938d85';c.fillRect(-405,261,95,135);
 c.save();c.translate(-360,350);c.rotate(-.067);
 c.fillStyle='#acaaa2';for(let x=-54;x<56;x+=2.2)for(let z=-104;z<=65;z+=2.2)c.fillRect(x,z,2.12,2.12);
 for(const q of [-40,-28,-14,12,24,38]){
  c.fillStyle='#777879';c.fillRect(q-2.91,-168,5.82,263);
  for(const j of [-1,1]){
   c.fillStyle='#d9d6c1';c.fillRect(q+j*2.84,-168,.13,263);
   c.fillStyle='#dbb954';c.fillRect(q+j*2.43,-168,.27,263);
   c.fillStyle='#5f5f5b';
   for(let z=-99;z<119;z+=2.8)c.fillRect(q+j*2.15,z,.15,.89);
  }
 }
 c.restore();c.restore();
}
const stationSigns=new Map();
function plate(g,key,header,foot,w,x,y,z,angle){
 if(!stationSigns.has(key))stationSigns.set(key,signboard([header,foot]));
 const before=g.children.length;
 stationSigns.get(key)(g,x,y,z,w,angle);
 const obj=g.children[before];obj.userData.dynamic=false;
}
function buildStation(root,owns,clear,extras,level){
 const ang=.067;
 for(const [i,q]of [-40,-28,-14,12,24,38].entries()){
  for(let n=-7;n<4;n++){
   const x=-360+q+n*12*Math.tan(ang),z=350+n*12;
   if(!owns(x,z))continue;
   const g=frame(root,x,z,ang);
   box(g,0x838789,0,4.73,0,6.11,.217,12.038);
   for(const j of [-1,1]){
    box(g,0xa3a5a4,j*2.872,4.793,0,.291,.449,12.033);
    box(g,i%2?0x5e8986:0x5c7467,j*3.024,4.725,0,.021,.158,12.017);
    box(g,0x585b5e,j*1.539,4.425,0,.161,.465,12.02);
    box(g,0xc4c3b9,j*1.537,4.214,0,.342,.075,12.02);
    if(level)for(const edge of [-1,1])box(g,0xfff4dd,j*.972,4.399,edge*2.764,.162,.042,4.73,glow);
   }
   if(clear(x,z,.75)&&!nearBoarding(x,z,.8)){
    box(g,0x969896,0,2.18,0,.41,4.35,.542);
    box(g,0x596669,0,.527,0,.452,1.051,.568);
    box(g,0xb1bf83,0,1.6,0,.431,.184,.557);
    box(g,0x596365,0,4.205,0,5.61,.194,.261);
    extras.push({minX:x-.26,maxX:x+.26,minZ:z-.34,maxZ:z+.34});
    if(level){
     for(const side of [-1,1])beam(g,0x767d7d,[0,3.21,0],[side*2.12,4.197,0],.147);
     if(n%3===0){
      box(g,0x29383c,0,3.003,-1.21,3.46,.615,.151);
      for(const j of [-1,1])box(g,0x67686d,j*1.096,3.945,-1.26,.054,1.277,.056);
      plate(g,'hub','新 宿 駅','SHINJUKU',3.36,0,3.012,-1.115,0);
      plate(g,'hub','新 宿   新宿駅','SHINJUKU',3.36,0,3.012,-1.3,Math.PI);
     }
    }
   }
  }
 }
 for(const [i,s]of STOPS.entries()){
  const x=s.x+(i?2.73:-2.91),z=s.z-2.41;
  if(!owns(x,z)||!clear(x,z,.43))continue;
  const g=frame(root,x,z,i?-.92:.96);
  for(const d of [-1,1])box(g,0x31484b,d*1.341,1.649,0,.096,3.288,.096);
  box(g,0xe3e3d4,0,2.87,0,3.217,.603,.201);
  box(g,0x668459,0,2.506,0,3.222,.121,.219);
  plate(g,'gate'+i,i?'大久保 南口':'新 宿 駅',i?'OKUBO':'SHINJUKU',3.073,0,2.862,.112,0);
  for(const d of [-1,1]){
   const px=x+d*1.341*Math.cos(g.rotation.y),pz=z-d*1.341*Math.sin(g.rotation.y);
   extras.push({minX:px-.067,maxX:px+.067,minZ:pz-.067,maxZ:pz+.067});
  }
 }
}

const RAIL=6.56,FLOOR=RAIL+1.16,SPACING=16.85;
const steel=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.16});
const glow=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const carriage=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.08,emissive:0x141617});
const pieces=new Map(),rigid=(parent,raw,paint,x,y,z,a,b,c)=>{
  const item=new THREE.Mesh(raw,paint);item.position.set(x,y,z);item.scale.set(a,b,c);
  item.castShadow=paint===steel;parent.add(item);return item;
};
function part(color,kind){
  const key=kind+':'+color;
  if(pieces.has(key))return pieces.get(key);
  const g=kind==='rod'?new THREE.CylinderGeometry(1,1,1,8):kind==='loop'?new THREE.TorusGeometry(.075,.012,6,14):new THREE.BoxGeometry();
  const rgb=new THREE.Color(color),count=g.attributes.position.count,buffer=new Float32Array(count*3);
  for(let i=0;i<count;i++)rgb.toArray(buffer,i*3);
  g.setAttribute('color',new THREE.BufferAttribute(buffer,3));pieces.set(key,g);return g;
}
const box=(p,c,x,y,z,sx,sy,sz,m=steel)=>rigid(p,part(c,'block'),m,x,y,z,sx,sy,sz);
const beam=(p,c,a,b,r,mat=steel,kind='block')=>{
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),mid=start.clone().lerp(end,.5);
  const m=rigid(p,part(c,kind),mat,mid.x,mid.y,mid.z,r,start.distanceTo(end),r);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),end.sub(start).normalize());return m;
};
function frame(root,x,z,yaw=0){
 const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=yaw;root.add(g);return g;
}
const routes=FEATURES.lanes.map(raw=>{
 const points=[raw[0]];
 for(let j=1;j<raw.length;j++){
  const a=raw[j-1],b=raw[j],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/19);
  for(let k=1;k<=n;k++)points.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);
 }
 const seq=[0];
 for(let i=1;i<points.length;i++)seq[i]=seq[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
 function sample(s){
  let i=1;
  while(i<seq.length-1&&seq[i]<s)i++;
  const a=points[i-1],b=points[i],f=(s-seq[i-1])/(seq[i]-seq[i-1]);
  return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
 }
 function pose(s,half=5.5){
  const a=sample(s-half),b=sample(s+half);
  return {x:(a[0]+b[0])*.5,z:(a[1]+b[1])*.5,yaw:Math.atan2(b[0]-a[0],b[1]-a[1])};
 }
 return {seq,points,sample,pose,length:seq.at(-1)};
});
export function railNearby(x,z,extra=0){
 if(x< -430-extra||x> -342+extra||z< -721-extra||z>410+extra)return false;
 return routes.some(({points})=>{
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(z<a[1]||z>b[1])continue;
   return Math.abs(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1])-x)<2.28+extra;
  }
  return false;
 });
}
export function nearBoarding(x,z,r=0){return STOPS.some(s=>Math.hypot(x-s.x,z-s.z)<2.25+r);}

export function drawRails(c,k,pos,range){
 if(pos.x+range/2< -427||pos.x-range/2> -339)return;
 c.save();c.lineJoin='round';
 for(const points of FEATURES.lanes){
  c.beginPath();points.forEach(([x,z],i)=>i?c.lineTo(x*k,z*k):c.moveTo(x*k,z*k));
  c.lineWidth=2.3*k;c.strokeStyle='#8a9895';c.stroke();c.setLineDash([3.5*k,2.8*k]);
  c.lineWidth=1.12*k;c.strokeStyle='#f1efe4';c.stroke();c.setLineDash([]);
 }
 for(const s of STOPS){
  c.beginPath();c.fillStyle='#345239';c.arc(s.x*k,s.z*k,3.5*k,0,Math.PI*2);c.fill();
  c.font='bold '+4.6*k+'px Georgia';c.textAlign='center';c.fillStyle='#fff';c.fillText('Y',s.x*k,(s.z+1.47)*k);
 }
 c.restore();
}

export function buildRails(root,bb,level,clear,extras){
 if(bb.minX> -294||bb.maxX< -434||bb.minZ>414)return;
 const owns=(x,z)=>x>=bb.minX&&x<bb.maxX&&z>=bb.minZ&&z<bb.maxZ;
 if(bb.maxZ>250||bb.minZ< -680)buildStation(root,owns,clear,extras,level);
 for(const [lane,route] of routes.entries()){
  const side=lane===0?-1:1;
  for(let i=1;i<route.points.length;i++){
   const a=route.points[i-1],b=route.points[i],xm=(a[0]+b[0])*.5,zm=(a[1]+b[1])*.5;
   if(!owns(xm,zm))continue;
   const yaw=Math.atan2(b[0]-a[0],b[1]-a[1]),g=frame(root,xm,zm,yaw);
   const n=Math.hypot(b[0]-a[0],b[1]-a[1]),bridge=zm> -46&&zm<27;
   box(g,0x646260,0,RAIL-.47,0,3.26,.51,n+.029);
   for(const k of [-1,1]){
    box(g,bridge?0x4e7d71:0x838686,k*1.125,RAIL-1.03,0,.26,.78,n+.025);
    box(g,bridge?0x578e82:0x747b7d,k*1.125,RAIL-1.43,0,.57,.1,n+.024);
    if(level){
     box(g,0x675c50,k*.534,RAIL-.083,0,.112,.156,n+.012);
     box(g,0xbbb4ac,k*.534,RAIL+.005,0,.102,.026,n+.012);
    }
   }
   box(g,0x828a8e,side*1.62,RAIL+.06,0,.13,.82,n+.015);
   box(g,0xc0c3ba,side*1.62,RAIL+.5,0,.15,.074,n+.037);
   box(g,0x282c2f,.04,RAIL+5.48,0,.038,.038,n+.01);
   box(g,0x40474b,.04,RAIL+6.15,0,.033,.033,n+.01);
   if(level)for(let s=.29;s<n;s+=.82)box(g,0x443f39,0,RAIL-.179,s-n/2,2.03,.082,.237);
   if(bridge){
     const m=Math.max(1,Math.round(n/4.2)),d=n/m,t=1.79*side;
     box(g,0x497965,t,RAIL+2.64,0,.23,.29,n+.061);
     for(let j=0;j<m;j++){
      const u=j*d-n/2;
      beam(g,0x50846d,[t,RAIL+.13,u],[t,RAIL+2.65,u+d*.5],.21);
      beam(g,0x50846d,[t,RAIL+2.65,u+d*.5],[t,RAIL+.13,u+d],.21);
     }
   }
  }
  for(let d=7;d<route.length;d+=14){
   const {x,z,yaw}=route.pose(d);
   if(!owns(x,z))continue;
   const g=frame(root,x,z,yaw);
   // Continuous load-bearing beams, interrupted only where roads pass below.
   if((z< -35||z>15)&&!nearBoarding(x,z,.8)&&clear(x,z,.64)){
    box(g,0x9a9891,0,2.43,0,1.03,4.86,1.08);
    box(g,0x74746d,0,.38,0,1.28,.76,1.3);
    box(g,0x92908d,0,4.92,0,3.01,.53,1.12);
    extras.push({minX:x-.76,maxX:x+.76,minZ:z-.76,maxZ:z+.76});
    if(level)for(let j=0;j<4;j++)box(g,0x7f7c74,0,j+1.06,0,1.045,.038,1.095);
   }
   if((d-7)%28===0){
    box(g,0x555e5b,side*1.86,RAIL+3.07,0,.135,6.9,.155);
    box(g,0x62716c,side*.72,RAIL+6.31,0,2.45,.114,.143);
    beam(g,0x636961,[side*1.86,RAIL+4.72,0],[side*.51,RAIL+6.31,0],.081);
    box(g,0x756d60,0,RAIL+5.865,0,.065,.77,.065);
   }
  }
  for(const sign of [-1,1]){
   const count=sign===-1?5:7;
   for(let i=0;i<count;i++){
    const p=route.pose(sign<0?i*9+4.5:route.length-i*9-4.5,4.5);
    if(!owns(p.x,p.z))continue;
    const g=frame(root,p.x,p.z,p.yaw);
    // Sheet metal canopies mask the line beyond the edge of the local map.
    box(g,0x676e77,0,RAIL+6.83,0,4.4,.53,9.17);
    box(g,0x9b9993,side*2.08,RAIL+4.95,0,.065,3.5,9.03);
    box(g,0x676e70,side*2.06,RAIL+3.28,-4.5,.215,6.58,.25);
    if(level)for(let j=0;j<6;j++)box(g,0xa9aca2,side*2,RAIL+3.5+j*.56,0,.17,.055,9.02);
   }
  }
 }
}

function signboard(text,color='#eff6ec',secondary='#eff6ec',reverse=false){
 const cv=document.createElement('canvas');cv.width=1024;cv.height=160;
 const c=cv.getContext('2d');c.fillStyle='#12292b';c.fillRect(0,0,1024,160);
 c.fillStyle='#6fba65';c.fillRect(0,145,1024,15);c.font='700 75px "Yu Gothic","Microsoft YaHei",sans-serif';
 c.fillStyle=color;c.fillText(text[0],27,107,596);
 c.fillStyle=secondary;c.textAlign='right';c.font='500 46px "Yu Gothic","Microsoft YaHei",sans-serif';
 c.fillText(text[1],994,98,346);
 const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
 const m=new THREE.MeshBasicMaterial({map:t,toneMapped:false});
 return (g,x,y,z,w,yaw)=>{
  const p=new THREE.Mesh(new THREE.PlaneGeometry(w,w/6.4),m);p.rotation.y=yaw;p.position.set(x,y,z);
  p.userData.dynamic=true;p.userData.ownedGeometry=true;g.add(p);
 };
}

function body(tip=0){
 const g=new THREE.Group(),stripe=0x83b850;
 const slab=(...args)=>box(g,...args);
 slab(0x333c3e,0,.61,0,2.41,.68,15.42);
 slab(0xbfc3bf,0,2.48,0,2.804,2.88,16.49);
 slab(0x9b9f9b,0,3.95,0,2.72,.16,16.23);
 slab(0x242f30,0,1.067,0,2.842,.14,16.23);
 for(const s of [-1,1]){
  slab(0x474d4c,0,.269,5.7*s,2.07,.543,2.13);
  slab(0xc9cabc,0,4.18,4.2*s,1.71,.34,3.61);
  for(let i=-3;i<=3;i++)slab(0x485151,s*.88,4.205,4.2*s+.46*i,.028,.21,.29);
  slab(0x2f393e,1.417*s,2.694,0,.06,1.47,16.4);
  slab(stripe,s*1.424,1.79,0,.05,.289,16.44);
  slab(stripe,s*1.423,3.574,0,.036,.161,16.43);
  for(const k of [-6,-2,2,6]){
   slab(0x697577,1.43*s,2.34,k,.06,2.51,1.385);
   for(const j of [-1,1]){
    slab(0xc3c6bd,1.47*s,2.34,k+j*.325,.037,2.43,.605);
    slab(0x86babc,1.491*s,2.725,k+j*.325,.031,1.125,.451);
    slab(0x85ae57,1.494*s,1.8,k+j*.325,.026,.283,.608);
   }
  }
  for(const k of [-7.46,-4,0,4,7.46]){
   const w=Math.abs(k)>7?1.23:2.335;
   slab(0x8aa0a3,1.453*s,2.652,k,.022,1.116,w);
   slab(0xe7ecdb,1.469*s,3.121,k,.014,.11,w-.133,glow);
   slab(0x313f43,1.47*s,2.633,k,.035,1.139,.047);
   slab(0x526564,1.47*s,2.20,k,.035,.235,w);
   for(let n=0;n<(w>2?3:1);n++){
    const offset=(((n*347+k*17+24*s)%9)+9)%9;
    if(offset>6)continue;
    const p=k-w*.33+offset*.074+n*.52;
    slab(0x394648,1.474*s,2.393,p,.023,.34,.32);
    slab(0x394648,1.478*s,2.643,p,.026,.22,.194);
   }
  }
 }
 if(tip){
  slab(0x2e4143,0,2.52,8.263*tip,2.801,2.439,.145);
  slab(0x84ae4d,0,1.718,8.362*tip,2.81,.36,.073);
  slab(0x849598,0,2.571,8.35*tip,2.57,1.124,.089);
  slab(0x243437,-.42,2.571,8.397*tip,.078,1.131,.084);
  slab(0x293c3c,0,3.435,8.35*tip,1.63,.307,.123);
  for(let j=-4;j<=4;j++)slab(0xf6c373,.122*j,3.437,8.42*tip,.074,.12,.029,glow);
  for(const j of [-1,1]){
   slab(tip>0?0xffefce:0xff6f53,j*1.09,1.858,8.41*tip,.345,.103,.043,glow);
   slab(0x2d383a,j*1.06,1.328,8.317*tip,.461,.231,.056);
  }
 }
 bake(g);for(const m of g.children)m.castShadow=false;
 return g;
}


function dressCabin(g){
 const announcements=[];
 const labels=[
  ['原画展  夜行','ART  /  22:00','#233d58','#dfba82'],
  ['今日のおすすめ','COFFEE  /  09:00','#953e32','#fff3d8'],
  ['花のあしあと','SHINJUKU  GARDEN','#c5d5c1','#1f4a3f'],
  ['まちを歩く','TOKYO  /  CITY WALK','#ebdfc0','#1e393b']
 ];
 for(const [i,[title,tag,bg,fg]] of labels.entries()){
  const cv=document.createElement('canvas');cv.width=640;cv.height=352;const c=cv.getContext('2d');
  c.fillStyle=bg;c.fillRect(0,0,640,352);
  c.fillStyle=fg;c.font='700 54px "Yu Mincho","Microsoft YaHei",serif';c.fillText(title,35,114,395);
  c.font='600 22px Consolas,monospace';c.fillText(tag,36,169);
  c.fillRect(35,212,156,3);c.fillRect(35,237,222,2);
  if(i===0||i===3){
   c.beginPath();c.arc(507,119,63,0,Math.PI*2);c.fill();c.fillStyle=i===0?'#102437':'#82815b';
   for(let j=0;j<14;j++){
    const h=75+j*4+Math.sin(j*2.11)*53;
    c.fillRect(308+j*24,356-h,22,h);
   }
  }else{
   for(let j=0;j<36;j++){
    c.fillStyle=j%2?'#aa835d':'#efbe86';
    c.beginPath();c.ellipse(501+68*Math.cos(j*2.39)*j/25,176+109*Math.sin(j*2.39)*j/25,22,41,j,0,Math.PI*2);c.fill();
   }
  }
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  announcements.push(new THREE.MeshBasicMaterial({map:tex,toneMapped:false,side:THREE.FrontSide}));
 }
 const board=signboard(['車内は禁煙です','CITY LINE'],'#e7f0d7','#daf0d4');
 const pane=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,
  vertexShader:`varying vec2 xy;void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 xy;
  void main(){
    float d=abs(xy.y-.83+.15*xy.x);
    float shine=1.-smoothstep(.009,.05,d);
    float edge=smoothstep(.37,.5,max(abs(xy.x-.5),abs(xy.y-.5)));
    gl_FragColor=vec4(mix(vec3(.53,.77,.8),vec3(.98,.98,.86),shine),.049+edge*.055+shine*.093);
  }`
 });
 for(const s of [-1,1]){
  const yaw=-Math.PI*s/2;
  for(const [i,z]of [-6.12,-2.04,2.04,6.12].entries()){
   const poster=new THREE.Mesh(new THREE.PlaneGeometry(.599,.334),announcements[(i+(s<0?2:0))%4]);
   poster.position.set(1.274*s,.67,z);poster.rotation.y=yaw;g.add(poster);
   board(g,1.231*s,2.212,z,1.179,yaw);
   for(const k of [-1,1]){
    const small=new THREE.Mesh(new THREE.PlaneGeometry(.491,.763),pane);
    small.position.set(1.332*s,1.393,z+.34*k);small.rotation.y=yaw;g.add(small);
   }
  }
  for(const z of [-4.08,0,4.08]){
   const window=new THREE.Mesh(new THREE.PlaneGeometry(2.559,.923),pane);
   window.position.set(1.36*s,1.48,z);window.rotation.y=yaw;g.add(window);
  }
 }
 for(const z of [-4.00,4.00]){
  for(const s of [-1,1]){
   const art=new THREE.Mesh(new THREE.PlaneGeometry(.672,.374),announcements[(z===4?2:0)+(s<0?1:0)]);
   art.position.set(0,2.06,z+s*.005);art.rotation.y=s===1?0:Math.PI;g.add(art);
  }
 }
}

function cabin(){
 const g=new THREE.Group();
 const block=(...args)=>box(g,...args,carriage),lamp=(...args)=>box(g,...args,glow);
 block(0x515754,0,-.133,0,2.87,.266,16.68);
 block(0xeeeeec,0,2.447,0,2.91,.111,16.701);
 block(0xaeb4af,0,2.35,0,.616,.105,16.58);
 for(let n=-28;n<29;n++)block(0x626b6c,0,2.294,n*.276,.456,.012,.061);
 for(const s of [-1,1]){
  const x=1.39*s;
  lamp(0xf8f6ea,s*.606,2.359,0,.232,.075,16.49);
  block(0xdfe3df,x,.464,0,.09,.928,16.68);
  block(0xe1e3da,x,2.218,0,.104,.47,16.68);
  block(0x9cabb0,1.304*s,.966,0,.163,.116,16.519);
  block(0x344e50,x,1.962,0,.13,.076,16.61);
  block(0xe8cc72,s*1.158,.007,0,.109,.014,16.51);
  block(0xa7b3b4,.649*s,.004,0,.032,.008,16.51);
  block(0xc6cbcb,1.17*s,2.212,0,.548,.05,16.55);
  beam(g,0x929d9e,[s*.808,2.154,-8.17],[s*.808,2.154,8.17],.024,carriage,'rod');
  for(const z of [-6.12,-2.04,2.04,6.12]){
   for(const j of [-1,1]){
    const d=z+j*.342;
    block(0xb1b9b8,1.313*s,.5,d,.06,1.0,.652);
    block(0x9faead,1.313*s,1.986,d,.06,.385,.652);
    for(const k of [-1,1])block(0xaeb9bb,1.313*s,1.399,d+.288*k,.065,.811,.09);
    block(0xe8c867,1.272*s,1.401,d-j*.268,.02,.812,.035);
    block(0x4f6369,1.278*s,.785,d,.023,.068,.42);
   }
   // Door glass is an actual aperture, like the main windows.
   block(0x4f6060,x,1.403,z,.141,.868,.044);
   for(const j of [-1,1]){
    block(0xc2c9c8,x,1.22,z+j*.724,.115,2.35,.09);
    block(0x53696a,1.31*s,1.473,z+j*.77,.042,.928,.033);
   }
   block(0x293f41,1.306*s,2.222,z,.09,.274,1.26);
   lamp(0x8cb755,1.255*s,2.222,z,.018,.109,1.10);
  }
  for(const z of [-4.08,0,4.08]){
   block(0x165052,1.136*s,.394,z,.491,.205,2.36);
   block(0x315e68,1.257*s,.7,z,.148,.51,2.36);
   block(0x616d6d,1.186*s,.244,z,.278,.19,2.33);
   for(let j=-2;j<=2;j++){
    block(j===2?0x8ea190:0x397a77,1.086*s,.505,z+j*.461,.395,.055,.43);
    block(0x39958d,1.175*s,.73,z+j*.461,.032,.278,.422);
    const p=z+j*.501;
    beam(g,0xd6d6ca,[s*.807,2.149,p],[s*.807,1.977,p],.012,carriage);
    rigid(g,part(0xf9f8ea,'loop'),carriage,s*.807,1.9,p,1,1,1).rotation.y=Math.PI/2;
   }
   for(const j of [-1,1]){
    const p=z+j*1.188;
    block(0xd3dbd6,1.108*s,.624,p,.421,.69,.045);
    beam(g,0x9dabab,[.873*s,.455,p],[.873*s,2.18,p],.026,carriage,'rod');
    block(0xe7c85c,.873*s,1.221,p,.063,.48,.061);
   }
  }
  block(0xced5cd,0,1.183,s*8.239,2.85,2.38,.133);
  block(0x607074,0,1.012,s*8.123,1.21,2.08,.095);
  block(0xadb5b3,0,1.012,s*8.055,1.091,2.013,.079);
  block(0x495b60,0,1.37,s*8,.874,.834,.054);
  block(0x617075,0,.54,s*7.985,.803,.073,.065);
  block(0x367466,s*.93,1.537,s*8.138,.417,.57,.105);
 }
 bake(g);dressCabin(g);
 return g;
}

const $=id=>document.getElementById(id);
const clip=(v,min,max)=>Math.max(min,Math.min(max,v));
const READY=1.4, RAMP=7.32, CRUISE=15.8;
const landing=lane=>STOPS[1-lane];
export class RailJourney{
 constructor(api){
  Object.assign(this,api);
  this.travel=null;this.city.ride=null;this.shell=null;this.ambient=[];this.tip=0;
  for(const el of document.querySelectorAll('[data-rail]'))el.onclick=()=>this.board(+el.dataset.rail);
  $('rail-window').onclick=()=>this.side();
  $('rail-return').onclick=()=>this.travel?.arrived?this.board(1-this.travel.lane):null;
  $('rail-off').onclick=()=>this.alight();
 }
 fleet(){
  if(this.ambient.length)return;
  const models=[body(-1),body(0),body(1)];
  for(const [i,r]of routes.entries()){
   const cars=[0,1,1,1,2].map(n=>{
    const m=models[n].clone();m.visible=false;this.scene.add(m);return m;
   });
   this.ambient.push({cars,d:i===0?r.length*.75:r.length*.23});
  }
 }
 boarding(){
  if(this.city.active||this.city.deck||this.travel)return null;
  const i=STOPS.findIndex(p=>Math.hypot(this.state.x-p.x,this.state.z-p.z)<2.68);
  return i<0?null:i;
 }
 board(lane){
  this.beforeBoard?.();
  this.end();this.guide.end();this.rooms.cancel();
  this.city.leaveUpper();this.fleet();
  if(!this.shell){this.shell=cabin();this.scene.add(this.shell);}
  if(!this.boards){
   this.boards=STOPS.map((_,i)=>{
    const group=new THREE.Group(),sign=signboard([i?'新宿  Shinjuku':'大久保  Okubo','CITY  /  '+(i?'S':'N')],'#f3f7ee','#bdea99');
    for(const s of [-1,1])sign(group,0,2.196,s*8.00,1.71,s===-1?0:Math.PI);
    this.shell.add(group);return group;
   });
  }
  this.boards.forEach((g,i)=>g.visible=i===lane);
  const from=STOPS[lane],to=landing(lane),dir=lane===0?-1:1,route=routes[lane];
  const locate=z=>{
   let lo=0,hi=route.length;
   for(let i=0;i<22;i++){const mid=(lo+hi)*.5;if(route.sample(mid)[1]<z)lo=mid;else hi=mid;}
   return (lo+hi)*.5;
  };
  const start=locate(lane===0?350:-672),finish=locate(lane===0?-672:350),distance=Math.abs(finish-start);
  this.travel=this.city.ride={lane,dir,from,to,start,finish,distance,s:start,time:0,speed:0,covered:0,
   duration:distance/CRUISE+RAMP,arrived:false,x:0,z:0,face:route.pose(start).yaw,exterior:true};
  this.state.yaw=this.travel.face+dir*(-1.105);this.state.pitch=-.038;
  this.ambient[1-lane].d=routes[1-lane].length*.5+dir*12.08*this.travel.duration*.5;
  this.shell.visible=true;this.move(0);this.city.update(this.state.x,this.state.z,0,this.state.yaw);
  this.state.walk=0;this.ambience.lastStep=0;
  this.resume();this.hud();this.ambience.chime('train');
 }
 end(){
  if(!this.travel)return;
  this.ambient[this.travel.lane].d=this.travel.s;
  this.travel=this.city.ride=null;this.shell.visible=false;
  $('rail-hud').hidden=true;this.guide.dismiss();
 }
 side(){
  const r=this.travel;if(!r||!this.state.running)return;
  r.exterior=!r.exterior;
  this.state.yaw=r.face+r.dir*(r.exterior?-1.16:1.22);
  this.state.pitch=-.012;
 }
 alight(){
  const r=this.travel;if(!r||!this.state.running)return;
  const station=r.arrived?r.to:r.from;
  this.end();this.teleport(station);this.resume();this.ambience.chime('lift');
  this.guide.message(station.name+' · 街面','向前走，或在此处再次搭乘观景列车。',3.6);
 }
 move(dt){
  const r=this.travel;if(!r)return;
  r.time+=dt;const t=clip(r.time-READY,0,r.duration),left=r.duration-t;
  if(t<RAMP){r.speed=CRUISE*t/RAMP;r.covered=t*r.speed*.5;}
  else if(left<RAMP){r.speed=CRUISE*left/RAMP;r.covered=r.distance-left*r.speed*.5;}
  else{r.speed=CRUISE;r.covered=(t-RAMP*.5)*CRUISE;}
  r.s=r.start+r.covered*r.dir;
  const p=routes[r.lane].pose(r.s);
  this.state.yaw+=p.yaw-r.face;r.face=p.yaw;
  this.shell.position.set(p.x,FLOOR,p.z);
  this.shell.rotation.y=p.yaw;
  const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw);
  this.state.x=p.x+r.x*cos+r.z*sin;this.state.z=p.z-r.x*sin+r.z*cos;
  if(!r.arrived&&left<.00001){r.arrived=true;this.ambience.chime('train');this.hud();}
 }
 walk(dx,dz){
  const r=this.travel;if(!r)return;
  const cos=Math.cos(r.face),sin=Math.sin(r.face),x=r.x,z=r.z;
  r.x=clip(x+dx*cos-dz*sin,-.636,.636);r.z=clip(z+dx*sin+dz*cos,-7.49,7.49);
  this.state.walk+=Math.hypot(r.x-x,r.z-z);this.move(0);
  if(this.state.walk-this.ambience.lastStep>.78){this.ambience.step();this.ambience.lastStep=this.state.walk;}
 }
 get altitude(){
  return FLOOR-.11+(this.travel?.speed??0)*.00042*Math.sin((this.travel?.s??0)*1.42);
 }
 get cameraHint(){
  const r=this.travel;if(!r)return '';
  return '山手线车窗 · '+r.to.name+'方向';
 }
 hud(){
  const r=this.travel;if(!r)return;
  $('rail-hud').hidden=false;
  $('rail-meter').style.width=100*r.covered/r.distance+'%';
  $('rail-title').textContent=(r.arrived?'到达 · ':'开往 ')+r.to.name;
  $('rail-detail').textContent=r.arrived?'全程 '+(r.distance/1000).toFixed(2)+' km':
    '余 '+Math.ceil(r.distance-r.covered)+' m  ·  '+Math.round(r.speed*3.6)+' km/h';
  $('rail-return').hidden=!r.arrived;
  $('rail-off').textContent=r.arrived?'下车':'返回起点';
 }
 update(dt,life){
  const {x,z}=this.state;
  const enabled=!this.city.active&&!this.city.deck&&(this.travel||life&&Math.abs(x+382)<290&&z<680&&z> -990);
  if(enabled)this.fleet();
  for(const [lane,a]of this.ambient.entries()){
   const route=routes[lane],passenger=this.travel?.lane===lane;
   a.d+=dt*(lane===0?-1:1)*12.08;
   if(a.d>route.length+51)a.d=-51;
   if(a.d< -51)a.d=route.length+51;
   for(const [j,car]of a.cars.entries()){
    const s=(passenger?this.travel.s:a.d)+(j-2)*SPACING;
    if(!enabled||passenger&&j===2||s<7.95||s>route.length-7.95){car.visible=false;continue;}
    const p=route.pose(s);
    car.visible=Math.abs(p.x-x)<240&&Math.abs(p.z-z)<240;
    if(!car.visible)continue;
    car.position.set(p.x,RAIL,p.z);car.rotation.y=p.yaw;
   }
  }
 }
 get stats(){
  const r=this.travel;
  return {visibleCars:this.ambient.reduce((n,a)=>n+a.cars.filter(c=>c.visible).length,0),
   ...(r?{lane:r.lane,distance:r.distance,covered:r.covered,arrived:r.arrived,speed:r.speed,cabinX:r.x,cabinZ:r.z}:{})};
 }
}
