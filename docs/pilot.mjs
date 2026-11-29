import * as THREE from './vendor/three.module.js';
import {setCourseLight} from './course-sky.mjs';

const {clamp,lerp,smoothstep}=THREE.MathUtils;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const orange='#df5e32', lightOrange='#f18143', graphite='#273640', slate='#40505a',
  shell='#e9e7da', webbing='#303b40', rubber='#29323a', piping='#d3c2a5';
const fabric=[.79,0], tape=[.84,0], plastic=[.35,.04], glass=[.14,.65], metal=[.30,.72], sole=[.92,0];
const islands=[[4,4,504],[516,4,504],[4,516,504],[516,516,248],[772,516,248],[516,772,248],[772,772,248]];
function uv(chart,u,t){
  const [x,y,n]=islands[chart];
  return [(x+.5+(n-1)*clamp(u,0,1))/1024,1-(y+.5+(n-1)*clamp(t,0,1))/1024];
}

const shoulders=[.180,.090,-.323], grips=[.86,.035,-.073];
const angles=new THREE.Euler();
const anchorOffsets=Array.from({length:7},()=>v(0,0,0));
function poseAngles(f,h) {
  return angles.set(lerp(clamp(f?.pitch??0,-1.12,.75)*.76,1.34,h),0,-clamp(f?.roll??0,-1.38,1.38)*(1-.82*h));
}

function smoothCurve(points,t) {
  const at=clamp(t,0,1)*(points.length-1),i=Math.min(Math.floor(at),points.length-2),w=at-i;
  return lerp(points[i],points[i+1],w);
}

// Deform a cross section around the arm's own centre line, preserving the fitted
// glove and sleeve radius. The aft fabric folds toward that sleeve when the wing closes.
function offsets(p,region,targets=Array.from({length:7},()=>v(0,0,0))) {
  const x=Math.abs(p.x),sign=Math.sign(p.x), isArm=region==='arm',isLeg=region==='leg';
  for(const target of targets)target.set(0,0,0);
  if(isLeg){
    const t=clamp((p.z-.14)/.72,0,1);
    targets[4].set(-p.x*.57*t,-.13*Math.sin(Math.PI*t)+.035*t,-.045*t);
  }
  if(!isArm)return targets;
  const r=clamp((x-.16)/(.86-.16),0,1);
  const centerZ=smoothCurve([-.365,-.321,-.207,-.149,-.073],r);
  const aft=Math.max(0,p.z-centerZ);
  const side=sign<0?0:1;
  targets[side].set(-sign*(.46*r+.12*r*r),-.055*r+.018*Math.sin(Math.PI*r),
    .33*r+.147*r*r-.64*r*aft);
  targets[side+2].set(0,.275*r,0);
  // Sweep the sleeve and its trailing cloth around the shoulder without
  // changing the player's selected lateral opening. Local forward is -Z.
  targets[side+5].set(0,.028*r*r,-.185*r*r);
  // Full suspension brings the elbows outward and the grip just above each shoulder.
  const hangX=smoothCurve([.16,.267,.373,.345,.31],r)+Math.max(0,x-.86)*.36;
  const hangY=smoothCurve([.040,.042,.018,.068,.104],r);
  const hangZ=smoothCurve([-.365,-.385,-.455,-.55,-.659],r);
  const sourceY=smoothCurve([.040,.062,.053,.041,.035],r);
  targets[4].set(sign*(hangX-x),hangY-sourceY-.22*r*aft,hangZ-centerZ-.76*r*aft);
  return targets;
}

// Solve the existing sleeve morphs at the glove centre. This keeps the cloth,
// glove and parachute brake socket on the same tracked shoulder-to-hand ray.
const gripDelta=offsets(v(...grips),'arm');
const sleeveOrigin=[.20,.045,-.355], sleeveLength=grips[0]-sleeveOrigin[0];
const socketWeights=new Float64Array(7);
function setArmMorphs(weights,wings,k,h,defaultOpen){
  const side=k===0?'left':'right';
  const angle=wings?.[side+'ArmAngle'],depth=wings?.[side+'ArmDepth'];
  let closed=1-clamp(wings?.[side+'Open']??defaultOpen,0,1);
  let rise=clamp(wings?.[side+'Rise']??0,-1,1);
  let sweep=clamp(wings?.[side+'Sweep']??0,-1,1);
  if(Number.isFinite(angle) && Number.isFinite(depth)){
    const inPlane=sleeveLength*Math.cos(depth);
    const x=sleeveOrigin[0]+inPlane*Math.sin(angle);
    const y=sleeveOrigin[1]+sleeveLength*Math.sin(depth);
    const z=sleeveOrigin[2]+inPlane*Math.cos(angle);
    const foldDelta=gripDelta[1],riseDelta=gripDelta[3],sweepDelta=gripDelta[6];
    closed=(x-grips[0])/foldDelta.x;
    sweep=(z-grips[2]-closed*foldDelta.z)/sweepDelta.z;
    rise=(y-grips[1]-closed*foldDelta.y-sweep*sweepDelta.y)/riseDelta.y;
  }
  weights[k]=closed*(1-h);
  weights[k+2]=rise*(1-h);
  weights[k+5]=sweep*(1-h);
}

// The line endings use the very same morphs and attitude as the visible socket
// and glove. Coordinates are relative to the flight rig, before world heading.
export function pilotRigPoint(out,kind,side,flight,wings) {
  const s=side<0?-1:1, hand=kind==='brake',p=hand?grips:shoulders;
  out.set(p[0]*s,p[1],p[2]);
  const h=smoothstep(flight?.canopy?.open??0,.08,.95);
  if(hand){
    const d=offsets(out,'arm',anchorOffsets),k=s<0?0:1;
    setArmMorphs(socketWeights,wings,k,h,.65);
    out.addScaledVector(d[k],socketWeights[k]).addScaledVector(d[k+2],socketWeights[k+2])
      .addScaledVector(d[k+5],socketWeights[k+5]).addScaledVector(d[4],h);
  }
  return out.applyEuler(poseAngles(flight,h));
}

const neckPivot = v(0,.075,-.492);
const helmetCoverage = .35;

function geometryBuffers(withMorphs) {
  return {pos:[],col:[],uvs:[],surface:[],indices:[],smoothIds:[],smoothMap:new Map(),points:new Map(),
    morph:withMorphs ? Array.from({length:7},()=>[]) : null};
}

function pilotGeometries(){
  const suit=geometryBuffers(true), head=geometryBuffers(false), colors=new Map();
  let batch=suit;
  let region='body',part=0;
  function vertex(p,paint,mat,tex){
    const {pos,col,uvs,surface,points,smoothMap,smoothIds,morph}=batch;
    const k=part+'|'+Math.round(p.x*100000)+'/'+Math.round(p.y*100000)+'/'+Math.round(p.z*100000);
    const key=k+'|'+paint+'|'+mat+'|'+(tex?tex.map(t=>Math.round(t*30000)).join('/'):'');
    if(points.has(key))return points.get(key);
    const i=pos.length/3;points.set(key,i);
    if(!smoothMap.has(k))smoothMap.set(k,smoothMap.size);
    smoothIds.push(smoothMap.get(k));
    pos.push(p.x,p.y,p.z);
    if(!colors.has(paint))colors.set(paint,new THREE.Color(paint));
    const c=colors.get(paint);col.push(c.r,c.g,c.b);
    surface.push(mat[0],mat[1],tex?1:0);uvs.push(...(tex||[0,0]));
    if(morph)offsets(p,region).forEach((d,j)=>morph[j].push(d.x,d.y,d.z));
    return i;
  }
  function quad(a,b,c,d,mat,paint,coords,flip=false){
    const {indices}=batch;
    const ids=[a,b,c,d].map((p,i)=>vertex(p,paint,mat,coords?.[i]));
    if(flip)indices.push(ids[0],ids[3],ids[1],ids[1],ids[3],ids[2]);
    else indices.push(ids[0],ids[1],ids[3],ids[1],ids[2],ids[3]);
  }
  function tri(a,b,c,mat,paint,coords,flip){
    const {indices}=batch;
    const ids=[a,b,c].map((p,i)=>vertex(p,paint,mat,coords?.[i]));
    if(flip)indices.push(ids[0],ids[2],ids[1]);else indices.push(...ids);
  }
  // Elliptical stations follow the spine or arm. Power below one makes the
  // rig flaps, boots and gloves flatter than the underlying body sections.
  const signedPow=(n,p)=>Math.sign(n)*Math.pow(Math.abs(n),p);
  function loft(rows,{side=1,axis='z',n=18,power=1,material=fabric,style,tilt=0}={}){
    part++;
    function point(r,j){
      const [l,c,y,w,h]=r,a=2*Math.PI*j/n-Math.PI/2, cross=c+w*signedPow(Math.cos(a),power), top=h*signedPow(Math.sin(a),power);
      return axis==='z'?v(side*cross,y+top,l-tilt*top):v(side*l,y+top,cross);
    }
    const rings=rows.map(r=>Array.from({length:n},(_,i)=>point(r,i)));
    const reverse=(axis==='z'?side:-side)<0;
    for(let k=0;k<rows.length-1;k++)for(let j=0;j<n;j++){
      const jj=(j+1)%n, a=j*2*Math.PI/n-Math.PI/2, b=(j+1)*2*Math.PI/n-Math.PI/2;
      const p=[rings[k][j],rings[k][jj],rings[k+1][jj],rings[k+1][j]];
      const val=style?.(k,(a+b)/2,p,[j/n,(j+1)/n,(j+1)/n,j/n])||{};
      quad(...p,val.mat||material,val.color||rows[k][5],val.tex,reverse);
    }
    for(const k of [0,rows.length-1]){
      const [l,c,y]=rows[k],center=axis==='z'?v(c*side,y,l):v(l*side,y,c);
      for(let j=0;j<n;j++){
        const p=[center,rings[k][j],rings[k][(j+1)%n]];
        const val=style?.(k,-100,p)||{};
        tri(...p,val.mat||material,val.color||rows[k][5],val.tex,reverse!==(k===0));
      }
    }
  }
  // Foam-backed ribbons sit directly on the sampled garment's exterior.
  function band(path,width,paint,mat=tape){
    part++;
    for(let i=0;i<path.length-1;i++){
      const a=path[i],b=path[i+1];
      quad(v(a[0]-width,a[1],a[2]),v(a[0]+width,a[1],a[2]),v(b[0]+width,b[1],b[2]),v(b[0]-width,b[1],b[2]),mat,paint,undefined,true);
    }
  }
  loft([[-.525,0,.033,.08,.066,graphite],[-.47,0,.032,.134,.09,graphite],[-.402,0,.029,.224,.111,orange],
    [-.31,0,.023,.222,.133,orange],[-.15,0,.004,.202,.129,orange],[.00,0,-.017,.166,.11,graphite],
    [.14,0,-.026,.174,.105,graphite],[.24,0,-.041,.181,.105,orange],[.335,0,-.049,.138,.07,graphite]],{n:22});
  // Shell, visor, gasket and vents share the independent neck articulation.
  batch=head;
  const helmet=[[-.79,0,.101,.018,.025,graphite],[-.766,0,.114,.083,.079,graphite],
    [-.731,0,.128,.118,.107,shell],[-.682,0,.134,.134,.126,shell],[-.622,0,.133,.14,.137,shell],
    [-.568,0,.121,.133,.132,shell],[-.525,0,.097,.115,.108,shell],[-.491,0,.076,.089,.074,graphite],[-.477,0,.06,.051,.043,graphite]];
  for(const row of helmet)row[2]+=.041;
  loft(helmet,{n:36,power:.88,material:plastic,style(k,a,ps){
    const p=ps[0],level=Math.sin(a),side=Math.abs(Math.cos(a));
    if(k<4 && level<.66 && level>-.61)return {color:'#304658',mat:glass};
    if(k<4 && (level<=-.60||level<.74))return {color:'#1e2c33',mat:plastic};
    if(k===7||k===6 && level<-.13)return {color:graphite,mat:sole};
    if(k===5 && side>.79 && level<.5)return {color:'#495c64',mat:plastic};
    if(k>=3 && k<=6 && level>.31 && Math.abs(p.x)<.026)return {color:'#da6839',mat:plastic};
    if(k===6 && level>.1)return {color:'#c6c2ab',mat:plastic};
    return {color:shell,mat:plastic};
  }});
  // Flush intake and exhaust slits follow local shell arcs rather than projecting
  // freestanding pieces into the skyline.
  function shellAt(z,angle,gap=0){
    const k=Math.max(0,helmet.findIndex((r,i)=>i<helmet.length-1 && z>=r[0] && z<=helmet[i+1][0]));
    const a=helmet[k],b=helmet[k+1],t=clamp((z-a[0])/(b[0]-a[0]),0,1);
    return v((lerp(a[3],b[3],t)+gap)*signedPow(Math.cos(angle),.88),
      lerp(a[2],b[2],t)+(lerp(a[4],b[4],t)+gap)*signedPow(Math.sin(angle),.88),z);
  }
  for(const sign of [-1,1])for(const [z0,z1,a,delta] of [[-.639,-.578,1.12,.06],[-.565,-.532,.87,.075],[-.588,-.542,.25,.075]]){
    const angle=sign>0?a:Math.PI-a, edge=angle+sign*delta;
    part++;quad(shellAt(z0,angle,.0015),shellAt(z0,edge,.0015),shellAt(z1,edge,.0015),shellAt(z1,angle,.0015),sole,graphite,undefined,sign<0);
  }

  batch=suit;
  const rig=[[-.409,0,.115,.088,.018,graphite],[-.364,0,.129,.144,.063,slate],
    [-.286,0,.143,.161,.095,slate],[-.151,0,.136,.156,.099,graphite],[-.022,0,.114,.141,.086,graphite],
    [.092,0,.086,.126,.071,graphite],[.128,0,.071,.095,.040,graphite]];
  loft(rig,{power:.57,n:28,material:tape,style(k,a,ps){
    if(Math.sin(a)<=.12 || a< -90)return {color:graphite};
    return {color:'#42535c',tex:ps.map(p=>uv(2,.5+p.x/.32,(p.z+.409)/.537))};
  }});
  function packHeight(x,z){
    const i=Math.max(0,rig.findIndex((r,i)=>i+1<rig.length&&z>=r[0]&&z<=rig[i+1][0]));
    const a=rig[i],b=rig[i+1],t=clamp((z-a[0])/(b[0]-a[0]),0,1);
    const w=lerp(a[3],b[3],t),h=lerp(a[4],b[4],t);
    return lerp(a[2],b[2],t)+h*Math.pow(Math.max(0,1-Math.pow(Math.abs(x)/w,2/.57)),.57/2);
  }
  function rigTape(from,to,width,paint){
    const line=[];
    for(let j=0;j<=14;j++){
      const t=j/14,x=lerp(from[0],to[0],t),z=lerp(from[1],to[1],t);
      line.push([x,packHeight(x,z)+.0025,z]);
    }
    band(line,width,paint,tape);
  }
  for(const sign of [-1,1]){
    region='body';
    rigTape([sign*.114,-.330],[sign*.121,-.147],.006,'#687678');
    rigTape([sign*.121,-.147],[sign*.094,.055],.006,'#626f71');
    rigTape([sign*.111,-.328],[sign*.117,-.147],.003,'#29373d');
    rigTape([sign*.117,-.147],[sign*.090,.055],.003,'#29373d');
    // Sewn shoulder and flank webbing anchor the container to the wearer.
    band([[.153*sign,.112,-.438],[.180*sign,.099,-.382],[.180*sign,.095,-.321],[.170*sign,.104,-.26],[.156*sign,.097,-.16]],.018,webbing);
    band([[.149*sign,.114,-.436],[.174*sign,.102,-.382],[.174*sign,.097,-.321],[.164*sign,.107,-.26]],.0026,piping);
    const hx=shoulders[0]*sign,hy=shoulders[1],hz=shoulders[2];
    band([[hx,hy+.010,hz-.025],[hx,hy+.014,hz-.012],[hx,hy+.014,hz+.011],[hx,hy+.010,hz+.023]],.021,'#879695',metal);
    band([[hx,hy+.017,hz-.010],[hx,hy+.017,hz+.010]],.014,webbing);
    region='leg';
    loft([[.123,.089,-.032,.092,.091,graphite],[.205,.106,-.049,.099,.10,orange],[.323,.129,-.074,.097,.088,orange],
      [.432,.162,-.085,.078,.074,graphite],[.494,.179,-.078,.071,.07,graphite],[.549,.190,-.057,.072,.075,slate],
      [.656,.210,-.025,.069,.070,orange],[.758,.230,.006,.052,.057,orange],[.818,.246,.021,.051,.050,graphite]],{side:sign,n:20,style(k,a,ps,circ){
      if(!circ)return;
      return {tex:ps.map((p,i)=>uv(5,circ[i],(p.z-.123)/.695))};
    }});
    const boot=[[.761,.230,.010,.051,.055,graphite],[.806,.241,.022,.066,.068,graphite],[.845,.247,.012,.069,.074,slate],
      [.883,.257,.010,.071,.081,rubber],[.932,.266,-.002,.061,.084,rubber],[.948,.268,-.004,.060,.084,'#647176'],
      [.958,.268,-.004,.060,.082,rubber]];
    loft(boot,{side:sign,n:24,power:.74,tilt:-.17,material:sole,style(k,a,ps){
      if(k===boot.length-1 && a< -90)return {color:rubber,tex:ps.map(p=>uv(3,.5+(sign*p.x-.268)/.121,.5-(p.y+.004)/.166))};
      if(k===2&&Math.sin(a)>.32 && Math.cos(a)>.18)return {color:'#979d96'};
    }});
    function tail(u,t){
      const x=(.085+.159*t)*u;
      const y=-.063+.086*t+.025*Math.sin(Math.PI*t)*(1-u*u)
        +.0017*Math.sin(Math.PI*t)*Math.pow(Math.sin(Math.PI*u*3),2);
      return v(sign*x,y,.265+.547*t+.017*u*u*t);
    }
    part++;
    for(let i=0;i<12;i++)for(let j=0;j<12;j++){
      const us=[i/12,i/12,(i+1)/12,(i+1)/12],ts=[j/12,(j+1)/12,(j+1)/12,j/12];
      quad(...us.map((u,k)=>tail(u,ts[k])),fabric,orange,us.map((u,k)=>uv(1,.5+sign*u*.5,ts[k])),sign<0);
    }
    region='arm';
    function wing(u,t,lower=false){
      const x=.16+.656*u,front=smoothCurve([-.365,-.323,-.221,-.158,-.085],u);
      const aft=.65-.746*u+.033*Math.sin(Math.PI*u);
      const crown=Math.sin(Math.PI*t)*(.031+.0022*Math.pow(Math.sin(Math.PI*(u*6+.10*t)),2))*(1-.66*u);
      const y=.012+.013*u+.019*Math.sin(Math.PI*u)-.059*t*(1-u)+crown;
      const depth=lower ? (.024+.019*(1-u))*Math.sin(Math.PI*t)*(1-smoothstep(u,.88,1)) : 0;
      return v(sign*x,y-depth,lerp(front,aft,t));
    }
    part++;
    for(let i=0;i<28;i++)for(let j=0;j<13;j++){
      const us=[i/28,i/28,(i+1)/28,(i+1)/28],ts=[j/13,(j+1)/13,(j+1)/13,j/13];
      quad(...us.map((u,k)=>wing(u,ts[k])),fabric,orange,us.map((u,k)=>uv(0,u,ts[k])),sign<0);
    }
    part++;
    for(let i=0;i<14;i++)for(let j=0;j<8;j++){
      const us=[i/14,i/14,(i+1)/14,(i+1)/14],ts=[j/8,(j+1)/8,(j+1)/8,j/8];
      quad(...us.map((u,k)=>wing(u,ts[k],true)),fabric,j===7?graphite:'#ba5333',undefined,sign>0);
    }
    loft([[.144,-.37,.032,.078,.078,orange],[.215,-.355,.050,.090,.081,orange],[.299,-.327,.064,.083,.074,orange],
      [.389,-.286,.071,.069,.061,lightOrange],[.467,-.232,.064,.065,.058,graphite],[.506,-.211,.055,.063,.057,slate],
      [.548,-.197,.048,.058,.052,orange],[.658,-.155,.045,.062,.054,orange],[.749,-.115,.037,.048,.043,graphite],
      [.788,-.096,.035,.044,.039,piping],[.807,-.088,.034,.040,.036,graphite]],{side:sign,axis:'x',n:20,style(k,a,ps,circ){
      if(!circ)return;
      return {tex:ps.map((p,i)=>uv(4,circ[i],(Math.abs(p.x)-.144)/.663))};
    }});
    loft([[.78,-.097,.034,.043,.04,graphite],[.802,-.090,.034,.046,.043,rubber],[.829,-.079,.036,.050,.036,slate],
      [.867,-.069,.035,.052,.033,graphite],[.904,-.051,.022,.046,.030,graphite],[.926,-.038,.015,.033,.024,rubber],
      [.942,-.032,.010,.014,.012,rubber]],{side:sign,axis:'x',power:.64,n:16,material:sole,style(k,a,ps,circ){if(circ)return {tex:ps.map((p,i)=>uv(6,circ[i],(Math.abs(p.x)-.78)/.162))};}});
    loft([[.812,-.085,.017,.02,.015,graphite],[.836,-.116,.015,.022,.019,graphite],[.865,-.123,.008,.019,.017,rubber],
      [.880,-.120,.003,.009,.009,rubber]],{side:sign,axis:'x',n:10,material:sole});
    for(let j=0;j<3;j++){
      const z=-.100+j*.022;
      band([[sign*.850,.066,z],[sign*.869,.068,z+.003],[sign*.885,.056,z+.006]],.004,'#84918e',sole);
    }
    band([[sign*.824,.070,-.097],[sign*.844,.071,-.073],[sign*.857,.066,-.049]],.010,'#626d6c',sole);
  }
  return {suit:finishGeometry(suit),helmet:finishGeometry(head)};
}

function finishGeometry({pos,col,uvs,surface,indices,morph,smoothIds,smoothMap}){
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  const attribute=(a,n)=>new THREE.Float32BufferAttribute(a,n);
  geometry.setAttribute('position',attribute(pos,3));geometry.setAttribute('color',attribute(col,3));
  geometry.setAttribute('uv',attribute(uvs,2));geometry.setAttribute('tailoring',attribute(surface,3));
  // Sum by smooth surface, even across a colour boundary or a wrapped UV seam.
  // Morph normals follow the elbow and the tensioned canopy pose in both eyes.
  function normals(deltas){
    const accum=new Float32Array(smoothMap.size*3), result=new Float32Array(pos.length);
    const a=v(0,0,0),b=v(0,0,0),c=v(0,0,0);
    function read(out,i){out.fromArray(pos,i*3);if(deltas){out.x+=deltas[i*3];out.y+=deltas[i*3+1];out.z+=deltas[i*3+2];}return out;}
    for(let i=0;i<indices.length;i+=3){
      const ii=indices[i],jj=indices[i+1],kk=indices[i+2];
      read(a,ii);read(b,jj).sub(a);read(c,kk).sub(a);b.cross(c);
      for(const k of [ii,jj,kk]){const j=3*smoothIds[k];accum[j]+=b.x;accum[j+1]+=b.y;accum[j+2]+=b.z;}
    }
    for(let i=0;i<smoothIds.length;i++)a.fromArray(accum,3*smoothIds[i]).normalize().toArray(result,3*i);
    return result;
  }
  const normal=normals();geometry.setAttribute('normal',attribute(normal,3));
  if(morph){
    geometry.morphTargetsRelative=true;
    geometry.morphAttributes.position=morph.map(d=>attribute(d,3));
    geometry.morphAttributes.normal=morph.map(d=>{const n=normals(d);return attribute(n.map((n,i)=>n-normal[i]),3);});
    geometry.boundingSphere=new THREE.Sphere(v(0,0,.08),1.38);
  }else{
    geometry.translate(-neckPivot.x,-neckPivot.y,-neckPivot.z);
    geometry.computeBoundingSphere();
  }
  return geometry;
}

function flightSuitMaterial(sun){
  // The landscapes bake their lighting into terrain. Suit and helmet share
  // the same sun direction and hemispherical sky/ground fill.
  const m=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1,metalness:0,alphaHash:true});
  m.onBeforeCompile=s=>{
    s.uniforms.suitSun={value:sun};
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
      attribute vec3 tailoring;
      varying vec3 vTailoring;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vTailoring=tailoring;`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec3 suitSun;
      varying vec3 vTailoring;`).replace('#include <map_fragment>','')
      .replace('#include <color_fragment>',`#include <color_fragment>
        #ifdef USE_MAP
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,vMapUv).rgb,vTailoring.z);
        #endif`)
      .replace('#include <alphahash_fragment>',`
        // Close chase and real headset movement may bring a boot or sleeve into
        // an eye. Only that patch dissolves; the rest keeps its opaque depth.
        // All surfaces along an eye ray share one coverage decision. Layers of
        // cloth and helmet then reveal the requested fraction of the landscape.
        if (diffuseColor.a < 1.0) {
          vec2 pixel = floor(gl_FragCoord.xy);
          float threshold = fract(52.9829189 * fract(dot(pixel, vec2(.06711056,.00583715))));
          if (diffuseColor.a <= threshold) discard;
        }
        if (dot(vViewPosition,vViewPosition) < .09) {
          float coverage = smoothstep(.16,.30,length(vViewPosition));
          if (coverage < getAlphaHashThreshold(vPosition)) discard;
        }`)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=vTailoring.x;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=vTailoring.y;')
      .replace('#include <lights_fragment_end>',`
        IncidentLight directSun;
        directSun.direction=normalize(mat3(viewMatrix)*suitSun);
        directSun.color=vec3(1.78,1.64,1.48);
        directSun.visible=true;
        RE_Direct(directSun,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
        vec3 nWorld=inverseTransformDirection(geometryNormal,viewMatrix);
        irradiance+=PI*mix(vec3(.19,.20,.20),vec3(.54,.61,.68),nWorld.y*.5+.5);
        vec3 reflectedRay=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
        float horizon=smoothstep(-.16,.19,reflectedRay.y);
        radiance+=mix(vec3(.08,.11,.12),vec3(.62,.76,.91),horizon);
        iblIrradiance+=vec3(.49,.55,.62)*PI;
        #include <lights_fragment_end>`);
  };
  return m;
}

export function createPilot(){
  const mesh=new THREE.Group(),sun=v(0,0,0);mesh.name='Wingsuit-Pilot';setCourseLight(sun,'silbergrat');
  const shapes=pilotGeometries(), material=flightSuitMaterial(sun);
  const cloth=new THREE.Mesh(shapes.suit,material), helmet=new THREE.Mesh(shapes.helmet,flightSuitMaterial(sun));
  cloth.name='Wingsuit';helmet.name='Wingsuit-Helm';
  helmet.material.opacity=helmetCoverage;
  mesh.add(cloth,helmet);
  let courseId,loaded=false,disposed=false;
  material.addEventListener('dispose',()=>{disposed=true;material.map?.dispose();});
  function update(flight,wings){
    if(flight && typeof document!=='undefined' && !loaded){
      loaded=true;
      new THREE.TextureLoader().load(new URL('./pilot/suit-panels.webp',import.meta.url).href,map=>{
        if(disposed){map.dispose();return;}
        map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
        material.map=map;material.needsUpdate=true;
      },undefined,()=>{ /* The vertex colours remain usable if the local atlas is unavailable. */ });
    }
    if(flight?.course?.id && flight.course.id!==courseId){courseId=flight.course.id;setCourseLight(sun,courseId);}
    const h=smoothstep(flight?.canopy?.open??0,.08,.95),p=cloth.morphTargetInfluences;
    setArmMorphs(p,wings,0,h,.55);
    setArmMorphs(p,wings,1,h,.55);
    p[4]=h;
    cloth.rotation.copy(poseAngles(flight,h));
    // The joint travels with the shoulders. Resolve the physical gaze in the
    // rig's heading frame, so torso pitch and bank cannot scale the head motion.
    helmet.position.copy(neckPivot).applyQuaternion(cloth.quaternion);
    helmet.rotation.copy(cloth.rotation);
    if(Number.isFinite(wings?.headPitchDegrees))helmet.rotation.x=THREE.MathUtils.degToRad(wings.headPitchDegrees);
    if(Number.isFinite(wings?.headRollDegrees))helmet.rotation.z=-THREE.MathUtils.degToRad(wings.headRollDegrees);
  }
  function setVisibility(inView, transparency, outsideSuit=false) {
    material.opacity = 1 - clamp(transparency, 0, 100) / 100;
    helmet.material.opacity = material.opacity * (outsideSuit?1:helmetCoverage);
    mesh.visible = inView && material.opacity > 0;
  }
  update();return {mesh,update,setVisibility};
}
