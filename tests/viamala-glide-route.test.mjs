import test from 'node:test';
import assert from 'node:assert/strict';
import {viamalaCourse as original} from '../docs/viamala-course.mjs';
import {viamalaGorgeLine} from '../docs/viamala-glide-route.mjs';
import {createFlight,startFlight,updateFlight} from '../docs/flight.mjs';

const course=viamalaGorgeLine(original);
const {start,finish,landing,samples,planLength,wallSection}=course.glideRoute;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

test('Felslinie retains the measured surface and leaves the original sixteen-gate course available',()=>{
  assert.equal(course.id,'viamala');
  assert.equal(course.gateRouteId,'felslinie');
  assert.equal(course.gateRouteName,'Felslinie');
  assert.equal(original.glideRoute,undefined);
  assert.equal(original.gates.length,16);
  assert.equal(course.gates.length,8);
  assert.equal(course.terrainHeight,original.terrainHeight);
  assert.equal(course.corridor.extreme.sweptGroundTime,original.corridor.extreme.sweptGroundTime);
  assert.equal(course.geo,original.geo);
  assert.equal(landing.y,original.terrainHeight(landing.x,landing.d));
  assert.ok(start.d>finish.d && finish.d>landing.d);
  assert.ok(start.y-original.terrainHeight(start.x,start.d)>300);
  assert.ok(finish.y-original.terrainHeight(finish.x,finish.d)>40);
});

test('all scoring circles including the visible outer rim fit the actual cross-section',()=>{
  let previous=0;
  for(const gate of [...course.gates,finish]){
    assert.ok(gate.station>previous && gate.radius>=13);
    previous=gate.station;
    assert.ok(Math.abs(course.progressAt(gate.x,gate.d)-gate.station)<.15);
    for(let i=0;i<360;i++){
      const a=i*Math.PI/180,side=1.3*gate.radius*Math.cos(a);
      const x=gate.x+side*Math.cos(gate.heading);
      const d=gate.d-side*Math.sin(gate.heading);
      const y=gate.y+1.3*gate.radius*Math.sin(a);
      assert.ok(y-original.terrainHeight(x,d)>3);
    }
  }
  assert.equal(previous,planLength);
});

function risesOnBothSides(x,y,d,heading){
  for(const sign of [-1,1]){
    let above=false;
    for(let offset=1;offset<=wallSection.reach;offset++){
      const side=sign*offset;
      if(original.terrainHeight(x+side*Math.cos(heading),d-side*Math.sin(heading))>=y+wallSection.rise){
        above=true;break;
      }
    }
    if(!above)return false;
  }
  return true;
}

test('the complete marked wall passage is enclosed on both sides of the line drawn by the map',()=>{
  assert.equal(wallSection.reach,75);
  assert.equal(wallSection.rise,5);
  assert.ok(wallSection.to-wallSection.from>298);
  let segment=1;
  const count=Math.ceil((wallSection.to-wallSection.from)/.20);
  for(let i=0;i<=count;i++){
    const station=wallSection.from+(wallSection.to-wallSection.from)*i/count;
    while(segment<samples.length-1 && samples[segment].station<station)segment++;
    const a=samples[segment-1],b=samples[segment],u=(station-a.station)/(b.station-a.station);
    const interp=k=>a[k]+u*(b[k]-a[k]);
    assert.ok(risesOnBothSides(interp('x'),interp('y'),interp('d'),interp('heading')),'station '+station);
  }
});

// The pilot looks along the river and changes arm spread once after gate four.
// Only physical controller axes go into updateFlight, with no position corrections.
function instruction(f,shift=0){
  const ahead=f.d-210;
  const offset=-4+7*clamp((500-f.d)/225,0,1)+6*Math.max(0,1-Math.abs(f.d-430)/115);
  const head=Math.atan2(original.routeCenter(ahead)+offset-f.x,ahead-f.d)-f.heading;
  const bank=clamp(Math.atan2(Math.sin(head),Math.cos(head))*3.15,-.91,.91);
  return {turn:bank*(f.mode==='advanced'?.93/1.18:1),pitch:f.d<540+shift?.75:-.35};
}
function fly(mode,hz,steer){
  const f=createFlight(course,mode);startFlight(f);
  let minimum=Infinity;
  while(f.phase==='flying' && f.elapsed<40){
    updateFlight(f,steer(f),1/hz);
    minimum=Math.min(minimum,f.clearance);
  }
  return {f,minimum};
}

test('both profiles can fly all eight gates, trigger the finish and land without steering the canopy',()=>{
  for(const mode of ['beginner','advanced'])for(const hz of [30,72,90]){
    const {f,minimum}=fly(mode,hz,instruction);
    assert.equal(f.hits,8);
    assert.equal(f.canopy?.reason,'finish');
    assert.equal(f.finishCrossed,true);
    assert.ok(minimum>21);
    assert.ok(f.elapsed>16 && f.elapsed<17);
    assert.ok(f.freeDrop>242 && f.freeDrop<250);
    assert.ok(Math.abs(f.freeDistance-planLength)<1.5);
    while(f.phase==='canopy' && f.canopy.elapsed<40)updateFlight(f,{},1/hz);
    assert.equal(f.canopy.outcome,'landed',mode+' '+hz+' Hz');
    assert.ok(Math.hypot(f.x-landing.x,f.d-landing.d)<8);
  }
});

test('opening earlier or later still clears the gorge, but holding completely still misses the turn',()=>{
  for(const mode of ['beginner','advanced'])for(const shift of [-30,30]){
    const {f,minimum}=fly(mode,90,f=>instruction(f,shift));
    assert.equal(f.hits,8);
    assert.equal(f.canopy?.reason,'finish');
    assert.ok(minimum>12);
  }
  const {f}=fly('beginner',90,()=>({}));
  assert.equal(f.phase,'crashed');
  assert.equal(f.finishCrossed,false);
});

test('a gentler change of arm spread still reaches all gates and lands',()=>{
  const {f}=fly('beginner',90,f=>({
    ...instruction(f),pitch:f.d<540?.45:-.22,
  }));
  assert.equal(f.hits,8);
  assert.equal(f.canopy?.reason,'finish');
  while(f.phase==='canopy' && f.canopy.elapsed<40)updateFlight(f,{},1/90);
  assert.equal(f.canopy.outcome,'landed');
});
