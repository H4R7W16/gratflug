import {t as locText} from './i18n.mjs';
import {wallLine,wideLine} from './geodata/big-bend-reference.mjs';

// Course-space metres (x, elevation y, flight depth d). Each section is a
// vertical window perpendicular to its reference heading. Paths are projections
// of the reference flights; their use is limited to the discovery map.
function section(x, y, d, heading, halfWidth, halfHeight) {
  return {x, y, d, nx:Math.sin(heading), nd:Math.cos(heading), halfWidth, halfHeight};
}

function basaltOpening(x,y,d) {
  return {...section(x,y,d,0,11,9),eastSlope:{min:.2}};
}

const bendPath=line=>line.filter((_,i)=>i%4===0||i===line.length-1).map(([,x,,d])=>({x,d}));
const bendSections=(line,indices)=>indices.map(i=>{
  const [,x,y,d,heading]=line[i];
  return section(x,y,d,heading,11,29);
});

const byCourse = {
  silbergrat: [{
    courseId:'silbergrat', id:'kiesbank', name:locText("Kiesbank am Gletscherbach"), category:'terrain', exitId:'passage',
    hint:locText("Folge dem Bach bis zur Kiesbank. Halte die Linie tief und fliege zur offenen Wiese weiter."),
    source:{x:-20,d:622}, wind:{x:-.88,d:.23},
    path:[{x:-75,d:300},{x:-38,d:432},{x:1,d:532},{x:8,d:581},{x:5,d:622},{x:-3,d:673},{x:-11,d:731}],
    sections:[
      section(5,656,562,.10,40,34),
      section(5,619,622,-.08,22,15),
      section(-4,597,680,-.16,28,19),
      section(-11,585,731,-.17,38,28),
    ],
  }],
  feuerschlund: [{
    courseId:'feuerschlund', id:'schraegpassage', name:locText("Schräg durch den Basaltbogen"), category:'precision', exitId:'passage',
    hint:locText("Halte dich im Anflug leicht links. Lenke nach rechts durch die Öffnung und halte die Linie bis hinter den Bogen. Links am Fels führt die Umfliegung vorbei."),
    source:{x:23,d:879}, wind:{x:.96,d:.27},
    path:[{x:-66,d:670},{x:-72,d:790},{x:-69,d:835},{x:-55,d:891},{x:-52,d:900},{x:-49,d:909},{x:-38,d:943}],
    sections:[
      basaltOpening(-55,747,891),
      basaltOpening(-52,743,900),
      basaltOpening(-49,740,909),
      section(-38,728,943,0,14,14),
    ],
  }],
  muerrenfluh: [{
    courseId:'muerrenfluh', id:'talschulter', name:locText("Blick ins Lauterbrunnental"), category:'view', exitId:'hoch',
    hint:locText("Fliege leicht sinkend auf die Schulter zu. Halte den Rauch links und öffne den Blick über den Talboden."),
    source:{x:59,d:340}, wind:{x:-.90,d:-.15},
    path:[{x:250,d:-250},{x:171,d:76},{x:119,d:268},{x:106,d:320},{x:93,d:369},{x:82,d:412},{x:65,d:477}],
    sections:[
      section(106,1500,320,-.25,55,56),
      section(93,1482,369,-.25,43,54),
      section(65,1458,477,-.25,63,68),
    ],
  }],
  viamala: [{
    courseId:'viamala', id:'kurvenwechsel', name:locText("Kurvenwechsel zwischen den Wänden"), category:'terrain', exitId:'kurvenwechsel',
    hint:locText("Fliege zwischen den Felswänden durch beide Kurven. Richte dich danach zur helleren Talöffnung aus. Dort öffnet sich Raum für den Schirm."),
    source:{x:-79,d:498}, wind:{x:-.94,d:-.34},
    path:[{x:-164,d:550},{x:-140,d:490},{x:-130,d:470},{x:-103,d:406},{x:-77,d:335},{x:-55,d:275},{x:-37,d:228}],
    sections:[
      {...section(-131,953,470,Math.PI,19,16),eastSlope:{min:.40}},
      section(-96,939,395,Math.PI,18,16),
      section(-57,905,280,Math.PI,15,17),
      {...section(-36,881,228,Math.PI,15,17),eastSlope:{max:.32}},
    ],
  }],
  oeschinensee: [{
    courseId:'oeschinensee', id:'seeblick', name:locText("Weitblick über den Oeschinensee"), category:'view', exitId:'hoch',
    hint:locText("Drehe früh nach links zum offenen Wasser und zieh in einem weiten Bogen Richtung Westufer."),
    source:{x:351,d:1116}, wind:{x:-.8,d:.16},
    path:[{x:500,d:910},{x:394,d:1032},{x:255,d:1094},{x:111,d:1144},{x:-21,d:1230}],
    sections:[
      section(393,2046,1032,-.94,42,38),
      section(255,1991,1094,-1.34,55,43),
      section(111,1927,1144,-1.12,60,48),
    ],
  },{
    courseId:'oeschinensee', id:'felsstufe', name:locText("Aus der Felsstufe zum See"), category:'terrain', exitId:'hoch',
    hint:locText("Bleib zunächst an der nördlichen Felsstufe. Drehe erst hinter der Schulter nach links über den See."),
    source:{x:374,d:1353}, wind:{x:-.62,d:.42},
    path:[{x:500,d:910},{x:406,d:1110},{x:373,d:1265},{x:352,d:1361},{x:275,d:1469},{x:188,d:1485}],
    sections:[
      section(373,1974,1265,-.20,34,27),
      section(353,1945,1361,-.24,27,23),
      section(275,1882,1469,-1.07,40,35),
    ],
  }],
  etretat: [{
    courseId:'etretat', id:'an-der-aiguille', name:locText("An der Aiguille vorbei"), category:'terrain', exitId:'hoch',
    hint:locText("Halte die Nadel rechts und fliege zwischen dem offenen Meer und der Kapspitze in die Bucht. Die bernsteinfarbene Fahne steht am Kap."),
    source:{x:1,d:84}, wind:{x:-.60,d:.63},
    path:[{x:-100,d:-280},{x:-68,d:-139},{x:-45,d:-40},{x:-33,d:9},{x:-23,d:58},{x:-17,d:126}],
    sections:[
      section(-45,129,-40,.227,13,20),
      section(-33,112,9,.227,12,20),
      section(-23,94,58,.154,13,21),
    ],
  },{
    courseId:'etretat', id:'blick-ueber-die-bucht', name:locText("Blick über die Bucht"), category:'view', exitId:'passage',
    hint:locText("Halte weiter auf das offene Wasser zu. Lass die Kreideküste rechts und schwenke erst hinter der Nadel zum Strand."),
    source:{x:66,d:192}, wind:{x:-.9,d:.31},
    path:[{x:-81,d:-168},{x:-73,d:-87},{x:-69,d:-36},{x:-65,d:14},{x:-60,d:64},{x:-55,d:124}],
    sections:[
      section(-69,128,-36,.087,16,19),
      section(-65,111,14,.087,16,20),
      section(-60,93,64,.087,18,22),
    ],
  }],
  'big-bend': [{
    courseId:'big-bend', id:'sandsteinwand', name:locText("An der Sandsteinwand"), category:'terrain', exitId:'hoch',
    hint:locText("Halte den Sandstein rechts und fliege zunächst gerade an der Wand entlang. Drehe hinter dem bernsteinfarbenen Rauch links in den Flussbogen."),
    source:{x:569,d:1278}, wind:{x:.88,d:-.28}, path:bendPath(wallLine),
    sections:bendSections(wallLine,[24,27,30]),
  },{
    courseId:'big-bend', id:'blick-ueber-den-virgin-river', name:locText("Blick über den Virgin River"), category:'view', exitId:'hoch',
    hint:locText("Drehe am selben Luftstart etwas früher links aus. Halte dich in Richtung des türkisen Rauchs, bis sich der Flussbogen unter dir öffnet."),
    source:{x:725,d:1007}, wind:{x:.82,d:.30}, path:bendPath(wideLine),
    sections:bendSections(wideLine,[24,27,30]),
  }],
  ruinaulta: [{
    courseId:'ruinaulta', id:'conn-kiesbank', name:locText("Kiesbank im Conn-Bogen"), category:'terrain', exitId:'rheinbogen',
    hint:locText("Halte im Anflug die Innenseite rechts. Sinke zur bernsteinfarbenen Fahne und fliege weiter über den Kiesstreifen am Ufer."),
    source:{x:-70,d:540}, wind:{x:.94,d:.34},
    path:[{x:-155,d:250},{x:-159,d:340},{x:-153,d:392},{x:-136,d:450},{x:-96,d:510},{x:-74,d:532},{x:-48,d:552}],
    sections:[
      section(-153,737,392,0,17,16),
      section(-140,704,450,0,17,17),
      section(-86,662,525,0,17,15),
      section(-51,649,552,0,16,14),
    ],
  },{
    courseId:'ruinaulta', id:'conn-felswand', name:locText("Rheinblick an der Felswand"), category:'view', exitId:'rheinbogen',
    hint:locText("Halte früh links zur türkisen Fahne und behalte Höhe. Folge der Außenwand bis zum Knick und schwenke dann nach rechts über den Rhein."),
    source:{x:-286,d:410}, wind:{x:.91,d:.31},
    path:[{x:-155,d:250},{x:-190,d:340},{x:-213,d:384},{x:-220,d:440},{x:-204,d:484},{x:-182,d:519}],
    sections:[
      section(-212,758,384,0,18,19),
      section(-219,736,440,0,17,19),
      section(-205,713,484,0,17,19),
      {...section(-182,687,519,0,19,22),eastSlope:{min:.2}},
    ],
  }],
  caille: [{
    courseId:'caille', id:'doppelpassage', name:locText("Unter beiden Brücken"), category:'precision', exitId:'versetzt',
    hint:locText("Lenke vom seitlichen Absprung zum Betonbogen ein. Richte dich beim Kurvenflug auf die zweite Öffnung unter der Hängebrücke aus und gleite in den freien Auslauf."),
    source:{x:60,d:-81}, wind:{x:.12,d:-.88},
    path:[{x:196,d:-120},{x:166,d:-96},{x:123,d:-68},{x:87,d:-45},{x:64,d:-26},{x:-33,d:18},{x:-90,d:45}],
    sections:[
      section(79,666,-60,-.8483,53,38),
      {passage:'caquot'}, {passage:'charles-albert'},
      section(-40,605,45,-.8483,63,44),
    ],
  }],
};

const empty = Object.freeze([]);
export function discoveriesFor(courseId) {
  return Object.hasOwn(byCourse,courseId) ? byCourse[courseId] : empty;
}

function intersectWindow(window, from, to) {
  const a=(from.x-window.x)*window.nx+(from.d-window.d)*window.nd;
  const b=(to.x-window.x)*window.nx+(to.d-window.d)*window.nd;
  // A section shared by consecutive steps is counted on the arriving step.
  if (!((a < 0 && b >= 0) || (a > 0 && b <= 0))) return null;
  const time = a/(a-b);
  const x=from.x+(to.x-from.x)*time, d=from.d+(to.d-from.d)*time;
  const y=from.y+(to.y-from.y)*time;
  if (Math.abs((x-window.x)*window.nd-(d-window.d)*window.nx)>window.halfWidth ||
      Math.abs(y-window.y)>window.halfHeight) return null;
  const forward=b>a;
  // These windows face along the depth axis. The signed eastward slope
  // distinguishes a turn from following a straight line through the windows.
  if(forward && window.eastSlope){
    const slope=(to.x-from.x)/Math.abs(to.d-from.d);
    const {min=-Infinity,max=Infinity}=window.eastSlope;
    if(slope<min || slope>max)return null;
  }
  return {time,forward};
}

function intersectSection(course, gate, from, to) {
  if (!gate.passage) return intersectWindow(gate,from,to);
  const bridge = course.requiredPassages.find(p => p.id === gate.passage);
  const time = bridge.crossing(from,to);
  if (time !== null) return {time,forward:true};
  const reverse = bridge.crossing(to,from);
  return reverse === null ? null : {time:1-reverse,forward:false};
}

// Only the flight integrator calls this with the collision-clipped segment.
// Tracking lives on the run; completed IDs remain available after deploying.
export function trackDiscoveries(flight, x0, y0, d0, endY, contactAtEnd=false) {
  if (flight.activity !== 'free' || flight.canopy) return;
  const sites=discoveriesFor(flight.course.id);
  if (flight.discoveredIds.length===sites.length) return;
  const from={x:x0,y:y0,d:d0}, to={x:flight.x,y:endY,d:flight.d};
  for (const site of sites) {
    if (flight.discoveredIds.includes(site.id)) continue;
    let events;
    for (let i=0;i<site.sections.length;i++) {
      const crossing=intersectSection(flight.course,site.sections[i],from,to);
      if (crossing && (!contactAtEnd || crossing.time<1-1e-7)) (events??=[]).push({...crossing,index:i});
    }
    if (!events) continue;
    events.sort((a,b)=>a.time-b.time || a.index-b.index);
    let next=flight.discoveryProgress[site.id]??0;
    for (const {index,forward} of events) {
      if (!forward) { next=0; continue; }
      if (index===0) next=1;
      else if (index===next) next++;
      else if (index>next) next=0;
      if (next===site.sections.length) {
        flight.discoveredIds.push(site.id);
        break;
      }
    }
    flight.discoveryProgress[site.id]=next;
  }
}
