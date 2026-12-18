import * as THREE from 'three';

// A door frame is anchored to the same footprint edge that produced the facade.
// +Z is outside, +X reads as "right" while standing in front of the door.
export function localPoint(frame,x,z){
  const dx=x-frame.x,dz=z-frame.z;
  return {x:frame.c*dx-frame.s*dz,z:frame.s*dx+frame.c*dz};
}
export function streetPoint(frame,x,z){
  return {x:frame.x+frame.c*x+frame.s*z,z:frame.z-frame.s*x+frame.c*z};
}
export function footprintContains(points,x,z){
  let h=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])h=!h;
  }
  return h;
}

// Perimeter tests are stronger than samples alone on concave OSM footprints.
// A room is accepted only if its four sides and centre remain in the hull.
function fits(poly,half,depth){
  const lo=.065,eps=.035;
  const left=-half,right=half,front=-lo,rear=-depth;
  for(const [x,z] of [[left,front],[right,front],[left,rear],[right,rear],[0,rear*.5]])if(!footprintContains(poly,x,z))return false;
  for(let j=0,i=poly.length-1;j<poly.length;i=j++){
    const a=poly[i],b=poly[j];
    // Exact segment vs open rectangle (slab clipping), avoids a sampled sliver
    // of an odd-shaped plot projecting into the adjoining pavement.
    let t0=0,t1=1,allowed=true;
    for(const [u,v,min,max] of [[a[0],b[0],left+eps,right-eps],[a[1],b[1],rear+eps,front-eps]]){
      if(Math.abs(v-u)<1e-7){if(u<min||u>max){allowed=false;break;}continue;}
      let q0=(min-u)/(v-u),q1=(max-u)/(v-u);
      if(q1<q0)[q0,q1]=[q1,q0];
      t0=Math.max(t0,q0);t1=Math.min(t1,q1);
      if(t1<t0){allowed=false;break;}
    }
    if(allowed)return false;
  }
  return true;
}
export function fitDoor(source,opening){
  if(!opening||opening.width<1.02||opening.height<1.98)return null;
  const frame={x:opening.x,z:opening.z,yaw:opening.yaw,c:Math.cos(opening.yaw),s:Math.sin(opening.yaw),width:opening.width,height:opening.height};
  const poly=source.points.map(([x,z])=>{const p=localPoint(frame,x,z);return [p.x,p.z];});
  // Favour street-scale rooms. Preserve a full 20×22 template where possible;
  // a compact shop or lobby is furnished at real size rather than scaled down.
  let best=null;
  for(const depth of [22,19.2,16,13.8,11.6,9.8,8.2,6.5,5.2,4.2,3.1,2.35]){
    let lo=opening.width*.5+.19,hi=10;
    if(!fits(poly,lo,depth))continue;
    for(let i=0;i<7;i++){const m=(lo+hi)*.5;if(fits(poly,m,depth))lo=m;else hi=m;}
    const width=lo*2,score=width*Math.min(depth,width*2.8)*(source.venue==='cinema'&&width>=12&&depth>=13?1.15:1);
    if(!best||score>best.score)best={width,depth,score};
  }
  if(!best)return null;
  return {...frame,roomWidth:best.width,roomDepth:best.depth,
    compact:best.width<12.4||best.depth<13.2,y:0};
}

export function rectInStreet(frame,minX,maxX,minZ,maxZ,scaleX=1,scaleZ=1,offsetZ=0){
  const polygon=[[minX,minZ],[maxX,minZ],[maxX,maxZ],[minX,maxZ]].map(([x,z])=>{
    const p=streetPoint(frame,x*scaleX,z*scaleZ+offsetZ);return [p.x,p.z];
  });
  const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
  return {polygon,minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
}
const pivotGeometry=new THREE.BoxGeometry(1,1,1);
const frameMaterial=new THREE.MeshStandardMaterial({color:0x625950,roughness:.62,metalness:.25});
const brightMetal=new THREE.MeshStandardMaterial({color:0xa69880,roughness:.37,metalness:.55});
const opaqueWood=new THREE.MeshStandardMaterial({color:0x634134,roughness:.79});
const glassMaterial=new THREE.MeshStandardMaterial({color:0xc1d7cf,transparent:true,opacity:.23,metalness:.12,roughness:.29,depthWrite:false,side:THREE.DoubleSide});
export function addMovingDoorPrograms(group){
  group.add(new THREE.Mesh(pivotGeometry,frameMaterial),new THREE.Mesh(pivotGeometry,glassMaterial));
}
function box(group,x,y,z,w,h,d,material){
  const m=new THREE.Mesh(pivotGeometry,material);m.position.set(x,y,z);m.scale.set(w,h,d);group.add(m);return m;
}
export function makeMovingDoor(frame,type){
  const root=new THREE.Group();root.name='animated-aperture';
  root.position.set(frame.x,frame.y,frame.z);root.rotation.y=frame.yaw;
  const leaves=[],half=frame.width*.5,hinged=type==='residence'||type==='restaurant'||type==='library';
  const count=hinged&&half<.71?1:2;
  for(let i=0;i<count;i++){
    const sign=i===0?-1:1,width=frame.width/count-.014;
    const p=new THREE.Group();
    p.position.set(hinged?sign*half:sign*(half*.5),0,.012);
    root.add(p);leaves.push({p,sign,x:p.position.x,width});
    const mid=hinged?-sign*width*.5:0,h=frame.height-.026;
    const wood=type==='restaurant'||type==='residence'||type==='library';
    if(wood){
      box(p,mid,h*.18,0,width,h*.36,.033,opaqueWood);
      box(p,mid,h*.825,0,width,h*.35,.033,opaqueWood);
    }
    box(p,mid,h*(wood?.511:.5),0,width-.063,h*(wood?.35:.977),.018,glassMaterial);
    for(const s of [-1,1])box(p,mid+s*(width*.5-.014),h*.5,0,.028,h,.052,frameMaterial);
    for(const y of [.024,h*.64,h-.02])box(p,mid,y,0,width,.037,.058,frameMaterial);
    const handle=hinged?mid-sign*(width*.5-.127):mid-sign*(width*.5-.12);
    box(p,handle,h*.47,.044,.026,.28,.04,brightMetal);
    box(p,handle,h*.47,-.044,.026,.28,.04,brightMetal);
  }
  return {root,leaves,hinged,fraction:0,set(value){
    this.fraction=Math.max(0,Math.min(1,value));
    const v=this.fraction*this.fraction*(3-2*this.fraction);
    for(const l of leaves){
      if(hinged)l.p.rotation.y=-l.sign*v*Math.PI*.515;
      else l.p.position.x=l.x+l.sign*v*(l.width+.039);
    }
  }};
}
// A light, physical forecourt stays visible during a truly cold approach.
// It fills the aperture with a small vestibule: no black mask or world swap.
export function makeDoorReveal(frame,type){
  const shell=new THREE.Group(),w=Math.min(frame.roomWidth-.08,6.5),d=Math.min(frame.roomDepth*.62,2.7);
  shell.position.set(frame.x,frame.y+.12,frame.z);shell.rotation.y=frame.yaw;
  const warm=type==='restaurant'||type==='residence'||type==='hotel';
  const floor=warm?opaqueWood:frameMaterial;
  box(shell,0,-.021,-d*.5,w,.039,d,floor);
  box(shell,0,frame.height+.071,-d*.5,w,.076,d,frameMaterial);
  for(const sign of [-1,1])box(shell,sign*(w*.5-.035),frame.height*.5,-d*.5,.071,frame.height,d,frameMaterial);
  box(shell,0,frame.height*.5,-d,w,frame.height,.04,frameMaterial);
  return shell;
}
export class ClosedDoorBank{
  constructor(scene,surface){this.scene=scene;this.surface=surface;this.bySkin=new Map();this.hidden=null;this.windowOpen=null;this.dirty=true;this.tmp=new THREE.Object3D();}
  hide(id){if(this.hidden!==id){this.hidden=id;this.dirty=true;}}
  openWindows(id){if(this.windowOpen!==id){this.windowOpen=id;this.dirty=true;}}
  sync(chunks){
    if(!this.dirty)return;
    this.dirty=false;
    const sections=new Map();
    for(const c of chunks)for(const b of c.buildings){
      const d=b.aperture;
      const frame=b.walkableDoor;
      if(!d||!frame)continue;
      if(b.id!==this.hidden){
        if(!sections.has(d.skin))sections.set(d.skin,[]);
        sections.get(d.skin).push(d);
      }
      // Inactive interiors keep one shared offline backing batch. It is
      // removed for the occupied building only, behind real glazing.
      if(b.openBuilding&&this.windowOpen!==b.id){
        if(!sections.has(8))sections.set(8,[]);
        const batch=sections.get(8);
        for(const layer of b.openBuilding.levels)for(const window of layer.windows){
          const spot=streetPoint(frame,(window.x0+window.x1)*.5,-.021);
          batch.push({...spot,y:window.y0,yaw:frame.yaw,width:window.x1-window.x0,height:window.y1-window.y0});
        }
      }
    }
    for(const [skin,items] of sections){
      let m=this.bySkin.get(skin);
      if(!m||m.instanceMatrix.count<items.length){
        if(m){m.removeFromParent();m.dispose();}
        const {geometry,material}=this.surface(skin);
        m=new THREE.InstancedMesh(geometry,material,Math.max(24,Math.ceil(items.length/24)*24));
        m.name='closed-street-doors-'+skin;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;
        m.receiveShadow=true;this.bySkin.set(skin,m);this.scene.add(m);
      }
      m.count=items.length;
      for(let i=0;i<items.length;i++){
        const d=items[i],o=this.tmp;
        o.position.set(d.x,d.y??0,d.z);o.rotation.set(0,d.yaw,0);o.scale.set(d.width,d.height,1);
        o.updateMatrix();m.setMatrixAt(i,o.matrix);
      }
      m.instanceMatrix.needsUpdate=true;m.visible=true;
    }
    for(const [skin,m] of this.bySkin)if(!sections.has(skin))m.visible=false;
  }
}
