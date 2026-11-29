
import test from 'node:test';
import assert from 'node:assert/strict';
import {courseChoices} from '../docs/course-catalog.mjs';
import {guideFor,loadCourseModel,needsCanopyPrompt} from '../docs/course-guide.mjs';
import {discoveriesFor} from '../docs/discoveries.mjs';
import {createFlight,deployParachute,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {flightResult} from '../docs/flight-result.mjs';
import {etretatPilot,etretatDeploy,etretatCanopy} from './etretat-pilot.mjs';

const modes=['beginner','advanced','extreme'];
const rates=[30,72,90];
const variants=[-1,0,1];
const tau=2*Math.PI;

function replay(course,mode,hz,variation,route='outer',free=false,target=undefined){
  const f=createFlight(course,mode);
  if(free)setFlightActivity(f,'free',route==='wide'?'passage':'hoch',false);
  startFlight(f);
  let opening;
  for(let i=0;i<hz*90 && (f.phase==='flying'||f.phase==='canopy');i++){
    if(f.phase==='flying'&&free&&f.elapsed>=etretatDeploy(f,route))deployParachute(f);
    const input=f.phase==='canopy'?etretatCanopy(f,target):etretatPilot(f,route,variation);
    updateFlight(f,input,1/hz);
    if(f.canopy&&!opening)opening=f.clearance;
  }
  return {f,opening};
}

test('the Etretat atlas loads the measured coastal model, a clear route and a dry landing circle',async()=>{
  assert.ok(courseChoices.some(choice=>choice.id==='etretat'&&choice.survey));
  const course=await loadCourseModel('etretat');
  assert.match(guideFor(course.id).reliefCredit,/DYNALIT/);
  const {start,finish,landing}=course.glideRoute;
  assert.equal(start.y,214);
  assert.equal(course.gates.length,6);
  assert.equal(course.waterAt(start.x,start.d),true);
  assert.ok(finish.y-course.terrainHeight(finish.x,finish.d)>60);
  assert.deepEqual(discoveriesFor(course.id).map(place=>place.exitId),['hoch','passage']);
  for(const marker of [...course.gates,finish])for(let i=0;i<48;i++){
    const angle=i*tau/48,side=Math.cos(angle)*marker.radius,up=Math.sin(angle)*marker.radius;
    assert.ok(marker.y+up-course.terrainHeight(marker.x+side*Math.cos(marker.heading),marker.d-side*Math.sin(marker.heading))>8);
  }
  for(let i=0;i<48;i++){
    const angle=i*tau/48;
    const x=landing.x+(landing.radius+.3)*Math.cos(angle),d=landing.d+(landing.radius+.3)*Math.sin(angle);
    assert.ok(!course.waterAt(x,d),'the visible ring must remain dry');
  }
  const needle=course.geo.toLocal(297598.5,5509842.5);
  const peak=course.terrainHeight(needle.x,needle.d);
  assert.ok(Math.abs(peak-49.80)<.04);
  assert.ok(Math.abs(course.sweptGroundTime(needle.x,peak+11.4,needle.d,needle.x,peak-8.6,needle.d,1.4)-.5)<1e-10);
});

test('Etretat awards all six gates, opens at the actual finish and lands at the beach in every mode',async()=>{
  const course=await loadCourseModel('etretat'),land=course.glideRoute.landing;
  for(const mode of modes)for(const hz of rates)for(const variant of variants){
    const label=[mode,hz,variant].join('/');
    const {f,opening}=replay(course,mode,hz,variant);
    assert.equal(f.hits,6,label);
    assert.equal(f.finishCrossed,true,label);
    assert.equal(f.canopy.reason,'finish',label);
    assert.ok(opening>66,label);
    assert.equal(f.canopy.outcome,'landed',label);
    assert.ok(Math.hypot(f.x-land.x,f.d-land.d)<land.radius,label);
  }
});

test('the two Etretat discoveries start and score independently, with a dry exit',async()=>{
  const course=await loadCourseModel('etretat');
  for(const [route,id] of [['outer','an-der-aiguille'],['wide','blick-ueber-die-bucht']]){
    for(const mode of modes)for(const hz of rates)for(const variant of variants){
      const label=[id,mode,hz,variant].join('/');
      const {f,opening}=replay(course,mode,hz,variant,route,true);
      assert.deepEqual(f.discoveredIds,[id],label);
      assert.equal(f.hits,0,label);
      assert.equal(f.canopy.reason,'manual',label);
      assert.equal(f.canopy.outcome,'landed',label);
      assert.equal(course.waterAt(f.x,f.d),false,label);
      assert.ok(opening>60,label);
    }
  }
});

test('Etretat distinguishes real chalk impact, a missed goal and an open-sea landing',async()=>{
  const course=await loadCourseModel('etretat');
  const water=course.geo.toLocal(297690,5510240);
  const {f}=replay(course,'beginner',72,0,'outer',true,water);
  assert.equal(f.canopy.outcome,'water');
  assert.match(flightResult(f).description,/Bucht/);

  const near=course.geo.toLocal(297540,5509842);
  const cliffCourse={...course,freeExits:{hoch:['Check',near.x,near.d,43-course.terrainHeight(near.x,near.d),0]}};
  const cliff=createFlight(cliffCourse);
  setFlightActivity(cliff,'free','hoch');
  startFlight(cliff);
  for(let i=0;i<200&&cliff.phase==='flying';i++)updateFlight(cliff,{pitch:.09},1/72);
  assert.equal(cliff.phase,'crashed');
  assert.equal(cliff.impact.surface,'wall');
  assert.deepEqual(cliff.discoveredIds,[]);

  const miss=createFlight(course);
  startFlight(miss);
  miss.x-=40;
  for(let i=0;i<800&&miss.phase==='flying'&&!needsCanopyPrompt(miss);i++){
    updateFlight(miss,etretatPilot(miss),1/72);
  }
  assert.equal(miss.finishMissed,true);
  assert.equal(needsCanopyPrompt(miss),true);
  assert.equal(miss.canopy,null);
  assert.equal(deployParachute(miss),true);
  assert.equal(miss.canopy.reason,'manual');
});
