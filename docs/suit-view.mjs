// World coordinates use course distance along -Z. Chase offsets are measured in the pilot's yaw frame.
import {groundAt, inPolygon} from './flight.mjs';

export const CAMERA_LIMITS = Object.freeze({
  distance: Object.freeze({min: -3, max: 6, step: 0.1}),
  height: Object.freeze({min: 0.3, max: 3, step: 0.1}),
  side: Object.freeze({min: -1.5, max: 1.5, step: 0.1}),
});
export const DEFAULT_CAMERA = Object.freeze({distance: -0.1, height: 0.4, side: 0});

function setting(raw, key) {
  const value = raw?.[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_CAMERA[key];
  const {min, max} = CAMERA_LIMITS[key];
  return Math.min(max, Math.max(min, value));
}

export function normalizeCamera(raw) {
  return {distance: setting(raw, 'distance'), height: setting(raw, 'height'), side: setting(raw, 'side')};
}

// Leave room for both eyes and the near plane alongside an edge of a basalt arch.
const cameraPadding = 0.22;
const paddingSq = cameraPadding * cameraPadding;
function touchesArch(course, x, y, d) {
  for (const arch of course.arches) {
    if (Math.abs(d - arch.d) > arch.depth / 2 + cameraPadding) continue;
    const polygon = arch.outline;
    if (inPolygon(polygon, x, y)) return true;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j], b = polygon[i];
      const dx = b.x - a.x, dy = b.y - a.y, segmentSq = dx * dx + dy * dy;
      const along = segmentSq ? Math.max(0, Math.min(1, ((x - a.x)*dx + (y - a.y)*dy) / segmentSq)) : 0;
      const ex = x - a.x - along * dx, ey = y - a.y - along * dy;
      if (ex * ex + ey * ey <= paddingSq) return true;
    }
  }
  return false;
}

function obstructed(course, x, y, d) {
  return y < groundAt(course, x, d) + cameraPadding || touchesArch(course, x, y, d)
    || Boolean(course.obstacleAt?.(x, y, d, cameraPadding));
}

// A yaw-independent footprint covers the eye separation and the near planes
// while the headset turns. At Viamala a few centimetres sideways can enter
// several metres of steep DEM relief even with the optical centre in the air.
function stereoObstructed(course,x,y,d) {
  const r=.16, bottom=y-cameraPadding;
  return course.terrainHeight(x-r,d-r)>bottom || course.terrainHeight(x+r,d-r)>bottom
    || course.terrainHeight(x-r,d+r)>bottom || course.terrainHeight(x+r,d+r)>bottom
    || course.terrainHeight(x,d)>bottom;
}

function clearBoom(flight,dx,height,dd,steps,limit,blockedAt) {
  const {course,x,y,d}=flight;
  // Walk the whole boom from pilot to observer. Testing only its far end lets
  // a narrow arch pass between a clear camera and a clear pilot.
  for (let n=1;n<=steps;n++) {
    const t=n/steps*limit;
    if (!blockedAt(course,x+t*dx,y+t*height,d+t*dd)) continue;
    let safe=(n-1)/steps*limit, blocked=t;
    for (let i=0;i<5;i++) {
      const mid=(safe+blocked)/2;
      if (blockedAt(course,x+mid*dx,y+mid*height,d+mid*dd)) blocked=mid;
      else safe=mid;
    }
    return safe;
  }
  return limit;
}

export function placeChaseCamera(out, flight, yaw, settings = DEFAULT_CAMERA, desktop = false) {
  const side = settings.side;
  // As the pilot swings upright, clear the helmet and lines. The flat view also
  // frames the open canopy; the headset user can look up from the close chase.
  const opening = flight.canopy?.open ?? 0;
  // Front and centred positions keep looking along the course under canopy.
  // Fade in the pullback across the first 60 cm behind the pilot, continuously
  // through zero, without dragging the observer through the figure.
  const aft = Math.max(0, Math.min(1, settings.distance / 0.6));
  const lift = opening * opening * (3 - 2 * opening) * aft * aft * (3 - 2 * aft);
  const distance = settings.distance + lift * Math.max(0, (desktop ? 3.25 : 1) - settings.distance);
  const height = settings.height + lift * Math.max(0, (desktop ? 1.5 : 0.5) - settings.height);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const dx = side * cos + distance * sin, dd = side * sin - distance * cos;
  const steps = Math.ceil(Math.hypot(side, height, distance) / 0.35);
  let fraction=clearBoom(flight,dx,height,dd,steps,1,obstructed);
  // Normally only the observer footprint needs extra samples. Refine the
  // boom with its full width when that position would clip the near planes.
  if (flight.course.geo && flight.course.corridor && stereoObstructed(flight.course,
      flight.x+dx*fraction,flight.y+height*fraction,flight.d+dd*fraction)) {
    fraction=clearBoom(flight,dx,height,dd,Math.max(1,Math.ceil(steps*fraction)),fraction,stereoObstructed);
  }
  out.set(side * fraction, height * fraction, distance * fraction);
}

// Desktop only. An extreme offset may need a little more tilt or pan to keep the
// suit on screen. In XR this is entirely the tracked orientation of the user's head.
export function aimDesktopChase(camera, offset, opening = 0) {
  // With the observer above the pilot's back the helmet is the visible target.
  // Blend back to the whole suit at the wider offsets used on existing devices.
  const close = Math.max(0, Math.min(1, (1.2 - offset.z) / 0.6));
  const distance = Math.max(offset.z, 0.01) + 0.62 * close;
  const angle = Math.atan2(offset.x, distance);
  const verticalFov = camera.fov * Math.PI / 180;
  const halfWidth = Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const pan = Math.sign(angle) * Math.max(Math.abs(angle) * 0.55, Math.abs(angle) - halfWidth * 0.42);
  const elevation = Math.atan2(offset.y - 0.17 * close, Math.hypot(distance, offset.x));
  const tilt = Math.max(0.15, elevation - verticalFov * 0.30);
  const lift = Math.max(0, Math.min(1, opening)) * Math.min(0.23, Math.max(0, (distance - 0.9) * 0.11));
  // Ahead of the pilot gradually release the framing correction to look along
  // the course. A front offset is a translation, never a reverse-facing view.
  const ahead = Math.max(0, Math.min(1, -offset.z / 0.8));
  const forward = ahead * ahead * (3 - 2 * ahead);
  camera.rotation.set((lift - tilt) * (1 - forward) - 0.095 * forward, pan * (1 - forward), 0, 'YXZ');
}
