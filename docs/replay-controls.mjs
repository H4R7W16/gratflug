import {t as locText} from './i18n.mjs';
function clock(seconds, showTenths) {
  const ticks = showTenths ? Math.round(seconds * 10) : Math.floor(seconds) * 10;
  const whole = Math.floor(ticks / 10);
  const minutesSeconds = Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  return showTenths ? minutesSeconds + ',' + ticks % 10 : minutesSeconds;
}

// Relative orbit inputs in radians and metres. The camera model owns its limits.
const orbitSteps = {
  left: [-Math.PI / 12, 0, 0], right: [Math.PI / 12, 0, 0],
  up: [0, Math.PI / 24, 0], down: [0, -Math.PI / 24, 0],
  near: [0, 0, -1], far: [0, 0, 1],
};
const orbitKeys = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  '+': 'near', '=': 'near', '-': 'far', '−': 'far',
};

function connectOrbit(canvas, tools, adjust) {
  const pointers = new Map(), values = document.getElementById('replay-orbit-values');
  let enabled = false, radius = 8;
  function separation() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function pointerDown(event) {
    if (event.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    canvas.focus({preventScroll: true});
    event.preventDefault();
  }
  function pointerMove(event) {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const distance = pointers.size === 2 ? separation() : 0;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    last.x = event.clientX;
    last.y = event.clientY;
    if (pointers.size === 1) {
      const scale = Math.PI / Math.max(250, Math.min(canvas.clientWidth, canvas.clientHeight));
      adjust(dx * scale, -dy * scale, 0);
    } else {
      const next = separation();
      if (distance > 2 && next > 2) adjust(0, 0, radius * (distance / next - 1));
    }
  }
  function pointerUp(event) { pointers.delete(event.pointerId); }
  function wheel(event) {
    if (!event.deltaY) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    const fraction = Math.max(-.42, Math.min(.42, event.deltaY * unit * .0016));
    adjust(0, 0, radius * fraction);
  }
  function keyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = orbitSteps[orbitKeys[event.key]];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    adjust(...step);
  }
  tools.addEventListener('click', event => {
    const button = event.target.closest('button[data-orbit-step]');
    if (enabled && button) adjust(...orbitSteps[button.dataset.orbitStep]);
  });
  return function updateOrbit(state) {
    const show = state?.view === 'orbit' && typeof adjust === 'function';
    radius = state?.orbit?.radius ?? 8;
    if (show && tools.open && state.orbit) {
      const text = locText("Drehung ") + Math.round(state.orbit.yaw) + locText("° · Höhe ") + Math.round(state.orbit.elevation) +
        '° · Abstand ' + (Math.round(radius * 10) / 10).toLocaleString(locText("de-DE")) + ' m';
      if (values.textContent !== text) values.textContent = text;
    }
    if (enabled === show) return;
    enabled = show;
    tools.hidden = !show;
    canvas.classList.toggle('orbit-enabled', show);
    if (show) canvas.setAttribute('aria-describedby', 'replay-orbit-guide');
    else {
      for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      pointers.clear();
      tools.open = false;
      canvas.removeAttribute('aria-describedby');
    }
    const listener = show ? 'addEventListener' : 'removeEventListener';
    canvas[listener]('pointerdown', pointerDown);
    canvas[listener]('pointermove', pointerMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas[listener](type, pointerUp);
    canvas[listener]('wheel', wheel, {passive: false});
    canvas[listener]('keydown', keyDown);
  };
}

function syncViewOptions(select, views) {
  // Keep the native picker open and its focus intact while the replay advances.
  const options = select.options;
  if (views.length === options.length && views.every((v, i) => options[i].value === v.id && options[i].text === v.label)) return;
  select.replaceChildren(...views.map(v => new Option(v.label, v.id)));
}

export function createReplayControls({
  startReplay, toggleReplayPause, endReplay, seekReplay, switchView,
  selectReplayView, adjustReplayOrbit, selectReplayPassage,
}) {
  const get = id => document.getElementById(id);
  const watch = get('watch-replay'), panel = get('replay-controls');
  const toggle = get('replay-toggle'), slider = get('replay-position'), view = get('replay-view');
  const exit = get('replay-exit'), elapsed = get('replay-time'), total = get('replay-duration');
  const picker = get('replay-camera-picker'), passage = get('replay-passage');
  const shot = get('replay-shot'), shotLabel = get('replay-shot-label');
  const updateOrbit = connectOrbit(get('view'), get('replay-orbit'), adjustReplayOrbit);
  let active = false, lastDuration = -1, lastTenth = -1, lastClockTick = -1;

  watch.onclick = () => startReplay();
  toggle.onclick = () => toggleReplayPause();
  exit.onclick = () => endReplay();
  slider.hidden = typeof seekReplay !== 'function';
  slider.oninput = () => seekReplay?.(slider.valueAsNumber);
  picker.hidden = typeof selectReplayView !== 'function';
  view.onchange = () => selectReplayView?.(view.value);
  passage.onclick = () => selectReplayPassage?.();
  panel.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      endReplay();
    } else if (event.target !== view && event.key.toLowerCase() === 'v' && !event.repeat && typeof switchView === 'function') {
      event.preventDefault();
      switchView();
    }
  });
  panel.addEventListener('keyup', event => event.stopPropagation());

  function update(state, available, phase) {
    const playingReplay = Boolean(state);
    const showWatch = !playingReplay && available && (phase === 'finished' || phase === 'crashed');
    const hideWatch = !showWatch;
    if (watch.hidden !== hideWatch) watch.hidden = hideWatch;
    if (playingReplay !== active) {
      active = playingReplay;
      panel.hidden = !active;
      lastDuration = lastTenth = lastClockTick = -1;
      if (active) toggle.focus({preventScroll:true});
      else if (showWatch) queueMicrotask(() => {
        if (!active && !watch.hidden) watch.focus({preventScroll:true});
      });
    }
    const label = state?.view === 'auto' ? state.shotLabel || '' : '';
    if (shotLabel.textContent !== label) shotLabel.textContent = label;
    if (shot.hidden === Boolean(label)) shot.hidden = !label;
    updateOrbit(state);
    if (!state) return;
    const duration = Math.max(0, state.duration);
    const time = Math.min(duration, Math.max(0, state.time));
    const atEnd = state.paused && duration > 0 && time >= duration - 0.001;
    const action = atEnd ? locText("Noch einmal") : state.paused ? locText("Weiter") : locText("Pause");
    if (toggle.textContent !== action) toggle.textContent = action;
    syncViewOptions(view, state.views ?? []);
    if (view.value !== state.view) view.value = state.view;
    const showPassage = (state.view === 'curve' || state.view === 'gravel') && typeof selectReplayPassage === 'function';
    if (passage.hidden === showPassage) passage.hidden = !showPassage;
    const tenth = Math.round(time * 10), showTenths = duration < 10;
    const clockTick = showTenths ? tenth : Math.floor(time);
    const changedDuration = duration !== lastDuration;
    if (changedDuration) {
      slider.max = String(duration);
      total.textContent = clock(duration, showTenths);
      lastDuration = duration;
    }
    if (tenth !== lastTenth || changedDuration) {
      slider.value = String(time);
      lastTenth = tenth;
    }
    if (clockTick !== lastClockTick || changedDuration) {
      elapsed.textContent = clock(time, showTenths);
      slider.setAttribute('aria-valuetext', elapsed.textContent + ' von ' + total.textContent);
      lastClockTick = clockTick;
    }
  }
  return {update};
}
