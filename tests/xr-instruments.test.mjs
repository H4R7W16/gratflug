import test from 'node:test';
import assert from 'node:assert/strict';
import {HUD_LAYOUT,drawMeters,drawReplayMeters} from '../docs/xr-instruments.mjs';

function panel() {
  const words = [], shapes = [];
  let uploads = 0;
  const ctx = {
    clearRect(){words.length=0;shapes.length=0;},
    beginPath(){},fill(){},stroke(){},roundRect(x,y,w,h){shapes.push({x,y,w,h});},
    fillRect(x,y,w,h){shapes.push({x,y,w,h});},
    measureText(txt){return {width:.55*parseFloat(this.font.split(' ')[1])*txt.length};},
    fillText(txt,x,y){words.push({txt,x,y,color:this.fillStyle,px:parseFloat(this.font.split(' ')[1])});},
  };
  return {ctx, words, shapes, texture:{set needsUpdate(v){if(v)uploads++;}},get uploads(){return uploads;}};
}
const state = () => ({phase:'flying',activity:'gates',hits:2,clearance:25,travelSpeed:40,course:{gates:Array(8)}});

test('speed and clearance are primary readings; the flight line between the two cards stays clear',()=>{
  const p=panel(),f=state();
  drawMeters(p,f,'Tor 3 · 80 m');
  assert.deepEqual(p.words.filter(t=>t.px>=70).map(t=>t.txt),['144','25']);
  assert.ok(p.words.every(t=>t.px>=25));
  assert.match(p.words.map(t=>t.txt).join(' '),/Trigger Rauch/);
  assert.ok(p.shapes.every(s=>s.x+s.w<=570||s.x>=710));
  assert.match(p.words.map(t=>t.txt).join(' '),/Beide Stickklicks Schirm/);
  f.clearance=9.8;drawMeters(p,f,'Tor 3 · 80 m',false);
  assert.notEqual(p.words.find(t=>t.txt==='10').color,p.words.find(t=>t.txt==='144').color);
  assert.match(p.words.map(t=>t.txt).join(' '),/B \/ Y Schirm/);
});

test('only changes visible on the instruments upload a new texture',()=>{
  const p=panel(),f=state(),goal='Tor 3 · 80 m';
  assert.equal(drawMeters(p,f,goal),true);assert.equal(p.uploads,1);
  f.travelSpeed+=.01;f.freeDrop=12;f.freeDistance=330;f.clearance+=.1;
  assert.equal(drawMeters(p,f,goal),false);assert.equal(p.uploads,1);
  assert.equal(drawMeters(p,f,'Tor 3 · 79 m'),true);assert.equal(p.uploads,2);
  f.phase='canopy';f.canopy={open:.15};
  assert.equal(drawMeters(p,f,''),true);
  assert.ok(!p.words.some(w=>w.txt==='Auswertung'));
  assert.match(p.words.map(t=>t.txt).join(' '),/Trigger Rauch/);
  assert.ok(p.words.some(w=>w.txt.includes('wird ausgezogen')));
  f.canopy.open=.45;assert.equal(drawMeters(p,f,''),true);
  assert.ok(p.words.some(w=>w.txt.includes('Kappe füllt sich')));
  f.canopy.open=.8;assert.equal(drawMeters(p,f,''),false);
  f.canopy.open=1;assert.equal(drawMeters(p,f,''),true);
  assert.match(p.words.map(t=>t.txt).join(' '),/B \/ Y Auswertung/);
});

test('instrument tops sit below the central visual field and their physical proportions match the texture',()=>{
  const layout=HUD_LAYOUT;
  const topY=layout.y+Math.cos(layout.tilt)*layout.height/2;
  const topZ=layout.z+Math.sin(layout.tilt)*layout.height/2;
  const topDown=Math.atan2(-topY,-topZ)*180/Math.PI;
  assert.ok(topDown>=14&&topDown<19);
  assert.ok(Math.abs(layout.width/layout.height-layout.pixelsWide/layout.pixelsHigh)<.03);
});

test('the replay HUD names the personal recording, shows time, controls and pause independently from flight instruments',async()=>{
  const p=panel(),r={time:12.4,duration:65.7,paused:false};
  assert.equal(drawReplayMeters(p,r,3),true);
  const shown=()=>p.words.map(w=>w.txt).join(' ');
  assert.match(shown(),/Mein Flug/);assert.match(shown(),/0:12\s*\/\s*1:05/);
  assert.match(shown(),/Trigger Pause/);assert.match(shown(),/Griff Zur Auswertung/);
  assert.match(shown(),/A\/X Ansicht/);assert.doesNotMatch(shown(),/Schirm|Tore|Geschwindigkeit/);
  assert.equal(drawReplayMeters(p,{...r,time:12.5},3),false);
  drawReplayMeters(p,{...r,paused:true},2);assert.match(shown(),/Pausiert/);assert.match(shown(),/Trigger Weiter/);
  assert.match(shown(),/A Ansicht/);assert.ok(p.shapes.every(s=>s.x+s.w<=570||s.x>=710));
  drawReplayMeters(p,{...r,time:r.duration,paused:true},3);assert.match(shown(),/Beendet/);assert.match(shown(),/Trigger Von vorn/);
  drawReplayMeters(p,r,0);assert.match(shown(),/Controller/);assert.doesNotMatch(shown(),/Trigger|Griff/);
  assert.equal(drawMeters(p,state(),'Tor 3'),true);assert.doesNotMatch(shown(),/Wiedergabe|Meinen Flug/);
});

test('Replaykameras zeigen ihren Namen und die in der aktuellen Sicht verfügbaren Controlleraktionen',()=>{
  const p=panel(),r={time:8,duration:21,paused:true,view:'orbit',viewLabel:'Orbit'};
  const shown=()=>p.words.map(w=>w.txt).join(' ');
  assert.equal(drawReplayMeters(p,r,3),true);
  assert.match(shown(),/Orbit/);assert.match(shown(),/L-Stick ↔ Drehen/);assert.match(shown(),/L-Stick ↕ Höhe/);assert.match(shown(),/R-Stick ↕ Abstand/);
  assert.match(shown(),/0:08 \/ 0:21/);
  assert.equal(drawReplayMeters(p,r,3),false);
  for(const [view,viewLabel] of [['front','Frontkamera'],['curve','Kurvenkamera'],['gravel','Kiesbank']]){
    assert.equal(drawReplayMeters(p,{...r,view,viewLabel},3),true);
    assert.ok(p.words.some(w=>w.txt===viewLabel));assert.doesNotMatch(shown(),/Drehen|Abstand/);
    assert.equal(shown().includes('B/Y Zur Passage'),['curve','gravel'].includes(view));
  }
  drawReplayMeters(p,{...r,view:'curve',viewLabel:'Kurvenkamera'},1);assert.match(shown(),/Y Zur Passage/);
  drawReplayMeters(p,r,2);assert.match(shown(),/Stick ↔ Drehen/);assert.match(shown(),/Gedrückt ↕ Abstand/);
  assert.ok(p.words.every(w=>w.px>=24));
  assert.ok(p.shapes.every(s=>s.x+s.w<=570||s.x>=710));
});

test('Automatik zeigt den Bildnamen sofort und bietet ausschließlich die für die Regie verfügbaren Aktionen',()=>{
  const p=panel(),r={time:12.12,duration:52,paused:true,view:'auto',viewLabel:'Automatik',shotLabel:'Am Felsbogen'};
  const shown=()=>p.words.map(w=>w.txt).join(' ');
  drawReplayMeters(p,r,3);
  assert.match(shown(),/Mein Flug · Automatik/);assert.match(shown(),/Am Felsbogen/);
  assert.match(shown(),/A\/X Manuell wählen/);assert.match(shown(),/Trigger Weiter/);
  assert.doesNotMatch(shown(),/Orbit steuern|Zur Passage/);
  assert.ok(p.words.find(w=>w.txt===r.shotLabel).px>=40);
  assert.equal(drawReplayMeters(p,{...r,time:12.2},3),false);
  const next={...r,time:12.24,shotLabel:'Über der Kiesbank'};
  assert.equal(drawReplayMeters(p,next,3),true);assert.match(shown(),/Über der Kiesbank/);
  drawReplayMeters(p,{...next,view:'curve',viewLabel:'Kurvenkamera'},1);
  assert.match(shown(),/X Ansicht/);assert.match(shown(),/Y Zur Passage/);
  assert.doesNotMatch(shown(),/Kiesbank|Manuell wählen|Automatik/);
});
