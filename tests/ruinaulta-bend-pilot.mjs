const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function rhineBendInput(f,line) {
  const inner=line==='kiesbank',ahead=f.d+(inner?70:96);
  const merge=clamp((ahead-385)/125,0,1);
  const x=f.course.routeCenter(ahead)+(inner?52:-77+68*merge);
  const error=Math.atan2(x-f.x,ahead-f.d)-f.heading;
  const scale=f.mode==='advanced'?.93/1.18:f.mode==='extreme'?.78:1;
  const turn=clamp(3.35*Math.atan2(Math.sin(error),Math.cos(error))-.55*f.roll,-1,1);
  return {turn:turn*scale,pitch:inner?(f.d>423?.68:-.57):.79};
}
