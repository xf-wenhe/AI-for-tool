// node city-exhibits_test.cjs : no browser profile, network, credentials or disk saves.
'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
require('./world.js');require('./city-exhibits.js');

const station=(type,name,x,z,id)=>({type,name,x,z,id});
const world=Object.assign(Object.create(CityWorld.prototype),{
  seed:2077,chunks:new Map(),effects:{reducedEffects:false}
});
function rig(hours=20,raw,credits=120,rep=0) {
  let dialog=null,saves=0,last;
  const game={world,p:{x:128,z:-219,credits},story:{rep,stage:0}};
  game.api={motion:()=>({hours}),sound(){},save(){saves++;last=game.exhibits.save();},
    dialog(d){
      assert(d.name&&d.line&&d.choices.length>0&&d.choices.length<=4);
      assert(d.choices.every(c=>c.label&&typeof c.action==='function'));
      assert.equal(typeof d.exhibitArt,'function');
      dialog=d;
    }};
  game.exhibits=new CityExhibits(game,{station},raw);
  const e=game.exhibits;
  const open=i=>{assert(e.interact(e.objects[i]));return dialog;};
  const pick=n=>{assert(dialog.choices[n-1],'choice '+n+': '+dialog.name);dialog.choices[n-1].action();return dialog;};
  const hud=()=>e.appendHUD({sites:[],mapPoints:[],activities:3,
    journal:{discoveries:[],stats:[{label:'发现',value:0}]}});
  return {game,e,open,pick,hud,get d(){return dialog;},get saved(){return last;},get writes(){return saves;}};
}
function repack(t,hour=10){
  const data=t.e.save();
  return rig(hour,data&&JSON.parse(JSON.stringify(data)),t.game.p.credits,t.game.story.rep);
}
function assisted(t,i) {
  t.open(0);t.pick(i+1);t.pick(4);t.pick(3);t.pick(4);
  const stale=t.d.choices[2].action;t.pick(3);
  const credits=t.game.p.credits;stale();assert.equal(t.game.p.credits,credits);
  assert.match(t.d.name,/底片/);
}
function seal(t,i,to,path) {
  t.open(1);t.pick(i+1);t.pick(1);t.pick(to+1);t.pick(path+1);
  assert.equal(t.e.note,null,'preview did not commit');
  const stale=t.d.choices[0].action;t.pick(1);stale();
  assert.deepEqual(t.e.note,{i,to,path});
}
{
  const t=rig();
  assert.equal(t.e.save(),undefined);
  assert.equal(JSON.stringify({exhibits:t.e.save()}),'{}');
  t.open(0);t.open(1);t.hud();
  assert.equal(t.writes,0);assert.equal(t.e.save(),undefined);
  assert.deepEqual(t.game.story,{rep:0,stage:0});
  for(const s of t.e.objects){
    assert(!world.isBlocked(s.x,s.z,.42),s.name+' must be physically reachable');
    const place=CityWorld.places.find(p=>p.id===s.exhibit);
    assert(place);
    assert(Math.hypot(s.x-place.viewX,s.z-place.viewZ)<3.6);
  }
  for(const raw of [null,{},true,[],{v:2,heard:7},{v:1,heard:9,plates:[{},null,'f'],note:{i:7,to:1,path:0}}]){
    const b=rig(20,raw);
    assert.equal(b.e.save(),undefined);assert.equal(b.game.p.credits,120);
  }
  console.log('PASS cold state, invalid data, reachability and no surprise save');
}
{
  const t=rig(21);
  t.open(0);t.pick(1);
  assert.match(t.d.name,/实景/);
  const retry=t.d.choices[2].action;
  t.pick(3);assert.match(t.d.line,/还差一点/);retry();assert.equal(t.e.plates[0].stage,0);
  t.pick(2);
  const old=t.e.plates[0].az,copy=t.e.save();copy.plates[0].az=100;
  assert.equal(t.e.plates[0].az,old);
  const u=repack(t,12);u.open(0);u.pick(1);assert.match(u.d.name,/实景/);
  u.pick(2);u.pick(3);assert.equal(u.e.plates[0].stage,1);
  const v=repack(u,8);v.open(0);v.pick(1);
  const up=v.d.line.includes('抬高');
  v.pick(up?2:1);v.pick(up?2:1);v.pick(3);
  assert.equal(v.e.count,1);assert.equal(v.game.p.credits,138);
  const r=repack(v);r.open(0);r.pick(1);
  assert.match(r.d.name,/底片/);assert.equal(r.game.p.credits,138);
  console.log('PASS manual two-axis exposure, retry, frozen night across daytime reload and replay');
}
for(const hour of [0,2.5,5.99,6,9,12,17.99,18,20.25,23.99]) {
  const t=rig(hour);
  for(let i=0;i<3;i++) {
    assisted(t,i);
    assert.equal(t.e.plates[i].replay,hour>=6&&hour<18);
  }
  assert.equal(t.e.count,3);assert.equal(t.game.p.credits,174);assert.equal(t.game.story.rep,15);
  assert.equal(t.hud().journal.discoveries.length,3);
}
console.log('PASS 30 assisted exposures at dawn, day, dusk, night; no waiting or timed input');
{
  const t=rig();t.open(1);t.pick(1);t.pick(1);t.pick(1);t.pick(1);
  assert.equal(t.e.note,null);assert.equal(t.game.p.credits,120);
  t.pick(2);t.pick(3);t.pick(2);t.pick(2);t.pick(4);
  assert.equal(t.e.note,null);assert.equal(t.e.heard,1);
  assert.equal(repack(t).e.heard,1);
}
for(let i=0;i<3;i++)for(let j=0;j<3;j++)for(let path=0;path<2;path++) {
  let t=rig(12);
  if(path)for(let n=0;n<3;n++)assisted(t,n);
  seal(t,i,j,path);
  if(!path)for(let n=0;n<3;n++)assisted(t,n);
  assert(t.e.seal);
  t=repack(t);t.open(1);t.pick(4);
  assert.match(t.d.line,/归航印/);assert.equal(t.game.p.credits,206);assert.equal(t.game.story.rep,23);
  t.open(1);t.pick((i+1)%3+1);t.pick(1);
  assert.deepEqual(t.e.note,{i,to:j,path});
  const h=t.hud();assert.equal(h.exhibits.seal,true);assert.equal(h.journal.discoveries.length,5);
  assert.equal(h.journal.stats[0].value,5);assert.equal(h.activities,7);
  assert.equal(t.game.p.credits,206);assert.equal(t.game.story.rep,23);
  const r={t:5,body:{},round:{},shadow:{},neon:{},pose(...args){assert(args.every(Number.isFinite));},
    piece(batch,...args){assert(batch);assert(args.every(Number.isFinite));}};
  for(const o of t.e.objects){t.game.p.x=o.x;t.game.p.z=o.z;t.e.renderObject(r,o);}
}
console.log('PASS all 18 memory/reader/destination outcomes, cancellation, combined seal and no repeat reward');

// The optional integrated check is enabled only when the game host has wired
// the module; unit tests above also work on a development branch before wiring.
require('./signals.js');require('./districts.js');require('./city-contracts.js');require('./gameplay.js');
const person={x:128,y:0,z:-219,hp:100,stamina:100,heat:0,credits:120,maxHp:100};
let modal;
const live=new CityGameplay(new THREE.Group(),world,{
  player:person,dialog(d){modal=d;},motion:()=>({hours:21}),sound(){},notice(){},save(){}
});
if(live.exhibits) {
  const pick=i=>modal.choices[i-1].action();
  live.update(0,0);assert.equal(live.focus().exhibit,'observatory');live.interact();
  for(const i of [1,4,3,4,3])pick(i);
  assert.equal(live.getHUD().exhibits.plates,1);
  const snapshot=JSON.parse(JSON.stringify(live.serialize()));
  live.restore(snapshot);person.x=-165;person.z=20;live.update(0,1);
  assert.equal(live.focus().exhibit,'canal');live.interact();
  for(const i of [2,1,1,1,1])pick(i);
  assert.equal(live.serialize().exhibits.note.i,1);
  assert.equal(live.serialize().exhibits.plates[0].stage,2);
  assert.equal(live.getHUD().mission,'回声协议');
  assert.equal(person.credits,170);
  assert.equal(live.story.stage,0);
  console.log('PASS integrated focus, renderer, HUD, save/restore and unchanged main story');
} else console.log('SKIP integrated check: CityGameplay bridge not present yet');
