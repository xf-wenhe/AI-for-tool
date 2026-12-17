// Offline: node city-trials_test.cjs [--standalone]
// Runs game logic and real acceleration/steering/collision without a renderer.
// No browser, profile, persistent storage, or direct position edits during laps.
'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
for (const file of ['world','signals','districts','city-contracts','city-exhibits','city-ride','city-trials','gameplay']) {
  require('./'+file+'.js');
}
const isolated=process.argv.includes('--standalone');
const T=THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera();
const world=new CityWorld(scene,2077),dt=1/60;
const p={x:8,y:0,z:42,hp:100,maxHp:100,heat:0,stamina:100,credits:120};
const ride=new CityRide(scene,camera,world,p);
let dialog,lastNotice,lastWrite,time=0,draws=0,frames=0;
const clone=o=>JSON.parse(JSON.stringify(o));
const api={
  player:p,look:()=>new T.Vector3(0,0,-1),
  motion:()=>({vehicle:ride.active,moving:ride.speed>.01,speed:ride.speed,clock:'22:00',hours:22}),
  dialog(d){assert(d.choices.length>0&&d.choices.length<=4);dialog=d;},
  notice(m){lastNotice=m;},sound(){},save(){lastWrite=dump();}
};
const game=new CityGameplay(scene,world,api);
const station=(type,name,x,z,id)=>({type,name,x,z,id});
let t;
function reset(data={}) {
  ride.leave(true);
  Object.assign(p,{x:8,z:42,y:0,hp:100,heat:0,stamina:100});
  world.update(p.x,p.z,0,time);
  dialog=null;lastWrite=null;lastNotice='';
  game.restore(data);
  if (isolated) game.trials=new CityTrials(game,{station},data.trials);
  t=game.trials;
  assert(t instanceof CityTrials,'Integration hook missing');
  assert(!t.active,'Live trial persisted across restore');
  assert(!world.isBlocked(t.post.x,t.post.z,.94));
  if (!isolated) {
    const paint=t.draw.bind(t);
    t.draw=r=>{draws++;paint(r);};
  }
}
function pick(index) {
  assert(dialog,'Expected choice '+index);
  const item=dialog.choices[index];dialog=null;item.action();
}
function dump() {return clone(isolated?{trials:t.save()}:game.serialize());}
function begin(route,practice) {
  if (isolated) assert(t.interact(t.post));
  else {
    assert.equal(game.focus(),t.post,'Ticket stand unreachable');
    assert(game.interact());
  }
  pick(route);pick(practice?0:1);
  assert(t.active && !dialog && !t.run.mounted);
  assert.equal(t.state().elapsedMs,practice?null:0);
}
function tick() {
  frames++;time+=dt;
  if (isolated) t.update(dt);
  else {
    const draw=frames%30===0;
    if (draw) world.update(p.x,p.z,.5,time);
    game.update(dt,time,draw);
    if (draw) for(const m of game.art.all) assert(m.count<=m.instanceMatrix.count);
  }
}
// Position samples for invalid-crossing tests only, never for the driven laps.
function approach(x,z) {
  const x0=p.x,z0=p.z;
  const frames=Math.ceil(Math.hypot(x-x0,z-z0)/.21);
  for (let i=1;i<=frames;i++) {
    p.x=x0+(x-x0)*i/frames;p.z=z0+(z-z0)*i/frames;t.update(dt);
  }
}
reset();
assert.equal(t.goal(),null);
if (!isolated) {
  assert(game.track('trials'));
  assert.equal(game.goal(),t.post);
  assert(game.getHUD().journal.entries.find(e=>e.id==='trials')?.tracked);
  reset(dump());assert.equal(game.goal(),t.post);
  game.track('');assert(!t.goal());
}
if (!isolated) {
  // Arming a trial does not lock the old city: walk up to a story NPC or a
  // working relay without ever mounting and use their normal interaction.
  begin(0,false);
  approach(-1,4);tick();
  assert.equal(game.focus(),game.fixer);
  assert.match(game.getHUD().prompt,/织雾/);
  assert(game.interact());pick(0);tick();
  assert.equal(game.story.stage,1,'original story was interrupted');
  approach(-1,0);tick();
  assert(!t.active && game.goal()===game.rival,'leaving on foot should restore story target');
  reset({stage:4,ending:1});
  api.travelTo=()=>false;
  Object.assign(game.districts.d,{night:4,policy:1});
  assert(game.canTravel());
  begin(0,true);
  assert(!game.canTravel(),'armed trial must exclude tram travel');
  assert.match(game.getHUD().prompt,/改选/);
  assert(game.interact());pick(0);pick(2);pick(1);
  assert(t.active && t.run.i===2 && !t.run.practice);
  assert(game.interact());pick(1);
  assert(!t.active && game.canTravel(),'station cancellation should restore travel');
  delete api.travelTo;
  begin(1,true);
  approach(-6,6);tick();
  assert(t.active && game.focus()?.type==='relay');
  assert.match(game.getHUD().prompt,/中继站/);
  assert(game.interact());pick(0);tick();
  assert(!t.active && game.goal()===game.job && game.job.timer>26);
  assert(!ride.toggle(game),'a delivery cannot be raced');
  reset(dump());
  assert(!t.active && game.job.timer>26);
  console.log('PASS switch/cancel before mounting, legacy story, relay, delivery and tram interlock');
  reset();
}
for (const field of ['duel','job']) {
  game[field]={};assert(!t.interact(t.post));game[field]=null;
}
game.districts.d.valve=1;assert(!t.interact(t.post));game.districts.d.valve=0;
p.heat=3;assert(!t.interact(t.post));p.heat=0;
begin(0,false);
assert(ride.toggle(game));
approach(10,42);approach(10,32);
assert.equal(t.run.next,0);assert(t.state().missed,'off-lane crossing was credited');
assert.equal(t.goal().name,'纠偏点');
approach(0,32);approach(0,44);
assert.equal(t.run.next,0,'reverse pass counted');
approach(0,30);
assert.equal(t.run.next,1);
assert(t.run.elapsed>0);
const paused=t.run.elapsed;
t.update(0);t.update(0);assert.equal(t.run.elapsed,paused);
approach(0,42);approach(0,30);
assert.equal(t.run.next,1,'finish line was accepted out of order');
assert(!t.best.some(Boolean));
const oldRun=t.run;
p.x=14;p.z=-100;t.update(0);
assert(!t.active,'rail warp must invalidate the run');
t.finish(oldRun);assert(!t.best.some(Boolean),'stale callback recorded a finish');
reset();
begin(0,false);assert(ride.toggle(game));tick();ride.leave();tick();
assert(!t.active,'stowing must cancel the attempt');
reset();begin(1,true);assert(ride.toggle(game));tick();
if (isolated) t.clear();else game.respawn();
assert(!t.active,'respawn must clear the attempt');
reset();begin(2,false);assert(ride.toggle(game));approach(0,32);
const partial=dump();
assert.deepEqual(Object.keys(partial.trials).sort(),['best','pin','practice','v']);
reset(partial);assert(!t.best.some(Boolean));
reset({trials:{v:1,practice:99,best:[[1,2,3,4,5,6],[1000],-2]}});
assert(!t.best.some(Boolean));assert.equal(t.practice,0);

function lap(index,{practice=false,boost=false}={}) {
  reset(dump());
  const before=clone(t.best);
  begin(index,practice);
  const r=t.run,c=r.route;
  assert.equal(c.length,[576,768,1536][index]);
  assert.equal(c.gates.length-1,[6,9,17][index]);
  // Move from the sidewalk to the middle of the street at walking speed.
  for (let j=0;j<120;j++){p.x-=8/120;tick();}
  assert(ride.toggle(game));
  let corner=1,yaw=0,max=0,deltas=0,elapsed=0;
  const keys=new Set(['KeyW']);
  if(boost)keys.add('ShiftLeft');
  const current=()=>c.path[corner];
  const remaining=()=>Math.hypot(current()[0]-p.x,current()[1]-p.z);
  for(let frame=0;frame<60*180 && t.active;frame++) {
    // Bounded steering only: same maximum rate as holding a look arrow.
    if (corner<c.path.length-1 && remaining()<Math.min(9.1,ride.speed/2.05)) corner++;
    const [x,z]=current(),goal=Math.atan2(p.x-x,p.z-z);
    const error=Math.atan2(Math.sin(goal-yaw),Math.cos(goal-yaw));
    yaw+=Math.max(-2.05*dt,Math.min(2.05*dt,error));
    yaw=ride.step(dt,yaw,keys);
    tick();
    assert(!ride.state().blocked,'blocked at '+p.x+', '+p.z);
    assert(!r.missed,'missed a gate on '+c.name);
    if (practice) assert.equal(r.elapsed,0,'practice clock is running');
    if (!isolated && t.active && frame%61===0) {
      const hud=game.getHUD(),target=t.goal();
      assert.deepEqual([hud.target.x,hud.target.z],[target.x,target.z]);
      assert.equal(hud.trials.practice,practice);
    }
    if (r.delta!==null) deltas++;
    max=Math.max(max,ride.speed);elapsed+=dt;
  }
  assert.equal(r.next,c.gates.length,'unfinished '+c.name+' / '+lastNotice);
  assert(!t.active && ride.active);
  assert.equal(p.credits,120,'race must not mint currency');
  assert(lastWrite && !lastWrite.trials.run);
  assert(Math.abs(max-(boost?21.2:14.4))<.001);
  if(practice) {
    assert(t.practice&(1<<index));assert.deepEqual(t.best,before);
    assert.equal(r.splits.length,0);
  } else {
    assert.equal(r.splits.length,c.gates.length-1);
    assert(r.splits.at(-1)<=c.gold,'goal not feasible at normal pace');
    for(let j=1;j<r.splits.length;j++)assert(r.splits[j]>r.splits[j-1]);
    if(before[index])assert(deltas>0,'missing split comparison');
    assert.equal(t.best[index].at(-1),Math.min(before[index]?.at(-1)??Infinity,r.splits.at(-1)));
  }
  return (r.splits.at(-1)/1000).toFixed(2);
}
for (let i=0;i<3;i++) {
  lap(i,{practice:true});
  const cruise=lap(i),boost=lap(i,{boost:true});
  assert(+boost<+cruise);
  assert.equal(+lap(i),+cruise);
  console.log('PASS',i+1,'cruise',cruise,'s / boost',boost,'s · practice and slower replay preserve best');
}
const saved=dump();
reset(saved);
assert.deepEqual(t.save(),saved.trials);
assert(t.state().records.every(v=>v.medal===3 && v.practiced));
assert(JSON.stringify(saved.trials).length<384,'history not bounded');
if(!isolated) {
  assert(draws>500);
  assert.equal(world.chunks.size,25);
  assert.equal(game.getHUD().journal.discoveries.filter(o=>o.name.includes('金牌')).length,3);
}
console.log('PASS missed direction, skipped gates, warp, pause, stow, respawn, bounded reload, '+draws+' render updates.');
ride.dispose();world.dispose();
