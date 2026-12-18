// Local postcards are composed from the WebGL canvas only. No camera,
// desktop capture, external fonts, uploads or automatic downloads.
const $=id=>document.getElementById(id);
const filters={
  color:'none',
  memory:'contrast(.9) saturate(.85) sepia(.19) brightness(1.1)',
  silver:'grayscale(1) contrast(1.17) brightness(1.04)'
};
export class StreetCamera{
  constructor({renderer,camera,world,canvas,state,city,clearControls,stopWalking,onCapture,placeLabel}){
    Object.assign(this,{renderer,camera,world,canvas,state,city,clearControls,stopWalking,onCapture,placeLabel});
    this.active=false;this.preview=false;this.url=null;this.serial=0;
    this.filter='color';this.paper=true;this.focal=24;
    $('photo-toggle').onclick=()=>this.open();
    $('photo-close').onclick=()=>this.close();
    $('photo-again').onclick=()=>this.again();
    $('photo-shutter').onclick=()=>this.shoot();
    $('photo-grid').onclick=()=>{
      $('finder-lines').hidden=!$('finder-lines').hidden;
      $('photo-grid').setAttribute('aria-pressed',String(!$('finder-lines').hidden));
    };
    $('photo-paper').onclick=()=>{
      this.paper=!this.paper;
      $('photo-paper').textContent=this.paper?'明信片':'纯照片';
      $('photo-paper').setAttribute('aria-pressed',String(this.paper));
    };
    for(const item of document.querySelectorAll('[data-lens]')){
      item.onclick=()=>this.zoom(Number(item.dataset.lens));
    }
    for(const item of document.querySelectorAll('[data-film]')){
      item.onclick=()=>{
        this.filter=item.dataset.film;
        if(this.active)this.applyFilter();
        for(const opt of document.querySelectorAll('[data-film]')){
          opt.setAttribute('aria-pressed',String(opt===item));
        }
      };
    }
  }
  zoom(mm){
    this.focal=mm;
    this.camera.zoom=mm/24;
    this.camera.updateProjectionMatrix();
    for(const item of document.querySelectorAll('[data-lens]')){
      item.setAttribute('aria-pressed',String(+item.dataset.lens===mm));
    }
  }
  open(){
    if(!this.state.running||this.active)return;
    this.stopWalking();this.clearControls();this.active=true;this.priorFov=this.camera.fov;this.camera.fov=68;this.zoom(this.focal);
    document.body.classList.add('in-photo');
    this.applyFilter();
    $('photo-panel').hidden=false;
    $('photo-toggle').setAttribute('aria-pressed','true');
    $('photo-shutter').focus({preventScroll:true});
  }
  applyFilter(){this.canvas.style.filter=filters[this.filter];}
  close(){
    if(!this.active)return;
    this.again();this.active=false;
    this.clearControls();
    this.camera.fov=this.priorFov;this.camera.zoom=1;this.camera.updateProjectionMatrix();this.canvas.style.removeProperty('filter');
    $('photo-panel').hidden=true;
    document.body.classList.remove('in-photo');
    $('photo-toggle').setAttribute('aria-pressed','false');
  }
  again(){
    this.preview=false;this.serial++;
    $('photo-result').hidden=true;
    $('photo-preview').removeAttribute('src');
    $('photo-download').removeAttribute('href');
    $('photo-message').textContent='';
    $('photo-shutter').disabled=false;
    if(this.url)URL.revokeObjectURL(this.url);
    this.url=null;
  }
  handle(e){
    if(!this.active)return false;
    if(e.code==='Escape'){
      if(this.preview)this.again();else this.close();
      return true;
    }
    if(e.code==='Space'){
      e.preventDefault();
      if(!this.preview)this.shoot();
      return true;
    }
    if(this.preview)return true;
    if(/^Digit[1234]$/.test(e.code)){
      this.zoom([24,35,50,85][Number(e.code.slice(-1))-1]);
      return true;
    }
    return ['KeyE','KeyV','KeyR','KeyG','KeyM','KeyB'].includes(e.code);
  }
  shoot(){
    if(!this.active||this.preview||$('photo-shutter').disabled)return;
    const id=++this.serial;this.onCapture?.();
    this.clearControls();
    $('photo-shutter').disabled=true;
    const place=this.placeLabel?.()??(this.city.ride?('山手线车窗 · '+this.city.ride.to.name+'方向'):this.city.deck?.name??(this.city.active?
      this.city.active.name+'  /  '+(this.city.floor+1)+'F  '+this.city.room:
      this.city.areaLabel(this.state.x,this.state.z)));
    const pic=document.createElement('canvas'),source=this.canvas;
    // Re-render and read immediately. The live renderer deliberately keeps
    // preserveDrawingBuffer off so a postcard never slows normal walking.
    this.renderer.render(this.world,this.camera);
    const w=source.width,h=source.height,short=Math.min(w,h);
    const pad=this.paper?Math.round(short*.033):0;
    const band=this.paper?Math.round(Math.max(short*.128,w*.081)):0;
    pic.width=w+pad*2;pic.height=h+pad*2+band;
    const ctx=pic.getContext('2d');
    ctx.fillStyle='#f4f1e9';ctx.fillRect(0,0,pic.width,pic.height);
    ctx.save();ctx.filter=filters[this.filter];ctx.drawImage(source,pad,pad);ctx.restore();
    const credit='© OpenStreetMap contributors · ODbL';
    if(this.paper){
      ctx.textBaseline='middle';
      const base=pad+h;
      ctx.fillStyle='#1e3b34';ctx.font='700 '+Math.round(.293*band)+'px "Songti SC","SimSun",serif';
      ctx.fillText(place,pad,base+band*.406,w*.69);
      ctx.font='500 '+Math.round(.162*band)+'px "Microsoft YaHei",sans-serif';
      ctx.fillStyle='#455952';ctx.fillText('东 京    /    '+$('weather-time').textContent+'    /    '+this.focal+' mm',pad,base+.806*band,w*.51);
      ctx.textAlign='right';
      ctx.font='bold '+Math.round(.182*band)+'px Georgia';
      ctx.fillStyle='#a9442b';ctx.fillText('T O K Y O   /   W A L K',w+pad,base+band*.426,w*.268);
      ctx.font=Math.max(9,Math.round(.136*band))+'px Arial';
      ctx.fillStyle='#51645b';ctx.fillText(credit,w+pad,base+.804*band,w*.425);
    }else{
      const sz=Math.max(10,Math.round(short*.016));
      ctx.font=sz+'px Arial';ctx.textAlign='right';ctx.textBaseline='middle';
      const span=Math.min(w*.78,ctx.measureText(credit).width+sz);
      ctx.fillStyle='#17231fcc';ctx.fillRect(w-span,h-sz*1.7,span,sz*1.7);
      ctx.fillStyle='#fff';ctx.fillText(credit,w-sz*.45,h-sz*.84,span-sz);
    }
    const deliver=blob=>{
      if(!this.active||id!==this.serial)return;
      $('photo-shutter').disabled=false;
      if(!blob){$('photo-message').textContent='没有生成照片，请重试。';return;}
      this.url=URL.createObjectURL(blob);this.preview=true;
      $('photo-preview').src=this.url;
      const anchor=$('photo-download');
      anchor.href=this.url;anchor.download='东京漫步-'+place.replace(/[\\/:*?"<>|]/g,'_').slice(0,36)+'-'+Date.now()+'.jpg';
      anchor.textContent=this.paper?'保存明信片':'保存照片';
      $('photo-result').hidden=false;anchor.focus({preventScroll:true});
    };
    try{pic.toBlob(deliver,'image/jpeg',.95);}catch{deliver(null);}
  }
}
