import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import {createPilot,pilotRigPoint} from '../docs/pilot.mjs';

test('the upper and lower arm wings meet at the leading edge under asymmetric tracking', () => {
  const {mesh,update}=createPilot(), cloth=mesh.children[0];
  const uv=cloth.geometry.attributes.uv, top=[], bottom=[];
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    if(u>4/1024 && u<508/1024 && Math.abs(v-(1-4.5/1024))<1e-6)top.push(i);
    if(u>516/1024 && u<764/1024 && Math.abs(v-(1-516.5/1024))<1e-6)bottom.push(i);
  }
  assert.ok(top.length>=40 && bottom.length===top.length,'both cloth surfaces need the full leading edge');
  const p=new THREE.Vector3(),q=new THREE.Vector3();
  for(const pose of [{leftOpen:1,rightOpen:1},
    {leftArmAngle:.31,rightArmAngle:1.1,leftArmDepth:.35,rightArmDepth:-.14}]){
    update({phase:'flying',pitch:-.3,roll:.2},pose);
    for(const i of top){
      cloth.getVertexPosition(i,p);
      assert.ok(bottom.some(j=>cloth.getVertexPosition(j,q).distanceToSquared(p)<1e-10),
        'the flight wing must stay closed along the moving leading edge');
    }
  }
});


test('the chase pilot uses two physically lit surfaces and independent arm articulation',()=>{
  const {mesh,update}=createPilot(),cloth=mesh.children[0];
  assert.equal(mesh.children.length,2);
  assert.ok(cloth.material.isMeshStandardMaterial);
  const helmet=mesh.getObjectByName('Wingsuit-Helm');
  assert.ok(helmet.material.isMeshStandardMaterial);
  assert.ok((cloth.geometry.index.count+helmet.geometry.index.count)/3<8000);
  for(const group of ['position','normal']){
    assert.equal(cloth.geometry.morphAttributes[group].length,7);
    for(const a of cloth.geometry.morphAttributes[group])assert.ok(a.array.every(Number.isFinite));
  }
  update({phase:'flying',pitch:-.2,roll:.15},{leftOpen:.9,rightOpen:.2,leftRise:.4,rightRise:-.35,leftSweep:.8,rightSweep:-.7});
  assert.ok(Math.abs(cloth.morphTargetInfluences[0]-.1)<1e-10);
  assert.deepEqual(cloth.morphTargetInfluences.slice(1),[.8,.4,-.35,0,.8,-.7]);
});

test('helmet coverage follows suit coverage and both draws skip the fully hidden pilot', () => {
  const pilot = createPilot(), cloth = pilot.mesh.children[0];
  for (const percent of [0,25,50,75,100,0]) {
    pilot.setVisibility(true,percent);
    assert.equal(cloth.material.opacity,1-percent/100);
    const helmet=pilot.mesh.getObjectByName('Wingsuit-Helm');
    assert.equal(helmet.material.opacity,.35*(1-percent/100));
    assert.ok(helmet.material.depthWrite && helmet.material.alphaHash);
    assert.equal(pilot.mesh.visible,percent<100);
    assert.equal(cloth.material.alphaHash,true);
    assert.equal(cloth.material.transparent,false);
    assert.equal(cloth.material.depthWrite,true);
  }
  const helmet=pilot.mesh.getObjectByName('Wingsuit-Helm');
  pilot.setVisibility(true,0,true);
  assert.equal(cloth.material.opacity,1);
  assert.equal(helmet.material.opacity,1);
  pilot.setVisibility(true,75);
  assert.equal(helmet.material.opacity,.35*.25);
  pilot.setVisibility(false,0);
  assert.equal(pilot.mesh.visible,false);
});

test('the visor pitches one-for-one around the moving neck, independent of torso pitch and bank',()=>{
  const pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit'),helmet=pilot.mesh.getObjectByName('Wingsuit-Helm');
  const localForward=new THREE.Vector3(0,0,-1),axis=new THREE.Vector3(),joint=new THREE.Vector3();
  const f={pitch:-.62,roll:.83,canopy:null};
  // Track the physical tip of the visor and one suit vertex as separate landmarks.
  const pos=helmet.geometry.getAttribute('position');
  let tip=0;
  for(let i=1;i<pos.count;i++)if(pos.getZ(i)<pos.getZ(tip))tip=i;
  const radius=new THREE.Vector3().fromBufferAttribute(pos,tip).length();
  const bodyVertex=new THREE.Vector3().fromBufferAttribute(cloth.geometry.attributes.position,0);
  assert.ok(radius>.28 && radius<.34);
  for(const canopy of [0,1]){
    f.canopy={open:canopy};
    pilot.update(f,{});
    const body=bodyVertex.clone().applyQuaternion(cloth.quaternion);
    const desktop=helmet.quaternion.clone();
    assert.ok(desktop.angleTo(cloth.quaternion)<1e-6);
    joint.copy(helmet.position);
    let prior=null;
    for(const pitch of [-41,-18,0,24,48]){
      pilot.update(f,{headPitchDegrees:pitch});
      pilot.mesh.updateMatrixWorld(true);
      axis.copy(localForward).transformDirection(helmet.matrixWorld);
      const elevation=THREE.MathUtils.radToDeg(Math.asin(axis.y));
      assert.ok(Math.abs(elevation-pitch)<1e-7);
      const tipWorld=new THREE.Vector3().fromBufferAttribute(pos,tip).applyMatrix4(helmet.matrixWorld);
      assert.ok(Math.abs(tipWorld.distanceTo(joint)-radius)<1e-7);
      if(prior)assert.ok(tipWorld.distanceTo(prior)>.07);
      prior=tipWorld;
      assert.ok(bodyVertex.clone().applyQuaternion(cloth.quaternion).distanceTo(body)<1e-9);
      assert.ok(helmet.position.distanceTo(joint)<1e-9);
    }
  }
});

test('the pilot tucks the wrists by the body and moves them forward independently of wing width',()=>{
  const flight={phase:'flying',pitch:0,roll:0},point=(wing)=>pilotRigPoint(new THREE.Vector3(),'brake',1,flight,wing);
  const folded=point({rightOpen:0}),wide=point({rightOpen:1});
  assert.ok(folded.x<.3 && wide.x-folded.x>.5);
  const forward=point({rightOpen:.5,rightSweep:1}),back=point({rightOpen:.5,rightSweep:-1});
  assert.ok(Math.abs(forward.x-back.x)<1e-7 && forward.z<back.z-.32);
});

test('combined physical pitch and ear-to-shoulder roll remain one-for-one across torso bank and course heading',()=>{
  const pilot=createPilot(),helmet=pilot.mesh.getObjectByName('Wingsuit-Helm'),cloth=pilot.mesh.getObjectByName('Wingsuit');
  const orientation=new THREE.Quaternion(),vertical=new THREE.Vector3();
  for(const heading of [-2.2,.7])for(const open of [0,1]){
    pilot.mesh.rotation.y=heading;
    const f={pitch:.47,roll:-.86,canopy:{open}};
    for(const [pitch,roll] of [[-31,26],[13,-35],[0,19],[28,0],[0,0]]){
      pilot.update(f,{headPitchDegrees:pitch,headRollDegrees:roll});
      helmet.getWorldQuaternion(orientation);
      vertical.set(0,1,0).applyQuaternion(orientation.invert());
      const measuredPitch=THREE.MathUtils.radToDeg(Math.atan2(-vertical.z,Math.hypot(vertical.x,vertical.y)));
      const measuredRoll=-THREE.MathUtils.radToDeg(Math.atan2(vertical.x,vertical.y));
      assert.ok(Math.abs(measuredPitch-pitch)<1e-7);
      assert.ok(Math.abs(measuredRoll-roll)<1e-7);
    }
    pilot.update(f,{});
    assert.ok(helmet.quaternion.angleTo(cloth.quaternion)<1e-7);
  }
});

test('each riser socket and brake grip remains attached throughout deployment and banking',()=>{
  const {mesh,update}=createPilot(),cloth=mesh.children[0];
  const wings={leftOpen:.31,rightOpen:.84,leftRise:.27,rightRise:-.5,leftSweep:.6,rightSweep:-.8};
  const p=new THREE.Vector3(),target=new THREE.Vector3();
  for(const open of [0,.28,.62,1]){
    const flight={pitch:-.23,roll:.50,canopy:{open}};
    update(flight,wings);
    for(const side of [-1,1])for(const point of ['harness','brake']){
      pilotRigPoint(target,point,side,flight,wings);
      let nearest=Infinity;
      for(let i=0;i<cloth.geometry.attributes.position.count;i++){
        cloth.getVertexPosition(i,p).applyEuler(cloth.rotation);
        nearest=Math.min(nearest,p.distanceTo(target));
      }
      assert.ok(nearest<.043,`Detached ${point} at opening ${open}: ${nearest.toFixed(3)} m`);
    }
  }
  const active={canopy:{open:1}};
  const shoulder=pilotRigPoint(new THREE.Vector3(),'harness',1,active);
  const hand=pilotRigPoint(new THREE.Vector3(),'brake',1,active);
  assert.ok(hand.y>shoulder.y+.25 && hand.x>shoulder.x+.10);
});
