import test from 'node:test';
import assert from 'node:assert/strict';
import {courseDistance, createFlight, deployParachute, startFlight, updateFlight} from '../docs/flight.mjs';
import {viamalaCourse as course} from '../docs/viamala-course.mjs';
import {createTestPilot} from './viamala-pilot.mjs';
import {createTrackedPilot} from './tracked-pilot.mjs';
import {setFlightMode,togglePause} from '../docs/flight.mjs';
import {elevation} from '../docs/geodata/viamala-dem.mjs';

const heading=d=>Math.atan2(course.routeCenter(d+3)-course.routeCenter(d-3),6);
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
function newFlight(mode){
  const f=createFlight(course,mode);
  startFlight(f);
  return f;
}
function openingAt(d,sign){
  const x=course.routeCenter(d), y=course.routeAltitude(d), angle=heading(d);
  for(let m=.25;m<=80;m+=.25){
    const floor=course.terrainHeight(x+sign*m*Math.cos(angle),d-sign*m*Math.sin(angle));
    if(y-floor<=1.4)return m;
  }
  return 80;
}
test('LV95 ground, travelled distance and scale through the Viamala meanders',()=>{
  assert.deepEqual(course.geo.toLocal(2753940,1169360),{x:0,d:0});
  assert.deepEqual(course.geo.toLV95(-99.5,417),{e:2753840.5,n:1169777});
  assert.equal(course.terrainHeight(-99.5,417),elevation(2753840.5,1169777));
  assert.equal(courseDistance(course,0),0);
  assert.ok(courseDistance(course,course.length)>1850 && course.geo.planLength<1870);
  assert.equal(courseDistance(course,course.length+240),course.geo.planLength);
  for(let d=15;d<course.length;d+=15){
    assert.ok(courseDistance(course,d)-courseDistance(course,d-15)>=14.999);
  }
  // Passage widths are measured across the DEM at the virtual flight height.
  const narrow=openingAt(420,-1)+openingAt(420,1);
  assert.ok(narrow>=2 && narrow<4.5,String(narrow));
  assert.ok(heading(835)<-.25 && heading(865)>.90);
  assert.ok(heading(1358)>.28 && heading(1382)<-.45);
  assert.ok(openingAt(80,-1)+openingAt(80,1)>45);
});

test('every rotated gate and its luminous border clear the solid sampled terrain',()=>{
  assert.equal(course.gates.length,16);
  let last=0;
  for(const gate of course.gates){
    assert.ok(gate.d>last && gate.d<course.length);
    last=gate.d;
    for(let i=-40;i<=40;i++){
      const q=i/40, s=q*(gate.radius+.35);
      const base=gate.y-(gate.radius+.35)*Math.sqrt(1-q*q);
      const floor=course.terrainHeight(gate.x+s*Math.cos(gate.heading),gate.d-s*Math.sin(gate.heading));
      assert.ok(base-floor>1.4,'ring at '+gate.d.toFixed(1));
    }
  }
});

// The test pilot can see the next gate and the wall ahead. It only sends the
// same bounded turn/pitch input as the keyboard or pair of tracked arms.
function pilot(f){
  const g=course.gates[f.passed];
  if(!g)return 0;
  const offset=(f.x-course.routeCenter(f.d))*Math.cos(heading(f.d));
  const target=(g.x-course.routeCenter(g.d))*Math.cos(g.heading);
  const remaining=courseDistance(course,g.d)-courseDistance(course,f.d);
  let safeTarget=target*clamp((42-remaining)/15,0,1);
  for(const ahead of [0,5,10,15]){
    const d=f.d+ahead, cos=Math.cos(heading(d));
    while(Math.abs(safeTarget)>.2 && course.terrainHeight(course.routeCenter(d)+safeTarget/cos,d)+3>course.routeAltitude(d)){
      safeTarget*=.8;
    }
  }
  return clamp((safeTarget-offset)*.17-f.sideSpeed*.027,-1,1);
}
function fly(mode,hz,wingDriven,guided){
  const f=newFlight(mode), dt=1/hz;
  let lowest=1000, near=0, samples=0, seconds=0;
  while(f.phase==='flying' && seconds<110){
    const prev={x:f.x,y:f.y,d:f.d,heading:f.heading};
    updateFlight(f,{turn:guided?pilot(f):0,pitch:0,wingDriven},dt);
    const displacement=Math.hypot(f.x-prev.x,f.d-prev.d,f.y-prev.y);
    assert.ok(displacement<=50*dt,'motion jump at '+f.d);
    assert.ok(Math.abs(f.heading-prev.heading)<1.49*dt,'view yaw at '+f.d);
    if(f.phase==='flying'){
      lowest=Math.min(lowest,f.clearance);
      near+=Number(f.clearance<15);
      samples++;
    }
    seconds+=dt;
  }
  assert.equal(f.phase,'canopy','failed at '+f.d);
  assert.equal(f.canopy.reason,'finish');
  assert.equal(f.d,course.length);
  assert.ok(lowest>2 && lowest<8 && near/samples>.52);
  const scored=f.hits;
  for(let i=0;i<15*hz && f.phase==='canopy';i++)updateFlight(f,{},dt);
  assert.equal(f.canopy.outcome,'landed','contact at '+f.d);
  assert.equal(f.impact.surface,'ground');
  assert.ok(f.d>1725 && f.d<1745);
  return scored;
}
{
  const mode='beginner';
  for(const hz of [30,72,90]){
    for(const wings of [false,true]){
      test(mode+' '+hz+' Hz '+(wings?'tracked arms':'stick')+' changes the racing line and reaches the gravel bank',()=>{
        assert.equal(fly(mode,hz,wings,false),10);
        assert.equal(fly(mode,hz,wings,true),course.gates.length);
      });
    }
  }
}
test('steering toward rock contacts its wall and a deployment on request takes over immediately',()=>{
  for(const wingDriven of [false,true]){
    const f=newFlight('beginner');
    for(let frame=0;frame<72*10 && f.phase==='flying';frame++){
      updateFlight(f,{turn:f.d>80?1:0,wingDriven},1/72);
    }
    assert.equal(f.phase,'crashed');
    assert.equal(f.impact.surface,'wall');
    assert.ok(f.d>85 && f.d<105);
    const manual=newFlight('advanced');
    updateFlight(manual,{pitch:-.3,wingDriven},.4);
    const before={x:manual.x,y:manual.y,d:manual.d};
    assert.equal(deployParachute(manual),true);
    assert.equal(manual.canopy.reason,'manual');
    assert.equal(manual.x,before.x);assert.equal(manual.y,before.y);assert.equal(manual.d,before.d);
  }
});

test('both bends have distinct playable inside and outside lines with small bank inputs',()=>{
  {
  const mode='beginner';
    for(const station of [865,1382]){
      const offsets=[];
      for(const sign of [-1,1]){
        const f=newFlight(mode);
        while(f.phase==='flying' && f.d<station){
          updateFlight(f,{turn:f.d>station-22 ? sign*.12 : 0,wingDriven:true},1/72);
        }
        assert.equal(f.phase,'flying');
        assert.ok(f.clearance>3);
        offsets.push((f.x-course.routeCenter(f.d))*Math.cos(heading(f.d)));
      }
      assert.ok(offsets[0]<-1 && offsets[1]>1 && offsets[1]-offsets[0]>2.5);
    }
    const open=newFlight(mode), dive=newFlight(mode);
    for(let i=0;i<72;i++){
      updateFlight(open,{pitch:.35,wingDriven:true},1/72);
      updateFlight(dive,{pitch:-.35,wingDriven:true},1/72);
    }
    assert.ok(open.y-course.routeAltitude(open.d)>dive.y-course.routeAltitude(dive.d)+1.5);
  }
});


function followCourse(hz,scheme,fast=false) {
  const f=newFlight('advanced'), command=createTestPilot(scheme,hz,fast);
  for(let frame=0;frame<90*hz && f.phase==='flying';frame++){
    const {x,y,d}=f;
    updateFlight(f,command(f),1/hz);
    assert.ok(Math.hypot(x-f.x,y-f.y,d-f.d)<68/hz,'position jump at '+d);
  }
  assert.equal(f.phase,'canopy','contact before finish at '+f.d);
  assert.equal(f.d,course.length);
  assert.equal(f.canopy.reason,'finish');
  assert.equal(f.hits,course.gates.length);
  const arrival=f.canopy.horizontalSpeed;
  for(let i=0;i<20*hz && f.phase==='canopy';i++)updateFlight(f,{},1/hz);
  assert.equal(f.canopy.outcome,'landed','landing at '+f.d);
  assert.equal(f.impact.surface,'ground');
  return {arrival,seconds:f.elapsed};
}
for(const hz of [30,72,90]){
  for(const scheme of ['arms','stick','keys']){
    test('Viamala Advanced: ten control decisions per second, '+scheme+', '+hz+' Hz, all gates and parachute',()=>{
      const {seconds}=followCourse(hz,scheme);
      assert.ok(seconds>53 && seconds<72);
    });
  }
}
test('extreme: independent head pitch and arm drag clear the 16 Viamala gates and land at three frame rates',()=>{
  for(const hz of [30,72,90]){
    const f=newFlight('extreme'),pilot=createTestPilot('stick',hz);
    while(f.phase==='flying' && f.elapsed<70){
      // Watch the same line ten times per second. Use the arms to brake for
      // a bend while keeping the head flatter above the narrow ring.
      const {turn,pitch}=pilot(f);
      updateFlight(f,{turn:.70*turn,pitch:.36*pitch,wingArea:(1+pitch)/2},1/hz);
    }
    assert.equal(f.hits,course.gates.length);
    assert.equal(f.canopy?.reason,'finish');
    assert.ok(f.elapsed>45 && f.elapsed<50);
    for(let i=0;i<35*hz && f.phase==='canopy';i++)updateFlight(f,{},1/hz);
    assert.equal(f.canopy.outcome,'landed');
  }
});

test('Viamala Advanced: higher incoming speed is carried into automatic opening and landing',()=>{
  const slow=followCourse(72,'arms'), fast=followCourse(72,'arms',true);
  assert.ok(fast.arrival>44 && fast.arrival>slow.arrival+12);
});

test('symmetric arm spread brakes and tucking accelerates on the same approach',()=>{
  const speeds=[];
  for(const openness of [0,.5,1]){
    const f=newFlight('advanced');
    const arms=createTrackedPilot();
    for(let i=0;i<72;i++)updateFlight(f,arms(0,0,72,openness),1/72);
    assert.equal(f.phase,'flying');
    speeds.push(Math.hypot(f.velocity.x,f.velocity.d));
  }
  assert.ok(speeds[0]>speeds[1]+5 && speeds[1]>speeds[2]+6,'closed, neutral, open: '+speeds);
});
test('neutral arms can carry an Advanced pilot outside the early bend',()=>{
  for(const hz of [30,72,90]){
    const f=newFlight('advanced');
    for(let i=0;i<10*hz && f.phase==='flying';i++)updateFlight(f,{},1/hz);
    assert.equal(f.phase,'crashed');
    assert.equal(f.impact.surface,'wall');
    assert.ok(f.d>115 && f.d<155);
  }
});
test('pausing and changing mode preserves momentum and position on the next step',()=>{
  const f=newFlight('beginner');
  for(let i=0;i<80;i++)updateFlight(f,{},1/72);
  for(const mode of ['advanced','beginner']){
    assert.equal(setFlightMode(f,mode),false);
    togglePause(f);
    const before={x:f.x,y:f.y,d:f.d,speed:f.speed};
    assert.equal(setFlightMode(f,mode),true);
    updateFlight(f,{turn:1,pitch:1},1);
    assert.deepEqual({x:f.x,y:f.y,d:f.d,speed:f.speed},before);
    togglePause(f);
    updateFlight(f,{},1/72);
    assert.equal(f.phase,'flying');
    assert.ok(f.d>before.d && Math.hypot(f.x-before.x,f.y-before.y,f.d-before.d)<.86);
    assert.ok(Math.abs(f.speed-before.speed)<.8);
  }
});
test('a sub-metre crest between clear endpoints stops a fast crossing on its first DEM triangle',()=>{
  const {sweptGroundTime}=course.corridor.extreme;
  const x=-91.954,d=399.3,dx=.82,dd=.48,y=835.8;
  const start=y-course.terrainHeight(x,d),end=y-course.terrainHeight(x+dx,d+dd);
  assert.ok(start>1.4 && end>1.4);
  const hit=sweptGroundTime(x,y,d,x+dx,y,d+dd,1.4,end);
  assert.ok(hit>0 && hit<.5);
  assert.ok(Math.abs(y-course.terrainHeight(x+hit*dx,d+hit*dd)-1.4)<.00001);
  assert.equal(sweptGroundTime(x,y+4,d,x+dx,y+4,d+dd,1.4,end+4),Infinity);
  const vertical=sweptGroundTime(x,y+4,d,x,y-18,d,1.4,start-18);
  assert.ok(vertical>0 && vertical<1);
  assert.ok(Math.abs(y+4-22*vertical-course.terrainHeight(x,d)-1.4)<1e-7);
});
