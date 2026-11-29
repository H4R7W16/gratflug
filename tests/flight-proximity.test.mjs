import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleFlightProximity} from '../docs/flight-proximity.mjs';
import {cailleCourse} from '../docs/caille-course.mjs';
import {ruinaultaCourse} from '../docs/ruinaulta-course.mjs';
import {rhineBridge} from '../docs/geodata/ruinaulta-bridge.mjs';

const sample=(course,point={})=>sampleFlightProximity({phase:'flying',heading:0,x:0,y:0,d:0,course,...point});
const within=(actual,desired,delta=.001)=>assert.ok(Math.abs(actual-desired)<delta,actual+' vs '+desired);

test('vertical ground clearance, quiet air and a real side slope use separate cues',()=>{
  const floor={terrainHeight:()=>-8,arches:[],gates:[{x:0,y:0,d:0,radius:9}]};
  assert.deepEqual(sample(floor),{kind:'ground',distance:8,side:0});
  assert.equal(sample(floor,{y:30}),null);
  assert.equal(sample(floor,{phase:'paused'}),null);
  const slope={terrainHeight:x=>-20-2*x};
  const left=sample(slope);assert.equal(left.kind,'wall');assert.equal(left.side,-1);
  within(left.distance,20/Math.sqrt(5));
  assert.equal(sample(slope,{heading:Math.PI}).side,1);
});

test('the edge and depth of a rock opening have direction in the flight frame',()=>{
  const course={terrainHeight:()=>-100,arches:[{d:0,depth:4,outline:[
    {x:-1,y:0},{x:1,y:0},{x:1,y:9},{x:-1,y:9}
  ]}]};
  const left=sample(course,{x:5,y:6,d:5});
  assert.equal(left.kind,'obstacle');assert.equal(left.side,-1);within(left.distance,5);
  assert.deepEqual(sample(course,{x:0,y:3,d:-17}),{kind:'obstacle',distance:15,side:0});
  assert.equal(sample(course,{x:0,y:45}),null);
});

test('the two Caille underpasses use their actual collidable faces and keep open space quiet',()=>{
  for(const passage of cailleCourse.requiredPassages){
    const p={x:passage.x,y:passage.ceiling-3,d:passage.d};
    const cue=sample(cailleCourse,p);
    assert.equal(cue.kind,'obstacle');within(cue.distance,3,.30);
    const isolated={...cailleCourse,terrainHeight:()=>-1000};
    assert.equal(sample(isolated,{...p,y:p.y-70}),null);
  }
});

test('the surveyed railway crossing measures both above and below its deck',()=>{
  const c=ruinaultaCourse,mid=c.geo.toLocal((rhineBridge.west[0]+rhineBridge.east[0])/2,(rhineBridge.west[1]+rhineBridge.east[1])/2);
  const level=(rhineBridge.deckEast+rhineBridge.deckWest)/2;
  for(const [height,gap] of [[level+rhineBridge.topOffset+4,4],[level+rhineBridge.lowerOffset-2,2]]){
    const cue=sample(c,{...mid,y:height});
    assert.equal(cue.kind,'obstacle');assert.equal(cue.side,0);within(cue.distance,gap,.02);
  }
  // Closer to the water under the same span, the ground cue must win.
  assert.equal(sample(c,{...mid,y:level+rhineBridge.lowerOffset-4}).kind,'ground');
});
