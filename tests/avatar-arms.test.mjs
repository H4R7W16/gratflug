import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,MathUtils} from '../docs/vendor/three.module.js';
import {calibrateWings,calibrateWingSpan,createWingControl,sampleWings} from '../docs/wing-control.mjs';
import {createPilot,pilotRigPoint} from '../docs/pilot.mjs';

const left={x:-.18,y:-.68,z:.04},right={x:.18,y:-.68,z:.04};
const flight={pitch:0,roll:0};
const pose=(rest,side,degrees,depth=0,length=.5,planeDegrees=0)=>{
  const azimuth=MathUtils.degToRad(degrees),elevation=MathUtils.degToRad(depth);
  const plane=MathUtils.degToRad(planeDegrees);
  const outward=length*Math.cos(elevation)*Math.sin(azimuth),sweep=length*Math.sin(elevation);
  return {x:rest.x+side*(outward*Math.cos(plane)-sweep*Math.sin(plane)),
    y:rest.y+length*(1-Math.cos(elevation)*Math.cos(azimuth)),
    z:rest.z+outward*Math.sin(plane)+sweep*Math.cos(plane)};
};
function gloveCentre(cloth,side){
  const source=cloth.geometry.attributes.position,min=new Vector3(Infinity,Infinity,Infinity);
  const max=new Vector3(-Infinity,-Infinity,-Infinity),p=new Vector3();
  let count=0;
  for(let i=0;i<source.count;i++){
    // This cross-section of the glove is present in the actual rendered mesh.
    if(Math.abs(source.getX(i)-side*.867)>.00001)continue;
    cloth.getVertexPosition(i,p);min.min(p);max.max(p);count++;
  }
  assert.ok(count>8);
  return max.add(min).multiplyScalar(.5);
}
const armAngle=(point,side)=>MathUtils.radToDeg(Math.atan2(side*point.x-.20,point.z+.355));
test('the visible glove follows individual measured arm angles from closed to sideways',()=>{
  const control=createWingControl(),pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit');
  calibrateWings(control,left,right);
  for(const [l,r] of [[0,0],[15,45],[30,65],[90,35],[80,90]]){
    const wings=sampleWings(control,pose(left,-1,l),pose(right,1,r),1/90);
    pilot.update(flight,wings);
    for(const [side,angle] of [[-1,l],[1,r]]){
      assert.ok(Math.abs(armAngle(gloveCentre(cloth,side),side)-angle)<3.2);
      const socket=pilotRigPoint(new Vector3(),'brake',side,flight,wings);
      assert.ok(Math.abs(armAngle(socket,side)-angle)<.001);
    }
  }
});
test('a two-pose fit keeps partial arm angles and depth on the rendered glove for each shoulder',()=>{
  const control=createWingControl(),pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit');
  const l={x:-.15,y:-.65,z:.02},r={x:.23,y:-.78,z:.10};
  const leftPose=(a,d=0)=>pose(l,-1,a,d,.45,14),rightPose=(a,d=0)=>pose(r,1,a,d,.60,-10);
  assert.ok(calibrateWings(control,l,r));
  assert.ok(calibrateWingSpan(control,leftPose(65),rightPose(85)));
  for(const [la,ra,ld,rd] of [[0,0,0,0],[27,48,0,0],[49,31,-14,17],[65,85,0,0]]){
    const wings=sampleWings(control,leftPose(la,ld),rightPose(ra,rd),1/90);
    pilot.update(flight,wings);
    for(const [side,angle,depth] of [[-1,la,ld],[1,ra,rd]]){
      assert.ok(Math.abs(armAngle(gloveCentre(cloth,side),side)-angle)<3.2);
      const glove=pilotRigPoint(new Vector3(),'brake',side,flight,wings);
      const fromShoulder=glove.sub(new Vector3(side*.20,.045,-.355)).normalize();
      assert.ok(Math.abs(MathUtils.radToDeg(Math.asin(fromShoulder.y))-depth)<.001);
    }
  }
});
test('a moderate arm angle remains moderate even at full aerodynamic control travel',()=>{
  const control=createWingControl();calibrateWings(control,left,right);
  const wide={...right,x:right.x+.41};
  let wings;for(let i=0;i<120;i++)wings=sampleWings(control,left,wide,1/90);
  assert.ok(wings.rightOpen>.99);
  const socket=pilotRigPoint(new Vector3(),'brake',1,flight,wings);
  const physical=MathUtils.radToDeg(Math.atan2(.41,.50));
  assert.ok(Math.abs(armAngle(socket,1)-physical)<.001);
  const forward=sampleWings(control,pose(left,-1,25,-20),pose(right,1,60,15),1/90);
  for(const [side,depth] of [[-1,-20],[1,15]]){
    const grip=pilotRigPoint(new Vector3(),'brake',side,flight,forward);
    const d=grip.sub(new Vector3(side*.20,.045,-.355)).normalize();
    assert.ok(Math.abs(MathUtils.radToDeg(Math.asin(d.y))-depth)<.001);
  }
});
