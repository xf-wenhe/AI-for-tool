namespace NorthDike {
public partial class Press {
  class Job {
    public readonly string file,scene; public readonly int width,height;
    public Job(string f,string s,int w,int h){file=f;scene=s;width=w;height=h;}
  }
  static readonly Job[] Jobs={
    new Job("store_main.png","main",1232,706),
    new Job("store_header.png","header",920,430),
    new Job("store_small.png","small",462,174),
    new Job("store_vertical.png","vertical",748,896),
    new Job("library_capsule.png","shelf",600,900),
    new Job("library_hero.png","hero",3840,1240),
    new Job("library_logo.png","logo",1280,462),
    new Job("library_header.png","lib_header",920,430),
    new Job("shortcut_icon.png","symbol",256,256),
    new Job("app_icon.jpg","symbol",184,184)
  };
  static string Out(string name){return Path.Combine(folder,"steam",name);}
  static string Test(string name){return Path.Combine(folder,"proofs",name);}
  static void Manufacture(bool proof){
    foreach(Job job in Jobs){
      Console.WriteLine("Painting "+job.file);
      using(var b=new Press(job.scene,job.width,job.height).Paint()){
        if(job.file.EndsWith(".jpg")){
          var codec=Array.Find(ImageCodecInfo.GetImageEncoders(),a=>a.FormatID==ImageFormat.Jpeg.Guid);
          using(var parameters=new EncoderParameters(1)){
            parameters.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,97L);
            b.Save(Out(job.file),codec,parameters);
          }
        }else b.Save(Out(job.file),ImageFormat.Png);
        if(job.scene=="small"){
          using(var m=Reduced(b,120,45))m.Save(Test("small_120x45.png"),ImageFormat.Png);
          using(var m=Reduced(b,184,69))m.Save(Test("small_184x69.png"),ImageFormat.Png);
        }
        if(job.scene=="hero")using(var m=Reduced(b,1224,395))m.Save(Test("hero_sample.png"),ImageFormat.Png);
      }
    }
    Contact();
  }
  static void Contact(){
    using(var b=new Bitmap(1240,1336,PixelFormat.Format32bppArgb)){
      using(var ctx=Graphics.FromImage(b)){
        ctx.Clear(C(0x1a2430));
        ctx.InterpolationMode=InterpolationMode.HighQualityBicubic;
        void Put(int i,int x,int y,int w){
          using(var source=new Bitmap(Out(Jobs[i].file))){
            int h=(int)Math.Round((double)source.Height*w/source.Width);
            ctx.DrawImage(source,new Rectangle(x,y,w,h));
          }
        }
        Put(0,16,16,791);Put(3,821,16,403);
        Put(1,16,482,791);Put(4,821,516,403);
        Put(2,16,871,462);Put(8,491,871,174);Put(9,679,871,128);
        Put(5,16,1061,791);Put(6,39,1175,275);
        Put(6,821,1143,403);
      }
      b.Save(Test("sheet.png"),ImageFormat.Png);
      b.Save(Test("contact.jpg"),ImageFormat.Jpeg);
    }
  }
  // These proofs are diagnostic materials; never place them in the Steam slots.
  static void LayoutProofs(){
    using(var hero=new Bitmap(Out("library_hero.png")))using(var logo=new Bitmap(Out("library_logo.png"))){
      using(var ctx=Graphics.FromImage(hero)){
        ctx.DrawImage(logo,new Rectangle(96,700,1280,462));
      }
      using(var view=Reduced(hero,1240,400))view.Save(Test("library_composite.jpg"),ImageFormat.Jpeg);
      using(var crop=hero.Clone(new Rectangle(1490,430,860,380),PixelFormat.Format32bppArgb))
        crop.Save(Test("library_center_860x380.png"),ImageFormat.Png);
    }
    using(var symbol=new Bitmap(Out("shortcut_icon.png")))
      using(var reduced=Reduced(symbol,32,32))reduced.Save(Test("icon_32.png"),ImageFormat.Png);
    using(var item=new Bitmap(Out("library_capsule.png")))
      using(var reduced=Reduced(item,300,450))reduced.Save(Test("shelf_300.png"),ImageFormat.Png);
  }
  static void SmallLegibility(){
    using(var src=new Bitmap(Out("store_small.png")))
    foreach(int w in new int[]{120,184}){
      int h=w==120?45:69;
      using(var reduced=Reduced(src,w,h)){
        var ratios=new List<string>();
        for(int i=0;i<4;i++){
          int x0=(int)(w*(.046+i*.161)),x1=(int)(w*(.046+(i+1)*.161));
          int bright=0,dark=0,stroke=0,shade=0;
          for(int x=x0;x<x1;x++)for(int y=(int)(h*.215);y<h*.778;y++){
            Color c=reduced.GetPixel(x,y);
            int y0=(54*c.R+183*c.G+19*c.B)>>8;
            if(y0>=166){bright++;stroke+=y0;}
            else if(y0<=79){dark++;shade+=y0;}
          }
          if(bright<w*.39||dark<w*.39)throw new Exception("Indistinct title cell "+i);
          int difference=(int)(stroke/bright-shade/dark);
          if(difference<120)throw new Exception("Low title contrast "+i);
          ratios.Add(difference.ToString());
        }
        Console.WriteLine("Title "+w+"x"+h+" contrast samples (byte luma differences) "+String.Join("/",ratios));
      }
    }
  }
  static void Inspect(bool proof,bool verify){
    var fingerprints=new List<string>();
    foreach(Job j in Jobs){
      string path=Out(j.file);
      if(!File.Exists(path))throw new Exception("Missing artwork "+j.file);
      byte[] input=File.ReadAllBytes(path);
      using(var b=new Bitmap(path)){
        if(b.Width!=j.width||b.Height!=j.height)throw new Exception("Size mismatch: "+j.file);
        bool jpg=j.file.EndsWith(".jpg");
        if(b.RawFormat.Guid!=(jpg?ImageFormat.Jpeg.Guid:ImageFormat.Png.Guid))throw new Exception("Wrong encoding: "+j.file);
        int faint=0,solid=0;
        var data=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        int[] row=new int[b.Width];
        for(int y=0;y<b.Height;y++){
          Marshal.Copy(data.Scan0+y*data.Stride,row,0,row.Length);
          for(int x=0;x<row.Length;x++){
            int a=(int)((uint)row[x]>>24);if(a<255)faint++;if(a>242)solid++;
          }
        }
        b.UnlockBits(data);
        if(solid==0||(j.scene=="logo"?faint==0:faint!=0))throw new Exception("Alpha mismatch "+j.file);
        if(j.scene=="logo"){
          for(int y=0;y<b.Height;y++)if(b.GetPixel(0,y).A>0||b.GetPixel(b.Width-1,y).A>0)throw new Exception("side clipping");
          for(int x=0;x<b.Width;x++)if(b.GetPixel(x,0).A>0||b.GetPixel(x,b.Height-1).A>0)throw new Exception("vertical clipping");
        }
        string hash=Convert.ToHexString(SHA256.HashData(input)).ToLowerInvariant();
        fingerprints.Add(hash+"  "+j.file);
        Console.WriteLine("OK "+j.file+" "+b.Width+"x"+b.Height+" "+input.Length+" bytes "+hash.Substring(0,12));
      }
    }
    SmallLegibility();
    if(verify){
      if(!String.Equals(String.Join("|",File.ReadAllLines(Test("SHA256.txt"))),String.Join("|",fingerprints)))
        throw new Exception("Hash manifest mismatch");
      Console.WriteLine("All ten on-disk SHA-256 values verified.");
    }else{
      LayoutProofs();
      if(!proof)File.WriteAllLines(Test("SHA256.txt"),fingerprints);
    }
  }
}
}
