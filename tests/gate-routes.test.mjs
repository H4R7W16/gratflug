import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,createFlight,startFlight,updateFlight} from '../docs/flight.mjs';
import {createTrackedPilot} from './tracked-pilot.mjs';
import {gateRoutesFor,withGateRoute} from '../docs/gate-routes.mjs';

const classic=COURSES.find(course=>course.id==='feuerschlund');
const slalom=withGateRoute(classic,'basaltslalom');
const clamp=n=>Math.max(-1,Math.min(1,n));

test('the slalom is optional and changes only the gate layout',()=>{
  assert.deepEqual(gateRoutesFor(COURSES[0]).map(r=>r.id),['klassisch']);
  assert.deepEqual(gateRoutesFor(classic).map(r=>r.id),['klassisch','basaltslalom']);
  assert.equal(withGateRoute(COURSES[0],'basaltslalom'),COURSES[0]);
  assert.equal(withGateRoute(classic,'unknown'),classic);
  assert.equal(withGateRoute(slalom,'klassisch'),classic);
  assert.equal(withGateRoute(slalom,'basaltslalom'),slalom);
  assert.equal(slalom.id,classic.id);
  assert.equal(slalom.gateRouteId,'basaltslalom');
  assert.equal(slalom.gateRouteName,'Basaltslalom');
  assert.equal(slalom.gates.length,16);
  assert.equal(classic.gates.length,14);
  assert.equal(slalom.terrainHeight,classic.terrainHeight);
  assert.equal(slalom.arches,classic.arches);
  assert.equal(slalom.length,classic.length);
});

// Return the signed distance from the tested point to the existing polygon
// used by both the basalt renderer and the flight engine's impact check.
function archClearance(arch,x,y){
  let distance=Infinity,inside=false;
  for(let i=0;i<arch.outline.length;i++){
    const a=arch.outline[i],b=arch.outline[(i+1)%arch.outline.length];
    const dx=b.x-a.x,dy=b.y-a.y;
    if((a.y>y)!==(b.y>y) && x<a.x+(y-a.y)*dx/dy)inside=!inside;
    const u=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
    distance=Math.min(distance,Math.hypot(a.x+u*dx-x,a.y+u*dy-y));
  }
  return inside?-distance:distance;
}

test('all visible gate rims clear the floor, lava and both fixed rock arches',()=>{
  const checkedArches=new Set();
  let previous=0;
  for(const g of slalom.gates){
    assert.ok(g.d>previous && g.d<slalom.length);previous=g.d;
    const arch=slalom.arches.find(arch=>Math.abs(arch.d-g.d)<=arch.depth/2);
    if(arch)checkedArches.add(arch);
    for(let degree=0;degree<360;degree++){
      const theta=degree*Math.PI/180;
      // The widest illuminated detail reaches 1.30 times the scoring radius.
      const x=g.x+1.30*g.radius*Math.cos(theta),y=g.y+1.30*g.radius*Math.sin(theta);
      assert.ok(y-slalom.terrainHeight(x,g.d)>5);
      if(Math.abs(x-slalom.riverCenter(g.d))<slalom.lavaHalfWidth(g.d)){
        assert.ok(y-slalom.riverHeight(g.d)>5);
      }
      if(arch)assert.ok(archClearance(arch,x,y)>11);
    }
  }
  assert.equal(checkedArches.size,2);
});

function fly(mode,source,hz){
  const f=createFlight(slalom,mode),arms=createTrackedPilot();
  startFlight(f);
  let lastDecision=-1,turn=0,pitch=0,minGround=Infinity;
  while(f.phase==='flying' && f.elapsed<150){
    const g=slalom.gates[f.passed],tick=Math.floor(f.elapsed*10);
    if(g && tick!==lastDecision){
      lastDecision=tick;
      const dx=g.x-slalom.routeCenter(g.d)-(f.x-slalom.routeCenter(f.d));
      const dy=g.y-slalom.routeAltitude(g.d)-(f.y-slalom.routeAltitude(f.d));
      turn=clamp(.10*dx-.022*f.sideSpeed);
      pitch=clamp(.145*dy-.020*f.liftSpeed);
    }
    let input={turn,pitch};
    if(source==='neutral')input={};
    if(source==='keys'){
      input={turn:Math.abs(turn)>.32?Math.sign(turn):0,pitch:Math.abs(pitch)>.28?Math.sign(pitch):0};
    }
    if(source==='wings'){
      input=arms(turn,pitch,hz);
    }
    updateFlight(f,input,1/hz);minGround=Math.min(minGround,f.clearance);
  }
  return {f,minGround};
}

test('real arm tracking, analog and digital control pass the complete slalom in both modes',()=>{
  for(const mode of ['beginner','advanced']){
    for(const source of ['wings','analog','keys']){
      for(const hz of [30,72,90]){
        const {f,minGround}=fly(mode,source,hz);
        const label=mode+' '+source+' '+hz+' Hz';
        assert.equal(f.phase,'canopy',label);
        assert.equal(f.canopy.reason,'finish',label);
        assert.equal(f.hits,slalom.gates.length,label);
        assert.ok(minGround>10,label);
      }
    }
    assert.equal(fly(mode,'neutral',72).f.hits,0);
  }
});
