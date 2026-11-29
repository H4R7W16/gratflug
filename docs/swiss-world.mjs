import * as THREE from './vendor/three.module.js';
import {grid, heightAt, detailGrid, detailHeightAt} from './geodata/lauterbrunnen-dem.mjs';
import {createCourseSky} from './course-sky.mjs';
import {createSwissForest} from './swiss-forest.mjs';
import {addSwissHorizon,horizonBounds,terrainBounds as bounds} from './swiss-horizon.mjs';

const near = bounds(grid), far = horizonBounds;
const detail = {west:2634001,east:2636049,south:1155001,north:1157049};
const sources = ['lauterbrunnen.webp','muerren-detail.webp','berner-fernbild.webp','felsprofil.webp','waldkronen.webp'];
let images, preparation;

export function prepareSwissScenery() {
  if (!preparation) preparation=Promise.all(sources.map(async name=>{
    const image=new Image();
    image.decoding='async';
    image.src=new URL('./geodata/'+name,import.meta.url).href;
    try {await image.decode();}
    catch(error){if(name==='felsprofil.webp'||name==='waldkronen.webp')return null;throw error;}
    if (!image.naturalWidth) throw Error('Das Luftbild konnte nicht dekodiert werden.');
    return image;
  })).then(decoded=>{images=decoded;}).catch(error=>{preparation=undefined;throw error;});
  return preparation;
}

function texture(image) {
  const map=new THREE.Texture(image);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

function aerialMaterial(regional,detailMap,remote,rockMap) {
  const mat=new THREE.MeshBasicMaterial({map:regional,vertexColors:true});
  // Photographs already contain ground shadows. Subtle vertex shading describes
  // the slopes. Blend the imagery on the inside of each footprint so edge pixels
  // are never stretched over terrain outside the georeferenced image.
  const span=near.east-near.west,farSpan=far.east-far.west,detailSpan=detail.east-detail.west;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.cliffTexture={value:rockMap || detailMap};
    shader.uniforms.cliffStrength={value:rockMap?1:0};
    shader.vertexShader=shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec3 terrainProfile;
      varying vec3 vProfile;
      varying vec3 vSlopePosition;`).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vProfile=terrainProfile;
      vSlopePosition=position;
    `);
    shader.uniforms.detailImage={value:detailMap};
    shader.uniforms.farImage={value:remote};
    shader.uniforms.detailUV={value:new THREE.Vector4((near.west-detail.west)/detailSpan,
      (near.south-detail.south)/detailSpan,span/detailSpan,45/detailSpan)};
    shader.uniforms.farUV={value:new THREE.Vector4((near.west-far.west)/farSpan,
      (near.south-far.south)/farSpan,span/farSpan,160/span)};
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',
      '#include <map_pars_fragment>\n'+'uniform sampler2D detailImage,farImage,cliffTexture; uniform vec4 detailUV,farUV; uniform float cliffStrength; varying vec3 vProfile,vSlopePosition;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 photo=texture2D(map,vMapUv);
      float border=min(min(vMapUv.x,1.-vMapUv.x),min(vMapUv.y,1.-vMapUv.y));
      if(border<farUV.w)photo=mix(texture2D(farImage,farUV.xy+vMapUv*farUV.z),photo,smoothstep(0.,farUV.w,border));
      vec2 inset=detailUV.xy+vMapUv*detailUV.z;
      float edge=min(min(inset.x,1.-inset.x),min(inset.y,1.-inset.y));
      if(edge>0.)photo=mix(photo,texture2D(detailImage,inset),smoothstep(0.,detailUV.w,edge));
      // The orthophoto is already lit. Keep its georeferenced land cover on gentle slopes.
      // On steep walls, the orthographic pixel footprint stretches vertically. Two lateral
      // projections use real rock texture with metric coordinates that stay fixed in stereo.
      float range=distance(cameraPosition,vSlopePosition);
      float cliff=(1.-smoothstep(.32,.73,vProfile.x))*(1.-smoothstep(1550.,3800.,range))*cliffStrength;
      if(cliff>.007) {
        vec2 across=vSlopePosition.xz;
        float y=vSlopePosition.y;
        float bed=y+.087*across.x-.072*across.y+14.*sin(dot(across,vec2(.015,.008))+.003*y)
          +9.*sin(dot(across,vec2(.009,-.012))-.004*y)+3.*sin(y*.026+across.y*.021);
        vec2 xFace=vec2(across.y,bed);
        vec2 zFace=vec2(across.x,bed);
        float side=smoothstep(.19,.81,vProfile.y);
        // Large blocks read from the opposite wall; a second finer scale resolves in proximity.

        vec2 drift=vec2(5.2*sin(y*.017+across.y*.028),4.8*sin(y*.025+across.x*.008));
        float macro=mix(texture2D(cliffTexture,(zFace+drift)*vec2(.009,.013)).r,
                        texture2D(cliffTexture,(xFace+drift.yx)*vec2(.011,.012)+vec2(.24,.61)).r,side);
        float grain=mix(texture2D(cliffTexture,zFace*vec2(.051,.071)+vec2(.39,.21)).r,
                        texture2D(cliffTexture,xFace*vec2(.062,.057)+vec2(.73,.09)).r,side);
        float lum=dot(photo.rgb,vec3(.2126,.7152,.0722));
        // Ortho luminance carries cast shadows and the dark bands at the base of the cliff.
        float localTone=.012+.88*lum;
        float relief=clamp(.97+(macro-.49)*2.65+(grain-.49)*1.05,.34,1.74);
        vec3 stone=localTone*mix(vec3(.83,.91,.98),vec3(1.08,1.03,.89),macro)
          *relief*(.73+.49*vProfile.z);
        photo.rgb=mix(photo.rgb,stone,cliff*.88);
      }
      diffuseColor *= photo;`);
  };
  mat.customProgramCacheKey=()=>'swiss-photo-lateral-stone-v1';
  return mat;
}
// In right-handed local coordinates Y is elevation and Z is the negative flight distance.
function writer(course,rect) {
  const p0=course.geo.toLocal(rect.west,rect.south);
  const e1=course.geo.toLocal(rect.west+1,rect.south), n1=course.geo.toLocal(rect.west,rect.south+1);
  const ex=e1.x-p0.x, ed=e1.d-p0.d, nx=n1.x-p0.x, nd=n1.d-p0.d;
  const width=rect.east-rect.west, height=rect.north-rect.south;
  return (data,e,n,z,de,dn)=>{
    const a=e-rect.west,b=n-rect.south;
    data.xyz.push(p0.x+a*ex+b*nx,z,-(p0.d+a*ed+b*nd));data.uv.push(a/width,b/height);
    // E/N derivatives produce a light wrap without turning satellite shadows black.
    const facing=(.58+.52*de+.39*dn)/Math.hypot(1,de,dn);
    const tint=Math.max(0,Math.min(255,Math.round(244+13*facing)));
    data.tone.push(tint,tint,tint);
    if(rect===near){
      const normalX=-de*ex-dn*nx, normalZ=de*ed+dn*nd;
      const upright=1/Math.hypot(1,de,dn);
      const side=Math.abs(normalX)/(Math.abs(normalX)+Math.abs(normalZ)+.00001);
      data.profile.push(Math.round(255*upright),Math.round(255*side),Math.round(255*(.5+.5*facing)));
    }
  };
}
const batch=()=>({xyz:[],uv:[],tone:[],index:[],profile:[]});
function mesh(batch,material,name) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(batch.xyz,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(batch.uv,2));
  geometry.setAttribute('color',new THREE.Uint8BufferAttribute(batch.tone,3,true));
  if(batch.profile.length)geometry.setAttribute('terrainProfile',new THREE.Uint8BufferAttribute(batch.profile,3,true));
  geometry.setIndex(batch.index);geometry.computeBoundingSphere();
  const tile=new THREE.Mesh(geometry,material);tile.name=name;return tile;
}

// Each visible tile is culled independently. Every near-field triangle, including
// ones outside the nominal centreline, uses the same NW–SE diagonal as collision.
function nearTiles(root,course,material,field,sample,skip) {
  const vertex=writer(course,near), local=bounds(field);
  const stride=64;
  for(let r0=0;r0<field.rows-1;r0+=stride) for(let c0=0;c0<field.cols-1;c0+=stride) {
    const data=batch(), r1=Math.min(r0+stride,field.rows-1),c1=Math.min(c0+stride,field.cols-1),w=c1-c0+1;
    if(skip && c0>=skip.left && c1<=skip.right && r0>=skip.top && r1<=skip.bottom)continue;
    for(let row=r0;row<=r1;row++) for(let col=c0;col<=c1;col++){
      const west=Math.max(0,col-1), east=Math.min(field.cols-1,col+1);
      const north=Math.max(0,row-1),south=Math.min(field.rows-1,row+1);
      vertex(data,local.west+col*field.step,local.north-row*field.step,sample(col,row),
        (sample(east,row)-sample(west,row))/((east-west)*field.step),
        (sample(col,north)-sample(col,south))/((south-north)*field.step));
      if(col===c1||row===r1)continue;
      if(skip && col>=skip.left && col<skip.right && row>=skip.top && row<skip.bottom)continue;
      const nw=(row-r0)*w+col-c0,ne=nw+1,sw=nw+w,se=sw+1;
      data.index.push(nw,sw,se,nw,se,ne);
    }
    if(data.index.length)root.add(mesh(data,material,field===grid?'swissALTI3D':'swissALTI3D · 4 m'));
  }
}
export function createSwissScenery(scene,course) {
  if(!images)throw Error('Die Schweizer Luftbilder wurden noch nicht geladen.');
  const regional=texture(images[0]),detailMap=texture(images[1]),remote=texture(images[2]);
  const rock=images[3]?new THREE.Texture(images[3]):null;
  if(rock){rock.wrapS=rock.wrapT=THREE.RepeatWrapping;rock.anisotropy=2;rock.needsUpdate=true;}
  const nearMaterial=aerialMaterial(regional,detailMap,remote,rock);
  nearMaterial.addEventListener('dispose',()=>{detailMap.dispose();rock?.dispose();});
  const farMaterial=new THREE.MeshBasicMaterial({map:remote,vertexColors:true});
  const root=new THREE.Group(),canopy=createCourseSky(scene,'muerrenfluh');
  root.add(canopy);
  // Every 4 m perimeter height is supplied by the same coarse-surface sampler.
  // Remove the whole block from the coarse mesh; nobody can hit the hidden LOD.
  const fine=bounds(detailGrid);
  const cut={left:(fine.west-near.west)/grid.step,right:(fine.east-near.west)/grid.step,
    top:(near.north-fine.north)/grid.step,bottom:(near.north-fine.south)/grid.step};
  nearTiles(root,course,nearMaterial,grid,heightAt,cut);
  nearTiles(root,course,nearMaterial,detailGrid,detailHeightAt);
  addSwissHorizon(root,course,farMaterial,grid,heightAt);
  if(images[4])root.add(createSwissForest(course,images[4]));
  return {root,update(f){canopy.position.set(f.x,f.y,-f.d);}};
}
