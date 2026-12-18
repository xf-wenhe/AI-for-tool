import {overpassHeight,overpassMaterialAt} from 'city/tokyo-overpass';

export const PREFIX='tokyo-remaster-v1:';
export const FORMAT='tokyo-city-walk-local-save';
export const MAX_FILE=2100000;
export const groups=Object.freeze([
  Object.freeze(['tokyo-walk-settings','画质与漫步设置']),
  Object.freeze(['tokyo-walk-stamps-v1','步道印章']),
  Object.freeze(['tokyo-walk-pins-v1','取景收藏']),
  Object.freeze(['tokyo-walk-bicycles-v1','自行车停放点']),
  Object.freeze(['tokyo-walk-venue-scores-v1','场馆成绩']),
  Object.freeze(['tokyo-room-actions-v1','房间与随身物品'])
]);
const labels=new Map(groups);
const keyName=k=>PREFIX+k;
const fields=(x,required,optional=[])=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
  required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const int=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const str=(s,n)=>typeof s==='string'&&s.length<=n;
const bool=x=>typeof x==='boolean';
const member=(...values)=>x=>values.includes(x);
const row=(x,checks)=>fields(x,Object.keys(checks))&&Object.entries(checks).every(([k,f])=>f(x[k]));
const when=(r,k,fn)=>!Object.hasOwn(r,k)||fn(r[k]);
const knownVenue=['arcade','pool','tennis'];
const time=member('afternoon','golden','blue','night','rain'),season=member('spring','summer','fall');
const settings={
  life:bool,level:x=>range(x,0,1),season,steady:bool,fov:member(58,68,78),
  quality:member('high','balanced','low'),mouseMode:member('drag','direct','immersive'),
  sensitivity:x=>range(x,.3,2),time
};
const sourcePattern=/^(?:osm-\d{1,16}|generated--?\d{1,7}:-?\d{1,7}:\d{1,3})$/u;
const roomPattern=/^(?:[a-zA-Z0-9_-]{1,88}:[0-9]{1,3}|generated--?[0-9]{1,7}:-?[0-9]{1,7}:[0-9]{1,3}:[0-9]{1,3})$/u;
const photo=s=>str(s,141999)&&(s===''||s.startsWith('data:image/jpeg;base64,/9j/')&&(s.length-23)%4===0&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/u.test(s));
const pin=p=>{
  const required=['kind','floor','time','title','description','x','z','yaw','pitch','photo'];
  if(!fields(p,required,['season','source','cx','cz','generation','stair','overpass']))return false;
  return ['street','building','deck'].includes(p.kind)&&int(p.floor,0,p.kind==='building'&&!p.stair?90:5)&&time(p.time)&&
    str(p.title,48)&&str(p.description,148)&&range(p.x,-1e6,1e6)&&range(p.z,-1e6,1e6)&&
    Number.isFinite(p.yaw)&&Math.abs(p.yaw)<1e6&&range(p.pitch,-1.351,1.351)&&photo(p.photo)&&
    when(p,'season',season)&&when(p,'source',s=>typeof s==='string'&&sourcePattern.test(s))&&
    when(p,'cx',x=>int(x,-13199,13199))&&when(p,'cz',x=>int(x,-13199,13199))&&when(p,'generation',x=>int(x,1,3))&&
    (p.kind==='street'||typeof p.source==='string')&&(p.kind!=='building'||Number.isInteger(p.cx)&&Number.isInteger(p.cz))&&
    when(p,'overpass',x=>x===true&&p.kind==='street'&&overpassHeight(p.x,p.z)!==null)&&
    when(p,'stair',x=>p.kind==='building'&&row(x,{part:member('lower','landing','upper'),feet:n=>range(n,0,6)&&n<6,level:n=>n===p.floor}));
};
const bike=p=>fields(p,['id','x','z','yaw'],['upper'])&&str(p.id,80)&&/^bicycle:[-:\d]+$/u.test(p.id)&&
  range(p.x,-250000,250000)&&range(p.z,-250000,250000)&&Number.isFinite(p.yaw)&&
  when(p,'upper',x=>x===false||x===true&&overpassHeight(p.x,p.z)!==null&&['deck','ramp'].includes(overpassMaterialAt(p.x,p.z)));
const meal=member(null,'bento','overdone');
const room=p=>row(p,{tv:bool,channel:x=>int(x,0,1),caption:bool,stock:x=>int(x,0,4),cold:meal,tray:bool,dish:meal});
const distinct=a=>new Set(a).size===a.length;
const arr=(x,max,accept)=>Array.isArray(x)&&x.length<=max&&x.every(accept);
const detect=[
 x=>fields(x,[],Object.keys(settings))&&Object.keys(x).every(k=>settings[k](x[k])),
 x=>arr(x,500,s=>str(s,72)&&/^[a-z0-9-]{1,63}:\d{1,7}$/u.test(s))&&distinct(x),
 x=>arr(x,12,pin),
 x=>arr(x,128,bike)&&distinct(x.map(r=>r.id)),
 x=>fields(x,[],knownVenue)&&Object.values(x).every(s=>row(s,{best:n=>int(n,0,999999),plays:n=>int(n,0,999999),last:s=>str(s,115)})),
 x=>fields(x,['version','rooms','bag'])&&x.version===1&&row(x.bag,{raw:n=>int(n,0,3),meal})&&
   arr(x.rooms,24,p=>Array.isArray(p)&&p.length===2&&typeof p[0]==='string'&&roomPattern.test(p[0])&&room(p[1]))&&distinct(x.rooms.map(p=>p[0]))
];
const keyList=groups.map(g=>g[0]);
const rawMax=[4096,50000,1750000,42000,4096,16384];
const fail=(code,key)=>Object.assign(new Error(code),{code,key});
const validated=(v,k)=>{
  const i=keyList.indexOf(k);
  if(i<0||!detect[i](v)||JSON.stringify(v).length>rawMax[i])throw fail('invalid-group',k);
  return v;
};
function publicRecord(k,data,includePhotos){
  const clean=validated(data,k);
  if(k!=='tokyo-walk-pins-v1'||includePhotos)return clean;
  return clean.map(p=>({...p,photo:''}));
}
function parseGroup(k,raw){
  if(typeof raw!=='string'||raw.length>rawMax[keyList.indexOf(k)])throw fail('invalid-group',k);
  try{return validated(JSON.parse(raw),k);}catch{throw fail('invalid-group',k);}
}
// Only read the six literal game keys and only when a player requests an operation.
export function collect(storage,{legacy=false,includePhotos=false}={}){
  const data={},skipped=[];
  for(const k of keyList){
    const raw=storage.getItem(legacy?k:keyName(k));
    if(raw===null)continue;
    try{data[k]=publicRecord(k,parseGroup(k,raw),includePhotos);}
    catch{skipped.push(k);}
  }
  return {data,skipped};
}
export function encodeBackup(data){
  if(!fields(data,[],keyList))throw fail('invalid-file');
  for(const [k,v] of Object.entries(data))validated(v,k);
  return JSON.stringify({format:FORMAT,version:1,data});
}
export function readBackup(text,{includePhotos=false}={}){
  if(typeof text!=='string'||text.length>MAX_FILE)throw fail('too-large');
  let json;
  try{json=JSON.parse(text.replace(/^\uFEFF/u,''));}catch{throw fail('invalid-file');}
  if(!fields(json,['format','version','data'])||json.format!==FORMAT||json.version!==1||!fields(json.data,[],keyList))throw fail('invalid-file');
  const data={};
  for(const [k,v] of Object.entries(json.data))data[k]=publicRecord(k,v,includePhotos);
  return data;
}
export function label(k){return labels.get(k)??'无法辨认的数据';}
export function makePlan(storage,data){
  if(!fields(data,[],keyList))throw fail('invalid-file');
  return Object.freeze(groups.flatMap(([k,category])=>{
    if(!Object.hasOwn(data,k))return [];
    const v=validated(data[k],k),before=storage.getItem(keyName(k)),after=JSON.stringify(v);
    if(before!==null&&before.length>rawMax[keyList.indexOf(k)])throw fail('target-too-large',k);
    const nativeCount=typeof v==='object'&&!Array.isArray(v)?k==='tokyo-room-actions-v1'?v.rooms.length:Object.keys(v).length:v.length;
    const photos=k==='tokyo-walk-pins-v1'?v.filter(r=>!!r.photo).length:null;
    return [Object.freeze({k,category,before,after,type:before===null?'add':before===after?'same':'replace',count:nativeCount,photos})];
  }));
}
// Default is ONLY absent keys. A confirmed override can replace the shown categories.
// If writing fails, roll back those categories; never touch legacy keys or unrelated data.
export function applyPlan(storage,plan,{overwrite=false}={}){
  const next=plan.filter(r=>r.type==='add'||overwrite&&r.type==='replace');
  if(new Set(next.map(r=>r.k)).size!==next.length||next.some(r=>!labels.has(r.k)))throw fail('invalid-file');
  for(const r of next){
    if(storage.getItem(keyName(r.k))!==r.before)throw fail('conflict',r.k);
    parseGroup(r.k,r.after);
  }
  const applied=[];
  try{
    for(const r of next){storage.setItem(keyName(r.k),r.after);applied.push(r);}
  }catch{
    const incomplete=[];
    for(const r of applied.reverse()){
      try{
        if(storage.getItem(keyName(r.k))!==r.after){incomplete.push(r.k);continue;}
        if(r.before===null)storage.removeItem(keyName(r.k));else storage.setItem(keyName(r.k),r.before);
      }catch{incomplete.push(r.k);}
    }
    throw Object.assign(fail(incomplete.length?'rollback-incomplete':'rolled-back'),{incomplete});
  }
  return next.length;
}
