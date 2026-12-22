/* NEON//DRIFT • live street grid. One deterministic model drives footprints and art. */
(function (host) {
  'use strict';
  const T = host.THREE;
  const GRID = 96, RADIUS = 2;
  const CURB_AT=[16,39,62,80], CURB_X=7.87, CURB_RGB='#c6fdff';
  const WARDS = [
    ['星环中枢', '#58e7ff', '#ff7f72'],
    ['绯月坊', '#fd589b', '#ffd482'],
    ['碧湾港', '#45f3cb', '#a792ff'],
    ['烬光工区', '#ffa45b', '#66dfff'],
    ['光栅园', '#ae8cff', '#ff6ea6']
  ];
  const INK = ['#192942','#29335a','#383852','#213653','#303951'];
  const SIGNS = [
    ['零点食堂','ZERO  •  RAMEN','#ff554a'], ['天际线','SKYLINE  /  24H','#3dd8ef'],
    ['音轨社','RECORDS  /  33⅓','#ff69ae'], ['流星快递','FLASH  COURIER','#ffac54'],
    ['栖  岸','HOTEL   M A R E','#947cff'], ['光合商店','SYNTH  MART','#50ebbf'],
    ['镜界','OPTICS  LAB','#4eb1ff'], ['回声剧场','ECHO  CINEMA','#ff745c']
  ];
  const TAU = Math.PI * 2;
  function hash(x, z, seed) {
    let h = Math.imul(x, 0x3f48cd77) ^ Math.imul(z, 0x7bc3402d) ^ seed;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function rng(v) {
    return () => {
      v = v + 0x6d2b79f5 | 0;
      let a = Math.imul(v ^ (v >>> 15), v | 1);
      a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
      return ((a ^ a >>> 14) >>> 0) / 4294967296;
    };
  }
  function ward(x,z,seed) {
    const i = Math.floor((x + GRID) / (GRID * 2)), j = Math.floor((z + GRID) / (GRID * 2));
    return !i && !j ? 0 : 1 + hash(i,j,seed ^ 24312) % 4;
  }
  // Named sites are fixed in world coordinates. Their collision and visible props
  // come from the same authored plan even when the destination is not streamed in.
  const PLACES=Object.freeze([
    {id:'market',name:'灯汐夜市',x:27,z:-27,entryX:10,entryZ:-27},
    {id:'archive',name:'回声书库',x:-27,z:-69,entryX:-10,entryZ:-69},
    {id:'dock',name:'云轨船坞',x:69,z:-69,entryX:86,entryZ:-69},
    {id:'garden',name:'云上花房',x:69,z:-123,entryX:86,entryZ:-123},
    {id:'observatory',name:'天幕星台',x:123,z:-219,entryX:106,entryZ:-219,
      viewX:128,viewZ:-219,description:'穿过星图走到金色刻度，再朝西看。07 线会从镜环里经过。'},
    {id:'canal',name:'流光水巷',x:-165,z:27,entryX:-182,entryZ:27,
      viewX:-165,viewZ:20,description:'走过中央栈桥，去北岸廊檐下看旧港壁画，池中还有夜航的纸船。'}
  ].map(Object.freeze));
  const VENUES=[
    ...PLACES,
    {id:'booth',name:'云轨售票',x:15,z:-107.5}
  ];
  const SITE_SIGNS=[
    ['灯汐夜市','LANTERN  •  NIGHT  MARKET','#ff8054'],
    ['回声书库','ECHO  •  CITY  ARCHIVE','#9bc4ff'],
    ['云轨船坞','SKYLINE  •  DRY  DOCK','#ffbf52'],
    ['云上花房','CIRRUS  •  CONSERVATORY','#62f5b1'],
    ['霓虹烧烤','KUSHI   /   GRILL','#ff6657'],
    ['青柚冰室','POMELO   /   FROST','#75f2ca'],
    ['潮生渔铺','TIDAL   /   SEAFOOD','#7edfff'],
    ['拾味面档','UMAMI   /   NOODLES','#ffd05b'],
    ['四季鲜果','PRISM   /   PRODUCE','#f5af54'],
    ['壹号茶座','NO.  1   /   TEAHOUSE','#69eedb'],
    ['未来糕点','NOVA   /   PASTRY','#ff96b7'],
    ['红灯食堂','NIGHT   /   CANTEEN','#ff8562'],
    ['藏品索引','MEMORY  INDEX   /   A01','#b095ff'],
    ['声纹阅读','SOUND  PROFILES   /   B02','#90bcff'],
    ['口述档案','ORAL  HISTORY   /   C03','#64edff'],
    ['云轨年表','TIMETABLES   /   D04','#e4bbff'],
    ['云轨售票','TRANSIT  •  LINE  07','#fff1aa'],
    ['夜航云轨','NIGHT  EXPRESS   /   07','#5ddff4'],
    ['维护机位','SERVICE   /   02','#ffa657'],
    ['调度中心','DISPATCH   /   01','#ffe765'],
    ['水培苗床','HYDROPONICS   /   A','#54f2bd'],
    ['种子保藏','SEED  BANK   /   B','#c4fd84'],
    ['光合研究','SOLAR  LAB   /   C','#f5bfff'],
    ['雾滴循环','MIST  CYCLE   /   D','#58dcff']
  ];
  const signUV=k=>[k%4*512,Math.floor(k/4)*128,512,128];
  const artUV=k=>[k%4*512,768+Math.floor(k/4)*384,512,384];
  const floorUV=k=>[k*512,1536,512,512];

  // One atlas for all authored sites. Drawing local vector art once avoids per-frame
  // labels, font downloads, transparent document overlays or extra per-shop draws.
  function siteAtlas(c) {
    const font='"Microsoft YaHei","Noto Sans CJK SC",sans-serif';
    const fill=(x,y,w,h,t)=>{c.fillStyle=t;c.fillRect(x,y,w,h);};
    function label(t,x,y,size,col,width,face=font) {
      c.fillStyle=col;c.font='bold '+size+'px '+face;c.fillText(t,x,y,width);
    }
    function circle(x,y,r,w,col,from=0,to=TAU){
      c.beginPath();c.arc(x,y,r,from,to);c.lineWidth=w;c.strokeStyle=col;c.stroke();
    }
    const rnd=rng(0x627ca);
    c.textAlign='center';
    SITE_SIGNS.forEach(([title,sub,t],k)=>{
      const [x,y]=signUV(k);
      c.save();c.translate(x,y);
      fill(0,0,512,128,'#0c152d');
      fill(7,8,498,4,t);fill(7,115,498,3,t);
      for(const x of [11,484]) {
        fill(x,18,15,92,t+'48');fill(x,36,15,56,t);
      }
      c.shadowColor=t;c.shadowBlur=12;label(title,256,76,67,t,423);
      c.shadowBlur=0;label(sub,256,104,19,'#fff6db',427,'monospace');
      c.restore();
    });
    for(let k=0;k<8;k++) {
      const [x,y]=artUV(k),col=SITE_SIGNS[k%4][2];
      c.save();c.translate(x,y);
      fill(0,0,512,384,'#0d162c');fill(12,12,488,360,col+'38');
      fill(17,17,478,350,'#0b1630');
      if(k<4) {
        // Four engravings: paper lamp, datacore, train profile, seed pod.
        for(let j=0;j<7;j++){
          const start=j*.87+.36;
          circle(256,156,92+j*4,2,col,start,start+4.4);
        }
        if(k===0) {
          fill(232,82,48,12,'#ffeeaa');fill(232,216,48,12,'#ffeeaa');
          circle(256,155,40,36,col);
          for(let j=109;j<210;j+=16)fill(209,j,94,3,'#ffef96');
        } else if(k===1) {
          for(let j=-5;j<=5;j++){
            const h=19+Math.sin(j*.88+1.55)*21+21;
            fill(253+j*11,151-h,6,h*2,col);
          }
        } else if(k===2) {
          fill(208,102,96,95,col);fill(216,111,80,43,'#102843');
          fill(218,170,14,11,'#0c1c35');fill(280,170,14,11,'#0c1c35');
          fill(225,197,8,20,col);fill(279,197,8,20,col);
        } else {
          fill(254,117,5,102,col);
          for (const side of [-1,1])for(let j=0;j<3;j++) {
            c.beginPath();c.ellipse(256+side*24,112+34*j,29,13,-side*.67,0,TAU);
            c.fillStyle=col;c.fill();
          }
        }
        label(SITE_SIGNS[k][0],256,313,41,'#fff3cd',400);
        label(SITE_SIGNS[k][1],256,346,19,col,412,'monospace');
      } else {
        label(['ORDER  /  24H','REC  /  07','LOADING  BAY','NURSERY  LAB'][k-4],256,67,34,col,427,'monospace');
        for(let j=0;j<5;j++) {
          const y0=101+j*52;
          fill(34,y0,23,23,col);
          for(let i=0;i<20;i++)fill(74+i*16,y0+7,3+10*rnd(),7,'#e3edff');
          fill(410,y0+5,14+49*rnd(),11,col);
          fill(34,y0+33,438,2,col+'68');
        }
      }
      c.restore();
    }
    for(let k=0;k<4;k++) {
      const [x,y]=floorUV(k),col=SITE_SIGNS[k][2];
      c.save();c.translate(x,y);fill(0,0,512,512,['#3f323e','#232b49','#34394b','#233d4b'][k]);
      for(let j=0;j<16;j++)for(let i=0;i<16;i++){
        const p=i*32,q=j*32;
        fill(p+1,q+1,31,31,rnd()>.5?'#495a7555':'#6b6e851c');
        fill(p+3,q+2,2,2,'#acbdd249');
      }
      for(let j=0;j<4;j++){
        c.save();c.translate(256,256);c.rotate(j*Math.PI/2);
        for(const side of [-1,1]){
          fill(side*47,58,2,193,col+'a9');fill(side*42,63,1,172,'#ecd8b466');
          for(let y=67;y<220;y+=23)fill(side*39,y,2,7,col+'9a');
        }
        for(let i=0;i<3;i++) {
          c.beginPath();c.moveTo(-15,236-8*i);c.lineTo(0,230-8*i);c.lineTo(15,236-8*i);
          c.strokeStyle=col;c.lineWidth=2;c.stroke();
        }
        c.restore();
      }
      circle(256,256,71,2,col+'bc');circle(256,256,63,2,col+'9a');
      circle(256,256,52,1,col+'a6');
      label('0'+(k+1),256,269,42,col+'d4',81,'monospace');
      c.restore();
    }
  }

  // The outer districts share a small second atlas. All coordinates below refer to
  // the 2048-unit design space used by Panels, not to the backing texture's size.
  const expoSign=n=>[n*1024,0,1024,256];
  const expoLabel=n=>[512*(n%4),256+Math.floor(n/4)*128,512,128];
  const expoMural=n=>[n*512,512,512,512];
  const expoDeck=n=>[n*1024,1024,1024,1024];
  function exhibitionAtlas(c,size) {
    c.scale(size/2048,size/2048);
    const rnd=rng(71094),ink='#0d1830',pale='#e9faff',gold='#ffc572';
    const mint='#72ffd9',blue='#70d7ff',rose='#ff8c88',violet='#bc92ff';
    const font='"Microsoft YaHei","Noto Sans CJK SC",sans-serif';
    c.textAlign='center'; c.textBaseline='middle';
    function fill(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h);}
    function txt(x,y,w,px,msg,col,face=font) {
      c.font='bold '+px+'px '+face;c.fillStyle=col;c.fillText(msg,x,y,w);
    }
    function circle(x,y,r,col,width=0,a=0,b=TAU) {
      c.beginPath();c.arc(x,y,r,a,b);
      if(width===0){c.fillStyle=col;c.fill();}
      else {c.strokeStyle=col;c.lineWidth=width;c.stroke();}
    }
    function line(points,tint,width=0) {
      c.beginPath();for(const [x,y] of points)c.lineTo(x,y);
      if(width){c.strokeStyle=tint;c.lineWidth=width;c.stroke();}
      else {c.closePath();c.fillStyle=tint;c.fill();}
    }
    function title(where,title,latin,tint) {
      const [x,y,w,h]=where;
      c.save();c.translate(x,y);c.scale(w/512,h/128);
      fill(0,0,512,128,ink);fill(4,4,504,120,tint);fill(9,9,494,110,'#132345');
      for(const u of [19,487]){
        fill(u,20,6,81,tint);fill(u,23,6,17,pale);fill(u,95,6,11,pale);
      }
      txt(256,50,430,61,title,tint);
      txt(256,97,451,20,latin,pale,'monospace');
      c.restore();
    }
    title(expoSign(0),'天幕星台','ORBITAL   /   OBSERVATORY',gold);
    title(expoSign(1),'流光水巷','TIDELIGHT   /   GALLERY',mint);
    [
      ['星图阅览','STELLAR   /   ATLAS',blue],['西向观测','WEST   /   LINE  07',gold],
      ['旧港印记','PORT   /   MEMORIES',rose],['回游灯船','PAPER   /   FLOTILLA',mint],
      ['逐光而行','FOLLOW   /   THE  LIGHT',violet],['远航列车','TRANSIT   /   07',blue],
      ['潮起潮落','TIDAL   /   LEAVES',mint],['群星入海','NIGHT   /   SAILS',rose]
    ].forEach((p,n)=>title(expoLabel(n),...p));
    for(let k=0;k<4;k++){
      c.save();c.translate(k*512,512);
      fill(0,0,512,512,ink);
      const sky=c.createLinearGradient(0,0,0,512);
      sky.addColorStop(0,k<2?'#13294e':'#124957');
      sky.addColorStop(1,k<2?'#493675':'#672e62');
      fill(9,9,494,494,sky);
      for(let j=0;j<96;j++)circle(20+rnd()*472,32+rnd()*350,.48+2.05*rnd(),pale+'c2');
      if(k<2){
        for(let j=0;j<5;j++)circle(256,217,69+26*j,blue+'7b',2,.3*j,.3*j+5.82);
        if(k===0){
          const graph=[[69,263],[157,180],[218,239],[247,131],[330,177],[392,73],[445,153]];
          line(graph,gold,5);
          for(const [x,y] of graph){circle(x,y,20,gold+'59');circle(x,y,9,pale);}
        }else{
          circle(256,216,123,gold);
          circle(292,184,109,'#1b2549');
          c.save();c.translate(256,210);c.rotate(-.45);c.scale(1,.27);
          circle(0,0,204,rose,11,-.22,Math.PI*1.05);c.restore();
        }
      } else {
        // Two original prints: last ferry and the river carp.
        circle(k===2?182:310,164,121,k===2?rose:gold);
        if(k===2) {
          for(let j=0;j<33;j++){
            const h=rnd()*115+21;fill(14+j*14.7,265-h,14,h,ink);
            fill(19+j*14.7,278-h,3,18,gold);
          }
          line([[75,313],[404,313],[341,360],[148,360]],mint);
          line([[221,123],[221,294],[95,294]],pale);
          line([[233,117],[387,294],[233,294]],gold);
        } else {
          c.save();c.translate(254,215);c.rotate(.09);
          line([[-88,28],[-181,-67],[-163,25],[-201,104]],rose);
          line([[-123,25],[-46,-47],[99,-64],[174,-11],[112,40],[-65,73]],pale);
          line([[-127,26],[63,21],[99,-64],[-46,-47]],rose);
          line([[-51,14],[-74,96],[32,38]],gold);
          circle(116,-18,11,ink);c.restore();
          for(let j=0;j<3;j++){
            c.beginPath();c.moveTo(35,322+j*20);c.bezierCurveTo(202,271+j*20,276,355+j*20,477,297+j*20);
            c.strokeStyle=mint;c.lineWidth=6;c.stroke();
          }
        }
      }
      fill(17,400,478,94,ink);
      txt(256,431,430,36,['启明星图','月影偏航','最后一班船','归流'][k],pale);
      txt(256,472,430,20,['NORTH  /  STARS','WEST  /  MOON','OLD  PORT  /  01','OLD  PORT  /  02'][k],k<2?gold:mint,'monospace');
      c.restore();
    }
    for(let k=0;k<2;k++){
      c.save();c.translate(k*1024,1024);
      fill(0,0,1024,1024,k?'#573f4a':'#223055');
      for(let x=0;x<1024;x+=k?128:64)for(let y=0;y<1024;y+=k?16:64){
        const tint=k?(rnd()>.5?'#88605a':'#775453'):(rnd()>.5?'#334061':'#374468');
        fill(x+1,y+1,k?126:62,k?14:62,tint);
      }
      if(k&&host.CityOptics) {
        const m=1024/31.66;
        // Fine wet wood grain and a baked irradiance field from the 22 lamps
        // over the two promenade eaves. No per-frame light or extra pass.
        const grain=rng(72654);
        for(let i=0;i<2450;i++) {
          const x=grain()*1024,y=grain()*1024,len=3+grain()*34;
          fill(x,y,Math.min(len,1024-x),.38+grain()*.79,i%3?'#ebbd9b12':'#17203423');
        }
        for(const side of [-1,1]){
          const y=512+side*10.64*m, top=512+side*12.74*m;
          const band=c.createLinearGradient(0,top-side*4.5*m,0,top+side*3.0*m);
          band.addColorStop(0,'#11223b00');band.addColorStop(.61,'#13233851');
          band.addColorStop(1,'#18263c8f');
          c.fillStyle=band;c.fillRect(0,Math.min(top-side*4.5*m,top+side*3*m),1024,7.5*m);
          for(let i=-5;i<=5;i++) {
            const x=512+i*2.67*m, r=4.88*m, tint=i%2?'245,152,122':'113,238,202';
            const lamp=c.createRadialGradient(x,y,0,x,y,r);
            // E(r) ∝ h/(r²+h²)^(3/2), tapered continuously at the bake edge.
            lamp.addColorStop(0,'rgba('+tint+',.132)');lamp.addColorStop(.45,'rgba('+tint+',.078)');
            lamp.addColorStop(.78,'rgba('+tint+',.034)');lamp.addColorStop(1,'rgba('+tint+',0)');
            c.fillStyle=lamp;c.fillRect(x-r,y-r,r*2,r*2);
          }
        }
      }
      for(let j=0;j<4;j++){
        c.save();c.translate(512,512);c.rotate(j*Math.PI/2);
        for(const s of [-1,1]){
          fill(s*99,133,4,379,k?mint:blue);
          for(let m=0;m<7;m++)fill(s*86,154+51*m,4,11,gold);
        }
        line([[-23,470],[0,454],[23,470]],pale,4); c.restore();
      }
      if(k===0) {
        circle(512,512,233,'#243550');
        for(let j=0;j<7;j++)circle(512,512,51+29*j,j===6?gold:blue+'78',j===6?5:2);
        for(let j=0;j<48;j++){
          c.save();c.translate(512,512);c.rotate(j*TAU/48);
          fill(-2,203,4,j%4===0?27:12,gold);c.restore();
        }
        for(let j=0;j<148;j++){
          const a=rnd()*TAU,d=rnd()*181;
          circle(512+Math.sin(a)*d,512+Math.cos(a)*d,1+rnd()*3,pale);
        }
        line([[460,512],[540,481],[520,512],[540,543]],gold);
        circle(672,512,21,gold,5);txt(672,567,130,23,'07  /  W',gold,'monospace');
      }else{
        circle(512,512,128,'#284759');circle(512,512,120,mint,3);
        for(let j=0;j<6;j++)circle(512,512,47+j*9,j%2?gold:rose,5,.67*j,.67*j+3.9);
        // Reuse the hidden north-west corner of the deck atlas for the four
        // water surfaces; these UVs sit strictly below opaque pool frames.
        c.save();c.beginPath();c.rect(87,94,277,261);c.clip();
        const ripple=c.createLinearGradient(0,94,0,355);
        ripple.addColorStop(0,'#12677b');ripple.addColorStop(.38,'#15465f');ripple.addColorStop(1,'#216e83');
        fill(87,94,277,261,ripple);
        for(let j=0;j<57;j++) {
          const x=88+rnd()*258,y=95+rnd()*255;
          const col=j%3?mint:rose;
          fill(x,y,5+rnd()*33,rnd()*4,col+'44');
          if(j%9===0)circle(x,y,14+rnd()*13,mint+'5a',2,.28,5.58);
        }
        for(const x of [144,306]){
          for(let y=106;y<343;y+=12){
            const w=(1+rnd())*(9+7*Math.sin(.07*y));
            fill(x-w*.5+rnd()*8,y,w,2+5*rnd(),(x===144?gold:mint)+'5f');
          }
        }
        c.restore();
      }
      c.restore();
    }
  }

  // The two galleries have open cardinal sightlines and sit at grade. The
  // observatory's stepped ribs sit OUTSIDE the route; no jump or camera warp.
  function discoverySpace(index,frame,deck,plan) {
    const ink='#18213b',navy='#244a68',blue='#72dfff';
    const mint='#6fffd9',gold='#ffc570',rose='#ff887e',violet='#c99aff';
    const zone=index-4;
    plan.exhibition=true;
    plan.decals.push([0,.002,0,0,1,31.66,31.66,expoDeck(zone),'#ffffff',true]);
    function board(f,x,y,z,w,h,rect,col) {
      f.box(x,y,z-.12,w+.22,h+.21,.24,ink);
      f.panel(x,y,z+.018,w,h,rect);
      f.glow(x,y,z+.06,w*1.54,h*1.48,col);
    }
    function entrance(f,k,y,accent) {
      for(const s of [-1,1]){
        f.solid(s*4.41,y/2,15.33,.39,y,.51,navy);
        f.box(s*4.41,y/2,15.61,.11,y-.19,.08,accent);
        f.box(s*4.41,1.28,15.33,.52,.27,.6,ink);
      }
      f.box(0,y,15.23,10.74,.29,1.05,navy);
      f.box(0,y+.18,15.23,11.08,.09,1.11,accent);
      board(f,0,y-.17,15.87,7.83,1.96,expoSign(k),accent);
    }
    if(zone===0) {
      const west=frame(-1,0);
      entrance(west,0,4.64,gold);
      // Sight through the crown from x=128 towards the crossing at x=96.
      // An offset inner dial visually follows the actual height of line 07.
      const dial=(z,y,r,t,depth,n,tint,notches=false)=>{
        for(let j=0;j<n;j++) {
          if(notches&&j%3===1)continue;
          const a=j*TAU/n;
          const size=2*r*Math.tan(Math.PI/n);
          west.box(r*Math.cos(a),y+r*Math.sin(a),z,size+.025,t,depth,tint,a+Math.PI/2);
        }
      };
      dial(9.48,9.61,5.47,.81,.72,48,navy);
      dial(9.48,9.61,5.01,.13,.84,48,gold);
      dial(9.48,9.61,5.72,.14,.83,48,blue,true);
      dial(9.46,9.61,6.18,.17,.27,32,violet,true);
      for(const s of [-1,1]) {
        west.solid(s*6.41,5.03,9.47,1.24,10.06,1.34,ink);
        west.box(s*6.41,5.37,9.47,.34,9.5,1.38,gold);
        west.box(s*6.41,10.19,9.47,1.46,.38,1.51,blue);
        west.box(s*7.95,5.01,9.48,9.8,.39,.74,navy,-s*1.21);
        west.solid(s*9.63,.6,9.48,1.73,1.2,1.53,ink);
        west.box(s*9.63,1.26,9.48,1.87,.12,1.66,blue);
        // Two public observing scopes, with lenses angled above the buildings.
        const x=s*8.1;
        deck.solid(7.9,.31,x,3.26,.62,3.04,navy);
        deck.box(7.9,.63,x,3.3,.12,3.09,gold);
        deck.box(7.9,1.58,x,.48,1.96,.67,ink);
        deck.box(7.9,2.78,x,3.71,1.16,1.15,'#677a9a',-.32);
        deck.box(7.9,2.78,x,1.08,1.32,1.35,ink,-.32);
        deck.box(6.35,3.29,x,.34,1.36,1.38,gold,-.32);
        deck.box(6.07,3.38,x,.28,1.06,1.09,blue,-.32);
        deck.box(9.48,2.24,x,.72,.45,.53,ink,-.32);
        for(let j=0;j<3;j++) {
          // Terraces step up beyond the glass parapet, leaving the floor level.
          const y=.39+j*.59,x=s*(11.21+j*1.53);
          for(const side of [-1,1]){
            deck.solid(side*7.15,y,x,5.53,2*y,1.48,j%2?navy:ink);
            deck.box(side*7.15,y*2+.035,x,5.55,.07,1.49,j===2?gold:blue);
          }
        }
        const inner=frame(0,-s);
        board(inner,0,5.44,-14.45,5.21,5.21,expoMural(s===1?0:1),blue);
        for(const side of [-1,1]) {
          inner.solid(side*3.43,5.12,-14.63,.19,10.24,.33,navy);
          inner.box(side*3.43,5.54,-14.44,.09,9.43,.08,violet);
        }
        inner.box(0,10.07,-14.64,7.19,.39,.35,navy);
      }
      const east=frame(1,0);
      entrance(east,0,5.38,blue);
      for(const s of [-1,1]) {
        east.solid(s*9.7,1.81,13.61,6.16,3.62,.65,ink);
        board(east,s*9.7,2.06,13.98,5.85,1.46,expoLabel(s>0?4:5),gold);
        board(west,-s*9.7,2.11,-13.2,5.8,1.45,expoLabel(s>0?0:1),blue);
      }
      return;
    }
    // An open cross-shaped causeway and perimeter promenade. The four inset
    // pools have visible coping and rails matching their exact collision boxes.
    for(const s of [-1,1])for(const u of [-1,1]){
      const x=s*8.64,z=u*8.64;
      deck.solid(x,.046,z,9.43,.092,9.04,'#144c60');
      deck.box(x,.096,z,9.17,.032,8.78,'#146578');
      // Legacy standalone world tests/loaders still get the old water art.
      if(!host.CityOptics)plan.decals.push([x,.119,z,0,1,9.11,8.69,[1111,1118,277,261],'#ffffff',true]);
      for(const sign of [-1,1]){
        for(const [h,w,col] of [[.17,.27,navy],[.87,.071,gold]]) {
          deck.box(x+sign*4.57,h,z,w,w,9.04,col);
          deck.box(x,h,z+sign*4.38,9.21,w,w,col);
        }
        for(const t of [-1,0,1]){
          deck.box(x+sign*4.57,.51,z+t*4.38,.14,.92,.14,ink);
          deck.box(x+sign*4.57,1,z+t*4.38,.18,.12,.18,mint);
        }
        deck.box(x,.21,z+sign*4.24,8.89,.082,.093,mint);
      }
      // Only the legacy loader uses painted reflections.
      if(!host.CityOptics)for(let j=0;j<10;j++){
        const dx=Math.sin(j*18.42+s+u)*2.69;
        const width=.63+Math.sin(j*.85+s)*.34;
        deck.box(x+dx,.122,z-3.89+j*.84,width,.014,.054,j%2?'#91f7eb':'#369fa9');
      }
    }
    for(const s of [-1,1]) {
      entrance(frame(s,0),1,5.28,s<0?mint:rose);
      const gallery=frame(0,-s);
      for(const u of [-1,1]) {
        const x=u*8.58;
        gallery.solid(x,2.04,-14.98,7.39,4.08,.43,navy);
        board(gallery,x,2.23,-14.68,3.83,3.83,expoMural(u>0?2:3),mint);
        board(frame(0,s),-x,2.14,15.22,5.33,1.33,expoLabel(u>0?2:6),rose);
        for(const edge of [-1,1]){
          gallery.box(x+edge*2.61,2.08,-14.69,.13,3.75,.08,mint);
          gallery.box(x+edge*3.19,2.08,-14.69,.09,3.75,.08,rose);
        }
      }
      // Two sheltering wooden gallery roofs; translucent-looking illuminated eaves.
      gallery.box(0,5.61,-12.74,31.3,.37,5.74,navy);
      gallery.box(0,5.36,-9.92,31.61,.13,.22,gold);
      gallery.box(0,5.91,-12.74,30.11,.26,4.49,ink);
      for(let k=-5;k<=5;k++) {
        const x=k*2.67;
        gallery.box(x,5.29,-12.74,.13,.29,5.78,'#c58257');
        gallery.box(x,4.79,-10.64,.05,1.03,.05,gold);
        gallery.box(x,4.1,-10.64,.48,.8,.49,k%2?rose:mint,.12);
        gallery.glow(x,4.1,-10.26,2.11,2.32,k%2?rose:mint);
      }
      for(const x of [-14.74,-4.23,4.23,14.74]){
        gallery.solid(x,2.67,-14.77,.34,5.34,.33,ink);
        gallery.box(x,2.72,-14.59,.074,5.36,.09,gold);
      }
      // The sheltered lane between the paintings is walkable from the street.
      board(gallery,0,4.64,-14.57,6.27,1.56,expoLabel(s<0?2:3),mint);
      gallery.box(0,5.31,-14.72,9.13,.19,.3,ink);
    }
  }

  // Only the two inner courtyards have kinetic art. Pool the moving pieces in
  // one batch per site and skip updating them when the viewer is on another street.
  function kineticArt(world,group,x,z,station) {
    const mesh=new T.InstancedMesh(world.cube,world.structure,station?22:world.optics?16:40);
    mesh.position.set(x,0,z);mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const m=new T.Matrix4(),scale=new T.Vector3(),color=new T.Color();
    for(let j=0;j<mesh.count;j++){
      const tint=station?(j%5?'#84dfff':'#fff1ac'):
        j<16?['#ffcf91','#f3ac8d','#e6ffe6','#85f5e5'][j%4]:j%3?'#73d9d9':'#a8fff0';
      mesh.setColorAt(j,color.set(tint));
    }
    group.add(mesh);
    const tilt=[new T.Matrix4().makeRotationZ(.45),new T.Matrix4().makeRotationZ(-.45)];
    let stamp=-1,lastHelm=null,lastRev=-1;
    return (px,pz,t,reduced)=>{
      const dx=group.position.x+x-px,dz=group.position.z+z-pz;
      mesh.visible=dx*dx+dz*dz<68*68;
      if(!mesh.visible)return;
      const helm=station?null:world.harborBoat||null;
      const changed=helm!==lastHelm || !!helm&&helm.rev!==lastRev;
      // Reduced motion freezes ambient ornaments, never the player's actual steering.
      const onlyHelm=reduced&&stamp!==-1;
      if(onlyHelm&&!changed)return;
      const tick=Math.floor(t*24);
      if(tick===stamp&&!(onlyHelm&&changed))return;
      stamp=tick;lastHelm=helm;lastRev=helm?.rev??-1;
      const clock=tick/24;
      if(station) {
        for(let j=0;j<22;j++){
          const a=j*TAU/22+.127*clock,r=j%2?6.22:6.5;
          m.makeRotationX(a).scale(scale.set(.19,j%5 ? .24 : .48,.17));
          mesh.setMatrixAt(j,m.setPosition(-9.46,9.61+r*Math.cos(a),r*Math.sin(a)));
        }
      } else {
        for(let q=0;q<(onlyHelm?1:4);q++){
          const controlled=q===0&&helm;
          const u=q%2?1:-1,v=q>1?1:-1,a=controlled?helm.angle:clock*.31+q*1.45;
          const x0=u*8.64,z0=v*8.64;
          const ox=x0+(controlled?helm.x:2.74*Math.sin(a)),oz=z0+(controlled?helm.z:2.63*Math.cos(a));
          const y=.28+.04*Math.sin(clock*1.23+q);
          // Paper boats with folded sails orbit the still basins; the player
          // remains on the dry causeway looking down onto the reflected lights.
          for(let j=0;j<4;j++){
            if(!j)m.makeRotationY(a).scale(scale.set(1.46,.19,.57)).setPosition(ox,y,oz);
            else if(j===1)m.makeRotationY(a).scale(scale.set(.12,.85,.11)).setPosition(ox,y+.46,oz);
            else {
              const side=j===2?1:-1,off=side*.23;
              m.makeRotationY(a).multiply(tilt[side>0?0:1]).scale(scale.set(.32,.63,.14));
              m.setPosition(ox+off*Math.cos(a),y+.49,oz-off*Math.sin(a));
            }
            mesh.setMatrixAt(4*q+j,m);
          }
          if(!world.optics)for(let i=0;i<6;i++){
            const f=clock*.53+i*1.63+q*4;
            m.makeScale(.73+.47*Math.sin(f),.018,.067);
            mesh.setMatrixAt(16+q*6+i,m.setPosition(x0+2.14*Math.cos(f),.132,z0-3.03+i*1.19));
          }
        }
      }
      mesh.instanceMatrix.needsUpdate=true;
    };
  }

  const drafts=new Map();
  const compass=[[0,1],[-1,0],[0,-1],[1,0]];
  function venuePlan(site) {
    if(drafts.has(site.id))return drafts.get(site.id);
    const solids=[],bars=[],decals=[],glows=[];
    const plan={solids,bars,decals,glows};
    const ink='#19223b',silver='#637594',milk='#fff9cf';
    const rnd=rng(11791);
    const index=PLACES.indexOf(site);
    const accent=SITE_SIGNS[Math.max(index,0)][2];
    // Compose furniture in a local right/up/out basis. Only solid pieces that
    // reach the ground get a gameplay AABB, never neon spill, awnings or signs.
    function frame(nx,nz,cx=0,cz=0) {
      const yaw=Math.atan2(nx,nz);
      const X=(x,z)=>cx+x*nz+z*nx, Z=(x,z)=>cz-x*nx+z*nz;
      function box(x,y,z,w,h,d,color,roll=0,turn=0) {
        bars.push([X(x,z),y,Z(x,z),w,h,d,color,roll,yaw+turn]);
      }
      function solid(x,y,z,w,h,d,color) {
        box(x,y,z,w,h,d,color);
        const u=X(x,z),v=Z(x,z),dx=(nx?d:w)/2,dz=(nx?w:d)/2;
        solids.push({x0:u-dx,x1:u+dx,z0:v-dz,z1:v+dz});
      }
      function panel(x,y,z,w,h,rect) {
        decals.push([X(x,z),y,Z(x,z),nx,nz,w,h,rect]);
      }
      function glow(x,y,z,w,h,color) {
        glows.push([X(x,z),y,Z(x,z),nx,nz,w,h,color]);
      }
      function sign(x,y,z,w,k) {
        const hue=SITE_SIGNS[k][2];
        box(x,y,z-.08,w+.15,w*.25+.14,.16,ink);
        panel(x,y,z+.018,w,w*.25,signUV(k));
        glow(x,y,z+.07,w*1.84,w*.73,hue);
      }
      function display(x,y,z,w,k) {
        box(x,y,z-.11,w+.18,w*.75+.18,.22,silver);
        panel(x,y,z+.016,w,w*.75,artUV(k));
      }
      return {box,solid,panel,glow,sign,display};
    }
    const flat=frame(0,1);
    function band(y,r,w,h,color,n=16) {
      const size=2*r*Math.tan(Math.PI/n);
      for(let j=0;j<n;j++) {
        const a=j*TAU/n;
        flat.box(Math.sin(a)*r,y,Math.cos(a)*r,size+.03,h,w,color,0,a);
      }
    }
    function portico(f,rise,tint) {
      const {box,solid,sign}=f;
      for(const side of [-1,1]) {
        solid(side*4.8,rise*.5,14.9,.68,rise,.72,ink);
        box(side*4.8,1,14.9,.79,2,.82,silver);
        box(side*4.8,rise*.53,15.31,.14,rise*.84,.05,tint);
        box(side*4.16,rise-1.22,14.9,2.1,.23,.47,accent,side*1.03);
      }
      box(0,rise,14.8,11.8,.45,1.42,ink);
      box(0,rise+.27,14.8,12,.098,1.5,tint);
      sign(0,rise-.14,index===0?16.08:15.65,8,index);
    }
    if(index>=4)discoverySpace(index,frame,flat,plan);
    else if(index>=0)decals.push([0,.001,0,0,1,31.66,31.66,floorUV(index),'#ffffff',true]);

    if(site.id==='market') {
      const wood='#953c3d',gold='#ffae54',roof='#256473';
      for(let q=0;q<4;q++) {
        const gate=frame(...compass[q]);
        const {box,solid,glow}=gate;
        portico(gate,5.92,gold);
        // Tiered glazed eaves. The center remains an open lantern courtyard.
        for(let tier=0;tier<3;tier++){
          const h=6.38+tier*.51,z=11.67-tier*1.6;
          box(0,h,z,31.4-tier*3.18,.32,8.32-1.77*tier,roof);
          box(0,h-.17,z+4.13-.88*tier,31.53-tier*3.18,.19,.16,wood);
          box(0,h+.11,z+4.19-.88*tier,31.59-tier*3.18,.05,.14,gold);
        }
        for(const s of [-1,1]){
          solid(s*13.93,3.14,14.31,.44,6.28,.44,wood);
          box(s*14.24,6.94,15.51,3.42,.27,.4,roof,s*.35);
        }
        // Eight stalls: a large pass-through lane in the middle, full collision
        // on counters and prep walls and no forced dismount of the camera.
        for(let n=0;n<2;n++){
          const brand=4+q*2+n;
          const col=SITE_SIGNS[brand][2],a=n===0?8.4:-8.4;
          const booth=frame(-compass[q][0],-compass[q][1]);
          const z=-12.53;
          const {box:b,sign,solid:block,display}=booth;
          block(a,1.69,z-1.53,5.43,3.38,.34,wood);
          block(a,.52,z+.71,5.43,1.04,1.19,'#733640');
          b(a,1.07,z+.71,5.64,.12,1.3,'#e5a662');
          b(a,.45,z+1.32,5.44,.11,.06,col);
          b(a,3.26,z,5.8,.24,3.79,ink);
          sign(a,3.44,z+1.93,5.52,brand);
          display(a,2.09,z-1.3,2.36,4);
          for(const s of [-1,1])block(a+s*2.58,1.65,z+.69,.18,3.3,.18,wood);
          for(let j=0;j<6;j++){
            const x=a-1.83+j*.73;
            b(x,2.69,z+1.3,.44,.73,.16,j%2?col:'#ffefb0');
            b(x,1.21,z+.72,.54,.14,.66,'#473748');
            b(x,1.36,z+.72,.33,.21+rnd()*.26,.38,j%2?'#fff4c5':col);
          }
        }
        // Deliberate lantern silhouettes and festoon lights across each aisle.
        for(let t=-4;t<=4;t++){
          const x=t*1.56,y=4.78+Math.pow(t*.23,2);
          box(x,y+.48,5.42,1.6,.042,.042,ink,t*.068);
          box(x,y+.28,5.42,.04,.59,.04,wood);
          box(x,y,5.42,.48,.71,.48,t%2?gold:'#ff513a');
          box(x,y+.33,5.42,.45,.09,.45,wood);
          box(x,y-.36,5.42,.4,.1,.4,wood);
          box(x,y-.58,5.42,.072,.35,.072,gold);
          glow(x,y,5.7,2.3,2.3,t%2?gold:'#ff5835');
        }
        gate.display(-8.4,1.89,14.37,4.32,0);
        gate.display(8.4,1.89,14.37,4.32,4);
        for(const side of [-1,1])gate.sign(side*8.4,4.13,14.34,5.42,4+q*2+(side<0?0:1));
      }
      // A stepped lantern tower, raised above the back corner so the market is
      // visible from the starting crossing, not only when facing the shop doors.
      const tx=-11.15,tz=-11.15;
      for(let layer=0;layer<3;layer++) {
        const w=6.63-.77*layer, y=7.1+layer*4.57;
        flat.box(tx,y+2.27,tz,w,4.54,w,wood);
        flat.box(tx,y+4.49,tz,w+1.31,.34,w+1.31,roof);
        flat.box(tx,y+4.29,tz,w+1.36,.11,w+1.36,gold);
        for(const [a,b] of compass) {
          const facade=frame(a,b,tx,tz);
          for(const n of [-1,1])facade.box(n*(w/2-.27),y+2.23,w/2+.08,.16,4.16,.14,gold);
          if(layer===1)facade.sign(0,y+2.44,w/2+.14,4.71,0);
          else facade.display(0,y+2.21,w/2+.13,3.89,0);
        }
      }
      flat.box(tx,21.54,tz,.21,3.15,.21,gold);
      flat.box(tx,23.2,tz,.42,.8,.42,'#ff5c33');
      band(6.81,6.3,.31,.23,wood);band(6.61,6.3,.13,.11,gold);
      band(7.53,4.94,.13,.12,milk);
    }

    if(site.id==='archive') {
      const ice='#72e3ff',mauve='#ad96ff';
      for(let q=0;q<4;q++) {
        const f=frame(...compass[q]);
        const {box,solid,sign,display,glow}=f;
        portico(f,7.53,ice);
        for(const s of [-1,1]) {
          const x=s*12.41;
          if(s===1) {
            solid(x,7.1,12.41,3.27,14.2,3.27,'#293d69');
            box(x,14.3,12.41,3.68,.45,3.68,silver);
            box(x,14.65,12.41,3.41,.19,3.41,ice);
            box(x,15.83,12.41,.85,2.5,.85,'#7282af');
          }
          box(x,7.17,14.11,.19,13.4,.14,mauve);
          // Overhead ribs converge into a suspended lantern, twelve meters up.
          box(s*7.54,12.98,5.52,13.29,.28,.4,silver,-s*.56);
          box(s*7.54,12.8,5.52,13.29,.08,.43,ice,-s*.56);
          solid(s*14.11,4.74,5.52,.41,9.48,.41,'#60729e');
          // Rows of sealed memory capsules, each row separately striped.
          const a=s*8.12;
          solid(a,2.75,11.21,4.55,5.5,1.82,ink);
          for(let j=0;j<6;j++){
            box(a,.49+.84*j,12.18,4.49,.59,.18,j%2?'#4187ae':'#4c559b');
            box(a,.86+.84*j,12.22,4.5,.06,.2,j===2?ice:mauve);
          }
          for(let k=-2;k<=2;k++)box(a+k*.85,2.7,12.28,.11,5.26,.13,ink);
          box(a,6.08,11.21,5.01,.38,2.31,'#556b99');
        }
        sign(8.12,6.38,12.46,4.48,12+q);
        display(-8.13,7.76,12.16,4.64,q===0||q===2?1:5);
        // Make the inner stacks independently readable when walking in.
        const inner=frame(-compass[q][0],-compass[q][1]);
        inner.display(-8.1,3.27,-10.16,4.14,5);
        inner.display(8.13,7.76,-11.87,4.64,1);
        inner.sign(8.17,3.65,-10.1,4.4,12+q);
        solid(6.88,1.29,6.88,1.34,2.58,1.34,'#2b416d');
        box(6.88,2.61,6.88,1.48,.19,1.48,ice);
        box(6.88,4.08,6.88,.25,2.82,.25,mauve);
        glow(6.88,4.2,6.88,3,5,ice);
      }
      for(let i=0;i<5;i++)band(12.55+i*.74,7.57-i*1.54,.36,.31,i%2?ice:silver);
      band(7.12,3.32,.12,.12,mauve);
      band(6.27,4.17,.09,.09,ice);
      for(let j=0;j<18;j++) {
        const a=j*TAU/18;
        flat.box(3.44*Math.sin(a),7.73,3.44*Math.cos(a),.24,.6+rnd()*2.19,.2,j%2?ice:mauve);
      }
    }

    if(site.id==='dock') {
      const amber='#fbae3a',blue='#69daff',red='#d95945';
      for(let q=0;q<4;q++) {
        const f=frame(...compass[q]);
        const {box,solid,glow}=f;
        portico(f,6.37,amber);
        // Braced steel columns, suspended service crane, loading-bay chevrons.
        solid(13.47,6.29,13.47,1.08,12.58,1.08,silver);
        box(13.47,12.78,13.47,1.51,.35,1.51,red);
        box(0,10.64,13.47,27.32,.93,.76,ink);
        box(0,10.39,13.47,27.52,.14,.82,amber);
        for(let c=0;c<12;c++)box(-12.36+c*2.24,10.75,13.47,.33,.68,.81,amber,-.42);
        for(const side of [-1,1]){
          box(side*11.69,8.53,13.47,5.41,.37,.66,silver,side*.79);
          box(side*8.71,11.43,13.47,5.42,.41,.45,blue);
          glow(side*8.71,11.41,13.61,9,3,blue);
        }
        if(q%2===0){
          box(0,11.97,5.67,28.05,.57,.86,amber);
          box(0,11.61,5.67,6.34,.51,1.1,'#c04f3c');
          for(const s of [-1,1])box(s*2.07,10.02,5.67,.11,3.28,.11,silver);
          box(0,8.34,5.67,5.48,.34,.65,amber);
        }
      }
      // Twin service carriages on inspection blocks beneath the overhead transfer cranes.
      for(const i of [-1,1]) {
        const f=frame(0,i), {box,solid,display}=f;
        const x=8.68,z=8.77;
        solid(x,.57,z,8.52,1.14,3.27,'#28334d');
        solid(x,2.28,z,7.91,2.54,3.08,'#889ebb');
        box(x,3.68,z,7.37,.26,2.57,'#e5eefa');
        for(const s of [-1,1]) {
          const wall=z+1.56*s;
          box(x,2.57,wall,7.56,.97,.13,'#17233b');
          box(x,1.68,wall,7.93,.16,.16,i===1?amber:blue);
          for(let n=0;n<5;n++) {
            box(x-2.98+n*1.49,2.61,wall+s*.08,1.19,.69,.08,'#3c6593');
            box(x-2.98+n*1.49,2.88,wall+s*.13,1.17,.06,.05,'#8dd8e6');
          }
          box(x+s*3.99,1.7,z,.12,.11,2.23,milk);
          box(x+s*4.05,2.57,z,.12,.84,2.41,'#193755');
        }
        display(-8.6,2.71,12.84,5.86,2);
        f.sign(-8.59,5.71,12.84,5.8,i===1?19:18);
        solid(-8.6,2.95,12.18,6.2,5.9,.92,ink);
        const back=frame(0,-i);
        back.display(8.6,2.69,-11.64,5.68,6);
        back.sign(8.6,5.49,-11.58,5.71,i===1?18:19);
        for(let j=0;j<2;j++) {
          const u=-7.13-j*2.27,v=7.34;
          const h=j===0?1.87:2.8;
          solid(u,h/2,v,2.21,h,2.62,j===0?red:'#536996');
          box(u,h-.12,v,2.26,.16,2.67,amber);
          for(const s of [-1,1])box(u+s*.73,h*.5,v,.13,h,2.68,ink);
        }
      }
      flat.box(0,11.86,0,1.25,.56,27.8,silver);
      band(6.61,3.3,.27,.27,ink);band(6.39,3.36,.19,.12,amber);
    }
    if(site.id==='garden') {
      const mint='#57f2bc',sprout='#b2ef91',teal='#206f79',brass='#c29562';
      for(let q=0;q<4;q++) {
        const f=frame(...compass[q]);
        const {solid,box,glow,display}=f;
        portico(f,5.78,mint);
        // Open roof with clerestory trusses and a hanging canopy of growing lamps.
        solid(13.46,4.71,13.46,.32,9.42,.32,teal);
        box(0,9.26,13.46,27.41,.39,.3,mint);
        for(let j=-2;j<=2;j++) {
          const a=j*6.67;
          box(a,9.26,7.08,.11,.23,13.27,teal);
          box(a,9.12,7.08,.13,.1,12.76,mint);
          if(Math.abs(j)!==2)box(a,10.65,8.36,2.11,.21,8.21,'#375887');
        }
        // Four walkable quadrants: waist-high beds, trellises and canopy plants.
        const x=8.57,z=8.57;
        solid(x,.51,z,6.29,1.02,5.13,teal);
        box(x,.91,z,6.36,.12,5.24,brass);
        box(x,1.04,z,5.96,.09,4.8,'#228f99');
        for(let n=0;n<8;n++){
          const ox=x-2.16+(n%4)*1.46,oz=z+(n<4?1:-1)*1.44;
          const h=1+rnd()*1.17;
          box(ox,1+h*.5,oz,.117,h,.117,'#67ba65');
          for(let j=0;j<4;j++){
            const t=j*.5*Math.PI+.35;
            const a=j%2?mint:sprout;
            box(ox+.36*Math.cos(t),1.38+h*.55+.11*j,oz-.36*Math.sin(t),
              .94,.15,.39,a,.53,t);
          }
          box(ox,1.14+h,oz,.33,.29,.33,q%2===0?'#ff85ac':'#ffe287',.69);
        }
        // An old orchard tree emerging from the grow bed.
        box(x,3.43,z,.62,5.02,.63,'#79573b');
        for(let j=0;j<8;j++){
          const a=j*TAU/8;
          const h=4.61+rnd()*1.56;
          box(x+1.44*Math.sin(a),h,z+1.44*Math.cos(a),2.08,1.37,2.48,j%2?'#258769':'#44b983',.19,a);
          box(x+1.5*Math.sin(a),h+.76,z+1.55*Math.cos(a),1.76,.51,1.84,j%3?'#49c281':'#93e48b',.14,a);
        }
        box(x,6.83,z,3.23,1.95,3.24,'#8ed76c',.26,.48);
        glow(x,5.54,z+1.86,7,7,'#7cffc1');
        solid(-8.5,2.28,13.6,5.5,4.56,.63,'#235567');
        display(-8.5,2.11,14.02,4.72,3);
        f.sign(-8.5,4.89,14.16,5.23,20+q);
        const inner=frame(-compass[q][0],-compass[q][1]);
        inner.display(8.5,2.23,-13.19,4.65,7);
      }
      band(9.93,5.32,.32,.21,teal);band(9.78,5.29,.12,.11,mint);
      band(10.96,3.34,.25,.17,sprout);
    }

    if(site.id==='booth') {
      const {box,solid,sign,display}=flat;
      solid(0,1.82,0,6.48,3.64,2.91,ink);
      box(0,1.28,1.58,6.57,.19,.54,'#e0c8ab');
      box(-.77,2.19,1.47,4.35,1.42,.12,'#31496a');
      box(-.77,2.78,1.54,4.17,.09,.04,'#ffdb86');
      for(const x of [-1.45,.11])box(x,2.18,1.56,.1,1.39,.11,ink);
      display(2.32,2.12,1.59,1.59,6);
      box(0,3.83,.51,7.61,.38,4.49,'#4b6684');
      box(0,3.68,.52,7.81,.12,4.61,'#f5ad4a');
      sign(0,4.21,2.86,6.94,16);
    }
    plan.cameraShapes=cameraShapes(bars);
    drafts.set(site.id,plan);return plan;
  }

  // Static roofs, hanging signs and counter displays are not walking walls.
  // Keep their exact YXZ-oriented boxes beside each reusable venue blueprint.
  // Cheap world-axis extents reject almost all of these before a slab test.
  function cameraShapes(bars) {
    const shapes=[];
    for(const [x,y,z,w,h,d,,roll=0,yaw=0] of bars) {
      const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(roll),b=Math.sin(roll);
      const width=(Math.abs(a)*w+Math.abs(b)*h)*.5;
      const ey=(Math.abs(b)*w+Math.abs(a)*h)*.5;
      if(y-ey>7.5 || y+ey<1.05 || Math.max(w,h,d)<.31)continue;
      const ex=Math.abs(c)*width+Math.abs(s)*d*.5;
      const ez=Math.abs(s)*width+Math.abs(c)*d*.5;
      shapes.push({x,y,z,c,s,a,b,w:w*.5,h:h*.5,d:d*.5,ex,ey,ez});
    }
    return shapes;
  }

  function trimCamera(shapes,x,y,z,dx,dy,dz,limit,pad) {
    const x0=Math.min(x,x+limit*dx)-pad,x1=Math.max(x,x+limit*dx)+pad;
    const y0=Math.min(y,y+limit*dy)-pad,y1=Math.max(y,y+limit*dy)+pad;
    const z0=Math.min(z,z+limit*dz)-pad,z1=Math.max(z,z+limit*dz)+pad;
    for(let i=0;i<shapes.length;i++) {
      const o=shapes[i];
      if(o.x+o.ex<x0||o.x-o.ex>x1||o.z+o.ez<z0||o.z-o.ez>z1||
         o.y+o.ey<y0||o.y-o.ey>y1)continue;
      // Transform the eye-to-camera segment into the part's local basis.
      const px=x-o.x,py=y-o.y,pz=z-o.z;
      const rx=o.c*px-o.s*pz,rz=o.s*px+o.c*pz;
      const u=o.a*rx+o.b*py,v=o.a*py-o.b*rx;
      const fx=o.c*dx-o.s*dz,fz=o.s*dx+o.c*dz;
      const du=o.a*fx+o.b*dy,dv=o.a*dy-o.b*fx;
      const ix=1/(Math.abs(du)<1e-9?1e-9:du);
      const iy=1/(Math.abs(dv)<1e-9?1e-9:dv);
      const iz=1/(Math.abs(fz)<1e-9?1e-9:fz);
      const a=(-o.w-pad-u)*ix,b=(o.w+pad-u)*ix;
      const c=(-o.h-pad-v)*iy,d=(o.h+pad-v)*iy;
      const e=(-o.d-pad-rz)*iz,f=(o.d+pad-rz)*iz;
      const near=Math.max(0,Math.min(a,b),Math.min(c,d),Math.min(e,f));
      const far=Math.min(limit,Math.max(a,b),Math.max(c,d),Math.max(e,f));
      if(near<=far) {
        limit=near;
        if(!limit)break;
      }
    }
    return limit;
  }

  function blueprint(i,j,seed) {
    const r = rng(hash(i,j,seed)), lots = [];
    for (let q=0;q<4;q++) {
      const sx = q & 1, sz = q & 2;
      const front = 11 + r()*3.4, back = 39 + r()*4, left = 11+r()*3, right=39+r()*4;
      const x0=sx?GRID-right:left, x1=sx?GRID-left:right;
      const z0=sz?GRID-back:front, z1=sz?GRID-front:back;
      lots.push({x0,x1,z0,z1,h:15 + Math.pow(r(), 1.8)*99, style:Math.floor(r()*4)});
    }
    const fixtures=[],blockers=[];
    for(const site of VENUES) {
      const x=site.x-i*GRID,z=site.z-j*GRID;
      if(x<0||x>=GRID||z<0||z>=GRID)continue;
      const plan=venuePlan(site);
      fixtures.push({x,z,site,plan});
      const target=lots.findIndex(b=>x>b.x0&&x<b.x1&&z>b.z0&&z<b.z1);
      if(site.id==='booth') {
        // Set the office to the rear of the ticket counter, never through it.
        const office=lots.find(b=>b.x0<35&&b.z0>48);
        if(office)office.z1=81.4;
      } else if(target!==-1)lots.splice(target,1);
      for(const b of plan.solids)blockers.push({x0:x+b.x0,x1:x+b.x1,z0:z+b.z0,z1:z+b.z1});
    }
    blockers.push(...lots);
    return {lots,fixtures,blockers,id:ward((i+.5)*GRID,(j+.5)*GRID,seed),i,j};
  }
  function texture(size, paint) {
    // Data-only evaluation (collision tests) is also possible without a DOM.
    if (!host.document) return null;
    const c=host.document.createElement('canvas');
    c.width=c.height=size;
    paint(c.getContext('2d'),size);
    const t = new T.CanvasTexture(c);
    t.colorSpace=T.SRGBColorSpace; t.anisotropy=4;
    return t;
  }
  function roadTexture(c, size) {
    const r = rng(5801), n=size/GRID;
    c.scale(n,n);
    c.fillStyle='#212c42'; c.fillRect(0,0,96,96);
    for(let x=0;x<96;x+=2) for(let z=0;z<96;z+=2) {
      c.fillStyle=['#38455a','#404960','#38445e','#364359'][Math.floor(r()*4)];
      c.fillRect(x+.025,z+.025,1.95,1.95);
    }
    const strip=(x,z,w,h,col)=>{c.fillStyle=col;c.fillRect(x,z,w,h);};
    // Sky exposure in the open lanes and dark occlusion along the arcade footings.
    for(let side=0;side<4;side++) {
      c.save();c.translate(48,48);c.rotate(side*Math.PI*.5);c.translate(-48,-48);
      strip(0,0,96,6.35,'#19263c');
      strip(6.35,6.35,83.3,.3,'#788596');
      strip(6.35,6.7,83.3,.12,'#181e31');
      strip(6.8,8.07,82.4,.1,'#899399');
      strip(6.8,8.45,82.4,.08,'#65738d');
      for(let k=10;k<88;k+=4) strip(k,6.57,1.4,.085,'#8adaff');
      c.restore();
    }
    for(let side=0;side<4;side++) {
      c.save();c.translate(48,48);c.rotate(side*Math.PI*.5);c.translate(-48,-48);
      const g=c.createLinearGradient(0,0,0,12);
      for(const [p,col] of [[0,'#526d9961'],[.48,'#2a406d22'],[.52,'#0d142775'],[.58,'#0c173021'],[1,'#121729ae']]) g.addColorStop(p,col);
      strip(0,0,96,12,g);
      strip(11,.105,74,.12,'#ffbb69');strip(10,5.68,76,.16,'#97a6b5');
      for(let k=12;k<85;k+=7.2) strip(k,3.05,3.5,.1,'#9daec5');
      for(let k=0;k<8;k++) {
        strip(7.3,k*.71+.23,2.1,.35,'#b7bfd0'); strip(86.6,k*.71+.23,2.1,.35,'#b7bfd0');
      }
      strip(10.25,.48,.16,5.05,'#a4b7c8');
      for(let k=18;k<83;k+=31){
        c.fillStyle='#adbfce';c.beginPath();
        for(const [a,b] of [[-1.6,-.13],[.22,-.13],[.15,-.54],[1.46,0],[.15,.54],[.22,.13],[-1.6,.13]]) c.lineTo(k+a,1.66+b);
        c.closePath();c.fill();
      }
      for(let k=14;k<88;k+=6) {
        strip(k,6.04,.85,.24,'#101829');
        for(let p=0;p<7;p++) strip(k+p*.12,6.05,.042,.22,'#626677');
      }
      c.restore();
    }
    const img=c.getImageData(0,0,size,size), data=img.data;
    // Separate material grain from decorative paint; retain the original pore pattern.
    const grain=rng(0x7029dedd);
    for(let i=0;i<data.length;i+=4) {
      const d=(grain()-.5)*12;
      data[i]+=d;data[i+1]+=d;data[i+2]+=d;
    }
    c.putImageData(img,0,0);
  }
  function signage(c) {
    const r = rng(3792);
    const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
    function text(txt,x,y,font,col,max) {
      c.font=font;c.fillStyle=col;c.fillText(txt,x,y,max);
    }
    const font='"Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    for(let b=0;b<4;b++) {
      c.save();c.translate(512*b,0);
      const shade=['#1c2a49','#222344','#293355','#2c2647'][b];
      const g=c.createLinearGradient(0,0,0,1024);
      g.addColorStop(0,'#455580');g.addColorStop(.5,shade);g.addColorStop(1,'#0e192d');
      rect(0,0,512,1024,g);
      const cols=[10,14,7,8][b], rows=[20,27,18,24][b], w=512/cols,h=1024/rows;
      for(let j=0;j<rows;j++) {
        const on=r()>.64, color=['#7cdeff','#ffb77b','#90adf6','#ca87dd'][b];
        for(let i=0;i<cols;i++) {
          const x=i*w,z=j*h,lit=r()<(on ? .68 : .135);
          rect(x+2,z+2,w-4,h-6,'#030f2699');
          const light=lit?(r()<.2?'#ffd6ab':color):r()<.65?'#384972':'#2d3857';
          c.globalAlpha=lit ? .42+r()*.52:.35+r()*.44;
          rect(x+3,z+3,w-7,h*.64,light);c.globalAlpha=1;
          if(lit) rect(x+3,z+4,w-7,2,'#fff9e2');
          if(r()<.5) rect(x+w*.64,z+3,1.5,h*.69,'#132039');
          rect(x+3,z+h*.54,w-7,2,'#14244062');
        }
        if(j%5===0)rect(0,j*h,512,4,'#445172');
      }
      if(b===2) for(let i=0;i<4;i++)rect(2+i*128,0,6,1024,'#617096');
      if(b===3) for(let j=0;j<6;j++)rect(0,2+j*170,512,3,'#e589cc');
      c.restore();
    }
    // Shop interiors with shelves, glazing and structural mullions.
    for(let p=0;p<4;p++) {
      c.save();c.translate(512*p,1024);
      const col=['#ffba79','#74e2ff','#ef94ce','#61e4c8'][p];
      // Interior albedo, not a luminous billboard: ceiling, fixtures and
      // recessed shelves occupy distinct planes within the existing atlas.
      const g=c.createLinearGradient(0,0,0,256);
      g.addColorStop(0,'#475051');g.addColorStop(.23,'#797267');
      g.addColorStop(.45,'#494740');g.addColorStop(1,'#242a30');
      rect(0,0,512,256,g);
      const goods=[col+'a0','#a59982','#71848b','#956b54','#414749'];
      for(let k=0;k<4;k++){
        const x=15+k*124;
        rect(x-2,26,107,9,'#3d4243');rect(x,28,102,4,'#f1e5ca');
        rect(x+3,39,96,2,'#c9af852e');
      }
      for(let s=0;s<3;s++){
        const shelf=115+s*48;
        rect(0,shelf-31,512,30,'#141d2229');
        for(let x=0;x<500;x+=11+r()*16){
          const h=4+r()*22,w=4+r()*10,ink=goods[Math.floor(r()*goods.length)];
          rect(x,shelf-h,w,h,ink);
        }
        rect(0,shelf,512,3,'#968c79');rect(0,shelf+3,512,6,'#303433');
        rect(0,shelf+9,512,3,'#141c2390');
      }
      for(let k=0;k<7;k++){
        rect(k*84,0,9,256,'#262d31');rect(k*84+7,0,2,256,'#53606a');
      }
      rect(0,0,512,12,'#111729');rect(0,233,512,23,'#252a2d');rect(0,90,512,4,'#303c42');
      c.restore();
    }
    for(let j=0;j<8;j++) {
      c.save(); c.translate((j%4)*512,1280+Math.floor(j/4)*128);
      const [name,latin,color]=SIGNS[j];
      rect(0,0,512,128,'#0b1227');rect(6,6,500,4,color);rect(6,118,500,3,color);
      c.textAlign='center';
      c.shadowBlur=18;c.shadowColor=color;
      text(name,256,78,'bold 68px '+font,color,456);
      c.shadowBlur=0;text(latin,256,108,'bold 21px monospace','#f1eae6',444);
      c.restore();
      c.save(); c.translate(256*j,1536);
      rect(0,0,256,512,'#162039');rect(8,8,240,496,color);
      const alt='#152243';rect(12,12,232,488,alt);
      c.save();c.beginPath();c.rect(14,16,228,244);c.clip();
      const grad=c.createLinearGradient(0,0,220,260);
      grad.addColorStop(0,color);grad.addColorStop(1,'#3f3288');rect(0,0,256,266,grad);
      if(j%2===0) {
        c.translate(128,123);c.rotate(-.4);
        for(let n=0;n<5;n++){
          c.strokeStyle=n%2?'#fffad7':alt;c.lineWidth=9;
          c.beginPath();c.arc(0,0,128-n*24,.35*n,Math.PI*(1.4+n*.2));c.stroke();
        }
        rect(-112,-5,224,10,'#f9fdfc');
      } else {
        c.fillStyle='#ffefbd';c.beginPath();c.arc(126,107,70,0,TAU);c.fill();
        for(let k=0;k<19;k++) {
          const h=60+r()*95;
          rect(16*k,276-h,17,h,alt);rect(16*k+3,278-h,2,h,color);
        }
      }
      c.restore();
      c.textAlign='center';text('N°0'+(j+1)+'  /  77',128,301,'bold 26px monospace',color,213);
      text(name,128,389,'900 80px '+font,'#fff6df',219);
      text(latin,128,437,'bold 20px monospace',color,224);
      for(let k=0;k<13;k++)rect(28+k*16,459,5+8*r(),20,color);
      c.restore();
    }
  }
  function halo(c,size) {
    const a=size/2,g=c.createRadialGradient(a,a,0,a,a,a);
    for(const [p,v] of [[0,1],[.14,.52],[.35,.19],[.7,.038],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+v+')');
    c.fillStyle=g;c.fillRect(0,0,size,size);
  }


  // Batch an entire city block's panels into one indexed mesh; all 25 blocks share
  // the same atlas. Horizontal basis is screen-right as seen from the sidewalk.
  // Material names come from finite authored palettes; never retain arbitrary input.
  const blockTints=new Map();
  function blockTint(key) {
    let tint=blockTints.get(key);
    if (!tint) {
      tint=new T.Color(key);
      if (blockTints.size<256) blockTints.set(key,tint);
    }
    return tint;
  }
  class Panels {
    constructor() {this.p=[];this.uv=[];this.rgb=[];this.indices=[];}
    face(x,y,z,nx,nz,w,h,rect,color='#ffffff',horizontal=false) {
      const [u,v,a,b]=rect, start=this.p.length/3;
      const col=blockTint(color);
      // Adjacent faces share a fixed vertex winding and UV order. Expand that
      // quad directly instead of allocating four temporary corners per face.
      const hh=h*.5,hw=w*.5;
      if (horizontal) {
        this.p.push(x-hw,y,z+hh, x+hw,y,z+hh, x+hw,y,z-hh, x-hw,y,z-hh);
      } else {
        const dx=nz*hw,dz=nx*hw;
        this.p.push(x-dx,y-hh,z+dz, x+dx,y-hh,z-dz, x+dx,y+hh,z-dz, x-dx,y+hh,z+dz);
      }
      const u0=(u+2)/2048,u1=(u+2+(a-4))/2048,v0=1-(v+2+(b-4))/2048,v1=1-(v+2)/2048;
      this.uv.push(u0,v0,u1,v0,u1,v1,u0,v1);
      const {r,g,b:blue}=col;
      this.rgb.push(r,g,blue,r,g,blue,r,g,blue,r,g,blue);
      this.indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    finish(parent,material) {
      if (!this.p.length) return;
      const geo=new T.BufferGeometry();
      for(const [name,arr,n] of [['position',this.p,3],['uv',this.uv,2],['color',this.rgb,3]])
        geo.setAttribute(name,new T.Float32BufferAttribute(arr,n));
      geo.setIndex(this.indices);
      const m=new T.Mesh(geo,material);
      m.userData.localGeometry=true; parent.add(m);
    }
  }
  function shadedUnit() {
    const g=new T.BoxGeometry(1,1,1),cols=[],n=g.attributes.normal;
    for (let i=0;i<n.count;i++) {
      const v=.76+.28*n.getY(i)-.13*n.getX(i)+.1*n.getZ(i);
      cols.push(v,v,v);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(cols,3));return g;
  }
  function streetBlock(i,j,world) {
    const model=blueprint(i,j,world.seed), r=rng(hash(i,j,world.seed^311));
    const group=new T.Group();group.position.set(i*GRID,0,j*GRID);
    const ground=new T.Mesh(world.tile,world.asphalt);
    ground.position.set(48,-.015,48);ground.rotation.x=-Math.PI*.5;
    group.add(ground);
    const bars=[],panels=new Panels(),lights=new Panels();
    const box=(x,y,z,w,h,d,col,rz=0)=>bars.push([x,y,z,w,h,d,col,rz]);
    const glow=(x,y,z,nx,nz,w,h,col)=>lights.face(x,y,z,nx,nz,w,h,[0,0,2048,2048],col);
    const [,primary,second]=WARDS[model.id];
    for(const lot of model.lots) {
      const {x0,x1,z0,z1,h,style}=lot;
      const x=(x0+x1)*.5, z=(z0+z1)*.5, w=x1-x0,d=z1-z0;
      const metal=INK[Math.floor(r()*INK.length)];
      const accent=r()<.69 ? primary : second;
      box(x,3,z,w,6,d,'#18233b');
      box(x,.21,z,w+.19,.42,d+.19,'#44506d');
      box(x,3.33,z,w+.42,.12,d+.42,'#6882a2');
      box(x,5.91,z,w+.73,.4,d+.73,metal);
      box(x,6.1,z,w+.57,.087,d+.57,accent);
      // Arcade: 3D lips, changing shopfronts, painted interiors and illuminated type.
      for (const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
        const span=nx ? d : w, fx=x+nx*w*.5,fz=z+nz*d*.5;
        const main=nx ? (x-48)*nx>0 : (z-48)*nz>0;
        const pane=(o,height,width,dy,dist,uv)=>panels.face(fx+nz*o+nx*dist,height,fz-nx*o+nz*dist,nx,nz,width,dy,uv);
        const brand=Math.floor(r()*8);
        const col=SIGNS[brand][2];
        for(let n=-1;n<=1;n++) {
          const off=n*span/3, id=(brand+Math.abs(n))%4;
          pane(off,1.83,span/3-.65,2.79,.035,[512*id,1024,512,256]);
          if (n===0) {
            pane(off,4.56,8.5,2.04,.071,[brand%4*512,1280+128*Math.floor(brand/4),512,128]);
            glow(fx+nx*.22,4.56,fz+nz*.22,nx,nz,13,4.5,col);
          }
        }
        if(main) {
          const sgn=r()>.5?1:-1;
          const off=span*.33*sgn;
          const px=fx+nz*off,pz=fz-nx*off;
          const eave=(y,depth,thickness,colour)=>{
            box(px+nx*depth*.45,y,pz+nz*depth*.45,nx?depth:span*.34,thickness,nz?depth:span*.34,colour);
          };
          eave(3.53,1.45,.27,'#425878');eave(3.419,1.52,.064,col);
          for(let k=-2;k<3;k++) {
            const u=off+k*1.53;
            box(fx+nz*u+nx*.8,3.1,fz-nx*u+nz*.8,.12,.51,.12,'#233354');
            box(fx+nz*u+nx*.8,2.88,fz-nx*u+nz*.8,.29,.29,.29,k%2?col:'#fff3b0');
          }
          const ph=Math.min(h-5,10+9*r()),pw=ph*.48;
          pane(-off,6.45+ph*.5,pw,ph,.38,[brand*256,1536,256,512]);
          box(fx-nz*off+nx*.22,6.45+ph*.5,fz+nx*off+nz*.22,nx ? .24:pw+.24,ph+.36,nz ? .24:pw+.24,'#141931');
          glow(fx-nz*off+nx*.5,6.45+ph*.5,fz+nx*off+nz*.5,nx,nz,pw*1.9,ph*1.6,col);
          // Narrow double-sided blade sign seen from down the street.
          if(r()>.24) {
            const o=span*.29, blade=(brand+3)%8;
            const bx=fx+nz*o+nx*1.1,bz=fz-nx*o+nz*1.1;
            box(bx,8.89,bz,nx?2.33:.24,5.02,nz?2.33:.24,metal);
            for(const side of [-1,1]) {
              const dx=nz*side,dz=-nx*side;
              panels.face(bx+dx*.14,8.89,bz+dz*.14,dx,dz,2.27,4.85,[blade*256,1536,256,512]);
            }
          }
        }
      }
      // Recessed office shafts split into setbacks; wall panels follow real massing.
      const tiers=h>68?3:h>36?2:1;
      let bottom=6.1;
      for(let k=0;k<tiers;k++) {
        const width=w-1.1-k*(style===1?4.2:2.85),depth=d-1.1-k*(style===3?4.5:2.8);
        const top=6.1+(h-6.1)*(k+1)/tiers;
        const a=top-bottom, mid=(top+bottom)*.5;
        const cx=x+(style===1?k*1.28:0),cz=z+(style===3?-k*1.36:0);
        box(cx,mid,cz,width,a,depth,metal);
        box(cx,top,cz,width+.63,.46,depth+.63,'#415379');
        for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const left=nx ? depth : width;
          const fx=cx+nx*(width*.5+.09),fz=cz+nz*(depth*.5+.09);
          const rows=Math.max(3,Math.min(24,Math.floor(a/2.8)));
          const rowH=Math.round(rows*1024/24);
          panels.face(fx,mid,fz,nx,nz,left-1.3,a-.71,[512*style,0,512,rowH],nz<0||nx>0?'#c6cae3':'#ffffff');
        }
        for(const side of [-1,1]) {
          const rx=cx+side*width*.5,rz=cz-side*depth*.5;
          box(rx,mid,rz,.78,a,.78,'#334469');
          box(rx+side*.3,mid,rz-side*.3,.23,a-.35,.23,accent);
        }
        if(style===2 || k===tiers-1)box(cx,top-.34,cz,width+.25,.145,depth+.25,accent);
        if(style===0) for (const n of [-1,1]) {
          const an=Math.atan2(width-.84,a);
          box(cx,mid,cz+n*(depth*.5+.23),.44,Math.hypot(width-.84,a),.25,'#617397',an*n);
        }
        bottom=top;
      }
      if(style!==2) {
        box(x,h+1.1,z,w*.42,2.3,d*.49,metal);
        box(x,h+2.32,z,w*.44,.15,d*.51,'#536184');
      }
      if(h>46||style===2) {
        const l=5+r()*17;
        box(x,h+l*.5,z,.53,l,.53,'#576582');
        box(x,h+l,z,.55,.51,.55,'#ff4433');
        if(style===2)for(const side of [-1,1]){
          box(x+side*2,h+3.4,z,.27,6.8,.27,'#5f6a84');
          box(x+side*2,h+6.88,z,.3,.32,.3,primary);
        }
      }
    }
    const decals=new Panels(),gallery=new Panels();
    let animate=null;
    for(const {x,z,plan,site} of model.fixtures) {
      if(plan.exhibition)animate=kineticArt(world,group,x,z,site.id==='observatory');
      if(site.id==='canal')world.optics?.attach(group,x,z,world);
      const art=plan.exhibition?gallery:decals;
      for(const [a,b,c,...rest] of plan.bars)bars.push([x+a,b,z+c,...rest]);
      for(const [a,b,c,...rest] of plan.decals)art.face(x+a,b,z+c,...rest);
      for(const [a,b,c,...rest] of plan.glows)glow(x+a,b,z+c,...rest);
    }
    if(i===0&&(j===0||j===1)&&host.CityNightArts){
      host.CityNightArts.build(i,j,model,box);
    }
    if(i===0&&j===0&&host.CityRainwalk){
      const start=bars.length;
      host.CityRainwalk.build(model,box);
      group.userData.authoredVenue=true;
      if(!world.rainwalkCamera)world.rainwalkCamera=cameraShapes(bars.slice(start));
    }
    if(i===-1&&j===-1&&host.CityRainwalk){
      const start=bars.length;
      host.CityRainwalk.buildWorkshop(model,box);
      if(!world.workshopCamera)world.workshopCamera=cameraShapes(bars.slice(start));
    }
    if(i===0&&j===-1)host.CityDockRight?.build((x,y,z,...v)=>box(x,y,z+GRID,...v));
    if(i===1)elevatedLine(box,decals,glow,j);
    // Curb lanterns, benches, stair-step planters and charging cabinets.
    let curbLights=0;
    for(const n of [-1,1]) for(const axis of [0,1]) {
      const road=n<0?0:96;
      const prop=(along,high,out,len,h,width,col)=>{
        const cross=road-n*out;
        if(axis)box(cross,high,along,width,h,len,col);else box(along,high,cross,len,h,width,col);
      };
      const tracksGate=(along,extent)=>model.fixtures.some(f=>{
        const cross=axis?f.x:f.z,parallel=axis?f.z:f.x;
        return Math.abs(cross-road)<34 && Math.abs(along-parallel)<extent;
      });
      for(let k=0;k<CURB_AT.length;k++) {
        const a=CURB_AT[k];
        if(tracksGate(a,5.5))continue;
        curbLights|=1<<(axis*8+(n>0?4:0)+k);
        prop(a,2.46,9.92,.14,4.95,.18,'#263255');
        prop(a,.77,9.92,.38,1.54,.38,'#324466');
        prop(a,1.55,9.92,.38,.13,.38,primary);
        prop(a,4.91,8.5,.3,.26,3.2,'#435976');
        prop(a,4.74,CURB_X,.23,.13,1.82,CURB_RGB);
        const gx=axis ? road-n*7.7:a,gz=axis ? a:road-n*7.7;
        glow(gx,4.7,gz,axis?0:1,axis?1:0,5,3,'#6fdfff');
      }
      for(const a of [25,72]){
        if(tracksGate(a,7.5))continue;
        prop(a,.27,10.34,3.23,.54,.74,'#2d354c');
        prop(a,.56,10.34,3.55,.09,.85,'#748199');
        for(let p=0;p<6;p++) {
          const h=.43+.74*r();
          prop(a-1.34+p*.53,.59+h*.5,10.34,.47,h,.62,p%2?'#218c8a':'#335e76');
        }
        prop(a-3,.29,10.31,2.14,.18,.64,'#111f3c');
        prop(a-3,.48,10.31,2.48,.16,.72,'#ba8066');
        prop(a-3,.81,10.61,2.48,.48,.12,'#94545a');
      }
    }
    // Occasionally thread a monorail across an avenue, cantilevered over the street.
    if((i||j)&&!model.fixtures.length&&r()<.33) {
      const x=27, y=12+r()*9;
      box(x,y,0,4.9,1.13,34,'#263958');
      for(const side of [-1,1]) {
        box(x+side*2.46,y-.18,0,.08,.12,34,primary);
        box(x+side*2.13,y+1.01,0,.1,.93,34,'#637ca4');
        box(x+side*2.13,y+1.53,0,.12,.11,34,'#bdd6ed');
      }
    }
    const body=new T.InstancedMesh(world.cube,world.structure,bars.length);
    const matrix=new T.Matrix4(),v=new T.Vector3();
    const euler=new T.Euler(0,0,0,'YXZ');
    bars.forEach(([x,y,z,w,h,d,c,rot,turn],id)=>{
      if(turn)matrix.makeRotationFromEuler(euler.set(0,turn,rot,'YXZ'));
      else matrix.makeRotationZ(rot);
      body.setMatrixAt(id,matrix.scale(v.set(w,h,d)).setPosition(x,y,z));
      body.setColorAt(id,blockTint(c));
    });
    group.add(body);
    panels.finish(group,world.glass);lights.finish(group,world.haze);
    decals.finish(group,world.art);gallery.finish(group,world.exhibition);
    return {group,model,animate,curbLights};
  }


  // Continuous weather fields: bilinear climate interpolation over 192 m wards
  // avoids a fog step at road/chunk boundaries. No timers or random frame noise.
  const humidity=[.37,.56,.85,.18,.71];
  function climate(x,z,seconds,seed) {
    const blend=T.MathUtils.smoothstep;
    const i=Math.floor(x/192),j=Math.floor(z/192);
    const u=blend(x/192-i,0,1),v=blend(z/192-j,0,1);
    const a=humidity[ward(i*192,j*192,seed)];
    const b=humidity[ward((i+1)*192,j*192,seed)];
    const c=humidity[ward(i*192,(j+1)*192,seed)];
    const d=humidity[ward((i+1)*192,(j+1)*192,seed)];
    const coast=(a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
    const phase=(seed%2077)*.021;
    const wave=.29*Math.sin(seconds*TAU/229+phase-.92)+.14*Math.sin(seconds*TAU/91+phase);
    const wet=Math.max(0,Math.min(1,coast+wave+.06));
    let shelter=1;
    for(const site of PLACES) {
      if(site.id==='observatory'||site.id==='archive')continue;
      const dx=Math.abs(x-site.x),dz=Math.abs(z-site.z);
      if(dx>19||dz>19)continue;
      const extent=Math.max(dx,dz);
      const cover=site.id==='canal'?blend(dz,6.5,10.4):1;
      shelter=Math.min(shelter,1-cover*(1-blend(extent,11,18.5)));
    }
    if(z>11&&z<85&&x>44&&x<52&&host.CityRainwalk)
      shelter=Math.min(shelter,host.CityRainwalk.cover(x,z));
    const rain=blend(wet,.33,.87);
    const density=.01012+wet*.00127+rain*.00145;
    return {wet,rain,density,shelter,
      label:rain>.78?'秋雨':rain>.22?'细雨':wet>.34?'薄雾':'晴'};
  }
  function pools(c,size) {
    const rnd=rng(44907);
    c.save();c.scale(size/128,size/128);
    const halo=c.createRadialGradient(64,64,0,64,64,63);
    halo.addColorStop(0,'#ffffffbb');halo.addColorStop(.28,'#ffffff75');
    halo.addColorStop(.82,'#ffffff26');halo.addColorStop(1,'#ffffff00');
    c.fillStyle=halo;c.fillRect(0,0,128,128);
    for(let j=0;j<122;j++){
      const y=rnd()*116+6,falloff=1-Math.abs(y-64)/60;
      const w=(5+rnd()*62)*falloff;
      c.globalAlpha=falloff*(.06+rnd()*.35);c.fillStyle='#ffffff';
      c.fillRect(64-w*.5+(rnd()-.5)*16,y,w,.6+1.9*rnd());
    }
    c.restore();
  }
  function rainySeason(world) {
    const random=rng(world.seed^30257),positions=[],ends=[];
    const count={low:300,medium:760,high:1280};
    for(let k=0;k<count.high;k++){
      const x=random()*28,y=random()*9.25,z=random()*28,speed=13+Math.floor(random()*8);
      for(const end of [0,1]){positions.push(x,y,z);ends.push(speed,end);}
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('ends',new T.Float32BufferAttribute(ends,2));
    const uniforms={clock:{value:0},strength:{value:0}};
    const mat=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:[
        'attribute vec2 ends; varying float visible;',
        'uniform float clock;',
        'void main(){',
        ' vec2 wind=vec2(28.0*clock/36.0,0.);',
        ' vec2 off=mod(position.xz+wind-mod(cameraPosition.xz,28.)+14.,28.)-14.;',
        ' float h=mod(position.y-clock*ends.x*9.25/18.,9.25);',
        ' float radius=length(off);',
        ' visible=smoothstep(1.5,3.,radius)*(1.-smoothstep(9.,13.8,radius));',
        ' visible*=smoothstep(0.,.45,h)*(1.-smoothstep(7.7,9.25,h));',
        ' vec3 p=vec3(cameraPosition.x+off.x,h,cameraPosition.z+off.y);',
        ' p+=vec3(-.043,.17+.006*ends.x,-.012)*ends.y;',
        ' gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}'
      ].join('\n'),
      fragmentShader:[
        'varying float visible; uniform float strength;',
        'void main(){gl_FragColor=vec4(.62,.84,1.,visible*strength*.26);}'
      ].join('\n')
    });
    const rain=new T.LineSegments(geo,mat);rain.frustumCulled=false;
    // One four-vertex instanced quad per nearby traffic or curb reflection.
    const light=new T.InstancedMesh(
      new T.PlaneGeometry(1,1).rotateX(-Math.PI*.5),
      new T.MeshBasicMaterial({map:texture(128,pools),transparent:true,depthWrite:false,
        blending:T.AdditiveBlending,toneMapped:false,fog:false}),36+32);
    const tints=['#5ef5ff','#697ffd','#ff7565','#ff6cba','#69d7ff','#94fff5'];
    const tint=new T.Color(),m=new T.Matrix4();
    for(let k=0;k<36;k++)light.setColorAt(k,tint.set(tints[(k*7+(k>>1))%6]));
    tint.set(CURB_RGB);
    for(let k=36;k<light.count;k++)light.setColorAt(k,tint);
    light.instanceMatrix.setUsage(T.DynamicDrawUsage);
    light.frustumCulled=false;
    world.scene.add(rain,light);
    function project(id,a,road,p,x,z,scale) {
      const px=a?p:road,pz=a?road:p;
      const range=(px-x)*(px-x)+(pz-z)*(pz-z);
      const fade=scale*(1-T.MathUtils.smoothstep(range,770,1849));
      light.setMatrixAt(id,m.makeScale((a?8.4:2.7)*fade,1,(a?2.7:8.4)*fade).setPosition(px,.013,pz));
    }
    return {rain,light,project,
      update(x,z,seconds,fx,weather) {
        const {wet,density,shelter,rain:amount}=weather;
        world.fog.density=density;
        world.haze.opacity=.376+wet*.061;
        world.asphalt.color.setRGB(1-wet*.104,1-wet*.053,1+wet*.045);
        world.sky.material.uniforms.rainfall.value=amount;
        uniforms.clock.value=modulo(seconds,36);
        uniforms.strength.value=amount*shelter;
        rain.visible=!fx.reducedEffects && amount*shelter>.025;
        geo.setDrawRange(0,2*count[fx.quality]);
        light.visible=wet>.075;
        if(!light.visible)return;
        light.material.opacity=.044+wet*.41;
        let id=36;
        // Rough incident light on wet pavement, not a planar mirror.
        // Bind each of the 32 existing quads to a real lamppost. Two blocks
        // straddle the nearest crossing; beyond them the old fade is zero.
        for(let a=0;a<2;a++) {
          const along=a?x:z,cross=a?z:x,axis=Math.round(cross/GRID);
          const nearest=Math.round(along/GRID);
          for(let side=0;side<2;side++) {
            const blockCross=axis-1+side;
            const edge=(1-a)*8+(side?0:4);
            for(let block=nearest-1;block<=nearest;block++) {
              const lamps=world.chunks.get(a?block+':'+blockCross:blockCross+':'+block)?.curbLights||0;
              for(let k=0;k<CURB_AT.length;k++) {
                const p=block*GRID+CURB_AT[k];
                // Centre slightly towards the road from the emitter,
                // then feather into the sidewalk without filling the lane.
                project(id++,a,axis*GRID+(side?1:-1)*(CURB_X-.9),p,x,z,(lamps&(1<<(edge+k))) ? .86 : 0);
              }
            }
          }
        }
        light.instanceMatrix.needsUpdate=true;
      },
      dispose(){
        world.scene.remove(rain,light);
        geo.dispose();mat.dispose();light.dispose();light.geometry.dispose();
        light.material.map?.dispose();light.material.dispose();
      }
    };
  }

  function skyDome() {
    const m=new T.ShaderMaterial({
      uniforms:{daylight:{value:.28},rainfall:{value:0},
        sunDirection:{value:new T.Vector3(0,.73,-.68)},
        moonDirection:{value:new T.Vector3(-.026,.356,-.935)},
        celestial:{value:new T.Vector3(.12,.72,.3)}},
      side:T.BackSide,depthWrite:false,depthTest:true,toneMapped:false,
      vertexShader:[
        'varying vec3 ray;',
        'void main(){ray=position;',
        ' vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);',
        ' gl_Position=p.xyww;}'
      ].join('\n'),
      fragmentShader:[
        'uniform float daylight; uniform float rainfall;',
        'uniform vec3 sunDirection, moonDirection, celestial;',
        'varying vec3 ray;',
        'void main(){',
        ' vec3 d=normalize(ray); float y=max(0.,d.y);',
        ' vec3 midnight=mix(vec3(.32,.36,.54),vec3(.093,.145,.285),smoothstep(0.,.61,y));',
        ' vec3 blue=mix(vec3(.63,.68,.75),vec3(.20,.41,.70),smoothstep(.022,.65,y));',
        ' vec3 sky=mix(midnight,blue,daylight);',
        ' float sd=distance(d,sunDirection), md=distance(d,moonDirection);',
        ' float dusk=celestial.z*exp(-sd*1.45)*exp(-y*5.)*(1.-rainfall*.61);',
        ' sky+=vec3(.38,.19,.05)*dusk;',
        ' vec2 uv=d.xz;',
        ' float star=fract(sin(dot(floor(uv*210.),vec2(42.052,9.14)))*5553.1);',
        ' sky+=vec3(.61,.73,.92)*step(.997,star)*smoothstep(.18,.55,y)',
        '   *(1.-smoothstep(.04,.31,length(fract(uv*210.)-.5)))*(1.-daylight)*(1.-rainfall);',
        ' float sunDisc=(1.-smoothstep(.011,.013,sd))*celestial.x;',
        ' float moonDisc=(1.-smoothstep(.017,.019,md))*celestial.y;',
        ' sky+=vec3(1.,.61,.32)*exp(-sd*10.)*.23*celestial.x;',
        ' sky+=vec3(.27,.43,.65)*exp(-md*15.)*.20*celestial.y;',
        ' sky=mix(sky,vec3(1.,.91,.73),sunDisc);',
        ' sky=mix(sky,vec3(.82,.90,1.),moonDisc);',
        ' vec3 cloud=mix(vec3(.43,.46,.58),vec3(.19,.27,.42),smoothstep(.02,.57,y));',
        ' sky=mix(sky,cloud,rainfall*.37);',
        // Convert our authored display-space palette to the renderer output
        // space. The mirror texture is linear and must not receive encoded sky.
        ' vec3 linear=mix(sky*.0773994,pow(max(vec3(0.),(sky+.055)/1.055),vec3(2.4)),step(vec3(.04045),sky));',
        ' gl_FragColor=vec4(linear,1.);',
        ' #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    const mesh=new T.Mesh(new T.SphereGeometry(1,24,16),m);
    // At depth 1, sky is behind all opaque geometry and before transparents.
    mesh.renderOrder=1000;mesh.frustumCulled=false;return mesh;
  }

  function orbital() {
    const group=new T.Group();
    group.position.set(0,10.45,-39);
    const materials=['#ff8247','#fff6cd','#65ecff','#2e3c63'].map(color=>new T.MeshBasicMaterial({color}));
    function ring(r,t,material,arc=TAU) {
      const m=new T.Mesh(new T.TorusGeometry(r,t,8,96,arc),materials[material]);
      group.add(m);return m;
    }
    ring(4.46,.33,3);
    ring(4.39,.14,0).position.z=.28;
    ring(4.02,.054,1);
    const runner=ring(4.97,.081,2,TAU*.68);
    const orbitalRing=ring(6.41,.078,1);
    orbitalRing.rotation.set(1.21,-.28,0);
    const center=new T.Mesh(new T.OctahedronGeometry(1.49),materials[0]);
    center.scale.y=1.83;group.add(center);
    const cage=new T.Mesh(new T.OctahedronGeometry(1.88),new T.MeshBasicMaterial({wireframe:true,color:'#ffebb8'}));
    cage.scale.y=1.77;group.add(cage);
    for (const sign of [-1,1]) {
      const pylon=new T.Mesh(new T.BoxGeometry(14,.38,.48),materials[3]);
      pylon.position.set(sign*11.38,0,0);group.add(pylon);
      const stripe=new T.Mesh(new T.BoxGeometry(13,.094,.52),materials[2]);
      stripe.position.set(sign*11.38,0,0);group.add(stripe);
    }
    return {group,animate(t){runner.rotation.z=t*.55;center.rotation.y=t*.85;cage.rotation.y=-t*.5;}};
  }

  const modulo=(x,size)=>((x%size)+size)%size;
  function airTraffic(world) {
    const rows=[];
    const parts=[
      [0,0,0,1.72,.53,4.38,'#243552'],
      [0,.48,.17,1.35,.49,2.19,'#557fb3'],
      [0,.8,.3,1.2,.13,1.78,'#93a1bb'],
      [0,-.22,.08,1.5,.11,4.17,'#53e6ff'],
      [0,.13,2.23,1.4,.15,.15,'#fff0b2'],
      [0,.08,-2.23,1.51,.17,.13,'#ff3a59'],
      [-.94,-.17,0,.18,.33,3.1,'#3967ac'],
      [.94,-.17,0,.18,.33,3.1,'#3967ac']
    ];
    const mesh=new T.InstancedMesh(world.cube,world.structure,2*3*2*3*parts.length);
    const c=new T.Color();
    for(let index=0;index<mesh.count;index++)mesh.setColorAt(index,c.set(parts[index%parts.length][6]));
    mesh.frustumCulled=false;
    const matrix=new T.Matrix4();
    for(let a=0;a<2;a++) for(let lane=-1;lane<=1;lane++)for(let dir of [-1,1])
      for(let n=0;n<3;n++) rows.push([a,lane,dir,n]);
    let sizedArray = null;
    return {mesh,move(x,z,t) {
      let id=0;
      const transforms = mesh.instanceMatrix.array;
      const initialize = transforms !== sizedArray;
      for(const [a,lane,dir,n] of rows){
        const cross=a?z:x,along=a?x:z;
        const axis=Math.round(cross/GRID)+lane;
        const road=axis*GRID+dir*3.54;
        const speed=11+hash(axis,dir,914+a)%6;
        const seed=hash(axis,a,dir^world.seed);
        const offset=(seed%122+n*128)+(dir*speed*t);
        const p=along+modulo(offset-along+192,384)-192;
        world.atmosphere.project(id/parts.length,a,road,p,x,z,1);
        const y=(a?10.1:7.35)+.15*Math.sin(t*2+n);
        // Route the central traffic lane up and over the monument.
        const height=y+(!a&&!axis ? 10*(1-T.MathUtils.smoothstep(Math.abs(p+39),7,32)):0);
        for(const [vx,vy,vz,w,h,d] of parts) {
          const q=p+dir*vz,r=road+vx;
          if (initialize) {
            // Part orientation and dimensions are constant for this instance slot.
            matrix.makeScale(a?d:w,h,a?w:d).setPosition(a?q:r,height+vy,a?r:q);
            mesh.setMatrixAt(id,matrix);
          } else {
            // Three stores affine translation in elements 12..14 (column-major).
            const offset=id*16+12;
            transforms[offset]=a?q:r;
            transforms[offset+1]=height+vy;
            transforms[offset+2]=a?r:q;
          }
          id++;
        }
      }
      sizedArray=transforms;
      mesh.instanceMatrix.needsUpdate=true;
    }};
  }

  // Mechanical timetable, independent of frame rate. Five identical local services
  // are enough to cover the whole visibility interval as the player follows the line.
  function railClock(seconds) {
    const phase=modulo(seconds,18),u=Math.max(0,(phase-4)/14);
    const travel=GRID*u*u*(3-2*u);
    return {x:96,y:14,z:-42+(travel>48?96:0)-travel,stopped:phase<4,
      arrival:phase<4?0:18-phase,departure:Math.max(0,4-phase)};
  }
  function railway(world) {
    const data=[];
    const add=(x,y,z,w,h,d,color)=>data.push([x,y,z,w,h,d,color]);
    for(let slot=-2;slot<=2;slot++)for(let j=-1;j<=1;j++) {
      const z=slot*GRID+j*8.16, paint=j===0?'#efd497':'#d6e7f2';
      add(0,-1.09,z,2.51,.37,7.98,'#223454');
      // Open center rails expose the moving underglow to street-level riders.
      add(0,-1.29,z,1.48,.08,6.61,'#30577b');
      add(0,-1.34,z,.48,.07,5.86,'#68f8ec');
      for(const s of [-1,1])add(0,-1.35,z+s*3.44,1.66,.08,.26,'#ffbf52');
      add(0,0,z,2.83,2.12,7.93,paint);
      add(0,1.16,z,2.43,.29,7.51,'#417093');
      add(0,1.36,z,1.21,.18,4.87,'#25355a');
      add(0,-.44,z,2.89,.18,7.95,'#16cce2');
      add(0,.37,z,2.9,.94,7.71,'#163657');
      for(let k=-2;k<=2;k++){
        add(0,.32,z+k*1.47,2.92,.79,1.24,'#486393');
        add(0,.6,z+k*1.47,2.94,.13,1.17,'#8fdbff');
      }
      if(j!==0){
        add(0,.3,z+3.97*j,2.53,1.11,.22,'#20304a');
        add(0,-.56,z+4.02*j,2.37,.14,.14,j<0?'#fffacf':'#ff5545');
      }
    }
    const mesh=new T.InstancedMesh(world.cube,world.structure,data.length);
    const m=new T.Matrix4(),c=new T.Color();
    data.forEach(([x,y,z,w,h,d,color],id)=>{
      mesh.setMatrixAt(id,m.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(id,c.set(color));
    });
    return {mesh,move(x,z,t){
      mesh.visible=Math.abs(x-96)<210;
      if(!mesh.visible)return;
      const rail=railClock(t);
      mesh.position.set(rail.x,rail.y,rail.z+GRID*Math.round((z-rail.z)/GRID));
    }};
  }
  function elevatedLine(box,decals,glow,j) {
    // The full track lives in just the one strip of streamed blocks at x=96.
    for(let n=0;n<8;n++)box(0,11.82,6+12*n,3.83,.21,.23,'#395074');
    for(const s of [-1,1]) {
      box(s*1.53,12.03,48,.9,.66,96,'#293552');
      box(s*1.1,12.55,48,.22,.39,96,'#708ab5');
      box(s*2.05,12.09,48,.095,.12,96,'#66e5f1');
      for(const z of [23,j===-3?82:69]) {
        box(s*7.22,11.54,z,14.81,.49,.68,'#314368');
        box(s*10.14,9.53,z,8.93,.34,.49,'#4c5d87',-s*.46);
        box(s*14.46,8.38,z,.67,7.11,.56,'#344967');
        box(s*12.11,11.27,z,4.57,.13,.78,'#ffbe56');
      }
    }
    if(j!==-1)return;
    for(const s of [-1,1]){
      box(s*6.05,11.61,54,9.86,.43,3.6,'#243759');
      box(s*6.05,11.34,54,9.81,.11,.21,'#ffcd78');
      box(s*1.09,11.52,54,.12,.22,3.81,'#61f4e8');
    }
    for(const u of [49,59]){
      box(0,10.54,u,8.3,1.93,.35,'#142038');
      for(const s of [-1,1]){
        decals.face(0,10.53,u+s*.21,0,s,7.58,1.85,signUV(17));
        glow(0,10.53,u+s*.33,0,s,12,4,'#36d5ff');
      }
    }
  }

  class CityWorld {
    static districtAt(x,z,seed=2077){return WARDS[ward(x,z,seed)][0];}
    static get palette(){return WARDS;}
    static blockPlan(i,j,seed=2077){
      const {id,lots,blockers}=blueprint(i,j,seed);
      return {i,j,id,lots,blockers};
    }
    static get places(){return PLACES;}
    constructor(scene,seed=2077) {
      this.scene=scene;this.seed=seed|0;this.chunks=new Map();
      this.places=PLACES;this.artists=new Set();
      this.exhibition=new T.MeshBasicMaterial({map:texture(1024,exhibitionAtlas),vertexColors:true});
      this.tile=new T.PlaneGeometry(GRID,GRID);
      this.cube=shadedUnit();
      this.asphalt=new T.MeshBasicMaterial({map:texture(1536,roadTexture)});
      this.structure=new T.MeshBasicMaterial({vertexColors:true});
      this.optics=host.CityOptics?new host.CityOptics():null;
      if(this.optics) {
        // Evaluate one light term per vertex, not a full per-fragment lighting
        // model on every facade. Lamp signs remain separate emissive art.
        this.textureLight={direction:{value:new T.Vector3(0,1,0)},amount:{value:0}};
        this.structure.onBeforeCompile=shader=>{
          shader.uniforms.cityDirection=this.textureLight.direction;
          shader.uniforms.cityDirect=this.textureLight.amount;
          shader.vertexShader='uniform vec3 cityDirection; uniform float cityDirect;\n'+
            shader.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
              vec3 cityNormal=normal;
              #ifdef USE_INSTANCING
                mat3 im=mat3(instanceMatrix);
                cityNormal=im*(cityNormal/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));
              #endif
              cityNormal=normalize(mat3(modelMatrix)*cityNormal);
              vColor.rgb*=1.+cityDirect*(dot(cityNormal,cityDirection)*.47+.09);
            `);
        };
      }
      this.glass=new T.MeshBasicMaterial({map:texture(2048,signage),vertexColors:true});
      this.art=new T.MeshBasicMaterial({map:texture(2048,siteAtlas),vertexColors:true});
      this.haze=new T.MeshBasicMaterial({
        map:texture(128,halo),vertexColors:true,blending:T.AdditiveBlending,
        depthWrite:false,transparent:true,side:T.DoubleSide,opacity:.39,fog:false
      });
      this.haze.forceSinglePass=true;
      this.sky=skyDome();this.ring=orbital();this.traffic=airTraffic(this);this.rail=railway(this);
      this.effects={quality:'medium',reducedEffects:!!host.matchMedia?.('(prefers-reduced-motion: reduce)').matches};
      this.atmosphere=rainySeason(this);
      this.oldFog=scene.fog;
      this.fog=new T.FogExp2(0x58669e,.0104);scene.fog=this.fog;
      scene.add(this.sky,this.traffic.mesh,this.ring.group,this.rail.mesh);
      this.update(0,5,0,0);
    }
    setEffects(options={}) {
      const {quality,reducedEffects}=options;
      if(quality==='low'||quality==='medium'||quality==='high')this.effects.quality=quality;
      if(typeof reducedEffects==='boolean')this.effects.reducedEffects=reducedEffects;
      if(this.effects.reducedEffects)this.atmosphere.rain.visible=false;
      if(this.effects.quality==='low')this.optics?.dropTarget();
    }
    weatherAt(x,z,time=this.time){return climate(x,z,time,this.seed);}
    districtAt(x,z){return CityWorld.districtAt(x,z,this.seed);}
    tramAt(time=this.time){return railClock(time);}
    // A separate sight-line test: no change to player, rider or pathfinding
    // collision. Each venue spans at most ±17 m; a camera reaches <5 m.
    cameraLimit(x,y,z,dx,dy,dz,limit=1,pad=.18) {
      if(this.workshopCamera&&x>-77&&x< -61&&z>-23&&z< -4)
        limit=trimCamera(this.workshopCamera,x+GRID,y,z+GRID,dx,dy,dz,limit,pad);
      if(this.rainwalkCamera&&x>19&&x<63&&z>6&&z<91)
        limit=trimCamera(this.rainwalkCamera,x,y,z,dx,dy,dz,limit,pad);
      for(let k=0;k<VENUES.length&&limit>0;k++) {
        const site=VENUES[k],u=x-site.x,v=z-site.z;
        if(Math.abs(u)>23||Math.abs(v)>23)continue;
        limit=trimCamera(venuePlan(site).cameraShapes,u,y,v,dx,dy,dz,limit,pad);
      }
      return limit;
    }
    isBlocked(x,z,radius=.42) {
      const i=Math.floor(x/GRID), j=Math.floor(z/GRID);
      const localX=x-i*GRID,localZ=z-j*GRID;
      if(radius<9 && (localX<9.5-radius || localZ<9.5-radius ||
        localX>86.5+radius || localZ>86.5+radius)) return false;
      const block=this.chunks.get(i+':'+j);
      const data=block?block.model:blueprint(i,j,this.seed);
      for(const b of data.blockers) {
        const dx=Math.max(b.x0-localX,0,localX-b.x1);
        const dz=Math.max(b.z0-localZ,0,localZ-b.z1);
        if(dx*dx+dz*dz<=radius*radius)return true;
      }
      return false;
    }
    release(key,chunk) {
      this.scene.remove(chunk.group);
      chunk.group.traverse(m=>{
        if(m.isInstancedMesh)m.dispose();
        if(m.userData.localGeometry)m.geometry.dispose();
      });
      if(chunk.animate)this.artists.delete(chunk.animate);
      this.chunks.delete(key);
    }
    // Only plain procedural street geometry may be reused, and only for an
    // immediate adjacent return. Its WebGL buffers are still released on exit.
    ordinaryBytes(chunk) {
      if (chunk.animate||chunk.model.fixtures.length||chunk.group.userData.authoredVenue||chunk.group.userData.dynamicVenue) return 0;
      let bytes=0;
      for (const m of chunk.group.children) {
        if (m.children.length) return 0;
        if (m.geometry===this.tile && m.material===this.asphalt) continue;
        if (m.isInstancedMesh && m.geometry===this.cube && m.material===this.structure) {
          bytes+=m.instanceMatrix.array.byteLength+(m.instanceColor?.array.byteLength||0); continue;
        }
        if (!m.isMesh||!m.userData.localGeometry||
            (m.material!==this.glass && m.material!==this.haze && m.material!==this.art)) return 0;
        const g=m.geometry;
        for (const a of Object.values(g.attributes)) bytes+=a.array.byteLength;
        bytes+=g.index?.array.byteLength||0;
      }
      return bytes;
    }
    stream(i,j) {
      const adjacent=Math.abs(i-this.cx)+Math.abs(j-this.cz)===1;
      const old=adjacent?this.returnStrip:null, strip=new Map(); let bytes=0;
      for(const [key,chunk] of this.chunks) {
        if(Math.abs(chunk.model.i-i)<=RADIUS && Math.abs(chunk.model.j-j)<=RADIUS) continue;
        this.release(key,chunk);
        if (adjacent && strip.size<5) {
          const size=this.ordinaryBytes(chunk);
          if (size && bytes+size<=512*1024) {strip.set(key,chunk);bytes+=size;}
        }
      }
      this.returnStrip=strip;
      for(let a=i-RADIUS;a<=i+RADIUS;a++)for(let b=j-RADIUS;b<=j+RADIUS;b++){
        const key=a+':'+b;
        if(this.chunks.has(key))continue;
        const chunk=old?.get(key)||streetBlock(a,b,this);this.chunks.set(key,chunk);
        this.scene.add(chunk.group);
        if(chunk.animate)this.artists.add(chunk.animate);
      }
      this.cx=i;this.cz=j;
    }
    update(x,z,dt,time) {
      const i=Math.floor(x/GRID), j=Math.floor(z/GRID);
      if(i!==this.cx||j!==this.cz)this.stream(i,j);
      this.time=Number.isFinite(time)?time:(this.time||0)+(dt||0);
      // Freeze ambience when reduced motion is selected. The timetable remains
      // a gameplay clock: actual trains still line up with their boarding events.
      if(!this.effects.reducedEffects||this.ambientTime===undefined)this.ambientTime=this.time;
      this.weather=climate(x,z,this.time,this.seed);
      this.traffic.move(x,z,this.ambientTime);
      this.atmosphere.update(x,z,this.ambientTime,this.effects,this.weather);
      this.rail.move(x,z,this.time);
      this.ring.group.visible=Math.abs(x)<192&&Math.abs(z+39)<192;
      this.ring.animate(this.ambientTime);
      for(const animate of this.artists)animate(x,z,this.ambientTime,this.effects.reducedEffects);
    }
    dispose() {
      this.returnStrip?.clear();
      for(const [key,chunk] of this.chunks)this.release(key,chunk);
      this.scene.remove(this.sky,this.ring.group,this.traffic.mesh,this.rail.mesh);
      this.rail.mesh.dispose();this.atmosphere.dispose();this.optics?.dispose();
      this.sky.geometry.dispose();this.sky.material.dispose();
      this.traffic.mesh.dispose();
      const materials=new Set([this.asphalt,this.glass,this.haze,this.structure,this.art,this.exhibition]);
      this.ring.group.traverse(m=>{if(m.isMesh){m.geometry.dispose();materials.add(m.material);}});
      for(const m of materials){if(m.map)m.map.dispose();m.dispose();}
      this.tile.dispose();this.cube.dispose();
      if(this.scene.fog===this.fog)this.scene.fog=this.oldFog;
    }
  }
  host.CityWorld=CityWorld;
})(typeof window==='undefined'?globalThis:window);
