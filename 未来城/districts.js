/* NEON//DRIFT | The night line. Optional district stories for CityGameplay. */
(() => {
  'use strict';

  // The actor stands two metres north of the arrival point. Only these four
  // pre-agreed platforms can be selected by the travel dialogue.
  const stops = ['station', 'market', 'garden', 'dock'];
  const landmarks = [
    ['station','北环站台','站务员 · 闻笛',14,-102,0x29568d,0xffdd80,'十七年没换过的纸票钳。广播阵列的东侧，闻笛还在等一班时刻表上消失的车。'],
    ['garden','云上花房','种植师 · 青禾',69,-123,0x277867,0x99ffbc,'被夜雾包围的空中菜园。三座试压台沿十字连廊分布，种植师在中央照料秧苗。'],
    ['dock','云轨船坞','轮机长 · 岑铁',69,-69,0x273c62,0xffbb55,'旧城的列车在这里整修。你可以用街坊的联名、实地录音或一场公平对练来说服轮机长。'],
    ['market','灯汐夜市','摊主 · 阿萍',27,-27,0xb53f69,0x77fdea,'一碗面有人当早饭，有人当夜宵。四方灯下的阿萍，替全城的夜班人留着灯。'],
    ['archive','回声书库','馆员 · 杏雨',-27,-69,0x6151a5,0x8becff,'积雨巷以西，书架上的纸信没有地址。有人在等一封迟到了十多年的语音信。']
  ];
  const pressure = [
    ['根槽',65,-123,0x5ce8a2], ['雾塔',69,-127,0x67cfff], ['花灯',73,-123,0xffb264]
  ];
  const titles = ['没有末班车','未寄出的风铃','听见夜航','屋顶菜园'];
  const nightSteps = ['北环站台，找闻笛','去云上花房征集联署','到云轨船坞争取许可','去灯汐夜市决定班次'];
  const outcomes = ['','夜班通勤 · 医疗免费','鲜蔬专列 · 义体七五折','客货同乘 · 配送加奖'];
  const routeText = [
    '',
    '车厢留给了工人。阿萍的丈夫下班后，第一次赶上了女儿的早餐。义体店向你开放免费治疗。',
    '清晨的菜价跌了一半。运费省下的钱建了零件互助仓，义体店的两种升级都打七五折。',
    '车厢坐人，车顶栽菜。云轨车站的路牌第一次画上了小番茄。配送额外加奖 20，治疗半价。'
  ];
  const trackedIds = new Set(['','echo','night','letters','survey','roof','relay','hub','shop','shard','rail','rainwalk','lostframe','foldstep',
    ...landmarks.map(v=>v[0])]);
  const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
  const btn = (label,action = () => {}) => ({ label, action });
  const leave = () => btn('先不打扰了');
  const amount = (n,lo,hi) => Math.min(hi,Math.max(lo,n));

  class CityDistricts {
    constructor(game,{actor,station},data) {
      this.g = game;
      const d = data && typeof data==='object' ? data : {};
      const num = (key,max) => Number.isInteger(d[key]) ? amount(d[key],0,max) : 0;
      this.d = {
        night:game.story.stage===4 ? num('night',4) : 0,
        policy:num('policy',3), permit:num('permit',4),
        letters:num('letters',4), visit:num('visit',63),
        shelf:d.shelf===true, valve:num('valve',3),
        song:d.song===true, recording:num('recording',2),
        witness:num('witness',10), rides:num('rides',99999),
        track:(trackedIds.has(d.track)||game.signals?.owns(d.track)) ? d.track : ''
      };
      if (this.d.night<4) this.d.policy=0;
      if (this.d.night<3) this.d.permit=0;
      if (this.d.shelf) this.d.valve=0;
      if (this.d.song) this.d.recording=0;
      this.people = [];
      this.nodes = {};
      for (const [id,place,name,x,z,color,glow,description] of landmarks) {
        const a=actor('resident',name,x,z,61+this.people.length);
        Object.assign(a,{ site:id,place,description,color,glow });
        if (id==='dock') { a.maxHp=a.hp=125; a.height=1.08; }
        this.people.push(a);
        this.nodes[id]=a;
      }
      this.rail = station('recorder','听轨台',89,-42,'rail');
      this.rail.place = '云轨听轨台';
      this.rail.description = '高架桥的西侧有一支定向麦克风。等到列车停稳，采集轮缘与轨道相触的一声轻响。';
      this.nodes.rail = this.rail;
      this.pads = pressure.map(([name,x,z,color],i)=>Object.assign(station('pad',name,x,z,'bed'+i),{ color,index:i+1 }));
      this.objects = [this.rail,...this.pads];
      this.clearMotion();
    }
    save() { return {...this.d}; }
    clearMotion() {
      this.recordTime=0;
      this.sync=null;
      this.lastPos={x:this.g.p.x,z:this.g.p.z};
      this.shaking=false;
      this.wasStopped=false;
    }
    say(a,line,choices) { return this.g.say(a,line,choices); }
    done(text,sound='accept') { this.g.finish(text,sound); }
    get trust() {
      const {story:s}=this.g, d=this.d;
      return amount(12+(s.ending===1?22:s.ending===2&&s.path===1?-8:0)+(s.rescued?8:0)+
        (d.letters===3?22:d.letters===4?14:0)+(d.shelf?10:0)+Math.min(s.jobs*2,12)+
        (d.policy===1?20:d.policy===3?15:0)+Math.min(15,(this.g.signals?.public||0)*5)-d.witness*7,0,100);
    }
    get union() {
      const s=this.g.story,d=this.d;
      return amount(8+Math.min(12,s.wins*3)+(d.song?22:0)+(d.night>0?8:0)+(d.night>1?10:0)+
        (d.permit?16:0)+(d.policy?18:0)+Math.min(15,(this.g.signals?.union||0)*5)-d.witness*4,0,100);
    }
    witness() { this.d.witness=Math.min(10,this.d.witness+1); }
    aid() { this.d.witness=Math.max(0,this.d.witness-1); }
    discount(kind,price) {
      const { policy }=this.d;
      if (kind==='care') {
        const adjusted=policy===1?0:policy===3?Math.floor(price/2):price;
        return Math.max(0,adjusted-(this.g.signals?.assistance||0));
      }
      return policy===2?Math.ceil(price*.75):price;
    }
    canTravel() {
      const g=this.g;
      return this.d.night===4 && !!this.d.policy && !g.duel && !g.job && g.p.heat<=0 && g.p.hp>0 &&
        !this.d.valve && !this.d.recording && !g.signals?.active && !g.api.motion?.()?.vehicle && !!g.api.travelTo;
    }
    travel(a) {
      if (!this.canTravel()) return this.say(a,'有委托在倒计时、正在试压或收音、处于警戒或驾乘中时，无法登车。',[leave()]);
      const destinations = stops.filter(id=>id!==a.site).map(id=>{
        const node=this.nodes[id];
        return btn('前往'+node.place,()=>{
          if (!this.canTravel() || !this.g.api.travelTo(node.homeX,node.homeZ+2)) {
            this.g.api.notice('本次无法登车 · 请结束当前活动后再试');
            return;
          }
          this.d.rides++;
          if (stops.includes(this.d.track)) this.d.track='';
          this.done('夜航到站 · '+node.place,'scan');
        });
      });
      return this.say(a,'终身免票。进站别丢了那张没有日期的纸票。',[...destinations,btn('留在本站')]);
    }
    stationTalk(a) {
      const s=this.g.story,d=this.d;
      if (s.stage<4) return this.say(a,'每晚两点十七分，我都要吹一次哨。就算没有车。等北环的广播恢复了，再来找我吧。',
        [btn('追踪回声协议',()=>this.track('echo')),leave()]);
      if (!d.night) return this.say(a,
        (s.ending===1?'昨晚的广播里，我听见了以前的报站声。':'公司向我收了三次钱，才让我听完自己的报站声。')+
        '末班车停了，夜班工人要走两小时。温室也想要这辆车。帮我问问青禾？',[
          btn('接下委托 · 没有末班车',()=>{
            d.night=1; d.track='night';
            this.done('去北环以东的云上花房找青禾');
          }),
          btn('你还留着车票？',()=>this.say(a,
            '票印多了，日期那一栏还是空的。等车能开了，我就把第一张送你。',[btn('再听听委托',()=>this.stationTalk(a)),leave()])),leave()
        ]);
      if (d.night===4) return this.say(a,'给你的票。没写日期，因为明天、后天，哪一天都能用。'+outcomes[d.policy]+'。',
        [btn('出示车票 · 免费乘车',()=>this.travel(a)),leave()]);
      return this.say(a,'我还记得最后一班车上，大家把头靠着车窗，一条街一条街地睡过去。'+nightSteps[d.night]+'。',
        [btn('继续追踪夜航',()=>this.track('night')),leave()]);
    }
    gardenTalk(a) {
      const d=this.d,options=[];
      let line='蒸汽起得早的时候，番茄就像漂在云上。摘一颗尝尝？';
      if (d.valve) return this.say(a,'走过三座试压台，依次在根槽、雾塔、花灯旁按 E。别跑，脚步太重会让水面震动。',[
        btn('继续试压'),btn('暂时收起花架',()=>{d.valve=0;this.restoreTask('roof');this.done('试压已暂停 · 可重新开始');})
      ]);
      if (d.night===1) {
        line=d.shelf?'你装的花架能把菜放上车顶。名单我签了，拿去给岑铁看看。':
          '清晨第一批菜等不得，可我母亲也在赶末班车。要是把花架抬到车顶，车厢就能留给人了。你愿意试装吗？';
        options.push(btn('带走联署 · 前往船坞',()=>{ d.night=2;d.track='night';this.done('青禾已签名 · 前往云轨船坞'); }));
      }
      if (d.letters===2) options.push(btn('那封风铃来信',()=>this.letterEnd(a)));
      if (!d.shelf) options.push(btn('试装花架 · 步行试压',()=>this.startGarden(a)));
      if (d.night===4) options.push(btn('出示车票 · 免费乘车',()=>this.travel(a)));
      if (d.shelf && d.night!==1) line='一到早晨，第一排番茄就跟着云影走。还好你没让它们都待在地上。';
      if (d.night>1 && d.night<4 && d.shelf) options.push(btn('继续追踪夜航',()=>this.track('night')));
      return this.say(a,line,[...options,leave()]);
    }
    startGarden(a) {
      if (!this.available()) return true;
      return this.say(a,'把水压送到三座发光试验台。先往西找绿根槽，再到北边蓝雾塔，最后是东边橙花灯。靠近按 E，走路就好，跑跳会泄压。',[
        btn('开始试压',()=>{this.d.valve=1;this.d.track='roof';this.done('根槽 → 雾塔 → 花灯 · 步行，靠近按 E');}),leave()
      ]);
    }
    valve(a) {
      const d=this.d;
      if (!d.valve) return this.say(a,d.shelf?'水压稳定，根须已经爬上了车顶。':'主阀还没开。去温室中央，找青禾了解屋顶花架。',[leave()]);
      if (this.shaking || this.g.p.y>.08) { this.g.api.notice('等脚步稳下来再试压');return false; }
      if (a.index!==d.valve) { this.g.api.notice('这里还没有压力 · 先去'+this.pads[d.valve-1].name);return false; }
      if (d.valve<3) {
        d.valve++;this.done(a.name+'已稳定 · 步行前往'+this.pads[d.valve-1].name,'scan');
      } else {
        d.valve=0;d.shelf=true;this.aid();
        if (d.night===1) d.night=2;
        this.restoreTask('roof');
        this.g.story.rep+=14;this.g.p.credits+=60;
        this.done('屋顶菜园 · 信用点 +60 · 声望 +14','complete');
        return this.say(this.nodes.garden,d.night===4?'看，老房顶也能种菜了。第一批果子一定给你留几颗。':
          '我签了。把这排花架搬上车顶，菜和人就不用再抢座位了。夜航定班时，记得告诉阿萍。',[btn('收好花架图纸')]);
      }
      return false;
    }
    dockTalk(a) {
      const d=this.d;
      if (d.night<2) return this.say(a,'港口都能造飞艇了，我还在这里修一列老车。闻笛要是来问，就说我没把那张票扔掉。',[
        ...(this.g.story.stage===4?[btn('追踪夜航',()=>this.track('night'))]:[]),leave()
      ]);
      if (d.night===4) return this.say(a,'你的名字印在试车名单第一行。车来了，上去看看？',[
        btn('出示车票 · 免费乘车',()=>this.travel(a)),leave()
      ]);
      if (d.night===3) return this.say(a,'许可已盖好章。实际班次怎么排，你该去问问灯汐夜市的摊主阿萍。',[
        btn('追踪灯汐夜市',()=>this.track('night')),leave()
      ]);
      return this.say(a,'试车的工钱，去年是我自己垫的。这次要么拿出开车的理由，要么替班组付押金。你要是能在对练场赢我，押金我包了。',[
        btn('拿出街坊的证词',()=>this.petition(a)),
        btn('公平对练 · 赢得许可',()=>this.g.challenge(a)),
        btn('代付押金 · 75',()=>{if(this.g.spend(75)) this.permit(3);}),leave()
      ]);
    }
    petition(a) {
      const d=this.d,options=[];
      if (this.trust>=30) options.push(btn('街坊联署 · 免押金',()=>this.permit(1)));
      if (d.song) options.push(btn('播放站台实录 · 免押金',()=>this.permit(4)));
      else options.push(btn('去听轨台录音',()=>this.track('survey')));
      return this.say(a,'街坊信任 '+this.trust+' / 30。够三十，我就替你担保。要不去东边的听轨台，录下那班过站空车，我可以拿录音申请调度。',[
        ...options,btn('再谈条件',()=>this.dockTalk(a)),leave()
      ]);
    }
    permit(method) {
      if (this.d.night!==2) return;
      this.d.permit=method;this.d.night=3;this.d.track='night';
      this.g.story.rep+=method===1||method===4?16:9;
      this.done('夜航许可已盖章 · 到灯汐夜市找阿萍','collect');
    }
    victory(a) {
      if (a!==this.nodes.dock || this.d.night!==2) return false;
      this.permit(2);
      return true;
    }
    marketTalk(a) {
      const d=this.d;
      if (d.night===3) return this.say(a,
        '开夜班车，工人能早两小时到家。开菜车，三条街的早餐都能便宜些。『车顶种菜』那张图纸，青禾给你了吗？',[
          btn('夜班通勤 · 140 / 免费治疗',()=>this.finalize(1)),
          btn('鲜蔬专列 · 260 / 升级折扣',()=>this.finalize(2)),
          d.shelf?btn('客货同乘 · 200 / 配送加奖',()=>this.finalize(3)):
            btn('先找青禾试装花架',()=>this.track('roof')),leave()
        ]);
      if (d.night===4) return this.say(a,routeText[d.policy],[
        btn('出示车票 · 免费乘车',()=>this.travel(a)),leave()
      ]);
      return this.say(a,'有的客人点面说「早」，有的点同一碗说「晚安」。他们以前坐同一班车。去北环看看，闻笛就在那里。',[
        ...(this.g.story.stage===4?[btn('追踪夜航',()=>this.track('night'))]:[]),leave()
      ]);
    }
    finalize(policy) {
      const d=this.d;
      if (d.night!==3 || (policy===3&&!d.shelf)) return;
      d.policy=policy;d.night=4;d.track='';
      const pay=[0,140,260,200][policy],rep=[0,35,18,50][policy];
      this.g.p.credits+=pay;this.g.story.rep+=rep;this.aid();
      this.done('夜航通车 · 信用点 +'+pay+' · 声望 +'+rep,'complete');
      this.say(this.nodes.station,routeText[policy]+' 这是你的终身票。车站、船坞、花房、夜市，四站任选，免费乘坐。',[
        btn('把纸票夹进日志'),btn('现在就搭车',()=>this.travel(this.nodes.market))
      ]);
    }
    library(a) {
      const d=this.d;
      if (!d.letters) return this.say(a,'我捡到一封只署名「妈妈」的信。潮气把录音切成了三段。收件人早就不住原来的地方了。你愿意帮我听听吗？',[
        btn('听那封风铃来信',()=>{d.letters=1;d.track='letters';this.g.api.save();this.decode(a);}),leave()
      ]);
      if (d.letters===1) return this.decode(a);
      if (d.letters===2) return this.say(a,'落款里说「种菜的小禾」。我想她现在就住在北环的温室里。你去时，替我跟她问好。',[
        btn('追踪青禾',()=>this.track('letters')),leave()
      ]);
      return this.say(a,d.letters===3?'那封信已经封好，书架上只剩一行字：已送达。':'青禾把那段风铃声借给了书库。每逢下雨，它就替我们报时。',[
        btn('听一段旧街留言',()=>this.say(a,this.g.story.echoes?
          '风铃碰了三下。「有一天我会回来，可能比纸信慢一点。」书架上已有你收录的 '+this.g.story.echoes+' 段记忆。':
          '书架还空着。路边的紫色碎片里，藏着上一代人的生活。',[btn('放回书架')])),leave()
      ]);
    }
    decode(a,hint=false) {
      const d=this.d;
      const again=()=>this.decode(a,true);
      return this.say(a,(hint?'先起风，后下雨，最后雨停。':'按时间顺序接回三段录音。')+
        '①「雨停了，替我把风铃挂回去。」②「起风了，屋顶的苗要收。」③「下雨了，小禾，你别等我。」',[
        btn('① → ③ → ②',again),
        btn('② → ③ → ①',()=>{
          d.letters=2;d.track='letters';this.done('原声已修复 · 去云上花房找小禾','scan');
          this.say(a,'信封上多出一行字：给种菜的小禾。原来是青禾！你替我送给她吧，信要不要留在书库，由她决定。',[btn('收好这封信')]);
        }),
        btn('③ → ② → ①',again),btn('先记在日志里')
      ]);
    }
    letterEnd(a) {
      const message=this.g.story.rescued?'我记得这声音。广播里那个找不到家的孩子，是我。':'原来她那天没有忘记来接我。';
      return this.say(a,message+' 妈的声音请留给我。剩下那段风铃声，要不要借给杏雨，给书库报时？',[
        btn('原件封存 · 留给青禾',()=>this.letterChoice(3)),
        btn('只分享风铃 · 提升收录奖励',()=>this.letterChoice(4)),leave()
      ]);
    }
    letterChoice(which) {
      if (this.d.letters!==2) return;
      this.d.letters=which; this.aid(); this.restoreTask('letters');
      this.g.story.rep+=which===3?21:14; this.g.p.credits+=60;
      this.done(which===3?'原件已封存 · 信用点 +60 · 声望 +21':'风铃已入库 · 信用点 +60 · 今后每段记忆多得 10','complete');
    }
    available() {
      const g=this.g;
      if (g.p.heat>0 || g.duel || g.job || this.d.recording || this.d.valve || g.signals?.active || g.api.motion?.()?.vehicle) {
        g.api.notice('请先结束当前活动、下车或等待警戒解除');
        return false;
      }
      return true;
    }
    recorder(a) {
      const d=this.d;
      if (d.song) return this.say(a,'录音存档 02:17。空载车停了四秒。回放到第三秒时，能听见车厢里有人轻轻咳了一声。',[
        ...(d.night===2?[btn('拿给岑铁听',()=>this.track('night'))]:[]),leave()
      ]);
      if (d.recording) return this.say(a,'站在听轨台附近，等车停稳。镜头朝东，收音表亮满一秒即可。也可以让定向麦自动跟随列车。',[
        btn('继续等车'),btn('自动定向',()=>{d.recording=2;this.g.api.save();}),
        btn('取消收音',()=>{d.recording=0;this.restoreTask('survey');this.done('已收起麦克风');})
      ]);
      if (!this.available()) return false;
      const arm=mode=>{
        d.recording=mode;d.track='survey';this.recordTime=0;this.sync=null;this.wasStopped=false;
        this.done('留在听轨台旁 · 等待列车停稳','scan');
      };
      return this.say(a,'每十八秒，空车会在高架上停四秒。站在这里，镜头向东，保持静止收音一秒。轮机长可以拿录音申请夜航。',[
        btn('手动收音 · 90 信用点',()=>arm(1)),btn('自动定向 · 60 信用点',()=>arm(2)),leave()
      ]);
    }
    interact(a) {
      switch (a.site || a.type) {
        case 'station': return this.stationTalk(a);
        case 'garden': return this.gardenTalk(a);
        case 'dock': return this.dockTalk(a);
        case 'market': return this.marketTalk(a);
        case 'archive': return this.library(a);
        case 'recorder': return this.recorder(a);
        case 'pad': return this.valve(a);
        default: return false;
      }
    }
    // Temporary activities never trap players: leave their district to stop them.
    update(dt) {
      const g=this.g,d=this.d,p=g.p;
      if (dt<=0) { this.lastPos.x=p.x; this.lastPos.z=p.z; return; }
      if (d.visit!==63) {
        for (let i=0;i<6;i++) {
          const item=i===5?this.rail:this.people[i];
          if (!(d.visit&(1<<i)) && distance(p,item)<5) {
            d.visit|=1<<i;
            if (!g.duel&&!g.job&&p.heat<=0) g.api.notice('发现 · '+item.place);
          }
        }
      }
      const speed=distance(p,this.lastPos)/dt;
      this.lastPos.x=p.x;this.lastPos.z=p.z;
      if (!d.valve&&!d.recording) return;
      const motion=g.api.motion?.() || {};
      if (p.hp<=0 || p.heat>0 || g.duel || g.job || motion.vehicle ||
        d.valve&&distance(p,this.nodes.garden)>14 || d.recording&&distance(p,this.rail)>9) {
        this.restoreTask(d.valve?'roof':'survey');
        d.valve=0;d.recording=0;this.recordTime=0;
        if (p.hp>0&&!p.heat&&!g.job&&!g.duel) this.done('已离开活动区域 · 随时可以重试','fail');
        return;
      }
      this.shaking=!!motion.sprinting||speed>6||p.y>.08;
      if (d.valve>1 && this.shaking) {
        d.valve=1; this.done('水压散了 · 步行回到根槽，不要跑跳','fail');
      }
      if (!d.recording) return;
      const phase=(g.time%18+18)%18;
      const tram=g.world.tramAt?.() || {stopped:phase<4,arrival:18-phase,departure:4-phase};
      const look=g.api.look(), dx=96-p.x, dz=-42-p.z;
      const aimed=d.recording===2 || (look.x*dx+look.z*dz)/Math.max(.01,Math.hypot(dx,dz))>.76;
      const right=look.x*dz-look.z*dx>0;
      const close=distance(p,this.rail)<4.2;
      const ready=close && aimed && speed<.65 && p.y<.05;
      if (tram.stopped&&!this.wasStopped) g.api.sound('scan');
      this.wasStopped=tram.stopped;
      this.recordTime=ready&&tram.stopped ? this.recordTime+dt : 0;
      this.sync={aimed,right,close,ready,tram};
      if (this.recordTime>=1) {
        const pay=d.recording===1?90:60;
        d.recording=0;d.song=true;this.restoreTask('survey');
        g.story.rep+=12;g.p.credits+=pay;
        this.done('夜航原声收录 · 信用点 +'+pay+' · 可换取试车许可','complete');
      }
    }
    surveyHint() {
      const s=this.sync;
      if (!s) return '站在听轨台旁，等候列车';
      if (!s.close) return '请回到听轨台旁';
      if (!s.aimed) return '镜头向'+(s.right?'右':'左')+'转，对准东侧高架';
      if (!s.ready) return '保持静止 · 等待列车';
      if (!s.tram.stopped) return '已对准 · 约 '+Math.ceil(s.tram.arrival)+' 秒到站';
      return '正在收音 · '+Math.floor(this.recordTime*100)+'%';
    }
    restoreTask(finished) {
      const d=this.d;
      if (d.track!==finished) return; // Keep a manual marker selected during the activity.
      d.track=d.night>0&&d.night<4?'night':'';
    }
    track(id) {
      const g=this.g,d=this.d;
      if ((id==='lostframe'||id==='foldstep')&&(!g.nightarts||g.nightarts.done(id))) return false;
      if (!trackedIds.has(id)||(id==='rainwalk'&&(!g.rainwalk||g.rainwalk.state?.step===4))) return false;
      if ((id==='echo'&&g.story.stage>=4) || (id==='night'&&(g.story.stage<4||d.night===4)) ||
          (id==='letters'&&d.letters>=3) || (id==='roof'&&d.shelf) || (id==='survey'&&d.song)) return false;
      if (id==='shard'&&!g.nearest('cache')) {g.api.notice('附近暂无未收录的记忆');return false;}
      d.track=id;
      this.done(!id?'已取消手动标记':g.duel||g.job||d.valve||d.recording?'已标记 · 当前活动结束后显示':'目标已标在雷达上','scan');
      return true;
    }
    point(id) {
      const d=this.d,g=this.g;
      if (this.nodes[id]) return this.nodes[id];
      switch (id) {
        case 'night':return [this.nodes.station,this.nodes.garden,this.nodes.dock,this.nodes.market][d.night];
        case 'lostframe':case 'foldstep':return g.nightarts?.next(id)||null;
        case 'rainwalk':return g.rainwalk?.next()||null;
        case 'echo':return [g.fixer,g.rival,g.archive,g.tower][g.story.stage];
        case 'letters':return d.letters<2?this.nodes.archive:d.letters===2?this.nodes.garden:null;
        case 'survey':return this.rail;
        case 'roof':return d.valve?this.pads[d.valve-1]:this.nodes.garden;
        case 'shop':return g.shop;
        case 'hub':case 'relay':return g.job||g.nearest('relay');
        case 'shard':return g.nearest('cache');
        default:return g.signals?.point(id)||null;
      }
    }
    goal() {
      const d=this.d;
      return this.point(d.valve?'roof':d.recording?'survey':d.track);
    }
    route() {
      const g=this.g,d=this.d;
      if (g.duel||g.job) return {};
      if (d.valve) return {mission:titles[3],objective:'步行去'+this.pads[d.valve-1].name+' · 靠近按 E，勿跑跳',stage:d.valve+' / 3'};
      if (d.recording) return {mission:titles[2],objective:this.surveyHint(),stage:'REC'};
      if (d.track==='night' && d.night<4 && g.story.stage===4) return {mission:titles[0],objective:nightSteps[d.night],stage:'0'+(d.night+1)+' / 04'};
      if (d.track==='letters'&&d.letters<3) return {mission:titles[1],objective:d.letters===2?'去云上花房，把信交给青禾':'去回声书库接回录音',stage:d.letters===2?'02 / 02':'01 / 02'};
      if (d.track==='roof'&&!d.shelf) return {mission:titles[3],objective:'找青禾，试装屋顶花架',stage:'OPEN'};
      if (d.track==='survey'&&!d.song) return {mission:titles[2],objective:'前往东侧高架旁的听轨台',stage:'OPEN'};
      const node=this.point(d.track);
      if (d.track==='echo' || !node) return {};
      return { mission:'城市漫游', objective:'前往'+(node.place||node.name),stage:'OPEN' };
    }
    citizen(a,fallback) {
      const d=this.d;
      if (d.witness && a.seed%3===1) return '街上的事，大家都看见了。做件好事吧，给邻居一个重新信你的理由。';
      if (this.g.signals?.public && a.seed%4===0) return '有了公频，夜里不怕找不到人帮忙了。认准带绿色十字的天线。';
      if (this.g.signals?.union && a.seed%5===1) return '云轨工会接通了新频段。送同样一趟样本，现在能多挣几个信用点。';
      if (d.policy && a.seed%2) return [
        '', '我第一次在孩子醒来前回到家，多亏了夜班车。','今天的生菜好便宜，老板说菜车通了。','那辆头顶长番茄的车，你见过没？我女儿说这是全城最会走路的花园。'
      ][d.policy];
      if (a.seed%5===0) return '我在书库见过一封找不到主人的信。馆员已经为它等了十几年。';
      if (a.seed%7===0) return '东边有个听轨台。夜里偶尔会听到一列不卖票的空车，那是老街的末班车。';
      return fallback;
    }
    hud() {
      const g=this.g,s=g.story,d=this.d;
      const sites=[],entries=[],discoveries=[];
      const point=(node)=>node?{x:node.x,z:node.z}:{};
      const site=(id,type,node,name,detail) => {
        if (!node) return;
        const label=name||node.place||node.name;
        sites.push({id,type,label,name:label,detail:detail||node.description||'',available:true,
          tracked:d.track===id,...point(node)});
      };
      for (const a of this.people) site(a.site,a.site,a);
      site('rail','rail',this.rail);
      site('shop','shop',g.shop,'栗的义体店','可以恢复生命、加装生命和动力模块。完成夜航后，所选班次会改变这里的价格。');
      site('hub','relay',g.nearest('relay'),'附近中继站','完成回声协议后可接单。远离旧街时，空闲状态下可乘环线返回起点。');
      site('shard','cache',g.nearest('cache'),'最近的记忆碎片','靠近紫色晶片按 E，会听到一段旧街录音并获得信用点。');
      const add=(id,title,tag,state,detail)=>{
        const node=state==='done'||state==='locked'?null:this.point(id);
        entries.push({id,title,tag,state,detail,tracked:!!node&&d.track===id,...point(node)});
      };
      const state=(done,active)=>done?'done':active?'active':'available';
      add('echo','回声协议','主线 01',state(s.stage===4,s.stage>0),[
        '旧街居民的录音即将被清除。在出发点找到织雾，替最后一段广播争取一点时间。',
        '沿北行的主街找到锈鸦。许下承诺，或者赢一场对练，都能获得打开记忆井的声纹钥匙。',
        '接入积雨巷的记忆井。带走档案，或者花 45 信用点，连同那段受损的录音一起救回来。',
        '北环广播阵列等你接入。免费归还录音将获得长期补贴；卖给公司则能拿到更高的一次性报酬。',
        s.ending===1?'旧街免费收听自己的声音。每次中继委托额外获得 30 信用点。':'公司买下所有录音，旧街需要付费收听。你收到了 360 信用点。'
      ][s.stage]);
      add('night',titles[0],'主线 02',s.stage<4?'locked':state(d.night===4,d.night>0),s.stage<4?
        '完成回声协议后，去北环站台问问闻笛。夜班人和清晨的鲜蔬，都在等一班停开的车。':[
          '广播阵列往东几步就是北环站台。听闻笛说说两点十七分那班不再售票的车。',
          '沿北环大道东行，再向北进云上花房。找青禾签名，也可以试装屋顶花架，为第三种班次争取机会。',
          '轮机长需要开车的理由。取得 30 点街坊信任、录下列车原声、支付 75 信用点，或者在对练场赢他。',
          '灯汐夜市的阿萍等你决定班次。保留夜班座位或开出鲜蔬专列；装好花架还可同时运客和运菜。',
          routeText[d.policy]+' 北环站台、船坞、花房和夜市之间可以免费搭车。'
        ][d.night]);
      add('letters',titles[1],'支线',state(d.letters>=3,d.letters>0),[
        '去回声书库找杏雨。一封没有地址的语音信被雨水浸过，收件人只留下一个小名。',
        '按天气变化排列录音。先起风，后下雨，等雨停了再挂上风铃。回到馆员身边就能重听。',
        '去云上花房问问青禾，还记不记得母亲寄来的那封信。只有她能决定怎么保存录音。',
        '原件已经交还青禾，书架上只剩一条送达记录。街坊记得你对一封私人信件的尊重。',
        '青禾留下了母亲的声音。风铃被授权用于报时，每收录一段记忆碎片额外获得 10 信用点。'
      ][d.letters]);
      add('survey',titles[2],'采音',state(d.song,d.recording>0),d.song?
        '高架上空车停靠的声音已入库。轮机长可以据此申请试车许可，不需要支付押金。':
        '在东侧高架旁的听轨台等车。镜头朝东，列车停靠的四秒内站稳一秒即可；支持自动定向。');
      add('roof',titles[3],'试验',state(d.shelf,d.valve>0),d.shelf?
        '屋顶花架试装成功。决定末班车班次时，可以把菜放在车顶，让工人们在车厢里安心坐下。':
        '去云上花房找青禾。按根槽、雾塔、花灯的顺序步行试压，靠近按 E，跑跳会让水压消散。');
      add('relay','声波快递','重复委托',s.stage<4?'locked':state(false,!!g.job),g.job?
        '时间越充裕，奖金越高。到目标中继站按 E 交付，或者去其他中继站取消本单。':
        '完成回声协议后，在任意中继站接取邻街急件或跨区专送。余下的每一秒都能兑换奖金。');
      for (let i=0;i<6;i++) {
        const a=i===5?this.rail:this.people[i];
        if (d.visit&(1<<i)) discoveries.push({name:a.place,detail:a.description});
      }
      if (d.song) discoveries.push({name:'02:17 · 空车',detail:'一秒尖细的金属回响，接着是沉默。第三秒，有人轻轻咳嗽了一声。'});
      if (d.letters>=2) discoveries.push({name:'风铃来信',detail:'雨水模糊了收件人，没冲走一句「小禾」。屋顶菜园是她和母亲说好的约定。'});
      if (d.policy) discoveries.push({name:'无日期车票',detail:'车票背面有闻笛的一行小字：愿所有夜班人，都能在太阳升起之前回家。'});
      return {
        ...this.route(),sites,
        journal:{ title:'旧街手记',summary:'找回散落的声音，重接一条停运的夜航线。',entries,discoveries,
          stats:[{label:'发现',value:discoveries.length},{label:'录音',value:s.echoes},{label:'配送',value:s.jobs},
            {label:'对练',value:s.wins},{label:'乘车',value:d.rides}],
          factions:[{name:'街坊信任',value:this.trust},{name:'云轨工会',value:this.union}] }
      };
    }

    // Reuse the actor renderer's instanced materials; no extra draw queues.
    decorate(r,a,bob,lean) {
      if (!a.site || a.lastD>32) return;
      const n=r.neon,b=r.body,c=a.glow,h=1.89+bob;
      if (a.site==='station') {
        r.piece(r.round,0x183451,0,h,lean,.443,.11,.41);
        r.piece(b,0x152b41,0,h-.061,lean+.164,.42,.032,.197,-.1);
        r.piece(n,c,0,h,.206+lean,.088,.062,.023);
        r.piece(b,0xdcb87d,.25,1.09+bob,.19+lean,.14,.17,.046,-.12,0,-.22);
      } else if (a.site==='garden') {
        r.piece(r.round,0xbf976b,0,h-.02,lean,.62,.049,.59);
        r.piece(r.round,0xe1c188,0,h+.015,lean,.365,.125,.349);
        r.piece(n,c,-.16,h+.091,lean+.05,.09,.123,.045,.08,0,.62);
        r.piece(b,0x72864d,0,1.02+bob,.209+lean,.359,.533,.035);
        r.piece(n,c,0,1.14+bob,.235+lean,.084,.075,.015);
      } else if (a.site==='dock') {
        r.piece(r.round,0xd87b28,0,h-.035,lean,.459,.152,.44);
        r.piece(n,c,0,h-.027,lean+.226,.163,.056,.044);
        for (const i of [-1,1]) r.piece(n,c,.147*i,1.222+bob,.216+lean,.053,.333,.026,0,0,.10*i);
      } else if (a.site==='market') {
        r.piece(b,0xe5ad81,0,1.026+bob,lean+.204,.35,.592,.051);
        r.piece(b,0x791f43,0,1.03+bob,lean+.242,.29,.109,.012);
        r.piece(n,c,0,1.156+bob,lean+.242,.08,.08,.025,0,0,.785);
        r.piece(r.round,0x512639,-.108,h,lean,.191,.14,.169);
      } else {
        r.piece(b,0x56388d,0,1.393+bob,lean+.141,.483,.099,.219);
        r.piece(n,c,.143,1.156+bob,lean+.236,.067,.386,.022,0,0,.126);
        for (const i of [-1,1]) r.piece(n,c,.15*i,1.056+bob,lean-.25,.027,.549,.021);
      }
    }
    renderObject(r,o,active) {
      const d=this.d, n=r.neon,b=r.body;
      r.pose(o.x,.025,o.z);
      const y=Math.sin(r.t*3)*.06;
      if (o.type==='pad') {
        const done=d.shelf || d.valve>o.index;
        const color=done?0xe9ffd7:o.color;
        r.piece(r.round,0x153343,0,.056,0,.98,.102,.98);
        r.piece(r.round,0x3e6872,0,.21,0,.427,.31,.427);
        for(let i=0;i<6;i++) {
          const ang=i*Math.PI/3;
          r.piece(n,color,Math.cos(ang)*.39,.126,Math.sin(ang)*.39,.059,.035,.274,0,-ang);
        }
        for(let i=0;i<o.index;i++) {
          const offset=(i-(o.index-1)/2)*.119;
          r.piece(n,color,offset,.55+(active ? .04 : 0)+y,0,.063,.273,.063);
        }
        if (done) {
          r.piece(b,0x549755,0,.62,0,.039,.55,.039);
          for (const i of [-1,1]) r.piece(n,0x8cff8e,.103*i,.833,.012,.215,.063,.112,0,0,i*.51);
        }
        if(active) r.sign(o.x,o.z,1.51+y,0xdcff52,1.2);
        return;
      }
      const live=d.recording>0, c=live&&this.sync?.tram?.stopped?0xdcff52:0xad9fff;
      r.piece(r.round,0x25425d,0,.085,0,.87,.17,.87);
      r.piece(b,0x44647b,0,.74,0,.19,1.27,.179);
      r.piece(b,0x163044,0,1.37,0,.559,.409,.287);
      r.piece(n,c,0,1.61,0,.109,.144,.122);
      for (let i=-2;i<=2;i++) {
        const height=.064+.094*(1+Math.sin(r.t*(live?10:3)+i*1.8));
        r.piece(n,c,i*.089,1.36,.153,.04,height,.021);
      }
      for (const i of [-1,1]) {
        r.piece(b,0x496481,0,1.46,i*.289,.076,.54,.077,.48*i);
        r.piece(n,c,0,1.72,i*.42,.081,.091,.081);
      }
      if (live) {
        r.pose(96,0,-42);
        for (let i=0;i<6;i++) {
          r.piece(n,c,0,1.39+.401*i,0,.054,.18,.06);
          r.piece(n,this.recordTime*6>i?0xdcff52:0x6277a9,0,1.15,.25*(i-2.5),.059,.179,.164);
        }
      }
      r.sign(o.x,o.z,2.26+y,active?0xdcff52:c,1.07);
    }
  }

  window.CityDistricts=CityDistricts;
})();
