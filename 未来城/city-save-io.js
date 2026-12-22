/* NEON//DRIFT · portable v1 progress. No browser settings, player profile,
   network or storage keys. Only the title screen can commit an inspected file. */
(() => {
  'use strict';
  const LIMIT=128*1024;
  const invalid='存档格式或进度数据无效，未导入。';
  const changed='本地进度已变化，未覆盖。请重新选择文件。';
  const cancelled='此次导入已取消，请重新选择文件。';
  const denied='无法读取本地进度，未导入。仍可导出当前存档。';
  const sizeError='请选择不超过 128 KB 的非空 JSON 存档。';
  const fail=message=>{throw new Error(message);};
  const check=(ok,msg=invalid)=>{if (!ok) fail(msg);};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const num=(lo,hi)=>v=>Number.isFinite(v)&&v>=lo&&v<=hi;
  const integer=(lo,hi)=>v=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
  const count=max=>integer(0,max);
  const stat=count(99999);
  const flag=v=>typeof v==='boolean';
  const pair=integer(1,2);
  const maybe=test=>v=>v===null||test(v);
  const list=(test,hi,lo=0)=>a=>Array.isArray(a)&&a.length<=hi&&a.length>=lo&&a.every(test);
  const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
    (Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
  // Explicit nested allowlists prevent unknown payloads (including arbitrary
  // strings, URLs, prototype keys and future schema versions) escaping a backup.
  const record=(required,extra={})=>{
    const rules={...required,...extra};
    return o=>plain(o)&&Object.keys(required).every(k=>own(o,k))&&
      Object.keys(o).every(k=>own(rules,k)&&rules[k](o[k]));
  };
  const point=num(-1e7,1e7);
  const player=record({x:point,z:point,hp:integer(1,140),credits:count(1e12)},
    {y:v=>v===0,maxHp:v=>[100,120,140].includes(v),stamina:num(0,100),heat:num(0,100)});
  const job=record({
    x:v=>integer(-10000200,10000200)(v)&&(v+6)%96===0,
    z:v=>integer(-10000200,10000200)(v)&&(v-6)%96===0,
    timer:v=>num(0,39)(v)&&v>0,pay:integer(85,235),
    type:v=>v==='delivery',name:v=>v==='交付声波样本'
  });
  const cache=v=>typeof v==='string'&&/^-?\d{1,6}:-?\d{1,6}\/[ab]$/.test(v);
  const marker=v=>typeof v==='string'&&/^(?:echo|night|letters|survey|roof|relay|hub|shop|shard|rail|station|garden|dock|market|archive|lantern|radio(?::[0-3])?|contracts|trials|rainwalk|lostframe|foldstep)?$/.test(v);
  const civic=record({night:count(4)},{
    policy:count(3),permit:count(4),letters:count(4),visit:count(63),shelf:flag,
    valve:count(3),song:flag,recording:count(2),witness:count(10),rides:count(99999),track:marker
  });
  const sector=integer(-52080,52080);
  const spectrum=record({
    tags:list(record({i:sector,j:sector,mode:pair,owner:pair}),36),
    run:maybe(record({i:sector,j:sector,mode:pair,mask:count(14)},{help:count(15)}))
  },{showEnd:count(3),misses:count(9)});
  const v1=v=>v===1;
  const contracts=record({
    v:v1,counts:list(stat,3,3),badges:count(255),meals:count(3),page:count(2),pin:flag,
    run:maybe(record({kind:count(2),step:count(3)}))
  });
  const plate=record({minute:count(1439),replay:flag,az:count(11),alt:integer(1,5),stage:count(2)});
  const exhibits=record({v:v1,plates:list(maybe(plate),3,3),heard:count(7),
    note:maybe(record({i:count(2),to:count(2),path:count(1)}))});
  const trials=record({
    v:v1,practice:count(7),pin:flag,
    best:a=>Array.isArray(a)&&a.length===3&&a.every((splits,i)=>splits===null||
      Array.isArray(splits)&&splits.length===[6,9,17][i]&&splits.every((ms,k)=>
        integer(1,86400000)(ms)&&(!k||ms>splits[k-1])))
  });
  const progress=record({stage:count(4),rep:stat},{
    path:count(2),ending:count(2),jobs:stat,wins:stat,echoes:stat,health:count(2),power:count(2),
    rescued:flag,job:maybe(job),found:v=>list(cache,128)(v)&&new Set(v).size===v.length,
    civic,spectrum,contracts,exhibits,trials,
    workshop:record({v:v1,lit:flag}),
    dockright:record({v:v1,route:integer(1,2)}),
    harborlights:r=>record({v:v1,read:count(7),keys:count(3),sails:count(3),last:count(2)})(r)&&!!window.CityHarborLights?.valid(r),
    nightarts:r=>record({v:v1,f:count(1),mask:count(3),end:count(2),motif:count(81)})(r)&&!!window.CityNightArts?.valid(r),
    rainwalk:r=>record({v:v1,step:integer(1,4),band:integer(-1,2),path:count(2)})(r)&&!!window.CityRainwalk?.valid(r)
  });
  const schema=record({version:v1,player,progress,time:num(0,1e10)},{
    yaw:num(-Math.PI*2,Math.PI*2),pitch:num(-1.15,1.2),firstPerson:flag,attacks:count(1e10)
  });
  function validate(s) {
    check(plain(s));
    check(s.version===1,'不是受支持的《霓城：失序》v1 存档。');
    check(schema(s));
    const d=s.progress,p=s.player,hp=100+(d.health||0)*20;
    check(p.hp<=hp&&(p.maxHp===undefined||p.maxHp===hp));
    check((d.stage>=2)===!!d.path && (d.stage===4)===!!d.ending);
    check((!d.rescued||d.stage>=3)&&(!d.job||d.stage===4));
    const c=d.civic;
    if (c) {
      check((!c.night||d.stage===4)&&(c.night>=3)===!!c.permit&&(c.night===4)===!!c.policy);
      check((!c.rides||c.night===4)&&(c.policy!==3||c.shelf));
      check(!(c.valve&&c.recording)&&!(c.shelf&&c.valve)&&!(c.song&&c.recording));
    }
    return s;
  }
  function parse(raw) {
    check(typeof raw==='string'&&raw.length>0&&raw.length<=LIMIT&&
      new TextEncoder().encode(raw).length<=LIMIT,sizeError);
    let value;
    try { value=JSON.parse(raw); } catch (_) { fail('存档不是有效的 JSON 文件。'); }
    return validate(value);
  }
  // The live game is never used for validation. Run just the real gameplay
  // reconstruction/serialization code on a CPU-only shadow, with no rendering,
  // simulation, streamed actors, effects, audio, saves, world or callbacks.
  function preflight(s) {
    const same=(a,b)=>{
      if (a===b) return true;
      if (!a||!b||typeof a!=='object'||typeof b!=='object') return false;
      if (Array.isArray(a)!==Array.isArray(b) || (Array.isArray(a)&&a.length!==b.length)) return false;
      return Object.keys(a).every(k=>own(b,k)&&same(a[k],b[k]));
    };
    try {
      const shadow=Object.create(window.CityGameplay.prototype);
      shadow.p={...s.player};
      shadow.api={player:shadow.p};
      shadow.world={places:[],isBlocked:()=>false};
      shadow.stream=()=>{};
      shadow.update=()=>{};
      shadow.restore(JSON.parse(JSON.stringify(s.progress)));
      // Older saves can acquire new optional fields, but losing or changing any
      // provided value (bad medal, invalid stage, duplicate band, etc.) is unsafe.
      check(same(s.progress,shadow.serialize())&&same(s.player,shadow.p));
    } catch (_) { fail('存档与当前城市内容不匹配，未覆盖原进度。'); }
  }
  function summary(s) {
    const d=s.progress,n=d.civic?.night||0;
    const chapter=d.stage===4?'回声协议已完成':'回声协议 '+(d.stage+1)+'/4';
    const night=d.stage!==4?'':n===4?' · 没有末班车已完成':' · 没有末班车 '+(n+1)+'/4';
    return chapter+night+'。信用点 '+s.player.credits+' · 声望 '+d.rep+' · 游玩 '+Math.floor(s.time/60)+' 分钟';
  }
  const pad=n=>String(n).padStart(2,'0');
  function filename() {
    const d=new Date();
    return '霓城-失序_'+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'_'
      +pad(d.getHours())+'-'+pad(d.getMinutes())+'-'+pad(d.getSeconds())+'.json';
  }
  class CitySaveIO {
    #read; #write; #active; #pending=null; #epoch=0;
    constructor({read,write,active}) {
      this.#read=read;
      this.#write=write;
      this.#active=active;
    }
    static parse(raw) { return parse(raw); }
    static encode(s) {
      check(s,'还没有可导出的进度。');
      validate(s);
      const raw=JSON.stringify(s,null,2);
      check(new TextEncoder().encode(raw).length<=LIMIT,sizeError);
      return raw;
    }
    download(s) {
      const raw=CitySaveIO.encode(s);
      const file=filename();
      let url,link;
      try {
        url=URL.createObjectURL(new Blob([raw],{type:'application/json;charset=utf-8'}));
        link=document.createElement('a');
        link.download=file;
        link.href=url;
        link.hidden=true;
        document.body.appendChild(link);
        link.click();
        return file;
      } catch (_) { fail('无法发起下载，请检查浏览器的下载设置。'); }
      finally {
        link?.remove();
        if (url) setTimeout(()=>URL.revokeObjectURL(url),10000);
      }
    }
    #current() {
      let raw;
      try { raw=this.#read(); } catch (_) { fail(denied); }
      check(raw===null||typeof raw==='string',denied);
      return raw;
    }
    cancel() { this.#pending=null;this.#epoch++; }
    async review(file) {
      this.cancel();
      const epoch=this.#epoch;
      check(this.#active?.()===true,cancelled);
      check(integer(1,LIMIT)(file?.size)&&typeof file.arrayBuffer==='function',sizeError);
      const before=this.#current();
      let bytes,raw;
      try { bytes=await file.arrayBuffer(); } catch (_) { fail('读取文件失败，请重新选择。'); }
      check(epoch===this.#epoch&&this.#active(),cancelled);
      check(bytes?.byteLength===file.size&&bytes.byteLength<=LIMIT,sizeError);
      try { raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
      catch (_) { fail('文字编码无效，请选择 UTF-8 的游戏存档。'); }
      const s=parse(raw);
      preflight(s);
      check(before===this.#current(),changed);
      const ticket=Object.freeze({summary:summary(s),replacing:before!==null});
      this.#pending={ticket,before,raw:JSON.stringify(s)};
      return ticket;
    }
    commit(ticket) {
      const pending=this.#pending;
      check(pending&&pending.ticket===ticket,cancelled);
      this.cancel();
      const {raw,before}=pending;
      check(this.#active?.()===true,cancelled);
      check(this.#current()===before,changed);
      const value=JSON.parse(raw);
      if (before===raw) return value;
      try {
        check(this.#write(raw)!==false);
        check(this.#read()===raw);
      } catch (_) {
        // A competing tab might have saved since preview. Never restore bytes
        // over a third value, or when the storage state cannot be verified.
        let current;
        try { current=this.#read(); } catch (_) {}
        if (current===raw) {
          try { this.#write(before); } catch (_) {}
          try { current=this.#read(); } catch (_) { current=undefined; }
        }
        if (current===before) fail('无法写入，原进度已保留。请检查浏览器存储空间。');
        if (current!==undefined&&current!==raw) fail(changed);
        fail('无法确认写入结果。请先备份原进度，暂勿刷新。');
      }
      return value;
    }
  }
  window.CitySaveIO=CitySaveIO;
})();
