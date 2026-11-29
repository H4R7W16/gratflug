import * as THREE from './vendor/three.module.js';
import {setCourseLight} from './course-sky.mjs';

const {clamp,lerp,smoothstep}=THREE.MathUtils;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const orange='#df5e32', lightOrange='#f18143', graphite='#273640', slate='#40505a',
  shell='#cdcfc8', webbing='#303b40', rubber='#29323a', piping='#d3c2a5';
const fabric=[.79,0], tape=[.84,0], plastic=[.35,.04], glass=[.115,.52], metal=[.30,.72], sole=[.92,0];
const islands=[[4,4,504],[516,4,504],[4,516,504],[516,516,248],[772,516,248],[516,772,248],[772,772,248]];
function uv(chart,u,t){
  const [x,y,n]=islands[chart];
  return [(x+.5+(n-1)*clamp(u,0,1))/1024,1-(y+.5+(n-1)*clamp(t,0,1))/1024];
}

const shoulders=[.180,.090,-.323], grips=[.86,.035,-.073];
const angles=new THREE.Euler();
const brakeEnd=8, brakeMid=10, morphCount=12;
const anchorOffsets=Array.from({length:morphCount},()=>v(0,0,0));
const legSections=[
  [.123,.089,-.032,.092,.091,graphite],[.205,.106,-.049,.099,.10,orange],[.323,.129,-.074,.097,.088,orange],
  [.432,.162,-.085,.078,.074,graphite],[.494,.179,-.078,.071,.07,graphite],[.549,.190,-.057,.072,.075,slate],
  [.656,.210,-.025,.069,.070,orange],[.758,.230,.006,.052,.057,orange],[.818,.246,.021,.051,.050,graphite],
];
const hangingLegs=[
  [.089,-.032],[.106,-.043],[.127,-.067],[.146,-.094],[.159,-.107],
  [.167,-.099],[.174,-.072],[.180,-.036],[.184,-.016],
];
// Preserve the length of each thigh and calf segment as its angle changes.
const hangingDepths=[legSections[0][0]];
for(let i=1;i<legSections.length;i++){
  const [z,x,y]=legSections[i], [prevZ,prevX,prevY]=legSections[i-1];
  const [hx,hy]=hangingLegs[i], [prevHX,prevHY]=hangingLegs[i-1];
  const lengthSquared=(z-prevZ)**2+(x-prevX)**2+(y-prevY)**2;
  hangingDepths.push(hangingDepths[i-1]+Math.sqrt(lengthSquared-(hx-prevHX)**2-(hy-prevHY)**2));
}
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
  const pitch=lerp(clamp(f?.pitch??0,-1.12,.75)*.76,1.41,h)+swing;
  return angles.set(pitch,0,-clamp(f?.roll??0,-1.38,1.38)*(1-.82*h));
}

function smoothCurve(points,t) {
  const at=clamp(t,0,1)*(points.length-1),i=Math.min(Math.floor(at),points.length-2),w=at-i;
  return lerp(points[i],points[i+1],w);
}

// Shape each leg about its centre line. Moving the centres together must
// not shrink the padded leg cross sections or move the boots off the ankles.
function legSection(z) {
  const index=legSections.findIndex(row=>row[0]>=z);
  const upper=index<0?legSections.length-1:Math.max(1,index);
  const a=legSections[upper-1],b=legSections[upper];
  const t=clamp((z-a[0])/(b[0]-a[0]),0,1);
  const [xa,ya]=hangingLegs[upper-1], [xb,yb]=hangingLegs[upper];
  const depthShift=lerp(hangingDepths[upper-1]-a[0],hangingDepths[upper]-b[0],t);
  return [lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(xa,xb,t),lerp(ya,yb,t),depthShift];
}

function hangLeg(p,out,side) {
  const [centerX,centerY,x,y,depthShift]=legSection(p.z);
  return out.set(side*(x-centerX),y-centerY,depthShift);
}

function looseLegFabric(p,out){
  const [centerX,centerY,x,y,depthShift]=legSection(p.z);
  const span=clamp(Math.abs(p.x)/centerX,0,1);
  // Both halves keep the same centre seam and follow the two legs at their edges.
  const slack=smoothstep(p.z,.27,.49)*(1-span*span);
  const crease=slack*(.010*Math.cos(span*10-p.z*14)+.005*Math.sin(p.z*22));
  const hemFold=.040*smoothstep(p.z,.64,.83)*(1-.35*span*span);
  return out.set(p.x*(x/centerX-1),y-centerY+crease,depthShift-.012*slack-hemFold);
}

const armStationX=[.160,.249,.354,.369,.340,.318];
const armStationY=[.046,.010,-.068,-.101,-.112,-.091];
const armStationZ=[-.365,-.312,-.265,-.340,-.480,-.637];
const sleeveCenterY=[.040,.062,.053,.041,.035];

function elbowCurve(points,t){
  const at=clamp(t,0,1)*(points.length-1);
  const i=Math.min(Math.floor(at),points.length-2), u=at-i;
  const a=points[i], b=points[i+1];
  const incoming=i===0?b-a:(b-points[i-1])*.5;
  const outgoing=i+2===points.length?b-a:(points[i+2]-a)*.5;
  return lerp(a,b,smoothstep(u,0,1))+u*(1-u)*((1-u)*incoming-u*outgoing);
}

function hangingSleeve(p,x,side,r,centerZ,aft,isWing,out){
  const dx=elbowCurve(armStationX,r+.012)-elbowCurve(armStationX,r-.012);
  const dz=elbowCurve(armStationZ,r+.012)-elbowCurve(armStationZ,r-.012);
  const length=Math.hypot(dx,dz);
  const extension=Math.max(0,x-grips[0]);
  const cross=p.z-centerZ;
  const armX=elbowCurve(armStationX,r)+(dx*extension-dz*cross)/length;
  const armY=elbowCurve(armStationY,r)+p.y-smoothCurve(sleeveCenterY,r);
  const armZ=elbowCurve(armStationZ,r)+(dz*extension+dx*cross)/length;
  // The vented fabric hangs in folds beside the torso as the hands go up.
  const slack=isWing?smoothstep(aft,.036,.32):0;
  const fold=Math.sin(p.z*34+r*9)*.008*slack;
  return out.set(side*lerp(armX,.140+.028*r+fold,slack)-p.x,
    lerp(armY,.036+fold,slack)-p.y,
    lerp(armZ,clamp(p.z*.57-.046,-.374,.212),slack)-p.z);
}

// Boots point back in the wing posture. Under a loaded harness the ankle
// flexes so the forefoot points forward and the outsole faces the ground.
function hangFoot(p,full,midCorrection,side){
  const ankleZ=.814,ankleY=.014;
  const flex=smoothstep(p.z,.778,.868);
  full.lerp(hangLeg(v(side*.242,ankleY,ankleZ),midCorrection,side),flex);
  const y=p.y-ankleY,z=p.z-ankleZ;
  const angle=1.12*flex;
  const endY=(Math.cos(angle)-1)*y-Math.sin(angle)*z;
  const endZ=Math.sin(angle)*y+(Math.cos(angle)-1)*z;
  const halfY=(Math.cos(angle/2)-1)*y-Math.sin(angle/2)*z;
  const halfZ=Math.sin(angle/2)*y+(Math.cos(angle/2)-1)*z;
  full.y+=endY;
  full.z+=endZ;
  midCorrection.set(0,halfY-endY*.5,halfZ-endZ*.5);
}

// Bend the suspended forearm towards the brake stroke without shrinking it.
// The midpoint corrects the chord of the rotation, as at the ankle.
function brakeSleeve(p,seat,r,aft,isWing,sign,full,mid){
  const flex=smoothstep(r,.48,.77)*(isWing?1-smoothstep(aft,.02,.25):1);
  if(flex===0)return;
  const y=p.y+seat.y-elbowCurve(armStationY,.60);
  const z=p.z+seat.z-elbowCurve(armStationZ,.60);
  const angle=1.48*flex;
  const cos=Math.cos(angle)-1,sin=Math.sin(angle);
  full.set(sign*.083*flex,y*cos+z*sin,z*cos-y*sin);
  const halfCos=Math.cos(angle/2)-1,halfSin=Math.sin(angle/2);
  mid.set(0,y*halfCos+z*halfSin-.5*full.y,z*halfCos-y*halfSin-.5*full.z);
}

// Deform a cross section around the arm's own centre line, preserving the fitted
// glove and sleeve radius. The aft fabric folds toward that sleeve when the wing closes.
function offsets(p,region,targets=Array.from({length:morphCount},()=>v(0,0,0)),legSide=0) {
  const x=Math.abs(p.x),sign=Math.sign(p.x), isWing=region==='wing',isArm=isWing||region==='arm';
  for(const target of targets)target.set(0,0,0);
  if(region==='leg'||region==='foot')hangLeg(p,targets[4],legSide);
  if(region==='tail')looseLegFabric(p,targets[4]);
  if(region==='foot')hangFoot(p,targets[4],targets[7],legSide);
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
  hangingSleeve(p,x,sign,r,centerZ,aft,isWing,targets[4]);
  brakeSleeve(p,targets[4],r,aft,isWing,sign,targets[brakeEnd+side],targets[brakeMid+side]);
  return targets;
}

// Solve the existing sleeve morphs at the glove centre. This keeps the cloth,
// glove and parachute brake socket on the same tracked shoulder-to-hand ray.
const gripDelta=offsets(v(...grips),'arm');
const sleeveOrigin=[.20,.045,-.355], sleeveLength=grips[0]-sleeveOrigin[0];
const socketWeights=new Float64Array(morphCount);
function setArmMorphs(weights,wings,k,h,defaultOpen,canopy){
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
  const brake=clamp(canopy?.[side+'Brake']??0,0,1);
  weights[brakeEnd+k]=h*brake;
  weights[brakeMid+k]=h*4*brake*(1-brake);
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
    setArmMorphs(socketWeights,wings,k,h,.65,flight?.canopy);
    out.addScaledVector(d[k],socketWeights[k]).addScaledVector(d[k+2],socketWeights[k+2])
      .addScaledVector(d[k+5],socketWeights[k+5]).addScaledVector(d[4],h)
      .addScaledVector(d[brakeEnd+k],socketWeights[brakeEnd+k])
      .addScaledVector(d[brakeMid+k],socketWeights[brakeMid+k]);
  }
  return out.applyEuler(poseAngles(flight,h));
}

// The model origin is at the base of the skull. Its corresponding joint
// sits in the suit collar and travels with the shoulders.
const neckPivot = v(0,.078,-.575);
const helmetOrigin = v(0,.089,-.633);
const helmetCoverage = .35;

function geometryBuffers(withMorphs) {
  return {pos:[],col:[],uvs:[],surface:[],indices:[],smoothIds:[],smoothMap:new Map(),points:new Map(),
    morph:withMorphs ? Array.from({length:morphCount},()=>[]) : null};
}

function pilotGeometries(){
  const suit=geometryBuffers(true), head=geometryBuffers(false), colors=new Map();
  let batch=suit;
  let region='body',part=0,legSide=0;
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
    if(morph)offsets(p,region,undefined,legSide).forEach((d,j)=>morph[j].push(d.x,d.y,d.z));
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
  // A close-fitting collar under the helmet blends into the upper torso.
  const torso=[
    [-.583,0,.075,.052,.044,graphite],[-.551,0,.061,.060,.049,graphite],
    [-.514,0,.046,.082,.059,orange],[-.47,0,.032,.134,.09,orange],[-.402,0,.029,.224,.111,orange],
    [-.31,0,.023,.222,.133,orange],[-.15,0,.004,.202,.129,orange],[.00,0,-.017,.166,.11,graphite],
    [.14,0,-.026,.174,.105,graphite],[.24,0,-.041,.181,.105,orange],[.335,0,-.049,.138,.07,graphite],
  ];
  loft(torso,{n:22});
  function chest(x,z,gap=.006){
    const j=torso.findIndex(row=>row[0]>=z), a=torso[j-1], b=torso[j];
    const t=(z-a[0])/(b[0]-a[0]);
    const width=lerp(a[3],b[3],t), depth=lerp(a[4],b[4],t);
    return v(x,lerp(a[2],b[2],t)-depth*Math.sqrt(Math.max(0,1-(x/width)**2))-gap,z);
  }
  function chestTape(from,to,z,width,paint,gap=.007,steps=8,material=tape){
    part++;
    for(let i=0;i<steps;i++){
      const a=lerp(from,to,i/steps), b=lerp(from,to,(i+1)/steps);
      quad(chest(a,z-width,gap),chest(b,z-width,gap),chest(b,z+width,gap),chest(a,z+width,gap),material,paint);
    }
  }
  // Chest restraint and main lift webbing sit over the suit at the front.
  chestTape(-.145,.145,-.227,.012,webbing);
  chestTape(-.035,.016,-.227,.015,'#46575c',.013,2,plastic);
  chestTape(-.029,-.021,-.227,.011,'#788789',.016,1,metal);
  // Upright head sections put the volume over the forehead and the back
  // of the skull. The visor follows the curved opening between brow and jaw.
  batch=head;
  const shellPart=++part;
  const headSections=[
    [.050,-.620,.050,.081,.058],[.065,-.630,.072,.114,.073],
    [.084,-.641,.092,.137,.087],[.105,-.650,.104,.145,.097],
    [.125,-.653,.109,.142,.105],[.148,-.656,.115,.131,.114],
    [.173,-.658,.122,.120,.120],[.204,-.658,.123,.118,.124],
    [.231,-.655,.119,.114,.122],
    [.255,-.652,.110,.103,.112],[.278,-.648,.093,.082,.091],
    [.293,-.644,.067,.061,.064],[.302,-.641,.042,.040,.039],
    [.306,-.640,.020,.022,.021],
  ];
  const visorEnd=1.47;
  const azimuths=[...Array.from({length:13},(_,i)=>i*visorEnd/12),
    visorEnd+.068,...Array.from({length:7},(_,i)=>lerp(visorEnd+.155,Math.PI,i/6))];
  function helmetAt(y,a,side,offset=0){
    const hi=Math.max(1,headSections.findIndex(row=>row[0]>=y));
    const first=headSections[hi-1], last=headSections[hi];
    const t=clamp((y-first[0])/(last[0]-first[0]),0,1);
    const axis=lerp(first[1],last[1],t);
    const cosine=Math.cos(a), depth=cosine>=0?3:4;
    const chin=smoothstep(y,.058,.087)*(1-smoothstep(y,.108,.138));
    const face=1-smoothstep(a,.55,1.13);
    const x=(lerp(first[2],last[2],t)+offset)*Math.sin(a)**(1-.085*chin);
    // The faceted lower shell projects ahead of the shallower visor.
    const arc=cosine>0?cosine**lerp(.66,.44,chin):cosine;
    const bumper=.009*chin*face;
    return v(side*x,y,axis-(lerp(first[depth],last[depth],t)+offset)*arc-bumper);
  }
  const visorRelief=[-.007,.0023,0,.0012,.0019,.0033,.0037,.0032,.0019,.0009,0,0,0,0];
  function helmetColumn(a,side){
    const temple=smoothstep(a,.93,visorEnd);
    // The lower rim rises behind the jaw to clear the nape when looking up.
    const jaw=.054+.043*smoothstep(a,.72,2.05)+.007*smoothstep(a,2.05,Math.PI);
    const lower=.128+.014*smoothstep(a,.40,1.02)+.035*temple;
    const upper=.231+.004*Math.cos(a)-.029*temple;
    const brow=upper+.0055;
    const levels=[jaw,jaw+.008,lerp(jaw,lower,.49),lower-.0054,
      lower,lerp(lower,upper,.28),lerp(lower,upper,.54),lerp(lower,upper,.79),upper,
      brow,lerp(brow,.306,.26),lerp(brow,.306,.53),lerp(brow,.306,.81),.306];
    const face=1-smoothstep(a,visorEnd,visorEnd+.15);
    return levels.map((y,i)=>helmetAt(y,a,side,visorRelief[i]*(i>1?face:1)));
  }
  function helmetPanel(zone,front,a){
    if(front && zone>=4 && zone<8)return [glass,'#2c424e'];
    if(front && (zone===3 || zone===8))return [sole,'#1a242a'];
    if(zone===0)return [tape,'#263238'];
    if(zone===2 && a<.36)return [plastic,'#6c7b7f'];
    if(zone===10 && a>1.83 && a<2.32)return [plastic,'#a75a41'];
    return [plastic,shell];
  }
  for(const side of [-1,1]){
    const lastPart=part;
    part=shellPart;
    const columns=azimuths.map(a=>helmetColumn(a,side));
    for(let j=0;j<columns.length-1;j++){
      const front=azimuths[j+1]<=visorEnd;
      const angle=(azimuths[j]+azimuths[j+1])*.5;
      for(let k=0;k<visorRelief.length-1;k++){
        const [mat,paint]=helmetPanel(k,front,angle);
        quad(columns[j][k],columns[j+1][k],columns[j+1][k+1],columns[j][k+1],mat,paint,undefined,side>0);
      }
    }
    const crown=visorRelief.length-1;
    for(const [row,center,paint] of [[0,v(0,.106,-.626),'#222b30'],[crown,v(0,.309,-.640),shell]]){
      for(let j=0;j<columns.length-1;j++){
        tri(center,columns[j][row],columns[j+1][row],plastic,paint,undefined,(side<0)!==(row===crown));
      }
    }
    part=lastPart;
    // The hinge sits at the end of the visor. A shallow press-fit ring and
    // screw locate the glass without a protruding rectangular plate.
    for(const [radius,raise,paint,mat] of [[1,.0068,'#273238',plastic],[.52,.0084,'#667477',metal]]){
      part++;
      const hinge=(a,y)=>helmetAt(y,a,side,raise);
      const a=1.428,y=.194,center=hinge(a,y);
      for(let i=0;i<10;i++){
        const p=i*Math.PI/5,q=(i+1)*Math.PI/5;
        tri(center,hinge(a+.084*radius*Math.cos(p),y+.014*radius*Math.sin(p)),
          hinge(a+.084*radius*Math.cos(q),y+.014*radius*Math.sin(q)),mat,paint,undefined,side>0);
      }
    }
    for(const [y,length] of [[.094,.185],[.107,.241]]){
      part++;
      for(let i=0;i<4;i++){
        const a=length*i/4,b=length*(i+1)/4;
        quad(helmetAt(y,a,side,.0032),helmetAt(y,b,side,.0032),
          helmetAt(y+.0035,b,side,.0037),helmetAt(y+.0035,a,side,.0037),sole,'#222b30',undefined,side>0);
      }
    }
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
    legSide=sign;
    rigTape([sign*.114,-.330],[sign*.121,-.147],.006,'#687678');
    rigTape([sign*.121,-.147],[sign*.094,.055],.006,'#626f71');
    rigTape([sign*.111,-.328],[sign*.117,-.147],.003,'#29373d');
    rigTape([sign*.117,-.147],[sign*.090,.055],.003,'#29373d');
    const strap=[[-.423,.164],[-.402,.172],[-.31,.147],[-.227,.134],[-.15,.130],
      [-.060,.125],[0,.120],[.081,.124],[.14,.132]];
    part++;
    for(let i=0;i<strap.length-1;i++){
      const [z,x]=strap[i], [nextZ,nextX]=strap[i+1],w=.017;
      quad(chest(sign*(x-w),z,.009),chest(sign*(x+w),z,.009),
        chest(sign*(nextX+w),nextZ,.009),chest(sign*(nextX-w),nextZ,.009),tape,webbing,undefined,sign<0);
    }
    // Sewn shoulder and flank webbing anchor the container to the wearer.
    band([[.153*sign,.112,-.438],[.180*sign,.099,-.382],[.180*sign,.095,-.321],[.170*sign,.104,-.26],[.156*sign,.097,-.16]],.018,webbing);
    band([[.149*sign,.114,-.436],[.174*sign,.102,-.382],[.174*sign,.097,-.321],[.164*sign,.107,-.26]],.0026,piping);
    const hx=shoulders[0]*sign,hy=shoulders[1],hz=shoulders[2];
    band([[hx,hy+.010,hz-.025],[hx,hy+.014,hz-.012],[hx,hy+.014,hz+.011],[hx,hy+.010,hz+.023]],.021,'#879695',metal);
    band([[hx,hy+.017,hz-.010],[hx,hy+.017,hz+.010]],.014,webbing);
    region='leg';
    loft(legSections,{side:sign,n:20,style(k,a,ps,circ){
      if(!circ)return;
      return {tex:ps.map((p,i)=>uv(5,circ[i],(p.z-.123)/.695))};
    }});
    part++;
    const start=legSections[1],end=legSections[2];
    const thighLoop=(z,a)=>{
      const t=(z-start[0])/(end[0]-start[0]);
      const x=lerp(start[1],end[1],t), y=lerp(start[2],end[2],t);
      return v(sign*(x+(lerp(start[3],end[3],t)+.004)*Math.cos(a)),
        y+(lerp(start[4],end[4],t)+.004)*Math.sin(a),z);
    };
    for(let i=0;i<20;i++){
      const a=2*Math.PI*i/20-Math.PI/2,b=2*Math.PI*(i+1)/20-Math.PI/2;
      quad(thighLoop(.218,a),thighLoop(.218,b),thighLoop(.255,b),thighLoop(.255,a),tape,webbing,undefined,sign<0);
    }
    region='foot';
    // The gaiter follows the ankle into a narrow flight shoe. The sole
    // stays low over the instep and rounds into the off-centre toe box.
    const boot=[
      [.757,.229,.042,.057,-.038],[.781,.234,.047,.072,-.040],
      [.812,.242,.050,.068,-.040],[.842,.249,.054,.051,-.044],
      [.873,.254,.056,.039,-.054],[.902,.258,.061,.027,-.066],
      [.933,.259,.062,.021,-.070],[.962,.258,.053,.017,-.065],
      [.984,.255,.043,.012,-.058],[1.000,.253,.031,.003,-.050],
      [1.012,.250,.016,-.013,-.039],
    ];
    function shoeAt(z,a,gap=0){
      const row=Math.max(1,boot.findIndex(p=>p[0]>=z));
      const first=boot[row-1], last=boot[row];
      const t=clamp((z-first[0])/(last[0]-first[0]),0,1);
      const mid=lerp(first[1],last[1],t), breadth=lerp(first[2],last[2],t);
      const top=lerp(first[3],last[3],t), bottom=lerp(first[4],last[4],t);
      const sin=Math.sin(a),cos=Math.cos(a),edge=lerp(bottom,top,.36);
      const arch=1-(cos>0?.12*Math.exp(-Math.pow((z-.861)/.027,2)):0);
      const instep=smoothstep(z,.797,.915);
      const x=(breadth*arch*lerp(1,.89,instep)+gap)*signedPow(cos,.89);
      const y=sin>0?lerp(edge,top+gap,sin**.9):lerp(edge,bottom-gap,(-sin)**.46);
      const toeRoll=.011*smoothstep(z,.935,1.012)*Math.abs(cos)**1.4;
      // Plantar flexion presents the underside of the shoe to the sky.
      return v(sign*(mid-x),edge-(y-edge)*lerp(1,.77,instep),z+.065*(y-edge)-toeRoll);
    }
    function shoePanel(z,a){
      const angle=Math.sin(a);
      if(angle<-.56)return [sole,z<.803?'#232d31':'#182124'];
      if(angle<-.33)return [sole,'#455254'];
      if(z>.957)return [sole,'#293238'];
      if(z>.912)return [tape,angle>.59?'#465257':'#303d42'];
      if(z<.843)return [fabric,angle>.2?orange:'#8e4638'];
      return [fabric,angle>.24?'#b95639':'#663e36'];
    }
    const sectors=24, bootAngle=i=>-Math.PI/2+2*Math.PI*i/sectors;
    part++;
    for(let k=0;k<boot.length-1;k++)for(let j=0;j<sectors;j++){
      const z=boot[k][0],next=boot[k+1][0],a=bootAngle(j),b=bootAngle(j+1);
      const [mat,paint]=shoePanel((z+next)*.5,(a+b)*.5);
      quad(shoeAt(z,a),shoeAt(z,b),shoeAt(next,b),shoeAt(next,a),mat,paint,undefined,sign<0);
    }
    for(const k of [0,boot.length-1]){
      const [z,x,,top,bottom]=boot[k];
      const middle=v(sign*x,lerp(bottom,top,.36),z+(k===0?0:.002));
      for(let j=0;j<sectors;j++){
        tri(middle,shoeAt(z,bootAngle(j)),shoeAt(z,bootAngle(j+1)),sole,graphite,undefined,(sign<0)!==(k===0));
      }
    }
    // Short tread lugs sit in pads across the heel and forefoot. A
    // narrow flex channel at the arch separates the two.
    for(const z of [.805,.829,.899,.922,.944,.967])for(const a of [-2.36,-1.76,-1.17]){
      part++;
      quad(shoeAt(z,a,.003),shoeAt(z,a+.30,.003),shoeAt(z+.010,a+.27,.003),
        shoeAt(z+.010,a+.035,.003),sole,'#414b4c',undefined,sign<0);
    }
    // Sample the instep across the curved upper so the laces stay above it.
    for(const [z,skew] of [[.881,.008],[.902,-.008],[.924,.008]]){
      part++;
      for(let i=0;i<3;i++){
        const u=i/3,next=(i+1)/3;
        const a=lerp(1.07,Math.PI-1.07,u),b=lerp(1.07,Math.PI-1.07,next);
        const start=z+skew*u,end=z+skew*next;
        quad(shoeAt(start,a,.0041),shoeAt(end,b,.0041),shoeAt(end+.0038,b,.0041),
          shoeAt(start+.0038,a,.0041),tape,'#718081',undefined,sign<0);
      }
    }
    region='tail';
    function tail(u,t){
      const x=(.085+.159*t)*u;
      const y=-.063+.086*t+.025*Math.sin(Math.PI*t)*(1-u*u)
        +.0017*Math.sin(Math.PI*t)*Math.pow(Math.sin(Math.PI*u*3),2);
      return v(sign*x,y,.265+.547*t+.017*u*u*t);
    }
    part++;
    for(let i=0;i<10;i++)for(let j=0;j<10;j++){
      const us=[i/10,i/10,(i+1)/10,(i+1)/10],ts=[j/10,(j+1)/10,(j+1)/10,j/10];
      quad(...us.map((u,k)=>tail(u,ts[k])),fabric,orange,us.map((u,k)=>uv(1,.5+sign*u*.5,ts[k])),sign<0);
    }
    region='wing';
    function wing(u,t,lower=false){
      const x=.16+.656*u;
      const front=smoothCurve([-.379,-.332,-.238,-.161,-.085],u);
      const aft=.641-.746*u+.072*Math.sin(Math.PI*u)-.019*Math.sin(2*Math.PI*u);
      const section=Math.sin(Math.PI*t);
      const tight=1-smoothstep(u,.77,1);
      const thickness=section*(.071-.036*u)*tight*(1.15-.42*t);
      const ribs=.0028*section*Math.cos(u*12*Math.PI+.6*t)*tight;
      const camber=.013+.019*u-.040*t*(1-u)+.014*section+ribs;
      return v(sign*x,camber+thickness*(lower?-.46:.54),lerp(front,aft,t));
    }
    part++;
    const spanSteps=24, upperSteps=11, lowerSteps=6;
    for(let i=0;i<spanSteps;i++)for(let j=0;j<upperSteps;j++){
      const us=[i/spanSteps,i/spanSteps,(i+1)/spanSteps,(i+1)/spanSteps];
      const ts=[j/upperSteps,(j+1)/upperSteps,(j+1)/upperSteps,j/upperSteps];
      quad(...us.map((u,k)=>wing(u,ts[k])),fabric,orange,us.map((u,k)=>uv(0,u,ts[k])),sign<0);
    }
    part++;
    for(let i=0;i<spanSteps;i++)for(let j=0;j<lowerSteps;j++){
      const us=[i/spanSteps,i/spanSteps,(i+1)/spanSteps,(i+1)/spanSteps];
      const ts=[j/lowerSteps,(j+1)/lowerSteps,(j+1)/lowerSteps,j/lowerSteps];
      const paint=j===0?'#b65232':j===5?'#9f4c34':'#c76340';
      quad(...us.map((u,k)=>wing(u,ts[k],true)),fabric,paint,undefined,sign>0);
    }
    region='arm';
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
    const seatNormals=normals(morph[4]);
    const loadedNormals=(delta,weight=1,correction)=>normals(morph[4].map((d,i)=>d+weight*delta[i]+(correction?.[i]??0)));
    const brakeNormals=[loadedNormals(morph[brakeEnd]),loadedNormals(morph[brakeEnd+1])];
    geometry.morphAttributes.normal=morph.map((delta,target)=>{
      if(target>=brakeMid){
        const side=target-brakeMid;
        const half=loadedNormals(morph[brakeEnd+side],.5,delta);
        return attribute(half.map((n,i)=>n-.5*(seatNormals[i]+brakeNormals[side][i])),3);
      }
      if(target>=brakeEnd)return attribute(brakeNormals[target-brakeEnd].map((n,i)=>n-seatNormals[i]),3);
      if(target===7){
        const half=normals(delta.map((d,i)=>d+.5*morph[4][i]));
        return attribute(half.map((n,i)=>n-.5*(seatNormals[i]+normal[i])),3);
      }
      const pose=target===4?seatNormals:normals(delta);
      return attribute(pose.map((n,i)=>n-normal[i]),3);
    });
    geometry.boundingSphere=new THREE.Sphere(v(0,0,.08),1.38);
  }else{
    geometry.translate(-helmetOrigin.x,-helmetOrigin.y,-helmetOrigin.z);
    geometry.scale(.93,.92,.94);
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
        float visor=(1.0-smoothstep(.117,.19,vTailoring.x))*smoothstep(.35,.50,vTailoring.y);
        float grazing=pow(1.0-clamp(dot(geometryNormal,geometryViewDir),0.0,1.0),3.0);
        float skyDistance=(reflectedRay.y-.16)*4.5;
        float skyBand=exp(-skyDistance*skyDistance);
        radiance+=visor*(mix(vec3(.025,.035,.042),vec3(.17,.23,.26),horizon)
          +skyBand*vec3(.068,.087,.10))*(.52+.48*grazing);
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
    const h=loadedHarness(flight),p=cloth.morphTargetInfluences;
    setArmMorphs(p,wings,0,h,.55,flight?.canopy);
    setArmMorphs(p,wings,1,h,.55,flight?.canopy);
    p[4]=h;
    // A midpoint correction keeps the ankle curve rounded between the two poses.
    p[7]=4*h*(1-h);
    cloth.rotation.copy(poseAngles(flight,h));
    // The joint travels with the shoulders. Resolve the physical gaze in the
    // rig's heading frame, so torso pitch and bank cannot scale the head motion.
    helmet.position.copy(neckPivot);
    helmet.position.z+=.024*h;
    helmet.position.applyQuaternion(cloth.quaternion);
    helmet.rotation.copy(cloth.rotation);
    const restingPitch=lerp(cloth.rotation.x+.08,-.07,h);
    helmet.rotation.x=Number.isFinite(wings?.headPitchDegrees)
      ? THREE.MathUtils.degToRad(wings.headPitchDegrees) : restingPitch;
    if(Number.isFinite(wings?.headRollDegrees))helmet.rotation.z=-THREE.MathUtils.degToRad(wings.headRollDegrees);
  }
  function setVisibility(inView, transparency, outsideSuit=false) {
    material.opacity = 1 - clamp(transparency, 0, 100) / 100;
    helmet.material.opacity = material.opacity * (outsideSuit?1:helmetCoverage);
    mesh.visible = inView && material.opacity > 0;
  }
  update();return {mesh,update,setVisibility};
}
