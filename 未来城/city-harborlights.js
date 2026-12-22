/* 汐光引航台: original dry-bank steering of the canal's existing northwest paper boat.
   No new water crossings, player transport, collision override, shaders, clocks, or vendor code. */
(() => {
  'use strict';
  const ID='harborlights',CX=-173.64,CZ=18.36,RAIL=26;
  const TEAL=0x88e7db,GOLD=0xf3c17b,WHITE=0xffecc8,DARK=0x273e45;
  const CENTERS=[-2.55,0,2.55], GATES=[1.55,-.26,-2.28], COURSE=[[0,2,1],[2,1,0]];
  const BANK=['西 / 一道','中 / 两道','东 / 三道'];
  const ROUTES=['暮灯光签','旧港水纹'];
  const SITES=[['汐光引航台 · 开幕柜',-158.5,24.8],['潮痕尺 · 西栏',-179.6,24.8],['潮痕尺 · 北栏',-167.9,13.25],['小小引水员 · 操舟岸',CX,RAIL]];
  const bit=(n,m)=>Number.isInteger(n)&&n>=0&&n<=m;
  const valid=s=>s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===5&&s.v===1&&
    bit(s.read,7)&&bit(s.keys,3)&&bit(s.sails,3)&&bit(s.last,2)&&
    (!!s.read||!!s.keys||!!s.sails)&&(!(s.keys&1)||!!(s.read&4))&&(!(s.keys&2)||(s.read&3)===3)&&
    (!s.sails||!!s.keys)&&(!s.last?!s.sails:!!(s.sails&(1<<(s.last-1))))&&(!(s.sails&2)||!!(s.sails&1));
  const pick=(label,action=()=>{})=>({label,action}),leave=()=>pick('收起，回到街上');
  const chart=(h,title,marks)=>{
    const ns='http://www.w3.org/2000/svg',doc=h.ownerDocument;
    const el=(p,t,a,text)=>{const e=doc.createElementNS(ns,t);for(const k in a)e.setAttribute(k,String(a[k]));if(text)e.textContent=text;p.appendChild(e);return e;};
    const svg=el(h,'svg',{viewBox:'0 0 600 82',role:'img','aria-label':title});
    el(svg,'rect',{width:600,height:82,fill:'#19353b'});
    el(svg,'path',{d:'M14 10 H586 M14 73 H586',fill:'none',stroke:'#d7c094','stroke-width':2});
    for(let i=0;i<3;i++){
      const x=28+56*i;el(svg,'rect',{x,y:22,width:41,height:39,rx:2,fill:marks[i]?'#e4c790':'#49656c'});
      for(let j=0;j<=i;j++)el(svg,'path',{d:'M'+(x+20+(j-i*.5)*7)+' 32 v19',stroke:'#173338','stroke-width':3.5});
    }
    el(svg,'text',{x:213,y:49,fill:'#fff1cf','font-size':20,'font-family':'Microsoft YaHei,sans-serif'},title);
  };
  class Harbor{
    constructor(g,{station},raw){
      this.g=g;this.s=valid(raw)?{v:1,read:raw.read,keys:raw.keys,sails:raw.sails,last:raw.last}:{v:1,read:0,keys:0,sails:0,last:0};
      const desk=g.rainwalk?.bench;this.objects=SITES.map(([name,x,z],n)=>Object.assign(station('harborlight',name,x,z,ID+':'+n),{harbor:n+1}));
      if(desk)this.objects.push(Object.assign(station('harborlight','灯匠留下的潮线签',desk.x+5,desk.z+.25,ID+':lamp'),{harbor:5}));
      this.epoch=0;this.run=null;this.pin=false;this.knownDesk=false;
      this.boat={x:0,z:3.02,angle:Math.PI*.5,rev:0};this.berth();
    }
    stream(cx,cz,out){
      // Grid centers differ from the live player by at most 48 m. The extra 144 m covers
      // the renderer's 90 m radius; remote arts do not enter per-frame focus/draw loops.
      const x=cx*96,z=cz*96;for(const o of this.objects)if(Math.abs(o.x-x)<=144&&Math.abs(o.z-z)<=144)out.push(o);
    }
    save(){return this.s.read||this.s.keys||this.s.sails?{...this.s}:undefined;}
    berth(){
      const b=this.boat;
      b.x=this.s.last?CENTERS[COURSE[this.s.last-1][2]]:0;b.z=this.s.last?-3.35:3.02;b.angle=Math.PI*.5;b.rev++;
      if(this.g.world)this.g.world.harborBoat=this.s.keys?b:null;
    }
    say(o,line,choices,title,marks=[]){
      const page=++this.epoch;this.g.api.sound('talk');
      this.g.api.dialog({name:o.name,line,exhibitArt:h=>chart(h,title,marks),choices:choices.map(c=>pick(c.label,()=>{
        if(this.g.harborlights!==this||this.epoch!==page)return;++this.epoch;c.action();
      }))});return true;
    }
    setRead(bit,label){
      if(this.s.read&bit)return;
      this.s.read|=bit;this.g.finish(label,'scan');
    }
    read(o,n){
      const k=n===4?4:n===1?1:2,old=!!(this.s.read&k),lamp=!!this.g.rainwalk?.lamp;
      if(k===4&&!lamp)return this.say(o,'潮线签上有三个薄薄的压痕。修补窗的灯罩还没校好，斜光照不出它们。也可以不修灯，沿水巷原来的桥，直接读两块潮尺。',[leave()],'灯匠没有锁住哪条路');
      if(k===4&&!old&&!this.g.rainwalk.lamp.lit)return this.say(o,'灯罩已校好，但现在关着灯。先到修补窗按亮开关再回来照签；公共水巷的另一条解法始终可用。',[leave()],'工作灯已关闭');
      const text=k===4?'把签贴在校好的灯罩下，压痕投出「短、长、短」三个影子。灯匠一直用它作为水巷引航柜的开幕码。':k===1?'西栏的一道凸痕下刻着船尾，缺口比旁边的点高：这一端是高水痕。':'北栏的三道齿刻着船头，缺口落在黑点下面：这一端水痕较低。';
      return this.say(o,text+(old?' 这条线索已记入引航手账。':''),old?[leave()]:[pick('记下这条'+(k===4?'光签':'水痕'),()=>this.setRead(k,'已记入水巷手账。回开幕柜可以核对，另一种方法仍然开放。')),leave()],
        k===4?'光签 / 短 · 长 · 短':k===1?'西栏 / 高痕':'北栏 / 低痕',[k===1,k===4,k===2]);
    }
    decode(o,way,note=''){
      const s=this.s,need=way===1?4:3;
      if((s.read&need)!==need)return this.say(o,way===1?'光签留在暮灯修补窗旁。校好那盏灯，会显出三道压痕。这个方法完全可选；水巷里也能独立开幕。':'老船长没让人猜密码。去西侧栏角和北栏端头，按 E 读实体潮尺，两端的高度都能摸出来。',[leave()],'两条方法 / 择一或都做');
      const opts=way===1?['长 · 短 · 长','短 · 长 · 短']:['西高北低','西低北高'],correct=way===1?1:0;
      const set=n=>{
        if(n!==correct)return this.decode(o,way,'挡板只动了半格，又弹回去了。');
        if(s.keys&way)return;s.keys|=way;if(!this.run)this.berth();
        this.g.finish((s.keys===3?'两种开幕方式已共存。':'遮板向两边打开，常亮的导向条沿原桥亮起。')+' 到桥西的小小引水员操舟岸开一次航。','complete');
      };
      return this.say(o,(note?note+' ':'')+(way===1?'读回你亲眼看到的压痕，选相同排列。手账：中间的影子最长，两侧各一短。':'把两端的实际读数排进槽里。手账：西尺缺口高于圆点，北尺缺口在圆点下。'),
        [pick(opts[0],()=>set(0)),pick(opts[1],()=>set(1)),leave()],ROUTES[way-1]+' / 核对');
    }
    desk(o){
      const s=this.s,opts=[];this.knownDesk=true;
      for(const k of [1,2])if(!(s.keys&k))opts.push(pick((k===1?'读灯匠的光签':'比对两端的水痕')+((s.read&(k===1?4:3))===(k===1?4:3)?' · 已有线索':''),()=>this.decode(o,k)));
      opts.push(leave());
      return this.say(o,(s.keys?'引航台已经开放；老木桥仍在原处。':'在你面前的是纸船的遮光柜，不是拦人的闸门。街坊说，沿水巷原桥读两把潮尺，或去暮灯修补窗旁读灯匠的光签，都能打开它。')+
        (s.keys?(s.keys===3?'两种开法都留有记录。':'也可以再验另一种方式，不会改掉已通航的路线。'):''),
        opts,s.keys?'汐光已亮 / 公共操舟岸':'汐光引航 / 遮板闭合',[s.keys&1,s.keys,s.keys&2]);
    }
    next(){
      const s=this.s;if(s.keys)return this.objects[3];
      if(!s.read&&!this.knownDesk)return this.objects[0];
      if((s.read&4)||(s.read&3)===3)return this.objects[0];
      return this.objects[s.read&1?2:1];
    }
    track(on=!this.pin){
      if(on===this.pin)return false;
      this.pin=on;this.g.api.notice(this.pin?'水巷目标已标在雷达上；当前限时活动仍优先。':'已取消水巷标记。');
      return true;
    }
    hint(){
      const s=this.s,r=this.run;
      if(r)return r.wait?'站到操舟岸中间的双刻纹，面朝北方纸船。A / D 沿岸向左右走，人不用入水。':
        r.gate===3?'让船驶过末端灯线，按 E 可以重新编排。':'下一门：'+BANK[COURSE[r.course][r.gate]]+'。沿干燥岸线走到对应刻纹，小船会跟随；走偏会在门前等你。';
      if(s.sails)return '已开放'+(s.sails===3?'两条船谱':'入门船谱')+'。最近靠泊：'+(s.last===2?'折返潮':'顺水潮')+'，可以回岸再开。';
      if(s.keys)return '柜门已经打开。到旧桥西边的三道岸线按 E，选择起航。';
      if((s.read&4)||(s.read&3)===3)return '已备好一套读数，回到中央桥东侧的开幕柜。';
      return '流光水巷的西栏与北栏各有一块潮痕尺。也可独立在暮灯修补窗旁读一枚光签。';
    }
    start(course){
      if(!this.s.keys||course===1&&!(this.s.sails&1))return;
      if(this.g.job||this.g.duel||this.g.trials?.active||this.g.districts?.d.valve||this.g.districts?.d.recording){this.g.api.notice('先结束当前街头活动，再来掌舵。原有任务不变。');return;}
      const b=this.boat;b.x=0;b.z=3.02;b.angle=Math.PI*.5;b.rev++;
      this.run={course,gate:0,wait:true};this.g.api.notice('纸船启航 · 站中纹，沿岸左右走。下一门看左上角。');
    }
    cancel(quiet=false){
      if(!this.run)return;this.run=null;this.berth();if(!quiet)this.g.api.notice('已结束本轮航行，原有灯号和靠泊记录还在。');
    }
    pier(o){
      const s=this.s,r=this.run;
      if(!s.keys)return this.say(o,'纸船在旧池里静静转，岸边的操舟标尺尚未开放。东面的开幕柜接受光签或水痕，两条路线均可独立完成。',[leave()],'原桥未封 / 操舟台待开放');
      if(r)return this.say(o,'你站在干燥的中央桥。'+this.hint()+' 不用追时限，沿岸走回中间还能再调。',[pick('继续这趟船'),pick('收船，不改记录',()=>this.cancel()),leave()],'门 '+Math.min(3,r.gate+1)+' / 3',[r.gate>0,r.gate>1,r.gate>2]);
      return this.say(o,'脚下的三条岸标与正北方纸船同向。面对水面时，A / D 在干岸上左右移动来操船；相反朝向也能按地面的西、中、东纹认路。船不会自动穿过错门，也没有倒计时。西一道、中两道、东三道。'+(s.sails?'上一趟船在终点留了一枚琥珀灯。':''),
        [pick('顺水潮 · 西 东 中',()=>this.start(0)),...(s.sails&1?[pick('折返潮 · 东 中 西',()=>this.start(1))]:[]),leave()],'真实纸船 / 在地操舵',[true,true,true]);
    }
    interact(o){const n=o.harbor-1;return n===0?this.desk(o):n===3?this.pier(o):this.read(o,n);}
    update(dt){
      const r=this.run;if(!r||!(dt>0))return;
      const p=this.g.p,x=p.x-CX,z=p.z-RAIL;
      if(Math.abs(x)>8||Math.abs(z)>5||this.g.duel||this.g.job||this.g.trials?.active){this.cancel();return;}
      if(r.wait){if(Math.abs(x)>.78||Math.abs(z)>1.45||p.y>.3)return;r.wait=false;}
      if(Math.abs(z)>1.85||p.y>.3)return;
      const b=this.boat,oldX=b.x,oldZ=b.z,goal=Math.min(3.1,Math.max(-3.1,x));
      b.x+=Math.sign(goal-b.x)*Math.min(Math.abs(goal-b.x),dt*2.85);
      const until=r.gate<3?GATES[r.gate]:-3.35;
      const aligned=r.gate===3||Math.abs(b.x-CENTERS[COURSE[r.course][r.gate]])<.50;
      const edge=aligned?until:until+.46;
      if(b.z>edge)b.z=Math.max(edge,b.z-dt*.85);
      b.angle=Math.PI*.5+Math.max(-.36,Math.min(.36,(b.x-oldX)*6.5));
      if(Math.abs(b.x-oldX)+Math.abs(b.z-oldZ)>1e-7)b.rev++;
      if(b.z>until+1e-6||!aligned)return;
      if(r.gate<3){r.gate++;this.g.api.sound('scan');return;}
      this.s.sails|=(1<<r.course);this.s.last=r.course+1;this.run=null;this.pin=false;this.knownDesk=false;this.berth();
      this.g.finish('纸船停进北边泊位。'+(r.course?'折返潮':'顺水潮')+'已记入水巷手账，操舟岸下次仍可使用。','complete');
    }
    appendHUD(h,streetGuide=true){
      const s=this.s,j=h.journal,site=this.pin?this.next():s.keys?this.objects[3]:this.objects[0],detail=this.hint(),t=this.pin&&this.g.goal()===this.next();
      h.sites?.push({id:ID,name:'汐光引航台',x:site.x,z:site.z,type:'station',detail,tracked:this.pin});
      j?.entries.push({id:ID,title:'水巷的小小引水员',tag:'实地操舟',x:site.x,z:site.z,detail,tracked:this.pin,state:s.sails?'done':s.keys||s.read?'active':'available'});
      if(s.keys){j?.discoveries.push({name:'汐光开幕柜',detail:s.keys===3?'光签与两把潮尺印证同一段旧船工的手势。':'你用'+ROUTES[s.keys-1]+'点亮了原来的步道，没有改变水池的岸线。'});if(j){const n=j.stats?.find(n=>n.label==='发现');if(n)n.value=j.discoveries.length;}}
      if(s.sails)h.activities=(h.activities||0)+1;
      if((this.run?streetGuide:t)&&!this.g.duel&&!this.g.job&&!this.g.trials?.active){
        h.mission='水巷的小小引水员';h.objective=detail;h.stage='TIDE / 03';
        if(this.run){
          // HUD-only dry-land marker. Never changes actual gameplay.goal(), actor focus,
          // old navigation choice, saved tracking, or journal/pause snapshots.
          const r=this.run,n=r.wait?1:COURSE[r.course][Math.min(2,r.gate)],x=CX+CENTERS[n];
          const label=r.wait?'操舟岸 · 中纹就位':r.gate===3?'靠泊 · 留在岸标':'第'+(r.gate+1)+'门岸标 · '+BANK[n];
          h.target={x,z:RAIL,label,type:'quest',distance:Math.hypot(this.g.p.x-x,this.g.p.z-RAIL)};
          if(h.prompt?.includes('操舟岸'))h.prompt='查看航程 / 收船';
        }
      }
    }
    render(r,o){
      const s=this.s,k=o.harbor;
      if(Math.abs(this.g.p.x-o.x)>34||Math.abs(this.g.p.z-o.z)>34)return;
      if(k===1){
        // Cabinet posts bolt inside the old pool railing; the interaction is on dry land, 2.1 m in front.
        // No occupied volume is added to a previously walkable promenade.
        r.pose(o.x,0,22.62);
        for(const d of [-1,1])r.piece(r.body,0x869999,d*.84,1.56,0,.12,2.77,.13);r.piece(r.body,DARK,0,2.72,0,2.17,.85,.18);
        r.piece(r.neon,GOLD,0,3.2,0,2.28,.072,.22);
        const shift=s.keys?.74:.38;
        for(const dir of [-1,1])r.piece(r.body,0x477171,dir*shift,2.69,.14,.71,.69,.074);
        if(s.keys)for(let i=0;i<3;i++)r.piece(r.neon,i===1?GOLD:TEAL,(i-1)*.22,2.69,.15,.12,.19+(i===1?.24:0),.08);
        // Two anchored cutouts frame the viewing strip. Deliberately above the walking volume.
        for(const dir of [-1,1])r.piece(r.body,0x849d93,dir*1.0,3.34,0,.10,.37,.10);
      }else if(k===2||k===3||k===5){
        r.pose(o.x,.021,o.z);const n=k===2?1:k===3?3:2;
        for(let i=0;i<n;i++)r.piece(r.neon,k===5?GOLD:TEAL,(i-(n-1)*.5)*.27,0,0,.11,.018,.65);
        if(k!==5){
          // Both gauges bolt inside the existing impassable water rail, never in the walking lane.
          // Physical high/low notches and tick counts mirror the tactile clue printed in the dialog.
          r.pose(k===2?-177.7:-169.38,0,k===2?22.50:14.18);
          r.piece(r.body,0x546d70,0,.74,0,.14,1.22,.17);
          r.piece(r.body,DARK,0,1.25,0,.79,.88,.11);
          const face=k===2?.073:-.073;
          r.piece(r.neon,WHITE,-.16,1.25,face,.11,.11,.04,0,0,.77);
          r.piece(r.neon,GOLD,.05,k===2?1.49:1.02,face,.42,.074,.04);
          for(let t=0;t<n;t++)r.piece(r.neon,TEAL,.20,1.13+t*.11,face,.12,.025,.04);
        }
      }else{
        r.pose(CX,.025,RAIL);
        for(let i=0;i<3;i++)for(let n=0;n<=i;n++)r.piece(r.body,s.keys?WHITE:0x79918f,CENTERS[i]+(n-i*.5)*.21,0,0,.11,.021,1.68);
        if(!s.keys)return;
        // Persistent low lamp ribbons guide the old central causeway. Low fixed counts; zero timer when idle.
        for(let n=0;n<5;n++)r.piece(r.neon,TEAL,3.6+n*1.73,0,1.23,.67,.018,.095);
        const course=this.run?.course??Math.max(0,this.s.last-1);
        for(let i=0;i<3;i++){const x=CX+CENTERS[COURSE[course][i]],z=CZ+GATES[i];
          r.pose(x,0,z);
          for(const d of [-1,1]){r.piece(r.body,DARK,d*.85,.24,0,.15,.33,.17);
            r.piece(r.neon,this.run&&i===this.run.gate?GOLD:TEAL,d*.85,.45,0,.17,.19,.17);}
          for(let tick=0;tick<=COURSE[course][i];tick++)r.piece(r.neon,WHITE,.85,.59+tick*.095,0,.23,.035,.11);
        }
      }
    }
  }
  Harbor.valid=valid;window.CityHarborLights=Harbor;
})();
