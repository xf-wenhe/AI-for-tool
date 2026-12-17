/* NEON//DRIFT · 潮行 07
   Folding electric courier scooter. Mounted state is session-only: the normal
   save stores the player's last safe pavement position, not a second actor. */
(() => {
  'use strict';
  const T = window.THREE;
  const TAU = Math.PI*2;
  const RADIUS = .94;              // Narrowest safe aisle is 1.88 m.
  const CRUISE = 14.4, BOOST = 21.2, BACK = 4.2;
  const clamp = (v,a,b)=>Math.min(b,Math.max(a,v));
  const toward = (v,target,step)=>v+clamp(target-v,-step,step);

  class CityRide {
    constructor(scene,camera,world,player,api={}) {
      this.scene=scene;
      this.camera=camera;
      this.world=world;
      this.p=player;
      this.api=api;
      this.model=null;
      this.active=false;
      this.charge=100;
      this.flat=false;
      this.cooldown=0;
      this.distance=0;this.wheelTravel=0;
      this.stop();
    }

    // stop() is used by pause / focus loss. On foot the folded scooter has no
    // collider and needs no special exit coordinate, even alongside a wall.
    stop() {
      this.v=0; this.speed=0;
      this.braking=false; this.boosting=false;
      this.blockTime=0; this.reverseDelay=0;
      this.lastYaw=null; this.bank=0;
    }
    leave(reset=false) {
      this.stop();this.active=false;
      if (reset) { this.charge=100; this.cooldown=0; this.flat=false; }
      if (this.model) this.model.hide();
    }
    denial(game) {
      const p=this.p,d=game?.districts?.d;
      if (p.hp<=0 || Math.abs(p.y)>.001) return '落地后才能展开潮行';
      if (p.heat>0 || game?.duel) return '先结束对练或解除警戒';
      if (game?.job) return '声波快递只能步行配送';
      if (d?.valve || d?.recording || game?.signals?.active) return '先完成手头的操作，再展开潮行';
      if (this.world.isBlocked(p.x,p.z,RADIUS)) return '这里太窄了 · 走到开阔的街面再按 B';
      return '';
    }
    toggle(game) {
      if (this.active) {
        this.leave();
        this.api.sound?.('click');
        this.api.notice?.('收起潮行 · 本次骑行 '+Math.round(this.distance)+' 米');
        return true;
      }
      const reason=this.denial(game);
      if (reason) { this.api.notice?.(reason);return false; }
      if (!this.model) this.model=new RideModel(this.scene,this.camera);
      this.stop();this.active=true;this.distance=0;this.wheelTravel=0;
      this.api.sound?.('accept');
      this.api.notice?.('潮行 07 · W 提速　A / D 转向　空格刹车　B 收车');
      return true;
    }

    state() {
      if (!this.active) return null;
      return {
        active:true, kmh:Math.round(this.speed*3.6), speed:this.speed,
        boost:Math.round(this.charge),boosting:this.boosting,boostReady:!this.flat,
        braking:this.braking,blocked:this.blockTime>0,reverse:this.v<-.01,
        distance:Math.round(this.distance)
      };
    }

    // The normal mouse and arrow controls produce view yaw first. The board
    // follows that heading; A/D add steering without requiring cursor capture.
    step(dt,yaw,keys) {
      if (!this.active || !Number.isFinite(dt) || dt<=0) return yaw;
      const p=this.p;
      if (p.hp<=0 || p.heat>0 || p.y>.001) { this.leave(); return yaw; }
      const steer=Number(keys.has('KeyA'))-Number(keys.has('KeyD'));
      const gas=keys.has('KeyW'),back=keys.has('KeyS');
      const brake=keys.has('Space') || (gas&&back);
      const surge=keys.has('ShiftLeft') || keys.has('ShiftRight');
      // Use a swept sequence of short moves, including for delayed 5 Hz frames.
      // At top speed every displacement is <= 0.177 m, well inside the radius.
      const elapsed=Math.min(.25,dt),n=Math.ceil(elapsed*120),h=elapsed/n;
      const before=this.distance;
      let hit=false;
      for (let i=0;i<n;i++) {
        const speed=Math.abs(this.v);
        yaw=(yaw+steer*h*(2.18-.78*clamp(speed/BOOST,0,1)))%TAU;
        this.braking=brake || (back&&this.v>.01) || (gas&&this.v<-.01);
        if (!back || gas || brake) this.reverseDelay=0;
        else if (this.v>0) this.reverseDelay=.21;
        else this.reverseDelay=Math.max(0,this.reverseDelay-h);

        this.boosting=!!(gas&&surge&&!brake&&this.v>=4&&!this.flat&&this.blockTime<=0);
        if (this.boosting) {
          this.charge=Math.max(0,this.charge-28*h);
          this.cooldown=.75;
          if (this.charge===0) {this.flat=true;this.boosting=false;}
        } else {
          this.cooldown=Math.max(0,this.cooldown-h);
          if (!this.cooldown) this.charge=Math.min(100,this.charge+16*h);
          if (this.charge>=30) this.flat=false;
        }
        const target=brake?0:gas?(this.boosting?BOOST:CRUISE):back&&!this.reverseDelay?-BACK:0;
        const accel=brake?35:this.braking?24:this.boosting?14:gas?10:back?7:8;
        this.v=toward(this.v,target,accel*h);
        this.blockTime=Math.max(0,this.blockTime-h);
        if (Math.abs(this.v)<1e-7) { this.v=0; continue; }
        const x=p.x,z=p.z;
        const dx=-Math.sin(yaw)*this.v*h,dz=-Math.cos(yaw)*this.v*h;
        // Resolve each axis separately. A glancing impact can still slide;
        // a head-on impact loses its speed instead of storing it behind a wall.
        if (Math.abs(dx)>1e-9 && !this.world.isBlocked(x+dx,z,RADIUS)) p.x=x+dx;
        if (Math.abs(dz)>1e-9 && !this.world.isBlocked(p.x,z+dz,RADIUS)) p.z=z+dz;
        const distance=Math.hypot(p.x-x,p.z-z);
        const ratio=distance/(Math.abs(this.v)*h);
        if (ratio<.96) {
          if (ratio<.12) this.v=0;
          else this.v=clamp(this.v,-BACK,8);
          this.blockTime=.28;this.boosting=false;hit=true;
        }
        this.distance+=distance;
        this.wheelTravel+=this.v<0?-distance:distance;
      }
      if (hit) this.braking=true;
      this.speed=this.v===0 ? 0 : Math.min(BOOST,(this.distance-before)/elapsed);
      const last=this.lastYaw??yaw;
      const delta=Math.atan2(Math.sin(yaw-last),Math.cos(yaw-last));
      const bank=clamp(delta/elapsed,-2.3,2.3)*.056*clamp(this.speed/9,0,1);
      this.bank+=(bank-this.bank)*(1-Math.exp(-elapsed*8));
      this.lastYaw=yaw;
      return yaw;
    }
    draw(yaw,third,time,reducedEffects=false) {
      if (!this.active || !this.model) return;
      this.model.show(this,yaw,third,time,reducedEffects);
    }
    dispose() {
      this.leave(true);
      this.model?.dispose();
      this.model=null;
    }
  }

  const INK=0x101d33, TIRE=0x0a1121, SLATE=0x334966, STEEL=0x677fa1;
  const SEA=0x22a9b8, MINT=0x74ffed, ORANGE=0xff6842, WHITE=0xe8f7f3;
  const RUBY=0xff2649, ICE=0x93dcff, DIM=0x3c4b62;
  function shadedBox() {
    const geometry=new T.BoxGeometry(1,1,1);
    const attr=geometry.getAttribute('normal'),lit=[];
    for (let i=0;i<attr.count;i++) {
      // Small baked value changes keep the graphic silhouette legible even
      // under the lowest night-time exposure.
      const amount=.8+.2*attr.getY(i)+.15*attr.getZ(i)-.11*attr.getX(i);
      lit.push(amount,amount,amount);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(lit,3));
    return geometry;
  }
  class RideModel {
    constructor(scene,camera) {
      this.part=new T.Object3D();
      this.color=new T.Color();
      this.shell=new T.Group();
      scene.add(this.shell);
      const cube=shadedBox(),round=new T.CylinderGeometry(.5,.5,1,16);
      const painted=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
      const matte=new T.MeshLambertMaterial({color:0xffffff});
      const batch=(parent,geo,material,count,name)=>{
        const mesh=new T.InstancedMesh(geo,material,count);
        mesh.count=0;mesh.frustumCulled=false;mesh.name=name;
        parent.add(mesh);
        return mesh;
      };
      this.body=batch(this.shell,cube,painted,112,'ride · chassis');
      this.rims=batch(this.shell,round,matte,32,'ride · wheels');
      this.dash=batch(camera,cube,painted,56,'ride · instruments');
      // Keep the instruments inside the centre third of the viewport; leave
      // both lower corners readable for the radar and the speed HUD.
      this.dash.scale.set(.75,.77,1);
      this.dash.position.y=-.022;
      this.shell.name='ride · 07';
      this.hide();
      this.buildScooter();
      this.buildDashboard();
      this.lastSignals=-1;
      this.lastSpin=-1;
    }
    hide() {
      this.shell.visible=false;this.dash.visible=false;
    }
    // Build all three batches only once. Only two are visible in third person;
    // the first person instrument cluster is a single camera-local draw.
    at(mesh,index,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      const o=this.part;
      o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(rx,ry,rz);
      o.updateMatrix();
      mesh.setMatrixAt(index,o.matrix);
    }
    add(mesh,color,...pose) {
      const index=mesh.count++;
      this.at(mesh,index,...pose);
      mesh.setColorAt(index,this.color.setHex(color));
      return index;
    }
    buildScooter() {
      const box=(...v)=>this.add(this.body,...v);
      const disc=(...v)=>this.add(this.rims,...v);
      this.bands=[];this.spokes=[];
      this.shadow=disc(0x11192c,0,.026,0,.89,.018,1.72);
      // Axles, recessed hub rings and luminous rotating markers.
      for (const z of [-.585,.585]) {
        disc(TIRE,0,.277,z,.55,.183,.55,0,0,Math.PI/2);
        disc(STEEL,0,.277,z,.414,.189,.414,0,0,Math.PI/2);
        disc(INK,0,.277,z,.334,.194,.334,0,0,Math.PI/2);
        disc(SEA,0,.277,z,.148,.206,.148,0,0,Math.PI/2);
        for (const s of [-1,1]) {
          this.spokes.push({index:box(MINT,s*.103,.4,z,.014,.075,.034),s,z});
          box(SLATE,s*.121,.375,z+Math.sign(z)*-.106,.043,.358,.055,
            z<0?.73:-.73);
        }
      }
      // Low battery tray, curved nose built from bevel strips and rear rack.
      box(INK,0,.31,0,.423,.131,.98);
      box(SEA,0,.41,.06,.428,.081,.88);
      box(SLATE,0,.533,.224,.35,.265,.515);
      box(ORANGE,0,.639,.213,.387,.131,.552);
      box(TIRE,0,.748,.177,.414,.125,.527);
      box(INK,0,.549,-.398,.352,.49,.169,.27);
      box(SEA,0,.805,-.412,.433,.293,.21,-.26);
      box(WHITE,0,.834,-.527,.329,.094,.025,-.26);
      box(INK,0,.979,-.375,.127,.251,.129,.16);
      box(STEEL,0,1.053,-.346,.76,.049,.049);
      box(INK,0,1.123,-.397,.298,.142,.097,-.41);
      box(MINT,0,1.122,-.338,.205,.045,.017,-.41);
      box(SLATE,0,.607,.61,.502,.153,.348);
      this.tail=box(RUBY,0,.621,.797,.393,.079,.033);
      box(WHITE,0,.511,.766,.204,.088,.018);
      box(INK,0,.498,.779,.111,.028,.01);
      // Rider: articulated-looking seated silhouette, feet on the deck.
      box(INK,0,.869,.101,.382,.207,.352);
      box(ORANGE,0,1.127,.006,.494,.471,.322,-.19);
      box(INK,0,1.304,-.036,.548,.117,.318,-.19);
      box(WHITE,0,1.372,-.05,.389,.062,.325,-.19);
      box(TIRE,0,1.54,-.086,.378,.329,.36,-.07);
      box(STEEL,0,1.673,-.093,.358,.102,.354,-.06);
      box(MINT,0,1.545,-.253,.401,.095,.055,-.07);
      box(SEA,0,1.559,.101,.252,.053,.026);
      box(WHITE,0,1.7,-.082,.065,.08,.385);
      // A numbered insulated courier case and paired side panniers.
      box(SLATE,0,1.121,.248,.446,.393,.193,-.18);
      box(SEA,0,1.122,.341,.381,.321,.045,-.18);
      for(const x of [-.14,-.04])box(WHITE,x,1.118,.371,.022,.144,.018,-.18);
      for(const y of [1.048,1.188])box(WHITE,-.09,y,.37-(y-1.118)*.18,.113,.021,.018,-.18);
      box(WHITE,.089,1.188,.358,.118,.021,.018,-.18);
      box(WHITE,.098,1.113,.374,.024,.168,.019,-.18,0,-.35);
      for (const s of [-1,1]) {
        box(SLATE,s*.146,.822,-.061,.166,.186,.376,-.16);
        box(INK,s*.151,.635,-.189,.159,.381,.16,.14);
        box(STEEL,s*.153,.478,-.226,.167,.108,.247);
        box(SEA,s*.286,1.187,-.119,.135,.308,.175,.48);
        box(SLATE,s*.301,1.069,-.255,.132,.123,.235,.04);
        box(INK,s*.303,1.058,-.365,.135,.124,.126);
        box(WHITE,s*.301,1.083,-.277,.143,.118,.033);
        box(INK,s*.343,.638,.433,.166,.325,.473);
        box(ORANGE,s*.343,.741,.439,.183,.145,.486);
        box(WHITE,s*.343,.663,.679,.132,.043,.034);
        this.bands.push(box(MINT,s*.225,.336,.035,.025,.055,.704));
        this.bands.push(box(MINT,s*.343,.557,.681,.142,.042,.027));
      }
    }
    buildDashboard() {
      const box=(...v)=>this.add(this.dash,...v);
      // Grips frame the bottom of the view. The two edge indicators show
      // actual brake engagement; the centre scale is speed, not throttle.
      box(INK,0,-.286,-.44,.723,.052,.056);
      box(STEEL,0,-.258,-.455,.685,.014,.053);
      box(SLATE,0,-.296,-.461,.254,.157,.049,-.11);
      box(INK,0,-.286,-.425,.221,.125,.029);
      box(SEA,0,-.219,-.439,.28,.019,.085);
      this.speedBars=[];this.chargeBars=[];this.brakeLights=[];
      for (let i=0;i<9;i++) {
        this.speedBars.push(box(DIM,(i-4)*.021,-.261,-.403,.014,.033,.01));
        this.chargeBars.push(box(DIM,(i-4)*.021,-.296,-.403,.016,.012,.01));
      }
      for (const s of [-1,1]) {
        box(INK,s*.255,-.251,-.433,.188,.062,.096);
        box(STEEL,s*.292,-.213,-.493,.166,.019,.028,0,0,s*.16);
        box(ORANGE,s*.286,-.336,-.312,.148,.147,.273,.44,-s*.25);
        box(MINT,s*.265,-.284,-.365,.158,.14,.035,.44,-s*.25);
        box(TIRE,s*.251,-.245,-.415,.145,.115,.119,.16,-s*.15);
        box(SLATE,s*.246,-.197,-.44,.13,.051,.097,.1,-s*.2);
        this.brakeLights.push(box(ICE,s*.145,-.244,-.435,.025,.044,.038));
      }
    }
    show(ride,yaw,third,time,reduced) {
      const {p,braking,boosting}=ride;
      const bank=reduced?0:ride.bank;
      this.shell.visible=third;
      this.dash.visible=!third;
      if (third) {
        this.shell.position.set(p.x,p.y,p.z);
        this.shell.rotation.set(0,yaw,bank,'YXZ');
        // Rotate the tyre details by distance, never by wall-clock time.
        const spin=ride.wheelTravel/.275;
        if (spin!==this.lastSpin) {
          this.lastSpin=spin;
          for (const {index,s,z} of this.spokes) {
            this.at(this.body,index,s*.103,.277+.128*Math.cos(spin),z-.128*Math.sin(spin),
              .014,.075,.034,-spin);
          }
          this.body.instanceMatrix.needsUpdate=true;
        }
        if (bank!==this.lastBank) {
          this.lastBank=bank;
          this.at(this.rims,this.shadow,0,.026,0,.89,.018,1.72,0,0,-bank);
          this.rims.instanceMatrix.needsUpdate=true;
        }
      } else {
        this.dash.rotation.z=bank*.28;
      }
      const bars=Math.round(ride.speed/BOOST*9), cells=Math.ceil(ride.charge*.09);
      const signals=bars+cells*16+(braking?256:0)+(boosting?512:0)+
        (ride.v<0?1024:0)+(ride.flat?2048:0);
      if (signals===this.lastSignals) return;
      this.lastSignals=signals;
      const light=(mesh,i,tint)=>mesh.setColorAt(i,this.color.setHex(tint));
      light(this.body,this.tail,braking?0xff1919:ride.v<0?WHITE:0x831831);
      for (const i of this.bands) light(this.body,i,boosting?0xffde5e:MINT);
      for (const i of this.brakeLights) light(this.dash,i,braking?RUBY:ride.v<0?WHITE:ICE);
      for (let i=0;i<9;i++) {
        light(this.dash,this.speedBars[i],i>=bars?DIM:boosting?0xffde5e:MINT);
        light(this.dash,this.chargeBars[i],i>=cells?DIM:ride.flat?ORANGE:ICE);
      }
      this.body.instanceColor.needsUpdate=true;
      this.dash.instanceColor.needsUpdate=true;
    }
    dispose() {
      this.shell.removeFromParent();
      this.dash.removeFromParent();
      for (const mesh of [this.body,this.rims,this.dash]) mesh.dispose();
      // The dashboard and shell share their painted material and box geometry.
      for (const mesh of [this.body,this.rims]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  }

  window.CityRide=CityRide;
})();
