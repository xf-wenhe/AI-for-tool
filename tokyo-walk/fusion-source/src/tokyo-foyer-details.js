import * as THREE from 'three';

// Original street-scale foyers. No photographed shop signs or interiors.
// 4 x 4 bilingual plates, 6 prints and 2 bookcase fronts on one shared sheet.
const plates=[
  ['総合受付','INFORMATION','#25434e'],['来館受付','VISITOR CHECK-IN','#25434e'],
  ['打ち合わせ','MEETING SPACE','#25434e'],['執務室','WORKSPACE','#25434e'],
  ['フロント','RECEPTION','#54332e'],['ラウンジ','LOUNGE','#54332e'],
  ['客室','GUEST ROOMS','#54332e'],['お荷物','LUGGAGE','#54332e'],
  ['本の返却','BOOK RETURN','#365645'],['閲覧席','READING AREA','#365645'],
  ['日本の建築','ARCHITECTURE','#365645'],['小説・随筆','LITERATURE','#365645'],
  ['街の断片','CITY FRAGMENTS','#292e32'],['彫刻と余白','FORM AND SPACE','#292e32'],
  ['ロッカー','LOCKERS','#292e32'],['← エレベーター','ELEVATOR','#293536']
];

function print(c,i){
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const path=(points,col)=>{
    c.fillStyle=col;c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.closePath();c.fill();
  };
  if(i>=6){
    // A differently packed column of books, with the shelves built in 3D.
    const colors=['#374a50','#964232','#dbb780','#abb3a9','#decfaa','#433a32','#bbc3bb','#465a42'];
    rect(0,0,256,256,'#453630');
    for(let row=0;row<5;row++){
      let x=2;
      for(let j=0;x<246;j++){
        const n=(j*31+row*103+i*23+j*j)%61,y=51*(row+1)-2;
        const w=Math.min(248-x,6+n%13),h=31+(n%16);
        if(n%13!==3){
          rect(x,y-h,w,h,colors[n%colors.length]);
          rect(x,y-7,w,2,'#ede5ca');
          if(w>9)rect(x+w*.45,y-h+4,1,h*.45,'#e4d9bd');
        }
        x+=w+1;
      }
    }
    return;
  }
  const night=i%2,ink=night?'#18283c':'#384842',paper=night?'#314d68':'#ecd5af';
  const mist=night?'#667c8a':'#9ba492',red=night?'#ffaf65':'#c35035';
  rect(0,0,256,256,paper);
  c.fillStyle=red;c.beginPath();c.arc(i%3===1?54:172,63,27,0,2*Math.PI);c.fill();
  if(i<2){
    // Skyline and an elevated line cutting across the picture.
    for(let n=0;n<13;n++)rect(22*n,94+(n*17)%46,20,133,mist);
    for(const x of [32,62]){
      rect(x,25,27,176,ink);rect(x+2,19,23,7,ink);
      for(let j=0;j<5;j++)rect(x+3+5*j,34,1,118,paper);
    }
    rect(0,199,256,57,ink);
    path([[0,186],[256,111],[256,139],[0,210]],ink);
    for(let x=100;x<265;x+=49)rect(x,187-x*.25,12,85,ink);
    for(let x=110;x<245;x+=35)rect(x,171-x*.29,33,12,red);
  }else if(i<4){
    // Reflections along the canal.
    path([[0,97],[46,125],[135,74],[256,136],[256,256],[0,256]],mist);
    path([[0,135],[61,139],[128,109],[256,148],[256,182],[0,167]],ink);
    rect(0,156,256,100,night?'#263b58':'#80a29e');
    for(let n=0;n<24;n++)rect((n*113)%256,164+3*n,10+n%17,2,n%2?mist:paper);
    for(let n=0;n<8;n++)rect(46-n%3*6,169+7*n,15+n*2,3,red);
    for(let x=130;x<246;x+=28)rect(x,124+(x%33),4,9,red);
  }else{
    // Rain, a narrow alley and lanterns.
    for(const s of [-1,1]){
      const edge=s<0?0:256;
      path([[edge,0],[edge,256],[edge-s*107,177],[edge-s*107,122]],ink);
      for(let j=1;j<6;j++)rect(edge-s*19*j-3,112+10*j,7,26-j*3,j%2?red:mist);
    }
    for(let n=0;n<60;n++)rect(n*89%256,n*23%256,1,10+n%9,'#c9c6ad');
    for(let n=0;n<8;n++)rect(73-n*4,173+9*n,8+n,2,red);
  }
}
let sheet;
function surface(){
  if(sheet)return sheet;
  const image=document.createElement('canvas');image.width=image.height=1024;
  const c=image.getContext('2d');if(!c)return null;
  plates.forEach(([title,sub,color],i)=>{
    const x=i%4*256,y=(i>>2)*128;
    c.fillStyle=color;c.fillRect(x,y,256,128);
    c.fillStyle='#fff5db';c.textAlign='center';
    c.font='600 34px "Yu Gothic","Meiryo","Microsoft YaHei",sans-serif';
    c.fillText(title,x+128,y+62,216);
    c.font='600 15px Arial,sans-serif';c.fillText(sub,x+128,y+91,212);
  });
  for(let i=0;i<8;i++){
    c.save();c.translate(i%4*256,512+(i>>2)*256);
    c.beginPath();c.rect(0,0,256,256);c.clip();print(c,i);c.restore();
  }
  const tex=new THREE.CanvasTexture(image);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=2;
  sheet=new THREE.MeshBasicMaterial({map:tex,toneMapped:false});
  return sheet;
}

// Quads share one draw per active room. The world owns the transient geometry;
// only the single fixed atlas/material lives across floor changes.
function decals(root){
  const positions=[],uv=[],indices=[];
  function face(i,x,y,z,w,h,side=0){
    const k=positions.length/3,u=i%4*256,dh=i<16?128:256,v=i<16?(i>>2)*128:512+((i-16)>>2)*256;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      positions.push(x+(side?0:a*w/2),y+b*h/2,z+side*a*w/2);
      uv.push((u+(a>0?253:3))/1024,1-(v+(b>0?3:dh-3))/1024);
    }
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  function finish(){
    if(!indices.length||!root||typeof document==='undefined')return;
    const mat=surface();if(!mat)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);
    const m=new THREE.Mesh(g,mat);m.name='foyer-graphics';
    m.userData.ownedGeometry=true;root.add(m);
  }
  return {face,finish};
}

export function detailPublicRoom(api){
  const {type,width,depth,W,D,seed=0,floor=0,storeys=1,entranceWidth=1.58,root,box,hit,architecture}=api;
  const office=type==='office',hotel=type==='hotel',books=type==='library',art=type==='gallery';
  if(!office&&!hotel&&!books&&!art)return false;

  const {face,finish}=decals(root);
  const variant=((seed>>>0)+floor*3)%12;
  const back=api.back??Math.max(.62,Math.min(depth*.3,1.7));
  // From +Z towards -Z. Never furnish the inward swing or the left lift lobby.
  const rear=-D+.24;
  const left=storeys>1?-D+back*.83+.91:rear;
  const swing=entranceWidth+.09;
  const front=D-(floor ? .32:books?Math.max(1.30,swing<1.42?swing+.14:swing/2+.14):1.25);
  const span=front-rear,west=front-left;
  const title=office?(floor?3:0):hotel?(floor?6:4):books?9:floor?13:12;
  const fabric=hotel?(variant%2?'wine':'green'):variant%2?'blue':'green';
  const wood=hotel?'cedar':'oak';

  // In s-relative wall placements, a positive distance goes into the room.
  function wall(s,z,inset,y,w,h,thick,col){
    box(s*(W-inset),y,z,thick,h,w,col);
  }
  function plate(i,s,z,y,w){
    wall(s,z,.099,y,w+.03,w*.48,.025,'black');
    face(i,s*(W-.115),y,z,w,w*.454,s);
  }
  function picture(s,z,size,i){
    wall(s,z,.103,1.51,size,size,.038,'black');
    wall(s,z,.127,1.51,size-.04,size-.04,.01,'white');
    face(16+i%6,s*(W-.136),1.51,z,size*.816,size*.816,s);
    if(art){
      wall(s,z,.103,1.41-size/2,.205,.082,.017,'paper');
      wall(s,z,.115,1.418-size/2,.132,.008,.009,'black');
    }
  }
  function sofa(s,inset,z,len){
    const seats=Math.max(1,Math.floor(len/.58)),l=(len-.112)/seats;
    wall(s,z,inset,.203,len-.07,.28,.57,'black');
    for(let i=0;i<seats;i++){
      const t=z+(i-(seats-1)/2)*l;
      wall(s,t,inset+.065,.393,l-.016,.155,.53,fabric);
      wall(s,t,inset-.25,.566,l-.016,.484,.155,fabric);
    }
    for(const a of [-1,1])wall(s,z+a*(len-.064)*.5,inset,.435,.064,.335,.648,wood);
    hit(s*(W-inset),z,.664,len);
  }
  function coffee(s,inset,z){
    wall(s,z,inset,.203,.44,.36,.32,'black');
    wall(s,z,inset,.4,.84,.052,.48,wood);
    box(s*(W-inset),.439,z-.13,.21,.027,.29,'paper',.18);
    box(s*(W-inset),.455,z-.13,.21,.006,.29,fabric,.18);
    hit(s*(W-inset),z,.48,.84);
  }
  function locker(s,z,len){
    const n=Math.max(1,Math.floor(len/.4)),step=len/n;
    wall(s,z,.31,.876,len,1.75,.4,'black');
    for(let a=0;a<n;a++)for(let b=0;b<3;b++){
      const t=z+(a+.5-n/2)*step,y=.354+b*.533;
      wall(s,t,.519,y,step-.012,.518,.018,'stone');
      wall(s,t+s*(step*.5-.07),.537,y,.038,.102,.014,'black');
    }
    plate(art?14:7,s,z,1.987,Math.min(.74,len));
    hit(s*(W-.33),z,.44,len);
  }
  function desk(s,z,n,reading){
    // Seated height, partitions, seat pan and back; both book and PC face inward.
    const len=n*1.06;
    wall(s,z,.455,.734,len,.057,.65,wood);
    for(let i=0;i<=n;i++)wall(s,z+(i-n/2)*1.06,.455,.368,.039,.734,.59,'black');
    for(let i=0;i<n;i++){
      const t=z+(i+.5-n/2)*1.06;
      if(i)wall(s,t-.53,.455,.95,.03,.392,.634,'paper');
      if(reading){
        wall(s,t,.517,.778,.38,.031,.243,'wine');
        for(const a of [-1,1])wall(s,t+a*.092,.517,.799,.176,.017,.226,'paper');
        wall(s,t-.351,.262,.946,.024,.366,.024,'black');
        wall(s,t-.351,.361,1.136,.071,.045,.253,'green');
        wall(s,t-.351,.362,1.107,.06,.009,.231,'light');
      }else{
        wall(s,t,.333,.871,.086,.214,.069,'steel');
        wall(s,t,.318,1.103,.53,.318,.054,'black');
        wall(s,t,.349,1.103,.488,.27,.013,'glass');
        wall(s,t,.61,.779,.344,.03,.13,'black');
      }
      wall(s,t,1.01,.224,.06,.45,.06,'steel');
      wall(s,t,1.01,.042,.362,.06,.328,'black');
      wall(s,t,1.01,.443,.423,.094,.41,fabric);
      wall(s,t,1.192,.63,.419,.376,.061,fabric);
    }
    hit(s*(W-.455),z,.65,len);
    for(let i=0;i<n;i++)hit(s*(W-1.012),z+(i+.5-n/2)*1.06,.427,.423);
  }

  // Eye-level identity from the threshold. The lift arrow is never present
  // in single-level rooms. The rear panel does not project into the floor path.
  const nameWidth=Math.min(W*1.2,1.32);
  box(0,1.532,-D+.105,nameWidth+.05,nameWidth*.475,.026,'black');
  face(title,0,1.532,-D+.124,nameWidth,nameWidth*.45);
  if((hotel||office)&&width>=3.8){
    for(const s of [-1,1])for(let i=0;i<4;i++){
      const x=s*(.773+.108*i);
      box(x,1.332,-D+.112,.052,2.43,.035,hotel?'cedar':'steel');
    }
  }
  if(storeys>1){
    box(0,2.175,-D+.105,.86,.402,.026,'black');
    face(15,0,2.175,-D+.124,.834,.38);
  }
  // Vestibules thinner than a kiosk retain only flush information graphics.
  if(width<2.24||span<.91){
    if(width>=1.53&&span>.55){
      if(art)picture(1,(front+rear)/2,Math.min(.76,span),variant);
      else plate(books?8:hotel?(floor?6:5):floor?2:1,1,(front+rear)/2,1.46,Math.min(.69,span-.03));
    }
    finish();return true;
  }

  function counter(z,len,serviceLane){
    // Shallow sites take an automated kiosk. A staffed desk needs real room
    // behind it and a way in from the side; do not compress it to doll scale.
    const slim=width<3.04,thick=slim ? .352:.62,edge=serviceLane?1.12:.112;
    const inset=edge+thick/2,y=books ? .838:hotel ? .973:.918;
    const base=books?'green':hotel?'cedar':fabric;
    wall(1,z,inset,.083,len-.13,.161,thick-.08,'black');
    wall(1,z,inset,y/2+.049,len-.036,y-.161,thick-.041,base);
    wall(1,z,inset,y,len,.066,thick+.024,hotel?'paper':'oak');
    hit(W-inset,z,thick+.024,len);
    if(books){
      wall(1,z,inset+thick/2-.009,.645,.448,.107,.027,'black');
      wall(1,z,inset+thick/2+.012,.596,.462,.021,.061,'steel');
      for(let i=0;i<3;i++)wall(1,z+.193,inset,y+.055+i*.044,.21,.044,.266,['wine','paper','blue'][i]);
      plate(8,1,z,1.68,Math.min(.91,len-.08));
    }else{
      const t=z-len*.225;
      wall(1,t,inset,y+.121,.064,.184,.053,'steel');
      wall(1,t,inset,y+.29,.38,.252,.067,'black');
      wall(1,t,inset+.039,y+.29,.338,.215,.016,'glass');
      wall(1,z+len*.233,inset,y+.059,.242,.052,.169,'black');
      wall(1,z+len*.233,inset,y+.093,.18,.018,.124,'paper');
      if(hotel){
        // Slatted timber face with a brass reveal.
        const n=Math.floor(len/.097);
        for(let j=0;j<n;j++)wall(1,z+(j+.5-n/2)*.097,edge+thick-.007,.533,.03,.715,.029,'oak');
        wall(1,z,edge+thick+.008,.876,len-.026,.027,.016,'gold');
      }
      if(serviceLane){
        wall(1,z,.102,1.276,len+.19,2.5,.032,hotel?'cedar':'tile');
        face(title,W-.123,1.815,z,1.03,.47,1);
      }else plate(hotel?4:floor?2:1,1,z,1.734,Math.min(.97,len-.05));
      if(!slim)face(hotel?4:floor?2:1,W-inset,.59,z+len*.5-.013,.50,.228);
    }
  }

  function stacks(s,start,end){
    const count=Math.min(6,Math.floor((end-start)/.825));
    if(!count)return;
    const w=Math.min(1.12,(end-start)/count),len=count*w,z=(start+end)/2;
    wall(s,z,.245,.965,len,1.93,.289,'cedar');
    for(let j=0;j<count;j++){
      const t=z+(j+.5-count/2)*w;
      face(22+(j+variant)%2,s*(W-.394),.997,t,w-.025,1.784,s);
    }
    for(let j=0;j<=count;j++)wall(s,z+(j-count/2)*w,.255,.964,.027,1.92,.318,'oak');
    for(let j=0;j<=5;j++)wall(s,z,.262,.105+j*.357,len,.037,.328,'oak');
    hit(s*(W-.266),z,.336,len+.027);
    plate(s<0?10:11,s,z,2.176,Math.min(.781,len));
  }
  function pictures(s,start,end){
    const n=Math.min(4,Math.floor((end-start)/1.49));
    for(let j=0;j<n;j++){
      const z=start+(end-start)*(j+.5)/n;
      picture(s,z,.91+(variant+j)%3*.081,variant+j+(s<0?2:0));
    }
  }
  function gallery(){
    const storage=width>=4.6&&west>=4.36;
    if(storage)locker(-1,front-.62,1.16);
    for(const s of [-1,1]){
      const start=s<0?left:rear,end=front-(s<0&&storage?1.52:0);
      if(end-start<1.49){
        if(end-start>.69)picture(s,(start+end)/2,Math.min(.92,end-start-.08),variant+(s<0?2:0));
      }else pictures(s,start,end);
    }
    if(width>=5.8&&span>=3.22){
      // Offset the work so a viewer can stand opposite it, with circulation
      // on either side and no pedestal on the entrance / elevator sightline.
      const x=W*.465,z=rear+span*.482;
      box(x,.423,z,.64,.846,.64,'white');hit(x,z,.64,.64);
      for(let k=0;k<5;k++){
        const a=k*(floor ? .51:.292)+variant*.2;
        box(x+.088*Math.sin(a),.93+k*.168,z,.316,.168,.257,k===2?'gold':floor?'steel':'wine',a);
      }
      if(width>=7.42&&west>=3.42){
        const xx=-W*.492,t=left+west*.48;
        box(xx,.43,t,.525,.078,1.61,'oak');
        for(const d of [-.578,.578])box(xx,.198,t+d,.424,.389,.096,'black');
        hit(xx,t,.525,1.61);
      }
    }
  }
  function library(){
    const returns=floor===0;
    const end=front-(returns?1.28:0);
    if(returns){
      const l=Math.min(1.08,span-.03);
      counter(front-l*.5,l,false);
    }
    const n=width>=4.18?Math.min(4,Math.floor((end-rear)/1.12)):0;
    if(n>0){
      desk(1,rear+n*.53,n,true);
      plate(9,1,rear+.53,1.615,.811);
    }
    // Smaller reading nooks have a writing ledge and a tucked-in stool.
    const perch=!n&&width>=3.21&&end-rear>1.04;
    if(perch){
      const z=rear+.49;
      wall(1,z,.322,.736,.95,.058,.435,'oak');
      for(const a of [-1,1])wall(1,z+a*.417,.32,.358,.042,.706,.345,'cedar');
      wall(1,z,.339,.782,.32,.032,.223,'paper');
      wall(1,z,.721,.219,.063,.419,.063,'black');
      wall(1,z,.721,.046,.302,.071,.289,'black');
      wall(1,z,.721,.447,.342,.069,.327,'green');
      hit(W-.322,z,.435,.95);hit(W-.721,z,.327,.342);
      plate(9,1,z,1.63,.715);
    }
    stacks(1,rear+(n?n*1.06+.32:perch?1.23:.02),end);
    stacks(-1,left+.03,front-.03);
    if(width>7.4&&west>=4){
      // Front-facing recent acquisitions, lower than the sightline to the exit.
      const x=-W*.46,z=left+west*.5;
      box(x,.435,z,.58,.865,1.74,'cedar');
      box(x,.899,z,.66,.066,1.816,'oak');
      for(let j=0;j<5;j++){
        const t=z+(j-2)*.322;
        box(x,.953,t,.282,.042,.221,j%2?'wine':'green');
        box(x,.98,t,.229,.013,.183,'paper');
      }
      hit(x,z,.66,1.816);
    }
  }
  function guestHall(){
    const seat=width>=3.04&&span>=4.08;
    for(const s of [-1,1]){
      const lo=s<0?left:rear,len=front-lo-(seat&&s>0?1.65:0);
      const n=Math.min(5,Math.floor(len/1.82));
      if(!n){if(len>.89)picture(s,lo+len/2,.742,variant);continue;}
      for(let j=0;j<n;j++){
        const z=lo+len*(j+.5)/n;
        wall(s,z,.107,1.061,1.016,2.122,.039,'black');
        wall(s,z,.134,1.035,.925,2.069,.034,'cedar');
        wall(s,z+s*.329,.163,.986,.064,.233,.035,'black');
        wall(s,z+s*.285,.191,.991,.149,.029,.041,'gold');
        wall(s,z-s*.637,.135,1.44,.239,.189,.034,'black');
        wall(s,z-s*.637,.157,1.534,.198,.023,.014,'light');
      }
    }
    if(seat){
      const z=front-.701;
      sofa(1,.475,z,1.236);picture(1,z,.845,variant);
    }
  }
  function welcome(){
    // A second, accessible island on broad sites: self check-in or local leaflets.
    const x=1.652,z=front-1.046;
    box(x,.062,z,.627,.105,.696,'black');
    box(x,.498,z,.548,.783,.62,office?'stone':'cedar');
    box(x,.913,z,.632,.082,.704,'oak');
    hit(x,z,.632,.704);
    if(office){
      box(x,1.067,z,.083,.226,.096,'steel');
      box(x,1.31,z,.516,.375,.064,'black');
      face(1,x,1.31,z+.036,.475,.26);
      box(x,.974,z+.197,.226,.038,.13,'black');
    }else{
      for(const a of [-1,0,1]){
        box(x,1.083,z+a*.183,.506,.256,.043,'cedar');
        for(const b of [-1,1])box(x+b*.124,1.126,z+a*.183+.039,.209,.318,.036,a===b?'warm':'paper');
      }
    }
  }
  function leftFurnishingFits(z,length,into){
    const shaft=architecture?.stair;
    if(!shaft)return true;
    // Preserve a continuous ~0.95m bypass from the stair mouth to
    // the legacy elevator. Keep full furniture outside that span.
    if(z-D+length*.5<shaft.rear-.48||z-D-length*.5>shaft.front+.74)return true;
    return W+shaft.x0-into>=.96;
  }
  function business(){
    const rooms=office&&floor;
    if(rooms&&width>=4.18&&span>=1.12){
      const n=Math.min(6,Math.floor(span/1.12));
      desk(1,rear+n*.53,n,false);
      plate(3,1,rear+.53,1.717,.827);
      pictures(1,rear+n*1.06+.17,front);
    }else{
      const staffed=!rooms&&width>=5.18&&span>=3.11;
      const len=Math.min(staffed?2.86:1.62,span-.03,Math.max(1.26,span*.51));
      const end=front-(staffed ? .15:0),start=end-len;
      counter((start+end)/2,len,staffed);
      // Deep sites have space for a luggage bank or a second work area;
      // keep the staff entrance of a freestanding desk at least 0.96 m wide.
      const limit=start-(staffed?1.04:.182),remaining=limit-rear;
      if(hotel&&remaining>=1.11){
        const storage=Math.min(1.82,remaining);
        locker(1,rear+storage/2,storage);
        pictures(1,rear+storage+.21,limit);
      }else if(office&&width>=4.18&&remaining>=1.25){
        const n=Math.min(3,Math.floor(remaining/1.12));
        desk(1,rear+n*.53,n,false);
        pictures(1,rear+n*1.06+.17,limit);
      }else pictures(1,rear,limit);
    }
    if(!rooms&&width>=10.5&&span>3.15)welcome();
    // Leave the entire lift landing at the back; split long waiting areas
    // into conversation groups rather than stretching one sofa the room's length.
    if(width>=3.04&&west>=1.28){
      const count=Math.min(3,Math.max(1,Math.floor(west/3.54))),pitch=west/count;
      const l=Math.min(2.22,pitch-.09);
      const paired=width>=9.62&&pitch>=2.84;
      for(let j=0;j<count;j++){
        const z=left+pitch*(j+.5);
        if(leftFurnishingFits(z,l,.81))sofa(-1,.475,z,l);
        if(width>=5.32&&l>1.35&&leftFurnishingFits(z,.84,1.74))coffee(-1,1.486,z);
        if(paired)sofa(1,width-2.51,z,l);
        if(!j)plate(office?2:5,-1,z,1.575,.813);
        else picture(-1,z,.941,variant+j);
      }
    }else pictures(-1,left,front);
  }
  if(art)gallery();
  else if(books)library();
  else if(hotel&&floor)guestHall();
  else business();
  finish();
  return true;
}
