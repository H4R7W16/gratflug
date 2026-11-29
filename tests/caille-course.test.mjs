import test from 'node:test';
import assert from 'node:assert/strict';
import {cailleCourse as course} from '../docs/caille-course.mjs';
import {cailleBridges,bridgeCeiling} from '../docs/caille-bridges.mjs';
import {createFlight,startFlight,setFlightActivity,updateFlight} from '../docs/flight.mjs';
import {createTrackedPilot,createTrackedControls,headTiltForPitch} from './tracked-pilot.mjs';

const {samples,start,finish,landing,planLength}=course.glideRoute;
test('Caille has two separate real-model underpasses inside its unpowered seven-gate route',()=>{
  assert.equal(course.id,'caille');
  assert.equal(course.gates.length,7);
  assert.deepEqual(course.requiredPassages.map(p=>p.name),['Caquot','Charles-Albert']);
  assert.ok(planLength>870 && planLength<875);
  assert.ok(start.y-finish.y>365 && start.y-finish.y<372);
  for(const p of [...samples,...course.gates,...course.requiredPassages,finish]){
    assert.ok(Math.abs(p.station-course.progressAt(p.x,p.d))<.02);
    assert.ok(p.y-course.terrainHeight(p.x,p.d)>28);
  }
  for(const passage of course.requiredPassages){
    const bridge=cailleBridges.find(b=>b.id===passage.id);
    assert.equal(passage.ceiling,bridgeCeiling(bridge,passage.x,passage.d));
    assert.ok(passage.ceiling-passage.y>11);
  }
  const [first,second]=course.requiredPassages;
  assert.ok(second.station-first.station>79 && second.station-first.station<82);
  assert.ok(course.gates[5].station>first.station && course.gates[5].station<second.station);
  assert.equal(landing.y,course.terrainHeight(landing.x,landing.d));
});

test('all rings and the visible finish rim have clearance against the IGN terrain and both structures',()=>{
  for(const gate of [...course.gates,finish]){
    for(let deg=0;deg<360;deg++){
      const angle=deg*Math.PI/180,side=1.3*gate.radius*Math.cos(angle);
      const x=gate.x+side*Math.cos(gate.heading),d=gate.d-side*Math.sin(gate.heading);
      const y=gate.y+1.3*gate.radius*Math.sin(angle);
      assert.ok(y-course.terrainHeight(x,d)>2);
      assert.equal(course.obstacleAt(x,y,d,.30),false);
    }
  }
});

test('closed decks, opposite approaches, outside spans, and underground paths cannot score',()=>{
  for(const passage of course.requiredPassages){
    const b=cailleBridges.find(b=>b.id===passage.id);
    const p=b.point(0,0,-45),east=b.point(0,15,-45),west=b.point(0,-15,-45);
    assert.ok(Math.abs(passage.crossing(east,west)-.5)<1e-6);
    assert.equal(passage.crossing(west,east),null);
    assert.equal(passage.crossing(p,west),0);
    assert.ok(Math.abs(passage.crossing(east,p)-1)<1e-7);
    assert.equal(passage.crossing(b.point(0,15,20),b.point(0,-15,20)),null);
    assert.equal(passage.crossing(b.point(b.span/2+15,15,-45),b.point(b.span/2+15,-15,-45)),null);
    assert.equal(passage.crossing({...east,y:500},{...west,y:500}),null);
    const top=b.point(0,0,21),bottom=b.point(0,0,-48);
    const hit=course.obstacleContact(top.x,top.y,top.d,bottom.x,bottom.y,bottom.d);
    assert.ok(hit.time>0 && hit.time<1);
    assert.equal(hit.surface,'bridge');
    assert.equal(hit.bridgeId,b.id);
    const deck=b.point(0,0,-.14);
    assert.equal(course.obstacleAt(deck.x,deck.y,deck.d,.1),true);
    assert.equal(course.obstacleAt(p.x,p.y,p.d,.75),false);
  }
});

test('both freestanding air exits use the local IGN height and are inside the surveyed boundary',()=>{
  const [west,south,east,north]=course.freeBounds;
  for(const id of ['hoch','passage']){
    const f=createFlight(course);
    assert.ok(setFlightActivity(f,'free',id));
    startFlight(f);
    const [label,x,d,clear,yaw]=course.freeExits[id];
    assert.ok(label && x>west && x<east && d>south && d<north && clear>90);
    assert.ok(Math.abs(f.y-course.terrainHeight(x,d)-clear)<1e-6);
    assert.ok(Math.abs(f.heading-yaw*Math.PI/180)<1e-8);
    assert.equal(f.heightAssist,false);
    updateFlight(f,{},1/30);
    assert.equal(f.phase,'flying');
    assert.equal(f.passageIndex,0);
  }
});

function replay(hz,mode,device){
  const f=createFlight(course,mode),arms=createTrackedPilot();
  startFlight(f);
  let min=Infinity,frame=0,decision=-1,keyTurn=0;
  while((f.phase==='flying'||f.phase==='canopy') && frame++<105*hz){
    const wing=f.phase==='flying',t=wing?f.elapsed:f.canopy.elapsed;
    let turn=wing?0:t>=2&&t<9?-.15:0;
    let pitch=wing?(t<13?-.75:.9):0;
    if(device==='keys'){
      // Neutral at the start; W to dive, release, then S to open. The
      // parachutist uses ordinary left/right keys to aim at the marked ground.
      pitch=wing?(t<2.5?0:t<11?-1:t<14?0:1):0;
      if(!wing && Math.floor(t*5)!==decision){
        decision=Math.floor(t*5);
        const dx=landing.x-f.x,dd=landing.d-f.d;
        const error=Math.atan2(dx,dd)-f.canopy.heading;
        const correction=Math.atan2(Math.sin(error),Math.cos(error))-.50*f.roll/.24;
        keyTurn=t>1.6&&Math.hypot(dx,dd)>10&&Math.abs(correction)>.035?Math.sign(correction):0;
      }
      turn=wing?0:keyTurn;
    }
    let input={turn,pitch};
    if(device==='arms'){
      input=arms(turn,pitch,hz);
    }
    updateFlight(f,input,1/hz);
    if(wing)min=Math.min(min,f.clearance);
  }
  return {f,min};
}
test('physical gesture variations still clear both bridges and hit the seven gates',()=>{
  // Grip offsets in metres, measured in the calibrated hip pose. Test both
  // modes with timing, lateral opening and temporary opposite hand height.
  for(const mode of ['beginner','advanced'])for(const delay of [-.25,0,.25])
    for(const extraOpening of [-.01,0,.01])for(const bank of [-.02,0,.02]){
      const f=createFlight(course,mode),grips=createTrackedControls();
      startFlight(f);
      for(let frame=0;frame<72*36&&f.phase==='flying';frame++){
        const early=f.elapsed<13+delay;
        const reach=early?.09040:.38542+extraOpening;
        const tilt=headTiltForPitch(early ? -.75 : .9);
        updateFlight(f,grips(reach,tilt,f.elapsed>=9 && f.elapsed<11?bank:0,72),1/72);
      }
      const sample=[mode,delay,extraOpening,bank].join('/');
      assert.equal(f.passageIndex,2,sample);assert.equal(f.hits,7,sample);
      assert.equal(f.canopy?.reason,'finish',sample);
    }
});

test('extreme unpowered line scores both bridges and all gates, then lands at the marker at 30/72/90 Hz',()=>{
  for(const hz of [30,72,90])for(const device of ['stick','arms']){
    const f=createFlight(course,'extreme'),arms=createTrackedPilot();
    startFlight(f);
    let floor=Infinity,peak=0;
    while(f.phase==='flying' && f.elapsed<25){
      const pitch=course.progressAt(f.x,f.d)<520?-.62:.60;
      updateFlight(f,device==='arms'?arms(0,pitch,hz):{pitch},1/hz);
      floor=Math.min(floor,f.clearance);
      peak=Math.max(peak,f.travelSpeed);
    }
    const label=device+' at '+hz+' Hz';
    assert.equal(f.heightAssist,false,label);
    assert.equal(f.hits,7,label);assert.equal(f.passageIndex,2,label);
    assert.equal(f.canopy?.reason,'finish',label);
    assert.ok(f.elapsed>16.6 && f.elapsed<16.8,label);
    assert.ok(floor>27 && peak*3.6>242,label);
    for(let i=0;f.phase==='canopy' && i<90*hz;i++){
      const t=f.canopy.elapsed;
      updateFlight(f,{turn:t>2 && t<9?-.153:0},1/hz);
    }
    assert.equal(f.canopy.outcome,'landed',label);
    assert.ok(Math.hypot(f.x-landing.x,f.d-landing.d)<landing.radius,label);
  }
});

test('the extreme dive cannot tunnel through either bridge deck at 95 m/s',()=>{
  for(const b of cailleBridges)for(const hz of [30,72,90]){
    const f=createFlight(course,'extreme');
    startFlight(f);
    Object.assign(f,b.point(0,0,1.25),{freeAirSpeed:95,freeAngle:-1.27});
    for(let i=0;i<5 && f.phase==='flying';i++)updateFlight(f,{pitch:-1},1/hz);
    assert.equal(f.impact?.surface,'bridge',b.id);
    assert.equal(f.impact.kind,'hard');
    assert.ok(f.impact.normalSpeed>89 && f.impact.speed>94);
  }
});

test('ordinary stick, calibrated head and arms, and digital key inputs finish both underpasses and land softly',()=>{
  for(const mode of ['beginner','advanced'])for(const hz of [30,72,90])for(const device of ['stick','arms','keys']){
    const {f,min}=replay(hz,mode,device),message=[mode,hz,device].join(' ');
    assert.equal(f.hits,7,message);
    assert.equal(f.passageIndex,2,message);
    assert.equal(f.finishCrossed,true,message);
    assert.equal(f.canopy?.reason,'finish',message);
    assert.equal(f.canopy?.outcome,'landed',message);
    assert.ok(min>25,message);
    assert.ok(Math.hypot(f.x-landing.x,f.d-landing.d)<7,message);
  }
});
