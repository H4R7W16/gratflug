
const clamp=value=>Math.max(-1,Math.min(1,value));
const angle=delta=>Math.atan2(Math.sin(delta),Math.cos(delta));

export function etretatCanopy(f,target=f.course.glideRoute.landing){
  const distance=Math.hypot(target.x-f.x,target.d-f.d);
  const glide=f.clearance/Math.max(18,distance);
  const course=Math.atan2(target.x-f.x,target.d-f.d);
  const heading=glide>.27 && distance<105 && f.clearance>19?course+Math.PI*.61:course;
  return {turn:clamp(2.6*angle(heading-f.canopy.heading)-.30*f.roll/.24),
    pitch:clamp((glide-.215)*5)};
}

export function etretatPilot(f,route='outer',variation=0){
  if(f.phase==='canopy')return etretatCanopy(f);
  const wide=route==='wide',extreme=f.mode==='extreme';
  const change=(wide?(extreme?2.4:3.15):(extreme?6.3:7.4))+variation*.16;
  const aim=(wide?5:-3)*Math.PI/180;
  return {turn:f.elapsed<change?0:Math.max(-.75,Math.min(.75,1.8*angle(aim-f.heading))),
    pitch:(f.elapsed<change?.09:.13)+variation*.01};
}

export function etretatDeploy(f,route='outer'){
  if(route==='wide')return f.mode==='extreme'?6.06:7.45;
  return f.mode==='extreme'?9.0:10.2;
}
