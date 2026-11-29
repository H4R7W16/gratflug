import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlight, deployParachute, resetFlight, setFlightActivity, startFlight, updateFlight} from '../docs/flight.mjs';
import {freeExitLabel, freeExitOptions, resolveFreeExit, selectedFreeLine} from '../docs/free-flight.mjs';
import {readFlightOptions, writeFlightOptions} from '../docs/flight-options.mjs';
import {muerrenCourse} from '../docs/muerren-course.mjs';
import {viamalaCourse} from '../docs/viamala-course.mjs';

for (const [course, id, baseId, label] of [
  [muerrenCourse, 'suedtraverse', 'hoch', 'Südtraverse'],
  [viamalaCourse, 'ostwand', 'passage', 'Ostwand']
]) {
  test(label + ' opens from the briefing URL as the proven unpowered physical exit and survives restarts', () => {
    const url = new URL('https://example.test/?kurs='+course.id+'&flug=frei&absprung='+id+'&hilfe=an');
    const options=readFlightOptions(url.searchParams);
    const named=createFlight(course), plain=createFlight(course);
    const position=f=>[f.x,f.y,f.d,f.heading,f.freeAirSpeed,f.clearance];
    assert.equal(selectedFreeLine(course,id).exitId,baseId);
    assert.equal(freeExitLabel(course,id),label);
    assert.ok(freeExitOptions(course).some(e=>e.id===id && e.label===label));
    setFlightActivity(named,options.activity,options.exitId,options.heightAssist);
    setFlightActivity(plain,'free',baseId,false);
    assert.equal(named.heightAssist,false);
    assert.deepEqual(position(named),position(plain));
    writeFlightOptions(url,named);
    assert.equal(url.searchParams.get('absprung'),id);
    assert.equal(url.searchParams.has('hilfe'),false);
    startFlight(named);startFlight(plain);
    for(let frame=0;frame<72;frame++){
      updateFlight(named,{turn:.2,pitch:.15},1/72);
      updateFlight(plain,{turn:.2,pitch:.15},1/72);
    }
    assert.deepEqual(position(named),position(plain));
    assert.equal(named.passed,0);
    assert.equal(named.hits,0);
    assert.equal(deployParachute(named,'finish'),false);
    assert.ok(deployParachute(named,'manual'));
    resetFlight(named);
    assert.equal(named.exitId,id);
    assert.equal(named.heightAssist,false);
    assert.equal(named.phase,'ready');
    const other=course===muerrenCourse?viamalaCourse:muerrenCourse;
    assert.equal(resolveFreeExit(other,id),'hoch');
    assert.equal(selectedFreeLine(other,id),null);
    setFlightActivity(named,'free',baseId,true);
    assert.equal(named.heightAssist,course===viamalaCourse);
  });
}
