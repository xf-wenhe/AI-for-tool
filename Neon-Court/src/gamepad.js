export function stickVector(x, z) {
  if (Math.abs(x) < Math.abs(z)*.15) x=0;
  if (Math.abs(z) < Math.abs(x)*.15) z=0;
  const length=Math.hypot(x,z);
  if (length <= .18) return [0,0];
  const strength=Math.pow((Math.min(1,length)-.18)/.82,1.25);
  return [x/length*strength,z/length*strength];
}
const actions = { 0: 'pass', 1: 'skill', 2: 'shoot', 3: 'finish', 4: 'stepback', 5: 'fake', 8: 'switch', 9: 'pause' };

export class GamepadInput {
  constructor() { this.previous = new Set(); this.index = null; }
  poll(pads) {
    const pad = Array.from(pads || []).find(p => p && p.connected && p.mapping === 'standard');
    if (!pad) {
      const disconnected = this.index !== null; this.index = null; this.previous.clear();
      return { x: 0, z: 0, sprint: false, post: false, pressed: [], released: [], disconnected };
    }
    const disconnected = this.index !== null && this.index !== pad.index;
    if (this.index !== pad.index) { this.previous.clear(); this.index = pad.index; }
    const down = new Set(); pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.6) down.add(i); });
    const edges = [...down].filter(i => !this.previous.has(i));
    const pressed = edges.map(i => down.has(6) && i === 12 ? 'screen' : down.has(6) && i === 13 ? 'alley' : actions[i]).filter(Boolean);
    if (down.has(6) && !this.previous.has(6)) {
      if (down.has(12) && !edges.includes(12)) pressed.push('screen');
      if (down.has(13) && !edges.includes(13)) pressed.push('alley');
    }
    const released = [...this.previous].filter(i => !down.has(i)).map(i => actions[i]).filter(Boolean);
    this.previous = down;
    const x=(down.has(15)?1:0)-(down.has(14)?1:0), z=(down.has(13)?1:0)-(down.has(12)?1:0);
    const dpad=[12,13,14,15].some(i=>down.has(i));
    const stick=stickVector(pad.axes[0] || 0,pad.axes[1] || 0);
    return { x:down.has(6) ? 0 : dpad ? x : stick[0], z:down.has(6) ? 0 : dpad ? z : stick[1],
      sprint:down.has(7), post:down.has(6), pressed, released, disconnected };
  }
}
