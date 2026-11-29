import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import {withGateRoute} from '../docs/gate-routes.mjs';
import {createWorld} from '../docs/world.mjs';
import {courseChoices,surveyInfoFor} from '../docs/course-catalog.mjs';
import {ruinaultaCourse as course} from '../docs/ruinaulta-course.mjs';
import {viamalaCourse} from '../docs/viamala-course.mjs';

test('both openings of a Ruinaulta choice are visible and advance as a single station',()=>{
  assert.equal(courseChoices[4].id,course.id);
  assert.equal(surveyInfoFor(course.id).page,'ruinaulta.html');
  const scene=new THREE.Scene();
  const landscape=new THREE.Group();
  const world=createWorld(scene,course,()=>({root:landscape,update(){}}));
  const markers=landscape.children.find(group=>group.children.some(child=>child.isInstancedMesh));
  const [rings,...highlights]=markers.children;
  const total=course.gates.reduce((sum,gate)=>sum+1+(gate.alternates?.length??0),0);
  assert.equal(rings.count,total);
  assert.ok(rings.count>course.gates.length);
  for(let i=0;i<=course.gates.length;i++){
    world.update({passed:i,gateResults:Array(i).fill(true)},0);
    const gate=course.gates[i];
    const expected=gate?[gate,...(gate.alternates??[])]:[];
    const active=highlights.filter(marker=>marker.visible);
    assert.equal(active.length,expected.length);
    for(const [j,p] of expected.entries()){
      assert.ok(Math.abs(active[j].position.x-p.x)<1e-6);
      assert.ok(Math.abs(active[j].position.z+p.d)<.1);
      assert.equal(active[j].scale.x,p.radius);
    }
  }
  world.dispose();
  assert.equal(scene.children.length,0);
});

for(const [base,routeId] of [[course,'hochlinie'],[viamalaCourse,'felslinie']]) {
  test(base.name+' replaces its gate layout, finish and landing marker when changing route',()=>{
    const scene=new THREE.Scene(), landscape=new THREE.Group();
    const world=createWorld(scene,base,()=>({root:landscape,update(){}}));
    const finishMesh=()=>landscape.children.find(child=>child.isMesh);
    const classicFinish=finishMesh(), high=withGateRoute(base,routeId);
    const goal=high.glideRoute.finish;
    world.setGateRoute(high);
    const ring=finishMesh();
    assert.equal(classicFinish.parent,null);
    assert.deepEqual(ring.position.toArray(),[goal.x,goal.y,-goal.d]);
    assert.equal(ring.rotation.y,-goal.heading);
    assert.equal(ring.scale.x,goal.radius);
    const landing=landscape.getObjectByName('Landefeld · Landeorientierung');
    assert.equal(landing.visible,false);
    world.update({activity:'gates',phase:'canopy',passed:high.gates.length},0);
    assert.equal(landing.visible,true);
    world.update({activity:'free'},0);
    assert.equal(ring.visible,false);
    world.setGateRoute(base);
    world.update({activity:'gates',passed:0},0);
    assert.equal(ring.parent,null);
    assert.equal(landing.parent,null);
    assert.equal(finishMesh().visible,true);
    assert.equal(finishMesh().geometry.attributes.position.count,classicFinish.geometry.attributes.position.count);
    world.dispose();
  });
}
