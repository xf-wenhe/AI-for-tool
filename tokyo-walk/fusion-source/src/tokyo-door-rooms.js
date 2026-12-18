import * as THREE from 'three';
import { addTelevision, addShower, addStove, addFridge } from 'city/tokyo-home-props';
import { detailPublicRoom } from 'city/tokyo-foyer-details';
import { splitOpeningWall,stairReservation } from 'city/tokyo-building-plan';

const unit=new THREE.BoxGeometry(1,1,1);
const materials=new Map(),signCache=new Map(),signQuad=new THREE.PlaneGeometry(1,1);
const palette={paper:0xe4ded1,warm:0xf0e9d9,'shared-wall':0xffffff,oak:0xa56d43,cedar:0x795141,stone:0xb8aca1,green:0x415c48,tile:0x6c7169,
  black:0x343738,steel:0x929797,glass:0x6c827f,white:0xf4f2e8,wine:0x713a34,gold:0xae9066,brick:0x864d3c,blue:0x48789b,
  bottle:0x467250,linen:0xd9c7a9,straw:0xc9ac63,tomato:0xb54e36,cream:0xffffef,olive:0x61744c,plum:0x61444b,
  ceramic:0xdedbc6,orange:0xc98a43,soda:0x346752};
function sceneSign(key,lines,bg='#483132',fg='#fff1d3'){
  if(signCache.has(key))return signCache.get(key);
  const image=document.createElement('canvas');image.width=512;image.height=256;
  const ctx=image.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,512,256);
  ctx.strokeStyle=fg;ctx.globalAlpha=.54;ctx.lineWidth=2;ctx.strokeRect(14,14,484,228);ctx.globalAlpha=1;
  ctx.fillStyle=fg;ctx.font='bold 54px "Yu Gothic",sans-serif';ctx.fillText(lines[0],36,90,445);
  ctx.fillRect(40,110,429,2);ctx.font='600 29px "Yu Gothic", sans-serif';
  for(let j=1;j<lines.length;j++)ctx.fillText(lines[j],36,116+j*42,445);
  const texture=new THREE.CanvasTexture(image);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;
  const mat=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});
  signCache.set(key,mat);return mat;
}
function vestibuleTile(){
  // Repeat one small shared material on metre-space floor positions. In a
  // linked storefront the texture does not stretch to fill an entire room.
  const name='vestibule-tile';
  if(materials.has(name))return materials.get(name);
  const image=document.createElement('canvas');image.width=image.height=512;
  const ctx=image.getContext('2d'),texels=ctx.createImageData(512,512);
  let key=0x371882;
  for(let z=0,i=0;z<512;z++)for(let x=0;x<512;x++,i+=4){
    key=(Math.imul(key,1664525)+1013904223)>>>0;
    const a=x%128,b=z%128,u=x>>7,v=z>>7;
    const variation=((u*37+v*19+u*v*7)%11)-5;
    const tone=a===0||b===0?108:a===1||b===1?181:a===127||b===127?236:
      217+variation+Math.sin(x*.023+z*.017)*2.3+(key%13)-6+(key%914===0?12:key%237===0?-14:0);
    texels.data[i]=tone;texels.data[i+1]=tone-1;texels.data[i+2]=tone-7;texels.data[i+3]=255;
  }
  ctx.putImageData(texels,0,0);
  const map=new THREE.CanvasTexture(image);map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,color:palette.tile,roughness:.83});
  mat.name='米制门厅水磨石';
  mat.onBeforeCompile=shader=>{
    const uv='#include <uv_vertex>';
    const gate='varying float vVestibuleFloor;\n';
    shader.vertexShader=gate+shader.vertexShader.replace(uv,uv+'\n vVestibuleFloor=0.;\n#ifdef USE_INSTANCING\n if(instanceMatrix[3].y<-.02 && normal.y>.98){vMapUv=(instanceMatrix*vec4(position,1.)).xz/2.40+.5;vVestibuleFloor=1.;}\n#endif\n');
    const mapCode='#include <map_fragment>';
    shader.fragmentShader=gate+shader.fragmentShader.replace(mapCode,
      '#ifdef USE_MAP\n if(vVestibuleFloor>.5) diffuseColor.rgb*=texture2D(map,vMapUv).rgb*1.66;\n#endif\n');
  };
  materials.set(name,mat);
  return mat;
}
function material(key){
  if(key==='vestibule-tile')return vestibuleTile();
  if(!materials.has(key)){
    const lit=key==='light',c=palette[key]??0xffe9bf;
    materials.set(key,lit?new THREE.MeshBasicMaterial({color:c}):new THREE.MeshStandardMaterial({color:c,roughness:key==='steel'?.41:.83,metalness:key==='steel'?.39:0}));
  }
  return materials.get(key);
}
export function addCompactRoomPrograms(group){
  group.add(new THREE.InstancedMesh(unit,material('stone'),1),new THREE.InstancedMesh(unit,material('light'),1));
}
const roomNames={
  restaurant:['炭火小店','吧台席','备餐区'],store:['便利店','卖场','冷柜区'],residence:['公共玄关','公寓走廊','住户门厅'],
  office:['接待大堂','办公等候区','办公内走廊'],hotel:['临街大堂','接待和等候','客房走廊'],gallery:['临街展厅','小展厅','后厅'],
  library:['街角书屋','选书区','阅览座'],cinema:['放映厅大堂','影厅等候区','售票处']
};
export function makeCompactRoom({type,width,depth,floor=0,sample=false,entranceWidth,addCollider,storeys=1,seed=0,architecture=null,guestSuite=false}){
  const root=new THREE.Group();root.name=(architecture?'street-fit-':'compact-tokyo-')+type;
  const level=architecture?.levels[floor],W=width*.5,D=depth*.5,H=level?level.ceil-level.feet:2.72;
  const pieces=new Map(),reserved=architecture?stairReservation(architecture,.085):null;
  let furniture=false;
  const prevents=(x,z,w,d,ry=0)=>{
    if(!furniture||!reserved)return false;
    const xr=(Math.abs(w*Math.cos(ry))+Math.abs(d*Math.sin(ry)))*.5;
    const zr=(Math.abs(w*Math.sin(ry))+Math.abs(d*Math.cos(ry)))*.5;
    const streetZ=z-D;
    const r=reserved;
    return x+xr>r.x0&&x-xr<r.x1&&streetZ+zr>r.z0&&streetZ-zr<r.z1+.70;
  };
  function box(x,y,z,w,h,d,k,ry=0){
    if([w,h,d].some(k=>!Number.isFinite(k)||k<=.002)||prevents(x,z,w,d,ry))return;
    if(!pieces.has(k))pieces.set(k,[]);
    pieces.get(k).push([x,y,z,w,h,d,ry]);
  }
  const hit=(x,z,w,d)=>{if(w>.02&&d>.02&&!prevents(x,z,w,d))addCollider(x,z,w,d);};
  function slab(y,thickness,k,cut){
    const lay=(x0,x1,z0,z1)=>box((x0+x1)*.5,y,(z0+z1)*.5,x1-x0,thickness,z1-z0,k);
    if(!cut){lay(-W,W,-D,D);return;}
    const s=architecture.stair,z0=D+s.rear,z1=D+s.front;
    lay(-W,s.x0,-D,D);lay(s.x1,W,-D,D);
    lay(s.x0,s.x1,-D,z0);lay(s.x0,s.x1,z1,D);
  }
  function caption(key,lines,x,y,z,w,h,rotation=0,bg,fg){
    const mat=sceneSign(key,lines,bg,fg);
    const mesh=new THREE.Mesh(signQuad,mat);mesh.position.set(x,y,z);
    mesh.rotation.y=rotation;mesh.scale.set(w,h,1);root.add(mesh);
    return mesh;
  }
  const panel=(x,z,w,d,col='oak',height=.89)=>{box(x,height*.5,z,w,height,d,col);hit(x,z,w,d);};
  function stool(x,z,col='cedar'){
    box(x,.525,z,.34,.068,.34,col);
    for(const a of [-1,1])for(const b of [-1,1])box(x+a*.116,.25,z+b*.116,.042,.5,.042,'black');
    hit(x,z,.33,.33);
  }
  function shelf(x,z,w,d,h,kind='paper'){
    box(x,h*.5,z,w,h,d,kind);
    for(let h0=.20;h0<h-.1;h0+=.29)box(x,h0,z,w+.016,.036,d+.04,'oak');
    hit(x,z,w,d);
  }
  function detailWall(x,z,d,ry,col='green'){
    box(x,1.53,z,.58,.63,.032,'oak',ry);
    box(x+(ry?.027:0),1.53,z+(ry?0:d),.519,.57,.019,col,ry);
    box(x+(ry?.039:0),1.41,z+(ry?0:d+.012),.35,.065,.012,'white',ry);
  }
  const low=type==='residence'&&!floor;
  if(architecture)slab(-.049,.10,low?'tile':architecture.styles.bed,floor>0);
  else box(0,-.039,0,width,.079,depth,low?'tile':type==='restaurant'||type==='library'?'oak':'stone');
  if(low){
    const end=Math.min(1.27,depth*.3),length=depth-end;
    box(0,.028,-D+length*.5,width-.08,.066,length,'oak');
    box(0,.044,D-end,width-.08,.06,.082,'cedar');
    for(let k=-W+.17;k<W-.1;k+=.21)box(k,.063,-end*.5,.007,.004,length,'cedar');
    const shoeDepth=Math.min(.32,W*.21),cabinetX=-W+shoeDepth*.5+.08;
    if(width>=2.24){
      panel(cabinetX,D-.79,shoeDepth,1.07,'paper',.92);
      for(let a=0;a<3;a++)box(cabinetX+.085,.889-a*.23,D-.79,.031,.031,.22,'gold');
      box(W-.14,1.46,D-.62,.09,.97,.43,'glass');
    }
  }else if(!architecture){
    for(let z=-D+.48;z<D;z+=.48)box(0,.003,z,width-.06,.005,.011,'tile');
    for(let x=-W+.48;x<W;x+=.48)box(x,.004,0,.011,.006,depth-.04,'tile');
  }
  if(architecture)slab(H-.04,.08,'paper',floor===0);
  else box(0,H-.04,0,width,.08,depth,'paper');
  for(const s of [-1,1]){box(s*(W-.041),H*.5,0,.082,H,depth,'warm');box(s*(W-.084),.057,0,.018,.114,depth-.08,'cedar');hit(s*(W-.023),0,.046,depth);}
  box(0,H*.5,-D+.046,width,H,.092,'warm');hit(0,-D+.046,width,.092);
  const half=floor?0:entranceWidth*.5;
  if(architecture){
    const cuts=level.openings.map(h=>({...h,y0:h.y0-level.feet,y1:h.y1-level.feet}));
    const front=D-architecture.wallDepth*.5-.003;
    for(const m of splitOpeningWall(-W,W,0,H,cuts))
      box((m.x0+m.x1)*.5,(m.y0+m.y1)*.5,front,m.x1-m.x0,m.y1-m.y0,architecture.wallDepth,'shared-wall');
    for(const win of level.windows){
      const w=win.x1-win.x0,y0=win.y0-level.feet,y1=win.y1-level.feet,at=(win.x0+win.x1)*.5;
      for(const x of [win.x0-.022,win.x1+.022])box(x,(y0+y1)*.5,D-.083,.046,y1-y0+.085,.139,'steel');
      box(at,y0-.017,D-.121,w+.082,.059,.29,architecture.styles.bed);
      box(at,y1+.019,D-.083,w+.087,.049,.141,'steel');
      for(let j=1;j<=win.mullions;j++)box(win.x0+j*w/(win.mullions+1),(y0+y1)*.5,D-.029,win.post,y1-y0,.046,'steel');
    }
    // Window openings are visually transparent, never a traversable hole.
    for(const s of [-1,1]){const span=W-half;hit(s*(half+span*.5),D-.034,span,.07);}
    if(!floor){
      box(0,architecture.doorH-level.feet+.051,D-.074,entranceWidth+.105,.09,.153,'cedar');
      box(0,.004,D-.209,entranceWidth-.07,.012,.355,'black');
      for(const dz of [.056,.356])box(0,.011,D-dz,entranceWidth-.096,.0023,.012,'steel');
    }
  }else{
    for(const s of [-1,1]){const span=W-half;box(s*(half+span*.5),H*.5,D-.035,span,H,.07,'paper');hit(s*(half+span*.5),D-.035,span,.07);}
    if(!floor){
      box(0,H-.111,D-.061,entranceWidth+.06,.209,.122,'cedar');
      box(0,H-.298,D-.126,.46,.124,.025,'green');box(0,H-.29,D-.147,.28,.052,.011,'light');
      box(0,.001,D-.226,entranceWidth-.068,.007,.391,'black');
    }
  }
  for(let i=0;i<Math.min(5,Math.max(2,Math.floor(depth/1.82)));i++){
    const q=Math.min(5,Math.max(2,Math.floor(depth/1.82))),z=D-(i+.53)*depth/q;
    box(0,H-.11,z,Math.min(width*.45,1.12),.095,.38,'paper');
    if(architecture&&!floor&&!i){
      // The nearest fixture sits above the actual door, parallel to the
      // street diffuser. Reuse the existing ceiling/lens and steel batches.
      const w=Math.min(width*.45,1.12),lens=Math.min(width*.42,1.02);
      for(const v of [-1,1])box(v*(w*.5-.018),H-.159,z,.036,.03,.371,'steel');
      box(0,H-.171,z,lens-.025,.009,.249,'light');
    }else box(0,H-.166,z,Math.min(width*.42,1.02),.014,.3,'light');
  }
  const back=Math.max(.62,Math.min(depth*.3,1.7));
  if(architecture){
    const s=architecture.stair,z=D+s.front+.24;
    const side=width<=4.04?Math.PI/2:0;
    caption(floor?'public-stair-one':'public-stair-two',floor?['階 段 ↓','1F 玄関 / EXIT']:['階 段 ↑','2F / STAIRWAY'],
      Math.min(W-.18,floor?s.highX:s.lowX),Math.min(2.34,H-.16),z,.52,.255,side,'#364849','#edf5da');
    // Apartments enter into a shared lobby, not a random resident's flat.
    if(type==='residence'&&!floor&&width>=3.6){
      const x=-W+.16,z=D-1.37;
      box(x,.985,z,.28,.75,1.18,'steel');
      for(let h=0;h<3;h++)for(let i=0;i<5;i++)box(x+.145,.728+h*.241,z-.469+i*.229,.029,.211,.199,'black');
      box(x+.074,1.58,z-.492,.17,.306,.253,'black');
      box(x+.167,1.636,z-.489,.011,.101,.161,'light');
      hit(x,z,.31,1.2);
    }
  }
  furniture=true;
  const suite=guestSuite&&architecture&&width>=12&&depth>=14;
  if(suite){
    // Only this labelled public demonstration wing has apartment fixtures.
    // Furniture lives in actual metre-space, preserving the entrance face,
    // front windows and the full protected footprint of the two stairs.
    const tvX=-W+.5*W-.78,tvZ=1.38, bathX=W-.88,bathZ=-1.35;
    box(tvX,1.54,tvZ+.22,3.21,3.02,.126,'oak'); hit(tvX,tvZ+.22,3.21,.126);
    panel(tvX,tvZ-.31,3.04,.586,'cedar',.884);
    box(tvX,.921,tvZ-.31,3.14,.074,.648,'oak');
    addTelevision(root,tvX,tvZ,tvZ-.76);
    panel(tvX,-2.70,2.38,.64,'green',.43);
    box(tvX,.62,-2.981,2.42,.52,.15,'green');
    box(tvX-.67,.46,-2.69,.66,.14,.56,'paper');
    box(tvX+.58,.46,-2.69,.67,.142,.56,'cedar');
    panel(1.15,-2.63,1.16,.68,'oak',.39);
    addShower(root,bathX,bathZ);
    box(bathX+.58,1.255,bathZ-.12,.121,2.48,2.43,'tile');
    hit(bathX+.58,bathZ-.12,.121,2.43);
    box(bathX-.51,.025,bathZ-.63,1.39,.021,2.12,'tile');
    box(bathX-.89,1.02,bathZ-1.55,1.63,2.02,.12,'paper');
    hit(bathX-.89,bathZ-1.55,1.63,.12);
    if(floor===1){
      const cookX=-3.39,cookZ=-D+1.14,fridgeX=-.68;
      panel(cookX,cookZ,3.10,.67,'oak',.903);
      box(cookX,.921,cookZ,3.17,.067,.73,'tile');
      box(cookX,1.47,cookZ-.392,3.18,1.04,.082,'tile');
      for(let j=-2;j<=2;j++)box(cookX+j*.597,.714,cookZ+.357,.264,.029,.03,'steel');
      box(cookX+.87,1.986,cookZ,1.06,.16,.53,'steel');
      addStove(root,cookX,cookZ);
      addFridge(root,fridgeX,cookZ);
      hit(fridgeX,cookZ,1,.829);
      caption('public-guest-kitchen',['宿 の 台 所','2F / GUEST KITCHEN'],cookX+.299,2.41,cookZ-.35,1.42,.39,0,'#456255','#fbf2d4');
    }
  }else if(type==='restaurant'&&!floor&&width<2.55){
    // A true narrow stand-up shop. Adding stools here would block the door,
    // so use a wall-side ledge and a little wall menu.
    const side=storeys>1?1:seed%2?-1:1;
    const rear=-D+.38,front=D-Math.min(1.25,depth*.45),len=Math.min(2.7,front-rear);
    if(len>.37){
      const x=side*(W-.193),z=front-len*.5;
      box(x,.99,z,.34,.071,len,'cedar');hit(x,z,.31,len);
      for(const t of [-.32,.32])if(len>.86){
        box(x,.853,z+t*len,.20,.244,.046,'steel');box(x,1.034,z+t*len,.19,.017,.149,'linen');
        box(x,1.107,z+t*len,.09,.125,.082,'green');
      }
      caption('yakitori-narrow',['立 ち 飲 み','串焼き と 温かいお茶'],side*(W-.087),1.762,z,Math.min(.96,len),.52,-side*Math.PI*.5,'#5b3531','#ffe4bf');
      box(side*(W-.11),2.115,z,.1,.09,Math.min(1.03,len),'light');
    }
  }else if(type==='restaurant'&&!floor){
    const side=storeys>1?1:seed%2?-1:1;
    const count=Math.min(6,Math.max(0,Math.floor((depth-1.16)/.83)));
    const length=count*.76;
    if(count){
      const x=side*(W-.50),z=D-1.23-length*.5;
      panel(x,z,.65,length,'cedar',.92);box(x,.958,z,.76,.074,length+.10,'oak');
      for(let j=0;j<count;j++){
        const t=D-1.58-j*.76,stoolX=x-side*.57;
        if(Math.abs(stoolX)>.51)stool(stoolX,t,'wine');
        if(j%2===0){
          box(x+side*.084,1.022,t,.27,.079,.18,'paper');
          box(x-side*.113,.999,t,.054,.006,.28,'black');
          box(x+side*.221,1.08,t+.21,.085,.18,.085,'brick');
        }
      }
      const end=-D+Math.max(.53,(depth-length)*.33);
      shelf(side*(W-.19),end,.26,Math.min(depth*.19,1.19),1.67,'cedar');
      box(side*(W-.412),2.15,z,.56,.19,Math.min(length,.99),'steel');
      for(let row=0;row<2;row++)for(let j=0;j<Math.min(9,count+3);j++){
        const x0=side*(W-.135),zt=z+(j-(Math.min(9,count+3)-1)*.5)*.116;
        const bottle=j%5===0?'plum':j%2?'bottle':'oak';
        box(x0,1.33+row*.28,zt,.094,.124,.08,bottle);
        box(x0-side*.012,1.437+row*.28,zt,.056,.071,.052,bottle);
        box(x0-side*.048,1.337+row*.28,zt,.015,.059,.061,'linen');
      }
      box(side*(W-.126),1.26,z,.25,.056,Math.min(length,2.05),'cedar');
      box(side*(W-.126),1.55,z,.25,.056,Math.min(length,2.05),'cedar');
      for(let j=0;j<count;j++){
        const t=D-1.58-j*.76;
        box(x,.992,t,.29,.028,.245,'linen');
        box(x,.995,t,.188,.032,.161,'ceramic');
        box(x-side*.11,1.035,t+.157,.072,.119,.072,'green');
        box(x+side*.081,1.00,t+.128,.013,.022,.201,'black');
        if(j%2===1)box(x+side*.215,1.029,t-.152,.10,.11,.1,'straw');
      }
      if(length>1.25){
        caption('yakitori-menu',['炭 火 焼 き','ねぎま　　つくね　　ししとう','お茶・ごはんは奥のカウンターへ'],
          side*(W-.096),2.315,z-.22,Math.min(1.94,length*.58),.86,-side*Math.PI*.5);
        box(side*(W-.45),2.455,z-.17,.35,.105,Math.min(length*.7,1.99),'cedar');
      }
    }
    if(width>=3.25){
      const signX=-side*(W-.097),z0=D-Math.min(2.38,depth*.31);
      caption('yakitori-side',['今 日 の お 品 書 き','炭火串　　だし巻き　　焼きおにぎり','小さな店です。先にお掛けください'],
        signX,1.657,z0,Math.min(1.53,depth*.38),.83,side*Math.PI*.5,'#59412f','#ffe5b2');
      for(let k=0;k<Math.min(3,Math.floor(depth/2.5));k++)
        if(depth*.17+k*1.27<D+z0)box(-side*(W-.083),.99,z0-k*1.27,.036,.073,.928,'cedar');
      box(-side*(W-.068),1.698,z0-.92,.064,.52,.15,'black');
    }
    if(depth>4.3&&width>2.75){
      const kitchenSide=side*(W-.4);
      box(kitchenSide,1.31,-D+.31,.69,.061,.45,'steel');
      box(kitchenSide,1.236,-D+.224,.47,.083,.13,'black');
      box(kitchenSide,1.78,-D+.097,.62,.533,.101,'tile');
      for(let t=0;t<4;t++)box(kitchenSide-.25+t*.16,1.36,-D+.327,.037,.061,.197,'black');
    }
  }else if(type==='store'&&!floor&&width<2.44){
    const len=Math.min(depth-1.33,2.88),z=-D+.29+len*.5;
    if(len>.4){
      const x=W-.239;hit(x,z,.32,len);
      box(x+.115,.93,z,.052,1.71,len,'steel');
      for(let i=0;i<4;i++){
        const y=.34+i*.36;box(x,y,z,.344,.032,len,'paper');
        for(let j=0;j<Math.min(17,Math.floor(len/.13));j++){
          const t=-D+.36+j*.129;
          box(x-.063,y+.12,t,.139,.173+(j%3)*.024,.095,['blue','gold','paper','green','plum'][j%5]);
          box(x-.139,y+.117,t,.016,.065,.063,'white');
        }
      }
      caption('market-counter-narrow',['小さな売店','お茶 ・ 飲み物'],W-.099,2.11,z,Math.min(len,.94),.51,-Math.PI*.5,'#3b5a51','#fbffe0');
    }
  }else if(type==='store'&&!floor){
    const x=W-.335,backRun=Math.max(.67,depth-1.9),z=-D+backRun*.5+.20;
    const count=Math.max(1,Math.ceil(backRun/.76)),step=backRun/count,front=x-.292;
    // Facing the aisle, trays are open volumes; a thin back panel and
    // individual products preserve real depth rather than a printed wall.
    box(x+.243,.961,z,.09,1.85,backRun,'steel');hit(x,z,.59,backRun);
    box(x,.098,z,.54,.196,backRun,'tile');
    box(x,1.855,z,.59,.115,backRun,'steel');
    for(let j=0;j<count;j++){
      const f=z-backRun*.5+(j+.5)*step,cold=j<count*.45;
      box(x,.995,f-step*.5+.023,.57,1.79,.043,'steel');
      for(let k=0;k<5;k++){
        const h=.29+.303*k;
        box(x,h,f,.59,.055,step-.022,'steel');
        box(front-.009,h+.012,f,.033,.049,step-.036,cold?'white':'paper');
        for(let q=0;q<8;q++){
          const i=(q+2*j+k+seed)%8;
          const color=['tomato','gold','bottle','linen','orange','blue','plum','cream'][i];
          const dz=f+(q-3.5)*(step*.96/8),yy=h+.13+((i+q)%3)*.019;
          if(cold){
            box(x-.168,yy,dz,.108,.155+(i%3)*.044,.059,color);
            box(x-.164,yy+.093+(i%3)*.023,dz,.057,.027,.041,i%2?'cream':'black');
            box(x-.226,yy,dz,.009,.055,.045,'white');
          }else{
            box(x-.13,yy-.018,dz,.163,.182,.071,color);
            box(x-.214,yy-.006,dz,.014,.06,.051,i%3?'cream':'blue');
          }
        }
      }
      if(cold)box(front-.021,1.743,f,.032,.041,step-.055,'light');
    }
    if(depth>=4){
      const f=D-1.64;
      caption('market-shelf',['飲 み 物　・　お や つ','おにぎり / お茶 / 季節の新商品'],W-.082,2.16,f,1.12,.53,-Math.PI*.5,'#35675c','#eaffde');
    }
    if(width>=4.8&&depth>=6.8){
      const rear=storeys>1?-D+back*.83+1.18:-D+.77,front=D-1.64;
      const aisleX=-Math.min(W-.65,1.72),length=Math.min(3.8,front-rear),endZ=rear+length*.5;
      box(aisleX,.86,endZ,.083,1.63,length,'steel');
      hit(aisleX,endZ,.86,length);
      for(const s of [-1,1])for(let k=0;k<5;k++){
        const y=.22+k*.29,x0=aisleX+s*.232;box(x0,y,endZ,.442,.048,length,'paper');
        for(let j=0;j<Math.ceil(length/.142);j++){
          const f=endZ-length*.5+(j+.51)*.142;
          if(f>endZ+length*.5-.05)continue;
          box(x0,y+.119,f,.23,.157+(k+j)%3*.028,.097,['soda','orange','blue','cream','plum','tomato'][j%6]);
          box(x0+s*.118,y+.12,f,.01,.052,.065,'white');
        }
      }
      box(aisleX,.92,endZ+length*.5,.68,1.39,.058,'green');
    }
    if(width>=2.8){
      const p=-W+.35,t=D-.87;
      panel(p,t,.62,1.05,'green',.94);
      box(p+.01,.983,t,.68,.067,1.08,'oak');
      box(p+.133,1.131,t-.27,.34,.22,.13,'black',Math.PI*.5);
      for(let j=0;j<4;j++)box(p,1.014,t+.12+j*.105,.123,.078,.083,j%2?'brick':'blue');
      box(p-.071,.77,t+.52,.241,.6,.09,'linen');
      box(p+.32,1.04,t-.11,.141,.102,.18,'ceramic');
      box(p,1.33,t-.28,.246,.235,.32,'black');
      box(p+.126,1.37,t-.28,.015,.129,.203,'glass');
      if(width>=3.45)caption('market-checkout',['お 会 計','温かいお弁当・セルフレジ'],p+.27,2.236,t+.43,.68,.315,0,'#3c7150','#f4ffe7');
    }
    if(width>=3.1&&depth>=3.9){
      const left=D-2.28;
      caption('market-entrance',['いらっしゃいませ','本日のお弁当はこちら'], -W+.088,1.602,left,.91,.54,Math.PI*.5,'#45735b','#fffee8');
      box(-W+.09,1.19,left,.073,.057,1.0,'steel');
      box(-W+.13,1.063,left+.292,.074,.22,.288,'paper');
    }
    if(width>=4.1&&depth>=4.8){
      const rear=storeys>1?-D+back*.83+1.02:-D+.77,front=D-1.74,len=Math.min(2.37,front-rear);
      if(len>=.67)shelf(-W+.39,rear+len*.5,.72,len,1.38,'paper');
    }
  }else if(type==='residence'){
    if(width>=2.7&&depth>=3.4){
      const x=W-.111,z=D-depth*.52;
      box(x,1.03,z,.112,1.29,Math.min(1.38,depth*.34),'steel');
      for(const q of [-1,0,1])for(const v of [-1,0,1])box(x-.064,1.08+v*.267,z+q*.317,.032,.232,.282,'paper');
    }
    if(sample&&!floor&&width>=3.05&&depth>=4.3&&storeys===1){
      panel(-W+.322,-D+.92,.53,1.27,'cedar',.50);
      box(-W+.31,.567,-D+.92,.58,.16,1.28,'green');
      box(.19,.448,-D+.78,.67,.896,.42,'oak');hit(.19,-D+.78,.67,.42);
    }else{
      box(0,1.03,-D+.087,Math.min(width*.58,1.15),2.06,.047,'cedar');
      box(.31,.96,-D+.119,.116,.036,.024,'gold');
      detailWall(0,-D+.107,.018,0,'steel');
    }
  }else if(detailPublicRoom({type,width,depth,W,D,H,seed,floor,storeys,entranceWidth,root,box,hit,back,panel,shelf,detailWall,caption,architecture})){
    // A purpose-specific public room has furnished the shell.
  }else if(width>=2.58){
    const x=W-.49,deep=depth>=3.7;
    const zz=deep?D-.84:-D+.47;
    panel(x,zz,.79,Math.min(1.27,depth*.38),type==='hotel'?'cedar':'oak',.95);
    box(x,.98,zz,.85,.063,Math.min(1.29,depth*.38),'oak');
    box(x+.15,1.117,zz-.244,.134,.231,.326,'black',Math.PI*.5);
    if(deep){
      const left=-W+.33;panel(left,-D+.84,.55,1.23,'green',.37);
      box(left,.447,-D+.84,.57,.16,1.25,'green');
      box(left-.24,.656,-D+.84,.12,.55,1.27,'green');
    }
  }
  furniture=false;
  if(storeys>1){
    const x=-W+.092,z=-D+back*.83;
    box(x,1.08,z,.093,2.18,Math.min(1.14,back*1.12),'steel');
    box(x+.052,1.12,z,.009,2.04,.025,'black');box(x+.058,1.61,z+.416,.021,.236,.138,'black');
    box(x+.072,1.63,z+.416,.017,.042,.048,'light');
    root.userData.lift={x:Math.min(0,-W+.72),z};
  }
  const names=roomNames[type]||roomNames.office;
  root.userData.roomZones=[{x:0,z:-D+back*.5,w:width-.14,d:back,label:low?(sample?'样板玄关':'共用走廊'):names[2]},
    {x:0,z:-.37,w:width-.14,d:depth-back-.49,label:low&&!sample?'公共门厅':names[1]},
    {x:0,z:D-.68,w:width-.1,d:1.36,label:low?'共用玄关':names[0]}];
  if(suite){
    const p=root.userData.roomZones;
    p.unshift({x:W-1.31,z:-1.33,w:2.46,d:3,label:'样板淋浴间'});
    if(floor===1)p.unshift({x:-2.05,z:-D+1.53,w:5.4,d:2.78,label:'样板厨房'});
    // The first two generic indices are used by the floor-guide default
    // stops; in the demonstration suite both still point to walkable zones.
  }
  const dummy=new THREE.Object3D();
  for(const [k,list] of pieces){
    const finish=k==='tile'&&architecture&&!floor&&type==='store'?'vestibule-tile':k;
    const mesh=new THREE.InstancedMesh(unit,material(finish),list.length);
    for(let i=0;i<list.length;i++){
      const [x,y,z,w,h,d,yaw]=list[i];dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);
      dummy.scale.set(w,h,d);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    if(k==='shared-wall'&&architecture){
      const paint=new THREE.Color(architecture.finish).lerp(new THREE.Color(0xf0eadf),.26);
      for(let i=0;i<list.length;i++)mesh.setColorAt(i,paint);
      mesh.instanceColor.needsUpdate=true;
    }
    mesh.receiveShadow=true;root.add(mesh);
  }
  root.userData.sample=sample;
  return root;
}
