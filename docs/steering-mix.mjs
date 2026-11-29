const clampAxis = value => Math.max(-1, Math.min(1, value));

// A matching head tilt can reinforce an existing arm bank by up to 15%.
// The sticks override each axis separately, including in single-controller play.
export function mixSteering(armTurn = 0, headCommand = null, stickTurn = 0, stickPitch = 0, out = {}) {
  const arm = clampAxis(armTurn);
  const lean = clampAxis(headCommand?.turn || 0);
  const assist = arm * lean > 0 ? arm * .15 * Math.abs(lean) : 0;
  out.turn = stickTurn || clampAxis(arm + assist);
  out.pitch = stickPitch || headCommand?.pitch || 0;
  out.headAssist = stickTurn ? 0 : out.turn - arm;
  return out;
}
