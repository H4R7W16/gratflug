import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,deployParachute,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {flightResult} from '../docs/flight-result.mjs';
import {courseChoices} from '../docs/course-catalog.mjs';
import {loadCourseModel} from '../docs/course-guide.mjs';
import {oeschinenseeControls,canopyControls} from './oeschinensee-pilot.mjs';

const shoreline={id:'shoreline-test',gates:[],arches:[],freeBounds:[-1000,-1000,1000,1000],
  terrainHeight:()=>0,waterAt:x=>x>=0,routeCenter:()=>0,routeAltitude:()=>50};
function approach(course,{x,y,d=0,heading=0,canopy=true,opening=1,elapsed=opening?3:0}){
  const f=createFlight(course);
  setFlightActivity(f,'free','hoch');
  startFlight(f);
  Object.assign(f,{x,y,d,heading});
  Object.assign(f.velocity,{x:40*Math.sin(heading),d:40*Math.cos(heading),y:-2.45});
  if(canopy){
    deployParachute(f);
    Object.assign(f.canopy,{open:opening,elapsed,horizontalSpeed:11.5,verticalSpeed:-2.45});
  }
  for(let i=0;i<180&&(f.phase==='canopy'||f.phase==='flying');i++)updateFlight(f,{},1/60);
  return f;
}

test('an open canopy hitting water reports a water landing, while dry ground remains a landing',()=>{
  const dry=approach(shoreline,{x:-20,y:4});
  const wet=approach(shoreline,{x:20,y:4});
  assert.equal(dry.canopy.outcome,'landed');
  assert.equal(wet.canopy.outcome,'water');
  assert.equal(wet.phase,'finished');
  assert.equal(wet.impact.surface,'water');
  assert.equal(flightResult(wet).title,'Wasserlandung');
});

test('a wingsuit or a canopy still opening hits the water without a controlled landing',()=>{
  for(const options of [{canopy:false},{canopy:true,opening:0}]){
    const f=approach(shoreline,{x:20,y:1.41,...options});
    assert.equal(f.phase,'crashed');
    assert.equal(f.impact.surface,'water');
    assert.equal(flightResult(f).title,'Aufprall im Wasser');
  }
});

test('water contact uses the opening state at the exact point of impact',()=>{
  const course=shoreline;
  const beforeOpen=approach(course,{x:20,y:1.405,opening:.99,elapsed:1.79});
  const afterOpen=approach(course,{x:20,y:1.435,opening:.99,elapsed:1.79});
  assert.ok(beforeOpen.canopy.elapsed<1.8);
  assert.equal(beforeOpen.phase,'crashed');
  assert.equal(beforeOpen.canopy.outcome,'impact');
  assert.ok(afterOpen.canopy.elapsed>1.8);
  assert.equal(afterOpen.canopy.outcome,'water');
});

test('the shore is evaluated where the flight touches, before the step endpoint',()=>{
  for(const [x,heading,surface] of [[-.08,Math.PI/2,'ground'],[.08,-Math.PI/2,'water']]){
    const f=approach(shoreline,{x,y:1.405,heading});
    assert.equal(f.impact.surface,surface);
    assert.equal(Math.sign(f.x),Math.sign(x));
  }
});

test('Oeschinensee is discoverable and the surveyed lake and meadow are distinct',async()=>{
  assert.ok(courseChoices.some(c=>c.id==='oeschinensee'));
  const course=await loadCourseModel('oeschinensee');
  const lake=course.geo.toLocal(2622000,1149750);
  const meadow=course.geo.toLocal(2620996,1149557);
  assert.equal(course.waterAt(lake.x,lake.d),true);
  assert.equal(course.waterAt(meadow.x,meadow.d),false);
  assert.ok(Math.abs(course.terrainHeight(lake.x,lake.d)-1574.903)<.01);
  assert.equal(approach(course,{...lake,y:1578.5}).canopy.outcome,'water');
  assert.ok(course.gates.length>=5);
  assert.ok(course.glideRoute.landing.radius>=10);
});

test('seven gates, automatic opening and dry landing on the outer line',async()=>{
  const course=await loadCourseModel('oeschinensee');
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90])for(const offset of [-1,0,1]){
    const f=createFlight(course,mode);
    startFlight(f);
    let minimum=Infinity;
    for(let frame=0;frame<hz*210&&(f.phase==='flying'||f.phase==='canopy');frame++){
      const wing=f.phase==='flying';
      updateFlight(f,oeschinenseeControls(f,'outer',offset),1/hz);
      if(wing)minimum=Math.min(minimum,f.clearance);
    }
    const label=mode+'/'+hz+'/'+offset;
    assert.equal(f.hits,7,label);
    assert.equal(f.canopy?.reason,'finish',label);
    assert.equal(f.canopy?.outcome,'landed',label);
    assert.ok(minimum>100,label);
    const {e,n}=course.geo.toLV95(f.x,f.d);
    assert.ok(e>=2620960&&e<=2621115&&n>=1149505&&n<=1149590,label+' surveyed meadow');
    if(mode==='beginner'&&hz===72&&offset===0){
      const {x,d,radius}=course.glideRoute.landing;
      assert.ok(Math.hypot(f.x-x,f.d-d)<radius,label+' marked landing circle');
    }
  }
});

test('steered canopy flight over the real lake ends with the water result',async()=>{
  const course=await loadCourseModel('oeschinensee');
  const lake=course.geo.toLocal(2622070,1149740);
  for(const hz of [30,72,90]){
    const f=createFlight(course);
    setFlightActivity(f,'free','passage');
    startFlight(f);
    for(let frame=0;frame<hz*220&&(f.phase==='flying'||f.phase==='canopy');frame++){
      if(f.phase==='flying'&&f.elapsed>=3)deployParachute(f);
      updateFlight(f,f.phase==='flying'?{}:canopyControls(f,lake),1/hz);
    }
    assert.equal(f.phase,'finished');
    assert.equal(f.impact?.surface,'water');
    assert.equal(f.canopy?.outcome,'water');
    assert.equal(flightResult(f).title,'Wasserlandung');
  }
});

test('a water landing after the goal keeps the seven gate hits and reports water',async()=>{
  const course=await loadCourseModel('oeschinensee');
  for(const mode of ['beginner','advanced','extreme']){
    const f=createFlight(course,mode);
    startFlight(f);
    const lake=course.geo.toLocal(2621670,1149520);
    for(let frame=0;frame<72*160&&(f.phase==='flying'||f.phase==='canopy');frame++){
      const input=f.phase==='flying'?oeschinenseeControls(f,'outer'):canopyControls(f,lake);
      updateFlight(f,input,1/72);
    }
    assert.equal(f.hits,7,mode);
    assert.equal(f.canopy?.reason,'finish',mode);
    assert.equal(f.canopy?.outcome,'water',mode);
    assert.equal(flightResult(f).title,'Wasserlandung',mode);
  }
});

test('both free-flight lines reach their own discovery and land with all flight modes',async()=>{
  const course=await loadCourseModel('oeschinensee');
  for(const [route,id,length] of [['outer','seeblick',1088.334],['inner','felsstufe',865.858]]){
    for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90])for(const offset of [-1,0,1]){
      const f=createFlight(course,mode);
      setFlightActivity(f,'free','hoch');
      startFlight(f);
      let minimum=Infinity;
      for(let frame=0;frame<hz*210&&(f.phase==='flying'||f.phase==='canopy');frame++){
        if(f.phase==='flying'&&f.freeDistance>=length)deployParachute(f);
        const wing=f.phase==='flying';
        updateFlight(f,oeschinenseeControls(f,route,offset),1/hz);
        if(wing)minimum=Math.min(minimum,f.clearance);
      }
      const label=route+'/'+mode+'/'+hz+'/'+offset;
      assert.deepEqual(f.discoveredIds,[id],label);
      assert.equal(f.canopy?.outcome,'landed',label);
      assert.ok(minimum>=4,label);
    }
  }
});
