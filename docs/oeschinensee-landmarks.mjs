import {t as locText} from './i18n.mjs';
import * as THREE from './vendor/three.module.js';

const TAU = 2*Math.PI;

function surfaces() {
  const positions = [], colors = [], uvs = [];
  function face(points, tint) {
    const color = new THREE.Color(tint);
    for (let i=1; i<points.length-1; i++) {
      for (const p of [points[0], points[i], points[i+1]]) {
        positions.push(p.x,p.y,p.z);
        colors.push(color.r,color.g,color.b);
        if (p.u!==undefined) uvs.push(p.u,p.v);
      }
    }
  }
  function mesh(name, options={}) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    if (uvs.length) geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geometry.computeBoundingSphere();
    const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true,...options});
    const result=new THREE.Mesh(geometry,material);
    result.name=name;
    return result;
  }
  return {face,mesh};
}

// Soft field flags stand outside the landing disc. The folded cloth has a
// fixed world orientation and keeps a visible edge from a shallow approach.
function fabricMarker(sheet,course,x,d,direction) {
  const base=course.terrainHeight(x,d);
  const outer=(height,width,fold=0)=>({x:x+direction*width,y:base+height,z:-d+width*.32+fold});
  const post=(height,i)=>{
    const angle=i*TAU/4;
    return {x:x+.13*Math.cos(angle),y:base+height,z:-d+.13*Math.sin(angle)};
  };
  for(let i=0;i<4;i++)sheet.face([post(0,i),post(0,i+1),post(5.8,i+1),post(5.8,i)],i%2?'#e8e1c9':'#343d38');
  const bands=[[.62,.12,'#34413c'],[1.08,1.88,'#faeee0'],[2.16,2.25,'#e17329'],
    [3.91,2.36,'#fff1d9'],[4.81,2.15,'#e17329'],[5.38,1.73,'#f4d5a7'],[5.8,.25]];
  for(let i=0;i<bands.length-1;i++){
    const [h,w,tint]=bands[i], [h2,w2]=bands[i+1];
    const lower=outer(h,w*.51,.18),upper=outer(h2,w2*.51,.18);
    sheet.face([outer(h,0),lower,upper,outer(h2,0)],tint);
    sheet.face([lower,outer(h,w),outer(h2,w2),upper],new THREE.Color(tint).multiplyScalar(.85));
  }
}

export function createOeschinenseeLanding(course) {
  const landing=course.glideRoute?.landing;
  if(!landing)return null;
  const {x,d,radius}=landing;
  const ground=(dx,dd)=>{
    const px=x+dx, pd=d+dd;
    return {x:px,y:course.terrainHeight(px,pd)+.13,z:-pd};
  };
  const sheet=surfaces();
  const polar=(radius,angle)=>ground(radius*Math.cos(angle),radius*Math.sin(angle));
  for(let i=0;i<96;i++){
    const a=TAU*i/96, b=TAU*(i+1)/96;
    const band=(inner,outer,tint)=>sheet.face([polar(inner,a),polar(outer,a),polar(outer,b),polar(inner,b)],tint);
    band(radius-3.35,radius-2.70,'#22332f');
    band(radius-2.70,radius-.42,Math.floor(i/12)%2?'#fff6de':'#ffa743');
    band(radius-.42,radius+.55,'#26382f');
    band(1.6,2.6,'#29392f');
    sheet.face([ground(0,0),polar(1.6,a),polar(1.6,b)],'#fff4da');
  }
  for(let i=0;i<4;i++){
    const angle=TAU*i/4;
    const arm=(along,across)=>ground(along*Math.cos(angle)-across*Math.sin(angle),along*Math.sin(angle)+across*Math.cos(angle));
    // Short strips lie against the surveyed slope even across a DEM cell edge.
    const slice=(t,width)=>arm(4.3+6.5*t,1.9*t*width);
    for(let part=0;part<8;part++){
      const a=part/8,b=(part+1)/8;
      const strip=(left,right,tint)=>sheet.face([slice(a,left),slice(b,left),slice(b,right),slice(a,right)],tint);
      strip(-1,-.68,'#26382f');
      strip(-.68,.68,part===0||part===7?'#26382f':'#fff5d9');
      strip(.68,1,'#26382f');
    }
  }
  fabricMarker(sheet,course,x+radius+2.5,d,1);
  fabricMarker(sheet,course,x-radius-2.5,d,-1);
  const mesh=sheet.mesh(locText("Landefeld · Westufer"),{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  mesh.visible=false;
  return mesh;
}

// The four corners of each eave were read in the 2024 SWISSIMAGE 10 cm
// orthophoto, tile 2621-1149 (LV95). Heights are visual estimates. The lakefront
// buildings are scenery and use the same orthophoto on their roof surfaces.
const buildings=[
  {corners:[[1120,614.7],[1146,610.2],[1144.2,597.7],[1118.7,600.3]],eaves:6,rise:2.5,wall:'#cca889'},
  {corners:[[1109.2,600.8],[1110.2,615.5],[1119.8,614.2],[1118.7,599.7]],eaves:5.3,rise:1.8,wall:'#ddd0b4'},
  {corners:[[1168.7,648.3],[1181.2,663.8],[1186.2,661],[1174.5,644.3]],eaves:4.5,rise:2,wall:'#a58566'},
  {corners:[[1182.2,651.8],[1199.5,642],[1192.2,630],[1176.2,642.5]],eaves:6.2,rise:3.1,wall:'#d8c5a8'},
  {corners:[[1200.5,649],[1208.2,654.3],[1215.7,645.3],[1207.2,639]],eaves:3.2,rise:1.6,wall:'#a98169'},
];

export function createWestShoreBuildings(course) {
  const walls=surfaces(),roofs=surfaces();
  const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
  for(const house of buildings){
    const foundations=house.corners.map(([e,n])=>{
      const {x,d}=course.geo.toLocal(2620000+e,1149000+n);
      return {x,y:course.terrainHeight(x,d)-.28,z:-d};
    });
    const h=Math.max(...foundations.map(p=>p.y)) + house.eaves;
    const top=foundations.map(p=>({...p,y:h}));
    const ridge=[lerp(top[0],top[3],.5),lerp(top[1],top[2],.5)].map(p=>({...p,y:p.y+house.rise}));
    for(let i=0;i<4;i++){
      const next=(i+1)%4, a=top[i], b=top[next];
      const tint=new THREE.Color(house.wall).multiplyScalar([.82,1,.93,.74][i]);
      const rail=p=>({...p,y:h-.4});
      const foot=p=>({...p,y:h-house.eaves+1.05});
      walls.face([foundations[i],foundations[next],foot(b),foot(a)],'#928b78');
      walls.face([foot(a),foot(b),rail(b),rail(a)],tint);
      walls.face([rail(a),rail(b),b,a],'#574c3f');
      const length=Math.hypot(a.x-b.x,a.z-b.z);
      const dx=(b.z-a.z)/length,dz=(a.x-b.x)/length;
      const front=(p,height,offset)=>({x:p.x+dx*offset,y:height,z:p.z+dz*offset});
      const bays=Math.max(2,Math.floor(length/3.6));
      for(let j=0;j<bays;j++){
        const l=lerp(a,b,(j+.22)/bays),r=lerp(a,b,(j+.70)/bays);
        const light=new THREE.Color('#696c65').multiplyScalar(i%2?.89:1);
        const pane=(lo,hi,tone,offset)=>walls.face([front(l,lo,offset),front(r,lo,offset),front(r,hi,offset),front(l,hi,offset)],tone);
        pane(h-2.21,h-.95,light,.08);
        if(house.eaves>=5.8)pane(h-4.62,h-3.18,'#74726a',.08);
      }
    }
    walls.face([top[0],ridge[0],top[3]],house.wall);
    walls.face([top[1],top[2],ridge[1]],house.wall);
    // UV limits match the 0.25 m/px roof atlas in LV95 exactly.
    const photo=p=>{
      const {e,n}=course.geo.toLV95(p.x,-p.z);
      return {...p,u:(e-2621100)/128,v:(n-1149580)/96};
    };
    roofs.face([top[0],top[1],ridge[1],ridge[0]].map(photo),'#ffffff');
    roofs.face([top[3],ridge[0],ridge[1],top[2]].map(photo),'#f1eee9');
  }
  const map=new THREE.TextureLoader().load(new URL('./geodata/oeschinensee-westufer-daecher.webp',import.meta.url).href);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const root=new THREE.Group();
  root.name='Westufer · Gebäude am Uferweg';
  root.add(walls.mesh('Westufer · Fassaden'),roofs.mesh('Westufer · Luftbilddächer',{map}));
  return root;
}
