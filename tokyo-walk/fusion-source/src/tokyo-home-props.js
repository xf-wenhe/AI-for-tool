import * as THREE from 'three';
import { CHANNELS } from 'city/tokyo-home-logic';

const unit=new THREE.BoxGeometry(1,1,1),plane=new THREE.PlaneGeometry(1,1);
const matte=new THREE.MeshStandardMaterial({roughness:.82});
const lit=new THREE.MeshBasicMaterial({toneMapped:false});
const work=new THREE.Object3D(),color=new THREE.Color();
const Steel=0xa9b0ac, Button=0x172e2a, Brass=0xd5b57e, Pale=0xf4ead7;
function boxes(parent,name,rows,surface=matte){
  const mesh=new THREE.InstancedMesh(unit,surface,rows.length);
  mesh.name=name;
  for(let i=0;i<rows.length;i++){
    const [x,y,z,w,h,d,tint]=rows[i];
    work.position.set(x,y,z);work.scale.set(w,h,d);work.rotation.set(0,0,0);work.updateMatrix();
    mesh.setMatrixAt(i,work.matrix);mesh.setColorAt(i,color.setHex(tint));
  }
  parent.add(mesh);
  return mesh;
}
function holder(root,kind,x,z){
  const g=new THREE.Group();g.name='playable-'+kind;g.userData.dynamic=true;g.position.set(x,0,z);root.add(g);
  const list=root.userData.home??={targets:[]};
  return {g,list};
}
function target(list,id,label,x,y,z,nx,nz,range=1.85,nav=0,tangent=0){
  list.targets.push({id,label,x,y,z,nx,nz,range,nav,tangent});
}
function point(parent,name,y,z,w,h,material){
  const mesh=new THREE.Mesh(plane,material);mesh.name=name;mesh.position.set(0,y,z);
  mesh.rotation.y=Math.PI;mesh.scale.set(w,h,1);parent.add(mesh);return mesh;
}
const tvOff=new THREE.MeshBasicMaterial({color:0x121d24,toneMapped:false});
let program=null;
function broadcast(){
  if(program)return program;
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;
  program={tex,ctx:canvas.getContext('2d'),mat:new THREE.MeshBasicMaterial({map:tex,toneMapped:false}),last:''};
  return program;
}
function paintBroadcast(screen,channel,frame,caption){
  const p=broadcast();screen.material=p.mat;
  const key=channel+':'+frame+':'+caption;if(p.last===key)return;
  p.last=key;
  const c=p.ctx,w=192,h=108;
  c.setTransform(4/3,0,0,4/3,0,0);
  const rect=(x,y,ww,hh,fill)=>{c.fillStyle=fill;c.fillRect(x,y,ww,hh);};
  const grad=c.createLinearGradient(0,0,0,h);
  const set=channel===0?['#172037','#816a8c','#f3ac7c']:['#204c6b','#8eb3bc','#d8c99d'];
  grad.addColorStop(0,set[0]);grad.addColorStop(.63,set[1]);grad.addColorStop(1,set[2]);
  rect(0,0,w,h,grad);
  if(channel===0){
    c.fillStyle='#e1ab93';c.beginPath();c.arc(142,30,11,0,7);c.fill();
    for(let i=0;i<21;i++){
      const x=i*10+1, height=8+(i*17)%29;
      rect(x,68-height,7,height,i%3?'#2f3b53':'#3f4d61');
      for(let j=0;j<6;j++){
        const a=x+1+(j%2)*3,b=72-height+Math.floor(j/2)*6;
        if(b<65&&(i+j)%4!==0)rect(a,b,1,2,'#eab16e');
      }
    }
    rect(0,68,w,8,'#27313e');rect(0,69,w,1,'#a48982');
    const x=(frame*9)%279-83;
    rect(x,57,77,10,'#d9e0d7');rect(x+2,56,72,2,'#eff4ed');rect(x,64,77,2,'#628e89');
    for(let i=0;i<7;i++)rect(x+4+i*10,59,7,3,'#d9af74');
    rect(x+75,62,3,2,'#fff6d2');
  }else{
    c.fillStyle='#f5ce80';c.beginPath();c.arc(145,34,13,0,7);c.fill();
    for(let i=0;i<3;i++){
      c.beginPath();c.moveTo(0,66);
      for(let x=0;x<=192;x+=12)c.lineTo(x,52+i*4-Math.abs(Math.sin((x+i*31)*.024))* (18-i*4));
      c.lineTo(192,108);c.lineTo(0,108);c.fillStyle=['#58798a','#365565','#466b74'][i];c.fill();
    }
    for(let j=0;j<7;j++)rect((j*31+frame*2)%180,68+j*2,12,1,'#a3c4c3');
    rect(109,56,37,16,'#27434fd8');c.font='bold 10px system-ui';c.fillStyle='#f9dfae';c.fillText('23°',116,67);
  }
  rect(0,78,w,30,'#111d27');rect(9,86,17,11,'#e9c186');
  c.font='bold 8px system-ui';c.fillStyle='#172631';c.fillText(channel===0?'01':'02',12,94);
  c.font='bold 11px "Microsoft YaHei",sans-serif';c.fillStyle='#f9edcf';c.fillText(CHANNELS[channel],34,94);
  c.font='6px system-ui';c.fillStyle='#a6c5c8';c.fillText(channel===0?'BAY LINE / LOCAL':'RIVER WEATHER / LOCAL',34,103);
  if(caption){rect(35,66,119,11,'#041019d8');c.font='8px "Microsoft YaHei",sans-serif';c.fillStyle='#f9f0de';c.fillText(channel===0?'末班列车从湾岸驶过':'河面晚风，东岸微晴',42,74);}
  p.tex.needsUpdate=true;
}
export function addTelevision(root,x,z,front){
  const {g,list}=holder(root,'television',x,z);
  boxes(g,'wall-mounted TV + physical remote',[
    [0,1.748,0,2.184,1.19,.115,0x252c2a],[0,1.748,-.052,2.114,1.12,.023,0x0c1210],
    [-.69,1.135,-.031,.33,.027,.14,Steel],[.69,1.135,-.031,.33,.027,.14,Steel],
    [-1.27,.936,-.48,.085,.064,.208,0x232d2b],[-1.27,.974,-.515,.045,.014,.028,0xca6d57],
    [-1.27,.974,-.474,.045,.013,.024,Brass],[-1.27,.975,-.403,.055,.014,.058,0xa0b8ad],
    [1.003,1.2,-.072,.026,.025,.006,0x915043]
  ]);
  const screen=point(g,'TV画面',1.748,-.072,2.067,1.073,tvOff);
  list.tv={screen,off:tvOff};
  target(list,'tv','电视',x,1.6,front,0,-1,2.15,1.22);
  target(list,'remote','遥控器',x-1.27,.96,front,0,-1,1.8,1.16);
}
export function tvVisual(view,config,phase,near,steady){
  if(!config.tv){if(view.screen.material!==view.off)view.screen.material=view.off;return;}
  if(near)paintBroadcast(view.screen,config.channel,steady?0:Math.floor(phase*5)%52,config.caption);
}
export function addFridge(root,x,z){
  const {g,list}=holder(root,'refrigerator',x,z);
  boxes(g,'insulated cabinet and visible shelves',[
    [0,1.04,-.382,.99,2.077,.072,Steel],[-.469,1.041,0,.057,2.087,.76,Steel],
    [.469,1.041,0,.057,2.087,.76,Steel],[0,2.038,0,.99,.083,.781,Steel],
    [0,.083,0,.99,.152,.781,Steel],[0,.548,0,.873,.038,.713,0x657c7c],
    [0,1.045,0,.873,.034,.713,0x769598],[0,1.53,0,.873,.034,.713,0x769598],
    [0,1.983,.245,.73,.018,.051,Pale],[0,1.527,.358,.875,.031,.024,0xcbd7d0],
    [0,1.045,.358,.875,.031,.024,0xcbd7d0],
  ]);
  const hinge=new THREE.Group();hinge.position.set(-.49,0,.422);g.add(hinge);
  boxes(hinge,'fridge door with seal and handle',[
    [.479,1.048,0,.958,1.988,.072,0xc0c6c2],[.479,1.048,-.047,.926,1.901,.022,0x405450],
    [.479,1.048,-.061,.871,1.836,.022,0xaebfba],[.84,1.086,.065,.051,.625,.075,Button],
    [.481,1.654,.044,.364,.108,.018,Brass],[.55,.822,-.108,.648,.045,.136,0xb3c4bf],
  ]);
  const raw=[];
  for(let n=0;n<4;n++){
    const xx=(n%2-.5)*.327, zz=.106-Math.floor(n/2)*.24;
    raw.push(boxes(g,'备料包装',[[xx,1.137,zz,.28,.153,.153,0xd9c69f],[xx,1.19,zz+.079,.185,.036,.009,0x536b56]]));
  }
  const cold=boxes(g,'冷藏便当',[[0,.632,.097,.36,.133,.255,0xb28c57],[0,.704,.091,.368,.02,.268,0xe8d6a8],[0,.716,.104,.085,.01,.267,0x416b5b]]);
  cold.visible=false;raw[3].visible=false;
  list.fridge={hinge,raw,cold,x:x-.49,z:z+.422,angle:0,length:.958};
  target(list,'fridge','冰箱门',x+.351,1.12,z+.498,0,1,2.33,1.59,-.67);
  target(list,'shelves','冰箱搁架',x-.163,1.015,z+.495,0,1,2.01,1.39);
}
export function fridgeVisual(view,config){
  view.hinge.rotation.y=-view.angle;
  for(let i=0;i<view.raw.length;i++)view.raw[i].visible=i<config.stock;
  view.cold.visible=!!config.cold;
}
export function addShower(root,x,z){
  const {g,list}=holder(root,'shower',x,z);
  boxes(g,'shower tray riser, mixer, drain and towel rails',[
    [0,.04,0,1.03,.052,1.15,0xf2ece0],[.09,.073,.013,.16,.014,.16,Steel],
    [-.503,.102,0,.043,.12,1.152,0xa7b5ad],[0,.102,-.558,1.027,.12,.045,0xa7b5ad],
    [.478,1.209,0,.041,.167,.201,Button],[.447,1.219,0,.071,.049,.262,Steel],
    [.467,1.918,0,.033,1.28,.041,Steel],[.263,2.543,0,.445,.042,.044,Steel],[.071,2.487,0,.285,.062,.276,Steel],
    [.014,2.449,0,.238,.018,.22,0x6f8b85],[.482,1.291,-.902,.073,.059,.495,Steel],
    [.432,1.106,-.902,.081,.399,.375,0xdccdb3],[.378,1.106,-.901,.044,.372,.27,0x9dcebf],
  ]);
  const drops=Array.from({length:25},(_,i)=>[(i%5-2)*.055, (Math.floor(i/5)-2)*.057, ((i*43)%101)/101]);
  const water=boxes(g,'shower spray',drops.map(([x,z,f],i)=>[x,2.255-2.08*f,z,.0035,.10+(i%5)*.038,.0035,i%3?0xa1bfca:0xd4e0e0]),lit);
  const splash=boxes(g,'water at the tray',[
    [-.07,.07,-.12,.36,.004,.14,0x9daeb0],[-.02,.07,.012,.33,.004,.145,0xadbec0],[.12,.07,.108,.17,.004,.09,0x8aa7a8],
  ]);
  water.visible=false;splash.visible=false;
  list.shower={water,splash,drops,waterTick:-1,x,z,minX:x-.38,maxX:x+.4,minZ:z-.45,maxZ:z+.45};
  target(list,'valve','淋浴开关',x+.39,1.21,z,-1,0,1.47,1.01);
  target(list,'towel','挂着的毛巾',x+.33,1.15,z-.902,-1,0,1.38,1.0);
}
export function showerVisual(view,running,phase,steady){
  view.water.visible=running;view.splash.visible=running;
  if(!running)return;
  const tick=steady?0:Math.floor(phase*18);
  if(view.waterTick===tick)return;
  view.waterTick=tick;
  for(let i=0;i<view.drops.length;i++){
    const [x,z,seed]=view.drops[i],f=(seed+tick*.1)%1;
    work.position.set(x*(1+f*.57),2.255-2.08*f,z*(1+f*.66));
    work.scale.set(.0035,.1+(i%5)*.038,.0035);work.rotation.set(.035*z,0,.035*x);work.updateMatrix();
    view.water.setMatrixAt(i,work.matrix);
  }
  view.water.instanceMatrix.needsUpdate=true;
}
export function addStove(root,x,z){
  const {g,list}=holder(root,'kitchen',x,z);
  const board=boxes(g,'切配盒',[
    [-.36,.986,0,.405,.042,.287,0x222d27],[-.36,1.017,0,.371,.021,.251,0xe4d0a6],
    [-.45,1.046,.02,.083,.039,.122,0x9d622e],[-.35,1.034,.023,.08,.039,.116,0xb78b37],
    [-.24,1.044,-.029,.086,.021,.109,0x497760],
  ]);
  boxes(g,'stove controls, skillet and serving counter',[
    [.691,1.003,-.026,.374,.037,.326,Button],[.691,1.032,-.026,.335,.025,.292,0x52716b],
    [.889,1.036,-.026,.18,.041,.074,Button],[.684,.845,.347,.17,.066,.04,Brass],
    [.67,.849,.375,.109,.028,.022,Button],[1.272,.965,.025,.467,.029,.299,Steel],
    [1.268,.989,.024,.395,.019,.254,Pale],
  ]);
  const lamp=boxes(g,'heat status on fascia',[[.692,.861,.392,.096,.028,.009,0xf1a35e]],lit);
  const glow=boxes(g,'heat beneath the skillet',[
    [.5,.992,-.025,.031,.011,.154,0xd07945],[.877,.992,-.024,.032,.012,.158,0xe49561],
    [.688,.99,.132,.159,.01,.023,0xe7ad76],[.688,.99,-.178,.161,.012,.021,0xcf7c59]
  ],lit);
  const contents=boxes(g,'ingredients in skillet',[[.625,1.055,.006,.13,.032,.157,0xe5b963],[.776,1.053,-.078,.119,.031,.159,0x61a18b]]);
  const dish=boxes(g,'晚风便当',[[1.268,1.032,0,.38,.062,.214,0xc8985f],[1.188,1.077,0,.105,.022,.155,0xf3e6c8],[1.344,1.082,-.013,.124,.031,.117,0x6c9368]]);
  const over=boxes(g,'焦边便当',[[1.268,1.032,0,.38,.062,.214,0xc8985f],[1.194,1.064,-.015,.111,.024,.126,0x816146],[1.346,1.069,.006,.122,.034,.127,0x4b433a]]);
  for(const item of [board,lamp,glow,contents,dish,over])item.visible=false;
  list.stove={board,lamp,glow,contents,dish,over};
  target(list,'prep','料理托盘',x-.36,1.024,z+.402,0,1,1.81,1.22);
  target(list,'stove','料理灶台',x+.68,1.024,z+.402,0,1,1.83,1.22);
  target(list,'serve','出餐盘',x+1.26,1.04,z+.39,0,1,1.73,1.21);
}
export function kitchenVisual(props,r,activity){
  props.lamp.visible=!!activity;props.glow.visible=!!activity;props.contents.visible=!!activity;
  if(activity&&props.phase!==activity.phase){
    props.phase=activity.phase;
    props.lamp.setColorAt(0,color.setHex(activity.phase==='ready'?0x86c3a5:activity.phase==='overdone'?0xdc7859:0xeaaaa0));
    props.lamp.instanceColor.needsUpdate=true;
  }
  props.board.visible=r.tray;props.dish.visible=r.dish==='bento';props.over.visible=r.dish==='overdone';
}
