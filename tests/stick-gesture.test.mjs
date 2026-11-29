import test from 'node:test';
import assert from 'node:assert/strict';
import {createStickGesture} from '../docs/stick-gesture.mjs';

function sequence(pressed, phase = 'flying', hands = 3) {
  const gesture = createStickGesture();
  return pressed.map(bits => gesture.sample(bits, hands, phase)).filter(Boolean);
}
test('a single tracked stick opens the menu exactly on release', () => {
  for (const side of [1, 2]) {
    assert.deepEqual(sequence([0, side, side, side], 'canopy', side), []);
    assert.deepEqual(sequence([0, side, side, 0, 0], 'canopy', side), ['menu']);
  }
});
test('both sticks open once with either leading hand, even when released separately', () => {
  for (const [lead, trailing] of [[1, 2], [2, 1]]) {
    assert.deepEqual(sequence([0, lead, lead, 3, 3, trailing, 3, lead, 0, 0]), ['deploy']);
  }
  assert.deepEqual(sequence([0, 3, 0, 2, 0]), ['deploy', 'menu']);
});
test('the guided chord interrupts once, consumes releases and never arms a parachute', () => {
  for(const [first,second] of [[1,2],[2,1]]){
    assert.deepEqual(sequence([0,first,3,3,second,0], 'guide'), ['interrupt']);
    assert.deepEqual(sequence([0,first,0], 'guide'), []);
  }
  const gesture=createStickGesture();
  for(const bits of [0,1])gesture.sample(bits,3,'guide');
  assert.equal(gesture.sample(3,3,'guide'),'interrupt');
  for(const [bits,phase] of [[3,'ready'],[1,'ready'],[0,'ready'],[0,'flying']])
    assert.equal(gesture.sample(bits,3,phase),undefined);
  assert.equal(gesture.sample(3,3,'flying'),'deploy');
});

test('neutral is required after tracking, session, phase or menu changes', () => {
  const gesture = createStickGesture();
  assert.equal(gesture.sample(0, 3, 'flying'), undefined);
  assert.equal(gesture.sample(1, 3, 'flying'), undefined);
  assert.equal(gesture.sample(1, 1, 'flying'), undefined);
  assert.equal(gesture.sample(3, 3, 'flying'), undefined);
  assert.equal(gesture.sample(2, 3, 'paused'), undefined);
  assert.equal(gesture.sample(0, 3, 'paused'), undefined);
  assert.equal(gesture.sample(1, 3, 'paused'), undefined);
  gesture.reset();
  assert.equal(gesture.sample(1, 3, 'paused'), undefined);
  assert.equal(gesture.sample(0, 3, 'settings'), undefined);
  assert.equal(gesture.sample(2, 3, 'settings'), undefined);
  assert.equal(gesture.sample(0, 3, 'settings'), 'menu');
});
test('a held pair never opens a menu in other phases, ambiguous hand swaps are ignored', () => {
  for (const phase of ['ready','canopy','paused','finished','crashed','settings']) {
    assert.deepEqual(sequence([0, 2, 3, 1, 0, 0], phase), []);
  }
  assert.deepEqual(sequence([0,1,2,0,0]), []);
});
