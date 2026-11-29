const intervals={
  outer:{
    beginner:[[7.724,-0.46,0.363],[15.234,0.269,0.241],[999,0.183,0.534]],
    advanced:[[7.724,-0.3634,0.33651727],[15.234,0.21251,0.2534986],[999,0.146122,0.50083065]],
    extreme:[[6.4154,-0.483,0.44511048],[12.39315895,0.28336108,-0.04260732],[849.15,0.19215,0.50918375]],
  },
  inner:{
    beginner:[[6.297,0.224,0.144],[8.437,0.098,0.573],[12,-0.062,0.632],[18.085,-0.91,0.408],[21.409,0.452,0.54],[999,0.238,0.301]],
    advanced:[[6.2484826,0.17560334,0.11586674],[8.62641997,0.07742,0.55985326],[12,-0.04798542,0.62635732],[18.085,-0.7189,0.39354356],[21.54202988,0.35522211,0.63484677],[999,-0.01417981,-0.01734531]],
    extreme:[[5.23312893,0.31951134,0.21490505],[5.88312893,-0.13096854,0.35524577],[11.39893116,-0.1238762,0.30315934],[13.92378453,-1,-0.10841259],[18.12934851,0.10446185,1],[849.15,-0.11309561,1]],
  },
};

const clamp=value=>Math.max(-1,Math.min(1,value));
export function canopyControls(f,target){
  const error=Math.atan2(target.x-f.x,target.d-f.d)-f.heading;
  const range=Math.hypot(target.x-f.x,target.d-f.d);
  return {turn:clamp(Math.atan2(Math.sin(error),Math.cos(error))*1.9-.52*f.roll/.24),
    pitch:clamp((f.clearance/Math.max(20,range)-.215)*-4)};
}
export function oeschinenseeControls(f,route,variation=0){
  if(f.phase==='canopy'){
    const [e,n]=route==='outer'?[2621030,1149550]:[2621040,1149525];
    return canopyControls(f,f.course.geo.toLocal(e,n));
  }
  const index=intervals[route][f.mode].findIndex(([end],i)=>f.elapsed<end+(i===0?variation*.12:0)-1e-7);
  const [,turn,pitch]=intervals[route][f.mode][index];
  return {turn,pitch:pitch+(index===0?variation*.008:0)};
}
