import {east,north,heightBase64,river} from './big-bend-grid.mjs';

const bytes=Uint8Array.from(atob(heightBase64),c=>c.charCodeAt(0));
const heights=new DataView(bytes.buffer);
export const grid={east,north,cols:east.length,rows:north.length};
export const vertexHeight=i=>1310+heights.getUint16(i*2,true)*.02;
export const freeBounds=[20,20,1510,1810];
export const toLocal=(e,n)=>({x:e-326620,d:n-4125990});
export const toUTM=(x,d)=>({e:x+326620,n:d+4125990});

function interval(axis,value){
  let low=0,high=axis.length-1;
  while(high-low>1){
    const mid=(low+high)>>1;
    if(axis[mid]<=value)low=mid;
    else high=mid;
  }
  return low;
}

function fraction(axis,index,value){
  return Math.min(1,Math.max(0,(value-axis[index])/(axis[index+1]-axis[index])));
}

export function terrainHeight(x,d){
  const c=interval(east,x),r=interval(north,d);
  const u=fraction(east,c,x),v=fraction(north,r,d);
  const a=r*grid.cols+c,b=a+1,s=a+grid.cols,z=s+1;
  if(u+v<=1){
    const h=vertexHeight(a);
    return h+(vertexHeight(b)-h)*u+(vertexHeight(s)-h)*v;
  }
  const h=vertexHeight(z);
  return h+(vertexHeight(s)-h)*(1-u)+(vertexHeight(b)-h)*(1-v);
}

export function waterAt(x,d){
  let inside=false;
  for(let i=0,j=river.length-1;i<river.length;j=i++){
    const [x0,d0]=river[j],[x1,d1]=river[i];
    if((d0>d)!==(d1>d) && x<x0+(x1-x0)*(d-d0)/(d1-d0))inside=!inside;
  }
  return inside;
}

function axisCrossings(axis,start,end,times){
  if(start===end)return;
  const low=Math.min(start,end),high=Math.max(start,end);
  for(let i=interval(axis,low)+1;i<axis.length && axis[i]<high;i++){
    times.push((axis[i]-start)/(end-start));
  }
}

export function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding){
  const dx=x1-x0,dd=d1-d0,dy=y1-y0;
  const clearance=t=>y0+dy*t-padding-terrainHeight(x0+dx*t,d0+dd*t);
  let above=clearance(0),last=0;
  if(above<=0)return 0;
  const times=[1];
  axisCrossings(east,x0,x1,times);
  axisCrossings(north,d0,d1,times);
  times.sort((a,b)=>a-b);
  for(const t of times){
    if(t===last)continue;
    const mid=(last+t)*.5;
    const c=interval(east,x0+dx*mid),r=interval(north,d0+dd*mid);
    const diagonal=t=>(x0+dx*t-east[c])/(east[c+1]-east[c])+
      (d0+dd*t-north[r])/(north[r+1]-north[r])-1;
    const a=diagonal(last),b=diagonal(t);
    if(a*b<0){
      const join=last+(t-last)*a/(a-b),middle=clearance(join);
      if(middle<=0)return last+(join-last)*above/(above-middle);
      last=join;above=middle;
    }
    const below=clearance(t);
    if(below<=0)return last+(t-last)*above/(above-below);
    last=t;above=below;
  }
  return Infinity;
}
