// A shot can be held by several devices at once. Release it only after the last one.
export class ShotInputs {
  constructor() { this.sources = new Map(); }
  has(source) { return this.sources.has(source); }
  start(source, player, game) {
    if (this.has(source)) return;
    const alreadyHeld = [...this.sources.values()].includes(player);
    this.sources.set(source, player);
    if (!alreadyHeld) game.press('shoot', player);
  }
  end(source, game, cancelled = false) {
    if (!this.has(source)) return;
    const player = this.sources.get(source); this.sources.delete(source);
    if ([...this.sources.values()].includes(player) || !game) return;
    if (cancelled) game.cancelCharge(player);
    else game.release('shoot', player);
  }
  clear() { this.sources.clear(); }
}
