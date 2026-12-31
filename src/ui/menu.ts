/** The menu: ways to everything, and the settings. */
import { preferences } from '../bird/input';
import { programme } from '../festive/calendar';
import { CATALOGUE } from '../landmarks/catalogue';
import { CHALLENGES } from './challenge-rules';
import { known } from './passport-rule';
import { h, icon } from './dom';
import type { IconName } from './icons';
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
  const photo = item('camera', 'Photo mode', () => ui.photo.open());
  const list = h('nav', { class: 'menu-list', 'aria-label': 'Menu' },
    resume, stop, item('map', 'Map', to('map')), item('card', 'Postcards', to('postcards'), note.postcards),
    item('flag', 'Challenges', to('challenges'), note.challenges), photo, item('help', 'How to play', to('help')), item('sources', 'Sources', to('sources')));

  // ------------------------------------------------------------------ settings

  const changed = () => ui.applySettings();
  const refresh: (() => void)[] = [];
  type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
  const toggle = (label: string, key: Flag, small?: () => string, className = '') => {
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch' });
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
    return h('label', { class: `setting ${className}` }, h('span', null, label, small ? text : null), input);
  };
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

  /** Short, and about now: on the clock of the game. */
  const decor = () => {
    if (!settings.decor) return 'Off: the city looks the same all year';
    return programme(ui.ctx.env.now.getTime()).christmas ? 'Christmas lights are up until 5 January' : 'Fireworks on Bonfire Night, Christmas lights from 18 November';
  };

  let sure = false;
  const reset = h('button', { type: 'button', class: 'button button-quiet', onclick: () => {
    if (sure) {
      store.resetProgress();
      ui.hud.toast('A fresh start. All postcards and posters are out there again.');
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
    const all = [HUNT, ...CHALLENGES, ...known(store.progress)];
    note.challenges.textContent = `${all.filter((c) => store.progress.challenges[c.id]?.medal).length} of ${all.length} medals`;
    stop.hidden = !ui.challenges.active;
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
      toggle('Inverted altitude keys', 'invert', () => (settings.invert ? 'Normal setting: up arrow dives, like an aircraft stick' : 'Up arrow climbs, down arrow dives'), 'only-keys'),
      slider('Camera distance', 'distance', 0.65, 2.4, (v) => (v < 0.9 ? 'near' : v > 1.5 ? 'far' : 'normal')),
      toggle('Always daylight', 'daylight'),
      toggle('Decor and events', 'decor', decor),
      quality, reset)),
    open: update,
    shown: () => (resume.hidden ? list.querySelector<HTMLElement>('.menu-item:not([hidden])') : resume)?.focus({ preventScroll: true }),
  };
}
