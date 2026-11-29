import {loadCourseModel} from './course-guide.mjs';
import {readFlightOptions} from './flight-options.mjs';
import {withGateRoute} from './gate-routes.mjs';


const canvas=document.getElementById('profile');
const slider=document.getElementById('profile-distance');
const output=document.getElementById('profile-readout');
const metres=n=>Math.round(n).toLocaleString('de-DE');
try{
  const id=document.querySelector('main').dataset.course;
  const base=await loadCourseModel(id);
  const isLake=id==='oeschinensee',isCoast=id==='etretat',isCanyon=id==='big-bend';
  const options=readFlightOptions(new URLSearchParams(location.search));
  const course=withGateRoute(base,options.activity==='free'?'klassisch':options.routeId);
  const glide=course.glideRoute;
  const length=glide?.planLength??course.length;
  function profileAt(distance){
    if(!glide)return {distance,ground:course.terrainHeight(course.routeCenter(distance),distance),flight:course.routeAltitude(distance)};
    const i=Math.max(1,glide.samples.findIndex(p=>p.station>=distance));
    const a=glide.samples[i-1],b=glide.samples[i];
    const t=(distance-a.station)/(b.station-a.station);
    return {distance,ground:course.terrainHeight(a.x+(b.x-a.x)*t,a.d+(b.d-a.d)*t),flight:a.y+(b.y-a.y)*t};
  }
  const samples=Array.from({length:181},(_,i)=>profileAt(length*i/180));
  if(glide&&!isCanyon){
    if(!isLake&&!isCoast)canvas.previousElementSibling.textContent='Schulterlinie ins Lauterbrunnental';
    if(!isLake&&!isCoast)canvas.setAttribute('aria-label','Höhenprofil der Schulterlinie vom Luftstart bis zum Zielring');
  }
  const heightStep=isCoast?50:isCanyon?100:200;
  const minimum=Math.floor(Math.min(...samples.map(s=>s.ground))/heightStep)*heightStep;
  const maximum=Math.ceil(Math.max(...samples.map(s=>s.flight))/heightStep)*heightStep;
  slider.max=Math.round(length);slider.disabled=false;
  function draw(){
    const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;
    if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const c=canvas.getContext('2d');c.scale(dpr,dpr);
    const left=54,right=w-12,top=22,bottom=h-31;
    const x=d=>left+(right-left)*d/length;
    const y=v=>bottom-(bottom-top)*(v-minimum)/(maximum-minimum);
    c.font='12px system-ui';c.textAlign='right';
    for(let v=minimum;v<=maximum;v+=heightStep){
      c.strokeStyle='#415850';c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();
      c.fillStyle='#c1d2c6';c.fillText(metres(v),left-8,y(v)+4);
    }
    for(const [field,stroke,dashes] of [['ground','#b2d38f',[]],['flight','#ffbe86',[7,5]]]){
      c.strokeStyle=stroke;c.lineWidth=2.3;c.setLineDash(dashes);c.beginPath();
      for(const [i,s] of samples.entries()){if(i)c.lineTo(x(s.distance),y(s[field]));else c.moveTo(x(s.distance),y(s[field]));}
      c.stroke();
    }
    const distance=Number(slider.value);
    const s=profileAt(distance>=Number(slider.max)?length:distance);
    c.setLineDash([]);c.lineWidth=1;c.strokeStyle='#bfcfc3';c.beginPath();c.moveTo(x(s.distance),top);c.lineTo(x(s.distance),bottom);c.stroke();
    c.fillStyle='#ffae76';c.strokeStyle='#183033';c.lineWidth=2;c.beginPath();c.arc(x(s.distance),y(s.flight),5,0,Math.PI*2);c.fill();c.stroke();
    c.fillStyle='#e6ede5';c.textAlign='left';c.fillText(isCanyon?'m NAVD88':isCoast?'m IGN69':'m ü. M.',3,14);c.fillText(glide?'Luftstart':'Start · Mürren',left,bottom+22);
    c.textAlign='right';c.fillText(isLake?'Zielring · Westufer':isCoast?'Zielring · Bucht':isCanyon?'Zielring · Big Bend':glide?'Zielring · Talwiesen':'Ziel · Stechelberg',right,bottom+22);
    const unit=isCanyon?' m NAVD88':isCoast?' m IGN69':' m ü. M.';
    const label=metres(s.distance)+(isCanyon?' m entlang der Wandlinie · Gelände ':isLake||isCoast?' m entlang der Außenlinie · Gelände ':glide?' m entlang der Schulterlinie · Gelände ':' m ab Mürren · Gelände ')+metres(s.ground)+unit+' · Fluglinie '+metres(s.flight)+unit;
    output.textContent=label;slider.setAttribute('aria-valuetext',label);
  }
  slider.addEventListener('input',draw);new ResizeObserver(draw).observe(canvas);draw();
}catch{output.textContent='Das Höhenprofil konnte nicht geladen werden. Die Datenquellen sind unten verlinkt.';}
