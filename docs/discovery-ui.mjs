import {t as locText} from './i18n.mjs';
import {freeExitLabel} from './free-flight.mjs';
import {discoveriesFor} from './discoveries.mjs';
import {discoveryStyles,drawDiscoveryMap} from './discovery-map.mjs';

export function createDiscoveryPanel(flight,startAt,onSelection) {
  const get=id=>document.getElementById(id);
  const dialog=get('discovery-panel'), canvas=get('discovery-map');
  const entry=get('entry-discoveries'), result=get('result-discoveries');
  let selected=null, origin=null;
  function paint() {
    if(!selected||!dialog.open)return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const width=Math.max(1,canvas.clientWidth),height=Math.max(1,canvas.clientHeight);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
    drawDiscoveryMap(ctx,{x:0,y:0,width,height},flight.course.id,flight.knownDiscoveryIds,selected.id);
  }
  function choose(item) {
    selected=item;
    const {color,label}=discoveryStyles[item.category];
    get('discovery-type').textContent=label;
    get('discovery-type').style.color=color;
    get('discovery-name').textContent=item.name;
    get('discovery-hint').textContent=item.hint;
    get('discovery-exit').textContent=locText("Absprung · ")+freeExitLabel(flight.course,item.exitId);
    get('discovery-status').textContent=flight.knownDiscoveryIds.includes(item.id)?locText("Entdeckt"):locText("Noch offen");
    canvas.setAttribute('aria-label', locText("Fluglinie und Rauchstandort für ")+item.name);
    paint();
  }
  function selectPlace(item) {
    choose(item);
    onSelection(item);
  }
  function open(id=null,trigger=entry) {
    const items=discoveriesFor(flight.course.id);
    if(!items.length || dialog.open)return;
    const item=items.find(place=>place.id===id)??items[0];
    origin=trigger;
    get('discovery-course').textContent=flight.course.name;
    const select=get('discovery-select');
    select.replaceChildren(...items.map(item=>new Option(item.name,item.id)));
    select.value=item.id;
    select.hidden=items.length<2;
    select.onchange=()=>selectPlace(items.find(item=>item.id===select.value));
    dialog.showModal();
    selectPlace(item);get('discovery-close').focus({preventScroll:true});
  }
  entry.onclick=()=>open();
  result.onclick=()=>open(flight.newDiscoveryIds?.[0]??flight.discoveredIds[0],result);
  get('discovery-close').onclick=()=>dialog.close();
  get('discovery-replay').onclick=()=>{
    if (!selected)return;
    const id=selected.id;
    dialog.close();startAt(id);
  };
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    onSelection(null);
    if(origin&&!origin.hidden&&origin.checkVisibility?.())origin.focus({preventScroll:true});
  });
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  new ResizeObserver(()=>{if(dialog.open)paint();}).observe(canvas);
  return {
    open,
    sync() {
      const places=discoveriesFor(flight.course.id);
      const available=flight.activity==='free'&&places.length>0;
      const done=flight.phase==='finished'||flight.phase==='crashed';
      entry.hidden=!available;
      result.hidden=!available||!done;
      get('smoke-settings').hidden=!available;
      const names=places.filter(item=>flight.newDiscoveryIds?.includes(item.id)).map(item=>item.name);
      const message=get('new-discovery');
      message.hidden=!available||!done||!names.length;
      message.textContent=message.hidden?'':locText("Neu entdeckt · ")+names.join(' · ');
      if(dialog.open&&selected)choose(selected);
    }
  };
}
