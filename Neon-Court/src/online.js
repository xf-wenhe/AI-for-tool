import { COURT, placeHeldBall, ARENA_PROTOCOL, steerVelocity, turnToward } from './game.js';
import { roleFor } from './roster.js';

export class ArenaConnection {
  constructor({ address, key, profile, onMessage, onDisconnect }) {
    this.onMessage = onMessage; this.onDisconnect = onDisconnect; this.intentional = false;
    const url = new URL(/^[a-z]+:\/\//i.test(address) ? address : `ws://${address}`);
    if (!['ws:','wss:'].includes(url.protocol) || !url.hostname) throw new Error('地址格式无效');
    this.socket = new WebSocket(url.href); this.key = key; this.profile = profile;
    this.timeout = setTimeout(() => { if (this.socket.readyState === WebSocket.CONNECTING) this.socket.close(); }, 10000);
    this.socket.onopen = () => {
      clearTimeout(this.timeout); this.lastReceived=performance.now();
      this.send({ type:'hello', key, profile, protocol:ARENA_PROTOCOL });
      const ping = () => {
        const now=performance.now();
        if (now-this.lastReceived > 8000) {
          this.intentional=true; clearInterval(this.heartbeat); this.socket.close();
          this.onDisconnect('网络超时，请重新加入房间'); return;
        }
        this.send({type:'ping',at:now});
      };
      ping(); this.heartbeat=setInterval(ping,2000);
    };
    this.socket.onmessage = e => {
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      this.lastReceived=performance.now();
      if (msg.type === 'pong' && Number.isFinite(msg.at)) { this.latency=Math.max(0,Math.round(this.lastReceived-msg.at)); return; }
      if (msg.type === 'welcome') {
        if (msg.protocol !== ARENA_PROTOCOL) { this.close(); this.onDisconnect('联机版本不一致，请双方更新游戏'); return; }
        this.seat = msg.seat;
      }
      this.onMessage(msg);
    };
    this.socket.onerror = () => {};
    this.socket.onclose = e => {
      clearTimeout(this.timeout); clearInterval(this.heartbeat);
      if (!this.intentional) this.onDisconnect(e.reason === 'invalid room key' ? '房间码错误' : e.reason === 'room full' ? '房间已满' : e.reason === 'incompatible version' ? '联机版本不一致，请双方更新游戏' : '连接已断开，请检查地址与网络');
    };
  }
  send(message) { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  input(input) {
    const now = performance.now(); if (now - (this.lastInput || 0) < 33) return;
    this.lastInput = now; this.send({ type: 'input', ...input });
  }
  close() { this.intentional = true; clearTimeout(this.timeout); clearInterval(this.heartbeat); this.socket.close(); }
}

const angleMix = (a, b, t) => a + Math.atan2(Math.sin(b-a), Math.cos(b-a)) * t;
export class OnlineGame {
  constructor(state, seat, connection, clock = () => performance.now()) {
    this.online = true; this.local = false; this.mode = 'match'; this.control = seat; this.seat = seat;
    this.connection = connection; this.clock = clock; this.frames = []; this.events = [];
    this.charge = null; this.chargeStart = null; this.predictedFake = false; this.apply(state);
  }
  apply(state, events = []) {
    this.frames.push({ state, at: this.clock() }); if (this.frames.length > 8) this.frames.shift();
    const { charges, ...rest } = state;
    Object.assign(this, rest); this.charges = [...charges]; this.team = state.players[this.seat].team;
    if (state.owner !== this.seat || state.ended || state.lock > 0) this.clearPredictedCharge();
    this.charges[this.seat] = this.charge; this.charge2 = null;
    this.stats = state.teamStats[this.team]; this.events.push(...events);
  }
  update(now, input = null) {
    this.updateCharge(now);
    const target = now - 100, frames = this.frames;
    let a = frames[0], b = frames[frames.length-1];
    for (let i=1;i<frames.length;i++) if (frames[i].at >= target) { a = frames[i-1]; b = frames[i]; break; }
    const t = Math.max(0, Math.min(1, (target-a.at) / Math.max(1,b.at-a.at)));
    this.players = b.state.players.map((p,i) => {
      const q = a.state.players[i] || p;
      return { ...p, x: q.x+(p.x-q.x)*t, z: q.z+(p.z-q.z)*t, angle: angleMix(q.angle,p.angle,t),
        handBlend: q.handBlend+(p.handBlend-q.handBlend)*t, dribblePhase: angleMix(q.dribblePhase,p.dribblePhase,t),
        gaitPhase: angleMix(q.gaitPhase,p.gaitPhase,t), gaitForward: q.gaitForward+(p.gaitForward-q.gaitForward)*t,
        gaitSide: q.gaitSide+(p.gaitSide-q.gaitSide)*t, gaitStrength: q.gaitStrength+(p.gaitStrength-q.gaitStrength)*t };
    });
    this.ball = Object.fromEntries(['x','y','z'].map(k => [k, a.state.ball[k] + (b.state.ball[k]-a.state.ball[k])*t]));
    if (input && !this.ended) this.predictLocal(now,input,frames[frames.length-1]);
  }
  // Render the local player immediately. Server snapshots remain authoritative.
  predictLocal(now, input, latest) {
    const base=latest.state.players[this.seat];
    if (!this.prediction) this.prediction={x:base.x,z:base.z,angle:base.angle,vx:base.vx||0,vz:base.vz||0};
    const p=this.prediction, dt=Math.max(0,Math.min(.05,(now-(this.predictedAt ?? now))/1000));
    this.predictedAt=now;
    let dx=input.x || 0, dz=input.z || 0;
    const length=Math.sqrt(dx*dx+dz*dz); if (length>1) { dx/=length; dz/=length; }
    const posting=!!input.post && base.stumble<=0 && latest.state.owner === this.seat;
    const guarding=!!input.post && base.stumble<=0 && !posting && (latest.state.owner === null || latest.state.players[latest.state.owner]?.team !== base.team);
    const locked=latest.state.lock > 0 || (['shoot','dunk','layup','alley','double','fade'].includes(base.action) && base.actionTime > .25) || (base.action==='screen' && base.actionTime>0);
    const speed=(base.stumble>0 ? .6 : base.impulse>0 ? 7 : posting ? 1.8 : guarding ? 2.9 : base.evade>0 ? 7.5 : input.sprint && base.stamina>.02 ? 5.8 : 3.7)*roleFor(base.role).speed;
    if (base.impulse>0) { dx=base.impulseX; dz=base.impulseZ; }
    if (!locked) {
      steerVelocity(p,dx*speed,dz*speed,dt,base.evade>0 || base.impulse>0);
      p.x+=p.vx*dt; p.z+=p.vz*dt;
      let facing=p.angle;
      if (posting) facing=Math.atan2(-(this.court==='street' || base.team===0 ? 1 : -1),0);
      else if (guarding) {
        const target=latest.state.owner===null ? latest.state.ball : latest.state.players[latest.state.owner];
        facing=Math.atan2(target.x-p.x,target.z-p.z);
      } else if (length>.1) facing=Math.atan2(dx,dz);
      p.angle=turnToward(p.angle,facing,dt);
    } else { p.angle=base.angle; p.vx=p.vz=0; }
    const age=Math.max(0,Math.min(.1,(now-latest.at)/1000+.025));
    const tx=base.x+(base.vx||0)*age, tz=base.z+(base.vz||0)*age;
    const error=Math.hypot(tx-p.x,tz-p.z), correction=1-Math.exp(-8*dt);
    if (error>2) { p.x=tx; p.z=tz; p.angle=base.angle; p.vx=base.vx||0; p.vz=base.vz||0; }
    else { p.x+=(tx-p.x)*correction; p.z+=(tz-p.z)*correction; }
    p.x=Math.max(this.court==='street' ? 0 : -13.5,Math.min(13.5,p.x));
    p.z=Math.max(-7,Math.min(7,p.z));
    if (p.x===(this.court==='street' ? 0 : -13.5) && p.vx<0 || p.x===13.5 && p.vx>0) p.vx=0;
    if (p.z===-7 && p.vz<0 || p.z===7 && p.vz>0) p.vz=0;
    const rendered=this.players[this.seat];
    const velocity=Math.hypot(p.vx,p.vz), s=Math.sin(p.angle), c=Math.cos(p.angle);
    Object.assign(rendered,base,{x:p.x,z:p.z,angle:p.angle,posting,guarding,speed:velocity,
      gaitPhase:base.gaitPhase + velocity*age*Math.PI*2/(1.65+Math.min(.8,velocity*.12)),
      gaitStrength:Math.min(1,velocity/3.5), gaitForward:velocity ? (p.vx*s+p.vz*c)/velocity : 0,
      gaitSide:velocity ? (p.vx*c-p.vz*s)/velocity : 0 });
    if (latest.state.owner===this.seat) {
      if (this.charge === null) rendered.dribblePhase = (base.dribblePhase + age * (6 + Math.min(3, base.speed * .65))) % (Math.PI * 2);
      rendered.handBlend += Math.max(-2 * age / .22, Math.min(2 * age / .22, base.hand - rendered.handBlend));
      placeHeldBall(this.ball, rendered, this.charge);
    }
  }
  player() { return this.players[this.control]; }
  hoop(team) { return { x: this.court === 'street' || team === 0 ? COURT.hoopX : -COURT.hoopX, z: 0 }; }
  updateCharge(now) {
    if (this.chargeStart !== null) this.charge = Math.min(1.25, Math.max(0, now - this.chargeStart) / 950);
    this.charges[this.seat] = this.charge;
  }
  clearPredictedCharge() { this.charge = null; this.chargeStart = null; this.predictedFake = false; }
  press(action) {
    if (this.ended) return;
    const now = this.clock(); this.updateCharge(now);
    if (action === 'shoot' && this.owner === this.seat && (this.lock ?? 0) <= 0 && (this.players[this.seat].stumble ?? 0) <= 0 && this.chargeStart === null) {
      this.chargeStart = now; this.charge = 0; this.charges[this.seat] = 0;
    }
    if (action === 'fake' && this.charge !== null && this.charge >= .3 && !this.predictedFake) {
      this.chargeStart = now - .35 * 950; this.predictedFake = true; this.updateCharge(now);
    }
    this.connection.send({ type: 'press', action });
  }
  release(action) {
    if (action === 'shoot') { this.clearPredictedCharge(); this.charges[this.seat] = null; }
    if (!this.ended) this.connection.send({ type: 'release', action });
  }
  cancelCharge() { this.clearPredictedCharge(); this.charges[this.seat] = null; this.connection.send({ type: 'cancel' }); }
  drainEvents() { return this.events.splice(0); }
}
