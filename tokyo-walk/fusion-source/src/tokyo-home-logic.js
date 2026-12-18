// Bounded arcade-only room save. Heating, taps and door openings are session
// states, not poses to restore after a reload. Ingredients never disappear when
// a running action is canceled: the tray keeps them until a dish is plated.
export const SAVE_KEY='tokyo-remaster-v1:tokyo-room-actions-v1';
export const CHANNELS=['湾岸夜线','隅田川气象'];
export const MODES={gentle:[9,16.5],quick:[4,6.5]};
const LIMIT=24, MAX_CARRIED=3;
const EMPTY_ROOM=Object.freeze({tv:false,channel:0,caption:false,stock:3,cold:null,tray:false,dish:null});
const EMPTY_BAG=Object.freeze({raw:0,meal:null});
const validKey=key=>typeof key==='string'&&(/^[a-zA-Z0-9_-]{1,88}:[0-9]{1,3}$/.test(key)||/^generated--?[0-9]{1,7}:-?[0-9]{1,7}:[0-9]{1,3}:[0-9]{1,3}$/.test(key));
const integer=(n,lo,hi)=>Number.isSafeInteger(n)?Math.max(lo,Math.min(hi,n)):lo;
const meal=x=>x==='bento'||x==='overdone'?x:null;
const cleanRoom=r=>({tv:r?.tv===true,channel:integer(r?.channel,0,CHANNELS.length-1),caption:r?.caption===true,
 stock:r?.stock===undefined?3:integer(r.stock,0,4),cold:meal(r?.cold),tray:r?.tray===true,dish:meal(r?.dish)});
export function restoreHome(serialized){
  const fresh=()=>({rooms:{},order:[],bag:{...EMPTY_BAG}});
  if(typeof serialized!=='string'||serialized.length>16384)return fresh();
  let raw;
  try{raw=JSON.parse(serialized);}catch{return fresh();}
  if(raw?.version!==1||!Array.isArray(raw.rooms))return fresh();
  const state=fresh();
  state.bag={raw:integer(raw.bag?.raw,0,MAX_CARRIED),meal:meal(raw.bag?.meal)};
  for(const item of raw.rooms.slice(-LIMIT)){
    if(!Array.isArray(item)||!validKey(item[0])||Object.hasOwn(state.rooms,item[0]))continue;
    state.rooms[item[0]]=cleanRoom(item[1]);state.order.push(item[0]);
  }
  return state;
}
export function serializeHome(model){
  return JSON.stringify({version:1,rooms:model.order.map(k=>[k,model.rooms[k]]),bag:model.bag});
}
export function roomState(model,key){return Object.hasOwn(model.rooms,key)?model.rooms[key]:EMPTY_ROOM;}
export function homeAction(model,key,action,grade){
  const r=roomState(model,key), b=model.bag;
  const keep=msg=>({model,ok:false,msg});
  if(!validKey(key))return keep('此处没有可用设备');
  function commit(rPatch,bPatch,msg){
    const rooms={...model.rooms,[key]:{...r,...rPatch}};
    const order=[...model.order.filter(k=>k!==key),key];
    if(order.length>LIMIT){
      // Don't evict a room carrying food: otherwise revisits would duplicate
      // or lose the inventory. Pure viewing preferences are safely evictable.
      const i=order.findIndex(k=>k!==key&&rooms[k].stock===3&&!rooms[k].cold&&!rooms[k].tray&&!rooms[k].dish);
      if(i<0)return keep('设备记录已满，先收好已有的料理');
      delete rooms[order.splice(i,1)[0]];
    }
    return {model:{rooms,order,bag:{...b,...bPatch}},ok:true,msg};
  }
  switch(action){
    case 'power':return commit({tv:!r.tv},{},r.tv?'电视已关闭':'正在播放「'+CHANNELS[r.channel]+'」');
    case 'channel':return r.tv?commit({channel:(r.channel+1)%CHANNELS.length},{},'已切换到下一个频道'):keep('请先打开电视');
    case 'caption':return r.tv?commit({caption:!r.caption},{},r.caption?'已关闭字幕':'已显示字幕'):keep('请先打开电视');
    case 'take':
      return r.stock===0?keep('原料层已经空了'):b.raw===MAX_CARRIED?keep('随身袋已满'):commit({stock:r.stock-1},{raw:b.raw+1},'取出一份备料');
    case 'return':
      return b.raw===0?keep('随身袋没有备料'):r.stock>=4?keep('原料层已满'):commit({stock:r.stock+1},{raw:b.raw-1},'归还一份备料');
    case 'cold-in':
      return !b.meal?keep('随身袋没有成品'):r.cold?keep('冷藏架已有成品'):commit({cold:b.meal},{meal:null},'成品已放入冷藏架');
    case 'cold-out':
      return !r.cold?keep('冷藏架没有成品'):b.meal?keep('随身袋已有一份成品'):commit({cold:null},{meal:r.cold},'取出冷藏的成品');
    case 'prep':
      return !b.raw?keep('先在冰箱取备料'):r.tray?keep('托盘已有备料'):commit({tray:true},{raw:b.raw-1},'已把备料放在料理托盘');
    case 'unprep':
      return !r.tray?keep('托盘是空的'):b.raw>=MAX_CARRIED?keep('随身袋已满'):commit({tray:false},{raw:b.raw+1},'已收回料理备料');
    case 'plate':
      return !r.tray?keep('没有准备食材'):r.dish?keep('先取走出餐盘上的成品'):!meal(grade)?keep('现在还没有熟，继续等待或取消'):
        commit({tray:false,dish:grade},{},grade==='bento'?'做好一份晚风便当':'做出一份焦边便当');
    case 'dish-out':
      return !r.dish?keep('出餐盘没有成品'):b.meal?keep('先存放随身袋里的成品'):commit({dish:null},{meal:r.dish},'端走成品');
    default:return keep('没有这个操作');
  }
}
export function cookStage(task){
  if(!task||!Object.hasOwn(MODES,task.mode))return {name:'待机',phase:'idle',progress:0,grade:null};
  const [ready,burn]=MODES[task.mode];
  const elapsed=Math.max(0,task.elapsed)||0;
  if(elapsed>=burn)return {name:'已经过火',phase:'overdone',progress:1,grade:'overdone'};
  if(elapsed>=ready)return {name:'正好可以出餐',phase:'ready',progress:1,grade:'bento'};
  return {name:'加热中',phase:'heating',progress:Math.min(.99,elapsed/ready),grade:null};
}
export const mealName=m=>m==='bento'?'晚风便当':m==='overdone'?'焦边便当':'无';
export function loadHome(storage){try{return restoreHome(storage.getItem(SAVE_KEY));}catch{return restoreHome();}}
export function saveHome(storage,data){try{storage.setItem(SAVE_KEY,serializeHome(data));return true;}catch{return false;}}

// Canonical line of reach includes solid wall/furniture boxes. Endpoints sit in
// front of their equipment; a candidate can never look through another box.
export function lineClear(x0,z0,x1,z1,boxes){
  const dx=x1-x0,dz=z1-z0;
  for(const c of boxes){
    let start=0,end=.9999;
    if(Math.abs(dx)<1e-7){if(x0<c.minX||x0>c.maxX)continue;}
    else{
      const lo=(c.minX-x0)/dx,hi=(c.maxX-x0)/dx;
      start=Math.max(start,Math.min(lo,hi));end=Math.min(end,Math.max(lo,hi));
    }
    if(Math.abs(dz)<1e-7){if(z0<c.minZ||z0>c.maxZ)continue;}
    else{
      const lo=(c.minZ-z0)/dz,hi=(c.maxZ-z0)/dz;
      start=Math.max(start,Math.min(lo,hi));end=Math.min(end,Math.max(lo,hi));
    }
    if(start<=end)return false;
  }
  return true;
}
export function segmentDistanceSquared(x,z,ax,az,bx,bz){
  const dx=bx-ax,dz=bz-az;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
  return (x-ax-t*dx)**2+(z-az-t*dz)**2;
}
