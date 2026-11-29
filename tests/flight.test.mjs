import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlight, startFlight, togglePause, updateFlight, terrainHeight,
  routeCenter, routeAltitude, riverCenter, riverHeight, GATES, COURSE_LENGTH } from '../docs/flight.mjs';

function fly() {
  const f = createFlight();
  startFlight(f);
  return f;
}
const neutral = { turn: 0, pitch: 0 };
function flyToEnd(f, guide) {
  for (let frame = 0; frame < 100 * 30 && f.phase === 'flying'; frame++) {
    updateFlight(f, guide(f), 1 / 30);
  }
  return f;
}

test('a neutral pilot safely reaches the finish in 54–57 s and can miss rings', () => {
  const f = flyToEnd(fly(), () => neutral);
  assert.equal(f.phase, 'canopy');
  assert.equal(f.canopy.reason, 'finish');
  assert.equal(f.d, COURSE_LENGTH);
  assert.ok(f.elapsed > 54 && f.elapsed < 57, String(f.elapsed));
  assert.equal(f.passed, GATES.length);
  assert.ok(f.gateResults.includes(true) && f.gateResults.includes(false));
  assert.equal(f.hits, f.gateResults.filter(Boolean).length);
});

for (const wingDriven of [false, true]) {
  test(`a guided ${wingDriven ? 'wing' : 'keyboard'} pilot can fly through all eleven rings`, () => {
    const f = flyToEnd(fly(), f => {
      const gate = GATES[f.passed];
      if (!gate) return neutral;
      const lateralError = gate.x - routeCenter(gate.d) - (f.x - routeCenter(f.d));
      const heightError = gate.y - routeAltitude(gate.d) - (f.y - routeAltitude(f.d));
      return { turn: lateralError * 0.085, pitch: heightError * 0.12, wingDriven };
    });
    assert.equal(f.phase, 'canopy');
    assert.equal(f.canopy.reason, 'finish');
    assert.equal(f.hits, GATES.length, JSON.stringify(f.gateResults));
  });
}

test('direction and energy respond to inputs; sustained dives and turns collide with real terrain', () => {
  const left = fly(), right = fly(), down = fly(), up = fly();
  updateFlight(left, { turn: -1 }, 1);
  updateFlight(right, { turn: 1 }, 1);
  assert.ok(right.x > left.x + 12 && right.heading > left.heading);
  assert.ok(right.roll > 0 && left.roll < 0);
  updateFlight(down, { pitch: -1 }, 1);
  updateFlight(up, { pitch: 1 }, 1);
  assert.ok(down.y < up.y - 11 && down.speed > up.speed + 3);
  updateFlight(down, { pitch: -1 }, 12);
  updateFlight(right, { turn: 1 }, 24);
  for (const f of [down, right]) {
    assert.equal(f.phase, 'crashed');
    assert.ok(f.clearance <= 2);
    assert.ok(Math.abs(f.y - terrainHeight(f.x, f.d)) <= 2);
    const t = f.elapsed;
    updateFlight(f, neutral, 10);
    assert.equal(f.elapsed, t);
  }
});

test('pause, resume and restart preserve the flight object and reset its scoring', () => {
 const f = createFlight(), same = f;
 assert.equal(f.phase,'ready');
 updateFlight(f,neutral,8);
 assert.equal(f.d,0);
 startFlight(f);
 updateFlight(f,neutral,8);
 assert.ok(f.passed>0);
 togglePause(f);
 const snapshot = structuredClone(f);
 updateFlight(f,{turn:1,pitch:-1},2);
 assert.deepEqual(f,snapshot);
 togglePause(f);
 updateFlight(f,neutral,.5);
 assert.ok(f.d>snapshot.d);
 startFlight(f);
 assert.equal(f,same); assert.equal(f.phase,'flying');
 assert.equal(f.elapsed,0); assert.equal(f.passed,0);
 assert.ok(f.gateResults.every(value=>value===null));
});

test('all gates are ordered, above terrain, and river lies inside the valley', () => {
 let previous = 0;
 for(const gate of GATES){
   assert.ok(gate.d>previous && gate.d<COURSE_LENGTH);
   assert.ok(gate.y-gate.radius>terrainHeight(gate.x,gate.d)+4);
   assert.ok(terrainHeight(riverCenter(gate.d),gate.d)<riverHeight(gate.d));
   previous = gate.d;
 }
});

test('wing banking builds progressively and still curves to the low side', () => {
  const wingFlight = fly(), direct = fly();
  for (let i = 0; i < 10; i++) {
    updateFlight(wingFlight, { turn: 0.8, wingDriven: true }, 1/60);
    updateFlight(direct, { turn: 0.8 }, 1/60);
  }
  assert.ok(wingFlight.roll > 0 && wingFlight.sideSpeed > 0);
  assert.ok(wingFlight.sideSpeed < direct.sideSpeed);
  const finish = flyToEnd(fly(), () => ({ turn: 0, pitch: 0, wingDriven: true }));
  assert.equal(finish.phase, 'canopy');
  assert.equal(finish.canopy.reason, 'finish');
});

test('opening the suit trades diving speed for a shallow steady descent', () => {
  const tucked = fly(), opened = fly();
  for (let i = 0; i < 60; i++) {
    updateFlight(tucked, { pitch: -1, wingDriven: true }, 1/60);
    updateFlight(opened, { pitch: 1, wingDriven: true }, 1/60);
  }
  assert.ok(tucked.speed > opened.speed && tucked.y < opened.y);
  const previousSpeed = tucked.speed;
  const freshPilot = fly();
  for (let i = 0; i < 120; i++) {
    updateFlight(tucked, { pitch: 1, wingDriven: true }, 1/60);
    updateFlight(freshPilot, { pitch: 1, wingDriven: true }, 1/60);
  }
  assert.ok(tucked.speed < previousSpeed && tucked.liftSpeed > freshPilot.liftSpeed);
  for (let i = 0; i < 600; i++) updateFlight(tucked, { pitch: 1, wingDriven: true }, 1/60);
  assert.ok(tucked.pitch < 0);
});


test('reported speed matches the distance travelled in 3D, including the fractional finish step', () => {
  const f = fly();
  let horizontal = 0, path = 0;
  const startHeight = f.y;
  while (f.phase === 'flying') {
    const { x, y, d, elapsed } = f;
    updateFlight(f, { turn: 0, pitch: 0, wingDriven: true }, 1/90);
    const dx = f.x-x, dy = f.y-y, dz = f.d-d;
    const travelled = Math.hypot(dx, dy, dz);
    assert.ok(Math.abs(f.travelSpeed - travelled/(f.elapsed-elapsed)) < 0.00001);
    horizontal += Math.hypot(dx, dz);
    path += travelled;
  }
  const glideRatio = horizontal / (startHeight-f.y);
  const kmh = path / f.elapsed * 3.6;
  assert.ok(glideRatio > 2.9 && glideRatio < 3.1);
  assert.ok(kmh > 150 && kmh < 154);
  startFlight(f);
  assert.equal(f.travelSpeed, 0);
});

test('both closer valley stretches have clear gates and a downstream river', () => {
  for (const d of [580, 1510]) {
    const gap = routeAltitude(d) - terrainHeight(routeCenter(d), d);
    assert.ok(gap > 52 && gap < 65);
  }
  for (let d=0; d<COURSE_LENGTH; d+=4) {
    assert.ok(riverHeight(d+4) < riverHeight(d));
  }
});
