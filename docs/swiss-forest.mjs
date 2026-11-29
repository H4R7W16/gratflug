import * as THREE from './vendor/three.module.js';
import {forestBits} from './geodata/muerren-wald.mjs';

// Closed forest from © swisstopo, swissTLM3D Wald, 2,048 m SWISSIMAGE detail extent.
// EPSG:2056 WMS GetMap: BBOX=2634001,1155001,2636049,1157049, 256x256;
// 16 m cells retain >=3/4 opaque closed-forest pixels. Individual crowns are illustrative.
function treeCards(variant) {
  const positions=[], uvs=[], indices=[];
  // Three intersecting radial cards provide a full crown when banking alongside a tree.
  for(let i=0;i<3;i++){
    const a=i*Math.PI/3,x=Math.cos(a)*.48,z=Math.sin(a)*.48;
    const base=positions.length/3;
    positions.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);
    const u=variant*.5;
    uvs.push(u,0,u+.5,0,u+.5,1,u,1);
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);
  return g;
}

export function createSwissForest(course,image) {
  const root=new THREE.Group();
  root.name='Waldflächen · swissTLM3D';
  const bits=atob(forestBits);
  const covered=(e,n)=>{
    const col=Math.floor((e-2634001)/16), row=Math.floor((1157049-n)/16);
    return col>=0 && row>=0 && col<128 && row<128 && (bits.charCodeAt(row*16+(col>>3)) & (128>>(col&7)))!==0;
  };
  let state=1779;
  const noise=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  const stands=[[],[]];
  const step=12;
  for(let n=1155420;n<1156870;n+=step)for(let e=2634240;e<2635900;e+=step){
    const east=e+step*noise(),north=n+step*noise();
    if(!covered(east,north)||!covered(east+3,north-3))continue;
    const {x,d}=course.geo.toLocal(east,north);
    if(Math.abs(x)>540||d< -180||d>course.length+290)continue;
    const y=course.terrainHeight(x,d);
    const slope=Math.hypot(course.terrainHeight(x+4,d)-course.terrainHeight(x-4,d),
      course.terrainHeight(x,d+4)-course.terrainHeight(x,d-4))/8;
    if(slope>1.12)continue;
    const h=(9+8*noise())*(1-Math.max(0,slope-.55)*.22);
    // A playable low line keeps its clearance over decorative treetops.
    if(d>=0 && d<=course.length && Math.abs(x-course.routeCenter(d))<47 && y+h>course.routeAltitude(d)-12)continue;
    const variant=noise()<(y>1390?.10:.31)?1:0;
    stands[variant].push({x,y,d,h,yaw:noise()*Math.PI,tint:.65+.24*noise(),width:.78+.34*noise()});
  }
  if(!stands.some(stand=>stand.length))return root;
  const map=new THREE.Texture(image);
  map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
  const mat=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,alphaTest:.39,alphaToCoverage:true});
  const transform=new THREE.Object3D(), tint=new THREE.Color();
  for(const [variant,stand] of stands.entries()){
    if(!stand.length)continue;
    const trees=new THREE.InstancedMesh(treeCards(variant),mat,stand.length);
    trees.name=variant?'Wald · Laubkronen':'Wald · Nadelkronen';
    stand.forEach((tree,i)=>{
      transform.position.set(tree.x,tree.y-.15,-tree.d);
      transform.rotation.y=tree.yaw;
      transform.scale.set(tree.h*tree.width,tree.h,tree.h*tree.width);
      transform.updateMatrix();
      trees.setMatrixAt(i,transform.matrix);
      tint.setRGB(tree.tint*1.07,tree.tint,tree.tint*.83);
      trees.setColorAt(i,tint);
    });
    trees.computeBoundingSphere();root.add(trees);
  }
  return root;
}
