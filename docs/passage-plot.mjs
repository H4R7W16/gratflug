export function drawPassagePlot(ctx,{x,y,width,height},{profile,point}){
  const floor=Math.min(...profile.map(p=>p.floor));
  const roof=Math.max(...profile.map(p=>p.roof));
  const [left,right]=[profile[0].along,profile.at(-1).along];
  const padding=.06*width, footer=.2*height;
  const horizontal=a=>x+padding+(a-left)/(right-left)*(width-2*padding);
  const vertical=h=>y+.08*height+(roof-h)/(roof-floor)*(.88*height-footer);
  ctx.fillStyle='#102126';
  ctx.fillRect(x,y,width,height);

  function trace(path,key){
    for(const p of path)ctx.lineTo(horizontal(p.along),vertical(key(p)));
  }
  ctx.beginPath();
  trace(profile,p=>p.roof);
  trace([...profile].reverse(),p=>Math.min(p.floor,p.roof));
  ctx.closePath();
  ctx.fillStyle='#254641';ctx.fill();
  ctx.beginPath();
  trace(profile,p=>p.roof);
  ctx.strokeStyle='#cdd9d7';ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();
  trace(profile,p=>p.floor);
  ctx.strokeStyle='#c7a079';ctx.stroke();

  if(point){
    ctx.beginPath();
    ctx.arc(horizontal(point.along),vertical(point.y),Math.max(3,width*.019),0,2*Math.PI);
    ctx.fillStyle='#deff95';ctx.fill();
    ctx.strokeStyle='#0f261c';ctx.lineWidth=2;ctx.stroke();
  }

  ctx.font='600 '+Math.round(height*.118)+'px system-ui,sans-serif';
  ctx.fillStyle='#c7d8d4';
  ctx.fillText('Links',x+padding,y+height-.035*height);
  const text='Rechts';
  ctx.fillText(text,x+width-padding-ctx.measureText(text).width,y+height-.035*height);
}
