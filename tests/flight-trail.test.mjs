import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightTrail,TRAIL_LIFETIME} from '../docs/flight-trail.mjs';

function pointsAt(trail,time){
  const seen=[];
  trail.visit(time,(puff,age)=>seen.push({...puff,age}));
  return seen;
}

test('flight trail remembers separate hand anchors and replays the same smoke when seeking backward',()=>{
  const trail=createFlightTrail();
  let x=0;
  const point=side=>({x,y:3,z:side});
  trail.record(1,1,point);
  x=12;
  trail.record(1.08,1,point);
  trail.record(1.1,2,point);

  const left=pointsAt(trail,1.08);
  assert.ok(left.length>=3);
  assert.ok(left.every(puff=>puff.z===-1));
  assert.ok(left.some(puff=>puff.x>0 && puff.x<12));
  assert.ok(pointsAt(trail,1.1).some(puff=>puff.z===1 && puff.age===0));
  assert.deepEqual(pointsAt(trail,.99),[]);
  assert.deepEqual(pointsAt(trail,1.1+TRAIL_LIFETIME),[]);
  assert.deepEqual(pointsAt(trail,1.08),left);
});

test('released hands leave their existing smoke behind without connecting to the next press',()=>{
  const trail=createFlightTrail();
  trail.record(2,3,side=>({x:side,y:0,z:0}));
  trail.record(2.09,0,()=>assert.fail('no hand is emitting'));
  trail.record(2.27,2,()=>({x:24,y:0,z:0}));

  assert.deepEqual(pointsAt(trail,2.26).map(({x})=>x),[-1,1]);
  assert.deepEqual(pointsAt(trail,2.27).map(({x})=>x),[-1,1,24]);
  trail.clear();
  assert.deepEqual(pointsAt(trail,2.27),[]);
});

test('zero simulation time steps do not multiply smoke and time gaps do not fill missing frames',()=>{
  const trail=createFlightTrail();
  const point=()=>({x:0,y:1,z:0});
  trail.record(0,1,point);
  for(let i=0;i<30;i++)trail.record(0,1,point);
  assert.equal(pointsAt(trail,0).length,1);
  trail.record(3,1,point);
  assert.equal(pointsAt(trail,3).length,2);
});
