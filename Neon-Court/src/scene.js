import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeActor } from './actor.js';
import { venueFor } from './venues.js';
import { placeHeldBall, COURT } from './game.js';
import { RenderResolution } from './resolution.js';
import { fitStreetFrame, streetCameraPosition, fitFullFrame, fullCameraPosition } from './camera.js';
import { softShadowTexture } from './shadow.js';
import { makeBasketball } from './basketball.js';

const C = { ink: 0x18212c, steel: 0x354351, lime: 0xd9ff43, orange: 0xff7438, white: 0xe9f5e9 };
const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true, ...opts });
const mesh = (geo, material, parent) => { const m = new THREE.Mesh(geo, material); if (parent) parent.add(m); return m; };
const box = (parent, x, y, z, a, b, c, material) => { const m = mesh(new THREE.BoxGeometry(a, b, c), material, parent); m.position.set(x, y, z); return m; };
const ball = (parent, x, y, z, r, material, detail = 1) => { const m = mesh(new THREE.IcosahedronGeometry(r, detail), material, parent); m.position.set(x, y, z); return m; };
function rod(parent, a, b, r, material, sides = 8) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), delta = end.clone().sub(start);
  const m = mesh(new THREE.CylinderGeometry(r, r, delta.length(), sides), material, parent);
  m.position.copy(start).addScaledVector(delta, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()); return m;
}
// Batch stationary opaque meshes by material and area, retaining culling for distant scenery.
function batchWorld(world) {
  const byMaterial = new Map();
  for (const object of world.children) {
    if (!object.isMesh || object.isInstancedMesh || Array.isArray(object.material) || object.material.transparent) continue;
    const geo = object.geometry;
    if (!geo.index || !geo.getAttribute('normal') || !geo.getAttribute('uv')) continue;
    const cell = `${Math.floor(object.position.x / 16)},${Math.floor(object.position.z / 16)}`;
    if (!byMaterial.has(object.material)) byMaterial.set(object.material, new Map());
    const cells = byMaterial.get(object.material);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(object);
  }
  for (const [material, cells] of byMaterial) for (const objects of cells.values()) {
    if (objects.length < 2) continue;
    const pieces = objects.map(object => {
      object.updateMatrix();
      const geometry = object.geometry.clone(); geometry.applyMatrix4(object.matrix); geometry.clearGroups(); return geometry;
    });
    const merged = mergeGeometries(pieces, false);
    pieces.forEach(geometry => geometry.dispose());
    if (!merged) continue;
    world.add(new THREE.Mesh(merged, material));
    for (const object of objects) { world.remove(object); object.geometry.dispose(); }
  }
}
function disposeWorld(world) {
  const geometries=new Set(), materials=new Set(), maps=new Set();
  world.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const material of [object.material].flat()) {
      materials.add(material); if (material.map) maps.add(material.map);
    }
  });
  geometries.forEach(geometry=>geometry.dispose()); materials.forEach(material=>material.dispose());
  maps.forEach(map=>map.dispose());
}
function seeded(seed = 91827) { let n = seed; return () => { n = (n * 16807) % 2147483647; return (n - 1) / 2147483646; }; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function courtTexture(venue) {
  const [c, g] = canvas(2048, 1100), random = seeded();
  g.fillStyle = venue.floor; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 65000; i++) {
    g.fillStyle = random() > 0.5 ? 'rgba(210,255,221,.055)' : 'rgba(4,30,36,.08)';
    g.fillRect(random() * c.width, random() * c.height, 1 + random() * 3, 1 + random() * 2);
  }
  if (venue.name === 'BLOCK 04') {
    g.strokeStyle = 'rgba(25,48,40,.3)'; g.lineWidth = 1.7;
    for (let i=0;i<30;i++) {
      let x=random()*c.width, y=random()*c.height; g.beginPath(); g.moveTo(x,y);
      for (let j=0;j<5;j++) { x+=random()*35-12; y+=random()*26-10; g.lineTo(x,y); }
      g.stroke();
    }
  }
  g.save(); g.scale(c.width / 28, c.height / 15); g.translate(14, 7.5);
  g.fillStyle = venue.key;
  for (const s of [-1, 1]) g.fillRect(s === 1 ? 8 : -13.5, -2.45, 5.5, 4.9);
  g.fillStyle = 'rgba(10,43,48,.14)';
  for (let x = -14; x < 14; x += 2.8) g.fillRect(x, -7.5, 0.018, 15);
  for (let z = -7.5; z < 7.5; z += 2.5) g.fillRect(-14, z, 28, 0.016);
  g.strokeStyle = venue.lines; g.lineWidth = 0.085; g.lineJoin = 'round';
  g.strokeRect(-13.5, -7, 27, 14);
  const line = (x, z, a, b) => { g.beginPath(); g.moveTo(x, z); g.lineTo(a, b); g.stroke(); };
  const arc = (x, z, r, a, b) => { g.beginPath(); g.arc(x, z, r, a, b); g.stroke(); };
  line(0, -7, 0, 7); arc(0, 0, 1.85, 0, Math.PI * 2);
  for (const s of [-1, 1]) {
    g.strokeRect(s === 1 ? 8 : -13.5, -2.45, 5.5, 4.9);
    arc(s * 8, 0, 1.8, 0, Math.PI * 2);
    g.save(); g.translate(s * 12.45, 0); if (s === -1) g.rotate(Math.PI);
    arc(0, 0, 6.75, Math.PI / 2, Math.PI * 1.5);
    line(0, -6.75, 1.05, -6.75); line(0, 6.75, 1.05, 6.75);
    arc(0, 0, 1.25, Math.PI / 2, Math.PI * 1.5); g.restore();
    for (let k = 0; k < 3; k++) { const x = s * (9.2 + k * 1.25); line(x, -2.45, x, -2.75); line(x, 2.45, x, 2.75); }
  }
  g.restore();
  g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(-0.12);
  g.font = 'italic 900 105px Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#d9ff43'; g.fillText('R//R', 0, 0); g.restore();
  for (const x of [180, 1868]) {
    g.save(); g.translate(x, 550); g.rotate(x < 1000 ? -Math.PI / 2 : Math.PI / 2);
    g.font = 'italic 900 32px Impact, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffe8c6'; g.fillText('RIM RUN  /  01', 0, 0); g.restore();
  }
  // Project the fixed basket frames onto the court using the scene's sun direction.
  g.save(); g.scale(c.width/28,c.height/15); g.translate(14,7.5);
  const project=(x,y,z)=>[x-4*y/17,z+11*y/17];
  const stroke=(a,b,width)=>{g.lineWidth=width;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();};
  g.strokeStyle='rgba(15,26,29,.24)'; g.fillStyle='rgba(15,26,29,.17)'; g.lineCap='round';
  for (const s of [-1,1]) {
    const x=s*13.65, post=s*14.15;
    stroke(project(post,.2,0),project(post,3.8,0),.24);
    stroke(project(post,3.8,0),project(x,3.65,0),.2);
    const board=[[x,3.07,-.925],[x,4.19,-.925],[x,4.19,.925],[x,3.07,.925]].map(p=>project(...p));
    g.beginPath(); g.moveTo(...board[0]); for (const p of board.slice(1)) g.lineTo(...p); g.closePath(); g.fill(); g.stroke();
    const rim=project(s*12.45,3.05,0); g.lineWidth=.07; g.beginPath(); g.arc(...rim,.34,0,Math.PI*2); g.stroke();
  }
  g.restore();
  return texture(c);
}
function signTexture(label, sub, bg = '#19232c', fg = '#d9ff43') {
  const [c, g] = canvas(768, 384); g.fillStyle = bg; g.fillRect(0, 0, 768, 384);
  g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(15, 15, 738, 354);
  g.fillStyle = fg; g.font = 'italic 900 105px Impact, sans-serif'; g.textAlign = 'center'; g.fillText(label, 384, 193);
  g.font = 'bold 26px monospace'; g.fillText(sub, 384, 273); return texture(c);
}
function muralTexture() {
  const [c,g] = canvas(2048,512), random = seeded(44321);
  g.fillStyle='#785446'; g.fillRect(0,0,c.width,c.height);
  for(let y=0;y<512;y+=32) for(let x=-80+(y%64?40:0);x<2048;x+=80) {
    g.fillStyle=['#a36f50','#946449','#aa7858','#88614d'][Math.floor(random()*4)];
    g.fillRect(x+2,y+2,76,28);
  }
  for(let i=0;i<3800;i++) {
    g.fillStyle=random()>.5?'rgba(37,32,28,.13)':'rgba(255,213,151,.12)';
    g.fillRect(random()*2048,random()*512,2+random()*7,1+random()*3);
  }
  const tags=[['RIM CITY','#eab542','#253c59'],['BLOCK 04','#53b6bd','#303249'],['STREET RUN','#e47754','#34314e']];
  tags.forEach(([label,fill,outline],i)=>{
    g.save(); g.translate(340+i*685,260); g.rotate(i%2 ? .035 : -.045);
    for(let j=0;j<38;j++) {
      g.fillStyle=j%2?fill:outline; g.globalAlpha=.65;
      g.beginPath(); g.arc((random()-.5)*620,(random()-.5)*240,2+random()*8,0,Math.PI*2); g.fill();
    }
    g.globalAlpha=1; g.textAlign='center'; g.textBaseline='middle'; g.font='italic 900 100px Impact, sans-serif';
    g.lineJoin='round'; g.lineWidth=17; g.strokeStyle=outline; g.strokeText(label,0,0,620);
    g.fillStyle=fill; g.fillText(label,0,0,620); g.lineWidth=3; g.strokeStyle='#f1deb1'; g.strokeText(label,0,0,620);
    g.restore();
  });
  return texture(c);
}
function makeHoop(scene, s, materials) {
  const { steel, orange, white, dark } = materials;
  const x = s * 13.65, rimX = s * 12.45;
  box(scene, x + s * 0.5, 0.16, 0, 1.1, 0.32, 1.5, dark);
  rod(scene, [x + s * 0.5, 0.2, 0], [x + s * 0.5, 3.8, 0], 0.12, steel);
  rod(scene, [x + s * 0.5, 3.8, 0], [x, 3.65, 0], 0.1, steel);
  const glass = mat(0x93d2ce, { transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  box(scene, x, 3.63, 0, 0.09, 1.12, 1.85, glass);
  for (const z of [-0.925, 0.925]) rod(scene, [x, 3.07, z], [x, 4.19, z], 0.045, white);
  for (const y of [3.07, 4.19]) rod(scene, [x, y, -0.925], [x, y, 0.925], 0.045, white);
  for (const z of [-0.3, 0.3]) rod(scene, [x - s * 0.055, 3.18, z], [x - s * 0.055, 3.62, z], 0.026, orange);
  for (const y of [3.18, 3.62]) rod(scene, [x - s * 0.055, y, -0.3], [x - s * 0.055, y, 0.3], 0.026, orange);
  const rim = mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 32), orange, scene);
  rim.rotation.x = Math.PI / 2; rim.position.set(rimX, 3.05, 0);
  rod(scene, [x, 3.05, 0], [rimX + s * 0.32, 3.05, 0], 0.045, orange);
  const points = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
    points.push(rimX + Math.cos(a) * 0.32, 3.03, Math.sin(a) * 0.32, rimX + Math.cos(b) * 0.2, 2.55, Math.sin(b) * 0.2);
    points.push(rimX + Math.cos(a) * 0.32, 3.03, Math.sin(a) * 0.32, rimX + Math.cos(a - Math.PI / 6) * 0.2, 2.55, Math.sin(a - Math.PI / 6) * 0.2);
  }
  const net = new THREE.BufferGeometry(); net.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  net.translate(-rimX, -3.05, 0);
  const strings = new THREE.LineSegments(net, new THREE.LineBasicMaterial({ color: 0xe7f5dc, transparent: true, opacity: 0.85 }));
  strings.position.set(rimX, 3.05, 0); scene.add(strings); return strings;
}

export class CourtScene {
  constructor(host, initialVenue = 'dusk') {
    this.host = host; this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x80576a, 0.016);
    this.camera = new THREE.PerspectiveCamera(43, 1, 0.1, 180);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.resolution = new RenderResolution(window.devicePixelRatio);
    this.renderer.setPixelRatio(this.resolution.ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2; host.appendChild(this.renderer.domElement);
    const hemi = new THREE.HemisphereLight(0xffe1c2, 0x659ba0, 2.1); this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffc185, 3.1); sun.position.set(4, 17, -11); this.scene.add(sun);
    this.sunLight = sun;
    const fill = new THREE.DirectionalLight(0xb3eaff, 1.2); fill.position.set(-8, 9, 12); this.scene.add(fill);
    this.worlds = new Map();
    this.setVenue(initialVenue);
    this.actors = Array.from({ length: 6 }, (_, i) => { const a = makeActor(i < 3 ? 0 : 1, i % 3); this.scene.add(a.root); return a; });
    this.ball = makeBasketball(); this.scene.add(this.ball);
    this.ballShadow = mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ color: 0x132127, map:softShadowTexture(), transparent: true, opacity: 0.5, depthWrite: false }), this.scene);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.trail = Array.from({ length: 7 }, (_, i) => {
      const t = mesh(new THREE.SphereGeometry(0.12 * (1 - i / 8), 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd476, transparent: true, opacity: 0.7 * (1 - i / 8), depthWrite: false }), this.scene);
      t.visible = false; return t;
    });
    this.trailPositions = [];
    this.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 48);
    this.sparks.frustumCulled = false; this.sparks.count = 0; this.scene.add(this.sparks);
    this.particles = []; this.effectTime = 0; this.shake = 0; this.dummy = new THREE.Object3D();
    this.preview = true; this.camera.position.set(2, 4.1, 13);
    this.cameraTarget=new THREE.Vector3(); this.cameraPosition=new THREE.Vector3();
    this.cameraBase=this.camera.position.clone(); this.cameraLook=new THREE.Vector3(5,1,-1.3); this.cameraMode = '';
    this.previewBall = { x:0, y:0, z:0 }; this.previewPlayer = { x:6, z:4.8, angle:.2, handBlend:1, dribblePhase:0 };
    this.streetFrame = {};
    this.fullHoops = [{x:COURT.hoopX,z:0},{x:-COURT.hoopX,z:0}];
    this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.resize(); this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(host);
  }
  setVenue(key) {
    const venue = venueFor(key); if (this.currentVenue === venue) return;
    this.currentVenue = venue;
    if (this.world) this.scene.remove(this.world);
    let entry = this.worlds.get(venue);
    if (entry) { this.worlds.delete(venue); this.worlds.set(venue,entry); }
    else {
      const [sky, paint] = canvas(8, 512), gradient = paint.createLinearGradient(0, 0, 0, 512);
      [0, .42, .7, 1].forEach((stop,i) => gradient.addColorStop(stop, venue.sky[i]));
      paint.fillStyle = gradient; paint.fillRect(0, 0, 8, 512);
      this.world = new THREE.Group();
      const materials = { steel: mat(C.steel), orange: mat(C.orange), white: mat(C.white), dark: mat(C.ink) };
      this.buildWorld(materials, venue);
      const nets = [makeHoop(this.world, -1, materials), makeHoop(this.world, 1, materials)];
      batchWorld(this.world);
      entry = { world:this.world, nets, sky:texture(sky) }; this.worlds.set(venue,entry);
    }
    this.world=entry.world; this.nets=entry.nets; this.netTimes=[-10,-10];
    this.scene.add(this.world); this.scene.background=entry.sky;
    this.scene.fog.color.setHex(venue.fog); this.sunLight.color.setHex(venue.light);
    // Keep the two most recently used venues. Release GPU resources on eviction.
    while (this.worlds.size > 2) {
      const oldest=this.worlds.keys().next().value, stale=this.worlds.get(oldest);
      this.worlds.delete(oldest); disposeWorld(stale.world); stale.sky.dispose();
    }
  }
  buildWorld(m, venue) {
    const scene = this.world, random = seeded(venue.seed);
    box(scene, 0, -0.38, 0, 33, 0.65, 19.5, mat(0x263c42));
    box(scene, 0, -0.82, 0, 180, 0.25, 180, mat(0x333842));
    const court = mesh(new THREE.PlaneGeometry(28, 15), new THREE.MeshStandardMaterial({ map: courtTexture(venue), roughness: 0.93 }), scene);
    court.rotation.x = -Math.PI / 2; court.position.y = 0;
    // Apartment blocks and lit windows form the skyline.
    const buildings = [mat(0x403949), mat(0x494252), mat(0x363849), mat(0x594552)];
    const windows = [], colors = [];
    for (let row = 0; row < 2; row++) for (let x = -68; x < 58; x += 4.8 + random() * 3) {
      const w = 3.8 + random() * 3.5, h = 4 + random() * (row ? 13 : 7), z = -23 - row * 15 - random() * 3;
      box(scene, x, h / 2 - 0.6, z, w, h, 4.5, buildings[Math.floor(random() * buildings.length)]);
      box(scene, x, h - 0.55, z, w + 0.2, 0.27, 4.7, m.dark);
      if (row && random() > 0.5) {
        rod(scene, [x, h - 0.4, z], [x, h + 1.8, z], 0.045, m.steel);
        rod(scene, [x - 0.6, h + 1.3, z], [x + 0.6, h + 1.3, z], 0.035, m.steel);
      }
      for (let yy = 1; yy < h - 1; yy += 1.35) for (let xx = -w / 2 + 0.65; xx < w / 2 - 0.3; xx += 0.95) {
        if (random() < 0.53) { windows.push([x + xx, yy, z + 2.27]); colors.push(random() > 0.22 ? 0xf0ac77 : 0x87b9b3); }
      }
    }
    const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.67), new THREE.MeshBasicMaterial({ color: 0xffffff }), windows.length);
    const dummy = new THREE.Object3D(); windows.forEach((p, i) => { dummy.position.set(...p); dummy.updateMatrix(); win.setMatrixAt(i, dummy.matrix); win.setColorAt(i, new THREE.Color(colors[i])); }); scene.add(win);
    const wire = [];
    const fence = (a, b, count) => {
      for (let i = 0; i <= count; i++) {
        const t = i / count, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        rod(scene, [x, 0, z], [x, 3.2, z], 0.045, m.steel);
      }
      rod(scene, [a[0], 3.2, a[1]], [b[0], 3.2, b[1]], 0.045, m.steel);
      rod(scene, [a[0], 0.25, a[1]], [b[0], 0.25, b[1]], 0.035, m.steel);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      for (let u = -3; u < len; u += 0.45) for (const dir of [-1, 1]) {
        const lo = Math.max(0, -u), hi = Math.min(3, len - u); if (hi <= lo) continue;
        const y1 = dir > 0 ? lo + 0.2 : 3.2 - lo, y2 = dir > 0 ? hi + 0.2 : 3.2 - hi;
        wire.push(a[0] + (u + lo) * ux, y1, a[1] + (u + lo) * uz, a[0] + (u + hi) * ux, y2, a[1] + (u + hi) * uz);
      }
    };
    fence([-16, -9.4], [16, -9.4], 10); fence([-16, -9.4], [-16, 8.5], 6); fence([16, -9.4], [16, 8.5], 6);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x64747a, transparent: true, opacity: 0.34 })));
    if (venue.name === 'BLOCK 04') {
      box(scene, 0, 2.05, -10.3, 32, 4.1, .35, mat(0x785446));
      const mural = mesh(new THREE.PlaneGeometry(32, 4.1), new THREE.MeshStandardMaterial({ map:muralTexture(), roughness:1 }), scene);
      mural.position.set(0,2.05,-10.1);
    } else {
      const sign = mesh(new THREE.PlaneGeometry(5.4, 2.7), new THREE.MeshStandardMaterial({ map: signTexture('RIM//RUN', `STREET LEAGUE  /  ${venue.index}`), emissive: 0x28320b, emissiveIntensity: 0.25, side: THREE.DoubleSide }), scene);
      sign.position.set(2.5, 2.0, -9.28);
    }
    const edge = new THREE.MeshStandardMaterial({ color: new THREE.Color(venue.lines), emissive: new THREE.Color(venue.lines), emissiveIntensity: venue.name === 'METRO DECK' ? 1.4 : 0.12 });
    for (let x=-15; x<15; x+=1.4) box(scene, x, -0.035, -8.5, .95, .025, .08, edge);
    for (const x of venue.name === 'BLOCK 04' ? [] : [-9, 10]) {
      const banner = mesh(new THREE.PlaneGeometry(3.3, 1.25), new THREE.MeshStandardMaterial({ map: signTexture(venue.name, `COURT  /  ${venue.index}`, '#202d35', venue.lines), side: THREE.DoubleSide }), scene);
      banner.position.set(x, 1.65, -9.27);
    }
    if (venue.name === 'METRO DECK') {
      for (const x of [-14,-7,7,14]) {
        box(scene, x, 4.6, -9.6, .12, 2.8, .12, m.steel);
        box(scene, x, 5.8, -9.6, .25, .5, .25, edge);
      }
    } else if (venue.name === 'HARBOR LOT') {
      const cargo = [mat(0xbd6842), mat(0x427780), mat(0xb38e50)];
      for (let x=-24; x<25; x+=7) {
        box(scene, x, .55, -16, 5.8, 2.4, 2.5, cargo[Math.floor(random()*3)]);
        for (let k=-2;k<=2;k++) box(scene, x+k, .55, -14.73, .065, 2.2, .04, m.steel);
      }
    }
    for (const x of [-13, 13]) {
      rod(scene, [x, 0, -9.6], [x, 8.5, -9.6], 0.1, m.steel);
      box(scene, x, 8.4, -9.6, 2.1, 0.6, 0.28, m.dark);
      const lamp = mat(0xffebbe, { emissive: 0xffc47d, emissiveIntensity: 2 });
      for (let j = -2; j <= 2; j++) box(scene, x + j * 0.38, 8.4, -9.42, 0.28, 0.38, 0.08, lamp);
    }
    // A large low sun and horizontal haze bands behind the buildings.
    const sun = mesh(new THREE.CircleGeometry(venue.name === 'METRO DECK' ? 4 : 7, 64), new THREE.MeshBasicMaterial({ color: venue.sun, fog: false, side: THREE.DoubleSide }), scene);
    sun.position.set(-12, 14, -57);
  }
  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
  }
  pulse(type, point, team = 0) {
    if (this.motionPreference.matches) return;
    if (type === 'score') {
      const side = point.x < 0 ? 0 : 1; this.netTimes[side] = this.effectTime; this.shake = 0.045;
    } else if (type === 'block') this.shake = 0.025;
    const count = type === 'score' ? 32 : 12, color = team === 0 ? 0xd9ff43 : 0xff8147;
    for (let i=0; i<count; i++) {
      const a = Math.random() * Math.PI * 2, speed = 0.7 + Math.random() * 2.2;
      this.particles.push({ x: point.x, y: point.y, z: point.z, vx: Math.cos(a)*speed, vy: Math.random()*2.7, vz: Math.sin(a)*speed,
        life: 0.35 + Math.random()*0.55, max: 0.9, color, size: 0.025 + Math.random()*0.055 });
    }
    if (this.particles.length > 48) this.particles.splice(0, this.particles.length - 48);
  }
  effects(dt) {
    this.effectTime += dt; this.shake *= Math.exp(-dt * 14);
    this.nets.forEach((net, i) => {
      const t = this.effectTime - this.netTimes[i];
      const wave = t < 1.1 ? Math.sin(t * 20) * Math.exp(-t * 4) : 0;
      net.scale.y = 1 + wave * 0.65; net.rotation.z = wave * 0.18;
    });
    this.particles = this.particles.filter(p => (p.life -= dt) > 0);
    this.sparks.count = this.particles.length;
    this.particles.forEach((p,i) => {
      p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt; p.vy -= 5*dt;
      this.dummy.position.set(p.x,p.y,p.z); this.dummy.rotation.set(this.effectTime*5+i, this.effectTime*4, 0);
      this.dummy.scale.setScalar(p.size * Math.min(1, p.life / 0.25)); this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i,this.dummy.matrix); this.sparks.setColorAt(i,new THREE.Color(p.color));
    });
    if (this.sparks.instanceMatrix) this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
  }
  render(game, preview, time, appearance = {}, active = false) {
    this.setVenue(preview ? appearance.venue || 'dusk' : game.venue || 'dusk');
    const positions = [[6, 4.8], [-3, -3], [-5, 2], [3, 0], [7, -4], [9, 1]];
    const frameDt = time - (this.lastTime ?? time);
    const renderDt = Math.min(0.1, Math.max(0.001, frameDt));
    const configured = this.resolution.configure(appearance.quality || 'auto', window.devicePixelRatio);
    const adapted = this.resolution.sample(frameDt, active);
    if (configured || adapted) this.renderer.setPixelRatio(this.resolution.ratio);
    const blend = 1 - Math.exp(-renderDt * 18);
    this.lastTime = time;
    this.effects(Math.min(0.05, Math.max(0.001, (time - (this.effectLastTime || time))))); this.effectLastTime = time;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], p = game?.players.find(q => q.team === (i < 3 ? 0 : 1) && q.slot === i % 3);
      a.root.visible = preview || !!p; if (!a.root.visible) continue;
      a.customize(preview ? (i === 0 ? appearance.number ?? 7 : [7,3,11][i % 3]) : p.number,
        preview ? (i < 3 ? appearance.color ?? 0 : 0) : p.color ?? game.color, preview ? (i === 0 ? appearance.role || 'guard' : ['guard','wing','big'][i % 3]) : p.role);
      const x = preview ? positions[i][0] : p.x, z = preview ? positions[i][1] : p.z;
      const angle = preview ? (i === 0 ? 0.2 : i < 3 ? Math.PI / 2 : -Math.PI / 2) : p.angle;
      a.root.position.set(x, 0, z);
      a.root.rotation.y = angle + (!preview && p.action === 'spin' ? (1 - p.actionTime / 0.55) * Math.PI * 2 : 0);
      a.ring.visible = !preview && !game.replay && p.id === game.control;
      const phase = preview ? time * 2 + i : p.gaitPhase;
      const strength = preview ? (i === 0 ? .22 : .05) : p.gaitStrength;
      a.gaitStrength = (a.gaitStrength ?? 0) + (strength - (a.gaitStrength ?? 0)) * blend;
      a.gaitForward = (a.gaitForward ?? 0) + ((preview ? 1 : p.gaitForward) - (a.gaitForward ?? 0)) * blend;
      a.gaitSide = (a.gaitSide ?? 0) + ((preview ? 0 : p.gaitSide) - (a.gaitSide ?? 0)) * blend;
      const stride = preview ? (i === 0 ? .12 : .04) * (i % 2 ? -1 : 1) : Math.sin(phase) * a.gaitStrength * .9 * a.gaitForward;
      const sidestep = preview ? 0 : Math.sin(phase) * a.gaitStrength * .42 * a.gaitSide;
      const shooting = !preview && ['shoot', 'dunk', 'layup', 'alley', 'double', 'fade', 'block'].includes(p.action);
      const jump = !preview && p.jump > 0 ? Math.sin(Math.min(1, p.jump / (p.action === 'double' ? 0.75 : 0.55)) * Math.PI) * 0.48 : 0;
      a.body.position.y = jump;
      a.shadow.material.opacity = .65 - jump * .5;
      const crouch = !preview && (['cross','spin','stepback','stumble','screen'].includes(p.action) || p.posting) ? 0.32 : 0.07;
      a.legs[0].hip.rotation.x = stride - crouch; a.legs[1].hip.rotation.x = -stride - crouch;
      a.legs[0].hip.rotation.z = sidestep; a.legs[1].hip.rotation.z = -sidestep;
      a.legs[0].knee.rotation.x = Math.max(0, -stride) * 0.8 + crouch * 1.5;
      a.legs[1].knee.rotation.x = Math.max(0, stride) * 0.8 + crouch * 1.5;
      if (!preview && p.action === 'fade') {
        a.legs[0].hip.rotation.x = -0.35; a.legs[1].hip.rotation.x = -0.48;
        a.legs[0].knee.rotation.x = a.legs[1].knee.rotation.x = 0.55;
      }
      const look = !preview && game.owner !== p.id ? Math.atan2(Math.sin(Math.atan2(game.ball.x-x, game.ball.z-z)-angle), Math.cos(Math.atan2(game.ball.x-x, game.ball.z-z)-angle)) : 0;
      a.head.rotation.y += (Math.max(-0.8, Math.min(0.8, look)) - a.head.rotation.y) * blend;
      a.head.rotation.x += ((shooting ? -0.18 : 0.06) - a.head.rotation.x) * blend;
      let left = shooting ? -2.65 : -stride * 0.75 - 0.2, right = shooting ? -2.8 : stride * 0.75 - 0.35;
      let le = shooting ? -0.35 : -0.42, re = shooting ? -0.35 : -0.55, spread = shooting ? 0.14 : 0.12;
      if ((!preview && game.owner === p.id && !shooting) || (preview && i === 0)) {
        const side = preview ? 1 : (p.handBlend ?? 1);
        const phase = preview ? time * 6 : (p.dribblePhase ?? time * 7);
        const reach = -0.95 + Math.cos(phase) * 0.25;
        left += (reach - left) * (1 - side) / 2;
        right += (reach - right) * (1 + side) / 2;
        le += (-0.35 - le) * (1 - side) / 2;
        re += (-0.35 - re) * (1 + side) / 2; spread = 0.32;
      }
      const charge = preview ? null : game.humanIds ? game.charges[p.id] : game.online ? game.charges?.[p.id] : p.id === game.control ? game.charge : game.local && p.id === 1 ? game.charge2 : null;
      if (charge != null) { left = -1.3 - charge * 1.8; right = left; le = re = -0.55; }
      if (!preview && ['pass', 'steal'].includes(p.action)) { right = -1.65; re = -0.15; }
      if (!preview && p.action === 'fake') { left = right = -2.1; le = re = -0.65; }
      if (!preview && p.action === 'stumble') { left = -1.2; right = 0.7; spread = 0.75; }
      if (!preview && p.action === 'screen') { left = right = -0.65; le = re = -1.2; spread = 0.3; }
      if (!preview && p.posting && !shooting) { left = right = -0.65; le = re = -0.8; spread = 0.35; }
      if (!preview && p.guarding && !shooting) { left = right = -0.9; le = re = -0.45; spread = 0.8; }
      if (!preview && p.action === 'double' && p.actionTime > 0.56) { left = right = -1.15; le = re = -0.8; }
      if (!preview && p.action === 'layup') { left = -0.85; right = -2.95; le = -0.7; re = -0.15; }
      if (!preview && p.action === 'alley') { left = -1.55; right = -3.0; le = -0.55; re = -0.15; }
      if (!preview && p.action === 'dunk') { left = right = -2.95; le = re = -0.2; spread = 0.12; }
      if (!preview && p.action === 'cross') spread = 0.48;
      if (!preview && ['spin','stepback'].includes(p.action)) { left = -0.8; right = -1.2; spread = 0.48; }
      const approach = (old, value) => old + (value - old) * blend;
      a.arms[0].shoulder.rotation.x = approach(a.arms[0].shoulder.rotation.x, left);
      a.arms[1].shoulder.rotation.x = approach(a.arms[1].shoulder.rotation.x, right);
      a.arms[0].elbow.rotation.x = approach(a.arms[0].elbow.rotation.x, le);
      a.arms[1].elbow.rotation.x = approach(a.arms[1].elbow.rotation.x, re);
      a.arms[0].shoulder.rotation.z = -spread; a.arms[1].shoulder.rotation.z = spread;
      if (preview && i === 0) { a.legs[0].knee.rotation.x = 0.32; a.legs[1].knee.rotation.x = 0.27; }
    }
    if (preview) { this.previewPlayer.dribblePhase = time * 6; placeHeldBall(this.previewBall, this.previewPlayer); }
    const b = preview ? this.previewBall : game.ball;
    this.ball.position.set(b.x, b.y, b.z);
    const spin = preview ? time : game.time; this.ball.rotation.set(spin*.9,spin*.5,spin*3);
    if (!preview && game.flight?.type === 'shot') {
      const history = this.trailPositions;
      if (history.length && (time-history[0].time > .15 || history[0].position.distanceToSquared(this.ball.position) > 16)) history.length = 0;
      history.unshift({ time, position: new THREE.Vector3(b.x,b.y,b.z) });
      while (history.length > 2 && (time-history.at(-1).time > .26 || history.length > 64)) history.pop();
      this.trail.forEach((t, i) => {
        const at = time - (i+1)*.03;
        let j = 1; while (j < history.length && history[j].time > at) j++;
        t.visible = j < history.length;
        if (t.visible) {
          const newer = history[j-1], older = history[j];
          t.position.copy(older.position).lerp(newer.position, (at-older.time)/Math.max(.00001,newer.time-older.time));
        }
      });
    } else { this.trailPositions.length = 0; this.trail.forEach(t => { t.visible = false; }); }
    this.ballShadow.position.set(b.x - b.y*.08, 0.019, b.z + b.y*.18);
    this.ballShadow.scale.setScalar(1 + Math.min(4,b.y)*.1); this.ballShadow.material.opacity = .55*Math.exp(-b.y*.35);
    const target = this.cameraTarget, pos = this.cameraPosition;
    if (preview) {
      const drift = this.motionPreference.matches ? 0 : Math.sin(time * 0.19) * 0.35;
      pos.set(2 + drift, 4.1, 13); target.set(5, 1, -1.3);
    } else if (game.replay && game.camera === 1) {
      pos.set(game.ball.x - 5.5, 4.3, game.ball.z + 8); target.set(game.ball.x, Math.max(1.1, game.ball.y*.7), game.ball.z);
    } else if (game.court === 'street') {
      const player = game.player(), hoop = game.hoop(player.team);
      const other = game.local ? game.players[1] : null;
      const frame = fitStreetFrame(this.streetFrame, player, hoop, game.owner === null ? game.ball : null, this.camera.aspect, other);
      streetCameraPosition(pos,frame); target.set(frame.x,.95,frame.z);
    } else {
      const frame=fitFullFrame(this.streetFrame,game.player(),game.ball,this.fullHoops,this.camera.aspect);
      fullCameraPosition(pos,frame); target.set(frame.x,.3,frame.z);
    }
    const cameraMode = preview ? 'preview' : game.replay && game.camera === 1 ? 'replay' : game.court;
    if (cameraMode !== this.cameraMode) {
      this.cameraBase.copy(pos); this.cameraLook.copy(target); this.cameraMode = cameraMode;
    } else {
      this.cameraBase.lerp(pos, 1-Math.exp(-6.3*renderDt));
      this.cameraLook.lerp(target, 1-Math.exp(-12*renderDt));
    }
    this.camera.position.copy(this.cameraBase);
    if (!this.motionPreference.matches && this.shake > .001) { this.camera.position.x += Math.sin(time*95)*this.shake; this.camera.position.y += Math.cos(time*83)*this.shake; }
    this.camera.lookAt(this.cameraLook);
    this.renderer.render(this.scene, this.camera);
  }
}
