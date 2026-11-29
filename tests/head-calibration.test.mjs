import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler, Quaternion} from '../docs/vendor/three.module.js';
import {createHeadControl} from '../docs/xr-reference.mjs';
import {createHeadCalibration} from '../docs/head-calibration.mjs';
import {normalizeSettings, DEFAULT_HEAD} from '../docs/settings.mjs';

const pose = (pitch, roll = 0) => new Quaternion().setFromEuler(
  new Euler(pitch * Math.PI/180, .72, -roll * Math.PI/180, 'YXZ')
);

test('old and corrupt browser settings load with usable personal head ranges', () => {
  const old = normalizeSettings({view:'chase', distance:4.4});
  for (const [name, value] of Object.entries(DEFAULT_HEAD)) assert.equal(old[name], value);
  assert.equal(old.distance, 4.4);
  const changed = normalizeSettings({headDeadzone:-5, headPitchTravel:9.6, headRollTravel:Infinity});
  assert.equal(changed.headDeadzone, 0);
  assert.equal(changed.headPitchTravel, 10);
  assert.equal(changed.headRollTravel, DEFAULT_HEAD.headRollTravel);
});

test('all measurements use the same leaned neutral and commit only after a valid last trigger', () => {
  const settings = normalizeSettings(), head = createHeadControl();
  const cal = createHeadCalibration(head, () => settings, (key, value) => settings[key] = value);
  assert.equal(cal.record('head-neutral', pose(5)), true);
  cal.record('head-measure-start', pose(-18, 3));
  assert.equal(typeof cal.record('head-pitch-range', pose(-19, 3)), 'string');
  assert.equal(cal.record('head-pitch-range', pose(-29, 3)), true);
  assert.equal(typeof cal.record('head-roll-range', pose(-18, 5)), 'string');
  assert.equal(settings.headPitchTravel, 12);
  assert.ok(Math.abs(head.measure(pose(5)).pitch) < .01);
  assert.equal(cal.record('head-roll-range', pose(-18, -12)), true);
  assert.equal(settings.headPitchTravel, 9);
  assert.equal(settings.headRollTravel, 13);
  assert.ok(Math.abs(head.measure(pose(-18,3)).pitch) < .01);
  assert.ok(Math.abs(head.measure(pose(-18,3)).roll) < .01);
});

test('aborting a measurement or resetting tracking preserves the previously chosen strengths', () => {
  const settings = normalizeSettings(), head = createHeadControl();
  const cal = createHeadCalibration(head, () => settings, (key, value) => settings[key] = value);
  cal.record('head-measure-start', pose(-17));
  cal.record('head-pitch-range', pose(-5));
  cal.reset();
  assert.equal(typeof cal.record('head-roll-range', pose(-17,19)), 'string');
  assert.equal(head.ready, false);
  assert.equal(settings.headPitchTravel, DEFAULT_HEAD.headPitchTravel);
  assert.equal(settings.headRollTravel, DEFAULT_HEAD.headRollTravel);
});

function previewFor(cal, rotation) {
  let result;
  for (let i = 0; i < 90; i++) result = cal.preview(rotation, 1/90);
  return result;
}
function close(value, expected) {
  assert.ok(Math.abs(value - expected) < 1e-7, `${value} differs from ${expected}`);
}

test('preflight preview uses a temporary neutral, shares flight response, and leaves the flight filter untouched', () => {
  const settings = normalizeSettings(), head = createHeadControl();
  const cal = createHeadCalibration(head, () => settings, () => assert.fail('no settings write'));
  const neutral = pose(-18, 3), moving = pose(-10, -5);
  const first = cal.preview(neutral, 1/90);
  assert.equal(first.reference, 'temporary');
  close(first.pitchDegrees, 0); close(first.rollDegrees, 0);
  const next = previewFor(cal, moving);
  close(next.pitchDegrees, 8); close(next.rollDegrees, -8);
  close(next.pitch, .5); close(next.turn, -.5);
  assert.equal(head.ready, false);
  cal.reset();
  head.capture(neutral);
  const active = previewFor(cal, moving);
  assert.equal(active.reference, 'active');
  assert.deepEqual(head.sample(neutral, 0, settings), {pitch: 0, turn: 0});
  let flight;
  for (let i = 0; i < 90; i++) flight = head.sample(moving, 1/90, settings);
  close(active.pitch, flight.pitch); close(active.turn, flight.turn);
});

test('trial readout uses the proposed neutral and pitch travel before commit, and cancellation restores the active reference', () => {
  const settings = normalizeSettings(), head = createHeadControl();
  const cal = createHeadCalibration(head, () => settings, (key, value) => settings[key] = value);
  cal.record('head-neutral', pose(-22, 1));
  cal.record('head-measure-start', pose(-12, 6));
  assert.equal(cal.record('head-pitch-range', pose(-4, 6)), true);
  const measured = previewFor(cal, pose(-4, 14));
  assert.equal(measured.reference, 'trial');
  close(measured.pitchDegrees, 8); close(measured.rollDegrees, 8);
  close(measured.pitch, 1); close(measured.turn, .5);
  assert.equal(settings.headPitchTravel, 12);
  cal.reset();
  const restored = previewFor(cal, pose(-22, 1));
  assert.equal(restored.reference, 'active');
  close(restored.pitch, 0); close(restored.turn, 0);
  cal.record('head-measure-start', pose(-12, 6));
  cal.record('head-pitch-range', pose(-4, 6));
  cal.record('head-roll-range', pose(-12, -4));
  const saved = previewFor(cal, pose(-4, -4));
  assert.equal(saved.reference, 'active');
  close(saved.pitch, 1); close(saved.turn, -1);
});
