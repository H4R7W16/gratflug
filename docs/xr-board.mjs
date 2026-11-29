import {t as locText} from './i18n.mjs';
import {courseLengthLabel, guideFor, resultStats, freeLine, freeTip, hasHeightAssist, glideRouteInfo} from './course-guide.mjs';
import {freeExitLabel,freeExitOptions,freeStartLabel,selectedFreeLine} from './free-flight.mjs';
import {courseChoices} from './course-catalog.mjs';
import {atlasFirstRow,atlasNeighbor} from './xr-board-atlas.mjs';
import {gateRoutesFor} from './gate-routes.mjs';
import {flightResult,freeBridgeResult} from './flight-result.mjs';
import {drawPassagePlot} from './passage-plot.mjs';
import {discoveriesFor} from './discoveries.mjs';
import {discoveryStyles,drawDiscoveryMap} from './discovery-map.mjs';
import {FLIGHT_MODES,nextFlightMode} from './flight-modes.mjs';
import {CAMERA_LIMITS,DEFAULT_HEAD,HEAD_LIMITS,PILOT_TRANSPARENCY_LIMITS,chaseDistanceLabel} from './settings.mjs';
import {rhineBridge} from './geodata/ruinaulta-bridge.mjs';
import {white,muted,mint,label,fitted,paragraph,box,surface,phaseChoices,atlasCards,settingRows,dock,headPracticePanel} from './xr-board-paint.mjs';

const menus={
  menu:[['settings',locText("Flugfeedback")],['camera',locText("Kamera")],['head',locText("Kalibrierung")],['tutorial',locText("Anleitung")],['about',locText("Über Gratflug & Kontakt")],['back',locText("Zurück")]],
  head:[
    ['headMeasureNeutral',locText("Kalibrieren und testen")],['headTry',locText("Live-Tutorial öffnen")],
    ['headNeutral',locText("Nur Neutralhaltung setzen")],['headTune',locText("Schwelle und Empfindlichkeit")],['back',locText("Zurück")],
  ],
  headTune:[
    ['headDeadzone',locText("Ansprechschwelle")],['headPitchTravel',locText("Nickweg ab Schwelle")],
    ['headRollTravel',locText("Seitneigung ab Schwelle")],['resetHead',locText("Standardwerte")],['back',locText("Zurück")],
  ],
  settings:[['mode',locText("Schwierigkeit")],['sound',locText("Ton")],['haptics',locText("Vibration")],['back',locText("Zurück")]],
  camera:[['view',locText("Ansicht")],['distance',locText("Lage zur Figur")],['height',locText("Höhe")],['side',locText("Seitenversatz")],['pilotTransparency',locText("Transparenz der Figur")],['reset',locText("Kamera zurücksetzen")],['back',locText("Zurück")]],
};
const headSteps={
  headNeutral:{action:'head-neutral',title:locText("Neutralhaltung setzen"),button:locText("Haltung speichern")},
  headMeasureNeutral:{action:'head-measure-start',title:locText("Ruhehaltung"),button:locText("Haltung merken"),next:'armMeasureSpan'},
  armMeasureSpan:{action:'arm-span',title:locText("Arme ausstrecken"),button:locText("Spannweite messen"),next:'headMeasurePitch'},
  headMeasurePitch:{action:'head-pitch-range',title:locText("Nickweg messen"),button:locText("Nickweg merken"),next:'headMeasureRoll'},
  headMeasureRoll:{action:'head-roll-range',title:locText("Seitneigung messen"),button:locText("Speichern und testen"),next:'headTry'},
};
const pairTrackingHint=locText("Halte beide Controller kurz sichtbar und bestätige dann erneut.");
const phaseActions={
  ready:[['start',locText("Flug starten")],['course',locText("Kursauswahl")],['setup',locText("Flug anpassen")],['info',locText("Kursinfo")]],
  paused:[['start',locText("Weiterfliegen")],['menu',locText("Einstellungen")],['info',locText("Kursinfo")],['end',locText("Flug beenden")]],
  finished:[['start',locText("Erneut fliegen")],['course',locText("Kursauswahl")],['next',locText("Nächster Kurs")]],
};
const settingsAction=['menu',locText("Einstellungen")];
const discoveryAction=['discoveries',locText("Entdeckungen")];
const endActions=[['cancel',locText("In der Pause bleiben")],['endConfirmed',locText("Flug beenden")]];
const sections=[locText("Fluglinie"),locText("Flugtipp"),locText("Herkunft der Landschaft")];
const freeSections=[locText("Fluggebiet"),locText("Flugtipp"),locText("Herkunft der Landschaft")];
const wrapIndex=(index,length)=>(index%length+length)%length;
const meter=n=>n.toLocaleString(locText("de-DE"),{maximumFractionDigits:2})+' m';
const metersRounded=n=>Math.round(n).toLocaleString(locText("de-DE"))+' m';
const altitudeLabel=y=>metersRounded(y)+locText(" ü. M.");
const directionLabel=value=>Math.abs(value)<.05?locText("Mitte"):meter(Math.abs(value))+(value<0?' links':' rechts');
const cameraRanges={...CAMERA_LIMITS,pilotTransparency:PILOT_TRANSPARENCY_LIMITS};
const settingRanges={...cameraRanges,...HEAD_LIMITS};
const disabled=(key,s)=>key==='fixedHeight' || (s.view!=='chase' && (key==='reset' || Object.hasOwn(cameraRanges,key)));

function hasFreeLines(course) {
  return freeExitOptions(course).some(exit=>selectedFreeLine(course,exit.id));
}
function setupRows(f) {
  const rows=[['activity',locText("Flugart")]];
  if(f.activity==='free'){
    rows.push(['exit',hasFreeLines(f.course)?locText("Absprung oder Fluglinie"):locText("Absprung")]);
    if(selectedFreeLine(f.course,f.exitId))rows.push(['fixedHeight',locText("Höhenhilfe")]);
    else if(hasHeightAssist(f.course))rows.push(['heightAssist',locText("Höhenhilfe")]);
  }else if(gateRoutesFor(f.course).length>1)rows.push(['route',locText("Torroute")]);
  rows.push(['mode',locText("Schwierigkeit")]);
  rows.push(['back',locText("Zum Flugbriefing")]);
  return rows;
}
function selectedRoute(course) {
  return gateRoutesFor(course).find(route=>route.id===(course.gateRouteId||'klassisch'));
}

function profile(c,course) {
  const glide=course.glideRoute;
  const elevation=Boolean(glide)||course.id==='muerrenfluh';
  const stations=glide?glide.samples:Array.from({length:121},(_,i)=>{
    const d=course.length*i/120;
    return {station:d,d,x:course.routeCenter(d),y:elevation?course.routeAltitude(d):0};
  });
  const at=p=>elevation?-p.y:p.x;
  const groundAt=p=>-course.terrainHeight(p.x,p.d);
  const openings=course.gates.flatMap(gate=>[gate,...(gate.alternates||[])]);
  const vertical=[...stations.map(at),...openings.map(at)];
  if(elevation)vertical.push(...stations.map(groundAt));
  const passages=course.requiredPassages??[];
  for(const p of passages)vertical.push(-p.ceiling);
  const low=Math.min(...vertical),high=Math.max(...vertical);
  const mapX=station=>78+922*station/(glide?glide.planLength:course.length);
  const mapY=v=>409+(v-low)*99/Math.max(32,high-low);
  const path=(fn,color,width)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    stations.forEach((p,i)=>{if(i)c.lineTo(mapX(p.station),mapY(fn(p)));else c.moveTo(mapX(p.station),mapY(fn(p)));});
    c.stroke();
  };
  box(c,42,347,996,194,'#142e35', '#38535d');
  if(glide?.wallSection){
    const from=mapX(glide.wallSection.from),to=mapX(glide.wallSection.to);
    c.fillStyle='#344e62';c.fillRect(from,408,to-from,102);
  }
  if(elevation)path(groundAt,'#e8b484',3);
  path(at,mint,4);
  for(const ring of openings){
    c.beginPath();c.arc(mapX(glide?ring.station:ring.d),mapY(at(ring)),4.4,0,Math.PI*2);
    c.strokeStyle=white;c.lineWidth=2;c.stroke();
  }
  for(const arch of course.arches||[]){
    const x=mapX(arch.d),y=mapY(course.routeCenter(arch.d));
    c.beginPath();c.arc(x,y,13,Math.PI,0);c.lineWidth=3;c.strokeStyle='#fac191';c.stroke();
  }
  const rhine=course.id==='ruinaulta'&&!glide;
  if(rhine){
    const {west,east}=rhineBridge;
    const p=course.geo.toLocal((west[0]+east[0])/2,(west[1]+east[1])/2);
    const x=mapX(p.d),y=mapY(p.x);
    c.fillStyle='#ffc990';c.fillRect(x-3,y-9,6,18);
  }
  for(const p of passages){
    const x=mapX(p.station),y=mapY(-p.ceiling);
    c.fillStyle='#ffc990';c.fillRect(x-6,y-3,12,6);
  }
  let key=locText("Streckenskizze · Kreise markieren Tore");
  if(elevation)key=locText("Höhenprofil · Mint: Fluglinie · Ocker: Gelände · Kreise: Tore");
  else if(rhine)key=locText("Streckenskizze · Kreise: Tore · Strich: Bahnbrücke");
  else if(course.arches?.length)key=locText("Streckenskizze · Tore und zwei Felsbögen");
  if(passages.length)key=locText("Höhenprofil · Mint: Fluglinie · Ocker: Boden · Balken: Brücken");
  if(glide?.wallSection)key+=locText(" · Blau: Felswände");
  fitted(c,key,64,382,954,26,muted,620);
  if(glide){
    label(c,'Start '+altitudeLabel(glide.start.y),65,532,24,white,700);
    label(c,locText("Ziel ")+altitudeLabel(glide.finish.y),772,532,24,white,700);
  }else{
    label(c,locText("Start"),65,532,24,white,700);label(c,locText("Ziel"),962,532,24,white,700);
  }
}

export function createFlightBoard(getSettings,setSetting,resetCamera,returnToStart,selection={}) {
  let flight,twoHands=false,connectedPair=false;
  let onboarding=false,measuringBoth=false,practiceStep=0;
  let page='flight',phase='ready',courseId='',cursor=0,section=0,revision=0;
  let headMessage='',discoveryIndex=0;
  const history=[];
  const atlasPhotos=new Map();
  let atlasRow=0;
  let loadingPhotos=false;
  const places=()=>flight ? discoveriesFor(flight.course.id) : [];
  const canDiscover=()=>flight?.activity==='free' && places().length>0;
  let latched=false,held=0,repeatAt=Infinity;
  function actionsForPhase(){
    if(phase==='ready')return [...phaseActions.ready,...(canDiscover()?[discoveryAction]:[]),settingsAction];
    if(phase==='paused')return [...phaseActions.paused.slice(0,-1),...(canDiscover()?[discoveryAction]:[]),phaseActions.paused.at(-1)];
    if(phase==='finished' || phase==='crashed'){
      const actions=flight?.activity==='free'
        ? [['start',locText("Gleicher Absprung")],...(canDiscover()?[discoveryAction]:[]),['course',locText("Kursauswahl")]]
        : phaseActions.finished;
      return selection.canReplay?.()?[actions[0],['replay',locText("Meinen Flug ansehen")],...actions.slice(1)]:actions;
    }
  }
  function rowsForPage(){
    if(page==='setup' && flight)return setupRows(flight);
    if(page==='settings'){
      const first=phase==='paused'?0:1;
      return [...menus.settings.slice(first,-1),...(canDiscover()?[['smokeEnabled',locText("Rauchzeichen")]]:[]),menus.settings.at(-1)];
    }
    if(page==='end')return endActions;
    return menus[page];
  }
  function show(next,row=0){
    if(next==='headTry')practiceStep=0;
    page=next;cursor=row;headMessage='';revision++;latched=true;held=0;repeatAt=Infinity;
  }
  function enter(next,row=0){history.push({page,cursor});show(next,row);}
  function close(){history.length=0;section=0;onboarding=false;show('flight');}
  function guiding(){return Boolean(headSteps[page])||page==='headTry'||page==='tutorial';}
  function beginOnboarding(){
    history.length=0;onboarding=true;courseId='';measuringBoth=false;
    show('headMeasureNeutral');
  }
  function interruptGuide(){
    if(!guiding())return false;
    close();
    return true;
  }
  function context(nextPhase,id){
    if(phase===nextPhase && courseId===id)return;
    const changed=Boolean(courseId && courseId!==id);
    courseId=id;phase=nextPhase;
    if(changed || page==='flight' || nextPhase==='flying' || nextPhase==='canopy')close();
  }
  function toggle(){if(page==='flight')enter('menu');else close();}
  function openDiscoveries(){
    const id=flight.newDiscoveryIds?.[0]??flight.discoveredIds?.[0];
    discoveryIndex=Math.max(0,places().findIndex(place=>place.id===id));
    enter('discoveries');
  }
  function back(){
    if(onboarding && interruptGuide())return;
    const previous=history.pop();
    if(previous)show(previous.page,previous.cursor);
    else close();
  }
  function openAtlas(){
    if(!loadingPhotos && typeof Image!=='undefined'){
      loadingPhotos=true;
      for(const {id} of courseChoices){
        const image=new Image();
        image.onload=()=>{atlasPhotos.set(id,image);if(page==='atlas')revision++;};
        image.src=new URL('./kursbilder/atlas-'+id+'.webp',import.meta.url).href;
      }
    }
    const current=Math.max(0,courseChoices.findIndex(choice=>choice.id===courseId));
    atlasRow=atlasFirstRow(current,0);
    enter('atlas',current);
  }
  function change(key,direction) {
    const s=getSettings();
    if(disabled(key,s))return;
    if(page==='setup' && phase!=='ready')return;
    if(key==='activity')selection.setActivity(flight.activity==='free'?'gates':'free');
    else if(key==='exit'){
      const exits=freeExitOptions(flight.course),index=exits.findIndex(exit=>exit.id===flight.exitId);
      selection.setExit(exits[wrapIndex(index+direction,exits.length)].id);
    }
    else if(key==='heightAssist')selection.setHeightAssist(!flight.heightAssist);
    else if(key==='route'){
      const routes=gateRoutesFor(flight.course),index=routes.findIndex(route=>route.id===(flight.course.gateRouteId||'klassisch'));
      selection.setRoute(routes[wrapIndex(index+direction,routes.length)].id);
    }else if(key==='mode')setSetting(key,nextFlightMode(s.mode,direction));
    else if(key==='view')setSetting(key,s.view==='first'?'chase':'first');
    else if(key==='smokeEnabled')setSetting(key,s[key]===false);
    else if(key==='sound'||key==='haptics')setSetting(key,!s[key]);
    else if(Object.hasOwn(settingRanges,key)){
      const lim=settingRanges[key];
      setSetting(key,Math.max(lim.min,Math.min(lim.max,Math.round((s[key]+direction*lim.step)*100)/100)));
    }
    revision++;
  }
  function choose(){
    const step=headSteps[page];
    if(step){
      if((page==='headMeasureNeutral'||page==='armMeasureSpan')&&connectedPair&&!twoHands){
        headMessage=pairTrackingHint;
        revision++;
        return;
      }
      const skipSpan=page==='armMeasureSpan'&&!connectedPair;
      const result=selection.calibrateHead?.(skipSpan?'arm-span-skip':step.action);
      if(result==='restart-neutral'){
        show('headMeasureNeutral');
        headMessage=locText("Die Controller haben gewechselt. Lass die Arme wieder an den Hüften hängen und bestätige.");
        return;
      }
      if(result!==true){
        headMessage=typeof result==='string'?result:locText("Haltung kurz halten und den Trigger erneut drücken.");
        revision++;
        return;
      }
      if(page==='headMeasureNeutral')measuringBoth=connectedPair;
      if(step.next){show(page==='headMeasureNeutral'&&!measuringBoth?'headMeasurePitch':step.next);return;}
      back();
      headMessage=locText("Deine Neutralhaltung ist gespeichert.");
      return;
    }
    if(page==='headTry'){
      const start=onboarding;
      close();return start?'start':undefined;
    }
    if(page==='discoveries'){
      const selected=places()[discoveryIndex];
      if(phase==='paused'){back();return;}
      if(selected && selection.prepareDiscovery?.(selected.id)){
        close();
        return 'start';
      }
      return;
    }
    if(page==='info'||page==='tutorial'||page==='about'){back();return;}
    if(page==='atlas'){
      const choice=courseChoices[cursor];
      if(!choice)return;
      if(phase==='finished'||phase==='crashed')returnToStart();
      close();
      if(choice.id!==flight.course.id)selection.selectCourseById?.(choice.id);
      return;
    }
    const item=(page==='flight'?actionsForPhase():rowsForPage())?.[cursor];
    if(!item)return;
    const [key]=item;
    if(key==='info'||key==='tutorial'||key==='about'){section=0;enter(key);}
    else if(key==='discoveries')openDiscoveries();
    else if(key==='start'||key==='next'||key==='replay'){close();return key;}
    else if(key==='course')openAtlas();
    else if(key==='end')enter('end');
    else if(key==='cancel')back();
    else if(key==='endConfirmed'){
      returnToStart();
      close();openAtlas();
    }
    else if(key==='headNeutral'||key==='headMeasureNeutral'||key==='headTry'){
      enter(key);
    }
    else if(key==='menu'||key==='settings'||key==='camera'||key==='head'||key==='headTune'||key==='setup')enter(key);
    else if(key==='resetHead'){
      for(const [name,value] of Object.entries(DEFAULT_HEAD))setSetting(name,value);
      headMessage=locText("Schwelle und Bewegungswege sind auf Standard gesetzt.");
      revision++;
    }
    else if(key==='back')back();
    else if(key==='reset'){if(!disabled(key,getSettings())){resetCamera();revision++;}}
    else change(key,1);
  }
  function move(x,y,now=performance.now()) {
    const strength=Math.max(Math.abs(x),Math.abs(y));
    if(strength<.32){latched=false;held=0;repeatAt=Infinity;return;}
    if(strength<.61)return;
    const vertical=Math.abs(y)>=Math.abs(x),dir=Math.sign(vertical?y:x);
    const rows=rowsForPage(),key=rows?.[cursor]?.[0];
    const numeric=key && Object.hasOwn(settingRanges,key) && !disabled(key,getSettings());
    if(latched){
      if(numeric && !vertical && held===dir && now>=repeatAt){change(key,dir);repeatAt=now+150;}
      return;
    }
    latched=true;
    if(page==='flight'){
      const items=actionsForPhase();
      if(items){cursor=wrapIndex(cursor+dir,items.length);revision++;}
    }else if(page==='atlas'){
      const next=atlasNeighbor(cursor,vertical,dir,courseChoices.length);
      if(next!==cursor){
        cursor=next;atlasRow=atlasFirstRow(cursor,atlasRow);revision++;
      }
    }else if(page==='discoveries' && !vertical && places().length>1){
      discoveryIndex=wrapIndex(discoveryIndex+dir,places().length);revision++;
    }else if(page==='info' && !vertical){section=wrapIndex(section+dir,sections.length);revision++;}
    else if(rows){
      if(vertical){
        headMessage='';
        do{cursor=wrapIndex(cursor+dir,rows.length);}while(disabled(rows[cursor][0],getSettings()));
        revision++;
      }else if(page==='settings'||page==='camera'||page==='headTune'||page==='setup'){
        if(numeric||['mode','view','sound','haptics','smokeEnabled','activity','exit','route','heightAssist'].includes(key))change(key,dir);
        if(numeric){held=dir;repeatAt=now+460;}
      }
    }
  }
  function draw(p,nextPhase,pair,f,loading='',needsCalibration=false,trackingLost=false,preview=null,bothConnected=pair,handMask=3) {
    flight=f;twoHands=pair;connectedPair=bothConnected;
    if(headMessage===pairTrackingHint&&(pair||!connectedPair))headMessage='';
    context(nextPhase,f.course.id);
    const c=p.ctx,s=getSettings(),course=f.course,g=guideFor(course.id);
    const viewKey=handMask===1?'X':handMask===2?'A':'A / X';
    const free=f.activity==='free',mode=FLIGHT_MODES[s.mode].label;
    const freeRoute=free?selectedFreeLine(course,f.exitId):null;
    const glide=!free&&course.glideRoute;
    const alternate=!free&&course.gateRouteId&&course.gateRouteId!=='klassisch';
    const routeName=free?'':course.gateRouteName||selectedRoute(course)?.name||locText("Klassisch");
    const assistance=(glide||freeRoute)?locText("ohne Höhenhilfe"):hasHeightAssist(course)?(free&&!f.heightAssist?locText("ohne Höhenhilfe"):locText("mit Höhenhilfe")):'';
    const len=free?locText("Freiflug · ")+freeExitLabel(course,f.exitId):courseLengthLabel(course)+' · '+course.gates.length+' Tore';
    const items=page==='flight'?actionsForPhase():rowsForPage();
    if(items)cursor=Math.min(cursor,items.length-1);
    const ready=phase==='ready',paused=phase==='paused';
    const step=headSteps[page];
    if((step||page==='headTry') && !trackingLost && !loading){
      const includesSpan=page==='headMeasureNeutral'?connectedPair:measuringBoth;
      const sequence=includesSpan?['headMeasureNeutral','armMeasureSpan','headMeasurePitch','headMeasureRoll']:['headMeasureNeutral','headMeasurePitch','headMeasureRoll'];
      const index=sequence.indexOf(page);
      const title=index>=0?(index+1)+' / '+sequence.length+'   '+step.title:step?.title;
      const pose=page==='armMeasureSpan'?(connectedPair?locText("Strecke beide Arme seitlich auf Schulterhöhe. Halte sie bequem und bestätige."):locText("Ein Controller verbunden. Bestätige, um mit der Kopfkalibrierung fortzufahren.")):
        page==='headMeasurePitch'?locText("Senke den Kopf bequem so weit, wie du für volles Abtauchen nicken möchtest."):
        page==='headMeasureRoll'?locText("Kehre zur Ruhehaltung zurück. Neige ein Ohr bequem zur Schulter."):
        locText("Arme locker neben den Hüften hängen lassen. Schau bequem auf den Helm oder in Flugrichtung.");
      let task='';
      if(page==='headTry'){
        if(!connectedPair && practiceStep===0)practiceStep=1;
        if(preview){
          if(practiceStep===0 && twoHands && Math.min(preview.leftOpen,preview.rightOpen)>.48)practiceStep=1;
          else if(practiceStep===1 && Math.abs(twoHands?preview.armTurn:preview.stickTurn)>.18)practiceStep=2;
          else if(practiceStep===2 && Math.abs(preview.headPitch)>.24)practiceStep=3;
        }
        task=[locText("Öffne beide Arme und beobachte die beiden Flügel."),
          twoHands?locText("Senke eine Hand und beobachte die Kurve."):locText("Bewege den Stick seitlich und beobachte die Kurve."),
          locText("Senke oder hebe den Kopf und beobachte den Gleitwinkel."),
          locText("Du hast die Bewegungen ausprobiert. Teste weiter oder bestätige.")][practiceStep];
      }
      const message=(page==='headMeasureNeutral'||page==='armMeasureSpan')&&connectedPair&&!pair?pairTrackingHint:headMessage;
      headPracticePanel(c,page,step,preview,s,{pose,message,paused,pair,onboarding,connectedPair,title,task,viewKey});
      p.texture.needsUpdate=true;
      return;
    }
    const phaseLabel=ready?locText("Flugbriefing"):paused?locText("Flugpause"):locText("Auswertung");
    const contextName=page==='flight'?phaseLabel:page==='menu'?phaseLabel:
      (menus[page]||page==='tutorial')?locText("Einstellungen"):phaseLabel;
    surface(c,contextName,page==='flight'&&ready?g.place+' · '+g.kind:course.name);
    const title=text=>fitted(c,text,42,139,997,60,white,750);
    const backKey=[locText("Griff"),locText("Zurück")],closeKey=[locText("Stickklick"),locText("Menü schließen")];
    if(trackingLost){
      title(locText("Controller nicht erfasst"));
      paragraph(c,locText("Halte die Controller kurz vor dich, bis das Headset sie wieder erkennt."),44,213,985,130,39,white,650);
      if(paused)paragraph(c,locText("Der Flug ist pausiert. Sobald die Tasten wieder angezeigt werden, kannst du fortsetzen."),44,393,985,118,33,mint,600);
    }else if(loading){
      title(locText("Kurs wird geladen"));paragraph(c,loading,43,203,980,105,42,mint,650);
      paragraph(c,locText("Gelände und Luftbilder werden geladen …"),43,331,974,86,32,muted);
    }else if(page==='atlas'){
      title(locText("Kursauswahl"));
      atlasCards(c,courseChoices,cursor,course.id,guideFor,atlasPhotos,atlasRow);
      dock(c,[[['Stick ↔ ↕',locText("Kurs wählen")],['Trigger',locText("Zum Flugbriefing")],backKey]]);
    }else if(page==='end'){
      title(locText("Flug beenden?"));
      paragraph(c,locText("Dein aktueller Flug endet. Anschließend kannst du einen neuen Kurs wählen."),44,191,574,177,36,white,600);
      phaseChoices(c,endActions,cursor);
      dock(c,[[['Stick ↕',locText("Auswählen")],['Trigger',endActions[cursor][1]],backKey]]);
    }else if(page==='setup'||menus[page]){
      const setup=page==='setup';
      title(setup?locText("Flug anpassen"):page==='menu'?locText("Einstellungen"):page==='settings'?locText("Flugfeedback"):page==='head'?locText("Kalibrierung · Kopf und Arme"):page==='headTune'?locText("Schwelle und Empfindlichkeit"):locText("Kamera"));
      const values={activity:free?locText("Freiflug"):locText("Torflug"),exit:free?freeExitLabel(course,f.exitId):'',route:routeName,heightAssist:f.heightAssist?locText("Ein"):locText("Aus"),fixedHeight:locText("Aus · fest"),mode,view:s.view==='chase'?locText("Verfolger"):locText("Ego"),distance:chaseDistanceLabel(s.distance),pilotTransparency:s.pilotTransparency+' %',height:meter(s.height),side:directionLabel(s.side),sound:s.sound?locText("Ein"):locText("Aus"),haptics:s.haptics?locText("Ein"):locText("Aus"),smokeEnabled:s.smokeEnabled===false?locText("Aus"):locText("Ein")};
      for(const key of Object.keys(HEAD_LIMITS))values[key]=s[key]+'°';
      settingRows(c,items,cursor,values,key=>disabled(key,s));
      const [key,name]=items[cursor];
      const adjustable=!disabled(key,s) && key in values;
      const headHints=(page==='head'||page==='headTune')&&{
        headNeutral:locText("Speichere deine bequeme Haltung für den Geradeausflug."),
        headMeasureNeutral:locText("Ruhehaltung, seitliche Armspanne und Kopfneigung einmessen. Danach folgt die Steuerprobe."),
        headTry:locText("Teste deine Bewegungen in der gewählten Ansicht, bevor du fliegst."),
        headTune:locText("Passe die Schwelle und den Bewegungsweg für jede Achse an."),
        headDeadzone:locText("Erst ab dieser Neigung reagiert der Wingsuit auf deinen Kopf."),
        headPitchTravel:locText("Voller Nickausschlag bei {0}°. Ein kürzerer Weg reagiert stärker.", (s.headDeadzone+s.headPitchTravel)),
        headRollTravel:locText("Volle Kopfunterstützung bei {0}°. Ein kürzerer Weg reagiert stärker.", (s.headDeadzone+s.headRollTravel)),
        resetHead:locText("Stellt die ursprünglichen Werte für Schwelle, Nickweg und Seitneigung wieder her."),
      };
      let freeHint=locText("Vom Absprung wählst du deinen eigenen Flugweg.");
      if(setup && free && key==='exit'){
        if(freeRoute)freeHint=freeRoute.tip;
        else if(hasFreeLines(course))freeHint=locText("Bewege den Stick seitlich, um den Absprung oder eine Fluglinie zu wählen.");
      }
      const hint=key==='smokeEnabled'?locText("Farbiger Rauch markiert besondere Fluglinien. Auch bei ausgeschalteten Zeichen kannst du Orte entdecken."):key==='mode'?FLIGHT_MODES[s.mode].description:headHints?(headMessage||headHints[key]):setup?(free?freeHint:glide?locText("Folge der Torroute ohne Höhenhilfe."):locText("Folge der Route und sammle Treffer.")):
        page==='camera' && s.view!=='chase'?locText("Wähle „Verfolger“, um die Kameraposition einzustellen."):key==='distance'?locText("Schiebe die Kamera in Flugrichtung vor oder hinter die Figur."):key==='pilotTransparency'?locText("0 % zeigt den Anzug vollständig. Bei 100 % wird die Figur ausgeblendet."):'';
      if(hint)paragraph(c,hint,46,484,984,55,28,muted);
      const selectedAction=key==='back'?name:(key==='reset'||key==='resetHead')?locText("Zurücksetzen"):adjustable?locText("Wert ändern"):locText("Öffnen");
      dock(c,[[['Stick ↕',locText("Auswählen")],['Trigger',selectedAction],backKey],
        adjustable?[['Stick ↔',locText("Wert ändern")],closeKey]:[closeKey]]);
    }else if(page==='discoveries'){
      const sites=places(),known=f.knownDiscoveryIds??[],place=sites[discoveryIndex];
      title(locText("Entdeckungen"));
      if(place){
        const count=sites.filter(site=>known.includes(site.id)).length;
        const kind=discoveryStyles[place.category].label;
        const status=known.includes(place.id)?locText("Entdeckt"):locText("Noch offen");
        fitted(c,count+' / '+sites.length+' gefunden',717,139,318,30,mint,660);
        drawDiscoveryMap(c,{x:43,y:172,width:529,height:355},course.id,known,place.id);
        const left=602,width=428;
        fitted(c,kind+' · '+status,left,211,width,27,mint,680);
        paragraph(c,place.name,left,237,width,96,42,white,720);
        paragraph(c,place.hint,left,345,width,116,31,muted,580);
        fitted(c,locText("Absprung · ")+freeExitLabel(course,place.exitId),left,505,width,26,white,620);
      }
      const commands=[['Trigger',paused?locText("Zurück"):locText("Hier abspringen")],backKey];
      if(sites.length>1)commands.unshift(['Stick ↔',locText("Ort wählen")]);
      dock(c,[commands,[closeKey]]);
    }else if(page==='info'){
      const sec=(free&&!freeRoute?freeSections:sections)[section];
      fitted(c,sec,42,138,833,56,white,750);
      box(c,909,96,128,49,'#203c45');
      label(c,(section+1)+' / 3',941,130,27,mint,720);
      fitted(c,len,44,191,980,31,mint,680);
      const info=glide?glideRouteInfo(course):null;
      const pages=free?[freeRoute?.brief??freeLine(course),freeRoute?.tip??freeTip(course),g.reliefCredit||(course.geo?locText("Höhendaten von swisstopo bilden das Relief in diesem Fluggebiet ab."):locText("Diese Landschaft wurde für Gratflug gestaltet."))]:
        [info?.line||(alternate?course.description:g.line),info?.tip||(alternate?locText("Richte dich nach den Markierungen der gewählten Torroute."):g.tip),info?.origin||g.origin];
      const chart=section===0&&!free;
      paragraph(c,pages[section],44,216,991,chart?118:216,chart?33:38);
      if(chart)profile(c,course);
      if(section===2&&g.credit)paragraph(c,g.credit,45,456,980,70,31,mint,650);
      const mapLink=free && !freeRoute && section===0 && places().length>0;
      if(freeRoute?.smokeLabel && section===0)paragraph(c,freeRoute.smokeLabel+(s.smokeEnabled===false?' ist ausgeschaltet.':' zeigt den Einstieg in die engere Variante.')+locText(" Du kannst deinen Flugweg frei wählen."),45,426,980,90,29,mint,600);
      else if(freeRoute && section===0)fitted(c,locText("Absprung · ")+freeStartLabel(course,f.exitId),45,426,980,29,mint,620);
      else if(freeRoute?.recommendedMode && section===1)fitted(c,locText("Empfohlene Schwierigkeit · ")+FLIGHT_MODES[freeRoute.recommendedMode].label,45,478,980,29,mint,620);
      else if(mapLink)paragraph(c,locText("Rauch zeigt besondere Fluglinien. Fliege am Ort vorbei und folge dem Gelände."),45,426,980,90,29,mint,600);
      dock(c,[[['Stick ↔',locText("Blättern")],['Trigger',locText("Zurück")],backKey],[closeKey]]);
    }else if(page==='about'){
      title(locText("Über Gratflug & Kontakt"));
      paragraph(c,locText("Gratflug speichert Einstellungen und Entdeckungen auf deinem Gerät. Dein Replay bleibt im aktuellen Tab."),46,190,960,90,31,white);
      paragraph(c,locText("Datenschutz, Credits und öffentliches Feedback auf GitHub findest du unter „Über Gratflug & Kontakt“ im Browser-Menü."),46,316,960,110,31,muted);
      dock(c,[[['Trigger',locText("Zurück")],backKey],[closeKey]]);
    }else if(page==='tutorial'){
      title(locText("Anleitung"));
      const steps=pair?[
        [locText("Start"),locText("Arme seitlich hängen lassen. Bequem sitzen und mit dem Trigger starten.")],
        [locText("Flügelweite"),locText("Breite die Arme seitlich aus, um die Flügel zu öffnen. An der Hüfte gleitest du am schnellsten.")],
        [locText("Gleitwinkel"),locText("Kopf senken zum Abtauchen. Kopf heben zum Abfangen.")],
        [locText("Kurven"),locText("Senke die Hand auf der Kurvenseite. Ein leicht geneigter Kopf unterstützt diese Kurve.")],
      ]:[
        [locText("Start"),locText("Bequem sitzen und mit dem Trigger starten.")],
        [locText("Gleitwinkel"),locText("Kopf senken zum Abtauchen. Kopf heben zum Abfangen. Der Stick kann beides übernehmen.")],
        [locText("Kurven"),locText("Lenke mit dem Stick nach links oder rechts. Mit dem Kopf steuerst du den Gleitwinkel.")],
      ];
      steps.forEach(([name,detail],i)=>{
        const y=164+i*72;
        c.fillStyle='#35515a';c.fillRect(44,y+3,984,2);
        label(c,name,44,y+39,29,mint,680);
        paragraph(c,detail,283,y+8,747,62,29);
      });
      const chute=pair?locText("Beide Sticks gleichzeitig drücken, um den Schirm zu ziehen."):locText("Mit einem Controller öffnet B rechts oder Y links den Schirm.");
      paragraph(c,(free?'':glide?locText("Im Zielring öffnet der Schirm. "):locText("Am Ziel öffnet der Schirm. "))+chute,44,464,986,72,29,muted);
      dock(c,[[['Trigger',locText("Zurück")],backKey],connectedPair?[[locText("Beide Sticks"),locText("Abbrechen")]]:[]]);

    }else if(items){
      const column=572;
      if(ready){
        title(course.name);
        fitted(c,free?locText("Freiflug · ")+freeExitLabel(course,f.exitId):locText("Torflug · ")+len,44,204,column,31,mint,700);
        const brief=free?(freeRoute?.brief??freeLine(course)):alternate?course.description:g.brief;
        paragraph(c,brief,44,222,column,134,33);
        fitted(c,[mode,routeName,assistance].filter(Boolean).join(' · '),44,393,column,28,white,680);
        if(freeRoute){
          fitted(c,freeRoute.smokeLabel?locText("Ohne Tore · Rauch optional"):locText("Ohne Tore · Schirm selbst ziehen"),44,428,column,26,muted);
        }else if(glide){
          fitted(c,locText("Absprung ")+altitudeLabel(glide.start.y)+' · '+metersRounded(glide.start.y-course.terrainHeight(glide.start.x,glide.start.d))+locText(" über Grund"),44,428,column,26,muted);
        }else if(!free&&!alternate&&g.modeHint&&s.mode!=='beginner'){
          paragraph(c,g.modeHint,44,409,column,55,24,muted);
        }
        paragraph(c,locText("VR-Flug kann Übelkeit auslösen. Starte im Sitzen und pausiere bei Unwohlsein."),44,479,column,58,24,'#f4d69b',570);
      }else if(paused){
        title(locText("Flugpause"));
        const desc=f.pausedFrom==='canopy'?locText("Dein Schirmflug ist pausiert."):freeRoute?locText("Freiflug · ")+freeRoute.label:free?locText("Dein Freiflug ist pausiert."):locText("Dein Torflug ist pausiert.");
        paragraph(c,desc,44,180,column,100,38,mint,650);
        paragraph(c,resultStats(f),44,296,column,107,33);
        if(pair&&needsCalibration)paragraph(c,locText("Arme seitlich hängen lassen. Beim Weiterfliegen kalibriert der Trigger deine Haltung."),44,413,column,108,27,'#f4d69b',610);
      }else{
        const report=flightResult(f);
        title(report.title);
        const practice=freeBridgeResult(f);
        const found=free && places().find(place=>f.newDiscoveryIds?.includes(place.id));
        if(practice){
          paragraph(c,resultStats(f),44,167,column,60,24,mint,670);
          if(report.description)paragraph(c,report.description,44,225,column,51,23);
          fitted(c,practice.summary,44,306,column,27,mint,700);
          practice.openings.forEach((opening,i)=>{
            const x=44+i*288;
            fitted(c,opening.name,x,343,270,25,white,680);
            drawPassagePlot(c,{x,y:357,width:270,height:132},opening);
            fitted(c,opening.status,x,518,270,23,muted,610);
          });
          if(found)fitted(c,locText("Neu entdeckt · ")+found.name,44,543,column,23,mint,650);
        }else{
          paragraph(c,resultStats(f),44,183,column,108,35,mint,670);
          if(report.description)paragraph(c,report.description,44,310,column,122,31);
          if(found)paragraph(c,locText("Neu entdeckt · ")+found.name,44,448,column,77,31,mint,700);
        }
      }
      phaseChoices(c,items,cursor);
      const action=items[cursor][1];
      const row2=paused?[[locText("Griff"),locText("Weiterfliegen")],[viewKey,locText("Ansicht wechseln")]]:
        [...(handMask&2?[['B',locText("Nächster Kurs")]]:[]),...(handMask&1?[['Y',locText("Vorheriger Kurs")]]:[]),[viewKey,locText("Ansicht wechseln")]];
      dock(c,[[['Stick ↕',locText("Auswählen")],['Trigger',action],[locText("Stickklick"),locText("Einstellungen")]],row2]);
    }
    p.texture.needsUpdate=true;
  }
  return {beginOnboarding, interruptGuide, get guiding(){return guiding();},get onboarding(){return onboarding;},get previewingHead(){return page==='headTry'||Boolean(headSteps[page]);},get measuringHead(){return Boolean(headSteps[page]);},get active(){return page!=='flight';},get page(){return page;},get revision(){return revision;},context,toggle,back,close,move,choose,draw};
}
