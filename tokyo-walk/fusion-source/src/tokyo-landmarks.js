import * as THREE from 'three';

const red=new THREE.MeshStandardMaterial({color:0x9d3024,roughness:.44,metalness:.28});
const black=new THREE.MeshStandardMaterial({color:0x283239,roughness:.5,metalness:.56});
const grey=new THREE.MeshStandardMaterial({color:0xb2b3b0,roughness:.87});
const enamel=new THREE.MeshStandardMaterial({color:0xcf3923,emissive:0xff1300,emissiveIntensity:.26});
const ivory=new THREE.MeshStandardMaterial({color:0xffeed0,emissive:0xffd2ac,emissiveIntensity:.6});
const bulbs=new THREE.MeshStandardMaterial({color:0xfff5c3,emissive:0xffbd70,emissiveIntensity:1.8});
const box=new THREE.BoxGeometry();
const lamp=new THREE.SphereGeometry(1,9,7);
const pole=new THREE.CylinderGeometry(.92,1,1,12);
const maps=new Map();
const spots=[
  // Widths are fitted to the gap between the imported footprints. The arches
  // are original local illustrations, not scanned signs.
  {x:-270.1,z:-34.5,yaw:-.287,title:'歌舞伎町一番街',sub:'K A B U K I C H O     I C H I B A N G A I',width:5.8,style:'gate'},
  {x:-398.9,z:94.3,yaw:.145,title:'思い出横丁',sub:'O M O I D E    Y O K O C H O',width:3.9,style:'lane'},
  {x:32.8,z:-38.0,yaw:-1.94,title:'新宿ゴールデン街',sub:'S H I N J U K U    G O L D E N    G A I',width:2.65,style:'lane'},
];
export function lighting(time){
  const m=time==='afternoon'?.08:time==='golden'?.24:time==='blue'?.62:1;
  enamel.emissiveIntensity=.2+m*1.2;
  ivory.emissiveIntensity=.14+m*1.3;
  bulbs.emissiveIntensity=.55+m*2.3;
  for(const mat of maps.values())mat.emissiveIntensity=.26+1.25*m;
}
function primitive(g,mat,xyz,size,geo=box){
  const o=new THREE.Mesh(geo,mat);o.position.fromArray(xyz);o.scale.fromArray(size);
  o.castShadow=mat!==bulbs;o.receiveShadow=true;g.add(o);return o;
}
function plate(info){
  if(maps.has(info.title))return maps.get(info.title);
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=192;
  const c=canvas.getContext('2d'),main=info.style==='gate';
  const bg=c.createLinearGradient(0,0,0,192);
  bg.addColorStop(0,main?'#ad241b':'#3c3930');bg.addColorStop(.58,main?'#dc341f':'#504335');bg.addColorStop(1,main?'#8d1c14':'#171e1d');
  c.fillStyle=bg;c.fillRect(0,0,1024,192);c.strokeStyle=main?'#ffad67':'#debc84';c.lineWidth=4;c.strokeRect(8,8,1008,176);
  c.fillStyle='#fff5dd';c.textAlign='center';c.shadowColor='#ff9462';c.shadowBlur=10;
  c.font='bold 104px "Yu Mincho","Microsoft YaHei",serif';c.fillText(Array.from(info.title).join(' '),512,118,939);
  c.font='bold 26px Georgia,serif';c.fillText(info.sub,512,162,872);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const m=new THREE.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:enamel.emissiveIntensity,roughness:.42});
  maps.set(info.title,m);return m;
}
function arch(root,info,extras,glow){
  const g=new THREE.Group();g.position.set(info.x,.015,info.z);g.rotation.y=info.yaw;root.add(g);
  const main=info.style==='gate',w=info.width,h=main?5.5:3.8;
  for(const s of [-1,1]){
    const x=s*w/2;
    primitive(g,black,[x,h*.5,0],[main?.31:.17,h,.28]);
    primitive(g,grey,[x,.32,0],[main?.41:.28,.64,.43]);
    primitive(g,main?enamel:red,[x,h*.5+.3,.155],[main?.23:.11,h-.66,.045]);
    if(main){
      for(let j=0;j<2;j++){
        primitive(g,enamel,[x+s*j*.17,h*.5+.29,.17],[.07,h-.62,.085]);
      }
      for(let u=0;u<13;u++)primitive(g,bulbs,[x,1+u*.275,.222],[.035,.035,.035],lamp);
      primitive(g,enamel,[x,h+.63,0],[.27,1.25,.27]);
    }
    const a=info.x+Math.cos(info.yaw)*x,b=info.z-Math.sin(info.yaw)*x;
    extras.push({minX:a-.2,maxX:a+.2,minZ:b-.2,maxZ:b+.2});
    glow(a,b,3.2,'255,80,39',.9);
  }
  primitive(g,main?red:black,[0,h,0],[w+.36,main?1.09:.66,.42]);
  for(const side of [-1,1]){
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(w-.25,main?1:.57),plate(info));
    sign.position.set(0,h,side*.215);if(side<0)sign.rotation.y=Math.PI;
    sign.userData.ownedGeometry=true;g.add(sign);
    for(const u of [-1,1])primitive(g,main?enamel:ivory,[0,h+u*(main?.562:.333),side*.16],[w+.46,.047,.11]);
  }
  if(main){
    for(let j=0;j<32;j++){
      const x=(j/31-.5)*(w+.08),h2=h+.65+.58*Math.sin(Math.PI*j/31);
      primitive(g,enamel,[x,h2,0],[.21,.06,.19]);
      primitive(g,bulbs,[x,h2,.12],[.031,.031,.031],lamp);
      primitive(g,bulbs,[x,h-.66,.12],[.036,.036,.036],lamp);
    }
  }
}
function cord(g,a,b,r){
  const u=new THREE.Vector3(...a),v=new THREE.Vector3(...b);
  const o=primitive(g,black,u.clone().lerp(v,.5).toArray(),[r,u.distanceTo(v),r],pole);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.sub(u).normalize());
}
function lanterns(root,road,insideTile,glow){
  for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<3.5)continue;
    const count=Math.ceil(len/7.8);
    for(let j=0;j<count;j++){
      const t=(j+.5)/count,x=a[0]+dx*t,z=a[1]+dz*t;
      if(!insideTile(x,z)||spots.some(p=>Math.hypot(p.x-x,p.z-z)<1.5))continue;
      const g=new THREE.Group();g.position.set(x,.015,z);g.rotation.y=Math.atan2(dx,dz);root.add(g);
      const span=road.width*.5+.58,base=3.52;
      cord(g,[-span,base+.32,0],[0,base,0],.013);cord(g,[0,base,0],[span,base+.32,0],.013);
      for(const s of [-1,0,1]){
        const p=span*.52*s,h=base+Math.abs(s)*.165;
        primitive(g,(i+s+j)%3?enamel:ivory,[p,h-.253,0],[.142,.219,.142],lamp);
        for(const d of [-.2,.2])primitive(g,black,[p,h-.253+d,0],[.092,.043,.092],pole);
      }
      glow(x,z,2.92,'255,119,54',.77);
    }
  }
}
export function addLandmarks(root,bb,roads,extras,glow){
  const insideTile=(x,z)=>x>=bb.minX&&x<bb.maxX&&z>=bb.minZ&&z<bb.maxZ;
  for(const spot of spots)if(insideTile(spot.x,spot.z))arch(root,spot,extras,glow);
  for(const road of roads)if(/思い出横丁|ゴールデン街|花園一番街|花園三番街/.test(road.name))lanterns(root,road,insideTile,glow);
}
