import assert from 'node:assert/strict';
import test from 'node:test';
import {ruinaultaCourse as course} from '../docs/ruinaulta-course.mjs';
import {createFlight,deployParachute,setFlightActivity,startFlight,togglePause,updateFlight} from '../docs/flight.mjs';
import {discoveriesFor,trackDiscoveries} from '../docs/discoveries.mjs';
import {freeExitOptions} from '../docs/free-flight.mjs';
import {rhineBendInput} from './ruinaulta-bend-pilot.mjs';

function launch(exit='rheinbogen',mode='beginner',assist=false) {
  const f=createFlight(course,mode);
  assert.ok(setFlightActivity(f,'free',exit,assist));
  startFlight(f);
  return f;
}

test('both places launch at one shared turn whilst the legacy Ruinaulta exits stay available',()=>{
  assert.deepEqual(freeExitOptions(course).map(({id})=>id),['hoch','passage','rheinbogen']);
  assert.deepEqual(discoveriesFor(course.id).map(({id,exitId,category})=>[id,exitId,category]),[
    ['conn-kiesbank','rheinbogen','terrain'],['conn-felswand','rheinbogen','view']
  ]);
  const f=launch();
  assert.deepEqual([f.x,f.d,f.y],[-155,250,804]);
  assert.deepEqual([launch('hoch').x,launch('passage').x],[-597,-303]);
});

test('the two unassisted glide lines fly the same bend, earn uniquely and can deploy after the runout',()=>{
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90]){
    const positions=[];
    for(const [line,end] of [['kiesbank',560],['felswand',525]]){
      const f=launch('rheinbogen',mode),label=[mode,hz,line].join('/');
      let position,clearance=Infinity;
      while(f.phase==='flying'&&f.d<end&&f.elapsed<25){
        updateFlight(f,rhineBendInput(f,line),1/hz);
        if(f.d>=510 && !position)position=[f.x,f.y];
        clearance=Math.min(clearance,f.clearance);
      }
      assert.equal(f.phase,'flying',label);
      assert.ok(clearance>13,label);
      assert.equal(f.heightAssist,false,label);
      assert.deepEqual(f.discoveredIds,['conn-'+line],label);
      assert.ok(position,label);
      positions.push(position);
      assert.ok(deployParachute(f));
      while(f.phase==='canopy'&&f.canopy.elapsed<80)updateFlight(f,{turn:line==='kiesbank'&&f.canopy.elapsed<3?.55:0},1/hz);
      assert.equal(f.canopy.outcome,'landed',label);
    }
    assert.ok(positions[0][0]-positions[1][0]>65);
    assert.ok(positions[1][1]-positions[0][1]>12);
  }
});

test('a straight pass from Conn, the assisted overflight and a reverse crossing earn neither place',()=>{
  for(const [exit,assist,line] of [['hoch',false,null],['rheinbogen',true,'kiesbank'],['rheinbogen',true,'felswand']]){
    const f=launch(exit,'beginner',assist);
    for(let i=0;i<72*29&&f.d<565&&f.phase==='flying';i++){
      updateFlight(f,line?rhineBendInput(f,line):{},1/72);
    }
    assert.ok(f.d>=525);
    assert.deepEqual(f.discoveredIds,[]);
    assert.equal(f.passed,0);
  }
  const f=launch();
  for(const place of discoveriesFor(course.id)){
    for(const {x,y,d} of [...place.sections].reverse()){
      Object.assign(f,{x,y,d:d-3});
      trackDiscoveries(f,x,y,d+3,y);
    }
  }
  assert.deepEqual(f.discoveredIds,[]);
});

test('pausing mid-turn freezes discovery progress and resuming never awards the other line',()=>{
  const f=launch();
  while(f.phase==='flying'&&f.d<475)updateFlight(f,rhineBendInput(f,'kiesbank'),1/72);
  assert.ok(f.discoveryProgress['conn-kiesbank']>=1);
  const progress=structuredClone(f.discoveryProgress),d=f.d;
  togglePause(f);updateFlight(f,{turn:1,pitch:-1},2);
  assert.equal(f.d,d);assert.deepEqual(f.discoveryProgress,progress);
  togglePause(f);
  while(f.phase==='flying'&&f.d<560)updateFlight(f,rhineBendInput(f,'kiesbank'),1/72);
  assert.deepEqual(f.discoveredIds,['conn-kiesbank']);
  assert.equal(f.passed,0);
});

test('the wall line must turn toward the river at the last window',()=>{
  const commands=[
    [282,-.104,.710], [314,-1,-.726], [346,-1,1],
    [378,1,.734], [410,1,.161], [442,1,1],
    [474,-.159,.918], [506,-.761,.627], [525,-1,.83],
  ];
  const f=launch();
  for(const [end,turn,pitch] of commands){
    while(f.phase==='flying'&&f.d<end&&f.elapsed<20)updateFlight(f,{turn,pitch},1/30);
  }
  assert.equal(f.phase,'flying');
  assert.ok(f.d>=525&&f.heading<0);
  assert.deepEqual(f.discoveredIds,[]);
});
