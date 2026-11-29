import * as THREE from './vendor/three.module.js';
import {createCourseSky,setCourseLight} from './course-sky.mjs';
import {grid,vertexHeight} from './geodata/big-bend-dem.mjs';

let preparation,ortho,stone;
export function prepareBigBendScenery(){
  if(!preparation)preparation=Promise.all(['big-bend-ortho.webp','big-bend-sandstone.webp'].map(async name=>{
    const image=new Image();
    image.decoding='async';
    image.src=new URL('./geodata/'+name,import.meta.url).href;
    await image.decode();
    return image;
  })).then(loaded=>{[ortho,stone]=loaded;}).catch(error=>{preparation=null;throw error;});
  return preparation;
}

function canyonMaterial(clock,sun,horizon){
  const map=new THREE.Texture(ortho);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  map.needsUpdate=true;
  const detail=new THREE.Texture(stone);
  detail.wrapS=detail.wrapT=THREE.RepeatWrapping;
  detail.anisotropy=2;
  detail.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map});
  material.addEventListener('dispose',()=>detail.dispose());
  material.onBeforeCompile=shader=>{
    shader.uniforms.riverTime=clock;
    shader.uniforms.stoneDetail={value:detail};
    shader.uniforms.canyonSun={value:sun};
    shader.uniforms.canyonHorizon={value:horizon};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 canyonPoint; varying vec3 canyonNormal;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ncanyonPoint = position; canyonNormal = normal;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 canyonPoint; varying vec3 canyonNormal; uniform float riverTime; uniform sampler2D stoneDetail; uniform vec3 canyonSun; uniform vec3 canyonHorizon;')
      .replace('#include <map_fragment>',[
        '#include <map_fragment>',
        'vec3 face = normalize(canyonNormal);',
        'float rock = smoothstep(.17,.60,1.0-face.y);',
        // Project the bedding along both wall directions and favour the one facing out.
        'float wallX = pow(abs(face.x),3.0);',
        'float wallZ = pow(abs(face.z),3.0);',
        'float seam = 3.8*sin(.017*canyonPoint.x-.027*canyonPoint.z);',
        'float bedding = canyonPoint.y + seam;',
        'vec3 flank = texture2D(stoneDetail,vec2(canyonPoint.z+.13*canyonPoint.x,bedding)/vec2(158.0,112.0)).rgb;',
        'vec3 spur = texture2D(stoneDetail,vec2(canyonPoint.x-.17*canyonPoint.z,bedding+38.0)/vec2(158.0,112.0)).rgb;',
        'vec3 layers = mix(spur,flank,wallX/max(.0001,wallX+wallZ));',
        'float sunlit = smoothstep(-.19,.79,dot(face,canyonSun));',
        'vec3 light = mix(vec3(.55,.63,.76),vec3(1.16,1.04,.89),sunlit);',
        'float upper = smoothstep(1370.0,1970.0,canyonPoint.y+95.0*(layers.r-.48));',
        'vec3 sand = mix(vec3(.435,.168,.088),vec3(.69,.466,.305),upper);',
        'float pale = smoothstep(.52,.78,layers.r);',
        'sand = mix(sand,vec3(.68,.47,.335),pale*.36);',
        'sand = mix(sand,sand*vec3(.46,.52,.60),layers.b*.83);',
        'vec3 rockColor = sand*light*(.72+.56*layers.r)*(1.0-.34*layers.g);',
        // Restrained sky bounce recovers the darkest baked shadows in the orthophoto.
        'float luma = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));',
        'float bounce = 1.0-smoothstep(.025,.19,luma);',
        'vec3 ground = diffuseColor.rgb*mix(vec3(.88,.92,1.00),vec3(1.09,1.03,.93),sunlit);',
        'ground += vec3(.037,.040,.044)*bounce;',
        'vec3 land = mix(ground,rockColor,rock*.88);',
        // The orthophoto alpha stores signed bank distance in the range -8 to +8 m.
        'float shore = (diffuseColor.a-.5)*16.0;',
        'vec2 flowPoint = canyonPoint.xz;',
        'float bend = sin(dot(flowPoint,vec2(.136,.091)));',
        'float phase = dot(flowPoint,vec2(1.16,.72))+1.62*bend+.82*sin(dot(flowPoint,vec2(-.28,.36)))-riverTime*1.22;',
        'float crossPhase = dot(flowPoint,vec2(-.41,1.82))+.57*sin(dot(flowPoint,vec2(.31,.13)))+riverTime*.71;',
        'float phaseFade = 1.0-smoothstep(.65,2.65,fwidth(phase));',
        'float crossFade = 1.0-smoothstep(.60,2.70,fwidth(crossPhase));',
        'diffuseColor.rgb = land;',
        'if (shore < 5.0) {',
        '  float shoalWidth = 4.2+1.25*bend;',
        '  float shallow = smoothstep(-shoalWidth,-.12,shore);',
        '  float wetLimit = 3.25+.90*bend;',
        '  float wet = (1.0-smoothstep(.3,wetLimit,shore))*smoothstep(.52,.91,face.y);',
        '  vec3 bank = land*mix(vec3(1.0),vec3(.67,.73,.76),wet);',
        '  vec3 bottom = mix(vec3(.211,.205,.145),land,.32);',
        '  vec3 water = mix(vec3(.038,.095,.103),bottom,.76*shallow);',
        '  float ripple = sin(phase)*phaseFade;',
        '  float crossRipple = sin(crossPhase)*crossFade;',
        '  float grazing = 1.0-clamp(normalize(cameraPosition-canyonPoint).y,0.0,1.0);',
        '  water = mix(water,vec3(.19,.30,.35),.045+.28*grazing*grazing*grazing);',
        '  float surfaceVariation = .5+.5*sin(dot(flowPoint,vec2(.19,-.26))+1.84*bend+riverTime*.24);',
        '  float glint = smoothstep(.52,1.0,.86*ripple+.14*crossRipple)*smoothstep(.16,.8,surfaceVariation);',
        '  water = water*(1.0+.055*ripple+.027*crossRipple)+vec3(.018,.027,.033)*glint;',
        '  diffuseColor.rgb = mix(water,bank,smoothstep(-.43,.43,shore));',
        '}',
        // Keep the near terrain crisp and lay cooler air over the more distant ridges.
        'float distanceFade = smoothstep(170.0,1360.0,distance(cameraPosition,canyonPoint));',
        'float valleyAir = 1.0-smoothstep(1330.0,1810.0,canyonPoint.y);',
        'vec3 haze = canyonHorizon*mix(vec3(.64,.82,1.06),vec3(.85,.91,.99),valleyAir);',
        'diffuseColor.rgb = mix(diffuseColor.rgb,haze,distanceFade*(.44+.14*valleyAir));',
        'diffuseColor.a = 1.0;',
      ].join('\n'));
  };
  return material;
}

function addTerrain(root,material){
  const {east,north,cols,rows}=grid;
  const width=east.at(-1),height=north.at(-1),tileSize=63;
  const h=(r,c)=>vertexHeight(r*cols+c);
  for(let r0=0;r0<rows-1;r0+=tileSize)for(let c0=0;c0<cols-1;c0+=tileSize){
    const r1=Math.min(rows-1,r0+tileSize),c1=Math.min(cols-1,c0+tileSize);
    const wide=c1-c0+1,n=wide*(r1-r0+1);
    const positions=new Float32Array(n*3), normals=new Float32Array(n*3),uv=new Float32Array(n*2);
    const indices=new Uint16Array(6*(r1-r0)*(c1-c0));
    let i=0,k=0;
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++,i++){
      const x=east[c],d=north[r];
      positions.set([x,h(r,c),-d],i*3);
      uv.set([x/width,d/height],i*2);
      const ca=Math.max(0,c-1),cb=Math.min(cols-1,c+1),ra=Math.max(0,r-1),rb=Math.min(rows-1,r+1);
      const sx=(h(r,cb)-h(r,ca))/(east[cb]-east[ca]),sd=(h(rb,c)-h(ra,c))/(north[rb]-north[ra]);
      const inv=1/Math.hypot(sx,1,sd);
      normals.set([-sx*inv,inv,sd*inv],i*3);
      if(r<r1&&c<c1){
        indices.set([i,i+1,i+wide,i+1,i+wide+1,i+wide],k);
        k+=6;
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geometry.setIndex(new THREE.BufferAttribute(indices,1));
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Big Bend · Sandstein und Virgin River';
    root.add(mesh);
  }
}

export function createBigBendScenery(scene){
  const root=new THREE.Group(),sky=createCourseSky(scene,'big-bend'),clock={value:0};
  root.add(sky);
  const sun=setCourseLight(new THREE.Vector3(),'big-bend');
  addTerrain(root,canyonMaterial(clock,sun,scene.fog.color));
  return {root,update(flight,time){
    sky.position.set(flight.x,flight.y,-flight.d);
    clock.value=(time||0)%2048;
  }};
}
