import { fixtureStops } from 'city/tokyo-home-actions';
// Indoor directions. The plan, path search and physical movement share the
// exact same walls and furniture, including each floor's changed arrangement.
// No camera teleport: the planner returns straight, walkable subsegments only.
const $=id=>document.getElementById(id);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
function segment(a,b,obstacles,blocked,radius=.329){
  const steps=Math.ceil(distance(a,b)/.05);
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    if(blocked(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,obstacles,radius))return false;
  }
  return true;
}
function plan(start,target,origin,obstacles,blocked){
  if(segment(start,target,obstacles,blocked))return [target];
  const pitch=.2,x0=origin.x-origin.width*.5+.36,z0=origin.z-origin.depth*.5+.36;
  const nx=Math.ceil((origin.width-.72)/pitch)+1,nz=Math.ceil((origin.depth-.72)/pitch)+1,size=nx*nz;
  const prev=new Int32Array(size).fill(-2),queue=new Int32Array(size);
  const points=Array.from({length:size},(_,index)=>({x:x0+index%nx*pitch,z:z0+Math.floor(index/nx)*pitch}));
  let best=Infinity,first=-1;
  for(let j=0;j<size;j++){
    const p=points[j],d=distance(p,start);
    if(d>=best||d>.86||blocked(p.x,p.z,obstacles,.332))continue;
    if(segment(start,p,obstacles,blocked,.291)){best=d;first=j;}
  }
  if(first<0)return [];
  let head=0,tail=1,last=-1;
  prev[first]=-1;queue[0]=first;
  for(;head<tail;head++){
    const j=queue[head],p=points[j];
    if(distance(p,target)<.6&&segment(p,target,obstacles,blocked)){last=j;break;}
    for(const neighbor of [j-1,j+1,j-nx,j+nx]){
      if(neighbor<0||neighbor>=size||prev[neighbor]!==-2)continue;
      const q=points[neighbor];
      if(Math.abs(q.x-p.x)>.21)continue;
      if(blocked(q.x,q.z,obstacles,.332)){prev[neighbor]=-3;continue;}
      prev[neighbor]=j;queue[tail++]=neighbor;
    }
  }
  if(last<0)return [];
  const steps=[target];for(let at=last;at!==-1;at=prev[at])steps.push(points[at]);
  steps.reverse();
  const result=[];let here=start;
  for(let i=0;i<steps.length;){
    let far=steps.length-1;
    while(far>i&&!segment(here,steps[far],obstacles,blocked))far--;
    result.push(steps[far]);here=steps[far];i=far+1;
  }
  return result;
}
const target=(b,key,label,x,z,yaw)=>({key,label,x:b.x+x,z:b.z+z,yaw});
function stops(city){
  const b=city.active;
  if(!b||city.onIndoorStair)return [];
  if(b.interior.userData.riseStops)return b.interior.userData.riseStops;
  const zones=b.interior.userData.roomZones;
  if(b.compact||city.hasStreetWindows){
    const list=[target(b,'main',zones[1].label,0,Math.min(b.depth*.24,b.depth*.5-.53),-.14)];
    const rearDepth=Math.max(.75,b.depth*.5-.96);
    const stair=city.indoorStairStop;
    if(stair)list.push(...city.indoorWindowStops);
    if(stair)list.push({key:'stairs',label:city.floor?'实体楼梯 · 下到1F':'实体楼梯 · 上到2F',x:stair.x,z:stair.z,yaw:stair.yaw});
    if(!stair&&b.depth>2.95)list.push(target(b,'rear',zones[0].label,0,-rearDepth,0));
    if(city.roomLift)list.push(city.liftApproach??target(b,'lift',city.floor?'电梯回一楼':'楼层电梯',city.roomLift.x+.24/(city.passage?.sx??1),city.roomLift.z,.9));
    if(!city.floor){
      // A short non-compact hall is a scaled 22 m layout. Leave half an
      // actual metre before its closed sliding door, not 0.39 plan units.
      const p=city.passage,offset=b.riseGrid&&p?.plan&&p.sz<.90&&!p.motion.hinged ? .50/p.sz : .39;
      list.push(target(b,'exit','返回街道',0,b.depth*.5-offset,Math.PI));
    }
    list.push(...fixtureStops(b));
    return list;
  }
  const list=[
    target(b,'main',zones[2].label,0,3,-.29),
    target(b,'rear',zones[0].label,0,-3.52,b.venue==='cinema'?.261:.48),
    target(b,'wash','卫生间',zones[1].x,-6.7,.92),
    city.liftApproach??target(b,'lift',b.directory?'楼层电梯（'+b.directory.length+' 层）':city.floor?'电梯回一楼':'电梯至二楼',-7.6,8.89,Math.PI*.52)
  ];
  if(!city.roomLift)list.splice(3,1);
  if(!city.floor)list.push(target(b,'exit','返回街道',0,9.7,Math.PI));
  list.push(...fixtureStops(b));
  return list;
}
export class RoomGuide{
  constructor({city,state,guide,openModal,resume,blocked}){
    Object.assign(this,{city,state,guide,openModal,resume,blocked});
    this.path=[];this.targets=[];this.i=0;this.goal=null;this.lag=0;
    $('floor-toggle').onclick=()=>this.goal?this.cancel():this.open();
    $('floor-close').onclick=resume;
  }
  updateHud(){
    const b=this.city.active,deck=this.city.deck;
    const control=$('floor-toggle');control.hidden=!b||this.city.onIndoorStair;
    if(!b)return;
    $('guide').hidden=true;
    const text=this.goal?'停下 · '+this.goal.label:(matchMedia('(pointer:coarse)').matches?'楼层导览':'R  楼层导览');
    if(control.textContent!==text)control.textContent=text;
  }
  open(){
    if(!this.city.active||this.city.onIndoorStair||!this.state.running)return;
    this.cancel();this.guide.interrupt();
    this.targets=stops(this.city);
    $('floor-title').textContent=(this.city.floor+1)+'F / '+(this.city.active.riseGrid?'共 '+this.city.active.storeys+' 层 · 模拟':'楼层导览');
    $('floor-location').textContent=this.city.active.name;
    const list=$('floor-stops');list.replaceChildren();
    for(const p of this.targets){
      const item=document.createElement('button');
      item.type='button';item.dataset.stop=p.key;item.textContent=p.label;
      const arrow=document.createElement('span');arrow.textContent='→';
      item.append(arrow);
      item.onclick=()=>this.go(p);
      item.onmouseenter=()=>this.preview(p);
      item.onfocus=()=>this.preview(p);
      list.append(item);
    }
    $('floor-tip').textContent=this.city.active.riseGrid?'点「楼层电梯」走到梯前，再按互动选层。楼层按游戏外观模拟，不代表现实开放。':this.city.active.directory?'各层是不同场所。步行到楼层电梯旁，互动选层。':this.city.hasStreetWindows?'可走到梯口，再沿可见踏步上下；电梯也可用。':'选择目的地后会沿通道步行。移动或转头即可停下。';
    this.openModal('floor-panel');this.draw($('floor-map'),true);
  }
  find(p){
    const {city,state}=this;
    const q=city.toRoom(state.x,state.z,state.yaw);
    const obstacles=city.active.roomColliders??[];
    const sx=city.upperFrame?.sx??city.passage?.sx??1,sz=city.upperFrame?.sz??city.passage?.sz??1;
    // The window and fitted floor already agree in metre space. A player
    // pressed against glass must be able to step away at the walking radius.
    const safe=city.hasStreetWindows
      ?(x,z,list,r)=>list.some(c=>{
        const dx=Math.max(c.minX-x,0,x-c.maxX)*sx,dz=Math.max(c.minZ-z,0,z-c.maxZ)*sz;
        return dx*dx+dz*dz<r*r;
      })
      :(x,z,list,r)=>this.blocked(x,z,list,r/Math.min(sx,sz));
    return plan(q,p,city.active,obstacles,safe);
  }
  preview(p){
    if(!this.city.active||this.state.modal!=='floor-panel')return;
    this.draw($('floor-map'),true,this.find(p));
  }
  cancel(){
    this.path=[];this.goal=null;this.i=0;this.lag=0;
    if(this.city.active)this.updateHud();
    else $('guide').hidden=!this.guide.tour;
  }
  go(p){
    const path=this.find(p);
    if(!path.length){
      $('floor-tip').textContent='这里转身有点窄，请先走到过道，再选择目的地。';return;
    }
    this.goal=p;this.path=path;this.i=0;this.lag=0;this.guide.dismiss();
    this.resume();this.updateHud();
  }
  step(dt,walk){
    if(!this.goal)return;
    if(!this.city.active){this.cancel();return;}
    const s=this.state,local=this.path[this.i],p=this.city.toStreet(local.x,local.z);
    const dx=p.x-s.x,dz=p.z-s.z,d=Math.hypot(dx,dz);
    const final=d<.024&&this.i===this.path.length-1;
    if(d<.024&&!final){this.i++;return;}
    const diff=angle((final?this.goal.yaw+(this.city.passage?.frame.yaw??0):Math.atan2(-dx,-dz))-s.yaw);
    s.yaw+=diff*(1-Math.exp(-dt*7.2));s.pitch+=(-.095-s.pitch)*(1-Math.exp(-dt*5));
    if(final){
      if(Math.abs(diff)<.042)this.cancel();
      return;
    }
    if(Math.abs(diff)>.38)return;
    const speed=Math.min(d,dt*2.22);
    walk(dx*speed/d,dz*speed/d);
    if(Math.hypot(p.x-s.x,p.z-s.z)>=d-speed*.06)this.lag+=dt;else this.lag=0;
    if(this.lag>.6){
      this.cancel();this.guide.message('暂时过不去','请先走到过道，再打开楼层导览。');
    }
  }
  draw(target,full=false,route=this.path.slice(this.i)){
    const {city,state}=this,b=city.active??city.deck?.source;
    if(!b)return;
    const c=target.getContext('2d'),size=target.width,deck=!!city.deck;
    const scale=size/(deck?21:Math.max(b.width,b.depth)+3);
    const x=p=>size*.5+(p-b.x)*scale,z=p=>size*.5+(p-b.z)*scale;
    const w=scale*(deck?17.6:b.width),d=scale*(deck?14.66:b.depth);
    const pos=deck?state:city.toRoom(state.x,state.z,state.yaw);
    c.save();c.fillStyle='#e3e2d8';c.fillRect(0,0,size,size);
    c.fillStyle='#faf7ed';c.strokeStyle='#44544b';c.lineWidth=full?6:3;
    c.fillRect((size-w)/2,(size-d)/2,w,d);c.strokeRect((size-w)/2,(size-d)/2,w,d);
    if(!deck){
      for(const [i,r] of b.interior.userData.roomZones.entries()){
        c.fillStyle=i===1?'#c2d7d5':i===2?'#f3ecdb':'#d5dac9';
        c.fillRect(x(b.x+r.x-r.w/2),z(b.z+r.z-r.d/2),r.w*scale,r.d*scale);
      }
    }
    for(const box of deck?city.collisions(state.x,state.z):b.roomColliders){
      if(!Number.isFinite(box.minX))continue;
      const width=(box.maxX-box.minX)*scale,depth=(box.maxZ-box.minZ)*scale;
      c.fillStyle=Math.min(width,depth)<scale*.24?'#526458':'#aba69b';
      c.fillRect(x(box.minX),z(box.minZ),Math.max(width,2),Math.max(depth,2));
    }
    const text=(label,xx,zz,bg='#344f43')=>{
      const fontSize=full?27:18;
      c.font='600 '+fontSize+'px "Microsoft YaHei",system-ui';
      const block=c.measureText(label).width+fontSize*.77;
      const start=Math.min(size-block-3,Math.max(3,xx-block/2));
      c.fillStyle=bg;c.beginPath();c.roundRect(start,zz-fontSize*.72,block,fontSize*1.49,fontSize*.19);c.fill();
      c.fillStyle='#fffaf0';c.textAlign='center';c.textBaseline='middle';c.fillText(label,start+block/2,zz);
    };
    if(deck)text('电梯',x(b.x-3.5),z(b.z));
    else{
      for(const [i,r]of b.interior.userData.roomZones.entries()){
        if(city.upperFrame){if(full||i===1)text(r.label,x(b.x+r.x),z(b.z+r.z));continue;}
        if(!full&&i===2||b.compact&&i!==1)continue;
        text(i===1&&!full&&!b.compact?'洗手间':r.label,x(b.x+r.x),z(b.z+(b.compact?r.z:i===2?2.1:-8.55)),i===1?'#41696b':'#546853');
      }
      if(city.roomLift)text('电梯',x(b.x+city.roomLift.x),z(b.z+city.roomLift.z));
      if(city.floor===0)text('出口',x(b.x),z(b.z+b.depth*.5-.33),'#a34a2b');
    }
    if(route.length){
      c.lineJoin='round';c.lineCap='round';c.strokeStyle='#c55435';c.lineWidth=full?8:4;
      c.beginPath();c.moveTo(x(pos.x),z(pos.z));
      for(const p of route)c.lineTo(x(p.x),z(p.z));
      c.stroke();
      const p=route.at(-1);
      c.fillStyle='#c55435';c.beginPath();c.arc(x(p.x),z(p.z),full?13:6,0,Math.PI*2);c.fill();
    }
    c.translate(x(pos.x),z(pos.z));c.rotate(-pos.yaw);
    const unit=full?19:10;
    c.beginPath();c.moveTo(0,-1.45*unit);c.lineTo(unit,unit);c.lineTo(0,.55*unit);c.lineTo(-unit,unit);c.closePath();
    c.strokeStyle='#fffaf1';c.lineWidth=full?6:4;c.stroke();c.fillStyle='#b94427';c.fill();
    c.restore();
  }
}
