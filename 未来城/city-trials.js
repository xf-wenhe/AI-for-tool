/* NEON//DRIFT · Tideway riding club
   Gate order, public routes and local bests. No permission prompts, network,
   streaming assets or independent saves. Only the personal split series survives. */
(() => {
  'use strict';
  const ID='trials';
  const WIDTH=9.25;
  const LIME=0xdcff52,BLUE=0x62e4ff,AMBER=0xffb25b,INK=0x172338;
  const MEDALS=['未计时','铜牌','银牌','金牌'];
  const on=(name,fn=()=>{})=>({label:name,action:fn});
  const back=()=>on('稍后再来');
  const point=o=>({x:o.x,z:o.z});
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const forward=(a,g)=>(a.x-g.x)*g.dx+(a.z-g.z)*g.dz;
  const sideways=(a,g)=>(a.z-g.z)*g.dx-(a.x-g.x)*g.dz;
  const unit=(x,z)=>x>0?'东':x<0?'西':z>0?'南':'北';
  function clock(ms) {
    return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+
      '.'+String(Math.floor(ms/10)%100).padStart(2,'0');
  }
  const start=[0,34];
  function course(name,story,gold,silver,corners) {
    // Turn gates are 10 m before the intersection centre, leaving room for
    // the scooter's turning arc. Every long straight gets intermediate gates.
    const path=[start,...corners,start];
    const gates=[];
    let length=0;
    function gate(x,z,dx,dz,nx=dx,nz=dz) {
      const turn=dx*nz-dz*nx;
      const arrow=turn>0?'右转向'+unit(nx,nz):turn<0?'左转向'+unit(nx,nz):'直行';
      gates.push({x,z,dx,dz,turn,arrow,dir:unit(dx,dz),
        name:gates.length?'第 '+gates.length+' 门':'北向起点',
        back:{x:x-12*dx,z:z-12*dz,name:'纠偏点'}});
    }
    gate(0,34,0,-1);
    for (let i=1;i<path.length;i++) {
      const [x,z]=path[i-1],[a,b]=path[i];
      const dx=Math.sign(a-x),dz=Math.sign(b-z);
      const leg=Math.hypot(a-x,b-z);length+=leg;
      for (let j=96;j<leg-48;j+=96) gate(x+j*dx,z+j*dz,dx,dz);
      if (i<path.length-1) {
        const [u,v]=path[i+1];
        gate(a-10*dx,b-10*dz,dx,dz,Math.sign(u-a),Math.sign(v-b));
      } else {
        gate(a,b,dx,dz);
        gates.at(-1).name='终点';
      }
    }
    return {name,story,path,gates,length,gold:gold*1000,silver:silver*1000};
  }
  const routes=[
    course('霓环初航','四次右转环绕夜市。经过旧街东侧的听轨台时，留意头顶的列车。',43,55,
      [[0,-96],[96,-96],[96,96],[0,96]]),
    course('双桥八字','从同一座路口经过两次，先向西再向东。不要追错对街的门。',57,76,
      [[0,0],[-96,0],[-96,-96],[0,-96],[0,0],[96,0],[96,96],[0,96]]),
    course('水巷到星台','沿河岸向南，切回长街北上。两段长直道之间隔着天幕星台，记得留电。',106,143,
      [[0,0],[-192,0],[-192,96],[-96,96],[-96,-288],[96,-288],[96,96],[0,96]])
  ];
  const rank=(route,ms)=>!ms?0:ms<=route.gold?3:ms<=route.silver?2:1;
  function validSplits(route,series) {
    if (!Array.isArray(series) || series.length!==route.gates.length-1) return null;
    let previous=0;
    for (let i=0;i<series.length;i++) {
      const t=series[i];
      const minDistance=Math.max(0,dist(route.gates[i],route.gates[i+1])-2*WIDTH);
      if (!Number.isSafeInteger(t) || t<=previous || t>86400000 ||
          (t-previous)*.024<minDistance) return null;
      previous=t;
    }
    return series.slice();
  }

  class CityTrials {
    constructor(game,{station},data) {
      const d=data?.v===1 ? data : {};
      this.g=game;
      this.best=routes.map((route,i)=>validSplits(route,d.best?.[i]));
      this.practice=Number.isInteger(d.practice)&&d.practice>=0&&d.practice<8?d.practice:0;
      this.post=station('trial','潮行 · 环街计时站',8,42,'tideway:club');
      this.post.trial=true;
      this.objects=[this.post];
      this.run=null;
      this.menuToken=0;
      this.localPin=false;
      if (d.pin===true && !game.districts?.d.track) this.pin();
    }
    save() {
      // Dropping a session always loads on foot. Never resurrect a partial lap.
      return {v:1,best:this.best.map(s=>s?.slice()||null),practice:this.practice,pin:this.pinned};
    }
    get active() { return !!this.run; }
    get pinned() {
      return this.g.districts?this.g.districts.d.track===ID:this.localPin;
    }
    pin() {
      if (this.g.districts) this.g.districts.d.track=ID;
      else this.localPin=true;
    }
    track() {
      this.pin();
      this.g.finish(this.run?'赛门已标记':'已标记 · 环街计时站','scan');
      return true;
    }
    get busy() {
      const g=this.g,d=g.districts?.d;
      return !!(g.duel||g.job||d?.recording||d?.valve||g.signals?.active);
    }
    get vehicle() { return !!this.g.api.motion?.()?.vehicle; }
    clear() { this.run=null;this.menuToken++; }
    cancel(message) {
      this.clear();
      this.g.api.notice(message+' · 个人纪录不变');
    }
    goal() {
      if (this.busy) return null;
      const r=this.run;
      if (!r) return this.pinned?this.post:null;
      const gate=r.route.gates[r.next];
      return r.missed?gate.back:gate;
    }
    say(o,line,options) {
      const token=++this.menuToken;
      return this.g.say(o,line,options.map(button=>on(button.label,()=>{
        if (token!==this.menuToken || (this.g.trials&&this.g.trials!==this)) return;
        this.menuToken++;
        button.action();
      })));
    }
    result(i) {
      const ms=this.best[i]?.at(-1);
      return ms?clock(ms)+' '+MEDALS[rank(routes[i],ms)]:this.practice&(1<<i)?'已练习':'未跑';
    }
    ready() {
      const {p}=this.g;
      if (this.busy || p.hp<=0 || p.heat>0 || p.y>.01) {
        this.g.api.notice('先结束对练、配送或当前操作，并等警戒解除');return false;
      }
      if (dist(p,this.post)>3.65) return false;
      return true;
    }
    interact(o) {
      if (o!==this.post || !this.ready()) return false;
      if (this.run) {
        return this.say(o,'结束本次试跑？未完成的分段不会写入纪录。',[
          on('结束并重新选路线',()=>{this.clear();this.interact(o);}),
          on('结束本轮',()=>this.cancel('本轮已结束')),back()
        ]);
      }
      return this.say(o,'选一条街道，再选不计时的练习或个人挑战。全程免费，骑到终点才会更新纪录。',[
        ...routes.map((route,i)=>on(route.name+' · '+route.length+' m · '+this.result(i),()=>this.preview(i))),
        back()
      ]);
    }
    preview(i) {
      const route=routes[i];
      return this.say(this.post,route.story+'\n'+(route.gates.length-1)+' 道门 · 金牌 '+clock(route.gold)+
        ' · 银牌 '+clock(route.silver)+' · 完赛即获铜牌。\n按 B 展车，向北穿起点，过门看箭头转弯。收车即退出，暂停不计时。',[
        on('自由练习 · 不计时',()=>this.begin(i,true)),
        on('个人计时 · '+this.result(i),()=>this.begin(i,false)),
        on('换条路线',()=>this.interact(this.post)),back()
      ]);
    }
    begin(i,practice) {
      if (!this.ready() || this.run) return;
      this.run={
        route:routes[i],i,practice,next:0,elapsed:0,splits:[],missed:false,
        prev:point(this.g.p),mounted:this.vehicle,cue:0,delta:null
      };
      this.g.api.sound('accept');
      this.g.api.notice('按 B 展车 · 向北穿起点 · 原地 E 可改选');
    }
    update(dt) {
      const r=this.run;
      if (!r) return;
      const p=this.g.p;
      if (p.hp<=0 || p.heat>0 || this.busy) { this.cancel('当前活动已中断骑行');return; }
      // Crossing validation uses the actual displacement of each simulation
      // step. Rail travel, a respawn or an implausible warp can never award a gate.
      const moved=dist(r.prev,p);
      if (!Number.isFinite(dt) || dt<0 || !Number.isFinite(moved) || moved>dt*23+.025) {
        this.cancel('位置变化超出赛道范围');return;
      }
      if (!this.vehicle) {
        if (r.mounted || dist(p,this.post)>40) this.cancel('已离开试跑');
        else { r.prev.x=p.x;r.prev.z=p.z; }
        return;
      }
      r.mounted=true;
      if (dt===0) return;
      const gate=r.route.gates[r.next];
      const before=forward(r.prev,gate),after=forward(p,gate);
      // Segment/plane crossing with finite lateral extent. A parallel pass,
      // a reverse crossing or visiting a future checkpoint has no effect.
      let crossing=null;
      if (before<0 && after>=0) {
        const t=-before/(after-before);
        const lateral=sideways(r.prev,gate)*(1-t)+sideways(p,gate)*t;
        if (Math.abs(lateral)<=WIDTH) crossing=t;
      }
      r.prev.x=p.x;r.prev.z=p.z;r.cue=Math.max(0,r.cue-dt);
      if (crossing!==null) {
        const lap=r.elapsed+dt*crossing;
        if (r.next && !r.practice) {
          const ms=Math.round(lap*1000);
          r.splits.push(ms);
          const prev=this.best[r.i]?.[r.next-1];
          r.delta=prev===undefined?null:ms-prev;
        }
        r.next++;r.missed=false;r.cue=2.5;
        if (r.next===r.route.gates.length) {this.finish(r);return;}
        if (!r.practice) r.elapsed=r.next===1?dt*(1-crossing):r.elapsed+dt;
        this.g.api.sound(r.next===1?'accept':'scan');
        return;
      }
      if (after>=0) r.missed=true;
      else if (after< -3) r.missed=false;
      if (r.next && !r.practice) {
        r.elapsed+=dt;
        if (r.elapsed>86400) this.cancel('本次试跑超过一天');
      }
    }
    finish(r) {
      if (r!==this.run) return;
      this.clear();
      if (r.practice) {
        this.practice|=1<<r.i;
        this.g.finish('练习完成 · '+r.route.name+' · 计时纪录不变','complete');
        return;
      }
      const valid=validSplits(r.route,r.splits);
      if (!valid) {this.g.api.notice('分段未通过校验，本轮不计入纪录');return;}
      const time=valid.at(-1),old=this.best[r.i]?.at(-1);
      const improved=!old||time<old;
      if (improved) this.best[r.i]=valid;
      this.g.finish(r.route.name+' · '+clock(time)+' · '+MEDALS[rank(r.route,time)]+
        (improved?' · 个人最佳':' · 最佳 '+clock(old)),'complete');
    }

    hint() {
      const r=this.run;
      if (!r) return '到起点南侧的青色旗站报名 · 可自由练习';
      const gate=r.route.gates[r.next];
      if (r.missed) return '漏门 · 回到标记，再向'+gate.dir+'穿门';
      if (!r.next) return r.mounted?'向北穿黄门出发 · B 收车退出':'先按 B 展车，再沿街向北穿门';
      const last=r.route.gates[r.next-1];
      if (r.cue>0 && last.turn) return '现在'+last.arrow+' · 沿主街前进';
      if (r.next===r.route.gates.length-1) return '向'+gate.dir+'冲过黄门终点';
      return '向'+gate.dir+' · 过门'+gate.arrow;
    }
    records() {
      return routes.map((route,i)=>{
        const bestMs=this.best[i]?.at(-1) || null;
        return {title:route.name,metres:route.length,checkpoints:route.gates.length-1,
          practiced:!!(this.practice&(1<<i)),bestMs,medal:rank(route,bestMs)};
      });
    }
    state() {
      const r=this.run,records=this.records();
      if (!r) return {active:false,records};
      const gate=r.route.gates[r.next];
      return {
        active:true,records,route:r.i,title:r.route.name,practice:r.practice,
        started:r.next>0,passed:Math.max(0,r.next-1),total:r.route.gates.length-1,
        elapsedMs:r.practice?null:Math.round(r.elapsed*1000),deltaMs:r.delta,missed:r.missed,
        next:{...point(gate),label:gate.name,dir:gate.dir,turn:gate.turn}
      };
    }
    appendHUD(hud) {
      const r=this.run,s=this.state();
      const tracked=this.pinned;
      const node=this.goal()||this.post;
      const text=(r?this.hint()+'。B 收车退出；读档仅保留最佳成绩。':
        '旧街往南，青色方格旗旁按 E。选择自由练习或个人计时，骑行穿过每一道门才算完赛。')+
        '\n'+routes.map((c,i)=>c.name+' · '+this.result(i)).join('\n');
      if (hud.journal) {
        const {entries,stats,discoveries}=hud.journal;
        entries.push({id:ID,title:'潮行计时赛',tag:'骑行',state:r?'active':'available',
          detail:text,tracked,...point(node)});
        stats.push({label:'赛道奖牌',value:this.best.filter(Boolean).length+' / 3'});
        s.records.forEach((rec,i)=>{
          if (rec.medal) discoveries.push({name:rec.title+' · '+MEDALS[rec.medal],
            detail:routes[i].story+' 个人最佳 '+clock(rec.bestMs)+'。金牌目标 '+clock(routes[i].gold)+'。'});
        });
        const summary=stats.find(a=>a.label==='发现');
        if (summary) summary.value=discoveries.length;
      }
      hud.sites?.push({id:ID,type:'trials',name:node.name,label:node.name,available:true,
        tracked,detail:text,...point(node)});
      if (dist(this.post,this.g.p)<86) {
        hud.mapPoints.push({...point(this.post),label:this.post.name,type:'trial'});
      }
      hud.activities+=this.best.filter(Boolean).length;
      hud.trials=s;
      if (!this.busy && this.g.goal()===node && (r||tracked)) {
        hud.mission=r?(r.practice?'练习 · ':'')+r.route.name:'潮行计时赛';
        hud.stage=!r?'OPEN':!r.next?'起点':r.next+' / '+s.total;
        hud.objective=this.hint();
        if (r) {
          // Only suppress street interactions while the scooter is out.
          // Before mounting, E can switch courses or start a different job.
          if (this.vehicle) hud.prompt='';
          else if (hud.prompt && this.g.focus()===this.post) hud.prompt='改选路线 / 退出本轮';
          if (!r.practice && r.next) {
            const live=clock(s.elapsedMs);
            const split=r.delta==null?'':(' · '+(r.delta>0?'+':'')+(r.delta/1000).toFixed(1)+'s');
            hud.mission=live+split;
          }
          const upcoming=r.route.gates[r.next+1];
          if (upcoming && dist(upcoming,this.g.p)<85) {
            hud.mapPoints.push({...point(upcoming),type:'trial',label:upcoming.name});
          }
        }
      }
      return hud;
    }

    // A physical registration kiosk and only the live gate. Both share the
    // street renderer's existing instanced materials, even on the long course.
    renderObject(renderer,o,active) {
      const r=renderer,b=r.body,n=r.neon;
      const color=active?LIME:BLUE;
      r.pose(o.x,.025,o.z,-Math.PI*.5);
      r.piece(r.shadow,0,0,.007,0,1.15,.01,.9);
      r.piece(b,INK,0,.69,0,.62,1.36,.416);
      r.piece(n,color,0,.41,0,.652,.1,.456);
      r.piece(b,0x426893,0,1.29,0,.88,.54,.56,-.25);
      r.piece(n,color,0,1.35,.308,.624,.258,.026,-.25);
      r.piece(b,INK,-.412,2.25,0,.061,1.78,.092);
      r.piece(b,INK,.088,2.74,0,1.04,.694,.041);
      for (let x=0;x<6;x++) for (let y=0;y<4;y++) {
        if ((x+y)%2) r.piece(n,y===0?color:0xffffff,-.32+x*.162,2.5+y*.162,0,.16,.16,.056);
      }
      if (active) r.sign(o.x,o.z,3.55,LIME,1.2);
    }
    draw(renderer) {
      const run=this.run;
      if (!run) return;
      const gate=run.route.gates[run.next];
      if (dist(gate,this.g.p)>132) return;
      const r=renderer,n=r.neon,b=r.body;
      const finish=run.next===run.route.gates.length-1;
      const color=run.missed?AMBER:(!run.next||finish)?LIME:BLUE;
      r.pose(gate.x,.02,gate.z,Math.atan2(-gate.dx,-gate.dz));
      const span=WIDTH+.33;
      for (const sign of [-1,1]) {
        const x=span*sign;
        r.piece(b,INK,x,2.39,0,.331,4.78,.381);
        r.piece(n,color,x,2.38,0,.11,4.74,.405);
        for (let j=0;j<3;j++) r.piece(n,color,x-sign*.31,1.4+j*.44,0,.46,.16,.19,0,0,sign*.5);
      }
      r.piece(n,color,0,4.81,0,span*2+.32,.115,.187);
      r.piece(b,INK,0,4.25,0,2.05,1.55,.18);
      // Reflective road studs and a large arrow hung over the approach.
      for (let x=-9;x<=9;x+=1.5) r.piece(n,color,x,.032,0,.96,.025,.29);
      const turn=run.missed?Math.PI:gate.turn*-Math.PI/2;
      const c=Math.cos(turn),s=Math.sin(turn);
      function arrow(x,y,w,h,angle) {
        r.piece(n,color,c*x-s*y,4.25+s*x+c*y,0,w,h,.22,0,0,angle+turn);
      }
      if (finish && !run.missed) {
        for (let i=0;i<5;i++) for(let j=0;j<3;j++) {
          if (!((i+j)%2)) r.piece(n,color,(i-2)*.351,4.25+(j-1)*.351,0,.332,.33,.21);
        }
      } else {
        arrow(0,-.142,.197,.91,0);
        arrow(-.238,.306,.805,.205,.71);
        arrow(.238,.306,.805,.205,-.71);
      }
    }
  }
  window.CityTrials=CityTrials;
})();
