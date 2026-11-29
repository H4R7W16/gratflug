import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight, startFlight, updateFlight, deployParachute} from '../docs/flight.mjs';
import {loadCourseModel, needsCanopyPrompt, targetLabel} from '../docs/course-guide.mjs';
import {drawMeters} from '../docs/xr-instruments.mjs';
import {canopyControls, oeschinenseeControls} from './oeschinensee-pilot.mjs';

function readInstrument(f, paired) {
  const words = [];
  const ctx = new Proxy({
    measureText: value => ({width: value.length * 14}),
    fillText: value => words.push(value)
  }, {get: (object, name) => object[name] ?? (() => {})});
  drawMeters({ctx, texture:{}}, f, targetLabel(f), paired);
  return words;
}

test('a low missed goal offers manual deployment on both sides and the meadow remains reachable', async () => {
  const course = await loadCourseModel('oeschinensee');
  for (const offset of [-.04, .04]) {
    const f = createFlight(course, 'beginner');
    startFlight(f);
    for (let frame = 0; frame < 72 * 45 && !f.finishMissed && f.phase === 'flying'; frame++) {
      assert.equal(needsCanopyPrompt(f), false);
      const input = oeschinenseeControls(f, 'outer');
      if (f.elapsed < 6) input.turn += offset;
      updateFlight(f, input, 1/72);
    }
    assert.ok(f.finishMissed && f.clearance > 105 && f.clearance < 121);
    assert.equal(targetLabel(f), 'Ziel verfehlt · Schirm ziehen');
    assert.ok(readInstrument(f, true).includes('Beide Sticks drücken'));
    assert.ok(readInstrument(f, false).includes('B / Y drücken'));
    assert.equal(needsCanopyPrompt({...f, activity:'free'}), false);
    assert.equal(needsCanopyPrompt({...f, course:{...course, id:'viamala'}}), false);
    assert.match(targetLabel({...f, course, clearance:151}), /erneut anfliegen/);
    deployParachute(f);
    assert.equal(needsCanopyPrompt(f), false);
    assert.match(targetLabel(f), /Schirm wird ausgezogen/);
    for (let frame = 0; frame < 72 * 150 && f.phase === 'canopy'; frame++) {
      updateFlight(f, canopyControls(f, course.glideRoute.landing), 1/72);
    }
    assert.equal(f.canopy.outcome, 'landed');
  }
});
