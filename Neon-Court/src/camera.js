const SIN = .49;
const COS = Math.sqrt(1 - SIN*SIN);
const TAN = Math.tan(43 * Math.PI / 360);

// Fit the player and basket inside the camera's safe area.
export function fitStreetFrame(out, player, hoop, ball, aspect, other = null) {
  const x = (player.x + hoop.x) * .5, z = (player.z + hoop.z) * .5;
  let distance = 10.2;
  const fit = (px, py, pz, radius) => {
    const depth = (py - .95)*SIN + (pz-z)*COS;
    const horizontal = (Math.abs(px-x) + radius) / (TAN * Math.max(.5,aspect) * .84);
    const vertical = (Math.abs((py-.95)*COS - (pz-z)*SIN) + radius) / (TAN * .84);
    distance = Math.max(distance, depth + radius + Math.max(horizontal,vertical));
  };
  fit(player.x,.95,player.z,1); fit(hoop.x,2.6,hoop.z,1.4);
  if (ball) fit(ball.x,ball.y,ball.z,.22);
  if (other) fit(other.x,.95,other.z,1);
  out.x=x; out.z=z; out.distance=distance;
  return out;
}

export function streetCameraPosition(out, frame) {
  return out.set(frame.x, .95 + frame.distance*SIN, frame.z + frame.distance*COS);
}

export function fitFullFrame(out, player, ball, hoops, aspect) {
  const sin=.57, cos=Math.sqrt(1-sin*sin), clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const x=player.x*.26 + clamp((ball.x-player.x)*.32,-5,5);
  const z=player.z*.12 + clamp((ball.z-player.z)*.25,-2,2);
  let distance=23.4;
  const fit=(px,py,pz,radius)=>{
    const depth=(py-.3)*sin+(pz-z)*cos;
    const horizontal=(Math.abs(px-x)+radius)/(TAN*Math.max(.5,aspect)*.86);
    const vertical=(Math.abs((py-.3)*cos-(pz-z)*sin)+radius)/(TAN*.86);
    distance=Math.max(distance,depth+radius+Math.max(horizontal,vertical));
  };
  fit(player.x,.95,player.z,1); fit(ball.x,ball.y,ball.z,.22);
  for (const hoop of hoops) if ((hoop.x-player.x)**2+(hoop.z-player.z)**2 < 64) fit(hoop.x,2.6,hoop.z,1.4);
  out.x=x; out.z=z; out.distance=distance; return out;
}

export function fullCameraPosition(out, frame) {
  return out.set(frame.x,.3+frame.distance*.57,frame.z+frame.distance*Math.sqrt(1-.57**2));
}
