import * as THREE from 'three';
import * as facades from 'city/tokyo-buildings';
import { streetCondition } from 'city/tokyo-streets';

const styles={
  afternoon:{top:0x2265ae,horizon:0xc8e3ff,sun:0xffeed3,power:3.55,hemi:1.67,height:70,label:'晴 · 15:40',fog:0xc1d1e4,cloud:.54,cloudLight:0xe5f2ff,hemisphere:0xd5e7ff,bounce:0xb9a391,reflection:.32,exposure:.95,x:-41,z:38},
  golden:   {top:0x336691,horizon:0xffb570,sun:0xffba71,power:4.3,hemi:1.3,height:24,label:'薄霞 · 17:20',fog:0xdca480,cloud:.64,cloudLight:0xffb98d,hemisphere:0xd1dff8,bounce:0xa77e60,reflection:.26,exposure:1.0,x:-16,z:59},
  blue:     {top:0x192b65,horizon:0x969cbb,sun:0xabb8ff,power:.58,hemi:1.02,height:17,label:'暮色 · 18:30',fog:0x62718f,cloud:.48,cloudLight:0x8f89ac,hemisphere:0x9fadf3,bounce:0x8e807e,reflection:.16,exposure:1,x:-42,z:38},
  night:    {top:0x071129,horizon:0x374465,sun:0xc1d7ff,power:.18,hemi:.66,height:47,label:'夜晴 · 21:10',fog:0x232f46,cloud:.46,cloudLight:0x344663,hemisphere:0x909fcd,bounce:0x8e7b75,reflection:.075,exposure:1,x:35,z:-38},
  rain:     {top:0x182335,horizon:0x5d6c7d,sun:0xbdd3fa,power:.24,hemi:.97,height:48,label:'小雨 · 19:25',fog:0x485568,cloud:1.05,cloudLight:0x4b5562,hemisphere:0x97abd0,bounce:0x7c6e75,reflection:.19,exposure:1.07,x:35,z:-38}
};

const vertexShader=`
varying vec3 vDirection;
void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
// Shared between the visible sky and the shore shaders. Passing a constant
// false keeps the two smallest cloud octaves out of the water program.
export const skyRadianceGLSL=`
uniform vec3 top, horizon, cloudLight, sunDir, sunTint, ambientTint;
uniform float cloudCover, windTime, solar, disc;
uniform sampler2D turbulence;
vec3 skyRadiance(vec3 d, bool cloudDetail){
  vec3 sky=mix(horizon,top,pow(max(d.y,0.),.56));
  vec2 p=d.xz/(.09+max(.001,d.y))*.024;
  p.x+=windTime*.00009;
  float n=texture2D(turbulence,p).r*.62+texture2D(turbulence,p*2.35).r*.22;
  n+=cloudDetail?texture2D(turbulence,p*5.37).r*.114+texture2D(turbulence,p*11.7).r*.046:.08;
  float clouds=smoothstep(.56,.758,n+(cloudCover-.5)*.34)*smoothstep(.01,.32,d.y);
  return mix(sky,cloudLight*(.65+n*.49),clouds);
}
`;
const fragmentShader=`
varying vec3 vDirection;
${skyRadianceGLSL}
void main(){
  vec3 d=normalize(vDirection);
  vec3 sky=skyRadiance(d,true);
  float r=max(dot(d,sunDir),0.);
  sky+=sunTint*(disc*pow(r,3400.)*3.+solar*(pow(r,52.)*.32+pow(r,8.)*.1));
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function noise(){
  const bytes=new Uint8Array(128*128);let n=347517;
  for(let i=0;i<bytes.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;bytes[i]=n>>>24;}
  const tex=new THREE.DataTexture(bytes,128,128,THREE.RedFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;return tex;
}
function rainCurtain(){
  let seed=10091;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pos=[],shade=[];
  for(let i=0;i<1700;i++){
    const x=rand()*26-13,y=rand()*14,z=rand()*26-13;
    const d=.06+rand()*.14;
    pos.push(x,y,z,x-.016,y+d,z+.012);
    shade.push(.72,.8,.9,.53,.61,.7);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(shade,3));
  const u={value:0},m=new THREE.LineBasicMaterial({color:0xe3f0ff,vertexColors:true,transparent:true,opacity:.31,depthWrite:false});
  // Both ends must share the same drift band AND wrap altitude.
  // A short slanted streak can straddle two floor(x*3) bands.
  const starts=[];
  for(let i=0;i<pos.length;i+=6)starts.push(pos[i],pos[i+1],pos[i],pos[i+1]);
  g.setAttribute('rainStart',new THREE.Float32BufferAttribute(starts,2));
  const cover={value:new THREE.Vector4(0,0,0,0)};
  m.onBeforeCompile=shader=>{
    shader.uniforms.falling=u;shader.uniforms.courtCover=cover;
    shader.vertexShader='varying vec3 rainWorld;\n'+shader.vertexShader;
    shader.fragmentShader='varying vec3 rainWorld;\nuniform vec4 courtCover;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
     '#include <clipping_planes_fragment>\n if(courtCover.z>0. && rainWorld.y<10.8 && all(lessThan(abs(rainWorld.xz-courtCover.xy),courtCover.zw)))discard;');
    shader.vertexShader='attribute vec2 rainStart;\nuniform float falling;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      float descent=mod(falling+floor(rainStart.x*3.)*.02,14.);
      transformed.y=mod(rainStart.y-descent+14.,14.)-3.+(position.y-rainStart.y);
      transformed.x+=descent*.075;
      rainWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    `);
  };
  const rain=new THREE.LineSegments(g,m);rain.frustumCulled=false;rain.visible=false;
  return {rain,u,cover};
}
function skyProbe(renderer){
  // Reflected street silhouettes rather than a blank studio gradient.
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,0,256);
  for(const [p,t] of [[0,'#5982b7'],[.42,'#deedff'],[.51,'#faf5e3'],[.7,'#88796c'],[1,'#4a4846']])g.addColorStop(p,t);
  ctx.fillStyle=g;ctx.fillRect(0,0,512,256);
  for(let i=0;i<53;i++){
    const top=129-Math.floor(16+13*Math.sin(i*1.34)+25*Math.sin(i*.256));
    ctx.fillStyle=['#797776','#67737f','#b4b6b2'][i%3];ctx.fillRect(i*10,top,10,176-top);
    for(let j=0;j<4;j++){
      ctx.fillStyle=(i+j)%5?'#4a5967':'#fffedb';ctx.fillRect(i*10+1,top+2+j*6,7,4);
    }
    if(i%4===0){ctx.fillStyle='#fffddc';ctx.fillRect(i*10,141,2,14);}
  }
  const base=new THREE.CanvasTexture(c);base.mapping=THREE.EquirectangularReflectionMapping;
  base.colorSpace=THREE.SRGBColorSpace;
  const gen=new THREE.PMREMGenerator(renderer),rt=gen.fromEquirectangular(base);
  base.dispose();gen.dispose();return rt.texture;
}

export function createAtmosphere(scene,renderer,sun,hemi) {
  const uniforms={turbulence:{value:noise()},top:{value:new THREE.Color()},horizon:{value:new THREE.Color()},
    cloudLight:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3()},cloudCover:{value:.54},
    windTime:{value:0},solar:{value:1},disc:{value:1},
    sunTint:{value:new THREE.Color()},ambientTint:{value:new THREE.Color()}};
  const sky=new THREE.Mesh(new THREE.SphereGeometry(490,32,16),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms,vertexShader,fragmentShader
  }));
  sky.frustumCulled=false;sky.renderOrder=100;scene.add(sky);
  const {rain,u,cover}=rainCurtain();scene.add(rain);
  scene.environment=skyProbe(renderer);
  let style=styles.afternoon,clock='afternoon',seconds=0,anchorX=Infinity,anchorZ=Infinity,lastScene='',sceneKey='',isVenue=false,exposure=style.exposure,adaptExposure=false;
  renderer.shadowMap.autoUpdate=false;
  function sync(time,quality){
    style=styles[time]||styles.afternoon;clock=time;
    for(const field of ['top','horizon','cloudLight'])uniforms[field].value.set(style[field]);
    uniforms.cloudCover.value=style.cloud;uniforms.solar.value=style.power/3.55;
    uniforms.sunDir.value.set(style.x,style.height,style.z).normalize();
    uniforms.sunTint.value.set(style.sun);
    uniforms.ambientTint.value.set(style.hemisphere).multiplyScalar(style.hemi);
    // Overcast retains a soft lobe, never a clear disc.
    uniforms.disc.value=time==='rain'?0:time==='night'?.14:time==='blue'?.21:uniforms.solar.value;
    scene.fog=new THREE.Fog(style.fog,time==='rain'?19:time==='night'?49:75,quality==='low'?(time==='rain'?205:266):time==='rain'?226:351);
    facades.setFacadeTime?.(time==='rain'?'night':time);
    streetCondition(time);
    lastScene='';anchorX=Infinity;
    return style.label;
  }
  function update(camera,city,dt,quality){
    seconds+=dt;uniforms.windTime.value=seconds;
    // The court is a local shelter, not a City interior. Do not change nearby street lighting.
    const tile=city.chunks?.get?.('9,13');
    const screens=tile?.court&&tile.root.children.find(o=>o.userData.shelter);
    if(screens)screens.visible=clock==='rain';
    if(screens?.visible)cover.value.fromArray(screens.userData.shelter);
    else cover.value.set(0,0,0,0);
    const roof=cover.value,eye=camera.position;
    const sheltered=eye.y<10.8&&Math.abs(eye.x-roof.x)<roof.z&&Math.abs(eye.z-roof.y)<roof.w;
    rain.visible=clock==='rain'&&!city.active&&!city.deck&&!city.ride&&!sheltered;
    if(rain.visible){rain.position.copy(camera.position);u.value=(seconds*7.9)%14;}
    sky.position.copy(camera.position);
    const {x,z}=camera.position,indoor=!!city.active;
    const high=!!city.deck,altitude=city.deck?.height??0;
    sceneKey=clock+':'+quality+':'+altitude+':'+(indoor?city.active.id+':'+city.floor:'street');
    if(sceneKey!==lastScene){
      const wasVenue=isVenue;
      // City gives the live interior a synthetic inside-… id. The
      // unchanged source building id survives through the real doorway.
      const sourceId=indoor?city.insideSource?.id:null;
      isVenue=sourceId==='osm-138522542'||sourceId==='osm-137626339';
      adaptExposure=(isVenue||wasVenue)&&lastScene!=='';
      lastScene=sceneKey;
      sky.scale.setScalar(high?2.44:1);camera.far=high?1320:580;camera.updateProjectionMatrix();
      scene.fog.near=high?(clock==='rain'?80:175):(clock==='rain'?19:clock==='night'?49:75);
      // An in-world tall room is not a curated observation deck. Recover
      // middle-distance contrast on dry daylight views, but do not extend
      // the fog endpoint, camera far plane or the skyline occupancy ring.
      if(!high&&city.insidePhysical&&city.upperFrame&&(clock==='afternoon'||clock==='golden')){
        const level=THREE.MathUtils.clamp(((city.currentSurface?.feet??0)-55)/65,0,1);
        const reserve=quality==='low'?44:quality==='high'?94:82;
        scene.fog.near+=level*reserve*(clock==='golden'?.55:1);
      }
      scene.fog.far=high?(clock==='rain'?625:quality==='low'?798:1050):
        (quality==='low'?(clock==='rain'?205:266):clock==='rain'?226:351);
      sun.color.set(indoor?0xffe9c8:style.sun);sun.intensity=indoor?.48:style.power;
      hemi.color.set(indoor?0xfff6e6:style.hemisphere);hemi.groundColor.set(indoor?0xc1aa91:style.bounce);
      hemi.intensity=indoor?({afternoon:1.78,golden:1.67,blue:1.51,rain:1.41,night:1.32}[clock]??1.78):high?Math.max(style.hemi,1.42):style.hemi;
      scene.environmentIntensity=indoor?.25:style.reflection;
      exposure=indoor?(isVenue?(clock==='night'?.93:clock==='rain'?.96:.99):1):style.exposure;
      if(!adaptExposure)renderer.toneMappingExposure=exposure;
      renderer.shadowMap.needsUpdate=true;
      anchorX=Infinity;
    }
    if(adaptExposure){
      const value=renderer.toneMappingExposure;
      if(Math.abs(value-exposure)<.002){renderer.toneMappingExposure=exposure;adaptExposure=false;}
      else renderer.toneMappingExposure=THREE.MathUtils.damp(value,exposure,3.6,Math.max(0,dt));
    }
    if(Math.abs(x-anchorX)>6||Math.abs(z-anchorZ)>6){
      anchorX=Math.round(x/3)*3;anchorZ=Math.round(z/3)*3;
      sun.target.position.set(anchorX,altitude,anchorZ);
      sun.position.set(anchorX+style.x,altitude+style.height,anchorZ+style.z);
      renderer.shadowMap.needsUpdate=true;
    }
  }
  return {sync,update,skyUniforms:uniforms};
}
