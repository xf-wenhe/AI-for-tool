// Run: node city-photo_test.cjs. Fake DOM, real Three cameras, no I/O.
'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.THREE=require('./vendor/three.min.js');
require('./world.js');
require('./city-photo.js');

const frames=new Map(),timers=new Map(),buttons=['chrome','exit','out','in','crop','grid','aim','reset','save'];
const logs={draws:0,blobs:[],copies:[],downloads:[],urls:0,revoked:0};
let sequence=0;
global.requestAnimationFrame=cb=>{frames.set(++sequence,cb);return sequence;};
global.cancelAnimationFrame=id=>frames.delete(id);
global.setTimeout=cb=>{timers.set(++sequence,cb);return sequence;};
global.clearTimeout=id=>timers.delete(id);
function flush(queue) {for(const [id,fn] of queue){queue.delete(id);fn();}}
global.URL={
  createObjectURL(blob){assert.equal(blob.type,'image/png');return 'blob:test/'+(++logs.urls);},
  revokeObjectURL(url){assert(url.startsWith('blob:test/'));logs.revoked++;}
};
class Element{
  constructor(kind) {
    this.kind=kind;this.map={};this.events={};this.attrs={};this.style={};
    this.hidden=false;this.isConnected=true;
    this.classList={toggle(){}};
  }
  querySelector(q) {
    q=q.replaceAll('"','');
    if(!this.map[q]) {
      const n=new Element(q);
      const match=q.match(/^\[data-action=(\w+)\]$/);
      if(match)n.dataset={action:match[1]};
      this.map[q]=n;
    }
    return this.map[q];
  }
  querySelectorAll(q){assert.equal(q,'button');return buttons.map(b=>this.querySelector('[data-action='+b+']'));}
  setAttribute(n,v){this.attrs[n]=v;}
  removeAttribute(n){delete this.attrs[n];}
  addEventListener(event,listener){this.events[event]=listener;}
  removeEventListener(event,listener){assert.equal(this.events[event],listener);delete this.events[event];}
  trigger(name,extra={}){this.events[name]({currentTarget:this,...extra});}
  append(node){this.last=node;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  focus(){document.activeElement=this;}
  remove(){this.isConnected=false;}
  getContext(id) {
    assert.equal(id,'2d');
    return {drawImage:(...args)=>logs.copies.push(args)};
  }
  click(){assert.equal(this.kind,'a');logs.downloads.push([this.download,this.href]);}
  toBlob(callback,type){assert.equal(type,'image/png');logs.blobs.push({src:this,callback});}
}
const host=new Element('window'),start=new Element('pause-button');
global.addEventListener=host.addEventListener.bind(host);
global.removeEventListener=host.removeEventListener.bind(host);
const canvas=new Element('game'),hud=new Element('overlay');
canvas.width=1280;canvas.height=720;
global.document={
  body:new Element('body'),activeElement:start,
  createElement:n=>new Element(n),
  getElementById(id){
    assert(['game','overlay'].includes(id));
    return id==='game'?canvas:hud;
  }
};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(66,1280/720,.045,375);
scene.add(camera);camera.add(new THREE.Group()); // player hands + mounted instruments
camera.position.set(128,1.58,-219);camera.rotation.set(-.09,.414,0,'YXZ');
const original={position:camera.position.clone(),rotation:camera.rotation.clone(),fov:camera.fov};
function unchanged() {
  assert.equal(camera.visible,true);
  assert.equal(camera.children.length,1);
  assert.deepEqual(camera.position,original.position);
  assert(camera.rotation.equals(original.rotation));
  assert.equal(camera.fov,original.fov);
}
const renderer={
  domElement:canvas,lost:false,fail:false,rendered:null,
  getContext(){return {isContextLost:()=>this.lost};},
  render(root,lens){
    logs.draws++;assert.equal(root,scene);this.rendered=lens;
    assert.equal(camera.visible,lens===camera);
    if(lens!==camera) {
      assert(!lens.children.length);
      assert.deepEqual(lens.position,camera.position);
      assert.equal(lens.aspect,camera.aspect);
      assert(lens.projectionMatrix.elements.every(Number.isFinite));
    }
    if(this.fail)throw Error('simulated device fault');
  }
};
let resumes=0;
const p=new CityPhoto({renderer,scene,camera});
const opts={places:CityWorld.places,x:128,z:-219,district:'星环中枢',clock:'19:45',onClose(){resumes++;}};
assert.equal(p.state(),null);assert(!p.active);
assert(p.open(opts));assert(!p.open(opts));assert.equal(logs.draws,1);
assert.equal(p.state().subject,'星环');assert(hud.hidden);
assert.equal(p.state().place,'天幕星台');unchanged();
const panel=document.body.last;
const key=(code,shiftKey=false)=>{
  let blocked=false;
  panel.trigger('keydown',{key:code,code,shiftKey,preventDefault(){blocked=true;}});
  assert(blocked,code);
};
key('KeyL');flush(frames);
const dir=renderer.rendered.getWorldDirection(new THREE.Vector3());
const target=new THREE.Vector3(123-9.48,9.61,-219).sub(camera.position).normalize();
assert(dir.dot(target)>.999999,'at west dial without moving player');
const prior=p.state();
key('ArrowRight');const step=prior.yaw-p.state().yaw;
key('ArrowLeft',true);assert(step>0 && prior.yaw-p.state().yaw>step*.7);
for(let n=0;n<300;n++){key('ArrowUp');key('Equal');key('ArrowRight');}
assert.equal(frames.size,1,'render burst coalesced into one frame');
assert.equal(p.state().fov,17);assert.equal(p.state().pitch,1.48);assert(Math.abs(p.state().yaw)<2*Math.PI);
for(let n=0;n<300;n++){key('ArrowDown');key('Minus');}
assert.equal(p.state().fov,94);assert.equal(p.state().pitch,-1.48);
key('KeyG');assert(p.state().grid);key('KeyH');assert(p.state().clean);key('KeyH');
key('KeyR');assert.equal(p.state().fov,original.fov);assert.equal(p.state().pitch,original.rotation.x);
for(const [w,h] of [[720,720],[1274,546],[576,720],[1280,720]]) {
  key('KeyC');assert.equal(p.state().w,w);assert.equal(p.state().h,h);
}
const save=()=>document.body.last.querySelector('[data-action=save]');
save().trigger('click',{isTrusted:false});
assert.equal(logs.blobs.length,0);assert.equal(logs.downloads.length,0);
assert.equal(logs.draws,2);unchanged();
const encode=()=>save().trigger('click',{isTrusted:true});
const blob={type:'image/png',size:123};
encode();encode();
assert.equal(logs.draws,3);assert.equal(frames.size,0);
assert.equal(logs.blobs.length,1);assert.equal(logs.blobs[0].src,canvas);
assert.equal(logs.downloads.length,0);logs.blobs[0].callback(blob);assert.equal(logs.downloads.length,1);
assert.equal(logs.downloads[0][0],'NEON-DRIFT_天幕星台_1945_1280x720.png');
key('KeyC');encode();assert.deepEqual(logs.copies[0],[canvas,280,0,720,720,0,0,720,720]);
logs.blobs[1].callback(null);assert(!p.state().saving);assert.equal(logs.downloads.length,1);
encode();logs.blobs[2].callback(blob);assert.equal(logs.downloads.length,2);
encode();key('Escape');assert.equal(resumes,1);assert.equal(document.activeElement,start);
assert(!hud.hidden);assert.equal(renderer.rendered,camera);unchanged();
assert(p.open(opts));
logs.blobs[3].callback(blob);assert.equal(logs.downloads.length,2,'cancel stale async encodes');
canvas.width=1037;canvas.height=571;camera.aspect=1037/571;
p.render();p.command('crop');assert.equal(p.state().x,233);
p.command('crop');assert.equal(p.state().w,1036);assert.equal(p.state().h,444);
p.command('in');canvas.trigger('webglcontextlost');flush(frames);
assert.equal(resumes,1);assert(!p.active&&!hud.hidden);unchanged();
renderer.fail=true;assert(!p.open(opts));unchanged();renderer.fail=false;
renderer.lost=true;assert(!p.open(opts));renderer.lost=false;
renderer.domElement=new Element('other-canvas');assert(!p.open(opts));renderer.domElement=canvas;
assert.equal(resumes,1);
for(const t of CityWorld.places) {
  const x=t.viewX??t.x,z=t.viewZ??t.z;
  camera.position.set(x,1.58,z);
  assert(p.open({...opts,x,z,onClose:null}));
  assert.equal(p.state().place,t.name);assert(p.state().subject);
  p.command('aim');flush(frames);
  assert(Number.isFinite(p.state().yaw));assert(Math.abs(p.state().pitch)<=1.48);
  p.close();assert(!p.active&&!hud.hidden);
}
assert(p.open({...opts,x:870,z:870}));assert.equal(p.state().subject,null);
p.command('aim');p.close();assert.equal(resumes,2);
flush(timers);assert.equal(logs.urls,2);assert.equal(logs.revoked,2);
assert.equal(frames.size+timers.size,0);
assert.deepEqual(host.events,{});assert.deepEqual(canvas.events,{});
console.log('PASS independent Three lens, six sites, 1800 control steps, frame coalescing, four crops, trusted-only PNG, stale callback, URL cleanup, focus and context-loss recovery');
