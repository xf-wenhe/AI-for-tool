// Run: node city-afterglow_test.cjs. Uses the same renderer and world plans
// as the game, without a WebGL context, network or browser storage.
'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
global.window=global;
global.THREE=require('./vendor/three.min.js');
for(const script of ['world','signals','districts','city-contracts','city-exhibits',
    'city-trials','city-street-life','gameplay','city-afterglow'])require('./'+script+'.js');

const effect=window.CityAfterglow;
// Disable the optional hook for baseline draw counts only; call it manually
// after actor/mission geometry. The integrated branch is verified below.
window.CityAfterglow=null;
const scene=new THREE.Scene(),world=new CityWorld(scene);
const p={x:0,z:5,y:0,hp:100,maxHp:100,stamina:100,heat:0,credits:120};
let calls=0,dialog=null;
function count(){calls++;}
const g=new CityGameplay(scene,world,{player:p,save:count,notice:count,sound:count,
  motion:()=>({hours:19.75}),look:()=>new THREE.Vector3(0,0,-1),dialog(d){dialog=d;count();}});
const r=g.art;
const archive=[-8,-60.88],station=[15,-95],market=[35.4,-33];
const sites=[archive,station,market];
const counts=()=>r.all.map(b=>b.count);
const peak=[0,0,0,0],added=[0,0,0,0];
function consume(x,z,t=0,reduce=false,quality='medium') {
  Object.assign(p,{x,z});
  world.setEffects({quality,reducedEffects:reduce});world.update(x,z,0,t);
  g.update(0,t);
  const before=counts(),objects=g.objects.slice(),people=g.actors.slice();
  const save=JSON.stringify(g.serialize()),player=JSON.stringify(p),focus=g.focus(),goal=g.goal();
  const prev=scene.children.length,n=calls,hash=createHash('sha256'),prefix=createHash('sha256');
  for(const b of r.all)prefix.update(b.instanceMatrix.array.subarray(0,b.count*16));
  effect.draw(g,r);
  assert.equal(n,calls,'art must not call simulation services');
  assert.equal(save,JSON.stringify(g.serialize()));
  assert.equal(player,JSON.stringify(p));
  assert.equal(scene.children.length,prev,'no additional draw calls or objects');
  assert.equal(g.focus(),focus);
  assert.deepEqual(g.goal(),goal);
  assert(!g.actors.some((a,i)=>a!==people[i]));
  assert(!g.objects.some((a,i)=>a!==objects[i]));
  assert.equal(world.chunks.size,25);
  const after=counts(),base=createHash('sha256');
  for(let i=0;i<4;i++) {
    const b=r.all[i];
    base.update(b.instanceMatrix.array.subarray(0,before[i]*16));
    assert(b.count<=b.instanceMatrix.count);
    const mat=b.instanceMatrix.array.subarray(before[i]*16,after[i]*16);
    assert(mat.every(Number.isFinite));
    hash.update(mat);
    if(b.instanceColor)hash.update(b.instanceColor.array.subarray(before[i]*3,after[i]*3));
    peak[i]=Math.max(peak[i],after[i]);
    added[i]=Math.max(added[i],after[i]-before[i]);
  }
  assert.equal(prefix.digest('hex'),base.digest('hex'),'overwrote existing actor/mission geometry');
  return {n:after.reduce((a,v,i)=>a+v-before[i],0),cells:after.map((v,i)=>v-before[i]),
    hash:hash.digest('hex').slice(0,16)};
}
function restore(stage,ending,night,policy,shelf=false) {
  g.restore({stage,ending,path:1,civic:{night,policy,shelf}});
}
for(let stage=0;stage<4;stage++){
  restore(stage,2,4,3,true);
  for(const pt of sites)assert.equal(consume(...pt).n,0,'future outcome leaked');
}
g.restore(null);
for(const pt of sites)assert.equal(consume(...pt).n,0);
g.restore({stage:4});
for(const pt of sites)assert.equal(consume(...pt).n,0,'no implied outcome on missing old fields');
g.restore({stage:4,ending:1});
assert(consume(...archive).n>10);assert.equal(consume(...station).n,0);
restore(4,1,3,2);
assert.equal(consume(...market).n,0);
restore(4,1,4,3,false);
for(const pt of [market,station])assert.equal(consume(...pt).n,0,'roof ending requires the rack');
console.log('PASS no spoilers through stage 3, legacy saves, incomplete and impossible route choices');

const sets=sites.map(()=>new Set());
for(const ending of [1,2])for(const policy of [1,2,3]) {
  restore(3,0,0,0);
  g.broadcast(ending);
  assert(dialog&&g.story.stage===4&&g.story.ending===ending);
  Object.assign(g.districts.d,{night:3,shelf:policy===3,permit:1});
  g.districts.finalize(policy);
  assert.equal(g.districts.d.policy,policy);
  assert.equal(g.districts.d.night,4);
  for(const [i,pt] of sites.entries()) {
    const at0=consume(...pt,0,true),frozen=consume(...pt,98.25,true),later=consume(...pt,1.5);
    assert(at0.n>12&&at0.n<125,at0.n);
    assert.deepEqual(at0,frozen,'reduced effects must be static');
    if(i===0&&ending===1 || i===2&&policy!==2)assert.notEqual(at0.hash,later.hash);
    else assert.equal(at0.hash,later.hash);
    sets[i].add(at0.hash);
    const saved=JSON.parse(JSON.stringify(g.serialize()));
    g.restore(saved);
    assert.deepEqual(consume(...pt),at0);
  }
  for(const [x,z] of [[-7,-77],[0,-84],[14,-100],[14,-102],[27,-25],[27,-27],[0,0],[69,-123]]) {
    assert(!world.isBlocked(x,z,.38));
    consume(x,z,31);
  }
}
assert.deepEqual(sets.map(set=>set.size),[2,3,3]);
console.log('PASS real broadcast and finalize branches, 2 × 3 endings, 8 distinct designs, reduced motion, mission markers and save round-trip');
for(const pt of [[680,-290],[-105,300],[0,0],[5000,-6400]])assert.equal(consume(...pt).n,0);
assert(consume(-8,-32,0,false,'medium').n>0);
assert.equal(consume(-8,-32,0,false,'low').n,0);
for(const pt of sites) {
  consume(...pt);
  for(const b of [r.body,r.neon,r.round]) {
    const prior=counts();
    b.count=b.instanceMatrix.count-1;
    const tight=counts();
    effect.draw(g,r);
    assert.deepEqual(counts(),tight,'partial display when a batch is full');
    r.all.forEach((batch,i)=>batch.count=prior[i]);
  }
}
console.log('PASS distance/quality culling, 5 km streaming, depleted budgets, zero new draw calls. Peak batches:',peak,'peak added:',added);

if(String(r.draw).includes('CityAfterglow')) {
  for(const [x,z] of sites) {
    consume(x,z);
    const expected=counts();
    window.CityAfterglow=effect;
    r.draw(g);
    window.CityAfterglow=null;
    assert.deepEqual(counts(),expected);
    for(const b of r.all)if(b.count)assert.equal(b.instanceMatrix.updateRanges[0].count,b.count*16);
  }
  console.log('PASS integrated renderer hook and published ranges');
}
