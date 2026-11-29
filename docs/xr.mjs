import {t as locText} from './i18n.mjs';
import * as THREE from './vendor/three.module.js';

import {targetLabel} from './course-guide.mjs';
import {createBodyFrame,createDisplayAnchor,createMenuAnchor,createHeadControl} from './xr-reference.mjs';
import {mixSteering} from './steering-mix.mjs';
import {createHeadCalibration} from './head-calibration.mjs';
import {drawMeters,drawReplayMeters,HUD_LAYOUT} from './xr-instruments.mjs';
export {drawMeters};
import {createFlightBoard} from './xr-board.mjs';
import {createStickGesture} from './stick-gesture.mjs';
import {pulseController} from './feedback.mjs';
import {createWingControl,calibrateWings,validWingRest,calibrateWingSpan,sampleWings} from './wing-control.mjs';

function panel(width, height, pixelsWide, pixelsHigh) {
  const canvas = document.createElement('canvas');
  canvas.width = pixelsWide;
  canvas.height = pixelsHigh;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.renderOrder = 101;
  mesh.frustumCulled = false;
  return { mesh, texture, ctx: canvas.getContext('2d') };
}

function clean(group) {
  const resources = new Set();
  group.traverse(o => {
    if (o.geometry) resources.add(o.geometry);
    if (o.material) {
      resources.add(o.material);
      if (o.material.map) resources.add(o.material.map);
    }
  });
  resources.forEach(r => r.dispose());
  group.removeFromParent();
}

function neutralAxis(value, dead) {
  const magnitude = Math.abs(value);
  return magnitude <= dead ? 0 : Math.sign(value) * Math.min(1, (magnitude - dead) / (1 - dead));
}

export function createXR({ renderer, viewMount, camera, flight, start, pause, deploy, finishCanopy, onExit, onStopHaptics, onNotice, switchView, cycleCourse, selectCourseById, isChaseView, getSettings, setSetting, resetCamera, returnToStart, setActivity, setExit, setRoute, setHeightAssist, prepareDiscovery, loadingCourse, impactLocked, canReplay=()=>false, startReplay, toggleReplayPause, endReplay, replayState=()=>null, adjustReplayOrbit, selectReplayPassage, referenceSpaceType = 'local-floor' }) {
  const f = () => typeof flight === 'function' ? flight() : flight;
  let wings = createWingControl(), armFrame = createBodyFrame();
  // The rehearsal has its own arm reference until an explicit measurement is saved.
  let trialWings=createWingControl(), trialFrame=createBodyFrame();
  const trialSources=[null,null];
  let probing=false, measuredSpan=false, trialStage='', previewClock=0, previewKey='';
  const neutralWings = { leftOpen:0, rightOpen:0, leftRise:0, rightRise:0, leftSweep:0, rightSweep:0, leftArmAngle:undefined, rightArmAngle:undefined, leftArmDepth:undefined, rightArmDepth:undefined, wingArea:undefined };
  const output = { turn: 0, pitch: 0, smokeMask: 0, wingDriven: false, ...neutralWings };
  const sticks = createStickGesture();
  const triggers = new Set(), grips = new Set(), smokeTriggers = new Set();
  let smokeTaps=0;
  const hudAnchor=createDisplayAnchor(), menuAnchor=createMenuAnchor(), head=createHeadControl();
  const preview={...output,armTurn:0,assist:0,headPitch:0,headRoll:0,pitchDeg:0,rollDeg:0};
  const headCalibration=createHeadCalibration(head,getSettings,setSetting);
  let pairedFlight=false, missingTime=0;
  const calibratedSources=[null,null];
  const airborne = state => state.phase === 'flying' || state.phase === 'canopy';
  let viewHeld=0,secondaryHeld=0,syncButtons=true;
  const board = createFlightBoard(getSettings,setSetting,resetCamera,returnToStart,{setActivity,setExit,setRoute,setHeightAssist,calibrateHead,prepareDiscovery,selectCourseById,canReplay});
  function pulse(strength,duration,side=0) {
    if (!session || (strength>0 && (!live || !visible || replayState()))) return;
    const stereo=connectedMask===3;
    for (const source of session.inputSources) {
      const hand = source.handedness==='left' ? -1 : source.handedness==='right' ? 1 : 0;
      const factor = stereo && hand*side < -.12 ? .30 : 1;
      if(hand) pulseController(source.gamepad, strength*factor, duration);
    }
  }
  const headRaw = new THREE.Vector3();
  const viewRotation = new THREE.Quaternion(), viewEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let session = null, pending = false, live = false, saved, visual, tracking, displays, menuMount, arms, help, meters, reference;
  let headOrigin = true, calibrated = false, twoHands = false, mask = 0, connectedMask = 0;
  let visible = false, phaseKey = '', hudClock = 0;
  const clearInput = () => {
    output.turn = output.pitch = output.smokeMask = 0;
    smokeTriggers.clear();
    smokeTaps=0;
    head.clear();
    output.wingDriven = false;
    Object.assign(output, neutralWings);
  };
  function safePause() {
    onStopHaptics?.();
    clearInput();
    const playback=replayState();
    if(playback){if(!playback.paused)toggleReplayPause?.();}
    else if (airborne(f())) pause();
  }
  function centerView() {
    const yaw=viewEuler.setFromQuaternion(viewRotation,'YXZ').y;
    tracking.rotation.set(0,-yaw,0);
    tracking.position.copy(headRaw).applyQuaternion(tracking.quaternion).negate();
    tracking.updateMatrix();
    hudAnchor.reset();
    menuAnchor.reset();
    headOrigin=false;
  }
  function bodyPositions(frame) {
    frame.positions(headRaw,arms[0].raw,arms[1].raw,arms[0].bodyPosition,arms[1].bodyPosition);
  }
  function captureWings(control,frame) {
    frame.capture(headRaw,viewRotation,arms[0].raw,arms[1].raw);
    bodyPositions(frame);
    return calibrateWings(control,arms[0].bodyPosition,arms[1].bodyPosition);
  }
  function captureTrialArms(){
    captureWings(trialWings,trialFrame);
    for(let i=0;i<2;i++)trialSources[i]=arms[i].source;
  }
  function sameTrialHands(){
    return trialSources.every((source,i)=>source && source===arms[i].source);
  }
  function commitArmSpan(){
    [wings,trialWings]=[trialWings,wings];
    [armFrame,trialFrame]=[trialFrame,armFrame];
    for(let i=0;i<2;i++)calibratedSources[i]=trialSources[i];
    calibrated=measuredSpan=true;
    trialStage='';
    trialSources.fill(null);
  }
  function calibrateHead(action) {
    if (!visible || !mask) return locText("Halte die Controller kurz sichtbar und bestätige erneut.");
    if(action==='arm-span-skip'){
      if(connectedMask===3)return locText("Halte beide Controller kurz sichtbar und bestätige erneut.");
      trialStage='';trialSources.fill(null);
      return true;
    }
    if(action==='head-measure-start'){
      trialStage='';
      if(connectedMask===3 && mask!==3)return locText("Beide Controller müssen sichtbar sein. Halte sie locker neben der Hüfte.");
      if(mask===3){
        captureTrialArms();
        if(!validWingRest(arms[0].bodyPosition,arms[1].bodyPosition))
          return locText("Lass beide Arme locker hängen. Halte die Hände neben der Hüfte und bestätige erneut.");
        trialStage='rest';
      }
    }
    if(action==='arm-span' || (trialStage && action==='head-roll-range')){
      if(connectedMask!==3 || !sameTrialHands()){
        trialStage='';trialSources.fill(null);headCalibration.reset();
        return 'restart-neutral';
      }
      if(mask!==3)return locText("Beide Controller müssen sichtbar sein. Halte sie leicht vor der Schulterlinie.");
    }
    if(action==='arm-span'){
      if(trialStage!=='rest')return 'restart-neutral';
      bodyPositions(trialFrame);
      if(!calibrateWingSpan(trialWings,arms[0].bodyPosition,arms[1].bodyPosition))
        return locText("Breite beide Arme seitlich bis etwa auf Schulterhöhe aus und bestätige erneut.");
      trialStage='span';
      return true;
    }
    const result=headCalibration.record(action,viewRotation);
    if(result===true && action==='head-roll-range' && trialStage==='span')commitArmSpan();
    return result;
  }
  function endPreview() {
    probing=false;
    trialStage='';
    trialSources.fill(null);
    headCalibration.reset();
    previewClock=0;previewKey='';
  }
  function previewControls(pose,stickTurn,stickPitch,dt) {
    if(twoHands && (trialStage || !pose)){
      if(!trialStage && !sameTrialHands())captureTrialArms();
      if(sameTrialHands()){
        bodyPositions(trialFrame);
        pose=sampleWings(trialWings,arms[0].bodyPosition,arms[1].bodyPosition,dt);
      }
    }
    const angles=headCalibration.preview(viewRotation,dt);
    Object.assign(preview,pose || neutralWings);
    preview.wingDriven=Boolean(pose);
    preview.headPitchDegrees=output.headPitchDegrees;
    preview.headRollDegrees=output.headRollDegrees;
    preview.pitchDeg=angles.pitchDegrees;preview.rollDeg=angles.rollDegrees;
    preview.headPitch=angles.pitch;preview.headRoll=angles.turn;
    preview.reference=angles.reference;
    preview.armTurn=pose?.turn || 0;
    preview.stickTurn=stickTurn;preview.stickPitch=stickPitch;
    mixSteering(preview.armTurn,angles,stickTurn,stickPitch,preview);
    preview.assist=preview.headAssist;
    probing=true;
  }
  function calibrateHands() {
    if(mask!==3)return false;
    calibrated=captureWings(wings,armFrame);
    for(let i=0;i<2;i++)calibratedSources[i]=arms[i].source;
    measuredSpan=false;
    missingTime=0;clearInput();phaseKey='';
    return calibrated;
  }
  function launchOrResume() {
    const fresh=f().phase!=='paused';
    // A head pose measured while looking at the helmet already has a visual
    // reference. Keep its camera origin when starting or calibrating the arms.
    if(!head.ready){
      centerView();
      head.capture(viewRotation);
    }
    if(mask===3 && (!calibrated || (fresh && !measuredSpan)))calibrateHands();
    if(mask!==3 && fresh)calibrated=false;
    pairedFlight=mask===3 && calibrated;
    missingTime=0;
    start();
  }
  function releaseTrigger(event) {
    triggers.delete(event.inputSource);
    smokeTriggers.delete(event.inputSource);
  }
  function trigger(event) {
    const source=event.inputSource;
    const alreadyDown=triggers.size>0;
    triggers.add(source);
    if(!live || !visible || session.visibilityState?.startsWith('visible-blurred') || session.visibilityState==='hidden')return;
    if(replayState()){
      if(!alreadyDown)toggleReplayPause?.();
      return;
    }
    if(!mask || impactLocked() || loadingCourse())return;
    board.context(f().phase,f().course.id);
    if(airborne(f()) && !board.active){
      const bit=source.handedness==='left'?1:source.handedness==='right'?2:0;
      if(bit && source.gripSpace && !source.hand && !smokeTriggers.has(source)){
        smokeTriggers.add(source);
        smokeTaps|=bit;
      }
      return;
    }
    if(alreadyDown)return;
    const wasPreviewing=board.previewingHead;
    const action=board.choose();
    if(!wasPreviewing && board.previewingHead)menuAnchor.reset();
    if(action==='replay'){
      clearInput();sticks.reset();onStopHaptics?.();
      startReplay?.();
    }
    else if(action==='next')cycleCourse(1);
    else if(action==='start')launchOrResume();
  }
  function releaseGrip(event){grips.delete(event.inputSource);}
  function squeeze(event) {
    const held=grips.size>0;
    grips.add(event.inputSource);
    if(held || !live || !visible)return;
    if(replayState()){endReplay?.();return;}
    if(!mask || impactLocked() || loadingCourse())return;
    if(board.active){board.back();return;}
    if(airborne(f()))safePause();
    else if(f().phase==='paused')launchOrResume();
  }
  function visibility() {
    if (session && session.visibilityState !== 'visible') {
      visible = false;
      menuAnchor.reset();
      sticks.reset();syncButtons=true;
      safePause();
    }
  }
  function resetReference() {
    sticks.reset();syncButtons=true;
    headOrigin = true;
    const restartGuide=board.onboarding;
    board.close();
    if(restartGuide)board.beginOnboarding();
    calibrated = false;
    pairedFlight=false;
    head.reset();
    endPreview();
    measuredSpan=false;
    safePause();
  }
  function done() {
    if (!session) return;
    const closing = session;
    live = false;
    if(replayState())endReplay?.();
    safePause();
    closing.removeEventListener('selectstart', trigger);
    closing.removeEventListener('selectend', releaseTrigger);
    closing.removeEventListener('squeezestart', squeeze);
    closing.removeEventListener('squeezeend',releaseGrip);
    closing.removeEventListener('visibilitychange', visibility);
    if (reference) reference.removeEventListener('reset', resetReference);
    if (saved) {
      if (saved.parent) saved.parent.add(camera);
      else camera.removeFromParent();
      camera.position.copy(saved.position);
      camera.quaternion.copy(saved.rotation);
      camera.scale.copy(saved.scale);
      camera.near = saved.near;
      camera.far = saved.far;
      camera.fov = saved.fov;
      camera.aspect = saved.aspect;
      camera.projectionMatrix.copy(saved.projection);
      camera.projectionMatrixInverse.copy(saved.inverse);
      camera.updateMatrixWorld(true);
      renderer.xr.setReferenceSpaceType(referenceSpaceType);
      if (saved.reference) renderer.xr.setReferenceSpace(saved.reference);
      renderer.xr.enabled = saved.enabled;
    }
    if (visual) clean(visual);
    session = saved = visual = tracking = displays = menuMount = arms = help = meters = reference = null;
    pending = calibrated = visible = twoHands = false;
    headOrigin = true;
    head.reset();
    endPreview();
    measuredSpan=false;
    sticks.reset();
    triggers.clear();smokeTriggers.clear();smokeTaps=0;grips.clear();pairedFlight=false;missingTime=0;calibratedSources.fill(null);hudAnchor.reset();menuAnchor.reset();
    viewHeld=secondaryHeld=0;syncButtons=true;
    board.close();
    mask = 0;
    phaseKey = '';
    hudClock = 0;
    onExit?.();
  }

  async function enter() {
    if (pending || session) return;
    if (!navigator.xr) throw new Error(locText("WebXR benötigt den Quest-Browser und eine sichere Verbindung."));
    pending = true;
    try {
      // Request directly in the button gesture; setup can then continue asynchronously.
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      session.addEventListener('end', () => queueMicrotask(done), { once: true });
      safePause();
      saved = {
        parent: camera.parent, position: camera.position.clone(), rotation: camera.quaternion.clone(), scale: camera.scale.clone(),
        projection: camera.projectionMatrix.clone(), inverse: camera.projectionMatrixInverse.clone(),
        near: camera.near, far: camera.far, fov: camera.fov, aspect: camera.aspect,
        enabled: renderer.xr.enabled, reference: renderer.xr.getReferenceSpace(),
      };
      visual = new THREE.Group();
      visual.name = 'XR-Flugaustrüstung';
      viewMount.add(visual);
      tracking = new THREE.Group();
      visual.add(tracking);
      tracking.add(camera);
      camera.position.set(0, 0, 0);
      camera.quaternion.identity();
      camera.scale.set(1, 1, 1);
      displays=new THREE.Group();displays.name='XR-Cockpit';
      menuMount=new THREE.Group();menuMount.name='XR-Menüanker';
      tracking.add(displays,menuMount);
      arms = [0,1].map(()=>({source:null,raw:new THREE.Vector3(),bodyPosition:new THREE.Vector3()}));
      help = panel(1.60, 1.0133, 1080, 684);
      help.mesh.name = 'XR-Fluganleitung';
      help.mesh.position.set(0,0,-1.58);
      const hud=HUD_LAYOUT;
      meters = panel(hud.width,hud.height,hud.pixelsWide,hud.pixelsHigh);
      meters.mesh.name = 'XR-Fluginstrumente';
      meters.mesh.position.set(hud.x,hud.y,hud.z);
      meters.mesh.rotation.x=hud.tilt;
      meters.mesh.visible = false;
      menuMount.add(help.mesh);
      displays.add(meters.mesh);
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local');
      await renderer.xr.setSession(session);
      if (!session) return;
      reference = renderer.xr.getReferenceSpace();
      reference.addEventListener('reset', resetReference);
      session.addEventListener('selectstart', trigger);
      session.addEventListener('selectend', releaseTrigger);
      session.addEventListener('squeezestart', squeeze);
      session.addEventListener('squeezeend',releaseGrip);
      session.addEventListener('visibilitychange', visibility);
      board.context(f().phase,f().course.id);
      if(getSettings().startVRInChase)setSetting('view','chase');
      if(replayState())board.close();
      else board.beginOnboarding();
      live = true;
      pending = false;
      if(!replayState())onNotice?.(locText("Bequem hinsetzen und die Arme locker hängen lassen. Der Trigger bestätigt die Haltung."));
    } catch (error) {
      if (session) {
        await session.end().catch(() => {});
        done();
      }
      pending = false;
      throw error;
    }
  }

  function sample(dt = 0) {
    output.smokeMask=0;
    if (!live) { clearInput(); return output; }
    const frame = renderer.xr.getFrame();
    const viewer = frame?.getViewerPose(reference);
    visible = Boolean(viewer) && (!session.visibilityState || session.visibilityState === 'visible');
    if (!visible) {
      menuAnchor.reset();
      sticks.reset();syncButtons=true;
      mask = 0;
      twoHands = false;
      safePause();
      return output;
    }
    for (const source of triggers) {
      if (!Array.from(session.inputSources).includes(source) || source.gamepad?.buttons[0]?.pressed === false){
        triggers.delete(source);
        smokeTriggers.delete(source);
      }
    }
    const position = viewer.transform.position, orientation = viewer.transform.orientation;
    headRaw.set(position.x, position.y, position.z);
    viewRotation.set(orientation.x,orientation.y,orientation.z,orientation.w);
    // The YXZ decomposition removes heading. Keep the last observable roll
    // at the vertical pole, where yaw and roll are indistinguishable.
    viewEuler.setFromQuaternion(viewRotation,'YXZ');
    output.headPitchDegrees=THREE.MathUtils.radToDeg(viewEuler.x);
    if(Math.cos(viewEuler.x)>.001)output.headRollDegrees=-THREE.MathUtils.radToDeg(viewEuler.z);
    else output.headRollDegrees??=0;
    if(headOrigin)centerView();
    hudAnchor.update(displays,headRaw,viewRotation,dt);
    for(const source of grips){
      if(!Array.from(session.inputSources).includes(source) || source.gamepad?.buttons[1]?.pressed===false)grips.delete(source);
    }
    const playback=replayState();
    const orbit=playback?.view==='orbit';
    let leftX=0,leftY=0,rightX=0,rightY=0;
    let viewButtons=0,secondaryButtons=0,smokeMask=smokeTaps;
    smokeTaps=0;
    let stickTurn = 0, stickPitch = 0;
    let pressedSticks = 0;
    mask = connectedMask = 0;
    for (const source of session.inputSources) {
      const index = source.handedness === 'left' ? 0 : source.handedness === 'right' ? 1 : -1;
      if (index < 0 || !source.gripSpace || source.hand) continue;
      const arm=arms[index];
      connectedMask |= 1 << index;
      if(calibrated && calibratedSources[index]!==source){
        calibrated=false;
        if(pairedFlight && airborne(f()))safePause();
      }
      arm.source=source;
      // xr-standard maps A (right) and X (left) to the first face button.
      if(source.gamepad?.buttons[4]?.pressed)viewButtons|=1<<index;
      if(source.gamepad?.buttons[5]?.pressed)secondaryButtons|=1<<index;
      if (source.gamepad?.buttons[3]?.pressed) pressedSticks |= 1 << index;
      const axes=source.gamepad?.axes;
      const slot=axes?.length>=4?2:0;
      const x=neutralAxis(axes?.[slot]||0,.15),y=neutralAxis(axes?.[slot+1]||0,.15);
      if(orbit){
        if(index===0){leftX=x;leftY=y;}else{rightX=x;rightY=y;}
      }
      const pose = frame.getPose(source.gripSpace, reference);
      if (!pose || pose.emulatedPosition) continue;
      const p=pose.transform.position;
      arm.raw.set(p.x,p.y,p.z);
      mask |= 1 << index;
      if(smokeTriggers.has(source))smokeMask|=1<<index;
      if (Math.abs(x) > Math.abs(stickTurn)) stickTurn = x;
      if (Math.abs(y) > Math.abs(stickPitch)) stickPitch = y;
    }
    if(playback){
      // The recorded state drives the pilot. Only the observer uses these controls.
      const viewPress=syncButtons?0:viewButtons & ~viewHeld & connectedMask;
      const passagePress=syncButtons?0:secondaryButtons & ~secondaryHeld & connectedMask;
      viewHeld=viewButtons;secondaryHeld=secondaryButtons;syncButtons=false;
      if(viewPress)switchView();
      else if(passagePress && (playback.view==='curve'||playback.view==='gravel'))selectReplayPassage?.();
      else if(orbit && connectedMask){
        const pair=connectedMask===3;
        const x=connectedMask===2?rightX:leftX;
        const y=connectedMask===2?rightY:leftY;
        const zoomWithSingle=!pair && Boolean(pressedSticks & connectedMask);
        const lift=zoomWithSingle?0:-y;
        const zoom=pair?rightY:zoomWithSingle?y:0;
        if(x||lift||zoom)adjustReplayOrbit?.(x*1.2*dt,lift*.85*dt,zoom*8*dt);
      }
      sticks.reset();clearInput();
      return output;
    }
    board.context(f().phase,f().course.id);
    const gestureHands=board.guiding ? connectedMask : mask;
    if (gestureHands && !impactLocked() && !loadingCourse()) {
      const gesture = sticks.sample(pressedSticks & gestureHands, gestureHands, board.guiding ? 'guide' : board.active ? 'settings' : f().phase);
      if (gesture === 'interrupt') {
        board.interruptGuide();
        endPreview();
        menuAnchor.reset();
      }
      if (gesture === 'deploy') deploy();
      if (gesture === 'menu') {
        if (airborne(f())) safePause();
        if(!board.active)menuAnchor.reset();
        board.toggle();
      }
    } else {
      sticks.reset();
    }
    if(mask && !impactLocked() && !loadingCourse() && (board.active || !airborne(f())))board.move(stickTurn,stickPitch);
    const viewPress=syncButtons?0:viewButtons & ~viewHeld & mask;
    const secondaryPress=syncButtons?0:secondaryButtons & ~secondaryHeld & mask;
    viewHeld=viewButtons;secondaryHeld=secondaryButtons;syncButtons=false;
    if(viewPress && (!board.active || board.guiding) && !impactLocked())switchView();
    if(secondaryPress && secondaryPress!==3 && !board.active && !loadingCourse() && !impactLocked()){
      if(['ready','finished','crashed'].includes(f().phase))cycleCourse(secondaryPress===2?1:-1);
      else if(f().phase==='flying' && !pairedFlight && mask!==3)deploy();
      else if(f().phase==='canopy' && f().canopy.open>=1)finishCanopy();
    }
    if(probing && !board.previewingHead)endPreview();
    twoHands=mask===3;
    if(airborne(f()) && pairedFlight && !twoHands){
      missingTime+=Math.max(0,dt);
      if(missingTime>.22)safePause();
      return output;
    }
    missingTime=0;
    if(!mask){safePause();return output;}
    if(twoHands && airborne(f()) && !pairedFlight){
      // Returning grips can use their saved pose. A new pair first needs an
      // intentional calibration. Both cases restore paired tracking protection.
      if(!calibrated){safePause();return output;}
      pairedFlight=true;
    }
    let pose=null;
    if(twoHands && calibrated){
      bodyPositions(armFrame);
      pose=sampleWings(wings,arms[0].bodyPosition,arms[1].bodyPosition,dt);
    }
    Object.assign(output,pose || neutralWings);
    output.wingDriven=Boolean(pose);
    if(!airborne(f())){
      if(board.previewingHead && !impactLocked() && !loadingCourse())previewControls(pose,stickTurn,stickPitch,dt);
      output.turn=output.pitch=0;return output;
    }
    output.smokeMask=smokeMask & mask;
    const command=f().phase==='flying' ? head.sample(viewRotation,dt,getSettings()) : null;
    mixSteering(pose?.turn || 0,command,stickTurn,stickPitch,output);
    if(stickPitch)output.wingArea=undefined;
    return output;
  }

  function sync() {
    if (!live) return;
    const playback=replayState();
    if(playback){
      help.mesh.visible=false;menuAnchor.reset();
      meters.mesh.visible=visible;
      if(visible)drawReplayMeters(meters,playback,connectedMask);
      phaseKey='';
      return;
    }
    const chase = isChaseView();
    const state = f();
    const flying = airborne(state);
    help.mesh.visible = visible && !flying && !impactLocked();
    if(help.mesh.visible)menuAnchor.place(menuMount,headRaw,viewRotation);
    else menuAnchor.reset();
    meters.mesh.visible = flying;
    if (flying) {
      // Update text only as fast as the pilot can read it, while hands render at the headset rate.
      const now = performance.now();
      if (now >= hudClock) {
        hudClock = now + 150;
        const target=state.phase==='canopy'?'':targetLabel(state);
        drawMeters(meters,state,target,twoHands || pairedFlight);
      }
      phaseKey = '';
    } else {
      if(probing && performance.now()>=previewClock){
        previewClock=performance.now()+85;
        previewKey=[preview.reference,Math.round(preview.pitchDeg),Math.round(preview.rollDeg),
          ...[preview.pitch,preview.turn,preview.assist,preview.armTurn,preview.headPitch,preview.headRoll,preview.stickPitch,preview.stickTurn,preview.leftOpen,preview.rightOpen,preview.leftArmAngle,preview.rightArmAngle].map(x=>Math.round(x*100))].join(',');
      }
      const key = [state.course.id,state.course.gateRouteId,state.phase,state.activity,state.exitId,state.heightAssist,state.freeEnd,canReplay(),mask,connectedMask,calibrated,chase,board.revision,getSettings().mode,getSettings().smokeEnabled,state.knownDiscoveryIds?.join(','),state.newDiscoveryIds?.join(','),loadingCourse(),previewKey].join('/');
      if (phaseKey !== key) { board.draw(help, state.phase, twoHands, state,loadingCourse(),twoHands && !calibrated,mask===0,probing?preview:null,connectedMask===3,mask); phaseKey = key; }
    }
  }
  return { enter, sample, sync, pulse,
    get previewingHead(){return probing && board.previewingHead && visible && Boolean(mask);},
    get previewInput(){return this.previewingHead ? preview : null;},
    get calibrating(){return probing || board.guiding;},
    get active(){return live;}
  };
}
