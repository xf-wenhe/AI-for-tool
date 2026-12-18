/* NEON//DRIFT • One clipped reflection for the four Tidelight basins. */
(function (host) {
  'use strict';
  const T = host.THREE;
  const level = .119;
  const spans = [9.11,8.69];
  const centers = [[-8.64,-8.64],[-8.64,8.64],[8.64,-8.64],[8.64,8.64]];
  const profile = {
    low: null,
    medium: {edge:256, area:.011, distance:37, interval:95, still:330},
    high: {edge:448, area:.005, distance:44, interval:47, still:190},
  };
  const bias = new T.Matrix4().set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);

  function daylight(hour, weather, sun, moon) {
    const phase = (hour-6)*Math.PI/12;
    const y = Math.sin(phase), x = Math.cos(phase);
    sun.set(x,y,-.34).normalize();
    moon.set(-x, -y,-.54).normalize();
    const ramp = T.MathUtils.smoothstep;
    const altitude = sun.y;
    return {
      day: ramp(altitude,-.15,.25), sun: ramp(altitude,-.024,.09)*(1-weather*.70),
      moon: ramp(-altitude,.04,.24)*(1-weather*.77), twilight:ramp(1-Math.abs(altitude),.64,.99),
    };
  }

  class PlanarCamera {
    constructor() {
      this.camera = new T.PerspectiveCamera();
      this.source = new T.Vector3(); this.forward = new T.Vector3();
      this.up = new T.Vector3(); this.target = new T.Vector3();
      this.projection = new T.Matrix4(); this.used = new T.Matrix4();
      this.inverse = new T.Matrix4(); this.clip = new T.Plane(); this.plane = new T.Vector4();
      this.corner = new T.Vector4();
    }
    place(original, surfaceY) {
      const source = this.source.setFromMatrixPosition(original.matrixWorld);
      if (source.y <= surfaceY+.035) return false;
      const mirror = this.camera;
      mirror.position.set(source.x,2*surfaceY-source.y,source.z);
      this.forward.set(0,0,-1).transformDirection(original.matrixWorld);
      this.up.set(0,1,0).transformDirection(original.matrixWorld);
      // Reflection reverses handedness. A reflected up and forward reconstruct
      // a right-handed camera; the projective texture matrix accounts for it.
      this.target.copy(this.forward);
      this.target.y *= -1;
      this.target.add(mirror.position);
      mirror.up.copy(this.up); mirror.up.y *= -1;
      mirror.lookAt(this.target);
      mirror.updateMatrixWorld();
      mirror.near=original.near; mirror.far=original.far;
      mirror.layers.mask=original.layers.mask;
      mirror.projectionMatrix.copy(original.projectionMatrix);
      this.projection.multiplyMatrices(bias,mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

      // Replace the projection's near plane with y=surfaceY in view space.
      // Keep the geometry on the air side. Texture UVs use the unmodified
      // projection above so both positions share exactly the same x/y/w.
      this.clip.normal.set(0,1,0); this.clip.constant = -surfaceY;
      this.clip.applyMatrix4(mirror.matrixWorldInverse);
      const p=this.plane.set(this.clip.normal.x,this.clip.normal.y,this.clip.normal.z,this.clip.constant);
      const m=mirror.projectionMatrix.elements;
      this.corner.set(Math.sign(p.x),Math.sign(p.y),1,1)
        .applyMatrix4(this.inverse.copy(mirror.projectionMatrix).invert());
      const denom=p.dot(this.corner);
      if (!(denom>1e-5)) return false;
      p.multiplyScalar(2/denom);
      m[2]=p.x-m[3]; m[6]=p.y-m[7]; m[10]=p.z-m[11]; m[14]=p.w-m[15];
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
      return true;
    }
  }

  function basinGeometry() {
    const vertices=[],indices=[];
    const w=spans[0]/2, d=spans[1]/2;
    for (const [x,z] of centers) {
      const i=vertices.length/3;
      vertices.push(x-w,0,z-d,x+w,0,z-d,x+w,0,z+d,x-w,0,z+d);
      indices.push(i,i+2,i+1,i,i+3,i+2);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);geo.computeBoundingSphere();
    return geo;
  }

  function water(uniforms) {
    return new T.ShaderMaterial({
      uniforms, fog:false,
      vertexShader:`
        uniform mat4 mirrorMatrix;
        varying vec3 worldPoint;
        varying vec4 mirrorPoint;
        void main(){
          vec4 p=modelMatrix*vec4(position,1.);
          worldPoint=p.xyz;
          mirrorPoint=mirrorMatrix*p;
          gl_Position=projectionMatrix*viewMatrix*p;
        }
      `,
      fragmentShader:`
        uniform sampler2D reflected;
        uniform float clock, rain, day, reflectReady, normalAmount;
        uniform vec3 sunDir, moonDir;
        uniform vec2 keyStrength;
        varying vec3 worldPoint;
        varying vec4 mirrorPoint;

        vec2 slope(vec2 p,vec2 k,float phase,float amp){
          return amp*k*cos(dot(p,k)-phase);
        }
        void main(){
          // Small directional capillary/gravity wavelets with analytic height
          // gradients; no noise textures, screen-space sparkles or fake lamp strips.
          vec2 p=worldPoint.xz;
          vec2 g=slope(p,vec2(3.2,1.14),clock*2.34,.021)
                +slope(p,vec2(-.91,2.46),clock*1.73,.029)
                +slope(p,vec2(5.4,-3.9),clock*3.16,.006+rain*.009);
          vec3 n=normalize(vec3(-g.x*normalAmount,1.,-g.y*normalAmount));
          vec3 v=normalize(cameraPosition-worldPoint);
          vec3 r=reflect(-v,n);
          float facing=clamp(dot(n,v),0.,1.);
          // Air to water n≈1.333 -> 2.04% reflectance head on.
          float grazing=1.-facing;
          float f=.0204+.9796*grazing*grazing*grazing*grazing*grazing;
          vec3 zenith=mix(vec3(.013,.038,.092),vec3(.19,.37,.71),day);
          vec3 horizon=mix(vec3(.092,.064,.15),vec3(.56,.54,.64),day);
          vec3 env=mix(horizon,zenith,smoothstep(.02,.62,r.y));
          float safeW=max(.001,mirrorPoint.w);
          vec2 uv=mirrorPoint.xy/safeW+.048*n.xz*mix(1.,.6,rain);
          float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
          if(reflectReady>.5 && mirrorPoint.w>.001 && edge>0.){
            vec3 image=texture2D(reflected,uv).rgb;
            env=mix(env,image,smoothstep(.0,.055,edge)*(.92-.14*rain));
          }
          vec3 depth=mix(vec3(.003,.026,.033),vec3(.008,.090,.101),day);
          // A faint floor through clear water, then absorption at grazing angles.
          vec2 tile=abs(fract(p*.58)-.5);
          depth*=1.+.18*step(max(tile.x,tile.y),.47)*facing;
          depth*=mix(.59,1.,facing);
          float exponent=mix(110.,48.,rain);
          float sunSpec=pow(max(0.,dot(r,sunDir)),exponent)*keyStrength.x;
          float moonSpec=pow(max(0.,dot(r,moonDir)),exponent)*keyStrength.y;
          vec3 lit=env*f+depth*(1.-f);
          lit+=f*(vec3(1.,.70,.40)*sunSpec*.68+vec3(.39,.56,1.)*moonSpec*.20);
          gl_FragColor=vec4(lit,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  class CityOptics {
    constructor() {
      this.mirror=new PlanarCamera(); this.pass=false; this.target=null;
      this.last=-Infinity; this.source=null; this.passCount=0;
      this.lastPosition=new T.Vector3(); this.lastForward=new T.Vector3();
      this.lastProjection=new T.Matrix4(); this.test=new T.Vector3(); this.bounds=new T.Vector3();
      this.buff=new T.Vector2();
      this.lastQuality=null; this.good=false;
      this.uniforms={
        reflected:{value:null}, mirrorMatrix:{value:this.mirror.used}, reflectReady:{value:0},
        clock:{value:0}, rain:{value:0}, day:{value:.04}, normalAmount:{value:1},
        sunDir:{value:new T.Vector3()}, moonDir:{value:new T.Vector3()},
        keyStrength:{value:new T.Vector2()},
      };
      this.geometry=basinGeometry(); this.material=water(this.uniforms);
    }
    attach(group,x,z,world) {
      const mesh=new T.Mesh(this.geometry,this.material);
      mesh.name='Tidelight / optically reflected water';
      mesh.position.set(x,level,z);
      mesh.onBeforeRender=(renderer,scene,camera)=>{
        if (!this.pass) this.updateReflection(renderer,scene,camera,mesh,world);
      };
      group.add(mesh);
    }
    setScene(hour,weather,sky,key,ambient,textureLight,rim) {
      const u=this.uniforms, rain=weather?.rain || 0;
      const {day,sun,moon,twilight}=daylight(hour,rain,u.sunDir.value,u.moonDir.value);
      u.rain.value=rain;u.day.value=day;u.keyStrength.value.set(sun,moon);
      if(sky) {
        sky.daylight.value=day;
        sky.sunDirection.value.copy(u.sunDir.value);
        sky.moonDirection.value.copy(u.moonDir.value);
        sky.celestial.value.set(sun,moon,twilight);
      }
      key.position.copy(sun>moon?u.sunDir.value:u.moonDir.value).multiplyScalar(18);
      key.color.set(sun>moon?0xffd4ad:0xb4caff);
      key.intensity=1.66*sun+.42*moon;
      ambient.color.set(0xb7d3fa);ambient.groundColor.set(0x666282);
      ambient.intensity=1.24+.76*day;
      rim.intensity=.53-.19*day;
      textureLight.direction.value.copy(key.position).normalize();
      textureLight.amount.value=.54*sun+.18*moon;
    }
    area(camera,center) {
      let max=0;
      for(const [x,z] of centers) {
        let minX=1,maxX=-1,minY=1,maxY=-1, visible=false, clipped=false;
        for(const sx of [-1,1]) for(const sz of [-1,1]) {
          const v=this.test.set(center.x+x+sx*spans[0]/2,center.y,center.z+z+sz*spans[1]/2)
            .applyMatrix4(camera.matrixWorldInverse);
          if(v.z>=-camera.near) {clipped=true;continue;}
          visible=true; v.applyMatrix4(camera.projectionMatrix);
          minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);
          minY=Math.min(minY,v.y);maxY=Math.max(maxY,v.y);
        }
        // A pool may cross the near plane. Conservatively render when the
        // visible part touches the viewport (the mesh already passed frustum culling).
        if(visible&&clipped && minX<1.13&&maxX>-1.13&&minY<1.13&&maxY>-1.13) return 1;
        if(visible) max+=Math.max(0,Math.min(1,maxX)-Math.max(-1,minX))*
          Math.max(0,Math.min(1,maxY)-Math.max(-1,minY))*.25;
      }
      return max;
    }
    updateReflection(renderer,scene,camera,mesh,world) {
      const fx=world.effects, cfg=profile[fx.quality];
      const u=this.uniforms;
      u.clock.value=world.ambientTime||0;
      u.normalAmount.value=fx.reducedEffects ? .45 : 1;
      u.reflectReady.value=0;
      if (!cfg) { this.dropTarget();return; }
      const current=performance.now();
      const center=this.bounds.setFromMatrixPosition(mesh.matrixWorld);
      const source=this.mirror.source.setFromMatrixPosition(camera.matrixWorld);
      if (source.y<=center.y+.035||source.distanceToSquared(center)>cfg.distance*cfg.distance||
        this.area(camera,center)<cfg.area) return;
      renderer.getDrawingBufferSize(this.buff);
      const scale=Math.min(1,cfg.edge/Math.max(1,this.buff.x,this.buff.y));
      const w=Math.max(1,Math.round(this.buff.x*scale)),h=Math.max(1,Math.round(this.buff.y*scale));
      const changed=!this.target||this.target.width!==w||this.target.height!==h||
        this.lastQuality!==fx.quality||this.source!==camera;
      const facing=this.mirror.forward.set(0,0,-1).transformDirection(camera.matrixWorld);
      const projection=camera.projectionMatrix.elements, stored=this.lastProjection.elements;
      const moved=source.distanceToSquared(this.lastPosition)>.018||facing.dot(this.lastForward)<.99965||
        !this.lastProjection.equals(camera.projectionMatrix);
      const invalid=this.good&&(source.distanceToSquared(this.lastPosition)>9||facing.dot(this.lastForward)<.94||
        Math.abs(projection[5]-stored[5])>.20*Math.abs(stored[5]));
      const age=current-this.last;
      // Smooth FOV changes are motion, not target invalidation: switching to
      // first person and photo zoom must still obey the quality backoff.
      if(!changed&&age<(moved?cfg.interval:cfg.still)) {
        if(this.good&&!invalid)u.reflectReady.value=1;
        return;
      }
      if(!this.mirror.place(camera,center.y))return;
      if(!this.target) {
        this.target=new T.WebGLRenderTarget(w,h,{
          type:T.UnsignedByteType, depthBuffer:true, stencilBuffer:false, generateMipmaps:false,
        });
        this.target.texture.name='Tidelight / clipped reflection';
        u.reflected.value=this.target.texture;
      } else if(this.target.width!==w||this.target.height!==h) this.target.setSize(w,h);
      const old=renderer.getRenderTarget(), face=renderer.getActiveCubeFace(), mip=renderer.getActiveMipmapLevel();
      const shadow=renderer.shadowMap.autoUpdate, xr=renderer.xr.enabled, reset=renderer.info.autoReset;
      const visible=mesh.visible, hands=camera.visible;
      const rain=world.atmosphere.rain.visible, streak=world.atmosphere.light.visible;
      const view = camera.viewport;
      this.pass=true;mesh.visible=false;camera.visible=false;
      // Rain and its screen-style curb sheen belong to the viewer, not the planar mirror pass.
      world.atmosphere.rain.visible=world.atmosphere.light.visible=false;
      renderer.shadowMap.autoUpdate=false;renderer.xr.enabled=false;renderer.info.autoReset=false;
      try {
        renderer.setRenderTarget(this.target);
        renderer.state.buffers.depth.setMask(true);
        if (!renderer.autoClear) renderer.clear();
        renderer.render(scene,this.mirror.camera);
        this.mirror.used.copy(this.mirror.projection);
        this.lastProjection.copy(camera.projectionMatrix);
        this.lastPosition.copy(source);this.lastForward.copy(facing);
        this.source=camera;this.last=current;this.lastQuality=fx.quality;
        this.good=true;u.reflectReady.value=1;this.passCount++;
      } finally {
        this.pass=false;
        mesh.visible=visible;camera.visible=hands;
        world.atmosphere.rain.visible=rain;world.atmosphere.light.visible=streak;
        renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadow;renderer.info.autoReset=reset;
        renderer.setRenderTarget(old,face,mip);
        if(view)renderer.state.viewport(view);
      }
    }
    dropTarget() {
      if(!this.target)return;
      this.target.dispose();this.target=null;this.good=false;this.uniforms.reflected.value=null;
    }
    dispose() {this.dropTarget();this.geometry.dispose();this.material.dispose();}
  }

  host.CityOptics=CityOptics;
  if(typeof module!=='undefined')module.exports={CityOptics,PlanarCamera,daylight,level};
})(typeof window==='undefined'?globalThis:window);
