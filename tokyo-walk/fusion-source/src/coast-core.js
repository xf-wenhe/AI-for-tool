export const COAST=Object.freeze({x:4200,z:-4200,left:-76,right:76,land:34,sea:-104});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const unit=(v)=>clamp(v,0,1);
const blend=(a,b,t)=>a+(b-a)*t;
const smooth=t=>(t=unit(t),t*t*(3-2*t));
export const shoreline=x=>1.8*Math.sin(.032*x)-.6*Math.sin(.09*x+1.4);
export function coastGround(x,z){
 const distance=z-shoreline(x);
 if(distance>=0)return .026*distance+.00043*distance*distance;
 return Math.max(-5.5,.068*distance+.0015*distance*Math.min(0,distance+14)*-1);
}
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
