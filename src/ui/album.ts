/** The album: every landmark of the catalogue, found or still to find, and one card at a time in large. */
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { button, h, icon } from './dom';
import { kindIcon } from './icons';
import type { Panel } from './panels';
import { clue, dateText, postcard } from './postcard';
import { flyTo, wish } from './travel';
import type { Ui } from './ui';

export function albumPanel(ui: Ui): Panel {
  const count = h('p', { class: 'album-count' });
  const grid = h('ul', { class: 'album' });
  const single = h('div', { class: 'album-one', hidden: true });
  const body = h('div', null, count, grid, single);
  let open: LandmarkInfo | null = null;

  const dates = () => ui.store.progress.postcards;
  const found = () => CATALOGUE.filter((l) => l.id in dates());

  function showGrid(focus = false): void {
    const last = open;
    open = null;
    single.hidden = true;
    grid.hidden = count.hidden = false;
    const had = found();
    const { bestScore } = ui.store.progress;
    count.replaceChildren(h('b', null, `${had.length} of ${CATALOGUE.length}`), bestScore ? `Best score ${bestScore.toLocaleString('en-GB')}` : '');
    grid.replaceChildren(...[...had, ...CATALOGUE.filter((l) => !(l.id in dates()))].map(tile));
    if (focus && last) grid.querySelector<HTMLElement>(`[data-id="${CSS.escape(last.id)}"]`)?.focus();
  }

  function tile(l: LandmarkInfo): HTMLElement {
    const date = dates()[l.id];
    if (!date) {
      return h('li', null, h('button', {
        type: 'button', class: 'album-tile missing', 'aria-label': `Not found yet: ${clue(l)}. Show it on the map`, onclick: () => {
          wish.place = l;
          void ui.panels.open('map');
        },
      }, h('span', { class: 'album-picture', 'aria-hidden': 'true', html: kindIcon(l.kind) }), h('span', { class: 'album-name' }, clue(l))));
    }
    const picture = ui.store.picture(l.id);
    return h('li', null, h('button', { type: 'button', class: 'album-tile', 'data-id': l.id, onclick: () => showOne(l) },
      picture
        ? h('span', { class: 'album-picture' }, h('img', { src: picture, alt: '', loading: 'lazy', draggable: 'false' }))
        : h('span', { class: 'album-picture', 'aria-hidden': 'true', html: kindIcon(l.kind) }),
      h('span', { class: 'album-name' }, l.name), h('small', null, dateText(date))));
  }

  function showOne(l: LandmarkInfo): void {
    open = l;
    const had = found();
    const at = had.indexOf(l);
    const step = (by: number) => showOne(had[(at + by + had.length) % had.length]!);
    single.replaceChildren(
      postcard(l, dates()[l.id]!, ui.store.picture(l.id), `Found on ${dateText(dates()[l.id]!)}`),
      h('div', { class: 'album-buttons' },
        button('Album', () => showGrid(true), { class: 'button' }, icon('back')),
        button('Fly there', () => {
          ui.panels.close(true);
          ui.challenges.stop();
          if (ui.started) flyTo(ui.ctx, l);
        }, { class: 'button', disabled: !ui.started }),
        h('span', { class: 'album-step' },
          button('', () => step(-1), { class: 'button', 'aria-label': 'Card before', disabled: had.length < 2 }, icon('left')),
          button('', () => step(1), { class: 'button', 'aria-label': 'Next card', disabled: had.length < 2 }, icon('right')))));
    single.hidden = false;
    grid.hidden = count.hidden = true;
  }

  body.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') showGrid(true);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const label = e.key === 'ArrowLeft' ? 'Card before' : 'Next card';
      single.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
      single.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });

  return {
    title: 'Postcards', className: 'panel-album', body,
    open: () => {
      const { card } = wish;
      wish.card = null;
      if (card && card.id in dates()) showOne(card);
      else showGrid();
    },
  };
}
