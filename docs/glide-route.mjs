// Project a world position onto the horizontal reference line for the route HUD.
export function glideProgress(samples){
  return function progressAt(x,d){
    let nearest=Infinity,station=0;
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i];
      const dx=b.x-a.x,dd=b.d-a.d;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(d-a.d)*dd)/(dx*dx+dd*dd)));
      const squared=(x-a.x-t*dx)**2+(d-a.d-t*dd)**2;
      if(squared<nearest){
        nearest=squared;
        station=a.station+t*(b.station-a.station);
      }
    }
    return station;
  };
}
