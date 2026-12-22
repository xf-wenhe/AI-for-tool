/* NEON//DRIFT — single-player simulation, cameras, input, local save and audio.
   The game runs as classic scripts so the same build works from file://. */
(() => {
  'use strict';

  let failed = false;
  function fatal(error) {
    if (failed) return;
    failed = true;
    const panel = document.createElement('section');
    panel.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#080f1f;color:#cdefff;padding:12vh 10vw;font:17px/1.7 system-ui;white-space:pre-wrap;overflow:auto;';
    panel.textContent = '霓城：失序 · 无法进入城市\n请确认项目文件完整，并使用支持 WebGL 的新版浏览器打开 index.html。\n\n' +
      (error?.message || String(error));
    document.body.appendChild(panel);
    console.error(error);
  }

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const safe = (n, fallback) => Number.isFinite(n) ? n : fallback;
  const toRange = (n, lo, hi, fallback) => clamp(safe(n, fallback), lo, hi);
  const TAU = Math.PI * 2;
  const KEY = 'neondrift:run:future-city:v1'; // Do not fall back to the old slot; move progress by explicit JSON import.
  const spawn = () => ({ x: 0, y: 0, z: 5, hp: 100, maxHp: 100, stamina: 100, credits: 120, heat: 0 });
  // null = an empty slot, undefined = storage is temporarily unreadable.
  function savedBytes() {
    try { return localStorage.getItem(KEY); } catch (_) { return undefined; }
  }
  function readSave(raw) {
    try {
      const v = JSON.parse(raw);
      if (v?.version === 1 && v.player && Number.isFinite(v.player.x) && Number.isFinite(v.player.z) &&
          v.progress && typeof v.progress === 'object') return v;
    } catch (_) { /* Private browsing and disabled storage must not block play. */ }
    return null;
  }

  // Synthesized city ambience and feedback. No network, assets or autoplay.
  class AudioBus {
    constructor() {
      this.volume = .65;
      this.muted = false;
      this.active = true;
    }
    enable() {
      try {
        if (!this.ctx) {
          const Audio = window.AudioContext || window.webkitAudioContext;
          if (!Audio) return;
          const c = this.ctx = new Audio();
          this.master = c.createGain();
          this.master.gain.value = 0;
          this.master.connect(c.destination);
          if (window.CityRideTone) this.rideTone = new window.CityRideTone(c,this.master);
          if (window.CityAmbience) this.ambience = new window.CityAmbience(c, this.master);
          else for (const [freq, level] of [[55,.033],[82.41,.018],[110.15,.013],[164.8,.007]]) {
            const wave = c.createOscillator(), amp = c.createGain();
            wave.frequency.value = freq; amp.gain.value = level;
            wave.connect(amp).connect(this.master); wave.start();
          }
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this.sync();
      } catch (_) { this.muted = true; }
    }
    sync() {
      if (this.master) this.master.gain.setTargetAtTime(
        this.active && !this.muted ? this.volume : 0, this.ctx.currentTime, .035);
    }
    play(event) {
      if (!this.master || this.muted || !this.active || this.volume === 0) return;
      const tones = {
        talk: [390,510,.10,.08], collect: [650,1100,.18,.08], hit:[155,36,.16,.18],
        hurt:[98,27,.22,.19], complete:[440,880,.38,.09], buy:[510,850,.15,.075],
        accept:[392,587,.22,.08], alert:[750,440,.22,.075], fail:[220,70,.26,.11],
        scan:[280,1280,.2,.065], step:[100,42,.07,.045], jump:[125,230,.13,.045],
        click:[590,645,.075,.052], land:[83,32,.14,.09], save:[737,988,.19,.06],
      };
      const [from,to,duration,volume] = tones[event] || tones.click;
      const c = this.ctx, t = c.currentTime;
      const s = c.createOscillator(), amp = c.createGain();
      s.type = from < 200 ? 'triangle' : 'sine';
      s.frequency.setValueAtTime(from,t);
      s.frequency.exponentialRampToValueAtTime(to,t + duration);
      amp.gain.setValueAtTime(.0001,t);
      amp.gain.exponentialRampToValueAtTime(volume,t + .008);
      amp.gain.exponentialRampToValueAtTime(.0001,t + duration);
      s.connect(amp).connect(this.master); s.start(t); s.stop(t + duration + .03);
    }
  }

  // Low-poly courier, facing local -Z. Geometry/materials stay resident.
  function courier(T, scene, camera, opticalKey) {
    const shell = new T.Group(), body = new T.Group(), hands = new T.Group();
    shell.add(body); scene.add(shell); camera.add(hands);
    const cube = new T.BoxGeometry(1,1,1), materials = new Map();
    const coat = 0x1d304a, dark = 0x10192c, steel = 0x50648b;
    const coral = 0xff6545, cyan = 0x6afff4;
    function finish(col,glow=false) {
      const key = String(col)+glow;
      if (!materials.has(key)) materials.set(key, glow ?
        new T.MeshBasicMaterial({color:col}) : new T.MeshLambertMaterial({color:col}));
      return materials.get(key);
    }
    function block(parent, x,y,z, w,h,d, col, glow=false) {
      const mesh = new T.Mesh(cube,finish(col,glow));
      mesh.scale.set(w,h,d); mesh.position.set(x,y,z); parent.add(mesh); return mesh;
    }
    function joint(parent,x,y,z) {
      const g = new T.Group(); g.position.set(x,y,z); parent.add(g); return g;
    }
    // Cropped jacket, service pack, collar, crash helmet and luminous visor.
    block(body,0,1.135,0,.46,.54,.31,coat);
    block(body,0,.928,.008,.47,.105,.34,dark);
    block(body,0,1.382,0,.52,.115,.365,coral);
    block(body,0,1.155,.195,.324,.36,.13,dark);
    block(body,0,1.155,.269,.268,.277,.04,steel);
    block(body,0,1.205,.292,.174,.034,.012,cyan,true);
    block(body,0,1.125,.292,.088,.017,.012,cyan,true);
    // Closed commuter helmet: jaw, visor rim, crown. Replaces the two
    // boxes with the same 24 triangles and two existing material draws.
    const helmet = new T.BufferGeometry();
    helmet.setAttribute('position',new T.Float32BufferAttribute([
      -.110,1.426,-.126, .110,1.426,-.126, .110,1.426,.145, -.110,1.426,.145,
      -.098,1.658,-.1855, .098,1.658,-.1855, .175,1.658,-.012,
       .112,1.658,.1645, -.112,1.658,.1645, -.175,1.658,-.012,
      -.091,1.779,-.097, .091,1.779,-.097, .091,1.779,.087, -.091,1.779,.087
    ],3));
    helmet.setIndex([
      0,1,2, 0,2,3, 0,4,5, 0,5,1, 1,5,6, 1,6,2,
      2,6,7, 2,7,8, 2,8,3, 3,8,9, 3,9,0, 0,9,4,
      10,12,11, 10,13,12, 10,5,4, 10,11,5, 11,6,5, 11,12,6,
      12,7,6, 12,8,7, 12,13,8, 13,9,8, 13,10,9, 10,4,9
    ]);
    helmet.addGroup(0,36,0);helmet.addGroup(36,36,1);helmet.computeVertexNormals();
    const head=new T.Mesh(helmet,[finish(dark),finish(steel)]);body.add(head);
    block(body,0,1.603,-.159,.365,.092,.063,cyan,true);
    block(body,0,1.612,.169,.19,.034,.02,coral,true);
    const limbs = [-1,1].map(side => {
      const leg = joint(body,side*.121,.916,0);
      block(leg,0,-.2,0,.19,.405,.245,coat);
      const shin = joint(leg,0,-.39,0);
      block(shin,0,-.192,.01,.171,.393,.193,dark);
      block(shin,0,-.451,-.039,.202,.139,.32,steel);
      block(shin,0,-.453,.124,.168,.032,.018,cyan,true);
      const arm = joint(body,side*.307,1.348,0);
      block(arm,0,-.146,0,.155,.322,.204,side>0 ? coral : steel);
      block(arm,0,-.038,0,.171,.11,.234,coat);
      const fore = joint(arm,0,-.303,0);
      block(fore,0,-.143,0,.144,.292,.17,dark);
      block(fore,0,-.19,0,.154,.048,.185,cyan,true);
      block(fore,0,-.345,-.016,.157,.14,.17,steel);
      const fist = joint(hands,side*.235,-.24,-.395);
      block(fist,0,0,.09,.115,.117,.278,side>0 ? coral : coat);
      block(fist,0,0,-.043,.12,.122,.045,cyan,true);
      block(fist,0,.012,-.119,.143,.137,.136,dark);
      block(fist,0,.078,-.122,.131,.05,.12,steel);
      fist.rotation.set(.32,side*.2,0);
      return { leg, shin, arm, fore, fist, side };
    });
    // A soft contact footprint. The key direction controls the fall of the
    // shadow; a smaller ambient-only contact remains in overcast weather.
    const shadowOpacity={value:.45};
    const shadow = new T.Mesh(new T.CircleGeometry(1,24),
      new T.ShaderMaterial({
        uniforms:{dark:{value:new T.Color(0x070b1b)},strength:shadowOpacity},
        transparent:true,depthWrite:false,
        vertexShader:`varying vec2 spot;void main(){spot=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 spot;uniform vec3 dark;uniform float strength;
          void main(){gl_FragColor=vec4(dark,strength*(1.-smoothstep(.23,1.,length(spot))));
          #include <colorspace_fragment>
          }`,
      }));
    shadow.rotation.x = -Math.PI/2;
    scene.add(shadow);
    return function pose(p,yaw,phase,stride,third,hit,side,air,mounted=false) {
      shell.position.set(p.x,p.y,p.z); shell.rotation.y = yaw;
      const key=opticalKey.position;
      const run=Math.hypot(key.x,key.z)||1;
      const contrast=T.MathUtils.smoothstep(opticalKey.intensity,.13,1.4);
      const cast=Math.min(1.28,run/Math.max(1.3,key.y))*contrast;
      shadow.position.set(p.x-key.x/run*.49*cast,.043,p.z-key.z/run*.49*cast);
      shadow.rotation.z=Math.atan2(key.z,-key.x);
      shadow.scale.set(.54+.62*cast,.42+Math.min(.24,p.y*.12),1);
      shadowOpacity.value=(.39+.19*contrast)/(1+p.y);
      shadow.visible = !mounted;
      shell.visible = third && !mounted; hands.visible = !third && !mounted;
      const wave = Math.sin(phase) * stride;
      body.position.y = Math.abs(wave)*.046;
      body.rotation.x = -stride*.078;
      for (const limb of limbs) {
        const a = limb.side, swing = a*wave, push = a === side ? hit : 0;
        limb.leg.rotation.x = swing*.57 + (air ? a*.39 : 0);
        limb.shin.rotation.x = -.06 - Math.max(0,-swing)*.64 - (air ? .31 : 0);
        limb.arm.rotation.x = -swing*.52 + push*1.54;
        limb.fore.rotation.x = .27 + stride*.52 - push*.32;
        limb.fist.position.set(a*(.242-.15*push),-.263+.026*swing+.143*push,-.39-.45*push);
      }
    };
  }


  function launch() {
    const T = window.THREE;
    if (!T || !window.CityWorld || !window.CityGameplay || !window.CityHUD) {
      throw Error('缺少引擎、场景、交互或界面模块。');
    }
    const canvas = document.getElementById('game');
    const renderer = new T.WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance' });
    renderer.outputColorSpace = T.SRGBColorSpace;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(66,1,.045,375);
    scene.add(camera);
    const ambient = new T.HemisphereLight(0xd4edff,0xb394be,1.6);
    const key = new T.DirectionalLight(0xffcab7,1.7);
    const rim = new T.DirectionalLight(0x81cfff,.84);
    rim.position.set(-4,3,-6);
    scene.add(ambient,key,rim);
    const world = new window.CityWorld(scene,2077);
    canvas.addEventListener('webglcontextrestored',()=>world.optics?.dropTarget());
    world.update(0,5,0,0);
    if (!scene.fog) scene.fog = new T.FogExp2(0x58669e,.009);
    const baseFog = scene.fog.color.clone();
    const nightFog = new T.Color(0x28355f);
    const pose = courier(T,scene,camera,key);
    const player = spawn(), audio = new AudioBus(), keys = new Set();
    const ride = window.CityRide ? new window.CityRide(scene,camera,world,player,{
      notice:msg=>hud.notice(msg), sound:name=>audio.play(name),
    }) : null;
    let needsRedraw = true, accumulator = 0;
    let graphics = 'ready', resetStatus = null;
    let mode = 'title', loaded = false, storageWarning = '', memorySave = null;
    let saveBase = null;
    // A clean in-memory copy may be stale after another tab progressed. A
    // failed or conflicting save, however, exists only in this tab.
    function currentSave(raw = savedBytes()) {
      return storageWarning || raw === undefined ? memorySave : readSave(raw);
    }
    function rememberSave(value, raw) {
      memorySave = value;
      saveBase = raw;
      storageWarning = '';
    }
    function keepLocal(message) {
      if (storageWarning !== message) hud.notice(message);
      storageWarning = message;
      return false;
    }
    let dialogName = '', modalId = 0, firstPerson = false;
    let dragId = null, hoverId = null, lastX = 0, lastY = 0;
    let touchDrag = false, dragTravel = 0, dragStart = 0;
    // The movement thumb and look gesture own separate pointer IDs. Never put
    // synthetic touch keys into the physical keyboard set (hybrid devices).
    let touchPad = null, stickId = null, stickX = 0, stickY = 0;
    let stickCX = 0, stickCY = 0, stickRadius = 1;
    let lookMode = 'move', invertY = false, reducedEffects = false;
    let pendingX = 0, pendingY = 0, edgeTurn = 0, edgeTime = 0;
    let sensitivity = 1, quality = 'medium', time = 0, titleTime = 0;
    let yaw = 0, pitch = -.09, vx = 0, vz = 0, vy = 0, stance = 0, phase = 0;
    let attacks = 0, punch = 0, shake = 0, regenAt = 0, tired = false;
    let sinceSave = 0, sinceHUD = 0, boom = 1, jumpQueued = false;
    const photo = window.CityPhoto ? new window.CityPhoto({renderer,scene,camera}) : null;
    const saveIO = window.CitySaveIO ? new window.CitySaveIO({
      read:()=>localStorage.getItem(KEY),
      write:raw=>raw===null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY,raw),
      active:()=>mode==='title' && !loaded,
    }) : null;
    const hud = new window.CityHUD({
      start: () => begin(false), continue: () => begin(true), restart: () => begin(false, true),
      resume, menu, respawn, closeDialog, settings: applySettings,
      photo:photo ? openPhoto : null, photoActive:()=>!!photo?.active,
      hasPortableSave:()=>!!currentSave(),
      exportSave:saveIO ? ()=>saveIO.download(currentSave()) : null,
      reviewSave:saveIO ? file=>saveIO.review(file) : null,
      cancelSave:()=>saveIO?.cancel(),
      commitSave:saveIO ? ticket=>{
        const value = saveIO.commit(ticket);
        rememberSave(value, JSON.stringify(value));
        return true;
      } : null,
      districtAt: (x,z) => world.districtAt(x,z),
      track: (id,cancel) => {
        if (mode !== 'paused' || !loaded || !gameplay.track) return;
        gameplay.track(id,cancel); updateHUD(); save();
      },
    });
    applySettings(hud.settings,true);
    const gameplay = new window.CityGameplay(scene,world,{
      player, save, returnHome, travelTo, motion, notice: msg => hud.notice(msg), sound: name => audio.play(name),
      dialog, closeDialog, look: () => new T.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),
    });
    function resize() {
      endLook(); endStick();
      const w = Math.max(1,innerWidth), h = Math.max(1,innerHeight);
      const budget = {low:900000, medium:2060000, high:3686400}[quality];
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6, Math.sqrt(budget/(w*h))));
      renderer.setSize(w,h,false);
      needsRedraw = true;
      camera.aspect = w/h; camera.updateProjectionMatrix();
    }
    function applySettings(opts = {}, initial = false) {
      const oldQuality = quality, oldEffects = reducedEffects, oldVolume = audio.volume, oldLook = lookMode;
      sensitivity = toRange(opts.sensitivity,.5,2,sensitivity);
      if (['move','drag','lock'].includes(opts.lookMode)) {
        lookMode = opts.lookMode;
      }
      if (typeof opts.invertY === 'boolean') invertY = opts.invertY;
      if (typeof opts.reducedEffects === 'boolean') reducedEffects = opts.reducedEffects;
      audio.volume = toRange(opts.volume,0,1,audio.volume);
      if (initial || audio.volume !== oldVolume) audio.sync();
      if (['low','medium','high'].includes(opts.quality)) quality = opts.quality;
      if (initial || quality !== oldQuality || reducedEffects !== oldEffects) {
        world.setEffects?.({quality,reducedEffects});
        needsRedraw = true;
      }
      // Resizing reallocates the WebGL drawing buffer. Audio/input sliders do not change its size.
      if (initial || quality !== oldQuality) resize();
      else if (lookMode !== oldLook) endLook();
    }
    function save(reason) {
      if (!loaded || mode === 'title' || player.hp <= 0) return false;
      sinceSave = 0;
      let raw;
      try {
        raw = JSON.stringify({
          version:1, player:{ ...player, y:0 }, progress:gameplay.serialize(),
          time, yaw, pitch, firstPerson, attacks,
        });
        memorySave = JSON.parse(raw);
      } catch (_) {
        hud.notice('未能生成存档，已保留原进度。');
        return false;
      }
      try {
        // A blurred/paused tab may wake after a different tab has saved.
        // Never replace a known different slot on autosave or pagehide.
        const current = localStorage.getItem(KEY);
        if (current !== saveBase && current !== raw) {
          return keepLocal('其他页面已更改存档。本局仅保留在此页，请从主菜单导出。');
        }
        // Re-check the actual slot every time. A known identical, already saved snapshot needs no second lifecycle write.
        if (!(reason === 'lifecycle' && !storageWarning && current === saveBase && current === raw)) {
          localStorage.setItem(KEY,raw);
        }
        rememberSave(memorySave, raw);
        return true;
      } catch (_) {
        return keepLocal('本局无法写入浏览器，请在关闭前从主菜单导出。');
      }
    }
    function clearInput() {
      keys.clear(); endLook(); endStick(); jumpQueued = false; ride?.stop(); audio.rideTone?.update(null);
      vx = vz = 0;
    }
    function resetMotion() {
      clearInput(); ride?.leave(true); boom = 1;
      phase = stance = shake = punch = vy = regenAt = sinceSave = sinceHUD = 0;
      tired = false; accumulator = 0;
    }
    // 'lock' is the saved v1 preference. It now means permission-free immersion.
    // Only the play canvas hides its cursor; the browser and menus retain theirs.
    function syncCursor() {
      canvas.style.cursor = mode !== 'playing' ? '' : dragId !== null ? 'grabbing' :
        lookMode === 'lock' ? 'none' : edgeTurn ? (edgeTurn < 0 ? 'w-resize' : 'e-resize') : '';
    }
    function resetHover() {
      hoverId = null; pendingX = pendingY = edgeTurn = edgeTime = 0;
      syncCursor();
    }
    function endLook() {
      resetHover();
      if (dragId === null) return;
      const id = dragId;
      dragId = null; touchDrag = false;
      syncCursor();
      // A cancelled pointer may have already been released by the browser.
      if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    }
    function focusGame() {
      syncCursor();
      if (mode === 'playing' && document.activeElement !== canvas) canvas.focus({preventScroll:true});
    }
    function begin(continuing, confirmedRestart = false) {
      if (!canRender()) return;
      const raw = savedBytes(), selected = currentSave(raw);
      if (!continuing && !confirmedRestart && selected) {
        hud.title(true); hud.notice('发现其他页面的进度，请继续旅程或确认重新开始。'); return;
      }
      const s = continuing ? selected : null;
      if (continuing && !s) {
        hud.title(false); hud.notice('存档不可用，请开始新游戏。'); return;
      }
      loaded = false;
      resetMotion();
      Object.assign(player,spawn());
      time = yaw = attacks = 0; pitch = -.09; firstPerson = false;
      if (s) {
        const p = s.player;
        player.maxHp = toRange(p.maxHp,100,140,100);
        player.hp = toRange(p.hp,1,player.maxHp,100);
        player.stamina = toRange(p.stamina,0,100,100);
        player.credits = toRange(p.credits,0,1e12,120);
        player.heat = toRange(p.heat,0,100,0);
        player.x = toRange(p.x,-1e7,1e7,0);
        player.z = toRange(p.z,-1e7,1e7,5);
        yaw = safe(s.yaw,0) % TAU; pitch = toRange(s.pitch,-1.15,1.2,-.09);
        firstPerson = s.firstPerson === true;
        time = toRange(s.time,0,1e10,0);
        attacks = Math.floor(toRange(s.attacks,0,1e10,0));
      }
      world.update(player.x,player.z,0,time);
      if (world.isBlocked(player.x,player.z,.38)) {
        player.x = 0; player.z = 5; world.update(0,5,0,time);
      }
      try { gameplay.restore(s?.progress || null); }
      catch (error) {
        if (!s) throw error;
        menu(); hud.notice('存档内容无效，未覆盖。请开始新游戏。'); return;
      }
      // A memory-only continuation must retain its original baseline; adopting
      // another tab's slot here would let our next pause overwrite that slot.
      if (!continuing || (!storageWarning && raw !== undefined)) rememberSave(s, raw ?? null);
      loaded = true; mode = 'playing';
      gameplay.update(0,time);
      hud.play(); updateHUD();
      audio.active = true; audio.enable(); audio.play('accept');
      if (!s) save();
      focusGame();
    }
    function menu() {
      save(); loaded = false; mode = 'title'; modalId++; dialogName = '';
      clearInput(); audio.active = false; audio.sync();
      Object.assign(player,spawn()); resetMotion(); time = attacks = 0;
      firstPerson = false; yaw = 0; pitch = -.09;
      world.update(0,5,0,0);
      gameplay.restore(null);
      hud.title(!!currentSave());
      if (storageWarning) hud.notice(storageWarning);
    }
    function pause(remember=true, cause='manual') {
      if (mode !== 'playing') return;
      updateHUD(false);
      mode = 'paused'; clearInput();
      const stored = remember && save(cause === 'focus' ? 'lifecycle' : undefined);
      audio.active = false; audio.sync(); hud.pause(cause);
      if (storageWarning) hud.notice(storageWarning);
      return stored;
    }
    function resume() {
      if (mode !== 'paused' || document.hidden || !canRender()) return;
      mode = 'playing'; audio.active = true; audio.enable();
      hud.play(); updateHUD(); focusGame();
    }
    function openPhoto() {
      if (!canRender() || !photo || photo.active || !loaded || (mode !== 'playing' && mode !== 'paused') || hud.isOptionsOpen?.()) return;
      const wasPlaying = mode === 'playing';
      if (wasPlaying) pause(false);
      try {
        if (photo.open({district:district(),clock:clock(),x:player.x,z:player.z,places:world.places,
          onClose:wasPlaying ? resume : null})) return;
      } catch (_) { photo.close(false); }
      hud.notice('摄影暂不可用，请稍后重试。');
    }
    function dialog(data) {
      if (!loaded || (mode !== 'playing' && mode !== 'dialog')) return;
      const id = ++modalId;
      mode = 'dialog'; clearInput(); dialogName = data.name;
      hud.dialog({...data,choices:data.choices.map(choice => ({
        ...choice, action() {
          if (mode !== 'dialog' || id !== modalId || !canRender()) return;
          closeDialog(false);
          choice.action?.();
          if (mode === 'playing') { save(); updateHUD(); focusGame(); }
        },
      }))});
    }
    function closeDialog(refocus = true) {
      if (mode !== 'dialog' || !canRender()) return;
      dialogName = ''; modalId++; mode = 'playing';
      hud.closeDialog();
      if (refocus) { updateHUD(); focusGame(); }
    }
    function relocate(x,z) {
      resetMotion(); yaw = 0; pitch = -.09;
      Object.assign(player,{x,y:0,z});
      world.update(x,z,0,time);
      gameplay.update(0,time);
    }
    function returnHome() { relocate(0,5); }
    function travelTo(x,z) {
      // Public rail landings are two metres south of their respective hosts.
      // Only gameplay can authorize a ride, never an arbitrary map coordinate.
      const stops = [[14,-100],[27,-25],[69,-121],[69,-67]];
      if (!loaded || mode !== 'playing' || player.hp <= 0 || player.heat > 0 ||
          !stops.some(([a,b]) => a === x && b === z) ||
          !gameplay.canTravel?.() || world.isBlocked(x,z,.38)) return false;
      relocate(x,z);
      return true;
    }
    function die() {
      player.hp = 0; mode = 'dead'; clearInput(); ride?.leave();
      audio.play('fail'); hud.gameOver();
    }
    function respawn() {
      if (mode !== 'dead' || !canRender()) return;
      resetMotion(); yaw = 0; pitch = -.09;
      Object.assign(player,{x:0,y:0,z:5,hp:player.maxHp,stamina:100,heat:0});
      world.update(0,5,0,time); gameplay.respawn();
      mode = 'playing'; hud.play(); updateHUD(); save();
      audio.enable(); audio.play('accept'); focusGame();
    }
    function attack() {
      if (mode !== 'playing') return;
      if (ride?.active) { hud.notice('先刹车并按 B 收车，再进行对练'); return; }
      if (gameplay.attack()) {
        attacks++; punch = .31; regenAt = time+.68;
      }
    }
    function rotate(dx,dy) {
      yaw = (yaw - dx) % TAU;
      pitch = clamp(pitch - dy,-1.15,1.2);
    }
    function toggleView() {
      firstPerson = !firstPerson; audio.play('click');
      hud.notice(firstPerson ? '第一人称' : '第三人称'); updateHUD();
    }
    function interact() {
      if (ride?.active) {
        if (ride.speed >= .15) { hud.notice('先按空格刹车，再调查'); return; }
        ride.leave(); updateHUD();
      }
      gameplay.interact();
    }
    const held = code => keys.has(code) ? 1 : 0;
    // Only used when a thumb is down during a ride. The desktop path keeps
    // the actual key set and the existing brake/steering simulation.
    const touchRideKeys = {has(code) {
      return keys.has(code) || (code === 'KeyW' && stickY < -.28) || (code === 'KeyS' && stickY > .28) ||
        (code === 'KeyA' && stickX < -.28) || (code === 'KeyD' && stickX > .28);
    }};
    function endStick() {
      if (stickId === null) return;
      const id = stickId;
      stickId = null; stickX = stickY = 0;
      touchPad.classList.remove('nd-active');
      touchPad.style.removeProperty('--nd-stick-x'); touchPad.style.removeProperty('--nd-stick-y');
      if (touchPad.hasPointerCapture?.(id)) touchPad.releasePointerCapture(id);
    }
    function setStick(e) {
      const x = (e.clientX-stickCX)/stickRadius, y = (e.clientY-stickCY)/stickRadius;
      const length = Math.hypot(x,y);
      // Radial deadzone; partial travel is a slow walk. Diagonals never add speed.
      const scale = length > .16 ? Math.min(1,(length-.16)/.84)/length : 0;
      stickX = x*scale; stickY = y*scale;
      touchPad.style.setProperty('--nd-stick-x',stickX.toFixed(3));
      touchPad.style.setProperty('--nd-stick-y',stickY.toFixed(3));
    }
    const pad = document.getElementById('nd-touch-pad'), touchPause = document.getElementById('nd-touch-pause');
    const touchInteract = document.getElementById('nd-prompt');
    if (pad && touchPause && touchInteract && hud.ui?.live) {
      touchPad = pad;
      pad.addEventListener('pointerdown', e => {
        if (mode !== 'playing' || stickId !== null || e.pointerType !== 'touch') return;
        const r = pad.getBoundingClientRect();
        if (!r.width || !r.height) return;
        stickId = e.pointerId; stickCX = r.left+r.width/2; stickCY = r.top+r.height/2;
        stickRadius = Math.max(1, Math.min(r.width,r.height)/2);
        e.preventDefault(); focusGame(); pad.classList.add('nd-active'); setStick(e);
        try { pad.setPointerCapture(stickId); } catch (_) { /* Document handles an uncaptured contact. */ }
      });
      document.addEventListener('pointermove', e => { if (e.pointerId === stickId) setStick(e); });
      const releaseStick = e => { if (e.pointerId === stickId) endStick(); };
      document.addEventListener('pointerup', releaseStick);
      document.addEventListener('pointercancel', releaseStick);
      pad.addEventListener('lostpointercapture', releaseStick);
      touchPause.addEventListener('click', () => { if (mode === 'playing') pause(); });
      touchInteract.addEventListener('click', () => {
        if (mode !== 'playing' || touchInteract.hidden) return;
        interact();
        if (mode === 'playing') focusGame();
      });
      hud.ui.live.classList.add('nd-touch-ready');
      const touchView = document.getElementById('nd-touch-view');
      const coarse = touchView && window.matchMedia?.('(pointer: coarse)');
      if (touchView && coarse) {
        touchView.addEventListener('click', () => {
          if (!coarse.matches || mode !== 'playing' || document.hidden || photo?.active ||
              hud.isOptionsOpen?.() || !canRender()) return;
          toggleView(); focusGame();
        });
        hud.ui.live.classList.add('nd-touch-camera-ready');
      }
    }
    const bindings = new Set(('KeyW KeyA KeyS KeyD ShiftLeft ShiftRight Space KeyV KeyE KeyF KeyP KeyM ' +
      'ArrowLeft ArrowRight ArrowUp ArrowDown Escape KeyJ KeyB KeyK Tab').split(' '));
    window.addEventListener('keydown', event => {
      if (photo?.active) return;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          !bindings.has(event.code) || hud.isOptionsOpen?.()) return;
      const code = event.code;
      if (code === 'KeyK' && photo && (mode === 'playing' || mode === 'paused')) {
        event.preventDefault();
        if (!event.repeat) openPhoto();
        return;
      }
      if (code === 'Escape' && !event.repeat) {
        if (mode === 'dialog') closeDialog();
        else if (mode === 'playing') pause();
        else if (mode === 'paused') resume();
        return;
      }
      if (mode !== 'playing') return;
      if (code === 'KeyJ' || code === 'Tab') {
        if (!hud.journal || document.activeElement?.closest?.('#overlay')) return;
        event.preventDefault();
        if (!event.repeat) { pause(); hud.journal(true); }
        return;
      }
      event.preventDefault();
      // A key held through blur must not steer the new session via autorepeat.
      if (event.repeat && !keys.has(code)) return;
      if (code.startsWith('Arrow')) resetHover();
      keys.add(code);
      if (event.repeat) return;
      switch (code) {
        case 'KeyE': interact(); break;
        case 'KeyB':
          if (ride?.toggle(gameplay)) { vx = vz = vy = stance = punch = shake = 0; jumpQueued = false; updateHUD(); }
          break;
        case 'KeyF': attack(); break;
        case 'KeyV': toggleView(); break;
        case 'Space': jumpQueued = !ride?.active; break;
        case 'KeyM':
          audio.muted = !audio.muted; audio.sync();
          hud.notice(audio.muted ? '已静音' : '声音已开启'); break;
        case 'KeyP':
          if (save()) { hud.notice('进度已保存'); audio.play('save'); } break;
      }
    });
    window.addEventListener('keyup', e => keys.delete(e.code));
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    // Permission-free input. A first sample establishes a local origin; only
    // subsequent movement over the play canvas contributes camera deltas.
    canvas.addEventListener('pointerenter', resetHover);
    canvas.addEventListener('pointerleave', resetHover);
    canvas.addEventListener('pointerdown', event => {
      const touch = event.pointerType === 'touch' || event.pointerType === 'pen';
      if (mode !== 'playing' || dragId !== null ||
          (event.isPrimary === false && !(event.pointerType === 'touch' && stickId !== null))) return;
      if (!touch && event.button === 0 && !(event.buttons & 2)) {
        if (lookMode !== 'lock') resetHover();
        focusGame(); attack(); return;
      }
      if (!touch && (event.button !== 2 || (event.buttons & 1))) return;
      resetHover();
      event.preventDefault(); focusGame();
      dragId = event.pointerId; touchDrag = touch;
      lastX = event.clientX; lastY = event.clientY;
      dragTravel = 0; dragStart = event.timeStamp;
      syncCursor();
      try { canvas.setPointerCapture?.(dragId); }
      catch (_) { /* Document listeners handle uncaptured movement too. */ }
    });
    document.addEventListener('pointermove', event => {
      if (mode !== 'playing' || document.hidden) return;
      const x = event.clientX, y = event.clientY;
      const ySign = invertY ? -1 : 1;
      if (dragId !== null) {
        if (dragId !== event.pointerId) return;
        if (!touchDrag && !(event.buttons & 2)) { endLook(); return; }
        const dx = x-lastX, dy = y-lastY;
        dragTravel += Math.hypot(dx,dy);
        const scale = sensitivity*(touchDrag ? .0058 : .0045);
        rotate(clamp(dx*scale,-.88,.88),clamp(dy*scale*ySign,-.72,.72));
        lastX = x; lastY = y;
        return;
      }
      const freeMouse = !event.buttons || (lookMode === 'lock' && event.buttons === 1);
      if (lookMode === 'drag' || event.pointerType !== 'mouse' || !freeMouse ||
          event.target !== canvas || hud.isOptionsOpen?.()) { resetHover(); return; }
      if (hoverId !== event.pointerId) {
        hoverId = event.pointerId; lastX = x; lastY = y;
      }
      const scale = sensitivity*.0042;
      const dx = x-lastX, dy = y-lastY;
      lastX = x; lastY = y;
      // Cap spikes after a slow render or cursor warp. Actual integration runs
      // in move() so the damped response is independent of mouse polling rate.
      pendingX = clamp(pendingX + dx*scale,-.72,.72);
      pendingY = clamp(pendingY + dy*scale*ySign,-.54,.54);
      const edge = clamp(innerWidth*.04,18,52);
      const side = x < edge ? -1 : x > innerWidth-edge ? 1 : 0;
      const depth = clamp(1 - Math.min(x,innerWidth-x)/edge,0,1);
      const oldSide = Math.sign(edgeTurn);
      edgeTurn = side*depth*depth*(3-2*depth);
      if (oldSide !== Math.sign(edgeTurn)) { edgeTime = 0; syncCursor(); }
    });
    function finishLook(event) {
      if (event.pointerId === hoverId && (event.type !== 'pointerup' || lookMode !== 'lock')) resetHover();
      if (event.pointerId !== dragId) return;
      const tap = touchDrag && event.type === 'pointerup' &&
        dragTravel + Math.hypot(event.clientX-lastX,event.clientY-lastY) < 7 && event.timeStamp-dragStart < 360;
      endLook();
      if (tap) attack();
    }
    document.addEventListener('pointerup', finishLook);
    document.addEventListener('pointercancel', finishLook);
    canvas.addEventListener('lostpointercapture', finishLook);
    // Only the ordinary bare backdrop resumes. A focus interruption, settings,
    // photo, and journal keep ownership of their clicks.
    document.addEventListener('pointerdown', event => {
      if (lookMode !== 'lock' || event.button !== 0 || event.isPrimary === false) return;
      if ((mode !== 'paused' && mode !== 'dialog') || photo?.active || hud.isOptionsOpen?.() || !canRender()) return;
      if (mode === 'paused' && hud.isFocusPause()) return;
      if (event.target !== canvas && event.target !== document.getElementById('nd-screen')) return;
      event.preventDefault();
      if (mode === 'dialog') closeDialog(); else resume();
    });
    window.addEventListener('blur', () => {
      if (mode === 'playing') pause(true, 'focus');
      else clearInput();
    });
    window.addEventListener('pagehide', () => save('lifecycle'));
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (mode === 'playing' && pause(true, 'focus')) return;
      // Keep the original retry after an unsuccessful focus save, and flush unrelated paused/dialogue changes.
      save('lifecycle');
    });
    // A context-restored event only reinitializes WebGL. Keep the simulation
    // frozen until Three has uploaded the scene and actually drawn a new frame.
    function canRender() {
      return graphics === 'ready' && !renderer.getContext().isContextLost();
    }
    function resetMessage(text) {
      if (!resetStatus) {
        resetStatus = document.createElement('aside');
        resetStatus.setAttribute('role','status');
        resetStatus.id = 'nd-render-status';
        resetStatus.style.cssText = 'position:fixed;z-index:70;right:2vw;top:2vh;max-width:min(43vw,360px);' +
          'padding:10px 14px;background:#091b29;color:#f2f8f9;pointer-events:none;' +
          'border-left:3px solid #6fffee;font-size:14px;line-height:1.6';
        document.body.append(resetStatus);
      }
      resetStatus.textContent = text;
    }
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      graphics = 'lost';
      canvas.style.visibility = 'hidden';
      photo?.close(false);
      if (mode === 'playing') pause();
      else clearInput();
      resetMessage('图形连接中断，正在恢复画面。若长时间无响应，请刷新页面，从最近的存档继续。');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      graphics = 'redraw';
    });
    function recoverFrame() {
      try {
        const gl = renderer.getContext();
        resize();
        renderer.info.reset();
        illuminate(); view(0); renderer.render(scene,camera);
        if (gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight ||
            !renderer.info.render.triangles || gl.getError() !== gl.NO_ERROR) {
          throw Error('Incomplete scene after WebGL reset');
        }
        needsRedraw = false;
        canvas.style.visibility = '';
        graphics = 'ready';
        resetStatus?.remove(); resetStatus = null;
        hud.notice('图形已恢复。');
      } catch (_) {
        graphics = 'failed';
        resetMessage('图形恢复失败。请刷新页面，从最近的存档继续。');
      }
    }


    // Integrate in short steps so diagonals slide along buildings even at low FPS.
    function move(dt) {
      // Ease into continuous horizontal rotation at the window edge. No cursor
      // warping, no permission requests and no vertical drift at the top/bottom.
      const turnRate = dt * sensitivity;
      edgeTime = edgeTurn ? edgeTime + dt : 0;
      const edge = edgeTurn*clamp((edgeTime-.10)/.16,0,1)*2.35*turnRate;
      const easing = 1-Math.exp(-56*dt);
      const dx = pendingX*easing, dy = pendingY*easing;
      pendingX = Math.abs(pendingX-dx) < .00001 ? 0 : pendingX-dx;
      pendingY = Math.abs(pendingY-dy) < .00001 ? 0 : pendingY-dy;
      rotate(dx+edge,dy);
      rotate((held('ArrowRight')-held('ArrowLeft'))*2.05*turnRate,
        (held('ArrowDown')-held('ArrowUp'))*1.34*turnRate);
      if (ride?.active) {
        yaw = ride.step(dt,yaw,stickId === null ? keys : touchRideKeys);
        vx = vz = vy = stance = punch = shake = 0; jumpQueued = false;
        if (time >= regenAt) player.stamina = Math.min(100,player.stamina+19*dt);
        return;
      }
      const forward = clamp(held('KeyW')-held('KeyS')-stickY,-1,1), right = clamp(held('KeyD')-held('KeyA')+stickX,-1,1);
      const magnitude = Math.hypot(forward,right);
      if (player.stamina <= 0) tired = true;
      if (player.stamina >= 20) tired = false;
      const running = (held('ShiftLeft') || held('ShiftRight')) && magnitude && !tired;
      const speed = (running ? 8.8 : 4.75) / Math.max(1,magnitude);
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const accel = 1-Math.exp(-dt*(magnitude ? 14 : 19));
      vx += ((right*cos - forward*sin)*speed-vx)*accel;
      vz += ((-forward*cos-right*sin)*speed-vz)*accel;
      const fromX = player.x, fromZ = player.z;
      if (!world.isBlocked(fromX+vx*dt,fromZ,.38)) player.x += vx*dt;
      else vx = 0;
      if (!world.isBlocked(player.x,fromZ+vz*dt,.38)) player.z += vz*dt;
      else vz = 0;
      const dist = Math.hypot(player.x-fromX,player.z-fromZ);
      if (jumpQueued && player.y === 0 && player.stamina >= 14) {
        vy = 6.7; player.stamina -= 14; regenAt = time+.58; audio.play('jump');
      }
      jumpQueued = false;
      if (player.y > 0 || vy > 0) {
        vy -= dt*18;
        player.y = Math.max(0,player.y+vy*dt);
        if (!player.y) { vy = 0; audio.play('land'); shake = .045; }
      }
      if (running && dist > .001) {
        player.stamina = Math.max(0,player.stamina-11*dt);
        regenAt = time+.64;
      } else if (time >= regenAt) {
        player.stamina = Math.min(100,player.stamina+19*dt);
      }
      const nextStride = player.y === 0 && dist > .001 ? (running ? 1 : .72) : 0;
      stance += (nextStride-stance)*(1-Math.exp(-dt*13));
      const prev = phase;
      phase = (phase+dist*(running ? 1.79 : 2.31)) % TAU;
      if (Math.floor(phase/Math.PI) !== Math.floor(prev/Math.PI) && nextStride) audio.play('step');
      shake = Math.max(0,shake-dt); punch = Math.max(0,punch-dt);
    }
    function simulate(dt) {
      const hp = player.hp;
      // Advance movement and NPCs on the same clock, not wall time or GPU frame count.
      const step = 1/60;
      accumulator += dt;
      while (accumulator >= step && mode === 'playing') {
        accumulator -= step;
        time += step; move(step);
        // Skip intermediate instance-buffer rebuilds on slower machines.
        gameplay.update(step,time,accumulator < step);
        if (player.hp <= 0) { die(); return; }
      }
      if (player.hp < hp) { shake = .17; hud.hit(); }
      if (mode !== 'playing') return;
      sinceSave += dt; sinceHUD += dt;
      if (sinceSave >= 12) save();
      if (sinceHUD >= 1/15) updateHUD();
    }
    function hours() { return (19.75 + time/36) % 24; }
    function motion() {
      const vehicle = !!ride?.active;
      const speed = vehicle ? ride.speed : Math.hypot(vx,vz), moving = speed > .12;
      const sprinting = !vehicle && moving && !tired && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
      return {speed,moving,sprinting,vehicle,clock:clock(),hours:hours()};
    }
    function clock() {
      const m = Math.floor(hours()*60);
      return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
    }
    const district = () => world.districtAt(player.x,player.z);
    function updateHUD(streetGuide=mode==='playing') {
      sinceHUD = 0;
      const neighborhood = district();
      audio.ambience?.update(neighborhood,hours());
      const weather = world.weatherAt?.(player.x,player.z,time)?.label;
      const bike = ride?.state();
      audio.rideTone?.update(bike);
      hud.update({
        ...gameplay.getHUD(streetGuide), player, district:neighborhood, weather, time:clock(), yaw, firstPerson,
        places:world.places || [], lookMode, invertY, ride:bike,
        sound:!audio.muted && audio.volume > 0, quality,
      });
    }
    function illuminate() {
      const hour = mode === 'title' ? 19.75 : hours();
      const sky = world.sky?.material?.uniforms;
      if(world.optics) {
        world.optics.setScene(hour,world.weather,sky,key,ambient,world.textureLight,rim);
      } else {
        const sun = hour*TAU/24, day = (1-Math.cos(sun))*.5;
        key.position.set(8*Math.sin(sun),3+9*day,5);
        key.intensity = 1.08 + 1.7*day;
        ambient.intensity = 1.42 + 1.36*day;
        if(sky)sky.daylight.value=day;
      }
      scene.fog.color.copy(baseFog).lerp(nightFog,(1-(sky?.daylight.value??.5))*.58);
    }
    let folded = false, openFor = 0;
    function view(dt) {
      const title = mode === 'title', mounted = !!ride?.active;
      let angle = yaw, tilt = pitch, third = !firstPerson;
      if (title || firstPerson) { folded = false; openFor = 0; boom = 1; }
      const push = Math.sin(Math.PI*punch/.31);
      if (title) {
        // Gentle dolly and a clean vanishing point behind the menu.
        const drift = reducedEffects ? 0 : titleTime;
        camera.position.set(-1.8+Math.sin(drift*.13)*.67,2.29+Math.sin(drift*.19)*.08,8.65);
        angle = -.135 + Math.sin(drift*.1)*.032;
        tilt = .038;
        third = true;
      } else {
        let dx = 0, dz = 0, lift = 0;
        if (third) {
          // Shorten the boom immediately at occluders. Ease out when space reopens.
          const reach = mounted ? 4.2 : 3.3;
          const back = reach*Math.cos(tilt), side = mounted ? .65 : .53;
          dx = Math.sin(angle)*back+Math.cos(angle)*side;
          dz = Math.cos(angle)*back-Math.sin(angle)*side;
          lift = (mounted ? .65 : .41)-reach*Math.sin(tilt);
          let clearance = 1;
          for (let i=1;i<=18;i++) {
            const f = i/18;
            if (world.isBlocked(player.x+dx*f,player.z+dz*f,.23)) {
              clearance = (i-1)/18; break;
            }
          }
          if (lift < -1.42) clearance = Math.min(clearance,-1.42/lift);
          // The walking footprint cannot see overhead signs and low roofs.
          // Reserve the near-plane corners, plus room for the camera bob.
          const pad = clamp(camera.near*(1.5+camera.aspect),.18,.42);
          clearance = world.cameraLimit(player.x,player.y+1.58,player.z,dx,lift,dz,clearance,pad);
          const enter = mounted ? .29 : .21;
          if (clearance < enter) {
            folded = true; openFor = 0;
          } else if (folded) {
            // Brief gaps between adjacent surfaces must not flash the rider
            // or first-person hands. An explicit V switch bypasses this hold.
            openFor = clearance >= enter+.09 ? openFor+dt : 0;
            if (openFor >= (reducedEffects ? .16 : .11)) folded = false;
          }
          boom = Math.min(clearance,boom + dt*3.1);
          dx *= boom; dz *= boom; lift *= boom;
          if (folded || boom < enter) { third = false; dx = dz = lift = 0; }
        }
        const bob = reducedEffects ? 0 : stance*Math.sin(phase*2)*(third ? .012 : .029);
        camera.position.set(player.x+dx,player.y+1.58+lift+bob,player.z+dz);
        if (!reducedEffects) {
          tilt += shake*.16*Math.sin(time*73) + push*.011;
          angle += shake*.092*Math.cos(time*58);
        }
      }
      pose(player,yaw,phase,stance,third,push,attacks % 2 ? 1 : -1,player.y>0,mounted);
      ride?.draw(yaw,third,time,reducedEffects);
      camera.rotation.set(tilt,angle,0,'YXZ');
      const boost = reducedEffects ? 0 : clamp((Math.hypot(vx,vz)-5)*1.42,0,5);
      const fov = title ? 61 : (third ? 66 : 73) + boost;
      if (Math.abs(fov-camera.fov) > .02) {
        camera.fov += (fov-camera.fov)*(1-Math.exp(-11*dt)); camera.updateProjectionMatrix();
      }
    }
    // Read-only diagnostic snapshot: no references into mutable simulation objects.
    function snapshot() {
      const h = gameplay.getHUD(mode==='playing');
      return JSON.parse(JSON.stringify({
        ...h, mode, graphics, ...player, player, firstPerson, yaw, pitch, clock:clock(),
        time, district:district(), hasSave:!!currentSave(),
        chunkCount:world.chunks?.size || 0, blockX:Math.floor(player.x/96), blockZ:Math.floor(player.z/96),
        drawCalls:renderer.info.render.calls, triangles:renderer.info.render.triangles,
        attacks, dialogName, pointerLocked:document.pointerLockElement === canvas, dragging:dragId !== null,
        lookMode, invertY, reducedEffects, edgeTurn, motion:motion(),
        weather:world.weatherAt?.(player.x,player.z,time), ambience:audio.ambience?.signature || '',
        ride:ride?.state() || null, photo:photo?.state() || null,
        muted:audio.muted, volume:audio.volume, quality, sensitivity,
      }));
    }
    hud.title(!!currentSave());
    let previous = performance.now();
    function frame(now) {
      if (failed) return;
      try {
        const active = mode === 'title' || mode === 'playing';
        // Preserve a static rendered frame behind pause, dialogue and death screens.
        if (document.hidden || graphics === 'lost' || graphics === 'failed') {
          previous = now;
        } else if (graphics === 'redraw') {
          previous = now; recoverFrame();
        } else if (!active && !needsRedraw) {
          previous = now;
        } else if (mode !== 'title' || needsRedraw || now-previous >= 32) {
          const dt = clamp((now-previous)/1000,0,.2); previous = now;
          needsRedraw = false;
          if (mode === 'playing') simulate(dt);
          if (mode === 'title') titleTime += dt;
          if (active) world.update(player.x,player.z,dt,mode === 'title' ? titleTime : time);
          if (photo?.active) photo.render();
          else { illuminate(); view(dt); renderer.render(scene,camera); }
        }
        requestAnimationFrame(frame);
      } catch (error) { fatal(error); }
    }
    frame(previous);
    if (!failed) window.neonDrift = Object.freeze({snapshot});
  }

  try { launch(); } catch (error) { fatal(error); }
})();
