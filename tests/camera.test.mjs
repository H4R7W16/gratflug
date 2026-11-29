import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import {COURSES, createFlight} from '../docs/flight.mjs';
import {createPilot} from '../docs/pilot.mjs';
import {chaseDistanceLabel,loadSettings,saveSettings,normalizeSettings} from '../docs/settings.mjs';
import {CAMERA_LIMITS, DEFAULT_CAMERA, normalizeCamera, placeChaseCamera, aimDesktopChase} from '../docs/suit-view.mjs';

test('invalid saved settings fall back by axis and valid numbers stay inside the sliders', () => {
  assert.deepEqual(normalizeCamera({distance: null, height: 99, side: -Infinity}),
    {distance: -0.1, height: 3, side: 0});
  assert.deepEqual(normalizeCamera({distance: -12, height: 2, side: -9}),
    {distance: -3, height: 2, side: -1.5});
  assert.deepEqual(normalizeCamera(null), DEFAULT_CAMERA);
  const previous = {distance: 2.8, height: 1.5, side: 0};
  assert.deepEqual(normalizeCamera(previous), previous);
});

test('the chase pose leaves the route visible above the pilot on wide and portrait screens', () => {
  const flight = createFlight(COURSES[0]), offset = new THREE.Vector3();
  placeChaseCamera(offset, flight, 0, DEFAULT_CAMERA);
  assert.deepEqual(offset.toArray(), [0, 0.4, -0.1]);
  for (const aspect of [16 / 9, 9 / 20]) {
    const portraitFov = THREE.MathUtils.radToDeg(2 * Math.atan(0.52 / aspect));
    const camera = new THREE.PerspectiveCamera(Math.max(74, Math.min(110, portraitFov)), aspect, .05, 7500);
    camera.position.copy(offset);
    aimDesktopChase(camera, offset);
    camera.updateMatrixWorld(true);
    const helmet = new THREE.Vector3(0,.19,-.63).project(camera);
    const horizon = new THREE.Vector3(0,0,-200).project(camera);
    const screenY = (1 - helmet.y) / 2;
    assert.ok(screenY > .55 && screenY < .78, 'helmet ' + screenY);
    assert.ok(horizon.y > helmet.y && horizon.y < .8);
    assert.equal(helmet.x, 0);
  }
});

test('both chase eyes see the helmet with a modest downward gaze and clear the horizon', () => {
  const pilot = createPilot(), flight = createFlight(COURSES[0]);
  pilot.update(flight);
  pilot.mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), helmet = new THREE.Vector3(0,.19,-.63);
  for (const settings of [DEFAULT_CAMERA, {...DEFAULT_CAMERA, distance: .2, height: .6}]) {
    const offset = new THREE.Vector3();
    placeChaseCamera(offset, flight, 0, settings);
    for (const eyeX of [-.035,.035]) {
      const eye = offset.clone();
      eye.x += eyeX;
      const towardHelmet = helmet.clone().sub(eye).normalize();
      const down = THREE.MathUtils.radToDeg(Math.asin(-towardHelmet.y));
      assert.ok(down > 15 && down < 29);
      ray.set(eye, towardHelmet);
      const hit = ray.intersectObject(pilot.mesh,true)[0];
      assert.ok(hit && hit.point.z < -.48 && hit.distance > .35, 'helmet clears the rig and both near planes');
      ray.set(eye,new THREE.Vector3(0,0,-1));
      assert.equal(ray.intersectObject(pilot.mesh,true).length,0);
    }
  }
});

test('a close camera extends smoothly past the suspended pilot and wide settings stay put', () => {
  const flight = createFlight(COURSES[0]), view = new THREE.Vector3();
  const close = {...DEFAULT_CAMERA, distance:.6};
  let lastZ = close.distance;
  for (const open of [0,.1,.35,.6,.8,1]) {
    flight.canopy = {open};
    placeChaseCamera(view,flight,0,close);
    assert.ok(view.z >= lastZ && view.z <= 1);
    lastZ = view.z;
  }
  assert.equal(view.z,1);
  placeChaseCamera(view,flight,0,{distance:4, height:2, side:.7},true);
  assert.deepEqual(view.toArray(),[.7,2,4]);
});

test('signed chase position moves along the yaw frame and stays forward-facing through zero under canopy', () => {
  const flight = createFlight(COURSES[0]), view = new THREE.Vector3();
  const camera = new THREE.PerspectiveCamera(74,16 / 9,.05,7500);
  const forward = new THREE.Vector3();
  for (const open of [0,.5,1]) for (const side of [0,.8]) {
    flight.canopy = {open};
    let lastDirection, lastZ;
    for (const distance of [-3,-1,-.2,-.01,0,.01,.2,.6]) {
      const position = {...DEFAULT_CAMERA, side, distance};
      placeChaseCamera(view,flight,-.42,position,true);
      if (distance <= 0) assert.equal(view.z,distance);
      aimDesktopChase(camera,view,open);
      camera.getWorldDirection(forward);
      assert.ok(forward.z < 0, 'always looks down-course');
      if (distance <= -1) assert.ok(forward.z < -.98);
      if ((distance === 0 || distance === .01) && lastDirection) {
        assert.ok(forward.angleTo(lastDirection) < .02, 'no angle step around centre');
        assert.ok(Math.abs(view.z-lastZ) < .03, 'no position step around centre');
      }
      lastDirection = forward.clone();
      lastZ = view.z;
    }
  }
  assert.equal(chaseDistanceLabel(-1), '1,0 m davor');
  assert.equal(chaseDistanceLabel(0), 'Auf Höhe der Figur');
  assert.equal(chaseDistanceLabel(.6), '0,6 m dahinter');
});

function withBrowserStorage(check) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
    setItem:(k,v)=>store.set(k,v), getItem:k=>store.get(k) ?? null,
  }});
  try { check(store); }
  finally {
    if (descriptor) Object.defineProperty(globalThis,'localStorage',descriptor);
    else delete globalThis.localStorage;
  }
}

test('pilot percentages and the signed position round-trip through existing browser settings', () => {
  withBrowserStorage(() => {
    const old = normalizeSettings({view:'chase',distance:2.8});
    assert.equal(old.pilotTransparency,0);
    for (const value of [0,25,50,75,100]) {
      saveSettings(normalizeSettings({distance:-1.3,pilotTransparency:value}));
      assert.equal(loadSettings().distance,-1.3);
      assert.equal(loadSettings().pilotTransparency,value);
    }
    for (const [input,result] of [[-20,0],[32,25],[94,100],[200,100],[null,0],['75',0]]) {
      assert.equal(normalizeSettings({pilotTransparency:input}).pilotTransparency,result);
    }
  });
});

test('an installed browser adopts only the two camera axes once and later keeps personal changes', () => {
  withBrowserStorage(store => {
    const old = {
      ...normalizeSettings(), view:'chase', distance:4.2, height:2.1, side:-.9, pilotTransparency:75,
      mode:'extreme', headDeadzone:5, headPitchTravel:21, headRollTravel:8, sound:false, haptics:false,
    };
    store.set('gratflug.settings.v1',JSON.stringify(old));
    const migrated = {...old,mode:'advanced',distance:-.1,height:.4};
    assert.deepEqual(loadSettings(),migrated);
    assert.deepEqual(JSON.parse(store.get('gratflug.settings.v3')),migrated);
    const personal = {...migrated,distance:-1.8,height:.9};
    saveSettings(personal);
    // An older open tab can still write the legacy format.
    store.set('gratflug.settings.v1',JSON.stringify({...old,height:3}));
    assert.deepEqual(loadSettings(),personal);
  });
});

test('the former Extreme profile migrates to Advanced once and a newly chosen Extreme survives reload',()=>{
  withBrowserStorage(store=>{
    const otherSettings={view:'chase',startVRInChase:true,distance:-2.1,height:1.3,side:.8,pilotTransparency:50,
      headDeadzone:1,headPitchTravel:7,headRollTravel:22,sound:false,haptics:false};
    store.set('gratflug.settings.v1',JSON.stringify({view:'first',mode:'beginner'}));
    store.set('gratflug.settings.v2',JSON.stringify({...otherSettings,mode:'extreme'}));
    const migrated=loadSettings();
    assert.deepEqual(migrated,{...otherSettings,mode:'advanced',smokeEnabled:true});
    saveSettings({...migrated,mode:'extreme'});
    store.set('gratflug.settings.v2',JSON.stringify({view:'first',mode:'beginner'}));
    assert.deepEqual(loadSettings(),{...otherSettings,mode:'extreme',smokeEnabled:true});
    store.set('gratflug.settings.v3','bad json');
    assert.equal(loadSettings().mode,'beginner');
    for(const mode of ['unknown','__proto__',42,[],null])assert.equal(normalizeSettings({mode}).mode,'beginner');
  });
});

test('an empty browser uses the new axes and an older view-only installation keeps its perspective', () => {
  withBrowserStorage(store => {
    const fresh = loadSettings();
    assert.deepEqual([fresh.distance,fresh.height,fresh.side,fresh.view,fresh.startVRInChase],[-.1,.4,0,'first',true]);
    store.clear();
    store.set('gratflug.view','first');
    assert.deepEqual(loadSettings(),{...fresh,view:'first',startVRInChase:false});
  });
});

test('the chase camera pulls ahead of a terrain bank or a rock arch across its boom', () => {
  const arch = {d: 3.3, depth: .3, outline: [{x:-2,y:1},{x:2,y:1},{x:2,y:5},{x:-2,y:5}]};
  const flight = {x: 0, d: 6, y: 1.5, course: {arches: [], terrainHeight: () => 0}};
  const offset = new THREE.Vector3();
  const longCamera = {distance: 6, side: 0, height: .3};
  placeChaseCamera(offset, flight, 0, longCamera);
  assert.equal(offset.z, 6);
  flight.course.arches = [arch];
  placeChaseCamera(offset, flight, 0, longCamera);
  assert.ok(offset.z > 2.30 && offset.z < 2.34);
  flight.course.arches = [];
  flight.course.terrainHeight = (x, d) => d < 4 ? 3 : 0;
  placeChaseCamera(offset, flight, 0, longCamera);
  assert.ok(offset.z > 1.97 && offset.z <= 2);
  assert.ok(offset.y > 0 && offset.y < .3);

  // With a forward offset the camera meets an obstruction before the pilot.
  const forward = {...longCamera, distance: CAMERA_LIMITS.distance.min};
  flight.course.terrainHeight = (x,d) => d > 7 ? 3 : 0;
  placeChaseCamera(offset,flight,0,forward);
  assert.ok(offset.z >= -1 && offset.z < -.96);
  flight.course.terrainHeight = () => 0;
  flight.course.arches = [{...arch, d:8}];
  placeChaseCamera(offset,flight,0,forward);
  assert.ok(offset.z > -1.65 && offset.z < -1.59);
});

test('at steep side and height settings the desktop pilot remains on screen', () => {
  const camera = new THREE.PerspectiveCamera(74, 16 / 9, .05, 7500);
  for (const side of [-1.5, 1.5]) {
    const offset = new THREE.Vector3(side, 3, 1.2);
    camera.position.copy(offset);
    aimDesktopChase(camera, offset);
    camera.updateMatrixWorld(true);
    const p = new THREE.Vector3().project(camera);
    assert.ok(Math.abs(p.x) < .85 && Math.abs(p.y) < .88);
  }
});
