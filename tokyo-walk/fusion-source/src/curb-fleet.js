// The immutable rack id is the type key: moving and restoring a vehicle
// needs no new storage field, and never duplicates the original collider.
import * as THREE from 'three';
import {ridePart,rideFinish,rideShape,createBicycle} from 'city/props';
import {commuter} from 'city/commute-pace';

const parcel={name:'邮递助力车',radius:.348,cruise:6.18,rain:4.8,launch:4.06,drive:1.75,brake:7.55,coast:1.07,turn:.672};
const moped={name:'电动轻骑',radius:.237,cruise:7.95,rain:5.7,launch:4.42,drive:2.75,brake:8.3,coast:1.45,turn:.605};
const kinds=[commuter,parcel,moped];
const hints=['前篮 · 轻快转向','绯红邮箱 · 起步助力','青瓷色 · 电动滑行'];
const pins=['#3f7162','#ab4838','#277da3'];
export function model(id){
  const seed=Number(id?.slice(id.lastIndexOf(':')+1));
  // Keep the signed station loaner and earlier custom ids as regular cycles.
  return !Number.isInteger(seed)||seed<=0?0:seed%5===1||seed%5===2?2:seed%5===4?1:0;
}
export const vehicleAt=id=>kinds[model(id)];
export const markerInk=id=>pins[model(id)];
const silver=0xb1bab7,rubber=0x222632,porcelain=0xcbe5dc,peacock=0x1d635f;
function scooter(part='whole'){
 return ridePart('commute/moped/'+part,({append,rod,box})=>{
  const skin=rideShape('commute/shell',()=>new THREE.SphereGeometry(1,14,9));
  const shell=(at,size,tint,rot)=>append(skin,at,size,tint,rideFinish,rot);
  const tire=rideShape('commute/tire',()=>new THREE.TorusGeometry(.184,.053,8,24));
  const rim=rideShape('commute/rim',()=>new THREE.TorusGeometry(.134,.012,5,20));
  const fender=rideShape('commute/fender',()=>{
    const g=new THREE.TorusGeometry(.252,.015,6,18,2.52);
    g.scale(1,1,5.25);g.rotateZ(.31);return g;
  });
  for(const x of [-.514,.514]){
   if(part!=='whole'&&part!==(x<0?'rear':'front'))continue;
   append(tire,[x,.237,0],[1,1,1],rubber,rideFinish);
   append(rim,[x,.237,0],[1,1,1],silver,rideFinish);
   for(let i=0;i<5;i++){
    const a=i*1.256637;
    rod([x,.237,0],[x+.142*Math.sin(a),.237+.142*Math.cos(a),0],.019,silver,.72,5);
   }
   rod([x,.237,-.048],[x,.237,.048],.081,peacock,1,15);
   rod([x,.237,-.099],[x,.237,.099],.027,silver,1,9);
  }
  if(part==='front'||part==='rear')return;
  for(const x of [-.514,.514])append(fender,[x,.237,0],[1,1,1],porcelain,rideFinish);
  for(const side of [1,-1]){
   const t=side*.087;
   rod([-.514,.237,t],[-.204,.33,t],.052,peacock,1.2);
   rod([.514,.237,t],[.45,.522,t],.024,silver);
   rod([.45,.522,t],[.42,.715,0],.035,peacock);
   rod([-.514,.264,t],[-.43,.57,t],.031,silver);
   rod([.356,1.04,.158*side],[.347,1.042,.264*side],.023,rubber);
   rod([.356,1.04,.19*side],[.414,1.17,.219*side],.008,silver);
   shell([.414,1.18,.219*side],[.016,.041,.057],rubber);
   shell([.404,1.18,.219*side],[.009,.034,.05],silver);
   shell([-.577,.652,.129*side],[.107,.041,.015],porcelain);
   shell([-.577,.652,.141*side],[.086,.025,.009],peacock);
   box([.056,.24,side*.146],[.396,.016,.073],rubber);
   for(let i=0;i<5;i++)box([i*.05-.034,.251,side*.146],[.009,.006,.068],silver);
  }
  box([.073,.185,0],[.521,.119,.32],peacock);
  shell([-.321,.549,0],[.373,.232,.169],peacock,[0,0,-.295]);
  shell([-.399,.634,0],[.319,.183,.161],porcelain);
  shell([-.207,.699,0],[.194,.185,.144],peacock);
  shell([-.269,.851,0],[.259,.089,.145],0x523731);
  shell([-.269,.866,0],[.256,.078,.142],0x765044);
  rod([-.514,.706,-.093],[-.514,.706,.093],.025,silver);
  shell([-.702,.619,0],[.024,.05,.098],0xb63124);
  box([-.71,.531,0],[.013,.098,.166],0xe3e2d0);
  box([-.718,.542,0],[.006,.012,.094],peacock);
  rod([.267,.21,0],[.421,.73,0],.053,peacock);
  shell([.364,.505,0],[.064,.331,.157],porcelain,[0,0,-.229]);
  rod([.411,.737,0],[.351,1.012,0],.045,silver);
  rod([.356,1.04,-.235],[.356,1.04,.235],.019,peacock);
  shell([.363,1.027,0],[.089,.076,.135],porcelain);
  rod([.401,1.026,0],[.453,1.026,0],.073,silver,1,16);
  rod([.449,1.026,0],[.459,1.026,0],.061,0xffefbf,1,16);
  rod([-.11,.188,-.043],[-.198,.009,-.188],.011,silver);
 });
}
function mailRack(){
 return ridePart('commute/parcel-kit',({box,rod})=>{
  const red=0xac3027,cherry=0xcf4736,dark=0x692822;
  for(const side of [1,-1]){
   rod([-.515,.35,.057*side],[-.621,.74,.13*side],.013,silver);
   rod([-.222,.832,.029*side],[-.483,.742,.13*side],.014,silver);
   box([-.58,.877,side*.176],[.366,.012,.009],0xeab99a);
   box([-.58,.907,side*.176],[.123,.051,.009],porcelain);
   box([-.58,.907,side*.182],[.088,.009,.005],red);
   box([-.582,.886,.086*side],[.437,.266,.018],dark);
   box([-.582,1.024,.09*side],[.438,.022,.018],rubber);
   box([-.58,.874,.072*side],[.37,.016,.015],silver);
  }
  box([-.586,.737,0],[.466,.025,.335],silver);
  box([-.586,.863,0],[.422,.228,.343],red);
  box([-.586,.991,0],[.432,.043,.351],cherry);
  box([-.8,.933,0],[.017,.078,.06],silver);
  box([-.81,.927,0],[.009,.04,.039],rubber);
  box([-.801,.82,0],[.012,.014,.296],0xffd397);
  rod([-.118,.358,0],[-.219,.757,0],.055,rubber,.92);
  rod([-.207,.706,0],[-.215,.743,0],.057,red);
  box([.301,1.033,.161],[.074,.04,.055],rubber);
  box([.3,1.055,.16],[.054,.006,.038],0x89bdb2);
 });
}
export function parkedRide(id){
 const k=model(id);
 if(k===2)return scooter();
 const bike=createBicycle();
 if(k===1)bike.add(mailRack());
 return bike;
}
// One reusable rider and two sets of running gear, never one per parked ride.
export function fitRig(bike,p){
 bike.spec=vehicleAt(p.id);
 if(!bike.stock){
  const [frame,back,front]=bike.rig.children;
  bike.stock=[frame,back,front];bike.mail=mailRack();bike.mail.visible=false;
  bike.rig.add(bike.mail);
 }
 const mini=bike.spec===moped;
 bike.rider?.setGripShape?.(mini);
 for(const part of bike.stock)part.visible=!mini;
 bike.mail.visible=bike.spec===parcel;
 if(mini&&!bike.small){
  const mount=(x,part)=>{
    const fork=new THREE.Group(),wheel=new THREE.Group(),model=scooter(part);
    fork.position.set(x,moped.radius,0);model.position.set(-x,-moped.radius,0);
    wheel.add(model);fork.add(wheel);return fork;
  };
  bike.small=[scooter('frame'),mount(-.514,'rear'),mount(.514,'front')];
  bike.rig.add(...bike.small);
 }
 if(bike.small)for(const part of bike.small)part.visible=mini;
 const [,back,front]=mini?bike.small:bike.stock;
 bike.back={fork:back,wheel:back.children[0]};bike.front={fork:front,wheel:front.children[0]};
 bike.rig.traverse(m=>{if(m.isMesh)m.castShadow=false;});
}
function findKerb(bike,k){
 const {state}=bike;
 if(bike.active||!bike.street||state.overpassY!==null)return null;
 for(const p of bike.nearby(158)){
  if(model(p.id)!==k||!bike.ready(p))continue;
  for(const sign of [1,-1]){
   const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
   const point=d=>({x:p.x+sign*d*c,z:p.z-sign*d*s});
   const q=point(1.25);
   if(bike.gradePoint(q,.38)&&bike.openLine(q,point(.59),p.collider??p.bounds))return {...q,yaw:p.yaw+Math.PI/2*sign,pitch:-.4};
  }
 }
 return null;
}
export function installKerbs(bike){
 const parent=document.getElementById('drive-places');
 for(let k=0;k<kinds.length;k++){
  const b=document.createElement('button'),small=document.createElement('small');
  b.dataset.ride=String(k);b.className='place';b.type='button';b.textContent='去附近'+kinds[k].name+'车位';
  const detail='快速到达 · '+hints[k];small.textContent=detail;b.setAttribute('aria-label',b.textContent+' · '+detail);
  b.append(small);parent.append(b);
  b.onclick=()=>{
   const point=findKerb(bike,k);
   if(!point){
    small.textContent=bike.active||!bike.street||bike.state.overpassY!==null?'请先回到街面步行':'本街区暂无空位 · 换条街再试';
    return;
   }
   small.textContent=detail;bike.vehicle.guide.end();bike.vehicle.teleport(point);bike.vehicle.resume();bike.say(kinds[k].name+' · 靠近车身互动');
  };
 }
}
