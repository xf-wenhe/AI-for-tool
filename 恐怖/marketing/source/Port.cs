namespace NorthDike {
public partial class Press {
  void Distance(){
    for(int k=0;k<3;k++){
      var points=new List<PointF>{Pt(-180,Sea+8)};
      double sy=Sea-51+k*23;
      for(int j=-32;j<W+32;j+=7){
        double near=.13+.87*Ease(.04,.28,Math.Abs(j-L)/W);
        double v=44*Field(j*.0061,17.0+k)+30*Field(j*.0163,47.0+k)+16*Field(j*.0513,32.2+k);
        points.Add(Pt(j,sy-v*near*k*.56-(k==0?v*.86:0)+Rand(-3,3)));
      }
      points.Add(Pt(W+40,Sea+8));
      Shape(k==0?0x698181:k==1?0x335661:0x234652,k==0?150:193,points.ToArray());
    }
    Yard(W*.32f,Sea-4,.93f,-1);
    Yard(W*.954f,Sea-1,.69f,1);
    if(Hero){Yard(W*.84f,Sea,1.19f,1);Yard(W*.224f,Sea,1.33f,-1);}
    for(int i=0;i<2;i++){
      float x=L+R*(i==0?(Hero?-2.28f:-1.52f):.91f), y=Sea-35;
      float h=i==0?122:165;Mast(x,y,h,0x2b4650);
    }
    for(int i=0;i<8;i++){
      float x=Rand(L-R*1.66,L-R*.93),y=Rand(Sea-232,Sea-178),s=Rand(1.9,6.9);
      Curve(Ash,1.32,x-s,y-s*.5,x-s*.62,y-s*.5,x-s*.22,y-s*.36,x,y);
      Curve(Ash,1.38,x,y,x+s*.22,y-s*.68,x+s*.64,y-s*.92,x+s*1.31,y-s*.9);
    }
  }
  void Yard(float x,float y,float s,int dir){
    var saved=g.Save();g.TranslateTransform(x,y);g.ScaleTransform(s*dir,s);
    int c=0x25424e;
    for(int j=0;j<14;j++){
      float h=Rand(19,84),u=Rand(-180,250),t=Rand(19,91);
      Bar(c,u,-h,t,h+7);
      if(j%3==0){Bar(c,u+4,-h-37,9,37);Bar(c,u+8,-h-53,4,33);}
      for(int r=0;r<Math.Floor(t/9);r++)if(Rand()>.61)Bar(Glow,u+4+r*9,-h+8,3.5,3.2,172);
    }
    // The dock gantry, two rail-lifts and a slack chain.
    for(int j=0;j<2;j++){
      double d=j*144-145;
      Poly(c,d-7,0,d+4,-146,d+23,-146,d+14,0);
      Line(c,4,d+11,-147,d+63,-18);
      Line(c,4,d+7,-147,d-17,-20);
      Line(c,4,d+4,-174,d+44,-238);
      Line(c,2,d+43,-238,d-132,-151);
      Bar(c,d+28,-202,12,32);
    }
    Bar(c,-283,-163,389,13);
    for(int i=0;i<16;i++){
      Line(c,2,-281+i*24,-163,-269+i*24,-186);
      Line(c,2,-269+i*24,-186,-257+i*24,-163);
    }
    Bar(c,-270,-188,366,3);
    Bar(c,-42,-151,40,13);
    for(int j=0;j<2;j++)Bar(c,-31+j*12,-139,1.7,56);
    Bar(c,-40,-91,30,8);
    Ell(Glow,75,-190,2,2); g.Restore(saved);
  }
  void Mast(double x,double y,double h,int ink){
    Line(ink,2.3,x,y-h*1.4,x,y);
    Line(ink,3.0,x-h*.077,y,x,y-h);Line(ink,3.0,x+h*.077,y,x,y-h);
    for(int k=0;k<10;k++){
      double r=h*k*.008;
      Line(ink,1.32,x-r,y-h+k*h*.1,x+r,y-h+(k+1)*h*.1);
    }
    Line(ink,1.2,x-h*.39,y,x,y-h*.8);
    Line(ink,1.2,x+h*.32,y,x,y-h*.8);
    Ell(Glow,x,y-h*1.4,2.36,2.36);
  }
  void Coastal(){
    float center=L+10;
    double shore=Sea-4;
    double scale=(Sea-BY)/390.0;
    int rock=Icon?Black:0x0a1d29;
    var save=g.Save();
    g.TranslateTransform(center,(float)shore);g.ScaleTransform((float)scale,(float)scale);
    var edge=new List<PointF>{Pt(-322,0)};
    for(int j=-311;j<=395;j+=7){
      double h=(1-Ease(12,313,Math.Abs(j)))*54+14*Field(j*.027,19.3);
      if(j>126)h+=47*Field(j*.006,41.8);
      edge.Add(Pt(j,-h+Rand(-5,5)));
    }
    edge.Add(Pt(457,19));edge.Add(Pt(-345,23)); Shape(rock,255,edge.ToArray());
    for(int i=0;i<74;i++){
      double p=Rand(-288,364),h=(1-Ease(12,294,Math.Abs(p)))*45+7;
      double z=Rand(5,41);
      Veil(i%2==0?Petrol:0x223e49,130,p,-h,p+z,-h-8,p+z*.671,-h+4,p-z*.19,0);
    }
    if(!Icon){
      for(int i=0;i<5;i++){
        float p=i==0?-137:Rand(61,255),h=Rand(24,55),u=Rand(52,85),v=i==0?46:i*5;
        Poly(Black,p,-v,p,-v-h,p+.39*u,-v-h-19,p+u,-v-h,p+u,-v);
        if(i%2==0){
          Bar(Black,p+12,-v-h-31,8,31);
          for(int j=0;j<4;j++)Bar(i==0&&j==3?Lamp:0x825541,p+15+j*8,-v-h+9,5,7);
        }
      }
      Mast(142,-63,92,Tar);
      Curve(Tar,1.7,142,-136,65,-89,61,-122,31,-160);
      Curve(Tar,1.9,-30,-147,-49,-99,-80,-96,-135,-108);
      Line(Black,6,-136,-112,-129,-37);
      Bar(Black,-147,-109,24,3);
      // Pier pilings and rescue lights at the base of the tower.
      Line(Tar,6,-581,-22,-218,-22);
      for(int i=0;i<16;i++){
        double p=-227-i*24;
        Line(Tar,3,p,-23,p-1,4);
        if(i%4==0){Line(Tar,2,p,-19,p,-51);Bar(Glow,p-2,-53,4,3);}
      }
    }
    g.Restore(save);
  }
  void Beacon(){
    var saved=g.Save();
    float scale=(Sea-BY)/390;
    g.TranslateTransform(L,BY);g.ScaleTransform(Icon?scale*1.49f:scale,scale);
    // Vertical body and raking shadow, a narrow slice of weathered white paint.
    Poly(Black,-25,23,25,23,49,341,-47,341);
    Poly(0x30505a,-22,28,8,28,17,329,-43,329);
    Poly(0x9caa99,-23,29,-12,29,-17,301,-41,327);
    Poly(0xd4c898,-23,28,-20,28,-36,304,-42,328);
    for(int k=0;k<3;k++){
      double y=86+k*92,r=26+(y-29)*.067;
      Poly(0x371b22,-r,y-4,r-1,y+4,r+3,y+53,-r-4,y+43);
      Poly(0x7d3427,-r,y-4,5,y+1,5,y+49,-r-4,y+43);
      Poly(0xc65231,-r,y-4,-r*.57,y-2,-r*.65,y+44,-r-3,y+43);
    }
    if(!Icon){
      for(int i=0;i<111;i++){
        double y=Rand(45,326),x=Rand(-22-(y-29)*.069,7);
        Line(i%4==0?Bone:Black,Rand(.54,1.85),x,y,x-.16,y+Rand(2,14),(int)Rand(23,88));
      }
      for(int j=0;j<4;j++){
        double yy=71+57*j;
        Bar(Black,-9,yy,8,17);
        Bar(j==2?Glow:Tar,-9,yy+3,4,10);
        Bar(Black,-10,yy+16,12,2);
      }
      Bar(Tar,-43,309,87,32);Bar(Rust,-28,312,11,23);
    }
    Poly(Black,-52,21,52,21,39,36,-39,36);
    Bar(Petrol,-50,20,88,3);
    Bar(Black,-30,-23,61,47);
    Bar(Glow,-25,-20,51,33);
    Bar(Lamp,-25,-19,29,29);
    for(int i=0;i<3;i++)Bar(Tar,i*17-16,-21,2.7,36);
    Poly(Black,-40,-23,-33,-29,0,-51,34,-29,41,-22);
    Bar(Black,-4,-66,8,22);Ell(Black,0,-67,5,5);
    Line(Black,2.3,0,-113,0,-65);
    Line(Black,1.9,-12,-78,12,-78);
    Ell(Glow,0,-111,2.34,2.34);
    Line(Black,2.2,-49,-1,49,-1);
    Line(Black,1.3,-49,9,49,9);
    for(int j=0;j<9;j++)Line(Black,1.9,-49+j*12.25,-3,-49+j*12.25,22);
    if(!Icon){
      Line(Black,2,33,-24,33,-79);
      Line(Black,1.2,0,-96,37,-15);
      Line(Black,2.5,32,27,43,308);
      Line(Black,2.1,24,29,31,314);
      for(int j=0;j<26;j++)Line(Black,1.4,24+j*.27,37+j*10.1,32+j*.39,37+j*10.1);
    }
    Fade(0xffb969,-6,-6,93,.36);
    Fade(Lamp,-14,-6,47,.75);
    Ell(Lamp,-14,-6,8,8);
    Line(Lamp,1.5,-104,-6,47,-6,186);
    g.Restore(saved);
  }
  void IconSurf(){
    Bar(Black,0,798,1000,225);
    for(int j=0;j<2;j++){
      double y=801+90*j;
      int hue=j==0?Ice:0x247e82;
      for(int i=-1;i<5;i++){
        double x=i*325+39*j;
        Curve(hue,27,x,y,x+95,y-87,x+210,y+75,x+325,y);
      }
    }
  }
}
}
