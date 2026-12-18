// Tokyo Walk | Street consequences: no timer advances while paused or shooting a photo.
// Uses the existing scene's actor identity and the same local map metres as CityDrive.
const sq=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const wrap=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const clamp01=n=>Math.min(1,Math.max(0,n));

const retorts=[
  'いきなり何ですか？我在赶车，别拦着我。',
  '这条街住了很多人。说话能不能客气点？',
  '请离我远一点。我们根本不认识。',
  '我已经下班了，不想和你吵。',
  '你吓到我了！我只是在这里等朋友。',
  'すみません…我不想惹麻烦。'
];
const replies=[
  '嗯，别再这样了。我要赶车，先走一步。',
  '知道了。这条街很窄，大家互相让一让。',
  '没事。先让我平静一下，好吗？',
  '算了。今天我们都累了。',
  '好吧。我还得等人，晚点再说。',
  '好。下次见面，打个招呼就好。'
];

function el(tag,parent,props={}){
  const e=document.createElement(tag);Object.assign(e,props);parent.append(e);return e;
}

export class StreetRelations{
  constructor(drive){
    this.drive=drive;
    this.departed=new WeakSet();this.hasDepartures=false;
    this.hold=null;this.result=null;this.witnesses=new Map();
    this.awaitRelease=false;
    this.now=0;
    const hud=document.getElementById('hud');
    const note=this.note=el('section',hud,{id:'street-assistance',hidden:true});
    note.setAttribute('aria-label','街头求助');
    this.title=el('strong',note);this.title.setAttribute('role','status');
    this.detail=el('small',note);
    this.assist=el('button',note,{type:'button',textContent:drive.touch?'呼叫救护':'E · 呼叫救护'});
    this.assist.onclick=()=>{if(this.drive.state.running&&!document.body.classList.contains('in-photo')&&this.use())this.sync?.();};
    this.meter=el('i',note);this.meter.setAttribute('aria-hidden','true');
    const css=el('style',document.head);
    css.textContent=`
      #street-assistance{position:fixed;z-index:7;top:clamp(146px,19vh,196px);left:var(--margin);
        max-width:calc(100vw - 2*var(--margin));width:19rem;padding:.82rem .9rem .94rem;
        display:grid;grid-template-columns:1fr auto;align-items:center;gap:.32rem .75rem;
        box-sizing:border-box;text-align:left;color:#f6f5e9;background:rgba(25,50,46,.94);
        border:1px solid #d3e6da45;box-shadow:0 8px 25px #0719142e;border-radius:7px;overflow:hidden;pointer-events:none}
      #street-assistance strong{font-size:14px;font-weight:650}#street-assistance small{font-size:12px;line-height:1.45;color:#dfebe3}
      #street-assistance i{position:absolute;bottom:0;left:0;width:100%;height:3px;background:#e8be74;transform-origin:left}
      #street-assistance button{grid-row:1/3;grid-column:2;padding:10px 12px;color:#19362c;background:#f8db9f;border-radius:4px;font-weight:600;font-size:13px;white-space:nowrap}
      #street-assistance[data-tone=loss]{background:#492f32ed}#street-assistance[data-tone=wait]{background:#203f39f2}
      #street-dispute{margin-top:7px;border:1px solid #9257484a;padding:7px 11px;color:#85412c;font-size:13px;line-height:1.25;border-radius:4px}
      #street-assistance button,#street-dispute{pointer-events:auto;touch-action:manipulation}
      body.street-stop #drive-hints{display:none!important}
      #street-assistance[hidden],#street-dispute[hidden],#street-assistance [hidden]{display:none!important}
      @media(max-height:480px){#street-assistance{top:9.3rem;left:50%;transform:translateX(-50%);padding:.55rem .7rem}}

      body:has(.screen.modal:not(.hidden),#pause:not(.hidden),#fixture-panel[open]) :is(#street-assistance,#street-conversation){display:none!important}
      #street-assistance{width:22rem;top:calc(var(--margin) + 142px)}
      #street-conversation{
        z-index:6;left:max(var(--margin),env(safe-area-inset-left));
        width:min(25rem,calc(50vw - var(--margin) - 4rem));
        bottom:max(calc(17% + 54px),calc(var(--margin) + 166px));
        padding:.83rem 1rem;border-radius:8px;border-color:#fff9e896;
        background:linear-gradient(108deg,#fffaf1f7,#f5f3e9f2);box-shadow:0 8px 22px #162d2633
      }
      #street-conversation strong{display:flex;align-items:center;gap:.56rem;font-size:.93rem;line-height:1.45}
      #street-conversation strong::before{content:"";width:.34rem;height:.9rem;border-radius:3px;background:#c07555;flex:none}
      #street-conversation p{margin:.41rem 0 0;line-height:1.57;font-size:.96rem;text-wrap:pretty}
      #street-dispute{margin-top:.68rem;background:#ae57340a;border:1px solid #99503252}
      #street-dispute:focus-visible{outline:2px solid #b05438;outline-offset:3px}
      @media(hover:hover){#street-dispute:hover{background:#ae573419;border-color:#99503290}}
      @media(pointer:fine) and (max-height:570px) and (min-width:821px){
        #street-conversation{bottom:calc(var(--margin) + 112px)}
      }
      @media(pointer:coarse),(max-width:680px){
        #street-conversation{
          top:calc(max(var(--margin),env(safe-area-inset-top)) + 70px);bottom:auto;
          padding:.65rem .82rem;width:min(23rem,calc(100vw - 2*var(--margin)))
        }
        #street-conversation p{font-size:.91rem}
      }
      @media(pointer:coarse){
        #street-conversation{width:min(23rem,calc(100vw - max(var(--margin),env(safe-area-inset-right)) - max(var(--margin),env(safe-area-inset-left)) - clamp(94px,22vw,138px) - 12px))}
        #street-dispute{padding:9px 12px}
        #street-assistance{top:calc(max(var(--margin),env(safe-area-inset-right)) + 80px + clamp(94px,22vw,138px))}
      }
      @media(pointer:coarse) and (orientation:landscape){
        #street-conversation{width:min(23rem,calc(50vw - 4rem - max(var(--margin),env(safe-area-inset-left))))}
      }
      @media(pointer:coarse) and (max-height:570px) and (orientation:landscape){
        #street-assistance{top:132px;left:50%;transform:translateX(-50%)}
        #street-conversation{top:calc(max(var(--margin),env(safe-area-inset-top)) + 72px);padding:.48rem .66rem}
        #street-conversation p{line-height:1.42;margin:.3rem 0 0;font-size:.86rem}
        #street-dispute{margin-top:.31rem;padding:7px 10px}
      }
      @media(pointer:coarse) and (max-height:350px) and (orientation:landscape){
        #street-conversation:not([hidden]){width:min(24rem,calc(50vw - var(--margin) - .6rem));padding:.34rem .5rem;display:grid;grid-template-columns:1fr auto;gap:.14rem .36rem;align-items:center}
        #street-conversation p{margin:0;font-size:12px;line-height:1.38}
        #street-dispute{grid-column:2;grid-row:1/3;margin:0;padding:7px}
        #street-assistance{top:125px;width:min(20rem,calc(100vw - 306px))}
      }
      @media(pointer:coarse) and (max-height:500px) and (orientation:portrait){
        #hud:has(#street-conversation:not([hidden])) #interaction{bottom:157px;max-width:calc(100% - 2rem)}
      }
    `;
  }
  connect(talk){
    const buttons=this.heckle=el('button',talk.panel,{type:'button',id:'street-dispute',hidden:true});
    buttons.textContent=this.drive.touch?'出言挑衅':'H · 出言挑衅';
    buttons.onclick=()=>{if(this.confront(talk))this.sync?.();};
  }
  canConfront(talk){
    const f=talk.focus;
    return !!(f&&!f.busy&&f.stage==='hello'&&talk.street&&talk.elapsed<f.until&&sq(f,talk.state)<3.1**2);
  }
  watch(p,seconds,limit=3){
    let n=0;
    for(const q of this.drive.life.walkers??[]){
      if(q.r===p.r||sq(q,p)>55||this.departed.has(q.r))continue;
      // Nearby isn't enough if someone is separated by a wall.
      let clear=true;
      for(let i=1;i<6;i++){
        if(!this.drive.city.freeAt(q.x+(p.x-q.x)*i/6,q.z+(p.z-q.z)*i/6,.1)){clear=false;break;}
      }
      if(!clear)continue;
      this.witnesses.set(q.r,{x:p.x,z:p.z,since:this.now,until:this.now+seconds});
      if(++n===limit)break;
    }
    return n;
  }
  confront(talk){
    if(!this.canConfront(talk)||!talk.line(talk.focus))return false;
    const f=talk.focus;
    const n=this.watch(f,2.7);
    f.stage='dispute';f.until=talk.elapsed+7.6;f.started=talk.elapsed;
    const memory=talk.memory.get(f.id);
    if(memory){memory.next=talk.elapsed+50;memory.upset=true;}
    this.heckle.hidden=true;
    talk.show(f.name,retorts[f.r.style%retorts.length]+(n?' 旁边有人停下脚步。':''));
    return true;
  }
  apologize(talk){
    const f=talk.focus;
    if(f?.stage!=='dispute'||!talk.street||!talk.line(f))return false;
    const memory=talk.memory.get(f.id);
    if(memory){memory.next=talk.elapsed+12;memory.upset=false;}
    f.stage='done';f.until=talk.elapsed+2.9;f.started=talk.elapsed;
    talk.show(f.name,replies[f.r.style%replies.length]);
    return true;
  }
  get stats(){
    const a=this.hold;
    return {incident:a?{stage:a.stage,actor:a.actor.r.id,remaining:Math.ceil(a.until-this.now)}:null,
      result:this.result?.kind??null,watching:this.witnesses.size,releasePedal:this.awaitRelease};
  }
  contact(pose,near){
    const d=this.drive;
    if(this.hold||!d.prefs.life||!d.state.running||d.phase!=='driving'||!d.current)return false;
    // Same single observer as the blocked substep. A boarding probe never triggers an incident.
    if(d.drivers.some(p=>near(pose,p.x,p.z,.465)))return false;
    const hit=d.life.walkers?.find(p=>!this.departed.has(p.r)&&near(pose,p.x,p.z,.465));
    if(!hit)return false;
    this.hold={actor:{r:hit.r,x:hit.x,z:hit.z,yaw:hit.yaw},car:d.current,
      stage:'stopped',since:this.now,until:this.now+12,witnesses:this.watch(hit,4.5)};
    this.result=null;
    d.current.speed=0;d.current.brakes.visible=true;
    d.ambience.note(230,125,.045,.19);
    this.renderNote();
    return true;
  }
  use(){
    const a=this.hold;
    if(!a)return false;
    if(a.stage==='stopped'){
      a.stage='assisting';a.until=this.now+4.1;
      this.drive.ambience.note(392,522,.041,.24);
      this.renderNote();
    }
    return true;
  }
  get prompt(){
    return this.hold?.stage==='stopped'?'呼叫救护':'';
  }
  get status(){
    return this.hold?(this.hold.stage==='stopped'?'已紧急停车':'正在等候救护'):
      this.awaitRelease?'松开油门再起步':'';
  }
  renderNote(){
    const a=this.hold;
    document.body.classList.toggle('street-stop',!!a);
    this.note.hidden=!a&&!this.result;
    const request=a?.stage==='stopped';
    this.assist.hidden=!request;
    this.meter.hidden=!request;
    if(a){
      this.note.dataset.tone=request?'stop':'wait';
      this.title.textContent=request?'发生碰撞 · 需要救助':'已呼叫救护';
      this.detail.textContent=request?'请留在现场，立即求助。':a.witnesses?'路人正在陪护，请等候交接。':'请等候交接。';
      this.meter.style.transform='scaleX(1)';
    }else if(this.result){
      const lost=this.result.kind==='loss';
      this.note.dataset.tone=lost?'loss':'wait';
      this.title.textContent=lost?'救助未及 · 路人离世':'救护人员已接手';
      this.detail.textContent=lost?'本次行程结束。请下车。':'路人已送医。请留意路口行人。';
    }
  }
  finish(lost){
    const a=this.hold;
    if(!a)return;
    // Retire this route instance only for the session. No real data, save writes or rewards.
    this.departed.add(a.actor.r);this.hasDepartures=true;
    this.witnesses.delete(a.actor.r);
    this.hold=null;this.awaitRelease=true;
    if(lost)a.car.serviceHold=true;
    this.result={kind:lost?'loss':'care',until:this.now+6.5};
    a.car.brakes.visible=false;
    this.renderNote();
  }
  reset(){
    this.hold=null;this.result=null;this.awaitRelease=false;this.witnesses.clear();this.renderNote();
  }
  immobilized(p,forward){
    if(this.awaitRelease&&Math.abs(forward)<.075)this.awaitRelease=false;
    if(!this.hold&&!this.awaitRelease&&!p.serviceHold)return false;
    p.speed=0;p.steer=0;p.brakes.visible=true;
    return true;
  }
  // Only visible scene time; no progression in menus, modal screens or while taking a picture.
  tick(dt,talk){
    if(talk.focus&&this.heckle){
      const hide=!this.canConfront(talk);
      if(hide!==this.heckle.hidden)this.heckle.hidden=hide;
    }
    if(!this.hold&&!this.result&&!this.witnesses.size)return;
    if(dt<=0||!this.drive.state.running||document.body.classList.contains('in-photo'))return;
    this.now+=dt;
    if(this.witnesses.size)for(const [r,w] of this.witnesses)if(w.until<=this.now)this.witnesses.delete(r);
    const a=this.hold;
    if(a){
      if(!this.drive.prefs.life||this.drive.current!==a.car){this.reset();return;}
      if(a.stage==='stopped')this.meter.style.transform='scaleX('+clamp01((a.until-this.now)/12)+')';
      if(a.until<=this.now)this.finish(a.stage==='stopped');
    }
    if(this.result&&this.result.until<=this.now){this.result=null;this.renderNote();}
  }
  pose(r,p,dt,length){
    const a=this.hold;
    if(a?.actor.r===r){
      p.x=a.actor.x;p.z=a.actor.z;p.yaw=a.actor.yaw;p.incident=true;p.chat=true;
      p.nod=1.1+clamp01((this.now-a.since)/.64);
      return;
    }
    const w=this.witnesses.get(r);
    if(!w||w.until<=this.now||p.chat)return;
    const t=clamp01((this.now-w.since)/.34)*clamp01((w.until-this.now)/.43);
    r.phase=(r.phase+length*2-r.speed*dt)%(length*2);
    const angle=Math.atan2(w.x-p.x,w.z-p.z);
    p.yaw+=wrap(p.yaw,angle)*t;p.chat=true;p.witness=true;p.nod=.32*t;
  }
}
