import * as THREE from 'three';

export function makeBasketball() {
  const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=128;
  const ctx=canvas.getContext('2d'); ctx.fillStyle='#eeeeee'; ctx.fillRect(0,0,256,128);
  let seed=19; const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for (let y=0;y<128;y+=3) for (let x=0;x<256;x+=3) {
    const px=x+random()*1.5, py=y+random()*1.5;
    ctx.fillStyle=random()>.5 ? '#c2c2c2' : '#d1d1d1';
    ctx.beginPath(); ctx.arc(px,py,.65+random()*.55,0,Math.PI*2); ctx.fill();
  }
  const grain=new THREE.CanvasTexture(canvas); grain.colorSpace=THREE.SRGBColorSpace;
  grain.wrapS=THREE.RepeatWrapping; grain.anisotropy=4;
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.22,32,20),
    new THREE.MeshStandardMaterial({color:0xf2762a,map:grain,bumpMap:grain,bumpScale:.012,roughness:.86}));
  const seam=new THREE.MeshStandardMaterial({color:0x552716,roughness:.95});
  for (let i=0;i<2;i++) {
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.218,.006,6,48),seam);
    if (i) ring.rotation.x=Math.PI/2;
    ball.add(ring);
  }
  for (const side of [-1,1]) {
    const points=[];
    for (let i=0;i<64;i++) {
      const t=i/64*Math.PI*2, x=side*(.48+.16*Math.cos(2*t)), r=Math.sqrt(1-x*x);
      points.push(new THREE.Vector3(x,r*Math.cos(t),r*Math.sin(t)).multiplyScalar(.219));
    }
    const curve=new THREE.CatmullRomCurve3(points,true);
    ball.add(new THREE.Mesh(new THREE.TubeGeometry(curve,64,.006,5,true),seam));
  }
  return ball;
}
