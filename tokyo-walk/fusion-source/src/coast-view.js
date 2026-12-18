import * as THREE from 'three';
import {COAST,shoreline,coastGround,coastState,coastStep} from 'city/coast-core';

const tones={
 afternoon:[0x408cbb,0x76c2b9,0xfaf0d4,1.15,[-.4,.68,.38]],
 golden:[0x6789a9,0xa0b5a0,0xffbd7d,1.13,[-.26,.32,.75]],
 blue:[0x384e77,0x5c7891,0xbcccef,.62,[-.4,.42,.44]],
 night:[0x142747,0x263c54,0xbdc7e2,.34,[.37,.47,-.38]],
 rain:[0x46576b,0x648181,0xbbc7d2,.44,[.37,.48,-.4]],
};
const vertex=`
varying vec3 local;
varying vec3 world;
void main(){
  local=position;world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const waveShader=`
varying vec3 local; varying vec3 world;
uniform float t,glare,detail,wet;
uniform vec3 deep,shoal,light,sundir,haze;
float shore(float x){return 1.8*sin(.032*x)-.6*sin(.09*x+1.4);}
float hash(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=local.xz;
 float d=shore(p.x)-p.y;
 if(d<-.04)discard;
 vec3 eye=cameraPosition-world;
 float far=length(eye);
 vec3 view=normalize(eye);
 float a=dot(p,vec2(.72,1.48))-t*1.28;
 float b=dot(p,vec2(-.79,2.16))-t*1.96;
 float c=dot(p,vec2(2.9,-2.05))+t*2.48;
 float w=cos(a)*.031+cos(b)*.022+cos(c)*.011;
 vec2 slopes=.031*vec2(.72,1.48)*cos(a)+.022*vec2(-.79,2.16)*cos(b)+.011*vec2(2.9,-2.05)*cos(c);
 if(detail>.5&&far<48.){
    vec2 r=p*vec2(13.,15.)+vec2(-4.,3.)*t;
    slopes+=vec2(sin(r.x+r.y),cos(r.x-r.y))*(.016+wet*.016)*(1.-smoothstep(42.,85.,far));
 }
 vec3 n=normalize(vec3(-slopes.x,1.,-slopes.y));
 float fresnel=.025+.76*pow(1.-max(0.,dot(view,n)),4.);
 float caustic=pow(max(0.,1.-abs(sin(p.x*2.2+sin(p.y*2.+t)*1.9)*cos(p.y*2.8-t*.82+p.x*.23))),5.);
 vec3 floorColor=vec3(.46,.37,.24)*(.87+.25*noise(p*1.42)+.22*caustic);
 vec3 through=mix(floorColor,shoal,smoothstep(-.25,8.4,d));
 through=mix(through,deep,smoothstep(4.4,59.,d));
 vec3 mirrored=mix(deep*.55,light*.68,.30+.45*max(0.,reflect(-view,n).y));
 vec3 col=mix(through,mirrored,fresnel);
 // Broad surface facets stay readable at swimming eye height. Use both
 // travel directions and fade small corrugations before they alias.
 float wakeA=sin(dot(p,vec2(1.51,2.08))-t*2.43+.72*sin(p.x*.91-p.y*.39));
 float wakeB=sin(dot(p,vec2(-1.89,1.04))-t*1.56+wakeA*.57);
 float facets=.61*wakeA+.39*wakeB;
 float distant=1.-smoothstep(20.,82.,far);
 float detailFade=1.-smoothstep(.27,1.55,length(fwidth(p)));
 float pattern=noise(p*vec2(.88,1.45)+vec2(t*.33,-t*.18));
 float cloud=sin(p.x*.14-p.y*.11+t*.24)*.033;
 col*=1.+max(.12,distant)*detailFade*(facets*.16+cloud);
 col+=light*(.027+.03*glare)*smoothstep(.37,.92,facets)*mix(.42,1.,pattern)*detailFade;
 if(detail>.5&&far<56.){
   float rip=sin(p.x*8.8+p.y*10.9-t*4.47+.88*sin(p.y*2.3))*
             sin(-p.x*10.+p.y*6.7+t*3.68);
   float filtered=1.-smoothstep(.095,.43,length(fwidth(p)));
   col+=light*glare*.108*filtered*distant*pow(max(rip,0.),9.)*(.21+.79*pattern);
 }
 float alignment=max(0.,dot(n,normalize(view+normalize(sundir))));
 col+=light*glare*(pow(alignment,26.)*.18+pow(alignment,165.)*.58)*(.72+.28*cos(c+a));
 float line=d-.79*sin(p.x*.178+t*.79)-.34*sin(p.x*.73-t*1.09)-.52*(noise(p*vec2(.42,.29)+vec2(0,t*.24))-.5);
 float cov=(1.-smoothstep(.04,.48,abs(line-.37)))*(.2+.8*noise(p*vec2(1.6,3.9)+vec2(t*.33,t*.81)));
 float wave=(1.-smoothstep(.022,.094,abs(sin(d*.76-t*1.43+sin(p.x*.08)*.83))))*(1.-smoothstep(2.,12.,d));
 col=mix(col,light*.91,clamp(cov*.74+wave*.46+w*.16,0.,.83));
 col=mix(col,haze,smoothstep(107.,470.,far)*.92);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const sandShader=`
varying vec3 local;varying vec3 world;
uniform float t,glare,detail,wet; uniform vec3 light,haze;
float hash(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=local.xz; float d=p.y-(1.8*sin(.032*p.x)-.6*sin(.09*p.x+1.4));
 float bands=.68+.18*noise(p*.32)+.12*noise(p*2.1);
 float grain=detail>.5?noise(p*23.)*.10:0.;
 float ripple=sin(p.y*12.+p.x*.7+noise(p*.6)*8.)*.014;
 float damp=1.-smoothstep(.22,6.8,d+sin(p.x*.19+t*.7)*.45);
 vec3 c=mix(vec3(.74,.58,.37),vec3(.38,.28,.17),clamp(damp*.80+wet*.25,0.,1.));
 c*=mix(vec3(.29,.35,.48),light,.72)*(.60+glare*.67)*(bands+grain+ripple);
 c=mix(c,haze,smoothstep(108.,470.,length(cameraPosition-world))*.90);
 gl_FragColor=vec4(c,1.);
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
function makeContactShadows(){
 const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{strength:{value:.28}},
  vertexShader:'varying vec2 tex; void main(){tex=uv;gl_Position=projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);}',
  fragmentShader:'varying vec2 tex; uniform float strength; void main(){float r=length(tex-.5);gl_FragColor=vec4(.09,.074,.037,(1.-smoothstep(.05,.47,r))*strength);}'});
 const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),material,32);
 mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 const helper=new THREE.Object3D();
 let i=0;
 return {mesh,reset(){i=0;},put(x,z,width,length){
   helper.position.set(x,coastGround(x,z)+.034,z);
   helper.rotation.set(-Math.PI/2,0,0);helper.scale.set(width,length,1);
   helper.updateMatrix();mesh.setMatrixAt(i++,helper.matrix);
 },finish(strength){mesh.count=i;mesh.instanceMatrix.needsUpdate=true;material.uniforms.strength.value=strength;}};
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
     const y=floor;shadows.put(x+.08,z+.16,.64,1.17);const swing=.23*Math.sin(2.7*stroke),bob=.028*Math.sin(5.4*stroke);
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
        bone([s*.077*scale,b(.945),0],knee,.056*scale,skin);
        bone(knee,[s*.109*scale,y+.066,s*swing],.037*scale,skin);
        ball(s*.108*scale,y+.035,s*swing+.046,.041*scale,.039*scale,.087*scale,skin);
     }
   }
 }
 pool.finish();
}
export class Beach {
 constructor(scene){this.scene=scene;this.group=null;this.active=false;this.elapsed=0;this.clock=0;this.last=-1;this.back=null;}
 build(){
    const g=new THREE.Group();
    const shades=makeContactShadows();this.shades=shades;g.add(shades.mesh);
    g.name='tokyo-beach';g.position.set(COAST.x,0,COAST.z);
    g.visible=false;
    const u={t:{value:0},glare:{value:1},detail:{value:1},wet:{value:0},deep:{value:c(0x408cbb)},shoal:{value:c(0x76c2b9)},light:{value:c(0xfff2dd)},sundir:{value:new THREE.Vector3(.5,.7,.4)},haze:{value:c(0xb9ccdf)}};
    const water=new THREE.PlaneGeometry(1300,790);
    water.rotateX(-Math.PI/2);water.translate(0,0,-389);
    const ground=new THREE.PlaneGeometry(168,48,84,36);
    ground.rotateX(-Math.PI/2);ground.translate(0,0,12);
    const pts=ground.getAttribute('position');
    for(let i=0;i<pts.count;i++){const x=pts.getX(i),z=pts.getZ(i);pts.setY(i,coastGround(x,z)-.015);}
    const mat=(fragmentShader)=>new THREE.ShaderMaterial({uniforms:u,vertexShader:vertex,fragmentShader,toneMapped:true});
    g.add(new THREE.Mesh(water,mat(waveShader)),new THREE.Mesh(ground,mat(sandShader)));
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
    g.add(pier);
    this.pool=bodyPool(g,14);
    this.people=Array.from({length:14},(_,i)=>({x:i<5?[-7,7,11,-14,17][i]:((i*29)%115)-58,z:i<8?5.4+i*1.12:-13-(i-8)*5,phase:i*2.39,speed:i<8?.052+(i%3)*.012:.056+(i%2)*.011,span:i<5?2.5+(i%3)*.75:7+i%5,scale:.92+(i%5)*.035,swim:i>=8}));
    this.group=g;this.u=u;this.scene.add(g);return g;
 }
 enter(state){if(this.active)return false;this.back={x:state.x,z:state.z,yaw:state.yaw,pitch:state.pitch};this.active=true;(this.group||this.build()).visible=true;state.x=COAST.x;state.z=COAST.z+16;state.yaw=0;state.pitch=-.055;state.overpassY=null;state.walk=0;return true;}
 leave(){if(!this.active)return;this.active=false;this.group.visible=false;return this.back;}
 move(state,dx,dz){const s=coastStep(state.x-COAST.x,state.z-COAST.z,dx,dz);state.x=COAST.x+s.x;state.z=COAST.z+s.z;return s;}
 status(state){return coastState(state.x-COAST.x,state.z-COAST.z);}
 update(dt,prefs,scene){
    if(!this.active)return;
    this.elapsed+=dt;this.u.t.value=this.elapsed;
    const tone=tones[prefs.time];
    if(this.last!==prefs.time){const [deep,shoal,light,glare,dir]=tone;
      this.u.deep.value.set(deep);this.u.shoal.value.set(shoal);this.u.light.value.set(light);
      this.u.glare.value=glare;this.u.sundir.value.set(...dir).normalize();
      this.u.wet.value=prefs.time==='rain'?1:0;this.last=prefs.time;
    }
    if(scene.fog)this.u.haze.value.copy(scene.fog.color);
    this.u.detail.value=prefs.quality==='low'?0:1;
    this.clock-=dt;
    if(this.clock<=0||this.lastLife!==prefs.life){
      this.clock=prefs.quality==='low'?.105:.06;
      this.shades.reset();
      for(const [x,z] of [[-10,11],[-7,7],[8,10],[11,13],[-18,10],[15,8],[23,12],[-4,5]])this.shades.put(x,z,1.09,1.91);
      for(const [x,z] of [[-9,9],[8,8],[-15,13],[15,12]])this.shades.put(x+.72,z+.56,2.48,2.61);
      paintPeople(this.pool,prefs.life?this.people.slice(0,prefs.quality==='low'?10:14):[],this.elapsed,this.shades);
      this.shades.finish(prefs.time==='afternoon'?.36:prefs.time==='golden'?.32:.16);
      this.lastLife=prefs.life;
    }
 }
}
