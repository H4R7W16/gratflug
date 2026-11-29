import assert from 'node:assert/strict';
import test from 'node:test';
import {loadCourseModel} from '../docs/course-guide.mjs';
import {discoveriesFor,trackDiscoveries} from '../docs/discoveries.mjs';
import {discoveryStyles} from '../docs/discovery-map.mjs';
import {COURSES,createFlight,deployParachute,groundAt,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {freeExitOptions} from '../docs/free-flight.mjs';
import {caillePracticeInput} from './caille-practice-pilot.mjs';

const courses={
  silbergrat:[['kiesbank','passage']],
  feuerschlund:[['schraegpassage','passage']],
  muerrenfluh:[['talschulter','hoch']],
  viamala:[['kurvenwechsel','kurvenwechsel']],
  ruinaulta:[['conn-kiesbank','rheinbogen'],['conn-felswand','rheinbogen']],
  caille:[['doppelpassage','versetzt']],
};
test('all seven discovery cards use stable IDs and launch from their route start in the six existing courses',async()=>{
  for(const [courseId,expected] of Object.entries(courses)){
    const course=await loadCourseModel(courseId),sites=discoveriesFor(courseId);
    assert.deepEqual(sites.map(p=>[p.id,p.exitId]),expected);
    for(const site of sites){
      assert.equal(site.courseId,courseId);
      assert.ok(discoveryStyles[site.category]);
      assert.ok(freeExitOptions(course).some(e=>e.id===site.exitId&&e.label));
      const f=createFlight(course);
      assert.ok(setFlightActivity(f,'free',site.exitId));
      startFlight(f);
      assert.equal(f.exitId,site.exitId);
      assert.ok(Math.hypot(f.x-site.path[0].x,f.d-site.path[0].d)<2);
    }
  }
});
test('the Caille card launches the side approach and still earns the original discovery ID',async()=>{
  const course=await loadCourseModel('caille'),[site]=discoveriesFor('caille');
  const f=createFlight(course);
  setFlightActivity(f,'free',site.exitId);
  startFlight(f);
  assert.equal(f.exitId,'versetzt');
  while(f.phase==='flying'&&f.d<45&&f.elapsed<20)updateFlight(f,caillePracticeInput(f,'centered'),1/72);
  assert.equal(f.phase,'flying');
  assert.deepEqual(f.discoveredIds,['doppelpassage']);
  assert.deepEqual(f.freePassages.map(p=>p.id),['caquot','charles-albert']);
  deployParachute(f);
  while(f.phase==='canopy'&&f.canopy.elapsed<60)updateFlight(f,{turn:f.canopy.elapsed<4?-.22:0},1/72);
  assert.equal(f.canopy.outcome,'landed');
});

test('lava stops the run before the last window, and a window exactly at contact is not a discovery',()=>{
  const course=COURSES[1],f=createFlight(course,'extreme');
  setFlightActivity(f,'free','passage');startFlight(f);
  const d=942.7,x=course.riverCenter(d),y=groundAt(course,x,d)+1.48;
  Object.assign(f,{d,x,y,heading:0,freeAirSpeed:52,freeAngle:-.72,discoveryProgress:{schraegpassage:3}});
  updateFlight(f,{},1/72);
  assert.equal(f.crashReason,'lava');
  assert.ok(f.d<943);
  assert.deepEqual(f.discoveredIds,[]);

  const exact=createFlight(course);
  setFlightActivity(exact,'free','passage');startFlight(exact);
  Object.assign(exact,{x:-38,y:728,d:943,discoveryProgress:{schraegpassage:3}});
  trackDiscoveries(exact,-38,728,942,728,true);
  assert.deepEqual(exact.discoveredIds,[]);
});
