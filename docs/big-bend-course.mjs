import {t as locText} from './i18n.mjs';
import {courseHeading} from './course-text.mjs';
import {glideProgress} from './glide-route.mjs';
import {terrainHeight,sweptGroundTime,waterAt,toLocal,toUTM,freeBounds} from './geodata/big-bend-dem.mjs';
import {wallLine} from './geodata/big-bend-reference.mjs';

const samples=wallLine.map(([station,x,y,d,heading])=>({station,x,y,d,heading}));
const start=samples[0];
const finish={...samples.at(-1),radius:32};
const planLength=finish.station;

function interpolate(a,b,t){
  return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),d:a.d+t*(b.d-a.d),
    heading:a.heading+t*(b.heading-a.heading)};
}

function atStation(station){
  const index=samples.findIndex(p=>p.station>=station);
  const a=samples[index-1],b=samples[index];
  return interpolate(a,b,(station-a.station)/(b.station-a.station));
}

function atDepth(d){
  if(d>=start.d)return start;
  if(d<=finish.d)return finish;
  const index=samples.findIndex(p=>p.d<=d);
  const a=samples[index-1],b=samples[index];
  return interpolate(a,b,(d-a.d)/(b.d-a.d));
}

const gates=[[71,14],[166,16],[266,18],[369,21],[479,24],[585,27]]
  .map(([station,radius])=>({...atStation(station),station,radius}));
const x=1100,d=930;
const landing={x,d,y:terrainHeight(x,d),radius:14,freeFlight:true};

export const bigBendCourse={
  ...courseHeading('big-bend'),
  length:planLength,gates,arches:[],terrainHeight,sweptGroundTime,waterAt,freeBounds,
  gateRouteName:'Wandlinie',canopyPromptClearance:110,
  routeCenter:d=>atDepth(d).x,routeAltitude:d=>atDepth(d).y,
  progressAt:glideProgress(samples),
  glideRoute:{start,finish,landing,planLength,samples},
  geo:{toLocal,toUTM,planLength},
  freeExits:{
    hoch:[locText("Luftstart an der Westwand"),start.x,start.d,start.y-terrainHeight(start.x,start.d),start.heading*180/Math.PI]
  }
};
