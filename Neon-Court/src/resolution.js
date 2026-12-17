export class RenderResolution {
  constructor(deviceRatio = 1) {
    this.native = Math.min(1.75, Math.max(.75, deviceRatio || 1));
    this.quality = 'auto'; this.ratio = this.native; this.resetSamples();
  }
  resetSamples() { this.elapsed = 0; this.frames = 0; this.slow = 0; this.fast = 0; }
  configure(quality, deviceRatio = this.native) {
    const native = Math.min(1.75, Math.max(.75, deviceRatio || 1));
    if (native === this.native && quality === this.quality) return false;
    this.native = native; this.quality = quality; this.resetSamples();
    const next = quality === 'low' ? Math.min(1, native * .8) : native;
    const changed = next !== this.ratio; this.ratio = next; return changed;
  }
  sample(dt, active) {
    if (!active || this.quality !== 'auto' || dt <= 0 || dt > .12) { this.resetSamples(); return false; }
    this.elapsed += dt; this.frames++;
    if (this.elapsed < 2) return false;
    const fps = this.frames / this.elapsed;
    this.slow = fps < 50 ? this.slow + 1 : 0;
    this.fast = fps > 58 ? this.fast + 1 : 0;
    this.elapsed = 0; this.frames = 0;
    let next = this.ratio;
    if (this.slow >= 2) { next = Math.max(Math.min(.75,this.native), this.ratio - .15); this.slow = 0; }
    if (this.fast >= 4) { next = Math.min(this.native, this.ratio + .1); this.fast = 0; }
    if (Math.abs(next - this.ratio) < .001) return false;
    this.ratio = next; return true;
  }
}
