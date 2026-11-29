import {t as locText} from './i18n.mjs';
import * as THREE from './vendor/three.module.js';
import {createFlight,startFlight,resetFlight,setFlightActivity,togglePause,updateFlight,setFlightMode,deployParachute,finishCanopy,courseDistance,flightDistance,COURSES} from './flight.mjs';
import {createWorld} from './world.mjs';
import {courseChoices,loadCourse} from './course-catalog.mjs';
import {createXR} from './xr.mjs';
import {createCanopyView} from './canopy-view.mjs';
import {guideFor, canopyOpeningLabel, courseLengthLabel, courseHeightLoss, needsCanopyPrompt, targetLabel, resultStats, freeLine, hasHeightAssist} from './course-guide.mjs';
import {flightResult,freeBridgeResult} from './flight-result.mjs';
import {drawPassagePlot} from './passage-plot.mjs';
import {gateRoutesFor,withGateRoute} from './gate-routes.mjs';
import {freeExitLabel,freeExitOptions,freeGlideRatio,freeStartLabel,selectedFreeLine} from './free-flight.mjs';
import {readFlightOptions,writeFlightOptions} from './flight-options.mjs';
import {createPilot,pilotRigPoint} from './pilot.mjs';
import {createFlightTrailView} from './flight-trail.mjs';
import {placeChaseCamera,aimDesktopChase} from './suit-view.mjs';
import {loadSettings,saveSettings,normalizeSettings,DEFAULT_CAMERA} from './settings.mjs';
import {createMenu} from './menu.mjs';
import {createFlightDeck} from './flight-deck.mjs';
import {FLIGHT_MODES} from './flight-modes.mjs';
import {discoveriesFor} from './discoveries.mjs';
import {createDiscoveryJournal} from './discovery-progress.mjs';
import {setDiscoveryMapCourse} from './discovery-map.mjs';
import {createDiscoveryPanel} from './discovery-ui.mjs';
import {createFeedback} from './feedback.mjs';
import {createImpactFade,replayCutShade} from './impact-fade.mjs';
import {createFlightReplay} from './flight-replay.mjs';
import {createReplayControls} from './replay-controls.mjs';
import {DEFAULT_REPLAY_ORBIT,normalizeReplayOrbit,planReplayCameras,replayCameraFrame,replayDirectorShot} from './replay-camera.mjs';

const el=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const requestedParams=new URL(location.href).searchParams;
const requestedCourse=requestedParams.get('kurs');
const openedAtStart=!['kurs','flug','absprung','route','hilfe','entdeckung'].some(key=>requestedParams.has(key));
const requestedSurvey = courseChoices.find(c=>c.survey && c.id===requestedCourse);
const initialCourse = COURSES.find(course => course.id === requestedCourse) || COURSES[0];
const requestedOptions=readFlightOptions(requestedParams);
const requestedDiscovery=discoveriesFor(requestedCourse??initialCourse.id)
  .find(place=>place.id===requestedParams.get('entdeckung'));
if(requestedDiscovery)Object.assign(requestedOptions,{activity:'free',exitId:requestedDiscovery.exitId});
let baseCourse=initialCourse, routeId='klassisch';
let settings=loadSettings();
const game=el('game'), flight=createFlight(initialCourse,settings.mode), view=el('view');
const journal=createDiscoveryJournal();
let trackedFinds=null, recordedCount=0;
function syncFinds(refresh=false){
  const places=discoveriesFor(flight.course.id);
  if(trackedFinds!==flight.discoveredIds || refresh || !flight.knownDiscoveryIds){
    if(trackedFinds!==flight.discoveredIds || !flight.newDiscoveryIds){
      trackedFinds=flight.discoveredIds;
      recordedCount=0;
      flight.newDiscoveryIds=[];
    }
    flight.knownDiscoveryIds=places.filter(p=>journal.has(flight.course.id,p.id)).map(p=>p.id);
  }
  while(recordedCount<(trackedFinds?.length??0)){
    const id=trackedFinds[recordedCount++];
    if(journal.record(flight.course.id,id))flight.newDiscoveryIds.push(id);
    if(!flight.knownDiscoveryIds.includes(id))flight.knownDiscoveryIds.push(id);
  }
}
const discoveryPanel=createDiscoveryPanel(flight,id=>{if(prepareDiscovery(id))launch();},syncUrl);
addEventListener('storage',()=>{syncFinds(true);discoveryPanel.sync();});
const keys=new Set(), touch={id:null,turn:0,pitch:0},pad=el('touchpad');
let renderer,scene,rig,camera,viewMount,spectatorRig,world,xr,pilot,chute,trailView,impactFade,menu;
let chaseView=settings.view==='chase';
const feedback=createFeedback(()=>settings,(...args)=>xr?.pulse(...args),()=>Boolean(xr?.active));
function airborne(){return flight.phase==='flying'||flight.phase==='canopy';}
function getSettings(){return settings;}
function setSetting(key,value){
  if(!Object.hasOwn(settings,key))return;
  if(key==='mode' && airborne())return;
  const next=normalizeSettings({...settings,[key]:value});
  if(key==='view')next.startVRInChase=false;
  if(key==='mode'){setFlightMode(flight,next.mode);updateBrief();}
  settings=next;
  chaseView=settings.view==='chase';saveSettings(settings);
  if(key==='view')resize();
  if(key==='sound' && settings.sound)feedback.activate();
  if(key==='haptics' && !settings.haptics)feedback.stopHaptics();
  if(key==='smokeEnabled')updateBrief();
  syncSettings();
}
function resetCamera(){
  settings={...settings,...DEFAULT_CAMERA,pilotTransparency:0};
  saveSettings(settings);syncSettings();
}
function syncSettings(){
  updateViewButton();game.dataset.mode=settings.mode;
  el('sound').textContent=settings.sound?locText("Ton an"):locText("Ton aus");el('sound').setAttribute('aria-pressed',String(settings.sound));
  menu?.sync();
  deck.syncMode();
  updatePlanSummary();
}
const desktopWings = { leftOpen: 0.65, rightOpen: 0.65, leftRise: 0, rightRise: 0 };
function updateViewButton() {
  game.dataset.view = chaseView ? 'chase' : 'first';
  el('perspective').setAttribute('aria-pressed', String(chaseView));
  el('view-label').textContent = chaseView ? locText("Verfolger") : locText("Ego");
}
function switchView(){
  if(!playback){setSetting('view',chaseView?'first':'chase');return;}
  const views=playback.views;
  const current=views.findIndex(option=>option.id===playback.view);
  selectReplayView(views[(current+1)%views.length].id);
}
el('perspective').onclick=switchView;
let phase='',lastStamp=null,lastUi=-1,lastPassed=0,noticeTimer;
const zero={turn:0,pitch:0};
const recording=createFlightReplay();
const replayFlight=Object.create(flight);
const replayViewOptions=[
  {id:'auto',label:locText("Automatik")},
  {id:'first',label:locText("Ego")},
  {id:'chase',label:locText("Verfolger")},
  {id:'orbit',label:'Orbit',fov:62},
  {id:'front',label:locText("Schräg vorn"),fov:58},
  {id:'curve',label:locText("Kurvenkamera"),fov:50},
  {id:'gravel',label:locText("Kiesbank"),fov:44},
];
const spectatorFrame={};
let playback=null,cameraPlan=null,lastPose=desktopWings;
const replayState=()=>playback;
const canReplay=()=>!pendingChoice && recording.available && (flight.phase==='finished'||flight.phase==='crashed');
const replayControls=createReplayControls({startReplay,toggleReplayPause,endReplay,seekReplay,switchView,selectReplayView,adjustReplayOrbit,selectReplayPassage});
function effectiveReplayView(){
  return playback?.view==='auto' ? (playback.shot?.view??'chase') : playback?.view;
}
function syncReplayControls(){
  if(playback){
    const shot=playback.view==='auto' ? replayDirectorShot(cameraPlan,playback.time) : null;
    if(playback.shot!==shot){
      playback.shot=shot;
      playback.shotLabel=shot?.label??'';
      updateDesktopLens();
    }
  }
  replayControls.update(playback,canReplay(),flight.phase);
}
function startReplay(){
  if(playback || !canReplay())return;
  clearControls();feedback.stopHaptics();
  cameraPlan??=planReplayCameras(recording);
  const views=replayViewOptions.filter(option=>{
    if(option.id==='curve')return Boolean(cameraPlan.curve);
    if(option.id==='gravel')return Boolean(cameraPlan.gravel?.visiblePass);
    return true;
  });
  const initialView=views[0];
  playback={time:0,duration:recording.duration,paused:false,views,view:initialView.id,
    viewLabel:initialView.label,shot:null,shotLabel:'',orbit:{...DEFAULT_REPLAY_ORBIT}};
  lastStamp=null;document.body.classList.add('replaying');
  impactFade?.update('replay');resize();syncReplayControls();
}
function selectReplayView(id){
  const option=playback?.views.find(item=>item.id===id);
  if(!option || id===playback.view)return;
  playback.view=id;playback.viewLabel=option.label;playback.passageHeading=null;
  resize();syncReplayControls();
}
function adjustReplayOrbit(yaw,elevation,radius){
  if(playback?.view!=='orbit')return;
  const orbit=playback.orbit;
  playback.orbit=normalizeReplayOrbit({
    yaw:orbit.yaw+THREE.MathUtils.radToDeg(yaw),
    elevation:orbit.elevation+THREE.MathUtils.radToDeg(elevation),
    radius:orbit.radius+radius,
  });
  syncReplayControls();
}
function selectReplayPassage(){
  if(playback?.view!=='curve' && playback?.view!=='gravel')return;
  const site=cameraPlan[playback.view];
  if(!site)return;
  const moment=playback.paused ? (site.highlightTime??site.focusTime) : site.focusTime-2;
  seekReplay(Math.max(0,moment));
  // A deliberate jump frames the approaching canopy in XR, then holds the room still.
  playback.passageHeading=playback.paused ? (site.highlightHeading??null) : null;
}
function seekReplay(seconds){
  if(!playback || !Number.isFinite(seconds))return;
  playback.passageHeading=null;
  playback.time=clamp(seconds,0,playback.duration);
  if(playback.time===playback.duration)playback.paused=true;
  lastStamp=null;syncReplayControls();
}
function toggleReplayPause(){
  if(!playback)return;
  if(playback.time>=playback.duration){playback.time=0;playback.paused=false;playback.passageHeading=null;}
  else playback.paused=!playback.paused;
  lastStamp=null;syncReplayControls();
}
function endReplay(){
  if(!playback)return;
  playback=null;lastStamp=null;clearControls();
  document.body.classList.remove('replaying');
  resize();showPhase(true);
  syncReplayControls();
}
function beginFlight(){
  startFlight(flight);
  cameraPlan=null;
  recording.begin(flight,lastPose);
}
function say(text) {clearTimeout(noticeTimer);el('notice').hidden=!text;el('notice').textContent=text; if(text) noticeTimer=setTimeout(()=>{el('notice').hidden=true;},8000);}
function clearControls(){keys.clear();touch.id=null;touch.pitch=touch.turn=0;pad.firstElementChild.style.transform='';}
let selectionGeneration=0, pendingChoice=null;
function otherCourse(direction=1) {
  const currentId=pendingChoice?.id || flight.course.id;
  const index=courseChoices.findIndex(c=>c.id===currentId);
  return courseChoices[(index+direction+courseChoices.length)%courseChoices.length];
}
function courseLoading(choice) {
  pendingChoice=choice;
  game.setAttribute('aria-busy',String(Boolean(choice)));
  game.dataset.loading=choice?.id || '';
  for(const id of ['launch','vr','resume','vr-resume','open-flight-plan']) el(id).disabled=Boolean(choice);
  el('course-loading').hidden=!choice;
  el('flight-picker').disabled=Boolean(choice);
}
function options() { return {activity:flight.activity,exitId:flight.exitId,heightAssist:flight.heightAssist,routeId}; }
function applyOptions(course, next) {
  recording.clear();
  baseCourse=course;
  const variant=withGateRoute(course,next.routeId);
  routeId=variant.gateRouteId || 'klassisch';
  const model=next.activity==='free'?course:variant;
  resetFlight(flight,model);
  setFlightActivity(flight,next.activity,next.exitId,next.heightAssist && hasHeightAssist(course));
  world?.setGateRoute(model);
}
function prepareDiscovery(id){
  if(pendingChoice||impactFade?.locked()||!['ready','finished','crashed'].includes(flight.phase))return false;
  const item=discoveriesFor(baseCourse.id).find(place=>place.id===id);
  if(!item)return false;
  applyOptions(baseCourse,{...options(),activity:'free',exitId:item.exitId});
  clearControls();lastStamp=null;lastUi=-1;lastPassed=0;
  updateCourseInfo();syncUrl();showPhase(true);
  return true;
}
function syncUrl(discovery=null) {
  const next=options();
  if(discovery)next.exitId=discovery.exitId;
  const url=writeFlightOptions(new URL(location.href),next);
  if(discovery)url.searchParams.set('entdeckung',discovery.id);
  else url.searchParams.delete('entdeckung');
  if (flight.course.id==='silbergrat') url.searchParams.delete('kurs');
  else url.searchParams.set('kurs',flight.course.id);
  try { history.replaceState(null,'',url); } catch {}
}
function openRequestedDiscovery() {
  if(flight.phase==='ready' && flight.course.id===requestedDiscovery?.courseId){
    discoveryPanel.open(requestedDiscovery.id);
  }
}
function changePlan(patch) {
  if (pendingChoice || flight.phase!=='ready') return;
  applyOptions(baseCourse,{...options(),...patch});
  updateCourseInfo();syncUrl();showPhase(true);
}
const setActivity=activity=>changePlan({activity});
const setExit=exitId=>changePlan({exitId});
const setRoute=routeId=>changePlan({routeId});
const setHeightAssist=heightAssist=>changePlan({heightAssist});
function updateChoiceControls() {
  const course=flight.course, free=flight.activity==='free';
  el(free?'activity-free':'activity-gates').checked=true;
  el('exit-field').hidden=!free;
  if (free) {
    const selector=el('exit-select');
    const exits=freeExitOptions(course);
    const grouped=exits.some(({id})=>selectedFreeLine(course,id));
    el('exit-label').textContent=grouped?locText("Absprung oder Fluglinie"):locText("Absprung");
    if (grouped) {
      const starts=document.createElement('optgroup'), lines=document.createElement('optgroup');
      starts.label=locText("Freie Absprünge");lines.label=locText("Freifluglinien");
      for (const {id,label} of exits) {
        const group=selectedFreeLine(course,id)?lines:starts;
        group.append(new Option(label,id));
      }
      selector.replaceChildren(starts,lines);
    } else {
      selector.replaceChildren(...exits.map(({id,label})=>new Option(label,id)));
    }
    selector.value=flight.exitId;
  }
  const routes=gateRoutesFor(baseCourse);
  el('route-field').hidden=free || routes.length<=1;
  const select=el('route-select');
  select.replaceChildren(...routes.map(r=>new Option(r.name,r.id)));
  select.value=routeId;
  el('assist-field').hidden=!free || !hasHeightAssist(course);
  const line=free?selectedFreeLine(course,flight.exitId):null;
  const fixedAssist=Boolean(line);
  const suggestion=el('plan-mode-suggestion');
  suggestion.hidden=!line;
  suggestion.textContent=line?locText("Empfohlen · ")+FLIGHT_MODES[line.recommendedMode].label:'';
  el('assist-toggle').checked=Boolean(flight.heightAssist);
  el('assist-toggle').disabled=fixedAssist;
  el('assist-caption').textContent=fixedAssist?locText("Höhenhilfe · für diese Fluglinie aus"):locText("Höhenhilfe");
}
function primaryStart() { return el(vrSupported ? 'vr' : 'launch'); }
function updatePlanSummary() {
  const free = flight.activity === 'free';
  const routes = gateRoutesFor(baseCourse);
  const detail = free ? freeExitLabel(flight.course, flight.exitId)
    : routes.length > 1 ? routes.find(route => route.id === routeId)?.name : '';
  el('plan-summary-value').textContent = [free ? locText("Freiflug") : locText("Torflug"), detail, FLIGHT_MODES[settings.mode].label].filter(Boolean).join(' · ');
}
function updateBrief() {
  const guide=guideFor(flight.course.id);
  const free=flight.activity==='free', variant=flight.course.gateRouteId && flight.course.gateRouteId!=='klassisch';
  const line=free?selectedFreeLine(flight.course,flight.exitId):null;
  el('brief').textContent=free?(line?.brief ?? freeLine(flight.course)):(variant?flight.course.description:guide.brief);
  const hint=el('mode-hint');
  const notes=[];
  if (line) {
    notes.push(line.tip);
    if (line.smokeLabel && settings.smokeEnabled) notes.push(line.smokeLabel+' markiert rechts den Einstieg in die engere Variante.');
  } else if (free && discoveriesFor(flight.course.id).length && settings.smokeEnabled) notes.push(locText("Rauch zeigt besondere Fluglinien. Die Karte führt dich zum passenden Absprung."));
  if (free && !line && hasHeightAssist(flight.course)) notes.push(flight.heightAssist?locText("Höhenhilfe an · Du sinkst langsamer."):locText("Höhenhilfe aus · Du verbrauchst deine Starthöhe im Gleitflug."));
  if (!free && flight.course.glideRoute) {
    const {start}=flight.course.glideRoute;
    const agl=Math.round(start.y-flight.course.terrainHeight(start.x,start.d));
    notes.push(locText("Ohne Höhenhilfe · Luftstart ")+agl+locText(" m über Grund · ")+courseHeightLoss(flight.course)+locText(" m Höhenverlust bis zum Ziel."));
  }
  else if (!free && hasHeightAssist(flight.course)) notes.push(locText("Torflug mit Höhenhilfe für die flache Schlucht."));
  if (!free && !flight.course.glideRoute && guide.modeHint && flight.mode!=='beginner') notes.push(guide.modeHint);
  hint.textContent=notes.join(' ');hint.hidden=!notes.length;
}
function updateCourseInfo() {
  const course=flight.course, guide=guideFor(course.id);
  setDiscoveryMapCourse(course);
  syncFinds(true);discoveryPanel.sync();
  game.dataset.course=course.id;
  const welcome=openedAtStart && course.id===COURSES[0].id && flight.activity==='gates';
  game.dataset.briefing=welcome?'welcome':'course';
  el('entry').setAttribute('aria-labelledby',welcome?'welcome-title':'course');
  game.dataset.manualCurves=String(flight.activity!=='free' && !course.glideRoute && Boolean(course.corridor?.extreme));
  game.dataset.activity=flight.activity;
  updateChoiceControls();
  document.title=welcome?'Gratflug':'Gratflug · '+course.name;
  if(!el('course-atlas').open) el('choose-'+course.id).checked=true;
  updatePlanSummary();
  el('course-name').textContent=course.name;
  el('welcome-course-name').textContent=course.name;
  const free=flight.activity==='free', line=free?selectedFreeLine(course,flight.exitId):null;
  const routeName=free?line?.label:course.gateRouteName;
  const routeTitle=routeName?course.name+' · '+routeName:course.name;
  el('route-name').textContent=el('result-course').textContent=routeTitle;
  el('course-type').textContent=guide.place+' · '+guide.kind;
  const info=writeFlightOptions(new URL(guide.page,location.href),options());
  el('geo-info').querySelector('a').href=info.href;
  const credit=el('geo-credit');
  credit.hidden=!guide.credit;
  credit.href=info.href;
  credit.textContent=guide.credit;
  credit.setAttribute('aria-label',locText("Geodaten und Quellen für ")+course.name);
  updateBrief();
  el('line-start-field').hidden=!line;
  el('line-start').textContent=line?freeStartLabel(course,line.id):'';
  el('length-caption').textContent=free?locText("Starthöhe über Grund"):locText("Kurslänge");
  el('gate-count-field').hidden=free;
  el('course-length').textContent=free?Math.round(flight.clearance).toLocaleString(locText("de-DE"))+' m':courseLengthLabel(course);
  el('instrument-label').textContent=free?locText("Flugstrecke"):course.requiredPassages?locText("Unterflüge"):locText("Tore");
  el('retry').textContent=free?locText("Gleicher Absprung"):locText("Erneut fliegen");
  el('progress').parentElement.hidden=free;
  el('distance').hidden=free;
  el('next-course').textContent=free?locText("Nächste Landschaft"):locText("Nächster Kurs");
  el('course-gates').textContent=course.gates.length;
  el('total').textContent='/ '+(course.requiredPassages?.length??course.gates.length);
  el('next-course').setAttribute('aria-label',el('next-course').textContent+': '+otherCourse().name);
}
async function selectCourse(choice, initialOptions=null) {
  if (!choice || !['ready','finished','crashed'].includes(flight.phase)) return;
  const ticket=++selectionGeneration;
  if(world && choice.id===flight.course.id){
    courseLoading(null);updateCourseInfo();return;
  }
  courseLoading(choice.survey?choice:null);
  let course, factory, nextWorld;
  try {
    ({course,createScenery:factory}=await loadCourse(choice));
    if(ticket!==selectionGeneration || !['ready','finished','crashed'].includes(flight.phase))return;
    const previousBackground=scene.background, previousFog=scene.fog;
    try { nextWorld=createWorld(scene,course,factory); }
    catch(error){scene.background=previousBackground; scene.fog=previousFog;throw error;}
  } catch(error){
    if(ticket!==selectionGeneration)return;
    if(!world)world=createWorld(scene,flight.course);
    courseLoading(null);updateCourseInfo();
    say(locText("Kurs konnte nicht geladen werden. Bitte wähle ihn erneut."));
    console.warn(locText("Kursdaten"),error);
    return;
  }
  if(playback)endReplay();
  world?.dispose();world=nextWorld;
  courseLoading(null);
  applyOptions(course,initialOptions || options());updateCameraRange();
  clearControls();lastStamp=null;lastUi=-1;lastPassed=0;
  updateCourseInfo();showPhase(true);
  syncUrl();
  if(!xr?.active && !document.querySelector('dialog[open]') && !el('entry').contains(document.activeElement)) primaryStart().focus({preventScroll:true});
}
function cycleCourse(direction=1) { selectCourse(otherCourse(direction)); }
function returnToStart() {
  if(playback)endReplay();
  recording.clear();
  selectionGeneration++;courseLoading(null);
  if(airborne())pause();
  resetFlight(flight,flight.course);
  clearControls();lastStamp=null;lastUi=-1;lastPassed=0;
  updateCourseInfo();showPhase(true);
  if(!xr?.active)primaryStart().focus({preventScroll:true});
}
const selectCourseById = id => selectCourse(courseChoices.find(choice => choice.id === id));
const deck = createFlightDeck({
  currentCourse: () => flight.course.id, selectCourse: selectCourseById,
  toBriefing: returnToStart, phase: () => flight.phase,
  restart: () => { beginFlight(); clearControls(); lastStamp=null; lastPassed=0; showPhase(); view.focus(); },
  getMode: () => settings.mode, setMode: mode => setSetting('mode', mode),
});
el('next-course').onclick=()=>cycleCourse();
el('flight-picker').addEventListener('change',event=>{
  const input=event.target;
  if (input.name==='activity') setActivity(input.value);
  else if (input.id==='exit-select') setExit(input.value);
  else if (input.id==='route-select') setRoute(input.value);
  else if (input.id==='assist-toggle') setHeightAssist(input.checked);
});
function launch(){
  if(playback||pendingChoice||impactFade?.locked()||menu?.isOpen||airborne())return;
  feedback.activate();clearControls(); view.focus({preventScroll:true});
  if(flight.phase==='paused') togglePause(flight); else beginFlight();
  lastStamp=null;lastUi=-1;lastPassed=flight.passed;showPhase();
}
function pause(){
  if(airborne())feedback.stopHaptics();
  if(airborne()||flight.phase==='paused'){clearControls();togglePause(flight);lastStamp=null;showPhase();}
}
function manualDeploy(){
  if(playback||menu?.isOpen||!deployParachute(flight,'manual'))return;
  recording.record(flight,lastPose,0);showPhase();
}
function showCanopyResult(){
  if(playback||!finishCanopy(flight))return;
  recording.finish(flight,lastPose);clearControls();showPhase();
}
el('canopy-action').onclick=()=>{if(flight.phase==='flying')manualDeploy();else showCanopyResult();};
function leaveXR(){if(playback)endReplay();updateCameraRange();if(airborne())pause(); clearControls();lastStamp=null;resize();showPhase(true);}
function updatePassageReport(done){
  const panel=el('result-passages');
  const report=done?freeBridgeResult(flight):null;
  panel.hidden=!report;
  if(!report)return;

  const summary=document.createElement('p');
  summary.className='passage-summary';
  summary.textContent=report.summary;
  const cards=document.createElement('div');
  cards.className='passage-cards';
  for(const opening of report.openings){
    const figure=document.createElement('figure');
    const caption=document.createElement('figcaption');
    caption.textContent=opening.name;
    const plot=document.createElement('canvas');
    plot.width=320;plot.height=150;
    plot.setAttribute('role','img');
    plot.setAttribute('aria-label',opening.name+' in Anflugrichtung · '+opening.status);
    drawPassagePlot(plot.getContext('2d'),{x:0,y:0,width:plot.width,height:plot.height},opening);
    const status=document.createElement('p');
    status.textContent=opening.status;
    status.dataset.passage=opening.id;
    figure.append(caption,plot,status);
    cards.append(figure);
  }
  panel.replaceChildren(summary,cards);
}
function showPhase(force=false){
  if(phase===flight.phase&&!force)return;
  const previous=phase;
  phase=flight.phase;const ready=phase==='ready', canopy=phase==='canopy', active=airborne(), inXR=xr?.active;
  syncFinds();discoveryPanel.sync();
  game.dataset.phase=phase;
  el('entry').hidden=!ready;el('instruments').hidden=!active;el('gate').hidden=!active;
  el('gate-dir').hidden=canopy||flight.activity==='free';el('canopy-action').hidden=!active||Boolean(inXR);
  el('pause').hidden=!active;
  el('perspective').hidden=!active;
  el('help').hidden=el('settings').hidden=!ready;
  el('to-start').textContent=phase==='paused'?locText("Flug beenden"):locText("Kursauswahl");
  el('pause-settings').hidden=el('pause-guide').hidden=phase!=='paused';
  pad.hidden=!(active&&!inXR&&(navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches));
  const overlay=el('overlay');
  overlay.hidden=ready||active||inXR;
  if(canopy&&previous==='flying')feedback.deploy();
  if(phase==='paused'){el('result-title').textContent=locText("Flugpause");el('result-text').textContent=locText("Deine Position im Tal bleibt erhalten.");el('resume').textContent=locText("Weiterfliegen");}
  else if(phase==='finished'||phase==='crashed'){
    const report=flightResult(flight);
    el('result-title').textContent=report.title;
    el('result-text').textContent=report.description;
    el('resume').textContent=flight.activity==='free'?locText("Gleicher Absprung"):locText("Erneut fliegen");
    if(phase==='crashed'){
      game.dataset.impact=flight.impact?.kind || 'hard';
      if(previous!==phase){impactFade?.begin(flight.impact);feedback.impact(flight.impact);}
    }
  }
  const done=phase==='finished'||phase==='crashed';
  syncReplayControls();updatePassageReport(done);
  el('next-course').hidden=!done;
  el('result-text').hidden=!el('result-text').textContent;
  el('retry').hidden=phase!=='paused'; el('vr-resume').hidden=!vrSupported||Boolean(inXR);
  if(phase==='finished'&&previous!==phase&&flight.canopy?.outcome!=='water') feedback.finish();
  if(phase!=='crashed')delete game.dataset.impact;
  const stats=el('result-stats');
  if(stats){
    stats.hidden=phase!=='crashed'&&phase!=='finished';
    if(!stats.hidden) stats.textContent=resultStats(flight);
  }
  const sr=el('flight-status');
  if(canopy && flight.canopy.reason==='finish'){
    sr.textContent=flightResult(flight).title+locText(". Fallschirm geöffnet.");
  }else{
    sr.textContent=ready?locText("Strecke bereit."):canopy?locText("Fallschirmflug."):active?locText("Flug läuft."):el('result-title').textContent;
  }
  if(!overlay.hidden && !menu?.isOpen) el('resume').focus({preventScroll:true});
  lastUi=-1;
  updateHUD(performance.now());
}
function updateHUD(time){
  if(time-lastUi<110&&lastUi>=0)return;lastUi=time;
  const free=flight.activity==='free';
  const distance=flightDistance(flight);
  const percent=clamp(Math.round(100*distance/courseDistance(flight.course,flight.course.length)),0,100);
  el('progress').style.width=(free?0:percent)+'%';el('progress').parentElement.setAttribute('aria-valuenow',percent);
  const glide=(free||flight.course.glideRoute) && phase==='flying' ? freeGlideRatio(flight) : null;
  el('distance').hidden=free && !Number.isFinite(glide);
  el('distance').textContent=Number.isFinite(glide) ? locText("Gleitzahl ")+glide.toLocaleString(locText("de-DE"),{maximumFractionDigits:1})+':1'
    : phase==='ready'?locText("Start"):Math.round(distance).toLocaleString(locText("de-DE"))+' m';
  if(!airborne())return;
  el('speed').textContent=Math.round(flight.travelSpeed*3.6);el('height').textContent=Math.round(flight.clearance);el('hits').textContent=free?Math.round(flight.freeDistance).toLocaleString(locText("de-DE")):flight.course.requiredPassages?flight.passageIndex:flight.hits;
  el('total').textContent=free?'m':'/ '+(flight.course.requiredPassages?.length??flight.course.gates.length);
  el('gate').hidden=free && !flight.boundaryWarning && phase!=='canopy';
  const action=el('canopy-action');
  const deployPrompt=needsCanopyPrompt(flight);
  if(deployPrompt && !el('gate').classList.contains('deploy-prompt')) el('flight-status').textContent=targetLabel(flight);
  el('gate').classList.toggle('deploy-prompt',deployPrompt);
  action.classList.toggle('deploy-prompt',deployPrompt);
  el('gate-dir').hidden=free||phase==='canopy'||deployPrompt;
  if(phase==='canopy'){
    const opening=flight.canopy.open<1;
    el('gate-label').textContent=targetLabel(flight);
    action.disabled=opening;
    el('canopy-label').textContent=opening?canopyOpeningLabel(flight.canopy.open):locText("Zur Auswertung");
    return;
  }
  action.disabled=false;
  el('canopy-label').textContent=deployPrompt && !matchMedia('(pointer: coarse)').matches?locText("F · Schirm ziehen"):locText("Schirm ziehen");
  el('gate-label').textContent=targetLabel(flight);
  if (free) return;
  const station=flight.course.gates[flight.passed];
  let gate=station || flight.course.glideRoute?.finish;
  if(station?.alternates){
    const rangeTo=g=>Math.hypot(g.x-flight.x,g.y-flight.y,g.d-flight.d);
    for(const option of station.alternates)if(rangeTo(option)<rangeTo(gate))gate=option;
  }
  const range=(gate?.d ?? flight.course.length)-flight.d;
  const bearing=gate?Math.atan2(gate.x-flight.x,range)-flight.heading:0;
  const angle=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  el('gate-dir').style.transform='rotate('+(-45+clamp(angle*100,-90,90))+'deg)';
}
function desktopInput(){
  return {turn:clamp(Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))+touch.turn,-1,1),
  pitch:clamp(Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'))+touch.pitch,-1,1),
  smokeMask:keys.has('c')?2:0};
}
function updateCameraRange(){
  camera.far=flight.course.geo?29000:7500;
  camera.updateProjectionMatrix();
}
function resize(){
  if(!renderer||!camera||renderer.xr.isPresenting)return;
  const w=Math.max(1,game.clientWidth),h=Math.max(1,game.clientHeight);
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  updateDesktopLens();
}
function updateDesktopLens(){
  if(!camera||renderer?.xr.isPresenting)return;
  // Keep outstretched arms in frame on a narrow flat screen at the closer distance.
  // WebXR supplies a separate projection for each eye.
  const portraitFov = THREE.MathUtils.radToDeg(2 * Math.atan(0.52 / camera.aspect));
  const viewId=effectiveReplayView();
  const chase=playback?viewId==='chase':chaseView;
  const replayLens=playback?.views.find(view=>view.id===viewId)?.fov;
  const narrowScreenFov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(Math.PI/10)/camera.aspect));
  if(replayLens)camera.fov=Math.max(replayLens,Math.min(96,narrowScreenFov));
  else camera.fov=chase?Math.max(74,Math.min(110,portraitFov)):74;
  camera.updateProjectionMatrix();

}
// Frame a real passage in the course selector. Entering VR or starting a flight
// always returns to the pilot's actual position at the start.
let preview;
function coursePreview(course) {
  if (preview?.course===course) return preview;
  if (course.glideRoute) {
    preview=createFlight(course);
    if(course.requiredPassages?.length){
      const route=course.glideRoute.samples;
      const first=course.requiredPassages[0];
      const entry=route.find(p=>p.station>=first.station-110)??route[0];
      const under=route.find(p=>p.station>=first.station)??route.at(-1);
      Object.assign(preview,{sceneryPreview:true,x:entry.x,d:entry.d,y:entry.y,heading:Math.atan2(under.x-entry.x,under.d-entry.d),
        previewPitch:Math.atan2((under.y+first.ceiling)/2-entry.y,Math.hypot(under.x-entry.x,under.d-entry.d)),
        passed:course.gates.filter(g=>g.station<entry.station).length});
      return preview;
    }
    const gate=course.gates[0];
    preview.previewPitch=Math.atan2(gate.y-preview.y,Math.hypot(gate.x-preview.x,gate.d-preview.d));
    return preview;
  }
  const [gateIndex, approach, tilt] = {
    silbergrat:[0,125,-.13], feuerschlund:[4,105,-.15],
    muerrenfluh:[2,95,-.34], viamala:[6,57,-.11], ruinaulta:[3,65,-.16]
  }[course.id];
  const gate=course.gates[Math.min(gateIndex,course.gates.length-1)];
  const side=gate.alternates?.[0];
  const targetD=side?(gate.d+side.d)/2:gate.d;
  const targetX=side?(gate.x+side.x)/2:gate.x;
  const d=Math.max(0,targetD-approach), x=course.routeCenter(d);
  preview=createFlight(course);
  Object.assign(preview,{d,x,y:course.routeAltitude(d),passed:gateIndex,
    heading:Math.atan2(targetX-x,targetD-d),previewPitch:tilt});
  return preview;
}
// In a stationary rehearsal the pilot can move without changing course progress.
const rehearsalFlight=Object.create(flight);
const smokePoint=new THREE.Vector3();
function smokeAnchor(side){
  return pilotRigPoint(smokePoint,'brake',side,flight,lastPose).applyQuaternion(rig.quaternion).add(rig.position);
}
function render(time){
  const frameSeconds=lastStamp===null?0:Math.max(0,(time-lastStamp)/1000);
  const dt=Math.min(frameSeconds,.08);
  lastStamp=time;
  const inXR=xr.active;
  const input=inXR?xr.sample(dt):airborne()?desktopInput():zero;
  const flyingBeforeStep=airborne();
  if(playback){
    if(!playback.paused){
      playback.time=Math.min(playback.duration,playback.time+frameSeconds);
      if(playback.time>=playback.duration)playback.paused=true;
    }
    syncReplayControls();
  }else{
    updateFlight(flight,input,dt);
    syncFinds();
    if(flight.passed>lastPassed&&flight.gateResults[flight.passed-1])feedback.gate();
    lastPassed=flight.passed;
  }
  const shown=playback?replayFlight:!inXR && flight.phase==='ready' && flight.activity!=='free' ? coursePreview(flight.course) : flight;
  const replayPose=playback?recording.sample(playback.time,replayFlight):null;
  rig.position.set(shown.x,shown.y,-shown.d);
  rig.rotation.set(0,-shown.heading,0);
  const demoInput=inXR && !playback ? xr.previewInput : null;
  const suitInput=demoInput || input;
  const pilotFlight=demoInput ? rehearsalFlight : shown;
  if(demoInput){
    rehearsalFlight.pitch=demoInput.pitch*.46;
    rehearsalFlight.roll=demoInput.turn*.64;
  }
  const trackedWings = inXR && suitInput.wingDriven;
  if (!trackedWings) {
    desktopWings.headPitchDegrees=inXR ? suitInput.headPitchDegrees : undefined;
    desktopWings.headRollDegrees=inXR ? suitInput.headRollDegrees : undefined;
    desktopWings.leftOpen = desktopWings.rightOpen = clamp(0.65 + suitInput.pitch * (suitInput.pitch < 0 ? 0.65 : 0.35), 0, 1);
    desktopWings.leftRise = suitInput.turn * 0.55;
    desktopWings.rightRise = -desktopWings.leftRise;
  }
  const pose = replayPose ?? (trackedWings ? suitInput : desktopWings);
  if(!playback){
    lastPose=pose;
    if(flyingBeforeStep){
      recording.record(flight,pose,dt);
      recording.recordTrail(input.smokeMask??0,smokeAnchor);
      if(!airborne())recording.finish(flight,pose);
    }
    showPhase();updateHUD(time);
  }
  chute.update(pilotFlight,pose);
  // Observer offsets leave the tracking reference and simulated aircraft intact.
  const replayView=effectiveReplayView();
  const chase=playback?replayView==='chase':chaseView;
  const external=playback && replayView!=='first' && !chase;
  const observer=external?replayCameraFrame(replayView,shown,cameraPlan,playback.orbit,spectatorFrame,playback.shot):null;
  const cameraRig=observer?spectatorRig:rig;
  if(viewMount.parent!==cameraRig)cameraRig.add(viewMount);
  if(observer){
    spectatorRig.position.set(observer.x,observer.y,-observer.d);
    const yaw=inXR?(playback.passageHeading??observer.referenceHeading):observer.heading;
    const pitch=inXR?observer.referencePitch:observer.pitch;
    spectatorRig.rotation.set(pitch,-yaw,0,'YXZ');
    viewMount.position.set(0,0,0);
  }else if(chase){
    placeChaseCamera(viewMount.position,shown,rig.rotation.y,settings,!inXR);
  }else{
    viewMount.position.set(0,0,0);
  }
  // From outside the suit both the body and helmet should read against the terrain.
  pilot.setVisibility(chase || Boolean(observer),observer?0:settings.pilotTransparency,Boolean(observer));
  if (pilot.mesh.visible) pilot.update(pilotFlight, pose);
  if(!inXR&&!renderer.xr.isPresenting){
    const cockpitPitch = shown.previewPitch ?? clamp(-0.095 + shown.pitch * 0.23, -0.24, 0.05);
    if(observer)camera.rotation.set(0,0,0);
    else if(chase) aimDesktopChase(camera,viewMount.position,shown.canopy?.open ?? 0);
    else camera.rotation.set(cockpitPitch,0,0,'YXZ');
  }
  const trailTime=playback ? playback.time : airborne() || flight.phase==='paused' ? recording.duration : undefined;
  trailView.update(recording.trail,trailTime);
  world?.update(shown,playback?playback.time:time/1000,settings.smokeEnabled && !(inXR && xr.calibrating),observer??shown);
  impactFade.update(playback?'replay':flight.phase,inXR?replayCutShade(playback):0);xr.sync();
  if(!playback)feedback.update(flight,time);
  renderer.render(scene,camera);
}
el('sound').onclick=()=>setSetting('sound',!settings.sound);
menu=createMenu({
  getSettings,
  onChange:setSetting, onResetCamera:resetCamera, onPause:()=>{if(airborne())pause();},
});
syncSettings();
el('launch').onclick=launch;el('pause').onclick=pause;el('resume').onclick=launch;
document.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();if(document.querySelector('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||xr?.active)return;
 if(playback){
   if(k==='escape'){if(!e.repeat)endReplay();e.preventDefault();}
   else if(k==='v'){if(!e.repeat)switchView();e.preventDefault();}
   return;
 }
 if(k==='v'){if(!e.repeat)switchView();e.preventDefault();return;}
 if(k==='f'&&flight.phase==='flying'){if(!e.repeat)manualDeploy();e.preventDefault();return;}
 if(k==='p'||(k==='escape'&&airborne())){if(!e.repeat)pause();e.preventDefault();return;}
 if(airborne()&&['a','c','d','s','w','arrowleft','arrowright','arrowup','arrowdown'].includes(k)){keys.add(k);e.preventDefault();}
});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function hide(){clearControls();if(playback&&!xr?.active){playback.paused=true;lastStamp=null;syncReplayControls();}else if(airborne()&&!xr?.active)pause();}
addEventListener('blur',hide);document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();lastStamp=null;});
function touchMove(e){
 const r=pad.getBoundingClientRect(),rad=r.width*.43;
 const x=(e.clientX-r.left-r.width/2)/rad,y=(e.clientY-r.top-r.height/2)/rad;
 const len=Math.max(1,Math.hypot(x,y));touch.turn=x/len;touch.pitch=y/len;
 pad.firstElementChild.style.transform='translate('+touch.turn*rad*.7+'px,'+touch.pitch*rad*.7+'px)';
}
pad.addEventListener('pointerdown',e=>{if(touch.id!==null)return;touch.id=e.pointerId;pad.setPointerCapture(e.pointerId);touchMove(e);e.preventDefault();});
pad.addEventListener('pointermove',e=>{if(touch.id===e.pointerId)touchMove(e);});
for(const event of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(event,e=>{if(touch.id===e.pointerId)clearControls();});
let vrSupported=false;
el('vr').onclick=async()=>{
 if(!vrSupported){say(locText("Öffne diese Spielseite direkt im Meta Quest Browser, um in VR zu fliegen."));return;}
 try{feedback.activate();await xr.enter();showPhase(true);}catch(e){say(locText("VR-Start fehlgeschlagen. ")+e.message);}
};
el('vr-resume').onclick=el('vr').onclick;
try {
 renderer=new THREE.WebGLRenderer({canvas:view,antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.outputColorSpace=THREE.SRGBColorSpace;
 scene=new THREE.Scene();scene.background=new THREE.Color('#a5bfcd');rig=new THREE.Group();scene.add(rig);
 spectatorRig=new THREE.Group();spectatorRig.name='Replay-Beobachter';scene.add(spectatorRig);
 viewMount = new THREE.Group();
 viewMount.name = 'Ansichtsposition';
 rig.add(viewMount);
 camera=new THREE.PerspectiveCamera(74,1,.05,7500);viewMount.add(camera);
 pilot = createPilot();
 pilot.mesh.name = 'Wingsuit-Pilot';
 rig.add(pilot.mesh);
 chute=createCanopyView();rig.add(chute.mesh);
 trailView=createFlightTrailView();scene.add(trailView.mesh);
 impactFade=createImpactFade(scene);
 // Direct links to surveyed courses skip the alpine scene and its textures.
 if(!requestedSurvey){world=createWorld(scene,flight.course);applyOptions(initialCourse,requestedOptions);}
 xr=createXR({renderer,viewMount,camera,flight,start:launch,pause,deploy:manualDeploy,finishCanopy:showCanopyResult,onExit:leaveXR,onStopHaptics:feedback.stopHaptics,onNotice:say,switchView,cycleCourse,selectCourseById,returnToStart,prepareDiscovery,setActivity,setExit,setRoute,setHeightAssist,isChaseView:()=>playback?effectiveReplayView()==='chase':chaseView,canReplay,startReplay,toggleReplayPause,endReplay,replayState,adjustReplayOrbit,selectReplayPassage,getSettings,setSetting,resetCamera,loadingCourse:()=>pendingChoice?.name || '',impactLocked:()=>impactFade.locked()});
 updateCourseInfo(); el('course-select').disabled=false;
 resize();addEventListener('resize',resize);showPhase();renderer.setAnimationLoop(render);
 el('launch').disabled=false;el('vr').disabled=false;
 if(requestedSurvey)selectCourse(requestedSurvey,requestedOptions).then(openRequestedDiscovery);
 else openRequestedDiscovery();
 navigator.xr?.isSessionSupported('immersive-vr').then(supported=>{
   vrSupported=supported;
   if(supported){
     const vr=el('vr'), launchButton=el('launch');
     vr.hidden=false;vr.className='primary';launchButton.className='glass';
     launchButton.before(vr);
     if(document.activeElement===launchButton)vr.focus({preventScroll:true});
   }
 }).catch(()=>{});
 view.addEventListener('webglcontextlost',e=>{e.preventDefault();if(airborne())pause();say(locText("Die 3D-Darstellung wurde unterbrochen. Lade die Seite bitte neu."));});
} catch(e) {
 console.error(e);el('brief').textContent=locText("Die 3D-Strecke konnte nicht geöffnet werden. Aktiviere WebGL 2 oder öffne den Link im Meta Quest Browser.");say(locText("3D-Start fehlgeschlagen. ")+e.message);
}
