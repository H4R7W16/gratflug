import {createFlightTrail} from './flight-trail.mjs';
// Rendering history of a single run. The course is static scenery shared with
// the renderer. The poses, gate scores, velocity and canopy state used during
// playback are copied out of the live flight.
const flightFields=[
  'x','y','d','heading','pitch','roll','speed','travelSpeed','clearance','elapsed',
  'sideSpeed','liftSpeed','freeDistance','freeDrop','freeAirSpeed','freeAngle',
];
const poseFields=[
  'leftOpen','rightOpen','leftRise','rightRise','leftSweep','rightSweep',
  'leftArmAngle','rightArmAngle','leftArmDepth','rightArmDepth','headPitchDegrees','headRollDegrees',
];
const canopyFields=['open','elapsed','heading','leftBrake','rightBrake','horizontalSpeed','verticalSpeed','deploymentDistance','deploymentProgress'];
const velocityFields=['x','y','d'];
const interval=1/20, regularFrameLimit=4096;
const active=phase=>phase==='flying'||phase==='canopy';
const terminal=phase=>phase==='finished'||phase==='crashed';

function numericSnapshot(source,fields){
  const values={};
  for(const key of fields)values[key]=Number.isFinite(source?.[key])?source[key]:undefined;
  return values;
}

function interpolate(out,from,to,fields,ratio){
  for(const key of fields){
    const a=from[key],b=to?.[key];
    if(!ratio || a===undefined || b===undefined){out[key]=a;continue;}
    let delta=b-a;
    if(key==='heading' && Math.abs(delta)>Math.PI)delta=Math.atan2(Math.sin(delta),Math.cos(delta));
    out[key]=a+delta*ratio;
  }
}

function simTime(f){
  return Number.isFinite(f.elapsed)?f.elapsed+(f.canopy?.elapsed??0):undefined;
}

export function createFlightReplay(){
  const trail=createFlightTrail();
  let frames=[],gateScores=[],context=null;
  let recording=false,complete=false,time=0,origin=0,spacing=interval,nextDue=0;
  const defaultPose={};
  // A renderer can pass Object.create(liveFlight). Always give it its own
  // writable containers instead of writing through inherited live properties.
  const buffers=new WeakMap();

  function clear(){
    trail.clear();
    frames=[];gateScores=[];context=null;
    recording=false;complete=false;time=0;origin=0;spacing=interval;nextDue=0;
  }

  function store(f,pose,keyframe){
    const last=frames.at(-1);
    const snap={
      t:time,keyframe,values:numericSnapshot(f,flightFields),pose:numericSnapshot(pose,poseFields),
      phase:f.phase,passed:f.passed??0,hits:f.hits??0,passageIndex:f.passageIndex??0,
      freeEnd:f.freeEnd??null,crashReason:f.crashReason??null,boundaryWarning:!!f.boundaryWarning,
      finishCrossed:!!f.finishCrossed,finishMissed:!!f.finishMissed,
      velocity:f.velocity?numericSnapshot(f.velocity,velocityFields):null,
      canopy:f.canopy?{...numericSnapshot(f.canopy,canopyFields),reason:f.canopy.reason,outcome:f.canopy.outcome??null}:null,
      impact:f.impact?{kind:f.impact.kind,surface:f.impact.surface,speed:f.impact.speed,
        normalSpeed:f.impact.normalSpeed,severity:f.impact.severity}:null,
    };
    // A score is immutable once crossed. One scorecard and the recorded count
    // reconstruct all gate colours in either playback direction.
    for(let i=last?.passed??0;i<snap.passed;i++)gateScores[i]=f.gateResults?.[i]??null;
    if(last && last.t===time){
      snap.keyframe||=last.keyframe;
      frames[frames.length-1]=snap;
    }else frames.push(snap);

    // 20 Hz for about 3 min 25 s. On longer flights halve the retained regular
    // samples and the future rate together; keep the start, gates and phases.
    if(frames.length>=regularFrameLimit+gateScores.length){
      frames=frames.filter((frame,i)=>frame.keyframe || i%2===0 || i===frames.length-1);
      spacing*=2;
    }
    nextDue=(Math.floor((time+1e-8)/spacing)+1)*spacing;
  }

  function begin(f,pose){
    if(!f || f.phase!=='flying')return false;
    clear();
    context={course:f.course,activity:f.activity,exitId:f.exitId,mode:f.mode,heightAssist:!!f.heightAssist};
    gateScores=Array(f.gateResults?.length??0).fill(null);
    origin=simTime(f)??0;recording=true;
    store(f,pose,true);
    return true;
  }

  function record(f,pose,dt=0){
    if(!recording || !f || (!active(f.phase)&&!terminal(f.phase)))return false;
    // Physics clips the last step at contact and freezes wing time under the
    // canopy. Summing both simulation clocks also excludes menu and pause time.
    const clock=simTime(f);
    time=clock===undefined?time+(Number.isFinite(dt)&&dt>0?dt:0):Math.max(time,clock-origin);
    const last=frames.at(-1);
    const changed=last.phase!==f.phase || last.passed!==(f.passed??0) || !!last.canopy!==!!f.canopy;
    if(changed || terminal(f.phase) || time+1e-8>=nextDue)store(f,pose,changed||terminal(f.phase));
    if(terminal(f.phase)){complete=true;recording=false;}
    return true;
  }

  function finish(f,pose){
    if(complete)return true;
    if(!f || !terminal(f.phase))return false;
    return record(f,pose);
  }

  function sample(seconds,out,pose=defaultPose){
    if(!complete || !out)return null;
    const t=Math.max(0,Math.min(time,Number.isNaN(seconds)?0:seconds??0));
    let lo=0,hi=frames.length-1;
    while(lo<hi){
      const mid=Math.ceil((lo+hi)/2);
      if(frames[mid].t<=t)lo=mid;else hi=mid-1;
    }
    const a=frames[lo],b=frames[Math.min(lo+1,frames.length-1)];
    const ratio=a===b?0:(t-a.t)/(b.t-a.t);
    let cache=buffers.get(out);
    if(!cache){cache={gates:[],velocity:{},canopy:{},impact:{}};buffers.set(out,cache);}

    Object.assign(out,context);
    interpolate(out,a.values,b.values,flightFields,ratio);
    interpolate(pose,a.pose,b.pose,poseFields,ratio);
    out.phase=a.phase;out.passed=a.passed;out.hits=a.hits;out.passageIndex=a.passageIndex;
    out.freeEnd=a.freeEnd;out.crashReason=a.crashReason;out.finishCrossed=a.finishCrossed;
    out.finishMissed=a.finishMissed;out.boundaryWarning=a.boundaryWarning;
    out.sceneryPreview=false;out.pausedFrom=null;
    cache.gates.length=gateScores.length;
    for(let i=0;i<gateScores.length;i++)cache.gates[i]=i<a.passed?gateScores[i]:null;
    out.gateResults=cache.gates;
    out.impact=a.impact?Object.assign(cache.impact,a.impact):null;
    out.velocity=a.velocity?cache.velocity:null;
    if(a.velocity)interpolate(cache.velocity,a.velocity,b.velocity,velocityFields,ratio);
    out.canopy=a.canopy?cache.canopy:null;
    if(a.canopy){
      interpolate(cache.canopy,a.canopy,b.canopy,canopyFields,ratio);
      cache.canopy.reason=a.canopy.reason;cache.canopy.outcome=a.canopy.outcome;
    }
    return pose;
  }

  function recordTrail(mask,anchor){
    if(recording)trail.record(time,mask,anchor);
  }

  return {begin,record,finish,clear,sample,recordTrail,trail,get duration(){return time;},get available(){return complete;}};
}
