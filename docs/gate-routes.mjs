import {t as locText} from './i18n.mjs';
import {muerrenShoulderLine} from './muerren-shoulder-route.mjs';
import {ruinaultaHighLine} from './ruinaulta-glide-route.mjs';
import {viamalaGorgeLine} from './viamala-glide-route.mjs';

const classic=Object.freeze({id:'klassisch',name:locText("Klassisch")});
const defaultRoutes=Object.freeze([classic]);
function alternate(id,name,build){
  return {id,build,options:Object.freeze([classic,Object.freeze({id,name})])};
}
const variants=new Map([
  ['muerrenfluh',alternate('schulterlinie',locText("Schulterlinie"),muerrenShoulderLine)],
  ['feuerschlund',alternate('basaltslalom',locText("Basaltslalom"),basaltSlalom)],
  ['ruinaulta',alternate('hochlinie',locText("Hochlinie"),ruinaultaHighLine)],
  ['viamala',alternate('felslinie',locText("Felslinie"),viamalaGorgeLine)]
]);
const alternatives=new WeakMap(),baseOf=new WeakMap();

// Flight depth, cross-valley offset, vertical offset and clear gate radius (metres).
// The centres at 900 and 1770 m lie in the existing physical basalt arch openings.
const slalomLayout=[
  [132,18,-5,12],[295,-25,-9,10],[457,26,1,10],[618,-29,-13,10],
  [770,-23,-18,9.5],[900,4,-12,9],[1058,29,-14,10],[1224,-28,2,10],
  [1392,25,-12,9.5],[1570,22,-20,9.5],[1770,-4,-10,9],[1940,-29,-16,10],
  [2110,28,-21,10],[2290,-33,-7,10],[2465,27,-17,10],[2610,-14,-9,11],
];

function basaltSlalom(base){
  const gates=slalomLayout.map(([d,side,height,radius])=>({
    d,x:base.routeCenter(d)+side,y:base.routeAltitude(d)+height,radius,
  }));
  return {...base,gates,gateRouteId:'basaltslalom',gateRouteName:locText("Basaltslalom"),
    description:locText("Im Basaltslalom wechseln 16 enge Tore die Schluchtseite. Triff die tieferen Öffnungen unter beiden Felsbögen.")};
}

export function gateRoutesFor(course){
  return variants.get(course?.id)?.options??defaultRoutes;
}

export function withGateRoute(course,id){
  const base=baseOf.get(course)??course,route=variants.get(base?.id);
  if(!route || route.id!==id)return base;
  if(!alternatives.has(base)){
    const variant=route.build(base);
    alternatives.set(base,variant);baseOf.set(variant,base);
  }
  return alternatives.get(base);
}
