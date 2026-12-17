import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { OnlineGame } from '../src/online.js';
import { ShotInputs } from '../src/input-actions.js';

test('overlapping shot devices release once and keep local players independent', () => {
  const calls = [], game = {
    press: (...args) => calls.push(['press',...args]),
    release: (...args) => calls.push(['release',...args]),
    cancelCharge: (...args) => calls.push(['cancel',...args]),
  };
  const shots = new ShotInputs();
  shots.start('key',0,game); shots.start('pointer',0,game); shots.start('other',1,game);
  shots.end('key',game); shots.end('other',game,true); shots.end('pointer',game);
  shots.end('pointer',game);
  assert.deepEqual(calls,[['press','shoot',0],['press','shoot',1],['cancel',1],['release','shoot',0]]);
  shots.start('key',0,game); shots.clear(); shots.end('key',game);
  assert.equal(calls.length,5);
});

test('cancelling one local shot does not clear the other player', () => {
  const game = new Game({ court:'street', teamSize:1, local:true });
  game.setCharge(0,.4); game.setCharge(1,.6);
  game.cancelCharge(1);
  assert.equal(game.getCharge(0),.4); assert.equal(game.getCharge(1),null);
  game.cancelCharge(); assert.equal(game.getCharge(0),null);
});

test('online shot feedback starts and stops locally despite stale snapshots', () => {
  const game = new Game({ court:'street', teamSize:1, humanIds:[0,1] });
  const state = () => ({ time:game.time, ended:false, lock:0, court:game.court,
    players:structuredClone(game.players), ball:{...game.ball}, score:[...game.score],
    charges:[...game.charges], teamStats:structuredClone(game.teamStats), owner:game.owner });
  let now=1000; const sent=[];
  const online=new OnlineGame(state(),0,{send: msg=>sent.push(msg)},()=>now);
  online.press('shoot'); assert.equal(online.charge,0);
  now+=400; online.update(now); assert.ok(Math.abs(online.charge-400/950)<1e-9);
  online.apply(state()); assert.ok(online.charge>0); // Old snapshot has no charge.
  online.press('fake'); assert.equal(online.charge,.35);
  now+=100; online.update(now); assert.ok(online.charge>.35);
  online.release('shoot'); assert.equal(online.charge,null);
  const stale=state(); stale.charges[0]=.8; online.apply(stale); online.update(now);
  assert.equal(online.charge,null); assert.equal(online.charges[0],null);
  assert.deepEqual(sent.map(m=>m.type),['press','press','release']);
  online.press('shoot'); const lost=state(); lost.owner=1; online.apply(lost);
  assert.equal(online.charge,null);
});

test('practice returns a missed ball to the shooting position', () => {
  const game=new Game({mode:'practice',court:'street',random:()=>.99});
  const origin={x:game.player().x,z:game.player().z};
  game.press('shoot'); game.step(0.1); game.release('shoot');
  let missed=false;
  for (let i=0;i<240 && (game.owner===null || !missed);i++) {
    game.step(1/60); if (game.drainEvents().some(e=>e.type==='miss')) missed=true;
  }
  assert.equal(missed,true); assert.equal(game.owner,0);
  assert.equal(game.player().x,origin.x); assert.equal(game.player().z,origin.z);
  assert.equal(game.practiceReturn,null);
});
