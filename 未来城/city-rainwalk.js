/* NEON//DRIFT | Rainline Arcade. A public walking route fitted between the
   original four lots. No new footprint, draw call, timer, texture or account. */
(() => {
  'use strict';
  const ID='rainwalk', INK='#25393e', RIB='#708480', IVORY='#d6cbb2', MINT='#80dfc6', HONEY='#dab27a';
  const stations=[
    ['北口 · 换乘信箱',48,17],['雨窗 · 檐下观测',48,34],['交叉口 · 翻页路牌',48,48],
    ['南廊 · 接驳站',48,76],['西庭 · 花台站',29,48]
  ];
  const idle=['由旧街路口向东约48米，沿三道浅绿条纹向南，在01号雨棚领取问路卡。',
    '沿地面的三道导向线向南，到02号雨窗按 E。','往南走到03号分岔路牌，翻到要给旅客看的那一面。',
    '直行向南，走到琥珀色檐灯下的04号接驳站交卡。',
    '向西走到花台旁的05号庭院站，交回换乘卡。'];
  const routes=['','南廊接驳站','西庭花台站'];
  const weather=['檐口干燥','间歇滴雨','连续落雨'];
  const digits=['abcedf','bc','abged','abgcd','fgbc','afgcd'];
  const glyph={a:[0,.34,.36,.064],b:[.2,.18,.055,.285],c:[.2,-.18,.055,.285],
    d:[0,-.34,.36,.064],e:[-.2,-.18,.055,.285],f:[-.2,.18,.055,.285],g:[0,0,.36,.064]};
  // The join crossing is open to the sky. The support shoes are anchored in
  // the existing facades; no leg or collider stands in the old clear passage.
  const roofs=[[12,36.5],[55,84]];
  function cover(x,z){
    if(x<44.4||x>51.6)return 1;
    for(const [a,b] of roofs)if(z>=a&&z<=b)
      return 1-.9*Math.min(1,(3.6-Math.abs(x-48))/.8,(z-a)/.9,(b-z)/.9);
    return 1;
  }
  function build(model,box){
    // Geometry goes into this chunk's existing instance buffer ONCE; no new
    // THREE resources or RNG consumption, and nothing added to the saved world.
    for(let n=0;n<roofs.length;n++){
      const [a,b]=roofs[n],front=n===0, mid=(a+b)*.5, len=b-a;
      const left=model.lots.find(l=>l.x1<48&&(l.z0<48)===front);
      const right=model.lots.find(l=>l.x0>48&&(l.z0<48)===front);
      if(!left||!right)continue;
      const lo=left.x1-.14,hi=right.x0+.14;
      // Supported from both flanks. Sheet laps, raised skylight and gutter.
      for(const q of [-1,1]){
        box(48+q*2.18,3.66,mid,2.99,.105,len,IVORY,-q*.045);
        box(48+q*3.57,3.53,mid,.18,.18,len+.11,RIB);
        box(48+q*.67,3.8,mid,.12,.31,len,INK);
      }
      box(48,3.98,mid,1.49,.09,len,'#829d9f');
      for(let k=0;k<4;k++) {
        const z=a+2.35+(len-4.7)*k/3;
        box((lo+hi)/2,3.42,z,hi-lo,.22,.17,RIB);
        for(const side of [-1,1]){
          const wall=side<0?lo:hi;
          box(wall-side*.12,3.23,z,.3,.7,.35,INK);
          box(wall-side*.76,3.19,z,1.54,.12,.17,RIB,side*.28);
          box(48+side*2.54,3.45,z,.14,.105,2.25,'#fff0c6');
        }
      }
    }
    function plate(x,y,z,i){
      // Matching numbers on BOTH sides: readable from street or reverse trip.
      const col=i===3?HONEY:i===4?'#e2a384':MINT;
      box(x,y,z,2.62,1.01,.16,INK);
      box(x-1.18,y,z,.115,1.03,.19,col);
      for(const dir of [-1,1]){
        for(const s of digits[i+1]){
          const [dx,dy,w,h]=glyph[s];
          box(x+dir*(dx-.34),y+dy,z+dir*.1,w,h,.033,IVORY);
        }
        for(let t=0;t<3;t++)box(x+dir*.56,y+.16-t*.14,z+dir*.1,.69-.13*t,.045,.034,col);
      }
    }
    for(const i of [0,1,3]){
      const [,x,z]=stations[i];
      box(x-.89,3.07,z,.055,.67,.055,RIB);box(x+.89,3.07,z,.055,.67,.055,RIB);
      plate(x,2.62,z,i);
    }
    // The crosswalk has no overhead connection. Span directly between the
    // two *existing* inside corners from opposite rows, with real wall anchors.
    // The observation window houses a sealed public display (not a control).
    // Its analog scale and rain hood hang to one side of the pedestrian lane.
    box(45.76,2.93,34,.66,.72,.23,INK);
    box(45.76,3.31,34,.8,.085,.46,RIB);
    box(45.5,2.94,34,.064,.58,.29,IVORY);
    for(let k=0;k<5;k++)box(45.61,2.73+k*.106,33.866,.11+(k%2===0?.07:0),.025,.025,IVORY);
    const zWall=model.lots.find(l=>l.z1<48&&l.x0>48);
    if(zWall){
      const anchor=zWall.x0+.22;
      const midZ=(zWall.z1+48)*.5;
      box(anchor,3.48,midZ,.33,.31,48-zWall.z1+.5,RIB);
      box((anchor+47.2)*.5,3.48,48,anchor-47.2,.31,.31,RIB);
      box(47.2,3,48,.11,.87,.1,RIB);box(48.8,3,48,.11,.87,.1,RIB);
      plate(48,2.57,48,2);
    }
    // A shallow, embossed paving strip, not a raised obstacle. Breaks at
    // station stops are deliberate and leave all pre-existing levels intact.
    for(const x of [47.72,47.98,48.24]) {
      box(x,.009,31,.055,.018,37,HONEY);
      box(x,.009,65.3,.055,.018,29.7,HONEY);
    }
    for(const z of [47.72,47.98,48.24])box(38,.009,z,15.7,.018,.055,HONEY);
    const leftLot=model.lots.find(l=>l.x1<48&&l.z1<48);
    if(leftLot){
      const backing=leftLot.z1;
      box(29,3.27,(48+backing)/2,.21,.22,48-backing+.45,RIB);
      box(29,3.08,48,.17,.38,.17,RIB);
      plate(29,2.66,48,4);
      // Botanical bay projects from the wall above the pavement; the opening
      // under it remains clear and the lane is never narrowed at player height.
      for(let k=0;k<3;k++){
        const x=26.9+2.12*k;
        box(x,2.35,backing+.32,1.93,.4,.72,'#8d7763');
        box(x,2.63,backing+.32,1.82,.28,.60,k===1?'#67927a':'#557b68');
        for(const s of [-1,1])box(x+s*.44,2.84,backing+.4,.28,.22,.27,'#bba184');
      }
    }
  }
  function repairWall(model){return model.lots.find(b=>b.x1<48&&b.z0>48)?.z1;}
  function buildWorkshop(model,box){
    const z=repairWall(model);if(z===undefined)return;
    const slab=(x,y,out,w,h,d,c,rot=0)=>box(27+x,y,z+out,w,h,d,c,rot);
    // Front panel stays within the original .38 m wall clearance. The exterior
    // canopy projects only above head height. No new collider or hidden door.
    slab(0,2.05,.095,4.62,2.76,.15,'#79634b');
    slab(0,1.97,.19,4.23,2.04,.10,INK);
    slab(0,1.02,.20,4.71,.17,.28,'#b38a62');
    for(const side of [-1,1])slab(side*2.23,1.99,.16,.13,2.7,.19,'#b99a6d');
    slab(0,3.07,.22,4.69,.64,.21,'#f1d6a4');
    slab(0,3.07,.35,4.2,.36,.04,'#385851');
    // A pair of crossed hand-tool silhouettes and three tactile marks on the fascia.
    for(const side of [-1,1])slab(-1.61,3.07,.40,.065,.35,.035,IVORY,side*.66);
    for(let i=0;i<3;i++)slab(-.52+i*.63,3.08,.398,.39,.065,.032,IVORY);
    slab(0,3.57,.58,5.03,.14,1.23,'#667e73');
    slab(0,3.47,1.12,5.05,.15,.10,'#b1956a');
    slab(0,3.46,.87,3.63,.055,.11,'#ffe4ad');
    for(let i=0;i<4;i++){
      const x=.68+i*.30;
      slab(x,2.25,.257,.043,.45,.045,'#96a69c');
      slab(x,2.05,.27,.084,.20,.06,i%2?HONEY:'#739b8a');
    }
    // Articulated desk lamp: base, two arms and shade. The interaction lights
    // the actual diffuser as well as the direction and pool on the work shelf.
    slab(-.78,1.16,.262,.77,.115,.16,'#bb8a52');
    slab(-1.01,1.50,.261,.085,.67,.11,'#d4a56b',.27);
    slab(-.8,1.92,.264,.081,.57,.11,'#c79558',-1.14);
    slab(-.48,2.03,.274,.45,.145,.15,'#bb8a52',-.22);
    slab(-.46,1.94,.276,.57,.11,.16,'#a6784e',-.22);
    for(let i=0;i<3;i++)slab(.24+i*.41,1.33,.3,.32,.37,.13,i%2?'#7b9c8f':'#a99271');
  }
  function benchArt(host,aim,finished,lit){
    const ns='http://www.w3.org/2000/svg';
    const add=(parent,type,attr,txt)=>{const e=host.ownerDocument.createElementNS(ns,type);for(const k in attr)e.setAttribute(k,String(attr[k]));if(txt!==undefined)e.textContent=txt;parent.appendChild(e);return e;};
    const spot=[216,323,432][aim],svg=add(host,'svg',{viewBox:'0 0 580 96',role:'img','aria-label':finished?(lit?'台灯已点亮':'台灯已关闭'):['光圈偏左','光圈已与工位环对齐','光圈偏右'][aim]});
    add(svg,'rect',{x:0,y:0,width:580,height:96,fill:'#1f3534'});
    add(svg,'path',{d:'M26 81 H554',stroke:'#b8a381','stroke-width':4});
    add(svg,'path',{d:'M71 79 L56 46 L100 23 L126 24 L141 31',fill:'none',stroke:'#c79b67','stroke-width':7,'stroke-linejoin':'round'});
    add(svg,'path',{d:'M125 23 Q140 12 159 39 L127 50 Z',fill:'#d8b27d'});
    add(svg,'ellipse',{cx:323,cy:79,rx:39,ry:8,fill:'none',stroke:'#a1d6bf','stroke-width':2.4,'stroke-dasharray':'6 4'});
    if(!finished||lit){
      add(svg,'path',{d:'M135 43 L'+(spot-39)+' 79 H'+(spot+39)+' L152 38 Z',fill:'#f1ce81',opacity:'.24'});
      add(svg,'ellipse',{cx:spot,cy:79,rx:35,ry:6,fill:'#f3d491'});
    }
    add(svg,'text',{x:548,y:30,'text-anchor':'end','font-family':'Microsoft YaHei, sans-serif','font-size':17,fill:'#f4e4c5'},finished?(lit?'已点亮  /  ON':'已熄灯  /  OFF'):['偏左一格','光照对位','偏右一格'][aim]);
    add(svg,'text',{x:548,y:54,'text-anchor':'end','font-family':'monospace','font-size':12,fill:'#afc0b4'},'DUSK   REPAIR   /   08');
  }
  const valid=r=>r&&r.v===1&&Number.isInteger(r.step)&&r.step>=1&&r.step<=4&&
    Number.isInteger(r.band)&&r.band>=-1&&r.band<=2&&Number.isInteger(r.path)&&r.path>=0&&r.path<=2&&
    (r.step===1?r.band===-1:r.band>=0)&&(r.step<=2?r.path===0:r.path!==0)&&!(r.band>0&&r.path===2);
  // A printed two-part interchange ticket, drawn once when a dialog opens.
  // Progress/choices remain in plain text as well. No font fetch or image IO.
  function ticket(host,s,here){
    const ns='http://www.w3.org/2000/svg',ink='#253e3b',paper='#ece7d2',teal='#22766b',ochre='#936849';
    function draw(parent,type,attrs,txt){
      const e=host.ownerDocument.createElementNS(ns,type);
      for(const key in attrs)e.setAttribute(key,String(attrs[key]));
      if(txt!==undefined)e.textContent=txt;
      parent.appendChild(e);return e;
    }
    const branch=s?.path||0,mark=s?.band>=0?weather[s.band]:'未留天气印';
    const svg=draw(host,'svg',{viewBox:'0 0 640 114',role:'img','aria-label':'雨线双面换乘票。当前地点：'+stations[here][0]+'。'+mark+'。'});
    const rect=(x,y,w,h,fill)=>draw(svg,'rect',{x,y,width:w,height:h,fill});
    const dot=(cx,cy,r,fill)=>draw(svg,'circle',{cx,cy,r,fill});
    const text=(x,y,msg,size,color=ink,align='start')=>draw(svg,'text',{x,y,fill:color,'font-family':'Microsoft YaHei, sans-serif','font-weight':600,'font-size':size,'text-anchor':align},msg);
    const link=(d,col,w,dash)=>draw(svg,'path',{d,fill:'none',stroke:col,'stroke-width':w,'stroke-dasharray':dash||'none','stroke-linejoin':'round'});
    rect(0,0,640,114,paper);rect(0,0,640,4,teal);rect(0,108,640,6,teal);
    for(const y of [0,114])dot(467,y,9,'#142426');
    link('M467 12 V102','#a79e85',1.1,'3 4');
    text(17,22,'雨 线 换 乘 廊',16);text(450,21,'RAINLINE   /   R–07',12,teal,'end');
    link('M41 57 H264 L304 42 H419',branch===2?'#97a59b':teal,4);
    link('M143 57 H264 L305 80 H419',branch===1?'#a99a8e':ochre,3,'5 3');
    const nodes=[[41,57],[143,57],[250,57],[409,42],[409,80]];
    const tags=['北口','雨窗','翻页牌','南廊','西庭'];
    for(let i=0;i<nodes.length;i++){
      const [x,y]=nodes[i],col=i===4?ochre:teal;
      dot(x,y,i===here?8:5,col);dot(x,y,i===here?3:2,paper);
      text(x,i<3?86:i===3?33:99,tags[i],14,ink,'middle');
    }
    text(482,24,s?.step===4?'返 程 票':'换 乘 存 根',15);text(482,54,mark,18,teal);
    text(482,79,branch?routes[branch]:'两站均可换乘',14);
    for(let i=0;i<25;i++)rect(484+i*5.2,88,1+(i*7%3),12,ink);
  }
  const pick=(label,action=()=>{})=>({label,action});
  const leave=()=>pick('收起，回到街上');
  class Rainwalk {
    constructor(g,{station},raw,lamp){
      this.g=g;this.page=0;
      this.state=valid(raw)?{v:1,step:raw.step,band:raw.band,path:raw.path}:null;
      this.objects=stations.map(([name,x,z],i)=>Object.assign(station('rainwalk',name,x,z,'rainwalk:'+i),{rainwalk:i+1}));
      this.lamp=lamp?.v===1&&typeof lamp.lit==='boolean'?{v:1,lit:lamp.lit}:null;
      this.aim=0;
      const wall=repairWall(window.CityWorld.blockPlan(-1,-1,g.world?.seed??2077))??83;
      this.bench=Object.assign(station('rainwalk','暮灯修补窗',-69,wall-96+1.35,'rainwalk:bench'),{rainwalk:6});
      this.objects.push(this.bench);
    }
    save(){return this.state?{...this.state}:undefined;}
    saveWorkshop(){return this.lamp?{...this.lamp}:undefined;}
    next(){
      const s=this.state;
      return this.objects[!s?0:s.step===1?1:s.step===2?2:s.path===1?3:4];
    }
    get pinned(){return this.g.districts?.d.track===ID;}
    go(text,sound='scan'){
      // If the player deliberately marked something else, never replace it.
      const d=this.g.districts?.d;
      if(d&&!d.track)d.track=ID;
      this.g.finish(text,sound);
    }
    band(){
      const o=this.objects[1], t=this.g.world?.time||0;
      const rain=this.g.world?.weatherAt?.(o.x,o.z,t)?.rain||0;
      return rain>.64?2:rain>.19?1:0;
    }
    say(o,text,buttons,art){
      const epoch=++this.page;
      const here=this.objects.indexOf(o);
      this.g.api.sound('talk');
      this.g.api.dialog({name:o.name,line:text,exhibitArt:art||(host=>ticket(host,this.state,here)),choices:buttons.map(b=>pick(b.label,()=>{
        if(epoch!==this.page||this.g.rainwalk!==this)return;
        ++this.page;b.action();
      }))});
      return true;
    }
    workshop(note=''){
      const o=this.bench,show=(line,buttons)=>this.say(o,line,buttons,host=>benchArt(host,this.lamp?1:this.aim,!!this.lamp,!!this.lamp?.lit));
      if(this.lamp)return show(this.lamp.lit?'灯罩对着台面的圆环，暖光正好落在等修的零件上。':'灯已关掉。钳子和螺丝匣都收在檐下，晚来的师傅还可以重新开灯。',[
        pick(this.lamp.lit?'按下开关 · 熄灯':'按下开关 · 亮灯',()=>{
          this.lamp.lit=!this.lamp.lit;this.g.finish(this.lamp.lit?'修补窗 · 工作灯已点亮':'修补窗 · 工作灯已熄灭','scan');
        }),leave()]);
      const adjust=n=>{this.aim=Math.max(0,Math.min(2,this.aim+n));return this.workshop();};
      return show((note?note+' ':'')+'修伞师傅留下一张便条：「帮我把光斑挪回台面的绿环，不然小螺丝总找不到。」你可以左右转一格再扣紧，也可以稍后继续。当前：'+['偏左','已对齐','偏右'][this.aim]+'。',[
        pick('向左转一格',()=>adjust(-1)),pick('向右转一格',()=>adjust(1)),
        pick('扣紧灯罩',()=>{if(this.aim!==1)return this.workshop('光斑还没套进绿环，卡扣没有闭合。');
          this.lamp={v:1,lit:true};this.g.finish('卡扣轻响。灯亮了，台面上的金属圈正好接住光斑。','complete');}),leave()]);
    }
    interact(o){
      if(o===this.bench)return this.workshop();
      const i=this.objects.indexOf(o);if(i<0)return false;
      const s=this.state;
      if(s?.step===4)return this.say(o,'末班车开走时，雨衣和琴盒都稳稳放在行李架上。你翻过的牌还指向'+routes[s.path]+'。换乘卡已放进手记，不会重复领奖。',[leave()]);
      if(!s){
        if(i!==0)return this.say(o,'这里是雨线步行廊。沿三条地面导向纹回到北口01号雨棚，可在换乘信箱取一张问路卡。',[leave()]);
        return this.say(o,'琴班散场，三个孩子推着装琴的小车找末班接驳。司机同时认两个上车点：下雨请在南廊等，天干时西庭也能停。先替他们到02号雨窗看一眼，再到路口挂导向牌。',
          [pick('领一张换乘卡',()=>{this.state={v:1,step:1,band:-1,path:0};this.go(idle[1]);}),leave()]);
      }
      if(i===1&&s.step===1){
        const band=this.band();
        return this.say(o,['玻璃边缘干着，檐下没有滴响。','檐槽一滴一滴，水珠断断续续。','水线接成一串，檐角声音很密。'][band]+
            ' 这扇窗读取本地游戏里的即时雨况。把此刻的读数留在卡上，之后天气变化不会改掉记录。',
          [pick('在卡上压印：'+weather[band],()=>{s.step=2;s.band=band;this.go(idle[2]);}),leave()]);
      }
      if(i===2&&s.step===2){
        const set=path=>{
          if(path===2&&s.band!==0)return this.say(o,'卡上是「'+weather[s.band]+'」。露天等车会淋湿琴盒，孩子们还在等你翻到有檐那面。',
            [pick('重新看路牌',()=>this.interact(o)),leave()]);
          s.step=3;s.path=path;this.go('已挂出「'+routes[path]+'」 · '+idle[path===1?3:4]);
        };
        return this.say(o,'手里的读数：'+weather[s.band]+'。南廊有整段雨棚，西庭是露天花台；晴时两边都可上车。你把哪一面的站名翻向街口？',
          [pick('↑  南廊接驳站 · 有檐',()=>set(1)),pick('←  西庭花台站 · 露天',()=>set(2)),leave()]);
      }
      if(s.step===3&&o===this.next()){
        return this.say(o,(s.path===1?'檐灯倒映在磨过的扶手上。':'桂树味飘过石座。')+
          '孩子们照着你的牌推着琴车到了；司机在站牌背面留了一枚打孔钳。',
          [pick('打孔交卡 · 收下返程票',()=>{
            s.step=4;const d=this.g.districts?.d;if(d?.track===ID)d.track='';
            this.g.p.credits=Math.min(1e12,this.g.p.credits+28);
            this.g.story.rep=Math.min(99999,this.g.story.rep+5);
            this.g.finish('雨线末班 · 返程票已收录 · +28 CR / +5 声望','complete');
          }),leave()]);
      }
      const n=this.next();return this.say(o,'换乘卡还在你手里。'+idle[this.objects.indexOf(n)],[leave()]);
    }
    appendHUD(h){
      const n=this.next(),i=this.objects.indexOf(n),s=this.state,done=s?.step===4,active=this.pinned&&!done;
      const hint=done?'路牌现指向'+routes[s.path]+'；返程票已经收进街区手记。':idle[i];
      h.sites?.push({id:ID,name:'雨线换乘廊',type:'station',x:n.x,z:n.z,detail:hint,tracked:active,readonly:!!done});
      const j=h.journal;
      const b=this.bench;
      h.sites?.push({id:'repair-window',name:b.name,type:'station',x:b.x,z:b.z,readonly:true,
        detail:'在旧街向西，沿街角暖白色的檐灯找到临街修补台。按 E 调整灯罩，让桌上的扣件落在光圈里。'});
      if(this.lamp){
        j?.discoveries.push({name:'暮灯修补窗 · 一圈光',detail:'你校好了修补台的工作灯。灯罩下面，三只装螺丝的小盒子依次排开。目前工作灯'+(this.lamp.lit?'亮着。':'关着。')});
        if(j){const c=j.stats?.find(x=>x.label==='发现');if(c)c.value=j.discoveries.length;}
        h.activities=(h.activities||0)+1;
      }
      j?.entries.push({id:ID,title:'雨线的最后一班',tag:'街区步行',x:n.x,z:n.z,state:done?'done':s?'active':'available',detail:hint,tracked:active});
      if(done){
        if(j){j.discoveries.push({name:'双面换乘票 · '+routes[s.path],detail:'卡背印着「'+weather[s.band]+'」。琴班的三个孩子和三把琴，都赶上了回家的车。'});const c=j.stats?.find(x=>x.label==='发现');if(c)c.value=j.discoveries.length;}
        h.activities=(h.activities||0)+1;
      }
      if(!done&&Math.abs(n.x-this.g.p.x)<76&&Math.abs(n.z-this.g.p.z)<76)h.mapPoints?.push({x:n.x,z:n.z,label:n.name,type:'shop'});
      if(active&&this.g.goal()===n){h.mission='雨线的最后一班';h.objective=hint;h.stage=i===4?'04 / 04':'0'+(i+1)+' / 04';}
    }
    renderObject(r,o){
      if(o===this.bench){
        if(!this.lamp?.lit)return;
        r.pose(o.x,0,o.z-1.35,0);
        r.piece(r.neon,0xffe4ab,-.45,1.885,.30,.51,.055,.17,0,0,-.22);
        r.piece(r.neon,0xdcb278,-.34,1.117,.28,.69,.022,.16);
        r.piece(r.neon,0xfedb99,-.37,1.123,.29,.37,.025,.16);
        return;
      }
      if(o.rainwalk===2){
        // Reuse the weather already calculated for the player's surroundings;
        // only a deliberate sample asks the model for an exact station reading.
        const rain=this.g.world?.weather?.rain||0;
        const band=this.state?.band>=0?this.state.band:rain>.64?2:rain>.19?1:0;
        r.pose(45.8,2.75,33.852,0);
        r.piece(r.neon,band?0xa6e2cc:0xf8d3a1,0,band*.083,0,.28,.067+band*.16,.025);
        return;
      }
      if(o.rainwalk!==3||!this.state?.path)return;
      // Two rigid illuminated blades share the renderer's existing instances.
      // High enough for the player's head; no per-frame allocations or clocks.
      const west=this.state.path===2;
      r.pose(o.x,2.05,o.z,0);
      const c=west?0xffbd97:0xa6e2cc;
      r.piece(r.neon,c,0,0,0,west?.62:.07,west?.07:.38,.13);
      r.piece(r.neon,c,west?-.23:-.075,west?.055:.14,0,.21,.06,.13,0,0,west?-.60:.74);
      r.piece(r.neon,c,west?-.23:.075,west?-.055:.14,0,.21,.06,.13,0,0,west?.60:-.74);
    }
  }
  Rainwalk.build=build;Rainwalk.buildWorkshop=buildWorkshop;Rainwalk.cover=cover;Rainwalk.valid=valid;
  window.CityRainwalk=Rainwalk;
})();
