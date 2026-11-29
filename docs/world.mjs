import * as THREE from './vendor/three.module.js';
import {COURSES} from './flight.mjs';
import {discoveriesFor} from './discoveries.mjs';
import {createDiscoverySmoke,freeLineSmokeFor} from './discovery-smoke.mjs';

import {createCourseSky} from './course-sky.mjs';
import {createAlpineLandscape} from './alpine-landscape.mjs';
import {createVolcanoScenery} from './volcano-world.mjs';

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
const color = code => new THREE.Color(code);
const vec = (x,y,z) => new THREE.Vector3(x,y,z);

function sheet() {
  return {position:[], color:[]};
}

function tri(data, a, b, c, tone) {
  for (const p of [a,b,c]) {
    data.position.push(p.x,p.y,p.z);
    data.color.push(tone.r,tone.g,tone.b);
  }
}

function quad(data,a,b,c,d,tone) {
  tri(data,a,b,c,tone);
  tri(data,a,c,d,tone);
}

function geometry(data) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(data.position,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
  g.computeBoundingSphere();
  return g;
}

function painted(data, options={}) {
  return new THREE.Mesh(geometry(data),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,...options}));
}

function torusBand(data,outer,inner,z,from,to,tone,count){
  const p=(r,i)=>vec(Math.cos(i)*r,Math.sin(i)*r,z);
  for(let i=0;i<count;i++){
    const a=from+(to-from)*i/count,b=from+(to-from)*(i+1)/count;
    quad(data,p(outer,a),p(outer,b),p(inner,b),p(inner,a),tone);
  }
}

function gateShape(volcanic){
  const data=sheet(), rimColor=color(volcanic?'#79f8ed':'#ff6429'), white=color('#fff5d8'), edge=color(volcanic?'#125b65':'#8c472c');
  torusBand(data,1.018,.991,-.006,0,TAU,edge,64);
  for(let i=0;i<16;i++){
    const tone=(i===2||i===5||i===10||i===13)?white:rimColor;
    torusBand(data,1,.959,.003,i*TAU/16,(i+1)*TAU/16,tone,4);
  }
  for(const s of [-1,1]){
    const a=s>0?0:Math.PI;
    torusBand(data,1.084,1.059,.008,a-.26,a+.26,white,8);
    const at=(x,y)=>vec(s*x,y,.009);
    quad(data,at(1.073,.030),at(1.30,.030),at(1.25,-.047),at(1.073,-.047),rimColor);
    quad(data,at(1.13,.029),at(1.16,.029),at(1.135,-.045),at(1.105,-.045),white);
  }
  return geometry(data);
}

function courseMarkers(course) {
  const {gates}=course;
  const volcanic=course.id==='feuerschlund';
  const group=new THREE.Group();
  const stations=gates.map(gate=>[gate,...(gate.alternates ?? [])]);
  const openings=stations.flat();
  const rim=new THREE.InstancedMesh(gateShape(volcanic),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),openings.length);
  const mat=new THREE.Matrix4(),position=vec(0,0,0),rotation=new THREE.Quaternion(),scale=vec(1,1,1);
  for(let i=0;i<openings.length;i++){
    const g=openings[i];position.set(g.x,g.y,-g.d);scale.setScalar(g.radius);
    rotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,-(g.heading || 0));
    rim.setMatrixAt(i,mat.compose(position,rotation,scale));
    rim.setColorAt(i,color('#ffffff'));
  }
  rim.computeBoundingSphere();
  group.add(rim);
  const marks=sheet(),ivory=color('#fff6cc'),red=color(volcanic?'#53e8e9':'#fa5528');
  for(let i=0;i<4;i++){
    const a=Math.PI*.25+i*Math.PI*.5;
    torusBand(marks,1.17,1.145,.04,a-.14,a+.14,ivory,5);
    torusBand(marks,1.16,1.145,.05,a-.15,a-.1,red,2);
  }
  const firstFocus=painted(marks);
  const focusMarkers=Array.from({length:Math.max(...stations.map(options=>options.length))},(_,i)=>i===0?firstFocus:firstFocus.clone());
  group.add(...focusMarkers);
  const upcoming=color('#ffffff'),scored=color('#93ca9a'),missed=color('#997a68');
  let previous=-1;
  return {group,update(f){
    const k=clamp(f.passed??0,0,gates.length);
    if(previous!==k){
      let index=0;
      for(let i=0;i<stations.length;i++){
        const tone=i<k?(f.gateResults?.[i]?scored:missed):upcoming;
        for(const opening of stations[i])rim.setColorAt(index++,tone);
      }
      rim.instanceColor.needsUpdate=true;
      for(const [i,focus] of focusMarkers.entries()){
        const g=stations[k]?.[i];
        focus.visible=Boolean(g);
        if(g){focus.position.set(g.x,g.y,-g.d+.06);focus.scale.setScalar(g.radius);focus.rotation.y=-(g.heading || 0);}
      }
      previous=k;
    }
  }};
}

function finish(course) {
  if (course.glideRoute) {
    const {x,y,d,heading,radius}=course.glideRoute.finish;
    const data=sheet(), light=color('#fff6d9'), dark=color('#203a48');
    for(let i=0;i<24;i++){
      const a=i*TAU/24,b=(i+1)*TAU/24;
      torusBand(data,1.12,1.06,0,a,b,i%2?light:dark,3);
      torusBand(data,1.06,1,0,a,b,i%2?dark:light,3);
    }
    const ring=painted(data);
    ring.position.set(x,y,-d);ring.rotation.y=-heading;ring.scale.setScalar(radius);
    return ring;
  }
  const d=course.length;
  const data=sheet(),x=course.routeCenter(d),y=course.routeAltitude(d),z=-d;
  const cream=color('#fff4d7'), navy=color('#24485a'), coral=color(course.id==='feuerschlund'?'#66e9db':'#ef6b3d');
  const w=course.finishSize?.width ?? 27, h=course.finishSize?.height ?? 18;
  const post=Math.min(1,w/24), band=Math.min(2.25,h/8);
  for(const sign of [-1,1]){
    const px=x+sign*w;
    const ground=course.geo && !course.finishSize ? y-13 : course.terrainHeight(px,d);
    for(let top=y+h;top>ground;top-=4.2){
      const foot=Math.max(ground,top-4.2), ink=Math.floor((y+h-top)/4.2+.1)%2?cream:coral;
      quad(data,vec(px-post,top,z),vec(px+post,top,z),vec(px+post,foot,z),vec(px-post,foot,z),ink);
    }
  }
  for(let i=0;i<18;i++)for(let j=0;j<2;j++){
    const left=x-w+i*w/9,top=y+h-j*band;
    quad(data,vec(left,top,z),vec(left+w/9,top,z),vec(left+w/9,top-band,z),vec(left,top-band,z),(i+j)%2?navy:cream);
  }
  return painted(data);
}

function landingMarker(course) {
  const point=course.glideRoute?.landing;
  if (!point) return null;
  const etretat=course.id==='etretat';
  const data=sheet(),mint=color(etretat?'#dbffc3':'#c4f3d4'),edge=color(etretat?'#173c45':'#325d5b');
  const stroke=etretat?1.65:.9, rim=etretat?.58:.28;
  const vertex=(r,angle)=>{
    const x=point.x+r*Math.cos(angle),d=point.d+r*Math.sin(angle);
    return vec(x,course.terrainHeight(x,d)+.2,-d);
  };
  for(let i=0;i<48;i++){
    if(i%6===5) continue;
    const a=TAU*i/48,b=TAU*(i+1)/48,r=point.radius;
    const inner=r-stroke;
    quad(data,vertex(r,a),vertex(r,b),vertex(inner,b),vertex(inner,a),mint);
    quad(data,vertex(r+rim,a),vertex(r+rim,b),vertex(r,b),vertex(r,a),edge);
    if(etretat)quad(data,vertex(inner,a),vertex(inner,b),vertex(inner-rim,b),vertex(inner-rim,a),edge);
  }
  const ring=painted(data);
  ring.name='Landefeld · Landeorientierung';
  ring.visible=false;
  return ring;
}

function createAlpineScenery(scene) {
  const landscape=createAlpineLandscape();
  const canopy=createCourseSky(scene,'silbergrat');
  landscape.root.add(canopy);
  return {root:landscape.root,update(f,time){
    canopy.position.set(f.x,f.y,-f.d);
    landscape.update(time);
  }};
}

export function createWorld(scene,course=COURSES[0],createScenery) {
  const factory=createScenery || (course.id==='feuerschlund' ? createVolcanoScenery : createAlpineScenery);
  const scenery=factory(scene,course);
  const discoveries=discoveriesFor(course.id),branch=freeLineSmokeFor(course.id);
  const sites=branch?[...discoveries,branch]:discoveries;
  let smoke;
  let route=course, markers=courseMarkers(course);
  const createLanding=scenery.createLandingMarker ?? landingMarker;
  let finishGate=finish(course), landing=createLanding(course);
  scenery.root.name='Landschaft · '+course.name;
  scenery.root.add(markers.group,finishGate);
  if(landing)scenery.root.add(landing);
  scene.add(scenery.root);
  markers.update({passed:0});
  return {
    setGateRoute(next) {
      if (next===route) return;
      if (next.glideRoute!==route.glideRoute) {
        finishGate.removeFromParent();
        disposeMeshes(finishGate);
        finishGate=finish(next);
        scenery.root.add(finishGate);
        if(landing){landing.removeFromParent();disposeMeshes(landing);}
        landing=createLanding(next);
        if(landing)scenery.root.add(landing);
      }
      route=next;
      const previous=markers.group;
      markers=courseMarkers(next);
      previous.removeFromParent();
      disposeMeshes(previous);
      scenery.root.add(markers.group);
    },
    update(f,time,smokeEnabled=false,observer=f) {
      scenery.update(observer,time);
      if(!smoke && sites.length && smokeEnabled && f.activity==='free' && f.phase==='flying' && !f.sceneryPreview) {
        smoke=createDiscoverySmoke(course,sites);
        scenery.root.add(smoke.root);
      }
      smoke?.update(f,smokeEnabled,observer);
      const show=f.activity!=='free' && !f.sceneryPreview;
      markers.group.visible=finishGate.visible=show;
      if(landing)landing.visible=!f.sceneryPreview && f.phase==='canopy' && (show || route.glideRoute?.landing?.freeFlight);
      if (show) markers.update(f);
    },
    dispose() {
      scenery.root.removeFromParent();
      disposeMeshes(scenery.root);
    }
  };
}

function disposeMeshes(root) {
  const resources=new Set();
  root.traverse(object=>{
    if(object.isInstancedMesh) object.dispose();
    if(object.geometry) resources.add(object.geometry);
    if(object.material){
      for(const material of [].concat(object.material)){
        resources.add(material);
        if(material.map) resources.add(material.map);
      }
    }
  });
  for(const resource of resources) resource.dispose();
}
