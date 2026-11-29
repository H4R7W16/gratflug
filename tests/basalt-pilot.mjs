const clamp=value=>Math.max(-1,Math.min(1,value));

export function basaltApproachInput(f,route,offset=0) {
  if(route==='straight')return {turn:0,pitch:0};
  const ahead=f.d+65;
  const target=route==='aligned'?-52:route==='inside'?Math.min(-29,-37+.32*(ahead-900))+offset:-102+.20*Math.max(0,ahead-906);
  const error=Math.atan2(target-f.x,ahead-f.d)-f.heading;
  return {
    turn:clamp(3*Math.atan2(Math.sin(error),Math.cos(error))-.6*f.roll),
    pitch:route==='aligned'?0:route==='inside'?(f.d<813?-.10:.32):.52,
  };
}
