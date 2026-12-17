// node city-ride_test.cjs — no GPU, browser, network or disk saves.
'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
require('./world.js');
require('./signals.js');
require('./districts.js');
require('./city-contracts.js');
require('./gameplay.js');
require('./city-ride.js');
const T=THREE;
const origin=()=>({x:0,y:0,z:5,hp:100,maxHp:100,heat:0,stamina:100,credits:120});
function make(world) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(73,16/9,.045,375);
  scene.add(camera);
  const p=origin(),notices=[],sounds=[];
  const ride=new CityRide(scene,camera,world,p,{
    notice:text=>notices.push(text), sound:name=>sounds.push(name)
  });
  return {ride,scene,camera,p,notices,sounds};
}
const world=new CityWorld(new T.Scene(),2077);
const {ride,scene,camera,p,notices}=make(world);
const game=new CityGameplay(scene,world,{
  player:p,save(){throw Error('Unexpected persistent write');},sound(){},notice(){},dialog(){},
  motion:()=>({vehicle:ride.active,moving:!!ride.speed,speed:ride.speed}),
  look:()=>new T.Vector3(0,0,-1)
});
const before=JSON.stringify(game.serialize());
const originalFields=Object.keys(p);
const free={isBlocked:()=>false};
const go=new Set(['KeyW']),fast=new Set(['KeyW','ShiftLeft']),brake=new Set(['Space']);
const back=new Set(['KeyS']),left=new Set(['KeyW','KeyA']),right=new Set(['KeyD']);
function drive(b,n,keys,yaw=0,dt=1/60) {
  for (let i=0;i<n;i++) yaw=b.step(dt,yaw,keys);
  return yaw;
}
function near(a,b,eps=.001) {assert(Math.abs(a-b)<eps,a+' != '+b);}
function tint(mesh,i) {
  const c=new T.Color();mesh.getColorAt(i,c);return c.getHex();
}
assert.equal(ride.state(),null);
assert.equal(ride.model,null);
assert.equal(ride.step(1/60,1.6,go),1.6);
for (const [actor,flags] of [
  [{y:.01},{}],[{hp:0},{}],[{heat:2},{}],[{},{duel:{}}],[{},{job:{timer:27}}],
  [{},{districts:{d:{valve:1}}}],[{},{districts:{d:{recording:2}}}],
  [{},{signals:{active:true}}]
]) {
  Object.assign(p,origin(),actor);
  assert.equal(ride.toggle(flags),false,'allowed mount during restricted activity');
  assert(!ride.active && !ride.model && notices.at(-1));
}
Object.assign(p,origin());
const narrow={isBlocked:(x,z,r)=>Math.abs(x)+r>=.65};
const entrance=make(narrow);
assert(!entrance.ride.toggle(game));assert(!entrance.ride.active);
assert.deepEqual(entrance.p,origin());
assert(!narrow.isBlocked(0,5,.38),'walking fallback must fit');
assert(ride.toggle(game));
assert.equal(game.districts.canTravel(),false);
assert.equal(ride.speed,0);
ride.draw(0,true,0);
const model=ride.model;
assert(model.shell.visible&&!model.dash.visible);
assert.equal(model.dash.parent,camera);
assert.equal(model.shell.parent,scene);
assert.equal(model.shell.children.length,2);
const vertex=new T.Vector3(),mat=new T.Matrix4();
for(const mesh of [model.body,model.rims,model.dash]) {
  assert(mesh.isInstancedMesh && mesh.count>0 && mesh.count<=mesh.instanceMatrix.count);
  const pos=mesh.geometry.getAttribute('position');
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,mat);assert(mat.elements.every(Number.isFinite));
    if (mesh===model.dash) continue;
    for(let j=0;j<pos.count;j++) {
      vertex.fromBufferAttribute(pos,j).applyMatrix4(mat);
      assert(Math.hypot(vertex.x,vertex.z)<.94,'vehicle exceeds its collision envelope');
    }
  }
}
const tail=tint(model.body,model.tail);
drive(ride,90,go);
near(ride.speed,14.4);assert.equal(ride.state().kmh,52);
ride.draw(0,false,1.5);
assert(!model.shell.visible&&model.dash.visible);
assert.notEqual(tint(model.dash,model.speedBars[1]),tint(model.dash,model.speedBars[8]));
camera.position.set(0,0,0);camera.updateMatrixWorld(true);
for(const i of [...model.speedBars,...model.chargeBars]) {
  model.dash.getMatrixAt(i,mat);
  vertex.setFromMatrixPosition(mat).applyMatrix4(model.dash.matrixWorld).project(camera);
  assert(Math.abs(vertex.x)<1&&Math.abs(vertex.y)<1,'instruments clipped');
}
drive(ride,90,fast);
assert(ride.state().boosting&&ride.state().boost<100);
assert.equal(ride.state().kmh,76);
const atSpeed=p.z;
drive(ride,60,brake);
ride.draw(0,true,4);
const stopDistance=atSpeed-p.z;
assert(stopDistance>6 && stopDistance<6.5,'brake travel');
assert(ride.state().braking&&!ride.speed);
assert.notEqual(tint(model.body,model.tail),tail);
drive(ride,80,back);
assert(ride.state().reverse&&p.z>atSpeed-stopDistance);
const parked=ride.distance;
ride.stop();
assert(ride.active&&!ride.speed&&!ride.state().reverse);
near(ride.distance,parked);
const yaw=drive(ride,60,left);
assert(yaw>1.4&&yaw<2.2);
ride.draw(yaw,true,5);
assert(Math.abs(model.shell.rotation.z)>.03);
ride.draw(yaw,true,5,true);assert.equal(model.shell.rotation.z,0);
ride.draw(yaw,false,5,true);assert.equal(model.dash.rotation.z,0);
assert(drive(ride,15,right,yaw)<yaw);
const exit={x:p.x,z:p.z};
assert(ride.toggle({job:{}}),'B must always stow, even during a newly changed state');
assert(!ride.active&&!model.shell.visible&&!model.dash.visible);
assert(!world.isBlocked(p.x,p.z,.38));
assert.deepEqual({x:p.x,z:p.z},exit);
for(let i=0;i<12;i++) {
  assert(ride.toggle(game));assert(ride.toggle(game));
}
assert.equal(ride.model,model,'geometry should be reused');
assert.deepEqual(Object.keys(p),originalFields);
assert.equal(p.credits,120);
assert.equal(JSON.stringify(game.serialize()),before,'ride must not change saves');
assert(ride.toggle(game));p.hp=0;
ride.step(.016,yaw,go);assert(!ride.active&&ride.state()===null);
Object.assign(p,origin());
ride.leave(true);assert.equal(ride.charge,100);

// At boost a single 200ms frame would overshoot the complete wall. Sweep
// substeps must keep the wheel envelope on the same side and allow sliding.
const wall={isBlocked:(x,z,r)=>Math.abs(z+32)<r+.001};
const obs=make(wall);
assert(obs.ride.toggle());
drive(obs.ride,17,fast,0,.2);
assert(obs.p.z>=-31.06 && obs.p.z< -30.8 && obs.ride.state().blocked);
assert(obs.ride.speed===0);
drive(obs.ride,60,go,-Math.PI/4);
assert(obs.p.x>1 && obs.p.z>=-31.06,'could not slide along obstacle');
obs.ride.leave();
assert(!wall.isBlocked(obs.p.x,obs.p.z,.38));
obs.ride.dispose();
const a=make(free),b=make(free);
a.ride.toggle();b.ride.toggle();
drive(a.ride,120,fast);drive(b.ride,10,fast,0,.2);
near(a.p.z,b.p.z);near(a.ride.charge,b.ride.charge);
drive(a.ride,130,fast);
assert(!a.ride.state().boostReady && !a.ride.state().boosting);
drive(a.ride,480,brake);
assert(a.ride.state().boostReady && a.ride.state().boost===100);
a.ride.dispose();b.ride.dispose();

// Exercise the actual infinite city stream and finish at a safe, walkable tile.
assert(ride.toggle(game));
for(let i=0;i<1500;i++) {
  ride.step(1/60,0,go);
  if(!(i%12)) world.update(p.x,p.z,1/5,i/60);
}
assert(p.z< -340&&world.chunks.size===25);
ride.leave();assert(!world.isBlocked(p.x,p.z,.38));
ride.dispose();
assert.equal(model.dash.parent,null);assert.equal(model.shell.parent,null);
world.dispose();
console.log('PASS ride: 52/76 km/h, '+stopDistance.toFixed(2)+' m braking, both views & LEDs, no-save mount constraints, 200 ms thin-wall collision, safe exits, '+Math.round(ride.distance)+' m streamed road.');
