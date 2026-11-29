import {t as locText} from './i18n.mjs';
import {freeExitLabel} from './free-flight.mjs';
import {COURSES, courseDistance, flightDistance} from './flight.mjs';
import {guideFor} from './course-text.mjs';
export {guideFor};

export async function loadCourseModel(id) {
  switch (id) {
    case 'muerrenfluh': return (await import('./muerren-course.mjs')).muerrenCourse;
    case 'oeschinensee': return (await import('./oeschinensee-course.mjs')).oeschinenseeCourse;
    case 'caille': return (await import('./caille-course.mjs')).cailleCourse;
    case 'big-bend': return (await import('./big-bend-course.mjs')).bigBendCourse;
    case 'etretat': return (await import('./etretat-course.mjs')).etretatCourse;
    case 'viamala': return (await import('./viamala-course.mjs')).viamalaCourse;
    case 'ruinaulta': return (await import('./ruinaulta-course.mjs')).ruinaultaCourse;
    default: return COURSES.find(course => course.id === id);
  }
}

const kilometers = new Intl.NumberFormat(locText("de-DE"), {maximumFractionDigits: 2});
export function courseLengthLabel(course) {
  const length = courseDistance(course, course.length);
  return length < 1000 ? Math.round(length)+' m' : kilometers.format(length/1000)+' km';
}

const freeGuides = {
  silbergrat: [locText("Erkunde das offene Alpental und die Hänge über dem Fluss."), locText("Fluss und Bergkämme helfen dir beim freien Drehen, die Orientierung zu behalten.")],
  feuerschlund: [locText("Fliege am ersten Felsbogen links außen vorbei oder lenke schräg nach rechts durch die Öffnung."), locText("Der violette Rauch markiert den ersten Bogen. Halte für die Umfliegung früh nach links und lass dem Fels seitlich Platz.")],
  muerrenfluh: [locText("Entdecke die Felskante und das weite Lauterbrunnental aus der Luft."), locText("Verfolge am Hang, wie weit unter dir sich der Talboden öffnet.")],
  viamala: [locText("Wähle deine Linie zwischen den Wänden über dem Hinterrhein."), locText("Wähle Kurvenwechsel für die kurze Übung. Folge dem Fluss durch beide Bögen bis zur helleren Talöffnung.")],
  oeschinensee: [locText("Erkunde den See und die Felsstufen oberhalb des Nordufers."), locText("Richte den Schirm früh auf das Westufer. Am See setzt du im Wasser auf.")],
  caille: [locText("Erkunde die beiden Brücken und die bewaldeten Hänge über den Usses."), locText("Wähle Seitlicher Übungsanflug und lenke so ein, dass sich die Öffnungen decken. Die Auswertung zeigt den Durchflugpunkt für jede Brücke.")],
  'big-bend': [locText("Ziehe an der Westwand entlang oder drehe früher über den Virgin River aus."), locText("Bernstein markiert die Wandlinie. Türkis zeigt die weite Ausfahrt. Am Schirm hilft der helle Kiesstreifen bei der Orientierung.")],
  etretat: [locText("Fliege an der Aiguille entlang oder wähle den weiteren Bogen über der Bucht."), locText("Der Kiesstrand liegt hinter der Nadel. Steuere unter dem Schirm auf den Strand, wenn du trocken landen willst.")],
  ruinaulta: [locText("Erkunde den Rheinbogen bei Conn, die Kiesbänke und die Isla-Bella-Brücke."), locText("Wähle Rheinbogen bei Conn. Bernstein markiert die Kiesbank innen, Türkis den Blick an der Außenwand.")]
};
export function freeLine(course) { return freeGuides[course.id][0]; }
export function freeTip(course) { return freeGuides[course.id][1]; }
export function freeBrief(course, exitId) { return freeExitLabel(course,exitId)+' · '+freeLine(course); }
export {supportsHeightAssist as hasHeightAssist} from './free-flight.mjs';

export function courseHeightLoss(course) {
  const {start,finish}=course.glideRoute;
  return Math.round(start.y-finish.y);
}

export function glideRouteInfo(course) {
  const {start,finish,wallSection}=course.glideRoute;
  const meters=y=>Math.round(y).toLocaleString(locText("de-DE"))+' m';
  if(course.id==='muerrenfluh'){
    return {
      line:locText("Vom Luftstart auf {0} ü. M. führt die Linie an der Schulter vorbei und nach links ins Lauterbrunnental. Der Zielring öffnet den Schirm auf {1} ü. M.",meters(start.y),meters(finish.y)),
      tip:locText("Öffne vor der Schulter die Flügel und drehe im freien Tal nach links. Fange vor dem Zielring ab. Steuere unter dem Schirm zum hellen Landekreis."),
      caption:locText("Das Profil folgt dem Bogen der Schulterlinie. Es zeigt die Höhe der Spiellinie und das Gelände direkt darunter."),
      origin:locText("Relief und Luftbild stammen von swisstopo. Die Schulterlinie, ihre Tore und die Landewiese wurden für Gratflug gewählt. Die benachbarte Seilbahn bleibt eine Orientierungshilfe.")
    };
  }
  if(course.id==='caille'){
    const [first,second]=course.requiredPassages;
    return {
      line:locText("Vom Luftstart auf {0} ü. M. führt die Linie durch zwei Öffnungen. Zuerst kommt die Brücke {1}, dann die Brücke {2}. Der Zielring auf {3} ü. M. löst den Schirm aus.",meters(start.y),first.name,second.name,meters(finish.y)),
      tip:locText("Halte die Arme schmal und senke den Kopf im Anflug. Öffne an Tor 5 die Flügel und hebe den Kopf zum Abfangen. Am Schirm sanft links zum Landekreis lenken."),
      caption:locText("Mint zeigt die Spiellinie, Ocker den Boden. Die beiden Brückenmarken zeigen die Unterkante am jeweiligen Durchflug."),
      origin:locText("Gelände, Luftbild und Brückenachsen stammen vom französischen IGN. Die Brückenkörper sind rekonstruiert. Luftstart, Torlinie und Landefeld sind für Gratflug gesetzt.")
    };
  }
  if(['oeschinensee','etretat','big-bend'].includes(course.id)){
    const guide=guideFor(course.id);
    const datum=course.id==='big-bend'?' NAVD88.':course.id==='etretat'?' IGN69.':locText(" ü. M.");
    return {...guide,line:guide.line+locText(" Der Zielring öffnet den Schirm auf ")+meters(finish.y)+datum};
  }
  if(course.id==='viamala'){
    const walls=meters(wallSection.to-wallSection.from);
    return {
      line:locText("Vom virtuellen Luftstart auf {0} ü. M. führt die Linie hinunter zum Hinterrhein. Auf {1} ragt das Gelände durchgehend auf beiden Seiten über die Fluglinie. Der Zielring liegt auf {2} ü. M.",meters(start.y),walls,meters(finish.y)),
      tip:locText("Senke den Kopf im ersten Bogen leicht und halte die Arme schmal. Hebe nach Tor 4 den Kopf und öffne die Flügel. Der karierte Zielring öffnet den Schirm. Der helle Kreis zeigt den Landeplatz."),
      caption:locText("Im markierten Abschnitt ragt das Gelände auf jeder Seite mindestens {0} über die Fluglinie, höchstens {1} seitlich entfernt. Mit dem Regler kannst du jeden Querschnitt ansehen.",meters(wallSection.rise),meters(wallSection.reach)),
      origin:locText("Schluchtrelief und Luftbild stammen von swisstopo. Luftstart, Tore und Landefeld der Felslinie wurden für das Spiel gesetzt.")
    };
  }
  return {
    origin:locText("Höhendaten und Luftbild von swisstopo bilden den Rheinbogen ab. Luftstart, Tore und Zielring der Hochlinie wurden für das Spiel gesetzt."),
    line:locText("Vom virtuellen Luftstart auf {0} ü. M. führt die Torlinie hinunter in die Rheinschlucht. Der karierte Zielring liegt auf {1} ü. M.",meters(start.y),meters(finish.y)),
    tip:locText("Richte dich früh auf die nächste Öffnung aus. Weite Umwege und enge Kurven kosten Höhe. Beim Durchflug durch den Zielring öffnet der Schirm automatisch. Am Schirm zeigt dir ein heller Kreis die Kiesbank."),
    caption:locText("Das Luftbild zeigt die Torlinie von oben. Im Höhenprofil siehst du die Höhe der Spiellinie und das Gelände darunter.")
  };
}

export function canopyOpeningLabel(open) {
  if(open<.22)return locText("Schirm wird ausgezogen …");
  if(open<.83)return locText("Kappe füllt sich …");
  return locText("Außenzellen füllen sich …");
}

// A missed finish with little height left calls for a manual deployment.
export function needsCanopyPrompt(flight) {
  const reserve=flight.course?.canopyPromptClearance??(flight.course?.id==='oeschinensee'?150:undefined);
  return flight.activity === 'gates' && flight.phase === 'flying' && Boolean(flight.finishMissed) &&
    Number.isFinite(flight.clearance) && flight.clearance <= reserve;
}

export function targetLabel(flight) {
  if (needsCanopyPrompt(flight)) return locText("Ziel verfehlt · Schirm ziehen");
  if (flight.phase === 'canopy') {
    const status=flight.canopy.open < 1 ? canopyOpeningLabel(flight.canopy.open) : locText("Schirmflug");
    return (flight.activity==='free'||flight.course.glideRoute) && flight.boundaryWarning ? status+' · Gebietsrand' : status;
  }
  if (flight.activity==='free') return flight.boundaryWarning?locText("Gebietsrand · ins Fluggebiet eindrehen"):'';
  if (flight.course.glideRoute && flight.boundaryWarning) return locText("Gebietsrand · zurück zur Torlinie");
  if (flight.course.glideRoute && flight.finishMissed) {
    const goal=flight.course.glideRoute.finish;
    const range=Math.hypot(flight.x-goal.x,flight.y-goal.y,flight.d-goal.d);
    return locText("Ziel erneut anfliegen · ")+Math.round(range)+' m';
  }
  const gate = flight.course.gates[flight.passed];
  const target = gate ? locText("Tor ")+(flight.passed+1)+(gate.alternates?.length ? ' · freie Wahl' : '') : locText("Ziel");
  if (flight.course.glideRoute) {
    const point=gate??flight.course.glideRoute.finish;
    const range=Math.hypot(point.x-flight.x,point.y-flight.y,point.d-flight.d);
    const bridge=gate&&flight.course.requiredPassages?.find(p=>Math.abs(p.station-gate.station)<8);
    return (bridge?bridge.name:target)+' · '+Math.round(range)+' m';
  }
  const station = gate?.station ?? courseDistance(flight.course, gate?.d ?? flight.course.length);
  return target+' · '+Math.max(0, Math.round(station-flightDistance(flight)))+' m';
}

export function resultStats(flight) {
  const time = flight.elapsed.toLocaleString(locText("de-DE"), {maximumFractionDigits: 1});
  if (flight.activity==='free') {
    const drop=Math.round(flight.freeDrop);
    return Math.round(flight.freeDistance).toLocaleString(locText("de-DE"))+' m Flugstrecke · '+
      Math.abs(drop).toLocaleString(locText("de-DE"))+' m '+(drop<0?locText("Höhengewinn"):locText("Höhenverlust"))+' · '+time+' s Wingsuitflug';
  }
  if (flight.course.glideRoute) {
    const flown=Math.round(flight.freeDistance).toLocaleString(locText("de-DE"));
    const passages=flight.course.requiredPassages;
    const count=passages?locText("Unterflüge ")+flight.passageIndex+'/'+passages.length+' · ':'';
    return count+flight.hits+'/'+flight.course.gates.length+' Tore · '+time+' s Wingsuitflug · '+flown+' m Flugstrecke';
  }
  const distance = Math.round(flightDistance(flight)).toLocaleString(locText("de-DE"));
  return flight.hits+'/'+flight.course.gates.length+' Tore · '+time+' s Wingsuitflug · '+distance+' m ab Start';
}
