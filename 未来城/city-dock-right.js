/* NEON//DRIFT | Dock Right of Way: an optional pedestrian rehearsal at the dry dock.
 * The cart and apprentice only act in this owned set. No old blocking boxes,
 * character authority, world pathfinding or navigation pins are modified. */
(() => {
  'use strict';
  const ID='dockright', TITLE='船坞的路权', OP='小芦 · 船坞夜班学徒';
  const DESK=[80.5,-73.6], END=[72.8,-69], PLATE=[78.7,-72.55], CART=76.7;
  const NORTH=-72.4,SOUTH=-65.1,ROLL=1.75;
  const ROUTE=[null,[[79.5,-72.3],[79.45,-69],[74.4,-69],END],
    [[82.1,-69],[82.1,-63.8],[73.3,-63.8],END]];
  const INK=0x253b53, MINT=0x89f5d4, IVORY=0xf6e5b6, AMBER=0xffb96b;
  const option=(label,action=()=>{})=>({label,action});
  const range=(p,[x,z])=>Math.hypot(p.x-x,p.z-z);
  const valid=s=>s?.v===1&&(s.route===1||s.route===2)&&Object.keys(s).length===2;
  const chooseName=route=>route===1?'直行让步':'绕行扶线';

  function build(box){
    // Flat sealed pavement markings; never add a foot-height wall to the dock.
    for(const x of [77.68,78.18,78.68,79.18,79.68,80.18]){
      box(x,.015,-69,.30,.026,1.57,'#d5d8b0');
    }
    for(const z of [-70,-68])box(78.9,.014,z,4.2,.023,.09,'#ab9860');
    for(const d of [-.35,.35])box(PLATE[0]+d,.025,PLATE[1],.17,.044,1.32,'#ffcb87');
    for(const z of [-73.14,-71.96])box(PLATE[0],.022,z,1.43,.036,.14,'#d6a166');
    for(const x of [81.72,82.48])box(x,.014,-66.4,.10,.019,5.5,'#91dfca');
    for(const z of [-64.13,-63.47])box(77.25,.014,z,8.9,.019,.10,'#91dfca');
    for(const x of [72.83,73.65])box(x,.014,-66.25,.1,.021,4.9,'#91dfca');
    box(80.5,.016,-73.69,2.3,.028,.11,'#f3cd94');
    box(72.8,.015,-69,1.1,.025,.095,'#f3cd94');
    // Dock-side public marker backplate above head/vehicle height.
    box(80.5,3.62,-73.65,2.3,.79,.19,'#1c344c');
    box(80.5,4.035,-73.65,2.38,.10,.24,'#fff0bd');
    for(const z of [-73.76,-73.54]){
      box(79.94,3.62,z,.12,.47,.036,'#ffe3a8');
      box(80.68,3.48,z,.55,.13,.038,'#91f4da');
      box(80.87,3.67,z,.12,.40,.038,'#91f4da');
    }
  }

  class DockRight {
    constructor(g,{actor,station},raw){
      this.g=g;this.route=valid(raw)?raw.route:0;
      this.desk=Object.assign(station('dock-cue','东口 · 步行试验台',...DESK,ID),{dockRight:true});
      this.person=actor('resident',OP,...DESK,161);
      this.person.color=0x365974;this.person.glow=IVORY;
      this.run=null;this.epoch=0;this.reason="";this.settle();
    }
    save(){return this.route?{v:1,route:this.route}:undefined;}
    settle(){
      const a=this.person, [x,z]=this.route?END:DESK;
      a.x=x;a.z=z;a.yaw=this.route?Math.PI*.5:0;a.stride=0;a.phase=0;
      this.cart=this.route===1?NORTH:SOUTH;
    }
    busy(){
      const g=this.g;
      return !!(g.job||g.duel||g.trials?.active||g.harborlights?.run||g.nightarts?.run||
        g.districts?.d.valve||g.districts?.d.recording||g.p.heat||g.api.motion?.()?.vehicle);
    }
    say(line,choices,name=OP){
      const revision=++this.epoch;
      return this.g.say({name},line,choices.map(c=>option(c.label,()=>{
        if(this.g.dockRight!==this||this.epoch!==revision)return;
        ++this.epoch;c.action();
      })));
    }
    interact(){
      if(this.run)return this.say(this.hint(),[option('回到路上'),option('取消本次试走',()=>this.cancel())]);
      return this.say(this.route?
        '值班牌现在写着「'+chooseName(this.route)+'」。欢迎再试另一种走法，只有完整走完才会换牌。':
        '两边都是便道。我想试一条下夜班也看得懂的路：直行少绕，但推车要先停；绕行更远，却不耽误检修。陪我试一条？',[
        option('直行：在双杠上等推车停稳',()=>this.start(1)),
        option('绕行：沿折角线陪小芦走',()=>this.start(2)),
        option('暂时不试')
      ]);
    }
    start(mode){
      if(this.run||range(this.g.p,DESK)>3.6)return;
      if(this.busy()){this.say("请先结束当前试练、骑行或警戒，再来陪我试走。",[option("回到街上")]);return;}
      this.reason="";
      const a=this.person;
      a.x=DESK[0]-.25;a.z=DESK[1]-.75;a.stride=0;
      this.cart=SOUTH;
      this.run={mode,step:0,wave:0,wait:true,heading:-1};
    }
    cancel(reason="已收起本次试走。"){if(!this.run)return;this.reason=reason;this.run=null;++this.epoch;this.settle();}
    hint(){
      const r=this.run;
      if(!r&&this.reason)return this.reason+(this.route?" 已公布的旧值班牌仍保留。":"");
      if(!r)return this.route?
        '已公布「'+chooseName(this.route)+'」；站内标志和推车停位已换。可回东口试另一条。':
        '从云轨船坞东口进来，在更衣柜北面看挂着直杠与折线的标牌。可试直行等待或绕行同行；无倒计时，静音也能完成。';
      if(r.step>=ROUTE[r.mode].length)return '小芦已到内侧白线。走过去和他会合，即可公布试走结果。';
      if(r.mode===2)return r.wait?'沿双线折道走近小芦。你走远了，他会等待，不会扣分。':'沿双线折道与小芦同行。走太快可以停下等他。';
      return !r.wave?'去金白双杠上站稳，推车将转去侧位，不用抢行。':
        this.cart>NORTH+.015?'推车还在移动。留在双杠旁等，它停稳以后小芦会自己通过。':
        '侧位推车已停。小芦正在沿白线通过，到内侧白线等他。';
    }
    update(dt){
      const r=this.run,p=this.g.p,a=this.person;
      if(!r||!(dt>0))return;
      if(this.busy()||range(p,DESK)>23){this.cancel("离开试走范围或开始了其他活动。可回东口重新试走。");return;}
      if(r.mode===1){
        if(!r.wave&&p.y<.33&&Math.abs(p.x-PLATE[0])<=.7&&Math.abs(p.z-PLATE[1])<=.62)r.wave=1;
        // A plate requests a stop at the siding. Only the cart's actual position
        // authorizes the pedestrian. The request remains latched if the player leaves.
        if(r.wave){this.cart=Math.max(NORTH,this.cart-ROLL*dt);}
      }else{
        this.cart=Math.max(NORTH,Math.min(SOUTH,this.cart+r.heading*ROLL*dt));
        if(this.cart<=NORTH||this.cart>=SOUTH)r.heading=-r.heading;
      }
      a.stride=Math.max(0,a.stride-6*dt);
      const goal=ROUTE[r.mode][r.step],shared=r.mode===2;
      if(!goal){
        if(range(p,END)>3.1||p.y>.32)return;
        this.route=r.mode;this.run=null;this.settle();
        this.g.finish('船坞步行牌已更新：'+chooseName(this.route)+'。小芦下次值班还会看到这块牌。','complete');
        return;
      }
      r.wait=shared ? Math.hypot(p.x-a.x,p.z-a.z)>4.0 : r.step>=2&&this.cart>NORTH+.001;
      if(r.wait)return;
      if(range(a,goal)<.09){r.step++;return;}
      this.g.move(a,goal[0]-a.x,goal[1]-a.z,1.65*dt,dt);
    }
    appendHUD(h){
      const state=this.run?'active':this.route?'done':'available',detail=this.hint();
      const site={id:ID,name:TITLE,x:DESK[0],z:DESK[1],type:'station',detail,readonly:true};
      h.sites?.push(site);h.journal?.entries.push({...site,title:TITLE,tag:'步行协作',state});
      if(this.route)h.journal?.discoveries.push({name:'船坞步行牌',detail:'当前值班牌：'+chooseName(this.route)+'。'});
    }
    draw(r,p){
      if(range(p,DESK)>37)return;
      const a=this.person,b=r.body,n=r.neon;
      a.lastD=Math.hypot(p.x-a.x,p.z-a.z);
      r.person(a,false);
      const parked=this.run?.mode===1&&this.run.wave&&this.cart<=NORTH+.001;
      r.pose(CART,0,this.cart);
      r.piece(b,INK,0,.29,0,.86,.23,1.25);
      r.piece(b,0x636a79,0,.57,0,.73,.47,.98);
      r.piece(b,0xbcc6c3,0,.82,0,.76,.095,1.01);
      r.piece(b,INK,0,.94,.55,.76,.09,.09);
      for(const x of [-.36,.36])for(const z of [-.45,.45])r.piece(r.round,0x242b38,x,.13,z,.21,.23,.21);
      r.piece(n,parked||!this.run?MINT:AMBER,0,.86,-.45,.29,.11,.12);
      if(parked)r.piece(n,IVORY,0,.86,-.45,.12,.27,.13);
      // Large isolated shapes: an E-ink bar for WAIT, two bars for side route.
      const mode=this.run?.mode||this.route;
      r.pose(80.5,3.62,-73.65);
      for(const z of [-.126,.126]){
        if(mode===1)r.piece(n,parked||!this.run?MINT:AMBER,.60,0,z,.41,.12,.039);
        if(mode===2)for(const x of [.42,.73])r.piece(n,MINT,x,0,z,.105,.38,.043);
      }
      if(this.route&&!this.run){
        r.pose(72.8,0,-69);
        r.piece(n,IVORY,0,.023,-.29,.68,.035,.11);
        if(this.route===2)r.piece(n,MINT,0,.023,.24,.68,.035,.11);
      }
    }
  }
  DockRight.build=build;
  DockRight.valid=valid;
  DockRight.design=Object.freeze({desk:Object.freeze(DESK),end:Object.freeze(END),plate:Object.freeze(PLATE),cart:CART,north:NORTH,south:SOUTH,
    routes:Object.freeze(ROUTE.map(a=>a&&Object.freeze(a.map(Object.freeze))))});
  window.CityDockRight=DockRight;
})();
