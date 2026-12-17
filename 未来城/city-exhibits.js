/* NEON//DRIFT | Two walk-in exhibits. No global key listeners or private storage:
   all choices, pauses and persistence use the game's existing modal/save flow. */
(() => {
  'use strict';
  const stars=[
    {name:'雁桥座',motif:'桥',tint:'#ffc374',phase:1,
      shape:[[-53,19],[-32,-9],[-6,-25],[20,-14],[47,12]],
      caption:'桥面少的那盏灯，原来被修桥人留给了迁徙的雁。'},
    {name:'归帆座',motif:'帆',tint:'#7de5fa',phase:5,
      shape:[[-46,13],[-6,-32],[-2,10],[34,9],[13,29],[-26,27],[-46,13]],
      caption:'船工不用钟。帆尖碰到星台的外圈，就轮到最后一班渡船。'},
    {name:'双鱼灯座',motif:'灯',tint:'#ffa098',phase:9,
      shape:[[-51,-18],[-13,10],[-38,23],[-51,-18],[38,17],[16,-11],[48,-23],[38,17]],
      caption:'两条鱼从相反的岸边出发，每晚在同一颗星上交换灯火。'}
  ];
  const tales=[
    {name:'桥洞下的雨',cue:'听檐下第三声',image:'旧桥',
      memory:'拆桥前一夜，伞匠把最后一块棚布留在桥洞。雨落在棚布上，听起来像从前桥上跑过的孩子。',
      sentence:'桥还在。你听，雨一落下来，就有人跑过。',mark:'三声雨'},
    {name:'末班渡船',cue:'看船头的灯',image:'渡船',
      memory:'那晚再没人买票，渡船却多开了一趟。船长说，岸上有只猫还没听到收工的汽笛。',
      sentence:'回家的船会等。哪怕那一岸只有一只猫。',mark:'一声笛'},
    {name:'隔岸早餐',cue:'找窗边的鱼',image:'小窗',
      memory:'卖豆浆的阿婆每天在窗玻璃上画两条鱼。隔岸的老伴看见，就知道今天的第一碗已经晾好了。',
      sentence:'窗上有两条鱼。第一碗留给你，不烫了。',mark:'两尾鱼'}
  ];
  const recipients=['写给当年的住客','写给明天的过客','写给今晚的自己'];
  const echoes=['到了新家，愿你还记得这条巷子。','以后路过，也替我朝水面挥个手。','慢慢走吧，不必把所有路赶在今天。'];
  const stances=['留在廊下','随船漂远'];
  const platePay=18, notePay=32;
  const mod=(v,n)=>((v%n)+n)%n;
  const valid=(value,max)=>Number.isInteger(value)&&value>=0&&value<=max;
  const stamp=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const deg=n=>String(n).padStart(3,'0')+'°';
  const night=m=>m<360||m>=1080;
  const source=p=>(p.replay?'昨夜回放 ':'实景 ')+stamp(p.minute);
  const option=(label,action)=>({label,action});
  const leave=()=>option('收起展册',()=>{});
  const readMinute=g=>{
    const h=g.api.motion?.()?.hours;
    return Math.floor(mod(Number.isFinite(h)?h:19.75+(g.world?.time||0)/36,24)*60);
  };
  // Fictional constellations projected from the game's local night, quantised
  // on two setting circles. A selected exposure freezes both coordinates.
  function project(i,minute) {
    const az=mod(Math.floor(minute/120)+stars[i].phase,12);
    const alt=3+Math.round(2*Math.sin((minute/1440+stars[i].phase/12)*Math.PI*2));
    return {az,alt};
  }
  function plate(i,minute,replay) {
    const target=project(i,minute);
    return {minute,replay,az:mod(target.az+[-2,3,-4][i],12),
      alt:target.alt>3?target.alt-2:target.alt+2,stage:0};
  }
  function checkPlate(raw,i) {
    if(!raw||!valid(raw.minute,1439)||!night(raw.minute)||typeof raw.replay!=='boolean'||
       !valid(raw.az,11)||!valid(raw.alt,5)||!raw.alt||!valid(raw.stage,2))return null;
    const {minute,replay,az,alt,stage}=raw,target=project(i,minute);
    if((stage>0&&az!==target.az)||(stage===2&&alt!==target.alt))return null;
    return {minute,replay,az,alt,stage};
  }
  function measure(i,p) {
    const target=project(i,p.minute),east=mod(target.az-p.az+6,12)-6,up=target.alt-p.alt;
    const elevation=p.stage===1,steps=elevation?up:east;
    const direction=elevation?(steps>0?'抬高':'压低'):(steps>0?'右转':'左转');
    return {target,east,up,elevation,steps,
      hint:steps?'建议'+direction+Math.abs(steps)+'格。':'已对准，按 3 '+(elevation?'曝光。':'锁定。')};
  }

  // A self-contained illustration per open page. Its host removes it on close;
  // SMIL animates only the unlatched view and is never needed to make a choice.
  const NS='http://www.w3.org/2000/svg';
  function el(parent,type,attrs={},text) {
    const node=parent.ownerDocument.createElementNS(NS,type);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
    if(text!==undefined)node.textContent=text;
    parent.appendChild(node);return node;
  }
  const pale='#e7f5fb',blue='#86c9f8',jade='#71f3d7',gold='#ffcd75';
  function canvas(host,description) {
    const svg=el(host,'svg',{viewBox:'0 0 640 152',role:'img','aria-label':description,
      preserveAspectRatio:'xMidYMid meet',style:'width:100%;height:auto;max-height:min(22vh,164px);display:block'});
    const rect=(x,y,w,h,fill,extra={})=>el(svg,'rect',{x,y,width:w,height:h,fill,...extra});
    const dot=(x,y,r,fill,extra={})=>el(svg,'circle',{cx:x,cy:y,r,fill,...extra});
    const stroke=(d,col,w=1,extra={})=>el(svg,'path',{d,stroke:col,'stroke-width':w,fill:'none',...extra});
    const label=(x,y,text,fill=pale,size=15,anchor='start')=>el(svg,'text',{
      x,y,fill,'text-anchor':anchor,'font-size':size,
      'font-family':'Consolas, Microsoft YaHei, sans-serif','font-weight':'600'
    },text);
    rect(0,0,640,152,'#061325',{rx:8});
    for(let j=0;j<7;j++)rect(0,j*22,640,21,'#375081',{opacity:.16-j*.015});
    for(let j=1;j<43;j++){
      const x=(j*j*83+17)%626+7,y=(j*67)%90+5;
      dot(x,y,j%5 ? .65 : 1.24,pale,{opacity:j%3 ? .34 : .69});
    }
    return {svg,rect,dot,stroke,label};
  }
  function constellation(parent,i,x,y,scale=1,tilt=0,drift=false) {
    const item=stars[i];
    const pivot=el(parent,'g',{transform:'translate('+x+' '+y+') scale('+scale+') rotate('+tilt+')'});
    const band=el(pivot,'g');
    if(drift)el(band,'animateTransform',{attributeName:'transform',type:'rotate',
      values:'-5;8;-5',dur:(18+i*4)+'s',repeatCount:'indefinite'});
    el(band,'polyline',{points:item.shape.map(p=>p.join(',')).join(' '),stroke:item.tint,
      'stroke-width':1.6,fill:'none','stroke-linejoin':'round'});
    const seen=new Set();
    item.shape.forEach(([cx,cy],j)=>{
      const key=cx+','+cy;if(seen.has(key))return;seen.add(key);
      el(band,'circle',{cx,cy,r:j===2?8:6,fill:item.tint,opacity:.21});
      el(band,'circle',{cx,cy,r:j===2?3.7:2.5,fill:pale});
    });
  }
  function chart(host,index,p,reduced,clock) {
    const intro=index===null;
    const reading=intro?'星图目录，雁桥、归帆与双鱼灯。':stars[index].name+' · '+source(p);
    const {svg,rect,dot,stroke,label}=canvas(host,reading);
    if(intro) {
      for(let i=0;i<3;i++){
        const x=110+210*i,tilt=(clock/1440*360+stars[i].phase*30)%360;
        if(i!==2)rect(x+103,18,1,116,'#244465');
        el(svg,'ellipse',{cx:x,cy:61,rx:85,ry:35,stroke:'#32577a',fill:'none',
          transform:'rotate(-12 '+x+' 61)'});
        constellation(svg,i,x,61,1.1,Math.cos(tilt*Math.PI/180)*18,!reduced);
        label(x,131,'0'+(i+1)+'   '+stars[i].name,stars[i].tint,17,'middle');
      }
      return;
    }
    const {target,east,up}=measure(index,p), done=p.stage===2;
    const color=stars[index].tint;
    for(const r of [25,46,67])dot(146,76,r,'none',{stroke:'#39628c','stroke-width':1.2});
    for(let j=0;j<24;j++){
      const a=j*Math.PI/12;
      dot(146+64*Math.cos(a),76+64*Math.sin(a),j%6===0?2.3:1.1,blue);
    }
    stroke('M22 76H270 M146 4V148',blue,.9,{'stroke-dasharray':'4 6'});
    const dx=Math.max(-93,Math.min(93,23*east)),dy=-11*up;
    constellation(svg,index,146+dx,76+dy,.71);
    dot(146,76,10,'none',{stroke:done?jade:gold,'stroke-width':2});
    rect(295,18,1,116,'#345073');
    label(320,33,done?'底片已收录':p.stage?'02   /   调仰角':'01   /   转方位',color,18);
    label(320,67,'目标   '+deg(target.az*30)+'   /   '+deg(target.alt*15),pale,19);
    label(320,99,'镜筒   '+deg(p.az*30)+'   /   '+deg(p.alt*15),done?jade:gold,19);
    label(320,128,source(p)+'   ·   '+stars[index].name,blue,14);
  }

  function gallery(host,i,path,seal,reduced) {
    const text=i===null?'旧港的桥、渡船与小窗。':tales[i].image+' · '+tales[i].mark;
    const {svg,rect,dot,stroke,label}=canvas(host,text);
    const deck=i??1;
    const hue=stars[deck].tint;
    for(let j=0;j<6;j++)rect(0,90+10*j,640,10,['#295272','#274967','#1e405e','#1a3754','#18344e','#132b48'][j]);
    dot(190,48,31,'#ffcf8b');
    for(let j=0;j<19;j++){
      const w=10+(j*13)%10,h=10+(j*11)%37;
      rect(5+j*17,91-h,w,h,'#13243a');
      rect(8+j*17,95-h,w-7,3,hue);
    }
    if(i===0||i===null){
      stroke('M4 94 Q75 14 141 94 M139 94 Q209 14 283 94','#12263c',14);
      stroke('M4 94 Q75 14 141 94 M139 94 Q209 14 283 94',gold,2);
    }
    if(i===2) {
      rect(54,19,76,73,'#193953');
      for(const x of [62,95])for(const y of [26,58])rect(x,y,27,27,'#ffd791');
      for(const x of [64,98])stroke('M'+x+' 70 q13 -11 21 0 q-8 11 -21 0',jade,2);
    }
    for(let j=1;j<=31;j++){
      const x=(j*j*43)%276,y=96+(j*13)%50;
      rect(x,y,6+9*(j%3),1.4,j%3?'#679abb':hue,{opacity:.76});
    }
    const sail=el(svg,'g',{transform:'translate(105 96)'});
    if(!reduced)el(sail,'animateTransform',{attributeName:'transform',type:'translate',
      values:'105 96;115 98;105 96',dur:'11s',repeatCount:'indefinite'});
    el(sail,'path',{d:'M-48 -7 L47 -7 L29 8 L-30 8 Z',fill:'#041424',stroke:hue});
    el(sail,'path',{d:'M-16 -9 L-16 -46 L18 -9 Z M-21 -14 L-21 -33 L-39 -14 Z',fill:pale});
    const lampX=path===1?125:262,lampY=path===1?70:45;
    if(path!==1)stroke('M262 0 V35',gold,2);
    dot(lampX,lampY,26,hue,{opacity:.18});
    rect(lampX-11,lampY-14,22,28,hue,{rx:7});
    for(const dy of [-14,0,14])rect(lampX-10,lampY+dy,20,2,'#ffecc1');
    rect(307,10,323,132,'#0b1c2e',{rx:7});
    label(328,38,i===null?'旧港留声室':tales[i].name,hue,21);
    label(328,68,i===null?'旧桥   /   渡船   /   小窗':tales[i].mark+'   /   '+tales[i].image,pale,16);
    label(328,97,path===null?'灯笺未封':stances[path],gold,17);
    label(328,125,seal?'星图落款   ·   归航印':'TIDELIGHT    /    OLD  PORT',jade,14);
    if(seal)constellation(svg,deck,558,49,.62);
  }

  class CityExhibits {
    constructor(game,{station},raw) {
      this.g=game;
      const d=raw&&raw.v===1?raw:{};
      this.plates=stars.map((s,i)=>checkPlate(d.plates?.[i],i));
      this.heard=valid(d.heard,7)?d.heard:0;
      const n=d.note;
      this.note=n&&valid(n.i,2)&&valid(n.to,2)&&valid(n.path,1)?
        {i:n.i,to:n.to,path:n.path}:null;
      if(this.note)this.heard|=1<<this.note.i;
      this.objects=[
        Object.assign(station('exhibit','星潮望远镜',127,-217,'exhibit:stars'),{exhibit:'observatory'}),
        Object.assign(station('exhibit','归流灯笺',-167,20,'exhibit:canal'),{exhibit:'canal'})
      ];
      this.page=0;
    }
    get count(){return this.plates.filter(p=>p?.stage===2).length;}
    get seal(){return !!this.note&&this.count===3;}
    get reduced(){return !!this.g.world?.effects?.reducedEffects;}
    save() {
      if(!this.heard&&!this.note&&!this.plates.some(Boolean))return undefined;
      return {v:1,plates:this.plates.map(p=>p&&{...p}),heard:this.heard,note:this.note&&{...this.note}};
    }
    show(name,line,choices,art,sound='talk') {
      const token=++this.page;
      const safe=choices.map(c=>option(c.label,()=>{
        if(token!==this.page || (this.g.exhibits&&this.g.exhibits!==this))return;
        ++this.page;
        c.action?.();
      }));
      this.g.api.sound(sound);
      this.g.api.dialog({name,line,choices:safe,exhibitArt:art});
      return true;
    }
    commit(credits=0,rep=0) {
      if(credits)this.g.p.credits+=credits;
      if(rep)this.g.story.rep+=rep;
      this.g.api.save();
    }
    interact(o) {
      if(o===this.objects[0])return this.sky();
      if(o===this.objects[1])return this.harbour();
      return false;
    }
    sky() {
      const m=readMinute(this.g),live=night(m);
      const menu=stars.map((s,i)=>{
        const p=this.plates[i];
        const status=p?.stage===2?'查看底片':p?'继续对焦':'开始观测';
        return option(s.name+'  ·  '+status,()=>this.openPlate(i));
      });
      menu.push(option('怎样使用这台望远镜？',()=>this.guide()));
      return this.show('星潮望远镜  /  '+this.count+'·3',
        stamp(m)+(live?' 夜空实景。位置随城内时钟变化。':' 日间模式。用昨夜底片回放，无需等天黑。')+
        ' 选定后星图冻结，按数字键或点选；每张首次曝光 +18 CR。',
        menu,host=>chart(host,null,null,this.reduced,live?m:1260));
    }
    guide() {
      return this.show('星台使用手册',
        '先转方位，再调仰角。1、2 调整，3 确认，4 可辅助对焦。文字读数和镜内星图等效。'+
        '每次调节都会保存，随时按 Esc 退出。\n18:00 至 06:00 可采集实景。集齐三张底片并在水巷封笺，可获得归航印。',
        [option('返回星图',()=>this.sky()),leave()],host=>chart(host,null,null,this.reduced,readMinute(this.g)));
    }
    openPlate(i) {
      let p=this.plates[i];
      if(p?.stage===2)return this.album(i);
      if(!p) {
        const m=readMinute(this.g),replay=!night(m);
        p=this.plates[i]=plate(i,replay?1260+i*45:m,replay);
        this.commit();
      }
      return this.aim(i);
    }
    aim(i,msg='') {
      const p=this.plates[i];
      if(!p||p.stage===2)return this.sky();
      const {target,elevation,hint,steps}=measure(i,p);
      const axis=elevation?'仰角':'方位';
      const key=elevation?'alt':'az',interval=elevation?15:30;
      const move=d=>{
        const k=p[key]+d;
        if(elevation&&(k<1||k>5))return this.aim(i,'已到镜架限位。');
        p[key]=elevation?k:mod(k,12);
        this.commit();return this.aim(i);
      };
      const assist=()=>{
        p[key]=target[key];this.commit();return this.aim(i,'辅助已就位。');
      };
      const confirm=()=>{
        if(steps)return this.aim(i,'还差一点。');
        if(!elevation){p.stage=1;this.commit();return this.aim(i,'方位已锁定。');}
        if(p.stage===1){
          p.stage=2;
          this.commit(platePay,5);
        }
        return this.album(i,true);
      };
      return this.show(stars[i].name+'  /  '+source(p),
        (elevation?'02':'01')+' · '+axis+'：目标 '+deg(target[key]*interval)+'，镜筒 '+deg(p[key]*interval)+'。'+msg+hint+
        '\n星图已冻结，退出后可继续。',
        [option(elevation?'压低 15°':'左转 30°',()=>move(-1)),
         option(elevation?'抬高 15°':'右转 30°',()=>move(1)),
         option(elevation?'曝光并收藏':'锁定方位',confirm),option('辅助对准当前轴',assist)],
        host=>chart(host,i,p,this.reduced),'scan');
    }
    album(i,fresh=false) {
      const p=this.plates[i];
      const bonus=fresh?'曝光完成 · +18 CR，+5 声望。\n':'';
      const link=this.seal?' 归航印已落在水巷灯笺上。':this.count===3?' 到流光水巷封一张灯笺，可取得归航印。':'';
      return this.show('底片 0'+(i+1)+'  /  '+stars[i].name,
        bonus+source(p)+'，方位 '+deg(p.az*30)+'、仰角 '+deg(p.alt*15)+'。'+stars[i].caption+link,
        [option('返回星图',()=>this.sky()),leave()],host=>chart(host,i,p,this.reduced),fresh?'complete':'talk');
    }

    harbour() {
      const options=tales.map((s,i)=>option(((this.heard>>i)&1?'重听  ·  ':'翻开  ·  ')+s.name,()=>this.listen(i)));
      options.push(this.note?option('查看封存的灯笺',()=>this.reread()):leave());
      const line=this.note?'你的灯笺已'+stances[this.note.path]+'。三段旧事仍可重听。':
        '看过岸边的壁画了吗？每幅图里，都有一件没带走的东西。选一段旧事，写下寄语。封笺前可以反悔。';
      return this.show('归流灯笺  /  旧港留声室',line,options,
        host=>gallery(host,this.note?.i??null,this.note?.path??null,this.seal,this.reduced));
    }
    listen(i) {
      if(!(this.heard&(1<<i))){this.heard|=1<<i;this.commit();}
      const t=tales[i],back=option('再听别的旧事',()=>this.harbour());
      return this.show(t.name,t.memory+'\n「'+t.sentence+'」',
        [this.note?option('读已封存的灯笺',()=>this.reread()):option('用这段话写灯笺',()=>this.write(i)),back,leave()],
        host=>gallery(host,i,null,false,this.reduced));
    }
    write(i) {
      if(this.note)return this.reread();
      return this.show('灯笺  /  选一位读者','「'+tales[i].sentence+'」\n你想把这张灯笺留给谁？',
        [...recipients.map((to,j)=>option(to,()=>this.launch(i,j))),option('换一段旧事',()=>this.harbour())],
        host=>gallery(host,i,null,false,this.reduced));
    }
    launch(i,to) {
      if(this.note)return this.reread();
      return this.show('灯笺  /  '+recipients[to],
        this.letter(i,to)+'\n廊下能让路人读到；随船漂远，只有你能在手账里重读。',
        [...stances.map((path,j)=>option('预览 · '+path,()=>this.preview(i,to,j))),
         option('重新选读者',()=>this.write(i)),option('先不封笺',()=>this.harbour())],
        host=>gallery(host,i,null,false,this.reduced));
    }
    letter(i,to) {return tales[i].sentence+echoes[to];}
    preview(i,to,path) {
      if(this.note)return this.reread();
      const seal=()=>{
        if(this.note)return this.reread();
        this.heard|=1<<i;
        this.note={i,to,path};
        this.commit(notePay,8);
        return this.reread(true);
      };
      return this.show('封笺前  /  '+stances[path],
        recipients[to]+'：'+this.letter(i,to)+'\n归宿只在游戏内生效，确认后不可改写。',
        [option('确认 · '+stances[path],seal),option('另选归宿',()=>this.launch(i,to)),
         option('改写寄语',()=>this.write(i)),leave()],
        host=>gallery(host,i,path,this.count===3,this.reduced));
    }
    get reply() {
      const n=this.note;
      if(!n)return '';
      return n.path===0?
        ['不久，桥洞口多了一把供路人借用的伞。','渡口的墙上，有人画了一只赶船的猫。','清晨，窗下有人放了两只并排的茶碗。'][n.i]:
        ['船纸打湿，字迹化成了三圈涟漪。','灯船拐进暗渠时，你听见了一声汽笛。','灯火照亮水下，两尾鱼跟着它游走。'][n.i];
    }
    reread(fresh=false) {
      if(!this.note)return this.harbour();
      const {i,to,path}=this.note;
      const bonus=fresh?'已封笺 · +32 CR，+8 声望。':'';
      const stamp=this.seal?'归航印已收录。':'集齐星台三张底片可盖归航印。';
      return this.show('灯笺  /  '+stances[path],
        bonus+this.reply+'\n'+recipients[to]+'：'+this.letter(i,to)+' '+stamp,
        [option('返回留声室',()=>this.harbour()),leave()],
        host=>gallery(host,i,path,this.seal,this.reduced),fresh?'complete':'talk');
    }

    appendHUD(hud) {
      const n=this.note,got=this.count,seal=this.seal;
      const journal=hud.journal;
      const places=['天幕星台','流光水巷'];
      const details=[
        '在西侧镜环下向东走，到刻度线旁按 E。'+got+'/3 张底片；白天有昨夜回放。',
        n?'灯笺已'+stances[n.path]+'。'+this.reply:'穿过中央栈桥，向北到灯架旁按 E，听旧港故事。'
      ];
      this.objects.forEach((o,k)=>{
        if(hud.sites&&!hud.sites.some(s=>s.id===o.exhibit))hud.sites.push({
          id:o.exhibit,name:places[k],label:places[k],type:o.exhibit,x:o.x,z:o.z,
          readonly:true,detail:details[k]
        });
        if(hud.mapPoints&&Math.hypot(o.x-this.g.p.x,o.z-this.g.p.z)<86)
          hud.mapPoints.push({x:o.x,z:o.z,type:'cache',label:o.name});
      });
      if(journal?.discoveries) {
        this.plates.forEach((p,i)=>{
          if(p?.stage===2)journal.discoveries.push({name:'底片 · '+stars[i].name,
            detail:source(p)+' · '+deg(p.az*30)+' / '+deg(p.alt*15)+'\n'+stars[i].caption});
        });
        if(n)journal.discoveries.push({name:'灯笺 · '+stances[n.path],
          detail:recipients[n.to]+'：'+this.letter(n.i,n.to)+'\n'+this.reply});
        if(seal)journal.discoveries.push({name:'归航印 · 星河入港',
          detail:'把三张底片按次序叠好，雁桥连着归帆，两条鱼游进船灯。灯笺的背面多出一行字：沿桥走，今晚的渡船会等你。'});
        const counter=journal.stats?.find(s=>s.label==='发现');
        if(counter)counter.value=journal.discoveries.length;
      }
      hud.activities=(hud.activities||0)+got+Number(!!n);
      hud.exhibits={plates:got,heard:this.heard,note:n&&{...n},seal,
        sky:{x:this.objects[0].x,z:this.objects[0].z},gallery:{x:this.objects[1].x,z:this.objects[1].z}};
      return hud;
    }

    // Reuse the four game renderer batches. Completed plates turn into a
    // miniature constellation, while the final choice leaves a lamp or a boat.
    renderObject(r,o) {
      const close=Math.hypot(o.x-this.g.p.x,o.z-this.g.p.z)<39;
      const astro=o.exhibit==='observatory';
      const ink=0x1d324a,metal=0x63829b,amber=0xffbf6a,mint=0x6af7d6,paper=0xffebcb;
      const t=this.reduced?0:r.t;
      const knee=.018*Math.sin(t*1.5);
      r.pose(o.x,.014,o.z,astro?-Math.PI/2:.22);
      r.piece(r.shadow,0,0,.013,0,.88,.015,.72);
      r.piece(r.body,ink,0,.51,0,.27,1.02,.29);
      r.piece(r.body,metal,0,1.03,0,.71,.15,.54);
      r.piece(r.neon,astro?amber:mint,0,.91,0,.65,.07,.48);
      if(astro) {
        r.piece(r.round,metal,0,1.38,0,.41,.93,.41,1.21);
        r.piece(r.round,ink,0,1.52,.37,.49,.18,.49,1.21);
        r.piece(r.neon,0x8be2ff,0,1.56,.47,.28,.27,.042,-.34);
        if(close)for(let j=0;j<3;j++){
          const captured=this.plates[j]?.stage===2;
          r.piece(r.neon,captured?amber:0x5a7aba,(j-1)*.24,1.97+.17*(j===1)+knee,0,
            captured ? .15 : .086,captured ? .15 : .086,.09,0,0,.785);
        }
      } else {
        for(const s of [-1,1])r.piece(r.body,metal,s*.32,1.56,0,.074,.97,.11);
        r.piece(r.body,ink,0,2.07,0,.91,.13,.24);
        if(this.note?.path===1){
          r.piece(r.neon,mint,0,1.31+knee,0,.5,.09,.23);
          r.piece(r.neon,paper,.05,1.53+knee,0,.17,.33,.1,0,0,.35);
        }else{
          r.piece(r.neon,this.note?amber:mint,0,1.58+knee,0,.32,.52,.29);
          if(close)for(const s of [-1,1])r.piece(r.body,metal,0,1.58+s*.24+knee,0,.36,.06,.32);
        }
      }
      if(this.seal&&close)r.piece(r.neon,paper,0,2.43+knee,0,.16,.16,.13,0,0,.785);
    }
  }
  window.CityExhibits=CityExhibits;
})();

