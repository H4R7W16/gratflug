const clamp=(v,min=-1,max=1)=>Math.max(min,Math.min(max,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const rad=Math.PI/180;
export function bigBendPilot(f,route='wall',variation=0){
  const ahead=route==='wide'?7.1:7.9;
  const turnTime=f.mode==='extreme'?ahead*.855:ahead;
  const heading=(f.elapsed>=turnTime+variation?101:178)*rad;
  const turn=clamp(1.8*wrap(heading-f.heading)-.21*f.roll,-.8,.8);
  return {turn:f.mode==='advanced'?turn*.93/1.18:turn,pitch:.09,wingArea:.56};
}

export function bigBendCanopy(f,target=f.course.glideRoute.landing){
  const dx=target.x-f.x,dd=target.d-f.d;
  const range=Math.hypot(dx,dd);
  const glide=f.clearance/Math.max(14,range);
  let desired=Math.atan2(dx,dd);
  if(glide>.27&&range<100&&f.clearance>18)desired=wrap(desired+Math.PI*.61);
  return {turn:clamp(2.6*wrap(desired-f.canopy.heading)-.30*f.roll/.24),pitch:clamp((glide-.215)*5)};
}

export function bigBendDeploy(f,route='wall'){
  if(route==='wide')return f.mode==='extreme'?14.5:16.5;
  return f.mode==='extreme'?15.5:f.mode==='advanced'?16.5:17.3;
}
