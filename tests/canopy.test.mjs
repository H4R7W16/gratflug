import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,createFlight,deployParachute,finishCanopy,groundAt,
  resetFlight,setFlightMode,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import {muerrenCourse} from '../docs/muerren-course.mjs';

const flat={
  id:'flat',length:1000,routeCenter:()=>0,routeAltitude:()=>100,terrainHeight:()=>0,
  gates:[{x:0,y:100,d:30,radius:25},{x:0,y:100,d:80,radius:25}],arches:[],
};

function start(course=flat,mode) {
  const flight=createFlight(course,mode);
  startFlight(flight);
  return flight;
}

function score(f) {
  return [f.elapsed,f.hits,f.passed,[...f.gateResults]];
}

test('manual deployment freezes the wingsuit score and takes time to inflate and slow down',()=>{
  const f=start();
  updateFlight(f,{},1);
  assert.equal(f.hits,1);
  const scoring=score(f), d=f.d, speed=f.travelSpeed;
  assert.equal(deployParachute(f,'finish'),false);
  assert.equal(deployParachute(f),true);
  assert.equal(f.canopy.open,0);
  assert.equal(f.canopy.reason,'manual');
  assert.equal(f.canopy.deploymentDistance,d);
  assert.equal(deployParachute(f),false);
  updateFlight(f,{},1/90);
  assert.ok(f.canopy.open>0 && f.canopy.open<.01);
  assert.ok(f.travelSpeed<speed && f.travelSpeed>speed*.98);
  assert.equal(finishCanopy(f),false);
  updateFlight(f,{},.9);
  assert.ok(f.canopy.open>.48 && f.canopy.open<.6);
  updateFlight(f,{},3);
  assert.equal(f.canopy.open,1);
  assert.ok(f.travelSpeed>8 && f.travelSpeed<15);
  assert.ok(f.d>flat.gates[1].d);
  assert.deepEqual(score(f),scoring);
  assert.equal(finishCanopy(f),true);
  assert.equal(f.canopy.outcome,'skipped');
  assert.equal(f.phase,'finished');
  assert.equal(f.impact,null);
  assert.equal(finishCanopy(f),false);
  assert.equal(deployParachute(f),false);
});

test('a paused deployment resumes at the same point and resets cleanly on a course change',()=>{
  const f=createFlight(flat);
  assert.equal(deployParachute(f),false);
  startFlight(f);
  togglePause(f);
  assert.equal(deployParachute(f),false);
  togglePause(f);
  deployParachute(f);
  updateFlight(f,{},.6);
  togglePause(f);
  const snapshot=JSON.stringify(f);
  updateFlight(f,{turn:1},30);
  assert.equal(JSON.stringify(f),snapshot);
  assert.equal(finishCanopy(f),false);
  assert.equal(f.pausedFrom,'canopy');
  assert.equal(setFlightMode(f,'advanced'),true);
  togglePause(f);
  assert.equal(f.phase,'canopy');
  assert.equal(f.pausedFrom,null);
  assert.equal(setFlightMode(f,'beginner'),false);
  const opening=f.canopy.open;
  updateFlight(f,{},.15);
  assert.ok(f.canopy.open>opening);
  startFlight(f);
  assert.equal(f.phase,'flying');
  assert.equal(f.canopy,null);
  assert.equal(f.velocity,null);
  assert.equal(f.mode,'advanced');
  assert.equal(f.passed,0);
  deployParachute(f);
  togglePause(f);
  resetFlight(f,COURSES[0]);
  assert.equal(f.course,COURSES[0]);
  assert.equal(f.phase,'ready');
  assert.equal(f.pausedFrom,null);
  assert.equal(f.canopy,null);
});

test('open canopy responds to steering and braking and can land early on the actual ground',()=>{
  function run(turn,pitch) {
    const f=start();
    deployParachute(f);
    updateFlight(f,{},2.5);
    const at=f.y;
    updateFlight(f,{turn,pitch},1.6);
    assert.ok(f.y<at);
    return f;
  }
  const left=run(-.75,0), right=run(.75,0), braked=run(.75,1);
  assert.ok(left.x<-2 && right.x>2);
  assert.ok(left.roll<0 && right.roll>0);
  assert.ok(braked.travelSpeed<right.travelSpeed);
  assert.ok(braked.y>right.y);
  updateFlight(right,{},60);
  assert.equal(right.phase,'finished');
  assert.equal(right.canopy.outcome,'landed');
  assert.equal(right.canopy.reason,'manual');
  assert.equal(right.passed,0);
  assert.equal(right.y,flat.terrainHeight(right.x,right.d)+1.4);
  assert.equal(right.impact.surface,'ground');
  assert.equal(right.travelSpeed,0);
});

test('crossing the finish enters canopy exactly once and the unsteered approach lands on all three courses',()=>{
  for (const course of [...COURSES,muerrenCourse]) {
    const f=start(course);
    for(let i=0;i<10000 && f.phase==='flying';i++) updateFlight(f,{},1/60);
    assert.equal(f.phase,'canopy',course.id);
    assert.equal(f.canopy.reason,'finish');
    assert.equal(f.canopy.open,0);
    assert.equal(f.canopy.deploymentDistance,course.length);
    const scoring=score(f);
    assert.equal(deployParachute(f),false);
    let maxDistance=f.d;
    for(let i=0;i<15000 && f.phase==='canopy';i++) {
      updateFlight(f,{},1/60);
      maxDistance=Math.max(maxDistance,f.d);
    }
    assert.equal(f.phase,'finished',course.id);
    assert.equal(f.canopy.outcome,'landed',course.id);
    assert.ok(f.canopy.elapsed>5 && f.canopy.elapsed<210);
    assert.equal(f.impact.surface,'ground');
    assert.equal(f.y,groundAt(course,f.x,f.d)+1.4);
    assert.deepEqual(score(f),scoring);
    assert.ok(maxDistance<course.length+300);
  }
});

test('low deployment keeps ground, lava and basalt arch collisions active',()=>{
  const falling=start({...flat,routeAltitude:()=>1.7});
  falling.velocity={x:0,y:-26,d:36};
  deployParachute(falling);
  updateFlight(falling,{},1/30);
  assert.equal(falling.phase,'crashed');
  assert.equal(falling.canopy.outcome,'impact');
  assert.equal(falling.impact.kind,'hard');
  assert.equal(falling.crashReason,'terrain');

  const course=COURSES[1], lava=start(course);
  lava.d=2450; lava.x=course.riverCenter(lava.d); lava.y=course.riverHeight(lava.d)+1.5;
  lava.velocity={x:0,y:-8,d:20};
  deployParachute(lava);
  updateFlight(lava,{},1/30);
  assert.equal(lava.phase,'crashed');
  assert.equal(lava.canopy.outcome,'impact');
  assert.equal(lava.impact.surface,'lava');

  const arch=course.arches[0], gate=course.gates.find(g=>g.d===arch.d);
  for (const direction of [-1,1]) {
    const f=start(course);
    f.d=arch.d-direction*(arch.depth/2+.06);
    f.x=gate.x; f.y=gate.y+35;
    f.velocity={x:0,y:0,d:direction*20};
    deployParachute(f);
    updateFlight(f,{},1/30);
    assert.equal(f.phase,'crashed');
    assert.equal(f.canopy.outcome,'impact');
    assert.equal(f.impact.surface,'arch');
  }
});

test('a guided 11-ring Silbergrat approach lands under the open canopy on the valley floor',()=>{
  const course=COURSES[0];
  for (const mode of ['beginner','advanced','extreme']) {
    const f=start(course,mode);
    for (let i=0;i<16000 && f.phase==='flying';i++) {
      const gate=course.gates[f.passed];
      const turn=gate?(gate.x-course.routeCenter(gate.d)-f.x+course.routeCenter(f.d))*.085:0;
      const pitch=gate?(gate.y-course.routeAltitude(gate.d)-f.y+course.routeAltitude(f.d))*.12:0;
      updateFlight(f,{turn,pitch,wingDriven:true},1/90);
    }
    assert.equal(f.hits,11);
    assert.equal(f.canopy?.reason,'finish');
    for (let i=0;i<16000 && f.phase==='canopy';i++) updateFlight(f,{},1/90);
    assert.equal(f.canopy.outcome,'landed',mode);
    assert.equal(f.impact.surface,'ground',mode);
  }
});

test('the automatic caldera approach chooses a reachable shore from either side of the finish',()=>{
  const course=COURSES[1];
  for (const steer of [-.35,.35]) {
    const f=start(course,'advanced');
    while (f.phase==='flying') {
      const turn=f.d>course.gates.at(-1).d?steer:0;
      updateFlight(f,{turn,wingDriven:true},1/90);
    }
    assert.equal(f.canopy?.reason,'finish');
    for (let i=0;i<16000 && f.phase==='canopy';i++) updateFlight(f,{},1/90);
    assert.equal(f.canopy.outcome,'landed');
    assert.equal(f.impact.surface,'ground');
    assert.equal(Math.sign(f.x-course.riverCenter(f.d)),Math.sign(steer));
  }
});

test('canopy input drives a separate brake for each side and releases progressively',()=>{
  const f=start();
  deployParachute(f);
  updateFlight(f,{},2);
  updateFlight(f,{turn:-.8},.4);
  assert.ok(f.canopy.leftBrake>.7);
  assert.equal(f.canopy.rightBrake,0);
  updateFlight(f,{turn:.8},.4);
  assert.ok(f.canopy.rightBrake>.7 && f.canopy.leftBrake<.03);
  updateFlight(f,{pitch:.8},.6);
  assert.ok(f.canopy.leftBrake>.5 && Math.abs(f.canopy.leftBrake-f.canopy.rightBrake)<.004);
  updateFlight(f,{},.08);
  assert.ok(f.canopy.leftBrake>.1 && f.canopy.leftBrake<.6);
});
