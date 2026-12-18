import * as THREE from 'three';
import {vehicleAt,parkedRide,fitRig,installKerbs,markerInk} from 'city/curb-fleet';
import {cyclePace,commuter} from 'city/commute-pace';
import { createBicycle } from 'city/props';
import { overpassBikeMouth, overpassHeight, overpassMaterialAt, overpassRoadClear, overpassStep } from 'city/tokyo-overpass';

const clamp=THREE.MathUtils.clamp,damp=THREE.MathUtils.damp,lerp=THREE.MathUtils.lerp;
const TAU=Math.PI*2,HALF_PI=Math.PI*.5,BLOCK=76,STORE='tokyo-remaster-v1:tokyo-walk-bicycles-v1';
const sq=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const forward=(p,d)=>({x:p.x-Math.sin(p.yaw)*d,z:p.z-Math.cos(p.yaw)*d});
const side=(p,d)=>({x:p.x+Math.cos(p.yaw)*d,z:p.z-Math.sin(p.yaw)*d});
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const ease=t=>t*t*(3-2*t);
const sample=[-.56,0,.56];
function parkingShape(p){
 const x=.86*Math.abs(Math.sin(p.yaw))+.24*Math.abs(Math.cos(p.yaw)),z=.86*Math.abs(Math.cos(p.yaw))+.24*Math.abs(Math.sin(p.yaw));
 return {minX:p.x-x,maxX:p.x+x,minZ:p.z-z,maxZ:p.z+z};
}
function makeWheel(x,name){
 const fork=new THREE.Group(),wheel=new THREE.Group(),model=createBicycle(name);
 fork.position.set(x,.348,0);model.position.set(-x,-.348,0);wheel.add(model);fork.add(wheel);
 return {fork,wheel};
}
// Repose one existing commuter silhouette: hips over the original saddle,
 // elbows on the grips, feet on the crank. No extra crowd instances.
function seatedRider(life){
 const base=life.poseGeometry?.(0)??life.crowd?.[0]?.geometry;if(!base)return null;
 function bend(cross){
  const geo=base.clone(),xyz=geo.attributes.position,joint=geo.attributes.joint;
  for(let i=0;i<xyz.count;i++){
   let x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i),j=joint.getX(i);
   if(Math.abs(j)===1){
    const high=clamp((y-.51)/.42,0,1),low=clamp(y/.51,0,1);
    x+=.026*Math.sign(j);
    z+=y>.51?lerp(.360,.022,high):lerp(.130,.36,low);
    y=y>.51?lerp(.619,.935,high):lerp(.285,.619,low);
   }else if(Math.abs(j)===2){
    // Local +z points ahead. Arc the palm over the bar, then line the
    // sleeve up with its shoulder, using the original mesh and colours.
    const s=Math.sign(j),cx=cross?.236:.281,cy=cross?1.029:1.0225,cz=cross?.5305:.47;
    const nx=cross?.0846:.99595,nz=cross?.99641:.08992;
    // The only reused rider is the blue-suited commuter. Tuck the dark
    // jacket hem into the white shirt cuff before bending the elbow.
    if(y<1&&geo.attributes.color.getZ(i)<.08){
     x=s*.237+(x-s*.237)*.923;y+=.025;
     z=.035+(z-.035)*.94;
    }
    const roll=(.928-y)*27.5,r=(cross?.0352:.031)+(s*x-.24)*.385;
    const ax=(z-.056-.0102*s)*(cross?.554:.93),out=r*Math.sin(roll);
    const w=THREE.MathUtils.smoothstep(y,.921,.951),u=THREE.MathUtils.smoothstep(y,1.112,1.221);
    const d=y-.955,k=clamp(d/.205,0,1),dz=z-lerp(.045+.010*s,-.016,k);
    const hi=clamp((y-.963)/.453,0,1),h=1-clamp((y-1.16)/.218,0,1);
    const wristX=lerp(s*(cx+nx*out-nz*ax),x+s*lerp(cx-.239+(cross?.008:-.009),.048,k),w);
    const wristY=lerp(cy+r*Math.cos(roll),cy+(cross?.047:.059)+.592*d+.806*dz,w);
    const wristZ=lerp(cz+nz*out+nx*ax,cz-.042-.806*d+.592*dz,w);
    x=lerp(wristX,x+s*(.043*(1-hi)+.022*h),u);
    y=lerp(wristY,lerp(1.02,1.42,hi)+.015*h,u);
    z=lerp(wristZ,z+lerp(.516,.193,hi)-(cross?.064:.119)*h,u);
   }else z+=THREE.MathUtils.smoothstep(y,.86,1.53)*.285;
   xyz.setXYZ(i,x,y,z);
  }
  geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
 }
 const geo=bend(false);let transverse;
 const rider=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84}));
 rider.name='rider · same commuter geometry';rider.position.set(-.181,.012,0);
 rider.rotation.y=HALF_PI;rider.visible=false;rider.receiveShadow=true;
 rider.setGripShape=cross=>{rider.geometry=cross?(transverse??=bend(true)):geo;};
 return rider;
}
export function streetBicycle(id,x,z,yaw){
 const object=parkedRide(id);
 object.name='street bicycle · '+id;object.userData.dynamic=true;
 object.traverse(m=>{if(m.isMesh)m.castShadow=false;});
 object.position.set(x,.015,z);object.rotation.y=yaw;
 return {id,x,z,yaw:yaw-HALF_PI,height:null,object};
}

export class StreetBikes{
 constructor(args){
  Object.assign(this,args);
  this.phase='foot';this.current=null;this.parked=new Map();this.recent=[];this.generation=-1;
  this.speed=0;this.steer=0;this.trip=0;this.roll=0;this.eye=1.68;this.warning='';this.warned=0;
  this.cue=document.getElementById('bicycle-status');
  this.label=document.getElementById('bicycle-tip');
  this.button=document.getElementById('touch-run');
  this.angle=document.getElementById('bicycle-angle');
  this.angle.onclick=()=>this.toggleView();
  this.view='seat';
  this.rig=new THREE.Group();
  this.back=makeWheel(-.514,'rear');this.front=makeWheel(.514,'front');
  this.rig.add(createBicycle('frame'),this.back.fork,this.front.fork);
  this.rider=seatedRider(this.life);if(this.rider)this.rig.add(this.rider);
  this.rig.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  this.city.streetBikes=this;installKerbs(this);
  try{
   const data=JSON.parse(localStorage.getItem(STORE)||'[]');
   if(Array.isArray(data))for(const r of data.slice(0,128)){
    if(!r||typeof r.id!=='string'||!/^bicycle:[-:\d]+$/.test(r.id)||
       ![r.x,r.z,r.yaw].every(Number.isFinite)||Math.abs(r.x)>250000||Math.abs(r.z)>250000)continue;
    const y=r.upper===true?overpassHeight(r.x,r.z):null;
    if(r.upper===true&&(y===null||!['deck','ramp'].includes(overpassMaterialAt(r.x,r.z))))continue;
    this.parked.set(r.id,{id:r.id,x:r.x,z:r.z,yaw:r.yaw%TAU,height:y,object:null});
   }
  }catch{}
 }
 get active(){return this.current!==null;}
 get street(){const c=this.city;return !c.active&&!c.passage&&!c.deck&&!c.ride&&!this.vehicle.active;}
 known(id){return this.parked.has(id);}
 height(p){return p.height??this.city.heightAt(p.x,p.z);}
 save(){
  try{localStorage.setItem(STORE,JSON.stringify([...this.parked.values()].filter(p=>p!==this.current)
   .map(p=>({id:p.id,x:p.x,z:p.z,yaw:p.yaw,upper:p.height!==null}))));}catch{}
 }
 apply(p){
  p.object.position.set(p.x,this.height(p)+.015,p.z);
  p.object.rotation.set(0,p.yaw+HALF_PI,0,'YXZ');
 }
 ready(p){return this.city.chunks.get(Math.floor(p.x/BLOCK)+','+Math.floor(p.z/BLOCK))?.level===1;}
 refresh(){
  if(this.generation!==this.city.stats.generated){
   this.generation=this.city.stats.generated;
   this.recent=[...this.city.chunks.values()].flatMap(c=>c.bicycles??[]);
  }
 }
 each(fn){
  this.refresh();
  for(const p of this.recent)if(!this.known(p.id))fn(p);
  for(const p of this.parked.values())if(p!==this.current)fn(p);
 }
 nearby(radius=38){
  const found=[];
  this.each(p=>{if(p.height===null&&sq(p,this.state)<radius*radius)found.push(p);});
  return found.sort((a,b)=>sq(a,this.state)-sq(b,this.state));
 }
 obstructions(x,z){
  const result=[];
  for(const p of this.parked.values())if(p!==this.current&&p.height===null&&Math.abs(p.x-x)<3&&Math.abs(p.z-z)<3)
   result.push(p.bounds??=parkingShape(p));
  return result;
 }
 trafficLimit(p){
  if(!this.parked.size)return 1;
  let rate=1;
  const consider=q=>{
   if(q.height!==null||sq(p,q)>14**2)return;
   const dx=q.x-p.x,dz=q.z-p.z,s=Math.sin(p.yaw),c=Math.cos(p.yaw);
   const along=dx*s+dz*c,across=dx*c-dz*s;
   if(along>0&&Math.abs(across)<1.51)rate=Math.min(rate,clamp((along-3.5)/6,0,1));
  };
  for(const q of this.parked.values())consider(q);
  return rate;
 }
 roadBlocked(x,z,yaw){
  if(!this.parked.size)return false;
  const current=this.current;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const overlaps=p=>{
   if(p.height!==null||Math.abs(p.x-x)>3.2||Math.abs(p.z-z)>3.2)return false;
   const dx=p.x-x,dz=p.z-z;
   return Math.abs(dx*c-dz*s)<1.34&&Math.abs(dx*s+dz*c)<2.59;
  };
  if(current&&overlaps(current))return true;
  for(const p of this.parked.values())if(p!==current&&overlaps(p))return true;
  return false;
 }
 avoidWalker(actor){
  if(!this.parked.size)return true;
  for(const p of this.parked.values()){
   if(p===this.current||p.height!==null||Math.abs(p.x-actor.x)>2||Math.abs(p.z-actor.z)>2)continue;
   const dx=actor.x-p.x,dz=actor.z-p.z,s=Math.sin(p.yaw),c=Math.cos(p.yaw);
   const along=-dx*s-dz*c,across=dx*c-dz*s;
   if(Math.abs(along)>1.46||Math.abs(across)>.71)continue;
   const preferred=Math.sign(across)||((actor.r?.id%2)?1:-1);
   const cover=.54+.16*(1-clamp(Math.abs(along)-.44,0,1));
   for(const dir of [preferred,-preferred]){
    const q=side(forward(p,along),cover*dir);
    if(this.city.freeAt(q.x,q.z,.28)){
     actor.x=q.x;actor.z=q.z;return true;
    }
   }
   return Math.abs(across)>.45||Math.abs(along)>.94;
  }
  return true;
 }
 footConflict(x,z,from=this.state){
  const y=from.overpassY;
  if(y===null)return false;
  for(const p of this.parked.values()){
   if(p===this.current||p.height===null||Math.abs(y-p.height)>.8)continue;
   const check=(nx,nz)=>sample.some(d=>(p.x-Math.sin(p.yaw)*d-nx)**2+(p.z-Math.cos(p.yaw)*d-nz)**2<.5*.5);
   if(check(x,z)&&!check(from.x,from.z))return true;
  }
  return false;
 }
 nearActors(x,z,r,ignoreHeight=false){
  if(ignoreHeight)return false;
  const q={x,z};
  return this.life.walkers?.some(p=>sq(p,q)<(r+.28)**2)||this.vehicle.blocksFoot(x,z)||
   !this.vehicle.pedestrianClear(x,z,r)||this.life.traffic?.some(p=>{
    if(Math.abs(p.x-x)>3||Math.abs(p.z-z)>3)return false;
    const dx=x-p.x,dz=z-p.z,s=Math.sin(p.yaw),c=Math.cos(p.yaw);
    return Math.abs(dx*c-dz*s)<.976+r&&Math.abs(dx*s+dz*c)<2.115+r;
   });
 }
 gradePoint(q,r,list=this.city.collisions(q.x,q.z),riders=true){
  return this.ready(q)&&this.city.freeAt(q.x,q.z,r)&&
   overpassRoadClear(q.x,q.z,r,1.36)&&!this.blocked(q.x,q.z,list,r)&&
   (!riders||!this.nearActors(q.x,q.z,r));
 }
 openLine(a,b,exempt){
  const list=this.city.collisions(b.x,b.z).filter(v=>v!==exempt);
  for(let i=1;i<=5;i++){
   const t=i/5,x=lerp(a.x,b.x,t),z=lerp(a.z,b.z,t);
   if(this.blocked(x,z,list,.246)||!this.city.freeAt(x,z,.25))return false;
  }
  return true;
 }
 choose(){
  if(!this.street||this.active)return null;
  const s=this.state,y=s.overpassY;
  let pick=null,best=2.32**2;
  this.each(p=>{
   if(!p.object?.visible||(y===null)!==(p.height===null)||p.height!==null&&Math.abs(p.height-y)>.56||!this.ready(p))return;
   const dx=p.x-s.x,dz=p.z-s.z,d=dx*dx+dz*dz;
   if(d>=best||-dx*Math.sin(s.yaw)-dz*Math.cos(s.yaw)<Math.sqrt(d)*.21)return;
   const sign=Math.sign((s.x-p.x)*Math.cos(p.yaw)-(s.z-p.z)*Math.sin(p.yaw))||1;
   const board=side(p,sign*.59);
   if((p.height!==null&&!['deck','ramp'].includes(overpassMaterialAt(board.x,board.z)))||
     (p.height===null&&!this.openLine(s,board,p.collider??p.bounds)))return;
   pick=p;best=d;
  });
  return pick;
 }
 prompt(pick){
  if(this.active){
   if(this.phase!=='riding')return '';
   return this.speed>.12?'刹停后下车':'下'+this.spec.name;
  }
  return pick?'骑'+vehicleAt(pick.id).name+' · 街坊共享车':'';
 }
 say(text){this.warning=text;this.warned=2;}
 start(p){
  if(!this.known(p.id)&&this.parked.size>=128){this.say('已记录 128 辆停车记录，请继续骑已有车辆');return;}
  this.beforeMount();fitRig(this,p);
  this.scene.add(p.object);
  if(p.collider&&p.extras){
   const i=p.extras.indexOf(p.collider);if(i>=0)p.extras.splice(i,1);
   p.collider=null;p.extras=null;
  }
  this.parked.set(p.id,p);
  const s=this.state;
  this.current=p;this.phase='boarding';this.ms=0;this.speed=0;this.trip=0;this.roll=0;this.steer=0;
  this.from={x:s.x,z:s.z,yaw:s.yaw,pitch:s.pitch,h:1.68};this.eye=1.68;this.view='seat';
  this.warning='';this.warned=0;this.apply(p);
  p.parts=p.object.children.slice();
  for(const m of p.parts)m.visible=false;
  p.object.add(this.rig);this.animateWheels(0);
  this.ambience.note(235,331,.029,.15);this.hud();
 }
 toggleView(){
  if(this.phase!=='riding')return;
  this.view=this.view==='seat'?'trail':'seat';
  this.state.yaw=this.current.yaw;this.state.pitch=-.09;this.hud();
 }
 animateWheels(dt){
  if(!this.current)return;
  const lean=this.prefs.steady?0:-this.steer*Math.min(.22,this.speed*.045);
  this.current.object.rotation.x=damp(this.current.object.rotation.x,lean,8,dt);
  this.front.fork.rotation.y=-this.steer*.24;
  this.front.wheel.rotation.z=this.back.wheel.rotation.z=this.roll;
 }
 safeOff(){
  const p=this.current,list=this.city.collisions(p.x,p.z);
  for(const dir of [1,-1]){
   const q=side(p,dir*.93);
   if(p.height!==null){
    const h=overpassStep(p.x,p.z,q.x,q.z,p.height);
    if(h===false||h===undefined||Math.abs(h-p.height)>.13||this.footConflict(q.x,q.z))continue;
    if(this.footConflict(q.x,q.z,{...q,overpassY:h}))continue;
    return {...q,h,dir};
   }
   if(this.gradePoint(q,.39,list)&&this.gradePoint(side(p,dir*.57),.235,list))return {...q,h:null,dir};
  }
  return null;
 }
 use(pick){
  if(!this.active){
   if(!pick)return false;
   this.start(pick);return true;
  }
  if(this.phase!=='riding')return true;
  if(this.speed>.12){this.say('请先刹车停稳');return true;}
  const p=this.current,y=p.height;
  const nearDoor=y===null&&this.city.nearBuildings(p.x-3,p.z-3,p.x+3,p.z+3).some(b=>b.entry&&
   (p.x-(b.entry.doorX??b.entry.x))**2+(p.z-(b.entry.doorZ??b.entry.z))**2<2.1**2);
  const narrow=y!==null&&overpassMaterialAt(p.x,p.z)==='ramp'&&
   overpassHeight(p.x,p.z-.92)!==null&&overpassHeight(p.x,p.z+.92)!==null;
  if(nearDoor||narrow){this.say(nearDoor?'请把车停到入口两侧':'请靠缓坡边缘停靠，给行人留出通道');return true;}
  const dest=this.safeOff();
  if(!dest){this.say('这里两侧都不方便下车，挪一点再停');return true;}
  this.clearMotion();this.phase='leaving';this.ms=0;this.speed=0;this.steer=0;
  this.to={...dest,yaw:p.yaw+dest.dir*.71};this.warning='';this.warned=0;
  this.from={x:p.x,z:p.z,yaw:this.state.yaw,h:1.36};this.view='seat';
  return true;
 }
 forJump(){
  if(this.current)this.finish(false);
  this.warning='';this.warned=0;
 }
 finish(clear=true){
  const p=this.current;
  if(!p)return;
  p.object.remove(this.rig);for(const m of p.parts)m.visible=true;
  p.parts=null;p.bounds=parkingShape(p);this.apply(p);
  this.current=null;this.phase='foot';this.speed=0;this.steer=0;this.save();
  if(clear)this.clearMotion();
  this.hud();
 }
 transition(dt){
  const p=this.current,s=this.state,f=this.from,on=this.phase==='boarding';
  const t=Math.min(1,(this.ms+=dt)/(on?.68:.57)),k=ease(t);
  const dest=on?p:this.to;
  s.x=lerp(f.x,dest.x,k);s.z=lerp(f.z,dest.z,k);s.yaw=f.yaw+angle(f.yaw,dest.yaw)*k;
  this.eye=lerp(f.h,on?1.36:1.68,k);s.pitch=damp(s.pitch,on?-.135:-.15,5,dt);
  if(t===1){
   if(on){this.phase='riding';s.overpassY=p.height;}
   else{s.overpassY=dest.h;this.finish();}
  }
 }
 tick(dt){this.warned=Math.max(0,this.warned-dt);}
 move(dt){
  if(this.phase!=='riding'){this.transition(dt);return;}
  const s=this.state,p=this.current,k=this.keys,stick=this.stick;
  const throttle=clamp(Number(k.has('KeyW')||k.has('ArrowUp'))-stick.y,0,1);
  const brake=k.has('Space')||k.has('KeyS')||k.has('ArrowDown')||s.run||stick.y>.1;
  const dir=clamp(Number(k.has('KeyD')||k.has('ArrowRight'))-Number(k.has('KeyA')||k.has('ArrowLeft'))+stick.x,-1,1);
  // Near pedestrians or on the ramp you can brake comfortably within
  // a walking stride. Nobody is displaced by the player's bike.
  const ramp=p.height!==null||overpassBikeMouth(p.x,p.z,.34,1.72);
  const v=cyclePace(this,p,this.life.walkers,this.prefs.time==='rain',ramp,throttle,brake,dt);
  this.steer=damp(this.steer,dir,10,dt);
  if(v<.018){this.speed=0;this.animateWheels(dt);return;}
  const distance=v*dt,turn=-distance*this.steer*((this.spec||commuter).turn/(1+.23*v));
  const q=forward({...p,yaw:p.yaw+turn*.5},distance);
  q.yaw=p.yaw+turn;
  const altitude=overpassStep(p.x,p.z,q.x,q.z,p.height);
  const kind=overpassMaterialAt(q.x,q.z);
  let message='';
  if(altitude===false)message='边缘有护栏 · 请沿通道慢行';
  else if(altitude!==undefined&&['north','south'].includes(kind))message='楼梯请步行 · 骑行可走东侧缓坡';
  else if(altitude!==undefined){
   for(const d of sample){
    const a=forward(q,d),h=overpassHeight(a.x,a.z);
    const kind=overpassMaterialAt(a.x,a.z);
    if((h===null&&altitude>.16)||(kind==='north'||kind==='south')&&h!==null||
        h!==null&&Math.abs(h-altitude)>.14||this.footConflict(a.x,a.z,{...p,overpassY:altitude})){
     message='前方边缘或台阶，请放慢';break;
    }
   }
  }else{
   const list=this.city.collisions(q.x,q.z),from=this.city.heightAt(p.x,p.z);
   for(const d of sample){
    const a=forward(q,d);
    if(!this.ready(a)||!this.city.freeAt(a.x,a.z,.31)||Math.abs(this.city.heightAt(a.x,a.z)-from)>.077||
     this.blocked(a.x,a.z,list,.31)){
     message='前方有障碍 · 请绕行';break;
    }
    const rampEntrance=overpassBikeMouth(a.x,a.z);
    if(!rampEntrance&&!overpassRoadClear(a.x,a.z,.31,1.36)){
     message='楼梯请步行 · 骑行可走东侧缓坡';break;
    }
    if(this.nearActors(a.x,a.z,.34)){
     message='请礼让行人和车辆';break;
    }
   }
  }
  if(message){this.say(message);this.speed=0;this.animateWheels(dt);return;}
  this.speed=v;this.trip+=distance;this.roll=(this.roll-distance/(this.spec||commuter).radius)%TAU;
  p.x=s.x=q.x;p.z=s.z=q.z;s.yaw+=turn;p.yaw=q.yaw;p.height=s.overpassY=altitude??null;
  p.object.position.set(p.x,this.height(p)+.015,p.z);p.object.rotation.y=p.yaw+HALF_PI;
  this.animateWheels(dt);
 }
 frame(camera){
  if(this.rider)this.rider.visible=false;
  for(const p of this.parked.values()){
   const visible=p===this.current||!this.city.active&&!this.city.deck&&sq(p,this.state)<48**2&&this.ready(p);
   if(visible&&!p.object){p.object=streetBicycle(p.id,p.x,p.z,p.yaw+HALF_PI).object;this.apply(p);this.scene.add(p.object);}
   if(p.object)p.object.visible=visible;
  }
  // Avoid retaining old prop draw-calls just beyond a loaded tile.
  if(!this.active)return;
  const p=this.current,s=this.state,y=this.height(p);
  if(this.phase!=='riding'){camera.position.y=y+.14+this.eye;return;}
  camera.position.y=y+1.55;
  if(this.view==='trail'){
   const trail=forward({x:s.x,z:s.z,yaw:s.yaw},-3);
   const top=p.height!==null?overpassHeight(trail.x,trail.z):null;
   if(p.height===null?this.gradePoint(trail,.32,undefined,false):top!==null&&Math.abs(top-y)<.42){
    // The trail endpoint may be free on the far side of a closed rain screen.
    // Only its five existing fence colliders count. Leave the central gate open.
    // frame() precedes weather.update: use this frame's clock, not last frame's visibility.
    if(p.height===null&&this.prefs.time==='rain'){
     const tile=this.city.chunks.get('9,13');
     const screen=tile?.court&&tile.root.children.find(o=>o.userData.courtWalls);
     if(screen)for(let i=1;i<12;i++){
      const t=i/12;
      if(this.blocked(lerp(s.x,trail.x,t),lerp(s.z,trail.z,t),screen.userData.courtWalls,.22))return;
     }
    }
    if(this.rider)this.rider.visible=true;
    camera.position.set(trail.x,y+2.29,trail.z);camera.rotation.x=clamp(s.pitch-.21,-1.15,.42);
   }
  }
 }
 hud(){
  const panel=this.cue,show=this.active||this.warned>0;
  panel.hidden=!show;
  if(this.active&&panel.getAttribute('aria-label')!==this.spec.name)panel.setAttribute('aria-label',this.spec.name);
  let title='',tip='';
  if(this.active){
   title=this.phase==='boarding'?'上'+this.spec.name:this.phase==='leaving'?'把车脚架放好':Math.round(this.speed*3.6)+' km/h · '+this.spec.name;
   tip=this.warned?this.warning:this.touch?'摇杆骑行 · 按住刹车':'WASD 骑行 · 空格刹车 · V 换视角';
  }else if(show)tip=this.warning;
  if(panel.firstElementChild.textContent!==title)panel.firstElementChild.textContent=title;
  if(this.label.textContent!==tip)this.label.textContent=tip;
  const buttonLabel=this.active||this.vehicle.active?'刹车':'快走';
  if(this.button.textContent!==buttonLabel)this.button.textContent=buttonLabel;
  this.angle.hidden=this.phase!=='riding';
  const label=this.view==='seat'?'跟车视角':'骑车视角';
  if(this.angle.textContent!==label)this.angle.textContent=label;
  document.body.classList.toggle('in-bike',this.active);
 }
 map(c,pos,scale){
  c.save();c.fillStyle='#3f7162';c.strokeStyle='#faf5dc';c.lineWidth=1.35;
  this.each(p=>{
   if(sq(p,pos)>44**2)return;
   const x=p.x*scale,z=p.z*scale;c.fillStyle=markerInk(p.id);c.beginPath();c.rect(x-2.4,z-2.4,4.8,4.8);c.fill();c.stroke();
  });c.restore();
 }
 get stats(){
  this.refresh();
  const info=p=>({id:p.id,vehicle:vehicleAt(p.id).name,x:p.x,z:p.z,yaw:p.yaw,h:p.height,mesh:p.object?.uuid??null});
  return {phase:this.phase,speed:this.speed,trip:this.trip,warning:this.warned?this.warning:'',view:this.view,
   current:this.current?info(this.current):null,placed:this.recent.filter(p=>!this.known(p.id)).map(info),
   parked:[...this.parked.values()].filter(p=>p!==this.current).map(info),steer:this.steer,roll:this.roll,
   riderVisible:!!this.rider?.visible};
 }
}

