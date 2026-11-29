import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,startFlight,updateFlight} from '../docs/flight.mjs';
import {gateRoutesFor,withGateRoute} from '../docs/gate-routes.mjs';
import {muerrenCourse} from '../docs/muerren-course.mjs';
import {glideRouteInfo} from '../docs/course-guide.mjs';
import {discoveryReferenceInput} from './discoveries-pilot.mjs';

const route=withGateRoute(muerrenCourse,'schulterlinie');
const clamp=v=>Math.max(-1,Math.min(1,v));
function shoulderControls(f,variation=0){
  if(f.phase==='canopy')return {turn:0,pitch:0};
  if(f.d<455+variation)return discoveryReferenceInput(f,variation/4);
  const extreme=f.mode==='extreme';
  const targetD=extreme?804:850;
  const error=Math.atan2(-210,targetD-f.d)-f.heading;
  const direction=Math.atan2(Math.sin(error),Math.cos(error));
  const turn=clamp(2.85*direction-(extreme?1.3:.87)*f.roll);
  const dive=extreme?-.74:-1;
  const pitch=f.d<530?.15:f.x>-345?dive:.7;
  return {turn,pitch};
}

test('Mürrenfluh offers an independent unpowered shoulder line alongside the eight classic gates',()=>{
  assert.deepEqual(gateRoutesFor(muerrenCourse).map(r=>r.id),['klassisch','schulterlinie']);
  assert.equal(withGateRoute(route,'klassisch'),muerrenCourse);
  assert.equal(muerrenCourse.gates.length,8);
  assert.ok(route.glideRoute);
  assert.match(glideRouteInfo(route).line,/Lauterbrunnental|Stechelberg/);
});

test('normal controls clear the shoulder gates and open the canopy over the valley',()=>{
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90])for(const offset of [-2,0,2]){
    const flight=createFlight(route,mode);
    startFlight(flight);
    let minimum=Infinity;
    for(let i=0;i<hz*180&&(flight.phase==='flying'||flight.phase==='canopy');i++){
      const wing=flight.phase==='flying';
      updateFlight(flight,shoulderControls(flight,offset),1/hz);
      if(wing)minimum=Math.min(minimum,flight.clearance);
    }
    const caseName=mode+'/'+hz+'/'+offset;
    assert.equal(flight.hits,route.gates.length,caseName+' gate count');
    assert.equal(flight.canopy?.reason,'finish',caseName+' automatic opening');
    assert.equal(flight.canopy?.outcome,'landed',caseName+' landing');
    assert.ok(minimum>25,caseName+' terrain margin');
    assert.deepEqual(flight.discoveredIds,[],caseName+' remains a gate flight');
  }
});
