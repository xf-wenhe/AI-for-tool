// One owned detached object may wait for a later turn, never the click stack.
// A failed disposal is not retried: native disposal may have partly succeeded.
export function createWaterRetirement({idle,cancelIdle,delay,cancelDelay,release,allow=()=>true}){
  let slot=null, phase='empty';
  const safeCancel=(f,id)=>{if(id!==null&&typeof f==='function'){try{f(id);}catch{/* stale receipt checks identity */}}};
  function drain(t){
    if(slot!==t||phase!=='pending')return;
    phase='draining';
    safeCancel(cancelIdle,t.idleId);safeCancel(cancelDelay,t.timerId);
    t.idleId=t.timerId=null;
    try{
      if(!allow(t.resource)){phase='quarantined';return;}
      release(t.resource);
      slot=null;
      phase='released';
    }catch{phase='quarantined';}
  }
  function defer(t){
    if(slot!==t||phase!=='pending'||t.queued)return;
    t.queued=true;
    // Promise jobs are off-stack even if an injected scheduler calls immediately.
    Promise.resolve().then(()=>drain(t));
  }
  function retire(resource){
    if(slot||phase!=='empty')return false; // caller has permanently reserved the sole attempt
    const t=slot={resource,idleId:null,timerId:null,queued:false};
    phase='pending';
    let timed=false;
    try{t.timerId=delay(()=>defer(t),180);timed=true;}catch{/* use idle or off-stack fallback */}
    try{
      if(typeof idle==='function'&&typeof cancelIdle==='function'){
        t.idleId=idle(deadline=>{
          if(!timed){defer(t);return;}
          try{if(deadline.didTimeout||deadline.timeRemaining()>=2)defer(t);}
          catch{defer(t);}
        },120);
      }
    }catch{/* the timer remains the backstop */}
    // No timed bound available: settle off-stack rather than trust an idle callback to arrive.
    if(!timed)defer(t);
    return true;
  }
  function flush(){if(slot)defer(slot);}
  return {retire,flush,status:()=>phase};
}

// For the exact water material pair. Never dispose through the cold material.
// If a renderer variant shares a native object, require one ref per owner on
// the same Three wrapper. An unexplained identity/refcount stays quarantined.
export function canRetireWater(renderer,resource,cold){
  if(!resource?.mesh||resource.mesh.parent!==null)return false;
  const own=resource.mesh.material;
  if(!own||own===cold)return false;
  if(!cold)return true;
  const hotPrograms=renderer.properties.get(own).programs;
  const coldPrograms=renderer.properties.get(cold).programs;
  if(!hotPrograms||!coldPrograms)return true; // an uncompiled cold material holds no program
  const refs=new Map();
  for(const p of hotPrograms.values())refs.set(p,(refs.get(p)??0)+1);
  for(const [h,n] of refs)for(const c of coldPrograms.values()){
    if(!h?.program||h.program!==c?.program)continue;
    if(h!==c||!Number.isInteger(h.usedTimes)||h.usedTimes<=n)return false;
  }
  return true;
}

const WAIT_MS=700, POLL_MS=16, IDLE_MS=8;
// This is an application lease, not a request to stop GPU driver work.
export function createWaterShaderLease({eligible,idle,cancelIdle,delay,cancelDelay,now,allocate,submit,inspect,retire}){
  let active=null, submitted=false;
  const safely=(fn,v)=>{try{fn(v);}catch{/* optional path */}};
  const drop=resource=>retire(resource);
  function clear(ticket=active){
    if(!ticket||active!==ticket)return;
    active=null;
    const {resource,idleId,pollId}=ticket;
    ticket.resource=ticket.handle=ticket.idleId=ticket.pollId=null;
    if(idleId!==null)safely(cancelIdle,idleId);
    if(pollId!==null)safely(cancelDelay,pollId);
    if(resource!==null){if(ticket.submitting)ticket.deferred=resource;else drop(resource);}
  }
  function check(ticket){
    if(active!==ticket||!eligible()||active!==ticket||now()>=ticket.until){clear(ticket);return;}
    const status=inspect(ticket.handle);
    if(active!==ticket)return;
    if(status==='ready'){ticket.ready=true;return;}
    if(status!=='pending'){clear(ticket);return;}
    const id=delay(()=>poll(ticket),POLL_MS);
    if(active===ticket)ticket.pollId=id;else safely(cancelDelay,id);
  }
  function poll(ticket){
    if(active!==ticket)return;
    ticket.pollId=null;
    try{check(ticket);}catch{clear(ticket);}
  }
  function run(ticket,deadline){
    if(active!==ticket||submitted)return;
    ticket.idleId=null;
    let began=false;
    try{
      const enough=eligible()&&!deadline.didTimeout&&deadline.timeRemaining()>=IDLE_MS;
      if(active!==ticket||submitted)return;
      if(!enough){clear(ticket);return;}
      submitted=began=true; // even a replayed one-shot callback cannot reserve twice
      const resource=allocate();
      if(active!==ticket){drop(resource);return;}
      ticket.resource=resource;
      if(!eligible()||active!==ticket){clear(ticket);return;}
      ticket.until=now()+WAIT_MS;
      let handle;
      ticket.submitting=true;
      try{handle=submit(resource);}
      finally{
        ticket.submitting=false;
        const deferred=ticket.deferred;ticket.deferred=null;
        if(deferred!==null)drop(deferred);
      }
      if(active!==ticket)return;
      if(!handle){clear(ticket);return;}
      ticket.handle=handle;check(ticket);
    }catch{if(began||!submitted)clear(ticket);}
  }
  function arm(){
    if(active||submitted)return;
    let ticket=null;
    try{
      if(!eligible()||active||submitted)return;
      ticket=active={resource:null,handle:null,idleId:null,pollId:null,ready:false,until:0,submitting:false,deferred:null};
      const id=idle(d=>run(ticket,d));
      if(active===ticket)ticket.idleId=id;else safely(cancelIdle,id);
    }catch{if(ticket)clear(ticket);}
  }
  function take(){
    const ticket=active;
    if(!ticket)return null;
    let good=false;
    try{good=ticket.ready&&eligible()&&active===ticket&&inspect(ticket.handle)==='ready';}catch{/* cold fallback */}
    if(active!==ticket)return null;
    const resource=good?ticket.resource:null;
    if(good)ticket.resource=null;
    clear(ticket);
    return resource;
  }
  return {arm,clear:()=>clear(),take};
}

const KHR_COMPLETE=0x91B1;
export function makeWaterProgramAdapter(renderer,camera,scene,currentEpoch){
  const context=()=>{
    const gl=renderer.getContext();
    return gl&&renderer.domElement===gl.canvas&&!gl.isContextLost()&&renderer.getRenderTarget()===null&&
      renderer.debug.checkShaderErrors===true&&typeof renderer.compileDetachedMesh==='function'&&
      renderer.extensions.get('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR===KHR_COMPLETE?gl:null;
  };
  function submit(resource){
    const gl=context();
    if(!gl)return null;
    const mesh=resource.mesh, mat=mesh.material, epoch=currentEpoch(), old=renderer.shadowMap.enabled;
    if(!mesh.isMesh||mesh.parent!==null||mesh.children.length||!mat.isShaderMaterial||!mat.toneMapped||
       mat.uniforms!==resource.uniforms||mesh.geometry.getIndex().count!==6)return null;
    let result;
    try{renderer.shadowMap.enabled=false;result=renderer.compileDetachedMesh(mesh,camera,scene);}
    finally{renderer.shadowMap.enabled=old;}
    if(!result||result.size!==1||!result.has(mat))return null;
    const wrapper=renderer.properties.get(mat).currentProgram;
    const program=wrapper?.program, key=wrapper?.cacheKey;
    if(!program||typeof key!=='string'||!key)return null;
    return {gl,mat,epoch,wrapper,program,key,linked:false};
  }
  function exact(h){
    return h.epoch===currentEpoch()&&h.gl===context()&&renderer.properties.get(h.mat).currentProgram===h.wrapper&&
      h.wrapper.program===h.program&&h.wrapper.cacheKey===h.key;
  }
  function inspect(h){
    if(!exact(h))return 'failed';
    if(h.linked)return 'ready';
    if(h.gl.getProgramParameter(h.program,KHR_COMPLETE)!==true)return 'pending';
    if(!exact(h)||h.gl.getProgramParameter(h.program,h.gl.LINK_STATUS)!==true||!exact(h))return 'failed';
    h.linked=true;
    return 'ready';
  }
  return {supported:()=>context()!==null,submit,inspect};
}
