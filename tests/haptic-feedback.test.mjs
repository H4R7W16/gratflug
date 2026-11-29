import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeedback,feedbackCue,pulseController} from '../docs/feedback.mjs';

const calm={speed:0,maneuver:0,side:0};
function collect(metrics, proximity, length=4000){
  const out=[],gate={armed:true};
  for(let now=0;now<length;now+=10){
    const cue=feedbackCue(gate,metrics,now,proximity);
    if(cue)out.push({now,...cue});
  }
  return out;
}

test('airspeed has distinct strength and spacing, both hands, and periods of silence',()=>{
  assert.deepEqual(collect({...calm,speed:.18},null),[]);
  const brisk=collect({...calm,speed:.30},null);
  const fast=collect({...calm,speed:1},null);
  assert.ok(fast.length>brisk.length && brisk.length>1);
  assert.ok(fast[0].strength>brisk[0].strength+.24);
  for(const [i,beat] of fast.entries()){
    assert.equal(beat.kind,'speed');assert.equal(beat.side,0);
    assert.ok(beat.duration<=105);
    if(i)assert.ok(beat.now-fast[i-1].now-fast[i-1].duration>520);
  }
});

test('a loaded turn or abrupt pitch preempts speed and cannot continuously retrigger',()=>{
  const g={armed:true};
  assert.equal(feedbackCue(g,{...calm,speed:.7},0).kind,'speed');
  const turn=feedbackCue(g,{maneuver:.47,speed:.7,side:-.51},30);
  assert.equal(turn.kind,'maneuver');assert.equal(turn.side,-1);
  assert.equal(feedbackCue(g,{maneuver:.47,speed:.4,side:-.51},80),null);
  const other=feedbackCue(g,{maneuver:.87,speed:.4,side:.55},500);
  assert.equal(other.kind,'maneuver');assert.equal(other.side,1);
  assert.ok(other.strength>turn.strength && other.duration>turn.duration);
  feedbackCue(g,calm,1000);
  const flare=feedbackCue(g,{maneuver:.84,speed:.6,side:.03},1040);
  assert.equal(flare.side,0);assert.equal(flare.kind,'maneuver');
});

test('proximity doublets suppress competing patterns, encode the surface side and leave gaps',()=>{
  const moving={speed:1,maneuver:.9,side:.8};
  const far=collect(moving,{distance:17,side:1,kind:'wall'});
  const near=collect(moving,{distance:3,side:-1,kind:'obstacle'});
  assert.ok(near.length>far.length);
  assert.ok(near[0].strength>far[0].strength+.3);
  for(const [i,pulse] of near.entries()){
    assert.equal(pulse.side,-1);assert.equal(pulse.kind,'proximity');
    assert.ok(pulse.strength>0 && pulse.strength<=1 && pulse.duration<100);
    if(i%2){assert.ok(pulse.strength<near[i-1].strength);assert.ok(pulse.now-near[i-1].now-near[i-1].duration>=65);}
    else if(i)assert.ok(pulse.now-near[i-1].now-near[i-1].duration>250);
  }
  assert.ok(near.reduce((sum,p)=>sum+p.duration,0)<4000*.27);
  assert.ok(far.every(p=>p.side===1));
  assert.equal(collect(moving,{distance:1,side:1,kind:'ground'})[0].side,0);
  assert.equal(collect(moving,{distance:22,side:-1,kind:'wall'})[0].kind,'maneuver');
});

test('a slow XR frame still delivers the second tap, then waits before starting another pair',()=>{
  const g={armed:true},near={distance:2,side:1,kind:'wall'};
  assert.ok(feedbackCue(g,calm,0,near).duration>52);
  const delayed=feedbackCue(g,calm,300,near);
  assert.equal(delayed.duration,52);assert.equal(delayed.side,1);
  assert.equal(feedbackCue(g,calm,600,near),null);
  assert.ok(feedbackCue(g,calm,900,near).duration>52);
  // No overflow of missed taps after a multi-second interruption.
  assert.ok(feedbackCue(g,calm,3300,near).duration>52);
  assert.equal(feedbackCue(g,calm,3301,near),null);
});

test('a newly observed hazard can preempt a speed beat, clearing the hazard cancels the second tap',()=>{
  const g={armed:true},fast={...calm,speed:.9};
  assert.equal(feedbackCue(g,fast,10).kind,'speed');
  assert.equal(feedbackCue(g,fast,30,{distance:8,kind:'wall',side:-1}).kind,'proximity');
  assert.equal(feedbackCue(g,fast,200,null),null);
  assert.equal(feedbackCue(g,fast,230,{distance:6,kind:'wall',side:-1}),null);
  assert.equal(feedbackCue(g,fast,1200,{distance:6,kind:'wall',side:-1}).kind,'proximity');
});

test('proximity is sampled at most ten times per second in active VR wingsuit flight, never when muted or paused',()=>{
  let active=false,scans=0;
  const settings={haptics:true,sound:false},commands=[];
  const f={phase:'flying',feedback:calm};
  const fx=createFeedback(()=>settings,(...args)=>commands.push(args),()=>active,()=>{
    scans++;return {kind:'wall',distance:2,side:-1};
  });
  fx.update(f,0);assert.equal(scans,0);assert.deepEqual(commands,[]);
  active=true;
  for(let now=0;now<1000;now+=10)fx.update(f,now);
  assert.equal(scans,10);assert.ok(commands.length>=4);
  f.phase='paused';fx.update(f,1000);fx.update(f,1200);
  assert.deepEqual(commands.at(-1),[0,0,0]);assert.equal(scans,10);
  const pausedCount=commands.length;
  fx.stopHaptics();assert.equal(commands.length,pausedCount);
  f.phase='flying';settings.haptics=false;
  fx.update(f,1300);assert.equal(scans,10);assert.equal(commands.length,pausedCount);
  settings.haptics=true;fx.update(f,1340);
  assert.equal(scans,11);assert.equal(commands.length,pausedCount+1);
  active=false;fx.update(f,1350);assert.deepEqual(commands.at(-1),[0,0,0]);
  active=true;f.phase='canopy';fx.deploy();
  const deploy=commands.length;fx.update(f,1500);
  assert.equal(commands.length,deploy);assert.equal(scans,11);
  f.phase='flying';fx.update(f,1700);
  f.phase='crashed';fx.impact({kind:'hard',severity:.8});
  const impact=commands.length;fx.update(f,1710);
  assert.equal(commands.length,impact);
  assert.ok(commands.at(-1)[0]>.7);
  fx.stopHaptics();assert.deepEqual(commands.at(-1),[0,0,0]);
});

test('hardware stop addresses both actuator APIs including devices with only dual-rumble',()=>{
  const legacy=[],standard=[],fallback=[];
  assert.equal(pulseController({hapticActuators:[{pulse:(...args)=>legacy.push(args)}]},0,0),true);
  assert.deepEqual(legacy,[[0,0]]);
  assert.equal(pulseController({vibrationActuator:{reset:()=>standard.push('reset')}},0,0),true);
  assert.deepEqual(standard,['reset']);
  assert.equal(pulseController({vibrationActuator:{playEffect:(...args)=>fallback.push(args)}},0,0),true);
  assert.equal(fallback[0][1].strongMagnitude,0);assert.equal(fallback[0][1].weakMagnitude,0);
  assert.equal(pulseController(null,0,0),false);
});
