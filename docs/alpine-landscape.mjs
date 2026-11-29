import * as THREE from './vendor/three.module.js';
import {COURSE_LENGTH,routeCenter,riverCenter,riverHeight,terrainHeight} from './flight.mjs';

const smooth=THREE.MathUtils.smoothstep, clamp=THREE.MathUtils.clamp;
const sun=new THREE.Vector3(-.58,.65,-.50).normalize();
const makeColor=hex=>new THREE.Color(hex);
const colors={
  meadow:makeColor('#82925e'), dry:makeColor('#b7ae78'), woods:makeColor('#526b57'),
  gravel:makeColor('#a3a090'), slate:makeColor('#777e80'), limestone:makeColor('#aba490'),
  snow:makeColor('#f4f5ef'), ice:makeColor('#c4d6d8'),
};

function random(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
}
function hash(x,y){
  let h=Math.imul(x,1597334677)^Math.imul(y,3812015801);
  h=Math.imul(h^(h>>>16),2246822519);
  return ((h^(h>>>13))>>>0)/4294967296;
}
function noise(x,y){
  const a=Math.floor(x),b=Math.floor(y);
  let u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
  const p=hash(a,b),q=hash(a,b+1);
  return (p+(hash(a+1,b)-p)*u)*(1-v)+(q+(hash(a+1,b+1)-q)*u)*v;
}
function patchAt(x,d){
  return .65*noise(x*.014+2,d*.011)+.35*noise(x*.034-71,d*.024);
}

// These connected cirques only change scenery beyond the playable valley.
// Their ridges meet in saddles; individual mountain cones would leave visible seams.
const peaks=[
  [-855,-140,805,790,870],[-1220,530,1190,950,750],[-910,1230,690,610,1050],
  [-1060,2020,1060,870,890],[-745,2780,680,580,810],[-1550,3010,1410,920,920],
  [1010,125,1010,950,855],[1380,890,915,1050,1150],[900,1650,880,600,780],
  [1230,2290,1200,940,750],[1030,3030,720,940,960],
  [-560,3770,1120,840,890],[55,3540,660,770,780],[515,3840,935,780,950],
  [-260,4610,1470,965,1240],[1010,4800,1280,1100,950],[-2100,4410,1310,1400,1100]
];
function ground(x,d){
  const offset=Math.abs(x-routeCenter(d));
  const blend=Math.max(smooth(offset,432,605),smooth(d,COURSE_LENGTH+380,COURSE_LENGTH+640));
  const exact=terrainHeight(x,d);
  if(blend===0)return exact;
  const iceFloor=riverHeight(clamp(d,-220,2600));
  const wx=x+100*Math.sin(d*.0021)+43*Math.sin(d*.0069+x*.0033);
  const wz=d+93*Math.sin(x*.0031+d*.0019);
  let relief=0;
  for(const [cx,cd,height,rx,rd] of peaks){
    const dx=(wx-cx)/rx,dz=(wz-cd)/rd, r=Math.hypot(dx,dz);
    if(r>=1.35)continue;
    const crest=Math.max(0,1-r/1.35);
    relief=Math.max(relief,height*crest*(.83+.17*crest));
  }
  const ribs=1-Math.abs(noise(wx*.008,wz*.006)*2-1);
  const seams=noise(wx*.025,wz*.017);
  const shoulders=Math.max(smooth(offset,100,970),smooth(d,2580,3500));
  const rockMass=iceFloor+shoulders*(158+107*noise(wx*.0016,wz*.0024))+
    relief*(.82+.16*ribs+.035*seams)+shoulders*(72*ribs+30*seams);
  return exact+(rockMass-exact)*blend;
}

const offsets=[0,3,6,9,12,16,22,28,35,43,52,62,73,85,98,113,130,149,171,196,224,256,292,332,376,420,455,490];
for(let x=525;x<1700;x+=42)offsets.push(x);
for(let x=1720;x<=3700;x+=100)offsets.push(x);
const across=[...offsets.slice(1).reverse().map(v=>-v),...offsets];

function terrainMaterial(map){
  const material=new THREE.MeshBasicMaterial({map,vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 surfaceMix; varying vec3 vSurfaceMix; varying vec3 vRockPosition;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvSurfaceMix=surfaceMix; vRockPosition=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vSurfaceMix; varying vec3 vRockPosition;')
      .replace('#include <map_fragment>',`
        vec3 p=vRockPosition;
        vec2 rockUV=vec2(p.x*.031+p.z*.027,p.y*.021-p.z*.018-p.x*.024);
        vec3 layers=texture2D(map,rockUV).rgb;
        vec3 soil=texture2D(map,p.xz*.038).rgb;
        vec3 macroDetail=texture2D(map,p.xz*.0047+vec2(.34,.12)).rgb;
        float grass=(soil.g-.50)*.52+(soil.b-.50)*.39+(macroDetail.g-.50)*.38;
        float rock=(layers.r-.50)*1.24+(layers.b-.50)*.43+(macroDetail.r-.50)*.35;
        float bed=p.y*.12+p.x*.034+p.z*.019+macroDetail.r*2.7+soil.g*.24;
        float antialias=min(fwidth(bed)*1.35,.35);
        float joint=1.-smoothstep(.025,.115+antialias,abs(fract(bed)-.52));
        float ledge=smoothstep(.065,.125+antialias,abs(fract(bed)-.52))*(1.-smoothstep(.105,.25+antialias,abs(fract(bed)-.52)));
        rock+=(-.16*joint+.07*ledge)*smoothstep(.32,.60,macroDetail.r)*(1.-smoothstep(.2,.65,antialias));
        rock+=(macroDetail.g-.49)*.69;
        float finish=mix(grass,rock,vSurfaceMix.x)*(1.-vSurfaceMix.y*.72);
        diffuseColor.rgb*=1.+finish;
        diffuseColor.rgb+=vec3(.018,.010,-.007)*(macroDetail.g-.48)*(1.-vSurfaceMix.x);
        float lateral=abs(vSurfaceMix.z);
        float valley=1.-smoothstep(2450.,2800.,-p.z);
        float shore=valley*(1.-smoothstep(13.,21.+8.*macroDetail.g,lateral));
        vec3 gravelTint=mix(vec3(.171,.175,.153),vec3(.332,.319,.255),soil.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,gravelTint*(.74+.47*soil.b),shore*.84);
        float pathOffset=-34.+5.3*sin(p.z*.021)+3.1*sin(p.z*.045-.5);
        float footprint=fwidth(vSurfaceMix.z);
        float footpath=valley*(1.-smoothstep(.33,.94+min(.8,footprint),abs(vSurfaceMix.z-pathOffset)))*(1.-smoothstep(.7,2.6,footprint));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35,.29,.195)*(.76+.48*soil.g),footpath*.77);
      `);
  };
  return material;
}

function terrainSection(start,end,spacing,material){
  const vertices=[],rgb=[],mix=[],indices=[];
  const columns=across.map(()=>[]);
  const n=new THREE.Vector3(),c=new THREE.Color(),stone=new THREE.Color(),snow=new THREE.Color();
  const rows=Math.ceil((end-start)/spacing)+1;
  for(let j=0;j<rows;j++){
    const d=start+(end-start)*j/(rows-1),r=riverCenter(d);
    for(let col=0;col<across.length;col++){
      const offset=across[col],sideDistance=Math.abs(offset);
      const stride=sideDistance<220?1:sideDistance<500?2:sideDistance<1350?3:5;
      if(j%stride && j!==rows-1)continue;
      columns[col].push({row:j,index:vertices.length/3});
      const x=r+offset,y=ground(x,d),step=sideDistance<430?3:14;
      const dx=ground(x+step,d)-ground(x-step,d),dd=ground(x,d+step)-ground(x,d-step);
      n.set(-dx,2*step,dd).normalize();
      const slope=1-n.y,side=Math.abs(x-r),relief=y-riverHeight(clamp(d,-220,2600));
      const cover=patchAt(x,d), geologic=noise(x*.009-3,d*.007);
      const grass=clamp(.18+.52*noise(x*.015,d*.012)+.32*noise(x*.035+43,d*.025),0,1);
      const exposure=smooth(slope+smooth(relief,128,390)*.32+geologic*.19,.18,.57);
      c.copy(colors.meadow).lerp(colors.dry,grass*.74).lerp(colors.woods,
        smooth(cover,.38,.65)*(1-smooth(relief,70,205))*.93);
      c.lerp(colors.gravel,(1-smooth(side,9,24))*.83);
      stone.copy(colors.slate).lerp(colors.limestone,.16+.63*geologic);
      c.lerp(stone,exposure);
      const snowline=545+167*noise(x*.003,d*.0031)+52*noise(x*.011,d*.012);
      const cold=smooth(relief,snowline-50,snowline+130);
      const snowLoad=cold*smooth(n.y+(1-geologic)*.23,.46,.96);
      snow.copy(colors.ice).lerp(colors.snow,clamp(.30+.77*n.dot(sun),0,1));
      c.lerp(snow,snowLoad);
      const light=Math.max(0,n.dot(sun));
      c.multiplyScalar(.59+.55*light+.085*noise(x*.005,d*.004));
      vertices.push(x,y,-d);rgb.push(c.r,c.g,c.b);mix.push(exposure,snowLoad,offset);
    }
  }
  // Stitch neighbouring columns at their actual samples to keep near-field
  // collision detail and reduce tessellation on the mountain horizon.
  for(let col=0;col<columns.length-1;col++){
    const left=columns[col],right=columns[col+1];let l=0,r=0;
    while(l+1<left.length || r+1<right.length){
      const ln=left[l+1]?.row ?? Infinity,rn=right[r+1]?.row ?? Infinity;
      const a=left[l].index,b=right[r].index;
      if(rn<=ln)indices.push(a,b,right[++r].index);
      if(ln<=rn)indices.push(a,right[r].index,left[++l].index);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setAttribute('surfaceMix',new THREE.Float32BufferAttribute(mix,3));
  g.setIndex(indices);g.computeBoundingSphere();
  return new THREE.Mesh(g,material);
}

function alpineRiver(map){
  const position=[],uv=[],indices=[];
  const lanes=[0,.14,.38,.68,.88,1];
  for(let j=0,d=-270;d<COURSE_LENGTH+1490;j++,d+=4){
    const river=riverCenter(d),level=riverHeight(d);
    for(const v of lanes){
      // Near the river, the collision terrain is a 0.24 m/m gravel bank.
      const x=river+(v-.5)*2*(2.8/.24);
      position.push(x,level+.08,-d);uv.push(v,d);
    }
    if(j)for(let i=0;i<lanes.length-1;i++){
      const a=(j-1)*lanes.length+i,b=a+1,c=a+lanes.length+1,e=c-1;
      indices.push(a,b,c,a,c,e);
    }
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const time={value:0};
  const mat=new THREE.MeshBasicMaterial({map});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.riverTime=time;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 riverPos; varying vec2 waterUV;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nriverPos=position;waterUV=uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 riverPos; varying vec2 waterUV; uniform float riverTime;')
      .replace('#include <map_fragment>',`
        float t=riverTime*.67;
        vec2 q=vec2(waterUV.x*1.14,(waterUV.y-t)*.053);
        float bend=texture2D(map,riverPos.xz*.042).g;
        vec3 current=texture2D(map,q+vec2(.18*bend,-t*.016)).rgb;
        float side=waterUV.x<.5?waterUV.x:1.-waterUV.x;
        float bar=.018+.19*smoothstep(.10,.90,.50+.43*sin(waterUV.y*.034+(waterUV.x<.5?0.:3.1))+.10*sin(waterUV.y*.103));
        float edge=1.-smoothstep(0.,bar+.12,side);
        float rapid=smoothstep(.43,.67,texture2D(map,vec2(waterUV.x*.96,waterUV.y*.012)).g);
        float riffle=smoothstep(.54,.69,current.r+.12*(current.b-.5))*rapid;
        vec3 shallow=vec3(.097,.239,.204), deep=vec3(.026,.123,.136);
        vec3 skyReflection=vec3(.288,.487,.524);
        float fresnel=pow(1.-clamp(normalize(cameraPosition-riverPos).y,0.,1.),3.);
        diffuseColor.rgb=mix(mix(deep,shallow,edge*.88+.14*bend),skyReflection,.13+.45*fresnel);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.75,.69),min(.8,riffle*.81+edge*max(0.,current.g-.48)*1.4));
        vec3 stones=mix(vec3(.115,.124,.105),vec3(.308,.304,.250),current.g)*(.83+.34*current.b);
        diffuseColor.rgb=mix(stones,diffuseColor.rgb,smoothstep(bar-.015,bar+.025,side+.026*(bend-.5)));
      `);
  };
  const river=new THREE.Mesh(g,mat);river.name='Gletscherbach';
  return {mesh:river,time};
}

function bankStones(){
  const rand=random(75298),poses=[];
  // Gravel bars on the inside of bends and low talus at the feet of rock faces.
  for(let cluster=0;cluster<83;cluster++){
    const d0=rand()*(COURSE_LENGTH+390)-125,sign=rand()<.5?-1:1,near=rand()<.67;
    const width=near?9+rand()*9:65+rand()*85;
    const count=6+Math.floor(rand()*15);
    for(let j=0;j<count;j++){
      const d=d0+(rand()-.5)*38,x=riverCenter(d)+sign*(width+(rand()-.5)*(near?10:22));
      const y=terrainHeight(x,d),size=.32+Math.pow(rand(),1.5)*(near?1.25:1.85);
      if(near && y+size*.37<riverHeight(d))continue;
      poses.push([x,y-.06,-d,size,rand(),rand()]);
    }
  }
  const geo=new THREE.IcosahedronGeometry(1,0),pos=geo.attributes.position;
  const rgb=[],rock=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i);
    rock.setRGB(.19,.20,.18).multiplyScalar(.87+.30*h+.23*pos.getX(i));
    rgb.push(rock.r,rock.g,rock.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  const rocks=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({vertexColors:true}),poses.length);
  const obj=new THREE.Object3D();
  poses.forEach(([x,y,z,size,lean,tone],i)=>{
    obj.position.set(x,y,z);obj.rotation.set(0,lean*5.9,.13*lean);
    obj.scale.set(size*(1.20+.40*lean),size*(.27+.16*tone),size*.82);obj.updateMatrix();
    rocks.setMatrixAt(i,obj.matrix);rock.setRGB(.81+.27*tone,.81+.23*tone,.80+.25*tone);rocks.setColorAt(i,rock);
  });
  rocks.computeBoundingSphere();rocks.name='Ufergeröll';return rocks;
}

function coniferGeometry(){
  const position=[],uv=[],index=[];
  for(let i=0;i<3;i++){
    const angle=i*Math.PI/3,x=Math.cos(angle)*.27,z=Math.sin(angle)*.27,j=i*4;
    position.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);uv.push(.006,.003,.994,.003,.994,.997,.006,.997);
    index.push(j,j+1,j+2,j,j+2,j+3);
  }
  const g=new THREE.BufferGeometry();g.setIndex(index);
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return g;
}

function grove(texture){
  const rand=random(28195),poses=[],shadeVerts=[],shadeColors=[];
  for(let i=0;i<14100;i++){
    const d=-156+rand()*(COURSE_LENGTH+515),sign=rand()>.5?1:-1;
    const side=11+Math.pow(rand(),1.22)*266,x=riverCenter(d)+side*sign;
    const y=terrainHeight(x,d),rise=y-riverHeight(d),cover=patchAt(x,d);
    if(cover<.40+.19*rand() || rise>117+68*cover || Math.abs(terrainHeight(x+2,d)-y)>2.4)continue;
    const height=(6.5+rand()*6.5)*(.75+.35*cover)*(1-.33*smooth(rise,100,173));
    const tone=.91+.20*rand(),type=rand()<(side<43?.39:.10)?2:rand()<.56?1:0;
    poses.push({x,y,z:-d,height,type,tone,spin:rand()*Math.PI});
    if(side>118||height<6)continue;
    // Bake soft cast shadows conforming to the bank into one unlit mesh.
    const sx=x+height*.30,sd=d-height*.24;
    const point=(a)=>{const px=sx+Math.cos(a)*height*.52,pd=sd+Math.sin(a)*height*.28;
      return [px,terrainHeight(px,pd)+.13,-pd];};
    for(let k=0;k<6;k++){
      shadeVerts.push(sx,terrainHeight(sx,sd)+.14,-sd,...point(k*Math.PI/3),...point((k+1)*Math.PI/3));
      shadeColors.push(.58,.61,.63,1,1,1,1,1,1);
    }
  }
  const geom=coniferGeometry();const variants=new Float32Array(poses.length);
  const material=new THREE.MeshBasicMaterial({map:texture,alphaTest:.40,side:THREE.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float treeVariant;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.x=(vMapUv.x+treeVariant)/3.;');
  };
  const forest=new THREE.InstancedMesh(geom,material,poses.length),obj=new THREE.Object3D(),tint=new THREE.Color();
  poses.forEach((p,i)=>{
    obj.position.set(p.x,p.y-.20,p.z);obj.scale.setScalar(p.height);obj.rotation.y=p.spin;obj.updateMatrix();
    forest.setMatrixAt(i,obj.matrix);variants[i]=p.type;
    tint.setRGB(p.tone,p.tone,p.tone);forest.setColorAt(i,tint);
  });
  geom.setAttribute('treeVariant',new THREE.InstancedBufferAttribute(variants,1));forest.computeBoundingSphere();forest.name='Bergwald';
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(shadeVerts,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(shadeColors,3));
  const shadow=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,blending:THREE.MultiplyBlending,premultipliedAlpha:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,fog:false}));
  shadow.material.forceSinglePass=true;
  return [forest,shadow];
}

// Prime both samplers before requesting detail images. A missing WebGL sampler
// returns zero, while the terrain shader expects relief centred around 0.5.
function initialImage(forest){
  const canvas=document.createElement('canvas');
  canvas.width=forest?96:1;canvas.height=forest?48:1;
  const ctx=canvas.getContext('2d');
  if(!forest){ctx.fillStyle='#808080';ctx.fillRect(0,0,1,1);return canvas;}
  for(let tree=0;tree<3;tree++){
    const x=16+32*tree;
    ctx.fillStyle='#675a45';ctx.fillRect(x-1,20,2,26);
    ctx.fillStyle=['#375244','#425b47','#66734d'][tree];
    for(let tier=0;tier<5;tier++){
      const tip=2+tier*5,base=tip+13+tier*1.6,width=2.9+tier*2.0;
      ctx.beginPath();ctx.moveTo(x,tip);ctx.lineTo(x-width,base);
      ctx.lineTo(x,base-1.5);ctx.lineTo(x+width,base-.5);ctx.closePath();ctx.fill();
    }
  }
  return canvas;
}
function landscapeTexture(loader,file,forest=false){
  const texture=new THREE.CanvasTexture(initialImage(forest));
  let active=true;
  texture.addEventListener('dispose',()=>{active=false;});
  loader.load(new URL('./alpine/'+file,import.meta.url).href,image=>{
    if(!active)return;
    texture.image=image;texture.needsUpdate=true;
  });
  return texture;
}

export function createAlpineLandscape(){
  const root=new THREE.Group(), loader=new THREE.ImageLoader();
  const detail=landscapeTexture(loader,'relief.webp');
  detail.wrapS=detail.wrapT=THREE.RepeatWrapping;detail.anisotropy=2;
  const trees=landscapeTexture(loader,'conifers.png',true);
  trees.colorSpace=THREE.SRGBColorSpace;trees.anisotropy=2;
  const surface=terrainMaterial(detail);
  const ranges=[[-1280,-224,32],[-224,480,9],[480,1180,9],[1180,1880,9],[1880,2630,9],[2630,3340,17],[3340,6350,38]];
  for(const [start,end,step] of ranges)root.add(terrainSection(start,end,step,surface));
  const river=alpineRiver(detail);
  root.add(river.mesh,bankStones(),...grove(trees));
  return {root,update(seconds){river.time.value=seconds;}};
}
