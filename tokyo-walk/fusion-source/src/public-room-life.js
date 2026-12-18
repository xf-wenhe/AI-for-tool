// Each visit reads the active layer and its local, unscaled colliders. These
// guests are decorative; they are never inserted into outdoor traffic arrays.
const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const privateZone=/厕所|盥洗|卫生|淋浴|浴室|寝室|储物|库房|厨房|电梯|楼梯|玄关|入口|走廊/;
export function roomGuests(city,blocked){
 const b=city.active,p=city.passage;
 if(!b||!p?.ready||p.b!==b||!b.interior||b.type==='residence'||b.venue||
    city.onIndoorStair||city.liftTransit||!city.insidePhysical)return [];
 const data=b.interior.userData;
 if(data.home)return [];
 const {sx,sz}=data.riseScale??p;
 if(!(sx>0&&sz>0))return [];
 const y=p.frame.y+city.publicLevelY()+.028;
 if(!Number.isFinite(y))return [];
 const goals=[],lift=city.roomLift;
 const mx=b.width*.5,mz=b.depth*.5;
 const gap=Math.max(.33/sx,.33/sz);
 function inRoom(x,z,yaw,anchor=false){
   if(![x,z,yaw].every(Number.isFinite)||Math.abs(x)>mx-.39/sx||Math.abs(z)>mz-.4/sz)return;
   // Do not fill a doorway, lift approach or a simulated flat with strangers.
   if((Math.abs(x*sx)<.82&&z>0)||lift&&((x-lift.x)*sx)**2+((z-lift.z)*sz)**2<1.74)return;
   const r={x:x+b.x,z:z+b.z};
   if(blocked(r.x,r.z,b.roomColliders,gap))return;
   const q=city.toStreet(r.x,r.z,yaw);
   if(goals.some(a=>d2(a,q)<1.21))return;
   goals.push({...q,y,room:b.interior,floor:city.floor,kind:'guest',style:Math.abs((b.seed|0)+goals.length*5+city.floor*3)%6,
     anchor,lx:r.x,lz:r.z});
 }
 if(Array.isArray(data.riseAnchors)){
  for(const a of data.riseAnchors)if(goals.length<4)inRoom(a.x,a.z,a.yaw,true);
 }else{
  const zones=(data.roomZones??[]).filter(a=>a.w*sx>1.2&&a.d*sz>1.14&&!privateZone.test(a.label??''));
  zones.sort((a,b)=>b.d*b.w-a.d*a.w);
  for(const zone of zones){
    // Candidate rings, not a random point on every frame.
    const before=goals.length;
    const px=Math.max(.03,(zone.w*.5-.51/sx)),pz=Math.max(.03,(zone.d*.5-.54/sz));
    for(const [u,v] of [[-.66,.27],[.66,.27],[.37,-.57],[-.39,-.48],[-.92,.61],[.94,.63],[.79,-.85],[-.85,-.86],[-.3,.13],[.26,.18],[0,-.38],[-.62,-.18],[.65,-.15],[0,0]]){
      if(goals.length>=4||goals.length-before>=3)break;
      inRoom(zone.x+u*px,zone.z+v*pz,Math.atan2(-u,-v+.15));
    }
    if(goals.length>=4)break;
  }
  // Where two people fit across the same open floor, pose them as a pair.
  for(let i=0;i<goals.length;i++){
    const a=goals[i];if(a.pair)continue;
    for(const q of goals.slice(i+1)){
      if(q.pair||d2(a,q)>2.6**2)continue;
      let clear=true;
      for(let t=.16;t<1;t+=.16)if(blocked(a.lx+(q.lx-a.lx)*t,a.lz+(q.lz-a.lz)*t,b.roomColliders,.12)){
        clear=false;break;
      }
      if(!clear)continue;
      a.pair=q.pair=true;
      a.yaw=Math.atan2(q.x-a.x,q.z-a.z);q.yaw=a.yaw+Math.PI;break;
    }
  }
 }
 return goals;
}
