import test from 'node:test';
import assert from 'node:assert/strict';
import { cailleCourse } from '../docs/caille-course.mjs';
import { viamalaCourse } from '../docs/viamala-course.mjs';
import { COURSES, createFlight, resetFlight, setFlightActivity, setFlightMode, startFlight, togglePause, updateFlight } from '../docs/flight.mjs';

function flying(course = COURSES[0], mode = 'beginner') {
  const f = createFlight(course, mode);
  startFlight(f);
  return f;
}

function approach(ground, altitude = 1.5) {
  return { ...COURSES[0], routeCenter: () => 0, routeAltitude: d => altitude - d * .065,
    terrainHeight: ground, gates: [], arches: [] };
}

test('flight mode selection survives course changes and retries, and can be edited while paused', () => {
  const f = createFlight();
  assert.equal(f.mode, 'beginner');
  setFlightMode(f, 'advanced');
  startFlight(f);
  assert.equal(f.mode, 'advanced');
  setFlightMode(f, 'beginner');
  assert.equal(f.mode, 'advanced');
  togglePause(f);
  setFlightMode(f, 'beginner');
  assert.equal(f.mode, 'beginner');
  setFlightMode(f, 'broken');
  assert.equal(f.mode, 'beginner');
  setFlightMode(f, 'advanced');
  resetFlight(f, COURSES[1]);
  assert.equal(f.mode, 'advanced');
  startFlight(f);
  assert.equal(f.mode, 'advanced');
  assert.equal(f.feedback.maneuver, 0);
  assert.equal(f.impact, null);
});

test('advanced wings bank more deeply, change lines faster and trade dive speed for a stronger flare', () => {
  const a = flying(), b = flying(COURSES[0], 'advanced');
  for (const f of [a,b]) updateFlight(f, {turn:1, wingDriven:true}, .9);
  assert.ok(b.roll > a.roll*1.55);
  assert.ok(b.sideSpeed > a.sideSpeed*1.40);
  for (const f of [a,b]) {
    startFlight(f);
    updateFlight(f, {pitch:-1, wingDriven:true}, 1.35);
  }
  assert.ok(b.pitch < a.pitch-.06);
  assert.ok(b.travelSpeed > a.travelSpeed*1.18);
  const v = b.travelSpeed;
  for (const f of [a,b]) updateFlight(f, {pitch:1, wingDriven:true}, .43);
  assert.ok(b.liftSpeed > a.liftSpeed + 6, [a.liftSpeed,b.liftSpeed].join('/'));
  assert.ok(b.travelSpeed<v);
});

test('both classic lines and both control schemes can thread every gate in advanced and extreme modes', () => {
  for (const course of COURSES) for (const wingDriven of [true,false]) for(const mode of ['advanced','extreme']) {
    const f = flying(course, mode);
    for (let i=0; i<12000 && f.phase==='flying'; i++) {
      const gate = course.gates[f.passed];
      const turn = gate ? (gate.x-course.routeCenter(gate.d)-f.x+course.routeCenter(f.d))*.085 : 0;
      const pitch = gate ? (gate.y-course.routeAltitude(gate.d)-f.y+course.routeAltitude(f.d))*.12 : 0;
      updateFlight(f,{turn,pitch,wingDriven},1/90);
    }
    assert.equal(f.phase,'canopy',course.id);
    assert.equal(f.canopy.reason,'finish');
    assert.equal(f.hits,course.gates.length,course.id);
  }
});

const degrees=radians=>radians*180/Math.PI;
function measure(course,mode,activity,hz,seconds,pitch,turn,matchedEnergy=false){
  const f=createFlight(course,mode);
  if(activity==='free')setFlightActivity(f,'free');
  startFlight(f);
  if(matchedEnergy){
    // Isolate control authority from the faster trim at the Extreme exit.
    const ref=flying(course,'advanced');
    for(const field of ['freeAirSpeed','freeAngle','pitch','speed','liftSpeed'])f[field]=ref[field];
    f.velocity={...ref.velocity};
  }
  const yaw=f.heading;
  for(let i=0;i<Math.round(seconds*hz);i++){
    updateFlight(f,{pitch,turn,wingDriven:true,wingArea:(pitch+1)/2},1/hz);
  }
  assert.equal(f.phase,'flying');
  const {x,y,d}=f.velocity;
  return {kmh:Math.hypot(x,y,d)*3.6,angle:degrees(Math.atan2(y,Math.hypot(x,d))),
    bank:degrees(f.roll),turn:degrees(Math.atan2(x,d)-yaw),drop:f.freeDrop};
}

test('guided, gorge, unpowered gate and free profiles have distinct full-input manoeuvres at 30/72/90 Hz',()=>{
  for(const hz of [30,72,90])for(const [course,activity] of [
    [COURSES[0],'gates'],[viamalaCourse,'gates'],[cailleCourse,'gates'],[cailleCourse,'free']
  ]){
    const unpowered=course===cailleCourse;
    const dive=mode=>measure(course,mode,activity,hz,unpowered?4:1,-1,0);
    const bank=(mode,turn)=>measure(course,mode,activity,hz,unpowered?2.5:.7,0,turn);
    const oldDive=dive('advanced'),newDive=dive('extreme');
    const oldBank=bank('advanced',1),hard=bank('extreme',1),fine=bank('extreme',.15);
    const label=[course.id,activity,hz].join('/');
    assert.ok(newDive.kmh>oldDive.kmh+35,label);
    assert.ok(newDive.angle<oldDive.angle-(course===viamalaCourse?1.5:6),label);
    assert.ok(hard.bank>oldBank.bank+9 && hard.turn>oldBank.turn+7,label);
    assert.ok(Math.abs(fine.bank)<hard.bank*.14,label);
  }
});

test('Caille matched energy: steeper actual trajectory with closed wings at the same 158.4 km/h start',()=>{
  for(const hz of [30,72,90]){
    function dive(mode,t){return measure(cailleCourse,mode,'gates',hz,t,-1,0,true);}
    const a=dive('advanced',4),b=dive('extreme',4);
    assert.ok(Math.abs(a.kmh-182.46)<.2 && Math.abs(a.angle+34.95)<.15);
    assert.ok(Math.abs(b.kmh-209.40)<.3 && Math.abs(b.angle+48.04)<.15);
    assert.ok(Math.abs(a.drop-88)<.4 && Math.abs(b.drop-116.9)<.6);
    const lateA=dive('advanced',8),lateB=dive('extreme',8);
    assert.ok(lateB.angle<lateA.angle-19 && lateB.kmh>lateA.kmh+58);
  }
});

test('extreme procedural terrain contact is swept between clear endpoints at high speed',()=>{
  const terrain=(_x,d)=>45*Math.exp(-(((d-.43)/.24)**2));
  const course={...approach(terrain,25),routeAltitude:()=>25};
  for(const hz of [30,72,90]){
    const f=flying(course,'extreme');
    f.speed=96;
    assert.ok(f.y-terrain(0,0)>1.4 && f.y-terrain(0,96/Math.max(60,hz))>1.4);
    updateFlight(f,{},1/hz);
    assert.equal(f.phase,'crashed');assert.equal(f.impact.kind,'hard');
    assert.ok(f.d>.20 && f.d<.43 && f.impact.speed>90);
  }
});

test('impact depends on speed into the surface and separates a graze, a wall hit, a hard landing and lava', () => {
  const skim = flying(approach(()=>0));
  updateFlight(skim,{},.2);
  assert.equal(skim.impact.kind,'touchdown');
  assert.equal(skim.impact.surface,'ground');
  assert.ok(skim.impact.normalSpeed < 4);
  assert.ok(skim.impact.speed > 35);
  const wall = flying(approach((x,d)=>d*2));
  updateFlight(wall,{},.2);
  assert.equal(wall.impact.surface,'wall');
  assert.equal(wall.impact.kind,'hard');
  assert.ok(wall.impact.severity>skim.impact.severity);
  const ground = flying(approach(()=>0,4));
  ground.liftSpeed=-27;
  updateFlight(ground,{},.25);
  assert.equal(ground.impact.kind,'hard');
  assert.equal(ground.impact.surface,'ground');
  const f = flying(COURSES[1]);
  f.d=2450; f.x=f.course.riverCenter(f.d); f.y=f.course.riverHeight(f.d)+1;
  updateFlight(f,{},1/90);
  assert.equal(f.impact.kind,'lava');
  assert.equal(f.impact.surface,'lava');
  startFlight(f);
  assert.equal(f.impact,null);
});

test('head-on arch hit reports the incoming normal speed; an open hole remains flyable', () => {
  const course = COURSES[1], arch = course.arches[0], gate = course.gates[4];
  for (const [offset,kind] of [[33,'hard'],[0,null]]) {
    const f = flying(course);
    f.d=arch.d-arch.depth/2-.1; f.x=gate.x; f.y=gate.y+offset;
    updateFlight(f,{},1/60);
    assert.equal(f.impact?.kind??null,kind);
    if (kind) {
      assert.equal(f.impact.surface,'arch');
      assert.ok(f.impact.normalSpeed>30);
    }
  }
});

test('fast or abrupt movements provide bounded directional feedback, and neutral glide quiets down', () => {
  const f=flying(COURSES[0],'advanced');
  updateFlight(f,{},.5);
  assert.ok(f.feedback.maneuver<.01);
  updateFlight(f,{turn:-1,wingDriven:true},.14);
  assert.ok(f.feedback.maneuver>.35);
  assert.ok(f.feedback.side<0);
  updateFlight(f,{turn:1,pitch:-1,wingDriven:true},1);
  assert.ok(f.feedback.speed>.35);
  assert.ok(f.feedback.side>0);
  for (const key of ['maneuver','speed']) assert.ok(f.feedback[key]>=0 && f.feedback[key]<=1);
  startFlight(f);
  updateFlight(f,{},.1);
  assert.ok(f.feedback.maneuver<.01);
  assert.ok(f.feedback.speed<.12);
});
