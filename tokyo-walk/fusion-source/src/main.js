
import { overpassRoadClear } from 'city/tokyo-overpass';
import { RoomActions } from 'city/tokyo-home-actions';
import { CityDrive } from 'city/tokyo-drive';
import { StreetBikes } from 'city/tokyo-bike';
import { CornerLife } from 'city/curb-stories';
import { StreetTalk } from 'city/tokyo-people';
import { StreetVenues } from 'city/tokyo-venues';
import { syncInteriorTime } from 'city/interiors';
import { Foliage } from 'city/props';
import { precompileRooms } from 'city/world';
import { MouseLook, ImmersiveLook } from 'city/tokyo-mouse';
import { ViewLedger } from 'city/tokyo-pins';
import { PublicLift } from 'city/tokyo-lifts';
import { Screenings } from 'city/tokyo-cinema';
import { paintGardens, waterTime } from 'city/tokyo-gardens';
import { RailJourney, drawRails } from 'city/tokyo-railway';
import { createStreetReflection, primeStreet } from 'city/tokyo-streets';
import { DECKS } from 'city/tokyo-decks';
import { makeOverpass, overpassNear, overpassStep, overpassMaterialAt, overpassHeight, OVERPASS_NAME, paintOverpass } from 'city/tokyo-overpass';
import { updateHorizon } from 'city/tokyo-horizon';
import { AddressBook } from 'city/tokyo-address';
import { WalkSound } from 'city/tokyo-sound';
import { FrameBudget } from 'city/tokyo-budget';
import { StreetCamera } from 'city/tokyo-camera';
import { RoomGuide } from 'city/tokyo-floor';
import { WalkGuide } from 'city/tokyo-guides';
import * as THREE from 'three';
import { StreetLife } from 'city/tokyo-life';
import { createAtmosphere } from 'city/tokyo-weather';
import { City, BLOCK, NAMES, SPAWN } from 'city/tokyo-world';
import { Beach, releaseWaterMesh } from 'city/coast-view';
import { createWaterRetirement, canRetireWater, createWaterShaderLease, makeWaterProgramAdapter } from 'city/coast-shader-intent';
import { COAST, shoreline } from 'city/coast-core';

const $ = id => document.getElementById(id);
import {installSaveControls} from 'city/tokyo-save-panel';
const canvas = $('world');
installSaveControls();
const touch = matchMedia('(pointer: coarse)').matches;
let preferencesReady=false;
const stored = (() => { try { return JSON.parse(localStorage.getItem('tokyo-remaster-v1:tokyo-walk-settings') || '{}'); } catch { return {}; } })();
const prefs={
  life:stored?.life!==false,level:stored?.level,
  season:['summer','fall','spring'].includes(stored?.season)?stored.season:'summer',
  steady:typeof stored?.steady==='boolean'?stored.steady:matchMedia('(prefers-reduced-motion: reduce)').matches,
  fov:[58,68,78].includes(stored?.fov)?stored.fov:68,
  quality:['high','balanced','low'].includes(stored?.quality)?stored.quality:(touch?'low':'balanced'),
  mouseMode:['direct','drag','immersive'].includes(stored?.mouseMode)?stored.mouseMode:'immersive',
  sensitivity:Math.max(.3,Math.min(2,+stored?.sensitivity||1)),
  time:['afternoon','golden','blue','night','rain'].includes(stored?.time)?stored.time:'afternoon'
};
const state = {started:false,running:false,modal:null,drag:false,yaw:SPAWN.yaw,pitch:.12,x:SPAWN.x,z:SPAWN.z,walk:0,run:false,dragPointer:null,overpassY:null};
const keys = new Set(), stick={x:0,y:0};
const scene = new THREE.Scene();
const overpass=makeOverpass();overpass.visible=false;scene.add(overpass);
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'}); }
catch(error) { $('load-status').textContent='浏览器未启用 WebGL。请使用支持硬件加速的 Edge、Chrome 或 Firefox。'; throw error; }
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;
const camera=new THREE.PerspectiveCamera(prefs.fov,innerWidth/innerHeight,.08,580);
camera.rotation.order='YXZ';
const hemi=new THREE.HemisphereLight(0xe9f0ea,0x797469,2.05);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffefce,3.1);sun.position.set(-40,74,38);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-60;sun.shadow.camera.right=60;sun.shadow.camera.top=60;sun.shadow.camera.bottom=-60;sun.shadow.camera.near=1;sun.shadow.camera.far=210;sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;scene.add(sun,sun.target);
const insideLight=new THREE.PointLight(0xffedce,0,25,1.45);scene.add(insideLight);
const budget=new FrameBudget(renderer);
const weather=createAtmosphere(scene,renderer,sun,hemi);
const reflection=createStreetReflection(renderer,scene,camera,budget.compact);
const city=new City(scene);
const beach=new Beach(scene,weather.skyUniforms,reflection.coastUniforms);
let coastBudget=null, waterLease=null, waterPointer=false, waterContextEpoch=0;
const foliage=new Foliage(scene);
function setSeason(s){foliage.select(s);prefs.season=s;$('season-select').value=s;savePrefs();}
setSeason(prefs.season);
$('season-select').onchange=e=>setSeason(e.target.value);
$('steady').checked=prefs.steady;
$('steady').onchange=e=>{prefs.steady=e.target.checked;savePrefs();};
$('fov-select').value=String(prefs.fov);
$('fov-select').onchange=e=>{
  camera.fov=prefs.fov=+e.target.value;camera.updateProjectionMatrix();savePrefs();
};
const life=new StreetLife(scene,city.mapRoads,(x,z,r)=>city.freeAt(x,z,r));
$('city-life').checked=prefs.life;
$('city-life').addEventListener('change',e=>{prefs.life=e.target.checked;savePrefs();});

function savePrefs(){if(!preferencesReady)return;try{localStorage.setItem('tokyo-remaster-v1:tokyo-walk-settings',JSON.stringify(prefs));}catch{}}
function setQuality(q){resetWaterIntent();prefs.quality=q;budget.select(q);if(beach.active)coastBudget.select(q);renderer.shadowMap.enabled=q!=='low';sun.shadow.mapSize.set(q==='high'?2048:1024,q==='high'?2048:1024);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}city.radius=q==='low'?1:2;city.lastKey='';$('quality-select').value=q;savePrefs();}
function setTime(t){
  resetWaterIntent();prefs.time=t;syncInteriorTime(t);
  $('weather-time').textContent=weather.sync(t,prefs.quality);
  $('time-select').value=t;
  savePrefs();
}
setQuality(prefs.quality);setTime(prefs.time);$('sensitivity').value=prefs.sensitivity;
preferencesReady=true;

function clearMotion(){
  mouse.clear();keys.clear();stick.x=stick.y=0;state.run=false;
  stickId=lookId=null;$('joystick-knob').style.transform='';
}
function clearControls(){lockView.release();clearMotion();}
function focusWalk(id){
 if(!document.hidden&&document.hasFocus())$(id).focus({preventScroll:true});
}
function focusStartIfIdle(){
 if(!state.started&&!$('welcome').inert&&!$('welcome').classList.contains('hidden')&&document.activeElement===document.body)focusWalk('start-button');
}
function revealWalk(){
 $('loading').classList.add('hidden');$('welcome').inert=false;$('world-map-credit').inert=false;
 focusStartIfIdle();
}
function pauseDialogOpen(){
 return state.started&&!state.running&&!state.modal&&!$('pause').classList.contains('hidden');
}
window.addEventListener('focus',()=>{
 if(pauseDialogOpen()){
  if(!$('pause').contains(document.activeElement))focusWalk('resume-button');
 }else focusStartIfIdle();
});
window.addEventListener('keydown',event=>{
 if(event.code!=='Tab'||event.ctrlKey||event.altKey||event.metaKey||event.defaultPrevented||event.isComposing||!pauseDialogOpen()||document.hidden||!document.hasFocus())return;
 // This dialog has one control. Cycle in either direction without trapping browser shortcuts.
 event.preventDefault();focusWalk('resume-button');
});
function resume(){if(!state.started)return;resetWaterIntent();const fromPause=!$('pause').classList.contains('hidden');clearControls();state.running=true;ambience.sync();state.modal=null;for(const id of ['pause','map-panel','settings-panel','floor-panel','lift-panel','pins-panel','venue-panel'])$(id).classList.add('hidden');$('hud').inert=false;$('world-map-credit').inert=false;if(fromPause)focusWalk('world');}
function pause(){if(!state.started||state.modal)return;const wasShown=!$('pause').classList.contains('hidden');cinema.leave();photo.close();state.running=false;ambience.sync();clearControls();$('pause').classList.remove('hidden');$('hud').inert=true;$('world-map-credit').inert=true;if(!wasShown)focusWalk('resume-button');}
function openModal(id){if(!state.started)return;resetWaterIntent();cinema.leave();clearControls();state.modal=id;state.running=false;$('pins-panel').classList.toggle('hidden',id!=='pins-panel');$('lift-panel').classList.toggle('hidden',id!=='lift-panel');ambience.sync();keys.clear();$('pause').classList.add('hidden');$('map-panel').classList.toggle('hidden',id!=='map-panel');$('floor-panel').classList.toggle('hidden',id!=='floor-panel');$('settings-panel').classList.toggle('hidden',id!=='settings-panel');$(id).classList.remove('hidden');if(id==='map-panel'){guide.pane('rooms');addresses.reset();drawMap($('full-map'),255,true);}}
function startWalk(){state.started=true;$('welcome').classList.add('hidden');resume();}
$('start-button').addEventListener('click',()=>{startWalk();focusWalk('world');});
$('resume-button').addEventListener('click',resume);
$('map-toggle').addEventListener('click',()=>openModal('map-panel'));
$('settings-toggle').addEventListener('click',()=>openModal('settings-panel'));
$('map-close').addEventListener('click',resume);$('settings-close').addEventListener('click',resume);
$('quality-select').addEventListener('change',e=>{setQuality(e.target.value);setTime(prefs.time);precompileRooms(renderer,scene,camera);});
$('time-select').addEventListener('change',e=>setTime(e.target.value));
$('sensitivity').addEventListener('input',e=>{prefs.sensitivity=+e.target.value;savePrefs();});
// The entry/exit affordance must follow a map jump in the same event, not
// after up to 150 ms of accumulated simulation frames on a busy renderer.
function syncPrompt(){
 if(beach.active){
   const a=beach.status(state),x=state.x-COAST.x,z=state.z-COAST.z;
   const exit=a.mode==='sand'&&z>12&&Math.abs(x)<13;
   const hint=$('interaction'),msg=exit?'回到街区':a.mode==='swim'?'游泳中 · 朝沙滩即可上岸':a.mode==='wade'?'浅水区 · 继续向前游泳':'向海边走可入水';
   if(hint.dataset.prompt!==msg){
      hint.dataset.prompt=msg;hint.replaceChildren();
      if(exit){const k=document.createElement('kbd');k.textContent=touch?'互动':'E';hint.append(k,' '+msg);}else hint.append(msg);
      $('touch-interact').style.visibility=exit?'visible':'hidden';
   }
   return;
 }
 const dock=rail.boarding();
 let text='',walkOnly=false,leisure;
 const drive=bike.active?'':vehicle.prompt();
 if(bike.active)text=bike.prompt();
 else if(vehicle.active||drive)text=drive;
 else if(cinema.available())text='坐下观影 · '+(city.floor?'候鸟来信':'第一班车');
 else if(city.ride)text='';
 else if(state.overpassY!==null)text=bike.prompt(bike.choose());
 else if(dock!==null)text='搭乘观景列车 · '+(dock?'新宿站':'大久保南口')+'方向';
 else if((leisure=venues.nearSocket()))text=leisure.prompt;
 else if(city.insidePhysical&&(text=home.prompt())){}
 else{
   const a=city.interaction(state.x,state.z);
   text=a?.text??bike.prompt(bike.choose())??'';
   if(!text&&!a)text=talk.prompt(talk.choose())||corners.prompt();
   walkOnly=a?.action==='passage'||a?.action==='closed';
 }
 const hint=$('interaction');
 if(hint.dataset.prompt===text)return;
 hint.dataset.prompt=text;hint.replaceChildren();
 if(text&&walkOnly)hint.append(text);
 else if(text){const k=document.createElement('kbd');k.textContent=touch?'互动':'E';hint.append(k,' '+text);}
 $('touch-interact').style.visibility=text&&!walkOnly?'visible':'hidden';
}
function teleport(point){if(!point)return;resetWaterIntent();leaveBeach();beachJump.textContent='东京湾沙滩 · 快速到达';vehicle.clearForJump();bike.forJump();talk.cancel();cinema.leave();rail.end();rooms.cancel();state.x=point.x;state.z=point.z;state.overpassY=point.overpass===true&&!city.active&&!city.deck?overpassHeight(state.x,state.z):null;state.yaw=point.yaw??state.yaw;state.pitch=point.pitch??0;city.update(state.x,state.z,.1,state.yaw);state.walk=0;ambience.lastStep=0;mapClock=.16;syncPrompt();}
const guide=new WalkGuide({city,state,teleport,resume,openModal});
const rooms=new RoomGuide({city,state,guide,openModal,resume,blocked});
const addresses=new AddressBook({city,state,guide,resume,teleport,draw:()=>drawMap($('full-map'),255,true)});
document.querySelectorAll('[data-home-showcase]').forEach(button=>button.onclick=()=>{
 const place=city.catalog.find(b=>b.id===button.dataset.homeShowcase);
 if(place)addresses.select(place);
});
const ambience=new WalkSound({city,life,state,prefs,savePrefs,guide});
const photo=new StreetCamera({renderer,camera,world:scene,canvas,state,city,clearControls,stopWalking,onCapture:()=>ambience.chime('camera'),placeLabel:()=>beach.active?'东京湾沙滩 · 模拟岸线':null});
const cinema=new Screenings({city,state,camera,clearControls,stopWalking,ambience});
const lifts=new PublicLift({city,state,rooms,guide,openModal,resume,teleport,goToDeck,ambience,updatePrompt:syncPrompt});
const rail=new RailJourney({city,state,scene,teleport,resume,guide,rooms,ambience});
const pins=new ViewLedger({city,state,guide,rooms,rail,teleport,openModal,resume,blocked,setTime,setSeason,prefs,scene,camera,renderer,spawn:SPAWN});
const vehicle=new CityDrive({city,scene,life,state,stick,keys,prefs,guide,rooms,ambience,
 touch,blocked,resume,teleport,clearMotion,savePrefs,bridgeClear:overpassRoadClear});
const bike=new StreetBikes({city,scene,life,state,stick,keys,prefs,vehicle,touch,blocked,ambience,clearMotion,
 beforeMount:()=>{guide.end();rooms.cancel();talk.cancel();clearMotion();}});
const talk=new StreetTalk({city,life,state,vehicle,bike,prefs,blocked,disabled:()=>vehicle.active||bike.active||photo.active||!prefs.life});
vehicle.relations.sync=syncPrompt;
const corners=new CornerLife({scene,life,state,prefs,city,blocked,talk,ambience,
 disabled:()=>vehicle.active||bike.active||photo.active||cinema.playing||venues.active});
rail.beforeBoard=()=>{vehicle.clearForJump();bike.forJump();talk.cancel();};
const venues=new StreetVenues({scene,camera,renderer,city,state,reducedMotion:()=>prefs.steady,guide,rooms,ambience,blocked,openModal,resume,teleport,
 disabled:()=>vehicle.active||city.streetBikes?.active||photo.active||cinema.playing,returnFocus:()=>canvas.focus({preventScroll:true})});
const home=new RoomActions({city,state,prefs,stopWalking,resume,syncPrompt,
 available:()=>!photo.active&&!cinema.playing&&!lockView.waitingForBrowser&&!vehicle.active&&!bike.active&&!venues.active,
 suspend:()=>{resetWaterIntent();state.modal='fixture-panel';state.running=false;clearControls();ambience.sync();}
});
function stopWalking(){guide.interrupt();if(rooms.goal)rooms.cancel();}
// The observation rooms share the same world coordinates as their street doors.
function goToDeck(id){
  guide.end();
  const point=city.ascend(id);
  if(point){teleport(point);resume();ambience.chime('lift');}
}
function useTower(){
  if(!city.tower||!state.running)return;
  if(city.deck){teleport(city.descend());ambience.chime('lift');return;}
  goToDeck(city.tower.id);
}
$('tower-action').onclick=useTower;
for(const place of DECKS){
  const row=document.createElement('div');row.className='tower-row';
  const title=document.createElement('strong');title.textContent=place.name;
  const address=document.createElement('small');address.textContent=place.tower+' · '+place.height+' m';
  const info=document.createElement('div');info.append(title,address);
  const lift=document.createElement('button');lift.type='button';lift.className='walk-start';
  lift.textContent='上看台';lift.dataset.deck=place.code;
  lift.setAttribute('aria-label',place.name+'，上看台');
  lift.onclick=()=>goToDeck(place.id);
  const street=document.createElement('button');street.type='button';street.className='tower-street';
  street.textContent='楼下';street.dataset.ground=place.code;
  street.setAttribute('aria-label',place.tower+'，前往楼下入口');
  street.onclick=()=>{guide.end();teleport(city.towerEntrance(place.id));resume();};
  row.append(info,street,lift);$('tower-list').append(row);
}
function updateTower(){
  const button=$('tower-action'),place=city.tower;
  button.hidden=!place;
  if(place){
    const text=(touch?'':'V  ')+(city.deck?'电梯回一楼':'登上看台 · '+place.height+' m');
    if(button.textContent!==text)button.textContent=text;
  }
}

$('reset-position').addEventListener('click',()=>{guide.end();city.leaveUpper();teleport(SPAWN);resume();});
document.querySelectorAll('[data-destination]').forEach(button=>button.addEventListener('click',()=>{guide.end();teleport(city.destination(button.dataset.destination));resume();}));
document.querySelectorAll('[data-outer-view]').forEach(button=>button.addEventListener('click',()=>{
 const p=city.outerView(button.dataset.outerView);if(!p)return;
 guide.end();city.leaveUpper();teleport(p);resume();
}));
// Some accessibility keyboards deliver the requested letter with an empty physical code.
function codelessWalkShortcut(e){
 const k=e.key, code=k==='e'||k==='E'?'KeyE':k==='m'||k==='M'?'KeyM':'';
 if(!code||e.isTrusted!==true||e.defaultPrevented||!state.started||photo.active||document.hidden||!document.hasFocus())return '';
 const editing=node=>node?.isContentEditable||node?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="searchbox"],[role="combobox"]');
 return editing(e.target)||editing(document.activeElement)?'':code;
}
window.addEventListener('keydown',e=>{if(home.handleKey(e)||venues.keydown(e))return;if(e.isComposing||(e.target===$('pins-name')&&state.modal==='pins-panel'&&e.code!=='Escape')||(e.target===$('find-building')&&state.modal==='map-panel'&&e.code!=='Escape'))return;if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)&&state.running)e.preventDefault();if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;const walkCode=e.code===''?codelessWalkShortcut(e):e.code;if(lockView.waitingForBrowser&&!['Escape','KeyQ','KeyM','KeyO','KeyP','KeyB','KeyR','Tab'].includes(walkCode))return;if(lifts.handle(e)||cinema.handle(e))return;if(e.code==='KeyP'&&state.running){photo.active?photo.close():photo.open();return;}
if(photo.handle(e))return;
if(e.code==='KeyH'&&!e.repeat&&!e.defaultPrevented&&state.running&&!e.target?.isContentEditable&&!e.target?.closest?.('input,textarea,select')&&vehicle.relations.confront(talk)){e.preventDefault();syncPrompt();return;}
if(e.code==='KeyO'&&state.started&&!photo.active){state.modal==='settings-panel'?resume():openModal('settings-panel');return;}
if(e.code==='KeyB'&&state.started){if(state.modal==='pins-panel')resume();else if(state.running||state.modal==='map-panel')pins.open();return;}
if(e.code==='Escape'){if(performance.now()-lockView.unexpectedAt<200)return;if(state.modal)resume();else if(state.started){state.running?pause():resume();}return;}if(e.code==='KeyR'&&state.modal==='floor-panel'){resume();return;}if(walkCode==='KeyM'&&state.started){state.modal==='map-panel'?resume():openModal('map-panel');return;}if(state.running){
  if(beach.active&&['KeyR','KeyV','KeyG'].includes(e.code))return;
  if(vehicle.active&&['KeyR','KeyV','KeyG'].includes(e.code)){
    if(e.code==='KeyV')vehicle.switchView();return;
  }
  if(bike.active&&['KeyR','KeyV','KeyG'].includes(e.code)){
    if(e.code==='KeyV')bike.toggleView();return;
  }
  if(e.code==='KeyR'){rooms.goal?rooms.cancel():rooms.open();return;}
  if(e.code==='KeyV'){if(city.ride)rail.side();else useTower();return;}
  if(e.code==='KeyG'){if(city.ride?.arrived)rail.board(1-city.ride.lane);else guide.toggle();return;}
  if(/^(Key[WASDE]|Arrow)/.test(walkCode))stopWalking();
  if(walkCode==='KeyE')interact();
}if(state.running)keys.add(e.code);});
window.addEventListener('keyup',e=>{if(!venues.keyup(e))keys.delete(e.code);});
window.addEventListener('blur',()=>{
  mouse.togglePause(false);
  // Chromium gives its native permission bubble focus while the game tab
  // remains visible. Freeze input, but don't cancel a deliberate request.
  if(lockView.waitingForBrowser&&!document.hidden){clearMotion();return;}
  clearControls();if(state.running&&!photo.preview)pause();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){mouse.togglePause(false);clearControls();if(state.running)pause();}
});
window.addEventListener('pagehide',clearControls);
function look(dx,dy){if(!state.running||photo.preview||cinema.playing)return;stopWalking();state.yaw-=dx*.0021*prefs.sensitivity/camera.zoom;state.pitch=THREE.MathUtils.clamp(state.pitch-dy*.0021*prefs.sensitivity/camera.zoom,-1.35,1.35);}
const lockView=new ImmersiveLook(canvas,{
  available:()=>!touch&&state.running&&!state.modal&&!photo.active&&!cinema.playing&&!document.hidden,
  look,report:()=>syncMouse(),reset:()=>mouse.clear(),
  onRelease:()=>{if(state.running&&!state.modal)pause();}
});
const mouse=new MouseLook(canvas,state,()=>photo.active||prefs.mouseMode!=='direct'?'drag':'direct',
  ()=>state.running&&!photo.preview&&!cinema.playing&&!lockView.busy,look,$('mouse-edge'));
const mouseMessages={
  idle:'',
  requesting:'等待浏览器允许锁定鼠标。拒绝后仍可拖动环顾。',
  'focus-return':'浏览器已授权，正在返回游戏画面。',
  cancelled:'已取消本次进入。若浏览器提示仍在，可选择不允许。',
  active:'沉浸视角 · Esc 或 Q 释放鼠标',
  released:'',
  declined:'没有取得鼠标锁定权限，仍可按住左键拖动。只有再次点击按钮才会申请。',
  unavailable:'当前浏览器不支持沉浸视角，可用拖动或方向键环顾。'
};
function syncMouse(){
  $('mouse-mode').value=prefs.mouseMode;
  const text=lockView.active?'沉浸视角':prefs.mouseMode==='direct'?'窗口内移动':'左键拖动';
  $('mouse-hint').textContent=text;
  $('immersive-status').textContent=mouseMessages[lockView.status]||'';
  $('immersive-toggle').disabled=lockView.busy;
  $('immersive-toggle').hidden=lockView.active;
  document.body.classList.toggle('immersive-view',lockView.active);
}
function enterImmersive(e){
  if(!e.isTrusted||e.detail>1||touch||lockView.busy)return;
  prefs.mouseMode='immersive';syncMouse();savePrefs();
  lockView.request();
}
syncMouse();
$('start-immersive').addEventListener('click',e=>{if(e.isTrusted&&e.detail<=1){startWalk();enterImmersive(e);}});
$('immersive-toggle').addEventListener('click',enterImmersive);
$('mouse-mode').addEventListener('change',e=>{
  prefs.mouseMode=e.target.value;lockView.release();mouse.clear();syncMouse();savePrefs();
});
window.addEventListener('keydown',e=>{
  if(e.code==='KeyQ'&&state.running&&!photo.active&&!cinema.playing&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
    if(lockView.busy){const fromLock=lockView.active;lockView.release();if(fromLock)focusWalk('world');return;}
    if(prefs.mouseMode==='direct')mouse.togglePause(true);
  }
  if(e.code==='Tab'){lockView.release();mouse.clear();}
});
window.addEventListener('keyup',e=>{if(e.code==='KeyQ')mouse.togglePause(false);});

// Touch movement is independent from the look gesture and works with two fingers.
let stickId=null,lookId=null,lastLook={x:0,y:0};
$('joystick').addEventListener('pointerdown',e=>{stickId=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);moveStick(e);});
function moveStick(e){if(stickId!==e.pointerId)return;stopWalking();let r=$('joystick').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),scale=Math.min(len,38)/(len||1);stick.x=dx*scale/38;stick.y=dy*scale/38;$('joystick-knob').style.transform='translate('+dx*scale+'px,'+dy*scale+'px)';e.preventDefault();}
$('joystick').addEventListener('pointermove',moveStick);
for(const event of ['pointerup','pointercancel'])$('joystick').addEventListener(event,()=>{stickId=null;stick.x=stick.y=0;$('joystick-knob').style.transform='';});
$('look-pad').addEventListener('pointerdown',e=>{lookId=e.pointerId;lastLook={x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);});
$('look-pad').addEventListener('pointermove',e=>{if(e.pointerId!==lookId)return;look((e.clientX-lastLook.x)*1.4,(e.clientY-lastLook.y)*1.4);lastLook={x:e.clientX,y:e.clientY};});
for(const event of ['pointerup','pointercancel'])$('look-pad').addEventListener(event,()=>lookId=null);
$('touch-run').addEventListener('pointerdown',e=>{state.run=true;e.currentTarget.setPointerCapture(e.pointerId);});
for(const event of ['pointerup','pointercancel'])$('touch-run').addEventListener(event,()=>state.run=false);
$('touch-interact').addEventListener('click',interact);
function interact(){
 if(beach.active){const x=state.x-COAST.x,z=state.z-COAST.z;if(z>12&&Math.abs(x)<13){const back=leaveBeach();teleport(back||SPAWN);resume();}return;}
 if(!state.running)return;
 if(bike.active){bike.use();syncPrompt();return;}
 if(state.overpassY!==null){if(bike.use(bike.choose()))syncPrompt();return;}
 if(vehicle.use()){syncPrompt();return;}
 if(cinema.available()){cinema.enter();return;}
 if(city.ride){rail.alight();return;}
 const stop=rail.boarding();if(stop!==null){rail.board(stop);return;}
 if(venues.open(venues.nearSocket()))return;
 if(city.insidePhysical&&home.use()){syncPrompt();return;}
 stopWalking();const action=city.interaction(state.x,state.z);if(!action){if(bike.use(bike.choose())||talk.use(talk.choose())||corners.use())syncPrompt();return;}
 if(action.action==='door'){
   if(city.openDoor()){ambience.door(city.passage.motion.hinged);syncPrompt();}
   return;
 }
 if(action.action==='elevator'&&city.active?.directory){lifts.open();return;}
 const point=action.action==='descend'?city.descend():action.action==='elevator'?city.changeFloor():null;
 if(point){teleport(point);ambience.chime('lift');}
}

function blocked(x,z,list,radius=.29){
 for(const c of list){
  if(x<c.minX-radius||x>c.maxX+radius||z<c.minZ-radius||z>c.maxZ+radius)continue;
  if(c.polygon){let inside=false,p=c.polygon;for(let i=0,j=p.length-1;i<p.length;j=i++){
   const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
   const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))),nx=a[0]+t*dx,nz=a[1]+t*dz;
   if((x-nx)**2+(z-nz)**2<radius*radius)return true;
  }if(inside)return true;
  }else{const nx=Math.max(c.minX,Math.min(x,c.maxX)),nz=Math.max(c.minZ,Math.min(z,c.maxZ));if((x-nx)**2+(z-nz)**2<radius*radius)return true;}
 }
 return false;
}
function move(dt){if(vehicle.active){if(!photo.active)vehicle.step(dt);return;}if(bike.active){if(!photo.active)bike.move(dt);return;}if(!beach.active){guide.step(dt,walk);rooms.step(dt,walk);}let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-stick.y;let side=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+stick.x;if(keys.has('ArrowLeft'))state.yaw+=dt*1.4;if(keys.has('ArrowRight'))state.yaw-=dt*1.4;const length=Math.hypot(f,side);if(length<.03)return;f/=Math.max(1,length);side/=Math.max(1,length);const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')||state.run?3.45:1.65)*(city.active?.82:1),distance=speed*dt;let dx=(-Math.sin(state.yaw)*f+Math.cos(state.yaw)*side)*distance,dz=(-Math.cos(state.yaw)*f-Math.sin(state.yaw)*side)*distance;if(beach.active){beach.move(state,dx,dz);state.walk+=Math.hypot(dx,dz);return;}walk(dx,dz);}
function applyCrossing(crossing){
 if(!crossing)return;
 if(crossing==='exit')rooms.cancel();
 else if(city.active?.type==='store')ambience.threshold();
 mapClock=.16;syncPrompt();
}
function walkAxis(x,z,list,checkBridge){
 if(city.insidePhysical&&home.footBlocked(x,z))return false;
 const indoor=city.testIndoorStep(x,z,state.x,state.z,blocked);
 if(indoor===false)return false;
 if(indoor){
   state.x=x;state.z=z;state.overpassY=null;
   const changed=city.settleIndoorStep(indoor);
   if(changed){rooms.cancel();ambience.chime('lift');mapClock=.16;syncPrompt();}
   applyCrossing(city.crossDoor(x,z));
   return true;
 }
 const from=state.overpassY;
 const height=checkBridge?overpassStep(state.x,state.z,x,z,from):undefined;
 if(height===false)return false;
 if(height===undefined){
   if(vehicle.blocksFoot(x,z)||talk.blocks(x,z))return false;
   const y=city.heightAt(x,z);
   if(Math.abs(y-(from??city.heightAt(state.x,state.z)))>=.14||blocked(x,z,city.doorColliders(x,z,list)))return false;
 }else if(bike.footConflict(x,z)||from===null&&blocked(x,z,city.doorColliders(x,z,list)))return false;
 state.x=x;state.z=z;state.overpassY=height??null;
 if(state.overpassY===null)applyCrossing(city.crossDoor(x,z));
 return true;
}
function walk(dx,dz){
 if(city.ride){rail.walk(dx,dz);return;}
 const bridge=()=>!city.active&&!city.deck&&(state.overpassY!==null||overpassNear(state.x,state.z,.44));
 let movedX=0,movedZ=0;
 const first=city.collisions(state.x,state.z);
 const before=city.active;
 if(dx!==0&&walkAxis(state.x+dx,state.z,first,bridge()))movedX=dx;
 const second=before!==city.active?city.collisions(state.x,state.z):first;
 if(dz!==0&&walkAxis(state.x,state.z+dz,second,bridge()))movedZ=dz;
 state.walk+=Math.hypot(movedX,movedZ);
 if(state.walk-ambience.lastStep>.85){ambience.step();ambience.lastStep=state.walk;}
}

function leaveBeach(){if(!beach.active)return null;const back=beach.leave();reflection.leaveCoast();budget.resize();renderer.shadowMap.enabled=prefs.quality!=='low';renderer.shadowMap.needsUpdate=true;return back;}
const beachJump=document.createElement('button');
beachJump.type='button';beachJump.id='beach-jump';beachJump.className='walk-start';
beachJump.textContent='东京湾沙滩 · 快速到达';
beachJump.style.cssText='display:block;margin:.25rem 0 .55rem;padding:.48rem .8rem;width:100%;';
const coastMap=$('map-panel');
coastMap.querySelector('.map-tabs').before(beachJump);
function resetWaterIntent(){
  waterPointer=false;
  waterLease?.clear();
}
const waterEligible=()=>waterPointer&&state.started&&!state.running&&state.modal==='map-panel'&&
  !coastMap.classList.contains('hidden')&&!coastMap.inert&&!beachJump.disabled&&
  document.visibilityState==='visible'&&document.hasFocus()&&prefs.quality==='balanced'&&
  !beach.active&&!beach.group&&!city.active&&!city.deck&&!city.ride&&
  !city.roomWarm&&!city.passage&&!city.job&&!city.queue.length&&!vehicle.active&&!bike.active&&!photo.active;
if(typeof window.requestIdleCallback==='function'&&typeof window.cancelIdleCallback==='function'){
  const program=makeWaterProgramAdapter(renderer,camera,scene,()=>waterContextEpoch);
  const retirement=createWaterRetirement({
    idle:(fn,ms)=>window.requestIdleCallback(fn,{timeout:ms}),cancelIdle:id=>window.cancelIdleCallback(id),
    delay:(fn,ms)=>window.setTimeout(fn,ms),cancelDelay:id=>window.clearTimeout(id),
    release:releaseWaterMesh,allow:resource=>canRetireWater(renderer,resource,beach.waterMesh?.material)
  });
  waterLease=createWaterShaderLease({
    eligible:()=>waterEligible()&&program.supported(),idle:fn=>window.requestIdleCallback(fn),
    cancelIdle:id=>window.cancelIdleCallback(id),delay:(fn,ms)=>window.setTimeout(fn,ms),
    cancelDelay:id=>window.clearTimeout(id),now:()=>performance.now(),allocate:()=>beach.prepareWater(),
    submit:program.submit,inspect:program.inspect,retire:retirement.retire
  });
  beachJump.addEventListener('pointermove',event=>{
    if(!waterPointer&&event.isTrusted&&event.pointerType==='mouse'&&
       (Math.abs(event.movementX)>0||Math.abs(event.movementY)>0)){
      waterPointer=true;waterLease.arm();
    }
  });
  const leave=event=>{if(event.isTrusted&&event.pointerType==='mouse')resetWaterIntent();};
  beachJump.addEventListener('pointerleave',leave);
  beachJump.addEventListener('pointercancel',leave);
  beachJump.addEventListener('blur',event=>{if(event.isTrusted)resetWaterIntent();});
  const settleOffStack=()=>{resetWaterIntent();retirement.flush();};
  window.addEventListener('blur',settleOffStack);
  window.addEventListener('pagehide',settleOffStack);
  window.addEventListener('pageshow',event=>{if(event.persisted)retirement.flush();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')settleOffStack();});
  const resetContext=()=>{waterContextEpoch++;settleOffStack();};
  canvas.addEventListener('webglcontextlost',resetContext);
  canvas.addEventListener('webglcontextrestored',resetContext);
}
beachJump.addEventListener('click',event=>{
 if(!state.started){resetWaterIntent();return;}
 if(beach.active){const back=leaveBeach();teleport(back||SPAWN);resume();return;}
 const wasInside=city.insideSource||city.deck||city.ride;
 const back=wasInside?SPAWN:{...city.mapPosition(state.x,state.z),yaw:state.yaw,pitch:state.pitch,overpass:state.overpassY!==null};
 guide.end();city.leaveUpper();vehicle.clearForJump();bike.forJump();talk.cancel();cinema.leave();rail.end();rooms.cancel();photo.close();clearMotion();
 const mouseClick=event.isTrusted&&event.pointerType==='mouse'&&event.button===0&&event.detail>0;
 const prepared=mouseClick?(waterLease?.take()??null):null;
 if(!mouseClick)resetWaterIntent();
 beach.enter(state,prepared);beach.back=back;(coastBudget??=new FrameBudget(renderer)).select(prefs.quality);renderer.shadowMap.enabled=false;beachJump.textContent='返回街区';mapClock=.16;syncPrompt();resume();
});
const mapColors={restaurant:'#ae8264',office:'#8b9b98',residence:'#b5ad95',store:'#a3b78f',hotel:'#a39baf',library:'#a4af9c',gallery:'#c5b89f'};
function drawMap(target,range,full=false){
 if(beach.active){drawCoastMap(target,range);return;}
 const c=target.getContext('2d'),s=target.width,scale=s/range,pos=city.mapPosition(state.x,state.z);
 c.fillStyle='#e0dfd4';c.fillRect(0,0,s,s);c.save();c.translate(s/2-pos.x*scale,s/2-pos.z*scale);
 paintGardens(c,{minX:pos.x-range/2,maxX:pos.x+range/2,minZ:pos.z-range/2,maxZ:pos.z+range/2},scale);
 for(const road of city.roadsForMap(pos.x-range/2,pos.z-range/2,pos.x+range/2,pos.z+range/2)){if(road.maxX<pos.x-range/2||road.minX>pos.x+range/2||road.maxZ<pos.z-range/2||road.minZ>pos.z+range/2)continue;c.beginPath();road.points.forEach((p,i)=>i?c.lineTo(p[0]*scale,p[1]*scale):c.moveTo(p[0]*scale,p[1]*scale));c.strokeStyle='#f6f3e8';c.lineWidth=Math.max(2,road.width*scale);c.lineJoin='round';c.stroke();}
 drawRails(c,scale,pos,range);
 const visibleMap=full?city.nearBuildings(pos.x-range/2,pos.z-range/2,pos.x+range/2,pos.z+range/2):city.buildings;
 for(const b of visibleMap){if(b.maxX<pos.x-range/2||b.minX>pos.x+range/2||b.maxZ<pos.z-range/2||b.minZ>pos.z+range/2)continue;c.fillStyle=mapColors[b.type];c.strokeStyle='#879085';c.lineWidth=.65;c.beginPath();b.polygon.forEach((p,i)=>i?c.lineTo(p[0]*scale,p[1]*scale):c.moveTo(p[0]*scale,p[1]*scale));c.closePath();c.fill();c.stroke();if((b.walkableDoor||b.entryFit)&&b.entry&&!b.entry.inaccessible){c.fillStyle='#fffcf0';c.beginPath();c.arc(b.entry.doorX*scale,b.entry.doorZ*scale,Math.max(1.3,scale*.7),0,Math.PI*2);c.fill();}if(full&&b.width*scale>35){c.fillStyle='#36453e';c.font='12px "Microsoft YaHei",sans-serif';c.textAlign='center';c.fillText(b.venue==='cinema'?'影院':b.precinct?'神社':({restaurant:'餐厅',office:'公司',residence:'公寓',store:'商店',hotel:'酒店',library:'书房',gallery:'美术馆'})[b.type],b.x*scale,b.z*scale+4);}}
 paintOverpass(c,pos,scale,range,full);vehicle.draw(c,pos,scale);venues.marker(c,pos,scale,range);bike.map(c,pos,scale);talk.draw(c,pos,scale,range);guide.drawMap(c,pos,scale,range,full);if(full)addresses.paint(c,pos,scale);c.restore();c.save();c.translate(s/2,s/2);c.rotate(-state.yaw);c.fillStyle='#b85031';c.strokeStyle='#fff9e7';c.lineWidth=2;c.beginPath();c.moveTo(0,-12);c.lineTo(8,8);c.lineTo(0,4);c.lineTo(-8,8);c.closePath();c.fill();c.stroke();c.restore();c.fillStyle='#53675d';c.font='bold '+(full?20:16)+'px Georgia';c.textAlign='center';c.fillText('N',s-22,28);c.strokeStyle='#839085';c.lineWidth=2;c.beginPath();c.moveTo(s-22,36);c.lineTo(s-22,51);c.stroke();if(full){c.textAlign='left';c.font='17px Georgia';c.fillText('50 m',25,s-28);c.fillRect(25,s-21,50*scale,2);}
}

function drawCoastMap(target,range){
 const c=target.getContext('2d'),s=target.width,scale=s/range;
 const x=state.x-COAST.x,z=state.z-COAST.z;const mx=v=>s/2+(v-x)*scale,mz=v=>s/2+(v-z)*scale;
 c.fillStyle='#8bbbc1';c.fillRect(0,0,s,s);
 c.beginPath();c.moveTo(0,mz(shoreline(x-range/2)));
 for(let i=0;i<=42;i++){const u=x+range*(i/42-.5);c.lineTo(mx(u),mz(shoreline(u)));}
 c.lineTo(s,s);c.lineTo(0,s);c.closePath();c.fillStyle='#e9cea0';c.fill();
 c.strokeStyle='#dba457';c.setLineDash([5*scale,3*scale]);c.beginPath();c.moveTo(0,mz(COAST.sea));c.lineTo(s,mz(COAST.sea));c.stroke();c.setLineDash([]);
 c.fillStyle='#a97d4d';c.fillRect(mx(-10.5),mz(20.1),21*scale,3.8*scale);
 c.beginPath();c.arc(s/2,s/2,Math.max(4,4*scale),0,Math.PI*2);c.fillStyle='#245b57';c.fill();
}
function coastalFrame(now,dt){
 if(state.running&&!photo.preview&&!lockView.waitingForBrowser){for(let left=dt;left>0;left-=.02)move(Math.min(left,.02));}
 const s=beach.status(state);
 const bob=prefs.steady?0:Math.sin(beach.elapsed*(s.mode==='swim'?2.9:2.1))*(s.mode==='swim'?.025:.008);
 camera.position.set(state.x,s.eye+bob,state.z);
 camera.rotation.set(state.pitch,state.yaw,0,'YXZ');
 const t=state.running?dt:0;
 weather.update(camera,city,t,prefs.quality);
 coastBudget.update(dt,state.running&&!photo.active,true);renderer.shadowMap.enabled=false;beach.update(t,prefs,scene);ambience.coastal(t,s.depth,Math.abs(state.z-COAST.z-shoreline(state.x-COAST.x)),beach.elapsed);
 reflection.updateCoast(dt,prefs.quality,prefs.time,state.z-COAST.z-shoreline(state.x-COAST.x),
    state.running||photo.active,()=>beach.mirrorView(sun,hemi),now);
 renderer.render(scene,camera);
 mapClock+=dt;frames++;
 if(mapClock>.15){
   drawCoastMap($('minimap'),105);if(state.modal==='map-panel')drawCoastMap($('full-map'),255);
   $('location-name').textContent='东京湾沙滩 · 模拟岸线';
   $('location-detail').textContent=s.mode==='swim'?'海面游泳 · 向岸边游可返回':s.mode==='wade'?'浅水漫步 · '+s.depth.toFixed(1)+' 米':'沙滩漫步 · 可直接下水';
   $('coords').textContent=Math.round(state.x-COAST.x)+' / '+Math.round(state.z-COAST.z)+' m';
   syncPrompt();mapClock=0;
 }
 if(now-statClock>1000){$('performance').textContent=Math.round(1000*frames/(now-statClock))+' FPS';frames=0;statClock=now;}
}
let time=performance.now(),mapClock=0,streamClock=0,statClock=0,frames=0;
let revealed=false;
// The settled Escape menu covers a stationary street. A sparse heartbeat
// is enough for late GPU uploads. All world changes and resize events wake it.
let stillMenuSince=-1, nextMenuFrame=-1;
function wakeMenuView(){ stillMenuSince=nextMenuFrame=-1; }
window.addEventListener('resize',wakeMenuView);
window.addEventListener('pageshow',wakeMenuView);
document.addEventListener('visibilitychange',wakeMenuView);
canvas.addEventListener('webglcontextrestored',wakeMenuView);
function holdMenuFrame(now){
  if(state.running || !state.started || state.modal || city.active || city.deck || city.ride ||
      city.job || city.queue.length || vehicle.active || bike.active || photo.active || cinema.playing ||
      venues.active || lockView.waitingForBrowser || $('pause').classList.contains('hidden')){
    if(stillMenuSince>=0)wakeMenuView();
    return false;
  }
  if(stillMenuSince<0)stillMenuSince=now;
  if(now-stillMenuSince<750)return false;
  if(now>=nextMenuFrame){ nextMenuFrame=now+500; return false; }
  // Keep resume dt bounded and never include deliberate idle skips in HUD FPS.
  time=statClock=now;frames=0;
  return true;
}
function animate(now){if(holdMenuFrame(now))return;let dt=Math.max(0,Math.min((now-time)/1000,.067));time=now;if(venues.active){venues.update(dt);return;}mouse.update(dt,now);if(beach.active){overpass.visible=false;coastalFrame(now,dt);return;}if(state.running&&!cinema.playing&&!lockView.waitingForBrowser){rail.move(dt);for(let left=dt;left>0;left-=.02)move(Math.min(left,.02));}lifts.advance(dt);city.advanceDoor(state.running?dt:0,state.x,state.z);city.update(state.x,state.z,dt,state.yaw);
 const progressive=prefs.quality!=='high';
 if(!progressive){
   if(city.job)city.dropJob();
   streamClock+=dt;
   if(streamClock>.14){
     if(!city.active&&city.queue.length){city.streamOne();renderer.shadowMap.needsUpdate=true;}
     streamClock=0;
   }
 }else streamClock=0;
 overpass.visible=(!city.active||city.hasStreetWindows)&&overpassNear(state.x,state.z,200);
 city.walksElevated=state.overpassY!==null&&state.overpassY>2.08;
 let base=city.ride?rail.altitude:city.deck?.height??state.overpassY??(city.active?city.insideBase(state.x,state.z):.14+city.heightAt(state.x,state.z));const moving=!prefs.steady&&state.running&&(rooms.goal||guide.follow||keys.has('KeyW')||keys.has('KeyS')||keys.has('KeyA')||keys.has('KeyD')||Math.hypot(stick.x,stick.y)>.1);camera.position.set(state.x,base+1.68+(moving?Math.sin(state.walk*7.5)*.018:0),state.z);camera.rotation.set(state.pitch,state.yaw,0,'YXZ');vehicle.frame(camera,state.running?dt:0);bike.frame(camera);cinema.update(state.running?dt:0,prefs.quality);weather.update(camera,city,state.started&&!state.running?0:dt,prefs.quality);
 foliage.update(city,state,state.started&&!state.running?0:dt,prefs);
 waterTime(state.started&&!state.running?0:dt,scene,city,state,prefs.life);
 rail.update(state.started&&!state.running?0:dt,prefs.life);
 bike.tick(state.running?dt:0);talk.tick(state.running?dt:0);
 life.update(city,state.x,state.z,state.started&&!state.running?0:dt,prefs.quality,prefs.life,prefs.time==='rain');
 corners.update(state.running?dt:0);
 const courtyard=!city.active&&!city.deck&&Math.hypot(state.x-128,state.z+1)<69;
 const shrineLight=courtyard?(prefs.time==='afternoon'?18:prefs.time==='golden'?28:88):0;
 insideLight.intensity=THREE.MathUtils.damp(insideLight.intensity,city.ride?11:city.deck?28:city.roomDescriptor?['blue','night','rain'].includes(prefs.time)?15:13:shrineLight,5,dt);
 if(city.ride)insideLight.position.set(state.x,rail.altitude+2.23,state.z);
 else if(city.deck)insideLight.position.set(city.deck.source.x+2,city.deck.height+3.75,city.deck.source.z);
 else if(courtyard)insideLight.position.set(127.1,5.72,-1.77);
 else if(city.roomDescriptor){
   const light=city.toStreet(city.roomDescriptor.x,city.roomDescriptor.z+2);
   insideLight.position.set(light.x,city.publicLevelY()+2.42,light.z);
 }
 if(!state.started){state.yaw=SPAWN.yaw+(prefs.steady?0:Math.sin(now*.000045)*.05);state.pitch=.12;}
  home.update(dt);
 updateHorizon(city,prefs.time);
 reflection.update(dt,prefs.quality,city.active||city.deck||city.ride,now);
 budget.update(dt,state.running&&!photo.active,!city.queue.length&&!city.active);
 renderer.render(scene,camera);
 // Finish ordinary neighbourhood work after submitting the current view,
 // yielding within facade, street-painting and mesh-baking phases.
 // Preserve the synchronous occupied cell and high-quality cadence.
 if(progressive&&(city.queue.length||city.job)&&city.streamFrame(dt>.028?1.8:3.4))
   renderer.shadowMap.needsUpdate=true;
 if(state.running&&!state.modal&&!city.active&&!city.deck&&state.overpassY===null&&!vehicle.active&&!bike.active&&!city.ride&&!photo.active)
   city.prepareEntrance(renderer,scene,camera,state.x,state.z,state.yaw,prefs.time,dt<.024&&city.queue.length<4);
 else city.dropWarmEntrance();
 if(!revealed){revealed=true;statClock=performance.now();revealWalk();}
 mapClock+=dt;ambience.update(dt);frames++;if(mapClock>.15){venues.civicNavigation.sync();vehicle.hud();bike.hud();rail.hud();guide.updateHud();updateTower();rooms.updateHud();if(city.active||city.deck)rooms.draw($('minimap'));else drawMap($('minimap'),105);if(state.modal==='map-panel')drawMap($('full-map'),255,true);const b=city.active;$('location-name').textContent=city.ride?(touch?'山手线':'山手线 · 观景列车'):city.deck?city.deck.name:b?b.name:state.overpassY!==null?OVERPASS_NAME:city.areaLabel(state.x,state.z);$('location-detail').textContent=city.ride?(touch?'车厢可走动':'车厢可走动 · V 换窗 / P 拍照'):city.deck?city.deck.tower+' / '+city.deck.height+' m · 模拟看台':b?(city.floor+1)+'F / '+city.room+(b.riseGrid?' · 共 '+b.storeys+' 层（模拟）':city.insideSource?.civic?' · 模拟内装':''):state.overpassY!==null?(overpassMaterialAt(state.x,state.z)==='deck'?'连接甲州街道两侧 · 东向缓坡':'步行通道 · 可上下桥')+' · '+state.overpassY.toFixed(1)+' m':city.stats.buildings+' 栋建筑 / '+(city.stats.queued?'前方加载 '+city.stats.queued+' 区块':'前方街区已就绪');$('coords').textContent=Math.round(state.x)+' / '+Math.round(state.z)+' m';syncPrompt();mapClock=0;}if(now-statClock>1000){$('performance').textContent=Math.round(1000*frames/(now-statClock))+' FPS';frames=0;statClock=now;}}
window.addEventListener('resize',()=>{resetWaterIntent();camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();(beach.active?coastBudget:budget).resize();renderer.setSize(innerWidth,innerHeight);});
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();$('pause-title').textContent='图形上下文已中断，请刷新页面';});
await city.init(p=>{
 if(city.chunks.size===1)primeStreet(renderer,scene,camera,city.chunks.values().next().value.root);
 $('load-progress').style.width=Math.round(p*100)+'%';$('load-status').textContent=p<.4?'正在铺设街道…':p<.8?'正在建造沿街建筑…':'正在准备室内空间…';});
city.update(state.x,state.z,.016,state.yaw);
requestAnimationFrame(()=>requestAnimationFrame(()=>precompileRooms(renderer,scene,camera)));
$('load-status').textContent='正在准备街景…';renderer.setAnimationLoop(animate);
// Read-only inspection data supports measuring streaming and navigation in the browser.
window.cityWalk={get coast(){return beach.active?beach.status(state):null;},get fixtures(){return home.stats;},get venues(){return venues.stats;},get exhibits(){return venues.civicCatalogue();},get outer(){return city.outerStats;},get bike(){return bike.stats;},get streetTalk(){return talk.stats;},get corners(){return corners.stats;},get drive(){return vehicle.stats;},get state(){return {...state,photo:photo.active,zoom:camera.zoom,fov:camera.fov,steady:prefs.steady,walkingTo:rooms.goal?.key,deck:city.deck?.code,altitude:city.ride?rail.altitude:city.deck?.height??state.overpassY??(city.hasStreetWindows||city.currentSurface?city.insideBase(state.x,state.z):city.heightAt(state.x,state.z)),overpass:state.overpassY!==null?overpassMaterialAt(state.x,state.z):null,floor:city.floor,storeys:city.active?.directory?.length,building:city.active?.venue??city.active?.type,room:city.room,insideSource:city.insideSource?.id};},get doorway(){return city.doorway;},get indoorContinuity(){return city.indoorContinuity;},get floorStack(){return city.floorStack;},get doorPreparation(){return {...city.doorPreparation};},get rail(){return rail.stats;},get cinema(){return cinema.stats;},get sound(){return ambience.stats;},get stats(){return {compact:budget.compact,...city.stats,...life.stats,...reflection.stats,season:foliage.name,falling:foliage.mesh?.visible?foliage.mesh.count:0,pixelRatio:renderer.getPixelRatio(),textures:renderer.info.memory.textures,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries};},get tour(){return {slug:guide.tour?.slug,index:guide.index,follow:guide.follow,stamps:[...guide.book]};},get streamInfo(){return city.streamInfo;},get buildings(){return city.buildings.map(b=>({id:b.id,x:b.x,z:b.z,type:b.type,name:b.name,width:b.width,depth:b.depth,rot:b.rot,entry:{...b.entry},polygon:b.polygon.map(p=>[...p]),osm:b.osm,doorAccess:!!b.walkableDoor,aperture:b.aperture,rooms:city.insideSource?.id===b.id?city.active.interior?.userData.roomZones||[]:[]}));}};

