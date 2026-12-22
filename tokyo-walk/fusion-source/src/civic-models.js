import * as T from 'three';
import {surfaces,civicOptics,coat,curved} from 'city/civic-atlas';
import {exhibits} from 'city/civic-catalogue';
import {measureTokyoDoor} from 'city/tokyo-buildings';
// Authored solids, not imported scans. All surfaces except one sign atlas collapse
// into two batches per visible chunk. Base meshes are shared, never disposed by chunks.
const stone=0xd2c5ad,white=0xe2e2d8,cream=0xede2c9,steel=0x788487,iron=0x303b40,blue=0x456478,glass=0x567581,
 sea=0x79999f,green=0x475f54,pine=0x5c7350,cedar=0x805338,bronze=0xae8657,silver=0xadafa9,
 copper=0x54796e,brick=0x914d3e,rust=0xb43824,ink=0x1c3036,paper=0xf1eacd;
const pair=[-1,1],PI=Math.PI,TAU=2*PI,edge=new T.Vector3(0,1,0);
const matte=new T.MeshStandardMaterial({vertexColors:true,roughness:.74});
const glazed=new T.MeshStandardMaterial({vertexColors:true,roughness:.30});
for(const material of [matte,glazed]){
 material.onBeforeCompile=shader=>{
  shader.uniforms.civicOptics={value:civicOptics()};
  shader.fragmentShader=('uniform sampler2D civicOptics;\n'+shader.fragmentShader)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     vec3 civic = texture2D(civicOptics,vMapUv).rgb;
     roughnessFactor = clamp(civic.g, .17, .97);`)
   .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
     metalnessFactor = civic.b;`)
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
     // Bump direct from the same packed sample, weighted by the projected
     // metre footprint. No perturbed silhouette or far-distance crawling.
     vec3 edgeX=dFdx(-vViewPosition);
     vec3 edgeY=dFdy(-vViewPosition);
     vec3 rx=cross(edgeY,normal),ry=cross(normal,edgeX);
     float det=dot(edgeX,rx)*faceDirection;
     float relief=(1.-smoothstep(.041,.19,max(length(edgeX),length(edgeY))))*.021;
     vec2 heightDelta=vec2(dFdx(civic.r),dFdy(civic.r));
     if(abs(det)>1e-11){
       vec3 grad=sign(det)*relief*(heightDelta.x*rx+heightDelta.y*ry);
       normal=normalize(abs(det)*normal-grad);
     }`);
 };
}
const base={
 box:new T.BoxGeometry(),round:new T.CylinderGeometry(1,1,1,20),
 oct:new T.CylinderGeometry(1,1,1,8),cap:new T.SphereGeometry(1,22,8,0,TAU,0,PI/2),
 globe:new T.SphereGeometry(1,20,12),spire:new T.CylinderGeometry(.15,1,1,12),
 raked:new T.CylinderGeometry(.8,1,1,22),inverted:new T.CylinderGeometry(1,.375,1,4,1,false,Math.PI/4),
 terrace:new T.CylinderGeometry(.7,1,1,4,1,false,Math.PI/4)
};
const cached=new Map();
function geometry(kind,color,tile){
 let k=kind+':'+color+':'+tile,g=cached.get(k);
 if(!g){
  g=coat(base[kind].clone(),tile);
  const rgb=new T.Color(color).lerp(new T.Color(0xf1f3f6),tile===4?.225:tile===5?.242:tile===2?.077:tile===3?.117:tile===6?.047:tile===7?.105:tile<0?0:.059),n=g.attributes.position.count,colors=new Float32Array(3*n);
  for(let i=0;i<n;i++)rgb.toArray(colors,3*i);
  g.setAttribute('color',new T.BufferAttribute(colors,3));cached.set(k,g);
 }
 return g;
}
let sign;
function plaque(parent,d,y,z){
 if(!sign){
  const c=document.createElement('canvas');c.width=2048;c.height=2048;
  const pen=c.getContext('2d');
  for(const g of exhibits){
   const x=g.index%4*512,q=Math.floor(g.index/4)*152;
   pen.fillStyle=g.lobby?'#163531':'#38332f';pen.fillRect(x,q,512,152);
   pen.strokeStyle='#beab79';pen.lineWidth=2;pen.strokeRect(x+8,q+8,496,136);
   pen.fillStyle='#d6bd89';pen.font='500 17px monospace';
   pen.fillText('TOKYO   /   '+String(g.index+1).padStart(2,'0')+'     '+g.area+'  ·  '+g.use,x+23,q+36,460);
   pen.fillStyle='#f5eed9';pen.font='600 34px sans-serif';pen.fillText(g.name,x+21,q+86,469);
   pen.fillStyle='#cedcd2';pen.font='19px sans-serif';pen.fillText(g.lobby?'建筑巡游  ·  模拟公共大厅':'建筑巡游  ·  外观展示',x+22,q+126,458);
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  sign=new T.MeshBasicMaterial({map:texture,toneMapped:false});
 }
 const geo=new T.PlaneGeometry(4.22,1.20),uv=geo.attributes.uv;
 for(let i=0;i<uv.count;i++)uv.setXY(i,(d.index%4*512+4+504*uv.getX(i))/2048,1-(Math.floor(d.index/4)*152+4+144*(1-uv.getY(i)))/2048);
 const mesh=new T.Mesh(geo,sign);mesh.position.set(0,y,z);mesh.userData.ownedGeometry=true;parent.add(mesh);
}
export function civicExterior(b,detail,permit){
 const d=b.civic,W=b.width,D=b.depth,X=W/2,Z=D/2,H=b.height,G=d.height,F=d.form;
 const group=new T.Group();group.name='civic-'+F;group.position.set(b.x,0,b.z);
 if(!matte.map){matte.map=glazed.map=surfaces();matte.needsUpdate=glazed.needsUpdate=true;}
 const socket=measureTokyoDoor(b),open=!!(d.lobby&&socket&&permit(b,socket));
 const old=['asakusa','jinja','gokoku','meiji','zojo','honkan','nezu','kabuki'].includes(F);
 const classic=['palace','station','brick','diet','science','clock','bank','nihon','taka','mitsukoshi','deco'].includes(F);
 const trim=old?F==='asakusa'||F==='jinja'?rust:cedar:classic?stone:steel;
 const surface=old?F==='meiji'||F==='jinja'?copper:iron:classic?cream:glass;
 function shape(kind,x,y,z,w,h,t,c){
  const broad=Math.max(w,t)>.61&&h>.55,face=w>1.12&&h>.7;
  const tile=kind==='globe'&&(c===pine||c===green)?7:
   c===brick&&broad?1:
   c===cedar&&broad?2:
   (c===blue||c===sea||c===glass)&&broad?(h>4&&w>4?5:4):
   c===iron&&w>2&&t>2?6:
   (c===stone||c===cream||c===white)&&face?0:
   (c===steel||c===silver||c===copper)&&broad?3:-1;

  const m=new T.Mesh(geometry(kind,c,tile),c===glass||c===sea||c===blue||c===copper?glazed:matte);
  m.scale.set(w,h,t);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;group.add(m);return m;
 }
 const box=(...p)=>shape('box',...p),col=(...p)=>shape('round',...p),oval=(...p)=>shape('globe',...p);
 function beam(a,b,size,c){
  const delta=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  const o=box((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,size,delta.length(),size,c);
  o.quaternion.setFromUnitVectors(edge,delta.normalize());return o;
 }
 function band(y,w=W,d=D,c=trim,t=.27,x=0,z=0){return box(x,y,z,w,t,d,c);}
 function crown(x,y,z,w,h,d,c,inv=false){return shape(inv?'inverted':'terrace',x,y+h*.5,z,w*.7071,h,d*.7071,c);}
 function cylinder(x,y,z,r,h,c){return col(x,y+h/2,z,r,h,r,c);}
 function strips(x,y,z,w,h,n,c=trim,r=.13){
  for(let j=0;j<=n;j++)box(x-w/2+w*j/n,y+h/2,z,r,h,r,c);
 }
 function wall(x,y,z,w,h,d,c=glass,n=3,fin=steel){
  box(x,y+h/2,z,w,h,d,c);
  for(let i=0;i<=n;i++)band(y+h*i/n,w+.12,d+.12,fin,i===n?.26:.15,x,z);
  if(detail&&h>3){
   for(const s of pair)strips(x,y,z+s*(d*.5+.075),w,h,Math.ceil(w/1.65),fin,.11);
  }
 }
 function screen(x,y,z,w,h,n,rows,c=blue,rim=stone){
  for(let i=0;i<rows;i++)for(let j=0;j<n;j++){
   const sx=x+w*((j+.5)/n-.5),sy=y+h*(i+.53)/rows;
   box(sx,sy,z,w/n*.55,h/rows*.66,.13,c);
   if(detail)box(sx,sy-h/rows*.335,z+.05,w/n*.67,.13,.23,rim);
  }
 }
 function arc(x,y,z,r,depth,c){
  shape('cap',x,y,z,r,r,depth,c);col(x,y-.15,z,r+.1,.32,depth+.1,cream);
  cylinder(x,y+r,z,.077,.78,bronze);
 }
 function roof(y,w,d,h,c=iron,x=0,z=0){
  if(old){
   const m=new T.Mesh(curved(w,d,h,c),matte);
   m.position.set(x,y,z);m.userData.ownedGeometry=true;m.castShadow=true;m.receiveShadow=true;group.add(m);
   const point=(px,v,s)=>{
    const u=Math.abs(px*2/w),q=Math.max(v,Math.max(0,u-.46)/.54);
    return [x+px,y+h*(1-q**.71+.25*(u*v)**2.9),z+s*v*d/2];
   };
   for(const s of pair){
    for(let j=-8;j<8;j++){
     const a=point(j*w/16,1,s),b=point((j+1)*w/16,1,s);
     const top=(a[1]+b[1])*.5,span=w/16;
     // The eave has a closed fascia, not a floating, single-sided silhouette.
     const xx=(a[0]+b[0])*.5,zz=z+s*(d/2-.126);
     box(xx,(top+y-.53)*.5,zz,span+.04,top-y+.53,.212,c);
     box(xx,y-.482,zz,span+.026,.124,.281,bronze);
     if(detail&&j%2===0){
      const peg=[xx,y-.504,zz-s*.345];
      beam(peg,[xx,top-.08,zz+s*.039],.113,cedar);
     }
     beam(a,b,.265,c);
     if(detail&&s>0){
      a[1]-=.152;b[1]-=.152;beam(a,b,.105,bronze);
     }
    }
    for(const k of pair){
     let previous=point(k*w*.23,0,s);
     for(let j=1;j<=6;j++){
      const next=point(k*w*(.23+.27*j/6),j/6,s);
      beam(previous,next,.236,c);previous=next;
     }
     if(detail){
      const pos=point(k*w/2,1,s);
      cylinder(...pos,.105,.473,bronze);
     }
    }
   }
   for(const s of pair){
    box(x+s*(w*.5-.14),y-.248,z,.26,.57,d,c);
    for(const k of pair){
     const follow=point(s*w*.5,1,k);
     beam([x+s*(w*.5-.25),y-.367,z+k*(d*.5-1.4)],follow,.247,bronze);
    }
   }
   box(x,y+h+.053,z,w*.49,.31,.36,c);
   for(const s of pair)box(x+s*w*.241,y+h+.22,z,.253,.45,.37,bronze);
   return;
  }

  const a=Math.atan2(2*h,d);
  for(const s of pair){
   const p=box(x,y+h*.5,z+s*d*.25,w,.22,Math.hypot(h,d/2),c);p.rotation.x=s*a;
   box(x,y,z+s*(d/2-.1),w+.11,.25,.35,c);
   if(detail)for(let i=0;i<=10;i++)beam([x+(i/10-.5)*w,y+h+.12,z],[x+(i/10-.5)*w,y+.11,z+s*d/2],.068,steel);
   beam([x+s*w*.5,y+h,z],[x+s*w*.5,y,z+d/2],.2,bronze);
   beam([x+s*w*.5,y+h,z],[x+s*w*.5,y,z-d/2],.2,bronze);
  }
  box(x,y+h+.1,z,w+.45,.32,.44,c);
 }
 function garden(y,w,z,c=pine){
  band(y,w,1.15,stone,.35,0,z);
  for(let i=0;i<Math.floor(w/2);i++){
   const x=-w/2+1+i*2,r=.72+.19*Math.sin(i*2.47);
   cylinder(x,y,z,.09,1.1,cedar);
   oval(x,y+1.32,z,r,r*.91,r,i%2===0?c:green);
  }
 }
 // Original front opening and city doorframe are the same dimensions; no fake portal.
 const pw=open?socket.width:1.64,ph=open?socket.height:2.49;
 box(0,.095,0,W,.17,D,stone);band(H-.08,W+.24,D+.24,trim,.22);
 box(0,H/2,-Z+.1,W,H,.19,trim);
 for(const s of pair){
  box(s*(X-.09),H*.5,0,.17,H,D,trim);
  box(s*(X+pw/2)/2,H*.5,Z-.11,X-pw/2,H,.19,old?cream:classic?stone:ink);
  box(s*(pw/2+.056),ph*.5,Z+.035,.112,ph,.14,trim);
  box(s*X,H*.5,0,.15,H*.69,D-.7,old?cream:blue);
  for(let i=0;i<6;i++){
   const z=(i/5-.5)*(D-.65);box(s*(X+.042),H*.5,z,.19,H,.22,trim);
  }
  if(detail)for(let i=0;i<3;i++){
   const x=s*(1.42+(X-2.1)*(i+.5)/3);
   box(x,1.48,Z+.008,(X-2.1)/3-.22,2.39,.089,old?stone:classic?blue:glass);
   box(x,1.46,Z+.09,.053,2.42,.069,trim);
   box(x,.395,Z+.097,(X-2.1)/3,.129,.32,stone);
  }
  for(let j=0;j<=3;j++){
   const x=s*(1.35+(X-1.55)*j/3);
   if(old||classic)cylinder(x,.15,Z+.12,.18,H-.12,trim);
   else box(x,H/2,Z+.123,.147,H,.24,silver);
   box(x,.28,Z+.13,.49,.42,.47,stone);
  }
 }
 box(0,(H+ph)/2,Z-.07,pw,H-ph,.15,trim);
 if(!open)box(0,ph/2,Z,pw,ph,.14,old?cedar:iron);
 box(0,2.72,Z+.17,W+.13,.16,.622,trim);
 box(0,3.95,Z+.34,W+.4,.245,old?1.62:1.03,surface);
 box(0,3.37,Z+(old?1.097:.29),4.35,1.28,.18,iron);
 plaque(group,d,3.37,Z+(old?1.212:.403));
 if(detail){
  // A portico, balcony or fascia should follow the construction family;
  // one neutral plaque remains a game convention shared by all exhibits.
  if(old){
   const ceremonial=['asakusa','zojo','meiji','jinja','gokoku'].includes(F);
   for(const s of pair){
    for(let j=0;j<3;j++){
     const x=s*(1.42+(X-2.1)*(j+.5)/3),u=(X-2.1)/3-.28;
     box(x,1.49,Z+.194,u,2.29,.07,ceremonial?cedar:stone);
     strips(x,.421,Z+.249,u,2.245,6,ceremonial?iron:cedar,.045);
     for(const yy of [.56,1.06,2.14,2.55])box(x,yy,Z+.289,u,.072,.073,ceremonial?bronze:cedar);
    }
    for(let k=0;k<4;k++){
     const xx=s*(1.35+(X-1.55)*k/3);
     box(xx,2.68,Z+.304,.37,.153,.489,bronze);
     box(xx,2.87,Z+.304,.64,.16,.618,trim);
     box(xx,3.07,Z+.34,.94,.147,.716,bronze);
     box(xx,3.27,Z+.35,1.19,.176,.79,trim);
     box(xx,3.46,Z+.41,1.44,.15,.86,bronze);
    }
    for(let j=0;j<20;j++){
     const x=s*(2.2+j*(X-2.35)/19);
     box(x,3.756,Z+.591,.087,.126,.978,trim).rotation.x=-.067;
    }
    if(ceremonial){
     cylinder(s*1.32,.19,Z+.29,.241,2.42,trim);
     cylinder(s*1.32,.16,Z+.29,.27,.14,bronze);
    }
   }
   if(ceremonial){
    for(let i=0;i<4;i++)box(0,.22+i*.182,Z+.24,1.44,.127,.244,cedar);
    strips(0,.67,Z+.153,1.438,1.76,8,bronze,.04);
   }
  }else if(classic){
   for(const s of pair){
    const c=F==='station'||F==='brick'?brick:stone;
    for(let j=0;j<3;j++){
     const x=s*(1.42+(X-2.1)*(j+.5)/3),u=(X-2.1)/3-.23;
     box(x,1.62,Z+.154,u,2.252,.163,blue);
     box(x,2.259,Z+.24,u,.125,.165,cream);
     box(x,1.334,Z+.27,.079,1.819,.161,bronze);
     box(x,.416,Z+.245,u+.068,.177,.367,c);
     box(x,2.748,Z+.267,u+.147,.243,.298,cream);
    }
    box(s*(X+2.31)/2,3.359,Z+.347,X-2.27,.864,.181,c);
    box(s*(X+2.31)/2,3.902,Z+.415,X-2.15,.119,.465,cream);
    for(let j=0;j<11;j++){
     const xx=s*(2.75+j*(X-3.1)/10);
     box(xx,3.674,Z+.462,.132,.154,.228,cream);
    }
    for(let k=0;k<=3;k++){
     const x=s*(1.35+(X-1.55)*k/3);
     box(x,1.559,Z+.28,.289,2.37,.302,c);
     box(x,2.624,Z+.317,.468,.133,.474,cream);
     box(x,.346,Z+.325,.477,.304,.468,stone);
    }
   }
  }else{
   const warm=['midtown','suntory','ginza','hills','harakado','ao','qfront'].includes(F);
   for(const s of pair){
    const u=(X-2.36)*.5,xc=s*(2.35+u);
    box(xc,3.33,Z+.316,u*2,.894,.195,warm?cedar:steel);
    for(let j=0;j<=15;j++){
     const x=s*(2.45+(X-2.59)*j/15);
     box(x,3.33,Z+.454,.098,.851,.135,warm?bronze:silver);
    }
    for(let k=0;k<3;k++){
     const x=s*(1.42+(X-2.1)*(k+.5)/3);
     box(x,2.29,Z+.112,(X-2.1)/3-.186,.069,.112,warm?bronze:steel);
     box(x,.466,Z+.22,(X-2.1)/3-.206,.064,.126,iron);
    }
   }
  }
 }
 // Five stylistic variations of the arrival pavement; keep the centre lane clear.
 const curb=old?stone:classic?bronze:silver;
 const run=Z+13.9;
 for(const s of pair){
  box(s*2.36,.098,run,.136,.021,13.89,curb);
  box(s*2.72,.097,run,.056,.018,13.89,curb);
  if(detail){
   for(let n=0;n<5;n++){
    const xx=s*(4.1+n*.98);
    box(xx,.082,run,.036,.018,14.63,steel);
   }
   for(let n=0;n<10;n++)box(s*5.82,.086,run-6.57+n*1.466,5.21,.017,.047,steel);
  }
 }

 const h=G-H;
 switch(F){
 case 'spire':case 'lattice':{
  const red=F==='lattice',n=red?4:6,rotate=red?PI/4:0;
  const levels=red?[[0,11],[.15,6],[.36,3.2],[.45,2.8],[.62,1.3],[.72,.75]]:[[0,8.2],[.22,5.6],[.43,3.7],[.56,3.4],[.69,2.35],[.78,1.6]];
  const knot=(k,j)=>[k[1]*Math.cos(j*TAU/n+rotate),H+k[0]*h,k[1]*Math.sin(j*TAU/n+rotate)];
  for(let i=0;i<levels.length-1;i++){
   const a=levels[i],b=levels[i+1],c=red?(i===2?white:rust):silver;
   for(let j=0;j<n;j++){
    beam(knot(a,j),knot(b,j),.55-i*.07,c);beam(knot(b,j),knot(b,j+1),.23,c);
    for(const dir of detail?[0,1]:[0])beam(knot(a,j+dir),knot(b,j+1-dir),.17,c);
   }
  }
  for(const [y,r] of red?[[.43,4.63],[.706,1.98]]:[[.55,5.06],[.703,3.35]]){
   const v=H+y*h;
   if(red)wall(0,v,0,2*r,2.47,2*r,blue,2,white);
   else{
    shape('raked',0,v+1.05,0,r,2.36,r,sea).rotation.x=PI;
    col(0,v+2.25,0,r+.19,.48,r+.19,white);
    col(0,v,0,r*.84,.37,r*.84,white);
   }
  }
  const t=levels.at(-1)[0];
  for(let i=0;i<7;i++)cylinder(0,H+(t+i*(1-t)/7)*h,0,.82-i*.098,h*(1-t)/7+.04,red&&i%2===0?rust:white);
  if(!red)cylinder(0,H,0,1.42,h*.76,white);
  break;
 }
 case 'portal':
  for(const s of pair)wall(s*7.1,H,0,7.53,h,D-1,glass,10,white);
  wall(0,G-5.7,0,9.3,4.17,D-1.8,sea,2,silver);band(G-.25,W,D,white);break;
 case 'big':
  for(const a of pair)for(const s of pair){
   const x=a*5.37,z=s*4.8;
   box(x,H+3,z,4.2,6,3.91,steel);crown(x,H+5.95,z,10.49,h-6.4,9.21,silver,true);
   box(x,G-.25,z,10.59,.45,9.25,iron);
   for(const k of pair)beam([x+k*1.98,H+6,z+s*1.8],[x+k*5.26,G-.48,z+s*4.61],.23,white);
   for(let j=1;j<=3;j++){const v=j/4;box(x,H+6+v*(h-6.42),z+s*(1.78+v*2.85),3.84+6.59*v,.13,.16,steel);}
  }break;
 case 'globe':
  wall(0,H,-2.4,W,h,D-5,white,4,silver);
  for(let i=-6;i<=6;i++){
   const a=i*.19;box(6.3*Math.sin(a)+1,H+5.92,Z-4.1+4.16*Math.cos(a),1.21,11.76,.31,sea).rotation.y=a;
  }
  oval(1,H+6.66,Z-.81,3.12,3.12,3.12,blue);
  for(let j=0;j<4;j++)oval(.24+j*.71,H+7.15-Math.sin(j),Z+2.1,.52,.72,.2,copper);
  band(G,W+1,D+1,white);break;
 case 'ship':
  for(let j=0;j<16;j++){
   const x=(j-7.5)/8,z=Z*(1-x*x)*.9;
   box(x*X,H+h*.475,0,W/16,h*.95,z*2,glass);
   for(const s of pair)beam([x*X,H,s*z],[x*X,G,s*z*1.06],.216,silver);
   box(x*X,G-.29,0,W/16+.06,.84,z*2+.54,white);
  }
  band(H+3,W,.47,silver,.36,0,Z*.87);break;
 case 'station':case 'brick':{
  wall(0,H,0,W,h*.67,D,brick,2,cream);
  screen(0,H,Z+.09,W,h*.65,12,2,ink,white);roof(H+h*.68,W+.19,D,.19*h,iron);
  for(const s of pair){
   const x=s*(X-2.84);
   box(x,H+h*.37,Z-1.92,5.43,h*.74,4,brick);
   screen(x,H,Z+.17,4.9,h*.69,3,2,blue,cream);
   if(F==='station'){arc(x,G-2.39,Z-2.54,2.39,2.39,iron);if(detail){for(const side of pair){box(x+side*2.43,H+h*.36,Z+.385,.368,h*.734,.424,stone);for(let j=0;j<4;j++)box(x+side*2.43,H+1+j*1.8,Z+.63,.394,.168,.151,cream);}box(x,G-2.83,Z+.456,5.43,.312,.559,cream);}}
   else crown(x,G-2.48,Z-2.36,5.75,2.15,5.45,iron);
  }
  if(F==='station'){roof(G-3.4,5.53,6,1.69,iron,0,Z-2.7);for(const s of pair)cylinder(s*2.44,H,Z+.31,.22,7.46,cream);box(0,G-3.73,Z+.414,5.4,.27,.528,stone);}
  else for(const x of [-6,-3,5])box(x,G-1.55,-2,.84,2.88,.96,brick);
  break;
 }
 case 'diet':case 'palace':case 'bank':case 'nihon':case 'taka':case 'mitsukoshi':case 'deco':case 'clock':{
  const y=H+h*({diet:.45,palace:.66,bank:.65,nihon:.78,taka:.95,mitsukoshi:.88,deco:.76,clock:.57}[F]);
  box(0,H+(y-H)*.5,0,W,y-H,D,classic?cream:stone);
  screen(0,H,Z+.03,W-.2,y-H,F==='taka'?12:10,F==='mitsukoshi'||F==='nihon'?4:3,blue,F==='taka'?brick:stone);
  band(y,W+.57,D+.54,stone,.47);
  for(let k=0;k<7;k++){
   const x=(k-3)*(F==='deco'?.81:1.24);
   if(F!=='mitsukoshi')cylinder(x,H,Z+.36,.19,y-H+.06,F==='deco'?bronze:white);
   else box(x,y-3.76,Z+.42,.31,7.5,.54,bronze);
  }
  if(F==='diet'){
   box(0,y+1.44,0,7.8,2.96,7.8,stone);
   for(let i=0;i<7;i++)band(y+3.42+i*.902,7.1-i*.74,7.1-i*.74,stone,.94);
  }else if(F==='palace'||F==='bank'){
   crown(0,y,0,W+.4,2.1,D+.4,copper);
   if(F==='bank')arc(0,y+1.3,Z-2.65,2.45,2.3,copper);
   for(const s of pair){
    const x=s*(X-2.53);box(x,H+(y-H)*.53,Z-.92,4.8,(y-H)*1.06,3.12,stone);
    screen(x,H+.22,Z+.73,4.57,y-H,3,2);
    if(F==='palace')arc(x,y+1.1,Z-1.36,2.27,2.11,copper);
   }
  }else if(F==='clock'){
   const x=-X+2.65,z=Z-1.74;
   cylinder(x,H,z,2.52,G-H-2.42,stone);arc(x,G-2.33,z,2.5,2.55,green);
   for(const a of [0,-PI*.5]){
    const point=(ox,oy,depth)=>[x+Math.cos(a)*ox+Math.sin(a)*depth,G-4.28+oy,z-Math.sin(a)*ox+Math.cos(a)*depth];
    const disc=col(...point(0,0,2.53),1.46,.18,1.46,paper);
    disc.rotation.order='YXZ';disc.rotation.y=a;disc.rotation.x=PI*.5;
    beam(point(0,0,2.66),point(-.69,.43,2.66),.09,ink);beam(point(0,0,2.66),point(.32,1.12,2.66),.08,ink);
    if(detail)for(let j=0;j<12;j++)box(...point(1.24*Math.cos(j*PI/6),1.24*Math.sin(j*PI/6),2.68),.11,.11,.11,iron);
   }
  }else if(F==='nihon'){
   wall(0,y,0,8.6,G-y,7.76,stone,3,cream);band(G,9.12,8.26,bronze);
  }else if(F==='deco'){
   box(4,y+.91,0,6.42,1.82,6.91,cream);garden(y,W-2,Z-1.25);
  }else if(F==='taka')band(G,W-.46,D-.25,bronze,.54);
  else wall(0,y,0,W-4,G-y,D-4,glass,1,white);
  break;
 }
 case 'asakusa':case 'jinja':case 'meiji':case 'gokoku':case 'zojo':case 'honkan':case 'nezu':case 'kabuki':{
  const red=F==='asakusa'||F==='jinja',high=F==='honkan'||F==='kabuki',simple=F==='nezu',tall=F==='kabuki';
  const eave=tall?10:G-(simple?3.17:h*.38),a=high?white:red?rust:cedar;
  if(tall)wall(0,H,-4.79,W*.76,h,D*.45,glass,8,silver);
  box(0,(H+eave)/2,0,W-2,eave-H,D-2,high?cream:F==='meiji'?stone:cedar);
  if(high)screen(0,H,Z-.87,W-3,eave-H,F==='honkan'?10:7,2,ink,stone);
  else strips(0,H,Z-.86,W-2,eave-H,simple?32:17,iron,simple?.085:.12);
  const pillars=F==='jinja'?4:F==='zojo'?8:6;
  for(let i=0;i<=pillars;i++)cylinder((i/pillars-.5)*(W-1.86),H,Z-.37,.226,eave-H,a);
  band(eave-.48,W+.51,D+.32,a,.43);
  const raised=red||F==='gokoku'||F==='zojo'||tall;
  if(raised){
   const y=H+(eave-H)*.4;
   crown(0,y,0,W+.54,.96,D+.38,iron);
   band(y,W+.43,D+.33,bronze,.13);
  }
  roof(eave,W+.88,D+.72,tall?3.9:G-eave,F==='meiji'||simple?copper:iron);
  if(detail){
   for(const side of pair){
    for(let k=0;k<=4;k++){
     const x=side*(.8+k*(X-2)/4),baseRed=F==='asakusa'||F==='jinja';
     const y=H+(eave-H)*.55;
     if(!high){
      box(x,y,Z-.74,.125,eave-H-.52,.179,baseRed?rust:bronze);
      box(x,eave-.62,Z-.51,.39,.487,.594,bronze);
      box(x,eave-.41,Z-.33,.653,.152,.784,a);
      box(x,eave-.221,Z-.297,.879,.177,.874,bronze);
     }
    }
    if(raised&&!high){
     const y=H+(eave-H)*.4;
     for(let j=0;j<21;j++)box(side*(.25+(X-.66)*j/20),y+.418,Z+.192,.084,.773,.082,red?rust:bronze);
     box(side*X*.5,y+.788,Z+.217,W*.5,.127,.118,trim);
     box(side*X*.5,y+.449,Z+.217,W*.5,.104,.11,trim);
    }
   }
  }
  if(raised&&!high)roof(H+(eave-H)*.39,W+1,D+1.19,1.57,iron);

  if(tall||F==='jinja'||F==='gokoku'){
   const depth=tall?4.6:3.67;
   roof(eave-1.13,tall?8.4:6.08,depth,1.51,iron,0,Z-1);
   for(const s of pair)cylinder(s*(tall?3.5:2.21),H,Z+.35,.16,eave-H-1.12,red?rust:bronze);
  }
  if(F==='meiji')for(const s of pair)for(const i of pair)beam([s*(X-.75),G-1.42,i*1.48],[s*(X-.75),G+1.01,-i],.19,bronze);
  if(F==='zojo')box(0,eave-1.88,Z-.1,1.87,2.7,.24,bronze);
  if(F==='asakusa')for(const s of pair){const x=s*2.634,y=eave-1.87;oval(x,y,Z+.54,.917,1.34,.876,rust);for(let j=-4;j<=4;j++)cylinder(x,y+j*.259,Z+.54,Math.sqrt(1-(j*.259/1.34)**2)*.928,.039,iron);for(const k of pair)cylinder(x,y+1.285*k,Z+.54,.455,.12,bronze);}
  if(F==='honkan')roof(eave+.95,7.3,D+1.3,G-eave-.71,iron);
  break;
 }
 case 'science':
  wall(0,H,0,W,h*.72,D,stone,3,cream);screen(0,H,Z+.14,W-1,h*.72,10,3);
  wall(0,H,Z-2.6,6.14,h*.89,5.92,brick,3,stone);arc(0,G-2.23,Z-2.7,2.32,2.31,green);break;
 case 'corbusier':
  for(let i=-3;i<=3;i++)cylinder(i*3,H,Z-.73,.21,1.37,stone);
  box(0,H+1.04+h*.42,0,W+.32,h*.84,D+.32,steel);
  for(let i=0;i<10;i++)for(let j=0;j<3;j++)box((i-4.5)*W/10,H+1.03+(j+.5)*h*.28,Z+.24,W/10-.046,h*.28-.055,.18,(i*j)%3?steel:0x8a9390);
  crown(0,G,0,5.4,1.38,5.4,glass);break;
 case 'redsteps':
  for(let i=0;i<3;i++){
   const x=(i-1)*W*.32,z=1-i*1.36,r=h*(1-.17*i);
   wall(x,H,z,W*.335,r,D*.7,brick,2,brick);screen(x,H+.18,z+D*.35+.096,W*.313,r-.31,4,2,ink,bronze);
  }
  oval(5,H+1.62,Z-.54,1.52,1.52,1.52,silver);break;
 case 'forest':
  wall(0,H,-1.7,W,h,D-3.4,cream,2,white);wall(-1.9,H,Z-2.27,W*.64,h*.76,3.2,glass,1,iron);
  garden(H+.33,W-3,Z+.03);band(G,W+.33,D-.6,cream);break;
 case 'stilts':
  for(const x of pair)for(const z of pair)box(x*6.9,H+h*.267,z*4.67,2.97,h*.55,3.23,steel);
  box(0,H+h*.654,0,W,h*.35,D,white);band(G-h*.175,W+.32,D+.23,ink,.51);
  crown(0,G-h*.15,0,W+.28,h*.15,D+.32,silver);
  for(const s of pair)beam([s*9.2,H,Z-1],[s*2.83,H+h*.53,Z-1],.85,silver);
  screen(0,H+h*.537,Z+.04,16,h*.18,8,1,glass,steel);break;
 case 'facets':
  for(const s of pair){
   const x=s*5;box(x,H+h/2,0,9.63,h,D,silver);
   for(let i=0;i<3;i++)box(x+(i-1)*3.1,H+h/2,Z-.46,3.66,h,.38,i===1?white:silver).rotation.y=s*(i%2?.53:-.46);
   beam([s*4.2,H,Z+.24],[s*.21,G,Z+.24],.52,ink);
  }
  break;
 case 'wave':
  wall(0,H,-2.3,W,h,D-4.6,stone,3,white);
  for(let j=0;j<22;j++){
   const x=(j-10.5)*W/22,z=Z-2.39+Math.sin(x*.43)*1.66;
   const p=box(x,H+h*.5,z,1.47,h,.22,j%2?sea:glass);p.rotation.y=-.63*Math.cos(x*.43);
   box(x,H+h*.5,z+.21,.075,h,.11,white);
   for(let n=0;n<4;n++)box(x,H+h*(n+1)/4,z+.16,1.57,.14,.19,silver).rotation.y=p.rotation.y;
  }
  shape('raked',0,H+2.69,Z-.41,3.08,5.35,3.08,blue);band(G+.1,W+.8,D,white);break;
 case 'photo':
  wall(0,H,0,W,h,D,stone,3,cream);
  for(let j=-1;j<=1;j++){
   box(j*4.9,H+h*.5,Z+.1,4.01,h*.8,.2,ink);
   box(j*4.9,H+h*.5,Z+.24,3.68,h*.75,.17,[silver,steel,blue][j+1]);
   if(detail)for(let i=0;i<6;i++)box(j*4.9+(i-2.5)*.53,H+h*.39,Z+.37,.48,1.91+1.67*Math.cos(i+j),.1,i%2?paper:glass);
  }break;
 case 'arts':case 'modern':case 'midtown':case 'ginza':case 'asahi':case 'hills':case 'qfront':{
  const roofGarden=F==='ginza'||F==='hills',w=F==='qfront'?W*.84:W;
  const rows={arts:3,modern:3,midtown:4,ginza:6,asahi:5,hills:3,qfront:4}[F];
  const c=F==='arts'?brick:F==='midtown'?bronze:F==='hills'?silver:cream;
  for(let i=0;i<rows;i++){
   const shift=F==='modern'?(i%2?1:-1)*1.51:F==='arts'?i*.33:0;
   const z=F==='arts'?-i*.92:F==='hills'?-.57:0;
   const y=H+i*h/rows;
   box(shift,y+h/rows*.5,z,w-Math.abs(shift)*2,h/rows,D+z*2,glass);
   const rail=band(y,w+.4,D+.26,c,F==='ginza'?.81:.42,0,z);
   if(F==='hills')rail.rotation.z=.048;
  }
  band(G,w+.35,D+.17,c);
  if(roofGarden)garden(G+.1,W-2,Z-1);
  if(F==='midtown')strips(0,H,Z+.22,W-.54,h,26,bronze,.31);
  if(F==='arts')box(-5.96,H+h*.52,1.91,6,h*.94,12.06,brick);
  if(F==='asahi')for(const s of pair)wall(s*8.4,H,Z-2.36,5.9,h,4.92,silver,4,white);
  if(F==='qfront'){
   box(0,H+h*.55,Z+.12,W-.18,h*.8,.71,ink);
   for(let j=0;j<13;j++){
    const x=(j-6)*1.46;box(x,H+h*.55,Z+.56,1.41,h*.76,.25,j%3?blue:sea);
    box(x,H+h*.57+Math.sin(j*.61)*2.56,Z+.76,1.41,1.14,.1,j%2?cream:bronze);
   }
  }
  break;
 }
 case 'mori':
  col(0,H+h*.5,0,X-.42,h,Z-.42,glass);
  for(let i=0;i<=16;i++)col(0,H+h*i/16,0,X,.31,Z,silver);
  for(let i=0;i<20;i++){
   const a=i*TAU/20;box(Math.sin(a)*X,H+h*.5,Math.cos(a)*Z,.34,h,.34,i%3===0?white:steel);
  }
  col(0,G+.58,0,X-1,1.14,Z-1,iron);break;
 case 'suntory':
  wall(0,H,-4.06,W,h,D-8.12,brick,2,cedar);
  col(0,H+h*.46,1.6,X-1,h*.92,Z-1.3,cedar);
  for(let i=0;i<17;i++){
   const a=(i/16-.5)*PI;box((X-.94)*Math.sin(a),H+h*.46,1.59+(Z-1.26)*Math.cos(a),.185,h*.91,.21,bronze);
  }break;
 case 'theatre':
  wall(-4.63,H,0,12.37,h,D,stone,4,silver);wall(4,H,0,13.87,4.3,D,blue,1,white);
  for(let i=0;i<12;i++){
   const x=i*1.1-2.8,v=h*(1-i/17);
   box(x,H+v*.5,Z-1.26,1.16,v,2.67,glass);
   box(x,H+v*.5,Z+.14,.175,v,.21,silver);
  }
  for(const z of pair)beam([-3.34,G+.47,z*Z],[10.41,H+4.93,z*Z],.68,white);break;
 case 'scramble':
  wall(0,H,0,W,h-3.21,D,glass,14,steel);
  strips(0,H,Z+.16,W-.19,h-3.12,19,white,.108);
  for(let j=0;j<16;j++)box((j-7.5)*W/16,G-3.42+1.52*j/16,Z,W/16,3.52,.38,silver);
  band(G-.36,W*.85,D*.87,steel);break;
 case 'round':
  wall(0,H,-3.61,W,h*.72,D-7.22,silver,6,white);
  cylinder(-1.42,H,3.36,5.41,h,white);
  for(let i=0;i<6;i++)cylinder(-1.42,H+i*h/7,3.36,5.46,.115,steel);
  for(let j=-1;j<=1;j++)box(-1.42+1.29*j,G-2.1,8.83-.138*Math.abs(j),.84,1.66,.22,j===0?rust:bronze);
  break;
 case 'mirror':
  wall(0,H,0,W,h,D,cream,3,white);
  for(let j=0;j<12;j++){
   const a=TAU*j/12;
   box(Math.cos(a)*5.14,H+h*.51+Math.sin(a)*4.26,Z+.15,3.53,2.58,1.16,[glass,steel,silver,blue][j%4]).rotation.set(.23*Math.cos(a),.3*Math.sin(a),a);
  }
  garden(G,W-2,Z-2.4);break;
 case 'harakado':
  for(let i=0;i<5;i++){
   const w=W-i*2.68,x=(W-w)*.5,y=H+h*i/5;
   wall(x,y,0,w,h/5,D,sea,1,white);
   const z=Z-i*1.58;
   for(let j=0;j<3;j++)oval(-X+i*2.68+1.16,y+h/5+.4,z-j*2.53,1.15,.85,1.07,j%2?green:pine);
  }
  garden(G,W*.57,-3.4);break;
 case 'ao':
  wall(0,H,0,W,h*.21,D,silver,2,white);
  for(let i=0;i<9;i++){
   const v=h*(1-i*.041);
   wall((i-4)*1.44,H+h*.2,-1.4,1.45,v-h*.2,D-.95,blue,5,steel);
  }
  beam([-6.48,G,Z-1],[6.48,G-h*.35,Z-1],.48,white);break;
 case 'yoyogi':
  for(const s of pair){
   cylinder(s*(X-1.63),H,0,.59,h,silver);
   for(let j=0;j<20;j++){
    const x=(j-9.5)/10,r=W/2*x,curve=H+h*(.52+.36*x*x),z=(Z-.26)*Math.sqrt(1-x*x);
    const top=box(r,(curve+H+1.68)*.5,s*z*.5,W/20+.21,.63,Math.hypot(z,curve-H-1.68),steel);
    top.rotation.x=s*Math.atan2(curve-H-1.68,z);
    beam([r,curve+.36,0],[r,H+1.89,s*z],.114,white);
   }
  }break;
 case 'national':case 'dome':{
  const levels=F==='national'?4:2;
  for(let i=0;i<levels;i++){
   const y=H+i*2.62;
   col(0,y+1.31,0,X-1.11,2.62,Z-1,ink);
   col(0,y+2.54,0,X,.33,Z,white);
   for(let j=0;j<(detail?34:18);j++){
    const a=j*TAU/(detail?34:18);
    box((X-.89)*Math.cos(a),y+1.31,(Z-.89)*Math.sin(a),.21,2.54,.21,F==='national'?bronze:silver);
    if(F==='national'&&j%3===0)oval((X-.47)*Math.cos(a),y+2.78,(Z-.47)*Math.sin(a),.83,.53,.82,pine);
   }
  }
  if(F==='dome'){
   shape('cap',0,H+5.21,0,X,G-H-5.21,Z,white);
   for(let j=0;j<12;j++){
    const a=j*TAU/12;
    for(let i=0;i<6;i++){
     const pt=t=>[(X+.04)*Math.cos(a)*Math.cos(t),H+5.25+(G-H-5.21)*Math.sin(t),(Z+.04)*Math.sin(a)*Math.cos(t)];
     beam(pt(PI*i/12),pt(PI*(i+1)/12),.076,silver);
    }
   }
  }else col(0,G-2.18,0,X-.6,.62,Z-.6,stone);
  break;
 }
 default:throw new Error('Unknown exhibit: '+F);
 }
 // Four-sided forecourt in the original tile, not a second scene or skybox.
 const f=Z+13.9;
 box(0,.025,f,16,.069,14,0xbeb9aa);
 box(0,.069,f,4.27,.022,14,0xd1ccba);
 for(const s of pair)box(4.28*s,.071,f,.114,.035,14,stone);
 for(let j=0;j<5;j++)box(0,.073,f-5.4+j*2.7,15.96,.018,.06,silver);
 return group;
}

