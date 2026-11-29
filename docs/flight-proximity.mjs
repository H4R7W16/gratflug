import {groundAt,inPolygon} from './flight.mjs';
import {Triangle,Vector3} from './vendor/three.module.js';

const reach=18;
const spokes=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
const rings=[3,7,12,reach];
const bounded=t=>Math.max(0,Math.min(1,t));

const probe=new Vector3(),nearest=new Vector3(),triangle=new Triangle();

function nearestMeshPoint(solids,x,y,d,range){
  probe.set(x,y,d);
  let best=range*range,point=null;
  for(const {vertices,faces} of solids){
    for(const face of faces){
      triangle.a.fromArray(vertices[face[0]]);
      for(let i=2;i<face.length;i++){
        triangle.b.fromArray(vertices[face[i-1]]);
        triangle.c.fromArray(vertices[face[i]]);
        triangle.closestPointToPoint(probe,nearest);
        const squared=nearest.distanceToSquared(probe);
        if(squared<best){
          best=squared;
          point={x:nearest.x,y:nearest.y,d:nearest.z};
        }
      }
    }
  }
  return point;
}

// All distances are metres in course coordinates. Test terrain cross-sections,
// so a cliff beside the suit can be closer than the ground directly below it.
export function sampleFlightProximity(f){
  if(f.phase!=='flying')return null;
  const {course,x,y,d}=f;
  const floor=groundAt(course,x,d),rightX=Math.cos(f.heading),rightD=-Math.sin(f.heading);
  let distance=reach,side=0,kind=null;
  function consider(gap,dx,dd,surface){
    if(gap>=distance)return;
    const lateral=dx*rightX+dd*rightD;
    distance=gap;
    side=surface==='ground'||Math.abs(lateral)<Math.max(.4,.3*gap)?0:Math.sign(lateral);
    kind=surface;
  }
  consider(Math.max(0,y-floor),0,0,'ground');
  for(const [ux,ud] of spokes){
    let start=0,height=floor-y;
    for(const end of rings){
      if(start>=distance)break;
      const next=groundAt(course,x+ux*end,d+ud*end)-y;
      const span=end-start,rise=next-height;
      const t=bounded(-(start*span+height*rise)/(span*span+rise*rise));
      const along=start+t*span;
      consider(Math.hypot(along,height+t*rise),ux*along,ud*along,rise>span?'wall':'ground');
      start=end;height=next;
    }
  }
  for(const arch of course.arches||[]){
    const dd=Math.sign(arch.d-d)*Math.max(0,Math.abs(arch.d-d)-arch.depth/2);
    if(Math.abs(dd)>=distance)continue;
    if(inPolygon(arch.outline,x,y)){
      consider(Math.abs(dd),0,dd,'obstacle');continue;
    }
    for(let i=0,j=arch.outline.length-1;i<arch.outline.length;j=i++){
      const a=arch.outline[j],b=arch.outline[i],dx=b.x-a.x,dy=b.y-a.y;
      const t=bounded(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1));
      const ex=a.x+t*dx-x,ey=a.y+t*dy-y;
      consider(Math.hypot(ex,ey,dd),ex,dd,'obstacle');
    }
  }
  const bridge=course.nearbyBridgeSolids
    ? nearestMeshPoint(course.nearbyBridgeSolids(x,y,d,distance),x,y,d,distance)
    : course.nearestBridgePoint?.(x,y,d,distance);
  if(bridge)consider(Math.hypot(bridge.x-x,bridge.y-y,bridge.d-d),bridge.x-x,bridge.d-d,'obstacle');
  return kind?{kind,distance,side}:null;
}
