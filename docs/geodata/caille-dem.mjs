import {encodedGrids} from './caille-grid-data.mjs';

export const origin = Object.freeze({e:940700,n:6550520});
export const bounds = Object.freeze({west:-3072,south:-2048,east:3072,north:2048});
export const photoBounds = [-3072,-2048,3072,2048];
export const detailPhotoBounds = [-768,-576,768,384];
export const toLocal = (e,n) => ({x:e-origin.e,d:n-origin.n});
export const toLambert93 = (x,d) => ({e:x+origin.e,n:d+origin.n});

const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));

function decode(grid) {
  const bytes=atob(grid.values),data=new Int16Array(grid.cols*grid.rows);
  let cursor=0;
  for(let row=0;row<grid.rows;row++){
    let height=0;
    for(let col=0;col<grid.cols;col++){
      let code=0,shift=0,byte;
      do{
        byte=bytes.charCodeAt(cursor++);
        code|=(byte&127)<<shift;shift+=7;
      }while(byte&128);
      height+=(code>>>1)^-(code&1);data[row*grid.cols+col]=height;
    }
  }
  if(cursor!==bytes.length)throw Error('Caille: ungültiges Höhenraster');
  return data;
}

// Keep native 2 m triangles around both bridge abutments and the flight area.
// Off-corridor patches may use larger squares only after checking every IGN
// vertex against the two candidate planes. Physics queries the resulting mesh.
const protectedLine=[[534,-461],[300,-255],[40,-25],[-18,26],[-120,116],[-282,154],[-460,160],[-604,180]];
function nearCorridor(x,d,r){
  if(x>-130-r&&x<137+r&&d>-130-r&&d<134+r)return true;
  for(let i=1;i<protectedLine.length;i++){
    const [ax,ad]=protectedLine[i-1],[bx,bd]=protectedLine[i],vx=bx-ax,vd=bd-ad;
    const t=clamp(((x-ax)*vx+(d-ad)*vd)/(vx*vx+vd*vd),0,1);
    if((x-ax-t*vx)**2+(d-ad-t*vd)**2<r*r)return true;
  }
  return false;
}

function simplify(g,values,nested){
  const W=g.cols-1,H=g.rows-1,sizes=new Uint8Array(W*H),leaves=[];
  const hole=nested?[(nested.west-g.west)/g.step,(g.north-nested.north)/g.step,(nested.east-g.west)/g.step,(g.north-nested.south)/g.step]:null;
  const tolerance=g.step===2?.65:g.step===8?.95:1.75;
  function split(c,r,k){
    let reduce=k>1;
    if(reduce){
      const x=g.west+(c+k/2)*g.step,d=g.north-(r+k/2)*g.step;
      // Preserve the native interface of both grids at setbacks and holes.
      const edge=c===0||r===0||c+k===W||r+k===H;
      const seam=hole&&((c<=hole[0]&&c+k>=hole[0])||(c<=hole[2]&&c+k>=hole[2])||
                        (r<=hole[1]&&r+k>=hole[1])||(r<=hole[3]&&r+k>=hole[3]));
      reduce=!edge&&!seam&&!(g.step===2&&nearCorridor(x,d,46+k*g.step*.71));
    }
    if(reduce){
      const nw=g.at(c,r),ne=g.at(c+k,r),sw=g.at(c,r+k),se=g.at(c+k,r+k);
      for(let j=0;j<=k&&reduce;j++)for(let i=0;i<=k;i++){
        const y=i>=j?nw+((ne-nw)*i+(se-ne)*j)/k:nw+((sw-nw)*j+(se-sw)*i)/k;
        if(Math.abs(y-g.at(c+i,r+j))>tolerance){reduce=false;break;}
      }
    }
    if(k===1||reduce){
      leaves.push([c,r,k]);
      for(let j=r;j<r+k;j++)sizes.fill(k,j*W+c,j*W+c+k);
    }else{
      const half=k/2;split(c,r,half);split(c+half,r,half);split(c,r+half,half);split(c+half,r+half,half);
    }
  }
  for(let r=0;r<H;r+=16)for(let c=0;c<W;c+=16)split(c,r,16);
  // Project T-junction vertices onto the longer edge. Processing from largest
  // to smallest lets adjacent cells inherit exactly the same edge endpoints.
  leaves.sort((a,b)=>b[2]-a[2]);
  for(const [c,r,k] of leaves){
    if(k===1)break;
    const nw=g.at(c,r),ne=g.at(c+k,r),sw=g.at(c,r+k),se=g.at(c+k,r+k);
    for(let i=1;i<k;i++){
      const u=i/k;
      values[r*g.cols+c+i]=nw+(ne-nw)*u;values[(r+k)*g.cols+c+i]=sw+(se-sw)*u;
      values[(r+i)*g.cols+c]=nw+(sw-nw)*u;values[(r+i)*g.cols+c+k]=ne+(se-ne)*u;
    }
  }
  g.cellSize=(col,row)=>sizes[row*W+col];
}

// Same NW–SE diagonal as both triangles in caille-world.mjs.
function sampleGrid(g,x,d){
  const fx=clamp((x-g.west)/g.step,0,g.cols-1),fz=clamp((g.north-d)/g.step,0,g.rows-1);
  const col=Math.min(g.cols-2,Math.floor(fx)),row=Math.min(g.rows-2,Math.floor(fz));
  const k=g.cellSize(col,row),c=col-col%k,r=row-row%k;
  const u=(fx-c)/k,v=(fz-r)/k,nw=g.at(c,r),se=g.at(c+k,r+k);
  if(u>=v){
    const ne=g.at(c+k,r);
    return nw+(ne-nw)*u+(se-ne)*v;
  }
  const sw=g.at(c,r+k);
  return nw+(sw-nw)*v+(se-sw)*u;
}

export const terrainGrids=[];
for(const [i,raw] of encodedGrids.entries()){
  const {values,...g}=raw,data=decode(raw),parent=terrainGrids.at(-1);
  // Fine edge vertices meet the coarse linear edge exactly, even between nodes.
  // Use floating point for these interpolated edge vertices and the same lookup for collisions.
  const cached=new Float32Array(data.length);
  for(let row=0;row<g.rows;row++)for(let col=0;col<g.cols;col++){
    const edge=parent&&(col===0||row===0||col===g.cols-1||row===g.rows-1);
    cached[row*g.cols+col]=edge?sampleGrid(parent,g.west+col*g.step,g.north-row*g.step):data[row*g.cols+col]/10;
  }
  g.at=(col,row)=>cached[row*g.cols+col];
  simplify(g,cached,encodedGrids[i+1]);
  terrainGrids.push(g);
}

export function terrainHeight(x,d){
  for(let i=terrainGrids.length-1;i>0;i--){
    const g=terrainGrids[i];
    if(x>=g.west&&x<=g.east&&d>=g.south&&d<=g.north)return sampleGrid(g,x,d);
  }
  return sampleGrid(terrainGrids[0],x,d);
}

const finestStep=terrainGrids.at(-1).step;
function nextCrossing(start,delta) {
  if(delta===0)return Infinity;
  const p=start/finestStep;
  return ((delta>0?Math.floor(p)+1:Math.ceil(p)-1)*finestStep-start)/delta;
}

export function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding,endClearance){
  const dx=x1-x0,dy=y1-y0,dd=d1-d0;
  // All tiers share the same aligned line families. Piecewise-linear height can
  // change slope only at x, d or x+d multiples of the finest step.
  let tx=nextCrossing(x0,dx),td=nextCrossing(d0,dd),ta=nextCrossing(x0+d0,dx+dd);
  let t0=0,above=y0-terrainHeight(x0,d0)-padding;
  if(above<=0)return 0;
  for(;;){
    const t=Math.min(1,tx,td,ta);
    const next=t===1&&Number.isFinite(endClearance)?endClearance-padding:
      y0+dy*t-terrainHeight(x0+dx*t,d0+dd*t)-padding;
    if(next<=0)return t0+(t-t0)*above/(above-next);
    if(t===1)return Infinity;
    if(tx===t)tx+=finestStep/Math.abs(dx);
    if(td===t)td+=finestStep/Math.abs(dd);
    if(ta===t)ta+=finestStep/Math.abs(dx+dd);
    t0=t;above=next;
  }
}
