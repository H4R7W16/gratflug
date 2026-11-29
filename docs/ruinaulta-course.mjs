import {courseHeading} from './course-text.mjs';
import {detailGrid,elevation,riverLine} from './geodata/ruinaulta-dem.mjs';
import {rhineBridge} from './geodata/ruinaulta-bridge.mjs';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
const originE=2743300, originN=1185820;
const azimuth=100*Math.PI/180, east=Math.sin(azimuth), north=Math.cos(azimuth);
function toLocal(e,n){
  const de=e-originE,dn=n-originN;
  return {x:north*de-east*dn,d:east*de+north*dn};
}
function toLV95(x,d){return {e:originE+north*x+east*d,n:originN-east*x+north*d};}
function terrainHeight(x,d){return elevation(originE+north*x+east*d,originN-east*x+north*d);}

function indexAt(keys,n){
  let lo=0,hi=keys.length-1;
  while(hi-lo>1){const i=(lo+hi)>>1;if(keys[i]>n)hi=i;else lo=i;}
  return lo;
}
function valueAt(keys,values,n){
  const i=indexAt(keys,n),t=clamp((n-keys[i])/(keys[i+1]-keys[i]),0,1);
  return values[i]+(values[i+1]-values[i])*t;
}
function accumulate(points){
  const out=[0];
  for(let i=1;i<points.length;i++)out.push(out[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  return out;
}
const riverStation=accumulate(riverLine);
const riverEast=riverLine.map(p=>p[0]),riverNorth=riverLine.map(p=>p[1]);
function riverPoint(s){return [valueAt(riverStation,riverEast,s),valueAt(riverStation,riverNorth,s)];}
function riverD(s){return toLocal(...riverPoint(s)).d;}

// The virtual launch crosses the descending forest shoulder before picking up
// the surveyed Vorderrhein. The river then swings south below Conn and back east.
const waypoints=[[2743210,1185840],[originE,originN],[2743380,1185802],[2743452,1185804],
  [2743500,1185828],[2743536,1185870],riverPoint(3395),
  ...riverLine.filter((p,i)=>riverStation[i]>3395 && riverStation[i]<5330),riverPoint(5330)];
const waypointStations=accumulate(waypoints);
const wx=waypoints.map(p=>toLocal(...p).x),wd=waypoints.map(p=>toLocal(...p).d);
function smoothed(values,s){
  let total=0,weights=0;
  for(let k=-6;k<=6;k++){
    const weight=1+Math.cos(k*Math.PI/7);
    total+=weight*valueAt(waypointStations,values,s+k*4);weights+=weight;
  }
  return total/weights;
}
const sd=[],sx=[];
for(let s=0;s<=waypointStations.at(-1);s+=2){
  sd.push(smoothed(wd,s));sx.push(smoothed(wx,s));
}
const length=riverD(4830), first=-54, step=2;
const count=Math.floor((sd.at(-1)-first)/step)+1;
const stations=f=>Float64Array.from({length:count},(_,i)=>f(first+i*step,i));
function sample(table,d){
  const p=clamp((d-first)/step,0,count-1),i=Math.floor(p);
  return table[i]+(table[Math.min(i+1,count-1)]-table[i])*(p-i);
}
const line=stations(d=>valueAt(sd,sx,d));
const routeCenter=d=>sample(line,d);
const arc=stations(()=>0);
for(let i=1;i<count;i++)arc[i]=arc[i-1]+Math.hypot(step,line[i]-line[i-1]);
const startArc=sample(arc,0);
const chainage=d=>sample(arc,d)-startArc;
const distanceAlong=d=>chainage(clamp(d,0,length));
function progressAt(x,d){
  // A bank line can be 25 m off the centre in a nearly transverse bend.
  // Project onto the physical polyline, not just the rotated forward axis.
  let closest=Infinity,projected=d;
  const from=Math.max(0,Math.floor((d-first-96)/step)),to=Math.min(count-2,Math.ceil((d-first+96)/step));
  for(let i=from;i<=to;i++){
    const d0=first+i*step,dx=line[i+1]-line[i];
    const t=clamp(((x-line[i])*dx+(d-d0)*step)/(dx*dx+step*step),0,1);
    const dist=(line[i]+dx*t-x)**2+(d0+step*t-d)**2;
    if(dist<closest){closest=dist;projected=d0+step*t;}
  }
  return distanceAlong(projected);
}
function heading(d){return Math.atan2(routeCenter(d+3)-routeCenter(d-3),6);}
const curvature=stations(d=>(heading(d+4)-heading(d-4))/Math.max(1,chainage(d+4)-chainage(d-4)));

const west=toLocal(...rhineBridge.west), end=toLocal(...rhineBridge.east);
const bx=end.x-west.x,bd=end.d-west.d, bridgeLength=Math.hypot(bx,bd),ux=bx/bridgeLength,ud=bd/bridgeLength;
const bridgeD=(west.d+end.d)/2,bridgeArc=chainage(bridgeD);
const courseArc=distanceAlong(length);
const floor=stations((d,i)=>terrainHeight(line[i],d));
const altitude=floor.slice();
for(let i=0;i<count;i++){
  const s=arc[i]-startArc,d=first+i*step;
  const low=10.5+1.2*Math.cos(s/154)+19*(1-smooth(s/278))+7.5*smooth((s-courseArc+145)/145);
  const crown=Math.max(rhineBridge.deckWest,rhineBridge.deckEast)+rhineBridge.topOffset;
  altitude[i]=Math.max(floor[i]+low,crown+13.5-.21*Math.max(0,Math.abs(s-bridgeArc)-27));
}
for(let i=1;i<count;i++)altitude[i]=Math.max(altitude[i],altitude[i-1]-.34*(arc[i]-arc[i-1]));
for(let i=count-2;i>=0;i--)altitude[i]=Math.max(altitude[i],altitude[i+1]-.34*(arc[i+1]-arc[i]));
const routeAltitude=d=>sample(altitude,d);

const splitZones=[
  {name:'Conn',start:riverD(3430),end:riverD(3900),inside:1,inner:24,outer:16.5},
  {name:'Gegenbogen',start:riverD(4140),end:riverD(4495),inside:-1,inner:24,outer:16},
];
function separation(z,d){
  const s=chainage(d),lo=chainage(z.start),hi=chainage(z.end);
  return smooth((s-lo)/94)*smooth((hi-s)/84);
}
// Cross-sections are normal to the local flight direction. Keep each offset
// line as a separate x(d) table so bank choices and map pins stay in real metres.
function crossSection(d,lateral){
  const yaw=heading(d);
  return {x:routeCenter(d)+lateral*Math.cos(yaw),d:d-lateral*Math.sin(yaw),heading:yaw};
}
function lanePoint(d,outer){
  for(const z of splitZones){
    if(d<z.start || d>z.end)continue;
    const offset=z.inside*(outer?-z.outer:z.inner)*separation(z,d);
    return crossSection(d,offset);
  }
  return crossSection(d,0);
}
const lanes=[false,true].map(outer=>{
  const depth=[],xs=[];
  for(let i=0;i<count;i++){
    const p=lanePoint(first+i*step,outer);
    if(depth.length && p.d<=depth.at(-1))throw Error('Ruinaulta lane projection folds');
    depth.push(p.d);xs.push(p.x);
  }
  return d=>valueAt(depth,xs,d);
});
function lineChoices(d){return {inner:lanes[0](d),outer:lanes[1](d)};}
function ring(d,p,r,y=0){
  let cy=routeAltitude(p.d)+y;
  // Check the visible hoop, including its illuminated rim.
  for(let i=0;i<=48;i++){
    const a=i*Math.PI/24,side=(r*1.18)*Math.cos(a);
    const floor=terrainHeight(p.x+side*Math.cos(p.heading),p.d-side*Math.sin(p.heading));
    cy=Math.max(cy,floor+2.2-(r*1.18)*Math.sin(a));
  }
  return {x:p.x,d:p.d,heading:p.heading,radius:r,y:cy,station:distanceAlong(d)};
}
function splitGate(station){
  const d=riverD(station), inner=ring(d,lanePoint(d,false),6),outer=ring(d,lanePoint(d,true),5.6);
  inner.alternates=[outer];
  return inner;
}
function gate(d,offset=0,r=7.2){return ring(d,crossSection(d,offset),r);}
const gates=[gate(76,-3,9),gate(158,3,8),gate(riverD(3410),0,7.8),
  splitGate(3600),splitGate(3675),splitGate(3800),gate(riverD(3940)),gate(riverD(4082),0,7.3),
  splitGate(4250),splitGate(4360),gate(riverD(4515),-4),gate(riverD(4655),4),gate(riverD(4770),0,8)];

function canopyApproach(x,d){
  const ahead=d+20, yaw=heading(ahead), push=smooth((chainage(ahead)-courseArc+6)/70);
  const target=routeCenter(ahead)+35*push/Math.max(.4,Math.cos(yaw));
  return Math.atan2(target-x,20);
}
const corridor={
  steering:.62,centering:.24,curvature:d=>sample(curvature,d),
  speedLimit:d=>clamp(Math.sqrt(17/Math.max(.002,Math.abs(sample(curvature,d+12)))),25,42),
  extreme:{trim:41,brake:19,tuck:20,follow:.65,alignment:1.05,centering:.14,pinch:()=>0},
};

// In a rotated world the physical DEM creases still follow Swiss eastings,
// northings and the NW–SE diagonal. Test every crossed linear patch.
function gridTime(pos,move,origin){
  if(!move)return Infinity;
  const k=(pos-origin)/detailGrid.step;
  return ((move>0?Math.floor(k)+1:Math.ceil(k)-1)-k)*detailGrid.step/move;
}
function sweptGroundTime(x0,y0,d0,x1,y1,d1,padding,endClearance){
  const a=toLV95(x0,d0),b=toLV95(x1,d1);
  const dx=b.e-a.e,dn=b.n-a.n,dy=y1-y0,step=detailGrid.step;
  let te=gridTime(a.e,dx,detailGrid.west),tn=gridTime(a.n,dn,detailGrid.north);
  let ts=gridTime(a.e+a.n,dx+dn,detailGrid.west+detailGrid.north);
  let from=0,above=y0-elevation(a.e,a.n)-padding;
  if(above<=0)return 0;
  for(;;){
    const t=Math.min(1,te,tn,ts);
    const next=t===1?endClearance-padding:y0+t*dy-elevation(a.e+t*dx,a.n+t*dn)-padding;
    if(next<=0)return from+(t-from)*above/(above-next);
    if(t===1)return Infinity;
    if(te===t)te+=step/Math.abs(dx);
    if(tn===t)tn+=step/Math.abs(dn);
    if(ts===t)ts+=step/Math.abs(dx+dn);
    from=t;above=next;
  }
}
const bridgeGrade=(rhineBridge.deckEast-rhineBridge.deckWest)/bridgeLength;
const bridgeRadius=Math.hypot(bridgeLength,rhineBridge.width)/2;
const trussStart=(bridgeLength-rhineBridge.trussSpan)/2;
function toBridge(x,y,d){
  const along=(x-west.x)*ux+(d-west.d)*ud;
  return [along,y-rhineBridge.deckWest-along*bridgeGrade,(x-west.x)*ud-(d-west.d)*ux];
}
// Separate the complete deck and the shorter through-truss. Beneath the span
// and beyond the abutments the river stays physically open.
const prisms=[
  {lo:[0,rhineBridge.lowerOffset,-rhineBridge.width/2],hi:[bridgeLength,.12,rhineBridge.width/2]},
  {lo:[trussStart,0,-rhineBridge.trussWidth/2],hi:[bridgeLength-trussStart,rhineBridge.topOffset,rhineBridge.trussWidth/2]},
];
// Project onto the two sloped collision prisms in bridge coordinates.
function nearestBridgePoint(x,y,d,range){
  if(Math.abs(x-(west.x+end.x)/2)>bridgeRadius+range || Math.abs(d-bridgeD)>bridgeRadius+range)return null;
  const [along,,across]=toBridge(x,y,d), vertical=y-rhineBridge.deckWest;
  const limit=(value,min,max)=>Math.max(min,Math.min(max,value));
  let best=range*range,result=null;
  for(const {lo,hi} of prisms){
    let s=limit(along,lo[0],hi[0]);
    const level=limit(vertical-bridgeGrade*s,lo[1],hi[1]);
    s=limit((along+bridgeGrade*(vertical-level))/(1+bridgeGrade*bridgeGrade),lo[0],hi[0]);
    const h=bridgeGrade*s+limit(vertical-bridgeGrade*s,lo[1],hi[1]);
    const v=limit(across,lo[2],hi[2]);
    const squared=(s-along)**2+(h-vertical)**2+(v-across)**2;
    if(squared<best){
      best=squared;
      result={x:west.x+s*ux+v*ud,d:west.d+s*ud-v*ux,y:rhineBridge.deckWest+h};
    }
  }
  return result;
}
function obstacleAt(x,y,d,padding=0){
  if(Math.abs(x-(west.x+end.x)/2)>bridgeRadius+padding || Math.abs(d-bridgeD)>bridgeRadius+padding)return false;
  const p=toBridge(x,y,d);
  return prisms.some(box=>box.lo.every((min,k)=>p[k]>=min-padding && p[k]<=box.hi[k]+padding));
}
function obstacleContact(x0,y0,d0,x1,y1,d1){
  const pad=.55, middleX=(west.x+end.x)/2;
  if(Math.min(x0,x1)>middleX+bridgeRadius+pad || Math.max(x0,x1)<middleX-bridgeRadius-pad ||
     Math.min(d0,d1)>bridgeD+bridgeRadius+pad || Math.max(d0,d1)<bridgeD-bridgeRadius-pad)return null;
  const a=toBridge(x0,y0,d0),b=toBridge(x1,y1,d1);
  let earliest=null;
  for(const box of prisms){
    let enter=0,exit=1,axis=1,sign=1;
    for(let k=0;k<3;k++){
      const v=b[k]-a[k], lo=box.lo[k]-pad,hi=box.hi[k]+pad;
      if(Math.abs(v)<1e-9){if(a[k]<lo || a[k]>hi){exit=-1;break;}continue;}
      const one=(lo-a[k])/v,two=(hi-a[k])/v,first=Math.min(one,two);
      if(first>enter){enter=first;axis=k;sign=-Math.sign(v);}
      exit=Math.min(exit,Math.max(one,two));
    }
    if(enter>exit || (earliest && enter>=earliest.time))continue;
    const nx=axis===0?ux:axis===1?-bridgeGrade*ux:ud;
    const nd=axis===0?ud:axis===1?-bridgeGrade*ud:-ux;
    const norm=Math.hypot(nx,nd,axis===1?1:0);
    earliest={time:enter,nx:sign*nx/norm,ny:axis===1?sign/norm:0,nd:sign*nd/norm};
  }
  return earliest;
}
export const ruinaultaCourse={
  ...courseHeading('ruinaulta'),
  length,routeCenter,routeAltitude,terrainHeight,gates,arches:[],corridor,distanceAlong,canopyApproach,
  splitZones,lineChoices,progressAt,finishSize:{width:23,height:9},sweptGroundTime,obstacleAt,obstacleContact,nearestBridgePoint,
  geo:{toLocal,toLV95,planLength:courseArc,azimuth},
};
