import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../docs/vendor/three.module.js';
import {cailleBridges,bridgeCollision,bridgePassage} from '../docs/caille-bridges.mjs';
import {createCailleBridges} from '../docs/caille-bridge-mesh.mjs';

const [suspension,concrete]=cailleBridges;
const across=(bridge,station,relativeHeight,range=16)=>[-range,range].map(side=>bridge.point(station,side,relativeHeight));
const roof=()=>490;
const world=createCailleBridges(T);
world.updateMatrixWorld(true);

function ray(from,to){
  const a=new T.Vector3(from.x,from.y,-from.d),z=new T.Vector3(to.x,to.y,-to.d);
  const distance=a.distanceTo(z),direction=z.sub(a).normalize();
  const hit=new T.Raycaster(a,direction,0,distance).intersectObjects(world.children)[0];
  return hit&&{id:hit.object.userData.bridgeId,t:hit.distance/distance};
}
function compare(from,to,kind){
  const collision=bridgeCollision(from,to,0),visible=ray(from,to);
  if(kind===null){assert.equal(collision,null);assert.equal(visible,undefined);return;}
  assert.equal(collision?.part,kind);
  assert.equal(visible?.id,collision.bridgeId);
  assert.ok(Math.abs(visible.t-collision.t)<.001,kind+' visible and physical face differ');
  assert.ok(Math.abs(Math.hypot(collision.nx,collision.ny,collision.nd)-1)<1e-7);
}
test('the mapped bridges stay on their individually surveyed decks and have distinct forms',()=>{
  assert.equal(cailleBridges.length,2);
  assert.equal(world.children.length,2);
  assert.equal(world.children[0].material,world.children[1].material);
  for(const b of cailleBridges){
    const centre=b.point(0,0,0);
    assert.ok(centre.y>660&&centre.y<661.1);
    assert.ok(Math.abs(centre.d)<10);
    assert.ok(Math.max(...b.solids.map(s=>s.high[1]))<682);
    assert.ok(world.children.find(m=>m.userData.bridgeId===b.id)?.geometry.boundingSphere.radius>90);
  }
  assert.ok(suspension.point(0,0,0).x<-20&&concrete.point(0,0,0).x>40);
  assert.equal(suspension.solids.filter(p=>p.part==='tower').length,4);
  assert.equal(suspension.solids.some(p=>p.part==='arch'),false);
  assert.equal(concrete.span,137.5);
  assert.ok(concrete.solids.filter(p=>p.part==='arch').length>=24);
});

test('a glider can cross both real main openings in sequence in either direction',()=>{
  const a={x:80,d:0,y:624},z={x:-55,d:0,y:617};
  const times=cailleBridges.map(b=>bridgePassage(b,a,z,roof));
  assert.ok(0<times[1]&&times[1]<times[0]&&times[0]<1);
  assert.equal(bridgeCollision(a,z),null);
  assert.ok(bridgePassage(suspension,z,a,roof)<bridgePassage(concrete,z,a,roof));
  for(const b of cailleBridges){
    const [left,right]=across(b,0,-35),middle=b.point(0,0,-35);
    assert.equal(bridgePassage(b,middle,right,roof),null,'starting on the plane must not credit it twice');
    assert.ok(Math.abs(bridgePassage(b,left,middle,roof)-1)<1e-9);
    assert.equal(bridgePassage(b,left,right,()=>middle.y),null,'inside terrain');
    assert.equal(bridgePassage(b,...across(b,0,7),roof),null,'over the bridge');
    assert.equal(bridgePassage(b,...across(b,b.span/2+5,-20),roof),null,'outside the main span');
    assert.equal(bridgePassage(b,left,b.point(35,-5,-35),roof),null,'no transverse crossing');
  }
});
test('the Caquot barrel, open spandrels and the direction of the impact agree with the image',()=>{
  const [from,to]=across(concrete,0,-3.4);
  compare(from,to,'arch');compare(to,from,'arch');
  compare(...across(concrete,52,-18),'arch');
  compare(...across(concrete,48,-7),null);
  compare(...across(concrete,43,-7),'spandrel');
  compare(concrete.point(0,0,-35),concrete.point(0,0,7),'arch');
  compare(concrete.point(0,0,7),concrete.point(0,0,-35),'road');
  compare(...across(concrete,0,-8),null);
  assert.equal(bridgePassage(concrete,from,to,roof),null);
  assert.equal(bridgePassage(concrete,...across(concrete,48,-7),roof),null,'an open spandrel is not the main arch');
});

test('the suspension preserves its portal and collides at deck, tower, cables and rail',()=>{
  compare(...across(suspension,10,-.18),'deck');
  const tower=suspension.span/2-1.5;
  compare(...across(suspension,tower,11),'tower');
  compare(suspension.point(tower-6,0,6),suspension.point(tower+6,0,6),null);
  compare(suspension.point(tower-6,0,12),suspension.point(tower+6,0,12),'portal');
  compare(...across(suspension,0,2.05),'main cable');
  compare(...across(suspension,12,1.3),'handrail');
  compare(...across(suspension,4,-1),null);
});

test('high-speed sweeps and short/stationary contacts are checked over the whole segment',()=>{
  const a=concrete.point(9,-200,-3.2),z=concrete.point(9,200,-3.2);
  assert.equal(bridgeCollision(a,z,0)?.bridgeId,'caquot');
  assert.equal(bridgeCollision(z,a,0)?.bridgeId,'caquot');
  const inside=concrete.point(0,0,-3.3),empty=concrete.point(0,0,-12);
  assert.equal(bridgeCollision(inside,inside,0)?.t,0);
  assert.equal(bridgeCollision(empty,empty,.75),null);
  const [p,q]=across(suspension,0,-1.1);
  assert.equal(bridgeCollision(p,q,0),null);
  assert.ok(bridgeCollision(p,q,.75));
  const b=bridgeCollision(p,q,.75),rev=bridgeCollision(q,p,.75);
  assert.ok(b.nx*rev.nx+b.ny*rev.ny+b.nd*rev.nd<-.8);
});
