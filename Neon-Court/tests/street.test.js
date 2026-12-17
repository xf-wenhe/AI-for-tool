import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, COURT } from '../src/game.js';
import { GamepadInput, stickVector } from '../src/gamepad.js';

const advance = (g, seconds, first = {}, second = {}) => {
  for (let i=0; i<Math.round(seconds*60); i++) g.step(1/60, first, second);
};
test('street formats have correct teams, roles and a shared hoop', () => {
  for (const size of [1,2,3]) {
    const g = new Game({ court: 'street', teamSize: size, role: 'big', role2: 'wing' });
    assert.equal(g.players.length, size*2); assert.equal(g.players[0].role, 'big');
    assert.equal(g.players[size].role, size === 1 ? 'wing' : 'guard');
    assert.deepEqual(g.hoop(0), g.hoop(1));
    assert.equal(new Set(g.players.filter(p => p.team === 0).map(p => p.role)).size, size);
  }
});
test('new possession must clear the arc before shooting', () => {
  const g = new Game({ court: 'street', teamSize: 1, random: () => 0 });
  const opponent = g.players[1]; g.giveBall(opponent);
  assert.equal(g.cleared, false); g.shoot(opponent, .68); assert.equal(g.flight, null);
  opponent.x = COURT.clearX - .1; advance(g, .02);
  assert.equal(g.cleared, true); g.shoot(opponent, .68); assert.equal(g.flight.type, 'shot');
});
test('street scoring checks the ball to the other team', () => {
  const g = new Game({ court: 'street', teamSize: 1, random: () => 0 });
  g.shoot(g.player(), .68); advance(g, 1.5);
  assert.ok(g.score[0] > 0); assert.equal(g.players[g.owner].team, 1);
  assert.equal(g.cleared, true); assert.ok(g.lock > 0);
});
test('local second player moves and shoots independently', () => {
  const g = new Game({ court: 'full', teamSize: 1, local: true, random: () => 0 });
  const p = g.players[1]; g.giveBall(p); const x = p.x;
  g.press('shoot', 1); advance(g, .6, {}, { x: -1, sprint: true });
  assert.ok(p.x < x); assert.ok(g.charge2 > 0); assert.equal(g.charge, null);
  g.release('shoot', 1); assert.equal(g.flight.type, 'shot'); assert.equal(g.charge2, null);
});
test('fake, stepback and finish consume appropriate cooldowns', () => {
  const g = new Game({ mode: 'practice', court: 'street', random: () => 0 });
  const p = g.player(); g.press('fake'); assert.equal(p.action, 'fake');
  advance(g, .5); const x = p.x; g.press('stepback'); advance(g, .2);
  assert.ok(p.x < x); assert.ok(p.stamina < 1);
  advance(g, .6); p.x = 10; p.z = 0; g.press('finish');
  assert.ok(['dunk','layup'].includes(p.action)); assert.equal(g.flight.type, 'shot');
});
test('AI handles street possession changes without invalid positions', () => {
  let seed = 31; const random = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646;
  const g = new Game({ court: 'street', teamSize: 3, duration: 90, random });
  for (let i=0; i<5401; i++) {
    if (g.owner === g.control && g.player().x > 8) { g.press('shoot'); if (g.charge > .65) g.release('shoot'); }
    if (g.charge > .68) g.release('shoot');
    g.step(1/60, { x: 1 });
    for (const p of g.players) assert.ok(Number.isFinite(p.x) && p.x >= -0.01 && p.x <= 13.51);
  }
  assert.equal(g.ended, true); assert.ok(g.score[0]+g.score[1] > 0);
});
test('standard gamepad maps edges, deadzone and disconnect', () => {
  const input = new GamepadInput(), buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  const pad = { connected: true, mapping: 'standard', index: 0, axes: [.1,-.8], buttons };
  buttons[2].pressed = true; let r = input.poll([pad]);
  assert.equal(r.x, 0); assert.ok(r.z < 0); assert.deepEqual(r.pressed, ['shoot']);
  assert.deepEqual(input.poll([pad]).pressed, []); buttons[2].pressed = false;
  assert.deepEqual(input.poll([pad]).released, ['shoot']); assert.equal(input.poll([]).disconnected, true);
});

test('left trigger guards and combines with d-pad for team actions', () => {
  const input=new GamepadInput(), buttons=Array.from({length:16},()=>({pressed:false,value:0}));
  const pad={connected:true,mapping:'standard',index:0,axes:[0,0],buttons};
  buttons[6].value=1; buttons[12].pressed=true;
  const r=input.poll([pad]); assert.equal(r.post,true); assert.equal(r.sprint,false);
  assert.equal(r.z,0); assert.deepEqual(r.pressed,['screen']);
  buttons[12].pressed=false; buttons[13].pressed=true;
  assert.deepEqual(input.poll([pad]).pressed,['alley']);
});

test('stick uses a circular deadzone and caps diagonal speed', () => {
  assert.deepEqual(stickVector(.1,.1),[0,0]);
  const [x,z]=stickVector(1,1); assert.ok(Math.abs(Math.hypot(x,z)-1)<1e-8);
  assert.equal(stickVector(.1,.8)[0],0);
});

test('switching gamepads reports a disconnect', () => {
  const input=new GamepadInput(), buttons=Array.from({length:16},()=>({pressed:false,value:0}));
  const pad={connected:true,mapping:'standard',index:0,axes:[0,0],buttons};
  input.poll([pad]); assert.equal(input.poll([{...pad,index:1}]).disconnected,true);
});
