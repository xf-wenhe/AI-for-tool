import * as THREE from 'three';
import {vehicleAt} from 'city/curb-fleet';

const TAU=Math.PI*2;
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const sq=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const pick=(a,i)=>a[i%a.length];
const people=['通勤的上班族','遛弯的附近居民','背着相机的路人','刚下班的店员','等朋友的年轻人','赶车的旅人'];
const greetings=[
 ['晚上这里的灯一盏一盏亮，很好看。','你好。沿这条街走，车声小下来就到了居民区。'],
 ['こんにちは。这里巷子多，慢一点走就不会错过街角。','您好。今天天气不错，适合走走。'],
 ['别着急走。这里的街从拐角看，会比正面好看。','你好。刚刚差点拍到漂亮的光。'],
 ['您好，路滑的话，绕开路口那些白线。','您好，店里忙完，终于能喘口气了。'],
 ['你好。我在等人，你也来这边散步吗？','こんにちは。过了车流最密的那条路就安静多了。'],
 ['你好。新宿这儿路口一拐就变样，别走急了。','你好，我只在这边待一会儿。']
];
const busy=[
 '不好意思，我得去赶车。','すみません，约的人已经到了，先走了。','我得回店里一趟。下回再打招呼。',
 '抱歉，前面还在等我呢。'
];
const callbacks=[
 '又遇见了。你找到要去的地方了吗？','你还在这片散步呀。有需要的话，我可以再指一下方向。',
 '刚才说的那个路口，往这边走就能看到。'
];
const bearings=['北','东北','东','东南','南','西南','西','西北'];

export class StreetTalk{
 constructor(args){
  Object.assign(this,args);
  this.panel=document.getElementById('street-conversation');
  this.focus=null;this.release=null;this.memory=new Map();
  this.marker=null;this.elapsed=0;
  this.life.conversation=this;
  this.vehicle.relations.connect(this);
 }
 get street(){
  const c=this.city;
  return this.state.running&&!this.disabled()&&!c.active&&!c.passage&&!c.deck&&!c.ride&&this.state.overpassY===null;
 }
 line(p){
  const s=this.state,list=this.city.collisions(s.x,s.z);
  for(let t=.166;t<1;t+=.166){
   const x=s.x+(p.x-s.x)*t,z=s.z+(p.z-s.z)*t;
   if(this.blocked(x,z,list,.165)||!this.vehicle.pedestrianClear(x,z,.25))return false;
  }
  return true;
 }
 canFace(p,d=.13){
  const s=this.state;
  const tx=p.x-s.x,tz=p.z-s.z,length=Math.hypot(tx,tz)||1;
  return (-tx*Math.sin(s.yaw)-tz*Math.cos(s.yaw))/length>d;
 }
 choose(){
  if(!this.street)return null;
  if(this.focus&&!this.focus.busy&&sq(this.state,this.focus)<3.1**2&&this.line(this.focus))
   return {p:this.focus,stage:this.focus.stage};
  if(this.focus)return null;
  let match=null,best=2.74**2;
  for(const p of this.life.walkers??[]){
   const d=sq(p,this.state),k=this.memory.get(p.r.id);
   if(p.incident||d<.45**2||d>=best||k?.next>this.elapsed||!this.canFace(p,.42)||!this.line(p))continue;
   match=p;best=d;
  }
  return match?{p:match,stage:'new'}:null;
 }
 prompt(choice){
  if(!choice||choice.stage==='done')return '';
  if(choice.stage==='dispute')return '道歉并让路';
return choice.stage==='new'?'和路人打招呼':choice.stage==='hello'?'问附近的路':'道谢';
 }
 show(actor,text){
  const title=this.panel.querySelector('strong'),message=this.panel.querySelector('p');
  if(title.textContent!==actor)title.textContent=actor;
  if(message.textContent!==text)message.textContent=text;
  this.panel.hidden=false;
 }
 hint(){
  const s=this.state;
  const near=this.bike.nearby(52)[0];
  if(near){
   this.marker={x:near.x,z:near.z,until:this.elapsed+26,kind:'bicycle'};
   return '最近的'+vehicleAt(near.id).name+'，往'+this.direction(near)+'走约 '+Math.max(4,Math.round(Math.sqrt(sq(s,near))/5)*5)+' 米。就在路边，我给你在小地图上标出来了。';
  }
  const entry=this.city.nearBuildings(s.x-62,s.z-62,s.x+62,s.z+62)
   .filter(b=>b.walkableDoor&&b.entry&&!b.entry.inaccessible&&['restaurant','store','library','gallery'].includes(b.type))
   .map(b=>({x:b.entry.doorX??b.entry.x,z:b.entry.doorZ??b.entry.z,name:b.name}))
   .sort((a,b)=>sq(s,a)-sq(s,b))[0];
  if(entry){
   this.marker={...entry,until:this.elapsed+26,kind:'store'};
   return '沿街朝'+this.direction(entry)+'走，'+entry.name+'的入口就在那边。我在小地图上给你做了标记。';
  }
  return '顺着眼前这条路走，到第一个大路口再看路牌。这里小巷子多，走小路容易绕回原地。';
 }
 direction(p){
  const t=Math.atan2(p.x-this.state.x,this.state.z-p.z);
  return bearings[(Math.round(t/(Math.PI/4))+8)%8];
 }
 use(choice){
  if(!choice)return false;
  if(choice.stage==='dispute')return this.vehicle.relations.apologize(this);
  if(choice.stage==='thanks'){
   this.show(this.focus.name,'不客气。慢慢逛，一路顺风。');
   this.focus.stage='done';this.focus.until=this.elapsed+1.65;
   return true;
  }
  if(choice.stage==='done')return true;
  if(choice.stage==='hello'){
   this.focus.stage='thanks';this.focus.until=this.elapsed+6.2;
   this.show(this.focus.name,this.hint());return true;
  }
  const p=choice.p,r=p.r;
  const earlier=this.memory.get(r.id),visits=Math.min(9,(earlier?.visits??0)+1),name=people[r.style];
  const hurry=r.id%7===3||this.prefs.time==='rain'&&r.id%5===1;
  this.focus={id:r.id,x:p.x,z:p.z,yaw:p.yaw,r,name,stage:'hello',
   busy:hurry,started:this.elapsed,until:this.elapsed+(hurry?2.35:5.1)};
  this.memory.delete(r.id);
  this.memory.set(r.id,{visits,next:this.elapsed+(hurry?9:5.4)});
  if(this.memory.size>64)this.memory.delete(this.memory.keys().next().value);
  const message=earlier?.upset?'上次你说话很冲。请别再对我大声嚷了。':hurry?pick(busy,r.id):visits>1?pick(callbacks,r.id):
    pick(greetings[r.style],Math.floor(r.id/7));
  this.show(name,message);
  this.vehicle.relations.heckle.hidden=!this.vehicle.relations.canConfront(this);return true;
 }
 cancel(){
  if(this.focus&&!this.focus.busy)this.release={...this.focus,until:this.elapsed+.72};
  this.vehicle.relations.heckle.hidden=true;
this.focus=null;this.panel.hidden=true;
 }
 tick(dt){
  this.elapsed+=dt;
  this.vehicle.relations.tick(dt,this);
  if(this.release&&this.release.until<=this.elapsed)this.release=null;
  if(this.focus&&(!this.street||this.focus.until<=this.elapsed||sq(this.focus,this.state)>3.64**2))
   this.cancel();
  else if(this.focus?.busy){
   const q=this.life.walkers?.find(p=>p.r.id===this.focus.id);
   if(q){this.focus.x=q.x;this.focus.z=q.z;}
  }
  if(this.marker?.until<=this.elapsed)this.marker=null;
 }
 pose(r,p,dt,length,visitorX,visitorZ){
  const f=this.focus;
  if(f&&!f.busy&&r.id===f.id){
   r.phase=(r.phase+length*2-r.speed*dt)%(length*2);
   const target=Math.atan2(visitorX-f.x,visitorZ-f.z);
   f.yaw+=delta(f.yaw,target)*Math.min(1,dt*7);
   p.x=f.x;p.z=f.z;p.yaw=f.yaw;
   p.chat=true;p.nod=Math.max(0,1-Math.abs(this.elapsed-f.started-.38)*3);
  }else if(this.release?.id===r.id){
   const a=this.release,t=THREE.MathUtils.smoothstep((a.until-this.elapsed)/.72,0,1);
   const nx=p.x+(a.x-p.x)*t,nz=p.z+(a.z-p.z)*t;
   if(this.city.freeAt(nx,nz,.28)){p.x=nx;p.z=nz;p.yaw+=delta(p.yaw,a.yaw)*t;}
  }
 }
 blocks(x,z){
  if(this.city.active||this.city.deck||this.city.ride||this.state.overpassY!==null)return false;
  for(const p of this.life.walkers??[]){
   const next=(x-p.x)**2+(z-p.z)**2;
   if(next<.47**2&&next+.0001<sq(p,this.state))return true;
  }
  return false;
 }
 draw(c,pos,scale,range){
  const p=this.marker;
  if(!p||sq(p,pos)>(range*.47)**2)return;
  const x=p.x*scale,z=p.z*scale;
  c.save();c.fillStyle='#b14d36';c.strokeStyle='#fff8e4';c.lineWidth=1.5;c.beginPath();
  c.moveTo(x,z-5);c.lineTo(x+5,z);c.lineTo(x,z+5);c.lineTo(x-5,z);c.closePath();c.fill();c.stroke();
  c.restore();
 }
 get stats(){
  return {focus:this.focus?{id:this.focus.id,x:this.focus.x,z:this.focus.z,yaw:this.focus.yaw,
   stage:this.focus.stage,busy:this.focus.busy,name:this.focus.name}:null,text:this.panel.querySelector('p').textContent,
   shown:!this.panel.hidden,marker:this.marker?{...this.marker}:null,
   walkers:(this.life.walkers??[]).map(p=>({id:p.r.id,style:p.r.style,x:p.x,z:p.z,yaw:p.yaw,stopped:!!(p.chat||p.still)}))};
 }
}

