import * as THREE from './vendor/three.module.js';
import {createCourseSky} from './course-sky.mjs';
import {createCailleBridges} from './caille-bridge-mesh.mjs';
import {terrainGrids,terrainHeight,photoBounds,detailPhotoBounds} from './geodata/caille-dem.mjs';

const resources=['caille.webp','caille-detail.webp','caille-cover.png','felsprofil.webp','waldkronen.webp'];
let ready,images;

export function prepareCailleScenery(){
  if(!ready)ready=Promise.all(resources.map(async name=>{
    const image=new Image();image.decoding='async';image.src=new URL('./geodata/'+name,import.meta.url).href;
    await image.decode();
    if(!image.naturalWidth)throw Error('Leeres Landschaftsbild: '+name);
    return image;
  })).then(result=>{images=result;}).catch(error=>{ready=null;throw error;});
  return ready;
}

function texture(image,color=false){
  const map=new THREE.Texture(image);map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  map.anisotropy=4;map.needsUpdate=true;return map;
}

function landMaterial(clock){
  const base=texture(images[0],true),near=texture(images[1],true),cover=texture(images[2]),rock=texture(images[3]);
  rock.wrapS=rock.wrapT=THREE.RepeatWrapping;
  const material=new THREE.MeshBasicMaterial({map:base});
  material.addEventListener('dispose',()=>{near.dispose();cover.dispose();rock.dispose();});
  material.onBeforeCompile=shader=>{
    shader.uniforms.caillePhoto={value:near};shader.uniforms.cailleCover={value:cover};
    shader.uniforms.cailleRock={value:rock};shader.uniforms.cailleTime=clock;
    const [w,s,e,n]=detailPhotoBounds;
    shader.uniforms.cailleNear={value:new THREE.Vector4(w,s,1/(e-w),1/(n-s))};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 vCaillePos;
      varying vec3 vCailleNormal;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vCaillePos=position;vCailleNormal=normal;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vCaillePos;varying vec3 vCailleNormal;
      uniform sampler2D caillePhoto,cailleCover,cailleRock;
      uniform vec4 cailleNear;uniform float cailleTime;`).replace('#include <map_fragment>',`
      vec3 col=texture2D(map,vMapUv).rgb;
      vec2 uv=(vec2(vCaillePos.x,-vCaillePos.z)-cailleNear.xy)*cailleNear.zw;
      vec2 edges=min(uv,1.-uv);
      float inside=smoothstep(0.,.018,min(edges.x,edges.y));
      if(inside>0.){
        col=mix(col,texture2D(caillePhoto,uv).rgb,inside);
        vec3 mask=texture2D(cailleCover,uv).rgb;
        vec3 normal=normalize(vCailleNormal);
        float cliff=(1.-smoothstep(.47,.82,normal.y))*(1.-.50*mask.g*smoothstep(.38,.75,normal.y))*inside;
        if(cliff>.012){
          float bed=vCaillePos.y+.11*vCaillePos.x-.15*vCaillePos.z;
          float axis=smoothstep(-.46,.46,abs(normal.x)-abs(normal.z));
          vec2 faceX=vec2(vCaillePos.z,bed),faceZ=vec2(vCaillePos.x,bed);
          float grit=mix(texture2D(cailleRock,faceZ*vec2(.042,.062)).r,texture2D(cailleRock,faceX*vec2(.049,.063)+.36).r,axis);
          float layer=mix(texture2D(cailleRock,faceZ*vec2(.011,.017)+.17).r,texture2D(cailleRock,faceX*vec2(.012,.015)+.33).r,axis);
          float light=.70+.27*clamp(dot(normal,normalize(vec3(-.52,.75,-.39))),0.,1.);
          float relief=clamp(.92+2.1*(grit-.48)+1.75*(layer-.48),.36,1.7);
          float brightness=clamp(.070+.58*dot(col,vec3(.213,.715,.072)),.085,.33);
          col=mix(col,mix(vec3(.77,.84,.89),vec3(1.24,1.13,.90),layer)*brightness*relief*light,.93*cliff);
        }
        float water=smoothstep(.11,.72,mask.r)*smoothstep(.40,.88,normal.y)*inside;
        if(water>0.){
          float ripple=sin(vCaillePos.x*.67+vCaillePos.z*1.17+cailleTime*1.7);
          float wave=sin(vCaillePos.x*1.6-vCaillePos.z*.40-cailleTime*2.2);
          col=mix(col,vec3(.041,.129,.128)+vec3(.006,.014,.014)*(ripple+.5*wave),.84*water);
        }
      }
      diffuseColor.rgb*=col;
    `);
  };
  material.customProgramCacheKey=()=>'caille-lidar-ortho-1';
  return material;
}

function breaks(last,extra=[]){
  const ticks=[0,last,...extra];
  for(let i=64;i<last;i+=64)ticks.push(i);
  return [...new Set(ticks)].sort((a,b)=>a-b);
}

function addTerrain(root,material){
  const [w,s,e,n]=photoBounds;
  for(const [layer,g] of terrainGrids.entries()){
    const nested=terrainGrids[layer+1];
    const hole=nested?[(nested.west-g.west)/g.step,(g.north-nested.north)/g.step,
      (nested.east-g.west)/g.step,(g.north-nested.south)/g.step]:null;
    const columns=breaks(g.cols-1,hole?[hole[0],hole[2]]:[]),rows=breaks(g.rows-1,hole?[hole[1],hole[3]]:[]);
    for(let iz=1;iz<rows.length;iz++)for(let ix=1;ix<columns.length;ix++){
      const c0=columns[ix-1],c1=columns[ix],r0=rows[iz-1],r1=rows[iz];
      if(hole&&c0>=hole[0]&&c1<=hole[2]&&r0>=hole[1]&&r1<=hole[3])continue;
      const width=c1-c0+1,height=r1-r0+1;
      const pos=[],norm=[],uv=[],index=[],vertices=new Int16Array(width*height);vertices.fill(-1);
      function vertex(c,r){
        const key=(r-r0)*width+c-c0;
        if(vertices[key]>=0)return vertices[key];
        const i=pos.length/3,x=g.west+c*g.step,d=g.north-r*g.step;
        const y=g.at(c,r),l=Math.max(0,c-1),right=Math.min(g.cols-1,c+1),top=Math.max(0,r-1),bottom=Math.min(g.rows-1,r+1);
        const nx=(g.at(l,r)-g.at(right,r))/((right-l)*g.step),nz=(g.at(c,top)-g.at(c,bottom))/((bottom-top)*g.step),scale=1/Math.hypot(nx,1,nz);
        pos.push(x,y,-d);norm.push(nx*scale,scale,nz*scale);uv.push((x-w)/(e-w),(d-s)/(n-s));
        vertices[key]=i;return i;
      }
      for(let r=r0;r<r1;r++)for(let c=c0;c<c1;){
        const k=g.cellSize(c,r);
        if(r%k===0){
          const nw=vertex(c,r),ne=vertex(c+k,r),se=vertex(c+k,r+k),sw=vertex(c,r+k);
          index.push(nw,se,ne,nw,sw,se);
        }
        c+=k;
      }
      const geom=new THREE.BufferGeometry();
      geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geom.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
      geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(new THREE.BufferAttribute(new Uint16Array(index),1));
      geom.computeBoundingSphere();const patch=new THREE.Mesh(geom,material);patch.name='Usses · IGN MNT '+g.step+' m';root.add(patch);
    }
  }
}

function canopyCards(){
  const xyz=[],uv=[],index=[];
  for(let i=0;i<2;i++){
    const x=i===0?.5:0,z=i===0?0:.5,start=4*i;
    xyz.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);
    // Right half of the shared atlas shows a broadleaf crown.
    uv.push(.5,0,1,0,1,1,.5,1);index.push(start,start+1,start+2,start,start+2,start+3);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);return g;
}

function addForest(root,course){
  const [w,s,e,n]=detailPhotoBounds,image=images[2],canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(image,0,0);const masks=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const stands=new Map(),gates=course.gates||[],route=course.glideRoute;
  let seed=94537;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let row=0;row<(n-s)/13-1;row++)for(let col=0;col<(e-w)/13-1;col++){
    const x=w+(col+.13+.74*rand())*13,d=s+(row+.13+.74*rand())*13;
    const i=4*(Math.floor((n-d)/(n-s)*canvas.height)*canvas.width+Math.floor((x-w)/(e-w)*canvas.width));
    const h=masks[i+2]/4;
    if(masks[i+1]<220||masks[i]>25||h<5)continue;
    const y=terrainHeight(x,d);
    const slope=Math.hypot(terrainHeight(x+3,d)-terrainHeight(x-3,d),terrainHeight(x,d+3)-terrainHeight(x,d-3))/6;
    if(slope>1.45)continue;
    // A few sparse crowns represent each measured stand; keep the deck and playable openings legible.
    if(Math.abs(x)<80&&Math.abs(d)<125&&y+h>635)continue;
    if(gates.some(g=>Math.abs(y+h-g.y)<h+g.radius&&Math.hypot(x-g.x,d-g.d)<g.radius+8))continue;
    if(route?.landing&&Math.hypot(x-route.landing.x,d-route.landing.d)<route.landing.radius+17)continue;
    if(route?.samples?.some(p=>Math.abs(x-p.x)<13&&Math.abs(d-p.d)<13&&y+h>p.y-5))continue;
    const key=Math.floor((x-w)/360)+10*Math.floor((d-s)/250);
    if(!stands.has(key))stands.set(key,[]);
    stands.get(key).push([x,y-Math.min(1.6,h*.075),d,h,rand()*Math.PI,.72+.27*rand(),.55+.24*rand()]);
  }
  if(!stands.size)return;
  const material=new THREE.MeshBasicMaterial({map:texture(images[4],true),alphaTest:.48,side:THREE.DoubleSide,alphaToCoverage:true});
  const cards=canopyCards(),pose=new THREE.Object3D(),tint=new THREE.Color();
  for(const entries of stands.values()){
    const mesh=new THREE.InstancedMesh(cards,material,entries.length);
    mesh.name='Usses · Laubwald aus kartierten Beständen';
    entries.forEach(([x,y,d,h,yaw,width,light],i)=>{
      pose.position.set(x,y,-d);pose.rotation.y=yaw;pose.scale.set(h*width,h,h*width);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
      tint.setRGB(light*.86,light*.96,light*.81);mesh.setColorAt(i,tint);
    });
    mesh.computeBoundingSphere();root.add(mesh);
  }
}

export function createCailleScenery(scene,course){
  if(!images)throw Error('Die Luftbilder der Usses-Schlucht wurden noch nicht geladen.');
  const root=new THREE.Group(),sky=createCourseSky(scene,'caille'),clock={value:0};
  root.add(sky,createCailleBridges(THREE));
  addTerrain(root,landMaterial(clock));addForest(root,course);
  return {root,update(f,time){sky.position.set(f.x,f.y,-f.d);clock.value=(time||0)%2048;}};
}
