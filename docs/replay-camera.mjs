import {groundAt} from './flight.mjs';
import {placeChaseCamera} from './suit-view.mjs';
import {buildReplayShots} from './replay-director.mjs';
export {replayDirectorShot} from './replay-director.mjs';

const rad=Math.PI/180;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.d-b.d);
const headingTo=(a,b)=>Math.atan2(b.x-a.x,b.d-a.d);
const pitchTo=(a,b)=>Math.atan2(b.y-a.y,Math.max(.001,Math.hypot(b.x-a.x,b.d-a.d)));

export const DEFAULT_REPLAY_ORBIT=Object.freeze({yaw:32,elevation:16,radius:6});
export const REPLAY_ORBIT_LIMITS=Object.freeze({
  yaw:Object.freeze({min:-180,max:180}),
  elevation:Object.freeze({min:-20,max:75}),
  radius:Object.freeze({min:2,max:16}),
});
export function normalizeReplayOrbit(orbit){
  const finite=key=>Number.isFinite(orbit?.[key])?orbit[key]:DEFAULT_REPLAY_ORBIT[key];
  const yaw=finite('yaw')%360;
  return {yaw:yaw>180?yaw-360:yaw< -180?yaw+360:yaw,
    elevation:clamp(finite('elevation'),-20,75),radius:clamp(finite('radius'),2,16)};
}

const offset={set(x,y,z){this.x=x;this.y=y;this.z=z;}};
function subject(f){
  // Centre the deployed pilot and wing together at the end of the fly-by.
  return {x:f.x,y:f.y+.12+1.05*(f.canopy?.open??f.open??0),d:f.d};
}

// Use the gameplay camera's padded arch, bridge and terrain tests for a
// segment between two arbitrary world points. With zero yaw the boom's local
// X/Z offsets are east/-north. The observer is never attached to the pilot.
function sees(course,eye,p){
  const target=subject(p);
  // Some mapped gorges expose the exact intersections of a ray and every DEM
  // triangle. Where terrain is the only collider, this replaces hundreds of
  // sub-metre boom samples per distant sightline during the one-off search.
  const groundHit=course.corridor?.extreme?.sweptGroundTime;
  if(groundHit && !course.arches.length && !course.obstacleAt){
    const gap=eye.y-groundAt(course,eye.x,eye.d);
    if(Number.isFinite(groundHit(target.x,target.y,target.d,eye.x,eye.y,eye.d,.22,gap)))return false;
    for(const dx of [-.16,.16])for(const dd of [-.16,.16]){
      if(eye.y-groundAt(course,eye.x+dx,eye.d+dd)<.22)return false;
    }
    return true;
  }
  const side=eye.x-p.x,height=eye.y-target.y,back=p.d-eye.d;
  placeChaseCamera(offset,{...target,course},0,{side,height,distance:back});
  return Math.hypot(side-offset.x,height-offset.y,back-offset.z)<.025;
}
function sideWall(course,p,sign){
  const dx=sign*Math.cos(p.heading),dd=-sign*Math.sin(p.heading);
  for(const reach of [5,10,18,30]){
    const x=p.x+dx*reach,d=p.d+dd*reach;
    if(groundAt(course,x,d)>=p.y||course.obstacleAt?.(x,p.y,d,.22))return reach;
  }
  return 45;
}

function curveStand(course,points){
  const flying=points.filter(p=>p.phase==='flying');
  const path=flying.length?flying:points;
  const start=path[0].time,end=path.at(-1).time,mid=(start+end)/2;
  const stride=Math.max(1,Math.round(1/Math.max(.15,(end-start)/Math.max(1,path.length-1))));
  let bestIndex=0,bestScore=-Infinity,openSide=1;
  for(let i=0;i<path.length;i++){
    const p=path[i],before=path[Math.max(0,i-stride)],after=path[Math.min(path.length-1,i+stride)];
    const bend=Math.abs(wrap(after.heading-before.heading));
    const left=sideWall(course,p,-1),right=sideWall(course,p,1);
    const proximity=1-Math.min(left,right)/45;
    const interior=clamp(Math.min(p.time-start,end-p.time)/1.2,0,1);
    const ground=1-clamp((p.y-groundAt(course,p.x,p.d))/55,0,1);
    const centre=1-Math.abs(p.time-mid)/Math.max(1,end-start);
    const score=2.4*Math.min(bend,1.5)+.94*proximity+.25*ground+.8*interior+.15*centre;
    if(score>bestScore){bestScore=score;bestIndex=i;openSide=right<left?-1:1;}
  }

  const p=path[bestIndex],target=subject(p),sx=Math.cos(p.heading),sd=-Math.sin(p.heading);
  const neighbours=[-1,0,1].map(delta=>path[clamp(bestIndex+delta*stride,0,path.length-1)]);
  let stand=null,quality=-Infinity;
  for(const side of [openSide,-openSide])for(const lateral of [11,17,24]){
    const x=p.x+sx*side*lateral+2*Math.sin(p.heading),d=p.d+sd*side*lateral+2*Math.cos(p.heading);
    const floor=groundAt(course,x,d);
    // Prefer a nearby shelf at human eye height. Over open terrain a virtual
    // spectator at flight height keeps even a high air start readable.
    const y=Math.max(floor+1.95,target.y-5);
    const eye={x,y,d};
    if(!sees(course,eye,p))continue;
    const visible=neighbours.filter(n=>sees(course,eye,n)).length;
    const score=visible*1.7-Math.abs(y-target.y-1.3)*.09-Math.abs(lateral-14)*.023+(side===openSide?.1:0);
    if(score>quality){quality=score;stand=eye;}
  }
  if(!stand){
    // A very tight cleft may occlude every shelf. Clip a near observer to
    // the same safe side of the surface as the actual recorded pilot.
    const yaw=-p.heading,boom={side:openSide*4,height:1.7,distance:2};
    placeChaseCamera(offset,{...p,course},yaw,boom);
    stand={x:p.x+offset.x*Math.cos(yaw)+offset.z*Math.sin(yaw),y:p.y+offset.y,
      d:p.d+offset.x*Math.sin(yaw)-offset.z*Math.cos(yaw)};
  }
  return {...stand,visiblePass:true,focusTime:p.time,referenceHeading:headingTo(stand,target),
    pitch:pitchTo(stand,target),referencePitch:0,frontSide:openSide,range:135};
}

function gravelStand(course,points){
  const first=points[0];
  if(course.id!=='viamala'||first.activity!=='free'||first.exitId!=='westrinne')return null;
  // Within the mapped dry gravel patch, 5.1 m from the reference touchdown.
  // From the south edge the runout, deployment and landing share a field of view.
  const x=-7.3,d=72.5,eye={x,d,y:groundAt(course,x,d)+1.85};
  const visible=points.filter(p=>distance(eye,p)<=178 && p.x>=-175 && sees(course,eye,p));
  if(!visible.length)return null;
  const canopy=visible.filter(p=>p.open!==null);
  // Prefer the first visible opening. For a divergent flight that still
  // reaches the bank, frame the pilot's closest actual visible pass instead.
  const focus=canopy[0]??visible.reduce((a,b)=>distance(eye,a)<distance(eye,b)?a:b);
  const passage=canopy.length?canopy:visible;
  let sumX=0,sumD=0;
  for(const p of passage){const heading=headingTo(eye,p);sumX+=Math.sin(heading);sumD+=Math.cos(heading);}
  // A paused preview needs an open canopy large enough to read. Find the
  // closest fit to a 23 m portrait in the actual visible, descending approach.
  let highlight=focus,bestError=Infinity;
  for(let i=1;i<canopy.length;i++){
    const p=canopy[i],previous=canopy[i-1],range=distance(eye,p);
    if(p.open<.85||p.y-eye.y<2.5||p.y>previous.y||range<12||range>36||range>distance(eye,previous))continue;
    const error=Math.abs(range-23);
    if(error<bestError){bestError=error;highlight=p;}
  }
  return {...eye,visiblePass:true,focusTime:focus.time,highlightTime:highlight.time,highlightHeading:headingTo(eye,highlight),
    referenceHeading:Math.atan2(sumX,sumD),
    pitch:pitchTo(eye,subject(focus)),referencePitch:0,range:180};
}

// Analyse at most 361 survey poses once per recording. No search of the user's
// recorded flight takes place in replayCameraFrame, including during a seek.
export function planReplayCameras(recording){
  const result={curve:null,gravel:null,shots:[]};
  if(!recording?.available)return result;
  const f={},pose={},points=[],count=Math.min(360,Math.ceil(recording.duration/.35));
  for(let i=0;i<=count;i++){
    const time=count?recording.duration*i/count:0;
    if(!recording.sample(time,f,pose))continue;
    points.push({x:f.x,y:f.y,d:f.d,heading:f.heading,phase:f.phase,time,open:f.canopy?.open??null,
      activity:f.activity,exitId:f.exitId});
  }
  if(!points.length||!f.course)return result;
  result.curve=curveStand(f.course,points);
  result.gravel=gravelStand(f.course,points);
  result.shots=buildReplayShots(recording,f.course,points,result.gravel,sees);
  return result;
}

// Distances are metres. World space uses x east, y up, d along -Z. Heading
// and pitch are radians. XR applies referenceHeading and referencePitch
// to its origin and leaves real head rotation free. Desktop uses heading and pitch.
export function replayCameraFrame(mode,f,plan,orbit,out={},shot){
  const target=subject(f);
  const stand=(mode==='curve'||mode==='gravel')?(shot?.stand??plan?.[mode]):null;
  if(stand){
    out.x=stand.x;out.y=stand.y;out.d=stand.d;out.fixed=true;
    out.referenceHeading=stand.referenceHeading;out.referencePitch=stand.referencePitch;
    const follow=clamp((stand.range-distance(stand,target))/(.35*stand.range),0,1);
    const weight=follow*follow*(3-2*follow);
    out.heading=stand.referenceHeading+wrap(headingTo(stand,target)-stand.referenceHeading)*weight;
    out.pitch=stand.pitch+(pitchTo(stand,target)-stand.pitch)*weight;
    return out;
  }
  let side,height,back,referencePitch=0;
  if(mode==='front'){
    side=3.6*(plan?.curve?.frontSide??1);
    height=1.7+1.2*(f.canopy?.open??0);back=-7.5;
  }else{
    if(mode!=='orbit')return null;
    const o=normalizeReplayOrbit(shot?.orbit??orbit),e=o.elevation*rad,yaw=o.yaw*rad;
    side=o.radius*Math.cos(e)*Math.sin(yaw);back=o.radius*Math.cos(e)*Math.cos(yaw);
    height=o.radius*Math.sin(e)+target.y-f.y;
    referencePitch=-e;
  }
  // Use the observer's selected radius, including below-horizon orbits. The
  // gameplay canopy pullback is specific to its helmet camera.
  const yaw=-f.heading,co=Math.cos(yaw),si=Math.sin(yaw);
  placeChaseCamera(offset,{x:f.x,y:f.y,d:f.d,course:f.course},yaw,{side,height,distance:back});
  out.x=f.x+co*offset.x+si*offset.z;out.y=f.y+offset.y;out.d=f.d+si*offset.x-co*offset.z;
  out.heading=headingTo(out,target);out.pitch=pitchTo(out,target);out.fixed=false;
  out.referenceHeading=out.heading;out.referencePitch=referencePitch;
  return out;
}
