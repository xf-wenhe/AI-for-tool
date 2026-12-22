import * as THREE from 'three';
import {COAST,shoreline,coastGround,coastState,coastStep,coastProfileGLSL} from 'city/coast-core';
import {skyRadianceGLSL} from 'city/tokyo-weather';
import {moistSandURI} from 'city/shore-scan';
import {createCoastMirrorScene} from 'city/coast-reflection';

const vertex=`
varying vec3 local;
varying vec3 world;
void main(){
  local=position;world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const shoreShaders=`
${coastProfileGLSL}
${skyRadianceGLSL}
varying vec3 local;
varying vec3 world;
uniform float t,detail,wet;
uniform vec3 haze;
// Reuse one deterministic tile already resident for the sky. Sample on a
// world metre scale, not as screen noise, so it does not stick to the camera.
float textureField(vec2 p){return texture2D(turbulence,p*.01953125).r;}
float fraction5(float x){float p=x*x;return p*p*x;}
vec3 beachLighting(vec3 n){
  return .235*ambientTint+sunTint*max(0.,dot(n,sunDir))*solar*.77;
}
`;
const waveShader=`
${shoreShaders}
// A low-cost, position-dependent proxy for the actual causeway and skyline
// on the shore. These coordinates describe the existing props below, not a
// scene render, screen-space reflection or a second render pass.
uniform sampler2D coastMirrorColor;
uniform mat4 coastMirrorProjection;
uniform float coastMirrorStrength;
float silhouette(vec3 ray,vec2 origin){
  if(ray.z>=-.035||ray.y<0.||ray.y>.13)return 0.;
  float bridgeT=(-247.-origin.y)/ray.z;
  vec2 crossAt=vec2(origin.x,0.)+ray.xy*bridgeT;
  float bridge=(1.-smoothstep(.40,.60,abs(crossAt.y-4.6)))*
    (1.-smoothstep(166.5,168.,abs(crossAt.x+6.)));
  float t0=(-262.-origin.y)/ray.z;
  float id=floor((origin.x+ray.x*t0+229.)/12.);
  float z=-270.+mod(id*83.,17.);
  float t1=(z-origin.y)/ray.z;
  float x=origin.x+ray.x*t1;
  float width=7.+mod(id,4.);
  float roof=1.85+mod(id*173.,21.)*.8;
  float mass=(1.-smoothstep(width*.43,width*.56,abs(x-(id*12.-223.))))*
    (1.-smoothstep(roof-.25,roof+.50,ray.y*t1))*step(0.,id)*step(id,32.);
  return max(mass,bridge)*(1.-smoothstep(420.,680.,min(t0,bridgeT)));
}
void main(){
 vec2 p=local.xz;
 float d=p.y-shore(p.x);
 float footprint=length(fwidth(p));
 if(d>.04)discard;
 float depth=max(0.,-seafloor(d));
 vec3 eye=cameraPosition-world;
 float distanceM=length(eye);
 vec3 view=eye/max(.01,distanceM);
 float a=dot(p,vec2(.72,1.48))-t*1.28;
 float b=dot(p,vec2(-.79,2.16))-t*1.96;
 float c=dot(p,vec2(2.9,-2.05))+t*2.48;
 // Filter the normal distribution before reflecting the sky. The projected
 // metre footprint grows very quickly at swimming height near the horizon.
 float broadBand=(1.-smoothstep(.19,1.20,footprint))*(1.-smoothstep(48.,155.,distanceM));
 vec2 slopes=(.036*vec2(.72,1.48)*cos(a)+.026*vec2(-.79,2.16)*cos(b))*broadBand;
 float rippleBand=1.-smoothstep(.055,.31,footprint);
 slopes+=.017*vec2(2.9,-2.05)*cos(c)*rippleBand;
 if(detail>.5){
   vec2 micro=p*vec2(13.,15.)+vec2(-4.,3.)*t;
   slopes+=vec2(sin(micro.x+micro.y),cos(micro.x-micro.y))*(.014+wet*.010)*
     rippleBand*(1.-smoothstep(14.,42.,distanceM));
 }
 vec3 n=normalize(vec3(-slopes.x,1.,-slopes.y));
 float facing=clamp(dot(view,n),0.,1.);
 vec3 ray=reflect(-view,n);
 // Model unresolved facets as part of the smooth mean. A rough facet
 // pointed back at the sea sees nearby sky-lit water, not black empty space.
 float meanFacing=clamp(mix(max(0.,view.y),facing,.48*broadBand),0.,1.);
 float fresnel=.0204+.9796*fraction5(1.-meanFacing);
 float escapes=smoothstep(-.18,.055,ray.y);
 ray=normalize(vec3(ray.x,max(0.,ray.y),ray.z));
 vec3 skyMirror=skyRadiance(ray,false)*(.82+.18*escapes);
 vec3 mirrored=skyMirror;
 if(detail>.5)mirrored=mix(mirrored,haze*.76,silhouette(ray,p)*.22*(.34+.66*broadBand));
 if(coastMirrorStrength>.001){
    vec4 projected=coastMirrorProjection*vec4(world,1.);
    vec2 uv=projected.xy/max(.001,projected.w)*.5+.5;
    uv+=vec2(slopes.x,-slopes.y)*(.032+.008*wet);
    float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
    // Linear filtering blends colour*coverage in the transparent target.
    // Its empty pixels must keep this frame's own moving sky.
    if(projected.w>.05&&edge>.008){
       vec4 actual=texture2D(coastMirrorColor,uv);
       vec3 entitySky=skyMirror*(1.-actual.a)+actual.rgb;
       mirrored=mix(mirrored,entitySky,coastMirrorStrength*smoothstep(.008,.065,edge));
    }
 }
 vec3 bedLight=beachLighting(vec3(0.,1.,0.));
 // Approximate two-way light travel in water (metres), rather than fading
 // all bottoms by distance from the camera or by a flat shore colour ramp.
 float optical=depth*(1./max(.55,facing)+1./max(.44,sunDir.y));
 vec3 transmit=exp(-optical*vec3(.63,.25,.19));
 float caustic=1.-abs(sin(p.x*1.5+sin(p.y*1.3+t)*1.8)*cos(p.y*1.7-t*.82+p.x*.23));
 float bedGrain=textureField(p*3.1);
 vec3 bed=vec3(.43,.30,.17)*bedLight*(.86+.29*bedGrain+.10*pow(caustic,8.)*rippleBand*solar);
 vec3 scatter=vec3(.030,.105,.116)*(.64+.48*solar)+horizon*.032;
 vec3 col=mix(bed*transmit+scatter*(1.-transmit),mirrored,fresnel);
 float highlight=max(0.,dot(n,normalize(view+sunDir)));
 col+=escapes*sunTint*solar*(pow(highlight,36.)*.055+pow(highlight,155.)*.29);
 float foamNoise=textureField(p*vec2(2.2,5.8)+vec2(t*.3,t*.55));
 float sweep=-d-.64*sin(p.x*.165+t*.74)-.19*sin(p.x*.78-t*1.05)-.30*(foamNoise-.5);
 float aa=min(.16,footprint*.30);
 float wash=(1.-smoothstep(.045,.36+aa,abs(sweep-.24)))*smoothstep(0.,.13,-d+.045);
 float lace=smoothstep(.32,.74,foamNoise+.13*sin(4.*sweep-t*1.1));
 float breaker=(1.-smoothstep(.045,.105+aa,abs(sin(-d*.78-t*1.21+sin(p.x*.12)*.54))))*
    smoothstep(.20,.61,depth)*(1.-smoothstep(.58,1.22,depth));
 float foam=clamp(wash*(.33+.64*lace)+breaker*lace*.34,0.,.88)*(1.-smoothstep(30.,68.,distanceM))*(1.-smoothstep(.13,.63,footprint));
 col=mix(col,vec3(.71,.76,.70)*bedLight+ambientTint*.10,foam);
 col=mix(col,mix(haze,horizon,.38),smoothstep(115.,515.,distanceM)*.95);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const sandShader=`
${shoreShaders}
uniform float microReady;
uniform sampler2D sandMicro;
void main(){
 vec2 p=local.xz;
 float d=p.y-shore(p.x);
 float footprint=length(fwidth(p));
 float attrition=textureField(p*1.6)-.5;
 float damp=1.-smoothstep(.10,5.8,d+sin(p.x*.19+t*.7)*.36+attrition*.89);
 damp=max(damp,wet*.41);
 float grain=.69+.23*textureField(p*.23)+.17*textureField(p*2.1);
 if(detail>.5)grain+=.12*(textureField(p*18.)-.5)*(1.-smoothstep(.018,.12,footprint));
 float viewMetres=length(cameraPosition-world);
 float microRough=.9;
 if(detail>.5&&microReady>.002){
    // Relative linear luminance and roughness of damp grains only. Keep the
    // height channel out of geometry/physics and keep the separate water film.
    float blend=microReady*smoothstep(.22,.79,damp)*(1.-smoothstep(.025,.145,footprint))*
      (1.-smoothstep(7.,21.,viewMetres));
    vec2 uv=p/2.04;
    vec2 gradX=dFdx(uv),gradY=dFdy(uv);
    if(blend>.002){
       vec2 scan=texture2DGradEXT(sandMicro,uv,gradX,gradY).rg;
       grain*=1.+(scan.x-.5)*blend*.52;
       microRough=mix(.9,scan.y,blend);
    }
 }
 vec3 n=normalize(vec3(0.,1.,-(shore_dry+2.*shore_dune*max(0.,d))));
 vec3 view=normalize(cameraPosition-world);
 vec3 sand=mix(vec3(.53,.385,.223),vec3(.28,.187,.101),damp);
 // Storms still scatter a broad cool sky onto the navigable foreshore.
 // The existing direct term alone put this strip near black at swimming
 // height. Restore a bounded, diffuse bounce on sand only; never brighten
 // the water, restyle the weather, or touch navigation/UI contrast.
 float foreshore=smoothstep(-.14,1.4,d)*(1.-smoothstep(17.,35.,d));
 vec3 rainFill=ambientTint*(wet*foreshore*(.383+.077*damp));
 vec3 col=sand*(beachLighting(n)+rainFill)*grain;
 // Moist grains broaden the grazing light. No perfect mirror on dry sand.
 float ndotl=max(0.,dot(n,sunDir)),grazing=1.-max(0.,dot(n,view));
 float sheen=pow(max(0.,dot(n,normalize(view+sunDir))),20.+(.9-microRough)*15.);
 col+=damp*(sunTint*solar*sheen*ndotl*.065+horizon*fraction5(grazing)*.054);
 col=mix(col,haze,smoothstep(108.,470.,viewMetres)*.90);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const muted=[0x873b42,0x28696b,0x283748,0xddb797,0x668897,0xc15f46,0x56485f,0x43545b];
const skintones=[0xd5a17f,0x9d6147,0xb97853,0xf1c39f,0xb88662,0x764636];
const paletteHair=[0x211b19,0x39251c,0x653d2c,0x151719,0x3b3027];
const c=v=>new THREE.Color(v);
function bodyPool(parent,cap){
 const geomSphere=new THREE.SphereGeometry(1,10,8);
 const geomCapsule=new THREE.CapsuleGeometry(.35,.70,4,8);
 const material=new THREE.MeshStandardMaterial({roughness:.84,metalness:0});
 const ball=new THREE.InstancedMesh(geomSphere,material,cap*11);
 const limb=new THREE.InstancedMesh(geomCapsule,material,cap*9);
 for(const ob of [ball,limb]){ob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);ob.count=0;ob.frustumCulled=false;parent.add(ob);}
 const ob=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),direction=new THREE.Vector3();
 const color=new THREE.Color();
 const write=(batch,index,hue)=>{
  batch.setMatrixAt(index,ob.matrix);
  batch.setColorAt(index,color.set(hue));
 };
 let i=0,j=0;
 return {
   restart(){i=j=0;},
   ellip(x,y,z,sx,sy,sz,yaw,hue){
     ob.position.set(x,y,z);ob.rotation.set(0,yaw,0);ob.scale.set(sx,sy,sz);ob.updateMatrix();
     write(ball,i++,hue);
   },
   bone(a,b,r,hue){
     direction.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);const len=direction.length();
     ob.position.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
     ob.quaternion.setFromUnitVectors(up,direction.normalize());
     ob.scale.set(r/.35,len/1.4,r/.35);ob.updateMatrix();
     write(limb,j++,hue);
   },
   finish(){
    ball.count=i;limb.count=j;
    for(const mesh of [ball,limb]){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
   },
 };
}
// Beach shadow proxies keep the low GPU cost of one instanced pass. They
// conform to the same sandy slope as movement, with contact rather than
// projective shadows after dark or below a thick rain cloud.
function makeContactShadows(sky){
 const alpha=new THREE.InstancedBufferAttribute(new Float32Array(64),1).setUsage(THREE.DynamicDrawUsage);
 const geom=new THREE.PlaneGeometry(1,1,4,4);geom.setAttribute('shadowAlpha',alpha);
 const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,
   vertexShader:`
    ${coastProfileGLSL}
    varying vec2 tex;
    varying float opacity;
    attribute float shadowAlpha;
    void main(){
      tex=uv;opacity=shadowAlpha;
      vec4 ground=instanceMatrix*vec4(position,1.);
      float d=ground.z-shore(ground.x);
      ground.y=shore_dry*d+shore_dune*d*d+.022;
      if(d<0.)ground.y=seafloor(d)+.022;
      gl_Position=projectionMatrix * modelViewMatrix * ground;
    }`,
   fragmentShader:`
    varying vec2 tex;
    varying float opacity;
    void main(){
      float r=length(tex-.5);
      gl_FragColor=vec4(.021,.026,.029,(1.-smoothstep(.07,.495,r))*opacity);
      #include <colorspace_fragment>
    }`});
 const mesh=new THREE.InstancedMesh(geom,material,alpha.count);
 mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 const helper=new THREE.Object3D();
 let i=0;
 function put(x,z,width,length,strength,yaw=0){
   if(i>=alpha.count)return;
   helper.position.set(x,0,z);
   helper.rotation.set(-Math.PI/2,0,yaw);helper.scale.set(width,length,1);
   helper.updateMatrix();mesh.setMatrixAt(i,helper.matrix);alpha.setX(i,strength);i++;
 }
 return {mesh,reset(){i=0;},put,cast(x,z,height,width,strength){
   const d=sky.sunDir.value;
   const activity=Math.min(1,Math.max(0,(sky.solar.value-.22)/.80));
   if(activity<=0||strength<=0)return;
   const reach=height/Math.max(d.y,.27);
   const xa=-d.x*reach,za=-d.z*reach;
   put(x+xa*.44,z+za*.44,width,width*.92+Math.hypot(xa,za),strength*activity,Math.atan2(-xa,-za));
 },finish(){
    mesh.count=i;mesh.instanceMatrix.needsUpdate=true;alpha.needsUpdate=true;
 }};
}

function shoreLamps(parent){
 const rail=new THREE.BoxGeometry(.105,.075,.145);
 const lens=new THREE.MeshBasicMaterial({color:0x564d39});
 const rows=new THREE.InstancedMesh(rail,lens,96);
 const pose=new THREE.Object3D();
 let count=0;
 const point=(x,y,z)=>{
   pose.position.set(x,y,z);pose.updateMatrix();rows.setMatrixAt(count++,pose.matrix);
 };
 // Low deck guides, on the wooden approach edges and on the existing rail
 // of the distant causeway. Their location is the real visual prop geometry.
 for(let i=0;i<17;i++)for(const z of [20.23,23.77]){
   const x=-10+i*1.25;point(x,coastGround(0,22)+.16,z);
 }
 for(let i=0;i<55;i++)point(-162+i*5.78,5.05,-245.58);
 rows.count=count;rows.instanceMatrix.needsUpdate=true;
 rows.name='bay boardwalk and causeway markers';parent.add(rows);
 const started=new THREE.Color(0x423a2c),warm=new THREE.Color(0xffbf68);
 return {mesh:rows,paint:strength=>lens.color.copy(started).lerp(warm,strength)};
}
function paintPeople(pool,people,t,shadows){
 pool.restart();
 for(const [index,n] of people.entries()){
   const stroke=1.7*t+n.phase;
   const x=n.x+n.span*Math.sin(t*n.speed+n.phase);
   const direction=Math.cos(t*n.speed+n.phase)>=0?1:-1;
   const z=n.z+2.1*Math.sin(t*n.speed*.5+n.phase*.6);
   const yaw=direction*Math.PI*.5+(n.swim?0:.19*Math.cos(stroke));
   const floor=coastGround(x,z);
   const skin=skintones[index%skintones.length],suit=muted[index%muted.length];
   const hair=paletteHair[index%paletteHair.length];
   const ca=Math.cos(yaw),si=Math.sin(yaw);
   const local=(a,b,d)=>[x+a*ca+d*si,b,z-a*si+d*ca];
   const ball=(a,b,d,sx,sy,sz,col)=>pool.ellip(...local(a,b,d),sx,sy,sz,yaw,col);
   const bone=(a,b,w,col)=>pool.bone(local(...a),local(...b),w,col);
   const scale=n.scale;
   if(n.swim){
     const level=.04+.017*Math.sin(stroke),kick=Math.sin(4*stroke);
     ball(0,level+.15,.38,.099*scale,.121*scale,.106*scale,skin);
     ball(0,level+.23,.35,.102*scale,.069*scale,.107*scale,hair);
     ball(0,level-.04,.04,.178*scale,.077*scale,.36*scale,skin);
     ball(0,level+.008,.12,.178*scale,.05*scale,.095*scale,suit);
     ball(0,level-.034,-.22,.158*scale,.072*scale,.133*scale,suit);
     for(const s of [-1,1]){
        const ph=stroke+(s>0?Math.PI:0),lift= Math.max(0,Math.sin(ph))*.21;
        const elbow=[s*.263,level+lift,.01+.32*Math.cos(ph)];
        bone([s*.14,level+.01,.16],elbow,.042*scale,skin);
        bone(elbow,[s*.289,level+lift*.41,.13+.49*Math.cos(ph)],.034*scale,skin);
        bone([s*.083,level-.08,-.21],[s*.114,level-.07+s*.035*kick,-.68],.046*scale,skin);
     }
   }else{
     const y=floor;
     shadows.cast(x,z,.87*scale,.58*scale,.22);
     const swing=.23*Math.sin(2.7*stroke),bob=.028*Math.sin(5.4*stroke);
     const b=v=>y+scale*v+bob;
     ball(0,b(1.57),0,.094*scale,.125*scale,.10*scale,skin);
     ball(0,b(1.645),-.025,.104*scale,.074*scale,.113*scale,hair);
     ball(0,b(1.32),0,.164*scale,.193*scale,.089*scale,skin);
     ball(0,b(1.34),.025,.167*scale,.051*scale,.077*scale,suit);
     ball(0,b(1.025),0,.146*scale,.133*scale,.096*scale,skin);
     ball(0,b(.96),0,.153*scale,.073*scale,.102*scale,suit);
     for(const s of [-1,1]){
        const el=[s*.238*scale,b(1.13),s*.62*swing];
        bone([s*.14*scale,b(1.36),0],el,.045*scale,skin);
        bone(el,[s*.22*scale,b(.95),s*swing],.035*scale,skin);
        const knee=[s*.084*scale,b(.52),s*.61*swing];
        const stamp=local(s*.108*scale,y+.035,s*swing+.046);
        shadows.put(stamp[0],stamp[2],.21*scale,.30*scale,.27,-yaw);
        bone([s*.077*scale,b(.945),0],knee,.056*scale,skin);
        bone(knee,[s*.109*scale,y+.066,s*swing],.037*scale,skin);
        ball(s*.108*scale,y+.035,s*swing+.046,.041*scale,.039*scale,.087*scale,skin);
     }
   }
 }
 pool.finish();
}
export function releaseWaterMesh(water){
  try{water.mesh.geometry.dispose();}finally{water.mesh.material.dispose();}
}
export class Beach {
 constructor(scene,skyUniforms,mirrorUniforms){this.scene=scene;this.mirrorUniforms=mirrorUniforms;this.skyUniforms=skyUniforms;this.group=null;this.waterMesh=null;this.active=false;this.elapsed=0;this.clock=0;this.back=null;this.scan=null;}
 prepareWater(){
    const u={...this.skyUniforms,...this.mirrorUniforms,t:{value:0},detail:{value:1},wet:{value:0},microReady:{value:0},sandMicro:{value:this.skyUniforms.turbulence.value},haze:{value:c(0xb9ccdf)}};
    const water=new THREE.PlaneGeometry(1300,790);
    let material=null;
    try{
      water.rotateX(-Math.PI/2);water.translate(0,0,-389);
      material=new THREE.ShaderMaterial({uniforms:u,vertexShader:vertex,fragmentShader:waveShader,toneMapped:true});
      return {mesh:new THREE.Mesh(water,material),uniforms:u};
    }catch(error){
      try{water.dispose();}finally{material?.dispose();}
      throw error;
    }
 }
 build(water=null){
    let g=null;
    try{
      g=new THREE.Group();
      water??=this.prepareWater();
      return this.buildGroup(g,water);
    }catch(error){
      try{if(g?.parent===this.scene)this.scene.remove(g);}catch{/* preserve initial error */}
      try{if(water)releaseWaterMesh(water);}catch{/* preserve initial error */}
      throw error;
    }
 }
 buildGroup(g,water){
    const shades=makeContactShadows(this.skyUniforms);g.add(shades.mesh);
    g.name='tokyo-beach';g.position.set(COAST.x,0,COAST.z);
    g.visible=false;
    const u=water.uniforms;
    const ground=new THREE.PlaneGeometry(168,48,84,36);
    ground.rotateX(-Math.PI/2);ground.translate(0,0,12);
    const pts=ground.getAttribute('position');
    for(let i=0;i<pts.count;i++){const x=pts.getX(i),z=pts.getZ(i);pts.setY(i,coastGround(x,z)-.015);}
    const mat=(fragmentShader)=>new THREE.ShaderMaterial({uniforms:u,vertexShader:vertex,fragmentShader,toneMapped:true});
    g.add(water.mesh,new THREE.Mesh(ground,mat(sandShader)));
    const stageMat=new THREE.MeshStandardMaterial({color:0x906e50,roughness:.96});
    const paths=new THREE.Mesh(new THREE.BoxGeometry(21,.17,3.8),stageMat);
    paths.position.set(0,coastGround(0,22)+.07,22);g.add(paths);
    const poleG=new THREE.CylinderGeometry(.035,.036,2.12,8);
    const shadeG=new THREE.ConeGeometry(1.38,.32,10,1,true);
    for(const [i,x] of [-21,-13,15,23,37,-38].entries()){
      const z=24+((i*3)%5),y=coastGround(x,z);
      const pole=new THREE.Mesh(poleG,stageMat);pole.position.set(x,y+1.06,z);g.add(pole);
      const shade=new THREE.Mesh(shadeG,new THREE.MeshStandardMaterial({color:muted[i],side:THREE.DoubleSide,roughness:.92}));
      shade.position.set(x,y+2.06,z);g.add(shade);
    }
    const buoyG=new THREE.SphereGeometry(.21,10,8);
    const buoyM=new THREE.MeshStandardMaterial({color:0xf59a48,roughness:.42});
    const buoys=new THREE.InstancedMesh(buoyG,buoyM,16),pose=new THREE.Object3D();
    for(let i=0;i<16;i++){pose.position.set(-69+i*9.2,.08,-100);pose.scale.set(1,.44,1);pose.updateMatrix();buoys.setMatrixAt(i,pose.matrix);}
    g.add(buoys);
    const mirror=[];
    const canvasPal=[0xeec6a4,0xddd8a3,0x5d8c83,0x896576,0xf3d9a3,0x619aa1];
    const pad=new THREE.BoxGeometry(.98,.02,1.78),stripe=new THREE.BoxGeometry(.085,.024,1.78);
    const canvasMats=canvasPal.map(color=>new THREE.MeshStandardMaterial({color,roughness:1}));
    const frameMat=new THREE.MeshStandardMaterial({color:0x473d35,roughness:.84});
    const board=new THREE.BoxGeometry(1.02,.09,1.72);
    for(const [i,[x,z]] of [[-10,11],[-7,7],[8,10],[11,13],[-18,10],[15,8],[23,12],[-4,5]].entries()){
      const mat=new THREE.Mesh(i%3===0?board:pad,canvasMats[i%canvasMats.length]);
      mat.position.set(x,coastGround(x,z)+.034,z);mat.rotation.set(.025,i*.61,0);g.add(mat);
      if(i%3!==0){const line=new THREE.Mesh(stripe,canvasMats[(i+2)%canvasMats.length]);line.position.x=.28;mat.add(line);}
      else {
        const chair=new THREE.Mesh(new THREE.BoxGeometry(1.02,.06,.72),frameMat);
        chair.position.set(0,.23,.62);chair.rotation.x=-.62;mat.add(chair);
      }
    }
    for(const [i,[x,z]] of [[-9,9],[8,8],[-15,13],[15,12]].entries()){
      const y=coastGround(x,z);const pole=new THREE.Mesh(poleG,stageMat);pole.position.set(x,y+1.06,z);g.add(pole);
      const shade=new THREE.Mesh(shadeG,new THREE.MeshStandardMaterial({color:canvasPal[i],side:THREE.DoubleSide,roughness:.95}));
      shade.position.set(x,y+2.06,z);shade.rotation.z=i%2===0?.09:-.07;g.add(shade);
      const hem=new THREE.Mesh(new THREE.RingGeometry(1.13,1.36,10),new THREE.MeshStandardMaterial({color:canvasPal[(i+1)%canvasPal.length],side:THREE.DoubleSide,roughness:.91}));
      hem.rotation.x=-Math.PI/2;hem.position.y=-.155;shade.add(hem);
      if(i<2)mirror.push(pole,shade);
    }
    // Anonymous silhouettes beyond the swim area give the bay a scale cue, not a claim about Tokyo buildings.
    const harborHue=new THREE.MeshStandardMaterial({color:0x7e949b,roughness:.93});
    const skyline=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),harborHue,33);
    const transform=new THREE.Object3D();
    for(let i=0;i<33;i++){
      const px=i*12-223,py=2+(i*173%21)*.8,pz=-270+(i*83%17);
      transform.position.set(px,py*.5-.15,pz);transform.scale.set(7+i%4,py,9+i%9);transform.updateMatrix();skyline.setMatrixAt(i,transform.matrix);
    }
    g.add(skyline);
    const causeway=new THREE.Mesh(new THREE.BoxGeometry(335,.84,2.8),harborHue);
    causeway.position.set(-6,4.6,-247);g.add(causeway);
    const pier=new THREE.InstancedMesh(new THREE.BoxGeometry(.95,5.5,1.4),harborHue,9);
    for(let i=0;i<9;i++){transform.position.set(-160+i*40,2.0,-247);transform.scale.set(1,1,1);transform.updateMatrix();pier.setMatrixAt(i,transform.matrix);}
    g.add(pier);const lamps=shoreLamps(g);
    const mirrorSources=[...mirror,skyline,causeway,pier,lamps.mesh];
    const pool=bodyPool(g,14);
    const people=Array.from({length:14},(_,i)=>({x:i<5?[-7,7,11,-14,17][i]:((i*29)%115)-58,z:i<8?5.4+i*1.12:-13-(i-8)*5,phase:i*2.39,speed:i<8?.052+(i%3)*.012:.056+(i%2)*.011,span:i<5?2.5+(i%3)*.75:7+i%5,scale:.92+(i%5)*.035,swim:i>=8}));
    this.scene.add(g);this.group=g;this.waterMesh=water.mesh;this.u=u;this.shades=shades;this.pool=pool;this.people=people;
    this.paintLamps=lamps.paint;this.mirrorSources=mirrorSources;return g;
 }
 enter(state,water=null){
    if(water&&(this.active||this.group)){
      if(!this.group||water.mesh.parent!==this.group){try{releaseWaterMesh(water);}catch{/* optional resource */}}
      water=null;
    }
    if(this.active)return false;
    const group=this.group??this.build(water);
    this.back={x:state.x,z:state.z,yaw:state.yaw,pitch:state.pitch};
    this.active=true;group.visible=true;
    state.x=COAST.x;state.z=COAST.z+16;state.yaw=0;state.pitch=-.055;state.overpassY=null;state.walk=0;
    return true;
 }
 clearScan(){
    if(!this.scan)return;
    const scan=this.scan;this.scan=null;
    this.u.microReady.value=0;
    this.u.sandMicro.value=this.skyUniforms.turbulence.value;
    scan.texture?.dispose();
 }
 updateScan(dt,enabled){
    if(!enabled){this.clearScan();return;}
    if(!this.scan){
      const scan=this.scan={texture:null};
      // Non-blocking decode. An old completion cannot restore a texture after
      // losing high quality or leaving the beach.
      scan.texture=new THREE.TextureLoader().load(moistSandURI,tex=>{
        if(this.scan!==scan)return;
        tex.colorSpace=THREE.NoColorSpace;
        tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
        tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
        tex.generateMipmaps=true;
        this.u.sandMicro.value=tex;
      });
    }
    if(this.u.sandMicro.value===this.scan.texture)
      this.u.microReady.value=Math.min(1,this.u.microReady.value+Math.max(0,dt)/.34);
 }
 leave(){if(!this.active)return;this.active=false;this.group.visible=false;this.clearScan();return this.back;}
 mirrorView(sun,hemi){return this.mirrorViewCache??=(createCoastMirrorScene(this.mirrorSources,sun,hemi));}
 move(state,dx,dz){const s=coastStep(state.x-COAST.x,state.z-COAST.z,dx,dz);state.x=COAST.x+s.x;state.z=COAST.z+s.z;return s;}
 status(state){return coastState(state.x-COAST.x,state.z-COAST.z);}
 update(dt,prefs,scene){
    if(!this.active)return;
    this.elapsed+=dt;this.u.t.value=this.elapsed;
    this.u.wet.value=prefs.time==='rain'?1:0;
    if(scene.fog)this.u.haze.value.copy(scene.fog.color);
    this.u.detail.value=prefs.quality==='low'?0:1;
    this.updateScan(dt,prefs.quality==='high');
    this.clock-=dt;
    if(this.clock<=0||this.lastLife!==prefs.life){
      this.clock=prefs.quality==='low'?.105:.06;
      this.shades.reset();
      for(const [x,z] of [[-10,11],[-7,7],[8,10],[11,13],[-18,10],[15,8],[23,12],[-4,5]])
        this.shades.put(x,z,1.09,1.91,.21);
      for(const [i,x] of [-21,-13,15,23,37,-38].entries()){
        const z=24+((i*3)%5);
        this.shades.put(x,z,.28,.26,.33);
        this.shades.cast(x,z,2.07,2.57,.30);
      }
      for(const [x,z] of [[-9,9],[8,8],[-15,13],[15,12]]){
        this.shades.put(x,z,.34,.32,.33);
        this.shades.cast(x,z,2.04,2.45,.28);
      }
      paintPeople(this.pool,prefs.life?this.people.slice(0,prefs.quality==='low'?10:14):[],this.elapsed,this.shades);
      this.shades.finish();
      const lamps=prefs.time==='night'?1:prefs.time==='rain'?.79:prefs.time==='blue'?.65:prefs.time==='golden'?.12:0;
      this.paintLamps(lamps);
      this.lastLife=prefs.life;
    }
 }
}
