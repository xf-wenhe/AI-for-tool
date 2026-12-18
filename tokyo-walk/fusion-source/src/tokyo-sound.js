// All audio is generated in-browser; it stays off until an explicit gesture.
// The master fader is internal to the walk. No microphone, files or system
// volume changes are involved.
const $=id=>document.getElementById(id);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function filter(ctx,type,hz,q=.6){
  const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=q;return f;
}
function fade(param,goal,t,lag=.15){
  param.setTargetAtTime(goal,t,lag);
}
export class WalkSound{
  constructor({city,life,state,prefs,savePrefs,guide}){
    Object.assign(this,{city,life,state,prefs,savePrefs,guide});
    this.lastStep=0;this.on=false;this.ctx=null;this.events=0;
    this.clock=0;this.interval=6.55;this.lastStamp=guide.book.size;this.environment='silent';
    this.level=clamp(Number.isFinite(prefs.level)?prefs.level:.56,0,1);
    $('audio-level').value=Math.round(100*this.level);
    $('audio-level').oninput=e=>{
      this.level=+e.target.value/100;this.prefs.level=this.level;
      this.savePrefs();this.sync();
    };
    $('sound-toggle').onclick=()=>this.set(!this.on);
    document.addEventListener('visibilitychange',()=>this.sync());
    window.addEventListener('pagehide',()=>this.sync(true));
    window.addEventListener('pageshow',()=>this.sync());
  }
  audio(){
    const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error('Web Audio unavailable');
    const ctx=this.ctx=new C(),out=this.master=ctx.createGain();
    out.gain.value=0;
    const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-14;limiter.ratio.value=3;
    out.connect(limiter).connect(ctx.destination);
    const buffer=this.noise=ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let k=0;k<samples.length;k++)samples[k]=Math.random()*2-1;
    this.distant=this.bed('lowpass',228,.65,-.07,.05);
    this.rain=this.bed('highpass',2400,.54,.18,.07);
    this.wind=this.bed('bandpass',630,.72,-.53,.065);
    this.hum=this.bed('lowpass',119,.86,.24,.044);
    this.traffic=[this.vehicle(71),this.vehicle(85)];
  }
  bed(type,hz,q,pan,rate){
    const ctx=this.ctx,src=ctx.createBufferSource(),gain=ctx.createGain(),p=ctx.createStereoPanner();
    const shape=filter(ctx,type,hz,q);
    const lfo=ctx.createOscillator(),depth=ctx.createGain();
    lfo.frequency.value=rate;depth.gain.value=hz*.18;
    lfo.connect(depth).connect(shape.frequency);lfo.start();
    src.buffer=this.noise;src.loop=true;src.playbackRate.value=.92+Math.random()*.14;
    p.pan.value=pan;gain.gain.value=0;
    src.connect(shape).connect(p).connect(gain).connect(this.master);
    src.start(0,Math.random()*4);
    return {gain:gain.gain,shape,panner:p.pan};
  }
  vehicle(hz){
    const ctx=this.ctx,sound=this.bed('bandpass',500,.74,0,.13);
    const engine=ctx.createOscillator(),engineGain=ctx.createGain(),p=ctx.createStereoPanner();
    engine.type='triangle';engine.frequency.value=hz;engineGain.gain.value=0;
    engine.connect(engineGain).connect(p).connect(this.master);engine.start();
    return {...sound,enginePan:p.pan,frequency:engine.frequency,engine:engineGain.gain,hz};
  }
  async set(on){
    try{
      if(on&&!this.ctx)this.audio();
      this.on=on;
      if(on&&this.ctx.state!=='running')await this.ctx.resume();
      this.sync();
    }catch{
      this.on=false;
      this.guide.message('未启用声音','当前浏览器无法开启声音，漫步和拍照仍可正常使用。');
    }
    $('sound-toggle').setAttribute('aria-pressed',String(this.on));
    $('sound-toggle').title=this.on?'关闭环境音':'开启环境音';
  }
  sync(forceMute=false){
    if(!this.ctx)return;
    const active=this.on&&!forceMute&&!document.hidden&&this.state.running;
    const now=this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    fade(this.master.gain,active?this.level*.82:0,now,.057);
    this.clock=1;
  }
  burst(buffer,hz,amount,seconds,offset=0,pan=0,type='lowpass'){
    if(!this.on||!this.ctx||!this.state.running)return;
    const c=this.ctx,now=c.currentTime+offset,src=c.createBufferSource();
    const shape=filter(c,type,hz,1.1),gain=c.createGain(),p=c.createStereoPanner();
    p.pan.value=pan;src.buffer=buffer;
    gain.gain.setValueAtTime(.0001,now);
    gain.gain.exponentialRampToValueAtTime(amount,now+.005);
    gain.gain.exponentialRampToValueAtTime(.0001,now+seconds);
    src.connect(shape).connect(p).connect(gain).connect(this.master);
    src.start(now,Math.random()*4);src.stop(now+seconds+.025);
    src.onended=()=>{src.disconnect();shape.disconnect();p.disconnect();gain.disconnect();};
    this.events++;
  }
  note(hz,end,amp,seconds,offset=0,pan=0){
    if(!this.on||!this.ctx||!this.state.running)return;
    const c=this.ctx,now=c.currentTime+offset,osc=c.createOscillator(),p=c.createStereoPanner(),v=c.createGain();
    p.pan.value=pan;osc.frequency.setValueAtTime(hz,now);osc.frequency.exponentialRampToValueAtTime(end,now+seconds);
    v.gain.setValueAtTime(.0001,now);v.gain.exponentialRampToValueAtTime(amp,now+.012);
    v.gain.exponentialRampToValueAtTime(.0001,now+seconds);
    osc.connect(p).connect(v).connect(this.master);
    osc.start(now);osc.stop(now+seconds+.05);
    osc.onended=()=>{osc.disconnect();p.disconnect();v.disconnect();};this.events++;
  }
  door(hinged){
    if(!this.on||!this.ctx)return;
    if(hinged){
      this.burst(this.noise,1410,.079,.074,0,-.08,'bandpass');
      this.note(154,104,.035,.289,.064,-.092);
      this.burst(this.noise,410,.038,.179,.122,-.08,'lowpass');
    }else{
      this.burst(this.noise,928,.085,.297,.032,.067,'bandpass');
      this.note(294,178,.028,.232,.105,.118);
      this.burst(this.noise,1980,.042,.079,.350,.19,'bandpass');
    }
  }
  threshold(){
    if(!this.on||!this.ctx)return;
    const n=this.ctx.currentTime;
    if(n-(this.doorBellAt??-Infinity)<.95)return;
    this.doorBellAt=n;
    [523.25,698.46,783.99].forEach((hz,i)=>this.note(hz,hz,.049,.39,.12*i,.2));
  }
  chime(kind){
    if(kind==='film'){
      [329.63,493.88,659.25].forEach((hz,i)=>this.note(hz,hz,.043,.71,.183*i));
      return;
    }
    if(kind==='train'){
      [523.25,659.25,783.99,587.33].forEach((hz,i)=>this.note(hz,hz,.049,.58,.124*i));
      return;
    }
    if(!this.on||!this.ctx)return;
    if(kind==='lift'){
      this.note(698.46,697.8,.083,.91);
      this.note(523.25,523,.062,.86,.171);
      this.burst(this.noise,620,.083,.56,.12,-.15,'bandpass');
    }else if(kind==='enter'||kind==='exit'){
      this.burst(this.noise,740,.08,.45,.0,.15,'bandpass');
      if(kind==='enter'&&this.city.active?.type==='store'){
        for(const [i,h] of [523.25,698.46,783.99].entries())this.note(h,h,.058,.44,.084+i*.118);
      }
    }else if(kind==='stamp'){
      this.burst(this.noise,410,.19,.14);
      this.note(1318.5,1317,.041,.48,.07);
    }else if(kind==='camera'){
      this.burst(this.noise,2400,.11,.068,0,.02,'bandpass');
      this.burst(this.noise,1500,.13,.079,.067,.02,'bandpass');
    }
  }
  step(){
    if(!this.on||!this.ctx||!this.state.running)return;
    this.side=!this.side;
    const soft=['hotel','office','library','residence'].includes(this.city.active?.type);
    const wet=!this.city.ride&&!this.city.active&&!this.city.deck&&this.prefs.time==='rain';
    const pan=this.side?.14:-.14,hard=!!this.city.deck||!!this.city.active;
    const hz=(soft?410:hard?1190:790)*(.92+.16*Math.random());
    this.burst(this.noise,hz,soft?.124:.17,.119,0,pan);
    this.note(137,67,.047,.084,.0,pan);
    this.burst(this.noise,wet?2900:hz*1.53,wet?.084:.047,wet?.24:.128,.047,pan,'bandpass');
  }
  coastal(dt,depth,shoreDistance,elapsed){
    if(!this.on||!this.ctx||!this.state.running||document.hidden)return;
    this.clock+=dt;if(this.clock<.115)return;this.clock=0;
    const t=this.ctx.currentTime,wet=this.prefs.time==="rain";
    const wave=.62+.28*Math.sin(elapsed*1.15)+.10*Math.sin(elapsed*2.31+.5);
    const near=.65+.35*Math.exp(-shoreDistance*.063);
    this.environment="coast";
    fade(this.distant.gain,(.074+.18*wave)*near,t,.39);
    fade(this.distant.shape.frequency,depth>1.3?390:820+wave*260,t,.27);
    fade(this.wind.gain,.039,t,.4);fade(this.rain.gain,wet?.027:0,t,.33);
    fade(this.hum.gain,0,t,.37);
    for(const source of this.traffic){fade(source.gain,0,t,.24);fade(source.engine,0,t,.24);}
  }
  update(dt){
    if(!this.on||!this.ctx||!this.state.running||document.hidden)return;
    this.clock+=dt;if(this.clock<.115)return;
    this.interval-=this.clock;this.clock=0;
    const c=this.ctx,t=c.currentTime,{city,state,prefs}=this;
    if(this.environment==="coast")fade(this.distant.shape.frequency,228,t,.4);
    const inside=!!city.active||!!city.deck||!!city.ride;
    const wet=prefs.time==='rain',day=prefs.time==='afternoon'||prefs.time==='golden';
    const busy=!inside&&this.life.stats.vehicles>2;
    const silentRoom=['library','gallery'].includes(city.active?.type);
    this.environment=city.ride?'rail':city.deck?'deck':city.active?.type??(wet?'rain':busy?'traffic':'street');
    fade(this.distant.gain,inside?.063:busy?.23:.19,t,.42);
    fade(this.wind.gain,inside?.011:wet?.065:.047,t,.4);
    fade(this.rain.gain,wet?(inside?.007:.038):0,t,.33);
    if(city.ride){
      const r=city.ride,beat=Math.floor(r.covered/9.2);
      if(beat!==this.beat&&r.speed>1){
        this.beat=beat;
        this.burst(this.noise,226,.048,.245,.0,.36);
        this.burst(this.noise,276,.068,.123,.128,-.39);
      }
    }
    fade(this.hum.gain,city.ride?.11+city.ride.speed*.014:inside?(silentRoom?.037:.108):.026,t,.22);
    const cars=inside?[]:this.life.engine?[this.life.engine,this.life.nearCars?.[0]]:this.life.nearCars??[];
    for(const [i,source] of this.traffic.entries()){
      const p=cars[i],dist=p?Math.sqrt(p.distance):100;
      if(p&&p===this.life.engine){
        const speed=Math.abs(p.speed);
        fade(source.panner,0,t,.1);fade(source.enginePan,.07,t,.1);
        fade(source.gain,(wet?.015:.01)*speed,t,.21);fade(source.engine,.029+speed*.002,t,.16);
        fade(source.frequency,67+speed*7.1,t,.13);continue;
      }
      const ratio=Math.pow(Math.max(0,1-dist/28),2);
      const angle=p?Math.atan2(state.x-p.x,state.z-p.z):0;
      const pan=clamp(Math.sin(state.yaw-angle),-.94,.94);
      fade(source.panner,pan,t,.13);fade(source.enginePan,pan,t,.14);
      fade(source.gain,Math.min(.23,.32*ratio)*(wet?1.26:1),t,.18);
      fade(source.engine,ratio*.036,t,.17);
      fade(source.frequency,source.hz*(1+.12*Math.cos((p?.yaw??0)-angle)),t,.14);
    }
    if(this.guide.book.size!==this.lastStamp){
      this.lastStamp=this.guide.book.size;this.chime('stamp');
    }
    if(this.interval<=0){
      this.interval=wet?2.2+Math.random()*2.7:8+Math.random()*10;
      const pan=Math.random()*1.44-.72;
      if(inside){
        if(city.active?.type==='restaurant'){
          this.note(1531,1527,.027,.241,.0,pan);this.note(1963,1960,.018,.258,.081,pan);
        }
      }else if(wet){
        this.note(721,1137,.019,.083,0,pan);this.burst(this.noise,2290,.026,.077,.021,pan,'bandpass');
      }else if(day&&!busy){
        this.note(2130,3420,.023,.19,0,pan);this.note(3160,2530,.027,.185,.108,pan);
        this.note(2430,2630,.018,.152,.317,pan);
      }
    }
  }
  get stats(){return {on:this.on,status:this.ctx?.state??'idle',events:this.events,mode:this.environment,level:this.level};}
}
