// Original small arcade game: parcel sorting on three night tram lines.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const signs=['西','东','南','北'],themes=['#ffd197','#abe3cb','#ef9c9a','#aecef7'];

export class NightTram{
 constructor({seed,signal}){
  this.random=rng(seed>>>0);this.signal=signal;
  this.clock=0;this.left=60;this.wait=.85;this.speed=12;this.life=3;
  this.lane=1;this.ease=1;this.jump=0;this.cooldown=0;this.lastJump=-5;
  this.parts=[];this.spawned=0;this.score=0;this.delivered=0;this.combo=0;this.bestCombo=0;
  this.finished=false;this.banner='把邮袋送到对应方向，躲开检修箱';
 }
 feed(){
  const lane=Math.floor(this.random()*3),sign=Math.floor(this.random()*4);
  const obstacle=this.spawned>2&&this.spawned%5===2;
  // At most a single hazard per interval and a reliable refuge on the
  // adjacent track; the player never needs to anticipate a stacked guess.
  this.parts.push({id:++this.spawned,lane,sign,z:39,obstacle});
  if(obstacle&&this.spawned%3===0)this.parts.push({id:++this.spawned,lane:(lane+1)%3,sign,z:42,obstacle:false});
 }
 point(x){this.lane=clamp(Math.floor(x*3),0,2);}
 act(input){
  if(input.edge('left'))this.lane=Math.max(0,this.lane-1);
  if(input.edge('right'))this.lane=Math.min(2,this.lane+1);
  if(input.edge('use')&&this.clock-this.lastJump>1.08){
   this.jump=.51;this.lastJump=this.clock;this.signal('jump');
  }
 }
 update(dt,input){
  if(this.finished)return;
  this.clock+=dt;this.left=Math.max(0,60-this.clock);this.cooldown=Math.max(0,this.cooldown-dt);this.jump=Math.max(0,this.jump-dt);
  const speed=Math.min(18,11+this.clock*.124)*(input.held('down')?.78:1);
  this.speed+=(speed-this.speed)*Math.min(1,dt*7);
  this.act(input);
  this.ease+=(this.lane-this.ease)*Math.min(1,dt*14);
  this.wait-=dt;
  if(this.wait<=0){this.feed();this.wait+=Math.max(.63,1.14-this.clock*.006);}
  for(const p of this.parts){
   const was=p.z;p.z-=this.speed*dt;
   if(was<3.1||p.z>3.1)continue;
   if(Math.abs(this.ease-p.lane)>.44){
    if(!p.obstacle)this.combo=0;
    continue;
   }
   if(p.obstacle){
    if(!this.jump&&this.cooldown===0){
      this.life--;this.combo=0;this.cooldown=.75;this.banner='前方检修。换轨或提前抬升。';this.signal('fault');
    }else if(this.jump){this.score+=35;this.banner='越过检修箱 +35';this.signal('soft');}
   }else{
    this.delivered++;this.combo++;this.bestCombo=Math.max(this.combo,this.bestCombo);
    const value=100+25*Math.min(7,this.combo-1);this.score+=value;
    this.banner='「'+signs[p.sign]+'」方向信袋已接取  +'+value;this.signal('point');
   }
   p.used=true;
  }
  this.parts=this.parts.filter(p=>!p.used&&p.z> -3.5);
  if(!this.left||!this.life){
    this.finished=true;this.banner=this.life?'末班车抵达，今日派件完成':'车辆回库，登记这一局';this.signal('finish');
  }
 }
 get status(){return {phase:this.finished?'done':'running',score:this.score,life:this.life,
  time:+this.left.toFixed(2),combo:this.combo,peak:this.bestCombo,delivered:this.delivered,player:this.ease,
  closest:this.parts.filter(p=>p.z>=3.1).map(({z,lane,obstacle})=>({z,lane,obstacle})),
  terminal:this.finished?{score:this.score,summary:this.delivered+' 件 · 最长连送 '+this.bestCombo}:null,message:this.banner};}
 paint(g,W,H){
  const h=H*.25,cy=H*.84,cx=W*.5;
  const sky=g.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#071622');sky.addColorStop(.56,'#193647');sky.addColorStop(1,'#453742');
  g.fillStyle=sky;g.fillRect(0,0,W,H);
  const project=(x,z)=>{
   const d=clamp(z/43,0,1);
   return {x:cx+(x-1)*(W*.239)*(1-d*.76),y:cy-(cy-h)*d,scale:1-d*.80};
  };
  const fill=(color,pts)=>{g.fillStyle=color;g.beginPath();pts.forEach(([x,y],i)=>i===0?g.moveTo(x,y):g.lineTo(x,y));g.closePath();g.fill();};
  g.fillStyle='#e5bb8a';g.beginPath();g.arc(W*.72,H*.141,W*.026,0,Math.PI*2);g.fill();
  for(let i=0;i<27;i++){
   const x=i*W/25,w=W*(.028+(i*17%9)*.003);
   const y=h-(H*.045+(i*331%31)*H*.0036);
   g.fillStyle=i%3===0?'#162d3c':'#102331';g.fillRect(x,y,w,h-y+7);
   g.fillStyle=['#edd4a967','#8fdcd055','#b790a144'][i%3];
   for(let l=y+8;l<h;l+=9)g.fillRect(x+3,l,w*.58,2);
  }
  const a=project(-.56,43),b=project(2.56,43),c=project(2.64,0),d=project(-.64,0);
  fill('#1f2c36',[[a.x,a.y],[b.x,b.y],[c.x,cy+16],[d.x,cy+16]]);
  for(let j=0;j<3;j++){
   for(const offset of [-.155,.155]){
    const k0=project(j+offset,0),k1=project(j+offset,43);
    g.strokeStyle='#749197';g.lineWidth=2;g.beginPath();g.moveTo(k0.x,cy+13);g.lineTo(k1.x,k1.y);g.stroke();
   }
   for(let row=0;row<25;row++){
    const z=(row*1.85-this.clock*this.speed%1.85+1.85)%46.25;if(z>43)continue;
    const l=project(j-.231,z),r=project(j+.231,z);
    g.lineWidth=.8+1.3*l.scale;g.strokeStyle='#547076';g.beginPath();g.moveTo(l.x,l.y);g.lineTo(r.x,r.y);g.stroke();
   }
  }
  for(const item of this.parts.slice().reverse()){
   const p=project(item.lane,item.z),w=W*.071*p.scale,height=H*.127*p.scale;
   g.fillStyle='#090f19aa';g.beginPath();g.ellipse(p.x,p.y,w*.58,4,p.scale*.01,0,Math.PI*2);g.fill();
   const q=p.y-height;
   const color=item.obstacle?'#f0a070':themes[item.sign];
   g.fillStyle='#192527';g.fillRect(p.x-w*.56,q-1,w*1.12,height+3);
   g.fillStyle=color;g.fillRect(p.x-w*.5,q,w,height*.86);
   g.fillStyle='#233341';g.textAlign='center';g.font='bold '+Math.max(8,Math.round(height*.46))+'px monospace';
   g.fillText(item.obstacle?'！':signs[item.sign],p.x,q+height*.57);
  }
  const p=project(this.ease,3),bob=this.jump?Math.sin(this.jump*Math.PI/.51)*H*.108:0,y=p.y-bob;
  g.fillStyle='#080d12aa';g.beginPath();g.ellipse(p.x,p.y+2,W*.041,6,0,0,Math.PI*2);g.fill();
  g.fillStyle=this.cooldown&&Math.floor(this.cooldown*22)%2?'#775b57':'#eacb83';
  g.beginPath();g.roundRect(p.x-W*.049,y-H*.14,W*.098,H*.143,6);g.fill();
  g.fillStyle='#23404c';g.fillRect(p.x-W*.032,y-H*.116,W*.064,H*.058);
  g.fillStyle='#ffefb1';for(const i of [-1,1])g.fillRect(p.x+i*W*.027-2,y-H*.036,4,3);
  g.fillStyle='#0a151de3';g.fillRect(0,H*.903,W,H*.097);
  g.fillStyle='#f3e6c3';g.textAlign='center';g.font='600 '+Math.max(12,W*.025)+'px monospace';
  g.fillText(this.banner,W/2,H*.96,W*.94);
 }
}

