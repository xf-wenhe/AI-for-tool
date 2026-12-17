// node city-save-io_test.cjs · synthetic progress only, no profile, disk save,
// web requests or browser. Load production definitions in the same order as index.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const scripts=[...fs.readFileSync(path.join(__dirname,'index.html'),'utf8')
  .matchAll(/<script\s+defer\s+src="([^"]+)"/g)].map(m=>m[1]);
assert.equal(scripts.at(-1),'game.js');
global.window=global;
for (const script of scripts.slice(0,-1)) {
  if (script==='vendor/three.min.js') global.THREE=require('./'+script);
  else { assert(/^[a-z-]+\.js$/.test(script));require('./'+script); }
}
if (!scripts.includes('city-save-io.js')) require('./city-save-io.js');
for (const type of ['CityWorld','CitySignals','CityDistricts','CityContracts','CityExhibits',
  'CityTrials','CityStreetLife','CityGameplay','CityGuidance','CityHUD','CityRide','CityPhoto','CitySaveIO']) {
  assert.equal(typeof global[type],'function',type+' not linked');
}
const clone=o=>JSON.parse(JSON.stringify(o));
const asFile=o=>new File([typeof o==='string' ? o : JSON.stringify(o)],'synthetic.json');
const scene=new THREE.Scene(),world=new CityWorld(scene);
world.update(0,5,0,0);
const p={x:0,y:0,z:5,hp:100,maxHp:100,stamina:100,heat:0,credits:120};
const g=new CityGameplay(scene,world,{player:p,motion:()=>({vehicle:false}),look:()=>new THREE.Vector3(0,0,-1),
  save:()=>assert.fail('live save touched'),notice:()=>assert.fail('live notice touched'),
  sound:()=>assert.fail('live sound touched')});
const fresh=clone({version:1,player:p,progress:g.serialize(),time:1,yaw:0,pitch:-.09,firstPerson:false,attacks:0});
const old={version:1,player:{x:5.4,z:-93.6,y:0,hp:88,maxHp:100,stamina:95,credits:300,heat:0},
  progress:{stage:4,path:2,ending:1,rep:53,jobs:0,wins:1,echoes:0,health:0,power:0,rescued:false,job:null,found:[]},
  time:42,yaw:.5,pitch:-.09,firstPerson:true,attacks:4};
const compact=clone(old);
delete compact.progress.power;delete compact.progress.found;delete compact.attacks;delete compact.player.heat;

const full=clone(fresh);
Object.assign(full,{time:250.85,yaw:-1.122,firstPerson:true,attacks:19});
Object.assign(full.player,{hp:117,maxHp:140,stamina:12.57,credits:745});
Object.assign(full.progress,{stage:4,path:2,ending:1,rep:117,health:2,power:1,jobs:3,wins:2,
  echoes:2,rescued:true,found:['0:0/a','-1:0/b'],
  job:{x:90,z:6,type:'delivery',timer:13.42,pay:115,name:'交付声波样本'},
  civic:{...full.progress.civic,night:4,permit:2,policy:1,visit:63,letters:3,song:true,rides:2,track:'contracts'},
  spectrum:{tags:[{i:1,j:0,owner:2,mode:2}],run:{i:-1,j:0,mode:1,mask:5,help:1},showEnd:2,misses:1},
  contracts:{v:1,counts:[2,3,1],badges:19,meals:1,page:2,pin:true,run:{kind:1,step:2}},
  exhibits:{v:1,plates:[{minute:1200,replay:false,az:4,alt:2,stage:0},null,null],
    heard:3,note:{i:0,to:1,path:0}},
  trials:{v:1,practice:5,pin:false,best:[[9000,16000,22500,29500,37000,42000],null,null]}});
Object.assign(p,full.player);g.restore(clone(full.progress));
assert.deepEqual(clone(g.serialize()),full.progress,'full fixture not compatible with live game');
const before=clone({p,progress:g.serialize(),objects:scene.children.length,blocks:world.chunks.size});

const synthetic=JSON.stringify(old);
function harness(initial=synthetic) {
  const h={bytes:initial,writes:[],reads:0,active:true};
  h.io=new CitySaveIO({
    read:()=>{h.reads++;if (h.denied) throw Error('disabled');return h.bytes;},
    write:raw=>{h.writes.push(raw);if (h.put) return h.put(raw);h.bytes=raw;},
    active:()=>h.active
  });
  return h;
}
async function backupDuringReview(io) {
  let staged,expires,clicked=false,removed=false;
  const anchor={click(){clicked=true;},remove(){removed=true;}};
  const {setTimeout,document,URL}=global;
  global.document={createElement:tag=>{assert.equal(tag,'a');return anchor;},
    body:{appendChild:a=>assert.equal(a,anchor)}};
  global.URL={createObjectURL:b=>{staged=b;return 'blob:test';},
    revokeObjectURL:id=>assert.equal(id,'blob:test')};
  global.setTimeout=(f,ms)=>{assert(ms>=500);expires=f;};
  try {
    const name=io.download(old);
    assert.match(name,/^霓城-失序_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.json$/);
    assert(clicked&&removed&&anchor.hidden);
    assert.equal(anchor.download,name);
    assert.deepEqual(JSON.parse(await staged.text()),old);
    expires();
  } finally { Object.assign(global,{setTimeout,document,URL}); }
}
async function suite() {
  global.importProbe=0;
  Object.defineProperty(global,'localStorage',{get:()=>assert.fail('no global storage allowed')});
  const h=harness();
  assert.equal(h.reads,0);
  for(const value of [old,compact,fresh,full]) {
    const raw=CitySaveIO.encode(value);
    assert.deepEqual(CitySaveIO.parse(raw),value);
    const ticket=await h.io.review(asFile(raw));
    assert.equal(h.writes.length,0);
    assert(Object.isFrozen(ticket)&&ticket.replacing&&ticket.summary.includes('信用点'));
    assert.deepEqual(Object.keys(ticket).sort(),['replacing','summary']);
    assert.throws(()=>h.io.commit({...ticket}),/取消/);
    if(value===full) await backupDuringReview(h.io);
    assert.equal(h.writes.length,0);
    const next=h.io.commit(ticket);
    assert.deepEqual(next,value);
    assert.deepEqual(JSON.parse(h.bytes),value);
    assert.throws(()=>h.io.commit(ticket),/取消/);
    h.writes.length=0;
  }
  const blank=harness(null);
  const first=await blank.io.review(asFile(fresh));
  assert(!first.replacing);
  assert.equal(blank.bytes,null);
  blank.io.cancel();
  assert.throws(()=>blank.io.commit(first),/取消/);
  assert.equal(blank.bytes,null);
  console.log('PASS real runtime shape, old/sparse/current v1, full side stories, first import, backup, confirmation identity');

  const denied=harness();
  denied.denied=true;
  await assert.rejects(denied.io.review(asFile(full)),/读取本地/);
  assert.equal(denied.writes.length,0);
  const stale=harness();
  const oldTicket=await stale.io.review(asFile(fresh));
  const nextTicket=await stale.io.review(asFile(full));
  assert.throws(()=>stale.io.commit(oldTicket),/取消/);
  stale.active=false;
  assert.throws(()=>stale.io.commit(nextTicket),/取消/);
  await assert.rejects(stale.io.review(asFile(full)),/取消/);
  stale.active=true;
  let release;
  const pending=stale.io.review({size:2,arrayBuffer:()=>new Promise(resolve=>{release=resolve;})});
  stale.io.cancel();
  release(new TextEncoder().encode('{}').buffer);
  await assert.rejects(pending,/取消/);
  const c=await stale.io.review(asFile(full));
  stale.bytes='newer data';
  assert.throws(()=>stale.io.commit(c),/变化/);
  assert.equal(stale.bytes,'newer data');assert.equal(stale.writes.length,0);
  for(const previous of [null,synthetic]) {
    const quota=harness(previous);
    const t=await quota.io.review(asFile(full));
    quota.put=()=>{throw Error('quota');};
    assert.throws(()=>quota.io.commit(t),/保留/);assert.equal(quota.bytes,previous);
    const tx=harness(previous),a=await tx.io.review(asFile(full));
    tx.put=raw=>{tx.bytes=raw;if (tx.writes.length===1) throw Error('late rejection');};
    assert.throws(()=>tx.io.commit(a),/保留/);
    assert.equal(tx.bytes,previous);assert.equal(tx.writes.length,2);
    const other=harness(previous),b=await other.io.review(asFile(full));
    other.put=()=>{other.bytes='another user action';};
    assert.throws(()=>other.io.commit(b),/变化/);
    assert.equal(other.bytes,'another user action');assert.equal(other.writes.length,1);
    const lost=harness(previous),token=await lost.io.review(asFile(full));
    lost.put=raw=>{lost.bytes=raw;lost.denied=true;};
    assert.throws(()=>lost.io.commit(token),/无法确认/);
    assert.equal(lost.writes.length,1,'must never overwrite unknown bytes');
  }
  console.log('PASS declined, stale, cancelled, storage disabled, quota, post-write rollback, concurrent bytes protected');

  const bad=harness(),files=[new Blob([]),new Blob(['x'.repeat(131073)]),
    new Blob([Uint8Array.of(0xc0,0xaf)]),asFile('not json'),asFile('null'),
    asFile(synthetic.replace('"time":42','"time":1e9999')),
    asFile(synthetic.replace('"version":1','"version":1,"__proto__":{"probe":true}')),
    asFile(synthetic.replace('"hp":88','"hp":88,"constructor":{"prototype":{}}'))];
  for(const alter of [
    v=>v.version=2,v=>v.garbage='unrelated metadata',v=>v.preferences={volume:1},
    v=>v.progress=42,v=>delete v.progress.stage,v=>delete v.player.x,v=>v.player.x=1e15,
    v=>v.player.hp=0,v=>v.player.hp=141,v=>v.player.heat=-5,v=>v.time='zero',
    v=>v.progress.health=0,v=>v.progress.stage=1,v=>v.progress.found=['malformed'],
    v=>v.progress.found.push(v.progress.found[0]),v=>v.progress.job.timer=100,
    v=>v.progress.job.name='window.importProbe=1',v=>v.progress.job.x++,
    v=>v.progress.civic.track='<img onerror="window.importProbe=1">',
    v=>v.progress.civic.permit=0,v=>v.progress.civic.policy=3,
    v=>v.progress.spectrum.tags.push(v.progress.spectrum.tags[0]),
    v=>v.progress.spectrum.run.mask=15,v=>v.progress.contracts.pin=false,
    v=>v.progress.exhibits.plates[0].minute=700,v=>v.progress.trials.best[0][0]=2,
    v=>v.progress.trials.best[0].pop(),v=>v.progress.trials.live=true
  ]) {
    const changed=clone(full);alter(changed);files.push(asFile(changed));
  }
  for(const [i,file] of files.entries()) {
    await assert.rejects(bad.io.review(file),Error,'bad file '+i+' accepted');
    assert.equal(bad.bytes,synthetic);assert.equal(bad.writes.length,0);
  }
  assert.equal(Object.prototype.probe,undefined);
  assert.equal(global.importProbe,0);
  assert.deepEqual(clone({p,progress:g.serialize(),objects:scene.children.length,blocks:world.chunks.size}),before);
  console.log('PASS',files.length,'invalid files rejected; no data execution, profile access or live game mutation');
}
suite().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>world.dispose());
