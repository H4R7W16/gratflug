import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightReplay} from '../docs/flight-replay.mjs';
import {COURSES,createFlight,deployParachute,setFlightActivity,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';

const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} should equal ${y}`);
function flight(exit='hoch'){
  const f=createFlight(COURSES[0]);
  setFlightActivity(f,'free',exit);
  startFlight(f);
  return f;
}

test('replays a real flight through the canopy and touchdown or collision using simulation time only',()=>{
  const r=createFlightReplay(),f=flight('passage'),pose={leftOpen:.3,headPitchDegrees:14};
  const start={x:f.x,y:f.y,d:f.d},out=Object.create(f);
  assert.equal(r.sample(0,out),null);
  r.begin(f,pose);
  for(let i=0;i<18;i++){updateFlight(f,{turn:.24,pitch:.1},1/60);r.record(f,pose,1/60);}
  const wing={t:f.elapsed,x:f.x,y:f.y,d:f.d};
  togglePause(f);r.record(f,pose,30);togglePause(f);
  assert.ok(deployParachute(f));r.record(f,pose,0);
  for(let i=0;i<60*160&&f.phase==='canopy';i++){
    updateFlight(f,{turn:.25},1/60);r.record(f,pose,1/60);
  }
  assert.equal(f.phase,'finished');assert.equal(f.canopy.outcome,'landed');
  r.finish(f,pose);r.finish(f,pose);
  assert.ok(r.available);
  near(r.duration,f.elapsed+f.canopy.elapsed);
  r.sample(0,out);assert.equal(out.course,COURSES[0]);assert.equal(out.activity,'free');assert.equal(out.exitId,'passage');
  near(out.x,start.x);near(out.y,start.y);near(out.d,start.d);
  assert.equal(out.canopy,null);assert.equal(out.phase,'flying');
  r.sample(wing.t-.0001,out);assert.equal(out.phase,'flying');assert.equal(out.canopy,null);
  r.sample(wing.t,out);near(out.x,wing.x);near(out.y,wing.y);near(out.d,wing.d);
  assert.equal(out.phase,'canopy');assert.equal(out.canopy.open,0);assert.equal(out.canopy.reason,'manual');
  r.sample(wing.t+.4,out);assert.ok(out.canopy.open>0&&out.canopy.open<1);
  r.sample(wing.t+2.4,out);
  assert.ok(out.canopy.rightBrake>.24 && out.canopy.leftBrake===0);
  const endPose=r.sample(r.duration+10,out);assert.equal(endPose.leftOpen,.3);
  near(out.x,f.x);near(out.d,f.d);near(out.y,f.y);
  assert.equal(out.phase,f.phase);assert.equal(out.canopy.outcome,f.canopy.outcome);
  assert.equal(out.impact?.surface,f.impact?.surface);assert.notEqual(out.canopy,f.canopy);
});

test('rewinding restores the old gates, shortest yaw, calibrated arms and head without touching live objects',()=>{
  const r=createFlightReplay(),f=flight();
  Object.assign(f,{activity:'gates',heading:179*Math.PI/180,gateResults:[null,null]});
  const pose={leftArmAngle:.1,rightArmDepth:.4,leftOpen:.2,leftRise:.3,rightSweep:.4,headRollDegrees:-20};
  r.begin(f,pose);
  f.x+=10;f.elapsed=.05;f.heading=-179*Math.PI/180;
  Object.assign(pose,{leftArmAngle:.7,rightArmDepth:.8,leftOpen:.8,headRollDegrees:20});
  r.record(f,pose,.05);
  f.elapsed=.064;f.gateResults[0]=true;f.passed=1;f.hits=1;r.record(f,pose,.014);
  f.elapsed=.11;f.gateResults[1]=false;f.passed=2;r.record(f,pose,.046);
  Object.assign(f,{phase:'crashed',elapsed:.123,impact:{kind:'hard',surface:'wall',normalSpeed:31}});
  r.finish(f,pose);
  const out=Object.create(f),interpolated=r.sample(.025,out);
  near(Math.abs(out.heading),Math.PI);near(interpolated.leftArmAngle,.4);near(interpolated.rightArmDepth,.6);
  near(interpolated.leftOpen,.5);near(interpolated.headRollDegrees,0);near(interpolated.rightSweep,.4);
  assert.equal(interpolated.headPitchDegrees,undefined);
  pose.leftArmAngle=2;f.gateResults[0]=false;
  r.sample(.1,out);assert.deepEqual(out.gateResults,[true,null]);assert.equal(out.passed,1);
  r.sample(100,out);assert.equal(out.phase,'crashed');assert.equal(out.impact.surface,'wall');
  assert.notEqual(out.impact,f.impact);assert.deepEqual(out.gateResults,[true,false]);
  r.sample(0,out);assert.deepEqual(out.gateResults,[null,null]);assert.equal(out.impact,null);
  assert.deepEqual(f.gateResults,[false,false]);assert.equal(f.impact.surface,'wall');
});

test('ignores briefing and paused sessions, and can clear or replace a completed recording',()=>{
  const r=createFlightReplay(),f=flight(),out={};
  r.begin({...f,phase:'ready'});r.record({...f,phase:'paused'}, {},100);
  assert.equal(r.available,false);assert.equal(r.duration,0);
  r.begin(f);f.phase='crashed';r.finish(f,{leftOpen:.3});
  assert.ok(r.available);assert.equal(r.sample(0,out).leftOpen,.3);assert.equal(out.phase,'crashed');
  const other=flight();r.begin(other);assert.equal(r.available,false);
  other.elapsed=1;other.phase='finished';r.finish(other);
  assert.equal(r.duration,1);assert.equal(r.sample(0,out).leftOpen,undefined);
  r.clear();assert.equal(r.duration,0);assert.equal(r.available,false);assert.equal(r.sample(0,out),null);
});

test('adaptive decimation retains the beginning, exact gate change, canopy opening and last frame',()=>{
  const r=createFlightReplay(),f=flight(),out={};
  f.gateResults=[null];r.begin(f);
  const x0=f.x;for(let i=1;i<=12000;i++){
    f.elapsed=i*.05;f.x=x0+f.elapsed*3;
    if(i===137){f.passed=1;f.hits=1;f.gateResults[0]=true;}
    r.record(f,{},.05);
  }
  deployParachute(f);r.record(f,{},0);
  f.canopy.elapsed=.02;f.canopy.open=.03;f.x+=.06;f.phase='crashed';
  r.finish(f,{});
  near(r.duration,600.02);
  for(const t of [0,3.261,35.557,399.95,599.99]){r.sample(t,out);near(out.x,x0+3*t,1e-5);}
  r.sample(6.849,out);assert.deepEqual(out.gateResults,[null]);r.sample(6.85+1e-8,out);assert.deepEqual(out.gateResults,[true]);
  r.sample(599.99,out);assert.equal(out.phase,'flying');r.sample(600,out);assert.equal(out.phase,'canopy');
  r.sample(r.duration,out);assert.equal(out.phase,'crashed');near(out.x,f.x);near(out.canopy.open,.03);
});
