import test from 'node:test';
import assert from 'node:assert/strict';
import {createWingControl,calibrateWings,calibrateWingSpan,validWingRest,sampleWings} from '../docs/wing-control.mjs';

const left={x:-.18,y:-.68,z:.04},right={x:.18,y:-.68,z:.04};
const move=(p,x=0,y=0,z=0)=>({x:p.x+x,y:p.y+y,z:p.z+z});
function start(l=left,r=right) {
  const control=createWingControl();
  assert.equal(calibrateWings(control,l,r),true);
  return control;
}
function hold(control,l,r,frames=90,hz=90) {
  for(let i=0;i<frames;i++)sampleWings(control,l,r,1/hz);
  return {...control.output};
}

test('resting hands at the hips and millimetre jitter leave the suit folded',()=>{
  const p=hold(start(),move(left,-.006,-.003,.005),move(right,.005,.004,-.004));
  for(const value of Object.values(p))assert.equal(value,0);
});

test('width unfolds a symmetric or individual wing independently of the longitudinal trim',()=>{
  const pos=hold(start(),move(left,-.4,.1),move(right,.4,.1));
  assert.ok(pos.leftOpen>.999 && pos.rightOpen>.999 && pos.wingArea>.999);
  assert.equal(pos.turn,0);
  const partial=hold(start(),move(left,-.2),right);
  assert.ok(partial.leftOpen>.25 && partial.leftOpen<.6);
  assert.equal(partial.rightOpen,0);assert.equal(partial.wingArea,partial.leftOpen/2);
  const translated=hold(start(),move(left,.12),move(right,.12));
  assert.equal(translated.wingArea,0);
});

test('lower wing banks while collective raising leaves bank neutral',()=>{
  const l=hold(start(),move(left,0,-.16),move(right,0,.14));
  assert.ok(l.turn<-.99);
  const r=hold(start(),left,move(right,0,-.19));
  assert.ok(r.turn>.55);assert.ok(r.rightRise<-.9);
  for(const y of [.18,-.18]){
    const p=hold(start(),move(left,0,y),move(right,0,y));
    assert.equal(p.turn,0);
  }
});

test('grip travel forwards and backwards animates sleeves without feeding pitch or changing spread',()=>{
  for(const x of [0,.21,.4]){
    const positions=[-.22,0,.15].map(z=>hold(start(),move(left,-x,.05,z),move(right,x,.05,z)));
    assert.ok(positions[0].leftSweep>.999 && positions[0].rightSweep>.999);
    assert.equal(positions[1].leftSweep,0);
    assert.ok(positions[2].leftSweep<-.999 && positions[2].rightSweep<-.999);
    for(const p of positions){assert.equal(p.wingArea,positions[0].wingArea);assert.equal(p.turn,0);assert.ok(!Object.hasOwn(p,'pitch'));}
  }
  const single=hold(start(),move(left,0,0,-.22),right);
  assert.ok(single.leftSweep>.999);assert.equal(single.rightSweep,0);
});

test('calibration copies mutable grips and scales comfortable travel to head-to-hand drop',()=>{
  const l={...left},r={...right},control=start(l,r);
  l.z-=.12;r.z-=.12;assert.ok(hold(control,l,r).leftSweep>.35);
  assert.equal(calibrateWings(control,l,r),true);assert.equal(hold(control,l,r).leftSweep,0);
  const sL=move(left,0,.15),sR=move(right,0,.15),small=start(sL,sR);
  const shorter=hold(small,move(sL,-.32,0,-.18),move(sR,.32,0,-.18));
  assert.ok(shorter.wingArea>.99 && shorter.rightSweep>.99);
  assert.equal(calibrateWings(control,null,r),false);
  assert.equal(hold(control,l,r).leftSweep,0);
});

test('guided hip capture allows comfortable differences and rejects raised, crossed or missing hands',()=>{
  assert.ok(validWingRest(move(left,.01,.08,-.06),move(right,.07,-.04,.16)));
  for(const pair of [[right,left],[left,null],[{...left,z:NaN},right],
    [move(left,0,.55),move(right,0,.55)],[move(left,-.38),move(right,.38)]]){
    assert.equal(validWingRest(...pair),false);
  }
});

test('two measured wings independently reach full control with a balanced turn at comfortable endpoints',()=>{
  const l=move(left,0,.04),r=move(right,.02,-.04),c=start(l,r);
  // The two straight reaches have different lengths, elevations and depths.
  const openL=move(l,-.41,.34,.06),openR=move(r,.56,.49,-.09);
  assert.equal(calibrateWingSpan(c,openL,openR),true);
  const both=hold(c,openL,openR);
  assert.ok(both.leftOpen>.999 && both.rightOpen>.999);
  assert.ok(Math.abs(both.turn)<1e-6);
  assert.ok(both.leftArmAngle<Math.PI/2 && both.rightArmAngle<Math.PI/2);
  assert.equal(both.leftArmDepth,0);assert.equal(both.rightArmDepth,0);
  const partial=hold(c,move(l,-.205,.17,.03),move(r,.28,.245,-.045));
  assert.ok(partial.leftOpen>.3 && partial.leftOpen<.5);
  assert.ok(Math.abs(partial.leftOpen-partial.rightOpen)<1e-5);
  assert.ok(Math.abs(partial.turn)<1e-6);
  const rightOnly=hold(c,l,openR);
  assert.ok(rightOnly.rightOpen>.999 && rightOnly.leftOpen<1e-5 && rightOnly.turn<-.99);
  const translated=hold(c,move(l,.13),move(r,.13));
  assert.ok(translated.wingArea<1e-5);
});

test('an invalid or partial second capture never replaces a good profile and can be retried',()=>{
  const c=start(),openL=move(left,-.49,.46),openR=move(right,.55,.51);
  assert.equal(calibrateWingSpan(c,openL,openR),true);
  const saved=c.baseline,prior=hold(c,move(left,-.2,.12),right);
  for(const extended of [null,{...openR,y:NaN},move(right,.04,.03),move(right,.5,.03),
    move(right,.21,.15,.4),move(right,-.4,.4),move(right,.9,.5)]){
    assert.equal(calibrateWingSpan(c,openL,extended),false);
    assert.equal(c.baseline,saved);assert.deepEqual(c.output,prior);
  }
  assert.equal(calibrateWings(c,null,right),false);
  assert.equal(c.baseline,saved);
  assert.equal(calibrateWingSpan(c,move(left,-.45,.41),move(right,.50,.48)),true);
  assert.notEqual(c.baseline,saved);
  assert.equal(calibrateWingSpan(createWingControl(),openL,openR),false);
});

test('invalid tracking cannot leave a stuck sweep, bank or wing, results stay finite at any rate',()=>{
  const c=start();hold(c,move(left,-.8,.7,-.9),move(right,.8,-.7,-.9));
  for(const value of Object.values(sampleWings(c,{...left,z:NaN},right,.016)))assert.equal(value,0);
  const l=move(left,-.8,.7,-.9),r=move(right,.8,-.7,-.9);
  const initial=sampleWings(start(),l,r,1/90);assert.ok(initial.turn>0 && initial.turn<.2);
  const fast=hold(start(),l,r,45,90),slow=hold(start(),l,r,15,30);
  for(const k of Object.keys(fast)){
    assert.ok(Math.abs(fast[k]-slow[k])<1e-6);
    const limit=k.endsWith('ArmAngle')?Math.PI/2:k.endsWith('ArmDepth')?Math.PI/3:1;
    assert.ok(Math.abs(fast[k])<=limit,k);
  }
});
