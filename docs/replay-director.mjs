import {t as locText} from './i18n.mjs';
import {groundAt} from './flight.mjs';
import {sampleFlightProximity} from './flight-proximity.mjs';

const rad=Math.PI/180;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.d-b.d);
const bearing=(a,b)=>Math.atan2(b.x-a.x,b.d-a.d);
const chase=Object.freeze({yaw:0,elevation:12,radius:8});
const labels={bend:locText("Kurve"),wall:locText("Felspassage"),ground:locText("Bodenpassage"),obstacle:locText("Hindernispassage"),gravel:locText("Kiesbank")};
const minHold=2.9;

function flightEvents(course,points){
  const flying=points.filter(p=>p.phase==='flying');
  if(flying.length<3)return [];
  const step=(flying.at(-1).time-flying[0].time)/(flying.length-1);
  const stride=Math.max(1,Math.round(1.05/step));
  const signals={bend:[],wall:[],ground:[],obstacle:[]},events=[],crossings=[];
  for(let i=0;i<flying.length;i++){
    const p=flying[i],a=flying[Math.max(0,i-stride)],b=flying[Math.min(flying.length-1,i+stride)];
    // Use the change of course over ground. Rotating the head or the suit
    // without a corresponding change of trajectory does not generate a cut.
    const bend=angle(bearing(p,b)-bearing(a,p));
    const moving=Math.hypot(p.x-a.x,p.d-a.d)>3&&Math.hypot(p.x-b.x,p.d-b.d)>3;
    signals.bend.push(moving&&Math.abs(bend)>11*rad ? 1.6+Math.min(1.5,Math.abs(bend)):0);
    const near=sampleFlightProximity({...p,course});
    p.nearSide=near?.side??0;
    for(const [kind,limit,weight] of [['wall',16,2.1],['ground',13,1.7],['obstacle',18,3.6]]){
      signals[kind].push(near?.kind===kind&&near.distance<limit ? weight+1-near.distance/limit:0);
    }
    if(!i)continue;
    // The bridge openings provide a geometric crossing test. Both directions
    // work in free flight, even high above a course's usual race line.
    const prev=flying[i-1];
    for(const passage of course.requiredPassages??[]){
      if(!passage.crossing)continue;
      let at=passage.crossing(prev,p);
      if(at==null){const reverse=passage.crossing(p,prev);if(reverse!=null)at=1-reverse;}
      if(at!=null)crossings.push(prev.time+(p.time-prev.time)*at);
    }
  }
  // Two neighbouring spans can pass in under two seconds. Keep the whole
  // geometric sequence in one shot; no cut between the two structures.
  crossings.sort((a,b)=>a-b);
  for(const time of crossings){
    const last=events.at(-1);
    if(last&&time-last.lastTime<=3.2&&time-last.time<=5){
      if(time-last.lastTime>.08)last.label=locText("Brückenpassage");
      last.lastTime=time;last.crossings.push(time);
    }else events.push({kind:'obstacle',label:locText("Brückendurchflug"),score:5.5,time,lastTime:time,crossings:[time],side:0});
  }
  // One crest per continuous encounter. Two peaks of the same kind remain
  // independent when the line actually leaves that feature in between.
  for(const [kind,values] of Object.entries(signals)){
    for(let start=0;start<values.length;){
      if(!values[start]){start++;continue;}
      let end=start;
      while(end+1<values.length&&values[end+1])end++;
      const centre=(start+end)/2;
      let peak=start;
      for(let i=start+1;i<=end;i++){
        if(values[i]>values[peak]+.015 || (Math.abs(values[i]-values[peak])<=.015&&Math.abs(i-centre)<Math.abs(peak-centre)))peak=i;
      }
      const p=flying[peak];
      events.push({kind,label:labels[kind],time:p.time,score:values[peak],side:p.nearSide});
      start=end+1;
    }
  }
  return events;
}

function shotSamples(recording,start,end,event){
  const times=[event.time,...(event.crossings??[])];
  for(let i=0;i<=10;i++)times.push(start+(end-start)*i/10);
  const f={},pose={};
  return times.map(time=>{
    recording.sample(time,f,pose);
    return {x:f.x,y:f.y,d:f.d,heading:f.heading,open:f.canopy?.open??null};
  });
}

// Find an orientation that keeps the full passage inside both forward eyes.
// Positions, reference yaw and reference pitch then stay constant through the
// shot. A headset user's own orientation is applied by the normal XR rig.
function framePassage(eye,samples,course,sees){
  const focus=samples[0],axis=bearing(eye,focus);
  // Stereo needs a readable pilot at the actual highlight, not just at some
  // later point on the fly-by. If no close stand fits, retain the moving shot.
  if(gap(eye,focus)>37)return null;
  let left=0,right=0,low=Infinity,high=-Infinity;
  for(const p of samples){
    const yaw=angle(bearing(eye,p)-axis);
    const pitch=Math.atan2(p.y+.12+1.05*(p.open??0)-eye.y,Math.hypot(p.x-eye.x,p.d-eye.d));
    left=Math.min(left,yaw);right=Math.max(right,yaw);low=Math.min(low,pitch);high=Math.max(high,pitch);
  }
  if(right-left>72*rad||high-low>52*rad)return null;
  const pitch=clamp((low+high)/2,-25*rad,25*rad);
  if(Math.max(high-pitch,pitch-low)>27*rad)return null;
  if(!samples.every(p=>sees(course,eye,p)))return null;
  return {...eye,referenceHeading:angle(axis+(left+right)/2),referencePitch:pitch,pitch,range:300,visiblePass:true};
}

function outsideStand(course,samples,event,sees){
  const p=samples[0],si=Math.sin(p.heading),co=Math.cos(p.heading);
  const open=event.side?-event.side:1;
  const approach=samples.find(s=>(p.x-s.x)*si+(p.d-s.d)*co>4);
  const grade=approach?clamp((p.y-approach.y)/Math.hypot(p.x-approach.x,p.d-approach.d),-1.3,1):0;
  // Place the observer close to the flight line and at its projected height:
  // a steep descent can fall several metres during the last few frames.
  for(const [ahead,lateral] of [[12,9],[15,11],[18,9],[20,14],[22,7],[23,16],[25,5],[28,10]]){
    for(const side of [open,-open]){
      const x=p.x+si*ahead+co*side*lateral,d=p.d+co*ahead-si*side*lateral;
      const y=Math.max(groundAt(course,x,d)+2,p.y+grade*ahead+2);
      if(Math.abs(y-p.y)>29)continue;
      const stand=framePassage({x,y,d},samples,course,sees);
      if(stand)return {...stand,focusTime:event.time,frontSide:side};
    }
  }
  return null;
}

export function buildReplayShots(recording,course,points,gravel,sees){
  const end=recording.duration;
  const follow=(start,stop)=>({start,end:stop,kind:'follow',view:'orbit',orbit:chase,label:locText("Verfolger")});
  if(end<5.8)return [follow(0,end)];
  const events=flightEvents(course,points);
  if(gravel&&gravel.highlightTime>gravel.focusTime+.7){
    events.push({kind:'gravel',label:locText("Kiesbank"),time:gravel.highlightTime,score:7,side:0});
  }
  events.sort((a,b)=>b.score-a.score||a.time-b.time);
  const chosen=[],limit=Math.min(12,Math.max(1,Math.floor(end/7)));
  for(const event of events){
    if(chosen.length>=limit)break;
    const bank=event.kind==='gravel';
    let start=Math.max(0,event.time-(bank?3.2:2.7));
    let stop=Math.min(end,(event.lastTime??event.time)+(bank?1.45:.24));
    if(start<minHold)start=event.time>=minHold+1?minHold:0;
    stop=Math.min(end,Math.max(stop,start+minHold));
    if(end-stop<minHold)stop=end;
    if(stop-start<minHold || chosen.some(s=>start<s.end+minHold&&stop>s.start-minHold))continue;
    const samples=shotSamples(recording,start,stop,event);
    const stand=bank?framePassage(gravel,samples,course,sees):outsideStand(course,samples,event,sees);
    if(bank&&!stand)continue;
    const shot={start,end:stop,focusTime:event.time,kind:event.kind,label:event.label};
    if(stand){
      shot.view=bank?'gravel':'curve';shot.stand={...stand,focusTime:event.time};
    }else{
      // A narrow or winding cleft can hide every fixed lookout. Keep the
      // feature in shot via the collision-checked moving boom on its open side.
      shot.view='orbit';shot.orbit={yaw:(event.side===1?-1:1)*44,elevation:15,radius:8};
    }
    chosen.push(shot);
  }
  chosen.sort((a,b)=>a.start-b.start);
  const timeline=[];let cursor=0;
  for(const shot of chosen){
    if(shot.start>cursor)timeline.push(follow(cursor,shot.start));
    timeline.push(shot);cursor=shot.end;
  }
  if(cursor<end||!timeline.length)timeline.push(follow(cursor,end));
  return timeline;
}

export function replayDirectorShot(plan,time){
  const shots=plan?.shots;
  if(!shots?.length)return null;
  let lo=0,hi=shots.length-1;
  while(lo<hi){
    const mid=Math.ceil((lo+hi)/2);
    if(shots[mid].start<=time)lo=mid;else hi=mid-1;
  }
  return shots[lo];
}
