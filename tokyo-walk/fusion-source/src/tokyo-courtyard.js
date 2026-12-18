// An original, interpretive model fitted to the embedded Hanazono footprints.
// The roof profiles, height, steps and gallery are scenery, not a survey.
import * as THREE from 'three';
import { createTree } from 'city/props';

const yaw=Math.atan2(13.6,3.8),s=Math.sin(yaw),c=Math.cos(yaw);
const anchor={x:121.15,z:-3.32};
function local(x,z){
  const dx=x-anchor.x,dz=z-anchor.z;
  return {across:dx*c-dz*s,forward:dx*s+dz*c};
}
const world=(a,d)=>({x:anchor.x+a*c+d*s,z:anchor.z-a*s+d*c});
const entry=(x,z,yaw)=>({x:x+Math.sin(yaw)*1.48,z:z+Math.cos(yaw)*1.48,yaw,doorX:x,doorZ:z,score:0});
const info={
  852487410:{category:'worship',type:'gallery',name:'花园神社 · 拜殿',height:13.6,entry:{...entry(anchor.x,anchor.z,yaw),...world(0,2.52)}},
  155009787:{category:'kagura',type:'gallery',name:'花园神社 · 神乐殿',height:7.85,entry:entry(145.65,-8.9,-.242)},
  155009755:{category:'hall',type:'gallery',name:'花园神社 · 宝物殿',height:6.25,entry:entry(132.3,11.55,Math.PI-.265)},
  137626292:{category:'office',type:'office',name:'花园神社 · 会馆',height:10.5},
  852487408:{category:'warehouse',type:'gallery',name:'花园神社 · 神舆库',height:6.11},
  852487409:{category:'warehouse',type:'gallery',name:'花园神社 · 山车库',height:5.8},
};
export function precinctBuilding(raw){
  if(!info[raw.id])return raw;
  const p=info[raw.id];
  return {...raw,type:p.type,name:p.name,height:p.height,precinct:p.category,
    ...(p.entry?{entry:{...p.entry},door:{x:p.entry.doorX,z:p.entry.doorZ,yaw:p.entry.yaw,y:1.25}}:{})};
}
export function precinctHeight(x,z){
  if(x<115||x>132||z< -12||z>6)return 0;
  const {across:a,forward:d}=local(x,z);
  if(d<-.03||d>6.92||Math.abs(a)>4.05)return 0;
  return Math.min(2.24,Math.max(0,(6.92-d)*2.24/4.88));
}
export function isPrecinct(x,z){
  if(x<87||x>181||z< -35||z>48)return false;
  const p=local(x,z);
  return p.across>-19&&p.across<23&&p.forward>-10&&p.forward<50||
    x>122&&x<145&&z>12&&z<48;
}
const cube=new THREE.BoxGeometry(),round=new THREE.CylinderGeometry(1,1,1,12);
const stoneCap=new THREE.CylinderGeometry(.53,1,1,4),sphere=new THREE.SphereGeometry(1,12,10);
const slab=new THREE.PlaneGeometry();
function mat(color,metalness=.02,roughness=.65){
  return new THREE.MeshStandardMaterial({color,metalness,roughness});
}
const vermilion=mat(0xbf3420,.04,.38),oxide=mat(0x8a271b),cedar=mat(0x563125);
const lacquer=mat(0x371f1e,.18,.4),green=mat(0x336a61,.26,.47),patina=mat(0x588778,.41,.52);
const roof=mat(0x293d42,.43,.5),edge=mat(0x161e21,.3,.55),brass=mat(0xd3a34b,.49,.37);
const ivory=mat(0xede4ce),stone=mat(0x999893),stoneLight=mat(0xb7b5a9),stoneDark=mat(0x515356);
const paper=new THREE.MeshStandardMaterial({color:0xfff0d8,emissive:0xffac58,emissiveIntensity:.55});
const glass=new THREE.MeshStandardMaterial({color:0x603929,emissive:0xdd8032,emissiveIntensity:.13});
const labels=new Map();
export function precinctTime(night){
  paper.emissiveIntensity=.16+night*1.65;glass.emissiveIntensity=.044+night*.3;
}
function part(g,geo,m,x,y,z,w,h,d){
  const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(w,h,d);
  o.castShadow=m!==paper&&m!==glass;o.receiveShadow=true;g.add(o);return o;
}
const box=(g,m,x,y,z,w,h,d)=>part(g,cube,m,x,y,z,w,h,d);
const post=(g,m,x,y,z,r,h)=>part(g,round,m,x,y,z,r,h,r);
function rod(g,m,a,b,w,h=w){
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),diff=end.clone().sub(start);
  const mid=start.add(end).multiplyScalar(.5);
  const bar=box(g,m,mid.x,mid.y,mid.z,w,h,diff.length()+.016);bar.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),diff.normalize());
  return bar;
}
function plaque(g,title,x,y,z,w,h,vertical=false){
  const key=title+vertical;
  if(!labels.has(key)){
    const can=document.createElement('canvas');can.width=vertical?160:720;can.height=vertical?612:216;
    const cx=can.getContext('2d');cx.fillStyle='#272427';cx.fillRect(0,0,can.width,can.height);
    cx.strokeStyle='#ba8b43';cx.lineWidth=7;cx.strokeRect(7,7,can.width-14,can.height-14);
    cx.fillStyle='#f8db95';cx.textAlign='center';cx.textBaseline='middle';
    cx.font='bold '+(vertical?112:128)+'px "Yu Mincho","SimSun",serif';
    if(vertical)Array.from(title).forEach((ch,n)=>cx.fillText(ch,80,89+143*n));
    else cx.fillText(title.split('').join(' '),360,111,648);
    const tex=new THREE.CanvasTexture(can);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    labels.set(key,new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
  }
  box(g,brass,x,y,z,w+.08,h+.08,.08);
  part(g,slab,labels.get(key),x,y,z+.045,w,h,1);
}
function lantern(g,x,y,z,scale=1){
  const holder=new THREE.Group();holder.position.set(x,y,z);holder.scale.setScalar(scale);g.add(holder);
  part(holder,sphere,paper,0,0,0,.28,.441,.28);
  post(holder,lacquer,0,.394,0,.181,.069);post(holder,lacquer,0,-.393,0,.183,.084);
  for(let i=-3;i<=3;i++)post(holder,brass,0,i*.093,0,.284*Math.sqrt(1-(i*.094/.45)**2),.012);
  post(holder,brass,0,.65,0,.017,.48);
}
function stoneLantern(g,x,z){
  box(g,stoneDark,x,.118,z,.89,.23,.89);
  box(g,stone,x,.28,z,.722,.113,.722);
  post(g,stone,x,.764,z,.204,.88);post(g,stoneDark,x,1.13,z,.24,.126);
  box(g,stoneLight,x,1.247,z,.78,.165,.78);
  box(g,paper,x,1.554,z,.505,.465,.505);
  for(let dx of [-.265,.265])for(let dz of [-.265,.265])box(g,stoneDark,x+dx,1.548,z+dz,.068,.51,.068);
  const cap=part(g,stoneCap,stone,x,1.938,z,.72,.31,.72);cap.rotation.y=Math.PI/4;
  box(g,stone,x,2.11,z,.413,.134,.413);
  part(g,sphere,stoneDark,x,2.286,z,.125,.158,.125);
}
// Curved, seamed, double-eaved roof. The four corners rise separately from
// the main pitched profile and the ridge is shortened towards both hips.
function roofline(g,y,z,w,d,h,main){
  const mesh=new THREE.BufferGeometry(),pos=[],uv=[],index=[];
  const nx=main?25:13,nz=main?12:6;
  const at=(u,v)=>{
    const e=Math.abs(v),q=Math.abs(u),a=(h*(.62*(1-e)+.38*(1-e)**2));
    const lift=h*.147*Math.pow(q,4)*(.3+.7*e);
    return [u*(w*.5)*(1-(1-e)*.34),y+a+lift,z+v*d/2];
  };
  for(let side of [-1,1]){
    const base=pos.length/3;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const u=i/nx*2-1,v=side*j/nz,xyz=at(u,v);
      pos.push(...xyz);uv.push(i/nx,j/nz);
      if(i&&j){
        const n=base+j*(nx+1)+i;
        if(side>0)index.push(n-nx-2,n-1,n,n-nx-2,n,n-nx-1);
        else index.push(n-nx-2,n,n-1,n-nx-2,n-nx-1,n);
      }
      if(i&&j===nz){
        const a=at((i-1)/nx*2-1,side),b=xyz;
        rod(g,edge,a,b,.33,.26);
        rod(g,brass,[a[0],a[1]-.19,a[2]],[b[0],b[1]-.19,b[2]],.22,.065);
        rod(g,oxide,[a[0],a[1]-.35,a[2]],[b[0],b[1]-.35,b[2]],.32,.255);
      }
    }
    for(let sign of [-1,1])for(let j=1;j<=nz;j++){
      const a=at(sign,side*(j-1)/nz),b=at(sign,side*j/nz);
      rod(g,edge,a,b,.24,.23);
      rod(g,brass,[a[0],a[1]-.146,a[2]],[b[0],b[1]-.146,b[2]],.18,.055);
    }
    const count=main?48:18;
    for(let i=1;i<count;i++){
      const u=i/count*2-1,steps=main?4:2;
      for(let j=0;j<steps;j++){
        const a=at(u,j*side/steps),b=at(u,(j+1)*side/steps);
        rod(g,i%5?green:patina,[a[0],a[1]+.024,a[2]],[b[0],b[1]+.024,b[2]],.037,.061);
      }
    }
  }
  mesh.setIndex(index);mesh.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));mesh.computeVertexNormals();
  const top=part(g,mesh,roof,0,0,0,1,1,1);top.userData.ownedGeometry=true;
  box(g,cedar,0,y-.338,z,w*.91,.17,d*.951);
  box(g,edge,0,y+h+.094,z,w*.696,.245,.423);
  box(g,patina,0,y+h+.289,z,w*.687,.135,.346);
  for(const sign of [-1,1]){
    box(g,brass,sign*w*.338,y+h+.35,z,.196,.52,.395);
    if(main){
      rod(g,patina,[sign*w*.26,y+h-.4,z],[sign*w*.29,y+h+1.22,z+1.13],.132,.132);
      rod(g,patina,[sign*w*.26,y+h-.4,z],[sign*w*.29,y+h+1.22,z-1.13],.132,.132);
    }
  }
}
function beam(g,x,y,z){
  for(let side of [-1,1]){
    box(g,green,x+side*.54,y+.32,z,.67,.165,.59);
    box(g,ivory,x+side*.48,y+.5,z,.35,.162,.34);
    box(g,vermilion,x+side*.75,y+.69,z,.49,.178,.51);
    box(g,brass,x+side*.59,y+.19,z+.243,.125,.174,.076);
  }
  box(g,oxide,x,y+.24,z,1.12,.366,.658);
  box(g,brass,x,y+.39,z,.62,.138,.763);
  box(g,vermilion,x,y+.63,z,.74,.359,.72);
}
function stairs(g){
  for(let i=0;i<15;i++){
    const h=.017+(i+1)*2.24/15;
    box(g,i%2===0?stone:stoneLight,0,h*.5,6.92-(i+.5)*4.88/15,8.06,h,4.88/15+.003);
    box(g,stoneDark,0,h-.042,6.923-i*4.88/15,8.03,.028,.014);
  }
  box(g,stone,0,1.123,.99,8.08,2.25,2.17);
  // Two handrails follow the stairs and return across the stone side wings.
  for(let sign of [-1,1]){
    const x=sign*4;
    for(let j=0;j<=12;j++){
      const z=2.04+4.88*j/12,y=2.24*(1-j/12);
      box(g,vermilion,x,y+.566,z,j%4?.075:.18,1.097,j%4?.077:.18);
      if(j%4===0)part(g,sphere,brass,x,y+1.175,z,.113,.137,.113);
    }
    for(let height of [.273,.81,1.02]){
      rod(g,height>.95?lacquer:vermilion,[x,2.24+height,2.04],[x,height,6.93],.147,.119);
    }
    box(g,stoneDark,sign*5.31,1.085,1.057,2.51,2.18,2.2);
    box(g,stoneLight,sign*5.31,2.188,1.057,2.62,.196,2.31);
    for(let n=0;n<8;n++)box(g,vermilion,sign*(4+n*.355),2.84,2.04,.081,1.04,.086);
    box(g,lacquer,sign*5.24,3.364,2.04,2.63,.15,.192);
    box(g,vermilion,sign*5.24,3.147,2.04,2.63,.092,.125);
    stoneLantern(g,sign*4.87,6.45);
  }
}
function hall(b,primary){
  const g=new THREE.Group();g.position.set(b.entry.doorX,.021,b.entry.doorZ);g.rotation.y=b.entry.yaw;
  const extra=b.precinct==='kagura';
  const w=primary?13.68:extra?15.41:9.42,d=primary?24.46:extra?12.55:9.59;
  const base=primary?2.24:.14,y=primary?8.21:4.42;
  box(g,stoneDark,0,base/2,-d/2,w,base,d);
  box(g,primary?oxide:ivory,0,(y+base)/2,-d/2,w,y-base,d-.12);
  if(primary)stairs(g);
  const count=primary?5:extra?6:4;
  const span=(w-.52)/count;
  for(let i=0;i<count;i++){
    const x=(i-(count-1)/2)*span;
    box(g,cedar,x,base+1.86,-.014,span-.09,3.62,.082);
    box(g,glass,x,base+2.17,.055,span-.41,2.41,.078);
    for(let j=0;j<=11;j++)box(g,lacquer,x+(j/11-.5)*(span-.39),base+2.13,.111,.038,2.5,.036);
    for(let j=0;j<3;j++)box(g,vermilion,x,base+1.28+j*.82,.135,span-.17,.065,.042);
  }
  for(let i=0;i<=count;i++){
    const x=(i-count/2)*span;
    post(g,vermilion,x,(y+base)/2,.19,primary?.24:.183,y-base);
    post(g,stoneDark,x,base+.21,.19,.248,.42);
    post(g,brass,x,base+.48,.19,.248,.085);
    if(primary)beam(g,x,y-1.55,.27);
  }
  for(let side of [-1,1]){
    for(let i=0;i<Math.floor(d/2.7);i++){
      const z=-1.33-i*2.7;
      box(g,ivory,side*w*.5,(y+base)/2,z,.164,y-base-1.4,2.58);
      box(g,vermilion,side*(w*.5+.08),(y+base)/2,z-1.27,.238,y-base,.22);
      box(g,cedar,side*(w*.5+.108),base+2.1,z,.091,2.28,1.82);
      for(let j=-3;j<=3;j++)box(g,oxide,side*(w*.5+.168),base+2.12,z+j*.22,.055,2.32,.06);
    }
    box(g,vermilion,side*w*.5,y-.81,-d*.5,.422,.32,d+.1);
    box(g,vermilion,side*w*.5,base+.64,-d*.5,.29,.21,d+.1);
  }
  box(g,vermilion,0,y-.85,.22,w+.61,.47,.54);
  box(g,green,0,y-.56,.22,w+.62,.104,.773);
  box(g,ivory,0,y-.47,.23,w+.62,.078,.712);
  for(let i=0;i<Math.round(w*3);i++)box(g,vermilion,(i+.5)/Math.round(w*3)*w-w*.5,y-.355,.616,.105,.126,1.22);
  roofline(g,y,-d*.5,w+3.01,d+3.1,primary?4.04:2.21,primary);
  if(primary){
    for(let sign of [-1,1]){
      post(g,vermilion,sign*3.08,4.556,1.58,.247,4.6);
      post(g,brass,sign*3.08,2.54,1.58,.27,.24);
      post(g,lacquer,sign*3.08,2.87,1.58,.263,.368);
      beam(g,sign*3.08,6.37,1.59);
      lantern(g,sign*2.173,5.056,1.734,1.34);
      plaque(g,sign<0?'雷電神社':'大鳥神社',sign*5.36,5.26,.498,.68,2.213,true);
      for(let i=0;i<8;i++)box(g,brass,sign*(1.002+i*.54),5.623,1.894,.071,.165,.038);
    }
    box(g,vermilion,0,6.34,1.535,7.18,.39,.416);
    box(g,green,0,6.713,1.65,7.56,.27,.538);
    roofline(g,7.22,1.06,8.85,4.03,1.76,false);
    plaque(g,'花園神社',0,6.328,1.802,2.472,.803);
    box(g,cedar,0,2.839,1.256,3.136,1.122,.869);
    for(let i=-7;i<=7;i++)box(g,brass,i*.203,3.402,1.261,.072,.046,.926);
    for(let i=-14;i<14;i++){
      const a=i*.181,b=(i+1)*.181;
      rod(g,i%2?brass:cedar,[a,5.148+a*a*.088,1.819],[b,5.148+b*b*.088,1.819],.148,.148);
      if(i%4===0){
        for(let j=0;j<3;j++)box(g,ivory,a+(j%2)*.057,5.021+a*a*.088-j*.131,1.838,.118,.177,.022).rotation.z=j%2?.38:-.38;
      }
    }
    for(const x of [-.68,0,.68]){
      post(g,brass,x,4.462,1.159,.038,2.155);
      part(g,sphere,brass,x,5.434,1.159,.158,.18,.158);
    }
  }else plaque(g,extra?'神楽殿':'宝物殿',0,y-.809,.522,2.025,.619);
  return g;
}
export function precinctExterior(b){
  if(b.precinct==='worship'||b.precinct==='kagura'||b.precinct==='hall')return hall(b,b.precinct==='worship');
  return null;
}
function gate(root,extras,x,z,yaw,width){
  const g=new THREE.Group();g.position.set(x,.022,z);g.rotation.y=yaw;root.add(g);
  const h=width*.95;
  for(let side of [-1,1]){
    const a=side*width/2;
    post(g,vermilion,a,h/2,0,.272,h);
    post(g,lacquer,a,.424,0,.296,.85);
    post(g,brass,a,.861,0,.282,.05);
    post(g,stone,a,.08,0,.419,.155);
    post(g,edge,a,h-.26,0,.379,.186);
    const px=x+a*Math.cos(yaw),pz=z-a*Math.sin(yaw);
    extras.push({minX:px-.39,maxX:px+.39,minZ:pz-.39,maxZ:pz+.39});
  }
  box(g,vermilion,0,h-1.42,0,width*1.31,.313,.31);
  box(g,oxide,0,h-.2,0,width*1.57,.43,.6);
  let prev=null;
  for(let i=-16;i<=16;i++){
    const q=i/16,a=q*width*.89,y=h+.11+.57*Math.pow(q,4);
    if(prev){
      rod(g,lacquer,[prev[0],prev[1],0],[a,y,0],.757,.279);
      rod(g,vermilion,[prev[0],prev[1]-.25,0],[a,y-.25,0],.568,.223);
    }
    prev=[a,y];
  }
  box(g,vermilion,0,h-.758,0,.394,1.23,.233);
  plaque(g,'花園神社',0,h-.904,.359,.312,1.081,true);
}
export function buildPrecinct(root,bb,extras,glow,clear){
  if(bb.maxX<95||bb.minX>179||bb.maxZ< -52||bb.minZ>50)return;
  const owns=(x,z)=>x>=bb.minX&&x<bb.maxX&&z>=bb.minZ&&z<bb.maxZ;
  function furnish(p,kind,n){
    const {x,z}=p;
    if(!owns(x,z))return;
    const tree=kind==='tree',r=tree?.23:.44;
    if(!clear(x,z,r))return;
    if(tree){
      const m=createTree(73+n);m.scale.setScalar(1.16+.13*(n%3));m.position.set(x,.015,z);root.add(m);
      post(root,stoneDark,x,.06,z,.513,.11);
    }else{
      stoneLantern(root,x,z);
      glow(x,z,3.78,'255,172,70',.72);
    }
    extras.push({minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r});
  }
  const block=(a,d,width,depth)=>{
    const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const p=world(a+u*width*.5,d+v*depth*.5);
      return [p.x,p.z];
    });
    const p=world(a,d);
    if(!owns(p.x,p.z))return;
    const xx=points.map(v=>v[0]),zz=points.map(v=>v[1]);
    extras.push({polygon:points,minX:Math.min(...xx),maxX:Math.max(...xx),minZ:Math.min(...zz),maxZ:Math.max(...zz)});
  };
  block(0,1.25,3.17,.913);
  for(let sign of [-1,1]){
    block(sign*3.08,1.58,.452,.46);
    block(sign*5.31,1.06,2.6,2.25);
    block(sign*4,4.56,.14,4.93);
  }
  const p=world(0,28.45);
  if(owns(p.x,p.z))gate(root,extras,p.x,p.z,yaw,5.36);
  if(owns(134.42,36.2))gate(root,extras,134.42,36.2,-.236,4.28);
  const trees=[[-8.93,3.8],[-7.6,9.67],[-6.46,17.59],[-8.06,23.48],[7.25,5.42],[9.055,9.62],
    [7.61,14.32],[6.58,23.08],[6.74,31.96],[-6.91,32.36],[10.65,35.96]];
  trees.forEach(([a,d],n)=>furnish(world(a,d),'tree',n));
  for(const a of [-3.44,3.44])for(const d of [10.32,16.19,23.54])furnish(world(a,d),'lamp',1);
  for(const a of [-4.87,4.87]){
    const p=world(a,6.45);
    if(!owns(p.x,p.z))continue;
    extras.push({minX:p.x-.46,maxX:p.x+.46,minZ:p.z-.46,maxZ:p.z+.46});
    glow(p.x,p.z,3.55,'255,167,76',.84);
  }
}
export function paintPrecinct(ctx,bb){
  if(bb.maxX<91||bb.minX>182||bb.maxZ< -52||bb.minZ>50)return;
  ctx.save();ctx.translate(anchor.x,anchor.z);ctx.rotate(-yaw);
  ctx.fillStyle='#b6ada0';ctx.fillRect(-9,-.3,18,34.5);
  ctx.fillStyle='#8b8378';ctx.fillRect(-2.89,.0,5.78,39.5);
  for(let i=0;i<34;i++)for(let j=0;j<6;j++){
    ctx.fillStyle=['#c1beb4','#b8b5aa','#bfbcb3','#b4b2aa'][(i*19+j*j+i*j)%4];
    ctx.fillRect(-2.855+j*.954,.09+i*1.16,.936,1.132);
  }
  for(const a of [-3.44,3.44])for(const d of [10.32,16.19,23.54]){
    ctx.beginPath();ctx.fillStyle='#736b5d';ctx.arc(a,d,.704,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
}
