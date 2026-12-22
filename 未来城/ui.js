/* NEON//DRIFT - city interface. Plain script: no server, font download or imports. */
(() => {
  'use strict';

  const settingsKey = 'neondrift.hud.future-city.preferences.v1';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const qualities = ['low', 'medium', 'high'];
  const dotColors = {
    npc: '#e3f6ff', guard: '#8aa7ff', shop: '#62ffce', cache: '#ffb850',
    hostile: '#ff615a', quest: '#dcff52', contract: '#ffc477', trial: '#65f6f0'
  };

  function preferences() {
    const safe = {
      sensitivity: 1, volume: .65, quality: 'medium', lookMode: 'move', invertY: false,
      reducedEffects: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    };
    try {
      const source = JSON.parse(localStorage.getItem(settingsKey));
      if (source && typeof source === 'object') {
        if (Number.isFinite(source.volume)) safe.volume = clamp(source.volume, 0, 1);
        if (Number.isFinite(source.sensitivity)) safe.sensitivity = clamp(source.sensitivity, .5, 2);
        if (qualities.includes(source.quality)) safe.quality = source.quality;
        if (['move','drag','lock'].includes(source.lookMode)) safe.lookMode = source.lookMode;
        if (typeof source.invertY === 'boolean') safe.invertY = source.invertY;
        if (typeof source.reducedEffects === 'boolean') safe.reducedEffects = source.reducedEffects;
      }
    } catch (_) { /* Sandboxed file URLs can still run with defaults. */ }
    return safe;
  }

  const bars = '<span class="nd-bars" aria-hidden="true"><b></b><b></b><b></b></span>';
  const key = text => '<kbd class="nd-key">' + text + '</kbd>';
  const kicker = text => '<div class="nd-kicker">' + bars + text + '</div>';

  // Original angular lettering; cut in two rows so it stays legible on a busy skyline.
  const logo = [
    '<div class="nd-logo"><svg viewBox="0 0 439 147" role="img" aria-label="NEON // DRIFT">',
    '<g transform="translate(32 1) skewX(-12)" fill="#f1f6ed" fill-rule="evenodd">',
    '<path d="M0 69V0H23L60 39V0H81V69H59L21 29V69Z"/>',
    '<path d="M90 0H168L159 17H113V26H157V42H113V52H167V69H90Z"/>',
    '<path d="M176 14L190 0H246L260 14V55L246 69H190L176 55ZM199 20V49L202 52H234L237 49V20L234 17H202Z"/>',
    '<path d="M269 69V0H292L329 39V0H350V69H328L290 29V69Z"/>',
    '<path fill="#dcff52" d="M356 69L371 0H386L371 69ZM377 69L392 0H407L392 69Z"/>',
    '<g transform="translate(0 76)" fill="#dcff52">',
    '<path d="M0 0H73L89 16V53L73 69H0ZM24 17V52H60L65 47V22L60 17Z"/>',
    '<path d="M98 0H176L188 12V34L176 46H169L193 69H163L141 47H122V69H98ZM122 17V30H162L165 27V20L162 17Z"/>',
    '<path d="M199 0H224V69H199Z"/>',
    '<path d="M234 0H315V18H258V29H306V46H258V69H234Z"/>',
    '<path d="M322 0H412L402 18H377V69H353V18H322Z"/>',
    '</g></g></svg></div><h1 class="nd-local-name">霓城<span>//</span>失序</h1>'
  ].join('');

  const base = [
    '<section id="nd-live" hidden aria-label="城市探索">',
    '<div class="nd-task"><div class="nd-task-head"><i class="nd-diamond"></i><span id="nd-mission"></span><small id="nd-stage"></small><span id="nd-timer"></span></div>',
    '<p id="nd-objective"></p><div id="nd-route"><i id="nd-bearing" aria-hidden="true">↑</i><div class="nd-route-copy"><span id="nd-route-cue"></span><span id="nd-distance"></span></div></div></div>',
    '<div class="nd-wealth"><button id="nd-touch-pause" data-nd-touch="pause" type="button" tabindex="-1" aria-label="暂停游戏"><i aria-hidden="true"></i>暂停</button><div class="nd-credits"><small>CR</small> <span id="nd-credits"></span></div>',
    '<div id="nd-rep"></div><div id="nd-heat" class="nd-heat">警戒 <span class="nd-heat-track"><i id="nd-heat-bar"></i></span><span id="nd-heat-num"></span></div></div>',
    '<div class="nd-radar"><canvas id="nd-map" width="320" height="320" aria-label="街区雷达，北朝上"></canvas>',
    '<div class="nd-location"><span id="nd-district"></span><time id="nd-clock"></time><span id="nd-weather" hidden></span></div></div>',
    '<div class="nd-state"><div id="nd-calm" hidden><i aria-hidden="true"></i>体况良好</div><div class="nd-vital" id="nd-hp"><b>生命</b><div class="nd-meter"><i id="nd-hp-bar"></i></div><output id="nd-hp-num"></output></div>',
    '<div class="nd-vital nd-stamina" id="nd-stamina"><b>体力</b><div class="nd-meter"><i id="nd-stamina-bar"></i></div><output id="nd-stamina-num"></output></div>',
    '<div class="nd-vital nd-ride" id="nd-ride" hidden><b id="nd-ride-status">潮行 07</b><div class="nd-meter"><i id="nd-ride-charge"></i></div><span id="nd-ride-power"></span><output id="nd-ride-speed"></output></div>',
    '<div class="nd-readout"><b id="nd-view"></b><button id="nd-touch-view" data-nd-touch="view" type="button" tabindex="-1"></button><span>' + key('V') + ' 切换</span><span>' + key('J') + ' 手账</span><span>' + key('Esc') + ' 暂停</span></div></div>',
    '<div id="nd-hostile" class="nd-hostile nd-centre" hidden><span id="nd-enemy"></span><div class="nd-meter"><i id="nd-enemy-bar"></i></div></div>',
    '<i id="nd-aim" class="nd-centre" aria-hidden="true"></i>',
    '<div id="nd-touch-pad" data-nd-touch="move" role="group" aria-label="移动方向盘，按住并向想走的方向滑动"><i aria-hidden="true"></i></div>',
    '<button type="button" id="nd-prompt" class="nd-centre" data-nd-touch="interact" tabindex="-1" hidden>' + key('E') + '<b class="nd-touch-caption" aria-hidden="true">互动</b><span id="nd-prompt-label"></span></button>',
    '<div id="nd-hint" class="nd-centre" hidden></div><div id="nd-wound"></div></section>',
    '<section id="nd-screen" hidden></section><section id="nd-extra" class="nd-modal" hidden role="dialog" aria-modal="true" aria-labelledby="nd-extra-title"></section>',
    '<div id="nd-notice" aria-live="polite"></div>'
  ].join('');

  function button(parent, label, action, primary = false, suffix = '') {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'nd-btn' + (primary ? ' primary' : '');
    el.textContent = label;
    const detail = document.createElement('span');
    detail.className = primary ? 'nd-go' : 'nd-end';
    detail.setAttribute('aria-hidden', 'true');
    detail.textContent = suffix || (primary ? '→' : '›');
    el.append(detail);
    el.addEventListener('click', action);
    parent.append(el);
    return el;
  }

  function show(el, visible) {
    if (el.hidden === !!visible) el.hidden = !visible;
  }

  function text(el, value) {
    const next = String(value ?? '');
    if (el.textContent !== next) el.textContent = next;
  }

  const bearings = ['前方','右前方','右侧','右后方','身后','左后方','左侧','左前方'];
  function routeSector(angle, previous) {
    // Hold the displayed word for an extra five degrees at either boundary;
    // the decorative arrow still follows the camera continuously.
    const turns = angle / (Math.PI/4);
    if (previous >= 0 && Math.abs(((turns-previous+4)%8+8)%8-4) <= .5+1/9) return previous;
    return ((Math.round(turns)%8)+8)%8;
  }

  function paintRoute(ui, goal, route, x, z, yaw) {
    show(ui.route,goal);
    if (!goal) {
      ui.route._cue = null;
      return;
    }
    const next = route?.next;
    const via = !!next && [next.x,next.z,goal.x,goal.z].every(Number.isFinite) &&
      Math.hypot(next.x-goal.x,next.z-goal.z) > .25;
    const aim = via ? next : goal, dx=aim.x-x, dz=aim.z-z;
    const leg = Math.hypot(dx,dz), angle = Math.atan2(dx,-dz)+yaw;
    const valid = Number.isFinite(leg) && Number.isFinite(angle);
    const knownRoute = Number.isFinite(route?.metres) && route.metres >= 0;
    const remaining = knownRoute ? route.metres :
      Number.isFinite(goal.distance) && goal.distance >= 0 ? Math.round(goal.distance) :
      Number.isFinite(goal.x-x) && Number.isFinite(goal.z-z) ? Math.round(Math.hypot(goal.x-x,goal.z-z)) : null;
    const length = remaining === null ? '' : !knownRoute && !via && leg>0 && leg<1 ? '直线不足 1 m' :
      (knownRoute ? '沿街剩余 ' : '直线 ')+remaining+' m';
    text(ui.distance,[goal.label,length].filter(Boolean).join(' / '));
    const id=goal.id ?? goal.label, px=via?aim.x:null, pz=via?aim.z:null;
    const last=ui.route._cue, same=last && last.id===id && last.px===px && last.pz===pz;
    const near=valid && leg < (same && last.near ? 1.25 : 1);
    show(ui.bearing,valid && !near);
    show(ui['route-cue'],valid);
    if (!valid) { ui.route._cue=null; return; }
    if (near) {
      text(ui['route-cue'],via ? '路点就在附近' : '目标就在附近');
      if (!same || !last.near) ui.route._cue={id,px,pz,sector:-1,near:true};
      return;
    }
    const sector=routeSector(angle,same ? last.sector : -1);
    if (!same || last.near || last.sector!==sector)
      ui.route._cue={id,px,pz,sector,near:false};
    text(ui['route-cue'],via ? '下一路点：'+bearings[sector]+' '+Math.round(leg)+' m' : '目标在'+bearings[sector]);
    const turn=angle.toFixed(3);
    if (ui.bearing._turn !== turn) {
      ui.bearing.style.transform='rotate('+turn+'rad)';
      ui.bearing._turn=turn;
    }
  }

  function meter(el, amount, max) {
    const value = 'scaleX(' + clamp(amount / (max || 100), 0, 1).toFixed(3) + ')';
    if (el._meter !== value) { el.style.transform = value; el._meter = value; }
  }

  const located = point => Number.isFinite(point?.x) && Number.isFinite(point?.z);
  const metres = (a, b) => Math.round(Math.hypot(a.x - b.x, a.z - b.z));
  const positionText = (p, t) => {
    const bearings = ['北','东北','东','东南','南','西南','西','西北'];
    const distance = metres(p, t);
    const bearing = Math.round(Math.atan2(t.x - p.x, p.z - t.z) * 4 / Math.PI);
    return distance ? bearings[(bearing + 8) % 8] + ' · ' + distance + ' m' : '就在这里';
  };
  const siteName = s => s.title || s.name || s.label;
  const siteColor = site => {
    switch (site.type) {
      case 'shop': case 'relay': return '#64ffc4';
      case 'cache': case 'shard': return '#ffb552';
      case 'quest': return '#dcff52';
      default: return '#ff96c2';
    }
  };

  // Bounded routing reused by the paused atlas and a throttled live guide.
  // Default clearance exceeds the player's collision radius; scooters need more.
  // Keep exact endpoints and fall back if the destination is out of range.
  function walkingLine(start, end, getBlock, radius=.62) {
    radius = Number.isFinite(radius) ? clamp(radius,.38,1.2) : .62;
    if (!located(start) || !located(end) || metres(start,end) > 360) return null;
    const axis = (a,b) => {
      const values = new Set([a,b]);
      for (let n = Math.floor(Math.min(a,b))-26; n <= Math.ceil(Math.max(a,b))+26; n++) values.add(n);
      return Array.from(values).sort((u,v) => u-v);
    };
    const xs = axis(start.x,end.x), zs = axis(start.z,end.z);
    const w = xs.length, h = zs.length;
    const walls = [];
    for (let i = Math.floor(xs[0]/96); i <= Math.floor(xs[w-1]/96); i++) {
      for (let j = Math.floor(zs[0]/96); j <= Math.floor(zs[h-1]/96); j++) {
        const data = getBlock(i,j);
        if (!data) return null;
        for (const box of data.blockers) {
          const x0 = i*96+box.x0-radius, x1 = i*96+box.x1+radius;
          const z0 = j*96+box.z0-radius, z1 = j*96+box.z1+radius;
          if (x0 <= xs[w-1] && x1 >= xs[0] && z0 <= zs[h-1] && z1 >= zs[0]) {
            walls.push({x0,x1,z0,z1});
          }
        }
      }
    }

    // Slab test for direct routes and smoothing around corners.
    const clear = (a,b) => {
      const dx = b.x-a.x, dz = b.z-a.z;
      for (const box of walls) {
        if (Math.max(a.x,b.x) < box.x0 || Math.min(a.x,b.x) > box.x1 ||
            Math.max(a.z,b.z) < box.z0 || Math.min(a.z,b.z) > box.z1) continue;
        if (!dx || !dz) return false;
        const ax = (box.x0-a.x)/dx, bx = (box.x1-a.x)/dx;
        const az = (box.z0-a.z)/dz, bz = (box.z1-a.z)/dz;
        if (Math.max(0,Math.min(ax,bx),Math.min(az,bz)) <= Math.min(1,Math.max(ax,bx),Math.max(az,bz))) return false;
      }
      return true;
    };
    if (clear(start,end)) return [start,end];

    // A sentinel border removes bounds checks from breadth-first traversal.
    const parent = new Int32Array(w*h);
    for (let x=0;x<w;x++) parent[x] = parent[(h-1)*w+x] = -1;
    for (let z=0;z<h;z++) parent[z*w] = parent[z*w+w-1] = -1;
    for (const wall of walls) {
      const lo = xs.findIndex(x => x >= wall.x0);
      const after = xs.findIndex(x => x > wall.x1);
      for (let z=0;z<h;z++) {
        if (zs[z] >= wall.z0 && zs[z] <= wall.z1) parent.fill(-1,z*w+lo,z*w+(after<0 ? w : after));
      }
    }
    const origin = xs.indexOf(start.x)+w*zs.indexOf(start.z);
    const goal = xs.indexOf(end.x)+w*zs.indexOf(end.z);
    if (parent[origin] || parent[goal]) return null;
    const queue = new Int32Array(w*h), steps = [1,-1,w,-w];
    let head = 0, tail = 1;
    queue[0] = origin; parent[origin] = origin;
    while (head < tail && !parent[goal]) {
      const n = queue[head++];
      for (const delta of steps) {
        const next = n + delta;
        if (parent[next]) continue;
        parent[next] = n;
        queue[tail++] = next;
      }
    }
    if (!parent[goal]) return null;
    const cells = [];
    for (let n = goal; n !== origin; n = parent[n]) {
      cells.push({ x:xs[n%w], z:zs[Math.floor(n/w)] });
    }
    const route = [start];
    let here = start;
    while (cells.length) {
      let next = cells.length - 1;
      while (next > 0 && clear(here,cells[next-1])) next--;
      here = cells[next];
      route.push(here);
      cells.length = next;
    }
    return route;
  }

  // High-detail north-up plan. The game is paused while this exists; there is no
  // background frame loop. The same 96 m blocks and 192 m ward query drive the city.
  class WardMap {
    constructor(host, book) {
      this.book = book;
      this.host = host;
      this.player = book.state.player;
      this.blocks = new Map();
      this.colors = new Map((window.CityWorld?.palette || []).map(([name,c]) => [name,c]));
      host.innerHTML = '<canvas class="nd-plan" tabindex="0" aria-label="街区地图，北朝上。方向键平移，加减号缩放。地点也可在列表中选择。"></canvas>' +
        '<div class="nd-atlas-tools"><button aria-label="以玩家为中心">自己</button><button aria-label="以选中地点为中心">地点</button>' +
        '<button aria-label="缩小地图">−</button><button aria-label="放大地图">+</button></div>';
      this.canvas = host.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      const [home, focus, less, more] = host.querySelectorAll('button');
      home.onclick = () => this.center(this.player);
      focus.onclick = () => this.center(this.target);
      this.focusButton = focus;
      less.onclick = () => this.zoomBy(1 / 1.35);
      more.onclick = () => this.zoomBy(1.35);
      this.canvas.addEventListener('wheel', e => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY);
      }, { passive:false });
      this.canvas.onpointerdown = e => {
        if (e.button !== 0) return;
        this.canvas.setPointerCapture(e.pointerId);
        this.drag = { id:e.pointerId, x:e.clientX, y:e.clientY, ox:this.x, oz:this.z, moved:false };
      };
      this.canvas.onpointermove = e => {
        const d = this.drag;
        if (d && d.id === e.pointerId) {
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          d.moved = true;
          this.x = d.ox - dx / this.scale;
          this.z = d.oz - dy / this.scale;
          this.requestDraw();
        } else {
          const mark = this.nearest(e.offsetX, e.offsetY);
          this.canvas.style.cursor = mark ? 'pointer' : 'grab';
          this.canvas.title = mark ? siteName(mark.site) : '';
        }
      };
      this.canvas.onpointerup = e => {
        if (this.drag?.id !== e.pointerId) return;
        const mark = !this.drag.moved && this.nearest(e.offsetX, e.offsetY);
        this.drag = null;
        if (mark) this.book.selectSite(mark.site);
      };
      this.canvas.onlostpointercapture = this.canvas.onpointercancel = () => { this.drag = null; };
      this.canvas.onkeydown = e => {
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dz = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        if (dx || dz) {
          e.preventDefault();
          this.x += 48 * dx / this.scale; this.z += 48 * dz / this.scale;
          this.requestDraw();
        }
      };
      this.observer = new ResizeObserver(() => this.requestDraw());
      this.observer.observe(host);
      this.scale = 1;
      this.marks = [];
    }

    nearest(x, y) {
      let chosen, distance = 14;
      for (const mark of this.marks) {
        const d = Math.hypot(x - mark.x, y - mark.y);
        if (d < distance) { distance = d; chosen = mark; }
      }
      return chosen;
    }

    blockAt(i,j) {
      const key = i + ':' + j;
      if (!this.blocks.has(key)) {
        if (this.blocks.size >= 512) this.blocks.clear();
        this.blocks.set(key,window.CityWorld?.blockPlan?.(i,j));
      }
      return this.blocks.get(key);
    }

    select(target) {
      this.target = located(target) ? target : null;
      this.path = walkingLine(this.player,this.target,(i,j) => this.blockAt(i,j));
      this.focusButton.disabled = !this.target;
      const p = this.player, t = this.target || p;
      // Fit both pins where possible. A remote tracked objective still gets a
      // useful local plan when the player has travelled many kilometres.
      const fitBoth = metres(p,t) < 680;
      const tx = fitBoth ? (p.x + t.x) / 2 : t.x;
      const tz = fitBoth ? (p.z + t.z) / 2 : t.z;
      const planWidth = Math.max(244, fitBoth ? Math.abs(t.x - p.x) + 108 : 0);
      const planHeight = Math.max(164, fitBoth ? Math.abs(t.z - p.z) + 105 : 0);
      this.scale = clamp(Math.min(this.host.clientWidth / planWidth, this.host.clientHeight / planHeight), .4, 5);
      this.center({ x:tx, z:tz });
    }

    overview() {
      const points = [this.player, ...this.book.sites.filter(s => metres(s,this.player) < 410)];
      const xs = points.map(s => s.x), zs = points.map(s => s.z);
      const mid = values => (Math.max(...values) + Math.min(...values)) / 2;
      const span = values => Math.max(...values) - Math.min(...values);
      this.scale = clamp(Math.min(this.host.clientWidth / (span(xs)+90),
        this.host.clientHeight / (span(zs)+92)),.4,4);
      this.center({x:mid(xs),z:mid(zs)-7});
    }

    center(p) {
      if (!located(p)) return;
      this.x = p.x; this.z = p.z;
      this.requestDraw();
    }

    zoomBy(amount, anchorX = this.host.clientWidth / 2, anchorY = this.host.clientHeight / 2) {
      const next = clamp(this.scale * amount, .4, 7);
      this.x += (anchorX - this.host.clientWidth / 2) * (1 / this.scale - 1 / next);
      this.z += (anchorY - this.host.clientHeight / 2) * (1 / this.scale - 1 / next);
      this.scale = next;
      this.requestDraw();
    }

    requestDraw() {
      if (!this.frame && this.ctx) this.frame = requestAnimationFrame(() => {
        this.frame = null;
        if (this.canvas.isConnected) this.draw();
      });
    }

    destroy() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.observer.disconnect();
    }

    draw() {
      const c = this.ctx, scale = this.scale;
      const w = this.host.clientWidth, h = this.host.clientHeight;
      if (!w || !h || !located(this)) return;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw; this.canvas.height = ch;
      }
      c.setTransform(dpr,0,0,dpr,0,0);
      c.fillStyle = '#071824'; c.fillRect(0,0,w,h);
      const px = x => w / 2 + (x - this.x) * scale;
      const py = z => h / 2 + (z - this.z) * scale;
      const x0 = this.x - w / (2 * scale), z0 = this.z - h / (2 * scale);
      const x1 = this.x + w / (2 * scale), z1 = this.z + h / (2 * scale);
      const label = (title, x, y, color, align = 'left') => {
        c.fillStyle = color; c.textAlign = align; c.fillText(title,x,y);
      };
      const line = (x,y,ex,ey,color,width = 1) => {
        c.beginPath(); c.moveTo(x,y); c.lineTo(ex,ey);
        c.strokeStyle = color; c.lineWidth = width; c.stroke();
      };
      c.font = '600 13px "Microsoft YaHei",sans-serif';
      c.textBaseline = 'middle';
      for (let i = Math.floor((x0+96)/192); i <= Math.floor((x1+96)/192); i++) {
        for (let j = Math.floor((z0+96)/192); j <= Math.floor((z1+96)/192); j++) {
          const x = i*192 - 96, z = j*192 - 96;
          const name = this.book.district(x + 96,z + 96);
          const accent = this.colors.get(name) || '#69d6ec';
          c.fillStyle = accent + '0b';
          c.fillRect(px(x),py(z),192*scale,192*scale);
          c.strokeStyle = accent + '65'; c.lineWidth = 1;
          c.strokeRect(px(x),py(z),192*scale,192*scale);
          for (const bx of [x,x+96]) for (const bz of [z,z+96]) {
            if (bx > x1 || bz > z1 || bx + 96 < x0 || bz + 96 < z0) continue;
            c.fillStyle = accent + '0c';
            c.fillRect(px(bx+7),py(bz+7),82*scale,82*scale);
            const plan = scale > .54 && this.blockAt(bx / 96,bz / 96);
            if (!plan) {
              c.fillStyle = accent + '24';
              for (const dx of [11,53]) for (const dz of [11,53]) {
                c.fillRect(px(bx+dx),py(bz+dz),32*scale,32*scale);
              }
              continue;
            }
            // Actual indoor and outdoor footprints rather than uniform towers.
            for (const b of plan.blockers) {
              const xx = px(bx + b.x0), yy = py(bz + b.z0);
              const ww = (b.x1-b.x0)*scale, hh = (b.z1-b.z0)*scale;
              c.fillStyle = '#04101c7d'; c.fillRect(xx+2,yy+3,ww,hh);
              c.fillStyle = b.h ? accent + (b.h>60 ? '37' : '27') : '#f195c45f';
              c.fillRect(xx,yy,ww,hh);
              c.strokeStyle = b.h ? accent+'5c' : '#fba6db91'; c.lineWidth = .8;
              c.strokeRect(xx,yy,ww,hh);
              if (b.h && scale > 1.4) {
                c.strokeStyle = accent + '35'; c.strokeRect(xx+5,yy+5,ww-10,hh-10);
                line(xx+1,yy,xx+ww-1,yy,accent+'8a',1.4);
              }
            }
          }
          if (scale >= .62) {
            c.globalAlpha = .68;
            label(name,px(x) + 9, py(z) + 21,accent);
            c.globalAlpha = 1;
          }
        }
      }
      c.setLineDash([5,7]);
      for (let x = 96*Math.ceil(x0/96); x < x1; x += 96) line(px(x),0,px(x),h,'#c0eef337');
      for (let z = 96*Math.ceil(z0/96); z < z1; z += 96) line(0,py(z),w,py(z),'#c0eef337');
      c.setLineDash([]);
      if (x0 < 96 && x1 > 96) {
        const rail = px(96);
        line(rail,0,rail,h,'#1a2143',5);
        line(rail,0,rail,h,'#a594ff',2.2);
        for (let z = 96 * Math.ceil((z0+42)/96)-42; z <= z1; z += 96) {
          c.beginPath(); c.arc(rail,py(z),3.5,0,Math.PI*2);
          c.fillStyle = '#161d36'; c.fill(); c.strokeStyle = '#bbaeff'; c.lineWidth = 2; c.stroke();
        }
      }
      for (const place of this.book.state.places || []) {
        if (!located(place)) continue;
        c.lineWidth = 1;
        c.fillStyle = '#fa94c416'; c.strokeStyle = '#ff9ec466';
        c.fillRect(px(place.x-16),py(place.z-16),32*scale,32*scale);
        c.strokeRect(px(place.x-16),py(place.z-16),32*scale,32*scale);
      }
      const player = this.player, target = this.target;
      const ux = px(player.x), uy = py(player.z);
      const gx = target && px(target.x), gy = target && py(target.z);
      if (this.path) {
        c.beginPath(); c.lineJoin = 'round'; c.moveTo(ux,uy);
        for (const point of this.path) c.lineTo(px(point.x),py(point.z));
        c.strokeStyle = '#0d222b'; c.lineWidth = 4.5; c.stroke();
        c.strokeStyle = '#dcff52'; c.lineWidth = 2; c.stroke();
      } else if (target) {
        c.setLineDash([6,5]);
        line(ux,uy,gx,gy,'#def774a4',1.6);
        c.setLineDash([]);
      }
      this.marks.length = 0;
      const occupied = [[w-205,0,w,51],[0,0,48,55],[0,h-40,170,h],[ux-14,uy-15,ux+14,uy+15]];
      // Reserve all pin hit areas before placing text so a later marker
      // cannot cover a label that was already drawn.
      for (const site of this.book.sites) {
        const x = px(site.x), y = py(site.z);
        occupied.push([x-7,y-7,x+7,y+7]);
      }
      if (target) occupied.push([gx-9,gy-9,gx+9,gy+9]);
      const caption = (title,x,y,color) => {
        if (!title) return;
        const tw = c.measureText(title).width + 12;
        for (const [left,top] of [[x+14,y-11],[x-tw-14,y-11],[x-tw/2,y+14],[x-tw/2,y-36],[x+10,y-35],[x-tw-10,y+13]]) {
          const right = left+tw, bottom = top+22;
          if (left<4 || top<4 || right>w-4 || bottom>h-4) continue;
          if (occupied.some(([l,t,r,b]) => left<r+3 && right>l-3 && top<b+2 && bottom>t-2)) continue;
          occupied.push([left,top,right,bottom]);
          c.fillStyle = '#03101de6'; c.fillRect(left,top,tw,22);
          label(title,left + 6,top+11,color);
          break;
        }
      };
      if (target) caption(siteName(target),gx,gy,'#e9ff85');
      c.font = '12px "Microsoft YaHei",sans-serif';
      for (const site of this.book.sites) {
        const x = px(site.x), y = py(site.z);
        if (x < -10 || x > w+10 || y < -10 || y > h+10) continue;
        this.marks.push({ x,y,site });
        if (target && Math.hypot(x-gx,y-gy)<10) continue;
        const color = siteColor(site);
        c.save(); c.translate(x,y);
        c.fillStyle = '#03121e'; c.beginPath(); c.arc(0,0,7,0,Math.PI*2); c.fill();
        c.fillStyle = color;
        if (site.type === 'shop' || site.type === 'relay') {
          c.fillRect(-5,-1.5,10,3); c.fillRect(-1.5,-5,3,10);
        } else if (site.type === 'shard' || site.type === 'cache') c.fillRect(-4,-4,8,8);
        else { c.beginPath(); c.arc(0,0,4,0,Math.PI*2); c.fill(); }
        c.restore();
        if (scale > .85) caption(siteName(site),x,y,'#ddedf4');
      }
      if (target) {
        c.save(); c.translate(gx,gy); c.rotate(Math.PI*.25);
        c.fillStyle = '#07141d'; c.fillRect(-9,-9,18,18);
        c.strokeStyle = '#dcff52'; c.lineWidth = 2.5; c.strokeRect(-7,-7,14,14);
        c.fillStyle = '#dcff52'; c.fillRect(-3,-3,6,6); c.restore();
      }
      c.save(); c.translate(ux,uy); c.rotate(-(this.book.state.yaw || 0));
      c.beginPath(); c.moveTo(0,-13); c.lineTo(8,8); c.lineTo(0,4); c.lineTo(-8,8);
      c.closePath(); c.lineWidth = 2.5; c.strokeStyle = '#06111b'; c.stroke();
      c.fillStyle = '#70fff1'; c.fill(); c.restore();

      const length = scale > 4 ? 10 : scale > 2 ? 25 : scale > 1 ? 50 : 100;
      const end = 14 + length*scale;
      c.font = 'bold 12px Consolas,monospace';
      c.fillStyle = '#03131dd9'; c.fillRect(6,h-31,end+48,25);
      line(14,h-18,end,h-18,'#b8dce6',1.4);
      line(14,h-22,14,h-14,'#b8dce6'); line(end,h-22,end,h-14,'#b8dce6');
      label(length + ' m',end+7,h-18,'#dbeef2');
      c.fillStyle = '#03131dd9'; c.fillRect(8,8,28,40);
      label('N',22,19,'#b2fff6','center');
      c.fillStyle = '#b2fff6'; c.beginPath();
      c.moveTo(22,26); c.lineTo(29,42); c.lineTo(22,38); c.lineTo(15,42); c.fill();
    }
  }

  function append(parent, tag, css = '', content = '') {
    const node = document.createElement(tag);
    if (css) node.className = css;
    if (content !== '') text(node,content);
    parent.append(node);
    return node;
  }

  const stateLabel = { active:'进行中', available:'可接取', done:'已完成', locked:'未解锁' };
  const placeLabel = {
    shop:'商店', relay:'中继站', cache:'记忆碎片', shard:'记忆碎片', quest:'任务地点',
    guard:'巡逻', dock:'船坞', market:'夜市', archive:'书库', garden:'花房', station:'车站',
    rail:'轨道', hub:'枢纽', contracts:'邻里', observatory:'星台', canal:'水巷', trials:'骑行'
  };

  class FieldJournal {
    constructor(hud, direct) {
      this.hud = hud;
      this.direct = direct;
      this.selected = [];
      const el = hud.ui.extra;
      el.classList.add('nd-atlas');
      el.innerHTML = '<div class="nd-book">' +
        '<div class="nd-book-head"><div class="nd-book-brand"><h2 id="nd-extra-title">' + bars +
        '城市手账</h2><small></small></div><div class="nd-pages" role="tablist" aria-label="手账页面"></div>' +
        '<button class="nd-j-close">' + key('Esc') + (direct ? '关闭' : '返回') + '</button></div>' +
        '<div class="nd-book-main" id="nd-page" role="tabpanel"></div>' +
        '<div class="nd-book-foot"><div><span>' + key('Tab') + '切换焦点</span><span>' +
        key('Enter') + '选择</span><span>' + key('1–4') + '切换页面</span>' +
        '<span id="nd-zoom-help">' + key('− / +') + '缩放</span></div>' +
        '<button class="nd-j-back">' + key('J') + ' 继续游戏</button></div></div>';
      el.querySelector('.nd-j-close').onclick = () => this.close(direct);
      el.querySelector('.nd-j-back').onclick = () => this.close(true);
      this.main = el.querySelector('.nd-book-main');
      this.zoomHelp = el.querySelector('#nd-zoom-help');
      const nav = el.querySelector('.nd-pages');
      this.tabs = ['任务','街区地图','发现','阵营与记录'].map((name, i) => {
        const tab = append(nav,'button');
        tab.innerHTML = key(i+1) + name;
        tab.setAttribute('aria-label',name);
        tab.setAttribute('role','tab');
        tab.setAttribute('aria-controls','nd-page');
        tab.id = 'nd-page-' + i;
        tab.onclick = () => this.page(i);
        return tab;
      });
      this.sync();
      const district = this.state.district;
      text(el.querySelector('.nd-book-brand small'),[district?.name || district, this.state.time].filter(Boolean).join(' · '));
      this.page(0);
    }

    sync() {
      // Re-read tracked flags, progress and available destinations after each
      // action. No journal progress is fabricated or persisted independently.
      this.state = this.hud.last || {};
      this.log = this.state.journal || {};
      this.entries = this.log.entries || [];
      if (!this.entries.length && this.state.objective) {
        this.entries = [{ ...this.state.target, title:this.state.mission,
          state:'active', detail:this.state.objective, tag:this.state.stage, readonly:true }];
      }
      const sites = (this.state.sites || []).filter(located);
      for (const place of this.state.places || []) {
        if (!sites.some(s => s.id === place.id) && located(place)) {
          sites.push({ ...place, type:place.id, x:place.entryX ?? place.x, z:place.entryZ ?? place.z, readonly:true });
        }
      }
      const player = this.state.player;
      this.sites = located(player) ? sites.sort((a,b) => metres(a,player) - metres(b,player)) : [];
    }

    district(x,z) { return this.hud.actions.districtAt?.(x,z) || ''; }

    close(resume) {
      this.hud.closeExtra();
      if (resume) this.hud.actions.resume?.();
    }

    destroy() {
      this.plan?.destroy();
      this.hud.ui.extra.classList.remove('nd-atlas');
    }

    keys(e) {
      if (e.key === 'Escape' || e.code === 'KeyJ') {
        if (!e.repeat) this.close(e.code === 'KeyJ' || this.direct);
      } else if (/^[1-4]$/.test(e.key)) {
        if (!e.repeat) this.page(Number(e.key)-1);
      } else if (this.plan && ['+','=','-','_'].includes(e.key)) {
        this.plan.zoomBy(e.key === '-' || e.key === '_' ? 1 / 1.35 : 1.35);
      } else if (e.target === this.plan?.canvas && e.key.startsWith('Arrow')) {
        return false;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        this.page((this.current + (e.key === 'ArrowLeft' ? 3 : 1)) % 4);
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && this.rows?.includes(e.target)) {
        const next = clamp(this.rows.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1), 0, this.rows.length - 1);
        this.select(next,true);
      } else return false;
      return true;
    }

    page(index) {
      this.current = index;
      this.plan?.destroy();
      this.plan = null;
      this.rows = null;
      this.main.replaceChildren();
      for (const [i, tab] of this.tabs.entries()) {
        tab.setAttribute('aria-selected',String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      }
      this.tabs[index].focus({ preventScroll:true });
      this.main.setAttribute('aria-labelledby',this.tabs[index].id);
      show(this.zoomHelp, index < 2);
      if (index === 3) { this.ledger(); return; }
      const log = this.log;
      this.items = index === 0 ? this.entries : index === 1 ? this.sites : log.discoveries || [];
      const list = append(this.main,'div','nd-log');
      const intro = append(list,'div','nd-log-intro');
      if (index === 0) {
        append(intro,'strong','',log.title || this.state.mission);
        append(intro,'p','',log.summary || this.state.objective);
        const active = this.sites.find(site => site.tracked);
        if (active) {
          const link = append(intro,'button','nd-current-site','查看追踪地点 · ' + siteName(active) + ' →');
          link.onclick = () => this.selectSite(active);
        }
      } else if (index === 1) {
        append(intro,'strong','','地点索引 · ' + this.items.length);
        append(intro,'p','','选地点后点「追踪」，回到街上就能跟着指引走。实线是步行路线，虚线只指方向。');
      } else {
        append(intro,'strong','','发现记录 · ' + this.items.length);
        if (!this.items.length) append(intro,'p','','走近地标，记录这座城的故事。');
      }
      this.rows = this.items.map((row, i) => {
        const el = append(list,'button','nd-row');
        el.dataset.state = row.state || '';
        el.dataset.tracked = String(!!row.tracked);
        const status = stateLabel[row.state] || placeLabel[row.type] || '';
        const tags = [row.tracked && '追踪中',row.tag,status].filter(Boolean);
        append(el,'span','',[...new Set(tags)].join(' · ') || (index === 2 ? '记录 ' + (i+1) : '地标'));
        append(el,'small','',located(row) ? metres(this.state.player,row) + ' m' : '');
        append(el,'strong','',siteName(row));
        el.onclick = () => this.select(i,true);
        return el;
      });
      if (index < 2) {
        const spread = append(this.main,'div','nd-spread');
        this.plan = new WardMap(append(spread,'div','nd-cartography'),this);
        const legend = append(spread,'div','nd-atlas-key');
        legend.innerHTML = '<span><b style="color:#70fff1">▲</b>自己</span>' +
          '<span><b style="color:#dcff52">◇</b>已选</span><span><b style="color:#ff96c2">●</b>地点</span>' +
          '<span><b style="color:#64ffc4">+</b>商店 / 中继站</span><span><b style="color:#ffb552">■</b>碎片</span><span><b style="color:#bbaeff">━</b>云轨</span>';
        this.detail = append(spread,'div','nd-book-detail');
      } else {
        this.detail = append(this.main,'div','nd-record');
      }
      this.detail.setAttribute('aria-live','polite');
      let initial = this.selected[index];
      if (!this.items[initial]) initial = this.items.findIndex(item => item.tracked);
      if (initial < 0) initial = this.items.findIndex(item => item.state === 'active');
      this.select(Math.max(0,initial));
      if (index === 1 && !this.items.some(item => item.tracked)) this.plan.overview();
    }

    selectSite(site) {
      const i = this.sites.indexOf(site);
      if (i < 0) return;
      if (this.current !== 1) this.page(1);
      this.select(i,true);
    }

    select(i, focus = false) {
      this.selected[this.current] = i;
      const item = this.items[i];
      this.rows.forEach((row,n) => row.setAttribute('aria-current',String(i === n)));
      const active = this.rows[i];
      if (focus && active) active.focus({preventScroll:true});
      if (active) active.scrollIntoView({block:'nearest',inline:'nearest'});
      this.detail.replaceChildren();
      if (this.current === 2) { this.record(item); return; }
      const copy = append(this.detail,'div','nd-book-copy');
      if (!item) {
        this.plan.select(null);
        append(copy,'p','','移动到街区后再查看附近地点。');
        return;
      }
      append(copy,'h3','',siteName(item));
      if (located(item)) {
        const name = this.district(item.x,item.z);
        append(copy,'small','',[name,positionText(this.state.player,item)].filter(Boolean).join(' · '));
      }
      if (item.detail) append(copy,'p','',item.detail);
      this.plan.select(item);
      if (this.plan.path) {
        const line = this.plan.path;
        let length = 0;
        for (let n = 1; n < line.length; n++) {
          length += Math.hypot(line[n].x-line[n-1].x,line[n].z-line[n-1].z);
        }
        const distance = copy.querySelector('small');
        if (distance && Math.round(length) > metres(this.state.player,item) + 2) {
          distance.append(' · 步行约 ' + Math.round(length) + ' m');
        }
      }
      if (copy.scrollHeight > copy.clientHeight + 1) copy.tabIndex = 0;
      const eligible = !!item.tracked || (located(item) && item.available !== false &&
        !['done','locked'].includes(item.state));
      if (!eligible || item.readonly || item.id == null || !this.hud.actions.track) return;
      const label = item.tracked ? '取消追踪' : '追踪';
      const track = button(this.detail,label,() => {
        this.hud.actions.track(item.id,!!item.tracked);
        this.sync();
        this.page(this.current);
        const action = this.detail.querySelector('button');
        action?.focus({preventScroll:true});
        action?.scrollIntoView({block:'nearest',inline:'nearest'});
      },true,item.tracked ? '×' : '→');
      track.setAttribute('aria-pressed',String(!!item.tracked));
      track.dataset.track = item.id;
    }

    record(item) {
      const panel = this.detail;
      if (!item) {
        append(panel,'h3','','还没有记录');
        append(panel,'p','','夜市的摊主、书库的馆员和听轨台都藏着一段旧城往事。靠近他们，就会在这里留下记录。');
        const first = this.sites.find(site => site.id === 'market');
        if (first) button(append(panel,'div','nd-stack'),'在地图上查看夜市',() => this.selectSite(first),true);
        return;
      }
      append(panel,'div','nd-kicker','CITY ARCHIVE');
      const title = siteName(item);
      append(panel,'h3','',title);
      // Decorative waveform, unique to the record title. No audio or assets required.
      let seed = 23;
      for (const ch of String(title)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
      let d = '';
      for (let i = 0; i < 105; i++) {
        seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
        const amp = 2 + Math.round(Math.sin(i / 105 * Math.PI) * 30 * (seed / 4294967296));
        d += 'M' + (2+i*5) + ' ' + (34-amp) + 'v' + amp*2;
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('class','nd-wave');
      svg.setAttribute('viewBox','0 0 525 68');
      svg.setAttribute('aria-hidden','true');
      svg.innerHTML = '<path stroke="#60e2dc" stroke-width="2" d="' + d + '"/>';
      panel.append(svg);
      append(panel,'p','',item.detail);
    }

    ledger() {
      const state = this.state, p = state.player || {};
      const panel = append(this.main,'div','nd-ledger');
      const left = append(panel,'div');
      append(left,'div','nd-kicker','CONTACTS');
      append(left,'h3','','阵营关系');
      const factions = this.log.factions || [];
      if (!factions.length) append(left,'p','','尚未建立阵营关系。');
      const relations = append(left,'dl');
      for (const {name,value} of factions) {
        const row = append(relations,'div','nd-standing');
        append(row,'dt','',name);
        append(row,'dd','',value);
        if (typeof value === 'number' && (name === '街坊信任' || name === '云轨工会')) {
          const progress = append(row,'meter');
          progress.min = 0; progress.max = 100; progress.value = value;
          progress.setAttribute('aria-label',name);
        }
      }
      if (factions.some(item => item.name === '街坊信任')) {
        append(left,'p','nd-contact-note','街坊信任达到 30，就能用联署争取试车许可。帮忙送信、试装花架都能增加信任。');
      }
      const right = append(panel,'div');
      append(right,'div','nd-kicker','STREET RECORD');
      append(right,'h3','','街头记录');
      const facts = append(right,'dl','nd-facts');
      const stats = [...(this.log.stats || [])];
      for (const [label,value] of [['等级',state.rank],['声望',state.reputation],['信用点',p.credits],['生命上限',p.maxHp]]) {
        if (value != null && !stats.some(s => s.label === label)) stats.push({label,value});
      }
      for (const {label,value} of stats) {
        const fact = append(facts,'div','nd-fact');
        append(fact,'dt','',label); append(fact,'dd','',value);
      }
    }
  }

  class CityHUD {
    constructor(callbacks = {}) {
      this.actions = callbacks;
      this.guide = window.CityGuidance ? new window.CityGuidance(walkingLine) : null;
      this.settings = preferences();
      this.overlay = document.getElementById('overlay');
      this.overlay.innerHTML = base;
      this.overlay.classList.toggle('nd-reduce', this.settings.reducedEffects);
      this.ui = Object.create(null);
      for (const el of this.overlay.querySelectorAll('[id^="nd-"]')) this.ui[el.id.slice(3)] = el;
      this.ctx = this.ui.map.getContext('2d');
      this.nextMap = 0;
      this.mode = 'boot';
      this.keys = event => this.handleKeys(event);
      window.addEventListener('keydown', this.keys, true);
    }

    handleKeys(e) {
      if (this.actions.photoActive?.()) return;
      if (this.mode === 'play' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const extra = this.isOptionsOpen();
      const scope = extra ? this.ui.extra : this.ui.screen;
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (this.book?.keys(e)) { stop(); return; }
      if (this.book && e.key.startsWith('Arrow') && e.target.matches('.nd-plan,.nd-book-copy')) return;
      if (!extra && this.mode === 'pause' && e.code === 'KeyJ') {
        stop();
        if (!e.repeat) this.journal();
        return;
      }
      if (extra && e.key === 'Escape') {
        stop();
        this.closeExtra();
        return;
      }
      if (!extra && this.mode === 'dialog' && /^[1-9]$/.test(e.key)) {
        stop();
        if (!e.repeat) scope.querySelectorAll('.nd-response')[Number(e.key) - 1]?.click();
        return;
      }
      // Ignore non-navigation keys before querying every control for a layout rectangle.
      const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
      if (e.key !== 'Tab' && e.key !== 'Enter' && !vertical) return;
      if (vertical && document.activeElement?.matches('input[type="range"]')) return;
      const controls = [...scope.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input, [tabindex="0"]:not(button)')]
        .filter(control => !control.disabled && !control.closest('[hidden],[inert]') && control.getClientRects().length);
      if (!controls.length) return;
      const index = controls.indexOf(document.activeElement);
      if (e.key === 'Tab' || vertical) {
        stop();
        const backwards = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
        const next = index < 0 ? (backwards ? controls.length - 1 : 0) :
          (index + (backwards ? -1 : 1) + controls.length) % controls.length;
        controls[next].focus();
      } else if (e.key === 'Enter') {
        stop();
        if (!e.repeat) {
          const active = controls[index];
          if (active) active.click();
          else (scope.querySelector('.nd-response') || controls[0]).click();
        }
      }
    }

    changeMode(mode) {
      if (this.saveToolsOpen) { this.saveToolsOpen = false; this.actions.cancelSave?.(); }
      this.book?.destroy();
      this.book = null;
      this.mode = mode;
      const { screen, live, extra } = this.ui;
      extra.hidden = true;
      extra.replaceChildren();
      screen.inert = false;
      screen.replaceChildren();
      screen.hidden = mode === 'play';
      live.hidden = mode !== 'play';
      screen.className = mode === 'dialog' ? 'nd-dialogue' : 'nd-front';
      screen.setAttribute('aria-label', mode === 'dialog' ? '对话' : '游戏菜单');
      screen.scrollTop = 0;
      if (mode !== 'play') this.ui.notice.replaceChildren();
      return screen;
    }

    lookHint() {
      return this.settings.lookMode === 'drag'
        ? '按住右键拖动或用方向键环视'
        : this.settings.lookMode === 'lock'
          ? '直接移动鼠标环视 · 靠近左右边缘连续转向 · Esc 暂停'
          : '移动鼠标环视 · 靠近左右边缘连续转向';
    }

    title(hasSave = false) {
      const screen = this.changeMode('title');
      const intro = !hasSave && this.ui.live.classList.contains('nd-touch-ready') &&
        window.matchMedia?.('(pointer: coarse)').matches
        ? '左侧摇杆移动，拖动右侧画面环视' : '穿过霓虹与人潮，选一条自己的路。';
      screen.innerHTML = '<div class="nd-panel">' + kicker('NIGHT SHIFT &nbsp; / &nbsp; OPEN CITY') + logo +
        '<p class="nd-strap">' + intro + '</p>' +
        '<div class="nd-stack"></div></div>' +
        '<div class="nd-floathelp"><div class="nd-look">' + this.lookHint() + '</div><div class="nd-keys"><span>' + key('WASD') + ' 移动</span><span>' +
        key('E') + ' 互动</span><span>' + key('V') + ' 切换视角</span><span>' + key('Esc') + ' 暂停</span></div></div>';
      const stack = screen.querySelector('.nd-stack');
      if (hasSave) {
        button(stack, '继续旅程', () => this.actions.continue?.(), true);
        button(stack, '新的旅程', () => this.confirmRestart(), false, 'NEW');
      } else button(stack, '进入霓城', () => this.actions.start?.(), true);
      this.menuBasics(stack);
      if (this.actions.reviewSave) button(stack,'存档工具',()=>this.savePanel(),false,'LOCAL');
    }

    menuBasics(stack) {
      button(stack, '操作指南', () => this.controls(), false, 'CONTROLS');
      button(stack, '游戏设置', () => this.options(), false, 'SETTINGS');
    }

    isFocusPause() {
      return this.mode === 'pause' && this.ui.screen.classList.contains('nd-focus-pause');
    }

    pause(cause = 'manual') {
      const screen = this.changeMode('pause');
      if (cause === 'focus') {
        screen.classList.add('nd-focus-pause');
        screen.setAttribute('aria-label', '暂时离开游戏');
        screen.innerHTML = '<section class="nd-reentry" aria-labelledby="nd-reentry-title">' +
          '<div class="nd-reentry-copy">' + kicker('STANDBY') +
          '<h2 id="nd-reentry-title">暂歇，街景已停住</h2><p class="nd-reentry-place" hidden></p></div>' +
          '<div class="nd-reentry-actions"></div></section>';
        const district = this.last?.district;
        const place = screen.querySelector('.nd-reentry-place');
        const name = typeof district === 'string' ? district : district?.name;
        text(place, name || '');
        show(place, name);
        const actions = screen.querySelector('.nd-reentry-actions');
        const resume = button(actions, '继续游戏', () => this.actions.resume?.(), true);
        button(actions, '暂停菜单', () => this.pause(), false);
        if (document.hasFocus()) resume.focus({preventScroll:true});
        return;
      }
      screen.innerHTML = '<div class="nd-panel">' + kicker('NEON // DRIFT') +
        '<h2 class="nd-shorttitle">已暂停</h2>' +
        '<div class="nd-stop"><div class="nd-stop-place"></div><p class="nd-stop-next"></p><small class="nd-stop-vitals"></small></div><div class="nd-stack"></div></div>';
      // Read the same snapshot as the journal. Pausing should explain where the player left off.
      const state = this.last || {}, player = state.player;
      const district = state.district?.name || (typeof state.district === 'string' ? state.district : '');
      text(screen.querySelector('.nd-stop-place'), [district, state.time, state.weather].filter(Boolean).join('  ·  '));
      text(screen.querySelector('.nd-stop-next'), state.objective || state.mission || '沿街探索，认识附近的人。');
      if (player) text(screen.querySelector('.nd-stop-vitals'), '生命 ' + Math.ceil(player.hp ?? 100) + '/' +
        (player.maxHp || 100) + '　体力 ' + Math.ceil(player.stamina ?? 100) + '/100');
      const stack = screen.querySelector('.nd-stack');
      const resume = button(stack, '继续游戏', () => this.actions.resume?.(), true);
      if (document.hasFocus()) resume.focus({preventScroll:true});
      button(stack, '城市手账', () => this.journal(), false, 'J / TAB');
      if (this.actions.photo) button(stack, '城市摄影', () => this.actions.photo(), false, 'K');
      this.menuBasics(stack);
      button(stack, '返回主菜单', () => this.actions.menu?.(), false, 'MENU');
    }

    play() {
      if (this.mode === 'play') return;
      if (this.mode === 'title' || this.mode === 'boot') this.welcomeUntil = performance.now() + 10000;
      this.changeMode('play');
      this.nextMap = 0;
    }

    gameOver() {
      const screen = this.changeMode('dead');
      screen.innerHTML = '<div class="nd-panel">' + kicker('SIGNAL LOST') +
        '<h2 class="nd-shorttitle nd-error">你倒下了</h2>' +
        '<p class="nd-strap">这座城还没到熄灯的时候。</p><div class="nd-stack"></div></div>';
      const stack = screen.querySelector('.nd-stack');
      button(stack, '重返街头', () => this.actions.respawn?.(), true);
      button(stack, '返回主菜单', () => this.actions.menu?.(), false, 'MENU');
    }

    dialog(data = {}) {
      const screen = this.changeMode('dialog');
      screen.innerHTML = '<div class="nd-dialogbox" role="dialog" aria-modal="true" aria-labelledby="nd-speaker">' +
        '<div class="nd-dialogtop"><h2>' + bars + '<span id="nd-speaker"></span></h2>' +
        '<button type="button" class="nd-exit">' + key('Esc') + ' 离开</button></div>' +
        '<p class="nd-line"></p><div class="nd-responses"></div></div>';
      text(screen.querySelector('#nd-speaker'), data.name || '街坊');
      const line = screen.querySelector('.nd-line');
      text(line, data.line);
      if (typeof data.exhibitArt === 'function') {
        const figure = document.createElement('figure');
        figure.className = 'nd-exhibit-art';
        const artReady = data.exhibitArt(figure);
        if (artReady !== false && figure.hasChildNodes()) line.after(figure);
      }
      screen.querySelector('.nd-exit').onclick = () => this.actions.closeDialog?.();
      const responses = screen.querySelector('.nd-responses');
      for (const [index, choice] of (data.choices || []).entries()) {
        const el = document.createElement('button');
        el.className = 'nd-response';
        el.type = 'button';
        el.innerHTML = '<span class="nd-digit"></span><span></span>';
        text(el.firstChild, String(index + 1).padStart(2, '0'));
        text(el.lastChild, choice.label);
        el.onclick = () => choice.action?.();
        responses.append(el);
      }
      (responses.firstElementChild || screen.querySelector('.nd-exit')).focus({ preventScroll: true });
    }

    closeDialog() { if (this.mode === 'dialog') this.play(); }

    isOptionsOpen() { return !this.ui.extra.hidden; }

    openExtra(tag, title, html) {
      const { screen, extra } = this.ui;
      this.oldFocus = document.activeElement;
      screen.inert = true;
      extra.innerHTML = '<div class="nd-slab">' + kicker(tag) +
        '<h2 id="nd-extra-title">' + title + '</h2>' + html + '<div class="nd-stack"></div></div>';
      extra.hidden = false;
      extra.scrollTop = 0;
      return extra.querySelector('.nd-stack');
    }

    journal(fromStreet = false) {
      if (this.mode !== 'pause' || this.isOptionsOpen() || !this.last?.player) return;
      this.oldFocus = document.activeElement;
      this.ui.screen.inert = true;
      this.ui.extra.hidden = false;
      this.ui.extra.scrollTop = 0;
      this.book = new FieldJournal(this,fromStreet);
    }

    closeExtra() {
      if (this.saveToolsOpen) { this.saveToolsOpen = false; this.actions.cancelSave?.(); }
      this.book?.destroy();
      this.book = null;
      this.ui.extra.hidden = true;
      this.ui.extra.replaceChildren();
      this.ui.screen.inert = false;
      if (this.oldFocus?.isConnected) this.oldFocus.focus({ preventScroll: true });
    }


    savePanel() {
      if (!this.actions.reviewSave || this.mode !== 'title') return;
      const html = '<p>本版使用独立存档，不会读取旧版进度。要接着玩，请先在旧版导出 JSON，再在这里核对导入。请把两版放在不同目录。文件仅留本机。</p>' +
        '<label class="nd-save-pick">选择本地 JSON 存档<input type="file" accept=".json,application/json" aria-label="选择本地 JSON 存档" data-save-source></label>' +
        '<p class="nd-save-status" role="status" aria-live="polite"></p>' +
        '<p class="nd-save-status" data-save-feedback role="status" aria-live="polite" hidden></p>';
      const stack = this.openExtra('LOCAL SAVE', '存档工具', html);
      this.saveToolsOpen = true;
      const form = this.ui.extra, input = form.querySelector('[data-save-source]');
      const status = form.querySelector('.nd-save-status');
      const feedback = form.querySelector('[data-save-feedback]');
      let ticket = null, epoch = 0;
      const open = () => this.saveToolsOpen && !form.hidden && form.contains(input);
      const message = value => { if (open()) text(status,value); };
      const showBackup = value => { if (open()) { text(feedback,value); show(feedback,value); } };
      const backup = button(stack,'导出当前进度',() => {
        try { const name = this.actions.exportSave?.(); showBackup(name ? '已请求下载：'+name+'。请在浏览器的下载记录中确认。' : '没有可导出的进度。'); }
        catch (error) { showBackup(error?.message || '未能导出存档。'); }
      }, false,'JSON');
      backup.disabled = !this.actions.hasPortableSave?.();
      const next = button(stack,'下一步：核对导入', () => {
        if (!ticket) return;
        next.hidden = true;
        confirm.hidden = false;
        message(ticket.summary+'\n确认导入将替换此浏览器的当前进度，所选原始文件不会被改动。建议先备份。');
        confirm.focus();
      },true);
      next.hidden = true;
      const confirm = button(stack,'确认导入并替换', () => {
        if (!ticket || !open()) return;
        try {
          this.actions.commitSave(ticket);
          this.closeExtra();
          this.title(true);
          this.notice('存档已导入，选择「继续旅程」即可开始。');
        } catch (error) {
          ticket = null;
          confirm.hidden = next.hidden = true;
          input.value = '';
          input.focus();
          message(error?.message || '导入失败，未能替换存档。');
        }
      },true);
      confirm.hidden = true;
      button(stack,'关闭', () => this.closeExtra(),false,'ESC');
      input.addEventListener('change',async () => {
        const request = ++epoch, file = input.files?.[0];
        showBackup('');
        this.actions.cancelSave?.();
        ticket = null;
        next.hidden = confirm.hidden = true;
        if (!file) { message('未选择文件。'); return; }
        message('正在检查存档，不会立即替换。');
        try {
          const review = await this.actions.reviewSave(file);
          if (!open() || request !== epoch) return;
          ticket = review;
          message(review.summary);
          next.hidden = false;
          next.focus();
        } catch (error) {
          if (!open() || request !== epoch) return;
          input.value = '';
          message(error?.message || '此文件不能作为存档导入。');
        }
      });
      input.focus({preventScroll:true});
    }

    confirmRestart() {
      const stack = this.openExtra('RESET', '开始新旅程？', '<p>新旅程会覆盖这个浏览器中的旧进度。</p>');
      button(stack, '保留原进度', () => this.closeExtra(), true).focus();
      button(stack, '确定重新开始', () => {
        this.closeExtra();
        if (this.actions.restart) this.actions.restart();
        else this.actions.start?.();
      });
    }

    controls() {
      const controls = [
        ['移动', 'WASD'], ['环视', this.settings.lookMode === 'drag' ? '右键拖动 / 方向键' : this.settings.lookMode === 'lock' ? '鼠标 / 边缘转向 / 方向键' : '移动鼠标 / 方向键'], ['冲刺', 'Shift'], ['跳跃', '空格'],
        ['交互', 'E'], ['近战', '左键 / F'], ['折叠车', 'B 展开或收车'], ['骑行', 'W 提速 / A D 转向 / 空格刹车'], ['倒车 / 加力', 'S / Shift'], ['视角', 'V'], ['选对话', '数字键'],
        ['城市手账', 'J / Tab'], ['切换手账页', '1–4'], ['快速存档', 'P'], ['静音', 'M'],
        ['暂停 / 返回', 'Esc'], ['选择', 'Enter'], ...(this.actions.photo ? [['城市摄影','K']] : [])
      ];
      const touchGuide = this.ui.live.classList.contains('nd-touch-ready') && window.matchMedia?.('(pointer: coarse)').matches
        ? '<p>触屏：左手滑动方向盘走路，右手拖动画面环视。靠近地点后点互动提示；点右上角「暂停」可打开手账。</p>' : '';
      const guide = controls.map(([label, keys]) => '<div>' + label + key(keys) + '</div>').join('');
      const stack = this.openExtra('CONTROLS', '操作指南',
        '<div class="nd-guide-content" tabindex="0" aria-label="按键与操作提示">' + touchGuide + '<div class="nd-guide">' + guide + '</div>' +
        '<p>' + (this.settings.lookMode === 'drag'
          ? '按住鼠标右键拖动环视。到达窗口边缘时，松开右键，把光标移回中间后再拖动。'
          : this.settings.lookMode === 'lock'
            ? '进入游戏后，画面内光标会隐藏，移动鼠标即可环视。靠近左右边缘并停留，可连续转过多圈；移回中间或移出画面即停止。不会锁住系统鼠标，也不需要授权。左键近战，Esc 暂停。'
            : '直接移动鼠标就能环视。靠近左右边缘可持续转向，移回中间停止。也可在设置中切换为按住右键拖动。') +
        '</p><p>雷达上方为北。黄色实线沿街绕行，虚线只提示方位。黄菱形是目标，青色旗是计时站，红色三角是敌人。</p></div>');
      button(stack, '返回', () => this.closeExtra(), true).focus({ preventScroll: true });
    }

    options() {
      const stack = this.openExtra('SETTINGS', '游戏设置',
        '<div class="nd-settings-fields">' +
        '<label class="nd-control"><span>鼠标灵敏度<output></output></span><input aria-label="鼠标灵敏度" type="range" min=".5" max="2" step=".05"></label>' +
        '<label class="nd-control"><span>音量<output></output></span><input aria-label="音量" type="range" min="0" max="1" step=".05"></label>' +
        '<div class="nd-control">环视方式<div class="nd-choices" data-mode="lookMode" aria-label="环视方式" role="group"></div></div>' +
        '<div class="nd-control">鼠标纵向<div class="nd-choices" data-mode="invertY" aria-label="鼠标纵向" role="group"></div></div>' +
        '<div class="nd-control">画面质量<div class="nd-choices" data-mode="quality" aria-label="画面质量" role="group"></div></div>' +
        '<div class="nd-control">减少闪烁与动效<div class="nd-choices" data-mode="reducedEffects" aria-label="减少闪烁与动效" role="group"></div></div>' + '</div>');
      const form = this.ui.extra;
      const change = (key, value) => {
        this.settings[key] = value;
        this.overlay.classList.toggle('nd-reduce', this.settings.reducedEffects);
        if (key === 'lookMode') {
          const hint = this.ui.screen.querySelector('.nd-look');
          if (hint) text(hint, this.lookHint());
          this.welcomeUntil = performance.now() + 7000;
        }
        try { localStorage.setItem(settingsKey, JSON.stringify(this.settings)); } catch (_) {}
        this.actions.settings?.({ ...this.settings });
      };
      form.querySelectorAll('input').forEach((input, index) => {
        const name = index ? 'volume' : 'sensitivity';
        const output = input.parentElement.querySelector('output');
        const refresh = () => text(output, index ? Math.round(input.value * 100) + '%' : Number(input.value).toFixed(2) + '×');
        input.value = this.settings[name];
        refresh();
        input.addEventListener('input', () => { refresh(); change(name, Number(input.value)); });
      });
      const choices = {
        lookMode: [['move', '移动鼠标'], ['drag', '右键拖动'], ['lock', '沉浸（免授权）']],
        invertY: [[false, '正常'], [true, '反转']],
        quality: qualities.map((value, index) => [value, ['低', '中', '高'][index]]),
        reducedEffects: [[false, '关'], [true, '开']]
      };
      for (const group of form.querySelectorAll('[data-mode]')) {
        const name = group.dataset.mode;
        for (const [value, label] of choices[name]) {
          const el = document.createElement('button');
          el.type = 'button';
          text(el, label);
          el.setAttribute('aria-pressed', String(value === this.settings[name]));
          el.onclick = () => {
            if (this.settings[name] !== value) change(name, value);
            for (const other of group.children) other.setAttribute('aria-pressed', String(other === el));
          };
          group.append(el);
        }
      }
      button(stack, '完成', () => this.closeExtra(), true);
      form.querySelector('input').focus({ preventScroll: true });
    }

    notice(message) {
      if (!message) return;
      const list = this.ui.notice;
      if (list.lastElementChild?.textContent === String(message)) return;
      if (list.childElementCount >= 3) list.firstElementChild.remove();
      const item = document.createElement('div');
      text(item, message);
      list.append(item);
      setTimeout(() => item.remove(), 3250);
    }

    hit() {
      if (this.settings.reducedEffects) return;
      this.ui.wound.classList.add('hit');
      clearTimeout(this.hitEnd);
      this.hitEnd = setTimeout(() => this.ui.wound.classList.remove('hit'), 95);
    }

    update(state) {
      // The in-game journal reads the last authoritative snapshot, even while paused.
      this.last = state;
      if (this.mode !== 'play') return;
      const ui = this.ui;
      const p = state.player || {};
      const hp = Math.max(0, Math.ceil(p.hp ?? 100));
      const stamina = Math.max(0, Math.ceil(p.stamina ?? 100));
      const heat = clamp(Math.round(p.heat || 0), 0, 100);
      const yaw = state.yaw || 0;
      const x = p.x || 0, z = p.z || 0;
      const now = performance.now();
      text(ui['hp-num'], hp);
      text(ui['stamina-num'], stamina);
      meter(ui['hp-bar'], hp, p.maxHp);
      meter(ui['stamina-bar'], stamina, 100);
      const bike = state.ride;
      show(ui.ride,bike);
      if (bike) {
        text(ui['ride-status'],bike.blocked ? '前方受阻' : bike.braking ? '刹车' : bike.reverse ? '倒车' : bike.boosting ? '加力' : '潮行 07');
        text(ui['ride-speed'],bike.kmh + ' km/h');
        text(ui['ride-power'],bike.boost + '%');
        meter(ui['ride-charge'],bike.boost,100);
      }
      ui.hp.classList.toggle('low', hp <= (p.maxHp || 100) * .3);
      text(ui.credits, Math.round(p.credits || 0));
      text(ui['heat-num'], heat);
      if (ui.heat.dataset.hot !== String(!!heat)) {
        ui.heat.dataset.hot = String(!!heat);
      }
      if (ui['heat-bar'].style.width !== heat + '%') ui['heat-bar'].style.width = heat + '%';
      const rep = state.reputation ?? p.reputation;
      const rank = state.rank ?? p.rank;
      text(ui.rep, [rank != null ? '等级 ' + rank : '', rep != null ? '声望 ' + rep : ''].filter(Boolean).join(' · '));
      text(ui.district, state.district?.name || state.district || '星环中枢');
      text(ui.clock, state.time);
      text(ui.weather, state.weather || '');
      show(ui.weather,state.weather);
      const view = state.firstPerson ? '第一人称' : '第三人称';
      text(ui.view, view);
      if (ui.live.classList.contains('nd-touch-camera-ready')) {
        const next = state.firstPerson ? '第三人称' : '第一人称';
        const changeView = ui['touch-view'], label = '切到' + next;
        if (changeView.textContent !== label) {
          changeView.textContent = label;
          changeView.setAttribute('aria-label', '当前' + view + '，切换到' + next);
        }
      }
      text(ui.mission, state.mission || '城市漫游');
      text(ui.stage, state.stage && state.stage !== 'OPEN' ? state.stage : '');
      show(ui.stage, ui.stage.textContent);
      ui.live.classList.toggle('third-person', !state.firstPerson);
      text(ui.objective, state.objective || '沿街探索，认识附近的人。');
      text(ui.timer, state.timer > 0 ? Math.ceil(state.timer) + ' 秒' : '');
      const goal = state.target;
      const route = this.guide?.get(state,now) || null;
      paintRoute(ui,goal,route,x,z,yaw);
      show(ui.prompt, state.prompt);
      text(ui['prompt-label'], state.prompt || '');
      const enemy = state.hostile;
      show(ui.hostile, enemy);
      if (enemy) {
        text(ui.enemy, enemy.name);
        meter(ui['enemy-bar'], enemy.hp, enemy.maxHp);
      }
      // Keep the horizon clear at rest, but reveal numbers immediately when they matter.
      const calm = !bike && !enemy && heat === 0 &&
        (p.hp ?? 100) >= (p.maxHp || 100) && (p.stamina ?? 100) >= 100;
      show(ui.calm,calm);
      show(ui.hp,!calm);
      show(ui.stamina,!calm && !bike);
      show(ui.heat,heat > 0 || !!enemy);
      const showHelp = !bike && !enemy && !state.prompt && now < this.welcomeUntil;
      show(ui.hint, showHelp);
      if (showHelp) {
        if (!this.hintMedia) this.hintMedia = window.matchMedia?.('(pointer: coarse)');
        const touch = this.hintMedia?.matches && ui.live.classList.contains('nd-touch-ready');
        text(ui.hint, touch ? '左手滑动方向盘走路，右手拖动画面环视' : 'WASD 移动　' + this.lookHint());
      }
      if (this.ctx && now >= this.nextMap) {
        this.nextMap = now + 85;
        this.map(x, z, yaw, state.mapPoints || [], goal, route);
      }
    }

    // Fixed north-up radar. Each 96 m block contains a cross-shaped pedestrian lane.
    map(x, z, yaw, points, goal, route) {
      const c = this.ctx;
      const circle = (r, fill, stroke) => {
        c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2);
        if (fill) { c.fillStyle = fill; c.fill(); }
        if (stroke) { c.strokeStyle = stroke; c.stroke(); }
      };
      c.setTransform(2, 0, 0, 2, 160, 160);
      c.clearRect(-80, -80, 160, 160);
      c.lineWidth = 1;
      circle(79, '#05111fea', '#8ba9b9');
      c.save();
      circle(72, '#102534');
      c.clip();
      c.fillStyle = '#294456';
      const ax = -(x % 96), az = -(z % 96);
      // Draw the same walls used by the guide instead of painting over the
      // open halls of large venues with the generic one-block street pattern.
      if (this.guide) {
        for (let i=Math.floor((x-72)/96);i<=Math.floor((x+72)/96);i++) {
          for (let j=Math.floor((z-72)/96);j<=Math.floor((z+72)/96);j++) {
            const block = this.guide.block(i,j);
            if (!block) continue;
            const baseX=i*96-x,baseZ=j*96-z;
            for (const box of block.blockers) {
              const bx=baseX+box.x0, bz=baseZ+box.z0;
              const right=baseX+box.x1, bottom=baseZ+box.z1;
              if (bx>72 || right< -72 || bz>72 || bottom< -72) continue;
              c.fillRect(bx,bz,Math.max(.65,right-bx),Math.max(.65,bottom-bz));
            }
          }
        }
      } else {
        for (let i=-2;i<2;i++) for (let j=-2;j<2;j++) {
          const bx=ax+i*96+10, bz=az+j*96+10;
          if (bx>72 || bz>72 || bx< -148 || bz< -148) continue;
          c.fillRect(bx,bz,34,34); c.fillRect(bx+42,bz,34,34);
          c.fillRect(bx,bz+42,34,34); c.fillRect(bx+42,bz+42,34,34);
        }
      }
      c.strokeStyle = '#7199aa66';
      c.setLineDash([3, 3]);
      c.beginPath();
      for (let i = -1; i <= 1; i++) {
        c.moveTo(-74, az + i * 96); c.lineTo(74, az + i * 96);
        c.moveTo(ax + i * 96, -74); c.lineTo(ax + i * 96, 74);
      }
      c.stroke();
      circle(36, null, '#83f4e229');
      if (goal) {
        c.setLineDash(route ? [] : [4, 4]);
        c.strokeStyle = route ? '#e0ff80' : '#e0ff80bf'; c.lineWidth = route ? 1.55 : 1.2;
        c.beginPath(); c.moveTo(0, 0);
        if (route) {
          for (let i=1;i<route.points.length;i++) c.lineTo(route.points[i].x-x,route.points[i].z-z);
        } else c.lineTo(goal.x-x,goal.z-z);
        c.stroke();
      }
      c.setLineDash([]);
      c.save();
      c.rotate(-yaw);
      const cone = c.createLinearGradient(0, 0, 0, -63);
      cone.addColorStop(0, '#76fff64d'); cone.addColorStop(1, '#76fff600');
      c.fillStyle = cone; c.beginPath(); c.moveTo(0, 0); c.lineTo(-42, -63); c.lineTo(42, -63); c.fill();
      c.restore();
      c.lineWidth = 1.2;
      c.strokeStyle = '#0b1723';
      for (const pt of points) {
        const dx = pt.x - x, dz = pt.z - z;
        if (dx * dx + dz * dz > 69 * 69 || (pt.type === 'quest' && goal)) continue;
        c.fillStyle = dotColors[pt.type] || dotColors.npc;
        c.beginPath();
        switch (pt.type) {
          case 'hostile':
            c.moveTo(dx, dz - 4.5); c.lineTo(dx + 4.5, dz + 3.5); c.lineTo(dx - 4.5, dz + 3.5); break;
          case 'shop':
            c.fillRect(dx - 1.5, dz - 4, 3, 8); c.fillRect(dx - 4, dz - 1.5, 8, 3); continue;
          case 'trial':
            c.moveTo(dx - 3.5, dz - 4); c.lineTo(dx + 4, dz - 4); c.lineTo(dx + 3, dz + .3);
            c.lineTo(dx - 2, dz + .3); c.lineTo(dx - 2, dz + 4); break;
          case 'contract':
            c.rect(dx - 3.5, dz - 4, 7, 8); break;
          case 'guard': case 'cache':
            c.rect(dx - 3, dz - 3, 6, 6); break;
          default: c.arc(dx, dz, pt.type === 'npc' ? 2.2 : 3.5, 0, Math.PI * 2);
        }
        c.closePath(); c.fill(); c.stroke();
      }
      if (goal) {
        const dx = goal.x - x, dz = goal.z - z;
        const distance = Math.hypot(dx, dz);
        const scale = Math.min(1, 64 / (distance || 1));
        if (distance < 10) circle(11, null, dotColors.quest);
        c.save(); c.translate(dx * scale, dz * scale); c.rotate(Math.PI / 4);
        c.fillStyle = dotColors.quest;
        c.fillRect(-4.5, -4.5, 9, 9); c.strokeRect(-4.5, -4.5, 9, 9);
        c.fillStyle = '#303922'; c.fillRect(-2, -2, 4, 4); c.restore();
      }
      c.rotate(-yaw);
      c.beginPath(); c.moveTo(0, -9); c.lineTo(6.5, 6); c.lineTo(0, 3); c.lineTo(-6.5, 6);
      c.closePath(); c.fillStyle = '#7dfffa'; c.lineWidth = 1.75; c.fill(); c.stroke();
      c.restore();
      circle(72, null, '#688090');
      c.fillStyle = '#061722'; c.fillRect(-7, -80, 14, 14);
      c.font = 'bold 10px monospace'; c.textAlign = 'center'; c.fillStyle = '#d2fcff';
      c.fillText('N', 0, -69);
      for (let i = 1; i < 12; i++) {
        c.save(); c.rotate(i * Math.PI / 6); c.fillStyle = i % 3 === 0 ? '#d0e7ee' : '#638396';
        c.fillRect(-.75, -78, 1.5, i % 3 === 0 ? 6 : 3); c.restore();
      }
    }

    destroy() {
      this.book?.destroy();
      window.removeEventListener('keydown', this.keys, true);
      clearTimeout(this.hitEnd);
      this.overlay.replaceChildren();
    }
  }

  window.CityHUD = CityHUD;
})();
