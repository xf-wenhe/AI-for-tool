import * as T from 'three';
// A single, lazy 1024×512 locally painted atlas for the whole exhibition.
// Each style has a 6px inset and gutter. No per-building image allocations.
let shared,field;
export function surfaces(){
 if(shared)return shared;
 const c=document.createElement('canvas');c.width=1024;c.height=512;
 const p=c.getContext('2d',{alpha:false});
 let seed=78901;
 const r=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 const rect=(x,y,w,h,col)=>{p.fillStyle=col;p.fillRect(x,y,w,h);};
 const shade=(x,y,w,h,a,b,horizontal=false)=>{
  const g=p.createLinearGradient(x,y,x+(horizontal?w:0),y+(horizontal?0:h));g.addColorStop(0,a);g.addColorStop(1,b);
  rect(x,y,w,h,g);
 };
 function block(n,paint){
  p.save();p.translate(n%4*256,Math.floor(n/4)*256);
  p.beginPath();p.rect(0,0,256,256);p.clip();paint();p.restore();
 }
 function mineral(brick){
  const rows=brick?27:9,w=brick?23:45,h=256/rows;
  rect(0,0,256,256,brick?'#c2aba2':'#969792');
  for(let row=0;row<rows;row++)for(let x=-w+(row%2)*w/2;x<256;x+=w){
   const g=brick?195+r()*58:214+r()*26;
   const y=row*h;
   rect(x+.5,y+.45,w-.88,h-.75,'rgb('+g+','+(g-r()*12)+','+(g-r()*15)+')');
   rect(x+.75,y+.5,w-1.4,.78,'#fff5da7d');rect(x+1,y+h-1.15,w-1.1,.74,'#21190e3a');
  }
  for(let i=0;i<3200;i++)rect(r()*256,r()*256,r()*1.8+.32,.61,r()<.5?'#654e301c':'#ffffff49');
  shade(0,0,256,256,'#5c5a521f','#ffffff00');
 }
 block(0,()=>mineral(false));block(1,()=>mineral(true));
 block(2,()=>{
  rect(0,0,256,256,'#eee0cb');
  for(let x=0;x<256;x+=21){
   shade(x,0,21,256,'#58371f4c','#ffffff10',true);
   rect(x,0,1.3,256,'#412714a6');rect(x+1.35,0,.73,256,'#fff3da94');
  }
  for(let i=0;i<320;i++){
   const x=r()*256,y=r()*256;
   p.strokeStyle=r()<.6?'#603f2f27':'#ffffff39';p.lineWidth=r()*.8+.23;
   p.beginPath();p.moveTo(x,y);p.quadraticCurveTo(x+r()*5-2.5,y+24,x,y+25+r()*98);p.stroke();
  }
  shade(0,0,256,256,'#412c2038','#fff4ce05');
 });
 block(3,()=>{
  shade(0,0,256,256,'#a1a5aa','#dad9d3',true);
  for(let y=0;y<256;y+=.96)rect(0,y,256,.78,r()>.5?'#e4ecf540':'#666f7645');
  for(let i=0;i<=6;i++){
   const x=256*i/6;rect(x,0,.89,256,'#56626c68');rect(x+1.2,0,.92,256,'#f0fff3cc');
  }
  shade(0,0,256,256,'#ffffff42','#657c8c4b');
 });
 function glaze(tall){
  shade(0,0,256,256,'#b8ccd8','#71858e');
  const cols=tall?11:3,rows=tall?8:1,w=256/cols,h=256/rows;
  for(let i=0;i<18;i++){
   const x=i*16-4,y=105+r()*105;
   rect(x,y,18,256-y,'#2e404369');rect(x+r()*9,y-6,6,8,'#2b354352');
   for(let j=y+2;j<256;j+=7)for(let q=0;q<3;q++)rect(x+2+q*5,j,3.25,3.11,r()<.22?'#ffdb9248':'#20262c84');
  }
  for(let y=0;y<256;y+=h)for(let x=0;x<256;x+=w){
   const lit=r()>.72;
   rect(x,y,w,h,lit?'#eadeb421':'#0a16221d');
   const n=lit?r()*.44:r()*.13;
   p.globalAlpha=n;rect(x+1,y+2,w-2,h*(.15+r()*.68),'#d5d8c8');p.globalAlpha=1;
   if(lit){rect(x+w*.19,y+h*.27,w*.55,1.4,'#fff1c8a2');rect(x+w*.64,y+h*.39,w*.26,.8,'#ffe6aa64');}
   rect(x,y,1.38,h,'#26323bdb');rect(x+1.45,y,1,h,'#c5cfd3a6');
   rect(x,y,w,tall?2.36:6.74,'#2c3a3bc4');rect(x,y+(tall?2.43:6.87),w,1.31,'#c3cecdad');
  }
  p.save();p.transform(1,0,-.46,1,80,0);
  shade(22,0,72,256,'#dff5ff00','#e2f5ff25',true);shade(175,0,48,256,'#dbe6eb28','#dfeaff00',true);
  p.restore();
 }
 block(4,()=>glaze(false));block(5,()=>glaze(true));
 block(6,()=>{
  rect(0,0,256,256,'#a4a8ab');
  for(let j=0;j<25;j++){
   const y=j*10.5;shade(0,y,256,10.5,'#75838c','#d9e0df');
   rect(0,y+10,256,.95,'#1a2027a3');
  }
  for(let i=0;i<40;i++){
   const x=i*6.5;shade(x,0,4.5,256,'#151b257f','#f6f7eeae',true);
  }
 });
 block(7,()=>{
  rect(0,0,256,256,'#9da79b');
  for(let i=0;i<3900;i++){
   const x=r()*256,y=r()*256;
   p.fillStyle=['#f0f1be9b','#e1e7d786','#39554798','#8ea07267'][i%4];
   p.beginPath();p.ellipse(x,y,2+r()*5,1+r()*2,Math.PI*(r()-.5),0,Math.PI*2);p.fill();
  }
  shade(0,0,256,256,'#ffffff08','#0a1d1b99');
  rect(0,0,26,26,'#ffffff');
 });
 shared=new T.CanvasTexture(c);shared.colorSpace=T.SRGBColorSpace;shared.anisotropy=4;return shared;
}
// Linear relief / perceptual roughness / metalness for the albedo above.
// A single tiny shared texture, generated once on the first exhibit. It has
// the same tile layout and referenced neutral swatch as the albedo; no masks
// are inferred from RGB or dependent on lighting or screenshot data.
const materialRanges=[
  [.77,0],[.80,0],[.67,0],[.41,.29],[.29,0],[.24,0],[.62,0],[.89,0]
];
const salt=(x,y)=>((Math.imul(x+20,1597334677)^Math.imul(y+17,1376312589))>>>8&255)/255-.5;
const mod=(x,m)=>((x%m)+m)%m;
const edge=(x,y,w,h)=>Math.min(mod(x,w),w-mod(x,w),mod(y,h),h-mod(y,h));
const soften=x=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
function surfacePixel(tile,x,y){
  const [r,m]=materialRanges[tile];
  const grain=salt(x>>1,y>>1);
  let h=0,rough=r,metal=m;
  if(tile===0||tile===1){
    const rows=tile===1?27:9,w=tile===1?23:45,step=256/rows;
    const row=Math.floor(y/step),join=edge(x-(row%2)*w/2,y,w,step);
    h=soften((join-.62)/3.4)*.52-.26;
    rough+=.09*(1.-soften(join/4))+.077*grain;
  }else if(tile===2){
    const join=edge(x,12,21,256);
    h=soften(join/2.2)*.42-.21;
    h+=.12*Math.sin(x*2.18+Math.sin(y*.080)+.3*Math.sin(y*.15+x*.54));
    rough+=.088*grain;
  }else if(tile===3){
    h=Math.sin(y*.86)*.038;
    rough+=.14*grain;
  }else if(tile===4||tile===5){
    const w=tile===5?256/11:256/3,hg=tile===5?32:256;
    const rim=1.-soften((edge(x,y,w,hg)-1.15)/1.9);
    rough+=.30*rim;
    metal=.19*rim;
    h=.06*rim;
  }else if(tile===6){
    h=.32*(.5-.5*Math.cos(y*(2*Math.PI/10.5)))+.16*Math.cos(x*(2*Math.PI/6.5))-.20;
    rough+=.07*grain;
  }else if(x<27&&y<27){
    rough=.78;
  }else{
    h=.052*grain;
    rough+=.05*grain;
  }
  return [h+.5,rough,metal,1];
}
export function civicOptics(){
 if(field)return field;
 const w=512,h=256,bytes=new Uint8Array(w*h*4);
 for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
   const x=xx*2,y=yy*2,tile=(x>>8)+(y>>8)*4;
   const optics=surfacePixel(tile,x%256,y%256);
   // Canvas base map is stored flipped by the renderer; use the same V here.
   const dest=((h-1-yy)*w+xx)*4;
   for(let k=0;k<4;k++)bytes[dest+k]=Math.round(Math.max(0,Math.min(1,optics[k]))*255);
 }
 field=new T.DataTexture(bytes,w,h,T.RGBAFormat);
 field.generateMipmaps=true;field.minFilter=T.LinearMipmapLinearFilter;field.magFilter=T.LinearFilter;
 field.name='civic 512x256 linear relief/roughness/metalness';
 field.needsUpdate=true;
 return field;
}
export function coat(geo,tile){
 const uv=geo.attributes.uv;
 for(let i=0;i<uv.count;i++){
  if(tile<0){uv.setXY(i,781/1024,1-269/512);continue;}
  uv.setXY(i,(tile%4*256+5+246*uv.getX(i))/1024,1-(Math.floor(tile/4)*256+251-246*uv.getY(i))/512);
 }
 return geo;
}
export function curved(w,d,h,tone){
 const cols=28,rows=16,geo=new T.PlaneGeometry(w,d,cols,rows);
 const p=geo.attributes.position,colors=new Float32Array(p.count*3),c=new T.Color(tone);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=-p.getY(i),u=Math.abs(x*2/w),v=Math.abs(2*z/d);
  const dist=Math.max(v,Math.max(0,u-.46)/.54),lift=(u*v)**2.9;
  const y=h*(1-dist**.71+.25*lift);
  p.setXYZ(i,x,y,z);c.toArray(colors,i*3);
 }
 geo.computeVertexNormals();geo.setAttribute('color',new T.BufferAttribute(colors,3));
 return coat(geo,6);
}

