export const RELEASE_LABELS = { early:'偏早', late:'偏晚', perfect:'时机精准', finish:'近筐终结' };
export const CONTEST_LABELS = { open:'空位', light:'轻度干扰', heavy:'强烈干扰' };

export class TrainingLog {
  constructor() { this.attempts = 0; this.made = 0; this.shots = []; }
  shoot(event) {
    this.attempts++;
    this.shots.push({ release:event.release, contest:event.contest, distance:event.distance, made:null });
    if (this.shots.length > 5) this.shots.shift();
  }
  resolve(made) {
    const shot = this.shots.at(-1);
    if (!shot || shot.made !== null) return;
    shot.made = made;
    if (made) this.made++;
  }
  get rate() { return this.attempts ? Math.round(this.made / this.attempts * 100) : null; }
}
