"""Rebuild original Clinic Pilot glTF; stdlib + Pillow and project's bundled OFL typeface.
No network, downloaded artwork, edits to gameplay or images of patients. Metres, Y up."""
from pathlib import Path
import json,struct,math,io,random,zlib
from collections import defaultdict
from PIL import Image,ImageDraw,ImageFont
D=Path(__file__).resolve().parent
FONT=D.parent/'core'/'NotoSansCJKsc-Regular.otf'
v=lambda x,y,z:(x,y,z)
def add(a,b):return tuple(i+j for i,j in zip(a,b))
def sub(a,b):return tuple(i-j for i,j in zip(a,b))
def mul(a,b):return tuple(i*b for i in a)
def dot(a,b):return sum(i*j for i,j in zip(a,b))
def norm(a):return mul(a,1/max(dot(a,a)**.5,1e-12))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def mix(a,b,t):return add(mul(a,1-t),mul(b,t))
Y=(0,1,0); X=(1,0,0); Z=(0,0,1)
rng=random.Random(12407)
im=Image.new('RGBA',(1024,2048),(242,240,221,255)); d=ImageDraw.Draw(im)
def font(sz):return ImageFont.truetype(str(FONT),sz)
def t(x,y,s,n,c):d.text((x,y),s,font=font(n),fill=c,stroke_width=0,anchor='lt')
# Authored machine faceplates are physical inks, not floating UI prompts.
d.rectangle((0,0,1023,255),fill='#172d32')
d.rectangle((12,12,24,239),fill='#e8be74')
t(51,25,'井下医疗站    /    B-02',33,'#c8d1bd'); t(48,77,'负压观察',110,'#e0ddbd')
t(630,43,'NIGHT TRIAGE',35,'#e1bf83'); t(634,106,'DUTY STATION',28,'#b5c6b5')
t(634,176,'N / 07       02:17',25,'#b5c6b5')
for x in range(49,1000,13): d.line((x,227,x,232 if x%2 else 238),fill='#8fa191',width=2)
d.rectangle((0,256,511,511),fill='#d1c6a2')
d.rectangle((7,264,504,506),outline='#45554c',width=3)
t(17,274,'PORTABLE  ASPIRATOR',23,'#283d3c');t(17,310,'引流  /  负压表',28,'#314540')
d.arc((67,351,263,572),195,342,fill='#374f4d',width=6)
for k in range(16):
 a=math.radians(195+147*k/15); x,y=166+104*math.cos(a),462+104*math.sin(a)
 d.line((x,y,x-13*math.cos(a),y-13*math.sin(a)),fill='#384540',width=2)
d.line((166,460,115,389),fill='#884f33',width=5);d.ellipse((158,452,174,468),fill='#3b4742')
t(283,370,'VAC / kPa',24,'#3c4c42');t(282,411,'B-12 | 07',21,'#835d42')
d.rectangle((512,256,1023,511),fill='#c5d2bd')
t(527,270,'体征记录    TIDE MED / 07',24,'#324e46')
for k in range(12): d.line((519,330+k*13,1015,330+k*13),fill='#a1b4a2')
for k in range(37): d.line((523+k*14,327,523+k*14,498),fill='#a9baa9')
pts=[(523,398)]
for j in range(4):
 x=524+j*120
 for dx,dy in [(0,0),(14,1),(21,-3),(26,0),(35,0),(40,8),(45,-35),(50,17),(54,-2),(61,0),(77,-8),(91,0),(107,0)]:
  pts.append((x+dx,398+dy+(j if j%2 else -j)))
d.line(pts,fill='#42594e',width=4)
# Damp plaster against the original hospital wainscot. Each side receives a
# different crop/direction. Damage is wetter near the floor and under joints.
d.rectangle((0,512,1023,767),fill=(0,0,0,0))
for x in range(1024):
 w=.5+.5*math.sin(x*.017-1); peak=680+int(20*math.sin(x*.022)+9*math.sin(x*.13)+20*w)
 for y in range(peak,766):
  k=(y-peak)/(767-peak); noise=rng.random()
  green=(46,62,53) if k>.2 else (161,154,118)
  d.point((x,y),fill=tuple(min(255,int(c*(.83+noise*.24))) for c in green)+(int(255*min(.96,.12+k+noise*.23)),))
 if x%13==0:
  d.line((x,peak+15,x,peak-rng.randint(1,18)),fill=(109,111,87,rng.randint(40,120)))
for n in range(149):
 x=rng.randrange(2,1016); y=rng.randrange(580,740); r=rng.randrange(1,6)
 d.polygon([(x,y),(x+r+1,y-2),(x+r*3,y+1),(x+r*2,y+3),(x+2,y+4)],fill=(156,153,119,rng.randrange(85,170)))
# Narrow, partly transferred rubber tread and mineral smear; irregular heel at
# wheel socket; no painterly, full-screen filter.
d.rectangle((0,768,1023,1023),fill=(0,0,0,0))
for x in range(1024):
 wear=max(0,(.48+.33*math.sin(x*.032)+.18*math.sin(x*.177)))
 for y in range(806,985):
  q=(y-898)/90; a=(max(0,1-q*q)**2)*wear*(.28+.72*rng.random())
  if .2<abs(q)<.4:a*=.35
  if a>.02: d.point((x,y),fill=(51,54,48,int(a*231)))
# Store image internally in GLB. glTFLoader may extract a sibling texture
# during editor import; retain any generated resource in clean export inputs.
# Two weathered enamel wayfinding murals on the actual south-facing ward walls.
for i,(mark,code,english,col) in enumerate([('甲','A','COLD RESPONSE',(89,105,95)),('乙','B','OBSERVATION',(127,100,75))]):
 ox=i*512
 d.rectangle((ox,1024,ox+511,1535),fill=(194,190,164))
 d.rectangle((ox,1306,ox+511,1535),fill=col)
 d.rectangle((ox,1302,ox+511,1309),fill=(62,71,63))
 d.rectangle((ox,1314,ox+511,1318),fill=(180,161,109))
 t(ox+27,1055,'深 井 ｜ 住 院 观 察 区',24,'#415349')
 t(ox+23,1124,mark,138,'#49584c')
 t(ox+214,1148,'WARD '+code,35,'#505b4d')
 t(ox+214,1208,english,19,'#616c58')
 t(ox+28,1336,'1  —  4    /    OBS.',20,'#d3cbb1')
 for j in range(6000):
  px=ox+rng.randrange(512);py=1024+rng.randrange(512); b0=im.getpixel((px,py));k=rng.uniform(.80,1.03)
  d.point((px,py),fill=tuple(int(min(255,c*k)) for c in b0[:3])+(255,))
 for j in range(125):
  px=ox+rng.randrange(7,496);py=rng.randrange(1029,1531)
  d.line((px,py,px+rng.randrange(0,6),py+rng.randrange(1,9)),fill=(112,113,92,255))

# Revision 2: functional monitor, toned medical document, flow-control & floor markings.
# Values are status/labels from fictional ward setting, not a new puzzle answer.
d.rectangle((0,1536,511,1791),fill='#111e1b')
for y in range(1582,1762,14):d.line((12,y,360,y),fill='#233d37')
for x in range(16,361,16):d.line((x,1582,x,1761),fill='#263e36')
d.text((15,1540),'值守监护  B02 / 记录',font=font(28),fill='#c9e2cb',stroke_width=1,stroke_fill='#c9e2cb',anchor='lt')
d.line((17,1575,496,1575),fill='#4c6b56',width=2)
t(370,1584,'CH 02',27,'#c4d9bb');t(372,1622,'STOP',29,'#d8bd82')
t(370,1664,'02:17',26,'#d2dfc0');t(373,1705,'HOLD',25,'#a1bca7')
for j,y in enumerate([1624,1695,1741]):
 pts=[]
 for wv in range(5):
  x0=17+wv*68
  spec=[(0,0),(11,0),(15,-4),(20,0),(28,3),(32,-20-j*5),(36,15),(41,0),(49,-6),(57,0),(67,0)] if j==0 else [(0,0),(7,-1),(16,-4),(26,-6),(36,-3),(49,2),(60,1),(67,0)]
  for dx,dy in spec:pts.append((x0+dx,y+dy))
 d.line(pts,fill='#bdd8aa' if j==0 else '#739f8b',width=5 if j==0 else 3)
t(15,1764,'RECORDING PAUSED',18,'#95a992')
# Original right-hand ECG printer; toned substrate to prevent flashlight clipping.
d.rectangle((512,256,1023,511),fill='#213733')
d.text((524,263),'体征记录 / TIDE MED 07',font=font(27),fill='#d1e4c9',stroke_width=1,stroke_fill='#d1e4c9',anchor='lt')
for k in range(12):d.line((520,326+k*14,1015,326+k*14),fill='#35554c')
for k in range(38):d.line((521+k*13,326,521+k*13,500),fill='#365346')
pts=[]
for j in range(4):
 x0=525+j*119
 for dx,dy in [(0,0),(14,1),(21,-3),(26,0),(35,0),(40,8),(45,-35),(50,17),(54,-2),(61,0),(77,-8),(91,0),(107,0)]:pts.append((x0+dx,400+dy))
d.line(pts,fill='#d0e2ac',width=5)
t(525,296,'REC 02:17      ◆      冻结',19,'#9fbeaa')
# Clip-board face: keep original metal clip, nine data rows and stamped seal.
d.rectangle((512,1536,767,1919),fill='#a0977e')
d.rectangle((520,1543,759,1912),outline='#423d33',width=2)
d.text((531,1576),'深井门诊',font=font(31),fill='#151a14',stroke_width=1,stroke_fill='#151a14',anchor='lt');d.text((530,1613),'夜班 声纹签章',font=font(24),fill='#151c15',stroke_width=1,stroke_fill='#151c15',anchor='lt')
d.line((533,1652,744,1652),fill='#353c32',width=2)
for j in range(7):
 y=1664+j*28
 d.text((535,y),f'{j+1:02d}',font=font(21),fill='#151914',stroke_width=1,stroke_fill='#151914',anchor='lt')
 d.line((581,y+15,730,y+15),fill='#25291f',width=3)
 if j==6:d.rectangle((530,y-3,742,y+25),outline='#895a3e',width=2)
t(535,1886,'登记  /  留存',19,'#333c2c')
# Corner signage plate. A real traffic guide, not a fake interaction.
d.rectangle((768,1536,1023,1791),fill='#263f3f')
d.rectangle((775,1543,1017,1784),outline='#a2a88d',width=3)
t(790,1562,'B / 02',37,'#d5c5a0')
t(789,1621,'缓 冲 区',37,'#d9d7bd')
t(789,1671,'保持通道净空',22,'#acb9a7')
d.line((791,1710,1002,1710),fill='#b3a589',width=3)
t(790,1720,'ISOLATION',28,'#d9c29c')
t(790,1753,'夜间转运',20,'#9bad99')
# Top strip at corridor jamb: warm enamel and an alphanumeric locator.
d.rectangle((768,1792,1023,1919),fill='#8f7959')
d.rectangle((774,1798,1017,1913),outline='#534f40',width=3)
t(788,1810,'转运 / B2',34,'#2c3839')
t(789,1856,'BUFFER',26,'#3d4843')
# Fractured deposits and worn paint: a short mottled patch, not the full wall.
d.rectangle((0,1792,511,2047),fill=(0,0,0,0))
for x in range(512):
 peak=2010-int(20*(1+math.sin(x*.026))-5*math.cos(x*.13)+17*math.sin(x*.008))
 for y in range(max(1793,peak),2047):
  k=(y-peak)/max(1,2047-peak)
  a=int(max(0,k*.5+math.sin(x*.051)*.14)*180)
  if a>2:d.point((x,y),fill=(114+int(37*k),123+int(27*k),106+int(25*k),a))
for j in range(230):
 x=rng.randrange(3,508);y=rng.randrange(1862,2039)
 if y<1955 and rng.random()<.80:continue
 d.polygon([(x,y),(x+4,y-2),(x+9,y+2),(x+3,y+6)],fill=(151,147,118,rng.randrange(35,120)))

atlas=io.BytesIO();im.save(atlas,'PNG',optimize=True)
G={'asset':{'version':'2.0','generator':'Stillwater/ClinicPilot original mesh builder v1'},
   'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],'textures':[{'sampler':0,'source':0}],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
   'images':[],'buffers':[],'bufferViews':[],'accessors':[]}
B=bytearray()
def buffer(data,target=None):
 while len(B)%4:B.append(0)
 k=len(G['bufferViews']);f={'buffer':0,'byteOffset':len(B),'byteLength':len(data)}
 if target:f['target']=target
 G['bufferViews'].append(f);B.extend(data);return k
G['images'].append({'name':'ClinicalInks','mimeType':'image/png','bufferView':buffer(atlas.getvalue())})
def lin(x):return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
def mat(name,hexcol,r=.58,m=0,tex=False,alpha=False,emit=0):
 rgb=[lin(int(hexcol[i:i+2],16)/255) for i in (0,2,4)]
 p={'baseColorFactor':rgb+[1], 'roughnessFactor':r,'metallicFactor':m}
 if tex:p['baseColorTexture']={'index':0}
 f={'name':name,'pbrMetallicRoughness':p,'doubleSided':bool(tex)}
 if alpha:f['alphaMode']='BLEND'
 if emit:f['emissiveFactor']=[i*emit for i in rgb]
 G['materials'].append(f);return len(G['materials'])-1
iron=mat('Parkerized mechanical steel','43514e',.48,.47)
black=mat('Hard rubber and recessed vents','2b3839',.83)
sage=mat('Medical celadon enamel','95a99a',.42,.16)
ivory=mat('Baked ivory powder coat','cdc9ad',.52,.12)
nickel=mat('Worn nickel at handling surfaces','a0aaa0',.28,.71)
rust=mat('Desilvered valve-collar brass','ac8860',.54,.45)
seal=mat('Chipped umber edges','715946',.81,.1)
glass=mat('Silvered lamp reflector','bcbba0',.2,.78)
lens=mat('Opal task-lamp core','e7dbb7',.31,.09,emit=.30)
amber=mat('Oxidized amber indicator glass','d59952',.28,.04,emit=.53)
tank=mat('Smoked glass condensate trap','779489',.19,.30)
sc=mat('Clinic ink and enamel plate','ffffff',.57,0,tex=True)
damp=mat('Efflorescence and green-black damp','ffffff',.5,0,tex=True,alpha=True)
tread=mat('Broken damp wheel pickup','ffffff',.44,0,tex=True,alpha=True)
ao=mat('Local contact gasket','49504a',.86)
nodes=defaultdict(lambda:defaultdict(lambda:[[],[],[],[]])); N=''
def obj(s):
 global N
 N=s
def face(m,verts,uv=None,norms=None):
 ar=nodes[N][m]; st=len(ar[0]); norm0=norm(cross(sub(verts[1],verts[0]),sub(verts[2],verts[0])))
 ar[0].extend(verts);ar[1].extend(norms or [norm0]*len(verts));ar[2].extend(uv or [(0,0)]*len(verts))
 for j in range(1,len(verts)-1):ar[3].extend([st,st+j,st+j+1])
def quad(m,a,b,c,d):face(m,[a,b,c,d])
def axis(a,b):
 u=norm(sub(b,a)); i=norm(cross(u,Z if abs(dot(u,Z))<.85 else X)); j=cross(u,i);return u,i,j
def rings(m,a,b,ra,rb,n=16,caps=True):
 u,i,j=axis(a,b)
 ns=[add(mul(i,math.cos(k*math.tau/n)),mul(j,math.sin(k*math.tau/n))) for k in range(n)]
 A=[add(a,mul(d,ra)) for d in ns]; C=[add(b,mul(d,rb)) for d in ns]
 ns=[norm(add(mul(d,math.dist(a,b)),mul(u,ra-rb))) for d in ns]
 for k in range(n):
  h=(k+1)%n;face(m,[A[k],A[h],C[h],C[k]],norms=[ns[k],ns[h],ns[h],ns[k]])
 if caps:
  face(m,A[::-1]);face(m,C)
def rod(m,a,b,r,n=12):rings(m,a,b,r,r,n)
def chain(m,p,r,n=8):
 for a,b in zip(p,p[1:]):rod(m,a,b,r,n)
def curve(m,p,r,s=15):
 out=[]
 for n in range(s+1):
  t=n/s;u=1-t
  out.append(tuple(u**3*p[0][j]+3*u*u*t*p[1][j]+3*u*t*t*p[2][j]+t**3*p[3][j] for j in range(3)))
 chain(m,out,r)
def block(m,p,sz,bevel=.015):
 # 8-sided chamfered section with real sloped top/bottom bevels and fixed
 # face normals so edge highlights appear when a practical light sweeps past.
 x,y,z=p;sx,sy,sz=(q/2 for q in sz)
 h=min(bevel,sx*.4,sz*.4,sy*.42)
 def shape(yy,shrink):
  a=sx-shrink;b=sz-shrink;hh=max(.00001,h*.71)
  return [(x+xx,y+yy,z+zz) for xx,zz in [(-a+hh,-b),(-a,-b+hh),(-a,b-hh),(-a+hh,b),(a-hh,b),(a,b-hh),(a,-b+hh),(a-hh,-b)]]
 rr=[shape(-sy,h*.58),shape(-sy+h,0),shape(sy-h,0),shape(sy,h*.58)]
 face(m,rr[0][::-1]);face(m,rr[-1])
 for lo,hi in zip(rr,rr[1:]):
  for k in range(8):
   j=(k+1)%8;face(m,[lo[k],lo[j],hi[j],hi[k]])
def placard(verts,rect,material=sc):
 x,y,w,h=rect; pix=lambda a,b:(a/1024,b/2048)
 face(material,verts,[pix(x,y+h),pix(x+w,y+h),pix(x+w,y),pix(x,y)])
def plate(x,y,z,w,h,rect):
 placard([(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],rect)

# Junction canopy: guards, suspended load path and a slim readable institutional fascia.
obj('01_ObservationCanopy')
block(iron,(0,3.38,8.60),(5.00,.94,.43),.065)
block(sage,(0,3.40,8.80),(4.92,.85,.08),.034)
plate(0,3.40,8.846,4.72,.77,(3,3,1018,250))
block(nickel,(0,2.925,8.72),(5.01,.034,.42))
block(black,(0,2.903,8.68),(3.78,.04,.23))
for x in [-1.78,-1.57,-1.36,-1.15,-.94,-.73,-.52,-.31,-.10,.11,.32,.53,.74,.95,1.16,1.37,1.58,1.79]:
 block(nickel,(x,2.889,8.70),(.027,.045,.16),.006)
for s in [-1,1]:
 # Original hanging plaque is 3.21 m wide; keep clear of its lettering.
 x=s*2.12
 rod(iron,(x,3.84,8.59),(x,5.61,8.59),.035)
 for y in [3.86,5.53]:
  rod(nickel,(x,y,8.59),(x,y+.045,8.59),.09)
 for y in [3.06,3.73]:
  rod(nickel,(s*2.412,y,8.842),(s*2.412,y,8.86),.018,8)
# Hinged examination luminaire: base clamps to the existing desk, not the floor;
# parallelogram links and counterbalance lead to the four-bowl optical head.
obj('02_ExamLuminaire')
P=(-2.45,1.12,8.59)
def L(x,y,z):return add(P,(x,y,z))
rod(iron,L(0,0,0),L(0,.07,0),.163)
rings(sage,L(0,.068,0),L(0,.23,0),.139,.089)
rod(nickel,L(0,.22,0),L(0,.80,0),.042)
A=L(0,.78,0);B1=L(.43,1.3,-.06);C=L(1.24,1.18,.08);H=L(1.40,1.01,.17)
for dz in [-.061,.061]:
 for dy in [-.035,.055]:
  rod(sage,add(A,(0,dy,dz)),add(B1,(0,dy,dz)),.023)
  rod(ivory,add(B1,(0,dy,dz)),add(C,(0,dy,dz)),.024)
for p in [A,B1,C]:
 rod(iron,add(p,(0,0,-.092)),add(p,(0,0,.090)),.086)
 rod(nickel,add(p,(0,0,.091)),add(p,(0,0,.103)),.051)
rod(black,L(.15,.82,-.020),L(.45,1.25,-.09),.039)
chain(nickel,[C,add(C,(.14,-.034,.012)),H],.041)
curve(black,[L(-.04,.63,-.02),L(-.11,1.08,-.2),L(.23,1.36,-.19),L(.46,1.31,-.15)],.013)
curve(black,[L(.46,1.31,-.15),L(.49,1.16,-.35),L(1.36,1.37,-.22),H],.013)
head=norm((.08,-.49,.87)); uu,ii,jj=axis((0,0,0),head)
def Q(d):return add(H,mul(head,d))
rings(sage,Q(-.14),Q(-.06),.18,.34,32)
rings(ivory,Q(-.06),Q(.03),.34,.37,32)
rings(nickel,Q(.03),Q(.056),.37,.353,32)
rod(black,Q(.055),Q(.065),.345,32)
for i in range(4):
 a=(i+.5)*math.tau/4
 c=add(Q(.068),add(mul(ii,.188*math.cos(a)),mul(jj,.188*math.sin(a))))
 def F(d):return add(c,mul(head,d))
 rings(nickel,F(0),F(.025),.126,.127,20)
 rings(glass,F(.025),F(.033),.124,.082,20)
 rings(lens,F(.033),F(.037),.080,.067,16)
rod(ivory,Q(.066),Q(.172),.032)
rings(black,Q(.172),Q(.208),.042,.034)
# Triage suction trolley-head sits within the old desk's solid footprint.
obj('03_AspiratorTrap')
for x in [.31,1.02]:
 for z in [8.36,8.88]:
  rod(ao,(x,1.122,z),(x,1.147,z),.055)
  rod(iron,(x,1.145,z),(x,1.41,z),.028)
block(iron,(.668,1.414,8.625),(.86,.095,.62))
block(ivory,(.681,1.63,8.59),(.78,.40,.48),.052)
block(sage,(.67,1.851,8.59),(.80,.06,.49))
plate(.676,1.65,8.835,.66,.278,(3,260,505,247))
for x in [.44,.88]:
 rod(black,(x,1.93,8.59),(x,1.964,8.59),.067)
 rod(nickel,(x,1.875,8.59),(x,1.94,8.59),.035)
curve(nickel,[(.39,1.90,8.45),(.39,2.14,8.45),(.94,2.14,8.45),(.94,1.90,8.45)],.023)
for i in range(8):
 block(black,(1.078,1.65,8.45+i*.034),(.007,.119,.014),.002)
# Collection bottle, volume graduations, valve/push-fit hose and rolled rim.
x=.110;z=8.60
rod(nickel,(x,1.28,z),(x,1.32,z),.102)
rings(tank,(x,1.32,z),(x,1.36,z),.075,.096,20)
rod(tank,(x,1.36,z),(x,1.68,z),.096,20)
rings(tank,(x,1.67,z),(x,1.73,z),.097,.069,20)
rod(black,(x,1.73,z),(x,1.77,z),.091,20)
rod(rust,(x,1.765,z),(x,1.81,z),.052)
for n in range(6):
 block(ivory,(x,1.38+n*.047,z+.093),(.044 if n%2 else .067,.006,.005),.001)
curve(black,[(x,1.80,z),(.08,2.04,8.58),(.44,2.08,8.57),(.44,1.96,8.59)],.014)
rod(nickel,(.12,1.43,z),(.33,1.43,z),.029)
# Folded thermal readout drapes over the positive-Z face of the right monitor.
obj('04_RhythmRecorder')
block(sage,(1.84,1.532,8.971),(.842,.676,.058))
block(black,(1.837,1.545,9.005),(.766,.592,.022))
plate(1.839,1.554,9.019,.709,.494,(515,259,505,248))
for h in range(9):
 block(iron,(2.291,1.39+h*.048,8.89),(.025,.019,.113),.003)
for k in range(3):
 rod(amber if k==1 else black,(1.57+k*.065,1.276,9.016),(1.57+k*.065,1.276,9.026),.014,10)
# West bay's sliding leaf is stacked on the southern, ALREADY SOLID wall.
# It never extends across the clear 4 m threshold. A bent outer hem, recessed
# kickplate, anti-pinch gasket and suspension rail give the foreground weight.
obj('05_WardA_ParkedSlidingLeaf')
z=17.63;x=-7.77
block(sage,(x,1.41,z),(.102,2.79,2.92),.035)
block(iron,(x+.061,1.45,z-1.422),(.065,2.73,.073))
block(ivory,(x+.060,2.615,z),(.041,.254,2.82))
block(nickel,(x+.063,.343,z),(.052,.61,2.85))
block(sage,(x+.074,1.675,z+.32),(.033,.948,1.13))
block(black,(x+.090,1.675,z+.32),(.026,.867,1.049))
block(tank,(x+.108,1.675,z+.32),(.023,.783,.962))
for k in range(6):
 block(iron,(x+.125,1.351+k*.13,z+.32),(.012,.017,.944),.002)
for h in [.17,.55,2.62]:
 for soff in [-1.32,1.29]:
  rod(nickel,(x+.083,h,z+soff),(x+.098,h,z+soff),.013,8)
for h in [.99,1.33]:
 rod(nickel,(x+.055,h,z-1.15),(x+.18,h,z-1.15),.024)
rod(ivory,(x+.18,.955,z-1.15),(x+.18,1.365,z-1.15),.025)
block(iron,(x,2.91,z),(.27,.12,3.29))
# Piped medical service: copper air riser -> isolator -> trap -> return. All
# mounting points contact the solid face beside the already-open southern bay.
obj('06_MedicalGasService')
x=-7.690; z=19.86
for j,off in enumerate([-.24,.08]):
 rod(rust if j==0 else nickel,(x,.35,z+off),(x,4.39,z+off),.032)
 for h in [.47,1.18,2.52,3.78]:
  rod(iron,(x-.136,h,z+off),(x-.015,h,z+off),.025)
  rod(nickel,(x,h-.038,z+off),(x,h+.038,z+off),.051)
block(ivory,(x+.031,1.66,z-.08),(.18,.58,.67))
for k in [-1,1]:
 c=(x+.12,1.74,z-.08+k*.151)
 rod(black,c,add(c,(.043,0,0)),.09,20)
 rod(nickel,add(c,(.042,0,0)),add(c,(.059,0,0)),.076,20)
 rod(ivory,add(c,(.059,0,0)),add(c,(.065,0,0)),.070,20)
 rod(iron,add(c,(.068,0,0)),add(c,(.068,.035,.026*k)),.006)
 rods=[(x+0.15,1.41,z-.24),(x+.21,1.20,z-.24),(x+.19,1.20,z+.08),(x+.14,1.41,z+.08)]
curve(black,rods,.017)
# Service riser joins the original overhead main via a return run and wall anchors.
chain(rust,[(x,4.39,z-.24),(x,4.60,z-.24),(-7.54,4.78,z-.24),(-5.91,4.81,z-.24)],.032)
chain(nickel,[(x,4.39,z+.08),(x,4.46,z+.08),(-7.55,4.62,z+.08),(-6.03,4.66,z+.08)],.032)
# East-side latch vestibule: warm glass is sourced at this practical, on the wall.
obj('07_EastBayCallLamp')
x=7.76;z=16.63
block(iron,(x,2.48,z),(.16,.69,.36),.052)
# Lens runs along Y; cap and cage contact the wall-mounted frame.
rings(amber,(x-.117,2.28,z),(x-.117,2.70,z),.102,.102,20)
for y in [2.27,2.49,2.71]:
 rod(iron,(x-.119,y-.013,z),(x-.119,y+.013,z),.118)
for side in [-1,1]:
 rod(nickel,(x-.176,2.29,z+side*.086),(x-.176,2.69,z+side*.086),.012)
# Capillary staining on the skirting, never across doors, rails or signs.
obj('08_CapillaryTide')
for s,za,zb,h,crop in [(-1,16.21,20.93,.97,0),(-1,3.1,11.82,.69,100),
                        (1,16.24,20.86,.68,215),(1,-11.84,-3.16,.91,55)]:
 x=7.72*s
 if s==-1 and za>16:x=-7.701 # lower parked-leaf veneer is proud; wetting belongs underneath it
 placard([(x,.034,za),(x,.034,zb),(x,h,zb),(x,h,za)],(crop,515,1020-crop,246),damp)
# Paired rolling traces follow a displaced hospital gurney, broken as the rubber
# dries. Start at west threshold, curve around rather than through the desk.
obj('09_PairedGurneyTracks')
route=[((-11.0,14.14),(-8.8,14.16),(-4.8,14.53),(-4.2,12.91)),
       ((-4.2,12.91),(-3.3,10.27),(-4.01,4.68),(-3.78,2.23)),
       ((-3.78,2.23),(-3.40,-.8),(-.68,-4.34),(-.46,-10.15))]
idx=0
for a,b,c,e in route:
 def bez(t):
  u=1-t;return [u**3*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t**3*e[i] for i in (0,1)]
 def pos(t,off):
  p=bez(t);q=bez(t+.0001);dx=q[0]-p[0];dz=q[1]-p[1];l=max(1e-7,(dx*dx+dz*dz)**.5);return (p[0]-off*dz/l,.0135,p[1]+off*dx/l)
 for j in range(20):
  u=j/20;v=(j+1)/20
  for k in [-1,1]:
   if idx%11 in ([1,4] if k<0 else [5,8,9]):continue
   o=k*.625;w=.063
   placard([pos(u,o-w),pos(v,o-w),pos(v,o+w),pos(u,o+w)],(int((idx*41)%923),784,92,225),tread)
  idx+=1
# Facing the actual arrival direction: enamel ward wings are fixed to existing
# south walls, not false corridors. Retain the central 16-m passage and signs.
obj('10_WardWingWayfinding')
for i,side in enumerate([-1,1]):
 x=side*11.52
 block(iron,(x,1.942,21.18),(6.68,3.805,.060),.022)
 placard([(x-3.3,.085,21.217),(x+3.3,.085,21.217),(x+3.3,3.8,21.217),(x-3.3,3.8,21.217)],(i*512+2,1026,508,507))
 for tx in [-3.27,-1.66,0,1.66,3.27]:
  for y in [.139,3.73]:
   rod(nickel,(x+tx,y,21.217),(x+tx,y,21.23),.017,8)
 # Spring impact rail takes the scuffs, set to plausible trolley bumper height.
 block(black,(x,.79,21.24),(6.55,.165,.091),.024)
 block(sage,(x,.825,21.294),(6.46,.084,.025),.014)
 for off in [-2.32,-.74,.74,2.32]:
  block(nickel,(x+off,.79,21.305),(.042,.154,.024),.007)
# Ceiling lamp on the inside edge of east observation; the nearby call lamp
# on the jamb is only a beacon. Its shade sends real warm light out of this bay.
obj('11_EastTransomPractical')
block(iron,(8.29,2.823,14.79),(.31,.108,1.11))
block(ivory,(8.28,2.772,14.79),(.244,.038,1.025))
for side in [-1,1]:
 block(black,(8.29,2.750,14.79+side*.51),(.26,.068,.048),.008)
rod(lens,(8.28,2.741,14.32),(8.28,2.741,15.26),.052)
# Revision 2 beds. New visual structures fit the exact original fixed bed
# footprint (1.57×2.85 m). No new bodies, no altered mission or collider.
fabric=mat('Washed linen mattress','69766d',.96)
linen_edge=mat('Double stitched linen piping','707d72',.94)
pillow=mat('Pressed hospital pillowcase','827e6c',.94)
rubber=mat('Non-marking conductive caster tyre','192525',.78)
hub=mat('Rebuilt caster hubs','788078',.38,.56)
brake=mat('Baked red-brown stop lever','8b613c',.67,.18)
curtain=mat('Heavy woven drab privacy curtain','69746d',.91)
paper_matte=mat('Matte archival paper','ffffff',.98,0,tex=True)
bed_insert=mat('Thermoset bed tray enamel','958f73',.69,.07)
screen=mat('Powered dim monitor glass','ffffff',.69,0,tex=True)
G['materials'][screen]['emissiveTexture']={'index':0}
G['materials'][screen]['emissiveFactor']=[.20,.20,.20]
# Wheel profile with actual rounded sidewalls, hub bearings and folded tread.
def bed(origin,variant):
 p=origin
 def P(x,y,z):return add(p,(x,y,z))
 # Rounded mattress, fine piping and bowed end frame have real geometry.
 block(fabric,P(0,.703,0),(1.49,.238,2.70),.062)
 # R3 pillow is the separate, sculpted soft-body mesh; no old flat pillow.
 for zsgn in [-1,1]:
  zz=zsgn*1.402
  # Cast-metal posts with chamfered polymer handle/end inserts.
  chain(nickel,[P(-.733,.61,zz),P(-.733,1.052,zz),P(-.68,1.144,zz),P(.68,1.144,zz),P(.733,1.052,zz),P(.733,.61,zz)],.036,10)
  block(sage,P(0,.910,zz),(1.354,.322,.064),.037)
  block(bed_insert,P(0,.933,zz+zsgn*.034),(.94,.193,.024),.018)
  for edge in [-1,1]:
   for dy in [.785,1.046]:
    rod(nickel,P(edge*.622,dy,zz+zsgn*.042),P(edge*.622,dy,zz+zsgn*.058),.013,8)
  for x in [-1,1]:rod(iron,P(.682*x,.52,zz),P(.682*x,.75,zz),.045)
  rod(linen_edge,P(-.664,.777,zsgn*1.347),P(.664,.777,zsgn*1.347),.010)
 for xsgn in [-1,1]:
  x=xsgn*.706
  for z in [-1,1]:
   rod(nickel,P(x,.552,z*1.29),P(x,.548,z*.38),.032)
  rod(linen_edge,P(xsgn*.739,.771,-1.27),P(xsgn*.739,.771,1.27),.010)
  # Folding patient restraint/support rail within the old collision footprint.
  # Alternate some collapsed rails; the world tells a maintenance history.
  height=.995 if (variant+xsgn)%3 else .862
  if height>.9:
   chain(nickel,[P(x,.54,-.91),P(x,height-.065,-.91),P(x,height,-.83),P(x,height,.41),P(x,height-.058,.49),P(x,.54,.49)],.027)
   for z in [-.53,-.12,.26]:rod(iron,P(x,.62,z),P(x,height,z),.017,8)
  else:
   rod(nickel,P(x,.53,-.87),P(x,.53,.48),.029)
  rod(iron,P(x,.305,-1.225),P(x,.47,1.225),.043)
  rod(iron,P(x,.47,-1.225),P(x,.305,1.225),.033)
 for zz in [-1.25,1.25]:
  rod(iron,P(-.68,.38,zz),P(.68,.38,zz),.044)
 for xi,x in enumerate([-.63,.63]):
  for zi,z in enumerate([-1.26,1.26]):
   c=P(x,.123,z);ang=math.radians([14,-6,28,-19,5][(variant+xi*3+zi)%5])
   u=(math.cos(ang),0,math.sin(ang));forward=(-math.sin(ang),0,math.cos(ang))
   def A(dx,dy=0,dz=0):return add(c,add(mul(u,dx),add((0,dy,0),mul(forward,dz))))
   prof=[(-.052,.083),(-.050,.106),(-.035,.121),(.035,.121),(.050,.106),(.052,.083)]
   for (al,ar),(bl,br) in zip(prof,prof[1:]):
    rings(rubber,A(al),A(bl),ar,br,16,False)
   rod(hub,A(-.054),A(.054),.083,12)
   for sign in [-1,1]:
    rod(iron,A(sign*.055),A(sign*.067),.053,10)
    rod(nickel,A(sign*.068),A(sign*.078),.023,8)
    # The fork contacts and pivots above the axle, not a black disc stuck to a box.
    chain(hub,[A(sign*.076,-.001),A(sign*.076,.10,.020),A(sign*.050,.162,.035),A(0,.174,.035)],.022,8)
   rings(hub,A(0,.168,.035),A(0,.204,.035),.080,.066,12)
   rod(iron,A(0,.201,.035),A(0,.411,.035),.039,10)
   rod(nickel,A(0,.385,.035),A(0,.432,.035),.056,10)
   if (variant+xi+zi)%3==0:
    rod(iron,A(.08,.04,.02),A(.085,.104,-.07),.017,8)
    block(brake,A(.084,.112,-.075),(.067,.028,.094),.008)
# Region batches avoid one draw per caster/pivot. 12 bed positions from clinic.gd.
regions={
 'A_ColdBeds':[(-11.82,0,18.68),(-21.44,0,7.12),(-23.42,0,18.68)],
 'B_ObservationBeds':[(11.82,0,18.68),(21.44,0,7.12),(23.42,0,18.68)],
 'C_ObservationBeds':[(11.82,0,-18.68),(21.44,0,-7.12),(23.42,0,-18.68)],
 'IsolationBed':[(-24.8,0,-12.3)],
 'HallTransferBeds':[(-.45,0,-11.41),(1.77,0,-5.57)]
}
n=0
for name,origins in regions.items():
 obj('R2_'+name)
 for origin in origins:bed(origin,n);n+=1
# New left CRT: dark, low-emission electronics with actual printed state and wave
# form. Front is slightly proud of old screen stripe; screen housing stays.
obj('R2_DeskVitals')
block(sage,(-1.84,1.535,8.979),(.867,.689,.067),.035)
block(black,(-1.84,1.544,9.021),(.792,.612,.018),.020)
placard([(-2.198,1.264,9.035),(-1.482,1.264,9.035),(-1.482,1.821,9.035),(-2.198,1.821,9.035)],(3,1539,506,246),screen)
for k in range(5):
 rod(nickel,(-2.01+k*.078,1.230,9.030),(-2.01+k*.078,1.230,9.046),.012,10)
# Darkened clinical clip-board. Original physical clip, seal and localized
# in-game station label remain and function exactly as before.
block(sage,(-.045,1.246,10.05),(.480,.685,.024),.008)
placard([(-.283,.9055,10.064),(.193,.9055,10.064),(.193,1.5865,10.064),(-.283,1.5865,10.064)],(515,1541,250,374),paper_matte)
# Closed aged folder jackets on desk stack, occupying its original dimensions.
for s in [-1,1]:
 block(seal,(s*.91,1.353,8.70),(.449,.020,.538),.009)
 block(sage,(s*.91,1.352,8.973),(.439,.018,.047),.005)
# Buffer-corridor surfaces only at the true faces z=-2.84 and z=2.84.
obj('R2_BufferCareRail')
for side in [-1,1]:
 z=side*2.796; fac=-side
 rod(nickel,(-8.37,1.06,z),(-14.62,1.06,z),.044,14)
 for x in [-8.56,-10.4,-12.4,-14.4]:
  block(iron,(x,1.06,z-side*.004),(.141,.151,.076),.018)
  rod(black,(x,1.06,z-side*.03),(x,1.06,z+side*.038),.026)
  rod(nickel,(x,1.06,z+side*.040),(x,1.06,z+side*.059),.016,8)
 # wet salt/plaster deposit only in this checked corner: not uniform wallpaper
 zz=side*2.817
 if fac>0:
  verts=[(-14.8,.04,zz),(-8.3,.04,zz),(-8.3,.88,zz),(-14.8,.88,zz)]
 else:verts=[(-8.3,.04,zz),(-14.8,.04,zz),(-14.8,.67,zz),(-8.3,.67,zz)]
 placard(verts,(2,1795,507,249),damp)
# The north wall's south face is visible from 04 and anchored by the room wall.
block(iron,(-12.45,1.80,-2.820),(1.164,1.074,.055),.032)
plate(-12.45,1.80,-2.786,1.087,.998,(772,1540,247,247))
# Amber utility light with mechanical guard, not a light source floating in space.
block(iron,(-11.3,.78,-2.782),(.63,.36,.115),.032)
block(amber,(-11.3,.77,-2.713),(.48,.19,.045),.026)
for dx in [-.205,-.102,0,.102,.205]:
 block(iron,(-11.3+dx,.77,-2.686),(.022,.194,.036),.004)
# Second end-of-bypass practical on the existing north wall at x=-20.
block(iron,(-20.28,2.48,-2.76),(.97,.29,.15),.036)
block(sage,(-20.28,2.52,-2.69),(.909,.15,.058),.027)
rod(lens,(-20.70,2.435,-2.669),(-19.86,2.435,-2.669),.052)
for dx in [-.42,-.21,0,.21,.42]:
 block(iron,(-20.28+dx,2.432,-2.615),(.026,.169,.040),.006)
# Small localized 04 corner kick strips, protected wall edges.
for s in [-1,1]:
 for y in [.58,1.43]:
  block(sage,(-8.18,y,s*2.85),(.092,.81,.23),.010)
# The lower silhouette hangs INSIDE existing fixed corridor gurney volumes;
# no curtain crosses navigable gaps, door openings or interaction rays.
obj('R2_ParkedPrivacyScreens')
for j,p in enumerate([(-.45,0,-11.41),(1.77,0,-5.57)]):
 x,_,z=p;side=-1 if j==0 else 1
 rail_x=x-side*.46
 rod(nickel,(rail_x,2.095,z-1.23),(rail_x,2.095,z+1.18),.025)
 for q in [-1.10,1.05]:
  rod(iron,(rail_x,2.095,z+q),(rail_x,5.58,z+q),.014)
  rod(nickel,(rail_x,5.57,z+q),(rail_x,5.60,z+q),.064)
 offset=-.88 if j==0 else .92
 z0=z+offset-.35
 # Partial folded bundle: irregular pleat profile, weighted hem, clamp straps.
 segs=26
 for i in range(segs):
  u=i/segs;v=(i+1)/segs
  def pts(t,y):
   zz=z0+.46*t
   xx=rail_x+math.cos(t*math.tau*6.5)*.071
   drift=.028*math.sin(t*math.pi)*math.sin(y*1.7)
   return (xx+drift,y,zz)
  top=2.045;lo=1.23+.035*math.sin(i*.43)
  quad(curtain,pts(u,lo),pts(v,lo),pts(v,top),pts(u,top))
  quad(curtain,pts(v,lo),pts(u,lo),pts(u,top),pts(v,top))
  rod(linen_edge,pts(u,lo+.022),pts(v,lo+.022),.008,6)
 for i in range(5):
  zz=z0+.050+i*.090
  rod(nickel,(rail_x,2.046,zz),(rail_x,2.116,zz),.009,8)
# Exact footprint of the two original drain runs. New dark well and metal
# frame above the 38 mm original strips; only proud by 2–7 mm.
def solid_rect(m,p,size):
 x,y,z=p; a,b,c=[v/2 for v in size]
 corners=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),(x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
 for ring in [(0,3,2,1),(4,5,6,7),(0,4,7,3),(1,2,6,5),(0,1,5,4),(3,7,6,2)]:
  face(m,[corners[j] for j in ring])
obj('R2_DrainGrating')
for s in [-1,1]:
 for z in [-2.,17.]:
  x=s*5.821
  block(black,(x,.049,z),(.242,.008,2.775),.003)
  for dx in [-.111,.111]:
   block(hub,(x+dx,.054,z),(.029,.011,2.783),.004)
  for k in range(19):
   zz=z-1.335+k*.1483
   solid_rect(nickel,(x,.057,zz),(.216,.012,.053))
   if k in [0,18]:
    for dx in [-.079,.079]:rod(rust,(x+dx,.065,zz),(x+dx,.070,zz),.011,8)

# R3 sculpted fabric. All positions remain in the collision footprint. The
# overhang is the actual descending sheet, not an extra horizontal floating box.
cover=mat('Washed heavy cotton cover','657669',.96)
folded=mat('Folded recovery blanket','68766e',.96)
seam_textile=mat('Sewn linen binding','4b5b54',.96)
puff=mat('Soft bound pillow','7b7f6d',.96)
def loft_pillow(origin):
 # Four superelliptical rings give compression at the hem and inflated
 # rounded faces. No rectangular slab silhouette.
 cx,cy,cz=origin; facets=28;phi=[]
 for k in range(facets):
  a=math.tau*k/facets
  phi.append((math.copysign(abs(math.cos(a))**.54,math.cos(a)),math.copysign(abs(math.sin(a))**.54,math.sin(a))))
 profile=[(0.0,-.082),(.55,-.080),(.86,-.046),(1.,-.005),(.91,.046),(.66,.075),(.30,.087),(0.,.087)]
 rings_p=[]
 for i,(r,h) in enumerate(profile):
  rr=max(.002,r);rings_p.append([(cx+rr*.525*x,cy+h-.012*abs(z)*rr,cz+rr*.238*z) for x,z in phi])
 for i,(l,r) in enumerate(zip(rings_p,rings_p[1:])):
  for k in range(facets):
   j=(k+1)%facets
   def cn(k,layer):
    a=math.tau*k/facets;return norm((math.cos(a)*.34, -.93 if layer<3 else .91 if layer>3 else -.02,math.sin(a)*.68))
   face(puff,[l[j],l[k],r[k],r[j]],norms=[cn(j,i),cn(k,i),cn(k,i+1),cn(j,i+1)])
 chain(seam_textile,rings_p[3]+[rings_p[3][0]],.004,6)
def sculpt_sheet(origin,variant,full):
 x0,y0,z0=origin
 zstart=-.67 if full else .49; zend=1.28 if full else 1.19
 wmax=.738
 cols=18; rows=18 if full else 10
 def top(x,z):
  # The centre has age-specific folds and slight bunching. No suggestion of
  # patient movement. A softened lump retains the source covered-bed read.
  u=(z-zstart)/(zend-zstart)
  weight=max(0,1-(x/wmax)**6)
  hump=.21*math.exp(-((x+.04*math.sin(variant))/.43)**4-((z-.13)/.63)**4) if full else .046*math.exp(-((z-.82)/.26)**2)
  roll=.019*math.sin(x*18+z*7+variant)*(.22+.78*u)*weight
  crease=.011*math.sin(x*36-z*9+variant*.8)*weight*(.4+.6*math.sin(math.pi*u)**2)
  return .839+weight*hump+roll+crease
 def point(x,z):
  return (x0+x,y0+top(x,z),z0+z)
 def normal(x,z):
  e=.002
  dyx=(top(x+e,z)-top(x-e,z))/(e*2)
  dyz=(top(x,z+e)-top(x,z-e))/(e*2)
  return norm((-dyx,1.,-dyz))
 for j in range(rows):
  za=zstart+(zend-zstart)*j/rows;zb=zstart+(zend-zstart)*(j+1)/rows
  for i in range(cols):
   xa=-wmax+2*wmax*i/cols;xb=-wmax+2*wmax*(i+1)/cols
   face(cover if full else folded,[point(xa,zb),point(xb,zb),point(xb,za),point(xa,za)],norms=[normal(xa,zb),normal(xb,zb),normal(xb,za),normal(xa,za)])
 # Gravity drops the sewn side hems past the mattress face. The oscillation
 # grows toward the bottom; top stays in contact with the actual mattress.
 for side in [-1,1]:
  def edge(z,t,inner=False):
   phase=(z-zstart)/max(.01,zend-zstart)
   hem=.62+.026*math.sin(phase*math.tau*5.25+variant)+.012*math.cos(phase*math.tau*11)
   bow=.019*math.sin(phase*math.tau*6.2+variant)*t**1.3
   # Stay within original x ±.785 even at outward pleat crests.
   xx=side*(wmax+.017*math.sin(t*math.pi)+bow-.003)
   if inner:xx-=side*.008
   h=(1-t)*top(side*wmax,z)+t*hem
   return (x0+xx,y0+h,z0+z)
  for j in range(rows):
   a=zstart+(zend-zstart)*j/rows;b=zstart+(zend-zstart)*(j+1)/rows
   for k in range(3):
    u=k/3;v=(k+1)/3
    # The fabric has an actual inside/back and visible 8 mm hem fold.
    q=[edge(a,u),edge(b,u),edge(b,v),edge(a,v)]
    qi=[edge(a,u,True),edge(a,v,True),edge(b,v,True),edge(b,u,True)]
    face(cover if full else folded,q);face(cover if full else folded,qi)
   face(seam_textile,[edge(a,1),edge(b,1),edge(b,1,True),edge(a,1,True)])
   rod(seam_textile,edge(a,.96),edge(b,.96),.0045,6)
 # Weighted end hem follows gravity and lies against the bed end assembly.
 # The leaf remains behind the existing headboard, not in the walkway.
 for i in range(cols):
  a=-wmax+2*wmax*i/cols;b=-wmax+2*wmax*(i+1)/cols
  for za,end_dir in [(zend,1),(zstart,-1)]:
   def endpt(x,k):
    edge_h=.655+.026*math.sin(x*36+variant)
    return (x0+x,y0+(1-k)*top(x,za)+k*edge_h,z0+za+end_dir*.008*math.sin(k*math.pi))
   for k in range(2):
    q=[endpt(a,k/2),endpt(b,k/2),endpt(b,(k+1)/2),endpt(a,(k+1)/2)]
    face(cover if full else folded,q);face(cover if full else folded,q[::-1])
   rod(seam_textile,endpt(a,.96),endpt(b,.96),.0045,6)
 # A folded double-layer stitched top ridge on the blanket, never a floating cap.
 if not full:
  chain(seam_textile,[point(-.70+i*1.4/14,zstart+.03) for i in range(15)],.007,8)
for name,origins in regions.items():
 obj('R3_Bedding_'+name)
 for variant,origin in enumerate(origins):
  full=abs(abs(origin[0])-21.44)<.001 or abs(origin[0]+.45)<.001
  sculpt_sheet(origin,variant+len(name),full)
  loft_pillow(add(origin,(0.,.868,-.951)))

# R3 two mature functional clinical station housings. Their actual controls,
# original metal clip/stamp and gameplay labels are preserved independently.
case_paint=mat('Low sheen crinkle coated instrument enamel','697a74',.77,.08)
case_back=mat('Rubber isolation back and handgrips','293a38',.82,.03)
case_edge=mat('Worn folded metal edge','9b9b85',.50,.45)
signal_brass=mat('Finger worn brass fasteners','8c774f',.43,.57)
station_red=mat('Baked muted russet terminal tag','8c6246',.70,.11)
def rounded_rect(cx,cy,w,h,r,steps=4):
 out=[]
 for ox,oy,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
  for j in range(steps):
   a=math.radians(start+90*j/steps);out.append((cx+ox+r*math.cos(a),cy+oy+r*math.sin(a)))
 return out
def shell_loft(name,levels):
 # Levels in y with chamfered rounded x-z outline, no box-on-box pile.
 profile=[]
 for y,w,depth,c,r in levels:
  coords=rounded_rect(0,c,w,depth,r,3)
  profile.append([(x,y,z) for x,z in coords])
 face(case_paint,profile[0]);face(case_paint,profile[-1][::-1])
 for a,b in zip(profile,profile[1:]):
  for k in range(len(a)):
   j=(k+1)%len(a);face(case_paint,[a[j],a[k],b[k],b[j]])
def recessed_frame(x,y,z,w,h,inner_w,inner_h):
 # Real front bezel with rounded corners and tapered reveal; the cavity
 # remains an open plane to the original functional paper or speaker.
 outer=rounded_rect(x,y,w,h,.056,4)
 inn=rounded_rect(x,y,inner_w,inner_h,.043,4)
 back=rounded_rect(x,y,inner_w-.018,inner_h-.018,.035,4)
 for i in range(len(outer)):
  j=(i+1)%len(outer)
  face(case_edge,[(outer[i][0],outer[i][1],z-.018),(outer[j][0],outer[j][1],z-.018),(inn[j][0],inn[j][1],z+.018),(inn[i][0],inn[i][1],z+.018)])
  face(case_back,[(inn[i][0],inn[i][1],z+.018),(inn[j][0],inn[j][1],z+.018),(back[j][0],back[j][1],z-.017),(back[i][0],back[i][1],z-.017)])
def screw(x,y,z):
 rod(signal_brass,(x,y,z),(x,y,z+.013),.018,10)
 block(case_back,(x,y,z+.015),(.025,.004,.004),.001)
def place_object(name,position,yaw):
 c=math.cos(yaw);s=math.sin(yaw)
 for surf in nodes[name].values():
  surf[0][:]=[add(position,(c*x+s*z,y,-s*x+c*z)) for x,y,z in surf[0]]
  surf[1][:]=[(c*x+s*z,y,-s*x+c*z) for x,y,z in surf[1]]
obj('R3_SignatureHousing')
shell_loft(N,[(.065,1.18,.572,0,.08),(.116,1.16,.556,0,.08),(.29,.99,.49,-.012,.105),(.62,.98,.50,-.016,.10),(.73,1.11,.54,0,.095),(1.42,1.105,.55,0,.095),(1.66,1.05,.53,-.012,.10),(1.735,.93,.45,-.033,.105)])
# Deep vented lower panel, open cavity plate and standardized anchor feet.
block(case_back,(0,.407,.264),(.72,.453,.035),.044)
for j in range(7):
 block(case_edge,(0,.238+j*.052,.288),(.61,.014,.025),.005)
 for x in [-.30,.30]:rod(case_back,(x,.230+j*.052,.303),(x,.244+j*.052,.303),.006,6)
# Real centered frame for the original sign sheet's left-shifted footprint.
recessed_frame(-.045,1.245,.326,.844,.839,.513,.704)
# A short, matte glare hood shelters the old paper without occluding
# the top clip or the view from the crouched camera.
block(case_paint,(-.045,1.704,.314),(.94,.068,.29),.025)
block(case_back,(-.045,1.665,.448),(.92,.031,.045),.008)
# Underside task-light optic. The hood physically shields it above and
# behind; it illuminates the real signature page, not its rear face.
block(case_back,(-.045,1.654,.422),(.453,.027,.070),.012)
rod(lens,(-.232,1.635,.428),(.142,1.635,.428),.013,12)
for xx in [-.246,.157]:
 block(case_paint,(xx,1.638,.429),(.026,.040,.063),.006)
# Replace the original blinding white clip with a dark spring steel clip
# in the exact same pose. Small spring and latch plates still cast shade.
block(case_back,(-.045,1.552,.359),(.210,.080,.029),.012)
block(case_edge,(-.045,1.585,.376),(.188,.018,.012),.004)
rod(case_back,(-.128,1.577,.378),(.038,1.577,.378),.010,10)
for x in [-.451,.374]:
 for y in [.86,1.61]:screw(x,y,.315)
# Side pull pocket and precision hinge/retaining edge.
for side in [-1,1]:
 block(case_back,(side*.543,1.151,.015),(.014,.273,.253),.016)
 rod(case_edge,(side*.554,1.047,.114),(side*.554,1.257,.114),.022,12)
 for y in [.22,.73]:
  rod(signal_brass,(side*.46,y,-.12),(side*.495,y,-.12),.024,10)
place_object(N,(0,0,9.71),0)
obj('R3_IsolationIntercom')
shell_loft(N,[(.063,1.18,.572,0,.085),(.12,1.13,.548,0,.085),(.30,.90,.44,-.045,.090),(.65,.91,.48,-.035,.10),(.76,1.075,.54,-.006,.12),(1.43,1.09,.55,-.008,.12),(1.61,1.04,.52,-.020,.10),(1.735,.91,.43,-.048,.10)])
block(case_back,(0,.42,.263),(.74,.48,.036),.035)
for j in range(5):block(case_edge,(0,.253+j*.063,.285),(.62,.015,.029),.004)
recessed_frame(-.026,1.235,.318,.916,.814,.772,.670)
# Round punched grille in the left portion of the console. Original right
# two functional dials and antenna (modelled by station()) remain.
cx=-.205;cy=1.277
rod(case_back,(cx,cy,.311),(cx,cy,.351),.213,36)
rings(case_edge,(cx,cy,.351),(cx,cy,.372),.218,.203,36)
rod(case_back,(cx,cy,.373),(cx,cy,.379),.192,32)
for i in range(-4,5):
 for j in range(-4,5):
  x=i*.038;y=j*.038
  if x*x+y*y>.171**2:continue
  rod(case_edge,(cx+x,cy+y,.381),(cx+x,cy+y,.387),.010,6)
block(case_paint,(.231,1.47,.334),(.26,.124,.025),.017)
for dx in [-.083,0.,.083]:
 rod(amber if dx==0. else case_back,(.231+dx,1.47,.349),(.231+dx,1.47,.366),.016,12)
# Handset and strain relief cable, attached to the shell's protected left flank.
# The mast is offset within the historical station's footprint and not an E target.
h=-.478
rod(case_back,(h,1.008,.306),(h,1.406,.306),.042)
block(case_paint,(h,1.06,.337),(.136,.14,.104),.036)
block(case_paint,(h,1.372,.337),(.136,.137,.104),.036)
rod(case_edge,(h,1.02,.309),(h,1.04,.309),.058,12)
rod(case_edge,(h,1.405,.309),(h,1.423,.309),.058,12)
wire=[]
for i in range(58):
 tt=i/57;a=tt*8*math.tau
 wire.append((h+.035*math.cos(a),.997-.24*tt+.025*math.sin(a),.309+.036*math.sin(a)+.075*math.sin(math.pi*tt)))
chain(case_back,wire,.0075,6)
rod(case_back,wire[-1],(h,.738,.258),.008)
for x in [-.40,.40]:
 for y in [.84,1.62]:screw(x,y,.306)
place_object(N,(-21.84,0,-14),math.pi/2)
# Added physically painted directional badges (no collision and no fake E).
# Only visible at the known lane side. Arrow points south in north return
# segment, towards the original duty desk. South entry leads north to desk.
obj('R3_ReturnFloorStencils')
def ground_face(m,verts):
 if cross(sub(verts[1],verts[0]),sub(verts[2],verts[0]))[1]<0:verts.reverse()
 face(m,verts)
signplate=mat('Soft reflective lane paint','b1b4a0',.89,.0)
for xx in [-4.46,4.46]:
 for z,sgn in [(-18.,1.),(-2.2,1.),(17.5,-1.)]:
  # Triangle arrow and shaft remain millimetres above the unmodified floor.
  ground_face(signplate,[(xx-.14,.006,z-.27*sgn),(xx+.14,.006,z-.27*sgn),(xx+.14,.006,z+.16*sgn),(xx-.14,.006,z+.16*sgn)])
  ground_face(signplate,[(xx-.36,.006,z+.09*sgn),(xx+.36,.006,z+.09*sgn),(xx,.006,z+.52*sgn)])
# Clear protective doorway trim at all 4 actual hall-ward entries. This is
# attached to original solid jambs, alongside R5 metal door housing.
obj('R3_WardThresholdEdges')
for side in [-1,1]:
 for z in [-14,14]:
  xx=7.83*side
  for j in [-1,1]:
   zz=z+j*2.02
   # Rounded impact guards and sunk rivets; no panel across the actual door.
   block(case_edge,(xx- .225*side,1.33,zz),(.088,2.63,.19),.015)
   for h in [.16,.84,1.55,2.34]:
    rod(case_back,(xx-.269*side,h,zz),(xx-.287*side,h,zz),.016,10)
   block(case_paint,(xx-.269*side,.865,zz),(.018,.51,.17),.006)

# Pressed shallow metal tray replaces each old six-face tabletop visual.
# The original BoxShape3D underneath it remains exactly as before.
deck_metal=mat('Deep drawn old hospital tray enamel','7f8e83',.57,.26)
deck_lip=mat('Handled folded tray lip','939b88',.42,.50)
for name,origins in regions.items():
 obj('R3_BedDeck_'+name)
 for origin in origins:
  x,y,z=origin
  rr=[rounded_rect(0,0,1.54,2.81,.12,5),rounded_rect(0,0,1.48,2.75,.12,5),rounded_rect(0,0,1.34,2.66,.12,5)]
  def R(q,height):return [(x+a,y+height,z+b) for a,b in q]
  top=R(rr[0],.579);edge=R(rr[0],.545);base=R(rr[1],.501);inside=R(rr[2],.540)
  face(deck_metal,inside[::-1])
  face(deck_metal,base)
  for j in range(len(top)):
   k=(j+1)%len(top)
   face(deck_lip,[top[j],top[k],edge[k],edge[j]])
   face(deck_metal,[edge[j],edge[k],base[k],base[j]])
   face(deck_metal,[top[k],top[j],inside[j],inside[k]])
  chain(deck_lip,top+[top[0]],.010,6)
  for sg in [-1,1]:
   for zz in [-1.06,.94]:
    rod(nickel,(x+sg*.769,y+.545,z+zz),(x+sg*.782,y+.545,z+zz),.012,8)
   # broad braked-caster pedal, recessed grippy foot face and real pivot
   center=(x+sg*.62,y+.18,z+1.35)
   rod(hub,add(center,(-.057,0,0)),add(center,(.057,0,0)),.020,10)
   rod(iron,center,add(center,(sg*.075,.046,.035)),.015,10)
   pos=add(center,(sg*.078,.050,.055))
   block(brake,pos,(.116,.040,.106),.008)
   for j in range(3):
    block(case_back,add(pos,(0,.022,(j-1)*.029)),(.087,.006,.009),.002)
# R2-compatible pillows are packaged as a small fall-back visual group that
# is removed only after ALL new shell/deck/cloth matches succeeded.
obj('R2_FallbackPillows')
for origins in regions.values():
 for origin in origins:block(pillow,add(origin,(0,.864,-.947)),(1.07,.185,.503),.073)

def accessor(vv,kind,target,ctyp,fmt):
 if kind=='SCALAR':flatten=vv
 else:flatten=[c for pt in vv for c in pt]
 si=buffer(struct.pack('<'+str(len(flatten))+fmt,*flatten),target)
 f={'bufferView':si,'componentType':ctyp,'count':len(vv),'type':kind}
 if kind=='VEC3' and target==34962:f.update(min=[min(p[k] for p in vv) for k in range(3)],max=[max(p[k] for p in vv) for k in range(3)])
 G['accessors'].append(f);return len(G['accessors'])-1
for n,surfs in nodes.items():
 pr=[]
 for m,(p,ns,uv,idx) in surfs.items():
  assert all(0<=s<len(p) for s in idx)
  attrs={'POSITION':accessor(p,'VEC3',34962,5126,'f'),'NORMAL':accessor(ns,'VEC3',34962,5126,'f')}
  if m in [damp,tread,sc,screen,paper_matte]:attrs['TEXCOORD_0']=accessor(uv,'VEC2',34962,5126,'f')
  pr.append({'attributes':attrs,'indices':accessor(idx,'SCALAR',34963,5123,'H'),'material':m})
 G['meshes'].append({'name':n,'primitives':pr})
 ni=len(G['nodes']);G['nodes'].append({'name':n,'mesh':ni});G['scenes'][0]['nodes'].append(ni)
G['buffers']=[{'byteLength':len(B)}]
while len(B)%4:B.append(0)
J=json.dumps(G,separators=(',',':'),ensure_ascii=True).encode()
J+=b' '*(-len(J)%4)
out=struct.pack('<4sII',b'glTF',2,28+len(J)+len(B))+struct.pack('<I4s',len(J),b'JSON')+J+struct.pack('<I4s',len(B),b'BIN\0')+B
(D/'clinic_instruments.glb').write_bytes(out)
print(len(nodes),'objects;',len(G['materials']),'material recipes;',sum(len(p[3])//3 for s in nodes.values() for p in s.values()),'triangles;',len(out),'bytes.')

