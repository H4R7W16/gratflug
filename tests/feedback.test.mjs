import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeedback, feedbackCue, pulseController} from '../docs/feedback.mjs';
import {impactReport,normalizeSettings} from '../docs/settings.mjs';
import {createFlightBoard} from '../docs/xr-board.mjs';

test('a maneuver pulses once until released; sustained speed pulses at a lower rate',()=>{
  const g={next:0,armed:true}, hard={speed:.1,maneuver:.99,side:-1};
  assert.equal(feedbackCue(g,hard,30).side,-1);
  assert.equal(feedbackCue(g,hard,900),null);
  const fast={speed:.90,maneuver:.1,side:0};
  assert.equal(feedbackCue(g,fast,1000).kind,'speed');
  assert.equal(feedbackCue(g,fast,1200),null);
  assert.equal(feedbackCue(g,fast,2250).kind,'speed');
  assert.equal(feedbackCue(g,hard,3550).kind,'maneuver');
});
test('parachute feedback marks extraction and line tension only once each',()=>{
  const pulses=[],feedback=createFeedback(()=>({haptics:true,sound:false}),(...args)=>pulses.push(args));
  feedback.deploy();
  const flight={phase:'canopy',canopy:{open:.14}};
  feedback.update(flight,100);
  assert.deepEqual(pulses,[[.34,70,0]]);
  flight.phase='paused';
  feedback.update(flight,120);
  assert.deepEqual(pulses.at(-1),[0,0,0]);
  flight.phase='canopy';flight.canopy.open=.42;
  feedback.update(flight,200);
  feedback.update(flight,500);
  assert.deepEqual(pulses,[[.34,70,0],[0,0,0],[.29,78,0]]);
});

test('both XR actuator APIs are optional and never interrupt flight',async()=>{
  const calls=[];
  assert.equal(pulseController({},.5,60),false);
  assert.equal(pulseController({hapticActuators:[{pulse:(...v)=>calls.push(v)}]},.5,60),true);
  assert.deepEqual(calls[0],[.5,60]);
  assert.equal(pulseController({vibrationActuator:{playEffect:(...v)=>calls.push(v)}},.45,80),true);
  assert.equal(calls[1][0],'dual-rumble');assert.equal(calls[1][1].duration,80);
  assert.equal(pulseController({hapticActuators:[{pulse(){throw Error('disconnected');}}]},1,5),false);
  assert.equal(pulseController({hapticActuators:[{pulse:()=>Promise.reject(Error('unavailable'))}]},.5,80),true);
  await new Promise(resolve=>setTimeout(resolve,0));
});
test('end cards distinguish a gentle contact with stone from a hard ground impact',()=>{
  assert.match(impactReport({kind:'touchdown',surface:'arch'}).title,/gestreift/);
  assert.match(impactReport({kind:'hard',surface:'ground'}).title,/Harter/);
  assert.match(impactReport({kind:'lava',surface:'lava'}).title,/Lava/);
});
const flick=(b,x,y,time=0)=>{b.move(0,0,time);b.move(x,y,time);};

test('immersive menu opens each group, preserves selection on back and keeps Ego camera positions locked',()=>{
  const s=normalizeSettings();let resets=0;
  const b=createFlightBoard(()=>s,(k,v)=>s[k]=v,()=>resets++,()=>{});
  b.context('paused','silbergrat');
  b.toggle();assert.equal(b.page,'menu');
  b.choose();assert.equal(b.page,'settings');
  flick(b,1,0);assert.equal(s.mode,'advanced');b.move(1,0);assert.equal(s.mode,'advanced');
  b.back();flick(b,0,1);b.choose();assert.equal(b.page,'camera');
  // In Ego, Down skips distance, height, offset and reset to the Back row.
  const locked=[s.distance,s.height,s.side];
  flick(b,0,1);flick(b,1,0);b.choose();assert.equal(b.page,'menu');
  assert.equal(s.view,'first');assert.deepEqual([s.distance,s.height,s.side],locked);assert.equal(resets,0);
  b.choose();assert.equal(b.page,'camera');
  flick(b,1,0);assert.equal(s.view,'chase');
  flick(b,0,1);flick(b,1,0);assert.equal(s.distance,0);
  for(let i=0;i<3;i++)flick(b,0,1);
  flick(b,1,0);assert.equal(s.pilotTransparency,25);
  flick(b,-1,0);assert.equal(s.pilotTransparency,0);
  flick(b,0,1);b.choose();assert.equal(resets,1);
  b.back();flick(b,0,1);b.choose();assert.equal(b.page,'head');
  b.back();flick(b,0,1);b.choose();assert.equal(b.page,'tutorial');
  b.back();assert.equal(b.page,'menu');b.back();assert.equal(b.active,false);
});
test('holding the stick adjusts an unlocked camera gradually; a lateral flick cannot leave the run',()=>{
  const s=normalizeSettings({view:'chase'});let left=false;
  const b=createFlightBoard(()=>s,(k,v)=>s[k]=v,()=>{},()=>{left=true;});
  b.context('paused','silbergrat');
  b.toggle();flick(b,0,1);b.choose();flick(b,0,1);flick(b,1,0,15);
  assert.equal(s.distance,0);b.move(1,0,280);assert.equal(s.distance,0);
  b.move(1,0,525);assert.equal(s.distance,.1);b.move(1,0,710);assert.equal(s.distance,.2);
  b.back();b.back();flick(b,0,-1);b.choose();assert.equal(b.page,'end');
  flick(b,1,0);assert.equal(left,false);
  b.choose();assert.equal(b.page,'flight');assert.equal(left,false);
  b.choose();flick(b,0,1);flick(b,1,0);assert.equal(left,false);
  b.choose();assert.equal(left,true);assert.equal(b.page,'atlas');
});
