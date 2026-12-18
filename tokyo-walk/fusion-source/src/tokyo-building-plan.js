// Shared front elevation + interior circulation. All lengths are metre-space,
// in the existing walkable-door frame (+z toward the actual street).
// Deliberately no inference about the interiors of real named addresses.
export const OPEN_BUILDING_TYPES=new Set(['residence','office','store','hotel']);
export const WALK_RADIUS=.29;
const HEIGHT=.13;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const cutDepth=.12;
const visualMargin=.16;
const styles={
 residence:{sill:.96,upSill:1.00,head:2.39,maxPane:1.32,post:.055,bed:'oak'},
 office:{sill:.56,upSill:.80,head:2.56,maxPane:2.38,post:.048,bed:'stone'},
 store:{sill:.37,upSill:.81,head:2.49,maxPane:2.25,post:.047,bed:'tile'},
 hotel:{sill:.62,upSill:.78,head:2.50,maxPane:2.05,post:.056,bed:'stone'}
};
export function designOpenBuilding(source,frame,facade){
 if(!source.osm||source.precinct||source.venue||!OPEN_BUILDING_TYPES.has(source.type)||!frame||!facade||facade.noPublic)return null;
 const {doorU,edgeLength,ground,upperBand,wallColor,entranceTop}=facade;
 const {roomWidth:w,roomDepth:d,width:doorW,height:doorH}=frame;
 // Leave the original lobby/elevator unchanged if the geometry doesn't
 // honestly fit two flights, a walkable side aisle, landing and a street pane.
 if(![doorU,edgeLength,ground,upperBand,entranceTop,w,d,doorW,doorH].every(Number.isFinite)
    ||w<3.38||d<6.1||ground<3.12||ground>4.16||upperBand-ground<2.64||entranceTop<=doorH)return null;
 const half=w*.5,style=styles[source.type],beam=.14;
 const faceLeft=Math.max(-half+visualMargin,-doorU+visualMargin);
 const faceRight=Math.min(half-visualMargin,edgeLength-doorU-visualMargin);
 const leftBay={a:faceLeft,b:-doorW*.5-.18},rightBay={a:doorW*.5+.18,b:faceRight};
 const levelSpecs=[{floor:0,feet:HEIGHT,ceil:ground-.025,facadeBottom:0,facadeTop:ground},
   {floor:1,feet:ground+HEIGHT,ceil:upperBand-.16,facadeBottom:ground,facadeTop:upperBand}];
 const levels=levelSpecs.map(spec=>{
   const floatSill=spec.floor?style.upSill:style.sill;
   const windows=[];
   for(const [slot,bay] of [leftBay,rightBay].entries()){
      const available=bay.b-bay.a;
      if(available<.60)continue;
      const width=Math.min(style.maxPane,available),center=(bay.a+bay.b)*.5;
      const y0=spec.feet+floatSill,y1=Math.min(spec.feet+style.head,spec.ceil-.22);
      if(y1-y0<1.08)continue;
      windows.push({id:spec.floor+':'+slot,x0:center-width*.5,x1:center+width*.5,y0,y1,mullions:width>1.7?2:1,post:style.post});
   }
   const openings=[...windows];
   if(!spec.floor)openings.push({id:'street-door',x0:-doorW*.5,x1:doorW*.5,y0:0,y1:doorH});
   return {...spec,windows,openings};
 });
 if(levels.some(f=>!f.windows.length))return null;
 const rise=levels[1].feet-levels[0].feet;
 const treads=Math.ceil(rise/.184);
 const lower=Math.floor(treads*.5),upper=treads-lower,step=rise/treads;
 const x1=half-.15,x0=x1-2.22,mid=(x0+x1)*.5;
 const front=-Math.min(2.50,Math.max(1.60,d*.285)),length=Math.max(lower,upper)*.25;
 const turn=front-length,rear=turn-1.11;
 if(rear<-d+.41||x0+half<.995)return null;
 const halfRise=lower*step,gap=.055;
 const stair={x0,x1,mid,gap,front,turn,rear,lower,upper,step,rise,halfRise,
   laneWidth:(x1-x0)*.5-gap,lowX:(x0+mid-gap)*.5,highX:(mid+gap+x1)*.5,
   yaw:frame.yaw,rails:.053,radius:WALK_RADIUS};
 return {sourceId:source.id,type:source.type,w,d,doorW,doorH,doorU,edgeLength,finish:wallColor,
    wallDepth:cutDepth,beam,styles:style,levels,stair};
}
export function splitOpeningWall(x0,x1,y0,y1,holes){
 const cuts=[y0,y1];
 for(const h of holes){
   if(h.x1<=x0||h.x0>=x1||h.y1<=y0||h.y0>=y1)continue;
   cuts.push(clamp(h.y0,y0,y1),clamp(h.y1,y0,y1));
 }
 const ys=[...new Set(cuts)].sort((a,b)=>a-b),strips=[];
 for(let j=1;j<ys.length;j++){
   const a=ys[j-1],b=ys[j],ym=(a+b)*.5;
   const relevant=holes.filter(o=>o.y0<ym&&ym<o.y1&&o.x0<x1&&o.x1>x0).sort((l,r)=>l.x0-r.x0);
   let x=x0;
   for(const h of relevant){
     const xmin=clamp(h.x0,x0,x1);
     if(xmin-x>.0001)strips.push({x0:x,x1:xmin,y0:a,y1:b});
     x=Math.max(x,clamp(h.x1,x0,x1));
   }
   if(x1-x>.0001)strips.push({x0:x,x1,y0:a,y1:b});
 }
 return strips;
}
// Return null for a blocked logical step; floor surfaces outside the opening
// remain valid. Each flight changes height continuously under its true steps.
// The central rail cannot be crossed even when the two tread heights coincide.
export function indoorSurface(plan,x,z,previous){
 const s=plan.stair,r=s.radius*.92;
 const inShaft=x>s.x0&&x<s.x1&&z<s.front&&z>s.rear;
 if(!inShaft){
   if(previous.part!=='floor'){
     if(z<s.front-.0001)return null; // leave flights only at their front entrances
     if(previous.part==='lower'&&x>s.x0+r&&x<s.mid-s.gap-r)return {part:'floor',level:0,feet:plan.levels[0].feet};
     if(previous.part==='upper'&&x>s.mid+s.gap+r&&x<s.x1-r)return {part:'floor',level:1,feet:plan.levels[1].feet};
     return null;
   }
   // On 2F a physical guard rail borders the hole; a player cannot step
   // through the rail by grazing its edge. 1F keeps the same shaft rails.
   if(z>s.rear-r&&z<s.front&&x>s.x0-r&&x<s.x1+r)return null;
   if(previous.level===1&&z>=s.front&&z<s.front+r&&x>s.x0-r&&x<s.mid+r)return null;
   return {part:'floor',level:previous.level,feet:plan.levels[previous.level].feet};
 }
 const landing=z<=s.turn;
 if(x<s.x0+r||x>s.x1-r||z<s.rear+r)return null;
 if(landing){
   if(previous.part==='floor')return null;
   return {part:'landing',level:previous.level,feet:plan.levels[0].feet+s.halfRise};
 }
 const lower=x<s.mid-s.gap-r,upper=x>s.mid+s.gap+r;
 if(!lower&&!upper)return null;
 if(previous.part==='floor'&&(previous.z<s.front-.0001||previous.level!==Number(upper)))return null;
 if((previous.part==='lower'&&upper)||(previous.part==='upper'&&lower))return null;
 const t=clamp((s.front-z)/(s.front-s.turn),0,1);
 const h=lower?s.halfRise*t:s.halfRise+(s.rise-s.halfRise)*(1-t);
 const feet=plan.levels[0].feet+h;
 return {part:lower?'lower':'upper',level:previous.level,feet};
}
export function stairReservation(plan,pad=.14){
 const {stair:s}=plan;return {x0:s.x0-pad,x1:s.x1+pad,z0:s.rear-pad,z1:s.front+pad};
}
