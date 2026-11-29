import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,courseDistance,deployParachute,finishCanopy,flightDistance,resetFlight,setFlightActivity,setFlightMode,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import {flightResult} from '../docs/flight-result.mjs';
import {freeGlideRatio} from '../docs/free-flight.mjs';
import {createTrackedPilot} from './tracked-pilot.mjs';
import {withGateRoute} from '../docs/gate-routes.mjs';
import {ruinaultaCourse} from '../docs/ruinaulta-course.mjs';

const trim=44,hd=trim*Math.cos(Math.atan(1/2.8));
// A west/east or southbound test track, independent of the north coordinate
// and of either of the original ground-following course functions.
function track({heading=Math.PI,gates=[55,110,165],finish=240}={}){
  const start={x:100,y:950,d:320,heading};
  const point=s=>({x:start.x+s*Math.sin(heading),y:start.y-s/2.8,d:start.d+s*Math.cos(heading),heading,station:s,radius:8});
  return {
    id:'ruinaulta',length:110,gateRouteId:'hochlinie',terrainHeight:()=>180,arches:[],
    routeCenter(){throw Error('route centering in a scored glide');},
    routeAltitude(){throw Error('altitude guidance in a scored glide');},
    geo:{toLV95:(x,d)=>({e:2743500+x,n:1185500+d})},
    progressAt:(x,d)=>Math.max(0,Math.min(finish,(x-start.x)*Math.sin(heading)+(d-start.d)*Math.cos(heading))),
    glideRoute:{start,finish:{...point(finish),radius:12},planLength:finish},
    gates:gates.map(point),
  };
}
function launch(course,mode='beginner'){
  const f=createFlight(course,mode);
  startFlight(f);return f;
}
function run(f,seconds,hz=72,command={}){
  const phase=f.phase;
  for(let i=0;i<Math.ceil(seconds*hz) && f.phase===phase;i++)updateFlight(f,command,1/hz);
}
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' should be close to '+b);

function passageAt(station,ceiling=Infinity) {
  return {crossing(from,to){
    const d=320-station;
    if(from.d<d || to.d>d || to.d>=from.d)return null;
    const t=(from.d-d)/(from.d-to.d);
    return from.y+(to.y-from.y)*t<ceiling?t:null;
  }};
}

test('the two passages must be flown under their ceilings and in order before the finish',()=>{
  for(const [passages,count,title] of [
    [[passageAt(40),passageAt(60)],2,'Doppelpassage geschafft'],
    [[passageAt(40,905),passageAt(60)],0,'Doppelpassage verfehlt'],
    [[passageAt(40),passageAt(60,905)],1,'Doppelpassage verfehlt'],
    [[passageAt(40.3),passageAt(40.1)],1,'Doppelpassage verfehlt']
  ]){
    const course=track();
    course.requiredPassages=passages;
    const f=launch(course);run(f,8,30);
    assert.equal(f.passageIndex,count);
    assert.equal(f.canopy.reason,'finish');
    assert.equal(flightResult(f).title,title);
    resetFlight(f);assert.equal(f.passageIndex,0);
  }
});

test('early canopy and a nearer solid obstacle clip passage scoring',()=>{
  const course=track();
  course.requiredPassages=[passageAt(30),passageAt(40)];
  const f=launch(course);run(f,.8);
  assert.equal(f.passageIndex,1);deployParachute(f,'manual');run(f,.8);
  assert.equal(f.passageIndex,1);assert.doesNotMatch(flightResult(f).title,/geschafft/);
  resetFlight(f);startFlight(f);
  course.obstacleContact=(_x,_y,d0,_ex,_ey,d1)=>{
    const d=320-29.95;
    return d0>=d && d1<=d?{time:(d0-d)/(d0-d1),nx:0,ny:0,nd:1}:null;
  };
  run(f,2);assert.equal(f.phase,'crashed');assert.equal(f.passageIndex,0);
});

test('scored glide initializes the surveyed start and preserves physical glide, retry and pause state',()=>{
  const c=track({gates:[],finish:1600});
  for(const mode of ['beginner','advanced']){
    const f=launch(c,mode);
    assert.equal(f.activity,'gates');assert.equal(f.heightAssist,false);
    assert.deepEqual([f.x,f.y,f.d,f.heading],[100,950,320,Math.PI]);
    assert.ok(f.d>c.length);assert.equal(deployParachute(f,'finish'),false);
    run(f,6);
    assert.equal(f.phase,'flying');close(f.freeDistance,hd*6);close(f.d,320-hd*6);
    close(f.freeDrop,f.freeDistance/2.8);close(freeGlideRatio(f),2.8);
    togglePause(f);assert.equal(setFlightMode(f,'advanced'),true);
    const at=[f.x,f.y,f.d,f.heading,f.freeAirSpeed];updateFlight(f,{turn:1},1);
    assert.deepEqual([f.x,f.y,f.d,f.heading,f.freeAirSpeed],at);
    togglePause(f);run(f,.6,72,{turn:1});assert.ok(f.heading>Math.PI);
    resetFlight(f);assert.equal(setFlightActivity(f,'gates','hoch',true),true);
    assert.equal(f.heightAssist,false);assert.equal(f.passed,0);close(f.d,320);close(f.freeDrop,0);
  }
});

test('negative-depth targets score in sequence; close misses count once and the exact finish opens the canopy',()=>{
  for(const hz of [30,72,90])for(const mode of ['beginner','advanced']){
    const c=track();
    c.gates[1].x+=21;
    const f=launch(c,mode);run(f,30,hz);
    assert.equal(f.phase,'canopy');assert.equal(f.canopy.reason,'finish');
    assert.deepEqual(f.gateResults,[true,false,true]);assert.equal(f.hits,2);assert.equal(f.passed,3);
    assert.equal(f.finishCrossed,true);assert.equal(f.finishMissed,false);
    close(f.y,c.glideRoute.finish.y);close(f.d,c.glideRoute.finish.d);close(f.elapsed,240/hd);
    assert.equal(courseDistance(c,c.length),240);assert.equal(flightDistance(f),240);
    close(f.freeDistance,240);assert.equal(f.canopy.deploymentProgress,240);
    const stats=[f.freeDistance,f.elapsed,f.hits,f.passed,f.canopy.heading];
    run(f,3,hz);assert.deepEqual([f.freeDistance,f.elapsed,f.hits,f.passed,f.canopy.heading],stats);
    assert.equal(finishCanopy(f),true);
  }
});

test('a horizontal ring measures an actual 3D crossing and a later valid entry closes a distant missed gate',()=>{
  const c=track({heading:Math.PI/2,gates:[35,72,103],finish:170});
  c.gates[0].normal={x:0,y:1,d:0}; // descending through its back face
  c.gates[1].normal={x:0,y:-1,d:0};c.gates[1].d+=190;
  c.gates[2].normal={x:0,y:-1,d:0};
  const f=launch(c);run(f,1.9);
  assert.equal(f.passed,0);
  run(f,2);assert.deepEqual(f.gateResults,[false,false,true]);assert.equal(f.hits,1);
  run(f,1);assert.equal(f.phase,'canopy');close(f.d,c.glideRoute.start.d);
});

test('a missed finish remains flyable; a backward pass cannot finish but a subsequent front entry does',()=>{
  const c=track({gates:[30],finish:85});
  c.glideRoute.finish.x+=20;
  const f=launch(c);run(f,2.5);
  assert.equal(f.finishMissed,true);assert.equal(f.finishCrossed,false);assert.equal(f.canopy,null);
  assert.equal(deployParachute(f,'finish'),false);
  const goal=c.glideRoute.finish;
  // Fixture positions either side of exactly the same ring isolate its sidedness.
  Object.assign(f,{x:goal.x,y:goal.y+3/2.8,d:goal.d-3,heading:0});
  run(f,.2);assert.equal(f.phase,'flying');
  Object.assign(f,{x:goal.x,y:goal.y+3/2.8,d:goal.d+3,heading:Math.PI});
  run(f,.2);assert.equal(f.phase,'canopy');assert.equal(f.finishMissed,false);
  assert.equal(f.hits,1);assert.equal(f.passed,1);
});

test('manual deployment freezes score, actual path, elapsed time and projected course progress separately',()=>{
  const c=track({gates:[20,120],finish:400});
  const f=launch(c);run(f,1.8,72,{turn:1});assert.ok(f.passed>0);
  const progress=flightDistance(f),actual=f.freeDistance,time=f.elapsed;
  assert.ok(actual>progress+.2);assert.equal(deployParachute(f),true);
  run(f,3,72,{turn:-1});assert.equal(freeGlideRatio(f),null);
  assert.equal(flightDistance(f),progress);assert.equal(f.freeDistance,actual);assert.equal(f.elapsed,time);
  assert.equal(f.canopy.reason,'manual');assert.equal(finishCanopy(f),true);
  startFlight(f);assert.equal(f.hits,0);assert.equal(f.phase,'flying');assert.equal(f.canopy,null);
});

test('an earlier solid contact or map edge stops scoring before the goal; a clean earlier goal opens',()=>{
  const blocked=track({gates:[4,7],finish:12});
  blocked.obstacleContact=(x0,y0,d0,x1,y1,d1)=>{
    const plane=blocked.glideRoute.start.d-5;
    if(d0<plane || d1>plane)return null;
    return {time:(d0-plane)/(d0-d1),nx:0,ny:0,nd:1};
  };
  const f=launch(blocked);run(f,1);
  assert.equal(f.phase,'crashed');assert.equal(f.impact.surface,'bridge');assert.deepEqual(f.gateResults,[true,null]);
  close(f.freeDistance,5);assert.equal(f.canopy,null);
  for(const [distance,phase] of [[3,'canopy'],[14,'finished']]){
    const c=track({heading:Math.PI/2,gates:[],finish:distance});
    // Keep the eastern regional margin 7 m beyond the start.
    c.geo.toLV95=(x,d)=>({e:2746214+x-c.glideRoute.start.x,n:1185500+d});
    const p=launch(c);run(p,1);
    assert.equal(p.phase,phase);assert.equal(p.freeEnd,phase==='finished'?'boundary':null);
    close(p.freeDistance,Math.min(7,distance),.001);
  }
});

function lookAhead(route,station){
  const {samples,finish}=route;
  if(station>finish.station){
    const extra=station-finish.station;
    return {x:finish.x+extra*Math.sin(finish.heading),d:finish.d+extra*Math.cos(finish.heading)};
  }
  const i=samples.findIndex(p=>p.station>=station),a=samples[i-1],b=samples[i];
  const u=(station-a.station)/(b.station-a.station);
  return {x:a.x+(b.x-a.x)*u,d:a.d+(b.d-a.d)*u};
}

test('real Ruinaulta scored glide is manually steerable from the air start to the gravel bank',()=>{
  const course=withGateRoute(ruinaultaCourse,'hochlinie');
  for(const mode of ['beginner','advanced'])for(const hz of [30,72,90])for(const source of ['arms','stick','keys']){
    const f=launch(course,mode),arms=createTrackedPilot();
    let tick=-1,bank=0,pulse=0;
    while(f.phase==='flying' && f.elapsed<70){
      const decision=Math.floor(f.elapsed*10);
      if(tick!==decision){
        // Aim down the visible line at a human input cadence. No pitch replay
        // or pre-recorded controller sequence is needed for the descent.
        const aim=lookAhead(course.glideRoute,flightDistance(f)+77);
        const angle=Math.atan2(aim.x-f.x,aim.d-f.d)-f.heading;
        bank=Math.max(-.7,Math.min(.7,angle*(mode==='beginner'?5.8:4.6)));
        if(source==='keys'){
          pulse+=Math.abs(bank);
          if(pulse>=1){pulse--;bank=Math.sign(bank);}else bank=0;
        }
        tick=decision;
      }
      const cmd=source==='arms'?arms(bank,0,hz):{turn:bank,pitch:0};
      updateFlight(f,cmd,1/hz);
    }
    const label=[mode,hz,source].join('/');
    assert.equal(f.phase,'canopy',label);assert.equal(f.canopy.reason,'finish',label);
    assert.equal(f.hits,10,label);assert.equal(f.passed,10,label);
    assert.ok(f.freeDrop>550 && f.freeDrop<575,label);
    assert.ok(f.elapsed>36 && f.elapsed<38,label);
    run(f,24,hz);assert.equal(f.canopy.outcome,'landed',label);
    const land=course.glideRoute.landing;
    assert.ok(Math.hypot(f.x-land.x,f.d-land.d)<12,label);
  }
  const neutral=launch(course);run(neutral,65);
  assert.equal(neutral.phase,'crashed');assert.ok(neutral.hits<5);
});
