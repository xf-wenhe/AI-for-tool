import { CHANNELS, cookStage, homeAction, lineClear, loadHome, mealName, roomState, saveHome, segmentDistanceSquared } from 'city/tokyo-home-logic';
import { fridgeVisual, kitchenVisual, showerVisual, tvVisual } from 'city/tokyo-home-props';
const $=id=>document.getElementById(id);
const NAV_GROUPS=new Set(['tv','remote','valve','towel','fridge','prep','stove','serve']);
const SHUT=1.64;
// Routed points are suggestions in the same canonical room as ordinary floor
// signs, not teleports; the existing path planner still checks every wall.
export function fixtureStops(building){
  return (building.interior?.userData.home?.targets??[]).filter(t=>NAV_GROUPS.has(t.id)).map(t=>{
    const x=t.nx*t.nav+t.nz*t.tangent,z=t.nz*t.nav-t.nx*t.tangent;
    const u=building.interior.userData.home.units;
    return {key:'fixture-'+t.id,label:t.label+' · 可用',x:building.x+(t.x+x)/(u?.sx??1),
      z:building.z+(t.z+z)/(u?.sz??1),yaw:Math.atan2(x,z)};
  });
}
function storage(){try{return globalThis.localStorage;}catch{return null;}}
export class RoomActions {
  constructor({city,state,prefs,available,stopWalking,suspend,resume,syncPrompt}){
    Object.assign(this,{city,state,prefs,available,stopWalking,suspend,resume,syncPrompt});
    this.store=storage();this.model=loadHome(this.store);this.key='';this.fixtures=null;
    this.water=false;this.wet=0;this.sprayTime=0;this.task=null;
    this.fridgeOpen=false;this.panelTarget=null;this.phase=0;this.notice=0;this.lastWet=false;
    this.dialog=$('fixture-panel');this.statusNode=$('fixture-notice');this.wetNode=$('wet-status');
    $('fixture-close').addEventListener('click',()=>this.close());
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
  }
  room(){
    const city=this.city;
    if(!city.insidePhysical||city.onIndoorStair||city.ride||city.deck||this.state.overpassY!==null)return null;
    const active=city.active, fixtures=active?.interior?.userData.home, source=city.insideSource;
    return fixtures&&source?{active,fixtures,key:source.id+':'+city.floor}:null;
  }
  sync(){
    const ctx=this.room();
    if(this.fixtures!==(ctx?.fixtures??null)||this.key!==(ctx?.key??'')){
      if(this.fixtures){
        if(this.fixtures.shower)showerVisual(this.fixtures.shower,false,0,true);
        if(this.fixtures.fridge){this.fixtures.fridge.angle=0;this.fixtures.fridge.hinge.rotation.y=0;}
        if(this.fixtures.stove)kitchenVisual(this.fixtures.stove,roomState(this.model,this.key),null);
      }
      this.fixtures=ctx?.fixtures??null;this.key=ctx?.key??'';
      this.water=false;this.fridgeOpen=false;this.task=null;this.sprayTime=0;
      if(this.panelTarget)this.close(false);
      this.paint();
    }
    return ctx;
  }
  player(ctx,x=this.state.x,z=this.state.z){
    const q=this.city.toRoom(x,z,this.state.yaw);
    const unit=ctx.fixtures.units;
    return {x:(q.x-ctx.active.x)*(unit?.sx??1),z:(q.z-ctx.active.z)*(unit?.sz??1),yaw:q.yaw};
  }
  probe(){
    if(!this.available()||!this.state.running)return null;
    const ctx=this.sync();if(!ctx)return null;
    const q=this.player(ctx), fit=this.city.passage;
    const u=ctx.fixtures.units,dxFit=u?1:fit?.sx??1,dzFit=u?1:fit?.sz??1;
    const forwardX=-Math.sin(q.yaw),forwardZ=-Math.cos(q.yaw);
    const readPitch=this.state.pitch??0,pitchWeight=Math.cos(readPitch);
    const config=roomState(this.model,this.key);
    let best=null,bestScore=.58;
    for(const t of ctx.fixtures.targets){
      if(t.id==='shelves'&&(!this.fridgeOpen||ctx.fixtures.fridge.angle<1.4))continue;
      const dx=(t.x-q.x)*dxFit,dz=(t.z-q.z)*dzFit,d=Math.hypot(dx,dz);
      if(d>t.range||d<.09||-(dx*t.nx+dz*t.nz)/d<.31)continue;
      const moveY=(t.y-1.67)*(ctx.active.interior.scale.y??1);
      const gaze=(pitchWeight*(dx*forwardX+dz*forwardZ)+Math.sin(readPitch)*moveY)/Math.hypot(d,moveY);
      const score=gaze-d*.051;
      if(score<=bestScore)continue;
      const a=ctx.active,ux=u?.sx??1,uz=u?.sz??1;
      if(!lineClear(q.x/ux+a.x,q.z/uz+a.z,t.x/ux+a.x,t.z/uz+a.z,a.roomColliders??[]))continue;
      bestScore=score;best=t;
    }
    if(!best)return null;
    const texts={
     tv:config.tv?'关闭电视 · '+CHANNELS[config.channel]:'打开电视',
     remote:'拿起遥控器 · 调台和字幕',fridge:this.fridgeOpen?'关上冰箱':'拉开冰箱',
     shelves:'查看搁架 · 取出或放回',valve:this.water?'关掉淋浴':'打开淋浴',
     towel:this.wet>0?'用毛巾擦干':'毛巾 · 干燥',prep:'料理托盘 · 放入或取回备料',
     stove:this.task?'灶台 · '+cookStage(this.task).name:'使用灶台 · 调整火候',serve:config.dish?'端走'+mealName(config.dish):'查看出餐盘'
    };
    return {target:best,text:texts[best.id]};
  }
  prompt(){return this.probe()?.text??'';}
  apply(action,grade){
    const result=homeAction(this.model,this.key,action,grade);
    if(result.ok){
      this.model=result.model;
      const ok=saveHome(this.store,this.model);
      this.say(result.msg+(ok?'':'（仅此会话保留）'));
      this.paint();
    }else this.say(result.msg);
    return result.ok;
  }
  paint(){
    const f=this.fixtures;if(!f)return;
    const r=roomState(this.model,this.key);
    if(f.tv)tvVisual(f.tv,r,this.phase,true,this.prefs.steady);
    if(f.fridge)fridgeVisual(f.fridge,r);
    if(f.shower)showerVisual(f.shower,this.water,this.phase,this.prefs.steady);
    if(f.stove)kitchenVisual(f.stove,r,this.task);
  }
  say(message){
    this.statusNode.textContent=message;this.statusNode.hidden=false;this.notice=2.8;
    if(this.panelTarget)$('fixture-result').textContent=message;
  }
  use(){
    const p=this.probe();if(!p)return false;
    this.stopWalking();
    const id=p.target.id;
    if(id==='tv')this.apply('power');
    else if(id==='valve'){
      this.water=!this.water;this.sprayTime=0;
      this.paint();this.say(this.water?'水已打开，站到淋浴盘里就会淋湿':'水已关');
    }else if(id==='towel'){
      this.say(this.wet>0?'用毛巾擦干了':'毛巾干燥，你身上没有水');
      this.wet=0;this.sprayTime=0;this.updateWet();
    }else if(id==='fridge')this.toggleFridge();
    else if(id==='serve'){
      const r=roomState(this.model,this.key);
      if(r.dish)this.apply('dish-out');
      else this.say('尚未出餐，先在料理托盘配料');
    }else this.open(p.target);
    return true;
  }
  toggleFridge(){
    const ctx=this.sync(), view=ctx?.fixtures.fridge;if(!view)return;
    const q=this.player(ctx), scale=ctx.fixtures.units?1:Math.min(this.city.passage?.sx??1,this.city.passage?.sz??1);
    const radius=.34/scale,dx=q.x-view.x,dz=q.z-view.z;
    const a=Math.atan2(dz,dx);
    if(Math.hypot(dx,dz)<view.length+radius&&a>-.42&&a<SHUT+.42){
      this.say('退后一步，给冰箱门留出空间');return;
    }
    this.fridgeOpen=!this.fridgeOpen;this.say(this.fridgeOpen?'冰箱已开，面向搁架可取放物品':'冰箱已关');
  }
  footBlocked(x,z){
    // Check the current leaf segment. Passengers and non-occupied rooms never
    // ask for a door test. Opening is rejected if the player is in its sweep.
    const ctx=this.room(),v=ctx?.fixtures.fridge;
    if(!v||v.angle<.065)return false;
    const q=this.player(ctx,x,z),n=this.player(ctx);
    const r=.31/(ctx.fixtures.units?1:Math.min(this.city.passage?.sx??1,this.city.passage?.sz??1));
    const bx=v.x+Math.cos(v.angle)*v.length,bz=v.z+Math.sin(v.angle)*v.length;
    const d=segmentDistanceSquared(q.x,q.z,v.x,v.z,bx,bz);
    return d<r*r&&d<=segmentDistanceSquared(n.x,n.z,v.x,v.z,bx,bz)+1e-7;
  }
  open(target){
    this.panelTarget=target;this.panelKey=this.key;
    this.focusFrom=document.activeElement;$('fixture-result').textContent='';this.suspend();
    this.renderPanel();this.dialog.showModal();
    $('fixture-close').focus({preventScroll:true});
  }
  close(andResume=true){
    if(!this.panelTarget)return;
    this.panelTarget=null;this.panelKey=null;
    if(this.dialog.open)this.dialog.close();
    if(andResume)this.resume();
    if(this.focusFrom?.isConnected)this.focusFrom.focus({preventScroll:true});
    this.focusFrom=null;
  }
  handleKey(e){
    if(!this.panelTarget)return false;
    if(e.code==='Escape'){e.preventDefault();this.close();return true;}
    // Native dialog handles Tab, Enter and Space. Don't leak to world controls.
    return true;
  }
  renderPanel(){
    const t=this.panelTarget;if(!t)return;
    const title=$('fixture-title'), label=$('fixture-state'), ops=$('fixture-options');
    const r=roomState(this.model,this.key), b=this.model.bag, grade=cookStage(this.task);
    title.textContent=t.label;
    const add=(cmd,text,disabled=false)=>{
      const button=document.createElement('button');button.type='button';button.dataset.operation=cmd;
      button.textContent=text;button.disabled=disabled;button.onclick=()=>this.click(cmd);ops.append(button);
    };
    const selected=ops.contains(document.activeElement)?document.activeElement.dataset.operation:null;
    ops.replaceChildren();
    $('fixture-bag').textContent='随身袋　备料 '+b.raw+'／3 · '+mealName(b.meal);
    if(t.id==='remote'){
      label.textContent=r.tv?'正在播放 0'+(r.channel+1)+' · '+CHANNELS[r.channel]+(r.caption?' · 字幕开启':''):'电视已关';
      add('power',r.tv?'关闭电视':'打开电视');add('channel','切换频道',!r.tv);add('caption',r.caption?'隐藏字幕':'显示字幕',!r.tv);
    }else if(t.id==='shelves'){
      label.textContent='冰箱搁架　备料 '+r.stock+'／4 · 冷藏成品 '+mealName(r.cold);
      add('take','取一份备料',!r.stock||b.raw>=3);add('return','归还备料',!b.raw||r.stock>=4);
      add('cold-in','冷藏随身成品',!b.meal||!!r.cold);add('cold-out','取出冷藏成品',!r.cold||!!b.meal);
    }else if(t.id==='prep'){
      label.textContent=this.task?'正在加热，灶台可取消':r.tray?'托盘已备好：雨后街角的便当':'托盘是空的';
      add('prep','放入一份备料',!b.raw||r.tray||!!this.task);add('unprep','取回备料',!r.tray||b.raw>=3||!!this.task);
    }else if(t.id==='stove'){
      label.textContent=grade.phase==='idle'?(r.tray?'已配好备料 · 可开始':'请先在料理托盘配料'):grade.name;
      add('gentle','文火 · 可从容照看',!!this.task||!r.tray||!!r.dish);
      add('quick','快火 · 较易过火',!!this.task||!r.tray||!!r.dish);
      add('plate','关火装盘',!grade.grade||!!r.dish);
      add('cancel','取消加热 · 保留备料',!this.task);
    }
    if(selected)([...ops.children].find(n=>n.dataset.operation===selected&&!n.disabled)||$('fixture-close')).focus({preventScroll:true});
  }
  click(cmd){
    const ctx=this.sync();if(!ctx||ctx.key!==this.panelKey||!this.panelTarget)return;
    if(cmd==='gentle'||cmd==='quick'){
      const r=roomState(this.model,this.key);
      if(!this.task&&r.tray&&!r.dish){
        this.task={mode:cmd,elapsed:0,phase:'heating'};this.paint();this.close();this.say('已开始加热 · 照看灶台');
      }
      return;
    }
    if(cmd==='cancel'){
      if(this.task){this.task=null;this.paint();this.say('已关火，备料仍在托盘');}
    }else if(cmd==='plate'){
      if(this.task&&this.apply('plate',cookStage(this.task).grade)){this.task=null;this.paint();}
    }else this.apply(cmd);
    this.renderPanel();
  }
  updateWet(){
    const wet=this.wet>0;
    if(wet===this.lastWet)return;
    this.lastWet=wet;this.wetNode.hidden=!wet;
  }
  update(dt){
    const ctx=this.sync();
    if(this.notice>0){this.notice-=dt;if(this.notice<=0)this.statusNode.hidden=true;}
    if(!this.state.running)return;
    if(this.wet>0){this.wet=Math.max(0,this.wet-dt);this.updateWet();}
    if(!ctx)return;
    const f=ctx.fixtures, q=this.player(ctx),r=roomState(this.model,this.key);
    this.phase=(this.phase+dt)%262;
    if(f.tv&&r.tv){const t=f.targets[0];tvVisual(f.tv,r,this.phase,Math.hypot(q.x-t.x,q.z-t.z)<7.8,this.prefs.steady);}
    if(f.fridge){
      const v=f.fridge, goal=this.fridgeOpen?SHUT:0, left=goal-v.angle;
      if(Math.abs(left)>.0001){
        let next=v.angle+Math.sign(left)*Math.min(Math.abs(left),dt*3.4);
        // A later movement must not be dragged through an already-moving leaf.
        const endX=v.x+Math.cos(next)*v.length,endZ=v.z+Math.sin(next)*v.length;
        const r=.29/(f.units?1:Math.min(this.city.passage?.sx??1,this.city.passage?.sz??1));
        if(segmentDistanceSquared(q.x,q.z,v.x,v.z,endX,endZ)>=r*r){v.angle=next;v.hinge.rotation.y=-next;}
      }
    }
    if(f.shower&&this.water){
      const a=f.shower;
      showerVisual(a,true,this.phase,this.prefs.steady);
      const wetting=q.x>a.minX&&q.x<a.maxX&&q.z>a.minZ&&q.z<a.maxZ;
      this.sprayTime=wetting?this.sprayTime+dt:0;
      if(this.sprayTime>.38){this.wet=24;this.updateWet();}
    }
    if(f.stove&&this.task){
      const task=this.task;task.elapsed+=dt;
      const stage=cookStage(task);
      if(task.phase!==stage.phase){task.phase=stage.phase;kitchenVisual(f.stove,r,task);this.say('灶台 · '+stage.name);}
      if(task.elapsed>=25){this.task=null;this.paint();this.say('已自动关火，备料仍在托盘');}
    }
  }
  get stats(){
    const ctx=this.room(), r=ctx?roomState(this.model,ctx.key):null;
    return {key:ctx?.key??null,fixtures:ctx?.fixtures.targets.map(t=>t.id)??[],offer:this.probe()?.target.id??null,
      room:r?{...r}:null,fridgeAngle:ctx?.fixtures.fridge?.angle??null,water:this.water,wet:Math.round(this.wet*10)/10,
      cooking:cookStage(this.task),bag:{...this.model.bag}};
  }
}
