import * as THREE from 'three';

// Both players, moving limbs, strings and racket hoops share two submissions.
export function makeTeam(root){
 const mat=new THREE.MeshStandardMaterial({roughness:.76});
 function batch(geometry,count){
  const m=new THREE.InstancedMesh(geometry,mat,count);m.frustumCulled=false;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(m);return m;
 }
 const body=batch(new THREE.SphereGeometry(1,12,8),100);
 const hoops=batch(new THREE.TorusGeometry(1,.073,5,24),2);
 const at=new THREE.Object3D(),tint=new THREE.Color(),up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3();
 const shadows=Array.from({length:2},()=>{
   const mesh=new THREE.Mesh(new THREE.CircleGeometry(1,20),new THREE.MeshBasicMaterial({
     color:0x04252d,transparent:true,opacity:.41,depthWrite:false}));
   mesh.scale.set(.39,.245,1);mesh.rotation.x=-Math.PI/2;root.add(mesh);return mesh;
 });
 const poses=[{x:0,z:12.15,step:0},{x:0,z:-10.62,step:0}];
 const skin=0xd59b74,ink=0x25374c,ivory=0xfff7da,hair=0x372720;
 function stamp(target,color){
   at.updateMatrix();target.setMatrixAt(target.count,at.matrix);target.setColorAt(target.count++,tint.set(color));
 }
 function person(id,q,time,swing,dt){
   const sign=id?-1:1,shirt=id?0xf67540:0x4ad5b5,hat=id?0xe7ecdf:ink,p=poses[id];
   const dx=q.x-p.x,dz=q.z-p.z,dist=Math.hypot(dx,dz),run=Math.min(dist,dt*8.8);
   const pace=Math.min(1,run/Math.max(.0001,dt*4));
   p.step+=run*3.86;
   if(dist>0){p.x+=dx*run/dist;p.z+=dz*run/dist;}
   const stride=Math.sin(p.step)*pace,sway=Math.sin(time*3+id)*.012;
   const x=p.x,z=p.z,hip=.82+sway+.05*Math.abs(stride);
   const lean=THREE.MathUtils.clamp(dx*1.29,-.14,.14);
   const swingT=swing>0?Math.sin(Math.PI*Math.min(1,swing/.28)):0;
   shadows[id].position.set(x,.01,z);
   function oval(a,b,c,w,h,d,color){
     at.position.set(x+a,b,z+sign*c);at.quaternion.identity();at.scale.set(w,h,d);stamp(body,color);
   }
   function line(a,b,c,d,e,f,r,color){
     at.position.set(x+(a+d)*.5,(b+e)*.5,z+sign*(c+f)*.5);
     axis.set(d-a,e-b,sign*(f-c));at.scale.set(r,axis.length()*.5+r*.4,r);
     at.quaternion.setFromUnitVectors(up,axis.normalize());stamp(body,color);
   }
   const chest=lean+.05*swingT;
   oval(0,hip,.01,.202,.142,.15,ink);
   line(0,hip+.04,0,chest,hip+.54,-.085,.196,shirt);
   oval(chest,hip+.5,-.08,.267,.132,.149,shirt);
   oval(chest,hip+.664,-.104,.08,.109,.079,skin);
   oval(chest,hip+.817,-.116,.121,.155,.131,skin);
   oval(chest,hip+.878,-.084,.133,.118,.146,hair);
   oval(chest,hip+.916,-.108,.146,.091,.158,hat);
   oval(chest,hip+.902,-.259,.137,.018,.104,hat);
   for(const i of [-1,1]){
     const k=i*stride,foot=i*.225+.15*stride,ankle=.105+.22*Math.max(k,0);
     line(i*.103,hip,.02,i*.15,hip-.19,k*.12,.111,ink);
     line(i*.15,hip-.19,k*.12,i*.179,.47,k*.22-.114,.083,skin);
     line(i*.179,.47,k*.22-.114,foot,ankle,k*.31,.065,skin);
     line(foot,ankle+.139,k*.31-.025,foot,ankle,k*.31,.071,ivory);
     oval(foot,ankle-.034,k*.31-.041,.095,.072,.162,ivory);
     const arm=i*sign,elbow=chest+arm*.31;
     line(chest+arm*.186,hip+.5,-.088,elbow,hip+.308,-.07,.094,shirt);
     if(i<0)line(elbow,hip+.31,-.07,elbow-arm*.108,hip+.32+swingT*.098,-.36-stride*.15,.061,skin);
     else{
      const hand=chest+sign*(.4-.34*swingT),h=hip+.18+.34*swingT;
      const blade=hand+sign*(.384-.73*swingT);
      line(elbow,hip+.31,-.07,hand,h,-.348,.064,skin);
      line(hand,h,-.348,blade,h+.16,-.515,.025,ink);
      at.position.set(x+blade,h+.285,z-sign*.515);at.quaternion.identity();at.scale.set(.163,.221,.175);stamp(hoops,ivory);
      for(let k=-1;k<=1;k++){
       line(blade+k*.069,h+.092,-.516,blade+k*.069,h+.478,-.516,.006,ivory);
       line(blade-.15,h+.285+k*.094,-.516,blade+.15,h+.285+k*.094,-.516,.006,ivory);
      }
     }
   }
 }
 return (g,dt)=>{
   body.count=hoops.count=0;
   person(0,g.player,g.clock,g.swing,dt);person(1,g.other,g.clock,g.otherSwing,dt);
   for(const m of [body,hoops]){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;}
 };
}
