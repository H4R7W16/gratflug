const clamp=value=>Math.max(-1,Math.min(1,value));

export function caillePracticeInput(f,variant='aligned') {
  const [,x,d,,yaw]=f.course.freeExits.passage;
  const angle=yaw*Math.PI/180, ux=Math.sin(angle), ud=Math.cos(angle);
  const station=(f.x-x)*ux+(f.d-d)*ud;
  const lateral=variant==='centered'?(station<145?21:-16):variant==='shifted'?5:0;
  const ahead=station+24;
  const error=Math.atan2(x+ux*ahead+ud*lateral-f.x,d+ud*ahead-ux*lateral-f.d)-f.heading;
  const gain=f.mode==='advanced'?.93/1.18:1;
  const turn=gain*clamp(4.5*Math.atan2(Math.sin(error),Math.cos(error))-.55*f.roll);
  return {turn,pitch:f.elapsed<2.9?(f.mode==='extreme'?-.58:-.76):.55};
}
