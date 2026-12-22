import * as THREE from 'three';
import {poolFittings,courtFittings,arcadeFittings} from 'city/venue-finish';

export const courtside={cx:9,cz:13,x:722,z:1013,entryZ:1035.2,playZ:1027.8,halfX:10.1,halfZ:18.04};
export const venues=[
 {id:'arcade',building:'osm-138522542',name:'微光游艺室',sub:'南口 · 夜线邮车',role:'street',prompt:'启动街机 · 夜线邮车'},
 {id:'pool',building:'osm-137626339',name:'折线台球室',sub:'靖国通 · 九球练习',role:'street',prompt:'使用球桌 · 九球练习'},
 {id:'tennis',name:'蔷薇社区球场',sub:'直行 7 米 · E 入场 · 空格发球',role:'court',prompt:'加入练习 · 网球抢七'},
];
export const venueByBuilding=new Map(venues.filter(v=>v.building).map(v=>[v.building,v]));
export const fitsVenue=(kind,frame)=>kind==='arcade'?(frame.roomWidth>=11.6&&frame.roomDepth>=15.7):kind==='pool'?(frame.roomWidth>=13.2&&frame.roomDepth>=18.9):true;
export const isCourt=(cx,cz)=>cx===courtside.cx&&cz===courtside.cz;
export const touchesCourt=b=>b.maxX>courtside.x-courtside.halfX-1&&b.minX<courtside.x+courtside.halfX+1&&
 b.maxZ>courtside.z-courtside.halfZ-1&&b.minZ<courtside.z+courtside.halfZ+1;

const colors={teal:0x3e776b,navy:0x263c47,steel:0x47615f,dark:0x243235,felt:0x326e64,edge:0xd6bf96,brown:0x77553b,white:0xe4e8d5};
const ONE=new THREE.BoxGeometry(),Q=new THREE.PlaneGeometry(),S=new THREE.SphereGeometry(1,10,8);
function makeLabel(title,sub,w=512,h=256){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d'),gradient=ctx.createLinearGradient(0,0,w,h);
 gradient.addColorStop(0,'#213e41');gradient.addColorStop(1,'#103031');
 ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
 ctx.strokeStyle='#bdac7588';ctx.lineWidth=2;ctx.strokeRect(9,9,w-18,h-18);
 ctx.fillStyle='#a9c7b1';ctx.font='18px monospace';ctx.fillText('TOKYO AFTER HOURS / SIMULATED',26,h*.21);
 ctx.font='600 42px "Microsoft YaHei", sans-serif';ctx.fillStyle='#ffecd0';ctx.fillText(title,26,h*.52,w-52);
 ctx.font='600 20px "Microsoft YaHei", sans-serif';ctx.fillStyle='#c1d4ba';ctx.fillText(sub,27,h*.78,w-54);
 const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
 return new THREE.MeshBasicMaterial({map,toneMapped:false,side:THREE.DoubleSide});
}
const labelCache=new Map();
const getLabel=(title,sub)=>{
 const key=title+'/'+sub;
 if(!labelCache.has(key))labelCache.set(key,makeLabel(title,sub));
 return labelCache.get(key);
};
const matCache=new Map();
const mat=(color,r=.71)=>{const k=color+':'+r;if(!matCache.has(k))matCache.set(k,new THREE.MeshStandardMaterial({color,roughness:r}));return matCache.get(k);};
let spillMaterial,poolSpillMaterial;
const spillFloorY=.033;
// Actual continuous opaque bed in poolFittings (walnut support beneath the cloth).
const poolBed={top:.814+.111/2,halfW:3.009/2,halfD:1.706/2};
const poolLamp={span:2,depth:.22,height:.126};
// A small offline approximation of the actual nearby emissive fixtures on
// the venue floor. One room mesh, no global point-light/shadow pass, no glow
// through walls or over a game HUD. The stored game layouts are untouched.
function localSpill(root,spots,poolSources){
 if(!spillMaterial){
  spillMaterial=new THREE.ShaderMaterial({
   transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
   uniforms:{blockPoolBed:{value:false}},
   vertexShader:`
     varying vec2 uvSpot;varying vec3 colorSpot;attribute vec3 hue;
     attribute vec4 bedRay;varying vec4 poolOcclusion;
     void main(){uvSpot=uv;colorSpot=hue;poolOcclusion=bedRay;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
   `,
   fragmentShader:`
     varying vec2 uvSpot;varying vec3 colorSpot;varying vec4 poolOcclusion;
     uniform bool blockPoolBed;
     void main(){
       vec2 p=uvSpot-.5;
       float falloff=pow(1.-smoothstep(.06,.495,length(p)),1.72);
       if(blockPoolBed){
         vec2 h=poolOcclusion.zw, slit=poolOcclusion.xy;
         vec2 bed=vec2(${poolBed.halfW},${poolBed.halfD});
         vec2 blocked=max(vec2(0.),min(slit+h,bed)-max(slit-h,-bed));
         float coverage=clamp((blocked.x*blocked.y)/(4.*h.x*h.y),0.,1.);
         gl_FragColor=vec4(colorSpot,.18*falloff*(1.-.62*coverage));
       }else{
         gl_FragColor=vec4(colorSpot,.18*falloff);
       }
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }
   `
  });
  // The arcade never evaluates the mask. Supply a finite constant attribute
  // for the shared program, without allocating another arcade vertex buffer.
  spillMaterial.defaultAttributeValues.bedRay=[0,0,1,1];
 }
 if(poolSources&&!poolSpillMaterial){
  // Clone the uniforms, not a second GLSL program. The renderer may reuse the
  // same compiled program when the two venues use the same renderer settings.
  poolSpillMaterial=spillMaterial.clone();
  poolSpillMaterial.uniforms.blockPoolBed.value=true;
 }
 const p=[],u=[],rgb=[],ix=[],color=new THREE.Color(),bedRays=poolSources?[]:null;
 for(const [n,[x,z,w,d,value,gain]] of spots.entries()){
  const source=poolSources?.[n];
  const lampBottom=source?source[1]-poolLamp.height*.5:0;
  const t=source?(lampBottom-poolBed.top)/(lampBottom-spillFloorY):0;
  color.set(value).multiplyScalar(gain);
  const i=p.length/3;
  for(const [a,b] of [[0,0],[0,1],[1,0],[1,1]]){
   const px=x+(a-.5)*w,pz=z+(b-.5)*d;
   p.push(px,spillFloorY,pz);u.push(a,b);
   rgb.push(color.r,color.g,color.b);
   if(source)bedRays.push((px-source[0])*t,(pz-source[2])*t,
     poolLamp.span*.5*(1-t),poolLamp.depth*.5*(1-t));
  }
  ix.push(i,i+1,i+2,i+2,i+1,i+3);
 }
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));
 geo.setAttribute('hue',new THREE.Float32BufferAttribute(rgb,3));
 geo.setIndex(ix);
 if(bedRays)geo.setAttribute('bedRay',new THREE.Float32BufferAttribute(bedRays,4));
 const mesh=new THREE.Mesh(geo,poolSources?poolSpillMaterial:spillMaterial);mesh.userData.ownedGeometry=true;mesh.userData.dynamic=true;
 mesh.name='venue-local-screen-and-ceiling-spill';root.add(mesh);
}
export function venueInterior({id,box,cyl,solid,root,zones,W,D,floor,split}){
 const socket=root.userData.venueConsoles=[];
 const band=id==='arcade'?colors.navy:colors.teal;
 const playZ=D-(id==='arcade'?6.42:5.43),signed=id==='arcade'?'微光游艺室':'折线台球室';
 const carpetStart=split+.15,carpetEnd=D-1.66;
 function label(x,y,z,w,h,title,sub,a=0){
  const v=new THREE.Mesh(Q,getLabel(title,sub));v.position.set(x,y,z);v.scale.set(w,h,1);v.rotation.y=a;
  root.add(v);
 }
 box(0,.016,(carpetStart+carpetEnd)/2,W*1.88,.024,carpetEnd-carpetStart,band);
 box(0,2.9,playZ-2.85,W*1.58,.096,.16,colors.edge,'lit');
 box(0,.09,playZ-5.8,W*1.88,.07,.095,colors.edge);
 label(-1.91,2.64,split+.154,3.43,1.22,signed,id==='arcade'?'夜线邮车 · 免投币 · 模拟内装':'九球练习 · 邻桌单挑 · 模拟内装');
 // Keep a view and a straight line to the real street door.
 zones.unshift({x:0,z:(D+split)*.5,w:W*1.94,d:D-split,label:signed});
 if(floor){
  box(0,.533,playZ-2.2,4,.18,.8,colors.brown);solid(0,playZ-2.2,4,.8);
  return;
 }
 if(id==='arcade'){
  const fixtureHues=[0x5c978a,0x648ba8,0x94ba9c,0xb17d54,0x88678b];
  localSpill(root,fixtureHues.map((hue,i)=>[(i-2)*2.11,playZ+.21,1.61,2.05,hue,i===2?1.4:1]));
  for(let i=-2;i<=2;i++){
   const x=i*2.11,z=playZ-1.18,c=[0x44596b,0x416c6a,0x95543e,0x46645a,0x5b536c][i+2];
   box(x,.873,z,1.27,1.75,.83,colors.dark);
   box(x,1.42,z+.442,1.34,1.18,.078,c);
   box(x,1.57,z+.49,1.07,.67,.063,0x102527);
   box(x,.988,z+.58,1.17,.14,.38,colors.dark,'matte',-.13);
   cyl(x-.301,1.091,z+.64,.052,.12,.052,colors.steel);
   cyl(x-.301,1.163,z+.647,.096,.075,.092,0xad6e48);
   for(let j=0;j<3;j++)cyl(x+.12+j*.14,1.07,z+.69,.057,.026,.057,j===1?0xebc57a:0x79a792);
   box(x,1.98,z+.481,1.20,.11,.1,colors.edge,'lit');
   box(x,.53,z+.49,.42,.046,.039,0x15282a);
   arcadeFittings({box,cyl,x,z});
   const title=i===0?'夜线邮车':i%2===0?'场间维护':'仅展柜';
   label(x,1.56,z+.53,.973,.56,title,i===0?'夜间派件挑战 · E 上机':'原创机柜陈列，非功能点');
   solid(x,z+.078,1.3,1.18);
   if(!i)socket.push({id,x,z:z+1.52,targetX:x,targetZ:z+.37,distance:1.59});
  }
  for(const sign of [-1,1]){
   const x=sign*(W-.83);
   for(let i=0;i<3;i++){
    const z=playZ+1.4+i*1.44;
    box(x,.482,z,.83,.136,1.27,colors.brown);
    box(x,.075,z,.68,.13,.82,colors.dark);
    solid(x,z,.83,1.27);
   }
  }
 }else{
  const lampAt=(i,row)=>[i*4.5,(!i&&!row)?2.89:2.371,playZ-.6-row*4.4];
  localSpill(root,[[-4.50,playZ-.42,3.40,2.85,0xd9ac68,1.04],
    [0,playZ-.41,3.70,3.25,0xe0c184,1.12],[4.50,playZ-.42,3.40,2.85,0xd9ac68,1.04]],
    [-1,0,1].map(i=>lampAt(i,0)));
  poolFittings({box,cyl,root,playZ});
  for(let i=-1;i<=1;i++)for(let row=0;row<2;row++){
   const [x,y,z]=lampAt(i,row);
   box(x,y,z,poolLamp.span,poolLamp.height,poolLamp.depth,colors.edge,'lit');
   if(i||row){
   box(x-.58,.972,z+.085,.92,.025,.026,0xbe996f,'matte',0,.15);
   for(let j=0;j<5;j++)cyl(x+.68+j*.106,.967,z+(j%2===0?.04:-.04),.071,.072,.071,[0xe0b962,0x826b66,0x385f8a,0xe1eccf,0xac6256][j]);
   }
   solid(x,z,3.13,1.81);
   if(!i&&!row)socket.push({id,x,z:z+1.86,targetX:x,targetZ:z+.45,distance:1.64});
  }
  for(const sign of [-1,1]){
   const x=sign*(W-.83),z=D-1.93;
   box(x,.534,z,1.24,.16,2.6,colors.brown);
   box(x+sign*.55,.798,z,.18,.45,2.6,colors.teal);
   solid(x,z,1.43,2.6);
  }
 }
}
// Low sideline board: the arrow points from the east apron to the walk-in gate.
let practiceFace;
function makePracticeFace(){
 const canvas=document.createElement('canvas');canvas.width=768;canvas.height=112;
 const c=canvas.getContext('2d');
 c.fillStyle='#14383a';c.fillRect(0,0,768,112);
 c.strokeStyle='#b9ae79';c.lineWidth=2;c.strokeRect(5,5,758,102);
 c.fillStyle='#efcd7a';c.beginPath();c.arc(66,56,39,0,Math.PI*2);c.fill();
 c.strokeStyle='#14383a';c.lineWidth=9;c.lineJoin=c.lineCap='round';
 c.beginPath();c.moveTo(85,56);c.lineTo(47,56);c.moveTo(64,39);c.lineTo(47,56);c.lineTo(64,73);c.stroke();
 c.textBaseline='middle';c.fillStyle='#fff4dc';c.font='700 84px sans-serif';
 c.fillText('抢七练习',130,59,340);
 c.fillStyle='#b9ae79';c.fillRect(505,21,2,70);
 c.fillStyle='#e0ead3';c.font='600 35px sans-serif';
 c.fillText('上前按互动',548,37,197);c.fillText('轻松热身',548,78,197);
 const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
 return new THREE.MeshBasicMaterial({map,toneMapped:false});
}
export function courtGeometry({root,extras,level}){
 const {x,z,halfX:X,halfZ:Z}=courtside;
 const build=new THREE.Group();build.name='fine neighbourhood court · fictional';root.add(build);
 function box(px,y,pz,w,h,d,color,r=.71){
  const q=new THREE.Mesh(ONE,mat(color,r));q.position.set(x+px,y,z+pz);q.scale.set(w,h,d);q.receiveShadow=true;
  build.add(q);return q;
 }
 function hard(px,pz,w,d){
  extras.push({minX:x+px-w/2,maxX:x+px+w/2,minZ:z+pz-d/2,maxZ:z+pz+d/2});
 }
  // Open-sided hall: paired steel arches, ventilated ridge and bands of daylight.
 const ridge=0x4c615d,skin=0xd6d9ce;
 for(const s of [-1,1]){
  for(let k=0;k<3;k++){
   const angle=-s*[.08,.21,.38][k],px=s*(1.96+3.23*k),py=[10.55,10.06,9.11][k];
   box(px,py,0,3.3/Math.cos(angle),.105,Z*2+.22,skin).rotation.z=angle;
   if(level)box(px,py-.105,0,.13,.15,Z*2+.24,ridge);
  }
  box(s*9.83,8.39,0,.26,.38,Z*2+.16,ridge);
  box(s*9.83,3.32,0,.16,.25,Z*2+.06,ridge);
  for(let i=0;i<=6;i++){
   const z=(i-3)*5.89;
   box(s*9.85,4.12,z,.235,8.36,.28,ridge);hard(s*9.85,z,.245,.285);
   if(level){
    box(s*9.85,.51,z,.40,1.03,.44,0x86938b);hard(s*9.85,z,.40,.44);
    box(s*8.72,7.25,z,.147,3.72,.17,ridge).rotation.z=s*.625;
    box(s*6.72,9.21,z,1.92,.105,.23,0xf4edd6,.32);
   }
   for(let k=0;k<3;k++){
    const a=-s*[.08,.21,.38][k];
    box(s*(1.84+3.22*k),[10.36,9.89,8.94][k],z,3.42/Math.cos(a),.221,.156,ridge).rotation.z=a;
   }
  }
 }
 box(0,10.88,0,1.46,.11,Z*2+.45,ridge);
 box(0,10.5,0,.74,.22,Z*2+.05,0xece8d1);

 const sand=0xc4b497,white=0xe5e3c9;
 box(0,.006,0,X*2+.1,.112,Z*2+.12,sand);
 courtFittings(build,x,z);
 for(const side of [-1,1]){
  box(side*5.14,.529,0,.083,1.06,.08,colors.steel);
  hard(side*5.14,0,.09,.09);
 }
 const thin=0x38524b,pipe=0x4b675d;
 box(0,.137,0,10.28,.015,.018,thin);
 box(0,.963,0,10.28,.037,.032,white);
 hard(0,0,10.15,.084);
 const bars=level?7:3;
 function fence(px,pz,w,d,axis){
  const vertical=axis==='z',extent=vertical?d:w;
  box(px,.124,pz,w,.18,d,0x8b8f6d);
  for(const y of [.245,1.046,2.16])box(px,y,pz,w,.046,d,pipe);
  for(let k=0;k<=Math.ceil(extent/3.19);k++){
   const t=-extent*.5+extent*k/Math.ceil(extent/3.19);
   box(px+(vertical?0:t),1.178,pz+(vertical?t:0),.08,2.45,.08,pipe);
  }
  if(level){
   const ticks=Math.ceil(extent*2.5);
   for(let i=0;i<ticks;i++){
    const t=(i+.5)/ticks*extent-extent*.5;
    box(px+(vertical?0:t),1.193,pz+(vertical?t:0),.011,1.947,.011,thin);
   }
  }
  for(let i=1;i<bars;i++)box(px,.28+i/(bars-1)*1.86,pz,vertical?.014:w,.009,vertical?d:.013,thin);
  hard(px,pz,w,d);
 }
 const firstWall=extras.length;
 for(const side of [-1,1])fence(side*X,0,.10,Z*2,'z');
 fence(0,-Z,X*2,.10,'x');
 for(const side of [-1,1])fence(side*(X+.95)*.5,Z,X-.95,.10,'x');
 const courtWalls=extras.slice(firstWall);
 // Gate wings are tied open, leaving the continuous walk-in opening.
 for(const side of [-1,1]){
  fence(side*.947,Z+.48,.058,.91,'z');
  box(side*8.16,.424,13.99,2.22,.13,.53,colors.brown);
  box(side*8.16,.71,14.24,2.22,.383,.091,colors.brown);
  hard(side*8.16,14.1,2.26,.58);
 }
 for(const sx of [-1,1])for(const sz of [-1,1]){
  box(sx*9.3,3.18,sz*11.4,.098,6.36,.098,pipe);
  box(sx*8.95,6.18,sz*11.4,.97,.12,.46,colors.steel);
  box(sx*9.3,.23,sz*11.4,.48,.47,.48,0x929577);hard(sx*9.3,sz*11.4,.48,.48);
 }
 box(-3.47,.87,Z+.61,2.93,1.68,.14,colors.steel);
 hard(-3.47,Z+.61,2.93,.14);
 if(level){
  const panel=new THREE.Mesh(Q,getLabel('蔷薇社区球场','单场硬地 · 程序化延伸 · 非现实场馆'));
  panel.position.set(x-3.47,1.18,z+Z+.69);panel.scale.set(2.55,1.13,1);
  build.add(panel);
  // Keep the lettering 4 mm ahead of the slab, inside its collision envelope.
  const badge=new THREE.Mesh(Q,practiceFace??=makePracticeFace());
  badge.position.set(x+3.21,.206,z+14.404);badge.scale.set(1.536,.224,1);build.add(badge);
  box(3.21,.20,14.36,1.57,.26,.08,colors.dark);
  hard(3.21,14.36,1.57,.09);
 }
 fitRainScreens(root,x,z,X,Z,courtWalls);
}

// On the fictional hall's existing fence line. Dry weather keeps the original open sides.
let clearScreen;
function fitRainScreens(root,x,z,X,Z,courtWalls){
 const screens=new THREE.Group();screens.name='court-rain-screens';screens.userData.dynamic=true;
 screens.userData.shelter=[x,z,X,Z];screens.userData.courtWalls=courtWalls;screens.position.set(x,0,z);screens.visible=false;
 const fabric=[],clear=[];
 const rail=0x365450,piping=0xc0ad83,body=0x3c6867,awning=0xc6c7b4;
 function part(batch,px,y,pz,w,h,d,color,slope=0){
  // Shear the two gables to the underside of the existing three-pitch roof.
  const m=new THREE.Matrix4().makeScale(w,h,d);m.elements[1]=slope*w;m.setPosition(px,y,pz);
  batch.push([m,color]);
 }
 for(const s of [-1,1]){
  for(const end of [false,true]){
   const L=end?X:Z,F=(end?Z:X)+.048,gate=end&&s===1;
   function band(batch,offset,w,bottom,top,d,color){
    const h=top-bottom,mid=bottom+h*.5;
    if(end)part(batch,offset,mid,s*F,w,h,d,color);
    else part(batch,s*F,mid,offset,d,h,w,color);
   }
   function skirt(mid,w){
    band(fabric,mid,w,0,2.49,.04,body);
    band(fabric,mid,w,.34,.405,.058,piping);
    band(fabric,mid,w,2.49,2.62,.065,rail);
   }
   if(gate){
    for(const side of [-1,1]){
     skirt(side*(L+.95)*.5,L-.95);
     band(fabric,side*1.005,.11,0,2.62,.097,piping);
    }
    band(fabric,0,1.9,2.49,2.62,.065,piping);
   }else skirt(0,L*2);
   band(clear,0,L*2,2.62,5.7,.018,0xffffff);
   band(fabric,0,L*2,5.7,end?8.42:8.48,.04,awning);
   band(fabric,0,L*2,5.65,5.76,.08,rail);
   band(fabric,0,L*2,7.91,8.025,.075,rail);
   const n=end?6:12;
   for(let j=1;j<n;j++){
    const pos=(j-n*.5)*(end?3.38:2.945);
    band(fabric,pos,j%2?.033:.062,2.62,7.91,.075,j%2?0x889886:rail);
   }
   if(end){
    for(const side of [-1,1]){
     for(let i=0;i<3;i++){
      const angle=-side*[.08,.21,.38][i],cx=side*(1.96+3.23*i),cy=[10.55,10.06,9.11][i];
      const h=cy-7.74;
      part(fabric,cx,cy-h*.5,s*F,3.23,h,.028,awning,Math.tan(angle));
     }
    }
    part(fabric,0,9.43,s*F,.69,2.18,.03,awning);
   }
  }
  for(const t of [-1,1])part(fabric,s*X,4.25,t*Z,.166,8.50,.166,rail);
  // Seal the beam's outer return without projecting inside the walkable perimeter.
  part(fabric,s*10.031,8.39,0,.249,.17,Z*2+.1,rail);
 }
 function install(batch,material){
  const mesh=new THREE.InstancedMesh(ONE,material,batch.length);
  batch.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,new THREE.Color(c))});
  screens.add(mesh);
 }
 install(fabric,mat(0xffffff));
 install(clear,clearScreen??=new THREE.MeshStandardMaterial({color:0x98bcca,roughness:.32,transparent:true,opacity:.38,depthWrite:false}));
 root.add(screens);
}


