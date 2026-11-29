import {t as locText} from './i18n.mjs';
import {guideFor,courseLengthLabel,loadCourseModel,freeLine,freeTip,hasHeightAssist,glideRouteInfo} from './course-guide.mjs';

import {readFlightOptions,writeFlightOptions} from './flight-options.mjs';
import {freeExitLabel,freeStartLabel,selectedFreeLine} from './free-flight.mjs';
import {FLIGHT_MODES} from './flight-modes.mjs';
import {discoveriesFor} from './discoveries.mjs';
import {discoveryStyles} from './discovery-map.mjs';
import {withGateRoute} from './gate-routes.mjs';

const options=readFlightOptions(new URLSearchParams(location.search));
const root=document.querySelector('main');
const suggested=new URLSearchParams(location.search).get('kurs');
const id=root.dataset.course||(suggested==='feuerschlund'?'feuerschlund':'silbergrat');
const guide=guideFor(id);
const returnLink=document.getElementById('back-to-course');
const requestedName=guide.name;
returnLink.href=writeFlightOptions(new URL('./?kurs='+id,location.href),options).href;
returnLink.lastElementChild.textContent=locText("Zum Flugbriefing");
returnLink.setAttribute('aria-label',locText("Zum Flugbriefing für ")+requestedName);
document.querySelector('h1').textContent=requestedName;
document.title=requestedName+' · Kursinfo | Gratflug';
for(const node of root.querySelectorAll('[data-guide]')){
  const text=guide[node.dataset.guide];
  if(text)node.textContent=text;
}
for(const node of root.querySelectorAll('[data-for]'))node.hidden=node.dataset.for!==id;
const archPhoto=document.querySelector('[data-arch-photo]');
if(archPhoto && id==='feuerschlund')archPhoto.src='kursbilder/feuerschlund-bogen.webp';

function discoveryDirectory(course) {
  const places=discoveriesFor(course.id);
  if(!places.length)return null;
  const section=document.createElement('section');
  const title=document.createElement('h2');
  title.id='entdeckungen';
  title.textContent=locText("Entdeckungen");
  section.setAttribute('aria-labelledby',title.id);
  const list=document.createElement('ul');
  list.className='discovery-directory';
  for(const place of places){
    const row=document.createElement('li');
    const link=document.createElement('a');
    const details=document.createElement('span');
    const url=writeFlightOptions(new URL('./?kurs='+course.id,location.href),{...options,exitId:place.exitId});
    url.searchParams.set('entdeckung',place.id);
    row.dataset.discovery=place.id;
    link.href=url.href;
    link.textContent=place.name;
    details.textContent=discoveryStyles[place.category].label+' · Absprung '+freeExitLabel(course,place.exitId);
    row.append(link,details);
    list.append(row);
  }
  section.append(title,list);
  return section;
}

try{
  const base=await loadCourseModel(id);
  const free=options.activity==='free';
  const course=free?base:withGateRoute(base,options.routeId);
  root.querySelector('[data-length]').textContent=courseLengthLabel(course);
  root.querySelector('[data-gates]').textContent=String(course.gates.length);
  const variant=course.gateRouteId && course.gateRouteId!=='klassisch';
  if (free) {
    const line=selectedFreeLine(course,options.exitId);
    if (line && options.heightAssist) returnLink.href=writeFlightOptions(new URL(returnLink.href),{...options,heightAssist:false}).href;
    root.querySelector('.page-name').textContent=line?locText("Freiflug · ")+line.label:locText("Freiflug · Kursinfo");
    root.querySelector('[data-guide="brief"]').textContent=line?.brief ?? freeLine(course);
    root.querySelector('[data-guide="line"]').textContent=line
      ? locText("Du steuerst die Linie selbst.")+(line.smokeLabel?' '+line.smokeLabel+' markiert rechts den Einstieg in die engere Variante. Die Rauchzeichen kannst du in den Einstellungen ausschalten.':' Orientiere dich am Verlauf der Rinne.')
      : locText("Die Absprünge sind virtuelle Luftstarts. Du beginnst bereits im Gleiten und wählst deine Richtung selbst. Am Rand des Fluggebiets erscheint ein Hinweis zum Eindrehen.");
    root.querySelector('[data-guide="tip"]').textContent=line?line.tip+' Wir empfehlen die Schwierigkeit '+FLIGHT_MODES[line.recommendedMode].label+'.':freeTip(course);
    const length=root.querySelector('[data-length]'), gates=root.querySelector('[data-gates]');
    length.previousElementSibling.textContent=locText("Absprung");length.textContent=freeStartLabel(course,options.exitId);
    gates.previousElementSibling.textContent=locText("Gleitflug");
    gates.textContent=!line && hasHeightAssist(course) && options.heightAssist?locText("Mit Höhenhilfe"):locText("Ohne Höhenhilfe");
    const routeSection=root.querySelector('[aria-labelledby="fluglinie"]');
    const directory=discoveryDirectory(course);
    if(directory)routeSection.before(directory);
    routeSection.querySelector('h2').textContent=line?line.label:locText("Fluggebiet");
    const reference=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent=id==='big-bend'?locText("Höhenprofil der Wandlinie ansehen"):id==='oeschinensee'||id==='etretat'?locText("Höhenprofil der Außenlinie ansehen"):locText("Karte und Profil der Torroute ansehen");
    reference.append(summary);
    for(const item of [...routeSection.children]) if(item.matches('figure,.technical'))reference.append(item);
    routeSection.append(reference);
  } else if (course.glideRoute) {
    const info=glideRouteInfo(course);
    root.querySelector('.page-name').textContent=(course.gateRouteName??locText("Torflug"))+' · Kursinfo';
    root.querySelector('[data-guide="brief"]').textContent=course.description;
    for (const key of ['line','tip','caption','origin']) root.querySelector('[data-guide="'+key+'"]').textContent=info[key];

  } else if (variant) {
    root.querySelector('.page-name').textContent=(course.gateRouteName??locText("Torflug"))+' · Kursinfo';
    root.querySelector('[data-guide="brief"]').textContent=course.description;
    root.querySelector('[data-guide="line"]').textContent=locText("Im Basaltslalom wechseln die Tore die Schluchtseite. Über dem Lavastrom führt die Linie durch die beiden Basaltbögen.");
    root.querySelector('[data-guide="tip"]').textContent=locText("Leite den Richtungswechsel schon beim Durchfliegen des vorherigen Tors ein.");
    root.querySelector('[data-guide="caption"]').textContent=locText("Die Linie verbindet die 16 Stationen des Basaltslaloms. Die beiden Bögen sind am unteren Kartenrand markiert.");
  }
  const map=document.getElementById('spiel-karte');
  if(map){
    const {drawGameMap}=await import('./spielkurs-karte.mjs');
    drawGameMap(course,map,document.getElementById('spiel-position'),document.getElementById('spiel-readout'));
  }
}catch(error){
  const output=document.getElementById('spiel-readout');
  if(output)output.textContent=locText("Die Streckengrafik konnte nicht geladen werden. Die Fluglinie ist oben beschrieben.");
  console.warn(locText("Kursinfo"),error);
}
