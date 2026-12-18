// A one-draw distant proxy. The loaded-cell mask removes each distant mass
// as its detailed OSM block arrives. Ground travel packs only a local ring.
import * as THREE from 'three';
import { BLOCK } from 'city/world';
import { silhouettes } from 'city/tokyo-outer-grid';
const side=64;
const vertex=`
varying vec2 vFace;
varying vec3 vWorld;
varying float vShade, vRoof, vTone, vLength;
uniform sampler2D occupied;
uniform float eyeStreet;
uniform vec2 eyeLocal;
uniform vec2 surfacePhase;
void main(){
  vec2 cell=floor(instanceMatrix[3].xz/76.)+32.;
  float pad=max(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz))*.6;
  if((eyeStreet>.5&&distance(instanceMatrix[3].xz,eyeLocal)<pad+13.)||texture2D(occupied,(cell+.5)/64.).r>.51){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  vec4 local=instanceMatrix*vec4(position,1.);
  vec4 eye=modelViewMatrix*local;
  vWorld=local.xyz+vec3(surfacePhase.x,0.,surfacePhase.y);
  vRoof=abs(normal.y);
  vFace=vec2((abs(normal.x)>.1?vWorld.z:vWorld.x)*.44,vWorld.y*.309);
  vShade=dot(normal,normalize(vec3(-.42,.69,.23)))*.45+.5;
  vTone=fract(dot(floor(instanceMatrix[3].xz+surfacePhase),vec2(.19337,.254)));
  vLength=-eye.z;
  gl_Position=projectionMatrix*eye;
}`;
const fragment=`
varying vec2 vFace;
varying vec3 vWorld;
varying float vShade, vRoof, vTone, vLength;
uniform vec3 air, wallTint;
uniform float night,endRange,startRange;
void main(){
  vec2 pane=fract(vFace);
  vec2 soften=min(fwidth(vFace),vec2(.23))*.5+.005;
  vec2 windowMask=smoothstep(vec2(.129,.212)-soften,vec2(.129,.212)+soften,min(pane,1.-pane));
  float seed=fract(sin(dot(floor(vFace),vec2(137.1,217.7))+vTone)*4480.13);
  float band=fract(sin(dot(vec2(floor(vFace.y),vTone),vec2(33.62,871.47)))*387.37);
  float light=step(.64+.26*vTone,seed)*(.24+.76*band);
  float fade=1.-smoothstep(610.,1000.,vLength);
  float windows=windowMask.x*windowMask.y;
  vec3 paint=mix(vec3(.57,.51,.46),vec3(.37,.455,.536),vTone);
  vec3 glass=mix(vec3(.108,.174,.211),vec3(.31,.408,.49),seed*.59);
  vec3 face=mix(paint,glass,.15+.82*windows)*wallTint*(.29+vShade);
  face+=night*mix(vec3(1.,.62,.27),vec3(.69,.88,1.),vTone)*light*windows*(.18+fade*.59);
  face+=vec3(.16,.076,.022)*night*(1.-smoothstep(0.,12.,vWorld.y));
  vec3 roof=mix(vec3(.34,.366,.384),vec3(.58,.574,.549),vTone)*wallTint;
  float vents=step(.41,fract(vWorld.x*.16))*step(.28,fract(vWorld.z*.22));
  roof*=.83+.17*vents;
  vec3 color=mix(face,roof,vRoof)*mix(.46,1.,smoothstep(0.,35.,vWorld.y));
  float haze=smoothstep(startRange,endRange,vLength);
  gl_FragColor=vec4(mix(color,air,haze),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const times={
  afternoon:[0xfff1d8,0],golden:[0xffb179,.14],blue:[0x6984ac,.65],
  night:[0x344668,1],rain:[0x4a5974,.85]
};
const CELLS=176;
const STREETS_RADIUS=6,DECK_RADIUS=8;
const PER_CELL=12;
function construct(city){
  const occupancy=new THREE.DataTexture(new Uint8Array(side*side),side,side,THREE.RedFormat);
  occupancy.needsUpdate=true;
  const uniforms={
    eyeStreet:{value:0},eyeLocal:{value:new THREE.Vector2()},surfacePhase:{value:new THREE.Vector2()},
    air:{value:new THREE.Color()},wallTint:{value:new THREE.Color()},night:{value:0},
    endRange:{value:1},startRange:{value:0},occupied:{value:occupancy}
  };
  const mat=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms});
  const catalog=city.catalog.map(b=>({x:b.x,z:b.z,width:b.width,depth:b.depth,height:b.height}));
  const sectors=new Map(),outer=new Map();
  for(const b of catalog){
    const key=Math.floor(b.x/BLOCK)+','+Math.floor(b.z/BLOCK);
    let bucket=sectors.get(key);
    if(!bucket)sectors.set(key,bucket=[]);
    bucket.push(b);
  }
  // One instance buffer regardless of where the player is. Downtown towers
  // can see the surveyed skyline plus the same logical outer parcels as street
  // level, while repeated turns don't pack or allocate another buffer.
  const cap=catalog.length+(DECK_RADIUS*2+1)**2*PER_CELL;
  const model=new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,cap);
  model.frustumCulled=false;model.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const transform=new THREE.Matrix4(),pos=new THREE.Vector3(),scale=new THREE.Vector3();
  const axis=new THREE.Vector3(0,1,0),rot=new THREE.Quaternion();
  const status={model,uniforms,occupancy,cx:NaN,cz:NaN,last:'',version:'',proxySize:()=>outer.size};
  function proxy(cx,cz){
    const k=cx+','+cz;
    if(sectors.has(k))return sectors.get(k);
    if(city.realChunk(cx,cz))return [];
    if(outer.has(k)){const l=outer.get(k);outer.delete(k);outer.set(k,l);return l;}
    const l=silhouettes(cx,cz,city.legacyOuter.has(k),city.oldCivic?.has(k));
    outer.set(k,l);if(outer.size>CELLS)outer.delete(outer.keys().next().value);
    return l;
  }
  status.pack=()=>{
    const {x,z}=city.position,cx=Math.floor(x/BLOCK),cz=Math.floor(z/BLOCK);
    const deck=!!city.deck,key=cx+','+cz+':'+(deck?1:0);
    status.cx=cx;status.cz=cz;
    const x0=cx*BLOCK,z0=cz*BLOCK;
    uniforms.eyeLocal.value.set(x-x0,z-z0);
    if(key===status.last)return;
    status.last=key;model.count=0;
    model.position.set(x0,0,z0);
    uniforms.surfacePhase.value.set(x0%500,z0%500);
    const write=b=>{
      if(model.count>=cap)return;
      pos.set(b.x-x0,b.height*.5,b.z-z0);
      scale.set(Math.max(2,b.width*.88),b.height,Math.max(2,b.depth*.88));
      rot.setFromAxisAngle(axis,b.rot??0);
      transform.compose(pos,rot,scale);
      model.setMatrixAt(model.count++,transform);
    };
    uniforms.eyeStreet.value=deck?0:1;
    if(deck)catalog.forEach(write);
    const radius=deck?DECK_RADIUS:STREETS_RADIUS;
    for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
      if(dx*dx+dz*dz>radius*radius+3)continue;
      if(deck&&city.realChunk(cx+dx,cz+dz))continue;
      proxy(cx+dx,cz+dz).forEach(write);
    }
    model.instanceMatrix.clearUpdateRanges();
    model.instanceMatrix.addUpdateRange(0,model.count*16);
    model.instanceMatrix.needsUpdate=true;
  };
  model.name='Tokyo skyline · local instance pool';model.renderOrder=4;city.scene.add(model);
  return status;
}
export function updateHorizon(city,clock){
  let h=city.horizon;
  if(city.active&&!city.hasStreetWindows){if(h)h.model.visible=false;return;}
  if(!h)h=city.horizon=construct(city);
  h.pack();h.model.visible=h.model.count>0;
  const version=city.generated+city.unloaded+':'+h.cx+','+h.cz;
  if(version!==h.version){
    const mask=h.occupancy.image.data;
    mask.fill(0);
    for(const {cx,cz} of city.chunks.values()){
      const x=cx-h.cx+side/2,z=cz-h.cz+side/2;
      if(x>=0&&z>=0&&x<side&&z<side)mask[z*side+x]=255;
    }
    h.occupancy.needsUpdate=true;
    h.version=version;
  }
  const u=h.uniforms,fog=city.scene.fog;
  u.air.value.copy(fog.color);u.startRange.value=city.deck?fog.near:fog.near*.76;u.endRange.value=fog.far;
  u.wallTint.value.set(times[clock][0]);u.night.value=times[clock][1];
}
