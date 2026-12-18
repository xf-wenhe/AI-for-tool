// Original miniature films and a two-floor microcinema, drawn entirely offline.
// The layout and programme are fictional and do not portray a real auditorium.
import * as THREE from 'three';
export const MOVIES=[
 {title:'第一班车',jp:'始発の街',en:'FIRST LIGHT',duration:28,accent:'#ffa863'},
 {title:'候鸟来信',jp:'渡り鳥の手紙',en:'LOW TIDE',duration:32,accent:'#83c7c6'}
];
const W=1024,H=432;
const progress=x=>Math.max(0,Math.min(1,x));
const smooth=x=>progress(x)**2*(3-2*progress(x));
const index=n=>{const q=Math.sin(n*142.147+18.06)*23965.397;return q-Math.floor(q);};
const paint=(c,col,x,y,w,h)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
function sky(c,top,horizon,base,line){
 const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,top);
 g.addColorStop(line,horizon);g.addColorStop(1,base);paint(c,g,0,0,W,H);
}
function sun(c,x,y,r,color){
 c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function line(c,x1,y1,x2,y2,color,w=1){
 c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function hills(c,offset,base,amp,color){
 c.beginPath();c.moveTo(0,H);
 for(let x=-4;x<=W+12;x+=6){
  const s=offset+x;
  c.lineTo(x,base-amp*(.65*Math.sin(s*.012)+.35*Math.sin(s*.022)+.18*Math.sin(s*.054)));
 }
 c.lineTo(W,H);c.fillStyle=color;c.fill();
}
function seabird(c,x,y,size,flap,color){
 c.save();c.translate(x,y);c.rotate(Math.cos(flap*.39)*.13);
 for(const d of [1,-1]){
  c.beginPath();c.moveTo(0,1);
  const y=(Math.sin(flap)*.53-.13)*size;
  c.quadraticCurveTo(d*size*.52,y-size*.42,d*size,y);
  c.quadraticCurveTo(d*size*.48,y-size*.22,0,size*.13);
  c.fillStyle=color;c.fill();
 }
 c.restore();
}
function dawn(c,p){
 const t=p*28;
 sky(c,'#284c72','#f8b489','#df8581',.685);
 sun(c,743-t*3,285-93*smooth(p),76,'#ffeaa9');
 for(let i=0;i<19;i++){
  const x=(i*719+t*5)%(W+200)-95,y=80+Math.sin(24*i)*64+i*5;
  paint(c,'#fff0c043',x,y,119*index(i+3)+31,2.5);
 }
 hills(c,t*8,224,19,'#bc7179');
 for(let j=0;j<3;j++){
  const speed=[14,51,104][j],span=[33,65,94][j],d=t*speed,color=['#835b71','#594960','#303855'][j];
  for(let i=Math.floor(d/span)-1;i<=(d+W)/span+1;i++){
   const x=i*span-d,h=index(i+j*8.65)*118,y=[272,309,373][j]-h;
   const w=span*(.61+.44*index(i*7.1));
   paint(c,color,x,y,w,H-y);paint(c,color,x+w*.11,y-8,w*.54,8.1);
   if(i%4===0)paint(c,color,x+w*.43,y-49,2.21,42);
   for(let r=0;r<10;r++){
    const a=index(r*17+i+j*29);
    for(let k=0;k<5;k++){
     if(index(r*11+k+i*.46+j*26)<.49)continue;
     paint(c,a>.76?'#f7cf82a5':'#a0b4b359',x+w*(.06+k*.18),y+7+r*12,w*.119,4.28);
    }
   }
  }
 }
 for(let i=0;i<7;i++)seabird(c,938-49*t+53*i,121+16*Math.sin(t*.8+i)+3*i,9+index(i)*6,i+t*3,'#28344b');
 for(let i=0;i<6;i++){
  const x=(i*282+t*252)%1692-233,y=294;
  paint(c,'#222c40',x,y,273,87);
  paint(c,'#97706d',x,y+4,273,5);paint(c,'#d89159',x,y+62,273,9);
  for(let k=0;k<8;k++){
   paint(c,'#fdd795',x+6+k*33,y+16,25,35);
   paint(c,'#787568',x+6+k*33,y+43,25,8);
   if(index(i*13+k*3)>.29){
    sun(c,x+16+k*33,y+37,6,'#6c5250');paint(c,'#6c5250',x+8+k*33,y+42,17,10);
   }
  }
 }
 paint(c,'#161f30',0,380,W,55);
 for(let i=0;i<4;i++){
  const x=i*428-(t*172)%428;
  paint(c,'#1f2a40',x,48,9,384);paint(c,'#1f2a40',x-16,82,56,6);
  c.beginPath();c.moveTo(x,85);c.quadraticCurveTo(x+211,152,x+428,85);
  c.strokeStyle='#1f2a40';c.lineWidth=2.33;c.stroke();
 }
}
function coast(c,p){
 const t=p*32;
 sky(c,'#133556','#89cbbc','#ddc698',.58);
 sun(c,230+t*3,147+24*Math.sin(t*.10),45,'#fff3c0');
 hills(c,t*2,244,27,'#496870');hills(c,t*9,263,28,'#335968');
 paint(c,'#2d7278',0,266,W,H-266);
 for(let i=0;i<413;i++){
  const y=index(i)*(H-266),x=index(i*6.42)*(W+31)-18+Math.sin(t*1.6+i)*8;
  const b=Math.abs(x-246-t*3)<34+y*.56;
  paint(c,b?'#e7ce8da5':'#c6efed49',x,266+y,(.34+index(i*9.14))*47,.8+index(i*12)*1.9);
 }
 for(let i=0;i<9;i++){
  const x=52*i+388+21*t,y=83+22*Math.sin(i*.72+t*.46)+4*i;
  seabird(c,x,y,11+index(i*3)*13,i+t*2.55,'#f5f0db');
 }
 const bx=148+24*t,by=324+Math.sin(t*2.4)*2;
 c.beginPath();c.moveTo(bx-62,by-11);c.lineTo(bx+61,by-11);c.lineTo(bx+34,by+9);c.lineTo(bx-41,by+9);c.closePath();
 c.fillStyle='#232f41';c.fill();paint(c,'#cd6540',bx-54,by-7,106,6);
 line(c,bx,by-9,bx,by-99,'#3c4351',3.7);
 c.beginPath();c.moveTo(bx+3,by-98);c.lineTo(bx+45,by-22);c.lineTo(bx+3,by-22);c.closePath();c.fillStyle='#ecdba9';c.fill();
 for(let i=0;i<6;i++)paint(c,'#abcab876',bx-52-i*14,by+10+5*Math.sin(i+t*2),29,2);
 hills(c,t*22,409,23,'#1f3441');
 const px=990-t*21,py=395;
 paint(c,'#152b3c',px-22,py-166,44,165);
 paint(c,'#213747',px-33,py-185,66,22);
 paint(c,'#f5da83',px-21,py-212,42,27);
 c.beginPath();c.moveTo(px-36,py-212);c.lineTo(px,py-248);c.lineTo(px+36,py-212);c.fillStyle='#26384a';c.fill();
 paint(c,'#ce6142',px-22,py-120,44,32);
 for(let i=0;i<4;i++)seabird(c,1060-46*t+42*i,139+83*Math.sin(t*.26+i*.22),24+9*i,i+t*2.18,'#14283c');
}
function project(c,i,p,card=false){
 const film=MOVIES[i];c.save();c.clearRect(0,0,W,H);
 if(i===0)dawn(c,p);else coast(c,p);
 const vignette=c.createRadialGradient(W/2,H/2,165,W/2,H/2,583);
 vignette.addColorStop(0,'#101c2600');vignette.addColorStop(1,'#121f3263');paint(c,vignette,0,0,W,H);
 if(p<.212||p>.847||card){
  c.globalAlpha=card?.95:Math.max(1-smooth((p-.11)*10),smooth((p-.847)*12.21));
  paint(c,'#0c1a2a68',0,0,W,H);c.fillStyle='#f9f4df';
  c.font='700 65px "Yu Mincho","SimSun",serif';c.fillText(film.jp,71,185);
  paint(c,film.accent,74,211,51,4);
  c.font='700 24px Consolas,monospace';c.fillStyle='#fcf1dc';
  c.fillText('0'+(i+1)+'   /   '+film.en,74,259);
 }
 c.restore();
}
const filmSurface=(root,index,x,y,z,w,yaw=0,card=false)=>{
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 const c=canvas.getContext('2d',{alpha:false});
 const texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=card;texture.minFilter=card?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;
 const plane=new THREE.Mesh(new THREE.PlaneGeometry(w,w*H/W),new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
 plane.userData.ownedGeometry=true;plane.userData.ownedSurface=true;
 plane.position.set(x,y,z);plane.rotation.y=yaw;root.add(plane);project(c,index,0,card);
 if(!card)root.userData.show={c,texture,x,y,z,w,i:index,time:0,frame:0,paused:false,passes:0};
};

export function furnishCinema(api){
 const {root,floor,W:half,D,split,rearX,rearZ,rearW,divider,placard,plant,sofa,table,box,flat,cushion,solid,counter,cup,cyl,oval,frame}=api;
 const film=MOVIES[floor],dark=0x242532,bronze=0x997256,plum=floor?0x20484c:0x702a34,red=floor?0x3b6872:0xa64d45;
 // Ticket desk, individual lobby screens, brass trims and waiting area.
 const x0=-5.3;
 counter(x0,1.02,4.24,true);
 placard(x0,.65,1.49,2.18,'切符売場|TICKETS     0'+(floor+1));
 for(const s of [-1,1]){
  const x=x0+s*1.28;
  cyl(x,1.261,1.12,.244,.313,.244,0xa94037);
  cyl(x,1.414,1.12,.249,.052,.249,0xfeedd0);
  for(let i=0;i<6;i++)oval(x+Math.cos(i)*.073,1.456,1.12+Math.sin(i)*.073,.067,.061,.067,0xf6dd9c);
 }
 for(const s of [-1,1]){
  const x=x0+s*2.02;
  cyl(x,.532,3.94,.075,1.01,.075,bronze,'metal');
  cyl(x,.074,3.94,.39,.09,.39,bronze,'metal');
  oval(x,1.096,3.94,.112,.112,.112,bronze,'metal');
  solid(x,3.94,.34,.34);
 }
 box(x0,.926,3.94,4.01,.143,.048,plum);
 solid(x0,3.94,4.044,.08);
 placard(x0,2.776,split+.241,3.63,'本日の上映|NOW    SHOWING',0,true);
 filmSurface(root,floor,x0,1.299,split+.271,3.35,0,true);
 sofa(5.28,1.031,3.987);table(5.27,2.456,1.947,.81,0x73513a,.524);cup(5.17,.535,2.43);
 plant(7.744,1.229,1.14);plant(8.039,7.952,1.42);
 for(const j of [0,1]){
  const z=3.53+j*3.57;
  box(half-.043,1.851,z,.101,1.52,3.21,dark);
  filmSurface(root,j,half-.113,1.855,z,3.06,-Math.PI/2,true);
  placard(half-.162,.845,z,1.53,MOVIES[j].jp+'|'+MOVIES[j].en,-Math.PI/2);
 }
 flat(0,.031,2.91,2.32,10.59,'wool',plum);
 for(const s of [-1,1])box(s*1.148,.034,2.91,.032,.027,10.58,bronze,'metal');
 // Dark room, two unobstructed side aisles plus a central approach.
 const depth=D+split;
 flat(rearX,.026,rearZ,rearW-.135,depth-.09,'wool',0x4d3944);
 box(rearX,1.788,-D+.16,rearW-.124,3.554,.21,dark);
 box(rearX,3.409,rearZ,rearW-.182,.07,depth-.187,dark);
 for(let j=0;j<28;j++){
  const x=rearX+(j-13.5)*.544;
  if(Math.abs(x-rearX)>3.61)box(x,1.701,-D+.347,.386,3.38,.244,plum);
 }
 for(const j of [-1,1]){
  const x=j<0?-half+.113:divider-.113;
  box(x,1.737,rearZ,.092,3.426,depth-.03,dark);
  for(let i=0;i<7;i++){
   const z=-D+.736+i*1.044;
   box(x-j*.079,1.777,z,.091,2.998,.932,i%2?0x312b32:0x3c373e);
   box(x-j*.134,.33,z,.074,.042,.754,0xffcd85,'lit');
  }
  box(rearX+j*3.481,1.825,-D+.338,.077,2.946,.087,bronze,'metal');
 }
 box(rearX,.218,-D+.259,7.351,.123,.301,dark);
 solid(rearX,-D+.238,7.48,.564);
 filmSurface(root,floor,rearX,1.847,-D+.359,6.84);
 for(const z of [-6.41,-4.836]){
  for(const s of [-1,1]){
   const n=s<0?7:5;
   for(let i=0;i<n;i++){
    const x=s*(1.32+i*.833);
    box(x,.27,z,.413,.536,.528,dark);
    cushion(x,.524,z,.762,.199,.739,red);
    cushion(x,.839,z+.322,.753,.893,.187,plum,'matte',.105);
    cushion(x,1.147,z+.336,.655,.236,.211,red,'matte',.105);
    for(const side of [-1,1])box(x+.372*side,.651,z,.066,.173,.671,dark);
   }
   solid(s*(1.32+(n-1)*.4165),z,n*.833,.963);
  }
 }
 for(const j of [-1,1])box(.139+j*.662,.044,-5.192,.018,.021,4.942,0xeec385,'lit');
}
const $=id=>document.getElementById(id);
export class Screenings{
 constructor(api){
  Object.assign(this,api);this.playing=false;this.show=null;
  $('cinema-back').onclick=()=>this.leave();
  $('cinema-pause').onclick=()=>this.toggle();
  $('cinema-again').onclick=()=>this.restart();
 }
 get scene(){
   const b=this.city.active;
   return b?.venue==='cinema'?b.interior?.userData.show:null;
 }
 available(){
   const show=this.scene;if(!show)return false;
   const b=this.city.active,p=this.city.toRoom(this.state.x,this.state.z),z=p.z-b.z,x=p.x-b.x;
   return z< -2.82&&x<5.78;
 }
 enter(){
  if(this.playing||!this.available()||!this.state.running)return;
  this.stopWalking();this.clearControls();
  this.playing=true;this.show=this.scene;this.show.time=0;this.show.frame=-1;this.show.paused=false;
  this.previousZoom=this.camera.zoom;document.body.classList.add('in-cinema');
  $('cinema-controls').hidden=false;
  $('cinema-film').textContent=MOVIES[this.show.i].title;
  $('cinema-pause').textContent='暂停';
  this.ambience.chime('film');
 }
 leave(){
  if(!this.playing)return;
  this.clearControls();
  this.show.paused=false;this.playing=false;this.show=null;
  this.camera.zoom=this.previousZoom;this.camera.updateProjectionMatrix();
  document.body.classList.remove('in-cinema');$('cinema-controls').hidden=true;
 }
 toggle(){
  if(!this.playing)return;
  this.show.paused=!this.show.paused;
  $('cinema-pause').textContent=this.show.paused?'继续':'暂停';
 }
 restart(){
  if(!this.playing)return;
  this.show.time=0;this.show.frame=-1;this.show.paused=false;
  $('cinema-pause').textContent='暂停';this.ambience.chime('film');
 }
 handle(e){
  if(!this.playing)return false;
  if(e.code==='Escape'||e.code==='KeyE')this.leave();
  else if(e.code==='Space')this.toggle();
  else if(e.code==='KeyR')this.restart();
  else if(e.code==='KeyM'){this.leave();return false;}
  return true;
 }
 update(dt,q){
  const show=this.scene;
  if(this.playing&&this.show!==show)this.leave();
  if(!show)return;
  const film=MOVIES[show.i];
  if(!show.paused)show.time+=dt;
  if(show.time>=film.duration){show.time-=film.duration;show.passes++;}
  if(this.playing){
   const b=this.city.active;
   const seat=this.city.toStreet(b.x+show.x,b.z-3.51,0);
   this.camera.position.set(seat.x,this.city.floor*4.2+.13+show.y,seat.z);
   this.camera.rotation.set(0,seat.yaw,0,'YXZ');
   const gap=(-3.51-show.z)*(this.city.passage?.sz??1),width=show.w*(this.city.passage?.sx??1);
   const fit=Math.max(width*H/W*1.42,width/this.camera.aspect*1.126);
   const zoom=gap*2*Math.tan(this.camera.fov*Math.PI/360)/fit;
   if(Math.abs(zoom-this.camera.zoom)>.0001){this.camera.zoom=zoom;this.camera.updateProjectionMatrix();}
  }
  // At the low tier a twelve-frame cadence and a smaller projection texture
  // avoid uploading a full-resolution canvas on every render tick.
  const rate=this.playing?(q==='low'?12:24):q==='low'?5:12;
  const tick=Math.floor(show.time*rate);
  if(show.frame===tick)return;
  show.frame=tick;
  const c=show.c;const target=q==='low'?512:W;
  if(c.canvas.width!==target){
    show.texture.dispose();c.canvas.width=target;c.canvas.height=target*H/W;c.setTransform(target/W,0,0,target/W,0,0);
  }
  project(c,show.i,show.time/film.duration);show.texture.needsUpdate=true;
  if(this.playing){
   $('cinema-meter').style.width=100*show.time/film.duration+'%';
   $('cinema-time').textContent=Math.floor(show.time)+' / '+film.duration+' s';
   const bar=Math.floor(show.time*1.75);
   if(bar!==show.bar){
    show.bar=bar;
    const motif=[[220,329.63,392,440,493.88,392,329.63,246.94],[293.66,369.99,493.88,554.37,440,369.99,277.18,220]][show.i];
    const hz=motif[bar%8]*(bar%24>=16?.749:1);
    this.ambience.note(hz,hz,.031,1.05,0,Math.sin(bar*.35)*.43);
    if(bar%4===0)this.ambience.note(hz*.5,hz*.5,.047,1.65,0,.1);
   }
  }
 }
 get stats(){
  const s=this.scene;
  return s?{active:this.playing,i:s.i,seconds:s.time,paused:s.paused,loops:s.passes,resolution:s.c.canvas.width}:null;
 }
}
