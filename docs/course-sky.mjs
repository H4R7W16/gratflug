import * as THREE from './vendor/three.module.js';

const profiles = {
  silbergrat: {horizon: '#bccdd1', zenith: '#507da8', sun: [-.58,.65,-.50], density: .00029},
  viamala: {horizon: '#b9cdd0', zenith: '#507da8', sun: [-.58,.65,-.50], density: .00023, panorama: 'silbergrat'},
  caille: {horizon: '#c5d4d2', zenith: '#507fa4', sun: [-.58,.65,-.50], density: .00022, panorama: 'silbergrat'},
  ruinaulta: {horizon: '#c1d4ce', zenith: '#507da8', sun: [-.58,.65,-.50], density: .00013, panorama: 'silbergrat'},
  feuerschlund: {horizon: '#bc8c83', zenith: '#676583', sun: [-.55,.13,-.81], density: .00024},
  'big-bend': {horizon:'#dedbd1', zenith:'#2f669d', sun:[.77,.54,-.34], glow:'#ffe0b6', density:.00026, panorama:false},
  etretat: {horizon:'#c7d8df', zenith:'#3c71a0', sun:[-.67,.41,-.62], glow:'#fff0cc', density:.00031, panorama:false},
  oeschinensee: {horizon: '#c0d5de', zenith: '#507da8', sun: [.62,.62,.49], density: .00017, panorama: 'muerrenfluh'},
  muerrenfluh: {horizon: '#c2d5e2', zenith: '#527ba0', sun: [.62,.62,.49], density: .000074},
};

export function setCourseLight(target, courseId) {
  return target.fromArray((profiles[courseId] || profiles.silbergrat).sun).normalize();
}

// The dome follows the pilot and writes only to pixels behind opaque terrain.
// Cloud detail and panorama rotation are baked into each course's WebP.
export function createCourseSky(scene, courseId) {
  const profile = profiles[courseId];
  const horizon = new THREE.Color(profile.horizon), zenith = new THREE.Color(profile.zenith);
  scene.background = horizon.clone();
  scene.fog = new THREE.FogExp2(horizon, profile.density);
  const geometry = new THREE.SphereGeometry(1000, 48, 28);
  const uv = geometry.getAttribute('uv'), positions = geometry.getAttribute('position');
  const colors = [], tint = new THREE.Color();
  const glow = profile.glow ? new THREE.Color(profile.glow) : null;
  const sun = glow ? setCourseLight(new THREE.Vector3(), courseId) : null;
  for (let i = 0; i < uv.count; i++) {
    const height = Math.max(0, positions.getY(i) / 1000);
    tint.copy(horizon).lerp(zenith, Math.sqrt(height));
    if (sun) {
      const direction = (positions.getX(i)*sun.x + positions.getY(i)*sun.y + positions.getZ(i)*sun.z)/1000;
      const halo = Math.pow(THREE.MathUtils.clamp((direction-.48)/.52,0,1),3);
      tint.lerp(glow,.28*halo);
    }
    colors.push(tint.r, tint.g, tint.b);
    uv.setY(i, THREE.MathUtils.clamp(1 - (1 - uv.getY(i)) * 1280 / 736, 0, 1));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide, vertexColors: true, depthWrite: false, fog: false, toneMapped: false,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n gl_Position.z = gl_Position.w;');
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Himmelspanorama';
  mesh.renderOrder = 90;
  mesh.frustumCulled = false;
  let disposed = false;
  material.addEventListener('dispose', () => { disposed = true; });
  if (typeof document !== 'undefined' && profile.panorama!==false) {
    const url = new URL('./skies/' + (profile.panorama ?? courseId) + '.webp', import.meta.url);
    new THREE.TextureLoader().load(url.href, texture => {
      if (disposed) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      material.map = texture;
      material.vertexColors = false;
      material.needsUpdate = true;
    }, undefined, () => { /* The vertex gradient still provides a sky offline. */ });
  }
  return mesh;
}
