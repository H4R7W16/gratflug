// The along-course axis is horizontal. Cross-track offsets are enlarged so the
// actual positions of the gates and the two basalt arches stay legible on phones.
const ns='http://www.w3.org/2000/svg';
function add(parent,tag,attrs,text){
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  if(text!==undefined)node.textContent=text;
  parent.append(node);
  return node;
}
function line(parent,points,attrs){
  return add(parent,'polyline',{points:points.map(p=>p.map(n=>n.toFixed(2)).join(',')).join(' '),
    fill:'none','stroke-linecap':'round','stroke-linejoin':'round',...attrs});
}

export function drawGameMap(course,svg,slider,output){
  const length=course.length, volcanic=Boolean(course.arches.length);
  const stations=Array.from({length:171},(_,i)=>length*i/170);
  const variant=course.gateRouteId && course.gateRouteId!=='klassisch';
  const waypoints=[{d:0,x:course.routeCenter(0)},...course.gates,{d:length,x:course.routeCenter(length)}];
  function flightLine(d) {
    if(!variant) return course.routeCenter(d);
    const next=waypoints.findIndex(point=>point.d>=d);
    if(next<=0) return waypoints[next===0?0:waypoints.length-1].x;
    const a=waypoints[next-1],b=waypoints[next];
    return a.x+(b.x-a.x)*(d-a.d)/(b.d-a.d);
  }
  const foreground=volcanic?'#ff9e6a':'#88cdd0';
  const waterHalf=d=>volcanic?course.lavaHalfWidth(d):5;
  const edge=(d,side,rise)=>{
    const river=course.riverCenter(d),base=course.terrainHeight(river,d);
    for(let offset=8;offset<=350;offset+=4){
      if(course.terrainHeight(river+side*offset,d)>=base+rise)return river+side*offset;
    }
    return river+350*side;
  };
  const bands=[12,24,38,57,79,99].flatMap(h=>[-1,1].map(side=>stations.map(d=>edge(d,side,h))));
  slider.max=Math.round(length);slider.value=volcanic?course.arches[0].d:course.gates[0].d;slider.disabled=false;
  let updatePin;
  function draw(){
    const width=Math.max(285,Math.min(940,Math.round(svg.getBoundingClientRect().width)||700)),height=width<500?246:289;
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.replaceChildren();
    const margin=width<500?18:33;
    const min=Math.min(...stations.map(d=>Math.min(course.routeCenter(d),course.riverCenter(d)-waterHalf(d))));
    const max=Math.max(...stations.map(d=>Math.max(course.routeCenter(d),course.riverCenter(d)+waterHalf(d))));
    const x=d=>margin+d/length*(width-2*margin);
    const y=cross=>height*.49+(cross-(min+max)/2)*Math.min(.67,(height-90)/(max-min+65));
    add(svg,'rect',{width,height,fill:volcanic?'#282b2b':'#162e31'});
    for(const [i,band] of bands.entries())line(svg,stations.map((d,j)=>[x(d),y(band[j])]),{
      stroke:volcanic?'#998370':'#799e86',opacity:i<4?.48:.29,'stroke-width':i%4<2?1.3:.85});
    const bank=stations.map(d=>[x(d),y(course.riverCenter(d)-waterHalf(d))])
      .concat(stations.slice().reverse().map(d=>[x(d),y(course.riverCenter(d)+waterHalf(d))]));
    add(svg,'polygon',{points:bank.map(([a,b])=>a.toFixed(1)+','+b.toFixed(1)).join(' '),fill:foreground,opacity:volcanic?.56:.58});
    const flown=variant ? waypoints.map(p=>[x(p.d),y(p.x)]) : stations.map(d=>[x(d),y(flightLine(d))]);
    line(svg,flown,{stroke:'#0d2124','stroke-width':4.8});
    line(svg,flown,{stroke:'#e6f3de','stroke-width':2.1});
    for(const g of course.gates)add(svg,'circle',{cx:x(g.d),cy:y(g.x),r:3.4,fill:'#183338',stroke:'#e8e1b7','stroke-width':1.7,'data-feature':'gate'});
    for(const [i,a] of course.arches.entries()){
      const px=x(a.d),land=height-31;
      const low=Math.min(...a.outline.map(p=>y(p.x))),high=Math.max(...a.outline.map(p=>y(p.x)));
      add(svg,'path',{d:`M${px-2.8} ${low}h5.6v${high-low}h-5.6z`,fill:'#eca37e',opacity:.38});
      add(svg,'path',{d:`M${px-4} ${low}h8 M${px-4} ${high}h8 M${px} ${high+2}V${land-15}`,
        stroke:'#f3b28b',fill:'none','stroke-width':1.5});
      add(svg,'text',{x:px,y:land,'text-anchor':'middle',class:'map-label','data-feature':'arch'},'Bogen '+(i+1));
    }
    const sy=y(course.routeCenter(0)),ey=y(course.routeCenter(length));
    add(svg,'path',{d:`M${x(0)-3} ${sy-5}l9 5-9 5z`,fill:'#afe9cb',stroke:'#152f31','stroke-width':1.7});
    add(svg,'rect',{x:x(length)-4.1,y:ey-4.1,width:8.2,height:8.2,fill:'#f9efd2',stroke:'#152f31','stroke-width':1.7});
    add(svg,'text',{x:x(0)-3,y:sy-13,class:'map-label'},'Start');
    add(svg,'text',{x:x(length)+3,y:ey-13,'text-anchor':'end',class:'map-label'},'Ziel');
    const pin=add(svg,'circle',{r:5.2,fill:'#ffae76',stroke:'#18282c','stroke-width':2});
    updatePin=()=>{
      const d=Number(slider.value);
      pin.setAttribute('cx',x(d));pin.setAttribute('cy',y(flightLine(d)));
      const nearest=course.gates.findIndex(g=>g.d>=d);
      const task=d===0?'Start':d===length?'Ziel':nearest<0?'Bis zum Ziel':'Nächstes Tor '+(nearest+1);
      const status=Math.round(d).toLocaleString('de-DE')+' m ab Start · '+task;
      output.textContent=status;slider.setAttribute('aria-valuetext',status);
    };
    updatePin();
  }
  slider.addEventListener('input',()=>updatePin?.());
  let previousWidth=0;
  new ResizeObserver(entries=>{const width=Math.round(entries[0].contentRect.width);
    if(previousWidth!==width){previousWidth=width;draw();}
  }).observe(svg);
  draw();
}
