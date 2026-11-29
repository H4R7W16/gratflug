import assert from 'node:assert/strict';
import test from 'node:test';
import {selectLanguage,t} from '../docs/i18n.mjs';

test('uses the first supported browser language including regional variants',()=>{
  assert.equal(selectLanguage(['de-CH','en-US']),'de');
  assert.equal(selectLanguage(['fr-FR','en-GB','de-DE']),'en');
  assert.equal(selectLanguage(['fr-FR','de-DE']),'de');
  assert.equal(selectLanguage(['ja-JP']),'en');
});

test('interpolates messages in the default game locale',()=>{
  assert.equal(t('Beispiel {0} / {1}',3,5),'Beispiel 3 / 5');
});
