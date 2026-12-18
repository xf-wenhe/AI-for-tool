// Original observation lounges. They are imagined spaces and heights, not
// claims that visitors can enter these buildings or find an actual observatory.
import * as THREE from 'three';
import { bake } from 'city/world';

export const DECKS=[
  {id:'osm-852000385',name:'青玻璃回廊',tower:'东急歌舞伎町塔',height:131,
    note:'从东侧看影院和中央路。楼下的红色拱门在右前方。',yaw:-2.018,code:'01',kind:'blue',
    floor:0x575e63,metal:0x2c3e4a,wood:0x885136,fabric:0x277070,light:0xffdfa1},
  {id:'osm-145495557',name:'织光之茧',tower:'新宿西口 · 茧之塔',height:118,
    note:'交织的窗框围住街区，北面能看见損保大楼。',yaw:-1.216,code:'02',kind:'white',
    floor:0xc3aa85,metal:0xdad8cf,wood:0x85513a,fabric:0x995038,light:0xffe5b6},
  {id:'osm-137626285',name:'西岸的画室',tower:'損保日本总部大楼',height:145,
    note:'隔着中央通与茧之塔对望，夜晚的街灯像一张星图。',yaw:-2.17,code:'03',kind:'art',
    floor:0x826448,metal:0x292e32,wood:0x57392b,fabric:0x38565e,light:0xffcd86}
];
export const DECK_BY_ID=new Map(DECKS.map(place=>[place.id,place]));

const unit=new THREE.BoxGeometry(),panel=new THREE.PlaneGeometry(),stone=new THREE.CylinderGeometry(1,1,1,16);
const cache=new Map();
function finish(key,factory){
  if(!cache.has(key))cache.set(key,factory());
  return cache.get(key);
}
function surface(color,metal=.02,rough=.64){
  return finish(color+':'+metal+':'+rough,()=>new THREE.MeshStandardMaterial({color,metalness:metal,roughness:rough}));
}
const glow=color=>finish('lamp'+color,()=>new THREE.MeshBasicMaterial({color,toneMapped:false}));
const glass=finish('glass',()=>new THREE.MeshBasicMaterial({color:0xc8efff,transparent:true,opacity:.036,
  depthWrite:false,side:THREE.DoubleSide}));
function card(def,type){
  return finish(def.id+type,()=>{
    const c=document.createElement('canvas');c.width=1024;c.height=512;
    const ctx=c.getContext('2d'),art=type==='art';
    ctx.fillStyle=art?'#ece5ce':'#152c31';ctx.fillRect(0,0,1024,512);
    if(art){
      ctx.save();
      ctx.beginPath();ctx.rect(54,46,916,410);ctx.clip();
      const sky=ctx.createLinearGradient(0,46,0,456);
      sky.addColorStop(0,'#a2c8d4');sky.addColorStop(1,'#edcfab');
      ctx.fillStyle=sky;ctx.fillRect(54,46,916,410);
      ctx.fillStyle='#c75636';ctx.beginPath();ctx.arc(728,203,94,0,Math.PI*2);ctx.fill();
      for(let r=0;r<4;r++){
        ctx.fillStyle=['#8d9b9a','#597c81','#3c5d68','#20363d'][r];
        ctx.beginPath();ctx.moveTo(0,512);
        for(let x=0;x<=1050;x+=8){
          let y=205+r*53+35*Math.sin(x*.009+r)+21*Math.sin(x*.018+r*.5)+18*Math.sin(x*.027);
          ctx.lineTo(x,y);
        }
        ctx.lineTo(1050,512);ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle='#273d42';ctx.font='18px Georgia';ctx.fillText('AFTER THE RAIN    /    Tokyo Studies     03',54,490);
    } else {
      const west=type==='lift';
      ctx.fillStyle='#cdb388';ctx.font='500 31px Segoe UI';
      ctx.fillText('T O K Y O     /     S K Y   R O O M    '+def.code,62,81);
      ctx.fillStyle='#f2eedf';ctx.font='bold 93px "Microsoft YaHei",sans-serif';
      ctx.fillText(west?'1F   地面大堂':def.name,59,229);
      ctx.font='42px "Microsoft YaHei",sans-serif';
      ctx.fillText(west?'乘电梯返回一层':def.tower+'    /    '+def.height+' m',62,333);
      ctx.fillRect(62,393,900,2);ctx.fillStyle='#cdb388';ctx.font='29px Segoe UI';
      ctx.fillText(west?'LIFT    /    LOBBY     •     STREET EXIT':'SHINJUKU, TOKYO      •      展望ラウンジ',62,463);
    }
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    return new THREE.MeshBasicMaterial({map:tex,toneMapped:false});
  });
}
// Baked contact shadows, edge lighting and floor aggregate stay visible even
// in low-power mode. Each room reuses its one canvas and all its materials.
function flooring(def){
  return finish('flooring'+def.code,()=>{
    const c=document.createElement('canvas');c.width=1152;c.height=960;
    const ctx=c.getContext('2d');let seed=+def.code*19+192;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const stone=def.kind==='blue';
    ctx.scale(64,64);
    ctx.fillStyle='#463f3b';ctx.fillRect(0,0,18,15);
    const color=new THREE.Color(def.floor);
    for(let j=0;j<(stone?15:60);j++){
      const length=stone?1:1.65,height=stone?1:.25;
      for(let x=stone?0:-random();x<18;x+=length){
        ctx.fillStyle='#'+color.clone().multiplyScalar(.87+random()*.22).getHexString();
        ctx.fillRect(x,j*height,length-.006,height-.009);
        if(!stone){
          for(let a=0;a<17;a++){
            const y=j*height+random()*.25;
            ctx.fillStyle=random()<.57?'rgba(55,21,8,.06)':'rgba(255,227,191,.08)';
            ctx.fillRect(x+random()*.2,y,.25+1.18*random(),.007+.014*random());
          }
        }
      }
    }
    const field=ctx.getImageData(0,0,c.width,c.height);
    for(let i=0;i<field.data.length;i+=4){
      const grit=(random()-.5)*(stone?21:10)+(random()<.006?-26:0);
      for(let j=i;j<i+3;j++)field.data[j]+=grit;
    }
    ctx.putImageData(field,0,0);
    ctx.save();ctx.translate(9,7.5);
    function halo(x,z,w,d,color){
      ctx.save();ctx.translate(x,z);ctx.scale(w,d);
      const gradient=ctx.createRadialGradient(0,0,.15,0,0,1);
      gradient.addColorStop(0,color);gradient.addColorStop(1,'#0000');
      ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    function shade(x,z,w,d,depth=.6){
      for(const [size,alpha] of [[.18,.24],[.4,.11],[1,.065]]){
        const p=size*depth;
        ctx.save();ctx.filter='blur('+Math.max(1,p*35)+'px)';
        ctx.fillStyle='rgba(20,12,8,'+alpha+')';ctx.fillRect(x-w/2-p*.32,z-d/2-p*.32,w+p*.64,d+p*.64);
        ctx.restore();
      }
    }
    for(let side of [-1,1]){
      halo(8.48*side,0,2.1,12.5,'#fff5cb6a');halo(0,6.97*side,10,2.4,'#fff4cb73');
      shade(8.97*side,0,.44,18,.36);shade(0,7.46*side,19,.5,.36);
      const z=side*4.62;
      shade(2.8,z,3.5,1.02,1.05);
      shade(2.8,z-side*1.31,1.93,.79,.58);
      halo(-.1,z,2.77,2.7,'#ffb66165');halo(-.1,z,.59,.56,'#251f19aa');
      for(let x of [-7.07,7.24]){
        halo(x,side*5.88,1.16,1.04,'#1317158f');halo(x,side*5.88,.59,.59,'#131715bf');
      }
      if(def.kind==='art')shade(-6.72,side*2.48,.89,.89);
    }
    shade(-3.6,0,3.49,6.39,1.9);
    shade(-3.6,0,3.4,6.31,.47);
    const accent=def.kind==='art'?'#daa960':'#f0dfb8';
    ctx.strokeStyle=accent;ctx.lineWidth=.024;ctx.beginPath();
    ctx.roundRect(-.83,-.92,1.67,1.84,.8);ctx.stroke();
    ctx.font='600 .245px Segoe UI';ctx.fillStyle=accent;ctx.textAlign='center';
    ctx.save();ctx.rotate(-Math.PI*.5);
    ctx.fillText('LIFT',0,.22);ctx.font='.55px Segoe UI';ctx.fillText('↑',0,-.17);ctx.restore();
    ctx.restore();
    const map=new THREE.CanvasTexture(c);map.anisotropy=4;map.colorSpace=THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({map,roughness:stone?.38:.54,metalness:.12});
  });
}
const frond=(()=>{
  const geo=new THREE.BufferGeometry(),points=[],indices=[];
  for(let i=0;i<=8;i++){
    const t=i/8,w=.007+Math.pow(Math.sin(t*Math.PI),.84)*.078;
    const z=.51*t**1.6,y=.97*t-.3*t**3;
    points.push(-w,y,z,0,y+.014,z-.006,w,y,z);
    if(i){const k=(i-1)*3;
      for(let j=k;j<k+2;j++)indices.push(j,j+3,j+1,j+1,j+3,j+4,j+1,j+3,j,j+4,j+3,j+1);
    }
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geo.setIndex(indices);
  // Explicit smooth leaf normals avoid opposing normals on the double faces.
  const normals=[];
  for(let i=0;i<=8;i++)for(const x of [-.16,0,.16])normals.push(x,.8,-.53);
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(points.length/3*2),2));
  return geo;
})();
export function createDeck(def,b) {
  const root=new THREE.Group(),colliders=[];
  root.position.set(b.x,def.height,b.z);root.name=def.name;
  const metal=surface(def.metal,.28,.36),wood=surface(def.wood),light=glow(def.light);
  const wall=surface(0xd7d2c4),black=surface(0x22292b,.35,.44),fabric=surface(def.fabric);
  function place(geo,m,x,y,z,w,h,d,yaw=0){
    const mesh=new THREE.Mesh(geo,m);mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);mesh.rotation.y=yaw;mesh.receiveShadow=false;
    root.add(mesh);return mesh;
  }
  const box=(x,y,z,w,h,d,m,yaw)=>place(unit,m,x,y,z,w,h,d,yaw);
  const column=(x,y,z,r,h,m)=>place(stone,m,x,y,z,r,h,r);
  const border=(x,z,w,d)=>colliders.push({minX:b.x+x-w/2,maxX:b.x+x+w/2,minZ:b.z+z-d/2,maxZ:b.z+z+d/2});
  const sign=(x,y,z,w,yaw,type)=>place(panel,card(def,type),x,y,z,w,w*.5,1,yaw);
  // Flush floor tiles, recessed edge luminaires and a dark, double rim at eye level.
  box(0,-.185,0,18,.32,15.24,black);
  const floor=place(panel,flooring(def),0,0,0,18,15,1);
  floor.rotation.x=-Math.PI*.5;
  box(0,4.48,0,18,.36,15.2,wall);
  box(0,4.24,0,14,.2,11,metal);
  for(let i=-15;i<=15;i++){
    box(0,4.08,i*.34,13.8,.14,.13,wood);
    if(i%6===0)box(0,4.07,i*.34+.14,12.3,.07,.065,light);
  }
  for(let side of [1,-1]){
    border(side*8.84,0,.35,16);border(0,side*7.34,19,.35);
    for(let axis of [true,false]){
      const extent=axis?8.84:7.34,n=axis?6:7,length=axis?14.66:17.66;
      function strip(radial,y,across,thickness,h,width,m){
        return axis?box(side*radial,y,across,thickness,h,width,m):box(across,y,side*radial,width,h,thickness,m);
      }
      strip(extent,2.12,0,.014,4.23,length,glass);
      strip(extent,.09,0,.3,.18,length,metal);
      strip(extent-.18,.072,0,.06,.046,length,light);
      strip(extent,4.17,0,.38,.26,length,metal);
      strip(extent-.65,4.225,0,.08,.055,length-.9,light);
      strip(extent-.135,.93,0,.065,.072,length,metal);
      for(let j=0;j<=n;j++){
        const value=length*(j/n-.5);
        strip(extent,2.14,value,.16,4.26,.08,metal);
        if(j<n){

          if(def.kind==='white'){
            const brace=strip(extent+.12,2.12,value+length/(n*2),.15,4.96,.115,metal);
            if(axis)brace.rotation.x=(j%2?1:-1)*.52;
            else brace.rotation.z=(j%2?1:-1)*.535;
          }
        }
      }
    }
  }
  // Central service core: an actual lift alcove, the room name and a wall print.
  box(-3.6,2.14,0,3.2,4.28,6.25,wood);border(-3.6,0,3.35,6.38);
  box(-1.98,2.14,0,.09,4.28,6.04,metal);
  box(-1.91,1.48,0,.08,2.97,2.71,black);
  for(let s of [-1,1]){
    box(-1.846,1.425,s*.599,.075,2.85,1.17,surface(0x6b777b,.58,.27));
    box(-1.806,1.417,s*.936,.012,2.81,.035,metal);
  }
  sign(-1.845,3.472,0,1.93,Math.PI*.5,'lift');
  box(-1.856,1.43,1.63,.072,.65,.23,black);
  column(-1.793,1.45,1.63,.063,.1,light);
  box(-3.6,1.95,-3.17,2.89,1.56,.091,black);
  sign(-3.6,1.95,-3.23,2.78,Math.PI,'art');
  box(-3.6,1.95,3.17,2.89,1.56,.091,black);
  sign(-3.6,1.95,3.23,2.78,0,'name');
  // A pair of conversation benches. Open eastern promenade leaves enough
  // unobstructed floor to frame the city and turn around in a single gesture.
  for(let side of [-1,1]){
    const z=side*4.62;
    border(2.8,z,3.55,1.0);
    box(2.8,.268,z,3.43,.28,.88,wood);
    box(2.8,.628,z+side*.394,3.45,.67,.15,fabric);
    for(let j=-1;j<=1;j++)box(2.8+j*1.13,.485,z-side*.019,1.107,.17,.812,fabric);
    for(let j of [-1,1]){
      box(2.8+j*1.66,.411,z,.145,.54,.98,wood);
      box(2.8+j*1.45,.088,z,.105,.162,.74,black);
    }
    border(2.8,z-side*1.31,1.9,.69);
    box(2.8,.433,z-side*1.31,1.9,.072,.69,wood);
    for(let dx of [-.68,.68])box(2.8+dx,.207,z-side*1.31,.09,.4,.58,metal);
    for(let i=0;i<3;i++)box(2.34,.49+i*.04,z-side*1.31,.4,.037,.298,[fabric,wall,black][i],.04+i*.1);
    column(3.42,.547,z-side*1.31,.082,.154,wall);
    column(3.42,.626,z-side*1.31,.069,.01,wood);
    // Window-side planting tubs, abstract brass leaves and a linen floor lamp.
    for(let x of [-7.07,7.24]){
      const z=side*5.88;border(x,z,.88,.88);
      column(x,.29,z,.399,.58,metal);column(x,.582,z,.36,.02,wood);
      for(let i=0;i<21;i++){
        const a=i*2.4,scale=.67+Math.sin(a*.83)*.23;
        const leaf=place(frond,surface([0x52845d,0x467654,0x728159,0x588157][i%4]),
          x+Math.sin(a)*.089,.575,z+Math.cos(a)*.089,.71+i%6*.06,.91+i%5*.14,scale,a);
        leaf.rotateX(-.09+i%6*.082);
      }
    }
    border(-.1,z,.52,.52);column(-.1,.04,z,.27,.076,black);
    column(-.1,.788,z,.028,1.54,metal);column(-.1,1.58,z,.268,.435,light);
    column(-.1,1.807,z,.274,.018,wood);column(-.1,1.356,z,.274,.018,wood);
  }
  if(def.kind==='art'){
    for(let side of [-1,1]){
      box(-6.72,.491,side*2.48,.78,.98,.78,wall);border(-6.72,side*2.48,.85,.85);
      const bronze=surface(0xae7846,.62,.3);
      for(let i=0;i<8;i++)box(-6.72,1.06+i*.111,side*2.48,.69,.097,.45,bronze,i*.22*side);
    }
  }
  bake(root);
  return {...def,root,source:b,colliders,spawn:{
    x:b.x+6.88,z:b.z+(def.kind==='white'?-.57:def.kind==='art'?.84:.71),yaw:def.yaw,pitch:-.197
  }};
}
