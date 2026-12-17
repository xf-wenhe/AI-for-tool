import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, steerVelocity, turnToward } from '../src/game.js';
import { ReplayBuffer, ReplayPlayer } from '../src/replay.js';
import { DEFAULT_BINDINGS, CLASSIC_BINDINGS, readBindings, validBinding } from '../src/bindings.js';
import { VENUES } from '../src/venues.js';
import { ArenaConnection, OnlineGame } from '../src/online.js';
import { TrainingLog } from '../src/training.js';
import { RenderResolution } from '../src/resolution.js';
import { fitStreetFrame, streetCameraPosition, fitFullFrame, fullCameraPosition } from '../src/camera.js';
import { PerspectiveCamera, Vector3 } from 'three';

test('network humans keep fixed identities while AI fills remaining slots', () => {
  const g = new Game({ court:'street', teamSize:3, humanIds:[0,3,1,4], venue:'metro', random:()=>0.5 });
  g.step(1/60, { 1:{x:1}, 4:{z:-1} });
  assert.ok(g.players[1].x > 3.7); assert.ok(g.players[4].z < -3.7);
  g.giveBall(g.players[4]); assert.equal(g.control, 0);
  g.press('shoot',4); g.step(.1,{}); assert.ok(g.charges[4] > 0);
  g.setCharge(4,null); assert.equal(g.charges[4], null); assert.equal(g.venue,'metro');
});
test('replay stores immutable frames and supports seeking', () => {
  const g=new Game({mode:'practice',court:'street'}), b=new ReplayBuffer(); b.capture(g);
  for(let i=0;i<120;i++){g.step(1/60,{x:1});b.capture(g);if(i===60)b.mark(g.time);}
  const clip=b.clip(); assert.ok(clip.length>2);
  const r=new ReplayPlayer(clip); r.playing=false; r.seek(r.duration);
  assert.ok(r.player().x > clip[0].players[0].x); assert.equal(r.replay,true);
  assert.equal(r.hoop(0).x, 12.45); assert.equal(r.hoop(1).x, 12.45);
  const x=clip[0].players[0].x; g.players[0].x=0; assert.equal(clip[0].players[0].x,x);
});

test('a mistimed steal against a crossover stumbles the defender', () => {
  const g = new Game({ court:'street', teamSize:1, random:()=>0 });
  g.players[1].x = g.players[0].x + 1; g.players[1].z = g.players[0].z;
  g.press('skill'); g.press('pass',1);
  assert.equal(g.owner,0); assert.ok(g.players[1].stumble > 0);
  const x = g.players[1].x; g.step(0.1, { 1: {x:1} });
  assert.ok(g.players[1].stumble > 0); assert.ok(g.players[1].x >= x - 0.1);
  assert.ok(g.drainEvents().some(e=>e.type==='ankle'));
});
test('bindings reject conflicts and preserve valid custom keys', () => {
  assert.equal(validBinding('KeyZ','shoot'),false); assert.equal(validBinding('Space','shoot'),true);
  assert.equal(readBindings({ ...DEFAULT_BINDINGS, shoot:'Digit4' }).shoot,'Digit4');
  assert.deepEqual(readBindings({ ...DEFAULT_BINDINGS, shoot:'KeyW' }),DEFAULT_BINDINGS);
  assert.equal(new Game({venue:'invalid'}).venue,'dusk'); assert.equal(Object.keys(VENUES).length,4);
  assert.deepEqual(readBindings(CLASSIC_BINDINGS), CLASSIC_BINDINGS);
  assert.equal(readBindings({ ...DEFAULT_BINDINGS, shoot:'KeyR', post:undefined }).shoot, 'KeyR');
});

test('post play enables a spin and a fadeaway', () => {
  const g=new Game({ court:'street', teamSize:1, role:'pf', random:()=>0 });
  g.step(1/60,{post:true}); assert.equal(g.player().posting,true);
  g.press('skill'); assert.equal(g.player().action,'spin');
  const h=new Game({ court:'street', teamSize:1, random:()=>0 });
  h.step(1/60,{post:true}); h.press('shoot'); h.step(.65,{post:true}); h.release('shoot');
  assert.equal(h.player().action,'fade'); assert.equal(h.flight.type,'shot');
});

test('guarding faces the ball and post protection reduces steal success', () => {
  const g=new Game({ court:'street', teamSize:1, local:true, random:()=>.5 });
  const [a,b]=g.players; b.x=a.x+1; b.z=a.z;
  g.step(1/60,{post:true},{post:true}); assert.equal(a.posting,true); assert.equal(b.guarding,true);
  g.press('pass',1); assert.equal(g.owner,0);
  a.posting=false; b.cooldown=0; g.press('pass',1); assert.equal(g.owner,1);
});

test('a double clutch resets the meter and delays release', () => {
  const g=new Game({ mode:'practice', court:'street', random:()=>0 });
  g.press('shoot'); g.step(.4); g.press('fake');
  assert.equal(g.charge,.35); assert.ok(g.player().doubleClutch > 0);
  g.step(.3); g.release('shoot');
  assert.equal(g.player().action,'double'); assert.equal(g.flight.delay,.2);
});

test('screens impede moving defenders and lobs finish at the rim', () => {
  const g=new Game({ court:'street', teamSize:2, humanIds:[0,1,2,3], random:()=>0 });
  const s=g.players[1], d=g.players[2]; s.x=7; s.z=2; d.x=7.8; d.z=2;
  g.press('screen',1); g.step(1/60,{2:{x:-1}});
  assert.ok(d.stumble > 0); assert.ok(g.drainEvents().some(e=>e.type==='screen'));
  s.x=10.5; s.z=4; d.z=-5; g.players[3].z=-6;
  g.press('alley',0); assert.equal(g.flight.type,'lob');
  for(let i=0;i<100 && g.flight?.type==='lob';i++) g.step(1/60,{});
  assert.equal(g.flight.type,'shot'); assert.equal(s.action,'alley');
});

test('online snapshots retain the local seat and interpolate positions', () => {
  const sim = new Game({ court:'street', teamSize:2 });
  const snapshot = () => ({ time:sim.time, remaining:sim.remaining, ended:false, court:sim.court,
    players:structuredClone(sim.players), ball:{...sim.ball}, score:[...sim.score], charges:[...sim.charges],
    teamStats:structuredClone(sim.teamStats), owner:sim.owner });
  const sent = [], online = new OnlineGame(snapshot(), 2, { send:m=>sent.push(m) });
  sim.players[2].x += 2; online.apply(snapshot()); online.frames[0].at = 0; online.frames[1].at = 100;
  online.update(150);
  assert.equal(online.team,1); assert.equal(online.player().x,sim.players[2].x-1);
  online.press('shoot'); online.release('shoot');
  assert.deepEqual(sent,[{type:'press',action:'shoot'},{type:'release',action:'shoot'}]);
});

test('local prediction responds immediately and reconciles to authority', () => {
  const sim=new Game({court:'street',teamSize:1});
  const state=()=>({time:sim.time,ended:false,court:sim.court,players:structuredClone(sim.players),
    ball:{...sim.ball},score:[...sim.score],charges:[...sim.charges],teamStats:structuredClone(sim.teamStats),owner:sim.owner});
  const online=new OnlineGame(state(),0,{send(){}});
  online.frames[0].at=1000;
  const start=sim.player().x;
  online.update(1000,{x:1}); online.update(1016,{x:1});
  assert.ok(online.player().x > start+.04);
  sim.player().x=1; online.apply(state()); online.frames.at(-1).at=1032;
  online.update(1032,{x:0}); assert.ok(Math.abs(online.player().x-1)<.01);
});

test('dribble phase stays continuous across speed changes and stops while charging', () => {
  const g = new Game({ mode:'practice', court:'street' });
  const p = g.player();
  p.dribblePhase = 1;
  g.step(.01, { x:1, sprint:true });
  const phase = p.dribblePhase;
  assert.ok(phase > 1 && phase < 1.1);
  g.step(.01, {});
  assert.ok(p.dribblePhase > phase && p.dribblePhase < phase + .1);
  g.press('shoot');
  const chargedPhase = p.dribblePhase;
  g.step(.1, {});
  assert.equal(p.dribblePhase, chargedPhase);
  assert.ok(g.ball.y > 1.25 && g.ball.y < 1.5);
});

test('crossover moves the ball smoothly to the other hand', () => {
  const g = new Game({ mode:'practice', court:'street' });
  const p = g.player(); p.angle = 0; p.x = 0; p.z = 0;
  g.syncBall(); assert.ok(g.ball.x > 0);
  g.press('skill');
  assert.equal(p.hand, -1);
  for (let i=0;i<7;i++) g.step(1/60, {});
  assert.ok(Math.abs(p.handBlend) < .1);
  for (let i=0;i<8;i++) g.step(1/60, {});
  assert.equal(p.handBlend, -1);
  assert.ok(g.ball.x < 0);
  assert.ok(Number.isFinite(g.ball.y));
});

test('network interpolation crosses the dribble phase wrap smoothly', () => {
  const g = new Game({ mode:'practice', court:'street' });
  const state = () => ({ time:g.time, ended:false, court:g.court, players:structuredClone(g.players),
    ball:{...g.ball}, score:[...g.score], charges:[...g.charges], teamStats:structuredClone(g.teamStats), owner:g.owner });
  g.player().dribblePhase = Math.PI * 2 - .1;
  const online = new OnlineGame(state(), 0, { send() {} });
  g.player().dribblePhase = .1; g.player().handBlend = -1;
  online.apply(state()); online.frames[0].at = 0; online.frames[1].at = 100;
  online.update(150);
  assert.ok(Math.abs(Math.sin(online.player().dribblePhase)) < .001);
  assert.equal(online.player().handBlend, 0);
});

test('gait advances with distance and stops at court boundaries', () => {
  const g = new Game({ mode:'practice', court:'street' });
  const p = g.player(); p.x = 13.5; p.z = 0;
  const phase = p.gaitPhase;
  g.step(1/60, { x:1, sprint:true });
  assert.equal(p.gaitPhase, phase); assert.equal(p.gaitStrength, 0);
  g.step(1/60, { x:-1 });
  assert.notEqual(p.gaitPhase, phase); assert.ok(p.gaitStrength > 0);
  for (let i=0;i<12;i++) g.step(1/60, { x:-1 });
  assert.ok(Math.abs(p.gaitForward - 1) < 1e-8);
  for (let i=0;i<8;i++) g.step(1/60, {});
  assert.equal(p.gaitStrength, 0);
});

test('guard sidesteps retain facing and record lateral gait', () => {
  const g = new Game({ court:'street', teamSize:1, local:true });
  const [a,b] = g.players; a.x=5; a.z=0; b.x=7; b.z=0;
  g.step(1/60, {}, { z:1, post:true });
  assert.equal(b.guarding,true); assert.ok(Math.abs(b.gaitSide) > .9);
  assert.ok(Math.abs(b.gaitForward) < .1);
});

test('team defense assigns distinct marks and refreshes after possession changes', () => {
  const g = new Game({ court:'street', teamSize:3, humanIds:[0,1,2,3,4,5] });
  g.updateMatchups(0);
  assert.deepEqual([...new Set(g.matchups.slice(3))].sort(), [0,1,2]);
  g.giveBall(g.players[4]); g.updateMatchups(1/60);
  assert.equal(g.markingOwner, 4);
  assert.deepEqual([...new Set(g.matchups.slice(0,3))].sort(), [3,4,5]);
  g.owner = null; g.updateMatchups(1/60);
  assert.equal(g.markingOwner, null); assert.deepEqual(g.matchups, []);
});

test('training log tracks results and retains only five recent shots', () => {
  const log = new TrainingLog(); assert.equal(log.rate, null);
  for (let i=0;i<7;i++) { log.shoot({ release:'perfect', contest:'open', distance:i }); log.resolve(i%2===0); }
  log.resolve(true);
  assert.equal(log.attempts,7); assert.equal(log.made,4); assert.equal(log.rate,57);
  assert.equal(log.shots.length,5); assert.equal(log.shots[0].distance,2);
});

test('adaptive resolution reacts only to sustained active play', () => {
  const r = new RenderResolution(1.5);
  for (let i=0;i<200;i++) r.sample(.04,false);
  assert.equal(r.ratio,1.5);
  for (let i=0;i<110;i++) r.sample(.04,true);
  assert.ok(r.ratio < 1.5);
  const reduced = r.ratio;
  for (let i=0;i<800;i++) r.sample(1/60,true);
  assert.ok(r.ratio > reduced && r.ratio <= 1.5);
  r.configure('low',1.5); assert.equal(r.ratio,1);
  r.configure('high',1.5); assert.equal(r.ratio,1.5);
});

test('street camera keeps player and basket visible across court positions', () => {
  for (const aspect of [1.4, 16/9, 21/9]) for (const x of [0,6,13]) for (const z of [-7,0,7]) {
    const player={x,z}, hoop={x:12.45,z:0}, frame=fitStreetFrame({},player,hoop,null,aspect);
    const camera=new PerspectiveCamera(43,aspect,.1,180);
    streetCameraPosition(camera.position,frame); camera.lookAt(frame.x,.95,frame.z); camera.updateMatrixWorld();
    for (const point of [new Vector3(x,0,z),new Vector3(x,1.9,z),new Vector3(12.45,3.05,0),new Vector3(13.45,4,0)]) {
      point.project(camera); assert.ok(Math.abs(point.x)<.95 && Math.abs(point.y)<.95);
    }
  }
});

test('charged shots release near the jump apex without jumping twice', () => {
  const g = new Game({ mode:'practice', court:'street', random:()=>0 });
  g.press('shoot'); g.step(.65, {});
  const jump=g.player().jump; assert.ok(jump > .2 && jump < .35);
  g.release('shoot'); assert.equal(g.player().jump,jump);
  assert.ok(g.flight.start.y > 2.4); assert.deepEqual(g.ball,g.flight.start);
  const late = new Game({ mode:'practice', court:'street' });
  late.press('shoot'); late.step(1.2, {}); assert.equal(late.player().jump,0);
  late.release('shoot'); assert.equal(late.player().jump,0);
});

test('passes can be intercepted along their path by active defenders', () => {
  const g=new Game({ court:'street', teamSize:2, humanIds:[0,1,2,3], random:()=>0 });
  const [a,m,d]=g.players; a.x=4; a.z=0; m.x=10; m.z=0; d.x=6; d.z=0; d.guarding=true;
  g.pass(a); g.updateBall(.2);
  assert.equal(g.owner,d.id); assert.equal(g.teamStats[1].steals,1);
  assert.ok(g.drainEvents().some(e=>e.type==='steal'));
});

test('human defenders can attempt an interception with the steal control', () => {
  const g=new Game({ court:'street', teamSize:2, humanIds:[0,1,2,3], random:()=>0 });
  const [a,m,d]=g.players; a.x=4; a.z=0; m.x=10; m.z=0; d.x=6; d.z=0;
  g.pass(a); g.updateBall(.2); assert.equal(g.owner,null);
  g.press('pass',d.id); assert.equal(g.owner,d.id);
});

test('AI drives under pressure and forces a late-clock shot', () => {
  const g=new Game({ court:'street', teamSize:1, humanIds:[], difficulty:'hard', random:()=>.99 });
  const [a,d]=g.players; a.x=8; a.z=0; d.x=8; d.z=1; a.aiTimer=0;
  g.step(1/60); assert.equal(g.owner,a.id);
  g.shotClock=2; a.aiTimer=0; g.step(1/60);
  assert.equal(g.flight?.type,'shot');
});

test('steering accelerates, brakes and turns across the angle boundary', () => {
  const p={vx:0,vz:0}; steerVelocity(p,4,0,1/60);
  assert.ok(p.vx>0 && p.vx<4);
  const speed=p.vx; steerVelocity(p,0,0,1/60);
  assert.ok(p.vx>=0 && p.vx<speed);
  const angle=turnToward(Math.PI-.05,-Math.PI+.05,1/60);
  assert.ok(Math.abs(Math.sin(angle)+Math.sin(Math.PI-.05))<1e-8);
});

test('online prediction respects an inbound lock', () => {
  const g=new Game({court:'street',teamSize:1}); g.lock=.8;
  const state={time:0,lock:g.lock,ended:false,court:g.court,players:structuredClone(g.players),ball:{...g.ball},
    score:[...g.score],charges:[...g.charges],teamStats:structuredClone(g.teamStats),owner:g.owner};
  const online=new OnlineGame(state,0,{send(){}}); online.frames[0].at=1000;
  online.update(1000,{x:1}); online.update(1016,{x:1});
  assert.equal(online.player().x,g.player().x);
});

test('full-court camera keeps a distant loose ball visible', () => {
  const hoops=[{x:-12.45,z:0},{x:12.45,z:0}];
  for (const player of [{x:-13,z:-7},{x:13,z:7},{x:0,z:0}]) for (const ball of [{x:13,y:5,z:7},{x:-13,y:1,z:-7}]) {
    const frame=fitFullFrame({},player,ball,hoops,1.4), camera=new PerspectiveCamera(43,1.4,.1,180);
    fullCameraPosition(camera.position,frame); camera.lookAt(frame.x,.3,frame.z); camera.updateMatrixWorld();
    for (const p of [new Vector3(player.x,1.9,player.z),new Vector3(ball.x,ball.y,ball.z)]) {
      p.project(camera); assert.ok(Math.abs(p.x)<.96 && Math.abs(p.y)<.96);
    }
  }
});

test('local prediction remains bounded with delayed authoritative snapshots', () => {
  const g=new Game({court:'street',teamSize:1,humanIds:[0,1]});
  const state=()=>({time:g.time,lock:g.lock,ended:false,court:g.court,players:structuredClone(g.players),ball:{...g.ball},
    score:[...g.score],charges:[...g.charges],teamStats:structuredClone(g.teamStats),owner:g.owner});
  const online=new OnlineGame(state(),0,{send(){}}); online.frames[0].at=1000;
  const queue=[]; let maxError=0;
  for (let i=1;i<=240;i++) {
    const input={x:Math.cos(i*.035),z:Math.sin(i*.035),sprint:i%90<40};
    const now=1000+i*1000/60;
    g.step(1/60,{0:input,1:{}});
    if (i%3===0) queue.push({at:i+6,state:state()});
    while (queue.length && queue[0].at<=i) { online.apply(queue.shift().state); online.frames.at(-1).at=now; }
    online.update(now,input);
    if (i>20) maxError=Math.max(maxError,Math.hypot(online.player().x-g.player().x,online.player().z-g.player().z));
  }
  assert.ok(maxError<1.5,`prediction error ${maxError}`);
});

test('client rejects an older host without a protocol version', () => {
  const original=globalThis.WebSocket;
  class FakeSocket {
    static OPEN=1; static CONNECTING=0;
    constructor() { this.readyState=1; }
    send() {}
    close() { this.closed=true; }
  }
  globalThis.WebSocket=FakeSocket;
  try {
    let reason='', received=false;
    const c=new ArenaConnection({address:'127.0.0.1:27840',key:'12345678',profile:{},onMessage:()=>{received=true;},onDisconnect:r=>{reason=r;}});
    c.socket.onopen(); c.socket.onmessage({data:JSON.stringify({type:'welcome',seat:0})});
    assert.ok(c.socket.closed); assert.match(reason,/版本不一致/); assert.equal(received,false);
  } finally { globalThis.WebSocket=original; }
});
