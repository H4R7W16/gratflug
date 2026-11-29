import {trackDiscoveries} from './discoveries.mjs';
import {extremeCommand,freeWingStep,initializeGlide,mapBoundary,placeFreeExit,resolveFreeExit,supportsHeightAssist} from './free-flight.mjs';
import {courseHeading} from './course-text.mjs';
// Coordinates in metres. The renderer maps course distance d to -Z.
export const COURSE_LENGTH = 2200;
// At trim, pitch and bank follow the valley without rotating the player's horizon.
const PROFILES = {
  beginner: { trim:40, bank:.55, rollRate:3, lateral:29, turnRate:3.4, vertical:21,
    liftRate:3.1, recovery:.056, centering:.06, diveGain:14, flareLoss:11, flareBase:4, flareEnergy:.55 },
  advanced: { trim:44, bank:1.04, rollRate:4.2, lateral:52, turnRate:4.3, vertical:38,
    liftRate:4.0, recovery:.042, centering:.045, diveGain:26, flareLoss:13, flareBase:5, flareEnergy:1.18 },
  extreme: { trim:50, bank:1.34, rollRate:6, lateral:74, turnRate:5.8, vertical:62,
    liftRate:5.3, recovery:.038, centering:.040, diveGain:27, flareLoss:19, flareBase:7, flareEnergy:1.50 },
};
const EXTRA_VALLEY_GRADE = 0.129; // Additional metres of descent per metre down-course.
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const blend = (v,target,rate,dt) => v + (target-v)*(1-Math.exp(-rate*dt));
export function routeCenter(d) {
  return 38*Math.sin(d/280) + 23*Math.sin(d/159) - 17*Math.sin(d/480);
}
export function routeAltitude(d) {
  // Keep the finish elevation fixed while giving the valley a steeper glide.
  return 586 - .211*d + (COURSE_LENGTH - d) * EXTRA_VALLEY_GRADE + 7*Math.sin(d/249) - 4*Math.sin(d/127);
}
export function riverCenter(d) {
  return routeCenter(d) + 15*Math.sin(d/102+.7) + 9*Math.sin(d/53);
}
export function riverHeight(d) {
  const upperShelf = 34 * Math.exp(-(((d - 580) / 175) ** 2));
  const lowerShelf = 36 * Math.exp(-(((d - 1510) / 185) ** 2));
  return 492 - .207*d + (COURSE_LENGTH - d) * EXTRA_VALLEY_GRADE + 9*Math.sin(d/275) + upperShelf + lowerShelf;
}
export function terrainHeight(x,d) {
  const rx=riverCenter(d), lateral=x-routeCenter(d), bank=Math.abs(x-rx);
  const channel=riverHeight(d)-2.8+Math.min(bank*.24,6.5);
  const foot=Math.max(0,Math.abs(lateral)-40);
  const rock=Math.max(0,Math.abs(lateral)-82);
  const texture=(Math.sin(x*.051+d*.029)*2.9+Math.sin(x*.019-d*.038)*3.8)*Math.min(1,foot/50);
  const ridge=.76+.2*Math.sin(d/127+(lateral<0?1.2:0))+.14*Math.sin(d/48+x/131);
  return channel + .25*foot + rock*ridge + texture;
}
const offsets=[[-4,1],[23,-5],[-20,3],[6,-15],[22,9],[-22,-4],[10,4],[-18,13],[25,-3],[-22,7],[2,-2]];
export const GATES=offsets.map(([x,y],i)=>{
  const d=[150,345,530,740,928,1125,1310,1515,1720,1915,2120][i];
  return { d,x:routeCenter(d)+x,y:routeAltitude(d)+y,radius:15+(i%3) };
});
// The crater rim gives way to a sinuous basalt trench and an open lava lake.
function smoothRange(d, first, last) {
  const t = clamp((d-first)/(last-first), 0, 1);
  return t*t*(3-2*t);
}
function calderaCenter(d) {
  const lake = smoothRange(d, 1950, 2450);
  return (1-0.55*lake) * (68*Math.sin(d/205) + 32*Math.sin(d/112-.8) + 13*Math.sin(d/75));
}
function calderaAltitude(d) {
  return 1075 - 0.32*d - 47*smoothRange(d,260,570) - 46*smoothRange(d,1110,1420) + 5*Math.sin(d/135);
}
function lavaCenter(d) {
  return calderaCenter(d) + 7*Math.sin(d/96) + 6*Math.sin(d/61+.2);
}
function lavaHalfWidth(d) {
  return 7.7 + 1.8*Math.sin(d/112) + 1.1*Math.sin(d/53) + 151*smoothRange(d,1970,2350);
}
function lavaHeight(d) {
  const lake = smoothRange(d,1950,2280);
  const channel = calderaAltitude(d)-61 - 10*Math.cos(d/181) + 4*Math.sin(d/87);
  return channel*(1-lake)+62*lake;
}
function calderaTerrain(x,d) {
  const center = lavaCenter(d), lateral = x-center, width = lavaHalfWidth(d);
  const bank = Math.abs(lateral)-width;
  const surface = lavaHeight(d);
  if (bank < 0) return surface - 4*(1 - (lateral/width)**2);
  const sidePhase = lateral < 0 ? 0 : 1.7;
  const bench = 21 + 7*Math.sin(d/97+sidePhase) + 4*Math.cos(d/128);
  const wall = Math.max(0,bank-bench);
  const cliff = 1.5 + 0.36*Math.cos(d/96+sidePhase) + 0.17*Math.sin(d/47);
  const texture = (3.5*Math.sin(x*.067+d*.037) + 2*Math.sin(x*.045-d*.103)) * Math.min(1,wall/16);
  // Walls round over onto a plateau so the cracked horizon is visible above the ravine.
  return surface + 0.18*bank + 126*(1-Math.exp(-wall*cliff/126)) + texture;
}
const calderaGateLayout = [
  [140,-8,0,17],[320,17,-9,14],[503,-20,-18,13],[692,18,-9,13],
  [900,-4,-5,14],[1075,20,6,12],[1248,-20,-12,12],[1440,18,-18,12],
  [1610,-21,3,12],[1770,4,0,13],[1950,21,-15,13],[2155,-23,-18,13],
  [2360,18,-3,14],[2590,-11,6,14],
];
const calderaGates = calderaGateLayout.map(([d, offsetX, offsetY, radius]) =>
  ({d, x:calderaCenter(d)+offsetX, y:calderaAltitude(d)+offsetY, radius}));

function basaltArch(gate, depth, span, leaning) {
  const x = gate.x, y = gate.y, bottom = Math.min(-82, lavaHeight(gate.d)-y-14);
  // Clockwise exterior, then the underside back to the first foot. These same
  // absolute vertices build the visible extrusion, including its finite sides.
  const profile = [
    [-65,bottom],[-66,-12],[-57,16],[-40,36],[-23,46],[-4,51],[24,48],
    [47,35],[61,14],[67,-13],[64,bottom],[40,bottom],[39,-16],[30,5],
    [17,20],[2,25],[-14,22],[-29,11],[-37,-2],[-42,-21],[-42,bottom],
  ];
  const outline = profile.map(([px,py]) => ({x:x + px*span + leaning*Math.max(py,0)/45, y:y+py}));
  return { d:gate.d, depth, outline };
}
export const COURSES = [
  {...courseHeading('silbergrat'),
    length:COURSE_LENGTH, gates:GATES, routeCenter, routeAltitude, terrainHeight, riverCenter, riverHeight, arches:[]},
  {...courseHeading('feuerschlund'),
    length:2700, gates:calderaGates, routeCenter:calderaCenter, routeAltitude:calderaAltitude, terrainHeight:calderaTerrain,
    riverCenter:lavaCenter, riverHeight:lavaHeight, lavaHalfWidth,
    arches:[basaltArch(calderaGates[4],18,.97,-5),basaltArch(calderaGates[9],24,.86,6)]},
];

export function courseDistance(course,d) {
  if(course.glideRoute && d===course.length)return course.glideRoute.planLength;
  return course.distanceAlong ? course.distanceAlong(d) : d;
}

export function flightDistance(f) {
  if(f.activity==='free')return f.freeDistance;
  if (Number.isFinite(f.canopy?.deploymentProgress)) return f.canopy.deploymentProgress;
  if (Number.isFinite(f.canopy?.deploymentDistance)) return courseDistance(f.course,f.canopy.deploymentDistance);
  return f.course.progressAt ? f.course.progressAt(f.x,f.d,f.y) : courseDistance(f.course,f.d);
}

export function groundAt(course,x,d) {
  const ground = course.terrainHeight(x,d);
  if (course.lavaHalfWidth && Math.abs(x-course.riverCenter(d)) < course.lavaHalfWidth(d)) return course.riverHeight(d);
  return ground;
}

export function inPolygon(points,x,y) {
  let inside = false;
  for (let i=0,j=points.length-1; i<points.length; j=i++) {
    const a=points[i], b=points[j];
    if ((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  return inside;
}

// Clip the flight segment against the two depth planes before testing the polygon.
// Sweeping the segment also catches a glancing hit on a thin edge of the arch.
function struckArch(arches,x0,y0,d0,x1,y1,d1) {
  for (const arch of arches) {
    const near=arch.d-arch.depth/2, far=arch.d+arch.depth/2;
    if (Math.max(d0,d1)<near || Math.min(d0,d1)>far) continue;
    const first=d1===d0?0:(near-d0)/(d1-d0), last=d1===d0?1:(far-d0)/(d1-d0);
    const entry=clamp(Math.min(first,last),0,1), exit=clamp(Math.max(first,last),0,1);
    const ax=x0+(x1-x0)*entry, ay=y0+(y1-y0)*entry;
    const bx=x0+(x1-x0)*exit, by=y0+(y1-y0)*exit;
    if (inPolygon(arch.outline,ax,ay)) return {time:entry,nx:0,ny:0,nd:d1>=d0?-1:1};
    const dx=bx-ax, dy=by-ay;
    let hit=null;
    for (let i=0,j=arch.outline.length-1; i<arch.outline.length; j=i++) {
      const a=arch.outline[j], b=arch.outline[i];
      const ex=b.x-a.x, ey=b.y-a.y, det=dx*ey-dy*ex;
      if (Math.abs(det)<1e-9) continue;
      const sx=a.x-ax, sy=a.y-ay;
      const t=(sx*ey-sy*ex)/det, u=(sx*dy-sy*dx)/det;
      if (t<0 || t>1 || u<0 || u>1) continue;
      const time=entry+(exit-entry)*t;
      if (hit && time>=hit.time) continue;
      const size=Math.hypot(ex,ey);
      hit={time,nx:-ey/size,ny:ex/size,nd:0};
    }
    if (hit) return hit;
  }
  return null;
}

export function createFlight(course=COURSES[0],mode='beginner') {
  if (!Object.hasOwn(PROFILES,mode)) mode='beginner';
  const start=course.glideRoute?.start;
  const d=start?.d??0,x=start?.x??course.routeCenter(d),y=start?.y??course.routeAltitude(d);
  const heading=start?.heading??Math.atan2(course.routeCenter(d+3)-x,3);
  const f={x,y,d,heading,pitch:0,roll:0,speed:PROFILES[mode].trim,travelSpeed:0,
    clearance:y-groundAt(course,x,d),phase:'ready',crashReason:null,hits:0,passed:0,passageIndex:0,elapsed:0,
    gateResults:course.gates.map(()=>null),sideSpeed:0,liftSpeed:0,mode,impact:null,canopy:null,pausedFrom:null,
    discoveredIds:[],discoveryProgress:{},freePassages:[],
    velocity:null,activity:'gates',exitId:'hoch',heightAssist:false,
    freeDistance:0,freeDrop:0,freeStartY:0,freeAirSpeed:0,freeAngle:0,freeControl:0,freeEnd:null,boundaryWarning:false,finishMissed:false,finishCrossed:false,
    filteredTurn:0,filteredPitch:0,feedback:{speed:0,maneuver:0,side:0}};
  // Keep function-bearing static course definitions out of serializable flight snapshots.
  Object.defineProperty(f,'course',{value:course,writable:true});
  if(start)initializeGlide(f);
  return f;
}
export function setFlightMode(f,mode) {
  if (f.phase==='flying' || f.phase==='canopy' || !Object.hasOwn(PROFILES,mode)) return false;
  f.mode=mode;
  if (f.phase==='ready') {
    if (f.activity==='free' || f.course.glideRoute) initializeGlide(f);
    else f.speed=PROFILES[mode].trim;
  }
  return true;
}
export function resetFlight(f,course=f.course ?? COURSES[0]) {
  const {activity,exitId,heightAssist}=f;
  Object.defineProperty(f,'course',{value:course,writable:true});
  Object.assign(f,createFlight(course,f.mode));
  f.exitId=resolveFreeExit(course,exitId);
  if(activity==='free'){
    f.activity=activity;f.heightAssist=Boolean(heightAssist && supportsHeightAssist(course,f.exitId));
    placeFreeExit(f,groundAt);
  }
}
export function setFlightActivity(f,activity,exitId='hoch',heightAssist=false) {
  if(f.phase!=='ready' || !['gates','free'].includes(activity))return false;
  f.activity=activity;f.exitId=exitId;f.heightAssist=Boolean(heightAssist);
  resetFlight(f);
  return true;
}
export function startFlight(f,course=f.course ?? COURSES[0]) {
  resetFlight(f,course);
  f.phase='flying';
}
export function togglePause(f) {
  if (f.phase==='flying' || f.phase==='canopy') {
    f.pausedFrom=f.phase;
    f.phase='paused';
  } else if (f.phase==='paused') {
    f.phase=f.pausedFrom || 'flying';
    f.pausedFrom=null;
  }
}
// Through flight, physical speed drives wind pressure. Command changes and hard
// bank drive a separate short envelope, so smooth neutral glides stay quiet.
function updateFeedback(f,turn,pitch,dt) {
  const turnChange=turn-f.filteredTurn, pitchChange=pitch-f.filteredPitch;
  const transient=clamp((Math.max(Math.abs(turnChange),Math.abs(pitchChange))-.18)/.82,0,1);
  const bankLoad=.48*smoothRange(Math.abs(f.roll),.52,1.0);
  const force=Math.max(transient,bankLoad);
  const feedback=f.feedback;
  feedback.maneuver=blend(feedback.maneuver,force,force>feedback.maneuver?24:4.2,dt);
  feedback.speed=smoothRange(f.travelSpeed,49,74);
  const lateral=Math.abs(turnChange)>.15 && Math.abs(turnChange)>Math.abs(pitchChange)*.65
    ? turnChange : turn;
  feedback.side=clamp(lateral,-1,1);
  f.filteredTurn=blend(f.filteredTurn,turn,4.2,dt);
  f.filteredPitch=blend(f.filteredPitch,pitch,4.2,dt);
}

function groundContact(course,x,d,vx,vy,vd) {
  if (course.waterAt?.(x,d)) return {surface:'water',normalSpeed:Math.max(0,-vy)};
  const lava=course.lavaHalfWidth && Math.abs(x-course.riverCenter(d))<course.lavaHalfWidth(d);
  // Central differences produce the normal to the actual local surface,
  // including the down-valley grade; a fast parallel pass can be gentle.
  const gx=groundAt(course,x+.5,d)-groundAt(course,x-.5,d);
  const gd=groundAt(course,x,d+.5)-groundAt(course,x,d-.5);
  const normalSpeed=Math.max(0,(gx*vx+gd*vd-vy)/Math.hypot(gx,1,gd));
  return {surface:lava?'lava':Math.hypot(gx,gd)>.85?'wall':'ground',normalSpeed};
}

function endAtContact(f,surface,normalSpeed) {
  // Tangential speed contributes to the scrape but cannot turn a smooth
  // parallel touch into a head-on strike. Lava ends every flight immediately.
  const speed=f.travelSpeed;
  const effective=normalSpeed+.075*Math.max(0,speed-normalSpeed);
  const kind=surface==='lava'?'lava':effective<10?'touchdown':'hard';
  const severity=kind==='lava'?.82:clamp(effective/34,.10,1);
  if (f.canopy) {
    if (f.canopy.open===1 && (surface==='ground' || surface==='water') && normalSpeed<=6.5) {
      f.canopy.outcome=surface==='water'?'water':'landed';
      f.phase='finished';
      f.impact={kind:'touchdown',surface,speed,normalSpeed,severity};
      f.speed=0; f.travelSpeed=0;
      f.velocity.x=0; f.velocity.y=0; f.velocity.d=0;
      return;
    }
    f.canopy.outcome='impact';
  }
  f.crashReason=surface==='bridge'?'bridge':surface==='arch'?'arch':surface==='lava'?'lava':surface==='water'?'water':'terrain';
  f.impact={kind,surface,speed,normalSpeed,severity};
  f.phase='crashed';
}

// Surveyed courses provide their own terrain sweep. On a procedural surface
// a fast step can cross a ridge with both endpoints clear. Sample at half
// metre intervals and refine the first detected contact along the segment.
function sweepProceduralGround(f,x0,y0,d0) {
  const dx=f.x-x0,dy=f.y-y0,dd=f.d-d0;
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dd)/.5));
  const clearance=t=>y0+dy*t-groundAt(f.course,x0+dx*t,d0+dd*t)-1.4;
  if(clearance(0)<=0)return 0;
  for(let i=1;i<=count;i++){
    if((i===count?f.clearance-1.4:clearance(i/count))>0)continue;
    let lo=(i-1)/count,hi=i/count;
    for(let n=0;n<12;n++){
      const mid=(lo+hi)/2;
      if(clearance(mid)>0)lo=mid;else hi=mid;
    }
    return hi;
  }
  return Infinity;
}

function resolveContact(f,x0,y0,d0,vx,vy,vd,stepSeconds=0) {
  f.clearance=f.y-groundAt(f.course,f.x,f.d);
  const arch=struckArch(f.course.arches,x0,y0,d0,f.x,f.y,f.d);
  const bridge=f.course.obstacleContact?.(x0,y0,d0,f.x,f.y,f.d);
  const obstacle=bridge && (!arch || bridge.time<arch.time) ? bridge : arch;
  let groundTime=Infinity;
  const sweep=f.course.sweptGroundTime || ((f.mode!=='beginner' || f.activity==='free' || f.course.glideRoute) && f.course.corridor?.extreme?.sweptGroundTime);
  if (sweep) {
    groundTime=sweep(x0,y0,d0,f.x,f.y,f.d,1.4,f.clearance);
  } else if (f.mode==='extreme') {
    groundTime=sweepProceduralGround(f,x0,y0,d0);
  } else if (f.clearance<=1.4) {
    const startClearance=y0-groundAt(f.course,x0,d0);
    groundTime=startClearance<=1.4?0:clamp((startClearance-1.4)/(startClearance-f.clearance),0,1);
  }
  if (obstacle || Number.isFinite(groundTime)) {
    const hitObstacle=obstacle && obstacle.time<groundTime;
    const t=hitObstacle?obstacle.time:groundTime;
    if(f.canopy)f.canopy.open=smoothRange(f.canopy.elapsed+stepSeconds*t,0,OPENING_SECONDS);
    f.x=x0+(f.x-x0)*t; f.y=y0+(f.y-y0)*t; f.d=d0+(f.d-d0)*t;
    const floor=groundAt(f.course,f.x,f.d);
    if (hitObstacle) {
      f.clearance=f.y-floor;
      endAtContact(f,obstacle===bridge?'bridge':'arch',Math.abs(obstacle.nx*vx+obstacle.ny*vy+obstacle.nd*vd));
    } else {
      f.y=floor+1.4; f.clearance=1.4;
      const contact=groundContact(f.course,f.x,f.d,vx,vy,vd);
      endAtContact(f,contact.surface,contact.normalSpeed);
    }
    return t;
  }
  return null;
}

// A gate in a bend is a vertical disk facing the local flight direction. Its
// north coordinate alone is insufficient: the two tips can be metres apart
// along the course. Test the swept segment in the disk's own plane.
function gateCrossing(g,x0,y0,d0,x1,y1,d1) {
  if (g.heading === undefined) {
    if (d1 < g.d) return null;
    const t=clamp((g.d-d0)/Math.max(.0001,d1-d0),0,1);
    return Math.hypot(x0+(x1-x0)*t-g.x,y0+(y1-y0)*t-g.y)<=g.radius;
  }
  const east=Math.sin(g.heading), north=Math.cos(g.heading);
  const depthExtent=Math.abs(east)*g.radius;
  if (d1 < g.d-depthExtent) return null;
  const a=(x0-g.x)*east+(d0-g.d)*north;
  const b=(x1-g.x)*east+(d1-g.d)*north;
  if (a<=0 && b>=0 && b>a) {
    const t=-a/(b-a);
    const side=(x0+(x1-x0)*t-g.x)*north-(d0+(d1-d0)*t-g.d)*east;
    return Math.hypot(side,y0+(y1-y0)*t-g.y)<=g.radius;
  }
  return d1>g.d+depthExtent ? false : null;
}

function advance(f,turn,pitch,h,wingDriven,span) {
  const {routeCenter,routeAltitude,gates,length}=f.course;
  const x0=f.x,y0=f.y,d0=f.d;
  const dx=x0-routeCenter(d0), dy=y0-routeAltitude(d0);
  const profile=PROFILES[f.mode];
  const corridor=f.course.corridor;
  const bend=corridor ? corridor.curvature(d0) : 0;
  const extreme=f.mode==='extreme';
  const manual=f.mode!=='beginner' && corridor?.extreme;
  const rawTurn=turn,rawPitch=pitch;
  if(extreme){
    turn=extremeCommand(turn);pitch=extremeCommand(pitch);span=extremeCommand(span);
  }
  // The pitch input sets the flight attitude. Extended fabric adds drag at the same pitch.
  const dragCommand=.44*pitch+.56*span;
  let heading, forward, offsetSpeed;
  if (manual) {
    // Opening builds drag immediately; tucking carries speed into the next bend.
    // Only a small trim adjustment remains near the very tight turns.
    const trimLoss=Math.min(2.4,Math.abs(bend)*48);
    const trim=manual.trim+(extreme?9:0);
    const range=dragCommand>=0 ? manual.brake+(extreme?9:0) : manual.tuck+(extreme?15:0);
    const target=trim-trimLoss-dragCommand*range;
    f.speed=blend(f.speed,target,target<f.speed ? 1.85 : 1.1,h);
    const slope=(routeCenter(d0+1)-routeCenter(d0-1))*.5;
    const tangent=Math.atan(slope);
    const offset=dx*Math.cos(tangent);
    const track=f.velocity ? Math.atan2(f.velocity.x,f.velocity.d) : f.heading;
    // The guide contributes part of the turn. World-space momentum carries
    // the pilot wide until their own bank supplies the remaining yaw.
    const pinch=manual.pinch(d0);
    const guide=tangent-Math.atan2(offset*(manual.centering+.9*pinch),f.speed);
    const yawRate=(manual.follow+.1*pinch)*bend*f.speed+(manual.alignment+1.1*pinch)*(guide-track)
      +turn*(extreme ? 3.3-.018*f.speed : 2.15-.018*f.speed);
    heading=clamp(track+yawRate*h,-1.48,1.48);
    forward=f.speed*Math.cos(heading);
    offsetSpeed=f.speed*Math.sin(heading);
    f.sideSpeed=f.speed*Math.sin(heading-tangent);
    f.roll=blend(f.roll,turn*profile.bank+clamp(bend*f.speed*.16,-.10,.10),profile.rollRate,h);
    // Holding flare or dive selects a finite height offset from the assisted
    // terrain envelope, so either posture can be used for an entire bend.
    const heightRange=extreme ? (pitch>0 ? 10 : 19) : (pitch>0 ? 3 : 7);
    f.liftSpeed=blend(f.liftSpeed,(pitch*heightRange-dy)*1.05,profile.liftRate,h);
  } else {
    // In a tight bend the guide banks gently and leaves an outward drift.
    // Deliberate banking can tighten the line or take the outside of the gate.
    const guideBank=corridor ? clamp(bend*f.speed*f.speed/35,-.27,.27) : 0;
    f.roll=blend(f.roll,turn*profile.bank+guideBank,profile.rollRate,h);
    // The bank builds before the flight path curves. Opening the suit briefly
    // trades speed for lift; as speed bleeds off the pilot settles into a glide.
    const lateralCommand = wingDriven && !corridor ? Math.sin(f.roll) / Math.sin(profile.bank) : turn;
    let liftCommand = pitch * profile.vertical;
    if (wingDriven && pitch > 0) {
      const speedReserve = Math.max(0, f.speed - (profile.trim - 10));
      liftCommand = pitch * (profile.flareBase + profile.flareEnergy * speedReserve);
    }
    const slope=(routeCenter(d0+1)-routeCenter(d0-1))*.5;
    const axisScale=Math.hypot(1,slope);
    const lateralSpeed=corridor
      ? lateralCommand*profile.lateral*corridor.steering - dx/axisScale*corridor.centering - clamp(bend*f.speed*f.speed*.04,-.55,.55)
      : lateralCommand*profile.lateral-dx*profile.centering;
    f.sideSpeed=blend(f.sideSpeed,lateralSpeed,profile.turnRate,h);
    f.liftSpeed=blend(f.liftSpeed,liftCommand*(corridor?.steering ?? 1)-dy*profile.recovery,profile.liftRate,h);
    // Building speed in a dive takes time; flaring sheds speed sooner.
    const suitSpeed=profile.trim - (dragCommand < 0 ? profile.diveGain : profile.flareLoss)*dragCommand;
    const targetSpeed=corridor ? Math.min(suitSpeed,corridor.speedLimit(d0,f.mode)) : suitSpeed;
    f.speed = blend(f.speed, targetSpeed, targetSpeed > f.speed ? 0.85 : 1.1, h);
    heading=Math.atan(slope+f.sideSpeed/f.speed);
    forward=Math.max(18,f.speed*Math.cos(heading)); offsetSpeed=f.sideSpeed;
    if (corridor) {
      // Resolve forward and side speed in the tangent frame, in real metres.
      // Keeping a fixed northward minimum would propel a pilot through hairpins.
      const side=clamp(f.sideSpeed,-.65*f.speed,.65*f.speed);
      const along=Math.sqrt(f.speed*f.speed-side*side);
      forward=Math.max(2,(along-side*slope)/axisScale);
      offsetSpeed=side*axisScale;
      heading=Math.atan2(slope*forward+offsetSpeed,forward);
    }
  }
  const ds=Math.min(length-d0,forward*h);
  const travelTime = ds / forward;
  f.d=d0+ds;
  f.x=(manual ? x0 : routeCenter(f.d)+dx)+offsetSpeed*travelTime;
  f.y=routeAltitude(f.d)+dy+f.liftSpeed*travelTime;
  // In the sport profile the visible turn follows the actual velocity axis,
  // including lateral motion, even when it exceeds the down-course component.
  if(extreme)heading=Math.atan2(f.x-x0,ds);
  f.heading=blend(f.heading,heading,extreme ? 5.8 : corridor ? 2.65 : 4,h);
  f.pitch=blend(f.pitch,Math.atan2(f.y-y0,Math.max(.0001,corridor||extreme ? Math.hypot(f.x-x0,ds) : ds)),extreme?4.2:2.7,h);
  const vx=(f.x-x0)/travelTime, vy=(f.y-y0)/travelTime, vd=ds/travelTime;
  f.velocity ??= {x:0,y:0,d:0};
  f.velocity.x=vx; f.velocity.y=vy; f.velocity.d=vd;
  f.travelSpeed=Math.hypot(vx,vy,vd);
  updateFeedback(f,rawTurn,rawPitch,travelTime);
  const hitTime=resolveContact(f,x0,y0,d0,vx,vy,vd);
  if (hitTime!==null) {
    f.elapsed+=travelTime*hitTime;
    return;
  }
  f.elapsed+=travelTime;
  while (f.passed<gates.length) {
    const gate=gates[f.passed];
    let hit=gateCrossing(gate,x0,y0,d0,f.x,f.y,f.d);
    if(gate.alternates && hit!==true){
      let pending=hit===null;
      for(const alternative of gate.alternates){
        const other=gateCrossing(alternative,x0,y0,d0,f.x,f.y,f.d);
        if(other===true){hit=true;break;}
        if(other===null)pending=true;
      }
      if(hit!==true)hit=pending?null:false;
    }
    if (hit===null) break;
    f.gateResults[f.passed++]=hit;
    if (hit) f.hits++;
  }
  if (f.d>=length) deployParachute(f,'finish');
}

const OPENING_SECONDS=1.8;

export function deployParachute(f,reason='manual') {
  if (f.phase!=='flying' || !['manual','finish'].includes(reason)) return false;
  if (reason==='finish' && (f.activity==='free' || (f.course.glideRoute ? !f.finishCrossed : f.d<f.course.length))) return false;
  const vx=f.velocity?.x ?? f.speed*Math.sin(f.heading);
  const vd=f.velocity?.d ?? f.speed*Math.cos(f.heading);
  const vy=f.velocity?.y ?? vd*(f.course.routeAltitude(f.d+1)-f.course.routeAltitude(f.d));
  f.velocity ??= {x:vx,y:vy,d:vd};
  f.canopy={reason,open:0,elapsed:0,leftBrake:0,rightBrake:0,deploymentDistance:f.d,
    deploymentProgress:reason==='finish' ? courseDistance(f.course,f.course.length) : flightDistance(f),outcome:null,
    heading:Math.atan2(vx,vd),horizontalSpeed:Math.hypot(vx,vd),verticalSpeed:vy};
  if (reason==='finish' && f.course.lavaHalfWidth) {
    // An approach on the left already carries momentum toward the left bank.
    const projectedX=f.x+Math.sin(f.canopy.heading)*35;
    f.canopy.shoreSide=projectedX<f.course.riverCenter(f.d+35)?-1:1;
  }
  f.phase='canopy';
  return true;
}

export function finishCanopy(f) {
  if (f.phase!=='canopy' || f.canopy.open<1) return false;
  f.canopy.outcome='skipped';
  f.phase='finished';
  return true;
}

function approachTurn(f,turn) {
  const c=f.canopy, course=f.course;
  if(f.activity==='free' || course.glideRoute)return turn;
  let desired;
  // A broad turn near the edge keeps the pilot inside the rendered valley.
  const center=course.routeCenter(clamp(f.d,0,course.length));
  if (f.d<-100 || f.d>course.length+300 || Math.abs(f.x-center)>420) {
    desired=Math.atan2(center-f.x,clamp(f.d,0,course.length+100)-f.d);
  } else if (c.reason==='finish' && Math.abs(turn)<.12) {
    if (course.canopyApproach) {
      desired=course.canopyApproach(f.x,f.d);
    } else if (course.lavaHalfWidth) {
      // Follow the solid bench outside the lake, then track the shoreline.
      const ahead=f.d+14;
      desired=Math.atan2(course.riverCenter(ahead)+c.shoreSide*(course.lavaHalfWidth(ahead)+8)-f.x,14);
    } else {
      // Lose height in a gentle circuit above the finish instead of following
      // an extrapolated wingsuit route down an ever-falling valley.
      const centerD=course.length+40;
      const dx=f.x-course.routeCenter(centerD), dd=f.d-centerD;
      const radius=Math.hypot(dx,dd);
      desired=Math.atan2(dx,dd)+Math.PI/2+Math.atan((radius-30)/18);
    }
  } else return turn;
  const error=desired-c.heading;
  return clamp(Math.atan2(Math.sin(error),Math.cos(error))*1.4,-1,1);
}

function advanceCanopy(f,turn,pitch,h) {
  const c=f.canopy, x0=f.x, y0=f.y, d0=f.d;
  c.open=smoothRange(c.elapsed+h,0,OPENING_SECONDS);
  const pressure=.14+2.9*c.open;
  const bank=approachTurn(f,turn);
  // The visible hands use the same steering and symmetric braking as the flight.
  const commonBrake=.76*Math.max(0,pitch);
  const turnRoom=1-commonBrake;
  c.leftBrake=blend(c.leftBrake??0,commonBrake+Math.max(0,-bank)*turnRoom,12,h);
  c.rightBrake=blend(c.rightBrake??0,commonBrake+Math.max(0,bank)*turnRoom,12,h);
  f.roll=blend(f.roll,bank*.24*c.open,2.2,h);
  c.heading+=.68*(f.roll/.24)*c.open*h;
  c.horizontalSpeed=blend(c.horizontalSpeed,11.5-pitch*3,pressure,h);
  c.verticalSpeed=blend(c.verticalSpeed,-2.45+pitch*.50,pressure,h);
  const vx=c.horizontalSpeed*Math.sin(c.heading), vd=c.horizontalSpeed*Math.cos(c.heading);
  f.velocity.x=vx; f.velocity.y=c.verticalSpeed; f.velocity.d=vd;
  f.x+=vx*h; f.y+=c.verticalSpeed*h; f.d+=vd*h;
  const headingError=c.heading-f.heading;
  f.heading+=Math.atan2(Math.sin(headingError),Math.cos(headingError))*(1-Math.exp(-3.6*h));
  f.pitch=blend(f.pitch,Math.atan2(c.verticalSpeed,c.horizontalSpeed),2.4,h);
  f.speed=c.horizontalSpeed;
  f.travelSpeed=Math.hypot(c.horizontalSpeed,c.verticalSpeed);
  updateFeedback(f,0,0,h);
  if(f.activity==='free' || f.course.glideRoute){
    c.elapsed+=resolveFreeStep(f,x0,y0,d0,h);
  }else{
    const contact=resolveContact(f,x0,y0,d0,vx,c.verticalSpeed,vd,h);
    c.elapsed+=h*(contact ?? 1);
  }
}

// Evaluate a swept world-space disk only on its approach side. The small
// surrounding area recognizes a local miss without treating the whole plane
// across a different mountain or a return leg as this gate.
function glideCrossing(g,x0,y0,d0,x1,y1,d1,reach){
  if(Math.min(x0,x1)>g.x+reach || Math.max(x0,x1)<g.x-reach ||
     Math.min(y0,y1)>g.y+reach || Math.max(y0,y1)<g.y-reach ||
     Math.min(d0,d1)>g.d+reach || Math.max(d0,d1)<g.d-reach)return null;
  const nx=g.normal?.x??Math.sin(g.heading),ny=g.normal?.y??0,nd=g.normal?.d??Math.cos(g.heading);
  const a=(x0-g.x)*nx+(y0-g.y)*ny+(d0-g.d)*nd;
  const b=(x1-g.x)*nx+(y1-g.y)*ny+(d1-g.d)*nd;
  if(a>0 || b<0 || b<=a)return null;
  const t=-a/(b-a);
  const dx=x0+(x1-x0)*t-g.x,dy=y0+(y1-y0)*t-g.y,dd=d0+(d1-d0)*t-g.d;
  const r2=dx*dx+dy*dy+dd*dd;
  return r2<=reach*reach ? {t,hit:r2<=g.radius*g.radius} : null;
}
function skipTo(f,index){
  while(f.passed<index)f.gateResults[f.passed++]=false;
}
function scoreGlideGates(f,x0,y0,d0){
  const gates=f.course.gates;
  let events;
  for(let i=f.passed;i<gates.length;i++){
    const g=gates[i];
    // A confirmed forward hit of a later gate closes skipped predecessors.
    // Merely crossing a later gate's extended plane has no effect.
    const reach=i===f.passed?Math.max(36,g.radius*3):g.radius;
    const crossing=glideCrossing(g,x0,y0,d0,f.x,f.y,f.d,reach);
    if(crossing)(events??=[]).push({i,...crossing});
  }
  if(!events)return;
  events.sort((a,b)=>a.t-b.t || a.i-b.i);
  for(const event of events){
    if(event.i<f.passed)continue;
    skipTo(f,event.i);
    f.gateResults[f.passed++]=event.hit;
    if(event.hit)f.hits++;
  }
}

function scorePassages(f,x0,y0,d0) {
  const passages=f.course.requiredPassages;
  if(!passages || f.passageIndex>=passages.length)return;
  const from={x:x0,y:y0,d:d0};
  let previous=-1;
  while(f.passageIndex<passages.length){
    const time=passages[f.passageIndex].crossing(from,f);
    if(!Number.isFinite(time) || time<0 || time>1 || time<=previous)break;
    previous=time;
    f.passageIndex++;
  }
}

function scoreFreePassages(f,from,to,contact){
  const passages=f.course.requiredPassages;
  if(!passages||f.freePassages.length===passages.length)return;
  const hits=[];
  for(const p of passages){
    if(!p.opening||f.freePassages.some(hit=>hit.id===p.id))continue;
    const time=p.crossing(from,to);
    if(!Number.isFinite(time)||time<0||time>1||(contact&&time>=1-1e-7))continue;
    const point={
      x:from.x+(to.x-from.x)*time,
      y:from.y+(to.y-from.y)*time,
      d:from.d+(to.d-from.d)*time,
    };
    hits.push({time,id:p.id,along:p.opening.project(point),y:point.y});
  }
  hits.sort((a,b)=>a.time-b.time);
  for(const {id,along,y} of hits)f.freePassages.push({id,along,y});
}

function resolveFreeStep(f,x0,y0,d0,h){
  // Clip the segment before the last terrain sample. A nearer wall or other
  // obstacle still wins over the map boundary, including under the canopy.
  const edge=mapBoundary(f,x0,d0);
  const route=f.activity==='gates' && !f.canopy && f.course.glideRoute;
  const goal=route?.finish;
  const crossing=goal && glideCrossing(goal,x0,y0,d0,f.x,f.y,f.d,Math.max(40,goal.radius*3));
  const finishTime=crossing?.hit ? crossing.t : Infinity;
  const limit=Math.min(edge,finishTime);
  if(limit<1){
    f.x=x0+(f.x-x0)*limit;f.d=d0+(f.d-d0)*limit;f.y=y0+(f.y-y0)*limit;
  }
  const sweptY=f.y;
  const v=f.velocity,contact=resolveContact(f,x0,y0,d0,v.x,v.y,v.d,h*limit);
  const elapsed=h*limit*(contact ?? 1);
  if(!f.canopy){
    f.elapsed+=elapsed;f.freeDistance+=Math.hypot(f.x-x0,f.d-d0);f.freeDrop=f.freeStartY-f.y;
    if(f.activity==='free'){
      const y=contact===null?sweptY:y0+(sweptY-y0)*contact;
      trackDiscoveries(f,x0,y0,d0,y,contact!==null);
      scoreFreePassages(f,{x:x0,y:y0,d:d0},{x:f.x,y,d:f.d},contact!==null);
    }
    if(route){
      scoreGlideGates(f,x0,y0,d0);
      scorePassages(f,x0,y0,d0);
      if(crossing && crossing.t<=limit*(contact??1) && contact===null){
        skipTo(f,f.course.gates.length);
        if(crossing.hit){
          f.finishCrossed=true;f.finishMissed=false;
          deployParachute(f,'finish');
          return elapsed;
        }
        f.finishMissed=true;
      }
    }
  }
  if(edge<1 && contact===null){
    f.phase='finished';f.freeEnd='boundary';
    if(f.canopy)f.canopy.outcome='boundary';
  }
  return elapsed;
}

export function updateFlight(f,input={},dt=0) {
  const phase=f.phase;
  if ((phase!=='flying' && phase!=='canopy') || !Number.isFinite(dt) || dt<=0) return;
  if (phase==='flying' && f.activity!=='free' && !f.course.glideRoute && f.d>=f.course.length) {
    deployParachute(f,'finish');
    return;
  }
  const turn=clamp(Number(input.turn)||0,-1,1);
  const pitch=clamp(Number(input.pitch)||0,-1,1);
  const span=Number.isFinite(input.wingArea)?2*clamp(input.wingArea,0,1)-1:pitch;
  const steps=Math.ceil(dt*60);
  for (let i=0;i<steps && f.phase===phase;i++) {
    const h=dt/steps;
    if (phase==='canopy') advanceCanopy(f,turn,pitch,h);
    else if(f.activity==='free' || f.course.glideRoute){
      const x=f.x,y=f.y,d=f.d;
      freeWingStep(f,turn,pitch,h,span);
      updateFeedback(f,turn,pitch,h);
      resolveFreeStep(f,x,y,d,h);
    }else advance(f,turn,pitch,h,input.wingDriven===true,span);
  }
}
