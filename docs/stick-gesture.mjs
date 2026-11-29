// Quest xr-standard button 3 is the clickable thumbstick on each Touch controller.
// Defer the single-stick menu until release so a staggered two-hand press can win.
export function createStickGesture() {
  let previousPhase, previousHands, single = 0, blocked = true;
  function reset() {
    previousPhase = undefined;
    single = 0;
    blocked = true;
  }
  function sample(pressed, hands, phase) {
    if (phase !== previousPhase || hands !== previousHands) {
      previousPhase = phase;
      previousHands = hands;
      single = 0;
      blocked = Boolean(pressed);
      return;
    }
    if (blocked) {
      if (!pressed) blocked = false;
      return;
    }
    if (pressed === 3) {
      blocked = true;
      single = 0;
      if (phase === 'guide') return 'interrupt';
      if (phase === 'flying') return 'deploy';
      return;
    }
    if (pressed) {
      // A direct change of hand between frames is ambiguous. Wait for neutral.
      if (single && single !== pressed) {
        blocked = true;
        single = 0;
      } else {
        single = pressed;
      }
      return;
    }
    if (single) {
      single = 0;
      if(phase!=='guide')return 'menu';
    }
  }
  return {reset, sample};
}
