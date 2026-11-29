import test from 'node:test';
import assert from 'node:assert/strict';
import {grid,heightAt,detailGrid,detailHeightAt,coarseElevation,elevation} from '../docs/geodata/lauterbrunnen-dem.mjs';
import {muerrenCourse as course} from '../docs/muerren-course.mjs';
import {COURSES,createFlight,startFlight,resetFlight,updateFlight} from '../docs/flight.mjs';

test('Mürrenfluh follows the four official downhill LV95 alignment points without scaling',()=>{
  const expected = [[2634732,1156395],[2634936,1156325],[2635078,1156277],[2635531,1156122]];
  assert.deepEqual(course.geo.alignmentLV95,expected);
  assert.deepEqual(course.geo.stationHeights,{upper:1641,lower:866});
  assert.equal(course.geo.heightDifference,775);
  assert.equal(course.geo.slopingLength,1194);
  assert.ok(Math.abs(course.geo.planLength-844.35285)<.001);
  for(const [e,n] of expected){
    const {x,d}=course.geo.toLocal(e,n), back=course.geo.toLV95(x,d);
    assert.ok(Math.hypot(back.e-e,back.n-n)<1e-6);
    assert.ok(Math.abs(course.routeCenter(d)-x)<1e-6);
  }
  const right=course.geo.toLV95(100,0);
  assert.ok(right.n<expected[0][1]);
  assert.ok(Math.abs(Math.hypot(right.e-expected[0][0],right.n-expected[0][1])-100)<1e-6);
  assert.equal(course.geo.toLocal(...expected.at(-1)).d.toFixed(4),course.length.toFixed(4));
});

test('sampled valley heights and both sides of a visible DEM triangle match the collision surface',()=>{
  const ground=d=>course.terrainHeight(course.routeCenter(d),d);
  // Independent 2 m profile service of geo.admin.ch, compared with the in-game grid.
  assert.ok(Math.abs(ground(0)-1627.2)<17);
  assert.ok(Math.abs(ground(course.length)-861.3)<7);
  assert.ok(ground(365)-ground(502)>440);
  for(const [tile,read,e,n] of [[detailGrid,detailHeightAt,2635094,1156271],[grid,heightAt,2635965,1157001]]){
    const col=Math.floor((e-tile.west)/tile.step),row=Math.floor((tile.north-n)/tile.step);
    const nw=read(col,row),ne=read(col+1,row),sw=read(col,row+1),se=read(col+1,row+1);
    for(const [east,south,expected] of [[.8,.3,.2*nw+.5*ne+.3*se],[.2,.7,.3*nw+.5*sw+.2*se]]){
      const at=course.geo.toLocal(tile.west+(col+east)*tile.step,tile.north-(row+south)*tile.step);
      assert.ok(Math.abs(course.terrainHeight(at.x,at.d)-expected)<1e-5);
    }
  }
  const border=detailGrid.west;
  for(let offset=0;offset<64;offset+=3.5){
    const n=detailGrid.north-156.5-offset;
    assert.ok(Math.abs(elevation(border,n)-coarseElevation(border,n))<.12);
  }
  assert.ok(course.routeAltitude(course.length)>ground(course.length)+250);
  assert.ok(course.routeAltitude(course.length)<course.routeAltitude(0)-260);
});

test('the real course can be flown through every gate with both controls and flight modes',()=>{
  for(const mode of ['beginner','advanced'])for(const wingDriven of [false,true]){
    const f=createFlight(course,mode);startFlight(f);
    let minHeight=Infinity;
    for(let i=0;i<6000&&f.phase==='flying';i++){
      const g=course.gates[f.passed];
      const turn=g?(g.x-course.routeCenter(g.d)-f.x+course.routeCenter(f.d))*.085:0;
      const pitch=g?(g.y-course.routeAltitude(g.d)-f.y+course.routeAltitude(f.d))*.12:0;
      updateFlight(f,{turn,pitch,wingDriven},1/90);
      minHeight=Math.min(minHeight,f.clearance);
    }
    assert.equal(f.phase,'canopy',mode);
    assert.equal(f.canopy.reason,'finish');
    assert.equal(f.hits,course.gates.length,mode);
    assert.ok(minHeight>10);
    assert.ok(f.elapsed>16&&f.elapsed<35);
  }
});

test('a contact on the measured slope and a subsequent course change preserve the game lifecycle',()=>{
  const f=createFlight(course,'advanced');
  startFlight(f);
  f.d=195;f.x=course.routeCenter(f.d);f.y=course.terrainHeight(f.x,f.d)+1;
  updateFlight(f,{pitch:-1},1/30);
  assert.equal(f.phase,'crashed');assert.equal(f.crashReason,'terrain');
  resetFlight(f,COURSES[1]);assert.equal(f.course.id,'feuerschlund');assert.equal(f.impact,null);
  resetFlight(f,course);assert.equal(f.course,course);assert.equal(f.mode,'advanced');
  assert.equal(f.passed,0);assert.equal(f.gateResults.length,8);
});
