import {t as locText} from './i18n.mjs';
import {glideProgress} from './glide-route.mjs';

// Recorded with the still-air flight model, from the high start used by
// the free-flight lookout. These samples place the gates and draw the profile.
const samples=[
  [0, 250, -250, 1793.79, -0.22166],
  [56.03, 237.76, -195.32, 1772.04, -0.21961],
  [112.14, 225.41, -140.59, 1745.95, -0.22547],
  [168.13, 212.6, -86.08, 1716.73, -0.23689],
  [224.06, 199.13, -31.8, 1685.84, -0.24919],
  [280.12, 185.03, 22.45, 1654.44, -0.25878],
  [336.27, 170.5, 76.69, 1623.42, -0.26401],
  [392.31, 155.83, 130.78, 1593.47, -0.26502],
  [448.47, 141.16, 184.99, 1564.71, -0.26302],
  [504.44, 126.7, 239.06, 1537.38, -0.25954],
  [560.48, 112.42, 293.25, 1511.32, -0.25586],
  [616.1, 98.45, 347.08, 1489.46, -0.25215],
  [672.36, 84.47, 401.58, 1473.53, -0.25066],
  [728.21, 70.61, 455.69, 1462.11, -0.25102],
  [784.08, 54.72, 509.23, 1452.98, -0.33577],
  [840.39, 33.95, 561.55, 1442.95, -0.40915],
  [896.09, 10.53, 612.08, 1424.72, -0.46096],
  [952.34, -16.14, 661.59, 1396.22, -0.53089],
  [1008.13, -46.48, 708.38, 1359.36, -0.62379],
  [1064.04, -81.66, 751.81, 1316.17, -0.7417],
  [1120.31, -122.38, 790.58, 1268.89, -0.88075],
  [1176.33, -168.05, 822.93, 1220.16, -1.02908],
  [1232.11, -217.77, 848.1, 1171.56, -1.17349],
  [1288.07, -270.66, 866.26, 1123.88, -1.3038],
  [1344.03, -325.36, 877.94, 1078.04, -1.41319],
  [1400.47, -381.48, 883.5, 1036.53, -1.54647],
  [1456.38, -437.34, 881.78, 1011.36, -1.64204],
  [1512.03, -492.76, 876.69, 999.16, -1.67613],
  [1544.85, -525.39, 873.12, 996.27, -1.68168],
].map(([station,x,d,y,heading])=>({station,x,d,y,heading}));
const start=samples[0], finish={...samples.at(-1),radius:38};
const planLength=finish.station;
const progressAt=glideProgress(samples);

const gateLayout=[[130,19],[280,19],[450,20],[580,18],[818,24],[1035,28],[1240,36]];
function gateAt(station,radius){
  const i=samples.findIndex(p=>p.station>=station),a=samples[i-1],b=samples[i];
  const t=(station-a.station)/(b.station-a.station);
  return {station,radius,x:a.x+(b.x-a.x)*t,d:a.d+(b.d-a.d)*t,
    y:a.y+(b.y-a.y)*t,heading:a.heading+(b.heading-a.heading)*t};
}
const gates=gateLayout.map(([station,radius])=>gateAt(station,radius));

export function muerrenShoulderLine(base){
  const landing={x:-1326.4,d:782.3,radius:18};
  landing.y=base.terrainHeight(landing.x,landing.d);
  return {...base,gateRouteId:'schulterlinie',gateRouteName:locText("Schulterlinie"),
    description:locText("Streiche an der Felskante entlang und drehe nach links ins offene Lauterbrunnental. Der Zielring öffnet den Schirm über den Talwiesen."),
    gates,progressAt,glideRoute:{start,finish,landing,planLength,samples}};
}
