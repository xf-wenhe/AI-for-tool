import {decorateBlock, exhibitAt as sketchAt} from 'city/tokyo-atlas';
// Generated districts outside the immutable OSM capture. One seeded, small
// plan per tile; rendered blocks are a separate resource/lifetime budget.
import {exhibitAt} from 'city/civic-catalogue';
export const CELL=76;
export const WORLD_SEED=0x6a714f3d;
const RING=10, PAD=RING*CELL;
const norm=(n,m)=>(n%m+m)%m;
const mix=(x,z,i=0)=>(Math.imul((x|0)^WORLD_SEED,0x9e3779b1)^Math.imul((z|0)+0x377a7b,0x85ebca77)^Math.imul((i|0)+71,0xc2b2ae3d))>>>0;
function rand(seed){let n=seed;return ()=>(n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296;}
export const ZONES=[
 {name:'桦影公园区',fill:'#9ea48f',court:'#878f76',pick:['gallery','library','hotel','store','restaurant'],park:true},
 {name:'灯市商业区',fill:'#aaa09a',court:'#b6a38c',pick:['restaurant','store','office','hotel','gallery']},
 {name:'湾线工坊区',fill:'#a7a49d',court:'#92938e',pick:['office','gallery','store','restaurant','library']},
 {name:'青砖街坊',fill:'#a09b94',court:'#b2a98f',pick:['residence','residence','store','hotel','library']},
];
export const isOuter=(cx,cz)=>cx < -RING||cx>=RING||cz < -RING||cz>=RING;
export const cellKey=(cx,cz)=>cx+','+cz;
export const districtFor=(cx,cz)=>ZONES[norm((mix(Math.floor(cx/4),Math.floor(cz/4),29)>>>11),ZONES.length)];
const roadId=(x,z,i)=>-(10+mix(x,z,i)%1900000000);
function road(x,z,i,type,name,width,points){
 let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
 for(const [a,b] of points){minX=Math.min(minX,a);minZ=Math.min(minZ,b);maxX=Math.max(maxX,a);maxZ=Math.max(maxZ,b);}
 return {id:roadId(x,z,i),outer:true,name,width,type,points,minX,minZ,maxX,maxZ};
}
// Eight surveyed endpoints are only anchor coordinates; beyond each lies an
// original game street. No existing OSM node, parcel or source label moves.
// Far endpoint sits wholly on an orthogonal lattice junction and the last
// tangent is aligned to the outward road, allowing both ways with cars/bikes.
const portals=[
 ['west-south',1225134827,'西·青梅延伸',9.3,[[-724,-1.4],[-738,-5.4],[-749,-3],[-760,0],[-774,0]]],
 ['west-north',98453456,'西·税务署延伸',10.2,[[-724,-471.1],[-737,-468.6],[-748,-459.7],[-760,-456],[-774,-456]]],
 ['north-west',39436461,'北·杜鹃通街',7,[[-309.3,-721],[-307.7,-735],[-304.9,-749],[-304,-760],[-304,-774]]],
 ['north-east',691691443,'北·明治延伸',6.2,[[357.7,-721],[360.9,-735],[374.8,-749],[380,-760],[380,-774]]],
 ['east-south',258863042,'东·靖国延伸',10.4,[[724,231.9],[737,233.7],[749,229.8],[760,228],[774,228]]],
 ['east-north',255280988,'东·抜弁天延伸',10,[[724,-463.2],[737,-464.1],[749,-459.6],[760,-456],[774,-456]]],
 ['south-east',213526441,'南·明治延伸',10,[[-84.7,721],[-82,736],[-77.1,749],[-76,760],[-76,774]]],
 ['south-west',375809348,'南·角筈延伸',7,[[-398.9,721],[-394.2,735],[-382.8,749],[-380,760],[-380,774]]],
];
export const SEAMS=portals.map(([key,sourceRoad,name,width,points],i)=>({...road(697,794,i,'tertiary',name,width,points.slice(0,4)),key,sourceRoad,seam:true,portal:points[3]}));
const rows=new Set(SEAMS.filter(s=>Math.abs(s.portal[0])===PAD).map(s=>s.portal[1]/CELL));
const cols=new Set(SEAMS.filter(s=>Math.abs(s.portal[1])===PAD).map(s=>s.portal[0]/CELL));
const nearRect=(r,minX,minZ,maxX,maxZ,pad=0)=>r.minX<=maxX+pad&&r.maxX>=minX-pad&&r.minZ<=maxZ+pad&&r.maxZ>=minZ-pad;
const oldHash=(x,z,i=0)=>(Math.imul(x+4107,73856093)^Math.imul(z+2101,19349663)^Math.imul(i+13,83492791))>>>0;
const legacyTypes=['restaurant','office','residence','store','hotel','library','gallery']; // passed the actual World order when constructing a plan
function parcel(cx,cz,i,x,z,w,d,h,seed,type,name,rot=0,proxy=false){
 if(proxy)return {x,z,width:w,depth:d,height:h,rot};
 const c=Math.cos(rot),s=Math.sin(rot);
 const points=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v])=>[x+u*c+v*s,z-u*s+v*c]);
 const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
 return {id:'generated-'+cx+':'+cz+':'+i,cx,cz,i,x,z,seed,type,name,height:h,width:w,depth:d,points,polygon:points,rot,
  minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs),osm:false};
}
export function legacyParcels(cx,cz,types=legacyTypes,names={}){
 const r=rand(oldHash(cx,cz)),out=[];
 for(let row=0;row<4;row++)for(let col=0;col<3;col++){
  const i=row*3+col,x=cx*CELL+16+col*22,z=cz*CELL+14+row*16,type=types[oldHash(cx,cz,i)%7];
  const w=12+r()*3,d=10+r()*2,h=(type==='office'||type==='hotel'?6+Math.floor(r()*8):2+Math.floor(r()*5))*3.2;
  out.push(parcel(cx,cz,i,x,z,w,d,h,oldHash(cx,cz,i),type,'延伸街区 · '+(names[type]??type)));
 }
 return out;
}
const names={restaurant:'食堂',office:'社区工坊',residence:'共用公寓',store:'街角便利店',hotel:'旅店',library:'公共书屋',gallery:'邻里展厅'};
function parcels(cx,cz,district,park,proxy=false){
 const r=rand(mix(cx,cz,7)),x0=cx*CELL,z0=cz*CELL,out=[];
 for(let row=0;row<2;row++)for(let col=0;col<2;col++){
  const a=col?44:9,b=row?44:9;
  const offset=row*2+col,area=4*offset;
  if(park&&offset===(mix(cx,cz,78)&3))continue;
  const dense=district===ZONES[1]||district===ZONES[3];
  const two=dense||r()>.42;
  const axis=(mix(cx,cz,area+13)&1)===0;
  for(let j=0;j<(two?2:1);j++){
   const type=district.pick[Math.floor(r()*district.pick.length)];
   const u=(two&&axis)?6+j*13:13+r()*2-1;
   const v=(two&&!axis)?6+j*13:13+r()*2-1;
   const w=(two&&axis)?8.2+r()*2.35:15+r()*6;
   const d=(two&&!axis)?8.2+r()*2.6:14+r()*6;
   const maxH=type==='residence'?5:type==='office'&&!park?8:type==='hotel'?7:4;
   const h=(2+Math.floor(r()*maxH))*3.2;
   const rot=dense?(r()-.5)*.045:(r()-.5)*.114;
   const id=area+j;
   out.push(parcel(cx,cz,id,x0+a+u,z0+b+v,w,d,h,mix(cx,cz,id),type,district.name+' · '+names[type],rot,proxy));
  }
 }
 return out;
}
const isStadium=(cx,cz)=>cx===9&&cz===13;
const hasPark=(cx,cz,district)=>district.park&&mix(cx,cz,5)%3!==0||mix(cx,cz,11)%8===0;
export function silhouettes(cx,cz,legacy=false,old=false){
 if(!isOuter(cx,cz))return [];
 if(legacy||isStadium(cx,cz)||(!old&&(exhibitAt(cx,cz)||sketchAt(cx,cz))))return planTile(cx,cz,legacy,undefined,undefined,old).buildings.map(b=>({x:b.x,z:b.z,width:b.width,depth:b.depth,height:b.civic?.height??b.exhibit?.height??b.height,rot:b.rot}));
 const d=districtFor(cx,cz);
 return parcels(cx,cz,d,hasPark(cx,cz,d),true);
}
export function planTile(cx,cz,legacy=false,types,namesOld,old=false){
 const x=cx*CELL,z=cz*CELL,district=districtFor(cx,cz),outer=isOuter(cx,cz),owned=[];
 // Tile lineage stays unique, while render callers can borrow the adjacent
 // ownership record to draw a full carriageway right across a tile seam.
 // The survey includes parcel tips outside the rectangular source bounds.
 // Leave a transition strip along that face. Radial streets meet the survey
 // connectors, and their first full tangential junction is one cell outside.
 const alongInnerZ=(cz===-RING||cz===RING)&&cx>=-RING&&cx<RING;
 const alongInnerX=(cx===-RING||cx===RING)&&cz>=-RING&&cz<RING;
 if(!alongInnerZ&&(outer||isOuter(cx,cz-1))){
  const major=norm(cz,4)===0||rows.has(cz);
  owned.push(road(cx,cz,1,major?'secondary':'residential',(major?'横向大道 ':'街巷 ')+cz,major?11:8,[[x,z],[x+CELL,z]]));
 }
 if(!alongInnerX&&(outer||isOuter(cx-1,cz))){
  const major=norm(cx,4)===0||cols.has(cx);
  owned.push(road(cx,cz,2,major?'secondary':'residential',(major?'纵向大道 ':'纵巷 ')+cx,major?11:8,[[x,z],[x,z+CELL]]));
 }
 const stadium=isStadium(cx,cz); // reserved for a separately built community court
 const civic=!legacy&&!old&&exhibitAt(cx,cz);
 const park=outer&&!legacy&&!stadium&&!civic&&hasPark(cx,cz,district);
 if(outer&&!stadium){
  if(legacy){
   owned.push(road(cx,cz,3,'footway','旧小巷',3,[[x+27,z+5],[x+27,z+71]]),
     road(cx,cz,4,'footway','旧小巷',3,[[x+49,z+5],[x+49,z+71]]),
     road(cx,cz,5,'footway','旧小巷',3,[[x+5,z+38],[x+71,z+38]]));
  }else{
   const curve=(mix(cx,cz,36)%5)-2;
   owned.push(road(cx,cz,3,'footway',park?'林荫分道':'横向步行巷',3.2,[[x,z+38],[x+19,z+38+curve],[x+38,z+38],[x+57,z+38-curve],[x+76,z+38]]),
     road(cx,cz,4,'footway',park?'花园慢行道':'纵向步行巷',2.8,[[x+38,z],[x+38-curve,z+19],[x+38,z+38],[x+38+curve,z+57],[x+38,z+76]]));
  }
 }
 const raw=!outer?[]:legacy?legacyParcels(cx,cz,types,namesOld):parcels(cx,cz,district,park);
 const buildings=stadium&&!legacy?raw.filter(b=>b.maxX<708.9||b.minX>735.1||b.maxZ<991.5||b.minZ>1035.9):raw;
 if(civic){
  // Preserve the through-roads, radial connectors, centre footpaths and east plots.
  // The west pair becomes an exhibition hall and a south-facing public forecourt.
  for(let i=buildings.length-1;i>=0;i--)if(buildings[i].i===0||buildings[i].i===1||buildings[i].i===8||buildings[i].i===9)buildings.splice(i,1);
  const b=parcel(cx,cz,64,x+22,z+21,civic.width,civic.depth,4.14,mix(cx,cz,64),civic.lobby??'gallery',civic.name);
  b.civic=civic;
  b.entry={x:b.x,z:b.maxZ+1.45,yaw:0,doorX:b.x,doorZ:b.maxZ};
  b.door={x:b.x,z:b.maxZ,yaw:0,y:1.25};
  buildings.push(b);
 }

 if(outer&&!legacy&&!old&&!stadium)decorateBlock(cx,cz,CELL,buildings,false);
 return {cx,cz,district:outer?district:null,outer,owned,buildings,legacy,park,stadium,
  court:park?(mix(cx,cz,78)&3):null};
}
export function insideTileRange(minX,minZ,maxX,maxZ,fn){
 if(![minX,minZ,maxX,maxZ].every(Number.isFinite)||maxX<minX||maxZ<minZ)return;
 const a=Math.floor(minX/CELL),b=Math.floor(minZ/CELL),c=Math.floor(maxX/CELL),d=Math.floor(maxZ/CELL);
 // Public map/planner only query local rectangles. Extremely remote valid
 // coordinates can be viewed, but do not allocate every block between them.
 if(c-a>11||d-b>11)return;
 for(let z=b;z<=d;z++)for(let x=a;x<=c;x++)fn(x,z);
}
export function queryOuterRoads(minX,minZ,maxX,maxZ,plan,pad=0,seams=true){
 const result=seams?SEAMS.filter(r=>nearRect(r,minX,minZ,maxX,maxZ,pad)):[];
 // Neighbour owners straddle the same pavement and junction; query stable IDs
 // locally, not append duplicate geometry to each logical drive lane.
 insideTileRange(minX-pad-CELL,minZ-pad-CELL,maxX+pad,maxZ+pad,(cx,cz)=>{
  for(const r of plan(cx,cz).owned)if(nearRect(r,minX,minZ,maxX,maxZ,pad))result.push(r);
 });
 return result;
}
