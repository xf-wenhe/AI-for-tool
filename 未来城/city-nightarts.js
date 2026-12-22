/* NEON//DRIFT · 失帧电影院 / 折拍排练坪. Original authored street activities.
   Two small public stages share the existing city materials, input, journal and save. */
(() => {
  'use strict';
  const FILM='lostframe', FLOOR='foldstep';
  const C=[0x81dbdf,0xeab36e,0xca9add], DIR=['西','东','南'];
  const SCORE=[0,2,1,2], PADS=[[44,113],[52,113],[48,120]];
  const paleInk=(r,c,x,y,w,h,roll=0)=>r.piece(r.neon,c,x,y,-.012,w,h,.026,0,0,roll);
  const SPOTS=[['失帧电影院 · 剪接台',69,7.2],['西机 · 桥翼片门',59,7.6],['东机 · 天窗片门',79,7.6],['折拍排练坪 · 提词架',48,104]];
  const END=['','保留两层底片','留下未曝光的一格'];
  const order=['桥背微拱，灯落在桥下。找接近桥腹弧线的那一格。','天井只剩一扇亮窗，胶片边的提示是「方窗立起」。'];
  const levels=[['平','拱','折'],['平放','倒置','立起']], TARGET=[1,2];
  const TOKEN=['桥','窗','月'];
  const pick=(label,fn=()=>{})=>({label,action:fn}),leave=()=>pick('收起，回街上');
  const natural=(n,m)=>Number.isInteger(n)&&n>=0&&n<=m;
  // A valid motif has exactly four non-identical adjacent pressure contacts.
  function decode(code){if(!natural(code,81)||!code)return null;let k=code-1;const a=[0,0,0,0];for(let i=3;i>=0;i--){a[i]=k%3;k=Math.floor(k/3);}return a.some((v,i)=>i&&v===a[i-1])?null:a;}
  const encode=a=>1+a.reduce((v,n)=>v*3+n,0);
  function valid(s){
    return !!s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===5&&
      s.v===1&&natural(s.f,1)&&natural(s.mask,3)&&natural(s.end,2)&&natural(s.motif,81)&&
      (s.f!==0||!!s.motif)&&(s.f!==0||(!s.mask&&!s.end))&&(!s.end||s.mask===3)&&(!s.motif||!!decode(s.motif));
  }
  function build(i,j,m,box){
    if(i!==0)return;
    const ink='#29353e',beige='#dccbaa',brass='#a58253',jade='#75b5ad';
    // Physical 5×7 sign lettering is merged into the chunk's original static batch.
    // 0.9 m high, pale on carbon; reading either venue does not rely on hue.
    const letters={C:['0111','1000','1000','1000','0111'],I:['111','010','010','010','111'],N:['1001','1101','1011','1001','1001'],E:['1111','1000','1110','1000','1111'],S:['0111','1000','0110','0001','1110'],T:['111','010','010','010','010'],P:['1110','1001','1110','1000','1000']};
    function sign(txt,wallX,x,y,z,cell){
      let cursor=0;
      for(const char of txt){const glyph=letters[char];
        for(let row=0;row<5;row++){
          const line=glyph[row];let at=0;
          while(at<line.length){while(at<line.length&&line[at]==='0')at++;
            const start=at;while(at<line.length&&line[at]==='1')at++;
            if(at>start){const offset=(cursor+(start+at-1)/2)*cell,w=(at-start)*cell*.96;
              box(x+(wallX?0:-offset),y+(2-row)*cell,z+(wallX?offset:0),wallX?.045:w,cell*.93,wallX?w:.045,'#fff2bb');}
          }
        }
        cursor+=glyph[0].length+1;
      }
    }
    if(j===0){
      const lot=m.lots.find(l=>l.x0>48&&l.z1<48);if(!lot)return;
      const z=lot.z0-.20;
      // Shallow facade frame, high enough that the existing camera collision plane is unchanged.
      box(69,4.95,z,12.4,4.36,.19,ink);
      box(69,4.97,z-.12,11.77,3.79,.08,'#cfbda2');
      for(const side of [-1,1]){box(69+5.78*side,4.98,z-.18,.13,3.9,.09,brass);box(69+side*5.91,7.34,z,.27,1.04,.24,ink);}
      box(69,7.6,z,8.5,1.18,.26,ink);sign('CINE',false,70.7,7.6,z-.16,.205);
      // Two stamped reel circles and a film tail flank the typographic marquee.
      for(const x of [65.8,66.45]){box(x,7.67,z-.18,.52,.52,.05,brass,.785);box(x,7.67,z-.216,.15,.15,.05,ink,.785);}
      for(let n=0;n<SPOTS.length-1;n++){
        const [,x,zz]=SPOTS[n];
        for(const side of [-1,1])box(x+side*.84,.011,zz,.085,.021,1.43,n===0?beige:jade);
        box(x,.012,zz+.68,1.75,.022,.075,n===0?beige:jade);
        for(let k=0;k<n+1;k++)box(x-.27+k*.27,.013,zz,.105,.023,.56,brass);
      }
    }else if(j===1){
      // Flat inlays in the existing four-lot alley; no standing prop or new collision.
      for(let n=0;n<3;n++){
        const x=PADS[n][0],z=PADS[n][1]-96,paint=['#78b9ba','#d3a46c','#a48dc5'][n];
        for(const a of [-1,1]){
          box(x+a*1.1,.011,z,.12,.021,2.28,paint);
          box(x,.011,z+a*1.08,2.3,.021,.12,paint);
        }
        for(let k=0;k<=n;k++)box(x+.29*(k-n*.5),.014,z,.12,.025,.64,beige);
      }
      // Roadstrip from the cue rail to the near edge of the playing floor.
      for(let k=0;k<4;k++)box(48,.01,8+k*1.55,.88-k*.10,.018,.20,jade);
      const lot=m.lots.find(l=>l.x0>48&&l.z1<48);
      if(lot){box(lot.x0-.12,3.75,17,.18,1.99,8.44,ink);
        sign('STEP',true,lot.x0-.25,3.83,15.1,.208);
        for(let k=0;k<3;k++)box(lot.x0-.24,3.08,14.1+k*.62,.1,.13,.36,[jade,beige,brass][k]);}
    }
  }
  function card(host,kind,words,marks){
    const ns='http://www.w3.org/2000/svg',doc=host.ownerDocument;
    const el=(p,t,a,txt)=>{let e=doc.createElementNS(ns,t);for(let k in a)e.setAttribute(k,String(a[k]));if(txt!=null)e.textContent=txt;p.appendChild(e);return e;};
    const s=el(host,'svg',{viewBox:'0 0 600 76',role:'img','aria-label':words});
    el(s,'rect',{width:600,height:76,fill:'#1c2d34'});
    el(s,'path',{d:'M0 5 H600 M0 71 H600',stroke:'#e7d09e','stroke-width':2});
    const c=['#7adce0','#ffd08a','#d7aff4'];
    if(kind===0){
      for(let i=0;i<3;i++){
        const x=15+74*i;el(s,'rect',{x,y:16,width:62,height:42,rx:3,fill:marks[i]?'#f0d8ac':'#52646a'});
        el(s,'path',{d:i===0?'M'+(x+5)+' 46 q25 -37 52 0':i===1?'M'+(x+18)+' 48 v-22 h25 v22z':'M'+(x+13)+' 45 h36 m-28 -7 h16',stroke:'#1e4147','stroke-width':3,fill:'none'});
        for(let k=0;k<4;k++)el(s,'rect',{x:x+5+k*14,y:18,width:4,height:3,fill:'#465b5d'});
      }
    }else{
      for(let i=0;i<4;i++){const x=20+i*54,n=marks[i],fc=n===undefined?'#44565c':c[n];
        el(s,'rect',{x,y:18,width:44,height:40,rx:4,fill:fc});
        if(n!==undefined)el(s,'text',{x:x+22,y:45,'text-anchor':'middle','font-size':18,fill:'#18353b'},TOKEN[n]);}
    }
    el(s,'text',{x:249,y:45,fill:'#f1e8d4','font-family':'Microsoft YaHei,sans-serif','font-size':17},words);
  }
  class NightArts{
    constructor(g,{station},raw){
      this.g=g;this.s=valid(raw)?{v:1,f:raw.f,mask:raw.mask,end:raw.end,motif:raw.motif}:{v:1,f:0,mask:0,end:0,motif:0};
      this.objects=SPOTS.map(([name,x,z],n)=>Object.assign(station('nightart',name,x,z,'nightart:'+n),{nightart:n+1}));
      this.dials=[0,0];this.run=0;this.steps=[];this.last=-1;this.epoch=0;
      this.motif=decode(this.s.motif);
      const lot=window.CityWorld.blockPlan(0,0,g.world?.seed??2077).lots.find(b=>b.x0>48&&b.z1<48);
      this.screenZ=lot?.z0??11.8;
    }
    save(){return this.s.f||this.s.motif?{...this.s}:undefined;}
    done(id){return id===FILM?!!this.s.end:!!this.s.motif;}
    next(id){
      if(id===FLOOR)return this.objects[3];
      const s=this.s;return this.objects[!s.f||s.mask===3?0:!(s.mask&1)?1:2];
    }
    tell(o,line,choices,art){
      const serial=++this.epoch;
      this.g.api.sound('talk');
      this.g.api.dialog({name:o.name,line,exhibitArt:art,choices:choices.map(c=>pick(c.label,()=>{
        if(this.g.nightarts!==this||serial!==this.epoch)return;
        ++this.epoch;c.action();
      }))});return true;
    }
    remember(id,finished=false){
      const d=this.g.districts?.d;if(!d)return;
      if(finished){if(d.track===id)d.track='';}
      else if(!d.track)d.track=id;
    }
    film(o,n,note=''){
      const s=this.s,art=h=>card(h,0,s.end?END[s.end]:'桥影 / 窗格 / 空白帧',[s.mask&1,s.mask&2,s.end===1]);
      if(s.end)return this.tell(o,(s.end===1?'桥和窗都在。一边是渡口，一边是等灯的人。':'每次窗边要出现人影的时候，放映机都留一格空白。没有人替她认领这段记忆。')+(this.motif?' 字幕下滚过你在南巷编的四步灯谱。':' 去南边的折拍排练坪留下一段脚步，片尾也会跟着变。'),[leave()],art);
      if(!s.f)return this.tell(o,n?'这张铜牌写着：从两台机器中间的双杠白框接手放映。':'停电那晚的片子只有两条曝光，一条拍桥，一条拍窗。街坊借来两台放映机，想让它们重新在这面墙上相遇。你可以任选先调哪一台。',n?[leave()]:[pick('接手这场露天放映',()=>{s.f=1;this.remember(FILM);this.g.finish('两道视窗已经打开。白框西、东两边各有一个观察位。');}),leave()],art);
      if(n){
        const k=n-1,b=1<<k,target=TARGET[k],opts=levels[k];
        if(s.mask&b)return this.tell(o,'定位销已经扣住。这一侧的底片会一直停在正确的位置。另一台调好后，回中间剪接台。',[leave()],art);
        return this.tell(o,(note?note+' ':'')+order[k]+' 旋钮位置：'+opts[this.dials[k]]+'。可在门框的三幅图里核对形状。',[
          pick('转动一格：'+opts[(this.dials[k]+1)%3],()=>{this.dials[k]=(this.dials[k]+1)%3;this.film(o,n);}),
          pick('扣住定位销',()=>{if(this.dials[k]!==target)return this.film(o,n,'片孔没对上，定位销回弹。');
            s.mask|=b;this.g.finish(s.mask===3?'两束影像在墙上重叠了。回到中间的剪接台选片尾。':'第一条影像已显出，另一侧还未对准。','scan');}),leave()],h=>this.gateArt(h,k));
      }
      if(s.mask!==3)return this.tell(o,'一侧底片只留下了桥，另一侧只有窗。西机读桥的弧度，东机读窗的方向。你可以按任意顺序去两边观察位。',[leave()],art);
      const end=i=>{if(s.end)return;s.end=i;this.remember(FILM,true);this.g.finish('今晚片名：《那些没有被拍下的人》。片尾已挂上街墙：'+END[i]+'。','complete');};
      return this.tell(o,'孩子认出桥了。窗里的人是谁？没有人知道。你可以让两层同时曝光、把两处日常并在一起，也可以留出一个未曝光的空白，不替陌生人编故事。这将成为永久公开放映的版本。',[pick('双曝光 · 桥和窗一起留下',()=>end(1)),pick('空白格 · 让没有被拍下的人留白',()=>end(2)),leave()],art);
    }
    gateArt(host,k){
      const ns='http://www.w3.org/2000/svg',d=host.ownerDocument;
      const add=(root,t,a,txt)=>{const e=d.createElementNS(ns,t);for(const key in a)e.setAttribute(key,a[key]);if(txt)e.textContent=txt;root.appendChild(e);return e;};
      const lamp=k?'#eead74':'#76d1cf',svg=add(host,'svg',{viewBox:'0 0 600 78',role:'img','aria-label':order[k]+' 当前：'+levels[k][this.dials[k]]});
      add(svg,'rect',{width:600,height:78,fill:'#182b34'});
      for(let i=0;i<3;i++){let b=12+119*i;
        add(svg,'rect',{x:b,y:9,width:108,height:59,fill:i===this.dials[k]?'#37525c':'#22383d',stroke:i===this.dials[k]?lamp:'#567078','stroke-width':2});
        const shapes=k?['m0 14 h42 v8 h-42 z','m2 4 h32 l-6 28 h-20z','m10 2 h18 v32 h-18z']:['m0 20 h42','m0 23 q20 -30 42 0','m0 24 l21 -16 21 16'];
        add(svg,'path',{d:'M'+(b+29)+' 15 '+shapes[i],stroke:lamp,'stroke-width':3,fill:'none'});
        add(svg,'text',{x:b+56,y:60,'text-anchor':'middle',fill:'#fff2c9','font-size':12},levels[k][i]);
      }
      add(svg,'text',{x:385,y:42,fill:lamp,'font-size':17},k?'东机 / 天井窗':'西机 / 拱桥底');
    }
    start(free){
      this.run=free?2:1;this.steps=[];this.last=-1;if(!this.s.motif)this.remember(FLOOR);
      this.g.api.notice(free?'自由编舞：走进四块地砖，相邻两步不能相同。回来将灯谱挂上墙。':'排练开始：西桥 → 南月 → 东窗 → 南月。走过感应砖即可，无倒计时。');
    }
    stop(){this.run=0;this.steps=[];this.last=-1;}
    update(){
      if(!this.run||this.steps.length===4)return;
      const p=this.g.p;const dx=p.x-48,dz=p.z-115;
      if(Math.abs(dx)>22||Math.abs(dz)>24){this.stop();this.g.api.notice('已离开排练区，本次排练收起；已发表的灯谱不变。');return;}
      // Per-tick integer bounds only during the player's own run; no timer, DOM or polling.
      let plate=-1;
      if(Math.abs(p.y||0)<.4)for(let n=0;n<3;n++)if(Math.abs(p.x-PADS[n][0])<=1.04&&Math.abs(p.z-PADS[n][1])<=1.04){plate=n;break;}
      if(plate===this.last)return;this.last=plate;
      if(plate<0||this.steps.at(-1)===plate)return;
      if(this.run===1&&SCORE[this.steps.length]!==plate){
        this.g.api.notice('踏到了'+TOKEN[plate]+'。下一步应是'+DIR[SCORE[this.steps.length]]+'面的'+TOKEN[SCORE[this.steps.length]]+'；前面的拍子还在。');return;
      }
      this.steps.push(plate);
      this.g.api.sound('scan');
      this.g.api.notice(this.steps.length===4?'四步已成。回北边提词架预览、发表或重排。':'已记 '+this.steps.map(n=>TOKEN[n]).join(' · ')+(this.run===1?'，下一步：'+DIR[SCORE[this.steps.length]]+TOKEN[SCORE[this.steps.length]]:'，任选另一块地砖。'));
    }
    floor(o){
      let arr=this.run?this.steps:this.motif||SCORE;
      const art=h=>card(h,1,this.run?'已走 '+this.steps.length+'/4 · 不需踩点':this.motif?'街区灯谱 / 公开演出':'入门谱 / 西 南 东 南',arr);
      if(this.run&&this.steps.length===4)return this.tell(o,'这四拍是「'+this.steps.map(n=>TOKEN[n]).join(' / ')+'」。发表会成为排练坪的灯谱，改编不会覆盖任何主线进度。',[
        pick('发表这四步',()=>{this.s.motif=encode(this.steps);this.motif=this.steps.slice();this.stop();this.remember(FLOOR,true);this.g.finish('谢幕灯轨已点亮：'+this.motif.map(n=>TOKEN[n]).join(' · ')+'。街口放映厅也会用它做片尾字幕。','complete');}),
        pick('放弃草稿，重新排练',()=>{this.stop();this.floor(o);}),leave()],art);
      if(this.run)return this.tell(o,'排练进度 '+this.steps.length+'/4。'+(this.run===1?'地砖上有一、二、三条刻纹，分别是西桥、东窗、南月。照谱走：西、南、东、南。':'选任意四步，前后不能踩同一块。')+'不需要开声音。',[pick('继续这轮',()=>{}),pick('收起本轮排练（不改旧谱）',()=>{this.stop();this.g.api.notice('本轮已收起。');}),leave()],art);
      return this.tell(o,this.motif?'这里正轮放你的四步谢幕。想再排一版，可以自由编舞；只有确认发表后才换掉之前的灯谱。':'编舞老师不在，提词架留下四个字：桥、月、窗、月。走进西边一道纹、南边三道纹、东边两道纹的感应砖，再回架前排灯。没有节奏时限，不需要一直盯着菜单。',[
        pick('照谱排练 · 西南东南',()=>this.start(false)),...(this.motif?[pick('自由编舞 · 写自己的四拍',()=>this.start(true))]:[]),leave()],art);
    }
    interact(o){return o.nightart===4?this.floor(o):this.film(o,o.nightart-1);}
    hint(id){
      if(id===FLOOR){if(this.run)return this.steps.length===4?'回到提词架发表或重排。':this.run===1?'走到'+DIR[SCORE[this.steps.length]]+'边「'+TOKEN[SCORE[this.steps.length]]+'」的感应砖。':'实际走过不同的灯砖，编成四拍。';
        return this.s.motif?'谢幕灯谱：'+this.motif.map(n=>TOKEN[n]).join(' / ')+'。可以回台自由编一支新舞。':'从旧街沿南向大道走到下一路口，再向东走到浅绿色短条，进巷到提词架按 E。';}
      const s=this.s;return s.end?'墙上正在放映：'+END[s.end]+'。':!s.f?'沿出生路口向东，在约 69 米处靠南侧的双杠白框，按 E 接手放映。':s.mask===3?'回白框中央的剪接台，决定留下哪种片尾。':'到'+(!(s.mask&1)?'西侧桥翼':'东侧天窗')+'观察位，转动片门让剪影对齐。';
    }
    appendHUD(h){
      const j=h.journal;
      for(const id of [FILM,FLOOR]){
        const o=this.next(id),name=id===FILM?'失帧露天电影院':'折拍排练坪',done=this.done(id),focus=this.g.districts?.d.track===id,detail=this.hint(id);
        h.sites?.push({id,name,x:o.x,z:o.z,type:'station',detail,tracked:focus,readonly:done});
        j?.entries.push({id,title:name,tag:id===FILM?'街头放映':'在地编舞',x:o.x,z:o.z,state:done?'done':(id===FILM?this.s.f:this.run)?'active':'available',detail,tracked:focus});
        if(done){h.activities=(h.activities||0)+1;j?.discoveries.push({name,detail});}
        if(focus&&this.g.goal()===o){h.mission=name;h.objective=detail;h.stage=id===FILM?'CUT / 02':'STEP / 04';}
      }
      if(j){const count=j.stats?.find(x=>x.label==='发现');if(count)count.value=j.discoveries.length;}
    }
    render(r,o){
      const night=o.nightart;
      if(night===1){
        if(Math.abs(this.g.p.x-o.x)>43||Math.abs(this.g.p.z-o.z)>43)return;
        const s=this.s;r.pose(69,4.9,this.screenZ-.40);
        if(s.mask&1){for(let n=-3;n<=3;n++)paleInk(r,0x316c78,n*.62-1.45,.40-n*n*.055,.69,.11,-n*.15);
          for(const x of [-3.43,.54])paleInk(r,0x316c78,x,-.2,.18,.8);}
        if(s.mask&2){for(const y of [-.35,1.01])paleInk(r,0xad6c55,1.91,y,1.65,.13);
          for(const x of [1.15,1.91,2.67])paleInk(r,0xad6c55,x,.33,.12,1.38);}
        if(!s.mask)for(let n=-1;n<=1;n++)paleInk(r,0x69776d,n*.46,0,.22,.22);
        if(s.end){
          // A slow hand-cranked ferry crosses the projected arch. Reduced motion freezes a composed still; no flashes.
          const t=this.g.world?.effects?.reducedEffects?0.5:(((this.g.time||0)*.11)%1);
          const boatX=-4.0+4.4*t;paleInk(r,0x335655,boatX,-.66,.75,.12);paleInk(r,0x335655,boatX+.11,-.51,.11,.20);
          paleInk(r,s.end===2?0xf0d5a9:0x789381,1.90,.32,.55,.68);
          if(this.motif)for(let i=0;i<4;i++)paleInk(r,C[this.motif[i]],-1.54+i*.98,-1.15,.7,.11+this.motif[i]*.04);}
      }else if(night===2||night===3){
        if(!(this.s.mask&(1<<(night-2))))return;
        r.pose(o.x,.025,o.z);r.piece(r.neon,night===2?C[0]:C[1],0,0,0,.7,.019,.16);
      }else{
        if(Math.abs(this.g.p.x-48)>37||Math.abs(this.g.p.z-115)>37)return;
        // Reuse the existing instanced pool; low/reduced motion has no pulses.
        const q=this.run?this.steps:this.motif;
        const beat=this.motif&&!this.run&&!this.g.world?.effects?.reducedEffects?Math.floor((this.g.time||0)*.65)%4:-1;
        for(let i=0;i<3;i++){const [x,z]=PADS[i];r.pose(x,.024,z);
          if(beat>=0&&this.motif[beat]===i)r.piece(r.neon,C[i],0,0,0,.78,.017,.16+i*.21);
          if(this.run===1&&this.steps.length<4&&SCORE[this.steps.length]===i)r.piece(r.neon,C[i],0,0,0,1.32,.014,.14);
        }
        if(q&&q.length){r.pose(48,.024,108);
          for(let i=0;i<q.length;i++)r.piece(r.neon,C[q[i]],(i-1.5)*.68,0,0,.47,.014,.23+q[i]*.15);}
      }
    }
  }
  NightArts.valid=valid;NightArts.build=build;NightArts.pads=PADS;
  window.CityNightArts=NightArts;
})();
