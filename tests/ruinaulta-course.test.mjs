import test from 'node:test';
import assert from 'node:assert/strict';
import {ruinaultaCourse as course} from '../docs/ruinaulta-course.mjs';
import {rhineBridge} from '../docs/geodata/ruinaulta-bridge.mjs';
import {createFlight, startFlight, updateFlight, deployParachute, flightDistance} from '../docs/flight.mjs';
import {createTrackedPilot} from './tracked-pilot.mjs';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const heading=d=>Math.atan2(course.routeCenter(d+3)-course.routeCenter(d-3),6);
const splitGates=course.gates.filter(gate=>gate.alternates);
function openingFor(gate,lane) {
  return lane==='outer' && gate?.alternates ? gate.alternates[0] : gate;
}

// Aim at a visible bank line about 0.7 s ahead; selections update at 10 Hz.
// The stick values or two calibrated controller positions are held between decisions.
function controls(f,lane) {
  const gate=course.gates[f.passed],opening=openingFor(gate,lane);
  const lead=clamp(f.speed*.68,10,28)*Math.cos(heading(f.d));
  const ahead=f.d+lead, tangent=Math.cos(heading(ahead));
  let offset=(course.lineChoices(ahead)[lane]-course.routeCenter(ahead))*tangent;
  if(opening && !gate.alternates){
    const extra=(opening.x-course.routeCenter(opening.d))*Math.cos(heading(opening.d));
    offset+=extra*clamp((65-course.distanceAlong(opening.d)+course.distanceAlong(ahead))/38,0,1);
  }
  if(f.mode==='beginner'){
    const current=(f.x-course.routeCenter(f.d))*Math.cos(heading(f.d));
    return {turn:clamp((offset-current)*.15-f.sideSpeed*.035+offset*.013,-1,1),pitch:0};
  }
  const track=f.velocity?Math.atan2(f.velocity.x,f.velocity.d):f.heading;
  const desired=Math.atan2(course.routeCenter(ahead)+offset/tangent-f.x,lead);
  const curvature=course.corridor.curvature;
  const turn=((desired-track)*3+.08*curvature(f.d)*f.speed)/(2.15-.018*f.speed);
  let tight=0;
  for(let i=0;i<=46;i+=4)tight=Math.max(tight,Math.abs(curvature(f.d+i)));
  const pitch=course.distanceAlong(f.d)>course.geo.planLength-130 ? .4 : clamp((tight-.008)*30,-.28,.82);
  return {turn:clamp(turn,-1,1),pitch};
}
function fly(mode,lane,hz,source,stopAt=Infinity) {
  const f=createFlight(course,mode);
  startFlight(f);
  const arms=createTrackedPilot();
  let decision=-1,request={turn:0,pitch:0},lowFrames=0,frames=0,minimum=Infinity;
  const splitPasses=[];
  while(f.phase==='flying' && f.elapsed<95 && flightDistance(f)<stopAt){
    const tick=Math.floor(f.elapsed*10);
    if(tick!==decision){
      decision=tick;
      if(lane!=='neutral')request=controls(f,lane);
    }
    let input=request;
    if(source==='arms'){
      input=arms(request.turn,request.pitch,hz);
    }else if(source==='keys'){
      // Digital keys are either pressed or released for a full decision interval.
      input={turn:Math.abs(request.turn)>.23?Math.sign(request.turn):0,pitch:request.pitch>.5?1:0};
    }
    const previous=f.passed;
    updateFlight(f,input,1/hz);
    if(previous!==f.passed && course.gates[previous].alternates && f.gateResults[previous]){
      const passed=course.gates[previous];
      const distance=g=>Math.hypot(f.x-g.x,f.d-g.d,f.y-g.y);
      splitPasses.push(distance(passed)<distance(passed.alternates[0])?'inner':'outer');
    }
    minimum=Math.min(minimum,f.clearance);
    if(f.clearance<17)lowFrames++;
    frames++;
  }
  return {f,minimum,lowFraction:lowFrames/frames,splitPasses};
}

test('survey projection, opposite bends, physical height and distinct bank gates',()=>{
  const {toLocal,toLV95,planLength}=course.geo;
  assert.ok(planLength>1725 && planLength<1740);
  assert.ok(planLength>course.length*1.4);
  const [right,left]=course.splitZones;
  assert.ok(heading(right.end)-heading(right.start)>105*Math.PI/180);
  assert.ok(heading(left.start)-heading(left.end)>86*Math.PI/180);
  const station=toLocal(2743560.8,1186329.8),actual=toLV95(station.x,station.d);
  assert.ok(Math.hypot(actual.e-2743560.8,actual.n-1186329.8)<1e-7);
  assert.equal(course.gates.length,13);
  assert.equal(splitGates.length,5);
  for(const gate of splitGates){
    const alt=gate.alternates[0],dx=alt.x-gate.x,dd=alt.d-gate.d;
    assert.ok(Math.hypot(dx,dd)>39 && Math.hypot(dx,dd)<41);
    assert.ok(Math.abs(dx*Math.sin(gate.heading)+dd*Math.cos(gate.heading))<1e-7);
    assert.equal(gate.station,alt.station);
    for(const opening of [gate,alt]){
      assert.ok(Math.abs(course.progressAt(opening.x,opening.d)-opening.station)<.4);
      for(let i=0;i<48;i++){
        const angle=i*Math.PI/24,r=opening.radius*1.18,side=r*Math.cos(angle);
        const floor=course.terrainHeight(opening.x+side*Math.cos(opening.heading),opening.d-side*Math.sin(opening.heading));
        assert.ok(opening.y+r*Math.sin(angle)-floor>=2.19);
      }
    }
  }
});

test('Isla Bella uses its measured deck and truss extent, with clear air above, beside and below',()=>{
  const east=(rhineBridge.west[0]+rhineBridge.east[0])/2,north=(rhineBridge.west[1]+rhineBridge.east[1])/2;
  const p=course.geo.toLocal(east,north),off=course.geo.toLocal(east,north+6);
  assert.equal(course.obstacleAt(p.x,627,p.d),true);
  assert.equal(course.obstacleAt(p.x,632.0,p.d),false);
  assert.equal(course.obstacleAt(p.x,624.9,p.d),false);
  assert.equal(course.obstacleAt(off.x,627,off.d),false);
  assert.ok(course.routeAltitude(p.d)>rhineBridge.deckWest+rhineBridge.topOffset+13);
  const end=course.geo.toLocal(...rhineBridge.west);
  assert.equal(course.obstacleAt(end.x,626.2,end.d,.01),true);
  assert.equal(course.obstacleAt(end.x,629,end.d),false);
  const from=course.geo.toLocal(east,north-15),to=course.geo.toLocal(east,north+15);
  const hit=course.obstacleContact(from.x,629,from.d,to.x,629,to.d);
  assert.ok(hit.time>.36 && hit.time<.48);
  assert.ok(Math.abs(Math.hypot(hit.nx,hit.ny,hit.nd)-1)<1e-6);
  for(const phase of ['flying','canopy']){
    const f=createFlight(course,'advanced');
    startFlight(f);
    Object.assign(f,{x:p.x,y:629,d:p.d});
    if(phase==='canopy')deployParachute(f);
    updateFlight(f,{},1/72);
    assert.equal(f.phase,'crashed');
    assert.equal(f.impact.surface,'bridge');
  }
});

for(const mode of ['beginner','advanced']){
  for(const lane of ['inner','outer']){
    test(mode+' can fly the '+lane+' bank at 30/72/90 Hz by both arms and stick',()=>{
      for(const hz of [30,72,90])for(const source of ['arms','stick']){
        const {f,minimum,lowFraction,splitPasses}=fly(mode,lane,hz,source);
        const label=[mode,lane,hz,source].join('/');
        assert.equal(f.phase,'canopy',label);
        assert.equal(f.canopy.reason,'finish',label);
        assert.equal(f.hits,13,label);
        assert.equal(f.passed,13,label);
        assert.deepEqual(splitPasses,Array(5).fill(lane),label);
        assert.ok(minimum>4 && minimum<11,label);
        assert.ok(lowFraction>.72,label);
        assert.equal(flightDistance(f),course.geo.planLength,label);
        for(let i=0;f.phase==='canopy' && i<hz*35;i++)updateFlight(f,{},1/hz);
        assert.equal(f.canopy.outcome,'landed',label);
        const p=course.geo.toLV95(f.x,f.d);
        assert.ok(Math.hypot(p.e-2744601,p.n-1185675)<6,label);
      }
    });
  }
  test(mode+' gives neutral flight fewer gates and allows digital steering',()=>{
    const neutral=fly(mode,'neutral',72,'stick'),keys=fly(mode,'outer',72,'keys');
    assert.ok(neutral.f.hits<10);
    assert.equal(keys.f.phase,'canopy');
    assert.ok(keys.f.hits>neutral.f.hits);
  });
}

test('manual canopy freezes bank-projected progress and score while the canopy moves',()=>{
  const {f}=fly('advanced','outer',72,'arms',695);
  assert.equal(f.phase,'flying');
  assert.ok(Math.abs(flightDistance(f)-course.distanceAlong(f.d))>4);
  const at=flightDistance(f),hits=f.hits,passed=f.passed,depth=f.d;
  assert.equal(deployParachute(f),true);
  assert.equal(deployParachute(f),false);
  for(let i=0;i<100;i++)updateFlight(f,{},1/72);
  assert.ok(Math.abs(f.d-depth)>5);
  assert.equal(flightDistance(f),at);
  assert.equal(f.hits,hits);
  assert.equal(f.passed,passed);
});

test('sustained uncorrected advanced input can strike a real wall',()=>{
  const f=createFlight(course,'advanced');
  startFlight(f);
  for(let i=0;f.phase==='flying' && i<72*25;i++)updateFlight(f,{turn:-1,pitch:-.7},1/72);
  assert.equal(f.phase,'crashed');
  assert.equal(f.impact.surface,'wall');
  assert.ok(f.d>80 && f.d<140);
});
