import {t as locText} from './i18n.mjs';
import {chaseDistanceLabel} from './settings.mjs';
import {FLIGHT_MODES} from './flight-modes.mjs';

const instructions = {
  quest: [
    [locText("Arme einmessen"), locText("Nach „In VR fliegen“ lässt du beide Arme locker hängen. Bestätige mit dem Trigger. Strecke die Arme seitlich aus und bestätige erneut. Mit A oder X siehst du die Figur in der Verfolgeransicht.")],
    [locText("Flügel und Kurven"), locText("Führe die Hände seitwärts auseinander, um die Flügel zu öffnen. Senke für eine Kurve die Hand auf der Innenseite. Neigt sich dein Kopf zur selben Schulter, verstärkt er diese Kurve leicht.")],
    [locText("Live-Tutorial"), locText("Nach dem Einmessen übst du vor Ort. Senke den Kopf zum Tauchen oder hebe ihn zum Abfangen. Der Trigger startet den Flug. Beide Stickklicks zusammen unterbrechen die Einrichtung oder ziehen im Flug den Schirm.")],
  ],
  keyboard: [
    [locText("Starten"), locText("Wähle „Flug starten“. Die Maus kannst du jetzt loslassen.")],
    [locText("Kurven fliegen"), locText("A und D lenken nach links und rechts. Die Pfeiltasten funktionieren ebenfalls.")],
    [locText("Tempo ändern"), locText("W taucht ab, S zieht hoch. Mit P pausierst du."), locText("Halte S vor engen Kurven zum Abbremsen. Mit W nimmst du am Kurvenausgang wieder Fahrt auf.")],
  ],
  touch: [
    [locText("Starten"), locText("Tippe auf „Flug starten“. Rechts unten erscheint das runde Steuerfeld.")],
    [locText("Kurven fliegen"), locText("Ziehe im Steuerfeld nach links oder rechts. Loslassen richtet dich wieder aus.")],
    [locText("Tempo ändern"), locText("Ziehe nach oben zum Abtauchen, nach unten zum Hochziehen. „Pause“ stoppt den Flug."), locText("Ziehe vor der Kurve im Steuerfeld nach unten, um abzubremsen. Nach oben nimmst du wieder Fahrt auf.")],
  ],
};

const meters = new Intl.NumberFormat(locText("de-DE"), {maximumFractionDigits: 2});

function platform() {
  if (/OculusBrowser|Quest/i.test(navigator.userAgent)) return 'quest';
  return matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
}

function cameraValueText(key, value) {
  if (key === 'distance') return chaseDistanceLabel(value);
  if (key === 'pilotTransparency') {
    if (value === 0) return locText("0 % · deckend");
    if (value === 100) return locText("100 % · unsichtbar");
    return value + ' %';
  }
  if (key !== 'side') return meters.format(value) + ' m';
  if (Math.abs(value) < 0.05) return locText("Mitte");
  return meters.format(Math.abs(value)) + ' m ' + (value < 0 ? 'links' : 'rechts');
}

export function createMenu({getSettings, onChange, onPause, onResetCamera}) {
  const byId = id => document.getElementById(id);
  const dialog = byId('guide');
  const game = byId('game');
  const tabs = Array.from(dialog.querySelectorAll('[role="tab"]'));
  const options=byId('mode-options');
  for(const [mode,{label,description}] of Object.entries(FLIGHT_MODES)){
    const choice=document.createElement('label'),input=document.createElement('input');
    const card=document.createElement('span'),name=document.createElement('strong'),hint=document.createElement('small');
    input.type='radio';input.name='mode';input.value=mode;input.dataset.pref='mode';
    name.textContent=label;hint.textContent=description;
    card.append(name,hint);choice.append(input,card);options.append(choice);
  }
  const fields = Array.from(dialog.querySelectorAll('[data-pref]'));
  const deviceControls = Array.from(dialog.querySelectorAll('[name="tutorial-device"]'));
  let returnTo = null;

  function updateTutorial(device) {
    deviceControls.forEach(input => { input.checked = input.value === device; });
    const list = byId('tutorial-steps');
    const manualCurves = game.dataset.manualCurves === 'true' && getSettings().mode !== 'beginner';
    const steps = instructions[device].map(([title, detail, gorgeHint]) => {
      const item = document.createElement('li');
      const heading = document.createElement('strong');
      const body = document.createElement('span');
      heading.textContent = title;
      body.textContent = manualCurves && gorgeHint ? gorgeHint : detail;
      item.append(heading, body);
      return item;
    });
    list.replaceChildren(...steps);
    const chuteInput={quest:locText("Drücke beide Daumensticks gleichzeitig hinein."),keyboard:locText("Drücke F."),touch:locText("Tippe auf „Schirm ziehen“.")};
    byId('tutorial-canopy').textContent=game.dataset.activity==='free'
      ? locText("Im Freiflug bestimmst du den Öffnungspunkt. ")+chuteInput[device]+locText(" Am Gebietsrand kannst du zurück ins Gelände drehen.")
      : locText("Am Ziel öffnet sich der Fallschirm automatisch. Schon vorher öffnen? ")+chuteInput[device];
    byId('tutorial-comfort').hidden = device !== 'quest';
  }

  function sync() {
    const values = getSettings();
    options.closest('fieldset').hidden = game.dataset.phase === 'ready';
    for (const input of fields) {
      const key = input.dataset.pref;
      const value = values[key];
      if (input.type === 'radio') input.checked = value === input.value;
      if (input.type === 'checkbox') input.checked = Boolean(value);
      if (input.type === 'range' && Number.isFinite(value)) {
        input.value = value;
        const label = cameraValueText(key, value);
        byId(input.id + '-output').value = label;
        input.setAttribute('aria-valuetext', label);
      }
    }
    byId('camera-controls').disabled = values.view !== 'chase';
    byId('camera-hint').hidden = values.view === 'chase';
  }

  function selectPage(page, focus = false) {
    const selected = tabs.find(tab => tab.dataset.page === page) || tabs[0];
    dialog.dataset.page = selected.dataset.page;
    const tutorial = selected.dataset.page === 'tutorial';
    dialog.querySelector('.page-tabs').hidden = tutorial;
    byId('menu-heading').textContent = tutorial ? locText("Anleitung") : locText("Einstellungen");
    if (selected.dataset.page === 'tutorial') updateTutorial(deviceControls.find(input => input.checked)?.value || platform());
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !active;
    }
    dialog.scrollTop = 0;
    if (focus) selected.focus({preventScroll: true});
  }

  function open(page = 'settings', source = document.activeElement) {
    if (!dialog.open) {
      returnTo = source instanceof HTMLElement ? source : null;
      if (['flying','canopy'].includes(game.dataset.phase)) onPause();
      sync();
      selectPage(page);
      dialog.showModal();
      (page === 'tutorial' ? byId('menu-close') : tabs.find(tab => tab.tabIndex === 0))?.focus({preventScroll: true});
      return;
    }
    sync();
    selectPage(page, true);
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  const entryPoints = {
    settings: 'settings', 'pause-settings': 'settings',
    help: 'tutorial', 'pause-guide': 'tutorial',
  };
  for (const [id,page] of Object.entries(entryPoints)) {
    const button = byId(id);
    button.addEventListener('click', () => open(page, button));
  }
  byId('menu-close').addEventListener('click', close);
  byId('menu-done').addEventListener('click', close);
  dialog.addEventListener('close', () => {
    const target = returnTo?.checkVisibility?.() && !returnTo.disabled ? returnTo
      : !byId('overlay').hidden ? byId('resume') : byId('settings');
    returnTo = null;
    target?.focus({preventScroll: true});
  });
  // Keep flight shortcuts from reacting when Escape closes the native dialog.
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });

  for (const tab of tabs) {
    tab.addEventListener('click', () => selectPage(tab.dataset.page));
    tab.addEventListener('keydown', event => {
      const visible = tabs.filter(item => !item.hidden);
      const index = visible.indexOf(tab);
      const keys = {
        ArrowLeft: (index + visible.length - 1) % visible.length,
        ArrowRight: (index + 1) % visible.length,
        Home: 0, End: visible.length - 1,
      };
      if (!(event.key in keys)) return;
      event.preventDefault();
      event.stopPropagation();
      selectPage(visible[keys[event.key]].dataset.page, true);
    });
  }
  for (const input of fields) {
    input.addEventListener(input.type === 'range' ? 'input' : 'change', () => {
      const value = input.type === 'range' ? input.valueAsNumber
        : input.type === 'checkbox' ? input.checked : input.value;
      onChange(input.dataset.pref, value);
      sync();
    });
  }
  byId('reset-camera').addEventListener('click', () => {
    onResetCamera();
    sync();
  });
  deviceControls.forEach(input => input.addEventListener('change', () => updateTutorial(input.value)));
  updateTutorial(platform());
  sync();
  return {open, close, sync, get isOpen() { return dialog.open; }};
}
