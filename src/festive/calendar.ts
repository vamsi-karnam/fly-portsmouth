/**
 * When the city dresses up. All dates and times are Portsmouth local time, on the clock of the game.
 *
 * Christmas: 18 November (the first switch-on in the city is about then) to 5 January (Twelfth Night), decided for the game.
 * Bonfire Night: the council display on Southsea Common, 19:00. The real dates are in a table; other years use the first
 * Wednesday of November, which fits most of the past displays.
 */
import { parseLocal } from '../env/sky-maths';

/** Real dates of the council display. 2022 was planned for the 2nd and moved to the 9th because of the weather. */
export const DISPLAY_DAYS: Readonly<Record<number, number>> = { 2022: 9, 2023: 1, 2024: 5, 2025: 4, 2026: 4 };
/** Portsmouth local time, hours. */
export const SITE_OPENS = 16, DISPLAY_STARTS = 19, SITE_CLOSES = 20;
/** Length of the display, seconds. */
export const DISPLAY_SECONDS = 20 * 60;

const HOUR = 3_600_000;
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Day of November with the council display in this year. */
export function displayDay(year: number): number {
  const known = DISPLAY_DAYS[year];
  if (known) return known;
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  return 1 + ((3 - first + 7) % 7);
}

export interface Programme {
  /** The Christmas decorations are up. */
  christmas: boolean;
  /** Seconds since the first rocket of tonight's display: negative before it, null when the site is closed. */
  display: number | null;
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
  return { christmas, display };
}
