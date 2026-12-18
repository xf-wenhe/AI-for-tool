import {makeStack,skyRoom,riseLanding} from 'city/rise-floor';
import {exhibitAt} from 'city/civic-catalogue';
import {civicExterior} from 'city/civic-models';
import { MIXED } from 'city/tokyo-lifts';
import { venueByBuilding, fitsVenue, isCourt, touchesCourt, courtGeometry } from 'city/venue-art';
import { WATER, pondAt, crossing, gardenHeight, gardenName } from 'city/tokyo-gardens';
import * as THREE from 'three';
import { City as BaseCity, BLOCK, NAMES, TYPES, bake, bakeSteps, release } from 'city/world';
import { DECK_BY_ID, createDeck } from 'city/tokyo-decks';
import { precinctHeight, precinctBuilding, precinctExterior } from 'city/tokyo-courtyard';
import { DATA } from 'city/tokyo-data';
import { createTokyoExterior, tenantName, doorPanelSurface, measureTokyoDoor } from 'city/tokyo-buildings';
import { ClosedDoorBank,fitDoor,localPoint,streetPoint,makeMovingDoor,makeDoorReveal,rectInStreet } from 'city/tokyo-doors';
import { createInterior,interiorBuildStages } from 'city/interiors';
import { makeCompactRoom } from 'city/tokyo-door-rooms';
import { WORLD_SEED, SEAMS, isOuter, districtFor, planTile, queryOuterRoads, insideTileRange } from 'city/tokyo-outer-grid';
import { indoorSurface,stairReservation,WALK_RADIUS } from 'city/tokyo-building-plan';
import { buildWalkStairs } from 'city/tokyo-stair-mesh';
import { buildStreets, junctionSet } from 'city/tokyo-streets';
export { BLOCK, NAMES };

const BOUNDS=DATA.bounds;
const key=(x,z)=>x+','+z;
const hash=(x,z,i=0)=>(Math.imul(x+4107,73856093)^Math.imul(z+2101,19349663)^Math.imul(i+13,83492791))>>>0;
const random=s=>{let n=s|0;return()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);};
const surface=(color,roughness=.97)=>new THREE.MeshStandardMaterial({color,roughness});
const M={ground:surface(0xaaa99d),sidewalk:surface(0xc5c2b8),road:surface(0x626665),path:surface(0xb7b4a8),line:surface(0xe6e1d2),base:surface(0xd6d1c4)};

function contains(points,x,z){let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
function bounds(points){return points.reduce((o,p)=>({minX:Math.min(o.minX,p[0]),maxX:Math.max(o.maxX,p[0]),minZ:Math.min(o.minZ,p[1]),maxZ:Math.max(o.maxZ,p[1])}),{minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity});}
function closest(x,z,a,b){let dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return{x:a[0]+t*dx,z:a[1]+t*dz};}
function roadBounds(r){return {...r,...bounds(r.points)};}
const ROADS=DATA.roads.filter(r=>r.points.length>1).map(roadBounds);
const ROAD_BUCKETS=new Map();
const JUNCTIONS=junctionSet(ROADS);
for(const r of ROADS)for(let z=Math.floor(r.minZ/BLOCK);z<=Math.floor(r.maxZ/BLOCK);z++)for(let x=Math.floor(r.minX/BLOCK);x<=Math.floor(r.maxX/BLOCK);x++){const k=key(x,z);if(!ROAD_BUCKETS.has(k))ROAD_BUCKETS.set(k,new Set());ROAD_BUCKETS.get(k).add(r);}
// OSM road membership is immutable; cache only finite, populated cells.
// Filter/sort callers create a fresh array before altering the order.
const localRoads=new Map();
function nearRoads(x,z){
 const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK),k=key(cx,cz);
 if(localRoads.has(k))return localRoads.get(k);
 const set=new Set();
 for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
  const bucket=ROAD_BUCKETS.get(key(cx+dx,cz+dz));
  if(bucket)for(const road of bucket)set.add(road);
 }
 const result=[...set];
 if(result.length)localRoads.set(k,result);
 return result;
}
function nearestRoad(x,z,roads){
 let limit=Infinity,found=null;
 // A road's bounding box is a conservative lower bound. Keep the original
 // segment order and Math.hypot tie-breaks so door positions never change.
 for(const r of roads){
  if(x<r.minX-limit||x>r.maxX+limit||z<r.minZ-limit||z>r.maxZ+limit)continue;
  for(let i=1;i<r.points.length;i++){
   const a=r.points[i-1],b=r.points[i];
   if(x<Math.min(a[0],b[0])-limit||x>Math.max(a[0],b[0])+limit||
      z<Math.min(a[1],b[1])-limit||z>Math.max(a[1],b[1])+limit)continue;
   const p=closest(x,z,a,b),distance=Math.hypot(p.x-x,p.z-z);
   if(distance<limit){limit=distance;found={...p,distance,road:r};}
  }
 }
 return found;
}
function descriptor(raw){
 const id=String(raw.id),name=raw.name||'';
 if(id==='170267549')raw={...raw,venue:'cinema',type:'gallery'};
 else if(id==='116596178')raw={...raw,type:'store',name:'新宿駅 · 站内商店'};
 else if(id==='852000385')raw={...raw,type:'hotel'};
 else if(id==='145495557'||id==='137626285')raw={...raw,type:'office'};
 else if(/ホテル|旅館|INN|HOTEL/i.test(name))raw={...raw,type:'hotel'};
 else if(/住宅|マンション|アパート|ハイツ/.test(name))raw={...raw,type:'residence'};
 else if(/美術館|ギャラリー|博物館/.test(name))raw={...raw,type:'gallery'};
 else if(/図書|書店|書房/.test(name))raw={...raw,type:'library'};
 else if(/百貨店|コンビニ/.test(name))raw={...raw,type:'store'};
 else if(/事務所|本社/.test(name))raw={...raw,type:'office'};
 const venue=venueByBuilding.get("osm-"+id);if(venue)raw={...raw,venue:venue.id};
 raw=precinctBuilding(raw);const p=raw.points,bb=bounds(p),cx=Math.floor(raw.x/BLOCK),cz=Math.floor(raw.z/BLOCK);return{...raw,...bb,id:'osm-'+raw.id,cx,cz,i:0,type:TYPES.includes(raw.type)?raw.type:TYPES[raw.seed%7],generatedName:!raw.name,name:raw.name||'新宿 · '+tenantName(raw),width:bb.maxX-bb.minX,depth:bb.maxZ-bb.minZ,polygon:p,osm:true,colliders:[],doors:[],interior:null};}
// In the local 2026-12-15 snapshot these two plain, unnamed ways share
// a frontage with a named footprint (the Yamamoto pair is an exact ring
// duplicate). Drawing both stacks two facades and sends E to the wrong room.
// Keep the raw map untouched. Recheck names and common corners so a future
// survey that splits either property will not silently hide a new shop.
const replacedEntrances=new Map();
for(const [oldId,namedId] of [[155260793,362065422],[170180292,170180305]]){
 const old=DATA.buildings.find(b=>b.id===oldId),current=DATA.buildings.find(b=>b.id===namedId);
 if(!old||old.name||!current?.name||Math.hypot(old.x-current.x,old.z-current.z)>.5)continue;
 const common=old.points.filter(a=>current.points.some(b=>a[0]===b[0]&&a[1]===b[1])).length;
 if(common>=4&&common>=Math.max(old.points.length,current.points.length)*.8){
   replacedEntrances.set('osm-'+oldId,'osm-'+namedId);
 }
}
const CATALOG=DATA.buildings.filter(b=>b.points.length>=3&&!replacedEntrances.has('osm-'+b.id)).map(descriptor);
// Nested high slab and podium share the entire street edge in this snapshot.
// Its apparent door is behind the neighbouring solid. Keep both solids and
// legacy entry data intact, and do not advertise a new lift on that slab.
const nested=CATALOG.find(q=>q.id==='osm-570243248'),podiumOwner=CATALOG.find(q=>q.id==='osm-155260583');
if(nested&&podiumOwner&&nested.points.length===8&&nested.points.every(([x,z])=>podiumOwner.points.some(([u,v])=>x===u&&z===v)))nested.sharedFootprint=true;
const BUILDING_BUCKETS=new Map();
for(const b of CATALOG)for(let z=Math.floor(b.minZ/BLOCK);z<=Math.floor(b.maxZ/BLOCK);z++)for(let x=Math.floor(b.minX/BLOCK);x<=Math.floor(b.maxX/BLOCK);x++){const k=key(x,z);if(!BUILDING_BUCKETS.has(k))BUILDING_BUCKETS.set(k,[]);BUILDING_BUCKETS.get(k).push(b);}
function occupied(x,z,ignore){for(const b of BUILDING_BUCKETS.get(key(Math.floor(x/BLOCK),Math.floor(z/BLOCK)))||[])if(b!==ignore&&contains(b.points,x,z))return true;return false;}

function clearance(x,z,r,buildings){
 for(const b of buildings){
  if(x<b.minX-r||x>b.maxX+r||z<b.minZ-r||z>b.maxZ+r)continue;
  if(contains(b.points,x,z))return false;
  for(let i=0,j=b.points.length-1;i<b.points.length;j=i++){
    const a=closest(x,z,b.points[i],b.points[j]);
    if((x-a.x)**2+(z-a.z)**2<r*r)return false;
  }
 }
 return true;
}
function adjacentBuildings(cx,cz){
 const result=new Set();
 for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++){
  for(const b of BUILDING_BUCKETS.get(key(x,z))||[])result.add(b);
 }
 return [...result];
}
function entryClear(x,z,ignore,r=.42){
 const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK);
 const offsets=[0];if(x-cx*BLOCK<r)offsets.push(-1);if((cx+1)*BLOCK-x<r)offsets.push(1);
 const rows=[0];if(z-cz*BLOCK<r)rows.push(-1);if((cz+1)*BLOCK-z<r)rows.push(1);
 for(const dx of offsets)for(const dz of rows){
  const list=BUILDING_BUCKETS.get(key(cx+dx,cz+dz));
  if(list&&!clearance(x,z,r,list))return false;
 }
 return true;
}
// The prompt and the outside closing hysteresis share the same porch geometry.
const DOOR_REACH=2.65;
const doorRange=(b,x,z)=>Math.hypot(x-b.entry.x,z-b.entry.z);

function entrance(b,roads){
 if(b.entry)return b.entry;
 roads=roads??nearRoads(b.x,b.z);
 let best=null;
 for(let i=0;i<b.points.length;i++){
  let a=b.points[i],c=b.points[(i+1)%b.points.length],len=Math.hypot(c[0]-a[0],c[1]-a[1]);if(len<1.8)continue;
  for(const t of [.3,.5,.7]){const x=a[0]+(c[0]-a[0])*t,z=a[1]+(c[1]-a[1])*t;let nx=-(c[1]-a[1])/len,nz=(c[0]-a[0])/len;if(contains(b.points,x+nx*.3,z+nz*.3)){nx=-nx;nz=-nz;}
   const ex=x+nx*1.45,ez=z+nz*1.45;if(!entryClear(ex,ez,b)||contains(b.points,ex,ez))continue;
   let nr=nearestRoad(ex,ez,roads),score=(nr?.distance??120)-Math.min(len,12)*.06;
   if(nr&&(nr.x-ex)*nx+(nr.z-ez)*nz<-.1)score+=15;
   if(!best||score<best.score)best={x:ex,z:ez,yaw:Math.atan2(nx,nz),doorX:x,doorZ:z,score};
  }
 }
 // Narrow terraced plots sometimes have room for the player but not a
 // full 1.45 m porch. Prefer their short frontage over a fake door inside
 // another footprint. Do not jump through a neighbouring wall to reach it.
 if(!best){
  for(let i=0;i<b.points.length;i++){
   const a=b.points[i],d=b.points[(i+1)%b.points.length],len=Math.hypot(d[0]-a[0],d[1]-a[1]);
   if(len<1.18)continue;
   for(const t of [.5,.26,.74]){
    const x=a[0]+(d[0]-a[0])*t,z=a[1]+(d[1]-a[1])*t;
    let nx=-(d[1]-a[1])/len,nz=(d[0]-a[0])/len;
    if(contains(b.points,x+nx*.098,z+nz*.098)){nx=-nx;nz=-nz;}
    for(const distance of [.57,.86,1.12]){
     const ex=x+nx*distance,ez=z+nz*distance;
     if(!entryClear(ex,ez,b,.358)||contains(b.points,ex,ez))break;
     const nr=nearestRoad(ex,ez,roads);
     const score=(nr?.distance??100)-Math.min(len,12)*.053-distance*.38;
     if(!best||score<best.score)best={x:ex,z:ez,yaw:Math.atan2(nx,nz),doorX:x,doorZ:z,score,short:true};
    }
   }
  }
 }
 // Don't move an established opening that already fits. Some irregular
 // parcels need a different segment, not the closest point to the road.
 let choice=best,validated=null;
 if(best&&!['worship','kagura','hall'].includes(b.precinct)){
   const viable=(candidate)=>{
     const aperture=measureTokyoDoor({...b,door:{x:candidate.doorX,z:candidate.doorZ}});
     const ok=aperture&&Math.hypot(candidate.doorX-aperture.x,candidate.doorZ-aperture.z)<.39&&
       Math.abs(Math.atan2(Math.sin(candidate.yaw-aperture.yaw),Math.cos(candidate.yaw-aperture.yaw)))<.11;
     const fit=ok&&fitDoor(b,aperture);
     return fit&&fitsVenue(b.venue,fit)&&!(b.venue==='cinema'&&(fit.roomWidth<10.5||fit.roomDepth<12))?{aperture,frame:fit}:null;
   };
   validated=viable(best);
   if(!validated){
     const alts=[];
     for(let i=0;i<b.points.length;i++){
       const p=b.points[i],q=b.points[(i+1)%b.points.length],len=Math.hypot(q[0]-p[0],q[1]-p[1]);
       if(len<1.43)continue;
       for(const t of [.5,.36,.64,.23,.77]){
         const x=p[0]+(q[0]-p[0])*t,z=p[1]+(q[1]-p[1])*t;
         let nx=-(q[1]-p[1])/len,nz=(q[0]-p[0])/len;
         if(contains(b.points,x+nx*.11,z+nz*.11)){nx=-nx;nz=-nz;}
         for(const d of [1.45,1.05,.8,.56]){
           const ex=x+nx*d,ez=z+nz*d;
           if(!entryClear(ex,ez,b,.358)||contains(b.points,ex,ez))continue;
           const nr=nearestRoad(ex,ez,roads);
           const back=nr&&(nr.x-ex)*nx+(nr.z-ez)*nz<-.1?15:0;
           alts.push({x:ex,z:ez,yaw:Math.atan2(nx,nz),doorX:x,doorZ:z,
             score:(nr?.distance??120)-Math.min(len,12)*.06+back+(1.45-d)*.7,short:d<1.42});
           break;
         }
       }
     }
     alts.sort((a,b)=>a.score-b.score);
     for(const candidate of alts){
       const current=viable(candidate);
       if(current){choice=candidate;validated=current;break;}
     }
   }
 }
 b.entry=choice||{x:b.x,z:b.maxZ+1.45,yaw:0,doorX:b.x,doorZ:b.maxZ,inaccessible:true};
 b.door={x:b.entry.doorX,z:b.entry.doorZ,yaw:b.entry.yaw,y:1.25};
 b.entryFit=validated;if(validated&&choice!==best)b.entry.recovered=true;return b.entry;
}


// The central street, facing the high-rise at the far end. Coordinates are
// local metres from the OSM snapshot, not a panorama or an invented grid.
export const SPAWN={x:-222.4,z:-29.2,yaw:-.29};

const OUTER_CACHE_LIMIT=56;
function legacyDoorRoads(cx,cz){
 const x=cx*BLOCK,z=cz*BLOCK;
 return [
 {points:[[x,z],[x+BLOCK,z]],width:10,type:'residential',name:'生成街道'},
 {points:[[x,z],[x,z+BLOCK]],width:10,type:'residential',name:'生成街道'},
 {points:[[x+27,z+5],[x+27,z+71]],width:3,type:'footway',name:'生成小巷'},
 {points:[[x+49,z+5],[x+49,z+71]],width:3,type:'footway',name:'生成小巷'},
 {points:[[x+5,z+38],[x+71,z+38]],width:3,type:'footway',name:'生成小巷'},
 ].map(roadBounds);
}
// On low graphics the visible ring can be smaller than the offline map.
// Corner and neighbour queries should never synchronously build street meshes.
const insideCore=(minX,minZ,maxX,maxZ)=>minX>-690&&minZ>-690&&maxX<690&&maxZ<690;
export class City extends BaseCity{
 constructor(scene){super(scene);this.ground.geometry.dispose();this.ground.geometry=new THREE.PlaneGeometry(2000,2000);this.ground.material=M.ground;this.ground.position.y=-.035;this.catalog=CATALOG;this.oldCivic=new Set();this.water=WATER;this.mapRoads=[...ROADS,...SEAMS];this.outerPlans=new Map();this.legacyOuter=new Set();this.outerEvictions=0;this.byChunk=new Map();for(const b of CATALOG){let k=key(b.cx,b.cz);if(!this.byChunk.has(k))this.byChunk.set(k,[]);this.byChunk.get(k).push(b);}this.insideSource=null;this.doorBank=new ClosedDoorBank(scene,doorPanelSurface);this.passage=null;this.roomWarm=null;this.roomTextures=new WeakSet();this.doorPreparation={prefetched:0,used:0,cold:0,ready:0,canceled:0,layoutMaxMs:0,uploadMaxMs:0};this.position={...SPAWN};this.heading={x:-Math.sin(SPAWN.yaw),z:-Math.cos(SPAWN.yaw)};this.wanted=new Set();this.job=null;this.unloaded=0;this.generated=0;this.stats={chunks:0,interiors:0,queued:0,buildings:0,realBuildings:0,mapSource:'OpenStreetMap / 新宿'};}
 isRealArea(x,z){return x>=BOUNDS[0]&&x<=BOUNDS[2]&&z>=BOUNDS[1]&&z<=BOUNDS[3];}
 realChunk(cx,cz){return(cx+1)*BLOCK>=BOUNDS[0]&&cx*BLOCK<=BOUNDS[2]&&(cz+1)*BLOCK>=BOUNDS[1]&&cz*BLOCK<=BOUNDS[3];}
 areaLabel(x,z){
  const p=this.mapPosition(x,z);if(this.outerGenerationAt(p.x,p.z)===3)return '建筑巡游 · '+exhibitAt(Math.floor(p.x/BLOCK),Math.floor(p.z/BLOCK)).name;if(!this.isRealArea(p.x,p.z))return '程序街区 · '+districtFor(Math.floor(p.x/BLOCK),Math.floor(p.z/BLOCK)).name;
  const park=gardenName(p.x,p.z);if(park)return '新宿 · '+park;
  const nearest=nearestRoad(p.x,p.z,nearRoads(p.x,p.z).filter(r=>r.name));
  return nearest&&nearest.distance<nearest.road.width*.5+6?'新宿 · '+nearest.road.name:'东京 · 新宿';
 }
 mapPosition(x,z){return this.insideSource?{x:this.insideSource.entry.x,z:this.insideSource.entry.z}:{x,z};}
 async init(progress){let cx=Math.floor(SPAWN.x/BLOCK),cz=Math.floor(SPAWN.z/BLOCK),list=[];for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)list.push([cx+dx,cz+dz]);list.sort((a,b)=>Math.hypot(a[0]-cx,a[1]-cz)-Math.hypot(b[0]-cx,b[1]-cz));for(let i=0;i<list.length;i++){this.buildChunk(...list[i]);progress?.((i+1)/list.length);await new Promise(r=>setTimeout(r,0));}this.update(SPAWN.x,SPAWN.z,0,SPAWN.yaw);}
 outerPlan(cx,cz){
  const id=key(cx,cz), live=this.chunks.get(id)?.outerPlan;
  if(live)return live;
  const last=this.outerPlans.get(id);
  if(last){this.outerPlans.delete(id);this.outerPlans.set(id,last);return last;}
  const current=planTile(cx,cz,this.legacyOuter.has(id),TYPES,NAMES,this.oldCivic.has(id));
  if(current.owned.length||current.outer){
   this.outerPlans.set(id,current);
   if(this.outerPlans.size>OUTER_CACHE_LIMIT){
    this.outerPlans.delete(this.outerPlans.keys().next().value);this.outerEvictions++;
   }
  }
  return current;
 }
 preserveOldOuter(pins){
  for(const p of pins){
   if(p.generation===3||p.kind==='deck')continue;
   const cx=p.kind==='building'?p.cx:Math.floor(p.x/BLOCK),cz=p.kind==='building'?p.cz:Math.floor(p.z/BLOCK);
   if(!isOuter(cx,cz))continue;
   if(p.generation===2){if(exhibitAt(cx,cz))this.oldCivic.add(key(cx,cz));continue;}
   // Keep the historic house/approach at the exact room coordinates from a
   // v1 pin; never write a migration or a cache of the generated world.
   for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++)if(isOuter(cx+x,cz+z))this.legacyOuter.add(key(cx+x,cz+z));
  }
 }
 get outerDriverStops(){
  // A real vehicle at the kerb, not an auto-entry or a test-only teleport.
  return [{id:980001,x:-854,z:1.7,yaw:Math.PI/2,style:3,name:'程序街区 · 青梅延伸西口'}];
 }
 outerView(id){
  const e=SEAMS.find(q=>q.key===id);if(!e)return null;
  const [x,z]=e.portal,side=Math.abs(x)===760;
  const outward=side?{x:Math.sign(x),z:0}:{x:0,z:Math.sign(z)};
  for(const stagger of [-3.65,3.65,0])for(const n of [14,18,9]){
   const p={x:x+outward.x*n+outward.z*stagger,z:z+outward.z*n+outward.x*stagger};
   if(this.freeAt(p.x,p.z,.75))return {...p,yaw:Math.atan2(-outward.x,-outward.z),pitch:0};
  }
  return null;
 }
 outerGenerationAt(x,z){const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK),k=key(cx,cz);return this.legacyOuter.has(k)?1:exhibitAt(cx,cz)&&!this.oldCivic.has(k)?3:2;}
 get outerStats(){
  return {seed:WORLD_SEED,legacyCells:this.legacyOuter.size,descriptorLimit:OUTER_CACHE_LIMIT,descriptors:this.outerPlans.size,evictions:this.outerEvictions,
    liveOuter:[...this.chunks.values()].filter(c=>!c.real).length,logicalRoads:this.mapRoads.length-ROADS.length,renderRadius:this.radius,simulationDistance:116,
    worldOrigin:{x:this.ground.position.x,z:this.ground.position.z},seams:SEAMS.length,
    horizonInstances:this.horizon?.model.count??0,horizonCache:this.horizon?.proxySize()??0};
 }
 generatedBuildings(cx,cz){return this.outerPlan(cx,cz).buildings;}
 outerRoads(a,b,c,d,pad=0){return insideCore(a-pad,b-pad,c+pad,d+pad)?[]:queryOuterRoads(a,b,c,d,(x,z)=>this.outerPlan(x,z),pad);}
 roadsForMap(minX,minZ,maxX,maxZ){
  const near=r=>r.minX<=maxX&&r.maxX>=minX&&r.minZ<=maxZ&&r.maxZ>=minZ;
  return [...ROADS.filter(near),...this.outerRoads(minX,minZ,maxX,maxZ)];
 }
 nearbyOuterPlaces(x,z){
  if(insideCore(x-120,z-120,x+120,z+120))return [];
  return this.nearBuildings(x-132,z-132,x+132,z+132).filter(b=>!b.osm).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z)).slice(0,48);
 }

 heightAt(x,z){return this.active||this.deck?0:precinctHeight(x,z)+gardenHeight(x,z);}
 freeAt(x,z,r){
  if(precinctHeight(x,z)>.03||pondAt(x,z)&&!crossing(x,z,-r))return false;
  if(this.realChunk(Math.floor(x/BLOCK),Math.floor(z/BLOCK)))return entryClear(x,z,null,r);
  const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK);
  if(!clearance(x,z,r,this.generatedBuildings(cx,cz)))return false;
  const dx=x-cx*BLOCK,dz=z-cz*BLOCK;
  if(dx>=r&&dx<=BLOCK-r&&dz>=r&&dz<=BLOCK-r)return true;
  const xr=dx<r?[-1,0]:dx>BLOCK-r?[0,1]:[0],zr=dz<r?[-1,0]:dz>BLOCK-r?[0,1]:[0];
  for(const j of zr)for(const i of xr)if(i||j){
   if(this.realChunk(cx+i,cz+j)){if(!entryClear(x,z,null,r))return false;}
   else if(!clearance(x,z,r,this.generatedBuildings(cx+i,cz+j)))return false;
  }
  return true;
 }
 detailAt(cx,cz){
  const px=Math.floor(this.position.x/BLOCK),pz=Math.floor(this.position.z/BLOCK);
  return Math.abs(px-cx)<=1 && Math.abs(pz-cz)<=1?1:0;
 }
 // Retain synchronous construction for initial load, explicit destinations and
 // the occupied chunk. Shared geometry remains read-only across staged jobs.
 chunkJob(cx,cz){
   const k=key(cx,cz),level=this.detailAt(cx,cz),prev=this.chunks.get(k);
   if(prev?.level===level)return null;
   const j={cx,cz,k,level,prev,root:new THREE.Group(),real:this.realChunk(cx,cz)};
   j.pending=this.makeChunk(j);return j;
 }
 dropJob(){if(this.job){release(this.job.root);this.job.pending.return();this.job=null;}}
 keepJob(j){return this.chunks.get(j.k)===j.prev&&this.detailAt(j.cx,j.cz)===j.level;}
 buildChunk(cx,cz){
   const k=key(cx,cz);let j;
   if(this.job?.k===k){
     if(this.keepJob(this.job)){j=this.job;this.job=null;}
     else this.dropJob();
   }
   j=j??this.chunkJob(cx,cz);
   if(j)for(const _ of j.pending){}
 }
 *makeChunk({cx,cz,k,root,level,prev,real}){
  const extras=[],bicycles=[],bb={minX:cx*BLOCK,maxX:(cx+1)*BLOCK,minZ:cz*BLOCK,maxZ:(cz+1)*BLOCK};
  const outerPlan=this.outerPlan(cx,cz),owned=outerPlan.owned;
  const sport=!real&&isCourt(cx,cz)&&!outerPlan.legacy;
  const buildings=prev?.buildings??(real?(this.byChunk.get(k)||[]):outerPlan.buildings.filter(b=>!sport||!touchesCourt(b)));
  const outerRoads=this.outerRoads(bb.minX,bb.minZ,bb.maxX,bb.maxZ,15);
  const source=real?nearRoads(bb.minX+38,bb.minZ+38):[];
  const roads=outerRoads.length?[...source,...outerRoads]:source;
  const near=real?adjacentBuildings(cx,cz):buildings;
  const entranceRoads=outerPlan.legacy?legacyDoorRoads(cx,cz):roads;
  const junctions=outerRoads.length?junctionSet(roads):null;
  for(const b of buildings){
   entrance(b,real?null:entranceRoads);
   b.privateDeck=DECK_BY_ID.has(b.id)||MIXED.has(b.id);
   const skin=b.civic?civicExterior(b,level,(v,d)=>this.prepareDoor(v,d)):precinctExterior(b)??createTokyoExterior(b,level,(v,d)=>this.prepareDoor(v,d));
   if(DECK_BY_ID.has(b.id)){
    bake(skin);
    skin.userData.dynamic=true;skin.userData.towerId=b.id;
    skin.visible=this.deck?.id!==b.id;
   }
   if(b.riseSpec?.inset&&b.osm===true)this.bindTowerView(skin,b);
   root.add(skin);
   yield;
  }
  // Reserve nearby doors before placing props, even if this block loads
  // first. Otherwise a pole can occupy a neighbour's later entrance.
  if(real)for(const b of near)if(!b.entry&&b.minX<=bb.maxX+3.2&&b.maxX>=bb.minX-3.2&&b.minZ<=bb.maxZ+3.2&&b.maxZ>=bb.minZ-3.2){entrance(b);yield;}
  if(sport){courtGeometry({root,extras,level});yield;}
  yield* buildStreets({root,bb,roads,buildings:near,intersections:junctions?{has:k=>JUNCTIONS.has(k)||junctions.has(k)}:JUNCTIONS,level,extras,spawn:SPAWN,outerPlan:real?null:outerPlan,bicycles,bikeTaken:id=>this.streetBikes?.known(id),
    clear:(x,z,r)=>(!sport||!touchesCourt({minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r}))&&clearance(x,z,r,near)});
  // Keep only the flowering trees' anchors, not their source meshes.
  const trees=[];
  for(const item of root.children){
    const match=/^(tree|grove)-(\d+)/.exec(item.name);
    if(!match)continue;
    const style=+match[2],tree=match[1]==='tree';
    trees.push({x:item.position.x,z:item.position.z,
      flowers:tree?style%2===0:[1,5].includes(style),
      deciduous:tree||![2,6,7].includes(style)});
  }
  if(!real){
   // Bake chunk-relative floats; large world coordinates stay as double
   // precision player/physics values and the root carries the world offset.
   const ox=cx*BLOCK+38,oz=cz*BLOCK+38;
   root.position.set(ox,0,oz);
   for(const child of root.children){child.position.x-=ox;child.position.z-=oz;}
  }
  yield* bakeSteps(root);
  yield;
  // Publish the finished block atomically: no missing walls or partial collision.
  if(!prev){this.buildings.push(...buildings);if(owned.length)this.mapRoads.push(...owned);}
  if(this.deck)for(const child of root.children)if(child.userData.towerId)child.visible=child.userData.towerId!==this.deck.id;
  this.scene.add(root);
  if(prev)release(prev.root);
  this.chunks.set(k,{cx,cz,root,buildings,extras,bicycles,trees,real,roads:owned,outerPlan,court:sport,level});
  this.generated++;this.doorBank.dirty=true;this.refreshStats();
 }
 refreshStats(){this.stats={...this.stats,chunks:this.chunks.size,queued:this.queue.length,buildings:this.buildings.length,realBuildings:this.buildings.filter(b=>b.osm).length,interiors:this.insideSource?1:0,generated:this.generated,unloaded:this.unloaded,frontLoaded:[...this.chunks.values()].filter(c=>(c.cx+.5-this.position.x/BLOCK)*this.heading.x+(c.cz+.5-this.position.z/BLOCK)*this.heading.z>this.radius).length,mapSource:this.isRealArea(this.position.x,this.position.z)?'OpenStreetMap / 新宿':'程序化延伸'};}
 update(x,z,dt,yaw=0){
  this.doorBank.sync(this.chunks.values());
  if(this.passage){this.passage.x=x;this.passage.z=z;}
  if(this.insideSource){
    const b=this.active,p=this.toRoom(x,z);
    this.room=this.liftTransit?'轿厢':this.onIndoorStair?'楼梯间':b.interior?.userData.roomZones.find(r=>Math.abs(p.x-b.x-r.x)<r.w/2&&Math.abs(p.z-b.z-r.z)<r.d/2)?.label||(this.floor?(this.floor+1)+'F 走廊':'入口');
    return;
  }
  this.position={x,z};this.heading={x:-Math.sin(yaw),z:-Math.cos(yaw)};this.ground.position.set(Math.round(x/BLOCK)*BLOCK,-.035,Math.round(z/BLOCK)*BLOCK);const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK),token=key(cx,cz)+':'+Math.round(yaw/(Math.PI/8))+':'+this.radius;
  if(token!==this.lastKey){this.lastKey=token;const r=this.radius,fx=this.heading.x,fz=this.heading.z;let candidates=[];this.wanted.clear();for(let dz=-r-2;dz<=r+2;dz++)for(let dx=-r-2;dx<=r+2;dx++){let forward=dx*fx+dz*fz,side=dx*fz-dz*fx,safe=Math.abs(dx)<=r&&Math.abs(dz)<=r;if(!safe&&!(forward>r-.3&&forward<=r+2.05&&Math.abs(side)<1.4))continue;let xx=cx+dx,zz=cz+dz,k=key(xx,zz);this.wanted.add(k);const current=this.chunks.get(k);if(!current||current.level!==this.detailAt(xx,zz))candidates.push([xx,zz,Math.hypot(dx,dz)-forward*.55+(current?.level?2:0)]);}candidates.sort((a,b)=>a[2]-b[2]);this.queue=candidates.map(v=>v.slice(0,2));
   for(const [k,c]of this.chunks)if(!this.wanted.has(k)&&Math.hypot(c.cx-cx,c.cz-cz)>r+1.1){release(c.root);this.chunks.delete(k);this.doorBank.dirty=true;let ids=new Set(c.buildings.map(b=>b.id));this.buildings=this.buildings.filter(b=>!ids.has(b.id));if(c.roads.length){let removed=new Set(c.roads);this.mapRoads=this.mapRoads.filter(v=>!removed.has(v));}this.unloaded++;}
   // Always construct the occupied cell before movement can cross its buildings.
   if(this.chunks.get(key(cx,cz))?.level!==1)this.buildChunk(cx,cz);this.refreshStats();
  }
 }
 streamOne(){
  if(this.insideSource)return;
  while(this.queue.length){
   let p=this.queue.shift();
   if(this.chunks.get(key(...p))?.level===this.detailAt(...p))continue;
   this.buildChunk(...p);break;
  }
  this.refreshStats();
 }
 streamFrame(ms){
  if(this.insideSource){this.dropJob();return false;}
  // The player and look direction may change while one chunk is staged.
  // Reuse work if the same radius/LOD still needs it, otherwise release it.
  if(this.job&&(!this.wanted.has(this.job.k)||!this.keepJob(this.job)))this.dropJob();
  while(!this.job&&this.queue.length){
   this.job=this.chunkJob(...this.queue[0]);
   if(!this.job)this.queue.shift();
  }
  const j=this.job;
  if(!j){if(this.stats.queued)this.refreshStats();return false;}
  const deadline=performance.now()+ms;
  do{
    if(j.pending.next().done){
      this.job=null;
      this.queue=this.queue.filter(([x,z])=>x!==j.cx||z!==j.cz);
      this.refreshStats();return true;
    }
  }while(performance.now()<deadline);
  return false;
 }
 get streamInfo(){return{direction:{...this.heading},playerChunk:{cx:Math.floor(this.position.x/BLOCK),cz:Math.floor(this.position.z/BLOCK)},queue:this.queue.map(([cx,cz])=>({cx,cz,forward:(cx+.5-this.position.x/BLOCK)*this.heading.x+(cz+.5-this.position.z/BLOCK)*this.heading.z})),loaded:[...this.chunks.values()].map(c=>({cx:c.cx,cz:c.cz,real:c.real})),sourceBounds:[...BOUNDS],sourceCount:CATALOG.length,roadCount:ROADS.length};}
 collisions(x,z){if(this.deck)return this.deck.colliders;if(this.insideSource)return this.active.colliders;let list=WATER.slice();
 const cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK);
 // Movement must test actual footprints even when the adjacent block is
 // still queued. Some large OSM polygons span more than one chunk.
 let nearby;
 if(this.isRealArea(x,z)){
  nearby=new Set();
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
   const local=BUILDING_BUCKETS.get(key(cx+dx,cz+dz));
   if(local)for(const b of local)nearby.add(b);
  }
  }else{
   nearby=new Set();
   insideTileRange(x-2,z-2,x+2,z+2,(i,j)=>{
    if(this.realChunk(i,j)){for(const b of BUILDING_BUCKETS.get(key(i,j))||[])nearby.add(b);}
    else for(const b of this.generatedBuildings(i,j))nearby.add(b);
   });
  }
  for(const b of nearby)if(x>b.minX-2&&x<b.maxX+2&&z>b.minZ-2&&z<b.maxZ+2)list.push({source:b,polygon:b.polygon,minX:b.minX,maxX:b.maxX,minZ:b.minZ,maxZ:b.maxZ});for(const c of this.chunks.values())if(Math.abs(c.cx*BLOCK+38-x)<60&&Math.abs(c.cz*BLOCK+38-z)<60)list.push(...c.extras);if(this.streetBikes)list.push(...this.streetBikes.obstructions(x,z));return list;}
 prepareDoor(source,aperture){
  if(source.doorFitDone)return !!source.walkableDoor;
  source.doorFitDone=true;
  if(!source.entry||source.entry.inaccessible||
    Math.hypot(source.entry.doorX-aperture.x,source.entry.doorZ-aperture.z)>.39||
    Math.abs(Math.atan2(Math.sin(source.entry.yaw-aperture.yaw),Math.cos(source.entry.yaw-aperture.yaw)))>.11)return false;
  const cached=source.entryFit;
  const frame=cached&&Math.hypot(cached.aperture.x-aperture.x,cached.aperture.z-aperture.z)<.01?
    {...cached.frame}:fitDoor(source,aperture);
  // Keep an honest locked door rather than a passage that crosses a wall,
  // lies outside the parcel, or leads to the neighbour's property.
  if(!frame||!fitsVenue(source.venue,frame))return false;
  if(source.venue==='cinema'&&(frame.roomWidth<12.4||frame.roomDepth<13.2)){
    // The cinema must preserve both playable screenings. Use the narrower
    // full hall only when the resulting central aisle remains navigable.
    if(frame.roomWidth<10.5||frame.roomDepth<12)return false;
    frame.compact=false;
  }
  source.walkableDoor=frame;source.aperture=aperture;
  return true;
 }
 get doorway(){
  const p=this.passage;if(!p)return null;
  const q=localPoint(p.frame,p.x??this.position.x,p.z??this.position.z);
  return {source:p.source.id,open:p.motion.fraction,opened:p.target===1,inside:this.insideSource?.id===p.source.id,
    width:p.frame.width,roomWidth:p.frame.roomWidth,roomDepth:p.frame.roomDepth,yaw:p.frame.yaw,x:p.frame.x,z:p.frame.z,
    hasRoom:!!p.b.interior&&p.ready,compact:p.b.compact,approachDepth:q.z,prepared:p.wasPrepared??false,ready:p.ready===true};
 }
 get roomDescriptor(){return this.active??this.passage?.b??null;}
 get insidePhysical(){return !!this.insideSource;}
 insideBase(x,z){
  if(!this.passage)return 0;
  if(this.liftTransit)return this.passage.frame.y+this.liftTransit.feet;
  if(this.currentSurface&&!this.onIndoorStair)return this.passage.frame.y+this.currentSurface.feet+.016;
  const p=this.passage,q=localPoint(p.frame,x,z);
  if(p.plan){
    if(this.onIndoorStair)return p.frame.y+p.indoor.feet;
    return p.frame.y+p.plan.levels[this.floor].feet+.012+.016*THREE.MathUtils.clamp((-q.z+.03)*2.2,0,1);
  }
  return p.frame.y+this.floor*4.2+.14+.06*THREE.MathUtils.clamp((-q.z-.2)*1.1,0,1);
 }
 toStreet(x,z,yaw){
  if(!this.passage)return{x,z,...(yaw===undefined?{}:{yaw})};
  const {frame,b,sx,sz,offset}=this.passage;
  const upper=this.upperFrame;
  const p=upper?streetPoint(frame,(x-b.x)*upper.sx+upper.ox,(z-b.z)*upper.sz+upper.oz):streetPoint(frame,(x-b.x)*sx,(z-b.z)*sz+offset);
  return {...p,...(yaw===undefined?{}:{yaw:yaw+frame.yaw})};
 }
 toRoom(x,z,yaw){
  if(!this.passage)return{x,z,...(yaw===undefined?{}:{yaw})};
  const {frame,b,sx,sz,offset}=this.passage,q=localPoint(frame,x,z);
  const upper=this.upperFrame;
  return {x:b.x+(upper?(q.x-upper.ox)/upper.sx:q.x/sx),z:b.z+(upper?(q.z-upper.oz)/upper.sz:(q.z-offset)/sz),...(yaw===undefined?{}:{yaw:yaw-frame.yaw})};
 }
 // Only the current recessed room has this interior sightline. The exterior
 // already has back-face culling but the backs of trim boxes would otherwise
 // float across the sky. Keep this one tower out of the static street batch.
 // All vertices, shadows, street cameras and the full podium stay untouched.
 bindTowerView(skin,source){
   const mesh=skin.children[0],end=mesh?.userData.podiumEnd;
   if(!mesh?.userData.streetShell||!Number.isInteger(end)||end<=0||end%3||end>=mesh.geometry.index.count)return;
   skin.userData.dynamic=true;
   const eye=new THREE.Vector3(),geo=mesh.geometry,inside={start:0,count:end};
   let owner=null,prior=null;
   const restore=()=>{
     if(!owner)return;
     geo.drawRange=prior;
     owner.restoreTowerView=null;
     owner=null;prior=null;
   };
   mesh.onBeforeRender=(_,scene,camera)=>{
     if(owner)restore();
     if(!this.insidePhysical||this.insideSource!==source||scene!==this.scene||!camera.isPerspectiveCamera)return;
     const p=this.passage,f=this.currentSurface,r=f?.inset;
     if(!r||p?.source!==source||p.disposed||this.active!==p.b||!this.upperFrame)return;
     eye.setFromMatrixPosition(camera.matrixWorld);
     const y=eye.y-p.frame.y;
     if(!(y>f.feet&&y<f.ceil))return;
     const q=localPoint(p.frame,eye.x,eye.z);
     if(!(Math.abs(q.x-r.ox)<r.w*.5&&Math.abs(q.z-r.oz)<r.d*.5))return;
     // Restore the very same drawRange object immediately after this draw.
     owner=p;prior=geo.drawRange;p.restoreTowerView=restore;geo.drawRange=inside;
   };
   mesh.onAfterRender=restore;
 }
 get liftTransit(){return this.passage?.trip??null;}
 get upperFrame(){return this.active?.interior?.userData.riseScale;}
 get currentSurface(){return this.active?.riseGrid?.[this.floor];}
 get floorStack(){
   const b=this.active,p=this.passage,r=p?.trip;
   if(!b?.riseGrid||!p)return null;
   const level=b.riseGrid[this.floor],rise=this.upperFrame;
   return {source:p.source.id,simulated:true,count:b.storeys,floor:this.floor,
     height:this.insideBase(p.x??p.frame.x,p.z??p.frame.z),base:level.base,ceiling:level.ceil,
     width:rise?b.width*rise.sx:p.frame.roomWidth,depth:rise?b.depth*rise.sz:p.frame.roomDepth,
     upper:!!rise,inset:!!level.inset,door:p.motion.fraction,retained:(p.plan?2:1)+Number(!!p.extra),
     ride:r?{from:r.source,to:r.dest.i,current:r.current,stage:r.stage,
       transfer:r.changing,progress:Math.min(1,r.elapsed/(r.duration+.98))}:null};
 }
 get liftApproach(){
   const b=this.active,p=this.passage;
   if(!b?.riseGrid||!p||this.onIndoorStair)return null;
   const hit=riseLanding(p,this.floor,b);
   return hit?{key:'lift',label:'楼层电梯 · '+b.storeys+' 层',x:b.x+hit.localX,z:b.z+hit.localZ,yaw:Math.PI*.5}:null;
 }
 prepareLanding(i){
  const p=this.passage,b=this.active;
  if(!p?.ready||p.disposed||!b?.riseGrid||p.trip||this.onIndoorStair||this.insideSource!==p.source||
     !Number.isInteger(i)||i<0||i>=b.storeys||i===this.floor)return null;
  // Preserve the two original floors, including furnished suites, stair cuts
  // and physical furniture. Only one extra deck exists after any trip.
  p.entryLayer??={interior:b.interior,colliders:b.colliders,roomColliders:b.roomColliders};
  let layer,owns=false;
  if(i<2&&p.plan){
    const lower=p.layers[i];
    layer={interior:lower.interior,colliders:lower.withShaft,roomColliders:lower.roomColliders};
  }else if(!i)layer=p.entryLayer;
  else if(i===1){
    const temp={...b,group:new THREE.Group(),interior:null,level:-1};
    this.ensureConnectedRoom({...p,b:temp},i);
    layer={interior:temp.interior,colliders:temp.colliders,roomColliders:temp.roomColliders};
    const g=b.riseGrid[i];layer.interior.position.y=g.feet;
    layer.interior.scale.y=Math.min(1,(g.ceil-g.feet)/(b.compact?2.72:3.91));
    owns=true;
  }else{layer=skyRoom(p,b.riseGrid[i]);owns=true;}
  const landing=riseLanding(p,i,layer);
  if(!landing){if(owns)release(layer.interior);return null;}
  return {p,b,layer,landing,i,owns};
 }
 arriveAtFloor(destination){
  const {p,b,layer,landing,i,owns}=destination;
  if(this.passage!==p||this.active!==b||p.disposed||this.insideSource!==p.source){
    if(owns)release(layer.interior);return null;
  }
  if(p.extra)release(p.extra);
  p.extra=owns?layer.interior:null;
  if(owns)b.group.add(layer.interior);
  if(p.plan){
    for(const low of p.layers)low.interior.visible=i<2;
    p.stairShell.visible=i<2;
    p.indoor={part:'floor',level:i,feet:landing.feet};
  }else p.entryLayer.interior.visible=i===0;
  Object.assign(b,layer,{level:i});this.floor=i;
  p.target=0;p.motion.set(0);this.refreshStats();
  return landing;
 }
 get roomLift(){
  const b=this.active;if(!b||b.storeys<2)return null;
  return b.compact||this.passage?.plan||this.upperFrame?b.interior.userData.lift:{x:-7.60,z:8.89};
 }
 get hasStreetWindows(){return !!(this.insideSource&&(this.upperFrame||this.passage?.plan)&&this.passage.ready);}
 get onIndoorStair(){return !!(this.insideSource&&this.passage?.indoor&&this.passage.indoor.part!=='floor');}
 get indoorContinuity(){
  const p=this.passage,q=p?.plan;if(!q)return null;
  return {source:p.source.id,levels:q.levels.map(l=>({floor:l.floor,feet:l.feet,ceiling:l.ceil,
    floorline:l.facadeBottom,windows:l.windows.map(w=>({...w}))})),stair:{...q.stair},roomWidth:q.w,roomDepth:q.d,wallFinish:q.finish,
    opening:{x:p.frame.x,z:p.frame.z,y:p.frame.y,yaw:p.frame.yaw,w:p.frame.width,h:p.frame.height},
    profile:p.indoor?{...p.indoor}:null,stairs:!!p.stairShell};
 }
 get indoorWindowStops(){
  const p=this.passage;if(!this.active||!p?.plan||this.onIndoorStair||this.upperFrame)return [];
  return p.plan.levels[this.floor].windows.map((w,i)=>{
    const q=streetPoint(p.frame,(w.x0+w.x1)*.5,-.83);
    return {key:'street-window-'+i,label:i===0?'临街窗边':'另一扇临街窗',...this.toRoom(q.x,q.z,p.frame.yaw+Math.PI)};
  });
 }
 get indoorStairStop(){
  const p=this.passage;if(!this.active||!p?.plan||this.onIndoorStair||this.upperFrame)return null;
  const {s,pz}=this.indoorStairEntrance(this.floor);
  return {...this.toRoom(s.x,s.z,p.frame.yaw),part:pz};
 }
 indoorStairEntrance(level){
  const p=this.passage,s=p.plan.stair;
  const side=level===0?s.lowX:s.highX;
  return {s:streetPoint(p.frame,side,s.front+.49),pz:level===0?'up':'down'};
 }
 publicLevelY(){return this.liftTransit?.feet??this.currentSurface?.feet??this.passage?.plan?.levels[this.floor]?.feet??this.floor*4.2+.13;}
 *assembleOpenBuilding(p){
  const {b,plan,frame,sx,sz,offset}=p;
  if(p.layers?.length===2&&p.stairShell)return p.b.group;
  p.layers??=[];
  for(let i=p.layers.length;i<2;i++){
    const adding=[];
    const addCollider=(x,z,w,d)=>adding.push({minX:x-w*.5,maxX:x+w*.5,minZ:z-d*.5,maxZ:z+d*.5});
    const room=makeCompactRoom({type:b.type,width:plan.w,depth:plan.d,seed:b.seed,floor:i,
      storeys:b.storeys,entranceWidth:Math.max(.79,plan.doorW-.082),architecture:plan,addCollider,
      guestSuite:p.source.id==='osm-137626370'});
    room.scale.set(1/sx,1,1/sz);room.position.y=plan.levels[i].feet;
    room.userData.roomZones=room.userData.roomZones.map(q=>({...q,x:q.x/sx,z:q.z/sz,w:q.w/sx,d:q.d/sz}));
    if(room.userData.home)room.userData.home.units={sx,sz};
    if(room.userData.lift){const a=room.userData.lift;room.userData.lift={x:a.x/sx,z:a.z/sz};}
    const lines=adding.map(q=>rectInStreet(frame,q.minX,q.maxX,q.minZ-plan.d*.5,q.maxZ-plan.d*.5));
    const local=adding.map(q=>({minX:q.minX/sx+b.x,maxX:q.maxX/sx+b.x,minZ:q.minZ/sz+b.z,maxZ:q.maxZ/sz+b.z}));
    const s=stairReservation(plan,.012),shaft=[];
    const obstacle=(x0,x1,z0,z1)=>{
      local.push({minX:b.x+x0/sx,maxX:b.x+x1/sx,minZ:b.z+(z0-offset)/sz,maxZ:b.z+(z1-offset)/sz});
      shaft.push(rectInStreet(frame,x0,x1,z0,z1));
    };
    // The planar guide expands its obstacles by the player radius itself.
    // Keep that offset inside the projected cut at the landing mouth, so
    // the first legal step on the level can immediately change destination.
    // Actual stair motion still uses the unshrunk, sided surface test.
    obstacle(s.x0,s.x1,s.z0,plan.stair.front-.313);
    if(i)obstacle(plan.stair.x0,plan.stair.mid,plan.stair.front-.034,plan.stair.front+.025);
    p.layers.push({interior:room,colliders:lines,withShaft:[...lines,...shaft],roomColliders:local});
    b.group.add(room);
    yield;
  }
  if(!p.stairShell){
    p.stairShell=buildWalkStairs(plan);
    p.stairShell.scale.set(1/sx,1,1/sz);p.stairShell.position.z=-offset/sz;
    b.group.add(p.stairShell);
    yield;
  }
  this.usePublicFloor(p,0);
  return b.group;
 }
 usePublicFloor(p,level){
  const d=p.layers?.[level];if(!d)return;
  const b=p.b;b.interior=d.interior;b.level=level;b.colliders=d.withShaft;b.roomColliders=d.roomColliders;
 }
 testIndoorStep(x,z,fromX,fromZ,blocked){
  if(this.liftTransit)return false;
  if(this.upperFrame){
    const b=this.active,q=this.toRoom(x,z);
    if(Math.abs(q.x-b.x)>=b.width/2||Math.abs(q.z-b.z)>=b.depth/2||blocked(x,z,b.colliders,WALK_RADIUS))return false;
    return {part:'floor',level:this.floor,feet:this.currentSurface.feet};
  }
  const p=this.passage;if(!p?.plan||!this.insideSource||!p.ready)return undefined;
  const from=localPoint(p.frame,fromX,fromZ),to=localPoint(p.frame,x,z);
  const before=p.indoor??{part:'floor',level:this.floor,feet:p.plan.levels[this.floor].feet};
  const next=indoorSurface(p.plan,to.x,to.z,{...before,z:from.z});
  if(!next||Math.abs(next.feet-before.feet)>.213)return false;
  if(next.part==='floor'){
    const layer=p.layers[next.level];if(!layer)return false;
    if(blocked(x,z,this.doorColliders(x,z,layer.colliders),WALK_RADIUS))return false;
  }
  return next;
 }
 settleIndoorStep(pose){
  const p=this.passage;if(!p?.plan||!pose)return false;
  const floorChanged=pose.level!==this.floor;
  p.indoor=pose;
  if(floorChanged){this.floor=pose.level;this.usePublicFloor(p,this.floor);this.refreshStats();}
  return floorChanged;
 }
 restoreIndoorStair(x,z,record){
  const p=this.passage;if(!p?.plan||!p.ready||!this.insideSource||!record||record.level!==this.floor||this.upperFrame||this.liftTransit)return false;
  const q=localPoint(p.frame,x,z),s=p.plan.stair;
  if(q.z<s.rear||q.z>=s.front||q.x<s.x0||q.x>s.x1)return false;
  const next=indoorSurface(p.plan,q.x,q.z,{part:'landing',level:record.level,z:s.turn});
  if(!next||next.part==='floor'||next.part!==record.part||Math.abs(record.feet-next.feet)>.024)return false;
  this.settleIndoorStep(next);return true;
 }
 ensureConnectedRoom(p,floor){
  if(p.b.interior&&p.b.level===floor)return;
  if(p.plan){for(const _ of this.assembleOpenBuilding(p)){}this.usePublicFloor(p,floor);return;}

  const {b,offset,frame,sx,sz}=p;
  if(b.interior)release(b.interior);
  const boxes=[];
  const addCollider=(x,z,w,d)=>boxes.push({minX:x-w*.5,maxX:x+w*.5,minZ:z-d*.5,maxZ:z+d*.5});
  const entranceWidth=Math.min(b.width-.27,(frame.width-.09)/sx);
  const config={type:b.venue??b.type,width:b.compact?b.width:b.width-.5,
    depth:b.compact?b.depth:b.depth-.5,seed:b.seed,floor,connected:true,
    entranceWidth,directory:b.directory,storeys:b.storeys,addCollider,suiteDemo:p.source.id==='osm-137626370'};
  b.interior=b.compact?makeCompactRoom({...config,sample:b.type==='residence'&&p.source.seed%7===0})
    :createInterior(config);
  b.interior.position.y=floor*4.2+.13;
  b.interior.scale.y=b.compact?1:Math.min(1,(p.source.height||4)/3.91);
  b.level=floor;
  // Floor-guide positions are in the absolute canonical room coordinate
  // system, not the centred mesh's local one. World collision uses the same
  // shapes below, only after rotating and scaling into the street frame.
  b.roomColliders=boxes.map(c=>({minX:c.minX+b.x,maxX:c.maxX+b.x,minZ:c.minZ+b.z,maxZ:c.maxZ+b.z}));
  b.colliders=boxes.map(c=>rectInStreet(frame,c.minX,c.maxX,c.minZ,c.maxZ,sx,sz,offset));
  b.group.add(b.interior);
 }
 makePassage(source){
  const frame={...source.walkableDoor};
  frame.y=precinctHeight(frame.x,frame.z)+gardenHeight(frame.x,frame.z);
  const compact=(frame.compact||source.type==='residence')&&!source.venue;
  const venueSized=source.venue==='arcade'||source.venue==='pool';
  const b={id:'inside-'+source.id,x:source.x,z:source.z,seed:source.seed,venue:source.venue,
    type:source.type,name:source.name,compact,directory:MIXED.get(source.id),
    width:compact||venueSized?frame.roomWidth:20,depth:compact||venueSized?frame.roomDepth:22,
    colliders:[],roomColliders:[],interior:null};
  b.storeys=b.directory?.length??(source.openBuilding||source.venue==='cinema'||source.height>=7.72?2:1);
  // Lift labels and coordinates are generated inside compact ground plans.
  if(b.compact&&b.width<2.34)b.storeys=1;
  b.riseGrid=makeStack(source);
  if(b.riseGrid){b.storeys=b.riseGrid.length;b.directory=b.riseGrid.map(()=>b.type);}
  const sx=frame.roomWidth/b.width,sz=frame.roomDepth/b.depth,offset=-frame.roomDepth*.5+(source.openBuilding?0:.018);
  const group=new THREE.Group();group.name='connected-room-'+source.id;b.group=group;
  const origin=streetPoint(frame,0,offset);
  group.position.set(origin.x,frame.y,origin.z);group.rotation.y=frame.yaw;group.scale.set(sx,1,sz);
  const motion=makeMovingDoor(frame,b.type);
  return {source,frame,b,sx,sz,offset,motion,plan:source.openBuilding??null,indoor:null,layers:null,target:1,openedFor:0,ready:false,disposed:false};
 }
 planWarmRoom(p){
  if(p.plan){
    p.job={iterator:this.assembleOpenBuilding(p),phase:'layout',remaining:[]};
    p.built=()=>{p.job.remaining=this.connectedTextures(p.b.group);};
    return;
  }
  const {b,sx,sz,frame,offset}=p,boxes=[];
  const addCollider=(x,z,w,d)=>boxes.push({minX:x-w*.5,maxX:x+w*.5,minZ:z-d*.5,maxZ:z+d*.5});
  const config={type:b.venue??b.type,width:b.compact?b.width:b.width-.5,depth:b.compact?b.depth:b.depth-.5,
    seed:b.seed,floor:0,connected:true,suiteDemo:p.source.id==='osm-137626370',entranceWidth:Math.min(b.width-.27,(frame.width-.09)/sx),directory:b.directory,storeys:b.storeys,addCollider};
  function* compact(){return makeCompactRoom({...config,sample:b.type==='residence'&&p.source.seed%7===0});}
  p.job={iterator:b.compact?compact():interiorBuildStages({...config,onRoot:room=>b.group.add(room)}), phase:'layout',remaining:[],waiting:0};
  p.built=room=>{
    room.position.y=.13;room.scale.y=b.compact?1:Math.min(1,(p.source.height||4)/3.91);
    b.interior=room;b.level=0;
    b.roomColliders=boxes.map(c=>({minX:c.minX+b.x,maxX:c.maxX+b.x,minZ:c.minZ+b.z,maxZ:c.maxZ+b.z}));
    b.colliders=boxes.map(c=>rectInStreet(frame,c.minX,c.maxX,c.minZ,c.maxZ,sx,sz,offset));
    if(!room.parent)b.group.add(room);
    p.job.remaining=this.connectedTextures(room);
  };
 }
 connectedTextures(root){
  const needed=new Set();
  root.traverse(o=>{
    if(!o.isMesh)return;
    for(const mat of Array.isArray(o.material)?o.material:[o.material])for(const t of Object.values(mat))if(t?.isTexture&&!this.roomTextures.has(t))needed.add(t);
  });
  return [...needed].sort((a,b)=>(b.image?.width??0)*(b.image?.height??0)-(a.image?.width??0)*(a.image?.height??0));
 }
 finishWarm(p){
  if(p.disposed||p.ready)return;
  this.doorPreparation.ready++;
  p.ready=true;p.job=null;p.built=null;
  if(this.passage===p){
    if(p.preview){release(p.preview);p.preview=null;}
    if(!p.b.group.parent)this.scene.add(p.b.group);
    if(p.plan){this.doorBank.openWindows(p.source.id);this.doorBank.sync(this.chunks.values());}
  }
 }
 stepWarm(p,renderer,scene,camera,wet){
  if(p.disposed||p.ready||!p.job)return;
  const j=p.job;
  if(j.phase==='layout'){
    const t=performance.now(),step=j.iterator.next();
    this.doorPreparation.layoutMaxMs=Math.max(this.doorPreparation.layoutMaxMs,performance.now()-t);
    if(step.done){
      p.built(step.value);j.iterator=null;j.phase='upload';
    }
    return;
  }
  if(j.phase==='upload'){
    let pixels=0;
    while(j.remaining.length){
      const t=j.remaining[0],count=(t.image?.width??1)*(t.image?.height??1);
      if(pixels&&pixels+count>1150000)break;
      j.remaining.shift();
      if(!this.roomTextures.has(t)){
        const begin=performance.now();renderer.initTexture(t);this.roomTextures.add(t);
        this.doorPreparation.uploadMaxMs=Math.max(this.doorPreparation.uploadMaxMs,performance.now()-begin);
      }
      pixels+=count;
    }
    if(j.remaining.length)return;
    j.phase='compiled';
    if(!renderer.extensions.has('KHR_parallel_shader_compile')){this.finishWarm(p);return;}
    const jobs=[renderer.compileAsync(p.b.group,camera,scene)];
    if(wet){
      const restore=renderer.getRenderTarget(),fake=new THREE.WebGLRenderTarget(1,1);
      try{
        renderer.setRenderTarget(fake);
        jobs.push(renderer.compileAsync(p.b.group,camera,scene));
      }finally{renderer.setRenderTarget(restore);fake.dispose();}
    }
    const timer=setTimeout(()=>this.finishWarm(p),2200);
    Promise.allSettled(jobs).finally(()=>{clearTimeout(timer);this.finishWarm(p);});
  }
 }
 prepareEntrance(renderer,scene,camera,x,z,yaw,time,goodFrame){
  const p=this.passage;
  if(p&&!p.ready){
    if(p.target)this.stepWarm(p,renderer,scene,camera,time==='rain');
    return;
  }
  let b=this.pendingEntry;
  if(b?.id===p?.source.id||!b?.walkableDoor||this.insideSource){this.dropWarmEntrance();return;}
  const d=b.walkableDoor,vec=localPoint(d,x,z);
  const aligned=Math.cos(yaw-d.yaw)>.48,near=Math.abs(vec.x)<2.35&&vec.z>.15&&vec.z<4.4;
  if(!aligned||!near){this.dropWarmEntrance();return;}
  if(this.roomWarm?.source.id!==b.id){
    this.dropWarmEntrance();
    this.roomWarm=this.makePassage(b);this.planWarmRoom(this.roomWarm);this.doorPreparation.prefetched++;
  }
  if(goodFrame)this.stepWarm(this.roomWarm,renderer,scene,camera,time==='rain');
 }
 dropWarmEntrance(){
  const p=this.roomWarm;if(!p)return;
  this.roomWarm=null;p.disposed=true;this.doorPreparation.canceled++;
  p.job?.iterator?.return?.();p.job=null;p.built=null;
  release(p.b.group);release(p.motion.root);
 }
 activatePassage(source,defer=false){
  if(this.passage?.source.id===source.id)return this.passage;
  if(this.insideSource||!source.walkableDoor)return null;
  this.dropPassage();
  let p;
  if(this.roomWarm?.source.id===source.id){
    p=this.roomWarm;this.roomWarm=null;
  }else{
    this.dropWarmEntrance();
    p=this.makePassage(source);
  }
  this.passage=p;
  if(defer){
    p.wasPrepared=p.ready;
    if(p.ready)this.doorPreparation.used++;else this.doorPreparation.cold++;
    if(!p.ready){
      if(!p.job)this.planWarmRoom(p);
      p.preview=makeDoorReveal(p.frame,p.b.type);this.scene.add(p.preview);
    }else this.scene.add(p.b.group);
  }else{
    if(p.job?.iterator){
      let step;do{step=p.job.iterator.next();}while(!step.done);
      p.built(step.value);
    }else if(!p.b.interior)this.ensureConnectedRoom(p,0);
    if(p.ready)this.scene.add(p.b.group);else this.finishWarm(p);
  }
  this.scene.add(p.motion.root);
  if(p.plan&&p.ready)this.doorBank.openWindows(p.source.id);
  this.doorBank.hide(source.id);this.doorBank.sync(this.chunks.values());
  return p;
 }
 dropPassage(){
  if(!this.passage)return;
  const p=this.passage;p.disposed=true;
  p.restoreTowerView?.();
  p.job?.iterator?.return?.();p.job=null;p.built=null;
  if(p.preview)release(p.preview);
  release(p.b.group);release(p.motion.root);
  this.passage=null;this.doorBank.hide(null);this.doorBank.openWindows(null);
 }
 advanceDoor(dt,x,z) {
  const p=this.passage;if(!p)return;
  p.openedFor+=dt;
  const q=localPoint(p.frame,x,z),abs=Math.abs(q.x);
  const leftDoor=(q.z>3.3||abs>2.7)&&doorRange(p.source,x,z)>DOOR_REACH+.20;
  if(!this.insideSource&&(leftDoor||p.openedFor>9&&q.z>1.22))p.target=0;
  if(this.insideSource&&(this.floor||q.z<-3.3))p.target=0;
  const aim=(p.target&&!p.ready) ? .30:p.target;
  p.motion.set(p.motion.fraction+Math.sign(aim-p.motion.fraction)*Math.min(Math.abs(aim-p.motion.fraction),dt*(p.target?1.92:1.62)));
  if(!this.insideSource&&p.target===0&&p.motion.fraction===0){
    this.dropPassage();this.doorBank.sync(this.chunks.values());
  }
 }
 // Main's movement integrator still resolves each axis with continuous
 // world coordinates. Only the carved threshold can cancel the source
 // polygon's solid footprint. All neighbours and street props remain solid.
 doorColliders(x,z,streetColliders){
  const p=this.passage;if(!p||this.upperFrame)return streetColliders;
  const q=localPoint(p.frame,x,z),half=p.frame.width*.5;
  const gap=Math.abs(q.x)<half-.33&&q.z>-.34&&q.z<.48;
  if(this.insideSource){
    if(this.floor||p.motion.fraction<.94||Math.abs(q.x)>=half-.33){
      if(this.floor||q.z>-.92)return [...streetColliders,rectInStreet(p.frame,-half,half,-.032,.042)];
    }
    if(!gap&&q.z>0)return [...streetColliders,rectInStreet(p.frame,-2,2,-.04,.035)];
    return streetColliders;
  }
  return gap&&p.ready&&p.motion.fraction>=.94?streetColliders.filter(c=>c.source!==p.source):streetColliders;
 }
 crossDoor(x,z){
  const p=this.passage;if(!p||!p.ready||p.motion.fraction<.94||this.floor)return null;
  const q=localPoint(p.frame,x,z);
  if(Math.abs(q.x)>=p.frame.width*.5-.32)return null;
  if(!this.insideSource&&q.z<=-.08&&q.z>-.40){
    this.insideSource=p.source;this.active=p.b;this.floor=0;this.room='入口';
    if(p.plan){this.usePublicFloor(p,0);p.indoor={part:'floor',level:0,feet:p.plan.levels[0].feet};}
    this.refreshStats();return 'enter';
  }
  if(this.insideSource&&q.z>.10){
    this.insideSource=null;this.active=null;this.floor=0;this.room='';p.indoor=null;
    p.openedFor=0;p.target=1;this.lastKey='';this.refreshStats();return 'exit';
  }
  return null;
 }
 interaction(x,z){
  if(this.deck){
   const b=this.deck.source;
   return Math.hypot(x-b.x+1.42,z-b.z)<2.46?{text:'乘电梯 · 返回一层大堂',action:'descend'}:null;
  }
  if(this.insideSource){
    const p=this.passage,b=this.active,q=localPoint(p.frame,x,z),lp=this.toRoom(x,z);
    if(this.onIndoorStair)return{text:'沿踏步走到平台 · 階段',action:'passage'};
    if(this.liftTransit)return null;
    if(p.plan&&!this.upperFrame){
      const stop=this.indoorStairEntrance(this.floor).s;
      if(Math.hypot(x-stop.x,z-stop.z)<.67)
        return{text:this.floor?'沿扶手走下楼 · 1F':'沿踏步走上楼 · 2F',action:'passage'};
    }
    const lift=this.roomLift,rad=b.compact||p.plan?1.0:2.3;
    const uf=this.upperFrame;
    if(lift&&Math.hypot((lp.x-b.x-lift.x)*(uf?.sx??1),(lp.z-b.z-lift.z)*(uf?.sz??1))<(uf?1.06:rad))
      return{text:b.riseGrid?'楼层电梯 · '+b.storeys+' 层模拟空间':b.directory?'楼层电梯 · 选择去处':this.floor?'乘电梯 · 返回一层':'乘电梯 · 探索二层',action:'elevator'};
    if(!this.floor&&Math.abs(q.x)<2&&q.z>-2.45)
      return p.target?{text:'出口已打开 · 走回街道',action:'passage'}:{text:'推开出口 · 走回街道',action:'door'};
    return null;
  }
  let best=null,distance=DOOR_REACH;
  for(const b of this.buildings){
    if(b.entry.inaccessible)continue;
    const d=doorRange(b,x,z);
    if(d<distance){best=b;distance=d;}
  }
  this.pendingEntry=best;
  if(!best)return null;
  if(!best.walkableDoor)return{text:'仅展示外观 · '+best.name+' · 无连续可通行入口',action:'closed'};
  const open=this.passage?.source.id===best.id&&this.passage.target===1;
  return {text:open?(this.passage.ready?'门已打开 · 向前走入':'门正在打开'):(best.type==='residence'?'推门 · 共用玄关':best.venue==='cinema'?'推门 · 放映厅大堂':'推门 · '+best.name),action:open?'passage':'door'};
 }
 openDoor(){
  if(this.currentSurface&&this.floor||this.liftTransit)return false;
  const p=this.insideSource?this.passage:this.pendingEntry&&this.activatePassage(this.pendingEntry,true);
  if(!p)return false;
  p.target=1;p.openedFor=0;return true;
 }
 // Explicit map/pin/lift repositioning still works; the E key never calls
 // this shortcut. Walking through doors always uses crossDoor.
 enterBuilding(){
  const p=this.pendingEntry&&this.activatePassage(this.pendingEntry);
  if(!p)return null;
  p.target=0;p.motion.set(0);
  this.insideSource=p.source;this.active=p.b;this.floor=0;this.room='入口';
  if(p.plan){this.usePublicFloor(p,0);p.indoor={part:'floor',level:0,feet:p.plan.levels[0].feet};}
  this.refreshStats();
  // Old pins whose location has become a wall fall back to the vestibule,
  // never inside the new stair opening where the floor cannot accept a walk.
  const depth=p.plan?Math.min(-p.plan.stair.front-.43,1.21):Math.min(p.frame.roomDepth*.33,2.45),
    spot=streetPoint(p.frame,0,-depth);
  return{...spot,yaw:p.frame.yaw,pitch:0};
 }
 exitBuilding(){
  if(!this.insideSource)return null;
  const source=this.insideSource;
  this.insideSource=null;this.active=null;this.floor=0;this.room='';
  this.dropPassage();this.pendingEntry=null;this.lastKey='';this.refreshStats();
  return {...source.entry,yaw:source.entry.yaw+Math.PI};
 }
 nearBuildings(x0,z0,x1,z1){
  const near=b=>b.maxX>=x0&&b.minX<=x1&&b.maxZ>=z0&&b.minZ<=z1;
  const real=this.catalog.filter(near);
  if(!insideCore(x0,z0,x1,z1))insideTileRange(x0,z0,x1,z1,(cx,cz)=>{
    if(!isOuter(cx,cz))return;
    for(const b of this.generatedBuildings(cx,cz))if(near(b))real.push(b);
  });
  return real;
 }
 pickedBuilding(x,z){
  return this.nearBuildings(x,z,x,z).find(b=>contains(b.points,x,z));
 }
 // Earlier saved viewpoints may reference the unnamed copy.
 resolveEntranceId(id){return replacedEntrances.get(id)??id;}
 doorAt(b){
  if(b.osm)return entrance(b);
  const plan=this.outerPlan(b.cx,b.cz);
  return entrance(b,plan.legacy?legacyDoorRoads(b.cx,b.cz):this.outerRoads(b.minX,b.minZ,b.maxX,b.maxZ,44));
 }
 atBuilding(b){
  const point=this.doorAt(b);
  if(point.inaccessible)return null;
  this.leaveUpper();this.buildChunk(b.cx,b.cz);
  const actual=b.osm?b:this.chunks.get(key(b.cx,b.cz))?.buildings.find(q=>q.id===b.id)??b;
  this.pendingEntry=actual;return {...point,name:actual.name,closed:!actual.walkableDoor};
 }
 get tower(){return this.deck??DECK_BY_ID.get(this.insideSource?.id)??null;}
 towerEntrance(id){
  const source=CATALOG.find(b=>b.id===id);
  if(!source||!DECK_BY_ID.has(id))return null;
  this.leaveUpper();
  this.buildChunk(source.cx,source.cz);
  const point=entrance(source);
  if(point.inaccessible)return null;
  this.pendingEntry=source;
  return {...point,name:source.name};
 }
 showTower(id,visible){
  const b=CATALOG.find(b=>b.id===id);
  this.chunks.get(key(b.cx,b.cz))?.root.children.forEach(child=>{
    if(child.userData.towerId===id)child.visible=visible;
  });
 }
 ascend(id){
  const def=DECK_BY_ID.get(id),source=CATALOG.find(b=>b.id===id);
  if(!def||!source)return null;
  this.leaveUpper();
  this.buildChunk(source.cx,source.cz);
  entrance(source);
  this.deck=createDeck(def,source);
  this.scene.add(this.deck.root);
  this.showTower(id,false);
  this.pendingEntry=null;this.lastKey='';
  return this.deck.spawn;
 }
 dropDeck(){
  if(!this.deck)return;
  const {id,root}=this.deck;
  release(root);this.deck=null;this.showTower(id,true);this.lastKey='';
 }
 descend(){
  if(!this.deck)return null;
  const source=this.deck.source;
  this.dropDeck();
  this.pendingEntry=source;
  const point=this.enterBuilding();
  return point??{...source.entry,yaw:source.entry.yaw+Math.PI};
 }
 leaveUpper(){this.dropWarmEntrance();this.dropDeck();if(this.insideSource)this.exitBuilding();else this.dropPassage();this.floor=0;this.active=null;}
 selectStorey(i){
  const b=this.active,p=this.passage;
  if(!b||!p||this.onIndoorStair||!Number.isInteger(i)||i<0||i>=b.storeys||i===this.floor)return null;
  if(b.riseGrid){const destination=this.prepareLanding(i);return destination?this.arriveAtFloor(destination):null;}
  this.floor=i;if(b.directory)b.type=b.directory[i];
  if(p.plan)p.indoor={part:'floor',level:i,feet:p.plan.levels[i].feet};
  p.target=0;p.motion.set(0);
  this.ensureConnectedRoom(p,i);this.refreshStats();
  const lift=this.roomLift;
  if((b.compact||p.plan)&&lift)return {...this.toStreet(b.x+lift.x+.37/p.sx,b.z+lift.z,-.47),pitch:-.065};
  return {...this.toStreet(b.x-7.60,b.z+8.89,-Math.PI*.512),pitch:-.065};
 }
 changeFloor(){return this.selectStorey(this.floor?0:1);}
 destination(type){
  this.leaveUpper();
  const surrounding=this.nearbyOuterPlaces(this.position.x,this.position.z);
  const choices=[...surrounding,...CATALOG].filter(b=>(b.venue??b.type)===type);
  choices.sort((a,b)=>Math.hypot(a.x-this.position.x,a.z-this.position.z)-Math.hypot(b.x-this.position.x,b.z-this.position.z));
  let fallback=null;
  for(const b of choices.slice(0,18)){
    const p=this.doorAt(b);if(p.inaccessible||(b.osm?!entryClear(p.x,p.z,b):!this.freeAt(p.x,p.z,.43)))continue;
    if(b.doorFitDone&&!b.walkableDoor)continue;
    this.buildChunk(b.cx,b.cz);
    const actual=b.osm?b:this.chunks.get(key(b.cx,b.cz))?.buildings.find(q=>q.id===b.id)??b;
    if(!actual.walkableDoor){if(!fallback)fallback=actual;continue;}
    this.pendingEntry=actual;return{...p,name:actual.name};
  }
  if(fallback){this.pendingEntry=fallback;return{...fallback.entry,name:fallback.name,closed:true};}
  return null;
 }
}
