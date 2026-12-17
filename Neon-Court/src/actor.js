import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, AWAY_COLORS, roleFor } from './roster.js';
import { softShadowTexture } from './shadow.js';

const ink = new THREE.MeshBasicMaterial({ color: 0x20232b, side: THREE.BackSide });
const materials = new Map();
function paint(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.82 }));
  return materials.get(color);
}
function shape(parent, geometry, material, position = [0, 0, 0], outline = false) {
  const m = new THREE.Mesh(geometry, material); parent.add(m); m.position.set(...position);
  if (outline) {
    const edge = new THREE.Mesh(geometry, ink); edge.scale.set(1.035, 1.016, 1.035); m.add(edge);
  }
  return m;
}
function oval(parent, position, scale, material, outline = false) {
  const m = shape(parent, new THREE.SphereGeometry(1, 12, 9), material, position, outline);
  m.scale.set(...scale); return m;
}
// Elliptical cross sections, ordered from bottom to top. Each row is y, width, depth, depth offset.
function loft(parent, rows, material, outline = false, segments = 12) {
  const positions = [], indices = [];
  const centerY = (rows[0][0] + rows.at(-1)[0]) / 2;
  for (const [y, w, d, z = 0] of rows) for (let j = 0; j < segments; j++) {
    const a = j / segments * Math.PI * 2; positions.push(Math.cos(a) * w, y - centerY, z + Math.sin(a) * d);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < segments; j++) {
    const a = i * segments + j, b = i * segments + (j + 1) % segments, c = a + segments, d = b + segments;
    indices.push(a, c, d, a, d, b);
  }
  const geo = new THREE.BufferGeometry(); geo.setIndex(indices); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.computeVertexNormals();
  return shape(parent, geo, material, [0, centerY, 0], outline);
}
function line(parent, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return shape(parent, new THREE.TubeGeometry(curve, Math.max(4, points.length * 2), radius, 5, false), material);
}
function group(parent, x = 0, y = 0, z = 0) { const g = new THREE.Bone(); parent.add(g); g.position.set(x, y, z); return g; }
// Each rigid part follows one bone. Merge parts by material for GPU skinning.
function batchActor(root, body) {
  root.updateMatrixWorld(true);
  const bones = [], batches = new Map(), originals = new Set();
  body.traverse(object => { if (object.isBone) bones.push(object); });
  const boneIds = new Map(bones.map((bone, index) => [bone, index]));
  function collect(object, bone) {
    if (object.isBone) bone = object;
    if (object.isMesh) {
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      originals.add(object.geometry);
      geometry.applyMatrix4(object.matrixWorld); geometry.clearGroups();
      const count = geometry.getAttribute('position').count;
      if (!geometry.getAttribute('uv')) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count*2), 2));
      const indices = new Uint16Array(count*4), weights = new Float32Array(count*4);
      for (let i=0;i<count;i++) { indices[i*4] = boneIds.get(bone); weights[i*4] = 1; }
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices,4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights,4));
      if (!batches.has(object.material)) batches.set(object.material, []);
      batches.get(object.material).push(geometry);
    }
    for (const child of object.children) collect(child, bone);
  }
  collect(body, body);
  for (const bone of bones) for (const child of [...bone.children]) if (child.isMesh) bone.remove(child);
  originals.forEach(geometry => geometry.dispose());
  const skeleton = new THREE.Skeleton(bones);
  for (const [material, pieces] of batches) {
    const geometry = mergeGeometries(pieces, false); pieces.forEach(piece => piece.dispose());
    if (!geometry) throw new Error('Actor geometry could not be merged');
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,1,0), 1.7);
    root.add(mesh);
  }
}
function numberMap(number) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 88px Impact, sans-serif';
  g.lineWidth = 7; g.strokeStyle = '#26302c'; g.strokeText(String(number), 64, 69);
  g.fillStyle = '#f2f1d9'; g.fillText(String(number), 64, 69);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeActor(team, slot) {
  const root = new THREE.Group(), skin = paint([0xa56543, 0xe0a578, 0x75482e][slot % 3]);
  const body = group(root);
  const hair = paint([0x271c1b, 0x332523, 0x171b23][slot % 3]);
  const jersey = paint(team ? 0xf16935 : COLORS[0].main), trim = paint(team ? 0x4b2524 : COLORS[0].trim);
  const sole = paint(0xe5e5d2), dark = paint(0x222a32), white = paint(0xf5ecd3);
  const cloth = new THREE.MeshStandardMaterial({ color: jersey.color, roughness: 0.92 });
  const piping = new THREE.MeshStandardMaterial({ color: trim.color, roughness: 0.92 });
  loft(body, [[0.95,.235,.155],[1.08,.245,.165],[1.29,.315,.19],[1.43,.355,.175],[1.49,.28,.15]], cloth, true);
  loft(body, [[.91,.25,.163],[.98,.25,.166]], piping);
  for (const s of [-1, 1]) {
    line(body, [[s*.24,1.0,.025],[s*.275,1.16,.035],[s*.34,1.37,.02],[s*.29,1.48,0]], .024, piping);
    line(body, [[s*.22,1.47,.12],[s*.15,1.44,.153],[s*.08,1.42,.17]], .012, piping);
  }
  loft(body, [[1.45,.105,.10],[1.59,.10,.095]], skin);
  const head = group(body, 0, 1.56, 0);
  loft(head, [[.015,.09,.105,.025],[.075,.145,.14,.015],[.19,.175,.158,0],[.30,.16,.145,-.012],[.35,.10,.10,-.02]], skin, true);
  oval(head, [0,.18,.158], [.043,.065,.052], skin);
  for (const s of [-1,1]) {
    oval(head, [s*.17,.16,0], [.042,.073,.046], skin);
    oval(head, [s*.07,.205,.147], [.047,.017,.016], white);
    oval(head, [s*.065,.205,.162], [.018,.017,.010], hair);
    line(head, [[s*.025,.246,.153],[s*.075,.255,.15],[s*.12,.244,.132]], .012, hair);
  }
  line(head, [[-.05,.102,.148],[0,.092,.157],[.048,.102,.148]], .008, paint(0x653c32));
  const cap = shape(head, new THREE.SphereGeometry(1, 12, 7, 0, Math.PI*2, 0, Math.PI*.57), hair, [0,.275,-.018], true);
  cap.scale.set(.178,.125,.16);
  if (slot === 1) {
    for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9; oval(head, [Math.cos(a)*.105,.34,Math.sin(a)*.09-.02], [.063,.07,.062], hair); }
  } else if (slot === 2) {
    for (let i = 0; i < 12; i++) { const a = i * Math.PI * 2 / 12; oval(head, [Math.cos(a)*.125,.31,Math.sin(a)*.105-.02], [.063,.065,.06], hair); }
  } else {
    loft(head, [[.25,.18,.16,-.01],[.295,.18,.16,-.01]], piping);
    const tie = oval(head, [0,.27,-.18], [.05,.042,.07], piping); tie.rotation.x = .3;
  }
  const numberMaterial = new THREE.MeshBasicMaterial({ map: numberMap([7,3,11][slot]), transparent: true, depthWrite: false, side: THREE.DoubleSide });
  for (const side of [-1,1]) {
    const n = shape(body, new THREE.PlaneGeometry(.29,.29), numberMaterial, [0,1.25,side*.192]);
    if (side < 0) n.rotation.y = Math.PI;
  }
  const arms = [], legs = [];
  for (const s of [-1,1]) {
    const shoulder = group(body, s*.33, 1.435, 0);
    oval(shoulder, [0,-.015,0], [.112,.13,.115], skin, true);
    loft(shoulder, [[-.31,.075,.08],[-.23,.09,.095],[-.11,.105,.105],[-.04,.10,.10]], skin, true, 10);
    const elbow = group(shoulder, 0, -.30, 0);
    oval(elbow, [0,0,0], [.077,.079,.08], skin);
    loft(elbow, [[-.28,.06,.065],[-.14,.078,.085],[-.04,.074,.078]], skin, true, 10);
    if (s > 0) loft(elbow, [[-.27,.067,.071],[-.21,.074,.078]], piping);
    const hand = group(elbow, 0, -.29, 0);
    oval(hand, [0,-.055,0], [.066,.095,.052], skin, true);
    oval(hand, [-s*.057,-.045,.015], [.029,.06,.032], skin);
    arms.push({ shoulder, elbow });
    const hip = group(body, s*.135, .94, 0);
    loft(hip, [[-.38,.145,.155],[-.22,.16,.17],[-.04,.15,.15]], cloth, true, 10);
    line(hip, [[s*.14,-.36,.015],[s*.16,-.22,.015],[s*.145,-.06,.015]], .021, piping);
    const knee = group(hip, 0, -.41, 0);
    oval(knee, [0,0,0], [.085,.092,.092], skin);
    loft(knee, [[-.37,.064,.07],[-.22,.085,.092],[-.08,.096,.095],[-.02,.08,.08]], skin, true, 10);
    loft(knee, [[-.39,.072,.079],[-.25,.085,.092]], sole);
    loft(knee, [[-.28,.086,.094],[-.255,.087,.095]], piping);
    const shoe = group(knee, 0, -.405, .035);
    oval(shoe, [0,-.055,.045], [.105,.085,.205], cloth, true);
    oval(shoe, [0,-.105,.045], [.111,.047,.213], sole, true);
    for (let j=0;j<3;j++) line(shoe, [[-.055,-.002-j*.007,.05+j*.035],[0,.012-j*.007,.045+j*.035],[.055,-.002-j*.007,.05+j*.035]], .009, white);
    legs.push({ hip, knee });
  }
  const shadow = shape(root, new THREE.CircleGeometry(.75,32), new THREE.MeshBasicMaterial({ color: 0x172126, map:softShadowTexture(), transparent: true, opacity: .65, depthWrite: false }), [0,.014,0]);
  shadow.rotation.x = -Math.PI/2; shadow.scale.y = .7;
  const ring = shape(root, new THREE.RingGeometry(.59,.65,32), new THREE.MeshBasicMaterial({ color: 0xd9ff43, side: THREE.DoubleSide }), [0,.025,0]);
  ring.rotation.x = -Math.PI/2; ring.userData.dynamic = true;
  batchActor(root, body);
  let lastNumber = [7,3,11][slot], lastColor = 0, lastRole = '';
  function customize(number, color, role) {
    if (number !== lastNumber) { numberMaterial.map.dispose(); numberMaterial.map = numberMap(number); numberMaterial.needsUpdate = true; lastNumber = number; }
    if (color !== lastColor) { const palette = team ? AWAY_COLORS : COLORS, c = palette[color] || palette[0]; cloth.color.setHex(c.main); piping.color.setHex(c.trim); lastColor = color; }
    if (role !== lastRole) { root.scale.y = roleFor(role).height; lastRole = role; }
  }
  return { root, body, head, arms, legs, ring, shadow, customize };
}
