import {Euler,Quaternion,Vector3} from './vendor/three.module.js';
import {DEFAULT_HEAD} from './settings.mjs';

const up=new Vector3(0,1,0);
function sharedShift(head,hands) {
  if(head*hands<=0)return 0;
  return Math.sign(head)*Math.min(Math.abs(head),Math.abs(hands));
}

function boundedOrigin(offset,head,midpoint){
  return Math.max(Math.min(0,head,midpoint),Math.min(Math.max(0,head,midpoint),offset));
}

// Compare controller motion in a yaw frame set by the pilot at calibration.
// A head lean alone moves neither output. Room translation shared by head and
// hands cancels, and the lateral distance between controllers is preserved.
export function createBodyFrame() {
  const origin=new Vector3(),initialMidpoint=new Vector3(),previousMidpoint=new Vector3(),previousHead=new Vector3();
  const center=new Vector3(),shift=new Vector3(),headStep=new Vector3(),handStep=new Vector3();
  const rotation=new Quaternion(),angles=new Euler(0,0,0,'YXZ');
  function capture(head,orientation,left,right) {
    origin.copy(head);
    rotation.setFromAxisAngle(up,-angles.setFromQuaternion(orientation,'YXZ').y);
    previousHead.copy(head);previousMidpoint.addVectors(left,right).multiplyScalar(.5);
    initialMidpoint.copy(previousMidpoint);
    shift.set(0,0,0);
  }
  function positions(head,left,right,outLeft,outRight) {
    outLeft.copy(left).sub(origin).applyQuaternion(rotation);
    outRight.copy(right).sub(origin).applyQuaternion(rotation);
    center.addVectors(left,right).multiplyScalar(.5);
    handStep.subVectors(center,previousMidpoint).applyQuaternion(rotation);
    headStep.subVectors(head,previousHead).applyQuaternion(rotation);
    // Keep the new seat origin after a shared translation. Subsequent arm
    // travel must keep its full range in either direction at the new position.
    shift.x+=sharedShift(headStep.x,handStep.x);
    shift.y+=sharedShift(headStep.y,handStep.y);
    shift.z+=sharedShift(headStep.z,handStep.z);
    // A lean alone keeps the inferred seat origin. When the head AND the
    // midpoint come back separately, the origin must also return without drift.
    headStep.subVectors(head,origin).applyQuaternion(rotation);
    handStep.subVectors(center,initialMidpoint).applyQuaternion(rotation);
    shift.set(boundedOrigin(shift.x,headStep.x,handStep.x),
      boundedOrigin(shift.y,headStep.y,handStep.y),boundedOrigin(shift.z,headStep.z,handStep.z));
    previousHead.copy(head);previousMidpoint.copy(center);
    outLeft.sub(shift);outRight.sub(shift);
  }
  return {capture,positions};
}

function strength(angle, threshold, travel) {
  return Math.sign(angle) * Math.max(0, Math.min(1, (Math.abs(angle) - threshold) / travel));
}

// The two filters for flight and the menu can consume the same measured
// pose and settings without carrying menu movements into the resumed flight.
export function sampleHeadAngles(command, angles, dt, settings) {
  if (!(dt > 0) || !Number.isFinite(dt)) return command;
  const pitch = strength(angles.pitch, settings.headDeadzone, settings.headPitchTravel);
  const turn = strength(angles.roll, settings.headDeadzone, settings.headRollTravel);
  const response = 1 - Math.exp(-26 * Math.min(dt, .12));
  command.pitch += (pitch - command.pitch) * response;
  command.turn += (turn - command.turn) * response;
  return command;
}

// The room's up axis expressed in headset coordinates retains pitch and roll
// when the pilot turns to look around. Positive roll means right ear down.
export function createHeadControl() {
  const upInHeadset = new Vector3(), inverse = new Quaternion();
  const offset = {pitch: 0, roll: 0}, command = {pitch: 0, turn: 0};
  const degrees = 180 / Math.PI;
  let neutralPitch = 0, neutralRoll = 0, ready = false;

  function measure(orientation) {
    upInHeadset.copy(up).applyQuaternion(inverse.copy(orientation).invert());
    const horizontal = Math.hypot(upInHeadset.x, upInHeadset.y);
    const pitch = Math.atan2(-upInHeadset.z, horizontal) * degrees;
    // Looking vertically removes the horizontal reference for banking.
    const roll = horizontal > .035 ? -Math.atan2(upInHeadset.x, upInHeadset.y) * degrees : neutralRoll;
    offset.pitch = pitch - neutralPitch;
    offset.roll = (roll - neutralRoll + 540) % 360 - 180;
    return offset;
  }

  function clear() {
    command.pitch = 0;
    command.turn = 0;
  }

  return {
    get ready() { return ready; },
    capture(orientation) {
      neutralPitch = neutralRoll = 0;
      const angles = measure(orientation);
      neutralPitch = angles.pitch;
      neutralRoll = angles.roll;
      ready = true;
      clear();
    },
    clear,
    reset() {
      ready = false;
      neutralPitch = neutralRoll = 0;
      clear();
    },
    measure,
    sample(orientation, dt, settings = DEFAULT_HEAD) {
      return ready ? sampleHeadAngles(command, measure(orientation), dt, settings) : command;
    },
  };
}

// Both XR eyes and this group share the same tracking parent. Keeping one
// pose in that reference space fixes the menu to the room when the virtual
// camera boom moves or the pilot leans or turns away.
export function createMenuAnchor() {
  const angles=new Euler(0,0,0,'YXZ');
  let placed=false;
  return {
    reset(){placed=false;},
    place(group,head,orientation){
      if(placed)return;
      group.position.copy(head);
      angles.setFromQuaternion(orientation,'YXZ');
      angles.z=0;
      group.quaternion.setFromEuler(angles);
      placed=true;
    },
  };
}

// The flight HUD follows the viewer in reference space, independent of the pilot,
// chase boom and arm frame. Small head movements leave the panel steady.
// A quick turn keeps it within a few degrees of the new gaze in the same frame.
export function createDisplayAnchor() {
  const euler=new Euler(0,0,0,'YXZ'),target=new Quaternion();
  let initialized=false;
  return {
    reset(){initialized=false;},
    update(group,head,orientation,dt){
      group.position.copy(head);
      euler.setFromQuaternion(orientation,'YXZ');euler.z=0;
      target.setFromEuler(euler);
      if(!initialized){group.quaternion.copy(target);initialized=true;return;}
      const error=group.quaternion.angleTo(target);
      const tolerance=.025,maximumLag=.095;
      if(error<=tolerance)return;
      const ease=1-Math.exp(-10*Math.max(0,Math.min(dt,.1)));
      const step=Math.max(error-maximumLag,(error-tolerance)*ease);
      group.quaternion.rotateTowards(target,step);
    },
  };
}
