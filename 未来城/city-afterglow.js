/* 霓城：失序 · 余响
 * Miniatures attached to existing buildings, not interactable terminals.
 * Each variant is a fixed sheet of parts in the local frame of its support.
 * The only inputs are confirmed story choices and already running game time.
 */
(() => {
  'use strict';
  const pi=Math.PI, ink=0x10182a,navy=0x293c5e,metal=0x638496;
  const milk=0xfff4d4,blue=0x8fdcff,mint=0x63f8cd,gold=0xffc46c;
  const rose=0xff8469,red=0xe74a47,leaf=0x62db78,wood=0x955949;
  const CASE=0,LIGHT=1,ROUND=2;
  const REEL=1,WAVE=2,STEAM=3;

  // Only the four lettering blocks on the east wall need type. Keeping these
  // as line segments avoids textures, fonts and a separate transparent layer.
  const lettering={
    '共':[[0,2,8,2],[1.9,.2,1.9,5],[6.1,.2,6.1,5],[0,5,8,5],[2.8,6,.6,8],[5.2,6,7.5,8]],
    '享':[[3.5,0,4,.65],[0,1,8,1],[1.45,2,6.55,2,6.55,3.45,1.45,3.45,1.45,2],
      [1.25,4.5,6.65,4.5,4,5.72,4,8,2.8,8],[0,6.23,8,6.23]],
    '订':[[.46,.22,1.95,1.56],[0,3,1.6,3,1.6,7.45,3.12,6.1],
      [2.83,1,8,1],[5.72,1,5.72,8,4.24,8]],
    '阅':[[.92,.22,1.8,1.17],[.44,2,.44,8],[2.86,.66,7.65,.66,7.65,8,6.7,8],
      [2.69,1.61,3.27,2.45],[5.41,1.58,4.83,2.45],[2.16,2.87,5.96,2.87,5.96,4.75,2.16,4.75,2.16,2.87],
      [3.34,4.76,3.18,5.96,2,7],[4.68,4.76,4.68,6.8,6.03,6.8,6.03,6]]
  };

  class Inlay {
    constructor(x,z,yaw,range) {
      this.x=x;this.z=z;this.yaw=yaw;this.range=range;
      this.parts=[];this.count=[0,0,0];
    }
    add(batch,color,x,y,z,w,h,d,rx=0,rz=0,motion=0,phase=0) {
      this.parts.push({batch,color,x,y,z,w,h,d,rx,rz,motion,phase});this.count[batch]++;
    }
    box(c,x,y,z,w,h,d,rz=0){this.add(CASE,c,x,y,z,w,h,d,0,rz);}
    lit(c,x,y,z,w,h,d=.012,rz=0){this.add(LIGHT,c,x,y,z,w,h,d,0,rz);}
    disc(c,x,y,z,diam,depth){this.add(ROUND,c,x,y,z,diam,depth,diam,pi/2);}
    text(str,size,y,z,color) {
      const u=size/8;
      for(let i=0;i<str.length;i++) {
        const left=(i-str.length*.5)*size*1.295+.1475*size,top=y+.5*size;
        for(const path of lettering[str[i]])for(let k=0;k+3<path.length;k+=2) {
          const x=path[k],y0=path[k+1],dx=path[k+2]-x,dy=path[k+3]-y0;
          this.lit(color,left+(x+dx*.5)*u,top-(y0+dy*.5)*u,z,
            u*(Math.hypot(dx,dy)+.35),u*.57,.019,Math.atan2(-dy,dx));
        }
      }
    }
    draw(g,r) {
      const x=g.p.x-this.x,z=g.p.z-this.z,fx=g.world?.effects;
      const distance=fx?.quality==='low' ? this.range*.76 : this.range;
      if(x*x+z*z>distance*distance||(this.yaw?x:z)<-3.5)return;
      // This pass runs LAST. Avoid losing a person, terminal or mission marker
      // if a future change fills the street budget. Skip the complete tableau.
      const b=r.body,n=r.neon,c=r.round;
      if(b.count+this.count[CASE]>b.instanceMatrix.count ||
         n.count+this.count[LIGHT]>n.instanceMatrix.count ||
         c.count+this.count[ROUND]>c.instanceMatrix.count)return;
      const t=fx?.reducedEffects ? 0 : g.time;
      r.pose(this.x,0,this.z,this.yaw);
      for(let j=0;j<this.parts.length;j++) {
        const p=this.parts[j];
        let px=p.x,y=p.y,h=p.h,rz=p.rz;
        if(p.motion===REEL)rz+=t*.65;
        else if(p.motion===WAVE)h*=.86+.27*Math.sin(t*1.55+p.phase);
        else if(p.motion===STEAM) {
          px+=.036*Math.sin(t*1.52+p.phase);
          y+=.033*Math.sin(t*1.06+p.phase);
        }
        r.piece(p.batch===CASE?b:p.batch===LIGHT?n:c,p.color,px,y,p.z,p.w,h,p.d,p.rx,0,rz);
      }
    }
  }

  // East archive stacks. Relief starts above the player's eye line. The open
  // frequency has turning spools, the shoemaker's repaired pair and the
  // waveform of the reply. A sale instead puts the tape behind a steel lock.
  function listeningWindow(open) {
    const m=new Inlay(-14.62,-60.88,pi/2,32);
    const trim=open?mint:rose;
    m.box(ink,0,3.53,0,4.63,3.65,.048);
    for(const s of [-1,1]) {
      m.lit(trim,s*2.22,3.54,.037,.052,3.5);
      m.lit(trim,0,3.54+s*1.747,.037,4.48,.044);
    }
    m.text(open?'共享':'订阅',.73,4.68,.047,trim);
    for(const s of [-1,1]){
      m.lit(trim,1.56*s,4.68,.054,.84,.038);
      m.lit(milk,1.97*s,4.68,.055,.096,.096,.015,pi/4);
    }
    m.box(open?0xeb984e:0x687890,0,3.42,.072,3.74,1.43,.079);
    m.box(ink,0,3.51,.13,3.31,.94,.048);
    for(const s of [-1,1]) {
      const x=1.08*s;
      m.disc(milk,x,3.51,.162,.803,.043);
      m.disc(ink,x,3.51,.197,.589,.046);
      for(let i=0;i<3;i++)m.add(LIGHT,trim,x,3.51,.235,.515,.055,.026,
        0,i*pi/3,open?REEL:0);
      m.disc(milk,x,3.51,.26,.194,.036);
      m.lit(ink,s*1.727,2.829,.13,.07,.07);
    }
    if(open) {
      for(let i=-4;i<=4;i++)m.add(LIGHT,mint,.125*i,3.5,.169,.069,
        .165+.43*Math.abs(Math.cos(i*.99)),.019,0,0,WAVE,i*1.45);
      // Two high-tops: folded tongues, cream stitching, copper soles.
      for(const s of [-1,1]){
        const x=s*.67;
        m.box(0xb36049,x-.19,2.259,.113,.58,.509,.118);
        m.box(0xd87c47,x+.13,2.15,.118,.78,.27,.115);
        m.box(0xe1984a,x+.048,2.278,.115,.33,.175,.122,-.62);
        m.lit(milk,x,2.009,.189,1.06,.088);
        m.lit(milk,x-.19,2.485,.193,.59,.061);
        for(let k=0;k<2;k++)m.lit(milk,x-.011+k*.069,2.39-k*.089,.199,.186,.042,.017,.52);
      }
    } else {
      // Preview shutters and an oversized brass clasp. Meaning does not
      // depend on pink/green hue, sound or movement.
      for(let k=0;k<4;k++)m.box(navy,0,2.82+.25*k,.312,3.96,.2,.04);
      for(const s of [-1,1]) {
        m.lit(gold,s*.29,3.73,.376,.103,.48);
        m.lit(gold,s*.204,4.02,.374,.248,.099,.018,-s*.69);
      }
      m.lit(gold,0,4.1,.374,.301,.095);
      m.lit(gold,0,3.368,.398,.941,.673);
      m.disc(ink,0,3.439,.439,.211,.033);
      m.lit(ink,0,3.273,.456,.094,.217);
      for(let k=0;k<9;k++)m.lit(k<3?gold:0x4a556a,(k-4)*.363,2.231,.111,.284,.141);
    }
    return m;
  }

  function tomato(m,x,y,z,r) {
    m.disc(red,x,y,z,r*2,r*1.23);
    m.lit(rose,x-r*.315,y+r*.21,z+r*.65,r*.35,r*.264,.018,.63);
    for(const s of [-1,1])m.lit(leaf,x+s*r*.44,y+r*.855,z+r*.14,r*1.03,r*.329,.05,s*.46);
  }
  function crate(m,x,y,z,size) {
    m.box(wood,x,y+.25*size,z,1.31*size,.5*size,.62*size);
    for(let i=0;i<3;i++)m.box(0xe8a455,x,y+(.083+.166*i)*size,z+.326*size,
      1.34*size,.119*size,.047*size);
    for(const s of [-1,1])m.box(ink,x+s*.485*size,y+.25*size,z+.357*size,
      .08*size,.533*size,.051*size);
    m.lit(milk,x,y+.257*size,z+.37*size,.457*size,.192*size);
    for(let k=0;k<3;k++)tomato(m,x+(k-1)*.394*size,y+(.594+(k%2)*.108)*size,
      z+.107*size,.202*size);
  }

  // North Ring station: the miniature is bolted to the existing awning, not
  // in the ticket queue. Passenger windows have seat backs, the open freight
  // wagon carries baskets, and the dual-use route grows a tomato over seats.
  function station(policy) {
    const m=new Inlay(15,-105.7,0,43),trim=policy===1?gold:policy===2?mint:rose;
    for(const s of [-1,1]) {
      m.box(metal,s*2.55,4.72,0,.135,1.55,.179);
      m.disc(ink,s*2.22,5.54,.035,.71,.24);
      m.disc(blue,s*2.22,5.54,.195,.389,.11);
      m.disc(ink,s*2.22,5.54,.265,.19,.083);
    }
    m.box(navy,0,5.69,.01,6.52,.374,.564);
    m.lit(trim,0,5.74,.322,6.42,.097);
    m.lit(milk,-3.06,5.92,.174,.279,.16);
    m.lit(rose,3.06,5.92,.174,.279,.16);
    if(policy===2) {
      for(const s of [-1,1])m.box(metal,s*3,6.201,0,.156,1.032,.503);
      for(let i=-1;i<=1;i++)crate(m,i*1.86,5.878,.058,1.336);
    } else {
      m.box(navy,0,6.49,0,6.244,1.341,.429);
      m.box(ink,0,6.47,.241,6.023,1.109,.11);
      for(let i=-2;i<=2;i++) {
        const x=i*1.176;
        m.lit(i===-2?blue:milk,x,6.48,.32,1.037,.868);
        m.box(navy,x,6.204,.357,.549,.33,.04);
        m.box(navy,x+.231,6.38,.367,.097,.533,.042,.13);
        m.lit(trim,x,6.28,.384,.362,.072,.015);
      }
      m.lit(trim,0,7.146,.141,6.46,.096,.534);
      if(policy===3) {
        m.box(0x247457,0,7.341,.031,4.825,.291,.58);
        for(let i=-1;i<=1;i++)tomato(m,i*1.423,7.861,.185,i===0 ? .686:.521);
      } else {
        m.disc(ink,0,7.47,.223,1.481,.114);
        m.disc(milk,0,7.47,.291,1.266,.094);
        m.lit(ink,0,7.694,.364,.082,.504);
        m.lit(ink,.208,7.47,.365,.48,.082);
        m.disc(rose,0,7.47,.412,.159,.075);
      }
    }
    return m;
  }

  function breakfast(m,x,y,z,size,c) {
    m.add(ROUND,ink,x,y+.056*size,z,.8*size,.11*size,.8*size);
    m.add(ROUND,c,x,y+.224*size,z,.974*size,.338*size,.974*size);
    m.add(ROUND,milk,x,y+.43*size,z,1.09*size,.094*size,1.09*size);
    m.add(ROUND,gold,x,y+.492*size,z,.984*size,.045*size,.984*size);
    for(const s of [-1,1]) {
      m.box(0xb26d40,x-.368*size+s*.045*size,y+.749*size,z,
        .046*size,.919*size,.049*size,.41+s*.07);
      for(let i=0;i<2;i++)m.add(LIGHT,milk,x+.104*size+s*.12*size,
        y+(.687+i*.227)*size,z+.114*size,.036*size,.244*size,.036,0,
        i===0 ? .248:-.248,STEAM,s*2+i*.307);
    }
  }

  // A-ping's two northern stalls flank a public passage. Put the pair of
  // bowls in the teahouse to the west, produce to the east. The mixed service
  // supplies both, visible together from the night-line decision point.
  function market(tea) {
    const m=new Inlay(tea?18.6:35.4,-38.61,0,29);
    m.box(0x334258,0,1.594,-.339,4.747,.923,.133);
    m.box(0xffc976,0,1.181,0,4.821,.104,.778);
    if(tea) {
      breakfast(m,-1.36,1.235,-.032,.943,0xae403b);
      breakfast(m,-.139,1.235,.018,.683,0x308c98);
      // Satchel and three exercise books, left in the care of the stall.
      for(let i=0;i<3;i++)m.box(i===1?red:milk,1.686+i*.044,1.32+i*.146,-.031,.791,.115,.559);
      m.box(0x3472a6,1.001,1.697,0,.707,.89,.519);
      m.box(0x183963,1.001,1.539,.267,.568,.416,.117);
      m.lit(gold,1.001,1.566,.337,.202,.202,.014,pi/4);
      m.box(navy,1.001,2.14,-.05,.282,.157,.117);
    } else {
      for(let i=-1;i<=1;i++)crate(m,i*1.531,1.237,.017,1.054);
    }
    return m;
  }

  const archive=[null,listeningWindow(true),listeningWindow(false)];
  const platforms=[null,station(1),station(2),station(3)];
  const tea=market(true),produce=market(false);
  window.CityAfterglow=Object.freeze({
    draw(game,renderer) {
      const story=game.story;
      if(story?.stage!==4)return;
      if(story.ending===1||story.ending===2)archive[story.ending].draw(game,renderer);
      const d=game.districts?.d;
      if(d?.night!==4)return;
      const policy=d.policy;
      if(policy!==1&&policy!==2&&!(policy===3&&d.shelf===true))return;
      platforms[policy].draw(game,renderer);
      if(policy!==2)tea.draw(game,renderer);
      if(policy!==1)produce.draw(game,renderer);
    }
  });
})();
