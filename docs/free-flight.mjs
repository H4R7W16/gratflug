import {t as locText} from './i18n.mjs';
// Free flight uses local world metres. The recorded headings only set the
// initial velocity; no navigation reference is consulted by the aerodynamics.
// Each exit gives label, x, d, height over the sampled surface, and initial yaw in degrees.
const exits={
  silbergrat:{hoch:[locText("Hoher Talgrat"),323,-70,248,-18.5],passage:[locText("Flussbogen"),-75,300,95,4.5]},
  feuerschlund:{hoch:[locText("Kraterrand"),-381,120,265,26],passage:[locText("Erster Felsbogen"),-66,670,68,0]},
  muerrenfluh:{hoch:[locText("Hang über Mürren"),250,-250,82,-12.7],passage:[locText("Felskante"),0,360,53,0]},
  viamala:{hoch:[locText("Westflanke"),-658,-110,128,32.8],passage:[locText("Schluchteingang"),94,145,68,-36.8],kurvenwechsel:[locText("Kurvenwechsel"),-164,550,134.05,159.9]},
  ruinaulta:{hoch:[locText("Höhe bei Conn"),-597,160,290,52],passage:[locText("Brückenanflug"),-303,385,68,55.6],rheinbogen:[locText("Rheinbogen bei Conn"),-155,250,182.7,-8]},
};

// A named line can share an existing exit or use its own surveyed air start.
const namedLines={
  muerrenfluh:[{
    id:'suedtraverse', label:locText("Südtraverse"), exitId:'hoch', recommendedMode:'advanced',
    brief:locText("Schwenke rechts über den Wiesenhang. Folge der Felswand mit dem Tal zu deiner Linken."),
    tip:locText("Die engere Variante schneidet den rechten Wandvorsprung. Im Auslauf links ins offene Tal drehen und den Schirm ziehen."),
    smokeLabel:locText("Violetter Rauch"),
  }],
  viamala:[{
    id:'ostwand', label:locText("Ostwand"), exitId:'passage', recommendedMode:'beginner',
    brief:locText("Links in die Schlucht, dann im Rechtsbogen an der Ostwand entlang. Hinter der Felsnase führt die Linie zurück nach links."),
    tip:locText("Für die engere Variante den rechten Vorsprung etwas tiefer anfliegen. Wenn sich der Blick über den Fluss öffnet, aufrichten und den Schirm ziehen."),
    smokeLabel:locText("Violetter Rauch"),
  },{
    id:'westrinne', label:locText("Westrinne"), recommendedMode:'beginner',
    start:[locText("Oberer Rinneneinstieg"),-1470,521.44225549,11.96675346,104.79825132],
    brief:locText("Du startest tief zwischen den Flanken. Folge der abfallenden Rinne, bis sich der Blick auf den Hinterrhein öffnet."),
    tip:locText("Halte die Mitte der Rinne. Ziehe am Talausgang vor dem Fluss den Schirm. Fliege erst links am Hang entlang, dann im Rechtsbogen zur hellen Kiesbank."),
  }],
};

// Regional DEM bounds in LV95. The distant-only mountain backdrop has no
// matching contact surface. Keep a margin inside the outer vertex row of each
// runtime grid without eagerly importing the other courses' elevation payloads.
const surveyed={
  muerrenfluh:[2632001,1153001,2637985,1158985],
  viamala:[2752201,1168401,2754969,1171993],
  ruinaulta:[2740993,1183873,2746241,1187777],
};
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const gravity=9.81, trimAngle=-Math.atan(1/2.8);
const polars={
  beginner:{trim:44,bank:.93,rollRate:2.5,response:3.5,attack:.50,bankSupport:.48},
  advanced:{trim:44,bank:1.18,rollRate:3.6,response:3.5,attack:.50,bankSupport:.48},
  extreme:{trim:52,bank:1.36,rollRate:5.2,response:5,attack:.82,bankSupport:.61},
};
// Keep small corrections precise while reserving the full authority for a
// deliberate large input. The same curve drives guided and unpowered flight.
export const extremeCommand=value=>value*(.68+.32*value*value);
const neutralLift=gravity*Math.cos(trimAngle),neutralDrag=-gravity*Math.sin(trimAngle);
export function selectedFreeLine(course,id){
  return namedLines[course.id]?.find(line=>line.id===id)??null;
}
export function supportsHeightAssist(course,exitId){
  return (course.id==='viamala'||course.id==='ruinaulta') && !selectedFreeLine(course,exitId);
}
function courseExits(course){
  return course.freeExits??exits[course.id]??exits.silbergrat;
}
export function freeExitOptions(course){
  const starts=Object.entries(courseExits(course)).map(([id,[label]])=>({id,label}));
  for(const {id,label} of namedLines[course.id]??[]) starts.push({id,label});
  return starts;
}
export function resolveFreeExit(course,id){
  return Object.hasOwn(courseExits(course),id)||selectedFreeLine(course,id)?id:'hoch';
}
export function freeExitLabel(course,id='hoch'){
  return selectedFreeLine(course,id)?.label??courseExits(course)[resolveFreeExit(course,id)][0];
}
function freeStart(course,id){
  const line=selectedFreeLine(course,id);
  return line?.start??courseExits(course)[line?.exitId??id];
}
export function freeStartLabel(course,id){
  return freeStart(course,resolveFreeExit(course,id))[0];
}
export function placeFreeExit(f,groundAt){
  const [,x,d,clearance,yaw]=freeStart(f.course,f.exitId);
  f.x=x;f.d=d;f.y=groundAt(f.course,x,d)+clearance;
  f.clearance=clearance;f.heading=yaw*Math.PI/180;
  initializeGlide(f);
}
export function initializeGlide(f){
  const {trim}=polars[f.mode];
  f.freeStartY=f.y;
  f.freeAirSpeed=trim;f.freeAngle=trimAngle;f.freeControl=0;f.freeSpan=0;
  f.speed=trim*Math.cos(trimAngle);
  f.liftSpeed=trim*Math.sin(trimAngle)*(f.heightAssist ? .35 : 1);
  f.velocity={x:f.speed*Math.sin(f.heading),y:f.liftSpeed,d:f.speed*Math.cos(f.heading)};
  f.pitch=Math.atan2(f.velocity.y,f.speed);
}
export function freeGlideRatio(f){
  if((f.activity!=='free' && !f.course.glideRoute) || !f.velocity || !(f.phase==='flying'||(f.phase==='paused'&&f.pausedFrom==='flying')))return null;
  return f.velocity.y<-1?Math.hypot(f.velocity.x,f.velocity.d)/-f.velocity.y:null;
}
function edgeMargin(course,x,d){
  if(course.freeBounds){
    const [west,south,east,north]=course.freeBounds;
    return Math.min(x-west,d-south,east-x,north-d);
  }
  const bounds=surveyed[course.id];
  if(bounds){
    const {e,n}=course.geo.toLV95(x,d);
    return Math.min(e-bounds[0],n-bounds[1],bounds[2]-e,bounds[3]-n)-20;
  }
  if(course.id==='feuerschlund'){
    // The meshed canyon covers at least 1180 m either side of the lava.
    return Math.min(d+204,course.length+768-d,1150-Math.abs(x-course.riverCenter(d)));
  }
  // Beyond 432 lateral metres the Silbergrat scenery blends in decorative
  // peaks; inside this valley the visible surface matches terrainHeight.
  return Math.min(d+960,course.length+370-d,424-Math.abs(x-course.routeCenter(d)));
}
export function mapBoundary(f,x0,d0){
  const margin=edgeMargin(f.course,f.x,f.d);
  if(margin<=0){
    let lo=0,hi=1;
    for(let i=0;i<15;i++){
      const t=(lo+hi)/2;
      if(edgeMargin(f.course,x0+(f.x-x0)*t,d0+(f.d-d0)*t)>0)lo=t;
      else hi=t;
    }
    f.boundaryWarning=true;return lo;
  }
  if(margin>245){f.boundaryWarning=false;return 1;}
  const preview=edgeMargin(f.course,f.x+f.velocity.x*5,f.d+f.velocity.d*5);
  f.boundaryWarning=margin<16||preview<15;
  return 1;
}

// Point-mass model in still air. Lift is perpendicular to the velocity; drag
// dissipates energy. Opening increases lift and drag, so a flare can only
// exchange existing airspeed for height. Both coefficients scale with v².
export function freeWingStep(f,turn,pitch,dt,span=pitch){
  const polar=polars[f.mode],v=f.freeAirSpeed,a=f.freeAngle;
  if(f.mode==='extreme'){
    turn=extremeCommand(turn);pitch=extremeCommand(pitch);span=extremeCommand(span);
  }
  f.roll+=(turn*polar.bank-f.roll)*(1-Math.exp(-polar.rollRate*dt));
  const response=1-Math.exp(-polar.response*dt);
  f.freeControl+=(pitch-f.freeControl)*response;
  f.freeSpan+=(span-f.freeSpan)*response;
  // The pitch input changes the angle of attack. Spreading the suit
  // contributes more to drag and less to lift. A single-axis input moves
  // both together, preserving the established glide at every trim setting.
  const bankLoad=1+polar.bankSupport*(1/Math.cos(f.roll)-1);
  const angleLoad=(1+f.freeControl*polar.attack)*bankLoad;
  const spanLoad=(1+f.freeSpan*polar.attack)*bankLoad;
  const liftFactor=.8*angleLoad+.2*spanLoad;
  const pressure=(v/polar.trim)**2;
  const lift=neutralLift*pressure*liftFactor;
  const angleDrag=.48*angleLoad**2+.13*Math.abs(f.freeControl);
  const spanDrag=.48*spanLoad**2+.13*Math.abs(f.freeSpan);
  const drag=neutralDrag*pressure*(.52+.44*angleDrag+.56*spanDrag);
  const air=clamp(v+(-gravity*Math.sin(a)-drag)*dt,13,102);
  const angle=clamp(a+(lift*Math.cos(f.roll)-gravity*Math.cos(a))/v*dt,-1.34,.76);
  const yawRate=lift*Math.sin(f.roll)/Math.max(5,v*Math.cos(a));
  const midHeading=f.heading+.5*yawRate*dt;
  f.heading+=yawRate*dt;f.freeAirSpeed=air;f.freeAngle=angle;
  f.speed=air*Math.cos(angle);
  const sink=air*Math.sin(angle);
  f.liftSpeed=sink<0 && f.activity==='free' && f.heightAssist ? .35*sink : sink;
  f.pitch=Math.atan2(f.liftSpeed,f.speed);
  f.velocity.x=f.speed*Math.sin(midHeading);f.velocity.d=f.speed*Math.cos(midHeading);
  f.velocity.y=f.liftSpeed;
  f.travelSpeed=Math.hypot(f.speed,f.liftSpeed);
  f.x+=f.velocity.x*dt;f.d+=f.velocity.d*dt;f.y+=f.velocity.y*dt;
}
