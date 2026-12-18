import {exhibits} from 'city/civic-catalogue';
import { streetPath, pathLength, WALK_LIMIT } from 'city/tokyo-planner';

const $=id=>document.getElementById(id);
const names={restaurant:'餐厅',office:'写字楼',hotel:'酒店',residence:'公寓',store:'便利店',gallery:'美术馆',library:'图书馆'};
const aliases={
  'osm-852000385':'东急歌舞伎町塔 歌舞伎町大厦 高空看台',
  'osm-145495557':'茧之塔 高空看台',
  'osm-137626285':'损保日本总部 高空看台',
  'osm-170267549':'东宝大楼 电影院 中央路',
  'osm-852487410':'花园神社 花园神社拜殿',
};
const convert={園:'园',社:'社',廳:'厅',栄:'荣',楽:'乐',東:'东',会:'会',駅:'站',廣:'广',広:'广',
  場:'场',國:'国',學:'学',銀:'银',龍:'龙',館:'馆',藝:'艺',畫:'画',議:'议',區:'区',醫:'医',電:'电',
  沢:'泽',倉:'仓',書:'书',萬:'万',湯:'汤',島:'岛',桜:'樱',橋:'桥',臺:'台',鳥:'鸟',急:'急',車:'车'};
const fold=s=>Array.from(s.normalize('NFKC').toLowerCase().replace(/[\s・·‐_.-]+/g,'')).map(ch=>convert[ch]??ch).join('');
const rangeOf=(p,b)=>Math.hypot(p.x-b.x,p.z-b.z);
const label=b=>b.venue==='cinema'?'模拟影院':b.precinct?'神社建筑':names[b.type];
// Purpose belongs to the real landmark, not the reused interior layout.
const civicNames=exhibits.map(d=>({d,text:fold(d.name+' '+d.area+' '+d.use)}));
const hasDoor=b=>b.civic?!!b.civic.lobby&&(!b.doorFitDone||!!b.walkableDoor):!!(b.walkableDoor||b.entryFit);
const note=b=>b.civic?'建筑巡游 · 原址 '+b.civic.area+' · '+b.civic.use:!b.osm?'程序街区 '+label(b):b.generatedName?'模拟 '+label(b):label(b);
const distance=m=>m>999?(m/1000).toFixed(1)+' km':Math.max(1,Math.round(m))+' m';
export class AddressBook{
  constructor({state,city,guide,teleport,resume,draw}){
    Object.assign(this,{state,city,guide,teleport,resume,draw});
    this.index=city.catalog.map(b=>({b,text:fold(b.name+' '+(aliases[b.id]||'')+' '+label(b))}));
    this.selected=null;this.route=null;this.first=null;
    $('find-building').oninput=()=>this.search();
    $('find-building').onkeydown=e=>{
      if(e.code==='Enter'&&!e.isComposing&&this.first){e.preventDefault();this.select(this.first);}
    };
    $('address-clear').onclick=()=>{this.reset();this.draw();};
    $('address-walk').onclick=()=>{
      if(!this.selected||!this.route)return;
      const b=this.selected;
      this.guide.toEntrance(b,this.route,()=>streetPath(this.city,this.state,b.entry));
      this.resume();
    };
    $('address-visit').onclick=()=>{
      if(!this.selected)return;
      const point=this.city.atBuilding(this.selected);
      if(point){this.guide.end();this.teleport(point);this.resume();}
    };
    $('full-map').onclick=e=>{
      const r=e.currentTarget.getBoundingClientRect(),p=this.city.mapPosition(this.state.x,this.state.z);
      const x=p.x+((e.clientX-r.left)/r.width-.5)*255;
      const z=p.z+((e.clientY-r.top)/r.height-.5)*255;
      const b=this.city.pickedBuilding(x,z);
      if(b){this.guide.pane('rooms');this.select(b);}
    };
  }
  reset(){
    this.route=null;this.selected=null;this.first=null;
    $('find-building').value='';$('address-clear').hidden=true;
    $('address-hits').replaceChildren();$('address-choice').hidden=true;
    $('near-rooms').hidden=false;
  }
  search(){
    const q=fold($('find-building').value);
    if(!q){this.reset();this.draw();return;}
    this.selected=null;this.route=null;
    $('near-rooms').hidden=true;$('address-choice').hidden=true;$('address-clear').hidden=false;
    const hits=$('address-hits');hits.replaceChildren();
    const p=this.city.mapPosition(this.state.x,this.state.z);
    const generated=this.city.nearbyOuterPlaces(p.x,p.z).filter(b=>!b.civic).map(b=>({b,text:fold(b.name+' '+label(b))}));
    // Resolve only matching, live-layout descriptions. A protected historic tile
    // has no matching civic parcel. Searching must never build a chunk or enter it.
    for(const {d,text} of civicNames){
      if(!text.includes(q))continue;
      const b=this.city.outerPlan(d.cx,d.cz).buildings.find(v=>v.civic?.index===d.index);
      if(b)generated.push({b,text});
    }
    const found=[...this.index,...generated].filter(o=>o.text.includes(q)).map(({b,text})=>({
      b,d:rangeOf(p,b),rank:(fold(b.name)===q?-2:text.startsWith(q)?-1:0)
    })).sort((a,b)=>a.rank-b.rank||a.d-b.d);
    if(!found.length){
      hits.textContent='没有匹配的建筑。试试“花园神社”或“东宝”。';
      this.first=null;this.draw();return;
    }
    this.first=found[0].b;
    for(const {b,d}of found.slice(0,6)){
      const btn=document.createElement('button'),sub=document.createElement('small');btn.type='button';
      btn.dataset.address=b.id;btn.textContent=b.name;
      sub.textContent=note(b)+(b.civic?(hasDoor(b)?' · 模拟大厅':' · 仅展示外观'):'')+' · '+distance(d);btn.append(sub);
      btn.onclick=()=>this.select(b);hits.append(btn);
    }
    this.draw();
  }
  select(b){
    const p=this.city.mapPosition(this.state.x,this.state.z),entry=this.city.doorAt(b);
    this.selected=b;this.route=null;this.first=null;
    $('address-hits').replaceChildren();$('address-clear').hidden=false;
    $('near-rooms').hidden=true;$('address-choice').hidden=false;
    $('address-name').textContent=b.name;
    const d=rangeOf(p,entry),closed=!!entry.inaccessible;
    const access=hasDoor(b)&&!closed,word=access?'入口':'外观';
    $('address-detail').textContent=note(b)+' · '+(b.civic?(access?'模拟大厅可步入':'仅展示外观'):(access?'可推门，模拟内景':'仅看外观'))+(closed?'':' · 直线 '+distance(d));
    $('address-visit').textContent=access?'直达入口':'前往外观';
    let reason='';
    if(closed)reason='这座建筑周围太窄，只能从外部参观。';
    else if(this.city.active||this.city.deck||this.city.ride)reason='回到街面后可规划步行路线。';
    else if(d>WALK_LIMIT)reason='步行规划范围为 '+WALK_LIMIT+' 米，可以直接前往'+word+'。';
    else if(d<1.05)reason=access?'已经在门前。开门后向前走。':'已经在这座楼前。';
    else{
      this.route=streetPath(this.city,this.state,entry);
      if(this.route)reason='沿街步行约 '+Math.round(pathLength(this.route))+' 米。移动或转头就能暂停。';
      else reason='附近未找到连续步行通道，可以直接前往'+word+'。';
    }
    $('address-tip').textContent=reason;
    $('address-walk').disabled=!this.route;$('address-visit').disabled=closed;
    this.draw();
    if(innerWidth<=680)$('address-choice').scrollIntoView({block:'nearest'});
  }
  paint(c,center,scale){
    if(!this.selected||document.querySelector('[data-content=rooms]').hidden)return;
    const b=this.selected,e=b.entry,access=hasDoor(b)&&!e.inaccessible;
    c.save();c.lineJoin=c.lineCap='round';
    c.beginPath();
    b.polygon.forEach(([x,z],i)=>i?c.lineTo(x*scale,z*scale):c.moveTo(x*scale,z*scale));c.closePath();
    c.fillStyle='#b95536b8';c.fill();c.strokeStyle='#842d18';c.lineWidth=4;c.stroke();
    if(this.route){
      c.beginPath();this.route.forEach(([x,z],i)=>i?c.lineTo(x*scale,z*scale):c.moveTo(x*scale,z*scale));
      c.strokeStyle='#fffdf2';c.lineWidth=10;c.stroke();c.strokeStyle='#c24b29';c.lineWidth=5;c.stroke();
    }
    if(!access){c.restore();return;}
    const dx=e.x-center.x,dz=e.z-center.z,k=Math.min(1,113/Math.max(.001,Math.abs(dx),Math.abs(dz)));
    c.translate((center.x+dx*k)*scale,(center.z+dz*k)*scale);
    c.strokeStyle='#fff8ea';c.fillStyle='#253e37';c.lineWidth=4;
    c.beginPath();c.arc(0,0,19,0,Math.PI*2);c.fill();c.stroke();
    c.fillStyle='#fff';c.font='600 23px Georgia';c.textAlign='center';
    if(k<1)c.rotate(Math.atan2(dx,-dz));
    c.fillText(k<1?'↑':'◎',0,8);
    c.restore();
  }
}
