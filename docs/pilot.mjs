import * as THREE from './vendor/three.module.js';
import {setCourseLight} from './course-sky.mjs';

const {clamp,lerp,smoothstep}=THREE.MathUtils;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const orange='#bf623d', graphite='#262e32', slate='#3e484b',
  shell='#838c87', webbing='#252a2a', rubber='#262b2c', piping='#ac9d86';
const fabric=[.79,0], tape=[.84,0], plastic=[.35,.04], glass=[.115,.52], metal=[.30,.72], sole=[.92,0];
const islands=[[4,4,504],[516,4,504],[4,516,504],[516,516,248],[772,516,248],[516,772,248],[772,772,248]];
function uv(chart,u,t){
  const [x,y,n]=islands[chart];
  return [(x+.5+(n-1)*clamp(u,0,1))/1024,1-(y+.5+(n-1)*clamp(t,0,1))/1024];
}

const shoulders=[.180,.090,-.323], grips=[.86,.035,-.073];
const angles=new THREE.Euler();
const anchorOffsets=Array.from({length:7},()=>v(0,0,0));
// The harness takes the load after the lines pay out. The same progress
// drives the figure, its attachment points and the replayed canopy.
function loadedHarness(flight) {
  return smoothstep(flight?.canopy?.open??0,.25,.96);
}

export function suspensionSwing(open) {
  const load=smoothstep(open,.28,.42);
  const settling=1-smoothstep(open,.59,1);
  return .19*load*settling*Math.sin((open-.30)*14);
}

function poseAngles(f,h) {
  const swing=suspensionSwing(f?.canopy?.open??0);
  const pitch=lerp(clamp(f?.pitch??0,-1.12,.75)*.76,1.34,h)+swing;
  return angles.set(pitch,0,-clamp(f?.roll??0,-1.38,1.38)*(1-.82*h));
}

function smoothCurve(points,t) {
  const at=clamp(t,0,1)*(points.length-1),i=Math.min(Math.floor(at),points.length-2),w=at-i;
  return lerp(points[i],points[i+1],w);
}

// Deform a cross section around the arm's own centre line, preserving the fitted
// glove and sleeve radius. The aft fabric folds toward that sleeve when the wing closes.
function offsets(p,region,targets=Array.from({length:7},()=>v(0,0,0))) {
  const x=Math.abs(p.x),sign=Math.sign(p.x), isWing=region==='wing',isArm=isWing||region==='arm',isLeg=region==='leg';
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
  if(isWing){
    const fold=r*smoothstep(aft,.055,.30);
    targets[side].y-=fold*(.039+.018*Math.sin(aft*26));
    targets[side].z-=.091*fold;
  }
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
  const h=loadedHarness(flight);
  if(kind==='container')return out.set(0,.162,.100).applyEuler(poseAngles(flight,h));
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
  const torso=[[-.529,0,.059,.075,.054,graphite],[-.492,0,.051,.089,.075,graphite],
    [-.464,0,.037,.126,.090,graphite],[-.423,0,.025,.180,.115,slate],
    [-.373,0,.030,.223,.132,slate],[-.300,0,.019,.220,.145,slate],
    [-.193,0,.007,.194,.119,graphite],[-.079,0,-.006,.161,.104,graphite],
    [.024,0,-.021,.156,.096,graphite],[.15,0,-.031,.176,.102,slate],
    [.248,0,-.046,.174,.102,slate],[.333,0,-.055,.139,.074,graphite]];
  loft(torso,{n:20,style(k,a,positions,circ){
    if(!circ)return {color:graphite};
    return {tex:positions.map((p,i)=>uv(4,circ[i],(p.z+.529)/.862))};
  }});
  // Profile the chin, curved visor, brow and rounded crown as one shell
  // so they all follow the same neck pivot and share smooth normals.
  batch=head;
  const helmet=[[-.796,0,.135,.015,.020,graphite],[-.786,0,.139,.048,.043,graphite],
    [-.770,0,.145,.077,.065,graphite],[-.751,0,.154,.102,.087,shell],
    [-.729,0,.165,.120,.104,shell],[-.703,0,.174,.130,.119,shell],
    [-.673,0,.178,.139,.128,shell],[-.641,0,.177,.140,.133,shell],
    [-.607,0,.170,.138,.133,shell],[-.572,0,.157,.131,.123,shell],
    [-.538,0,.142,.120,.106,shell],[-.505,0,.124,.100,.081,graphite],
    [-.479,0,.105,.064,.047,graphite]];
  function shellAt(z,angle,gap=0){
    const k=Math.max(0,helmet.findIndex((r,i)=>i<helmet.length-1&&z>=r[0]&&z<=helmet[i+1][0]));
    const a=helmet[k],b=helmet[k+1],t=clamp((z-a[0])/(b[0]-a[0]),0,1);
    return v((lerp(a[3],b[3],t)+gap)*signedPow(Math.cos(angle),.98),
      lerp(a[2],b[2],t)+(lerp(a[4],b[4],t)+gap)*signedPow(Math.sin(angle),.98),z);
  }
  // Sample the edge of the visor and its seal at every section, so the edge
  // follows the rounded profile instead of stepping across the shell grid.
  const subdivisions=[6,1,8,1,6];
  part++;
  for(const side of [-1,1]){
    const rings=helmet.map(([z],i)=>{
      const edge=clamp(i/8,0,1)**2;
      const bottom=lerp(-.36,.17,edge),top=lerp(.72,.26,edge);
      const stops=[-Math.PI/2,bottom-.14,bottom,top,top+.11,Math.PI/2];
      const ring=[];
      for(let band=0;band<subdivisions.length;band++)for(let j=0;j<subdivisions[band];j++){
        const a=lerp(stops[band],stops[band+1],j/subdivisions[band]);
        ring.push(shellAt(z,side>0?a:Math.PI-a));
      }
      ring.push(shellAt(z,Math.PI/2));
      return ring;
    });
    function finish(k,j){
      if(k<8 && j>=7 && j<15)return [glass,k<4?'#253740':'#294450'];
      if(k<8 && (j===6 || j===15))return [sole,'#1c282e'];
      if(k<6 && j<6)return [plastic,j<3?'#2b3335':'#434f4e'];
      if(k>=9 && j<7)return [tape,'#2b3436'];
      if(k>=7 && k<=10 && j===18)return [plastic,'#a45f49'];
      if(j<16)return [plastic,'#424d4e'];
      return [plastic,shell];
    }
    for(let k=0;k<rings.length-1;k++)for(let j=0;j<rings[k].length-1;j++){
      const [mat,paint]=finish(k,j);
      quad(rings[k][j],rings[k][j+1],rings[k+1][j+1],rings[k+1][j],mat,paint,undefined,side<0);
    }
    for(const k of [0,rings.length-1]){
      const [z,,y]=helmet[k],tip=v(0,y,z);
      for(let j=0;j<rings[k].length-1;j++){
        const [mat,paint]=finish(k,j);
        tri(tip,rings[k][j],rings[k][j+1],mat,paint,undefined,(side<0)!==(k===0));
      }
    }
  }
  function shellPatch(side,z0,z1,a0,a1,gap,paint,mat){
    const at=(z,a)=>shellAt(z,side>0?a:Math.PI-a,gap);
    part++;
    for(let i=0;i<3;i++){
      const f=lerp(z0,z1,i/3),b=lerp(z0,z1,(i+1)/3);
      quad(at(f,a0),at(f,a1),at(b,a1),at(b,a0),mat,paint,undefined,side<0);
    }
  }
  for(const sign of [-1,1]){
    shellPatch(sign,-.655,-.610,-.17,.29,.004,'#222d31',tape);
    shellPatch(sign,-.643,-.620,-.07,.17,.006,'#65797d',metal);
    shellPatch(sign,-.638,-.626,-.012,.105,.008,'#252d32',plastic);
    for(const [a,z0,z1] of [[1.11,-.625,-.562],[.89,-.605,-.548],[.64,-.574,-.530]])
      shellPatch(sign,z0,z1,a,a+.074,.0027,'#273438',sole);
    shellPatch(sign,-.779,-.749,-.78,-.64,.0035,'#1b2a30',tape);
    shellPatch(sign,-.755,-.733,-.71,-.59,.0035,'#25363d',tape);
  }

  batch=suit;
  const packProfile=.76;
  const rig=[[-.409,0,.108,.079,.026,graphite],[-.368,0,.119,.129,.059,slate],
    [-.293,0,.130,.151,.088,slate],[-.164,0,.128,.154,.103,graphite],[-.035,0,.114,.144,.093,graphite],
    [.074,0,.099,.122,.074,graphite],[.128,0,.086,.083,.045,graphite]];
  loft(rig,{power:packProfile,n:28,material:tape,style(k,a,ps){
    if(Math.sin(a)<=.12 || a< -90)return {color:graphite};
    return {color:'#42535c',tex:ps.map(p=>uv(2,.5+p.x/.32,(p.z+.409)/.537))};
  }});
  function packHeight(x,z){
    const i=Math.max(0,rig.findIndex((r,i)=>i+1<rig.length&&z>=r[0]&&z<=rig[i+1][0]));
    const a=rig[i],b=rig[i+1],t=clamp((z-a[0])/(b[0]-a[0]),0,1);
    const w=lerp(a[3],b[3],t),h=lerp(a[4],b[4],t);
    return lerp(a[2],b[2],t)+h*Math.pow(Math.max(0,1-Math.pow(Math.abs(x)/w,2/packProfile)),packProfile/2);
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
    // A raised heel cup, wide forefoot and lifted toe support a rounded
    // rubber outsole with a clear profile in the near chase camera.
    const boot=[
      [.767,.226,.018,.047,.041,graphite],[.793,.233,.023,.056,.061,graphite],
      [.817,.239,.021,.061,.067,slate],[.845,.245,.014,.063,.064,graphite],
      [.873,.252,-.004,.061,.055,graphite],[.906,.259,-.014,.066,.048,'#4b5c62'],
      [.937,.267,-.021,.073,.044,slate],[.964,.271,-.022,.071,.039,graphite],
      [.984,.270,-.017,.058,.031,rubber],[.999,.268,-.012,.040,.023,rubber],
      [1.008,.267,-.008,.016,.013,rubber],
    ];
    loft(boot,{side:sign,n:24,power:.90,tilt:-.10,material:tape,style(k,a,ps){
      if(a< -90 && k===boot.length-1)return {color:'#293136',mat:sole};
      const level=Math.sin(a);
      if(level<-.56)return {color:k>=8?'#222b30':'#161f25',mat:sole};
      if(level<-.37)return {color:k<4?'#526264':'#636b65',mat:sole};
      if(k>=8 || (k===7 && level<.14))return {color:'#27333a',mat:sole};
      if(k>=3 && k<7 && level>.64)return {color:'#283940'};
      if(k<3 && level>.18)return {color:'#415257'};
      if(k>2 && k<7 && Math.abs(Math.cos(a))>.75 && level<.29)return {color:'#4b6467'};
    }});
    // Tongue and lace bars follow the shape instead of floating above the boot.
    function treadAt(z,a,gap){
      const k=Math.max(0,boot.findIndex((r,i)=>i<boot.length-1&&z>=r[0]&&z<=boot[i+1][0]));
      const p=boot[k],q=boot[k+1],t=clamp((z-p[0])/(q[0]-p[0]),0,1);
      const y=(lerp(p[4],q[4],t)+gap)*signedPow(Math.sin(a),.90);
      return v(sign*(lerp(p[1],q[1],t)+(lerp(p[3],q[3],t)+gap)*signedPow(Math.cos(a),.90)),
        lerp(p[2],q[2],t)+y,z+.10*y);
    }
    // The laces stay on the instep; the raised transverse tread clears the
    // rubber skin as the sole curves into the toe.
    for(const [i,z] of [.849,.866,.884,.903,.922].entries()){
      const angle=1.29-.013*i,other=Math.PI-angle,drop=i%2===0?.012:-.012;
      part++;
      quad(treadAt(z,angle,.0025),treadAt(z+drop,other,.0025),treadAt(z+drop+.0036,other,.0025),
        treadAt(z+.0036,angle,.0025),tape,'#8a9391',undefined,sign<0);
    }
    for(const z of [.830,.854,.882,.912,.942,.965,.983])for(const a of [-2.37,-1.70,-1.03]){
      part++;
      quad(treadAt(z,a,.003),treadAt(z,a+.29,.003),treadAt(z+.009,a+.26,.003),
        treadAt(z+.009,a+.035,.003),sole,'#384447',undefined,sign<0);
    }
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
    // Each arm and its inflatable panel share a closed cross-section.
    // Near the wrist the sleeve volume dominates; toward the body that
    // volume tapers into a thinner fabric envelope at the trailing seam.
    region='wing';
    function wing(u,t,bottom){
      const x=lerp(.147,.822,u);
      const bend=Math.sin(Math.PI*u);
      const sleeveZ=lerp(-.372,-.086,u)-.018*Math.sin(2*Math.PI*u);
      const sleeveY=lerp(.036,.034,u)+.023*bend*bend*(1-.6*u);
      const sleeveDepth=lerp(.091,.045,u)+.006*Math.sin(2*Math.PI*u);
      const sleeveHeight=lerp(.088,.043,u)+.016*bend*(1-u);
      const trailing=lerp(.634,-.040,u)+.075*Math.sin(Math.PI*u);
      const z=lerp(sleeveZ-sleeveDepth,trailing,t);
      const thickness=Math.max(0,1-((z-sleeveZ)/sleeveDepth)**2);
      const section=Math.sin(Math.PI*t), inner=1-smoothstep(u,.64,1);
      const fabric=.045*section*inner*(1-.40*t);
      const height=t>0&&t<1?Math.hypot(sleeveHeight*Math.sqrt(thickness),fabric):0;
      const seam=.0028*section*inner*Math.cos(12*Math.PI*u+.78*t);
      const middle=sleeveY-.065*t*inner+seam;
      return v(sign*x,middle+height*(bottom?-.88:1),z);
    }
    const span=25, chord=[0,.028,.066,.11,.17,.245,.35,.49,.635,.775,.895,.965,1];
    part++;
    for(const bottom of [false,true]){
      const chart=bottom?3:0;
      for(let i=0;i<span;i++)for(let j=0;j<chord.length-1;j++){
        const us=[i/span,i/span,(i+1)/span,(i+1)/span];
        const ts=[chord[j],chord[j+1],chord[j+1],chord[j]];
        const paint=ts[0]<.16?graphite:bottom?'#a75843':orange;
        quad(...us.map((u,k)=>wing(u,ts[k],bottom)),fabric,paint,us.map((u,k)=>uv(chart,u,ts[k])),
          bottom!==(sign<0));
      }
    }
    for(let j=1;j<chord.length-2;j++){
      const a=chord[j],b=chord[j+1];
      quad(wing(1,a,false),wing(1,a,true),wing(1,b,true),wing(1,b,false),tape,graphite,undefined,sign>0);
    }
    region='arm';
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
          vec4 clothTexel=texture2D(map,vMapUv);
          diffuseColor.rgb=mix(diffuseColor.rgb,clothTexel.rgb,vTailoring.z);
        #endif`)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        #ifdef USE_MAP
          // The atlas alpha carries seam height, independent of suit coverage.
          // Use a screen-space surface gradient so it follows the wing morphs.
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          vec3 tx=cross(dy,normal),ty=cross(normal,dx);
          float det=dot(dx,tx)*faceDirection;
          float h=clothTexel.a;
          vec3 relief=tx*dFdx(h)+ty*dFdy(h);
          if(vTailoring.z>.5 && abs(det)>1e-8){
            normal=normalize(abs(det)*normal-sign(det)*.0031*relief);
          }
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
        irradiance+=PI*mix(vec3(.17,.18,.18),vec3(.48,.55,.62),nWorld.y*.5+.5);
        vec3 reflectedRay=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
        float horizon=smoothstep(-.16,.19,reflectedRay.y);
        radiance+=mix(vec3(.08,.11,.12),vec3(.62,.76,.91),horizon);
        float visor=(1.0-smoothstep(.117,.19,vTailoring.x))*smoothstep(.35,.50,vTailoring.y);
        float grazing=pow(1.0-clamp(dot(geometryNormal,geometryViewDir),0.0,1.0),3.0);
        radiance+=visor*mix(vec3(.025,.032,.039),vec3(.10,.19,.27),horizon)*(.55+.45*grazing);
        iblIrradiance+=vec3(.42,.48,.54)*PI;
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
    const h=loadedHarness(flight),p=cloth.morphTargetInfluences;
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
