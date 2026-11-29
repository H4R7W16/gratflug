import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiscoveryJournal} from '../docs/discovery-progress.mjs';
import {normalizeSettings} from '../docs/settings.mjs';

test('pilot finds survive reloads and interleaved finds from separate tabs', () => {
  const data = new Map();
  const storage = () => ({getItem: key => data.get(key), setItem: (key, value) => data.set(key, value)});
  const tab = createDiscoveryJournal(storage), second = createDiscoveryJournal(storage);
  assert.equal(tab.has('silbergrat', 'kiesbank'), false);
  assert.equal(tab.record('silbergrat', 'kiesbank'), true);
  assert.equal(second.record('caille', 'doppelpassage'), true);
  assert.equal(second.record('silbergrat', 'kiesbank'), false);
  assert.equal(tab.has('caille', 'doppelpassage'), true);
  assert.equal(createDiscoveryJournal(storage).has('silbergrat', 'kiesbank'), true);
  assert.equal(tab.has('caille', 'kiesbank'), false);
});

test('unavailable or corrupt storage leaves discoveries usable in memory', () => {
  const journal = createDiscoveryJournal(() => { throw Error('unavailable'); });
  assert.equal(journal.record('muerrenfluh', 'talschulter'), true);
  assert.equal(journal.record('muerrenfluh', 'talschulter'), false);
  const corrupt = createDiscoveryJournal(() => ({getItem: () => '{', setItem(){}}));
  assert.equal(corrupt.has('muerrenfluh', 'talschulter'), false);
  assert.equal(corrupt.record('muerrenfluh', 'talschulter'), true);
  assert.equal(corrupt.has('muerrenfluh', 'talschulter'), true);
  assert.equal(normalizeSettings({mode:'advanced'}).smokeEnabled, true);
  assert.equal(normalizeSettings({smokeEnabled:false}).smokeEnabled, false);
});
