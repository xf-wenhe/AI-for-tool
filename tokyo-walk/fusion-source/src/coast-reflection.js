import * as T from 'three';

export const COAST_MIRROR_LIMIT=8;
const snap=.012;

export const coastMirrorUniforms=()=>({
 coastMirrorColor:{value:null},
 coastMirrorStrength:{value:0},
 coastMirrorProjection:{value:new T.Matrix4()}
});

// Mirror the current eye about the still water plane; then replace the
// ordinary near plane using the oblique-plane construction. Below-water
// geometry is clipped by hardware before any pixel is written.
export function createCoastMirrorCamera(){
 const mirror=new T.PerspectiveCamera(),look=new T.Vector3(),up=new T.Vector3();
 const plane=new T.Plane(),plane4=new T.Vector4(),farCorner=new T.Vector4();
 return {camera:mirror,fit(camera){
   camera.getWorldDirection(look);
   look.y=-look.y;
   camera.getWorldPosition(mirror.position);mirror.position.y=-mirror.position.y;
   camera.getWorldQuaternion(mirror.quaternion);
   up.set(0,1,0).applyQuaternion(mirror.quaternion);up.y=-up.y;
   mirror.up.copy(up);
   mirror.lookAt(look.add(mirror.position));
   mirror.aspect=camera.aspect;
   mirror.fov=Math.min(113,camera.getEffectiveFOV()+9);
   mirror.near=.085;mirror.far=Math.min(camera.far,455);
   mirror.updateProjectionMatrix();mirror.updateMatrixWorld();
   plane.setComponents(0,1,0,-snap).applyMatrix4(mirror.matrixWorldInverse);
   plane4.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
   farCorner.set(Math.sign(plane4.x),Math.sign(plane4.y),1,1).applyMatrix4(mirror.projectionMatrixInverse);
   const denominator=plane4.dot(farCorner);
   if(!Number.isFinite(denominator)||denominator<.001)return false;
   plane4.multiplyScalar(2/denominator);
   const p=mirror.projectionMatrix.elements;
   p[2]=plane4.x;p[6]=plane4.y;p[10]=plane4.z+1;p[14]=plane4.w;
   mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
   return true;
 }};
}

// This tiny scene references the very same static objects' triangles,
// transforms and materials, not substitute silhouettes. No city chunks,
// water/ground, transparent shadow meshes, dynamic crowds or nested renders
// enter this pass. The owning Beach retains all selected GPU resources.
export function createCoastMirrorScene(sources,sun,hemi){
 const scene=new T.Scene();
 const fill=new T.HemisphereLight(),key=new T.DirectionalLight();
 scene.add(fill,key,key.target);
 const objects=[];
 for(const source of sources.slice(0,COAST_MIRROR_LIMIT)){
    const copy=source.isInstancedMesh?new T.InstancedMesh(source.geometry,source.material,0):new T.Mesh(source.geometry,source.material);
    if(source.isInstancedMesh){
       copy.instanceMatrix=source.instanceMatrix;copy.instanceColor=source.instanceColor;copy.count=source.count;
    }
    copy.matrixAutoUpdate=false;
    scene.add(copy);objects.push([source,copy]);
 }
 return {scene,sync(outer){
    scene.environment=outer.environment;scene.environmentIntensity=outer.environmentIntensity;
    scene.fog=outer.fog;
    fill.color.copy(hemi.color);fill.groundColor.copy(hemi.groundColor);fill.intensity=hemi.intensity;
    key.color.copy(sun.color);key.intensity=sun.intensity;
    key.position.copy(sun.position);key.target.position.copy(sun.target.position);
    for(const [source,copy] of objects){
       source.updateWorldMatrix(true,false);copy.matrix.copy(source.matrixWorld);
       copy.matrixWorldNeedsUpdate=true;copy.visible=source.visible;
    }
 },objects:objects.length};
}
