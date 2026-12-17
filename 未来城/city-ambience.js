/* NEON//DRIFT — five original neighborhood sound beds; licensed with this game. */
(() => {
  'use strict';
  // [motor Hz, higher harmonic Hz, texture cutoff Hz, wave Hz, motor, harmonic, texture]
  const profiles = Object.freeze({
    '星环中枢': Object.freeze([73.42, 146.83, 560, .31, .031, .012, .042]),
    '绯月坊': Object.freeze([98.00, 155.56, 840, .49, .026, .018, .029]),
    '碧湾港': Object.freeze([55.00, 82.41, 410, .18, .022, .008, .069]),
    '烬光工区': Object.freeze([61.74, 185.21, 730, .66, .034, .012, .052]),
    '光栅园': Object.freeze([82.41, 207.65, 1250, .24, .016, .012, .031]),
  });
  const defaultDistrict = '星环中枢';
  class CityAmbience {
    constructor(ctx, destination) {
      this.ctx = ctx;
      this.signature = '';
      const mono = ctx.createBuffer(1, Math.round(ctx.sampleRate * 2.125), ctx.sampleRate);
      const frames = mono.getChannelData(0);
      const seam = Math.max(1, Math.round(ctx.sampleRate * .012));
      let seed = 0x0651caed, softened = 0;
      for (let i = 0; i < frames.length; i++) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        const white = (seed >>> 0) / 0x80000000 - 1;
        softened += (white - softened) * .22;
        frames[i] = (white * .32 + softened * 1.06) * Math.min(1, i/seam, (frames.length-1-i)/seam);
      }
      const carrier = ctx.createBufferSource();
      carrier.buffer = mono;
      carrier.loop = true;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.Q.value = .53;
      this.texture = ctx.createGain();
      this.texture.gain.value = 0;
      const swells = ctx.createGain();
      swells.gain.value = .73;
      this.pulse = ctx.createOscillator();
      const depth = ctx.createGain();
      depth.gain.value = .24;
      this.pulse.connect(depth).connect(swells.gain);
      carrier.connect(this.filter).connect(swells).connect(this.texture).connect(destination);
      const layer = type => {
        const source = ctx.createOscillator();
        const gain = ctx.createGain();
        source.type = type;
        gain.gain.value = 0;
        source.connect(gain).connect(destination);
        return {source, gain};
      };
      this.motor = layer('sine');
      this.harmonic = layer('triangle');
      this.update(defaultDistrict, 19.75, true);
      carrier.start(); this.pulse.start();
      this.motor.source.start(); this.harmonic.source.start();
    }
    update(district, hour, initial = false) {
      const place = Object.hasOwn(profiles,district) ? district : defaultDistrict;
      const night = !Number.isFinite(hour) || hour < 6 || hour >= 19;
      const next = place + (night ? ':夜' : ':昼');
      if (this.signature === next) return;
      this.signature = next;
      const [motor, harmonic, cutoff, swell, motorGain, harmonicGain, textureGain] = profiles[place];
      const set = (p, value) => {
        if (initial) p.value = value;
        else p.setTargetAtTime(value, this.ctx.currentTime, .72);
      };
      set(this.motor.source.frequency, motor);
      set(this.harmonic.source.frequency, harmonic);
      set(this.filter.frequency,cutoff*(night ? .82 : 1.18));
      set(this.pulse.frequency,swell);
      set(this.motor.gain.gain,motorGain*(night ? 1.05 : .82));
      set(this.harmonic.gain.gain,harmonicGain*(night ? 1 : .75));
      set(this.texture.gain,textureGain*(night ? .92 : 1.1));
    }
  }
  class CityRideTone {
    constructor(ctx,destination) {
      this.ctx = ctx;
      this.key = '';
      const layer = shape => {
        const wave = ctx.createOscillator(), amp = ctx.createGain();
        wave.type = shape;
        amp.gain.value = 0;
        wave.connect(amp).connect(destination);
        wave.start();
        return {wave,amp};
      };
      this.motor = layer('triangle');
      this.wind = layer('sine');
    }
    update(ride) {
      // Bins avoid scheduling an identical curve every HUD tick.
      const velocity = Math.round(Math.max(0,Math.min(22,Number(ride?.speed)||0))*2)/2;
      const moving = !!ride?.active && velocity >= .5;
      const boost = moving && !!ride.boosting;
      const braking = moving && !!ride.braking;
      const reverse = moving && !!ride.reverse;
      const key = moving ? [velocity,+boost,+braking,+reverse].join('/') : 'silent';
      if (key === this.key) return;
      this.key = key;
      const time = this.ctx.currentTime;
      const set = (parameter,value) => {
        parameter.cancelScheduledValues(time);
        parameter.setTargetAtTime(value,time,.065);
      };
      set(this.motor.wave.frequency, reverse ? 45 + velocity*3.5 : 54 + velocity*6.25 + (boost?14:0));
      set(this.wind.wave.frequency, 310+velocity*35+(braking?180:0));
      set(this.motor.amp.gain, moving ? Math.min(velocity/8,1)*(boost?.037:.024) : 0);
      set(this.wind.amp.gain, moving ? ((braking ? .008 : .002) + (boost ? .006 : 0)) * Math.min(velocity/4,1) : 0);
    }
  }
  window.CityRideTone = CityRideTone;
  window.CityAmbience = CityAmbience;
})();
