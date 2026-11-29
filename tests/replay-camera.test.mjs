import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightReplay} from '../docs/flight-replay.mjs';
import {viamalaCourse} from '../docs/viamala-course.mjs';
import {DEFAULT_REPLAY_ORBIT,normalizeReplayOrbit,planReplayCameras,replayCameraFrame,replayDirectorShot} from '../docs/replay-camera.mjs';

import {cailleCourse} from '../docs/caille-course.mjs';

const flat={id:'flat',arches:[],terrainHeight:()=>0};
const rad=Math.PI/180,near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.d-b.d);
function recording(path,course=flat,exitId='hoch',opening=Infinity){
  const replay=createFlightReplay();
  const f={course,exitId,activity:'free',phase:'flying',gateResults:[],elapsed:0};
  for(const [i,[t,x,d,y,yaw]] of path.entries()){
    Object.assign(f,{x,y,d,heading:yaw*rad,clearance:y-course.terrainHeight(x,d),elapsed:Math.min(opening,t)});
    if(t>=opening){f.phase='canopy';f.canopy={elapsed:t-opening,open:Math.min(1,t-opening)};}
    if(i===0)replay.begin(f,{});
    else replay.record(f,{},t-path[i-1][0]);
  }
  f.phase='finished';replay.finish(f,{});return replay;
}

// Positions from the unassisted Westrinne reference and the manual canopy
// approach to the dry bar. t, local east, local north, LN02 elevation, yaw in degrees.
const west=[
 [0,-1469.4,521.3,1512.6,104.8],[2,-1389.2,501.8,1478.8,100.9],[4,-1306.9,489.4,1435.6,98.2],
 [6,-1222.4,474.4,1387,102.4],[8,-1134.2,453.7,1335.9,103.2],[10,-1041.8,433.7,1285.8,101.7],
 [12,-946.2,415.2,1238.3,99.6],[14,-849.1,397.3,1194,101.6],[16,-752.1,377.8,1152.5,101.7],
 [18,-656.4,355.2,1112.9,105.5],[20,-564,325,1073.8,110.3],[22,-476.4,285.8,1034.6,118.8],
 [24,-391.1,243.2,1002.6,111],[26,-303.4,216,977.6,105.8],[28,-219.5,190.2,955.8,107.4],
 [30,-138.2,171.3,932.8,95.6],[31.5,-79.2,173.1,911.7,83.7],[33.5,-30.3,180.5,894.6,70.9],
 [35.5,-18.1,198.9,889.6,10.6],[37.5,-26.9,219.3,884.7,-43],[39.5,-48.6,221.8,879.8,-106.9],
 [41.5,-60,203.2,874.9,-171.6],[43.5,-50.8,182.6,870,-215.1],[45.5,-36.6,164.5,865.1,-217.8],
 [47.5,-22.7,146.2,860.2,-217],[49.5,-8.9,127.8,855.3,-217],[51.5,4,108.8,850.4,-207.5],
 [53.5,.6,87.2,845.5,-149.5],[54.7,-9.7,77,842.4,-131.8],
];
function terrainSight(camera,pilot,course){
  const n=Math.max(1,Math.ceil(distance(camera,pilot)*2));
  for(let i=0;i<=n;i++){
    const t=i/n,x=camera.x+(pilot.x-camera.x)*t,d=camera.d+(pilot.d-camera.d)*t;
    if(camera.y+(pilot.y-camera.y)*t<course.terrainHeight(x,d)+.13)return false;
  }
  return true;
}
test('orbit elevation frames the pilot for XR independently of flight attitude; front remains level',()=>{
  assert.deepEqual(normalizeReplayOrbit({yaw:450,elevation:100,radius:-2}),{yaw:90,elevation:75,radius:2});
  assert.deepEqual(normalizeReplayOrbit({radius:NaN}),DEFAULT_REPLAY_ORBIT);
  const f={course:flat,x:10,d:22,y:30,heading:0,canopy:null};
  const rear=replayCameraFrame('orbit',f,null,{yaw:0,elevation:0,radius:6},{});
  const front=replayCameraFrame('front',f,null,null,{});
  near(rear.x,10);near(rear.d,16);near(rear.heading,0);near(rear.referencePitch,0);
  assert.ok(front.d>f.d+4&&Math.abs(front.x-f.x)>1);
  assert.ok(Math.cos(front.heading)<-.65);near(front.referencePitch,0);
  const side=replayCameraFrame('orbit',f,null,{yaw:90,elevation:0,radius:7},{});
  near(side.x,17);near(side.d,22);near(side.heading,-Math.PI/2);
  for(const elevation of [-20,16,50,75]){
    const controls={yaw:154,elevation,radius:8};
    const up=replayCameraFrame('orbit',f,null,controls,{});
    near(up.referencePitch,-elevation*rad);near(up.referencePitch,up.pitch);
    const manoeuvre={...f,roll:1.2,pitch:-.7,course:{...flat,terrainHeight:()=>f.y-.6}};
    near(replayCameraFrame('orbit',manoeuvre,null,controls,{}).referencePitch,up.referencePitch);
  }
});
test('a thin obstacle and low terrain clip the camera boom on the pilot side',()=>{
  const terrain={...flat,terrainHeight:(x,d)=>d>3&&d<4?40:0};
  const f={course:terrain,x:0,d:0,y:7,heading:0};
  let eye=replayCameraFrame('orbit',f,null,{yaw:180,elevation:0,radius:12},{});
  assert.ok(eye.d<3.1&&eye.d>1);
  f.course={...flat,obstacleAt:(x,y,d,padding)=>Math.abs(d-4)<.35+padding};
  eye=replayCameraFrame('front',f,null,null,{});
  assert.ok(eye.d<3.8);
});
test('the curve camera favours a recorded turn over a long straight and stays stationary in XR',()=>{
  const path=[[0,0,0,28,0],[2,0,80,28,0],[4,0,160,26,0],[5,4,199,24,15],
    [6,22,228,23,55],[7,55,238,22,88],[9,130,240,20,90],[13,290,240,15,90]];
  const replay=recording(path),plan=planReplayCameras(replay),f={};
  assert.ok(plan.curve.visiblePass&&plan.curve.focusTime>4&&plan.curve.focusTime<7.5);
  assert.equal(plan.gravel,null);
  replay.sample(5,f);const a=replayCameraFrame('curve',f,plan,null,{});
  replay.sample(6.7,f);const b=replayCameraFrame('curve',f,plan,null,{});
  for(const k of ['x','y','d','referenceHeading','referencePitch'])near(a[k],b[k]);
  assert.ok(Math.abs(a.heading-b.heading)>.20);
});
test('very short and straight recordings still provide a view of their own path',()=>{
  for(const path of [[[0,0,0,2,0]],[[0,0,0,14,0],[5,0,180,10,0]]]){
    const replay=recording(path),plan=planReplayCameras(replay),f={};replay.sample(plan.curve.focusTime,f);
    const a=replayCameraFrame('curve',f,plan,null,{});
    assert.ok(plan.curve.visiblePass&&a.y>1&&distance(a,f)>2);
  }
});
test('Westrinne has two distinct fixed views; the bank sees deployment and landing and is hidden on a remote crash',()=>{
  const replay=recording(west,viamalaCourse,'westrinne',31.5),plan=planReplayCameras(replay),f={};
  assert.ok(plan.gravel.visiblePass&&plan.curve.visiblePass);
  assert.ok(plan.curve.focusTime<31.5&&plan.gravel.focusTime>=30&&plan.gravel.focusTime<34);
  assert.ok(distance(plan.curve,plan.gravel)>20);
  const highlight=plan.gravel.highlightTime;
  replay.sample(highlight,f);
  assert.ok(highlight>plan.gravel.focusTime+5&&f.canopy.open>.85);
  assert.ok(distance(plan.gravel,f)>=18&&distance(plan.gravel,f)<=28,'show the open canopy filling the foreground');
  assert.ok(f.y-plan.gravel.y>2&&terrainSight(plan.gravel,f,viamalaCourse));
  near(plan.gravel.highlightHeading,Math.atan2(f.x-plan.gravel.x,f.d-plan.gravel.d));
  const eyeHeight=plan.gravel.y-viamalaCourse.terrainHeight(plan.gravel.x,plan.gravel.d);
  assert.ok(eyeHeight>=1.5&&eyeHeight<=2.5);
  for(const t of [31.5,35.5,39.5,43.5,49.5,53.5,54.7]){
    replay.sample(t,f);const a=replayCameraFrame('gravel',f,plan,null,{});
    assert.ok(terrainSight(a,f,viamalaCourse),`occluded bank view at ${t}`);
    near(a.referenceHeading,plan.gravel.referenceHeading);
  }
  replay.sample(plan.curve.focusTime,f);
  assert.ok(terrainSight(plan.curve,f,viamalaCourse));
  const early=planReplayCameras(recording(west.slice(0,3),viamalaCourse,'westrinne'));
  assert.ok(!early.gravel?.visiblePass);
  assert.equal(planReplayCameras(recording(west,viamalaCourse,'passage',31.5)).gravel,null);
});

function checkFixedShotScale(replay,plan){
  const f={};
  for(const shot of plan.shots.filter(s=>s.stand)){
    replay.sample(shot.focusTime,f);
    const metres=distance(shot.stand,f);
    assert.ok(metres<=37,`${shot.label} at ${shot.focusTime.toFixed(2)} s: ${metres.toFixed(1)} m to the pilot`);
  }
}

test('director covers the actual timeline with reproducible cuts and a wide following shot for quiet flight',()=>{
  for(const path of [[[0,0,0,45,0]],[[0,0,0,70,0],[72,0,2200,65,0]]]){
    const replay=recording(path),plan=planReplayCameras(replay),s=replayDirectorShot(plan,999);
    assert.equal(plan.shots.length,1);
    assert.equal(s.view,'orbit');assert.ok(s.orbit.radius>=6&&Math.abs(s.orbit.yaw)<15);
    assert.equal(s.start,0);near(s.end,replay.duration);assert.equal(s,replayDirectorShot(plan,-10));
  }
  const path=[];
  let x=0,d=0;
  for(let t=0;t<=38;t+=.25){
    const yaw=70*Math.max(0,Math.min(1,(t-6)/2))-85*Math.max(0,Math.min(1,(t-22)/2));
    path.push([t,x,d,46,yaw]);x+=Math.sin(yaw*rad)*6;d+=Math.cos(yaw*rad)*6;
  }
  const replay=recording(path),plan=planReplayCameras(replay),again=planReplayCameras(replay);
  assert.deepEqual(plan.shots,again.shots);
  checkFixedShotScale(replay,plan);
  const events=plan.shots.filter(s=>s.view==='curve');
  assert.equal(events.length,2);assert.ok(events[0].focusTime>5&&events[0].focusTime<9);
  assert.ok(events[1].focusTime>21&&events[1].focusTime<25);
  let end=0;const f={};
  for(const shot of plan.shots){
    near(shot.start,end);end=shot.end;assert.ok(end-shot.start>=2.8);assert.equal(replayDirectorShot(plan,shot.start),shot);
    if(shot.stand){
      for(let t=shot.start;t<shot.end;t+=.25){
        replay.sample(t,f);const actual=replayCameraFrame(shot.view,f,plan,{}, {},shot);
        near(actual.x,shot.stand.x);near(actual.referenceHeading,shot.stand.referenceHeading);
        assert.ok(Math.abs(Math.atan2(Math.sin(actual.heading-actual.referenceHeading),Math.cos(actual.heading-actual.referenceHeading)))<45*rad);
      }
    }else{
      replay.sample(shot.start,f);const eye=replayCameraFrame(shot.view,f,plan,{radius:2,yaw:170},{},shot);
      assert.ok(distance(eye,f)>6);
    }
  }
  near(end,replay.duration);assert.equal(replayDirectorShot(plan,events[0].start),events[0]);
});

test('a recorded passage under a real bridge and a low terrain pass are selected even on a straight line',()=>{
  const path=cailleCourse.glideRoute.samples.map(({station,x,d,y,heading})=>[station/37,x,d,y,heading/rad]);
  const replay=recording(path,cailleCourse),plan=planReplayCameras(replay);
  checkFixedShotScale(replay,plan);
  const bridges=plan.shots.filter(s=>s.kind==='obstacle');
  assert.ok(bridges.length>=1);const passages=cailleCourse.requiredPassages.map(p=>p.station/37);
  assert.ok(bridges.some(shot=>passages.some(t=>Math.abs(shot.focusTime-t)<1)));
  assert.ok(bridges.some(shot=>passages.every(t=>shot.start<=t&&shot.end>t)),'keep both surveyed bridge crossings in the same shot');
  const airborne=planReplayCameras(recording(path.map(([t,x,d,y,a])=>[t,x,d,y+220,a]),cailleCourse));
  assert.ok(!airborne.shots.some(s=>s.kind==='obstacle'));
  const ridge={...flat,terrainHeight:(x,d)=>45*Math.exp(-(((d-360)/65)**2))};
  const low=planReplayCameras(recording([[0,0,0,50,0],[21,0,840,50,0]],ridge));
  assert.ok(low.shots.some(s=>s.kind==='ground'&&Math.abs(s.focusTime-9)<1));
});

test('director includes a visible, fixed gravel approach only for the recorded Westrinne landing',()=>{
  const replay=recording(west,viamalaCourse,'westrinne',31.5),plan=planReplayCameras(replay);
  checkFixedShotScale(replay,plan);
  assert.ok(plan.shots.some(s=>s.kind==='wall'&&s.view==='curve'),'a viable lookout along the narrow Westrinne frames the wall flight');
  const bank=plan.shots.find(s=>s.view==='gravel');
  assert.ok(bank&&bank.start<plan.gravel.highlightTime&&bank.end>=plan.gravel.highlightTime);
  assert.ok(bank.end-bank.start>=2.8&&bank.end-bank.start<8);
  const early=planReplayCameras(recording(west.slice(0,3),viamalaCourse,'westrinne'));
  assert.ok(!early.shots.some(s=>s.view==='gravel'));
});
