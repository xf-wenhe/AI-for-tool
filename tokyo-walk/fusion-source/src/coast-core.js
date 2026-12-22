export const COAST=Object.freeze({x:4200,z:-4200,left:-76,right:76,land:34,sea:-104});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const unit=(v)=>clamp(v,0,1);
const blend=(a,b,t)=>a+(b-a)*t;
const smooth=t=>(t=unit(t),t*t*(3-2*t));
// One profile for collision, walk/wade/swim and the shore shading. The
// symbolic terms stay shared, while GLSL has no dependency on player state.
const coastShape={wide:1.8,wideRate:.032,ridge:.6,ridgeRate:.09,phase:1.4,
 dry:.026,dune:.00043,sea:.068,shelf:.0015,shoulder:14,floor:-5.5};
const {wide,wideRate,ridge,ridgeRate,phase,dry,dune,sea,shelf,shoulder,floor}=coastShape;
export const shoreline=x=>wide*Math.sin(wideRate*x)-ridge*Math.sin(ridgeRate*x+phase);
export function coastGround(x,z){
 const d=z-shoreline(x);
 if(d>=0)return dry*d+dune*d*d;
 return Math.max(floor,sea*d-shelf*d*Math.min(0,d+shoulder));
}
const glslNumber=x=>Number.isInteger(x)?x.toFixed(1):String(x);
export const coastProfileGLSL=`
${Object.entries(coastShape).map(([key,value])=>`const float shore_${key}=${glslNumber(value)};`).join('\n')}
float shore(float x){return shore_wide*sin(shore_wideRate*x)-shore_ridge*sin(shore_ridgeRate*x+shore_phase);}
float seafloor(float d){return max(shore_floor,shore_sea*d-shore_shelf*d*min(0.,d+shore_shoulder));}
`;
export function coastState(x,z){
 const floor=coastGround(x,z),depth=Math.max(0,-floor);
 const swim=smooth((depth-.5)/.79),wade=smooth((depth-.045)/.55);
 return {floor,depth,swim,wade,mode:swim>.8?'swim':wade>.12?'wade':'sand',
   eye:blend(floor+1.68,.36,swim),pace:blend(blend(1,.58,wade),.68,swim)};
}
export function coastStep(x,z,dx,dz){
 const s=coastState(x,z);
 const xx=clamp(x+dx*s.pace,COAST.left,COAST.right),zz=clamp(z+dz*s.pace,COAST.sea,COAST.land);
 return {x:xx,z:zz,...coastState(xx,zz)};
}
