import test from 'node:test';
import assert from 'node:assert/strict';
import {mixSteering} from '../docs/steering-mix.mjs';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} vs ${expected}`);
}

test('head tilt alone never steers even at maximum lean; nodding still controls pitch', () => {
  for (const lean of [-1, -.5, 0, .7, 1]) {
    assert.deepEqual(mixSteering(0, {turn: lean, pitch: -.6}), {turn: 0, pitch: -.6, headAssist: 0});
  }
});

test('only a matching lean reinforces an arm turn, proportionally to arm bank and head tilt', () => {
  for (const direction of [-1, 1]) {
    for (const arm of [.1, .4, .9, .99, 1]) {
      for (const lean of [0, .25, .5, 1]) {
        const result = mixSteering(direction * arm, {turn: direction * lean});
        const target = Math.min(1, arm + .15 * arm * lean);
        close(result.turn, direction * target);
        close(result.headAssist, direction * (target - arm));
        assert.ok(Math.abs(result.headAssist) <= .15 * arm + 1e-12);
        const opposite = mixSteering(direction * arm, {turn: -direction * lean});
        assert.equal(opposite.turn, direction * arm);
        assert.equal(opposite.headAssist, 0);
      }
    }
  }
});

test('either stick overrides its own axis directly and a single hand cannot introduce a hidden head turn', () => {
  const head = {turn: 1, pitch: -.75};
  const output = {wingArea: .8};
  const mixed = mixSteering(.5, head, -.2, .35, output);
  assert.equal(mixed, output);
  assert.deepEqual(output, {wingArea: .8, turn: -.2, pitch: .35, headAssist: 0});
  assert.deepEqual(mixSteering(0, head, 0, -.4), {turn: 0, pitch: -.4, headAssist: 0});
  assert.deepEqual(mixSteering(0, head, .15), {turn: .15, pitch: -.75, headAssist: 0});
  close(mixSteering(.5, head, 0, .2).turn, .575);
  assert.deepEqual(mixSteering(.3, null), {turn: .3, pitch: 0, headAssist: 0});
});
