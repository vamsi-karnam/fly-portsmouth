/** The album: every landmark of the catalogue, found or still to find, and one card at a time in large. */
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { clue, districtOf, kindWords } from './clues';
import { button, distanceText, h, icon } from './dom';
import { kindIcon } from './icons';
import type { Panel } from './panels';
import { dateText, postcard } from './postcard';
import { flyTo, wish } from './travel';
import type { Ui } from './ui';

export function albumPanel(ui: Ui): Panel {
  const count = h('p', { class: 'album-count' });
  const grid = h('ul', { class: 'album' });
  const missing = h('ul', { class: 'album-missing' });
  const rest = h('section', { 'aria-labelledby': 'album-rest' },
    h('h3', { id: 'album-rest' }, 'Still to find'),
    h('p', { class: 'soft' }, 'Each picture is one place. Choose one to see it on the map, then fly near and look at it.'), missing);
  const single = h('div', { class: 'album-one', hidden: true });
  const body = h('div', null, count, grid, rest, single);
  let open: LandmarkInfo | null = null;
  /** Where the list was when a card opened from it. */
  let place = 0;
  /** The place that the map shows. The focus comes back to it. */
  let chosen = '';
  const scroller = () => body.closest('.panel-body')!;

  const dates = () => ui.store.progress.postcards;
  const found = () => CATALOGUE.filter((l) => l.id in dates());

  function showGrid(focus = false): void {
    const last = open;
    open = null;
    single.hidden = true;
    count.hidden = false;
    const had = found();
    const { bestScore } = ui.store.progress;
    count.replaceChildren(h('b', null, `${had.length} of ${CATALOGUE.length}`), bestScore ? `Best score ${bestScore.toLocaleString('en-GB')}` : '');
    grid.hidden = !had.length;
    grid.replaceChildren(...had.map(tile));
    rest.hidden = had.length === CATALOGUE.length;
    missing.replaceChildren(...districts());
    if (!focus || !last) return;
    scroller().scrollTop = place;
    grid.querySelector<HTMLElement>(`[data-id="${CSS.escape(last.id)}"]`)?.focus();
  }

  /** The places that are still to find, by district and the nearest district first: one hint for each place would say the same again and again. */
  function districts(): HTMLElement[] {
    const { x, z } = ui.ctx.player.position;
    const away = (l: LandmarkInfo) => Math.hypot(l.x - x, l.z - z);
    const groups = new Map<string, LandmarkInfo[]>();
    for (const l of CATALOGUE.filter((c) => !(c.id in dates())).sort((a, b) => away(a) - away(b))) groups.set(districtOf(l), [...(groups.get(districtOf(l)) ?? []), l]);
    return [...groups].map(([name, places]) => h('li', null,
      h('p', { class: 'album-district' }, h('b', null, name), h('small', null, away(places[0]!) < 60 ? 'here' : distanceText(away(places[0]!)))),
      h('div', { class: 'album-places' }, ...places.map((l) => h('button', {
        type: 'button', class: 'album-place', 'data-id': l.id, title: kindWords(l), 'aria-label': `${clue(l)}. Show it on the map`, html: kindIcon(l.kind), onclick: () => {
          wish.place = l;
          chosen = l.id;
          void ui.panels.open('map');
        },
      })))));
  }

  function tile(l: LandmarkInfo): HTMLElement {
    const date = dates()[l.id]!;
    const picture = ui.store.picture(l.id);
    return h('li', null, h('button', { type: 'button', class: 'album-tile', 'data-id': l.id, onclick: () => showOne(l) },
      picture
        ? h('span', { class: 'album-picture' }, h('img', { src: picture, alt: '', loading: 'lazy', draggable: 'false' }))
        : h('span', { class: 'album-picture', 'aria-hidden': 'true', html: kindIcon(l.kind) }),
      h('span', { class: 'album-name' }, l.name), h('small', null, dateText(date))));
  }

  function showOne(l: LandmarkInfo): void {
    if (!open) place = scroller().scrollTop;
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
    grid.hidden = count.hidden = rest.hidden = true;
    scroller().scrollTop = 0;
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
    shown: () => {
      missing.querySelector<HTMLElement>(`[data-id="${CSS.escape(chosen)}"]`)?.focus();
      chosen = '';
    },
  };
}
