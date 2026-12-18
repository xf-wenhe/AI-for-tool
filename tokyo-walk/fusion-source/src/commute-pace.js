// All lengths in game metres. Collision probes still run for every <=20ms
// simulation slice, on the same footprint as before. This is a speed envelope
// before the actual sweep, not a substitute for the sweep.
export const commuter={name:'自行车',radius:.348,cruise:6.7,rain:5.1,launch:3.5,drive:2.06,brake:7.3,coast:.83,turn:.77};
export function cyclePace(ride,p,walkers,rain,ramp,throttle,brake,dt) {
  const spec=ride.spec||commuter;
  let cap=ramp?2.05:rain?spec.rain:spec.cruise;
  if(!ramp&&walkers?.length){
    const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
    for(const q of walkers){
      const x=q.x-p.x,z=q.z-p.z,d2=x*x+z*z;
      if(d2>64)continue;
      const along=-x*sin-z*cos,across=Math.abs(x*cos-z*sin);
      // Passing a shop or leaving a crowd no longer pins the ride to a
      // stroll. Retain close personal space, even when turning hard.
      if(d2<1.65*1.65)cap=Math.min(cap,2.15);
      if(along<=0||across>1.43+Math.abs(ride.steer)*.55)continue;
      const t=Math.min(1,Math.max(0,(along-1.32)/6.38));
      cap=Math.min(cap,1.28+6.8*t*t*(3-2*t));
    }
  }
  const v=ride.speed,a=spec.launch-(spec.launch-spec.drive)*Math.min(1,v/4.25);
  const next=v+dt*(brake?-spec.brake:throttle>.06?a*throttle:-spec.coast);
  return Math.max(0,Math.min(cap,next));
}
export function cityPace(v,forward,dt,rain){
  if(forward<0)return Math.max(-4.1,v+dt*forward*3.03);
  const top=rain?10.7:12.2;
  const pull=6.15-2.7*Math.min(1,Math.max(0,v)/9);
  // No instant loss of speed if the player changes weather in motion.
  return v>top?Math.max(top,v-dt*3.2):Math.min(top,v+dt*forward*pull);
}
