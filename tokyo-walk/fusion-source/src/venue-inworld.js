import {makeTeam} from 'city/venue-bodies';
// One renderer, one scene. Camera and session objects are borrowed only while playing.
import * as T from 'three';
import {crtGlass} from 'city/venue-finish';
import {courtside} from 'city/venue-art';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), rad=T.MathUtils.degToRad;
const STYLE="body.in-place #hud,body.in-place .map-attribution{display:none!important}\nbody.in-place #venue-panel,body.in-place .venue-window,body.in-place .venue-board{padding:0;margin:0;position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box;background:none;backdrop-filter:none;box-shadow:none;border:0;border-radius:0;overflow:hidden;display:block}\nbody.in-place #venue-screen{height:100%;width:100%;outline:none;cursor:crosshair}\nbody.in-place .venue-header,body.in-place .venue-results,body.in-place #venue-memo,body.in-place .venue-pad{position:absolute;left:max(16px,env(safe-area-inset-left));right:max(16px,env(safe-area-inset-right));z-index:1;pointer-events:none}\nbody.in-place .venue-header{top:max(14px,env(safe-area-inset-top));align-items:flex-start;flex-wrap:nowrap}\nbody.in-place .venue-header>div,body.in-place .venue-results,body.in-place #venue-memo{width:fit-content;max-width:calc(100% - 32px);padding:.68rem 1rem;background:linear-gradient(110deg,#0c2024eb,#132f35c7);border:1px solid #fff2;border-radius:10px;box-shadow:0 3px 15px #081a1b26;backdrop-filter:blur(8px)}\nbody.in-place .venue-results{left:auto;bottom:max(58px,env(safe-area-inset-bottom));display:flex;align-items:flex-end;flex-direction:column;gap:.25rem;max-width:min(38vw,440px)}\nbody.in-place #venue-title{font-size:1.17rem}\nbody.in-place #venue-kicker{color:#98d4c5}\nbody.in-place #venue-score{color:#ffe5ac;font-variant-numeric:tabular-nums}\nbody.in-place #venue-memo{bottom:max(12px,env(safe-area-inset-bottom));margin:0;line-height:1.3;color:#c6ded6;font-size:.76rem}\nbody.in-place .venue-pad{bottom:max(58px,env(safe-area-inset-bottom));right:auto}\nbody.in-place #venue-panel button{pointer-events:auto;background:#122628e3;border:1px solid #fff4;box-shadow:0 2px 8px #0816163d;color:#e6f0e8;border-radius:8px}\nbody.in-place #venue-panel button:hover{background:#405456}\nbody.in-place #venue-notice{background:#101e2996;backdrop-filter:blur(4px)}\n@media(max-width:760px),(max-height:530px){\n body.in-place .venue-header,body.in-place .venue-pad{left:8px;right:8px;gap:4px}\n body.in-place .venue-header{top:8px;align-items:center}\n body.in-place #venue-kicker,body.in-place #venue-goal,body.in-place #venue-memo{display:none}\n body.in-place .venue-header>div{padding:.45rem .55rem}\n body.in-place #venue-title{font-size:.92rem;margin:0}\n body.in-place .venue-pad{bottom:max(6px,env(safe-area-inset-bottom))}\n body.in-place .venue-results{max-width:calc(100% - 16px);left:8px;right:8px;bottom:58px;align-items:flex-start;padding:.45rem .65rem;gap:.1rem}\n body.in-place #venue-best{display:none}\n body.in-place #venue-panel button{min-height:34px;padding:.4rem .52rem;font-size:.76rem}\n body.in-place .venue-header nav{gap:4px}\n body.in-place #venue-message{font-size:.71rem}\n body.in-place #venue-action{margin-left:auto;min-width:4.6rem}\n}\n@media(max-height:530px) and (min-width:600px){\n body.in-place .venue-results{max-width:43vw;left:auto;bottom:8px;align-items:flex-end}\n body.in-place .venue-pad{right:auto}\n}\n";
export function inputSurface(old){
 const surface=document.createElement('div');
 surface.id=old.id;surface.tabIndex=0;surface.setAttribute('role','application');surface.setAttribute('aria-label','场内互动：方向键移动，空格行动，P 暂停，Esc 结束');old.replaceWith(surface);
 document.getElementById('venue-exit').textContent='结束练习';
 const sheet=document.createElement('style');
 sheet.textContent=STYLE;document.head.appendChild(sheet);
 return surface;
}
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

export class VenueStage{
 constructor(host,id){
  this.host=host;this.id=id;
  const {camera,city,scene}=host;
  this.blend=host.reducedMotion?.()?1:0;this.leaving=false;this.goalRotation=new T.Quaternion();
  this.pose={position:camera.position.clone(),quaternion:camera.quaternion.clone(),fov:camera.fov};
  this.root=new T.Group();this.root.name='Walk-in · '+id;
  this.own=new Set();this.palette=new Map();this.eye=V();this.focus=V();this.ray=new T.Raycaster();this.elapsed=0;
  this.ballGeo=this.keep(new T.SphereGeometry(1,18,12));this.cylGeo=this.keep(new T.CylinderGeometry(1,1,1,12));this.boxGeo=this.keep(new T.BoxGeometry());
  if(id==='tennis'){
   scene.add(this.root);this.root.position.set(courtside.x,.094,courtside.z);
   this.team=makeTeam(this.root);
   // The team owns its meshes, buffers and shared materials, not any street resource.
   this.root.traverse(o=>{if(o.isInstancedMesh)this.keep(o);if(o.geometry)this.keep(o.geometry);if(o.material)this.keep(o.material);});
   this.ball=this.ell(this.root,0,0,0,.073,.073,.073,0xe8ff4a,true);
   this.shade=this.disc(.105,0x2c4642);this.goal=this.ring(.28,0xfce29a);this.target=this.ring(.22,0xa3efe0);
  }else{
   const room=city.active.interior, socket=room.userData.venueConsoles.find(e=>e.id===id);
   room.add(this.root);
   if(id==='pool'){this.root.position.set(socket.targetX,.937,socket.targetZ-.45);this.table();}
   else{this.root.position.set(socket.targetX,1.56,socket.targetZ+.168);this.machine();}
  }
  document.body.classList.add('in-place');
 }
 keep(item){this.own.add(item);return item;}
 mat(color,lit){
  const key=String(color)+!!lit;
  if(!this.palette.has(key))this.palette.set(key,this.keep(lit?new T.MeshBasicMaterial({color,toneMapped:false}):new T.MeshStandardMaterial({color,roughness:.64})));
  return this.palette.get(key);
 }
 group(parent,x,y,z){
  const o=new T.Group();parent.add(o);o.position.set(x,y,z);return o;
 }
 mesh(parent,geo,x,y,z,w,h,d,color,lit=false){
  const o=new T.Mesh(geo,color.isMaterial?color:this.mat(color,lit));parent.add(o);o.position.set(x,y,z);o.scale.set(w,h,d);return o;
 }
 ell(p,...a){return this.mesh(p,this.ballGeo,...a);}
 rod(p,ax,ay,az,bx,by,bz,r,c){
  const delta=V(bx-ax,by-ay,bz-az);
  const o=this.mesh(p,this.cylGeo,(ax+bx)/2,(ay+by)/2,(az+bz)/2,r,delta.length(),r,c);
  o.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize());return o;
 }
 disc(r,c){
  const o=this.mesh(this.root,this.keep(new T.CircleGeometry(r,22)),0,.004,0,1,1,1,c);o.rotation.x=-Math.PI/2;return o;
 }
 ring(r,c){
  const o=this.mesh(this.root,this.keep(new T.RingGeometry(.84*r,r,32)),0,.008,0,1,1,1,c,true);o.rotation.x=-Math.PI/2;return o;
 }
 tennis(g){
  this.team(g,this.step);
  const b=g.ball;
  this.ball.visible=!!b||g.phase==='serve';this.shade.visible=!!b;
  if(b){
   this.ball.position.set(b.x,b.y,b.z);this.shade.position.set(b.x,.012,b.z);
   this.shade.scale.setScalar(Math.max(.45,1-b.y*.13));
  }else if(g.phase==='serve'){
   const p=g.server?g.other:g.player;
   this.ball.position.set(p.x+(g.server?.31:-.31),1.03,p.z+(g.server?.34:-.34));
  }
  this.goal.visible=!!b&&!b.bounce||g.aim!=null;
  if(this.goal.visible)this.goal.position.set(b&&!b.bounce?b.goal[0]:g.aim,.014,b&&!b.bounce?b.goal[1]:-8.1);
  this.target.visible=!!g.target;
  if(g.target)this.target.position.set(g.target.x,.014,g.target.z);
  const x=g.player.x,z=g.player.z;
  const narrow=this.host.camera.aspect<.9;
  this.view(x*.70,narrow?6.2:4.06,Math.min(17.48,z+6.5),x*.34,.45,z-5.9,narrow?87:65);
 }
 table(){
  const palette=[0xfff5e0,0xe1a12b,0x2f60b9,0xc62c38,0x604685,0xe78924,0x157965,0x81293e,0x19242c,0xdda430];
  this.balls=palette.map((c,id)=>{
   const o=this.ell(this.root,0,0,0,.02858,.02858,.02858,c);
   if(id===9)this.ell(o,0,0,0,1.01,.74,1.01,0xfff5e0);
   o.material.roughness=.245;
   if(id){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff5db';ctx.beginPath();ctx.arc(48,48,45,0,2*Math.PI);ctx.fill();
    ctx.textAlign='center';ctx.font='bold 70px sans-serif';ctx.fillStyle='#172625';ctx.fillText(id,48,72);
    const texture=this.keep(new T.CanvasTexture(canvas));texture.colorSpace=T.SRGBColorSpace;
    const m=this.keep(new T.MeshBasicMaterial({map:texture,alphaTest:.5}));
    this.mesh(o,this.keep(new T.PlaneGeometry()),0,.87,.49,.97,.97,1,m).rotation.x=-1.06;
   }
   return o;
  });
    const shadow=document.createElement('canvas');shadow.width=shadow.height=48;
  const c=shadow.getContext('2d'),grad=c.createRadialGradient(24,24,2,24,24,24);
  grad.addColorStop(0,'#051c1bdc');grad.addColorStop(.56,'#08141274');grad.addColorStop(1,'#051c1b00');
  c.fillStyle=grad;c.fillRect(0,0,48,48);
  const material=this.keep(new T.MeshBasicMaterial({map:this.keep(new T.CanvasTexture(shadow)),transparent:true,depthWrite:false}));
  const rings=this.keep(new T.InstancedMesh(this.keep(new T.PlaneGeometry(.112,.096)),material,palette.length));
  rings.frustumCulled=false;this.softShadows=rings;this.root.add(rings);
  const o=new T.Object3D();o.rotation.x=-Math.PI/2;
  this.shadowCircle=b=>{o.position.set(b.x-1.263,.003,b.z-.632);o.scale.setScalar(b.out?0:1);o.updateMatrix();rings.setMatrixAt(b.id,o.matrix);};

  this.stick=this.group(this.root,0,0,0);
  this.rod(this.stick,-1.30,.103,0,0,0,0,.012,0xe9cf98);
  this.rod(this.stick,-1.30,.103,0,-.81,.064,0,.016,0x463229);
  this.rod(this.stick,-.023,.002,0,0,0,0,.013,0x387185);
  this.trace=this.mesh(this.root,this.boxGeo,0,0,0,1,.002,.004,0xfbe5ae,true);
  this.next=this.ring(.041,0xffce56);this.hand=this.ring(.038,0xffe3a1);
 }
 pool(g){
  for(const b of g.balls){
   const o=this.balls[b.id];o.visible=!b.out;this.shadowCircle(b);
   if(o.visible){o.position.set(b.x-1.27,.02858,b.z-.635);if(b.id===g.next)this.next.position.set(o.position.x,.01,o.position.z);}
  }
  this.softShadows.instanceMatrix.needsUpdate=true;this.next.visible=g.next!==99;
  this.stick.visible=this.trace.visible=g.phase==='aim'||g.phase==='charge';
  if(this.stick.visible){
   const p=g.cue,a=g.aimInfo(),d=.058+.14*g.charge/.94;
   this.stick.position.set(p.x-1.27-Math.cos(g.angle)*d,.02858,p.z-.635-Math.sin(g.angle)*d);
   this.stick.rotation.y=this.trace.rotation.y=-g.angle;
   this.trace.position.set((p.x+a.x)/2-1.27,.013,(p.z+a.z)/2-.635);
   this.trace.scale.x=Math.hypot(a.x-p.x,a.z-p.z);
  }
  this.hand.visible=g.phase==='hand';
  if(this.hand.visible){
   const p=g.placePreview;this.hand.position.set(p.x-1.27,.012,p.z-.635);
   this.hand.material=this.mat(g.freeAt(p)?0xffffdd:0xe55b56,true);
  }
  const aspect=this.host.camera.aspect;
  this.view(0,1.72,1.06,0,0,.15,clamp(2*Math.atan(Math.max(.61,1.117/aspect))*180/Math.PI,61,149));
 }
 machine(){
  const c=document.createElement('canvas');c.width=960;c.height=552;
  this.ctx=c.getContext('2d',{alpha:false});this.display=this.keep(new T.CanvasTexture(c));this.display.colorSpace=T.SRGBColorSpace;
  this.display.generateMipmaps=false;this.display.minFilter=T.LinearFilter;
  this.mesh(this.root,this.keep(new T.PlaneGeometry()),0,0,0,.973,.56,1,this.keep(new T.MeshBasicMaterial({map:this.display,toneMapped:false})));
 }
 arcade(g){
  g.paint(this.ctx,960,552);crtGlass(this.ctx);this.display.needsUpdate=true;
  this.view(0,.063,.706,0,-.021,0,clamp(2*Math.atan(Math.max(.59,.83/this.host.camera.aspect))*180/Math.PI,61,149));
 }
 view(x,y,z,tx,ty,tz,fov){
  const c=this.host.camera;
  this.root.updateWorldMatrix(true,false);
  this.eye.set(x,y,z).applyMatrix4(this.root.matrixWorld);this.focus.set(tx,ty,tz).applyMatrix4(this.root.matrixWorld);
  c.position.copy(this.eye);c.lookAt(this.focus);
  const t=this.blend*this.blend*(3-2*this.blend);
  if(t<1){
   this.goalRotation.copy(c.quaternion);
   c.position.lerpVectors(this.pose.position,this.eye,t);
   c.quaternion.slerpQuaternions(this.pose.quaternion,this.goalRotation,t);
   fov=this.pose.fov+(fov-this.pose.fov)*t;
  }
  if(c.fov!==fov){c.fov=fov;c.updateProjectionMatrix();}
  c.updateMatrixWorld();
 }
 pointer(g,x,y,kind){
  this.ray.setFromCamera({x:x*2-1,y:1-y*2},this.host.camera);
  const r=this.ray.ray.clone().applyMatrix4(this.root.matrixWorld.clone().invert());
  const pt=r.intersectPlane(new T.Plane(this.id==='arcade'?V(0,0,1):V(0,1,0),this.id==='pool'?-.02858:0),V());
  if(this.id==='pool'){
   if(!pt){if(kind==='up'||kind==='cancel')g.resetInput();return;}
   const w=1200,h=800,{k,x:a,z:b}=g.layout(w,h);
   g.pointer((a+k*(pt.x+1.27))/w,(b+k*(pt.z+.635))/h,w,h,kind);
  }else if(pt&&kind==='down'){
   if(this.id==='arcade'){
    if(Math.abs(pt.x)<.487&&Math.abs(pt.y)<.28)g.point(pt.x/.973+.5);
   }else if(pt.z>0)g.target={x:clamp(pt.x,-5.6,5.6),z:clamp(pt.z,1.25,13.8)};
   else g.aim=clamp(pt.x,-3.865,3.865);
  }
 }
 draw(g,dt){
  this.step=dt;this.elapsed+=dt;this[this.id](g);
  this.host.renderer.render(this.host.scene,this.host.camera);
 }
 advance(dt){
  const fast=this.host.reducedMotion?.();
  this.blend=this.leaving?(fast?0:Math.max(0,this.blend-dt*2.8)):(fast?1:Math.min(1,this.blend+dt*1.65));
 }
 audit(){
  let top=this.root;while(top.parent)top=top.parent;
  return {transition:this.blend,leaving:this.leaving,inWorld:top===this.host.scene,location:this.root.getWorldPosition(V()).toArray(),objects:this.root.children.length};
 }
 dispose(){
  this.root.removeFromParent();for(const item of this.own)item.dispose();this.own.clear();
  const c=this.host.camera;c.position.copy(this.pose.position);c.quaternion.copy(this.pose.quaternion);
  c.fov=this.pose.fov;c.updateProjectionMatrix();c.updateMatrixWorld();
  document.body.classList.remove('in-place');
 }
}

