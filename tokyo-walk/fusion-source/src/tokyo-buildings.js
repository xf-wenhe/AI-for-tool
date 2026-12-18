import {galleryBase, exhibition} from 'city/tokyo-sculpture';
import {riseSpec} from 'city/rise-floor';
import * as THREE from 'three';
import { designOpenBuilding,splitOpeningWall } from 'city/tokyo-building-plan';

const typeNames = ['restaurant','office','store','residence','hotel','library','gallery'];
function typeIndex(type, seed = 0) {
  const value = String(type || '').toLowerCase();
  if (/cafe|restaurant|food|bar|喫茶|食堂/.test(value)) return 0;
  if (/office|commercial|company|事務|办公/.test(value)) return 1;
  if (/shop|retail|convenience|store|商店|店/.test(value)) return 2;
  if (/apart|residen|house|dorm|住宅|公寓/.test(value)) return 3;
  if (/hotel|hostel|inn|旅館|ホテル/.test(value)) return 4;
  if (/library|book|書房/.test(value)) return 5;
  if (/gallery|museum|art|美術|画廊/.test(value)) return 6;
  const n = Number(seed) || hash(value);
  return Math.abs(n | 0) % 7;
}
function hash(value) {
  let n = 2166136261;
  for (let i = 0; i < value.length; i++) n = Math.imul(n ^ value.charCodeAt(i), 16777619);
  return n | 0;
}

function polygonArea(points) {
  let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-b[0]*a[1];}return area*.5;
}
function inside(point,points){
  let hit=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];if(((a[1]>point[1])!==(b[1]>point[1]))&&(point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]))hit=!hit;
  }return hit;
}
function roofInteriorPoint(points){
  let twice=0,cx=0,cz=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],cross=a[0]*b[1]-b[0]*a[1];twice+=cross;cx+=(a[0]+b[0])*cross;cz+=(a[1]+b[1])*cross;}
  const centroid=twice? [cx/(3*twice),cz/(3*twice)]:[0,0];if(inside(centroid,points))return centroid;
  const contour=points.map(p=>new THREE.Vector2(p[0],p[1])),triangles=THREE.ShapeUtils.triangulateShape(contour,[]);
  let best=null,area=0;for(const t of triangles){const a=points[t[0]],b=points[t[1]],c=points[t[2]],size=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));if(size>area){area=size;best=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];}}
  return best&&inside(best,points)?best:null;
}

const W = 3072, H = 2048;
const tags = [
  ['喫茶 緑|MIDORI COFFEE|#334c41|#ffefbb','大衆酒場|IZAKAYA|#9d2920|#fff7df','蕎麦処|SOBA|#eadfc5|#2e2722','らあめん|MENYA|#cb4520|#fff7d7'],
  ['青山設計|AOYAMA|#244664|#f1f7ef','光和ビル|KOWA BLDG|#eae7d9|#293e59','新都心|LABORATORY|#325c71|#f1f0df','小川商事|OGAWA|#eeece0|#184c54'],
  ['街角商店|MACHIKADO|#34715d|#fcf4cc','薬の広場|DRUG STORE|#eac224|#a41d18','文具堂|STATIONERY|#a12c28|#fffde9','食料品|FOODS|#f7f2d7|#196c66'],
  ['清澄住宅|KIYOSUMI|#544131|#f3dab3','桜苑|SAKURA|#e1dbce|#4e3831','山手荘|YAMATE|#3b4648|#e6e1d7','双葉館|FUTABA|#32352c|#dabb90'],
  ['ホテル凪|HOTEL NAGI|#204052|#f2daad','旅館 夕月|YUZUKI|#362526|#fadfae','東都ホテル|TOHTO INN|#1a3456|#ffd397','花見館|HANAMI|#6b3e4b|#ffead7'],
  ['千代田書房|CHIYODA|#eee6d6|#273c46','古本の森|BOOKS|#854631|#fff0d7','新宿書店|SHINJUKU|#304b5a|#f7ebdd','栞文庫|SHIORI|#f2ebd2|#753324'],
  ['余白画廊|YOHAKU|#f0ecdd|#171b1e','東西美術|ART SPACE|#203446|#e8e5db','写真館|PHOTO|#24454a|#efe9d1','陶芸室|CRAFT|#d46c43|#fff1d9'],
].flat().map(t=>t.split('|'));

// All graphics are drawn locally. A single shared atlas keeps the number of
// merged materials constant regardless of the number of tenants on the street.
const rect = (x,y,w,h) => [x,y,w,h];
const sign = i => rect(i%4*352,1536+Math.floor(i/4)*72,352,72);
const blade = i => rect(1408+i%14*45,1536+Math.floor(i/14)*256,45,256);
const door = i => rect(2048+i%4*256,Math.floor(i/4)*512,256,512);
const upper = i => rect(i%4*512,Math.floor(i/4)*512,512,512);
const shop = i => rect(i%4*512,1024+Math.floor(i/4)*256,512,256);
const units = i => rect(2048+i%4*256,1536+Math.floor(i/4)*256,256,256);
const stationSign=rect(2818,1998,124,47), mallSign=rect(2946,1998,124,47);
const tenantNames=[
  ['绿 · 咖啡与食堂','大众食堂','荞麦面馆','拉面小屋'],
  ['青山设计事务所','光和写字楼','新都心工作室','小川商事'],
  ['街角便利店','商店街小铺','文具堂','生鲜商店'],
  ['清澄公寓','樱苑公寓','山手庄','双叶公寓'],
  ['凪 · 城市旅店','夕月旅馆','东都酒店','花见馆'],
  ['千代田书房','旧书之森','新宿书店','书签文库'],
  ['余白美术馆','东西美术馆','街角摄影馆','陶艺展厅']
];
export function tenantName(b){
 const item=typeIndex(b.type,b.seed);
 return tenantNames[item][(b.seed+2)%4];
}
const blank=units(0),flat=units(1),shutter=units(2),vent=units(3),poster=units(4);
const panorama=rect(2048,1024,1024,512);
const sdkFont='"Yu Gothic","Microsoft YaHei",sans-serif';
const serif='"Yu Mincho","SimSun",serif';
function rng(n) {
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}

function paintAtlas() {
  function windowFinish(x,y,w,h,lit,glass,home){
  // Soft edge shadow from the reveal, grazed seal and oxide run-off. Vary by
  // window coordinate, not Math.random: no change across unload/reload.
  const rr=rng(135791+Math.round(91*x+17*y+53*w));
  const slot=c.createLinearGradient(x,y,x+w,y);
  slot.addColorStop(0,'rgba(10,15,19,.55)');slot.addColorStop(.045,'rgba(14,20,26,.08)');
  slot.addColorStop(.66,'rgba(140,175,200,.06)');slot.addColorStop(.97,'rgba(20,36,47,.11)');
  slot.addColorStop(1,'rgba(4,12,18,.43)');fill(slot,x,y,w,h);
  gradient(x,y+h-12,w,12,'#0c222700','#111d2355','#060e17a8');
  fill('#d7e4dc8a',x+2,y,1.1,h);
  if(!lit&&!home&&rr()>.42){
    const off=x+w*rr()*.74;
    fill('#d2e5f333',off,y,1.3,h);
    fill('#10212b36',off+2,y,w*.11,h);
  }
  if(home){
    for(let j=0;j<6;j++){
      const l=x+6+rr()*(w-18),v=3+rr()*16;
      fill('#17222199',l,y+h-v,5+rr()*4,v);
      if(rr()>.57)fill('#cbb78285',l+2,y+h-v-2,3,2);
    }
  }else if(lit&&!glass)fill('#ffeedb4f',x+7,y+6,w*.23,.9);
}
function shelfFinish(x,base,h,books,row,u){
  const k=(u+row)%7;
  if(books){
    fill('#eee1b9b5',x+.7,base-3.3,2,.85);
    fill('#130d0b68',x+3.2,base-h,.8,h);return;
  }
  if(k<4){
    // Tapered bottle neck breaks up the earlier repeated block silhouettes.
    fill('#151715',x,base-h,2,3.2);fill('#151715',x+7,base-h,2,3.2);
    fill(k%2?'#cabb96':'#743522',x+2,base-h-1.5,5,2);
  }
  fill('#684b39aa',x+2,base-h+9.3,5,1.3);
  fill('#ffe0b4b0',x+1,base-h+3,.8,h-4);
  fill('#191b1c9e',x+7,base-h+3,2,h-3);
  if(k%2===0){fill('#eee0c2',x-1,base+1,8,2.2);fill('#b33f2b',x,base+1,2,2.2);}
}
function paneFinish(w,h,kind,wood){
  // Shop-window reveal: recessed sill, interior spot pools, tempered-glass
  // edges and a cool upper tint. Fresnel is still handled in the game shader.
  for(let j=0;j<4;j++){
    const x=128*j;
    const l=c.createRadialGradient(x+56,60,6,x+56,69,86);
    l.addColorStop(0,wood?'#ffcb733d':'#f9ffed30');l.addColorStop(1,'#ffd8b600');
    fill(l,x+6,9,116,150);
    fill('#17201f7c',x+7,0,6,230);
    fill('#e5f6ff47',x+7,0,1.7,228);
    fill('#bfd4e017',x+12,0,3,228);
    const edge=c.createLinearGradient(x+84,0,x+123,0);
    edge.addColorStop(0,'#0a111500');edge.addColorStop(.76,'#0b0f1342');edge.addColorStop(1,'#03060a96');
    fill(edge,x+84,0,39,230);
    if(kind===1||kind===3||kind===4){
      for(let k=0;k<2;k++){
        const u=x+15+52*k;
        gradient(u,114,38,22,'#253947','#1b262f');
        fill('#83b5c1',u+2,116,34,1.5);fill('#cad4cd',u+3,119,10,10);
        for(let t=0;t<4;t++)fill('#9ec2c4',u+15,119+t*3,12+4*(t%2),.9);
      }
    }
  }
  gradient(0,55,w,53,wood?'#3c231cb0':'#34465491','#43607300');
  gradient(0,177,w,55,'#17232a00','#131b2050','#06090dd4');
  fill('#a1b0b882',0,225,w,1.5);
  if(kind===2||kind===5)gradient(0,192,w,7,'#fff3d93f','#41392b4f');
  c.save();c.globalAlpha=.115;
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#bad7e1');sky.addColorStop(.63,'#c7d1d2');sky.addColorStop(1,'#cdd8dd00');
  fill(sky,0,0,w,h);c.restore();
}
function printExhibition(x,j){
  // Four original silkscreen-style exhibition posters, using the existing tile.
  c.save();c.beginPath();c.rect(x+21,70,77,94);c.clip();
  c.fillStyle=['#d88255','#ddc19b','#ccd0b3','#c0553d'][j];
  c.beginPath();c.arc(x+48+7*j,101,14+2*j,0,Math.PI*2);c.fill();
  for(let layer=0;layer<3;layer++){
    c.fillStyle=['#aba597','#636d62','#343d3e'][layer];c.beginPath();c.moveTo(x+13,164);
    for(let i=0;i<=6;i++){
      const z=11*Math.sin(i*1.43+j*.72+layer*1.9);
      c.lineTo(x+17+i*15,116+layer*12+z);
    }
    c.lineTo(x+115,164);c.fill();
  }
  lettering(['山 景','夕 映','深 森','街 影'][j],x+59,84,'#f4ebd9','bold 10px '+serif,68);
  lettering('TOKYO / 0'+(j+1),x+59,157,'#efe7d5','bold 6px '+sdkFont,69);c.restore();
}
  const canvas=document.createElement('canvas');
  canvas.width=W;canvas.height=H;
  const c=canvas.getContext('2d');
  const mask=document.createElement('canvas');
  mask.width=W;mask.height=H;
  const m=mask.getContext('2d');
  let r=rng(9818);
  function fill(col,x,y,w,h) { c.fillStyle=col;c.fillRect(x,y,w,h); }
  function gradient(x,y,w,h,...stops) {
    const g=c.createLinearGradient(x,y,x,y+h);
    for(let i=0;i<stops.length;i++)g.addColorStop(i/(stops.length-1),stops[i]);
    fill(g,x,y,w,h);
  }
  function lettering(text,x,y,color,font,maxWidth,align='center') {
    c.font=font;c.textAlign=align;c.fillStyle=color;c.fillText(text,x,y,maxWidth);
  }
  function masked(x,y,w,h,amount=1) {
    m.fillStyle='rgb('+Math.round(amount*222)+',0,0)';m.fillRect(x,y,w,h);
  }
  function region([x,y,w,h],fn) {
    for(const ctx of [c,m]) {
      ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    }
    fn(w,h);
    c.restore();m.restore();
  }
  function frame(x,y,w,h,mat,depth=3) {
    fill('#131a1b',x-1,y-1,w+2,h+2);
    fill(mat,x,y,w,h);
    fill('rgba(255,255,244,.45)',x,y+h-1,w,1);
    fill('#1c2527',x+depth,y+depth,w-2*depth,h-depth*2);
  }
  function panel(x,y,w,h,i) {
    const glass=i===1||i===4, hotel=i===7, residence=i===2||i===3;
    const lit=r()<(residence?.28:hotel?.36:.45);
    const mullion=i===2||i===5?'#54473f':i===1?'#2f3a40':'#969b98';
    const top=glass?3:i===6?11:21;
    const gap=glass||i===5?1:i===6?26:13;
    const lower=glass||i===3?10:hotel?31:i===0?45:36;
    const l=x+gap,t=y+top,a=w-2*gap,b=h-lower-top;
    if(!glass) {
      fill('rgba(0,0,0,.16)',l,t-2,a+1,b+8);
      gradient(l,t+b+3,a,12,'rgba(1,8,13,.18)','rgba(1,8,13,0)');
      if(i!==5&&r()>.5) fill('rgba(52,51,49,.055)',l+a*.86,t+b+4,6,lower);
    }
    frame(l,t,a,b,mullion,3);
    const wx=l+4,wy=t+4,ww=a-8,wh=b-8;
    if(lit) {
      gradient(wx,wy,ww,wh,hotel||residence?'#cfab80':'#adc0c1',hotel||residence?'#987253':'#6b7d7e','#272d30');
      fill(hotel||residence?'#ffdda2':'#efeede',wx+7,wy+wh*.13,ww*.43,2.5);
      fill(hotel||residence?'#ffd39a':'#dadcd1',wx+ww*.6,wy+wh*.13,ww*.26,2.5);
      for(let j=0;j<11;j++)fill('rgba(22,27,27,.5)',wx+r()*(ww-10),wy+wh-3,10,-r()*wh*.3);
    } else {
      const hot=r();
      gradient(wx,wy,ww,wh,hot<.3?'#546471':hot<.6?'#2f4551':'#436074',glass?'#213946':'#272f37','#181d22');
    }
    masked(wx,wy,ww,wh,lit?1:.50);
    if(hotel||residence&&r()>.5) {
      const cloth=r()*.57+.05;
      for(let s=0;s<2;s++) {
        const width=(s?1-cloth:cloth)*r()*ww;
        for(let j=0;j<width;j+=3)fill('rgba(232,224,207,'+(.17+r()*.42)+')',wx+(s?ww-j-3:j),wy,3,wh);
      }
    } else if(r()>.40) {
      const bl=r()*.75+.08;
      fill('rgba(213,217,208,.24)',wx,wy,ww,wh*bl);
      for(let j=1;j<wh*bl;j+=2.8)fill('rgba(186,187,182,.6)',wx,wy+j,ww,.9);
      fill('#787979',wx,wy+wh*bl,ww,1.6);
    }
    windowFinish(wx,wy,ww,wh,lit,glass,residence||hotel);
    gradient(wx,wy,ww,10,'rgba(10,15,17,.6)','rgba(10,15,17,0)');
    for(const u of glass?[1/3,2/3]:i===6?[]:[.50]) {
      fill(mullion,wx+ww*u-2,wy,4,wh);
      fill('#1b2124',wx+ww*u+2,wy,1.4,wh);
      masked(wx+ww*u-2,wy,5.4,wh,0);
    }
    if(glass||i===3||i===5) {
      const spandrel=wh*(i===5?.26:.74);
      fill(mullion,wx,wy+spandrel,ww,3);
      masked(wx,wy+spandrel,ww,3,0);
    }
    if(i===4) {
      fill('#435866',wx,wy+.76*wh,ww,wh*.24);
      masked(wx,wy+.76*wh,ww,wh*.24,.28);
    }
    if(residence) {
      fill('#68675d',x+4,y+h-8,w-8,6);
      fill('#36322b',x+5,y+h-12,w-10,4);
      fill('rgba(26,26,26,.32)',x+5,y+h-51,w-10,39);
      for(let j=7;j<w-4;j+=6.5)fill('#635b53',x+j,y+h-51,1.6,39);
      fill('#463d37',x+5,y+h-52,w-10,2.5);
      fill('#c8c0a9',x+5,y+h-54,w-10,2);
      masked(x,y+h-54,w,54,.12);
    }
    // Local light occlusion. The sill bevel, jamb and seam live inside the
    // current bay; no extra draw call and no spill onto shops, labels or doors.
    const depth=glass?7:i===6?12:i===5?6:9;
    const jamb=c.createLinearGradient(wx,wy,wx+depth*1.8,wy);
    jamb.addColorStop(0,'rgba(8,14,22,.54)');
    jamb.addColorStop(.32,'rgba(8,18,27,.22)');
    jamb.addColorStop(1,'rgba(14,20,30,0)');
    fill(jamb,wx,wy,depth*1.8,wh);
    gradient(wx,wy,ww,depth*2.2,'#09101da3','#111c2f38','#111c2f00');
    fill('#fffee883',l+a-2,t+3,1.3,b-5);
    fill('#16212c66',l+a-4.4,t+4,1.4,b-7);
    if(glass||i===5) {
      // Folded pressure caps along the two glass seams.
      const band=i===5?wy+wh*.26:wy+wh*.74;
      gradient(wx,band+2,ww,8,'#020912a0','#02091200');
      fill('#d2e4ed9b',wx,band-.5,ww,1.4);
      for(let j=1;j<(glass?3:2);j++){
        const ox=wx+j*ww/(glass?3:2);
        fill('#e4f5ff90',ox-1.6,wy,1.2,wh);
        fill('#01112152',ox+3.2,wy,2,wh);
      }
    } else if(!residence) {
      gradient(l-3,t+b+1,a+6,5,'#f6f3dcb0','#53595cc0','#303233e0');
      gradient(l-2,t+b+6,a+5,Math.min(15,lower-7),'#13181d94','#17212b3a','#16212a00');
      const k=(x-y)>0?1:0;
      fill('#42362f24',l+4+(a-12)*k,t+b+6,2,lower-7);
    } else {
      gradient(x+4,y+h-8,w-8,8,'#d9d0b48a','#2926249f','#121312b7');
      gradient(x+7,y+h-51,w-14,10,'#100d095e','#100c0900');
    }
  }
  function masonry(w,h,i) {
    const base=['#d2cec4','#55636c','#96624b','#bdb3a3','#8799a1','#b2b7b8','#d8d5cb','#a5988b'][i];
    fill(base,0,0,w,h);
    const step=i===2?6:i===3?10:i===6?42.67:85.33;
    for(let y=0;y<h;y+=step) {
      fill('rgba(43,39,37,.25)',0,y,w,1);
      fill('rgba(255,247,218,.11)',0,y+1,w,1);
      for(let x=0;x<w;x+=step*(i===2?2.8:i===3?1.9:1)) {
        let start=x+(i===2&&Math.floor(y/step)%2?8:0);
        fill('rgba(20,23,21,.15)',start,y,1,step);
        if(i===2||i===3)fill(r()>.5?'rgba(255,244,231,.055)':'rgba(26,18,17,.08)',start+1,y+1,step*(i===2?2.8:1.9)-1,step-1);
      }
    }
    for(let j=0;j<48;j++)fill('rgba(38,35,30,.03)',r()*w,r()*h,r()*7+1,r()*65+10);
  }
  fill('#ded8cd',0,0,W,H);
  for(let i=0;i<8;i++)region(upper(i),(w,h)=>{
    masonry(w,h,i);
    for(let y=0;y<3;y++)for(let x=0;x<3;x++)panel(x*w/3,y*h/3,w/3,h/3,i);
  });


  function shelf(x,y,w,h,n,books) {
    fill('#1c1914',x,y,w,h);
    for(let j=1;j<=n;j++) {
      const floor=y+j*h/n;
      fill('#836d52',x,floor-4,w,4);
      fill('#e2c394',x,floor-5,w,1);
      const colors=books?['#695345','#cec1a7','#7c2f23','#e9dcca','#344550','#b17b5a','#555149']:['#a84221','#efdeaf','#895533','#496048','#d98b30','#466177'];
      for(let u=4;u<w-12;u+=books?5:11) {
        let hh=(.44+.43*r())*h/n;
        fill(colors[Math.floor(r()*colors.length)],x+u,floor-hh-5,books?4:9,hh);
        fill('#f6e7bf',x+u,floor-hh+3,books?4:9,books?1:5);
        shelfFinish(x+u,floor-5,hh,books,j,u);
      }
    }
  }
  function hangingLamp(x,y) {
    fill('#25241f',x,0,1,y);
    let g=c.createRadialGradient(x,y,1,x,y,34);
    g.addColorStop(0,'#ffe79b');g.addColorStop(1,'rgba(255,170,72,0)');
    fill(g,x-34,y-34,68,68);
    c.beginPath();c.fillStyle='#ffda90';c.arc(x,y,5,0,Math.PI*2);c.fill();
    fill('#fffcdf',x-2,y-2,4,5);
    fill('#4c3d29',x-7,y-6,14,4);
  }
  function plant(x,y,s) {
    for(let j=0;j<29;j++) {
      const a=r()*Math.PI*2;
      let tx=x+Math.sin(a)*s*r(), ty=y-s*(.5+r()*1.5);
      c.beginPath();c.moveTo(x,y);c.strokeStyle='#4c5937';c.lineTo(tx,ty);c.stroke();
      c.beginPath();c.fillStyle=['#3c5637','#6a7c43','#1b352a','#495c32'][j%4];c.ellipse(tx,ty,3,8,a,0,Math.PI*2);c.fill();
    }
    gradient(x-s*.38,y-2,s*.76,s*.6,'#a2927f','#635749');
  }
  for(let i=0;i<8;i++)region(shop(i),(w,h)=>{
    const wood=i===0||i===7,metal=i===1||i===6;
    const frameColor=wood?'#604733':i===3?'#82776a':metal?'#677379':'#2d3130';
    gradient(0,0,w,h,'#211d19',wood?'#73624e':i===2?'#918471':'#526064','#403b35');
    fill('rgba(0,0,0,.32)',0,69,w,8);
    for(let j=0;j<4;j++) {
      const x=j*128;
      fill('rgba(15,20,26,.64)',x+10,48,97,149);
      if(i===2||i===5)shelf(x+13,75,91,122,4,i===5);
      if(wood) {
        fill('#926840',x+8,113,103,5);
        fill('#a37c58',x+8,156,103,6);
        fill('#31291f',x+8,162,103,38);
        for(let k=0;k<8;k++){
          const bx=x+15+k*11,bh=12+r()*15;
          fill(k%3?'#725230':'#4b5035',bx,113-bh,7,bh);
          fill('#a99452',bx+2,107-bh,3,6);
          fill('#e1cbad',bx,100,7,7);
        }
        hangingLamp(x+40,64+r()*24);hangingLamp(x+95,68+r()*21);
        fill('#917461',x+19,191,7,43);fill('#372e28',x+35,232,12,-30);
      } else {
        fill(i===2?'#fff6c9':'#e0ddd5',x+20,31,84,3.5);
        if(i===6) {
          fill('#d8d3c3',x+16,65,87,105);fill(['#323745','#b35636','#806c61','#233c44'][j],x+21,70,77,94);
          printExhibition(x,j);
        }
        if(i===3||i===1||i===4) {
          fill(i===4?'#8b6042':'#a3a296',x+8,142,103,53);
          fill('#363334',x+8,142,103,6);
          for(let j=0;j<2;j++) {
            fill('#14181b',x+13+j*52,112,42,26);
            fill('#16191a',x+31+j*52,136,3,6);
          }
        }
      }
      if((j===0||j===3)&&i!==2)plant(x+54,197,27);
    }
    paneFinish(w,h,i,wood);masked(0,12,w,228,1);
    gradient(0,0,w,65,'rgba(18,15,11,.75)','rgba(18,15,11,0)');
    if(i===2)for(const y of [39,167]) {
      fill('#f4eedc',0,y,w,17);fill('#006266',0,y+1,w,8);
      fill('#c1692c',0,y+11,w,4);
    }
    if(i===4||i===3) {
      fill('rgba(230,228,204,.30)',0,97,w,53);
      for(let x=0;x<w;x+=5)fill('#aaaca7',x,97,1,53);
    }
    if(i===7)for(let x=0;x<w;x+=12)fill('#604532',x,28,5.3,200);
    for(const x of [0,128,256,384,512]) {
      fill('#161a19',x-6,0,13,h);fill(frameColor,x-4,0,9,h);fill('#cabda0',x-4,0,1,h);
      masked(x-6,0,13,h,0);
    }
    for(const y of [0,51,231]) {
      fill('#191c1a',0,y,w,7);fill(frameColor,0,y+1,w,4);
      masked(0,y,w,7,0);
    }
    fill('#403b35',0,238,w,18);fill('#9a9185',0,238,w,3);masked(0,238,w,18,0);
    if(i===2||i===7) {
      for(let x=0;x<3;x++) {
        const l=x*64+13;
        fill(['#e7dbb8','#b63c21','#454f3a'][x],l,94,56,68);
        lettering(['朝市','特売','新茶'][x],l+28,119,x===0?'#793322':'#fff2cf','bold 18px '+serif,52);
        lettering(['8:00','￥280','入荷'][x],l+28,146,x===0?'#793322':'#fff2cf','bold 13px '+sdkFont,54);
      }
    }
  });

  for(let i=0;i<8;i++)region(door(i),(w,h)=>{
    const mat=i===0||i===7?'#60432b':'#656760';
    gradient(0,0,w,h,'#24211f',i===0||i===7?'#8d6a47':'#435459','#1c2021');
    for(let j=0;j<5;j++)fill('rgba(20,16,14,.45)',19+j*44,116,13,237);
    fill('#272422',0,333,w,146);fill('#a2845a',0,333,w,6);
    if(i===2||i===5)shelf(44,137,132,193,5,i===5);
    if(i===0||i===4||i===7) {
      hangingLamp(42,81);hangingLamp(114,98);hangingLamp(210,91);
      fill('#9c5930',12,315,231,13);plant(190,413,37);
    } else {
      for(let u=0;u<3;u++)fill('#f8ebd0',19+u*77,94,58,4);
      plant(51,402,31);
    }
    masked(0,0,w,h,1);
    if(i===3||i===1||i===6)fill('rgba(231,231,225,.3)',0,187,w,134);
    if(i===0||i===7) {
      for(let u=0;u<4;u++) {
        gradient(8+u*60,14,58,133,i===0?'#b79f72':'#a33321',i===0?'#e3d8b8':'#702213');
        lettering(Array.from(i===0?'千客万来':'営業中 ')[u],38+u*60,99,i===0?'#362e22':'#fff0d4','bold 39px '+serif,52);
      }
    }
    for(let x of [0,128,256]) {
      fill('#212322',x-9,0,18,h);fill(mat,x-6,0,12,h);fill('#ddd7c8',x-6,0,2,h);
      masked(x-9,0,18,h,0);
    }
    for(let y of [5,458,481,502]) {
      fill(mat,0,y-10,w,20);fill('#b2b2a5',0,y-10,w,2);masked(0,y-10,w,20,0);
    }
    const note=i===3?'入口':i===4?'受付':i===1?'ENTRANCE':'OPEN';
    fill('#f4efe1',25,173,68,35);fill('#243936',27,175,64,31);
    lettering(note,59,196,'#faf4df','bold 15px '+sdkFont,61);
    fill('#e9e2d1',158,211,51,59);
    for(let y=0;y<8;y++)fill(y?'#969086':'#bb4425',165,217+y*6,25+9*r(),2.2);
  });

  tags.forEach(([jp,en,bg,fg],i)=>{
    region(sign(i),(w,h)=>{
      const font=i%4===1||i%4===3?sdkFont:serif;
      fill(bg,0,0,w,h);gradient(0,0,w,h,'rgba(0,0,0,.28)','rgba(255,255,251,.10)','rgba(0,0,0,.18)');
      fill(fg,14,18,4,37);
      lettering(jp,130,51,fg,'bold 41px '+font,205);
      lettering(en,287,39,fg,'bold 12px '+sdkFont,99);
      lettering('SHINJUKU',287,53,fg,'10px Georgia',91);
    });
    region(blade(i),(w,h)=>{
      fill(bg,0,0,w,h);fill(fg,7,6,w-14,2);
      const text=Array.from(jp.replaceAll(' ',''));
      const size=Math.min(33,171/text.length);
      text.forEach((s,j)=>lettering(s,22,116+(j+.35-text.length*.5)*(size+6),fg,'bold '+size+'px '+(i%3?serif:sdkFont),35));
      fill(fg,6,213,w-12,1.4);
      lettering('1F',22,240,fg,'bold 17px '+sdkFont,35);
    });
  });
  // Sky and an invented neighboring elevation sampled by the glass shader.
  region(panorama,(w,h)=>{
    gradient(0,0,w,h,'#759abd','#b1c9d9','#edf1ed','#777d80','#424448');
    for(let j=0;j<2;j++)for(let x=0;x<w;) {
      let ww=Math.floor(70+r()*79),base=(j?.52:.18)*h+r()*90;
      let color=['#9b9893','#758694','#b9b8b6','#848e97'][Math.floor(r()*4)];
      fill(color,x,base,ww,h-base);
      for(let y=base+6;y<h;y+=15)for(let u=x+3;u<x+ww-6;u+=9) {
        fill(r()<.1?'#c0c2b0':r()<.5?'#41505a':'#35434e',u,y,7,11);
      }
      fill('#273035',x,base,ww,4);fill('#697478',x+8,base-14,22,14);
      fill('rgba(10,20,30,.22)',x+ww*.73,base,ww*.27,h-base);
      x+=ww;
    }
  });
  region(blank,(w,h)=>fill('#ffffff',0,0,w,h));
  region(flat,(w,h)=>{
    fill('#f4f2eb',0,0,w,h);
    for(let u=0;u<=w;u+=64) {
      fill('#b7b9b5',u,0,1.2,h);fill('#adafab',0,u,w,1.2);
    }
    for(let u=0;u<82;u++)fill('rgba(10,21,17,.045)',r()*w,r()*h,r()*8+1,r()*34);
    gradient(0,0,w,24,'rgba(0,0,0,.22)','rgba(0,0,0,0)');
    gradient(0,h-31,w,31,'rgba(0,0,0,0)','rgba(0,0,0,.22)');
  });
  region(shutter,(w,h)=>{
    gradient(0,0,w,h,'#504f4c','#b4b5ac','#93958e');
    for(let y=5;y<256;y+=6) {fill('rgba(0,0,0,.34)',0,y,w,1.1);fill('rgba(255,255,255,.3)',0,y+1,w,1.2);}
    fill('#747570',4,0,6,h);fill('#747570',w-10,0,6,h);
    fill('#44423e',115,188,26,6);
  });
  region(vent,(w,h)=>{
    fill('#ccc9b9',0,0,w,h);
    c.beginPath();c.arc(111,125,96,0,Math.PI*2);c.fillStyle='#575952';c.fill();
    for(let i=12;i<104;i+=6) {
      c.beginPath();c.arc(111,125,i,0,Math.PI*2);c.strokeStyle='#b1ad9e';c.lineWidth=2;c.stroke();
    }
    for(let i=0;i<8;i++) {
      c.beginPath();c.moveTo(111,125);c.lineTo(111+98*Math.cos(i*.7854),125+98*Math.sin(i*.7854));c.stroke();
    }
    fill('#594d42',212,28,38,7);fill('#afa89c',218,86,18,116);
  });
  region(poster,(w,h)=>{
    fill('#1d2e31',0,0,w,h);
    for(let j=0;j<2;j++) {
      fill(j?'#e6daba':'#eadfc5',6+j*125,8,119,237);
      lettering(j?'会報':'新 宿',67+j*125,36,'#2c3331','bold 25px '+serif,99);
      fill(j?'#967646':'#7c3026',15+j*125,46,100,68);
      lettering(j?'本日':'春 秋',65+j*125,91,'#fff6d2','bold 21px '+serif,94);
      for(let i=0;i<14;i++)fill('#80776a',16+j*125,119+i*8,70+r()*26,2);
    }
  });

  // Original graphic work for towers: billboard art, illuminated cinema
  // lettering and a small directory set distinct from shopfront labels.
  region(units(5),(w,h)=>{
    gradient(0,0,w,h,'#091427','#27566a','#ca6644');
    const halo=c.createRadialGradient(157,116,31,157,116,95);
    halo.addColorStop(0,'#ffb158');halo.addColorStop(1,'rgba(255,119,50,0)');
    fill(halo,0,0,w,h);
    c.beginPath();c.arc(157,116,41,0,Math.PI*2);c.fillStyle='#ffda96';c.fill();
    for(let j=0;j<2;j++)for(let x=0;x<w;) {
      const ww=6+r()*23,yy=(j?163:135)-r()*47;
      fill(j?'#162138':'#723d3a',x,yy,ww,h);
      for(let y=yy+4;y<183;y+=5)for(let u=x+3;u<x+ww-3;u+=5)if(r()<.4)fill('#d18e68',u,y,2,2);
      x+=ww;
    }
    gradient(0,142,w,114,'rgba(12,19,31,0)','#070c1b');
    lettering('始 発 の 街',128,201,'#fff4da','bold 25px '+serif,221);
    lettering('F I R S T   L I G H T',128,222,'#ffa86a','bold 9px '+sdkFont,221);
    lettering('新    宿    公    開',127,31,'#f5eed7','bold 13px '+serif,204);
  });
  region(units(6),()=>{
    gradient(0,0,256,256,'#423936','#191915','#0b0f15');
    for(let j=0;j<10;j++)fill('#272b30',j*27,0,1.7,256);
    for(let u=0;u<11;u++)fill('#a7432d',5+u*23,23,16,6);
    lettering('新 宿 映 画 館',128,103,'#fbf1dc','bold 34px '+sdkFont,224);
    lettering('C I N E M A',128,173,'#f67139','bold 39px Georgia',217);
    lettering('S H I N J U K U',128,219,'#ede4e0','bold 14px '+sdkFont,214);
  });
  region(units(7),()=>{
    const lines=[
      ['#941b22','#fff4da','焼肉横丁','YAKINIKU'],
      ['#e6ebe8','#1b4280','カラオケ','VOICE ROOM'],
      ['#276493','#f2f0da','卓球クラブ','TABLE TENNIS'],
      ['#edb32d','#251a12','喫茶と食事','CAFE'],

    ];
    lines.forEach(([bg,fg,title,sub],i)=>{
      const y=51*i;
      fill('#202025',0,y,256,51);fill(bg,3,y+3,250,45);
      lettering((6-i)+'F',25,y+32,fg,'bold 18px '+sdkFont,46);
      lettering(title,119,y+33,fg,'bold 23px '+sdkFont,120);
      lettering(sub,215,y+29,fg,'bold 9px '+sdkFont,64);
    });
    fill('#1e4142',0,204,127,52);fill('#433630',128,204,128,52);
    lettering('新 宿 駅',64,239,'#f0f6e6','bold 27px '+sdkFont,108);
    lettering('百 貨 店',192,239,'#fae6c6','bold 27px '+serif,110);
  });
  // The alpha plane is data, not transparency: every surface is opaque.
  // Merge the mask after painting so lettering, panes and steel can share a draw.
  const pixels=c.getImageData(0,0,W,H),color=pixels.data,glass=m.getImageData(0,0,W,H).data;
  function stampSigns(color){
  // The renderer harvests this atlas exactly once. Preserve its original
  // raster order (notably for the reflection panorama); finish the signs
  // only in this CPU tile, after reading back and before applying grain.
  const tile=document.createElement('canvas');
  tile.width=352;tile.height=256;
  const c=tile.getContext('2d',{willReadFrequently:true});
  function fill(ink,x,y,w,h){c.fillStyle=ink;c.fillRect(x,y,w,h);}
  function lettering(s,x,y,ink,font,max){
    c.font=font;c.textAlign='center';c.fillStyle=ink;c.fillText(s,x,y,max);
  }
  function region([x,y,w,h],paint){
    c.save();c.clearRect(0,0,w,h);paint(w,h);c.restore();
    const rgba=c.getImageData(0,0,w,h).data;
    for(let v=0;v<h;v++)color.set(rgba.subarray(4*v*w,4*(v+1)*w),4*((y+v)*W+x));
  }
  // Small silhouette marks repeat on the end-on blade so the same shop is
  // identifiable up and down the street. Shapes use local 40-unit coordinates.
  function crest(i,x,y,scale,ink,paper){
    c.save();c.translate(x,y);c.scale(scale,scale);
    c.lineWidth=2.5;c.lineCap='round';c.lineJoin='round';c.strokeStyle=ink;
    const path=(points,tone)=>{
      c.beginPath();c.moveTo(points[0],points[1]);
      for(let j=2;j<points.length;j+=2)c.lineTo(points[j],points[j+1]);
      if(tone){c.closePath();c.fillStyle=tone;c.fill();}else c.stroke();
    };
    const dot=(u,v,r,tone)=>{c.beginPath();c.arc(u,v,r,0,2*Math.PI);c.fillStyle=tone;c.fill();};
    const family=Math.floor(i/4);
    if(i===0){
      dot(10,2,6,ink);dot(10,2,3.5,paper);
      path([-15,-2,10,-2,8,6,4,10,-8,10,-13,6],ink);path([-14,13,11,13]);
      for(const s of [-6,1])path([s,-6,s-1,-10,s+1,-14]);
    }else if(i===1){
      path([-11,-15,-4,-15,-5,-6,-1,0,-1,13,-14,13,-14,0,-10,-6],ink);
      fill(paper,-12,2,9,6);
      path([2,0,16,0,14,6,9,9,4,6],ink);path([9,7,9,12]);path([5,13,13,13]);
    }else if(i===2||i===3){
      path([-16,-1,16,-1,12,6,5,11,-5,11,-12,6],ink);path([-6,13,6,13]);
      path([-12,-9,14,-14]);path([-12,-6,14,-9]);
      for(const u of [-6,-1])path([u,-7,u,-1]);
    }else if(family===1){
      for(let j=0;j<3;j++){
        const top=[-7,-15,-3][(j+i)%3];
        fill(ink,j*10-14,top,8,13-top);fill(paper,j*10-10,top+3,2,8-top);
      }
    }else if(i===8){
      path([-15,-3,15,-3,11,12,-11,12],ink);
      path([-10,-3,-4,-13]);path([10,-3,4,-13]);
      for(const u of [-6,0,6])fill(paper,u-1,0,2,9);
    }else if(i===9){
      path([-15,0,-9,9,9,9,15,0],ink);path([-9,12,9,12]);
      path([-4,-4,11,-13]);path([0,-4,13,-11]);dot(12,-12,3,ink);
    }else if(i===10){
      path([-13,13,-11,5,8,-14,15,-7,-4,12],ink);path([-10,5,-5,10,-8,10],paper);
      c.strokeStyle=paper;path([4,-9,10,-3]);path([-8,6,5,-6]);
    }else if(i===11){
      dot(-5,2,10,ink);dot(5,2,10,ink);path([0,-6,-4,-13]);
      path([1,-9,6,-15,14,-14,9,-9],ink);
    }else if(family===3){
      path([-17,-1,0,-14,17,-1,13,-1,0,-10,-13,-1],ink);
      path([-12,1,0,-7,12,1,12,13,-12,13],ink);
      fill(paper,-7,2,5,6);fill(paper,1,2,6,11);
    }else if(family===4){
      dot(-3,-3,12,ink);dot(2,-6,11,paper);dot(8,-2,2.5,ink);
      path([-14,10,-5,10,4,8,14,8]);path([-8,14,0,14,10,12]);
    }else if(family===5){
      for(const s of [-1,1]){
        path([s,-8,8*s,-12,16*s,-12,16*s,9,8*s,9,s,13],ink);
        c.strokeStyle=paper;path([s*5,-3,s*11,-5]);path([s*5,2,s*11,0]);
      }
    }else{
      path([-15,-13,15,-13,15,13,-15,13,-15,-13]);
      dot(7,-5,3.5,ink);path([-11,9,-3,-5,4,5,8,1,12,9],ink);
    }
    c.restore();
  }
  tags.forEach(([jp,en,stock,type],i)=>{
    const family=Math.floor(i/4),stripe=family===2,modern=family===1||family===6;
    const font=modern||stripe||i===3?sdkFont:serif;
    const bg=({3:'#aa321d',9:'#f5d258',27:'#aa492a'})[i]||stock;
    const fg=({9:'#852d1c',11:'#115b51'})[i]||type;
    // Retain the fascia colour, adding a lip and restrained cast shadows.
    // Deliberately do not touch the mask canvas or advance the city's RNG.
    function stockPanel(w,h) {
      fill(bg,0,0,w,h);
      const light=c.createLinearGradient(0,0,0,h);
      ['#12191c42','#fff8e206','#00061806','#10151345'].forEach((v,j)=>light.addColorStop(j/3,v));
      fill(light,0,0,w,h);
      fill('#0f14194a',0,0,3,h);fill('#fff6e12b',3,3,1,h-6);
      fill('#00061642',w-3,0,3,h);fill('#fffae685',3,3,w-6,1);
      fill('#0b0d115f',3,h-4,w-6,2);
    }
    region(sign(i),(w,h)=>{
      stockPanel(w,h);
      const flip=i%3===2,mark=flip?w-34:34,mid=flip?193:158,latin=flip?57:295;
      if(stripe){
        fill(fg,4,5,w-8,3);fill(fg,4,h-9,w-8,3);
        fill(i===9?'#faf3cc':'#c98245',4,h-13,w-8,2);
      }else if(!modern){
        c.strokeStyle=fg;c.globalAlpha=.61;c.lineWidth=1;c.strokeRect(7.5,7.5,w-15,h-15);c.globalAlpha=1;
      }else{
        fill(fg,flip?w-61:4,4,57,h-8);
        fill(fg,flip?105:245,16,1,40);
      }
      if(family===0||family===4){
        c.lineWidth=1.6;c.strokeStyle=fg;c.beginPath();c.arc(mark,36,21,0,Math.PI*2);c.stroke();
      }
      crest(i,mark,36,modern?1.11:1,modern?bg:fg,modern?fg:bg);
      const main='bold '+(jp.length>4?43:46)+'px '+font;
      lettering(jp,mid+1,54,'#1c111272',main,modern?162:172);
      lettering(jp,mid,52,fg,main,modern?162:172);
      const words=en.split(' ');
      const px=words.length===1&&en.length>7?15:17;
      words.forEach((word,j)=>lettering(word,latin,42+(2*j+1-words.length)*9,fg,'bold '+px+'px '+sdkFont,84));
      if(!modern&&words.length===1){
        fill(fg,latin-26,19,52,1.5);fill(fg,latin-26,51,52,1.5);
      }
    });
    region(blade(i),(w,h)=>{
      stockPanel(w,h);
      if(modern||stripe)fill(fg,3,4,w-6,40);
      else fill(fg,7,43,w-14,1.5);
      crest(i,w/2,24,.9,modern||stripe?bg:fg,modern||stripe?fg:bg);
      const chars=Array.from(jp.replaceAll(' ',''));
      const step=Math.min(41,164/chars.length);
      const face='bold '+Math.min(34,step-1)+'px '+font;
      chars.forEach((s,j)=>lettering(s,w/2,143+(j-(chars.length-1)/2)*step,fg,face,34));
      fill(fg,3,216,w-6,35);
      lettering('1F',w/2,241,bg,'bold 21px '+sdkFont,31);
    });
  });
  tile.width=tile.height=1;
}
  stampSigns(color);
  for(let p=0;p<color.length;p+=4) {
    const grit=(r()-.5)*11;
    color[p]+=grit;color[p+1]+=grit;color[p+2]+=grit;color[p+3]=255-glass[p];
  }
  c.putImageData(pixels,0,0);
  mask.width=mask.height=1;
  const tex=new THREE.CanvasTexture(canvas);
  tex.anisotropy=4;
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}


let atlasMaterial;
const lamps={value:0};
export function setFacadeTime(time) {
  lamps.value=time==='night'?1:time==='blue'?.65:time==='golden'?.24:0;
}
function sharedMaterial() {
  if(atlasMaterial)return atlasMaterial;
  atlasMaterial=new THREE.MeshStandardMaterial({
    map:paintAtlas(),roughness:.89,metalness:.045,vertexColors:true,
    side:THREE.FrontSide,shadowSide:THREE.DoubleSide,
  });
  // Reflect an adjacent imaginary street in the panes rather than sticking
  // the same diagonal highlight to every window. No render target or cubemap.
  atlasMaterial.onBeforeCompile=shader=>{
    shader.uniforms.tokyoLamps=lamps;
    shader.fragmentShader='uniform float tokyoLamps;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
       float paneCoverage = clamp((1.0 - sampledDiffuseColor.a) * 1.15,0.0,1.0);
       roughnessFactor = mix(roughnessFactor,.31,smoothstep(.10,.44,paneCoverage));
       diffuseColor.a = 1.0;`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       bool isLabel = vMapUv.y < .25 && (vMapUv.x < .665 || vMapUv.x > .75 && vMapUv.y < .125);
       if(vMapUv.x>.668 && vMapUv.x<.75 && vMapUv.y>.125 && vMapUv.y<.25) {
          float accent = vMapUv.x < .684 ? 2.55 : (vMapUv.x > .724 ? .32 : .0);
          totalEmissiveRadiance += diffuseColor.rgb * accent * (.042 + tokyoLamps);
       }
       if(isLabel) {
         totalEmissiveRadiance += diffuseColor.rgb * (.21 + tokyoLamps*1.52);
       }
       if(paneCoverage>.04) {
         vec3 eye=normalize(vViewPosition);
         vec3 beam=reflect(-eye,normal) * mat3(viewMatrix);
         vec3 wall=normal*mat3(viewMatrix);
         vec3 xAxis=vec3(wall.z,0.,-wall.x);
         vec3 pos=cameraPosition-vViewPosition*mat3(viewMatrix);
         vec3 virtualHit=pos+beam*(14./max(.35,dot(wall,beam)));
         float u=dot(virtualHit,xAxis)/52.;
         float v=clamp(.16+virtualHit.y/38.,.01,.99);
         vec2 lookup=vec2(.669+abs(fract(.5*u)*2.-1.)*.328,.251+v*.248);
         vec3 ref=texture2D(map, lookup).rgb;
         float grazing=1.-max(0.,dot(eye,normal));
         float refl=(.065+.21*grazing*grazing)*smoothstep(.04,.46,paneCoverage);
         float lit=smoothstep(.58,.98,paneCoverage);
         if(vMapUv.x < 2./3. && vMapUv.y>.50) {
           // Tenant variation follows actual pane boundaries in atlas space.
           // The constant facade tint varies slightly between 3x3 groups.
           // A reflected triangle wave, not a hard world-space cut through
           // the centre of a window; no time noise, extra sampler or light.
           vec2 grid = vMapUv * vec2(18.,12.);
           vec2 pane = floor(grid);
           float tenant = abs(2.*fract(pane.x*(.311+.108*pane.y) + pane.y*.319 + vColor.g*17.73)-1.);
           float warmth = abs(2.*fract(pane.y*.277-pane.x*.213 + vColor.g*13.173)-1.);
           float glazing = smoothstep(.26,.48,paneCoverage);
           float occupied = smoothstep(.59,.79,tenant+.143*lit)*glazing;
           float cap = smoothstep(.12,.92,fract(grid.y));
           float sky = smoothstep(.0,.68,beam.y);
           float horizon = smoothstep(.0,.94,v);
           vec3 dusk = vec3(.145,.242,.394);
           #ifdef USE_FOG
             dusk += .82*fogColor;
           #endif
           vec3 outlook = mix(vec3(.88,.99,1.12),dusk,tokyoLamps);
           float fresnel = (.12+.30*grazing*grazing + .055*sky)*glazing;
           vec3 silhouette = ref*(.65+.38*horizon)+vec3(.012,.024,.042)*sky;
           totalEmissiveRadiance += silhouette*outlook*fresnel*(1.-.54*occupied*tokyoLamps);
           vec3 lamp = mix(vec3(.65,.82,1.),vec3(1.,.64,.325),smoothstep(.25,.68,warmth));
           vec3 room = mix(diffuseColor.rgb*1.45+vec3(.073,.066,.058),diffuseColor.rgb*1.16,lit);
           totalEmissiveRadiance += room*lamp*occupied*(.095+tokyoLamps*(.80+cap*.91));
           diffuseColor.rgb *= 1.-tokyoLamps*glazing*(.58-.49*occupied);
         } else {
           totalEmissiveRadiance += (ref+vec3(.004,.008,.010))*refl*(1.-.83*tokyoLamps);
           totalEmissiveRadiance += lit*diffuseColor.rgb*(.17+tokyoLamps*1.35)*vec3(1.0,.85,.68);
         }
       }`);
  };
  return atlasMaterial;
}


// Compact indexed batches. A section's x runs along the wall and z points
// *out* of the footprint. Keeping that basis right-handed also keeps text
// correctly oriented on both sides of projecting signboards.
const colors=new Map();
function linear(rgb) {
  if(!colors.has(rgb))colors.set(rgb,new THREE.Color(rgb));
  return colors.get(rgb);
}
const iron=0x454647, steel=0x858783, silver=0xb4b3ac, bone=0xe5e0d4;
const finish=[0xc7c3b8,0x53616b,0x855445,0xb1a68f,0x8d9c9e,0xb4b8b7,0xd0cdc4,0x9b8e81];
const white=0xffffff;
const whiteSwatch=rect(2112,1600,100,100);
class Shell {
  constructor() {
    this.xyz=[];this.uv=[];this.rgb=[];this.indices=[];
  }
  wall(ax,az,ux,uz) {
    this.ax=ax;this.az=az;this.ux=ux;this.uz=uz;
  }
  pt(x,y,z) {
    this.xyz.push(this.ax+x*this.ux-z*this.uz,y,this.az+x*this.uz+z*this.ux);
  }
  face(tex,shade,value=1) {
    const i=this.xyz.length/3-4;
    this.indices.push(i,i+1,i+2,i,i+2,i+3);
    const [x,y,w,h]=tex;
    const u=(x+1.7)/W,v=1-(y+h-1.7)/H,r=(x+w-1.7)/W,t=1-(y+1.7)/H;
    this.uv.push(u,v,r,v,r,t,u,t);
    const rgb=linear(shade);
    for(let j=0;j<4;j++)this.rgb.push(rgb.r*value,rgb.g*value,rgb.b*value);
  }
  front(x,y,w,h,z,tex,shade=white,shadeValue=1) {
    this.pt(x,y,z);this.pt(x+w,y,z);this.pt(x+w,y+h,z);this.pt(x,y+h,z);
    this.face(tex,shade,shadeValue);
  }
  // Wall attached volumes omit their hidden back faces.
  box(x,y,z,w,h,d,shade,frontTex,sideTex) {
    const b=x+w,t=y+h,f=z+d;
    this.front(x,y,w,h,f,frontTex||whiteSwatch,frontTex?white:shade);
    this.pt(x,y,z);this.pt(x,y,f);this.pt(x,t,f);this.pt(x,t,z);
    this.face(sideTex||whiteSwatch,sideTex?white:shade);
    this.pt(b,y,f);this.pt(b,y,z);this.pt(b,t,z);this.pt(b,t,f);
    this.face(sideTex||whiteSwatch,sideTex?white:shade);
    if(sideTex&&z>0) {
      this.pt(b,y,z);this.pt(x,y,z);this.pt(x,t,z);this.pt(b,t,z);
      this.face(whiteSwatch,shade,.72);
    }
    if(h>w*2.5&&!sideTex&&!frontTex)return; // caps are covered by fascia on narrow mullions
    this.pt(x,t,f);this.pt(b,t,f);this.pt(b,t,z);this.pt(x,t,z);
    this.face(whiteSwatch,shade);
    this.pt(x,y,z);this.pt(b,y,z);this.pt(b,y,f);this.pt(x,y,f);
    this.face(whiteSwatch,shade,.65);
  }
  roof(points,height,area,detail,seed) {
    const outline=points.map(([x,z])=>new THREE.Vector2(x,z));
    const first=this.xyz.length/3;
    const roofColor=linear(0x666865);
    for(const [x,z] of points) {
      this.xyz.push(x,height,z);
      this.uv.push(2176/W,1-1664/H);
      this.rgb.push(roofColor.r,roofColor.g,roofColor.b);
    }
    for(const [ia,ib,ic] of THREE.ShapeUtils.triangulateShape(outline,[])) {
      const a=points[ia],b=points[ib],c=points[ic];
      const flip=(b[0]-a[0])*(c[1]-a[1])>(c[0]-a[0])*(b[1]-a[1]);
      this.indices.push(first+ia,first+(flip?ic:ib),first+(flip?ib:ic));
    }
    if(!detail||area<=69)return;
    const center=roofInteriorPoint(points);
    if(!center)return;
    let d2=Infinity;
    for(let j=0;j<points.length;j++) {
      const a=points[j],b=points[(j+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((center[0]-a[0])*dx+(center[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
      d2=Math.min(d2,(center[0]-a[0]-t*dx)**2+(center[1]-a[1]-t*dz)**2);
    }
    // Test the footprint of the whole unit against the concave outline.
    const large=d2>6.5&&height>14;
    const w=large?3.2:1.45,h=large?2.4:.84,d=large?2.7:1.03;
    if(d2<(w*w+d*d)*.25)return;
    this.wall(center[0],center[1],1,0);
    this.box(-w*.5,height,-d*.5,w,h,d,steel,large?flat:vent);
    this.wall(center[0],center[1],-1,0);
    this.front(-w*.5,height,w,h,d*.5,flat,steel);
    if(large&&seed%3===0)this.box(-.07,height+h,0,.14,2.4,.14,iron);
  }
  finish(group) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,sharedMaterial());
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.userData.ownedGeometry=true;
    mesh.userData.streetShell=true; // Packed Float32 attributes, unit normals.
    group.add(mesh);
  }
}


// At street level the exact source outline takes precedence. Above the
// retail plinth an inset slab is fitted *inside* that outline, even for an
// L-shaped block: reject a candidate if any boundary clips its rectangle.
function insetTower(points,edges,cinema) {
  const center=roofInteriorPoint(points);
  if(!center)return null;
  const [cx,cz]=center;
  const dir=edges.reduce((a,b)=>a.len>b.len?a:b);
  const ux=cinema?.961:dir.ux,uz=cinema?.276:dir.uz;
  let w=0,d=0;
  const corners=points.map(([x,z])=>{
    const u=(x-cx)*ux+(z-cz)*uz,v=-(x-cx)*uz+(z-cz)*ux;
    w=Math.max(w,Math.abs(u));d=Math.max(d,Math.abs(v));
    return [u,v];
  });
  w=cinema?21.2:w*.86; d=cinema?13.6:d*.75;
  for(let tries=0;tries<12;tries++,w*=.90,d*=.90) {
    if(Math.min(w,d)<3.7)break;
    const intersects=corners.some(([x,z],i)=>{
      const [a,b]=corners[(i+1)%corners.length];
      let lo=0,hi=1;
      for(const [p,q] of [[x-a,x+w],[a-x,w-x],[z-b,z+d],[b-z,d-z]]) {
        if(Math.abs(p)<1e-8){if(q<0)return false;continue;}
        if(p<0)lo=Math.max(lo,q/p);else hi=Math.min(hi,q/p);
        if(lo>hi)return false;
      }
      return true;
    });
    if(!intersects) {
      return [[-w,d],[w,d],[w,-d],[-w,-d]].map(([u,v])=>[cx+u*ux-v*uz,cz+u*uz+v*ux]);
    }
  }
  return null;
}

// Long subdivided shopping façades around the station need a continuous
// parapet and glass galleries, not the same shop flags on every small edge.
function stationFront(g,len,y0,top,edge,seed,tint,store,detail){
 const base=store?9.1:7.65;
 upperFloors(g,len,y0,base,store?2:1,1,false,false,seed,store?0xcedadb:0xb4bec7);
 if(store){
  g.front(0,base,len,top-base,0,flat,0xc6bfae);
  g.box(.0,base-.13,0,len,.39,.48,0x676968);
  g.box(0,top-.36,0,len,.38,.62,0x817869);
  for(const level of [.28,.78]){
   const y=base+(top-base)*level;
   g.front(0,y,len,1.46,.08,upper(6),0x6b827e);
   g.box(0,y+1.45,0,len,.16,.25,0x928f84);
  }
  if(detail&&len>1.3){
   const n=Math.ceil(len/1.54),pitch=len/n;
   for(let j=0;j<n;j++)g.box(j*pitch+.084,base+.32,0,.113,top-base-.71,.145,0x96887d);
  }
  if(len>17){
   const w=Math.min(len*.73,18.49),y=base+(top-base)*.47;
   g.box((len-w)/2,y,0,w,3.25,.37,0x313e44,mallSign);
  }else if(len>8.1&&seed%2===1)g.box(len*.2,base+7.12,.17,len*.6,5.415,.32,iron,poster);
 }else{
  const count=Math.max(1,Math.round(len/4.32)),step=len/count;
  upperFloors(g,len,base,top,3,4,false,false,seed,0xa2bcc3);
  g.box(0,base-.44,.0,len,.375,.62,0x57686c);
  for(let k=0;k<count;k++)g.box(k*step,base,0,.218,top-base,.267,0x97a4ab);
  if(len>9.5){
   const w=Math.min(12,len*.79);
   g.box((len-w)/2,base+1.09,.1,w,2.26,.33,0x26453e,stationSign);
  }
 }
 g.box(0,y0-.284,.0,len,.281,.89,0x82817b);
 if(detail)g.front(0,y0-.154,len,.054,.893,lightStrip,0xffe7b3);
}

function cinemaPodium(g,len,ground,top,edge,seed,tint) {
  const panel=ground+6.6;
  upperFloors(g,len,ground,panel,2,1,false,false,seed,tint);
  g.front(0,panel,len,top-panel,0,flat,0x393c42);
  g.box(0,panel,0,len,.44,.62,steel);
  g.box(0,top-.43,0,len,.43,.65,0xb4b1a9);
  if(len<8)return;
  const count=Math.ceil(len/1.42);
  for(let i=1;i<count;i++)g.box((len/count)*i-.052,panel+.48,0,.104,top-panel-.95,.22,0x6e6b67);
  if(len>20) {
    const half=len*.5;
    const signWidth=Math.min(18,len*.53);
    const signH=Math.min(9,top-panel-2);
    const y=(top+panel-signH)*.5;
    g.box(half-signWidth/2,y,0,signWidth,signH,.49,iron,units(6));
    if(len>32)for(const dir of [-1,1]) {
      const w=Math.min((len-signWidth)*.5-1.5,8);
      g.box(half+dir*(signWidth/2+.95+w*.5)-w*.5,y-.55,0,w,signH+1.1,.45,iron,units(5));
    }
  }
  if(edge.ux>.6&&len>22) {
    for(let j=0;j<3;j++)g.box(len*.22+j*len*.192,ground+.31,0,len*.181,2.23,.36,iron,sign([2,9,20][j]));
  }
}
// Cut the upper slab in its own basis. The retail podium, footprint,
// entrance, row pitch, roof elevation and special landmarks are untouched.
// Each original face is followed by 1–3 tangent returns at its right corner.
function towerRings(tower,cinema,seed) {
  const vectors=tower.map(([x,z],i)=>{
    const [tx,tz]=tower[(i+1)%4],d=Math.hypot(tx-x,tz-z);
    return [(tx-x)/d,(tz-z)/d,d];
  });
  const span=Math.min(...vectors.map(v=>v[2]));
  const cut=Math.min(.19*span,cinema?4.65:[2.14,2.72,3.66][seed%3]);
  const facets=cinema?3:cut>3.25?2:1;
  const ring=[];
  for(let i=0;i<4;i++){
    const [x,z]=tower[i],[qx,qz]=tower[(i+1)%4];
    const [u,v]=vectors[i],[tx,tz]=vectors[(i+1)%4];
    ring.push([x+u*cut,z+v*cut],[qx-u*cut,qz-v*cut]);
    for(let j=1;j<facets;j++) {
      const t=Math.PI*.5*j/facets,run=cut*(1-Math.sin(t)),rise=cut*(1-Math.cos(t));
      ring.push([qx-u*run+tx*rise,qz-v*run+tz*rise]);
    }
  }
  // Identical cut and shoulder at both LODs: no silhouette jump on approach.
  const cx=(tower[0][0]+tower[2][0])*.5,cz=(tower[0][1]+tower[2][1])*.5;
  const scale=cinema?.915:.947;
  return {ring,step:facets+1,spans:vectors.map(v=>v[2]),top:ring.map(([x,z])=>[cx+(x-cx)*scale,cz+(z-cz)*scale])};
}
function towerBody(g,tower,base,height,seed,detail,cinema) {
  const crown=height-(cinema?5.6:2.85);
  const upperRows=Math.max(1,Math.round((crown-base)/3.58));
  const design=cinema?5:[1,4,6][seed%3];
  const {ring,top,step,spans}=towerRings(tower,cinema,seed);
  const shoulderY=height-(cinema?1.38:.48);
  const metal=cinema?0x87929a:[0x818f99,0x738892,0xa7a599][seed%3];
  const point=(p,y)=>[p[0],y,p[1]];
  for(let i=0;i<ring.length;i++) {
    const j=(i+1)%ring.length,[x,z]=ring[i],[ex,ez]=ring[j];
    const len=Math.hypot(ex-x,ez-z),main=i%step===0,side=Math.floor(i/step);
    g.wall(x,z,(ex-x)/len,(ez-z)/len);
    const style=main?design:design===1?4:1;
    const tint=main?(cinema?0xc6d3dc:0xe4e8e8):0xb8cfda;
    upperFloors(g,len,base,crown,upperRows,style,false,false,main?seed+side:seed+i*17,tint);
    g.front(0,crown,len,shoulderY-crown,0,flat,main?0x48525c:0x384755);
    panel3(g,point(ring[i],shoulderY),point(ring[j],shoulderY),point(top[j],height-.19),point(top[i],height-.19),metal);
    panel3(g,point(top[i],height-.19),point(top[j],height-.19),point(top[j],height),point(top[i],height),
      cinema||!main?0xb29a79:0x88949d,cinema||!main?lightStrip:whiteSwatch);
    if(!main)continue;
    const lip=Math.min(.29,len*.052);
    for(const x of [lip*.52,len-lip*.52])sunFin(g,x,base,lip,shoulderY-base,.22,metal,true);
    g.box(0,base+.24,0,len,.52,.27,0x454854);
    if(detail||cinema) {
      for(let j=0;j<3;j++)g.box(.02,crown+.38+j*.56,0,len-.04,.14,.165,0x9ba6af);
      // Do not drop a sign or shrink its lettering when trimming the ends.
      if(spans[side]>16) {
        g.box(.9,crown-1.57,0,len-1.8,1.57,.14,0x353c43);
        if(side%2===0) {
          const w=Math.min(14.5,spans[side]*.52);
          g.box(len*.5-w*.5,crown-.24,0,w,2.6,.49,iron,sign(cinema?16:4+(seed%4)));
        }
      }
      for(let y=9;y<upperRows-3;y+=9)g.box(lip,base+y*(crown-base)/upperRows-.33,0,len-lip*2,.65,.28,0x586971);
    }
  }
  g.roof(top,height,400,detail,seed);
}


function glassStreet(g,x,w,h,kind,seed) {
  if(w<.025)return;
  if(w<1.05) {
    g.front(x,0,w,h,0,flat,silver);
    return;
  }
  // 3–6 m window bays, never a full-width stretched title.
  const n=Math.max(1,Math.round(w/4.7));
  for(let j=0;j<n;j++) {
    const bay=w/n;
    const tile=kind===0&&((j+seed)%2)?7:
      kind===2&&seed%4===2&&j%3!==1?5:
      kind===2&&(j+seed)%3===0?6:
      kind===1&&j%3===1?4:
      kind===5&&j%3===1?7:kind;
    const closed=n>=2&&(seed+j)%7===1;
    const left=x+j*bay;
    g.front(left,0,bay,h,0,closed?shutter:shop(tile));
  }
}

function entry(g,doorX,width,ground,kind,item,detail,accessDoor=false) {
  const left=doorX-width*.5,top=Math.min(ground-.22,2.53);
  if(!accessDoor)g.front(left,0,width,top,0,door(kind===0&&item%2?7:kind));
  g.front(left,top,width,ground-top,0,flat,iron);
  if(!detail)return;
  for(const x of [left,left+width-.068])g.box(x,0,0,.068,top,.094,steel);
  g.box(left,top-.08,0,width,.08,.12,iron);
  g.box(left,.046,0,width,.052,.19,silver);
  if(width>1.22&&!accessDoor) {
    for(const x of [doorX-.096,doorX+.07])g.box(x,.89,0,.026,.58,.058,silver);
  }
}

function foldCanopy(g,x,y,w,shade,kind,seed,primary){
  // Fabric tension seams and a curved drop-hem, integrated in the shell.
  const n=Math.min(8,Math.max(3,Math.round(w/.59))),step=w/n;
  for(let i=0;i<n;i++){
    const a=x+i*step,b=a+step;
    g.pt(a+.028,y-.389,.88);g.pt(b-.028,y-.389,.88);g.pt(b,y-.353,.88);g.pt(a,y-.353,.88);
    g.face(whiteSwatch,shade,.91);
    // Face the pavement; unlike the roof these planes point outward.
    if(primary&&i>0){
      g.pt(a-.01,y-.197,.87);g.pt(a+.01,y-.197,.87);g.pt(a+.01,y+.003,.116);g.pt(a-.01,y+.003,.116);
      g.face(whiteSwatch,shade,.72);
    }
  }
  if(primary){
    for(const a of [x+.104,x+w-.122]){
      g.pt(a,y-.385,.104);g.pt(a,y-.212,.803);g.pt(a,y-.193,.803);g.pt(a,y-.364,.104);
      g.face(whiteSwatch,steel);
      g.pt(a,y-.364,.104);g.pt(a,y-.193,.803);g.pt(a,y-.212,.803);g.pt(a,y-.385,.104);
      g.face(whiteSwatch,iron);
    }
    if(kind===2&&seed%2===0)g.front(x+.065,y-.315,w-.13,.022,.883,whiteSwatch,bone);
  }
}
function housingFinish(g,width,ground,height,style,dy,seed){
  if(width<4.2||height-ground<2.6)return;
  if((style===2||style===3)&&dy>2.31){
    for(let level=0;level<Math.min(2,Math.round((height-ground)/dy));level++){
      const y=ground+level*dy;
      // Continuous fabricated fascia, drainage channel and dark soffit.
      g.front(.115,y+.067,width-.23,.015,.629,whiteSwatch,steel);
      g.front(.115,y-.018,width-.23,.024,.628,whiteSwatch,iron);
      g.front(.13,y+.936,width-.26,.017,.588,whiteSwatch,bone);
      if(width>5.5&&level===seed%2){
        const x=seed%3===1?.4:width*.44;
        g.box(x,y+.146,.272,.93,.252,.231,0x63544a);
        g.front(x-.016,y+.346,.962,.051,.511,whiteSwatch,0x958475);
        for(let i=0;i<6;i++){
          const xx=x+.03+i*.145,h=.16+.18*((i+seed)%3)/2;
          g.pt(xx,y+.398,.381);g.pt(xx+.117,y+.398,.381);g.pt(xx+.159,y+.398+h,.41);g.pt(xx+.083,y+.428+h,.405);
          g.face(whiteSwatch,[0x4a6041,0x63734c,0x374f39][i%3]);
        }
      }
    }
  }else if(style!==1&&style!==4&&height-ground<47){
    const x=seed%2===0?.11:width-.19;
    g.box(x,ground,0,.075,height-ground-.16,.092,steel);
    g.front(x+.011,ground,.011,height-ground-.17,.096,whiteSwatch,bone);
    for(let i=0;i<Math.min(4,Math.floor((height-ground)/dy));i++)
      g.front(x-.019,ground+dy*i+.14,.111,.067,.104,whiteSwatch,iron);
  }
}
function ribbedLantern(g,x,y,seed){
  // Chōchin: a single welded profile for soft cylindrical paper and narrow
  // dark collars. Use exactly the existing shell, UV swatch and color space.
  const z=.47,tone=seed%2?0xc24526:0xe9bc7c,glow=seed%2?0xe55d36:0xf5dba5;
  const rows=[[-.63,.067,iron,.73],[-.603,.073,iron,.85],[-.59,.084,tone,.74],
    [-.557,.114,tone,.97],[-.511,.122,glow,1],[-.32,.122,glow,1.08],
    [-.277,.114,tone,.93],[-.246,.084,tone,.75],[-.235,.073,iron,.89],[-.206,.067,iron,.79]];
  const n=10,start=g.xyz.length/3;
  const [u,v,w,h]=whiteSwatch;
  for(let i=0;i<rows.length;i++)for(let j=0;j<n;j++){
    const [yy,r,shade,lit]=rows[i],a=Math.PI*2*j/n,light=lit*(j%2?.957:1.02);
    const c=linear(shade);
    g.pt(x+Math.sin(a)*r,y+yy,z+Math.cos(a)*r);
    g.rgb.push(c.r*light,c.g*light,c.b*light);g.uv.push((u+w/2)/W,1-(v+h/2)/H);
    if(i){
      const q=start+n*(i-1)+j,b=start+n*(i-1)+(j+1)%n;
      g.indices.push(q,b,q+n,b,b+n,q+n);
    }
  }
  const end=start+(rows.length-1)*n;
  for(let j=1;j<n-1;j++)g.indices.push(start,start+j+1,start+j,end,end+j,end+j+1);
  g.box(x-.01,y-.206,z-.01,.02,.205,.02,iron);
}
function shopfront(g,length,ground,height,kind,style,seed,doorX,detail,accessDoor=false) {
  const isFront=doorX!==null;
  const item=kind*4+(isFront?(seed+2)%4:seed%4), retail=(kind===0||kind===2||kind===5);
  const commercial=length>=8.5&&kind!==3&&(retail||seed%3!==0);
  if(length<1.7&&!isFront) {
    g.front(0,0,length,ground,0,flat,finish[style]);return;
  }
  if(!isFront&&!commercial&&(seed%6===0||seed%5===1)) {
    g.front(0,0,length,ground,0,flat,finish[style]);
    if(detail&&length>4.2&&seed%5===1) {
      g.box(.64,.1,0,2.25,2.51,.066,steel,shutter);
      g.box(.51,2.7,0,2.53,.19,.31,steel);
      g.box(3.23,.65,0,.50,.83,.16,iron,vent);
    }
    return;
  }
  const sill=Math.min(2.69,ground-.22);
  if(isFront) {
    const opening=Math.min(1.67,2*Math.min(doorX,length-doorX)-.04);
    glassStreet(g,0,doorX-opening*.5,sill,kind,seed);
    glassStreet(g,doorX+opening*.5,length-doorX-opening*.5,sill,kind,seed+1);
    entry(g,doorX,opening,sill,kind,item,detail,accessDoor);
  } else glassStreet(g,0,length,sill,kind,seed);
  g.front(0,sill,length,ground-sill,0,flat,kind===3?finish[style]:iron);
  if(!detail||!isFront&&!commercial)return;

  // The shallow reveal and projecting fascia throw real shadows along the shopfront.
  const trim=kind===0||kind===5?0x4a342a:kind===4?0x38332d:iron;
  const shade=[0x31453c,0x7c2824,0xab8558,0x8c3123][seed%4];
  const canopy=(kind===0||kind===2||kind===5)&&seed%3!==2;
  g.box(.02,0,0,.127,ground,.118,trim);
  if(length>2.55)g.box(length-.15,0,0,.13,ground,.12,trim);
  g.box(.02,sill-.06,0,length-.04,.095,.21,trim);
  if(length<2.65)return;
  const center=isFront?doorX:length*.5;
  const w=Math.min(kind===3?2.1:4.7,length-.23,(ground-sill-.08)*5.5);
  const left=Math.min(length-.09-w,Math.max(.09,center-w*.5));
  const h=Math.min(.82,w*.208);
  if(w>.91)g.box(left,sill+(ground-sill-h)*.51,0,w,h,.16,trim,sign(item));
  if(canopy&&w>1.8) {
    // Slightly pitched canvas roof. Both sides are explicit so it has a dark lining below.
    const out=left+w,y=sill+.04;
    g.pt(left,y-.20,.87);g.pt(out,y-.20,.87);g.pt(out,y,.115);g.pt(left,y,.115);
    g.face(whiteSwatch,shade);
    g.pt(left,y,.115);g.pt(out,y,.115);g.pt(out,y-.20,.87);g.pt(left,y-.20,.87);
    g.face(whiteSwatch,shade,.64);
    g.box(left,y-.36,.82,w,.16,.054,shade);
    g.front(left,y-.335,w,.014,.877,whiteSwatch,bone);
    foldCanopy(g,left,y,w,shade,kind,seed,isFront);
  }
  // Narrow Japanese projecting signs show the business type in both walking directions.
  if(height>=5.45&&kind!==3&&(retail||seed%5!==0)) {
    const x=(isFront?center<length/2:seed%2===0)?length-.39:.19;
    const y=sill+.33, h=Math.min(height-.2-y,retail||kind===4?5.87:4.18);
    const depth=Math.min(1.17,h*.21);
    const projection=isFront&&(style===2||style===3)?.66:.28;
    for(const yy of [y+.12,y+h-.22])g.box(x+.035,yy,0,.12,.105,projection+.03,iron);
    g.box(x,y,projection,.19,h,depth,steel,undefined,blade(item));
    g.front(x+.02,y+.03,.15,h-.06,projection+depth+.013,whiteSwatch,shade);
  }
  if(height>9.5&&length>5.15&&kind!==3&&(!isFront||style!==2&&style!==3)) {
    const base=ground+.73;
    const sw=Math.min(length*.21,2.46,(height-base-.36)/4.5);
    const sx=center>length*.5?.62:length-sw-.62;
    if(sw>.79&&(retail||seed%3===0)) {
      g.box(sx,base,0,sw,Math.min(12.5,sw*4.9),.38,iron,blade(kind*4+(item+1)%4));
      g.box(sx-.035,base-.13,0,sw+.07,.13,.47,steel);
    }
    if((seed%3===1||length>12&&seed%2===0)&&length>=6.1) {
      const width=Math.min(5.83,length-sw-1.54);
      const x=center>length*.5?length-width-.66:.66;
      const h=Math.min(height-base-.35,width*.66);
      if(h>1.1) {
        const tile=seed%6===1?rect(2816,1792,256,204):sign(kind*4+(item+3)%4);
        g.box(x,base,0,width,seed%6===1?h:h*.52,.31,iron,tile);
      }
    }
  }
  if(!isFront)return;
  if(kind===0&&length>4.6&&canopy&&w>3.1)ribbedLantern(g,center<length/2?left+w-.3:left+.3,sill-.12,seed);
  if(length>3.95&&kind!==3&&seed%3!==1) {
    const x=center<length/2?length-1.04:.26;
    g.box(x,.94,.012,.70,.85,.052,iron,poster);
  }
  if(length>6.3&&height>=6.5&&height<9.5&&seed%3===0&&style!==2&&style!==3) {
    g.box(length-.52,.12,0,.083,height-.26,.096,steel);
    g.box(length-1.82,ground+.32,0,1.12,.76,.4,steel,vent);
  }
}
// A folded mullion has independent, oblique sun-facing and shade-facing
// returns. Keep the original three quads and the original depth budget.
function sunFin(g,x,y,w,h,d,color,cap=false) {
  const a=x-w*.5,b=x-w*.21,c=x+w*.21,f=x+w*.5;
  g.pt(a,y,0);g.pt(b,y,d);g.pt(b,y+h,d);g.pt(a,y+h,0);
  g.face(whiteSwatch,color,.74);
  g.front(b,y,c-b,h,d,whiteSwatch,color);
  g.pt(c,y,d);g.pt(f,y,0);g.pt(f,y+h,0);g.pt(c,y+h,d);
  g.face(whiteSwatch,color,.83);
  if(cap) {
    // Tower fins terminate at an inward-tapered shoulder, not a fascia.
    g.pt(a,y+h,0);g.pt(b,y+h,d);g.pt(c,y+h,d);g.pt(f,y+h,0);
    g.face(whiteSwatch,color);
    g.pt(f,y,0);g.pt(c,y,d);g.pt(b,y,d);g.pt(a,y,0);
    g.face(whiteSwatch,color,.58);
  }
}
// Folded drip edge, incl. underside. Ends taper directly into the wall.
// A single section per eligible secondary wall, above shop or lobby level.
function returnFlashing(g,len,y,color,depth) {
  const a=.075,b=len-.075,j=.09;
  g.pt(a+j,y,depth);g.pt(b-j,y,depth);g.pt(b-j,y+.093,depth);g.pt(a+j,y+.093,depth);
  g.face(whiteSwatch,color);
  g.pt(a+j,y+.093,depth);g.pt(b-j,y+.093,depth);g.pt(b,y+.16,0);g.pt(a,y+.16,0);
  g.face(whiteSwatch,color,.94);
  g.pt(a,y-.07,0);g.pt(b,y-.07,0);g.pt(b-j,y,depth);g.pt(a+j,y,depth);
  g.face(whiteSwatch,color,.48);
  g.pt(a,y-.07,0);g.pt(a+j,y,depth);g.pt(a+j,y+.093,depth);g.pt(a,y+.16,0);
  g.face(whiteSwatch,color,.65);
  g.pt(b-j,y,depth);g.pt(b,y-.07,0);g.pt(b,y+.16,0);g.pt(b-j,y+.093,depth);
  g.face(whiteSwatch,color,.65);
}
function upperFloors(g,length,ground,height,rows,style,primary,detail,seed,tint) {
  if(height<=ground)return;
  const h=height-ground;
  if(length<1.66||h<1.9) {
    g.front(0,ground,length,h,0,flat,finish[style]);return;
  }
  const cols=Math.max(1,Math.round(length/[3.25,3.87,3.16,3.59,4,2.94,2.58,3.18][style]));
  const bay=length/cols,perFloor=h/rows;
  const [tx,ty,tw,th]=upper(style);
  // Move spare bays between ends of a glazed run at each three-storey band.
  // E.g. 14 bays: 3+3+3+3+2, then 2+3+3+3+3. Same faces, same mullion grid.
  const slack=rows>=6&&cols>=6&&(style===1||style===4||style===5)?(3-cols%3)%3:0;
  for(let x=0;x<cols;x+=3) {
    const across=Math.min(cols-x,3),u=(seed+x)%(4-across);
    for(let y=0;y<rows;y+=3) {
      const up=Math.min(rows-y,3),v=(seed+y)%(4-up);
      let left=x,width=across,offset=u;
      if(slack){
        const shift=(y/3)%(slack+1);
        left=Math.max(0,x-shift);
        width=Math.min(cols,x+3-shift)-left;
        offset=x===0?shift:0;
      }
      const cell=rect(tx+offset*tw/3,ty+v*th/3,tw*width/3,th*up/3);
      // Keep one stable finish for each bay pack in both LODs. Small linear-
      // colour variations also root the window light pattern in that pack.
      const zone=Math.imul(seed^Math.imul(x+31,271)^Math.imul(y+59,487),0x45d9f3b)>>>0;
      const wash=.932+.068*((zone^(zone>>>16))&255)/255;
      g.front(left*bay,ground+y*perFloor,bay*width,perFloor*up,0,cell,tint,wash);
    }
  }
  if(!detail)return;
  if(primary&&length>3.7) {
    g.box(.018,height-.18,0,length-.036,.18,.14,silver);
    g.box(.015,ground-.067,0,length-.03,.105,.185,steel);
  }
  if(!primary) {
    if(length>=7.4&&rows>=3&&perFloor>2.38) {
      const floor=rows>=6?Math.floor(rows*.62):rows-1;
      const glazed=(style===1||style===4||style===5);
      returnFlashing(g,length,ground+floor*perFloor-.07,glazed?steel:finish[style],glazed?.23:.17);
    }
    return;
  }
  housingFinish(g,length,ground,height,style,perFloor,seed);
  if(style===1||style===4||style===6) {
    const step=Math.max(1,Math.ceil(cols/8));
    for(let i=step;i<cols;i+=step) {
      const width=style===6?.245:.13;
      sunFin(g,i*bay,ground,width,h,style===6?.32:.18,style===4?iron:silver);
    }
  } else if(style===2||style===3) {
    for(let i=0;i<Math.min(rows,3);i++){
      let y=ground+i*perFloor;
      g.box(.115,y-.035,0,length-.23,.17,.62,finish[style]);
      g.box(.12,y+.95,.52,length-.24,.056,.055,iron);
      for(let j=0;j<=Math.min(cols,5);j++)g.box(.12+j*((length-.285)/Math.min(cols,5)),y+.125,.51,.045,.84,.06,steel);
      if(length>4.2)g.box(length-1.1,y+.137,.025,.836,.57,.37,silver,vent);
    }
  } else {
    const step=Math.max(1,Math.ceil(rows/7));
    for(let i=step;i<rows;i+=step)g.box(.03,ground+i*perFloor-.08,0,length-.06,.11,.17,finish[style]);
  }
}

// Only the published public rooms get real glass apertures. Each window
// uses the same cut rectangle as the inside wall and the backing batch.
function brushedSill(g,x,width,edge,trim){
  // Largely recessed aluminum on the EXISTING sill's upper surface.
  // Under a walking camera only the inset strip and two grooves show.
  const a=x+.042,b=x+width-.042,y=.03675;
  function strip(z1,z2,tone,dy=0){
    g.pt(a,y+dy,z2);g.pt(b,y+dy,z2);g.pt(b,y+dy,z1);g.pt(a,y+dy,z1);
    g.face(whiteSwatch,tone);
  }
  strip(.018,.134,edge);
  for(const z of [.045,.093])strip(z,z+.004,trim,.0009);
  strip(.116,.121,0xc1b7a6,.0009);
}
function recessedDiffuser(g,x,y,w,z,trim){
  // Slightly raised edges shelter the satin lens: the bright side now faces
  // the pavement and glass, not the player at eye height. No dynamic lights.
  const y0=y-.028,z0=z-.026,z1=z+.026;
  g.box(x,y0,z0,w,.028,z1-z0,trim);
  const a=x+.012,b=x+w-.012;
  g.pt(a,y0-.00075,z0+.01);g.pt(b,y0-.00075,z0+.01);
  g.pt(b,y0-.00075,z1-.01);g.pt(a,y0-.00075,z1-.01);
  g.face(whiteSwatch,0xf3e5c8);
}
function walkableFront(g,p,style,kind,seed,detail){
  const span=p.w*.5,doorU=p.doorU,len=p.edgeLength;
  // Cladding systems, not masks. Active windows keep their shared clear area.
  const home=p.type==='residence',store=p.type==='store',warm=p.type==='hotel';
  const trim=home?0x706451:store?0x3b5851:warm?0x72644f:0x555e66;
  const seam=home?0x544b40:store?0x293f3c:warm?0x594b3c:0x343d46,edge=home?0xb0a38c:store?0xa5b4a9:warm?0xad9975:0x9ca8ae;
  const a=Math.max(-doorU,-span-.12),b=Math.min(len-doorU,span+.12);
  const head=p.levels[0].facadeTop,sill=Math.min(2.69,head-.22);
  for(const level of p.levels){
    for(const piece of splitOpeningWall(a,b,level.facadeBottom,level.facadeTop,level.openings))
      g.front(doorU+piece.x0,piece.y0,piece.x1-piece.x0,piece.y1-piece.y0,0,flat,p.finish);
    // Outside the accessible slice keep the ordinary tenant silhouettes and
    // window rhythm. Non-walkable space is never presented as a second door.
    for(const [x,w] of [[0,doorU+a],[doorU+b,len-doorU-b]]){
      if(w<.008)continue;
      if(level.floor){
        // This strip is exactly one floor tall. The atlas tile contains
        // three window rows; retain its family, tint and original quad.
        const [u,v,tw,th]=upper(style);
        const bays=Math.max(1,Math.min(3,Math.round(w/3.24)));
        const col=(seed+Math.round(x))%(4-bays),row=(seed+level.floor)%3;
        const strip=rect(u+col*tw/3,v+row*th/3,bays*tw/3,th/3);
        g.front(x,level.facadeBottom,w,level.facadeTop-level.facadeBottom,0,strip,p.finish);
      }
      else{
        glassStreet(g,x,w,sill,kind,seed);
        g.front(x,sill,w,head-sill,0,flat,p.finish);
      }
    }
    for(const hole of level.windows){
      const left=doorU+hole.x0,w=hole.x1-hole.x0,hh=hole.y1-hole.y0;
      g.box(left-.032,hole.y0-.071,-.008,w+.064,.083,.169,0x8d8b83);
      g.box(left-.038,hole.y1-.027,-.008,w+.076,.06,.12,trim);
      for(const x of [left-.035,left+w-.004])g.box(x,hole.y0,-.008,.043,hh,.114,trim);
      if(detail){
        // Folded drip, shadow gasket and glass stop; no blind masks the view.
        g.box(left-.046,hole.y0-.037,.134,w+.092,.025,.053,edge);
        g.front(left-.003,hole.y1-.068,w+.006,.031,.013,whiteSwatch,seam);
        if(store&&!level.floor){
          g.box(left+.014,hole.y0+.293,.013,w-.028,.038,.061,trim);
          g.front(left+.014,hole.y0+.317,w-.028,.012,.075,whiteSwatch,edge);
        }else if(home&&level.floor){
          g.box(left+.006,hole.y0+hh*.384,.012,w-.012,.027,.057,edge);
        }else if(w>.88){
          const mid=left+w*.53;
          g.box(mid-.016,hole.y0,.013,.032,hh,.053,trim);
          g.front(mid-.014,hole.y0,.028,hh,.067,whiteSwatch,edge);
        }
      }
    }
  }
  const left=doorU-p.doorW*.5;
  for(const x of [left-.057,left+p.doorW-.008])g.box(x,.015,0,.063,p.doorH,.114,trim);
  g.box(left-.058,p.doorH,0,p.doorW+.116,.072,.144,trim);
  g.box(left,.013,.006,p.doorW,.023,.146,0x8c8b82);
  if(detail)brushedSill(g,left,p.doorW,edge,seam);
  g.box(0,head+.024,0,len,.086,.115,trim);
  if(!detail)return;
  const width=Math.min(len-.35,span*1.29,store?4.8:p.type==='residence'?2.24:3.3);
  const x=clampFacade(doorU-width*.5,.15,len-width-.15);
  const height=store?.46:.35,y=Math.min(head-height-.06,p.doorH+.158);
  if(width>.92&&y>p.doorH)g.box(x,y,0,width,height,.159,trim,sign(kind*4+(seed+2)%4));
  if(store&&width>1.3){
    const ey=Math.min(head-.31,p.doorH+.135);
    g.box(x,ey,.015,width,.09,.39,trim);
    g.front(x+.025,ey+.035,width-.05,.022,.406,whiteSwatch,edge);
    recessedDiffuser(g,x+.06,ey,width-.12,.331,trim);
  }else if(len>3.2){
    g.box(doorU-.315,p.doorH+.043,.084,.63,.056,.177,edge);
    const hx=left-.183;
    // A residential entry plate, never a second public doorway.
    if(home&&hx>.09&&!p.levels[0].windows.some(o=>doorU+o.x0<hx+.075&&doorU+o.x1>hx)){
      g.box(hx,1.33,.008,.073,.154,.034,seam);
      g.front(hx+.013,1.431,.049,.037,.044,whiteSwatch,edge);
    }
  }
  if(len>4.1){
    const fy=p.levels[1]?.facadeBottom||head;
    const leftRun=Math.max(0,doorU+a),rightRun=len-(doorU+b);
    for(const [lx,run] of [[0,leftRun],[doorU+b,rightRun]])if(run>.57){
      const step=home?.69:1.21,cols=Math.min(4,Math.floor(run/step));
      for(let j=1;j<=cols;j++){
        const qx=lx+run*j/(cols+1);
        g.front(qx,.14,home?.014:.022,home?.72:Math.max(.16,fy-.19),.008,whiteSwatch,seam,home?.81:.68);
      }
    }
  }
}
const clampFacade=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

function architecturalStyle(kind,seed,height) {
  if(height>53)return [1,4,5,6][seed%4];
  const palettes=[[2,0,7,3],[1,4,5,0,6],[2,5,1,6],[3,3,2,7],[7,0,4,5],[2,3,0,5],[6,5,1,7]];
  const list=palettes[kind];
  return list[Math.floor(seed/31)%list.length];
}


// Landmark studies, not survey models. Their real footprint and entrance
// remain the collision surface; this is geometry above the public lobby.
// Shape references: shimz.co.jp/works/jp_edu_200810_mode.html,
// yukonagayama.co.jp/works/91/ and sompo-museum.org/about-us/concept/.
const lightStrip=rect(2056,1544,40,235),uplight=rect(2229,1544,60,235);
const tau=Math.PI*2;
function panel3(g,p,q,r,s,color,texture=whiteSwatch,brightness=1) {
  g.xyz.push(...p,...q,...r,...s);
  g.face(texture,color,brightness);
}
function canopyRing(g,ring,y) {
  g.roof(ring,y,0,false,0);
}
function cocoon(g,points,base,height) {
  const [cx,cz]=roofInteriorPoint(points);
  const bays=36,segments=18,cap=height-1.8;
  function surface(angle,t,offset=0) {
    // A softly three-lobed plan, slightly broader in the middle than the ends.
    const wave=Math.sin(t*Math.PI);
    const radius=(13.85+7.18*wave)*(1+.018*Math.cos(3*angle+1.1))+offset;
    return [cx+Math.sin(angle)*radius,base+t*(cap-base),cz+Math.cos(angle)*radius];
  }
  for(let i=0;i<bays;i++) {
    const a=i*tau/bays,b=(i+1)*tau/bays;
    const seam=i%12;
    const lobby=seam===0||seam===1;
    for(let j=0;j<segments;j++) {
      const t=j/segments,u=(j+1)/segments;
      const glass=upper(lobby?4:1);
      const tile=rect(glass[0]+((i+j)%3)*512/3,glass[1],512/3,512);
      panel3(g,surface(a,t),surface(b,t),surface(b,u),surface(a,u),lobby?0xb1c8db:0xaebcc9,tile);
      if(seam===0||seam===2) {
        panel3(g,surface(a-.022,t,.36),surface(a+.022,t,.36),
          surface(a+.022,u,.36),surface(a-.022,u,.36),0xe4e6e7,uplight);
      }
    }
  }
  // Two intersecting families of white aluminium strips. Compute each
  // intersection on the curved shell rather than painting an unlit pattern.
  const sector=tau/3,slot=2*tau/bays;
  for(const turn of [-1,1])for(let rib=0;rib<14;rib++) {
    const origin=tau*rib/14;
    const sweep=t=>origin+turn*tau*(t*1.08+.021*Math.sin(tau*t));
    const off=turn===1?.43:.32;
    const width=rib%4===0?.025:.018;
    for(let j=0;j<42;j++) {
      const t=j/42,u=(j+1)/42,a=sweep(t),b=sweep(u);
      // Clip each ribbon to the vertical spines. Dropping a whole segment
      // at the slot creates visible hanging ends when viewed from below.
      const side=Math.floor(Math.min(a,b)/sector)*sector;
      const clip=x=>Math.max(side+slot,Math.min(side+sector,x));
      const l=clip(a),r=clip(b);
      if(Math.abs(l-r)<.0001)continue;
      const start=t+(u-t)*(l-a)/(b-a),end=t+(u-t)*(r-a)/(b-a);
      panel3(g,surface(l-width,start,off),surface(l+width,start,off),
        surface(r+width,end,off),surface(r-width,end,off),0xe0e2e3,uplight);
    }
  }
  const roof=[];
  for(let i=0;i<bays;i++) {
    const a=surface(i*tau/bays,1),b=surface((i+1)*tau/bays,1);
    const [x,,z]=a;
    roof.push([x,z]);
    panel3(g,a,b,[b[0],height,b[2]],[x,height,z],0xc6cbcd);
  }
  canopyRing(g,roof,height);
}

function rotatedRing(cx,cz,w,d,a,chamfer=0) {
  const c=Math.cos(a),s=Math.sin(a),k=chamfer;
  const shape=k>0?[[-w+k,d],[w-k,d],[w,d-k],[w,-d+k],[w-k,-d],[-w+k,-d],[-w,-d+k],[-w,d-k]]:
    [[-w,d],[w,d],[w,-d],[-w,-d]];
  return shape.map(([u,v])=>[cx+c*u-s*v,cz+s*u+c*v]);
}
function around(g,ring,draw) {
  for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i],[a,b]=ring[(i+1)%ring.length];
    const len=Math.hypot(a-x,b-z);
    g.wall(x,z,(a-x)/len,(b-z)/len);
    draw(len,i);
  }
}
function fountain(g,base,height) {
  const r=rng(5325);
  const finish=[0x88c2df,0x94bfd6,0x7caccc,0xc1d3e0,0x8baecc];
  // The two sets of fins have different widths and heights, like jets of
  // water. They crest twice: on the theatre block and on the hotel crown.
  function volume(w,d,y,top,crown,isUpper) {
    const outline=rotatedRing(-1.12,-.49,w,d,.268,2.7);
    around(g,outline,(len,edge)=>{
      const bays=Math.max(1,Math.round(len/2.42));
      const strips=Math.max(1,Math.round((top-y)/12.6));
      const spacing=len/bays,step=(top-y)/strips;
      for(let i=0;i<bays;i++){
        const u=i*spacing,mid=u+spacing/2;
        const depth=.18+r()*.22,color=finish[Math.floor(r()*finish.length)];
        for(let j=0;j<strips;j++) {
          const tile=upper((i+j)%5===1?4:1);
          const slice=rect(tile[0]+((i+j)%3)*512/3,tile[1],512/3,512);
          g.front(u,y+j*step,spacing,step,0,slice,color);
        }
        const jetH=i===0&&edge===0?crown:crown*(.45+.23*Math.cos((i/bays*2+edge)*tau)+.31*r());
        const start=top-3.5-r()*step*1.41,wide=spacing*.44;
        g.front(u-.013,y,.12,top-y,.055,whiteSwatch,0xb9ccdc);
        g.front(u+.13,y,.044,top-y,.077,lightStrip,0x71c9ff);
        const h=top+jetH;
        g.pt(mid,start,.21);g.pt(mid+wide,start,.08);
        g.pt(mid+wide,h,.18+depth);g.pt(mid,h-jetH*.47,.36+depth);
        g.face(uplight,0x699bcd);
        g.pt(mid-wide,start,.08);g.pt(mid,start,.21);
        g.pt(mid,h-jetH*.47,.36+depth);g.pt(mid-wide,h-jetH*.22,.15+depth);
        g.face(uplight,0xc0d9eb);
        g.pt(mid+wide-.16,start,.145);g.pt(mid+wide-.04,start,.145);
        g.pt(mid+wide-.04,h,.26+depth);g.pt(mid+wide-.16,h,.26+depth);
        g.face(lightStrip,0x62b3ff);
      }
      // A recessed blue light-line at each transfer floor.
      for(let yLine=y+10.2;yLine<top-6;yLine+=22.55)g.front(0,yLine,len,.23,.25,lightStrip,0x549fe1);
      if(!isUpper&&len>25) {
        g.box(len*.27,y+5,0,len*.46,9.6,.58,iron,units(5));
      }
    });
    canopyRing(g,outline,top);
  }
  const theatre=base+43;
  volume(18.7,27,base,theatre,8,false);
  volume(16.35,23,theatre,height-13,13,true);
}
function arcade(g,len,ground,top,seed) {
  upperFloors(g,len,ground,top,2,1,false,false,seed,0xb0d0db);
  if(len<3.45)return;
  const count=Math.max(1,Math.round(len/6.2)),w=len/count;
  const offset=top-w*.48-1;
  for(let j=0;j<count;j++) {
    const cx=(j+.5)*w;
    // Start over the lintels; no trim can cover the actual entrance.
    for(let side of [-1,1]){
      const left=cx+side*(w*.5-.17)-.16;
      g.box(left,ground,0,.32,offset-ground,.4,0x9bb2ba);
      g.front(left+.10,ground,.10,offset-ground,.42,lightStrip,0x7bbffa);
    }
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
      const p=(t,r,d=.415)=>g.pt(cx+Math.cos(t)*r,offset+Math.sin(t)*r,d);
      const outer=w*.5,inner=outer-.35;
      p(a,outer);p(b,outer);p(b,inner);p(a,inner);
      g.face(lightStrip,0xb7dcef);
      p(a,inner);p(b,inner);p(b,inner,.01);p(a,inner,.01);
      g.face(whiteSwatch,0x516879);
    }
  }
}
function flaredTower(g,base,height) {
  const tiers=47;
  const curve=t=>Math.pow(1-Math.min(1,t*4.1),3);
  const ring=t=>rotatedRing(0,0,16.2+8.2*curve(t),25.7+1.5*curve(t),.335);
  let lo=ring(0);
  for(let i=0;i<tiers;i++) {
    const hi=ring((i+1)/tiers);
    const y=base+i*(height-base)/tiers,z=base+(i+1)*(height-base)/tiers;
    for(let side=0;side<4;side++) {
      const next=(side+1)%4;
      const at=(t,r,h)=>[r[side][0]+(r[next][0]-r[side][0])*t,h,r[side][1]+(r[next][1]-r[side][1])*t];
      const panel=(l,r,tex,color)=>panel3(g,at(l,lo,y),at(r,lo,y),at(r,hi,z),at(l,hi,z),color,tex);
      panel(0,.071,whiteSwatch,bone);panel(.929,1,whiteSwatch,bone);
      const count=side%2?5:3;
      for(let j=0;j<count;j++){
        const x=.071+.858*j/count,u=x+.858/count;
        const tile=upper(0);
        panel(x,u,rect(tile[0],tile[1]+(i%3)*512/3,512,512/3),0xfff0df);
      }
    }
    lo=hi;
  }
  canopyRing(g,lo,height);
}

const panelCache=new Map();
export function doorPanelSurface(skin){
  if(panelCache.has(skin))return panelCache.get(skin);
  const shell=new Shell(),holder=new THREE.Group();
  shell.wall(0,0,1,0);
  if(skin===8){const t=upper(1);shell.front(-.5,0,1,1,0,rect(t[0]+176,t[1]+168,172,162),0xb9c8ce);}
  else shell.front(-.5,0,1,1,.008,door(skin));
  shell.finish(holder);
  const {geometry,material}=holder.children[0],parts={geometry,material};
  panelCache.set(skin,parts);return parts;
}

function outline(b){
  const points=[];
  for(const point of b.points||[]) {
    if(!Array.isArray(point)||!Number.isFinite(point[0])||!Number.isFinite(point[1]))continue;
    const p=[point[0]-b.x,point[1]-b.z];
    if(!points.length||Math.hypot(p[0]-points.at(-1)[0],p[1]-points.at(-1)[1])>.05)points.push(p);
  }
  if(points.length>2&&Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<.05)points.pop();
  return points;
}
function frontagePortal(b,points){
  let portal=-1,px=0,dist=Infinity;
  const edges=points.map(([x,z],i)=>{
    const [ex,ez]=points[(i+1)%points.length];
    const len=Math.hypot(ex-x,ez-z),ux=(ex-x)/len,uz=(ez-z)/len;
    if(b.door&&len>1.38) {
      const dx=b.door.x-b.x-x,dz=b.door.z-b.z-z;
      const p=Math.max(.68,Math.min(len-.68,dx*ux+dz*uz));
      const d=Math.hypot(dx-p*ux,dz-p*uz);
      if(d<dist) {dist=d;px=p;portal=i;}
    }
    return {x,z,len,ux,uz};
  });
  return {edges,portal,px};
}
function portalSpec(b,edge,px,ground,kind){
  const {x,z,len,ux,uz}=edge,tenant=(Number(b.seed)>>>0)+2;
  return {x:x+b.x+ux*px,z:z+b.z+uz*px,yaw:Math.atan2(-uz,ux),
    width:Math.min(1.67,2*Math.min(px,len-px)-.04),
    height:Math.min(Math.min(2.69,ground-.22)-.22,2.53),skin:kind===0&&tenant%4%2?7:kind};
}
export function measureTokyoDoor(b){
  const points=outline(b);if(points.length<3)return null;
  if(polygonArea(points)>0)points.reverse();
  const {edges,portal,px}=frontagePortal(b,points);
  if(portal<0)return null;
  const seed=Number(b.seed)>>>0,kind=typeIndex(b.type,seed);
  const height=Math.max(3,Number(b.height)||Number(b.levels)*3.15||6);
  const ground=height<5.5?height:Math.min(4.1,3.43+(seed%7)*.069);
  return portalSpec(b,edges[portal],px,ground,kind);
}

export function createTokyoExterior(b,detail=1,prepareDoor=null) {
  const points=outline(b);
  const group=new THREE.Group();
  group.name='tokyo-building-'+String(b.id??'');
  group.position.set(b.x,0,b.z);
  if(points.length<3)return group;
  const signedArea=polygonArea(points),area=Math.abs(signedArea);
  if(signedArea>0)points.reverse();

  const g=new Shell(), seed=Number(b.seed)>>>0;
  const kind=typeIndex(b.type,seed);
  const height=Math.max(3,Number(b.height)||Number(b.levels)*3.15||6);
  const ground=height<5.5?height:Math.min(4.1,3.43+(seed%7)*.069);
  const style=architecturalStyle(kind,seed,height);
  const desired=Number(b.levels)||Math.round(height/3.34);
  const floorHeight=(height-ground)/Math.max(desired-1,1);
  const rows=Math.max(1,Math.min(90,floorHeight<2.48||floorHeight>4.48?Math.round((height-ground)/3.44):desired-1));
  const tint=[0xfffdf8,0xe1e3e4,0xffe7d1,0xe0ebec,0xf1f2ed,0xf9f5ec,0xccc7c0,0xffffff][Math.floor(seed/73)%8];

  const {edges,portal,px}=frontagePortal(b,points);
  const tag=String(b.id).replace('osm-','');
  const cinema=tag==='170267549',mode=tag==='145495557',water=tag==='852000385',flared=tag==='137626285';
  const landmark=mode||water||flared;
  const dept=tag==='55897085',station=tag==='116596178';
  const tower=!landmark&&height>55&&area>250?insetTower(points,edges,cinema):null;
  const podium=landmark?(water?12.8:8.65):tower?(cinema?26.5:Math.min(24.2,11.3+height*.08)):height;
  const podiumRows=Math.max(1,tower?Math.round((podium-ground)/3.5):rows);
  const upperBand=ground+(podium-ground)/podiumRows;
  const accessDoor=portal>=0&&prepareDoor?prepareDoor(b,portalSpec(b,edges[portal],px,ground,kind)):false;
  const linked=accessDoor&&b.walkableDoor?designOpenBuilding(b,b.walkableDoor,
      {doorU:px,edgeLength:edges[portal].len,ground,upperBand,wallColor:finish[style],
       entranceTop:Math.min(ground-.22,2.69),noPublic:cinema||landmark||dept||station||b.privateDeck===true}):null;
  b.openBuilding=linked;
  b.riseSpec=accessDoor&&!b.exhibit&&!landmark&&!dept&&!station&&!cinema?riseSpec(b,{height,ground,podium,podiumRows,tower}):null;
  for(let i=0;i<edges.length;i++){
    const {x,z,len,ux,uz}=edges[i];
    if(len<.001)continue;
    const prime=i===portal;
    g.wall(x,z,ux,uz);
    const frontage=!prime&&(cinema||landmark)?4:kind;
    const tenant=prime?seed:(Math.imul(i+17,4139)^Math.imul(seed,17931))>>>0;
    if(b.exhibit){
      const width=prime?Math.min(1.67,2*Math.min(px,len-px)-.04):0;
      galleryBase(g,len,ground,prime?px:null,width,detail,b.exhibit);
      if(prime)entry(g,px,width,Math.min(2.69,ground-.22),kind,seed+2,detail,accessDoor);
      if(prime)g.front(px-width/2,Math.min(2.69,ground-.22),width,
        ground-Math.min(2.69,ground-.22),0,whiteSwatch,iron);
      continue;
    }
    if(prime&&linked){
      walkableFront(g,linked,style,kind,seed,detail);
      if(podiumRows>1)upperFloors(g,len,upperBand,podium,podiumRows-1,style,true,detail,seed+i,tint);
      continue;
    }
    shopfront(g,len,ground,podium,frontage,style,tenant,prime?px:null,detail&&!cinema&&!landmark&&!dept&&!station,prime&&accessDoor);
    if(dept||station){
      stationFront(g,len,ground,podium,edges[i],seed+i,tint,dept,detail);
      continue;
    }
    if(landmark) {
      if(water)arcade(g,len,ground,podium,seed+i);
      else upperFloors(g,len,ground,podium,1,1,false,false,seed+i,0xc0d5de);
      if(prime) {
        const w=Math.min(2.69,len);
        g.box(Math.min(len-w,Math.max(0,px-w*.5)),ground+.04,0,w,.55,.15,iron,sign(kind*4));
      }
      continue;
    }
    if(cinema)cinemaPodium(g,len,ground,podium,edges[i],seed,tint);
    else upperFloors(g,len,ground,podium,tower?Math.round((podium-ground)/3.5):rows,style,prime,detail,seed+i,tint);
  }
  if(b.exhibit){
    g.roof(points,ground,area,false,seed);
    exhibition(g,b,ground,detail);
  }else g.roof(points,podium,area,detail&&!tower&&!landmark,seed);
  if(mode)cocoon(g,points,podium,height);
  if(water)fountain(g,podium,height);
  if(flared)flaredTower(g,podium,height);
  const podiumEnd=g.indices.length;
  if(tower)towerBody(g,tower,podium,height,seed,detail,cinema);
  g.finish(group);
  if(b.osm===true&&b.riseSpec?.inset&&tower)group.children[0].userData.podiumEnd=podiumEnd;
  group.userData={type:b.type||typeNames[kind],style,area,height,levels:b.riseSpec?.count??(height>ground?rows+1:1)};
  return group;
}
