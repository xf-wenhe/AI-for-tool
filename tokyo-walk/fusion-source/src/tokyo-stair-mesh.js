import * as THREE from 'three';
const unit=new THREE.BoxGeometry(1,1,1),glassPlane=new THREE.PlaneGeometry(1,1);
const railMat=new THREE.MeshStandardMaterial({color:0x4c5251,metalness:.41,roughness:.50});
const stepMat=new THREE.MeshStandardMaterial({color:0xa09b90,metalness:.045,roughness:.79});
const stripMat=new THREE.MeshStandardMaterial({color:0x505556,roughness:.91});
const stairWall=new THREE.MeshStandardMaterial({color:0xb7b5aa,roughness:.91});
const windowGlass=new THREE.MeshStandardMaterial({color:0xc9e5e8,roughness:.33,metalness:.10,opacity:.17,
  transparent:true,side:THREE.DoubleSide,depthWrite:false});
const markerMat=new THREE.MeshBasicMaterial({color:0xe4be79});
const up=new THREE.Vector3(0,1,0);

export function buildWalkStairs(plan){
 const root=new THREE.Group();root.name='physical-two-flight-assembly';
 // Mesh is in the exact door coordinates, not a stretched room template.
 const s=plan.stair,feet=plan.levels[0].feet,second=plan.levels[1].feet;
 const sets=new Map(),put=(mat,x,y,z,w,h,d,q=null)=>{
   if(Math.min(w,h,d)<.002)return;
   if(!sets.has(mat))sets.set(mat,[]);
   sets.get(mat).push({x,y,z,w,h,d,q});
 };
 function line(mat,a,b,width){
    const f=new THREE.Vector3(...a),t=new THREE.Vector3(...b),delta=t.sub(f),n=delta.length();
    if(n<.006)return;
    const q=new THREE.Quaternion().setFromUnitVectors(up,delta.clone().normalize());
    const m=f.addScaledVector(delta,.5);
    put(mat,m.x,m.y,m.z,width,n,width,q);
 }
 const stride=s.front-s.turn;
 const post=(x,z,h,out=railMat)=>put(out,x,h+.455,z,.032,.91,.039);
 for(const [side,count,start,dest,x,dir] of [
   ['up-lower',s.lower,feet,feet+s.halfRise,s.lowX,-1],
   ['up-upper',s.upper,feet+s.halfRise,second,s.highX,1]]){
   const spacing=stride/count;
   for(let j=0;j<count;j++){
     const z=(dir<0?s.front:s.turn)+(j+.5)*spacing*dir;
     const top=start+(j+1)*s.step;
     put(stepMat,x,top-s.step*.52,z,s.laneWidth+.041,s.step*1.04+.022,spacing+.007);
     put(stripMat,x,top-.014,z-spacing*.43*dir,s.laneWidth+.035,.027,.034);
     // Warm stair-edge marker by the first and last nosing, not a gameplay icon.
     if(j===0||j===count-1)put(markerMat,x+s.laneWidth*.31,top+.005,z-spacing*.40*dir,.084,.008,.022);
   }
   for(const xx of [x-s.laneWidth*.5,x+s.laneWidth*.5]){
     const startZ=dir<0?s.front:s.turn,topZ=dir<0?s.turn:s.front;
     line(railMat,[xx,start+.91,startZ],[xx,dest+.91,topZ],.044);
     line(stairWall,[xx,start-.13,startZ],[xx,dest-.13,topZ],.092);
     for(let j=0;j<=4;j++)post(xx,startZ+(topZ-startZ)*j*.25,start+(dest-start)*j*.25);
   }
 }
 const half=feet+s.halfRise;
 put(stepMat,(s.x0+s.x1)*.5,half-.095,(s.rear+s.turn)*.5,s.x1-s.x0,.19,s.turn-s.rear);
 put(railMat,(s.x0+s.x1)*.5,half+.914,s.rear,s.x1-s.x0,.043,.043);
 for(const x of [s.x0,s.mid,s.x1])post(x,s.rear,half);
 for(const x of [s.x0,s.x1]){
   line(railMat,[x,half+.91,s.rear],[x,half+.91,s.turn],.045);
   // On the upper balcony the guard follows the full visible cut.
   line(railMat,[x,second+.98,s.rear],[x,second+.98,s.front],.048);
   for(let j=0;j<=5;j++)post(x,s.rear+(s.front-s.rear)*j*.2,second);
 }
 line(railMat,[s.x0,second+.98,s.rear],[s.x1,second+.98,s.rear],.048);
 line(railMat,[s.x0,second+.98,s.front],[s.mid,second+.98,s.front],.048);
 for(const x of [s.x0,s.mid,s.x1])post(x,s.rear,second);
 for(const x of [s.x0,(s.x0+s.mid)*.5,s.mid])post(x,s.front,second);
 const obj=new THREE.Object3D();
 for(const [mat,placements] of sets){
   const msh=new THREE.InstancedMesh(unit,mat,placements.length);msh.frustumCulled=false;
   msh.name='stair-'+(mat===stepMat?'real-treads-and-landing':mat===railMat?'guardrails':'nosings-and-stringers');
   placements.forEach((v,i)=>{
     obj.position.set(v.x,v.y,v.z);obj.scale.set(v.w,v.h,v.d);
     if(v.q)obj.quaternion.copy(v.q);else obj.quaternion.identity();
     obj.updateMatrix();msh.setMatrixAt(i,obj.matrix);
   });
   msh.instanceMatrix.needsUpdate=true;msh.receiveShadow=true;root.add(msh);
 }
 const panes=plan.levels.flatMap(x=>x.windows);
 const glass=new THREE.InstancedMesh(glassPlane,windowGlass,panes.length);
 glass.name='one-shared-real-street-window-glazing';
 glass.renderOrder=3;glass.frustumCulled=false;
 panes.forEach((w,i)=>{
   obj.position.set((w.x0+w.x1)*.5,(w.y0+w.y1)*.5,-.016);
   obj.scale.set(w.x1-w.x0,w.y1-w.y0,1);obj.quaternion.identity();
   obj.updateMatrix();glass.setMatrixAt(i,obj.matrix);
 });
 glass.instanceMatrix.needsUpdate=true;root.add(glass);
 return root;
}

export function addWalkStairPrograms(root){
 root.add(new THREE.InstancedMesh(unit,railMat,1),new THREE.InstancedMesh(glassPlane,windowGlass,1));
}
