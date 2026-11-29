import {cailleCourse as course} from './caille-course.mjs';

const {samples,planLength}=course.glideRoute;
const passages=course.requiredPassages;
const svg=document.getElementById('caille-profile');
const slider=document.getElementById('caille-position');
const readout=document.getElementById('caille-readout');
const ground=p=>course.terrainHeight(p.x,p.d);
const elevations=samples.flatMap(p=>[ground(p),p.y]).concat(passages.map(p=>p.ceiling));
const bottom=Math.floor(Math.min(...elevations)/25)*25;
const top=Math.ceil(Math.max(...elevations)/25)*25;
const X=s=>47+557*s/planLength;
const Y=y=>181-145*(y-bottom)/(top-bottom);
const m=n=>Math.round(n).toLocaleString('de-DE')+' m';

function shape(tag,attrs,label){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  if(label)node.textContent=label;
  svg.append(node);
  return node;
}
const label=(x,y,t,anchor='start')=>shape('text',{x,y,'text-anchor':anchor,fill:'#e8f2e9','font-size':14},t);
for(const height of [bottom,Math.round((top+bottom)/2),top]){
  shape('path',{d:'M45 '+Y(height)+'H604',stroke:'#3c565b'});
  label(40,Y(height)+4,String(height),'end');
}
label(47,208,'Start');label(604,208,'Ziel','end');
const trace=fn=>samples.map(p=>X(p.station).toFixed(1)+','+Y(fn(p)).toFixed(1)).join(' ');
shape('polygon',{points:'47,181 '+trace(ground)+' 604,181',fill:'#aa855b',opacity:.26});
shape('polyline',{points:trace(ground),fill:'none',stroke:'#dcaf7f','stroke-width':2});
shape('polyline',{points:trace(p=>p.y),fill:'none',stroke:'#b3e5c7','stroke-width':3});

function positionAt(station){
  const i=samples.findIndex(p=>p.station>=station);
  if(i<0)return samples.at(-1);
  if(!i)return samples[0];
  const a=samples[i-1],b=samples[i],t=(station-a.station)/(b.station-a.station);
  return {station,x:a.x+(b.x-a.x)*t,d:a.d+(b.d-a.d)*t,y:a.y+(b.y-a.y)*t};
}
const cursor=shape('line',{y1:28,y2:182,stroke:'#c5d3cd','stroke-width':1,'stroke-dasharray':'4 4'});
const dot=shape('circle',{r:4.4,fill:'#172e34',stroke:'#b3e5c7','stroke-width':2});
function show(station,passage){
  const p=positionAt(station),x=X(station);
  cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);
  dot.setAttribute('cx',x);dot.setAttribute('cy',Y(p.y));
  let text=(passage?passage.name+' · ':'')+m(station)+' ab Start · '+m(p.y-ground(p))+' über Grund';
  if(passage)text+=' · '+m(passage.ceiling-p.y)+' bis zur Unterkante';
  readout.textContent=text;
}
for(const [index,p] of passages.entries()){
  const x=X(p.station),y=Y(p.ceiling);
  shape('path',{d:'M'+(x-5)+' '+y+'h10',stroke:'#ffd192','stroke-width':4});
  label(x+(index?5:-5),y-7,String(index+1),index?'start':'end');
  const button=document.createElement('button');
  button.type='button';button.textContent=(index+1)+' · '+p.name;
  button.addEventListener('click',()=>{slider.value=String(p.station);show(p.station,p);});
  document.getElementById('caille-jumps').append(button);
}
slider.max=String(planLength);slider.step='any';slider.disabled=false;
slider.addEventListener('input',()=>show(Number(slider.value)));
show(0);
const drop=course.glideRoute.start.y-course.glideRoute.finish.y;
const ratio=(planLength/drop).toLocaleString('de-DE',{maximumFractionDigits:2});
document.getElementById('caille-bilanz').textContent='Die Referenzlinie legt horizontal '+m(planLength)+' zurück und verliert '+m(drop)+' Höhe. Das entspricht im Mittel einer Gleitzahl von '+ratio+' : 1. Zwischen den beiden Unterflügen liegen '+m(passages[1].station-passages[0].station)+'.';
