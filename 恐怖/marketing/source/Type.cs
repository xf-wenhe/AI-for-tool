namespace NorthDike {
public partial class Press {
  GraphicsPath TypeLine(string text,double x,double y,double width,double height,double space){
    var path=new GraphicsPath(FillMode.Winding);
    double advance=0;
    foreach(char ch in text){
      ushort index=face.CharacterToGlyphMap[ch];
      if(ch!=' '){
        var shape=face.GetGlyphOutline(index,1000,1000).GetFlattenedPathGeometry(.6,WM.ToleranceType.Absolute);
        foreach(var fig in shape.Figures){
          var points=new List<PointF>{Pt(advance+fig.StartPoint.X,fig.StartPoint.Y)};
          foreach(var seg in fig.Segments){
            if(seg is WM.PolyLineSegment poly){
              foreach(var v in poly.Points)points.Add(Pt(advance+v.X,v.Y));
            } else if(seg is WM.LineSegment line)points.Add(Pt(advance+line.Point.X,line.Point.Y));
          }
          if(points.Count>2)path.AddPolygon(points.ToArray());
        }
      }
      advance+=face.AdvanceWidths[index]*1000+space;
      if(ch==' ')advance+=110;
    }
    var box=path.GetBounds();
    float sx=(float)width/box.Width,sy=(float)height/box.Height;
    using(var matrix=new Matrix(sx,0,0,sy,(float)x-box.Left*sx,(float)y-box.Top*sy))path.Transform(matrix);
    return path;
  }
  void SetInk(GraphicsPath path,double stroke,int ink,int edge){
    var box=path.GetBounds();
    using(var brush=new LinearGradientBrush(Pt(0,box.Top-box.Height*.08),Pt(0,box.Bottom+box.Height*.08),C(ink),C(edge)))
    using(var pen=new Pen(brush,(float)stroke)){
      pen.LineJoin=LineJoin.Bevel;
      g.FillPath(brush,path);g.DrawPath(pen,path);
    }
  }
  void Brand(){
    double height=Tw*(Mini?.311:.255),x=Tx,y=Ty;
    double embolden=height*(Mini?.025:.0245);
    using(var mark=TypeLine("静默潮汐",x,y,Tw,height,Mini?106:112)){
      if(mode!="logo"){
        var old=g.Save();
        g.TranslateTransform((float)(height*.014),(float)(height*.018));
        using(var shadow=new Pen(C(0x021017,210),(float)height*.059f)){
          shadow.LineJoin=LineJoin.Round;g.DrawPath(shadow,mark);
        }
        g.Restore(old);
      }
      SetInk(mark,embolden,0xfff4d7,Mini?0xe3ede2:0xb2d9d1);
      if(!Mini){
        var save=g.Save();g.SetClip(mark);
        // Print wear: fibre flecks, two shallow horizontal tide scars, dry salt.
        for(int j=0;j<1781;j++){
          double u=x+Rand(0,Tw),v=y+Rand(0,height);
          double f=height*Rand(.003,.023);
          Bar(j%4==0?Bone:Tar,u,v,f,height*Rand(.0015,.008),(int)Rand(19,111));
        }
        double sy=y+height*.622;
        for(int j=0;j<16;j++){
          double u=x+Rand(0,Tw),len=Rand(.016,.104)*Tw;
          Line(Tar,height*.0091,u,sy,u+len,sy-height*.002,(int)Rand(104,190));
        }
        Line(0xffd899,height*.005,x,y+height*.63,x+Tw,y+height*.625,168);
        g.Restore(save);
        double eh=Tw*.0375,ey=y+Tw*.296,ew=Tw*.808;
        using(var en=TypeLine("STILLWATER SIGNAL",x+(Tw-ew)/2,ey,ew,eh,201)){
          SetInk(en,eh*.063,0xffdeaa,0xffae72);
        }
        double mid=ey+eh*.52;
        for(int side=-1;side<=1;side+=2){
          double baseX=x+Tw*(side<0?.001:.999);
          for(int j=0;j<7;j++){
            double amplitude=j==0?.007:j==3?.0135:j==4?.0087:.0038;
            double q=baseX-side*Tw*.00968*j;
            Line(0xf8b476,Tw*.00233,q,mid-Tw*amplitude,q,mid+Tw*amplitude);
          }
        }
      }
    }
  }
}
}
