// OpenStreetMap park and water footprints; stonework, trees beyond the mapped
// points, path surfacing and the little timber crossing are artistic scenery.
import * as THREE from 'three';
import { FEATURES } from 'city/tokyo-features';
import { waterbird, parkBrush, createFootbridge, createGrove, createTree, createBench, createStreetLamp, createBank } from 'city/props';

const bounded=points=>{
  const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
  return {minX:Math.min(...x),maxX:Math.max(...x),minZ:Math.min(...z),maxZ:Math.max(...z)};
};
const parks=FEATURES.parks.map(p=>({...p,...bounded(p.points)}));
const ponds=parks.filter(p=>p.type==='water');
const named=parks.filter(p=>p.name);
const shade=parks.filter(p=>p.type==='forest'||p.type==='wood');
const rand=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const touch=(a,b,r=0)=>a.minX<b.maxX+r&&a.maxX>b.minX-r&&a.minZ<b.maxZ+r&&a.maxZ>b.minZ-r;
function inside(p,x,z){
  if(x<p.minX||x>p.maxX||z<p.minZ||z>p.maxZ)return false;
  let yes=false;const a=p.points;
  for(let i=0,j=a.length-1;i<a.length;j=i++){
    const v=a[i],u=a[j];
    if((v[1]>z)!==(u[1]>z)&&x<(u[0]-v[0])*(z-v[1])/(u[1]-v[1])+v[0])yes=!yes;
  }
  return yes;
}
const bridge={x:191.65,z:690,dx:14.35,dz:19.8};
const length=Math.hypot(bridge.dx,bridge.dz),sine=bridge.dx/length,cosine=bridge.dz/length;
function across(x,z){return (x-bridge.x)*cosine-(z-bridge.z)*sine;}
function along(x,z){return (x-bridge.x)*sine+(z-bridge.z)*cosine;}
export function gardenName(x,z){
  return named.find(p=>inside(p,x,z))?.name;
}
export function pondAt(x,z){return ponds.some(p=>inside(p,x,z));}
export function greenAt(x,z){return parks.some(p=>inside(p,x,z));}
export function crossing(x,z,r=0){
  if(x<189-r||x>209+r||z<688-r||z>712+r)return false;
  const t=along(x,z);
  return t> -r&&t<length+r&&Math.abs(across(x,z))<=1.44+r;
}
// Clip away a walkway through the pond polygon. The rendered rails line up
// with the very same corridor for WASD, the pedestrian solver and touch.
export const WATER=[];
for(const p of ponds){
  const add=points=>WATER.push({...bounded(points),points,polygon:points});
  if(p.id!==808012881){add(p.points);continue;}
  for(const d of [-1,1]){
    const q=[];
    for(let i=0;i<p.points.length;i++){
      const a=p.points[i],b=p.points[(i+1)%p.points.length];
      const t=across(...a)*d-1.36,v=across(...b)*d-1.36;
      if(t>=0)q.push(a);
      if((t>=0)!==(v>=0)){
        const k=t/(t-v);
        q.push([a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])]);
      }
    }
    add(q);
  }
}
const draw=(ctx,p,k)=>{
  ctx.beginPath();
  for(let i=0;i<p.points.length;i++){const [x,z]=p.points[i];if(i===0)ctx.moveTo(x*k,z*k);else ctx.lineTo(x*k,z*k);}
  ctx.closePath();
};
export function paintGardens(ctx,bb,mapScale=0){
  const visible=parks.filter(p=>touch(p,bb,3)).sort((a,b)=>(a.type==='water')-(b.type==='water'));
  if(!visible.length)return;
  ctx.save();ctx.lineJoin='round';
  for(const p of visible){
    const pond=p.type==='water',wood=p.type==='forest'||p.type==='wood';
    draw(ctx,p,mapScale||1);
    if(mapScale){
      ctx.fillStyle=pond?'#82afa9':wood?'#99b58b':'#aec99e';ctx.fill();continue;
    }
    ctx.fillStyle=pond?'#355f5b':wood?'#788352':p.type==='park'?'#92a264':'#86995e';ctx.fill();
    ctx.lineWidth=pond?.68:wood?.18:.43;ctx.strokeStyle=pond?'#696c54':wood?'#697a4f':'#6a7548';ctx.stroke();
    if(pond)continue;
    ctx.save();ctx.clip();
    const rng=rand(71+p.id);
    // Ground breakup is seeded in metre space, including the 2 m texture gutter.
    const x0=bb.minX-14,z0=bb.minZ-14;
    for(let i=0;i<382;i++){
      const x=x0+104*rng(),z=z0+104*rng(),r=.42+3.9*rng();
      const fill=ctx.createRadialGradient(x,z,.02,x,z,r);
      fill.addColorStop(0,i%2?'rgba(44,57,22,.34)':'rgba(217,202,134,.37)');
      fill.addColorStop(1,'rgba(135,147,84,0)');
      ctx.fillStyle=fill;ctx.fillRect(x-r,z-r,2*r,2*r);
    }
    for(let i=0;i<3810;i++){
      const x=x0+104*rng(),z=z0+104*rng();
      ctx.fillStyle=i%3?'#55673677':'#dbc68d75';ctx.fillRect(x,z,.032+rng()*.18,.06);
    }
    ctx.restore();
  }
  if(mapScale&&touch(bb,WATER[0],1)){
    ctx.strokeStyle='#fbf4d7';ctx.lineWidth=2.79*mapScale;ctx.beginPath();
    ctx.moveTo(bridge.x*mapScale,bridge.z*mapScale);ctx.lineTo((bridge.x+bridge.dx)*mapScale,(bridge.z+bridge.dz)*mapScale);ctx.stroke();
  }
  ctx.restore();
}
const seconds={value:0};
let lakeMaterial=null;
export function initPonds({mirrorColor,mirrorProjection,mirrorStrength}){
  lakeMaterial=new THREE.MeshStandardMaterial({color:0x275855,roughness:.27,metalness:.07});
  lakeMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{wake,clockWater:seconds,mirrorColor,mirrorProjection,mirrorStrength});
    shader.vertexShader='uniform mat4 mirrorProjection; varying vec4 waterClip; varying vec3 worldP;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      worldP=(modelMatrix*vec4(transformed,1.)).xyz;
      waterClip=mirrorProjection*vec4(worldP,1.);
    `);
    shader.fragmentShader='uniform vec2 wake[2];uniform sampler2D mirrorColor;uniform float mirrorStrength,clockWater;varying vec4 waterClip;varying vec3 worldP;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec2 a=worldP.xz;
      float t=clockWater;
      float p=.48*sin(a.y*14.21+sin(a.x*.81+t)*3.45+t*1.57)+.28*sin(a.x*4.42+a.y*8.03-t*1.24)+.13*cos(a.y*33.27-a.x*2.1-t*2.14);
      float v=.53*cos(a.x*10.93+sin(t*.72+a.y)*2.04-t*1.64)+.25*sin(a.x*5.21+a.y*3.71+t*2.5);
      float ripples=0.;
      for(int i=0;i<2;i++){
       float r=distance(a,wake[i]);
       ripples+=smoothstep(.65,1.,sin(32.*r-6.1*t))*(1.-smoothstep(.32,1.25,r));
      }
      totalEmissiveRadiance+=ripples*vec3(.19,.24,.22);
      vec2 warp=.0061*vec2(v,.4*v+p+ripples);

      float f=pow(1.-clamp(dot(normalize(vViewPosition),normal),.0,1.),2.);
      vec3 light=vec3(.11,.22,.23)*(.19+f*.67);
      if(mirrorStrength>0.0&&waterClip.w>0.0){
        vec2 q=waterClip.xy/waterClip.w*.5+.5;
        vec2 edge=min(q,1.-q);
        float mask=smoothstep(.0,.071,min(edge.x,edge.y));
        vec3 image=(texture2D(mirrorColor,q+warp).rgb+texture2D(mirrorColor,q+warp*1.55).rgb)*.5;
        light=mix(light,image*(.41+.61*f),mask*mirrorStrength);
      }
      totalEmissiveRadiance+=light+vec3(.18,.29,.3)*pow(max(.0,p*v*1.61),5.)*.73;
    `);
  };
}
export function nearWater(x,z,r=58){return ponds.some(p=>p.maxX-p.minX>14&&x>=p.minX-r&&x<=p.maxX+r&&z>=p.minZ-r&&z<=p.maxZ+r);}

// Two small flocks on open parts of the pond. Positions stay inside the shore
// polygon and away from the physical bridge; no route or physics side effects.
const wake={value:[new THREE.Vector2(),new THREE.Vector2()]};
let flock;
export function waterTime(dt,scene,city,state,alive){
 seconds.value+=dt;
 const active=!city.active&&!city.deck&&!city.ride&&alive&&Math.hypot(state.x-199,state.z-699)<65;
 if(!active){
   if(flock)flock.visible=false;
   wake.value[0].set(0,0);wake.value[1].set(0,0);
   return;
 }
 if(!flock){
   flock=new THREE.Group();scene.add(flock);
   for(const k of [0,1,2,2,2]){
    const g=waterbird(k);g.scale.setScalar(k===2?.48:1.08);
    for(const c of g.children)c.castShadow=false;
    flock.add(g);
   }
 }
 flock.visible=true;
 for(const [i,b]of flock.children.entries()){
  const t=seconds.value*(i===0?.194:.207)+(i===0?2.7:-(i-1)*.289);
  const rx=i===0?3.52:3.41,rz=i===0?2.28:1.79;
  const x=(i===0?190.77:207.70)+rx*Math.cos(t),z=(i===0?699.62:697.23)+rz*Math.sin(t);
  b.rotation.y=Math.atan2(-rx*Math.sin(t),rz*Math.cos(t));
  b.rotation.x=.034*Math.sin(seconds.value*2.17+i*3.14);
  b.position.set(x,.038+.0091*Math.cos(seconds.value*2.35+i*.43),z);
  if(i<2)wake.value[i].set(x,z);
 }
}

function pool(root,p){
  if(!lakeMaterial)return;
  const shape=new THREE.Shape();
  p.points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));
  const geometry=new THREE.ShapeGeometry(shape);
  const body=new THREE.Mesh(geometry,lakeMaterial);body.rotation.x=-Math.PI*.5;body.position.y=.035;
  body.userData.dynamic=true;body.userData.ownedGeometry=true;body.layers.set(1);
  body.receiveShadow=true;root.add(body);
}

export function gardenHeight(x,z){return crossing(x,z)?.093:0;}
export function gardenProps({root,ctx,bb,roads,level,clear,mark,extras,glow,roadPoint,roadSafe}){
 const near=parks.filter(p=>touch(p,bb,4));
 const owns=(x,z)=>x>=bb.minX&&x<bb.maxX&&z>=bb.minZ&&z<bb.maxZ;
 const mapped=FEATURES.trees.filter(([x,z])=>owns(x,z));
 const lights=FEATURES.lamps.filter(([x,z])=>owns(x,z));
 if(!near.length&&!mapped.length&&!lights.length)return;
 const put=(m,x,z,yaw=0)=>{
  root.add(m);m.position.set(x,.015,z);m.rotation.y=yaw;return m;
 };
 const onPath=(x,z,r)=>{
  for(const d of roads){
   if(x<d.minX-4||x>d.maxX+4||z<d.minZ-4||z>d.maxZ+4)continue;
   for(let i=1;i<d.points.length;i++){
    if(roadPoint(x,z,d.points[i-1],d.points[i])<d.width*.5+r)return true;
   }
  }
  return false;
 };
 const guard=(x,z,r)=>!crossing(x,z,r+1.5)&&!pondAt(x,z)&&!onPath(x,z,r)&&clear(x,z,r);
 const bushes=[];
 const seed=Math.imul(bb.minX+457,87601)+Math.imul(bb.minZ+43,6957),rng=rand(seed);
 for(const p of near)if(p.type==='water'){
  if(owns((p.minX+p.maxX)/2,(p.minZ+p.maxZ)/2))pool(root,p);
  if(!level||p.id!==808012881)continue;
  for(let i=0;i<p.points.length;i++){
   const a=p.points[i],b=p.points[(i+1)%p.points.length];
   const dx=b[0]-a[0],dz=b[1]-a[1],n=Math.ceil(Math.hypot(dx,dz)/1.44);
   const yaw=Math.atan2(dx,dz);
   for(let j=0;j<n;j++){
    const x=a[0]+dx*j/n,z=a[1]+dz*j/n;
    if(!owns(x,z)||crossing(x,z,.43))continue;
    put(createBank(i*7+j),x,z,yaw);
   }
  }
 }
 if(owns(bridge.x,bridge.z)){
  const yaw=Math.atan2(sine,cosine);
  put(createFootbridge(length),bridge.x,bridge.z,yaw);
  for(const d of [-1,1]){
   const points=[];
   for(const [v,u]of [[1.276,-.01],[1.488,-.01],[1.488,length],[1.276,length]])points.push([
      bridge.x+cosine*d*v+sine*u,bridge.z-sine*d*v+cosine*u]);
   extras.push({...bounded(points),polygon:points});
   if(level)for(const n of [0,.5,1])glow(bridge.x+cosine*d*1.36+bridge.dx*n,bridge.z-sine*d*1.36+bridge.dz*n,4.92,'241,183,126',.76);
  }
 }
 if(level){
  for(const [x,z]of lights){
   if(!guard(x,z,.26))continue;
   const yaw=rng()*Math.PI*2;
   put(createStreetLamp(),x,z,yaw);mark(x,z,.15,.15,0);glow(x,z,5.94,'233,224,189',.66);
  }
 }
 for(const [x,z]of mapped){
  if(!guard(x,z,.32))continue;
  const n=(x*879+z*583)|0,yaw=(n%31)*.22;
  put(level?createTree(n):createGrove(n,true),x,z,yaw);
  if(level)mark(x,z,.22,.22,0);
  bushes.push([x,z]);
 }
 const green=near.filter(p=>p.type!=='water'&&p.type!=='grass');
 if(!green.length)return;
 for(let j=0;j<107;j++){
  const x=bb.minX+1+rng()*74,z=bb.minZ+1+rng()*74;
  const style=green.find(p=>inside(p,x,z));if(!style)continue;
  const forest=shade.some(p=>inside(p,x,z)),spacing=forest?6.19:9.85;
  if(!forest&&j>54||!guard(x,z,.49)||bushes.some(([a,b])=>Math.hypot(x-a,z-b)<spacing))continue;
  bushes.push([x,z]);
  const m=put(createGrove(seed+j*3+((x*7)|0),!level),x,z,x+z);
  const scale=.91+.49*Math.abs(Math.sin(z*7.27+x));
  m.scale.set(scale,scale*(forest?1.12:.93),scale);
  if(level)mark(x,z,.28,.28,0);
  if(level&&forest&&j%2===0)put(parkBrush(j%5),x+.3,z-.2,z+1.93);
  const r=2.93*scale;
  const g=ctx.createRadialGradient(x,z,.08,x,z,r);
  g.addColorStop(0,'rgba(26,33,15,.51)');g.addColorStop(1,'rgba(68,69,43,0)');
  ctx.fillStyle=g;ctx.fillRect(x-r,z-r,2*r,2*r);
  if(bushes.length>=45)break;
 }
 // A narrow, denser belt of mature trees just inside the mapped southern edge.
 if(bb.maxZ>713&&bb.minZ<721&&bb.minX<358&&bb.maxX>100){
  for(let n=0;n<2;n++)for(let j=0;j<13;j++){
   const x=bb.minX+2+j*5.85+rng()*2,z=715+n*4.46+rng()*1.16;
   if(!owns(x,z)||!guard(x,z,.53)||!greenAt(x,z)||bushes.some(([a,b])=>Math.hypot(x-a,z-b)<3.81))continue;
   bushes.push([x,z]);
   put(createGrove(j+n*5,true),x,z,j*2.15).scale.setScalar(1.37+rng()*.62);
   if(level){
    mark(x,z,.28,.28,0);
    put(parkBrush(j%4),x+.28,z-.57,j*.47).scale.setScalar(1.5);
   }
  }
 }
 if(level)for(const [x,z,yaw]of [[190,687.2,.89],[203,687.1,2.2],[212.2,673.1,0],[-242,-441,1.6],[-580,-149,.7]]){
  if(owns(x,z)&&guard(x,z,1.13)&&roadSafe(x,z,.9)){
   put(createBench(),x,z,yaw);mark(x,z,.89,.29,yaw);extras[extras.length-1].visit={kind:'bench',x,z,yaw};
  }
 }
}
