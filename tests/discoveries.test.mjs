import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,createFlight,deployParachute,resetFlight,setFlightActivity,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import {discoveriesFor,trackDiscoveries} from '../docs/discoveries.mjs';
import {muerrenCourse} from '../docs/muerren-course.mjs';
import {cailleCourse} from '../docs/caille-course.mjs';
import {discoveryReferenceInput,shouldDeployDiscovery} from './discoveries-pilot.mjs';

const courses=[COURSES[0],muerrenCourse,cailleCourse];
function launch(course,mode='beginner') {
  const f=createFlight(course,mode);
  const [site]=discoveriesFor(course.id);
  // Keep covering the original Caille approach alongside the card's side approach.
  const exitId=course===cailleCourse?'passage':site.exitId;
  setFlightActivity(f,'free',exitId,false);
  startFlight(f);
  return f;
}

for(const course of courses) {
  test(course.id+' discovery can be flown and landed at three frame rates, in every mode, including shifted approaches',()=>{
    const [site]=discoveriesFor(course.id);
    for(const mode of ['beginner','advanced','extreme']) for(const hz of [30,72,90]) for(const offset of [-1,0,1]) {
      const f=launch(course,mode),label=[course.id,mode,hz,offset].join('/');
      const crossed=[];
      let minGround=Infinity;
      for(let frame=0;f.phase==='flying' && frame<60*hz;frame++) {
        const a={x:f.x,y:f.y,d:f.d};
        updateFlight(f,discoveryReferenceInput(f,offset),1/hz);
        for(const bridge of course.requiredPassages??[]) {
          if(bridge.crossing(a,f)!==null && !crossed.includes(bridge.id))crossed.push(bridge.id);
        }
        minGround=Math.min(minGround,f.clearance);
        if(shouldDeployDiscovery(f))break;
      }
      assert.equal(f.heightAssist,false,label);
      assert.equal(f.phase,'flying',label);
      assert.deepEqual(f.discoveredIds,[site.id],label);
      assert.equal(f.hits,0,label);
      assert.equal(f.passageIndex,0,label);
      if(course===cailleCourse)assert.deepEqual(crossed,['caquot','charles-albert'],label);
      if(course===COURSES[0])assert.ok(minGround>5 && minGround<24,label);
      deployParachute(f);
      for(let frame=0;f.phase==='canopy' && frame<260*hz;frame++)
        updateFlight(f,discoveryReferenceInput(f,offset),1/hz);
      assert.equal(f.canopy.outcome,'landed',label);
      assert.deepEqual(f.discoveredIds,[site.id],label);
    }
  });
}

test('unsteered comparison flights miss each of the three discoveries',()=>{
  for(const course of courses) {
    const f=launch(course);
    for(let frame=0;f.phase==='flying' && frame<72*45;frame++)updateFlight(f,{},1/72);
    assert.deepEqual(f.discoveredIds,[],course.id);
  }
});

function sample(f,a,b) {
  Object.assign(f,b);
  trackDiscoveries(f,a.x,a.y,a.d,b.y);
}
function at(d,y=612) {return {x:0,y,d};}

test('window evaluation accepts fast consecutive crossings, and rejects shortcuts, reversals or skipped stages',()=>{
  const f=launch(COURSES[0]);
  sample(f,at(600),at(800,585));
  assert.deepEqual(f.discoveredIds,[]);
  sample(f,at(800,585),at(530,655));
  assert.deepEqual(f.discoveredIds,[]);
  sample(f,at(540,667),at(590,642));
  togglePause(f);
  const progress=structuredClone(f.discoveryProgress);
  updateFlight(f,{pitch:-1},1);
  assert.deepEqual(f.discoveryProgress,progress);
  togglePause(f);
  sample(f,at(590,642),at(745,582));
  assert.deepEqual(f.discoveredIds,['kiesbank']);
  sample(f,at(550,656),at(745,582));
  assert.deepEqual(f.discoveredIds,['kiesbank']);
  resetFlight(f);startFlight(f);
  assert.deepEqual(f.discoveryProgress,{});
  assert.deepEqual(f.discoveredIds,[]);
  sample(f,at(540,667),at(590,642));
  sample(f,at(590,642),at(540,667));
  sample(f,at(600,626),at(745,582));
  assert.deepEqual(f.discoveredIds,[]);
});

test('an earlier contact, the map boundary or the canopy prevent a discovery behind them',()=>{
  function nearExit(course) {
    const f=launch(course);f.x=-11;f.d=730.81;f.y=585;f.heading=0;
    f.clearance=f.y-course.terrainHeight(f.x,f.d);f.discoveryProgress.kiesbank=3;
    return f;
  }
  const base=COURSES[0];
  const valid=nearExit(base);
  updateFlight(valid,{},1/72);
  assert.deepEqual(valid.discoveredIds,['kiesbank']);
  const blocked=nearExit({...base,obstacleContact:()=>({time:.08,nx:0,ny:1,nd:0,surface:'bridge'})});
  updateFlight(blocked,{},1/72);
  assert.equal(blocked.phase,'crashed');
  assert.deepEqual(blocked.discoveredIds,[]);
  const edge=nearExit({...base,freeBounds:[-500,0,500,730.9]});
  updateFlight(edge,{},1/72);
  assert.equal(edge.freeEnd,'boundary');
  assert.deepEqual(edge.discoveredIds,[]);
  const canopy=nearExit(base);
  deployParachute(canopy);
  updateFlight(canopy,{},1/72);
  assert.deepEqual(canopy.discoveredIds,[]);
});

test('bridge discovery requires the true open sides of both structures in the correct direction',()=>{
  const f=launch(cailleCourse);
  function flank(station,dy=0) {
    const g=cailleCourse.glideRoute.samples.find(p=>p.station>=station);
    return {x:g.x,y:g.y+dy,d:g.d};
  }
  // Enter normally, then pass above the real Caquot deck. Crossing the second
  // bridge and exit afterwards must not award either a discovery or gate hit.
  sample(f,flank(585),flank(625));
  sample(f,flank(625,95),flank(680,95));
  sample(f,flank(680),flank(770));
  sample(f,flank(770),flank(808));
  assert.deepEqual(f.discoveredIds,[]);
  assert.equal(f.passageIndex,0);
});

test('the terrain conceals the valley floor before the Mürren shoulder, then reveals it',()=>{
  const course=muerrenCourse;
  const target={x:0,d:800,y:course.terrainHeight(0,800)+2};
  function sightClearance(a) {
    let clearance=Infinity;
    for(let i=1;i<80;i++) {
      const t=i/80;
      const x=a.x+(target.x-a.x)*t,d=a.d+(target.d-a.d)*t;
      clearance=Math.min(clearance,a.y+(target.y-a.y)*t-course.terrainHeight(x,d));
    }
    return clearance;
  }
  assert.ok(sightClearance({x:106,y:1501,d:317})<-15);
  assert.ok(sightClearance({x:94,y:1484,d:365})>5);
  const {source}=discoveriesFor('silbergrat')[0];
  assert.ok(COURSES[0].terrainHeight(source.x,source.d)>COURSES[0].riverHeight(source.d));
});

test('the smoke source next to Caquot has a clear column beside the deck',()=>{
  const {source}=discoveriesFor('caille')[0];
  const ground=cailleCourse.terrainHeight(source.x,source.d);
  for(let rise=0;rise<=24;rise+=.5) {
    assert.equal(cailleCourse.obstacleAt(source.x,ground+rise,source.d,.75),false);
  }
});
