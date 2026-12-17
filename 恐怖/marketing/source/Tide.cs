namespace NorthDike {
public partial class Press {
  void Water(){
    Bar(0x456975,0,Sea,W,6,203);
    for(int i=0;i<W*1.72;i++){
      double x=Rand(-32,W+32),v=Math.Pow(Rand(),1.47),y=Sea+(1000-Sea)*v;
      double w=(3+v*14)*Rand(.16,6.3),h=(.53+2.3*v)*Rand(.18,1.8);
      int c=i%5>1?Tar:i%3==1?Ice:Petrol;
      if(Math.Abs(x-L)<(64+v*156)*Rand(.38,1.14)){
        c=i%8<3?Tar:i%3==1?Glow:Signal;
        if(Math.Abs(x-L)<58&&i%4==0)c=Bone;
      }
      Veil(c,(int)Rand(39,168),x-w,y,x-w*.09,y-h,x+w,y,x+w*.55,y+h*.6);
    }
    for(int i=0;i<111;i++){
      double t=Rand(),y=Sea+(1000-Sea)*t,w=Rand(4,36)*(1+t);
      double x=L+Rand(-48,45)*(1.12+t);
      Line(i%3==0?Lamp:Signal,Rand(.3,2.31),x-w*.7,y,x+w*.7,y+Rand(-1,1),(int)Rand(77,222));
    }
    // The tower's reflection is not a tower. Five jointed fingertips close on
    // the light, slightly displaced at the waterline like a damaged etching.
    var save=g.Save();g.TranslateTransform(L,Sea);float s=(1000-Sea)/360f;
    g.ScaleTransform(s,s);
    var hand=P(-66,422,-60,327,-88,281,-118,239,-128,208,-161,180,-176,148,-144,153,
      -112,178,-96,209,-81,196,-101,137,-125,91,-127,57,-115,44,-109,75,
      -74,118,-49,161,-55,103,-80,59,-76,30,-64,21,-60,52,-25,96,-8,147,
      -4,86,-13,46,-1,16,10,10,8,44,26,90,26,155,
      44,128,58,88,80,75,90,79,74,95,68,150,56,199,69,253,
      39,324,57,422);
    Shape(Black,241,hand);
    Veil(Petrol,154,-120,164,-86,186,-59,271,-24,315,-62,316,-108,233);
    for(int j=0;j<87;j++){
      double y=Rand(18,344),x=Rand(-148,95);
      double len=Rand(3,36);
      Line(j%4==0?Signal:Petrol,Rand(.31,3.5),x-len,y,x+len*Rand(.34,1.15),y,(int)Rand(32,134));
    }
    g.Restore(save);
    for(int i=0;i<W*.21;i++){
      double x=Rand(-41,W+31),y=Rand(Sea,1000);
      double q=1+(y-Sea)/(1000-Sea);
      double span=Rand(6,54)*q;
      Veil(i%6==0?0x9adbd3:Black,(int)Rand(21,113),x-span,y,x+span*.1,y-q*.72,x+span*.79,y+q*.6,x,y+q*.56);
    }
  }
  void Pier(){
    double end=Person+4,near=Tall?-117:Hero?Person-608:Person-551;
    double hw=Tall?396:586;
    double far=Foot-13;
    Poly(Tar,near-hw,1003,end-93,far,end+117,far,near+hw,1003);
    for(int i=0;i<34;i++){
      double a=i/34.0,b=(i+1)/34.0;
      a=.24*a+.76*a*a;b=.24*b+.76*b*b;
      double ax=(1-a)*end+a*near,bx=(1-b)*end+b*near;
      double sy=far+(1003-far)*a,ey=far+(1003-far)*b,aw=93+a*(hw-93),bw=93+b*(hw-93);
      int hue=Mix(0x254750,0x0c2330,a+Rand(-.27,.21));
      Poly(hue,ax-aw,sy,ax+aw+24*(1-a),sy,bx+bw+24*(1-b),ey-1,bx-bw,ey-1);
      Line(Black,.79+a*1.5,bx-bw,ey,bx+bw+24*(1-b),ey);
      for(int j=0;j<11;j++){
        double tx=ax+Rand(-.94,.93)*aw,ty=sy+Rand(0,.81)*(ey-sy);
        Line(j%4==0?0xb2d3c6:0x308689,Rand(.33,2.42),tx,ty,tx+Rand(3,55)*(1+a),ty,(int)Rand(8,67));
      }
      double x=ax+aw*Rand(-.32,.33);
      Line(i%4==0?Lamp:Glow,Rand(.38,2.21),x,sy+1,x+aw*Rand(.07,.34),sy+1,(int)Rand(10,122));
    }
    Veil(Black,214,Person-15,Foot,Person+11,Foot,(near+end)*.5+88,855,near+23,1003,near-218,1003,Person-133,807);
    Poly(Black,end+117,far,near+hw,1002,near+hw+41,1002,end+127,far+13);
    // Two sagging ropes, bollards and the ladder are positioned individually.
    for(int side=-1;side<=1;side+=2){
      double prev=0,prevY=0,prevTop=0;
      for(int k=0;k<=6;k++){
        double z=Math.Pow(k/6.0,1.32);
        double x=end*(1-z)+near*z+side*(99*(1-z)+hw*z)+(side>0?22*(1-z):0);
        double y=far+(1003-far)*z,w=8+20*z,h=55+127*z;
        double top=y-h;
        if(k!=0) {
          double step=x-prev;
          Curve(Black,2.51+z*4,prev,prevTop+9,prev+step*.31,prevTop+37+z*47,x-step*.36,top+67+z*41,x,top+15);
          Curve(0x427277,.73+z,prev,prevTop+7,prev+step*.31,prevTop+34+z*47,x-step*.36,top+63+z*41,x,top+13);
          if(side<0)Curve(Black,1.98+z*3,prev,prevY-14,prev+step*.2,prevY+27,x-step*.43,y-22,x,y-35);
        }
        Bar(Black,x-w/2,top,w,h+19*z);
        Bar(0x875033,x-w*.48,top+4,w*.13,h-5,150);
        Bar(Tar,x-w*.77,top,w*1.57,5+z*8);
        Bar(0xcd7b4e,x-w*.69,top,w*1.27,1.42+z);
        if(k%3==0){
          Bar(Rust,x-w*.56,top+14,w*1.1,5+z*7);
          Bar(0xdf9d60,x-w*.47,top+14,w*.37,4+z*5);
        }
        prev=x;prevY=y;prevTop=top;
      }
    }
    if(!Tall) {
      double x=Person-(Hero?695:639);
      Line(Tar,13,x,951,x+22,510);
      Line(Black,5,x-12,542,x+56,542);
      Curve(Black,3.6,x+22,540,x+162,769,Person-312,658,Person-179,604);
      Line(Tar,6,Person-179,601,Person-197,746);
      Curve(Black,3.1,x+16,521,x-258,652,58,491,-46,372);
    }
    Figure();
  }
  void Figure(){
    var saved=g.Save();
    g.TranslateTransform(Person,Foot);float scale=Man/194;g.ScaleTransform(scale,scale);
    int body=0x09202b;
    Fade(0xffc678,84,-97,129,.24,.18);
    Veil(0xffeacc,67,46,-99,216,-130,208,-91,45,-94);
    Veil(0xffffd3,118,44,-98,174,-112,174,-105,45,-96);
    Poly(Black,-26,-82,-1,-81,-5,-49,-19,-11,-17,-4,-36,-2,-35,-12,-31,-48);
    Poly(Black,-2,-80,25,-88,25,-52,22,-15,29,-9,30,-3,8,-3,5,-33,-2,-49);
    Line(0xc87939,1.66,24,-54,23,-14,222);
    // Sou'wester, cinched folds, coil strap and the flare of a maintenance lamp.
    Poly(Black,-26,-142,-15,-155,-14,-177,-8,-187,6,-191,15,-185,23,-166,18,-152,26,-146,33,-119,44,-104,50,-96,40,-88,28,-95,25,-91,34,-65,4,-57,-39,-66,-29,-100,-35,-105);
    Poly(0xad5829,-24,-144,-9,-153,8,-155,23,-145,25,-122,24,-99,34,-67,7,-62,-37,-68,-28,-100,-32,-108);
    Poly(0xe5983e,-22,-141,-8,-151,14,-151,23,-144,19,-128,15,-96,26,-67,10,-64,-25,-69,-17,-96,-21,-115);
    Poly(0x7c4729,-14,-136,3,-125,-15,-87,-13,-66,-24,-68,-16,-101);
    Poly(0x764329,16,-136,11,-117,17,-90,21,-72,18,-108);
    Poly(Black,-15,-157,-11,-179,-5,-189,8,-189,18,-178,16,-169,22,-162,18,-149,3,-145);
    Poly(0xd38938,-16,-157,-13,-179,-7,-188,6,-189,12,-185,16,-180,6,-179,-3,-170,-6,-157);
    Poly(0xd9983d,-15,-161,-1,-158,14,-152,18,-147,6,-145,-12,-149);
    Poly(Bone,-8,-189,5,-192,13,-185,17,-178,12,-182,6,-187);
    Line(0xf0bd60,3,22,-144,28,-119);
    Poly(body,-21,-138,-6,-131,-17,-86,-32,-82,-36,-92,-34,-122);
    Line(Black,5,20,-149,-18,-87);
    Line(0xde9d48,1.7,17,-149,-18,-90);
    Poly(0xbd6d2b,26,-141,33,-125,43,-106,38,-99,26,-111,20,-133);
    Poly(0x6c3925,-31,-78,1,-82,14,-76,-13,-77,-23,-73);
    Poly(0xffd370,12,-111,22,-101,28,-86,24,-97);
    Line(Black,6,38,-94,52,-98);Ell(Lamp,52,-98,3.9,4.75);Fade(Glow,53,-98,22,.58);
    g.Restore(saved);
  }
}
}
