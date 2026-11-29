import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, createFlight, resetFlight, startFlight, updateFlight, togglePause } from '../docs/flight.mjs';

const [alpine, caldera] = COURSES;
function fly(course) {
  const f=createFlight(course);
  startFlight(f);
  return f;
}
function flyCourse(mode) {
  const f=fly(caldera);
  while (f.phase==='flying') {
    const gate=caldera.gates[f.passed];
    const input={turn:0,pitch:0,wingDriven:mode==='wings'};
    if (gate && mode!=='neutral') {
      const targetX=gate.x-caldera.routeCenter(gate.d), targetY=gate.y-caldera.routeAltitude(gate.d);
      input.turn=.085*(targetX-(f.x-caldera.routeCenter(f.d)));
      input.pitch=.12*(targetY-(f.y-caldera.routeAltitude(f.d)));
    }
    updateFlight(f,input,1/90);
  }
  return f;
}

test('both control schemes can reach every gate through the two rock arches', () => {
  for (const mode of ['wings','desktop']) {
    const f=flyCourse(mode);
    assert.equal(f.phase,'canopy');
    assert.equal(f.canopy.reason,'finish');
    assert.equal(f.d,2700);
    assert.equal(f.hits,14);
    assert.ok(f.gateResults.every(Boolean));
  }
});

test('a neutral flight clears the arches but leaves most gates unscored', () => {
  const f=flyCourse('neutral');
  assert.equal(f.phase,'canopy');
  assert.equal(f.canopy.reason,'finish');
  assert.equal(f.passed,14);
  assert.equal(f.hits,4);
  assert.ok(f.elapsed>68 && f.elapsed<73);
  for (const gate of caldera.gates) {
    assert.ok(gate.y-gate.radius > caldera.terrainHeight(gate.x,gate.d)+4);
    assert.ok(gate.y-gate.radius > caldera.riverHeight(gate.d)+4);
  }
  assert.ok(caldera.lavaHalfWidth(2500)>140 && caldera.lavaHalfWidth(900)<12);
});

test('restarting and changing courses reset exactly the selected instance', () => {
  const a=fly(alpine), b=fly(caldera);
  updateFlight(a,{},1);
  updateFlight(b,{},1);
  togglePause(b);
  const distance=a.d;
  startFlight(b);
  assert.equal(b.course,caldera);
  assert.equal(b.passed,0);
  assert.equal(b.gateResults.length,caldera.gates.length);
  const same=b;
  resetFlight(b,alpine);
  assert.equal(b,same);
  assert.equal(b.phase,'ready');
  assert.equal(b.d,0);
  assert.equal(b.crashReason,null);
  assert.equal(b.course,alpine);
  assert.equal(b.gateResults.length,alpine.gates.length);
  assert.equal(a.d,distance);
  assert.equal(a.course,alpine);
});

test('the arch surface, open archway and air above use distinct collision volumes', () => {
  for(const arch of caldera.arches) {
    const gate=caldera.gates.find(g=>g.d===arch.d);
    for(const [offset, expected] of [[0,'flying'],[33,'crashed'],[76,'flying']]) {
      const f=fly(caldera);
      f.d=arch.d-arch.depth/2-0.10;
      f.x=gate.x; f.y=gate.y+offset;
      updateFlight(f,{},1/30);
      assert.equal(f.phase,expected);
      assert.equal(f.crashReason,expected==='crashed'?'arch':null);
      startFlight(f);
      assert.equal(f.crashReason,null);
    }
  }
});

test('the visible lava surface stops a low flight before the submerged riverbed', () => {
  const f=fly(caldera);
  f.d=2450;
  f.x=caldera.riverCenter(f.d);
  f.y=caldera.riverHeight(f.d)+1;
  updateFlight(f,{},1/90);
  assert.equal(f.phase,'crashed');
  assert.equal(f.crashReason,'lava');
  assert.ok(f.y > caldera.terrainHeight(f.x,f.d)+3);
});
