import {createTrackedPilot} from './tracked-pilot.mjs';
import {viamalaCourse as course} from '../docs/viamala-course.mjs';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const heading=d=>Math.atan2(course.routeCenter(d+3)-course.routeCenter(d-3),6);

// Test pilot observes the visible line and next gate ten times per second.
// It can only send normal controls. Positions/velocity of the flight are read-only.
function watchAhead(f,fastFinish) {
  const d=f.d,v=f.speed, bend=course.corridor.curvature(d);
  let tight=0;
  for(let ahead=0;ahead<=46;ahead+=4)tight=Math.max(tight,Math.abs(course.corridor.curvature(d+ahead)));
  let pitch=clamp((tight-.012)*24,-.35,.88);
  for(const ahead of [10,22,36]){
    const s=d+ahead, x=course.routeCenter(s), a=heading(s), y=course.routeAltitude(s);
    const blocked=side=>course.terrainHeight(x+side*3.5*Math.cos(a),s-side*3.5*Math.sin(a))>y-2;
    if(blocked(-1)&&blocked(1))pitch=Math.max(pitch,.84);
  }
  if(d>course.length-100)pitch=.55*clamp((d-course.length+100)/45,0,1);
  if(fastFinish && d>course.length-40)pitch=-.85;
  const gate=course.gates[f.passed];
  const lead=clamp(v*.58,7,22)*Math.cos(heading(d)), ahead=d+lead;
  let offset=0;
  if(gate){
    if(gate.radius<3 && gate.y-course.routeAltitude(gate.d)<-.4){
      const remaining=course.distanceAlong(gate.d)-course.distanceAlong(d);
      pitch*=.4+.6*clamp((remaining-12)/30,0,1);
    }
    const remaining=course.distanceAlong(gate.d)-course.distanceAlong(ahead);
    offset=(gate.x-course.routeCenter(gate.d))*Math.cos(heading(gate.d))*clamp((40-remaining)/22,0,1)*(f.passed===0?1:.65);
    for(const look of [0,3,6,10]){
      const s=ahead+look, cos=Math.cos(heading(s));
      while(Math.abs(offset)>.12 && course.terrainHeight(course.routeCenter(s)+offset/cos,s)+4>course.routeAltitude(s))offset*=.77;
    }
  }
  const aim=course.routeCenter(ahead)+offset/Math.cos(heading(ahead));
  const track=f.velocity?Math.atan2(f.velocity.x,f.velocity.d):f.heading;
  const error=Math.atan2(aim-f.x,lead)-track;
  const turn=clamp((3*error+.05*bend*v)/(2.15-.018*v),-.92,.92);
  return {turn,pitch};
}

export function createTestPilot(scheme,hz,fastFinish=false){
  const arms=createTrackedPilot();
  let frame=0,lastTick=-1,command={turn:0,pitch:0},turnCarry=0,pitchCarry=0;
  return f=>{
    const tick=Math.floor(frame++/hz/.10);
    if(tick!==lastTick){
      lastTick=tick;
      command=watchAhead(f,fastFinish);
      if(scheme==='keys'){
        turnCarry+=command.turn;pitchCarry+=command.pitch;
        command.turn=Math.abs(turnCarry)>.47?Math.sign(turnCarry):0;
        command.pitch=Math.abs(pitchCarry)>.47?Math.sign(pitchCarry):0;
        turnCarry-=command.turn;pitchCarry-=command.pitch;
      }
    }
    if(scheme!=='arms')return command;
    return arms(command.turn,command.pitch,hz);
  };
}
