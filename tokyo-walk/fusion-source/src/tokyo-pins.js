// Recorder for in-world views. Thumbnails come exclusively from the rendered
// game canvas. A local file origin may deny storage, so a session list is kept.
import { overpassHeight, OVERPASS_NAME } from 'city/tokyo-overpass';
const $=id=>document.getElementById(id);
const KEY='tokyo-remaster-v1:tokyo-walk-pins-v1',MAX=12,ids=new Set(['street','building','deck']),stairs=new Set(['lower','landing','upper']);
const seasons={spring:'樱花',summer:'新绿',fall:'红叶'};
const times={afternoon:'午后',golden:'暮色',blue:'蓝调',night:'夜晚',rain:'小雨'};
const el=(tag,text,cls)=>{
 const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
};
const valid=p=>p&&ids.has(p.kind)&&Object.hasOwn(times,p.time)&&(!p.season||Object.hasOwn(seasons,p.season))&&
 typeof p.title==='string'&&p.title.length<=48&&typeof p.description==='string'&&p.description.length<=148&&
 Number.isInteger(p.floor)&&p.floor>=0&&p.floor<=(p.kind==='building'&&!p.stair?90:5)&&
 Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=1e6&&Math.abs(p.z)<=1e6&&
 (p.overpass===undefined||(p.kind==='street'&&p.overpass===true&&overpassHeight(p.x,p.z)!==null))&&
 (p.stair===undefined||(p.kind==='building'&&!!p.stair&&stairs.has(p.stair.part)&&
   Number.isFinite(p.stair.feet)&&p.stair.feet>=0&&p.stair.feet<6&&p.stair.level===p.floor))&&
 Number.isFinite(p.yaw)&&Math.abs(p.yaw)<1e6&&Number.isFinite(p.pitch)&&Math.abs(p.pitch)<=1.351&&
 (p.kind==='street'||typeof p.source==='string'&&/^(osm-\d+|generated--?\d+:-?\d+:\d+)$/.test(p.source))&&
 (p.kind!=='building'||Number.isInteger(p.cx)&&Number.isInteger(p.cz)&&Math.abs(p.cx)<13200&&Math.abs(p.cz)<13200)&&
 typeof p.photo==='string'&&(p.photo===''||p.photo.length<142000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.photo));
const button=(text,cls,fn)=>{
 const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;
};
export class ViewLedger{
 constructor(api){
  Object.assign(this,api);
  this.entries=[];this.transient=false;this.removed=null;
  try{
   const data=JSON.parse(localStorage.getItem(KEY)??'[]');
   if(Array.isArray(data))this.entries=data.filter(valid).slice(0,MAX);
  }catch{this.transient=true;}
  this.city.preserveOldOuter(this.entries);
  $('pins-toggle').onclick=()=>this.open();
  $('pins-close').onclick=()=>this.resume();
  $('pins-to-map').onclick=()=>this.openModal('map-panel');
  $('pins-form').onsubmit=e=>{e.preventDefault();this.save();};
  $('pins-undo').onclick=()=>{
   if(!this.removed||this.entries.length>=MAX)return;
   this.entries.splice(this.removed.i,0,this.removed.record);this.removed=null;
   this.write('已撤销移除。');this.draw();
  };
  this.indicator();
 }
 indicator(){
  $('pins-count').textContent=String(this.entries.length);
 }
 open(){
  const {city,state}=this;
  if(!state.started)return;
  this.openModal('pins-panel');
  $('pins-status').textContent=this.transient?'浏览器未允许写入，此处只保存到关闭页面前。':'记录位置、朝向、时段和树景，仅保存在本机当前浏览器。';
  const name=city.deck?.name??city.active?.name??(state.overpassY!==null?OVERPASS_NAME:city.areaLabel(state.x,state.z));
  $('pins-name').value=name.slice(0,32);
  this.draw();$('pins-panel').scrollTop=0;
 }
 write(message){
  try{localStorage.setItem(KEY,JSON.stringify(this.entries));this.transient=false;}
  catch{this.transient=true;}
  $('pins-status').textContent=this.transient?'未能写入本机，列表改动仅本次有效。':message;
  this.indicator();
 }
 thumbnail(){
  const c=document.createElement('canvas');c.width=244;c.height=141;
  const ctx=c.getContext('2d',{alpha:false}),source=this.renderer.domElement;
  const r=Math.max(c.width/source.width,c.height/source.height),w=source.width*r,h=source.height*r;
  try{
    this.renderer.render(this.scene,this.camera);
    ctx.drawImage(source,(c.width-w)/2,(c.height-h)/2,w,h);
    return c.toDataURL('image/jpeg',.78);
  }catch{return '';}
 }
 save(){
  const {city,state,prefs}=this;
  if(this.entries.length>=MAX||city.driving||city.ride||state.modal!=='pins-panel')return;
  const source=city.insideSource,kind=city.deck?'deck':source?'building':'street';
  const pin=source?city.toRoom(state.x,state.z,state.yaw):state;
  const stair=city.onIndoorStair?city.passage.indoor:null;
  const record={
   kind,...(!city.isRealArea(state.x,state.z)?{generation:city.outerGenerationAt(state.x,state.z)}:{}),...(stair?{stair:{part:stair.part,feet:stair.feet,level:stair.level}}:{}),
   ...(state.overpassY!==null?{overpass:true}:{}),source:city.deck?.id??source?.id,cx:source?.cx,cz:source?.cz,floor:city.floor,time:prefs.time,season:prefs.season,
   title:($('pins-name').value.trim()||'未命名取景点').slice(0,32),
   description:(city.deck?city.deck.tower+' · '+city.deck.height+' m':source?(city.floor+1)+'F · '+city.room:(state.overpassY!==null?'天桥 · '+state.overpassY.toFixed(1)+' m · ':'街道 · ')+Math.round(state.x)+' / '+Math.round(state.z)+' m').slice(0,144),
   x:pin.x,z:pin.z,yaw:Math.atan2(Math.sin(pin.yaw),Math.cos(pin.yaw)),pitch:state.pitch,photo:this.thumbnail()
  };
  if(!valid(record)){$('pins-status').textContent='这里无法记录。请走近街区再试。';return;}
  const existing=this.entries.findIndex(p=>p.kind===kind&&p.source===record.source&&p.floor===record.floor&&
    p.overpass===record.overpass&&p.stair?.part===record.stair?.part&&Math.hypot(p.x-record.x,p.z-record.z)<.11&&Math.abs(p.yaw-record.yaw)<.04&&
    Math.abs(p.pitch-record.pitch)<.04&&p.time===record.time&&(p.season||'summer')===record.season);
  if(existing>=0){$('pins-status').textContent='这里已经记录为「'+this.entries[existing].title+'」。';return;}
  this.entries.unshift(record);this.removed=null;
  this.write('已记录「'+record.title+'」。');this.draw();
 }
 remove(i){
  const [record]=this.entries.splice(i,1);this.removed={record,i};
  this.write('已移除「'+record.title+'」。');this.draw();
 }
 draw(){
  const {entries,city}=this;
  const list=$('pins-list');list.replaceChildren();
  $('pins-undo').hidden=!this.removed;
  $('pins-save').disabled=!!city.driving||!!city.ride||entries.length>=MAX;
  $('pins-name').disabled=$('pins-save').disabled;
  $('pins-save').textContent=city.driving||city.ride?'下车后可记录':entries.length>=MAX?'已满 12 个':'收藏此处';
  $('pins-total').textContent=entries.length+' / '+MAX;
  if(!entries.length)list.append(el('li','还没收藏取景点。桥边、影院、楼层和看台都可以。','pins-empty'));
  for(const [i,record] of entries.entries()){
   const row=el('li');const go=button(null,'pin-go',()=>this.recall(record));
   go.dataset.view=String(i);go.title='回到 '+record.title;
   if(record.photo){
    const image=el('img');image.alt='';image.src=record.photo;go.append(image);
   }
   const text=el('div');text.append(el('strong',record.title),el('small',record.description+' · '+times[record.time]+' / '+seasons[record.season||'summer']));
   go.append(text,el('span','→'));row.append(go);
   const remove=button('移除','pin-remove',()=>this.remove(i));remove.setAttribute('aria-label','移除 '+record.title);
   row.append(remove);list.append(row);
  }
 }
 recall(p){
  if(!valid(p))return;
  const {city,state,guide}=this;
  // Look up the owner of an interior before disturbing the current scene.
  let source=null;
  if(p.kind==='building'){
    const id=city.resolveEntranceId(p.source);
    source=city.catalog.find(b=>b.id===id);
    if(!source&&p.source.startsWith('generated-')&&!city.realChunk(p.cx,p.cz)){
      source=city.generatedBuildings(p.cx,p.cz).find(b=>b.id===p.source);
    }
    if(!source||source.cx!==p.cx||source.cz!==p.cz||Math.abs(p.x-source.x)>10||Math.abs(p.z-source.z)>11){
     $('pins-status').textContent='找不到原先的建筑，已保留当前的位置。';return;
    }
  }
  this.rail.end();guide.end();this.rooms.cancel();city.leaveUpper();
  let fallback=null;
  if(p.kind==='deck'){
    fallback=city.ascend(p.source);
  }else if(p.kind==='building'){
    if(!source.osm){
     city.buildChunk(p.cx,p.cz);source=city.buildings.find(b=>b.id===p.source)??source;
    }
    const door=city.atBuilding(source);
    if(door){
     this.teleport(door);
     fallback=city.enterBuilding()??door;
     if(p.floor>0&&city.active){
      const higher=city.active.directory?city.selectStorey(p.floor):p.floor===1?city.changeFloor():null;
      if(higher)fallback=higher;
     }
    }
  }else{
    city.update(p.x,p.z,.01,p.yaw);fallback={...p};
  }
  if(!fallback){
    this.teleport(this.spawn);this.resume();
    guide.message('已返回中央路','此版本没有对应的入口，请重新记录。');return;
  }
  let target={...(p.kind==='building'&&city.active?city.toStreet(p.x,p.z,p.yaw):{x:p.x,z:p.z,yaw:p.yaw}),pitch:p.pitch,overpass:p.overpass},exact=true;
  const safe=(x,z)=>{
    if(p.overpass)return overpassHeight(x,z)!==null;
    if(p.kind==='building'){
      const room=city.active;
      if(!room)return false;
      const q=city.toRoom(x,z);
      // A clear point beyond the outside of a fitted wall is still outside
      // the room. A previously valid pin from a 20 × 22 room can land there.
      if(Math.abs(q.x-room.x)>=room.width*.5-.04||Math.abs(q.z-room.z)>=room.depth*.5-.04)return false;
    }
    return !this.blocked(x,z,city.doorColliders(x,z,city.collisions(x,z)),.289);
  };
  if(p.kind==='building'&&(!city.active||city.floor!==p.floor)||p.kind==='deck'&&Math.hypot(city.deck.source.x-p.x,city.deck.source.z-p.z)>13){
    target=fallback;exact=false;
  }else if(p.stair?!city.restoreIndoorStair(target.x,target.z,p.stair):!safe(target.x,target.z)){
    exact=false;target=p.kind==='street'?this.spawn:fallback;
    // Building records are room-space coordinates, not world positions
    // suitable for street search. Keep their known-safe doorway/lift fallback.
    if(p.kind!=='building')search:for(let k=1;k<=14;k++)for(let i=0;i<24;i++){
     const dx=.32*k*Math.cos(i*Math.PI/12),dz=.32*k*Math.sin(i*Math.PI/12);
     if(safe(p.x+dx,p.z+dz)){target={...p,x:p.x+dx,z:p.z+dz};break search;}
    }
  }
  this.setTime(p.time);this.setSeason(p.season||'summer');this.teleport(target);this.resume();
  if(!exact)guide.message('位置稍有调整','原处有遮挡，已选择可站立的位置。',3.7);
 }
}
