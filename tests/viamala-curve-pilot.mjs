const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function viamalaCurveInput(f,variant='early'){
  const ahead=f.d-210;
  const riverOffset=-4+7*clamp((500-f.d)/225,0,1)+6*Math.max(0,1-Math.abs(f.d-430)/115);
  const laterEntry=variant==='late'?14*clamp((f.d-334)/70,0,1):0;
  const error=Math.atan2(f.course.routeCenter(ahead)+riverOffset+laterEntry-f.x,ahead-f.d)-f.heading;
  const sensitivity=f.mode==='advanced'?.93/1.18:f.mode==='extreme'?.82:1;
  return {turn:clamp(3.15*Math.atan2(Math.sin(error),Math.cos(error)),-.91,.91)*sensitivity,
    pitch:f.d<540?.75:-.35};
}
