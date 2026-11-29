import * as THREE from './vendor/three.module.js';
import {groundAt} from './flight.mjs';
import {selectedFreeLine} from './free-flight.mjs';

// Display colours run from the shaded folds through the dense pigment to sunlit edges.
const colours = {
  terrain: ['#95521a','#e69b31','#ffdb96'],
  view: ['#16656a','#27b8ad','#b9ebe0'],
  precision: ['#593586','#a069dc','#e5d5f4'],
};
// Each source sits next to the decision point on the terrain. Drift goes away
// from both flown paths. Coordinates use the same local metres as the flight.
const branchSmoke = {
  muerrenfluh: {
    id:'suedtraverse-abzweig', lineExitId:'suedtraverse', name:'Abzweig · Wandschnitt', category:'precision',
    source:{x:978,d:554}, approach:{x:889.2,d:465.6}, wind:{x:.966,d:-.259},
  },
  viamala: {
    id:'ostwand-abzweig', lineExitId:'ostwand', name:'Abzweig · Ostwand', category:'precision',
    source:{x:14,d:270}, approach:{x:43,d:199.7}, wind:{x:.866,d:.5},
  },
};
export function freeLineSmokeFor(courseId){
  return branchSmoke[courseId];
}

const TAU = Math.PI * 2;
const streamSize = 24;

function generator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Two tileable bands in one small texture. The shader warps these into rolling
// density gradients; baking the octaves once avoids noise loops in either eye.
export function cloudNoise() {
  const width = 128, lattice = 32, random = generator(9043);
  const grid = Float32Array.from({length:lattice*lattice},random);
  const data = new Uint8Array(width*width*4);
  function sample(x,y,period) {
    const i=Math.floor(x),j=Math.floor(y);
    let a=x-i,b=y-j;
    a=a*a*(3-2*a); b=b*b*(3-2*b);
    const mask=period-1, row=(j&mask)*lattice, next=((j+1)&mask)*lattice;
    const lo=i&mask, hi=(i+1)&mask;
    return (grid[row+lo]*(1-a)+grid[row+hi]*a)*(1-b)+(grid[next+lo]*(1-a)+grid[next+hi]*a)*b;
  }
  function band(x,y) {
    return sample(x*4,y*4,4)*.47 + sample(x*8+1.3,y*8-2.7,8)*.28
         + sample(x*16+2.9,y*16+.5,16)*.17 + sample(x*32-3.1,y*32+4.9,32)*.08;
  }
  for(let j=0;j<width;j++) for(let i=0;i<width;i++) {
    const x=i/width,y=j/width,k=(j*width+i)*4;
    data[k]=Math.round(band(x,y)*255);
    data[k+1]=Math.round(band(y+.37,.62-x)*255);
    data[k+2]=0;data[k+3]=255;
  }
  const texture=new THREE.DataTexture(data,width,width);
  texture.name='Signalrauch · Dichte';
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}

const vertexShader=`attribute vec4 aPuff;
uniform float uClock, uDetail;
uniform vec2 uWind;
uniform vec3 uObserver;
varying vec2 vCloud;
varying vec4 vPuff;
#include <fog_pars_vertex>
void main() {
  float age=fract(aPuff.x + uClock/10.4);
  float angle=aPuff.y;
  float stream=aPuff.z;
  float loose=stream*.5;
  float height=23.0*(1.0-exp(-1.48*age));
  float drift=23.0*pow(age,1.37);
  vec2 crosswind=vec2(-uWind.y,uWind.x);
  float twist=2.5*age + sin(2.0*age-uClock*.22)*.70;
  float ribbon=sin(age*8.0-uClock*.41)*(1.20*age)
             +sin(angle+twist)*(.06+age*(.55+loose*1.05));
  vec2 offset=uWind*(drift+age*.68*cos(angle+twist)) + crosswind*ribbon;
  vec3 center=vec3(offset.x,.49+height+sin(angle+twist)*age*.9,offset.y);
  float radius=(.31+4.3*pow(age,.86))*(.82+.28*aPuff.w)*(1.0-loose*.25);
  vec3 toEye=uObserver-center;
  float horizontal=length(toEye.xz);
  vec3 right=horizontal>.001 ? vec3(toEye.z,0.0,-toEye.x)/horizontal : vec3(1,0,0);
  vec3 up=normalize(cross(normalize(toEye+vec3(0,.00001,0)),right));
  vec3 local=center+radius*(right*position.x+up*position.y*(1.18-.14*age));
  float lod=stream==0.0 ? 1.0 : uDetail;
  float opacity=smoothstep(0.0,.019,age)*(1.0-smoothstep(.63,1.0,age));
  opacity*=smoothstep(.65*radius,1.85*radius,length(toEye));
  vCloud=position.xy;
  vPuff=vec4(age,angle,opacity*mix(.88,.46,loose)*lod,aPuff.w);
  vec4 mvPosition=modelViewMatrix*vec4(local,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;
const fragmentShader=`uniform sampler2D uNoise;
uniform float uOpacity;
uniform vec3 uShade, uPigment, uLight;
uniform float uClock;
varying vec2 vCloud;
varying vec4 vPuff;
#include <fog_pars_fragment>
void main() {
  float rr=dot(vCloud,vCloud);
  if(rr>=1.0) discard;
  float age=vPuff.x;
  vec2 shift=vec2(vPuff.w*1.4,vPuff.y*.22);
  float spin=vPuff.y+age*1.17 + .13*sin(uClock*.23+vPuff.y);
  float co=cos(spin),si=sin(spin);
  vec2 p=mat2(co,-si,si,co)*vCloud;
  vec2 flow=shift+vec2(age*.19,-age*.12);
  vec2 warp=texture2D(uNoise,p*.29+flow).rg-.5;
  float broad=texture2D(uNoise,p*.54+flow+warp*.46).r;
  float fine=texture2D(uNoise,p*1.19+flow*.73+warp*.27).g;
  float cloud=.76*broad+.24*fine;
  float body=1.0-rr + 1.63*(cloud-.53);
  float density=smoothstep(.02,.87,body)*(.57+.43*cloud);
  float alpha=uOpacity*vPuff.z*density*(1.0-smoothstep(.77,1.0,rr));
  if(alpha<.008) discard;
  float sun=clamp(.50+1.02*(broad-.5)+.22*vCloud.y-.14*vCloud.x,0.0,1.0);
  vec3 pigment=mix(uShade,uPigment,smoothstep(.10,.67,sun));
  vec3 smoke=mix(pigment,uLight,.18*age+.55*smoothstep(.57,1.,sun)+.12*(1.-density));
  gl_FragColor=vec4(smoke,alpha);
  #include <fog_fragment>
  #include <colorspace_fragment>
}`;

function puffGeometry(seed) {
  const random=generator(seed);
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  const puffs=[];
  // The centre stream remains at all distances. Side streams fade continuously
  // before their instances drop out, so the plume keeps the same silhouette.
  for(let stream=0;stream<3;stream++) for(let i=0;i<streamSize;i++) {
    puffs.push((i+stream/3+.13*random())/streamSize,TAU*random(),stream,random());
  }
  geometry.setAttribute('aPuff',new THREE.InstancedBufferAttribute(new Float32Array(puffs),4));
  geometry.instanceCount=streamSize*3;
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,9,0),34);
  return geometry;
}

// A compact metal canister and a freestanding enamel marker share one draw.
// Each category also has its own high-contrast silhouette for a colour-free reading.
function sourceMarker(category,pigment) {
  const vertices=[],tones=[];
  const dark=new THREE.Color('#26333c'),ivory=new THREE.Color('#fff7df'),steel=new THREE.Color('#66757c');
  function triangle(a,b,c,colour) {
    vertices.push(...a,...b,...c);
    for(let i=0;i<3;i++)tones.push(colour.r,colour.g,colour.b);
  }
  function quad(a,b,c,d,colour) {triangle(a,b,c,colour);triangle(a,c,d,colour);}
  for(let i=0;i<12;i++) {
    const p=(r,y,j)=>[r*Math.cos(j*TAU/12),y,r*Math.sin(j*TAU/12)];
    const ink=i%4===0?steel:dark;
    quad(p(.19,-.22,i),p(.19,-.22,i+1),p(.16,.44,i+1),p(.16,.44,i),ink);
    triangle([0,.46,0],p(.16,.44,i),p(.16,.44,i+1),steel);
  }
  const cx=-.67, cy=.91;
  quad([cx-.055,-.34,0],[cx+.055,-.34,0],[cx+.055,cy,0],[cx-.055,cy,0],steel);
  function disc(x,y,z,r,n,tone) {
    for(let i=0;i<n;i++){
      const point=j=>[x+r*Math.sin(j*TAU/n),y+r*Math.cos(j*TAU/n),z];
      triangle([x,y,z],point(i),point(i+1),tone);
    }
  }
  disc(cx,cy,0,.56,6,pigment);disc(cx,cy,.008,.50,6,dark);
  function line(x1,y1,x2,y2) {
    const dx=x2-x1,dy=y2-y1,half=.037/Math.hypot(dx,dy);
    const point=(x,y,s)=>[cx+x-s*dy*half,cy+y+s*dx*half,.019];
    quad(point(x1,y1,1),point(x1,y1,-1),point(x2,y2,-1),point(x2,y2,1),ivory);
  }
  if(category==='view') {
    line(-.32,-.12,.32,-.12);disc(cx,cy+.11,.019,.115,12,ivory);
  } else if(category==='precision') {
    line(-.25,-.16,-.25,.13);line(-.25,.13,0,.27);
    line(0,.27,.25,.13);line(.25,.13,.25,-.16);
    line(-.11,-.06,0,.045);line(0,.045,.11,-.06);
  } else {
    line(-.32,-.14,-.08,.16);line(-.08,.16,.045,-.023);
    line(.045,-.023,.15,.08);line(.15,.08,.32,-.14);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
}

export function createDiscoverySmoke(course,places) {
  const root=new THREE.Group();
  root.name='Rauchzeichen im Freiflug';
  const texture=cloudNoise();
  const sources=places.map(place=>{
    const palette=colours[place.category],anchor=new THREE.Group();
    anchor.position.set(place.source.x,groundAt(course,place.source.x,place.source.d),-place.source.d);
    anchor.name=place.name;root.add(anchor);
    const mark=sourceMarker(place.category,new THREE.Color(palette[1]));
    const approach=place.approach ?? place.path[0];
    mark.rotation.y=Math.atan2(approach.x-place.source.x,place.source.d-approach.d);
    anchor.add(mark);
    const wind=new THREE.Vector2(place.wind.x,-place.wind.d).normalize();
    const compact=Boolean(place.lineExitId);
    const uniforms={...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uClock:{value:0},uDetail:{value:1},
      uOpacity:{value:compact?.68:1},uNoise:{value:texture},uWind:{value:wind},uObserver:{value:new THREE.Vector3()},
      uShade:{value:new THREE.Color(palette[0])},uPigment:{value:new THREE.Color(palette[1])},uLight:{value:new THREE.Color(palette[2])}};
    const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,
      transparent:true,depthWrite:false,depthTest:true,side:THREE.FrontSide,fog:true});
    // The world collects material maps in a Set when disposing this landscape.
    material.map=texture;
    let seed=13;for(const c of place.id)seed=Math.imul(seed,31)+c.charCodeAt(0);
    const mesh=new THREE.Mesh(puffGeometry(seed),material);
    if(compact){
      mesh.scale.setScalar(.52);
      mesh.position.y=.49*(1-mesh.scale.y);
    }
    mesh.name='Farbige Rauchfahne';anchor.add(mesh);
    return {anchor,mark,mesh,uniforms,lineExitId:place.lineExitId};
  });
  const lineExits=new Set(places.map(place=>place.lineExitId).filter(Boolean));
  root.visible=false;
  return {root,update(f,enabled,observer=f) {
    root.visible=Boolean(enabled && f.activity==='free' && !f.sceneryPreview &&
      (f.phase==='flying' || f.phase==='canopy' || f.phase==='paused'));
    if(!root.visible)return;
    const activeLine=lineExits.has(f.exitId)||selectedFreeLine(course,f.exitId)?f.exitId:undefined;
    for(const {anchor,mesh,mark,uniforms,lineExitId} of sources){
      if(lineExitId!==activeLine){anchor.visible=false;continue;}
      const delta=uniforms.uObserver.value.set(observer.x-anchor.position.x,observer.y-anchor.position.y,-observer.d-anchor.position.z);
      const distance=delta.length();
      anchor.visible=distance<1450;
      if(!anchor.visible)continue;
      // Billboards use mesh-local coordinates, including the compact plume's scale.
      delta.y-=mesh.position.y;
      delta.divideScalar(mesh.scale.x);
      mark.visible=distance<220;
      const detail=1-THREE.MathUtils.smoothstep(distance,145,320);
      uniforms.uDetail.value=detail;
      mesh.geometry.instanceCount=detail>0?streamSize*3:streamSize;
      // Flight and canopy elapsed time both freeze on pause and tab suspension.
      uniforms.uClock.value=f.elapsed+(f.canopy?.elapsed||0);
    }
  }};
}
