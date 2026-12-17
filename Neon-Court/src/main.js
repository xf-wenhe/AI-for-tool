import './style.css';
import './lobby.css';
import './training.css';
import { Game } from './game.js';
import { CourtScene } from './scene.js';
import { ROLES, ROLE_ORDER, COLORS } from './roster.js';
import { GamepadInput } from './gamepad.js';
import { ShotInputs } from './input-actions.js';
import { ArenaConnection, OnlineGame } from './online.js';
import { VENUES, venueFor } from './venues.js';
import { CourtAudio } from './audio.js';
import { ReplayBuffer, ReplayPlayer } from './replay.js';
import { TrainingLog, RELEASE_LABELS, CONTEST_LABELS } from './training.js';
import { DEFAULT_BINDINGS, CLASSIC_BINDINGS, BINDING_NAMES, validBinding, readBindings, keyName } from './bindings.js';

const $ = id => document.getElementById(id);
const show = (el, yes) => el.classList.toggle('hidden', !yes);
const defaults = { difficulty: 'normal', duration: 180, volume: 55, quality:'auto', teamSize: 1, court: 'street', venue: 'street', role: 'guard', role2: 'wing', number: 7, color: 0, local: false, bindings: CLASSIC_BINDINGS };
let saved = {};
try { saved = JSON.parse(localStorage.getItem('rimrun-settings') || '{}'); } catch { /* use defaults */ }
const settings = { ...defaults, ...saved };
if (!['easy', 'normal', 'hard'].includes(settings.difficulty)) settings.difficulty = 'normal';
if (!['auto','high','low'].includes(settings.quality)) settings.quality = 'auto';
if (![90, 180, 300].includes(settings.duration)) settings.duration = 180;
if (![1,2,3].includes(settings.teamSize)) settings.teamSize = 1;
if (!['street','full'].includes(settings.court)) settings.court = 'street';
if (!Object.hasOwn(VENUES, settings.venue)) settings.venue = 'dusk';
if (!ROLE_ORDER.includes(settings.role)) settings.role = 'guard';
if (!ROLE_ORDER.includes(settings.role2)) settings.role2 = 'wing';
if (!COLORS[settings.color]) settings.color = 0;
settings.number = Math.max(0, Math.min(99, Math.round(Number(settings.number) || 0)));
settings.volume = Math.max(0, Math.min(100, Number(settings.volume) || 0));
settings.bindings = readBindings(settings.bindings);
function save() { try { localStorage.setItem('rimrun-settings', JSON.stringify(settings)); } catch { /* storage unavailable */ } }

let scene;
try { scene = new CourtScene($('world'), settings.venue); } catch (error) { console.error(error); show($('error'), true); }
let graphicsLost = false;
$('graphics-retry').onclick = $('graphics-reload').onclick = () => location.reload();
scene?.renderer.domElement.addEventListener('webglcontextlost', event => {
  event.preventDefault(); graphicsLost = true; clearInput();
  if (game && !modal && !game.ended) openModal('pause');
  show($('graphics-status'), true); $('graphics-reload').focus();
});
scene?.renderer.domElement.addEventListener('webglcontextrestored', () => {
  graphicsLost = false; show($('graphics-status'), false); last = 0; accumulator = 0; lastRender = 0;
});
let game = null, lobby = false, modal = '', previous = '', last = 0, accumulator = 0, toastUntil = 0, feedbackUntil = 0, lastRender = 0;
let modalReturnFocus = null;
let session = null, hosted = false, roomInfo = null, networkAttempt = 0, networkReason = '';
let replayBuffer = new ReplayBuffer(), replay = null, replayReturn = '';
let trainingLog = null;
const held = new Set();
const padInput = new GamepadInput();
const shotInputs = new ShotInputs();
const audio = new CourtAudio(); let ballWasLow = false;
const movement = new Set(['up','down','left','right','sprint','post']);
let codes = {}, bindingTarget = '', bindingReturn = '';
const postPointers = new Set(), postFocusKeys = new Set();
let secondLayout = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'], secondSprint = 'ShiftRight';
function refreshBindings() {
  codes = Object.fromEntries(Object.entries(settings.bindings).filter(([action]) => !movement.has(action)).map(([action,key]) => [key,action]));
  codes.Space = 'shoot';
  const ids = { pass:'act-pass', shoot:'act-shoot', skill:'act-skill', switch:'act-switch', fake:'act-fake', stepback:'act-stepback', finish:'act-finish', post:'act-post', screen:'act-screen', alley:'act-alley' };
  for (const [action,id] of Object.entries(ids)) $(id).querySelector('kbd').textContent = keyName(settings.bindings[action]);
  document.querySelector('.move-hint kbd').textContent = ['up','left','down','right'].map(k => keyName(settings.bindings[k])).join(' ');
  document.querySelectorAll('.move-hint kbd')[1].textContent = keyName(settings.bindings.sprint);
  const used = new Set(Object.values(settings.bindings));
  secondLayout = [['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'], ['KeyI','KeyK','KeyJ','KeyL'], ['Numpad8','Numpad2','Numpad4','Numpad6']]
    .find(keys => keys.every(k => !used.has(k)));
  secondSprint = settings.bindings.sprint === 'ShiftRight' ? 'ShiftLeft' : 'ShiftRight';
  $('second-hint').textContent = `玩家 2 · ${secondLayout.map(keyName).join(' ')} 移动 · ${keyName(secondSprint)} 冲刺 · M 背身 · Z 投篮 · X 抢断 · C 变向 · V 假投 · B 后撤 · N 终结`;
}
refreshBindings();
function moveInput(pad) {
  const b = settings.bindings;
  return { x: Number(held.has(b.right))-Number(held.has(b.left)) || pad.x,
    z: Number(held.has(b.down))-Number(held.has(b.up)) || pad.z,
    sprint: pad.sprint || held.has(b.sprint) || (!game?.local && held.has(b.sprint === 'ShiftLeft' ? 'ShiftRight' : '')),
    post: pad.post || held.has(b.post) || postPointers.size > 0 || postFocusKeys.size > 0 };
}
const secondCodes = { KeyZ: 'shoot', KeyX: 'pass', KeyC: 'skill', KeyV: 'fake', KeyB: 'stepback', KeyN: 'finish' };
let career = { played: 0, wins: 0, losses: 0, draws: 0, attempts: 0, made: 0, steals: 0, blocks: 0, rebounds: 0 };
try { career = { ...career, ...JSON.parse(localStorage.getItem('rimrun-career') || '{}') }; } catch { /* storage unavailable */ }
function saveCareer() { try { localStorage.setItem('rimrun-career', JSON.stringify(career)); } catch { /* storage unavailable */ } }
function sound(kind = 'ui', point = null) {
  const player = game?.player(), pan = point && player ? Math.max(-1,Math.min(1,(point.x-player.x)/8)) : 0;
  audio.play(kind, settings.volume, kind === 'ui', pan);
}
function toast(message) { $('toast').textContent = message; $('toast').classList.add('show'); toastUntil = performance.now() + 1400; }
function clearInput() { held.clear(); shotInputs.clear(); postPointers.clear(); postFocusKeys.clear(); game?.cancelCharge(); }
function performAction(action) {
  if (!game || modal || game.ended) return;
  if (action === 'switch' && (game.online || game.teamSize === 1)) {
    toast(game.online ? '联机固定操作本人' : '多队员比赛可切换队友'); return;
  }
  if (['skill','fake','stepback','finish','alley'].includes(action) && game.owner !== game.control) {
    toast('持球时使用此动作'); return;
  }
  if (action === 'screen' && (game.owner === null || game.owner === game.control || game.players[game.owner]?.team !== game.player().team)) {
    toast('队友持球时使用掩护'); return;
  }
  game.press(action);
}
function lobbyChoices() {
  const active = document.activeElement, parent = active?.parentElement;
  const focusId = parent?.id, focusIndex = parent ? [...parent.children].indexOf(active) : -1;
  function choices(id, values, key) {
    const host = $(id); host.replaceChildren();
    for (const [value, label] of values) {
      const b = document.createElement('button'); b.textContent = label;
      b.className = settings[key] === value ? 'active' : ''; b.setAttribute('aria-pressed', String(settings[key] === value));
      if (key === 'local' && settings.teamSize !== 1 && value) b.disabled = true;
      b.onclick = () => { settings[key] = value; if (settings.teamSize !== 1) settings.local = false; save(); sound(); lobbyChoices(); };
      host.append(b);
    }
  }
  choices('sizes', [[1,'1 对 1'],[2,'2 对 2'],[3,'3 对 3']], 'teamSize');
  choices('courts', [['street','街球半场'],['full','标准全场']], 'court');
  choices('venues', Object.entries(VENUES).map(([key,v]) => [key,v.label]), 'venue');
  updateVenueLabel();
  choices('opponents', [[false,'AI 对手'],[true,'本地双人']], 'local');
  const roles = $('roles'); roles.replaceChildren();
  for (const key of ROLE_ORDER) {
    const r = ROLES[key], b = document.createElement('button'); b.className = 'role-card' + (settings.role === key ? ' active' : '');
    const title = document.createElement('strong'); title.textContent = r.name;
    const info = document.createElement('small'); info.textContent = `速度 ${r.ratings[0]} · 投射 ${r.ratings[1]} · 终结 ${r.ratings[2]} · 防守 ${r.ratings[3]}`;
    b.append(title, info); b.setAttribute('aria-pressed', String(settings.role === key));
    b.onclick = () => { settings.role = key; save(); sound(); lobbyChoices(); }; roles.append(b);
  }
  show($('opponent-role-field'), settings.teamSize === 1);
  const other = $('roles2'); other.replaceChildren();
  for (const key of ROLE_ORDER) {
    const b = document.createElement('button'); b.textContent = ROLES[key].short;
    b.className = settings.role2 === key ? 'active' : ''; b.setAttribute('aria-pressed', String(settings.role2 === key));
    b.onclick = () => { settings.role2 = key; save(); sound(); lobbyChoices(); }; other.append(b);
  }
  $('preview-role').textContent = `${ROLES[settings.role].name} / ${String(settings.number).padStart(2,'0')}`;
  const colors = $('colors'); colors.replaceChildren();
  COLORS.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'color-choice' + (settings.color === i ? ' active' : '');
    const swatch = document.createElement('i'); swatch.style.background = `#${c.main.toString(16).padStart(6,'0')}`;
    b.append(swatch, document.createTextNode(c.name)); b.setAttribute('aria-pressed', String(settings.color === i));
    b.onclick = () => { settings.color = i; save(); sound(); lobbyChoices(); }; colors.append(b);
  });
  if (focusId && focusIndex >= 0) $(focusId)?.children[focusIndex]?.focus({ preventScroll:true });
  requestAnimationFrame(updateLobbyScroll);
}
function updateLobbyScroll() {
  if (!lobby) return;
  const fields = document.querySelector('.lobby-fields'), hint = $('lobby-scroll-hint');
  const more = fields.scrollHeight - fields.clientHeight - fields.scrollTop > 2;
  show(hint, more);
}
document.querySelector('.lobby-fields').addEventListener('scroll', updateLobbyScroll, { passive:true });
window.addEventListener('resize', updateLobbyScroll);
function updateVenueLabel() { const v = venueFor(settings.venue); $('venue-index').textContent = v.index; $('venue-name').textContent = v.name; }
updateVenueLabel();
function openLobby() {
  lobby = true; show($('menu'), false); show($('lobby'), true); document.querySelector('.lobby-fields').scrollTop = 0;
  $('jersey-number').value = settings.number; lobbyChoices(); $('sizes').querySelector('button')?.focus({ preventScroll:true }); sound();
}
function closeLobby() { lobby = false; show($('lobby'), false); show($('menu'), true); $('quick').focus(); sound(); }
function start(mode) {
  if (!scene) return;
  presentGame(new Game({ ...settings, mode, court: mode === 'practice' ? 'street' : settings.court }));
}
function presentGame(next) {
  game = next; const mode = game.mode;
  replay = null; replayReturn = ''; show($('replay-ui'), false);
  trainingLog = mode === 'practice' ? new TrainingLog() : null;
  show($('training-panel'), !!trainingLog); if (trainingLog) renderTraining();
  feedbackUntil = 0; show($('shot-feedback'), false);
  replayBuffer = new ReplayBuffer(); replayBuffer.capture(game);
  lobby = false; modal = ''; previous = ''; show($('modal'), false); show($('menu'), false); show($('lobby'), false); show($('hud'), true);
  show($('shot-clock'), mode !== 'practice'); $('mode-label').textContent = game.online ? `在线 ${game.teamSize} VS ${game.teamSize}` : mode === 'practice' ? '自由训练' : `${game.teamSize} VS ${game.teamSize} · ${game.court === 'street' ? '街球' : '全场'}`;
  show($('network-status'), !!game.online);
  show(document.querySelector('.team-score.away'), mode !== 'practice');
  document.querySelector('.team-score.home small').textContent = game.online ? 'A 队' : mode === 'practice' ? '得分' : game.local ? '玩家 1' : '我方';
  document.querySelector('.team-score.away small').textContent = game.online ? 'B 队' : game.local ? '玩家 2' : '对手';
  show($('act-switch'), !game.online && mode !== 'practice' && game.teamSize > 1); show($('act-pass'), mode !== 'practice');
  show($('act-screen'), mode !== 'practice' && game.teamSize > 1); show($('act-alley'), mode !== 'practice' && game.teamSize > 1);
  show($('second-hint'), game.local);
  clearInput(); accumulator = 0; sound(); toast(mode === 'practice' ? '自由训练开始' : '比赛开始');
}
function stopNetwork() {
  networkAttempt++;
  const current = session; session = null; current?.close();
  if (hosted) { hosted = false; window.rimrun?.stop().catch(() => {}); }
  roomInfo = null; networkReason = '';
}
function home() {
  stopNetwork();
  trainingLog = null; show($('training-panel'), false);
  feedbackUntil = 0; show($('shot-feedback'), false);
  replay = null; replayReturn = ''; show($('replay-ui'), false);
  game = null; lobby = false; modal = ''; previous = ''; clearInput();
  show($('modal'), false); show($('hud'), false); show($('lobby'), false); show($('menu'), true); sound();
  $('quick').focus(); modalReturnFocus = null;
}
function startReplay() {
  const frames = replayBuffer.clip(); if (frames.length < 2) return;
  replayReturn = modal; clearInput(); replay = new ReplayPlayer(frames); replay.camera = 1;
  modal = ''; previous = ''; show($('modal'), false); show($('hud'), false); show($('replay-ui'), true);
  $('replay-play').textContent = '暂停'; $('replay-speed').textContent = '0.75×';
}
function exitReplay() {
  if (!replay) return; replay = null; show($('replay-ui'), false); show($('hud'), true);
  openModal(replayReturn || 'pause');
}
$('replay-play').onclick = () => { if (!replay) return; if (!replay.playing && replay.position >= replay.duration) replay.seek(0); replay.playing = !replay.playing; };
$('replay-seek').oninput = e => { if (replay) replay.seek(Number(e.target.value) / 1000 * replay.duration); };
$('replay-speed').onclick = () => { if (!replay) return; const speeds=[.5,.75,1,1.5]; replay.speed=speeds[(speeds.indexOf(replay.speed)+1)%speeds.length]; $('replay-speed').textContent=`${replay.speed}×`; };
$('replay-camera').onclick = () => { if (replay) replay.camera = 1-replay.camera; };
$('replay-exit').onclick = exitReplay;
function button(text, action, emphasis = false) {
  const b = document.createElement('button'); b.className = 'modal-action' + (emphasis ? ' emphasis' : ''); b.textContent = text;
  b.addEventListener('click', () => { sound(); action(); }); return b;
}
function connectArena(address, key, info = null) {
  roomInfo = info; openModal('onlineWait');
  let connection;
  try {
    connection = new ArenaConnection({ address, key, profile: { role: settings.role, number: settings.number, color: settings.color },
      onMessage: msg => {
        if (session !== connection) return;
        if (msg.type === 'waiting') { const status = $('room-status'); if (status) status.textContent = `已连接 ${msg.joined}/${msg.required} 人`; }
        if (msg.type === 'opponentLeft' && game?.online) { game.opponentLeft = true; const b = $('rematch-button'); if (b) { b.disabled = true; b.textContent = '对手已离开'; } }
        if (msg.type === 'start') presentGame(new OnlineGame(msg.state, connection.seat, connection));
        if (msg.type === 'state' && game?.online) { game.apply(msg.state, msg.events || []); replayBuffer.capture(game); }
        if (msg.type === 'closed') networkReason = msg.reason;
        if (msg.type === 'rematch' && game?.online) {
          game.rematchVotes = msg.votes; game.rematchRequired = msg.required;
          if (msg.voter === game.seat) game.rematchVoted = true;
          const b = $('rematch-button'), status = $('rematch-status');
          if (b && game.rematchVoted) { b.disabled = true; b.textContent = '已准备'; }
          if (status) status.textContent = `再战准备 ${msg.votes}/${msg.required}`;
        }
      },
      onDisconnect: reason => {
        if (session !== connection) return;
        const ended = game?.ended, message = networkReason || reason; stopNetwork();
        if (!ended) { home(); networkReason = message; openModal('networkNotice'); }
        else if (game?.online) { game.opponentLeft = true; const b = $('rematch-button'); if (b) { b.disabled = true; b.textContent = '连接已断开'; } }
      }
    });
    session = connection;
  } catch (error) { stopNetwork(); networkReason = error.message; openModal('networkNotice'); }
}
function networkForm(body, actions) {
  const note = document.createElement('p'); note.className = 'network-note';
  note.textContent = '支持局域网 1 对 1、2 对 2、3 对 3。空位可由 AI 填补。'; body.append(note);
  const hostOptions = document.createElement('div');
  const select = (label, values, initial) => {
    const wrap = document.createElement('div'); wrap.className = 'network-field';
    const l = document.createElement('label'), s = document.createElement('select'); l.textContent = label;
    for (const [value, text] of values) { const o = document.createElement('option'); o.value = value; o.textContent = text; s.append(o); }
    s.value = initial; l.append(s); wrap.append(l); hostOptions.append(wrap); return s;
  };
  const size = select('主机比赛人数', [[1,'1 对 1'],[2,'2 对 2'],[3,'3 对 3']], settings.teamSize);
  const humans = select('每队真人数', [[1,'1 人'],[2,'2 人'],[3,'3 人']], 1);
  const syncHumans = () => { for (const o of humans.options) o.disabled = Number(o.value) > Number(size.value); if (Number(humans.value) > Number(size.value)) humans.value = size.value; };
  size.onchange = syncHumans; syncHumans(); if (window.rimrun) body.append(hostOptions);
  const field = (label, value, placeholder) => {
    const wrap = document.createElement('div'); wrap.className = 'network-field';
    const l = document.createElement('label'), input = document.createElement('input');
    l.textContent = label; input.placeholder = placeholder; input.value = value; input.autocomplete = 'off';
    l.append(input); wrap.append(l); body.append(wrap); return input;
  };
  const address = field('主机地址', '127.0.0.1:27840', 'IP:端口');
  const key = field('8 位房间码', '', '输入房间码'); key.inputMode = 'numeric'; key.maxLength = 8;
  const error = document.createElement('p'); error.className = 'network-note'; error.setAttribute('role','status'); body.append(error);
  if (window.rimrun) {
    const hostButton = button('创建房间', async () => {
      hostButton.disabled = true;
      const attempt = ++networkAttempt;
      try {
        const info = await window.rimrun.host({ court: settings.court, venue: settings.venue, duration: settings.duration, difficulty:settings.difficulty, teamSize: Number(size.value), humans: Number(humans.value) });
        if (attempt !== networkAttempt || modal !== 'online') { await window.rimrun.stop(); return; }
        hosted = true; connectArena(`127.0.0.1:${info.port}`, info.key, info);
      } catch (cause) { error.textContent = cause?.message?.includes('房间已开启') ? '房间正在开启。请稍后重试。' : '无法开启房间。检查端口 27840 是否被占用。'; }
      finally { hostButton.disabled = false; }
    }, true);
    actions.append(hostButton);
  }
  else note.textContent += ' 浏览器预览需先运行 npm run arena 创建主机。';
  actions.append(button('加入房间', () => {
    if (!address.value.trim() || !/^\d{8}$/.test(key.value.trim())) { error.textContent = '请输入主机地址和 8 位房间码。'; return; }
    connectArena(address.value.trim(), key.value.trim());
  }, !window.rimrun));
}
function openModal(kind, from = '') {
  if (!modal) modalReturnFocus = document.activeElement;
  if (kind !== 'result') sound();
  clearInput(); modal = kind; previous = from;
  show($('modal'), true); $('modal-body').replaceChildren();
  const body = $('modal-body');
  const titles = { settings: ['GAME SETTINGS', '游戏设置'], bindings: ['KEY BINDINGS', '键位设置'], help: ['HOW TO PLAY', '操作指南'], pause: ['MATCH PAUSED', game?.online ? '在线菜单' : '比赛暂停'], result: ['FINAL SCORE', '比赛结束'], career: ['PLAYER CAREER', '球员生涯'], online: ['ONLINE DUEL', '联机对战'], onlineWait: ['ROOM CONNECTION', '等待对手'], networkNotice: ['CONNECTION STATUS', '联机状态'] };
  $('modal-kicker').textContent = titles[kind][0]; $('modal-title').textContent = titles[kind][1];
  show($('modal-close'), kind !== 'result');
  const actions = document.createElement('div'); actions.className = 'modal-actions';
  if (kind === 'settings') {
    const field = (name, key, options) => {
      const wrap = document.createElement('div'); wrap.className = 'field';
      const title = document.createElement('div'); title.className = 'field-title'; title.textContent = name; wrap.append(title);
      const choices = document.createElement('div'); choices.className = 'choices';
      for (const [value, label] of options) {
        const b = document.createElement('button'); b.className = 'choice' + (settings[key] === value ? ' active' : ''); b.textContent = label;
        b.setAttribute('aria-pressed', String(settings[key] === value));
        b.addEventListener('click', () => { settings[key] = value; save(); sound(); for (const el of choices.children) { el.classList.toggle('active', el === b); el.setAttribute('aria-pressed', String(el === b)); } });
        choices.append(b);
      }
      wrap.append(choices); body.append(wrap);
    };
    field('对手难度', 'difficulty', [['easy', '轻松'], ['normal', '标准'], ['hard', '高手']]);
    field('比赛时长', 'duration', [[90, '90 秒'], [180, '180 秒'], [300, '300 秒']]);
    field('渲染画质', 'quality', [['auto','自动'], ['high','高清'], ['low','流畅']]);
    const wrap = document.createElement('div'); wrap.className = 'field';
    const label = document.createElement('label'); label.htmlFor = 'volume'; label.textContent = `音量 ${settings.volume}%`;
    const range = document.createElement('input'); range.id = 'volume'; range.type = 'range'; range.min = '0'; range.max = '100'; range.value = settings.volume;
    range.addEventListener('input', () => { settings.volume = Number(range.value); label.textContent = `音量 ${settings.volume}%`; save(); });
    wrap.append(label, range); body.append(wrap);
    actions.append(button('自定义键位', () => { bindingReturn = previous; openModal('bindings', 'settings'); }), button('切换全屏', () => {
      const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      p.catch(() => toast('无法切换全屏'));
    }), button('完成', closeModal, true));
  } else if (kind === 'bindings') {
    bindingTarget = '';
    const note = document.createElement('p'); note.className = 'network-note'; note.id = 'binding-note'; note.textContent = '选择按键后，按下新键。Esc 取消。'; body.append(note);
    for (const [action,name] of Object.entries(BINDING_NAMES)) {
      const row = document.createElement('div'); row.className = 'binding-row';
      const label = document.createElement('span'); label.textContent = name;
      const b = document.createElement('button'); b.className = 'choice'; b.textContent = keyName(settings.bindings[action]);
      b.dataset.binding = action;
      b.onclick = () => {
        for (const el of body.querySelectorAll('[data-binding]')) el.textContent = keyName(settings.bindings[el.dataset.binding]);
        bindingTarget = action; b.textContent = '等待按键'; note.textContent = `为 ${name} 按下新键。Esc 取消。`;
      };
      row.append(label,b); body.append(row);
    }
    actions.append(button('经典键位', () => { settings.bindings = { ...CLASSIC_BINDINGS }; save(); refreshBindings(); openModal('bindings','settings'); }),
      button('现代键位', () => { settings.bindings = { ...DEFAULT_BINDINGS }; save(); refreshBindings(); openModal('bindings','settings'); }), button('完成', closeModal, true));
  } else if (kind === 'help') {
    const b = settings.bindings, k = action => keyName(b[action]);
    const rows = [[['up','left','down','right'].map(k).join(' '), '移动'], [k('sprint'), '冲刺，消耗体力'], [k('pass'), '持球传球，防守抢断'], [`${k('shoot')} / 空格`, '按住蓄力，绿色区松开投篮。防守封盖'], [k('skill'), '变向突破'], [k('fake'), '投篮假动作'], [k('stepback'), '后撤步'], [k('finish'), '近筐上篮或扣篮'], [k('switch'), '切换队友'], ['ESC', '暂停或返回'], ['清球', '街球换权后先运出三分线'], ['玩家 2', '方向键移动，右 Shift 冲刺，Z 投篮，X 抢断，C 变向，V 假投，B 后撤，N 终结'], ['手柄', '左摇杆移动，扳机冲刺，A 传球/抢断，B 变向，X 投篮/封盖，Y 终结，LB 后撤，RB 假投，返回键切换，菜单键暂停']];
    rows.find(([key]) => key === k('switch'))[1] = game?.online ? '联机固定操作本人' : '多队员比赛切换队友';
    rows.splice(5, 0, [k('post'), '持球背身，投篮后仰，变向转身。防守时面向球'], [k('screen'), '无球时站定掩护'], [k('alley'), '向靠近篮筐的队友传空接球']);
    rows.find(([key]) => key === k('fake'))[1] = '假投。蓄力时按下可拉杆';
    rows.find(([key]) => key === '玩家 2')[1] = `${secondLayout.map(keyName).join(' ')} 移动，${keyName(secondSprint)} 冲刺，M 背身，Z 投篮，X 抢断，C 变向，V 假投，B 后撤，N 终结`;
    rows.find(([key]) => key === '手柄')[1] = '左摇杆移动，右扳机冲刺，左扳机背身，A 传球/抢断，B 变向，X 投篮/封盖，Y 终结，LB 后撤，RB 假投，左扳机加方向键上/下掩护/空接，返回键切换，菜单键暂停';
    for (const [key, description] of rows) {
      const row = document.createElement('div'); row.className = 'guide-row';
      const k = document.createElement('kbd'), d = document.createElement('span'); k.textContent = key; d.textContent = description; row.append(k, d); body.append(row);
    }
    actions.append(button('了解', closeModal, true));
  } else if (kind === 'online') {
    networkForm(body, actions);
  } else if (kind === 'onlineWait') {
    const note = document.createElement('p'); note.className = 'network-note';
    note.textContent = roomInfo ? '将以下地址与房间码告诉对手。双方连接后自动开赛。' : '正在连接或等待主机。'; body.append(note);
    if (roomInfo) { const details = document.createElement('div'); details.className = 'room-details'; details.textContent = `${(roomInfo.addresses.length ? roomInfo.addresses : ['127.0.0.1']).map(ip => `${ip}:${roomInfo.port}`).join(' / ')}  ·  房间码 ${roomInfo.key}`; body.append(details); }
    const status = document.createElement('p'); status.id = 'room-status'; status.className = 'network-note'; status.textContent = '等待其他玩家连接'; body.append(status);
    actions.append(button('取消', closeModal));
  } else if (kind === 'networkNotice') {
    const note = document.createElement('p'); note.className = 'network-note'; note.textContent = networkReason || '连接已关闭'; body.append(note);
    actions.append(button('完成', closeModal, true));
  } else if (kind === 'pause') {
    if (game.online) { const note = document.createElement('p'); note.className = 'network-note'; note.textContent = '在线比赛继续进行。'; body.append(note); }
    actions.append(button('继续比赛', closeModal, true), button('操作指南', () => openModal('help', 'pause')));
    if (!game.online) actions.append(button('回放', startReplay), button('设置', () => openModal('settings', 'pause')), button('重新开始', () => start(game.mode)));
    actions.append(button('返回主菜单', home));
  } else if (kind === 'career') {
    const rows = [['场次', career.played], ['胜 / 负 / 平', `${career.wins} / ${career.losses} / ${career.draws}`], ['投篮命中', `${career.made} / ${career.attempts}`], ['抢断 / 封盖 / 篮板', `${career.steals} / ${career.blocks} / ${career.rebounds}`]];
    for (const [label, value] of rows) { const row = document.createElement('div'); row.className = 'guide-row'; row.textContent = `${label}  ·  ${value}`; body.append(row); }
    actions.append(button('完成', closeModal, true));
  } else {
    const score = document.createElement('div'); score.className = 'result-score'; score.textContent = `${game.score[0]} : ${game.score[1]}`;
    const caption = document.createElement('div'); caption.className = 'result-caption';
    const seat = game.online ? game.team : 0;
    caption.textContent = game.score[0] === game.score[1] ? '平局' : game.score[seat] > game.score[1-seat] ? '我方获胜' : '对手获胜';
    const stats = document.createElement('div'); stats.className = 'result-caption'; stats.textContent = `我方命中 ${game.stats.made}/${game.stats.attempts} · 抢断 ${game.stats.steals} · 封盖 ${game.stats.blocks} · 篮板 ${game.stats.rebounds}`;
    body.append(score, caption, stats);
    const again = button(game.online ? '请求再战' : '再来一场', () => {
      if (!game.online) { start('match'); return; }
      if (!session) return;
      game.rematchVoted = true; again.disabled = true; again.textContent = '已准备'; session.send({ type:'rematch' });
    }, true);
    if (game.online) {
      again.id = 'rematch-button';
      if (game.rematchVoted) { again.disabled = true; again.textContent = '已准备'; }
      if (game.opponentLeft) { again.disabled = true; again.textContent = '对手已离开'; }
      const status = document.createElement('small'); status.id = 'rematch-status'; status.className = 'result-caption';
      status.textContent = game.rematchVotes ? `再战准备 ${game.rematchVotes}/${game.rematchRequired}` : ''; body.append(status);
    }
    actions.append(again, button('回放', startReplay), button('主菜单', home));
  }
  body.append(actions); body.querySelector('button')?.focus();
}
function closeModal() {
  if (modal === 'result') return;
  if (modal === 'online') networkAttempt++;
  if (modal === 'bindings') { bindingTarget = ''; openModal('settings', bindingReturn); return; }
  if (modal === 'onlineWait') { home(); return; }
  if (previous === 'pause') { openModal('pause'); return; }
  modal = ''; previous = ''; show($('modal'), false); clearInput(); last = 0; accumulator = 0;
  if (modalReturnFocus?.isConnected && modalReturnFocus.getClientRects().length) modalReturnFocus.focus();
  modalReturnFocus = null;
}
$('quick').onclick = openLobby; $('practice').onclick = () => start('practice');
$('lobby-back').onclick = closeLobby; $('lobby-start').onclick = () => start('match');
$('jersey-number').addEventListener('input', e => {
  const n = Number(e.target.value); if (!Number.isFinite(n) || n < 0 || n > 99) return;
  settings.number = Math.round(n); save(); $('preview-role').textContent = `${ROLES[settings.role].name} / ${String(settings.number).padStart(2,'0')}`;
});
$('jersey-number').addEventListener('change', e => { e.target.value = settings.number; });
$('career-top').onclick = () => openModal('career');
$('online-top').onclick = () => openModal('online');
$('help-top').onclick = () => openModal('help'); $('settings-top').onclick = () => openModal('settings');
$('pause').onclick = () => openModal('pause'); $('modal-close').onclick = closeModal;
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(); });
for (const [id, action] of [['act-pass', 'pass'], ['act-skill', 'skill'], ['act-switch', 'switch'], ['act-fake','fake'], ['act-stepback','stepback'], ['act-finish','finish'], ['act-screen','screen'], ['act-alley','alley']]) {
  $(id).onclick = () => performAction(action);
}
const postButton = $('act-post');
postButton.addEventListener('pointerdown', e => { if (e.button === 0 && game && !modal) { e.preventDefault(); postButton.setPointerCapture(e.pointerId); postPointers.add(e.pointerId); } });
for (const event of ['pointerup','pointercancel','lostpointercapture']) postButton.addEventListener(event, e => postPointers.delete(e.pointerId));
const shootButton = $('act-shoot');
shootButton.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !game || modal) return; e.preventDefault(); shootButton.setPointerCapture(e.pointerId);
  shotInputs.start(`pointer:${e.pointerId}`, game.control, game);
});
shootButton.addEventListener('pointerup', e => shotInputs.end(`pointer:${e.pointerId}`, game));
for (const event of ['pointercancel','lostpointercapture']) shootButton.addEventListener(event, e => shotInputs.end(`pointer:${e.pointerId}`, game, true));
window.addEventListener('keydown', e => {
  if (graphicsLost) { if (e.code !== 'Enter' && e.code !== 'Space') e.preventDefault(); return; }
  if (modal && e.code === 'Tab') {
    const items = [...document.querySelector('.modal').querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')]
      .filter(el => el.getClientRects().length);
    if (!items.length) { e.preventDefault(); return; }
    const index = items.indexOf(document.activeElement);
    if (e.shiftKey && index <= 0) { e.preventDefault(); items.at(-1).focus(); }
    else if (!e.shiftKey && (index < 0 || index === items.length-1)) { e.preventDefault(); items[0].focus(); }
    return;
  }
  if (modal === 'bindings' && bindingTarget) {
    e.preventDefault(); if (e.repeat) return;
    if (e.code === 'Escape') { openModal('bindings','settings'); return; }
    const conflict = Object.entries(settings.bindings).some(([action,key]) => action !== bindingTarget && key === e.code);
    if (!validBinding(e.code, bindingTarget) || conflict) { $('binding-note').textContent = '该键不可用或已被占用。请按其他键。'; return; }
    settings.bindings[bindingTarget] = e.code; save(); refreshBindings(); openModal('bindings','settings'); return;
  }
  if (replay) {
    if (e.code === 'Escape') { e.preventDefault(); exitReplay(); }
    else if (e.code === 'Space' && !e.repeat) { e.preventDefault(); $('replay-play').click(); }
    return;
  }
  if (e.code === 'Escape') {
    if (e.repeat) return; e.preventDefault();
    if (modal) closeModal(); else if (game && !game.ended) openModal('pause'); else if (lobby) closeLobby();
    return;
  }
  if (modal || !game || game.ended) return;
  // Keyboard navigation keeps focused HUD buttons usable with Enter and Space.
  if (['Enter','Space'].includes(e.code) && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible') && e.target.closest('.hud')) {
    if (e.target === shootButton) {
      e.preventDefault(); if (!e.repeat) { held.add(e.code); shotInputs.start(`key:${e.code}`, game.control, game); }
    } else if (e.target === postButton) {
      e.preventDefault(); postFocusKeys.add(e.code);
    }
    return;
  }
  const secondKeys = game.local ? [...secondLayout, 'KeyM', ...Object.keys(secondCodes)] : [];
  if ([...Object.values(settings.bindings), 'ShiftLeft', 'ShiftRight', ...Object.keys(codes), ...secondKeys].includes(e.code)) {
    e.preventDefault(); if (held.has(e.code)) return; held.add(e.code);
    if (codes[e.code] === 'shoot') shotInputs.start(`key:${e.code}`, game.control, game);
    else if (codes[e.code]) performAction(codes[e.code]);
    if (game.local && secondCodes[e.code] === 'shoot') shotInputs.start(`key:${e.code}`, 1, game);
    else if (game.local && secondCodes[e.code]) game.press(secondCodes[e.code], 1);
  }
});
window.addEventListener('keyup', e => {
  postFocusKeys.delete(e.code);
  const wasHeld = held.delete(e.code);
  if (wasHeld) shotInputs.end(`key:${e.code}`, game);
});
window.addEventListener('blur', () => { clearInput(); if (game && !modal && !replay && !game.ended) openModal('pause'); });
function updateHud() {
  if (!game) return;
  const write = (id,value) => { const el=$(id), text=String(value); if (el.textContent !== text) el.textContent=text; };
  write('home-score',game.score[0]); write('away-score',game.score[1]);
  const seconds = game.mode === 'practice' ? Math.floor(game.time) : Math.ceil(game.remaining); write('clock',`${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`);
  const p = game.player(); write('player-name',`${String(p.number).padStart(2,'0')} / ${ROLES[p.role].short}`);
  const stamina=`${Math.round(p.stamina*100)}%`; if ($('stamina-fill').style.width !== stamina) $('stamina-fill').style.width=stamina;
  write('shot-clock',Math.ceil(game.shotClock));
  show($('shot-meter'), game.charge !== null);
  if (game.charge !== null) $('meter-cursor').style.left = `${Math.min(100, game.charge * 100)}%`;
  show($('shot-meter2'), game.charge2 !== null);
  if (game.charge2 !== null) $('meter-cursor2').style.left = `${Math.min(100, game.charge2 * 100)}%`;
  show($('clear-hint'), game.court === 'street' && !game.cleared);
  if (game.online) {
    const latency=session?.latency, status=$('network-status'), text=latency == null ? 'LAN · 连接中' : `LAN · ${latency} ms`;
    if (status.textContent !== text) status.textContent=text;
    status.classList.toggle('slow',latency != null && latency > 150);
  }
}
function renderTraining() {
  if (!trainingLog) return;
  $('training-rate').textContent = trainingLog.rate === null ? '—' : `${trainingLog.rate}%`;
  $('training-count').textContent = `${trainingLog.made} / ${trainingLog.attempts}`;
  const history = $('training-history'); history.replaceChildren();
  for (const shot of trainingLog.shots) {
    const mark = document.createElement('span');
    mark.className = shot.made === null ? 'pending' : shot.made ? 'made' : 'missed';
    mark.textContent = shot.made === null ? '·' : shot.made ? '✓' : '×';
    mark.setAttribute('aria-label', shot.made === null ? '出手中' : shot.made ? '命中' : '未中');
    history.append(mark);
  }
  const shot = trainingLog.shots.at(-1);
  $('training-detail').textContent = shot ? `${RELEASE_LABELS[shot.release]} · ${shot.distance.toFixed(1)} m` : '等待第一次出手';
}
function renderScene(gameState, preview, now, fps = 0) {
  if (graphicsLost) return;
  const interval = fps ? 1000/fps : 0, elapsed=now-lastRender;
  if (interval && elapsed < interval-0.5) return;
  lastRender=interval ? now - Math.max(0,elapsed % interval) : now;
  scene?.render(gameState,preview,now/1000,settings,!preview && !fps && !gameState?.replay);
}
function processEvents() {
  for (const e of game.drainEvents()) {
    if (trainingLog) {
      if (e.type === 'shot') { trainingLog.shoot(e); renderTraining(); }
      if (e.type === 'score' || e.type === 'miss') { trainingLog.resolve(e.type === 'score'); renderTraining(); }
    }
    if (e.type === 'start') continue;
    if (e.type === 'end') {
      if (!game.local) {
        const seat = game.online ? game.team : 0;
        career.played++; if (game.score[seat] > game.score[1-seat]) career.wins++; else if (game.score[seat] < game.score[1-seat]) career.losses++; else career.draws++;
        for (const key of ['attempts','made','steals','blocks','rebounds']) career[key] += game.stats[key]; saveCareer();
      }
      sound('end'); openModal('result'); continue;
    }
    if (e.type === 'score') {
      replayBuffer.mark(game.time);
      sound('score', e); toast(`${game.local ? `玩家 ${e.team + 1}` : e.team === (game.online ? game.team : 0) ? '我方' : '对手'} · ${e.text}`);
      scene?.pulse('score', { ...game.hoop(e.team), y: 3.05 }, e.team);
    }
    else {
      if (['pass', 'shot', 'steal', 'block', 'skill', 'miss', 'bounce'].includes(e.type)) sound(e.type, e.x == null ? null : e);
      if (['block','steal','skill'].includes(e.type)) scene?.pulse(e.type, { x: e.x ?? game.player().x, z: e.z ?? game.player().z, y: e.type === 'block' ? 1.7 : 0.2 }, e.team ?? 0);
      if (e.type === 'shot' && (e.shooter === game.control || (game.local && e.shooter === 1))) {
        const release = RELEASE_LABELS[e.release];
        const contest = CONTEST_LABELS[e.contest];
        const feedback = $('shot-feedback'); feedback.textContent = `${release} · ${contest}`;
        feedback.classList.toggle('precise', e.release === 'perfect'); show(feedback,true); feedbackUntil=performance.now()+1600;
      }
      if (['skill', 'ankle', 'screen', 'fake', 'clear', 'miss', 'rebound', 'steal', 'block', 'turnover', 'info'].includes(e.type)) toast(e.text);
    }
  }
}
function frame(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (replay) {
    replay.update(dt); $('replay-seek').value = replay.duration ? Math.round(replay.position/replay.duration*1000) : 0;
    $('replay-play').textContent = replay.playing ? '暂停' : '播放';
    renderScene(replay,false,now,replay.playing ? 0 : 20); requestAnimationFrame(frame); return;
  }
  const pad = padInput.poll(navigator.getGamepads?.());
  if (game && !game.ended) {
    if (pad.disconnected && shotInputs.has('pad')) { shotInputs.end('pad', game, true); if (!modal) openModal('pause'); }
    for (const action of pad.pressed) {
      if (action === 'pause') { if (modal === 'pause') closeModal(); else if (!modal) openModal('pause'); }
      else if (!modal && action === 'shoot') shotInputs.start('pad', game.control, game);
      else if (!modal) performAction(action);
    }
    for (const action of pad.released) if (action === 'shoot') shotInputs.end('pad', game, !!modal);
  }
  if (game?.online) {
    const input = modal ? { x: 0, z: 0, sprint: false } : moveInput(pad);
    if (!game.ended) session?.input(input);
    game.update(now,input); processEvents(); accumulator = 0;
  } else if (game && !modal && !game.ended) {
    accumulator += dt;
    const input = moveInput(pad);
    const [up,down,left,right] = secondLayout;
    const second = { x: Number(held.has(right)) - Number(held.has(left)), z: Number(held.has(down)) - Number(held.has(up)), sprint: held.has(secondSprint), post: held.has('KeyM') };
    while (accumulator >= 1 / 60) { game.step(1 / 60, input, second); accumulator -= 1 / 60; if (game.ended) break; }
    replayBuffer.capture(game);
    processEvents();
  } else accumulator = 0;
  if (game) updateHud();
  if (game && !modal && !game.ended && game.owner !== null) {
    const low = game.ball.y < .43; if (low && !ballWasLow) sound('bounce', game.ball); ballWasLow = low;
  } else ballWasLow = false;
  if (now > toastUntil) $('toast').classList.remove('show');
  if (now > feedbackUntil && !$('shot-feedback').classList.contains('hidden')) show($('shot-feedback'),false);
  renderScene(game,!game,now,!game ? 30 : modal ? 20 : 0);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
