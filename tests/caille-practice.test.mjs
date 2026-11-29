import assert from 'node:assert/strict';
import test from 'node:test';
import {cailleCourse as course} from '../docs/caille-course.mjs';
import {cailleBridges} from '../docs/caille-bridges.mjs';
import {freeExitOptions} from '../docs/free-flight.mjs';
import {createFlight,deployParachute,resetFlight,setFlightActivity,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import * as results from '../docs/flight-result.mjs';
import {caillePracticeInput} from './caille-practice-pilot.mjs';

const ids=['caquot','charles-albert'];
function start(model=course,exit='versetzt'){
  const f=createFlight(model);
  setFlightActivity(f,'free',exit);
  startFlight(f);
  return f;
}
function dive(f,variant,until=45,hz=72){
  while(f.phase==='flying'&&f.d<until&&f.elapsed<20)updateFlight(f,caillePracticeInput(f,variant),1/hz);
}
function setNear(f,passage,forward=1,height=passage.y){
  const h=course.glideRoute.start.heading+(forward===1?0:Math.PI);
  const x=Math.sin(h),d=Math.cos(h);
  Object.assign(f,{x:passage.x-x*.3,d:passage.d-d*.3,y:height,heading:h,freeAirSpeed:60,freeAngle:0,roll:0});
}
test('the three starts keep their identities and the offset closes during the steered approach',()=>{
  assert.deepEqual(freeExitOptions(course).map(e=>e.id),['hoch','passage','versetzt']);
  const f=start(),old=start(course,'passage'),initial=[f.x,f.d,f.y,f.heading];
  assert.ok(Math.abs(Math.hypot(f.x-old.x,f.d-old.d)-32)<1e-7);
  assert.equal(f.y,old.y);
  const offset=()=>Math.abs(Math.atan2(course.requiredPassages[0].x-f.x,course.requiredPassages[0].d-f.d)-
    Math.atan2(course.requiredPassages[1].x-f.x,course.requiredPassages[1].d-f.d));
  const before=offset();
  let best=Infinity;
  while(f.phase==='flying'&&f.d<-28){
    updateFlight(f,caillePracticeInput(f),1/72);
    if(f.elapsed>3)best=Math.min(best,offset());
  }
  assert.ok(before>.05);
  assert.ok(best<.017);
  resetFlight(f);startFlight(f);
  assert.deepEqual([f.x,f.d,f.y,f.heading],initial);
});
test('each bridge reports its interpolated local point and the two lines move both markers',()=>{
  const points=[];
  for(const kind of ['centered','shifted']){
    const f=start(),hits=[];
    while(f.phase==='flying'&&f.d<45&&f.elapsed<16){
      const from={x:f.x,y:f.y,d:f.d};
      updateFlight(f,caillePracticeInput(f,kind),1/72);
      for(const p of course.requiredPassages){
        const t=p.crossing(from,f);
        if(t===null)continue;
        const q=Object.fromEntries(['x','y','d'].map(k=>[k,from[k]+(f[k]-from[k])*t]));
        const bridge=cailleBridges.find(b=>b.id===p.id);
        hits.push({id:p.id,along:bridge.local(q.x,q.d)[0],y:q.y});
      }
    }
    assert.equal(f.phase,'flying');
    assert.deepEqual(f.freePassages,hits);
    assert.deepEqual(hits.map(p=>p.id),ids);
    assert.equal(f.passageIndex,0);
    assert.equal(f.hits,0);
    points.push(hits);
    assert.ok(deployParachute(f));
    while(f.phase==='canopy'&&f.canopy.elapsed<65)updateFlight(f,{turn:f.canopy.elapsed<4?-.22:0},1/72);
    const report=results.freeBridgeResult(f);
    assert.equal(report.complete,true);
    assert.equal(f.canopy.outcome,'landed');
    assert.deepEqual(report.openings.map(o=>o.point),hits);
    assert.ok(report.openings.every(o=>o.profile.length>10));
  }
  for(let i=0;i<ids.length;i++)assert.ok(Math.abs(points[0][i].along-points[1][i].along)>8);
});

test('reverse, overflight, missing Caquot and an earlier impact cannot complete the free exercise',()=>{
  for(const [passage,heading,height] of [[course.requiredPassages[0],-1], [course.requiredPassages[1],1,700]]){
    const f=start();
    setNear(f,passage,heading,height);
    updateFlight(f,{},1/72);
    assert.deepEqual(f.freePassages,[]);
  }
  const incomplete=start();
  setNear(incomplete,course.requiredPassages[1]);
  updateFlight(incomplete,{},1/72);
  incomplete.phase='finished';
  const result=results.freeBridgeResult(incomplete);
  assert.deepEqual(result.openings.map(o=>o.point?.id),[undefined,'charles-albert']);
  assert.equal(result.complete,false);
  const blocked=start({...course,obstacleContact:()=>({time:.04,nx:1,ny:0,nd:0})});
  setNear(blocked,course.requiredPassages[0]);
  updateFlight(blocked,{},1/72);
  assert.equal(blocked.crashReason,'bridge');
  assert.deepEqual(blocked.freePassages,[]);
});
test('pause and manual parachute opening freeze the points and restart clears the trial',()=>{
  const f=start();
  dive(f,'aligned',-20);
  assert.deepEqual(f.freePassages.map(p=>p.id),['caquot']);
  const previous=structuredClone(f.freePassages),d=f.d;
  togglePause(f);updateFlight(f,{turn:1,pitch:-1},2);
  assert.equal(f.d,d);
  assert.deepEqual(f.freePassages,previous);
  togglePause(f);
  assert.ok(deployParachute(f));
  while(f.phase==='canopy'&&f.canopy.elapsed<65)updateFlight(f,{},1/72);
  assert.equal(results.freeBridgeResult(f).complete,false);
  assert.deepEqual(f.freePassages,previous);
  resetFlight(f);startFlight(f);
  assert.deepEqual(f.freePassages,[]);
});

test('two individually valid points in the wrong order stay visible but do not complete the exercise',()=>{
  const f=start();
  for(const passage of [...course.requiredPassages].reverse()){
    setNear(f,passage);
    updateFlight(f,{},1/72);
  }
  assert.deepEqual(f.freePassages.map(p=>p.id),[...ids].reverse());
  const report=results.freeBridgeResult(f);
  assert.equal(report.complete,false);
  assert.ok(report.openings.every(o=>o.point));
});
