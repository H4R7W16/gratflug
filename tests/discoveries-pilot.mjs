// Stick-equivalent inputs for reproducible real-time reference flights. These
// pilots steer through the ordinary simulation; the game never consults them.
const clamp=value=>Math.max(-1,Math.min(1,value));

function turnToward(f,x,d) {
  const error=Math.atan2(x-f.x,d-f.d)-f.heading;
  return clamp(3*Math.atan2(Math.sin(error),Math.cos(error))-.6*f.roll);
}

export function discoveryReferenceInput(f, variation=0) {
  const id=f.course.id;
  if(f.canopy) {
    const [turn,time]=id==='caille'?[-.22,4]:id==='muerrenfluh'?[-.38,7]:[-.7,10];
    return {turn:f.canopy.elapsed<=time?turn:0,pitch:0};
  }
  if(id==='caille') {
    const dive=f.mode==='extreme'?-.58:-.75;
    return {turn:variation*.007,pitch:f.elapsed<3+variation*.06?dive:.5};
  }
  if(id==='muerrenfluh') {
    const ahead=f.d+80;
    return {turn:turnToward(f,80-.26*(ahead-420)+variation,ahead),
      pitch:f.d<285+variation*2?(f.mode==='extreme'?-.47:-.60):.15};
  }
  const ahead=f.d+75;
  const dive={beginner:-.78,advanced:-.69,extreme:-.56}[f.mode];
  return {turn:turnToward(f,f.course.riverCenter(ahead)-13+variation,ahead),
    pitch:f.d<557+variation*2?dive:.65};
}

export function shouldDeployDiscovery(f) {
  return f.d>({silbergrat:850,muerrenfluh:820,caille:47}[f.course.id]);
}
