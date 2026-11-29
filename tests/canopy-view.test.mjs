import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import {createCanopyView} from '../docs/canopy-view.mjs';
import {createPilot,pilotRigPoint} from '../docs/pilot.mjs';
import {placeChaseCamera, aimDesktopChase} from '../docs/suit-view.mjs';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const active = open => ({phase: 'canopy', canopy: {open}, roll: 0, pitch: 0});
const bounds = mesh => new THREE.Box3().setFromObject(mesh);

test('the pilot rises under line tension and seeking reconstructs the same opening pose', () => {
  const canopy=createCanopyView(), pilot=createPilot(), suit=pilot.mesh.getObjectByName('Wingsuit');
  const wing=canopy.mesh.getObjectByName('Schirmkappe');
  function display(open) {
    const f=active(open);
    pilot.update(f);
    canopy.update(f);
    return {suit:suit.rotation.x, wing:wing.rotation.x, centre:wing.position.toArray()};
  }
  const payout=display(.22);
  assert.ok(Math.abs(payout.suit)<.025,'extraction should precede the pilot swinging upright');
  const load=display(.48);
  assert.ok(load.suit>payout.suit+.28);
  const suspension=display(1);
  assert.ok(suspension.suit>1.3);
  assert.ok(Math.abs(suspension.wing)<1e-6);
  display(.28);
  assert.deepEqual(display(.48),load);
});

test('the canopy lighting follows the folded cloth and the inflated surfaces', () => {
  const wing=createCanopyView().mesh.getObjectByName('Schirmkappe');
  const {normal, panelUV}=wing.geometry.attributes;
  assert.ok(normal, 'canopy lighting needs a normal attribute');
  const shapes=wing.geometry.morphAttributes.normal;
  assert.equal(shapes.length,2);
  const at=skin=>{
    for(let i=0;i<panelUV.count;i++){
      if(Math.abs(panelUV.getX(i))<1e-6 && Math.abs(panelUV.getY(i)-.37)<1e-6 && panelUV.getZ(i)===skin)return i;
    }
    assert.fail('central cloth vertex is missing');
  };
  const upper=at(1), lower=at(-1);
  for(const normals of [normal,...shapes]){
    assert.equal(normals.count,panelUV.count);
    assert.ok(normals.array.every(Number.isFinite));
    for(const index of [upper,lower]){
      const direction=new THREE.Vector3().fromBufferAttribute(normals,index);
      assert.ok(Math.abs(direction.length()-1)<1e-5);
    }
  }
  const [packed,halfOpen]=shapes;
  for(const inflated of [halfOpen,normal]){
    assert.ok(inflated.getY(upper)>.5 && inflated.getY(lower)<-.5);
  }
  // Packed fabric can fold back onto itself. Its normals must reflect that fold.
  assert.ok(Math.abs(packed.getY(upper)-normal.getY(upper))>.4);
});


test('extraction precedes cell expansion, stays open during pause, and clears on restart', () => {
  const canopy = createCanopyView();
  const wing = canopy.mesh.getObjectByName('Schirmkappe');
  assert.equal(canopy.mesh.visible, false);
  const extractor=canopy.mesh.getObjectByName('Hilfsschirm und Ausziehleine');
  canopy.update(active(.10));
  assert.equal(extractor.visible,true);
  assert.equal(wing.visible,false);
  canopy.update(active(.18));
  const packed = bounds(wing);
  canopy.update(active(.56));
  const opening = bounds(wing);
  canopy.update({phase: 'paused', canopy: {open: 1}});
  const full = bounds(wing);
  assert.equal(canopy.mesh.visible, true);
  assert.equal(extractor.visible,false);
  assert.ok(opening.max.y > packed.max.y + 1.6);
  assert.ok(full.max.x > 2.5 && full.max.x > opening.max.x + .8);
  assert.ok(full.max.y - full.min.y > .9);
  canopy.update({phase: 'ready'});
  assert.equal(canopy.mesh.visible, false);
});

test('the extractor is deterministic when seeking and stays out of forward gaze',()=>{
  const canopy=createCanopyView(),extractor=canopy.mesh.getObjectByName('Hilfsschirm und Ausziehleine');
  const ray=new THREE.Raycaster();
  for(const open of [.01,.07,.13,.27,.45,.8]){
    const flight={...active(open),pitch:-.37,roll:.69};
    canopy.update(flight);extractor.updateMatrixWorld(true);
    const positions=extractor.geometry.attributes.position;
    assert.ok(positions.array.every(Number.isFinite));
    const saved=positions.array.slice();
    extractor.geometry.computeBoundingSphere();
    for(const x of [-.10,.10])for(const tilt of [-.19,0,.19]){
      ray.set(vec(x,.035,0),vec(x,tilt,-1).normalize());
      assert.equal(ray.intersectObject(extractor).length,0);
    }
    canopy.update(active(1));assert.equal(extractor.visible,false);
    canopy.update(flight);
    assert.deepEqual(positions.array,saved);
  }
});

test('neutral gaze clears all equipment and looking up meets the underside', () => {
  const canopy = createCanopyView();
  canopy.update(active(1));
  canopy.mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  for (const eye of [-.032, .032]) {
    for (const direction of [vec(0, 0, -1), vec(.25, -.1, -1), vec(-.25, -.1, -1)]) {
      ray.set(vec(eye, 0, 0), direction.normalize());
      assert.equal(ray.intersectObject(canopy.mesh, true).length, 0);
    }
    ray.set(vec(eye, 0, 0), vec(0, 1, -.14).normalize());
    const hit = ray.intersectObject(canopy.mesh, true)[0];
    assert.equal(hit?.object.name, 'Schirmkappe');
    assert.ok(hit.distance > 2 && hit.distance < 3.5);
  }
});

test('the rear chase view shows the canopy above a suspended pilot', () => {
  const canopy = createCanopyView(), pilot = createPilot();
  const flight = active(1);
  canopy.update(flight);
  pilot.update(flight, {leftOpen: 0, rightOpen: 0});
  const cloth = pilot.mesh.children[0];
  assert.ok(cloth.rotation.x > 1.3);
  assert.deepEqual(cloth.morphTargetInfluences, [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  pilot.update({phase: 'ready'});
  assert.equal(cloth.rotation.x, 0);
  assert.equal(cloth.morphTargetInfluences[4], 0);

  const camera = new THREE.PerspectiveCamera(74, 16 / 9, .05, 5000);
  const clearSky = {...flight,x:0,y:50,d:0,course:{arches:[],terrainHeight:()=>0}};
  placeChaseCamera(camera.position, clearSky, 0, {distance:.6,height:.6,side:0}, true);
  aimDesktopChase(camera, camera.position, 1);
  camera.updateMatrixWorld(true);
  const shoulder = vec(0, .3, 0).project(camera);
  const wing = canopy.mesh.getObjectByName('Schirmkappe');
  const crown = wing.localToWorld(vec(0, 0, -.5)).project(camera);
  assert.ok(shoulder.y < 0 && shoulder.y > -.95);
  assert.ok(crown.y > .28 && crown.y < .91);
  for (const side of [-1, 1]) {
    const tip = wing.localToWorld(vec(2.62 * side, -.89, -.7)).project(camera);
    assert.ok(Math.abs(tip.x) < .9 && tip.y > shoulder.y && tip.y < 1);
  }
});


function endpoints(cord) {
  const segments=[], matrix=new THREE.Matrix4();
  for(let i=0;i<cord.count;i++){
    cord.getMatrixAt(i,matrix);
    segments.push(new THREE.Line3(vec(0,-.5,0).applyMatrix4(matrix),vec(0,.5,0).applyMatrix4(matrix)));
  }
  return segments;
}
test('the bag, centre-filled wing and outer cells have distinct local shapes, and the slider descends',()=>{
  const canopy=createCanopyView(), wing=canopy.mesh.getObjectByName('Schirmkappe');
  const slider=canopy.mesh.getObjectByName('Slider mit vier Ösen');
  function pointAt(u,v){
    const p=wing.geometry.attributes.panelUV;
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getX(i)-u)<1e-5 && Math.abs(p.getY(i)-v)<1e-5 && p.getZ(i)===-1)return wing.getVertexPosition(i,new THREE.Vector3());
    }
    assert.fail('missing lower-skin panel');
  }
  canopy.update(active(.1));
  const pack=pointAt(1,.23);
  canopy.update(active(.57));
  const centreFilled=pointAt(0,.23), hangingTip=pointAt(1,.23);
  const partlyOpenSlider=bounds(slider).getCenter(new THREE.Vector3()).y;
  canopy.update(active(1));
  slider.geometry.computeBoundingBox();
  const stowedSlider=bounds(slider).getCenter(new THREE.Vector3()).y;
  assert.ok(pointAt(1,.23).x>hangingTip.x+.4 && hangingTip.x>pack.x+.5);
  assert.ok(Math.abs(centreFilled.z-pointAt(0,.23).z)<Math.abs(hangingTip.z-pointAt(1,.23).z));
  assert.ok(partlyOpenSlider>stowedSlider+.45);
});
test('riser roots and brake toggles follow the same shoulder sockets and gloves at every opening stage',()=>{
  const canopy=createCanopyView(), cord=canopy.mesh.getObjectByName('Tragegurte und Fangleinen');
  for(const open of [.18,.52,.88,1]){
    const f={...active(open),roll:.24,pitch:-.28};
    for(const wings of [
      {leftOpen:.9,rightOpen:.3,leftRise:.8,rightRise:-.4},
      {leftOpen:.15,rightOpen:.8,leftRise:-.75,rightRise:.25},
    ]){
      canopy.update(f,wings);
      const lines=endpoints(cord);
      for(const side of [-1,1])for(const kind of ['harness','brake']){
        const point=pilotRigPoint(new THREE.Vector3(),kind,side,f,wings);
        const closest=Math.min(...lines.map(line=>line.start.distanceTo(point)));
        assert.ok(closest<(kind==='brake'?.00002:.013),kind+' disconnected: '+closest);
      }
    }
  }
  const revision=cord.instanceMatrix.version;
  canopy.update({phase:'paused',canopy:{open:1},roll:.24,pitch:-.28});
  assert.equal(cord.instanceMatrix.version,revision);
  canopy.update({phase:'ready'});assert.equal(canopy.mesh.visible,false);
});
test('extraction pays out behind the eyes and the final rig stays within its draw budget',()=>{
  const canopy=createCanopyView(),cord=canopy.mesh.getObjectByName('Tragegurte und Fangleinen'),nearest=new THREE.Vector3();
  for(const open of [.018,.08,.18,.32,.46,.70,1])for(const roll of [-1.04,0,1.04]){
    canopy.update({...active(open),roll:roll*(1-.8*open),pitch:-.48*(1-open)});
    if(!cord.visible)continue;
    const lines=endpoints(cord);
    for(const side of [-1,1])for(const eye of [vec(side*.033,0,0),vec(side*.115,.07,-.07),vec(side*.115,.04,.08)]){
      const closest=Math.min(...lines.map(line=>eye.distanceTo(line.closestPointToPoint(eye,true,nearest))));
      assert.ok(closest>.055,'line at eye, open='+open+' clearance='+closest);
    }
  }
  const draws=canopy.mesh.children.filter(m=>m.visible);
  const tris=draws.reduce((n,m)=>n+(m.geometry.index.count/3)*(m.isInstancedMesh?m.count:1),0);
  assert.equal(draws.length,3);
  assert.ok(tris<4000 && cord.count>=60);
});

test('the deployed brake line follows a moving hand without depending on a bank change',()=>{
  const canopy=createCanopyView(),cord=canopy.mesh.getObjectByName('Tragegurte und Fangleinen');
  const f=active(1);
  canopy.update(f);
  const rev=cord.instanceMatrix.version;
  f.canopy.rightBrake=.86;
  canopy.update(f);
  assert.ok(cord.instanceMatrix.version>rev);
  const brake=pilotRigPoint(new THREE.Vector3(),'brake',1,f);
  assert.ok(endpoints(cord).some(line=>line.start.distanceTo(brake)<.00002));
});
