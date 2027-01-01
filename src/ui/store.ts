/**
 * Settings and progress on the player's own device. Nothing is sent anywhere.
 *
 * The reader accepts anything: broken text, values of an older or newer version, or values that somebody edited by hand.
 * Each field is checked alone, so one bad value never costs the player the postcards.
 */
import type { QualityLevel } from '../core/quality';
import { clamp } from './numbers';

const KEY = 'fp.save';
const PICTURE = 'fp.card.';
export const SAVE_VERSION = 1;

export type Medal = 'bronze' | 'silver' | 'gold';
export const MEDALS: readonly Medal[] = ['bronze', 'silver', 'gold'];

export interface Settings {
  /** 'auto' = the game chooses for the device. */
  quality: 'auto' | QualityLevel;
  volume: number;
  muted: boolean;
  /** True: up arrow = down, like the stick of an aircraft. This is the normal setting. */
  invert: boolean;
  /** Distance of the camera behind the gull, 1 = normal. */
  distance: number;
  /** The clock moves on to the morning when it gets dark. */
  daylight: boolean;
  /** Spoken lines also appear as text. */
  bubbles: boolean;
  /** Christmas decorations, the Bonfire Night display and the New Year fireworks, in their season. */
  decor: boolean;
  /** Groups that the map shows (map-layers.ts). */
  map: string[];
}

export interface Progress {
  /** Landmark id to the date when the postcard was found (2026-12-30). */
  postcards: Record<string, string>;
  /** Challenge id to the best result and its medal. */
  challenges: Record<string, { best: number; medal: Medal | null }>;
  /** Photo ideas that the player has taken. */
  photos: string[];
  /** Posters of Pompey Billy that the player has found. */
  posters: string[];
  /** Outing id to the parts that are done: stops, boards, animals, meals. */
  outings: Record<string, string[]>;
  /** The lost passport was found once. Until then nothing speaks of it. */
  passport: boolean;
  bestScore: number;
  bestCombo: number;
  /** Hints that the player has seen. */
  hints: string[];
}

export interface Save {
  v: number;
  settings: Settings;
  progress: Progress;
}

export const defaultSettings = (): Settings => ({ quality: 'auto', volume: 0.8, muted: false, invert: true, distance: 1, daylight: false, bubbles: true, decor: true, map: ['postcards'] });
export const defaultProgress = (): Progress => ({ postcards: {}, challenges: {}, photos: [], posters: [], outings: {}, passport: false, bestScore: 0, bestCombo: 0, hints: [] });

type Loose = Record<string, unknown>;
const object = (v: unknown): Loose => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Loose) : {});
const flag = (v: unknown, normal: boolean) => (typeof v === 'boolean' ? v : normal);
const number = (v: unknown, normal: number, low: number, high: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, low, high) : normal);

const words = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);

export function readSave(text: string | null): Save {
  let raw: Loose = {};
  try {
    raw = object(JSON.parse(text ?? 'null'));
  } catch {
    // Damaged text: start again with the normal values.
  }
  const s = object(raw.settings);
  const p = object(raw.progress);
  const normal = defaultSettings();
  const postcards: Record<string, string> = {};
  for (const [id, date] of Object.entries(object(p.postcards))) if (typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date)) postcards[id] = date;
  const challenges: Progress['challenges'] = {};
  for (const [id, value] of Object.entries(object(p.challenges))) {
    const { best, medal } = object(value);
    if (typeof best === 'number' && Number.isFinite(best)) challenges[id] = { best, medal: MEDALS.includes(medal as Medal) ? (medal as Medal) : null };
  }
  const outings: Progress['outings'] = {};
  for (const [id, value] of Object.entries(object(p.outings))) if (words(value).length) outings[id] = words(value);
  return {
    v: SAVE_VERSION,
    settings: {
      quality: ['auto', 'low', 'medium', 'high'].includes(s.quality as string) ? (s.quality as Settings['quality']) : normal.quality,
      volume: number(s.volume, normal.volume, 0, 1),
      muted: flag(s.muted, normal.muted),
      invert: flag(s.invert, normal.invert),
      distance: number(s.distance, normal.distance, 0.65, 2.4),
      daylight: flag(s.daylight, normal.daylight),
      bubbles: flag(s.bubbles, normal.bubbles),
      decor: flag(s.decor, normal.decor),
      map: Array.isArray(s.map) ? words(s.map) : normal.map,
    },
    progress: {
      postcards, challenges, outings,
      bestScore: number(p.bestScore, 0, 0, 1e9),
      bestCombo: number(p.bestCombo, 0, 0, 1e6),
      hints: words(p.hints), photos: words(p.photos), posters: words(p.posters), passport: flag(p.passport, false),
    },
  };
}

/** Private browsing and full disks can refuse storage. The game then continues without it. */
function attempt<T>(work: () => T, fallback: T): T {
  try {
    return work();
  } catch {
    return fallback;
  }
}

/** The quality level that the player chose in the menu, or null. Good to know before the renderer starts. */
export function storedQuality(): QualityLevel | null {
  const { quality } = readSave(attempt(() => localStorage.getItem(KEY), null)).settings;
  return quality === 'auto' ? null : quality;
}

export class Store {
  readonly settings: Settings;
  progress: Progress;
  private timer = 0;

  constructor() {
    const save = readSave(attempt(() => localStorage.getItem(KEY), null));
    this.settings = save.settings;
    this.progress = save.progress;
    addEventListener('pagehide', () => this.write());
  }

  /** Saves a moment later, so a slider does not write on every step. */
  save(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.write(), 400);
  }

  private write(): void {
    clearTimeout(this.timer);
    const save: Save = { v: SAVE_VERSION, settings: this.settings, progress: this.progress };
    attempt(() => localStorage.setItem(KEY, JSON.stringify(save)), undefined);
  }

  picture(id: string): string | null {
    const data = attempt(() => localStorage.getItem(PICTURE + id), null);
    return data?.startsWith('data:image/') ? data : null;
  }

  keepPicture(id: string, data: string): void {
    attempt(() => localStorage.setItem(PICTURE + id, data), undefined);
  }

  resetProgress(): void {
    for (const id of Object.keys(this.progress.postcards)) attempt(() => localStorage.removeItem(PICTURE + id), undefined);
    this.progress = defaultProgress();
    this.write();
  }
}
