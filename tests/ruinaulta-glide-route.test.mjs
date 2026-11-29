import test from 'node:test';
import assert from 'node:assert/strict';
import {ruinaultaCourse as base} from '../docs/ruinaulta-course.mjs';
import {gateRoutesFor,withGateRoute} from '../docs/gate-routes.mjs';
import {createFlight,startFlight,updateFlight,courseDistance,flightDistance} from '../docs/flight.mjs';

const course=withGateRoute(base,'hochlinie');
const {start,finish,landing,samples,planLength}=course.glideRoute;

test('Hochlinie is opt-in and shares the real terrain and bridge with the original route',()=>{
  assert.deepEqual(gateRoutesFor(base).map(option=>option.id),['klassisch','hochlinie']);
  assert.equal(withGateRoute(course,'klassisch'),base);
  assert.equal(withGateRoute(base,'unknown'),base);
  assert.equal(withGateRoute(course,'hochlinie'),course);
  assert.equal(course.id,'ruinaulta');
  assert.equal(course.gateRouteName,'Hochlinie');
  assert.equal(base.glideRoute,undefined);
  assert.equal(base.gates.length,13);
  assert.equal(course.gates.length,10);
  for(const key of ['geo','terrainHeight','sweptGroundTime','obstacleAt','obstacleContact']){
    assert.equal(course[key],base[key],key);
  }
  assert.equal(landing.y,base.terrainHeight(landing.x,landing.d));
  assert.equal(courseDistance(course,course.length),planLength);
});

test('map distances, the full gate rims, and the hillside crossing agree with the measured terrain',()=>{
  let plan=0;
  for(let i=0;i<samples.length;i++){
    const b=samples[i];
    assert.ok(Math.abs(course.progressAt(b.x,b.d)-b.station)<.02);
    if(!i)continue;
    const a=samples[i-1];
    plan+=Math.hypot(b.x-a.x,b.d-a.d);
    assert.ok(b.station>a.station && b.y<a.y);
    assert.equal(course.obstacleContact(a.x,a.y,a.d,b.x,b.y,b.d),null);
    const clearance=b.y-course.terrainHeight(b.x,b.d);
    assert.equal(course.sweptGroundTime(a.x,a.y,a.d,b.x,b.y,b.d,40,clearance),Infinity);
  }
  assert.ok(Math.abs(plan-planLength)<.3);
  let lastStation=0;
  for(const gate of [...course.gates,finish]){
    assert.ok(gate.station>lastStation);
    lastStation=gate.station;
    assert.ok(Math.abs(course.progressAt(gate.x,gate.d)-gate.station)<.02);
    for(let degree=0;degree<360;degree++){
      const theta=degree*Math.PI/180;
      const side=1.3*gate.radius*Math.cos(theta);
      const x=gate.x+side*Math.cos(gate.heading),d=gate.d-side*Math.sin(gate.heading);
      const y=gate.y+1.3*gate.radius*Math.sin(theta);
      assert.ok(y-course.terrainHeight(x,d)>10);
      assert.equal(course.obstacleAt(x,y,d,1.4),false);
    }
  }
  assert.ok(start.y-course.terrainHeight(start.x,start.d)>295);
  assert.ok(finish.y-course.terrainHeight(finish.x,finish.d)<47);
  for(let degree=0;degree<360;degree+=5){
    const theta=degree*Math.PI/180;
    const x=landing.x+landing.radius*Math.cos(theta),d=landing.d+landing.radius*Math.sin(theta);
    assert.ok(Math.abs(course.terrainHeight(x,d)-landing.y)<1.5);
  }
});

// Fixed turn inputs measured against station. No feedback from altitude or lateral error.
function bankAt(station){
  if(station>351.9 && station<719.1)return -.40;
  if(station>1009.8 && station<1254.6)return .34;
  return 0;
}
function fly(mode,hz,steer){
  const f=createFlight(course,mode);startFlight(f);
  const bankScale=mode==='advanced'?.93/1.18:1;
  let path=0,minClearance=Infinity;
  while(f.phase==='flying' && f.elapsed<70){
    const x=f.x,d=f.d,y=f.y;
    updateFlight(f,{turn:steer(flightDistance(f))*bankScale,pitch:0},1/hz);
    assert.ok(f.y<=y+.001);
    path+=Math.hypot(f.x-x,f.d-d);
    minClearance=Math.min(minClearance,f.clearance);
  }
  return {f,path,minClearance};
}

test('two steering inputs fly all ten gates and the finish, then a neutral canopy lands on the gravel bank',()=>{
  for(const mode of ['beginner','advanced']){
    for(const hz of [30,72,90]){
      const {f,path,minClearance}=fly(mode,hz,bankAt);
      const label=mode+' '+hz+' Hz';
      assert.equal(f.hits,10,label);
      assert.equal(f.phase,'canopy',label);
      assert.equal(f.canopy.reason,'finish',label);
      assert.equal(f.finishCrossed,true,label);
      assert.ok(minClearance>40,label);
      assert.ok(f.elapsed>36 && f.elapsed<38,label);
      assert.ok(Math.abs(path-planLength)<2,label);
      const ratio=path/(start.y-f.y);
      assert.ok(ratio>2.70 && ratio<2.76,label);
      while(f.phase==='canopy' && f.canopy.elapsed<30)updateFlight(f,{},1/hz);
      assert.equal(f.canopy.outcome,'landed',label);
      assert.ok(Math.hypot(f.x-landing.x,f.d-landing.d)<landing.radius,label);
    }
  }
});

test('staying neutral throughout continues physically ahead and misses the turn into the valley',()=>{
  const {f}=fly('beginner',72,()=>0);
  assert.equal(f.phase,'crashed');
  assert.equal(f.hits,3);
  assert.equal(f.finishCrossed,false);
});
