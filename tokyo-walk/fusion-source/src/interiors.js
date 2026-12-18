import { addFridge, addShower, addStove, addTelevision } from 'city/tokyo-home-props';
import { furnishCinema } from 'city/tokyo-cinema';
import * as THREE from 'three';
import { venueInterior } from 'city/venue-art';

// All furniture is in metres. Batch the details by shape and surface for each floor.
const shapes = {
  block: new THREE.BoxGeometry(1,1,1),
  round: new THREE.CylinderGeometry(.5,.5,1,20),
  bowl: new THREE.CylinderGeometry(.5,.32,1,20),
  bulb: new THREE.SphereGeometry(.5,16,10),
  plane: new THREE.PlaneGeometry(1,1),
  cushion: makeCushion(),
  leaf: makeLeaf(),
  rim: new THREE.TorusGeometry(.415,.085,8,28)
};
function makeCushion(){
  // One shared bevel mesh. Rounded upholstery shouldn't read as a crate.
  const g=new THREE.BoxGeometry(1,1,1,5,5,5);
  const {position,normal}=g.attributes;
  const points=[-.5,-.405,-.371,.371,.405,.5];
  const p=new THREE.Vector3(),core=new THREE.Vector3();
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i);
    for(const axis of ['x','y','z'])p[axis]=points[Math.round((p[axis]+.5)*5)];
    core.copy(p).clampScalar(-.371,.371);
    p.sub(core).normalize();
    normal.setXYZ(i,p.x,p.y,p.z);
    core.addScaledVector(p,.129);
    position.setXYZ(i,core.x,core.y,core.z);
  }
  return g;
}
function makeLeaf(){
  // Cambered, tapering blade, from stem (0,0,0) to tip (0,.38,.83).
  const points=[],indices=[];
  for(let j=0;j<=6;j++){
    const t=j/6, a=Math.sin(t*Math.PI);
    for(let s of [-1,0,1])points.push(s*(.14*a+.007),t*.38+a*(s?.17:.223),t*.83);
    if(j)for(let i=j*3;i<j*3+2;i++)indices.push(i-3,i,i+1,i-3,i+1,i-2);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();
  return g;
}

const surfaces = new Map([
  ['foliage',new THREE.MeshStandardMaterial({roughness:.58,side:THREE.DoubleSide})],
  ['matte',new THREE.MeshStandardMaterial({roughness:.82})],
  ['metal',new THREE.MeshStandardMaterial({roughness:.34,metalness:.38})],
  ['glaze',new THREE.MeshStandardMaterial({roughness:.2})],
  ['lit',new THREE.MeshBasicMaterial({toneMapped:false})]
]);
function rng(seed) {
  let state = seed|0;
  return () => ((state = (Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
}

function surface(name) {
  if(surfaces.has(name)) return surfaces.get(name);
  const canvas=document.createElement('canvas');
  const label=name.startsWith('sign:'), plate=name.startsWith('plate:');
  const flooring=['oak','stone','wool'].includes(name);
  const n=canvas.width=name==='window'?3072:label||plate||flooring?512:768;
  const h=canvas.height=name==='window'?512:label?128:plate?192:n;
  const c=canvas.getContext('2d');
  const rnd=rng(17);
  const fill=(x,y,w,d,col)=>{c.fillStyle=col;c.fillRect(x,y,w,d);};
  const circle=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();};
  function line(x,y,dx,dy,col,w=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(dx,dy);c.strokeStyle=col;c.lineWidth=w;c.stroke();
  }
  const text=(t,x,y,sz,col,align='left',family='"Yu Gothic", "Microsoft YaHei", sans-serif',w=n-48)=>{
    c.font='500 '+sz+'px '+family;c.fillStyle=col;c.textAlign=align;c.fillText(t,x,y,w);
  };
  if(label){
    const [jp,en]=name.slice(5).split('|');
    fill(0,0,n,h,'#202d2d');
    fill(0,0,10,h,'#c49d5c');
    text(jp,n/2,69,56,'#fff7de','center');
    text(en||'TOKYO',n/2,108,24,'#daba83','center');
  }else if(plate){
    const [jp,en]=name.slice(6).split('|');
    fill(0,0,n,h,'#f6f2e6');
    fill(17,17,5,158,'#a04d31');
    text(jp,51,95,60,'#252724','left','"Yu Mincho", SimSun, serif',415);
    fill(52,115,408,1,'#a47d54');
    text(en,54,153,23,'#524633','left','Georgia, serif',412);
  }else if(name==='oak'||name==='walnut'){
    const floor=name==='oak', board=floor?20:h;
    fill(0,0,n,h,'#67472e');
    for(let y=0;y<h;y+=board){
      for(let x=floor?-Math.floor(rnd()*185):0;x<n;x+=floor?185:n){
        const b=floor?52+rnd()*10:65;
        fill(x+(floor?.65:0),y+(floor?.6:0),floor?184.35:n,board,'hsl(30,35%,'+b+'%)');
        for(let i=0;i<(floor?29:2400);i++){
          const y0=y+1+rnd()*(board-1), x0=x+rnd()*(floor?66:520);
          line(x0,y0,x0+8+rnd()*(floor?95:455),y0+.45,rnd()<.5?'#46281921':'#fff4d41c',.45+rnd()*.9);
        }
      }
    }
  }else if(name==='stone'||name==='ceramic'){
    const tile=name==='stone'?64:48;
    fill(0,0,n,h,'#a69c8e');
    for(let y=0;y<h;y+=tile)for(let x=0;x<n;x+=tile){
      const value=name==='ceramic'?82+rnd()*6:66+rnd()*5;
      fill(x+.9,y+.9,tile-.9,tile-.9,'hsl(37,12%,'+value+'%)');
      fill(x+1,y+1,tile-1,1,'#fff2cc54');
      fill(x+1,y+1,1,tile-1,'#ffe6ce48');
    }
    for(let i=0;i<20000;i++)fill(rnd()*n,rnd()*h,rnd()*2.5,1.25,rnd()<.68?'#2a231c18':'#fff9ec28');
  }else if(name==='wool'){
    fill(0,0,n,h,'#626463');
    for(let x=0;x<n;x+=64)for(let y=0;y<n;y+=64){
      const v=38+rnd()*4;
      fill(x,y,63.4,63.4,'hsl(189,4%,'+v+'%)');
      for(let i=0;i<54;i++){
        const t=i*1.15,col=rnd()>.5?'#181b211b':'#eee5c915';
        if((x+y)%128===0)fill(x+t,y,1,63.4,col);
        else fill(x,y+t,63.4,1,col);
      }
    }
    for(let i=0;i<36000;i++)fill(rnd()*n,rnd()*h,1.4,1.4,rnd()<.5?'#20222121':'#f0dfc921');
  } else if(name==='ceiling'){
    fill(0,0,n,h,'#c1c0b8');
    for(let x=0;x<n;x+=64)for(let y=0;y<h;y+=48){
      fill(x+.75,y+.75,63.25,47.25,'#efeee9');
      for(let k=0;k<125;k++)fill(x+rnd()*63,y+rnd()*47,.7,.7,'#44373231');
    }
  } else if(name==='wash'){
    c.save();c.translate(n*.5,0);c.scale(.54,1.06);
    const g=c.createRadialGradient(0,0,0,0,0,n*.90);
    g.addColorStop(0,'#fff1cbce');g.addColorStop(.37,'#ffe2a858');g.addColorStop(.72,'#ffdb9422');g.addColorStop(1,'#ffd18200');
    fill(-n,0,n*2,h,g);c.restore();
  } else if(name==='slats'){
    fill(0,0,n,h,'#382619');
    for(let x=0;x<n;x+=18){
      fill(x+3,0,15,h,'hsl(26,32%,'+(32+rnd()*9)+'%)');
      fill(x+3,0,1.5,h,'#bc9668');
      for(let i=0;i<25;i++)fill(x+4+12*rnd(),rnd()*h,1,rnd()*247,'#45322343');
    }
  } else if(name==='linen'){
    fill(0,0,n,h,'#ddd3be');
    for(let i=0;i<6;i++){
      const b=13+i*8;
      c.lineWidth=i===2?5:1.5;c.strokeStyle=i===2?'#874a37':'#735b43';c.strokeRect(b,b,n-2*b,h-2*b);
    }
    for(let y=60;y<h-55;y+=6)fill(59,y,n-118,2.4,'#b8a88973');
  } else if(name==='clock'){
    paintClock(canvas,roomTime);
  } else if(name==='screen'){
    fill(0,0,n,h,'#e9eff1');fill(0,0,n,65,'#21333f');fill(0,65,136,h,'#384b55');
    for(let i=0;i<6;i++)fill(20,116+i*58,67+rnd()*36,15,'#748b8e');
    fill(170,108,173,19,'#314647');fill(170,173,555,250,'#fafcfb');
    for(let x=0;x<16;x++){
      const y=184+rnd()*155;
      fill(186+x*33,y,23,396-y,x%5?'#4c938e':'#e3b566');
    }
    for(let y=0;y<7;y++)for(let x=0;x<4;x++)fill(176+x*142,467+y*41,70+rnd()*50,12,y===0?'#4c707a':'#a3b6bc');
  }else if(name==='window'){
    paintWindow(canvas,roomTime);
  }else if(name==='draft'){
    // The design office's own elevation drawing, with warm lit windows.
    fill(0,0,n,h,'#20323e');
    for(let i=0;i<n;i+=21){fill(i,0,1,h,'#8fadba2b');fill(0,i,n,1,'#8fadba2b');}
    text('新 宿   /   都 市 計 画',53,91,38,'#e7d6ad');
    text('SOUTH ELEVATION      1 : 300',55,131,19,'#bfd5d9');
    for(let j=0;j<6;j++){
      let x=67+j*108, levels=[3,9,7,11,6,5][j], y=633-levels*39;
      fill(x,y,103,633-y,'#395363');fill(x,y,103,3,'#f6d89d');
      for(let k=0;k<=levels;k++){
        line(x-4,y+39*k,x+107,y+39*k,'#a8cbd5',2);
        if(k<levels)for(let i=0;i<5;i++)fill(x+6+19*i,y+39*k+6,14,24,rnd()>.79?'#ffe4ab':'#233d4d');
      }
      for(let i of [0,102])line(x+i,y-35,x+i,675,'#bedce3');
    }
    line(32,633,739,633,'#f7e0a7',3);line(52,657,719,657,'#bedce3');
    text('01     |     SHINJUKU    •    TOKYO',57,719,22,'#e7d6ad');
    text('A - 03',705,722,28,'#bfd5d9','right');
  }else if(name==='menu'){
    fill(0,0,n,h,'#1e3634');
    text('本 日 の お 品 書 き',n/2,102,46,'#fff2d9','center','"Yu Mincho", SimSun, serif');
    fill(72,140,n-144,2,'#d6ae74');
    for(const [i,[item,price]] of [['焼き魚定食','1,280'],['季節の天ぷら','980'],['親子丼','860'],['冷やしそば','720'],['抹茶と和菓子','560']].entries()){
      const y=228+93*i;
      text(item,84,y,39,'#f9f2d8');
      text('¥ '+price,n-89,y,35,'#ebc383','right','Georgia, serif');
      fill(82,y+21,n-164,1,'#eadfcc62');
    }
    text('11 : 30     —     21 : 00',n/2,714,29,'#dcc195','center');
  }else if(name==='mirror'){
    const g=c.createLinearGradient(0,0,n,h);
    for(const [i,col] of [[0,'#728e96'],[.25,'#b9d6d8'],[.31,'#d1e7e4'],[.33,'#bad3d1'],[.8,'#88a2a4'],[1,'#d1e1db']])g.addColorStop(i,col);
    fill(0,0,n,h,g);
  } else {
    const cool=name==='bay',gold=name==='ochre';
    fill(0,0,n,h,cool?'#97b8bf':gold?'#e8d1aa':'#edebe0');
    circle(cool?242:507,225,cool?80:112,cool?'#e5e2c7':gold?'#a94925':'#d16b48');
    const cols=cool?['#839b9e','#587679','#2b4e5c','#1e3840']:gold?['#d5ae77','#ba8153','#915d43','#452f25']:['#94a2a0','#6a817e','#395654','#1f3e41'];
    for(let i=0;i<4;i++){
      let d=0;
      for(let x=0;x<n;x++){
        d+=rnd()*4-2;
        const y=370+91*i+Math.sin(x/136+2*i)*59+Math.cos(x/41+i)*8+d;
        fill(x,y,1,h,cols[i]);
      }
    }
    for(let i=0;i<14000;i++) fill(rnd()*n,rnd()*h,1.5,1.5,'#fff6cf18');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  if(flooring){
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(4,4);
  }
  const mat=['wash','clock'].includes(name) ? new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}) :
    (name==='screen'||name==='window'||label) ? new THREE.MeshBasicMaterial({map:texture,toneMapped:false}) :
    new THREE.MeshStandardMaterial({map:texture,roughness:name==='mirror'?.16:.76});
  surfaces.set(name,mat);
  return mat;
}

export function createInterior(options){
  const build=interiorBuildStages(options);
  let result;do{result=build.next();}while(!result.done);
  return result.value;
}
// Same asset and collider output whether delivered for a lift immediately,
// or prepared around a door one short segment at a time.
export function* interiorBuildStages({type,width,depth,seed=1,floor=0,directory=null,connected=false,suiteDemo=false,entranceWidth=1.67,addCollider=()=>{},onRoot}){
  const root=new THREE.Group(), batches=new Map(), tmp=new THREE.Object3D(), tint=new THREE.Color();
  root.name='interior-'+type+'-'+floor;
  onRoot?.(root);
  const zones=root.userData.roomZones=[];
  const random=rng(seed+floor*2591);
  const W=width/2-.15,D=depth/2-.15,H=3.8;
  const white=0xf8f6ed, steel=0x98a2a5, ink=0x242a2c, wood=0x83563c,oak=0xbd8e60;
  const palette=[0x385856,0x465767,0x81493d,0x586347,0x726451];
  const fabric=palette[Math.floor(random()*palette.length)];
  const timber=random()>.48?wood:0x664531;
  function draw(shape,x,y,z,w,h,d,color,material='matte',rx=0,ry=0,rz=0){
    const key=shape+':'+material;
    if(!batches.has(key)) batches.set(key,{shape,material,items:[]});
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,rz,'YXZ');tmp.updateMatrix();
    batches.get(key).items.push([tmp.matrix.clone(),color]);
  }
  const cushion=(...p)=>draw('cushion',...p);
  const box=(...p)=>draw('block',...p),cyl=(...p)=>draw('round',...p),oval=(...p)=>draw('bulb',...p);
  const flat=(x,y,z,w,d,mat,col=0xffffff)=>draw('plane',x,y,z,w,d,1,col,mat,-Math.PI/2);
  const face=(x,y,z,w,h,mat,angle=0)=>draw('plane',x,y,z,w,h,1,0xffffff,mat,0,angle);
  // Bake the contact layer dynamically for each floor: one extra draw, rather
  // than translucent planes intersecting one another under every furniture leg.
  const lightmap=document.createElement('canvas');
  const res=lightmap.width=lightmap.height=1024, lm=lightmap.getContext('2d');
  lm.setTransform(res/width,0,0,res/depth,res/2,res/2);
  function pool(x,z,w,d,col){
    lm.save();lm.translate(x,z);lm.scale(w/2,d/2);
    const g=lm.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
    lm.fillStyle=g;lm.fillRect(-1,-1,2,2);lm.restore();
  }
  function contact(x,z,w,d,amount=.14){
    lm.fillStyle='#1d1711';lm.globalAlpha=amount/5;
    for(let i=0;i<6;i++){
      const p=.04+i*i*.012;
      lm.beginPath();lm.roundRect(x-w/2-p,z-d/2-p,w+p*2,d+p*2,Math.min(w,d)*.12+p);
      lm.fill();
    }
    lm.globalAlpha=1;
  }
  function ground(x,z,w,d){
    pool(x+.075,z+.08,w*1.57+.53,d*1.57+.49,'#211a129b');
    contact(x,z,w,d,.22);
  }
  for(let side of [-1,1]){
    contact(side*W,0,.12,depth,.52);contact(0,side*D,width,.12,.46);
  }
  function bakeContacts(){
    const t=new THREE.CanvasTexture(lightmap);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
    const mat=new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,toneMapped:false});
    const decal=new THREE.Mesh(shapes.plane,mat);
    decal.name='interior-contact-lightmap';decal.userData.ownedSurface=true;
    decal.position.y=.034;decal.rotation.x=-Math.PI/2;decal.scale.set(width,depth,1);
    root.add(decal);
  }
  function solid(x,z,w,d){addCollider(x,z,w,d);ground(x,z,w,d);}
  function frame(x,y,z,w,h,image='mountain',angle=0){
    const s=Math.sin(angle),c=Math.cos(angle);
    box(x,y,z,w+.065,h+.065,.045,ink,'matte',0,angle);
    box(x+s*.025,y,z+c*.025,w,h,.015,white,'matte',0,angle);
    face(x+s*.034,y,z+c*.034,w*.91,h*.9,image,angle);
  }
  const labels={
    office:['开放办公区','会议室','会議室'], restaurant:['用餐区','后厨','厨房'],
    residence:['客厅与厨房','卧室','寝室'],hotel:['酒店大堂','客房','客室'],
    cinema:['影厅大堂',floor?'放映厅 · 候鸟来信':'放映厅 · 第一班车','上映室'],
    gallery:['主展厅','雕塑展厅','展示室'],library:['阅览室','藏书室','書庫'],store:['卖场','仓库','倉庫']
  };
  const [mainName,rearName,doorName]=labels[type]||labels.office;
  const cozy=['residence','hotel','restaurant'].includes(type);
  const [accent,doorEn,identity,secondary]=({
    office:[0x324749,'MEETING','設計事務所|DESIGN    STUDIO','制作室|MODEL    STUDIO'],
    restaurant:[0x843e2a,'KITCHEN','季節料理|SEASONAL    DINING','茶房|TEA    SALON'],
    residence:[0x575e4b,'BEDROOM','居間|LIVING    ROOM','書斎|PRIVATE    STUDY'],
    hotel:[0x343b37,'GUEST ROOM','ご案内|RECEPTION','ラウンジ|GUEST    LOUNGE'],
    cinema:[floor?0x214a49:0x6b2b32,'SCREEN','星映館|STARLIGHT    CINEMA','海の劇場|CINEMA    TWO'],
    gallery:[0x484d50,'SCULPTURE','山の記憶|MOUNTAIN    STUDIES','かたち|FORM    &    SPACE'],
    library:[0x35453b,'STACKS','図書室|READING    ROOM','資料室|SPECIAL    COLLECTIONS'],
    store:[0x315950,'STORAGE','食品売場|FOOD    MARKET','日用品|HOUSEHOLD    GOODS']
  })[type]||[0x324749,'MEETING','設計事務所|DESIGN','制作室|STUDIO'];
  const brass=0xb5945f, ash=0xe8d7ba, panel=cozy?0xdbc8aa:0xe2e1d9;
  const pi=Math.PI;
  function placard(x,y,z,w,name,rotation=0,light=false){
    const s=Math.sin(rotation),c=Math.cos(rotation),h=w*(light?.375:.25);
    box(x,y,z,w+.044,h+.044,.048,light?brass:ink,'metal',0,rotation);
    face(x+s*.026,y,z+c*.026,w,h,(light?'plate:':'sign:')+name,rotation);
  }
  const finish=type==='office'?'wool':['store','gallery','hotel','cinema'].includes(type)?'stone':'oak';
  flat(0,.012,0,width-.08,depth-.08,finish);
  box(0,H-.035,0,width-.09,.07,depth-.09,0xe9e6dc);
  if(['office','store','library'].includes(type))draw('plane',0,H-.072,0,width-.12,depth-.12,1,white,'ceiling',Math.PI/2);
  for(const side of [-1,1])box(side*(W-.018),.08,0,.038,.14,2*D,timber);
  box(0,.08,-D+.018,2*W,.14,.038,timber);
  // Independent interior lining closes the view behind the detached shell.
  for(const side of [-1,1]){
    box(side*(W+.055),1.87,0,.105,3.74,2*D+.15,panel);
    addCollider(side*W,0,.05,2*D);
  }
  box(0,1.864,-D-.055,2*W,3.728,.11,panel);
  addCollider(0,-D,width,.04);
  if(!connected||floor)addCollider(0,D,width,.05);
  else for(const side of [-1,1]){
    const opening=entranceWidth*.5;
    const span=W-opening;
    box(side*(opening+span*.5),1.87,D+.02,span,3.74,.11,panel);
    addCollider(side*(opening+span*.5),D,span,.11);
  }

  // A public room and two private rooms share a clear approach from the main entry.
  const split=D-.61*depth, rearDepth=D+split;
  const bathWidth=Math.min(3.65,Math.max(2.75,W*.57)), divider=W-bathWidth;
  const rearX=(divider-W)/2, rearZ=(-D+split)/2, rearW=divider+W;
  const washX=(W+divider)/2, mainZ=(D+split)/2;
  zones.push({x:rearX,z:rearZ,w:rearW,d:rearDepth,label:rearName},
    {x:washX,z:rearZ,w:bathWidth,d:rearDepth,label:'卫生间'},
    {x:0,z:mainZ,w:2*W,d:D-split,label:mainName});
  const wallColor=cozy?0xe4d8c1:0xe4e1d9;
  function foyer(){
    // A softly etched view behind the sliding doors, with metal sashes,
    // frosted safety bands, roller shades and the occupied elevator bay.
    if(!connected||floor){
    box(0,1.88,D+.078,2*W+.1,3.76,.04,ink);
    const sideW=(W-1.3)/3;
    face(0,1.824,D+.044,W*2,3.502,'window',pi);
    for(let s of [-1,1]){
      for(let j=0;j<3;j++){
        const x=s*(1.3+sideW*(j+.5));
        box(x,.185,D-.012,sideW,.37,.15,timber);
        box(x,.377,D-.015,sideW,.046,.22,ash);
        const drop=cozy?1.29+.3*(j%2):.64+j*.22;
        box(x,3.43-drop/2,D-.035,sideW-.07,drop,.052,cozy?0xc8aa82:0xd7d4c9);
        for(let k=.035;k<drop;k+=.058)box(x,3.43-k,D-.072,sideW-.09,.021,.03,cozy?0xc2a177:0xe6e1d4);
        box(s*(1.3+sideW*(j+1)),1.88,D-.025,.073,3.46,.14,ink);
        box(x,1.23,D+.024,sideW,.091,.022,0xe6e6dc);
      }
      box(s*1.30,1.72,D-.026,.086,3.42,.144,ink);
      box(s*.018,1.54,D-.008,.035,3.08,.055,ink);
      for(const y of [1.02,1.77])box(s*.188,y,D-.097,.042,.041,.145,steel,'metal');
      cyl(s*.188,1.39,D-.161,.042,.911,.042,steel,'metal');
      box(s*.65,1.371,D+.006,1.23,.136,.028,accent);
    }
    box(0,3.57,D-.004,2*W,.364,.26,timber);
    box(0,3.24,D-.042,2.63,.38,.155,ink);
    box(0,.072,D-.051,2.62,.118,.136,steel,'metal');
    }
    if(!floor){
      placard(0,3.24,D-.136,1.18,'出口|EXIT  •  1F',pi);
      flat(0,.021,D-1,2.99,1.82,'wool',0xc4beb4);
    }else{
      placard(0,3.24,D-.136,1.70,'エレベーター  →|EXIT    VIA    1F',pi);
    }
    const x=-W+.128,z=D-1.86;
    box(x,1.507,z,.22,3.014,2.764,accent);
    for(let s of [-1,1]){
      box(x+.125,1.236,z+s*.458,.046,2.444,.901,0x939594,'metal');
      box(x+.153,1.236,z+s*.937,.095,2.463,.062,steel,'metal');
    }
    box(x+.157,2.47,z,.103,.054,1.932,steel,'metal');
    box(x+.16,.04,z,.15,.046,1.93,steel,'metal');
    box(x+.149,1.34,z+1.151,.064,.572,.195,ink);
    placard(x+.159,1.928,z+1.151,.384,directory?(floor+1)+' F|LIFT':floor?'2 F|TO 1F':'1 F|TO 2F',pi/2);
    for(let s of [-1,1])cyl(x+.186,1.34+s*.088,z+1.151,.087,.024,.087,s===(floor?-1:1)?0xffdda0:steel,'lit',0,0,pi/2);
    placard(x+.155,2.732,z,1.32,directory?(floor+1)+' F   ◆   '+directory.length+' F|ELEVATOR':floor?'2F   ▼   1F|ELEVATOR':'1F   ▲   2F|ELEVATOR',pi/2);
    flat(x+1,.022,z,1.72,2.42,'stone',0xdfc8aa);
    addCollider(x,z,.42,2.732);contact(x,z,.33,2.77,.55);
  }
  foyer();
  yield;
  function divide(a,b,door,title){
    const half=.75;
    for(const [l,r] of [[a,door-half],[door+half,b]]){
      if(r-l<.01) continue;
      const x=(l+r)*.5;
      box(x,H/2,split,r-l,H,.12,wallColor);
      box(x,.08,split,r-l,.14,.16,timber);
      addCollider(x,split,r-l,.12);contact(x,split,r-l,.15,.5);
      box(x,.097,split+.083,r-l,.034,.035,brass,'metal');
      box(x,3.55,split+.108,r-l,.34,.13,cozy?timber:accent);
      box(x,3.365,split+.133,r-l,.025,.087,0xffe7b4,'lit');
      box(x,3.539,split-.11,r-l,.38,.133,accent);
      box(x,3.328,split-.115,r-l,.028,.096,0xffeed1,'lit');
    }
    box(door,(H+2.42)/2,split,half*2,H-2.42,.12,wallColor);
    for(const side of [-1,1]){
      box(door+half*side,1.23,split,.107,2.46,.288,timber);
      box(door+(half-.043)*side,1.208,split+.14,.014,2.415,.032,brass,'metal');
      box(door+(half+.123)*side,1.164,split-.11,.232,2.315,.064,wood);
      box(door+(half+.068)*side,1.142,split-.153,.031,.362,.038,brass,'metal');
      contact(door+half*side,split,.077,.15,.4);
    }
    box(door,2.434,split,half*2+.108,.109,.28,timber);
    box(door,3.551,split+.108,half*2,.34,.13,cozy?timber:accent);
    box(door,3.365,split+.133,half*2,.025,.087,0xffe7b4,'lit');
    box(door,3.539,split-.11,half*2,.38,.133,accent);
    box(door,3.328,split-.115,half*2,.028,.096,0xffeed1,'lit');
    box(door,.025,split,half*2,.022,.205,brass,'metal');
    placard(door,2.808,split+.095,1.34,title);
    placard(door,2.78,split-.097,1.317,floor?'ロビー|LOBBY  /  '+(floor+1)+'F':'出口|LOBBY  /  1F',pi);
  }
  const rearDoor=Math.min(.15,divider-1.1);
  divide(-W,divider,rearDoor,doorName+'|'+doorEn);divide(divider,W,washX,'お手洗い|RESTROOM');
  box(divider,H/2,rearZ,.12,H,rearDepth,wallColor);
  addCollider(divider,rearZ,.12,rearDepth);contact(divider,rearZ,.12,rearDepth,.48);
  flat(washX,.021,rearZ,bathWidth-.08,rearDepth-.02,'ceramic');
  face(washX,1.4,-D+.035,bathWidth-.07,2.8,'ceramic');
  face(divider+.064,1.4,rearZ,rearDepth-.08,2.8,'ceramic',Math.PI/2);
  face(W-.036,1.4,rearZ,rearDepth-.08,2.8,'ceramic',-Math.PI/2);
  box(W-.152,.786,-D+1.126,.206,.043,.073,steel,'metal');
  cyl(W-.218,.758,-D+1.126,.174,.129,.174,white,'matte',Math.PI*.5);
  box(divider+.138,1.53,-D+1.352,.099,.108,.598,steel,'metal');
  box(divider+.151,1.242,-D+1.352,.099,.556,.532,0x6b8d91);
  box(divider+.204,1.061,-D+1.352,.008,.043,.532,0xcdd2c4);

  // Washroom with a glazed bowl, open seat, flush tank, vanity, mirror and mixer tap.
  const tx=W-.72,tz=-D+.61,sx=divider+.75,sz=-D+.39;
  box(tx,.47,tz-.35,.52,.81,.255,white,'glaze');
  box(tx,.885,tz-.35,.54,.035,.27,white,'glaze');
  cyl(tx,.916,tz-.35,.095,.025,.065,steel,'metal');
  cyl(tx,.14,tz,.34,.26,.48,white,'glaze');
  draw('bowl',tx,.30,tz,.46,.25,.63,white,'glaze');
  cyl(tx,.428,tz,.35,.012,.47,0x9daeb0,'glaze');
  draw('rim',tx,.451,tz,.48,.65,.34,0xfafafa,'glaze',Math.PI/2);
  oval(tx,.63,tz-.282,.46,.56,.065,white,'glaze',-.08);
  solid(tx,tz-.08,.58,.90);
  box(sx,.435,sz,1.04,.76,.57,wood);
  box(sx,.84,sz,1.14,.07,.64,white,'glaze');
  draw('bowl',sx,.93,sz+.075,.65,.14,.43,white,'glaze');
  cyl(sx,1.003,sz+.075,.57,.009,.36,0xc1cdcd,'glaze');
  cyl(sx,1.01,sz+.075,.062,.012,.062,steel,'metal');
  cyl(sx,1.003,sz-.183,.045,.26,.045,steel,'metal');
  box(sx,1.13,sz-.10,.05,.05,.2,steel,'metal');
  box(sx,1.656,-D+.075,1.08,.94,.045,steel,'metal');
  face(sx,1.656,-D+.099,1.03,.892,'mirror');
  box(sx,2.18,-D+.12,.86,.055,.085,0xfff6e5,'lit');
  solid(sx,sz,1.13,.64);

  function washroom(){
    const x=divider+.378,z=rearZ+1.466;
    // A long washstand runs parallel to the entry lane. The central
    // approach and turn in front of the WC stay clear on both floors.
    box(x,.438,z,.612,.766,2.249,accent);
    box(x,.845,z,.703,.079,2.305,0xf4efe1,'glaze');
    for(let s of [-1,1]){
      const pz=z+s*.537;
      box(x+.313,.464,pz,.032,.668,1.033,timber);
      box(x+.356,.742,pz,.058,.024,.54,brass,'metal');
      draw('bowl',x+.071,.957,pz,.448,.144,.64,white,'glaze');
      cyl(x+.071,1.03,pz,.358,.012,.541,0xbbc5c6,'glaze');
      cyl(x+.071,1.039,pz,.052,.009,.052,steel,'metal');
      cyl(x-.195,1.036,pz,.036,.302,.036,steel,'metal');
      box(x-.095,1.178,pz,.232,.042,.04,steel,'metal');
      box(x-.227,1.785,pz,.045,1.034,.992,brass,'metal');
      face(x-.201,1.785,pz,.947,.985,'mirror',pi/2);
      box(x-.171,2.351,pz,.081,.054,.933,0xfff7dc,'lit');
      face(x-.298,1.417,pz,1.149,1.875,'wash',pi/2);
    }
    solid(x,z,.708,2.313);
    for(const p of [[sx+.366,sz+.141,.876],[x+.107,z,.89]]){
      const [a,b,y]=p;
      cyl(a,y+.092,b,.092,.178,.092,0x755137,'glaze');
      cyl(a,y+.144,b,.096,.053,.096,white);
      cyl(a,y+.205,b,.044,.049,.044,ink);
      box(a+.02,y+.24,b,.069,.017,.024,ink);
    }
    box(tx-.66,1.135,tz+.413,.049,2.241,2.01,0x797c76,'metal');
    box(tx-.66,1.185,tz+.413,.067,2.057,1.952,0xc6c3b3);
    box(tx-.66,2.267,tz+.413,.076,.066,2.01,ink,'metal');
    solid(tx-.66,tz+.413,.063,2.03);
    // Open stall door is parked by the side wall, not across the WC.
    box(W-.112,1.111,tz+2.017,.053,2.036,1.204,0xb2a585);
    box(W-.183,1.068,tz+2.529,.094,.054,.041,steel,'metal');
    const side=W-.159, railZ=rearZ+.04;
    box(side,1.43,railZ,.082,.92,.528,0xe8ece8,'glaze');
    box(side-.053,1.153,railZ,.027,.121,.418,0x424944,'metal');
    box(side-.062,1.061,railZ,.022,.184,.36,0xfff8de);
    cyl(side-.081,1.694,railZ,.064,.034,.064,0x77af8d,'lit',0,0,pi/2);
    box(side,.319,railZ,.348,.607,.462,steel,'metal');
    box(side,.629,railZ,.384,.043,.49,ink);
    solid(side,railZ,.36,.466);
    for(let y of [.16,.999,2.72]){
      const t=y===.999?.036:.073;
      box(washX,y,-D+.047,bathWidth-.112,t,.021,accent);
      for(const xx of [divider+.079,W-.06])box(xx,y,rearZ,.019,t,rearDepth-.06,accent);
    }
    box(washX,3.184,-D+.065,.902,.426,.114,white);
    for(let i=0;i<8;i++)box(washX,3.028+i*.045,-D+.124,.798,.019,.016,0x666c69);
    face(sx,1.13,-D+.043,1.63,2.107,'wash');
    for(let a of [-1,1]){
      box(sx+a*.229,.478,sz+.294,.441,.624,.033,timber);
      box(sx+a*.229,.735,sz+.318,.252,.024,.025,brass,'metal');
    }
  }
  washroom();
  if(connected&&type==='hotel'&&rearDepth>=6.3){addShower(root,W-.61,split-.843);yield;}
  yield;
  function foliage(x,y,z,scale){
    const colors=[0x315546,0x49603b,0x697543,0x4c6943,0x627b4b];
    for(let i=0;i<29;i++){
      const a=i*2.399, k=i/29, length=(.69-.38*k)*scale*(.68+random()*.38);
      draw('leaf',x,y+scale*(.19+.95*k),z,length,length,length,colors[i%5],'foliage',.24-k*.88,a,random()*.18);
    }
  }
  function plant(x,z,scale=1){
    draw('bowl',x,.245*scale,z,.49*scale,.46*scale,.49*scale,0xb5b19e);
    cyl(x,.46*scale,z,.501*scale,.054*scale,.501*scale,0x959584);
    cyl(x,.492*scale,z,.439*scale,.014*scale,.439*scale,0x443428);
    cyl(x,1.047*scale,z,.048*scale,1.137*scale,.048*scale,0x634936);
    foliage(x,.468*scale,z,scale);
    solid(x,z,.48*scale,.48*scale);
  }
  function light(x,z,pendant=false){
    pool(x,z,4.3,4.3,pendant?'#ffd18838':'#fffadd31');
    if(pendant){
      cyl(x,3.13,z,.018,1.24,.018,ink);
      draw('bowl',x,2.53,z,.55,.29,.55,0x544739,'metal',Math.PI);
      cyl(x,2.38,z,.49,.026,.49,0xffdb9a,'lit');
    }else{
      box(x,H-.108,z,1.46,.07,.52,0x989d98,'metal');
      box(x,H-.153,z,1.39,.031,.45,0xfff6e4,'lit');
    }
  }
  light(washX,rearZ-2.395);light(washX,rearZ+1.33);light(rearX,rearZ);
  light(divider-2.54,rearZ);
  if(rearW>9)light(rearX-3,rearZ);
  for(const x of [-W*.54,W*.54]) for(const z of [split+(D-split)*.26,split+(D-split)*.74])light(x,z,cozy);
  function fitCeiling(){
    for(let side of [-1,1]){
      const railX=side*1.702;
      box(railX,3.609,mainZ,.129,.094,2*D-rearDepth-.16,ink,'metal');
      for(let i=0;i<4;i++){
        const z=split+1.355+i*3.09;
        box(railX,3.532,z,.063,.119,.087,steel,'metal');
        cyl(railX,3.393,z,.174,.239,.174,ink,'metal',0,0,side*.364);
        cyl(railX+side*.042,3.28,z,.152,.018,.152,0xffedc2,'lit',0,0,side*.364);
        pool(railX+side*1.04,z,3.52,3.88,'#ffd48a45');
      }
      const x=side*W*.585;
      if(cozy){
        box(x,3.636,mainZ,5.441,.181,D-split-.568,0x4b372a);
        for(let i=-14;i<=14;i++)box(x+i*.187,3.52,mainZ,.119,.056,D-split-.622,i%3?wood:timber);
      }else{
        for(let z of [split+1.984,D-2.96]){
          box(x,3.671,z,1.785,.104,.571,0x9d9f95,'metal');
          for(let i=0;i<11;i++)box(x,3.609,z-.207+i*.041,1.609,.02,.018,ink,'metal');
        }
      }
      box(side*(W-.108),3.43,0,.244,.565,2*D,cozy?timber:accent);
      box(side*(W-.167),3.137,0,.106,.028,2*D,0xffefcd,'lit');
      for(let i=0;i<4;i++)face(side*(W-.022),1.651,split+1.41+i*3.154,3.02,2.921,'wash',-side*pi/2);
    }
    for(const x of [-7.9,-3.8,-1.45,1.87,5.04,7.73]){
      face(x,1.731,split+.075,2.21,3.24,'wash');
      face(x,1.729,-D+.029,2.324,3.311,'wash');
    }
    box(0,3.562,-D+.11,W*2,.326,.206,cozy?timber:accent);
    box(0,3.386,-D+.11,W*2,.026,.149,0xffe7c0,'lit');
  }
  fitCeiling();
  function table(x,z,w,d,top=oak,height=.75){
    box(x,height-.04,z,w,.08,d,top);
    if(top===oak||top===timber)flat(x,height+.002,z,w-.022,d-.022,'walnut',top===timber?0xa29285:0xffffff);
    box(x,height-.104,z,w-.145,.049,d-.156,ink,'metal');
    for(const a of [-1,1])for(const b of [-1,1])contact(x+a*(w/2-.095),z+b*(d/2-.095),.087,.087,.47);
    for(const a of [-1,1]) for(const b of [-1,1])box(x+a*(w/2-.095),height/2,z+b*(d/2-.095),.064,height-.06,.064,ink,'metal');
    solid(x,z,w,d);
  }
  function chair(x,z,side=1,office=false){
    const col=office?ink:fabric;
    cushion(x,.474,z,.5,.09,.47,col);
    cushion(x,.72,z+side*.215,.47,.48,.074,col,'matte',side*.09);
    if(office){
      cyl(x,.259,z,.07,.4,.07,steel,'metal');
      for(let i=0;i<3;i++)box(x,.083,z,.61,.044,.045,ink,'metal',0,i*Math.PI/3);
      for(let s of [-1,1])box(x+s*.245,.662,z,.05,.055,.35,ink);
    }else for(const a of [-1,1])for(const b of [-1,1])box(x+a*.195,.245,z+b*.18,.045,.446,.045,timber);
    ground(x,z,.55,.53);addCollider(x,z,.51,.481);
  }
  function monitor(x,z,height=.75,display='screen'){
    box(x,height+.012,z,.33,.024,.18,ink);
    box(x,height+.146,z-.044,.063,.265,.054,steel,'metal');
    box(x,height+.355,z,.68,.414,.047,ink);
    face(x,height+.355,z+.025,.646,.366,display);
    box(x+.279,height+.164,z+.026,.017,.005,.004,0x90d4ac,'lit');
    box(x,height+.018,z+.34,.45,.028,.15,ink);
    for(let i=0;i<4;i++)box(x,height+.034,z+.293+i*.031,.422,.009,.02,0x495052);
    oval(x+.324,height+.029,z+.324,.073,.044,.11,ink);
  }
  function sofa(x,z,w=2.55){
    for(const a of [-1,1])for(const b of [-1,1])box(x+a*(w*.5-.13),.106,z+b*.32,.075,.2,.075,timber);
    cushion(x,.278,z,w,.23,.92,fabric);
    cushion(x,.632,z-.372,w,.619,.21,fabric,'matte',-.10);
    for(const s of [-1,1]){
      cushion(x+s*(w/2-.095),.53,z,.19,.363,.93,fabric);
      cushion(x+s*(w*.25-.092),.474,z+.067,w*.5-.215,.164,.736,fabric);
      cushion(x+s*(w*.25-.092),.747,z-.21,w*.5-.215,.464,.18,fabric,'matte',-.16);
      cushion(x+s*(w*.5-.49),.76,z-.05,.38,.38,.17,s===1?0xc79d65:0xc6c2ae,'matte',-.3,0,s*.15);
    }
    solid(x,z,w,.93);
  }
  // Small details make individual seats visibly lived-in, without random
  // loose objects appearing in front of a door or over the walkable aisle.
  function cup(x,y,z,color=white){
    cyl(x,y+.009,z,.157,.016,.157,color,'glaze');
    cyl(x,y+.067,z,.095,.105,.095,color,'glaze');
    cyl(x,y+.121,z,.082,.004,.082,0x583426);
    draw('rim',x+.055,y+.065,z,.066,.071,.065,color,'glaze');
  }
  function journal(x,y,z,open=true,col=accent){
    const w=open?.43:.239;
    box(x,y+.019,z,w,.038,.303,col);
    box(x,y+.024,z,w-.008,.026,.313,ash);
    if(open){
      box(x,y+.039,z,w-.008,.005,.308,white);
      box(x,y+.043,z,.008,.005,.302,oak);
      for(let i=0;i<8;i++){
        box(x-.104,y+.043,z-.119+i*.024,.162,.002,.002,0x9c988c);
        box(x+.098,y+.043,z-.119+i*.024,.145,.002,.003,0x8c8b83);
      }
    }
  }
  function lamp(x,z,y=0){
    const tall=y===0, h=tall?1.477:.423, w=tall?.426:.305;
    cyl(x,y+.026,z,w*.776,.035,w*.776,ink,'metal');
    cyl(x,y+h*.5,z,.032,h,.032,brass,'metal');
    draw('bowl',x,y+h,z,w,w*.779,w,0xffe5b9,'lit',pi);
    cyl(x,y+h-w*.387,z,w*1.018,.016,w*1.018,brass,'metal');
    cyl(x,y+h+w*.387,z,w*.67,.014,w*.67,brass,'metal');
    if(tall){solid(x,z,w*.75,w*.75);pool(x,z,2.642,2.554,'#ffd69671');}
  }
  function vase(x,y,z,dark=false){
    const shade=dark?0x334540:0xd4c7a7;
    draw('bowl',x,y+.119,z,.224,.232,.224,shade,'glaze');
    draw('bowl',x,y+.269,z,.206,.072,.206,shade,'glaze',pi);
    cyl(x,y+.326,z,.135,.069,.135,shade,'glaze');
    for(let i=0;i<7;i++){
      const a=i*2.399,k=random()*.155+.21;
      draw('leaf',x,y+.311,z,k,k,k,0x516344,'foliage',-.235-i*.094,a);
      if(i%2){
        const tx=x+.12*Math.sin(a),tz=z+.12*Math.cos(a);
        cyl(tx,y+.614,tz,.011,.518,.011,0x5a6540);
        oval(tx,y+.886,tz,.105,.118,.102,i===3?0xeac4b3:0xf9efe0);
      }
    }
  }
  function cabinet(x,z,w,folders=false,decor=true){
    box(x,.102,z,w-.15,.167,.446,ink);
    box(x,.519,z,w,.687,.508,timber);
    box(x,.878,z,w+.051,.051,.566,ash);
    const count=Math.max(2,Math.ceil(w/.527));
    for(let i=0;i<count;i++){
      const px=x+(i+.5-count*.5)*w/count;
      box(px,.518,z+.262,w/count-.017,.641,.028,wood);
      box(px,.731,z+.282,.135,.019,.022,brass,'metal');
    }
    if(folders){
      for(let i=0;i<8;i++){
        const px=x-w*.326+i*.064;
        box(px,1.065,z,.058,.313,.263,[ink,0xbab5a9,0x494f52,accent][i%4]);
        box(px,1.113,z+.136,.045,.115,.012,white);
      }
      journal(x+w*.183,.906,z,false);
    }else if(decor){
      journal(x-.534,.912,z,false,wood);journal(x-.557,.952,z+.032,false,wood);
      vase(x+.537,.91,z,true);
    }
    solid(x,z,w,.54);
  }
  function model(x,z){
    // A miniature redevelopment massing study on a brass-edged plinth.
    table(x,z,2.137,1.085,timber,.91);
    box(x,.969,z,1.967,.104,.97,brass,'metal');
    box(x,1.036,z,1.935,.04,.932,0xe4dbbd);
    for(let i=-3;i<=3;i++)for(let j=-1;j<=1;j++){
      if(Math.abs(i+j)%3===1)continue;
      const tx=x+i*.266,tz=z+j*.266,h=.121+.52*random();
      box(tx,1.052+h/2,tz,.214,h,.202,i===0?oak:white);
      for(let a=.08;a<h-.03;a+=.091)box(tx,1.052+a,tz,.216,.017,.206,i===0?timber:0xb3bdbb);
    }
    for(let i=0;i<19;i++){
      const tx=x+i*.091-.829;
      cyl(tx,1.103,z+.409,.009,.088,.009,oak);
      oval(tx,1.152,z+.409,.081,.106,.091,i%2?0x566140:0x82906e);
    }
    box(x,.877,z+.553,.601,.126,.028,ink);
    for(let i=0;i<3;i++)box(x,.911-i*.035,z+.573,i===0?.324:.452,.008,.004,ash);
  }
  function kitchen(x,z,industrial=false,playable=false){
    const base=industrial?steel:timber;
    const surface=industrial?'metal':'matte';
    const w=3.1;
    box(x,.461,z,w,.85,.64,base,surface);
    box(x,.9,z,w+.06,.065,.69,0xd2cabe,'glaze');
    for(let i=-2;i<3;i++){
      const dx=x+i*.606;
      box(dx,.49,z+.328,.586,.724,.035,base,surface);
      box(dx,.735,z+.355,.26,.023,.042,0x45433d,'metal');
      if(i<=0){
        box(dx,1.986,z-.101,.59,.671,.431,industrial?steel:0xe4dfcd,surface);
        box(dx,1.721,z+.125,.222,.022,.04,ink,'metal');
      }
    }
    box(x+.92,.941,z,1,.018,.56,ink,'metal');
    for(const s of [-1,1]){
      cyl(x+.92+s*.23,.957,z,.349,.016,.349,0x636363,'metal');
      cyl(x+.92+s*.23,.969,z,.319,.013,.319,ink,'metal');
    }
    if(!playable){
      draw('bowl',x+.68,1.053,z,.36,.171,.36,steel,'metal');
      cyl(x+.68,1.142,z,.375,.026,.375,0x767e7c,'metal');
      cyl(x+.68,1.175,z,.082,.048,.082,ink);
    }
    box(x+.92,1.932,z,1.06,.162,.641,steel,'metal');
    box(x+.92,2.497,z-.126,.522,1,.35,steel,'metal');
    box(x-1,.939,z,.787,.024,.483,steel,'metal');
    box(x-1,.954,z,.679,.012,.382,0x626f74,'metal');
    cyl(x-1,1.103,z-.234,.042,.287,.042,steel,'metal');
    box(x-1,1.242,z-.116,.044,.049,.27,steel,'metal');
    if(playable)addStove(root,x,z);
    else{
      box(x-.16,.954,z,.459,.042,.36,oak);
      for(let i=0;i<3;i++)oval(x-.3+i*.144,1.033,z,.13,.121,.119,i===0?0xe89128:0xab4231);
    }
    solid(x,z,w,.66);
  }
  function bed(x,z){
    box(x,.22,z,1.984,.32,2.22,timber);
    cushion(x,.524,z,1.924,.3,2.12,0xf1ebe0);
    box(x,.706,z-.997,2.18,1.239,.13,timber);
    cushion(x,.669,z+.218,1.995,.19,1.65,0xe8e0d3);
    cushion(x,.762,z+.62,2.016,.085,.447,fabric);
    for(const s of [-1,1]){
      oval(x+s*.457,.771,z-.694,.872,.237,.51,white);
      box(x+s*1.34,.317,z-.719,.51,.571,.485,timber);
      cyl(x+s*1.34,.623,z-.719,.251,.04,.251,steel,'metal');
      cyl(x+s*1.34,.813,z-.719,.032,.36,.032,0xa38450,'metal');
      draw('bowl',x+s*1.34,1.019,z-.719,.378,.296,.378,0xf9dfad,'lit',Math.PI);
    }
    for(let s of [-1,1])solid(x+s*1.34,z-.719,.515,.49);
    solid(x,z,1.99,2.245);
    frame(x,2.08,-D+.065,1.618,.838,random()>.5?'bay':'ochre');
  }
  function counter(x,z,w=2.75,desk=false){
    box(x,.53,z,w,1,.786,timber);
    for(let i=.09;i<w;i+=.107)box(x-w/2+i,.53,z+.406,.044,.937,.05,wood);
    box(x,1.048,z,w+.11,.094,.892,0xd4d1c7,'glaze');
    monitor(x-.423,z-.151,1.098);
    box(x+.443,1.132,z+.054,.336,.07,.254,ink);
    box(x+.443,1.218,z+.056,.266,.132,.092,0x455d5e);
    if(desk){
      cyl(x+.91,1.136,z+.15,.201,.058,.201,ink);
      oval(x+.91,1.161,z+.15,.185,.178,.185,0xb39152,'metal');
      cyl(x+.91,1.264,z+.15,.051,.06,.051,0xb39152,'metal');
    }
    solid(x,z,w,.805);
  }
  function pantry(x,z){
    table(x,z,2.13,.753,timber,.91);
    box(x-.572,1.209,z-.05,.609,.578,.481,0x686d69,'metal');
    box(x-.572,1.293,z+.197,.534,.343,.04,ink);
    box(x-.572,1.474,z+.23,.53,.121,.08,0x6d7577,'metal');
    for(let i=-1;i<2;i++)cyl(x-.572+i*.132,1.482,z+.279,.055,.023,.055,i?ink:0xdc793f,'lit',pi/2);
    box(x-.572,.953,z+.164,.576,.058,.39,steel,'metal');
    for(let i of [-1,1]){
      cyl(x-.572+i*.093,1.331,z+.246,.042,.144,.042,steel,'metal');
      cup(x-.572+i*.093,.984,z+.239);
    }
    for(let i=0;i<4;i++){
      const dx=x+.048+i*.233;
      cyl(dx,1.073,z-.182,.179,.301,.179,i%2?white:accent,'glaze');
      cyl(dx,1.225,z-.182,.19,.039,.19,brass,'metal');
      cyl(dx,1.077,z-.182,.184,.078,.19,i%2?0xbd8e60:0xd5c8a5);
    }
    cup(x+.269,.918,z+.164);cup(x+.572,.918,z+.164,accent);
  }
  function shelf(x,z,books=true){
    const w=books?1.732:2.139;
    const paint=books?timber:0xe0e2dd;
    const cover=[0x61696b,0x616854,0x8f5d47,0xa2967c,0x344958,0x5d4135,0xddd7c5,0x9b7b50];
    const brands=[0x355d4f,0xc2994a,0xb84437,0x497993,0xe9ddc1];
    box(x,1.047,z-.189,w,2.019,.041,paint);
    for(let s of [-1,1])box(x+s*w/2,1.047,z,.053,2.019,.448,paint);
    for(let i=0;i<=5;i++){
      const base=.11+i*.381;
      box(x,base,z,w,.051,.441,paint);
      if(i===5)break;
      if(books){
        for(let dx=-w*.5+.05;dx<w*.5-.165;){
          const bw=.048+random()*.065, bh=.23+random()*.092;
          box(x+dx+bw*.5,base+.026+bh*.5,z,bw-.003,bh,.289,cover[Math.floor(random()*cover.length)]);
          if(random()>.32)box(x+dx+bw*.5,base+.092,z+.146,bw*.77,.012,.006,0xdbbf86);
          dx+=bw;
        }
      }else for(let j=0;j<12;j++){
        const px=x-w/2+.15+j*.167, pack=brands[(Math.floor(j/3)+i)%brands.length];
        if(i===0||i===3){
          cyl(px,base+.153,z,.129,.251,.129,pack,'glaze');
          cyl(px,base+.295,z,.059,.048,.059,0xeee7d5);
          cyl(px,base+.161,z,.131,.07,.131,white);
        }else{
          box(px,base+.173,z,.144,.286,.193,pack);
          box(px,base+.188,z+.099,.127,.04,.01,0xede1bd);
        }
      }
    }
    solid(x,z,w,.445);
  }
  function dinner(x,z){
    table(x,z,1.628,.967,timber);
    for(const s of [-1,1]) for(const a of [-1,1]){
      const px=x+a*.39,pz=z+s*.258;
      chair(px,z+s*.72,s);
      box(px,.755,pz,.612,.009,.363,0xd4c3a5);
      cyl(px,.779,pz,.26,.025,.26,white,'glaze');
      draw('bowl',px,.821,pz,.18,.074,.18,0x47322a,'glaze');
      cyl(px,.858,pz,.149,.006,.149,0xbb7844);
      for(const side of [-1,1])box(px+.196+side*.016,.768,pz,.009,.013,.284,0x493529);
      cyl(px-.214,.805,pz-s*.06,.088,.089,.088,0x526350,'glaze');
    }
    cyl(x,.851,z,.129,.189,.129,white,'glaze');
    for(let i=0;i<4;i++){
      const t=i*Math.PI/2;
      oval(x+.05*Math.sin(t),.988,z+.05*Math.cos(t),.06,.252,.062,0x516345,'matte',.527,t);
    }
    addCollider(x,z,1.49,1.743);
  }

  const left=-W*.563,right=W*.563;
  const rows=D-split>=7 ? [split+(D-split)*.313,split+(D-split)*.688]:[mainZ];
  const artZ=split+.137;
  const back=-D+.4;
  // The right-hand wall is the navigation landmark that remains visible
  // between the first row of displays and the clearly marked WC portal.
  const brandX=3.78;
  box(brandX,1.713,split+.093,4.784,3.206,.053,accent);
  for(const side of [-1,1]){
    const x=brandX+side*1.893;
    face(x,1.713,split+.123,.993,3.206,'slats');
    box(x-side*.503,1.713,split+.139,.023,3.206,.029,brass,'metal');
    face(x,1.713,split+.143,1.12,3.206,'wash');
  }
  placard(brandX,2.001,split+.166,2.136,floor?secondary:identity,0,true);
  cabinet(brandX,split+.447,2.561,type==='office'||type==='library');
  if(['office','library','store'].includes(type))face(-1.522,2.094,split+.103,.496,.496,'clock');
  if(type!=='store'&&type!=='residence'){
    box(left,1.721,split+.085,5.264,3.254,.031,accent);
    for(let i=-1;i<=1;i+=2)face(left+i*1.984,1.718,split+.104,1.252,3.248,'slats');
    box(left,3.214,split+.157,5.25,.103,.176,timber);
    box(left,3.155,split+.19,5.19,.022,.118,0xffe1aa,'lit');
    for(const x of [left-1.891,left,left+1.891])face(x,1.65,split+.108,1.985,2.996,'wash');
  }
  const runner=type==='hotel'||type==='office'||type==='library';
  if(runner){
    const under=type==='office'?'wool':'linen';
    flat(.057,.019,2.771,2.044,10.35,under,type==='office'?0xb8c5c6:0xd6c09f);
    for(const s of [-1,1])box(.057+s*1.025,.024,2.771,.018,.012,10.35,brass,'metal');
  }
  // Cross-aisle signs are above eye height; the route itself stays empty.
  for(const side of [-1,1])box(-3.196+side*.67,3.31,6.863,.021,.841,.021,ink,'metal');
  placard(-3.196,2.793,6.863,1.904,directory?'←   エレベーター|ALL  FLOORS':floor?'←   1F 出口|LIFT  TO  STREET':'←   エレベーター|LIFT  TO  2F');
  placard(-3.196,2.793,6.803,1.904,directory?'エレベーター   →|ALL  FLOORS':floor?'1F 出口   →|LIFT  TO  STREET':'エレベーター   →|LIFT  TO  2F',pi);
  if(type==='restaurant'||type==='hotel'){
    for(const side of [-1,1]){
      const x=(W-.081)*side;
      box(x,.582,mainZ,.047,1.154,(D-split)-.2,timber);
      box(x,1.165,mainZ,.085,.048,(D-split)-.2,oak);
      for(const z of rows){
        box(x-side*.049,2.416,z,.097,.513,.19,timber);
        box(x-side*.116,2.42,z,.1,.419,.115,0xffdeaa,'lit');
        face(x-side*.042,1.583,z,1.964,2.335,'wash',-side*Math.PI/2);
      }
    }
  }
  if(type==='arcade'||type==='pool'){
    venueInterior({id:type,box,cyl,solid,root,zones,W,D,floor,split});
  }else if(type==='cinema'){
    furnishCinema({root,floor,W,D,split,rearX,rearZ,rearW,divider,placard,plant,sofa,table,box,flat,cushion,solid,counter,cup,cyl,oval,frame});
  }else if(type==='restaurant'){
    kitchen(-W+1.805,back,true);
    const fridgeX=divider-.68;
    const playable=connected&&rearDepth>=6.3&&W>=7.9;
    if(playable){addFridge(root,fridgeX,back+.091);yield;}
    else{
      box(fridgeX,1.061,back+.091,1,2.082,.831,0xaab2b2,'metal');
      for(const a of [-1,1]){
        box(fridgeX+a*.243,1.094,back+.527,.467,1.971,.03,0xbfc8ca,'metal');
        box(fridgeX+a*.065,1.089,back+.56,.029,.63,.05,ink);
      }
    }
    solid(fridgeX,back+.091,1,.83);
    if(rearDepth>4.4)table(-W+1.82,rearZ+.29,2.871,.888,steel,.93);
    kitchen(-.31,back,true,playable);
    if(playable)yield;
    pantry(2.843,back+.084);
    if(rearDepth>5.5){
      table(3.601,rearZ,2.846,.953,steel,.93);
      for(let i=0;i<5;i++){
        const x=2.582+i*.477;
        for(let j=0;j<=i%3;j++)cyl(x,.953+j*.031,rearZ,.334,.035,.334,white,'glaze');
        draw('bowl',x,1.051+(i%3)*.031,rearZ,.187,.128,.187,accent,'glaze');
      }
    }
    frame(-4.046,1.886,-D+.06,1.487,1.826,'menu');
    for(const x of [left,right])for(const z of rows)dinner(x,z);
    frame(left,1.762,artZ,1.973,2.312,'menu');
    for(const side of [-1,1]){
      const x=side*2.587;
      light(x,3.126,true);
      plant(side*1.524,.363,1.055);
      if(!floor)dinner(x,3.121);
      else if(side<0)pantry(x,3.123);
      else{
        sofa(x,2.392,2.251);
        table(x,3.612,1.884,.777,timber,.419);
        cup(x-.492,.425,3.66,accent);cup(x+.492,.425,3.66,white);
        vase(x,.426,3.549,true);
      }
      frame(side*(W-.1),2.138,4.054,2.611,1.467,side>0?'bay':'ochre',-side*pi/2);
    }
    pantry(-7.931,3.798);
    for(let j=0;j<3;j++)plant(W-.576,1.696+j*2.537,.956+j*.113);
    if(W>=6)plant(-W+.536,split+.575);
  }else if(type==='hotel'||type==='residence'){
    const home=type==='residence';
    function sleepingBay(x){
      flat(x,.023,-D+1.899,3.536,3.307,'linen');
      face(x,1.706,-D+.042,3.515,3.298,'slats');
      face(x,1.706,-D+.044,3.31,3.298,'wash');
      bed(x,-D+1.239);
    }
    sleepingBay(-.566);
    if(!home&&floor)sleepingBay(-5.135);
    else{
      frame(-5.91,1.819,-D+.066,2.975,1.38,'bay');
      sofa(-5.94,-D+1.147);
      table(-5.94,-D+2.503,1.717,.587,oak,.414);
      journal(-6.354,.422,-D+2.503);
      cup(-5.559,.424,-D+2.503);
      lamp(-4.308,-D+1.145);
    }
    plant(-2.911,-D+.546,1.104);
    table(2.924,-D+.634,1.979,.876,timber);
    chair(2.829,-D+1.389);
    journal(2.873,.757,-D+.746);lamp(3.614,-D+.46,.757);
    frame(2.855,1.667,-D+.076,1.588,1.311,'mirror');
    const playableTV=!home&&connected&&W>=8.4;
    cabinet(-6.145,split-.588,3.179,false,!playableTV);
    if(playableTV){
      addTelevision(root,-6.145,split-.197,split-.895);
      journal(-5.92,.912,split-.565,false,wood);
      vase(-4.89,.91,split-.62,true);
      yield;
    }else frame(-6.145,1.755,split-.149,2.173,1.233,'mountain',pi);
    frame(-W+.071,1.8,rearZ,2.24,1.489,'ochre',pi/2);
    plant(-8.543,-D+1.609,1.247);
    const wardrobeX=divider-.784;
    box(wardrobeX,1.222,back,1.22,2.41,.673,timber);
    for(const s of [-1,1]){
      box(wardrobeX+s*.296,1.225,back+.35,.562,2.317,.042,wood);
      box(wardrobeX+s*.064,1.133,back+.384,.026,.354,.024,steel,'metal');
    }
    solid(wardrobeX,back,1.23,.679);
    if(home){
      face(left,1.743,split+.081,4.62,3.215,'ceramic');
      kitchen(left,split+.459);
      table(left,mainZ+.528,1.615,.882);
      for(const a of [-1,1])for(const b of [-1,1]){
        chair(left+a*.403,mainZ+.528+b*.694,b);
        cup(left+a*.403,.756,mainZ+.528+b*.212);
      }
      vase(left,.759,mainZ+.528);
      addCollider(left,mainZ+.528,1.56,1.667);
      if(floor){
        table(-2.55,2.963,2.219,.956,oak);
        monitor(-2.64,2.8);
        journal(-1.827,.757,2.961,false);
        lamp(-3.31,2.84,.757);chair(-2.64,3.689);
        shelf(-2.68,split+.516);
      }else{
        pantry(-2.684,2.971);
        shelf(-2.165,split+.532);
      }
      frame(-W+.088,1.8,3.451,3.57,1.89,'bay',pi/2);
      plant(-7.812,-1.607,1.402);
    }else{
      const suiteKitchen=suiteDemo&&floor===1&&connected&&W>=8.4&&rearDepth>=6.3;
      if(floor){
        pantry(-2.858,3.551);
        shelf(-7.925,1.311);
        sofa(left,1.335);
        lamp(-3.838,1.175);
      }else{
        counter(-3.225,3.243,3.28,true);
        placard(-3.225,.61,3.694,1.854,'フロント|RECEPTION');
        for(let side of [-1,1]){
          const cx=-6.136+side*.281;
          box(cx,.413,3.923,.492,.72,.334,side>0?0x725c50:accent);
          for(const s of [-1,1]){
            cyl(cx+s*.181,.069,3.923,.079,.098,.079,ink,'metal',pi/2);
            box(cx+s*.159,.417,4.099,.032,.702,.021,brass,'metal');
            box(cx+s*.095,.989,3.877,.027,.452,.024,steel,'metal');
          }
          box(cx,1.211,3.877,.241,.043,.055,ink);solid(cx,3.923,.498,.355);
        }
      }
      if(suiteKitchen){
        face(left,1.54,split+.067,4.13,2.81,'ceramic');
        kitchen(left,split+.438,false,true);
        yield;
        const fridge=left+2.232;
        addFridge(root,fridge,split+.438);
        solid(fridge,split+.438,1,.83);
        placard(left+.25,2.736,split+.113,1.37,'宿の台所|GUEST KITCHEN');
        yield;
      }else{
        frame(left,1.865,artZ,2.571,1.369,'bay');
        cabinet(left,split+.458,2.981);
      }
      plant(-W+.628,split+.756,1.299);
      plant(-1.937,split+.876,1.327);
      light(-3.199,3.181,true);
    }
    // Main seating group, with a clear line to the private-room doors.
    const loungeZ=2.078,loungeX=3.193;
    flat(loungeX,.026,loungeZ+.761,3.835,3.222,'linen',0xe2ccad);
    sofa(loungeX,loungeZ);
    table(loungeX,loungeZ+1.455,1.647,.668,timber,.424);
    for(let i=0;i<3;i++)box(loungeX-.363,.454+i*.046,loungeZ+1.46,.283,.044,.38,[ink,white,0x924d38][i],'matte',0,.048*i);
    cup(loungeX+.433,.43,loungeZ+1.44);
    lamp(loungeX+1.64,loungeZ);
    plant(1.534,loungeZ-.434,.923);
    plant(W-.626,loungeZ-.013,1.187);
    if(home){
      cabinet(6.668,6.222,2.909);
      shelf(7.53,2.268);
    }else{
      sofa(6.966,5.044,2.296);lamp(8.534,5.079);
      table(6.966,6.264,1.477,.68,oak,.437);
      vase(6.964,.439,6.244);
    }
    frame(W-.095,1.989,3.951,2.915,1.646,'ochre',-pi/2);
  }else if(type==='library'||type==='store'){
    const books=type==='library';
    if(books){
      const count=Math.floor((rearW-.45)/1.906);
      for(let i=0;i<count;i++)shelf(-W+1.103+1.906*i,back);
      for(const z of rows){
        table(left,z,2.599,1.028);
        for(const a of [-1,1])for(const b of [-1,1]){
          chair(left+a*.665,z+b*.725,b);
          journal(left+a*.665,.756,z+b*.253);
        }
        addCollider(left,z,2.309,1.785);
        shelf(right,z);
      }
      frame(left,1.774,artZ,2.471,1.225,'bay');
      cabinet(left,split+.431,2.573,true);
      for(const z of rows)lamp(left,z,.768);
      for(const side of [-1,1]){
        const isShelf=(side>0)===(floor===0);
        const x=side*(isShelf?3.384:2.658);
        if(isShelf){
          shelf(x,2.866);
          placard(x,2.263,2.862,1.466,floor?'建築|ARCHITECTURE':'文学|LITERATURE');
          box(x,2.119,2.84,.026,.235,.025,ink);
        }else{
          table(x,3.211,2.369,1.096,timber);
          for(let s of [-1,1]){
            journal(x+s*.677,.759,3.151);chair(x+s*.657,4.019,1);
          }
          lamp(x,3.221,.755);
        }
      }
      plant(1.611,.528,1.004);plant(-1.55,.435,1.079);
      plant(7.853,4.666,1.436);
      shelf(-6.976,-5.518);shelf(-4.991,-5.518);shelf(3.553,-5.518);
      table(-3.636,-7.593,2.625,.953,oak);
      chair(-3.512,-6.841);journal(-3.735,.752,-7.587);
      lamp(-2.86,-7.572,.757);
      frame(-W+.082,1.817,4.041,2.919,1.71,'draft',pi/2);
      frame(W-.082,1.817,4.041,2.919,1.71,'mountain',-pi/2);
    }else{
      for(let i=0;i<Math.floor((rearW-.45)/.748);i++){
        const sc=-W+.588+i*.748, stack=2+Math.floor(random()*3);
        for(let j=0;j<stack;j++){
          const y=.284+j*.525;
          box(sc,y,back,.693,.516,.63,0xbc9563);
          box(sc,y,back,.092,.519,.636,0xd7b77b);
          box(sc-.172,y,back+.318,.172,.106,.006,white);
        }
        solid(sc,back,.693,.63);
      }
      for(const z of rows)shelf(right,z,false);
      for(const x of [left,left-2.286])shelf(x,split+.498,false);
      box(-6.556,2.317,split+.383,4.581,.444,.173,accent);
      placard(-6.556,2.318,split+.504,1.507,floor?'暮らし|LIVING':'毎日特価|DAILY  PICKS');
      frame(-2.841,1.778,split+.123,1.71,2.129,floor?'bay':'ochre');
      shelf(-6.619,2.814,false);
      shelf(-6.619,5.894,false);
      counter(-2.874,3.185,2.739);
      placard(-2.874,.613,3.636,1.647,'お会計|CHECKOUT');
      // Each sales floor has a different central display: fresh produce
      // in low crates downstairs, or tea-services and gifts upstairs.
      const px=2.807,pz=3.192;
      box(px,.412,pz,2.212,.779,1.214,timber);
      solid(px,pz,2.236,1.238);
      for(let i=-1;i<=1;i++)for(let j=0;j<2;j++){
        const x=px+i*.727,z=pz+.289-j*.588,y=.843+j*.179;
        box(x,y-.117,z,.703,.269,.577,oak);
        box(x,y+.019,z,.636,.011,.504,wood);
        box(x,y-.151,z+.295,.233,.097,.018,white);
        if(floor){
          for(let k=-1;k<=1;k++){
            const a=x+k*.194;
            for(let n=0;n<3;n++)cyl(a,y+.051+n*.036,z-.112,.179,.027,.179,i===1?accent:ash,'glaze');
            cup(a,y+.039,z+.102,i===1?white:accent);
          }
        }else{
          const hue=[0xb64833,0xd88d35,0x7c913d,0x9d6031,0x78852b,0xca5e26][i+1+3*j];
          for(let k=0;k<5;k++)for(let h=0;h<4;h++){
            const a=x-.238+k*.119,b=z-.176+h*.119;
            oval(a,y+.083,b,.119,.125,.12,hue);
            cyl(a,y+.148,b,.011,.029,.011,0x57482d);
          }
        }
      }
      placard(px-.388,.577,pz+.633,1.196,floor?'食器|TABLEWARE':'旬の果物|FRESH  FRUIT');
      table(-4.827,-5.236,3.361,1.067,steel,.842);
      monitor(-4.631,-5.337,.848);chair(-4.631,-4.469);
      for(let i=0;i<3;i++){
        const x=2.189+.655*i;
        box(x,.372,-6.444,.636,.696,.602,0xb08b62);
        box(x,.372,-6.444,.082,.702,.622,0xd7b579);
        solid(x,-6.444,.641,.613);
      }
      for(const side of [-1,1])frame(side*(W-.082),1.837,3.117,2.536,1.722,side>0?'bay':'ochre',-side*pi/2);
    }
  }else if(type==='gallery'){
    const art=['mountain','ochre','bay'];
    for(let i=0;i<3;i++){
      const x=[-6.83,-.179,3.973][i];
      frame(x,1.724,-D+.065,i===1?3.286:2.315,1.812,art[i]);
    }
    for(const a of [-1,1])for(const z of [split+(D-split)*.26,split+(D-split)*.67]){
      frame(a*(W-.08),1.707,z,1.793,1.578,art[Math.floor(random()*3)],-a*Math.PI/2);
    }
    const works=[[-2.871,3.498],[2.739,2.638],[-W+2.713,rearZ+.684],[2.891,rearZ-1.541],[-2.108,rearZ+.284]];
    for(const [i,[x,z]] of works.entries()){
      box(x,.114,z,1.01,.177,1.01,ink);
      box(x,.568,z,.927,.791,.927,0xe1ddd3);
      box(x,.974,z,.91,.026,.913,brass,'metal');
      solid(x,z,1.013,1.013);
      const patina=[0x5b8177,0xaa703f,0x4b5457][(floor+i)%3];
      switch((i+floor)%3){
        case 0:
          draw('rim',x,1.668,z,1.026,1.427,.828,patina,'metal',0,.558,.286);
          draw('rim',x,1.63,z,1.12,1.334,1.041,patina,'metal',.249,1.857,-.269);
          break;
        case 1:
          for(let j=0;j<18;j++){
            const a=j*.149;
            box(x,1.024+j*.066,z,.827,.064,.413,j%3===0?patina:brass,'metal',0,a);
          }
          break;
        default:
          cyl(x,1.643,z,.044,1.328,.044,ink,'metal');
          for(let j=0;j<6;j++){
            const k=j*.719;
            oval(x+.134*Math.cos(k),1.117+j*.196,z+.117*Math.sin(k),.863-j*.081,.25,.56,patina,'metal',0,k,.079);
          }
      }
      box(x,.758,z+.473,.263,.131,.022,brass,'metal');
      for(let j=0;j<3;j++)box(x,.786-j*.027,z+.487,j===2?.101:.192,.008,.004,ink);
      cyl(x,3.49,z,.204,.443,.204,ink,'metal');
      cyl(x,3.249,z,.187,.043,.187,0xfff3df,'lit');
      pool(x,z,3.312,3.312,'#ffecc55d');
    }
    for(let side of [-1,1]){
      const x=side*5.635;
      box(x,.263,6.307,2.615,.493,.497,accent);
      box(x,.536,6.307,2.709,.081,.567,timber);
      solid(x,6.307,2.606,.559);
      frame(x,2.048,9.893,1.457,1.228,'bay',pi);
      box(x,1.587,9.967,2.563,3.087,.109,accent);
      solid(x,9.967,2.563,.109);
    }
    frame(left,1.769,artZ,2.518,1.687,floor?'mountain':'ochre');
  }else{
    // Design office: meeting room visible on axis from the lobby, flanked
    // by storage, the material library, and a kitchenette for visitors.
    const conferenceX=-.862,conferenceZ=-D+2.337;
    const seats=floor?4:3;
    const wide=seats*1.101;
    table(conferenceX,conferenceZ,wide+.36,1.179,oak);
    for(let a=0;a<seats;a++)for(const side of [-1,1]){
      const x=conferenceX+(a+.5-seats*.5)*1.066;
      chair(x,conferenceZ+side*.841,side,true);
      journal(x,.757,conferenceZ+side*.341,a%2===0);
      cup(x+.351,.757,conferenceZ+side*.319,a===1?accent:white);
    }
    box(conferenceX,.801,conferenceZ,.392,.088,.26,ink);
    cyl(conferenceX,.859,conferenceZ,.065,.042,.065,steel,'metal');
    box(conferenceX,1.773,-D+.071,5.284,3.114,.075,accent);
    box(conferenceX,1.867,-D+.142,3.638,1.907,.084,ink);
    face(conferenceX,1.867,-D+.186,3.529,1.79,floor?'screen':'draft');
    for(const s of [-1,1])face(conferenceX+s*2.184,1.776,-D+.118,.808,3.107,'slats');
    box(conferenceX,2.994,conferenceZ,3.298,.077,.338,ink,'metal');
    box(conferenceX,2.95,conferenceZ,3.211,.027,.296,0xfff2d5,'lit');
    for(const s of [-1,1])box(conferenceX+s*1.207,3.348,conferenceZ,.014,.693,.014,ink,'metal');
    cabinet(-6.318,back,3.116,true);
    frame(-6.321,1.926,-D+.073,2.618,1.482,'bay');
    plant(-4.268,back+.298,1.294);
    pantry(3.656,back+.066);
    plant(divider-.598,back+.272,1.312);
    shelf(-7.682,rearZ+1.873);
    frame(divider-.119,1.823,rearZ+.42,2.911,1.734,'mountain',-pi/2);
    for(const x of [left,right])for(const z of rows){
      table(x,z,2.988,1.056,floor?oak:0xd2c6af);
      box(x,1.036,z-.447,2.94,.562,.058,fabric);
      for(const s of [-1,1]){
        const deskX=x+s*.713;
        monitor(deskX,z-.151,.75,random()>.51?'draft':'screen');
        chair(deskX,z+.743,1,true);
        box(x+s*1.19,.341,z,.398,.657,.748,0xaaaead);
        for(let i=0;i<3;i++)box(x+s*1.19,.208+i*.189,z+.39,.158,.02,.028,ink);
        cup(deskX-.354,.756,z+.112,s===1?accent:white);
        journal(x+s*1.276,.756,z+.106,false,s===1?timber:ink);
      }
      box(x,.842,z-.054,.132,.189,.12,0x5f684e);
      for(let i=0;i<3;i++)cyl(x+i*.026-.022,.979,z-.042,.017,.263,.017,i?ink:oak,'matte',0,0,(i-1)*.131);
      addCollider(x,z+.252,2.462,1.352);
    }
    frame(left,1.779,artZ,2.563,1.536,floor?'draft':'mountain');
    cabinet(left,split+.428,3.407,true);
    plant(-W+.603,split+.665,1.451);
    plant(-2.261,split+.694,1.19);
    plant(6.306,.183,1.07);
    frame(-W+.066,1.869,1.744,2.744,1.767,'draft',pi/2);
    frame(W-.066,1.813,4.022,3.319,1.786,'bay',-pi/2);
    for(let i=0;i<3;i++)shelf(-8.566,.057+i*2.331);
    model(2.732,3.323);
    if(floor){
      // The upper studio has a materials table instead of a reception.
      table(-2.862,3.667,2.498,1.031,oak,.933);
      for(let i=0;i<5;i++){
        const x=-3.731+.267*i;
        box(x,.998,3.665,.248,.124,.676,[timber,ash,ink,steel,accent][i]);
        box(x,1.066,3.876,.181,.012,.08,white);
      }
      lamp(-1.87,3.711,.938);
    }else{
      counter(-2.862,3.667,2.581,true);
      chair(-2.725,2.955,-1,true);
      placard(-2.862,.621,4.115,1.592,'受付|FRONT  DESK');
    }
    for(const [x,z] of [[-4.422,4.117],[4.419,3.411]])plant(x,z,1.173);
  }

  yield;
  bakeContacts();
  for(const {shape,material,items} of batches.values()){
    const mesh=new THREE.InstancedMesh(shapes[shape],surface(material),items.length);
    mesh.name='interior-'+shape+'-'+material;
    for(let i=0;i<items.length;i++){
      mesh.setMatrixAt(i,items[i][0]); mesh.setColorAt(i,tint.set(items[i][1]));
    }
    mesh.receiveShadow=material!=='lit'&&material!=='wash';
    root.add(mesh);
    yield;
  }
  return root;
}

// Queue shader compilation off the first doorway interaction. Use one dummy
// instance per shader family, not a room, atlas or offscreen render. The
// renderer caches each variant on a long-lived material shared by all rooms.
const contactSample=new THREE.MeshBasicMaterial({map:new THREE.Texture(),transparent:true,depthWrite:false,toneMapped:false});
const panelSample=new THREE.MeshBasicMaterial({map:contactSample.map,toneMapped:false});
export function addInteriorPrograms(probe){
  const unit=shapes.plane;
  for(const name of ['matte','foliage','lit','oak','wash','screen']){
    const mesh=new THREE.InstancedMesh(unit,surface(name),1);
    mesh.setColorAt(0,new THREE.Color(0xffffff));
    probe.add(mesh);
  }
  probe.add(new THREE.Mesh(unit,contactSample),new THREE.Mesh(unit,panelSample));
}

// The rear-facing glazing is frosted. The impression of the opposite street
// follows the selected light, not the view through a surveyed real window.
const clockByTime={afternoon:[15,40],golden:[17,20],blue:[18,30],night:[21,10],rain:[19,25]};
let roomTime='afternoon';
const glassTints={
  afternoon:['#becfd5','#e3e6e1','#838e8e','#acb9bd','#909897','#c5d1cd','#677c86','#f1dfba','#54685188','#eeeee053','#ffffed48','#657b8124'],
  golden:['#b0bed0','#ffdbb2','#68564a','#bea38b','#8d776b','#d6b393','#534a4c','#ffe4ac','#574b2ac0','#fce3cf32','#fff0d444','#683d3723'],
  blue:['#303b70','#a4a2b7','#404755','#606782','#464e64','#676987','#192c43','#ffdd99','#213047be','#9ba4bc3c','#dbdff51f','#373d532c'],
  night:['#0d1933','#384356','#202439','#1d263d','#141c2c','#344356','#142133','#ffce8b','#0c1c25b0','#4d5b722d','#cee4ff16','#0e132114'],
  rain:['#27334f','#647684','#343e46','#34455a','#223243','#455268','#152337','#ecc895','#182535cc','#8598aa34','#eaf7ff15','#1a2a391c']
};
function paintWindow(canvas,time){
  const n=canvas.width,h=canvas.height,c=canvas.getContext('2d'),rnd=rng(17);
  const [sky1,sky2,base,haze,near,strip,dark,lit,trees,fog,line,rib]=glassTints[time];
  // One low-resolution backdrop + one filter pass. Applying blur per pane
  // causes seconds of queued GPU work on integrated graphics.
  const w=canvas.width/3,bh=canvas.height/3,backing=document.createElement('canvas');
  backing.width=Math.ceil(w);backing.height=Math.ceil(bh);
  const b=backing.getContext('2d');b.scale(1/3,1/3);
  const fill=(x,y,w,d,col)=>{b.fillStyle=col;b.fillRect(x,y,w,d);};
  const gradient=b.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,sky1);gradient.addColorStop(.62,sky2);gradient.addColorStop(1,base);
  fill(0,0,n,h+2,gradient);
  for(let layer=0;layer<2;layer++){
    for(let x=-50;x<n;){
      const w=120+rnd()*157,y=56+layer*123+rnd()*173;
      fill(x,y,w,h,layer?near:haze);fill(x+17,y-32,w*.7,32,layer?near:haze);
      for(let fy=y+15;fy<h;fy+=45){
        fill(x,fy-4,w,5,strip);
        for(let fx=x+6;fx<x+w-24;fx+=31)fill(fx,fy,24,32,rnd()>.76?lit:dark);
      }
      x+=w+7;
    }
  }
  b.fillStyle=trees;
  for(let i=0;i<116;i++){
    b.beginPath();b.arc(rnd()*n,h-rnd()*86,59,0,Math.PI*2);b.fill();
  }
  c.fillStyle=base;c.fillRect(0,0,n,h);
  c.save();c.filter='blur(7px)';c.drawImage(backing,-17,-16,n+34,h+32);c.restore();
  c.fillStyle=fog;c.fillRect(0,0,n,h);
  for(let x=0;x<n;x+=6){
    c.fillStyle=line;c.fillRect(x,0,1.5,h);c.fillStyle=rib;c.fillRect(x+2,0,.85,h);
  }
  c.fillStyle=time==='afternoon'?'#f8fff858':'#d8e6e618';
  for(let y=0;y<h;y+=3)c.fillRect(0,y,n,.48);
  if(time==='rain'){
    c.fillStyle='#d4e6f532';c.strokeStyle='#c1dff965';c.lineWidth=1.2;
    for(let i=0;i<1260;i++){
      const x=n*rnd(),y=h*rnd(),r=.8+2.1*rnd();
      c.beginPath();c.ellipse(x,y,r,r*1.49,0,0,Math.PI*2);c.fill();
      if(i%12===0){c.beginPath();c.moveTo(x,y);c.lineTo(x+4,y-r*34);c.stroke();}
    }
  }
}
function paintClock(canvas,time){
  const c=canvas.getContext('2d'),[h,m]=clockByTime[time];
  const disc=(r,color)=>{c.beginPath();c.fillStyle=color;c.arc(0,0,r,0,Math.PI*2);c.fill();};
  c.save();c.translate(384,384);
  disc(379,'#282f2f');disc(351,'#faf6ea');
  c.fillStyle='#414640';
  for(let i=0;i<60;i++){c.fillRect(-4,-312,i%5===0?13:5,i%5===0?50:20);c.rotate(Math.PI/30);}
  c.save();c.fillStyle='#303735';c.rotate(Math.PI*m/30);c.fillRect(-10,-257,20,271);c.restore();
  c.rotate(Math.PI*(h+m/60)/6);c.fillStyle='#303735';c.fillRect(-15,-178,30,205);
  disc(20,'#b04838');c.restore();
}
export function syncInteriorTime(time){
 if(roomTime===time||!Object.hasOwn(clockByTime,time))return;
 roomTime=time;
 for(const [key,paint] of [['clock',paintClock],['window',paintWindow]]){
   const map=surfaces.get(key)?.map;
   if(map){paint(map.image,time);map.needsUpdate=true;}
 }
}
