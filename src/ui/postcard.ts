/** The look of a postcard: picture, stamp, postmark and the few words about the place. Used in the air and in the album. */
import type { LandmarkInfo, LandmarkKind } from '../landmarks/catalogue';
import { areaAt } from './areas';
import { h, link } from './dom';
import { ICONS, kindIcon } from './icons';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-30" to "30 December 2026". */
export function dateText(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${LONG[m! - 1] ?? ''} ${y}`;
}

const KIND_WORDS: Record<LandmarkKind, string> = {
  tower: 'Something very tall', ship: 'A famous ship', museum: 'A museum', history: 'Old walls with a story', church: 'A church', stage: 'A stage', sport: 'A football ground',
  travel: 'A place where journeys start', seaside: 'A day by the sea', fort: 'A fort', shopping: 'Shops and cafes', civic: 'A grand city building', statue: 'Somebody made of bronze',
};

/** The short clue: "A famous ship". The map uses it for the arrow to a place that the player has not found. */
export const kindWords = (l: LandmarkInfo): string => KIND_WORDS[l.kind];

const WITH_THE = /Dockyard|Base|Centre|International Port/;

/** What the album tells about a place that the player has not found: the kind and the district, from the catalogue alone. */
export const clue = (l: LandmarkInfo): string => {
  const area = areaAt(l.x, l.z, false);
  return `${KIND_WORDS[l.kind]} ${l.z > 2300 ? 'far out in the Solent' : `near ${WITH_THE.test(area) ? 'the ' : ''}${area}`}`;
};

let count = 0;

/** A round postmark with the date, and the wavy lines of the machine. */
function postmark(date: string): string {
  const id = `mark-${count++}`;
  const [y, m, d] = date.split('-').map(Number);
  const wave = (yy: number) => `M92 ${yy}q9-6 18 0t18 0 18 0 18 0`;
  return `<svg viewBox="0 0 168 92" fill="none" stroke="currentColor" stroke-width="2.6"><circle cx="46" cy="46" r="43"/><circle cx="46" cy="46" r="27"/><path id="${id}" d="M13 46a33 33 0 0 1 66 0" stroke="none"/><path d="${wave(24)}${wave(39)}${wave(54)}${wave(69)}"/><g fill="currentColor" stroke="none" text-anchor="middle" font-family="Plus Jakarta Sans, Jakarta stand-in, sans-serif" font-weight="700"><text font-size="11.500" letter-spacing="1.200"><textPath href="#${id}" startOffset="50%">PORTSMOUTH</textPath></text><text x="46" y="44" font-size="13">${d} ${MONTHS[m! - 1] ?? ''}</text><text x="46" y="59" font-size="13">${y}</text></g></svg>`;
}

const STAMP = `<span class="stamp-face">${ICONS.gull}</span><b>1st</b><span>Gull Mail</span>`;

/** `picture` is a data address, or null when the device could not keep it. */
export function postcard(l: LandmarkInfo, date: string, picture: string | null, note: string | null): HTMLElement {
  return h('article', { class: 'postcard' },
    h('div', { class: 'postcard-front' },
      picture ? h('img', { src: picture, alt: `${l.name}, seen by the gull`, draggable: 'false' }) : h('span', { class: 'postcard-empty', 'aria-hidden': 'true', html: kindIcon(l.kind) })),
    h('div', { class: 'postcard-back' },
      h('div', { class: 'stamp', 'aria-hidden': 'true', html: STAMP }),
      h('div', { class: 'postmark', 'aria-hidden': 'true', html: postmark(date) }),
      h('h3', null, l.name),
      h('p', { class: 'postcard-text' }, l.text),
      l.opening ? h('p', { class: 'postcard-open' }, l.opening) : null,
      h('p', { class: 'postcard-foot' }, link('Plan a visit', l.link), note ? h('span', null, note) : null)));
}
