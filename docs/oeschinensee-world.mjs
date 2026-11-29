import * as THREE from './vendor/three.module.js';
import {createCourseSky} from './course-sky.mjs';
import {createLandMaterials} from './oeschinensee-land-material.mjs';
import {detailPatches} from './geodata/oeschinensee-detail.mjs';
import {createOeschinenseeLanding,createWestShoreBuildings} from './oeschinensee-landmarks.mjs';
import {addSwissHorizon} from './swiss-horizon.mjs';
import {grid,vertexHeight,isWaterTriangle} from './geodata/oeschinensee-dem.mjs';

let preparation,images;
export function prepareOeschinenseeScenery(){
  if(!preparation)preparation=Promise.all(['oeschinensee.webp','berner-fernbild.webp','oeschinensee-boden.webp',...detailPatches.map(p=>p.file)].map(async name=>{
    const image=new Image();
    image.decoding='async';
    image.src=new URL('./geodata/'+name,import.meta.url).href;
    await image.decode();
    return image;
  })).then(loaded=>{images=loaded;}).catch(error=>{preparation=null;throw error;});
  return preparation;
}

function photoTexture(image){
  const map=new THREE.Texture(image);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}


function makeWater(clock,map){
  const material=new THREE.MeshBasicMaterial({map});
  material.onBeforeCompile=shader=>{
    shader.uniforms.oeschinenseeTime=clock;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec2 vLakePoint;').replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLakePoint=position.xz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec2 vLakePoint; uniform float oeschinenseeTime;').replace('#include <color_fragment>',`
      #include <color_fragment>
      float phaseA=dot(vLakePoint,vec2(.37,.81))+oeschinenseeTime*1.25;
      float phaseB=dot(vLakePoint,vec2(-.53,.29))-oeschinenseeTime*.92;
      float rippleA=sin(phaseA)*(1.-smoothstep(.35,2.6,fwidth(phaseA)));
      float rippleB=sin(phaseB)*(1.-smoothstep(.35,2.6,fwidth(phaseB)));
      diffuseColor.rgb*=1.+.023*rippleA+.014*rippleB;
      `);
  };
  return material;
}

// Central differences are shared across tile borders. Sample just the visible
// detail tiles; encoded smooth normals add three bytes per retained vertex.
function writeNormal(normals,row,col) {
  const {size,step} = grid;
  const lowerRow=Math.min(size-1,row+1),upperRow=Math.max(0,row-1);
  const left=Math.max(0,col-1),right=Math.min(size-1,col+1);
  const nx=(vertexHeight(lowerRow*size+col)-vertexHeight(upperRow*size+col))/((lowerRow-upperRow)*step);
  const nz=(vertexHeight(row*size+left)-vertexHeight(row*size+right))/((right-left)*step);
  const scale=127/Math.hypot(nx,1,nz);
  normals.push(Math.round(nx*scale),Math.round(scale),Math.round(nz*scale));
}

function addTerrain(root,surfaces,water){
  const {size,step,north,far}=grid;
  const patch=80;
  for(let r0=0;r0<size-1;r0+=patch)for(let c0=0;c0<size-1;c0+=patch){
    const r1=Math.min(size-1,r0+patch),c1=Math.min(size-1,c0+patch),width=c1-c0+1;
    const land=surfaces.forTile(north-r1*step,north-r0*step,far-c1*step,far-c0*step);
    const normals=land===surfaces.regional ? null : [];
    const positions=[],uvs=[],dry=[],wet=[];
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
      const a=r*size+c,x=north-r*step,d=far-c*step;
      positions.push(x,vertexHeight(a),-d);
      if(normals)writeNormal(normals,r,c);
      uvs.push((3000-d)/4000,(x+2000)/4000);
      if(r===r1||c===c1)continue;
      const i=(r-r0)*width+c-c0;
      const first=isWaterTriangle(a,a+1,a+size)?wet:dry;
      const second=isWaterTriangle(a+1,a+size,a+size+1)?wet:dry;
      first.push(i,i+width,i+1);
      second.push(i+1,i+width,i+width+1);
    }
    const position=new THREE.Float32BufferAttribute(positions,3);
    const uv=new THREE.Float32BufferAttribute(uvs,2);
    for(const [indices,material,name] of [[dry,land,'swissALTI³D · 4 m'],[wet,water,'Oeschinensee · Seespiegel']]){
      if(!indices.length)continue;
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',position);
      if(normals && material===land) geometry.setAttribute('normal',new THREE.Int8BufferAttribute(normals,3,true));
      geometry.setAttribute('uv',uv);
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(indices),1));
      geometry.computeBoundingSphere();
      const mesh=new THREE.Mesh(geometry,material);
      mesh.name=name;
      root.add(mesh);
    }
  }
}

export function createOeschinenseeScenery(scene,course){
  const root=new THREE.Group();
  const sky=createCourseSky(scene,'oeschinensee');
  const clock={value:0};
  const [regionalImage,remoteImage,grain,...detailImages]=images;
  const map=photoTexture(regionalImage),remote=photoTexture(remoteImage);
  const land=createLandMaterials(map,detailImages,grain);
  const far=new THREE.MeshBasicMaterial({map:remote,vertexColors:true});
  root.add(sky);
  addTerrain(root,land,makeWater(clock,map));
  root.add(createWestShoreBuildings(course));
  const field={west:2620001,north:1151999,step:grid.step,rows:grid.size,cols:grid.size};
  addSwissHorizon(root,course,far,field,(col,row)=>vertexHeight(row*grid.size+col));
  return {root,createLandingMarker:createOeschinenseeLanding,update(f,time){
    sky.position.set(f.x,f.y,-f.d);
    clock.value=(time||0)%2048;
  }};
}
