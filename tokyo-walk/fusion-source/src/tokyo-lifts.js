import {liftCar} from 'city/rise-floor';
import {release} from 'city/world';
// Names, functions and storeys in the public interior simulation are invented.
// Only the selected room is allocated. Lift choices never mutate source buildings.
const labels={
 hotel:['接待大堂','前台 · 休息区 · 客房'],
 office:['设计事务所','开放办公区 · 会议室'],
 gallery:['小型美术馆','主展厅 · 雕塑展厅'],
 restaurant:['街景餐厅','用餐区 · 后厨'],
 library:['城市书房','阅览室 · 藏书室'],
 store:['精选商店','卖场 · 仓库']
};
export const MIXED=new Map([
 ['osm-852000385',['hotel','store','restaurant','gallery','library','office']],
 ['osm-145495557',['office','gallery','library','restaurant','store']],
 ['osm-137626285',['office','store','library','restaurant','gallery']],
 ['osm-55897085',['store','gallery','library','restaurant']]
]);
const $=id=>document.getElementById(id);
export class PublicLift{
 constructor(api){
  Object.assign(this,api);
   $('lift-cancel').onclick=()=>{if(!this.trip)this.resume();};
   const status=document.createElement('div');
   status.id='ride-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
   $('lift-panel').append(status);
   const css=document.createElement('style');
   css.textContent='#storeys{max-height:min(50vh,510px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;position:relative}'+
    '#storeys button{min-width:0}#storeys strong,#storeys small{white-space:normal}'+
    '#ride-status{display:none}#lift-panel[data-travelling]{background:transparent;backdrop-filter:none}'+
    '#lift-panel[data-travelling] .paper{display:none}#lift-panel[data-travelling] #ride-status{display:block;position:absolute;bottom:max(14vh,40px);border:1px solid #cfc3a491;border-radius:24px;letter-spacing:.06em;font-weight:600;color:#f4f1e2;background:#182923dc;padding:10px 21px}';
   document.head.append(css);
   window.addEventListener('pagehide',()=>{
     if(!this.trip)return;
     this.finishRide(false);this.state.running=false;this.state.modal=null;
     $('lift-panel').classList.add('hidden');$('pause').classList.remove('hidden');
   });

 }
 open(){
  const city=this.city,b=city.active;
  if(!b?.directory||!this.state.running)return;
  this.rooms.cancel();this.guide.interrupt();this.openModal('lift-panel');
  $('lift-location').textContent=b.name;
   $('lift-current').textContent='当前 '+(city.floor+1)+'F'+(b.riseGrid?' / 共 '+b.storeys+' 层 · 游戏模拟，非现实开放说明':'');
  const list=$('storeys');list.replaceChildren();
  const append=(i,mark,title,sub)=>{
   const row=document.createElement('button');row.type='button';row.dataset.storey=String(i);
   const id=document.createElement('span'),name=document.createElement('strong'),caption=document.createElement('small');
   id.textContent=mark;name.textContent=title;caption.textContent=sub;
   const col=document.createElement('div');col.append(name,caption);
   const icon=document.createElement('i');icon.textContent=i===city.floor?'所在层':'→';
   row.append(id,col,icon);row.disabled=i===city.floor;
   row.onclick=()=>this.select(i);list.append(row);
  };
  for(const [i,kind] of b.directory.entries()){
    if(b.riseGrid){const q=b.riseGrid[i];append(i,(i+1)+'F',q.title,q.subtitle+' · '+q.base.toFixed(1)+' m');continue;}
    const [title,sub]=labels[kind];
   append(i,(i+1)+'F',title,(i===0?'街道出口 · ':'')+sub);
  }
  if(city.tower)append('sky','↑',city.tower.name,'模拟看台 · '+city.tower.height+' m');
   $('lift-panel').scrollTop=0;
   list.scrollTop=0;
   if(b.riseGrid&&city.floor>3)list.scrollTop=Math.max(0,list.children[city.floor].offsetTop-list.offsetTop-list.clientHeight*.4);
 }
 select(i){
  const {city,state}=this;
  if(state.modal!=='lift-panel'||!city.active?.directory)return;
  if(i==='sky'&&city.tower){this.goToDeck(city.tower.id);return;}
   if(city.active.riseGrid){this.begin(i);return;}
   const point=city.selectStorey(i);
  if(!point)return;
  this.teleport(point);this.resume();this.ambience.chime('lift');
 }
 begin(i){
   const {city,state}=this,p=city.passage;
   if(!p||p.trip||city.interaction(state.x,state.z)?.action!=='elevator')return false;
   const dest=city.prepareLanding(i);
   if(!dest){$('lift-current').textContent='请换一层 · 本层暂时无法安全停靠';return false;}
   const a={x:state.x,z:state.z,yaw:state.yaw,pitch:state.pitch},b=dest.landing;
   const source=city.floor,y0=city.insideBase(a.x,a.z)-p.frame.y;
   // Recessed tower shafts transfer inside the last podium level.
   // No diagonal through the sky, no intermediate room allocations.
   const grid=dest.b.riseGrid,spec=p.source.riseSpec;
   const transfer=!!grid[source].inset!==!!grid[i].inset;
   const legs=[];
   let duration=0;
   const segment=(from,to,side=false)=>{
      const d=side?Math.hypot(to.x-from.x,to.z-from.z):Math.abs(to.feet-from.feet);
      if(d<.001)return;
      const time=side?.45+d/10:.55+d/17;
      legs.push({from,to,side,start:duration,end:duration+time,time});
      duration+=time;
   };
   const here={...a,feet:y0};
   if(transfer){
      const across=grid[spec.podiumRows].feet;
      const left={...a,feet:across},right={...b,feet:across};
      segment(here,left);segment(left,right,true);segment(right,b);
   }else segment(here,b);
   const car=liftCar();
   const trip={p,dest,elapsed:0,source,duration,legs,car,a,b,feet:y0,stage:'close',current:source,arrived:false};
   p.trip=this.trip=trip;city.scene.add(car.shell);
   $('lift-panel').dataset.travelling='1';
   $('ride-status').textContent='关门 · 前往 '+(i+1)+'F';
   this.advance(0);return true;
 }
 advance(dt){
   const r=this.trip;if(!r||document.hidden)return;
   const {city,state}=this,{p,dest,a,b,source,car,duration}=r;
   if(city.passage!==p||p.disposed||city.active!==dest.b||state.modal!=='lift-panel'){
     this.finishRide(false);return;
   }
   const ease=v=>{const t=Math.min(1,Math.max(0,v));return t*t*(3-2*t);};
   const t=r.elapsed+=Math.max(0,Math.min(.1,dt)),shut=.48;
   const orient=ease(t/shut),travel=ease((t-shut)/duration),open=ease((t-shut-duration)/.5);
   const yawDelta=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
   state.yaw=a.yaw+yawDelta*orient;state.pitch=a.pitch+(b.pitch-a.pitch)*orient;
   const leg=r.legs.find(q=>t-shut<=q.end)??r.legs.at(-1);
   const {from,to,side}=leg,at=ease((t-shut-leg.start)/leg.time);
   state.x=from.x+(to.x-from.x)*at;state.z=from.z+(to.z-from.z)*at;
   r.feet=from.feet+(to.feet-from.feet)*at;
   const grid=dest.b.riseGrid;
   let now=source;
   if(dest.i>source){while(now<dest.i&&r.feet>=grid[now+1].feet-.001)now++;}
   else{while(now>dest.i&&r.feet<=grid[now-1].feet+.001)now--;}
   r.current=now;
   if(travel>=1&&!r.arrived){
     const accepted=city.arriveAtFloor(dest);
     if(!accepted){dest.owns=false;this.finishRide(false);return;}
     r.arrived=true;
     this.ambience.chime('lift');
   }
   const stage=r.arrived?'open':t<shut?'close':'travel';
   const notice=$('ride-status');
   const changing=stage==='travel'&&side;
   if(stage!==r.stage||r.last!==now||changing!==r.changing){
     r.stage=stage;r.last=now;r.changing=changing;
     notice.textContent=stage==='open'?'到达 '+(dest.i+1)+'F · 开门':stage==='close'?'关门 · 前往 '+(dest.i+1)+'F':
       changing?(now+1)+'F · 裙楼横向换乘':(dest.i>source?'↑ 上行  ':'↓ 下行  ')+(now+1)+'F / '+(dest.i+1)+'F';
   }
   car.update(state,r.feet+p.frame.y,1-orient+open,source,dest.i,now,changing);
   if(open===1)this.finishRide(true);
 }
 finishRide(resume){
   const r=this.trip;if(!r)return;
   this.trip=null;
   if(r.p.trip===r)r.p.trip=null;
   release(r.car.shell);
   if(!r.arrived){
     if(r.dest.owns)release(r.dest.layer.interior);
     if(this.city.passage===r.p&&this.city.active===r.dest.b)Object.assign(this.state,r.a);
   }
   delete $('lift-panel').dataset.travelling;
   $('ride-status').textContent='';
   if(resume){this.resume();this.updatePrompt?.();}
 }
 handle(e){
   if(this.trip){if(e.code==='Escape'&&this.trip.elapsed<.35)this.finishRide(true);e.preventDefault();return true;}
  if(this.state.modal!=='lift-panel')return false;
  if(e.code==='KeyE'){this.resume();return true;}
  if(e.code==='KeyV'&&this.city.tower){this.select('sky');return true;}
  if(/^(Digit|Numpad)[1-9]$/.test(e.code)){
   const n=+e.code.at(-1)-1;
   if(n!==this.city.floor)this.select(n);
   return true;
  }
  return false;
 }
}
