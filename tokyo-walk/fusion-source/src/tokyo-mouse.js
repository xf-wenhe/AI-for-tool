// Pointer motion over the canvas, not Pointer Lock. Absolute position
// establishes a baseline on every re-entry; browser chrome and controls stay usable.
export class MouseLook {
  constructor(canvas,state,mode,available,look,edgeHint) {
    Object.assign(this,{canvas,state,mode,available,look,edgeHint});
    this.free=false;this.paused=false;this.edge=0;this.edgeAt=0;this.edgeVisible=0;
    this.last=null;this.canvasOnly=false;
    canvas.addEventListener('pointerdown',event=>this.down(event));
    canvas.addEventListener('pointermove',event=>this.move(event));
    canvas.addEventListener('pointerleave',e=>{
      if(e.pointerType!=='mouse')return;
      const owner=state.dragPointer;
      if(owner!==null&&e.pointerId!==owner)return;
      // Only a captured mouse drag may continue outside. Re-entry otherwise
      // starts a fresh baseline, even if no hover occurred before the press.
      if(owner===null||this.free||!canvas.hasPointerCapture?.(owner))this.clear();
    });
    canvas.addEventListener('pointerup',event=>{
      if(event.pointerId!==state.dragPointer)return;
      if(this.free)this.endDrag();else this.clear();
    });
    canvas.addEventListener('pointercancel',e=>{
      if(e.pointerType==='mouse'&&(state.dragPointer===null||e.pointerId===state.dragPointer))this.clear();
    });
    canvas.addEventListener('lostpointercapture',e=>{
      if(e.pointerId===state.dragPointer)this.clear();
    });
    window.addEventListener('resize',()=>this.clear());
  }
  endDrag() {
    const id=this.state.dragPointer,local=this.canvasOnly;
    this.state.drag=false;this.state.dragPointer=null;this.canvasOnly=false;
    if(!local&&id!==null&&this.canvas.hasPointerCapture?.(id))this.canvas.releasePointerCapture(id);
  }
  clear() {
    this.endDrag();this.last=null;
    this.hover(false);this.setEdge(0);
  }
  togglePause(value) {
    if(value===this.paused)return;
    this.paused=value;this.clear();
  }
  hover(show) {
    if(show===this.free)return;
    this.free=show;this.canvas.classList.toggle('mouse-look',show);
  }
  setEdge(dir) {
    if(dir===this.edge)return;
    this.edge=dir;this.edgeAt=performance.now();
    if(!dir)this.showEdge(0);
  }
  showEdge(dir) {
    if(dir===this.edgeVisible)return;
    this.edgeVisible=dir;
    if(dir)this.edgeHint.dataset.side=dir>0?'right':'left';
    else this.edgeHint.removeAttribute('data-side');
  }
  direct() {return !this.paused&&this.available()&&this.mode()==='direct';}
  localMouseEvent(e) {
    const doc=this.canvas.ownerDocument;
    return e.isTrusted&&e.target===this.canvas&&doc&&!doc.hidden&&doc.hasFocus()&&!this.canvas.hasPointerCapture?.(e.pointerId);
  }
  down(e,canvasOnly=false) {
    if(e.pointerType!=='mouse'||e.button!==0||this.paused||!this.available())return;
    const direct=this.direct();
    this.state.drag=true;this.state.dragPointer=e.pointerId;this.canvasOnly=canvasOnly&&!direct;
    this.last={x:e.clientX,y:e.clientY};
    if(!direct&&!this.canvasOnly){try{this.canvas.setPointerCapture(e.pointerId);}catch{}}
    e.preventDefault();
  }
  move(e) {
    if(e.pointerType!=='mouse')return;
    if(this.paused||!this.available()){this.clear();return;}
    const direct=this.direct(),dragged=this.state.dragPointer===e.pointerId;
    if(!direct){
      // A secondary button can keep the pointer active after primary release.
      // Chord changes use pointermove, not an extra pointerdown/up pair.
      if(dragged&&this.canvasOnly&&(!this.localMouseEvent(e)||!Number.isInteger(e.buttons))){this.clear();return;}
      if(dragged&&Number.isInteger(e.buttons)&&!(e.buttons&1)){this.clear();return;}
      if(!dragged){
        // Only a fresh primary transition can acquire this drag, never a held
        // button entering the canvas after blur, cancellation or capture loss.
        if(this.state.dragPointer===null&&e.button===0&&(e.buttons&1)){
          // When a new primary edge arrives with right already held, a canvas-local
          // drag is enough. A held move never starts or restores this drag.
          const local=e.isTrusted&&e.buttons===3;
          if(!local||this.localMouseEvent(e))this.down(e,local);
          else this.clear();
        }else this.clear();
        return;
      }
    }
    // Capture exists only in the explicit drag mode. Ordinary hover respects
    // the canvas boundary, real settings/buttons and the browser window.
    this.hover(direct);
    const last=this.last,x=e.clientX,y=e.clientY;
    this.last={x,y};
    if(!last)return;
    const dx=x-last.x,dy=y-last.y;
    if(dx||dy)this.look(dx,dy);
    if(!direct)return;
    const width=window.innerWidth;
    const band=Math.max(10,Math.min(20,Math.round(width*.013)));
    const at=x<band?-1:x>=width-band?1:0;
    if(at&&dx*at>=1)this.setEdge(at);
    else if(at!==this.edge||at*dx<0||!at)this.setEdge(0);
  }
  update(dt,now) {
    if(!this.direct()){if(this.free)this.clear();return;}
    if(!this.edge||!this.last||now-this.edgeAt<160)return;
    // Near the edge, turn gently only after an outward movement and dwell.
    // Returning inwards releases immediately, as do menu, blur or Escape.
    this.showEdge(this.edge);
    const ramp=Math.min(1,(now-this.edgeAt-160)/240);
    if(ramp>0)this.look(this.edge*(290+220*ramp)*dt,0);
  }
}


// Real browser Pointer Lock. No fullscreen, raw-input option, permission
// override, or implicit retries. A successful request alone can enable
// movement; a lost lock never re-arms itself.
export class ImmersiveLook {
  constructor(canvas,{available,look,report,reset,onRelease}) {
    Object.assign(this,{canvas,available,look,report,reset,onRelease});
    this.pending=null;this.engaged=false;this.focusFrame=0;this.waitingFocus=false;this.unexpectedAt=-Infinity;
    this.status='idle';
    document.addEventListener('pointerlockchange',()=>this.changed());
    document.addEventListener('pointerlockerror',()=>this.fail(this.pending));
    document.addEventListener('mousemove',e=>{
      if(!this.active||!this.available()||!document.hasFocus()||!e.isTrusted||e.target!==this.canvas)return;
      if(e.movementX||e.movementY)this.look(e.movementX,e.movementY);
    });
  }
  get active(){return this.engaged&&document.pointerLockElement===this.canvas;}
  get busy(){return !!this.pending||document.pointerLockElement===this.canvas;}
  get waitingForBrowser(){return !!this.pending&&!this.pending.cancelled||this.waitingFocus;}
  announce(status){this.status=status;this.report(status);}
  request(){
    if(this.busy||!this.available())return;
    if(typeof this.canvas.requestPointerLock!=='function'){
      this.announce('unavailable');return;
    }
    if(navigator.userActivation&&!navigator.userActivation.isActive)return;
    this.reset();
    const attempt=this.pending={cancelled:false};
    this.announce('requesting');
    try{
      const result=this.canvas.requestPointerLock();
      // Chromium may return a promise; older implementations return void.
      // Do not call it a second time under any failure mode.
      result?.catch?.(()=>this.fail(attempt));
    }catch{this.fail(attempt);}
  }
  fail(attempt){
    if(!attempt||this.pending!==attempt)return;
    this.pending=null;this.engaged=false;this.stopWaitingFocus();this.reset();
    this.announce(attempt.cancelled?'released':'declined');
  }
  release(){
    if(!this.busy&&!this.engaged)return;
    this.engaged=false;this.stopWaitingFocus();
    if(this.pending)this.pending.cancelled=true;
    this.reset();this.announce(this.pending?'cancelled':'released');
    if(document.pointerLockElement===this.canvas)document.exitPointerLock();
  }
  stopWaitingFocus(){
    this.waitingFocus=false;
    if(this.focusFrame){cancelAnimationFrame(this.focusFrame);this.focusFrame=0;}
  }
  waitForFocus(){
    // A grant and the focus return can arrive in either order. Keep the
    // accepted lock but ignore movement until the game actually has focus.
    this.waitingFocus=true;this.announce('focus-return');
    const deadline=performance.now()+1800;
    const check=()=>{
      this.focusFrame=0;
      if(!this.waitingFocus)return;
      if(document.pointerLockElement!==this.canvas||!this.available()){
        this.release();this.onRelease();return;
      }
      if(document.hasFocus()){
        this.stopWaitingFocus();this.engaged=true;this.announce('active');return;
      }
      if(performance.now()>deadline){this.release();this.onRelease();return;}
      this.focusFrame=requestAnimationFrame(check);
    };
    this.focusFrame=requestAnimationFrame(check);
  }
  changed(){
    if(document.pointerLockElement===this.canvas){
      const attempt=this.pending;
      this.pending=null;this.reset();
      if(!attempt||attempt.cancelled||!this.available()){
        this.engaged=false;this.announce('released');document.exitPointerLock();
        return;
      }
      this.waitForFocus();return;
    }
    if(this.engaged||this.waitingFocus){
      this.stopWaitingFocus();
      this.engaged=false;this.unexpectedAt=performance.now();
      this.reset();this.announce('released');
      this.onRelease();
    }else if(!this.pending){
      this.report(this.status);
    }
  }
}
