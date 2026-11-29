import * as THREE from './vendor/three.module.js';
import {grid, detailGrid, heightAt, detailHeightAt, photoBounds, detailPhotoBounds} from './geodata/viamala-dem.mjs';
import {createCourseSky} from './course-sky.mjs';

const coverBounds = [2753216, 1169056, 2754448, 1171344];
const assets = ['viamala.webp', 'viamala-detail.webp', 'viamala-cover.png', 'felsprofil.webp', 'waldkronen.webp'];
let images, ready;

export async function prepareViamalaScenery() {
  if (!ready) ready = Promise.all(assets.map(async (name, i) => {
    const image = new Image();
    image.decoding = 'async';
    image.src = new URL('./geodata/' + name, import.meta.url).href;
    try {
      await image.decode();
      if (!image.naturalWidth) throw Error('Leere Bilddatei: ' + name);
      return image;
    } catch (error) {
      if (i >= 3) return null;
      throw error;
    }
  })).then(decoded => { images = decoded; }).catch(error => { ready = undefined; throw error; });
  await ready;
}

function texture(image, srgb = false) {
  const map = new THREE.Texture(image);
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function uvTransform(bounds) {
  const w = bounds[2] - bounds[0], h = bounds[3] - bounds[1];
  return new THREE.Vector4((photoBounds[0] - bounds[0]) / w, (photoBounds[1] - bounds[1]) / h,
    (photoBounds[2] - photoBounds[0]) / w, (photoBounds[3] - photoBounds[1]) / h);
}

function terrainMaterial(clock) {
  const aerial = texture(images[0], true), detail = texture(images[1], true);
  const cover = texture(images[2]), rock = images[3] ? texture(images[3]) : null;
  if (rock) rock.wrapS = rock.wrapT = THREE.RepeatWrapping;
  const material = new THREE.MeshBasicMaterial({map: aerial});
  material.addEventListener('dispose', () => { detail.dispose(); cover.dispose(); rock?.dispose(); });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      detailPhoto: {value: detail}, coverMap: {value: cover}, rockMap: {value: rock || detail},
      hasRock: {value: rock ? 1 : 0}, detailUV: {value: uvTransform(detailPhotoBounds)},
      coverUV: {value: uvTransform(coverBounds)}, waterTime: clock,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute vec4 terrainProfile;
        varying vec4 vProfile;
        varying vec3 vTerrain;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vTerrain = position;
        vProfile = terrainProfile;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_pars_fragment>', `
        #include <map_pars_fragment>
        varying vec4 vProfile;
        varying vec3 vTerrain;
        uniform sampler2D detailPhoto, coverMap, rockMap;
        uniform vec4 detailUV, coverUV;
        uniform float waterTime, hasRock;
      `)
      .replace('#include <map_fragment>', `
        vec3 photo = texture2D(map, vMapUv).rgb;
        vec2 p = vMapUv * detailUV.zw + detailUV.xy;
        vec2 edges = min(p, 1. - p) * vec2(824., 2080.);
        float edge = min(edges.x, edges.y);
        if (edge > 0.) photo = mix(photo, texture2D(detailPhoto, p).rgb, smoothstep(0., 18., edge));
        vec2 coverPos = vMapUv * coverUV.zw + coverUV.xy;
        vec3 mask = vec3(0.);
        if (all(greaterThan(coverPos, vec2(0.))) && all(lessThan(coverPos, vec2(1.))))
          mask = texture2D(coverMap, coverPos).rgb;
        float range = distance(cameraPosition, vTerrain);
        float lum = dot(photo, vec3(.2126, .7152, .0722));
        // Give the deep SWISSIMAGE shadows a little open-sky illumination.
        photo = photo * (.99 + .26 * (1. - smoothstep(.015, .20, lum)))
              + vec3(.004, .0053, .006) * (1. - smoothstep(.02, .10, lum));
        float up = vProfile.x;
        float cliff = hasRock * (1. - smoothstep(.44, .90, up)) * (1. - smoothstep(490., 1100., range));
        float station = -vTerrain.z;
        float curveDetail = smoothstep(176.,255.,station) * (1.-smoothstep(510.,628.,station)) *
                            (1.-smoothstep(86.,218.,range));
        // Metre-based folds stay aligned across the two lateral projections.
        vec2 rockXZ = vTerrain.xz;
        float bentHeight = vTerrain.y + dot(rockXZ,vec2(-.09,.13)) +
          2.7*sin(dot(rockXZ,vec2(.027,.017))) + .84*sin(dot(rockXZ,vec2(-.039,.057)));
        float cleavage = .57*bentHeight + .24*sin(.39*bentHeight+.047*rockXZ.x) +
          .13*sin(.83*bentHeight-.029*rockXZ.y);
        float split = dot(rockXZ,vec2(.111,.121)) + .29*sin(.15*vTerrain.y+.03*rockXZ.x);
        float layerFade = 1.-smoothstep(.21,.86,fwidth(cleavage));
        float splitFade = 1.-smoothstep(.17,.69,fwidth(split));
        if (cliff > .005) {
          // The orthophoto looks down the cliff. Project the shared rock relief into
          // both lateral faces; the slight dip of the bedding tracks local metres.
          vec2 xy = vTerrain.xz;
          float bed = vTerrain.y + dot(xy, vec2(.15, -.29)) + 2.8*sin(xy.y*.023 + xy.x*.015);
          vec2 faceX = vec2(xy.y, bed), faceZ = vec2(xy.x, bed);
          float side = smoothstep(.12, .88, vProfile.y);
          float strata = mix(texture2D(rockMap, faceZ * vec2(.045,.079)).r,
                             texture2D(rockMap, faceX * vec2(.039,.084) + vec2(.32,.67)).r, side);
          float joints = mix(texture2D(rockMap, faceZ * vec2(.009,.016) + vec2(.16,.24)).r,
                             texture2D(rockMap, faceX * vec2(.012,.015) + vec2(.71,.28)).r, side);
          float closeDetail = 0.;
          if (range < 110.) {
            // Millimetric speckle aliases in stereo. The close pass instead uses
            // centimetre-scale fissures from the same photographic rock sample.
            float fleck = mix(texture2D(rockMap, faceZ * vec2(.15,.23) + .19).r,
                              texture2D(rockMap, faceX * vec2(.19,.17) + .44).r, side);
            closeDetail = (fleck-.49) * 1.35 * (1.-smoothstep(54.,110.,range));
          }
          float relief = clamp(.93 + 2.12*(strata-.48) + 1.7*(joints-.48) + closeDetail, .31, 1.79);
          float light = .68 + .53*vProfile.z;
          float exposure = .032 + .77*lum + .108*sqrt(lum);
          vec3 stone = exposure * mix(vec3(.73,.84,.92), vec3(1.16,1.07,.89), joints) * light * relief;
          if (curveDetail > .005) {
            float bedGap = abs(fract(cleavage+.15*(joints-.5))-.50);
            float layer = (1.-smoothstep(.027,.115,bedGap)) *
              smoothstep(.27,.69,.70*strata+.30*joints) * layerFade;
            float fracture = (1.-smoothstep(.019,.081,abs(fract(split+.20*(strata-.5))-.53))) *
              smoothstep(.35,.81,joints) * splitFade;
            float lamina = smoothstep(.26,.72,.68*joints+.32*strata);
            vec3 slate = mix(vec3(.70,.78,.87),vec3(1.10,1.048,.96),lamina);
            float thinBeds = 1.05+.36*(strata-.5)-.32*layer-.23*fracture;
            stone *= mix(vec3(1.),slate*thinBeds,curveDetail*.87);
          }
          photo = mix(photo, stone, cliff*.94);
        }
        // Red is a mapped water polygon; blue is a softened, illustrative swath
        // on the official Hinterrhein centreline. The colour lies on the DEM itself.
        float water = max(mask.r, mask.b*.85) * smoothstep(.56,.88,up) * vProfile.w;
        if (water > .012) {
          float shade = clamp(.78*sqrt(lum),0.,.57);
          vec3 bed = mix(vec3(.014,.066,.076), vec3(.085,.24,.235), shade);
          float foam = smoothstep(.16,.61,lum);
          vec3 stream = mix(bed, vec3(.43,.58,.57), foam);
          if (range < 170.) {
            vec2 bank = vTerrain.xz;
            vec2 advect = vec2(-.016,.071)*waterTime;
            float large = texture2D(rockMap, bank*vec2(.14,.098) + advect*.53).r;
            float small = texture2D(rockMap, bank*vec2(.29,.40) + advect + vec2(large*.073,.39)).r;
            float ripples = smoothstep(.41,.65,.37*large+.63*small);
            float caps = smoothstep(.51,.70,large)*smoothstep(.48,.66,small);
            stream += (1.-smoothstep(70.,170.,range)) * hasRock *
              (vec3(.029,.056,.053)*(ripples-.27) + vec3(.13,.16,.15)*caps);
          }
          photo = mix(photo, stream, water*.86);
        }
        diffuseColor.rgb *= photo;
      `);
  };
  material.customProgramCacheKey = () => 'viamala-ortho-lateral-v4';
  return material;
}

function boundsOf(g) {
  return [g.west, g.north - (g.rows-1)*g.step, g.west + (g.cols-1)*g.step, g.north];
}

// Each tile keeps one vertex buffer and switches only its indexed draw range.
// The protected ribbon always uses the collision triangles, including around a bend.
// All other terrain within 105 m of the eye also remains at full measured resolution.
function fieldRanges(course,g,origin,c0,r0,width,height,full,hole) {
  const variants=[full], cols=width-1, rows=height-1;
  const idx=(c,r)=>r*width+c;
  const canRender=(c,r)=>!hole || c+c0<hole.left || c+c0>=hole.right || r+r0<hole.top || r+r0>=hole.bottom;
  for (const step of [2,4,8]) {
    const nx=Math.ceil(cols/step), ny=Math.ceil(rows/step), blocks=new Uint8Array(nx*ny), index=[];
    for (let by=0;by<ny;by++) {
      const r=by*step, end=Math.min(rows,r+step), d=origin.d-(r0+r)*g.step;
      let left=Infinity,right=-Infinity;
      for(let k=0;k<=end-r;k++){
        const station=d-k*g.step;
        if(station < -85 || station > course.length+225)continue;
        const x=course.routeCenter(station);
        left=Math.min(left,x-27);right=Math.max(right,x+27);
      }
      for (let bx=0;bx<nx;bx++) {
        const c=bx*step, ce=Math.min(cols,c+step);
        const x=origin.x+(c0+c)*g.step;
        const meetsRibbon=x<=right && x+(ce-c)*g.step>=left;
        const crossing=hole && c+c0<hole.right && ce+c0>hole.left && r+r0<hole.bottom && end+r0>hole.top;
        const within=crossing && c+c0>=hole.left && ce+c0<=hole.right && r+r0>=hole.top && end+r0<=hole.bottom;
        blocks[by*nx+bx]=within?2:(meetsRibbon||crossing||ce-c<2||end-r<2)?1:0;
      }
    }
    for (let by=0;by<ny;by++) for (let bx=0;bx<nx;bx++) {
      const tag=blocks[by*nx+bx], c=bx*step,r=by*step,ce=Math.min(cols,c+step),re=Math.min(rows,r+step);
      if(tag===2) continue;
      if(tag===1){
        for(let j=r;j<re;j++)for(let i=c;i<ce;i++)if(canRender(i,j)){
          const nw=idx(i,j),sw=nw+width;
          index.push(nw,sw,sw+1,nw,sw+1,nw+1);
        }
        continue;
      }
      const west=bx===0 || blocks[by*nx+bx-1]===1, east=bx===nx-1 || blocks[by*nx+bx+1]===1;
      const north=by===0 || blocks[(by-1)*nx+bx]===1, south=by===ny-1 || blocks[(by+1)*nx+bx]===1;
      if(!west && !east && !north && !south){
        index.push(idx(c,r),idx(c,re),idx(ce,re),idx(c,r),idx(ce,re),idx(ce,r));
        continue;
      }
      // Connect every vertex of a fine neighbour or external tile perimeter to
      // the coarse cell. Both sides remain watertight for any pair of LOD levels.
      const perimeter=[idx(c,r)];
      if(west)for(let j=r+1;j<re;j++)perimeter.push(idx(c,j));
      perimeter.push(idx(c,re));
      if(south)for(let i=c+1;i<ce;i++)perimeter.push(idx(i,re));
      perimeter.push(idx(ce,re));
      if(east)for(let j=re-1;j>r;j--)perimeter.push(idx(ce,j));
      perimeter.push(idx(ce,r));
      if(north)for(let i=ce-1;i>c;i--)perimeter.push(idx(i,r));
      const center=idx((c+ce)>>1,(r+re)>>1);
      for(let i=0;i<perimeter.length;i++)index.push(center,perimeter[i],perimeter[(i+1)%perimeter.length]);
    }
    variants.push(new Uint16Array(index));
  }
  const data=new Uint16Array(variants.reduce((sum,v)=>sum+v.length,0));
  let start=0;
  const levels=variants.map(v=>{ data.set(v,start);const segment={start,count:v.length};start+=v.length;return segment; });
  return {data,levels};
}

function updateTerrain(tiles,f) {
  for (const tile of tiles) {
    const dx=Math.max(tile.x0-f.x,0,f.x-tile.x1), dd=Math.max(tile.d0-f.d,0,f.d-tile.d1);
    const d2=dx*dx+dd*dd;
    const level=d2<110*110?0:d2<245*245?1:d2<540*540?2:3;
    if(tile.current===level)continue;
    tile.current=level;
    const {start,count}=tile.levels[level];
    tile.geom.setDrawRange(start,count);
  }
}

function addField(parent, tiles, course, material, g, sample, hole) {
  const [west, south, east, north] = photoBounds;
  const origin = course.geo.toLocal(g.west, g.north);
  const stride = g === detailGrid ? 72 : 88;
  // The physics sampler and the rendering share all vertices and the NW–SE diagonal.
  // Integer tile borders and the decimetre-quantised seam make both grids meet.
  for (let r0=0; r0<g.rows-1; r0+=stride) for (let c0=0; c0<g.cols-1; c0+=stride) {
    const c1=Math.min(c0+stride,g.cols-1), r1=Math.min(r0+stride,g.rows-1);
    if (hole && c0>=hole.left && c1<=hole.right && r0>=hole.top && r1<=hole.bottom) continue;
    const width=c1-c0+1, count=width*(r1-r0+1);
    const xyz=new Float32Array(count*3), uv=new Float32Array(count*2), profile=new Uint8Array(count*4);
    const indices=new Uint16Array((width-1)*(r1-r0)*6);
    const waterFloor=new Float64Array(r1-r0+1);
    for(let row=r0;row<=r1;row++){
      const d=origin.d-row*g.step;
      let low=Infinity;
      if(d>=-80 && d<=course.length+200){
        const center=course.riverCenter(d);
        for(let offset=-14;offset<=14;offset+=2)
          low=Math.min(low,course.terrainHeight(center+offset,d));
      }
      waterFloor[row-r0]=low;
    }
    let used=0, i=0;
    for (let row=r0;row<=r1;row++) for (let col=c0;col<=c1;col++,i++) {
      const lx=col*g.step, lz=row*g.step;
      xyz[3*i]=origin.x+lx; xyz[3*i+1]=sample(col,row); xyz[3*i+2]=-origin.d+lz;
      uv[2*i]=(g.west+lx-west)/(east-west); uv[2*i+1]=(g.north-lz-south)/(north-south);
      const cw=Math.max(0,col-1), ce=Math.min(g.cols-1,col+1), rn=Math.max(0,row-1), rs=Math.min(g.rows-1,row+1);
      const de=(sample(ce,row)-sample(cw,row))/((ce-cw)*g.step), dn=(sample(col,rn)-sample(col,rs))/((rs-rn)*g.step);
      const upright=1/Math.hypot(de,1,dn);
      profile[4*i]=Math.round(255*upright);
      profile[4*i+1]=Math.round(255*Math.abs(de)/(Math.abs(de)+Math.abs(dn)+1e-6));
      profile[4*i+2]=Math.round(255*(.5+.5*(.71+.57*de+.39*dn)*upright));
      // The mapped axis can intersect a rock face in a 2.5D elevation model.
      // Limit the water tint to the lowest three vertical metres of each section.
      profile[4*i+3]=Math.round(255*THREE.MathUtils.clamp((3.2-xyz[3*i+1]+waterFloor[row-r0])/2.5,0,1));
      if (row===r1 || col===c1 || (hole && col>=hole.left && col<hole.right && row>=hole.top && row<hole.bottom)) continue;
      const nw=i, ne=i+1, sw=i+width, se=sw+1;
      indices[used++]=nw; indices[used++]=sw; indices[used++]=se;
      indices[used++]=nw; indices[used++]=se; indices[used++]=ne;
    }
    if (!used) continue;
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.BufferAttribute(xyz,3));
    geom.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geom.setAttribute('terrainProfile',new THREE.BufferAttribute(profile,4,true));
    const {data,levels}=fieldRanges(course,g,origin,c0,r0,width,r1-r0+1,indices.subarray(0,used),hole);
    geom.setIndex(new THREE.BufferAttribute(data,1));
    geom.setDrawRange(levels[0].start,levels[0].count);
    tiles.push({geom,levels,current:0,x0:origin.x+c0*g.step,x1:origin.x+c1*g.step,d0:origin.d-r1*g.step,d1:origin.d-r0*g.step});
    geom.computeBoundingSphere();
    const mesh=new THREE.Mesh(geom,material);
    mesh.name='Viamala · swissALTI3D '+g.step+' m';
    parent.add(mesh);
  }
}

function treeGeometry(variant) {
  const xyz=[], uv=[], idx=[];
  for (let j=0;j<2;j++) {
    const a=j*Math.PI/2, x=.44*Math.cos(a), z=.44*Math.sin(a), base=4*j, u=variant*.5;
    xyz.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);
    uv.push(u,0,u+.5,0,u+.5,1,u,1);
    idx.push(base,base+1,base+2,base,base+2,base+3);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  return geo;
}

function addWoodland(root, course) {
  const mask=document.createElement('canvas');
  const [west,south,east,north]=coverBounds;
  mask.width=(east-west)/8;
  mask.height=(north-south)/8;
  const ctx=mask.getContext('2d', {willReadFrequently:true});
  if (!ctx) return;
  ctx.drawImage(images[2],0,0,mask.width,mask.height);
  const pixels=ctx.getImageData(0,0,mask.width,mask.height).data;
  let seed=918377;
  function random() { seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; }
  const stands=new Map();
  for (let n=south;n<north-16;n+=14) for (let e=west;e<east-16;e+=14) {
    const E=e+14*random(), N=n+14*random();
    const slot=4*(Math.floor((north-N)/8)*mask.width+Math.floor((E-west)/8));
    if (pixels[slot+1]<195 || pixels[slot]>25 || pixels[slot+2]>12) continue;
    const {x,d}=course.geo.toLocal(E,N);
    if (d < -210 || d>course.length+270 || Math.abs(x-course.routeCenter(Math.max(0,Math.min(course.length,d))))>350) continue;
    const h=course.terrainHeight(x,d), slope=Math.hypot(course.terrainHeight(x+3,d)-course.terrainHeight(x-3,d),
      course.terrainHeight(x,d+3)-course.terrainHeight(x,d-3))/6;
    if (slope>1.05) continue;
    const height=(8+random()*9)*(1-.22*slope);
    if (d>=0 && d<=course.length && Math.abs(course.routeCenter(d)-x)<37 && h+height>course.routeAltitude(d)-9) continue;
    const broadleaf=random()>.72 ? 1 : 0;
    const sector=Math.floor((n-south)/230), key=sector*2+broadleaf;
    if (!stands.has(key)) stands.set(key,[]);
    stands.get(key).push({x,d,h,height,yaw:Math.PI*random(),width:.66+.29*random(),tone:.43+.29*random()});
  }
  if (!stands.size) return;
  const mat=new THREE.MeshBasicMaterial({map:texture(images[4],true),side:THREE.DoubleSide,alphaTest:.44,alphaToCoverage:true});
  const matrix=new THREE.Object3D(), color=new THREE.Color(), variants=[treeGeometry(0),treeGeometry(1)];
  for (const [key,trees] of stands) {
    const mesh=new THREE.InstancedMesh(variants[key%2],mat,trees.length);
    mesh.name='Viamala · illustrative Waldkronen';
    trees.forEach((t,i)=>{
      matrix.position.set(t.x,t.h-.22,-t.d);
      matrix.rotation.y=t.yaw;
      matrix.scale.set(t.height*t.width,t.height,t.height*t.width);
      matrix.updateMatrix(); mesh.setMatrixAt(i,matrix.matrix);
      color.setRGB(t.tone*.91,t.tone,t.tone*.83); mesh.setColorAt(i,color);
    });
    mesh.computeBoundingSphere(); root.add(mesh);
  }
}

export function createViamalaScenery(scene,course) {
  if (!images) throw Error('Die Viamala-Luftbilder wurden noch nicht geladen.');
  const root=new THREE.Group(), sky=createCourseSky(scene,'viamala'), clock={value:0};
  const [west,south,east,north]=boundsOf(detailGrid);
  const cut={left:(west-grid.west)/grid.step, right:(east-grid.west)/grid.step,
    top:(grid.north-north)/grid.step, bottom:(grid.north-south)/grid.step};
  const material=terrainMaterial(clock), tiles=[];
  root.add(sky);
  addField(root,tiles,course,material,grid,heightAt,cut);
  addField(root,tiles,course,material,detailGrid,detailHeightAt);
  if (images[4]) addWoodland(root,course);
  return {root,update(f,time) {
    updateTerrain(tiles,f);
    sky.position.set(f.x,f.y,-f.d);
    clock.value=(time || 0)%1024;
  }};
}
