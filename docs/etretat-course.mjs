import {t as locText} from './i18n.mjs';

import {courseHeading} from './course-text.mjs';
import {glideProgress} from './glide-route.mjs';
import {terrainHeight,sweptGroundTime,waterAt,toLocal,toUTM,freeBounds} from './geodata/etretat-dem.mjs';
import {scoredTrace,wideStart,beachTarget} from './geodata/etretat-reference.mjs';

const samples=scoredTrace.map(([station,x,y,d,heading])=>({station,x,y,d,heading}));
const start=samples[0];
const finish={...samples.at(-1),radius:22};
const planLength=finish.station;
function at(key,value){
  if(value<=start[key])return start;
  if(value>=finish[key])return finish;
  const i=samples.findIndex(p=>p[key]>=value);
  const a=samples[i-1],b=samples[i],t=(value-a[key])/(b[key]-a[key]);
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,d:a.d+(b.d-a.d)*t,
    heading:a.heading+(b.heading-a.heading)*t};
}
const gates=[[53,13],[112,15],[169,16],[228,17],[288,18],[351,20]]
  .map(([station,radius])=>({...at('station',station),station,radius}));
const [x,d]=beachTarget;
const landing={x,d,y:terrainHeight(x,d),radius:10};
function exit(label,x,y,d,heading){
  return [label,x,d,y-terrainHeight(x,d),heading*180/Math.PI];
}
export const etretatCourse={
  ...courseHeading('etretat'),
  length:planLength,gates,arches:[],terrainHeight,sweptGroundTime,waterAt,freeBounds,
  gateRouteName:locText("Außenlinie"),canopyPromptClearance:90,
  routeCenter:d=>at('d',d).x,routeAltitude:d=>at('d',d).y,
  progressAt:glideProgress(samples),
  glideRoute:{start,finish,landing,planLength,samples},
  geo:{toLocal,toUTM,planLength},
  freeExits:{
    hoch:exit(locText("Vor der Aiguille"),start.x,start.y,start.d,start.heading),
    passage:exit(locText("Weiter Seeanflug"),...wideStart),
  },
};
