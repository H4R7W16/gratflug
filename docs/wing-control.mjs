// Metres in the calibrated body frame: +X right, +Y up, +Z behind the player.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function folded() {
  return {turn:0,wingArea:0,leftOpen:0,rightOpen:0,leftRise:0,rightRise:0,leftSweep:0,rightSweep:0,
    leftArmAngle:0,rightArmAngle:0,leftArmDepth:0,rightArmDepth:0};
}

export function createWingControl() {
  return {baseline:null,output:folded()};
}

function tracked(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

// The guided first step asks for hanging arms on either side of the hips.
export function validWingRest(left,right) {
  if(!tracked(left) || !tracked(right))return false;
  const nearHip=(hand,sign)=>hand.x*sign>=-.03 && hand.x*sign<=.44 &&
    hand.y<=-.35 && hand.y>=-1.15 && Math.abs(hand.z)<=.5;
  return nearHip(left,-1) && nearHip(right,1) && right.x-left.x>=.10 && Math.abs(left.y-right.y)<=.25;
}

export function calibrateWings(control,left,right) {
  if(!tracked(left) || !tracked(right))return false;
  Object.assign(control.output,folded());

  // The starting head-to-hand drop scales the comfortable range for a seated
  // or standing player. A narrow hip spacing is not a short wingspan.
  const scale=clamp(-(left.y+right.y)/2/.68,.78,1.16);
  control.baseline={
    left:{x:left.x,y:left.y,z:left.z},right:{x:right.x,y:right.y,z:right.z},
    shoulderY:-.18*scale,spreadRange:.40*scale,riseRange:.20*scale,
    forwardRange:.22*scale,backRange:.15*scale
  };
  return true;
}

function estimateArm(rest,extended,sign) {
  const lateral=(extended.x-rest.x)*sign,depth=extended.z-rest.z,rise=extended.y-rest.y;
  const horizontal=Math.hypot(lateral,depth);
  // Both poses need to describe an outward arc. Translating the hands a few
  // centimetres or pointing them forward is not a sideways reach.
  if(lateral<.17 || Math.abs(depth)>.60*lateral || rise<.55*horizontal || rise>1.5*horizontal)return null;
  // The grip hangs directly below the shoulder at rest. Equal shoulder-to-grip
  // lengths in both captures locate the pivot on that vertical line.
  const length=(horizontal*horizontal+rise*rise)/(2*rise);
  const shoulderY=rest.y+length;
  if(!Number.isFinite(length) || length<.24 || length>.95 || shoulderY<-.40 || shoulderY>-.035)return null;
  return {shoulderY,axisX:lateral/horizontal,axisZ:depth/horizontal,spreadRange:lateral,rise};
}

export function calibrateWingSpan(control,left,right) {
  const base=control.baseline;
  if(!base || !validWingRest(base.left,base.right) || !tracked(left) || !tracked(right))return false;
  const leftArm=estimateArm(base.left,left,-1),rightArm=estimateArm(base.right,right,1);
  if(!leftArm || !rightArm)return false;
  const meanRise=(leftArm.rise+rightArm.rise)/2;
  // Equal fractions of the two comfortable reaches balance the turn command.
  leftArm.riseRange=base.riseRange*leftArm.rise/meanRise;
  rightArm.riseRange=base.riseRange*rightArm.rise/meanRise;
  control.baseline={...base,leftArm,rightArm};
  Object.assign(control.output,folded());
  return true;
}

function axis(value,deadZone=.075) {
  const t=clamp((Math.abs(value)-deadZone)/(1-deadZone),0,1);
  return Math.sign(value)*t*(.72+.28*t);
}

function opening(out,addedSpan,range) {
  return axis(clamp(out,0,addedSpan)/range);
}

function sweep(hand,origin,base) {
  const forward=origin.z-hand.z;
  return axis(forward/(forward>=0?base.forwardRange:base.backRange));
}

function avatarAngles(output,side,hand,rest,sign,base,arm) {
  const dx=(hand.x-rest.x)*sign, dz=hand.z-rest.z;
  const axisX=arm?.axisX??1,axisZ=arm?.axisZ??0;
  const lateral=dx*axisX+dz*axisZ;
  const outward=lateral>.008?lateral:0;
  const below=Math.max(0,(arm?.shoulderY??base.shoulderY)-hand.y);
  const longitudinal=dz*axisX-dx*axisZ;
  output[side+'ArmAngle']=Math.atan2(outward,below);
  output[side+'ArmDepth']=Math.abs(longitudinal)>.008
    ? clamp(Math.atan2(longitudinal,Math.hypot(outward,below)),-Math.PI/3,Math.PI/3) : 0;
}

export function sampleWings(control,left,right,dt) {
  const {baseline:base,output}=control;
  if(!base || !tracked(left) || !tracked(right)){
    Object.assign(output,folded());
    return output;
  }
  if(!Number.isFinite(dt) || dt<=0)return output;

  // Only increased lateral separation opens cloth. If both hands translate
  // together, neither wing opens. One hand moving outward opens that side.
  const leftOut=base.left.x-left.x,rightOut=right.x-base.right.x;
  const addedSpan=Math.max(0,leftOut+rightOut);
  const leftY=left.y-base.left.y,rightY=right.y-base.right.y;
  const leftSweep=sweep(left,base.left,base),rightSweep=sweep(right,base.right,base);

  // The flight controls use the player's comfortable travel. The rendered
  // sleeves instead follow each shoulder-to-grip direction in the seated frame.
  avatarAngles(output,'left',left,base.left,-1,base,base.leftArm);
  avatarAngles(output,'right',right,base.right,1,base,base.rightArm);
  const leftRise=leftY/(base.leftArm?.riseRange??base.riseRange);
  const rightRise=rightY/(base.rightArm?.riseRange??base.riseRange);
  const blend=1-Math.exp(-12*Math.min(dt,.12));
  output.turn+=(axis((leftRise-rightRise)/1.35,.07)-output.turn)*blend;
  output.leftOpen+=(opening(leftOut,addedSpan,base.leftArm?.spreadRange??base.spreadRange)-output.leftOpen)*blend;
  output.rightOpen+=(opening(rightOut,addedSpan,base.rightArm?.spreadRange??base.spreadRange)-output.rightOpen)*blend;
  output.wingArea=(output.leftOpen+output.rightOpen)/2;
  output.leftRise+=(axis(leftRise)-output.leftRise)*blend;
  output.rightRise+=(axis(rightRise)-output.rightRise)*blend;
  output.leftSweep+=(leftSweep-output.leftSweep)*blend;
  output.rightSweep+=(rightSweep-output.rightSweep)*blend;
  return output;
}
