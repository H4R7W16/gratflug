import assert from 'node:assert/strict';
import test from 'node:test';
import {courseChoices} from '../docs/course-catalog.mjs';
import {loadCourseModel} from '../docs/course-guide.mjs';
import {flightResult} from '../docs/flight-result.mjs';

test('Big Bend hat eine Torlinie, ein trockenes Ziel und einen Fluss', async()=>{
  assert.ok(courseChoices.some(c=>c.id==='big-bend'&&c.survey),'Big Bend erscheint im Kursatlas');
  const course=await loadCourseModel('big-bend');
  assert.equal(course.gates.length,6);
  const {x,d}=course.glideRoute.landing;
  assert.equal(course.waterAt(x,d),false);
  assert.equal(course.waterAt(1090,893),true);
});

test('Big Bend beschreibt Wasserlandung am Virgin River',()=>{
  const result=flightResult({course:{id:'big-bend'},phase:'finished',impact:{surface:'water'},canopy:{outcome:'water'}});
  assert.equal(result.title,'Wasserlandung');
  assert.match(result.description,/Virgin River/);
});

import {createFlight,startFlight,updateFlight,setFlightActivity,deployParachute} from '../docs/flight.mjs';
import {bigBendPilot,bigBendCanopy,bigBendDeploy} from './big-bend-pilot.mjs';

function fly(course,{mode='beginner',hz=72,variation=0,route='gates',wet=false}={}){
  const f=createFlight(course,mode);
  const free=route!=='gates';
  if(free)setFlightActivity(f,'free','hoch',false);
  startFlight(f);
  const target=wet?{x:1060,d:889}:course.glideRoute.landing;
  for(let i=0;i<hz*120&&(f.phase==='flying'||f.phase==='canopy');i++){
    if(f.phase==='flying'&&free&&f.elapsed>=(wet?16.5:bigBendDeploy(f,route))-1e-7)deployParachute(f);
    const input=f.phase==='canopy'?bigBendCanopy(f,target):bigBendPilot(f,route,variation);
    updateFlight(f,input,1/hz);
  }
  return f;
}

test('Geländefreie Ausfahrt und sechs Tore führen in allen Flugmodi trocken zur Kiesbank',async()=>{
  const course=await loadCourseModel('big-bend');
  const {landing}=course.glideRoute;
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90])for(const variation of [-.06,0,.06]){
    const f=fly(course,{mode,hz,variation});
    const run=[mode,hz,variation].join(' / ');
    assert.equal(f.hits,6,run);
    assert.equal(f.canopy?.reason,'finish',run);
    assert.equal(f.canopy.outcome,'landed',run);
    assert.equal(f.impact.surface,'ground',run);
    assert.ok(Math.hypot(f.x-landing.x,f.d-landing.d)<landing.radius,run);
    assert.equal(flightResult(f).title,'Trocken gelandet');
  }
});

test('Frühere Ausfahrt und Wandlinie werten die passenden Entdeckungen',async()=>{
  const course=await loadCourseModel('big-bend');
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90]){
    for(const [route,id] of [['wall','sandsteinwand'],['wide','blick-ueber-den-virgin-river']]){
      const f=fly(course,{mode,hz,route});
      assert.equal(f.canopy.outcome,'landed');
      assert.deepEqual(f.discoveredIds,[id]);
    }
  }
});

test('Offener Schirm im Virgin River zählt als Wasserlandung',async()=>{
  const course=await loadCourseModel('big-bend');
  for(const mode of ['beginner','advanced','extreme']){
    const f=fly(course,{mode,route:'wall',wet:true});
    assert.equal(f.phase,'finished');
    assert.equal(f.canopy?.outcome,'water');
    assert.equal(f.impact.surface,'water');
    assert.equal(flightResult(f).title,'Wasserlandung');
  }
});
