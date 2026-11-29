import {t as locText} from './i18n.mjs';
import {canopyOpeningLabel,needsCanopyPrompt} from './course-guide.mjs';
import {freeGlideRatio} from './free-flight.mjs';

export const HUD_LAYOUT = Object.freeze({
  width: 1.34, height: .30, pixelsWide: 1280, pixelsHigh: 288,
  x: 0, y: -.59, z: -1.55, tilt: -.27,
});

const numbers = new Intl.NumberFormat(locText("de-DE"), {maximumFractionDigits: 0});
const glide = new Intl.NumberFormat(locText("de-DE"), {maximumFractionDigits: 1});
const ink = '#10232a', white = '#f6faf6', muted = '#c6d6d8', mint = '#a3efcc', amber = '#ffcf87';
const lastReading = new WeakMap();
const cardWidth = 552, left = 6, right = 722;

function font(c, size, weight) {
  c.font = weight + ' ' + size + 'px system-ui, sans-serif';
}
function text(c, words, x, y, size, color, weight, available) {
  font(c, size, weight);
  if (available) {
    const width = c.measureText(words).width;
    if (width > available) font(c, Math.floor(size * available / width), weight);
  }
  c.fillStyle = color;
  c.fillText(words, x, y);
}
function card(c, x) {
  c.beginPath(); c.roundRect(x, 4, cardWidth, 280, 19);
  c.fillStyle = ink; c.fill();
  c.lineWidth = 2; c.strokeStyle = '#668187'; c.stroke();
  c.fillStyle = '#3b555b'; c.fillRect(x + 22, 155, cardWidth - 44, 2);
}

function metric(c, x, value, unit, caption, color) {
  const inset = x + 23;
  font(c, 82, 760);
  const valueWidth = c.measureText(value).width;
  text(c, value, inset, 131, 82, color, 760);
  text(c, unit, inset + valueWidth + 12, 129, 40, muted, 650);
  text(c, caption, inset + 2, 49, 32, color === amber ? amber : muted, 650);
}

function shortcuts(c, x, items) {
  const width = cardWidth - 44;
  // Reserve a shared baseline for button caps and actions. Scale the complete
  // row together if a controller label needs more space in the browser font.
  font(c, 27, 720);
  const keys = items.map(([key]) => c.measureText(key).width);
  font(c, 27, 570);
  const labels = items.map(([,action]) => c.measureText(action).width);
  const capPadding=items.length===3?6:8;
  const actionGap=items.length===3?5:9;
  const groupGap=items.length===3?6:20;
  const fixed=(2*capPadding+actionGap+1)*items.length+groupGap*(items.length-1);
  const sum = keys.reduce((a,b) => a+b, 0) + labels.reduce((a,b) => a+b, 0);
  const size = Math.min(27, Math.floor(27 * (width - fixed) / sum));
  const ratio = size / 27;
  let px = x + 22;
  for (let i = 0; i < items.length; i++) {
    const [key, action] = items[i], cap = Math.ceil(keys[i] * ratio) + 2*capPadding;
    c.fillStyle = '#314a52'; c.beginPath(); c.roundRect(px, 230, cap, 39, 7); c.fill();
    text(c, key, px + capPadding, 259, size, white, 720);
    px += cap + actionGap;
    text(c, action, px, 259, size, muted, 570);
    px += labels[i] * ratio + groupGap;
  }
}

export function drawMeters(panel, f, target, pair = true) {
  const canopy = f.phase === 'canopy', open = canopy && f.canopy.open >= 1;
  const free = f.activity === 'free', boundary = Boolean(f.boundaryWarning);
  const deployPrompt = needsCanopyPrompt(f);
  const speed = numbers.format(Math.max(0, f.travelSpeed || 0) * 3.6);
  const agl = numbers.format(Math.max(0, f.clearance || 0));
  const low = Number.isFinite(f.clearance) && f.clearance < 10;
  const score = free ? locText("Weg ") + numbers.format(f.freeDistance || 0) + ' m' :
    f.course.requiredPassages ? locText("Unterflüge ") + f.passageIndex + '/' + f.course.requiredPassages.length :
    locText("Tore ") + f.hits + '/' + f.course.gates.length;
  const drop = Math.round(f.freeDrop || 0);
  let status = target || '';
  if (canopy) status = (open ? locText("Schirmflug") : canopyOpeningLabel(f.canopy.open)) + (boundary ? ' · Gebietsrand' : '');
  else if (free && !status) status = numbers.format(Math.abs(drop)) + ' m ' + (drop < 0 ? locText("Höhengewinn") : locText("Höhenverlust"));
  const ratio = free && !boundary && !canopy ? freeGlideRatio(f) : null;
  const context = Number.isFinite(ratio) ? score + '   ·   Gleitzahl ' + glide.format(ratio) : score;
  const signature = [speed, agl, low, status, context, boundary, canopy, open, pair, deployPrompt].join('|');
  if (lastReading.get(panel) === signature) return false;

  const c = panel.ctx;
  c.clearRect(0, 0, HUD_LAYOUT.pixelsWide, HUD_LAYOUT.pixelsHigh);
  // The open center extends all the way through the instrument line.
  card(c, left); card(c, right);
  metric(c, left, speed, 'km/h', locText("Geschwindigkeit"), white);
  metric(c, right, agl, 'm', locText("Höhe über Grund"), low ? amber : white);
  text(c, status, left + 23, 204, 35, boundary || deployPrompt ? amber : mint, 680, cardWidth - 46);
  text(c, context, right + 23, 204, 35, mint, 680, cardWidth - 46);
  shortcuts(c, left, [[locText("Griff"), locText("Pause")], ['Stick↓', locText("Menü")], ['Trigger',locText("Rauch")]]);
  const actions = [['A/X', locText("Sicht")]];
  if (!canopy) actions.push([pair ? locText("Beide Stickklicks") : 'B / Y', locText("Schirm")]);
  if (open) actions.push(['B / Y', locText("Auswertung")]);
  shortcuts(c, right, deployPrompt ? [[pair ? locText("Beide Sticks drücken") : locText("B / Y drücken"), locText("Schirm ziehen")]] : actions);
  lastReading.set(panel, signature);
  panel.texture.needsUpdate = true;
  return true;
}

function clock(seconds) {
  const total=Math.max(0,Math.floor(seconds));
  return Math.floor(total/60)+':'+String(total%60).padStart(2,'0');
}

export function drawReplayMeters(panel, playback, hands) {
  const position=clock(playback.time)+' / '+clock(playback.duration);
  const ended=playback.time>=playback.duration;
  const orbit=playback.view==='orbit';
  const passage=playback.view==='curve'||playback.view==='gravel';
  const viewLabel=playback.viewLabel||(playback.view==='chase'?locText("Verfolgeransicht"):locText("Ich-Perspektive"));
  const automatic=playback.view==='auto';
  const picture=automatic?(playback.shotLabel||locText("Wiedergabe")):viewLabel;
  const status=ended?locText("Beendet"):playback.paused?locText("Pausiert"):locText("Läuft");
  const signature=['replay',viewLabel,automatic,picture,orbit,passage,position,status,hands].join('|');
  if(lastReading.get(panel)===signature)return false;
  const c=panel.ctx;
  c.clearRect(0,0,HUD_LAYOUT.pixelsWide,HUD_LAYOUT.pixelsHigh);
  card(c,left);card(c,right);
  text(c,automatic?locText("Mein Flug · ")+viewLabel:locText("Mein Flug · Wiedergabe"),left+24,52,34,muted,650);
  text(c,picture,left+21,131,62,white,740,cardWidth-46);
  text(c,orbit?status+' · '+position:status,left+23,204,35,mint,670,cardWidth-46);
  if(orbit && hands){
    const pair=hands===3;
    text(c,locText("Orbit steuern"),right+24,49,32,muted,650);
    text(c,pair?locText("L-Stick ↔ Drehen"):locText("Stick ↔ Drehen"),right+23,100,37,white,650);
    text(c,pair?locText("L-Stick ↕ Höhe"):locText("Stick ↕ Höhe"),right+23,144,37,white,650);
    text(c,pair?locText("R-Stick ↕ Abstand"):locText("Gedrückt ↕ Abstand"),right+23,204,37,white,650);
  }else{
    text(c,locText("Flugzeit"),right+24,52,36,muted,650);
    text(c,position,right+21,133,65,white,740,cardWidth-46);
    const width=cardWidth-48;
    c.fillStyle='#3b555b';c.fillRect(right+24,186,width,8);
    c.fillStyle=mint;c.fillRect(right+24,186,width*Math.min(1,Math.max(0,playback.time/(playback.duration||1))),8);
  }
  if(hands){
    shortcuts(c,left,[['Trigger',ended?locText("Von vorn"):playback.paused?locText("Weiter"):locText("Pause")],[locText("Griff"),locText("Zur Auswertung")]]);
    const actions=[[hands===1?'X':hands===2?'A':'A/X',automatic?locText("Manuell wählen"):locText("Ansicht")]];
    if(passage)actions.push([hands===1?'Y':hands===2?'B':'B/Y',locText("Zur Passage")]);
    shortcuts(c,right,actions);
  }else text(c,locText("Controller ins Sichtfeld halten"),left+24,259,27,muted,570,cardWidth-46);
  lastReading.set(panel,signature);
  panel.texture.needsUpdate=true;
  return true;
}
