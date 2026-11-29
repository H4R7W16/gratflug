import {Quaternion,Vector3} from '../docs/vendor/three.module.js';
import {calibrateWings,createWingControl,sampleWings} from '../docs/wing-control.mjs';
import {createHeadControl} from '../docs/xr-reference.mjs';
import {mixSteering} from '../docs/steering-mix.mjs';
import {DEFAULT_HEAD} from '../docs/settings.mjs';

export function headTiltForPitch(command) {
  return Math.sign(command) * (DEFAULT_HEAD.headDeadzone + DEFAULT_HEAD.headPitchTravel * Math.abs(command));
}

function travel(command,deadZone) {
  if(!command)return 0;
  const t=(Math.sqrt(.72**2+1.12*Math.abs(command))-.72)/.56;
  return Math.sign(command)*(deadZone+(1-deadZone)*t);
}

export function createTrackedControls() {
  const arms=createWingControl(),head=createHeadControl();
  const rotation=new Quaternion(),rightAxis=new Vector3(1,0,0);
  const left={x:-.18,y:-.68,z:.04},right={x:.18,y:-.68,z:.04};
  calibrateWings(arms,left,right);
  head.capture(rotation);
  return (reach,tiltDegrees,rise,hz)=>{
    left.x=-.18-reach;right.x=.18+reach;
    left.y=-.68+rise;right.y=-.68-rise;
    rotation.setFromAxisAngle(rightAxis,tiltDegrees*Math.PI/180);
    const dt=1/hz;
    const pose=sampleWings(arms,left,right,dt);
    const commands=mixSteering(pose.turn,head.sample(rotation,dt));
    return {...pose,...commands,wingDriven:true};
  };
}

export function createTrackedPilot() {
  const controls=createTrackedControls();
  return (bank,pitch,hz,area=(pitch+1)/2)=>{
    const tilt=headTiltForPitch(pitch);
    return controls(.40*travel(area,.075),tilt,.135*travel(bank,.07),hz);
  };
}
