import { COURT } from './game.js';

const fields = ['id','team','slot','role','number','color','x','z','angle','speed','jump','action','actionTime','stamina','handBlend','dribblePhase','gaitPhase','gaitForward','gaitSide','gaitStrength','posting','guarding'];
const copyPlayer = p => Object.fromEntries(fields.map(k => [k,p[k]]));
const mix = (a,b,t) => a+(b-a)*t;
const turn = (a,b,t) => a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
export class ReplayBuffer {
  constructor() { this.frames=[]; this.highlights=[]; this.pending=[]; }
  capture(game) {
    const last=this.frames.at(-1); if (last && game.time-last.time < .045) return;
    const frame={ time:game.time, players:game.players.map(copyPlayer), ball:{...game.ball}, owner:game.owner,
      flight:game.flight ? { type:game.flight.type } : null, score:[...game.score], control:game.control,
      court:game.court, venue:game.venue, color:game.color, charge:game.charge };
    this.frames.push(frame); while(this.frames.length && frame.time-this.frames[0].time > 15) this.frames.shift();
    for (const clip of this.pending) if (frame.time > clip.at) clip.frames.push(frame);
    const ready=this.pending.filter(c => frame.time >= c.at+1.5);
    this.pending=this.pending.filter(c => frame.time < c.at+1.5);
    this.highlights.push(...ready); if (this.highlights.length>8) this.highlights.shift();
  }
  mark(time) { this.pending.push({ at:time, frames:this.frames.filter(f => f.time >= time-4) }); }
  clip(highlight=true) {
    const saved = highlight ? [...this.highlights,...this.pending].at(-1)?.frames : null;
    return (saved?.length >= 2 ? saved : this.frames.slice(-160)).slice();
  }
}
export class ReplayPlayer {
  constructor(frames) { this.frames=frames; this.position=0; this.playing=true; this.speed=.75; this.camera=0; this.update(0); }
  get duration() { return Math.max(0,this.frames.at(-1).time-this.frames[0].time); }
  update(dt) {
    if (this.playing) { this.position=Math.min(this.duration,this.position+dt*this.speed); if(this.position>=this.duration) this.playing=false; }
    const at=this.frames[0].time+this.position; let i=0;
    while(i<this.frames.length-2 && this.frames[i+1].time<at) i++;
    const a=this.frames[i], b=this.frames[Math.min(i+1,this.frames.length-1)];
    const t=Math.max(0,Math.min(1,(at-a.time)/Math.max(.001,b.time-a.time)));
    Object.assign(this,a); this.replay=true;
    this.players=a.players.map((p,j) => { const q=b.players[j]||p; return {...p,x:mix(p.x,q.x,t),z:mix(p.z,q.z,t),angle:turn(p.angle,q.angle,t),jump:mix(p.jump,q.jump,t),
      handBlend:mix(p.handBlend,q.handBlend,t),dribblePhase:turn(p.dribblePhase,q.dribblePhase,t),gaitPhase:turn(p.gaitPhase,q.gaitPhase,t),
      gaitForward:mix(p.gaitForward,q.gaitForward,t),gaitSide:mix(p.gaitSide,q.gaitSide,t),gaitStrength:mix(p.gaitStrength,q.gaitStrength,t)}; });
    this.ball=Object.fromEntries(['x','y','z'].map(k => [k,mix(a.ball[k],b.ball[k],t)]));
  }
  player() { return this.players[this.control] || this.players[0]; }
  hoop(team) { return { x: this.court === 'street' || team === 0 ? COURT.hoopX : -COURT.hoopX, z: 0 }; }
  seek(position) { this.position=Math.max(0,Math.min(this.duration,position)); this.update(0); }
}
