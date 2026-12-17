import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createArena } from '../network/server.js';
import { ARENA_PROTOCOL } from '../src/game.js';

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), queue = [], waiters = [];
  ws.on('message', data => {
    const msg = JSON.parse(data.toString()), i = waiters.findIndex(w => w.match(msg));
    if (i < 0) queue.push(msg); else { const w = waiters.splice(i,1)[0]; clearTimeout(w.timer); w.resolve(msg); }
  });
  ws.on('error', () => {});
  return { ws, send: msg => ws.send(JSON.stringify(msg.type === 'hello' ? { protocol:ARENA_PROTOCOL, ...msg } : msg)), wait(match) {
    const i = queue.findIndex(match); if (i >= 0) return Promise.resolve(queue.splice(i,1)[0]);
    return new Promise((resolve,reject) => {
      const w = { match, resolve, timer: setTimeout(() => { const i=waiters.indexOf(w); if(i>=0) waiters.splice(i,1); reject(new Error('message timeout')); }, 5000) };
      waiters.push(w);
    });
  }, async open() { if (ws.readyState === WebSocket.OPEN) return; await new Promise((resolve,reject) => { ws.once('open',resolve); ws.once('error',reject); }); } };
}
test('authoritative LAN duel, input, result and rematch', async t => {
  const arena = await createArena({ host: '127.0.0.1', port: 0, config: { court: 'street', duration: 1 } });
  t.after(() => arena.close());
  const a = client(arena.port), b = client(arena.port);
  await a.open(); a.send({ type:'hello', key:arena.key, profile:{ role:'big', number:22 } });
  const welcome=await a.wait(m => m.type === 'welcome');
  assert.equal(welcome.seat,0); assert.equal(welcome.protocol,ARENA_PROTOCOL);
  a.send({type:'ping',at:123}); assert.equal((await a.wait(m=>m.type==='pong')).at,123);
  await b.open(); b.send({ type:'hello', key:arena.key, profile:{ role:'wing', number:9, color:2 } });
  assert.equal((await b.wait(m => m.type === 'welcome')).seat, 1);
  const start = await a.wait(m => m.type === 'start'); await b.wait(m => m.type === 'start');
  assert.equal(start.state.players[0].role, 'big'); assert.equal(start.state.players[1].number, 9);
  assert.equal(start.state.players[1].color, 2);
  a.send({ type:'input', x:1, z:0, sprint:true, seat:1 });
  const moved = await b.wait(m => m.type === 'state' && m.state.players[0].x > 4.9);
  assert.equal(moved.state.players[1].id, 1);
  a.send({type:'input',x:1,z:0,post:true});
  const posted=await b.wait(m=>m.type==='state' && m.state.players[0].posting);
  assert.equal(posted.state.players[0].posting,true);
  const end = await a.wait(m => m.type === 'state' && m.state.ended);
  assert.ok(end.events.some(e => e.type === 'end'));
  a.send({ type:'rematch' });
  const vote=await b.wait(m=>m.type==='rematch'); assert.equal(vote.voter,0); assert.equal(vote.votes,1);
  b.send({ type:'rematch' });
  assert.equal((await a.wait(m => m.type === 'start')).state.ended, false);
  a.ws.close(); await b.wait(m => m.type === 'closed');
});
test('invalid room key is rejected', async t => {
  const arena = await createArena({ host:'127.0.0.1', port:0 }); t.after(() => arena.close());
  const c = client(arena.port); await c.open();
  const closed = new Promise(resolve => c.ws.once('close', (code, reason) => resolve([code, reason.toString()])));
  c.send({ type:'hello', key:'00000000' });
  assert.deepEqual(await closed, [1008, 'invalid room key']);
});

test('waiting room updates its count when a player leaves', async t => {
  const arena=await createArena({host:'127.0.0.1',port:0,config:{teamSize:3,humans:2}});
  t.after(()=>arena.close());
  const a=client(arena.port), b=client(arena.port);
  for (const c of [a,b]) { await c.open(); c.send({type:'hello',key:arena.key}); }
  await a.wait(m=>m.type==='waiting' && m.joined===2);
  b.ws.close();
  const waiting=await a.wait(m=>m.type==='waiting' && m.joined===1);
  assert.equal(waiting.required,4); a.ws.close();
});

test('incompatible clients are rejected before taking a seat', async t => {
  const arena = await createArena({ host:'127.0.0.1', port:0 }); t.after(() => arena.close());
  const c = client(arena.port); await c.open();
  const closed = new Promise(resolve => c.ws.once('close',(code,reason) => resolve([code,reason.toString()])));
  c.send({ type:'hello', key:arena.key, protocol:ARENA_PROTOCOL-1 });
  assert.deepEqual(await closed,[1008,'incompatible version']);
});

test('snapshots expose shot animation without the outcome or AI internals', async t => {
  const arena=await createArena({ host:'127.0.0.1', port:0 }); t.after(()=>arena.close());
  const a=client(arena.port), b=client(arena.port);
  await a.open(); a.send({type:'hello',key:arena.key}); await a.wait(m=>m.type==='welcome');
  await b.open(); b.send({type:'hello',key:arena.key}); await b.wait(m=>m.type==='start');
  a.send({type:'press',action:'shoot'}); a.send({type:'release',action:'shoot'});
  const shot=await a.wait(m=>m.type==='state' && m.state.flight?.type==='shot');
  assert.deepEqual(shot.state.flight,{type:'shot'}); assert.equal(shot.state.players[0].aiTimer,undefined);
  a.ws.close(); b.ws.close();
});

test('a completed room cannot replace a departed player during rematch', async t => {
  const arena = await createArena({ host:'127.0.0.1', port:0, config:{ duration:1 } });
  t.after(() => arena.close());
  const a=client(arena.port), b=client(arena.port);
  for (const c of [a,b]) { await c.open(); c.send({type:'hello',key:arena.key}); }
  await b.wait(m=>m.type==='state' && m.state.ended);
  a.ws.close(); await b.wait(m=>m.type==='opponentLeft');
  b.send({type:'rematch'}); await b.wait(m=>m.type==='opponentLeft');
  const c=client(arena.port); await c.open();
  const closed=new Promise(resolve=>c.ws.once('close',(_,reason)=>resolve(reason.toString())));
  c.send({type:'hello',key:arena.key}); assert.equal(await closed,'room full');
});
test('six clients receive distinct fixed seats in a 3v3 room', async t => {
  const arena = await createArena({ host:'127.0.0.1', port:0, config:{ teamSize:3, humans:3, venue:'harbor' } });
  t.after(() => arena.close());
  const clients = [];
  for (let i=0;i<6;i++) {
    const c=client(arena.port); clients.push(c); await c.open();
    c.send({type:'hello',key:arena.key,profile:{number:i+10}});
    assert.equal((await c.wait(m=>m.type==='welcome')).seat,[0,3,1,4,2,5][i]);
  }
  const start=await clients[0].wait(m=>m.type==='start');
  assert.equal(start.state.venue,'harbor'); assert.equal(start.state.players.length,6);
  clients[2].send({type:'input',x:1,z:0});
  const moved=await clients[0].wait(m=>m.type==='state' && m.state.players[1].x>3.8);
  assert.equal(moved.state.players[1].number,12);
});
