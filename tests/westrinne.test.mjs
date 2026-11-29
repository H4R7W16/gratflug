import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,deployParachute,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {freeExitOptions} from '../docs/free-flight.mjs';
import {viamalaCourse as course} from '../docs/viamala-course.mjs';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

// Test pilot only. Local northings of the surveyed side gully every 16 m east,
// from x=-1392 m; the final short tangent leads into the main gorge.
const northings=[
  501.1,498.5,497.1,496.2,495.2,493,489.7,486.2,483.2,480.5,
  477.7,474,469.5,465.3,461.5,458.3,454.9,451.1,447.2,443.7,
  440.7,437.8,434.6,431.1,427.4,423.8,420.4,417.5,415.1,413.4,
  411.4,408.6,405.1,400.9,396.8,393.1,390,387.4,385.1,382.6,
  379.6,375.9,371.7,367.7,363.7,359.9,355.8,351.2,346.3,340.9,
  335.3,329.4,323.5,317.6,311.9,305.8,298.5,289.6,279.1,268.7,
  259.3,251.4,245.1,239.5,234.6,230,225.6,221.2,216.8,212.3,
  207.8,202.9,197.6,191.9,186.2,181,176.9,173.7,170.8,168.4,
  166.6,168.5,174.5,184.3,188,
];
function gullyNorthing(x){
  if(x>=-56)return 190.39-.3*(x+56);
  const sample=(x+1392)/16,index=Math.floor(sample);
  return northings[index]+(northings[index+1]-northings[index])*(sample-index);
}

function wingInput(f){
  const look=83.02;
  const heading=Math.atan2(look,gullyNorthing(f.x+look)-.673-f.d);
  return {turn:clamp(6.007*(heading-f.heading),-.93,.93),pitch:f.x< -510?-.60359:-.04209};
}

// A flank intercept is horizontal and perpendicular to actual flight direction.
// A steep drop directly underneath the pilot cannot count as a wall.
function wallWithin45(f,side){
  const dx=side*Math.cos(f.heading),dd=-side*Math.sin(f.heading);
  for(let metres=1;metres<=45;metres++){
    if(course.terrainHeight(f.x+metres*dx,f.d+metres*dd)>=f.y)return true;
  }
  return false;
}

function landOnGravel(f,hz){
  const approach=[{x:-25.82,d:217},{x:6.72,d:107}];
  const finalHeading=Math.atan2(-7-6.72,95-107);
  let leg=0,from={x:f.x,d:f.d};
  while(f.phase==='canopy'&&f.canopy.elapsed<40){
    const target=approach[leg];
    if(target){
      const dx=target.x-f.x,dd=target.d-f.d;
      if(Math.hypot(dx,dd)<13 || dx*(target.x-from.x)+dd*(target.d-from.d)<0){
        from=target;leg++;
      }
    }
    const next=approach[leg];
    const heading=next?Math.atan2(next.x-f.x,next.d-f.d):finalHeading;
    const error=heading-f.canopy.heading;
    const turn=clamp(1.4*Math.atan2(Math.sin(error),Math.cos(error)),-.83,.83);
    updateFlight(f,{turn,pitch:0},1/hz);
  }
}

test('Westrinne selects its own measured air start and ignores a saved request for height assist',()=>{
  assert.ok(freeExitOptions(course).some(exit=>exit.id==='westrinne'));
  const f=createFlight(course,'beginner');
  assert.ok(setFlightActivity(f,'free','westrinne',true));
  startFlight(f);
  assert.equal(f.exitId,'westrinne');
  assert.equal(f.activity,'free');
  assert.equal(f.heightAssist,false);
  assert.equal(f.x,-1470);
  assert.ok(Math.abs(f.d-521.44225549)<.001);
  assert.ok(Math.abs(f.y-course.terrainHeight(f.x,f.d)-11.96675346)<.001);
  assert.ok(Math.abs(f.heading*180/Math.PI-104.79825132)<.001);
});

for(const hz of [30,72,90]){
  test(`Westrinne at ${hz} Hz sustains a two-wall flight and lands on the dry gravel bar`,()=>{
    const f=createFlight(course,'beginner');
    setFlightActivity(f,'free','westrinne',false);
    startFlight(f);
    let input={},continuous=0,longest=0,minClearance=Infinity;
    for(let frame=0;frame<40*hz&&f.phase==='flying'&&f.x< -80;frame++){
      if(frame%Math.round(hz/6)===0)input=wingInput(f);
      updateFlight(f,input,1/hz);
      continuous=wallWithin45(f,-1)&&wallWithin45(f,1)?continuous+1/hz:0;
      longest=Math.max(longest,continuous);
      minClearance=Math.min(minClearance,f.clearance);
    }
    assert.equal(f.phase,'flying');
    assert.ok(Math.abs(f.elapsed-31.47)<.12,`wingsuit flight: ${f.elapsed} s`);
    assert.ok(Math.abs(f.freeDistance-1441)<4,`horizontal distance: ${f.freeDistance} m`);
    assert.ok(Math.abs(longest-24.75)<.25,`uninterrupted double wall: ${longest} s`);
    assert.ok(minClearance>10 && f.clearance>48 && f.clearance<54);
    assert.ok(deployParachute(f,'manual'));
    assert.equal(f.canopy.reason,'manual');
    landOnGravel(f,hz);
    assert.equal(f.canopy.outcome,'landed');
    assert.equal(f.phase,'finished');
    assert.equal(f.impact.surface,'ground');
    // Surveyed dry patch: a 6 m disc around the 72 Hz reference touchdown
    // was sampled against the course's water and forest cover and local relief.
    assert.ok(Math.hypot(f.x+9.66,f.d-77.05)<6,`outside dry patch: ${f.x}, ${f.d}`);
    assert.ok(f.x<course.riverCenter(f.d)-15);
    assert.ok(f.canopy.elapsed>22 && f.canopy.elapsed<25);
  });
}
