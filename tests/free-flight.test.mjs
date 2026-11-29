import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,deployParachute,finishCanopy,flightDistance,groundAt,resetFlight,setFlightActivity,setFlightMode,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import {freeExitLabel,freeGlideRatio} from '../docs/free-flight.mjs';
import {loadCourseModel} from '../docs/course-guide.mjs';
import {createTrackedPilot,createTrackedControls} from './tracked-pilot.mjs';
import {rhineBridge} from '../docs/geodata/ruinaulta-bridge.mjs';

const ids=['silbergrat','feuerschlund','muerrenfluh','viamala','ruinaulta','caille'];
const models=Object.fromEntries(await Promise.all(ids.map(async id=>[id,await loadCourseModel(id)])));
function flight(id,exit='hoch',mode='advanced',assist=false){
  const f=createFlight(models[id],mode);assert.equal(setFlightActivity(f,'free',exit,assist),true);
  startFlight(f);return f;
}
function run(f,seconds,command={},hz=72){
  for(let i=0;i<Math.round(seconds*hz)&&['flying','canopy'].includes(f.phase);i++)updateFlight(f,command,1/hz);
}
test('each landscape has two distinct model-grounded exits; readiness, pause and retries preserve the chosen activity',()=>{
  for(const id of ids){
    const c=models[id], f=createFlight(c);
    const sites=['hoch','passage'].map(exit=>{
      assert.equal(setFlightActivity(f,'free',exit,true),true);
      assert.equal(f.heightAssist,['viamala','ruinaulta'].includes(id));
      const upperLimit=c.id==='caille' && exit==='hoch'?360:320;
      assert.ok(f.clearance>=35 && f.clearance<upperLimit);
      assert.ok(Math.abs(f.clearance-(f.y-groundAt(c,f.x,f.d)))<1e-8);
      const state=[f.x,f.y,f.d,f.heading,freeExitLabel(c,exit)];
      startFlight(f);run(f,.8);
      assert.equal(setFlightActivity(f,'gates'),false);
      togglePause(f);const pos=[f.x,f.y,f.d,f.heading];assert.equal(setFlightMode(f,'beginner'),true);run(f,1);assert.deepEqual([f.x,f.y,f.d,f.heading],pos);
      togglePause(f);resetFlight(f);
      assert.deepEqual([f.x,f.y,f.d,f.heading,freeExitLabel(c,f.exitId)],state);
      assert.equal(f.activity,'free');assert.equal(f.freeDistance,0);
      return state;
    });
    assert.notEqual(sites[0][4],sites[1][4]);assert.ok(sites[0][1]>sites[1][1]+130);
    assert.equal(setFlightActivity(f,'gates','passage'),true);assert.equal(f.heightAssist,false);
    assert.equal(f.d,c.glideRoute?.start.d??0);assert.equal(f.activity,'gates');
  }
});

test('neutral still-air glide and optional sink assistance never pull the pilot back toward the course',()=>{
  const a=flight('ruinaulta'),b=flight('ruinaulta','hoch','advanced',true);
  const x=a.x,d=a.d,y=a.y,heading=a.heading;
  for(const f of [a,b])run(f,6);
  assert.ok(Math.abs(freeGlideRatio(a)-2.8)<1e-8);
  assert.ok(Math.abs(freeGlideRatio(b)-8)<1e-8);
  assert.ok(Math.abs(a.freeDrop*.35-b.freeDrop)<1e-7);
  assert.ok(Math.abs(a.x-b.x)<1e-7 && Math.abs(a.d-b.d)<1e-7);
  assert.ok(Math.abs(Math.atan2(a.x-x,a.d-d)-heading)<1e-8);
  assert.ok(Math.abs(a.freeDistance-Math.hypot(a.x-x,a.d-d))<1e-7);
  assert.equal(a.freeDrop,y-a.y);assert.equal(a.hits,0);assert.equal(a.passed,0);
  assert.equal(flightDistance(a),a.freeDistance);
  const elevated=flight('ruinaulta');elevated.y+=160;run(elevated,6);
  assert.ok(Math.abs(elevated.y-a.y-160)<1e-7);
  assert.equal(setFlightActivity(createFlight(models.silbergrat),'glide'),false);
});

test('accelerating and flaring exchange height and airspeed, while banking costs altitude',()=>{
  const fly=(pitch,turn=0)=>{
    const f=flight('muerrenfluh');f.y+=1250;
    const e0=9.81*f.y+f.freeAirSpeed**2/2;
    const input=createTrackedPilot();
    for(let i=0;i<72*12;i++)updateFlight(f,input(turn,pitch,72),1/72);
    const endEnergy=9.81*f.y+f.freeAirSpeed**2/2;
    assert.ok(endEnergy<e0);return f;
  };
  const open=fly(1),tuck=fly(-1),level=fly(0),bank=fly(0,1);
  assert.ok(tuck.speed>open.speed+13);
  assert.ok(tuck.y<open.y-75);assert.ok(bank.y<level.y-30);
  const startY=tuck.y,startSpeed=tuck.freeAirSpeed,energy=9.81*startY+startSpeed**2/2;
  run(tuck,3,{pitch:1});
  assert.ok(tuck.freeAirSpeed<startSpeed);
  assert.ok(9.81*tuck.y+tuck.freeAirSpeed**2/2<energy);
});

test('measured lateral span changes drag, and head pitch changes speed and flight angle at a fixed span',()=>{
  function fly(reach,tilt){
    const f=flight('muerrenfluh'),grips=createTrackedControls();f.y+=1100;
    for(let frame=0;frame<4*72;frame++)updateFlight(f,grips(reach,tilt,0,72),1/72);
    return f;
  }
  const folded=fly(0,0),narrow=fly(.2,0),wide=fly(.4,0);
  assert.ok(folded.freeAirSpeed>narrow.freeAirSpeed+1 && narrow.freeAirSpeed>wide.freeAirSpeed+2);
  const dive=fly(.2,-22),flare=fly(.2,22);
  assert.ok(dive.freeAirSpeed>narrow.freeAirSpeed+3 && narrow.freeAirSpeed>flare.freeAirSpeed+3);
  assert.ok(dive.freeAngle<narrow.freeAngle-.12 && flare.freeAngle>narrow.freeAngle+.12);
});

const circleCases={silbergrat:[21,-1],feuerschlund:[18,-1],muerrenfluh:[21,-1],viamala:[18,1],ruinaulta:[9,1]};
for(const [id,[lead,turn]] of Object.entries(circleCases)){
  test(id+' high exit can fly a real 360-degree turn with tracked arms and no height assist',()=>{
    const results=[];
    for(const hz of [30,72,90]){
      const f=flight(id),pose=createTrackedPilot();run(f,lead,{},hz);
      const yaw=f.heading,x0=f.x,d0=f.d,startDistance=f.freeDistance;
      let backward=false;
      while(f.phase==='flying' && Math.abs(f.heading-yaw)<2*Math.PI && f.elapsed<lead+25){
        updateFlight(f,pose(turn,0,hz),1/hz);
        if(f.velocity.d<0)backward=true;
      }
      assert.ok(backward);assert.equal(f.phase,'flying');
      assert.ok(Math.abs(f.heading-yaw)>=2*Math.PI);assert.ok(f.clearance>16);
      assert.ok(f.freeDistance-startDistance>Math.hypot(f.x-x0,f.d-d0)+200);
      results.push(f.elapsed);
    }
    assert.ok(Math.max(...results)-Math.min(...results)<.12);
  });
}

test('flying back across the finish does not deploy; free canopy freezes wingsuit metrics and does not steer home',()=>{
  const f=flight('muerrenfluh','passage');
  f.d=f.course.length+35;f.y+=500;f.heading=Math.PI;
  const startD=f.d;
  run(f,2);
  assert.ok(f.d<f.course.length);assert.ok(f.d<startD-60);assert.equal(f.phase,'flying');
  assert.equal(deployParachute(f,'finish'),false);
  assert.equal(deployParachute(f),true);assert.equal(deployParachute(f),false);
  const stats=[f.freeDistance,f.freeDrop,f.elapsed],heading=f.canopy.heading;
  f.d=-160;
  run(f,3);
  assert.equal(f.canopy.open,1);assert.equal(f.canopy.heading,heading);
  assert.deepEqual([f.freeDistance,f.freeDrop,f.elapsed],stats);assert.equal(flightDistance(f),stats[0]);
  assert.equal(freeGlideRatio(f),null);assert.equal(finishCanopy(f),true);
});

test('a whole turn, manual deployment and actual landing are possible on the Mürrenfluh terrain',()=>{
  const f=flight('muerrenfluh','passage');
  run(f,10);const yaw=f.heading;
  while(f.phase==='flying' && f.heading-yaw<2*Math.PI)updateFlight(f,{turn:1},1/72);
  assert.equal(f.phase,'flying');assert.ok(f.clearance>90);
  deployParachute(f);run(f,135);assert.equal(f.phase,'finished');assert.equal(f.canopy.outcome,'landed');
});

test('map warning precedes a regular ending at the surveyed edge, in either direction and under canopy',()=>{
  const f0=flight('muerrenfluh');
  const west=2632001+20,north=1156300;
  const solve=(f,e)=>f.course.geo.toLocal(e,north);
  for(const canopy of [false,true]){
    const f=flight('muerrenfluh'),p=solve(f,west+52),q=solve(f,west+51);
    f.x=p.x;f.d=p.d;f.y=f.freeStartY=4000;
    f.heading=Math.atan2(q.x-p.x,q.d-p.d);
    f.velocity={x:40*(q.x-p.x),y:-9,d:40*(q.d-p.d)};
    if(canopy)deployParachute(f);
    updateFlight(f,{},1/72);assert.equal(f.boundaryWarning,true);
    if(!canopy){f.heading+=Math.PI;updateFlight(f,{},1/72);assert.equal(f.boundaryWarning,false);f.heading-=Math.PI;}
    run(f,12);assert.equal(f.phase,'finished');assert.equal(f.freeEnd,'boundary');assert.equal(f.impact,null);
    const end=f.course.geo.toLV95(f.x,f.d);
    assert.ok(Math.abs(end.e-west)<.002);
    if(canopy)assert.equal(f.canopy.outcome,'boundary');
  }
  assert.equal(f0.boundaryWarning,false);
});

test('both sides of a rock arch and the rail bridge remain solid in free wingsuit and canopy flight',()=>{
  for(const canopy of [false,true])for(const dir of [-1,1]){
    const f=flight('feuerschlund','passage'),arch=f.course.arches[0],g=f.course.gates.find(x=>x.d===arch.d);
    Object.assign(f,{d:arch.d-dir*(arch.depth/2+.05),x:g.x,y:g.y+33,heading:dir>0?0:Math.PI,velocity:{x:0,y:-2,d:dir*30}});
    if(canopy)deployParachute(f);
    updateFlight(f,{},1/30);assert.equal(f.phase,'crashed');assert.equal(f.impact.surface,'arch');
  }
  for(const canopy of [false,true]){
    const f=flight('ruinaulta'),p=f.course.geo.toLocal((rhineBridge.west[0]+rhineBridge.east[0])/2,(rhineBridge.west[1]+rhineBridge.east[1])/2);
    Object.assign(f,{x:p.x,d:p.d,y:629,heading:Math.PI});
    if(canopy)deployParachute(f);
    updateFlight(f,{},1/30);assert.equal(f.phase,'crashed');assert.equal(f.impact.surface,'bridge');
  }
});
