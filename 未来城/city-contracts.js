/* NEON//DRIFT · Neighbourhood noticeboard.
   Optional side stories for CityGameplay. The only durable state lives in
   progress.contracts. No dialog, live object, roaming NPC or DOM is saved. */
(() => {
  'use strict';

  const ID = 'contracts';
  // Inside venue entry aisles, outside resident interaction ranges.
  // key, label, world X/Z, orientation, idle line
  const STOPS = [
    ['board', '旧街 · 邻里公告板', -9, -3, 1.3, '两张新纸条压在玻璃下。完成一件事，街坊就会贴出下一张。'],
    ['dorm', '早班宿舍 · 门房', 8.5, 25, -1.57, '信箱上有块小黑板：「有人刚刚下夜班，请轻声说早安。」'],
    ['market', '灯汐夜市 · 磅秤', 15, -27, -1.57, '摊主在秤盘里放了一颗糖。她说，小时候来买菜总有这份添头。'],
    ['archive', '书库口 · 拓印台', -15, -69, 1.57, '油墨还没干。纸上有一排小脚印，穿过了整本街巷图。'],
    ['dock', '船坞东口 · 更衣柜', 81, -69, 1.57, '铁皮柜上贴着小孩画的船。船长戴着一顶修车帽。'],
    ['garden', '花房东口 · 合作社', 81, -123, 1.57, '旧包装箱里长着薄荷。上面写着：「经过的人，可以带走一片。」']
  ];
  const TITLES = ['倒着走的街灯', '早班最后一锅汤', '谁偷走了夜'];
  const COLORS = ['海蓝', '柿橙', '苔绿'];
  const CROPS = ['小番茄', '紫苏', '栗南瓜', '羽衣甘蓝'];
  // Eight permanent pieces of local history. Later jobs refer to earlier choices.
  const ENDINGS = [
    ['最后一盏路灯', '早班工按亮了最后一盏灯。夜市开秤不必再等天亮，今后去夜市竞价每单多 6 信用点。'],
    ['会说话的路牌', '纸上的箭头变成可摸到的凸纹。夜市的搬运工也用它给箱子分类，夜市每单加成提高到 12。'],
    ['一秤阳光', '摊主把这批菜铺在最外排，牌子上写着「今日来自屋顶」。'],
    ['铁皮饭盒', '轮机房的饭盒里第一次有了新鲜蔬菜。临走前，厨师把空饭盒也洗得锃亮。'],
    ['第三只碗', '门房总在灶台边多放一只碗。以后每次把菜捐给宿舍，都会留给你一张餐券。'],
    ['一扇关上的窗', '你替单方面的诉求签了字。另一边的人在公告板上画了一扇关紧的窗。'],
    ['静音轮', '工人给还书车装上软轮，书库搬运材料也不再吵醒邻居。今后船坞每单多 10 信用点。'],
    ['两班人同桌', '早班人留一把钥匙，晚班人收好铃绳。从此每次社区调解都会额外增加 3 声望。']
  ];
  const WITNESSES = [
    ['书库说：「两点才推还书车。凌晨一点的响动可不是我们。」','船坞说：「我们一点交班。散场时，总有人借走门口的还书车运工具。」'],
    ['书库说：「借车本上，维修班在清晨五点签过字。」','船坞说：「清晨五点钟，那辆车的左轮每转一圈，就轻轻敲一下地砖。」'],
    ['书库说：「雨天图书都走室内，空车就停在船坞。」','船坞说：「一到雨天，他们推着还书车送伞。车轮碾过铁缝，整条街都听得见。」']
  ];
  const int = (n,max) => Number.isSafeInteger(n) && n>=0 && n<=max ? n : 0;
  const point = node => ({x:node.x,z:node.z});
  const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
  const leave = ['改天再说'];
  const BOARD = ['board'];
  const ROUTES = [
    [['dorm'],['market'],['archive'],['market']],
    [['garden'],['market'],['dock'],['dorm']],
    [['archive','dock'],['dock'],['archive'],['dorm']]
  ];
  const openText = '在旧街起点西北侧找橙色公告板。每期两张纸条，可免费翻页；没有倒计时。三个系列各完成一次，另得 60 信用点。';

  class CityContracts {
    constructor(game,{station},raw) {
      this.g = game;
      this.serial = 0;
      this.nodes = {};
      this.objects = STOPS.map(([key,name,x,z,yaw,note]) => {
        const obj = station('contract',name,x,z,'civic-board:'+key);
        Object.assign(obj,{contract:key,yaw,note});
        this.nodes[key] = obj;
        return obj;
      });
      const s = raw?.v===1 ? raw : {};
      this.counts = [0,1,2].map(i => int(s.counts?.[i],99999));
      this.badges = int(s.badges,255);
      this.meals = int(s.meals,3);
      this.page = int(s.page,2);
      const r = s.run;
      this.run = r && [0,1,2].includes(r.kind) && [0,1,2,3].includes(r.step) ?
        {kind:r.kind,step:r.step} : null;
      // Older district modules discard unknown marker IDs on load. Restore an
      // explicit pin without stealing a different marker or a priority event.
      this.localPin = false;
      if (s.pin===true && !game.districts?.d.track) this.pin(true);
    }
    save() {
      return {v:1, counts:this.counts.slice(), badges:this.badges, meals:this.meals,
        page:this.page, pin:this.pinned, run:this.run && {...this.run}};
    }
    get pinned() {
      return this.g.districts ? this.g.districts.d.track===ID : this.localPin;
    }
    pin(on) {
      if (this.g.districts) {
        const d = this.g.districts.d;
        if (on || d.track===ID) d.track=on ? ID : '';
      } else this.localPin=on;
    }
    track() {
      this.pin(true);
      this.g.finish('已标记 · '+this.next().name,'scan');
      return true;
    }
    get offers() { return [this.page,(this.page+1)%3]; }
    get total() { return this.counts[0]+this.counts[1]+this.counts[2]; }
    get busy() {
      const g=this.g,d=g.districts?.d;
      return !!(g.job || g.duel || d?.valve || d?.recording || g.signals?.priority?.());
    }
    get lamp() {
      const i=this.counts[0]%3;
      return {first:COLORS[(i+1)%3],second:COLORS[(i+2)%3],correct:COLORS[i]};
    }
    get bids() {
      const i=this.counts[1]%4;
      const marketBonus=(this.badges&2)?12:(this.badges&1)?6:0;
      const dockBonus=(this.badges&64)?10:0;
      const weight=[6,5,7,4][i], price=[16,20,15,25][i], fee=[10,24,8,33][i];
      const dockBase=[74,96,81,92][i];
      return {crop:CROPS[i],weight,price,fee,marketBonus,dockBonus,dockBase,
        market:weight*price-fee+marketBonus,dock:dockBase+dockBonus};
    }
    get witnesses() { return WITNESSES[this.counts[2]%3]; }
    get nodesForStep() {
      const r=this.run;
      // Mediation starts at whichever of two witnesses the player visits first.
      return r ? ROUTES[r.kind][r.step] : BOARD;
    }
    next() {
      const [first,second]=this.nodesForStep;
      const a=this.nodes[first],b=this.nodes[second];
      return b && dist(this.g.p,b)<dist(this.g.p,a) ? b : a;
    }
    goal() { return this.pinned && !this.busy ? this.next() : null; }

    // All irreversible decisions validate the *current* menu generation. A
    // detached callback, double click, or old modal after Continue is harmless.
    say(o,line,buttons) {
      const token=++this.serial;
      return this.g.say(o,line,buttons.map(([label,act])=>({
        label, action:()=>{
          if (token!==this.serial || (this.g.contracts && this.g.contracts!==this)) return;
          this.serial++;
          if (act) act();
        }
      })));
    }
    inform(message,sound='accept') { this.g.finish(message,sound); }
    advance(step,message) {
      this.run.step=step;
      this.pin(true);
      this.inform(message+' · '+this.next().name,'scan');
    }
    completionBonus(kind) {
      return !this.counts[kind] && this.counts.filter(Boolean).length===2 ? 60 : 0;
    }
    reward(kind,step=0) {
      const bid=this.bids;
      const values=kind===0 ? [75,45] : kind===1 ?
        [bid.market,bid.dock,this.meals<3?45:57] : [40,60,90];
      const options=!step ? values : kind===0 ? [step===1?75:45] :
        kind===1 ? [values[step-1]] : [60,90];
      const lo=Math.min(...options), hi=Math.max(...options);
      return (lo===hi?lo:lo+'–'+hi)+' 信用点'+
        (this.completionBonus(kind)?' · 三项首通另加 60':'')+
        (kind===2&&(this.badges&128)?' · 轮值表另加 3 声望':'');
    }
    settle(o,ending,pay,rep) {
      const g=this.g,r=this.run;
      if (!r) return false;
      const bonus=this.completionBonus(r.kind);
      const pledge=r.kind===2 && (this.badges&128) ? 3 : 0;
      let meal='';
      if (ending===4) {
        if (this.meals<3) {this.meals++; meal=' · 宿舍餐券 +1';}
        else {pay+=12; meal=' · 餐券已满，已折入 12 信用点';}
      }
      this.counts[r.kind]=Math.min(99999,this.counts[r.kind]+1);
      this.badges |= 1<<ending;
      this.page=(this.page+1)%3;
      this.pin(false);
      this.run=null;
      g.p.credits+=pay+bonus;
      g.story.rep=Math.min(99999,g.story.rep+rep+pledge);
      if ([1,4,6,7].includes(ending)) g.districts?.aid?.();
      const message='信用点 +'+(pay+bonus)+' · 声望 +'+(rep+pledge)+meal+(bonus?' · 含三项首通奖 60':'');
      // Save after clearing the job and before opening the optional epilogue.
      this.inform(message,'complete');
      const [title,text]=ENDINGS[ending];
      return this.say(o,'「'+title+'」'+text+'\n'+message,[
        ['标记下一期公告板',()=>this.track()], ['继续逛逛']
      ]);
    }
    board(o) {
      const r=this.run;
      if (!r) {
        const offers=this.offers.map(i=>[TITLES[i]+' · '+['路牌','竞价','调解'][i],()=>this.preview(i)]);
        return this.say(o,o.note+'\n已办 '+this.total+' 件 · 三项首通 '+this.counts.filter(Boolean).length+'/3',
          [...offers,['翻到下一页',()=>{
            this.page=(this.page+1)%3; this.g.api.save(); this.board(o);
          }],leave]);
      }
      return this.say(o,'正在办理「'+TITLES[r.kind]+'」\n'+this.detail(),[
        ['继续追踪',()=>this.track()],
        ['撤下这张委托',()=>this.say(o,'已完成的其他委托不受影响。本次进度将清空，不收取费用。',[
          ['保留委托',()=>this.board(o)],['确认撤下',()=>{
            this.run=null;this.pin(false);this.inform('已归还纸条，随时可再接取');
          }]
        ])],leave
      ]);
    }
    preview(kind) {
      const o=this.nodes.board;
      const intro=[
        '门房小满：去夜市的三色路牌接反了。帮我查出该亮哪盏，或者去书库拓一张人人都能摸懂的街图。影响后续夜市报价。',
        '合作社：今天收了'+this.bids.crop+'，菜农把两家报价交给你核算。也可以让早班宿舍多煮一锅汤。餐券可在宿舍恢复 35 生命。',
        '宿舍推选你做调解人。还书车太响，书库和船坞各有说法。听一边就能结案，但另一边或许藏着解决办法。影响今后的船坞报价或调解声望。'
      ][kind];
      this.say(o,intro+'\n'+this.reward(kind),[['接下 · '+TITLES[kind],()=>{
        if (this.run || !this.offers.includes(kind)) return;
        this.run={kind,step:0};this.pin(true);
        this.inform('接下「'+TITLES[kind]+'」 · '+this.next().name);
      }], ['回去看另一张',()=>this.board(o)],leave]);
    }

    lamps(o,step) {
      const lamp=this.lamp;
      if (step===0) return this.say(o,
        '小满：「每条路只用一种颜色。去夜市的箭头不是'+lamp.first+'。摊主知道另一种不能用的颜色。」\n他摊开一张摸起来完全平滑的街图：「我爸看不清颜色，能不能也替他想想？」',[
          ['先去夜市排查 · 报酬 75',()=>this.advance(1,'排除'+lamp.first)],
          ['绕路取凸印版 · 报酬 45，声望更高',()=>this.advance(2,'找一张摸得到的地图')],leave
        ]);
      if (step===2) return this.say(o,
        '旧式拓印机里卡着一块铜版，箭头旁刻着三粒圆点。背面有一句铅笔字：「这条路通向最好吃的汤面。」',[
          ['压出带圆点的路牌',()=>this.advance(3,'带凸印版去夜市')],leave
        ]);
      if (step===3) return this.say(o,'小满的父亲用手指沿着三颗圆点走了一遍。「这回我来领路。」',[
        ['装上凸印牌 · 45 信用点 / 22 声望',()=>this.settle(o,1,45,22)],leave
      ]);
      const choose=color=>color===lamp.correct ? this.settle(o,0,75,9) :
        this.say(o,'路牌又把人引回宿舍。小满排除了'+lamp.first+'，摊主排除了'+lamp.second+'。试试剩下的那种。',[
          ['重新选色',()=>this.lamps(o,step)],leave
        ]);
      return this.say(o,'摊主：「别用'+lamp.second+'，那是去船坞的颜色。」\n门房的纸条：不要用'+lamp.first+'。请选择通向夜市的颜色。',[
        ...COLORS.map(color=>[color+' · 亮灯',()=>choose(color)]),leave
      ]);
    }
    kitchen(o,step) {
      const b=this.bids;
      if (!step) {
        const soup=this.meals<3?'宿舍餐券 1 张':'餐券已满，折现 12';
        return this.say(o,
          '菜农：「'+b.crop+'一共 '+b.weight+' 筐。钱由两家直接结，不必垫付。你拿全部差价。」\n'+
          '夜市：每筐 '+b.price+'，减去摊费 '+b.fee+'，路牌补助 +'+b.marketBonus+'。\n'+
          '船坞：一口价 '+b.dockBase+'，静音补助 +'+b.dockBonus+'。\n'+
          '宿舍：45 和 '+soup+'，多攒声望。',[
            ['锁定夜市竞价',()=>this.advance(1,'去夜市结算')],
            ['锁定船坞保底',()=>this.advance(2,'去船坞结算')],
            ['送给早班厨房',()=>this.advance(3,'多留一碗汤')],leave
          ]);
      }
      if (step===3) return this.say(o,'锅里咕嘟作响。门房正在把最后一颗'+b.crop+'切成两半。\n餐券可在此处换一餐，恢复 35 生命，最多保留 3 张。',[
        ['一起分汤 · '+(this.meals<3?'45':'57（含餐券折现）')+' 信用点 / 21 声望',()=>this.settle(o,4,45,21)],leave
      ]);
      const price=step===1?b.market:b.dock;
      const best=price===Math.max(b.market,b.dock);
      const rep=best?14:8;
      const comparison=best?'你替大家谈到了更高的报价。':'这次不是最高价。下次别忘了算摊费和补助。';
      return this.say(o,'收据 · 夜市实收 '+b.market+'，船坞实收 '+b.dock+'。\n'+comparison,[
        ['签收 · '+price+' 信用点 / '+rep+' 声望',()=>this.settle(o,1+step,price,rep)],leave
      ]);
    }
    peace(o,step) {
      const fromBook=o.contract==='archive',lines=this.witnesses;
      const extra=(this.badges&128)?3:0;
      if (step===0) return this.say(o,lines[fromBook?0:1]+'\n只听这一份说法也可以交差，但没人知道明晚还会不会吵。',[
        ['再听听'+(fromBook?'船坞':'书库')+'的说法',()=>this.advance(fromBook?1:2,'已记下第一份证词')],
        ['直接结案 · 40 信用点 / '+(3+extra)+' 声望',()=>this.settle(o,5,40,3)],leave
      ]);
      if (step!==3) return this.say(o,lines[step===1?0:1]+'\n'+lines[step===1?1:0]+'\n原来是同一辆车。两班人同意去宿舍门房谈谈。',[
        ['带两份记录去调解',()=>this.advance(3,'街坊正在等你')],leave
      ]);
      return this.say(o,'轮机工愿意装一套静音软轮，书库则想把夜班借车拆成两段，让每一班都有人接手。宿舍把最后一票留给了你。',[
        ['换软轮 · 90 信用点 / '+(11+extra)+' 声望',()=>this.settle(o,6,90,11)],
        ['订轮值表 · 60 信用点 / '+(24+extra)+' 声望',()=>this.settle(o,7,60,24)],leave
      ]);
    }
    interact(o) {
      if (!o || this.nodes[o.contract]!==o || dist(o,this.g.p)>3.61) return false;
      if (this.g.p.hp<=0 || this.g.p.heat>0 || this.busy) {
        this.g.api.notice(this.g.p.heat>0?'等警戒解除后再来':'先结束当前活动，再处理邻里委托');
        return false;
      }
      if (o.contract==='board') return this.board(o);
      const r=this.run;
      if (r && this.nodesForStep.includes(o.contract)) {
        if (r.kind===0) return this.lamps(o,r.step);
        if (r.kind===1) return this.kitchen(o,r.step);
        return this.peace(o,r.step);
      }
      const options=[[r?'标记正在办理的委托':'标记邻里公告板',()=>this.track()]];
      const p=this.g.p;
      if (o.contract==='dorm' && this.meals) {
        options.push(['使用餐券 · 恢复 35 生命（余 '+this.meals+'）',()=>{
          if (p.hp>=p.maxHp) {this.g.api.notice('生命已满，保留餐券');return;}
          if (!this.meals) return;
          this.meals--;p.hp=Math.min(p.hp+35,p.maxHp);this.inform('热汤端上来，身子暖和了','buy');
        }]);
      }
      const note=o.contract==='market' && (this.badges&3)?'原来的旧灯泡装进了玻璃瓶，摊主把它当成了一盏小夜灯。':
        o.contract==='dock' && (this.badges&64)?'一辆还书车从旁边悄悄滑过。你差点没听见。':o.note;
      return this.say(o,note+(r?'\n下一站：'+this.next().name:''),[...options,leave]);
    }

    detail() {
      const r=this.run;
      return this.hint()+(r?'\n'+this.reward(r.kind,r.step):'');
    }
    hint() {
      const r=this.run;
      if (!r) return openText;
      if (r.kind===0) return [
        '到早班宿舍问门房。直接排查路牌，或者多跑一站取凸印版。',
        '小满排除了'+this.lamp.first+'，去夜市查另一条线索。',
        '到书库拓印台压一张带圆点的街图。',
        '拿着凸印版到灯汐夜市，给街坊装上新路牌。'
      ][r.step];
      if (r.kind===1) {
        const bid=this.bids;
        return [
          '到云上花房东口的合作社，核算今天的'+bid.crop+'报价。',
          '已选夜市，实收 '+bid.market+'。到磅秤旁签字。',
          '已选船坞，实收 '+bid.dock+'。找更衣柜上的收据。',
          '到早班宿舍分汤，餐券日后可恢复 35 生命。'
        ][r.step];
      }
      return ['听取书库或船坞的说法，顺序不限。',this.witnesses[0]+' 再去船坞看看。',
        this.witnesses[1]+' 再去书库看看。','带两份记录去早班宿舍，决定还书车今后怎么走。'][r.step];
    }
    appendHUD(hud) {
      const r=this.run,node=this.next(),tracked=this.pinned;
      const title=r?TITLES[r.kind]:'邻里公告板';
      const menu=this.offers.map(i=>TITLES[i]);
      const hint=this.hint();
      const meals=this.meals?' 宿舍餐券 '+this.meals+' 张，可在早班宿舍（起点东南）恢复生命。':'';
      const detail=hint+(r?'\n'+this.reward(r.kind,r.step):'')+meals;
      const journal=hud.journal;
      if (journal) {
        journal.entries.push({id:ID,title,tag:'邻里',state:r?'active':'available',
          detail,tracked,...point(node)});
        journal.stats.push({label:'邻里',value:this.total});
        for (let i=0;i<ENDINGS.length;i++) {
          if (this.badges&(1<<i)) journal.discoveries.push({name:ENDINGS[i][0],detail:ENDINGS[i][1]});
        }
        const counter=journal.stats.find(s=>s.label==='发现');
        if (counter) counter.value=journal.discoveries.length;
      }
      if (hud.sites) hud.sites.push({id:ID,type:'contracts',name:node.name,label:node.name,
        available:true,tracked,detail,...point(node)});
      for (const o of this.objects) {
        if (dist(o,this.g.p)>86) continue;
        if (o.contract==='board'||(this.meals&&o.contract==='dorm')||this.nodesForStep.includes(o.contract)) {
          hud.mapPoints.push({...point(o),type:'contract',label:o.name});
        }
      }
      if (tracked && !this.busy && this.g.goal()===node) {
        const step=!r?'OPEN':!r.step?'01':r.step===3&&r.kind!==1?'03':'02';
        hud.mission=title;
        hud.objective=r?hint:'去旧街橙色公告板 · '+menu.join(' / ');
        hud.stage=step;
      }
      hud.activities+=this.total;
      hud.contracts={active:!!r,job:r?.kind??null,step:r?.step??null,title,
        offers:menu,completed:this.total,badges:this.badges,meals:this.meals,
        tracked,board:point(this.nodes.board),next:{label:node.name,...point(node)}};
      return hud;
    }

    // Shared instanced cubes only. Board, hooded public intercoms and the
    // current pick-up fit the existing four batches; distant cells stay cheap.
    renderObject(r,o,active) {
      const board=o.contract==='board';
      const close=dist(o,this.g.p)<36;
      const body=r.body,neon=r.neon;
      const amber=0xffad46,cream=0xffecc4,ink=0x183144,metal=0x405d72;
      const changed=(o.contract==='market' && (this.badges&3)) ||
        (o.contract==='dock' && (this.badges&64)) || (o.contract==='dorm' && this.meals);
      const color=active?0xdcff52:changed?0x79f9c2:amber;
      r.pose(o.x,.01,o.z,o.yaw);
      r.piece(r.shadow,0,0,.009,0,board?2.2:1.04,.01,.86);
      if (board) {
        r.piece(body,ink,0,1.38,0,1.92,1.24,.24);
        r.piece(body,metal,0,2.09,.1,2.16,.15,.66,-.13);
        r.piece(neon,color,0,2.02,.435,2.08,.068,.048);
        for (const s of [-1,1]) {
          r.piece(body,metal,s*.79,.456,0,.14,.88,.18);
          // Printed paper offers on both faces, with brass pins.
          for (const face of [-1,1]) {
            r.piece(neon,s>0?cream:amber,s*.42,1.38,face*.13,.65,.82,.012,0,0,s*.085);
            if (close) {
              r.piece(body,ink,s*.4,1.697,face*.149,.083,.083,.028);
              for (let j=0;j<3;j++) {
                r.piece(body,ink,s*.42,1.48-.137*j,face*.151,j===2?.24:.43,.036,.021,0,0,s*.085);
              }
            }
          }
        }
      } else {
        r.piece(body,metal,0,.49,0,.34,.98,.26);
        r.piece(body,ink,0,1.23,0,.76,.68,.43);
        r.piece(neon,color,0,1.57,0,.8,.075,.47);
        if (close) {
          r.piece(body,metal,0,1.69,.08,.93,.095,.68,-.13);
          r.piece(r.round,ink,0,.085,0,.87,.17,.87);
          for (const face of [-1,1]) {
            r.piece(neon,cream,0,1.28,face*.229,.49,.25,.028);
            r.piece(neon,color,-.147,1.029,face*.229,.11,.058,.025);
            r.piece(neon,color,.147,1.029,face*.229,.11,.058,.025);
          }
        }
      }
      if (active) r.sign(o.x,o.z,(board?2.7:2.22)+.055*Math.sin(r.t*3),color,1.27);
    }
  }
  window.CityContracts=CityContracts;
})();
