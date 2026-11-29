import {discoveriesFor} from './discoveries.mjs';
import {groundAt} from './flight.mjs';

export const discoveryStyles = {
  terrain: {label:'Bodennähe', color:'#ffb65b'},
  view: {label:'Aussicht', color:'#58e0ce'},
  precision: {label:'Präzision', color:'#c8a2ff'},
};

let model, cachedTerrain;
export function setDiscoveryMapCourse(course) {
  if (model !== course) { model = course; cachedTerrain = null; }
}

function terrainContours(bounds) {
  if (cachedTerrain?.key === bounds.key) return cachedTerrain.lines;
  const cols = 40, rows = 24, heights = [];
  let low = Infinity, high = -Infinity;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const h = groundAt(model, bounds.left + bounds.spanX*i/cols, bounds.top - bounds.spanD*j/rows);
      low = Math.min(low,h); high = Math.max(high,h); heights.push(h);
    }
  }
  const lines = [];
  const step = Math.max(4,Math.ceil((high-low)/14/4)*4);
  for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) {
    const k = j*(cols+1)+i;
    const hs = [heights[k], heights[k+1], heights[k+cols+2], heights[k+cols+1]];
    const corners = [[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
    const min = Math.min(...hs), max = Math.max(...hs);
    for (let level=(Math.floor(min/step)+1)*step; level<=max; level+=step) {
      const hits = [];
      for (let a=0;a<4;a++) {
        const b=(a+1)%4;
        if ((hs[a]<level) === (hs[b]<level)) continue;
        const t=(level-hs[a])/(hs[b]-hs[a]);
        hits.push([(corners[a][0]+t*(corners[b][0]-corners[a][0]))/cols,
          (corners[a][1]+t*(corners[b][1]-corners[a][1]))/rows]);
      }
      for (let h=1;h<hits.length;h+=2) lines.push([hits[h-1],hits[h]]);
    }
  }
  cachedTerrain = {key:bounds.key, lines};
  return lines;
}

function drawMarker(ctx,x,y,category,color,r) {
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#172b32'; ctx.strokeStyle=color; ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.scale(r/12,r/12);ctx.lineWidth=1.7;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();
  if (category==='terrain') {
    ctx.moveTo(-7,4);ctx.lineTo(-2,-3);ctx.lineTo(1,1);ctx.lineTo(4,-3);ctx.lineTo(7,4);
  } else if (category==='view') {
    ctx.moveTo(-8,0);ctx.quadraticCurveTo(0,-9,8,0);ctx.quadraticCurveTo(0,9,-8,0);
    ctx.moveTo(2,0);ctx.arc(0,0,2,0,Math.PI*2);
  } else {
    ctx.moveTo(-6,5);ctx.lineTo(-6,0);ctx.bezierCurveTo(-6,-8,6,-8,6,0);ctx.lineTo(6,5);
    ctx.moveTo(-1,3);ctx.lineTo(3,-1);ctx.moveTo(0,-1);ctx.lineTo(3,-1);ctx.lineTo(3,2);
  }
  ctx.stroke();ctx.restore();
}

// Isotropic plan view of the actual flight traces and smoke sources, in course metres.
export function drawDiscoveryMap(ctx,rect,courseId,knownIds=[],selectedId=null) {
  const items=discoveriesFor(courseId);
  if (!items.length || rect.width<=0 || rect.height<=0) return;
  const {x,y,width,height}=rect;
  const points=items.flatMap(item=>[item.source,...item.path]);
  const xs=points.map(p=>p.x), ds=points.map(p=>p.d);
  const west=Math.min(...xs), east=Math.max(...xs), south=Math.min(...ds), north=Math.max(...ds);
  const scale=Math.min(width/(Math.max(45,east-west)*1.48),height/(Math.max(45,north-south)*1.55));
  const spanX=width/scale, spanD=height/scale, left=(east+west-spanX)/2, top=(north+south+spanD)/2;
  const toX=p=>x+(p.x-left)*scale, toY=p=>y+(top-p.d)*scale;
  ctx.save(); ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
  ctx.fillStyle='#142d33';ctx.fillRect(x,y,width,height);
  if (model?.id===courseId) {
    const lines=terrainContours({key:[courseId,spanX,spanD,left,top].join('/'),left,top,spanX,spanD});
    ctx.beginPath();
    for (const [a,b] of lines) {ctx.moveTo(x+a[0]*width,y+a[1]*height);ctx.lineTo(x+b[0]*width,y+b[1]*height);}
    ctx.strokeStyle='#39595a';ctx.lineWidth=1;ctx.stroke();
  }
  const markerRadius=Math.max(8,Math.min(16,height*.078));
  for (const item of items) {
    const color=discoveryStyles[item.category].color;
    const active=!selectedId || selectedId===item.id;
    ctx.globalAlpha=active?1:.58;ctx.strokeStyle=color;ctx.lineWidth=active?2.5:1.5;
    ctx.setLineDash(knownIds.includes(item.id)?[]:[5,4]);ctx.beginPath();
    item.path.forEach((p,i)=>i?ctx.lineTo(toX(p),toY(p)):ctx.moveTo(toX(p),toY(p)));
    ctx.stroke();ctx.setLineDash([]);
    if(item.path.length>1){
      const end=item.path.at(-1),prior=item.path.at(-2);
      const angle=Math.atan2(toY(end)-toY(prior),toX(end)-toX(prior));
      ctx.save();ctx.translate(toX(end),toY(end));ctx.rotate(angle);ctx.fillStyle=color;
      ctx.beginPath();ctx.moveTo(3,0);ctx.lineTo(-6,-4);ctx.lineTo(-6,4);ctx.closePath();ctx.fill();ctx.restore();
    }
    drawMarker(ctx,toX(item.source),toY(item.source),item.category,color,markerRadius);
  }
  ctx.globalAlpha=1;
  const limit=width*.19/scale;
  const metres=[1,2,5,10,20,50,100,200,500,1000].filter(value=>value<=limit).at(-1);
  if(metres && height>=75){
    const ox=x+12,oy=y+height-10;
    ctx.strokeStyle='#ccded9';ctx.fillStyle='#e0eee8';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(ox,oy-3);ctx.lineTo(ox,oy);ctx.lineTo(ox+metres*scale,oy);ctx.lineTo(ox+metres*scale,oy-3);ctx.stroke();
    ctx.font='12px sans-serif';ctx.textAlign='left';ctx.textBaseline='bottom';ctx.fillText(metres+' m',ox,oy-4);
  }
  ctx.restore();
}
