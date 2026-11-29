import {courseHeading} from './course-text.mjs';
import {elevation} from './geodata/lauterbrunnen-dem.mjs';

// © Bundesamt für Verkehr BAV, Seilbahnen mit Bundeskonzession, Anlage 71.149,
// Datenstand 07.11.2025. The four LV95 points are in downhill order.
// https://api3.geo.admin.ch/rest/services/api/MapServer/ch.bav.seilbahnen-bundeskonzession/1302?sr=2056&geometryFormat=geojson
const alignmentLV95 = [[2634732,1156395],[2634936,1156325],[2635078,1156277],[2635531,1156122]];
const [startE,startN] = alignmentLV95[0];
const [endE,endN] = alignmentLV95.at(-1);
const axisLength = Math.hypot(endE-startE,endN-startN);
const forwardE = (endE-startE)/axisLength, forwardN = (endN-startN)/axisLength;
const planeLength = alignmentLV95.slice(1).reduce((sum,[e,n],i) =>
  sum+Math.hypot(e-alignmentLV95[i][0],n-alignmentLV95[i][1]),0);

function toLocal(e,n) {
  const de=e-startE,dn=n-startN;
  return {x:de*forwardN-dn*forwardE,d:de*forwardE+dn*forwardN};
}
function toLV95(x,d) {
  return {e:startE+forwardN*x+forwardE*d,n:startN-forwardE*x+forwardN*d};
}
const alignment = alignmentLV95.map(([e,n])=>toLocal(e,n));
function routeCenter(d) {
  // Interpolate the measured plan, including its two intermediate supports.
  for(let i=1;i<alignment.length;i++){
    const a=alignment[i-1],b=alignment[i];
    if(d<=b.d) return a.x+(b.x-a.x)*(d-a.d)/(b.d-a.d);
  }
  return alignment.at(-1).x;
}
function terrainHeight(x,d){
  return elevation(startE+forwardN*x+forwardE*d,startN-forwardE*x+forwardN*d);
}
// Integral of a slope that blends through a smoothstep. The track opens into
// a dive after the shelf; it crosses the finish in the air above Stechelberg.
function slopeRamp(d,from,to) {
  if(d<=from) return 0;
  const width=to-from;
  if(d>=to) return d-(from+to)/2;
  const t=(d-from)/width;
  return width*t*t*t*(1-.5*t);
}
const stationHeights = {upper:1641,lower:866};
function routeAltitude(d) {
  return stationHeights.upper+43-.32*d-.27*slopeRamp(d,215,440)+.22*slopeRamp(d,590,805);
}
const gateLayout = [
  [84,-7,2,13], [182,13,-5,12], [283,-14,1,12], [377,8,-8,12],
  [482,-16,-5,13], [592,17,2,12], [691,-13,7,12], [784,9,-3,13],
];
const gates = gateLayout.map(([d,side,vertical,radius]) =>
  ({d,x:routeCenter(d)+side,y:routeAltitude(d)+vertical,radius}));

export const muerrenCourse = {
  ...courseHeading('muerrenfluh'),
  length:axisLength,gates,routeCenter,routeAltitude,terrainHeight,arches:[],
  geo:{toLocal,toLV95,alignmentLV95,stationHeights,slopingLength:1194,heightDifference:775,planLength:planeLength},
};
