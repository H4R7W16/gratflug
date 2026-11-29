import * as THREE from './vendor/three.module.js';
import {horizonGrid,horizonHeight} from './geodata/berner-fernrelief.mjs';

export const terrainBounds=g=>({west:g.west,east:g.west+(g.cols-1)*g.step,
  north:g.north,south:g.north-(g.rows-1)*g.step});
export const horizonBounds=terrainBounds(horizonGrid);
const far=horizonBounds;

const batch=()=>({xyz:[],uv:[],tone:[],index:[]});
function writer(course,rect){
  const width=rect.east-rect.west,height=rect.north-rect.south;
  return (data,e,n,y,de,dn)=>{
    const {x,d}=course.geo.toLocal(e,n);
    data.xyz.push(x,y,-d);
    data.uv.push((e-rect.west)/width,(n-rect.south)/height);
    const facing=(.58+.52*de+.39*dn)/Math.hypot(1,de,dn);
    const tint=Math.max(0,Math.min(255,Math.round(244+13*facing)));
    data.tone.push(tint,tint,tint);
  };
}
function mesh(data,material,name){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.xyz,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));
  geometry.setAttribute('color',new THREE.Uint8BufferAttribute(data.tone,3,true));
  geometry.setIndex(data.index);
  geometry.computeBoundingSphere();
  const object=new THREE.Mesh(geometry,material);
  object.name=name;
  return object;
}

function gridAxis(min,max,step,extra=[]) {
  const values=[...extra];
  for (let v=min;v<=max;v+=step) values.push(v);
  return [...new Set(values)].sort((a,b)=>a-b);
}

function horizonAt(e,n) {
  const x=THREE.MathUtils.clamp((e-far.west)/horizonGrid.step,0,horizonGrid.cols-1);
  const y=THREE.MathUtils.clamp((far.north-n)/horizonGrid.step,0,horizonGrid.rows-1);
  const ix=Math.min(Math.floor(x),horizonGrid.cols-2), iy=Math.min(Math.floor(y),horizonGrid.rows-2);
  const u=x-ix,v=y-iy;
  return (1-v)*((1-u)*horizonHeight(ix,iy)+u*horizonHeight(ix+1,iy))
       + v*((1-u)*horizonHeight(ix,iy+1)+u*horizonHeight(ix+1,iy+1));
}

function farTiles(root,course,material,seam) {
  const vertex=writer(course,far),h=horizonGrid.step;
  const east=gridAxis(far.west,far.east,h,[seam.west,seam.east]);
  const north=gridAxis(far.south,far.north,h,[seam.south,seam.north]);
  const stride=44;
  for(let r0=0;r0<north.length-1;r0+=stride) for(let c0=0;c0<east.length-1;c0+=stride){
    const data=batch(),r1=Math.min(north.length-1,r0+stride),c1=Math.min(east.length-1,c0+stride),w=c1-c0+1;
    for(let row=r0;row<=r1;row++) for(let col=c0;col<=c1;col++){
      const e=east[col],n=north[row];
      vertex(data,e,n,horizonAt(e,n),(horizonAt(e+h,n)-horizonAt(e-h,n))/(2*h),(horizonAt(e,n+h)-horizonAt(e,n-h))/(2*h));
      if(col===c1||row===r1) continue;
      if(e>=seam.west && e<seam.east && n>=seam.south && n<seam.north)continue;
      const sw=(row-r0)*w+col-c0,se=sw+1,nw=sw+w,ne=nw+1;
      data.index.push(sw,se,nw,nw,se,ne);
    }
    if(data.index.length)root.add(mesh(data,material,'DHM25 · Ferngelände'));
  }
  return {east,north};
}

// Bridge fine and coarse edges using their actual vertex positions. Unequal
// spacing is stitched explicitly, so the plateau never has a floating edge.
function joinFields(course,axes,material,seam,field,sample) {
  const near=terrainBounds(field);
  const data=batch(),vertex=writer(course,far), geo=[];
  function point(e,n,y) {
    geo.push([e,n]);vertex(data,e,n,y,0,0);return geo.length-1;
  }
  function triangle(a,b,c) {
    const [ax,ay]=geo[a],[bx,by]=geo[b],[cx,cy]=geo[c];
    if((bx-ax)*(cy-ay)-(by-ay)*(cx-ax)>0)data.index.push(a,b,c);
    else data.index.push(a,c,b);
  }
  for(const side of ['north','south','east','west']){
    const horizontal=side==='north'||side==='south';
    const outerAxis=(horizontal?axes.east:axes.north).filter(v=>v>=(horizontal?seam.west:seam.south)&&v<=(horizontal?seam.east:seam.north));
    const outer=outerAxis.map(v=>{
      const e=horizontal?v:seam[side],n=horizontal?seam[side]:v;
      return point(e,n,horizonAt(e,n));
    });
    const count=horizontal?field.cols:field.rows, inner=[];
    for(let i=0;i<count;i++){
      const col=horizontal?i:(side==='east'?field.cols-1:0);
      const row=horizontal?(side==='north'?0:field.rows-1):field.rows-1-i;
      inner.push(point(near.west+col*field.step,near.north-row*field.step,sample(col,row)));
    }
    const first=outerAxis[0],span=outerAxis.at(-1)-first;
    let i=0,j=0;
    while(i<inner.length-1 || j<outer.length-1) {
      if(i<inner.length-1 && (j===outer.length-1||(i+1)/(inner.length-1)<=(outerAxis[j+1]-first)/span)) {
        triangle(inner[i],outer[j],inner[i+1]);i++;
      }else {triangle(inner[i],outer[j],outer[j+1]);j++;}
    }
  }
  return mesh(data,material,'Übergang · swissALTI3D / DHM25');
}

export function addSwissHorizon(root,course,material,field,sample){
  const near=terrainBounds(field),width=240;
  const seam={west:near.west-width,east:near.east+width,north:near.north+width,south:near.south-width};
  const axes=farTiles(root,course,material,seam);
  root.add(joinFields(course,axes,material,seam,field,sample));
}
