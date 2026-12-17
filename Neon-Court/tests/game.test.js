import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';

const tick = (g, seconds, input = {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) g.step(1 / 60, input);
};

test('match starts with six players and ends at the clock limit', () => {
  const g = new Game({ duration: 1 });
  assert.equal(g.players.length, 6); assert.equal(g.owner, 0);
  tick(g, 1.1); assert.equal(g.ended, true); assert.equal(g.remaining, 0);
  assert.ok(g.drainEvents().some(e => e.type === 'end'));
});

test('practice shot scores and returns the ball to the shooting position', () => {
  const g = new Game({ mode: 'practice', random: () => 0 });
  const p = g.player(); p.x = 3; p.z = 0;
  g.press('shoot'); tick(g, 0.65); g.release('shoot');
  assert.equal(g.flight.type, 'shot'); assert.equal(g.flight.points, 3);
  tick(g, 1.5); assert.deepEqual(g.score, [3, 0]); assert.equal(g.owner, 0);
  assert.ok(Math.abs(p.x - 3) < 0.5);
});

test('repeated practice makes do not drift the shooting spot', () => {
  const g=new Game({ mode:'practice', court:'street', random:()=>0 });
  const {x,z}=g.player();
  for (let i=0;i<5;i++) {
    g.lock=0; g.shoot(g.player(),.68);
    for (let t=0;t<90;t++) g.step(1/60);
    assert.equal(g.player().x,x); assert.equal(g.player().z,z);
  }
});

test('passing preserves the shot clock and transfers control', () => {
  const g = new Game(); g.shotClock = 12;
  g.press('pass'); assert.equal(g.flight.type, 'pass');
  const target = g.flight.target; assert.equal(g.control, target);
  tick(g, 0.6); assert.equal(g.owner, target); assert.ok(g.shotClock < 12);
});

test('steals, blocks and rebounds change possession', () => {
  const g = new Game({ random: () => 0 });
  const enemy = g.players[3]; enemy.x = g.player().x + 1; enemy.z = g.player().z;
  g.giveBall(enemy); g.press('pass'); assert.equal(g.owner, 0);
  g.shoot(g.player(), 0.68); const defender = g.players[3];
  defender.x = g.ball.x; defender.z = g.ball.z; g.block(defender);
  assert.equal(g.flight, null); assert.ok(g.free);
  g.ball.y = 1; g.free.age = 1; g.updateBall(1 / 60);
  assert.notEqual(g.owner, null);
});

test('sprint consumes stamina and movement remains on court', () => {
  const g = new Game({ mode: 'practice' });
  tick(g, 8, { x: 1, sprint: true });
  assert.ok(g.player().x <= 13.5); assert.ok(g.player().stamina < 1);
  const before = g.player().stamina; tick(g, 1); assert.ok(g.player().stamina > before);
});

test('shot clock turnover and restart reset possession', () => {
  const g = new Game(); g.shotClock = 0.01; tick(g, 0.05);
  assert.equal(g.players[g.owner].team, 1);
  assert.ok(g.drainEvents().some(e => e.type === 'turnover'));
  g.reset(); assert.deepEqual(g.score, [0, 0]); assert.equal(g.owner, 0); assert.equal(g.shotClock, 24);
});

test('AI can finish a match without invalid state', () => {
  let seed = 42; const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const g = new Game({ duration: 90, random });
  for (let i = 0; i < 5401; i++) {
    g.step(1 / 60, { x: 1, z: 0, sprint: true });
    for (const p of g.players) { assert.ok(Number.isFinite(p.x)); assert.ok(Number.isFinite(p.z)); }
    assert.ok(Number.isFinite(g.ball.x));
  }
  assert.equal(g.ended, true); assert.ok(g.score[0] + g.score[1] > 0);
});
