import {t as locText} from './i18n.mjs';
import {glideProgress} from './glide-route.mjs';

// Recorded in local game coordinates from the still-air energy model at 90 Hz.
// Columns: horizontal chainage, world x, world d, altitude, inbound heading.
// These samples position the rings and the map. They never steer the pilot.
const profile=[
  [0,686.38,-352.33,1224.16,0.07376],
  [29.01,688.52,-323.41,1213.8,0.07376],
  [58.01,690.65,-294.48,1203.45,0.07376],
  [87.02,692.79,-265.55,1193.09,0.07376],
  [116.02,694.93,-236.63,1182.73,0.07376],
  [145.03,697.07,-207.7,1172.37,0.07376],
  [174.03,699.2,-178.77,1162.01,0.07376],
  [203.04,701.34,-149.85,1151.65,0.07376],
  [232.05,703.48,-120.92,1141.29,0.07376],
  [261.05,705.62,-91.99,1130.93,0.07376],
  [290.06,707.75,-63.07,1120.57,0.07376],
  [319.06,709.89,-34.14,1110.21,0.07376],
  [348.07,712.03,-5.21,1099.85,0.07376],
  [377.07,713.94,23.72,1089.49,0.04931],
  [406.01,714.63,52.66,1079.04,-0.00321],
  [434.89,713.71,81.52,1068.46,-0.06093],
  [463.71,711.11,110.22,1057.74,-0.11966],
  [492.5,706.84,138.68,1046.87,-0.17868],
  [521.28,700.89,166.83,1035.87,-0.2379],
  [550.06,693.28,194.59,1024.74,-0.2973],
  [578.86,684.03,221.86,1013.51,-0.35687],
  [607.7,673.15,248.56,1002.19,-0.41663],
  [636.58,660.68,274.6,990.81,-0.47654],
  [665.51,646.65,299.9,979.37,-0.5366],
  [694.49,631.09,324.34,967.91,-0.59678],
  [723.52,614.07,347.85,956.43,-0.65593],
  [752.64,595.98,370.68,945.02,-0.67761],
  [781.9,577.59,393.43,933.76,-0.68137],
  [811.26,559.08,416.23,922.67,-0.68202],
  [840.7,540.53,439.08,911.78,-0.68214],
  [870.18,521.94,461.96,901.06,-0.68216],
  [899.67,503.34,484.86,890.52,-0.68216],
  [929.16,484.76,507.74,880.13,-0.68216],
  [958.61,466.19,530.6,869.88,-0.68216],
  [988.02,447.65,553.43,859.73,-0.68216],
  [1017.37,429.15,576.22,849.67,-0.6796],
  [1046.64,411.1,599.26,839.64,-0.64484],
  [1075.79,394.13,622.96,829.57,-0.59782],
  [1104.83,378.37,647.35,819.41,-0.54869],
  [1133.78,363.89,672.41,809.13,-0.49919],
  [1162.65,350.7,698.1,798.73,-0.44959],
  [1191.48,338.83,724.35,788.19,-0.3999],
  [1220.27,328.28,751.14,777.53,-0.3501],
  [1249.04,319.09,778.41,766.74,-0.30018],
  [1277.84,311.12,806.08,755.87,-0.26879],
  [1306.71,303.55,833.94,744.98,-0.26302],
  [1335.66,296.04,861.9,734.12,-0.26201],
  [1364.69,288.53,889.94,723.3,-0.26184],
  [1393.77,281,918.03,712.55,-0.26181],
  [1422.91,273.46,946.17,701.86,-0.2618],
  [1452.07,265.91,974.34,691.25,-0.2618],
  [1481.27,258.35,1002.54,680.71,-0.2618],
  [1510.47,250.8,1030.75,670.25,-0.2618],
  [1530.4,245.64,1050,663.14,-0.2618]
];
const samples=profile.map(([station,x,d,y,heading])=>({station,x,d,y,heading}));
const start=samples[0],end=samples.at(-1),planLength=end.station;
const layout=[[120,22],[270,21],[425,20],[565,19],[705,18],[835,18],[985,17],[1125,17],[1260,16],[1400,15]];

function gateAt(station,radius){
  const i=samples.findIndex(p=>p.station>=station),a=samples[i-1],b=samples[i];
  const u=(station-a.station)/(b.station-a.station);
  return {station,radius,x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,
    d:a.d+(b.d-a.d)*u,heading:a.heading+(b.heading-a.heading)*u};
}
const progressAt=glideProgress(samples);

// A neutral canopy following the reference finish settles on this open gravel
// bank. The visual marker sits on the sampled terrain; it does not attract or
// automatically land the parachute.
export function ruinaultaHighLine(base){
  const landing={x:202.2,d:1212.1,radius:9};
  landing.y=base.terrainHeight(landing.x,landing.d);
  return {...base,gateRouteId:'hochlinie',gateRouteName:locText("Hochlinie"),
    description:locText("Starte aus der Luft über der Talflanke. Fliege zwei weite Kurven hinunter in den Rheinbogen und durch den Zielring über der Kiesbank."),
    gates:layout.map(([s,r])=>gateAt(s,r)),progressAt,
    glideRoute:{start,finish:{...end,radius:23},landing,planLength,samples},
  };
}
