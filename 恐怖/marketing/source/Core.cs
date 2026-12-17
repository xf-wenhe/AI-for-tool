// Original Stillwater Signal coastal linocut. Coordinates in 1/1000 of image height.
// WPF is used only for outlines from the local licensed Noto font, never rendering.
using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Security.Cryptography;
using WM=System.Windows.Media;
namespace NorthDike {
public partial class Press {
  static WM.GlyphTypeface face;
  static string folder;
  const int Tar=0x04151e,Black=0x03121c,Nickel=0x456575,Ice=0x8bbfbe, Bone=0xf3ebce,Petrol=0x0e303c,Ash=0x203e48;
  const int Rust=0xaa4830,Signal=0xf96742,Glow=0xffab5e,Lamp=0xfff8ca;
  const double PI=Math.PI;
  Graphics g;
  System.Random rng;
  float W,L,BY,Sea,SunX,SunY,R,Person,Foot,Man,Tx,Ty,Tw;
  string mode;
  bool Tall,Flat,Mini,Hero,Icon;
  int Width,Height,S;
  static int Clip(double n){ return (int)(n<0?0:n>255?255:n); }
  static double Sat(double n){return Math.Min(1,Math.Max(0,n));}
  static double Smooth(double t){t=Sat(t);return t*t*(3-2*t);}
  static double Ease(double a,double b,double v){return Smooth((v-a)/(b-a));}
  static int Mix(int a,int b,double t){
    if(t<=0)return a; if(t>=1)return b;
    int r=(int)(((a>>16)&255)*(1-t)+((b>>16)&255)*t);
    int u=(int)(((a>>8)&255)*(1-t)+((b>>8)&255)*t);
    int v=(int)((a&255)*(1-t)+(b&255)*t);
    return (r<<16)|(u<<8)|v;
  }
  static Color C(int color,int alpha=255){return Color.FromArgb(Math.Min(255,Math.Max(alpha,0)),(color>>16)&255,(color>>8)&255,color&255);}
  float Rand(double a=0,double b=1){return (float)(a+rng.NextDouble()*(b-a));}
  static PointF Pt(double x,double y){return new PointF((float)x,(float)y);}
  static PointF[] P(params double[] a){
    PointF[] ps=new PointF[a.Length/2];
    for(int i=0;i<ps.Length;i++)ps[i]=Pt(a[2*i],a[2*i+1]); return ps;
  }
  void Poly(int col,params double[] a){Shape(col,255,P(a));}
  void Veil(int col,int alpha,params double[] a){Shape(col,alpha,P(a));}
  void Shape(int col,int alpha,PointF[] points){using(var brush=new SolidBrush(C(col,alpha)))g.FillPolygon(brush,points);}
  void Ell(int col,double cx,double cy,double rx,double ry,int alpha=255){
    using(var brush=new SolidBrush(C(col,alpha)))g.FillEllipse(brush,(float)(cx-rx),(float)(cy-ry),(float)(rx*2),(float)(ry*2));
  }
  void Bar(int col,double x,double y,double w,double h,int alpha=255){
    using(var brush=new SolidBrush(C(col,alpha)))g.FillRectangle(brush,(float)x,(float)y,(float)w,(float)h);
  }
  void Line(int col,double weight,double x,double y,double X,double Y,int opacity=255){
    using(var pen=new Pen(C(col,opacity),(float)weight))g.DrawLine(pen,Pt(x,y),Pt(X,Y));
  }
  void Curve(int col,double weight,double x,double y,double a,double b,double c,double d,double X,double Y,int opacity=255){
    using(var pen=new Pen(C(col,opacity),(float)weight))g.DrawBezier(pen,Pt(x,y),Pt(a,b),Pt(c,d),Pt(X,Y));
  }
  void Ring(int col,double w,double x,double y,double r,int alpha=255,double start=0,double span=360){
    using(var p=new Pen(C(col,alpha),(float)w))g.DrawArc(p,(float)(x-r),(float)(y-r),(float)(2*r),(float)(2*r),(float)start,(float)span);
  }
  void Fade(int col,double x,double y,double r,double opacity,double yscale=1){
    using(var path=new GraphicsPath()){
      path.AddEllipse((float)(x-r),(float)(y-r*yscale),(float)(r*2),(float)(r*2*yscale));
      using(var b=new PathGradientBrush(path)){
        b.CenterColor=C(col,Clip(opacity*255));
        b.SurroundColors=new[]{C(col,0)};g.FillPath(b,path);
      }
    }
  }
  static Bitmap Reduced(Bitmap input,int w,int h){
    Bitmap result=new Bitmap(w,h,PixelFormat.Format32bppArgb);
    using(var ctx=Graphics.FromImage(result))using(var wa=new ImageAttributes()){
      wa.SetWrapMode(WrapMode.TileFlipXY);
      ctx.InterpolationMode=InterpolationMode.HighQualityBicubic;
      ctx.PixelOffsetMode=PixelOffsetMode.HighQuality;
      ctx.CompositingMode=CompositingMode.SourceCopy;
      ctx.DrawImage(input,new Rectangle(0,0,w,h),0,0,input.Width,input.Height,GraphicsUnit.Pixel,wa);
    }return result;
  }
  static void CheckFont(){
    foreach(char c in "静默潮汐STILLWATER SIGNAL") {
      if(!face.CharacterToGlyphMap.TryGetValue(c,out ushort glyph)||glyph==0)throw new Exception("Missing glyph "+c);
      if(c==' ')continue;
      if(face.GetGlyphOutline(glyph,1000,1000).Bounds.IsEmpty)throw new Exception("No outline: "+c);
    }
    using(var b=new Bitmap(8,8))using(var g=Graphics.FromImage(b))g.Clear(Color.Navy);
    Console.WriteLine("Glyph outlines and CPU renderer OK");
  }
  public static void Render(string destination,string font,bool proof,bool check,bool verify){
    face=new WM.GlyphTypeface(new Uri(font));
    folder=destination;
    CheckFont();
    if(check)return;
    if(!verify) Manufacture(proof);
    Inspect(proof,verify);
  }
}
}
