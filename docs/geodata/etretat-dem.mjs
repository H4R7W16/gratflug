
import {eastings,southings,terrainBase64,waterLevel} from './etretat-grid.mjs';

const packed=Uint8Array.from(atob(terrainBase64),value=>value.charCodeAt(0));
const elevations=new DataView(packed.buffer);
export const grid={eastings,southings,cols:eastings.length,rows:southings.length};
export {waterLevel};
export const vertexHeight=index=>elevations.getInt16(index*2,true)*.01;
export const toLocal=(e,n)=>({x:5509850-n,d:e-297600});
export const toUTM=(x,d)=>({e:d+297600,n:5509850-x});
export const freeBounds=[-323,-423,193,504];

function interval(axis,value) {
  let low=0,high=axis.length-1;
  while(high-low>1){
    const mid=(low+high)>>1;
    if(axis[mid]<=value)low=mid;
    else high=mid;
  }
  return low;
}
const fraction=(axis,index,value)=>Math.max(0,Math.min(1,(value-axis[index])/(axis[index+1]-axis[index])));
export function solidHeight(x,d) {
  const r=interval(southings,x),c=interval(eastings,d);
  const v=fraction(southings,r,x),u=fraction(eastings,c,d);
  const a=r*grid.cols+c,b=a+1,s=a+grid.cols,z=s+1;
  if(u+v<=1){
    const h=vertexHeight(a);
    return h+(vertexHeight(b)-h)*u+(vertexHeight(s)-h)*v;
  }
  const h=vertexHeight(z);
  return h+(vertexHeight(s)-h)*(1-u)+(vertexHeight(b)-h)*(1-v);
}
export const terrainHeight=(x,d)=>Math.max(waterLevel,solidHeight(x,d));
export const waterAt=(x,d)=>solidHeight(x,d)<=waterLevel;

function axisCrossings(axis,start,end,times){
  if(start===end)return;
  const low=Math.min(start,end),high=Math.max(start,end);
  for(let i=interval(axis,low)+1;i<axis.length && axis[i]<high;i++){
    times.push((axis[i]-start)/(end-start));
  }
}
export function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding){
  if(y0<=terrainHeight(x0,d0)+padding)return 0;
  const times=[1],dx=x1-x0,dd=d1-d0,dy=y1-y0;
  axisCrossings(southings,x0,x1,times);
  axisCrossings(eastings,d0,d1,times);
  times.sort((a,b)=>a-b);
  const waterTime=y1<=waterLevel+padding?(waterLevel+padding-y0)/dy:Infinity;
  const clearance=t=>y0+dy*t-solidHeight(x0+dx*t,d0+dd*t)-padding;
  let last=0,above=clearance(0);
  for(const t of times){
    if(t===last)continue;
    const mid=(last+t)*.5;
    const r=interval(southings,x0+dx*mid),c=interval(eastings,d0+dd*mid);
    const diagonal=t=>(x0+dx*t-southings[r])/(southings[r+1]-southings[r])+
      (d0+dd*t-eastings[c])/(eastings[c+1]-eastings[c])-1;
    const a=diagonal(last),b=diagonal(t);
    // Both planes are joined on one diagonal within a rectangular grid cell.
    if(a*b<0){
      const join=last+(t-last)*a/(a-b),middle=clearance(join);
      if(middle<=0)return Math.min(waterTime,last+(join-last)*above/(above-middle));
      last=join;above=middle;
    }
    const below=clearance(t);
    if(below<=0)return Math.min(waterTime,last+(t-last)*above/(above-below));
    last=t;above=below;
  }
  return waterTime;
}
