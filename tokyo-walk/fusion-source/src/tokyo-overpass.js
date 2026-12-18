// A playable, interpretive South Exit footbridge over both mapped carriageways
// of Koshu Kaido. Not a survey or a claim about a real bridge's layout.
import * as THREE from 'three';
import { bake } from 'city/world';
import { createPlanter } from 'city/props';

const X=-369, H=5.36, HALF=2.68, NX=479.8, N=491.05, S=521.7, SX=530.6, E=-306;
const R0=517.7, R1=S, RZ=(R0+R1)*.5, EX=X+HALF, CROSS_Z=503.4;
const EDGE=.285, Y0=.022, RISE=H-Y0;
export const OVERPASS_NAME='南口步行天桥';
export const OVERPASS_PLACES=[
 {name:'南口步行天桥',detail:'北楼梯 · 步行上桥',x:X,z:NX-3.55,yaw:Math.PI,pitch:.04},
 {name:'天桥 · 南侧',detail:'南楼梯 · 步行上桥',x:X,z:SX+1.55,yaw:0,pitch:.045},
 {name:'天桥 · 东侧',detail:'缓坡 · 无需走楼梯',x:E+3.8,z:RZ,yaw:Math.PI/2,pitch:.013},
 {name:'甲州街道桥下',detail:'地面街景 · 向西走过桥下',x:-349,z:CROSS_Z,yaw:Math.PI/2,pitch:.105},
];
const north={kind:'north',minX:X-HALF,maxX:EX,minZ:NX,maxZ:N,y:z=>Y0+(z-NX)/(N-NX)*RISE};
const deck={kind:'deck',minX:X-HALF,maxX:EX,minZ:N,maxZ:S,y:()=>H};
const south={kind:'south',minX:X-HALF,maxX:EX,minZ:S,maxZ:SX,y:z=>H-(z-S)/(SX-S)*RISE};
const ramp={kind:'ramp',minX:EX,maxX:E,minZ:R0,maxZ:R1,y:(z,x)=>H-(x-EX)/(E-EX)*RISE};
const surfaces=[deck,north,south,ramp];
const rect=(x,z,w,d)=>({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
const within=(x,z,b,pad=0)=>x>=b.minX-pad&&x<=b.maxX+pad&&z>=b.minZ-pad&&z<=b.maxZ+pad;
const piers=[
 {x:X-1.74,z:N+.22},{x:X+1.74,z:N+.22},
 {x:X-1.74,z:R0+.72},{x:X+1.74,z:R0+.72},
];
const rampPiers=[-350,-332,-316];
const gradeObjects=[
 ...piers.map(({x,z})=>rect(x,z,.92,.91)),
 ...rampPiers.map(x=>rect(x,RZ,.57,.64)),
 rect(X-3.02,NX-.65,.17,.17),rect(X+3.02,SX+.37,.17,.17),rect(E+.71,RZ+.81,.17,.17),
];
const bedA=rect(X-1.93,502.45,.87,3.72),bedB=rect(X-1.93,508.4,.87,2.2);
const rest=rect(X-1.96,505.86,.72,2.4);
const upperObjects=[bedA,bedB,rest];

const raw=(x,z)=>surfaces.find(s=>within(x,z,s));
export const overpassNear=(x,z,pad=0)=>x>=X-HALF-pad&&x<=E+pad&&z>=NX-pad&&z<=SX+pad;
const hits=(x,z,items)=>items.some(r=>{
 const dx=Math.max(r.minX-x,0,x-r.maxX),dz=Math.max(r.minZ-z,0,z-r.maxZ);
 return dx*dx+dz*dz<EDGE*EDGE;
});
// Query by a road vehicle's approximate envelope; this never treats the
// walkable upper deck as road. Clear under the main span, but not through
// concrete supports or the low half of a stair / accessible ramp.
export function overpassRoadClear(x,z,radius=1.05,cabHeight=2.22){
 if(!overpassNear(x,z,radius))return true;
 const square=radius*radius;
 const nearest=(b)=>[THREE.MathUtils.clamp(x,b.minX,b.maxX),THREE.MathUtils.clamp(z,b.minZ,b.maxZ)];
 for(const b of gradeObjects){
  const [nx,nz]=nearest(b);if((x-nx)**2+(z-nz)**2<square)return false;
 }
 for(const b of [north,south,ramp]){
  if(!within(x,z,b,radius))continue;
  const [nx,nz]=nearest(b);
  if((x-nx)**2+(z-nz)**2<square&&b.y(nz,nx)<cabHeight+.46)return false;
 }
 return true;
}
function mouth(x,z,pad=.14){
 return Math.abs(x-X)<HALF-EDGE&&(Math.abs(z-NX)<=pad||Math.abs(z-SX)<=pad)||
        Math.abs(z-RZ)<(R1-R0)*.5-EDGE&&Math.abs(x-E)<=pad;
}
function walkSurface(x,z){
 const s=raw(x,z);
 if(!s||hits(x,z,upperObjects))return null;
 if(mouth(x,z,EDGE))return s;
 // Check all four sides against the union: interior seams (including the
 // landing where the ramp forks) are open, not imaginary invisible railings.
 return raw(x-EDGE,z)&&raw(x+EDGE,z)&&raw(x,z-EDGE)&&raw(x,z+EDGE)?s:null;
}
export function overpassHeight(x,z){
 const s=walkSurface(x,z);return s?s.y(z,x):null;
}
export function overpassReserve(x,z,r){
 if(!overpassNear(x,z,r+1.4))return false;
 return Math.abs(z-CROSS_Z)<r+1.02&&x>X-10-r&&x<-346+r||within(x,z,north,r+1.4)||within(x,z,south,r+1.22)||within(x,z,ramp,r+.44)||
   gradeObjects.some(b=>within(x,z,b,r+.7));
}

// undefined = original street solver; false = physically blocked;
// finite height = continuous support by the same bridge, to be committed only
// after the caller confirms ordinary street obstacles at the grade transition.
export function overpassStep(x,z,nx,nz,height){
 if(height===null&&!overpassNear(nx,nz,EDGE))return undefined;
 const s=walkSurface(nx,nz),h=s?s.y(nz,nx):null;
 if(height!==null){
  if(h!==null&&Math.abs(h-height)<.17)return h;
  if(h===null&&height<.13&&mouth(x,z,.19)&&!raw(nx,nz))return undefined;
  return false;
 }
 if(h!==null&&h<.12&&mouth(x,z,.19))return h;
 if(hits(nx,nz,gradeObjects))return false;
 const surface=raw(nx,nz);
 // Walk or drive under the tall deck. Side entry into the head/shoulder
 // height portion of a stair or ramp doesn't tunnel through its steelwork.
 if(surface&&surface.y(nz,nx)<2.26)return false;
 if(!surface){
  for(const side of [north,south,ramp]){
   if(!within(nx,nz,side,EDGE))continue;
   const cx=THREE.MathUtils.clamp(nx,side.minX,side.maxX),cz=THREE.MathUtils.clamp(nz,side.minZ,side.maxZ);
   if(side.y(cz,cx)<2.26&&!mouth(nx,nz,EDGE+.08))return false;
  }
 }
 return undefined;
}
// A cyclist's front or back wheel can overhang the open eastern mouth.
// This does not widen the walkway footprint, lower a rail, or admit cars.
export function overpassBikeMouth(x,z,r=.31,lead=r+.1){
 return x>E-.68&&x<E+lead&&Math.abs(z-RZ)<(R1-R0)*.5-r;
}
export function overpassMaterialAt(x,z){
 return overpassNear(x,z,1.25)?(raw(x,z)?.kind??null):null;
}
export function paintOverpass(c,pos,k,range,full){
 const h=range*.5;
 if(pos.x+h<X-8||pos.x-h>E+8||pos.z+h<NX-8||pos.z-h>SX+8)return;
 c.save();
 c.strokeStyle='#356358';c.lineWidth=Math.max(2,3.55*k);
 c.lineJoin='round';c.lineCap='round';c.setLineDash([3.8*k,1.4*k]);
 c.beginPath();c.moveTo(X*k,NX*k);c.lineTo(X*k,SX*k);
 c.moveTo(X*k,RZ*k);c.lineTo(E*k,RZ*k);c.stroke();c.setLineDash([]);
 c.strokeStyle='#f8f1da';c.fillStyle='#2a5349';c.lineWidth=1.5;
 for(const p of OVERPASS_PLACES.slice(0,3)){
  c.beginPath();c.arc(p.x*k,p.z*k,Math.max(2,1.65*k),0,Math.PI*2);c.fill();c.stroke();
 }
 if(full){c.fillStyle='#254c3e';c.font='bold 15px "Microsoft YaHei",sans-serif';c.textAlign='center';
 c.fillText('南口天桥 · 人行', (X+13)*k,(N+5.5)*k);}
 c.restore();
}

const U=new THREE.BoxGeometry(), P=new THREE.PlaneGeometry();
const matt=(c,r=.86,metalness=.04)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness});
const chart=(line,cap,accent='#d6bd78')=>{
 const c=document.createElement('canvas');c.width=512;c.height=192;const ctx=c.getContext('2d');
 ctx.fillStyle='#203c39';ctx.fillRect(0,0,512,192);
 ctx.strokeStyle='#548279';ctx.strokeRect(12,12,488,168);
 ctx.fillStyle=accent;ctx.font='bold 25px "Segoe UI",sans-serif';ctx.fillText(cap,29,49);
 ctx.fillStyle='#f4f2e7';ctx.font='bold 47px "Microsoft YaHei", sans-serif';ctx.fillText(line,29,119);
 ctx.fillStyle='#c4d8cf';ctx.font='20px "Segoe UI",sans-serif';ctx.fillText('SHINJUKU   /   PEDESTRIAN TERRACE',29,157);
 const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
 return new THREE.MeshBasicMaterial({map});
};

export function makeOverpass(){
 const group=new THREE.Group();group.name='South Exit · pedestrian overpass';
 const cement=matt(0x9c9689),lightCement=matt(0xb4aea1),seal=matt(0x7a7c72),beam=matt(0x596768,.58,.23),
       enamel=matt(0x425b56,.45,.32),steel=matt(0x8d9d90,.41,.35),
       board=matt(0x92734d),brass=matt(0xc9a34c),paint=matt(0xe3dbc5),top=matt(0xc0b9a5),
       light=new THREE.MeshBasicMaterial({color:0xf6d8a0});
 const loc=(g,m,x,y,z,w,h,d,ax=0,ay=0,az=0)=>{
  const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(ax,ay,az);
  group.add(o);return o;
 };
 const box=(m,x,y,z,w,h,d)=>loc(U,m,x,y,z,w,h,d);
 const long=(m,a,b,w,d)=>{
  const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),mid=A.clone().add(B).multiplyScalar(.5),offset=B.sub(A);
  const o=loc(U,m,mid.x,mid.y,mid.z,w,offset.length(),d);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),offset.normalize());return o;
 };
 for(const {x,z} of piers){
  box(cement,x,(H-.65)*.5,z,.57,H-.65,.6);
  box(lightCement,x,.16,z,.91,.32,.9);
  box(beam,x,H-.613,z,.75,.25,.78);
 }
 for(const x of rampPiers){
  const h=ramp.y(RZ,x)-.41;
  box(cement,x,h*.5,RZ,.43,h,.49);
  box(lightCement,x,.11,RZ,.57,.22,.64);
 }
 box(cement,X,H-.27,(N+S)*.5,HALF*2,.54,S-N+.012);
 for(const side of [-1,1])box(beam,X+side*1.75,H-.54,(N+S)*.5,.38,.39,S-N);
 for(let i=0;i<18;i++){
  const d=(S-N)/18,z=N+d*(i+.5);
  box(i%3===0?top:lightCement,X,H-.022,z,HALF*2-.064,.053,d-.011);
 }
 box(brass,X+.95,H+.007,(N+S)*.5,.36,.018,S-N-.16);
 for(let j=0;j<28;j++){
  const z=N+.6+j*1.065;box(paint,X+.95,H+.017,z,.25,.017,.062);
 }
 // Each flight is a visible full-width run with treads, metal nosings and a
 // continuous first-person support plane aligned within one riser of the tops.
 function stairs(a,b,yAt,up){
  const steps=33,run=(b-a)/steps;
  for(let i=0;i<steps;i++){
   const start=a+i*run,end=start+run,y=up?yAt(end):yAt(start),z=(start+end)*.5;
   box(i%5===0?top:cement,X,y-.109,z,HALF*2,.21,run+.011);
   box(steel,X,y+.002,up?start+.031:end-.031,HALF*2-.127,.018,.052);
   if(i<2||i>=steps-2)box(brass,X,y+.011,z,HALF*2-.30,.019,.095);
  }
  for(const side of [-1,1])long(beam,[X+side*2.35,yAt(a)-.15,a],[X+side*2.35,yAt(b)-.15,b],.24,.42);
 }
 stairs(NX,N,north.y,true);stairs(S,SX,south.y,false);
 const rampSpan=E-EX,rampTilt=-Math.atan2(RISE,rampSpan),run=Math.hypot(rampSpan,RISE);
 loc(U,lightCement,(EX+E)/2,(H+Y0)*.5-.153,RZ,run,.30,R1-R0,0,0,rampTilt);
 loc(U,brass,(EX+E)/2,(H+Y0)*.5+.011,RZ+.83,run-.15,.028,.24,0,0,rampTilt);
 for(let i=1;i<13;i++){
  const x=EX+rampSpan*i/13;box(seal,x,ramp.y(RZ,x)+.004,RZ,.035,.014,R1-R0-.08);
 }
 for(const side of [-1,1]){
  const z=RZ+side*(R1-R0)*.36;
  long(beam,[EX,H-.28,z],[E,Y0-.28,z],.21,.24);
 }
 function fence(a,b){
  const dist=Math.hypot(b[0]-a[0],b[2]-a[2]),nodes=Math.max(1,Math.ceil(dist/1.58));
  const point=(i,h)=>[a[0]+(b[0]-a[0])*i,a[1]+(b[1]-a[1])*i+h,a[2]+(b[2]-a[2])*i];
  for(let i=0;i<=nodes;i++){
   const [x,y,z]=point(i/nodes,.52);
   box(enamel,x,y,z,.077,1.08,.077);
   box(steel,x,y-.472,z,.183,.054,.183);
   if(i<nodes)for(const t of [1/3,2/3]){
    const [x,y,z]=point((i+t)/nodes,.48);box(enamel,x,y,z,.035,.78,.039);
   }
  }
  long(enamel,point(0,.19),point(1,.19),.055,.055);
  long(steel,point(0,.92),point(1,.92),.046,.046);
  long(board,point(0,1.09),point(1,1.09),.095,.091);
 }
 const L=X-HALF+.035,B=EX-.035;
 for(const x of [L,B]){
  fence([x,Y0,NX],[x,H,N]);fence([x,H,S],[x,Y0,SX]);
  fence([x,H,N],[x,H,x===L?S:R0]);
 }
 fence([EX,H,R0],[E,Y0,R0]);fence([EX,H,R1],[E,Y0,R1]);
 for(const z of [N+.7,493.95,499.05,504.15,509.25,514.35,S-.8]){
  for(const side of [-1,1]){
   const x=X+side*2.39;if(side===1&&z>=R0)continue;
   box(enamel,x,H+.44,z,.116,.14,.47);box(light,x-side*.052,H+.41,z,.09,.03,.37);
   box(light,x,H-.401,z,.38,.067,.65);
  }
 }
 for(const p of [bedA,bedB]){
  const x=(p.minX+p.maxX)*.5,d=p.maxZ-p.minZ,n=Math.ceil(d/1.25),plot=d/n;
  for(let i=0;i<n;i++){
   const flowers=createPlanter();flowers.position.set(x,H,p.minZ+(i+.5)*plot);
   flowers.rotation.y=Math.PI/2;flowers.scale.set((plot-.025)/1.2,1.02,.84/.58);
   flowers.traverse(o=>{if(o.isMesh)o.castShadow=false;});
   group.add(flowers);
  }
 }
 for(let i=0;i<4;i++)box(board,X-1.96+(i-1.5)*.153,H+.485,505.86,.14,.085,2.34);
 for(const z of [504.86,506.86])box(enamel,X-1.96,H+.207,z,.66,.414,.12);
 function post(txt,small,x,y,z,angle,existing=false){
   const width=2.65,h=.996,F=.085;
   // Mounts end behind the frame rather than crossing the lettering.
   const foot=existing?.86:0,postTop=1.96;
   for(const side of (existing?[-1,1]:[1])){
    const u=side*.78;
    box(enamel,x+Math.cos(angle)*u,y+(postTop+foot)*.5,z-Math.sin(angle)*u,.081,postTop-foot,.081);
   }
   loc(U,enamel,x,y+2.39,z,width+.075,h+.055,F,0,angle,0);
   loc(P,chart(txt,small),x+Math.sin(angle)*(F/2+.006),y+2.39,z+Math.cos(angle)*(F/2+.006),width,h,1,0,angle,0);
 }
 post('南口歩道橋','01   /   STAIRS',X-2.24,0,NX-.65,Math.PI);
 post('南口歩道橋','02   /   STAIRS',X+2.24,0,SX+.37,0);
 post('スロープ入口','03   /   RAMP',E+.71,0,RZ+1.59,Math.PI/2);
 post('東口スロープ →','02F   /   EAST RAMP',X-2.47,H,516.86,Math.PI,true);
 post('甲州街道','02F   /   KOSHU KAIDO',X-2.42,H,502.45,Math.PI/2,true);
 bake(group);
 return group;
}

