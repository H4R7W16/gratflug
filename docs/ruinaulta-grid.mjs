import * as THREE from './vendor/three.module.js';
import {grid,detailGrid,heightAt,detailHeightAt,riverLine,photoBounds} from './geodata/ruinaulta-dem.mjs';

const clamp=THREE.MathUtils.clamp;
function extents(g){return [g.west,g.north-(g.rows-1)*g.step,g.west+(g.cols-1)*g.step,g.north];}
function breaks(cells,stride,...cuts){
  const values=new Set([0,cells,...cuts.filter(x=>Number.isInteger(x)&&x>0&&x<cells)]);
  for(let i=stride;i<cells;i+=stride)values.add(i);
  return [...values].sort((a,b)=>a-b);
}

// Summed-area lookup of the permanent full-resolution ribbon. The river doubles
// back at Conn; the course and the north-oriented raster do not share an axis.
function protectedCells(g,course){
  const stride=g.cols+1,sums=new Int32Array(stride*(g.rows+1));
  function protect(xLocal,d,radius){
    const {e,n}=course.geo.toLV95(xLocal,d);
    const x=(e-g.west)/g.step,y=(g.north-n)/g.step,r=radius/g.step;
    const left=Math.max(0,Math.floor(x-r)),right=Math.min(g.cols-1,Math.ceil(x+r));
    if(left>right)return;
    for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(g.rows-1,Math.ceil(y+r));j++){
      sums[(j+1)*stride+left+1]++;
      if(right+1<g.cols)sums[(j+1)*stride+right+2]--;
    }
  }
  for(let d=-60;d<=course.length+160;d+=4){
    const center=course.routeCenter(d),{inner,outer}=course.lineChoices(d);
    protect(center,d,24);
    if(Math.abs(inner-center)>8)protect(inner,d,14);
    if(Math.abs(outer-center)>8)protect(outer,d,14);
  }
  for(let j=1;j<=g.rows;j++){
    let weight=0,count=0;
    for(let i=1;i<=g.cols;i++){
      const idx=j*stride+i;weight+=sums[idx];if(weight>0)count++;
      sums[idx]=sums[idx-stride]+count;
    }
  }
  return (l,t,r,b)=>sums[(b+1)*stride+r+1]-sums[t*stride+r+1]-sums[(b+1)*stride+l]+sums[t*stride+l]>0;
}

function flowSampler(course){
  const cache=new Map(),points=riverLine.map(([e,n])=>course.geo.toLocal(e,n));
  return (x,d)=>{
    const ix=Math.floor(x/25),iy=Math.floor(d/25),key=ix+8192*iy;
    if(cache.has(key))return cache.get(key);
    const cx=(ix+.5)*25,cd=(iy+.5)*25;
    let best=Infinity,angle=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dd=b.d-a.d;
      const dist2=dx*dx+dd*dd;if(dist2<.01)continue;
      const u=clamp(((cx-a.x)*dx+(cd-a.d)*dd)/dist2,0,1);
      const error=(a.x+u*dx-cx)**2+(a.d+u*dd-cd)**2;
      if(error<best){best=error;angle=Math.atan2(-dd,dx);}
    }
    const byte=Math.round(255*(angle/(2*Math.PI)+.5));cache.set(key,byte);return byte;
  };
}

// Full-resolution block edges are retained at every tile boundary or neighbouring
// detailed block, so a different neighbouring LOD never introduces a crack.
function tileIndices(x0,y0,w,h,protectedAt,parentWidth=w,vertexOffset=0){
  const id=(x,y)=>vertexOffset+y*parentWidth+x;
  const segments=[];
  for(const stride of [1,2,4,8]){
    const nx=Math.ceil((w-1)/stride),ny=Math.ceil((h-1)/stride);
    const detail=new Uint8Array(nx*ny),index=[];
    for(let by=0;by<ny;by++)for(let bx=0;bx<nx;bx++){
      const x=bx*stride,y=by*stride,xe=Math.min(w-1,x+stride),ye=Math.min(h-1,y+stride);
      detail[by*nx+bx]=stride===1||xe-x<2||ye-y<2||protectedAt(x0+x,y0+y,x0+xe,y0+ye)?1:0;
    }
    function square(x,y,xe,ye){index.push(id(x,y),id(x,ye),id(xe,ye),id(x,y),id(xe,ye),id(xe,y));}
    for(let by=0;by<ny;by++)for(let bx=0;bx<nx;bx++){
      const x=bx*stride,y=by*stride,xe=Math.min(w-1,x+stride),ye=Math.min(h-1,y+stride);
      if(detail[by*nx+bx]){
        for(let j=y;j<ye;j++)for(let i=x;i<xe;i++)square(i,j,i+1,j+1);
        continue;
      }
      const W=bx===0||detail[by*nx+bx-1],E=bx===nx-1||detail[by*nx+bx+1];
      const N=by===0||detail[(by-1)*nx+bx],S=by===ny-1||detail[(by+1)*nx+bx];
      if(!W&&!E&&!N&&!S){square(x,y,xe,ye);continue;}
      const rim=[id(x,y)];
      if(W)for(let j=y+1;j<ye;j++)rim.push(id(x,j));
      rim.push(id(x,ye));
      if(S)for(let i=x+1;i<xe;i++)rim.push(id(i,ye));
      rim.push(id(xe,ye));
      if(E)for(let j=ye-1;j>y;j--)rim.push(id(xe,j));
      rim.push(id(xe,y));
      if(N)for(let i=xe-1;i>x;i--)rim.push(id(i,y));
      const middle=id((x+xe)>>1,(y+ye)>>1);
      for(let i=0;i<rim.length;i++)index.push(middle,rim[i],rim[(i+1)%rim.length]);
    }
    segments.push(new Uint16Array(index));
  }
  const data=new Uint16Array(segments.reduce((a,s)=>a+s.length,0));let offset=0;
  const levels=segments.map(idx=>{const start=offset;data.set(idx,offset);offset+=idx.length;return {start,count:idx.length};});
  return {data,levels};
}

export function addRhineTerrain(root,material,course){
  const tiles=[],flow=flowSampler(course), [W,S,E,N]=photoBounds;
  const fine=extents(detailGrid);
  for(const [g,sample,stride] of [[grid,heightAt,144],[detailGrid,detailHeightAt,144]]){
    const hole=g===grid?[(fine[0]-g.west)/g.step,(g.north-fine[3])/g.step,(fine[2]-g.west)/g.step,(g.north-fine[1])/g.step]:null;
    const X=breaks(g.cols-1,stride,...(hole?[hole[0],hole[2]]:[])),Y=breaks(g.rows-1,stride,...(hole?[hole[1],hole[3]]:[]));
    const protect=protectedCells(g,course);
    const origin=course.geo.toLocal(g.west,g.north),east=course.geo.toLocal(g.west+g.step,g.north),south=course.geo.toLocal(g.west,g.north-g.step);
    const ex=east.x-origin.x,ed=east.d-origin.d,sx=south.x-origin.x,sd=south.d-origin.d;
    for(let iy=0;iy<Y.length-1;iy++)for(let ix=0;ix<X.length-1;ix++){
      const c0=X[ix],c1=X[ix+1],r0=Y[iy],r1=Y[iy+1],w=c1-c0+1,h=r1-r0+1;
      if(hole&&c0>=hole[0]&&r0>=hole[1]&&c1<=hole[2]&&r1<=hole[3])continue;
      const pos=new Float32Array(w*h*3),uv=new Float32Array(w*h*2),normal=new Uint8Array(w*h*4);
      let i=0;
      for(let row=r0;row<=r1;row++)for(let col=c0;col<=c1;col++,i++){
        const x=origin.x+col*ex+row*sx,d=origin.d+col*ed+row*sd;
        pos[3*i]=x;pos[3*i+1]=sample(col,row);pos[3*i+2]=-d;
        uv[2*i]=(g.west+col*g.step-W)/(E-W);uv[2*i+1]=(g.north-row*g.step-S)/(N-S);
        const cw=Math.max(0,col-1),ce=Math.min(g.cols-1,col+1),rn=Math.max(0,row-1),rs=Math.min(g.rows-1,row+1);
        const de=(sample(ce,row)-sample(cw,row))/((ce-cw)*g.step),dn=(sample(col,rn)-sample(col,rs))/((rs-rn)*g.step);
        const up=1/Math.hypot(1,de,dn);
        normal[4*i]=Math.round(up*255);
        // Signed normal components in local x,z, not LV95 east and north.
        normal[4*i+1]=Math.round(127.5*(1+(-de*ex+dn*sx)/g.step*up));
        normal[4*i+2]=Math.round(127.5*(1+(de*ed-dn*sd)/g.step*up));
        normal[4*i+3]=g===detailGrid?flow(x,d):128;
      }
      // Each large draw tile contains smaller, independently selected index
      // patches. LOD transitions update one compact index buffer per changed
      // tile, so switching detail never creates another draw call.
      const geom=new THREE.BufferGeometry(),patches=[];
      const rows=breaks(h-1,48),cols=breaks(w-1,48);
      for(let j=0;j<rows.length-1;j++)for(let k=0;k<cols.length-1;k++){
        const l=cols[k],t=rows[j],r=cols[k+1],b=rows[j+1];
        const {data,levels}=tileIndices(c0+l,r0+t,r-l+1,b-t+1,protect,w,t*w+l);
        patches.push({indices:levels.map(m=>data.subarray(m.start,m.start+m.count)),last:-1,
          west:g.west+(c0+l)*g.step,east:g.west+(c0+r)*g.step,
          north:g.north-(r0+t)*g.step,south:g.north-(r0+b)*g.step});
      }
      geom.setAttribute('position',new THREE.BufferAttribute(pos,3));
      geom.setAttribute('uv',new THREE.BufferAttribute(uv,2));geom.setAttribute('rhineProfile',new THREE.BufferAttribute(normal,4,true));
      geom.setIndex(new THREE.BufferAttribute(new Uint16Array(6*(w-1)*(h-1)),1).setUsage(THREE.DynamicDrawUsage));geom.computeBoundingSphere();
      const tile=new THREE.Mesh(geom,material);tile.name='Ruinaulta · swissALTI3D '+g.step+' m';root.add(tile);
      tiles.push({geom,patches});
    }
  }
  return f=>{
    const {e,n}=course.geo.toLV95(f.x,f.d);
    for(const tile of tiles){
      let changed=false;
      for(const p of tile.patches){
        const a=Math.max(p.west-e,0,e-p.east),b=Math.max(p.south-n,0,n-p.north),dd=a*a+b*b;
        const k=dd<99**2?0:dd<205**2?1:dd<450**2?2:3;
        if(k!==p.last){p.last=k;changed=true;}
      }
      if(!changed)continue;
      const index=tile.geom.index;
      let used=0;
      for(const p of tile.patches){const a=p.indices[p.last];index.array.set(a,used);used+=a.length;}
      index.clearUpdateRanges();index.addUpdateRange(0,used);index.needsUpdate=true;
      tile.geom.setDrawRange(0,used);
    }
  };
}
