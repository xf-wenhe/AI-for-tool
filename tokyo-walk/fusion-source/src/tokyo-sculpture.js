// Fifty original studies of public silhouettes, not scanned reproductions.
// The existing Shell receives every triangle: no new materials, render passes,
// textures, per-frame allocations or persistent objects per street cell.
const stone=0xdbcdb6,iron=0x3b4651,glass=0xbad8e5,silver=0xaebdbf,pearl=0xf3ece1,
  red=0xd04427,brick=0x9a5743,wood=0xbc8252,oak=0x714730,jade=0x507771,
  gold=0xe1ad55,slate=0x405259,leaf=0x71805a,ink=0x242f38;
const white=[2112,1600,100,100], light=[2056,1544,40,235],
  pane=[514,3,164,162], grid=[512,0,512,512], warm=[1536,512,512,512];
const flip=[-1,1], tau=Math.PI*2;

// Preserve the actual doorway, including the space of a swinging door.
// A shallow stone reveal and metal sill replace the ordinary shop fascia.
export function galleryBase(g,length,height,doorX,opening,near,item) {
  const traditional=['pagoda','meiji','akagi','zojo','kabuki','sumo','nezu','budokan'].includes(item.id);
  const heritage=['akasaka','wako','station','met','nature','honkan','tsukiji'].includes(item.id);
  const board=traditional?(item.id==='pagoda'||item.id==='zojo'?red:oak):heritage?
    (item.id==='station'||item.id==='met'?brick:stone):item.id==='tower'?red:null;
  const trim=board??[iron,stone,oak,slate,brick][Math.floor(item.index/10)];
  const footer=traditional?oak:heritage?stone:iron;
  const wall=(x,width)=>{
    if(width<.001)return;
    const n=Math.max(1,Math.round(width/2.6)),w=width/n;
    if(width<.57){g.front(x,0,width,height,0,white,trim);return;}
    g.front(x,0,width,.39,0,white,footer);
    g.front(x,height-.65,width,.65,0,white,trim);
    for(let i=0;i<n;i++){
      const u=x+i*w;
      g.front(u,.39,w,height-1.04,0,traditional?white:heritage?[1538,515,165,164]:pane,traditional?stone:i%3===2?stone:glass);
      if(!near)continue;
      if(traditional){
        for(let j=1;j<5;j++)g.box(u+w*j/5,.394,0,.033,height-1.052,.035,oak);
        for(const y of [.81,1.47,2.09])g.box(u,y,.035,w,.037,.021,oak);
        g.box(u+.01,0,0,.208,height-.1,.173,trim);
        g.box(u,height-.478,0,.315,.102,.216,wood);
        g.box(u,0,0,.257,.243,.209,slate);
      }else if(heritage){
        g.box(u,0,0,.224,height-.07,.125,trim);
        g.box(u,.26,0,.281,.098,.157,stone);
        g.box(u,height-.612,0,.284,.155,.156,pearl);
        g.box(u,height-.66,0,w,.05,.111,pearl);
      }else{
        g.box(u,0,0,.135,height-.1,.09,trim);
      }
      g.box(u+.139,.38,0,w-.14,.045,.102,silver);
      g.front(u+.142,height-.74,w-.18,.043,.012,light,pearl);
    }
  };
  if(doorX===null)wall(0,length);
  else{wall(0,doorX-opening/2);wall(doorX+opening/2,length-doorX-opening/2);}
  g.box(0,height-.19,0,length,.18,traditional?.59:.31,traditional?slate:trim);
  if(near&&length>3){
    // A small two-digit wayfinding plaque. Keep the existing opening free.
    const x=doorX===null||doorX>length/2?.39:length-1.41;
    const y=height-.62;
    g.box(x,y,.122,1.02,.405,.081,ink);
    for(const [i,v] of [...item.number].entries()){
      const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
      const left=x+.285+i*.267,top=y+.337;
      const strokes=[[0,0,.157,.022],[.135,-.127,.022,.126],[.135,-.261,.022,.126],
        [0,-.264,.157,.022],[0,-.261,.022,.126],[0,-.127,.022,.126],[0,-.132,.157,.022]];
      for(const code of digits[Number(v)]){
        const [sx,sy,w,h]=strokes[code.charCodeAt(0)-97];
        g.front(left+sx,top+sy,w,h,.206,light,pearl);
      }
    }
  }
  if(near)g.front(.12,height-.14,length-.24,.039,traditional?.593:.312,light,gold);
}

export function exhibition(g,b,base,near){
  const id=b.exhibit.id,W=b.width,H=b.exhibit.height-base,D=b.depth;
  const c=Math.cos(b.rot),s=Math.sin(b.rot);
  g.wall(0,0,-c,s); // local +z faces the promenade to the north
  const pt=([x,y,z])=>g.pt(x*W,base+y*H,z*D);
  function face(a,b,c,d,col,tex=white,shade=1){
    pt(a);pt(b);pt(c);pt(d);g.face(tex,col,shade);
  }
  // One shared construction for polygonal drums, domes, offset cornices,
  // stepping office floors and flared supports. Rings run clockwise facing up.
  function loft(a,k,y,t,col,tex=white,close=true){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      face([a[i][0],y,a[i][1]],[a[j][0],y,a[j][1]],
        [k[j][0],t,k[j][1]],[k[i][0],t,k[i][1]],col,tex);
    }
    if(!close)return;
    // Convex cap as a strip; no triangle-fan degeneracies.
    const cap=(v,y,up)=>{
      const p=i=>[v[i][0],y,v[i][1]];
      for(let i=0,j=v.length-1;i+1<j;i++,j--){
        if(up)face(p(i),p(i+1),p(j-1),p(j),col);
        else face(p(j),p(j-1),p(i+1),p(i),col,white,.7);
      }
    };
    cap(k,t,true);
    if(y>0)cap(a,y,false);
  }
  const rect=(x,z,w,d)=>[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]];
  const ring=(x,z,w,d,n)=>Array.from({length:n},(_,i)=>{
    const f=(i-.5)*tau/n;return [x+Math.sin(f)*w*.5,z+Math.cos(f)*d*.5];
  });
  function box(x,y,z,w,h,d,col,tex=white){
    const a=rect(x,z,w,d);loft(a,a,y,y+h,col,tex);
  }
  function slope(x,y,z,w,h,d,col,r=.55,l=r,off=0,tex=white){
    loft(rect(x,z,w,d),rect(x+off,z,w*r,d*l),y,y+h,col,tex);
  }
  const N=near?16:8;
  function drum(x,y,z,w,h,d,col,r=1,n=N,tex=white){
    loft(ring(x,z,w,d,n),ring(x,z,w*r,d*r,n),y,y+h,col,tex);
  }
  function dome(x,y,z,w,h,d,col,round=false){
    const n=near?6:4;
    for(let i=0;i<n;i++){
      const shape=v=>(round?-Math.PI/2+.08:.0)+(round?Math.PI-.16:Math.PI/2-.075)*v/n;
      const phi=shape(i),next=shape(i+1),r=Math.cos(phi),v=Math.cos(next);
      const alt=t=>y+h*(round?.5+.5*Math.sin(t):Math.sin(t));
      loft(ring(x,z,w*r,d*r,N),ring(x,z,w*v,d*v,N),alt(phi),alt(next),col,white,i===n-1);
    }
  }
  function strip(x,y,u,v,z,r,col,tex=white){
    const dx=(u-x)*W,dy=(v-y)*H,f=r*.5/Math.hypot(dx,dy),a=-dy*f/W,k=dx*f/H;
    face([x-a,y-k,z],[u-a,v-k,z],[u+a,v+k,z],[x+a,y+k,z],col,tex);
  }
  function fins(x,y,z,w,h,n,col,width=.008,d=.022){
    for(let i=0;i<=n;i++){
      if(!near&&i>0&&i<n&&i%2)continue;
      box(x+w*(i/n-.5),y,z,width,h,d,col);
    }
  }
  const ribbons=(n,y,h,w,d,col,thick=.015,x=0,z=0)=>{
    for(let i=0;i<n;i++)box(x,y+h*i/n,z,w,thick,d,col);
  };
  function trellis(x,y,w,h,z,n,col,r){
    for(let j=0;j<n;j++){
      const left=x-w/2+j*w/n,right=left+w/n;
      for(let k=0;k<3;k++){
        const low=y+h*k/3,high=low+h/3;
        strip(left,low,right,high,z,r,col);
        strip(left,high,right,low,z+.001,r,col);
      }
    }
  }
  function temple(x,y,z,w,h,d,col){
    box(x,y,z,w,.095*h,d,oak);
    slope(x,y+.09*h,z,w*1.02,.14*h,d*1.02,col,.93,.90);
    slope(x,y+.23*h,z,w*.95,.67*h,d*.90,col,.68,.048);
    box(x,y+.90*h,z,w*.71,.10*h,d*.062,iron);
    if(near)for(let i=-5;i<=5;i++)box(x+w*i*.084,y-.035*h,z+d*.466,.012,h*.075,.056,wood);
  }
  function tower(x,y,z,w,h,d,tint=glass,n=6){
    box(x,y,z,w,h,d,tint,grid);
    ribbons(n,y,h,w+.012,d+.012,silver,.009,x,z);
    fins(x,y,z+d/2,w,h,near?6:2,silver,.009,.018);
  }
  function ripple(fn,n,y,top,depth,col,tex=white){
    for(let i=0;i<n;i++){
      const x=i/n-.5,u=(i+1)/n-.5,a=fn(x),q=fn(u);
      const p=[x,y,a],r=[u,y,q],v=[u,top,q],t=[x,top,a];
      face(p,r,v,t,col,tex);
      face(t,v,[u,top,depth],[x,top,depth],silver);
      if(i===0)face([x,y,depth],p,t,[x,top,depth],silver);
      if(i===n-1)face(r,[u,y,depth],[u,top,depth],v,silver);
      if(near)box(x,y,a,.007,top-y,.016,pearl);
    }
  }
  function saddle(fn,n,depth,col){
    for(let i=0;i<n;i++){
      const x=i/n-.5,u=(i+1)/n-.5,a=fn(x),k=fn(u);
      face([x,a,depth],[u,k,depth],[u,k,-depth],[x,a,-depth],col);
      face([x,a-.067,depth],[u,k-.067,depth],[u,k,depth],[x,a,depth],iron);
      face([u,k-.067,-depth],[x,a-.067,-depth],[x,a,-depth],[u,k,-depth],iron);
      face([x,a-.067,-depth],[u,k-.067,-depth],[u,k-.067,depth],[x,a-.067,depth],stone);
      if(i===0)face([x,a-.067,-depth],[x,a-.067,depth],[x,a,depth],[x,a,-depth],iron);
      if(i===n-1)face([u,k-.067,depth],[u,k-.067,-depth],[u,k,-depth],[u,k,depth],iron);
    }
  }
  switch(id){
    case 'tower': {
      // Rings of alternating enamel around a hollow, progressively tapering leg set.
      const widths=[.91,.56,.36,.22,.16,.12,.09];
      for(let i=0;i<6;i++){
        const y=i*.1,r=widths[i]/2,t=widths[i+1]/2,col=i===4?pearl:red;
        // Solid legs and rear cross bracing stay readable when the sky is
        // visible through the trusses from below.
        g.wall(0,0,-c,s);
        const w=.014+.066*r;
        for(const u of flip)for(const v of flip){
          loft(rect(r*u,r*v,w,w),rect(t*u,t*v,w*.84,w*.84),y,y+.1,col);
          if(i===0){
            box(r*u,0,r*v,.087,.014,.087,slate);
            loft(rect(r*u,r*v,.068,.068),rect(.126*u,.126*v,.026,.026),0,.193,red);
          }
        }
        if(i===0){
          for(let k=0;k<10;k++){
            const a=k*.076-.38,x=a+.076;
            const h=u=>.152-.72*u*u;
            const d=u=>.352+.45*u*u;
            face([a,h(a),d(a)],[x,h(x),d(x)],[x,h(x)+.015,d(x)],[a,h(a)+.015,d(a)],red);
            if(near&&Math.abs(x)<.27){
              const z=d(x);
              loft(rect(x,z,.005,.007),rect(x*.63,.174,.005,.007),h(x),.202,red);
            }
          }
        }
        for(let side=0;side<4;side++){
          const a=b.rot+Math.PI+side*Math.PI/2;
          g.wall(0,0,Math.cos(a),-Math.sin(a));
          const dimension=side%2?D:W,depth=side%2?W:D;
          const truss=(x,u,w)=>{
            g.pt((x-w)*dimension,base+y*H,r*depth);g.pt((x+w)*dimension,base+y*H,r*depth);
            g.pt((u+w)*dimension,base+(y+.1)*H,t*depth);g.pt((u-w)*dimension,base+(y+.1)*H,t*depth);
            g.face(white,col);
            g.pt((x+w)*dimension,base+y*H,r*depth);g.pt((x-w)*dimension,base+y*H,r*depth);
            g.pt((u-w)*dimension,base+(y+.1)*H,t*depth);g.pt((u+w)*dimension,base+(y+.1)*H,t*depth);
            g.face(white,col,.77);
          };
          for(const sign of flip){truss(sign*r,sign*t,.014);if(i&&near)truss(sign*r,-sign*t,.0085);}
        }
      }
      g.wall(0,0,-c,s);
      for(const [y,w] of [[.2,.41],[.3,.264],[.60,.173]]){
        box(0,y,0,w,.021,w,red);box(0,y+.021,0,w-.014,.029,w-.014,glass,grid);
        box(0,y+.05,0,w,.012,w,pearl);
      }
      for(const y of [.462,.561]){
        const r=y===.462?.163:.13;
        box(0,y,0,r,.008,r,y===.462?pearl:red);
      }
      for(let i=0;i<6;i++)drum(0,.653+i*.057,0,.078-i*.009,.057,.078-i*.009,i%2?red:pearl,.87,8);
      break;
    }
    case 'sky':
      drum(0,0,0,.61,.64,.72,silver,.29,N,grid);
      for(let i=0;i<(near?12:6);i++){
        const a=tau*i/(near?12:6);
        loft(rect(Math.sin(a)*.303,Math.cos(a)*.358,.016,.024),
             rect(Math.sin(a)*.09,Math.cos(a)*.105,.012,.022),0,.64,pearl);
      }
      for(const [y,w] of [[.47,.33],[.65,.229]]){
        drum(0,y,0,w,.047,w*1.43,glass,1.3,N,pane);
        drum(0,y+.047,0,w*1.31,.012,w*1.88,pearl);
      }
      drum(0,.61,0,.135,.20,.188,silver,.67);
      drum(0,.8,0,.056,.2,.087,pearl,.46);break;
    case 'twin':
      tower(0,0,0,.94,.64,.78,silver,8);
      for(const side of flip){
        const x=.258*side;
        drum(x,.637,0,.482,.29,.74,pearl,.97,8,grid);
        drum(x,.927,0,.428,.067,.674,iron,.72,8,grid);
        box(x,0,.402,.054,.888,.058,silver);
        for(let j=0;j<7;j++)box(x,.08+j*.113,.433,.028,.082,.012,iron,pane);
      }break;
    case 'park':
      for(let i=0;i<3;i++){
        const x=(i-1)*.31,h=.67+i*.117;
        tower(x,0,0,.309,h,.85,silver,8);
        slope(x,h,0,.31,.09,.92,slate,.09,.78);
      }break;
    case 'fuji':
      for(const d of flip)tower(d*.374,0,0,.244,.93,.77,silver,6);
      for(const h of [.17,.49,.86])box(0,h,-.08,.54,.078,.32,pearl,grid);
      dome(.073,.535,.185,.39,.36,.37,silver,true);
      drum(.073,.686,.185,.397,.053,.376,glass,1,N,pane);
      for(const y of [.676,.737])drum(.073,y,.185,.398,.01,.379,pearl);
      box(.077,.522,.097,.25,.049,.264,silver);
      for(const x of [-.247,-.123,.24])box(x,0,.25,.018,.96,.044,silver);
      box(0,.954,0,.933,.04,.79,silver);break;
    case 'station':
      box(0,0,0,.97,.61,.85,brick);
      ribbons(3,.008,.6,.98,.87,stone,.032);
      for(let i=-5;i<=5;i++){
        if(Math.abs(i)===4)continue;
        box(i*.081,.1,.43,.055,.44,.018,pearl,pane);
      }
      slope(0,.61,0,.979,.152,.88,slate,.93,.46);
      for(const d of flip){
        drum(.353*d,0,.146,.262,.68,.63,stone,.96,8,warm);
        dome(.353*d,.68,.146,.255,.30,.553,iron);
        box(.353*d,.96,.146,.04,.04,.057,stone);
      }break;
    case 'forum':
      drum(0,0,0,1,.958,.76,glass,1,N,grid);
      for(const y of [.04,.941])drum(0,y,0,1.01,.048,.771,silver);
      for(let i=0;i<N;i++){
        const a=(i-.5)*tau/N;
        box(.5*Math.sin(a),0,.38*Math.cos(a),.008,.971,.011,pearl);
      }break;

    case 'mori':
      drum(0,0,0,.938,.93,.87,glass,1,N,grid);
      for(let i=0;i<N;i++){
        const a=(i-.5)*tau/N;
        box(.467*Math.sin(a),0,.436*Math.cos(a),.021,.96,.034,silver);
      }
      drum(0,.93,0,.921,.069,.87,silver,.88);
      break;
    case 'amber':
      box(0,0,0,.913,.846,.79,0xe4a54b);
      if(near)for(let i=0;i<12;i++){
        const y=.024+.067*i;
        face([-.45,y,.397],[.45,y,.397],[.45,y+.055,.397],[-.45,y+.055,.397],0xffb343,pane,1.4);
      }
      ribbons(near?13:6,.03,.81,.924,.809,oak,.009);
      fins(0,0,.404,.898,.836,12,stone,.004);
      for(let i=0;i<3;i++)box(0,.843+i*.05,0,.97-i*.02,.05,.87-i*.02,pearl);
      break;
    case 'asakusa':
      for(let i=0;i<6;i++){
        const y=i*.152,tilt=i%2?1:-1;
        box(0,y,0,.942,.155,.865,glass,pane);
        fins(0,y,.441,.939,.15,15,wood);
        saddle(x=>y+.143+x*.065*tilt+(i===5?.045:0),1,.49,slate);
      }break;
    case 'hermes':
      box(0,0,0,.951,.984,.832,0xcce0dd);
      fins(0,0,.418,.95,.98,near?12:6,iron,.006,.011);
      ribbons(near?16:8,.002,.977,.961,.844,silver,.008);
      if(near)for(let u=0;u<12;u++){
        for(let v=0;v<16;v++){
          const x=-.472+u*.95/12,y=.012+v*.977/16;
          const z=.422;
          face([x,y,z],[x+.071,y,z],[x+.071,y+.048,z],[x,y+.048,z],(u+3*v)%7>1?0x899b95:0xd5cdab,light,.87);
        }
      }
      box(0,.98,0,.965,.02,.845,silver);break;
    case 'mikimoto2':
      box(0,0,0,.946,.998,.84,0xe5b7b5);
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const x=-.338+i*.214+Math.sin(j*3+i)*.04,y=.107+j*.247;
        const w=.08+.036*((i+j*3)%3),z=.422;
        face([x-w/2,y-.065,z],[x+w*.38,y-.081,z],[x+w*.61,y+.03,z],[x-w*.21,y+.102,z],glass,pane);
      }break;
    case 'mikimoto':
      box(0,0,0,.936,.996,.82,glass,grid);
      trellis(0,.008,.934,.978,.413,near?9:4,silver,.083);
      for(let j=0;j<4;j++)strip(-.468,.24*j+.13,.468,.24*j+.239,.415,.095,pearl,light);
      break;
    case 'six':
      box(0,0,0,.99,.837,.804,silver,grid);
      ribbons(4,0,.845,1,.955,stone,.049);
      box(0,.836,0,.997,.073,.87,iron);
      for(let i=0;i<8;i++)drum((i-3.5)*.114,.901,.224,.123,.078+.012*(i%2),.243,i%2?leaf:jade,.89,6);
      break;
    case 'kiriko':{
      let last=rect(0,0,.855,.795);
      for(let i=0;i<4;i++){
        const shape=i%2?rect(.033,0,.89,.815):rect(-.021,0,.943,.926);
        loft(last,shape,i*.249,(i+1)*.249,i%2?glass:silver,grid,false);
        last=shape;
      }
      box(.033,.989,0,.902,.011,.824,iron);
      trellis(0,.02,.931,.95,.467,3,silver,.102);break;
    }
    case 'ginza':
      box(0,0,0,.969,.991,.846,0xe5dfd7);
      if(near)for(const u of flip)for(let j=0;j<3;j++)
        box(.477*u,.073+.29*j,0,.022,.211,.776,stone,pane);
      for(const [y,h] of [[.02,.511],[.69,.283]])trellis(0,y,.939,h,.426,near?13:7,silver,.093);
      box(0,.559,.422,.94,.119,.026,glass,pane);
      box(0,.53,.438,.98,.025,.133,iron);break;
    case 'kabuki':
      tower(0,0,-.23,.857,.997,.451,silver,8);
      box(0,0,.214,.947,.243,.464,pearl);
      fins(0,0,.448,.93,.239,9,brick,.018,.044);
      temple(0,.238,.229,.995,.224,.51,iron);
      temple(0,.162,.382,.408,.227,.24,slate);
      for(let k=-4;k<=4;k++){
        const x=k*.102;
        box(x,.03,.45,.075,.089,.012,wood,pane);
        if(near)box(x,.124,.461,.082,.008,.02,red);
      }
      break;
    case 'wako':{
      box(0,0,0,.946,.55,.87,stone);
      fins(0,.02,.437,.911,.527,9,pearl,.023,.044);
      for(let i=0;i<9;i++)box((i-4)*.101,.066,.439,.068,.439,.011,silver,pane);
      box(0,.529,0,.977,.062,.9,pearl);
      if(near)for(let i=-4;i<=4;i++){
        const x=i*.101;
        for(let j=0;j<6;j++){
          const f=j*Math.PI/6,a=(j+1)*Math.PI/6;
          strip(x+.035*Math.cos(f),.427+.059*Math.sin(f),x+.035*Math.cos(a),.427+.059*Math.sin(a),.452,.094,pearl);
        }
      }
      drum(.28,.549,.288,.344,.379,.337,stone,1,8);
      dome(.28,.924,.288,.35,.074,.34,slate);
      const x=.28,y=.754,r=.091;
      const tickCount=near?24:12;
      for(let i=0;i<tickCount;i++){
        const a=tau*i/tickCount,k=tau*(i+1)/tickCount;
        const p=(u,s)=>[x+s*Math.sin(u),y+s*W/H*Math.cos(u),.461];
        face(p(a,r),p(a,r*.05),p(k,r*.05),p(k,r),pearl);
        if(near&&i%2===0)strip(...p(a,r*.87).slice(0,2),...p(a,r).slice(0,2),.462,.065,oak);
      }
      strip(x,y,x-.045,y+.05,.464,.111,ink);strip(x,y,x+.061,y+.068,.464,.085,ink);break;
    }
    case 'kitte':
      tower(.069,0,-.165,.793,.995,.604,glass,7);
      box(0,0,.282,.965,.29,.386,pearl);
      for(let i=0;i<8;i++)box((i-3.5)*.118,.02,.478,.076,.24,.009,silver,pane);
      box(0,.285,.277,.974,.024,.409,stone);break;
    case 'tsukiji':
      box(0,0,0,.98,.46,.91,stone);
      box(0,.445,0,.59,.169,.869,stone);
      dome(0,.61,0,.466,.382,.756,stone);
      for(const a of flip){
        drum(a*.385,.43,.291,.153,.253,.223,stone,1,8);
        dome(a*.385,.683,.291,.151,.141,.224,slate);
      }
      fins(0,.018,.464,.54,.395,6,oak,.018);break;
    case 'timber':
      slope(0,0,0,.782,.951,.762,glass,1.122,1.07,0,pane);
      trellis(0,.027,.955,.93,.44,5,wood,.149);
      trellis(.008,.117,.819,.858,.477,5,stone,.083);
      for(const u of flip)for(let i=0;i<(near?7:3);i++){
        const z=-.38+i*.76/(near?6:2);
        loft(rect(.395*u,z,.016,.015),rect(.476*u,z+.1,.016,.015),0,.949,wood);
      }
      break;
    case 'prada':
      box(0,0,0,.899,.687,.843,glass,pane);
      slope(0,.687,0,.899,.307,.843,glass,.607,.62,.155,pane);
      trellis(0,.016,.89,.664,.428,5,pearl,.098);
      strip(-.449,.687,-.116,.991,.423,.113,silver);break;
    case 'dior':
      box(0,0,-.095,.97,.974,.73,pearl);
      for(let i=0;i<4;i++){
        ripple(x=>.389+.048*Math.sin(9.424*x+i),near?16:8,i*.244,i*.244+.217,.249,i%2?pearl:0xe5dfce);
        box(0,i*.244+.217,0,1,.027,.919,silver);
      }break;
    case 'ao':
      box(.247,0,-.067,.467,.509,.69,glass,grid);
      drum(-.159,0,.04,.657,.996,.898,silver,.87,N,grid);
      for(let i=0;i<7;i++)drum(-.159,.03+i*.139,.04,.676-i*.012,.013,.914-i*.016,iron);
      break;
    case 'hills':
      box(0,0,0,.987,.967,.89,silver);
      box(0,.212,.451,.985,.522,.021,glass,grid);
      box(0,.739,.44,.993,.062,.093,iron);
      fins(0,.205,.466,.972,.512,6,slate);
      if(near)for(const u of flip){
        box(.491*u,.11,0,.012,.44,.716,0x98a5a1,grid);
        for(let i=0;i<7;i++)box(.497*u,.546,i*.119-.357,.012,.411,.005,0x777d7a);
      }
      box(0,.97,0,1,.03,.914,stone);break;
    case 'fold':
      box(0,0,0,.887,.327,.771,silver,pane);
      saddle(x=>.996-Math.abs(x)*1.21-x*.025,2,.48,slate);
      for(const sign of flip)strip(sign*.445,.014,sign*.417,.44,.369,.133,iron);
      break;
    case 'wave':
      box(0,0,-.161,.99,.941,.661,glass,grid);
      ripple(x=>.33+.115*Math.sin(10*x),near?24:12,0,.936,.149,glass,pane);
      saddle(x=>.99-Math.abs(x)*.094,2,.481,silver);break;
    case 'nezu':
      box(0,0,0,.89,.431,.704,glass,grid);
      fins(0,0,.374,.879,.452,near?26:10,wood,.009,.023);
      temple(0,.415,0,.985,.556,.979,iron);break;
    case 'mary':
      for(const u of flip){
        loft(rect(.245*u,0,.437,.918),rect(.08*u,.159,.137,.074),0,.926,silver);
        face([u*.038,0,.465],[u*.468,0,.465],[u*.153,.93,.199],[u*.022,.93,.199],pearl);
      }
      box(.428,0,.421,.017,.987,.016,iron);box(.428,.873,.421,.127,.013,.016,iron);
      break;
    case 'akagi':
      box(0,0,0,.771,.47,.757,silver,pane);
      fins(0,0,.392,.76,.478,5,oak,.015);
      temple(0,.467,0,.96,.52,.91,jade);
      box(0,.248,.423,.903,.06,.065,wood);break;
    case 'dome':
      drum(0,0,0,.926,.41,.932,silver,1,N,grid);
      drum(0,.39,0,.978,.092,.98,iron);
      dome(0,.481,0,.975,.518,.975,pearl);break;
    case 'national':
      drum(0,0,0,.831,.954,.798,iron,1.08,N,pane);
      for(let i=0;i<4;i++){
        const y=i*.241;
        drum(0,y,0,.888+i*.022,.077,.861+i*.023,i===3?pearl:wood,1.049);
        drum(0,y+.077,0,.899+i*.019,.042,.86+i*.026,leaf);
      }
      drum(0,.95,0,.981,.05,.977,pearl);
      // Dark recessed infield is visible when viewed from above.
      drum(0,.995,0,.661,.008,.621,slate);break;
    case 'yoyogi':
      drum(0,0,0,.969,.495,.929,glass,1,N,grid);
      saddle(x=>.545+1.535*x*x,near?14:8,.481,silver);
      for(const u of flip){
        box(.451*u,0,0,.031,.996,.081,iron);
        strip(0,.55,u*.45,.987,.474,.113,pearl);
      }break;
    case 'komazawa':
      slope(0,0,0,1,.945,.975,slate,.098,.65);
      box(0,.927,0,.115,.073,.721,pearl);
      if(near)for(let k=-5;k<=5;k++){
        const x=k*.09;
        loft(rect(x,.488,.009,.012),rect(x*.099,.326,.007,.009),0,.949,silver);
      }
      for(const u of flip)strip(.49*u,0,.05*u,.938,.488,.109,silver);
      break;
    case 'budokan':
      drum(0,0,0,.945,.423,.926,stone,1,8,pane);
      drum(0,.413,0,1,.138,.996,iron,.964,8);
      drum(0,.55,0,.975,.367,.97,jade,.17,8);
      dome(0,.906,0,.156,.093,.134,gold);break;
    case 'sumo':
      box(0,0,0,.868,.36,.86,pearl,pane);
      slope(0,.355,0,.991,.422,.991,jade,.447);
      box(0,.773,0,.461,.079,.477,stone);
      slope(0,.843,0,.529,.156,.548,jade,.16,.21);break;
    case 'aqua':
      box(0,0,0,.931,.843,.753,glass,grid);
      for(let i=-6;i<=6;i++){
        loft(rect(i*.068,.418,.013,.026),rect(i*.068+(i%2)*.039,.405,.014,.023),0,.871,pearl);
      }
      slope(0,.84,0,.971,.153,.874,silver,1.03,1.10);break;
    case 'ariake':
      box(0,0,0,.833,.456,.731,glass,pane);
      slope(0,.345,0,.897,.391,.759,wood,1.091,1.169);
      for(let i=-7;i<=7;i++){
        const x=i*.064,y=.774+.856*x*x;
        box(x,.66,.428,.062,y-.66,.034,i%2?wood:oak);
      }
      saddle(x=>.787+.825*x*x,near?14:8,.489,silver);break;
    case 'sight':
      for(const u of flip)for(const v of flip){
        const x=u*.246,z=v*.246;
        box(x,0,z,.125,.466,.128,silver);
        slope(x,.443,z,.165,.437,.163,stone,2.927,2.95);
        box(x,.867,z,.482,.129,.478,glass,pane);
        if(v===1)for(const a of flip)strip(x+a*.223,.844,x,.534,.472,.073,pearl);
      }break;
    case 'gym':
      drum(0,0,0,.891,.451,.884,stone,1,N,grid);
      dome(0,.439,0,.991,.557,.999,silver);
      for(const u of flip){
        loft(rect(u*.429,0,.014,.48),rect(u*.035,0,.014,.068),.687,.998,pearl);
      }break;
    case 'honkan':
      box(0,0,0,.933,.576,.849,stone,warm);
      fins(0,.015,.43,.926,.551,10,stone,.024,.027);
      temple(0,.564,0,.98,.373,.933,slate);

      box(0,0,.381,.255,.704,.185,stone);
      temple(0,.686,.313,.331,.309,.368,slate);break;
    case 'met':
      for(let i=0;i<3;i++){
        const x=(i-1)*.307,z=.043*Math.cos(i*3),h=[.951,.606,.812][i];
        box(x,0,z,.306,h,.862,brick);
        box(x,.15,z+.433,.28,.249,.018,glass,pane);
        box(x,h,z,.313,.042,.883,slate);
      }break;
    case 'western':
      box(0,0,0,.667,.497,.602,ink,pane);
      fins(0,0,.387,.852,.513,4,silver,.029,.037);
      box(0,.482,0,.975,.452,.93,0x8f8f86);
      fins(0,.48,.467,.95,.451,12,slate,.004,.009);
      box(0,.937,0,1,.054,.974,iron);break;
    case 'nature':
      box(0,0,0,.941,.52,.856,0xc39773,warm);
      fins(0,0,.434,.932,.517,10,stone,.02,.073);
      box(0,0,0,.332,.751,.967,stone);
      box(0,.039,.484,.277,.59,.019,glass,grid);
      dome(0,.75,0,.323,.24,.456,slate);break;
    case 'pagoda':
      for(let i=0;i<5;i++){
        const y=i*.162,w=.77-i*.079;
        box(0,y,0,w*.55,.116,w*.55,red);
        fins(0,y,w*.28,w*.52,.114,5,pearl,.012,.014);
        temple(0,y+.096,0,w,.078,w,iron);
      }
      drum(0,.813,0,.028,.186,.036,gold,.3,8);
      if(near)for(let j=0;j<7;j++)drum(0,.825+j*.018,0,.057-j*.004,.007,.068-j*.004,oak,1,8);
      break;
    case 'zojo':
      box(0,0,0,.833,.413,.76,stone);
      fins(0,0,.399,.813,.456,8,red,.032,.04);
      temple(0,.404,0,.978,.589,.953,iron);
      temple(0,.302,.323,.464,.46,.351,slate);break;
    case 'meiji':
      box(0,0,0,.862,.264,.705,oak);
      temple(0,.249,0,.966,.229,.914,jade);
      box(0,.071,0,.398,.488,.866,wood);
      fins(0,.1,.44,.38,.473,4,oak,.035,.041);
      temple(0,.551,0,.583,.445,.982,jade);break;
    case 'edo':
      for(const u of flip)for(const v of flip)box(u*.328,0,v*.294,.112,.454,.182,silver);
      slope(0,.379,0,.827,.182,.796,silver,1.18,1.181);
      box(0,.561,0,.974,.349,.94,0xc7c4bc);
      box(0,.64,.469,.969,.071,.014,iron,pane);
      box(0,.908,0,.988,.068,.952,slate);
      box(0,.973,0,.889,.026,.838,silver);break;
    case 'sumida':
      for(const u of flip){
        const shape=rect(.239*u,0,.468,.921);
        const top=rect(.328*u,0,.309,.754);
        loft(shape,top,0,.999,u===1?silver:pearl);
        loft(rect(.226*u,-.09,.439,.444),rect(.193*u,0,.348,.624),0,.967,slate,pane);
      }break;
    case 'akasaka':
      box(0,0,-.039,.933,.568,.773,stone,warm);
      fins(0,0,.351,.905,.569,10,pearl,.022,.062);
      slope(0,.556,-.039,.95,.232,.784,jade,.949,.421);
      for(const u of [-1,0,1]){
        const x=u*.368,h=u===0?.744:.635;
        box(x,0,.248,.229,h,.431,pearl);
        box(x,.131,.464,.179,.394,.013,stone,pane);
        dome(x,h,.245,.224,.239,.416,jade);
      }break;
    default:throw new Error('Unknown exhibition: '+id);
  }
}


