import {t as locText} from './i18n.mjs';
import {courseHeading} from './course-text.mjs';
import {glideProgress} from './glide-route.mjs';
import {terrainHeight,sweptGroundTime,waterAt,toLocal,toLV95,freeBounds} from './geodata/oeschinensee-dem.mjs';

// Input-replayed 72 Hz flight. The reference supplies gate centres, not steering.
const samples=[
  [0,500,2100,910,-0.541052],
  [56.084,469.078,2080.746,956.753,-0.648873],
  [110.306,433.308,2063.272,997.438,-0.794105],
  [163.04,393.194,2046.277,1031.601,-0.936723],
  [214.483,349.755,2028.9,1059.078,-1.07717],
  [264.982,303.761,2010.624,1079.83,-1.217119],
  [315.458,255.357,1991.037,1094.014,-1.336355],
  [365.622,206.841,1970.513,1106.736,-1.281053],
  [416.352,158.849,1949.018,1123.136,-1.201467],
  [467.776,111.703,1927.049,1143.637,-1.11977],
  [519.892,65.79,1905.07,1168.264,-1.037265],
  [573.128,21.14,1883.199,1197.225,-0.95363],
  [626.166,-20.868,1862.457,1229.584,-0.87911],
  [678.881,-60.395,1844.074,1264.448,-0.817438],
  [730.634,-97.077,1827.416,1300.946,-0.758496],
  [781.197,-130.785,1811.472,1338.625,-0.701155],
  [831.154,-161.91,1795.254,1377.692,-0.644201],
  [879.748,-189.993,1778.552,1417.342,-0.588168],
  [927.826,-215.533,1760.958,1458.068,-0.531951],
  [975.713,-238.64,1742.466,1500.003,-0.475211],
  [1023.668,-259.348,1723.238,1543.25,-0.417814],
  [1072.364,-277.792,1703.322,1588.31,-0.359203],
  [1088.334,-283.262,1696.758,1603.314,-0.339954],
].map(([station,x,y,d,heading])=>({station,x,y,d,heading}));
const start=samples[0];
const finish={...samples.at(-1),radius:38};
const planLength=finish.station;
const progressAt=glideProgress(samples);

function interpolate(key,value){
  if(value<=samples[0][key])return samples[0];
  if(value>=samples.at(-1)[key])return samples.at(-1);
  const i=samples.findIndex(p=>p[key]>=value),a=samples[i-1],b=samples[i];
  const t=(value-a[key])/(b[key]-a[key]);
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,
    d:a.d+(b.d-a.d)*t,heading:a.heading+(b.heading-a.heading)*t};
}
const gateLayout=[[80,23],[220,25],[395,26],[565,28],[730,29],[899,31],[1007,28]];
const gates=gateLayout.map(([station,radius])=>({...interpolate('station',station),station,radius}));

const meadow=toLocal(2620996,1149557);
const landing={...meadow,y:terrainHeight(meadow.x,meadow.d),radius:16};
function exit(label,x,y,d,heading){
  return [label,x,d,y-terrainHeight(x,d),heading*180/Math.PI];
}
export const oeschinenseeCourse={
  ...courseHeading('oeschinensee'),
  length:planLength,gates,arches:[],terrainHeight,sweptGroundTime,waterAt,
  gateRouteName:locText("Außenlinie"),
  routeCenter:d=>interpolate('d',d).x,
  routeAltitude:d=>interpolate('d',d).y,
  progressAt,
  glideRoute:{start,finish,landing,planLength,samples},
  geo:{toLocal,toLV95,planLength},
  freeBounds,
  freeExits:{
    hoch:exit(locText("Über Oberbärgli"),start.x,start.y,start.d,start.heading),
    passage:exit(locText("Blick aufs Seebecken"),225,1930,1150,-.87),
  },
};
