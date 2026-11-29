import {packedTerrain} from './oeschinensee-grid.mjs';

export const lakeLevel=1574.903;
export const grid=Object.freeze({size:1000,step:4,north:1999,far:2999});
const {size,step,north,far}=grid;
export const freeBounds=[north-step*(size-1),far-step*(size-1),north,far];
const bytes=Uint8Array.from(atob(packedTerrain),byte=>byte.charCodeAt(0));
const words=new DataView(bytes.buffer);

export const toLocal=(e,n)=>({x:n-1150000,d:2623000-e});
export const toLV95=(x,d)=>({e:2623000-d,n:1150000+x});

const word=index=>words.getUint16(2*index,true);
export const isLakeVertex=index=>Boolean(word(index)&0x8000);
export const vertexHeight=index=>isLakeVertex(index)?lakeLevel:1300+(word(index)&0x7fff)/20;
const coord=value=>Math.max(0,Math.min(size-1,value));
const cell=value=>Math.min(size-2,Math.floor(value));
export const isWaterTriangle=(a,b,c)=>isLakeVertex(a)&&isLakeVertex(b)&&isLakeVertex(c);

export function terrainHeight(x,d){
  const col=coord((far-d)/step),row=coord((north-x)/step);
  const i=cell(col),j=cell(row),u=col-i,v=row-j,a=j*size+i;
  if(u+v<=1){
    const height=vertexHeight(a);
    return height+(vertexHeight(a+1)-height)*u+(vertexHeight(a+size)-height)*v;
  }
  const height=vertexHeight(a+size+1);
  return height+(vertexHeight(a+size)-height)*(1-u)+(vertexHeight(a+1)-height)*(1-v);
}

export function waterAt(x,d){
  if(x<freeBounds[0]||d<freeBounds[1]||x>north||d>far)return false;
  const col=(far-d)/step,row=(north-x)/step;
  const i=cell(col),j=cell(row),a=j*size+i;
  return (col-i)+(row-j)<=1?isWaterTriangle(a,a+1,a+size):isWaterTriangle(a+size+1,a+1,a+size);
}

// A flight segment is linear between its crossings of raster edges and diagonals.
export function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding,endClearance){
  const dx=x1-x0,dd=d1-d0,dy=y1-y0;
  const row=(north-x0)/step,col=(far-d0)/step,dr=-dx/step,dc=-dd/step;
  const crossings=[1];
  for(const [start,delta] of [[row,dr],[col,dc],[row+col,dr+dc]]){
    if(delta===0)continue;
    const end=start+delta;
    for(let line=Math.floor(Math.min(start,end))+1;line<Math.max(start,end);line++)
      crossings.push((line-start)/delta);
  }
  crossings.sort((a,b)=>a-b);
  let before=y0-terrainHeight(x0,d0)-padding,previous=0;
  if(before<=0)return 0;
  for(const t of crossings){
    const after=(t===1?endClearance:y0+dy*t-terrainHeight(x0+dx*t,d0+dd*t))-padding;
    if(after<=0)return previous+(t-previous)*before/(before-after);
    previous=t;before=after;
  }
  return Infinity;
}
