import {sampleFlightProximity} from './flight-proximity.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi,v));

// Directional double taps warn of nearby geometry, a single firm tap marks a
// new maneuver, and spaced bilateral beats convey sustained airspeed.
// The frame clock drives every pulse; there are no timers left after pausing.
export function feedbackCue(state, metrics, now, proximity = null) {
  const turn = clamp(metrics.maneuver, 0, 1), speed = clamp(metrics.speed, 0, 1);
  if (turn < .23) state.armed = true;
  if (Number.isFinite(proximity?.distance) && proximity.distance <= 18) {
    const close = 1 - clamp(proximity.distance / 18, 0, 1);
    const side = proximity.kind === 'ground' ? 0 : Math.sign(proximity.side);
    const strength = .47 + .48 * close;
    if (state.secondAt && now >= state.secondAt) {
      state.secondAt = 0;
      // A slow render can pass the nominal 152-ms beat. Still complete the
      // pair before its next cycle and leave silence after the delayed tap.
      if (now < state.nextNear) {
        state.nextNear = Math.max(state.nextNear, now + 320);
        return {kind:'proximity', strength:strength * .77, duration:52, side};
      }
    }
    if (now < (state.nextNear || 0)) return null;
    state.secondAt = now + 152;
    state.nextNear = now + 930 - 410 * close;
    state.nextManeuver = Math.max(state.nextManeuver || 0, now + 285);
    state.nextSpeed = Math.max(state.nextSpeed || 0, now + 480);
    return {kind:'proximity', strength, duration:Math.round(54 + 32 * close), side};
  }
  state.secondAt = 0;
  const side = Math.abs(metrics.side) > .18 ? Math.sign(metrics.side) : 0;
  const reversed = side && state.lastSide && side === -state.lastSide;
  if (turn >= .36 && (state.armed || reversed) && now >= (state.nextManeuver || 0)) {
    state.armed = false;
    state.lastSide = side;
    state.nextManeuver = now + 420;
    state.nextSpeed = Math.max(state.nextSpeed || 0, now + 410);
    return {kind:'maneuver', strength:.40 + .49 * turn, duration:Math.round(44 + 56 * turn), side};
  }
  if (speed >= .22 && now >= (state.nextSpeed || 0)) {
    state.nextSpeed = now + 1120 - 465 * speed;
    return {kind:'speed', strength:.29 + .41 * speed, duration:Math.round(65 + 38 * speed), side:0};
  }
  return null;
}

// Wind accents keep their own cadence, including when controller haptics are muted.
function windCue(state, metrics, now) {
  const turn = metrics.maneuver, speed = metrics.speed;
  if (turn < .28) state.armed = true;
  if (now < state.next) return null;
  if (turn >= .49 && state.armed) {
    state.armed = false;
    state.next = now + 550;
    return {kind:'maneuver', strength:.15 + .40*turn, duration:60, side:metrics.side};
  }
  if (speed > .50) {
    state.next = now + 1250;
    return {kind:'speed', strength:.09 + .18*speed, duration:65, side:0};
  }
  return null;
}

export function pulseController(pad, strength, duration) {
  if (!pad || !Number.isFinite(strength) || !Number.isFinite(duration)) return false;
  const stopping = strength === 0 && duration === 0;
  if (!stopping && (strength <= 0 || duration <= 0)) return false;
  strength = clamp(strength,0,1);
  const legacy = pad.hapticActuators?.[0];
  const standard = pad.vibrationActuator;
  try {
    let result;
    if (typeof legacy?.pulse === 'function') result = legacy.pulse(strength, duration);
    else if (stopping && typeof standard?.reset === 'function') result = standard.reset();
    else if (typeof standard?.playEffect === 'function') result = standard.playEffect('dual-rumble',{
      duration, startDelay:0, strongMagnitude:strength*.72, weakMagnitude:strength,
    });
    else return false;
    Promise.resolve(result).catch(()=>{});
    return true;
  } catch { return false; }
}

export function createFeedback(getSettings, vibrate, canVibrate = () => true, senseProximity = sampleFlightProximity) {
  const windGate = {next:0, armed:true};
  let hapticGate = {armed:true}, nextScan = 0, nearest = null;
  let sampledFlight = false, hasPulsed = false, waitingForLineTension = false;
  let ctx, noise, wind, filter, stereo, nextWind=0;
  function activate() {
    if (!getSettings().sound) return;
    try {
      if (!ctx) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        ctx = new Context();
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate*2), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
        const source=ctx.createBufferSource(); source.buffer=noise; source.loop=true;
        wind = ctx.createGain(); wind.gain.value=0;
        filter=ctx.createBiquadFilter(); filter.type='lowpass';
        stereo=ctx.createStereoPanner?.();
        source.connect(filter); filter.connect(wind);
        if(stereo){wind.connect(stereo);stereo.connect(ctx.destination);}else wind.connect(ctx.destination);
        source.start();
      }
      if (ctx.state==='suspended') ctx.resume().catch(()=>{});
    } catch { /* Flight remains usable when the device has no audio output. */ }
  }
  function audible() { return ctx && ctx.state==='running' && getSettings().sound; }
  function accent(hz, length, peak, noisy=false) {
    if (!audible()) return;
    const t=ctx.currentTime, voice=noisy?ctx.createBufferSource():ctx.createOscillator();
    const env=ctx.createGain(), fx=ctx.createBiquadFilter();
    if(noisy){voice.buffer=noise;fx.type='bandpass';fx.Q.value=.7;fx.frequency.setValueAtTime(hz,t);fx.frequency.exponentialRampToValueAtTime(Math.max(65,hz*.4),t+length);}
    else {voice.frequency.setValueAtTime(hz,t);voice.frequency.exponentialRampToValueAtTime(hz*1.12,t+length);}
    env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(peak,t+.015);env.gain.exponentialRampToValueAtTime(.0001,t+length);
    if(noisy){voice.connect(fx);fx.connect(env);}else voice.connect(env);
    env.connect(ctx.destination);
    voice.onended=()=>{voice.disconnect();fx.disconnect();env.disconnect();};
    voice.start(t);voice.stop(t+length+.01);
  }
  function resetPattern() {
    hapticGate = {armed:true};
    nextScan = 0;
    nearest = null;
    sampledFlight = false;
  }
  function stopHaptics() {
    if (hasPulsed) vibrate(0,0,0);
    hasPulsed = false;
    if (sampledFlight) resetPattern();
  }
  function pulse(strength, duration, side) {
    if (!getSettings().haptics || !canVibrate()) return;
    hasPulsed = true;
    vibrate(strength,duration,side);
  }
  function updateHaptics(f, now) {
    if (!getSettings().haptics || !canVibrate() || f.phase==='paused' || f.phase==='ready' || f.phase==='finished') {
      stopHaptics();
      return;
    }
    // Give deployment/impact their own short, finite pulse on entry.
    if (f.phase!=='flying') {
      if (sampledFlight) resetPattern();
      return;
    }
    sampledFlight = true;
    if (now >= nextScan) {
      nearest = senseProximity(f);
      nextScan = now + 100;
    }
    const cue = feedbackCue(hapticGate, f.feedback, now, nearest);
    if (cue) pulse(cue.strength,cue.duration,cue.side);
  }
  function update(f,now,force=false) {
    const flying=f.phase==='flying';
    updateHaptics(f,now);
    if(waitingForLineTension && f.phase==="canopy" && f.canopy?.open>=.36){
      waitingForLineTension=false;
      pulse(.29,78,0);
      accent(580,.24,.15,true);
    }else if(f.phase!=="canopy" && f.phase!=="paused"){
      waitingForLineTension=false;
    }
    if(flying && audible()){
      const c=windCue(windGate,f.feedback,now);
      if(c?.kind==='maneuver') accent(1450,.15,.10,true);
      else if(c?.kind==='speed') accent(920,.27,.065,true);
    }else {windGate.armed=true;windGate.next=0;}
    if(!ctx || !wind || (!force && now<nextWind))return;
    nextWind=now+60;
    const p=clamp((f.travelSpeed-24)/52,0,1), t=ctx.currentTime;
    const level=flying ? .025+.125*p*p : f.phase==='canopy' ? .018+.06*(1-f.canopy.open) : 0;
    wind.gain.setTargetAtTime(getSettings().sound?level:0,t,.11);
    filter.frequency.setTargetAtTime(630+3000*p,t,.14);
    if(stereo) stereo.pan.setTargetAtTime(clamp(f.roll*.42,-.4,.4),t,.16);
  }
  function impact(info) {
    if(!info)return;
    const soft=info.kind==='touchdown', lava=info.kind==='lava';
    pulse(soft ? .24 : lava ? .53 : .46+.42*info.severity,soft?65:140,0);
    accent(soft?640:lava?1080:230,soft ? .17 : lava ? .34 : .26,soft ? .09 : .22,true);
    if(!soft&&!lava) accent(64,.20,.12);
  }
  function deploy(){
    waitingForLineTension=true;
    pulse(.34,70,0);
    accent(1490,.22,.13,true);
  }
  return {activate,update,impact,deploy,stopHaptics,gate:()=>accent(740,.18,.045),finish:()=>accent(575,.28,.065)};
}
