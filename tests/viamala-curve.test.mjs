import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,createFlight,deployParachute,groundAt,resetFlight,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {readFlightOptions,writeFlightOptions} from '../docs/flight-options.mjs';
import * as exits from '../docs/free-flight.mjs';
import {viamalaCourse as course} from '../docs/viamala-course.mjs';
import {discoveriesFor,trackDiscoveries} from '../docs/discoveries.mjs';
import {viamalaCurveInput} from './viamala-curve-pilot.mjs';

test('the Viamala keeps its existing exits alongside the Ostwand and Westrinne lines',()=>{
  assert.deepEqual(exits.freeExitOptions(course),[
    {id:'hoch',label:'Westflanke'}, {id:'passage',label:'Schluchteingang'}, {id:'kurvenwechsel',label:'Kurvenwechsel'}, {id:'ostwand',label:'Ostwand'}, {id:'westrinne',label:'Westrinne'}
  ]);
  const f=createFlight(course);
  assert.equal(setFlightActivity(f,'free','passage'),true);
  assert.deepEqual([f.x,f.d,f.y,f.heading],[94,145,groundAt(course,94,145)+68,-36.8*Math.PI/180]);
  assert.equal(setFlightActivity(f,'free','kurvenwechsel'),true);
  assert.equal(f.exitId,'kurvenwechsel');
  const initial=[f.x,f.d,f.y,f.heading];
  startFlight(f);f.x=120;f.d=34;f.heading=0;
  resetFlight(f);
  assert.deepEqual([f.x,f.d,f.y,f.heading],initial);
  assert.equal(f.exitId,'kurvenwechsel');
  assert.equal(f.heightAssist,false);
  assert.equal(setFlightActivity(f,'free','kurvenwechsel',true),true);
  assert.equal(f.heightAssist,true);
});

test('valid additional exit IDs round trip through URLs and unknown or foreign IDs fall back on the selected course',()=>{
  const url=new URL('https://example.test/?kurs=viamala&flug=frei&absprung=kurvenwechsel');
  const options=readFlightOptions(url.searchParams);
  assert.equal(options.exitId,'kurvenwechsel');
  assert.equal(writeFlightOptions(new URL('https://example.test/?kurs=viamala'),options).href,url.href);
  for(const model of [COURSES[0],course]){
    const f=createFlight(model);
    for(const id of ['unbekannt','__proto__','constructor']){
      assert.equal(setFlightActivity(f,'free',id),true);
      assert.equal(f.exitId,'hoch');
    }
  }
  const f=createFlight(course);
  setFlightActivity(f,'free','kurvenwechsel');
  resetFlight(f,COURSES[0]);
  assert.equal(f.exitId,'hoch');
  assert.equal(writeFlightOptions(url,f).searchParams.has('absprung'),false);
});

test('the curve discovery launch and picker point to the same repeatable exit',()=>{
  const [site]=discoveriesFor(course.id);
  assert.ok(site);
  assert.equal(site.exitId,'kurvenwechsel');
  assert.equal(site.category,'terrain');
  assert.ok(site.sections.length>=4);
});

function launch(mode='beginner'){
  const f=createFlight(course,mode);
  setFlightActivity(f,'free','kurvenwechsel');
  startFlight(f);
  return f;
}
function fly(f,variant,hz,until=224){
  let clearance=Infinity,inside=Infinity,continuous=0,wallTime=0;
  while(f.phase==='flying'&&f.d>until&&f.elapsed<22){
    updateFlight(f,viamalaCurveInput(f,variant),1/hz);
    clearance=Math.min(clearance,f.clearance);
    if(f.d<=490){
      const gaps=[-1,1].map(sign=>{
        for(let n=1;n<=75;n++){
          const side=sign*n;
          if(groundAt(course,f.x+side*Math.cos(f.heading),f.d-side*Math.sin(f.heading))>f.y+5)return n;
        }
        return Infinity;
      });
      inside=Math.min(inside,gaps[0]);
      continuous=gaps.every(Number.isFinite)?continuous+1/hz:0;
      wallTime=Math.max(wallTime,continuous);
    }
  }
  return {clearance,inside,wallTime};
}
test('both curve approaches earn the discovery without height assist and leave room to open the canopy',()=>{
  for(const mode of ['beginner','advanced'])for(const hz of [30,72,90]){
    const lines={};
    for(const variant of ['early','late']){
      const f=launch(mode), label=[mode,hz,variant].join('/');
      lines[variant]=fly(f,variant,hz);
      assert.equal(f.phase,'flying',label);
      assert.equal(f.heightAssist,false,label);
      assert.deepEqual(f.discoveredIds,['kurvenwechsel'],label);
      assert.ok(lines[variant].clearance>20&&lines[variant].wallTime>3,label);
      assert.ok(deployParachute(f),label);
      while(f.phase==='canopy'&&f.canopy.elapsed<80)updateFlight(f,{},1/hz);
      assert.equal(f.canopy.outcome,'landed',label);
    }
    assert.ok(lines.early.inside>=lines.late.inside+4);
  }
});

test('reversing, skipping the second bend or crashing in it does not complete the discovery',()=>{
  const [site]=discoveriesFor(course.id);
  const [entry,first,second,exit]=site.sections;
  function cross(f,s,direction=-1,x=s.x){
    const sideDelta=3*(s.eastSlope?.min ? .45 : s.eastSlope?.max ? .28 : 0)*direction*-1;
    Object.assign(f,{x:x+sideDelta,y:s.y,d:s.d+3*direction});
    trackDiscoveries(f,x-sideDelta,s.y,s.d-3*direction,s.y);
  }
  const shortcut=launch();
  cross(shortcut,entry);cross(shortcut,first);
  assert.equal(shortcut.discoveryProgress.kurvenwechsel,2);
  cross(shortcut,second,-1,second.x+second.halfWidth+8);cross(shortcut,exit);
  assert.deepEqual(shortcut.discoveredIds,[]);
  const reverse=launch();
  for(const section of [...site.sections].reverse())cross(reverse,section,1);
  assert.deepEqual(reverse.discoveredIds,[]);
  const crash=launch();
  fly(crash,'early',72,312);
  assert.equal(crash.discoveryProgress.kurvenwechsel,2);
  crash.x=course.routeCenter(crash.d)+65;crash.y=groundAt(course,crash.x,crash.d)+1;
  updateFlight(crash,{},1/72);
  assert.equal(crash.phase,'crashed');
  assert.deepEqual(crash.discoveredIds,[]);
});

test('the runout stays visible along the unassisted approach over the rendered terrain surface',()=>{
  const f=launch();
  const d=220,x=course.routeCenter(d),y=groundAt(course,x,d)+4;
  const testView=()=>{
    assert.ok(Math.abs(Math.atan2(Math.sin(Math.atan2(x-f.x,d-f.d)-f.heading),Math.cos(Math.atan2(x-f.x,d-f.d)-f.heading)))<.48);
    assert.equal(course.corridor.extreme.sweptGroundTime(f.x,f.y,f.d,x,y,d,0,4),Infinity);
  };
  testView();
  fly(f,'early',72,425);
  testView();
});

test('a line held straight through the gorge cannot earn the curve discovery',()=>{
  for(const pitch of [.25,.5,.75]){
    const f=launch();
    while(f.phase==='flying'&&f.d>218&&f.elapsed<22)updateFlight(f,{turn:0,pitch},1/60);
    assert.equal(f.phase,'flying');
    assert.deepEqual(f.discoveredIds,[]);
  }
});
