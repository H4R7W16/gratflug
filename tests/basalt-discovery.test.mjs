import test from 'node:test';
import assert from 'node:assert/strict';
import {COURSES,createFlight,deployParachute,groundAt,inPolygon,setFlightActivity,startFlight,updateFlight} from '../docs/flight.mjs';
import {discoveriesFor,trackDiscoveries} from '../docs/discoveries.mjs';
import {basaltApproachInput} from './basalt-pilot.mjs';

const course=COURSES.find(c=>c.id==='feuerschlund');
const [arch]=course.arches;
const near=arch.d-arch.depth/2, far=arch.d+arch.depth/2;
function launch(mode='beginner'){
  const f=createFlight(course,mode);
  setFlightActivity(f,'free','passage',false);
  startFlight(f);
  return f;
}
function replay(f,hz,route,end=1110,offset=0){
  const points=[];
  while(f.phase==='flying'&&f.elapsed<18&&f.d<end){
    updateFlight(f,basaltApproachInput(f,route,offset),1/hz);
    points.push({x:f.x,y:f.y,d:f.d,clearance:f.clearance,heading:f.heading,found:[...f.discoveredIds]});
  }
  return points;
}

test('the diagonal line crosses the full opening, then earns only on the way out',()=>{
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90])for(const offset of [-2,0,2]){
    const label=[mode,hz,offset].join('/');
    const f=launch(mode),points=replay(f,hz,'inside',1110,offset);
    assert.equal(f.phase,'flying',label);
    assert.ok(points.find(p=>p.d>=near).heading>12*Math.PI/180,label);
    const inside=points.filter(p=>p.d>=near&&p.d<=far);
    assert.ok(inside.length>6,label);
    assert.ok(inside.every(p=>!inPolygon(arch.outline,p.x,p.y)&&p.found.length===0),label);
    assert.ok(inside.at(-1).x-inside[0].x>4,label);
    assert.ok(points.find(p=>p.found.length)?.d>=943,label);
    assert.deepEqual(f.discoveredIds,['schraegpassage'],label);
  }
});

test('the broad left bypass flies past the arch with clearance and earns no discovery',()=>{
  for(const mode of ['beginner','advanced','extreme'])for(const hz of [30,72,90]){
    const f=launch(mode),points=replay(f,hz,'outside');
    assert.equal(f.phase,'flying');
    assert.ok(points.every(p=>p.clearance>16));
    const beside=points.filter(p=>p.d>=near&&p.d<=far);
    assert.ok(beside.every(p=>p.x<-106&&!inPolygon(arch.outline,p.x,p.y)));
    assert.deepEqual(f.discoveredIds,[]);
  }
  const f=launch();
  replay(f,72,'straight');
  assert.equal(f.phase,'flying');
  assert.deepEqual(f.discoveredIds,[]);
});

test('the discovery windows lie in the visible opening, with a dry smoke source outside it',()=>{
  const [site]=discoveriesFor(course.id);
  assert.ok(site);
  assert.equal(site.category,'precision');
  assert.equal(site.exitId,'passage');
  assert.deepEqual(site.sections.slice(0,3).map(s=>s.d),[near,arch.d,far]);
  for(const {x,y,halfWidth,halfHeight} of site.sections.slice(0,3)){
    for(const dx of [-halfWidth,halfWidth])for(const dy of [-halfHeight,halfHeight]){
      assert.equal(inPolygon(arch.outline,x+dx,y+dy),false);
      assert.ok(y+dy>groundAt(course,x+dx,arch.d)+5);
    }
  }
  assert.ok(site.source.x>Math.max(...arch.outline.map(p=>p.x)));
  assert.ok(groundAt(course,site.source.x,site.source.d)>course.riverHeight(site.source.d)+20);
  assert.ok(site.wind.x>0);
});

test('reverse passage, crest collision and an impact before the runout cannot earn the discovery',()=>{
  const [site]=discoveriesFor(course.id);
  const reverse=launch();
  const to=site.sections[0],from=site.sections.at(-1);
  Object.assign(reverse,{x:to.x-5,y:to.y+6,d:near-15});
  trackDiscoveries(reverse,from.x+6,from.y-6,from.d+15,reverse.y);
  assert.deepEqual(reverse.discoveredIds,[]);

  const clipped=launch('extreme');
  Object.assign(clipped,{x:-80,y:742,d:near+2,heading:-.25,freeAngle:-.03,freeAirSpeed:52,speed:52});
  clipped.velocity={x:-13,d:50,y:-2};
  assert.equal(inPolygon(arch.outline,clipped.x,clipped.y),false);
  updateFlight(clipped,{},.16);
  assert.equal(clipped.phase,'crashed');
  assert.equal(clipped.crashReason,'arch');
  assert.ok(clipped.d>near&&clipped.d<far&&clipped.impact.speed>50);
  assert.deepEqual(clipped.discoveredIds,[]);

  const impact=launch('extreme');replay(impact,72,'inside',far+1);
  assert.equal(impact.discoveryProgress[site.id],3);
  impact.x=-64;
  impact.y=groundAt(course,impact.x,impact.d)+1.35;
  updateFlight(impact,{},1/72);
  assert.equal(impact.crashReason,'terrain');
  assert.deepEqual(impact.discoveredIds,[]);
  const canopy=launch();replay(canopy,72,'inside',far+1);
  assert.equal(deployParachute(canopy),true);
  updateFlight(canopy,{},1/30);
  assert.deepEqual(canopy.discoveredIds,[]);
});

test('a nearly straight flight through the opening does not count as a diagonal',()=>{
  const f=launch(),points=replay(f,72,'aligned');
  assert.equal(f.phase,'flying');
  const opening=points.filter(p=>p.d>=near&&p.d<=far);
  assert.ok(opening.length>6);
  assert.ok(opening.every(p=>!inPolygon(arch.outline,p.x,p.y)));
  assert.ok(Math.abs(opening.at(-1).x-opening[0].x)<1);
  assert.deepEqual(f.discoveredIds,[]);
});
