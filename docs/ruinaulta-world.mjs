import * as THREE from './vendor/three.module.js';
import {detailPhotoBounds,photoBounds} from './geodata/ruinaulta-dem.mjs';
import {rhineBridge} from './geodata/ruinaulta-bridge.mjs';
import {createCourseSky,setCourseLight} from './course-sky.mjs';
import {addRhineTerrain} from './ruinaulta-grid.mjs';

const names=['ruinaulta.webp','ruinaulta-detail.webp','ruinaulta-cover.png','felsprofil.webp','waldkronen.webp','ruinaulta-gravel.webp','ruinaulta-conn-rock.png','ruinaulta-shore.png'];
let decoded,ready;
export async function prepareRuinaultaScenery(){
  if(!ready)ready=Promise.all(names.map(async(name,i)=>{
    const im=new Image();im.decoding='async';im.src=new URL('./geodata/'+name,import.meta.url).href;
    try{await im.decode();if(!im.naturalWidth)throw Error('Leeres Bild: '+name);return im;}
    catch(e){if(i<3)throw e;return null;}
  })).then(images=>{decoded=images;}).catch(e=>{ready=undefined;throw e;});
  await ready;
}
function mapFor(image,photo=false,repeat=false){
  const t=new THREE.Texture(image);if(photo)t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=4;if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.needsUpdate=true;return t;
}

const connAirShader=`
  uniform float connLight;
  uniform vec3 rhineHorizon;
  vec3 rhineAir(vec3 color, float height, float range){
    float distanceFade=smoothstep(170.,1170.,range);
    float valley=1.-smoothstep(680.,970.,height);
    vec3 haze=rhineHorizon*vec3(.76,.87,1.);
    return mix(color,haze,connLight*distanceFade*(.30+.11*valley));
  }
`;

function riverMaterial(clock,lighting){
  const [w,s,e,n]=photoBounds,[dw,ds,de,dn]=detailPhotoBounds;
  const main=mapFor(decoded[0],true),detail=mapFor(decoded[1],true),mask=mapFor(decoded[2]);
  const stone=decoded[3]?mapFor(decoded[3],false,true):null;
  const gravel=decoded[5]?mapFor(decoded[5],false,true):null;
  const connRock=decoded[6]?mapFor(decoded[6],false,true):null;
  const shore=decoded[7]?mapFor(decoded[7]):null;
  const material=new THREE.MeshBasicMaterial({map:main});
  const axis=new THREE.Vector2(rhineBridge.east[0]-rhineBridge.west[0],rhineBridge.east[1]-rhineBridge.west[1]);
  material.addEventListener('dispose',()=>{detail.dispose();mask.dispose();stone?.dispose();gravel?.dispose();connRock?.dispose();shore?.dispose();});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,lighting,{
      riverPhoto:{value:detail},landCover:{value:mask},stoneMap:{value:stone||detail},gravelMap:{value:gravel||detail},
      connRockMap:{value:connRock||detail},connRockOn:{value:connRock?1:0},
      shoreMap:{value:shore||mask},shoreOn:{value:shore?1:0},
      reliefOn:{value:stone?1:0},gravelOn:{value:gravel?1:0},flowTime:clock,
      regionSpan:{value:new THREE.Vector2(e-w,n-s)},detailSpan:{value:new THREE.Vector2(de-dw,dn-ds)},
      nearUV:{value:new THREE.Vector4((w-dw)/(de-dw),(s-ds)/(dn-ds),(e-w)/(de-dw),(n-s)/(dn-ds))},
      bridgeUV:{value:new THREE.Vector2((rhineBridge.west[0]-w)/(e-w),(rhineBridge.west[1]-s)/(n-s))},
      bridgeLength:{value:axis.length()},bridgeAxis:{value:axis.normalize()}
    });
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      attribute vec4 rhineProfile;
      varying vec3 vRiverPosition,vStoneNormal;
      varying vec2 vCurrent;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vRiverPosition=position;
      vStoneNormal=vec3(rhineProfile.y*2.-1.,rhineProfile.x,rhineProfile.z*2.-1.);
      float angle=rhineProfile.w*6.2831853-3.14159265;
      vCurrent=vec2(cos(angle),sin(angle));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',`
      #include <map_pars_fragment>
      varying vec3 vRiverPosition,vStoneNormal;
      varying vec2 vCurrent;
      uniform sampler2D riverPhoto,landCover,stoneMap,gravelMap,connRockMap,shoreMap;
      uniform vec4 nearUV;
      uniform vec2 regionSpan,detailSpan,bridgeUV,bridgeAxis;
      uniform float flowTime,reliefOn,gravelOn,bridgeLength,connRockOn,shoreOn;
      uniform vec3 rhineSun;
      ${connAirShader}
    `).replace('#include <map_fragment>',`
      vec2 q=vMapUv, metric=(q-bridgeUV)*regionSpan;
      vec2 normalToBridge=vec2(-bridgeAxis.y,bridgeAxis.x);
      float along=dot(metric,bridgeAxis),across=dot(metric,normalToBridge);
      // Replace only the photographic deck footprint below the measured
      // 3D span. The natural cast shadow lies on the northern side.
      float deck=smoothstep(3.,8.,along)*(1.-smoothstep(bridgeLength-8.,bridgeLength-3.,along))*
        (1.-smoothstep(2.6,4.5,abs(across)));
      vec3 photo=texture2D(map,q).rgb,cover=vec3(0.);
      vec2 p=q*nearUV.zw+nearUV.xy;
      vec2 edge=min(p,1.-p)*detailSpan;
      float rim=min(edge.x,edge.y);
      if(rim>0.){
        photo=mix(photo,texture2D(riverPhoto,p).rgb,smoothstep(0.,21.,rim));
        cover=texture2D(landCover,p).rgb;
        if(deck>.001){
          vec2 bankSample=p-normalToBridge*9.5/detailSpan;
          photo=mix(photo,texture2D(riverPhoto,bankSample).rgb,deck);
          cover=mix(cover,texture2D(landCover,bankSample).rgb,deck);
        }
      }
      float lum=dot(photo,vec3(.2126,.7152,.0722));
      float dist=distance(cameraPosition,vRiverPosition);
      vec3 norm=normalize(vStoneNormal);
      float up=norm.y;
      float daylight=clamp(.56-.38*norm.x+.27*norm.z+.23*up,0.,1.);
      // The light Flims rockfall deposits have gullies and fractured faces.
      // Lateral projection restores detail where aerial pixels run down a wall.
      float stone=reliefOn*(1.-smoothstep(.50,.89,up))*(1.-.90*cover.g)*(1.-smoothstep(680.,1450.,dist));
      float water=cover.r*smoothstep(.63,.92,up);
      float gravel=cover.b*smoothstep(.74,.96,up);
      vec3 rockPoint=vRiverPosition;
      float bendDepth=-rockPoint.z;
      float connShore=shoreOn*smoothstep(280.,367.,bendDepth)*(1.-smoothstep(640.,750.,bendDepth))*
        smoothstep(-420.,-305.,rockPoint.x)*(1.-smoothstep(105.,205.,rockPoint.x))*
        (1.-smoothstep(175.,365.,dist))*smoothstep(0.,21.,rim)*smoothstep(.025,.28,max(water,gravel));
      vec2 shoreDx=dFdx(p),shoreDy=dFdy(p);
      float shoreMetres=0.;
      if(connShore>.001){
        shoreMetres=48.*(textureGrad(shoreMap,p,shoreDx,shoreDy).r-.5);
      }
      float conn=connRockOn*smoothstep(278.,370.,bendDepth)*(1.-smoothstep(626.,727.,bendDepth))*
        smoothstep(-532.,-454.,rockPoint.x)*(1.-smoothstep(-163.,-108.,rockPoint.x))*
        (1.-smoothstep(115.,270.,dist))*(1.-max(water,gravel));
      // Both lateral projections stay anchored to the terrain, including across tile LODs.
      vec2 rockA=vec2(rockPoint.x+.14*rockPoint.z,rockPoint.y+.042*rockPoint.z)/20.;
      vec2 rockB=vec2(rockPoint.z-.16*rockPoint.x,rockPoint.y-.037*rockPoint.x)/20.+vec2(.37,.59);
      vec2 rockAx=dFdx(rockA),rockAy=dFdy(rockA),rockBx=dFdx(rockB),rockBy=dFdy(rockB);
      if(stone>.006){
        vec2 xy=vRiverPosition.xz;float y=vRiverPosition.y;
        float face=abs(norm.x)/(abs(norm.x)+abs(norm.z)+.001);
        float shelf=y+.07*xy.x-.09*xy.y+2.6*sin(.019*xy.x+.022*xy.y);
        vec2 a=vec2(xy.x,shelf),b=vec2(xy.y,shelf);
        float macro=mix(texture2D(stoneMap,a*vec2(.016,.012)).r,texture2D(stoneMap,b*vec2(.015,.014)+.37).r,face);
        float grain=mix(texture2D(stoneMap,a*vec2(.072,.058)+.17).r,texture2D(stoneMap,b*vec2(.067,.061)+.61).r,face);
        float relief=clamp(1.+(macro-.49)*1.5+(grain-.49)*1.17,.47,1.57);
        vec3 tint=mix(vec3(.88,.93,.98),vec3(1.09,1.035,.91),macro);
        vec3 surface=tint*(.035+.81*lum+.10*sqrt(lum))*(.76+.32*daylight)*relief;
        if(conn>.006){
          vec2 fragments=mix(textureGrad(connRockMap,rockA,rockAx,rockAy).rg,
                             textureGrad(connRockMap,rockB,rockBx,rockBy).rg,face);
          vec3 limestone=mix(vec3(.84,.91,.97),vec3(1.12,1.045,.93),fragments.g);
          float brokenRelief=clamp(1.+2.25*(fragments.r-.50),.50,1.52);
          surface*=mix(vec3(1.),limestone*brokenRelief,conn*.89);
        }
        photo=mix(photo,surface,stone*.89);
      }
      gravel*=gravelOn*(1.-smoothstep(35.,115.,dist));
      if(gravel>.012){
        float bed=texture2D(gravelMap,vRiverPosition.xz*.59).r;
        float coarse=texture2D(gravelMap,vRiverPosition.xz*.089+vec2(.13,.71)).r;
        float grit=clamp(1.+2.9*(bed-.48)+1.1*(coarse-.48),.60,1.34);
        photo*=mix(1.,grit,gravel);
        if(connShore>.001){
          // A short, uneven wet strip separates the pale shingle from the flow.
          float landMetres=max(0.,-shoreMetres);
          float wet=1.-smoothstep(.40,3.75,landMetres+.9*(coarse-.5));
          vec3 shingle=mix(vec3(.47,.442,.404),vec3(.224,.218,.199),wet)*grit;
          float bank=(1.-smoothstep(17.,23.,landMetres))*(1.-smoothstep(.24,.72,water));
          photo=mix(photo,shingle,.76*connShore*gravel*bank);
        }
      }
      if(water>.012){
        // Shallow suspended sediment keeps the Rhine close to its photographed
        // milky green. Rapids retain the luminance and position of the aerial image.
        float lit=clamp(sqrt(lum),.06,1.);
        vec3 silt=mix(vec3(.025,.077,.080),vec3(.24,.38,.36),lit);
        vec3 currentColor=mix(photo,silt,.62);
        currentColor=mix(currentColor,photo,smoothstep(.35,.69,lum)*.78);
        if(connShore>.001){
          // Shore distance gives a shallow-water colour cue without changing the river surface.
          float shallows=1.-smoothstep(.50,10.0,shoreMetres);
          vec3 riverTone=mix(vec3(.044,.127,.151),vec3(.105,.229,.224),shallows);
          float whitewater=smoothstep(.23,.52,lum);
          vec3 sediment=mix(riverTone,currentColor,.22+.60*whitewater);
          currentColor=mix(currentColor,sediment,.88*connShore);
        }
        if(dist<220.&&reliefOn>.5){
          vec2 dir=normalize(vCurrent+vec2(.0001,0.)),xy=vRiverPosition.xz;
          // Advect a world-locked ripple field. A crossfade between two phase
          // offsets avoids a jump at wrap and keeps adjacent flow cells continuous.
          float p0=fract(flowTime*.16),p1=fract(p0+.5),blend=abs(2.*p0-1.);
          vec2 base=xy*.085+vec2(.13,.67);
          float swell=mix(texture2D(stoneMap,base-dir*p0*.74).r,
                          texture2D(stoneMap,base-dir*p1*.74).r,blend);
          float w1=sin(dot(xy,vec2(.91,1.49))+swell*4.-flowTime*1.9);
          float w2=sin(dot(xy,vec2(1.13,-.86))+swell*3.1-flowTime*1.32);
          vec3 ripple=normalize(vec3(.062*w1+.037*w2,1.,.095*w2-.044*w1));
          vec3 view=normalize(cameraPosition-vRiverPosition);
          float sky=pow(1.-max(0.,dot(view,ripple)),4.);
          float fade=1.-smoothstep(68.,220.,dist);
          float glint=pow(max(0.,dot(reflect(-view,ripple),normalize(vec3(-.58,.65,-.50)))),28.);
          currentColor+=fade*(vec3(.032,.045,.052)*sky+vec3(.014,.018,.018)*(w1*.42+w2*.23)+vec3(.27,.26,.22)*glint);
        }
        float waterBlend=mix(water*.91,smoothstep(.045,.89,water)*.97,connShore);
        photo=mix(photo,currentColor,waterBlend);
      }
      if(connLight>.001){
        float sunlit=smoothstep(-.40,.76,dot(norm,rhineSun));
        vec3 tint=mix(vec3(.69,.79,.91),vec3(1.12,1.055,.95),sunlit);
        float landLight=connLight*(1.-.91*water);
        float bounce=(1.-smoothstep(.018,.19,lum))*(1.-.64*sunlit);
        photo*=mix(vec3(1.),tint,landLight*.66);
        photo+=vec3(.025,.034,.042)*landLight*bounce;
        photo=rhineAir(photo,vRiverPosition.y,dist);
      }
      diffuseColor.rgb*=photo;
    `);
  };
  material.customProgramCacheKey=()=>'ruinaulta-ortho-rhine-v4';
  return material;
}

function trees(root,course,lighting){
  if(!decoded[4])return;
  const [w,s,e,n]=detailPhotoBounds,canvas=document.createElement('canvas');
  canvas.width=Math.ceil((e-w)/6);canvas.height=Math.ceil((n-s)/6);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(decoded[2],0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  ctx.drawImage(decoded[1],0,0,canvas.width,canvas.height);
  const aerial=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  let seed=18873;
  const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const plots=new Map();
  const gates=course.gates.flatMap(g=>[g,...(g.alternates||[])]);
  for(let N=s;N<n-15;N+=15)for(let E=w;E<e-15;E+=15){
    const east=E+14*rand(),north=N+14*rand();
    const idx=4*(Math.floor((n-north)/(n-s)*canvas.height)*canvas.width+Math.floor((east-w)/(e-w)*canvas.width));
    if(pixels[idx+1]<214||pixels[idx]>30||pixels[idx+2]>30)continue;
    // Keep crowns shoreward of the mapped bank, even where a woodland
    // polygon reaches the water line.
    if([-4,4,-4*canvas.width,4*canvas.width].some(delta=>pixels[idx+delta]>90))continue;
    const {x,d}=course.geo.toLocal(east,north);
    if(d<-210||d>course.length+240||Math.abs(x-course.routeCenter(d))>520)continue;
    const y=course.terrainHeight(x,d), grade=Math.hypot(course.terrainHeight(x-3,d)-course.terrainHeight(x+3,d),course.terrainHeight(x,d+3)-course.terrainHeight(x,d-3))/6;
    if(grade>1.17)continue;
    const height=(8+rand()*10)*(1-.19*grade);
    if(d>=-30&&d<=course.length+110&&y+height>course.routeAltitude(d)-8){
      const lr=course.lineChoices(d);
      const ahead=course.lineChoices(d+3),behind=course.lineChoices(d-3);
      const inside=(value,slope)=>Math.abs(x-value)<32*Math.hypot(1,slope);
      if(inside(lr.inner,(ahead.inner-behind.inner)/6)||inside(lr.outer,(ahead.outer-behind.outer)/6)||
         inside(course.routeCenter(d),(course.routeCenter(d+3)-course.routeCenter(d-3))/6))continue;
    }
    if(gates.some(g=>Math.hypot(x-g.x,d-g.d)<g.radius+12&&y+height>g.y-g.radius-4))continue;
    const group=Math.floor((north-s)/400)*32+Math.floor((east-w)/560)*2+(rand()>.72?1:0);
    if(!plots.has(group))plots.set(group,[]);
    plots.get(group).push({x,d,y,height,yaw:rand()*Math.PI,k:.66+rand()*.33,shade:(.23+.92*aerial[idx+1]/255)*(.80+rand()*.35)});
  }
  function crown(variant){
    const xyz=[],uv=[],idx=[];
    for(let i=0;i<2;i++){
      const a=i*Math.PI/2,x=.49*Math.cos(a),z=.49*Math.sin(a),start=i*4,u=variant*.5;
      xyz.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);uv.push(u,0,u+.5,0,u+.5,1,u,1);
      idx.push(start,start+1,start+2,start,start+2,start+3);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
  }
  if(!plots.size)return;
  const mat=new THREE.MeshBasicMaterial({map:mapFor(decoded[4],true),alphaTest:.46,alphaToCoverage:true,side:THREE.DoubleSide});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,lighting);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      varying vec3 vRhineCrown;
    `).replace('#include <project_vertex>',`
      #include <project_vertex>
      vRhineCrown=(modelMatrix*(instanceMatrix*vec4(transformed,1.))).xyz;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      varying vec3 vRhineCrown;
      ${connAirShader}
    `).replace('#include <opaque_fragment>',`
      if(connLight>.001){
        outgoingLight+=connLight*vec3(.004,.006,.007);
        outgoingLight=rhineAir(outgoingLight,vRhineCrown.y,distance(cameraPosition,vRhineCrown));
      }
      #include <opaque_fragment>
    `);
  };
  const model=[crown(0),crown(1)],tr=new THREE.Object3D(),color=new THREE.Color();
  for(const [key,rows] of plots){
    const stand=new THREE.InstancedMesh(model[key%2],mat,rows.length);
    stand.name='Ruinaulta · Kronen auf kartiertem Wald';
    rows.forEach((a,i)=>{
      tr.position.set(a.x,a.y-.20,-a.d);tr.rotation.y=a.yaw;tr.scale.set(a.height*a.k,a.height,a.height*a.k);
      tr.updateMatrix();stand.setMatrixAt(i,tr.matrix);
      color.setRGB(a.shade*.91,a.shade,a.shade*.80);stand.setColorAt(i,color);
    });
    stand.computeBoundingSphere();root.add(stand);
  }
}

function addBridge(root,course){
  const bridge=rhineBridge;
  const a=course.geo.toLocal(...bridge.west),b=course.geo.toLocal(...bridge.east);
  const direction=new THREE.Vector3(b.x-a.x,0,a.d-b.d),length=direction.length();
  direction.normalize();
  const side=new THREE.Vector3(-direction.z,0,direction.x);
  const lower=bridge.lowerOffset, upper=bridge.visibleTopOffset, half=bridge.trussWidth/2;
  const start=(length-bridge.trussSpan)*.5,end=length-start,parts=[];
  function point(s,h,t){
    return new THREE.Vector3(a.x+direction.x*s+side.x*t,
      THREE.MathUtils.lerp(bridge.deckWest,bridge.deckEast,s/length)+h,-a.d+direction.z*s+side.z*t);
  }
  function beam(s,h,t,se,he,te,thickness,depth,paint){
    parts.push({a:point(s,h,t),b:point(se,he,te),thickness,depth,paint});
  }
  // Rail and pedestrian deck, with steel through-truss above track level.
  // Ten bays reproduce the legible rhythm seen in the orthophoto; the rivets
  // and exact historic joint details are outside the simulation scale.
  beam(0,-.40,0,length,-.40,0,bridge.width,.80,'#777572');
  for(const offset of [-.50,.50])beam(0,.08,offset,length,.08,offset,.07,.15,'#646968');
  for(let s=.3;s<length;s+=.76)beam(s,.005,-1.03,s,.005,1.03,.16,.09,'#5e5146');
  for(const sign of [-1,1]){
    const u=half*sign;
    beam(start,upper,u,end,upper,u,.24,.26,'#68736d');
    beam(start,lower,u,end,lower,u,.30,.24,'#4c5854');
    for(let j=0;j<=10;j++){
      const x=THREE.MathUtils.lerp(start,end,j/10);
      beam(x,lower,u,x,upper,u,.16,.18,'#626e69');
      if(j===10)continue;
      const next=x+bridge.trussSpan/10;
      beam(x,j%2?upper:lower,u,next,j%2?lower:upper,u,.18,.17,'#63716b');
      if(j===0||j===9)beam(x,j%2?lower:upper,u,next,j%2?upper:lower,u,.12,.13,'#707d72');
    }
  }
  for(let j=0;j<=10;j++){
    const x=THREE.MathUtils.lerp(start,end,j/10);
    beam(x,upper,-half,x,upper,half,.15,.13,'#65716c');
    if(j<10)beam(x,upper,-half,x+bridge.trussSpan/10,upper,half,.105,.095,'#707e73');
  }
  const material=new THREE.MeshBasicMaterial(),box=new THREE.BoxGeometry(1,1,1),mesh=new THREE.InstancedMesh(box,material,parts.length);
  const rotation=new THREE.Quaternion(),matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),scale=new THREE.Vector3(),delta=new THREE.Vector3(),tint=new THREE.Color();
  const u=new THREE.Vector3(),normal=new THREE.Vector3(),lateral=new THREE.Vector3(),basis=new THREE.Matrix4();
  parts.forEach((part,i)=>{
    delta.subVectors(part.b,part.a);const size=delta.length();u.copy(delta).normalize();
    // Keep the deck horizontal and all flanges upright, including diagonal bars.
    if(Math.abs(u.y)>.999)lateral.copy(side);else lateral.crossVectors(THREE.Object3D.DEFAULT_UP,u).normalize();
    normal.crossVectors(u,lateral).normalize();basis.makeBasis(lateral,normal,u);rotation.setFromRotationMatrix(basis);
    pos.addVectors(part.a,part.b).multiplyScalar(.5);scale.set(part.thickness,part.depth,size);
    matrix.compose(pos,rotation,scale);mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.set(part.paint));
  });
  mesh.computeBoundingSphere();mesh.name='Isla Bella · Fachwerk und Gleis';root.add(mesh);
}

export function createRuinaultaScenery(scene,course){
  if(!decoded)throw Error('Die Ruinaulta-Luftbilder wurden noch nicht geladen.');
  const root=new THREE.Group(),sky=createCourseSky(scene,'ruinaulta'),clock={value:0};
  root.add(sky);
  const lighting={
    connLight:{value:0},
    rhineHorizon:{value:scene.fog.color},
    rhineSun:{value:setCourseLight(new THREE.Vector3(),'ruinaulta')}
  };
  const terrain=addRhineTerrain(root,riverMaterial(clock,lighting),course);
  trees(root,course,lighting);addBridge(root,course);
  const {smoothstep}=THREE.MathUtils;
  return {root,update(f,time){
    terrain(f);
    sky.position.set(f.x,f.y,-f.d);
    clock.value=(time||0)%1024;
    lighting.connLight.value=smoothstep(f.d,164,274)*(1-smoothstep(f.d,671,825))*
      smoothstep(f.x,-535,-342)*(1-smoothstep(f.x,185,368));
  }};
}
