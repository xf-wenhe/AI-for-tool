const X=4.115,Z=11.885,R=.034,G=9.81;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dot=(g,x,y,r,paint)=>{g.fillStyle=paint;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
const hypot=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const colors=['#f6dd9a','#91cbb4'];
export class RooftopTennis{
 constructor({seed,signal}){
  this.signal=signal;this.seed=seed>>>0;this.player={x:0,z:12.15};this.other={x:0,z:-10.62};
  this.clock=0;this.phase='serve';this.score=[0,0];this.server=0;this.winner=null;
  this.high=0;this.hits=0;this.rally=0;this.wait=0;this.swing=0;this.otherSwing=0;this.target=null;
  this.ball=null;this.message='抢七练习 · 移动到落点，球在身边时挥拍';
 }
 random(){this.seed=(1664525*this.seed+1013904223)>>>0;return this.seed/4294967296;}
 point(x,y){
  // Upper half is a placement target; a finger on our side instead
  // points the runner to a reachable position behind the net.
  const q=this.inverse(x,y);
  if(q.z>0)this.target={x:clamp(q.x,-5.6,5.6),z:clamp(q.z,1.25,13.8)};
  else this.aim=clamp(q.x,-X+.25,X-.25);
 }
 pressed(input,k){return Number(input.held(k));}
 receive(a,tx,tz,flight,server){
  const y=a.y??1.22;
  this.ball={x:a.x,y,z:a.z,vx:(tx-a.x)/flight,vy:(R-y+G*flight*flight*.5)/flight,vz:(tz-a.z)/flight,
   owner:server,bounce:0,age:0,goal:[tx,tz]};
  this.phase='rally';this.rally++;this.high=Math.max(this.high,this.rally);
  if(server===0)this.swing=.28;else this.otherSwing=.29;
  this.lastIncoming=tx;this.signal('hit');
 }
 serve(){
  if(this.server===1){
   this.receive({x:this.other.x,z:this.other.z-.08,y:1.63},(this.random()-.5)*3.8,7.8+this.random()*2,1.39,1);
   this.message='邻场发球 · 看落点';return;
  }
  const tx=this.aim??-this.player.x*.57;
  this.receive({x:this.player.x,z:this.player.z-.18,y:1.61},clamp(tx,-3.51,3.51),-8.05,1.34,0);
  this.message='发球落点在对面 · 退半步准备接球';
 }
 reach(p,ball,wide){
  return hypot(p,ball)<wide&&ball.y>.20&&ball.y<2.05&&ball.age>.23;
 }
 hit(input){
  if(this.server===0&&this.phase==='serve'){this.serve();return;}
  if(this.phase!=='rally'||this.swing>0)return;
  this.swing=.25;
  if(!this.ball||this.ball.owner!==1||!this.reach(this.player,this.ball,1.64)){
    this.message='还够不到球。看影子与落点 · 走近再挥拍';this.signal('soft');return;
  }
  const d=Number(input.held('right'))-Number(input.held('left'));
  const target=this.aim??clamp(-this.other.x*.61+d*3.0,-3.77,3.77),power=this.pressed(input,'up');
  const {x,y,z}=this.ball;
  this.receive({x,y,z},target,-(power?10.96:8.52)+this.random()*.36,1.28+this.random()*.12,0);
  this.hits++;this.message='回球 · 就位等下一拍';this.aim=null;
 }
 award(owner,reason){
  this.score[owner]++;
  this.message=(owner===0?'你得分 · ':'邻场得分 · ')+reason;
  this.signal(owner===0?'point':'fault');
  this.phase='between';this.wait=1.25;this.ball=null;this.target=null;this.aim=null;
  const a=this.score[0],b=this.score[1];
  if(Math.max(a,b)>=7&&Math.abs(a-b)>=2){
   this.phase='done';this.winner=a>b?0:1;this.signal('finish');
   this.message=this.winner===0?'你赢下练习局，握手致意。':'练习局结束，邻场领先。可立即重开。';
  }
 }
 next(){
  this.rally=0;this.server=Math.floor((this.score[0]+this.score[1]+1)/2)%2;
  const sign=(this.score[0]+this.score[1])%2?-.74:.74;
  this.player={x:sign,z:12.05};this.other={x:-sign,z:-11.8};
  this.phase='serve';this.wait=this.server?.72:0;
  this.message=this.server?'邻场准备发球':'轮到你发球 · 空格 / 击球';
 }
 moveBy(dt,input){
  let dx=this.pressed(input,'right')-this.pressed(input,'left'),dz=this.pressed(input,'down')-this.pressed(input,'up');
  if(dx||dz)this.target=null;
  else if(this.target){
   dx=this.target.x-this.player.x;dz=this.target.z-this.player.z;
   if(Math.hypot(dx,dz)<.095){this.target=null;dx=dz=0;}
  }
  const scale=dt*5.94/Math.max(1,Math.hypot(dx,dz));
  this.player.x=clamp(this.player.x+dx*scale,-5.5,5.5);
  this.player.z=clamp(this.player.z+dz*scale,1.24,13.8);
 }
 opponent(dt){
  const b=this.ball;
  if(!b)return;
  const intercept=b.owner===0?clamp(b.goal[0]*.88+Math.sin(this.score[0]*1.8+b.age*.83)*.33,-4.69,4.69):0;
  const depth=b.owner===0?clamp(b.goal[1]-.46,-12.1,-5.65):-8.62;
  const dx=intercept-this.other.x,dz=depth-this.other.z;
  const run=dt*(this.high>7?4.26:3.98)/Math.max(.36,Math.hypot(dx,dz));
  this.other.x+=dx*run;this.other.z+=dz*run;
  if(b.owner!==0||!b.bounce||this.otherSwing>0||!this.reach(this.other,b,1.45))return;
  const n=this.score[0]+this.score[1]+this.rally;
  // A visibly fallible local opponent. The player can aim behind it or
  // force a late return; outcomes never depend on a network service.
  if(n%9===7&&this.rally>3){this.otherSwing=.28;return;}
  const side=this.player.x>.49?-1:this.player.x<-.49?1:n%2?1:-1;
  const aimed=side*(.94+this.random()*2.15);
  const length=7.18+this.random()*2.99;
  this.receive(b,aimed,length,1.26+this.random()*.11,1);
  this.message='邻场回球 · 跑到落点附近挥拍';
 }
 step(dt){
  const b=this.ball;
  if(!b)return;
  const pz=b.z,py=b.y;
  b.x+=b.vx*dt;b.z+=b.vz*dt;b.age+=dt;
  b.y+=b.vy*dt-.5*G*dt*dt;b.vy-=G*dt;
  if(pz*b.z<0){
   const factor=Math.abs(pz)/(Math.abs(pz)+Math.abs(b.z));
   const y=py+(b.y-py)*factor;
   if(y<.914+R&&Math.abs(b.x)<5.31){this.award(1-b.owner,'触网没有越过');return;}
  }
  if(b.y<=R&&b.vy<0){
   const zOk=b.owner===0?b.z<=R&&b.z>=-Z-R:b.z>=-R&&b.z<=Z+R;
   if(!b.bounce&&(!zOk||Math.abs(b.x)>X+R)){
    this.award(1-b.owner,'第一落点出界');return;
   }
   if(b.bounce++){
    this.award(b.owner,b.owner===0?'邻场漏接，球二跳':'你漏接，球二跳');return;
   }
   b.y=R;b.vy=-b.vy*.615;b.vz*=.803;b.vx*=.83;this.signal('tap');
  }
  if(Math.abs(b.z)>15.7||Math.abs(b.x)>8.7||b.age>4){
   this.award(b.bounce?b.owner:1-b.owner,b.bounce?(b.owner===0?'邻场没能及时回球':'你没能及时回球'):'出界');return;
  }
 }
 update(dt,input){
  this.clock+=dt;this.swing=Math.max(0,this.swing-dt);this.otherSwing=Math.max(0,this.otherSwing-dt);
  if(this.phase==='done')return;
  if(this.phase==='between'){
   // Walk back between points, including after a sprint to the net.
   const side=(this.score[0]+this.score[1])%2?-.74:.74;
   const t=Math.min(1,dt/Math.max(.001,this.wait));
   this.player.x+=(side-this.player.x)*t;this.player.z+=(12.05-this.player.z)*t;
   this.other.x+=(-side-this.other.x)*t;this.other.z+=(-11.8-this.other.z)*t;

   this.wait-=dt;if(this.wait<=0)this.next();return;
  }
  this.moveBy(dt,input);
  if(this.phase==='serve'&&this.server===1){this.wait-=dt;if(this.wait<=0)this.serve();}
  if(input.edge('use'))this.hit(input);
  if(this.phase==='rally'){
   this.opponent(dt);
   for(let t=dt;t>0&&this.ball;t-=.0125)this.step(Math.min(t,.0125));
  }
 }
 get status(){
  return {phase:this.phase,score:[...this.score],server:this.server,player:{...this.player},opponent:{...this.other},rally:this.rally,
   high:this.high,hits:this.hits,ball:this.ball?{...this.ball}:null,message:this.message,
   terminal:this.phase==='done'?{score:this.winner===0?100+this.score[0]*8+this.high:this.score[0]*8+this.high,
    summary:(this.winner===0?'胜':'负')+' '+this.score.join('∶')+' · 最长 '+this.high+' 拍',win:this.winner===0}:null};
 }
 project(x,z){
  const depth=(z+14.1)/28.2,scale=.057+.018*depth;
  return {x:.5+x*scale,y:.123+depth*.791,scale};
 }
 inverse(x,y){
  const z=clamp((y-.123)/.791,0,1)*28.2-14.1;
  return{x:(x-.5)/this.project(0,z).scale,z};
 }
 paint(g,w,h){
  const p=(x,z)=>{const a=this.project(x,z);return{x:a.x*w,y:a.y*h,scale:a.scale};};
  const patch=(list,c)=>{
   g.fillStyle=c;g.beginPath();list.forEach(([x,z],i)=>{const a=p(x,z);if(i)g.lineTo(a.x,a.y);else g.moveTo(a.x,a.y);});g.closePath();g.fill();
  };
  function line(A,B,stroke='#f0ead6',width=1.45){g.strokeStyle=stroke;g.lineWidth=width;g.beginPath();g.moveTo(A.x,A.y);g.lineTo(B.x,B.y);g.stroke();}
  const c=g.createLinearGradient(0,0,0,h);c.addColorStop(0,'#263d3a');c.addColorStop(1,'#183836');g.fillStyle=c;g.fillRect(0,0,w,h);
  patch([[-6.05,-13.45],[6.05,-13.45],[6.05,13.45],[-6.05,13.45]],'#b39a77');
  patch([[-5.73,-13.14],[5.73,-13.14],[5.73,13.14],[-5.73,13.14]],'#9a795e');
  patch([[-X,-Z],[X,-Z],[X,Z],[-X,Z]],'#386b66');
  patch([[-X,-6.40],[X,-6.40],[X,6.40],[-X,6.40]],'#497e75');
  for(const a of [-Z,-6.40,6.40,Z])line(p(-X,a),p(X,a));
  for(const x of [-X,X])line(p(x,-Z),p(x,Z));
  line(p(0,-6.4),p(0,6.4));
  const persons=[this.other,this.player];
  const figure=(a,index)=>{
   const q=p(a.x,a.z),size=.86+q.scale*4,swing=index===1?this.swing:this.otherSwing;
   g.beginPath();g.fillStyle='#1b353077';g.ellipse(q.x+3,q.y+1,13*size,5,0,0,Math.PI*2);g.fill();
   g.lineCap='round';
   line({x:q.x-3,y:q.y-12*size},{x:q.x-5,y:q.y},'#35362e',4);
   line({x:q.x+3,y:q.y-12*size},{x:q.x+6,y:q.y},'#35362e',4);
   dot(g,q.x,q.y-16*size,8.1*size,colors[index]);dot(g,q.x-.2,q.y-24*size,4.88*size,'#b98c6d');
   const dx=9+10*(swing/.285),dy=4+7*(1-swing/.285);
   line({x:q.x+2,y:q.y-17*size},{x:q.x+dx,y:q.y-dy},colors[index],3);
   line({x:q.x+dx,y:q.y-dy},{x:q.x+dx+8,y:q.y-dy-7},'#18312d',2);
   g.strokeStyle='#e5d4b1';g.lineWidth=1.7;g.beginPath();g.ellipse(q.x+dx+10,q.y-dy-11,4.3,6.6,.51,0,Math.PI*2);g.stroke();
  };
  figure(this.other,0);
  const l=p(-5.12,0),r=p(5.12,0),height=h*.047;
  g.fillStyle='#142e2cb3';g.fillRect(l.x,l.y-height,r.x-l.x,height);
  for(let j=0;j<22;j++){
   const q=l.x+(r.x-l.x)*j/21;line({x:q,y:l.y},{x:q,y:l.y-height},'#a8bdab42',.8);
  }
  line({x:l.x,y:l.y-height},{x:r.x,y:r.y-height},'#f8edc6',1.8);
  for(const a of [l,r])line({x:a.x,y:a.y+2},{x:a.x,y:a.y-height-4},'#264c43',3.4);
  figure(this.player,1);
  if(this.ball){
   const {x,y,z,goal,bounce}=this.ball,q=p(x,z);
   if(!bounce){
    const a=p(goal[0],goal[1]);g.beginPath();g.strokeStyle='#f9d77b99';g.lineWidth=1.5;g.ellipse(a.x,a.y,11,4,0,0,Math.PI*2);g.stroke();
   }
   dot(g,q.x,q.y,4,'#19323099');
   const y1=q.y-y*h*.042;dot(g,q.x,y1,4.3,'#ffe18b');dot(g,q.x-1.1,y1-1,1.15,'#ffffdc');
  }
 }
}

