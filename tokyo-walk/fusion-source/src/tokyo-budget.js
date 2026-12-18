// Avoid permanent multisampled 4K buffers on an integrated GPU. A short
// initial loading spike should not cost visual quality for the whole walk.
export class FrameBudget{
  constructor(renderer){
    // No user-agent inference, no persisted hardware information. Keep the
    // chosen quality, including full shadows/reflective wet roads on Balanced.
    const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
    const gpu=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'';
    this.compact=/Intel.*\b(?:UHD|HD) Graphics|SwiftShader|Microsoft Basic Render|llvmpipe/i.test(gpu);
    this.renderer=renderer;this.quality='balanced';this.factor=1;this.reset();}
  reset(){
    this.elapsed=0;this.count=0;this.slow=0;this.over=0;this.good=0;this.cooldown=2.6;
  }
  resize(){
    const q=this.quality;
    const ceiling=q==='high'?1.8:q==='low'?.9:1.25;
    // Constrain the 3D drawing buffer, never CSS controls or map text.
    const budget=q==='high'?4000000:q==='low'?(this.compact?720000:940000):
      (this.compact?1080000:1720000);
    const max=Math.sqrt(budget/Math.max(1,innerWidth*innerHeight));
    const desired=Math.min(devicePixelRatio,ceiling,max)*this.factor;
    this.apply(Math.min(ceiling,Math.max(Math.min(1,max)*.62,desired)));
  }
  apply(value){
    const ratio=Math.round(value*1000)/1000;
    if(Math.abs(ratio-this.renderer.getPixelRatio())>.01)this.renderer.setPixelRatio(ratio);
  }
  select(quality){
    this.quality=quality;this.factor=1;this.reset();this.resize();
  }
  update(dt,running,settled){
    if(!running||(!settled&&!this.compact)||this.quality==='high'||document.hidden||dt<=.002)return;
    if(this.cooldown>0){this.cooldown-=dt;return;}
    this.elapsed+=dt;this.count++;
    if(dt>.026)this.slow++;
    if(dt>.035)this.over++;
    if(this.elapsed<(this.compact?1.7:2.5))return;
    const frames=this.count/this.elapsed,ratio=this.slow/this.count;
    let change=0;
    // A virtual/30 Hz display can deliver perfectly spaced frames near
    // 31-34 ms even on a blank tab. Lowering resolution cannot improve that.
    const capped=frames>=28&&ratio>.78&&this.over/this.count<.08;
    // Avoid dropping below a readable floor on Balanced or resizing a
    // sub-megapixel window to chase a one-off compilation hitch.
    const constrained=this.compact&&this.quality==='balanced';
    const congested=constrained?innerWidth*innerHeight>850000&&frames<47&&ratio>.19&&this.factor>.88:
      frames<37&&ratio>.27;
    if(!capped&&congested&&this.factor>.73)change=-.14;
    const spare=this.compact?settled&&frames>57&&ratio<.02:frames>54&&ratio<.04;
    if((spare||capped)&&this.factor<.999){
      this.good++;if(this.good>=4)change=.14;
    }else this.good=0;
    this.elapsed=this.slow=this.over=this.count=0;
    if(change){
      this.factor=Math.max(.72,Math.min(1,this.factor+change));
      this.resize();this.cooldown=3.8;this.good=0;
    }
  }
}
