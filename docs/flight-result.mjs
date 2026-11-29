import {t as locText} from './i18n.mjs';
import {impactReport} from './settings.mjs';

export function freeBridgeResult(flight){
  const passages=flight.course?.requiredPassages;
  if(flight.activity!=='free'||!passages?.length||!passages.every(p=>p.opening))return null;
  const hits=flight.freePassages??[];
  const complete=passages.every((p,i)=>hits[i]?.id===p.id);
  const summary=complete?locText("Doppelpassage geschafft")
    : hits.length===2?locText("Beide Öffnungen durchflogen · Reihenfolge verfehlt")
    : hits.length===1?locText("Eine von zwei Öffnungen durchflogen"):locText("Keine Öffnung durchflogen");
  const openings=passages.map(({id,name,opening})=>{
    const point=hits.find(p=>p.id===id);
    let status=locText("Verfehlt");
    if(point){
      const {floor,roof}=opening.at(point.along);
      const h=(point.y-floor)/(roof-floor), middle=opening.halfWidth*.25;
      const side=point.along< -middle?locText("Links"):point.along>middle?locText("Rechts"):locText("Mittig");
      const height=h<.38?'tief':h>.62?'hoch':locText("mittlere Höhe");
      status=side+' · '+height;
    }
    return {id,name,profile:opening.profile,point,status};
  });
  return {complete,summary,openings};
}

export function flightResult(flight) {
  const {canopy,impact}=flight;
  if(impact?.surface==='water'){
    if(flight.course?.id==='big-bend')return canopy?.outcome==='water'
      ? {title:locText("Wasserlandung"),description:locText("Du bist mit offenem Schirm im Virgin River aufgesetzt. Der helle Kreis markiert die trockene Kiesbank.")}
      : {title:locText("Aufprall im Wasser"),description:locText("Öffne den Schirm früher und steuere zur Kiesbank im Flussbogen.")};
    if(flight.course?.id==='etretat')return canopy?.outcome==='water'
      ? {title:locText("Wasserlandung"),description:locText("Du bist mit offenem Schirm in der Bucht aufgesetzt. Der Kiesstrand bietet ein trockenes Ziel.")}
      : {title:locText("Aufprall im Wasser"),description:locText("Öffne den Schirm früher und richte dich auf den Kiesstrand aus.")};
    return canopy?.outcome==='water'
      ? {title:locText("Wasserlandung"),description:locText("Du bist mit offenem Schirm im See aufgesetzt. Richte den Schirm beim nächsten Flug auf die Landewiese aus.")}
      : {title:locText("Aufprall im Wasser"),description:locText("Öffne den Schirm früher und richte dich auf die Wiese am Westufer aus.")};
  }
  if(flight.phase==='crashed'){
    const {title,tip}=impactReport(impact,flight.course);
    if(!canopy)return {title,description:tip};
    const description=impact?.kind==='lava'?locText("Wähle am Schirm eine Linie neben dem Lavastrom.")
      : impact?.surface==='bridge'?locText("Öffne den Schirm mit mehr Abstand zur Brücke.")
      : impact?.surface==='wall'||impact?.surface==='arch'?locText("Gib dem Schirm beim Eindrehen mehr Abstand zum Fels.")
      :locText("Für eine sanfte Landung braucht der Schirm Zeit zum Öffnen.");
    return {title,description};
  }
  if (flight.course?.id==='big-bend' && canopy?.outcome==='landed'){
    const {landing}=flight.course.glideRoute;
    const inCircle=Math.hypot(flight.x-landing.x,flight.d-landing.d)<=landing.radius;
    return {title:locText("Trocken gelandet"),description:inCircle
      ? locText("Du bist auf der Kiesbank im Landekreis aufgesetzt.")
      : locText("Du bist auf trockenem Boden aufgesetzt. Der helle Kreis markiert die Kiesbank.")};
  }
  if (flight.freeEnd==='boundary') return {title:locText("Fluggebiet verlassen"),description:locText("Du hast den Rand des modellierten Geländes erreicht.")};
  if (flight.activity==='free') {
    if (canopy?.outcome==='landed') return {title:locText("Gelandet"),description:locText("Die Flugwerte reichen bis zur Schirmöffnung.")};
    return {title:locText("Freiflug beendet"),description:locText("Die Flugwerte reichen bis zur Schirmöffnung.")};
  }
  const reached=canopy?.reason==='finish', landed=canopy?.outcome==='landed';
  const passages=flight.course?.requiredPassages;
  if(reached && passages){
    if(flight.passageIndex<passages.length)return {title:locText("Doppelpassage verfehlt"),description:locText("Der Zielring ist erreicht. Für die Doppelpassage zählen beide Unterflüge in Reihenfolge.")};
    return {title:landed?locText("Doppelpassage · gelandet"):locText("Doppelpassage geschafft"),description:landed?locText("Beide Brücken unterflogen und am Schirm gelandet."):locText("Beide Brücken unterflogen und den Zielring erreicht.")};
  }
  if (landed) return {title:locText("Gelandet"),description:reached?locText("Ziel erreicht."):locText("Schirm vor dem Ziel geöffnet.")};
  return reached
    ? {title:locText("Ziel erreicht"),description:locText("Der Schirm hat am Kursende geöffnet.")}
    : {title:locText("Schirm vor dem Ziel geöffnet"),description:''};
}
