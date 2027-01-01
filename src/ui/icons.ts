/** All pictures of the interface: line icons on a 24 grid, and filled shapes for the kinds of landmarks. */
import type { LandmarkKind } from '../landmarks/catalogue';

const line = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const p = (d: string) => `<path d="${d}"/>`;

export const ICONS = {
  clock: line('<circle cx="12" cy="12" r="8.6"/>' + p('M12 7v5.2l3.4 2')),
  sources: line(p('M4 5.2c3-1 5.700-.6 8 1.100 2.300-1.700 5-2.100 8-1.100v13c-3-1-5.700-.6-8 1.100-2.300-1.700-5-2.100-8-1.100zM12 6.300v13')),
  help: line(p('M8.700 9.100c.2-1.900 1.600-3.100 3.400-3.100 1.900 0 3.300 1.200 3.300 2.900 0 2.600-3.300 2.700-3.300 5.300') + '<circle cx="12.100" cy="18.200" r=".6" fill="currentColor"/>'),
  menu: line(p('M4.500 7h15M4.500 12h15M4.500 17h15')),
  map: line(p('M9 4.500 3.500 6.800v12.700L9 17.200l6 2.300 5.500-2.300V4.500L15 6.800zM9 4.500v12.700M15 6.800v12.700')),
  view: line(p('M2.800 12C5 7.800 8.200 5.800 12 5.800s7 2 9.200 6.200c-2.200 4.200-5.400 6.200-9.200 6.200S5 16.200 2.800 12z') + '<circle cx="12" cy="12" r="2.900"/>'),
  close: line(p('M6 6l12 12M18 6 6 18')),
  tick: line(p('M5 12.500 10 17.500 19 7')),
  back: line(p('M14.500 5.500 8 12l6.500 6.500')),
  next: line(p('M9.500 5.500 16 12l-6.500 6.500')),
  play: line(p('M7.500 5.200v13.600L18.800 12z')),
  /** A phone that turns. The stylesheet moves the group. */
  turn: line('<g><rect x="7.700" y="4.200" width="8.600" height="15.600" rx="1.700"/><path d="M11 17.200h2"/></g>' + p('M18.300 3.200a9.800 9.800 0 0 1 3 3.900M21.700 3.700l-.3 3.500-3.400-.6M5.700 20.800a9.800 9.800 0 0 1-3-3.900M2.300 20.300l.3-3.500 3.400.6')),
  camera: line(p('M4 8h3.600l1.600-2.500h5.600L16.400 8H20v11H4z') + '<circle cx="12" cy="13.200" r="3.500"/>'),
  card: line(p('M3.500 5.500h17v13h-17zM13 9v6.500M15.500 9h2.500v3h-2.500zM6 10h4.500M6 13h4.500')),
  flag: line(p('M6 21V4M6 5c4-2 7 2 12 0v8.500c-5 2-8-2-12 0')),
  settings: line(p('M4 7.500h9M17 7.500h3M4 16.500h3M11 16.500h9') + '<circle cx="15" cy="7.500" r="2"/><circle cx="9" cy="16.500" r="2"/>'),
  /** Rows of a list. */
  list: line(p('M9.500 6.500H20M9.500 12H20M9.500 17.500H20') + '<circle cx="5" cy="6.500" r="1.100"/><circle cx="5" cy="12" r="1.100"/><circle cx="5" cy="17.500" r="1.100"/>'),
  unseen: line(p('M2.800 12C5 7.800 8.200 5.800 12 5.800s7 2 9.200 6.200c-2.200 4.200-5.400 6.200-9.200 6.200S5 16.200 2.800 12zM5 20 19 4')),
  rails: line(p('M9 3 5.500 21M15 3l3.500 18M8.300 7h7.400M7.400 11.500h9.200M6.500 16.500h11')),
  waves: line(p('M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0')),
  search: line('<circle cx="10.800" cy="10.800" r="6"/>' + p('M15.300 15.300 20 20')),
  pin: line(p('M12 21c-4.500-5.300-6.500-8.400-6.500-11.200a6.500 6.500 0 0 1 13 0C18.500 12.600 16.500 15.700 12 21z') + '<circle cx="12" cy="9.800" r="2.200"/>'),
  target: line('<circle cx="12" cy="12" r="6.500"/>' + p('M12 2.500V7M12 17v4.500M2.500 12H7M17 12h4.500')),
  plus: line(p('M12 5v14M5 12h14')),
  minus: line(p('M5 12h14')),
  save: line(p('M12 4v11M7.500 10.800 12 15.200l4.500-4.400M5 19.500h14')),
  share: line(p('M12 14V4M8 7.500 12 3.700l4 3.800M7 11H5v9h14v-9h-2')),
  lock: line(p('M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3')),
  out: line(p('M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5')),
  up: line(p('M12 19V5.500M6.500 11 12 5.500l5.500 5.500')),
  down: line(p('M12 5v13.500M6.500 13l5.500 5.500 5.500-5.500')),
  left: line(p('M19 12H5.500M11 6.500 5.500 12l5.500 5.500')),
  right: line(p('M5 12h13.500M13 6.500l5.500 5.500-5.500 5.500')),
  /** Gull bill with the red spot: one step of the "Most Wanted Gull" level. */
  beak: '<svg viewBox="0 0 24 16"><path d="M1 3.500C7 .8 15.500.8 20 4c2.600 1.900 3.200 5 2 8-1.300-1.900-2.900-2.900-5-3.200C11.500 8.500 6 9.800 1 12z" fill="#f2b632"/><circle cx="16.600" cy="7.300" r="1.700" fill="#d8433b"/></svg>',
  /** The mark of the game: head of a herring gull. The same drawing is in public/favicon.svg. */
  gull: '<svg viewBox="0 0 64 64"><path d="M6 60c-1-13 2-22 8-29C15 18 23 10 34 10c8 0 14 4.500 16.500 11.500C52 26 50 33 45 36.500 41 40 40 47 43 60z" fill="#fff"/><path d="M47.500 20c6 .4 11.500 2.300 13.800 5.500 1.500 2.300 1.200 5.500-.4 8.300-1.200-2-3-2.900-5.300-2.900-3.600 0-6.800.4-10 .1z" fill="#f2b632"/><circle cx="55" cy="28.300" r="2.300" fill="#d8433b"/><circle cx="38.500" cy="21.500" r="3.700" fill="#f2b632"/><circle cx="38.500" cy="21.500" r="2.100" fill="#16242f"/></svg>',
} as const;
export type IconName = keyof typeof ICONS;

/** Touch actions as line drawings on a 48 grid. */
const hand = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})"><path d="M0 13V2.200a2.200 2.200 0 0 1 4.400 0V9l6.600 1.500c1.900.5 2.900 1.800 2.700 3.700l-.8 6.300H1.700L-3 14.300c-1-1.500.5-3.200 2.100-2.300z" fill="#0f1c26" stroke="currentColor"/></g>`;
const drawing = (d: string) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const GESTURES = {
  tap: drawing('<path d="M15 17a8 8 0 1 1 14.500-3" opacity=".75"/>' + hand(20, 12)),
  hold: drawing('<circle cx="22.200" cy="14" r="6" opacity=".9"/><circle cx="22.200" cy="14" r="10.500" opacity=".5"/>' + hand(20, 13)),
  drag: drawing('<path d="M22.200 2.500v5M19 5l3.200-3 3.200 3M8 14h-5M5.500 10.800 2.500 14l3 3.200M37 14h5M39.500 10.800l3 3.200-3 3.200" opacity=".85"/>' + hand(20, 13)),
  second: drawing('<circle cx="14" cy="13" r="6" opacity=".6"/><circle cx="33" cy="13" r="6" opacity=".6"/>' + hand(12, 13) + hand(31, 13)),
  secondTap: drawing('<circle cx="14" cy="13" r="6" opacity=".4"/><path d="M26 16a8 8 0 1 1 14.300-2.500" opacity=".9"/>' + hand(12, 13) + hand(31, 13)),
  secondDown: drawing('<circle cx="13" cy="10" r="6" opacity=".4"/><path d="M33 3v11" opacity=".6" stroke-dasharray="1 4"/><path d="M43.500 26v14M40 36.500l3.500 3.700 3.500-3.700" opacity=".9"/>' + hand(11, 10) + hand(28, 18)),
  aim: drawing('<circle cx="22" cy="17" r="11" stroke="#f2b632"/><path d="M22 2.500V7M7.500 17H12M32 17h4.500" stroke="#f2b632"/>' + hand(20, 18)),
  twice: drawing('<path d="M15 17a8 8 0 1 1 14.500-3M10.500 19A13 13 0 1 1 34 12" opacity=".75"/>' + hand(20, 12)),
} as const;
export type GestureName = keyof typeof GESTURES;

/** Filled shapes for the kinds of landmarks, on a 24 grid. Used on the map and for postcards that are still missing. */
export const KINDS: Record<LandmarkKind, string> = {
  tower: 'M11.300 1.500h1.400l.5 4.200c3.300 2.300 5 6.300 4.900 11.300h-2.600c0-3.300-.6-6-1.900-8l.7 11.500h2.200V22H7.500v-1.500h2.200z',
  ship: 'M11 2.500h1.500v2.200l5 3.300-5 1.500v1l6 2.500-6 1.500v1.500H21c-.7 3.600-2.500 5.500-5.500 5.500h-8C5 21.500 3.400 19.600 2.800 16H11z',
  museum: 'M12 2.500 21.500 8v2h-19V8zM4.500 11.500H7V18H4.500zM10.800 11.500h2.500V18h-2.500zM17 11.500h2.500V18H17zM2.500 19.500h19v2.200h-19z',
  history: 'M4 21.500v-12h1.500V7l6.500-4.500L18.500 7v2.500H20v12h-5.500V17a2.500 2.500 0 0 0-5 0v4.500zM10.800 7.800v3h2.400v-3z',
  church: 'M11.200 1.500h1.600v2h2v1.600h-2V7.500l4.200 3.500v2.500l4 2.500v5.500h-7V18a2 2 0 0 0-4 0v3.500H3V16l4-2.500V11l4.200-3.500V5.100h-2V3.500h2z',
  stage: 'M2.500 3.500h11v7.700c0 3.400-2.300 5.500-5.500 5.800-3.200-.3-5.500-2.400-5.500-5.800zM5.200 7v1.500h2V7zM8.800 7v1.500h2V7zM5.500 11.500c1.600 1.900 3.400 1.900 5 0zM15 8h6.500v6.300c0 3.400-2.200 5.300-5 5.700-1.700-.2-3-.9-3.900-2 1.600-1.200 2.400-3 2.400-5.300z',
  sport: 'M12 2.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19zM12 8l-3.800 2.800 1.500 4.400h4.600l1.500-4.400zM11.200 4.200 8 5.300l.3 1.900L12 5.300zM4.600 9.700l-.3 3.500 1.700.8.900-3.900zM19.400 9.700l-2.300.4.900 3.900 1.700-.8zM8.800 18.700l3.200 1.200 3.200-1.200-.9-1.800H9.700z',
  travel: 'M3 13.500h3L7.500 8H11V4h2v4h3.500l1.500 5.500h3L19 19c-1.200 0-2.300-.5-3.500-1.500-2.300 1.700-4.700 1.700-7 0C7.300 18.500 6.200 19 5 19zM9 9.800l-.9 3.700h7.800L15 9.800z',
  seaside: 'M12 2.500c5.500.4 9 3.700 9.500 9-1.500-1.600-3.300-1.600-4.800 0-1.200-1.400-2.500-1.600-3.900-.5V20h-1.600v-9c-1.400-1.100-2.700-.9-3.900.5-1.500-1.600-3.300-1.600-4.800 0 .5-5.300 4-8.600 9.500-9zM3 20.200c3 1.600 6 1.600 9 0 3 1.600 6 1.600 9 0v1.600H3z',
  fort: 'M3 6h3v2.500h2.500V6h2.300v2.500h2.500V6h2.300v2.500H18V6h3v6l-1.500 1.500v8h-5V17a2.500 2.500 0 0 0-5 0v4.500h-5v-8L3 12z',
  shopping: 'M5 8h3V6.500a4 4 0 0 1 8 0V8h3l1.500 13.500h-17zM9.700 8h4.600V6.500a2.300 2.300 0 0 0-4.600 0z',
  civic: 'M4 21.500V5h7v3h9v13.500zM6 7.500v2h3v-2zM6 11.500v2h3v-2zM6 15.500v2h3v-2zM13 10.500v2h4.500v-2zM13 14.500v2h4.500v-2z',
  statue: 'M12 1.800a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zM9.300 7.200h5.400l1.300 5-1.600.6-.4-1.500v5.200h-4v-5.200l-.4 1.500-1.600-.6zM7 18h10v1.800H7zM5.500 20.500h13V22h-13z',
};
export const kindIcon = (kind: LandmarkKind): string => `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="${KINDS[kind]}"/></svg>`;
