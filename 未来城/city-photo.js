/* 霓城：失序 · 街头摄影
 * Open only from pause. A fixed nodal point prevents clipping through walls.
 * The preview and PNG both use the same frozen scene and the same integer crop.
 * No startup work, separate GL context, persisted options or image collection.
 */
(() => {
  'use strict';
  const DEG=Math.PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const formats=[['原幅',0,0],['方幅 1:1',1,1],['宽幅 21:9',7,3],['竖幅 4:5',4,5]];
  const bounds=(width,height,index)=>{
    const [,a,b]=formats[index];
    const k=a ? Math.floor(Math.min(width/a,height/b)) : 0;
    const w=k ? a*k : width,h=k ? b*k : height;
    return {x:Math.floor((width-w)/2),y:Math.floor((height-h)/2),w,h};
  };

  // Anchors are visible details built in world.js, NOT camera destinations.
  // They are offered only inside the actual lot, near an entrance, or near
  // the first intersection which has a direct sightline to the lantern tower.
  function subject({places=[],x,z},eye) {
    for(const p of places) {
      const dx=x-p.x,dz=z-p.z,ax=Math.abs(dx),az=Math.abs(dz);
      const extent=Math.max(ax,az);
      const frame=(name,a,h,b,span)=>({name,place:p.name,x:p.x+a,y:h,z:p.z+b,span});
      if(p.id==='market' && x>=-8 && x<=9 && z>=-36 && z<=10)
        return frame('灯楼',-11.15,11.4,-11.15,34);
      if(extent>30 || (extent>16 && Math.min(ax,az)>8))continue;
      if(extent>18) {
        const edge=p.id==='canal'||p.id==='observatory';
        // Special galleries have their main signs only to the east and west.
        if(edge && az>ax)continue;
        return frame('门楼',ax>az?Math.sign(dx)*14:0,4,
          az>ax?Math.sign(dz)*14:0,12);
      }
      const u=eye.x-p.x,v=eye.z-p.z;
      switch(p.id) {
        case 'observatory':
          if(u<-5) return frame('星图',0,5.44,v<0?14.45:-14.45,11);
          return frame('星环',-9.48,9.61,0,17);
        case 'canal': {
          const side=v<-10||v>=0&&v<10 ? 1 : -1;
          return frame('灯船',u>0?-8.58:8.58,2.05,side*14.68,10);
        }
        case 'market':return frame('灯市',u>0?-8.4:8.4,3.12,v>0?-10.6:10.6,10);
        case 'archive':return frame('回声穹顶',0,10,0,16);
        case 'garden':return frame('果树',u>0?-8.57:8.57,3.9,v>0?-8.57:8.57,10);
        case 'dock': {
          const sign=u+v>0?-1:1;
          return frame('检修车',sign*8.68,3.46,sign*8.77,11);
        }
      }
    }
    return null;
  }

  const markup=`<style>
#nd-photo{--ink:#07141c;--key:#dcff52;--aqua:#6fffee;--unit:clamp(10px,2.4vw,34px);color:#f1f7f2;background:none;position:fixed;inset:0;z-index:80;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:0;overflow:hidden;font:14px/1.4 var(--nd-cn,"Microsoft YaHei",sans-serif);user-select:none;letter-spacing:.03em;font-variant-numeric:tabular-nums;text-shadow:0 1px 4px #020d1d}
#nd-photo[open]{display:block}
#nd-photo::backdrop{background:none}
#nd-photo [hidden],#nd-photo.clean .tools,#nd-photo.clean .thirds{display:none!important}
#nd-photo .sight{position:absolute;inset:0;cursor:grab;touch-action:none}
#nd-photo .sight:active{cursor:grabbing}
#nd-photo .mask{position:absolute;pointer-events:none;box-shadow:0 0 0 120vmax #030911f5}
#nd-photo .thirds{position:absolute;inset:0;overflow:hidden;box-shadow:inset 0 0 0 1px #e9fff693}
#nd-photo .thirds:before,#nd-photo .thirds:after{content:"";position:absolute;border:solid #f3f9ef73;filter:drop-shadow(0 1px 1px #02091888)}
#nd-photo .thirds:before{inset:33.333% 0;border-width:1px 0}
#nd-photo .thirds:after{inset:0 33.333%;border-width:0 1px}
#nd-photo header,#nd-photo footer{position:absolute;left:0;right:0;pointer-events:none;display:flex;align-items:center}
#nd-photo header{top:0;padding:var(--unit);padding-bottom:46px;gap:12px;justify-content:space-between;background:linear-gradient(#06121ee8,transparent)}
#nd-photo .title{display:flex;align-items:center;gap:13px}
#nd-photo .title:before{content:"";width:7px;height:28px;transform:skew(-19deg);background:var(--key);margin:0 4px}
#nd-photo strong{font-size:clamp(16px,1.6vw,24px);letter-spacing:.12em}
#nd-photo small{font:600 12px/1.45 var(--nd-mono,Consolas,monospace);color:var(--aqua);letter-spacing:.11em}
#nd-photo .meta{display:flex;gap:10px;align-items:center}
#nd-photo .read{padding:7px 11px;background:#0b1824d9;font:600 14px/1.5 var(--nd-mono,Consolas,monospace);white-space:nowrap}
#nd-photo footer{bottom:0;flex-direction:column;gap:10px;padding:48px 9px var(--unit);background:linear-gradient(transparent,#06121ee6 55%)}
#nd-photo .strip{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;max-width:min(100%,980px)}
#nd-photo button,#nd-photo .zoom{display:flex;align-items:center;justify-content:center;gap:7px;min-height:42px;min-width:42px;padding:0 13px;border:1px solid #9fc0cf42;background:#081622ef;color:inherit;font:600 14px/1 var(--nd-cn,sans-serif);text-shadow:none}
#nd-photo button{pointer-events:auto;cursor:pointer}
#nd-photo button:focus-visible{outline:2px solid #fff;outline-offset:1px}
#nd-photo button:hover,#nd-photo button:focus-visible,#nd-photo button[aria-pressed=true]{color:var(--aqua);background:#122e3a;border-color:#6fffeeb0}
#nd-photo kbd{font:600 12px var(--nd-mono,Consolas,monospace);color:var(--aqua)}
#nd-photo [data-action=save]{padding:0 20px;background:var(--key);color:var(--ink);border:0;letter-spacing:.06em}
#nd-photo [data-action=save]:hover,#nd-photo [data-action=save]:focus-visible{background:#efffae;color:var(--ink)}
#nd-photo [aria-disabled=true]{opacity:.75;cursor:progress}
#nd-photo .zoom{min-width:62px;padding:0 6px;color:#fff;font:700 15px var(--nd-mono,monospace)}
#nd-photo .strip .scale{font:500 21px var(--nd-mono,monospace);padding:0}
#nd-photo .tip{font-size:13px;background:#041425cc;padding:4px 11px;text-align:center}
#nd-photo .flash{position:absolute;inset:auto 0 23%;text-align:center;pointer-events:none}
#nd-photo .flash:not(:empty){margin:auto;width:fit-content;max-width:90%;padding:9px 14px;background:#04111af2;color:var(--aqua);border-left:2px solid var(--aqua)}
#nd-photo.clean header{background:none;justify-content:end}
#nd-photo.clean [data-action=chrome]{opacity:.48}
#nd-photo.clean [data-action=chrome]:hover,#nd-photo.clean [data-action=chrome]:focus-visible{opacity:1}
@media(max-width:850px),(max-height:510px){
 #nd-photo{--unit:12px} #nd-photo .strip kbd{display:none}
 #nd-photo button{padding:0 8px;min-height:38px;min-width:36px;font-size:13px}
 #nd-photo .read{font-size:12px;padding:5px 7px}
 #nd-photo .meta,#nd-photo .title{gap:7px}
 #nd-photo .flash{bottom:34%}
}
@media(max-width:640px){
 #nd-photo .title small,#nd-photo .tip{display:none}
 #nd-photo header{align-items:start;flex-wrap:wrap;justify-content:space-between;gap:5px}
 #nd-photo .read{position:absolute;top:58px;left:12px}
 #nd-photo .strip{max-width:407px}
}
@media(max-height:390px){#nd-photo .tip{display:none}#nd-photo .flash{bottom:45%}}
</style>
<div class="sight" aria-hidden="true"><div class="mask"><div hidden class="thirds"></div></div></div>
<header>
  <div class="title tools"><strong></strong><small>街头摄影<br><span class="stamp"></span></small></div>
  <div class="meta">
    <div class="read tools" aria-label="取景方向、仰角和画幅大小" aria-live="polite"></div>
    <button data-action="chrome" aria-expanded="true">净屏 <kbd>H</kbd></button>
    <button class="tools" data-action="exit">返回 <kbd>Esc</kbd></button>
  </div>
</header>
<footer class="tools">
  <div class="tip" id="nd-photo-help">拖动或方向键转动 · 滚轮或 ± 变焦 · 按住 Shift 微调 · 仅导出游戏画面</div>
  <div class="strip">
    <button data-action="out" class="scale" aria-label="缩小">−</button>
    <span class="zoom" aria-label="变焦倍数"></span>
    <button data-action="in" class="scale" aria-label="放大">+</button>
    <button data-action="crop" title="切换画幅"><span></span><kbd>C</kbd></button>
    <button data-action="grid" aria-pressed="false">网格 <kbd>G</kbd></button>
    <button data-action="aim"><span></span><kbd>L</kbd></button>
    <button data-action="reset">复位 <kbd>R</kbd></button>
    <button data-action="save">保存 PNG</button>
  </div>
</footer>
<div class="flash" role="status"></div>`;

  class CityPhoto {
    constructor({renderer,scene,camera}) {
      this.renderer=renderer;
      this.scene=scene;
      this.camera=camera;
      this.s=null;
    }
    get active(){return this.s!==null;}
    open(opts={}) {
      const canvas=this.renderer.domElement,source=this.camera;
      if(this.s || !canvas || canvas!==document.getElementById('game') ||
         !canvas.width || !canvas.height || this.renderer.getContext()?.isContextLost?.())return false;
      // Camera.clone() in r159 ignores the recursive argument.
      const lens=new window.THREE.PerspectiveCamera().copy(source,false);
      lens.rotation.copy(source.rotation);
      const target=subject(opts,lens.position);
      const panel=document.createElement('dialog');
      panel.id='nd-photo';
      panel.setAttribute('aria-label','街头摄影');
      panel.setAttribute('aria-modal','true');
      panel.setAttribute('aria-describedby','nd-photo-help');
      panel.innerHTML=markup;
      const q=name=>panel.querySelector(name);
      const button=name=>q('[data-action="'+name+'"]');
      const hud=document.getElementById('overlay');
      const s=this.s={canvas,panel,lens,hud,target,button,q,focus:document.activeElement,
        hidden:hud?.hidden,onClose:opts.onClose,baseFov:source.fov,
        rotation:source.rotation.clone(),grid:false,clean:false,crop:0,
        drag:null,draw:0,flash:0,busy:false,mask:q('.mask'),sight:q('.sight'),
        label:target?.place||opts.district||'霓城',clock:opts.clock||''};
      q('strong').textContent=s.label;
      q('.stamp').textContent='ND // '+s.clock;
      if(target)q('[data-action=aim] span').textContent='对准'+target.name;
      else button('aim').hidden=true;
      s.lost=()=>this.close(false);
      s.blur=()=>{s.drag=null;};
      canvas.addEventListener('webglcontextlost',s.lost);
      window.addEventListener('blur',s.blur);
      panel.addEventListener('cancel',e=>{e.preventDefault();this.close();});
      panel.addEventListener('close',()=>{if(this.s===s)this.close();});
      panel.addEventListener('keydown',e=>this.keys(e));
      for(const b of panel.querySelectorAll('button')) {
        b.type='button';
        b.addEventListener('click',e=>{
          if(this.s!==s)return;
          if(b.dataset.action==='save') {
            this.download(e);
          } else this.command(b.dataset.action);
        });
      }
      s.sight.addEventListener('pointerdown',e=>{
        if(e.button!==0 || !e.isPrimary || s.drag)return;
        s.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
        try{s.sight.setPointerCapture(e.pointerId);}catch(_){s.drag=null;}
      });
      s.sight.addEventListener('pointermove',e=>{
        const d=s.drag;
        if(!d || e.pointerId!==d.id)return;
        const scale=(e.shiftKey ? .25 : 1)*2*Math.tan(lens.fov*DEG*.5)/Math.max(1,s.sight.clientHeight);
        const dx=e.clientX-d.x,dy=e.clientY-d.y;
        d.x=e.clientX;d.y=e.clientY;
        this.turn(clamp(dx*scale,-.38,.38),clamp(dy*scale,-.38,.38));
      });
      for(const name of ['pointerup','pointercancel','lostpointercapture'])
        s.sight.addEventListener(name,e=>{if(s.drag?.id===e.pointerId)s.drag=null;});
      s.sight.addEventListener('wheel',e=>{
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        e.preventDefault();
        const amount=e.deltaY*(e.deltaMode===0 ? .0015 : .09)*(e.shiftKey ? .25 : 1);
        this.zoom(-clamp(amount,-.28,.28));
      },{passive:false});
      if(hud)hud.hidden=true;
      document.body.append(panel);
      try{panel.showModal();}catch(_){panel.setAttribute('open','');}
      button('reset').focus({preventScroll:true});
      return this.render();
    }
    state() {
      const s=this.s;
      if(!s)return null;
      const {lens,crop,canvas}=s;
      return {yaw:lens.rotation.y,pitch:lens.rotation.x,fov:lens.fov,
        grid:s.grid,clean:s.clean,crop,...bounds(canvas.width,canvas.height,crop),
        subject:s.target?.name||null,place:s.label,saving:s.busy};
    }
    keys(e) {
      const s=this.s;
      if(!s || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing)return;
      if(e.key==='Tab') {
        e.preventDefault();
        const list=[...s.panel.querySelectorAll('button')].filter(b=>!b.hidden&&b.getClientRects().length);
        const i=list.indexOf(document.activeElement);
        list[(i+(e.shiftKey?-1:1)+list.length)%list.length]?.focus();
        return;
      }
      if(e.key==='Enter'||e.key===' ') {
        if(e.repeat)e.preventDefault(); // Do not queue a burst of downloads.
        return;
      }
      const cmd={KeyC:'crop',KeyG:'grid',KeyH:'chrome',KeyL:'aim',KeyR:'reset',
        KeyK:'exit',Escape:'exit',Equal:'in',NumpadAdd:'in',Minus:'out',NumpadSubtract:'out'}[e.code];
      if(e.key.startsWith('Arrow')) {
        e.preventDefault();
        const delta=s.lens.fov*DEG*(e.shiftKey ? .009 : .056);
        this.turn(e.key==='ArrowRight'?delta:e.key==='ArrowLeft'?-delta:0,
          e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0);
      } else if(cmd) {
        e.preventDefault();
        if(cmd==='in'||cmd==='out')this.zoom((cmd==='in'?1:-1)*(e.shiftKey ? .03 : .14));
        else if(!e.repeat)this.command(cmd);
      }
    }
    command(action) {
      const s=this.s;
      if(!s)return;
      const {lens,q,button,target}=s;
      switch(action) {
        case 'exit':this.close();return;
        case 'chrome':
          s.clean=!s.clean;
          s.panel.classList.toggle('clean',s.clean);
          button('chrome').innerHTML=s.clean?'显示工具 <kbd>H</kbd>':'净屏 <kbd>H</kbd>';
          button('chrome').setAttribute('aria-expanded',String(!s.clean));
          button('chrome').focus({preventScroll:true});return;
        case 'grid':
          q('.thirds').hidden=s.grid;
          s.grid=!s.grid;button('grid').setAttribute('aria-pressed',String(s.grid));return;
        case 'crop':s.crop=(s.crop+1)%formats.length;this.readout();return;
        case 'reset':
          lens.rotation.copy(s.rotation);lens.fov=s.baseFov;s.crop=0;break;
        case 'in':case 'out':this.zoom(action==='in' ? .14 : -.14);return;
        case 'aim':{
          if(!target)return;
          const dx=target.x-lens.position.x,dz=target.z-lens.position.z;
          const dy=target.y-lens.position.y,distance=Math.hypot(dx,dz);
          lens.rotation.set(clamp(Math.atan2(dy,distance),-1.48,1.48),
            distance<.05?s.rotation.y:Math.atan2(-dx,-dz),0,'YXZ');
          const {w,h}=bounds(s.canvas.width,s.canvas.height,s.crop);
          const fraction=Math.max(.1,Math.min(w,h)/s.canvas.height);
          this.setFov(target.span/(2*Math.max(1,Math.hypot(distance,dy))*fraction));
          break;
        }
        default:return;
      }
      this.queue();
    }
    turn(dx,dy) {
      const s=this.s;
      if(!s)return;
      const r=s.lens.rotation;
      r.set(clamp(r.x-dy,-1.48,1.48),(r.y-dx)%(Math.PI*2),0,'YXZ');
      this.queue();
    }
    setFov(tan) {this.s.lens.fov=clamp(2*Math.atan(tan)/DEG,17,94);}
    zoom(amount) {
      const s=this.s;
      if(!s)return;
      this.setFov(Math.tan(s.lens.fov*DEG*.5)*Math.exp(-amount));
      this.queue();
    }
    readout() {
      const {canvas,lens,mask,crop,baseFov,q}=this.s;
      const {x,y,w,h}=bounds(canvas.width,canvas.height,crop);
      const heading=(Math.round(-lens.rotation.y/DEG)%360+360)%360;
      const direction=['北','东北','东','东南','南','西南','西','西北'][Math.round(heading/45)%8];
      const elevation=Math.round(lens.rotation.x/DEG);
      const zoom=Math.tan(baseFov*DEG*.5)/Math.tan(lens.fov*DEG*.5);
      q('.zoom').textContent=zoom.toFixed(2)+'×';
      q('.read').textContent=direction+' '+String(heading).padStart(3,'0')+'°  ·  '+
        (elevation>0?'+':'')+elevation+'°  /  '+w+'×'+h;
      q('[data-action=crop] span').textContent=formats[crop][0];
      Object.assign(mask.style,{left:x/canvas.width*100+'%',top:y/canvas.height*100+'%',
        width:w/canvas.width*100+'%',height:h/canvas.height*100+'%'});
    }
    queue() {
      const s=this.s;
      if(!s.draw)s.draw=requestAnimationFrame(()=>{
        s.draw=0;
        if(s===this.s)this.render();
      });
    }
    render() {
      const s=this.s;
      if(!s)return false;
      if(s.draw){cancelAnimationFrame(s.draw);s.draw=0;}
      const {renderer,camera,scene}=this,{lens,canvas}=s;
      if(!canvas.width || !canvas.height || renderer.getContext()?.isContextLost?.()) {
        this.close(false);return false;
      }
      lens.aspect=camera.aspect;
      lens.updateProjectionMatrix();
      // Keep camera-local hands and scooter instrumentation out of the shot.
      // Do not mutate individual objects' visibility, pose or simulation state.
      const visible=camera.visible;
      let ok=false;
      try{camera.visible=false;renderer.render(scene,lens);ok=true;}
      catch(_){/* Stay in pause on a failed draw. */}
      finally{camera.visible=visible;}
      if(!ok){this.close(false);return false;}
      this.readout();return true;
    }
    message(s,text) {
      if(this.s!==s)return;
      clearTimeout(s.flash);
      const line=s.q('.flash');
      line.textContent=text;
      s.flash=setTimeout(()=>{line.textContent='';},2800);
    }
    download(event) {
      const s=this.s;
      if(!s||s.busy||!event?.isTrusted||event.currentTarget!==s.button('save')||!this.render())return;
      // Re-render synchronously inside the button gesture. With a normal
      // non-preserved WebGL buffer, a later task may otherwise encode black.
      const {canvas,crop,button}=s,{x,y,w,h}=bounds(canvas.width,canvas.height,crop);
      const failed='未能导出 PNG，请重试或检查浏览器下载设置。';
      const done=text=>{
        s.busy=false;button('save').removeAttribute('aria-disabled');this.message(s,text);
      };
      s.busy=true;button('save').setAttribute('aria-disabled','true');
      const place=s.label.replace(/[^\u3400-\u9fffA-Za-z0-9_-]/g,'').slice(0,20);
      const name='NEON-DRIFT_'+place+'_'+s.clock.replace(/\D/g,'').slice(0,4)+'_'+w+'x'+h+'.png';
      try {
        let image=canvas;
        if(w!==canvas.width || h!==canvas.height) {
          image=document.createElement('canvas');image.width=w;image.height=h;
          image.getContext('2d',{alpha:false}).drawImage(canvas,x,y,w,h,0,0,w,h);
        }
        image.toBlob(blob=>{
          if(this.s!==s)return;
          if(!blob?.size || blob.type!=='image/png'){done(failed);return;}
          let url,link;
          try {
            url=URL.createObjectURL(blob);
            link=document.createElement('a');link.download=name;link.href=url;link.hidden=true;
            s.panel.append(link);link.click();done('已请求下载  ·  '+name);
          } catch(_){done(failed);}
          finally {
            link?.remove();
            if(url)setTimeout(()=>URL.revokeObjectURL(url),10000);
          }
        },'image/png');
      } catch(_){done(failed);}
    }
    close(normal=true) {
      const s=this.s;
      if(!s)return;
      this.s=null;
      if(s.draw)cancelAnimationFrame(s.draw);
      clearTimeout(s.flash);
      s.canvas.removeEventListener('webglcontextlost',s.lost);
      window.removeEventListener('blur',s.blur);
      if(s.hud)s.hud.hidden=s.hidden;
      if(s.panel.open)s.panel.close?.();
      s.panel.remove();
      if(s.focus?.isConnected)s.focus.focus({preventScroll:true});
      if(normal) {
        // Restore the original frozen view too, when returning to pause.
        try{this.renderer.render(this.scene,this.camera);}catch(_){return;}
        s.onClose?.();
      }
    }
  }
  window.CityPhoto=CityPhoto;
})();
