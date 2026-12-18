import {exhibits as civicSites} from 'city/civic-catalogue';
import { EXHIBITS, ROUTE_NAMES, exhibitAt, viewpoint, realSiteName } from 'city/tokyo-atlas';
import { CELL, planTile } from 'city/tokyo-outer-grid';
// Walks are authored along local metre coordinates in the embedded OSM snapshot.
// Stops and descriptions are original interpretation, not live wayfinding.
import { OVERPASS_PLACES, overpassReserve } from 'city/tokyo-overpass';

export const ROUTES=[
 {
  "slug": "marquee",
  "title": "电影街与一番街",
  "time": "暮色",
  "tag": "01",
  "color": "#b44f36",
  "intro": "从中央路的街口走到银幕下，再绕回红色拱门。",
  "points": [
   [
    -222.4,
    -29.2
   ],
   [
    -211.2,
    -65.7
   ],
   [
    -201.7,
    -99.2
   ],
   [
    -189.4,
    -140.7
   ],
   [
    -186.6,
    -150.1
   ],
   [
    -195.1,
    -152.6
   ],
   [
    -230,
    -163.2
   ],
   [
    -234,
    -158.2
   ],
   [
    -244.1,
    -120.4
   ],
   [
    -245.5,
    -116.1
   ],
   [
    -268.7,
    -39.2
   ],
   [
    -270.1,
    -34.5
   ],
   [
    -272.3,
    -26.5
   ]
  ],
  "notes": {
   "1": [
    "仲见世街口",
    "两侧的招牌渐次留在身后，抬头看，远处的银幕还在巷子的尽头。"
   ],
   "4": [
    "电影广场",
    "走到海报下方再向左拐。影院上方的玻璃楼体向内收了一层，留出一线天光。"
   ],
   "6": [
    "一番街北口",
    "在这里转身看看，街灯的影子落在横巷里。跟着街道一直向南。"
   ],
   "12": [
    "一番街拱门",
    "穿过红色灯带后回头，白色的字和远处的楼群刚好落在同一幅画里。"
   ]
  }
 },
 {
  "slug": "lanterns",
  "title": "黄金街的提灯",
  "time": "雨夜",
  "tag": "02",
  "color": "#a86731",
  "intro": "沿窄巷钻进黄金街，寻找低垂的提灯和屋檐。",
  "points": [
   [
    24.3,
    -41.2
   ],
   [
    29.9,
    -39.1
   ],
   [
    36.2,
    -36.8
   ],
   [
    47.6,
    -32.6
   ],
   [
    52.6,
    -30.8
   ],
   [
    59,
    -28.5
   ],
   [
    70.4,
    -24.3
   ],
   [
    69.6,
    -22.15
   ],
   [
    67.45,
    -16.6
   ],
   [
    65.2,
    -10.75
   ],
   [
    64.7,
    -9.5
   ],
   [
    53.5,
    -13.8
   ],
   [
    42.2,
    -18.2
   ],
   [
    31.1,
    -22.5
   ],
   [
    21.7,
    -26.2
   ],
   [
    19.9,
    -26.9
   ]
  ],
  "notes": {
   "2": [
    "巷口小门",
    "抬头看门框与招牌。这里的巷子很窄，临街的窗户几乎触手可及。"
   ],
   "6": [
    "提灯一列",
    "从挂着提灯的这条路右转，短巷尽头的路要宽一些。"
   ],
   "11": [
    "背街商铺",
    "从这里望回去，细窄的过道把前后两条街缝在一起。"
   ],
   "15": [
    "四季之路",
    "拐进树下的岔道。雨天最容易看清暖色招牌在路面上留下的光。"
   ]
  }
 },
 {
  "slug": "memory",
  "title": "横丁的慢时光",
  "time": "夜晴",
  "tag": "03",
  "color": "#3c7066",
  "intro": "从横丁南端出发，走一圈旧街两侧的窄路。",
  "points": [
   [
    -398.8,
    95.4
   ],
   [
    -402.3,
    70.4
   ],
   [
    -405.8,
    45.3
   ],
   [
    -391.4,
    42.3
   ],
   [
    -381.2,
    91.3
   ],
   [
    -382.1,
    98.7
   ]
  ],
  "notes": {
   "1": [
    "深巷",
    "走近一点，才能看见提灯下收边的黑漆灯座。"
   ],
   "2": [
    "横丁转角",
    "顺着转角向右，窄路上方的电线把一排提灯连在了一起。"
   ],
   "3": [
    "东侧入口",
    "再转一个弯。两条长巷相隔不远，沿途的店面却已换了一轮。"
   ],
   "5": [
    "灯火尽头",
    "走出最后一串灯笼，留一张从亮处往回看的夜景。"
   ]
  }
 }
];
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
for(const tour of ROUTES){
  tour.distance=Math.round(tour.points.reduce((d,p,i,a)=>d+(i?len(a[i-1],p):0),0));
  tour.stops=Object.keys(tour.notes).map(Number);
}
export const LOOKOUTS=[
  {name:'中央路',detail:'影院与高楼',x:-222.4,z:-29.2,yaw:-.29,pitch:.12},
  {name:'黄金街',detail:'窄巷与提灯',x:24.3,z:-41.2,yaw:-1.92,pitch:.01},
  {name:'一番街',detail:'红色街门',x:-273.1,z:-23.6,yaw:-.274,pitch:.249},
  {name:'思出横丁',detail:'旧街小径',x:-398.8,z:98.4,yaw:.14,pitch:.29},
  {name:'靖国通',detail:'两侧车流',x:-161.6,z:-3.14,yaw:1.54,pitch:.078},
  {name:'新宿西口',detail:'茧之塔',x:-620,z:274,yaw:.3,pitch:.8},
  {name:'歌舞伎町塔',detail:'玻璃高塔',x:-217,z:-208.5,yaw:1.02,pitch:.73},
  {name:'花园神社',detail:'鸟居与参道',x:154.47,z:5.984,yaw:1.2983,pitch:.083},
  {name:'新宿御苑',detail:'林荫木桥',x:189.3,z:686.76,yaw:-2.5145,pitch:-.075},
  {name:'大久保公园',detail:'树影与空地',x:-240.1,z:-442.1,yaw:-2.38,pitch:-.055},
  {name:'柏木公园',detail:'楼间小径',x:-574.4,z:-150.5,yaw:1.81,pitch:.1},
  {name:'新宿站',detail:'观景列车',x:-348.9,z:349.2,yaw:1.09,pitch:.13},
 ...OVERPASS_PLACES,
];
// Reserve the photographer's sightline on both curbs, including the
// neighbouring block when it streams in first. At most 50 numeric anchors.
const sightLines=new Map();
function photoLane(x,z,r){
  if(x<11*CELL||x>=21*CELL||z< -6*CELL||z>4*CELL)return false;
  const cx=Math.floor(x/CELL),cz=Math.round(z/CELL);
  const item=exhibitAt(cx,cz);
  if(!item||Math.abs(z-cz*CELL)>10+r)return false;
  if(!sightLines.has(item.id)){
    const plot=planTile(cx,cz).buildings.find(b=>b.exhibit===item);
    sightLines.set(item.id,plot?.x??-Infinity);
  }
  return Math.abs(sightLines.get(item.id)-x)<2.3+r;
}
export function isReserved(x,z,r){
  if(photoLane(x,z,r))return true;
  if(overpassReserve(x,z,r))return true;
  for(const place of LOOKOUTS)if(Math.hypot(x-place.x,z-place.z)<r+1.5)return true;
  for(const t of ROUTES){
    for(let i=1;i<t.points.length;i++){
      const a=t.points[i-1],b=t.points[i];
      if(x<Math.min(a[0],b[0])-2||x>Math.max(a[0],b[0])+2||z<Math.min(a[1],b[1])-2||z>Math.max(a[1],b[1])+2)continue;
      const dx=b[0]-a[0],dz=b[1]-a[1],u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
      if(Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz)<r+.76)return true;
    }
  }
  return false;
}
const $=id=>document.getElementById(id);
const key='tokyo-remaster-v1:tokyo-walk-stamps-v1';
function readBook(){
  try{
    const ids=JSON.parse(localStorage.getItem(key));
    return new Set(Array.isArray(ids)?ids.filter(x=>typeof x==='string'):[]);
  }catch{return new Set();}
}
function node(tag,text,cls=''){
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
}
function button(label,handler,cls=''){
  const b=node('button',label,cls);b.type='button';b.addEventListener('click',handler);return b;
}
function norm(a){return Math.atan2(Math.sin(a),Math.cos(a));}
export class WalkGuide{
  constructor({city,state,teleport,resume,openModal}){
    Object.assign(this,{city,state,teleport,resume,openModal});
    this.book=readBook();this.tour=null;this.index=0;this.follow=false;this.still=0;
    this.messageTime=0;this.memoryOnly=false;this.currentNote=null;
    for(const b of document.querySelectorAll('[data-pane]')){
      b.onclick=()=>this.pane(b.dataset.pane);
    }
    $('guide-leave').onclick=()=>this.end();
    $('guide-walk').onclick=()=>this.toggle();
    $('guide-note-close').onclick=()=>this.dismiss();
    for(const [n,p] of LOOKOUTS.entries()){
      const b=button(p.name,()=>this.visit(p),'place');
      b.dataset.place=n;b.append(node('small',p.detail));$('place-buttons').append(b);
    }
    this.drawJournal();
    this.createAtlas();
  }
  createAtlas(){
    const atlas=node('details','','architecture-atlas');
    atlas.append(node('summary','建筑手帖 · 50 座'));
    atlas.append(node('p','东区五条展街，每条向东走一站就是下一座。外观为缩尺创作，地址与室内均为模拟。'));
    const civicNames=new Set(civicSites.map(x=>x.name));
    const shared=EXHIBITS.filter(x=>civicNames.has(realSiteName(x))).length;
    atlas.append(node('p','本手帖有 '+shared+' 处与建筑漫游取自同一原型，两种建筑演绎分别保留，不重复计入地点数。'));
    for(const [i,title] of ROUTE_NAMES.entries()){
      const list=node('details','');
      list.append(node('summary',String.fromCharCode(65+i)+'　'+title));
      const panel=node('div','','architecture-list');
      for(const item of EXHIBITS.slice(i*10,i*10+10)){
        const go=button(item.number+'　'+item.name,()=>this.visitNotebook(item));
        go.dataset.exhibit=item.id;
        const site=realSiteName(item);
        if(!civicNames.has(site)){panel.append(go);continue;}
        const pair=node('div','','architecture-pair');
        const alternate=button('查看同一原型的展馆资料',()=>this.showCivicSite?.(site));
        alternate.className='architecture-cross';alternate.setAttribute('aria-label',site+'：查看建筑漫游资料');
        pair.append(go,alternate);panel.append(pair);
      }
      list.append(panel);atlas.append(list);
    }
    $('place-buttons').closest('[data-content]').prepend(atlas);
  }
  visitNotebook(item){
    const b=this.city.generatedBuildings(item.cx,item.cz).find(b=>b.exhibit===item);
    if(!b){this.message('本街区保留旧收藏','未放置建筑手帖外观；收藏的入口与布局不变。',6);return;}
    this.clearCivicGoal?.();this.visit(viewpoint(b,CELL));
    this.message(item.name+' · '+item.number+'/50',item.district+'原型　'+item.note,6);
    this.lastExhibit=item.id;
  }
  noticeExhibit(){
    const {x,z}=this.state;
    const item=exhibitAt(Math.floor(x/CELL),Math.round(z/CELL));
    if(!item||Math.abs(z-item.cz*CELL)>18){this.lastExhibit=null;return;}
    if(item.id===this.lastExhibit||this.messageTime>0)return;
    if((x-item.cx*CELL)<3||(x-item.cx*CELL)>CELL-3)return;
    const b=this.city.generatedBuildings(item.cx,item.cz).find(b=>b.exhibit===item);
    if(!b||Math.abs(b.x-x)>14)return;
    this.lastExhibit=item.id;
    this.message(item.name+' · '+item.number+'/50',item.district+'原型　'+item.note,4.7);
  }
  pane(name){
    for(const p of document.querySelectorAll('[data-content]'))p.hidden=p.dataset.content!==name;
    for(const b of document.querySelectorAll('[data-pane]'))b.setAttribute('aria-pressed',String(b.dataset.pane===name));
    if(name==='tour')this.drawJournal();
  }
  drawJournal(){
    const holder=$('tour-options');holder.replaceChildren();
    let n=0;
    for(const [i,t] of ROUTES.entries()){
      const chosen=this.tour===t;
      const row=node('section','','walk-option');
      const title=node('strong',t.tag+'   '+t.title);row.append(title);
      row.append(node('small',t.distance+' m · 推荐'+t.time+' · 4 枚印章'));
      const stamps=node('div','','stamp-row');
      for(const k of t.stops){
        const marked=this.book.has(t.slug+':'+k);
        if(marked)n++;
        const seal=button(t.notes[k][0],()=>{this.note(t,k);this.resume();},'seal');
        seal.setAttribute('aria-label',(marked?'回看：':'未到达：')+t.notes[k][0]);
        seal.disabled=!marked;
        stamps.append(seal);
      }
      row.append(stamps);
      const launch=button(chosen?'回到路线起点':'前往起点',()=>this.start(i),'walk-start');
      launch.dataset.route=i;
      row.append(launch);
      holder.append(row);
    }
    $('tour-count').textContent=n+'/12';
    $('journal-info').textContent=this.memoryOnly?'仅本次浏览有效。':'到站自动盖章，点亮的印章可以回看。';
  }
  start(n){
    this.end();const t=ROUTES[n],p=t.points[0],q=t.points[1];
    const dest={x:p[0],z:p[1],yaw:Math.atan2(p[0]-q[0],p[1]-q[1]),pitch:.085};
    this.city.leaveUpper();this.teleport(dest);this.resume();
    this.tour=t;this.index=1;this.lag=0;this.still=0;
    $('guide').hidden=false;$('guide-title').textContent=t.title;
    this.updateHud();this.message('漫步 '+t.tag+' / '+t.distance+' 米',t.intro+' 你可以自己走，也可以点「跟走」。',5.8);
  }
  toEntrance(building,points,replan){
    this.end();
    const custom=this.tour={title:building.name,slug:'street-path',points,custom:true,
      stops:[points.length-1],replan,blockedCount:0,building};
    this.index=1;this.follow=true;this.still=0;this.lag=0;
    $('guide').hidden=false;
    $('guide-title').textContent=custom.title;
    this.updateHud();
  }
  newPath(){
    const t=this.tour;
    if(!t?.custom)return false;
    const revised=t.replan();
    if(!revised||revised.length<2)return false;
    t.points=revised;t.stops=[revised.length-1];
    this.index=1;this.still=0;this.lag=0;
    return true;
  }
  visit(p){
    this.end();this.city.leaveUpper();this.teleport(p);this.resume();
  }
  end(){
    this.tour=null;this.follow=false;this.currentNote=null;this.dismiss();
    $('guide').hidden=true;
  }
  toggle(){
    if(!this.tour||this.city.active||!this.state.running)return;
    if(this.tour.custom&&!this.follow){
      this.tour.blockedCount=0;
      if(!this.newPath()){this.message('暂时没有通路','先走回街面，再尝试跟走。');return;}
    }
    this.follow=!this.follow;this.lag=0;this.still=0;this.updateHud();
  }
  interrupt(){
    if(this.follow){this.follow=false;this.still=0;this.updateHud();}
  }
  dismiss(){$('guide-note').hidden=true;this.messageTime=0;}
  message(title,body,time=5){
    $('guide-note').hidden=false;
    $('note-heading').textContent=title;$('note-body').textContent=body;
    this.messageTime=time;
  }
  note(t,k,finish=false){
    const [name,text]=t.notes[k];this.message((finish?'走完全程 · ':'')+name,text,finish?7.5:5.2);
  }
  updateHud(){
    const t=this.tour,s=this.state;
    if(!t)return;
    const k=t.stops.find(n=>n>=this.index)??t.stops.at(-1),p=t.points[this.index];
    const d=Math.hypot(p[0]-s.x,p[1]-s.z);
    let walk=d;for(let i=this.index+1;i<=k;i++)walk+=len(t.points[i-1],t.points[i]);
    $('guide-target').textContent=this.city.active?'回到街上可继续':(t.custom?'入口':t.notes[k][0])+' · '+Math.max(1,Math.round(walk))+' m';
    $('guide-turn').style.transform='rotate('+norm(s.yaw-Math.atan2(s.x-p[0],s.z-p[1]))+'rad)';
    $('guide-walk').textContent=this.follow?'停下':'跟走';
    $('guide-walk').disabled=!!this.city.active;
  }
  // Called from the same fixed substeps and collision resolver as WASD.
  step(dt,walk){
    if(this.messageTime>0&&(this.messageTime-=dt)<=0)this.dismiss();
    if(!this.tour&&!this.city.active&&!this.city.passage&&this.state.x>=11*CELL&&this.state.x<21*CELL){
      this.noticeExhibit();
    }
    if(!this.tour||this.city.active)return;
    const t=this.tour,s=this.state,p=t.points[this.index];
    const dx=p[0]-s.x,dz=p[1]-s.z,d=Math.hypot(dx,dz);
    if(this.still>0){this.still-=dt;return;}
    if(d<(this.follow?.045:t.custom?.91:1.42)){
      const done=this.index===t.points.length-1;
      if(t.custom&&done){
        const entry=t.building.entry;
        if(this.follow){
          const diff=norm(entry.yaw-s.yaw);
          s.yaw+=diff*(1-Math.exp(-dt*7.7));
          if(Math.abs(diff)>.046)return;
        }
        this.end();this.message('已到门前',t.title,3.4);return;
      }
      if(!t.custom&&t.notes[this.index]){
        this.book.add(t.slug+':'+this.index);
        try{localStorage.setItem(key,JSON.stringify([...this.book]));}catch{this.memoryOnly=true;}
        this.note(t,this.index,done);this.still=this.follow?1.7:0;
      }
      if(done){this.tour=null;this.follow=false;$('guide').hidden=true;this.drawJournal();return;}
      ++this.index;this.updateHud();return;
    }
    if(!this.follow)return;
    const diff=norm(Math.atan2(-dx,-dz)-s.yaw);
    s.yaw+=diff*(1-Math.exp(-dt*6.4));s.pitch+=(.065-s.pitch)*(1-Math.exp(-dt*4));
    if(Math.abs(diff)>.36)return;
    const speed=Math.min(d,dt*(t.slug==='lanterns'?1.94:2.64));
    const before=d;
    walk(dx*speed/d,dz*speed/d);
    const left=Math.hypot(p[0]-s.x,p[1]-s.z);
    if(left>=before-speed*.04)this.lag+=dt;else this.lag=0;
    if(this.lag>.55){
      if(t.custom&&t.blockedCount++<3&&this.newPath())return;
      this.interrupt();this.message('前面有遮挡','沿地图上的朱红线回到街道，再点「跟走」继续。');
    }
  }
  drawMap(c,pos,scale,range,full){
    const t=this.tour;if(!t)return;
    c.save();c.lineJoin=c.lineCap='round';c.beginPath();
    for(let i=0;i<t.points.length;i++){
      const [x,z]=t.points[i];
      if(!i)c.moveTo(x*scale,z*scale);else c.lineTo(x*scale,z*scale);
    }
    c.strokeStyle='#fff6ed';c.lineWidth=full?13:8;c.stroke();c.strokeStyle='#c94728';c.lineWidth=full?7:4;c.stroke();
    for(const [j,k] of t.stops.entries()){
      const [x,z]=t.points[k];c.beginPath();c.arc(x*scale,z*scale,full?16:6,0,2*Math.PI);
      c.strokeStyle='#fff7ef';c.lineWidth=full?4:2;c.stroke();c.fillStyle=k<this.index?'#246150':'#b4361f';c.fill();
      if(full){c.fillStyle='#fffaee';c.textAlign='center';c.font='bold 19px Georgia';c.fillText(t.custom?'◎':String(j+1),x*scale,z*scale+6);}
    }
    c.restore();
  }
}
