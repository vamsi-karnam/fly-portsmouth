/**
 * When the city dresses up. All dates and times are Portsmouth local time, on the clock of the game.
 *
 * Christmas: 18 November (the first switch-on in the city is about then) to 5 January (Twelfth Night), decided for the game.
 * Bonfire Night: the council display on Southsea Common, 19:00. The real dates are in a table; other years use the first
 * Wednesday of November, which fits most of the past displays.
 * New Year: two minutes of fireworks over the whole city from midnight GMT. This one is the game's own.
 * Hayling Island has its own dates in island.ts.
 */
import { parseLocal } from '../env/sky-maths';
import { RACE_WEEKS, raceWeek, type Island } from './island';

/** Real dates of the council display. 2022 was planned for the 2nd and moved to the 9th because of the weather. */
export const DISPLAY_DAYS: Readonly<Record<number, number>> = { 2022: 9, 2023: 1, 2024: 5, 2025: 4, 2026: 4 };
/** Portsmouth local time, hours. */
export const SITE_OPENS = 16, DISPLAY_STARTS = 19, SITE_CLOSES = 20;
/** Length of the display, seconds. */
export const DISPLAY_SECONDS = 20 * 60;

/** Length of the New Year fireworks, seconds. The smoke stays a little longer. */
export const NEW_YEAR_SECONDS = 120;
const NEW_YEAR_SMOKE = 40;
/** The show loads so many seconds before midnight, so that it starts on the second. */
const NEW_YEAR_READY = 600;

const HOUR = 3_600_000;
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Day of November with the council display in this year. */
export function displayDay(year: number): number {
  const known = DISPLAY_DAYS[year];
  if (known) return known;
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  return 1 + ((3 - first + 7) % 7);
}

/** The best moment of each event in a year, ms: a few seconds before it begins. */
export const MOMENTS = {
  newYear: (year: number): number => Date.UTC(year, 0, 1) - 7000,
  bonfire: (year: number): number => parseLocal(`${year}-11-${String(displayDay(year)).padStart(2, '0')}T${DISPLAY_STARTS}:00`) - 4000,
  /** All the lights are on, the markets are open, and the light show at Gunwharf Quays begins at the full hour. */
  christmas: (year: number): number => parseLocal(`${year}-12-12T17:00`) - 6000,
  /** The first boats wait behind the line. Only the years with a known date have a Race Week. */
  raceWeek: (year: number): number => (raceWeek(year) ?? NaN) - 25_000,
} as const;
export type EventName = keyof typeof MOMENTS;

/** The time of an event that is nearest to now, in the past or in the future. */
export function nearest(event: EventName, now: number): number {
  const year = new Date(now).getUTCFullYear();
  const years = event === 'raceWeek' ? Object.keys(RACE_WEEKS).map(Number) : [year - 1, year, year + 1];
  return years.map(MOMENTS[event]).reduce((best, ms) => (Math.abs(ms - now) < Math.abs(best - now) ? ms : best));
}

export interface Programme {
  /** The Christmas decorations are up. */
  christmas: boolean;
  /** Seconds since the first rocket of tonight's display: negative before it, null when the site is closed. */
  display: number | null;
  /** Seconds since midnight GMT at New Year: negative just before it, null at every other time. */
  newYear: number | null;
  /** What is on at Hayling Island. Only the running game asks for it. */
  island?: Island;
}

/** What is on at this moment. */
export function programme(ms: number): Programme {
  // Winter dates only, and the offset of Portsmouth in winter is zero, but the text comes from the time zone all the same.
  const [year, month, date] = day.format(ms).split('-').map(Number) as [number, number, number];
  const christmas = (month === 11 && date >= 18) || month === 12 || (month === 1 && date <= 5);
  let display: number | null = null;
  if (month === 11 && date === displayDay(year)) {
    const start = parseLocal(`${year}-11-${String(date).padStart(2, '0')}T${DISPLAY_STARTS}:00`);
    if (ms >= start - (DISPLAY_STARTS - SITE_OPENS) * HOUR && ms < start + (SITE_CLOSES - DISPLAY_STARTS) * HOUR) display = (ms - start) / 1000;
  }
  const midnight = (ms - Date.UTC(month === 12 ? year + 1 : year, 0, 1)) / 1000;
  return { christmas, display, newYear: midnight >= -NEW_YEAR_READY && midnight < NEW_YEAR_SECONDS + NEW_YEAR_SMOKE ? midnight : null };
}
