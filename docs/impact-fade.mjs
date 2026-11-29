import * as THREE from './vendor/three.module.js';

// Only scheduled cuts have a lead-in. Pausing and inspecting a frame keeps it clear.
export function replayCutShade(playback){
  const shot=playback?.shot;
  if(!shot || playback.paused)return 0;
  const since=shot.start>0 ? playback.time-shot.start : Infinity;
  const until=shot.end<playback.duration ? shot.end-playback.time : Infinity;
  const edge=Math.max(0,Math.min(since/.14,until/.09,1));
  return .70*(1-edge*edge*(3-2*edge));
}

// Clip-space shading reaches both eyes without imposing an orientation on the head.
export function createImpactFade(scene) {
  const material=new THREE.ShaderMaterial({
    uniforms:{darkness:{value:0}, tint:{value:new THREE.Color()}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform float darkness; uniform vec3 tint; void main(){gl_FragColor=vec4(tint,darkness);}',
    depthTest:false,depthWrite:false,toneMapped:false,transparent:true,
  });
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  sheet.frustumCulled=false;sheet.visible=false;sheet.renderOrder=90;scene.add(sheet);
  let start=null, soft=false;
  return {
    begin(impact){
      start=performance.now();soft=impact?.kind==='touchdown';
      material.uniforms.tint.value.setHex(impact?.kind==='lava' ? 0x3b241e : 0x10252c);
    },
    locked(){return start!==null && performance.now()-start<(soft?340:550);},
    update(phase,cutShade=0){
      if(phase==='replay' && cutShade>0){
        start=null;
        material.uniforms.tint.value.setHex(0x081219);
        material.uniforms.darkness.value=cutShade;
        sheet.visible=true;return;
      }
      if(phase!=='crashed'){start=null;sheet.visible=false;return;}
      if(start===null)return;
      const t=(performance.now()-start)/1000;
      const peak=soft ? .38 : .82, rise=soft ? .21 : .13;
      const amount=t<rise?peak*t/rise: .20+(peak-.20)*Math.exp(-(t-rise)*2.8);
      material.uniforms.darkness.value=amount;sheet.visible=true;
    }
  };
}
