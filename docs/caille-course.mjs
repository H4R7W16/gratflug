import {t as locText} from './i18n.mjs';
import {bounds,terrainHeight,sweptGroundTime,toLocal,toLambert93} from './geodata/caille-dem.mjs';
import {bridgePassage,bridgeCollision,bridgeCeiling,bridgeOpening,cailleBridges,nearbyBridgeSolids} from './caille-bridges.mjs';

// The in-game air start and photographed bridges use local Lambert-93 metres.
// This is a fixed still-air reference. Only the HUD and scoring read this line.
const startX=534.428, startD=-461.213, heading=-.848314877;
const east=Math.sin(heading),north=Math.cos(heading);
const profile=[
  [0,995.751],[20.697,988.164],[41.327,979.908],[61.909,970.868],
  [82.489,961.063],[103.115,950.536],[123.835,939.345],[144.692,927.546],
  [165.724,915.205],[186.965,902.385],[208.446,889.153],[230.189,875.574],
  [252.214,861.714],[274.534,847.636],[297.156,833.401],[320.085,819.066],
  [343.317,804.684],[366.846,790.305],[390.662,775.974],[414.751,761.729],
  [439.095,747.605],[463.674,733.630],[488.468,719.828],[513.454,706.218],
  [538.608,692.812],[563.906,679.620],[589.326,666.646],[614.971,654.514],
  [640.764,644.992],[666.160,638.280],[690.740,633.935],[714.253,631.421],
  [736.576,630.229],[757.685,629.900],[777.620,630.042],[796.467,630.325],
  [814.336,630.478],[831.351,630.286],[847.636,629.581],[863.313,628.241],
  [872.476,627.095],
];
function point(station,y){
  return {station,x:startX+east*station,d:startD+north*station,y,heading};
}
const samples=profile.map(([s,y])=>point(s,y));
const start=samples[0],finish={...samples.at(-1),radius:18};
const planLength=finish.station;
function at(station){
  if(station<=0)return start;
  if(station>=planLength)return finish;
  const i=samples.findIndex(b=>b.station>=station);
  const a=samples[i-1],b=samples[i];
  return point(station,a.y+(b.y-a.y)*(station-a.station)/(b.station-a.station));
}
const progressAt=(x,d)=>Math.max(0,Math.min(planLength,(x-startX)*east+(d-startD)*north));
const stationAtD=d=>(d-startD)/north;
const gates=[[100,24],[212,22],[335,22],[467,21],[589,18],[694,12],[800,16]]
  .map(([station,radius])=>({...at(station),radius}));

function makePassage(id){
  const bridge=cailleBridges.find(b=>b.id===id);
  const signedSide=p=>{
    const [s,v]=bridge.local(p.x,p.d);return v-bridge.sample(s)[0];
  };
  function crossing(from,to){
    if(Math.min(from.x,to.x)>bridge.high[0] || Math.max(from.x,to.x)<bridge.low[0] ||
       Math.min(from.d,to.d)>bridge.high[2] || Math.max(from.d,to.d)<bridge.low[2])return null;
    const before=signedSide(from),after=signedSide(to);
    if(before< -1e-7 || after>1e-7 || after>=before)return null;
    if(Math.abs(before)>1e-7)return bridgePassage(bridge,from,to,terrainHeight);
    // Starting exactly on an open cross-section counts at t=0 in the game.
    // Probe its footprint without counting a transit in the opposite direction.
    const a={x:from.x+.005,d:from.d,y:from.y},b={...a,x:from.x-.005};
    return bridgePassage(bridge,a,b,terrainHeight)===null?null:0;
  }
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],t=crossing(a,b);
    if(t!==null){
      const p=at(a.station+t*(b.station-a.station));
      return {...p,id,name:bridge.name,ceiling:bridgeCeiling(bridge,p.x,p.d),crossing,opening:bridgeOpening(bridge,terrainHeight)};
    }
  }
  throw Error('Die Referenzlinie verfehlt die Brückendurchfahrt '+id);
}
const requiredPassages=['caquot','charles-albert'].map(makePassage);

// A conservative global broad phase keeps ordinary wing and camera sweeps
// allocation-free when well outside the two detailed bridge assemblies.
const bridgeWest=Math.min(...cailleBridges.map(b=>b.low[0]));
const bridgeEast=Math.max(...cailleBridges.map(b=>b.high[0]));
const bridgeSouth=Math.min(...cailleBridges.map(b=>b.low[2]));
const bridgeNorth=Math.max(...cailleBridges.map(b=>b.high[2]));
function nearBridge(x0,d0,x1,d1,pad){
  return Math.min(x0,x1)<=bridgeEast+pad && Math.max(x0,x1)>=bridgeWest-pad &&
    Math.min(d0,d1)<=bridgeNorth+pad && Math.max(d0,d1)>=bridgeSouth-pad;
}
function obstacleContact(x0,y0,d0,x1,y1,d1){
  if(!nearBridge(x0,d0,x1,d1,.75))return null;
  return bridgeCollision({x:x0,y:y0,d:d0},{x:x1,y:y1,d:d1},.75);
}
function obstacleAt(x,y,d,pad=.75){
  if(!nearBridge(x,d,x,d,pad))return false;
  const p={x,y,d};return bridgeCollision(p,p,pad)!==null;
}
const landing={x:-604,d:180,y:terrainHeight(-604,180),radius:6};
const freePoint=at(480), yaw=heading*180/Math.PI;
const practiceX=freePoint.x+32*north, practiceD=freePoint.d-32*east;
export const cailleCourse={
  id:'caille',name:'Ponts de la Caille',gateRouteName:locText("Doppelpassage"),
  description:locText("Nimm im virtuellen Sturzflug erst den Betonbogen von Caquot und dann die Hängebrücke Charles-Albert ins Visier. Der Zielring öffnet den Schirm über dem Tal."),
  length:planLength,gates,requiredPassages,arches:[],terrainHeight,sweptGroundTime,obstacleContact,obstacleAt,nearbyBridgeSolids,progressAt,
  routeCenter:d=>startX+stationAtD(d)*east,routeAltitude:d=>at(stationAtD(d)).y,
  glideRoute:{start,finish,landing,planLength,samples},
  geo:{toLocal,toLambert93,planLength},
  freeExits:{
    hoch:[locText("Luftstart über der Hochfläche"),startX,startD,start.y-terrainHeight(startX,startD),yaw],
    passage:[locText("Anflug auf den Betonbogen"),freePoint.x,freePoint.d,freePoint.y-terrainHeight(freePoint.x,freePoint.d),yaw],
    versetzt:[locText("Seitlicher Übungsanflug"),practiceX,practiceD,freePoint.y-terrainHeight(practiceX,practiceD),yaw],
  },
  freeBounds:[bounds.west,bounds.south,bounds.east,bounds.north],
};
