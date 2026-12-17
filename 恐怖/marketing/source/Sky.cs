namespace NorthDike {
public partial class Press {
  static double Noise(int x,int y) {
    unchecked{
      uint z=((uint)x*4371017u+(uint)y*2781569u)^0x9da6c339u;
      z=(z^(z>>16))*0x7feb352du; z=(z^(z>>15))*0x846ca68bu;z^=z>>16;
      return (z&65535)/65535.0;
    }
  }
  static double Field(double x,double y){
    int a=(int)Math.Floor(x),b=(int)Math.Floor(y);
    double u=Smooth(x-a),v=Smooth(y-b);
    return (1-v)*((1-u)*Noise(a,b)+u*Noise(a+1,b))+v*((1-u)*Noise(a,b+1)+u*Noise(a+1,b+1));
  }
  static double SeaFog(double x,double y){
    return Field(x*.0064,y*.014)*.43+Field(x*.013,y*.036)*.29+
      Field(x*.027,y*.083)*.17+Field(x*.058,y*.149)*.08+Field(x*.161,y*.31)*.03;
  }
  Bitmap Atmosphere(){
    int width=Math.Max(Width,Math.Min(1700,Width*S)),h=(int)Math.Round(1000*width/W);
    var b=new Bitmap(width,h,PixelFormat.Format32bppArgb);
    var data=b.LockBits(new Rectangle(0,0,width,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
    var dst=new int[width*h];
    for(int j=0;j<h;j++){
      double y=1000.0*j/h,seaY=(y-Sea)/(1000-Sea),a=Ease(Sea*.08,Sea+35,y);
      double fall=Ease(.05,.99,seaY);
      for(int i=0;i<width;i++){
        double x=W*i/width,q=(x-SunX)/R,v=(y-SunY)/R;
        double d=Math.Sqrt(q*q+v*v);
        double fog=SeaFog(x+113,y+x*.057)+.24*(Field(x*.003,y*.005)-.5);
        double roll=Field(x*.0103,(y+x*.015)*.193);
        int color;
        if(y<Sea||Icon){
          double bloom=Math.Exp(-.4*q*q);
          color=Mix(0x06101e,0x325766,a+(fog-.51)*.79);
          color=Mix(color,0x94b8b0,a*a*(.52+bloom*.5)+(fog-.51)*.74);
          color=Mix(color,0xe8c697,Math.Pow(a,4)*bloom*.72);
          color=Mix(color,0x1c3843,(roll-.4)*.119);
          color=Mix(color,0xf16d40,.30*Ease(1.74,.84,d));
          double edge=d+(Field(i*.37,j*.53)-.5)*.006;
          if(edge<1) {
            int sun=Mix(0xffb464,0xd33c2a,Ease(-1.13,.8,v)+(fog-.42)*.27);
            sun=Mix(sun,0xffdb95,Ease(.9,-.26,d)*.19);
            double streak=Ease(.65,.91,fog*.75+roll*.25)*.37;
            color=Mix(sun,color,streak+.49*Ease(.47,1.18,v));
          }
        }else{
          double z=(x-L)/(19+(y-Sea)*.55);
          color=Mix(0x30606b,0x06141e,Math.Sqrt(seaY));
          color=Mix(color,0x427d80,(fog-.36)*.67);
          color=Mix(color,0x73a3a2,(Field(x*.016,y*.36)-.44)*.39*(1-fall*.7));
          color=Mix(color,0xe86a3e,Math.Exp(-z*z*.55)*(.75+roll*.25)*(1-fall*.77));
        }
        int shade=Mix(color,Tar,.55*Ease(.54,.975,Math.Abs(x/W-.5)*2)*(!Icon?.7:.38));
        dst[j*width+i]=unchecked((int)0xff000000)|shade;
      }
    }
    Marshal.Copy(dst,0,data.Scan0,dst.Length);b.UnlockBits(data);return b;
  }
  void CloudLines(){
    for(int k=0;k<(int)(W*.085);k++){
      float x=Rand(-50,W+100),y=Rand(27,Sea-23),s=Rand(13,221),v=Rand(1,7);
      int hue=k%6==0?Bone:Petrol;
      Veil(hue,k%6==0?18:27,x-s,y,x-s*.36,y-v*.63,x-s*.09,y-v*Rand(1,2.87),x+s*.29,y-v*.75,x+s,y-1,x+s*.21,y+v,x-s*.26,y+v*.72);
    }
    for(int i=0;i<7;i++){
      double y=SunY+R*Rand(-.22,.82);
      double x=SunX+R*(i%2==0?1:-1)*Rand(.59,1.46);
      double w=Rand(.26,.78)*R;
      Veil(Petrol,48,x-w,y,x-w*.23,y-R*.04,x,y-R*.065,x+w*.27,y-R*.032,x+w,y,x+w*.2,y+R*.018);
    }
  }
  void ArcSignal(){
    for(int j=0;j<3;j++){
      double r=R*(1.026+.036*j);
      Ring(Bone,j==0?1.5:.68,SunX,SunY,r,j==0?102:52,195,126);
      Ring(Bone,1.15,SunX,SunY,r,58,336,49);
    }
    int n=Icon?22:51;
    for(int j=0;j<n;j++){
      double a=PI*(1.11+.642*j/n),c=Math.Cos(a),s=Math.Sin(a);
      double r=R*1.14,len=j%7==0?13:3.0+3.5*Field(j*.73,12);
      Line(Bone,j%7==0?2:1,SunX+r*c,SunY+r*s,SunX+(r+len)*c,SunY+(r+len)*s,59);
    }
  }
  void Beam(){
    double span=Mini?W*.41:Tall?W*.85:W*.88;
    double high=Tall?BY-110:BY-199;
    if(Hero)high=BY-256;
    var p=P(L,BY-8,L-span,high,L-span,high+150,L,BY+8);
    using(var b=new LinearGradientBrush(Pt(L-span,BY),Pt(L,BY),C(Bone,0),C(0xffedb9,210)))g.FillPolygon(b,p);
    var v=P(L,BY-5,L-span,high+69,L-span,high+94,L,BY+5);
    using(var b=new LinearGradientBrush(Pt(L-span,BY),Pt(L,BY),C(Bone,0),C(Lamp,100)))g.FillPolygon(b,v);
    Veil(Glow,52,L,BY,L+W*.47,BY+54.65,L+W*.47,BY+141);
    double gone=Math.Max(58,L-span+132);
    Line(Bone,.82,gone,BY+(high-BY)*(L-gone)/span,L,BY,67);
  }
  void Drizzle(){
    for(int j=0;j<(int)(W*1.33);j++){
      float x=Rand(-20,W+35),y=Rand(-50,1007),length=Rand(3,37);
      Line(j%4==0?0xa9d0d0:0xc5e1d6,Rand(.21,1.07),x,y,x-length*.274,y+length,(int)Rand(8,44));
    }
    for(int j=0;j<42;j++){
      float x=Rand(0,W),y=Rand(-10,996);
      Line(0xbedad6,.73,x,y,x-17,y+64,32);
    }
  }
  void NegativeSpace(){
    if(Tall){
      using(var b=new LinearGradientBrush(Pt(0,-1),Pt(0,BY*.91),C(Black,212),C(Black,0)))
        g.FillRectangle(b,0,0,W,BY*.91f);
    }else{
      float mid=Mini?W*.62f:W*.485f;
      using(var b=new LinearGradientBrush(Pt(-1,0),Pt(mid*1.36,0),C(Black,212),C(Black,0))){
        b.Blend=new Blend{Factors=new[]{0f,.21f,.47f,1f},Positions=new[]{0f,.52f,.76f,1f}};
        g.FillRectangle(b,0,0,mid*1.36f,1000);
      }
      Fade(Black,mid*.55,420,mid*.66,.73,.61);
    }
  }
  void Grain(Bitmap b,bool clear){
    int count=b.Width*b.Height;
    var data=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadWrite,PixelFormat.Format32bppArgb);
    var pixels=new int[count];Marshal.Copy(data.Scan0,pixels,0,count);
    for(int j=0;j<count;j++){
      int i=j%b.Width,k=j/b.Width,p=pixels[j],a=(int)((uint)p>>24);
      if(a==0)continue;
      double u=Noise(i,k),v=Noise(i/2,k/2),f=Noise(i/5,k/3);
      int r=(p>>16)&255,h=(p>>8)&255,l=p&255;
      double edge=Math.Pow(2.0*i/b.Width-1,4)*.15+Math.Pow(2.0*k/b.Height-1,4)*.24;
      double dark=clear||Icon?1.0:1-edge;
      if(r>189&&h>181&&l>145)dark=1-edge*.31;
      double d=((u-.5)*26+(v-.5)*12+(f-.5)*7)*(.57+.52*Ease(12,95,h));
      if(u>.9982)d+=51;if(u<.0038)d-=42;
      pixels[j]=unchecked(a<<24)|(Clip(r*dark+d)<<16)|(Clip(h*dark+d)<<8)|Clip(l*dark+d);
    }
    Marshal.Copy(pixels,0,data.Scan0,count);b.UnlockBits(data);
  }
}
}
