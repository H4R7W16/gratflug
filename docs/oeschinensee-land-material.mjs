import * as THREE from './vendor/three.module.js';
import {detailPatches} from './geodata/oeschinensee-detail.mjs';
import {toLocal} from './geodata/oeschinensee-dem.mjs';

// Only land tiles intersecting the surveyed detail windows use this shader. The
// water and every other terrain tile keep the inexpensive regional material.
export function createLandMaterials(map, detailImages, grainImage) {
  const regional = new THREE.MeshBasicMaterial({map});
  const grain = new THREE.Texture(grainImage);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 4;
  grain.needsUpdate = true;
  regional.addEventListener('dispose', () => grain.dispose());

  const patches = detailPatches.map((patch, i) => {
    const sw = toLocal(patch.west, patch.south);
    const ne = toLocal(patch.east, patch.north);
    const image = new THREE.Texture(detailImages[i]);
    image.colorSpace = THREE.SRGBColorSpace;
    image.anisotropy = 8;
    image.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({map});
    material.addEventListener('dispose', () => image.dispose());
    material.customProgramCacheKey = () => 'oeschinensee-georeferenced-close-detail';
    material.onBeforeCompile = shader => {
      shader.uniforms.nearOrtho = {value:image};
      shader.uniforms.groundGrain = {value:grain};
      shader.uniforms.localWindow = {value:new THREE.Vector4(-sw.d, sw.x,
        1/(patch.east - patch.west), 1/(patch.north - patch.south))};
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        varying vec3 vTerrain;
        varying vec3 vDetailNormal;`).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vTerrain = position;
        vDetailNormal = normal;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>', `
        #include <map_pars_fragment>
        uniform sampler2D nearOrtho;
        uniform sampler2D groundGrain;
        uniform vec4 localWindow;
        varying vec3 vTerrain;
        varying vec3 vDetailNormal;`).replace('#include <map_fragment>', `
        vec4 photo = texture2D(map, vMapUv);
        vec2 uv = (vTerrain.zx - localWindow.xy) * localWindow.zw;
        vec2 edgeMetres = min(uv, 1.0 - uv) / localWindow.zw;
        float edge = smoothstep(0.0, 48.0, min(edgeMetres.x, edgeMetres.y));
        vec4 detail = texture2D(nearOrtho, uv);
        vec3 n = normalize(vDetailNormal);
        float nearWeight = 1.0 - smoothstep(50.0, 170.0, distance(cameraPosition, vTerrain));
        // True ortho colour decides the grass/stone boundary. Steepness restores
        // lateral detail where an overhead photograph stretches along a cliff.
        float luminance = max(dot(detail.rgb, vec3(.2126,.7152,.0722)), .015);
        float vegetation = smoothstep(.008,.15,(detail.g-detail.b)/luminance);
        float cliff = (1.0-smoothstep(.45,.85,n.y)) * (1.0-.82*vegetation);
        float lateral = smoothstep(.15,.85,abs(n.x)/(abs(n.x)+abs(n.z)+.001));
        float bed = vTerrain.y + .19*vTerrain.x - .11*vTerrain.z;
        float rockX = texture2D(groundGrain, vec2(vTerrain.z,bed) * vec2(.053,.083)).r;
        float rockZ = texture2D(groundGrain, vec2(vTerrain.x,bed) * vec2(.061,.089)+.317).r;
        float grass = texture2D(groundGrain, vTerrain.xz*.063).g;
        float grainTone = mix(1.0+(grass-.5)*.78, clamp(1.0+(mix(rockZ,rockX,lateral)-.49)*1.85,.61,1.49), cliff);
        detail.rgb *= mix(1.0, grainTone, nearWeight);
        diffuseColor *= mix(photo, detail, edge);`);
    };
    return {sw, ne, material};
  });

  return {regional, forTile(x0, x1, d0, d1) {
    for (const {sw, ne, material} of patches) {
      if (x1 > sw.x && x0 < ne.x && d1 > ne.d && d0 < sw.d) return material;
    }
    return regional;
  }};
}
