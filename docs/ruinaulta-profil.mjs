import {ruinaultaCourse} from './ruinaulta-course.mjs';
import {photoBounds,detailPhotoBounds} from './geodata/ruinaulta-dem.mjs';

import {readFlightOptions} from './flight-options.mjs';
import {withGateRoute} from './gate-routes.mjs';
import {rhineBridge} from './geodata/ruinaulta-bridge.mjs';

const options=readFlightOptions(new URLSearchParams(location.search));
const course=options.activity==='free'?ruinaultaCourse:withGateRoute(ruinaultaCourse,options.routeId);
const high=course.glideRoute;
const byId=id=>document.getElementById(id);
const svg=byId('route-map');
const width=760,height=420;
const nr=n=>n.toLocaleString('de-DE',{maximumFractionDigits:0});
function shape(tag,attrs,parent=svg){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  parent.append(node);
  return node;
}
function mapPoint(x,y,d,s) {
  const {e,n}=course.geo.toLV95(x,d);
  return {d,e,n,y,s,agl:y-course.terrainHeight(x,d)};
}
function classicSamples(){
  const count=Math.ceil(course.length/2);
  return Array.from({length:count+1},(_,i)=>{
    const d=i*course.length/count;
    return mapPoint(course.routeCenter(d),course.routeAltitude(d),d,course.distanceAlong(d));
  });
}
function glideSamples(samples) {
  const result=[mapPoint(samples[0].x,samples[0].y,samples[0].d,0)];
  // Sample the terrain between recorded waypoints for the elevation trace.
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],n=Math.max(1,Math.ceil((b.station-a.station)/2));
    for(let j=1;j<=n;j++){
      const t=j/n;
      result.push(mapPoint(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y),a.d+t*(b.d-a.d),a.station+t*(b.station-a.station)));
    }
  }
  return result;
}
const points=high ? glideSamples(high.samples) : classicSamples();
const count=points.length-1;
if(high){
  svg.setAttribute('aria-label','Genordetes Luftbild mit Luftstart, Toren und Zielring der Hochlinie');
  for(const item of document.querySelectorAll('[data-classic-line]'))item.hidden=true;
}
const east=points.map(p=>p.e),north=points.map(p=>p.n);
const west=Math.min(...east),south=Math.min(...north);
const spanE=Math.max(...east)-west,spanN=Math.max(...north)-south;
const scale=Math.min((width-100)/Math.max(1,spanE),(height-102)/Math.max(1,spanN));
const centerE=west+spanE/2,centerN=south+spanN/2;
const u=e=>(e-centerE)*scale+width/2,v=n=>(centerN-n)*scale+height/2;
function photo(path,[w,s,e,n]){
  shape('image',{href:path,x:u(w),y:v(n),width:(e-w)*scale,height:(n-s)*scale,preserveAspectRatio:'none'});
}
photo('geodata/ruinaulta.webp',photoBounds);
photo('geodata/ruinaulta-detail.webp',detailPhotoBounds);
shape('rect',{width,height,fill:'#102723',opacity:.20});
const coords=points.filter((p,i)=>i%4===0||i===count).map(p=>u(p.e).toFixed(1)+','+v(p.n).toFixed(1)).join(' ');
for(const [stroke,sw] of [['#17322f',6],['#f7f0c1',2.6]]){
  shape('polyline',{points:coords,fill:'none',stroke,'stroke-width':sw,'stroke-linejoin':'round'});
}
for(const zone of high?[]:course.splitZones){
  const samples=Math.max(2,Math.ceil((zone.end-zone.start)/3));
  for(const [line,color] of [['inner','#b2f0d8'],['outer','#ffb87c']]){
    const path=Array.from({length:samples+1},(_,i)=>{
      const d=zone.start+(zone.end-zone.start)*i/samples;
      const {e,n}=course.geo.toLV95(course.lineChoices(d)[line],d);
      return u(e).toFixed(1)+','+v(n).toFixed(1);
    }).join(' ');
    for(const [stroke,sw] of [['#13312b',5],[color,2.5]]){
      shape('polyline',{points:path,fill:'none',stroke,'stroke-width':sw,'stroke-dasharray':line==='outer'?'7 4':'none','stroke-linecap':'round','stroke-linejoin':'round'});
    }
  }
}
for(const gate of course.gates){
  for(const opening of [gate,...(gate.alternates??[])]){
    const {e,n}=course.geo.toLV95(opening.x,opening.d);
    shape('circle',{cx:u(e),cy:v(n),r:3.5,fill:'#e1edb3',stroke:'#183b30','stroke-width':1.6});
  }
}
function label(x,y,text,anchor='start'){
  shape('text',{x,y,fill:'#fff8e5',stroke:'#15332c','stroke-width':3,'paint-order':'stroke','font-size':18,'font-weight':700,'text-anchor':anchor}).textContent=text;
}
const [bridgeE,bridgeN]=rhineBridge.west;
const [otherE,otherN]=rhineBridge.east;
for(const [stroke,sw] of [['#102728',6],['#e5e8e6',3]]){
  shape('line',{x1:u(bridgeE),y1:v(bridgeN),x2:u(otherE),y2:v(otherN),stroke,'stroke-width':sw});
}
if(!high || (u(otherE)>15 && u(otherE)<width-60 && v(otherN)>18 && v(otherN)<height-26))label(u(otherE)+5,v(otherN)+16,'RhB');
const finish=points.at(-1);
label(u(points[0].e),v(points[0].n)-13,'Start');
label(u(finish.e),v(finish.n)-13,'Ziel','end');
label(width-18,24,'N ↑','end');
const pin=shape('circle',{r:7.5,fill:'#ff9760',stroke:'#1f3432','stroke-width':3});
byId('min-agl').textContent=Math.min(...points.map(p=>p.agl)).toLocaleString('de-DE',{maximumFractionDigits:1})+' m';
// The profile and the aerial use the same distance samples and slider.
function elevationProfile() {
  const chart=byId('high-profile');
  const left=62,right=740,top=18,bottom=150;
  const low=Math.floor(Math.min(...points.map(p=>p.y-p.agl))/50)*50;
  const peak=Math.ceil(Math.max(...points.map(p=>p.y))/50)*50;
  const x=s=>left+(right-left)*s/finish.s;
  const y=h=>bottom-(bottom-top)*(h-low)/Math.max(1,peak-low);
  const poly=(samples,attrs)=>shape('polyline',{points:samples.join(' '),...attrs},chart);
  for(const altitude of [low,peak]){
    const at=y(altitude);
    shape('line',{x1:left,x2:right,y1:at,y2:at,stroke:'#4c6266'},chart);
    shape('text',{x:left-5,y:at+5,'text-anchor':'end',fill:'#dce9df','font-size':16},chart).textContent=nr(altitude)+' m';
  }
  const ground=points.map(p=>x(p.s)+','+y(p.y-p.agl));
  shape('polygon',{points:[left+','+bottom,...ground,right+','+bottom].join(' '),fill:'#43584d'},chart);
  poly(ground,{fill:'none',stroke:'#bbcdbe','stroke-width':2});
  poly(points.map(p=>x(p.s)+','+y(p.y)),{fill:'none',stroke:'#f7f0c1','stroke-width':3});
  for(const g of course.gates)shape('circle',{cx:x(g.station),cy:y(g.y),r:3,stroke:'#f7f0c1',fill:'#183b30'},chart);
  const marker=shape('circle',{r:5,stroke:'#1b3430','stroke-width':2,fill:'#ffae76'},chart);
  byId('high-elevation').hidden=false;
  return p=>{marker.setAttribute('cx',x(p.s));marker.setAttribute('cy',y(p.y));};
}
const moveProfilePin=high?elevationProfile():null;
const slider=byId('station');
slider.max=Math.round(finish.s);
slider.value=high?0:Math.round(finish.s*.42);
slider.disabled=false;
function draw(){
  const station=Number(slider.value);
  let low=0,high=points.length-1;
  while(low<high){
    const mid=(low+high)>>>1;
    if(points[mid].s<station)low=mid+1;
    else high=mid;
  }
  const p=points[low];
  moveProfilePin?.(p);
  pin.setAttribute('cx',u(p.e));
  pin.setAttribute('cy',v(p.n));
  const status=nr(station)+' m ab Start · '+nr(p.y)+' m ü. M. · '+nr(p.agl)+' m über Gelände';
  byId('station-readout').textContent=status;
  slider.setAttribute('aria-valuetext',status);
}
slider.addEventListener('input',draw);
draw();
