/* NEON//DRIFT | Open-air radio atlas and the paper star show.
   Measurements are reconstructed from an area key on load; a hidden location
   never appears in a navigation target, map pin or save before the third fix. */
(() => {
  'use strict';

  const LIME=0xdcff52, BLUE=0x65eeff, AMBER=0xffbc57, VIOLET=0xc187ff;
  const MODES=['','潮声','星谱'];
  const COLORS=[BLUE,VIOLET];
  const OWNERS=['','街坊公频','云轨专频'];
  const COLORS_BY_OWNER=[0,0x72ffb6,0xffae65];
  const POSTS=['西北','东北','东南','西南'];
  const SIDES=['西','中','东'];
  const beatPatterns=['短短长','短长短','短长长','长短短','长短长','长长短'];
  const frequencies=['池岸','风廊','新港','流沙','镜湖','远山'];
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const option=(label,action=()=>{})=>({label,action});
  const leave=()=>option('改天再说');
  const mod=(n,max)=>(n%max+max)%max;
  const int=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max?n:0;
  const inWorld=n=>Number.isInteger(n)&&Math.abs(n)<=52080;
  const eligible=(i,j)=>inWorld(i)&&inWorld(j)&&!(i===0&&(j===-1||j===0));
  const hash=(i,j,k)=>Math.abs(Math.imul(i+13,1597334677)^Math.imul(j-7,3812015801)^Math.imul(k,2135587861))>>>0;
  // Six recurring relay families x six channels. Finite, stable ownership
  // even on a very long journey: a distant mast can share a home frequency.
  const channel=(i,j)=>mod(i+2,6)+6*mod(j+2,6);
  const nameFor=(i,j)=>frequencies[mod(j+2,6)]+' · '+String(channel(i,j)+1).padStart(2,'0');
  const pins=(i,j)=>POSTS.map((side,k)=>({
    type:'aerial',name:side+'测绘台',signal:true,i,j,k,side,
    x:i*192+(k===1||k===2?101:5),z:j*192+(k>=2?101:5)
  }));
  const countBits=mask=>(mask&1)+(mask>>1&1)+(mask>>2&1)+(mask>>3&1);
  const keys=new Set(['radio','lantern','radio:0','radio:1','radio:2','radio:3']);

  function emitter(world,i,j,mode) {
    // Prefer the two inner public walkways; the last candidates are on roads.
    const noise=hash(i,j,mode*31), along=28+noise%41;
    const pairs=noise&64?[[48,along],[along,48]]:[[along,48],[48,along]];
    pairs.push([48,48],[56,4],[48,93]);
    for (const [dx,dz] of pairs) {
      const x=i*192+dx,z=j*192+dz;
      if (!world.isBlocked(x,z,.7)) return {x,z};
    }
    return null;
  }
  function readFrame(point,origin) {
    const dx=origin.x-point.x,dz=origin.z-point.z;
    const r=Math.hypot(dx,dz);
    return {x:point.x,z:point.z,ux:dx/r,uz:dz/r,r,label:point.side};
  }
  // Solve for the intersection in local coordinates to avoid subtracting large
  // world values. Bearings supply line normals; pulses supply range differences.
  function locate(samples,mode) {
    if (samples.length!==3) return null;
    let xx=0,xz=0,zz=0,bx=0,bz=0;
    const base=samples[0];
    for (const s of samples) {
      const dx=s.x-base.x,dz=s.z-base.z;
      const nx=mode===1?-s.uz:dx, nz=mode===1?s.ux:dz;
      const b=mode===1?nx*dx+nz*dz:(dx*dx+dz*dz+base.r*base.r-s.r*s.r)/2;
      xx+=nx*nx;xz+=nx*nz;zz+=nz*nz;bx+=nx*b;bz+=nz*b;
    }
    const det=xx*zz-xz*xz;
    if (Math.abs(det)<1e-7) return null;
    return {x:base.x+Math.round((zz*bx-xz*bz)/det),z:base.z+Math.round((xx*bz-xz*bx)/det)};
  }
  function makeRun(world,spec) {
    if (!spec || !eligible(spec.i,spec.j) || ![1,2].includes(spec.mode)) return null;
    const {i,j,mode}=spec, source=emitter(world,i,j,mode);
    if (!source) return null;
    const mask=int(spec.mask,15);
    const bands=pins(i,j);
    const readings=bands.map(o=>readFrame(o,source));
    const state={i,j,mode,mask:countBits(mask)>3?0:mask,help:int(spec.help,15)};
    return {state,bands,readings,title:nameFor(i,j),samples:[],fix:null};
  }
  function resolve(run) {
    run.samples=run.readings.filter((_,k)=>run.state.mask&(1<<k));
    const pos=locate(run.samples,run.state.mode);
    run.fix=pos?{...pos,type:'receiver',name:'失落的调频器',signal:true}:null;
  }

  class CitySignals {
    constructor(game,{actor},raw) {
      this.g=game;
      const d=raw&&typeof raw==='object'?raw:{};
      this.tags=new Map();
      const saved=Array.isArray(d.tags)?d.tags.slice(0,36):[];
      for (const t of saved) {
        if (!t || !eligible(t.i,t.j) || ![1,2].includes(t.owner) || ![1,2].includes(t.mode)) continue;
        this.tags.set(channel(t.i,t.j),{i:t.i,j:t.j,owner:t.owner,mode:t.mode});
      }
      this.run=makeRun(game.world,d.run);
      if (this.run) {
        const {i,j}=this.run.state;
        if (this.tags.has(channel(i,j))) this.run=null;
        else resolve(this.run);
      }
      this.artist=actor('performer','纸灯师 · 南枝',-5,22,97);
      Object.assign(this.artist,{signal:true,color:0x92417d,glow:AMBER,maxHp:104,hp:104});
      this.showEnd=int(d.showEnd,3);
      this.misses=int(d.misses,9);
      this.ports=[];
      this.near=null;
      this.clear();
      this.recount();
    }
    clear() {
      this.lock=null; this.show=null; this.flash=0; this.hint=''; this.alerted=null;
    }
    serialize() {
      return {tags:[...this.tags.values()].map(t=>({...t})),run:this.run?{...this.run.state}:null,
        showEnd:this.showEnd,misses:this.misses};
    }
    recount() {
      this.public=[...this.tags.values()].filter(t=>t.owner===1).length;
      this.union=this.tags.size-this.public;
    }
    get active() { return !!(this.lock||this.show); }
    get bonus() { return Math.min(20,4*this.union); }
    get assistance() { return Math.min(10,this.public*5); }
    owns(id) { return keys.has(id); }
    get trackId() { return this.g.districts?.d.track || ''; }
    pin(id) {
      if (this.g.districts) this.g.districts.d.track=id;
    }
    track(id) {
      if (!keys.has(id)||!this.point(id)) return false;
      this.pin(id);
      this.g.finish('已标记 · '+this.point(id).name,'scan');
      return true;
    }
    // There are never more than nine physical masts near the player. Scan
    // outward for an unclaimed frequency only when crossing a cell boundary.
    stream(cx,cz) {
      this.cx=cx;this.cz=cz;this.ports=[];
      const p=this.g.p;
      let best=Infinity;
      this.near=null;
      const centerI=Math.floor(cx/2),centerJ=Math.floor(cz/2);
      for(let i=centerI-3;i<=centerI+3;i++) for(let j=centerJ-3;j<=centerJ+3;j++) {
        if (!eligible(i,j)) continue;
        const linked=this.tags.has(channel(i,j));
        const group=this.run?.state.i===i && this.run.state.j===j ? this.run.bands : pins(i,j);
        for (const o of group) {
          if (Math.abs(o.x-(cx*96+5))<=96 && Math.abs(o.z-(cz*96+5))<=96) this.ports.push(o);
          if (linked) continue;
          const range=distance(p,o);
          if (range<best) { best=range;this.near=o; }
        }
      }
    }
    interest(consider) {
      for (const o of this.ports) consider(o);
      if (this.run?.fix) consider(this.run.fix);
    }
    point(id) {
      if (id==='lantern') return this.showEnd?null:this.artist;
      if (!keys.has(id)) return null;
      const r=this.run;
      if (!r) return id==='radio'?this.near:null;
      if (r.fix) return r.fix;
      const index=id==='radio'?-1:Number(id.slice(-1));
      if (index>=0 && !(r.state.mask&(1<<index))) return r.bands[index];
      let best=Infinity,next=null;
      for (const o of r.bands) {
        if (r.state.mask&(1<<o.k)) continue;
        const range=distance(o,this.g.p);
        if (range<best) {best=range;next=o;}
      }
      return next;
    }
    priority() { return this.lock?.point || (this.show?this.artist:null); }
    canStart() {
      const g=this.g,d=g.districts?.d;
      if (g.duel || g.job || g.p.heat>0 || g.p.hp<=0 || d?.valve || d?.recording || g.api.motion?.()?.vehicle) {
        g.api.notice('请结束计时活动、下车或等警戒解除再试');
        return false;
      }
      return true;
    }
    say(a,line,choices) { return this.g.say(a,line,choices); }
    interact(a) {
      if (a===this.artist) return this.theatre();
      if (a.type==='receiver') return this.receiver(a);
      const t=this.tags.get(channel(a.i,a.j));
      if (t) return this.linked(a,t);
      const r=this.run;
      if (!r) return this.offer(a);
      if (r.state.i!==a.i || r.state.j!==a.j) return this.say(a,
        '你还留着「'+r.title+'」的观测手记。先找回原来的测绘台，或清空本次观测后换一个频段。',[
          option('继续原测绘',()=>this.track('radio')),option('重置并换台',()=>this.reset(a)),leave()
        ]);
      if (this.lock) return this.liveMenu(a);
      if (r.fix) return this.say(a,'三条读数已经交汇。信号源的位置已标在地图上，只有你能决定谁来使用这段频率。',[
        option('定位交汇点',()=>this.track('radio')),option('重置本次观测',()=>this.reset(a)),leave()
      ]);
      if (r.state.mask&(1<<a.k)) return this.say(a,'这里的读数已经写入手记。还要在不同的台站观测 '+(3-r.samples.length)+' 次。',[
        option('标记下一座台站',()=>this.track('radio')),option('重置本次观测',()=>this.reset(a)),leave()
      ]);
      return this.say(a,r.title+' · '+a.side+'站，已有 '+r.samples.length+' / 3 条读数。'+
        (r.state.mode===1?'转动镜头，让指示臂指向亮起的光带。':'记住三次长短闪光，结束后按 E 解读。'),[
          option(r.state.mode===1?'开始定向':'开始读谱',()=>this.arm(a)),
          option('开启辅助 · 少 10 奖金',()=>this.arm(a,true)),option('重置本次观测',()=>this.reset(a)),leave()
        ]);
    }
    offer(a) {
      return this.say(a,'这里是「'+nameFor(a.i,a.j)+'」。任选一种方法，在同一片区的四座测绘台中观测三座。找到信号源，决定谁能使用它。',[
        option('潮声 · 转向辨位',()=>this.begin(a,1)),option('星谱 · 长短闪光',()=>this.begin(a,2)),
        option('先听操作提示',()=>this.say(a,
          '潮声：左右转动镜头，锁定强信号一秒。星谱：记住三拍亮灯的长短，按 E 回答。其他站点可在手账地图上任选。',[
            option('选择频段',()=>this.offer(a)),leave()
          ])),leave()
      ]);
    }
    begin(a,mode) {
      if (!this.canStart()) return;
      const run=makeRun(this.g.world,{i:a.i,j:a.j,mode});
      if (!run) {this.g.api.notice('本区信号不稳定，请换一处台站');return;}
      this.run=run;resolve(run);this.stream(this.cx,this.cz);
      this.arm(run.bands[a.k]);
    }
    reset(a) {
      return this.say(a,'清空这个片区的观测读数？已完成的频段和奖励不会丢失。',[
        option('确认清空，重新选频',()=>{
          this.run=null;this.lock=null;this.pin('');this.stream(this.cx,this.cz);
          this.g.api.save();this.offer(a);
        }),option('保留原读数')
      ]);
    }
    arm(a,help=false) {
      if (!this.canStart()) return;
      const s=this.run.state;
      if (help) s.help|=1<<a.k;
      const seed=hash(a.i,a.j,a.k+19);
      this.lock={point:a,elapsed:0,charge:0,beat:-1,pattern:seed%beatPatterns.length,assist:!!(s.help&(1<<a.k)),retry:0};
      this.hint='准备观测 · E 可查看提示';
      this.pin('radio');
      this.g.finish(s.mode===1?'转动镜头，信号满格保持一秒 · E 提示':'看三次亮灯，记住长短 · 结束后按 E','scan');
    }
    liveMenu(a) {
      const lock=this.lock;
      if (this.run.state.mode===2 && lock.elapsed>=3.7) return this.decode(a);
      const s=this.run.state;
      const info=s.mode===1?'用鼠标或左右方向键转动镜头。越靠近正确方向，信号越强。':'一拍对应一束灯，按顺序记下长短。可以不限次数重播。';
      return this.say(a,info+' 选择辅助后，这一站会少 10 点奖金。',[
        option('继续观测'),option(s.mode===1?'开启自动定向':'查看节拍提示',()=>this.arm(a,true)),
        option('收起仪器，保留读数',()=>{this.lock=null;this.g.finish('读数已保留 · 按 E 可重新观测本站');}),
        option('重置本次观测',()=>this.reset(a))
      ]);
    }
    decode(a) {
      const l=this.lock,key=l.pattern,answer=beatPatterns[key];
      const positions=[key,(key+1)%6,(key+4)%6];
      for (let j=0;j<key%3;j++) positions.unshift(positions.pop());
      const buttons=positions.map(k=>option(beatPatterns[k].split('').join(' · '),()=>{
        if (k===key) this.record();
        else {
          l.elapsed=0;l.beat=-1;l.retry++;
          this.g.api.notice('节拍不合 · 再听一次，这次留意长短');
          this.g.api.sound('fail');
        }
      }));
      const clue=l.assist||l.retry>0?'刚才的灯纹：'+answer+'。':'注意短闪和长亮的顺序。';
      return this.say(a,clue+' 哪一组与台站发出的三拍一致？',[
        ...buttons,option('重播灯纹',()=>{l.elapsed=0;l.beat=-1;})
      ]);
    }
    record() {
      const r=this.run,k=this.lock.point.k;
      if (r.state.mask&(1<<k)) return;
      r.state.mask|=1<<k;this.lock=null;resolve(r);
      if (this.trackId==='radio:'+k) this.pin('radio');
      const text=r.fix?'三点交汇 · 找到信号源':r.bands[k].side+'站已记录 · '+r.samples.length+' / 3';
      this.g.finish(text,r.fix?'complete':'scan');
    }
    receiver(a) {
      const r=this.run;
      if (!r?.fix || !this.canStart()) return false;
      const extra=10*(3-countBits(r.state.help&r.state.mask));
      return this.say(a,'三条读数汇成一段失落的频率。街坊想建免费救护台；云轨工会愿意买下它，补贴全城配送。分配后，同频各站一同生效。',[
        option('街坊公频 · '+(100+extra)+' / 医疗',()=>this.publish(1)),
        option('云轨专频 · '+(210+extra)+' / 配送',()=>this.publish(2)),
        option('先听两边条件',()=>this.say(a,
          '公频：全城治疗每次少 5，最多减 10，本频台站可免费恢复。专频：全城每单加 4，最多加 20。手动观测每站加 10 奖金。',[
            option('我决定了',()=>this.receiver(a)),leave()
          ])),leave()
      ]);
    }
    publish(owner) {
      const r=this.run;
      if (!r?.fix) return;
      const {i,j,mode,mask,help}=r.state;
      const key=channel(i,j);
      if (this.tags.has(key)) return;
      const pay=(owner===1?100:210)+10*(3-countBits(help&mask)),rep=owner===1?30:12;
      this.tags.set(key,{i,j,owner,mode});this.recount();
      this.g.p.credits+=pay;this.g.story.rep+=rep;
      if (owner===1) this.g.districts?.aid();
      this.run=null;this.lock=null;
      if (this.trackId.startsWith('radio')) this.pin('');
      this.stream(this.cx,this.cz);
      this.g.finish(OWNERS[owner]+'已接通 · 信用点 +'+pay+' · 声望 +'+rep,'complete');
    }
    linked(a,t) {
      const opts=[];
      if (t.owner===1 && this.g.p.hp<this.g.p.maxHp) opts.push(option('免费恢复生命',()=>{
        if (!this.canStart()) return;
        this.g.p.hp=this.g.p.maxHp;
        this.g.finish('街坊救护台 · 已恢复全部生命','buy');
      }));
      if (this.near) opts.push(option('标记未接入的测绘台',()=>this.track('radio')));
      return this.say(a,nameFor(t.i,t.j)+' · '+OWNERS[t.owner]+'。'+
        (t.owner===1?'这段频率为夜班人留着。公频已提供街区医疗补贴。':'这段频率加入了云轨货运网络。配送报价已包含工会加奖。'),[...opts,leave()]);
    }
    theatre() {
      if (!this.showEnd && !this.canStart()) return false;
      const a=this.artist;
      if (this.showEnd) return this.say(a,[
        '', '你眼力这么好，下一场你来掌灯吧。那颗纸星，我按约定挂到了街口。',
        '你说得对，广场只有一块，灯可以两头照。孩子们现在也有地方排练了。',
        '我服了。练完这一场，我也该给孩子们腾个位置。'
      ][this.showEnd],[option('道别')]);
      if (this.show) {
        const s=this.show;
        if (s.elapsed<5.6) return this.say(a,'第一盏金色灯藏着纸星。西在地图左边，东在右边。看完三次换位再回答。',[
          option('继续看'),option('从头再演一次',()=>this.perform()),option('暂时不玩',()=>{this.show=null;})
        ]);
        const answer=SIDES.map((side,index)=>option(side+'灯',()=>{
          if (index===s.answer) return this.resolveShow(1);
          this.show=null;this.misses=Math.min(9,this.misses+1);
          this.g.api.save();
          this.say(a,'差一点。纸星在'+SIDES[s.answer]+'灯。我再变一次，记住纸星只会跟参与交换的两盏灯走。',[
            option('再试一次',()=>this.perform()),option('谈谈场地',()=>this.discuss()),leave()
          ]);
        }));
        return this.say(a,'三次换位结束。哪一盏灯里藏着纸星？西在地图左侧，东在右侧。',[
          ...answer,option('没看清，再演一遍',()=>this.perform())
        ]);
      }
      return this.say(a,'孩子们想借这片空地排练，可今晚的观众还没散。找出我藏的纸星，或者赢我一场对练，今晚就让他们登台。',[
        option('看三灯换位',()=>this.perform()),option('先谈谈场地',()=>this.discuss()),
        option('公平对练',()=>{if(this.canStart()) this.g.challenge(a);}),leave()
      ]);
    }
    discuss() {
      const a=this.artist;
      return this.say(a,'我把西边的灯点亮，东边的墙上也有影子。可广场只有一块地方，观众和孩子都不想挪。你会怎么安排？',[
        option('孩子演影戏，观众原地看',()=>this.resolveShow(2)),
        option('让大家都回家',()=>this.say(a,'有的人是下了夜班才赶来的。再给他们一次看完演出的机会吧。',[
          option('换个主意',()=>this.discuss()),leave()
        ])),leave()
      ]);
    }
    perform() {
      if (!this.canStart()) return;
      const n=hash(this.misses,9,7);
      const start=n%3, steps=[[0,1],[1,2],[0,2]];
      for (let i=0;i<(n>>>3)%3;i++) steps.unshift(steps.pop());
      if (n&1) steps.reverse();
      let answer=start;
      for(const [a,b] of steps) answer=answer===a?b:answer===b?a:answer;
      this.show={elapsed:0,start,steps,answer,stage:-1};
      this.pin('lantern');
      this.hint='先看金色纸星在第几盏灯';
      this.g.api.notice('注意纸星 · 三次换位后按 E 回答');
    }
    resolveShow(result) {
      if (this.showEnd) return;
      this.show=null;this.showEnd=result;
      if (this.trackId==='lantern') this.pin('');
      const pay=[0,90,70,65][result],rep=[0,16,24,10][result];
      this.g.p.credits+=pay;this.g.story.rep+=rep;
      if (result===2) this.g.districts?.aid();
      this.g.finish('纸星登台 · 信用点 +'+pay+' · 声望 +'+rep,'complete');
    }
    victory(a) {
      if (a!==this.artist || this.showEnd) return false;
      this.resolveShow(3);
      return true;
    }
    advanceShow(dt) {
      const s=this.show;
      s.elapsed=Math.min(6,s.elapsed+dt);
      const step=amountStep(s.elapsed);
      if (step!==s.stage) {
        s.stage=step;
        if (step===0) this.hint='纸星藏在'+SIDES[s.start]+'灯 · 看三次换位';
        else if (step<=3) {
          const [a,b]=s.steps[step-1];
          this.hint='第 '+step+' 次 · '+SIDES[a]+'灯 ⇄ '+SIDES[b]+'灯';
        } else this.hint='换位结束 · 按 E 找出纸星';
        this.g.api.sound(step===4?'collect':'scan');
      }
    }
    advanceScan(dt) {
      const l=this.lock,r=this.run;
      l.elapsed+=dt;
      if (r.state.mode===1) {
        const reading=r.readings[l.point.k], dir=this.g.api.look();
        const dot=Math.max(-1,Math.min(1,dir.x*reading.ux+dir.z*reading.uz));
        const right=dir.x*reading.uz-dir.z*reading.ux>0;
        const caught=l.assist||dot>=.945;
        l.charge=caught?l.charge+dt:0;
        const pct=Math.floor(100*l.charge);
        this.hint=caught?(l.assist?'自动':'保持')+'定向 · '+pct+'%':(right?'右转':'左转')+' · 信号 '+Math.floor((dot+1)*50)+'% · E 提示';
        if (l.charge>=1) this.record();
      } else {
        l.elapsed=Math.min(4,l.elapsed);
        const beat=Math.min(3,Math.floor(l.elapsed/1.23));
        const symbol=beatPatterns[l.pattern][beat];
        if (beat!==l.beat) {
          l.beat=beat;
          this.g.api.sound(beat===3?'collect':symbol==='长'?'accept':'step');
        }
        this.hint=l.elapsed>=3.7?'按 E 回复三拍灯纹':beat<3?'第 '+(beat+1)+' 拍 · '+symbol+(symbol==='长'?'亮 ━━━':'闪 ━'):'请回答';
      }
    }
    update(dt) {
      if (dt<=0) return;
      this.flash=Math.max(0,this.flash-dt);
      const g=this.g,p=g.p;
      const focus=this.priority();
      if (focus) {
        if (distance(p,focus)>6 || p.hp<=0 || p.heat>0 || g.duel || g.job || g.api.motion?.()?.vehicle) {
          this.clear();
          if (p.hp>0 && !g.job && !g.duel && !p.heat) g.api.notice('已离开现场，可重新开始 · 已记录的读数保留');
        } else if (this.show) this.advanceShow(dt);
        else this.advanceScan(dt);
      } else if (!this.run && !g.job && !g.duel && !p.heat && !this.flash) {
        const o=this.near;
        if (o&&o!==this.alerted && distance(o,p)<19) {
          this.alerted=o;this.flash=16;
          g.api.sound('scan');
          g.api.notice('附近有未接入的测绘台 · 靠近蓝色天线按 E');
        }
      }
    }
    claimData() {
      return [...this.tags.values()].map(t=>({
        x:t.i*192+48,z:t.j*192+48,label:nameFor(t.i,t.j),owner:OWNERS[t.owner],mode:MODES[t.mode]
      }));
    }
    state() {
      const r=this.run;
      const info={
        active:!!r,id:r?r.title:'',count:r?r.samples.length:0,variant:r?MODES[r.state.mode]:'',
        solved:!!r?.fix,clue:this.active?this.hint:'',tags:this.claimData(),
        samples:r?r.samples.map(o=>({
          x:o.x,z:o.z,label:o.label,
          ...(r.state.mode===1?{bearing:mod(Math.round(Math.atan2(o.ux,-o.uz)*180/Math.PI),360)}:{range:Math.round(o.r)})
        })):[],
        bands:r?r.bands.map(o=>({
          x:o.x,z:o.z,label:o.side+'台',id:'radio:'+o.k,done:!!(r.state.mask&(1<<o.k))
        })):[],
        stageShow:this.showEnd, missedShows:this.misses
      };
      if (r?.fix) info.fix={x:r.fix.x,z:r.fix.z,label:r.fix.name};
      return info;
    }
    navigation() {
      const g=this.g;
      if (g.duel||g.job||g.districts?.d.valve||g.districts?.d.recording) return {};
      const r=this.run,key=this.trackId;
      if (this.show || key==='lantern'&&!this.showEnd) return {
        mission:'三盏纸星',objective:this.show?this.hint:'去旧街南侧看南枝变灯',stage:this.show?'LIVE':'OPEN'
      };
      if (!this.lock && (!key.startsWith('radio')||!this.point(key))) return {};
      return {
        mission:r?'频谱测绘 · '+MODES[r.state.mode]:'频谱测绘',
        objective:this.lock?this.hint:!r?'去城外蓝色天线处选频':r.fix?'接入调频器，决定频段归属':'任选未读测绘台 · 靠近按 E',
        stage:r?r.samples.length+' / 3':'OPEN'
      };
    }
    appendHUD(hud) {
      const info=this.state(), key=this.trackId, r=this.run;
      const post=this.point('radio');
      const live=this.priority();
      if (hud.journal && hud.sites) {
        const {entries,stats,factions,discoveries}=hud.journal;
        const placer=(node)=>node?{x:node.x,z:node.z}:{};
        const addSite=(id,name,node,detail)=>{
          hud.sites.push({id,type:'signal',name,label:name,available:true,detail,tracked:key===id,...placer(node)});
        };
        const detail=r?(r.fix?'已取得三条读数。前往交汇点，为街坊开放救护频道，或把频段交给云轨工会。':
          r.title+'，任选四台中的三处，'+(r.state.mode===1?'转动视角锁定信号。':'记下灯光长短并按 E 回答。')+
          '已读：'+(info.samples.map(v=>v.label+(v.bearing!=null?v.bearing+'°':v.range+' 米')).join('，')||'暂无')+'。'):
          this.tags.size===36?'三十六个城市频段已全部接通。各区同频天线会保留你选择的归属。':
          '城外路口有蓝色天线。任选定向或读谱，在一个片区观测三座不同台站。三点交汇后才能看见信号源。';
        entries.push({id:'radio',title:'频谱测绘',tag:'探索',state:r?'active':this.tags.size===36?'done':'available',
          detail,tracked:key==='radio',...placer(post)});
        entries.push({id:'lantern',title:'三盏纸星',tag:'街头',state:this.showEnd?'done':this.show?'active':'available',
          detail:this.showEnd?'孩子们的皮影戏终于开场。纸星灯在东墙和西墙上同时亮起。':
            '出发点往南走，纸灯师南枝摆着三盏灯。看清纸星的位置，试试说服他，或者赢一场不触发警戒的对练。',
          tracked:key==='lantern',...placer(this.point('lantern'))});
        if (r&&!r.fix) {
          for (const o of r.bands) {
            if (r.state.mask&(1<<o.k)) continue;
            addSite('radio:'+o.k,o.name,o,detail);
          }
        } else if (post) addSite('radio',r?'失落的调频器':'最近测绘台',post,detail);
        if (!this.showEnd) addSite('lantern','南枝的灯摊',this.artist,'三盏纸灯，三次换位。听完他的烦恼再作选择。');
        stats.push({label:'已接通频段',value:this.tags.size+' / 36'});
        if (this.tags.size) {
          factions.push({name:'街坊公频',value:this.public},{name:'云轨专频',value:this.union});
          for (const t of info.tags) discoveries.push({name:t.label+' · '+t.owner,detail:t.mode+'测绘。'+
            (t.owner===OWNERS[1]?'同频站提供免费治疗，全城诊疗已减免 '+this.assistance+' 信用点。':'已接入云轨货运网络，全城每单配送额外增加 '+this.bonus+' 信用点。')});
        }
        if (this.showEnd) discoveries.push({name:'东西两面墙',detail:[
          '','你认出了藏在灯里的纸星。南枝把灯送给了孩子们。','你的建议让观众变成了孩子们的第一批影戏观众。','南枝输了对练，笑着给表演的孩子腾出了场地。'
        ][this.showEnd]});
        const count=stats.find(s=>s.label==='发现');
        if (count) count.value=discoveries.length;
      }
      if (live && distance(live,this.g.p)<3.6) {
        if (this.show) hud.prompt=this.show.elapsed>=5.6?'回答纸星位置':'查看换位提示';
        if (this.lock) hud.prompt=r.state.mode===2&&this.lock.elapsed>=3.7?'回答灯纹':'测绘提示与辅助';
      }
      for (const a of this.ports) {
        if (distance(a,this.g.p)<77) hud.mapPoints.push({x:a.x,z:a.z,type:'cache',label:a.name});
      }
      hud.activities+=this.tags.size+Number(!!this.showEnd);
      return Object.assign(hud,this.navigation(),{signals:info});
    }
    mast(r,a,active) {
      const n=r.neon,b=r.body;
      const owner=this.tags.get(channel(a.i,a.j))?.owner;
      const relevant=this.run && a.i===this.run.state.i && a.j===this.run.state.j;
      const used=relevant&&!!(this.run.state.mask&(1<<a.k));
      const glow=owner?COLORS_BY_OWNER[owner]:used?0x79ffc1:relevant?COLORS[this.run.state.mode-1]:BLUE;
      r.pose(a.x,.025,a.z);
      r.piece(r.round,0x263c53,0,.1,0,.71,.2,.71);
      r.piece(b,0x334957,0,.7,0,.24,1.12,.24);
      r.piece(b,0x152935,0,1.15,0,.52,.34,.41);
      r.piece(n,glow,0,.91,0,.253,.055,.253);
      for (const i of [-1,1]) {
        r.piece(b,0x305778,.22*i,1.47,0,.085,.547,.083,0,0,-i*.48);
        r.piece(n,glow,.347*i,1.692,0,.096,.17,.106,0,0,-i*.48);
      }
      const l=this.lock?.point===a?this.lock:null;
      if (l && this.run.state.mode===1) {
        const dir=this.g.api.look();
        r.piece(n,LIME,dir.x*.5,1.66,dir.z*.5,.078,.061,.96,0,Math.atan2(dir.x,dir.z));
        const level=l.charge>0?1:.55+.4*Math.sin(r.t*9);
        r.piece(n,LIME,0,1.6+level*.22,0,.117,.44*level,.117);
      } else if (l && l.beat>=0 && l.beat<3) {
        const long=beatPatterns[l.pattern][l.beat]==='长';
        const h=long ? .72:.28;
        if (l.elapsed-l.beat*1.23 < (long ? .95:.33)) r.piece(n,VIOLET,0,1.39+h*.5,0,.146,h,.146);
      } else {
        r.piece(n,glow,0,1.54+.045*Math.sin(r.t*3),0,.136,.136,.136,0,r.t,.786);
      }
      r.piece(n,glow,0,1.16,0,.527,.053,.423);
      if (owner===1) {
        r.piece(n,glow,0,2.045,0,.34,.074,.078);
        r.piece(n,glow,0,2.045,0,.07,.351,.074);
      } else if (owner===2) {
        for (const i of [-1,1]) r.piece(n,glow,.103*i,2.044,0,.081,.27,.083,0,0,-.5);
      }
      if (active) r.sign(a.x,a.z,2.52,LIME);
      else if (!used&&!owner) r.sign(a.x,a.z,2.15,glow,.74);
    }
    lights(r) {
      const a=this.artist;
      if (a.lastD>60 || a.down || a.chase) return;
      const b=r.body,n=r.neon,s=this.show;
      r.pose(a.x,.015,a.z-.32);
      for(const side of [-1,1]) {
        r.piece(b,0x562637,1.53*side,1.52,0,.093,3.03,.109);
        r.piece(n,0xff9d4b,1.53*side,2.77,0,.11,.38,.117);
      }
      r.piece(b,0x593348,0,3.08,0,3.32,.099,.129);
      const positions=[0,1,2],arc=[0,0,0];
      if (s) {
        for (let k=0;k<3;k++) {
          const [x,y]=s.steps[k];
          const t=Math.min(1,Math.max(0,(s.elapsed-1.4*(k+1))/1.15));
          for(let i=0;i<3;i++) {
            if (t<=0) continue;
            if (positions[i]===x) {positions[i]+=t*(y-x);arc[i]=Math.sin(t*Math.PI);}
            else if (positions[i]===y) {positions[i]+=t*(x-y);arc[i]=-Math.sin(t*Math.PI);}
          }
        }
      }
      for (let i=0;i<3;i++) {
        const x=(positions[i]-1)*.936;
        const h=2.48+.319*arc[i];
        const c=s?(s.stage===0&&s.start===i?0xffea74:0xf66581):this.showEnd?0xffcf71:0xff8398;
        r.piece(b,0x884852,x,(h+3.07)/2,0,.023,3.07-h,.023);
        r.piece(r.round,0x742542,x,h,0,.388,.444,.388);
        r.piece(n,c,x,h,0,.332,.303,.332,0,.7);
        r.piece(n,c,x,h-.314,0,.05,.153,.056);
        if (s && s.stage===0 && s.start===i) r.piece(n,0xfff498,x,h,.256,.153,.153,.067,0,0,.785);
      }
    }
    draw(r,goal) {
      this.lights(r);
      for(const o of this.ports) {
        if (distance(this.g.p,o)<88) this.mast(r,o,goal===o);
      }
      const fix=this.run?.fix;
      if (!fix||distance(this.g.p,fix)>91) return;
      r.pose(fix.x,.014,fix.z);
      r.piece(r.round,0x203553,0,.16,0,.86,.32,.86);
      const y=1.08+Math.sin(r.t*2)*.13;
      for (let i=0;i<8;i++) {
        const angle=r.t+i*Math.PI/4;
        r.piece(r.neon,i%2?BLUE:LIME,.45*Math.cos(angle),y,.45*Math.sin(angle),.091,.23,.095,0,-angle);
      }
      r.piece(r.neon,0xffdc7e,0,y,0,.33,.33,.33,r.t,r.t*.5,.785);
      r.sign(fix.x,fix.z,2.15,LIME);
    }
  }
  const amountStep=t=>Math.min(4,Math.floor(t/1.4));
  window.CitySignals=CitySignals;
})();
