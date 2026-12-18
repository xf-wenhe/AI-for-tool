const W=2.54,D=1.27,R=.02858,TAU=Math.PI*2;
const cn=['','#eed065','#3b79c8','#e3524a','#9369b8','#ef9a51','#49a988','#a6374b','#263033','#eac95c'];
const pockets=[[0,0],[W*.5,0],[W,0],[0,D],[W*.5,D],[W,D]];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const speed=b=>Math.hypot(b.vx,b.vz);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function dot(g,x,y,r,col){g.fillStyle=col;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
function rect(g,x,z,w,d,c,r=0){g.fillStyle=c;if(r){g.beginPath();g.roundRect(x,z,w,d,r);g.fill();}else g.fillRect(x,z,w,d);}

export class CornerPool{
 constructor({seed,signal}){
  this.signal=signal;this.seed=(seed>>>0)||12;
  this.rng=()=>((this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0)/4294967296);
  this.balls=[];this.angle=0;this.charge=0;this.phase='aim';this.turn=0;this.score=[0,0];
  this.message='瞄准最小编号球 · 按住击球蓄力，松开出杆';
  this.elapsed=0;this.still=0;this.delay=0;this.aux=0;this.strokes=0;this.innings=0;this.break=false;
  this.balls.push({id:0,x:.53,z:D/2,vx:0,vz:0,out:false});
  const ids=[1,2,3,4,9,5,6,7,8];let a=0;
  for(let j=0;j<5;j++){
   const row=[1,2,3,2,1][j];
   for(let i=0;i<row;i++)this.balls.push({id:ids[a++],x:1.691+j*.0514,z:D/2+(i-(row-1)*.5)*(2*R+.0032),vx:0,vz:0,out:false});
  }
 }
 get cue(){return this.balls[0];}
 get next(){return Math.min(99,...this.balls.filter(b=>b.id&&!b.out).map(b=>b.id));}
 get liveBalls(){return this.balls.filter(b=>!b.out);}
 layout(w,h){
  const k=Math.min(w*.824/W,h*.69/D);
  return {k,x:(w-W*k)/2,z:(h-D*k)/2};
 }
 pointer(x,y,width,height,type){
  if(this.turn||!['aim','charge','hand'].includes(this.phase))return;
  const {k,x:a,z:b}=this.layout(width,height),p={x:(x*width-a)/k,z:(y*height-b)/k};
  if(this.phase==='hand'){
   this.placePreview={x:clamp(p.x,.071,W*.51),z:clamp(p.z,.071,D-.071)};
   if(type==='up')this.place();
   return;
  }
  if(this.phase==='aim'&&(type==='move'||type==='down')){
   if(gap(p,this.cue)>.033)this.angle=Math.atan2(p.z-this.cue.z,p.x-this.cue.x);
  }
  if(type==='down')this.hold();
  if(type==='up')this.strike();
  if(type==='cancel'&&this.phase==='charge'){this.phase='aim';this.charge=0;}
 }
 resetInput(){
  if(this.phase==='charge'){this.phase='aim';this.charge=0;}
 }
 hold(){
  if(this.phase!=='aim'||this.turn)return;
  this.phase='charge';this.charge=0;this.signal('soft');
 }
 strike(){
  if(this.phase!=='charge'||this.turn)return;
  this.shoot(.16+.84*clamp(this.charge/.94,0,1));
 }
 shoot(power){
  if(this.cue.out)return false;
  this.first=null;this.rail=false;this.sunk=[];this.want=this.next;
  this.still=0;this.elapsed=0;this.phase='moving';this.strokes++;
  this.charge=0;
  const strength=.55+4.34*clamp(power,0,1);
  this.cue.vx=Math.cos(this.angle)*strength;this.cue.vz=Math.sin(this.angle)*strength;
  this.message=this.turn?'邻桌正在出杆':'观察母球停稳，再判断进球';
  this.signal('hit');return true;
 }
 impulse(A,B){
  const dx=B.x-A.x,dz=B.z-A.z,d=Math.hypot(dx,dz);
  if(d>=2*R||d<1e-9)return;
  const x=dx/d,z=dz/d,n=(2*R-d)*.5+.00002;
  A.x-=x*n;A.z-=z*n;B.x+=x*n;B.z+=z*n;
  const rel=(B.vx-A.vx)*x+(B.vz-A.vz)*z;
  if(rel>=0)return;
  if(this.first===null&&(A.id===0||B.id===0)){
   this.first=A.id||B.id;this.signal('tap');
  }
  const I=rel*.971;
  A.vx+=x*I;A.vz+=z*I;B.vx-=x*I;B.vz-=z*I;
 }
 sink(b){
  b.out=true;b.vx=b.vz=0;
  if(b.id)this.signal('point');
  else this.signal('fault');
  this.sunk.push(b.id);
 }
 integrate(dt){
  for(const b of this.balls){
   if(b.out)continue;
   b.x+=b.vx*dt;b.z+=b.vz*dt;
   const v=speed(b),r=v<.015?0:Math.max(0,1-1.11*dt/v);
   b.vx*=r;b.vz*=r;
   if(pockets.some(([x,z],i)=>Math.hypot(b.x-x,b.z-z)<(i%3===1?.064:.076))){
    this.sink(b);continue;
   }
   if(b.x<R){b.x=R+Math.min(.018,R-b.x);b.vx=Math.abs(b.vx)*.83;this.rail=true;}
   else if(b.x>W-R){b.x=W-R-Math.min(.018,b.x-W+R);b.vx=-Math.abs(b.vx)*.83;this.rail=true;}
   if(b.z<R){b.z=R+Math.min(.018,R-b.z);b.vz=Math.abs(b.vz)*.83;this.rail=true;}
   else if(b.z>D-R){b.z=D-R-Math.min(.018,b.z-D+R);b.vz=-Math.abs(b.vz)*.83;this.rail=true;}
  }
  for(let i=0;i<this.balls.length;i++){
   const p=this.balls[i];if(p.out)continue;
   for(let j=i+1;j<this.balls.length;j++)if(!this.balls[j].out)this.impulse(p,this.balls[j]);
  }
 }
 restNine(){
  const b=this.balls.find(q=>q.id===9);
  for(let i=0;i<20;i++){
   const p={x:1.69+i*.065,z:D/2};
   if(!this.liveBalls.some(q=>gap(q,p)<2*R+.012)){Object.assign(b,p,{vx:0,vz:0,out:false});return;}
  }
 }
 adjudicate(){
  const foul=this.sunk.includes(0)||this.first!==this.want||!this.rail&&!this.sunk.some(Boolean);
  const good=this.sunk.filter(n=>!!n);
  if(good.includes(9)&&!foul){
   this.score[this.turn]+=good.length;this.phase='done';this.winner=this.turn;
   this.message=this.turn?'邻桌合法进九号，拿下本局':'合法进九号，你赢下本局';this.signal('finish');return;
  }
  if(foul){
   if(good.includes(9))this.restNine();
   this.cue.out=true;
   this.turn=1-this.turn;this.innings++;this.phase=this.turn?'ai':'hand';this.delay=.84;
   this.placePreview=this.defaultPlacement();
   this.message=(this.sunk.includes(0)?'白球落袋':this.first!==this.want?'没有先碰到球号 '+this.want:'击球后无球碰库')+'，换对方自由摆球';
  }else if(good.length){
   this.score[this.turn]+=good.length;
   this.phase=this.turn?'ai':'aim';this.delay=.81;
   this.message=(this.turn?'邻桌':'你')+'进 '+good.join('、')+' 号，留在桌边继续';
  }else{
   this.turn=1-this.turn;this.innings++;
   this.phase=this.turn?'ai':'aim';this.delay=.84;this.message='没有进球，交换轮次';
  }
 }
 freeAt(p){
  return p.x>.055&&p.x<W*.53&&p.z>.056&&p.z<D-.055&&!this.liveBalls.some(b=>b.id&&gap(b,p)<2*R+.009);
 }
 defaultPlacement(){
  for(const x of [.49,.396,.386,.62,.85,1.05])for(const z of [D/2,.445,.81,.27,.96,1.09])
   if(this.freeAt({x,z}))return{x,z};
  return{x:.27,z:.28};
 }
 place(){
  if(!this.cue.out||!this.freeAt(this.placePreview)){this.message='白球须在前半台，避开其它球和台边';return false;}
  Object.assign(this.cue,this.placePreview,{out:false,vx:0,vz:0});
  this.phase=this.turn?'ai':'aim';this.angle=this.turn?this.angle:0;this.message='摆球完成 · 最小球号 '+this.next;return true;
 }
 laneClear(p,q,skip){
  const dx=q.x-p.x,dz=q.z-p.z,len=dx*dx+dz*dz;
  if(len<.0001)return false;
  return !this.liveBalls.some(b=>!skip.includes(b.id)&&(()=>{
   const t=((b.x-p.x)*dx+(b.z-p.z)*dz)/len;
   return t>.01&&t<.999&&Math.hypot(p.x+dx*t-b.x,p.z+dz*t-b.z)<2*R+.006;
  })());
 }
 bestPot(){
  const ball=this.balls.find(b=>b.id===this.next);
  if(!ball)return null;
  let best=null,value=Infinity;
  for(const [x,z] of pockets){
   const len=Math.hypot(x-ball.x,z-ball.z);if(len<.01)continue;
   const ghost={x:ball.x-(x-ball.x)/len*2*R,z:ball.z-(z-ball.z)/len*2*R};
   if(ghost.x<R||ghost.x>W-R||ghost.z<R||ghost.z>D-R||
     !this.laneClear(ball,{x,z},[ball.id,0])||!this.laneClear(this.cue,ghost,[ball.id,0]))continue;
   const C=gap(this.cue,ghost),u=(ghost.x-this.cue.x)/C,v=(ghost.z-this.cue.z)/C,turn=(u*(x-ball.x)+v*(z-ball.z))/len;
   if(C<.03||turn<.18)continue;
   const score=len+C+(.86-turn)*1.1;
   if(score<value){best={angle:Math.atan2(v,u),power:clamp((.54+.16*len+.1*C)/Math.max(.44,turn),.35,.87)};value=score;}
  }
  if(best)return best;
  return{angle:Math.atan2(ball.z-this.cue.z,ball.x-this.cue.x),power:.47+this.rng()*.16};
 }
 update(dt,input){
  this.elapsed+=dt;this.aux+=dt;
  if(this.phase==='moving'){
   for(let left=dt;left>0;left-=1/220)this.integrate(Math.min(left,1/220));
   this.still=this.liveBalls.every(b=>speed(b)<.025)?this.still+dt:0;
   if(this.still>.28||this.elapsed>11){
    for(const b of this.balls)b.vx=b.vz=0;
    this.adjudicate();
   }
  }else if(this.phase==='ai'){
   this.delay-=dt;
   if(this.delay<=0){
    if(this.cue.out){this.placePreview=this.defaultPlacement();this.place();}
    const s=this.bestPot();
    if(s){this.angle=s.angle+(this.rng()-.5)*.044;this.shoot(s.power);}
   }
  }else if(this.phase==='hand'){
   const h=this.placePreview;
   h.x=clamp(h.x+(Number(input.held('right'))-Number(input.held('left')))*dt*.61,.066,W*.51);
   h.z=clamp(h.z+(Number(input.held('down'))-Number(input.held('up')))*dt*.61,.069,D-.069);
   if(input.edge('use'))this.place();
  }else if(this.phase==='charge'){
   this.charge=Math.min(.94,this.charge+dt);
   if(input.release('use'))this.strike();
  }else if(this.phase==='aim'){
   this.angle+=(Number(input.held('right'))-Number(input.held('left')))*dt*(input.held('down')?.34:1.57);
   if(input.edge('use')){this.hold();if(input.release('use'))this.strike();}
  }
 }
 get status(){
  return {phase:this.phase,turn:this.turn,target:this.next,score:[...this.score],angle:this.angle,
   strokes:this.strokes,innings:this.innings,first:this.first,charge:this.charge,rail:this.rail,
   balls:this.balls.map(b=>({...b})),message:this.message,
   terminal:this.phase==='done'?{score:this.turn?this.score[0]*10:100+this.score[0]*10,summary:this.message,win:this.turn===0}:null};
 }
 aimInfo(){
  const dx=Math.cos(this.angle),dz=Math.sin(this.angle),p=this.cue;
  const wall=Math.min(dx===0?Infinity:(dx>0?W-R-p.x:R-p.x)/dx,dz===0?Infinity:(dz>0?D-R-p.z:R-p.z)/dz);
  let ball=null,end=wall;
  for(const b of this.liveBalls){
   if(!b.id)continue;
   const x=b.x-p.x,z=b.z-p.z,t=x*dx+z*dz,q=x*dz-z*dx;
   if(t<0||Math.abs(q)>2*R)continue;
   const cross=t-Math.sqrt(4*R*R-q*q);
   if(cross<end){end=cross;ball=b;}
  }
  return {x:p.x+end*dx,z:p.z+end*dz,ball};
 }
 paint(g,w,h){
  const {k,x,z}=this.layout(w,h),M=.1*k;
  rect(g,0,0,w,h,'#162121');
  rect(g,x-M-7,z-M+8,W*k+2*M+14,D*k+2*M+5,'#0e1717',M*.6);
  const wood=g.createLinearGradient(x-M,0,x+W*k+M,0);
  wood.addColorStop(0,'#52301f');wood.addColorStop(.2,'#906046');wood.addColorStop(.56,'#68412e');wood.addColorStop(.93,'#704a34');wood.addColorStop(1,'#4a2d20');
  rect(g,x-M,z-M,W*k+2*M,D*k+2*M,wood,M*.62);
  rect(g,x-2,z-2,W*k+4,D*k+4,'#2a5e55',4);
  const cloth=g.createLinearGradient(x,z,x+W*k,z+D*k);
  cloth.addColorStop(0,'#356e60');cloth.addColorStop(.68,'#245b54');cloth.addColorStop(1,'#1c4e4c');
  rect(g,x,z,W*k,D*k,cloth,3);
  g.strokeStyle='#adc6a788';g.setLineDash([1,7]);g.lineWidth=1;
  g.beginPath();g.moveTo(x+.62*k,z);g.lineTo(x+.62*k,z+D*k);g.stroke();g.setLineDash([]);
  for(const [a,b] of pockets){
   dot(g,x+a*k,z+b*k,.082*k,'#985d3c');dot(g,x+a*k,z+b*k,.070*k,'#141f22');
  }
  for(let i=1;i<8;i++)for(const s of [-1,1])dot(g,x+i*W*k/8,z+(s===1?D*k+M*.53:-M*.53),M*.052,'#d0b891');
  if(this.phase==='aim'||this.phase==='charge'){
   const p=this.cue,A=this.aimInfo(),x0=x+p.x*k,y0=z+p.z*k,x1=x+A.x*k,y1=z+A.z*k;
   g.strokeStyle=A.ball&&A.ball.id!==this.next?'#ffb0a1bb':'#f4eee0bc';g.lineWidth=Math.max(1,k*.004);
   g.setLineDash([5,8]);g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();g.setLineDash([]);
   g.beginPath();g.arc(x1,y1,R*k,0,TAU);g.stroke();
   const d=.058+.14*(this.charge/.94),s=Math.sin(this.angle),c=Math.cos(this.angle);
   g.beginPath();g.moveTo(x0-c*d*k,y0-s*d*k);g.lineTo(x0-c*(d+.79)*k,y0-s*(d+.79)*k);
   g.lineWidth=Math.max(2,k*.018);g.strokeStyle='#deae74';g.stroke();
  }
  if(this.phase==='hand')dot(g,x+this.placePreview.x*k,z+this.placePreview.z*k,R*k,this.freeAt(this.placePreview)?'#faf5dd99':'#d8736899');
  for(const b of this.liveBalls){
   const x1=x+b.x*k,z1=z+b.z*k,r=R*k;
   dot(g,x1+r*.17,z1+r*.21,r*1.16,'#081c1988');
   dot(g,x1,z1,r,cn[b.id]||'#f3f1e7');dot(g,x1-r*.31,z1-r*.33,r*.192,'#ffffffa8');
   if(b.id){dot(g,x1+r*.19,z1+r*.16,r*.48,'#fff9e4');g.textAlign='center';g.fillStyle='#1d2a27';g.font='600 '+Math.max(5,r*.7)+'px monospace';g.fillText(b.id,x1+r*.19,z1+r*.395);}
  }
  if(this.phase==='charge'){rect(g,w*.31,h*.932,w*.38,6,'#334f4d',3);rect(g,w*.31,h*.932,w*.38*this.charge/.94,6,'#e7b971',3);}
 }
}

