// The conversational pose and waiting at a kerb can coincide. A single
// per-sample marker prevents charging the same elapsed time twice.
export function waitHere(r,p,dt){
 if(p.still)return;
 p.still=true;
 r.phase-=dt*r.speed;
 if(r.phase<0)r.phase+=2*(r.end-r.start);
}
export function windowShop(p,seconds,dt,conversation){
 const r=p.r;
 if(p.still||p.chat||p.incident||p.witness||p.distance<5||p.distance>32*32||
    conversation?.focus?.id===r.id||conversation?.release?.id===r.id)return;
 const phase=(seconds+(r.id>>>6)%29)%(18+r.id%13);
 const duration=2.9+((r.id>>>11)%5)*.51;
 if(phase>=duration)return;
 const t=Math.min(1,phase/.52,(duration-phase)/.57);
 waitHere(r,p,dt);
 p.loiter=true;
 p.yaw+=(r.id%2?1:-1)*(.73+.08*Math.sin(phase*2.1))*t*t*(3-2*t);
 p.nod=.23*Math.max(0,Math.sin(phase*2.55));
}
// The prospective point was sampled before the wait. Render the committed
// point instead, or the first released frame merely repeats that preview.
// Never undo an avoidance offset or an explicit conversational pose.
export function settleWait(p,seconds,dt,sample,life,city,placed,gap){
 if(!p.still||p.chat||p.incident||p.witness||dt===0)return;
 const r=p.r,length=r.end-r.start;
 const travel=(seconds*r.speed+r.phase)%(length*2),turn=travel>length;
 const u=turn?length*2-travel:travel;
 const q=sample(r.road,r.dir<0?r.end-u:r.start+u,turn?-r.dir:r.dir,r.offset);
 const dist=(q.x-p.x)**2+(q.z-p.z)**2;
 if(dist>(dt*r.speed+.00001)**2||p.distance<.64||!life.free(q.x,q.z,.24))return;
 const c=city.chunks.get(Math.floor(q.x/76)+','+Math.floor(q.z/76));
 if(!c||c.extras.some(e=>q.x>e.minX-.2&&q.x<e.maxX+.2&&q.z>e.minZ-.2&&q.z<e.maxZ+.2))return;
 if(life.drive&&!life.drive.pedestrianClear(q.x,q.z,.445))return;
 if(city.streetBikes){
  const {x,z}=q;
  if(!city.streetBikes.avoidWalker(q)||x!==q.x||z!==q.z)return;
 }
 if(placed.some(a=>(q.x-a.x)**2+(q.z-a.z)**2<gap))return;
 p.x=q.x;p.z=q.z;
}
