import * as T from 'three';
const resources=new Map();
function lazy(key,f){if(!resources.has(key))resources.set(key,f());return resources.get(key);}
const seedRandom=s=>()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
function fabric(w,h,paint){
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const ctx=cv.getContext('2d',{alpha:false});paint(ctx,w,h,seedRandom(w*h+794));
 const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 return t;
}
function grain(ctx,w,h,rand,amp){
 const pixels=ctx.getImageData(0,0,w,h),a=pixels.data;
 for(let i=0;i<a.length;i+=4){const n=(rand()-.5)*amp;a[i]+=n;a[i+1]+=n;a[i+2]+=n;}
 ctx.putImageData(pixels,0,0);
}
function contact(ctx,x,y,rx,ry,alpha){
 ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
 const g=ctx.createRadialGradient(0,0,.04,0,0,1);
 g.addColorStop(0,'rgba(7,25,23,'+alpha+')');g.addColorStop(1,'rgba(7,25,23,0)');
 ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
const yellow=0xd9b97b,sable=0x3a271e,walnut=0x66412c,iron=0x323d42,baize=0x165848;
export function poolFittings({box,cyl,root,playZ}){
 const positions=[],pockets=[],ppe=new T.Object3D();
 for(let i=-1;i<=1;i++)for(let j=0;j<2;j++){
  const x=i*4.5,z=playZ-.6-j*4.4;
  positions.push([x,z]);
  for(const px of [-1.27,0,1.27])for(const pz of [-.635,.635])pockets.push([x+px,z+pz]);
  box(x,.698,z,2.94,.196,1.645,sable);
  box(x,.814,z,3.009,.111,1.706,walnut);
  for(const side of [-1,1]){
   box(x,.866,z+side*.847,3.06,.126,.102,sable);
   box(x,.798,z+side*.898,3.02,.019,.011,yellow,'metal');
   box(x+side*1.472,.86,z,.109,.135,1.69,sable);
   box(x,.945,z+side*.82,3.042,.081,.146,walnut);
   box(x+side*1.458,.945,z,.141,.081,1.529,walnut);
   box(x,.984,z+side*.885,3.01,.021,.026,yellow,'metal');
   box(x+side*1.515,.981,z,.021,.025,1.755,yellow,'metal');
   // Cushion cross-sections and their contrasting top arris stop before each jaw.
   for(const flank of [-1,1]){
    box(x+flank*.635,.952,z+side*.689,1.096,.049,.112,baize,'matte',-.077*side);
    box(x+flank*.635,.976,z+side*.711,1.072,.013,.069,0x297661,'matte',-.231*side);
    box(x+flank*.635,.981,z+side*.752,1.19,.017,.034,sable,'matte',-.553*side);
    for(const end of [-1,1]){
     box(x+flank*.635+end*.549,.949,z+side*.693,.056,.051,.118,baize,'matte',0,end*side*.275);
    }
    box(x+flank*1.455,.984,z+side*.817,.157,.025,.176,0x9a805c,'metal');
   }
   box(x+side*1.326,.951,z,.115,.049,1.095,baize,'matte',0,0,side*.078);
   box(x+side*1.356,.971,z,.063,.017,1.083,0x297661,'matte',0,0,side*.24);
   for(const distance of [-.95,-.635,-.317,.317,.635,.95])
    box(x+distance,.989,z+side*.82,.023,.006,.023,0xe9d6ad,'metal',0,.785);
   for(const distance of [-.317,0,.317])
    box(x+side*1.46,.989,z+distance,.023,.006,.023,0xe9d6ad,'metal',0,.785);
   for(const flank of [-1,1]){
    cyl(x+side*1.04,.382,z+flank*.469,.216,.726,.216,sable);
    cyl(x+side*1.04,.65,z+flank*.469,.227,.082,.227,walnut);
    cyl(x+side*1.04,.067,z+flank*.469,.244,.064,.244,yellow,'metal');
   }
  }
 }
 function batch(label,make,count,transform){
  const pair=lazy(label,make),mesh=new T.InstancedMesh(pair[0],pair[1],count.length);
  mesh.name='table · '+label;mesh.receiveShadow=true;root.add(mesh);
  count.forEach(([x,z],i)=>{
   ppe.position.set(x,0,z);ppe.rotation.set(0,0,0);transform(ppe);
   ppe.updateMatrix();mesh.setMatrixAt(i,ppe.matrix);
  });
 }
 batch('baize',()=>{
  const w=2.736,h=1.463,shape=new T.Shape();
  shape.moveTo(-w/2,-h/2);shape.lineTo(w/2,-h/2);shape.lineTo(w/2,h/2);shape.lineTo(-w/2,h/2);shape.closePath();
  for(const px of [-1.27,0,1.27])for(const pz of [-.635,.635]){
   const hole=new T.Path();hole.absarc(px,pz,.079,0,Math.PI*2,true);shape.holes.push(hole);
  }
  const geo=new T.ShapeGeometry(shape,12),uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/w,.5+uv.getY(i)/h);
  const map=fabric(768,416,(c,W,H,r)=>{
   const base=c.createRadialGradient(W*.53,H*.42,30,W*.53,H*.42,W*.57);
   base.addColorStop(0,'#358776');base.addColorStop(.68,'#277764');base.addColorStop(1,'#165846');
   c.fillStyle=base;c.fillRect(0,0,W,H);
   for(let i=0;i<14;i++){
    c.strokeStyle='rgba(8,24,22,'+(.024+i*.002)+')';c.lineWidth=1.55;
    c.strokeRect(24+i,26+i,W-48-2*i,H-52-2*i);
   }
   for(let i=0;i<940;i++){
    c.fillStyle=r()>.5?'#a3c7ad13':'#0e452e15';
    c.fillRect(r()*W,r()*H,r()*3+.6,.84);
   }
   for(const px of [-1.27,0,1.27])for(const pz of [-.635,.635])contact(c,W*(.5+px/w),H*(.5+pz/h),53,53,.83);
   c.fillStyle='#dfe4bd9f';c.beginPath();c.arc(W*.658,H*.5,2.7,0,Math.PI*2);c.fill();
   grain(c,W,H,r,16);
  });
  return [geo,new T.MeshStandardMaterial({map,roughness:.95})];
 },positions,o=>{o.position.y=.937;o.rotation.x=-Math.PI/2;});
 batch('leather well',()=>[new T.CylinderGeometry(.079,.059,.063,22,1,true),new T.MeshStandardMaterial({color:0x211915,side:T.DoubleSide,roughness:.91})],pockets,o=>o.position.y=.906);
 batch('drop',()=>[new T.CircleGeometry(.063,22),new T.MeshBasicMaterial({color:0x080b0b})],pockets,o=>{o.position.y=.875;o.rotation.x=-Math.PI/2;});
 batch('lip',()=>[new T.TorusGeometry(.080,.007,6,24),new T.MeshStandardMaterial({color:0x29231f,roughness:.59})],pockets,o=>{o.position.y=.939;o.rotation.x=-Math.PI/2;});
}
export function courtFittings(build,x,z){
 const surface=lazy('painted hard court',()=>{
  const map=fabric(768,1408,(c,w,h,r)=>{
   c.fillStyle='#986a56';c.fillRect(0,0,w,h);
   c.save();c.translate(w/2,h/2);c.scale(w/18.2,h/33);
   c.fillStyle='#3a7368';c.fillRect(-4.115,-11.885,8.23,23.77);
   for(let i=0;i<235;i++){
    const a=r()*17-8.5,b=r()*32-16;
    if(r()>.56){c.fillStyle='#d2af8a0a';c.fillRect(a,b,.3+r(),.15+r()*.6);}
    else contact(c,a,b,r()+.1,r()+.1,.063);
   }
   for(let i=0;i<770;i++){
    const a=8.4*r()-4.2,b=(r()>.5?-1:1)*(10.7+2.84*r());
    c.strokeStyle=r()>.6?'#ded4ae2e':'#43382924';c.lineWidth=.015+r()*.026;
    c.beginPath();c.moveTo(a,b);c.quadraticCurveTo(a+.092,b+.073,a+.13+r()*.17,b+.073);c.stroke();
   }
   c.strokeStyle='#eee9d6';c.lineWidth=.061;
   c.strokeRect(-4.115,-11.885,8.23,23.77);
   c.beginPath();
   for(const s of [-1,1]){
    c.moveTo(-4.115,s*6.40);c.lineTo(4.115,s*6.40);
    c.moveTo(0,s*11.885);c.lineTo(0,s*11.723);
   }
   c.moveTo(0,-6.4);c.lineTo(0,6.4);c.stroke();
   for(let i=0;i<300;i++){
    const a=r()>.5?-4.115:4.115,b=23.77*(r()-.5);
    c.fillStyle='#3a736863';c.fillRect(a+r()*.06-.03,b,.013,.056);
   }
   for(let i=-3;i<=3;i++){
    c.strokeStyle='#09293217';c.lineWidth=.15;
    c.beginPath();c.moveTo(-9.1,i*5.89+.34);c.lineTo(9.1,i*5.89-1.14);c.stroke();
   }
   for(let s of [-1,1]){
    contact(c,s*5.14,0,.7,.28,.55);contact(c,s*8.18,14.16,1.48,.77,.37);
    c.fillStyle='#0e292c13';c.fillRect(s>0?7.75:-9.1,-16.5,1.35,33);
   }
   c.restore();grain(c,w,h,r,14);
  });
  return new T.MeshStandardMaterial({map,roughness:.96});
 });
 const plane=lazy('plane',()=>new T.PlaneGeometry());
 const floor=new T.Mesh(plane,surface);floor.position.set(x,.085,z);floor.rotation.x=-Math.PI/2;floor.scale.set(18.2,33,1);
 floor.receiveShadow=true;build.add(floor);
 const meshMat=lazy('net',()=>{
  const cv=document.createElement('canvas');cv.width=cv.height=48;
  const c=cv.getContext('2d');c.fillStyle='#142e30';c.fillRect(0,0,48,4.1);c.fillRect(0,0,4.1,48);
  const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(169,14);
  return new T.MeshBasicMaterial({map:t,transparent:true,opacity:.88,depthWrite:false,side:T.DoubleSide});
 });
 const net=new T.Mesh(plane,meshMat);net.position.set(x,.54,z);net.scale.set(10.24,.814,1);build.add(net);
}
export function arcadeFittings({box,cyl,x,z}){
 for(const s of [-1,1]){
  box(x+s*.622,1.474,z+.531,.075,1.012,.119,iron,'metal',0,s*.177);
  box(x+s*.572,1.548,z+.538,.035,.754,.059,0xba9765,'metal');
  box(x+s*.562,1.05,z+.693,.047,.097,.296,0x152325,'metal',-.09);
  box(x+s*.62,.507,z+.391,.041,.798,.076,0x435153,'metal');
  for(let n=0;n<4;n++)box(x+s*.397,.32+n*.052,z+.421,.196,.021,.021,0x15242a);
 }
 for(const s of [-1,1]){
  box(x,1.566+s*.364,z+.521,1.14,.057,.074,0x293533,'metal',s*.25);
  box(x,.512+s*.083,z+.474,.473,.038,.061,0x896f48,'metal');
 }
 box(x,.583,z+.526,.147,.03,.017,0x080a0c);
 box(x,.276,z+.438,.177,.124,.051,0x303c40);
 box(x,2.048,z+.456,1.34,.066,.171,iron,'metal');
 box(x,1.884,z+.541,1.23,.042,.088,0x653d29);
 for(let j=0;j<3;j++)cyl(x+.12+j*.14,1.065,z+.69,.084,.018,.084,0x142326,'metal');
}
export function crtGlass(ctx){
 const overlay=lazy('crt',()=>{
  const cv=document.createElement('canvas');cv.width=960;cv.height=552;
  const c=cv.getContext('2d'),g=c.createRadialGradient(480,276,166,480,276,563);
  g.addColorStop(0,'#070c1100');g.addColorStop(.78,'#070c111b');g.addColorStop(1,'#070c11a9');
  c.fillStyle=g;c.fillRect(0,0,960,552);
  c.fillStyle='#05191b12';for(let j=1;j<552;j+=3)c.fillRect(0,j,960,1);
  const shade=c.createLinearGradient(0,0,960,552);
  shade.addColorStop(0,'#bed3da36');shade.addColorStop(.35,'#bed3da00');shade.addColorStop(1,'#dcd7b10c');
  c.fillStyle=shade;c.fillRect(0,0,960,552);return cv;
 });
 ctx.drawImage(overlay,0,0);
}

