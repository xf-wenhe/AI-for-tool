import * as THREE from 'three';
import {roomGuests} from 'city/public-room-life';
const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const {smoothstep,lerp}=THREE.MathUtils;
const profiles=[1,3,4];
const stories={
 bench:['长椅上的人','你也在等天色变暗吗？从这里能看到店家一盏盏把招牌点亮。','我喜欢走没走过的小巷。车在街口，过了门廊就下车吧。','听，刚才那一班电车开走了。'],
 plaque:['街角长椅','木条被雨泡得发亮，扶手下面有一小块旧铜牌。','铜牌上刻着「给路上慢慢走的人」。'],
 drink:['自动贩卖机','咔哒。滚下来一罐焙茶，罐盖还温热。','这回是柚子汽水，银色拉环上挂着水珠。','一罐冰咖啡滑到挡板边，碰出很轻的一声。'],
 flower:['花店门前','扶正了一块手写花签。叶子背面藏着小小的花苞。','花箱边夹着一张纸条：「出门前浇过水了。」'],
 lamp:['街灯铭牌','铭牌边缘磨白了。仔细看，还能认出那行小字：「归途」。','灯杆上用粉笔画着小小的月牙。'],
 tree:['街树','风绕过树冠，叶影落在隔壁的玻璃上。','树皮上绕着一条褪色的编绳，好像很久没人来过。'],
 guest:['在这里歇脚的客人','你好。刚从楼下进来吗？我常来这里等朋友。','坐电梯时记得看楼层牌，同一栋楼里也有不同的风景。','慢慢逛吧。遇到喜欢的角落，可以拍下来。']
};
const labels={bench:'问候长椅上的人',plaque:'读长椅铭牌',drink:'取一罐饮品',flower:'看看花签',lamp:'看看灯柱铭牌',tree:'听听树叶',guest:'和客人打招呼'};
const keepsakes=['bench','drink','flower','tree','lamp'];
// Bend a copy of the existing commuter; the original skin remains shared by
// the street crowd, the driver, and the cycle rig. The bench seat is 47 cm.
function seated(source){
 const copy=source.clone(),pos=copy.attributes.position,joints=copy.attributes.joint;
 for(const k of ['stride','shelter','chatPose','dye'])copy.deleteAttribute(k);
 const satchel=source.userData.caseSpan;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),j=Math.abs(joints.getX(i));
  // Keep the entire case, its handle and the gripping hand rigid at seat
  // height. Only the left sleeve blends into the existing elbow pose.
  if(satchel&&joints.getX(i)===-2){
   if(i>=satchel[0]&&i<satchel[1]||y<=.98){
    pos.setXYZ(i,x+.010,y-.142,z+.118);
    continue;
   }
   if(y<1.37){
    // Bend the sleeve around a round elbow. Keep height increasing
    // through the turn, then taper the new profile into the shoulder.
    const elbow=smoothstep(y,.98,1.17),rise=smoothstep(y,1.17,1.37);
    const t=(y-.98)/.39,theta=.61*Math.sin(Math.PI*2*t);
    const radial=z-(.038*(1-t)-.041*Math.sin(Math.PI*t));
    pos.setXYZ(i,x+.010*(1-rise)-.013*Math.sin(Math.PI*t),
     y-.142-.101*elbow-.096*rise+radial*Math.sin(theta),
     z+.118-.070*elbow+(.083*smoothstep(y,.9,1.5)-.048)*rise+radial*(Math.cos(theta)-1));
    continue;
   }
  }
  if(j===1){
   const upper=smoothstep(y,.36,.565);
   pos.setXYZ(i,x,lerp(y*1.07,.523+(y-.51)*.133+z*.92,upper),lerp(z+.397,.9-y+.057*z,upper));
  }else{
   const cuff=j===2?1-smoothstep(y,.87,1.37):0;
   const hem=j===0?(1-smoothstep(y,.73,.95))*smoothstep(z,-.016,.108):0;
   pos.setXYZ(i,x,Math.max(.459,y-.339)+.123*cuff,z+.234*cuff+.105*hem+.083*smoothstep(y,.9,1.5));
  }
 }
 copy.computeVertexNormals();copy.computeBoundingSphere();return copy;
}
function atBench(p,n){
 const s=Math.sin(p.yaw),c=Math.cos(p.yaw),dx=n?.37:-.37;
 return {kind:'bench',seat:true,x:p.x+c*dx-s*.038,z:p.z-s*dx-c*.038,
   yaw:p.yaw+(n?-.34:.34),y:p.y,style:profiles[(p.seed+n)%3],marker:p};
}
export class CornerLife {
 constructor(deps){
  Object.assign(this,deps);
  this.group=new THREE.Group();this.group.name='Life · seats and visitors';this.scene.add(this.group);
  this.material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
  this.seats=new Map();this.pool=[];this.near=[];this.visits=new Map();this.collected=new Set();
  this.people=[];this.guests=[];this.clock=0;this.note=null;this.shown=0;
 }
 refresh(){
  const {city}=this;
  if(this.generation===city.stats.generated&&this.unloaded===city.unloaded&&this.count===city.chunks.size)return;
  this.generation=city.stats.generated;this.unloaded=city.unloaded;this.count=city.chunks.size;
  this.near=[];
  for(const c of city.chunks.values()){
   if(c.level!==1)continue;
   for(const box of c.extras){
    const tag=box.visit;if(!tag)continue;
    const p={...tag,box,seed:Math.abs(Math.round(tag.x*91+tag.z*47)),y:city.heightAt(tag.x,tag.z)+.015};
    if(p.kind==='bench')p.seats=[atBench(p,0),atBench(p,1)];
    this.near.push(p);
   }
  }
 }
 visible(p){
  const {city,state:s}=this;
  if(p.room){
    if(p.room!==city.active?.interior||p.floor!==city.floor||city.onIndoorStair||city.liftTransit)return false;
    const local=city.toRoom(s.x,s.z),list=city.active.roomColliders;
    for(let i=1;i<8;i++)if(this.blocked(lerp(local.x,p.lx,i/8),lerp(local.z,p.lz,i/8),list,.077))return false;
  }else{
    if(city.active||city.deck||city.ride||s.overpassY!==null)return false;
    if(p.kind==='drink'&&(s.x-p.x)*Math.sin(p.yaw)+(s.z-p.z)*Math.cos(p.yaw)<.25)return false;
    const list=city.collisions(s.x,s.z).filter(q=>q!==p.box);
    for(let i=1;i<8;i++)if(this.blocked(lerp(s.x,p.x,i/8),lerp(s.z,p.z,i/8),list,.074))return false;
  }
  return true;
 }
 get available(){
  return this.state.running&&!this.disabled()&&!this.talk.focus&&!this.city.ride&&!this.city.deck&&
   !this.city.liftTransit&&!this.city.onIndoorStair&&this.state.overpassY===null;
 }
 kind(p){
  return p.kind==='bench'&&!this.people.some(q=>q.marker===p)?'plaque':p.kind;
 }
 choose(){
  if(!this.available)return null;
  const s=this.state,candidates=this.city.active?this.people:this.near;
  const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw);
  let best=2.36**2,match=null;
  for(const p of candidates){
   const d=d2(s,p);
   if(d>=best||d<.24||(s.x-p.x)*sin+(s.z-p.z)*cos<Math.sqrt(d)*.58||!this.visible(p))continue;
   match=p;best=d;
  }
  return match;
 }
 prompt(){
  const p=this.choose();return p?labels[this.kind(p)]:'';
 }
 use(){
  const p=this.choose();if(!p)return false;
  const kind=this.kind(p),lines=stories[kind],step=this.visits.get(kind)||0;
  this.visits.set(kind,step+1);
  if(keepsakes.includes(p.kind))this.collected.add(p.kind);
  const done=this.collected.size>=4;
  const name=lines[0]+(kind==='guest'?' · '+(this.city.floor+1)+'F':done?' · 街角手记已集齐 '+this.collected.size+' 种':' · 街角手记 '+this.collected.size+'/4');
  const text=lines[1+step%(lines.length-1)];
  this.talk.show(name,text);this.note={p,text,until:this.clock+4.5};
  if(kind==='drink')this.ambience.note(472,167,.019,.149);
  else if(kind==='flower'||kind==='tree')this.ambience.note(634,769,.014,.207);
  return true;
 }
 put(p){
  const {life}=this;
  let geometry=life.poseGeometry(p.style);
  if(p.seat){
   if(!this.seats.has(p.style))this.seats.set(p.style,seated(geometry));
   geometry=this.seats.get(p.style);
  }
  let mesh=this.pool[this.shown];
  if(!mesh){
    mesh=new THREE.Mesh(geometry,this.material);mesh.receiveShadow=true;this.pool.push(mesh);this.group.add(mesh);
  }
  mesh.name=p.seat?'Resting · bench':'Visitor · floor '+(p.floor+1);
  mesh.geometry=geometry;mesh.visible=true;
  const t=this.clock*1.67+p.style*2.12;
  const nod=this.prefs.steady?0:Math.max(0,Math.sin(t))**5;
  const glance=this.prefs.steady?0:Math.sin(t*.42)*.054;
  mesh.position.set(p.x,p.y,p.z);
  mesh.rotation.set(nod*(p.seat?.032:.014),p.yaw+glance,0,'YXZ');
  this.shown++;this.people.push(p);
 }
 update(dt){
  this.clock+=dt;
  const {state,life,prefs,city}=this;
  if(this.note){
   const {p,until,text}=this.note;
   if(!this.available||this.clock>until||d2(state,p)>10||
      (p.room?p.room!==city.active?.interior:!!city.active)){
    if(!this.talk.focus&&this.talk.panel.querySelector('p')?.textContent===text)this.talk.panel.hidden=true;
    this.note=null;
   }
  }
  this.shown=0;this.people.length=0;
  const cap=prefs.quality==='low'?2:prefs.quality==='high'?5:4;
  const room=city.insidePhysical&&!city.onIndoorStair&&!city.liftTransit?city.active?.interior:null;
  if(room!==this.floorRoom||city.floor!==this.floor){
    this.floorRoom=room;this.floor=city.floor;
    this.guests=room?roomGuests(city,this.blocked):[];
  }
  if(room&&prefs.life){
    for(const p of this.guests){
      if(this.shown>=cap)break;
      if(d2(p,state)<.59**2)continue;
      this.put(p);
    }
  }else if(!city.active&&!city.deck&&!city.ride&&state.overpassY===null){
    this.refresh();
    if(prefs.life&&prefs.time!=='rain'){
      for(const p of this.near){
        if(!p.seats||d2(state,p)>29**2)continue;
        for(const seat of p.seats){
          if(this.shown===cap)break;
          if(d2(seat,state)<.62**2||life.walkers?.some(q=>d2(q,seat)<.73**2))continue;
          this.put(seat);
        }
        if(this.shown===cap)break;
      }
    }
  }
  for(let i=this.shown;i<this.pool.length;i++)this.pool[i].visible=false;
  this.group.visible=this.shown>0;
 }
 get stats(){
  return {visitors:this.people.map(({kind,style,x,y,z,yaw,floor,pair})=>({kind,style,x,y,z,yaw,floor,pair:!!pair})),pool:this.pool.length,
    paused:this.life.walkers?.filter(p=>p.loiter).length??0,journal:[...this.collected]};
 }
}
