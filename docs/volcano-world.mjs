import * as THREE from './vendor/three.module.js';
import {createCourseSky} from './course-sky.mjs';

const TAU = 2 * Math.PI;
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const v = (x,y,z) => new THREE.Vector3(x,y,z);
const tone = hex => new THREE.Color(hex);

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function batch() { return { positions: [], colors: [] }; }
function triangle(batch,a,b,c,color) {
  for (const p of [a,b,c]) {
    batch.positions.push(p.x,p.y,p.z);
    batch.colors.push(color.r,color.g,color.b);
  }
}
function panel(batch,a,b,c,d,color) {
  triangle(batch,a,b,c,color);
  triangle(batch,a,c,d,color);
}
function surface(batch,name) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(batch.positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(batch.colors,3));
  g.computeBoundingSphere();
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.name=name;
  return mesh;
}

const ash=tone('#695c57'), dark=tone('#282a31'), slate=tone('#555963');
const basaltLit=tone('#9f8470'), clinker=tone('#86462e'), lavaLight=tone('#ee6e34');
const normal=v(0,1,0), edge=v(0,0,0), lighting=v(-.55,.34,-.81).normalize();

function groundColor(a,b,c,height,dist,d,rng) {
  normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
  if(normal.y<0)normal.negate();
  const light=normal.dot(lighting), steep=1-normal.y;
  const terrace=.5+.5*Math.sin(height*.13+.6*Math.sin(d*.032)+d*.012);
  const shade=ash.clone().lerp(dark,.20+.41*steep+.13*terrace);
  shade.lerp(slate,.27*steep+.13*smooth(height,30,120));
  shade.lerp(basaltLit,Math.max(0,light)*.52);
  shade.lerp(clinker,(1-smooth(dist,0,38))*.55);
  return shade.multiplyScalar(.77+.31*Math.max(0,light)+rng()*.042);
}

function materialMap(file) {
  const texture=new THREE.Texture();
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.anisotropy=2;
  if(typeof document==='undefined')return texture;
  // A neutral field allows an immediate course switch while its photograph loads.
  const pixel=document.createElement('canvas');pixel.width=pixel.height=1;
  const ctx=pixel.getContext('2d');
  ctx.fillStyle=file==='basalt-relief.webp'?'#87947b':'#697e61';ctx.fillRect(0,0,1,1);
  texture.image=pixel;texture.needsUpdate=true;
  let disposed=false;
  texture.addEventListener('dispose',()=>{disposed=true;});
  new THREE.ImageLoader().load(new URL('./textures/'+file,import.meta.url).href,image=>{
    if(disposed)return;
    texture.image=image;texture.needsUpdate=true;
  },undefined,()=>{ /* The neutral field remains visible while the course is playable. */ });
  return texture;
}

// Each face samples the same metre-scaled rock field. Mipmaps retain the broad
// geology towards the horizon and filter the small porous fractures in stereo.
function bedrock(mesh,rockMap,highlightBypass=false) {
  // Shade the existing shoulder continuously across the terrain triangles.
  const bypassTint=highlightBypass ? `
        float depth=-rockPosition.z;
        float distanceToArch=depth-891.;
        float shoulderCenter=-122.+.0011*distanceToArch*distanceToArch;
        float offset=abs(rockPosition.x-shoulderCenter)+2.2*sin(depth*.093);
        float band=smoothstep(700.,766.,depth)*(1.-smoothstep(978.,1080.,depth));
        band*=1.-smoothstep(7.,24.,offset);
        diffuseColor.rgb*=1.+band*vec3(.75,.84,.95);
  ` : '';
  mesh.geometry.computeVertexNormals();
  mesh.material.map=rockMap;
  mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 rockPosition; varying vec3 rockNormal; varying float rockDepth;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nrockPosition=position;rockNormal=normal;')
      .replace('#include <project_vertex>','#include <project_vertex>\nrockDepth=-mvPosition.z;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 rockPosition; varying vec3 rockNormal; varying float rockDepth;')
      .replace('#include <map_fragment>',`
        vec3 p=rockPosition*.070;
        p+=.31*sin(p.zxy*.74+p.yzx*.36)+.15*sin(p.yzx*.83);
        vec3 w=max(abs(rockNormal)-.17,0.);
        w=w*w;w/=max(.0001,dot(w,vec3(1.)));
        vec3 grain=texture2D(map,p.zy*vec2(.93,1.1)).rgb*w.x+
                   texture2D(map,p.xz*vec2(1.,.89)).rgb*w.y+
                   texture2D(map,p.xy*vec2(.95,1.1)).rgb*w.z;
        vec2 large=vec2(rockPosition.x+.65*rockPosition.z,rockPosition.y+.11*rockPosition.z);
        float ledge=texture2D(map,large*vec2(.010,.026)).r;
        float beds=.5+.5*sin(large.y*.19+large.x*.025+ledge*3.1);
        float mineral=smoothstep(.50,.88,grain.b)*smoothstep(.26,.82,ledge);
        float detail=clamp(.94+(grain.r-.53)*1.20+(grain.g-.59)*.77+(ledge-.51)*.67,.42,1.65);
        float nearView=1.-smoothstep(180.,1050.,rockDepth);
        ${bypassTint}
        diffuseColor.rgb*=mix(1.,detail,.11+.89*nearView);
        diffuseColor.rgb*=mix(1.,mix(.95,1.02,smoothstep(.08,.75,beds)),nearView);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.21,.97,.83),mineral*.54);
      `);
  };
  mesh.material.customProgramCacheKey=()=>highlightBypass?'volcanic-bedrock-bypass':'volcanic-bedrock-2';
  return mesh;
}

// Fractured columns emerge in discrete cooling fans. Their uphill faces are
// buried and their exposed downhill ends form a stepped, irregular rock edge.
function columnFans(data,course,rng) {
  for(const [d0,side,reach] of [[122,-1,80],[405,1,102],[687,-1,105],[852,1,47],
    [1080,1,118],[1300,-1,72],[1550,1,98],[1710,-1,62],[1895,1,96],[2080,-1,80]]){
    for(let row=0;row<4;row++){
      let along=0;
      while(along<reach){
        const r=1.65+1.5*rng(), d=d0+along+(row%2)*1.9;
        const shoulder=32+7*Math.sin(along*.044)+row*4.25;
        const x=course.riverCenter(d)+side*(course.lavaHalfWidth(d)+shoulder);
        const y=course.terrainHeight(x,d), topY=y+.45+.5*rng();
        const top=[],foot=[],ang=.06+rng()*.26;
        for(let k=0;k<6;k++){
          const a=ang+TAU*k/6, px=x+r*Math.cos(a), pd=d+r*.94*Math.sin(a);
          top.push(v(px,topY+.17*Math.sin(a),-pd));
          foot.push(v(px,Math.min(course.terrainHeight(px,pd)-.3,y-5-r*1.8),-pd));
        }
        const shade=dark.clone().lerp(slate,.35+.43*rng());
        const lid=shade.clone().lerp(basaltLit,.23+.31*rng());
        for(let k=0;k<6;k++){
          const j=(k+1)%6;
          const sideShade=shade.clone().multiplyScalar(.72+.45*Math.max(0,Math.cos(ang+TAU*(k+.5)/6+1.44)));
          panel(data,top[k],top[j],foot[j],foot[k],sideShade);
          triangle(data,top[k],top[j],v(x,topY+.12,-d),lid);
        }
        along+=r*1.73;
      }
    }
  }
}

function scoriaAprons(data,course,rng){
  const centers=[175,340,565,792,1030,1150,1380,1605,1800,1940,2150,2360,2590,2790];
  for(const d0 of centers){
    const side=rng()<.5?-1:1;
    for(let i=0;i<52;i++){
      const d=d0+(rng()+rng()-1)*52;
      const bank=3+Math.pow(rng(),.8)*34;
      const x=course.riverCenter(d)+side*(course.lavaHalfWidth(d)+bank);
      const r=.22+2*Math.pow(rng(),2),y=course.terrainHeight(x,d), angle=rng()*TAU;
      const rim=[],crown=[];
      for(let k=0;k<5;k++){
        const a=angle+TAU*k/5,px=x+r*Math.cos(a),pd=d+r*.69*Math.sin(a);
        rim.push(v(px,course.terrainHeight(px,pd)-.12,-pd));
        crown.push(v(x+(px-x)*.65,y+r*(.19+.24*rng()),-d-(pd-d)*.58));
      }
      const rock=dark.clone().lerp(clinker,.09+.4*rng());
      for(let k=0;k<5;k++){
        const j=(k+1)%5;
        panel(data,rim[k],rim[j],crown[j],crown[k],rock.clone().multiplyScalar(.75+.3*k/4));
        triangle(data,crown[k],crown[j],v(x,y+.49*r,-d),rock.clone().lerp(ash,.21));
      }
    }
  }
}

function canyon(course,rng,rockMap) {
  const data=batch();
  const offsets=[0,3,7,12,19,27,37,49,63,79,100,129,164,210,285,395,570,850,1180];
  let previous;
  for(let d=-210;d<=course.length+780;d+=8){
    const center=course.riverCenter(d), water=course.riverHeight(d), half=course.lavaHalfWidth(d);
    const left=offsets.map(n=>-half-n).reverse(), right=offsets.map(n=>half+n);
    const xs=[...left,-half*.60,-half*.20,half*.25,half*.64,...right];
    const row=xs.map(dx=>v(center+dx,course.terrainHeight(center+dx,d),-d));
    if(previous)for(let j=0;j<row.length-1;j++){
      const a=previous[j],b=previous[j+1],c=row[j+1],e=row[j];
      for(const [p,q,r] of [[a,b,c],[a,c,e]]){
        const h=(p.y+q.y+r.y)/3-water;
        const dist=Math.max(0,Math.abs((p.x+q.x+r.x)/3-center)-half);
        triangle(data,p,q,r,groundColor(p,q,r,h,dist,d,rng));
      }
    }
    previous=row;
  }

  columnFans(data,course,rng);
  scoriaAprons(data,course,rng);
  return bedrock(surface(data,'Säulenbasalt, Schlackenfelder und Kraterwände'),rockMap,true);
}

function stoneBridges(course,rng,rockMap) {
  const data=batch();
  for(const arch of course.arches){
    const xy=arch.outline.map(p=>new THREE.Vector2(p.x,p.y));
    const faces=THREE.ShapeUtils.triangulateShape(xy,[]);
    const near=xy.map(p=>v(p.x,p.y,-arch.d+arch.depth/2));
    const far=xy.map(p=>v(p.x,p.y,-arch.d-arch.depth/2));
    // Keep the outline on the exact collision shell. Recess the interior
    // faces slightly to give oblique light and stereo a continuous rock face.
    for(const vertices of [near,far]){
      const sign=vertices===near?1:-1;
      for(const [i,j,k] of faces){
        const a=vertices[i],b=vertices[j],c=vertices[k];
        const middle=a.clone().add(b).add(c).multiplyScalar(1/3);
        middle.z-=sign*(.45+rng()*1.25);
        const shade=slate.clone().lerp(ash,.45+.13*rng()).multiplyScalar(.82+.09*rng());
        for(const [p,q] of [[a,b],[b,c],[c,a]]){
          normal.subVectors(q,p).cross(edge.subVectors(middle,p)).normalize();
          if(normal.z*sign<0)normal.negate();
          const warmth=Math.max(0,-normal.y);
          const tint=shade.clone().lerp(lavaLight,warmth*.29).multiplyScalar(.91+.27*Math.max(0,normal.dot(lighting)));
          triangle(data,p,q,middle,tint);
        }
      }
    }
    for(let i=0;i<near.length;i++){
      const j=(i+1)%near.length;
      const lower=(near[i].y+near[j].y)/2<course.routeAltitude(arch.d)+21;
      const col=lower ? dark.clone().lerp(lavaLight,.062) : slate.clone().lerp(basaltLit,.46);
      panel(data,near[i],near[j],far[j],far[i],col.multiplyScalar(.76+.25*rng()));
    }
  }
  return bedrock(surface(data,'Basaltbögen'),rockMap);
}

function moltenChannel(course,clock,lavaMap) {
  const pos=[],uv=[],intensity=[],basin=[];
  function vert(p){pos.push(p.x,p.y,p.z);uv.push(p.u,p.v);intensity.push(p.heat);basin.push(p.lake);}
  function strip(a,b){for(let j=0;j<a.length-1;j++){
    for(const p of [a[j],a[j+1],b[j],a[j+1],b[j+1],b[j]])vert(p);
  }}
  function molten(x,y,d,u,v,heat,lake=0){return {x,y,z:-d,u,v,heat,lake};}
  let last;
  for(let d=-210;d<=course.length+475;d+=4){
    const center=course.riverCenter(d),half=course.lavaHalfWidth(d),y=course.riverHeight(d)+.23;
    const lake=smooth(d,1990,2310);
    const row=[-1,-.94,-.69,-.34,0,.29,.62,.93,1].map(k=>{
      const x=center+half*k;
      const heat=(1-.72*Math.pow(Math.abs(k),5))*(1-.31*lake);
      return molten(x,y,d,x-center,d,heat,lake);
    });
    if(last)strip(last,row);
    last=row;
  }

  // Hot tributaries pour from the cliff benches into the central channel.
  for(const [entry,sign,reach,breadth] of [[540,1,110,11],[1435,-1,108,7],[2030,1,150,15]]){
    let prev;
    const across=[-1,-.81,-.40,0,.47,.79,1];
    for(let i=0;i<=60;i++){
      const t=i/60, d=entry+57*t+9*Math.sin(t*4.4);
      const x=course.riverCenter(d)+sign*(course.lavaHalfWidth(d)-1.2 + reach*(1-t));
      const width=breadth*(.64+.36*Math.cos(t*TAU*1.25)+.38*t);
      const row=across.map(k=>{
        const sampleD=d+k*width;
        const h=course.terrainHeight(x,sampleD)+.55;
        return molten(x,Math.max(h,course.riverHeight(sampleD)+.29),sampleD,k*breadth*1.6,t*reach,
          .35+.65*(1-Math.pow(Math.abs(k),3)));
      });
      if(prev)strip(prev,row);
      prev=row;
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('flowUV',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('heat',new THREE.Float32BufferAttribute(intensity,1));
  geo.setAttribute('basin',new THREE.Float32BufferAttribute(basin,1));
  geo.computeBoundingSphere();
  const mat=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,fog:true,
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),time:clock,plates:{value:lavaMap}},
    vertexShader:`attribute vec2 flowUV;attribute float heat,basin;
      varying vec2 flow;varying float temp,lake;
      #include <fog_pars_vertex>
      void main(){flow=flowUV;temp=heat;lake=basin;vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`uniform float time;uniform sampler2D plates;varying vec2 flow;varying float temp,lake;
      #include <fog_pars_fragment>
      void main(){
        vec2 p=vec2(flow.x*mix(.022,.007,lake),flow.y*.014-max(0.,flow.y-2000.)*.008*lake);
        float t=mod(time,4096.);
        vec2 advect=vec2(0.,t*.0052);
        vec2 broad=texture2D(plates,p*.29-advect*.23).gb-.5;
        vec2 uv=p+vec2(broad.x*.21,broad.y*.32)-advect;
        vec3 plate=texture2D(plates,uv).rgb;
        vec2 ripples=texture2D(plates,uv*2.9+vec2(.28,.14)-advect*.42).gb;
        float core=smoothstep(.18,.95,temp);
        float motion=.5+.5*sin(flow.y*.082+3.1*broad.x+t*.23);
        float heat=clamp(.39*plate.b+.25*broad.x+.39*core+.16*motion,0.,1.);
        float edge=plate.r;
        float pool=smoothstep(.41,.61,.43*plate.b+.34*(broad.x+.5)+.23*motion)*core;
        float opening=1.-smoothstep(.13+.28*heat+.16*pool,.32+.40*heat+.22*pool,edge);
        float folds=plate.g*.60+ripples.x*.40;
        vec3 cold=mix(vec3(.032,.024,.029),vec3(.13,.071,.055),folds);
        cold*=.57+.95*plate.b;
        float seam=1.-smoothstep(.047,.21,edge);
        vec3 hot=mix(vec3(.75,.038,.003),vec3(1.,.46,.048),.14*heat+seam*.75);
        cold+=vec3(.11,.009,.002)*pool;
        vec3 col=mix(cold,hot,opening*(.46+.54*core));
        col+=vec3(.42,.37,.105)*seam*core*(.31+.69*folds);
        col+=vec3(.22,.020,.002)*pow(1.-abs(2.*folds-1.),8.)*opening*(1.-seam);
        float distant=smoothstep(.025,.21,max(fwidth(p.x),fwidth(p.y)));
        col=mix(col,mix(vec3(.13,.031,.019),vec3(.38,.067,.018),core),distant*.86);
        gl_FragColor=vec4(col,1.);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`
  });
  // Standard material texture ownership lets createWorld release this shared map.
  mat.map=lavaMap;
  const mesh=new THREE.Mesh(geo,mat);mesh.name='Lavaströme und geschmolzener See';return mesh;
}

function volcanoRange(course,rng,rockMap) {
  const rocks=batch();
  const length=course.length, baseY=course.riverHeight(length);
  const center=course.riverCenter(length);
  const summit=v(center+330,baseY+1010,-(length+1430));
  const red=tone('#ff5927'),hot=tone('#ffc05e'),blue=tone('#535360'),lit=tone('#a7897d');
  function cone(cx,d,base,relief,rx,rz,active){
    const segments=active?100:56, layers=active?19:12;
    const tilt=active?.035:(rng()-.5)*.34, yaw=rng()*TAU;
    const shear=active?.017:(rng()-.5)*.18;
    const offset=Array.from({length:segments},()=>rng());
    const radial=Array.from({length:segments},(_,i)=>{
      const a=i*TAU/segments+yaw;
      return .93+.17*Math.cos(3*a)+.08*Math.sin(7*a)+.045*Math.sin(13*a)+.06*offset[i];
    });
    const rows=[];
    for(let k=0;k<=layers;k++){
      const t=k/layers;
      const row=[];
      for(let j=0;j<segments;j++){
        const a=j*TAU/segments+.024*Math.sin(4*j*TAU/segments+2*t)*Math.sin(t*Math.PI);
        const flatten=active?.095:.18;
        const r=flatten+(1-flatten)*Math.pow(1-t,active?1.12:.82);
        const fold=Math.sin(13*a+yaw+2.2*t)*.066+.057*Math.cos(8*a-t*3.8);
        const ridge=radial[j]*(1+fold*Math.sin(Math.PI*t));
        const notch=active?.014*(offset[j]-.5):.046*Math.sin(3*a+yaw)+.022*Math.cos(8*a)+.017*(offset[j]-.5);
        const drainage=Math.pow(.5+.5*Math.cos(12*a+2*Math.sin(3*a+yaw)+2*t),4);
        const ledge=(.030*Math.sin(13*t+2.2*Math.sin(3*a+yaw))-.071*drainage)*Math.sin(Math.PI*t);
        const y=base+relief*(t+ledge+notch*t*t);
        row.push(v(cx+rx*(Math.cos(a)*r*ridge+tilt*t),y,-d+rz*(Math.sin(a)*r*ridge+shear*t)));
      }
      rows.push(row);
    }
    const shades=rows.map((row,k)=>row.map((point,j)=>{
      const a=j*TAU/segments, t=k/layers;
      const cross=edge.subVectors(row[(j+1)%segments],row[(j+segments-1)%segments]);
      normal.subVectors(rows[Math.min(layers,k+1)][j],rows[Math.max(0,k-1)][j]).cross(cross).normalize();
      if(normal.y<0)normal.negate();
      const sun=Math.max(0,normal.dot(lighting));
      const drainage=Math.pow(.5+.5*Math.cos(12*a+2*Math.sin(3*a+yaw)+2*t),3);
      const shadow=1-.32*drainage*Math.sin(Math.PI*t);
      const col=blue.clone().lerp(lit,.12+.70*sun);
      col.multiplyScalar(shadow*(.88+.11*offset[j]+.07*t));
      col.lerp(ash,.16*drainage*(1-t));
      if(active)col.lerp(clinker,.42*smooth(t,.79,1));
      return col;
    }));
    for(let k=1;k<=layers;k++)for(let j=0;j<segments;j++){
      const b=(j+1)%segments;
      for(const [row,col] of [[k-1,j],[k-1,b],[k,b],[k-1,j],[k,b],[k,j]]){
        const point=rows[row][col], shade=shades[row][col];
        rocks.positions.push(point.x,point.y,point.z);rocks.colors.push(shade.r,shade.g,shade.b);
      }
    }
    const rim=rows[layers], pit=v(cx,base+relief-29,-d);
    for(let j=0;j<segments;j++)triangle(rocks,rim[j],rim[(j+1)%segments],pit,active?red:ash);
    if(!active)return;
    const pointOnRow=(row,angular)=>{
      const j=Math.floor(angular);
      return rows[row][(j+segments)%segments].clone().lerp(rows[row][(j+1+segments)%segments],angular-j);
    };
    for(const [az,count,w] of [[.28,14,.26],[.18,8,.14],[.364,10,.23]]){
      let last;
      for(let i=0;i<=count;i++){
        const a=az*segments+Math.sin(i*.73+az*21)*.95;
        const width=(.18+i*.048)*w;
        const edgeA=pointOnRow(layers-i,a-width),edgeB=pointOnRow(layers-i,a+width);
        edgeA.y+=2.1;edgeB.y+=2.1;
        if(last)panel(rocks,last[0],last[1],edgeB,edgeA,i<3?hot:red);
        last=[edgeA,edgeB];
      }
    }
  }
  cone(summit.x,-summit.z,baseY-130,1140,860,810,true);
  for(const [off,z,relief,rx,rz] of [
    [-1030,710,805,660,600],[1280,980,880,740,710],[-1220,1810,940,780,620],
    [1120,2440,715,620,590],[-840,3090,780,665,585],[-410,3800,665,570,560],
    [1040,3840,740,630,540],[-1160,4200,920,890,760],
  ]){
    const d=z*length/2700;
    const base=(d<length?course.riverHeight(d):baseY)-140;
    cone(center+off,d,base,relief,rx,rz,false);
  }
  return {mountains:bedrock(surface(rocks,'Schichtvulkan und Kalderarand'),rockMap),summit};
}

function eruptionPlume(summit,clock) {
  // One soft distant ash column, rooted in the summit vent and drifting downwind.
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{time:clock},
    vertexShader:`varying vec2 q;
      void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(91.3,23.7)))*41836.27);}
      float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
      void main(){
        float y=q.y, center=.26+.38*y*y+.055*sin(y*8.7);
        float p=(q.x-center)/(.025+.235*sqrt(y));float t=mod(time*.026,150.);
        vec2 n=vec2(q.x*10.,y*7.-t);
        float eddies=.57*noise(n)+.30*noise(n*2.1+4.)+.13*noise(n*4.4+2.);
        float shape=1.-smoothstep(.36,1.13,abs(p)+.68*(.55-eddies));
        float fade=smoothstep(0.,.035,y)*(1.-smoothstep(.74,1.,y));
        float alpha=shape*fade*(.49+.35*eddies);
        vec3 col=mix(vec3(.93,.35,.12),vec3(.36,.29,.36),smoothstep(.0,.30,y));
        col=mix(col,vec3(.68,.51,.53),eddies*.56);
        gl_FragColor=vec4(pow(col,vec3(2.2)),alpha);
        #include <colorspace_fragment>
      }`
  });
  const plume=new THREE.Mesh(new THREE.PlaneGeometry(1150,750),mat);
  plume.position.set(summit.x+(.50-.26)*1150,summit.y+365,summit.z-10);
  plume.name='Aschesäule am Vulkan';plume.renderOrder=1;return plume;
}

function fountains(vents,rng,clock) {
  const positions=[], velocities=[], lives=[], offsets=[], sizes=[], corners=[];
  const quad=[[-1,0],[1,0],[-1,1],[-1,1],[1,0],[1,1]];
  for(const {point,scale,count} of vents)for(let i=0;i<count;i++){
    const angle=rng()*TAU, lateral=(1+rng()*4.8)*scale, speed=(15+rng()*18)*scale;
    const duration=1.7+rng()*1.95, start=rng(), size=(.11+rng()*.31)*scale;
    const at=point.clone().add(v((rng()-.5)*scale*2,0,(rng()-.5)*scale*2));
    for(const [x,y] of quad){
      positions.push(at.x,at.y,at.z);velocities.push(Math.cos(angle)*lateral,speed,Math.sin(angle)*lateral);
      lives.push(duration);offsets.push(start);sizes.push(size);corners.push(x,y);
    }
  }
  const g=new THREE.BufferGeometry();
  for(const [key,values,dim] of [['position',positions,3],['eject',velocities,3],['life',lives,1],['phase',offsets,1],['radius',sizes,1],['corner',corners,2]]){
    g.setAttribute(key,new THREE.Float32BufferAttribute(values,dim));
  }
  const m=new THREE.ShaderMaterial({
    uniforms:{time:clock},side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`attribute vec3 eject;attribute float life,phase,radius;attribute vec2 corner;uniform float time;
      varying float intensity;varying vec2 shape;
      void main(){
        float age=fract(time/life+phase), s=age*life;
        vec3 p=position+eject*s; p.y-=eject.y*s*age;
        vec3 velocity=eject; velocity.y*=1.-2.*age;
        p-=velocity*corner.y*.061;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        vec2 axis=(mat3(modelViewMatrix)*velocity).xy;
        vec2 normal=normalize(vec2(-axis.y,axis.x)+.0001);
        eye.xy+=normal*corner.x*radius*(1.-.49*corner.y);
        gl_Position=projectionMatrix*eye;shape=corner;
        intensity=(1.-smoothstep(.63,1.,age))*(.72+.28*sin(phase*17.));
      }`,
    fragmentShader:`varying float intensity;varying vec2 shape;
      void main(){float front=1.-shape.y;
        vec3 c=mix(vec3(1.,.12,.015),vec3(1.,.74,.20),front*intensity);
        gl_FragColor=vec4(c,intensity*(.45+.55*front)*(1.-.76*abs(shape.x)));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.Mesh(g,m);mesh.name='Glutfontänen';mesh.frustumCulled=false;mesh.renderOrder=2;return mesh;
}

export function createVolcanoScenery(scene,course) {
  const root=new THREE.Group(), clock={value:0}, rng=randomSource(751902);
  root.name='Feuerschlund';
  const sky=createCourseSky(scene,'feuerschlund');
  const rockMap=materialMap('basalt-relief.webp'), lavaMap=materialMap('lava-plates.webp');
  const {mountains,summit}=volcanoRange(course,rng,rockMap);
  const vents=[{point:summit.clone().add(v(0,-6,31)),scale:7.4,count:95}];
  for(const [d,k,scale] of [[2320,-.65,1.02],[2510,.74,1.36],[2840,-.39,1.80]]){
    vents.push({point:v(course.riverCenter(d)+k*course.lavaHalfWidth(d),course.riverHeight(d)+.36,-d),scale,count:40});
  }
  root.add(sky,mountains,canyon(course,rng,rockMap),moltenChannel(course,clock,lavaMap),
    stoneBridges(course,rng,rockMap),eruptionPlume(summit,clock),fountains(vents,rng,clock));
  return {root,update(f,time){
    if (Number.isFinite(time)) clock.value=time;
    sky.position.set(f.x,f.y,-f.d);
  }};
}
