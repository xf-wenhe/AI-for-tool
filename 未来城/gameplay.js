/* NEON//DRIFT — street actors, public relays, contracts & Echo Protocol. */
(() => {
  'use strict';
  const T = THREE;
  const TAU = Math.PI * 2;
  const CYAN = 0x63f8ff, PINK = 0xff568e, AMBER = 0xffc65b, GREEN = 0x8effb1, GOAL = 0xdcff52;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const choice = (label, action = () => {}) => ({ label, action });
  const leave = () => choice('稍后再来');
  const streets = ['弦', '山葵', '北北', '老许', '小麦', '七里', '圭', '塔塔', '安生', '苏弥', '木星', '六号'];
  const coats = [0x40569c, 0xb04c75, 0x298d97, 0x7567b8, 0xb3793d, 0x25536b];
  const memories = [
    '「要是你还能听见，东边第一班车七点开。」',
    '「老街拆了，我把店门口那阵风铃录了下来。」',
    '「爸，今天我学会游泳了。海不是蓝色的。」',
    '「阁楼还有一箱胶片。背面写了你的名字。」',
    '「有人收到这首歌吗？这是我们最后一次合奏。」',
    '「今晚的月亮不收费。去天台看看吧。」'
  ];
  function hash(i, j, k = 0) {
    let x = Math.imul(i, 0x1f1f1f1f) ^ Math.imul(j, 0x741b8cd7) ^ Math.imul(k + 7, 0x469498d7);
    x = Math.imul(x ^ x >>> 16, 0x21f0aaad);
    return (x ^ x >>> 15) >>> 0;
  }
  function station(type, name, x, z, id) { return { type, name, x, z, id }; }
  function actor(role, name, x, z, seed) {
    const guard = role === 'guard', fixer = role === 'fixer', rival = role === 'rival';
    const maxHp = guard ? 105 : rival ? 96 : 72;
    return {
      role, name, x, z, seed, homeX: x, homeZ: z, hp: maxHp, maxHp,
      color: guard ? 0x283c6e : fixer ? 0x206e80 : rival ? 0xbd365e : role === 'shop' ? 0x397654 : coats[seed % coats.length],
      glow: guard ? 0x8bb9ff : fixer ? CYAN : rival ? PINK : role === 'shop' ? GREEN : [CYAN, PINK, AMBER][seed % 3],
      yaw: 0, phase: seed % 628 / 100, stride: 0, dir: seed & 2 ? -1 : 1,
      chase: false, down: 0, panic: 0, stagger: 0, wind: 0, cd: 0, swing: 0,
      lastD: 0, hold: 0, height: role === 'local' ? 0.93 + (seed % 11) * .012 : guard || rival ? 1.05 : 1
    };
  }

  class CityGameplay {
    constructor(scene, world, api) {
      this.world = world;
      this.api = api;
      this.p = api.player;
      this.art = new StreetRenderer(scene);
      this.restore(null);
    }
    reset() { this.restore(null); }
    track(id,cancel=false) {
      if (id==='harborlights') return this.harborlights?.track(!cancel) ?? false;
      // A book row can be cancelled even while the waterway overlays it.
      // Never clear a newer/different bookmark or the temporary waterway pin.
      if (cancel) return this.districts?.d.track===id ? this.districts.track('') : false;
      if (this.harborlights?.pin) this.harborlights.pin=false;
      if (id === 'contracts') return this.contracts?.track() ?? false;
      if (id === 'trials') return this.trials?.track() ?? false;
      if (this.signals?.owns(id)) return this.signals.track(id);
      return this.districts?.track(id) ?? false;
    }
    canTravel() { return !this.trials?.active && (this.districts?.canTravel() ?? false); }
    serialize() {
      // Fight animations and ordinary pedestrians are deliberately transient.
      return { ...this.story, job: this.job && { ...this.job }, found: [...this.found], civic:this.districts?.save() || this.civicFallback,
        spectrum:this.signals?.serialize() || this.spectrumFallback,
        contracts:this.contracts?.save(), exhibits:this.exhibits?.save(), trials:this.trials?.save(), rainwalk:this.rainwalk?.save(),workshop:this.rainwalk?.saveWorkshop(), nightarts:this.nightarts?.save(), harborlights:this.harborlights?.save(), dockright:this.dockRight?.save() };
    }
    restore(data) {
      const d = data || {};
      const value = (k, cap) => clamp(Math.floor(Number(d[k]) || 0), 0, cap);
      this.story = {
        stage: value('stage', 4), path: value('path', 2), ending: value('ending', 2),
        rep: value('rep', 99999), jobs: value('jobs', 99999), wins: value('wins', 99999),
        echoes: value('echoes', 99999), health: value('health', 2), power: value('power', 2),
        rescued: !!d.rescued
      };
      this.p.maxHp = 100 + 20 * this.story.health;
      this.p.hp = Math.min(this.p.maxHp, this.p.hp);
      this.p.heat = data ? clamp(+this.p.heat || 0, 0, 100) : 0;
      this.found = new Set(Array.isArray(d.found) ? d.found.slice(-128) : []);
      this.job = d.job && this.story.stage === 4 && [d.job.x,d.job.z,d.job.timer,d.job.pay].every(Number.isFinite)
        ? { ...d.job } : null;
      this.fixer = actor('fixer', '织雾', -1, 2.1, 8);
      this.rival = actor('rival', '锈鸦', 2, -24, 5);
      this.shop = actor('shop', '义体师 · 栗', 6.5, -7, 4);
      this.archive = station('archive', '积雨巷 · 记忆井', -5, -55, 'archive');
      this.tower = station('tower', '北环 · 广播阵列', 5, -95, 'tower');
      // Optional content augments v1 saves without changing previous fields.
      this.civicFallback=d.civic;
      this.spectrumFallback=d.spectrum;
      this.signals=window.CitySignals && window.CityDistricts ? new window.CitySignals(this,{actor},d.spectrum) : null;
      this.districts=window.CityDistricts ? new window.CityDistricts(this,{actor,station},d.civic) : null;
      this.trials=window.CityTrials ? new window.CityTrials(this,{station},d.trials) : null;
      this.contracts=window.CityContracts ? new window.CityContracts(this,{station},d.contracts) : null;
      this.rainwalk=window.CityRainwalk ? new window.CityRainwalk(this,{station},d.rainwalk,d.workshop) : null;
      this.harborlights=window.CityHarborLights ? new window.CityHarborLights(this,{station},d.harborlights) : null;
      this.dockRight=window.CityDockRight ? new window.CityDockRight(this,{actor,station},d.dockright) : null;
      this.nightarts=window.CityNightArts ? new window.CityNightArts(this,{station},d.nightarts) : null;
      this.exhibits=window.CityExhibits ? new window.CityExhibits(this,{station},d.exhibits) : null;
      this.duel = null;
      this.time = this.wait = this.combo = this.chain = this.hurt = this.alert = this.pop = 0;
      this.grid = null;
      this.cells = new Map();
      this.streetLife = window.CityStreetLife ? new window.CityStreetLife(this) : null;
      this.stream();
      this.update(0, 0);
    }
    respawn() {
      this.p.heat = this.wait = this.hurt = this.combo = this.chain = this.alert = 0;
      this.duel = this.job = null;
      this.nightarts?.stop();
      this.harborlights?.cancel(true);
      this.dockRight?.cancel();
      this.districts?.clearMotion();
      this.signals?.clear();
      this.trials?.clear();
      if (this.districts) {
        this.districts.d.recording = 0; this.districts.d.valve = 0;
      }
      for (const a of this.actors) this.resetActor(a);
      this.grid = null;
      this.stream();
    }
    resetActor(a) {
      Object.assign(a, { x:a.homeX, z:a.homeZ, hp:a.maxHp, chase:false, down:0,
        panic:0, stagger:0, wind:0, swing:0, cd:0, hold:0 });
    }
    finish(text, sound = 'accept') {
      this.api.sound(sound);
      this.api.notice(text);
      this.api.save();
    }
    say(a, line, choices) {
      this.api.sound('talk');
      this.api.dialog({ name:a.name, line, choices });
      return true;
    }
    stream() {
      // A rolling three-by-three window preserves actors on the shared streets.
      const cx = Math.round(this.p.x / 96), cz = Math.round(this.p.z / 96);
      const grid = cx + ':' + cz;
      if (grid === this.grid) return;
      this.grid = grid;
      const cells = new Map(), actors = [this.fixer, this.rival, this.shop], objects = [this.archive, this.tower];
      if (this.districts) {
        actors.push(...this.districts.people);
        objects.push(...this.districts.objects);
      }
      if (this.signals) {
        actors.push(this.signals.artist);
        this.signals.stream(cx,cz);
      }
      if (this.contracts) objects.push(...this.contracts.objects);
      if (this.rainwalk) objects.push(...this.rainwalk.objects);
      if (this.nightarts) objects.push(...this.nightarts.objects);
      this.harborlights?.stream(cx,cz,objects);
      if (this.exhibits) objects.push(...this.exhibits.objects);
      if (this.trials) objects.push(...this.trials.objects);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        const key = i + ':' + j, x = i * 96, z = j * 96;
        let cell = this.cells.get(key);
        if (!cell) {
          const seed = hash(i, j);
          cell = { people:[], objects:[
            station('relay', '街区中继站', x - 6, z + 6, key),
            station('cache', '记忆碎片', x + 26 + seed % 12, z - 5.2, key + '/a'),
            station('cache', '记忆碎片', x - 6, z + 21 + (seed >> 8 & 15), key + '/b')
          ] };
          for (let k = 0; k < 6; k++) {
            const n = hash(i, j, k), guard = k === 5;
            const offset = (k < 4 ? 16 + n % 25 : 4 + n % 8) * (k & 2 ? -1 : 1);
            const lane = (k < 2 ? 7.7 : -7.6) + (n % 9) * .08;
            const a = actor(guard ? 'guard' : 'local', guard ? '巡卫 ' + (10 + seed % 90) : streets[n % streets.length],
              x + (k % 2 ? lane : offset), z + (k % 2 ? offset : lane), n);
            a.axis = k % 2 ? 'z' : 'x';
            a.center = k % 2 ? z : x;
            cell.people.push(a);
          }
        }
        cells.set(key, cell);
        actors.push(...cell.people);
        objects.push(...cell.objects);
      }
      this.cells = cells;
      this.actors = actors;
      this.objects = objects;
      if (this.duel && !actors.includes(this.duel)) this.duel = null;
    }
    nearest(type) {
      let best = null, d = Infinity;
      for (const o of this.objects) {
        if (o.type !== type || this.found.has(o.id)) continue;
        const r = dist(o, this.p);
        if (r < d) { best = o; d = r; }
      }
      return best;
    }
    goal() {
      if (this.duel) return this.duel;
      if (this.job) return this.job;
      const civic=this.districts?.d;
      const harbor=this.harborlights?.pin&&!civic?.valve&&!civic?.recording;
      const selected = this.signals?.priority() || (harbor ?
        (this.trials?.active && this.trials.goal()) || (this.contracts?.run && this.contracts.goal()) || this.harborlights.next() :
        this.trials?.goal() || this.contracts?.goal() || this.districts?.goal());
      if (selected) return selected;
      switch (this.story.stage) {
        case 0: return this.fixer;
        case 1: return this.rival;
        case 2: return this.archive;
        case 3: return this.tower;
        default: return this.nearest('relay');
      }
    }
    focus() {
      const target = this.goal();
      let near = null, best = Infinity;
      const consider = a => {
        if (a.down || a.chase || a.panic || this.found.has(a.id)) return;
        const d = dist(this.p, a);
        if (d > (a.type==='pad'?2.05:3.6)) return;
        const primary = target === a || (a.type === 'relay' && this.job && a.x === target.x && a.z === target.z);
        const score = d - (primary ? 4 : a.type || a.role === 'shop' || a.site ? 1.25 : 0);
        if (score < best) { near = a; best = score; }
      };
      if (!this.duel) {
        for (const a of this.actors) consider(a);
        for (const o of this.objects) consider(o);
        this.signals?.interest(consider);
        if(!near&&this.dockRight)consider(this.dockRight.desk);
      }
      return near;
    }
    interact() {
      const a = this.focus(), s = this.story;
      if (!a) {
        this.api.notice(this.duel ? '对练中 · F / 鼠标左键出拳，拉开距离可退出' : '靠近人物或信标再按 E');
        return false;
      }
      if (a.role) { a.hold = 2; a.yaw = Math.atan2(this.p.x-a.x, this.p.z-a.z); }
      if (a.contract) return this.contracts.interact(a);
      if (a.harbor) return this.harborlights.interact(a);
      if (a.dockRight) return this.dockRight.interact();
      if (a.nightart) return this.nightarts.interact(a);
      if (a.rainwalk) return this.rainwalk.interact(a);
      if (a.exhibit) return this.exhibits.interact(a);
      if (a.trial) return this.trials.interact(a);
      if (a.signal) return this.signals.interact(a);
      if (a.site || a.type==='pad' || a.type==='recorder') return this.districts.interact(a);
      if (a === this.fixer && s.stage === 0) return this.say(a,
        '午夜前，环城公司要清掉旧街区的语音档案。最后一把钥匙在锈鸦手上。找他谈谈，把我们的声音带回来。', [
          choice('接下委托 · 回声协议', () => { s.stage = 1; this.finish('沿主路向北，找到锈鸦'); }),
          choice('这座城有什么？', () => this.say(a,
            '绿色十字是义体店，紫色晶片里藏着旧录音。市民可以约战；无故动手会引来巡卫。沿街每个路口都能找到中继站。',
            [choice('明白了', () => this.interact()), leave()])), leave()
        ]);
      if (a === this.fixer) return this.say(a,
        s.stage < 4 ? '记忆井在北环前的积雨巷。别让档案变成别人的商品。' :
        s.ending === 1 ? '楼下修鞋的阿伯听到了妻子的留言，站在雨里笑了好久。谢谢你。' :
        '公司给我们发了免费试听券。三十秒，连一句完整的晚安都放不下。', [choice('告别')]);
      if (a === this.rival && s.stage === 1) return this.say(a,
        '这把钥匙能打开所有人的过去。答应把录音免费还给旧街，或按街头的规矩，赢我一场。', [
          choice('承诺归还街区 · 和谈', () => this.key(1)),
          choice('公平对练 · 无警戒', () => this.challenge(a)), leave()
        ]);
      if (a === this.rival && s.stage === 0) return this.say(a, '要取钥匙？先去听听织雾怎么说。', [choice('离开')]);
      if (a === this.shop) return this.trade(a);
      if (a === this.archive && s.stage === 2) return this.say(a,
        '井底传来一段童声。「妈，我忘了回家的路。」可直接取回档案，也可花费 45 信用点修复受损录音。', [
          choice('取回档案', () => { s.stage = 3; this.finish('档案已取回 · 前往北环广播阵列', 'scan'); }),
          choice('修复全部录音 · 45', () => {
            if (!this.spend(45)) return;
            s.stage = 3; s.rescued = true; s.rep += 20;
            this.finish('「别怕，我在车站等你。」 · 声望 +20', 'scan');
          }), leave()
        ]);
      if (a === this.tower && s.stage === 3) return this.say(a,
        (s.path === 1 ? '你答应过锈鸦。' : '锈鸦说，决定权是你的。') +
        '归还档案，街区将长期补贴你的委托；卖给公司能立刻拿到更高报酬。', [
          choice('免费归还 · 180 信用点', () => this.broadcast(1)),
          choice('售予公司 · 360 信用点', () => this.broadcast(2)), leave()
        ]);
      if (a === this.tower || a === this.archive) return this.say(a,
        s.stage === 4 ? (s.ending === 1 ? '开放频率 07 · 居民免费接入' : '订阅频道 07 · 本段需付费收听') :
        '当前终端待机中。跟随任务标记寻找下一步。', [choice('断开')]);
      if (a.type === 'relay') return this.relay(a);
      if (a.type === 'cache') {
        this.found.add(a.id);
        if (this.found.size > 128) this.found.delete(this.found.values().next().value);
        const pay = this.districts?.d.letters === 4 ? 35 : 25;
        s.echoes++; s.rep += 4; this.p.credits += pay;
        if (this.districts?.d.track==='shard') this.districts.d.track='';
        this.finish('记忆碎片 +1 · 信用点 +'+pay, 'collect');
        return this.say(a, memories[(s.echoes-1) % memories.length],
          [choice('收录 · 已找到 ' + s.echoes + ' 段')]);
      }
      if (a.role === 'guard') return this.say(a, '对练前先征得对方同意。无故滋事会触发警戒，远离巡卫并等警戒消退。', [choice('知道了')]);
      const lines = ['我在给整座城录音。看到紫色碎片的话，捡起来听听。', '旧街快递又缺人了。去十字路口的中继站试试。', '你也来跑夜班？来场对练，活动一下。', '我妈的声音，存在了积雨巷那口井里。'];
      const line = this.streetLife?.line(a) || lines[a.seed%4];
      return this.say(a, a === this.rival ? '再比一次？这回我可不会手下留情。' : this.districts?.citizen(a,line) || line, [
        choice('来场街头对练', () => this.challenge(a)), choice('打个招呼离开')
      ]);
    }
    key(path) {
      this.story.stage = 2; this.story.path = path;
      this.story.rep += path === 1 ? 15 : 8;
      this.finish('取得声纹钥匙 · 前往积雨巷记忆井', 'collect');
    }
    broadcast(ending) {
      const s = this.story, keep = ending === 1, amount = keep ? 180 : 360;
      s.ending = ending; s.stage = 4;
      if (this.districts?.d.track==='echo') this.districts.d.track='';
      s.rep = Math.max(0, s.rep + (keep ? 45 : s.path === 1 ? -15 : 5));
      this.p.credits += amount;
      this.finish('回声协议完成 · 信用点 +' + amount + ' · 已解锁中继委托', 'complete');
      this.say(this.fixer, keep ? (s.rescued ? '那个孩子终于听见了妈妈的回答。' : '旧街今晚挤满了听录音的人。') +
        '街区同意为你每次中继委托追加 30 信用点。' : '你的酬金到账了。我们却要付钱才能听自己的声音。中继站还有活，你去吧。',
        [choice('继续探索城市'), ...(this.districts?[choice('追踪新委托 · 没有末班车',()=>this.track('night'))]:[])]);
    }
    spend(price) {
      if (this.p.credits < price) { this.api.notice('信用点不足 · 寻找紫色记忆碎片'); return false; }
      this.p.credits -= price;
      return true;
    }
    trade(a) {
      const s = this.story, p = this.p;
      const priceOf=(kind,n)=>this.districts?.discount(kind,n) ?? n;
      const offer = (label, price, fn) => choice(label + ' · ' + (price || '免费'), () => {
        if (!this.spend(price)) return;
        fn(); this.finish(label + ' · 完成', 'buy');
      });
      const items = [];
      if (p.hp < p.maxHp) items.push(offer('恢复全部生命', priceOf('care',20), () => { p.hp = p.maxHp; }));
      if (s.health < 2) items.push(offer('生命上限 +20', priceOf('health',90 + 40 * s.health), () => { s.health++; p.maxHp += 20; p.hp = p.maxHp; }));
      if (s.power < 2) items.push(offer('对练伤害 +6', priceOf('power',110 + 40 * s.power), () => { s.power++; }));
      items.push(choice('离开'));
      return this.say(a, '信用点 ' + p.credits + '    /    生命模块 ' + s.health + '/2    /    动力模块 ' + s.power + '/2。' +
        (items.length === 1 ? '状态完美。' : '更换生命模块会同时回满生命。'), items);
    }
    relay(a) {
      const s = this.story;
      const transit = Math.hypot(a.x,a.z) >= 145 && !this.p.heat && !this.job && !this.trials?.active
        ? [choice('免费乘环线返回起点', () => {
          if (this.api.returnHome) this.api.returnHome();
          else Object.assign(this.p,{ x:0, y:0, z:5 });
          this.update(0,this.time);
          this.finish('环线到站 · 欢迎回到旧街', 'scan');
        })] : [];
      if (s.stage < 4) return this.say(a, '跑单人频道尚未授权。先完成「回声协议」，随后可在任意中继站接取限时委托。', [...transit,choice('断开')]);
      if (this.job && this.job.x === a.x && this.job.z === a.z) {
        const amount = this.job.pay + Math.ceil(this.job.timer);
        this.job = null; s.jobs++; s.rep += 15; this.p.credits += amount; this.districts?.aid();
        this.finish('交付成功 · 信用点 +' + amount + ' · 声望 +15', 'complete');
        return this.say(a, '签收完毕。剩余时间已折算为奖金。', [
          choice('查看下一单', () => this.relay(a)), choice('稍事休整')
        ]);
      }
      if (this.job) return this.say(a, '正在运送声波样本。到标记的中继站按 E 交付，越快送达，奖金越高。', [
        choice('继续配送'), choice('取消本单', () => { this.job = null; this.finish('已取消配送', 'fail'); })
      ]);
      const i = (a.x + 6) / 96, j = (a.z - 6) / 96, n = hash(i, j, s.jobs) & 3;
      const order = long => {
        const dx = [1,0,-1,0][n], dz = [0,1,0,-1][n];
        const pay = (long ? 165 : 85) + (s.ending === 1 ? 30 : 0) + (this.districts?.d.policy===3?20:0) + (this.signals?.bonus||0), timer = long ? 39 : 27;
        return choice((long ? '跨区专送' : '邻街急件') + ' · ' + timer + '秒 / ' + pay, () => {
          this.job = { x:a.x + 96*(dx + (long ? dz : 0)), z:a.z + 96*(dz - (long ? dx : 0)),
            type:'delivery', name:'交付声波样本', timer, pay };
          this.finish('委托开始 · 到目标中继站按 E 交付');
        });
      };
      return this.say(a, '送达后每剩一秒奖励 1 信用点。' + (s.ending === 1 ? '报价已含街区补贴。' : '') +
        '已交付 ' + s.jobs + ' 单，找到 ' + s.echoes + ' 段记忆。', [order(false), order(true), ...transit, leave()]);
    }
    challenge(a) {
      if (this.p.heat > 0) { this.api.notice('警戒中 · 暂时不能对练'); return; }
      this.duel = a;
      Object.assign(a, { chase:true, panic:0, hp:a.maxHp, cd:1, wind:0, hold:0 });
      this.combo = this.chain = 0;
      this.api.sound('alert');
      this.api.notice('对练 · 靠近并面向对手，按 F 或鼠标左键出拳');
    }
    attack() {
      const p = this.p;
      if (this.wait > 0 || p.hp <= 0) return false;
      if (p.stamina < 13) {
        if (!this.pop) this.api.notice('体力不足 · 暂停冲刺以恢复');
        this.pop = .8;
        return false;
      }
      p.stamina -= 13;
      this.wait = .36;
      const dir = this.api.look();
      let best = 99, hit = null;
      for (const a of this.actors) {
        if (a.down || (this.duel && a !== this.duel)) continue;
        const d = dist(p, a);
        if (d > 2.35 || p.y > 1.9) continue;
        const dot = ((a.x - p.x)*dir.x + (a.z - p.z)*dir.z) / Math.max(.01, d);
        if (d > .58 && dot < .42) continue;
        const score = d - dot*.9 - (a.chase ? 1 : 0);
        if (score < best) { best = score; hit = a; }
      }
      if (!hit) { this.combo = this.chain = 0; return true; }
      const a = hit;
      if (a === this.fixer || a === this.shop || ((a.site || a.signal || a === this.rival) && this.duel !== a)) {
        this.api.notice('按 E 交谈 · 可向街坊或锈鸦发起对练');
        return true;
      }
      if (!this.duel) {
        if (p.heat <= 0) { this.api.sound('alert'); this.api.notice('街区警戒 · 巡卫正在赶来'); }
        if (!a.chase) this.districts?.witness();
        p.heat = Math.min(100, p.heat + (a.role === 'guard' ? 28 : 18));
        this.alert = 4;
        a.chase = true; a.panic = 0;
        for (const other of this.actors) {
          if (other.role === 'local' && !other.chase && !other.down && dist(other, a) < 16) other.panic = 4;
        }
      }
      this.combo = this.chain ? this.combo % 3 + 1 : 1;
      this.chain = 1;
      const damage = 24 + this.story.power * 6 + (this.combo === 3 ? 12 : 0);
      a.hp = Math.max(0, a.hp - damage);
      a.stagger = .16; a.wind = 0;
      this.api.sound('hit');
      if (this.combo === 3) this.wait = .58;
      if (a.hp) return true;
      a.down = 7; a.chase = false;
      if (a === this.duel) {
        this.duel = null;
        this.story.wins++;
        if (this.signals?.victory(a) || this.districts?.victory(a)) return true;
        if (a === this.rival && this.story.stage === 1) this.key(2);
        else {
          this.story.rep += 7; this.p.credits += 30;
          this.finish('对练获胜 · 信用点 +30 · 声望 +7', 'complete');
        }
      } else {
        this.story.rep = Math.max(0, this.story.rep - 5);
        this.api.notice('对方已倒地 · 脱离警戒后可正常交谈');
      }
      return true;
    }
    move(a, dx, dz, step, dt) {
      const len = Math.hypot(dx,dz);
      if (len < .01) return;
      const amount = Math.min(step, len) / len;
      const x = a.x + dx*amount, z = a.z + dz*amount;
      if (!this.world.isBlocked(x, a.z, .31)) a.x = x;
      if (!this.world.isBlocked(a.x, z, .31)) a.z = z;
      a.yaw = Math.atan2(dx,dz);
      a.phase += dt * (step > dt*2 ? 11 : 6);
      a.stride = 1;
    }
    tickActor(a, dt) {
      const p = this.p, dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
      a.lastD = d;
      a.stride = Math.max(0, a.stride - 6*dt);
      if (a.down > 0) {
        a.down -= dt;
        if (a.down <= 0) this.resetActor(a);
        return;
      }
      if (a === this.duel && d > 18) {
        this.duel = null;
        this.resetActor(a);
        this.api.notice('已离开对练范围 · 随时可以重试');
      }
      if (a.role === 'guard' && p.heat > 0 && d < 42 + p.heat*.22) a.chase = true;
      if (a.chase && a !== this.duel && (!p.heat || d > 65 || a.role === 'local' && d > 16)) {
        a.chase = false; a.wind = 0; a.hp = a.maxHp;
      }
      if (d > 105) return;
      a.stagger = Math.max(0,a.stagger-dt);
      a.cd = Math.max(0,a.cd-dt);
      a.hold = Math.max(0,a.hold-dt);
      a.swing = Math.max(0,a.swing-dt);
      if (a.stagger) return;
      if (a.chase) {
        a.yaw = Math.atan2(dx,dz);
        if (a.wind > 0) {
          a.wind -= dt;
          if (a.wind <= 0) {
            a.wind = 0; a.cd = .87; a.swing = .24;
            if (d < 2.1 && p.y < 1.25 && !this.hurt && p.hp > 0) {
              p.hp = Math.max(0,p.hp - (a.role === 'guard' ? 15 : a.role === 'rival' ? 12 : 8));
              this.hurt = .5;
              this.api.sound('hurt');
            }
          }
        } else if (d > 1.45) this.move(a,dx,dz,dt*(a.role === 'guard' ? 5.1 : 3.55),dt);
        else if (!a.cd) a.wind = .48;
        return;
      }
      if (a.panic > 0) {
        a.panic = Math.max(0, a.panic - dt);
        this.move(a,-dx,-dz,dt*4.1,dt);
        return;
      }
      if (!a.axis || a.hold || d < 2.95) {
        if (d < 12) a.yaw = Math.atan2(dx,dz);
        return;
      }
      if (this.streetLife?.step(a,dt)) return;
      const axis = a.axis, cross = axis === 'x' ? 'z' : 'x';
      const line = cross === 'x' ? a.homeX : a.homeZ;
      if (Math.abs(a[cross] - line) > .25) {
        this.move(a,a.homeX-a.x,a.homeZ-a.z,dt*2.2,dt);
      } else {
        if ((a[axis]-a.center)*a.dir > 44) a.dir = -a.dir;
        const speed = 1.05 + (a.seed%10)*.048;
        this.move(a,axis === 'x' ? a.dir : 0,axis === 'z' ? a.dir : 0,dt*speed,dt);
      }
    }
    update(dt, time, draw = true) {
      this.time = time;
      const p = this.p;
      this.stream();
      this.wait = Math.max(0,this.wait-dt);
      this.chain = Math.max(0,this.chain-dt);
      this.hurt = Math.max(0,this.hurt-dt);
      this.alert = Math.max(0,this.alert-dt);
      this.pop = Math.max(0,this.pop-dt);
      if (p.heat && !this.alert) {
        p.heat = Math.max(0,p.heat - 4.4*dt);
        if (!p.heat) this.api.notice('警戒解除');
      }
      if (this.job && (this.job.timer -= dt) <= 0) {
        this.job = null;
        this.finish('送达超时 · 在中继站重新接单', 'fail');
      }
      this.streetLife?.begin();
      for (const a of this.actors) this.tickActor(a,dt);
      this.districts?.update(dt);
      this.signals?.update(dt);
      this.trials?.update(dt);
      if (dt>0 && this.nightarts?.run) this.nightarts.update();
      if (dt>0 && this.harborlights?.run) this.harborlights.update(dt);
      if (dt>0 && this.dockRight?.run) this.dockRight.update(dt);
      if (draw) this.art.draw(this);
    }
    getHUD(streetGuide=true) {
      const s = this.story, goal = this.goal(), near = this.focus();
      const points = [];
      let enemy = null;
      for (const a of this.actors) {
        if (a.lastD > 90 || a.down) continue;
        if (a.chase && (!enemy || a.lastD < enemy.lastD)) enemy = a;
        points.push({ x:a.x, z:a.z, label:a.name, type:a.chase ? 'hostile' : a.role === 'shop' || a.role === 'guard' ? a.role : 'npc' });
      }
      for (const o of this.objects) {
        if (this.found.has(o.id) || dist(o,this.p) > 90 || !['relay','cache'].includes(o.type)) continue;
        points.push({ x:o.x, z:o.z, type:o.type === 'relay' ? 'shop' : 'cache', label:o.name });
      }
      const target = goal && { x:goal.x, z:goal.z, label:goal.name, distance:dist(this.p,goal), type:'quest' };
      const obj = ['与织雾交谈','找锈鸦取得声纹钥匙','前往记忆井取回档案','前往北环广播阵列',
        this.job ? '到目标中继站交付样本' : '前往任意中继站接单'];
      if (s.stage < 4 && !this.duel && target && target.distance > 200) obj[s.stage] += ' · 可从中继站返程';
      const civic=this.districts?.d;
      const extras=civic ? Number(civic.night===4)+Number(civic.letters>=3)+Number(civic.shelf)+Number(civic.song) : 0;
      const hud={
        mission:this.duel ? '街头对练' : s.stage < 4 ? '回声协议' : this.job ? '声波快递' : '自由探索',
        objective:this.duel ? '面向' + this.duel.name + ' · 左键或 F 出拳' : obj[s.stage],
        stage:s.stage < 4 ? '0' + (s.stage+1) + ' / 04' : 'OPEN',
        prompt:near ? (near.role ? '与' + near.name + '交谈' : near.type === 'cache' ? '拾取记忆碎片' : near.type==='pad' ? (civic?.valve?'试压':'查看')+near.name : near.contract || near.exhibit || near.trial || near.rainwalk || near.nightart || near.harbor || near.dockRight ? '查看' + near.name : '接入' + near.name) : '',
        target, mapPoints:points,
        hostile:enemy ? {name:enemy.name,hp:enemy.hp,maxHp:enemy.maxHp} : null,
        reputation:s.rep, rank:1 + Math.floor(s.rep/50),
        activities:s.jobs + s.wins + s.echoes + (s.stage === 4 ? 1 : 0) + extras,
        timer:this.job ? Math.ceil(this.job.timer) : null,
        ...this.districts?.hud()
      };
      this.signals?.appendHUD(hud);
      this.rainwalk?.appendHUD(hud);
      this.nightarts?.appendHUD(hud);
      this.harborlights?.appendHUD(hud,streetGuide);
      this.dockRight?.appendHUD(hud);
      this.exhibits?.appendHUD(hud);
      this.contracts?.appendHUD(hud);
      return this.trials?.appendHUD(hud) || hud;
    }
  }

  // Dynamic, allocation-free character posing in four instanced draw calls.
  class StreetRenderer {
    constructor(scene) {
      const lit = new T.MeshLambertMaterial({ color:0xffffff });
      const flat = new T.MeshBasicMaterial({ color:0xffffff, toneMapped:false });
      const dark = new T.MeshBasicMaterial({ color:0x090e18, transparent:true, opacity:.48, depthWrite:false });
      const cube = new T.BoxGeometry(), round = new T.CylinderGeometry(.5,.5,1,10);
      const inst = (geometry,material,count) => {
        const mesh = new T.InstancedMesh(geometry,material,count);
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        scene.add(mesh);
        return mesh;
      };
      this.body = inst(cube,lit,1800);
      this.round = inst(round,lit,450);
      this.neon = inst(cube,flat,950);
      this.shadow = inst(round,dark,110);
      this.all = [this.body,this.round,this.neon,this.shadow];
      this.root = new T.Object3D();
      this.part = new T.Object3D();
      this.matrix = new T.Matrix4();
      this.color = new T.Color();
    }
    pose(x,y,z,yaw=0,size=1) {
      this.root.position.set(x,y,z);
      this.root.rotation.y = yaw;
      this.root.scale.setScalar(size);
      this.root.updateMatrix();
    }
    piece(batch, tint, x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      const o = this.part;
      o.position.set(x,y,z); o.scale.set(w,h,d); o.rotation.set(rx,ry,rz);
      o.updateMatrix();
      this.matrix.multiplyMatrices(this.root.matrix,o.matrix);
      const n = batch.count++;
      batch.setMatrixAt(n,this.matrix);
      if (batch !== this.shadow) batch.setColorAt(n,this.color.setHex(tint));
    }
    sign(x,z,y,color,scale=1) {
      this.pose(x,y,z, this.t * 1.7, scale);
      this.piece(this.neon,color,0,0,0,.15,.15,.15,0,0,Math.PI*.25);
      this.piece(this.neon,color,0,-.21,0,.046,.07,.046);
    }
    person(a,active) {
      const b=this.body, n=this.neon, r=this.round, suit=0x152137, boots=0x0a1424;
      const close = a.lastD < 29, fixer = a.role === 'fixer', guard = a.role === 'guard';
      const c = a.stagger ? 0xffd0bd : a.color, light = a.chase ? 0xff4057 : a.glow;
      const darkHair = a.seed % 3 ? 0x201b31 : 0xdddde3;
      const skin = a.seed & 1 ? 0x99513f : 0xd59779;
      this.pose(a.x,.025,a.z,a.yaw,a.height);
      this.piece(this.shadow,0,0,.008,0,.87,.012,.62);
      if (a.down) {
        this.piece(b,c,0,.22,0,.47,.36,.79,-.15);
        this.piece(r,suit,0,.26,.48,.32,.33,.3);
        this.piece(n,light,0,.28,.62,.25,.05,.04);
        this.piece(b,boots,0,.11,-.56,.4,.2,.58);
        return;
      }
      const run = Math.sin(a.phase)*a.stride;
      const bob = Math.abs(run)*.048 + Math.sin(this.t*2.5+a.seed%57)*.012;
      const lean = a.stagger ? -.13 : a.swing ? .11 : a.wind ? -.05 : 0;
      const wide = guard ? .53 : fixer ? .42 : .46;
      for (let i=-1; i<=1; i+=2) {
        const leg = run*i, x=i*.122;
        this.piece(b,suit,x,.48,leg*.16,.185,.8,.215,-leg*.42);
        this.piece(b,boots,x,.113+Math.max(0,leg)*.08,leg*.33+.04,.195,.21,.31);
        if (close) {
          this.piece(b,0x334059,x,.42,leg*.18+.10,.145,.15,.067,-leg*.3);
          this.piece(n,light,x,.084+Math.max(0,leg)*.08,leg*.33+.193,.154,.018,.017);
        }
      }
      this.piece(b,suit,0,.91+bob,0,.434,.265,.29);
      this.piece(b,c,0,1.187+bob,lean,wide,.512,.32,lean*1.4);
      this.piece(b,suit,0,1.067+bob,.135+lean,.36,.153,.114);
      this.piece(r,boots,0,1.453+bob,lean,.445,.155,.415);
      this.piece(r,guard ? suit : skin,0,1.667+bob,.013+lean,.344,.34,.326);
      this.piece(r,guard ? 0x364969 : fixer ? 0xe6e6fc : darkHair,0,1.794+bob,lean,.4,.163,.38);
      this.piece(b,boots,0,1.683+bob,.145+lean,.338,.102,.08);
      this.piece(n,light,0,1.693+bob,.19+lean,.284,.033,.016);
      if (close) {
        this.piece(b,suit,0,1.211+bob,-.19+lean,.3,.38,.147);
        this.piece(n,light,0,1.255+bob,-.27+lean,.184,.036,.015);
        this.piece(b,boots,0,1.248+bob,.162+lean,.053,.407,.024);
        this.piece(n,light,-.123,1.318+bob,.169+lean,.116,.033,.018);
        this.piece(n,light,-.146,1.267+bob,.17+lean,.067,.013,.018);
        this.piece(b,0x385069,.203,1.015+bob,.097,.126,.168,.171);
        this.piece(b,suit,.174,1.677+bob,lean,.068,.18,.154);
        this.piece(n,light,.212,1.704+bob,lean,.018,.08,.079);
        if (fixer || a.seed%3 === 0) {
          this.piece(b,fixer ? 0xc2d8f5 : darkHair,-.15,1.657+bob,-.03+lean,.12,.41,.298,0,0,-.12);
          this.piece(b,fixer ? 0xdbe6ff : darkHair,.06,1.794+bob,.15+lean,.208,.12,.095,0,0,-.26);
        } else if (a.role === 'rival') {
          this.piece(b,c,0,1.895+bob,lean,.111,.15,.297,-.23);
        } else this.piece(b,c,0,1.783+bob,.16+lean,.394,.053,.21);
      }
      if (fixer || a.role === 'shop') {
        this.piece(b,c,0,.808+bob,-.117,.49,.58,.165,.15);
        this.piece(n,light,0,.551+bob,-.23,.424,.027,.024);
        this.piece(b,fixer ? 0xa24972 : 0x213a49,0,1.457+bob,.122+lean,.47,.132,.267,0,0,-.1);
        this.piece(b,c,.206,.788+bob,.05,.112,.48,.266,0,0,.17);
      }
      for (let i=-1;i<=1;i+=2) {
        const ang = a.swing && i === 1 ? 1.65 : a.wind ? (i === 1 ? -.58 : .88) :
          a.chase ? .82 : .1-run*i*.54;
        const x=i*(wide*.5+.067), y=1.373+bob;
        this.piece(b,c,x,y-.134*Math.cos(ang),lean+.134*Math.sin(ang),.173,.34,.223,-ang);
        this.piece(b,suit,x,y-.421*Math.cos(ang),lean+.421*Math.sin(ang),.154,.278,.191,-ang);
        this.piece(b,boots,x,y-.58*Math.cos(ang),lean+.58*Math.sin(ang),.16,.164,.178,-ang);
        if (close) this.piece(n,light,x,y-.489*Math.cos(ang),lean+.489*Math.sin(ang),.16,.035,.195,-ang);
      }
      if (a.site) this.districts?.decorate(this,a,bob,lean);
      if (a.stagger) {
        for (let i=0;i<4;i++) {
          const ang=i*Math.PI*.5+.46, rad=.16 + (.16-a.stagger)*1.5;
          this.piece(n,AMBER,Math.sin(ang)*rad,1.33+Math.cos(ang)*rad,.41,.033,.156,.041,0,0,-ang);
        }
      }
      const y = 2.29*a.height + .068*Math.sin(this.t*3.3);
      if (a.chase) {
        this.pose(a.x,y,a.z,a.yaw);
        this.piece(n,a.wind ? AMBER : PINK,0,.044,0,.072,.248,.074);
        this.piece(n,a.wind ? AMBER : PINK,0,-.15,0,.061,.061,.061);
      } else if (active) this.sign(a.x,a.z,y,GOAL,1.25);
      else if (a.site) this.sign(a.x,a.z,y,a.glow,.77);
      else if (a.role === 'shop') {
        this.pose(a.x,y,a.z,a.yaw);
        this.piece(n,GREEN,0,0,0,.34,.083,.08);
        this.piece(n,GREEN,0,0,0,.08,.34,.08);
      }
    }
    terminal(o, active) {
      const b=this.body,n=this.neon,r=this.round;
      const float=Math.sin(this.t*2.8+o.x)*.065;
      if (o.type==='cache') {
        this.pose(o.x,.02,o.z);
        this.piece(this.shadow,0,0,.006,0,.66,.009,.66);
        this.piece(r,0x243158,0,.06,0,.51,.12,.51);
        this.piece(n,0xc78bff,0,.19,0,.072,.09,.072);
        this.pose(o.x,.65+float,o.z,this.t*1.8);
        this.piece(n,0xc78bff,0,0,0,.27,.27,.27,.68,0,.78);
        this.piece(n,0xffabfe,0,.31,0,.07,.07,.07,.68,0,.78);
        return;
      }
      const m = o.type !== 'relay', h = m ? 1.35 : 1.08, color = active ? GOAL : m ? PINK : CYAN;
      this.pose(o.x,.02,o.z,o.x > 0 ? -1.35 : 1.35);
      this.piece(this.shadow,0,0,.01,0,1.4,.01,1.3);
      this.piece(r,0x202938,0,.11,0,1.09,.22,1.09);
      this.piece(b,0x314263,0,h*.5,0,.463,h,.449);
      this.piece(n,color,-.227,h*.52,0,.026,h*.58,.466);
      this.piece(b,0x293655,0,h,0,.883,.653,.402,-.18);
      this.piece(b,0x081628,0,h,.183,.766,.52,.066,-.18);
      for (let k=0;k<4;k++) {
        this.piece(n,color,-.14,h+.148-.092*k,.204+.017*k,k % 2 ? .19 : .31,.025,.027,-.18);
      }
      this.piece(n,color,.218,h,.238,.13,.132,.034,-.18,0,.785);
      this.piece(n,color,0,h+.31,-.122,.71,.032,.132);
      if (m) {
        for (let i=-1;i<=1;i+=2) {
          this.piece(b,0x17273d,.53*i,1.1,-.21,.102,2.2,.166);
          this.piece(n,color,.53*i,1.73,-.114,.038,.77,.034);
        }
      }
      if (active) this.sign(o.x,o.z,2.57+float,GOAL,1.5);
    }
    draw(game) {
      for (const mesh of this.all) mesh.count = 0;
      const goal = game.goal();
      this.t = game.time;
      this.districts=game.districts;
      for (const a of game.actors) if (a.lastD < 80) this.person(a, a===goal && !(a.signal&&game.signals?.show));
      game.signals?.draw(this,goal);
      game.streetLife?.draw(this);
      game.trials?.draw(this);
      game.dockRight?.draw(this,game.p);
      for (const o of game.objects) {
        if (dist(o,game.p) > 90 || game.found.has(o.id)) continue;
        const active=goal === o || (goal && goal.x===o.x && goal.z===o.z);
        if (o.contract) game.contracts.renderObject(this,o,active);
        else if (o.harbor) game.harborlights.render(this,o);
        else if (o.nightart) game.nightarts.render(this,o);
        else if (o.rainwalk) game.rainwalk.renderObject(this,o);
        else if (o.exhibit) game.exhibits.renderObject(this,o,active);
        else if (o.trial) game.trials.renderObject(this,o,active);
        else if (o.type==='pad'||o.type==='recorder') this.districts.renderObject(this,o,active);
        else this.terminal(o,active);
      }
      window.CityAfterglow?.draw(game,this);
      for (const mesh of this.all) {
        if (!mesh.count) continue;
        // Publish only the live prefix, including when several frames elapse offscreen.
        const matrix = mesh.instanceMatrix, tint = mesh.instanceColor;
        matrix.clearUpdateRanges();
        matrix.addUpdateRange(0, mesh.count * 16);
        matrix.needsUpdate = true;
        if (tint) {
          tint.clearUpdateRanges();
          tint.addUpdateRange(0, mesh.count * 3);
          tint.needsUpdate = true;
        }
      }
    }
  }

  window.CityGameplay = CityGameplay;
})();
