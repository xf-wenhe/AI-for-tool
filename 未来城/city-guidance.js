/* NEON//DRIFT · live directions
   The paused atlas owns route finding. Here we keep one of its paths attached
   to the moving player, dropping old turns as they become visible. */
(() => {
  'use strict';
  const GRID=96, MAX_RANGE=320, REFRESH=300, MAX_BLOCKS=64;
  const valid=p=>Number.isFinite(p?.x) && Number.isFinite(p.z) &&
    Math.abs(p.x)<1e9 && Math.abs(p.z)<1e9;
  const point=p=>({x:p.x,z:p.z});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  function deviation(p,a,b) {
    const x=b.x-a.x,z=b.z-a.z;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)));
    return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
  }

  class CityGuidance {
    constructor(walkingLine,plan=window.CityWorld?.blockPlan) {
      this.walk=walkingLine;
      this.plan=plan;
      this.blocks=new Map();
      this.memo=null;
      this.nextPlan=-Infinity;
      this.last=-Infinity;
      this.block=(i,j)=>{
        const id=i+':'+j;
        if (!this.blocks.has(id)) {
          const block=this.plan(i,j);
          if (!Array.isArray(block?.blockers)) return null;
          if (this.blocks.size>=MAX_BLOCKS) this.blocks.delete(this.blocks.keys().next().value);
          this.blocks.set(id,block);
        }
        return this.blocks.get(id);
      };
    }

    // Same expanded boxes as the atlas, but validate the joins to both moving
    // endpoints on every HUD sample. A stale turn must never cut a corner.
    clear(a,b,r) {
      const x0=Math.min(a.x,b.x),z0=Math.min(a.z,b.z);
      const x1=Math.max(a.x,b.x),z1=Math.max(a.z,b.z);
      if (x1-x0>MAX_RANGE+54 || z1-z0>MAX_RANGE+54) return false;
      const dx=b.x-a.x,dz=b.z-a.z;
      for (let i=Math.floor((x0-r)/GRID);i<=Math.floor((x1+r)/GRID);i++) {
        for (let j=Math.floor((z0-r)/GRID);j<=Math.floor((z1+r)/GRID);j++) {
          const data=this.block(i,j);
          if (!data) return false;
          for (const wall of data.blockers) {
            const l=i*GRID+wall.x0-r,h=i*GRID+wall.x1+r;
            if (x0>h || x1<l) continue;
            const n=j*GRID+wall.z0-r,s=j*GRID+wall.z1+r;
            if (z0>s || z1<n) continue;
            if (!dx || !dz) return false;
            const u=(l-a.x)/dx,v=(h-a.x)/dx,w=(n-a.z)/dz,y=(s-a.z)/dz;
            if (Math.max(0,Math.min(u,v),Math.min(w,y))<=Math.min(1,Math.max(u,v),Math.max(w,y))) return false;
          }
        }
      }
      return true;
    }

    get(state,now=performance.now()) {
      const p=state?.player,g=state?.target;
      // The current gameplay target is authoritative. Never mine map markers
      // for secret objectives or overwrite a time trial / combat / puzzle cue.
      if (!valid(p) || !valid(g) || !Number.isFinite(now) ||
          !this.plan || !this.walk || p.hp<=0 || p.heat>0 || state.hostile ||
          state.timer>0 || state.trials?.active || state.signals?.clue ||
          state.stage==='LIVE' || state.stage==='REC' || g.type==='hostile' ||
          g.type==='trial' || (g.type && g.type!=='quest')) {
        this.memo=null;
        return null;
      }
      const direct=distance(p,g);
      if (direct<8 || direct>MAX_RANGE) {
        this.memo=null;
        return null;
      }
      if (now<this.last) { this.memo=null;this.nextPlan=-Infinity; }
      this.last=now;
      const riding=!!state.ride;
      const radius=riding ? .95 : .39;
      if (this.clear(p,g,radius+.14)) { this.memo=null;return null; }
      let m=this.memo;
      if (m && (m.label!==g.label || m.riding!==riding || distance(m.end,g)>1.5)) m=null;
      if (m && !m.path) {
        if (distance(p,m.start)<.35 && distance(m.end,g)<.35) return null;
        m=null;
      }
      if (m) {
        const last=m.path.length-2;
        if (!this.clear(m.path[last],g,radius)) m=null;
        else {
          // Skip to the furthest visible turn, never back to one already passed.
          let i=last;
          while (i>=m.index && !this.clear(p,m.path[i],radius+(i>m.index ? .14 : 0))) i--;
          if (i<m.index) m=null;
          else {
            // Skipping a turn changes the approach vector. Comparing the player
            // with the old street would keep recalculating two opposing routes.
            if (i!==m.index) { m.index=i;m.anchor=point(p); }
            const off=deviation(p,m.anchor,m.path[i]);
            if (now>=this.nextPlan && off>(riding?7:4.5)) m=null;
          }
        }
      }
      if (!m) {
        this.memo=null;
        if (now<this.nextPlan) return null;
        this.nextPlan=now+REFRESH;
        const start=point(p),end=point(g);
        const path=this.walk(start,end,this.block,riding ? 1.15 : .62);
        this.memo=m={start,end,anchor:start,label:g.label,riding,path:null,index:1};
        // A missing plan, an inaccessible pin or a route for the wrong player
        // size falls back to the original bearing instead of a fictitious path.
        if (!Array.isArray(path) || path.length<3 || path.length>48 ||
            !path.every(valid) || distance(start,path[0])>.01 || distance(end,path.at(-1))>.01) return null;
        for (let i=1;i<path.length;i++) if (!this.clear(path[i-1],path[i],radius)) return null;
        m.path=path.map(point);
      }
      const points=[point(p),...m.path.slice(m.index,-1),point(g)];
      let length=0;
      for (let i=1;i<points.length;i++) length+=distance(points[i-1],points[i]);
      return {points,next:points[1],metres:Math.round(length)};
    }
  }
  window.CityGuidance=CityGuidance;
})();
