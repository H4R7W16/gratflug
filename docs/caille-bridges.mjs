// Historical bridge configuration before the 2026 maintenance project.
// IGN BD TOPO supplies the axes; the LiDAR HD surface refines deck elevations.
// Source identifiers, survey precision and simplifications are recorded in scripts/build-caille-bridges.md.
const pt=(x,d,y)=>({x,d,y});
const sectionFaces=n=>{
  const faces=[Array.from({length:n},(_,i)=>i),Array.from({length:n},(_,i)=>i+n)];
  for(let i=0;i<n;i++){const j=(i+1)%n;faces.push([i,j,n+j,n+i]);}
  return faces;
};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{const m=Math.hypot(...v);return v.map(x=>x/m);};

function makeFrame(id,name,axis,centre,forward,span,width){
  const length=Math.hypot(...forward),ux=forward[0]/length,ud=forward[1]/length;
  const local=(x,d)=>[(x-centre.x)*ux+(d-centre.d)*ud,(x-centre.x)*ud-(d-centre.d)*ux];
  const controls=axis.map(({x,d,y})=>[...local(x,d),y]);
  function sample(s){
    let i=1;while(i<controls.length-1&&s>controls[i][0])i++;
    const a=controls[i-1],b=controls[i],t=Math.max(0,Math.min(1,(s-a[0])/(b[0]-a[0])));
    return [a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
  }
  function point(s,v,h){
    const [side,y]=sample(s);
    return pt(centre.x+s*ux+(v+side)*ud,centre.d+s*ud-(v+side)*ux,y+h);
  }
  return {id,name,a:axis[0],b:axis.at(-1),span,width,local,point,controls,sample,solids:[]};
}

const charles=makeFrame('charles-albert','Charles-Albert',[
  pt(-36,-91.8,660.3),pt(-27.9,-38.9,660.7),pt(-21.6,3.1,660.94),
  pt(-15.3,42.9,660.7),pt(-11.1,69.9,660.5),pt(-7.2,98,660.3),
],pt(-21.6,3.1,0),[28.8,189.8],192,6);
const caquot=makeFrame('caquot','Caquot',[
  pt(51.2,-119.2,660.4),pt(46.6,-99.1,660.5),pt(45.3,-72.4,660.6),
  pt(40.6,-.9,660.71),pt(33,107.3,660.5),
],pt(40.85,-4.2,0),[-12.3,179.7],137.5,9);
export const cailleBridges=Object.freeze([charles,caquot]);

// Each convex solid supplies its own visible faces and collision half-spaces.
// World-space bounds reject the full bridge before testing individual pieces.
function hull(bridge,part,color,ringA,ringB,collides=true){
  const vertices=[...ringA,...ringB].map(([s,v,h])=>{
    const p=bridge.point(s,v,h);return [p.x,p.y,p.d];
  });
  const low=[0,1,2].map(i=>Math.min(...vertices.map(p=>p[i])));
  const high=[0,1,2].map(i=>Math.max(...vertices.map(p=>p[i])));
  const inside=vertices.reduce((p,v)=>p.map((k,i)=>k+v[i]/vertices.length),[0,0,0]);
  const planes=[],faces=[];
  for(const indices of sectionFaces(ringA.length)){
    const first=vertices[indices[0]],second=vertices[indices[1]],third=vertices[indices[2]];
    let normal=unit(cross(diff(second,first),diff(third,first)));
    if(!Number.isFinite(normal[0]))continue;
    if(dot(normal,diff(inside,first))>0){indices.reverse();normal=normal.map(v=>-v);}
    faces.push(indices);planes.push([...normal,dot(first,normal)]);
  }
  bridge.solids.push({part,color,vertices,faces,planes,low,high,collides});
}
function slab(b,part,color,s0,s1,v0,v1,bottom0,top0,bottom1=bottom0,top1=top0){
  const ring=(s,z,h)=>[[s,v0,z],[s,v1,z],[s,v1,h],[s,v0,h]];
  hull(b,part,color,ring(s0,bottom0,top0),ring(s1,bottom1,top1));
}
function column(b,part,color,s,v,bottom,top,r0,r1=r0,n=12){
  const ring=(h,r)=>Array.from({length:n},(_,i)=>{
    const angle=i*2*Math.PI/n;return [s+r*Math.cos(angle),v+r*Math.sin(angle),h];
  });
  hull(b,part,color,ring(bottom,r0),ring(top,r1));
}
function rod(b,part,color,a,z,r,collides=true){
  const direction=unit(diff(z,a)),u=unit(cross(direction,Math.abs(direction[2])>.9?[1,0,0]:[0,0,1])),v=cross(direction,u);
  const ring=p=>Array.from({length:6},(_,i)=>p.map((coord,j)=>coord+r*(u[j]*Math.cos(i*Math.PI/3)+v[j]*Math.sin(i*Math.PI/3))));
  hull(b,part,color,ring(a),ring(z),collides);
}

function suspension(b){
  const half=b.span/2-1.5;
  for(let i=1;i<b.controls.length;i++){
    const start=b.controls[i-1][0],end=b.controls[i][0];
    slab(b,'deck','wood',start,end,-3,3,-.32,0);
    for(const v of [-2.75,2.75]){
      slab(b,'girder','iron',start,end,v-.15,v+.15,-.69,-.29);
      rod(b,'handrail','iron',[start,v,1.3],[end,v,1.3],.08);
    }
  }
  // Compression towers, machicolated crowns and a portal with a clear arched doorway.
  for(const sign of [-1,1]){
    const s=sign*half;
    slab(b,'abutment','stoneDark',s-2.9,s+2.9,-6.5,6.5,-9,-.3);
    for(const side of [-1,1]){
      const v=4.9*side;
      column(b,'tower','stone',s,v,-.4,18.4,2.25,2);
      column(b,'cornice','stoneLight',s,v,17.8,18.6,2.05,2.55);
      column(b,'cornice','stone',s,v,18.6,19.1,2.55,2.55);
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4;
        column(b,'battlement','stoneLight',s+1.99*Math.cos(angle),v+1.99*Math.sin(angle),19.1,20,.56,.56,6);
      }
      for(const h of [4.5,9,13.5])column(b,'masonry band','stoneDark',s,v,h,h+.22,2.23-.012*h);
    }
    const opening=v=>7.1+Math.sqrt(Math.max(0,3.5**2-v**2));
    for(let i=0;i<10;i++){
      const v=-3.5+.7*i,w=v+.7;
      const side=s0=>[[s0,v,opening(v)],[s0,w,opening(w)],[s0,w,14.4],[s0,v,14.4]];
      hull(b,'portal','stone',side(s-1.0),side(s+1.0));
    }
  }
  const cable=s=>2.05+15.2*(s/half)**2;
  const cableV=s=>2.96+1.82*(s/half)**2;
  for(const side of [-1,1]){
    for(let strand=-1;strand<=1;strand++){
      const cp=s=>[s,side*cableV(s)+strand*.21,cable(s)+strand*.06];
      for(let i=1;i<=24;i++)rod(b,'main cable','silver',cp(-half+(i-1)*half/12),cp(-half+i*half/12),.105);
      for(const sign of [-1,1])rod(b,'anchorage cable','silver',cp(sign*half),[sign*(half+19),side*5.8+strand*.25,1],.105);
    }
    // A grouped hanger and a cross-beam every three real bays preserve the silhouette in VR.
    for(let i=1;i<45;i++){
      const s=-half+2*half*i/45,v=side*2.75;
      rod(b,'hanger','silver',[s,v,-.3],[s,side*cableV(s),cable(s)],.065);
      const ss=s+half/45;if(ss<half)rod(b,'lattice','iron',[s,v,.02],[ss,v,1.25],.06);
      if(side<0)slab(b,'cross-beam','iron',s-.08,s+.08,-3.14,3.14,-.53,-.30);
    }
  }
}
const archHalf=caquot.span/2;
const archUnderside=s=>-4.95-26.5*(s/archHalf)**2;
const archDepth=s=>2.8+1.7*(s/archHalf)**2;
function concrete(b){
  for(let i=1;i<b.controls.length;i++){
    const s=b.controls[i-1][0],e=b.controls[i][0];
    slab(b,'deck','concrete',s,e,-4.5,4.5,-1.12,-.08);
    slab(b,'road','asphalt',s,e,-3.54,3.54,-.1,0);
    for(const side of [-1,1]){
      const v=side*4.22;
      slab(b,'cornice','concreteLight',s,e,v-.28,v+.28,-.28,.15);
      rod(b,'handrail','steel',[s,v,1.13],[e,v,1.13],.074);
    }
  }
  for(let i=0;i<40;i++){
    const s=-archHalf+i*b.span/40,e=s+b.span/40;
    slab(b,'arch','concrete',s,e,-3.42,3.42,archUnderside(s),archUnderside(s)+archDepth(s),
      archUnderside(e),archUnderside(e)+archDepth(e));
  }
  for(const sign of [-1,1]){
    for(const pos of [21,32,43,54,64]){
      const s=sign*pos,h=archUnderside(s)+archDepth(s);
      for(const v of [-2.55,2.55])slab(b,'spandrel','concreteLight',s-.68,s+.68,v-.56,v+.56,h-.35,-.98);
    }
    // Portal piers are near the abutments; keep the spaces between their legs genuinely open.
    const s=sign*71.6;
    for(const v of [-2.52,2.52])
      slab(b,'pier','concrete',s-1.85,s+1.85,v-.92,v+.92,-33,.85);
    slab(b,'pier cap','concreteLight',s-2.2,s+2.2,-4.62,4.62,-1.55,-.18);
    for(const pos of [84,97,108]){
      const ss=sign*pos;
      for(const v of [-2.7,2.7])slab(b,'approach pier','concrete',ss-.82,ss+.82,v-.67,v+.67,-27,-1);
    }
  }
  // Shallow central fill between the top of the main arch and the road slab.
  for(let i=0;i<10;i++){
    const s=-16+i*3.2,e=s+3.2;
    slab(b,'crown','concreteDark',s,e,-3.07,3.07,archUnderside(s)+archDepth(s)-.15,-1,
      archUnderside(e)+archDepth(e)-.15,-1);
  }
  const min=b.controls[0][0],max=b.controls.at(-1)[0];
  for(let s=min+1.5;s<max;s+=3){
    for(const v of [-4.22,4.22])rod(b,'parapet post','steel',[s,v,.1],[s,v,1.12],.065);
  }
  // Road paint belongs to the road surface itself.
  for(let s=min+3;s+3<max;s+=10){
    const ring=z=>[[s,-.07,z],[s+3,-.07,z],[s+3,.07,z],[s,.07,z]];
    hull(b,'lane paint','paint',ring(.004),ring(.014),false);
  }
}
suspension(charles);concrete(caquot);
for(const b of cailleBridges){
  b.low=[0,1,2].map(i=>Math.min(...b.solids.map(g=>g.low[i])));
  b.high=[0,1,2].map(i=>Math.max(...b.solids.map(g=>g.high[i])));
}

function outside(low,high,a,z,r){
  for(let i=0;i<3;i++)if(Math.min(a[i],z[i])>high[i]+r||Math.max(a[i],z[i])<low[i]-r)return true;
  return false;
}
// Reject far bridges and decorative pieces before measuring their surfaces.
export function* nearbyBridgeSolids(x,y,d,range){
  const point=[x,y,d];
  for(const bridge of cailleBridges){
    if(outside(bridge.low,bridge.high,point,point,range))continue;
    for(const solid of bridge.solids)
      if(solid.collides && !outside(solid.low,solid.high,point,point,range))yield solid;
  }
}

function contact(bridge,a,z,r){
  if(outside(bridge.low,bridge.high,a,z,r))return null;
  const velocity=diff(z,a);let best=null;
  for(const solid of bridge.solids){
    if(!solid.collides||outside(solid.low,solid.high,a,z,r))continue;
    let begin=0,end=best?.t??1,entry=null,nearest=null,nearestDistance=-Infinity;
    for(const plane of solid.planes){
      const distance=dot(plane,a)-plane[3]-r,rate=dot(plane,velocity);
      if(distance>nearestDistance){nearest=plane;nearestDistance=distance;}
      if(Math.abs(rate)<1e-10){if(distance>0){end=-1;break;}continue;}
      const t=-distance/rate;
      if(rate<0){if(t>begin){begin=t;entry=plane;}}
      else end=Math.min(end,t);
      if(begin>end)break;
    }
    if(begin>end||best&&best.t<=begin)continue;
    const [nx,ny,nd]=entry??nearest;
    best={t:begin,time:begin,nx,ny,nd,surface:'bridge',bridgeId:bridge.id,part:solid.part};
  }
  return best;
}
export function bridgeCollision(from,to,clearance=.75){
  const a=[from.x,from.y,from.d],b=[to.x,to.y,to.d],radius=Math.max(0,clearance);
  let first=null;
  for(const bridge of cailleBridges){
    const hit=contact(bridge,a,b,radius);
    if(hit&&(!first||hit.t<first.t))first=hit;
  }
  return first;
}

const openingHalf=bridge=>bridge===caquot?archHalf:bridge.span/2-4.4;
const passagePadding=.75;

export function bridgeOpening(bridge,terrainHeight){
  const halfWidth=openingHalf(bridge)-passagePadding;
  function at(along){
    const p=bridge.point(along,0,0);
    return {along,floor:terrainHeight(p.x,p.d),roof:bridgeCeiling(bridge,p.x,p.d)};
  }
  const segments=2*Math.ceil(halfWidth/3);
  const profile=Array.from({length:segments+1},(_,i)=>at(halfWidth*(2*i/segments-1)));
  return {halfWidth,profile,at,project:p=>bridge.local(p.x,p.d)[0]};
}

// Lower edge of the principal crossing; project onto the local deck axis.
// Returns null outside the main opening, including the approach spans.
export function bridgeCeiling(bridge,x,d){
  const [s]=bridge.local(x,d);
  const arch=bridge===caquot;
  if(Math.abs(s)>=openingHalf(bridge))return null;
  return bridge.sample(s)[1]+(arch?archUnderside(s):-.69);
}

// Cross the finite centre plane of the free main span, below the visible soffit.
// Endpoint-on-plane is accepted once. The course owns travel direction and order.
export function bridgePassage(bridge,from,to,terrainHeight){
  const [s0,v0]=bridge.local(from.x,from.d),[s1,v1]=bridge.local(to.x,to.d);
  const d0=v0-bridge.sample(s0)[0],endDistance=v1-bridge.sample(s1)[0];
  // A mapped endpoint on the plane can round to either side in the inverse rotation.
  const d1=Math.abs(endDistance)<1e-7?0:endDistance;
  if(Math.abs(d0)<1e-7||d0*d1>0)return null;
  let t=d0/(d0-d1);
  // The surveyed deck axis is piecewise linear, so refine when a chord spans a bend.
  let s=s0+(s1-s0)*t;
  const distance=v0+(v1-v0)*t-bridge.sample(s)[0];
  if(Math.abs(distance)>.001){
    let lo=0,hi=1;
    for(let i=0;i<20;i++){
      const m=(lo+hi)/2;const sign=v0+(v1-v0)*m-bridge.sample(s0+(s1-s0)*m)[0];
      if(d0*sign>0)lo=m;else hi=m;
    }
    t=(lo+hi)/2;s=s0+(s1-s0)*t;
  }
  const pad=passagePadding;
  if(Math.abs(s)>=openingHalf(bridge)-pad)return null;
  const y=from.y+(to.y-from.y)*t,m=bridge.point(s,0,0);
  const ceiling=bridgeCeiling(bridge,m.x,m.d);
  if(y>=ceiling-pad||(terrainHeight&&y<=terrainHeight(m.x,m.d)+1.4))return null;
  const hit=contact(bridge,[from.x,from.y,from.d],[m.x,y,m.d],pad);
  return hit?null:t;
}
