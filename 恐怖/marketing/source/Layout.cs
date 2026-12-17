namespace NorthDike {
public partial class Press {
  Press(string kind,int width,int height){
    mode=kind;Width=width;Height=height;W=1000f*width/height;
    S=height<320?4:height<800?3:height<1100?2:1;
    Mini=kind=="small";Tall=kind=="vertical"||kind=="shelf";Hero=kind=="hero";
    Icon=kind=="symbol"; Flat=kind=="header"||kind=="lib_header";
    if(Tall){
      bool shelf=kind=="shelf";
      L=.677f*W;BY=shelf?406:435;Sea=shelf?743:746;R=shelf?173:191;
      SunX=L+14;SunY=BY+63;Person=(shelf?.283f:.329f)*W;Foot=819;Man=shelf?168:188;
      Tw=W*(shelf?.84f:.862f);Tx=(W-Tw)*.5f;Ty=shelf?73:62;
    }else if(Hero){
      L=W*.565f;BY=406;Sea=639;R=168;SunX=L+8;SunY=465;
      Person=L-265;Foot=690;Man=147;
    }else if(Mini){
      L=W*.854f;BY=323;Sea=833;R=311;SunX=L+30;SunY=408;
      Tx=124;Ty=225;Tw=W*.642f;
    }else if(Icon){
      L=512;BY=267;Sea=808;R=362;SunX=516;SunY=411;
    }else if(kind=="logo"){
      Tw=.943f*W;Tx=(W-Tw)/2;Ty=(1000-Tw*.363f)/2;
    }else{
      L=W*(Flat?.79f:.76f);BY=Flat?254:236;Sea=Flat?659:647;R=Flat?252:241;
      SunX=L+25;SunY=BY+93;Person=L-(Flat?378:313);Foot=Flat?719:706;Man=Flat?198:191;
      Tx=.065f*W;Ty=Flat?271:291;Tw=W*(Flat?.50f:.483f);
    }
    rng=new System.Random(417);
  }
  Bitmap Paint(){
    Bitmap output;
    using(var canvas=new Bitmap(Width*S,Height*S,PixelFormat.Format32bppArgb)){
      using(g=Graphics.FromImage(canvas)){
        g.SmoothingMode=SmoothingMode.AntiAlias;g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
        g.ScaleTransform(Height*S/1000f,Height*S/1000f);
        if(mode!="logo"){
          g.Clear(C(Tar));
          using(var atmosphere=Atmosphere())g.DrawImage(atmosphere,0f,0f,W,1000f);
          if(!Icon) CloudLines();
          ArcSignal();
          if(!Icon) Distance();
          if(!Icon&&!Mini) Water();
          if(!Icon) Beam();
          Coastal();
          Beacon();
          if(Icon) IconSurf();
          if(!Icon&&!Mini) {
            Pier();
            Drizzle();
          }
          if(!Hero&&!Icon) NegativeSpace();
          if(Hero) {
            // The key light remains inside the fixed central 860x380 area;
            // allow the separate logotype to ride over the lower-left pier.
            Fade(Black,469,767,1152,.75,.475);
            Fade(Tar,119,832,773,.73,.569);
          }
        }
        if(!Hero&&!Icon) Brand();
      }
      output=S==1?(Bitmap)canvas.Clone():Reduced(canvas,Width,Height);
    }
    Grain(output,mode=="logo");return output;
  }
}
}
