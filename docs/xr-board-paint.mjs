import {t as locText} from './i18n.mjs';
import {atlasColumns,atlasVisibleRows} from './xr-board-atlas.mjs';

const ink='#10150e';
export const white='#f3f5ee', muted='#b9c4c4', mint='#a9f3d8';
const quiet='#859191', line='#3b464a', focusFill='#d8f451';
const font=(weight,size)=>weight+' '+size+'px system-ui,sans-serif';

export function label(c,txt,x,y,size=30,color=white,weight=550) {
  c.font=font(weight,size);c.fillStyle=color;c.fillText(txt,x,y);
}
export function fitted(c,text,x,y,maxWidth,size=31,color=white,weight=600) {
  c.font=font(weight,size);
  const width=c.measureText(text).width;
  label(c,text,x,y,width>maxWidth?Math.max(1,size*maxWidth/width):size,color,weight);
}
function linesFor(c,text,width) {
  const lines=[];let line='';
  for(const word of text.split(/\s+/)){
    const candidate=line?line+' '+word:word;
    if(line&&c.measureText(candidate).width>width){lines.push(line);line=word;}
    else line=candidate;
  }
  if(line)lines.push(line);
  return lines;
}
// Fit the complete copy inside the allocated block. Every baseline stays clear
// of the adjacent section, including on the longer surveyed-course briefings.
export function paragraph(c,text,x,top,w,h,size=33,color=white,weight=550) {
  const leading=1.18;
  c.font=font(weight,size);let lines=linesFor(c,text,w);
  while(size>20&&size*leading*lines.length>h){
    size--;c.font=font(weight,size);lines=linesFor(c,text,w);
  }
  lines.forEach((line,i)=>label(c,line,x,top+size*(.84+i*leading),size,color,weight));
}
export function box(c,x,y,w,h,fill,stroke,radius=14) {
  c.beginPath();c.roundRect(x,y,w,h,radius);c.fillStyle=fill;c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}
}
const magnitude=value=>Math.round(Math.min(1,Math.abs(value))*100);
function sideReading(value) {
  const amount=magnitude(value);
  return amount ? amount+' % '+(value<0?'links':'rechts') : '0 %';
}
function angleReading(angle,negative,positive) {
  const rounded=Math.round(Math.abs(angle));
  return rounded ? rounded+'° '+(angle<0?negative:positive) : '0°';
}
function signedMeter(c,x,y,width,value,zone=0) {
  const middle=x+width/2,half=width/2;
  const signed=Math.max(-1,Math.min(1,value))*half;
  c.fillStyle='#324c58';c.fillRect(x,y,width,9);
  if(zone>0){
    const radius=Math.min(1,zone)*half;
    c.fillStyle='#778b93';c.fillRect(middle-radius,y,2*radius,9);
  }
  c.fillStyle=mint;c.fillRect(Math.min(middle,middle+signed),y,Math.abs(signed),9);
  c.fillStyle=white;c.fillRect(middle-1,y-3,2,15);
  c.fillRect(middle+signed-2,y-4,4,17);
}

export function headPracticePanel(c,page,step,preview,s,{pose,message,pair,paused,onboarding,connectedPair,title,task,viewKey}) {
  const probe=page==='headTry', pitchStep=page==='headMeasurePitch', rollStep=page==='headMeasureRoll';
  const dead=s.headDeadzone;
  const rest=page==='headMeasureNeutral',span=page==='armMeasureSpan';
  // The two readouts frame a clear central sightline through to the landscape or pilot.
  c.clearRect(0,0,1080,684);
  box(c,36,109,1008,118,'#101f27','#66888c',16);
  fitted(c,probe?'Steuerprobe · Live-Tutorial':title,59,155,617,41,white,740);
  const info=s.view==='chase'&&s.pilotTransparency===100?'Kamera · Figur 100 % transparent':
    probe&&preview?.reference==='temporary'?'Ruhepunkt für diese Probe':
    rest||span?(connectedPair?'Beide Controller':'Ein Controller'):'Ansprechschwelle ±'+dead+'°';
  fitted(c,info,681,152,337,28,mint,650);
  paragraph(c,message||(probe?task:pose),60,166,961,54,29,message?'#ffda9c':white,600);

  function readout(x,title,value,detail,amount,zone=0,selected=false,wing=false){
    box(c,x,244,295,195,'#12262e',selected?mint:'#506b74',14);
    fitted(c,title,x+19,285,257,28,mint,680);
    fitted(c,value,x+19,332,257,36,white,740);
    if(wing){
      c.fillStyle=line;c.fillRect(x+20,354,255,9);
      c.fillStyle=mint;c.fillRect(x+20,354,255*Math.min(1,Math.max(0,amount)),9);
    }else signedMeter(c,x+20,354,255,amount,zone);
    paragraph(c,detail,x+19,379,257,47,27,muted,610);
  }
  function armReadout(x,name,side,angle,open){
    const tracked=Number.isFinite(angle),measured=Number.isFinite(open);
    const degrees=tracked?Math.round(angle*180/Math.PI)+'°':'–';
    readout(x,name,degrees,measured?'Flügel '+magnitude(open)+' % offen':'Tracking ausstehend',measured?open:0,0,span,true);
    if(!tracked)return;
    const torsoX=x+230,shoulderX=torsoX+side*8,shoulderY=307;
    const handX=shoulderX+side*Math.sin(angle)*41,handY=shoulderY+Math.cos(angle)*41;
    c.save();
    c.fillStyle='#627d87';c.beginPath();c.arc(torsoX,shoulderY-13,7,0,Math.PI*2);c.fill();
    box(c,torsoX-8,shoulderY-4,16,30,'#627d87',undefined,5);
    c.lineCap='round';c.strokeStyle=mint;c.lineWidth=6;
    c.beginPath();c.moveTo(shoulderX,shoulderY);c.lineTo(handX,handY);c.stroke();
    c.fillStyle=white;c.beginPath();c.arc(handX,handY,4.5,0,Math.PI*2);c.fill();
    c.restore();
  }
  let status='',detail='';
  if(preview){
    const {pitch,turn,pitchDeg,rollDeg,headPitch,armTurn,assist,stickTurn,stickPitch}=preview;
    const measuredPitch=angleReading(pitchDeg,'tiefer','höher'),measuredRoll=angleReading(rollDeg,'links','rechts');
    const pitchFull=dead+s.headPitchTravel,rollFull=dead+s.headRollTravel;
    const nickValue=magnitude(pitch)?(pitch<0?'Abtauchen  ':'Abfangen  ')+magnitude(pitch)+' %':'Gleitwinkel neutral';
    const turnValue=magnitude(turn)?'Kurve  '+sideReading(turn):'Kurve neutral';
    const showArms=(probe||span||rest)&&pair;
    if(showArms){
      armReadout(36,'Linker Arm',-1,preview.leftArmAngle,preview.leftOpen);
      armReadout(749,'Rechter Arm',1,preview.rightArmAngle,preview.rightOpen);
    }
    if(probe){
      if(!showArms){
        readout(36,'Nicken',nickValue,measuredPitch,pitch);
        readout(749,locText("Kurve"),turnValue,measuredRoll,turn);
      }
      const source=stickPitch?'Stick steuert':Math.abs(pitchDeg)>dead?'Kopf aktiv':'In der Neutralzone';
      const bank=pair && !stickTurn?'Arme '+sideReading(armTurn)+'   ·   Kopfbonus '+sideReading(assist):
        (pair?'Stick lenkt   ':'Stick ')+sideReading(stickTurn);
      status=nickValue+'     |     '+turnValue;
      detail=source+'   ·   Kopf '+magnitude(headPitch)+' %     |     '+bank;
    }else{
      if(!showArms){
        readout(36,'Nicken',measuredPitch,'Voll ab '+pitchFull+'°',pitchDeg/pitchFull,dead/pitchFull,pitchStep);
        readout(749,'Seitneigung',measuredRoll,'Voll ab '+rollFull+'°',rollDeg/rollFull,dead/rollFull,rollStep);
      }
      if(pitchStep||rollStep){
        const angle=pitchStep?pitchDeg:rollDeg,command=pitchStep?headPitch:preview.headRoll;
        status='Kopfweg '+(pitchStep?measuredPitch:measuredRoll)+'   ·   '+(Math.abs(angle)>dead?'Aktiv':'Neutralzone')+
          '   ·   '+(pitchStep?'Nickbefehl ':'Kopfweg ')+magnitude(command)+' %';
      }else if(span)status=connectedPair?'Beide Arme beim Bestätigen auf Schulterhöhe halten.':'Die Spannweitenmessung wird übersprungen.';
      else status='Halte die gewünschte Ruhehaltung beim Bestätigen.';
    }
  }else status='Halte den Controller sichtbar, bis die Messwerte erscheinen.';
  box(c,36,455,1008,119,'#101f27','#66888c',15);
  if(rest)detail='Starte im Sitzen. VR-Flug kann Übelkeit auslösen. Pausiere bei Unwohlsein.';
  fitted(c,status,60,detail?484:495,960,27,mint,640);
  if(detail)fitted(c,detail,60,512,960,25,rest?'#ffda9c':muted,600);
  c.fillStyle=line;c.fillRect(60,520,960,2);
  const next=probe?(onboarding?(paused?locText("Weiterfliegen"):locText("Flug starten")):(paused?'Zur Flugpause':'Flugbereit')):
    span&&!connectedPair?'Ohne Spannweite weiter':step.button;
  fitted(c,'Trigger  ·  '+next,60,556,365,28,white,720);
  fitted(c,viewKey+(s.view==='first'?'  ·  Figur ansehen':'  ·  Egoansicht'),450,556,239,26,white,650);
  fitted(c,(connectedPair?locText("Beide Sticks"):locText("Griff"))+'  ·  Abbrechen',711,556,309,26,white,650);
}

export function surface(c,context,location) {
  c.clearRect(0,0,1080,684);
  box(c,4,4,1072,676,'#141b1f','#586361',18);
  const wing=(x,y)=>{c.beginPath();c.moveTo(x,y);c.lineTo(x+15,y-17);c.lineTo(x+29,y);c.lineTo(x+19,y);c.lineTo(x+15,y-6);c.lineTo(x+10,y);c.closePath();c.fillStyle=focusFill;c.fill();};
  wing(40,52);label(c,'GRATFLUG',80,54,24,white,800);
  c.fillStyle=line;c.fillRect(217,29,2,29);
  fitted(c,context,237,54,195,26,white,650);
  c.font=font(550,25);
  const max=590,size=Math.min(25,25*max/Math.max(1,c.measureText(location).width));
  c.font=font(550,size);
  label(c,location,1037-c.measureText(location).width,54,size,muted,550);
  c.fillStyle=line;c.fillRect(40,77,1000,2);
}
export function phaseChoices(c,items,index) {
  const x=650,w=388,h=52,gap=9;
  items.forEach(([key,name],i)=>{
    const y=167+i*(h+gap),active=i===index;
    box(c,x,y,w,h,active?focusFill:'#232d30',active?'#e5ff80':line,8);
    if(active){
      c.beginPath();c.moveTo(x+17,y+18);c.lineTo(x+25,y+26);c.lineTo(x+17,y+34);
      c.strokeStyle=ink;c.lineWidth=3;c.stroke();
    }
    fitted(c,name,x+41,y+36,w-57,30,active?ink:white,active?760:590);
  });
}
export function atlasCards(c,courses,focus,current,lookup,photos,firstRow=0) {
  const w=490,h=115;
  const start=firstRow*atlasColumns, stop=Math.min(courses.length,start+atlasVisibleRows*atlasColumns);
  if(courses.length>atlasVisibleRows*atlasColumns){
    const range='Kurse '+(start+1)+'–'+stop+' von '+courses.length;
    const size=25;
    c.font=font(650,size);
    label(c,range,1037-c.measureText(range).width,132,size,muted,650);
  }
  for(let i=start;i<stop;i++){
    const course=courses[i], slot=i-start;
    const x=42+(slot%atlasColumns)*507,y=157+Math.floor(slot/atlasColumns)*126;
    const active=i===focus,chosen=course.id===current;
    const g=lookup(course.id),photo=photos.get(course.id);
    box(c,x,y,w,h,active?focusFill:'#263032',active?'#e7ff8b':line,8);
    if(photo){
      const pw=126,ph=99,ratio=pw/ph,sw=Math.min(photo.width,photo.height*ratio);
      const sh=sw/ratio;
      c.drawImage(photo,(photo.width-sw)/2,(photo.height-sh)/2,sw,sh,x+8,y+8,pw,ph);
    }
    const tx=x+(photo?149:21),tw=x+w-tx-14;
    fitted(c,g.name,tx,y+43,tw,31,active?ink:white,750);
    fitted(c,g.place,tx,y+73,tw,24,active?ink:muted,550);
    if(chosen)fitted(c,'Aktueller Kurs',tx,y+101,tw,22,active?ink:focusFill,700);
  }
}
export function settingRows(c,items,cursor,values,isLocked) {
  const dy=items.length>6?44:items.length>5?51:59;
  items.forEach(([key,name],i)=>{
    const y=159+dy*i,focus=i===cursor,locked=isLocked(key);
    box(c,42,y,996,dy-6,focus?focusFill:'#202a2d',focus?'#ecff97':undefined,9);
    if(focus){c.fillStyle=ink;c.beginPath();c.moveTo(57,y+dy/2-8);c.lineTo(65,y+dy/2-1);c.lineTo(57,y+dy/2+6);c.closePath();c.fill();}
    const color=focus?ink:locked?quiet:white;
    const base=y+dy/2+8;
    fitted(c,name,78,base,485,30,color,focus?750:550);
    if(values[key]!=null)fitted(c,String(values[key]),571,base,444,29,focus?ink:locked?quiet:mint,680);
  });
}
export function dock(c,rows) {
  c.fillStyle=line;c.fillRect(40,551,1000,2);
  rows.forEach((items,row)=>{
    const y=566+row*51;
    const col=1000/items.length;
    for(const [index,[key,action]] of items.entries()){
      const x=40+index*col;
      c.font=font(750,24);
      const keyWidth=c.measureText(key).width+22;
      box(c,x,y,keyWidth,37,'#293335','#59696a',6);
      label(c,key,x+11,y+27,24,white,750);
      fitted(c,action,x+keyWidth+10,y+28,col-keyWidth-22,27,muted,620);
    }
  });
}
