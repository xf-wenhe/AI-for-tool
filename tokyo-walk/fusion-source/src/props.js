import * as THREE from 'three';

// Geometry is baked once per variant. Repeated props share both buffers and materials.
const prototypes = new Map(), materials = new Map(), primitives = new Map();
const up = new THREE.Vector3(0, 1, 0), tau = 2 * Math.PI;
const vector = p => new THREE.Vector3(...p);
function randomSource(seed) {
  let n = (seed + 7919) >>> 0;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function primitive(key, make) {
  if (!primitives.has(key)) primitives.set(key, make());
  return primitives.get(key);
}
function material(key, options = {}) {
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.78, ...options
  }));
  return materials.get(key);
}
const matte = material('matte');
const enamel = material('enamel', { roughness: 0.28, metalness: 0.23 });
const brass = material('light', { emissive: 0xffe8ba, emissiveIntensity: 1.5 });
function canvasMap(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function prop(name, build) {
  if (prototypes.has(name)) return prototypes.get(name).clone();
  const batches = new Map();
  function append(geometry, pos, scale, tint, mat, rotation) {
    if (!batches.has(mat)) batches.set(mat, { position: [], normal: [], color: [], uv: [], index: [] });
    const batch = batches.get(mat), start = batch.position.length / 3;
    const q = rotation?.isQuaternion ? rotation : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation || [])));
    const matrix = new THREE.Matrix4().compose(vector(pos), q, vector(scale));
    const normals = new THREE.Matrix3().getNormalMatrix(matrix);
    const c = new THREE.Color(), point = new THREE.Vector3();
    if (!Array.isArray(tint)) c.set(tint);
    const { position, normal, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      batch.position.push(point.x, point.y, point.z);
      point.fromBufferAttribute(normal, i).applyNormalMatrix(normals);
      batch.normal.push(point.x, point.y, point.z);
      if (Array.isArray(tint)) c.set(tint[i]);
      batch.color.push(c.r, c.g, c.b);
      batch.uv.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
    }
    if (geometry.index) for (const i of geometry.index.array) batch.index.push(start + i);
    else for (let i = 0; i < position.count; i++) batch.index.push(start + i);
  }
  const box = (p, size, color, m = matte, rot) => append(primitive('box', () => new THREE.BoxGeometry()), p, size, color, m, rot);
  const card = (p, w, h, color, m, rot) => append(primitive('card', () => new THREE.PlaneGeometry()), p, [w, h, 1], color, m, rot);
  function rod(a, b, r, tint, top = 1, sides = 8, m = matte) {
    const begin = vector(a), end = vector(b), axis = end.clone().sub(begin);
    const geometry = primitive('rod' + top + '/' + sides, () => new THREE.CylinderGeometry(top, 1, 1, sides));
    const rot = new THREE.Quaternion().setFromUnitVectors(up, axis.clone().normalize());
    append(geometry, begin.lerp(end, 0.5).toArray(), [r, axis.length(), r], tint, m, rot);
  }
  function quad(a, b, c, d, color, m = enamel) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    append(g, [0, 0, 0], [1, 1, 1], color, m);
  }
  build({ append, box, card, rod, quad });
  const group = new THREE.Group();
  group.name = name;
  for (const [mat, batch] of batches) {
    const g = new THREE.BufferGeometry();
    g.setIndex(batch.index);
    for (const attr of ['position', 'normal', 'color', 'uv']) {
      g.setAttribute(attr, new THREE.Float32BufferAttribute(batch[attr], attr === 'uv' ? 2 : 3));
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = mat.emissive.getHex() === 0;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  prototypes.set(name, group);
  return group.clone();
}

function greenery() {
  if (materials.has('leaves')) return materials.get('leaves');
  const map=canvasMap(384,384,function leafCluster(ctx){
  // Single shared alpha-tested spray. A narrow twig tapers into each leaf,
  // with daylight on one half. Avoid opaque clusters with straight cut edges.
  const random=randomSource(242);
  ctx.scale(1.5,1.5);ctx.lineCap='round';
  for(let branch=0;branch<25;branch++){
    const angle=branch*2.39996+.22*random(),radius=24+67*Math.sqrt(random());
    const cx=128+radius*Math.sin(angle),cy=124+radius*Math.cos(angle);
    const group=10*random()-4;
    ctx.strokeStyle='rgba(75,65,45,.91)';ctx.lineWidth=.96;
    ctx.beginPath();ctx.moveTo(127,157);ctx.quadraticCurveTo(126+(cx-128)*.6,122+(cy-124)*.19,cx,cy);ctx.stroke();
    for(let j=0;j<32;j++){
      const a=random()*tau,spread=Math.sqrt(random())*29,len=3.9+5.6*random(),w=len*(.23+.22*random());
      const x=cx+Math.sin(a)*spread,y=cy+Math.cos(a)*spread;
      const lit=32+24*random()-y*.061+group,hue=78+25*random();
      ctx.save();ctx.translate(x,y);ctx.rotate(a+.48+random());
      ctx.fillStyle='hsl('+hue+' 32% '+(lit-5)+'%)';
      ctx.beginPath();ctx.moveTo(-len,0);ctx.quadraticCurveTo(-.7,-2.1*w,len,-.22);ctx.quadraticCurveTo(0,w*1.61,-len,0);ctx.fill();
      ctx.fillStyle='hsl('+(hue-6)+' 36% '+(lit+5)+'%)';
      ctx.beginPath();ctx.moveTo(-len,0);ctx.quadraticCurveTo(-.7,-2.1*w,len,-.22);ctx.lineTo(-len,0);ctx.fill();
      ctx.restore();
    }
  }
});
  const mat=material('leaves', { map, side: THREE.DoubleSide, alphaTest: 0.33, roughness: 1 });
  mat.onBeforeCompile=function leafLight(program){
  applyPigment(program);
  // Converge the crossed sprays toward a light-gathering canopy. Retain the
  // existing season pigment and opacity test; no extra passes or branch data.
  const anchor='#include <normal_fragment_begin>';
  program.fragmentShader=program.fragmentShader.replace(anchor,anchor+'\n normal=normalize(.34*normal+.66*mat3(viewMatrix)*vec3(0.,1.,0.));\n');
};
  return mat;
}
function tuft(card, p, size, tint, phase) {
  const m = greenery();
  for (let i = 0; i < 3; i++) {
    card(p, size, size * 0.91, tint, m, [i === 2 ? -1.09 : -0.18, phase + i * 1.65, i * 0.6, 'YXZ']);
  }
}
export function createTree(seed = 0) {
  const variant = Math.abs(seed | 0) % 7;
  return prop('tree-' + variant, ({ rod, card }) => {
    const rand = randomSource(variant * 211);
    const bark = [0x695949, 0x605448, 0x706456][variant % 3];
    function barkRelief(taper,sides,level){
  const g=primitive('rod'+taper+'/'+sides,()=>new THREE.CylinderGeometry(taper,1,1,sides));
  const p=g.attributes.position;
  return Array.from({length:p.count},(_,i)=>{
    const a=Math.atan2(p.getX(i),p.getZ(i));
    const flute=.96+.19*Math.cos(4*a+variant)+.11*Math.sin(3*a+variant*1.17);
    return new THREE.Color(bark).multiplyScalar(level*flute*(1+.09*p.getY(i)));
  });
}
    const middle = [rand() * 0.23 - 0.11, 2.15, rand() * 0.21 - 0.1];
    rod([0, 0, 0], [0, 0.28, 0], 0.225, barkRelief(.67,9,.71), 0.67, 9);
    rod([0, 0.26, 0], middle, 0.154, barkRelief(.74,9,.88), 0.74, 9);
    rod(middle, [0.04, 4.95, 0], 0.118, barkRelief(.21,7,.69), 0.21, 7);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + rand() * 0.6, t = i / 11;
      const start = vector(middle).lerp(new THREE.Vector3(0.04, 4.95, 0), t * 0.77);
      const bend = start.clone().add(new THREE.Vector3(Math.cos(a) * 0.63, 0.58 + rand() * 0.38, Math.sin(a) * 0.63));
      rod(start.toArray(), bend.toArray(), 0.079 - 0.035 * t, bark, 0.5, 6);
      for (const side of [-1, 1]) {
        const theta = a + side * 0.57;
        const span = (0.48 + rand() * 0.58) * (1 - 0.48 * t);
        const end = [bend.x + Math.cos(theta) * span, bend.y + 0.27 + rand() * 0.52, bend.z + Math.sin(theta) * span];
        rod(bend.toArray(), end, 0.034, bark, 0.24, 5);
        const tint = new THREE.Color(variant % 2 ? 0xabc399 : 0xc6c799).multiplyScalar(0.68 + t * 0.4 + rand() * 0.23);
        tuft(card, end, 1.46 + rand() * 0.67, tint, rand() * tau);
      }
    }
    tuft(card, [0, 5.13, 0], 2.21, variant%2?0xabc399:0xc6c799, 1.24);
  });
}

export function createPlanter() {
  return prop('planter', ({ append,card }) => {
    // Cast terrazzo: clipped plinth, gently splayed cheeks, bullnose rim and
    // inset soil. End caps and hidden base are absent; no new material batch.
    const outline=[[.46,.29],[.56,.248],[.60,.15],[.60,-.15],[.56,-.248],[.46,-.29],
                   [-.46,-.29],[-.56,-.248],[-.60,-.15],[-.60,.15],[-.56,.248],[-.46,.29]];
    const rows=[[0,.765,.719,0x5d574d],[.068,.838,.788,0x867864],
      [.377,.946,.923,0x978268],[.402,1,1,0xc0a98a],
      [.447,.992,.989,0xcdb598],[.462,.915,.803,0xaa9477],[.416,.897,.782,0x484033]];
    const p=[],c=[],tri=[],n=outline.length;
    for(let i=0;i<rows.length;i++){
      const [y,sx,sz,shade]=rows[i];
      for(let j=0;j<n;j++){
        const [x,z]=outline[j];
        p.push(sx*x,y,sz*z);c.push(new THREE.Color(shade).multiplyScalar(1+.046*Math.sin(6.41*j)));
        if(i){
          const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;
          tri.push(a,b,a+n,b,b+n,a+n);
        }
      }
    }
    const soil=n*(rows.length-1);
    for(let j=1;j<n-1;j++)tri.push(soil,soil+j,soil+j+1);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(tri);
    g.computeVertexNormals();
    // Set side normals from the neighbouring tangent directions (the long side
    // would otherwise flatten and darken the short quarter-round corners).
    const normals=g.attributes.normal;
    for(let i=0;i<rows.length;i++)for(let j=0;j<n;j++){
      const [x,z]=outline[j],dx=Math.sign(x)*Math.max(0,Math.abs(x)-.46);
      const dz=Math.sign(z)*Math.max(0,Math.abs(z)-.15),up=[-.02,-.018,-.026,-.043,.065,.24,.04][i];
      const v=new THREE.Vector3(i<5?dx:-dx,up,i<5?dz:-dz).normalize();
      normals.setXYZ(i*n+j,v.x,v.y,v.z);
    }
    append(g,[0,0,0],[1,1,1],c,matte);
    const leaves=[0xc0d3a8,0xccae85,0x96b59e,0xcdb790,0x93b68b,0xe1d2ab,0x9cbca3];
    for(let i=0;i<7;i++){
      const p=[(i-3)*.148,.59+.084*Math.cos(i*2.68+.6),Math.sin(i*3.77)*.104];
      tuft(card,p,.54+.061*Math.sin(i*1.87+.9),leaves[i],i*1.18);
    }
  });
}

export function createBench(detail=true) {
  return prop(detail?'bench':'bench-mid', ({ box, rod, quad }) => {
    const iron = 0x323c3b;
    const wood = [0x96633b, 0x966844, 0x865733, 0x9a6845, 0x8b573c];
    for (let i = 0; i < 5; i++) {
      const z=.22-i*.11;
      box([0,.451,z],[1.79,.033,detail?.087:.098],wood[i]);
      if(detail){
        box([0,.471,z],[1.777,.012,.098],wood[i]);
        box([0,.461,z+.045],[1.761,.009,.008],0x74563d,matte,[-.38,0,0]);
        for(const x of [-.69,.69])rod([x,.473,z],[x,.478,z],.008,0x6d7069,1,5);
      }
      if(detail&&i<3)(function timberFinish(){
  const y=.595+i*.119,z=-.239-i*.022;
  // A chamfer catches the sky, a few darker grain paths cross its front,
  // and recessed fasteners land on the supporting rails.
  const strip=(yy,h,offset,length,tint)=>{
    const edge=(xx,t)=>[xx,y+t,z+.0205-t*.182];
    quad(edge(offset,yy),edge(offset+length,yy),edge(offset+length,yy+h),edge(offset,yy+h),tint,matte);
  };
  strip(.046,.004,-.893,1.786,0xad805b);
  strip(-.049,.003,-.893,1.786,0x67442e);
  for(let k=0;k<4;k++){
    const x=-.85+.31*k+.081*Math.sin(i*7+k);
    strip(-.034+k*.019+.005*Math.sin(i+k),.0018,x,.42+.18*Math.sin(i*7+k*3),k%2?0x845735:0xa5724a);
  }
  for(const x of [-.69,.69])rod([x,y,z+.01],[x,y+.003,z+.025],.009,0x979383,.8,6);
})();
      if (i < 3) box([0, 0.595 + i * 0.119, -0.239 - i * 0.022], [1.79, 0.107, 0.036], wood[4 - i], matte, [-0.18, 0, 0]);
    }
    for (const x of [-0.69, 0.69]) {
      box([x, 0.399, 0], [0.065, 0.071, 0.527], iron);
      box([x, 0.208, 0], [0.101, 0.398, 0.1], iron);
      box([x, 0.025, 0], [0.146, 0.05, 0.47], iron);
      rod([x, 0.4, -0.238], [x, 0.88, -0.321], 0.03, iron);
      if(detail){(function bentRail(){
  const a=[[.46,.17],[.58,.17],[.608,.163],[.629,.145],[.639,.12],[.64,.09],[.64,-.27]];
  for(let i=1;i<a.length;i++){
    const [y,z]=a[i-1],[ny,nz]=a[i],dy=ny-y,dz=nz-z;
    rod([x,y-dy*.045,z-dz*.045],[x,ny+dy*.045,nz+dz*.045],.0205,iron,1,7);
  }
  rod([x,.47,.17],[x,.493,.17],.029,0x414d4b,.83,8);
  box([x,.353,.056],[.1,.038,.197],0x2e3532,matte,[.31,0,0]);
  for(const z of [-.176,.176])rod([x,.049,z],[x,.058,z],.015,0x6b6e65,1,6);
})();}else{
rod([x, 0.46, 0.17], [x, 0.64, 0.17], 0.021, iron);
      rod([x, 0.64, 0.17], [x, 0.64, -0.265], 0.021, iron);
      }
    }
  });
}

export function createStreetLamp() {
  return prop('streetlamp', ({ append,rod }) => {
    // Continuous spun metal sections. No stack of overlapping capped tubes.
    function spun(rings,n,at,scale,finish){
      const points=[],colors=[],tri=[];
      for(let i=0;i<rings.length;i++){
        const [r,y,color]=rings[i];
        for(let j=0;j<n;j++){
          const a=j*tau/n;
          points.push(r*Math.sin(a),y,r*Math.cos(a));
          colors.push(new THREE.Color(color).multiplyScalar(.91+.15*Math.sin(a-.8)));
          if(i){
            const u=(i-1)*n+j,v=(i-1)*n+(j+1)%n;
            tri.push(u,v,u+n,v,v+n,u+n);
          }
        }
      }
      const top=(rings.length-1)*n;
      for(let j=1;j<n-1;j++)tri.push(0,j+1,j,top,top+j,top+j+1);
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(tri);
      g.computeVertexNormals();append(g,at,scale,colors,finish);
    }
    const pole=0x64706f,trim=0x465150,edge=0x9a9b8e;
    spun([[.176,0,trim],[.161,.093,edge],[.127,.144,pole],
      [.106,.756,pole],[.095,.802,trim],[.086,.828,pole],
      [.054,6.984,pole]],8,[0,0,0],[1,1,1],matte);
    rod([0,6.906,0],[0,7.051,.38],.052,pole,.88,6);
    rod([0,7.048,.359],[0,7.106,1.207],.045,pole,.79,6);
    rod([0,6.592,0],[0,7.084,.912],.021,trim,.97,5);
    // Ovoid suspended head: peened metal lip and warm opal reflector.
    spun([[.934,-.053,trim],[1,-.018,edge],[.838,.039,pole],[.47,.068,pole]],
      12,[0,7.11,1.39],[.19,1,.37],matte);
    spun([[.594,-.104,0xffedd5],[.87,-.05,0xfff5e2]],
      12,[0,7.11,1.39],[.19,1,.37],brass);
  });
}

export function createUtilityPole() {
  return prop('pole', ({ rod, box }) => {
    const steel = 0x676966;
    rod([0, 0, 0], [0, 9, 0], 0.197, 0x9d998e, 0.63, 11);
    for (const y of [0.5, 0.7, 0.9]) rod([0, y, 0], [0, y + 0.2, 0], 0.2, y === 0.7 ? 0x393939 : 0xdbac46, 0.99, 11);
    for (const y of [3.49, 5.85, 7.4, 8.58]) {
      rod([0, y, 0], [0, y + 0.084, 0], 0.215 - y * 0.008, 0x464642, 1, 10);
    }
    for (const y of [7.45, 8.6]) {
      box([0, y, 0.18], [2.18, 0.105, 0.11], steel);
      for (const x of [-0.92, -0.32, 0.32, 0.92]) {
        rod([x, y, 0.18], [x, y + 0.256, 0.18], 0.038, 0x64635b, 1, 6);
        rod([x, y + 0.09, 0.18], [x, y + 0.237, 0.18], 0.083, 0xdfdcd0, 0.66, 7);
      }
    }
    box([0.33, 5.89, 0], [0.93, 0.094, 0.35], steel);
    rod([0.48, 5.91, 0], [0.48, 6.89, 0], 0.281, 0x788080, 1, 10);
    rod([0.48, 6.87, 0], [0.48, 6.96, 0], 0.31, 0x555d5e, 1, 10);
    box([-0.24, 2.29, 0], [0.22, 0.55, 0.32], 0x71706b);
  });
}

function vendingFace(variant) {
  const key = 'vending-face-' + variant;
  if (materials.has(key)) return materials.get(key);
  const map = canvasMap(640, 1152, c => {
    const rect = (x, y, w, h, color) => {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    };
    function text(str, x, y, px, color) {
      c.fillStyle = color;
      c.font = 'bold ' + px + 'px "Yu Gothic", "Microsoft Yahei", sans-serif';
      c.fillText(str, x, y);
    }
    const [paint, ink] = [['#ba2725','#fff5e4'], ['#ebebe4','#2e6087'], ['#265984','#fffef7']][variant];
    rect(0, 0, 640, 1152, paint);
    rect(19, 25, 602, 619, '#464e53');
    function drinkFinish(x,y,k,can,top,v){
  // Draw each label at native atlas scale. All ellipses, caps, condensate
  // and shelf occlusion are merged with the previous 640×1152 face map.
  const width=can?42:k===5?36:38,left=x+(42-width)*.5,cx=x+21,bottom=y+137;
  const rng=randomSource(x+101*y+7*v);
  const ellipse=(x,y,rx,ry,tone)=>{
    c.fillStyle=tone;c.beginPath();c.ellipse(x,y,rx,ry,0,0,tau);c.fill();
  };
  const line=(yy,height,tone)=>rect(left,yy,width,height,tone);
  ellipse(cx+1,bottom+1,28,4,'#0d1a245f');
  c.save();c.textAlign='center';
  const neck=can?top:top+3;
  c.beginPath();c.moveTo(left+4,bottom);
  c.quadraticCurveTo(left,bottom,left,bottom-7);c.lineTo(left,neck+9);
  if(can){
    c.lineTo(left+3,neck+2);c.lineTo(left+width-3,neck+2);c.lineTo(left+width,neck+9);
  }else{
    c.quadraticCurveTo(left,neck-1,cx-9,neck-6);c.lineTo(cx-9,neck-12);c.lineTo(cx+9,neck-12);
    c.lineTo(cx+9,neck-6);c.quadraticCurveTo(left+width,neck,left+width,neck+9);
  }
  c.lineTo(left+width,bottom-7);c.quadraticCurveTo(left+width,bottom,left+width-4,bottom);c.closePath();c.clip();
  line(top-16,bottom-top+18,can?'#b1b4af':k===1?'#9a9f4d':k===4?'#e5b55d':'#b5d1d7');
  const l=can?top+6:top+18,h=bottom-l-(can?5:16);
  line(l,h,palette[k]);
  if([0,4,5,7].includes(k)){
    ellipse(cx,l+h*.31,27,13,'#ffffff45');ellipse(cx+10,l+h*.25,21,7,'#ffffff4f');
  }
  line(l+2,1.3,'#fff2cba6');line(l+h-3,1.3,'#ffeaceb3');
  if(k===1||k===6){
    rect(cx-9,l+8,18,h-14,k===1?'#f3e7b8':'#332a22');
    for(let i=0;i<2;i++)text(drinks[k][i],cx,l+26+i*19,15,k===1?'#3b522e':'#e4c38c');
  }else {
    text(drinks[k],cx,l+h*.57,k===3?10:k===0?23:k===2?13:12,'#fffef4');
    text(['MINERAL','','CLASSIC','COFFEE','CITRUS','SODA','','PURE'][k],cx,l+h*.76,5.5,'#fffadc');
  }
  for(let i=0;i<3;i++)line(bottom-4-4*i,1.6,can?'#0000001c':'#ffffff63');
  const shine=c.createLinearGradient(left,0,left+width,0);
  for(const [p,col] of [[0,'#0810148f'],[.085,'#1630354e'],[.19,'#fff6'],[.29,'#fff2'],[.48,'#fff0'],[.83,'#08131b4e'],[.93,'#08131b83'],[1,'#fff3']])shine.addColorStop(p,col);
  line(top-16,bottom-top+17,shine);
  for(let i=0;i<9;i++)ellipse(left+3+rng()*(width-6),neck+9+rng()*(bottom-neck-16),.55,.91,'#f2ffff96');
  c.restore();
  if(can){
    ellipse(cx,top+2,width*.45,2,'#e5e5e1');
    rect(left+2,top+1,width-4,1.5,'#6f777c');rect(left+2,top+3,width-4,1,'#f8fffe');
  }else{
    rect(cx-10.5,top-16,21,10,k===0?'#edf4f5':palette[k]);
    rect(cx-10.5,top-8,21,1.7,'#1225317f');rect(cx-10.5,top-16,21,1.4,'#ffffff90');
    for(let j=0;j<6;j++)rect(cx-9+j*3,top-15,1,6,'#ffffff5c');
  }
}
    const palette = ['#2768a7','#5d8439','#b53524','#35373b','#ef9e27','#139394','#68432a','#a4bdd9'];
    const drinks = ['水','緑茶','COLA','BLACK','柚子','ソーダ','珈琲','清涼'];
    for (let row = 0; row < 3; row++) {
      const y = 35 + row * 199;
      const bg = c.createLinearGradient(0, y, 0, y + 140);
      bg.addColorStop(0, '#f8ffff');
      bg.addColorStop(1, '#9ba8ad');
      rect(29, y, 582, 141, bg);
      rect(29, y + 141, 582, 23, row < 2 ? '#397fc0' : '#bc3e25');
      rect(29, y + 164, 582, 34, '#d0d2cf');
      for (let i = 0; i < 9; i++) {
        const x = 41 + 64 * i, index = (variant + row * 5 + i) % 8;
        const can = [2,3,6].includes(index);
        const top = y + (can ? 48 : 23);
        drinkFinish(x,y,index,can,top,variant);c.textAlign='center';
        text('¥' + (110 + index * 10), x + 21, y + 158, 14, '#fff');
        rect(x, y + 172, 43, 18, '#526070');
        rect(x + 3, y + 175, 37, 9, row === 2 ? '#ffa78c' : '#8cdafa');
        function pushButton(x,y,row){
  c.beginPath();c.ellipse(x+21,y+181,19,7,0,0,tau);c.fillStyle='#1c2931';c.fill();
  c.beginPath();c.ellipse(x+21,y+180,16,5,0,0,tau);c.fillStyle=row===2?'#df603e':'#2089ca';c.fill();
  rect(x+11,y+177,21,1.5,'#ffffffc2');rect(x+18,y+180,6,3,'#eafff3');
}
        pushButton(x,y,row);
      }
    }
    (function machineFinish(){
  for(let i=0;i<3;i++){
    const y=35+i*199;
    const rim=c.createLinearGradient(0,y,0,y+36);
    rim.addColorStop(0,'#5b7d895f');rim.addColorStop(.23,'#e3ffffcc');rim.addColorStop(.34,'#ffffff21');rim.addColorStop(1,'#ffffff00');
    rect(29,y,582,36,rim);
    rect(29,y+164,582,2,'#29333d');rect(29,y+166,582,2,'#fff9');
    rect(29,y+194,582,4,'#1a263684');
    c.textAlign='right';
    text(i===2?'あったかい':'つめたい',598,y+21,11,i===2?'#a64226':'#234e78');
  }
  const panel=c.createLinearGradient(0,640,0,1030);
  for(const [v,t] of [[0,'#160e0d8a'],[.078,'#0000'],[.6,'#fff1'],[1,'#19171d33']])panel.addColorStop(v,t);
  rect(0,644,640,386,panel);
  rect(58,692,258,2,ink);rect(58,804,258,2,ink);
  c.textAlign='center';text('季節のおすすめ',186,832,17,ink);
  rect(363,671,248,180,'#14191a');rect(366,674,242,174,'#b8c1c0');
})();
    text('街角の一杯', 187, 741, 47, ink);
    text('TOKYO  •  REFRESH', 185, 780, 21, ink);
    rect(369, 675, 236, 169, '#42494a');
    rect(384, 689, 101, 37, '#1c2428');
    text('¥  000', 435, 715, 21, '#ff863a');
    text('おつり', 553, 706, 14, '#e6e9e5');
    rect(385, 755, 108, 61, '#959b9a');
    rect(391, 779, 96, 17, '#21261f');
    rect(508, 772, 75, 28, '#f0bf32');
    text('返 却', 545, 793, 17, '#252b23');
    text('取出口   ▼', 320, 916, 18, ink);
    rect(58, 938, 524, 118, '#b7bebe');
    rect(69, 949, 502, 96, '#20282c');
    rect(69, 949, 502, 23, '#596368');
    (function trayFinish(){
  const lip=c.createLinearGradient(0,949,0,1045);
  lip.addColorStop(0,'#04080baa');lip.addColorStop(.4,'#27323740');lip.addColorStop(1,'#69797f44');
  rect(69,949,502,96,lip);rect(69,1031,502,4,'#788282');
  for(let x=83;x<565;x+=19)rect(x,1038,11,4,'#07090a');
  rect(71,973,497,2,'#aeb7b766');
})();
    text('空き缶・ペットボトルはリサイクル', 320, 1110, 16, ink);
  });
  const face = material(key, { map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.31 });
  // Dim unlit enamel with the sky; keep the stock diffuse and daytime finish.
  // Use the original face UVs (640x1152, origin top left), no extra masks.
  face.onBeforeCompile = function shelfLights(shader) {
    const slot = '#include <emissivemap_fragment>';
    shader.fragmentShader = shader.fragmentShader.replace(slot, slot + `
    #if defined(USE_EMISSIVEMAP) && NUM_HEMI_LIGHTS > 0
      float dusk = 1.0 - smoothstep(.24, .80, hemisphereLights[0].skyColor.g);
      vec2 p = vec2(vEmissiveMapUv.x, 1.0-vEmissiveMapUv.y) * vec2(640.,1152.);
      float feather = clamp(max(fwidth(p.x), fwidth(p.y))*.55, 2., 18.);
      vec2 glass = abs(p-vec2(320.,333.)) - vec2(291.,298.);
      vec2 lcd = abs(p-vec2(434.5,707.5)) - vec2(50.5,18.5);
      vec2 coverage = 1.0 - smoothstep(vec2(-feather),vec2(feather),
          vec2(max(glass.x,glass.y), max(lcd.x,lcd.y)));
      // Three lamp rails. Cool top rows and warm bottom row, as marked on the cabinet.
      float row = mod(p.y-35.,199.);
      float rail = 1.0-smoothstep(18.,154.,row);
      float warm = smoothstep(419.,435.,p.y);
      vec3 tube = mix(vec3(.90,1.,1.10),vec3(1.11,.96,.80),warm);
      vec3 light = .08 + coverage.x * (1.65+1.25*rail) * tube + coverage.y * 2.95;
      totalEmissiveRadiance *= mix(vec3(1.),light,dusk);
    #endif
    `);
  };
  return face;
}
export function createVendingMachine(seed = 0, detail=true) {
  const variant = Math.abs(seed | 0) % 3;
  const paint = [0xb42621, 0xecece4, 0x225782][variant];
  return prop('vending-' + variant + (detail?'':'-mid'), ({ box, card, rod }) => {
    box([0, 0.062, 0], [0.89, 0.122, 0.7], 0x383d3f);
    box([0, 0.996, -0.022], [1, 1.782, 0.740], paint);
    card([0, 0.996, 0.357], 0.993, 1.778, 0xffffff, vendingFace(variant));
    box([0, 1.863, 0.367], [0.97, 0.029, 0.076], 0xe4e6df);
    box([0, 0.436, 0.38], [0.837, 0.022, 0.063], 0x5f6263);
    rod([0.357, 0.761, 0.357], [0.357, 0.761, 0.383], 0.044, 0xa2a59d, 1, 12);
    box([0.357, 0.761, 0.385], [0.008, 0.05, 0.005], 0x292825);
    for(let i=0;i<(detail?8:4);i++)box([.501,.264+(detail?.022:.044)*i,-.057],[.006,.009,.348],0x535755);
    if(detail){
      // Folded enamel, isolation gasket and recessed pickup lintel.
      (function enclosure(){
  // Louver return, folded-metal tray, door gasket and hinge knuckles.
  for(const sign of [-1,1]){
    box([sign*.446,1.362,.371],[.013,.929,.027],0xb6bbb6);
    box([sign*.457,1.353,.371],[.008,.94,.024],0x303c41);
    box([sign*.408,.349,.377],[.014,.181,.041],0x979f9d);
  }
  for(const y of [.63,1.69])box([-.495,y,.367],[.026,.094,.034],0x737a7a);
  box([0,.261,.381],[.819,.017,.051],0x6d7474);
  box([0,.417,.377],[.8,.011,.041],0x21282b);
  box([0,.891,.375],[.884,.012,.037],0x43494a);
  for(let i=0;i<3;i++){
    box([0,1.828-.307*i,.369],[.886,.012,.023],0xbcc3c1);
    box([0,1.821-.307*i,.369],[.887,.004,.018],0x636f71);
  }
})();
      box([-.494,1.007,.358],[.012,1.737,.019],0x353938);
      box([ .494,1.007,.358],[.012,1.737,.019],0x5c615e);
      box([-.463,.996,.372],[.011,1.713,.012],paint);
      box([ .464,.996,.372],[.011,1.713,.012],paint);
      box([-.172,.455,.379],[.476,.015,.039],0x303637);
      box([ .358,.949,.373],[.099,.062,.026],0x494d4a);
      box([ .358,.952,.387],[.071,.035,.005],0x778887);
      box([ .340,.949,.392],[.015,.007,.003],0xafd6b6);
    }
  });
}

function licensePlate() {
  if (materials.has('plate')) return materials.get('plate');
  const map = canvasMap(256, 128, c => {
    c.fillStyle = '#f3f3e9';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#20543e';
    c.font = 'bold 28px sans-serif';
    c.fillText('品川  530', 60, 36);
    c.fillText('わ', 13, 97);
    c.font = 'bold 68px monospace';
    c.fillText('46-20', 45, 108);
  });
  return material('plate', { map });
}
export function createCar(seed = 0,operable=false) {
  const variant = Math.abs(seed | 0) % 6;
  const car=prop((operable?'cab-':'car-') + variant, ({ append, box, rod, quad, card }) => {
    const paint = [0xe1ded6, 0x485969, 0xa7aeb0, 0x242c36, 0x833e3a, 0xe7e6e0][variant];
    const rubber = 0x202225, glass = [0x1f2e36,0x68818f,0x617484,0x18272d], chrome = 0xadb6bd;
    const tall = variant % 3 === 0, high = tall ? 1.57 : 1.455;
    const back = tall ? 1.41 : 0.985;
    // Successive perimeter sections form the bumpers, beltline, glass and roof.
    function ring(y, w, f, b, c) {
      return [[-w+c,y,f], [w-c,y,f], [w,y,f+c], [w,y,b-c], [w-c,y,b], [-w+c,y,b], [-w,y,b-c], [-w,y,f+c]];
    }
    function band(a, b, color) {
      for (let i = 0; i < 8; i++) {
        if(operable&&(i===2||i===6)&&a[0][1]<.945)continue;
        const next = (i + 1) % 8;
        if(i%2===1&&a[0][1]<.945)roundCorner(a[i],b[i],b[next],a[next],color);
        else quad(a[i], b[i], b[next], a[next], color);
      }
    }
    function pressedArch(sign,cz){
  const count=10,at=(i,r)=>{
    const a=-.238+(Math.PI+.476)*i/count;
    const y=.327+r*Math.sin(a),x=.797+.068*(Math.min(.66,y)-.2)/.46;
    return [sign*(x+.009),y,cz+r*Math.cos(a)];
  };
  const trim=new THREE.Color(paint).multiplyScalar(.82);
  for(let j=0;j<count;j++){
    const ring=[at(j,.328),at(j+1,.328),at(j+1,.363),at(j,.363)];
    if(sign<0)ring.reverse();
    const tint=[0x27282a,0x25272a,trim,trim];
    if(sign<0)tint.reverse();
    quad(...ring,tint,enamel);
  }
}
    function nose(){
  // Shallow central intake cut into the chamfer; no additional material.
  const f=(x0,x1,y0,y1,z,tone)=>{
    const p=(x,y)=>[x,y,-2.096+(y-.66)*.795-z];
    quad(p(x0,y0),p(x0,y1),p(x1,y1),p(x1,y0),tone,enamel);
  };
  f(-.355,.355,.659,.767,0,0x272b30);
  f(-.354,.354,.762,.778,.006,0x989e9f);
  f(-.35,.35,.68,.689,.006,0x66767a);
  f(-.35,.35,.712,.721,.006,0x66767a);
  f(-.036,.036,.689,.75,.011,0xb9bec0);
  for(const k of [-1,1]){
    const x0=k<0?-.716:.535,x1=k<0?-.535:.716;
    const p=(x,y)=>[x,y,-2.021-.161*(y-.2)];
    quad(p(x0,.351),p(x0,.474),p(x1,.474),p(x1,.351),0x26292a,enamel);
  }
}
    function roundCorner(a,b,c,d,tone){
  // Quadratic bumper radii terminate at the original belt line and hood.
  function corner(p,q,t){
    const u=1-t,scale=p[1]>.94?0:4*u*t*.029;
    return [u*p[0]+t*q[0]+Math.sign(p[0])*scale,p[1],u*p[2]+t*q[2]+Math.sign(p[2])*scale];
  }
  for(let j=0;j<3;j++){
    const u=j/3,v=(j+1)/3;
    quad(corner(a,d,u),corner(b,c,u),corner(b,c,v),corner(a,d,v),tone);
  }
}
    function wheelCasting(sign,z){
  // A rounded sidewall, annular bead and swept spokes. Existing wheels
  // were stacks of capped cylinders and many overlapping rectangular bars.
  const cast=(key,rows,tint,mat)=>{
    const geo=primitive(key,()=>new THREE.LatheGeometry(rows.map(([r,x])=>new THREE.Vector2(r,x)),18));
    append(geo,[sign*.786,.327,z],[1,1,1],tint,mat,[0,0,-sign*Math.PI/2]);
  };
  cast('w-sidewall',[[.288,-.116],[.326,-.086],[.326,.072],[.305,.095],[.217,.105]],rubber,matte);
  cast('w-ring',[[.224,.099],[.218,.112],[.181,.112]],chrome,enamel);
  const disc=primitive('w-back',()=>new THREE.CircleGeometry(.2,18));
  append(disc,[sign*.893,.327,z],[1,1,1],0x30383b,matte,[0,sign*Math.PI/2,0]);
  const spokes=variant%2?7:5;
  for(let i=0;i<spokes;i++){
    const a=tau*i/spokes;
    const point=(r,o,x)=>[sign*x,.327+r*Math.cos(a+o*sign),z+r*Math.sin(a+o*sign)];
    quad(point(.045,-.25,.905),point(.19,.034,.901),point(.19,.174,.901),point(.045,.29,.905),0xb8bdbb,enamel);
    quad(point(.045,-.25,.905),point(.045,-.28,.898),point(.19,-.034,.897),point(.19,.034,.901),0x737a80,enamel);
  }
}
    function lightCluster(sign){
  // Flush projector lenses sweep back into the shoulder line. Paired marker
  // and washer are within the original bumper envelope, not a new light pass.
  const point=(x,y,depth=0)=>[sign*x,y,-2.097+(y-.66)*.796+Math.max(0,x-.694)*.67-depth];
  const face=(x0,x1,y0,y1,tone,z=0)=>{
    const p=[point(x0,y0,z),point(x0,y1,z),point(x1,y1,z),point(x1,y0,z)];
    if(sign<0)p.reverse();quad(...p,tone,enamel);
  };
  face(.354,.699,.655,.779,0x253038);
  face(.699,.798,.655,.779,0x263138);
  face(.376,.696,.674,.757,[0x8a9ca3,0xb3c7cf,0xc2d3db,0x7b8b90],.009);
  face(.696,.778,.675,.751,0xbf8646,.01);
  face(.376,.692,.667,.677,0xdff4f4,.015);
  face(.368,.701,.758,.769,0xced6d6,.013);
  for(const x of [.457,.597]){
    const lens=primitive('lamp-lens',()=>new THREE.CircleGeometry(.047,10));
    append(lens,point(x,.716,.015),[1,1,1],0xeff7f8,enamel,[.672,Math.PI,0]);
  }
}
    const skirt = ring(0.2, 0.797, -2.01, 2.02, 0.16);
    const middle = ring(0.66, 0.865, -2.084, 2.082, 0.15);
    const shoulder = ring(0.825, 0.847, -1.953, 2.015, 0.17);
    const hood = ring(0.946, 0.81, -1.17, 1.79, 0.11);
    const top = ring(high - 0.061, 0.67, -0.542, back, 0.088);
    const roof = ring(high, 0.62, -0.49, back - 0.042, 0.071);
    const darkPaint = new THREE.Color(paint).multiplyScalar(0.52);
    band(skirt, middle, [darkPaint,paint,paint,darkPaint]);
    band(middle, shoulder, paint);
    band(shoulder, hood, paint);
    if(!operable)band(hood, top, glass);
    else {
    // The front doors are actual holes in the shell. Only the operated
    // panels rotate: the tyres, rear windows and front pillars remain still.
    const green=0x425458, carbon=0x22282b, seam=0x424848;
    const sill=.296, hinge=-.87, end=.191;
    function trim(q,r,shade) {
      const at=(p,z)=>[p[0],p[1],z];
      for(const i of [2,6]){
        const first=i===2?hinge:end,last=i===2?end:hinge;
        quad(q[i],r[i],at(r[i],first),at(q[i],first),shade);
        quad(at(q[i],last),at(r[i],last),r[i+1],q[i+1],shade);
      }
    }
    // One deep cabin and low-backed seats. A passenger sees through the
    // open window rather than clipping through an opaque glass box.
    trim(skirt,middle,darkPaint);
    trim(middle,shoulder,paint);
    trim(shoulder,hood,paint);
    for(const s of [-1,1]){
      const x=s*.8;
      box([x,sill-.069,-.33],[.052,.13,1.17],darkPaint,enamel);
      box([s*.727,.59,.92],[.108,.68,1.44],carbon,enamel);
      box([s*.385,.51,.078],[.493,.161,.498],0x333638,enamel);
      box([s*.385,.812,.304],[.492,.58,.112],carbon,enamel,[-.12,0,0]);
      box([s*.385,1.153,.34],[.283,.201,.098],0x303538,enamel);
      box([s*.393,.811,1.216],[.51,.591,.14],0x352f2e,enamel);
      box([s*.385,1.137,1.247],[.302,.201,.098],carbon,enamel);
      box([s*.577,.901,-.78],[.21,.067,.03],carbon,enamel);
      rod([s*.72,.944,.21],[s*.671,high-.071,.21],.042,green,1,7,enamel);
    }
    box([0,.793,-.868],[1.56,.291,.478],carbon,enamel,[-.068,0,0]);
    box([0,.83,-.633],[.32,.122,.028],0x546964,enamel,[-.14,0,0]);
    box([0,.964,-.968],[1.513,.039,.205],seam,enamel);
    box([0,1.363,-.659],[.229,.071,.042],carbon,enamel);
    box([0,1.365,-.635],[.217,.061,.009],0x91a5ac,enamel);
    rod([0,1.356,-.651],[0,1.437,-.585],.009,carbon,1,6,enamel);
    const wheel=primitive('carWheelRim',()=>new THREE.TorusGeometry(.162,.013,5,28));
    append(wheel,[.385,.835,-.462],[1,1,1],0x171b1e,enamel,[-.38,0,0]);
    box([.385,.83,-.461],[.142,.089,.056],0x292d2e,enamel,[-.38,0,0]);
    rod([.238,.824,-.456],[.538,.824,-.456],.014,0xa4a196,1,6,enamel);
    rod([.385,.828,-.462],[.385,.676,-.401],.013,0x98a5aa,1,6,enamel);
    const pane=material('carGlass',{transparent:true,opacity:.18,roughness:.17,metalness:.21,depthWrite:false,side:THREE.DoubleSide});
    for(let i=0;i<8;i++){
      const next=(i+1)%8;
      if(i===2||i===6){
        const a=hood[i],b=top[i],c=top[next],d=hood[next];
        const edge=a=>[a[0],a[1],.215];
        if(i===2)quad(edge(a),edge(b),c,d,glass,pane);
        else quad(a,b,edge(c),edge(d),glass,pane);
      }else quad(hood[i],top[i],top[next],hood[next],glass,pane);
    }

    }
    band(top, roof, paint);
    quad(roof[0], roof[5], roof[4], roof[1], paint);
    quad(roof[0], roof[7], roof[6], roof[5], paint);
    quad(roof[1], roof[4], roof[3], roof[2], paint);
    box([0, 0.21, 0], [1.55, 0.083, 3.92], rubber);
    for (const sign of [-1, 1]) {
      rod([0.8*sign,0.94,-1.06],[0.675*sign,high-0.06,-0.45],0.038,paint,1,6,enamel);
      rod([0.8*sign,0.94,1.68],[0.675*sign,high-0.06,back-0.09],0.062,paint,1,6,enamel);
      rod([0.8*sign,0.94,0.215],[0.664*sign,high-0.055,0.215],0.057,rubber,1,6);
      if(!operable){
      rod([0.811*sign,0.942,-1.064],[0.811*sign,0.942,1.686],0.015,chrome,1,5,enamel);
      box([sign*0.857,1.002,-0.822],[0.21,0.103,0.133],paint,enamel);
      box([sign*0.852,0.759,0.113],[0.018,0.033,0.165],chrome,enamel);
      }
      box([sign*0.852,0.759,1.107],[0.018,0.033,0.165],chrome,enamel);
      const seam = new THREE.Color(paint).multiplyScalar(0.21);
      for (const z of [-0.866,0.213,1.22]) {
        const foot = z > 1 ? 0.82 : z;
        const waist = z > 1 ? 1.046 : z;
        rod([sign*0.815,0.316,foot],[sign*0.865,0.66,waist],0.004,seam,1,4);
        rod([sign*0.865,0.66,waist],[sign*0.847,0.825,z],0.004,seam,1,4);
        rod([sign*0.847,0.825,z],[sign*0.811,0.946,z],0.004,seam,1,4);
      }
      rod([sign*0.815,0.316,-0.866],[sign*0.815,0.316,0.82],0.006,seam,1,5);
      for (const z of [-1.289, 1.295]) {
        pressedArch(sign,z);wheelCasting(sign,z);
        rod([sign*.893,.327,z],[sign*.917,.327,z],.052,0xaab0b1,.86,8,enamel);
      }
      lightCluster(sign);
      box([sign*0.576,0.711,2.056],[0.361,0.141,0.076],0x962320,enamel,[0,-sign*0.137,0]);
      box([sign*0.547,0.674,2.095],[0.184,0.024,0.025],0xe5c6b0,enamel);
    }
    box([0,0.485,-2.046],[0.96,0.245,0.079],rubber);
    nose();
    for (let i = 0; i < 3; i++) box([0,0.421 + i*0.064,-2.089],[0.908,0.012,0.013],0x666c70,enamel);
    card([0,0.481,-2.102],0.342,0.172,0xffffff,licensePlate(),[0,Math.PI,0]);
    card([0,0.556,2.099],0.342,0.172,0xffffff,licensePlate());
  });
  if(!operable)return car;
  const paint=[0xe1ded6,0x485969,0xa7aeb0,0x242c36,0x833e3a,0xe7e6e0][variant];
  for(const sign of [-1,1]){
    // Door coordinates are hinge-relative so there is no scale or position
    // swap when a pooled NPC's exact object is taken over.
    const door=prop('cab-door-'+variant+'-'+sign,({box,rod,quad})=>{
      const high=variant%3===0?1.57:1.455;
      const side=(h,w,z)=>[sign*(w-.815),h,z];
      const panel=(low,w1,high,w2,tone)=>{
        const v=[side(low,w1,.005),side(high,w2,.005),side(high,w2,1.055),side(low,w1,1.055)];
        if(sign<0)v.reverse();
        quad(...v,tone);
      };
      panel(.291,.818,.66,.865,paint);
      panel(.66,.865,.825,.847,paint);
      panel(.825,.847,.946,.81,paint);
      box([sign*-.027,.606,.535],[.064,.615,1.058],0x242c30,enamel);
      box([sign*-.067,.616,.523],[.063,.049,.63],0x444b50,enamel);
      box([sign*-.063,.793,.299],[.017,.033,.206],0x9ca8ac,enamel);
      box([sign*.041,.757,.915],[.028,.032,.157],0xb8c4c6,enamel);
      box([sign*.051,.998,.074],[.217,.104,.139],paint,enamel);
      box([sign*.051,.997,.149],[.176,.077,.014],0x9bafb8,enamel);
      const a=side(.946,.81,.01),b=side(high-.064,.67,.339),
        c=side(high-.064,.67,1.031),d=side(.946,.81,1.031);
      rod(a,b,.022,paint,1,6,enamel);rod(b,c,.019,paint,1,6,enamel);
      rod(c,d,.026,0x292e31,1,6,enamel);rod(d,a,.012,0xa9b3b6,1,6,enamel);
    });
    door.name=sign===1?'right-door':'left-door';
    door.position.set(.815*sign,0,-.87);car.add(door);
  }
  return car;

}

export function createBicycle(part='whole',detail=true) {
  if(typeof part==='boolean'){detail=part;part='whole';}
  const partKey=part==='whole'?'':'-'+part;
  return prop('bicycle'+partKey+(detail?'':'-mid'), ({ append, rod, box }) => {
    const black = 0x292828, steel = 0xa0a5a2, blue = 0x41596a;
    const tire=primitive('tyre-'+detail,()=>new THREE.TorusGeometry(.325,.023,detail?6:4,detail?26:16));
    const rim=primitive('rim-'+detail,()=>new THREE.TorusGeometry(.298,.011,4,detail?26:16));
    const fender=detail?primitive('fender',()=>{
      const geom=new THREE.TorusGeometry(.357,.006,4,18,2.68);
      geom.scale(1,1,3.2);geom.rotateZ(.237);return geom;
    }):null;
    for (const x of [-0.514,0.514]) {
      if(part!=='whole'&&part!==(x<0?'rear':'front'))continue;
      append(tire, [x,0.348,0], [1,1,1], black, matte);
      append(rim, [x,0.348,0], [1,1,1], steel, matte);
      rod([x,0.348,-0.059], [x,0.348,0.059], 0.027, steel);
      const spokes=detail?8:4;
      for (let i=0; i<spokes; i++) {
        const dx=Math.cos(i*Math.PI/spokes)*.298,dy=Math.sin(i*Math.PI/spokes)*.298;
        rod([x-dx,0.348-dy,0], [x+dx,0.348+dy,0], 0.003, steel, 1, 3);
      }
    }
    if(part==='rear'||part==='front')return;
    if(detail)for(const x of [-.514,.514])append(fender,[x,.348,0],[1,1,1],0x607681,matte);
    for (const z of [-0.046,0.046]) {
      rod([0.514,0.348,z],[0.408,0.769,0],0.012,blue);
      rod([-0.514,0.348,z],[-0.148,0.761,0],0.011,blue);
      rod([-0.514,0.348,z],[-0.053,0.293,0],0.011,blue);
    }
    rod([-0.053,0.293,0],[-0.188,0.912,0],0.021,blue);
    rod([-0.053,0.293,0],[0.41,0.75,0],0.023,blue);
    rod([-0.107,0.548,0],[0.384,0.81,0],0.014,blue);
    rod([0.417,0.73,0],[0.354,1.035,0],0.015,steel);
    rod([0.354,1.035,-0.278],[0.354,1.035,0.278],0.013,steel);
    rod([-0.053,0.293,-0.063],[-0.053,0.293,0.063],0.081,steel,1,12);
    for (const s of [-1,1]) {
      rod([0.354,1.035,s*0.275],[0.21,1.034,s*0.288],0.019,black);
      rod([-0.053,0.293,s*0.074],[-0.053+s*0.136,0.293,s*0.074],0.011,steel);
      box([-0.053+s*0.136,0.293,s*0.118],[0.07,0.018,0.094],black);
    }
    rod([-0.063,0.286,-0.029],[-0.225,0,-0.204],0.009,steel);
    box([-.181,.916,0],[.208,.052,.134],0x534131);
    if(detail){
      box([-.179,.942,0],[.196,.021,.129],0x806247);
      rod([-.537,.345,.044],[-.05,.313,.048],.026,0x526772,.71,6);
      rod([.391,.963,.034],[.425,.897,.09],.006,0x343f45,1,5);
      rod([.425,.897,.09],[.424,.778,.081],.005,0x343f45,1,5);
      box([-.744,.645,0],[.037,.052,.073],0x744340);
      box([-.757,.648,0],[.012,.032,.052],0xba5550);
    }
    box([0.6,0.767,0],[0.281,0.014,0.378],black);
    for (const sign of [-1,1]) {
      for (let i=0; i<5; i+=detail?1:2) {
        box([.6+sign*.14,.882,.093*(i-2)],[.008,.225,.008],black);
        box([.6+.066*(i-2),.882,sign*.188],[.008,.225,.008],black);
      }
      box([0.6 + sign*0.14,0.996,0],[0.011,0.014,0.38],black);
      box([0.6,0.996,sign*0.188],[0.284,0.014,0.011],black);
    }
  });
}

// Lighter tree variants for groups of trees. They use the exact same cached
// leaf cards and material as the street trees, but far fewer branch segments.
export function createGrove(seed,far=false) {
  const style=Math.abs(seed|0)%9;
  return prop('grove-'+style+'-'+far,({rod,card})=>{
    const r=randomSource(style*4873);
    const bark=[0x594636,0x726256,0x504339][style%3];
    const stem=2.1+r()*1.86,fan=style%3!==0;
    const trunk=[.32*r(),stem,0];
    rod([0,.002,0],trunk,.242+r()*.1,bark,.59,far?5:8);
    const leaves=[0xb6cfb4,0xcdcd93,0x91be92,0x9cb481,0xacc08e,0xcac58f,0x9fcb9b,0x85b88f,0xb4cfb7];
    for(let i=0;i<(far?6:11);i++){
      const q=i/(far?6:11),angle=i*2.4+r()*.65;
      const span=(fan?2.32:1.43)*(.55+r()*.62)*(1-q*.63);
      const p=[Math.cos(angle)*span+.14,stem+.89+q*(fan?2.95:5.41)+r()*.96,Math.sin(angle)*span];
      if(!far||i%2===0)rod(trunk,p,.107*(1-q*.4),bark,.15,far?4:6);
      const tint=new THREE.Color(leaves[style]).multiplyScalar(.64+q*.41+r()*.32);
      const w=(fan?3.04:2.37)*(far?1.41:1)+r()*.85;
      tuft(card,p,w,tint,r()*tau);
      if(!far){
        const u=[p[0]-.61,p[1]+.91,p[2]+.42];
        tuft(card,u,w*.76,tint,r()*tau);
      }
    }
  });
}
export function createBank(seed){
  const k=Math.abs(seed|0)%8;
  return prop('shore-'+k,({append,rod,card})=>{
    const r=randomSource(757*k+323);
    const rock=primitive('shore-rock',()=>new THREE.DodecahedronGeometry(.5,0));
    for(let j=0;j<3;j++){
      const tint=[0x706b5a,0x646057,0x777168,0x857e6b,0x656457][Math.floor(r()*5)];
      append(rock,[(r()-.5)*.41,.035,j*.5-.52],[.57+r()*.63,.37+r()*.61,.55+r()*.48],tint,matte,[r(),r()*4,r()]);
    }
    if(k%4===0){
      for(let j=0;j<9;j++){
        const x=r()*.32,z=r()-.5;
        rod([x,.17,z],[x+.045,.51+r()*.48,z+r()*.1],.014,0x899049,.42,3);
      }
    }else{
      tuft(card,[.12,.23,.02],.89,new THREE.Color(0xc4c994),r()*tau);
      tuft(card,[-.13,.17,.14],.77,new THREE.Color(0x9cca86),r()*tau);
    }
  });
}
export function createFootbridge(length){
  return prop('footbridge',({box})=>{
    const n=Math.ceil(length/.266),step=length/n;
    for(let i=0;i<n;i++){
      box([0,.065,step*(i+.5)],[2.96,.094,step-.017],[0x92795f,0x987c5c,0x8a765c,0xa38865][i%4]);
    }
    for(const side of [-1,1]){
      const x=side*1.377;
      box([x,.94,length/2],[.117,.137,length],0x563e31);
      box([x,.52,length/2],[.078,.086,length],0x977351);
      box([x,.27,length/2],[.083,.068,length],0x846046);
      for(let j=0;j<=12;j++){
        const z=length*j/12;
        box([x,.571,z],[.164,1.096,.164],0x6c4935);
        box([x,1.12,z],[.183,.124,.183],0x39534e);
        box([x,1.18,z],[.133,.041,.133],0x8b8967);
        if(j%6===0){
          box([x,1.31,z],[.231,.343,.231],0x374846);
          box([x,1.32,z],[.242,.204,.242],0xffd98b,brass);
          box([x,1.52,z],[.307,.065,.307],0x39534e);
          box([x,1.58,z],[.206,.071,.206],0x465a58);
        }
      }
    }
  });
}

export function waterbird(key){
 return prop('pond-bird-'+key,({append})=>{
   const geometry=primitive('duckform',()=>new THREE.SphereGeometry(1,14,9));
   const shape=(p,size,color,pitch=0)=>append(geometry,p,size,color,matte,[pitch,0,0]);
   const egg=key===0?0xe2e0d1:key===1?0x8d7559:0xecc46e;
   const crown=key===0?0x174944:key===1?0x705841:0x705037;
   const wing=key===0?0x85796c:key===1?0x715844:0x946336;
   shape([0,.092,-.027],[.145,.136,.328],egg,-.06);
   shape([0,.132,.129],[.135,.12,.13],key===0?0x8c513c:egg);
   shape([0,.127,-.288],[.078,.039,.151],wing,.42);
   shape([0,.229,.18],[.085,.105,.075],egg,-.28);
   shape([0,.315,.208],[.103,.11,.113],crown);
   shape([0,.294,.337],[.061,.024,.081],key===2?0xcd743f:0xd8ac53,.077);
   for(const side of [-1,1]){
     shape([side*.084,.343,.252],[.017,.017,.016],0x0c1013);
     shape([side*.092,.145,-.107],[.075,.086,.218],wing,.111);
     shape([side*.133,.185,-.116],[.024,.036,.13],key===0?0x38546c:0x654a35);
   }
 });
}
export function parkBrush(index){
 return prop('brush-'+index,({card})=>{
  const r=randomSource(index*59);
  for(let i=0;i<11;i++){
   const x=r()*2.8-1.4,z=r()*2-1,y=.21+r()*.4;
   const tint=new THREE.Color([0x84be7a,0xb6cb75,0xbfd48a,0x95b274][i%4]).multiplyScalar(.78+r()*.43);
   tuft(card,[x,y,z],1.13+r()*.97,tint,r()*tau);
  }
 });
}

// Pigment derives from each tree's existing vertex tint; trees of different
// species turn at different times, using the same alpha cards and draw call.
const seasonIndex={value:0};
function applyPigment(program){
  program.uniforms.seasonIndex=seasonIndex;
  program.fragmentShader='uniform float seasonIndex;\n'+program.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    #ifdef USE_COLOR
    if(seasonIndex>0.5){
      float species=vColor.r/max(0.0001,vColor.g);
      float lightness=clamp(diffuseColor.g*6.0,0.0,1.4);
      if(seasonIndex<1.5){
        // White and pale rose flowers alongside darker evergreen foliage.
        float petal=clamp(4.5*(species-.76),0.,1.);
        vec3 blossom=mix(vec3(.28,.11,.109),vec3(1.18,.79,.81),min(lightness,1.0));
        diffuseColor.rgb=mix(diffuseColor.rgb*(1.+lightness*.18),blossom*lightness,petal);
      }else{
        float deciduous=smoothstep(.59,.76,species);
        vec3 leaf=mix(vec3(.60,.062,.009),vec3(1.02,.47,.042),smoothstep(.76,1.,species));
        diffuseColor.rgb=mix(diffuseColor.rgb,leaf*lightness,deciduous);
      }
    }
    #endif`);
}

export class Foliage{
  constructor(scene){
    this.scene=scene;this.name='summer';this.mesh=null;
    this.items=[];this.t=0;this.acc=0;this.check=0;
    this.dummy=new THREE.Object3D();this.tone=new THREE.Color();
  }
  select(name){
    this.name=name;
    seasonIndex.value=name==='spring'?1:name==='fall'?2:0;
    if(this.mesh)this.mesh.visible=false;
    this.items.length=0;this.check=0;
  }
  init(){
    const g=new THREE.CircleGeometry(1,6);g.scale(1,.57,1);
    const m=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,toneMapped:false});
    const mesh=this.mesh=new THREE.InstancedMesh(g,m,152);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name='木漏れ日 · 花吹雪';mesh.frustumCulled=false;
    mesh.layers.set(1);mesh.count=0;this.scene.add(mesh);
  }
  nearby(city,x,z){
    const showing=[];
    for(const block of city.chunks.values()){
      for(const seed of block.trees){
        const d=(seed.x-x)**2+(seed.z-z)**2;
        if(d>27**2||this.name==='spring'&&!seed.flowers||this.name==='fall'&&!seed.deciduous)continue;
        showing.push({seed,d});
      }
    }
    showing.sort((a,b)=>a.d-b.d);
    this.items.length=0;
    for(const {seed} of showing.slice(0,10)){
      const random=randomSource(273*seed.x+107*seed.z);
      for(let i=0;i<15;i++){
        const phase=random(),a=random()*tau,r=random()*1.9;
        const color=this.name==='spring'?[0xffdecf,0xffebe5,0xf4cecb,0xe8b4ad]:
          seed.flowers?[0xffc044,0xe9a03b,0xf8cf73,0xd27b22]:[0xa83a26,0xb14e26,0xca7527,0xd8671d];
        this.items.push({phase,a,x:seed.x+r*Math.cos(a),z:seed.z+r*Math.sin(a),speed:.077+random()*.114,
          radius:(.019+random()*.017)*(this.name==='fall'?1.51:1),color:color[i%4]});
      }
    }
  }
  update(city,state,dt,prefs){
    const show=this.name!=='summer'&&!prefs.steady&&prefs.quality!=='low'&&!city.active&&!city.ride&&!city.deck;
    if(!show){if(this.mesh)this.mesh.visible=false;this.check=0;return;}
    if(!this.mesh)this.init();
    this.acc+=dt;this.check-=dt;
    if(this.acc<1/40&&this.check>0)return;
    this.t+=this.acc;this.acc=0;
    const mesh=this.mesh,dtree=this.check<=0;
    if(dtree){
      this.nearby(city,state.x,state.z);this.check=.67;
    }
    const d=this.dummy;let i=0;
    mesh.visible=this.items.length>0;mesh.count=this.items.length;
    const tint=prefs.time==='night'?.29:prefs.time==='rain'?.36:prefs.time==='blue'?.52:.97;
    for(const item of this.items){
      const {a,x,z,phase,speed,radius,color}=item;
      const u=(phase+this.t*speed)%1,k=1-Math.abs(u*2-1);
      const size=radius*Math.min(1,k*6);
      d.position.set(x+u*1.63+.6*Math.sin(a+this.t*1.15),.07+(1-u)*4.62,z+Math.cos(this.t+a)*.75);
      d.rotation.set(a+this.t*1.75,this.t*1.25+a,this.t*1.75);
      d.scale.setScalar(size);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
      if(dtree)mesh.setColorAt(i,this.tone.setHex(color).multiplyScalar(tint));
      i++;
    }
    mesh.instanceMatrix.needsUpdate=true;
    if(dtree&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
}

export {prop as ridePart,matte as rideFinish,primitive as rideShape};
