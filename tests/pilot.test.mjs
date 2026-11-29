import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import {createPilot,pilotRigPoint} from '../docs/pilot.mjs';

test('the helmet sits over the neck at the crown of the suspended pilot',()=>{
  const pilot=createPilot(),helmet=pilot.mesh.getObjectByName('Wingsuit-Helm');
  pilot.update({phase:'canopy',pitch:-.30,roll:.13,canopy:{open:1}});
  pilot.mesh.updateMatrixWorld(true);
  const shell=new THREE.Box3().setFromObject(helmet,true);
  const middle=shell.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(middle.z-helmet.position.z)<.065,'the shell should sit above its neck joint');
  assert.ok(middle.y>helmet.position.y+.06,'the head centre belongs above the joint');
});


test('the soles face the rear camera from above in wing flight and face down under the canopy',()=>{
  const pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit');
  const {index,attributes:{color}}=cloth.geometry;
  function facing(hex){
    const paint=new THREE.Color(hex), triangle=new THREE.Vector3();
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    const sum=new THREE.Vector3();
    const tinted=i=>Math.abs(color.getX(i)-paint.r)<1e-6 && Math.abs(color.getY(i)-paint.g)<1e-6 && Math.abs(color.getZ(i)-paint.b)<1e-6;
    for(let i=0;i<index.count;i+=3){
      const [j,k,l]=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      if(![j,k,l].every(tinted))continue;
      cloth.getVertexPosition(j,a);
      cloth.getVertexPosition(k,b);
      cloth.getVertexPosition(l,c);
      sum.add(triangle.crossVectors(b.sub(a),c.sub(a)));
    }
    assert.ok(sum.lengthSq()>1e-10,'shoe surface was not found');
    return sum.applyEuler(cloth.rotation).normalize().y;
  }
  pilot.update({phase:'flying',pitch:0,roll:0});
  assert.ok(facing('#414b4c')>.65,'sole needs to face up in wing flight');
  assert.ok(facing('#718081')<-.55,'laces belong on the opposite side');
  pilot.update({phase:'canopy',pitch:0,roll:0,canopy:{open:1}});
  assert.ok(facing('#414b4c')<-.65,'sole needs to point down beneath the canopy');
  assert.ok(facing('#718081')>.55,'laces need to be on top of the suspended shoe');
});

test('the untracked helmet looks forward while the pilot hangs upright',()=>{
  const pilot=createPilot(),helmet=pilot.mesh.getObjectByName('Wingsuit-Helm');
  pilot.update({phase:'canopy',pitch:-.38,roll:.34,canopy:{open:1}});
  const gaze=new THREE.Vector3(0,0,-1).applyQuaternion(helmet.quaternion);
  assert.ok(gaze.z<-.96 && Math.abs(gaze.y)<.25,'the resting gaze needs to stay near the horizon');
});


test('the chase pilot uses two physically lit surfaces and independent arm articulation',()=>{
  const {mesh,update}=createPilot(),cloth=mesh.children[0];
  assert.equal(mesh.children.length,2);
  assert.ok(cloth.material.isMeshStandardMaterial);
  const helmet=mesh.getObjectByName('Wingsuit-Helm');
  assert.ok(helmet.material.isMeshStandardMaterial);
  assert.ok((cloth.geometry.index.count+helmet.geometry.index.count)/3<8000);
  for(const group of ['position','normal']){
    assert.equal(cloth.geometry.morphAttributes[group].length,12);
    for(const a of cloth.geometry.morphAttributes[group])assert.ok(a.array.every(Number.isFinite));
  }
  update({phase:'flying',pitch:-.2,roll:.15},{leftOpen:.9,rightOpen:.2,leftRise:.4,rightRise:-.35,leftSweep:.8,rightSweep:-.7});
  assert.ok(Math.abs(cloth.morphTargetInfluences[0]-.1)<1e-10);
  assert.deepEqual(cloth.morphTargetInfluences.slice(1),[.8,.4,-.35,0,.8,-.7,0,0,0,0,0]);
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
  assert.ok(radius>.13 && radius<.24);
  for(const canopy of [0,1]){
    f.canopy={open:canopy};
    pilot.update(f,{});
    const body=bodyVertex.clone().applyQuaternion(cloth.quaternion);
    if(canopy===0)assert.ok(Math.abs(helmet.rotation.x-cloth.rotation.x-.08)<1e-8);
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
      if(prior)assert.ok(tipWorld.distanceTo(prior)>.28*radius);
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
    if(open===0)assert.ok(Math.abs(helmet.rotation.x-cloth.rotation.x-.08)<1e-8);
    else assert.ok(Math.abs(helmet.rotation.x)<.25);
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

test('the same leg sections keep their length and the tail stays joined as the harness loads',()=>{
  const pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit');
  const {position,uv}=cloth.geometry.attributes;
  const stations=[.123,.205,.323,.432,.494,.549,.656,.758,.818];
  const rings=stations.map(()=>new Map()),seam=[];
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const u=uv.getX(i),t=uv.getY(i);
    if(Math.abs(x)<1e-6 && u>.50 && u<1 && t>.51 && z>.35 && z<.8)seam.push(i);
    const station=stations.findIndex(value=>Math.abs(z-value)<1e-6);
    if(station>=0 && x>=0 && u>.50 && u<.75 && t>0 && t<.25)rings[station].set([x,y,z].join(','),i);
  }
  assert.ok(seam.length>10 && rings.every(ring=>ring.size===20));
  const point=new THREE.Vector3();
  const lengths=()=>{
    const centers=rings.map(ring=>{
      const center=new THREE.Vector3();
      for(const i of ring.values())center.add(cloth.getVertexPosition(i,point));
      return center.divideScalar(ring.size);
    });
    return centers.slice(1).map((center,i)=>center.distanceTo(centers[i]));
  };
  pilot.update({phase:'flying'});
  const baseline=lengths();
  for(const open of [.45,.63,.83,1]){
    pilot.update({phase:'canopy',canopy:{open}});
    for(const [i,length] of lengths().entries())assert.ok(Math.abs(length-baseline[i])<.0015,'Leg section '+i+' changes length');
    assert.ok(seam.every(i=>Math.abs(cloth.getVertexPosition(i,point).x)<1e-6),'Suit separates down its center');
  }
  const height=i=>cloth.getVertexPosition(i,point).applyEuler(cloth.rotation).y;
  const cuff=Math.min(...Array.from(rings.at(-1).values(),height));
  const paint=new THREE.Color('#414b4c'),color=cloth.geometry.attributes.color;
  const tread=Array.from({length:position.count},(_,i)=>i)
    .filter(i=>Math.abs(color.getX(i)-paint.r)<1e-6 && Math.abs(color.getY(i)-paint.g)<1e-6);
  assert.ok(tread.length>0 && Math.min(...tread.map(height))<cuff-.045,'The hanging boots must read below the cuffs');
});

test('each brake pull lowers its own glove while keeping both endpoints inside the animated suit',()=>{
  const pilot=createPilot(),cloth=pilot.mesh.getObjectByName('Wingsuit'),point=new THREE.Vector3();
  const state={phase:'canopy',pitch:0,roll:0,canopy:{open:1}};
  const grip=side=>pilotRigPoint(new THREE.Vector3(),'brake',side,state);
  const neutral=[grip(-1),grip(1)];
  for(const pull of [.5,1]){
    state.canopy.leftBrake=pull;state.canopy.rightBrake=0;
    pilot.update(state);
    const left=grip(-1),right=grip(1);
    assert.ok(left.y<neutral[0].y-.13*pull);
    assert.ok(right.distanceTo(neutral[1])<1e-8);
    for(const anchor of [left,right]){
      let nearest=Infinity;
      for(let i=0;i<cloth.geometry.attributes.position.count;i++){
        cloth.getVertexPosition(i,point).applyEuler(cloth.rotation);
        nearest=Math.min(nearest,point.distanceTo(anchor));
      }
      assert.ok(nearest<.045,'Brake anchor disconnected from glove');
    }
  }
});
