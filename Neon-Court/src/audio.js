export class CourtAudio {
  constructor() { this.ctx = null; this.lastBounce = 0; }
  unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return false;
    if (!this.ctx) {
      this.ctx = new Audio(); const length = Math.ceil(this.ctx.sampleRate * .5);
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0); for (let i=0;i<length;i++) data[i] = Math.random()*2-1;
      this.buses = [-.8,-.4,0,.4,.8].map(pan => {
        if (!this.ctx.createStereoPanner) return this.ctx.destination;
        const bus = this.ctx.createStereoPanner(); bus.pan.value = pan; bus.connect(this.ctx.destination); return bus;
      });
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return true;
  }
  tone(start, end, duration, gain, type = 'sine', delay = 0) {
    const c = this.ctx, now = c.currentTime + delay, osc = c.createOscillator(), env = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(start, now); osc.frequency.exponentialRampToValueAtTime(end, now+duration);
    env.gain.setValueAtTime(.0001,now); env.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),now+.008);
    env.gain.exponentialRampToValueAtTime(.0001,now+duration); osc.connect(env); env.connect(this.output || c.destination);
    osc.onended = () => { osc.disconnect(); env.disconnect(); }; osc.start(now); osc.stop(now+duration+.01);
  }
  hiss(frequency, duration, gain, delay = 0, type = 'bandpass') {
    const c=this.ctx, now=c.currentTime+delay, src=c.createBufferSource(), filter=c.createBiquadFilter(), env=c.createGain();
    src.buffer=this.noise; filter.type=type; filter.frequency.value=frequency; filter.Q.value=1.2;
    env.gain.setValueAtTime(.0001,now); env.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),now+.012);
    env.gain.exponentialRampToValueAtTime(.0001,now+duration); src.connect(filter); filter.connect(env); env.connect(this.output || c.destination);
    src.onended = () => { src.disconnect(); filter.disconnect(); env.disconnect(); };
    src.start(now); src.stop(now+duration+.01);
  }
  play(kind, volume, mayUnlock = false, pan = 0) {
    if (!volume) return;
    try {
      if (mayUnlock && !this.unlock()) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.output = this.buses?.[Math.max(0,Math.min(4,Math.round(pan*2+2)))];
      const v = volume / 100;
      if (kind === 'bounce') {
        const now=this.ctx.currentTime; if (now-this.lastBounce < .13) return; this.lastBounce=now;
        this.tone(155,55,.13,.19*v); this.hiss(480,.06,.08*v); return;
      }
      if (kind === 'score') {
        this.hiss(2100,.34,.13*v); this.hiss(3400,.15,.07*v); [523,659,784].forEach((n,i)=>this.tone(n,n*1.01,.24,.07*v,'triangle',i*.055)); return;
      }
      if (kind === 'miss') { this.tone(880,510,.13,.12*v,'triangle'); this.tone(1280,760,.09,.05*v); return; }
      if (kind === 'shot') { this.hiss(1600,.17,.09*v); this.tone(250,380,.1,.035*v); return; }
      if (kind === 'pass') { this.tone(180,75,.1,.13*v); this.hiss(800,.07,.05*v); return; }
      if (kind === 'block') { this.tone(120,42,.2,.22*v,'triangle'); this.hiss(650,.12,.13*v); return; }
      if (kind === 'steal' || kind === 'skill') { this.hiss(2300,.12,.11*v); this.tone(260,410,.08,.045*v); return; }
      if (kind === 'end') { this.tone(440,220,.35,.1*v,'triangle'); return; }
      this.tone(440,570,.07,.055*v);
    } catch { /* Audio is optional. */ } finally { this.output = null; }
  }
}
