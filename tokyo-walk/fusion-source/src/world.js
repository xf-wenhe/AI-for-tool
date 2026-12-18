import * as THREE from 'three';
import { createInterior, addInteriorPrograms } from 'city/interiors';
import { addMovingDoorPrograms } from 'city/tokyo-doors';
import { addCompactRoomPrograms } from 'city/tokyo-door-rooms';
import { addWalkStairPrograms } from 'city/tokyo-stair-mesh';
import { createTree, createStreetLamp, createVendingMachine, createCar, createBicycle, createUtilityPole, createPlanter, createBench } from 'city/props';

export const BLOCK = 76;
export const TYPES = ['restaurant','office','residence','store','hotel','library','gallery'];
export const NAMES = {restaurant:'绿 · 咖啡与食堂',office:'青山设计事务所',residence:'清澄公寓',store:'街角便利店',hotel:'凪 · 城市旅店',library:'千代田书房',gallery:'余白美术馆'};
const JAPANESE = {restaurant:'喫茶 緑',office:'青山設計',residence:'清澄レジデンス',store:'街角商店',hotel:'ホテル 凪',library:'千代田書房',gallery:'余白美術'};
const ENGLISH = {restaurant:'MIDORI COFFEE',office:'AOYAMA ATELIER',residence:'KIYOSUMI RESIDENCE',store:'MACHIKADO MARKET',hotel:'HOTEL NAGI',library:'CHIYODA BOOKS',gallery:'YOHAKU GALLERY'};
const mats = {};
function material(key, color, roughness=.8, metalness=0, extra={}) { return mats[key] ||= new THREE.MeshStandardMaterial({color,roughness,metalness,...extra}); }
const M={asphalt:material('asphalt',0x535956,.98),sidewalk:material('sidewalk',0xc9c5b9,.9),curb:material('curb',0xb6b7af),roadline:material('line',0xe5dfcf),yellow:material('yellow',0xc8a76b),wall:[0xd3cdbf,0xbfc5c0,0xc4b5a4,0xb5bbb8,0xd6d0c3].map((c,i)=>material('wall'+i,c,.88)),trim:material('trim',0x65716b,.48,.45),glass:material('glass',0x405b63,.22,.48),glassBright:material('glassBright',0x819497,.24,.24),darkGlass:material('darkGlass',0x33484c,.2,.55),light:material('light',0xc2a879,.45,.1,{emissive:0x92774b,emissiveIntensity:.28}),roof:material('roof',0x767a73),white:material('white',0xe4dfd2),awning:material('awning',0x455c4d),soil:material('soil',0x47473c),grass:material('grass',0x626d54),water:material('water',0x547e7c,.15,.45)};
function rng(seed){let n=seed|0;return()=>{n=(n+0x6d2b79f5)|0;let t=Math.imul(n^n>>>15,1|n);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
function seed(cx,cz,i=0){return(Math.imul(cx+4107,73856093)^Math.imul(cz+2101,19349663)^Math.imul(i+13,83492791))|0;}
M.shop=material('shopGlass',0x91a7a0,.16,.18,{transparent:true,opacity:.19,depthWrite:false,side:THREE.DoubleSide});
M.door=material('doorGlass',0x91a7a0,.16,.2,{transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide});
const geos=new Map();
function boxGeo(w,h,d){let k=w+','+h+','+d;return geos.get(k)||geos.set(k,new THREE.BoxGeometry(w,h,d)).get(k);}
function box(g,w,h,d,x,y,z,mat,shadow=true){let m=new THREE.Mesh(boxGeo(w,h,d),mat);m.position.set(x,y,z);m.castShadow=shadow;m.receiveShadow=true;g.add(m);return m;}
function textured(color){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,256,256);let r=rng(39);for(let i=0;i<7000;i++){let v=r()>.5?255:0;x.fillStyle='rgba('+v+','+v+','+v+','+(r()*.075)+')';x.fillRect(r()*256,r()*256,1.5,1.5);}x.strokeStyle='rgba(35,40,35,.16)';for(let y=0;y<=256;y+=32){x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();}let t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(6,6);t.colorSpace=THREE.SRGBColorSpace;return t;}
function facadeMaterial(index,base,kind){
 const c=document.createElement('canvas');c.width=256;c.height=256;const x=c.getContext('2d'),r=rng(1301+index*77);
 x.fillStyle=base;x.fillRect(0,0,256,256);
 for(let i=0;i<2300;i++){let v=r()>.5?255:0;x.fillStyle='rgba('+v+','+v+','+v+','+(r()*.045)+')';x.fillRect(r()*256,r()*256,1,1);}
 if(kind==='brick'){
  for(let y=0;y<=256;y+=32){x.strokeStyle='rgba(69,52,43,.25)';x.lineWidth=2;x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();let offset=(y/32|0)%2?0:32;for(let xx=offset;xx<=256;xx+=64){x.beginPath();x.moveTo(xx,y);x.lineTo(xx,y+32);x.stroke();}}
  x.strokeStyle='rgba(246,229,205,.12)';for(let y=3;y<256;y+=32){x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();}
 }else if(kind==='clad'){
  for(let y=0;y<=256;y+=64){x.strokeStyle='rgba(50,58,56,.2)';x.lineWidth=2;x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();x.strokeStyle='rgba(255,255,255,.16)';x.beginPath();x.moveTo(0,y+3);x.lineTo(256,y+3);x.stroke();}
  for(let xx=32;xx<=256;xx+=64){x.strokeStyle='rgba(61,65,62,.12)';x.beginPath();x.moveTo(xx,0);x.lineTo(xx,256);x.stroke();}
 }else{
  for(let y=0;y<=256;y+=64){x.strokeStyle='rgba(53,58,54,.13)';x.lineWidth=2;x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();x.strokeStyle='rgba(255,255,255,.13)';x.beginPath();x.moveTo(0,y+3);x.lineTo(256,y+3);x.stroke();}
  for(let i=0;i<75;i++){x.fillStyle='rgba(69,68,61,'+(r()*.075)+')';x.fillRect(r()*256,r()*256,1+r()*3,1+r()*3);}
 }
 const map=new THREE.CanvasTexture(c);map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(5,5);map.colorSpace=THREE.SRGBColorSpace;
 return new THREE.MeshStandardMaterial({map,roughness:kind==='clad'?.77:.93});
}
M.wall=[facadeMaterial(0,'#d2ccbe','concrete'),facadeMaterial(1,'#c5c9c1','clad'),facadeMaterial(2,'#9b7a67','brick'),facadeMaterial(3,'#b5b9b5','concrete'),facadeMaterial(4,'#d6d0c2','clad')];
M.pavers=new THREE.MeshStandardMaterial({color:0xffffff,map:textured('#d5d2c8'),roughness:.96});
M.asphalt=new THREE.MeshStandardMaterial({color:0xffffff,map:textured('#5c625f'),roughness:.99});
const signMaterials = new Map();
function labelMap(jp,en,type){if(signMaterials.has(type))return signMaterials.get(type);const c=document.createElement('canvas');c.width=1024;c.height=256;const x=c.getContext('2d');x.fillStyle=type==='gallery'?'#ded8c8':'#2c4038';x.fillRect(0,0,1024,256);x.strokeStyle=type==='gallery'?'#968a76':'#a99c7b';x.lineWidth=2;x.strokeRect(14,14,996,228);x.textAlign='center';x.fillStyle=type==='gallery'?'#3e4943':'#f1ead9';x.font='500 92px "Yu Mincho",serif';x.fillText(jp,512,126,940);x.font='25px Georgia,serif';x.fillText(en.split('').join(' '),512,195,950);let t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const mat=new THREE.MeshStandardMaterial({map:t,roughness:.8,emissive:0xb8a77d,emissiveIntensity:.08});signMaterials.set(type,mat);return mat;}
const windowMaterials=new Map();
function windowMaterial(type,light){
 let key=type+':'+(light?'lit':'dark');if(windowMaterials.has(key))return windowMaterials.get(key);
 const c=document.createElement('canvas');c.width=256;c.height=320;const x=c.getContext('2d'),r=rng(type.length*317+(light?81:23));
 const sky=x.createLinearGradient(0,0,256,320);sky.addColorStop(0,light?'#c5a979':'#63737a');sky.addColorStop(.42,light?'#947f67':'#293c45');sky.addColorStop(1,light?'#504d43':'#18262d');x.fillStyle=sky;x.fillRect(0,0,256,320);
 x.fillStyle='rgba(218,230,225,.12)';x.beginPath();x.moveTo(0,18);x.lineTo(138,0);x.lineTo(78,320);x.lineTo(0,320);x.fill();
 x.fillStyle='rgba(43,49,48,.96)';x.fillRect(0,0,14,320);x.fillRect(242,0,14,320);x.fillRect(0,0,256,13);x.fillRect(0,306,256,14);x.fillRect(124,13,7,293);x.fillRect(14,210,228,6);
 const blinds=type==='residence'||type==='hotel'||type==='store';
 if(blinds){let start=type==='residence'?77:112;for(let y=start;y<204;y+=15){x.fillStyle='rgba(221,216,202,'+(0.39+r()*.2)+')';x.fillRect(17,y,222,5);x.fillStyle='rgba(25,32,34,.46)';x.fillRect(17,y+5,222,3);}}
 if(type==='office'){x.fillStyle='rgba(226,228,213,.24)';for(let i=0;i<4;i++)x.fillRect(22,258+i*8,212,3);}
 if(type==='library'){x.fillStyle='rgba(121,95,68,.5)';for(let y=96;y<188;y+=29){x.fillRect(25,y,207,4);for(let i=0;i<9;i++){x.fillStyle=['#766957','#a18a69','#42484a'][i%3];x.fillRect(30+i*22,y-14,12,14);}}}
 const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
 const mat=new THREE.MeshStandardMaterial({map,roughness:.27,metalness:.18,emissive:light?0x8e6740:0x101c22,emissiveIntensity:light ? .16 : .04});windowMaterials.set(key,mat);return mat;
}
const bladeMaterials=new Map();
function bladeLabel(type){
 if(bladeMaterials.has(type))return bladeMaterials.get(type);
 const c=document.createElement('canvas');c.width=256;c.height=512;const x=c.getContext('2d');
 x.fillStyle=type==='gallery'?'#ded8c8':'#2c4038';x.fillRect(0,0,256,512);x.strokeStyle=type==='gallery'?'#968a76':'#a99c7b';x.lineWidth=5;x.strokeRect(10,10,236,492);
 x.textAlign='center';x.fillStyle=type==='gallery'?'#3e4943':'#f1ead9';x.font='600 38px "Yu Mincho",serif';
 let chars=Array.from(JAPANESE[type]),step=Math.min(49,298/Math.max(1,chars.length));chars.slice(0,6).forEach((ch,i)=>x.fillText(ch,128,75+i*step));
 x.strokeStyle=type==='gallery'?'#968a76':'#a99c7b';x.beginPath();x.moveTo(39,388);x.lineTo(217,388);x.stroke();
 x.font='17px Georgia,serif';x.fillText(ENGLISH[type],128,421,202);x.font='14px Georgia,serif';x.fillText('TOKYO · EST. 2018',128,452,202);
 const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
 const mat=new THREE.MeshStandardMaterial({map,roughness:.76,side:THREE.DoubleSide,emissive:0xb8a77d,emissiveIntensity:.06});bladeMaterials.set(type,mat);return mat;
}
const planeGeometries=new Map();
function plane(g,w,h,x,y,z,mat,rotationY=0){let key=w+','+h,geo=planeGeometries.get(key);if(!geo){geo=new THREE.PlaneGeometry(w,h);planeGeometries.set(key,geo);}let m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.y=rotationY;m.castShadow=false;m.receiveShadow=true;g.add(m);return m;}
function transformBuilding(b,lx,lz){let c=Math.cos(b.rot),s=Math.sin(b.rot);return{x:b.x+c*lx+s*lz,z:b.z-s*lx+c*lz};}
function inverse(b,x,z){let dx=x-b.x,dz=z-b.z,c=Math.cos(b.rot),s=Math.sin(b.rot);return{x:c*dx-s*dz,z:s*dx+c*dz};}
function collider(b,x,z,w,d){let p=transformBuilding(b,x,z);return{minX:p.x-w/2,maxX:p.x+w/2,minZ:p.z-d/2,maxZ:p.z+d/2};}

// Merge static building and street meshes by material to keep streamed blocks light.

export function bake(root){for(const _ of bakeSteps(root)){} }
export function* bakeSteps(root) {
  // Keep the original index buffers. A single batch must not expand thousands
  // of quads into six transformed vertices each, or clone geometry per prop.
  root.updateMatrixWorld(true);
  const inv=root.matrixWorld.clone().invert(), groups=new Map();
  root.traverse(o=>{
    if(!o.isMesh||o.userData.dynamic||Array.isArray(o.material))return;
    for(let p=o.parent;p&&p!==root;p=p.parent)if(p.userData.dynamic)return;
    let bucket=groups.get(o.material);
    if(!bucket)groups.set(o.material,bucket={objects:[],vertices:0,indices:0,shadow:false});
    const size=o.geometry.attributes.position.count;
    bucket.objects.push(o);
    bucket.vertices+=size;
    bucket.indices+=o.geometry.index?.count??size;
    bucket.shadow ||= o.castShadow;
  });
  yield;
  const transform=new THREE.Matrix4(), nm=new THREE.Matrix3(), temp=new THREE.Vector3();
  for(const [mat,b] of groups) {
    const meshGeo=new THREE.BufferGeometry();
    const pos=new Float32Array(b.vertices*3),norm=new Float32Array(b.vertices*3),
      tex=new Float32Array(b.vertices*2),rgb=mat.vertexColors?new Float32Array(b.vertices*3):null;
    const idx=b.vertices<65535?new Uint16Array(b.indices):new Uint32Array(b.indices);
    let first=0,at=0;
    for(const m of b.objects){
      const {position,normal,uv,color}=m.geometry.attributes, count=position.count;
      transform.multiplyMatrices(inv,m.matrixWorld);
      const e=transform.elements;
      if(m.userData.streetShell&&rgb&&e[0]===1&&e[5]===1&&e[10]===1&&
         !e[1]&&!e[2]&&!e[4]&&!e[6]&&!e[8]&&!e[9]){
        // Pure translation: the atlas UVs, linear tints and unit normals
        // can be copied verbatim; keep the general path for rotated props.
        const a=position.array;
        for(let i=0,to=first*3;i<a.length;i+=3,to+=3){
          pos[to]=a[i]+e[12];pos[to+1]=a[i+1]+e[13];pos[to+2]=a[i+2]+e[14];
        }
        norm.set(normal.array,first*3);tex.set(uv.array,first*2);rgb.set(color.array,first*3);
      }else{
       nm.getNormalMatrix(transform);
       for(let i=0;i<count;i++){
        const n=3*(first+i);
        temp.fromBufferAttribute(position,i).applyMatrix4(transform).toArray(pos,n);
        if(normal)temp.fromBufferAttribute(normal,i).applyNormalMatrix(nm).toArray(norm,n);
        if(uv){tex[2*(first+i)]=uv.getX(i);tex[2*(first+i)+1]=uv.getY(i);}
        if(rgb){rgb[n]=color?color.getX(i):1;rgb[n+1]=color?color.getY(i):1;rgb[n+2]=color?color.getZ(i):1;}
       }
      }
      const source=m.geometry.index;
      if(source){for(let i=0;i<source.count;i++)idx[at++]=first+source.getX(i);}
      else for(let i=0;i<count;i++)idx[at++]=first+i;
      first+=count;
      m.removeFromParent();
      if(m.userData.baked||m.userData.ownedGeometry)m.geometry.dispose();
      yield;
    }
    meshGeo.setIndex(new THREE.BufferAttribute(idx,1));
    meshGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    meshGeo.setAttribute('normal',new THREE.BufferAttribute(norm,3));
    meshGeo.setAttribute('uv',new THREE.BufferAttribute(tex,2));
    if(rgb)meshGeo.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    meshGeo.computeBoundingSphere();
    const mesh=new THREE.Mesh(meshGeo,mat);
    mesh.castShadow=b.shadow;mesh.receiveShadow=true;mesh.userData.baked=true;
    root.add(mesh);
    yield;
  }
  // Discard now-empty descendants without touching animated subtrees.
  const trim=node=>{for(let i=node.children.length-1;i>=0;i--){
    const n=node.children[i];if(n.userData.dynamic||!n.isGroup)continue;
    trim(n);if(!n.children.length)n.removeFromParent();
  }};trim(root);
}

// Original primitives, prop models and materials are shared by nearby blocks.
export function release(root){
 root.removeFromParent();
 root.traverse(o=>{
  if(o.userData.baked||o.userData.ownedGeometry)o.geometry.dispose();
  if(o.userData.ownedSurface){o.material.map?.dispose();o.material.emissiveMap?.dispose();o.material.dispose();}
  if(o.isInstancedMesh)o.dispose();
 });
}
function secondFloorShell(b){
 const shell=new THREE.Group(), w=b.width, d=b.depth;
 shell.name='second-floor-shell';
 box(shell,w,.12,d,0,-.06,0,M.white);
 for(const side of [-1,1]){
  box(shell,.4,3.8,d,side*(w/2-.1),1.9,0,M.white);
  const z=side*(d/2-.1);
  box(shell,w,.7,.4,0,.35,z,M.white);
  box(shell,w,.5,.4,0,3.55,z,M.white);
  box(shell,w-.56,2.6,.04,0,2,z,M.shop,false);
  box(shell,w-.56,.055,.46,0,.71,z,M.trim,false);
  for(let i=0;i<=8;i++)box(shell,.074,2.6,.16,(i/8-.5)*(w-.59),2,z,M.trim,false);
 }
 box(shell,.07,.65,.3,-w/2+.36,1.35,d/2-2.25,M.trim,false);
 box(shell,.08,.12,.18,-w/2+.4,1.45,d/2-2.25,M.light,false);
 bake(shell);
 return shell;
}

export class City {
 constructor(scene){this.scene=scene;this.chunks=new Map();this.buildings=[];this.queue=[];this.lastKey='';this.radius=2;this.active=null;this.floor=0;this.room='';this.stats={chunks:0,interiors:0};let ground=new THREE.Mesh(new THREE.PlaneGeometry(12000,12000),M.asphalt);ground.rotation.x=-Math.PI/2;ground.position.y=-.09;ground.receiveShadow=true;scene.add(ground);this.ground=ground;}
 descriptor(cx,cz,i){let r=rng(seed(cx,cz,i)),type=cx===0&&cz===0?TYPES[i]:TYPES[Math.floor(r()*TYPES.length)],width=19+r()*3|0,depth=22,floors=type==='office'||type==='hotel'?6+r()*7|0:3+r()*4|0;return{id:cx+':'+cz+':'+i,cx,cz,i,seed:seed(cx,cz,i),type,name:NAMES[type],x:cx*BLOCK+(i%2?52:24),z:cz*BLOCK+(i<2?24:52),width,depth,height:4.4+floors*3.15,rot:i<2?Math.PI:0,colliders:[],doors:[],interior:null,upper:null};}
 async init(progress){let list=[];for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++)list.push([x,z]);list.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));for(let i=0;i<list.length;i++){this.buildChunk(...list[i]);progress?.((i+1)/list.length);if(i%2===0)await new Promise(r=>setTimeout(r,0));}}
 buildChunk(cx,cz){let key=cx+','+cz;if(this.chunks.has(key))return;let root=new THREE.Group();root.position.set(cx*BLOCK,0,cz*BLOCK);let buildings=[],extras=[];
 const obstruct=(x,z,w,d)=>{
  x+=root.position.x;z+=root.position.z;
  extras.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
 };
 box(root,58,.16,58,38,.04,38,M.pavers);for(let [w,d,x,z] of [[58,.22,38,9],[58,.22,38,67],[.22,58,9,38],[.22,58,67,38]])box(root,w,.2,d,x,.12,z,M.curb);
 // Junction paint and zebra crossings.
 for(let a=15;a<70;a+=12){box(root,4,.012,.1,a,.008,.3,M.roadline,false);box(root,.1,.012,4,.3,.008,a,M.roadline,false);}for(let a=-6;a<=6;a+=1.5){box(root,.68,.015,5,a,.011,11.5,M.roadline,false);box(root,5,.015,.68,11.5,.011,a,M.roadline,false);}box(root,9,.016,.3,0,.011,17,M.roadline,false);
 let park=(Math.abs((cx*3+cz*7+150)%13)===0&&!(cx===0&&cz===0));if(park){box(root,47,.035,47,38,.17,38,M.grass);for(let i=0;i<8;i++){let tree=createTree(seed(cx,cz,i));tree.position.set(17+(i%4)*14,.19,i<4?22:54);root.add(tree);obstruct(tree.position.x,tree.position.z,.64,.64);}for(let i=0;i<3;i++){let bench=createBench();bench.position.set(27+i*10,.19,36);root.add(bench);obstruct(27+i*10,36,1.8,.6);}obstruct(50,41,8,8);box(root,8,.45,8,50,.43,41,M.curb);box(root,7.4,.06,7.4,50,.7,41,M.water);}else for(let i=0;i<4;i++){let b=this.descriptor(cx,cz,i);this.makeBuilding(b,root);buildings.push(b);this.buildings.push(b);}
 let r=rng(seed(cx,cz,31));for(let [x,z] of [[10.8,28],[65.1,49],[28,65.1],[49,10.8]]){let t=createTree(seed(cx,cz,x|0));t.position.set(x,.12,z);root.add(t);obstruct(x,z,.64,.64);}
 for(let [x,z,y] of [[11,45,-Math.PI/2],[65,29,Math.PI/2]]){let l=createStreetLamp();l.position.set(x,.12,z);l.rotation.y=y;root.add(l);obstruct(x,z,.36,.36);}let pole=createUtilityPole();pole.position.set(7,0,7);root.add(pole);obstruct(7,7,.4,.4);
 for(let k=0;k<2;k++){let points=[new THREE.Vector3(7,8.3,7+k*.35),new THREE.Vector3(45,7.4,7+k*.35),new THREE.Vector3(83,8.3,7+k*.35)];root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,.018,3,false),M.trim));}
 let vm=createVendingMachine(seed(cx,cz));vm.position.set(34,.12,11);vm.rotation.y=Math.PI;root.add(vm);obstruct(34,11,1,.8);
 let bike=createBicycle();bike.position.set(40,.12,11);root.add(bike);obstruct(40,11,1.8,.43);
 if(r()>.25){let car=createCar(seed(cx,cz,19));car.position.set(5,.02,30+r()*15);root.add(car);obstruct(5,car.position.z,1.82,4.25);}
 let planter=createPlanter();planter.position.set(46,.12,65);root.add(planter);obstruct(46,65,1.2,.58);
 let bench=createBench();bench.position.set(43,.12,65);root.add(bench);obstruct(43,65,1.8,.6);
 bake(root);this.scene.add(root);this.chunks.set(key,{root,cx,cz,buildings,extras});this.stats.chunks=this.chunks.size;
 }
 makeBuilding(b,chunk){let r=rng(b.seed),g=new THREE.Group();g.position.set(b.x-b.cx*BLOCK,.18,b.z-b.cz*BLOCK);g.rotation.y=b.rot;chunk.add(g);b.group=g;let w=b.width,d=b.depth,style=b.type==='office'?0:b.type==='residence'?1:(b.type==='restaurant'||b.type==='store')?2:r()<.38?2:r()<.55?3:4,wall=M.wall[style];
 box(g,w,.16,d,0,.09,0,M.white);box(g,w,.32,d,0,4.16,0,wall);box(g,.3,4,d,-w/2,2,0,wall);box(g,.3,4,d,w/2,2,0,wall);box(g,w,4,.3,0,2,-d/2,wall);b.colliders.push(collider(b,-w/2,0,.4,d),collider(b,w/2,0,.4,d),collider(b,0,-d/2,w,.4));
 // Shop windows flank the usable two-metre entrance.
 for(let s of [-1,1]){let span=w/2-1.35,x=s*(1.35+span/2);box(g,span,.38,.25,x,.23,d/2,wall);box(g,span,.18,.28,x,3.96,d/2,wall);box(g,span,2.92,.045,x,2,d/2+.02,M.shop,false);for(let j=0;j<4;j++)box(g,.045,3,.1,s*(1.35+j*span/3),2,d/2+.05,M.trim,false);let leaf=new THREE.Group();leaf.userData.dynamic=true;leaf.position.set(s*.63,0,d/2+.04);g.add(leaf);box(leaf,1.24,3.24,.055,0,1.8,0,M.door,false);box(leaf,.035,3.3,.09,s*.62,1.8,0,M.trim,false);box(leaf,1.24,.06,.09,0,.18,0,M.trim,false);box(leaf,1.24,.06,.09,0,3.43,0,M.trim,false);box(leaf,.035,.45,.09,-s*.47,1.6,.08,M.darkGlass,false);b.doors.push({mesh:leaf,side:s});b.colliders.push(collider(b,x,d/2,span,.3));}
 let sign=box(g,Math.min(w-1,16),.88,.14,0,3.76,d/2+.24,labelMap(JAPANESE[b.type],ENGLISH[b.type],b.type),false);let blade=bladeLabel(b.type);plane(g,.68,1.34,-w/2+.39,2.92,d/2+.12,blade);plane(g,.68,1.34,-w/2-.12,2.92,d/2-.39,blade,-Math.PI/2);box(g,.12,1.38,.12,-w/2+.01,2.92,d/2-.01,M.trim,false);
 if(b.type==='restaurant'||b.type==='store'){box(g,w-.8,.14,1.65,0,3.45,d/2+.83,b.type==='restaurant'?M.awning:M.yellow);}
 // The upper storeys form a separate visible shell and hide for the second-floor interior.
 let upper=new THREE.Group();upper.userData.dynamic=true;g.add(upper);b.upper=upper;box(upper,w,b.height-4.4,d,0,(b.height+4.4)/2,0,wall);let floors=Math.floor((b.height-4.4)/3.15);for(let f=0;f<floors;f++){let y=5.8+f*3.15;for(let x=-w/2+1.5;x<w/2;x+=2.7){let win=windowMaterial(b.type,r()<.17);box(upper,1.55,1.9,.04,x,y,d/2+.025,win,false);box(upper,1.55,1.9,.04,x,y,-d/2-.025,win,false);box(upper,1.72,.055,.15,x,y-1,d/2+.09,M.trim,false);if((b.type==='residence'||b.type==='hotel')&&r()<.13){box(upper,1.9,.1,.8,x,y-.94,d/2+.38,M.roof,false);box(upper,1.9,.045,.045,x,y-.32,d/2+.77,M.trim,false);for(let q=-1;q<=1;q++)box(upper,.04,.56,.04,x+q*.89,y-.6,d/2+.77,M.trim,false);}}for(let z=-d/2+2;z<d/2;z+=3.1){let sideWin=windowMaterial(b.type,r()<.12);box(upper,.04,1.85,1.65,w/2+.02,y,z,sideWin,false);box(upper,.04,1.85,1.65,-w/2-.02,y,z,sideWin,false);}box(upper,w+.12,.09,d+.12,0,y+1.46,0,M.trim,false);}
 box(upper,w+.4,.24,d+.4,0,b.height+.08,0,M.roof);box(upper,w*.38,1.8,d*.38,-w*.13,b.height+1.05,-d*.12,wall);let ry=b.height+.58;for(let side of [-1,1]){box(upper,w,.055,.055,0,ry,d/2*side,M.trim,false);box(upper,.055,.055,d,side*w/2,ry,0,M.trim,false);for(let x=-w/2+1;x<w/2;x+=4)box(upper,.045,.55,.045,x,b.height+.47,d/2*side,M.trim,false);for(let z=-d/2+1;z<d/2;z+=4)box(upper,.045,.55,.045,side*w/2,b.height+.47,z,M.trim,false);}for(let i=0;i<2;i++){let x=(i?1:-1)*w*.27,z=-d*.22;box(upper,1.2,.12,.9,x,b.height+.28,z,M.trim,false);box(upper,1.08,.52,.78,x,b.height+.59,z,wall,false);box(upper,.85,.18,.82,x,b.height+.94,z,M.roof,false);for(let q=-2;q<=2;q++)box(upper,.025,.28,.012,x+q*.18,b.height+.58,z+.397,M.trim,false);}
 let panel=new THREE.Group();panel.position.set(-w/2+.45,0,d/2-2.25);box(panel,.06,.65,.3,0,1.35,0,M.trim,false);box(panel,.08,.12,.18,.04,1.45,0,M.light,false);g.add(panel);
 bake(upper);upper.userData.dynamic=true;bake(g);
 }
 ensureInterior(b,floor=this.floor){if(b.interior&&b.level===floor)return;if(b.interior){release(b.interior);}b.insideColliders=[];b.level=floor;let room=createInterior({type:b.venue||b.type,width:b.width-.5,depth:b.depth-.5,seed:b.seed,floor,directory:b.directory,addCollider:(x,z,w,d)=>b.insideColliders.push(collider(b,x,z,w,d))});if(floor>0)room.add(secondFloorShell(b));room.position.y=floor*4.2+.17;room.userData.dynamic=true;b.group.add(room);b.interior=room;this.stats.interiors=this.buildings.filter(v=>v.interior).length;}
 update(x,z,dt){let cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK),key=cx+','+cz;if(key!==this.lastKey){this.lastKey=key;this.queue=[];for(let dz=-this.radius;dz<=this.radius;dz++)for(let dx=-this.radius;dx<=this.radius;dx++)if(!this.chunks.has((cx+dx)+','+(cz+dz)))this.queue.push([cx+dx,cz+dz]);this.queue.sort((a,b)=>Math.hypot(a[0]-cx,a[1]-cz)-Math.hypot(b[0]-cx,b[1]-cz));for(let [k,c]of this.chunks)if(Math.abs(c.cx-cx)>this.radius+1||Math.abs(c.cz-cz)>this.radius+1){if(c.buildings.includes(this.active))continue;release(c.root);this.chunks.delete(k);let ids=new Set(c.buildings.map(v=>v.id));this.buildings=this.buildings.filter(v=>!ids.has(v.id));}}
 this.active=this.floor?this.active:null;for(let b of this.buildings){let dist=Math.hypot(b.x-x,b.z-z),p=inverse(b,x,z);if(!this.floor&&Math.abs(p.x)<b.width/2-.2&&Math.abs(p.z)<b.depth/2-.2)this.active=b;if(dist<35&&!b.interior)this.ensureInterior(b,0);if(dist>62&&b.interior&&b!==this.active){release(b.interior);b.interior=null;b.insideColliders=[];}let door=transformBuilding(b,0,b.depth/2),near=Math.hypot(door.x-x,door.z-z)<4.2;for(let d of b.doors)d.mesh.position.x=THREE.MathUtils.damp(d.mesh.position.x,d.side*(near?2.0:.63),8,dt);}
 if(this.active){let p=inverse(this.active,x,z),zones=this.active.interior?.userData.roomZones||[];this.room=zones.find(r=>Math.abs(p.x-r.x)<r.w/2&&Math.abs(p.z-r.z)<r.d/2)?.label||(this.floor?'二层走廊':'入口');}else this.room='';this.stats.chunks=this.chunks.size;this.stats.interiors=this.buildings.filter(b=>b.interior).length;
 }
 streamOne(){if(this.queue.length)this.buildChunk(...this.queue.shift());}
 collisions(x,z){if(this.floor&&this.active)return[...this.active.colliders,collider(this.active,0,this.active.depth/2,this.active.width,.28),...(this.active.insideColliders||[])];let out=[];for(let c of this.chunks.values()){if(Math.abs(c.cx*BLOCK+38-x)>66||Math.abs(c.cz*BLOCK+38-z)>66)continue;out.push(...c.extras);for(let b of c.buildings)if(Math.abs(b.x-x)<20&&Math.abs(b.z-z)<22)out.push(...b.colliders,...(b.insideColliders||[]));}return out;}
 interaction(x,z){let b=this.active;if(!b)return null;let p=inverse(b,x,z);if(Math.hypot(p.x+b.width/2-1.3,p.z-b.depth/2+2.3)<2.5)return{text:this.floor?'乘电梯 · 返回一层':'乘电梯 · 探索二层',action:'elevator'};return null;}
 changeFloor(){if(!this.active)return null;let b=this.active;this.floor=this.floor?0:1;b.upper.visible=!this.floor;this.ensureInterior(b,this.floor);let p=transformBuilding(b,-b.width/2+2.15,b.depth/2-2.3);return{...p,y:.35+this.floor*4.2};}
 leaveUpper(){if(this.active&&this.floor){this.active.upper.visible=true;this.floor=0;this.ensureInterior(this.active,0);}this.floor=0;this.active=null;}
 destination(type){let b=this.buildings.find(v=>v.cx===0&&v.cz===0&&v.type===type)||this.buildings.find(v=>v.type===type);if(!b){for(let z=-2;z<=2&&!b;z++)for(let x=-2;x<=2&&!b;x++){this.buildChunk(x,z);b=this.buildings.find(v=>v.type===type);}}if(!b)return null;this.leaveUpper();this.ensureInterior(b,0);let p=transformBuilding(b,0,b.depth/2+3);return{...p,y:1.68,yaw:b.rot,name:b.name};}
}


// Keep one tiny program probe per street family. In particular the first
// car plate and the reverse of the arch can be entirely behind the camera at
// launch. Compiling only the visible street leaves a stall on the first turn.
const signMap=new THREE.Texture();
const streetSamples=[
 // The first cab may be behind the viewer. Match both transparent pane
 // passes in the street and its linear wet-road reflection before a turn.
 new THREE.MeshStandardMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide}),
 new THREE.MeshStandardMaterial({map:signMap,vertexColors:true}),
 new THREE.MeshStandardMaterial({map:signMap,emissiveMap:signMap}),
 new THREE.MeshBasicMaterial(),
 new THREE.MeshBasicMaterial({vertexColors:true}),
];
const prepared=new WeakMap();
export function precompileRooms(renderer,scene,camera){
 const cached=prepared.get(renderer)??new Set(),variant=renderer.shadowMap.enabled;
 if(cached.has(variant)||!renderer.extensions.has('KHR_parallel_shader_compile'))return;
 cached.add(variant);prepared.set(renderer,cached);
 const proxy=new THREE.Group(),unit=boxGeo(1,1,1);
 const addSafeDoorPrograms=group=>{addMovingDoorPrograms(group);addCompactRoomPrograms(group);addInteriorPrograms(group);addWalkStairPrograms(group);};
 for(const mat of [M.white,M.shop,labelMap(JAPANESE.office,ENGLISH.office,'office')]){
   proxy.add(new THREE.Mesh(unit,mat));
 }
 // The wet-street pass uses linear output, a separate program variant.
 // Only queue asynchronous compilation; never draw an extra offscreen frame.
 const street=new THREE.Group();
 for(const mat of streetSamples)street.add(new THREE.Mesh(unit,mat));
 if(variant){
   const old=renderer.getRenderTarget(),linear=new THREE.WebGLRenderTarget(1,1);
   try{
     renderer.setRenderTarget(linear);
     const reflected=new THREE.Group();reflected.add(street.clone());addSafeDoorPrograms(reflected);
     renderer.compileAsync(reflected,camera,scene).catch(()=>cached.delete(variant)).finally(()=>release(reflected));
   }finally{renderer.setRenderTarget(old);linear.dispose();}
 }
 proxy.add(street);
 addSafeDoorPrograms(proxy);
 renderer.compileAsync(proxy,camera,scene).catch(()=>cached.delete(variant)).finally(()=>release(proxy));
}
