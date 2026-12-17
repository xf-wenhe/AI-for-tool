// Offline: node city-contracts_test.cjs
// Unit mode: node city-contracts_test.cjs --standalone
// Uses real collision geometry and instancing, not WebGL or a browser profile.
'use strict';
const assert = require('node:assert/strict');
global.window = global;
global.THREE = require('./vendor/three.min.js');
require('./world.js');
require('./signals.js');
require('./districts.js');
require('./city-contracts.js');
require('./gameplay.js');

const isolated = process.argv.includes('--standalone');
const world = new CityWorld(new THREE.Scene(),2077);
const initial = {x:0,y:0,z:5,hp:100,maxHp:100,credits:120,heat:0,stamina:100};
const p = {...initial};
let game, board, dialog, lastNotice, lastWrite, saves=0, customDraws=0;
const copy = o=>JSON.parse(JSON.stringify(o));
const api = {
  player:p, sound(){}, notice(t){lastNotice=t;},
  save(){saves++;lastWrite=dump();},
  look(){return new THREE.Vector3(0,0,-1);},
  motion(){return {sprinting:false,moving:false,speed:0,vehicle:false};},
  dialog(d) {
    assert(d.name && d.line && d.choices.length>=1 && d.choices.length<=4,'Invalid dialogue');
    assert(d.choices.every(c=>c.label && typeof c.action==='function'));
    dialog=d;
  }
};
const station = (type,name,x,z,id)=>({type,name,x,z,id});
function reset(data=null) {
  dialog=null;lastNotice='';lastWrite=null;
  if (isolated) {
    game={
      api,world,p,job:null,duel:null,story:{rep:data?.rep||0},
      districts:{d:{track:''},aid(){}},
      say(a,line,choices){api.dialog({name:a.name,line,choices});return true;},
      finish(t){api.notice(t);api.save();},
      goal(){return this.job||this.contracts.goal();},
      track(id){if(id==='contracts')return board.track();this.districts.d.track=id;return true;}
    };
    game.contracts=new CityContracts(game,{station},data?.contracts);
  } else {
    if (!game) game=new CityGameplay(new THREE.Group(),world,api);
    game.restore(data);
    assert(game.contracts instanceof CityContracts,'CityGameplay must construct CityContracts');
  }
  board=game.contracts;
  if (!isolated) {
    const render=board.renderObject.bind(board);
    board.renderObject=(...args)=>{customDraws++;render(...args);};
  }
}
function dump() {
  const data=isolated?{contracts:board.save(),rep:game.story.rep}:game.serialize();
  return copy(data);
}
function reload() {
  const d=dump();
  reset(d);
  assert.deepEqual(board.save(),d.contracts,'Checkpoint not stable');
  assert(!dialog,'Restoring a job should never reopen a pending choice');
}
function hud() {
  return isolated ? board.appendHUD({journal:{entries:[],stats:[],discoveries:[]},sites:[],mapPoints:[],activities:0}) : game.getHUD();
}
function place(id) {
  const o=board.nodes[id];
  assert(!world.isBlocked(o.x,o.z,.85),id+' is blocked');
  Object.assign(p,{x:o.x,z:o.z});
  if (!isolated) {
    game.update(1/60,world.time+=1/60);
    assert.equal(game.focus()?.contract,id,'Cannot focus '+id);
    assert.equal(game.art.all.length,4);
    for(const mesh of game.art.all)assert(mesh.count<=mesh.instanceMatrix.count,'Buffer overflow');
  }
  return o;
}
function talk(id) {
  assert(!dialog,'Dismiss '+dialog?.name+' first');
  const node=place(id);
  const result=isolated?board.interact(node):game.interact();
  assert(result && dialog && dialog.name===node.name,'Could not talk at '+id+' / '+lastNotice);
}
function pick(label) {
  assert(dialog,'Missing dialog for '+label);
  const option=dialog.choices.find(c=>c.label.includes(label));
  assert(option,'Missing '+label+' in '+dialog.choices.map(c=>c.label));
  dialog=null;
  option.action();
  return option.action;
}
function choose(place,label) {talk(place);return pick(label);}
function take(kind) {
  const title=['倒着走','早班最后','谁偷走'][kind];
  talk('board');
  for(let i=0;i<3 && !dialog.choices.some(c=>c.label.includes(title));i++) pick('翻到下一页');
  pick(title);pick('接下');
  assert.equal(board.run.kind,kind);
  assert.equal(board.run.step,0);
  assert(board.pinned);
  assert.equal(game.goal(),board.next());
  assert(hud().journal.entries.some(e=>e.id==='contracts'&&e.state==='active'&&e.tracked));
  assert(!dialog);
}
function finish() {
  assert(!board.run);
  assert(lastWrite && !lastWrite.contracts.run,'Award was not saved atomically');
  assert(dialog?.line.includes('信用点'));
  pick('继续逛逛');
}

// Walk real side streets to each console; no teleport through collision.
function leg(x,z,a,b) {
  const n=Math.ceil(Math.hypot(a-x,b-z)*4);
  for(let i=0;i<=n;i++) {
    const u=x+(a-x)*i/(n||1),v=z+(b-z)*i/(n||1);
    assert(!world.isBlocked(u,v,.45),'Blocked walking approach '+u+','+v);
  }
}
reset();
assert.equal(board.objects.length,6);
for(const {x,z} of board.objects) {
  const axis=x>60?96:0;
  leg(0,5,axis,5);leg(axis,5,axis,z);leg(axis,z,x,z);
}
if (!isolated) assert.equal(game.goal(),game.fixer,'New saves must begin at the main quest');
assert.deepEqual(board.save().counts,[0,0,0]);
assert.equal(hud().contracts.completed,0);
assert.equal(board.goal(),null);
assert(game.track('contracts'));
assert.equal(game.goal(),board.nodes.board);
reload();
assert.equal(game.goal(),board.nodes.board);
if (!isolated) {
  game.track('shop');reload();assert.equal(game.goal(),game.shop);
  game.track('contracts');assert.equal(game.goal(),board.nodes.board);
}
game.job={x:0,z:95};assert.equal(board.goal(),null);game.job=null;
game.districts.d.recording=1;assert.equal(board.goal(),null);game.districts.d.recording=0;
p.heat=12;assert(!board.interact(place('board')));p.heat=0;
assert(!dialog);
take(0);reload();
assert(board.detail().includes('45–75 信用点'));
choose('dorm','先去夜市');
const pending=copy(board.run);
game.track('');assert(!board.goal());assert.deepEqual(board.run,pending);
assert(!hud().contracts.tracked);
reload();assert.deepEqual(board.run,pending);assert(!board.goal());
game.track('contracts');reload();
assert.equal(board.next().contract,'market');
assert(board.detail().includes('75 信用点'));
if (!isolated) {
  talk('market');
  const unconfirmed=dialog.choices.find(c=>c.label.includes(board.lamp.correct)).action;
  // Simulate closing a tab with a decision pending: the old callback may
  // never resolve an operation in the fresh run or pre-claim a reward.
  reload();
  unconfirmed();
  assert.equal(p.credits,120);
  assert.deepEqual(board.run,pending);
}
choose('market',board.lamp.first);pick('重新选色');
assert.equal(p.credits,120);
const stale=pick(board.lamp.correct);
assert.equal(p.credits,195);assert.equal(game.story.rep,9);
const paid=copy(lastWrite);
stale();assert.equal(p.credits,195,'Double payout');
finish();reload();
stale();assert.equal(p.credits,195,'Old callback after Continue');
assert.deepEqual(paid.contracts,board.save());
assert.deepEqual(hud().contracts.offers,['早班最后一锅汤','谁偷走了夜']);
take(1);assert(board.detail().includes('45–92 信用点'));
assert.equal(board.bids.market,92,'Lamp price modifier missing');
choose('garden','锁定夜市');reload();
choose('market','签收');finish();
assert.equal(p.credits,287);assert.equal(game.story.rep,23);
take(2);assert(board.detail().includes('三项首通另加 60'));
choose('dock','再听听');reload();
assert(board.detail().includes('60–90 信用点'));
assert.equal(board.next().contract,'archive');
choose('archive','带两份记录');
choose('dorm','换软轮');
assert(dialog.line.includes('三项首通奖'));
finish();
assert.equal(p.credits,437,'Missing one-off completion bonus');
assert.equal(game.story.rep,34);
assert.equal(board.total,3);
assert.equal(board.bids.dock,106);
assert.equal(hud().contracts.completed,3);

// Other outcomes, the reverse interview order, meal storage and withdrawal.
take(0);choose('dorm','绕路取');choose('archive','压出');reload();
choose('market','装上凸印');finish();
assert.equal(board.bids.marketBonus,12);
take(1);choose('garden','锁定船坞');choose('dock','签收');finish();
assert.equal(p.credits,437+45+106);
take(1);choose('garden','早班厨房');choose('dorm','分汤');finish();
assert.equal(board.meals,1);reload();
choose('dorm','使用餐券');
assert.equal(board.meals,1,'At full health the voucher must be preserved');
p.hp=49;const replay=choose('dorm','使用餐券');assert.equal(p.hp,84);
replay();assert.equal(p.hp,84);assert.equal(board.meals,0);
take(2);choose('archive','直接结案');finish();
take(2);choose('archive','再听听');choose('dock','带两份记录');choose('dorm','订轮值表');finish();
assert.equal(board.badges,255);
assert.equal(board.total,8);
assert(hud().journal.discoveries.length>=8);
const before=p.credits, rep=game.story.rep;
take(2);choose('dock','直接结案');finish();
assert.equal(p.credits,before+40);assert.equal(game.story.rep,rep+6);
take(0);choose('board','撤下');pick('保留');pick('改天');
assert(board.run);choose('board','撤下');pick('确认撤下');
assert(!board.run);assert.equal(p.credits,before+40);
assert.equal(board.total,9);
const stable=board.save();
const after=dump();
after.contracts.page=500;after.contracts.counts[0]=-100;
assert.deepEqual(board.save(),stable,'Save object leaked a mutable reference');
if (!isolated) assert(customDraws>0,'Custom kiosk render hook missing');

// Repeated sessions and adversarial malformed data must stay bounded.
const sizes=[];
for(let i=0;i<48;i++) {
  if(i%3===0) {
    take(0);choose('dorm','先去夜市');choose('market',board.lamp.correct);
  } else if(i%3===1) {
    take(1);choose('garden','早班厨房');choose('dorm','分汤');
  } else {
    take(2);choose('archive','直接结案');
  }
  finish();
  if (!(i%5)) reload();
  sizes.push(JSON.stringify(board.save()).length);
}
assert.equal(board.meals,3);assert.equal(board.total,57);
assert.equal(board.reward(1,3),'57 信用点');
assert(Math.max(...sizes)<200,'History grew without bound');
for(const bad of [null,false,{}, {v:2,run:{kind:2,step:3}},
    {v:1,counts:[-5,1e20,NaN],page:-3,meals:'5',badges:1000,run:{kind:0,step:8}},
    {v:1,run:{kind:'0',step:3}}, {v:1,run:{kind:5,step:3}}]) {
  reset({contracts:bad});
  assert(!board.run);assert.equal(board.meals,0);assert.equal(board.total,0);
  assert.equal(board.badges,0);assert.equal(board.next().contract,'board');
}
console.log('PASS '+(isolated?'standalone':'CityGameplay integration')+
  ': six reachable stops, 57 settlements, 8 outcomes, saved pin, stale callbacks, cancellation, bounded saves ('+
  Math.max(...sizes)+' B), '+saves+' persistence checks, '+customDraws+' kiosk draws.');
world.dispose();
