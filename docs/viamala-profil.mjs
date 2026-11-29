import {readFlightOptions,writeFlightOptions} from './flight-options.mjs';
import {gateRoutesFor,withGateRoute} from './gate-routes.mjs';

const byId=id=>document.getElementById(id);
const number=new Intl.NumberFormat('de-DE',{maximumFractionDigits:1});
const integer=new Intl.NumberFormat('de-DE',{maximumFractionDigits:0});
const ns='http://www.w3.org/2000/svg';
function element(tag,attrs,content){
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  if(content!==undefined)node.textContent=content;
  return node;
}
const coords=points=>points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
const mark=(x,y,r=4.8)=>element('circle',{cx:x,cy:y,r,fill:'#ffb979',stroke:'#192a29','stroke-width':1.8,'data-position':'','pointer-events':'none'});
const dot=(x,y,r)=>element('circle',{cx:x,cy:y,r,fill:'#f3e9c8',stroke:'#213b36','stroke-width':1.3,'data-gate':''});
const stroke=(points,color,width)=>element('polyline',{points:coords(points),fill:'none',stroke:color,'stroke-width':width,'stroke-linejoin':'round'});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function move(pin,x,y){pin.setAttribute('cx',x);pin.setAttribute('cy',y);}
function gateMark(x,y,r,gate,index){
  const node=dot(x,y,r);
  node.setAttribute('data-station',gate.station);
  node.append(element('title',{},'Tor '+(index+1)+' · '+integer.format(gate.station)+' m ab Start'));
  return node;
}
function tapped(svg,handler){
  svg.addEventListener('click',event=>{
    const matrix=svg.getScreenCTM();
    if(!matrix)return;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    let gate=event.target.closest?.('[data-station]');
    if(!gate&&event.pointerType==='touch'){
      let best=10/Math.hypot(matrix.a,matrix.b);
      for(const item of svg.querySelectorAll('[data-station]')){
        const gap=Math.hypot(point.x-item.cx.baseVal.value,point.y-item.cy.baseVal.value);
        if(gap<best){best=gap;gate=item;}
      }
    }
    handler(point,gate);
  });
}

function classicPoint(c,d){
  const heading=Math.atan2(c.routeCenter(d+1)-c.routeCenter(d-1),2);
  return {x:c.routeCenter(d),d,y:c.routeAltitude(d),heading,station:c.distanceAlong(d)};
}
function reference(c){
  const glide=c.glideRoute;
  if(!glide){
    const n=Math.ceil(c.length);
    const points=Array.from({length:n+1},(_,i)=>classicPoint(c,i*c.length/n));
    const length=points.at(-1).station;
    return {points,length,at(s){
      if(s<=0)return points[0];if(s>=length)return points.at(-1);
      let lo=0,hi=c.length;
      for(let i=0;i<21;i++){const mid=(hi+lo)/2;if(c.distanceAlong(mid)<s)lo=mid;else hi=mid;}
      return classicPoint(c,(lo+hi)/2);
    }};
  }
  const samples=glide.samples,length=glide.planLength;
  function at(s){
    if(s<=0)return glide.start;if(s>=length)return glide.finish;
    let lo=0,hi=samples.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(samples[m].station<s)lo=m;else hi=m;}
    const a=samples[lo],b=samples[hi],t=(s-a.station)/(b.station-a.station);
    const yaw=b.heading-a.heading;
    return {x:a.x+t*(b.x-a.x),d:a.d+t*(b.d-a.d),y:a.y+t*(b.y-a.y),station:s,
      heading:a.heading+t*Math.atan2(Math.sin(yaw),Math.cos(yaw))};
  }
  const n=Math.ceil(length);
  return {points:Array.from({length:n+1},(_,i)=>at(i*length/n)),at,length};
}

function drawClassicPlan(course,points){
  const xs=points.map(p=>p.x),min=Math.min(...xs),max=Math.max(...xs);
  const scale=Math.min(380/course.length,104/Math.max(1,max-min));
  const x=d=>20+d*scale,y=e=>76+(e-(min+max)/2)*scale;
  const svg=byId('plan');
  svg.append(stroke(points.map(p=>[x(p.d),y(p.x)]),'#96d5c4',3));
  for(const g of course.gates)svg.append(dot(x(g.d),y(g.x),2.4));
  for(const [p,text,align] of [[points[0],'Start','start'],[points.at(-1),'Ziel','end']]){
    svg.append(element('rect',{x:x(p.d)-3.3,y:y(p.x)-3.3,width:6.6,height:6.6,fill:'#f1e8ca'}),
      element('text',{x:x(p.d),y:y(p.x)+19,'text-anchor':align},text));
  }
  const pin=mark(0,0);svg.append(pin);
  return p=>move(pin,x(p.d),y(p.x));
}

function drawAerial(course,points,bounds,detailBounds,select){
  const svg=byId('via-map'),width=660,height=360;
  const locations=points.map(p=>course.geo.toLV95(p.x,p.d));
  const east=locations.map(p=>p.e),north=locations.map(p=>p.n);
  const west=Math.min(...east),south=Math.min(...north),spanE=Math.max(...east)-west,spanN=Math.max(...north)-south;
  const scale=Math.min((width-132)/Math.max(1,spanE),(height-74)/Math.max(1,spanN));
  const u=e=>width/2+(e-west-spanE/2)*scale,v=n=>height/2-(n-south-spanN/2)*scale;
  function photo(href,[w,s,e,n]){svg.append(element('image',{href,x:u(w),y:v(n),width:(e-w)*scale,height:(n-s)*scale,preserveAspectRatio:'none'}));}
  photo('geodata/viamala.webp',bounds);photo('geodata/viamala-detail.webp',detailBounds);
  svg.append(element('rect',{width,height,fill:'#102b28',opacity:.24}));
  const mapped=locations.map(p=>[u(p.e),v(p.n)]);
  const line=mapped.filter((_,i)=>i%3===0||i===mapped.length-1);
  svg.append(stroke(line,'#16332f',6.4),stroke(line,'#b9f2d9',2.8));
  course.gates.forEach((gate,i)=>{const {e,n}=course.geo.toLV95(gate.x,gate.d);svg.append(gateMark(u(e),v(n),4.1,gate,i));});
  for(const [label,i,dy] of [['Start',0,21],['Ziel',mapped.length-1,-12]]){
    const [px,py]=mapped[i];
    svg.append(element('rect',{x:px-3.7,y:py-3.7,height:7.4,width:7.4,fill:'#f5e8bb',stroke:'#18392e','stroke-width':1.5}),
      element('text',{x:px+9,y:clamp(py+dy,26,height-12)},label));
  }
  svg.append(element('text',{x:width-14,y:31,'text-anchor':'end'},'N ↑'));
  const pin=mark(0,0,6.8);svg.append(pin);
  tapped(svg,(position,gate)=>{
    if(gate){select(Number(gate.getAttribute('data-station')));return;}
    let best=Infinity,index=0;
    for(let i=0;i<mapped.length;i++){
      const [x,y]=mapped[i],r=(x-position.x)**2+(y-position.y)**2;
      if(r<best){best=r;index=i;}
    }
    select(points[index].station);
  });
  return p=>{const q=course.geo.toLV95(p.x,p.d);move(pin,u(q.e),v(q.n));};
}

function drawElevation(course,points,select){
  const svg=byId('via-height'),left=54,right=406,top=23,bottom=155;
  const {planLength:length,wallSection}=course.glideRoute;
  const flight=points.map(p=>p.y),land=points.map(p=>p.ground);
  const low=Math.floor(Math.min(...land,...flight)/50)*50;
  const high=Math.ceil(Math.max(...land,...flight)/50)*50;
  const x=s=>left+(right-left)*s/length,y=h=>bottom-(bottom-top)*(h-low)/Math.max(1,high-low);
  for(const h of [low,high]){
    svg.append(element('line',{x1:left,x2:right,y1:y(h),y2:y(h),stroke:'#536a69'}),
      element('text',{x:left-5,y:y(h)+4,'text-anchor':'end',class:'height-label'},integer.format(h)));
  }
  const terrain=points.map(p=>[x(p.station),y(p.ground)]);
  svg.append(element('polygon',{points:coords([[left,bottom],...terrain,[right,bottom]]),fill:'#425d50'}));
  if(wallSection){
    svg.append(element('rect',{x:x(wallSection.from),y:top,width:x(wallSection.to)-x(wallSection.from),height:bottom-top,class:'wall-band','data-wall-section':''}));
    const key=byId('via-wall-key');key.hidden=false;
    key.lastElementChild.textContent='Beidseitige Felswände · '+integer.format(wallSection.from)+'–'+integer.format(wallSection.to)+' m ab Start';
  }
  svg.append(stroke(terrain,'#b2d38f',1.8),stroke(points.map(p=>[x(p.station),y(p.y)]),'#acf0d4',2.5));
  course.gates.forEach((g,i)=>svg.append(gateMark(x(g.station),y(g.y),2.8,g,i)));
  svg.append(element('text',{x:left+3,y:17,class:'height-label'},'m ü. M.'),
    element('text',{x:left,y:181,class:'height-label'},'Start'),
    element('text',{x:right,y:181,class:'height-label','text-anchor':'end'},'Ziel'));
  const pin=mark(0,0);svg.append(pin);
  tapped(svg,(p,gate)=>select(gate?Number(gate.getAttribute('data-station')):clamp((p.x-left)/(right-left),0,1)*length));
  return p=>move(pin,x(p.station),y(p.y));
}

function drawCross(course,p,reach){
  const graph=byId('cross'),co=Math.cos(p.heading),si=Math.sin(p.heading);
  const height=v=>course.terrainHeight(p.x+v*co,p.d-v*si);
  const n=2*Math.ceil(reach),samples=Array.from({length:n+1},(_,i)=>height(reach*(2*i/n-1)));
  function wall(side){
    const step=Math.min(.5,reach);
    for(let v=step;v<=reach+step/2;v+=step){
      const end=Math.min(v,reach);
      if(height(side*end)<p.y)continue;
      let lo=end-step,hi=end;
      for(let i=0;i<8;i++){const m=(lo+hi)/2;if(height(side*m)<p.y)lo=m;else hi=m;}
      return {offset:side*hi,found:true};
    }
    return {offset:side*reach,found:false};
  }
  const left=wall(-1),right=wall(1),low=Math.min(...samples)-2;
  const span=Math.max(18,Math.max(...samples,p.y)+3-low),cy=h=>132-112*(h-low)/span;
  const cx=v=>210+198*v/reach;
  const line=samples.map((h,i)=>[12+396*i/n,cy(h)]);
  graph.replaceChildren(element('polygon',{points:'12,134 '+coords(line)+' 408,134',fill:'#425f53'}),
    stroke(line,'#b3d49d',2),
    element('line',{x1:210,x2:210,y1:cy(p.y),y2:cy(height(0)),stroke:'#ffc388','stroke-dasharray':'3 3'}),
    element('line',{x1:cx(left.offset),x2:cx(right.offset),y1:cy(p.y),y2:cy(p.y),stroke:'#ffc388','stroke-opacity':.85}),
    mark(210,cy(p.y)),element('text',{x:12,y:153},number.format(reach)+' m links'),
    element('text',{x:408,y:153,'text-anchor':'end'},number.format(reach)+' m rechts'));
  const prefix=left.found&&right.found?'rund ':'mindestens ';
  return prefix+integer.format(right.offset-left.offset)+' m freie Breite auf Sollhöhe';
}

try{
  const [{viamalaCourse:base},{photoBounds,detailPhotoBounds}]=await Promise.all([import('./viamala-course.mjs'),import('./geodata/viamala-dem.mjs')]);
  const options=readFlightOptions(new URLSearchParams(location.search)),free=options.activity==='free';
  const c=free?base:withGateRoute(base,options.routeId),glide=c.glideRoute;
  const id=c.gateRouteId??'klassisch';
  document.querySelector('main').dataset.viamalaRoute=id;
  const routes=byId('via-routes');
  if(!free){
    for(const route of gateRoutesFor(base)){
      const link=document.createElement('a');
      const url=writeFlightOptions(new URL(location.href),{...options,routeId:route.id});
      url.hash='';link.href=url.href;link.textContent=route.name;
      if(route.id===id)link.setAttribute('aria-current','page');
      routes.append(link);
    }
    routes.hidden=routes.querySelectorAll('a').length<2;
  }
  const {points:referencePoints,length,at}=reference(c);
  const points=referencePoints.map(p=>({...p,ground:c.terrainHeight(p.x,p.d)}));
  byId('low-point').textContent=number.format(Math.min(...points.map(p=>p.y-p.ground)))+' m';
  const slider=byId('via-position');slider.max=Math.round(length);
  const section=glide?.wallSection;
  slider.value=glide?Math.round(section?(section.from+section.to)/2:0):Math.min(454,Number(slider.max));
  if(glide){
    for(const id of ['via-drop-metric','via-aerial','via-elevation','via-ground-key','via-map-hint'])byId(id).hidden=false;
    for(const el of document.querySelectorAll('.via-rock-source'))el.hidden=false;
    for(const el of document.querySelectorAll('.via-classic-source'))el.hidden=true;
    byId('via-classic-plan').hidden=byId('via-narrow-note').hidden=true;
    byId('via-drop').textContent=integer.format(glide.start.y-glide.finish.y)+' m';
  }
  function select(station){slider.value=Math.round(station);draw();}
  const mapPin=glide?drawAerial(c,points,photoBounds,detailPhotoBounds,select):drawClassicPlan(c,points);
  const profilePin=glide?drawElevation(c,points,select):null;
  function draw(){
    const s=Number(slider.value),p=at(s>=Number(slider.max)?length:s);
    mapPin(p);profilePin?.(p);
    const width=drawCross(c,p,section?.reach??56);
    const text=integer.format(s)+' m ab Start · Sollhöhe '+number.format(p.y)+' m ü. M. · '+
      number.format(p.y-c.terrainHeight(p.x,p.d))+' m über Gelände · '+width;
    const gate=glide?c.gates.findIndex(g=>Math.round(g.station)===s):-1;
    const readout=gate<0?text:text+' · Tor '+(gate+1);
    byId('via-readout').textContent=readout;slider.setAttribute('aria-valuetext',readout);
  }
  slider.addEventListener('input',draw);draw();slider.disabled=false;
}catch(error){
  byId('via-readout').textContent='Das Schluchtprofil konnte nicht geladen werden. Die Quellen sind unten verlinkt.';
  console.warn('Streckenprofil',error);
}
