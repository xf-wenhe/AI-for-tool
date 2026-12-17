import { ROLE_ORDER, LINEUP, roleFor } from './roster.js';
import { VENUES } from './venues.js';
export const ARENA_PROTOCOL = 4;
export const COURT = { halfX: 14, halfZ: 7.5, hoopX: 12.45, rimY: 3.05, clearX: 5.45 };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist2 = (a, b) => (a.x-b.x)**2 + (a.z-b.z)**2;
const dist = (a, b) => Math.sqrt(dist2(a,b));
const sign = team => team === 0 ? 1 : -1;
const norm = (x, z) => { const n = Math.sqrt(x*x+z*z); return n > 0.001 ? [x / n, z / n] : [0, 0]; };
const HOOPS = [Object.freeze({x:COURT.hoopX,z:0}), Object.freeze({x:-COURT.hoopX,z:0})];

export function steerVelocity(p, x, z, dt, boosted = false) {
  if (dt <= 0) return;
  if (p.vx*p.vx+p.vz*p.vz < .0025 && (x || z)) { p.vx=x*.55; p.vz=z*.55; }
  const dx=x-p.vx, dz=z-p.vz, squared=dx*dx+dz*dz;
  const limit=(x || z ? boosted ? 90 : 55 : 75)*dt;
  if (squared <= limit*limit) { p.vx=x; p.vz=z; }
  else { const scale=limit/Math.sqrt(squared); p.vx+=dx*scale; p.vz+=dz*scale; }
}
export function turnToward(angle, target, dt) {
  let delta=target-angle;
  if (delta > Math.PI) delta-=Math.PI*2;
  else if (delta < -Math.PI) delta+=Math.PI*2;
  let next=angle+clamp(delta,-20*dt,20*dt);
  if (next > Math.PI) next-=Math.PI*2;
  else if (next < -Math.PI) next+=Math.PI*2;
  return next;
}

// Shared by the simulation and local prediction.
export function placeHeldBall(ball, p, charging = false) {
  const s = Math.sin(p.angle), c = Math.cos(p.angle);
  const held = charging !== false && charging != null;
  const side = held ? 0 : .32 * (p.handBlend ?? 1);
  const forward = held ? .32 : p.posting ? .15 : .35;
  ball.x = p.x + s * forward + c * side;
  ball.z = p.z + c * forward - s * side;
  const lift = .48 * Math.sin(Math.max(0,Math.min(.55,p.jump || 0)) / .55 * Math.PI);
  ball.y = held ? 1.25 + Math.min(.7, (typeof charging === 'number' ? charging : 0) * .95) + lift
    : .28 + Math.abs(Math.sin(p.dribblePhase ?? Math.PI / 2)) * (p.posting ? .65 : .9);
}

export class Game {
  constructor({ mode = 'match', teamSize = 3, court = 'full', venue = 'dusk', role = 'guard', role2 = 'wing', number = 7, color = 0, local = false, humanIds = null, difficulty = 'normal', duration = 180, random = Math.random } = {}) {
    this.mode = mode; this.difficulty = difficulty; this.random = random;
    this.teamSize = mode === 'practice' ? 1 : clamp(Math.round(teamSize) || 3, 1, 3);
    this.court = court === 'street' ? 'street' : 'full'; this.role = role; this.role2 = role2; this.number = number; this.color = color;
    this.venue = Object.hasOwn(VENUES, venue) ? venue : 'dusk';
    this.local = !!local && this.teamSize === 1 && mode !== 'practice';
    this.humanIds = humanIds ? new Set(humanIds) : null;
    this.duration = duration; this.reset();
  }
  reset() {
    this.time = 0; this.remaining = this.duration; this.score = [0, 0]; this.ended = false;
    this.shotClock = 24; this.possessionTeam = 0; this.control = 0; this.events = []; this.charge = null; this.charge2 = null;
    this.charges = Array(this.teamSize * 2).fill(null);
    this.teamStats = Array.from({ length: 2 }, () => ({ attempts: 0, made: 0, assists: 0, steals: 0, blocks: 0, rebounds: 0 }));
    this.stats = this.teamStats[0];
    this.cleared = true; this.assistCandidate = null;
    this.matchups = []; this.markingOwner = null; this.markingTimer = 0;
    const street = this.court === 'street';
    const home = street ? [[4.7, 0], [3.7, -4], [3.7, 4]] : [[-5, 0], [-7, -4], [-7, 4]];
    const away = street ? [[8, 0], [8.5, -3.7], [8.5, 3.7]] : [[3, 0], [5, -4], [5, 4]];
    const positions = this.mode === 'practice' ? [home[0]] : [...home.slice(0, this.teamSize), ...away.slice(0, this.teamSize)];
    this.players = positions.map(([x, z], id) => {
      const team = id < this.teamSize ? 0 : 1, slot = id % this.teamSize;
      const selected = ROLE_ORDER.includes(this.role) ? this.role : 'guard';
      const homeRoles = [selected, ...LINEUP.filter(r => r !== selected)].slice(0, this.teamSize);
      const role = team === 0 ? homeRoles[slot] : this.teamSize === 1 && ROLE_ORDER.includes(this.role2) ? this.role2 : LINEUP[slot];
      return {
      id, team, slot, role, color: team === 0 ? this.color : 0, number: team === 0 && slot === 0 ? this.number : [7, 3, 11][slot], x, z, angle: team === 0 ? Math.PI / 2 : -Math.PI / 2,
      vx: 0, vz: 0, stamina: 1, jump: 0, action: '', actionTime: 0, cooldown: 0,
      evade: 0, stumble: 0, posting: false, guarding: false, doubleClutch: 0, screenHit: false, impulse: 0, impulseX: 0, impulseZ: 0, aiPostTime: 0, aiTimer: 0.4 + id * 0.23, speed: 0,
      hand: 1, handBlend: 1, dribblePhase: Math.PI / 2,
      gaitPhase: id * 1.7, gaitForward: 0, gaitSide: 0, gaitStrength: 0,
    }; });
    this.owner = 0; this.lastOwner = 0; this.flight = null; this.free = null; this.practiceReturn = null; this.lock = 0;
    this.ball = { x: -5, y: 1, z: 0 }; this.syncBall();
    this.emit('start', '比赛开始');
  }
  emit(type, text, extra = {}) { this.events.push({ type, text, ...extra }); }
  drainEvents() { return this.events.splice(0); }
  direction(team) { return this.court === 'street' ? 1 : sign(team); }
  hoop(team) { return HOOPS[this.court === 'street' ? 0 : team]; }
  nearestOpponent(p, target = p) {
    let nearest = null, best = Infinity;
    for (const q of this.players) if (q.team !== p.team) {
      const d = dist2(q, target);
      if (d < best) { best = d; nearest = q; }
    }
    return nearest;
  }
  player() { return this.players[this.control]; }
  getCharge(id) { return this.humanIds ? this.charges[id] : id === this.control ? this.charge : this.local && id === 1 ? this.charge2 : null; }
  setCharge(id, value) {
    if (this.humanIds) this.charges[id] = value;
    else if (id === this.control) this.charge = value;
    else if (this.local && id === 1) this.charge2 = value;
  }
  action(p, name, duration = 0.45) { p.action = name; p.actionTime = duration; p.actionDuration = duration; }
  switchPlayer() {
    if (this.mode === 'practice' || this.teamSize === 1) return;
    if (this.owner !== null && this.players[this.owner].team === 0 && this.owner !== this.control) this.control = this.owner;
    else {
      const target = this.owner !== null ? this.players[this.owner] : this.ball;
      const candidates = this.players.filter(p => p.team === 0 && p.id !== this.control);
      candidates.sort((a, b) => dist(a, target) - dist(b, target));
      this.control = candidates[0].id;
    }
    this.charge = null;
  }
  press(key, who = this.control) {
    if (this.ended || this.lock > 0) return;
    const p = this.players[who]; if (!p || p.stumble > 0) return;
    if (key === 'switch' && who === this.control && !this.humanIds) { this.switchPlayer(); return; }
    if (key === 'shoot') {
      if (this.owner === p.id && this.getCharge(who) === null) this.setCharge(who, 0);
      else if (this.owner !== p.id && p.cooldown <= 0) this.block(p);
    }
    if (key === 'pass') {
      if (this.owner === p.id) this.pass(p);
      else this.steal(p);
    }
    if (key === 'skill' && this.owner === p.id && p.cooldown <= 0) {
      if (p.stamina > 0.12) {
        p.evade = 0.55; p.stamina = Math.max(0, p.stamina - 0.12); p.cooldown = 0.8;
        p.hand = -p.hand;
        this.action(p, p.posting ? 'spin' : 'cross', 0.55);
        if (p.posting) { const h = this.hoop(p.team), [x,z] = norm(h.x-p.x,h.z-p.z); p.impulse = 0.24; p.impulseX = x; p.impulseZ = z; }
        this.emit('skill', p.posting ? '转身突破' : '变向突破', { team:p.team, x:p.x, z:p.z });
      }
    }
    if (key === 'screen' && this.owner !== null && this.players[this.owner].team === p.team && this.owner !== p.id && p.cooldown <= 0) {
      p.screenHit = false; p.cooldown = 1.8; this.action(p, 'screen', 1.2); this.emit('info', '掩护就位');
    }
    if (key === 'alley' && this.owner === p.id && p.cooldown <= 0) this.lob(p);
    if (key === 'fake' && this.owner === p.id && this.getCharge(who) !== null && this.getCharge(who) >= 0.3 && !p.doubleClutch) {
      this.setCharge(who, 0.35); p.doubleClutch = 1.6; this.action(p, 'fake', 0.32);
      this.emit('skill', '拉杆准备', { team:p.team, x:p.x, z:p.z }); return;
    }
    if (key === 'fake' && this.owner === p.id && p.cooldown <= 0 && this.getCharge(who) === null) {
      this.action(p, 'fake', 0.38); p.cooldown = 0.45; this.emit('fake', '投篮假动作');
    }
    if (key === 'stepback' && this.owner === p.id && p.cooldown <= 0 && p.stamina > 0.2) {
      const h = this.hoop(p.team), [dx, dz] = norm(p.x - h.x, p.z - h.z);
      p.impulse = 0.28; p.impulseX = dx; p.impulseZ = dz; p.stamina -= 0.16; p.cooldown = 0.65;
      this.action(p, 'stepback', 0.35); this.emit('skill', '后撤步', { team:p.team, x:p.x, z:p.z });
    }
    if (key === 'finish' && this.owner === p.id && p.cooldown <= 0 && dist(p, this.hoop(p.team)) < 3.5 && p.stamina > 0.18) {
      this.shoot(p, 0.68, p.role === 'big' || p.stamina > 0.55 ? 'dunk' : 'layup');
    } else if (key === 'finish' && this.owner === p.id && dist(p, this.hoop(p.team)) >= 3.5) this.emit('info', '靠近篮筐后终结');
  }
  release(key, who = this.control) {
    if (key === 'shoot' && this.getCharge(who) !== null) {
      const value = this.getCharge(who); this.setCharge(who, null);
      if (!this.ended && this.owner === who && this.lock <= 0) {
        const p = this.players[who]; this.shoot(p, value, p.doubleClutch > 0 ? 'double' : p.posting ? 'fade' : false, true); p.doubleClutch = 0;
      }
    }
  }
  cancelCharge(who) {
    if (who !== undefined) { this.setCharge(who, null); return; }
    this.charge = null; this.charge2 = null; this.charges.fill(null);
  }
  pass(p) {
    if (p.cooldown > 0) return;
    const mates = this.players.filter(q => q.team === p.team && q.id !== p.id);
    if (!mates.length) { this.emit('info', '没有队友可传球'); return; }
    const attack = this.direction(p.team);
    const value = q => {
      const opponent = this.nearestOpponent(q);
      return q.x * attack - dist(q,p)*.35 + (opponent ? Math.min(4,dist(q,opponent))*.65 : 0);
    };
    mates.sort((a,b) => value(b)-value(a));
    const target = mates[0];
    const duration = Math.max(.25,dist(p,target)/13), lead = Math.min(.35,duration*.45);
    this.launch(p, { x:clamp(target.x+target.vx*lead,this.court==='street'?0:-13.5,13.5), y:1.15,
      z:clamp(target.z+target.vz*lead,-7,7) }, 'pass', duration, { target:target.id, passer:p.id });
    if (p.id === this.control && !this.humanIds) this.control = target.id;
    this.cancelCharge(); p.cooldown = 0.45; this.action(p, 'pass'); this.emit('pass', '传球', { team:p.team, x:p.x, z:p.z });
  }
  lob(p) {
    const hoop = this.hoop(p.team);
    const target = this.players.filter(q => q.team === p.team && q.id !== p.id && dist(q, hoop) < 5)
      .sort((a,b) => dist(a,hoop)-dist(b,hoop))[0];
    if (!target) { this.emit('info', '需要队友靠近篮筐'); return; }
    this.launch(p, { x: target.x, y: 2.7, z: target.z }, 'lob', Math.max(0.4, dist(p,target)/12), { target: target.id, passer: p.id });
    this.flight.arc = 1.1; p.cooldown = 0.65; this.action(p, 'pass'); this.cancelCharge();
    if (p.id === this.control && !this.humanIds) this.control = target.id;
    this.emit('pass', '空接传球', { team:p.team, x:p.x, z:p.z });
  }
  shoot(p, charge, dunk = false, charged = false) {
    if (this.owner !== p.id) return;
    if (this.court === 'street' && !this.cleared && this.mode !== 'practice') { this.emit('info', '先运出三分线'); return; }
    const hoop = this.hoop(p.team), d = dist(p, hoop);
    const defenders = this.players.filter(q => q.team !== p.team);
    const nearest = Math.min(20, ...defenders.map(q => Math.max(0, dist(p, q) - (q.guarding ? 0.35 : 0))));
    const timing = clamp(1 - Math.abs(charge - 0.68) * 2.2, 0, 1);
    const role = roleFor(p.role), defense = defenders.length ? roleFor([...defenders].sort((a,b) => dist(a,p)-dist(b,p))[0].role).defense : 0;
    const bonus = d >= 6.75 ? role.long : role.mid;
    const double = dunk === 'double', fade = dunk === 'fade', finish = dunk && !double && !fade;
    const biting = defenders.some(q => q.jump > 0 && dist(q,p) < 2.5);
    const chance = finish ? clamp((dunk === 'layup' ? 0.92 : 0.96) + role.finish - Math.max(0, 1.4 - nearest) * (0.13 + defense), 0.45, 0.99)
      : clamp(0.91 + bonus - Math.max(0, d - 3) * 0.055 - Math.max(0, 2.1 - nearest) * (0.19 + defense * 0.3) - (1 - timing) * 0.64 + (double ? biting ? 0.13 : -0.04 : fade ? 0.035 : 0), 0.06, 0.97);
    const made = this.random() < chance;
    const offset = made ? 0 : (this.random() < 0.5 ? -1 : 1) * (0.55 + this.random() * 0.8);
    const target = { x: hoop.x, y: COURT.rimY, z: offset };
    const points = finish || d < 6.75 ? 2 : 3;
    this.teamStats[p.team].attempts++;
    p.angle = Math.atan2(hoop.x - p.x, hoop.z - p.z);
    const assist = this.assistCandidate && this.assistCandidate.to === p.id && this.time - this.assistCandidate.time < 4 ? this.assistCandidate.from : null;
    this.launch(p, target, 'shot', finish ? 0.38 : clamp(0.65 + d * 0.035, 0.7, 1.25), { team:p.team, made, points, shooter:p.id, assist, origin:{x:p.x,z:p.z} });
    const lift = charged && !double ? .48 * Math.sin(Math.max(0,Math.min(.55,p.jump)) / .55 * Math.PI) : 0;
    this.flight.start.x = p.x + Math.sin(p.angle) * .32;
    this.flight.start.z = p.z + Math.cos(p.angle) * .32;
    this.flight.start.y = finish ? 2.35 : 2.12 + lift * .8;
    Object.assign(this.ball, this.flight.start);
    this.flight.arc = finish ? 0.35 : 1.15 + d * 0.09;
    if (double) this.flight.delay = 0.2;
    p.posting = false; p.guarding = false;
    if (double) p.jump = .75; else if (!charged || charge < .4) p.jump = .55;
    this.action(p, double ? 'double' : fade ? 'fade' : dunk === 'alley' ? 'alley' : dunk === 'layup' ? 'layup' : dunk ? 'dunk' : 'shoot', double ? 0.85 : 0.65); p.cooldown = 0.7;
    if (finish) p.stamina = Math.max(0, p.stamina - 0.15);
    this.cancelCharge();
    this.emit('shot', double ? '拉杆出手' : fade ? '后仰投篮' : dunk === 'alley' ? '空接' : dunk === 'layup' ? '上篮' : dunk ? '扣篮' : timing > 0.88 ? '完美出手' : '投篮', {
      shooter:p.id, team:p.team, x:p.x, z:p.z, distance:d, release:finish ? 'finish' : charge < .62 ? 'early' : charge > .74 ? 'late' : 'perfect',
      contest:nearest < 1.5 ? 'heavy' : nearest < 2.6 ? 'light' : 'open'
    });
  }
  launch(p, target, type, duration, extra = {}) {
    this.syncBall();
    this.flight = { type, start: { ...this.ball }, end: target, elapsed: 0, duration, arc: 0.35, ...extra };
    this.lastOwner = p.id; this.owner = null; this.free = null;
  }
  steal(p) {
    if (p.cooldown > 0) return;
    if (this.owner === null) {
      const f = this.flight;
      if (f?.type !== 'pass' || this.players[f.passer].team === p.team || dist(p,this.ball) > 1.1*roleFor(p.role).reach) return;
      p.cooldown = .9; this.action(p,'steal');
      f.tried ??= []; if (f.tried.includes(p.id)) return;
      f.tried.push(p.id);
      if (!this.interceptPass(p, .75 + roleFor(p.role).defense)) this.emit('info','拦截未果');
      return;
    }
    const other = this.players[this.owner];
    if (other.team === p.team) return;
    if (other.evade > 0 && dist(p, other) < 1.9 * roleFor(p.role).reach) {
      p.stumble = 0.65; p.cooldown = 1; this.action(p, 'stumble', 0.65);
      this.emit('ankle', '晃开防守', { team: other.team, x: p.x, z: p.z }); return;
    }
    p.cooldown = 0.9; this.action(p, 'steal');
    const stealChance = other.posting ? 0.24 : 0.70 + roleFor(p.role).defense;
    if (dist(p, other) < 1.8 * roleFor(p.role).reach && (other.evade <= 0) && this.random() < stealChance) {
      this.teamStats[p.team].steals++;
      this.giveBall(p); this.emit('steal', '抢断成功', { team: p.team, x: p.x, z: p.z });
    } else this.emit('info', '抢断未果');
  }
  interceptPass(p, chance) {
    if (this.random() >= clamp(chance,0,1)) return false;
    this.teamStats[p.team].steals++; this.giveBall(p); this.syncBall();
    this.emit('steal','截断传球',{team:p.team,x:p.x,z:p.z}); return true;
  }
  block(p) {
    p.cooldown = 0.85; p.jump = 0.5; this.action(p, 'block', 0.5);
    const f = this.flight;
    if (f?.type === 'shot' && f.team !== p.team && f.elapsed / f.duration < 0.65 && Math.hypot(p.x - this.ball.x, p.z - this.ball.z) < 1.7 && this.ball.y < 3.5) {
      this.deflect(p, f);
    }
  }
  deflect(p, f) {
    this.flight = null; this.free = { vx: -this.direction(f.team) * 3, vz: (this.random() - 0.5) * 3, vy: 2, age: 0 };
    this.teamStats[p.team].blocks++;
    this.emit('block', '封盖', { team: p.team, x: p.x, z: p.z });
  }
  giveBall(p, resetClock = false) {
    for (const q of this.players) q.aiPostTime = 0;
    const change = this.possessionTeam !== p.team;
    if (change || resetClock) this.assistCandidate = null;
    this.owner = p.id; this.lastOwner = p.id; this.flight = null; this.free = null; this.practiceReturn = null;
    p.dribblePhase = Math.PI / 2;
    if (resetClock || this.possessionTeam !== p.team) this.shotClock = 24;
    this.possessionTeam = p.team;
    if (this.court === 'street' && this.mode !== 'practice' && change) this.cleared = false;
    if (p.team === 0 && !this.humanIds) this.control = p.id;
    this.cancelCharge();
  }
  inbound(team) {
    const p = this.players.find(q => q.team === team);
    if (!p) return;
    if (this.court === 'street') {
      this.players.filter(q => q.team === team).forEach((q, i) => { q.x = i === 0 ? 4.7 : 3.8; q.z = i === 0 ? 0 : i === 1 ? -4 : 4; });
      this.players.filter(q => q.team !== team).forEach((q, i) => { q.x = i === 0 ? 8 : 8.5; q.z = i === 0 ? 0 : i === 1 ? -3.7 : 3.7; });
      p.angle = Math.PI / 2; this.giveBall(p, true); this.cleared = true; this.lock = 0.8; return;
    }
    p.x = -sign(team) * 11; p.z = 0; p.angle = sign(team) * Math.PI / 2;
    this.giveBall(p, true); this.lock = 0.8;
  }
  syncBall() {
    if (this.owner === null) return;
    const p = this.players[this.owner];
    placeHeldBall(this.ball, p, this.getCharge(p.id));
  }
  move(p, dx, dz, sprint, dt, post = false) {
    p.posting = !!post && this.owner === p.id && p.stumble <= 0;
    p.guarding = !!post && !p.posting && p.stumble <= 0 && (this.owner === null || this.players[this.owner].team !== p.team);
    if (p.action === 'screen' && p.actionTime > 0) { p.vx = p.vz = p.speed = 0; return; }
    const magnitude2 = dx*dx + dz*dz; if (magnitude2 > 1) { const inv=1/Math.sqrt(magnitude2); dx*=inv; dz*=inv; }
    const boosted = p.evade > 0;
    const fast = sprint && !p.posting && !p.guarding && p.stumble <= 0 && p.stamina > 0.02 && (dx !== 0 || dz !== 0);
    if (p.impulse > 0) { dx = p.impulseX; dz = p.impulseZ; p.impulse = Math.max(0, p.impulse - dt); }
    const speed = (p.stumble > 0 ? 0.6 : p.impulse > 0 ? 7 : p.posting ? 1.8 : p.guarding ? 2.9 : boosted ? 7.5 : fast ? 5.8 : 3.7) * roleFor(p.role).speed;
    p.stamina = clamp(p.stamina + (fast ? -0.22 : 0.13) * dt, 0, 1);
    steerVelocity(p, dx*speed, dz*speed, dt, boosted || p.impulse > 0);
    const oldX = p.x, oldZ = p.z;
    p.x = clamp(p.x + p.vx * dt, this.court === 'street' ? 0 : -13.5, 13.5); p.z = clamp(p.z + p.vz * dt, -7, 7);
    if (Math.abs(p.x-oldX) < .000001 && p.vx) p.vx=0;
    if (Math.abs(p.z-oldZ) < .000001 && p.vz) p.vz=0;
    p.speed = Math.sqrt(p.vx*p.vx+p.vz*p.vz);
    let facing = p.angle;
    if (p.posting) facing = Math.atan2(-this.direction(p.team), 0);
    else if (p.guarding) { const target = this.owner === null ? this.ball : this.players[this.owner]; facing = Math.atan2(target.x-p.x, target.z-p.z); }
    else if (dx*dx+dz*dz > .01) facing = Math.atan2(dx, dz);
    p.angle = turnToward(p.angle,facing,dt);
    const mx = p.x - oldX, mz = p.z - oldZ, distance = Math.sqrt(mx*mx+mz*mz);
    if (distance > 0.00001) {
      const s = Math.sin(p.angle), c = Math.cos(p.angle);
      p.gaitPhase = (p.gaitPhase + distance * Math.PI * 2 / (1.65 + Math.min(.8, p.speed * .12))) % (Math.PI * 2);
      p.gaitForward = (mx*s + mz*c) / distance;
      p.gaitSide = (mx*c - mz*s) / distance;
      p.gaitStrength = Math.min(1, distance / Math.max(dt, .00001) / 3.5);
    }
  }
  updateMatchups(dt) {
    this.markingTimer -= dt;
    if (this.owner === null) { this.markingOwner = null; this.matchups = []; return; }
    if (this.markingOwner === this.owner && this.markingTimer > 0) return;
    const owner = this.players[this.owner], attackers = this.players.filter(p => p.team === owner.team);
    const defenders = this.players.filter(p => p.team !== owner.team), goal = this.hoop(owner.team);
    const points = attackers.map(p => {
      const [x,z] = norm(goal.x-p.x, goal.z-p.z), gap = p.id === owner.id ? 1.05 : 1.6;
      return { x:p.x+x*gap, z:p.z+z*gap };
    });
    const previous = this.markingOwner === owner.id ? this.matchups : [];
    let best = Infinity, assignment = [];
    const visit = (i, used, cost, chosen) => {
      if (cost >= best) return;
      if (i === defenders.length) { best = cost; assignment = [...chosen]; return; }
      const d = defenders[i];
      for (let j=0;j<attackers.length;j++) if (!(used & (1<<j))) {
        const a = attackers[j], penalty = previous[d.id] != null && previous[d.id] !== a.id ? 2 : 0;
        visit(i+1, used | (1<<j), cost + dist2(d,points[j]) * (a.id === owner.id ? 1.7 : 1) + penalty, [...chosen,a.id]);
      }
    };
    visit(0,0,0,[]);
    this.matchups = []; defenders.forEach((d,i) => { this.matchups[d.id] = assignment[i]; });
    this.markingOwner = this.owner; this.markingTimer = .25;
  }
  ai(p, dt) {
    const owner = this.owner === null ? null : this.players[this.owner];
    const attack = this.direction(p.team), hoop = this.hoop(p.team);
    p.aiTimer -= dt;
    let tx = p.x, tz = p.z, sprint = false, guard = false;
    if (!owner) {
      const landing = this.flight?.end || this.ball;
      tx = landing.x; tz = landing.z;
      if (this.flight?.type === 'pass' && this.players[this.flight.passer].team !== p.team) {
        const f=this.flight, dx=f.end.x-f.start.x, dz=f.end.z-f.start.z, length=dx*dx+dz*dz;
        const progress=clamp(f.elapsed/f.duration,0,1);
        const lane=clamp(length ? ((p.x-f.start.x)*dx+(p.z-f.start.z)*dz)/length : 1, Math.min(1,progress+.08), 1);
        tx=f.start.x+dx*lane; tz=f.start.z+dz*lane;
      }
      if (this.flight?.type === 'shot') {
        tx -= attack * (0.8 + p.slot * 0.45); tz += (p.slot - 1) * 1.05;
      }
      sprint = true;
      if (this.flight?.type === 'shot' && this.flight.team !== p.team && p.cooldown <= 0 && p.aiTimer <= 0) {
        p.aiTimer = 0.5;
        if (Math.hypot(p.x - this.ball.x, p.z - this.ball.z) < 1.5 && this.ball.y < 3.5 && this.random() < 0.35) this.block(p);
      }
    }
    else if (owner.id === p.id) {
      tx = hoop.x - attack * 1.4; tz = (p.slot - 1) * 1.2;
      sprint = dist(p, hoop) > 5;
      if (p.aiPostTime > 0) {
        p.aiPostTime -= dt;
        if (p.aiPostTime <= 0) { this.shoot(p, 0.68, dist(p,hoop) < 2.2 ? 'layup' : 'fade'); return; }
        this.move(p, hoop.x-p.x, hoop.z-p.z, false, dt, true); return;
      }
      if (this.court === 'street' && !this.cleared && this.mode !== 'practice') {
        tx = 4.6; tz = p.z * 0.75;
        this.move(p, tx - p.x, tz - p.z, true, dt); return;
      }
      if (p.aiTimer <= 0) {
        p.aiTimer = 0.45 + this.random() * 0.55;
        const range = (this.difficulty === 'hard' ? 8 : this.difficulty === 'easy' ? 4.5 : 6.5) + roleFor(p.role).long * 14;
        const opponent = this.nearestOpponent(p), pressure = opponent ? dist(p, opponent) : Infinity;
        const basketDistance = dist(p,hoop);
        if (pressure < 2.2 && dist(p,hoop) < 5.5 && p.cooldown <= 0 && this.random() < (['big','pf'].includes(p.role) ? 0.55 : 0.12)) {
          p.aiPostTime = 0.55 + this.random()*0.6; this.move(p,hoop.x-p.x,hoop.z-p.z,false,dt,true); return;
        }
        if (pressure < 1.8 && this.teamSize > 1 && p.cooldown <= 0 && this.random() < 0.38) { this.pass(p); return; }
        else if (pressure < 1.7 && p.cooldown <= 0 && this.random() < 0.3) { this.action(p, 'fake', 0.38); p.cooldown = 0.55; }
        else if (p.cooldown <= 0 && (basketDistance < range || this.shotClock < 2.5)) {
          const take = basketDistance < 2.5 || pressure > 2.5 || this.shotClock < 2.5 || this.random() < (this.difficulty === 'hard' ? .18 : .35);
          if (take) {
            const charge = this.difficulty === 'hard' ? .65 + this.random()*.06 : .58 + this.random()*.19;
            this.shoot(p,charge,basketDistance < 2.5 ? 'layup' : false); return;
          }
        }
      }
    } else if (owner.team === p.team) {
      const lane = p.slot === 1 ? -1 : 1;
      tx = clamp(owner.x + attack * 2.7, -11, 11); tz = lane * 4.7;
      if (p.cooldown <= 0 && p.aiTimer <= 0) {
        const defender = this.nearestOpponent(p, owner);
        if (defender && dist2(p,defender) < 1.25**2 && dist2(defender,owner) < 2.2**2) {
          this.press('screen', p.id); p.aiTimer = 1.5;
        }
      }
    } else {
      if (this.markingOwner !== this.owner) this.updateMatchups(0);
      const marked = this.players[this.matchups[p.id]] || owner, goal = this.hoop(owner.team);
      const [gx,gz] = norm(goal.x-marked.x, goal.z-marked.z), gap = marked.id === owner.id ? 1.05 : 1.6;
      tx = marked.x + gx * gap; tz = marked.z + gz * gap;
      sprint = dist(p, { x: tx, z: tz }) > 4;
      guard = !sprint;
      if (p.aiTimer <= 0) {
        p.aiTimer = 0.7 + this.random() * 0.8;
        if (dist(p, owner) < 1.7 && this.random() < (this.difficulty === 'hard' ? 0.7 : 0.35)) this.steal(p);
      }
      if (this.owner !== owner.id) return;
      if (owner.action === 'fake' && p.cooldown <= 0 && dist(p, owner) < 2.1 && this.random() < 0.025) this.block(p);
    }
    const moving = (tx-p.x)**2 + (tz-p.z)**2 > 0.25;
    this.move(p, moving ? tx - p.x : 0, moving ? tz - p.z : 0, sprint, dt, guard);
    if (owner && owner.team !== p.team && dist(p, owner) < 0.7 && p.speed === 0) p.angle = Math.atan2(owner.x - p.x, owner.z - p.z);
  }
  updateBall(dt) {
    if (this.owner !== null) { this.syncBall(); return; }
    if (this.flight) {
      const f = this.flight; f.elapsed += dt;
      const t = clamp((f.elapsed - (f.delay || 0)) / f.duration, 0, 1);
      const oldX = this.ball.x, oldZ = this.ball.z;
      this.ball.x = f.start.x + (f.end.x-f.start.x)*t;
      this.ball.y = f.start.y + (f.end.y-f.start.y)*t;
      this.ball.z = f.start.z + (f.end.z-f.start.z)*t;
      this.ball.y += Math.sin(t * Math.PI) * f.arc;
      if (f.type === 'pass' && t > .04 && t < .96) {
        const team = this.players[f.passer].team, dx = this.ball.x-oldX, dz = this.ball.z-oldZ, length = dx*dx+dz*dz;
        for (const p of this.players) if (p.team !== team) {
          const human = this.humanIds ? this.humanIds.has(p.id) : p.id === this.control || (this.local && p.id === 1);
          if (human && !p.guarding && p.action !== 'steal') continue;
          const u = length ? clamp(((p.x-oldX)*dx+(p.z-oldZ)*dz)/length,0,1) : 0;
          if (dist(p,{x:oldX+u*dx,z:oldZ+u*dz}) > .62*roleFor(p.role).reach) continue;
          f.tried ??= []; if (f.tried.includes(p.id)) continue;
          f.tried.push(p.id);
          if (this.interceptPass(p,.22+roleFor(p.role).defense+(p.guarding?.12:0))) return;
        }
      }
      if (f.type === 'shot' && t < 0.7 && this.ball.y < 3.6) {
        const defender = this.players.find(p => p.team !== f.team && p.jump > 0.15 && p.action === 'block' && dist(p, this.ball) < 1.05 * roleFor(p.role).reach);
        if (defender) { this.deflect(defender, f); return; }
      }
      if (t < 1) return;
      this.flight = null;
      if (f.type === 'lob') {
        const target = this.players[f.target];
        if (dist(target, this.ball) < 2.5) {
          const defender = this.players.find(q => q.team !== target.team && dist(q,target) < 1.1);
          if (defender && this.random() < 0.55) {
            this.teamStats[defender.team].steals++; this.giveBall(defender); this.emit('steal', '空接被断');
          } else {
            this.giveBall(target); this.assistCandidate = { from:f.passer, to:target.id, time:this.time }; this.shoot(target, 0.68, 'alley');
          }
        } else this.free = { vx: 0, vz: 0, vy: 0, age: 0 };
      } else if (f.type === 'pass') {
        const target = this.players[f.target];
        if (dist(target, this.ball) < 2.2) { this.giveBall(target); this.assistCandidate = { from: f.passer, to: target.id, time: this.time }; }
        else this.free = { vx: 0, vz: 0, vy: 0, age: 0 };
      } else if (f.made) {
        this.score[f.team] += f.points;
        this.teamStats[f.team].made++;
        if (f.assist !== null) this.teamStats[f.team].assists++;
        this.emit('score', `${f.points} 分命中`, { team:f.team, x:f.end.x, z:f.end.z });
        if (this.mode === 'practice') {
          const p = this.players[0]; p.x = f.origin.x; p.z = f.origin.z;
          p.vx = p.vz = p.speed = 0;
          this.giveBall(p, true); this.lock = 0.3;
        }
        else this.inbound(1 - f.team);
      } else {
        this.free = { vx: -this.direction(f.team) * (1.5 + this.random() * 2), vz: (this.random() - 0.5) * 3, vy: 1.7, age: 0 };
        if (this.mode === 'practice') this.practiceReturn = { ...f.origin };
        this.emit('miss', '弹框', { x:f.end.x, z:f.end.z });
      }
    } else if (this.free) {
      const f = this.free; f.age += dt; f.vy -= 9.8 * dt;
      this.ball.x = clamp(this.ball.x + f.vx * dt, this.court === 'street' ? -0.2 : -13.7, 13.7);
      this.ball.z = clamp(this.ball.z + f.vz * dt, -7.2, 7.2);
      this.ball.y += f.vy * dt;
      if (this.ball.y < 0.22) {
        if (f.vy < -1.2) this.emit('bounce','',{ x:this.ball.x, z:this.ball.z });
        this.ball.y = 0.22; f.vy = Math.abs(f.vy) * 0.62; f.vx *= 0.85; f.vz *= 0.85;
      }
      const near = [...this.players].sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
      if (f.age > 0.18 && this.ball.y < 2.15 && dist(near, this.ball) < 1.05) {
        this.teamStats[near.team].rebounds++;
        this.giveBall(near, true); this.emit('rebound', '抢到篮板');
      } else if (this.practiceReturn && f.age >= 1) {
        const p = this.players[0], origin = this.practiceReturn;
        p.x = origin.x; p.z = origin.z; p.vx = p.vz = p.speed = 0;
        this.giveBall(p, true); this.lock = 0.3; this.syncBall();
      }
    }
  }
  step(dt, input = {}, second = {}) {
    if (this.ended) return;
    this.time += dt; this.lock = Math.max(0, this.lock - dt);
    if (this.mode !== 'practice') {
      this.remaining = Math.max(0, this.remaining - dt);
      if (this.remaining === 0) { this.ended = true; this.cancelCharge(); this.emit('end', '比赛结束'); return; }
    }
    if (this.humanIds) {
      for (let i=0;i<this.charges.length;i++) if (this.charges[i] !== null) this.charges[i] = Math.min(1.25, this.charges[i] + dt / 0.95);
    } else {
      if (this.charge !== null) this.charge = Math.min(1.25, this.charge + dt / 0.95);
      if (this.charge2 !== null) this.charge2 = Math.min(1.25, this.charge2 + dt / 0.95);
    }
    if (this.court === 'street' && !this.cleared && this.owner !== null && this.players[this.owner].x <= COURT.clearX) {
      this.cleared = true; this.emit('clear', '清球完成');
    }
    if ((this.owner !== null || ['pass','lob'].includes(this.flight?.type)) && this.lock <= 0 && this.mode !== 'practice') {
      this.shotClock -= dt;
      if (this.shotClock <= 0) { this.inbound(1 - this.possessionTeam); this.emit('turnover', '进攻超时'); }
    }
    this.updateMatchups(dt);
    for (const p of this.players) {
      p.gaitForward = p.gaitSide = p.gaitStrength = 0;
      p.cooldown = Math.max(0, p.cooldown - dt); p.evade = Math.max(0, p.evade - dt); p.stumble = Math.max(0, p.stumble - dt);
      p.jump = Math.max(0, p.jump - dt); p.actionTime = Math.max(0, p.actionTime - dt);
      const charge = this.getCharge(p.id);
      if (charge !== null && charge >= .4 && !p.doubleClutch) p.jump = Math.max(0, .55 - (charge - .4) * .95);
      if (p.actionTime === 0) p.action = '';
      if (this.lock > 0) { p.vx = p.vz = p.speed = 0; continue; }
      p.doubleClutch = Math.max(0, p.doubleClutch - dt);
      if (['shoot','dunk','layup','alley','double','fade'].includes(p.action) && p.actionTime > 0.25) {
        if (['dunk','layup','alley'].includes(p.action)) {
          const h = this.hoop(p.team), [dx,dz] = norm(h.x - p.x, h.z - p.z);
          if (dist(p, h) > 1.2) { p.x += dx * dt * 2.5; p.z += dz * dt * 2.5; }
        }
        if (p.action === 'fade') p.x = clamp(p.x - this.direction(p.team) * dt * 0.8, this.court === 'street' ? 0 : -13.5, 13.5);
        p.vx = p.vz = p.speed = 0; continue;
      }
      if (this.humanIds?.has(p.id)) {
        const command = input[p.id] || {}; this.move(p, command.x || 0, command.z || 0, !!command.sprint, dt, !!command.post);
      } else if (this.humanIds) this.ai(p, dt);
      else if (p.id === this.control) this.move(p, input.x || 0, input.z || 0, !!input.sprint, dt, !!input.post);
      else if (this.local && p.id === 1) this.move(p, second.x || 0, second.z || 0, !!second.sprint, dt, !!second.post);
      else this.ai(p, dt);
    }
    // Separate overlapping players gently to keep movement readable.
    for (let i = 0; i < this.players.length; i++) for (let j = i + 1; j < this.players.length; j++) {
      const a = this.players[i], b = this.players[j], d = dist(a, b);
      if (d < 0.95 && a.team !== b.team && this.owner !== null) {
        for (const [s, defender] of [[a,b],[b,a]]) {
          if (s.action === 'screen' && !s.screenHit && this.players[this.owner].team === s.team && defender.speed > 0.4 && defender.stumble <= 0) {
            s.screenHit = true; defender.stumble = 0.55; this.action(defender, 'stumble', 0.55);
            this.emit('screen', '掩护成功', { team: s.team, x: s.x, z: s.z });
          }
        }
      }
      if (d > 0.001 && d < 0.72) {
        const k = (0.72 - d) * 0.5 / d, dx = (a.x - b.x) * k, dz = (a.z - b.z) * k;
        const minX = this.court === 'street' ? 0 : -13.5;
        const weight = a.guarding && !b.guarding ? 0.4 : b.guarding && !a.guarding ? 1.6 : 1;
        a.x = clamp(a.x + dx*weight, minX, 13.5); a.z = clamp(a.z + dz*weight, -7, 7);
        b.x = clamp(b.x - dx*(2-weight), minX, 13.5); b.z = clamp(b.z - dz*(2-weight), -7, 7);
      }
    }
    if (this.owner !== null) {
      const p = this.players[this.owner];
      const turn = 2 * dt / .22;
      p.handBlend += clamp(p.hand - p.handBlend, -turn, turn);
      if (this.getCharge(p.id) === null) {
        const rate = 6 + Math.min(3, p.speed * .65);
        p.dribblePhase = (p.dribblePhase + dt * rate) % (Math.PI * 2);
      }
    }
    this.updateBall(dt);
  }
}
