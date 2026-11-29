import * as THREE from './vendor/three.module.js';
import {cloudNoise} from './discovery-smoke.mjs';

export const TRAIL_LIFETIME=8;
const interval=.035;
const maxPuffs=2*(Math.ceil(TRAIL_LIFETIME/interval)+2);

export function createFlightTrail(){
  const hands=[-1,1].map(side=>({side,puffs:[],previous:null}));

  function clear(){
    for(const hand of hands){
      hand.puffs.length=0;
      hand.previous=null;
    }
  }

  function record(time,mask,anchor){
    for(let index=0;index<hands.length;index++){
      const hand=hands[index];
      const {side,puffs,previous}=hand;
      if(!(mask & (1<<index))){
        hand.previous=null;
        continue;
      }
      const {x,y,z}=anchor(side);
      const last=puffs.at(-1)?.time??-Infinity;
      const gap=time-(previous?.time??-Infinity);
      if(gap<=0)continue;
      if(gap>.12){
        if(time-last>=interval-1e-8)puffs.push({time,x,y,z,side});
      }else{
        // Equal spacing on the simulation clock, even when a render frame is late.
        for(let t=last+interval;t<=time+1e-8;t+=interval){
          const u=THREE.MathUtils.clamp((t-previous.time)/gap,0,1);
          puffs.push({time:Math.min(t,time),x:THREE.MathUtils.lerp(previous.x,x,u),
            y:THREE.MathUtils.lerp(previous.y,y,u),z:THREE.MathUtils.lerp(previous.z,z,u),side});
        }
      }
      hand.previous={time,x,y,z};
    }
  }

  function visit(time,draw){
    if(!Number.isFinite(time))return;
    const oldest=time-TRAIL_LIFETIME;
    for(const {puffs} of hands){
      let lo=0,hi=puffs.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(puffs[mid].time<=oldest+1e-8)lo=mid+1;
        else hi=mid;
      }
      for(let i=lo;i<puffs.length && puffs[i].time<=time;i++)draw(puffs[i],time-puffs[i].time);
    }
  }

  return {clear,record,visit};
}

const vertexShader=`
attribute vec4 aPuff;
attribute float aSeed;
varying vec2 vCloud;
varying vec3 vPuff;
#include <fog_pars_vertex>
void main(){
  float age=aPuff.w;
  float billow=pow(age,.50);
  vec3 drift=vec3(.48 + sin(aSeed*60.0)*.73,1.75,.42*cos(aSeed*43.0))*age;
  vec4 mvPosition=modelViewMatrix*vec4(aPuff.xyz+drift,1.0);
  vPuff=vec3(age,aSeed,smoothstep(.34,1.6,-mvPosition.z));
  vCloud=position.xy;
  float radius=(.30+3.65*billow)*(.85+.30*aSeed);
  mvPosition.xy+=position.xy*radius;
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader=`
uniform sampler2D uCloud;
varying vec2 vCloud;
varying vec3 vPuff;
#include <fog_pars_fragment>
void main(){
  float age=vPuff.x, seed=vPuff.y;
  vec2 samplePoint=vCloud*.46+vec2(seed*2.23,seed*.68-age*.3);
  vec2 flow=texture2D(uCloud,samplePoint*.66).rg-.5;
  float grain=texture2D(uCloud,samplePoint+flow*.25).g;
  vec2 contour=vCloud+flow*.29;
  float edge=1.0-smoothstep(.25,.98,dot(contour,contour));
  float density=edge*smoothstep(.23,.66,grain+edge*.17);
  float opacity=.62*(1.0-smoothstep(.07,1.0,age))*vPuff.z*density;
  vec3 smoke=mix(vec3(.40,.47,.48),vec3(.91,.94,.93),smoothstep(.20,.77,grain+vCloud.y*.19));
  gl_FragColor=vec4(smoke,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createFlightTrailView(){
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  const puffs=new THREE.InstancedBufferAttribute(new Float32Array(maxPuffs*4),4).setUsage(THREE.DynamicDrawUsage);
  const seeds=new THREE.InstancedBufferAttribute(new Float32Array(maxPuffs),1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aPuff',puffs);
  geometry.setAttribute('aSeed',seeds);
  const material=new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uCloud:{value:cloudNoise()}},
    vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Handrauch';
  mesh.frustumCulled=false;
  mesh.visible=false;
  let count=0;

  function add(puff,age){
    if(count>=maxPuffs)return;
    puffs.setXYZW(count,puff.x,puff.y,puff.z,age/TRAIL_LIFETIME);
    const seed=Math.sin(puff.time*127.1+puff.side*19.7)*43758.54;
    seeds.setX(count,seed-Math.floor(seed));
    count++;
  }

  function update(trail,time){
    count=0;
    trail.visit(time,add);
    mesh.visible=count>0;
    if(!count)return;
    geometry.instanceCount=count;
    puffs.clearUpdateRanges();
    puffs.addUpdateRange(0,count*4);
    seeds.clearUpdateRanges();
    seeds.addUpdateRange(0,count);
    puffs.needsUpdate=seeds.needsUpdate=true;
  }

  return {mesh,update};
}
