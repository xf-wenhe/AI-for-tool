// Local, in-game pedestrian routing. This is NOT live navigation. Rasterise
// walls, props and paths at foot scale, then run bounded 8-neighbour A*.
// The final movement still goes through the same physical resolver as WASD.
const MAX_WALK=260;
export const WALK_LIMIT=MAX_WALK;
const metric=(x,z)=>Math.hypot(x,z);
export const pathLength=points=>points.slice(1).reduce((n,p,i)=>n+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0);
function gridSearch(city,start,end,cell,margin){
  const x0=Math.min(start.x,end.x)-margin,z0=Math.min(start.z,end.z)-margin;
  const nx=Math.ceil((Math.abs(end.x-start.x)+margin*2)/cell);
  const nz=Math.ceil((Math.abs(end.z-start.z)+margin*2)/cell),size=nx*nz;
  if(size>1490000)return null;
  const x1=x0+nx*cell,z1=z0+nz*cell;
  const canvas=document.createElement('canvas');canvas.width=nx;canvas.height=nz;
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const near=b=>b.minX<x1+3&&b.maxX>x0-3&&b.minZ<z1+3&&b.maxZ>z0-3;
  c.fillStyle='#bbbbbb';c.fillRect(0,0,nx,nz);
  c.scale(1/cell,1/cell);c.translate(-x0,-z0);c.lineCap=c.lineJoin='round';
  function polygon(points){
    c.beginPath();c.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);
    c.closePath();c.fill('evenodd');c.stroke();
  }
  function road(r,width,color){
    const p=r.points;c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    c.moveTo(p[0][0],p[0][1]);
    for(let i=1;i<p.length;i++)c.lineTo(p[i][0],p[i][1]);c.stroke();
  }
  const roads=city.roadsForMap?city.roadsForMap(x0-3,z0-3,x1+3,z1+3):city.mapRoads.filter(near);
  for(const r of roads)if(r.width>4){
    road(r,r.width+3.25,'#f8f8f8');road(r,r.width-.33,'#d8d8d8');
  }
  for(const r of roads)if(r.width<=4)road(r,Math.max(1,r.width),'#ffffff');
  c.strokeStyle=c.fillStyle='#000';
  // A slight safety margin over the actual 29 cm collision radius keeps
  // diagonal agents out of door frames and lampposts after rasterisation.
  c.lineWidth=.74;
  for(const b of city.nearBuildings(x0,z0,x1,z1))polygon(b.polygon);
  for(const p of city.water??[])if(near(p))polygon(p.polygon);
  for(const chunk of city.chunks.values())for(const b of chunk.extras){
    if(!near(b))continue;
    if(b.polygon){polygon(b.polygon);continue;}
    c.fillRect(b.minX-.371,b.minZ-.371,b.maxX-b.minX+.742,b.maxZ-b.minZ+.742);
  }
  const field=c.getImageData(0,0,nx,nz).data;
  const ok=i=>i>=0&&i<size&&field[4*i]>=140;
  function closest(p){
    const u=Math.floor((p.x-x0)/cell),v=Math.floor((p.z-z0)/cell);
    const index=u+v*nx;
    if(ok(index))return index;
    let best=Infinity,which=-1;
    for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
      const j=index+x+z*nx;
      if(!ok(j))continue;
      const d=Math.hypot(x0+(u+x+.5)*cell-p.x,z0+(v+z+.5)*cell-p.z);
      if(d<best&&d<.55){which=j;best=d;}
    }
    return which;
  }
  const first=closest(start),last=closest(end);
  if(first<0||last<0)return null;
  const ex=last%nx,ez=Math.floor(last/nx);
  function estimate(i){
    const x=Math.abs(i%nx-ex),z=Math.abs(Math.floor(i/nx)-ez);
    return Math.max(x,z)+.41421356*Math.min(x,z);
  }
  const scores=new Float32Array(size).fill(Infinity);
  const parents=new Int32Array(size).fill(-1);
  const visited=new Uint8Array(size);
  const heap=[],cost=[];
  function push(id,value){
    let i=heap.length;
    while(i>0){
      const p=(i-1)>>1;if(cost[p]<=value)break;
      heap[i]=heap[p];cost[i]=cost[p];i=p;
    }
    heap[i]=id;cost[i]=value;
  }
  function pop(){
    const head=heap[0],tail=heap.pop(),value=cost.pop();
    if(heap.length){
      let i=0;
      while(2*i+1<heap.length){
        let child=2*i+1;
        if(child+1<heap.length&&cost[child+1]<cost[child])child++;
        if(cost[child]>=value)break;
        heap[i]=heap[child];cost[i]=cost[child];i=child;
      }
      heap[i]=tail;cost[i]=value;
    }
    return head;
  }
  scores[first]=0;push(first,estimate(first));
  const offsets=[1,-1,nx,-nx,nx+1,nx-1,-nx+1,-nx-1];
  while(heap.length){
    const i=pop();if(visited[i])continue;
    visited[i]=1;if(i===last)break;
    const kx=i%nx;
    if(kx===0||kx===nx-1||i<nx||i>=size-nx)continue;
    for(let k=0;k<8;k++){
      const j=i+offsets[k];
      if(visited[j]||!ok(j))continue;
      if(k>3&&(!ok(i+(k%2?-1:1))||!ok(i+(k<=5?nx:-nx))))continue;
      const weight=1+(255-field[4*j])*.0043;
      const g=scores[i]+weight*(k<4?1:1.41421356);
      if(g>=scores[j])continue;
      scores[j]=g;parents[j]=i;push(j,g+estimate(j)*1.015);
    }
  }
  if(!visited[last])return null;
  const raw=[];
  for(let i=last;i!==-1;i=parents[i])raw.push([i%nx+.5,Math.floor(i/nx)+.5]);
  raw.reverse();
  function free(a,b){
    const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])*2.4);
    for(let i=0;i<=n;i++){
      const t=i/(n||1),x=Math.floor(a[0]+(b[0]-a[0])*t),z=Math.floor(a[1]+(b[1]-a[1])*t);
      if(!ok(x+nx*z))return false;
    }
    return true;
  }
  const path=[[start.x,start.z]];
  for(let i=0;i<raw.length-1;){
    let j=Math.min(raw.length-1,i+Math.floor(30/cell));
    while(j>i+1&&!free(raw[i],raw[j]))--j;
    if(j<raw.length-1)path.push([x0+raw[j][0]*cell,z0+raw[j][1]*cell]);
    i=j;
  }
  path.push([end.x,end.z]);
  return path;
}
export function streetPath(city,start,end){
  const d=metric(end.x-start.x,end.z-start.z);
  if(!Number.isFinite(d)||d>MAX_WALK)return null;
  return gridSearch(city,start,end,.245,Math.min(37,17+d*.124))||
         gridSearch(city,start,end,d>155?.267:.19,48);
}
