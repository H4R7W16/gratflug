import {t as locText} from './i18n.mjs';
import {loadTrailer} from './trailer-source.mjs';
import {courseChoices} from './course-catalog.mjs';
import {guideFor} from './course-text.mjs';
import {FLIGHT_MODES} from './flight-modes.mjs';

const byId = id => document.getElementById(id);

function courseCard({id, name}) {
  const label = document.createElement('label');
  label.className = 'atlas-card';
  const radio = document.createElement('input');
  Object.assign(radio, {type:'radio', name:'flugkurs', id:'choose-' + id, value:id});
  radio.setAttribute('aria-label', name);
  const tile = document.createElement('span');
  tile.className = 'atlas-tile';
  const image = document.createElement('img');
  Object.assign(image, {alt:'', decoding:'async'});
  image.dataset.source = 'kursbilder/atlas-' + id + '.webp';
  const caption = document.createElement('span');
  caption.className = 'atlas-caption';
  const location = document.createElement('small');
  location.textContent = guideFor(id).place;
  const title = document.createElement('strong');
  title.textContent = name;
  caption.append(location, title);
  tile.append(image, caption);
  label.append(radio, tile);
  return label;
}

export function createFlightDeck({currentCourse, selectCourse, toBriefing, phase, restart, getMode, setMode}) {
  const atlas = byId('course-atlas'), plan = byId('flight-plan'), exit = byId('exit-panel');
  const trailer = byId('trailer-panel'), trailerButton = byId('open-trailer');
  const video = byId('trailer-video'), fallback = byId('trailer-fallback');
  trailerButton.onclick = () => {
    fallback.hidden = true;
    if (!video.hasAttribute('src')) {
      video.poster = video.dataset.poster;
      loadTrailer(video,byId('trailer-file').href);
    }
    trailer.showModal();
    video.play().catch(error => {
      if (trailer.open && !['NotAllowedError','AbortError'].includes(error.name)) fallback.hidden = false;
    });
  };
  video.addEventListener('error', () => { fallback.hidden = false; });
  byId('trailer-close').onclick = () => trailer.close();
  trailer.addEventListener('close', () => {
    video.pause();
    if (video.readyState) video.currentTime = 0;
    trailerButton.focus({preventScroll:true});
  });
  const cards = byId('course-select');
  cards.append(...courseChoices.map(courseCard));
  let source, pendingAction;
  const modeOptions = byId('plan-mode-options');
  for (const [value, mode] of Object.entries(FLIGHT_MODES)) {
    const label = document.createElement('label'), radio = document.createElement('input');
    Object.assign(radio, {type:'radio', name:'plan-mode', value});
    radio.dataset.planMode = value;
    const card = document.createElement('span'), name = document.createElement('strong'), hint = document.createElement('small');
    name.textContent = mode.label;
    hint.textContent = mode.description;
    card.append(name, hint);
    label.append(radio, card);
    modeOptions.append(label);
  }
  modeOptions.addEventListener('change', event => setMode(event.target.value));
  function syncMode() {
    const radio = modeOptions.querySelector('input[value="' + getMode() + '"]');
    if (radio) radio.checked = true;
  }
  function selection() {
    const selected = cards.querySelector('input:checked');
    const name = courseChoices.find(course => course.id === selected?.value)?.name ?? '';
    byId('atlas-selection').textContent = name;
    return selected;
  }
  function loadPortraits() {
    for (const image of cards.querySelectorAll('img[data-source]')) {
      image.src = image.dataset.source;
      delete image.dataset.source;
    }
  }
  const atlasButton = byId('open-atlas');
  atlasButton.addEventListener('pointerenter', loadPortraits, {once:true});
  atlasButton.addEventListener('focus', loadPortraits, {once:true});
  function openAtlas(opener) {
    loadPortraits();
    source = opener;
    byId('choose-' + currentCourse()).checked = true;
    atlas.showModal();
    selection()?.focus();
  }
  cards.addEventListener('change', selection);
  byId('open-atlas').onclick = e => openAtlas(e.currentTarget);
  byId('atlas-close').onclick = () => atlas.close();
  byId('atlas-confirm').onclick = () => {
    const choice = selection()?.value;
    if (!choice) return;
    atlas.close('apply');
    if (phase() !== 'ready') toBriefing();
    selectCourse(choice);
  };
  atlas.addEventListener('close', () => {
    const next = atlas.returnValue === 'apply' ? byId('open-atlas') : source;
    atlas.returnValue = '';
    if (!document.querySelector('dialog[open]')) next?.focus({preventScroll:true});
  });
  byId('open-flight-plan').onclick = () => {
    syncMode();
    plan.showModal();
    plan.querySelector('input[name="activity"]:checked')?.focus({preventScroll:true});
  };
  byId('plan-close').onclick = byId('plan-done').onclick = () => plan.close();
  plan.addEventListener('close', () => byId('open-flight-plan').focus({preventScroll:true}));
  function confirmLeave(retry) {
    pendingAction = retry ? 'restart' : 'atlas';
    byId('exit-heading').textContent = retry ? locText("Neu starten?") : locText("Flug beenden?");
    byId('exit-copy').textContent = retry ? locText("Dein aktueller Flug endet. Du springst mit denselben Einstellungen erneut ab.") : locText("Dein aktueller Flug endet. Danach kannst du einen Kurs wählen.");
    byId('confirm-exit').textContent = retry ? locText("Neu starten") : locText("Flug beenden");
    exit.showModal();
    byId('cancel-exit').focus();
  }
  byId('to-start').onclick = e => phase() === 'paused' ? confirmLeave(false) : openAtlas(e.currentTarget);
  byId('retry').onclick = () => confirmLeave(true);
  byId('cancel-exit').onclick = () => exit.close();
  byId('confirm-exit').onclick = () => {
    exit.close();
    if (pendingAction === 'restart') restart();
    else {
      toBriefing();
      openAtlas(byId('open-atlas'));
    }
  };
  for (const dialog of [atlas, plan, exit]) dialog.addEventListener('keydown', event => event.stopPropagation());
  return {syncMode};
}
