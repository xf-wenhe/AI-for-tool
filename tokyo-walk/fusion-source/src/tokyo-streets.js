import {coastMirrorUniforms,createCoastMirrorCamera} from 'city/coast-reflection';
import { paintGardens, gardenProps, crossing, pondAt, greenAt, nearWater, initPonds } from 'city/tokyo-gardens';
import { buildRails, railNearby, nearBoarding, stationArea, paintStation } from 'city/tokyo-railway';
import * as THREE from 'three';
import { createTree, createStreetLamp, createVendingMachine, createUtilityPole, createBench, createPlanter } from 'city/props';

import { buildPrecinct, isPrecinct, paintPrecinct, precinctTime } from 'city/tokyo-courtyard';
import { addLandmarks, lighting } from 'city/tokyo-landmarks';
import { isReserved } from 'city/tokyo-guides';
import { streetBicycle } from 'city/tokyo-bike';
const WALK=/^(footway|pedestrian|steps|path)$/;
const rnd=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const matWire=new THREE.MeshStandardMaterial({color:0x262b2e,roughness:.8});
const dim=new THREE.MeshStandardMaterial({color:0x354043,roughness:.7,metalness:.4});
const paint=new THREE.MeshStandardMaterial({color:0xe7e1cd,roughness:.56});
const stop=new THREE.MeshBasicMaterial({color:0xda4835});
const walk=new THREE.MeshBasicMaterial({color:0x53ecb4});
const bead=new THREE.SphereGeometry(.102,8,6);
const meshUnit=new THREE.BoxGeometry();
const roadPoint=(x,z,a,b)=>{
  let dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
};
function roadDust(){
  // A separate repeated fine aggregate keeps the asphalt crisp at eye level
  // while the unique lane markings are streamed at neighbourhood scale.
  const c=document.createElement('canvas'); c.width=c.height=512;
  const ctx=c.getContext('2d'),r=rnd(589),img=ctx.createImageData(512,512);
  for(let i=0;i<img.data.length;i+=4){
    const a=Math.min(255,160+84*(r()-.5)+42*(r()-.5)+(r()<.02?-68:0));
    img.data[i]=a;img.data[i+1]=a;img.data[i+2]=a;img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
  for(let i=0;i<910;i++){
    const x=r()*512,y=r()*512;
    ctx.fillStyle=r()<.5?'rgba(235,238,243,.3)':'rgba(22,26,29,.28)';
    ctx.fillRect(x,y,.5+r()*3,.5+r()*2);
  }
  const map=new THREE.CanvasTexture(c);map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;
  return map;
}
const grit=roadDust();
const wet={value:0},evening={value:0};
export function streetCondition(time){
  // Clear night keeps the shop and lamp glow, but does not imply standing rainwater.
  wet.value=time==='rain'?1:0;
  evening.value=time==='afternoon'?0:time==='golden'?.16:time==='blue'?.54:1;lighting(time);precinctTime(evening.value);
}
// A half-rate, low-resolution projection of the *rendered street*, not a sky
// cubemap. The main camera sees layer 1 (road tiles); the reflected camera
// cannot, so it never samples its own render target. Reprojection keeps the
// sampled street locked to world space while the player turns between updates.
const mirrorColor={value:null},mirrorStrength={value:0},mirrorProjection={value:new THREE.Matrix4()};
export function createStreetReflection(renderer,scene,camera,compact=false) {
  initPonds({mirrorColor,mirrorProjection,mirrorStrength});
  camera.layers.enable(1);
  const virtual=new THREE.PerspectiveCamera(),look=new THREE.Vector3();
  const previous=new THREE.Vector3(),rotation=new THREE.Quaternion();
  const coast=coastMirrorUniforms(),coastRig=createCoastMirrorCamera();
  const coastPrevious=new THREE.Vector3(),coastRotation=new THREE.Quaternion(),clear=new THREE.Color();
  const coastForward=new THREE.Vector3();
  let coastKey='',coastTime=1,coastHidden=0,coastFrame=0,coastCalls=0,coastObjects=0,owner='street';
  let lastPass=null,targetCreates=0,targetDisposals=0;
  let target=null,elapsed=1,previousZoom=0,frames=0,calls=0;
  // A single target owner. Rain/pond size and camera path stay unchanged;
  // High bay uses that same allocation, never a simultaneous render target.
  function useTarget(width,height){
    if(!target){
      target=new THREE.WebGLRenderTarget(width,height,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
      target.texture.name='Tokyo rain street projection';targetCreates++;
    }else target.setSize(width,height);
    return target;
  }
  function releaseTarget(){
    if(!target)return;
    coast.coastMirrorColor.value=null;mirrorColor.value=null;
    target.dispose();target=null;targetDisposals++;
  }
  function canPass(frame){
    if(frame==null)return true;
    if(lastPass===frame)return false;
    lastPass=frame;return true;
  }
  function leaveCoast(){
    if(owner!=='coast')return;
    owner='street';coast.coastMirrorStrength.value=0;
    coast.coastMirrorColor.value=null;
    coastCalls=coastObjects=0;coastHidden=0;
    mirrorStrength.value=0;elapsed=1;
  }
  function updateCoast(dt,quality,time,dz,wake,makeScene,frame){
    if(owner!=='coast'){
      owner='coast';mirrorStrength.value=0;calls=0;
      coastTime=1;coastKey='';coastHidden=0;
    }
    const strength=coast.coastMirrorStrength;
    // Low/Balanced need no coastal RT, even after a previous visit in High.
    if(quality!=='high'){
      strength.value=0;coastKey='';coastTime=1;coastCalls=coastObjects=0;releaseTarget();return;
    }
    camera.getWorldDirection(coastForward);
    // When inland facing away or looking above the horizon, the water isn't
    // read: cancel blending immediately, release the allocation after a short
    // grace interval to avoid reallocating on every small camera oscillation.
    if(!wake||camera.position.y<.16||Math.abs(dz)>104||
        camera.rotation.x>camera.getEffectiveFOV()*Math.PI/360+.028||
        (dz>3.8&&coastForward.z>.56)){
      strength.value=0;coastKey='';coastTime=1;coastCalls=coastObjects=0;coastHidden+=dt;
      if(coastHidden>.65)releaseTarget();
      return;
    }
    coastHidden=0;coastTime+=dt;
    const zoom=camera.getEffectiveFOV(),key=time+':'+camera.aspect+':'+zoom;
    const changed=key!==coastKey;
    const motion=coastPrevious.distanceToSquared(camera.position);
    const turn=coastRotation.angleTo(camera.quaternion);
    // Cap refresh rate even while photo zoom/aspect is changing. Dated
    // projection is hidden rather than reprojected with the wrong clip.
    if(coastTime<.23||(!changed&&motion<.12&&turn<.075)){
      if(changed||motion>5.76||turn>.58)strength.value=0;
      return;
    }
    if(!coastRig.fit(camera)||!canPass(frame)){strength.value=0;return;}
    const view=makeScene();
    const width=Math.max(128,Math.round(768*Math.min(1,camera.aspect)));
    const height=Math.max(128,Math.round(768*Math.min(1,1/camera.aspect)));
    const old=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate;
    const alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
    try{
      renderer.shadowMap.needsUpdate=false;
      view.sync(scene);
      renderer.setClearColor(0x000000,0);
      renderer.setRenderTarget(useTarget(width,height));
      renderer.render(view.scene,coastRig.camera);
      coastCalls=renderer.info.render.calls;coastObjects=view.objects;coastFrame++;
    }finally{
      renderer.setRenderTarget(old);renderer.setClearColor(clear,alpha);
      renderer.shadowMap.needsUpdate=shadow;
    }
    coast.coastMirrorProjection.value.multiplyMatrices(coastRig.camera.projectionMatrix,coastRig.camera.matrixWorldInverse);
    coast.coastMirrorColor.value=target.texture;
    coastPrevious.copy(camera.position);coastRotation.copy(camera.quaternion);
    coastKey=key;coastTime=0;strength.value=.85;
  }
  function update(dt,quality,inside,frame){
    leaveCoast();
    const pond=nearWater(camera.position.x,camera.position.z);
    if(inside||wet.value<=0&&!pond||quality==='low'||camera.rotation.x>camera.fov*Math.PI/360+.04){
      mirrorStrength.value=0;
      calls=0;elapsed=1;
      // Preserve the existing night-pond target while looking away; dry streets never retain it.
      if(quality==='low'||(!wet.value&&(!pond||evening.value<1)))releaseTarget();
      return;
    }
    elapsed+=dt;
    const high=quality==='high',distance=previous.distanceToSquared(camera.position);
    const rotated=rotation.angleTo(camera.quaternion);
    // A full second street pass is expensive on older integrated GPUs.
    // Preserve immediate refresh on rotation/zoom; between passes the
    // existing projection keeps reflected geometry fixed to the pavement.
    const light=compact&&!high;
    const changing=distance>(light?.44:.18)||rotated>.18||Math.abs(camera.zoom-previousZoom)>.04;
    if(elapsed<(high?.05:light?.12:.085)&&!changing)return;
    if(!canPass(frame))return;
    const span=high?768:light?352:480;
    const width=Math.max(128,Math.round(span*Math.min(1,camera.aspect)));
    const height=Math.max(128,Math.round(span*Math.min(1,1/camera.aspect)));
    useTarget(width,height);
    camera.getWorldDirection(look);look.y=-look.y;
    virtual.position.copy(camera.position);virtual.position.y=.03-camera.position.y;
    virtual.up.set(0,1,0).applyQuaternion(camera.quaternion);virtual.up.y*=-1;
    virtual.lookAt(look.add(virtual.position));
    virtual.aspect=camera.aspect;
    virtual.fov=Math.min(113,camera.getEffectiveFOV()+11);
    virtual.near=.12;virtual.far=Math.min(210,camera.far);
    virtual.updateProjectionMatrix();virtual.updateMatrixWorld();
    mirrorProjection.value.multiplyMatrices(virtual.projectionMatrix,virtual.matrixWorldInverse);
    const oldTarget=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate;
    try{
      renderer.shadowMap.needsUpdate=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,virtual);
      calls=renderer.info.render.calls;frames++;
    }finally{
      renderer.setRenderTarget(oldTarget);
      renderer.shadowMap.needsUpdate=shadow;
    }
    previous.copy(camera.position);rotation.copy(camera.quaternion);
    previousZoom=camera.zoom;
    mirrorStrength.value=1;
    mirrorColor.value=target.texture;
    elapsed=0;
  }
  return {update,updateCoast,leaveCoast,coastUniforms:coast,
    get stats(){return {reflectionFrames:frames,reflectionCalls:calls,
      coastReflectionFrames:coastFrame,coastReflectionCalls:coastCalls,coastReflectionObjects:coastObjects,
      reflectionTargetCount:target?1:0,reflectionOwner:owner,
      reflectionTargetCreates:targetCreates,reflectionTargetDisposals:targetDisposals};}};

}
function groundShader(shader) {
  shader.uniforms.mirrorColor=mirrorColor;
  shader.uniforms.mirrorProjection=mirrorProjection;
  shader.uniforms.mirrorStrength=mirrorStrength;
  shader.vertexShader='uniform mat4 mirrorProjection; varying vec4 mirrorClip;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    mirrorClip=mirrorProjection*modelMatrix*vec4(transformed,1.);
  `);
  shader.fragmentShader='uniform sampler2D mirrorColor; uniform float mirrorStrength; varying vec4 mirrorClip;\n'+shader.fragmentShader;

  shader.uniforms.streetGrit={value:grit};
  shader.uniforms.wetPaving=wet;shader.uniforms.evening=evening;
  shader.fragmentShader='uniform sampler2D streetGrit; uniform float wetPaving; uniform float evening;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 gUV=(vMapUv-0.025)*20.0;
    float grain=texture2D(streetGrit,gUV).r;
    float seams=texture2D(streetGrit,gUV*0.125).r;
    float puddle=wetPaving * smoothstep(0.54,0.69,texture2D(streetGrit,gUV*0.007).r*0.4 + seams*0.28 + texture2D(streetGrit,gUV*0.0017).r*0.32);
    diffuseColor.rgb *= (1.0+(grain-.625)*1.32+(seams-.625)*.75) * (1.0-.32*puddle);
  `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=mix(.89,.19,puddle);
  `).replace('#include <lights_fragment_maps>',`
    #include <lights_fragment_maps>
    #if defined(USE_MAP) && defined(RE_IndirectDiffuse)
      // Estimate missing diffuse sky bounce on dark, neutral dry asphalt only.
      // Use the unmodified tile albedo; do not relight colored terrain or emit light.
      if(wetPaving<.001 && evening>.99){
        vec3 paving=sampledDiffuseColor.rgb;
        float hi=max(paving.r,max(paving.g,paving.b));
        float lo=min(paving.r,min(paving.g,paving.b));
        float asphalt=(1.-smoothstep(.030,.075,hi-lo))*(1.-smoothstep(.14,.27,hi));
        irradiance*=1.+.24*asphalt;
      }
    #endif
  `).replace('#include <emissivemap_fragment>',`
    #ifdef USE_EMISSIVEMAP
      vec2 poolUV=vEmissiveMapUv;
      vec2 forward=normalize((vec4(vViewPosition,0.)*viewMatrix).xz+vec2(.00001))*vec2(-1.,1.);
      vec3 spill=texture2D(emissiveMap,poolUV).rgb;
      float lengthAlong=0.055+.028*(seams-.625);
      vec3 dimSource=texture2D(emissiveMap,poolUV+forward*lengthAlong).rgb;
      vec3 bloom=texture2D(emissiveMap,poolUV+forward*lengthAlong*.44).rgb;
      float wetNoise=clamp(1.0+3.4*(grain-.625)+2.3*(seams-.625),.08,2.);
      vec3 indirect=max(bloom,dimSource)*(.025+.34*puddle*wetNoise);
      totalEmissiveRadiance=evening*(spill*.38+indirect*.83);
      if(mirrorStrength>0.0 && mirrorClip.w>0.0){
        vec2 waterUV=mirrorClip.xy/mirrorClip.w*.5+.5;
        vec2 edge=min(waterUV,vec2(1.)-waterUV);
        float trim=smoothstep(.0,.06,min(edge.x,edge.y));
        float broad=texture2D(streetGrit,gUV*.025).r-.625;
        float scratch=(grain-.625)*.081+(seams-.625)*.038+broad*.11;
        vec2 shift=vec2(scratch*.38,scratch);
        float smear=(.0035+abs(grain-.625)*.081);
        vec2 spread=vec2(0.,smear);
        vec3 reflected=texture2D(mirrorColor,waterUV+shift).rgb*.42+
          texture2D(mirrorColor,waterUV+shift+spread).rgb*.29+
          texture2D(mirrorColor,waterUV+shift-spread).rgb*.29;
        float rangeAtten=1.-smoothstep(32.,81.,mirrorClip.w);
        float fresnel=1.-smoothstep(0.,.88,1.81/max(length(vViewPosition),.01));
        float specularLift=(.22+.50*fresnel)*(.25*wetPaving + .75*puddle);
        totalEmissiveRadiance+=reflected*specularLift*trim*rangeAtten*mirrorStrength;
      }

    #endif
  `);
}

function paintRoad(ctx,road,phase) {
  const p=road.points,w=road.width||4,foot=WALK.test(road.type),great=w>=8;
  const line=(width,color,dash=[],offset=0)=>{
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.beginPath();
    for(let k=0;k<p.length;k++){
      const a=p[Math.max(0,k-1)],b=p[Math.min(p.length-1,k+1)],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;
      const x=p[k][0]-offset*dz/len,z=p[k][1]+offset*dx/len;
      if(k)ctx.lineTo(x,z);else ctx.moveTo(x,z);
    }
    ctx.stroke();
  };
  const paved=!foot&&road.name&&w>=4&&w<6;
  ctx.lineJoin='round';ctx.lineCap='round';
  if(phase===0){
    line(w+(foot?.4:3.3),'#858480');
    line(w+(foot?.3:3.14),foot?'#aaa499':'#b3b1a9');
    if(paved){
      // Two courses of staggered stone setts on named, narrow streets.
      // Existing tile strokes use metres from the road's own first point,
      // not canvas coordinates, so joints continue through tile boundaries.
      const center=w*.5+.9, joints=[.92,.064,1.11,.064,1.24,.064];
      ctx.save();ctx.lineCap='butt';
      for(const side of [-1,1]){
        line(1.27,'#797975',[],side*center);
        line(.58,'#b5b4ad',joints,side*(center-.32));
        ctx.lineDashOffset=.54;
        line(.58,'#c0bcb2',joints,side*(center+.32));
        ctx.lineDashOffset=0;
      }
      ctx.restore();
    }
    if(!foot&&w>=6){
      for(let s of [-1,1]){
        const side=s*(w*.5+.95);
        line(.36,'#ae9046',[],side);line(.29,'#deb551',[.42,.035],side);
      }
    }
  }else if(phase===1&&foot){
    line(w+.1,'#8a8580');line(w-.12,road.name?'#908984':'#9e9d96');
    ctx.lineCap='butt';line(w-.13,'#aeaaa1',[.45,.045]);
    for(const v of [-1,1])line(.09,'#756e67',[],v*(w*.5-.27));
  }else if(phase===2&&!foot){
    if(paved){
      line(w+.54,'#ddd9ca');line(w+.27,'#68696b');line(w+.12,'#56585b');
    }else{
      line(w+.48,'#d2cfc3');line(w+.31,'#75767a');line(w+.12,'#918e89');
    }
    line(w,road.type==='service'?'#656467':w>=6?'#52555a':'#626164');
    line(w-.46,w>=6?'#585a5e':'#69686a');
  }else if(phase===3&&!foot){
    ctx.lineCap='butt';
    for(let s of [-1,1]){
      const dx=s*(w*.5-.32);
      line(.12,w>4?'#d9d6c8':'#a5a099',[],dx);
      if(w>=6)line(.41,'rgba(34,34,40,.085)',[],s*(w*.25));
      line(.19,'#414548',[.52,8.55],dx+s*.2);
    }
    if(great){line(.135,'#ede9de',[3.8,3.8]);if(w>=10){for(let s of [-1,1])line(.12,'#d3d1cd',[3.8,3.8],s*w*.25);}}
    else if(w>=6)line(.12,'#dca058');
  }
}

function roadFurniture(ctx,r,bb,points) {
  if(WALK.test(r.type))return;
  const w=r.width||4;
  for(let j=1;j<r.points.length;j++){
    const [x,z]=r.points[j-1],[x2,z2]=r.points[j];
    if(Math.min(x,x2)>bb.maxX+12||Math.max(x,x2)<bb.minX-12||Math.min(z,z2)>bb.maxZ+12||Math.max(z,z2)<bb.minZ-12)continue;
    const d=Math.hypot(x2-x,z2-z);if(d<8)continue;
    ctx.save();ctx.translate(x,z);ctx.rotate(Math.atan2(z2-z,x2-x));ctx.setLineDash([]);
    if(w>=6&&d>=14)for(const [end,pt] of [[0,r.points[j-1]],[d,r.points[j]]]){
      if(!points.has(pt.join(',')))continue;
      ctx.save();if(end){ctx.translate(end,0);ctx.rotate(Math.PI);}
      ctx.fillStyle='rgba(238,236,225,.9)';
      for(let i=-w*.5+.42;i<w*.5-.36;i+=.82)ctx.fillRect(4.9,i,3.06,.405);
      ctx.fillRect(8.82,-w*.5+.31,.32,w*.46);ctx.restore();
    }
    for(let u=10;u<d-3;u+=17.5){
      ctx.save();ctx.translate(u,w*.29);
      for(const [radius,color] of [[.38,'#777775'],[.341,'#343638'],[.264,'#515051'],[.115,'#373839']]){
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
    if(w>=6&&d>=28){
      ctx.save();ctx.translate(d*.5,-w*.25);
      ctx.fillStyle='#d8d5cf';ctx.fillRect(-1.7,-.12,2.7,.24);ctx.beginPath();
      ctx.moveTo(.4,-.54);ctx.lineTo(1.85,0);ctx.lineTo(.4,.54);ctx.fill();ctx.restore();
    }
    ctx.restore();
  }
}
function nearTile(r,bb,dist=15){return r.minX<bb.maxX+dist&&r.maxX>bb.minX-dist&&r.minZ<bb.maxZ+dist&&r.maxZ>bb.minZ-dist;}

// Detailed road tiles have a light-spill atlas. The simpler outer ring
// has none, so its shader is a distinct program. Queue it together with
// the first block, before the optional room probes can occupy the compiler.
const outerMaterial=new THREE.MeshStandardMaterial({map:new THREE.Texture()});
outerMaterial.onBeforeCompile=groundShader;
export function primeStreet(renderer,scene,camera,root){
  if(!renderer.extensions.has('KHR_parallel_shader_compile'))return;
  const probe=new THREE.Mesh(meshUnit,outerMaterial);
  renderer.compileAsync(probe,camera,scene).catch(()=>{});
  renderer.compileAsync(root,camera,scene).catch(()=>{});
}
function* pavement(bb,allRoads,buildings,intersections,size,outerPlan) {
  const roads=allRoads.filter(r=>nearTile(r,bb)).sort((a,b)=>a.width-b.width||a.id-b.id);
  const c=document.createElement('canvas');c.width=c.height=size;
  const ctx=c.getContext('2d',{alpha:false}),k=size/80;
 ctx.fillStyle=outerPlan?.district?.fill??'#a39f98';ctx.fillRect(0,0,size,size);
 ctx.setTransform(k,0,0,k,(2-bb.minX)*k,(2-bb.minZ)*k);
 if(outerPlan&&!outerPlan.legacy&&!outerPlan.stadium){
   const x=bb.minX,z=bb.minZ, zone=outerPlan.district, place=outerPlan.court;
   if(place!==null){
    const left=x+(place%2?44:9),back=z+(place>=2?44:9);
    ctx.fillStyle=zone.court;ctx.fillRect(left,back,23,23);
    ctx.strokeStyle='#dbd4b3';ctx.lineWidth=.12;ctx.strokeRect(left+.7,back+.7,21.6,21.6);
    ctx.beginPath();ctx.moveTo(left+.2,back+11);ctx.lineTo(left+23,back+11);
    ctx.moveTo(left+11,back+.2);ctx.lineTo(left+11,back+23);ctx.stroke();
   }
   for(const k of [8,68]){
    ctx.strokeStyle='#dbd5bf29';ctx.lineWidth=.08;ctx.strokeRect(x+k,z+8,1,60);
   }
 }
 paintGardens(ctx,bb);yield;
  for(let phase=0;phase<4;phase++)for(const r of roads){paintRoad(ctx,r,phase);yield;}
  for(const r of roads){roadFurniture(ctx,r,bb,intersections);yield;}
  paintStation(ctx,bb);
  paintPrecinct(ctx,bb);
  // A narrow occlusion band at the wall/ground contact is visible in cloudy light
  // and in the no-shadow mobile tier. No overlapping, coplanar road strips.
  ctx.setLineDash([]);
  for(const b of buildings){
    if(!nearTile(b,bb,4))continue;
    yield;
    const p=b.points;ctx.beginPath();
    ctx.moveTo(...p[0]);for(let i=1;i<p.length;i++)ctx.lineTo(...p[i]);ctx.closePath();
    for(const [w,a] of [[2.5,.08],[1.4,.1],[.78,.13],[.35,.19],[.15,.28]]){
      ctx.lineWidth=w;ctx.strokeStyle='rgba(19,18,24,'+a+')';ctx.stroke();
    }
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  map.offset.set(.025,.025);map.repeat.set(.95,.95);
  const m=new THREE.MeshStandardMaterial({map,roughness:.93,metalness:.045});m.onBeforeCompile=groundShader;
  const tile=new THREE.Mesh(new THREE.PlaneGeometry(76,76),m);tile.rotation.x=-Math.PI/2;
  tile.position.set(bb.minX+38,.015,bb.minZ+38);tile.receiveShadow=true;tile.layers.set(1);
  tile.userData.dynamic=true;tile.userData.ownedGeometry=true;tile.userData.ownedSurface=true;
  return {tile,ctx};
}

function addSignal(root,x,z,yaw) {
  const f=new THREE.Group();f.position.set(x,.015,z);f.rotation.y=yaw;
  function bar(mat,x,y,z,sx,sy,sz){
    const m=new THREE.Mesh(meshUnit,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);
    m.castShadow=true;f.add(m);
  }
  bar(dim,0,2.5,0,.12,5,.12);bar(dim,0,4.8,1.05,.11,.12,2.12);
  bar(dim,0,4.55,1.6,.3,.45,1.12);
  bar(paint,0,2.4,0,.135,.64,.135);
  for(const side of [-1,1]){
    const m=new THREE.Mesh(bead,walk);m.position.set(side*.153,4.54,1.6+side*.35);f.add(m);
    for(let i=0;i<2;i++){
      const l=new THREE.Mesh(bead,dim);l.position.set(side*.153,4.54,1.6-i*side*.35);f.add(l);
    }
  }
  bar(dim,0,2.77,.35,.28,.54,.29);
  bar(dim,0,2.795,.1325,.096,.09,.18);
  const red=new THREE.Mesh(bead,stop);red.position.set(0,2.84,.485);f.add(red);
  root.add(f);
}
function wire(root,a,b){
  for(const d of [-.38,0,.38]){
    const curve=new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x+d,7.7,a.z),new THREE.Vector3((a.x+b.x)/2+d,6.55,(a.z+b.z)/2),new THREE.Vector3(b.x+d,7.7,b.z));
    const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,8,.016,3,false),matWire);
    mesh.userData.ownedGeometry=true;root.add(mesh);
  }
}
export function junctionSet(roads) {
  const counts=new Map(),junctions=new Set();
  for(const r of roads){
    if(WALK.test(r.type)||r.width<4)continue;
    for(const p of r.points){
      const k=p.join(',');
      if(!counts.has(k))counts.set(k,new Set());
      counts.get(k).add(r.name||r.id);
      if(counts.get(k).size>1)junctions.add(k);
    }
  }
  return junctions;
}

export function* buildStreets({root,bb,roads,buildings,intersections,clear,extras,level,spawn,outerPlan,bicycles,bikeTaken=()=>false}) {
 const {tile,ctx}=yield* pavement(bb,roads,buildings,intersections,level?1024:512,outerPlan);
  root.add(tile);
  buildRails(root,bb,level,(x,z,r)=>clear(x,z,r)&&!isReserved(x,z,r)&&
    !buildings.some(b=>b.entry&&Math.hypot(x-b.entry.x,z-b.entry.z)<2.1)&&
    !roads.some(d=>d.width>=3.5&&d.points.some((a,i)=>i&&roadPoint(x,z,d.points[i-1],a)<d.width*.46+r)),extras);
  yield;
  if(!level){
    gardenProps({root,ctx,bb,roads,level,extras,roadPoint,
      clear:(x,z,r)=>!isReserved(x,z,r)&&!isPrecinct(x,z)&&!railNearby(x,z,2)&&clear(x,z,r+.17)});
    return;
  }
  const c=document.createElement('canvas');c.width=c.height=256;
  const l=c.getContext('2d');l.fillStyle='#000';l.fillRect(0,0,256,256);
  l.setTransform(3.2,0,0,3.2,(2-bb.minX)*3.2,(2-bb.minZ)*3.2);
  l.globalCompositeOperation='lighter';
  const glow=(x,z,r,color,a)=>{
    const g=l.createRadialGradient(x,z,0,x,z,r);
    g.addColorStop(0,'rgba('+color+','+a+')');g.addColorStop(.42,'rgba('+color+','+(a*.51)+')');
    g.addColorStop(1,'rgba('+color+',0)');l.fillStyle=g;l.fillRect(x-r,z-r,2*r,2*r);
  };
  for(const b of buildings)if(nearTile(b,bb,6)){
    yield;
    const hues=['244,142,74','255,197,124','231,222,173','154,188,223','249,153,98','225,174,151','141,194,228','219,119,81'];
    if(b.entry)glow(b.entry.doorX,b.entry.doorZ,4.8,hues[b.seed%8],.65);
    for(let i=0;i<b.points.length;i++){
      const a=b.points[i],u=b.points[(i+1)%b.points.length],d=Math.hypot(u[0]-a[0],u[1]-a[1]);
      if(d<4)continue;
      const n=Math.min(12,Math.round(d/6));
      for(let j=0;j<n;j++){
        const t=(j+.5)/n;
        glow(a[0]+(u[0]-a[0])*t,a[1]+(u[1]-a[1])*t,5.9,hues[(b.seed+j+i)%8],.41);
      }
    }
  }
  yield;
  addLandmarks(root,bb,roads,extras,glow);
  yield;
  buildPrecinct(root,bb,extras,glow,clear);
  const spill=new THREE.CanvasTexture(c);spill.colorSpace=THREE.SRGBColorSpace;
  spill.offset.set(.025,.025);spill.repeat.set(.95,.95);tile.material.emissiveMap=spill;
  const recent=[],poles=[],junctions=[];
  const visible=roads.filter(r=>nearTile(r,bb,5));
  const isClear=(x,z,radius,road)=>{
    if(x<bb.minX+.55||x>bb.maxX-.55||z<bb.minZ+.55||z>bb.maxZ-.55||Math.hypot(x-spawn.x,z-spawn.z)<2.3)return false;
    if(recent.some(q=>Math.hypot(x-q.x,z-q.z)<2.45)||extras.some(q=>x>q.minX-1&&x<q.maxX+1&&z>q.minZ-1&&z<q.maxZ+1))return false;
    if(pondAt(x,z)||crossing(x,z,1.42)||stationArea(x,z)||nearBoarding(x,z,radius)||railNearby(x,z,1.21)||isPrecinct(x,z)||isReserved(x,z,radius)||!clear(x,z,radius+.14))return false;
    if(buildings.some(b=>b.entry&&Math.hypot(x-b.entry.x,z-b.entry.z)<1.58))return false;
    // Don't put street furniture in intersections or across footpaths.
    for(const other of visible){
      if(other===road||WALK.test(other.type)&&!other.name)continue;
      if(x<other.minX-8||x>other.maxX+8||z<other.minZ-8||z>other.maxZ+8)continue;
      for(let i=1;i<other.points.length;i++){
        if(roadPoint(x,z,other.points[i-1],other.points[i])<other.width*.44+radius)return false;
      }
    }
    return true;
  };
  const mark=(x,z,halfW,halfD,yaw,live=false,taken=false)=>{
    const hx=Math.abs(Math.cos(yaw))*halfW+Math.abs(Math.sin(yaw))*halfD,
      hz=Math.abs(Math.cos(yaw))*halfD+Math.abs(Math.sin(yaw))*halfW;
    const collider={minX:x-hx,maxX:x+hx,minZ:z-hz,maxZ:z+hz};
    if(!taken)extras.push(collider);
    recent.push({x,z});
    if(live||taken)return collider;
    ctx.save();ctx.translate(x,z);ctx.rotate(-yaw);
    const r=Math.max(.46,halfW+.45);ctx.scale(1,(halfD+.44)/r);
    const g=ctx.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,'rgba(14,15,20,.52)');
    g.addColorStop(1,'rgba(25,24,24,0)');ctx.fillStyle=g;ctx.fillRect(-r,-r,2*r,2*r);ctx.restore();
  };
  const put=(m,x,z,yaw,w,d,kind)=>{m.position.set(x,.015,z);m.rotation.y=yaw;root.add(m);mark(x,z,w,d,yaw);if(kind)extras[extras.length-1].visit={kind,x,z,yaw};};
  const parkBike=(x,z,yaw,seed=0)=>{
    const id='bicycle:'+Math.round(100*x)+':'+Math.round(100*z)+':'+seed;
    const taken=bikeTaken(id),collider=mark(x,z,.85,.24,yaw,true,taken);
    // The original street prop is the rideable object. After its purchase-free
    // first move the source no longer spawns, even if this chunk unloads.
    if(taken)return;
    const bike=streetBicycle(id,x,z,yaw);bike.collider=collider;bike.extras=extras;
    root.add(bike.object);bicycles.push(bike);
  };
  gardenProps({root,ctx,bb,roads:visible,level,clear:isClear,mark,extras,glow,roadPoint,roadSafe:isClear});
  yield;
  const rating=r=>r.name==='セントラルロード'?20:r.width;
  const bins=visible.slice().sort((a,b)=>rating(b)-rating(a)||(a.id-b.id));
  for(const road of bins){
    yield;
    const width=road.width,walkway=WALK.test(road.type);
    const boulevard=road.name==='セントラルロード';
    const major=width>=6||boulevard,alley=width<4;
    if(walkway&&!road.name)continue;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<3)continue;
      const tx=dx/len,tz=dz/len;
      const rng=rnd((road.id||400)*19+i*329);
      const n=Math.max(1,Math.floor(len/(major?10:alley?8:9)));
      for(let j=0;j<n;j++){
        for(let dir of [1,-1]){
          let phase=(j+.37+rng()*.21)/n;
          const nx=-tz*dir,nz=tx*dir,d=width/2+(walkway?.05:.54);
          const x=a[0]+dx*phase+nx*d,z=a[1]+dz*phase+nz*d;
          const yaw=Math.atan2(-nx,-nz),choice=boulevard?[.23,.94,.75,.34,.57,.82][(j+i+(dir+1))%6]:rng(),id=(rng()*10000)|0;
          if(recent.length>=13)break;
          if(greenAt(x,z)||!isClear(x,z,.28,road)||Math.hypot(x-spawn.x,z-spawn.z)<6.9)continue;
          const endNear=intersections.has(a.join(','))&&phase*len<10||intersections.has(b.join(','))&&(1-phase)*len<10;
          if(!boulevard&&major&&endNear&&junctions.every(p=>Math.hypot(x-p.x,z-p.z)>15)){
            addSignal(root,x,z,yaw);junctions.push({x,z});mark(x,z,.12,.12,yaw);
          }else if((major&&choice<.43)||road.name==='四季の路'){
            put(createTree(id),x,z,yaw,.185,.185,'tree');
          }else if(!walkway&&choice<.6&&poles.length<4){
            put(createUtilityPole(),x,z,yaw+Math.PI/2,.2,.2);
            for(const p of poles)if(p.road===road&&p.dir===dir&&!railNearby((x+p.x)*.5,(p.z+z)*.5,11)&&Math.hypot(p.x-x,p.z-z)<30){wire(root,p,{x,z});break;}
            poles.unshift({road,x,z,dir});
          }else if(!walkway&&choice<.79){put(createStreetLamp(),x,z,yaw,.15,.15,'lamp');glow(x-nx*1.35,z-nz*1.35,6.3,'236,230,202',.58);}
          else if(choice<.85&&isClear(x,z,.9,road))parkBike(x,z,yaw,id);
          else if(choice<.91&&isClear(x,z,1.08,road))put(createBench(!!level),x,z,yaw,.89,.27,'bench');
          else if(choice<.955&&isClear(x,z,.75,road)){put(createVendingMachine(id,!!level),x,z,yaw,.52,.39,'drink');glow(x-nx*.65,z-nz*.65,2,'174,219,243',.85);}
          else if(isClear(x,z,.67,road))put(createPlanter(),x,z,yaw,.58,.28,'flower');
        }
      }
    }
  }
  // A station loaner by the accessible approach, in addition to the
  // ordinary existing bicycles spread through the generated streets.
  const southExit={x:-299.6,z:519.64};
  if(southExit.x>bb.minX&&southExit.x<bb.maxX&&southExit.z>bb.minZ&&southExit.z<bb.maxZ&&
    clear(southExit.x,southExit.z,1.24)&&!extras.some(v=>southExit.x>v.minX-.94&&southExit.x<v.maxX+.94&&southExit.z>v.minZ-.94&&southExit.z<v.maxZ+.94))
    parkBike(southExit.x,southExit.z,Math.PI);
}
