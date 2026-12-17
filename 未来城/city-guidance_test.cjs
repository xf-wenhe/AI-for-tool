// Offline: node city-guidance_test.cjs
// Exercise the actual atlas pathfinder with the real deterministic buildings.
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
require('./world.js');
require('./city-guidance.js');

// Read the private helper in this Node process, not in the game or any browser.
const src=fs.readFileSync(require.resolve('./ui.js'),'utf8');
const tag='window.CityHUD = CityHUD;';
assert(src.includes(tag));
vm.runInThisContext(src.replace(tag,tag+' window.routeQA = walkingLine;'),{filename:'ui.js'});
assert.equal(typeof routeQA,'function');
const ridingAware=/function walkingLine\([^)]*radius/i.test(src);
const world=new CityWorld(new THREE.Scene());
world.update(0,-80,0,0);
const spawn={x:0,z:5,name:'旧街'};
const sites=[spawn,...CityWorld.places,{x:14,z:-102,name:'云轨车站'},{x:8,z:42,name:'潮行'}];
const at=p=>({x:p.x,z:p.z});
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const make=(p,g,ride=false)=>({player:{...at(p),hp:100,heat:0},target:{...at(g),type:'quest',label:g.name},
  ride:ride?{speed:7}:null});
let counts=0,samples=0;
const timings=[];
function find(...args) {
  counts++;
  const start=performance.now();
  const result=routeQA(...args);
  timings.push(performance.now()-start);
  return result;
}
function safeLine(a,b,r) {
  const steps=Math.ceil(d(a,b)/.075)||1;
  for (let n=0;n<=steps;n++) {
    const x=a.x+(b.x-a.x)*n/steps,z=a.z+(b.z-a.z)*n/steps;
    samples++;
    if (world.isBlocked(x,z,r)) return false;
  }
  return true;
}
function routeOK(route,s,r) {
  assert(route && route.points.length>2);
  assert.deepEqual(route.points[0],at(s.player));
  assert.deepEqual(route.points.at(-1),at(s.target));
  assert.deepEqual(route.next,route.points[1]);
  let length=0;
  for (let j=1;j<route.points.length;j++) {
    const a=route.points[j-1],b=route.points[j];
    assert(safeLine(a,b,r),'leg crosses wall '+JSON.stringify([a,b]));
    length+=d(a,b);
  }
  assert.equal(route.metres,Math.round(length));
}
const guide=new CityGuidance(find);
let clock=0,covered=0,clear=0,far=0,ridden=0,legacy=0;
for (const a of sites) for (const b of sites) for (const bike of [false,true]) {
  if (a===b) continue;
  const state=make(a,b,bike),radius=bike ? .94 : .38;
  const path=guide.get(state,clock+=1000);
  if (d(a,b)>320) { assert.equal(path,null);far++;continue; }
  if (path) {
    routeOK(path,state,radius);
    covered++;
    if (bike) ridden++;
  } else if (safeLine(a,b,radius)) clear++;
  else if (bike&&!ridingAware) legacy++;
  else assert.fail('missing route '+a.name+' -> '+b.name+' on '+(bike?'scooter':'foot'));
}
assert(covered>=30 && clear>0 && far>0);
assert(!ridingAware || ridden>15);
console.log('PASS actual landmarks',{covered,ridden,clear,far,legacy,samples});

// A HUD-like 15 Hz stream follows each route using nothing except next.
// A perfectly ordinary corner should not get stuck pointing behind the player.
let turns=0,steps=0;
for (const place of CityWorld.places) for (const bike of [false,true]) {
  if (bike&&!ridingAware) continue;
  const state=make(spawn,place,bike),radius=bike ? .94 : .38;
  const h=new CityGuidance(find);
  let last=null;
  const initial=counts;
  for (let n=0;n<1800 && d(state.player,place)>3;n++) {
    const path=h.get(state,n*1000/15);
    const next=path?.next || place;
    if (last && d(last,next)>1) turns++;
    last=next;
    const before=at(state.player);
    const step=Math.min(1,(bike?14.4:4.2)/15/(d(before,next)||1));
    state.player.x+=(next.x-before.x)*step;
    state.player.z+=(next.z-before.z)*step;
    assert(safeLine(before,state.player,radius),'corner clipped on approach to '+place.name);
    steps++;
  }
  assert(d(state.player,place)<=3,'failed to reach '+place.name);
  assert(counts-initial<=2,'oscillating navigation on approach to '+place.name);
}
assert(turns>8 && turns<64);
console.log('PASS guided approaches',{turns,steps,searches:counts});

const fixture=make({x:8,z:18},{x:39,z:32,name:'test'});
const wall=(i,j)=>({blockers:!i&&!j?[{x0:14,x1:30,z0:12,z1:36}]:[]});
const h=new CityGuidance(find,wall);
let now=0;
const route=h.get(fixture,now),initial=counts;
assert(route);
const start=performance.now();
for (let i=1;i<=6000;i++) {
  fixture.target.z=32+.04*Math.sin(i/7);
  const q=h.get(fixture,now+=66);
  assert(q && q.next.x===route.next.x && d(q.points.at(-1),fixture.target)<.001);
}
assert.equal(counts,initial,'slight NPC movement caused repeated searches');
console.log('PASS moving pin, 6000 cached calls',Math.round(performance.now()-start),'ms');
// Changing the target must not keep showing the previous route. A missing,
// sealed, invalid or distant destination gets only the normal compass.
for (const patch of [{timer:7},{hostile:{}},{stage:'REC'},{stage:'LIVE'},
                     {signals:{clue:'scan'}},{trials:{active:true}},{target:null},
                     {player:{x:0,z:0,hp:0}},{player:{x:0,z:0,heat:2}},
                     {target:{x:Infinity,z:0}},{target:{x:8,z:19}},
                     {target:{x:1e12,z:3}},{target:{x:480,z:0}}]) {
  assert.equal(h.get({...fixture,...patch},now+=500),null);
}
assert.equal(h.get({...fixture,target:{x:20,z:20}},now+=500),null);
assert.equal(new CityGuidance(find,()=>null).get(fixture,1),null);
assert.equal(new CityGuidance((a,b)=>[a,b,b],wall).get(fixture,1),null);
assert.equal(new CityGuidance((a,b)=>[a,{x:999,z:99},b],wall).get(fixture,1),null);
assert.deepEqual(new CityGuidance(find,wall).get(fixture,1),h.get(fixture,now+=500));
const stale=h.get(fixture,now+=500);
assert(stale);
fixture.player={x:40,z:18};
assert(!h.get(fixture,now+=50),'old waypoint retained on a clear street');
fixture.player={x:8,z:18};
const calls=counts;
for(let i=0;i<1000;i++) {
  fixture.target.label=String(i);
  h.get(fixture,now+=10);
}
assert(counts-calls<=34,'search exceeded 3.34 calls per second');
for(let i=0;i<160;i++)h.get(make({x:i*96,z:0},{x:i*96+30,z:0}),now+=340);
assert(h.blocks.size<=64,'unbounded city cache');
timings.sort((a,b)=>a-b);
console.log('PASS eligibility, blocked pin, stale join, search budget and bounded cache. Atlas p95',
  timings[Math.floor(timings.length*.95)].toFixed(2),'ms');
world.dispose();
