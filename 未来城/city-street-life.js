/* NEON//DRIFT | The people between stops.
   Optional, no persistence. Only actors already owned by a streamed street cell
   participate. The game's normal proximity, combat and movement rules come first. */
(() => {
  'use strict';
  const districts=[
    {
      name:'星环中枢',coat:0x376b98,trim:0x81f0ff,parcel:0xffbe72,
      opening:[
        '天还没亮，零点食堂已经把汤熬好了。最早来喝的不是司机，是收夜摊的人。',
        '开档前先敲两下铁勺。摊主说，得让隔壁烤炉知道他没睡过头。'
      ],
      day:[
        '转盘唱片的第一面全是列车进站声。背面呢？是乘客跟站务员道的早安。',
        '那只橙色星环有次停转了。路上每个人都停下来等它，等得整条街像张相片。',
        '回声书库收旧声音，连市场的讨价还价都收。我在那里听见了十年前的自己。'
      ],
      night:[
        '灯汐夜市最晚收摊的，是卖茶的。摊主把最后一壶留给洗灯笼的人。',
        '我每晚替唱片店关灯。等对面食堂也暗下来，星环就像一张悬在半空的唱片。',
        '广播阵列到午夜会低声嗡两下。小孩说，那是城里的机器在打哈欠。'
      ],
      rain:[
        '雨点打在汤锅盖上，比收款机的声音好听。今天有两家摊子把盖子调成了一样的音。',
        '我替夜市修伞。每次下雨，总有人拿把旧伞来换去年的故事。'
      ],
      pair:[
        '他坚持先下班的得等后下班的。结果每天都在这里陪我数车。',
        '我没在等人，我在数第七班车。她刚好也在这儿。'
      ]
    },
    {
      name:'绯月坊',coat:0x9d426a,trim:0xff95be,parcel:0xf2d19f,
      opening:[
        '渔铺才刚开门，隔岸的窗户上已经有两条鱼了。我知道，是豆浆晾好了。',
        '天一亮我就收灯船。纸不能再用了，里面的字还有人记得。'
      ],
      day:[
        '有个画师把路人的伞都画进了壁画。她认颜色不认脸，我那把旧伞倒是上过墙。',
        '灯匠的手总沾着一点金粉。坐过她常坐的长凳，衣服也带着星星。',
        '旧桥没了以后，伞铺把旧桥的名字钉在门上。问路的人比修伞的还多。'
      ],
      night:[
        '那边的码头不卖票了，水巷里倒是还有船。小得只能坐下一张纸条。',
        '电影散场，先走的人会在水边把结尾复述给没买到票的人听。',
        '夜里我把窗往外推一寸。这样对岸就知道，还有人在给他们留灯。'
      ],
      rain:[
        '雨大时撑伞的人就往廊下挤。有人一眼看出我这把，是桥下那家铺子的手艺。',
        '下雨天，水巷那几盏灯像是多生了四个倒影。船灯一动，倒影就散了。'
      ],
      pair:[
        '我们在比谁记得末班渡船到底几点收班。我说，看见那只猫上船才算。',
        '那只猫从来不买票。它在码头等我们两个下班，比时钟还准。'
      ]
    },
    {
      name:'碧湾港',coat:0x247879,trim:0x8afad6,parcel:0xffb794,
      opening:[
        '早班交接只说两句话。风往哪边吹，家里的孩子退烧了没。',
        '码头的早点铺不开灯。蒸笼一揭，整条街就知道它开张了。'
      ],
      day:[
        '货单上最轻的一票是十二串风铃。过秤没声音，一出门就响成一片。',
        '我在仓库叠纸箱，妹妹把废纸箱裁成小船。她开玩笑说她的船队比港口还大。',
        '港里的人用绳结记生日。我的绳子最短，不是年纪小，是总把结解开。'
      ],
      night:[
        '潮声听久了，回到家反而睡不着。床头那台旧风扇，听着倒像码头。',
        '晚班的装卸工把午餐盒换成透明的。夜里一眼就知道谁又带了三份点心。',
        '灯亮了三次不是信号。值班员家的小孩刚学会够到开关。'
      ],
      rain:[
        '海风把伞吹得往上翻，我干脆拿雨披裹住纸箱，自己淋一会儿。',
        '晴天摸到的是盐，雨天摸到的是铁锈。码头栏杆比天气屏还灵。'
      ],
      pair:[
        '我跟他约好一起去吃饭。走着走着，他又开始讲船锚的故事。',
        '她嫌我讲船锚讲太多。我只想说，那是我爸做的最后一件活。'
      ]
    },
    {
      name:'烬光工区',coat:0x965138,trim:0xffb052,parcel:0x83e9fb,
      opening:[
        '昨天夜里修好的灯，白班总以为没亮过。我现在下工前会拍张照。',
        '早班广播只响半段。另一半是接班的人边走边哼出来的。'
      ],
      day:[
        '抛光星台镜片的时候，一点指纹能放得比手还大。师傅说要轻，像哄小孩睡觉。',
        '仓库里有个抽屉装满了旧车票。票背面全是班组午饭的菜谱。',
        '修钟的人家里没有钟。他听换班车过桥，就知道该不该做饭了。'
      ],
      night:[
        '下夜班别急着低头。星台的圆环里能装下一段列车，像一根会发光的秒针。',
        '我负责换掉发暗的字牌。有时候只剩下一个字还亮着，整条街就像一句没写完的诗。',
        '工位旁贴的不是奖状，是三张星图。我们一人认领了一张。'
      ],
      rain:[
        '下雨的夜班，车间铁皮顶吵得很。师傅说只要听见雨，就可以少说两句。',
        '我给镜头做过防潮盒。收工路上倒忘了给自己的午饭盒盖严。'
      ],
      pair:[
        '换班的时候我和他绕这一圈。聊完今天修的那盏灯，才算真的下班。',
        '她能把一块玻璃磨成星星。别跟她说是我夸的。'
      ]
    },
    {
      name:'光栅园',coat:0x6e5797,trim:0xcbb4ff,parcel:0xa7f4a8,
      opening:[
        '育苗灯刚灭，天就亮了。花房里那张排班表，番茄比我看得懂。',
        '种子库每天早上都留一个空盘子。留给没打招呼就发芽的种子。'
      ],
      day:[
        '玻璃房里有棵树，长到第二层就不往上了。现在它只往有人的方向长。',
        '巡园员把掉下来的叶子压进书里。看她的笔记，能闻出一年四季。',
        '这里的花盆有编号，小朋友却给每一盆都起了名字。现在我们也跟着叫。'
      ],
      night:[
        '穹顶灯关掉以后，玻璃会照出整片星空。园丁们都说那才是他们的第二座花园。',
        '夜里我按叶片的影子画地图。第二天再来，小路已经换了方向。',
        '照明组把灯调暗了一格，花房里竟开出一朵白花。现在谁都不舍得再调回去。'
      ],
      rain:[
        '下雨了，喷雾器终于能歇一班。今天的水声是从外面来的。',
        '小时候我问老师雨水能不能种。她递给我一个空杯子，说你试试。'
      ],
      pair:[
        '他给每棵树都起名叫星期一。我问为什么，他说这样每天都有个开始。',
        '她今天叫错了三棵树的名字。没关系，反正它们都叫星期一。'
      ]
    }
  ];
  const eligible=a=>a&&a.role==='local'&&a.axis&&!a.signal&&!a.site&&!a.contract&&!a.exhibit;
  const calm=a=>!a.chase&&!a.down&&!a.panic&&!a.stagger&&!a.swing&&!a.wind;
  const mod=(n,b)=>((n%b)+b)%b;
  const dxz=(a,axis)=>axis==='x'?a.homeZ:a.homeX;

  function profile(game,a,k) {
    const ward=game.world.districtAt?.(a.homeX,a.homeZ);
    let district=districts[0];
    for(let i=1;i<districts.length;i++)if(ward===districts[i].name){district=districts[i];break;}
    const axis=a.axis,cross=axis==='x'?'z':'x',side=k<2?1:-1;
    // Reuse the original 96 m lanes. Turns stay away from the central 10 m
    // crossing, keeping the relay and fixed interview points free.
    const near=12+(a.seed%5),far=37+((a.seed>>>5)%6);
    const lane=dxz(a,axis);
    let hint='';
    if(k===3 && Math.abs(a.center+192)<1 && Math.abs(lane-96)<9)
      hint='看那块带圆环的路牌。箭头朝东，门里就是天幕星台。沿地上的刻度能找到望远镜。';
    if(k===1 && Math.abs(a.center)<1 && Math.abs(lane+192)<9)
      hint='带纸船的路牌指向流光水巷。进门走到栈桥正中，再朝北走几步就能读灯笺。';
    if(k===0 && Math.abs(a.center+192)<1 && Math.abs(lane)<9)
      hint='看壁画的话，沿街往西，到路口再朝南走。纸船灯牌的箭头指向流光水巷。';
    return {a,k,axis,cross,lane,side,district,hint,pair:null,near,far,
      outward:!!(a.seed&4),until:0,stopped:false,job:(a.seed>>>8)%3};
  }
  function together(first,second) {
    const road=Math.round(first.lane/96)*96;
    first.lane=road-6.93;second.lane=road-8.34;
    const pair={first,second,wait:false,until:0,outward:false,
      near:first.a.center-15-first.a.seed%4,far:first.a.center-36-second.a.seed%5};
    first.pair=second.pair=pair;
    return pair;
  }

  class CityStreetLife {
    constructor(game) {
      this.g=game;
      this.population=null;
      this.profile=new WeakMap();
      this.walkers=[];
      this.pairs=[];
      this.gates=[];
      const places=game.world.places||window.CityWorld?.places||[];
      for(let j=0;j<places.length;j++){
        const p=places[j];
        const star=p.id==='observatory';
        if(!star&&p.id!=='canal')continue;
        // Both real entrances have a 4.41m half-width and face west. Clamp the
        // signboard to the far jamb so it remains readable along the approach.
        this.gates.push({star,x:p.x-15.33,z:p.z+(star?-4.41:4.41)});
      }
      this.time=0;this.hour=19.75;this.wet=0;
    }
    index() {
      const cells=this.g.cells;
      this.population=cells;
      this.walkers.length=this.pairs.length=0;
      if(!cells)return;
      // The five citizens and one guard are the existing procedural roster.
      // Weak keys avoid retaining a district's actors after its 3×3 window moves.
      for(const cell of cells.values()) {
        const group=cell.people;
        if(!group)continue;
        for(let k=0;k<group.length;k++){
          const a=group[k];
          if(!eligible(a))continue;
          let m=this.profile.get(a);
          if(!m){m=profile(this.g,a,k);this.profile.set(a,m);}
          this.walkers.push(m);
        }
        const left=this.profile.get(group[2]),right=this.profile.get(group[4]);
        if(left&&right&&left.axis==='x'&&right.axis==='x'){
          const pair=left.pair||together(left,right);
          this.pairs.push(pair);
        }
      }
    }
    begin() {
      if(this.population!==this.g.cells)this.index();
      this.time=this.g.time;
      this.hour=mod(19.75+this.time/36,24);
      this.night=this.hour>=18||this.hour<5;
      this.shift=(this.hour>=5&&this.hour<8)||(this.hour>=16&&this.hour<19);
      this.wet=this.g.world.weather?.rain||0;
      for(let i=0;i<this.pairs.length;i++){
        const p=this.pairs[i],a=p.first.a,b=p.second.a;
        if(!calm(a)||!calm(b)||a===this.g.duel||b===this.g.duel)continue;
        const x=p.outward?p.far:p.near;
        if(Math.abs(a.x-x)>.11||Math.abs(b.x-x)>.11||
           Math.abs(a.z-p.first.lane)>.11||Math.abs(b.z-p.second.lane)>.11) {
          p.wait=false;continue;
        }
        if(!p.wait){
          p.wait=true;
          p.until=this.time+(this.shift?1.4:this.night?6.8:4.6)+(a.seed%3);
        }else if(this.time>=p.until) {
          p.wait=false;p.outward=!p.outward;
        }
      }
    }
    step(a,dt) {
      const m=this.profile.get(a);
      // Never move an authored character, a guard or anyone who is talking,
      // in a duel, recovering from a hit, running away or reacting to the player.
      if(!m||!eligible(a)||!calm(a)||a===this.g.duel||a.hold||a.lastD<2.95||a.lastD>105)return false;
      if(Math.abs(a[m.cross]-m.lane)>2.65)return false;
      const pair=m.pair;
      let to,speed;
      if(pair){
        to=pair.outward?pair.far:pair.near;
        const buddy=pair.first===m?pair.second.a:pair.first.a;
        if(pair.wait&&calm(buddy)&&buddy!==this.g.duel){
          a.yaw=Math.atan2(buddy.x-a.x,buddy.z-a.z);
          return true;
        }
        speed=this.shift?1.54:this.wet>.26?1.39:this.night?1.06:1.22;
      }else{
        if(m.stopped&&this.time<m.until){
          // Face the shopfronts, not the curb, while waiting for the next shift.
          a.yaw=m.axis==='x'?m.side>0?0:Math.PI:m.side*Math.PI/2;
          return true;
        }
        m.stopped=false;
        to=a.center+m.side*(m.outward?m.far:m.near);
        if(Math.abs(a[m.axis]-to)<.11&&Math.abs(a[m.cross]-m.lane)<.12){
          m.outward=!m.outward;m.stopped=true;
          m.until=this.time+(this.shift ? .68:this.night?4.23:2.25)+(a.seed%5)*.47;
          return true;
        }
        speed=(this.shift?1.53:this.night?1.04:1.19)+(a.seed%9)*.037+(this.wet>.26 ? .14:0);
      }
      const dx=(m.axis==='x'?to:m.lane)-a.x,dz=(m.axis==='x'?m.lane:to)-a.z;
      this.g.move(a,dx,dz,dt*speed,dt);
      return true;
    }
    line(a) {
      const m=this.profile.get(a);
      if(!m||!eligible(a)||!calm(a)||a===this.g.duel)return '';
      if(m.hint)return m.hint;
      const d=m.district;
      if(m.pair?.wait&&calm(m.pair.first.a)&&calm(m.pair.second.a))
        return d.pair[m.pair.first===m?0:1];
      const pool=this.wet>.26?d.rain:this.night?d.night:this.hour<9?d.opening:d.day;
      return pool[(a.seed>>>6)%pool.length];
    }

    draw(r) {
      const player=this.g.p,fx=this.g.world.effects;
      const far=fx?.quality==='low'?22:32,still=!!fx?.reducedEffects;
      const body=r.body,round=r.round,lamp=r.neon;
      // Reserve room for the terminals drawn by the host after this call.
      const bodyLimit=body.instanceMatrix.count-150,roundLimit=round.instanceMatrix.count-90;
      const lampLimit=lamp.instanceMatrix.count-180;
      for(let i=0;i<this.walkers.length;i++){
        const m=this.walkers[i],a=m.a;
        if(a.lastD>far||!calm(a)||a===this.g.duel||!eligible(a))continue;
        if(body.count>bodyLimit||round.count>roundLimit||lamp.count>lampLimit)break;
        const ward=m.district,coat=ward.coat,trim=ward.trim;
        const rain=this.wet>.16+(a.seed%9)*.039;
        const bob=still?0:Math.abs(Math.sin(a.phase)*a.stride)*.038;
        r.pose(a.x,.025,a.z,a.yaw,a.height);
        if(rain&&a.lastD>1.48) {
          // A stepped, ten-sided umbrella. The light edge and ferrule keep
          // its outline legible without alpha overdraw or any extra draw call.
          r.piece(body,0x8d9fb8,.301,1.67+bob,.098,.047,1.53,.047);
          r.piece(round,coat,.049,2.34+bob,.02,1.29,.122,1.29);
          r.piece(round,coat,.049,2.435+bob,.02,.93,.125,.93);
          r.piece(round,coat,.049,2.512+bob,.02,.49,.081,.49);
          r.piece(lamp,trim,.049,2.565+bob,.02,.091,.109,.091);
          if(a.lastD<21)for(let k=0;k<10;k++){
            const s=k*Math.PI*.2;
            r.piece(lamp,trim,.049+Math.cos(s)*.621,2.29+bob,.02+Math.sin(s)*.621,.046,.051,.41,0,-s,0);
          }
        }else if(m.k===3||m.job===0) {
          // Strapped mailbag with an individually visible reflective seam.
          r.piece(body,coat,.214,1.07+bob,-.161,.27,.43,.29,0,.15,-.14);
          r.piece(lamp,trim,.246,1.14+bob,-.282,.225,.058,.071,0,.15,-.14);
          r.piece(body,coat,.003,1.27+bob,.171,.52,.061,.044,0,0,-.58);
        }else if(m.job===1){
          // Insulated cup, with a cream lid.
          r.piece(round,ward.parcel,.31,.726+bob,.185,.156,.267,.156);
          r.piece(round,0xf9f0d2,.31,.874+bob,.185,.181,.065,.181);
          r.piece(lamp,trim,.31,.704+bob,.264,.09,.044,.024);
        }else{
          r.piece(body,ward.parcel,-.344,.571+bob,.087,.18,.39,.46);
          r.piece(body,coat,-.344,.812+bob,.043,.078,.17,.14);
          r.piece(lamp,trim,-.344,.538+bob,.326,.147,.056,.019);
        }
      }
      for(let j=0;j<this.gates.length;j++) {
        const sign=this.gates[j],dx=sign.x-player.x,dz=sign.z-player.z;
        if(dx*dx+dz*dz>76*76||body.count>bodyLimit||lamp.count>lampLimit)continue;
        this.sign(r,sign);
      }
    }
    sign(r,gate) {
      const body=r.body,neon=r.neon,metal=0x415d73,ink=0x102037;
      const color=gate.star?0xffc179:0x7affd5;
      // Real jamb-mounted plates, top edge below the lamps, >3m road clearance.
      // Arrowheads point east in world space on BOTH sides of the same plate.
      r.pose(gate.x-3.72,3.87,gate.z);
      r.piece(body,metal,1.88,.67,0,3.95,.16,.13);
      r.piece(body,metal,2.97,.41,0,1.28,.11,.13,0,0,.46);
      r.piece(body,ink,0,0,0,2.88,1.27,.14);
      r.piece(neon,color,0,-.604,0,2.88,.052,.17);
      r.piece(neon,0xf7fff0,.484,0,0,1.18,.126,.18);
      for(let s=-1;s<=1;s+=2)
        r.piece(neon,0xf7fff0,.89,s*.187,0,.61,.133,.182,0,0,-s*.699);
      if(gate.star) {
        for(let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          r.piece(neon,color,-.8+.37*Math.cos(a),.37*Math.sin(a),0,.35,.081,.183,0,0,a+Math.PI/2);
        }
        r.piece(neon,color,-.8,0,0,.181,.181,.185,0,0,Math.PI/4);
      }else{
        r.piece(neon,color,-.782,-.27,0,.63,.137,.183);
        for(let s=-1;s<=1;s+=2)
          r.piece(neon,color,-.782+s*.326,-.162,0,.367,.136,.183,0,0,s*.69);
        r.piece(neon,color,-.812,.181,0,.088,.532,.184);
        r.piece(neon,color,-.973,.155,0,.47,.083,.184,0,0,.899);
        r.piece(neon,color,-.966,.037,0,.35,.093,.184);
      }
    }
  }
  window.CityStreetLife=CityStreetLife;
})();

