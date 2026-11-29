import assert from 'node:assert/strict';
import test from 'node:test';
import {createFlightBoard} from '../docs/xr-board.mjs';
import {atlasCards} from '../docs/xr-board-paint.mjs';
import {atlasFirstRow,atlasNeighbor} from '../docs/xr-board-atlas.mjs';
import {drawMeters} from '../docs/xr.mjs';
import {guideFor,loadCourseModel,courseLengthLabel,resultStats,targetLabel,freeLine,freeTip,hasHeightAssist,glideRouteInfo} from '../docs/course-guide.mjs';
import {createFlight} from '../docs/flight.mjs';
import {normalizeSettings} from '../docs/settings.mjs';
import {flightResult} from '../docs/flight-result.mjs';

import {freeExitLabel} from '../docs/free-flight.mjs';
import {withGateRoute} from '../docs/gate-routes.mjs';
import {discoveriesFor} from '../docs/discoveries.mjs';

const ids=['silbergrat','feuerschlund','muerrenfluh','viamala','ruinaulta','caille'];
const panel=()=>{
  const words=[],ctx=new Proxy({
    clearRect(){words.length=0;},fillText(text){words.push(text);},
    measureText(text){return {width:text.length*(parseFloat(this.font.split(' ')[1])||30)*.52};},
  },{get(o,key){return key in o?o[key]:()=>{};}});
  return {words,ctx,texture:{}};
};
const flick=(b,x,y)=>{b.move(0,0);b.move(x,y);};
const plain=s=>s.replace(/\s+/g,' ').trim();
const includes=(p,text)=>assert.ok(plain(p.words.join(' ')).includes(plain(text)),text);
function phaseSelect(board,p,draw,name){
  for(let i=0;i<7;i++){
    draw();
    const trigger=p.words.indexOf('Trigger');
    if(trigger!==-1 && p.words[trigger+1]===name)return board.choose();
    flick(board,0,1);
  }
  assert.fail('Aktion fehlt: '+name);
}
function settingsGroup(board,group){
  board.toggle();
  for(let i=0;i<group;i++)flick(board,0,1);
  board.choose();
}
const makeBoard=(opts={},onHome=()=>{})=>{
  const settings=normalizeSettings(opts);
  return createFlightBoard(()=>settings,(key,value)=>{settings[key]=value;},()=>{},onHome);
};

test('when neither grip is tracked the board gives recovery instructions and hides inactive buttons',async()=>{
  const f=createFlight(await loadCourseModel('silbergrat')),b=makeBoard(),p=panel();
  b.draw(p,'paused',false,f,'',false,true);
  includes(p,'Controller nicht erfasst');includes(p,'Der Flug ist pausiert');
  assert.ok(!p.words.includes('Trigger') && !p.words.includes('Stickklick'));
  b.draw(p,'paused',false,f);includes(p,'Weiterfliegen');includes(p,'Trigger');
});

for(const id of ids)test('Quest presents the shared '+id+' briefing, all course info pages and direct start',async()=>{
  const f=createFlight(await loadCourseModel(id)),g=guideFor(id);
  const info=f.course.glideRoute?glideRouteInfo(f.course):g;
  const b=makeBoard({mode:'extreme'}),p=panel();
  const draw=()=>b.draw(p,'ready',true,f);
  draw();
  for(const text of [g.place,g.kind,f.course.name,g.brief,courseLengthLabel(f.course),f.course.gates.length+' Tore','Extrem','Flug starten','Kursauswahl','Flug anpassen','Kursinfo','Einstellungen','Starte im Sitzen'])includes(p,text);
  if(g.modeHint)includes(p,g.modeHint);
  phaseSelect(b,p,draw,'Kursinfo');draw();includes(p,'Fluglinie');includes(p,info.line);includes(p,'Start');includes(p,'Ziel');
  flick(b,1,0);draw();includes(p,'Flugtipp');includes(p,info.tip);
  flick(b,1,0);draw();includes(p,'Herkunft der Landschaft');includes(p,info.origin);
  b.back();draw();assert.equal(b.active,false);includes(p,'Trigger Kursinfo');assert.equal(phaseSelect(b,p,draw,'Flug starten'),'start');
  settingsGroup(b,3);draw();includes(p,'Anleitung');includes(p,'Beide Sticks gleichzeitig drücken, um den Schirm zu ziehen.');
  b.choose();assert.equal(b.page,'menu');b.back();assert.equal(phaseSelect(b,p,draw,'Flug starten'),'start');
});
test('headset pause does not restart and the results provide the shared outcome and explicit next-course actions',async()=>{
  const f=createFlight(await loadCourseModel('ruinaulta')),p=panel();let homes=0;
  const b=makeBoard({},()=>homes++);
  f.phase='paused';f.pausedFrom='canopy';b.draw(p,'paused',false,f);
  includes(p,'Weiterfliegen');includes(p,'Schirmflug ist pausiert');assert.equal(b.choose(),'start');
  f.phase='crashed';f.impact={kind:'hard',surface:'bridge'};
  b.draw(p,'crashed',true,f);
  includes(p,flightResult(f).title);includes(p,flightResult(f).description);includes(p,resultStats(f));
  includes(p,'Erneut fliegen');includes(p,'Nächster Kurs');includes(p,'Kursauswahl');
  const draw=()=>b.draw(p,f.phase,true,f);
  assert.equal(phaseSelect(b,p,draw,'Nächster Kurs'),'next');
  phaseSelect(b,p,draw,'Kursauswahl');draw();assert.equal(b.page,'atlas');assert.equal(homes,0);
  b.choose();assert.equal(homes,1);
  f.phase='finished';f.canopy={reason:'manual',outcome:'landed',deploymentProgress:137};
  b.draw(p,'finished',true,f);includes(p,flightResult(f).title);includes(p,resultStats(f));
});
test('immersive instruments show real gate choice and switch to canopy status with all three measurements',async()=>{
  const f=createFlight(await loadCourseModel('ruinaulta')),p=panel();
  Object.assign(f,{phase:'flying',passed:3,hits:2,clearance:9.8,travelSpeed:40});
  drawMeters(p,f,targetLabel(f));
  for(const txt of ['144 km/h','10 m Höhe über Grund','Tore 2/13','Tor 4 · freie Wahl',targetLabel(f)])includes(p,txt);
  f.phase='canopy';f.canopy={open:.35};
  drawMeters(p,f,'');includes(p,'Kappe füllt sich');assert.ok(!p.words.some(word=>word.includes('freie Wahl')));
  f.canopy.open=1;drawMeters(p,f,'');includes(p,'Schirmflug');includes(p,'Trigger Auswertung');includes(p,'Tore 2/13');
});

function prepare(f) {
  const settings=normalizeSettings({});let homes=0;
  const board=createFlightBoard(()=>settings,(key,v)=>{settings[key]=v;},()=>{},()=>homes++,{
    setActivity(v){f.activity=v;},setExit(v){f.exitId=v;},setHeightAssist(v){f.heightAssist=v;},
    setRoute(id){f.course=withGateRoute(f.course,id);},
  });
  const p=panel(),draw=()=>board.draw(p,f.phase,true,f);
  const setup=()=>{phaseSelect(board,p,draw,'Flug anpassen');draw();};
  return {board,p,draw,setup,settings,homes:()=>homes};
}
for(const id of ids)test('Quest free exit, optional assistance, independent difficulty and flight-area pages for '+id,async()=>{
  const f=createFlight(await loadCourseModel(id));Object.assign(f,{activity:'gates',exitId:'hoch',heightAssist:false});
  const {board:b,p,draw,setup,settings}=prepare(f);setup();includes(p,'Flugart');
  flick(b,1,0);draw();includes(p,'Freiflug');includes(p,freeExitLabel(f.course,'hoch'));
  assert.equal(p.words.includes('Höhenhilfe'),hasHeightAssist(f.course));assert.ok(!p.words.includes('Torroute'));
  flick(b,0,1);flick(b,1,0);draw();includes(p,freeExitLabel(f.course,'passage'));
  if(hasHeightAssist(f.course)){flick(b,0,1);flick(b,1,0);draw();assert.equal(f.heightAssist,true);}
  flick(b,0,1);flick(b,1,0);draw();includes(p,'Fortgeschritten');assert.equal(settings.mode,'advanced');
  b.back();draw();includes(p,freeLine(f.course));includes(p,'Freiflug · '+freeExitLabel(f.course,'passage'));
  if(hasHeightAssist(f.course))includes(p,'mit Höhenhilfe');
  assert.doesNotMatch(p.words.join(' '),/\d+ Tore/);
  phaseSelect(b,p,draw,'Kursinfo');draw();includes(p,'Fluggebiet');includes(p,freeLine(f.course));assert.ok(!p.words.includes('Ziel'));
  flick(b,1,0);draw();includes(p,freeTip(f.course));b.back();draw();
  settingsGroup(b,3);draw();includes(p,'Beide Sticks gleichzeitig drücken, um den Schirm zu ziehen');b.back();b.back();draw();
  assert.equal(phaseSelect(b,p,draw,'Flug starten'),'start');
});
test('alternate gate route selection draws the correct count and sketch',async()=>{
  const f=createFlight(await loadCourseModel('feuerschlund'));f.activity='gates';
  const {board:b,p,draw,setup}=prepare(f);setup();includes(p,'Torroute');
  flick(b,0,1);flick(b,1,0);draw();includes(p,'Basaltslalom');b.back();draw();
  includes(p,'16 Tore');includes(p,'Basaltslalom');flick(b,1,0);b.choose();draw();
  includes(p,'Basaltslalom');includes(p,'Start');includes(p,'Ziel');
});
test('free instruments report own horizontal distance, signed drop, glide, boundary and canopy; results give retry and course selection',async()=>{
  const f=createFlight(await loadCourseModel('ruinaulta')),p=panel();
  Object.assign(f,{activity:'free',exitId:'hoch',phase:'flying',freeDistance:230,freeDrop:-12,travelSpeed:40,velocity:{x:0,y:-10,d:35},clearance:24});
  drawMeters(p,f,targetLabel(f));for(const txt of ['Weg 230 m','12 m Höhengewinn','Gleitzahl 3,5','144 km/h','24 m Höhe über Grund'])includes(p,txt);
  assert.doesNotMatch(p.words.join(' '),/Tor|Ziel/);
  f.freeDrop=21;drawMeters(p,f,targetLabel(f));includes(p,'21 m Höhenverlust');
  f.boundaryWarning=true;drawMeters(p,f,targetLabel(f));includes(p,'Gebietsrand');assert.ok(!p.words.join(' ').includes('Gleitzahl'));
  f.phase='canopy';f.canopy={open:1};drawMeters(p,f,'');includes(p,'Schirmflug');includes(p,'Weg 230 m');
  f.phase='finished';f.freeEnd='boundary';const {board:b,p:view,draw,homes}=prepare(f);
  draw();includes(view,'Fluggebiet verlassen');includes(view,'Gleicher Absprung');includes(view,'Kursauswahl');includes(view,resultStats(f));
  assert.doesNotMatch(view.words.join(' '),/\d+ Tore/);assert.equal(b.choose(),'start');
  phaseSelect(b,view,draw,'Kursauswahl');draw();assert.equal(homes(),0);includes(view,'Aktueller Kurs');b.choose();assert.equal(homes(),1);
});

for(const [id,routeName] of [['ruinaulta','Hochlinie'],['viamala','Felslinie']])test(id+' selects '+routeName+' and charts its own measured gate stations',async()=>{
  const classic=await loadCourseModel(id),f=createFlight(classic);
  const {board:b,p,draw,setup}=prepare(f);
  setup();includes(p,'Torroute');flick(b,0,1);flick(b,1,0);draw();includes(p,routeName);
  const course=f.course,glide=course.glideRoute;
  const info=glideRouteInfo(course);
  assert.ok(glide);const num=n=>Math.round(n).toLocaleString('de-DE');
  const startElevation=num(glide.start.y)+' m ü. M.',agl=num(glide.start.y-course.terrainHeight(glide.start.x,glide.start.d))+' m über Grund';
  b.back();draw();includes(p,'Einsteiger');includes(p,'ohne Höhenhilfe');includes(p,startElevation);includes(p,agl);includes(p,course.description);
  assert.doesNotMatch(p.words.join(' '),/mit Höhenhilfe|Doppeltor/);
  const marks=[],bands=[];
  p.ctx.arc=(x,y,r)=>{if(r===4.4)marks.push({x,y});};
  p.ctx.fillRect=(x,y,w,h)=>{if(y===408&&h===102)bands.push({x,w});};
  flick(b,1,0);b.choose();draw();includes(p,'Höhenprofil');includes(p,startElevation);includes(p,num(glide.finish.y)+' m ü. M.');
  includes(p,info.line);includes(p,courseLengthLabel(course));assert.equal(marks.length,course.gates.length);
  if(id==='viamala'){
    const {from,to}=glide.wallSection;
    assert.equal(bands.length,1);includes(p,'Blau: Felswände');
    assert.ok(Math.abs(bands[0].x-(78+922*from/glide.planLength))<1e-6);
    assert.ok(Math.abs(bands[0].w-922*(to-from)/glide.planLength)<1e-6);
  }else assert.equal(bands.length,0);
  const airborne=createFlight(course),instruments=panel();
  Object.assign(airborne,{phase:'flying',activity:'gates',passed:course.gates.length});
  drawMeters(instruments,airborne,targetLabel(airborne));includes(instruments,'Ziel');
  airborne.finishMissed=true;
  drawMeters(instruments,airborne,targetLabel(airborne));includes(instruments,'Ziel erneut anfliegen');
  airborne.phase='canopy';airborne.canopy={open:1};airborne.boundaryWarning=true;
  drawMeters(instruments,airborne,targetLabel(airborne));includes(instruments,'Schirmflug');includes(instruments,'Gebietsrand');includes(instruments,'Tore 0/'+course.gates.length);
  for(const [i,ring] of course.gates.entries()){
    assert.ok(Math.abs(marks[i].x-(78+922*ring.station/glide.planLength))<1e-6);
    assert.ok(marks[i].y>=408&&marks[i].y<=510);
  }
  flick(b,1,0);draw();includes(p,'Flugtipp');includes(p,info.tip);
  flick(b,1,0);draw();includes(p,'Herkunft der Landschaft');includes(p,info.origin);includes(p,'swisstopo');
  if(id==='viamala')assert.doesNotMatch(p.words.join(' '),/Ruinaulta|Hochlinie/);
  b.back();draw();
  settingsGroup(b,3);draw();includes(p,'Gleitwinkel');includes(p,'Beide Sticks');b.back();b.back();draw();
  setup();flick(b,0,1);flick(b,0,1);flick(b,1,0);b.back();draw();includes(p,'Fortgeschritten');includes(p,'ohne Höhenhilfe');
  setup();flick(b,0,1);flick(b,-1,0);b.back();draw();assert.equal(f.course,classic);includes(p,'Klassisch');includes(p,'mit Höhenhilfe');includes(p,classic.gates.length+' Tore');
});

test('recalibration is an explicit confirmed action and grip permits cancellation',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),b=makeBoard();
  f.phase='paused';f.pausedFrom='flying';
  const draw=(pair=true,needed=false)=>b.draw(p,'paused',pair,f,'',needed);
  draw(true,true);includes(p,'Beim Weiterfliegen kalibriert der Trigger deine Haltung.');
  settingsGroup(b,2);b.choose();draw();assert.equal(b.page,'headMeasureNeutral');
  includes(p,'Ruhehaltung');includes(p,'Trigger · Haltung merken');includes(p,'Beide Sticks · Abbrechen');
  b.back();draw();assert.equal(b.page,'head');
  b.choose();assert.equal(b.interruptGuide(),true);draw();assert.equal(b.page,'flight');
  assert.equal(phaseSelect(b,p,draw,'Weiterfliegen'),'start');
  draw(false);settingsGroup(b,2);draw(false);includes(p,'Kalibrieren und testen');
});

test('tutorial and action dock identify the physical input available for the current state',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),b=makeBoard();
  b.draw(p,'ready',true,f);includes(p,'Trigger Flug starten');includes(p,'B Nächster Kurs');includes(p,'Y Vorheriger Kurs');
  settingsGroup(b,3);b.draw(p,'ready',true,f);
  for(const text of ['Arme seitlich hängen','Arme seitlich aus','Kopf senken zum Abtauchen','Kopf heben zum Abfangen','Beide Sticks gleichzeitig drücken'])includes(p,text);
  b.draw(p,'ready',false,f);includes(p,'B rechts oder Y links den Schirm');
  assert.doesNotMatch(p.words.join(' '),/Beide Sticks gleichzeitig/);
  b.back();b.back();f.phase='paused';b.draw(p,'paused',true,f);
  includes(p,'Griff Weiterfliegen');assert.ok(!p.words.includes('Nächster Kurs'));
  b.toggle();b.draw(p,'paused',true,f);includes(p,'Stick ↕ Auswählen');includes(p,'Trigger Öffnen');includes(p,'Griff Zurück');
});


test('one Quest controller can capture or remeasure head posture before takeoff and in pause',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),calls=[];
  const settings=normalizeSettings({view:'chase'});
  let failedStep='';
  const b=createFlightBoard(()=>settings,()=>{},()=>{},()=>assert.fail('Unexpected course change'),{
    calibrateHead(step){calls.push(step);return step===failedStep?'Bitte stärker neigen.':true;},
  });
  const draw=()=>b.draw(p,f.phase,false,f);
  draw();b.toggle();flick(b,0,1);flick(b,0,1);b.choose();draw();
  includes(p,'Kopf und Arme');includes(p,'Live-Tutorial öffnen');includes(p,'Kalibrieren und testen');includes(p,'Schwelle und Empfindlichkeit');
  flick(b,0,1);flick(b,0,1);
  b.choose();draw();assert.ok(b.measuringHead);includes(p,'Flugrichtung');includes(p,'Abbrechen');
  assert.deepEqual(calls,[]);
  b.choose();draw();assert.equal(b.measuringHead,false);includes(p,'Neutralhaltung ist gespeichert');
  assert.deepEqual(calls,['head-neutral']);assert.equal(f.phase,'ready');

  f.phase='paused';draw();
  flick(b,0,-1);flick(b,0,-1);b.choose();draw();includes(p,'1 / 3');
  b.choose();draw();includes(p,'2 / 3');failedStep='head-pitch-range';
  b.choose();draw();includes(p,'Bitte stärker neigen');assert.equal(b.page,'headMeasurePitch');
  b.back();draw();assert.equal(b.page,'head');assert.equal(b.measuringHead,false);
  failedStep='';
  b.choose();b.choose();b.choose();draw();includes(p,'3 / 3');includes(p,'Ohr bequem zur Schulter');
  b.choose();draw();includes(p,'Steuerprobe');assert.equal(b.page,'headTry');assert.equal(b.previewingHead,true);
  assert.equal(b.choose(),undefined);draw();assert.equal(b.page,'flight');
  assert.deepEqual(calls.slice(-3),['head-measure-start','head-pitch-range','head-roll-range']);
  assert.equal(f.phase,'paused');
});

test('head controls show angle limits, repeat and allow independent adjustment or reset',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),settings=normalizeSettings();
  const b=createFlightBoard(()=>settings,(key,value)=>{settings[key]=value;},()=>{},()=>{});
  const draw=()=>b.draw(p,'ready',true,f);
  draw();b.toggle();flick(b,0,1);flick(b,0,1);b.choose();
  for(let i=0;i<3;i++)flick(b,0,1);b.choose();assert.equal(b.page,'headTune');
  for(let i=0;i<20;i++)flick(b,1,0);
  draw();assert.equal(settings.headDeadzone,10);includes(p,'10°');includes(p,'Stick ↔ Wert ändern');
  for(let i=0;i<20;i++)flick(b,-1,0);
  assert.equal(settings.headDeadzone,0);
  flick(b,0,1);for(let i=0;i<20;i++)flick(b,-1,0);
  draw();assert.equal(settings.headPitchTravel,4);includes(p,'Voller Nickausschlag bei 4°');
  assert.equal(settings.headRollTravel,12);
  flick(b,0,1);b.move(0,0,0);b.move(1,0,1);b.move(1,0,525);
  assert.equal(settings.headRollTravel,14);draw();includes(p,'Volle Kopfunterstützung bei 14°');
  for(let i=0;i<30;i++)flick(b,1,0);
  assert.equal(settings.headRollTravel,30);
  flick(b,0,1);b.choose();draw();includes(p,'auf Standard gesetzt');
  assert.deepEqual(settings,normalizeSettings());
  b.back();assert.equal(b.page,'head');b.choose();assert.equal(b.page,'headTune');
});

test('live practice distinguishes head thresholds, final commands and the small signed arm assist',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),s=normalizeSettings();
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{},{calibrateHead:()=>true});
  const live={leftOpen:.23,rightOpen:.84,leftArmAngle:Math.PI/6,rightArmAngle:Math.PI/3,pitchDeg:-7,rollDeg:6,headPitch:-.4,headRoll:.25,pitch:-.4,armTurn:.5,assist:.04,turn:.54,stickTurn:0,stickPitch:0,reference:'active'};
  const draw=(pair=true,values=live)=>b.draw(p,'ready',pair,f,'',false,false,values);
  draw();settingsGroup(b,2);b.choose();draw();
  // The panel is centered on the resting gaze and keeps the middle clear.
  const cards=[];p.ctx.roundRect=(x,y,w,h)=>cards.push({x,y,w,h});
  draw();
  const minY=Math.min(...cards.map(card=>card.y)),maxY=Math.max(...cards.map(card=>card.y+card.h));
  assert.ok(Math.abs((minY+maxY)/2-342)<4);
  assert.ok(cards.every(card=>card.x+card.w<390||card.x>690||card.y+card.h<244||card.y>439));
  includes(p,'auf den Helm oder in Flugrichtung');includes(p,'30°');includes(p,'Linker Arm');b.choose();draw();
  includes(p,'Arme ausstrecken');includes(p,'Rechter Arm');includes(p,'60°');b.choose();draw();
  includes(p,'Kopfweg 7° tiefer');includes(p,'Aktiv · Nickbefehl 40 %');
  draw(true,{...live,pitchDeg:-2,headPitch:0});includes(p,'Neutralzone · Nickbefehl 0 %');
  b.choose();draw();includes(p,'6° rechts');includes(p,'Aktiv · Kopfweg 25 %');b.choose();draw();
  assert.equal(b.page,'headTry');includes(p,'Ansprechschwelle ±2°');includes(p,'Abtauchen 40 %');includes(p,'Kurve 54 % rechts');
  includes(p,'Arme 50 % rechts · Kopfbonus 4 % rechts');includes(p,'Trigger · Flugbereit');
  draw(true,{...live,stickTurn:-.6,turn:-.6});includes(p,'Stick lenkt 60 % links');includes(p,'Kurve 60 % links');
  draw(false,{...live,stickTurn:-.5,stickPitch:.7,turn:-.5,pitch:.7});
  includes(p,'Abfangen 70 %');includes(p,'Kurve 50 % links');includes(p,'Stick steuert');
  includes(p,'Stick 50 % links');assert.ok(!p.words.join(' ').includes('Kopfbonus'));
  b.back();assert.equal(b.page,'head');
  flick(b,0,1);b.choose();draw(true,{...live,reference:'temporary'});
  includes(p,'Ruhepunkt für diese Probe');assert.equal(b.choose(),undefined);
  assert.equal(b.page,'flight');assert.equal(f.phase,'ready');
});

test('automatic entry measures arm span between rest and pitch and starts only on the final explicit trigger',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),actions=[],s=normalizeSettings();
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{},{calibrateHead(action){actions.push(action);return true;}});
  const live={pitchDeg:0,rollDeg:0,pitch:0,turn:0,headPitch:0,headRoll:0,armTurn:0,assist:0,stickPitch:0,stickTurn:0,
    leftArmAngle:Math.PI/3,rightArmAngle:Math.PI/6,leftOpen:.3,rightOpen:.1};
  const draw=(pair=true,connected=pair)=>b.draw(p,'ready',pair,f,'',false,false,live,connected);
  function confirm(next){assert.equal(b.choose(),undefined);draw();assert.equal(b.page,next);}
  b.beginOnboarding();draw();
  assert.ok(b.guiding&&b.onboarding&&b.previewingHead);includes(p,'1 / 4');includes(p,'Starte im Sitzen');includes(p,'Übelkeit');
  includes(p,'Figur ansehen');includes(p,'Beide Sticks · Abbrechen');
  confirm('armMeasureSpan');includes(p,'2 / 4');includes(p,'Linker Arm 60°');includes(p,'Rechter Arm 30°');
  const hands=[];p.ctx.arc=(x,y,r)=>{if(r===4.5)hands.push([x,y]);};
  live.leftArmAngle=live.rightArmAngle=0;draw();
  live.leftArmAngle=live.rightArmAngle=Math.PI/2;draw();
  const [restLeft,restRight,openLeft,openRight]=hands;
  assert.ok(openLeft[0]<restLeft[0] && openRight[0]>restRight[0]);
  assert.ok(openLeft[1]<restLeft[1] && openRight[1]<restRight[1]);
  confirm('headMeasurePitch');includes(p,'3 / 4');
  confirm('headMeasureRoll');includes(p,'4 / 4');
  confirm('headTry');includes(p,'Steuerprobe · Live-Tutorial');includes(p,'Öffne beide Arme');includes(p,'Trigger · Flug starten');
  live.leftOpen=live.rightOpen=.8;draw();includes(p,'Senke eine Hand');
  live.armTurn=.4;draw();includes(p,'Senke oder hebe den Kopf');
  live.headPitch=-.32;draw();includes(p,'Du hast die Bewegungen ausprobiert');
  assert.deepEqual(actions,['head-measure-start','arm-span','head-pitch-range','head-roll-range']);
  assert.equal(f.phase,'ready');assert.equal(b.choose(),'start');assert.equal(b.page,'flight');assert.equal(b.onboarding,false);
});
test('every guide step can be cancelled and single-controller play can skip the span or recover after controller replacement',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),s=normalizeSettings(),actions=[];
  let replace=false;
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{},{
    calibrateHead(action){actions.push(action);return action==='arm-span'&&replace?'restart-neutral':true;}
  });
  const draw=(pair=true,connected=pair)=>b.draw(p,'ready',pair,f,'',false,false,null,connected);
  for(let stop=0;stop<=4;stop++){
    b.beginOnboarding();draw();
    for(let i=0;i<stop;i++){assert.equal(b.choose(),undefined);draw();}
    assert.ok(b.interruptGuide());assert.equal(b.page,'flight');assert.equal(b.onboarding,false);assert.equal(b.interruptGuide(),false);
  }
  b.beginOnboarding();draw(false,true);actions.length=0;
  b.choose();draw(false,true);includes(p,'beide Controller kurz sichtbar');assert.deepEqual(actions,[]);
  draw();b.choose();draw();replace=true;b.choose();draw();includes(p,'Controller haben gewechselt');assert.equal(b.page,'headMeasureNeutral');
  replace=false;b.choose();draw(false,true);b.choose();draw(false,true);assert.equal(b.page,'armMeasureSpan');includes(p,'beide Controller kurz sichtbar');
  draw(false,false);includes(p,'Ohne Spannweite weiter');assert.equal(b.choose(),undefined);assert.equal(actions.at(-1),'arm-span-skip');
  assert.equal(b.page,'headMeasurePitch');b.interruptGuide();b.beginOnboarding();draw(false);
  includes(p,'1 / 3');b.choose();draw(false);includes(p,'2 / 3');assert.equal(b.page,'headMeasurePitch');
  b.choose();draw(false);b.choose();draw(false);includes(p,'Bewege den Stick');includes(p,'Griff · Abbrechen');
  b.back();assert.equal(b.page,'flight');assert.equal(b.onboarding,false);
});

test('all three flight settings cycle with the trigger or either stick direction in the ready and pause menus',async()=>{
  const f=createFlight(await loadCourseModel('viamala')),p=panel(),s=normalizeSettings();
  const b=createFlightBoard(()=>s,(key,value)=>{s[key]=value;},()=>{},()=>{});
  for(const phase of ['ready','paused']){
    const draw=()=>b.draw(p,phase,true,f);
    draw();
    if(phase==='ready'){
      phaseSelect(b,p,draw,'Flug anpassen');draw();
      // Viamala starts with Flugart, then Torroute, then Schwierigkeit.
      flick(b,0,1);flick(b,0,1);draw();includes(p,'Schwierigkeit');
    }else{b.toggle();b.choose();draw();includes(p,'Flugfeedback');}
    includes(p,'Einsteiger');
    flick(b,-1,0);draw();includes(p,'Extrem');assert.equal(s.mode,'extreme');
    flick(b,-1,0);draw();includes(p,'Fortgeschritten');assert.equal(s.mode,'advanced');
    flick(b,1,0);draw();includes(p,'Extrem');b.choose();draw();includes(p,'Einsteiger');
    b.close();
  }
});

test('Quest free flight presents reachable discoveries on the fixed menu with explicit return, pause and launch actions',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),settings=normalizeSettings();
  const [place]=discoveriesFor(f.course.id),prepared=[];
  Object.assign(f,{activity:'free',exitId:'hoch',knownDiscoveryIds:[],newDiscoveryIds:[]});
  const b=createFlightBoard(()=>settings,(key,val)=>{settings[key]=val;},()=>{},()=>{},{
    prepareDiscovery(id){prepared.push(id);return true;},
  });
  const draw=()=>b.draw(p,f.phase,true,f);
  phaseSelect(b,p,draw,'Entdeckungen');draw();
  includes(p,'0 / 1 gefunden');includes(p,'Noch offen');includes(p,place.name);includes(p,'Hier abspringen');
  includes(p,freeExitLabel(f.course,place.exitId));assert.equal(b.choose(),'start');
  assert.deepEqual(prepared,[place.id]);
  f.phase='paused';phaseSelect(b,p,draw,'Entdeckungen');draw();
  assert.equal(b.page,'discoveries');includes(p,'Trigger Zurück');
  assert.equal(b.choose(),undefined);assert.equal(b.page,'flight');
  assert.deepEqual(prepared,[place.id]);
  b.toggle();b.choose();draw();includes(p,'Rauchzeichen Ein');
  for(let i=0;i<3;i++)flick(b,0,1);
  flick(b,1,0);draw();includes(p,'Rauchzeichen Aus');b.choose();draw();
  assert.equal(settings.smokeEnabled,true);
  b.close();f.phase='crashed';f.impact={kind:'hard',surface:'bridge'};
  f.newDiscoveryIds=[place.id];f.knownDiscoveryIds=[place.id];draw();
  includes(p,'Neu entdeckt · '+place.name);includes(p,'Gleicher Absprung');
  flick(b,1,0);b.choose();draw();includes(p,'1 / 1 gefunden');includes(p,place.name);
  b.back();draw();includes(p,'Trigger Entdeckungen');b.choose();draw();
  assert.equal(b.choose(),'start');assert.deepEqual(prepared,[place.id,place.id]);
  f.newDiscoveryIds=[];draw();assert.doesNotMatch(p.words.join(' '),/Neu entdeckt/);
});

test('Quest lists and launches every discovery in the six existing courses',async()=>{
  for(const id of ids){
    const f=createFlight(await loadCourseModel(id)),p=panel(),settings=normalizeSettings();
    const places=discoveriesFor(id),prepared=[];
    Object.assign(f,{activity:'free',knownDiscoveryIds:[],newDiscoveryIds:[]});
    const b=createFlightBoard(()=>settings,()=>{},()=>{},()=>{},{
      prepareDiscovery(placeId){prepared.push(placeId);return true;},
    });
    const draw=()=>b.draw(p,f.phase,true,f);
    for(const [index,place] of places.entries()){
      phaseSelect(b,p,draw,'Entdeckungen');
      if(index)flick(b,1,0);
      draw();includes(p,place.name);includes(p,'Absprung · '+freeExitLabel(f.course,place.exitId));
      assert.equal(b.choose(),'start');
    }
    assert.deepEqual(prepared,places.map(place=>place.id));
    if(places.length>1){
      const second=places[1];
      Object.assign(f,{phase:'finished',knownDiscoveryIds:[second.id],discoveredIds:[second.id]});
      draw();flick(b,1,0);b.choose();draw();
      includes(p,second.name);
      assert.equal(b.choose(),'start');assert.equal(prepared.at(-1),second.id);
    }
  }
});

test('Quest camera settings display explicit signed placement and pilot transparency',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),s=normalizeSettings({view:'chase',distance:.1});
  const b=createFlightBoard(()=>s,(key,value)=>{s[key]=value;},()=>{},()=>{});
  const draw=()=>b.draw(p,'ready',true,f);
  draw();b.toggle();flick(b,0,1);b.choose();flick(b,0,1);draw();
  includes(p,'0,1 m dahinter');flick(b,-1,0);draw();includes(p,'Auf Höhe der Figur');
  flick(b,-1,0);draw();includes(p,'0,1 m davor');
  for(let i=0;i<3;i++)flick(b,0,1);
  for(let i=0;i<6;i++)flick(b,1,0);
  draw();includes(p,'Transparenz der Figur');includes(p,'100 %');assert.equal(s.pilotTransparency,100);
});

test('opening the atlas keeps active course, real selection and return focus separate',async()=>{
  const f=createFlight(await loadCourseModel('caille')),p=panel(),s=normalizeSettings(),choices=[];
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>assert.fail('Ready course reset'),{selectCourseById:id=>choices.push(id)});
  const draw=()=>b.draw(p,'ready',true,f);
  phaseSelect(b,p,draw,'Kursauswahl');draw();
  for(const id of ids)includes(p,guideFor(id).name);
  includes(p,'Aktueller Kurs');includes(p,'Trigger Zum Flugbriefing');
  flick(b,-1,0);b.back();draw();includes(p,'Trigger Kursauswahl');assert.deepEqual(choices,[]);
  b.choose();draw();flick(b,0,-1);b.choose();
  assert.equal(b.page,'flight');assert.deepEqual(choices,['viamala']);
});
test('leaving a paused flight needs explicit confirmation and opens the course atlas',async()=>{
  const f=createFlight(await loadCourseModel('caille')),s=normalizeSettings(),p=panel();let ends=0;
  f.phase='paused';const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{f.phase='ready';ends++;});
  const draw=()=>b.draw(p,f.phase,true,f);
  phaseSelect(b,p,draw,'Flug beenden');draw();includes(p,'Trigger In der Pause bleiben');
  b.choose();draw();assert.equal(ends,0);includes(p,'Trigger Flug beenden');
  b.choose();flick(b,0,1);b.back();draw();assert.equal(ends,0);
  b.choose();flick(b,0,1);b.choose();draw();assert.equal(ends,1);assert.equal(b.page,'atlas');
  b.back();draw();includes(p,'Flugbriefing');includes(p,'Trigger Flug starten');
});

test('the Oeschinensee card remains visible above the shortcuts and cannot focus an empty neighbour',async()=>{
  const f=createFlight(await loadCourseModel('oeschinensee')),s=normalizeSettings(),p=panel(),choices=[];
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{}, {selectCourseById:id=>choices.push(id)});
  const draw=()=>b.draw(p,'ready',true,f);
  phaseSelect(b,p,draw,'Kursauswahl');
  const rects=[];
  p.ctx.roundRect=(x,y,w,h)=>rects.push({x,y,w,h});
  draw();includes(p,'Oeschinensee');includes(p,'Aktueller Kurs');
  assert.ok(rects.filter(r=>r.w===490).every(r=>r.y+r.h<551),'Alle Kacheln enden über der Legende');
  flick(b,-1,0);b.back();draw();includes(p,'Trigger Kursauswahl');assert.deepEqual(choices,[]);
  b.choose();flick(b,0,-1);b.choose();assert.deepEqual(choices,['ruinaulta']);
});

test('the VR atlas keeps photos, labels and focus clear of the controls at six, seven and nine courses',()=>{
  for(const count of [6,7,9]){
    const courses=Array.from({length:count},(_,i)=>({id:'id-'+i}));
    const lookup=id=>({name:id,place:'Region'});
    const photos=new Map(courses.map(({id})=>[id,{width:900,height:500}]));
    let first=0;
    for(let focus=0;focus<count;focus++){
      first=atlasFirstRow(focus,first);
      const drawn=[],captions=[],rects=[];
      const c=new Proxy({
        fillText(t,x,y){captions.push({t,x,y});},
        measureText(t){return {width:20*t.length};},
        roundRect(x,y,w,h){rects.push({x,y,w,h});},
        drawImage(photo,sx,sy,sw,sh,x,y,w,h){drawn.push({photo,x,y,w,h});}
      },{get(o,k){return k in o?o[k]:()=>{};}});
      atlasCards(c,courses,focus,courses[focus].id,lookup,photos,first);
      assert.ok(captions.some(t=>t.t===courses[focus].id));
      assert.ok(captions.some(t=>t.t==='Aktueller Kurs'));
      assert.ok(rects.every(r=>r.y>=150 && r.y+r.h<551));
      assert.ok(drawn.every(r=>r.y+r.h<551));
      assert.ok(captions.every(t=>t.y<551));
      assert.ok(drawn.length>0 && drawn.length<=6);
      assert.equal(captions.filter(t=>t.t.startsWith('id-')).length,drawn.length);
      if(count>6)assert.ok(captions.some(t=>t.t.endsWith('von '+count)));
    }
  }
});

test('atlas navigation wraps by actual rows and never focuses a missing course',()=>{
  for(const count of [6,7,9]){
    for(let course=0;course<count;course++){
      for(const direction of [-1,1]){
        for(const vertical of [false,true]){
          const next=atlasNeighbor(course,vertical,direction,count);
          assert.ok(next>=0 && next<count);
          if(!vertical)assert.equal(Math.floor(next/2),Math.floor(course/2));
        }
      }
    }
    assert.equal(atlasNeighbor(0,true,-1,count),2*(Math.ceil(count/2)-1));
    assert.equal(atlasNeighbor(count-1,true,1,count),(count-1)%2);
    if(count%2){
      assert.equal(atlasNeighbor(count-1,false,1,count),count-1);
      assert.equal(atlasNeighbor(count-1,false,-1,count),count-1);
      assert.equal(atlasNeighbor(count-2,true,1,count),count-1);
    }
  }
  assert.equal(atlasFirstRow(7,1),1);
  assert.equal(atlasFirstRow(8,1),2);
  assert.equal(atlasFirstRow(0,2),0);
});

test('the Viamala immersive chooser cycles all regular exits and both named free lines in both directions',async()=>{
  const f=createFlight(await loadCourseModel('viamala'));f.activity='free';
  const {board,p,draw,setup}=prepare(f);setup();
  flick(board,0,1);
  for(const [direction,id] of [[1,'passage'],[1,'kurvenwechsel'],[1,'ostwand'],[1,'westrinne'],[1,'hoch'],[-1,'westrinne'],[-1,'ostwand'],[-1,'kurvenwechsel'],[-1,'passage']]){
    flick(board,direction,0);draw();
    assert.equal(f.exitId,id);
    includes(p,freeExitLabel(f.course,id));
  }
});

test('Caille free results draw the two sections and only mark measured openings',async()=>{
  const f=createFlight(await loadCourseModel('caille')),board=makeBoard(),p=panel();
  Object.assign(f,{activity:'free',phase:'finished',exitId:'versetzt'});
  const dots=[];
  p.ctx.arc=(x,y)=>dots.push({x,y});
  const [caquot,charles]=f.course.requiredPassages;
  const measured=passage=>({id:passage.id,along:passage.opening.project(passage),y:passage.y});
  f.freePassages.push(measured(caquot));
  board.draw(p,f.phase,true,f);
  for(const text of ['Caquot','Charles-Albert','Verfehlt','Eine von zwei','Links','Rechts','Gleicher Absprung'])includes(p,text);
  assert.equal(dots.filter(q=>q.x>=44&&q.x<314&&q.y>=357&&q.y<489).length,1);
  assert.equal(dots.filter(q=>q.x>=332&&q.x<602&&q.y>=357&&q.y<489).length,0);
  dots.length=0;
  f.freePassages.push(measured(charles));
  board.draw(p,f.phase,true,f);
  includes(p,'Doppelpassage geschafft');
  assert.ok(!p.words.includes('Verfehlt'));
  assert.equal(dots.filter(q=>q.x>=332&&q.x<602&&q.y>=357&&q.y<489).length,1);
});

for(const [courseId,lineId,lineName,stepsBack] of [['muerrenfluh','suedtraverse','Südtraverse',1],['viamala','ostwand','Ostwand',2],['viamala','westrinne','Westrinne',1]]){
  test('Quest can select, brief, start and leave the '+lineName+' free line',async()=>{
    const f=createFlight(await loadCourseModel(courseId));
    Object.assign(f,{activity:'free',exitId:'hoch',heightAssist:false});
    const {board:b,p,draw,setup}=prepare(f);
    setup();includes(p,'Absprung oder Fluglinie');
    flick(b,0,1);
    for(let i=0;i<stepsBack;i++)flick(b,-1,0);
    draw();assert.equal(f.exitId,lineId);includes(p,lineName);
    includes(p,'Aus · fest');
    // Locked assistance is skipped when the player moves down from the line selector.
    flick(b,0,1);flick(b,1,0);draw();includes(p,'Fortgeschritten');
    assert.equal(f.heightAssist,false);
    b.back();draw();
    includes(p,'Freiflug · '+lineName);
    includes(p,'ohne Höhenhilfe');includes(p,'Ohne Tore');includes(p,lineId==='westrinne'?'Schirm selbst ziehen':'Rauch optional');
    const {selectedFreeLine}=await import('../docs/free-flight.mjs');
    const line=selectedFreeLine(f.course,lineId);
    includes(p,line.brief);
    phaseSelect(b,p,draw,'Kursinfo');draw();
    includes(p,line.brief);
    if(line.smokeLabel)includes(p,line.smokeLabel+' zeigt den Einstieg in die engere Variante.');
    else includes(p,'Oberer Rinneneinstieg');
    flick(b,1,0);draw();includes(p,line.tip);
    includes(p,'Empfohlene Schwierigkeit · '+(courseId==='muerrenfluh'?'Fortgeschritten':'Einsteiger'));
    b.back();draw();assert.equal(phaseSelect(b,p,draw,'Flug starten'),'start');
    setup();flick(b,0,1);
    for(let i=0;i<stepsBack;i++)flick(b,1,0);
    draw();assert.equal(f.exitId,'hoch');
    assert.ok(!p.words.includes('Aus · fest'));
    b.back();draw();includes(p,'Freiflug · '+freeExitLabel(f.course,'hoch'));
    assert.equal(phaseSelect(b,p,draw,'Flug starten'),'start');
  });
}

test('only a recorded personal flight can be opened from a result and restart keeps its original place',async()=>{
  const course=await loadCourseModel('viamala'),s=normalizeSettings({}),p=panel();
  let recorded=false;
  const b=createFlightBoard(()=>s,()=>{},()=>{},()=>{}, {canReplay:()=>recorded});
  const f=createFlight(course), draw=()=>b.draw(p,f.phase,true,f);
  for(const activity of ['free','gates']){
    f.activity=activity;
    for(const phase of ['finished','crashed']){
      f.phase=phase; b.close(); recorded=false;draw();assert.ok(!p.words.includes('Meinen Flug ansehen'));
      recorded=true;draw();includes(p,'Meinen Flug ansehen');
      const original=activity==='free'?'Gleicher Absprung':'Erneut fliegen';
      includes(p,'Trigger '+original);
      assert.equal(phaseSelect(b,p,draw,'Meinen Flug ansehen'),'replay');
      assert.equal(f.phase,phase);
      draw();assert.equal(phaseSelect(b,p,draw,original),'start');
    }
    f.phase='paused';b.close();draw();assert.ok(!p.words.includes('Meinen Flug ansehen'));
    f.phase='ready';draw();assert.ok(!p.words.includes('Meinen Flug ansehen'));
  }
});

test('the VR settings link to Gratflug privacy, credits and feedback',async()=>{
  const flight=createFlight(await loadCourseModel('silbergrat')),board=makeBoard(),display=panel();
  board.draw(display,'ready',true,flight);
  settingsGroup(board,4);
  assert.equal(board.page,'about');
  board.draw(display,'ready',true,flight);
  includes(display,'Über Gratflug & Kontakt');
  includes(display,'Datenschutz, Credits und öffentliches Feedback');
  board.choose();
  assert.equal(board.page,'menu');
});
