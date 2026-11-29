import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight,startFlight,updateFlight} from '../docs/flight.mjs';
import {withGateRoute} from '../docs/gate-routes.mjs';
import {viamalaCourse} from '../docs/viamala-course.mjs';
import {createTestPilot} from './viamala-pilot.mjs';
import {DEFAULT_CAMERA,placeChaseCamera} from '../docs/suit-view.mjs';

function closestEyeClearance(f,camera,yaw) {
  const cos=Math.cos(yaw), sin=Math.sin(yaw);
  const x=f.x+camera.x*cos+camera.z*sin, d=f.d+camera.x*sin-camera.z*cos;
  let lowest=Infinity;
  for(const turn of [0,Math.PI/4,Math.PI/2,Math.PI*.75]){
    const co=Math.cos(yaw+turn), si=Math.sin(yaw+turn);
    // Wide IPD and the four lower corners of the two 5-cm near planes.
    for(const eye of [-.037,.037]){
      for(const edge of [-.07,0,.07]){
        const across=eye+edge, ahead=edge===0?0:.05;
        const floor=f.course.terrainHeight(x+across*co-ahead*si,d+across*si+ahead*co);
        lowest=Math.min(lowest,f.y+camera.y-(edge===0?0:.07)-floor);
      }
    }
  }
  return lowest;
}

test('Viamala Felslinie: both chase eyes clear the rock through the opposing flight direction',()=>{
  const course=withGateRoute(viamalaCourse,'felslinie'),flight=createFlight(course);
  const {samples,wallSection}=course.glideRoute;
  const camera={set(x,y,z){Object.assign(this,{x,y,z});}};
  const settings=[DEFAULT_CAMERA];
  for (const distance of [-3,0,6]) for (const side of [-1.5,1.5]) {
    settings.push({distance,side,height:.3});
  }
  let enclosed=0;
  for(const sample of samples){
    const {x,y,d,heading,station}=sample;
    Object.assign(flight,{x,y,d,heading,clearance:y-course.terrainHeight(x,d)});
    if(station>=wallSection.from && station<=wallSection.to)enclosed++;
    for(const position of settings){
      placeChaseCamera(camera,flight,-heading,position);
      assert.ok(closestEyeClearance(flight,camera,-heading)>=0,'chase camera intersects terrain at '+station);
    }
  }
  assert.ok(enclosed>=2);
});

for(const mode of ['beginner','advanced']){
  test('Viamala '+mode+': both eyes and near-plane corners stay outside steep rock on either chase side',()=>{
    const flight=createFlight(viamalaCourse,mode);
    startFlight(flight);
    const settings=[DEFAULT_CAMERA,...[-1.5,1.5].map(side=>({side,height:.3,distance:6}))];
    const camera={set(x,y,z){this.x=x;this.y=y;this.z=z;}};
    const shortened=[0,0,0];
    const controls=mode==='advanced'?createTestPilot('arms',72):()=>({});
    while(flight.phase==='flying'){
      updateFlight(flight,controls(flight),1/72);
      const yaw=-flight.heading;
      for(let i=0;i<settings.length;i++){
        placeChaseCamera(camera,flight,yaw,settings[i]);
        if(camera.z<settings[i].distance-.01)shortened[i]++;
        const clearance=closestEyeClearance(flight,camera,yaw);
        assert.ok(clearance>=0,'camera '+i+' in rock at '+flight.d.toFixed(2)+' by '+(-clearance).toFixed(3)+' m');
      }
    }
    assert.equal(flight.phase,'canopy');
    assert.equal(shortened[0],0,'centred default camera moves in clear terrain');
    assert.ok(shortened[1]>0 && shortened[2]>0);
  });
}
