import assert from 'node:assert/strict';
import test from 'node:test';
import {replayCutShade} from '../docs/impact-fade.mjs';

test('a directed XR cut shades both sides of the switch and leaves held frames clear',()=>{
  const shots=[{start:0,end:5},{start:5,end:12}];
  const sample=(time,shot,paused=false)=>replayCutShade({time,shot,paused,duration:12});
  assert.equal(sample(0,shots[0]),0);
  assert.equal(sample(4.5,shots[0]),0);
  assert.ok(sample(4.98,shots[0])>.5);
  assert.equal(sample(5,shots[1]),.70);
  assert.ok(sample(5.05,shots[1])>.2);
  assert.equal(sample(5.15,shots[1]),0);
  assert.equal(sample(5,shots[1],true),0);
  assert.equal(sample(5,null),0);
  assert.equal(sample(12,shots[1]),0);
});
