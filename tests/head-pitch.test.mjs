import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler, Quaternion} from '../docs/vendor/three.module.js';
import {createHeadControl} from '../docs/xr-reference.mjs';
import {DEFAULT_HEAD} from '../docs/settings.mjs';

// Positive roll here is the user's right ear moving toward the right shoulder.
const rad = Math.PI / 180;
const pose = (pitch, yaw = 0, roll = 0) => new Quaternion().setFromEuler(
  new Euler(pitch * rad, yaw * rad, -roll * rad, 'YXZ')
);
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .0001, `${actual} differs from ${expected}`);
}
function settle(control, rotation, settings = DEFAULT_HEAD, hz = 90) {
  let value;
  for (let i = 0; i < hz; i++) value = control.sample(rotation, 1 / hz, settings);
  return {...value};
}

test('leaned helmet gaze remains neutral at every heading and ignores small independent motions', () => {
  const head = createHeadControl();
  head.capture(pose(-23, 31, 5));
  for (const yaw of [-177, -44, 0, 94, 179]) {
    const angles = head.measure(pose(-23, yaw, 5));
    close(angles.pitch, 0);
    close(angles.roll, 0);
    const input = settle(head, pose(-24.9, yaw, 6.9));
    close(input.pitch, 0);
    close(input.turn, 0);
  }
});

test('nodding and ear-to-shoulder bank independently in both directions and together', () => {
  const head = createHeadControl();
  head.capture(pose(-20, 90, 3));
  for (const [pitch, roll] of [[-14, 0], [14, 0], [0, -14], [0, 14], [-8, 8], [8, -8]]) {
    const actual = pose(-20 + pitch, -70, 3 + roll);
    const angles = head.measure(actual);
    close(angles.pitch, pitch);
    close(angles.roll, roll);
    const command = settle(head, actual);
    close(command.pitch, pitch / (Math.abs(pitch) === 8 ? 16 : 14));
    close(command.turn, roll / (Math.abs(roll) === 8 ? 16 : 14));
  }
});

test('threshold sets onset and independent travel sets gain, with saturation and predictable response time', () => {
  const head = createHeadControl();
  const settings = {headDeadzone: 4, headPitchTravel: 8, headRollTravel: 16};
  head.capture(pose(-18));
  let input = settle(head, pose(-14.1, 80, -3.9), settings);
  close(input.pitch, 0); close(input.turn, 0);
  input = settle(head, pose(-10, 80, -8), settings);
  close(input.pitch, .5); close(input.turn, -.25);
  head.clear();
  input = head.sample(pose(30, 100, 55), 1 / 90, settings);
  assert.ok(input.pitch > .2 && input.pitch < .35);
  assert.ok(input.turn > .2 && input.turn < .35);
  input = settle(head, pose(30, 45, 55), settings);
  close(input.pitch, 1); close(input.turn, 1);
  head.clear();
  for (let i = 0; i < 3; i++) head.sample(pose(-26, -30, 15), 1 / 30, settings);
  const slow = {...head.sample(pose(-26), 0, settings)};
  head.clear();
  for (let i = 0; i < 9; i++) head.sample(pose(-26, -30, 15), 1 / 90, settings);
  const fast = head.sample(pose(-26), 0, settings);
  close(slow.pitch, fast.pitch); close(slow.turn, fast.turn);
});

test('pause retains both references, a new capture clears commands, and reset invalidates them', () => {
  const head = createHeadControl();
  assert.equal(head.ready, false);
  head.capture(pose(-9, 20, -7));
  assert.equal(head.ready, true);
  let input = settle(head, pose(5, 120, 7));
  close(input.pitch, 1); close(input.turn, 1);
  head.clear();
  input = settle(head, pose(-9, -80, -7));
  close(input.pitch, 0); close(input.turn, 0);
  head.capture(pose(-18, -80, 6));
  input = settle(head, pose(-18, 80, 6));
  close(input.pitch, 0); close(input.turn, 0);
  head.reset();
  assert.equal(head.ready, false);
  assert.deepEqual(head.sample(pose(55, 60, 50), 1 / 90), {pitch: 0, turn: 0});
});

test('looking straight up from a seated calibration cannot introduce an arbitrary bank', () => {
  const head = createHeadControl();
  head.capture(pose(-12, 0, 5));
  const input = settle(head, pose(90, 75, 32));
  close(input.pitch, 1); close(input.turn, 0);
});
