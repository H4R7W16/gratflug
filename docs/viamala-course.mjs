import {courseHeading} from './course-text.mjs';
import {detailGrid, elevation, riverLine} from './geodata/viamala-dem.mjs';

// LV95 metres. We fly north down the Hinterrhein. d is the northing offset,
// x the easting offset, and y is elevation in LN02 (no vertical exaggeration).
const originE=2753940, originN=1169360;
const length=1640, step=2, first=-80, last=length+205;
// All stations sampled at even northings, including the parachute approach.
const count=Math.floor((last-first)/step)+1;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function smooth(x){const t=clamp(x,0,1);return t*t*(3-2*t);}
function toLocal(e,n){return {x:e-originE,d:n-originN};}
function toLV95(x,d){return {e:originE+x,n:originN+d};}
function terrainHeight(x,d){return elevation(originE+x,originN+d);}

// The rendered height is affine on each terrain triangle. Its only creases
// are the easting, northing and NW–SE grid lines. Walk every such crossing
// of the actual flight segment so a narrow rock crest cannot be skipped.
function nextGridTime(start,delta,origin){
  if(!delta)return Infinity;
  const cell=(start-origin)/detailGrid.step;
  const next=delta>0 ? Math.floor(cell)+1 : Math.ceil(cell)-1;
  return (next-cell)*detailGrid.step/delta;
}
function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding,endClearance){
  const dx=x1-x0, dd=d1-d0, dy=y1-y0, step=detailGrid.step;
  const west=detailGrid.west-originE, north=detailGrid.north-originN;
  // The coarser outer grid aligns with the 2-m lattice as well.
  let east=nextGridTime(x0,dx,west), northward=nextGridTime(d0,dd,north);
  let diagonal=nextGridTime(x0+d0,dx+dd,west+north);
  let previous=0, above=y0-terrainHeight(x0,d0)-padding;
  if(above<=0)return 0;
  for(;;){
    const t=Math.min(east,northward,diagonal,1);
    const height=t===1 ? endClearance-padding :
      y0+t*dy-terrainHeight(x0+t*dx,d0+t*dd)-padding;
    if(height<=0)return previous+(t-previous)*above/(above-height);
    if(t===1)return Infinity;
    if(t===east)east+=step/Math.abs(dx);
    if(t===northward)northward+=step/Math.abs(dd);
    if(t===diagonal)diagonal+=step/Math.abs(dx+dd);
    previous=t;above=height;
  }
}

function sample(values,d){
  const at=clamp((d-first)/step,0,count-1), i=Math.floor(at);
  return values[i]+(values[Math.min(i+1,count-1)]-values[i])*(at-i);
}
function stations(fn){
  return Float64Array.from({length:count},(_,i)=>fn(first+i*step,i));
}
function blur(values,halfWindow){
  return stations((d,i)=>{
    let sum=0, weight=0;
    for(let j=-halfWindow;j<=halfWindow;j++){
      const w=.5+.5*Math.cos(j*Math.PI/(halfWindow+1));
      sum+=values[clamp(i+j,0,count-1)]*w;weight+=w;
    }
    return sum/weight;
  });
}

// The official river is a mapped watercourse axis. Where the DEM places that
// axis against a rock face, choose a nearby continuous strip of low terrain.
const mapped=stations(d=>{
  const n=originN+d;
  let lo=0,hi=riverLine.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(riverLine[mid][1]<n)lo=mid;else hi=mid;}
  const [e0,n0]=riverLine[lo],[e1,n1]=riverLine[hi];
  return e0+(e1-e0)*clamp((n-n0)/Math.max(.01,n1-n0),0,1)-originE;
});
const lows=stations((d,i)=>{
  const center=mapped[i], heights=[];
  let floor=Infinity;
  for(let dx=-16;dx<=16;dx++){
    const y=terrainHeight(center+dx,d);
    heights.push(y);floor=Math.min(floor,y);
  }
  let sum=0, weight=0;
  for(let dx=-16;dx<=16;dx++){
    const w=Math.exp(-(heights[dx+16]-floor)/2.2-dx*dx/150);
    sum+=(center+dx)*w;weight+=w;
  }
  return sum/weight;
});
const line=blur(lows,6);
const routeCenter=d=>sample(line,d);
const riverCenter=d=>sample(mapped,d);
const floor=stations((d,i)=>terrainHeight(line[i],d));

// A smoothed terrain envelope anticipates rock steps before the narrowest
// passages. This is an assisted game line; the river's gradient on its own
// would not sustain an unpowered wingsuit glide.
const envelope=floor.slice();
for(let i=1;i<count;i++)envelope[i]=Math.max(envelope[i],envelope[i-1]-.32*step);
for(let i=count-2;i>=0;i--)envelope[i]=Math.max(envelope[i],envelope[i+1]-.32*step);
const smoothFloor=blur(envelope,4);
const altitudes=stations((d,i)=>{
  const clearance=9.4+2.2*Math.cos(d/97)+11*(1-smooth(d/145))+10*smooth((d-length+150)/145);
  return Math.max(floor[i]+6.8,smoothFloor[i]+clearance);
});
const routeAltitude=d=>sample(altitudes,d);
const distance=stations(()=>0);
for(let i=1;i<count;i++)distance[i]=distance[i-1]+Math.hypot(step,line[i]-line[i-1]);
const atStart=sample(distance,0);
const distanceAlong=d=>sample(distance,clamp(d,0,length))-atStart;
const heading=d=>Math.atan2(routeCenter(d+5)-routeCenter(d-5),10);
const curvature=stations(d=>(heading(d+6)-heading(d-6))/Math.max(1,sample(distance,d+6)-sample(distance,d-6)));
const cornering=stations((d,i)=>{
  let tightest=.001;
  for(let j=-3;j<=16;j++)tightest=Math.max(tightest,Math.abs(curvature[clamp(i+j,0,count-1)]));
  return Math.sqrt(11/tightest);
});
// Extra damping only where both rock faces squeeze the reference line.
const pinches=blur(stations(d=>{
  const angle=heading(d), x=routeCenter(d), y=routeAltitude(d);
  let freeWidth=0;
  for(const side of [-1,1]){
    let reach=.5;
    while(reach<5 && y-terrainHeight(x+side*reach*Math.cos(angle),d-side*reach*Math.sin(angle))>1.4)reach+=.5;
    freeWidth+=reach;
  }
  return 1-smooth((freeWidth-3)/4);
}),4);
const corridor={
  steering:.44, centering:.50, curvature:d=>sample(curvature,d),
  speedLimit:d=>clamp(sample(cornering,d),14,36),
  // Remaining route assistance in Extreme. Heading is integrated in world space.
  extreme:{trim:40,brake:20,tuck:19,follow:.60,alignment:1.05,centering:.15,pinch:d=>sample(pinches,d),sweptGroundTime},
};

function buildGate(d,offset,vertical){
  const angle=heading(d),co=Math.cos(angle),si=Math.sin(angle);
  const ax=routeCenter(d),ay=routeAltitude(d)+vertical;
  // Both the outer ring and its interior must clear the sampled rock face.
  // Pull offset gates inward first; in the true narrows use a smaller ring.
  for(const r of [3.8,3.0,2.4]){
    for(let fraction=1;fraction>=-.001;fraction-=.125){
      const side=offset*fraction;
      const gate={d:d-side*si,x:ax+side*co,y:ay,radius:r,heading:angle};
      let available=true;
      for(let j=-10;j<=10;j++){
        const q=j/10, across=q*(r+1.1),under=ay-(r+1.1)*Math.sqrt(1-q*q);
        if(under-terrainHeight(gate.x+across*co,gate.d-across*si)<1.7){available=false;break;}
      }
      if(available)return gate;
    }
  }
  return null;
}
const gates=[
  [76,-8,0],[141,-8,-1],[218,6,1],[295,-4,2],
  [557,5,.5],[639,-7,1],[724,6,.5],[813,-7,1],
  [885,6,0],[978,-5,1],[1086,5,-.2],[1173,6,.7],[1272,-6,1],
  [1382,-3,.5],[1450,-8,1],[1568,9,-1],
].map(([d,side,y])=>{
  for(const shift of [0,-4,4,-8,8,-12,12,-16,16,-20,20]){
    const gate=buildGate(d+shift,side,y);
    if(gate)return gate;
  }
  throw Error('Am Viamala-Tor fehlt Freiraum: '+d);
});

function canopyApproach(x,d){
  const ahead=d+22;
  const bank=-7*smooth((ahead-length-8)/63);
  return Math.atan2(routeCenter(ahead)+bank-x,22);
}

export const viamalaCourse={
  ...courseHeading('viamala'),
  length,gates,routeCenter,routeAltitude,terrainHeight,riverCenter,distanceAlong,
  arches:[],corridor,canopyApproach,finishSize:{width:12,height:6},
  geo:{toLocal,toLV95,planLength:distanceAlong(length)},
};
