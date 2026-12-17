// Offline: node city-street-life_test.cjs. No browser, files, storage or network writes.
'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
require('./world.js');require('./signals.js');require('./districts.js');
require('./city-contracts.js');require('./city-exhibits.js');require('./city-street-life.js');require('./gameplay.js');

function city() {
  const scene=new THREE.Group(),world=new CityWorld(scene);
  const player={x:0,z:5,y:0,heat:0,hp:100,maxHp:100,credits:120,stamina:100};
  let dialog=null;
  const game=new CityGameplay(scene,world,{
    player,notice(){},sound(){},save(){},dialog(d){dialog=d;},look:()=>new THREE.Vector3(0,0,-1),
    motion:()=>({hours:19.75,vehicle:false,speed:0})
  });
  const life=game.streetLife||new CityStreetLife(game);
  function run(t,dt=0,draw=false) {
    game.time=t;game.stream();life.begin();
    for(const a of game.actors) {
      a.lastD=Math.hypot(a.x-player.x,a.z-player.z);
      if(dt>0&&a.lastD<=105&&a.lastD>=2.95)life.step(a,dt);
    }
    if(draw) {
      game.art.draw(game);
      if(!game.streetLife)life.draw(game.art);
      for(const mesh of game.art.all){
        assert(mesh.count<=mesh.instanceMatrix.count);
        for(let j=0;j<mesh.count*16;j++)assert(Number.isFinite(mesh.instanceMatrix.array[j]));
      }
    }
  }
  function place(x,z,t=0) {
    player.x=x;player.z=z;world.update(x,z,0,t);run(t,0,true);
  }
  return {game,life,player,world,run,place,get dialog(){return dialog;}};
}

const a=city(), {life,game:g,player:p,world:w,run,place}=a;
run(0);
const cold=JSON.stringify(g.serialize());
const local=g.cells.get('0:0').people[0];
const guard=g.cells.get('0:0').people[5];
const startFocus=g.focus(),startGoal=g.goal();
assert.equal(life.walkers.length,45);assert.equal(life.pairs.length,9);
assert.equal(life.gates.length,2);
assert.equal(g.goal(),g.fixer);assert.equal(startFocus,g.fixer);
for(const actor of [g.fixer,g.rival,g.shop,guard,...g.districts.people,g.signals.artist]){
  const copy=JSON.stringify(actor);
  assert.equal(life.step(actor,.1),false);assert.equal(life.line(actor),'');
  assert.equal(copy,JSON.stringify(actor));
}
for(const field of ['chase','stagger','down','panic','swing','wind','hold','site','signal','contract','exhibit']){
  const before=local[field];
  local[field]=1;
  const frozen=JSON.stringify(local);
  assert.equal(life.step(local,.1),false,field);
  if(field!=='hold')assert.equal(life.line(local),'',field);
  assert.equal(JSON.stringify(local),frozen);
  if(before===undefined)delete local[field];else local[field]=before;
}
g.duel=local;assert.equal(life.step(local,.1),false);assert.equal(life.line(local),'');g.duel=null;
assert.equal(g.focus(),startFocus);assert.equal(g.goal(),startGoal);assert.equal(JSON.stringify(g.serialize()),cold);
console.log('PASS no takeover of fixed actors, guards, dialogue holds, duel, panic, chase or initial mission');

w.weather={rain:0};
run(0);const night=life.line(local);assert(life.night);
run(400);const morning=life.line(local);assert(life.shift);
run(580);const day=life.line(local);assert(!life.night&&!life.shift);
w.weather={rain:1};run(580);const rain=life.line(local);
assert.equal(new Set([night,morning,day,rain]).size,4);
const stacks=life.walkers,pairs=life.pairs,reference=life.profile.get(local);
const twin=city();twin.world.weather={rain:1};
const pair=life.profile.get(g.cells.get('0:0').people[2]).pair;
let met=false,walked=false,rests=0,moves=0;
const guardState=JSON.stringify([guard.x,guard.z,guard.dir,guard.hp]);
for(let tick=1;tick<=3600;tick++){
  run(tick/30,1/30,tick%300===0);
  twin.run(tick/30,1/30);
  assert.equal(life.walkers,stacks);assert.equal(life.pairs,pairs);assert.equal(life.profile.get(local),reference);
  if(pair.wait) {
    met=true;
    assert.match(life.line(pair.first.a),/等|数|车/);
  }
  if(met&&pair.outward&&Math.abs(pair.first.a.x-pair.second.a.x)<.25&&pair.first.a.x<-24)walked=true;
  if(reference.stopped)rests++;else moves++;
  for(let i=0;i<life.walkers.length;i++) {
    const m=life.walkers[i],actor=m.a,second=twin.life.walkers[i].a;
    assert.equal(actor.x,second.x);assert.equal(actor.z,second.z);
    assert(!w.isBlocked(actor.x,actor.z,.31));
    assert(Math.abs(actor[m.axis]-actor.center)<=44);
  }
}
assert(met&&walked&&rests&&moves);assert.equal(guardState,JSON.stringify([guard.x,guard.z,guard.dir,guard.hp]));
assert.equal(JSON.stringify(g.serialize()),cold);
twin.world.dispose();
console.log('PASS deterministic 120s / 162,000 actor samples, daytime and weather chatter, paired walks and stops');

const all=life.walkers.length,peaks=[0,0,0,0],wards=new Set();
for(let k=0;k<=44;k++){
  const x=k*96,z=(k%5-2)*96;
  const time=k*19;
  place(x,z,time);
  w.weather={rain:k%2};w.effects.reducedEffects=!!(k%3);
  run(time,.016,true);
  assert.equal(life.walkers.length,all);assert.equal(life.pairs.length,9);
  assert.equal(w.chunks.size,25);
  for(const m of life.walkers){wards.add(m.district.name);assert(life.line(m.a));}
  for(let j=0;j<g.art.all.length;j++){
    const mesh=g.art.all[j];peaks[j]=Math.max(peaks[j],mesh.count);
    assert(mesh.count<=mesh.instanceMatrix.count);
  }
}
assert.equal(wards.size,5);
console.log('PASS 4.2km rolling cells, 5 wards, 45 locals, 25 world chunks, peak batches',peaks);
for(const o of [g.fixer,g.shop,g.archive,g.tower,...g.exhibits.objects,...g.contracts.objects]){
  place(o.x,o.z);
  const goal=g.goal(),focus=g.focus();
  life.begin();life.draw(g.art);
  assert.equal(g.goal(),goal);assert.equal(g.focus(),focus);
  assert.equal(focus,o,'lost authored interaction: '+o.name);
}
for(const [x,z,word] of [[96,-219,'圆环'],[-192,27,'纸船']]){
  place(x,z);
  const guide=life.walkers.find(m=>m.hint.includes(word));
  assert(guide);assert(life.line(guide.a).includes(word));
  const fragments=[];
  const r={body:{},neon:{},pose(x,y,z){this.x=x;this.y=y;this.z=z;},
    piece(batch,c,x,y,z,w,h,d){fragments.push([this.x+x,this.y+y-h/2,this.z+z]);}};
  life.sign(r,life.gates.find(m=>Math.abs(m.z-z)<6));
  for(const [xx,yy,zz] of fragments) {
    assert(yy>3);assert(Math.abs(zz-z)<=4.42);assert(xx>x&&xx<x+12);
  }
  for(const h of [540,720]){
    const focal=h/(2*Math.tan(33*Math.PI/180));
    const width=h*16/9,d=5+4.41;
    const right=(7.95+1.44)*focal/(d*Math.cos(.09)-2.29*Math.sin(.09));
    assert(right<width/2);assert(2.88*focal/d>120);
  }
}
console.log('PASS authored focus and goals preserved, both gate directions, clearance, 540p and 720p approach projections');

if(g.streetLife) {
  place(0,5);g.update(1/60,45);
  const who=g.cells.get('0:0').people[1];
  const integrity=g.serialize();
  place(who.x,who.z,45);g.update(0,45);assert.equal(g.focus(),who);g.interact();
  const text=life.line(who);assert.equal(a.dialog.line,g.districts.citizen(who,text)||text);
  assert(a.dialog.choices.some(c=>c.label.includes('对练')));
  assert.deepEqual(g.serialize(),integrity);
  console.log('PASS wired CityGameplay fallback precedence, unchanged sparring options and save');
}
w.dispose();
// Real climate, real scene geometry and ordinary (not scripted) pedestrians.
{
  const c=city();
  c.place(-12.25,-3.45,107);
  for(let k=1;k<=660;k++)c.run(85+k/30,1/30);
  assert(c.world.weather.rain>.9);
  function count(canopy) {
    const faces=[];
    const batch={count:0,instanceMatrix:{count:1800}};
    const r={body:batch,round:{...batch},neon:{...batch},
      pose(x,y,z){this.x=x;this.z=z;},
      piece(b,tint,x,y,z,w,h,d){
        b.count++;
        if(b===this.round&&w===1.29)faces.push([this.x,this.z,y,tint]);
      }
    };
    c.life.draw(r);
    if(canopy){
      assert(faces.filter(([x,z,y])=>Math.abs(x+18)<.2&&z<-6&&z>-9&&y>2.3).length===2);
      assert(r.neon.count>=22);
    } else assert.equal(faces.length,0);
  }
  count(true);c.world.setEffects({reducedEffects:true});count(true);
  c.world.update(-12.25,-3.45,0,0);c.run(0);count(false);
  c.world.dispose();
  console.log('PASS rain > .90: paired umbrella canopies and bright rims visible, dry weather removes them');
}
// Pass --expose-gc to additionally check unloading, not just visible counts.
async function releaseWindow(){
  const c=city();c.run(0);
  const old=c.life.walkers.map(m=>new WeakRef(m.a));
  const departed=c.life.pairs.map(p=>new WeakRef(p));
  const streams=new WeakRef(c.game.cells);
  c.place(4608,-9024);
  assert.equal(c.life.population,c.game.cells);
  assert.equal(c.life.walkers.length,45);assert.equal(c.life.pairs.length,9);
  assert(c.life.walkers.every(m=>Math.abs(m.a.homeX-4608)<145));
  assert(c.life.walkers.every(m=>Math.abs(m.a.homeZ+9024)<145));
  if(global.gc) {
    for(let i=0;i<4;i++){
      await new Promise(ok=>setImmediate(ok));
      global.gc();
    }
    assert.equal(streams.deref(),undefined);
    assert.equal(old.filter(r=>r.deref()).length,0);
    assert.equal(departed.filter(r=>r.deref()).length,0);
    console.log('PASS GC retired previous cell map, 45 pedestrians and all 9 paired routines');
  } else console.log('PASS only new window live; use node --expose-gc city-street-life_test.cjs to verify GC');
  c.world.dispose();
}
releaseWindow().catch(error=>{console.error(error);process.exitCode=1;});
