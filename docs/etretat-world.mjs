
import * as THREE from './vendor/three.module.js';
import {createCourseSky,setCourseLight} from './course-sky.mjs';
import {grid,vertexHeight,waterLevel} from './geodata/etretat-dem.mjs';

let preparation,images;
export function prepareEtretatScenery(){
  if(!preparation)preparation=Promise.all(['etretat-ortho.webp','etretat-shore.png'].map(async name=>{
    const image=new Image();
    image.decoding='async';
    image.src=new URL('./geodata/'+name,import.meta.url).href;
    await image.decode();
    return image;
  })).then(loaded=>{images=loaded;}).catch(error=>{preparation=null;throw error;});
  return preparation;
}

function chalkMaterial(shore,light){
  const map=new THREE.Texture(images[0]);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  map.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,light,{coastShore:{value:shore},coastWaterLevel:{value:waterLevel}});
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 coastPoint; varying vec3 coastNormal;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ncoastPoint = position; coastNormal = normal;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`
#include <common>
varying vec3 coastPoint;
varying vec3 coastNormal;
uniform sampler2D coastShore;
uniform float coastWaterLevel;
uniform vec3 coastSun;
uniform vec3 coastHorizon;

float chalkHash(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float chalkNoise(vec2 samplePoint) {
  vec2 cell = floor(samplePoint);
  vec2 t = fract(samplePoint);
  t = t * t * (3.0 - 2.0 * t);
  float lower = mix(chalkHash(cell), chalkHash(cell + vec2(1.0, 0.0)), t.x);
  float upper = mix(chalkHash(cell + vec2(0.0, 1.0)), chalkHash(cell + vec2(1.0)), t.x);
  return mix(lower, upper, t.y);
}
      `)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 surface = normalize(coastNormal);
        float chalk = smoothstep(.12, .42, 1.0 - surface.y);
        float facing = dot(surface, coastSun);
        float daylight = .72 + .28 * max(0.0, facing);
        vec3 land = diffuseColor.rgb * daylight;
        float pixelMetres = max(length(dFdx(coastPoint)), length(dFdy(coastPoint)));

        if (chalk > 0.0) {
          // Use metre coordinates so steep surfaces retain texture at every angle.
          float strike = dot(coastPoint.xz, vec2(.73, .68));
          float height = coastPoint.y;
          float weathering = chalkNoise(vec2(strike * .095, height * .14));
          vec3 stone = mix(vec3(.61, .635, .624), vec3(.88, .85, .774), weathering);
          if (pixelMetres < .85) {
            float grain = chalkNoise(vec2(strike * .94, height * 1.28));
            float bed = (height + .023 * strike + .56 * sin(.07 * strike) + .56 * weathering) * .36;
            bed += .22 * sin(.19 * height + .032 * strike) + .14 * sin(.46 * height - .061 * strike);
            float segments = chalkNoise(vec2(strike * .54, floor(bed) * 2.17));
            float bedEdge = abs(fract(bed) - .5 + .085 * (grain - .5));
            float flint = (1.0 - smoothstep(.028, .068 + .028 * weathering, bedEdge))
                        * smoothstep(.36, .76, segments)
                        * (1.0 - smoothstep(.17, .85, pixelMetres));

            // Long breaks run across the beds and taper with weathering.
            float fracture = strike * .13 + .82 * weathering + .22 * sin(.13 * height + .068 * strike);
            float seam = (1.0 - smoothstep(.011, .055, abs(fract(fracture) - .5)))
                       * smoothstep(.42, .75, weathering) * smoothstep(.26, .63, grain)
                       * (1.0 - smoothstep(.22, .85, pixelMetres));
            stone *= 1.0 + .25 * (grain - .54) * (1.0 - smoothstep(.30, .80, pixelMetres));
            stone = mix(stone, vec3(.25, .258, .246), flint * .53);
            stone *= 1.0 - .20 * seam;
          }

          float sideLight = smoothstep(-.39, .73, facing);
          stone *= mix(vec3(.61, .69, .79), vec3(1.10, 1.055, .95), sideLight);
          float foot = mix(.75, 1.0, smoothstep(1.0, 16.0, height));
          vec3 pale = vec3(.78, .736, .649) * daylight;
          vec3 face = mix(pale, stone, smoothstep(2.0, 9.0, height)) * foot;
          land = mix(land, face, chalk * .93);
        }
        // Restrict the shingle to the low, gently sloping coastal strip.
        float gravelZone = (1.0 - smoothstep(5.5, 12.0, coastPoint.y)) * smoothstep(.64, .94, surface.y);
        vec2 coastDx = dFdx(vMapUv), coastDy = dFdy(vMapUv);
        if (gravelZone > 0.0) {
          float landMetres = 48.0 * textureGrad(coastShore, vMapUv, coastDx, coastDy).g;
          float inland = 1.0 - smoothstep(28.0, 43.0, landMetres);
          vec2 coastEdge = smoothstep(vec2(.001), vec2(.018), min(vMapUv, 1.0 - vMapUv));
          float clumps = chalkNoise(coastPoint.xz * .58);
          float grain = .5;
          if (pixelMetres < .28) {
            grain = mix(.5, chalkNoise(coastPoint.xz * 8.2), 1.0 - smoothstep(.09, .28, pixelMetres));
          }
          vec3 gravel = mix(vec3(.235, .249, .249), vec3(.54, .49, .41), .60 * clumps + .40 * grain);
          float dry = smoothstep(.85, 4.7, landMetres + 1.1 * (clumps - .5));
          gravel *= mix(.55, 1.05, dry);
          land = mix(land, gravel, .86 * gravelZone * inland * coastEdge.x * coastEdge.y);
        }
        // Maritime haze separates the far headlands while leaving the near rock detailed.
        float depthFade = smoothstep(115.0, 980.0, distance(cameraPosition, coastPoint));
        float seaAir = 1.0 - smoothstep(12.0, 155.0, coastPoint.y);
        vec3 haze = coastHorizon * vec3(.75, .89, 1.02);
        diffuseColor.rgb = mix(land, haze, depthFade * (.36 + .13 * seaAir));
        // Tiles straddling sea level must never contribute land pixels below it.
        if (coastPoint.y <= coastWaterLevel) discard;
      `);
  };
  return material;
}

function ocean(clock,shore,light){
  const geometry=new THREE.PlaneGeometry(18000,18000);
  geometry.rotateX(-Math.PI/2);
  // Associate the shared lookup with the material so world disposal releases it.
  const material=new THREE.MeshBasicMaterial({color:'#426e80',map:shore,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:2});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,light,{coastTime:clock,coastWaterLevel:{value:waterLevel}});
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec2 coastSea;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ncoastSea = position.xz;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec2 coastSea; uniform float coastTime; uniform float coastWaterLevel; uniform vec3 coastSun; uniform vec3 coastHorizon;')
      .replace('#include <map_fragment>','')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float a = dot(coastSea, vec2(.29, .53)) + coastTime * .83 + .61 * sin(coastSea.y * .064);
        float b = dot(coastSea, vec2(-.54, .24)) - coastTime * 1.07 + .32 * sin(coastSea.x * .108);
        float wave = sin(a) * (1.0 - smoothstep(.50, 3.0, fwidth(a)));
        float crossWave = sin(b) * (1.0 - smoothstep(.50, 3.0, fwidth(b)));
        vec2 uv = vec2((500.0 - coastSea.y) / 1510.0, (590.0 - coastSea.x) / 1090.0);
        vec2 edge = smoothstep(vec2(.001), vec2(.018), min(uv, 1.0 - uv));
        float shoreMetres = 24.0 * texture2D(map, uv).r;
        float shoreFade = edge.x * edge.y;
        float shallows = (1.0 - smoothstep(1.0, 22.0, shoreMetres)) * shoreFade;
        vec3 water = mix(diffuseColor.rgb, vec3(.072, .235, .247), shallows * .81);
        water *= 1.0 + wave * .032 + crossWave * .021;
        vec3 toEye = normalize(cameraPosition - vec3(coastSea.x, coastWaterLevel, coastSea.y));
        float grazing = 1.0 - max(0.0, toEye.y);
        vec3 skyReflection = coastHorizon * vec3(.29, .52, .73);
        water = mix(water, skyReflection, .32 * grazing * grazing * grazing * (1.0 - .6 * shallows));

        vec3 reflectedSun = vec3(-coastSun.x, coastSun.y, -coastSun.z);
        float sheen = pow(max(0.0, dot(reflectedSun, toEye)), 25.0);
        float ripples = .60 + .13 * wave + .10 * crossWave + .13 * wave * crossWave;
        water += vec3(.13, .105, .075) * sheen * ripples * (1.0 - .75 * shallows);

        // Broken crests advance toward the shore. The wash dissolves between them.
        float swirl = .57 * sin(dot(coastSea, vec2(.14, -.16)) + .33 * coastTime)
                    + .43 * sin(dot(coastSea, vec2(.31, .35)) - .27 * coastTime);
        float phase = .71 * shoreMetres + 1.39 * coastTime + 1.1 * swirl;
        // Unresolved crests settle into a low wash instead of flashing between pixels.
        float foamDetail = 1.0 - smoothstep(.36, 1.9, fwidth(phase));
        float crest = mix(.20, smoothstep(.58, .97, .5 + .5 * sin(phase)), foamDetail);
        float fragments = smoothstep(-.56, .67, swirl + .23 * wave);
        float width = 7.4 + 3.1 * (.5 + .5 * sin(dot(coastSea, vec2(.043, -.067))));
        float breakers = crest * (.22 + .78 * fragments) * (1.0 - smoothstep(1.2, width, shoreMetres));
        float wash = (.30 + .70 * fragments) * (1.0 - smoothstep(.95, 3.6 + swirl, shoreMetres));
        float fade = 1.0 - smoothstep(.55, 2.5, fwidth(shoreMetres));
        float foam = (.67 * breakers + .43 * wash * (1.0 - breakers)) * shoreFade * fade;
        diffuseColor.rgb = mix(water, vec3(.76, .85, .824), foam);
      `);
  };
  const sea=new THREE.Mesh(geometry,material);
  sea.position.y=waterLevel;
  sea.name='Manche';
  return sea;
}

function meshCoast(root,material){
  const {eastings,southings,cols,rows}=grid;
  function height(r,c){return vertexHeight(r*cols+c);}
  const step=46;
  for(let r0=0;r0<rows-1;r0+=step)for(let c0=0;c0<cols-1;c0+=step){
    const r1=Math.min(rows-1,r0+step),c1=Math.min(cols-1,c0+step),wide=c1-c0+1;
    const positions=[],normals=[],uv=[],indices=[];
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
      const x=southings[r],d=eastings[c],h=height(r,c);
      positions.push(x,h,-d);
      uv.push((d+500)/1510,(590-x)/1090);
      const rA=Math.max(0,r-1),rB=Math.min(rows-1,r+1),cA=Math.max(0,c-1),cB=Math.min(cols-1,c+1);
      const sx=(height(rB,c)-height(rA,c))/(southings[rB]-southings[rA]);
      const sd=(height(r,cB)-height(r,cA))/(eastings[cB]-eastings[cA]);
      const inv=1/Math.hypot(sx,1,sd);
      normals.push(-sx*inv,inv,sd*inv);
      if(r===r1||c===c1)continue;
      const p=(r-r0)*wide+c-c0;
      if(Math.max(h,height(r,c+1),height(r+1,c))>waterLevel)indices.push(p,p+wide,p+1);
      if(Math.max(height(r,c+1),height(r+1,c),height(r+1,c+1))>waterLevel)indices.push(p+1,p+wide,p+wide+1);
    }
    if(!indices.length)continue;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(indices),1));
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Kreidek\u00fcste und Kiesstrand';
    root.add(mesh);
  }
}

export function createEtretatScenery(scene){
  const root=new THREE.Group(),sky=createCourseSky(scene,'etretat'),clock={value:0};
  const shore=new THREE.Texture(images[1]);
  shore.needsUpdate=true;
  const light={
    coastSun:{value:setCourseLight(new THREE.Vector3(),'etretat')},
    coastHorizon:{value:scene.fog.color}
  };
  root.add(sky,ocean(clock,shore,light));
  meshCoast(root,chalkMaterial(shore,light));
  return {root,update(flight,time){
    sky.position.set(flight.x,flight.y,-flight.d);
    clock.value=(time||0)%2048;
  }};
}
