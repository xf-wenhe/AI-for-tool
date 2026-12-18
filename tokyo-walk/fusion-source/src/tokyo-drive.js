// Street-level driving. Navigation, car motion and presentation share the
// same metre-space pose; nobody enters another scene or requests pointer lock.
import * as THREE from 'three';
import {cityPace} from 'city/commute-pace';
import { BLOCK } from 'city/tokyo-world';

const $=id=>document.getElementById(id),{clamp,damp,smoothstep}=THREE.MathUtils;
const yawDelta=(next,prev)=>Math.atan2(Math.sin(next-prev),Math.cos(next-prev));
const blend=(a,b,t)=>a+(b-a)*t;
const dist2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
function offset(p,side,aft){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 return {x:p.x+c*side+s*aft,z:p.z-s*side+c*aft};
}
function local(p,x,z){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 return {side:(x-p.x)*c-(z-p.z)*s,aft:(x-p.x)*s+(z-p.z)*c};
}
function near(p,x,z,pad=0){
 const {side,aft}=local(p,x,z);
 return Math.abs(side)<.956+pad&&Math.abs(aft)<2.16+pad;
}
function bodyClear(a,b){
 if(dist2(a,b)>25)return true;
 // Separating axes of both oriented boxes, not only their centre distance.
 const d=a.yaw-b.yaw,c=Math.abs(Math.cos(d)),s=Math.abs(Math.sin(d));
 const wide=.978*(1+c)+2.16*s,long=2.16*(1+c)+.978*s;
 const u=local(a,b.x,b.z),v=local(b,a.x,a.z);
 return Math.abs(u.side)>wide||Math.abs(u.aft)>long||
        Math.abs(v.side)>wide||Math.abs(v.aft)>long;
}
const stops=[
 {id:940811,x:-210,z:-12.2,yaw:-1.833,style:4,name:'靖国通 · 街口'},
 {id:940932,x:-402,z:508.63,yaw:-1.188,style:0,name:'甲州街道 · 天桥西'}
];
const along=[-1.42,0,1.42];
const vehicleRoad=r=>r.width>=3.3&&!/^(pedestrian|footway|steps|path|cycleway|track|bridleway)$/.test(r.type);
const roadKey=(x,z)=>Math.floor(x/22)+','+Math.floor(z/22);
function covers(r,x,z){
 const w=r.width/2-.82;
 if(x<r.minX-w||x>r.maxX+w||z<r.minZ-w||z>r.maxZ+w)return false;
 for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1],
   t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
  if((x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2<w*w)return true;
 }
 return false;
}
const driverMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78});
const brakeMat=new THREE.MeshBasicMaterial({color:0xff4628,toneMapped:false});
const brakeShape=new THREE.BoxGeometry(.315,.079,.028);
function setDriver(driver,p,seat){
 driver.position.set(p.x,.023,p.z);
 driver.scale.set(1,1-seat*.24,1);
 driver.rotation.set(0,p.yaw+Math.PI,0);
}
function newDriver(life,style){
 // Reuse commuter buffers (the custom crowd shader is not needed here).
 const driver=new THREE.Mesh(life.poseGeometry(style),driverMat);
 driver.name='cab-driver';return driver;
}
function curbMarker(c,x,z,color){
 c.fillStyle=color;c.beginPath();c.arc(x,z,5,0,Math.PI*2);c.fill();
 c.strokeStyle='#fffdf5';c.lineWidth=2;c.stroke();
}
import {StreetRelations} from 'city/tokyo-consequences';
export class CityDrive {
 constructor(options){
  Object.assign(this,options);
  this.life.drive=this;
  this.relations=new StreetRelations(this);
  this.owned=[];this.drivers=[];this.current=null;this.phase='foot';
  this.stations=[...stops,...(this.city.outerDriverStops??[])].map(s=>({...s,station:true,style:s.style,flow:0,speed:0}));
  for(const stop of this.stations){
   stop.object=this.life.makeCar(stop.style);
   const b=document.createElement('button');b.className='place';b.type='button';
   b.dataset.curb=stop.id;b.textContent=stop.name;
   const small=document.createElement('small');small.textContent='路边候车 · 步行到车门';
   b.append(small);$('drive-places').append(b);
   b.onclick=()=>this.visit(stop);
  }
  $('drive-angle').onclick=()=>this.switchView();
  this.warned=0;this.trip=0;
  this.view='seat';
 }
 get active(){return !!this.current;}
 street(){
  const c=this.city;
  return !c.active&&!c.deck&&!c.ride&&!c.passage&&!c.walksElevated&&this.state.overpassY==null;
 }
 visit(stop){
  if(!this.prefs.life){this.prefs.life=true;$('city-life').checked=true;this.savePrefs();}
  this.guide.end();this.city.leaveUpper();
  const p=this.owned.find(car=>car.r===stop)??stop;
  const at=offset(p,4.3,.13);
  this.teleport({...at,yaw:p.yaw+Math.PI/2,pitch:-.135});
  // If the car was left somewhere else, locate a safe viewpoint rather
  // than embedding the visitor in a wall on the original side.
  if(!this.land(at,p)){
   for(const width of [-4.3,-3.1,3.1,-1.8,1.8]){
    const q=offset(p,width,.13);
    if(this.land(q,p)){this.teleport({...q,yaw:p.yaw+Math.sign(width)*Math.PI/2,pitch:-.135});break;}
   }
  }
  this.resume();
 }
 vehicleVisible(p){
  return !this.city.active&&!this.city.deck&&dist2(p,this.state)<118*118;
 }
 instruments(car){
  if(!this.cluster){
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=192;
   this.dial=canvas.getContext('2d');
   const map=new THREE.CanvasTexture(canvas);
   map.colorSpace=THREE.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;
   this.cluster=new THREE.Mesh(new THREE.PlaneGeometry(.478,.165),
    new THREE.MeshBasicMaterial({map,toneMapped:false}));
   this.cluster.position.set(.37,.856,-.616);this.cluster.rotation.x=-.091;
   const inset=new THREE.Mesh(new THREE.PlaneGeometry(.257,.122),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture($('minimap')),toneMapped:false}));
   inset.position.set(-.017,.834,-.61);this.nav=inset;
   inset.material.map.colorSpace=THREE.SRGBColorSpace;
   inset.material.map.repeat.set(1,.55);inset.material.map.offset.set(0,.225);
  }
  car.object.add(this.cluster,this.nav);
 }
 gauges(kmh,gear){
  const g=this.dial;
  g.fillStyle='#141d23';g.fillRect(0,0,512,192);g.textAlign='center';
  for(const x of [105,407]){
   const a=x===105?kmh/44:Math.min(1,.18+kmh/53);
   for(let i=0;i<=30;i++){
    const angle=.8*Math.PI+1.4*Math.PI*i/30;
    g.lineWidth=i%5?3:6;g.strokeStyle=i<30*a?'#89d6c2':'#647575';
    g.beginPath();g.moveTo(x+Math.cos(angle)*69,103+Math.sin(angle)*69);
    g.lineTo(x+Math.cos(angle)*84,103+Math.sin(angle)*84);g.stroke();
   }
   g.font='bold 39px monospace';g.fillStyle='#f0eee1';
   g.fillText(x===105?kmh:(a*4).toFixed(1),x,109);
   g.font='17px monospace';g.fillStyle='#b3cfc3';g.fillText(x===105?'km/h':'×1000',x,137);
  }
  g.fillStyle='#a6dbc6';g.font='bold 51px monospace';g.fillText(gear,256,105);
  this.cluster.material.map.needsUpdate=true;
  this.nav.material.map.needsUpdate=true;
 }
 // Called by StreetLife. A station is an ordinary, occupied pool vehicle
 // at rest on a left-side kerb, not a duplicate spawned on pressing E.
 addStops(cars,x,z){
  for(const r of this.stations){
   if(r.claimed)continue;
   r.object.visible=false;
   const distance=(x-r.x)**2+(z-r.z)**2;
   if(distance<102*102&&this.ready(r.x,r.z))cars.push({x:r.x,z:r.z,yaw:r.yaw-Math.PI,r,object:r.object,distance});
  }
 }
 attachNPC(p){
  const car=p.object,prior=car.getObjectByName('cab-driver');
  if(prior&&prior.userData.style!==p.r.style)car.remove(prior);
  const d=prior?.userData.style===p.r.style?prior:newDriver(this.life,p.r.style);
  if(d!==prior){d.userData.style=p.r.style;setDriver(d,{x:.37,z:.021,yaw:0},1);car.add(d);}
  d.visible=p.distance<36*36;
 }
 trafficClear(x,z,yaw){
  const a={x,z,yaw};
  for(const p of this.owned)if(!bodyClear(a,p))return false;
  for(const q of this.stations)if(!q.claimed&&!bodyClear(a,q))return false;
  for(const d of this.drivers)if(near(a,d.x,d.z,.48))return false;
  if(this.landing&&near(a,this.landing.x,this.landing.z,.72))return false;
  return true;
 }
 speedLimit(p){
  if(!this.owned.length&&!this.stations.some(s=>Math.abs(s.x-p.x)<18&&Math.abs(s.z-p.z)<18))return 1;
  let rate=1;
  const yieldTo=q=>{
   if(dist2(q,p)>260)return;
   const {side,aft}=local(p,q.x,q.z);
   if(aft<=0)return;
   const sine=Math.abs(Math.sin(p.yaw-q.yaw));
   if(Math.abs(side)<2.12+1.3*sine)rate=Math.min(rate,clamp((aft-5.45)/7,0,1));
  };
  for(const q of this.owned)yieldTo(q);
  if(this.relations.hold)yieldTo(this.relations.hold.actor);
  for(const q of this.stations)if(!q.claimed)yieldTo(q);
  if(this.landing)yieldTo(this.landing);
  return rate;
 }
 // People approaching a parked car step around its flank. At a crossing
 // the car still yields to a pedestrian already in front of the bumper.
 giveWay(p){
  const avoid=q=>{
   if(dist2(q,p)>108)return;
   if(q===this.current&&this.phase==='driving'&&(q.speed!==0||this.relations.hold))return;
const {side,aft}=local(q,p.x,p.z);
   if(Math.abs(side)>1.98||Math.abs(aft)>9.5)return;
   const weight=1-smoothstep(Math.abs(aft),3.2,9.5);
   const desired=(side<0?-1:1)*(1.98-Math.abs(side))*weight;
   const n=offset(q,side+desired,aft);
   if(this.city.freeAt(n.x,n.z,.32)){p.x=n.x;p.z=n.z;}
  };
  for(const q of this.stations)if(!q.claimed)avoid(q);
  for(const q of this.owned)avoid(q);
 }
 pedestrianClear(x,z,pad=.45){
  if(this.landing&&(x-this.landing.x)**2+(z-this.landing.z)**2<1.17)return false;
  for(const q of this.owned)if(near(q,x,z,pad))return false;
  for(const d of this.drivers)if((d.x-x)**2+(d.z-z)**2<.63)return false;
  for(const q of this.stations)if(!q.claimed&&near(q,x,z,pad))return false;
  return true;
 }
 blocksFoot(x,z){
  if(!this.street())return false;
  const blocks=p=>near(p,x,z,.258)&&!near(p,this.state.x,this.state.z,.25);
  if(this.owned.some(blocks))return true;
  if(this.prefs.life&&this.life.traffic?.some(blocks))return true;
  return this.drivers.some(d=>(d.x-x)**2+(d.z-z)**2<.27&&dist2(this.state,d)>.265);
 }
 ready(x,z){
  return this.city.chunks.get(Math.floor(x/BLOCK)+','+Math.floor(z/BLOCK))?.level===1;
 }
 clear(x,z,radius){
  if(!this.ready(x,z)||!this.city.freeAt(x,z,radius)||this.blocked(x,z,this.city.streetBikes?.obstructions(x,z)??[],radius)||
   Math.abs(this.city.heightAt(x,z))>.085||this.bridgeClear&&!this.bridgeClear(x,z,radius,2.22))return false;
  for(const chunk of this.city.chunks.values()){
   if(Math.abs((chunk.cx+.5)*BLOCK-x)>BLOCK/2+3||Math.abs((chunk.cz+.5)*BLOCK-z)>BLOCK/2+3)continue;
   if(this.blocked(x,z,chunk.extras,radius))return false;
  }
  return true;
 }
 onRoad(x,z){
  const key=roadKey(x,z);
  if(this.cell!==key||this.roadsGenerated!==this.city.stats.generated){
   const cx=Math.floor(x/22)*22,cz=Math.floor(z/22)*22;
   this.cell=key;this.roadsGenerated=this.city.stats.generated;
   this.roads=this.city.mapRoads.filter(r=>r.minX<cx+32&&r.maxX>cx-10&&r.minZ<cz+32&&r.maxZ>cz-10&&vehicleRoad(r));
  }
  return this.roads.some(r=>covers(r,x,z));
 }
 land(q,self){
  if(!this.clear(q.x,q.z,.365))return false;
  if(this.owned.some(p=>p!==self&&near(p,q.x,q.z,.43))||
   this.drivers.some(d=>dist2(d,q)<.585))return false;
  if(this.prefs.life){
   if(this.life.traffic?.some(p=>p.r!==self.r&&near(p,q.x,q.z,.49)))return false;
   if(this.life.walkers?.some(p=>dist2(p,q)<.57))return false;
  }
  return true;
 }
 flank(p,side){
  // Sweep the full door arc and the eventual footsteps. No rear-door,
  // over-the-roof or teleport fallback when the kerb isn't free.
  for(const width of [1.21,1.69]){
   for(const aft of [-.655,.035])if(!this.land(offset(p,side*width,aft),p))return null;
  }
  const foot=offset(p,side*1.82,.09);
  return this.land(foot,p)?{...foot,side,yaw:p.yaw}:null;
 }
 obstacle(a){
  // Three overlapping discs cover the corners of an oriented 4.22×1.92 m
  // car. The fixed substep is <=20 ms, with no partial movement on failure.
  for(const rear of along){
   const q=offset(a,0,rear);
   if(!this.ready(q.x,q.z))return '街区加载中';
   if(!this.onRoad(q.x,q.z))return '已到路缘';
   if(!this.clear(q.x,q.z,1.198))return '前方有障碍';
  }
  if(this.drivers.some(d=>near(a,d.x,d.z,.465)))return '礼让行人';
  if(this.prefs.life){
   if(this.life.walkers?.some(d=>near(a,d.x,d.z,.465)))return '礼让行人';
   if(this.life.traffic?.some(p=>p.r!==a.r&&!bodyClear(a,p)))return '礼让车辆';
   if(this.stations.some(s=>s!==a.r&&!s.claimed&&!bodyClear(a,s)))return '路边有车';
  }
  return this.owned.some(q=>q.r!==a.r&&!bodyClear(a,q))?'路边有车':'';
 }
 candidate(){
  if(!this.street()||this.active)return null;
  const state=this.state;
  let result=null,best=11;
  const consider=(p,npc)=>{
   if(!p.object?.visible||npc&&(!p.r.station&&p.r.speed*p.r.flow>.86||p.r.claimed))return;
   const d=dist2(p,state);if(d>=best)return;
   const pose=npc?{...p,yaw:p.object.rotation.y}:p;
   const rel=local(pose,state.x,state.z),side=Math.sign(rel.side);
   if(Math.abs(rel.side)<1.04||Math.abs(rel.side)>2.87||rel.aft< -1.93||rel.aft>1.63)return;
   if((state.x-p.x)*Math.sin(state.yaw)+(state.z-p.z)*Math.cos(state.yaw)<.11*Math.sqrt(d))return;
   if(this.obstacle(pose)||!this.flank(pose,side))return;
   const goal=offset(pose,side*1.44,.02);
   for(let i=1;i<=4;i++){
    if(!this.clear(blend(state.x,goal.x,i*.25),blend(state.z,goal.z,i*.25),.291))return;
   }
   const egress=npc?this.driverExit(pose,side):null;
   if(npc&&!egress)return;
   best=d;result={p:pose,npc,side,egress};
  };
  for(const p of this.owned)consider(p,false);
  if(this.prefs.life)for(const p of this.life.traffic??[])consider(p,true);
  return result;
 }
 driverExit(p,side){
  for(const s of [1,-1]){
   const origin=this.flank(p,s);if(!origin)continue;
   for(const end of [1.38,-1.76]){
    const dest=offset(p,s*1.935,end);
    if(s===side&&dist2(dest,this.state)<.81)continue;
    if(!this.land(dest,p)||!this.land(offset(p,s*1.88,end*.5),p))continue;
    return {side:s,origin,dest};
   }
  }
  return null;
 }
 prompt(){
  if(this.active){
   if(this.phase!=='driving')return '';
   if(this.relations.hold)return this.relations.prompt;
return Math.abs(this.current.speed)<.075?'下车':'刹停后下车';
  }
  const pick=this.candidate();
  return pick?(pick.npc?'夺车 · 坐进驾驶座':'上车 · 继续驾驶'):'';
 }

 take({p,npc,side,egress}){
  const s=this.state;
  this.guide.end();this.rooms.cancel();this.clearMotion();
  this.side=side;this.transition=0;this.trip=0;
  this.phase='boarding';this.view='seat';
  this.entry={x:s.x,z:s.z,yaw:s.yaw,pitch:s.pitch,h:1.82};
  this.warning='';this.warned=0;
  if(npc){
   // Detach the exact visible mesh and its route, then refill just the
   // vacated pool slot. No late re-assignment when distance sorting changes.
   this.life.claim(p);
   p.speed=0;p.steer=0;this.scene.add(p.object);
   const d=p.object.getObjectByName('cab-driver');
   const position=offset(p,.37,.021);
   this.scene.add(d);d.visible=true;
   const driver={...position,yaw:p.yaw,mesh:d,car:p,id:p.r.id,age:0,
    begin:position,...egress,startYaw:p.yaw};
   this.actor=driver;this.drivers.push(driver);
   this.owned.push(p);
   this.prune();
   const brakes=p.brakes=new THREE.Group();
   for(const sign of [-1,1]){
    const lamp=new THREE.Mesh(brakeShape,brakeMat);lamp.position.set(.57*sign,.714,2.108);brakes.add(lamp);
   }
   brakes.visible=false;p.object.add(brakes);
   this.ambience.note(394,261,.041,.21);
  }else this.actor=null;
  this.current=p;this.city.driving=true;this.instruments(p);
  if(!this.playerAvatar){
   this.playerAvatar=newDriver(this.life,3);this.playerAvatar.name='seated-player';
   setDriver(this.playerAvatar,{x:.37,z:.021,yaw:0},1);
  }
  this.playerAvatar.visible=false;p.object.add(this.playerAvatar);
  this.landing=offset(p,side*1.7,.03);
  this.cue(false);this.hud();
 }
 prune(){
  if(this.owned.length<=5)return;
  const i=this.owned.findIndex(p=>!p.r.station&&dist2(this.state,p)>60*60);
  if(i<0)return;
  const [old]=this.owned.splice(i,1);
  this.scene.remove(old.object);old.r.claimed=false;
  this.drivers=this.drivers.filter(d=>{
   if(d.car!==old)return true;this.scene.remove(d.mesh);return false;
  });
 }
 cue(close){
  const a=this.ambience;
  if(close){a.burst(a.noise,340,.29,.16,0,.22);a.note(142,64,.064,.122,.01);}
  else {a.burst(a.noise,1740,.086,.103);a.burst(a.noise,870,.12,.133,.071);}
 }
 tell(message,seconds=1.1){this.warning=message;this.warned=seconds;}
 use(){
  if(!this.active){
   const pick=this.candidate();
   if(!pick)return false;
   this.take(pick);return true;
  }
  if(this.phase!=='driving')return true;
  if(this.relations.use())return true;
const p=this.current;
  if(Math.abs(p.speed)>=.075){this.tell('请先刹停');return true;}
  const spot=this.flank(p,1)??this.flank(p,-1);
  if(!spot){this.tell(p.serviceHold?'两侧受阻，可从地图离开':'两侧受阻，请换个位置',2.1);return true;}
  this.clearMotion();this.transition=0;p.speed=0;
  this.view='seat';this.phase='leaving';this.side=spot.side;this.landing=spot;
  this.entry={...spot,h:1.82,yaw:p.yaw+spot.side*Math.PI/2,pitch:-.29};
  this.cue(false);
  return true;
 }
 switchView(){
  if(this.phase!=='driving')return;
  this.view=this.view==='seat'?'follow':'seat';
  this.state.yaw=this.current.yaw;this.state.pitch=this.view==='seat'?-.104:-.132;
  this.hud();
 }
 door(side,fraction){
  const mesh=this.current.object.getObjectByName(side>0?'right-door':'left-door');
  mesh.rotation.y=side*1.12*fraction;
 }
 clearForJump(){
  if(!this.current)return;
  const p=this.current;p.speed=0;p.steer=0;p.brakes.visible=false;
  this.relations.reset();p.serviceHold=false;
  if(this.actor){
   const d=this.actor;
   d.x=d.dest.x;d.z=d.dest.z;d.yaw=p.yaw+d.side*1.46;
   setDriver(d.mesh,d,0);
  }
  this.door(1,0);this.door(-1,0);
  p.object.remove(this.cluster,this.nav,this.playerAvatar);
  this.actor=this.current=this.landing=null;this.phase='foot';
  this.city.driving=false;
  this.clearMotion();this.hud();
 }
 animateDoor(dt){
  const p=this.current,s=this.state,out=this.phase==='leaving',entry=this.entry;
  const k=(this.transition+=dt),length=this.actor?2.28:1.43,
    phase=clamp(k/length,0,1),open=smoothstep(phase,0,.235)*(1-smoothstep(phase,.785,1));
  if(this.actor){
   const d=this.actor;
   const leg=smoothstep(phase,.162,.436),walk=smoothstep(phase,.352,.722);
   d.x=blend(blend(d.begin.x,d.origin.x,leg),d.dest.x,walk);
   d.z=blend(blend(d.begin.z,d.origin.z,leg),d.dest.z,walk);
   d.yaw=d.startYaw-d.side*1.55*leg+d.side*2.97*walk;
   setDriver(d.mesh,d,1-leg);
   d.mesh.position.y+=Math.abs(Math.sin(walk*6.28))*.054;
   d.mesh.rotation.z=d.side*.176*Math.sin(leg*Math.PI);
   this.door(d.side,open*(d.side===this.side?1:1-smoothstep(phase,.58,.79)));
  }
  const t=this.actor?smoothstep(phase,.44,.856):smoothstep(phase,.145,.819),f=out?1-t:t;
  const flex=this.actor&&this.actor.side!==this.side?smoothstep(phase,.27,.477):1;
  this.door(this.side,open*flex);
  const reach=smoothstep(f,0,.46),seat=smoothstep(f,.37,1);
  const nearDoor=offset(p,this.side*1.48,.061),eye=offset(p,.366,.042);
  const legYaw=p.yaw+this.side*Math.PI/2;
  const face=entry.yaw+yawDelta(legYaw,entry.yaw)*reach;
  s.x=blend(blend(entry.x,nearDoor.x,reach),eye.x,seat);
  s.z=blend(blend(entry.z,nearDoor.z,reach),eye.z,seat);
  s.yaw=face+yawDelta(p.yaw,face)*seat;
  s.pitch=blend(blend(entry.pitch,-.36,reach),-.104,seat);
  this.eyeHeight=blend(1.82,1.268,smoothstep(f,.03,.64))-.121*Math.sin(seat*Math.PI);
  if(phase<1)return;
  this.cue(true);
  if(out){
   // Reserve both the parking space and exit until the final frame.
   if(!this.land(this.landing,p)){
    this.phase='boarding';this.transition=0;this.tell('有人经过，请稍后再试',2.7);return;
   }
   this.clearForJump();
  }else{
   this.phase='driving';this.actor=this.landing=null;
   s.x=p.x;s.z=p.z;s.yaw=p.yaw;s.pitch=-.104;
   this.reverseDelay=0;this.steerClock=0;
   this.ambience.note(62,119,.034,.345);
  }
  this.hud();
 }
 step(dt){
  if(!this.current)return;
  this.warned-=dt;
  if(this.phase!=='driving'){this.animateDoor(dt);return;}
  const {keys,stick,state:s,current:p}=this;
  const pressed=(a,b)=>keys.has(a)||keys.has(b)?1:0;
  const forward=clamp(pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')-stick.y,-1,1);
  if(this.relations.immobilized(p,forward))return;
const right=clamp(pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')+stick.x,-1,1);
  const brake=keys.has('Space')||s.run;
  let v=p.speed;
  const throttle=Math.abs(forward)>.075;
  const opposite=throttle&&forward*v<0;
  if(!throttle||brake)this.reverseDelay=0;
  if(brake||opposite||!throttle||this.reverseDelay>0){
   if(opposite)this.reverseDelay=.235;
   else this.reverseDelay=Math.max(0,this.reverseDelay-dt);
   v=Math.sign(v)*Math.max(0,Math.abs(v)-dt*(brake?11.6:opposite?8.25:2.47));
  }else v=cityPace(v,forward,dt,this.prefs.time==='rain');
  p.steer=damp(p.steer,Math.abs(right)>.07?right:0,8.6,dt);
  p.brakes.visible=brake||opposite;
  if(Math.abs(v)<.0001){p.speed=0;return;}
  const length=dt*v,angle=-length*p.steer*.272/(1+.156*Math.abs(v));
  const point=offset({x:p.x,z:p.z,yaw:p.yaw+angle*.5},0,-length);
  const pose={...point,r:p.r,yaw:p.yaw+angle};
  const obstruction=this.obstacle(pose);
  if(obstruction==='礼让行人'&&this.relations.contact(pose,near))return;
if(obstruction){this.tell(obstruction);p.speed=0;p.brakes.visible=true;return;}
  this.trip+=Math.abs(length);p.speed=v;p.yaw=pose.yaw;
  s.yaw+=angle;s.x=p.x=point.x;s.z=p.z=point.z;
  p.object.position.set(s.x,.015,s.z);p.object.rotation.y=p.yaw;
 }
 frame(camera,dt){
  for(const q of this.owned)q.object.visible=this.vehicleVisible(q);
  for(const d of this.drivers){
   d.mesh.visible=!this.city.active&&!this.city.deck&&dist2(this.state,d)<55*55;
   if(d!==this.actor&&d.mesh.visible&&d.age<4){
    d.age+=dt;
    d.yaw+=yawDelta(Math.atan2(d.x-d.car.x,d.z-d.car.z),d.yaw)*Math.min(1,dt*4);
    setDriver(d.mesh,d,0);
    d.mesh.rotation.z=.073*Math.sin(5.2*d.age)*Math.max(0,1-.25*d.age);
   }
  }
  if(!this.current){this.life.engine=null;return;}
  const {state:s,current:p}=this;
  this.playerAvatar.visible=false;
  if(this.phase!=='driving')camera.position.y=this.eyeHeight??1.82;
  else{
   this.life.engine={speed:p.speed,yaw:p.yaw,x:p.x,z:p.z,distance:0};
   let dist=0;
   if(this.view==='follow'){
    // Retract the chase camera before a wall or low span, and use the
    // cockpit in confined lanes rather than showing the inside of a wall.
    for(let a=.55;a<=6.22;a+=.35){
     const q=offset(s,0,a);
     if(!this.clear(q.x,q.z,.21)||this.bridgeClear&&!this.bridgeClear(q.x,q.z,.23,1.6+a*.314))break;
     dist=a;
    }
   }
   if(dist>=3.12){
    this.playerAvatar.visible=true;
    const rear=offset(s,0,dist);
    camera.position.set(rear.x,1.49+dist*.314,rear.z);
    camera.rotation.x=clamp(s.pitch-.142,-1.14,.81);
   }else{
    const eye=offset(p,.366,.042);
    camera.position.set(eye.x,1.268,eye.z);
    camera.rotation.x=clamp(s.pitch,-.69,.45);
   }
  }
 }
 draw(c,pos,scale){
  if(this.city.active||this.city.deck||this.city.ride||this.city.walksElevated)return;
  if(this.prefs.life)for(const p of this.stations){
   if(!p.claimed)curbMarker(c,(p.x-pos.x)*scale,(p.z-pos.z)*scale,'#b26b28');
  }
  for(const p of this.owned)if(p!==this.current)curbMarker(c,(p.x-pos.x)*scale,(p.z-pos.z)*scale,'#1c6c67');
 }
 hud(){
  const drive=this.active;
  if(this.lastHud!==drive){
   document.body.classList.toggle('in-drive',drive);
   $('drive-hud').hidden=!drive;
   $('touch-run').textContent=drive?'刹车':'快走';
   $('joystick').setAttribute('aria-label',drive?'油门、倒车及转向':'移动摇杆');
   this.lastHud=drive;
  }
  if(!drive)return;
  const v=this.current.speed,kmh=Math.round(Math.abs(v)*3.6);
  $('drive-gear').textContent=v<-.05?'R':v>.05?'D':'P';
  this.gauges(kmh,$('drive-gear').textContent);
  $('drive-speed').textContent=String(kmh).padStart(2,'0');
  $('drive-angle').textContent=(this.touch?'':'V · ')+(this.view==='seat'?'跟车':'座舱');
  $('drive-angle').disabled=this.phase!=='driving';
  $('drive-info').textContent=this.phase==='boarding'?(this.actor?'司机惊讶地让开了':'坐进驾驶座…'):
   this.phase==='leaving'?'打开车门…':this.current.serviceHold?(this.warned>0?this.warning:'行程中止 · 请下车'):this.relations.status|| (this.warned>0?this.warning:
   Math.round(this.trip)+' m · 靠左行驶');
 }
 get stats(){
  const p=this.current,summary=q=>({id:q.r.id,x:q.x,z:q.z,yaw:q.yaw,mesh:q.object?.uuid,
    speed:q.speed??q.r.speed*q.r.flow,station:!!q.r.station});
  return {relations:this.relations.stats,phase:this.phase,view:this.view,trip:this.trip,warning:this.warned>0?this.warning:'',
   car:p?summary(p):null,parked:this.owned.filter(q=>q!==p).map(summary),
   moving:(this.life.traffic??[]).filter(q=>!q.r.claimed).map(q=>({...summary(q),yaw:q.object.rotation.y})),
   walkers:(this.life.walkers??[]).map(q=>[q.x,q.z]),
   drivers:this.drivers.map(q=>({id:q.id,x:q.x,z:q.z,visible:q.mesh.visible})),
   door:p?Math.abs(p.object.getObjectByName(this.side>0?'right-door':'left-door').rotation.y):0};
 }
}

