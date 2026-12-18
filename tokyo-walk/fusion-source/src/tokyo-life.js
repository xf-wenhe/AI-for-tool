import * as THREE from 'three';
import { createCar } from 'city/props';
import {waitHere,windowShop,settleWait} from 'city/pavement-routine';

const TAU=Math.PI*2;
const hash=(a,b)=>(Math.imul(a+991,73856093)^Math.imul(b+135,19349663))>>>0;
const closedRoute=(points,width)=>{
  const lengths=[0];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];lengths.push(lengths.at(-1)+Math.hypot(b[0]-a[0],b[1]-a[1]));
  }
  return {points,lengths,length:lengths.at(-1),width};
};
function sample(route,dist,dir,offset){
  const p=route.points,l=route.lengths;
  let k=1;while(k+1<p.length&&dist>l[k])++k;
  const a=p[k-1],b=p[k],len=l[k]-l[k-1]||1,dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const x=a[0]+dx*(dist-l[k-1])-dz*offset,z=a[1]+dz*(dist-l[k-1])+dx*offset;
  return {x,z,yaw:Math.atan2(dx*dir,dz*dir)};
}
export function silhouette(style,lod=0) {
  let caseSpan;
  // Cross-sections in metres from the soles: hem, waist, shoulders, collar,
  // mandible, brow and crown. Welded rings give smooth highlights in motion.
  const pos=[],color=[],joint=[],indices=[],shade=new THREE.Color();
  const suits=[0x202b3a,0xae8c6d,0x52585b,0x5f5b4e,0x8f3a31,0x273530];
  const coats=[0x33435c,0xd6c09c,0xdddcd4,0x837967,0xb35647,0x3f5950];
  const pants=[0x242731,0x3c3334,0x343f53,0x302f2f,0x3b404b,0x958875];
  const hair=[0x211c1d,0x34211f,0x191819,0x453632,0x1e141b,0x211d1a][style];
  const skin=[0xd09b79,0xf0c1a0,0xc89074,0xc39777,0xd9ad8d,0xd9a085][style];
  function section(rows,mat,bone=0,n=9,ends=3) {
    n=Math.max(4,Math.round(n*(lod===2?.53:lod===1?.73:1)));
    if(lod===0&&rows.some(r=>r[1]>.046))n=Math.max(n,bone===0?10:9);
    if(lod===2&&rows.length>=6)rows=rows.filter((_,i)=>i===0||i===rows.length-1||i%2===0);
    const start=pos.length/3;
    for(let i=0;i<rows.length;i++){
      const [y,rx,rz,x=0,z=0,tone=mat]=rows[i];
      for(let j=0;j<n;j++){
        const f=TAU*j/n,c=shade.set(tone);
        c.multiplyScalar(.86+.14*Math.cos(f-.43)+.04*Math.sin(i*1.6+j*.61));
        pos.push(x+rx*Math.sin(f),y,z+rz*Math.cos(f));color.push(c.r,c.g,c.b);joint.push(bone);
        if(i){
          const a=start+n*(i-1)+j,b=start+n*(i-1)+(j+1)%n;
          indices.push(a,b,a+n,b,b+n,a+n);
        }
      }
    }
    const last=start+n*(rows.length-1);

    const hard=lod===0&&rows.some(r=>r[1]>.026);
    function cap(ring){
      if(!hard)return ring;
      const id=joint.length;
      for(let k=ring;k<ring+n;k++){
        pos.push(pos[k*3],pos[k*3+1],pos[k*3+2]);color.push(color[k*3],color[k*3+1],color[k*3+2]);joint.push(bone);
      }
      return id;
    }
    const a=(ends&1)?cap(start):-1,b=(ends&2)?cap(last):-1;
    for(let j=1;j<n-1;j++){
      if(a>=0)indices.push(a,a+j+1,a+j);
      if(b>=0)indices.push(b,b+j,b+j+1);
    }
  }
  for(const side of [-1,1]){
    const x=.088*side;
    if(lod===0){(function shoe(){
  const upper=style%2?0x49372e:style===4?0x544d4c:0x29262a;
  const sole=style===4||style===5?0xb6aa95:0x241e1e;
  section([[.006,.058,.126,x,.045],[.017,.065,.142,x,.045],[.031,.065,.142,x,.045]],sole,side,11);
  section([[.03,.064,.14,x,.045],[.052,.065,.139,x,.045],
    [.07,.06,.126,x,.041],[.081,.057,.086,x,.014],[.106,.054,.072,x,.001],[.126,.052,.06,x]],upper,side,11,1);
})();}else{
section([[.008,.057,.131,x,.047],[.032,.067,.143,x,.045],[.086,.064,.122,x,.037],[.123,.053,.065,x]],style%2?0x3b2b22:0x272526,side,7);
    }
  if(lod===0){(function trouser(){
  const taper=[.94,.87,1.02,.89,.97,.99][style];
  section([
    [.096,.059,.075,x,.003],[.139,.066,.079,x,.003],
    [.163,.055*taper,.061,x,-.004],[.189,.061*taper,.066,x,-.002],[.315,.067*taper,.077,x,-.006],
    [.437,.063*taper,.067,x,.0005],[.483,.068*taper,.077,x,.006],
    [.531,.067*taper,.074,x,.001],[.707,.078*taper,.086,x,-.003],
    [.831,.075,.085,x*.91],[.937,.064,.068,x*.82]
  ],pants[style],side,8,1);
})();}else{
section([[.095,.069,.078,x,0,pants[style]],[.145,.077,.082,x],[.36,.066,.074,x],[.47,.071,.085,x,.005],[.51,.069,.079,x,.002],[.75,.080,.093,x],[.84,.076,.087,x*.93],[.937,.068,.072,x*.83]],pants[style],side,7);
    }
  if(lod===0){(function hand(){
  const hx=side*.236;
  // Fingertips are separate, curled inward along the satchel handle.
  // The upper palm and thumb retain the existing umbrella contact zone.
  const grasp=side<0&&(style===1||style===3||style===4);
  for(let f=0;f<4;f++){
    const z=.017+.0187*f,r=[.0087,.0097,.0099,.0093][f];
    const y=grasp?[.872,.866,.864,.868][f]:[.849,.831,.826,.835][f];
    const tip=hx-side*(grasp?.022:.023-.004*f);
    section([[y,.005,.005,tip,z+.0015],
      [y+.009,.0091,r,tip+.006*side,z],...(grasp?[]:[[.883,.011,r+.0006,hx+.0008*side,z]]),
      [.898,.011,r+.0008,hx+.0008*side,z]],skin,side*2,5,1);
  }

  section([[.878,.0125,.031,hx-.002*side,.046],[.895,.019,.041,hx,.044],
    [.90,.023,.046,hx,.045],[.93,.026,.043,hx,.044],
    [.968,.024,.029,hx,.037],[.99,.028,.032,hx,.035]],skin,side*2,7,1);
  section([[.895,.006,.009,hx-.014*side,.092],[.906,.011,.012,hx-.016*side,.092],
    [.928,.014,.017,hx-.015*side,.079],[.949,.013,.013,hx-.013*side,.065]],skin,side*2,6);
})();}else{
section([[.875,.03,.038,side*.237,.047],[.905,.039,.046,side*.24,.046],[.99,.033,.034,side*.233,.034]],skin,side*2,6);
    }
  if(lod===0){(function sleeve(){
  const bulk=[.93,.866,.95,.84,1.025,1.013][style];
  section([
    [.956,.045,.049,side*.235,.035],[1.062,.052*bulk,.055,side*.234,.009],
    [1.123,.055*bulk,.061,side*.228,-.02],[1.155,.058*bulk,.064,side*.227,-.029],
    [1.185,.052*bulk,.058,side*.225,-.025],[1.203,.058*bulk,.064,side*.225,-.024],[1.313,.066*bulk,.073,side*.212,-.006],
    [1.345,.065*bulk,.072,side*.198,.001],[1.391,.056*bulk,.063,side*.181,.002],
    [1.416,.03,.038,side*.16,.003]],suits[style],side*2,8);
})();}else{
section([[.956,.047,.051,side*.235,.035],[1.07,.052,.057,side*.228,.015],[1.16,.059,.062,side*.227,-.028],[1.19,.055,.061,side*.226,-.034],[1.35,.063,.069,side*.208,-.011],[1.405,.06,.067,side*.185],[1.438,.043,.051,side*.16]],suits[style],side*2,8);}
  
  }
  const width=style%2?.165:.185;
  if(lod===0){(function tailor(){
  // Garment block: high buttoned jacket, belted wrap, zip shell, wool trench,
  // short hooded sweatshirt and hiking parka. Every panel uses the same fitted
  // surface so neckties, hems and zips follow the existing gait deformation.
  const wool=style===0||style===1||style===3,pack=style===2||style===5;
  const trim=[0x263449,0x8a6648,0x737778,0x534b41,0x863d35,0x30413a][style];
  const piping=[0x566782,0xe5cfae,0xdad7cd,0xb8a591,0xc9806e,0x6e8374][style];
  const mid=[0x3c4d67,0xb59373,0xc7c9c7,0x706756,0xb95649,0x3b524a][style];
  const hem=[.825,.745,.866,.756,.877,.846][style];
  const extra=[0,.01,.006,.005,.012,.01][style];
  const waist=width-(wool?.019:.004);
  const jersey=style===4;
  const rows=[
    [hem-.012,width+(jersey?.002:.026),jersey?.132:.145,.73],
    [hem+.007,width+(jersey?.003:.026),jersey?.132:.145,.9],
    [hem+(jersey?.036:.062),width+(jersey?.001:.018),jersey?.13:.14,.96],
    [jersey?.957:.943,width+.008,.134,.94],[.997,width+.002,.126,.98],
    [1.075,waist,.113+extra,1],
    [1.156,width-.008,.12+extra,.96],
    [1.238,width-.001,.13+extra,1],
    [1.339,width+.011,.129+extra,1],
    [1.377,width+.004,.113+extra,.96],
    [1.417,width-.026,.093,.94],
    [1.448,.084,.073,.82],
    [1.452,.064,.061,.71]
  ];
  const vertex=(x,y,z,tone,gain=1,b=0)=>{
    const id=joint.length;shade.set(tone).multiplyScalar(gain);
    pos.push(x,y,z);color.push(shade.r,shade.g,shade.b);joint.push(b);return id;
  };
  const join=(start,n,i,j,k)=>{
    const a=start+(i-1)*n+j,b=start+(i-1)*n+k;
    indices.push(a,b,a+n,b,b+n,a+n);
  };
  const start=joint.length,n=16;
  for(let i=0;i<rows.length;i++){
    const [y,rx,rz,light]=rows[i],low=1-i/rows.length;
    for(let j=0;j<n;j++){
      const a=j*TAU/n,front=Math.cos(a);
      const wave=i<2?0:(.003*low+.002)*Math.sin(7*a+.22*i+style);
      const x=(rx+wave)*Math.sin(a),z=(rz+wave)*front;
      const seam=(j===4||j===12)?.77:1;
      const gain=light*(.91+.07*front+.085*Math.cos(a*7+.3*i))*seam;
      vertex(x,y+(i<2?0:low*.004*Math.sin(a*4+style)),z,i===0?trim:i===2&&!wool?mid:coats[style],gain);
      if(i)join(start,n,i,j,(j+1)%n);
    }
  }
  // Open hem. The legs emerge through the coat, not a solid end cap.
  // Drape each flat pattern over the current chest profile with a centre fold.
  function front(x,y){
    let i=1;
    while(i<rows.length-1&&y>rows[i][0])i++;
    const a=rows[i-1],b=rows[i],t=Math.max(0,Math.min(1,(y-a[0])/(b[0]-a[0])));
    const w=a[1]+(b[1]-a[1])*t,d=a[2]+(b[2]-a[2])*t;
    return d*Math.sqrt(Math.max(.01,1-(x/w)**2));
  }
  function panel(points,tone,side=1,cols=3){
    const start=joint.length;
    for(let i=0;i<points.length;i++){
      const [y,l,r,d=.008,light=1,fold=.002]=points[i];
      for(let j=0;j<cols;j++){
        const u=j/(cols-1),v=side<0?1-u:u,x=side*(l+(r-l)*v);
        const bulge=4*u*(1-u),inset=cols===2?.003:d>=.013?0:Math.min(.004,d*.36)*(1-bulge*.5);
        vertex(x,y,front(x,y)+d-inset+bulge*fold,tone,light*(.87+.12*bulge+.12*v));
        if(i&&j)join(start,cols,i,j-1,j);
      }
    }
  }
  const clasp=(x,y,r,z,tone)=>section([[y-r,r*.65,.0035,x,z],[y,r,.005,x,z],[y+r,r*.63,.0035,x,z]],tone,0,5);
  section([[1.397,.065,.066],[1.466,.058,.063,0,.013],[1.528,.052,.058,0,.022]],skin,0,10,0);
  const collar=style===0?0xe2dfd6:style===3?0xb6a99b:trim;
  section([[1.415,.08,.071,0,.01],[1.443,.081,.073,0,.011],[1.461,.073,.075,0,.011]],collar,0,12,2);
  if(wool){
    const placket=style===3?0xa18d75:style===1?0xa2674e:0xe7e2da;
    panel([[1.186,-.006,.006,.009,.71],[1.31,-.053,.053,.009],[1.37,-.073,.073,.009],[1.42,-.079,.079,.009],[1.444,-.063,.063,.012]],placket,1,4);
    for(const s of [-1,1]){
      const shift=s<0?.007:0;
      const lapel=[[1.148,-.004,.004,.019,.75],[1.255,.023,.059,.015,.95,.006],[1.331,.047,.11,.014,1,.007]];
      if(style===1)lapel.push([1.35,.057,.115,.014,.98],[1.389,.064,.092,.013,.92]);
      else lapel.push([1.362,.057,.134,.016,1,.006],[1.38,.064,.099,.017,.7],[1.392,.068,.12,.016,.78],
        [1.42,.066,.104,.013,.96],[1.44,.051,.087,.009,1.05]);
      panel(lapel,mid,s);
      panel([[1.172,.004,.007,.026],[1.308,.043,.046,.026],[1.4,.068,.071,.025],[1.44,.053,.056,.022]],piping,s,2);
      panel([[.963+shift,.052,.145,.013,.61],[.969+shift,.05,.148,.013,.78],
        [.997+shift,.047,.15,.011,1.13]],mid,s,5);
    }
    const buttons=style===3?4:3;
    for(let i=0;i<buttons;i++){
      const y=1.15-.089*i,x=style===3?.054:.009;
      for(const side of style===3?[-1,1]:[1])clasp(x*side,y,.0087,front(x,y)+.004,0x765337);
    }
    if(style===0){
      panel([[1.198,-.002,.002,.016],[1.226,-.013,.013,.017],[1.308,-.014,.014,.019],[1.353,-.014,.014,.019,1,.005],[1.391,-.01,.01,.024,.85]],0x772f33);
      panel([[1.383,-.011,.011,.026,.78],[1.413,-.022,.022,.027,1,.007],[1.422,-.015,.015,.023]],0x924842);
      for(const s of [-1,1])panel([[1.362,.043,.046,.024],[1.413,.013,.062,.021],[1.445,.028,.066,.017]],0xeee9de,s);
      panel([[1.263,.066,.137,.016,.92],[1.275,.067,.136,.018,.98]],trim,1,4);
      panel([[1.275,.071,.129,.017],[1.291,.082,.095,.017]],0xded6c3,1);
    }
    if(style===1){
      // A wrapped scarf and its free blade, kept together by one static field.
      panel([[1.022,.044,.111,.018],[1.062,.041,.109,.023],
        [1.178,.031,.098,.023,.99,.007],[1.264,.019,.092,.035,.96,.009],[1.31,.013,.091,.039,1,.009],
        [1.376,-.022,.077,.028,.87]],0x90413b,1,5);
      for(let i=0;i<2;i++)panel([[1.047+i*.013,.043,.108,.029],[1.051+i*.013,.043,.108,.029]],0xd6a582,1,4);
      section([[1.321,.033,.025,-.018,.146],[1.354,.083,.039,-.013,.143],
        [1.38,.117,.054,-.007,.126],[1.403,.121,.152,0,.01],
        [1.426,.119,.145,0,.007,0x763331],[1.442,.121,.149,0,.008],
        [1.461,.097,.114,0,.002],[1.466,.091,.102]],0x994e42,0,14,2);
    }
    if(style===3){
      section([[1.04,waist+.013,.132],[1.051,waist+.014,.134],
        [1.086,waist+.009,.127]],0x5c4b3f,0,14,0);
      panel([[1.048,-.029,.029,.019],[1.086,-.029,.029,.02]],0xb29266);
      panel([[1.054,-.024,.024,.025],[1.08,-.024,.024,.026]],0x604b3e);
    }
  }else{
    for(const side of [-1,1]){
      panel([[.967,.082,.088,.013,.82],[1.001,.095,.103,.013],[1.082,.127,.136,.012]],trim,side,2);
    }
    if(pack){
      panel([[hem+.007,-.006,.006,.007],[hem+.062,-.006,.006,.008],[.943,-.006,.006,.008],[.987,-.006,.006,.008],[1.07,-.008,.008,.009],
        [1.22,-.008,.008,.009],[1.347,-.008,.008,.009],[1.402,-.008,.008,.013],[1.444,-.009,.009,.014]],trim);
      panel([[1.313,-.006,.006,.013],[1.349,-.006,.006,.013]],0x9e9585);
      section([[1.403,.106,.108],[1.428,.11,.105,0,.003],[1.45,.095,.095,0,.003],[1.457,.085,.093,0,.002]],mid,0,13,2);
      const bag=style===2?0x685044:0x303a42,strap=style===2?0x4a3b36:0x2a302f;
      section([[.928,.092,.056,0,-.136],[.953,.127,.079,0,-.151],
        [.998,.15,.089,0,-.157],[1.244,.15,.086,0,-.163],
        [1.32,.132,.077,0,-.157],[1.365,.101,.064,0,-.15],[1.383,.049,.035,0,-.141]],bag,0,14);
      section([[1.019,.072,.015,0,-.23],[1.058,.115,.034,0,-.232],
        [1.177,.113,.037,0,-.232],[1.196,.099,.028,0,-.231]],strap,0,12);
      section([[1.177,.111,.037,0,-.234],[1.19,.105,.032,0,-.232]],bag,0,12);
      clasp(.066,1.165,.009,-.264,0xb9a381);
      for(const side of [-1,1]){
        // A continuous band, not a front strip ending at the shoulder.
        // The first part wraps from the bag around the torso; its width
        // rotates from vertical to lateral as the strap climbs to the neck.
        const arc=[
          [.119,1.013,-.179,0,.012,0],[.157,1.034,-.102,0,.013,0],
          [.184,1.057,-.035,0,.012,0],[.185,1.071,.038,.003,.013,0],
          [.157,1.095,.085,.013,.011,-.010],[.126,1.127,.104,.017,.004,-.012],
          [.121,1.198,.113,.021,0,-.013],[.119,1.287,.125,.022,0,-.012],
          [.108,1.36,.12,.022,0,-.01],[.101,1.399,.102,.022,-.002,-.006],
          [.099,1.428,.07,.022,-.004,-.006],[.098,1.444,.026,.021,-.004,0],
          [.098,1.442,-.033,.02,-.004,.001],[.095,1.425,-.079,.019,-.004,.007],
          [.09,1.37,-.125,.017,0,.004],[.085,1.34,-.146,.017,0,.001]
        ];
        const offset=joint.length;
        for(let k=0;k<arc.length;k++)for(let j=0;j<3;j++){
          const [x,y,z,dx,dy,dz]=arc[k],v=side*(j-1),h=j===1?.002:0;
          vertex(side*(x+v*dx+(k<5?h:0)),y+v*dy+(k>=10&&k<=13?h:0),
            z+v*dz+(k>=5&&k<10?h:0),strap,j===1?1.15:.78);
          if(k&&j)join(offset,3,k,j-1,j);
        }
        const start=joint.length;
        for(const y of [1.153,1.169]){
          for(let j=-1;j<=1;j++)vertex(side*.123+.022*j,y,.116-.014*side*j,0xb5aa8e,j===0?1:.7);
        }
        for(let j=0;j<2;j++)join(start,3,1,j,j+1);
      }
    }else{
      panel([[.949,-.103,.103,.009,.88],[.989,-.116,.116,.008],[1.08,-.078,.078,.012],[1.107,-.076,.076,.011]],mid,1,6);
      section([[1.252,.041,.026,0,-.129],[1.286,.088,.045,0,-.134],
        [1.334,.125,.064,0,-.133],[1.41,.136,.058,0,-.124],
        [1.442,.126,.057,0,-.11],[1.471,.096,.041,0,-.079]],trim,0,12);
      section([[1.378,.11,.115],[1.421,.129,.121,0,-.002],
        [1.451,.118,.105,0,-.011],[1.458,.085,.071,0,-.006]],mid,0,12,2);
      for(const side of [-1,1]){
        section([[1.216+.025*side,.002,.002,side*.029,.165],[1.32,.0025,.0025,side*.036,.165],
          [1.381,.0026,.0026,side*.039,.145],[1.429,.0028,.0028,side*.044,.105]],0xe6dec9,0,5);
        clasp(side*.043,1.42,.006,.119,0xb3a590);
      }
    }
  }
  if(style===5){
    section([[1.636,.103,.119,0,.018],[1.647,.107,.123,0,.018],[1.679,.108,.125,0,.016],
      [1.711,.1,.111,0,.017],[1.739,.077,.087,0,.017],[1.754,.034,.041,0,.017],[1.756,.007,.007,0,.017]],0x2c453e,0,18);
    section([[1.626,.084,.067,0,.137],[1.634,.091,.077,0,.136],[1.642,.09,.076,0,.13]],0x344f43,0,15);
    section([[1.754,.009,.009,0,.017],[1.762,.006,.006,0,.017]],0x263f38,0,7);
    section([[1.653,.003,.004,0,.141],[1.666,.016,.004,0,.141],[1.68,.003,.004,0,.14]],0xb9b89a,0,6);
  }
  if(style===1||style===3||style===4){
    const from=joint.length;
    const cotton=style===4,leather=cotton?0xdfd1b6:style===1?0x744931:0x574337,edge=cotton?0xb8a786:0x432e25;
    section([[.628,.049,.111,-.251,.029],[.646,.067,.143,-.25,.025],
      [.681,.074,.155,-.249,.025],[.824,.071,.16,-.249,.031],
      [.851,.068,.154,-.251,.032,edge],[.862,.052,.126,-.255,.033]],leather,-2,12);
    for(const side of [-1,1]){
      section([[.846,.006,.006,-.251+side*.045,.043],[.903,.005,.005,-.251+side*.034,.04],
        [.919,.005,.005,-.251+side*.019,.04]],edge,-2,5);
    }
    section([[.913,.024,.006,-.251,.04],[.921,.024,.006,-.251,.04]],edge,-2,6);
    // Flap seam and metal tab on the outward face of the satchel.
    const first=joint.length;
    for(const y of [.791,.801])for(let j=-3;j<=3;j++){
      const z=.031+j*.041,xx=-.249-.073*Math.sqrt(1-(j*.041/.159)**2);
      vertex(xx,y+Math.abs(j)*.004,z,edge,j===0?.82:1,-2);
      if(y>.8&&j>-3)join(first,7,1,j+2,j+3);
    }
    const f=joint.length;
    for(const y of [.776,.805])for(const z of [.019,.043])vertex(-.323,y,z,cotton?0x9d8464:0xba9864,1,-2);
    join(f,2,1,0,1);
    caseSpan=[from,joint.length];
  }
  for(const s of [-1,1]){
    const cuff=style===0?0xf0ede5:trim;
    section([[.952,.047,.052,s*.233,.034],[.991,.05,.056,s*.232,.03]],cuff,s*2,8);
    section([[.103,.061,.078,s*.088,.003],[.131,.066,.08,s*.088,.003]],pants[style],s,8,0);
    // Welt and laces on the vamp; every vertex stays in the shoe's own joint.
    if(style>=2)for(let i=0;i<3;i++){
      const b=joint.length,y=.081+.0068*i,z=.107-.012*i;
      for(let j=0;j<2;j++)for(let k=-1;k<=1;k++)
        vertex(s*.088+.03*k,y-.004*k*k+.0028*j,z-.006*j,style===2?0xb4aca2:0xd0bb9d,1,s);
      for(let j=0;j<2;j++)indices.push(b+j,b+j+1,b+j+3,b+j+1,b+j+4,b+j+3);
    }
  }
})();}else{
  section([[style%2?.71:.835,width+.026,.138],[.934,width+.006,.128],[1.075,width-.012,.113],[1.23,width+.001,.13],[1.375,width+.019,.125],[1.435,width,.093],[1.465,.086,.075]],coats[style],0,10);
  section([[1.39,.067,.07],[1.53,.057,.063,0,.022]],skin,0,8);
  section([[1.419,.104,.094],[1.475,.081,.085]],style%2?0x65463a:0xd6d7d0,0,8);
  }
  let skinGrid;
  if(lod===0){(function portrait(){
  const slim=style===1||style===3, glasses=style===0||style===3;
  const W=[1,.945,1.038,.962,1.018,.967][style],skinColor=new THREE.Color(skin);

  // A quieter cheek plane is independent from the visible nose relief. Keeping
  // the maxilla smooth avoids a hard contour travelling all the way to the ear.
  const rows=[
    [1.476,.01,.026,.088,0],[1.479,.021,.011,.104,0],
    [1.484,.032,-.003,.115,0],[1.493,.044,-.018,.120,0],
    [1.505,.054,-.031,.121,0],[1.519,.063,-.044,.120,0],
    [1.533,.071,-.055,.122,0],[1.548,.077,-.061,.124,.001],
    [1.562,.082,-.066,.123,.005],[1.571,.084,-.068,.122,.015],
    [1.579,.085,-.069,.122,.023],[1.588,.086,-.07,.122,.020],
    [1.597,.087,-.07,.121,.015],[1.606,.087,-.07,.121,.011],
    [1.618,.088,-.069,.123,.006],[1.634,.088,-.066,.125,.002],
    [1.653,.087,-.061,.124,0],[1.672,.083,-.049,.119,0],
    [1.693,.07,-.032,.106,0]
  ];
  const angles=[0,.095,.174,.284,.411,.552,.737,.961,1.227,1.542,1.974,2.522,Math.PI];
  angles.push(...angles.slice(1,-1).reverse().map(f=>TAU-f));
  const add=(x,y,z,c,l=1)=>{
    const i=joint.length;shade.set(c).multiplyScalar(l);
    pos.push(x,y,z);color.push(shade.r,shade.g,shade.b);joint.push(0);return i;
  };
  const connect=(start,n,i,j)=>{
    const a=start+n*(i-1)+j,b=start+n*(i-1)+(j+1)%n;
    indices.push(a,b,a+n,b,b+n,a+n);
  };
  const gauss=x=>Math.exp(-x*x);
  const faceStart=joint.length,steps=angles.length;
  skinGrid={start:faceStart,steps,height:rows.length};
  const breadth=[.026,-.034,.069,-.013,-.005,.011][style],bridge=[1,.89,1.065,.915,.93,1.02][style];
  for(let i=0;i<rows.length;i++){
    const [y,w,rear,front,lift]=rows[i];
    const jaw=1+breadth*gauss((y-1.517)/.032);
    for(let j=0;j<steps;j++){
      const f=angles[j],c=Math.cos(f),sn=Math.sin(f),ax=Math.abs(sn);
      const x=w*W*sn*jaw;
      const nose=c>0?gauss(ax/(.122+.056*gauss((y-1.573)/.008))):0;
      const nostril=c>0?gauss((ax-.14)/.116)*gauss((y-1.573)/.006):0;
      const orbital=c>0?gauss((ax-.39)/.245)*gauss((y-1.605)/.012):0;
      const cheek=c>0?gauss((ax-.547)/.282)*gauss((y-1.574)/.026):0;
      const mouth=c>0?gauss(ax/.328)*gauss((y-1.54)/.019):0;
      const z=(rear+front)*.5+(front-rear)*.5*c+
        bridge*(lift*nose+.0027*nostril)+.0069*cheek-.0038*orbital+.0019*mouth;
      const shadeUnderChin=.24*Math.max(0,(1.51-y)/.037),templeShade=.34*Math.max(0,(y-1.622)/.088);
      const ao=.8+.21*c-.183*orbital-.142*nostril-shadeUnderChin-templeShade;
      const beard=[.074,0,.206,0,0,.034][style]*Math.max(0,Math.min(1,(1.558-y)/.037))*(1-.76*mouth);
      add(x,y,z,skinColor,ao*(1-beard));
      const warmth=(slim?.161:style===4?.179:.088)*cheek+.054*mouth;
      color[color.length-2]*=1-warmth;color[color.length-1]*=1-.53*warmth+.27*beard;
      if(i)connect(faceStart,steps,i,j);
    }
  }
  function edgeZ(x,z,r=.087){
    return z-.095*(1-Math.sqrt(Math.max(0,1-(x/(r*W))**2)));
  }
  // A curved, front-facing band. Variable thickness keeps the eyelids, lips and
  // brows readable from profile without a stack of floating polygonal discs.
  function band(points,tone){
    const start=pos.length/3;
    for(let j=0;j<points.length;j++){
      const [x,y,z,thick,l=1]=points[j];
      const h=Math.max(thick,.00004);add(x,y-h,z,tone,l*.88);add(x,y+h,z,tone,l);
      if(j){
        const a=start+(j-1)*2;
        indices.push(a,a+2,a+1,a+2,a+3,a+1);
      }
    }
  }
  function arc(steps,tone,fn){band(Array.from({length:steps+1},(_,j)=>fn(j/steps)),tone);}
  for(const side of [-1,1]){
    const sx=side*W;
    section([[1.553,.005,.006,sx*.085,.018],[1.562,.01,.012,sx*.087,.017],
      [1.584,.012,.017,sx*.088,.012],[1.6,.011,.015,sx*.088,.008],
      [1.608,.005,.008,sx*.085,.007]],skin,0,7);
    section([[1.563,.002,.003,sx*.093,.025],[1.582,.004,.005,sx*.096,.023],[1.597,.002,.004,sx*.095,.016]],slim?0xc78469:0x995d49,0,5);
    if(slim)section([[1.544,.002,.002,sx*.085,.023],[1.549,.004,.004,sx*.085,.023],[1.554,.002,.002,sx*.085,.023]],0xeac9a0,0,6);
    // Sclera, iris, pupil and warm upper lash; lids tilt subtly toward temple.
    const ex=sx*.0324,ey=[1.605,1.604,1.606,1.605,1.603,1.605][style],half=W*[.0148,.0161,.0145,.0151,.0158,.0144][style];
    const eyePoint=(t,h,d)=>{const u=2*t-1,x=ex+half*u;
      return [x,ey+side*[.0009,.0019,.0008,.0014,.0021,.0011][style]*u+.0006*(1-u*u)+h*(1-u*u),edgeZ(x,.1212+d),.00015+[.0048,.0058,.0044,.0054,.0057,.005][style]*(1-u*u)];
    };
    arc(6,0xe9d4c0,t=>eyePoint(t,0,0));
    arc(4,0x56392b,t=>{const p=eyePoint(.318+.364*t,0,.0011);p[3]*=Math.sin(t*Math.PI)*.36+.64;return p;});
    arc(4,0x231e20,t=>{const p=eyePoint(.39+.22*t,.0007,.0016);p[3]*=.42+Math.sin(t*Math.PI)*.36;return p;});
    arc(4,0xeaede0,t=>{const p=eyePoint(.392+.088*t,.002,.002);p[3]=.00112*Math.sin(t*Math.PI);return p;});
    arc(6,0x493329,t=>{const p=eyePoint(t,.0048,.0018);p[3]=.00028+.00079*Math.sin(Math.PI*t);return p;});
    arc(6,slim?0xac705c:0x9e6554,t=>{const p=eyePoint(t,-.0053,.0014);p[3]=.0005*Math.sin(Math.PI*t);return p;});
    arc(6,hair,t=>{
      const u=2*t-1,x=ex+.0189*W*u;
      return [x,ey+.0126+[.0039,.0047,.0029,.0047,.0037,.0033][style]*(1-u*u)+[.0016,.0017,.0005,.0014,.0011,.0018][style]*side*u,edgeZ(x,.1283),.00039+(slim?.00139:.00196)*(1-u*u)*(1-.24*side*u)];
    });
    arc(4,skinColor.clone().lerp(new THREE.Color(0x704031),.68),t=>{
      const u=2*t-1,x=side*.0072+.0038*u;
      return [x,1.5723-.00112*side*u,(slim?.1378:.1406)-.0058*side*u-.0013*u*u,.0008*(1-u*u)];
    });
    if(glasses){
      const g=(x)=>.134-.013*(x/.062)**2;
      // Thin, open acetate rims and narrow bridge. Do not occlude the eyes.
      for(const top of [-1,1])arc(12,style===0?0x292527:0x704836,t=>{
        const a=t*Math.PI,x=ex-(style===3?.0224:.0243)*Math.cos(a);
        return [x,ey+.001+top*(style===3?.0181:.014)*Math.sin(a)+(top===1?.0015:0),g(x),.00125+.00144*Math.abs(Math.cos(a))**8];
      });
      const x=sx*.059;
      section([[ey,.003,.003,x,g(x)],[ey+.005,.003,.003,x,g(x)]],0xb19876,0,5);
      const y=ey+.003;
      const arm=[[x,y,g(x)],[sx*.068,y,.119],[sx*.085,y-.002,.051],[sx*.089,y-.007,.023]];
      for(const [j,[tx,ty,tz]] of arm.entries())if(j){
        const [ax,ay,az]=arm[j-1];
        const k=pos.length/3;
        add(ax,ay-.0017,az,0x362e2c);add(tx,ty-.0017,tz,0x362e2c);
        add(ax,ay+.0017,az,0x423834);add(tx,ty+.0017,tz,0x423834);
        indices.push(k,k+1,k+2,k+1,k+3,k+2,k,k+2,k+1,k+1,k+2,k+3);
      }
    }
  }
  if(glasses)arc(4,0x6d5d50,t=>{const u=t*2-1;return [.011*u,1.609-.002*u*u,.134,.00146];});
  const lipWidth=[.023,.021,.022,.02,.022,.02][style];
  for(const k of [-1,0,1])arc(10,k===0?0x784335:k<0?(slim?0xc67c6b:0xbc7e68):(slim?0xa4574d:0x9f6356),t=>{
    const u=t*2-1,x=lipWidth*u,d=1-u*u;
    return [x,1.541+[.0022,.0042,.0005,.002,.0044,.0016][style]*u*u+k*(k>0?.0021:.00272)*d+(k>0?.0011*Math.sin(Math.PI*Math.abs(u)):0),edgeZ(x,k===0?.1295:.129,.076),.00023+(k===0?.0006:.00231)*d];
  });


  // One continuous swept surface follows the hairline from the temples
  // around the nape. The bevel rolls onto the skin rather than ending in
  // a row of sharp, detached triangles. All variation is vertex geometry.
  const first=joint.length,n=style===5?24:32,sweeps=style===5?4:8;
  const part=[-.43,.24,-.26,.31,.58,0][style],dir=part>.01?-1:1;
  const long=style===1,updo=style===3,crew=style===2;
  const high=[.093,.084,.094,.095,.087,.077][style];
  const swell=[.005,.003,-.008,.004,.009,-.004][style];
  function wave(s){
    const d=s-part;
    return [
      .012*gauss(d/.22)-.018*gauss((d-.72)/.42),
      .012*gauss(d/.17)-.018*gauss((d+.42)/.52)-.01*gauss((d-.34)/.25)+.002*Math.cos(d*15),
      .003*gauss(d/.6),
      .008*gauss(d/.31)-.008*gauss((d+.56)/.42),
      .014*gauss(d/.2)-.026*gauss((d+.94)/.5)-.008*gauss((d+.34)/.2),
      0
    ][style];
  }
  for(let i=0;i<sweeps;i++)for(let j=0;j<n;j++){
    const k=j<=n/2?j:j-n,h=Math.abs(k);
    const a=style===5?k*Math.PI/12:Math.sign(k)*(h<=10?h*Math.PI/20:Math.PI/2+(h-10)*Math.PI/12);
    const s=Math.sin(a),c=Math.cos(a),front=Math.max(0,c),back=Math.max(0,-c);
    const end=long?1.367:updo?1.554:style===5?1.552:crew?1.562:1.546;
    const fringe=1.582+high*front**.71+wave(s)*front**.47;
    const nape=1.582+(end-1.582)*back**.71+.004*Math.sin(a*4)*back;
    const low=c>=0?fringe:nape,u=i/7;
    const turn=dir*Math.sin(u*Math.PI)*[.14,.12,.042,.08,.223,.02][style];
    const angle=a-turn*front;
    const crest=gauss((s-dir*.293)/.69)*front;
    const groove=front*gauss((s-part)/.103);
    const group=a*8.7+dir*(u*4+style*.7);
    const catchLight=Math.sin(group)+.52*Math.cos(group*1.87);
    const stroke=(crew?.006:.016)*catchLight*(.56+.44*front);
    const spread=(crew?.974:style===5&&i>1?.86:1)*(1+stroke*(1-u*.67)-.019*groove+.023*crest);
    const waveUp=(style===4?.009:long?.005:.004)*crest*Math.sin(Math.PI*u);
    const lift=swell*u*(1+.32*dir*s*(1-u))+.002*Math.cos(a*3)*u*(1-u)+waveUp-.004*groove*(1-u);
    const y=[low+.006+.01*back,low,low+(1.699-low)*.39,1.659+.034*front,1.685+.021*front,1.708+.011*front,1.726+.004*front,1.738][i]+lift;
    const rx=[.081,.091,.096,.099,.094,.08,.059,.032][i];
    const rz=[.089,.102,.111,.116,.109,.093,.068,.038][i];
    let x=W*Math.sin(angle)*rx*spread+dir*.009*u;
    let z=.022+Math.cos(angle)*rz*spread;
    if(i===0&&!long){x*=1-.21*back;z+=.025*back;}
    if(long&&i<3){x*=1+.04*back;z-=.01*back;}
    const tone=[.58,.71,.971,1.16,1.37,1.49,1.42,1.24][i]+.26*catchLight+.13*Math.cos(a*12+u*4)-.17*back;
    const silver=(updo?.58:style===0?.42:0)*gauss((Math.abs(s)-.94)/.13)*gauss((i-1.95)/1.29);
    const light=tone*(1-.39*groove)+.173*crest+(crew?.72*Math.max(0,1-.36*i):0)+silver;
    add(x,y,z,hair,Math.max(.37,light));
    if(i)connect(first,n,i,j);
  }
  const last=first+n*(sweeps-1),top=add(dir*.009,style===5?1.713:1.742+swell,.016,hair,1.2);
  for(let j=0;j<n;j++)indices.push(last+j,last+(j+1)%n,top);
  for(const side of [-1,1]){
    const x=side*W;
    section([[long?1.394:1.57,.0035,.005,x*.084,.033],[1.612,.011,.019,x*.083,.042],
      [1.652,.015,.023,x*.079,.043],[1.674,.01,.017,x*.068,.045]],hair,0,7,1);
    if(long)section([[1.365,.005,.011,.099*x,-.002],[1.404,.024,.03,.091*x,-.016],
      [1.476,.025,.044,.088*x,-.026],[1.58,.021,.055,.077*x,-.008],[1.648,.02,.037,.079*x,.001]],hair,0,8,1);
  }
  if(updo){
    section([[1.577,.023,.017,-.008,-.099],[1.597,.048,.039,-.009,-.111],
      [1.631,.054,.049,-.011,-.111],[1.657,.05,.044,-.006,-.106],
      [1.682,.037,.031,-.002,-.099],[1.691,.014,.014,0,-.092]],hair,0,11);
  }
  // Broad, tangential locks with a turned-under lip. Both ends tuck into the
  // head, so the fringe reads as a sweep even from the opposite pavement.
  function lock(a0,a1,y0,y1,drop,height,tint){
    const start=joint.length,n=8;
    for(let row=0;row<5;row++)for(let j=0;j<=n;j++){
      const u=j/n,b=4*u*(1-u),rise=b**.75;
      const a=a0+(a1-a0)*u;
      const y=y0+(y1-y0)*u-drop*b+rise*height*[.08,0,.23,.65,1][row]+.004*Math.sin(u*TAU+style)*b;
      const radius=[.088,.109,.115,.112,.097][row]+.005*b-.016*(1-b)**3;
      const x=W*Math.sin(a)*(.096-.008*(1-b)**3)+.0018*row*dir;
      const z=.022+Math.cos(a)*radius-.51*Math.max(0,y-1.676);
      add(x,y,z,hair,tint*[.51,1.04,1.55,1.21,.91][row]*(.87+.19*u+.2*Math.sin(j*1.74+style)));
      if(row&&j){
        const k=start+row*(n+1)+j;
        indices.push(k-n-2,k-n-1,k-1,k-n-1,k,k-1);
      }
    }
  }
  if(style===0)lock(-.52,1.32,1.694,1.627,.012,.04,1.045);
  else if(long){
    lock(-1.37,.37,1.614,1.681,.02,.038,.99);
    lock(.11,1.37,1.683,1.607,.012,.034,1.08);
  }else if(style===4){
    lock(-1.35,.7,1.606,1.682,.016,.047,1.07);
    lock(-.99,.73,1.642,1.697,.014,.033,1.16);
  }
})();}else{
section([[1.48,.045,.042,0,.078],[1.51,.069,.074,0,.047],[1.568,.087,.098,0,.031],[1.626,.089,.102,0,.025],[1.7,.076,.091,0,.014],[1.735,.033,.054,0,.016]],skin,0,12);
  section([[1.575,.012,.017,0,.129],[1.584,.018,.017,0,.132],[1.613,.009,.011,0,.12]],skin,0,6);
  section([[style%2?1.423:1.546,.077,.066,0,-.03],[1.606,.095,.081,0,-.016],[1.661,.098,.117,0,.018],[1.714,.081,.088,-.006,.016],[1.742,.05,.055,-.006,.02],[1.75,.017,.019,0,.012]],hair,0,10);
  for(const s of [-1,1]){
    section([[1.55,.013,.017,s*.084,.01],[1.582,.017,.015,s*.088,.01],[1.60,.009,.012,s*.088,.01]],skin,0,5);
    section([[1.605,.012,.004,s*.036,.119],[1.609,.016,.006,s*.036,.120],[1.613,.012,.004,s*.036,.119]],0x43332a,0,5);
    section([[1.621,.017,.003,s*.036,.118],[1.626,.019,.004,s*.036,.118]],hair,0,5);
  }
  }
  if(lod!==0){
  if(style===2||style===5){
    section([[.932,.098,.065,0,-.141],[.978,.153,.087,0,-.159],[1.26,.153,.084,0,-.166],[1.35,.118,.073,0,-.156],[1.39,.081,.048,0,-.138]],style===2?0x5c4335:0x242c35);
    for(const s of [-1,1])section([[1.125,.019,.012,s*.113,.109],[1.335,.022,.014,s*.123,.112],[1.442,.024,.073,s*.105,.032],[1.43,.025,.058,s*.105,-.074],[1.30,.025,.026,s*.105,-.137]],0x372e2c,0,5);
  }else if(style===1||style===3||style===4){
    section([[.629,.064,.122,-.251,.024],[.659,.075,.151,-.25,.025],[.86,.076,.168,-.249,.031],[.869,.057,.143,-.255,.034]],style===4?0xdcd1bb:0x554236,-2,6);
  }else{
    section([[1.16,.028,.009,0,.125],[1.42,.017,.01,0,.109],[1.45,.028,.014,0,.103]],0x253449,0,4);
  }
  if(lod<2){
  // A second layer of tailoring is still part of the single instanced mesh:
  // temple hair, coat facing, hems, fasteners and bag straps move with the
  // existing skeletal groups rather than adding a draw per pedestrian.
  const hem=style%2?.71:.835;
  const trim=[0x19253a,0x856145,0x474c4d,0x5a4c44,0x963931,0x253935][style];
  section([[hem-.016,width+.027,.141],[hem+.021,width+.027,.141]],trim,0,11);
  const seam=(x,y0,y1,z0,z1,r,color,j=0)=>section([[y0,r,r,x,z0],[y1,r,r,x,z1]],color,j,4);
  const feature=(x,y,z,w,h,d,color,j=0)=>section([[y-h,.61*w,.72*d,x,z],[y,w,d,x,z],[y+h,w*.65,d*.52,x,z]],color,j,6);
  // Give the faces a readable chin, lips, brow line and glints in profile.
  feature(0,1.543,.126,.024,.004,.003,0x944e45);
  for(const s of [-1,1]){
    {feature(s*.035,1.608,.125,.0062,.0048,.0042,0x302926);
    feature(s*.032,1.611,.129,.0021,.0019,.0015,0xc4a58b);
    section([[style%2?1.455:1.58,.011,.018,.08*s,-.013],[1.621,.018,.035,.084*s,.04],[1.67,.024,.044,.074*s,.044]],hair,0,7);
    if(style===1||style===3){
      section([[1.364,.027,.041,.083*s,-.032],[1.43,.034,.047,.083*s,-.035],
        [1.536,.029,.066,.085*s,.01],[1.627,.029,.072,.074*s,-.004]],hair,0,7);
    }
    if(style===0||style===3){
      feature(s*.036,1.608,.128,.027,.014,.005,0x282825);
      feature(s*.036,1.607,.132,.023,.01,.004,0x6e7673);
      seam(s*.009,1.607,1.611,.128,.129,.009,0x4d443c);
    }
    }
    if(s===1&&(style===2||style===5)){
      section([[1.08,.094,.017,0,-.23],[1.11,.125,.029,0,-.235],[1.21,.113,.022,0,-.234]],trim,0,8);
      feature(0,1.26,-.239,.037,.016,.006,0xb09572);
    }
    if(style===4||style===3||style===1){
      section([[.858,.005,.006,-.251+s*.047,.043],[.917,.006,.006,-.251+s*.026,.04]],0x49372b,-2,4);

    }
    // Shirt cuffs and trouser hems.
    section([[.972,.047,.054,s*.233,.034],[.992,.049,.055,s*.232,.03]],style===0||style===2?0xd3cbc1:trim,s*2,7);
    section([[.113,.072,.083,s*.088,.002],[.141,.076,.084,s*.088,.001]],pants[style],s,7);
    if(style===0||style===1||style===3){
      section([[1.172,.011,.01,s*.016,.127],[1.329,.041,.014,s*.069,.116],
       [1.428,.032,.023,s*.098,.096]],trim,0,6);
      seam(s*.074,1.306,1.418,.115,.089,.007,0xb6a792);
    }
  }
  if(style===0||style===1||style===3){
    for(let i=0;i<4;i++)feature(.016,1.165-i*.092,i===0?.13:i===1?.118:.122,.008,.007,.006,0x685842);
  }else{
    {
seam(.0,.84,1.075,.127,.115,.006,trim);
    seam(.0,1.075,1.233,.115,.132,.006,trim);
    seam(.0,1.233,1.4,.132,.116,.006,trim);
    }
  feature(-.085,1.323,.114,.026,.011,.007,0xe4d6c3);
  }
  if(style===5){
    {
section([[1.635,.087,.105,0,.024],[1.656,.112,.161,0,.067],[1.68,.108,.118,0,.024],
     [1.729,.089,.088,0,.024],[1.755,.046,.06,0,.022]],trim,0,11);
  }
  }else if(style===3){
    section([[1.58,.039,.046,0,-.11],[1.628,.056,.056,0,-.107],[1.685,.025,.028,0,-.097]],hair,0,9);
  }else if(style===1){
    section([[1.289,.145,.151],[1.33,.162,.167],[1.421,.124,.115],[1.477,.112,.114]],0x814239,0,9);
    seam(.062,1.018,1.365,.126,.164,.028,0x8e4b43);
  }else if(style===4){
    // Small everyday details: folded hood and two drawstrings.
    section([[1.27,.092,.047,0,-.135],[1.389,.134,.069,0,-.122],[1.471,.088,.036,0,-.074]],trim,0,9);
    for(const s of [-1,1])seam(.037*s,1.263,1.434,.137,.103,.003,0xeadbca);
  }
  }
  }
  if(lod===0){(function fit(){
  // One baked coordinate field for body and accessories. A coat, wrist,
  // bag and glasses follow the same alignment; no per-frame CPU work.
  const stature=[1.02,.934,1.049,.969,1.024,.977][style];
  const shoulders=[.015,.028,-.021,.022,.013,-.016][style];
  const lean=[.014,-.006,.024,.007,.004,.028][style];
  const cheek=[-.036,.045,.022,-.055,-.028,.046][style];
  const turn=[-.063,.102,.026,-.099,.064,-.079][style];
  const front=[.019,-.017,.025,-.008,.011,-.023][style];
  const clamp=t=>Math.max(0,Math.min(1,t)),smooth=t=>{const v=clamp(t);return v*v*(3-2*v);};
  for(let i=0;i<joint.length;i++){
    const p=i*3,b=joint[i],leg=Math.abs(b)===1,arm=Math.abs(b)===2;
    let x=pos[p],y=pos[p+1],z=pos[p+2];
    const seated=style===1||style===3||style===4;
    if(leg){
      const sign=Math.sign(b),flair=1-smooth((y-.02)/.76);
      const angle=sign*flair*(.06+.012*(style%3));
      const dx=x-sign*.088;
      x=sign*(.088+flair*.009)+dx*Math.cos(angle)+z*Math.sin(angle);
      z=z*Math.cos(angle)-dx*Math.sin(angle)+sign*front*flair;
      y+=.003*sign*(x-sign*.088)*Math.sin(y*61)*smooth(y/.3);
    }else{
      const upper=smooth((y-.71)/.69),head=smooth((y-1.44)/.076);
      const jaw=head*turn;
      const rx=x*Math.cos(jaw)+z*Math.sin(jaw),rz=z*Math.cos(jaw)-x*Math.sin(jaw);
      // A slight individual head inclination moves the whole face, not features.
      x=rx-(y-1.49)*cheek*head;
      y+=rx*cheek*head;
      z=rz+lean*upper;
      const build=1+(stature-1)*(.43+.57*upper);
      x*=build;
      y-=x*shoulders*upper*(1-head*.65);
      x+=shoulders*.34*upper;
      if(arm){
        const hand=1-smooth((y-.94)/.28),side=Math.sign(b);
        z+=hand*(seated&&side<0?.001:.009+.012*Math.sin(style+side));
        x+=side*hand*(seated&&side<0?.008:.002);
        // Rotate cloth rings just enough for an angled cuff and elbow folds.
        const dist=x-side*.229;
        y+=.093*dist*Math.sin(y*46+side)+.031*z*Math.sin(y*26+side);
      }else if(y<1.416&&y>.69){
        // Shift the seam in the same field as the shell.
        const waist=Math.exp(-(((y-1.04)/.155)**2));
        x*=1-waist*(style===1||style===3?.037:.012);
        y+=x*.031*Math.sin(y*8+style);
        z+=.004*waist*Math.sin(47*x+style*2);
      }
    }
    pos[p]=x;pos[p+1]=y;pos[p+2]=z;
  }
})();}
  const geo=new THREE.BufferGeometry();
  if(caseSpan)geo.userData.caseSpan=caseSpan;
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geo.setAttribute('joint',new THREE.Float32BufferAttribute(joint,1));
  geo.setIndex(indices);geo.computeVertexNormals();
  if(skinGrid){(function smoothSkin(){
  // Equal arc-weighted frame derivatives, after the shared head pose has been
  // baked. Triangle area alone produced visible bands between close rings.
  const {start,steps,height}=skinGrid,N=geo.attributes.normal,P=geo.attributes.position;
  const along=new THREE.Vector3(),rising=new THREE.Vector3(),delta=new THREE.Vector3(),v=new THREE.Vector3();
  const tangent=(lo,hi,out)=>{
    out.fromBufferAttribute(P,hi).sub(v).normalize();
    delta.fromBufferAttribute(P,lo).sub(v).normalize();out.sub(delta).normalize();
  };
  for(let i=0;i<height;i++)for(let j=0;j<steps;j++){
    const k=start+i*steps+j;
    v.fromBufferAttribute(P,k);
    tangent(j===0?k+steps-1:k-1,j===steps-1?k-steps+1:k+1,along);
    tangent(i?k-steps:k,i+1<height?k+steps:k,rising);
    along.cross(rising).normalize();
    N.setXYZ(k,along.x,along.y,along.z);
  }
})();}
  return geo;
}
const coat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86});
coat.onBeforeCompile=shader=>{
  shader.vertexShader='attribute float joint; attribute float stride; attribute float shelter; attribute float chatPose; attribute float dye;\n'+"\n  struct ShoeStep { vec2 hip; vec2 knee; vec2 foot; mat2 thigh; mat2 shin; mat2 toe; };\n\n  mat2 legAim(vec2 unit){\n    return mat2(-unit.x,-unit.y,unit.y,-unit.x);\n  }\n\n  float walkingSink(float phase){\n    float doubleSupport=abs(fract(phase*.318309886-.043)-.5)*2.;\n    float drop=smoothstep(0.,.96,doubleSupport);\n    return .005+.077*drop*drop;\n  }\n\n  ShoeStep groundStep(float phase,float tread,float sink){\n    const float stance=.53;\n    const float reach=1.146*stance*.5;\n    const float thighLen=.400;\n    const float shinLen=.376;\n    const float hipAt=.89;\n    const float ankleAt=.114;\n    float u=fract(phase*.159154943+tread);\n    float swing=clamp((u-stance)/(1.-stance),0.,1.);\n    float glide=swing*swing*(3.-2.*swing);\n    float pulse=4.*swing*(1.-swing);\n    float ease=1.146*(1.-stance)*swing*(1.-swing)*(1.-2.*swing);\n    float footZ=u<stance? reach-1.146*u:mix(-reach,reach,glide)-ease;\n    vec2 pelvis=vec2(hipAt-sink,0.);\n    vec2 shoe=vec2(ankleAt+.130*pulse*pulse,footZ);\n    vec2 axis=shoe-pelvis;\n    float lengthSq=dot(axis,axis);\n    float distance=sqrt(lengthSq);\n    vec2 e=axis/max(distance,.001);\n    float span=(lengthSq+thighLen*thighLen-shinLen*shinLen)*.5/distance;\n    float ridge=sqrt(max(.000005,thighLen*thighLen-span*span));\n    vec2 knee=pelvis+e*span+vec2(e.y,-e.x)*ridge;\n    float pitch=.25*pulse*pulse*(2.*swing-1.);\n    float slope=1.-pitch*pitch*.5;\n    return ShoeStep(pelvis,knee,shoe,legAim((knee-pelvis)/thighLen),legAim((shoe-knee)/shinLen),mat2(slope,pitch,-pitch,slope));\n  }\n\n  vec2 clothFollow(float phase,float sink,vec3 p){\n    // Motion follows the leading thigh only at the lower front of the\n    // existing coat. Centre seam, collar, bags and sleeves are untouched.\n    if(p.y<.665||p.y>=.923||p.z<=.015)return vec2(0.);\n    ShoeStep right=groundStep(phase,0.,sink),left=groundStep(phase,.5,sink);\n    float weight=1.-smoothstep(.78,.923,p.y);\n    float forward=max(0.,max(right.knee.y,left.knee.y));\n    float calf=clamp((.89-p.y)*2.5,0.,1.);\n    float lead=clamp((forward+.024)*calf+.018,0.,.18);\n    float front=smoothstep(.015,.096,p.z);\n    return vec2(lead*weight*front,sign(p.x)*smoothstep(.035,.13,abs(p.x))*.027*weight*front);\n  }\n\n  vec2 groundBends(float y){\n    return vec2(smoothstep(.433,.548,y),smoothstep(.129,.208,y));\n  }\n"+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
    #include <beginnormal_vertex>
    bool walkingLeg=stride>=0.&&abs(joint)>.5&&abs(joint)<1.5;
    float stanceSink=stride>=0.? walkingSink(stride):0.;
    ShoeStep planted;
    vec2 kneeFoot;
    if(walkingLeg){
      planted=groundStep(stride,joint<0.?.5:0.,stanceSink);
      kneeFoot=groundBends(position.y);
      objectNormal.yz=mix(mix(planted.toe*objectNormal.yz,planted.shin*objectNormal.yz,kneeFoot.y),
                         planted.thigh*objectNormal.yz,kneeFoot.x);
    }else if(abs(joint)>1.5&&(stride>=0.||joint>1.5&&shelter>.5)){
      float ph=stride+(joint<0.?3.141592:0.);
      float bend=.235*cos(ph);
      if(joint>1.5&&shelter>.5)bend=position.y<1.158?-1.87:0.;
      objectNormal.yz=mat2(cos(bend),sin(bend),-sin(bend),cos(bend))*objectNormal.yz;
    }
  `);
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
    vec3 transformed=position;
    #ifdef USE_COLOR
      if(position.y<1.47 && position.y>.99 && (abs(joint)<.5||abs(joint)>1.5)){
        vec3 warm=mix(vColor.rgb,vColor.gbr,.52);
        vec3 cool=mix(vColor.rgb,vColor.brg,.71);
        vColor.rgb=mix(vColor.rgb,dye<0.?warm:cool,abs(dye))*(.92+.16*dye);
      }
    #endif
    float phase=stride+(joint<0.?3.141592:0.);
    if(walkingLeg){
      vec2 yZ=position.yz;
      vec2 thigh=planted.hip+planted.thigh*(yZ-vec2(.89,0.));
      vec2 shin=planted.knee+planted.shin*(yZ-vec2(.49,0.));
      vec2 shoe=planted.foot+planted.toe*(yZ-vec2(.114,0.));
      transformed.yz=mix(mix(shoe,shin,kneeFoot.y),thigh,kneeFoot.x);
    }else if(abs(joint)>1.5&&(stride>=0.||joint>1.5&&shelter>.5)){
      vec2 q=transformed.yz;
      float angle=.235*cos(phase);
      q.x-=1.39;q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q;q.x+=1.39;
      // Keep the sheltered hand held up while the other arm walks normally.
      if(joint>1.5 && shelter>.5){
        q=transformed.yz;
        if(q.x<1.158){
          float bend=-1.87;
          q-=vec2(1.158,-.028);
          q=mat2(cos(bend),sin(bend),-sin(bend),cos(bend))*q;
          q+=vec2(1.158,-.028);
        }
        q.y+=.008;
      }
      transformed.yz=q;
    }
    if(chatPose>1.05){
      float t=smoothstep(1.1,2.1,chatPose);
      float torso=smoothstep(.72,1.62,position.y);
      transformed.y-=t*(min(position.y,.84)*.43+.11*torso);
      transformed.z+=t*(.17*torso-.14*smoothstep(.32,.82,position.y)+.16*smoothstep(.1,.42,position.y)*(1.-smoothstep(.42,.81,position.y)));
      transformed.x+=t*.026*torso;
    }
if(stride>=0.){
      if(!walkingLeg){
        transformed.y+=.014*abs(cos(stride))*smoothstep(.12,.87,transformed.y);
        if(abs(joint)<.5){
          float y=position.y;
          transformed.y-=stanceSink*smoothstep(.58,.87,y)*(1.-smoothstep(.94,1.245,y));
          vec2 cover=clothFollow(stride,stanceSink,position);
          transformed.z+=cover.x;transformed.x+=cover.y;
        }
      }
      transformed.x+=.012*sin(stride)*smoothstep(.4,1.5,transformed.y);
    }else if(position.y>1.45){
      transformed.z+=(position.y-1.45)*chatPose*.154;
      transformed.y-=(position.y-1.45)*chatPose*.027;
    }
  `);
};
// Dynamic matrices/strides change almost every frame. For rarely changing
// columns (tint, shelter, nod), compare the packed live prefix, not route ids:
// sort order, LOD and weather can change without replacing the attribute.
const streetColumns=new WeakMap();
function uploadStreet(attribute,count,stable=false){
  if(!count)return;
  const a=attribute.array,n=Math.min(a.length,count*attribute.itemSize);
  if(stable){
    let prev=streetColumns.get(attribute);
    if(!prev||prev.array!==a){
      prev={array:a,values:new Float32Array(a.length),valid:0};
      streetColumns.set(attribute,prev);
    }
    let i=0;
    if(n<=prev.valid)while(i<n&&Object.is(prev.values[i],a[i]))i++;
    prev.valid=n;
    if(i===n)return;
    for(;i<n;i++)prev.values[i]=a[i];
  }
  // This whole prefix was rewritten. Replace (do not accumulate) pending
  // ranges even if a pass was skipped. A larger prefix is always refreshed.
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,n);
  attribute.needsUpdate=true;
}
function shadowBatch(limit) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(12,13,18,.76)');g.addColorStop(.6,'rgba(16,17,21,.29)');g.addColorStop(1,'rgba(14,16,19,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const mat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const geo=new THREE.PlaneGeometry(1,1);geo.rotateX(-Math.PI/2);
  const batch=new THREE.InstancedMesh(geo,mat,limit);batch.frustumCulled=false;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);batch.count=0;
  return batch;
}

// Instanced panelled umbrellas: a small overlap in each rib keeps the
// silhouette continuous when backlit by a convenience-store window.
function umbrellas(){
  const p=[],color=[],indices=[];
  const append=(x,y,z,tone)=>{p.push(x,y,z);color.push(tone,tone,tone);};
  const r=.573,ribs=10,samples=4,rings=5;
  for(let i=0;i<ribs;i++){
    const start=p.length/3;
    for(let j=0;j<=rings;j++){
      const t=j/rings;
      for(let k=0;k<=samples;k++){
        const u=k/samples,a=TAU*(i+u)/ribs;
        const v=Math.pow(t,.88);
        const rib=Math.sin(u*Math.PI);
        const span=(r-.03*rib)*v+.003;
        const y=2.047-.21*v*v+.04*rib*v;
        append(span*Math.sin(a),y,span*Math.cos(a),((i%2)*.083+.84)*(.81+.19*rib));
        if(j&&k){
          const b=start+j*(samples+1)+k;
          indices.push(b-samples-2,b-samples-1,b,b-samples-2,b,b-1);
        }
      }
    }
  }
  const start=p.length/3;
  (function ferrule(){
  // The original canopy is tilted by +0.103 rad and placed at x,z = .209m.
  // A vertical local rod missed the raised hand by ~.15m. Terminate the
  // centreline at the original canopy boss, not at the wearer's face.
  const profile=[[1.116,.014,.27],[1.128,.022,.32],[1.276,.022,.28],[1.29,.013,.55],
    [1.302,.010,.76],[2.041,.010,.70],[2.056,.014,.27],[2.11,.01,.35]];
  for(let j=0;j<profile.length;j++)for(let i=0;i<6;i++){
    const [y,r,tone]=profile[j],a=TAU*i/6;
    const d=2.047-y;
    append(.201*d+r*Math.sin(a),y,.085*d+r*Math.cos(a),tone);
    if(j){
      const x=start+(j-1)*6+i,b=start+(j-1)*6+(i+1)%6;
      indices.push(x,b,x+6,b,b+6,x+6);
    }
  }
})();
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:.31,metalness:.035});
  const batch=new THREE.InstancedMesh(geo,mat,34);batch.count=0;batch.frustumCulled=false;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  batch.name='Evening umbrellas';
  return batch;
}
const umbrellaColors=[0xbfcacf,0xd6c8a8,0x31506a,0xc64836,0x243b3a,0x4d4656].map(v=>new THREE.Color(v));
function routesFor(road,free) {
  const maxWidth=road.width/2,car=road.width>=6&&/^(primary|secondary|tertiary|trunk)$/.test(road.type);
  const route=closedRoute(road.points,road.width),seed=road.id??(road.minX*7+road.minZ*3)|0;
  const routes=[];
  if(route.length<11)return routes;
  // A road may be drawn through an arcade or under a station in OSM. Never
  // use such an interval for ambient foot traffic or surface vehicles.
  for(let kind=0;kind<=(car?1:0);kind++){
    for(const dir of [-1,1]){
      if(!kind&&maxWidth<1.5&&dir>0)continue;
      // Both directions of these divided roads already have their own
      // surveyed centre line. Don't put head-on traffic in the passing lane.
      if(kind&&dir<0&&[294519923,856432645,45365730,251308514].includes(road.id))continue;
      const offset=dir*(kind?-maxWidth*.5:maxWidth<=1.5?.31:maxWidth-.72);
      const min=kind?45:10;
      let first=null,idx=0;
      for(let s=0;s<=route.length+2;s+=2){
        let clear=false;
        if(s<=route.length){
          const p=sample(route,s,dir,offset);
          clear=free(p.x,p.z,kind?1.2:.36);
        }
        if(clear&&first===null)first=s;
        if(!clear&&first!==null){
          if(s-first>=min){
            const left=first+(kind?3:1),right=s-(kind?4:2);
            const n=Math.min(14,Math.max(1,Math.floor((right-left)/(kind?45:12))));
            for(let j=0;j<n;j++){
              const id=hash(seed,idx++ + (dir+1)*91+351*kind);
              const speed=kind?5.8+id%11*.13:1.18+(id%13)*.027;
              routes.push({road:route,car:!!kind,offset,dir,start:left,end:right,id,speed,
                phase:((j+.19+id%37/69)/n)*(right-left),style:id%6});
            }
          }
          first=null;
        }
      }
    }
  }
  return routes;
}

export class StreetLife{
  constructor(scene,roads,free){
    this.group=new THREE.Group();this.group.name='Neighbourhood rhythm';scene.add(this.group);
    this.routes=new WeakMap();this.free=free;this.visible=[];this.seconds=0;
    this.umbrellas=umbrellas();this.group.add(this.umbrellas);
    this.shadows=shadowBatch(64);this.group.add(this.shadows);
    this.stats={walkers:0,vehicles:0};
    this.crowd=[];
    this.crowdVariants=new Map();this.poseTemplates=new Map();
    this.cars=Array.from({length:7},(_,i)=>this.makeCar(i));
    this.dummy=new THREE.Object3D();
  }
  // Can share neutral geometry with an independently posed player rig;
  // invoking it doesn't add a model to the scene or select an actor.
  poseGeometry(style=0){
    if(!this.poseTemplates.has(style))this.poseTemplates.set(style,silhouette(style));
    return this.poseTemplates.get(style);
  }
  walkerBatch(style,lod){
    const key=style+':'+lod;
    if(this.crowdVariants.has(key))return this.crowdVariants.get(key);
    const geo=lod===0?this.poseGeometry(style):silhouette(style,lod);
    for(const key of ['dye','shelter','stride','chatPose'])
      geo.setAttribute(key,new THREE.InstancedBufferAttribute(new Float32Array(22),1).setUsage(THREE.DynamicDrawUsage));
    const m=new THREE.InstancedMesh(geo,coat,22);m.name='Commuters · '+['near','mid','far'][lod];m.count=0;
    m.receiveShadow=true;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crowdVariants.set(key,m);this.crowd.push(m);this.group.add(m);return m;
  }
  makeCar(variant){
    const car=createCar(variant,true);
    car.userData.variant=variant;car.visible=false;
    car.traverse(o=>{if(o.isMesh)o.castShadow=false;});
    this.group.add(car);return car;
  }
  claim(p){
    const index=this.cars.indexOf(p.object);
    if((index<0&&!p.r.station)||p.object.userData.route!==p.r)throw Error('Traffic identity changed');
    p.r.claimed=true;if(index>=0)this.cars[index]=this.makeCar(p.object.userData.variant);
    this.traffic=this.traffic.filter(q=>q.r!==p.r);this.nearCars=this.traffic.slice(0,2);
  }
  update(city,x,z,dt,quality,enabled=true,raining=false){
    this.group.visible=(!city.active||city.hasStreetWindows)&&!city.deck&&enabled;
    if(!this.group.visible){this.stats.walkers=this.stats.umbrellas=this.stats.vehicles=0;this.nearCars=[];this.traffic=[];this.walkers=[];return;}
    this.seconds+=dt;
    const token=Math.floor(x/22)+','+Math.floor(z/22)+':'+city.stats.generated;
    if(token!==this.token){
      this.token=token;this.visible=[];
      for(const r of city.mapRoads){
        if(x<r.minX-116||x>r.maxX+116||z<r.minZ-116||z>r.maxZ+116)continue;
        let routes=this.routes.get(r);
        if(!routes)this.routes.set(r,routes=routesFor(r,this.free));
        this.visible.push(...routes);
      }
    }
    const people=[],cars=[],streetVisitor=!city.active&&!city.ride&&!city.walksElevated;
    const relations=this.drive?.relations;
    const departed=relations?.hasDepartures?relations.departed:null;
    const reacting=relations?.hold||relations?.witnesses.size;
for(const r of this.visible){
      if(r.claimed||(departed&&!r.car&&departed.has(r)))continue;
      const length=r.end-r.start,initialPhase=r.phase;
      const travel=(this.seconds*r.speed+r.phase)%(length*(r.car?1:2)),turn=travel>length;
      const u=r.car?travel:turn?length*2-travel:travel;
      const d=r.dir<0?r.end-u:r.start+u;
      const p=sample(r.road,d,turn?-r.dir:r.dir,r.offset);
      if(!r.car)this.conversation?.pose(r,p,dt,length,x,z);
      if(!r.car&&reacting)relations.pose(r,p,dt,length);
      if(!r.car&&r.phase!==initialPhase){r.phase=initialPhase;waitHere(r,p,dt);}
      let dx=p.x-x,dz=p.z-z,sq=dx*dx+dz*dz;
      if(sq>(r.car?108*108:58*58))continue;
      const along=-dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw);
      const across=dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw);
      if(r.car){
        // Let cars waiting for a crossing visitor keep their position. The
        // previous distance-only cutoff made them disappear at the kerb.
        const street=!city.ride&&!city.walksElevated&&!city.driving&&!city.passage;
        const yielding=street&&Math.abs(across)<2.82&&along>-.9&&along<11.3;
        const limit=Math.min(this.drive?.speedLimit(p)??1,city.streetBikes?.trafficLimit(p)??1);
        const speedFactor=Math.min(limit,yielding?THREE.MathUtils.clamp((along-3.7)/6.3,0,1):1);
        r.flow=THREE.MathUtils.damp(r.flow??1,speedFactor,speedFactor<1?7:2.8,dt);
        r.phase-=dt*r.speed*(1-r.flow);
        if(r.phase<0)r.phase+=length;
        if(street&&Math.abs(across)<1.1&&Math.abs(along)<2.02)continue;
        if(this.drive&&!this.drive.trafficClear(p.x,p.z,p.yaw)||city.streetBikes?.roadBlocked(p.x,p.z,p.yaw))continue;
      }else if(!p.chat&&streetVisitor&&!city.driving&&sq<16){
        // Choose the side once during a close pass, rather than mirror the
        // avoidance offset when the camera and the walker cross paths.
        if(r.side==null)r.side=Math.abs(across)>.17?Math.sign(across):r.id%2===0?1:-1;
        const factor=THREE.MathUtils.smoothstep(3.61-Math.abs(along),0,2.96);
        const span=Math.min(1.12,Math.max(0,(raining?1.17:.86)-Math.abs(across)))*factor;
        const nx=p.x+Math.cos(p.yaw)*r.side*span,nz=p.z-Math.sin(p.yaw)*r.side*span;
        if(this.free(nx,nz,.31)){p.x=nx;p.z=nz;dx=nx-x;dz=nz-z;sq=dx*dx+dz*dz;}
        if(sq<.16)continue;
      }else r.side=null;

      if(!r.car&&this.drive&&!p.incident){
        const beforeX=p.x,beforeZ=p.z;this.drive.giveWay(p);
        if(p.chat&&!p.witness&&(beforeX!==p.x||beforeZ!==p.z))this.conversation?.cancel();
      }
      if(!r.car&&!p.incident&&city.streetBikes&&!city.streetBikes.avoidWalker(p))continue;
      const c=city.chunks.get(Math.floor(p.x/76)+','+Math.floor(p.z/76));
      if(!c||c.extras.some(e=>p.x>e.minX-.2&&p.x<e.maxX+.2&&p.z>e.minZ-.2&&p.z<e.maxZ+.2))continue;
      if(!this.free(p.x,p.z,r.car?.97:.24))continue;
      const front=dx*city.heading.x+dz*city.heading.z;
      if(front<-5&&!city.hasStreetWindows&&!(r.car&&sq<12*12)&&!(city.driving&&sq<14*14))continue;
      if(!r.car&&!p.incident&&this.drive&&!this.drive.pedestrianClear(p.x,p.z,.575)){
        // A person approaching a stopped car waits outside its footprint.
        // Keep the route's identity and stride rather than walking through.
        waitHere(r,p,dt);
        if(!this.drive.pedestrianClear(p.x,p.z,.445))continue;
      }
      (r.car?cars:people).push({...p,r,distance:sq});
    }
    const nearest=(a,b)=>a.distance-b.distance;
    this.drive?.addStops(cars,x,z);
    people.sort((a,b)=>Number(!!b.incident)-Number(!!a.incident)||Number(!!b.chat)-Number(!!a.chat)||nearest(a,b));cars.sort(nearest);
    const shadow=this.shadows,dummy=this.dummy;shadow.count=0;
    const stamp=(p,w,d)=>{
      if(shadow.count>=shadow.instanceMatrix.count)return;
      dummy.position.set(p.x,.035+city.heightAt(p.x,p.z),p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.set(w,1,d);
      dummy.updateMatrix();shadow.setMatrixAt(shadow.count++,dummy.matrix);
    };
    for(const m of this.crowd)m.count=0;
    const placed=[],lods=[0,0,0],umbrellas=this.umbrellas;umbrellas.count=0;
    for(const p of people){
      if(placed.length>=(quality==='low'?10:quality==='high'?34:26))break;
      if(placed.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<(raining?1.04:.58)))continue;
      const {r,distance}=p,last=r.artLOD;
      // Hysteresis and the same actor object keep identity stable past swaps.
      const near=last===0?10.7:8.7,mid=last===2?23.2:27.1;
      const lod=distance<near*near?0:distance<mid*mid?1:2;r.artLOD=lod;
      const m=this.walkerBatch(r.style,lod);
      if(m.count>=22)continue;
      windowShop(p,this.seconds,dt,this.conversation);
      if(p.still)settleWait(p,this.seconds,dt,sample,this,city,placed,raining?1.04:.58);
      lods[lod]++;
      dummy.position.set(p.x,.015+city.heightAt(p.x,p.z),p.z);dummy.rotation.set(0,p.yaw,0);
      const s=.91+(r.id%14)*.009;dummy.scale.set(s*(.895+r.id%12*.017),s,s);
      dummy.updateMatrix();m.setMatrixAt(m.count,dummy.matrix);
      const walked=this.seconds*r.speed+r.phase;
      // Same timebase drives the route and feet, including a traffic wait.
      const phase=p.chat||p.still?-1:((walked*TAU/(1.146*s)+r.id%37)%TAU+TAU)%TAU;
      const sheltered=!p.incident&&raining&&r.id%7!==0&&r.style!==4;
      m.geometry.attributes.dye.setX(m.count,(r.id%109)/54-1);
      m.geometry.attributes.shelter.setX(m.count,sheltered?1:0);
      m.geometry.attributes.chatPose.setX(m.count,p.nod??0);
      m.geometry.attributes.stride.setX(m.count++,phase);
      if(sheltered){
        const offset=.209*s;
        dummy.position.set(p.x+(Math.cos(p.yaw)+Math.sin(p.yaw))*offset,.017+city.heightAt(p.x,p.z)+.017*Math.abs(Math.cos(phase)),p.z+(Math.cos(p.yaw)-Math.sin(p.yaw))*offset);
        dummy.rotation.set(-.054+.021*Math.sin(phase),p.yaw,.103,'YXZ');dummy.scale.set(s,s,s);
        dummy.updateMatrix();umbrellas.setMatrixAt(umbrellas.count,dummy.matrix);
        umbrellas.setColorAt(umbrellas.count++,umbrellaColors[Math.floor(r.id/6)%umbrellaColors.length]);
      }
      stamp(p,.84,1.04);placed.push(p);
    }
    this.walkers=placed;this.stats.walkers=placed.length;this.stats.umbrellas=umbrellas.count;
    this.stats.pedestrianLODs={near:lods[0],mid:lods[1],far:lods[2]};
    umbrellas.visible=umbrellas.count>0;
    if(umbrellas.visible){
      uploadStreet(umbrellas.instanceMatrix,umbrellas.count);
      uploadStreet(umbrellas.instanceColor,umbrellas.count,true);
    }
    for(const m of this.crowd){
      m.visible=m.count>0;
      if(m.visible){
        const a=m.geometry.attributes;
        uploadStreet(m.instanceMatrix,m.count);
        uploadStreet(a.stride,m.count);
        uploadStreet(a.shelter,m.count,true);
        uploadStreet(a.chatPose,m.count,true);
        uploadStreet(a.dye,m.count,true);
      }
    }
    const traffic=[];
    for(const p of cars){
      if(traffic.length>=(quality==='low'?3:7)&&(!p.r.station||p.distance>16*16||traffic.length===7))continue;
      if(traffic.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<20))continue;
      if(placed.some(q=>(q.x-p.x)**2+(q.z-p.z)**2<2.3))continue;
      traffic.push(p);
    }
    // Keep each car's paint variant stable across distance sorting.
    const assigned=new Set();
    for(const p of traffic){
      const found=this.cars.find(c=>c.userData.route===p.r);
      if(found){p.object=found;assigned.add(found);}
    }
    for(const p of traffic){
      const car=p.object||this.cars.find(c=>!assigned.has(c));assigned.add(car);
      p.object=car;car.userData.route=p.r;car.visible=true;this.drive?.attachNPC(p);car.position.set(p.x,.015,p.z);car.rotation.y=p.yaw+Math.PI;
      stamp(p,2.45,5.1);
    }
    for(const c of this.cars)if(!assigned.has(c)){c.visible=false;c.userData.route=null;}
    for(const p of this.drive?.owned??[])if(p.object.visible)stamp(p,2.45,5.1);
    this.traffic=traffic;this.stats.vehicles=traffic.length;this.nearCars=traffic.slice(0,2);
    uploadStreet(shadow.instanceMatrix,shadow.count);
  }
}
