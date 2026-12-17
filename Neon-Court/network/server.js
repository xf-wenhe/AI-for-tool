import { createServer } from 'node:http';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocketServer, WebSocket } from 'ws';
import { Game, ARENA_PROTOCOL } from '../src/game.js';
import { ROLE_ORDER, COLORS } from '../src/roster.js';
import { VENUES } from '../src/venues.js';

const clamp = n => typeof n === 'number' && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
const role = value => ROLE_ORDER.includes(value) ? value : 'guard';
const profile = p => ({ role: role(p?.role), number: Math.max(0, Math.min(99, Math.round(Number(p?.number) || 0))), color: Number.isInteger(p?.color) && p.color >= 0 && p.color < COLORS.length ? p.color : 0 });
const allowed = new Set(['shoot','pass','skill','fake','stepback','finish','screen','alley']);
const publicFields = ['id','team','slot','role','number','color','x','z','angle','vx','vz','speed','stamina','jump',
  'action','actionTime','actionDuration','cooldown','evade','stumble','posting','guarding','impulse','impulseX','impulseZ',
  'hand','handBlend','dribblePhase','gaitPhase','gaitForward','gaitSide','gaitStrength'];
const publicPlayer = p => Object.fromEntries(publicFields.map(key => [key,p[key]]));
export function lanAddresses() {
  return Object.values(networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
}
export async function createArena({ port = 27840, host = '0.0.0.0', config = {} } = {}) {
  const key = String(randomInt(10000000, 100000000)), secret = Buffer.from(key);
  const teamSize = Math.max(1, Math.min(3, Math.round(Number(config.teamSize) || 1)));
  const perTeam = Math.max(1, Math.min(teamSize, Math.round(Number(config.humans) || 1)));
  const slots = Array.from({ length: perTeam }, (_, i) => [i, teamSize + i]).flat();
  const rules = { teamSize, court: config.court === 'full' ? 'full' : 'street', venue: Object.hasOwn(VENUES, config.venue) ? config.venue : 'dusk',
    difficulty:['easy','normal','hard'].includes(config.difficulty) ? config.difficulty : 'normal', duration: Math.max(1, Math.min(300, Number(config.duration) || 180)) };
  const http = createServer((req, res) => { res.writeHead(404); res.end(); });
  const wss = new WebSocketServer({ server: http, maxPayload: 2048, perMessageDeflate: false });
  const seats = Array(teamSize * 2).fill(null), inputs = Array(teamSize * 2).fill(null), sockets = new Set(), attempts = new Map();
  let game = null, pending = [], tick = 0, timer, closed = false, finished = false;
  const rematch = new Set();
  const send = (ws, data) => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 131072) { ws.terminate(); return; }
    ws.send(JSON.stringify(data));
  };
  const broadcast = data => seats.forEach(s => s && send(s.ws, data));
  function snapshot() {
    return { time: game.time, remaining: game.remaining, duration: game.duration, ended: game.ended, lock:game.lock,
      court: game.court, venue: game.venue, teamSize, color: game.color, players: game.players.map(publicPlayer), ball: game.ball,
      owner: game.owner, flight: game.flight ? { type:game.flight.type } : null, score: game.score, shotClock: game.shotClock,
      charges: game.charges, cleared: game.cleared, possessionTeam: game.possessionTeam, teamStats: game.teamStats };
  }
  function begin() {
    const p0 = seats[0].profile;
    game = new Game({ ...rules, humanIds: slots, role: p0.role, number: p0.number, color: p0.color });
    for (const id of slots) {
      game.players[id].number = seats[id].profile.number; game.players[id].role = seats[id].profile.role;
      game.players[id].color = seats[id].profile.color;
      inputs[id] = { x: 0, z: 0, sprint: false, at: 0 };
    }
    pending = []; tick = 0; finished = false; rematch.clear(); game.drainEvents();
    broadcast({ type: 'start', state: snapshot() });
  }
  wss.on('connection', (ws, req) => {
    if (sockets.size >= 8) { ws.close(1013, 'busy'); return; }
    sockets.add(ws); const ip = req.socket.remoteAddress || 'unknown';
    let seat = -1, count = 0, windowStart = Date.now();
    const authTimer = setTimeout(() => ws.close(1008, 'authentication required'), 5000);
    ws.on('error', () => {});
    ws.on('message', raw => {
      const now = Date.now();
      if (now - windowStart > 1000) { count = 0; windowStart = now; }
      if (++count > 150) { ws.close(1008, 'rate limit'); return; }
      let msg; try { msg = JSON.parse(raw.toString()); } catch { ws.close(1003, 'invalid JSON'); return; }
      if (!msg || typeof msg !== 'object') { ws.close(1003, 'invalid message'); return; }
      if (seat < 0) {
        const a = attempts.get(ip) || { n: 0, until: now + 60000 };
        if (now > a.until) { a.n = 0; a.until = now + 60000; }
        if (++a.n > 20) { attempts.set(ip, a); ws.close(1008, 'rate limit'); return; }
        attempts.set(ip, a);
        const supplied = Buffer.from(typeof msg.key === 'string' ? msg.key : '');
        if (msg.type !== 'hello' || supplied.length !== secret.length || !timingSafeEqual(supplied, secret)) { ws.close(1008, 'invalid room key'); return; }
        if (msg.protocol !== ARENA_PROTOCOL) { ws.close(1008, 'incompatible version'); return; }
        seat = slots.find(id => !seats[id]) ?? -1;
        if (seat < 0 || game) { ws.close(1013, 'room full'); seat = -1; return; }
        clearTimeout(authTimer); seats[seat] = { ws, profile: profile(msg.profile) };
        send(ws, { type:'welcome', seat, protocol:ARENA_PROTOCOL });
        if (slots.every(id => seats[id])) begin(); else broadcast({ type: 'waiting', joined: seats.filter(Boolean).length, required: slots.length });
        return;
      }
      if (msg.type === 'ping' && Number.isFinite(msg.at)) { send(ws,{type:'pong',at:msg.at}); return; }
      if (game && finished && msg.type === 'rematch') {
        if (!slots.every(id => seats[id])) { send(ws, { type: 'opponentLeft' }); return; }
        rematch.add(seat); broadcast({ type: 'rematch', voter:seat, votes: rematch.size, required: slots.length });
        if (rematch.size === slots.length && slots.every(id => seats[id])) begin();
        return;
      }
      if (!game || finished) return;
      if (msg.type === 'input') inputs[seat] = { x: clamp(msg.x), z: clamp(msg.z), sprint: msg.sprint === true, post: msg.post === true, at: now };
      if (msg.type === 'press' && allowed.has(msg.action)) game.press(msg.action, seat);
      if (msg.type === 'release' && msg.action === 'shoot') game.release('shoot', seat);
      if (msg.type === 'cancel') game.setCharge(seat, null);
    });
    ws.on('close', () => {
      clearTimeout(authTimer); sockets.delete(ws);
      if (seat >= 0 && seats[seat]?.ws === ws) {
        seats[seat] = null;
        if (game) {
          if (!finished) {
            broadcast({ type: 'closed', reason: '对手已离开比赛' });
            seats.forEach(s => s?.ws.close(1000, 'opponent left'));
            game = null; finished = false;
          } else broadcast({ type: 'opponentLeft' });
        } else broadcast({ type:'waiting', joined:seats.filter(Boolean).length, required:slots.length });
      }
    });
  });
  await new Promise((resolve, reject) => { http.once('error', reject); http.listen(port, host, resolve); });
  let last = performance.now(), accumulator = 0;
  timer = setInterval(() => {
    const now = performance.now(); accumulator += Math.min(0.1, (now - last)/1000); last = now;
    if (!game || finished) { accumulator = 0; return; }
    while (accumulator >= 1/60 && !game.ended) {
      const current = inputs.map(i => !i || Date.now() - i.at > 300 ? {} : i);
      game.step(1/60, current); accumulator -= 1/60; tick++;
      pending.push(...game.drainEvents());
      if (tick % 3 === 0 || game.ended) { broadcast({ type: 'state', state: snapshot(), events: pending.splice(0) }); }
    }
    if (game.ended) finished = true;
  }, 8);
  const cleanup = setInterval(() => { const now = Date.now(); for (const [ip, a] of attempts) if (a.until < now) attempts.delete(ip); }, 60000);
  return { key, port: http.address().port, addresses: lanAddresses(),
    async close() {
      if (closed) return; closed = true; clearInterval(timer); clearInterval(cleanup);
      for (const ws of sockets) ws.terminate();
      await new Promise(resolve => wss.close(resolve));
      await new Promise(resolve => http.close(resolve));
    } };
}
