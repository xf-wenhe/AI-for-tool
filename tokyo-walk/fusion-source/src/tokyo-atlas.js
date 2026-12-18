// A curated, fictional exhibition east of the OSM core, not a map survey.
// Only decorate existing street parcels; never move an entrance, parcel or pin.
export const ROUTE_NAMES=["铁塔与天线","银座与街角","青山与光影","屋顶与跨度","博物馆与庭院"];
export const EXHIBITS=[
  // 铁塔与天线
  ['tower','东京塔','芝公园','红白格构，从四足腰线追到天线。',38],
  ['sky','东京晴空塔','押上','银白细塔身，沿塔身寻找两层观景环。',49],
  ['twin','东京都厅第一本厅舍','西新宿','整面窗格在高处分岔成两座尖顶。',31],
  ['park','新宿公园塔','西新宿','三道不同高度的塔身，勾出阶梯天际线。',32],
  ['fuji','富士电视台本社','台场','银色球体夹在架空廊桥之间。',21],
  ['station','东京站丸之内站舍','丸之内','砖红长墙、白色腰线和两座深灰圆顶。',11],
  ['forum','东京国际论坛','丸之内','船形玻璃体外，直肋映着两道弧线。',14],
  ['mori','六本木新城森大厦','六本木','圆润塔身与竖向金属鳍片相间。',33],
  ['amber','朝日集团总部','吾妻桥','琥珀色玻璃，顶部留一道泡沫般的白边。',22],
  ['asakusa','浅草文化观光中心','浅草','一层层坡屋顶像竖起来的小街。',18],
  // 银座与街角
  ['hermes','银座爱马仕大厦','银座','细格玻璃砖，黄昏时像一面透光纸窗。',17],
  ['mikimoto2','御木本银座二号馆','银座','珠粉色墙上的大小异形开口。',15],
  ['mikimoto','御木本银座本店','银座','细密的斜向玻璃纹，像水面上的碎光。',16],
  ['six','GINZA SIX','银座','水平挑檐把楼层和屋顶花园隔开。',14],
  ['kiriko','GinzaNovo','银座','立面折出切子玻璃般的多面体。',16],
  ['ginza','GINZA PLACE','银座','白色菱格表皮被横向露台切开。',17],
  ['kabuki','歌舞伎座','银座','前景的瓦檐和后方的现代高楼叠在一起。',22],
  ['wako','和光钟楼','银座','拐角看钟面与拱形窗，钟针停在十点十分。',15],
  ['kitte','KITTE 丸之内','丸之内','旧邮局的白色方窗与后方玻璃楼。',23],
  ['tsukiji','筑地本愿寺','筑地','浅石色的中央圆冠，两侧小塔互相呼应。',11],
  // 青山与光影
  ['timber','微热山丘南青山店','南青山','交叉木条在街角形成厚厚一层网。',10],
  ['prada','普拉达青山店','南青山','菱形玻璃包住切角屋顶。',15],
  ['dior','迪奥表参道店','神宫前','白幕横向起伏，像裙裾的褶。',12],
  ['ao','Ao 大厦','北青山','弧面高低错落，玻璃边线向一侧收拢。',19],
  ['hills','表参道之丘','神宫前','低矮混凝土配一条长玻璃橱窗。',8],
  ['fold','21_21 DESIGN SIGHT','赤坂','折纸般的大屋面一高一低。',8],
  ['wave','国立新美术馆','六本木','沿曲线排列的肋条勾出波浪玻璃幕。',12],
  ['nezu','根津美术馆','南青山','深长低檐下露出细竹屏。',9],
  ['mary','东京圣玛利亚主教座堂','关口','银色折面向天相合，旁边立着细十字架。',18],
  ['akagi','赤城神社','神乐坂','传统屋顶下是一段现代通透的立面。',10],
  // 屋顶与跨度
  ['dome','东京巨蛋','后乐','乳白色气承屋顶，轮廓像半枚蛋。',10],
  ['national','国立竞技场','霞丘町','层层挑檐之间穿插绿植与木色。',12],
  ['yoyogi','代代木第一体育馆','神南','双端挑起的悬索屋面，从侧面看最清楚。',13],
  ['komazawa','驹泽奥林匹克公园体育馆','驹泽公园','帐篷般的三角形轮廓与外露屋脊。',11],
  ['budokan','日本武道馆','北之丸公园','八角屋面，中央一点金色。',12],
  ['sumo','两国国技馆','横网','宽大的青绿色屋顶，收在一重小顶下。',12],
  ['aqua','东京水上运动中心','辰巳','薄而宽的屋面下，白柱像一片竹林。',11],
  ['ariake','有明体操竞技场','有明','木色表皮在中部微垂，好像泊岸的船。',11],
  ['sight','东京国际展示场','有明','四座倒置的金字塔托住屋顶。',15],
  ['gym','东京体育馆','千驮谷','银灰色扁圆顶，两道斜脊划过长轴。',10],
  // 博物馆与庭院
  ['honkan','东京国立博物馆本馆','上野公园','石砌窗列上是一层传统瓦顶。',12],
  ['met','东京都美术馆','上野公园','错落的低层砖红体块。',8],
  ['western','国立西洋美术馆','上野公园','纤细灰柱抬起方正的混凝土外墙。',10],
  ['nature','国立科学博物馆日本馆','上野公园','对称的浅褐色立面，中心挑起圆顶。',13],
  ['pagoda','浅草寺五重塔','浅草','向上找出五道逐渐收小的深色飞檐。',20],
  ['zojo','增上寺大殿','芝公园','朱色柱廊，中央三角山墙下压着宽檐。',11],
  ['meiji','明治神宫南神门','代代木神园町','铜绿屋面、深木构架与左右低廊。',10],
  ['edo','江户东京博物馆','横网','厚重的长方体在高柱之间留出一层空隙。',15],
  ['sumida','墨田北斋美术馆','龟泽','铝色外皮就像被斜切开的一块银锭。',12],
  ['akasaka','迎宾馆赤坂离宫','元赤坂','浅色柱廊绕过中央，伸向两侧铜绿穹顶。',13],
].map(([id,name,district,note,height],i)=>({
  id,name,district,note,height,index:i,
  number:String(i+1).padStart(2,'0'),cx:11+i%10,cz:3-2*Math.floor(i/10)
}));

// One north-facing plot per block; the lightweight horizon must select
// exactly the same owner as the live plan, even across evictions.
export function exhibitAt(cx,cz){
  if(cx<11||cx>20||cz>3||cz< -5||(3-cz)%2)return null;
  return EXHIBITS[(3-cz)*5+cx-11];
}
export function decorateBlock(cx,cz,cell,plots,proxy) {
  const item=exhibitAt(cx,cz);
  if(!item)return plots;
  let chosen=null,best=-Infinity;
  for(const p of plots){
    if(p.civic)continue; // do not decorate or replace a civic building
    const front=p.z-cz*cell-p.depth/2;
    if(front>20)continue;
    const score=p.width+.35*p.depth-front*.25;
    if(score>best){best=score;chosen=p;}
  }
  if(chosen){
    // Logical height determines room count in 38BC. Keep it unchanged
    // even if the sculpture is taller. Horizon proxies are graphics only.
    if(proxy)chosen.height=item.height;
    else{chosen.exhibit=item;chosen.name=item.name+' · 外观展';}
  }
  return plots;
}
export function viewpoint(b,cell) {
  const z=b.cz*cell-6.12;
  // Stand across the road, looking toward the north facade of the exhibit.
  return {x:b.x,z,yaw:Math.PI,pitch:.5*Math.atan2(b.exhibit.height-1.55,b.z-z)-.008};
}


const siteAliases=Object.freeze({mori:'六本木之丘森大厦',wako:'和光本馆 · SEIKO HOUSE',ao:'青山 Ao 大厦',national:'日本国立竞技场',yoyogi:'国立代代木竞技场',nature:'国立科学博物馆',meiji:'明治神宫'});
export const realSiteName=item=>siteAliases[item.id]??item.name;
