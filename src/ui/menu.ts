/** The menu: ways to everything, and the settings. */
import { preferences } from '../bird/input';
import { programme } from '../festive/calendar';
import { CATALOGUE } from '../landmarks/catalogue';
import { CHALLENGES } from './challenge-rules';
import { known } from './passport-rule';
import { h, icon } from './dom';
import type { IconName } from './icons';
import { OUTINGS } from './outing-rules';
import type { Panel, PanelName } from './panels';
import { HUNT } from './poster-rule';
import type { Settings } from './store';
import type { Ui } from './ui';

export function menuPanel(ui: Ui): Panel {
  const { store } = ui;
  const { settings } = store;
  const note = { postcards: h('small'), challenges: h('small') };
  const item = (name: IconName, label: string, onclick: () => void, small?: HTMLElement) =>
    h('button', { type: 'button', class: 'menu-item', onclick }, icon(name), h('span', null, label, small ?? null));
  const to = (panel: PanelName) => () => void ui.ctx.events.emit('ui:open', { panel });
  const resume = item('play', 'Resume', () => ui.panels.close(true));
  resume.classList.add('main-item');
  const stop = item('flag', 'Stop the challenge', () => {
    ui.challenges.stop();
    ui.panels.close(true);
  });
  const endWords = h('span');
  const end = h('button', { type: 'button', class: 'menu-item', onclick: () => {
    ui.panels.close(true);
    ui.events.stop();
  } }, icon('clock'), endWords);
  const photo = item('camera', 'Photo mode', () => ui.photo.open());
  const list = h('nav', { class: 'menu-list', 'aria-label': 'Menu' },
    resume, stop, end, item('map', 'Map', to('map')), item('card', 'Postcards', to('postcards'), note.postcards),
    item('flag', 'Challenges', to('challenges'), note.challenges), photo, item('help', 'How to play', to('help')), item('sources', 'Sources', to('sources')));

  // ------------------------------------------------------------------ settings

  const changed = () => ui.applySettings();
  const refresh: (() => void)[] = [];
  type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
  /** `beside` is a button in the same row, at the left of the switch. */
  const toggle = (label: string, key: Flag, small?: () => string, className = '', beside?: HTMLElement) => {
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id: `set-${key}` });
    const text = h('small');
    const show = () => {
      input.checked = key === 'muted' ? !settings.muted : settings[key];
      if (small) text.textContent = small();
    };
    input.addEventListener('change', () => {
      settings[key] = key === 'muted' ? !input.checked : input.checked;
      show();
      changed();
    });
    refresh.push(show);
    const words = [label, small ? text : null];
    if (beside) return h('div', { class: `setting ${className}` }, h('label', { for: input.id }, words), beside, input);
    return h('label', { class: `setting ${className}` }, h('span', null, words), input);
  };
  const full = h('input', { type: 'checkbox', role: 'switch', class: 'switch' }), fullWords = h('small');
  const showFull = () => {
    const { screen } = ui;
    full.checked = screen.on || screen.given;
    full.disabled = screen.given || !screen.possible;
    fullWords.textContent = screen.words;
  };
  full.addEventListener('change', async () => {
    if (!(await ui.screen.set(full.checked))) ui.hud.toast('The browser did not allow the full screen.');
  });
  ui.screen.changed = showFull;
  refresh.push(showFull);
  const slider = (label: string, key: 'volume' | 'distance', min: number, max: number, words: (v: number) => string) => {
    const input = h('input', { type: 'range', min, max, step: 0.05 });
    const show = () => {
      input.value = String(settings[key]);
      input.style.setProperty('--at', `${((settings[key] - min) / (max - min)) * 100}%`);
      input.setAttribute('aria-valuetext', words(settings[key]));
    };
    input.addEventListener('input', () => {
      settings[key] = Number(input.value);
      show();
      changed();
    });
    refresh.push(show);
    return h('label', { class: 'setting' }, h('span', null, label), input);
  };
  const levels: [Settings['quality'], string][] = [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
  const quality = h('fieldset', { class: 'setting setting-choice' }, h('legend', null, 'Picture quality'), h('div', { class: 'choice' }, ...levels.map(([value, label]) => {
    const input = h('input', { type: 'radio', name: 'quality', value });
    input.addEventListener('change', () => {
      settings.quality = value;
      changed();
    });
    refresh.push(() => void (input.checked = settings.quality === value));
    return h('label', null, input, h('span', null, label));
  })));

  /** Short, and about the real date, also while the player watches an event. */
  const decor = () => {
    if (!settings.decor) return 'Off all year';
    return programme(Date.now()).christmas ? 'Festive until 5 January' : 'Bonfire Night, Christmas, New Year';
  };

  let sure = false;
  const reset = h('button', { type: 'button', class: 'button button-quiet', onclick: () => {
    if (sure) {
      store.resetProgress();
      ui.hud.toast('A fresh start. All postcards and posters are back.');
      update();
      // The message above comes when the menu has closed.
      reset.textContent = 'Done. A fresh start';
      return;
    }
    sure = true;
    reset.textContent = 'Really delete all postcards, medals and scores?';
    reset.classList.add('danger');
  } }, '');

  const update = () => {
    sure = false;
    reset.textContent = 'Reset progress';
    reset.classList.remove('danger');
    settings.distance = preferences.distance;
    note.postcards.textContent = `${Object.keys(store.progress.postcards).filter((id) => CATALOGUE.some((l) => l.id === id)).length} of ${CATALOGUE.length}`;
    const all = [HUNT, ...CHALLENGES, ...OUTINGS.filter((o) => o.need), ...known(store.progress)];
    note.challenges.textContent = `${all.filter((c) => store.progress.challenges[c.id]?.medal).length} of ${all.length} medals`;
    stop.hidden = !ui.challenges.active;
    const { ends } = ui.events;
    end.hidden = !ends || !ui.started;
    endWords.textContent = ends === 'Skip' ? 'Skip the fireworks' : 'Back to now';
    photo.hidden = !ui.started;
    resume.hidden = !ui.started;
    for (const show of refresh) show();
  };

  return {
    title: 'Menu', className: 'panel-menu',
    body: h('div', { class: 'menu' }, list, h('section', { class: 'settings', 'aria-label': 'Settings' },
      h('h3', null, 'Settings'),
      toggle('Sound', 'muted'), slider('Volume', 'volume', 0, 1, (v) => `${Math.round(v * 100)} percent`),
      toggle('Speech bubbles', 'bubbles'),
      toggle('Inverted altitude keys', 'invert', () => (settings.invert ? 'Up arrow dives, like an aircraft stick' : 'Up arrow climbs, down arrow dives'), 'only-keys'),
      slider('Camera distance', 'distance', 0.65, 2.4, (v) => (v < 0.9 ? 'near' : v > 1.5 ? 'far' : 'normal')),
      h('label', { class: 'setting' }, h('span', null, 'Full screen', fullWords), full),
      toggle('Always daylight', 'daylight'),
      toggle('Decor and events', 'decor', decor, 'setting-beside', h('button', { type: 'button', class: 'button', onclick: to('events'), 'aria-label': 'Events: watch one now' }, 'Events')),
      quality, reset)),
    open: update,
    shown: () => (resume.hidden ? list.querySelector<HTMLElement>('.menu-item:not([hidden])') : resume)?.focus({ preventScroll: true }),
  };
}
