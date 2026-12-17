export const DEFAULT_BINDINGS = { up:'KeyW', down:'KeyS', left:'KeyA', right:'KeyD', sprint:'ShiftLeft', pass:'KeyJ', shoot:'KeyK', skill:'KeyL', switch:'KeyQ', fake:'KeyE', stepback:'KeyU', finish:'KeyF', post:'KeyR', screen:'KeyG', alley:'KeyT' };
export const CLASSIC_BINDINGS = { up:'ArrowUp', down:'ArrowDown', left:'ArrowLeft', right:'ArrowRight', sprint:'ShiftLeft', pass:'KeyS', shoot:'KeyD', skill:'KeyA', switch:'KeyQ', fake:'KeyE', stepback:'KeyR', finish:'KeyF', post:'KeyW', screen:'F1', alley:'F2' };
export const BINDING_NAMES = { up:'向上', down:'向下', left:'向左', right:'向右', sprint:'冲刺', pass:'传球 / 抢断', shoot:'投篮 / 封盖', skill:'变向 / 转身', switch:'切换', fake:'假投 / 拉杆', stepback:'后撤', finish:'上篮 / 扣篮', post:'背身 / 防守姿态', screen:'掩护', alley:'空接传球' };
const reserved = new Set(['KeyZ','KeyX','KeyC','KeyV','KeyB','KeyN','KeyM']);
export function validBinding(key, action) {
  if (key === 'Space') return action === 'shoot';
  if (key === 'ShiftLeft' || key === 'ShiftRight') return action === 'sprint';
  if (/^Arrow(Up|Down|Left|Right)$/.test(key)) return ['up','down','left','right'].includes(action);
  if (key === 'F1' || key === 'F2') return ['screen','alley'].includes(action);
  return /^(Key[A-Z]|Digit[0-9])$/.test(key) && !reserved.has(key);
}
export function readBindings(saved) {
  const out = {}, used = new Set();
  for (const [action, fallback] of Object.entries(DEFAULT_BINDINGS)) {
    const candidate = saved?.[action];
    let key = validBinding(candidate, action) && !used.has(candidate) ? candidate : fallback;
    if (candidate == null && used.has(key)) key = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => 'Key'+c).find(k => validBinding(k,action) && !used.has(k) && !Object.values(DEFAULT_BINDINGS).includes(k)) || key;
    if (used.has(key)) return { ...DEFAULT_BINDINGS };
    out[action] = key; used.add(key);
  }
  return out;
}
export function keyName(code) {
  return ({ Space:'空格', ShiftLeft:'左 Shift', ShiftRight:'右 Shift', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→' })[code] || code?.replace(/^Key|^Digit/,'') || '';
}
