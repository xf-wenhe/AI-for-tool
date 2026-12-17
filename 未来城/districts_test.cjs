// Run offline: node districts_test.cjs
// Logic and collision tests, NOT an end-to-end browser run. No storage or network.
'use strict';
const assert = require('node:assert/strict');
global.window = global;
global.THREE = require('./vendor/three.min.js');
require('./world.js');
require('./signals.js');
require('./districts.js');
require('./gameplay.js');

// Exercise the real procedural collision/clock code without a browser renderer.
const world = Object.assign(Object.create(CityWorld.prototype), {
  seed: 2077, time: 0, chunks: new Map()
});
const origin = { x:0, y:0, z:5, hp:100, maxHp:100, stamina:100, credits:120, heat:0 };
const p = { ...origin };
let dialog, game, motion, look;
const api = {
  player:p, sound(){}, notice(){}, save(){}, look:()=>look, motion:()=>motion,
  dialog(data) {
    assert(data.line && data.name && data.choices.length > 0 && data.choices.length <= 4);
    dialog = data;
  },
  travelTo(x,z) {
    assert(game.canTravel());
    assert(!world.isBlocked(x,z,.38));
    place(x,z);
    return true;
  }
};
game = new CityGameplay(new THREE.Group(), world, api);

const hud = () => game.getHUD();
const story = () => game.serialize().civic;
function step(n = 1) {
  for (let i=0;i<n;i++) {
    world.time += 1/60;
    game.update(1/60, world.time, i===n-1);
  }
}
function place(x,z) {
  Object.assign(p,{x,z});
  game.update(0,world.time);
  step();
}
function start(data = null) {
  dialog = null;
  world.time = 0;
  motion = { sprinting:false, vehicle:false };
  look = { x:0, z:-1 };
  Object.assign(p,origin);
  game.restore(data);
  step();
}
function saveLoad() {
  const data = game.serialize();
  game.restore(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(game.serialize(), data);
}
function target(x,z) {
  const {target,objective} = hud();
  assert.deepEqual([target.x,target.z], [x,z], objective);
}
function pick(label) {
  assert(dialog,'Missing dialogue for: '+label);
  const item = dialog.choices.find(c=>c.label.includes(label));
  assert(item,label+' not offered by '+dialog.name+': '+dialog.choices.map(c=>c.label));
  dialog = null;
  item.action();
}
function talk(name,label) {
  assert(!dialog, 'Unexpected open dialogue: '+dialog?.name);
  game.interact();
  assert(dialog?.name.includes(name), 'Expected '+name+', got '+dialog?.name+' / '+hud().prompt);
  pick(label);
}
function duel() {
  for (let i=0;i<8 && hud().hostile;i++) {
    assert(game.attack());
    assert(!game.attack(),'Cooldown bypass');
    step(37);
  }
  assert.equal(hud().hostile,null);
  assert.equal(p.heat,0);
  assert(p.hp>0);
}
function routes() {
  // Every corridor and station arrival needed by the expanded stories.
  const path = [
    [0,5],[2,5],[2,-22],[0,-22],[0,-55],[-5,-55],[0,-55],[0,-69],[-27,-69],
    [0,-69],[0,-94],[5,-94],[14,-94],[14,-100],[14,-96],[48,-96],[48,-123],
    [69,-123],[65,-123],[69,-123],[69,-127],[69,-123],[73,-123],[96,-123],
    [96,-42],[89,-42],[96,-42],[96,-69],[69,-69],[48,-69],[48,-27],[27,-27],[0,-27]
  ];
  for (let i=1;i<path.length;i++) {
    const [x,z]=path[i-1], [a,b]=path[i];
    const n=Math.ceil(Math.hypot(x-a,z-b)*4);
    for (let j=0;j<=n;j++) {
      const u=x+(a-x)*j/n, v=z+(b-z)*j/n;
      assert(!world.isBlocked(u,v,.38),'Blocked corridor: '+u+','+v);
    }
  }
  for (const [x,z] of [[14,-100],[27,-25],[69,-121],[69,-67]]) {
    assert(!world.isBlocked(x,z,.38),'Blocked travel destination: '+x+','+z);
  }
  console.log('PASS venue corridors and all four travel landings');
}
function legacy() {
  for (let mask=0;mask<8;mask++) {
    const fight=mask&1, repair=mask&2, sell=mask&4;
    start();
    target(-1,2.1);
    talk('织雾','接下委托');
    target(2,-24);
    place(2,-22.5);
    talk('锈鸦',fight?'公平对练':'和谈');
    if (fight) duel();
    target(-5,-55);
    place(-5,-54);
    talk('记忆井',repair?'修复全部':'取回档案');
    target(5,-95);
    saveLoad();
    place(5,-94);
    talk('广播阵列',sell?'售予公司':'免费归还');
    pick('继续探索城市');
    target(-6,-90);
    assert.equal(p.credits,120+(sell?360:180)-(repair?45:0));
    assert.equal(game.serialize().stage,4);
    saveLoad();
  }
  // This snapshot deliberately omits all new fields.
  start({stage:4,ending:1,rep:90,jobs:2,found:['0:0/a'],
    job:{x:-6,z:-90,name:'交付声波样本',timer:21,pay:120,type:'delivery'}});
  target(-6,-90);
  saveLoad();
  place(-6,-90);
  talk('中继站','稍事休整');
  for (const type of ['邻街急件','跨区专送']) {
    talk('中继站',type);
    assert(!game.canTravel());
    saveLoad();
    const t=hud().target;
    place(t.x,t.z);
    talk('中继站','稍事休整');
    assert(!hud().timer);
  }
  assert.equal(game.serialize().jobs,5);
  talk('中继站','邻街急件');
  step(1650);
  assert(!hud().timer);
  start();
  place(6.5,-7);
  talk('栗','生命上限');
  saveLoad();
  assert.equal(p.maxHp,120);
  assert.equal(p.credits,30);
  place(27,-5.2);
  talk('记忆碎片','收录');
  assert.equal(game.serialize().echoes,1);
  start();
  const witness=game.actors.find(a=>a.role==='local' && a.lastD<30);
  place(witness.x,witness.z+1);
  assert(game.attack());
  step(5);
  assert(p.heat>0);
  assert(game.actors.some(a=>a.role==='guard'&&a.chase));
  assert.equal(story().witness,1);
  game.respawn();
  assert.equal(p.heat,0);
  console.log('PASS 8 Echo paths, original live-job save, couriers, shop, cache and pursuit');
}
function garden() {
  place(69,-121);
  talk('青禾','试装花架');
  pick('开始试压');
  target(65,-123);
  place(65,-122.6);
  game.interact();
  assert.equal(story().valve,2);
  saveLoad();
  motion.sprinting=true;
  step();
  assert.equal(story().valve,1,'Sprinting must lose pressure');
  motion.sprinting=false;
  step();
  game.interact();
  target(69,-127);
  place(73,-123);
  game.interact();
  assert.equal(story().valve,2,'Wrong ring must not advance the valve');
  place(69,-126);
  game.interact();
  target(73,-123);
  place(73,-123);
  talk('青禾','收好花架');
  assert(story().shelf);
}
function recording(manual) {
  place(89,-41);
  talk('听轨台',manual?'手动收音':'自动定向');
  if (manual) {
    world.time=0;
    step(68);
    assert(!story().song,'Incorrect heading must not record');
    look={x:1,z:0};
  }
  step(18*60+75);
  assert(story().song);
  look={x:0,z:-1};
}
function night() {
  for (let method=1;method<=4;method++) for (let policy=1;policy<=3;policy++) {
    start({stage:4,ending:method===4?2:1,path:1});
    p.credits=500;
    assert(!game.canTravel());
    place(14,-100);
    talk('闻笛','接下委托');
    target(69,-123);
    saveLoad();
    if (policy===3) garden();
    else {
      place(69,-121);
      talk('青禾','带走联署');
    }
    if (method===4) recording(policy===3);
    target(69,-69);
    place(69,-67.45);
    if (method===1 || method===4) {
      talk('岑铁','街坊的证词');
      pick(method===1?'街坊联署':'站台实录');
    } else if (method===2) {
      talk('岑铁','公平对练');
      duel();
    } else talk('岑铁','代付押金');
    assert.equal(story().permit,method);
    saveLoad();
    target(27,-27);
    place(27,-25.3);
    talk('阿萍',['','夜班通勤','鲜蔬专列','客货同乘'][policy]);
    pick('夹进日志');
    assert.equal(story().policy,policy);
    assert(game.canTravel());
    saveLoad();
    const credits=p.credits;
    place(27,-25);
    talk('阿萍','免费乘车');
    pick('北环站台');
    assert.equal(p.x,14);
    assert.equal(p.z,-100);
    assert.equal(story().rides,1);
    assert.equal(p.credits,credits);
    p.heat=10;
    assert(!game.canTravel());
    p.heat=0;
    motion.vehicle=true;
    assert(!game.canTravel());
    motion.vehicle=false;
    p.hp=63;
    place(6.5,-7);
    talk('栗','恢复全部');
    assert.equal(p.credits,credits-[0,0,20,10][policy]);
    assert.equal(p.hp,100);
    if (policy===2) {
      const before=p.credits;
      talk('栗','生命上限');
      assert.equal(p.credits,before-68);
    }
    place(-6,6);
    talk('中继站','邻街急件');
    assert.equal(game.serialize().job.pay,85+(method===4?0:30)+(policy===3?20:0));
    assert(!game.canTravel());
  }
  console.log('PASS 4 permit routes x 3 night endings, quiet trial, rail recording, fares and perks');
}
function sideStories() {
  for (const share of [false,true]) {
    start();
    assert(game.track('letters'));
    target(-27,-69);
    place(-27,-67);
    talk('杏雨','风铃来信');
    pick('① → ③');
    assert.equal(story().letters,1);
    pick('② → ③');
    pick('收好这封信');
    target(69,-123);
    saveLoad();
    place(69,-121);
    talk('青禾','风铃来信');
    pick(share?'只分享':'原件封存');
    assert.equal(story().letters,share?4:3);
    assert.equal(p.credits,180);
    saveLoad();
    place(27,-5.2);
    talk('记忆碎片','收录');
    assert.equal(p.credits,205+(share?10:0));
  }
  start();
  for (const site of hud().sites) {
    assert(game.track(site.id));
    target(site.x,site.z);
  }
  assert(!game.track('nonexistent'));
  assert(game.track(''));
  target(-1,2.1);
  assert(!game.track('night'));
  place(89,-41);
  talk('听轨台','自动定向');
  assert(game.track('archive'));
  target(89,-42);
  place(89,-24);
  assert(!story().recording && !story().song);
  target(-27,-69);
  place(69,-121);
  talk('青禾','试装花架');
  pick('开始试压');
  place(79,-105);
  assert.equal(story().valve,0);
  console.log('PASS archive branches, failed puzzle, map tracking and activity cancellation');
}
function streaming() {
  start();
  const peak=game.art.all.map(()=>0), count=game.actors.length;
  for (let i=0;i<740;i++) {
    place(i*6-2000,Math.sin(i*.1)*160);
    assert.equal(game.actors.length,count);
    assert.equal(game.cells.size,9);
    game.art.all.forEach((mesh,j)=>{
      assert(mesh.count<=mesh.instanceMatrix.count);
      peak[j]=Math.max(peak[j],mesh.count);
    });
  }
  console.log('PASS 4 km population sweep:',count,'actors; peak batches',peak);
}

routes();
legacy();
night();
sideStories();
streaming();
function tuneDirection() {
  // Use the same coarse hints as the player instead of looking up the answer.
  let angle=Math.atan2(look.x,-look.z);
  const count=hud().signals.count;
  for(let i=0;i<300;i++) {
    step();
    const state=hud().signals;
    if (state.count>count) return;
    if (state.clue.includes('右转')) angle+=.04;
    if (state.clue.includes('左转')) angle-=.04;
    look={x:Math.sin(angle),z:-Math.cos(angle)};
  }
  assert.fail('Direction scan did not lock');
}
function tunePulses(retry=false) {
  step(5);
  const beat=[];
  for(let i=0;i<3;i++) {
    const clue=hud().signals.clue;
    assert(clue.includes('第 '+(i+1)+' 拍'),clue);
    beat.push(clue.includes('长亮')?'长':'短');
    step(74);
  }
  game.interact();
  const correct=beat.join(' · ');
  if (retry) {
    const wrong=dialog.choices.find(c=>c.label.includes(' · ')&&c.label!==correct);
    pick(wrong.label);
    return tunePulses();
  }
  pick(correct);
}
function signalAtlas() {
  start({stage:4,ending:1,civic:{night:4,policy:1,letters:3,rides:1}});
  assert.equal(story().rides,1);
  assert.equal(hud().signals.tags.length,0);
  assert(game.track('radio'));
  target(-91,5);
  place(-91,6);
  talk('测绘台','改天再说');
  assert(!hud().signals.active);
  talk('测绘台','先听操作提示');
  pick('选择频段');
  pick('潮声');
  assert(!game.canTravel());
  tuneDirection();
  assert.equal(hud().signals.count,1);
  talk('测绘台','重置本次观测');
  pick('保留原读数');
  assert.equal(hud().signals.count,1);
  talk('测绘台','重置本次观测');
  pick('确认清空');
  pick('改天再说');
  assert(!hud().signals.active);

  for (const mode of [1,2]) {
    start({stage:4,ending:1});
    place(-91,6);
    talk('测绘台',mode===1?'潮声':'星谱');
    const base=p.credits;
    for (let k=0;k<3;k++) {
      if (k>0) {
        place(-187,k===1?6:102);
        talk('测绘台',k===1?'开启辅助':'开始');
      }
      assert.equal(hud().signals.count,k);
      assert(!hud().signals.solved);
      assert(!hud().signals.fix);
      assert(!JSON.stringify(hud()).includes('失落的调频器'));
      if (mode===1) tuneDirection();
      else tunePulses(k===0);
      assert.equal(hud().signals.count,k+1);
      assert.equal(p.credits,base);
      saveLoad();
    }
    const {fix,samples}=hud().signals;
    assert(fix && samples.length===3);
    assert(!world.isBlocked(fix.x,fix.z,.6));
    for (const reading of samples) {
      const dx=fix.x-reading.x,dz=fix.z-reading.z;
      if (mode===1) {
        const degrees=((Math.round(Math.atan2(dx,-dz)*180/Math.PI)%360)+360)%360;
        assert.equal(reading.bearing,degrees);
      } else assert.equal(reading.range,Math.round(Math.hypot(dx,dz)));
    }
    target(fix.x,fix.z);
    place(fix.x,fix.z);
    talk('调频器','先听两边条件');
    pick('我决定了');
    pick('改天再说');
    assert.equal(hud().signals.tags.length,0);
    talk('调频器',mode===1?'街坊公频':'云轨专频');
    assert.equal(p.credits,base+(mode===1?120:230));
    assert.equal(hud().signals.tags.length,1);
    assert(!hud().signals.active);
    saveLoad();
    place(-91,6);
    if (mode===1) {
      p.hp=40;
      talk('测绘台','免费恢复生命');
      assert.equal(p.hp,p.maxHp);
      place(6.5,-7);
      p.hp=43;
      const credits=p.credits;
      talk('栗','恢复全部');
      assert.equal(p.credits,credits-15);
    } else {
      place(-6,6);
      talk('中继站','邻街急件');
      assert.equal(game.serialize().job.pay,85+30+4);
    }
  }
  // All possible observation triangles, both methods, 36 channels, no hidden
  // objects or saved goal coordinates until the third successful measurement.
  const tags=[];
  for (let i=1;i<=6;i++) for (let j=1;j<=6;j++) {
    for (const mode of [1,2]) for (const mask of [3,7,11,13,14]) {
      start({spectrum:{run:{i,j,mode,mask}},civic:{track:'radio'}});
      const info=hud().signals;
      if (mask===3) {
        assert(!info.solved && !info.fix);
      } else {
        assert(info.solved && info.fix);
        assert(!world.isBlocked(info.fix.x,info.fix.z,.6));
      }
      for (const a of info.bands) assert(!world.isBlocked(a.x,a.z,.45));
    }
    tags.push({i,j,mode:i%2+1,owner:j%2+1});
  }
  start({spectrum:{tags}});
  saveLoad();
  assert.equal(hud().signals.tags.length,36);
  assert(!game.track('radio'));
  assert.equal(game.signals.bonus,20);
  assert.equal(game.signals.assistance,10);
  console.log('PASS 36 frequency families, 288 solved triangles, retries, tags, benefits and travel locks');
}
function paperStar() {
  for (const route of [1,2,3]) {
    start();
    assert(game.track('lantern'));
    target(-5,22);
    place(-5,23.5);
    if (route===1) {
      function watch(wrong) {
        step(3);
        const sides=['西','中','东'];
        let answer=sides.find(c=>hud().objective.includes(c+'灯'));
        assert(answer);
        for(let i=0;i<3;i++) {
          step(84);
          const names=[...hud().objective.matchAll(/([西中东])灯/g)].map(m=>m[1]);
          assert.equal(names.length,2);
          if (names.includes(answer)) answer=names.find(c=>c!==answer);
        }
        step(84);
        talk('南枝',(wrong?sides.find(c=>c!==answer):answer)+'灯');
      }
      talk('南枝','看三灯');
      watch(true);
      assert.equal(hud().signals.missedShows,1);
      assert.equal(p.credits,120);
      pick('再试一次');
      watch(false);
    }
    if (route===2) {
      talk('南枝','先谈谈');
      pick('让大家都回家');
      pick('换个主意');
      pick('孩子演影戏');
    }
    if (route===3) {
      talk('南枝','公平对练');
      duel();
    }
    saveLoad();
    assert.equal(hud().signals.stageShow,route);
    assert.equal(p.credits,[0,210,190,185][route]);
    const before=p.credits;
    place(-5,23.5);
    talk('南枝','道别');
    assert.equal(p.credits,before);
  }
  console.log('PASS paper star: first miss + observation, negotiation and duel; one-time award');
}

signalAtlas();
paperStar();

