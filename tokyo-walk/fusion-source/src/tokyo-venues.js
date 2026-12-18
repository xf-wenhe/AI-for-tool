import { venues, courtside } from 'city/venue-art';
import {VenueStage,inputSurface} from 'city/venue-inworld';
import {installCivicTour,paintCivic} from 'city/civic-tour';
import { NightTram } from 'city/venue-arcade';
import { CornerPool } from 'city/venue-pool';
import { RooftopTennis } from 'city/venue-tennis';

const $=id=>document.getElementById(id);
const STORE='tokyo-remaster-v1:tokyo-walk-venue-scores-v1';
const TYPES={arcade:NightTram,pool:CornerPool,tennis:RooftopTennis};
const desc={
 arcade:{title:'夜线邮车',goal:'60 秒送信 · 避开检修箱',memo:'← → 换轨 · 空格越过检修箱 · ↓ 短暂减速。手机可点轨道，或用下方按键。'},
 pool:{title:'九球练习',goal:'同桌电脑对手 · 先碰最小编号的球',memo:'鼠标/触控瞄准，按住放开出杆。← → 调角，空格蓄力。↓ 细调。合法进九号赢，犯规后在前半台摆白球。'},
 tennis:{title:'单打抢七',goal:'先到 7 分并领先 2 分 · 一对一练习',memo:'WASD / 方向键跑动，空格发球或挥拍。手机可点近端移动、点远端选落点，再点击球。'}
};
const actions={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',Space:'use',Enter:'use',KeyX:'use'};
const SQ=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const signalNote={
 jump:[384,611,.048,.155],point:[494,741,.044,.16],fault:[161,115,.05,.177],
 hit:[196,117,.029,.105],tap:[312,355,.023,.058],soft:[314,280,.022,.083],
 finish:[394,587,.053,.245]
};
const parse=()=>{
 try{
  const v=JSON.parse(localStorage.getItem(STORE)||'{}'),out={};
  for(const d of venues){
   const a=v[d.id];
   if(a&&Number.isFinite(a.best)&&Number.isFinite(a.plays)&&typeof a.last==='string')out[d.id]={
    best:Math.max(0,Math.min(999999,Math.trunc(a.best))),plays:Math.max(0,Math.min(999999,Math.trunc(a.plays))),last:a.last.slice(0,115)};
  }
  return out;
 }catch{return{};}
};
function field(node,text){if(node.textContent!==text)node.textContent=text;}
function pointTest(state,q,c=.38){
 const dx=q.x-state.x,dz=q.z-state.z,len=Math.hypot(dx,dz);
 return len<.15||(-dx*Math.sin(state.yaw)-dz*Math.cos(state.yaw))>len*c;
}
class LeisureInput{
 constructor(){
  this.buttons=new Map();this.edges=new Set();this.releases=new Set();this.pad=new Set();this.padFlags={};
 }
 held(k){return this.buttons.has(k);}
 edge(k){return this.edges.has(k);}
 release(k){return this.releases.has(k);}
 down(k,token){
  const a=this.buttons.get(k)??new Set();
  if(!a.size){this.edges.add(k);this.releases.delete(k);}
  a.add(token);this.buttons.set(k,a);
 }
 up(k,token){
  const a=this.buttons.get(k);if(!a)return;
  a.delete(token);if(!a.size){this.buttons.delete(k);this.releases.add(k);}
 }
 reset(){this.edges.clear();this.releases.clear();this.buttons.clear();this.pad.clear();}
 finish(){
  // An activation without a physical hold moves for one update only.
  if(this.buttons.size)for(const [k,sources] of this.buttons)if(sources.has('click'))this.up(k,'click');
  this.edges.clear();this.releases.clear();
 }
 poll(){
  let p;
  try{for(const g of navigator.getGamepads?.()??[])if(g?.connected){p=g;break;}}catch{}
  const next=new Set();
  if(p){
   const x=p.axes[0]||0,y=p.axes[1]||0;
   if(x<-.44||p.buttons[14]?.pressed)next.add('left');
   if(x>.44||p.buttons[15]?.pressed)next.add('right');
   if(y<-.44||p.buttons[12]?.pressed)next.add('up');
   if(y>.44||p.buttons[13]?.pressed)next.add('down');
   if(p.buttons[0]?.pressed||p.buttons[2]?.pressed)next.add('use');
  }
  for(const k of this.pad)if(!next.has(k))this.up(k,'pad');
  for(const k of next)if(!this.pad.has(k))this.down(k,'pad');
  this.pad=next;
  const start=!!p?.buttons?.[9]?.pressed,back=!!p?.buttons?.[1]?.pressed;
  const out={start:start&&!this.padFlags.start,back:back&&!this.padFlags.back,connected:!!p};
  this.padFlags={start,back};return out;
 }
}
export class StreetVenues{
 constructor(args){
  Object.assign(this,args);
  this.panel=$('venue-panel');this.canvas=inputSurface($('venue-screen'));this.stage=null;
  this.controls=new LeisureInput();this.session=null;this.records=parse();this.viewport='';
  for(const b of this.panel.querySelectorAll('[data-venue-key]')){
   const a=b.dataset.venueKey;
   b.addEventListener('click',e=>{
    if(e.detail!==0||e.button!==0||e.pointerType||e.sourceCapabilities?.firesTouchEvents||
       e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||b.disabled||!this.session||this.paused)return;
    const c=this.controls;
    if(c.held(a)||c.edge(a)||c.release(a))return;
    c.down(a,'click');
    if(a==='use')c.up(a,'click');
   });
   b.addEventListener('pointerdown',e=>{
    if(!this.session||this.paused)return;e.preventDefault();
    b.setPointerCapture(e.pointerId);this.controls.down(a,e.pointerId);
   });
   for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,e=>this.controls.up(a,e.pointerId));
  }
  this.pointer=null;
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel']){
   this.canvas.addEventListener(event,e=>this.pointerAt(e));
  }
  $('venue-exit').addEventListener('click',()=>this.close());
  $('venue-restart').addEventListener('click',()=>this.newRound(true));
  $('venue-pause').addEventListener('click',()=>this.togglePause());
  this.courtAvailable=!this.city.outerPlan(courtside.cx,courtside.cz).legacy;
  for(const d of venues){
   const e=document.createElement('button');e.className='place';e.dataset.venue=d.id;e.type='button';
   e.append(d.name);
   const protectedTile=d.role==='court'&&!this.courtAvailable;
   e.disabled=protectedTile;
   const small=document.createElement('small');small.textContent=protectedTile?'本街区按旧收藏保留原布局':d.sub;
   e.append(small);$('venue-places').append(e);
   e.onclick=()=>this.visit(d);
  }
  this.civicCatalogue=installCivicTour(this);
  window.addEventListener('blur',()=>this.freezeOnBlur());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.freezeOnBlur();});
 }
 get active(){return !!this.session;}
 nearSocket(){
  const {city,state:s}=this;
  if(!s.running||s.overpassY!==null||this.disabled()||city.deck||city.ride)return null;
  if(city.active){
   if(city.floor!==0||!city.insideSource)return null;
   const pads=city.active.interior?.userData.venueConsoles??[];
   for(const a of pads){
    const l=city.toStreet(city.active.x+a.x,city.active.z+a.z),b=city.toStreet(city.active.x+a.targetX,city.active.z+a.targetZ);
    if(SQ(l,s)>a.distance*a.distance||!pointTest(s,b))continue;
    const shapes=city.collisions(s.x,s.z);
    let clear=true;
    for(let i=1;i<=4;i++){
     const k=i/4;
     if(this.blocked(s.x+(l.x-s.x)*k,s.z+(l.z-s.z)*k,shapes,.228)){clear=false;break;}
    }
    if(clear)return venues.find(v=>v.id===a.id);
   }
   return null;
  }
  if(city.passage||!this.courtAvailable||!city.chunks.get(courtside.cx+','+courtside.cz)?.court)return null;
  const q={x:courtside.x,z:courtside.playZ};
  if(Math.abs(s.x-q.x)>.91||s.z>q.z+.94||s.z<q.z-1.28||
    !pointTest(s,{x:q.x,z:q.z-3},.42))return null;
  return venues[2];
 }
 visit(spec){
  if(spec.role==='court'&&!this.courtAvailable)return;
  this.guide.end();this.rooms.cancel();const {city}=this;
  let dest=null;
  if(spec.building){
   const b=city.catalog.find(q=>q.id===spec.building);
   if(b)dest=city.atBuilding(b);
  }else{
   city.leaveUpper();dest={x:courtside.x,z:courtside.entryZ,yaw:0,pitch:.025};
  }
  if(dest){this.teleport(dest);this.resume();}
 }
 open(spec){
  if(!spec||this.session)return false;
  this.guide.end();this.rooms.cancel();
  this.session={spec,game:null,saved:false,round:0};this.paused=false;
  this.openModal('venue-panel');
  this.viewport='';this.extrasClock=0;
  this.newRound(false);this.canvas.focus({preventScroll:true});
  return true;
 }
 newRound(explicit){
  if(!this.session||this.stage?.leaving)return;
  const a=this.session,d=desc[a.spec.id];
  const terminal=a.game?.status.terminal;
  if(explicit&&a.game&&!terminal&&!this.paused){
   this.paused=true;this.askRestart=true;this.controls.reset();
   this.setNotice();return;
  }
  this.recordResult(terminal);
  this.pointer=null;this.controls.reset();this.paused=false;this.askRestart=false;
  a.saved=false;a.round++;
  const playerSeed=[51,117,363,605,806][(a.round-1)%5];
  a.game=new TYPES[a.spec.id]({seed:playerSeed,signal:k=>this.signal(k)});
  field($('venue-kicker'),a.spec.name+' / TOKYO AFTER HOURS');
  field($('venue-title'),d.title);field($('venue-goal'),d.goal);field($('venue-memo'),d.memo);
  field($('venue-action'),a.spec.id==='arcade'?'抬升':a.spec.id==='pool'?'击球':'挥拍');
  this.panel.dataset.venueGame=a.spec.id;
  $('venue-direction').hidden=false;
  this.setNotice();this.layout();
  this.stage??=new VenueStage(this,a.spec.id);this.stage.draw(a.game,0);
  this.refresh();
 }
 pointerAt(e){
  const a=this.session;if(!a||this.stage?.leaving||this.paused)return;
  if(e.type==='pointerdown'){
   if(this.pointer!==null||e.button>0)return;
   e.preventDefault();this.pointer=e.pointerId;this.canvas.setPointerCapture(e.pointerId);
  }
  if(this.pointer!==null&&this.pointer!==e.pointerId)return;
  const b=this.canvas.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;
  const kind=e.type.slice(7);
  this.stage?.pointer(a.game,x,y,kind);
  if(e.type==='pointerup'||e.type==='pointercancel')this.pointer=null;
 }
 keydown(e){
  if(!this.session)return false;
  if(this.stage?.leaving){e.preventDefault();return true;}
  if(e.code==='Escape'){this.close();e.preventDefault();return true;}
  if(e.code==='Tab'){
   const cycle=[...this.panel.querySelectorAll('button:not(:disabled),#venue-screen')].filter(v=>v.getClientRects().length);
   const index=cycle.indexOf(document.activeElement),pick=e.shiftKey?(index<=0?cycle.length-1:index-1):(index>=cycle.length-1?0:index+1);
   cycle[pick]?.focus({preventScroll:true});e.preventDefault();return true;
  }
  if(e.code==='KeyP'){if(!e.repeat)this.togglePause();e.preventDefault();return true;}
  const button=['Space','Enter','NumpadEnter'].includes(e.code)&&e.target.closest?.('button');
  // Repeated native Enter must not also confirm a restart or undo a pause.
  if(button&&e.repeat&&e.code!=='Space'&&!e.isComposing&&!e.defaultPrevented&&
     !e.ctrlKey&&!e.metaKey&&!e.altKey&&!button.disabled&&
     this.panel.contains(button)&&(button.id==='venue-restart'||button.id==='venue-pause')){
   e.preventDefault();return true;
  }
  if(button&&(!this.panel.contains(button)||button.disabled||!button.dataset.venueKey))return true;
  const a=button?button.dataset.venueKey:actions[e.code];
  if(!a||e.ctrlKey||e.metaKey||e.altKey)return true;
  e.preventDefault();
  if(!e.repeat&&!this.paused)this.controls.down(a,e.code);
  return true;
 }
 keyup(e){
  if(!this.session)return false;
  // Tab can change focus before keyup. Release only this key's original token.
  for(const k of this.controls.buttons.keys())this.controls.up(k,e.code);
  return true;
 }
 signal(event){
  const tone=signalNote[event];
  if(tone)this.ambience.note(...tone);
 }
 freezeOnBlur(){if(this.session&&!this.paused&&!this.session.game.status.terminal)this.togglePause();}
 setNotice(){
  $('venue-notice').hidden=!this.paused;
  field($('venue-pause'),this.paused?'继续':'暂停');
  field($('venue-notice-text'),this.askRestart?'此局尚未结束。确认重开，或继续这局。':'已暂停 · 街上的位置不变');
  field($('venue-restart'),this.askRestart?'确认重开':'重新开始');
 }
 togglePause(){
  if(this.stage?.leaving)return;
  if(!this.session||this.session.game.status.terminal)return;
  this.paused=!this.paused;this.askRestart=false;this.controls.reset();this.pointer=null;
  this.session.game.resetInput?.();
  this.setNotice();
  if(!this.paused)this.canvas.focus({preventScroll:true});
 }
 layout(){
  const canvas=this.canvas,rect=canvas.getBoundingClientRect(),D=Math.min(1.45,devicePixelRatio||1);
  const w=Math.round(rect.width*D),h=Math.round(rect.height*D),token=w+'×'+h;
  if(!w||!h||this.viewport===token)return false;
  canvas.width=w;canvas.height=h;this.viewport=token;return true;
 }
 close(){
  if(!this.session)return;
  if(this.stage.leaving)return;
  if(!this.session.saved)this.recordResult(this.session.game.status.terminal);
  this.stage.leaving=true;this.panel.setAttribute('data-leaving','');this.controls.reset();this.pointer=null;
 }
 finishClose(){
  this.controls.reset();this.pointer=null;this.session=null;this.paused=false;
  this.panel.removeAttribute('data-leaving');
  this.stage?.dispose();this.stage=null;
  this.panel.classList.add('hidden');
  this.resume();this.returnFocus();
 }
 update(dt){
  const a=this.session;if(!a)return;
  const moving=this.stage.blend<1||this.stage.leaving;
  this.stage.advance(dt);
  if(this.stage.leaving){
   this.stage.draw(a.game,0);
   if(this.stage.blend===0)this.finishClose();
   return;
  }
  const pad=this.controls.poll();
  if(pad.back){this.close();return;}
  if(pad.start)this.togglePause();
  const layout=this.layout();
  if(!this.paused||layout||moving){
   if(!this.paused)a.game.update(dt,this.controls);
   this.stage.draw(a.game,this.paused?0:dt);
  }
  this.extrasClock+=dt;
  if(this.extrasClock>.095||layout){this.extrasClock=0;this.refresh(pad.connected);}
  this.controls.finish();
 }
 recordResult(terminal){
  const a=this.session;
  if(!terminal||a.saved)return;
  a.saved=true;
  const row=this.records[a.spec.id]??={best:0,plays:0,last:''};
  row.best=Math.max(row.best,terminal.score);row.plays++;row.last=terminal.summary;
  try{localStorage.setItem(STORE,JSON.stringify(this.records));}catch{}
 }
 refresh(pad=false){
  const a=this.session,d=a.game.status;
  this.recordResult(d.terminal);
  let info='';
  if(a.spec.id==='arcade')info=d.score+' 分 · '+Math.ceil(d.time)+' 秒 · '+d.life+' 次机会';
  if(a.spec.id==='pool')info=(d.turn?'邻桌':'你')+'出杆 · '+(d.phase==='charge'?'蓄力 '+Math.round(d.charge/.94*100)+'% · ':'')+(d.target===99?'终局':('目标 '+d.target+' 号'))+' · '+d.score.join('∶');
  if(a.spec.id==='tennis')info='你 '+d.score[0]+' : '+d.score[1]+' 邻场 · '+d.rally+' 拍';
  field($('venue-score'),info);
  field($('venue-message'),d.message);
  const r=this.records[a.spec.id],result=d.terminal?'结算：'+d.terminal.summary+'　':'';
  field($('venue-best'),result+(r?'本机最佳 '+r.best+' 分 · 已完成 '+r.plays+' 局':'本机尚无完整记录')+(pad?' ／ 手柄已连':''));
  $('venue-pause').disabled=!!d.terminal;
 }
 marker(g,pos,scale,range){paintCivic(g,pos,scale,range,this.city);this.civicNavigation.draw(g,pos,scale,range);
  for(const d of venues){
   const b=d.building?this.city.catalog.find(b=>b.id===d.building):this.courtAvailable?courtside:null;
   if(!b||Math.abs(b.x-pos.x)>range*.51||Math.abs(b.z-pos.z)>range*.51)continue;
   const x=b.x*scale,z=b.z*scale;g.strokeStyle='#ffffdc';g.fillStyle='#54735e';g.lineWidth=1.3;
   g.beginPath();g.roundRect(x-3.4,z-3.4,6.8,6.8,1.2);g.fill();g.stroke();
  }
 }
 get stats(){const a=this.session;return {active:a?.spec.id??null,worldAnchor:this.stage?.audit()??null,paused:!!this.paused,game:a?.game.status??null,
   records:JSON.parse(JSON.stringify(this.records)),
   sites:venues.map(v=>{
    if(v.building){
     const b=this.city.catalog.find(b=>b.id===v.building);
     return {id:v.id,building:v.building,door:!!b?.walkableDoor,entry:b?.entry,
      console:this.city.insideSource?.id===v.building?this.city.active?.interior?.userData.venueConsoles?.map(a=>({
       ...a,world:this.city.toStreet(this.city.active.x+a.x,this.city.active.z+a.z),
       target:this.city.toStreet(this.city.active.x+a.targetX,this.city.active.z+a.targetZ)
      })):null};
    }
    return {id:v.id,x:courtside.x,z:courtside.playZ,visitZ:courtside.entryZ};
   })};}
}

