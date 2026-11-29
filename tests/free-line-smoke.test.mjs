import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene} from '../docs/vendor/three.module.js';
import {createWorld} from '../docs/world.mjs';
import {viamalaCourse} from '../docs/viamala-course.mjs';
import {muerrenCourse} from '../docs/muerren-course.mjs';

// Selected flight positions from the unassisted 72 Hz replay. x, d, y are in metres.
// The first four positions precede the branch and are common to both approaches.
const cases=[
  {course:muerrenCourse,id:'suedtraverse',label:'Abzweig · Wandschnitt',open:'hoch',
    approach:[[842.1,415.7,1389.7],[889.2,465.6,1362.9],[916.6,504.7,1342.3],[934,534.7,1324.9]],
    paths:[
      [[943.4,553.6],[958.2,586.8],[973.1,620.7],[988,654.7],[1003.7,687.8],[1021.8,718.6]],
      [[943.4,553.6],[958.4,586.7],[974.3,620.3],[991,653.6],[1008.6,686],[1027.4,716.6]],
    ]},
  {course:viamalaCourse,id:'ostwand',label:'Abzweig · Ostwand',open:'passage',
    approach:[[94,145,1093.5],[72.4,171.7,1081.3],[43,199.7,1067],[25.3,215,1059]],
    paths:[
      [[1.9,238.5],[-11.5,256.6],[-21.8,275.8],[-29,295.8],[-34.2,324.7],[-36,345.1]],
      [[1.9,238.5],[-11.5,256.6],[-21.9,275.8],[-29.4,295.8],[-35.4,325.1],[-37.1,345.8]],
    ]},
];

function horizontalDistance(x,d,[ax,ad],[bx,bd]){
  const dx=bx-ax,dd=bd-ad;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(d-ad)*dd)/(dx*dx+dd*dd)));
  return Math.hypot(x-ax-t*dx,d-ad-t*dd);
}

for(const {course,id,label,open,approach,paths} of cases){
  test(course.id+' shows only its terrain-anchored branch plume on the named free line',()=>{
    const scene=new Scene();
    let terrainObserver;
    const world=createWorld(scene,course,()=>({root:new Group(),update(observer){terrainObserver=observer;}}));
    const [x,d,y]=approach[0];
    const f={activity:'free',phase:'flying',x,d,y,elapsed:2,exitId:id};
    world.update(f,0,true);
    const smoke=scene.getObjectByName('Rauchzeichen im Freiflug');
    const anchor=smoke?.getObjectByName(label);
    assert.ok(anchor,'the named free line has its own branch smoke');
    assert.deepEqual(smoke.children.filter(p=>p.visible),[anchor]);
    assert.equal(scene.children[0].children[0].visible,false,'gate rings hidden on a free line');
    const sourceX=anchor.position.x,sourceD=-anchor.position.z,ground=anchor.position.y;
    assert.equal(ground,course.terrainHeight(sourceX,sourceD));
    const mesh=anchor.getObjectByName('Farbige Rauchfahne');
    assert.ok(mesh.scale.x>=.45&&mesh.scale.x<=.58);
    assert.ok(mesh.material.uniforms.uOpacity.value<.8);
    assert.ok(mesh.material.depthTest&&!mesh.material.depthWrite);
    const observer={x:f.x+6,y:f.y+4,d:f.d-10};
    world.update(f,0,true,observer);
    assert.equal(terrainObserver,observer);
    const eye=mesh.material.uniforms.uObserver.value;
    assert.ok(Math.abs(eye.x*mesh.scale.x-(observer.x-anchor.position.x))<1e-7);
    assert.ok(anchor.visible,'the pilot still controls which branch is active');
    world.update(f,0,true);
    assert.equal(terrainObserver,f);
    const wind=mesh.material.uniforms.uWind.value;
    // The shader's entire billboard, meander and wind, tested on both line segments.
    const maxDrift=24*mesh.scale.x,halfWidth=8*mesh.scale.x;
    for(const tail of paths){
      const path=[...approach,...tail];
      for(let i=1;i<path.length;i++)for(let k=0;k<=12;k++){
        const drift=k/12*maxDrift;
        const separation=horizontalDistance(sourceX+wind.x*drift,sourceD-wind.y*drift,path[i-1],path[i]);
        assert.ok(separation-halfWidth>20,'smoke envelope encroaches on the flight path');
      }
    }
    // Core at four metres stays in front-right view before the decision point.
    for(let i=0;i<3;i++){
      const [ax,ad,ay]=approach[i],[bx,bd]=approach[i+1];
      const view=Math.atan2(bx-ax,bd-ad),toward=Math.atan2(sourceX-ax,sourceD-ad);
      const angle=Math.atan2(Math.sin(toward-view),Math.cos(toward-view));
      assert.ok(angle>-.12&&angle<Math.PI/3);
      const steps=Math.ceil(Math.hypot(sourceX-ax,sourceD-ad));
      for(let j=0;j<=steps;j++){
        const t=j/steps;
        assert.ok(ay+(ground+4-ay)*t>course.terrainHeight(ax+(sourceX-ax)*t,ad+(sourceD-ad)*t)+.5,'terrain conceals the approaching plume');
      }
    }
    const original=anchor.position.clone();
    f.x+=20;f.phase='paused';world.update(f,1,true);
    assert.ok(original.equals(anchor.position)&&anchor.visible);
    world.update(f,1,false);assert.equal(smoke.visible,false);
    f.exitId=open;f.phase='flying';world.update(f,2,true);
    assert.ok(smoke.visible&&!anchor.visible&&smoke.children.some(p=>p.visible));
    f.exitId=id;f.sceneryPreview=true;world.update(f,3,true);assert.equal(smoke.visible,false);
    f.sceneryPreview=false;f.activity='gates';world.update(f,4,true);assert.equal(smoke.visible,false);
    f.activity='free';f.phase='canopy';world.update(f,5,true);assert.ok(smoke.visible&&anchor.visible);
    if(id==='ostwand'){
      f.exitId='westrinne';world.update(f,0,true);
      assert.ok(smoke.children.every(source=>!source.visible),'the Westrinne has no marked branch');
      f.exitId='ostwand';world.update(f,0,true);
      assert.deepEqual(smoke.children.filter(source=>source.visible),[anchor]);
    }
    world.dispose();assert.equal(scene.children.length,0);
  });
}
