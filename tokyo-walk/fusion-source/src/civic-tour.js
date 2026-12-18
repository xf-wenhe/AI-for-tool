import {EXHIBITS,realSiteName} from 'city/tokyo-atlas';
import {streetPath,pathLength,WALK_LIMIT} from 'city/tokyo-planner';
import {exhibits} from 'city/civic-catalogue';
const E=(tag,txt)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;return e;};
const stamp=i=>String(i+1).padStart(2,'0');
const panelCSS="#civic-tour{padding:14px 14px 12px;margin:12px 0;background:#123832;color:#f5eddb;border-radius:9px;letter-spacing:.02em}\n#civic-tour header,#civic-tour .civic-act,#civic-tour .civic-pick{display:flex;align-items:center;gap:6px}\n#civic-tour header{justify-content:space-between;margin-bottom:10px}\n#civic-tour header span{font:600 .77rem/1.3 monospace;color:#efd8a4}\n#civic-tour button,#civic-tour select,#civic-jump{min-height:35px;padding:6px 9px;background:#284c44;color:#f8f3df;border:1px solid #9cbaa855;border-radius:5px;font:inherit;cursor:pointer}\n#civic-jump{font-size:.77rem;margin-right:5px;padding:4px 8px;white-space:nowrap;background:#275c4e;color:#f4ecdb}\n#civic-tour .civic-pick button{font-size:1.1rem;line-height:1;min-width:30px}\n#civic-tour select{flex:1;min-width:0;font-size:.9rem;background:#f1eedf;color:#163e34}\n#civic-tour small,#civic-tour p{display:block;margin:6px 0 0;font-size:.73rem;line-height:1.47;color:#bfd4cc}\n#civic-tour .civic-meta{font-size:.78rem;margin:11px 0 0;color:#eabf84}\n#civic-tour .civic-act{margin:12px 0 10px}\n#civic-tour .civic-act button{flex:1;font-size:.81rem}\n#civic-tour .civic-act button:first-child{background:#e8d9ae;color:#213f3b}\n#civic-tour button:disabled{opacity:.5}\n#civic-tour button:hover:not(:disabled),#civic-jump:hover{background:#46675c;color:#fff}\n#civic-tour button.civic-source{margin-top:5px;font-size:.66rem;color:#bfd4cc;min-height:24px;padding:3px 1px;text-decoration:underline;border:0;background:none}\n@media(max-width:480px){#civic-jump{font-size:.67rem;padding:2px 6px;margin-right:0}#map-panel .sheet-heading h2{font-size:.92rem}#map-panel #pins-toggle{padding:6px 8px;font-size:.71rem}}";
const westGate=Object.freeze({x:912,z:228});
const compass=['北','东北','东','东南','南','西南','西','西北'];
function direction(from,to){return compass[(Math.round(Math.atan2(to.x-from.x,from.z-to.z)/(Math.PI/4))+8)%8];}
function meters(d){return d>=1000?(d/1000).toFixed(1)+' km':Math.round(d/5)*5+' m';}
function nearTrail(p){return p.x>=665&&p.x<912&&p.z>=167&&p.z<=313;}
function paintWay(g,pos,scale,range,to,label){
 const dx=to.x-pos.x,dz=to.z-pos.z,limit=range/2-32/scale;
 const t=Math.min(1,limit/Math.max(.001,Math.abs(dx),Math.abs(dz)));
 g.save();
 g.translate((pos.x+dx*t)*scale,(pos.z+dz*t)*scale);
 g.fillStyle='#984c22';g.strokeStyle='#fff5d9';g.lineWidth=2;g.beginPath();g.arc(0,0,13,0,2*Math.PI);g.fill();g.stroke();
 g.fillStyle='#fff9e9';g.font='700 13px sans-serif';g.textAlign='center';g.textBaseline='middle';
 if(t<1){g.rotate(Math.atan2(dx,-dz));g.fillText('↑',0,0);}
 else g.fillText(label,0,1);
 g.restore();
}
function installNavigation(host,panel,pick,bldg,selected,badge){
 const {city,state,guide}=host,btn=E('button','标记步行目标'),clear=E('button','取消导航'),text=E('p');
 const nav=E('div'),hud=E('button');nav.className='civic-way';
 btn.type=clear.type=hud.type='button';btn.id='civic-walk';clear.id='civic-clear';hud.id='civic-hud';hud.hidden=true;
 text.id='civic-walk-tip';text.setAttribute('aria-live','polite');
 btn.setAttribute('aria-describedby',text.id);
 document.querySelector('.overview .readout').before(hud);
 nav.append(btn,clear,text);panel.append(nav);
 let goal=null,guideOwned=null;
 const location=()=>city.mapPosition(state.x,state.z);
 // Merely hovering, selecting or marking never loads a tile or changes the active room.
 const endpoint=b=>{if(!b)return null;const p=city.doorAt(b);return p.inaccessible?null:p;};
 const street=()=>!city.active&&!city.deck&&!city.ride&&state.overpassY===null&&!host.disabled();
 function routeTip(){
  const d=selected(),b=bldg(d),end=endpoint(b),pos=location(),len=end?Math.hypot(end.x-pos.x,end.z-pos.z):0;
  btn.disabled=!end;clear.hidden=!goal;
  if(!end){btn.textContent='步行导航不可用';text.textContent='此街块没有巡游入口。';return;}
  const inRange=len<=WALK_LIMIT&&street(),here=len<1.05&&street();
  btn.textContent=here?'显示到达提示':inRange?'从这里步行':'只标记方位';
  text.textContent=here?(d.lobby?'已到门前：互动开门，再向前走。':'已到门前：仅展示外观。'):
   !street()?'回到街面再规划；现在可先标记方位。':
   inRange?'显示沿街路线，不会传送；可自行走，也可跟走。':
   '在'+direction(pos,end)+'方，直线约 '+meters(len)+'。方位不是通行路线；进入 '+WALK_LIMIT+' 米内可规划。';
 }
 function stopOwned(){
  if(guideOwned&&guide.tour===guideOwned)guide.end();
  guideOwned=null;
 }
 btn.onclick=()=>{
  const d=selected(),b=bldg(d),end=endpoint(b);if(!end)return;
  stopOwned();goal={d,b,end};clear.hidden=false;
  const dist=Math.hypot(end.x-state.x,end.z-state.z);
  let failed=false;
  if(street()&&dist<=WALK_LIMIT&&dist>=1.05){
   const plan=()=>streetPath(city,state,end);
   const path=plan();
   if(path){
    host.rooms.cancel();guide.toEntrance({...b,entry:end},path,plan);guideOwned=guide.tour;
    guide.interrupt();host.resume();
    guide.message(d.name,'沿朱红路线步行约 '+Math.round(pathLength(path))+' 米。'+(d.lobby?'到门前互动开门。':'仅展示外观。'),6);
    host.returnFocus();return;
   }
   failed=true;
  }
  if(street()&&dist<1.05){
   host.resume();guide.message(d.name,d.lobby?'互动开门，再向前走。':'仅展示外观。',4);host.returnFocus();return;
  }
  goal.bearing=true;host.resume();
  if(failed){
   goal.failed=true;
   if(!guide.tour)guide.message(d.name,'未找到连续通路，先依地图方位沿街绕行，再尝试规划。',5);
  }
  host.returnFocus();
 };
 clear.onclick=()=>{stopOwned();goal=null;routeTip();btn.focus({preventScroll:true});};
 hud.onclick=()=>{
  if(!state.running)return;
  host.openModal('map-panel');badge.click();
 };
 const refresh=()=>routeTip();
 pick.addEventListener('keydown',e=>{if(/^(Arrow|Home$|End$|Enter$| $)/.test(e.key)&&!e.metaKey&&!e.ctrlKey&&!e.altKey)e.stopPropagation();});
 badge.addEventListener('click',refresh);
 refresh();
 const target=pos=>{
  if(!street())return null;
  if(goal)return goal.bearing||!guide.tour?goal.end:null;
  return !guide.tour&&nearTrail(pos)?westGate:null;
 };
 return {refresh,clear(){stopOwned();goal=null;routeTip();},draw(g,pos,scale,range){
  const to=target(pos);
  if(to&&Math.hypot(to.x-pos.x,to.z-pos.z)>9)paintWay(g,pos,scale,range,to,goal?stamp(goal.d.index):'展');
 },sync(){
  const pos=location(),to=target(pos),length=to?Math.hypot(to.x-pos.x,to.z-pos.z):0;
  const failed=goal?.failed&&length>=9?'暂无通路 · ':'';
  const label=to?(failed+(goal?stamp(goal.d.index)+' ':'')+(goal?goal.d.name:'建筑巡游')+
    (length<9?' · 已到达':' · '+direction(pos,to)+' '+meters(length))):'';
  hud.hidden=!label||!state.running;
  if(hud.textContent!==label){hud.textContent=label;hud.title=label?label+'；点击打开建筑巡游':'';}
 }};
}


export function installCivicTour(host){
 const {city}=host;
 const style=E('style',panelCSS+'\n'+"\n#civic-tour .civic-way{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:11px}\n#civic-tour #civic-walk{background:#f3e3b7;border-color:#edcb89;color:#25392f;font-weight:700}\n#civic-tour #civic-walk-tip{flex:1 0 100%;margin-top:0}\n#civic-hud{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;width:100%;margin:4px 0 0;padding:4px 5px;line-height:1.3;font-size:11px;font-weight:600;color:#784525;background:#f3e4c3;border:1px solid #d9c7a1;border-radius:3px;pointer-events:auto}\n#civic-hud[hidden],body:has(#venue-panel:not(.hidden)) #civic-hud{display:none}\n#civic-hud:focus-visible,#civic-clear:focus-visible,#civic-walk:focus-visible{outline:2px solid #a65427;outline-offset:2px}\n");document.head.appendChild(style);
 const panel=E('section');panel.id='civic-tour';panel.setAttribute('aria-label','东京建筑漫游');
 const header=E('header'),title=E('strong','建筑漫游'),number=E('span'),note=E('small'),meta=E('div');
 const byline=E('p','从新宿东侧「靖国延伸」向东走两个街区，过路口右转。展区位置与比例为游戏编排，公共内景为模拟。');
 const row=E('div'),prev=E('button','‹'),next=E('button','›'),pick=E('select'),buttons=E('div'),look=E('button','到观景位'),door=E('button'),source=E('button','资料：GO TOKYO ↗（联网查看）');
 const badge=E('button','建筑 50');badge.title='查看东侧巡游区与步行路线';badge.id='civic-jump';badge.type='button';
 badge.onclick=()=>{document.querySelector('[data-pane="place"]').click();panel.scrollIntoView({block:'center'});pick.focus({preventScroll:true});};
 document.getElementById('pins-toggle').before(badge);
 for(const el of [prev,next,look,door])el.type='button';
 prev.setAttribute('aria-label','上一栋');next.setAttribute('aria-label','下一栋');pick.setAttribute('aria-label','选择东京建筑');
 for(const item of exhibits){
  const o=E('option',stamp(item.index)+'   '+item.name);o.value=item.index;pick.append(o);
 }
 const bldg=d=>city.outerPlan(d.cx,d.cz).buildings.find(b=>b.civic?.index===d.index);
 const selected=()=>exhibits[pick.selectedIndex];
 const twins=new Map(EXHIBITS.map(d=>[realSiteName(d),d]));
 const notebook=E('button','前往同一原型的手帖外观');notebook.type='button';
 notebook.onclick=()=>{const d=twins.get(selected().name);if(d)host.guide.visitNotebook(d);};
 let navigation;
 function refresh(){
  const d=selected(),b=bldg(d);
  notebook.hidden=!twins.has(d.name);
  number.textContent=stamp(d.index)+' / '+exhibits.length;
  meta.textContent='原址 '+d.area+' · '+d.use+' ｜ '+(d.lobby?'模拟大厅可步入':'仅展示外观');
  note.textContent=b?d.note:'此街块按旧收藏保留原貌，未放入展区。';
  source.type='button';source.className='civic-source';source.onclick=()=>window.open(d.url,'_blank','noopener,noreferrer');
  source.title=d.url;
  door.disabled=look.disabled=!b;door.textContent=d.lobby?'直达门前 · 可步入':'直达门前 · 仅外观';navigation?.refresh();
 }
 pick.onchange=refresh;
 function cycle(by){pick.selectedIndex=(pick.selectedIndex+by+exhibits.length)%exhibits.length;refresh();}
 prev.onclick=()=>cycle(-1);next.onclick=()=>cycle(1);
 function go(porch){
  const d=selected(),b=bldg(d);if(!b)return;
  host.civicNavigation.clear();host.guide.end();host.rooms.cancel();
  const entry=city.atBuilding(b);if(!entry)return;
  let p=entry;
  if(!porch){
   for(const [dx,dz] of [[-4.6,d.height>48?44:38],[3.5,33],[0,30],[0,25]]){
    const x=b.x+dx,z=b.z+dz;
    if(city.freeAt(x,z,.6)){
     p={x,z,yaw:Math.atan2(dx,dz),pitch:Math.atan2(d.height-1.6,Math.hypot(dx,dz))*.475};break;
    }
   }
  }
  host.teleport(p);host.resume();
 }
 door.onclick=()=>go(true);look.onclick=()=>go(false);
 header.append(title,number);row.className='civic-pick';buttons.className='civic-act';meta.className='civic-meta';
 row.append(prev,pick,next);buttons.append(look,door);panel.append(header,row,meta,note,buttons);
 document.getElementById('venue-places').after(panel);
 navigation=host.civicNavigation=installNavigation(host,panel,pick,bldg,selected,badge);
 panel.append(notebook,byline,source);
 host.guide.clearCivicGoal=()=>navigation.clear();
 host.guide.showCivicSite=name=>{
  const i=exhibits.findIndex(d=>d.name===name);if(i<0)return;
  pick.selectedIndex=i;refresh();panel.scrollIntoView({block:'center'});pick.focus({preventScroll:true});
 };
 refresh();
 return ()=>exhibits.map(d=>({index:d.index,name:d.name,area:d.area,kind:d.use,form:d.form,source:d.url,cx:d.cx,cz:d.cz,publicLobby:!!d.lobby}));
}

export function paintCivic(g,pos,scale,range,city){
 if(pos.x+range*.5<912||pos.x-range*.5>1672||pos.z+range*.5<228||pos.z-range*.5>608)return;
 g.save();
 for(const d of exhibits){
  const x=d.cx*76+22,z=d.cz*76+21;
  if(Math.abs(pos.x-x)>range*.52||Math.abs(pos.z-z)>range*.52||city.outerGenerationAt(x,z)!==3)continue;
  g.fillStyle=d.lobby?'#17453e':'#70594a';g.strokeStyle='#f7e9c5';g.lineWidth=1.8;
  g.beginPath();g.arc(x*scale,z*scale,11.4,0,Math.PI*2);g.fill();g.stroke();
  g.textAlign='center';g.textBaseline='middle';g.fillStyle='#fff7e5';
  g.font='bold 12px sans-serif';g.fillText(stamp(d.index),x*scale,z*scale+.5);
 }
 g.restore();
}

