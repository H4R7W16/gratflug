import {t as locText} from './i18n.mjs';
import {Quaternion} from './vendor/three.module.js';
import {createHeadControl, sampleHeadAngles} from './xr-reference.mjs';
import {HEAD_LIMITS} from './settings.mjs';

// Keep the three measurements together so cancelling or retrying cannot
// replace a working profile with a partially measured one.
export function createHeadCalibration(head, getSettings, setSetting) {
  const trial = createHeadControl(), temporary = createHeadControl(), neutral = new Quaternion();
  const readout = {pitchDegrees: 0, rollDegrees: 0, pitch: 0, turn: 0, reference: 'temporary'};
  let pitchTravel = null;
  function reset() {
    trial.reset();
    temporary.reset();
    readout.pitch = readout.turn = 0;
    pitchTravel = null;
  }
  function preview(orientation, dt) {
    const reference = trial.ready ? trial : head.ready ? head : temporary;
    if (!reference.ready) reference.capture(orientation);
    const angles = reference.measure(orientation);
    readout.reference = reference === trial ? 'trial' : reference === head ? 'active' : 'temporary';
    readout.pitchDegrees = angles.pitch;
    readout.rollDegrees = angles.roll;
    const current = getSettings();
    const settings = pitchTravel === null ? current : {...current, headPitchTravel: pitchTravel};
    sampleHeadAngles(readout, angles, dt, settings);
    return readout;
  }
  function record(action, orientation) {
    if (action === 'head-neutral') {
      reset();
      head.capture(orientation);
      return true;
    }
    if (action === 'head-measure-start') {
      reset();
      neutral.copy(orientation);
      trial.capture(neutral);
      return true;
    }
    if (!trial.ready) return locText("Bitte die Messung erneut mit der Ruhehaltung beginnen.");
    const pitch = action === 'head-pitch-range';
    if (!pitch && action !== 'head-roll-range') return false;
    const key = pitch ? 'headPitchTravel' : 'headRollTravel';
    const angles = trial.measure(orientation);
    const dead = getSettings().headDeadzone, {min, max} = HEAD_LIMITS[key];
    const angle = Math.abs(pitch ? angles.pitch : angles.roll);
    if (angle < dead + min) {
      return locText("Etwas weiter ") + (pitch ? 'nicken' : locText("seitlich neigen")) + ' (mind. ' + (dead + min) + locText("°), dann Trigger drücken.");
    }
    const travel = Math.min(max, Math.round(angle - dead));
    if (pitch) {
      pitchTravel = travel;
      return true;
    }
    if (pitchTravel === null) return locText("Bitte zuerst den Nickweg messen.");
    setSetting('headPitchTravel', pitchTravel);
    setSetting('headRollTravel', travel);
    head.capture(neutral);
    reset();
    return true;
  }
  return {record, reset, preview};
}
