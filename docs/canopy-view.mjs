import * as THREE from './vendor/three.module.js';
import {pilotRigPoint,suspensionSwing} from './pilot.mjs';
import {setCourseLight} from './course-sky.mjs';

const {clamp,lerp,smoothstep}=THREE.MathUtils;
const cells=7;
const halfSpan=2.83;

// Coordinates are shared by cloth, load tapes, cascade attachments and slider.
// A lower lip behind the upper lip leaves each ram-air intake open to the front.
function foil(u,v,skin){
  const edge=Math.abs(u), arch=edge*edge;
  const cell=Math.abs(Math.sin((u+1)*cells*Math.PI/2));
  const belly=Math.sin(Math.PI*v), front=Math.sqrt(Math.max(0,1-v));
  const chord=2.31-.29*arch-.06*arch**3;
  const rib=.119*(1-v)**1.13+.195*belly*(1.25-.55*v);
  const bulge=(.105+.046*belly)*cell**.89*front;
  const t=(skin+1)*.5;
  const y=-.56*arch-.15*arch**3+.17*belly-.10*v
    +lerp(-.62*rib-.73*bulge,rib+.60*bulge,t)*(1-.17*arch);
  const x=halfSpan*(1.035*u-.035*u**3);
  const z=-1.44+.24*arch+.10*arch**3+chord*v+(1-t)*.094*(1-v)**8
    -.047*cell*(1-v)**4+.036*cell*v**4;
  return new THREE.Vector3(x,y,z);
}

// Packed, partially inflated and fully pressurised shapes. In the middle
// pose the centre cells have caught air; the end cells still hang below them.
function reef(point,u,v,skin,middle){
  const a=Math.abs(u), bays=Math.cos((u+1)*cells*Math.PI);
  if(middle){
    const end=smoothstep(a,.40,1);
    return new THREE.Vector3(point.x*(.92-.22*end),
      point.y*(.52-.18*end)-end*(.65+.23*v+.17*u)+.115*bays*end,
      point.z*(.83-.35*end)+end*.18+.05*bays*(1-v));
  }
  return new THREE.Vector3(point.x*(.36+.13*v)+.12*Math.sin(u*11+v*4),
    -.34*a+.15*Math.sin(u*16+v*3)*(.5+a)+skin*.05-.12*v,
    point.z*.13+Math.sin(u*19+v*10)*.10+.16*a);
}

const colour = hex => {
  const c=new THREE.Color(hex);
  return 'vec3('+[c.r,c.g,c.b].map(x=>x.toFixed(5)).join(',')+')';
};

function textile(sun){
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.canopySun={value:sun};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      attribute vec3 panelUV;
      varying vec3 vPanel;
      varying vec3 vClothNormal;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      {
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        vClothNormal=normalMatrix*objectNormal;
      }
      vPanel=panelUV;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      varying vec3 vPanel;
      varying vec3 vClothNormal;
      uniform vec3 canopySun;
      float thread(float t,float width){
        float aa=max(fwidth(t),.0001);
        return (1.-smoothstep(width,width+aa,abs(fract(t+.5)-.5)))*(1.-smoothstep(.18,.5,aa));
      }
    `).replace('#include <color_fragment>',`
      #include <color_fragment>
      if (abs(vPanel.z)>.5){
        float u=vPanel.x, a=abs(u), v=vPanel.y;
        float phase=(u+1.)*3.5, rib=abs(fract(phase+.5)-.5);
        float scallop=sin(3.141593*fract(phase));
        // The swept double stripe crosses cell boundaries continuously.
        float stripe=.79-.46*a+.08*a*a;
        float line=v-stripe, aa=max(.001,fwidth(line));
        vec3 paint=mix(${colour('#e65c34')},${colour('#ff9051')},.60*(1.-a));
        paint=mix(paint,${colour('#f0e8cd')},smoothstep(-.255-aa,-.255+aa,line));
        paint=mix(paint,${colour('#275762')},smoothstep(-.054-aa,-.054+aa,line));
        paint=mix(paint,${colour('#f6e5c4')},smoothstep(.026-aa,.026+aa,line));
        paint=mix(paint,${colour('#1d414b')},smoothstep(.100-aa,.100+aa,line));
        // Narrow contrasting ends and a sewn trailing hem frame the silhouette.
        paint=mix(paint,${colour('#214955')},smoothstep(.90,.905,a));
        paint=mix(paint,${colour('#cf7547')},smoothstep(.956,.962,v)*(1.-smoothstep(.974,.981,v))*.83);
        float tube=.68+.32*pow(max(scallop,0.),.52);
        float ribShade=.17*exp(-rib*21.);
        float top=step(0.,vPanel.z);
        // Broad underside panels stay readable against both dark cliffs and sky.
        float tailPatch=smoothstep(.78,.80,v)*(1.-smoothstep(.915,.925,v))*(1.-smoothstep(.72,.86,a));
        paint=mix(paint,${colour('#d7ad7c')},tailPatch*(1.-top)*.61);
        float binding=(1.-smoothstep(.009,.019,rib))*(1.-top)*smoothstep(.051,.073,v);
        paint=mix(paint,${colour('#d1a169')},binding*.54);
        float light=tube-ribShade+.065*v+.10*top+.052*(1.-a)+.045*u;
        // Soft diagonal creases emanate from the loaded lower rib seams.
        float fan=sin(39.*v+rib*31.+2.2*sin(v*9.+floor(phase)*.66));
        light+=.105*fan*exp(-rib*6.)*(1.-top*.57)*(1.-smoothstep(.75,1.,v));
        float tape=1.-smoothstep(.010,.023,rib);
        float stitch=thread(phase+.017,.0027)+thread(phase-.017,.0027);
        light*=1.-.16*tape-.13*stitch*(.3+.7*thread(v*124.,.23));
        float weave=max(thread(phase*92.,.035),thread(v*196.,.035));
        light*=1.-.055*weave;
        diffuseColor.rgb*=paint*light;
      }
      vec3 n=normalize(vClothNormal)*(gl_FrontFacing?1.0:-1.0);
      float sunFacing=dot(n,normalize(mat3(viewMatrix)*canopySun));
      float skyFill=inverseTransformDirection(n,viewMatrix).y*.5+.5;
      // Light passing through the nylon warms the shadowed underside. Cell
      // openings and reinforcement tapes receive only reflected light.
      float transmitted=step(vPanel.z,-.5)*max(-sunFacing,0.0)*.25;
      float diffuse=.61+.28*skyFill+.38*max(sunFacing,0.0);
      diffuseColor.rgb*=diffuse+transmitted*vec3(1.15,.92,.74);
    `);
  };
  material.customProgramCacheKey=()=> 'gratflug-ramair-panel-v4';
  return material;
}

function buildWing(sun){
  const points=[],colours=[],panel=[],bag=[],middle=[],indices=[];
  const positions=new Map(), tint=new THREE.Color();
  function vertex(u,v,skin,paint=null,depth=0){
    const key=[u,v,skin,paint,depth].join('/');
    if(positions.has(key))return positions.get(key);
    const p=foil(u,v,skin);
    p.z+=depth;
    const id=points.length/3;
    p.toArray(points,3*id);
    reef(p,u,v,skin,false).toArray(bag,3*id);
    reef(p,u,v,skin,true).toArray(middle,3*id);
    tint.set(paint||'#ffffff').toArray(colours,3*id);
    panel.push(u,v,paint===null?skin:0);
    positions.set(key,id);
    return id;
  }
  function quad(a,b,c,d){indices.push(a,b,d,b,c,d);}
  const chord=[0,.026,.074,.14,.23,.37,.54,.72,.86,.95,1];
  const strips=cells*8;
  for(let i=0;i<strips;i++){
    const u=-1+2*i/strips,next=-1+2*(i+1)/strips;
    for(const skin of [-1,1]){
      for(let j=0;j<chord.length-1;j++){
        const v=chord[j],v1=chord[j+1];
        const a=vertex(u,v,skin),b=vertex(next,v,skin);
        const c=vertex(next,v1,skin),d=vertex(u,v1,skin);
        if(skin===1)quad(a,d,c,b);
        else quad(a,b,c,d);
      }
    }
    // Recessed throat with lined upper/lower lips. The dark interior sits
    // behind an actual opening, separated by individual load-bearing ribs.
    const front=(x,s,z,paint)=>vertex(x,0,s,paint,z);
    quad(front(u,1,0,'#da884e'),front(next,1,0,'#da884e'),front(next,.90,.038,'#ce7249'),front(u,.90,.038,'#ce7249'));
    quad(front(u,.90,.038,'#ce7249'),front(next,.90,.038,'#ce7249'),front(next,.63,.283,'#743929'),front(u,.63,.283,'#743929'));
    quad(front(u,-1,0,'#c37851'),front(next,-1,0,'#c37851'),front(next,-.57,.244,'#5c4942'),front(u,-.57,.244,'#5c4942'));
    quad(front(u,.63,.283,'#332d31'),front(next,.63,.283,'#332d31'),front(next,-.57,.244,'#483831'),front(u,-.57,.244,'#483831'));
    quad(vertex(u,1,1,'#2c4246'),vertex(next,1,1,'#2c4246'),vertex(next,1,-1,'#25373e'),vertex(u,1,-1,'#25373e'));
  }
  for(let i=0;i<=cells;i++){
    const u=-1+2*i/cells,outer=i===0||i===cells;
    const stops=outer?chord:[0,.055,.15];
    for(let j=0;j<stops.length-1;j++){
      const v=stops[j],v1=stops[j+1], paint=outer?'#2b5460':'#8e583e';
      quad(vertex(u,v,1,paint),vertex(u,v1,1,paint),vertex(u,v1,-1,paint),vertex(u,v,-1,paint));
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  geo.setAttribute('panelUV',new THREE.Float32BufferAttribute(panel,3));
  geo.morphAttributes.position=[new THREE.Float32BufferAttribute(bag,3),new THREE.Float32BufferAttribute(middle,3)];
  geo.computeVertexNormals();
  geo.morphAttributes.normal=geo.morphAttributes.position.map(position=>{
    const pose=new THREE.BufferGeometry();
    pose.setIndex(geo.index);
    pose.setAttribute('position',position);
    pose.computeVertexNormals();
    return pose.getAttribute('normal');
  });
  geo.computeBoundingSphere();
  const wing=new THREE.Mesh(geo,textile(sun));wing.name='Schirmkappe';
  return wing;
}

// A small reefing slider travels on the four front/rear line groups. The
// fabric gathers against its rear binding as the canopy reaches full span.
function buildSlider(){
  const specs=[],indices=[],colors=[],tint=new THREE.Color();
  function v(u,v,paint,dx=0,dz=0){
    const i=specs.length;specs.push({u,v,dx,dz});
    tint.set(paint).toArray(colors,3*i);return i;
  }
  function quad(a,b,c,d){indices.push(a,b,d,b,c,d);}
  for(let i=0;i<10;i++){
    const a=i/10,b=(i+1)/10;
    for(let j=0;j<4;j++){
      const t=j/4,t1=(j+1)/4, paint=j===0||j===3?'#476066':i%2?'#c6b99e':'#cbbfa4';
      quad(v(a,t,paint),v(b,t,paint),v(b,t1,paint),v(a,t1,paint));
    }
  }
  // Narrow edge tapes and four grey metal grommets stay on the lines.
  for(const u of [0,1]){
    const x=(u===0?1:-1)*.014;
    quad(v(u,-1,'#8c8d7a'),v(u,-1,'#8c8d7a',x),v(u,-2,'#8c8d7a',x),v(u,-2,'#8c8d7a'));
    for(const t of [-1,-2])for(let j=0;j<8;j++){
      const a=j*Math.PI/4,b=(j+1)*Math.PI/4;
      const arc=(q,r)=>v(u,t,'#a9b0a4',r*Math.cos(q),r*Math.sin(q));
      quad(arc(a,.022),arc(b,.022),arc(b,.012),arc(a,.012));
    }
  }
  const geo=new THREE.BufferGeometry(),xyz=new THREE.Float32BufferAttribute(new Float32Array(3*specs.length),3);
  xyz.setUsage(THREE.DynamicDrawUsage);geo.setAttribute('position',xyz);geo.setIndex(indices);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.frustumCulled=false;mesh.name='Slider mit vier Ösen';
  const front=new THREE.Vector3(),rear=new THREE.Vector3(),point=new THREE.Vector3();
  return {mesh,update(corners,open){
    const stowed=smoothstep(open,.72,.98);
    for(let i=0;i<specs.length;i++){
      const {u,v,dx,dz}=specs[i];
      const t=v<0 ? (v===-1?0:1) : lerp(v,.69+v*.26,stowed);
      front.lerpVectors(corners[0],corners[2],u);rear.lerpVectors(corners[1],corners[3],u);
      point.lerpVectors(front,rear,t);
      const sag=v<0?0:Math.sin(Math.PI*u)*(.049+.013*Math.cos(6*Math.PI*v));
      xyz.setXYZ(i,point.x+dx,point.y-sag+.002,point.z+dz);
    }
    xyz.needsUpdate=true;
  }};
}

// The orange pilot chute, pack and bridle share one small buffer. Space and
// cloth fold are sampled directly from opening progress so a replay can seek.
function buildExtraction(){
  const vertices=[],indices=[],colors=[],tint=new THREE.Color();
  function vertex(part,x,y,z,color){
    const index=vertices.length;vertices.push({part,x,y,z});
    tint.set(color).toArray(colors,index*3);return index;
  }
  function quad(a,b,c,d){indices.push(a,b,c,a,c,d);}
  const rings=[[.025,.19],[.18,.15],[.31,.066],[.362,-.027],[.343,-.075]];
  for(let k=0;k<rings.length-1;k++)for(let i=0;i<32;i++){
    function fabric(r,j){
      const a=j*Math.PI/16,scallop=Math.cos(a*8),radius=rings[r][0]*(1+.045*scallop);
      const paint=r>=3?'#513e39':Math.floor(i/4)%2?'#e9c998':'#ed783e';
      return vertex('extractor',radius*Math.cos(a),radius*Math.sin(a),rings[r][1]+.018*scallop,paint);
    }
    quad(fabric(k,i),fabric(k,i+1),fabric(k+1,i+1),fabric(k+1,i));
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,x=.343*Math.cos(a),y=.343*Math.sin(a);
    quad(vertex('extractor',x-.004,y,-.075,'#ddc399'),vertex('extractor',x+.004,y,-.075,'#ddc399'),
      vertex('extractor',.004,0,-.46,'#c4ab85'),vertex('extractor',-.004,0,-.46,'#c4ab85'));
  }
  // Two short crossed ribbons have a readable silhouette from either eye.
  for(let axis=0;axis<2;axis++)for(let i=0;i<6;i++){
    function cord(u,sign){return vertex('bridle',sign*(axis?.009:.012),axis,u,'#d79a52');}
    quad(cord(i/6,-1),cord(i/6,1),cord((i+1)/6,1),cord((i+1)/6,-1));
  }
  const bagRings=[[-.155,.04,.04],[-.118,.119,.075],[.058,.13,.087],[.115,.106,.063],[.135,.025,.022]];
  for(let k=0;k<bagRings.length-1;k++)for(let i=0;i<12;i++){
    function pack(r,j){
      const [z,w,h]=bagRings[r],a=j*Math.PI/6;
      const shape=t=>Math.sign(t)*Math.pow(Math.abs(t),.48);
      return vertex('bag',w*shape(Math.cos(a)),h*shape(Math.sin(a)),z,k===1?(i%3?'#4b5753':'#a16a44'):'#28383f');
    }
    quad(pack(k,i),pack(k,i+1),pack(k+1,i+1),pack(k+1,i));
  }
  const geo=new THREE.BufferGeometry(),positions=new THREE.Float32BufferAttribute(new Float32Array(vertices.length*3),3);
  geo.setIndex(indices);
  geo.setAttribute('position',positions.setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.name='Hilfsschirm und Ausziehleine';mesh.frustumCulled=false;mesh.visible=false;
  const forward=new THREE.Vector3(0,0,1),axis=new THREE.Vector3(),anchor=new THREE.Vector3(),
    pilot=new THREE.Vector3(),bag=new THREE.Vector3(),p=new THREE.Vector3(),bridleEnd=new THREE.Vector3();
  const rotation=new THREE.Quaternion();
  return {mesh,update(open,container,wing){
    mesh.visible=open>.001&&open<.92;
    if(!mesh.visible)return;
    const reach=smoothstep(open,.002,.215),carry=smoothstep(open,.16,.67);
    const collapse=1-smoothstep(open,.65,.92);
    anchor.copy(container).lerp(wing.position,smoothstep(open,.055,.25));
    pilot.copy(anchor).add(p.set(-.62*reach*collapse,lerp(.17,1.47,reach)*(1-.75*carry),lerp(.14,2.02,reach)*(1-.72*carry)));
    axis.subVectors(pilot,anchor).normalize();
    rotation.setFromUnitVectors(forward,axis);
    const chuteScale=(.10+.69*smoothstep(open,.004,.13))*collapse;
    const bagScale=smoothstep(open,.045,.11)*(1-smoothstep(open,.24,.43));
    bag.copy(container).lerp(wing.position,smoothstep(open,.044,.19));
    bridleEnd.copy(pilot).addScaledVector(axis,-.46*chuteScale);
    for(let i=0;i<vertices.length;i++){
      const {part,x,y,z}=vertices[i];
      if(part==='bridle'){
        p.lerpVectors(anchor,bridleEnd,z);
        p.y-=.15*(1-reach)*Math.sin(z*Math.PI);
        if(y)p.y+=x*collapse;else p.x+=x*collapse;
      }else if(part==='bag'){
        p.set(x*bagScale,y*bagScale,z*bagScale).applyQuaternion(rotation).add(bag);
      }else{
        const flutter=1+.07*Math.sin(open*91+Math.atan2(y,x)*3)*collapse;
        p.set(x*chuteScale*flutter,y*chuteScale*flutter,z*chuteScale).applyQuaternion(rotation).add(pilot);
      }
      positions.setXYZ(i,p.x,p.y,p.z);
    }
    positions.needsUpdate=true;
  }};
}

export function createCanopyView(){
  const mesh=new THREE.Group();mesh.name='Fallschirm';
  const sun=new THREE.Vector3();
  let lightCourse='silbergrat';
  setCourseLight(sun,lightCourse);
  const wing=buildWing(sun);mesh.add(wing);
  const slider=buildSlider(), extraction=buildExtraction(), container=new THREE.Vector3();
  const segments=[],skins=[],rows=[],cascades=[],brakes=[];
  const point=()=>new THREE.Vector3();
  function skin(u,v){
    const full=foil(u,v,-1), out=point();
    skins.push({full,bag:reef(full,u,v,-1,false),mid:reef(full,u,v,-1,true),out});
    return out;
  }
  function line(a,b,radius,paint,depth=radius){
    segments.push({a,b,radius,depth,paint});
  }
  for(const side of [-1,1]){
    for(let row=0;row<2;row++){
      const shoulder=point(), riser=point(), ring=point();
      const anchors=[1/7,3/7,5/7,1].map(u=>[skin(side*u,row?.53:.14),skin(side*u,row?.72:.30)]);
      rows.push({side,row,shoulder,riser,ring,anchors});
      line(shoulder,riser,.022,row?'#4f615e':'#283b40',.009);
      line(riser,ring,.007,row?'#b8a98f':'#83a6a4');
      for(let pair=0;pair<2;pair++){
        const ribs=anchors.slice(pair*2,pair*2+2), trunk=point(), forks=[point(),point()];
        cascades.push({ring,ribs,trunk,forks});
        line(ring,trunk,.0052,'#b8b5a7');
        ribs.forEach((rib,j)=>{
          line(trunk,forks[j],.0042,'#c7c2af');
          line(forks[j],rib[0],.0036,'#d2c9b4');
          line(forks[j],rib[1],.0036,'#c8c0ab');
        });
      }
    }
    const hand=point(), toggle=point(), fan=point();
    const ends=[.40,.68,.91].map(u=>skin(side*u,.99));
    brakes.push({side,hand,toggle,fan,ends});
    line(hand,toggle,.010,'#efb441',.0048);
    line(toggle,fan,.005,'#c99950');
    for(const end of ends)line(fan,end,.0039,'#d9c59b');
  }
  const cords=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,5,1,true),
    new THREE.MeshBasicMaterial(),segments.length);
  cords.name='Tragegurte und Fangleinen';cords.frustumCulled=false;
  cords.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  segments.forEach((s,i)=>cords.setColorAt(i,new THREE.Color(s.paint)));
  mesh.add(cords,slider.mesh,extraction.mesh);
  const up=new THREE.Vector3(0,1,0), center=point(), delta=point(), size=point();
  const orientation=new THREE.Quaternion(), matrix=new THREE.Matrix4(), corners=rows.map(r=>r.ring);
  let previousOpen=-1,previousRoll=NaN,previousPitch=NaN,previousLeftBrake=0,previousRightBrake=0;
  const previousArms=new THREE.Vector4();
  function update(f,wings){
    const open=clamp(f?.canopy?.open??0,0,1);
    mesh.visible=open>.001;
    if(!mesh.visible){previousOpen=-1;return;}
    const courseId=f.course?.id??'silbergrat';
    if(courseId!==lightCourse){
      setCourseLight(sun,courseId);
      lightCourse=courseId;
    }
    const roll=f.roll||0,pitch=f.pitch||0;
    const lo=wings?.leftOpen??.65,ro=wings?.rightOpen??.65,lr=wings?.leftRise??0,rr=wings?.rightRise??0;
    const fixedGrips=open>=.95 || (lo===previousArms.x && ro===previousArms.y && lr===previousArms.z && rr===previousArms.w);
    const leftBrake=f.canopy.leftBrake??0,rightBrake=f.canopy.rightBrake??0;
    const fixedBrakes=leftBrake===previousLeftBrake && rightBrake===previousRightBrake;
    if(fixedGrips && fixedBrakes && open===previousOpen && Math.abs(roll-previousRoll)<.00004 && Math.abs(pitch-previousPitch)<.00004)return;
    previousOpen=open;previousRoll=roll;previousPitch=pitch;previousArms.set(lo,ro,lr,rr);
    previousLeftBrake=leftBrake;previousRightBrake=rightBrake;
    pilotRigPoint(container,'container',0,f,wings);
    const lift=smoothstep(open,.12,.64), trail=smoothstep(open,.03,.23), spread=smoothstep(open,.21,.88);
    const centreAir=smoothstep(open,.245,.62), endAir=smoothstep(open,.57,.98);
    const swing=suspensionSwing(open);
    const packed=1-centreAir, half=centreAir*(1-endAir), full=centreAir*endAir;
    wing.visible=open>=.141;
    cords.visible=open>=.14;slider.mesh.visible=open>=.16;
    wing.morphTargetInfluences[0]=packed;wing.morphTargetInfluences[1]=half;
    wing.position.set(container.x*(1-lift),
      lerp(container.y+.025,2.95,lift)+.36*trail*(1-lift),
      lerp(container.z+.06,-.34,lift)+1.23*trail*(1-lift)-.54*swing);
    wing.scale.set(.10+.90*spread,.55+.45*spread,.43+.57*spread);
    wing.rotation.x=-.34*trail*(1-centreAir)+.16*Math.sin(Math.PI*centreAir)-.69*swing;
    wing.rotation.z=clamp(-roll*.36,-.16,.16)*spread+.20*half;
    wing.updateMatrix();
    for(const s of skins){
      s.out.copy(s.full).multiplyScalar(full).addScaledVector(s.bag,packed).addScaledVector(s.mid,half).applyMatrix4(wing.matrix);
    }
    for(const r of rows){
      pilotRigPoint(r.shoulder,'harness',r.side,f,wings);
      r.shoulder.z+=r.row ? .012 : -.012;
      r.riser.set(r.side*(.28+.035*r.row),.76+.025*r.row,-.12+.15*r.row);
      r.riser.lerp(r.shoulder,1-lift);
      r.riser.x+=r.side*.14*(1-lift);
      center.set(0,0,0);for(const pair of r.anchors)center.add(pair[0]).add(pair[1]);
      center.multiplyScalar(.125);
      r.ring.lerpVectors(r.riser,center,.76-.67*smoothstep(open,.38,.91));
      r.ring.y-=.075*(1-smoothstep(open,.18,.37));
      // The slider and lines leave the pack behind the helmet. Keep the two
      // groups outside the head until the rising bundle clears the shoulders.
      const paidOut=smoothstep(open,.18,.48);
      r.ring.x=lerp(r.side*.255,r.ring.x,paidOut);
      r.ring.z=lerp(Math.max(.31,r.ring.z),r.ring.z,paidOut);
    }
    for(const c of cascades){
      center.copy(c.ribs[0][0]).add(c.ribs[0][1]).add(c.ribs[1][0]).add(c.ribs[1][1]).multiplyScalar(.25);
      c.trunk.lerpVectors(c.ring,center,.37);
      for(let i=0;i<2;i++){
        center.lerpVectors(c.ribs[i][0],c.ribs[i][1],.5);
        c.forks[i].lerpVectors(c.trunk,center,.50);
      }
    }
    for(const b of brakes){
      pilotRigPoint(b.hand,'brake',b.side,f,wings);
      b.toggle.copy(b.hand);b.toggle.y+=.07*lift;b.toggle.x+=b.side*.025*lift;
      center.copy(b.ends[0]).add(b.ends[1]).add(b.ends[2]).multiplyScalar(1/3);
      b.fan.lerpVectors(b.toggle,center,.66);
    }
    for(let i=0;i<segments.length;i++){
      const {a,b,radius,depth}=segments[i];
      delta.subVectors(b,a);const len=delta.length();
      center.lerpVectors(a,b,.5);size.set(radius,Math.max(.0001,len),depth);
      orientation.setFromUnitVectors(up,delta.multiplyScalar(1/(len||1)));
      matrix.compose(center,orientation,size);cords.setMatrixAt(i,matrix);
    }
    cords.instanceMatrix.needsUpdate=true;slider.update(corners,open);
    extraction.update(open,container,wing);
  }
  update();return {mesh,update};
}
