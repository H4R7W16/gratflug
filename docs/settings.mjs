import {t as locText} from './i18n.mjs';
import { CAMERA_LIMITS, DEFAULT_CAMERA, normalizeCamera } from './suit-view.mjs';

import {normalizeFlightMode} from './flight-modes.mjs';

const STORAGE_KEY = 'gratflug.settings.v3';
export { CAMERA_LIMITS, DEFAULT_CAMERA };
export const PILOT_TRANSPARENCY_LIMITS = Object.freeze({min: 0, max: 100, step: 25});

const cameraMeters = new Intl.NumberFormat(locText("de-DE"), {minimumFractionDigits: 1, maximumFractionDigits: 1});
export function chaseDistanceLabel(value) {
  if (Math.abs(value) < .05) return locText("Auf Höhe der Figur");
  return cameraMeters.format(Math.abs(value)) + (value < 0 ? locText(" m davor") : locText(" m dahinter"));
}
export const DEFAULT_HEAD = Object.freeze({headDeadzone: 2, headPitchTravel: 12, headRollTravel: 12});
const travelLimit = Object.freeze({min: 4, max: 30, step: 1});
export const HEAD_LIMITS = Object.freeze({
  headDeadzone: Object.freeze({min: 0, max: 10, step: 1}),
  headPitchTravel: travelLimit,
  headRollTravel: travelLimit,
});

function headSetting(raw, key) {
  const value = raw[key], {min, max} = HEAD_LIMITS[key];
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : DEFAULT_HEAD[key];
}
export function normalizeSettings(raw = {}) {
  return {
    mode: normalizeFlightMode(raw.mode),
    view: raw.view === 'chase' ? 'chase' : 'first',
    startVRInChase:raw.startVRInChase===true,
    sound: raw.sound !== false,
    haptics: raw.haptics !== false,
    smokeEnabled: raw.smokeEnabled !== false,
    pilotTransparency: Number.isFinite(raw.pilotTransparency)
      ? Math.max(0, Math.min(100, Math.round(raw.pilotTransparency / 25) * 25)) : 0,
    headDeadzone: headSetting(raw, 'headDeadzone'),
    headPitchTravel: headSetting(raw, 'headPitchTravel'),
    headRollTravel: headSetting(raw, 'headRollTravel'),
    ...normalizeCamera(raw),
  };
}
function readStoredSettings(key) {
  try {
    const raw=JSON.parse(localStorage.getItem(key));
    return raw && typeof raw==='object' && !Array.isArray(raw)?raw:null;
  } catch { return null; }
}

export function loadSettings() {
  try {
    const current=readStoredSettings(STORAGE_KEY);
    if(current)return normalizeSettings(current);
    let old=readStoredSettings('gratflug.settings.v2');
    if(!old){
      const first=readStoredSettings('gratflug.settings.v1');
      const view=first?.view??localStorage.getItem('gratflug.view');
      // Settings v2 introduced the closer helmet position on first upgrade from v1.
      old={...first,view,startVRInChase:!first&&!view,distance:DEFAULT_CAMERA.distance,height:DEFAULT_CAMERA.height};
    }
    const migrated=normalizeSettings({...old,mode:old.mode==='extreme'?'advanced':old.mode});
    saveSettings(migrated);
    return migrated;
  } catch { return normalizeSettings({startVRInChase:true}); }
}
export function saveSettings(settings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
}
export function impactReport(impact,course) {
  if (!impact) return {title:locText("Flug beendet"), tip:locText("Wähle deine Linie für den nächsten Versuch.")};
  if (impact.surface === 'bridge' && course?.id==='caille') return {
    title:impact.kind==='touchdown'?locText("Brücke gestreift"):locText("Brücke getroffen"),
    tip:locText("Halte Abstand zu den Brückenkanten und richte dich auf den freien Teil der Öffnung aus.")
  };
  if (impact.surface === 'bridge') return {
    title:impact.kind === 'touchdown' ? locText("Brücke gestreift") : locText("Aufprall an der Bahnbrücke"),
    tip:locText("Ziehe vor der Isla-Bella-Brücke hoch und fliege über das obere Fachwerk."),
  };
  if (impact.kind === 'lava') return {title:locText("Kontakt mit der Lava"), tip:locText("Öffne die Flügel vor dem Lavastrom etwas früher.")};
  if (impact.kind === 'touchdown' && (impact.surface === 'wall' || impact.surface === 'arch')) return {title:locText("Fels gestreift"), tip:locText("Du hast den Fels im flachen Winkel berührt. Lass auf der nächsten Linie etwas mehr Platz.")};
  if (impact.kind === 'touchdown') return {title: locText("Aufgesetzt"), tip:locText("Du hast den Boden flach berührt. Mit früher geöffneten Flügeln bleibst du länger über der Strecke.")};
  if (impact.surface === 'arch') return {title:locText("Am Felsbogen eingeschlagen"), tip:locText("Peile die Öffnung bereits vor der Kurve an.")};
  if (impact.surface === 'wall') return {title:locText("Felswand getroffen"), tip:locText("Leite die Kurve früher ein und gib dem äußeren Flügel Platz.")};
  return {title:locText("Harter Bodenkontakt"), tip:locText("Öffne die Flügel früher, um den Sturzflug abzufangen.")};
}
