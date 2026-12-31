/** The page with the photo: an elegant card that nobody could take for a real one. Made of text and SVG, no picture. */
import { h } from './dom';
import { machineLines, PAGE } from './passport-rule';
import './passport.css';

/** Seconds on the screen. A press closes it sooner. */
export const STAY = 4.4;

/** Fine waves in the paper, as on a bank note. */
function waves(): string {
  let lines = '';
  for (let k = 0; k < 26; k++) {
    let d = '';
    for (let x = -10; x <= 510; x += 13) {
      const y = 12 + k * 14 + Math.sin(x / 41 + k * 0.42) * 11 + Math.sin(x / 17 - k * 0.3) * 3;
      d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }
    lines += `<path d="${d}" stroke="${k % 3 ? '#4f9aa2' : '#c77b6b'}"/>`;
  }
  let rays = '';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    rays += `<ellipse cx="${(372 + Math.cos(a) * 34).toFixed(1)}" cy="${(166 + Math.sin(a) * 34).toFixed(1)}" rx="62" ry="24" transform="rotate(${((a * 180) / Math.PI).toFixed(1)} ${(372 + Math.cos(a) * 34).toFixed(1)} ${(166 + Math.sin(a) * 34).toFixed(1)})"/>`;
  }
  return `<svg viewBox="0 0 500 352" preserveAspectRatio="xMidYMid slice" fill="none" stroke-width=".7" aria-hidden="true"><g opacity=".34">${lines}</g><g opacity=".2" stroke="#8a6d2f" stroke-width=".6">${rays}</g></svg>`;
}

/** The emblem of nowhere: a sun over the sea. */
const SUN = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M14 28a10 10 0 0 1 20 0"/><path d="M24 8v5M9.500 14l3.500 3.500M38.500 14 35 17.500M4 28h5M39 28h5"/><path d="M6 35q4.500-3.600 9 0t9 0 9 0 9 0M11 41q4.300-3.200 8.600 0t8.600 0 8.600 0"/></svg>';

/** Nobody in particular. */
const PERSON = `<svg viewBox="0 0 100 128" aria-hidden="true"><defs><linearGradient id="lost-back" x2="0" y2="1"><stop stop-color="#e3e6e6"/><stop offset="1" stop-color="#c3c8c9"/></linearGradient><linearGradient id="lost-body" x2="0" y2="1"><stop stop-color="#90979a"/><stop offset="1" stop-color="#757c80"/></linearGradient></defs><path fill="url(#lost-back)" d="M0 0h100v128H0z"/><path fill="url(#lost-body)" d="M50 24c14 0 22 10 22 25 0 11-4.500 20-11 25v9c0 4 3 6 8 8l12 5c10 4 14 12 15 32H4c1-20 5-28 15-32l12-5c5-2 8-4 8-8v-9c-6.500-5-11-14-11-25 0-15 8-25 22-25z"/></svg>`;

const field = (label: string, value: string, extra = ''): HTMLElement => h('div', { class: `lost-field ${extra}` }, h('dt', null, label), h('dd', null, value));

const letters = (line: string): HTMLElement => h('span', null, [...line].map((l) => h('i', null, l)));

export class PassportPage {
  readonly root: HTMLElement;
  private time = 0;

  constructor(still: boolean) {
    const [first, second] = machineLines();
    this.root = h('div', { class: `lost-page${still ? ' still' : ''}`, role: 'status', 'aria-label': `The passport of ${PAGE.name} from ${PAGE.state}` },
      h('article', { class: 'lost-card' },
        h('div', { class: 'lost-paper', html: waves() }),
        h('header', null,
          h('span', { class: 'lost-sun', html: SUN }),
          h('div', null, h('h2', null, PAGE.state), h('p', null, 'Passport')),
          h('dl', { class: 'lost-top' }, field('Type', 'P'), field('Code', PAGE.code), field('Passport no.', PAGE.number, 'lost-number'))),
        h('div', { class: 'lost-photo', html: PERSON }, h('span', { class: 'lost-word' }, PAGE.word)),
        h('dl', { class: 'lost-facts' },
          field('Name', PAGE.name, 'lost-name'),
          field('Nationality', `${PAGE.nationality} (${PAGE.code})`), field('Date of birth', PAGE.born),
          field('Place of birth', PAGE.place), field('Date of issue', PAGE.issued),
          field('Issued by', 'WHOEVER WAS IN'), field('Date of expiry', PAGE.expires)),
        h('p', { class: 'lost-machine', 'aria-hidden': 'true' }, letters(first), letters(second))));
  }

  /** Returns true when the time is over. */
  tick(real: number): boolean {
    return (this.time += real) >= STAY;
  }

  close(): void {
    this.root.classList.add('leaving');
    setTimeout(() => this.root.remove(), 260);
  }
}
