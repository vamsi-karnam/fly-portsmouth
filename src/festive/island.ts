/**
 * When something is on at Hayling Island: the dinghy races in Chichester Harbour, the Remembrance parade, and the lights of
 * Christmas. Local time on the clock of the game. Only dates and hours here: the shows load when the gull is near.
 */
import type { WeatherKind } from '../core/contracts';
import { hash2 } from '../core/rng';
import { parseLocal, tideAt } from '../env/sky-maths';

/**
 * First day of Race Week, Monday to Friday, from the calendar of Hayling Island Sailing Club. The dates of 2027 are
 * provisional there (https://hisc.co.uk/media/19585/2027-provisional-sailing-calendar.pdf). Nobody publishes a rule, so a year that is not in the table has no Race Week.
 */
export const RACE_WEEKS: Readonly<Record<number, readonly [month: number, day: number]>> = { 2026: [8, 10], 2027: [8, 16] };
/** The first start of Race Week at 10:00 is from the report of the first day in 2026 (https://www.yachtsandyachting.com/news/298847). The later ones are an estimate: a start every 40 minutes, and the last boat is home at four. */
const WEEK_STARTS = [0, 40, 80, 120, 160, 200, 240, 280].map((m) => m * 60);

export interface Racing {
  kind: 'week' | 'club';
  /** Local date, yyyymmdd. Each day sails its own races. */
  day: number;
  /** Seconds since the first start of the day, negative before it. */
  t: number;
  /** All starts of the day, seconds after the first one. */
  starts: readonly number[];
}

export interface Island {
  racing: Racing | null;
  /** Seconds since 11:00 on Remembrance Sunday, from half past ten to a quarter to twelve; null at every other time. */
  parade: number | null;
  /** Wreaths lie at the memorial: from the parade to the end of the day. */
  wreaths: boolean;
  /** The Christmas lights of Mengham and Northney are up. */
  lights: boolean;
}

/** Boats are on the water from so many seconds before the first start until so many after the last one. */
export const LAUNCH = 35 * 60, PACKED = 80 * 60;
const PARADE_FROM = -30 * 60, PARADE_TO = 45 * 60;

const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const two = (n: number): string => String(n).padStart(2, '0');
const local = (year: number, month: number, date: number, time: string): number => parseLocal(`${year}-${two(month)}-${two(date)}T${time}`);
const weekday = (year: number, month: number, date: number): number => new Date(Date.UTC(year, month - 1, date)).getUTCDay();
/** Day of the month of its n-th Sunday (0), Wednesday (3) and so on. */
const nth = (year: number, month: number, n: number, day: number): number => 1 + ((day - weekday(year, month, 1) + 7) % 7) + (n - 1) * 7;

/** Day of November with the parade: always the second Sunday. */
export const remembranceDay = (year: number): number => nth(year, 11, 2, 0);

/** The moment of the first start of a Race Week, ms, or null for a year without a date. */
export function raceWeek(year: number): number | null {
  const first = RACE_WEEKS[year];
  return first ? local(year, ...first, '10:00') : null;
}

const inWeek = (year: number, month: number, date: number): boolean => {
  const first = RACE_WEEKS[year];
  return first !== undefined && month === first[0] && date >= first[1] && date < first[1] + 5;
};

/** One evening or Sunday in six has no race. The club calendar says "most"; which ones is the choice of the game. */
const idle = (key: number): boolean => hash2(key, 417) < 1 / 6;

/**
 * Club races, as the calendar of the club has them for 2027: Wednesday evenings from April to the first of September, and
 * Sundays from the third one of March to the third one of December, at a time between 11:00 and 13:30 that the tide decides.
 */
function clubStart(year: number, month: number, date: number): { ms: number; starts: readonly number[] } | null {
  const md = month * 100 + date, of = weekday(year, month, date);
  if (inWeek(year, month, date) || idle(year * 10_000 + md)) return null;
  if (of === 3 && md >= 400 + nth(year, 4, 1, 3) && md <= 900 + nth(year, 9, 1, 3)) return { ms: local(year, month, date, '18:30'), starts: [0, 35 * 60] };
  if (of !== 0 || md < 300 + nth(year, 3, 3, 0) || md > 1200 + nth(year, 12, 3, 0)) return null;
  let ms = local(year, month, date, '11:00');
  for (let i = 1, t = ms; i <= 10; i++) if (tideAt((t += 900_000)) > tideAt(ms)) ms = t;
  return { ms, starts: [0, 40 * 60, 80 * 60] };
}

interface Day { key: number; kind: Racing['kind']; first: number; starts: readonly number[]; eleven: number | null; lights: boolean }

function dayOf(ms: number): Day {
  const [year, month, date] = day.format(ms).split('-').map(Number) as [number, number, number];
  const week = inWeek(year, month, date), club = week ? null : clubStart(year, month, date);
  return {
    key: year * 10_000 + month * 100 + date, kind: week ? 'week' : 'club',
    first: week ? local(year, month, date, '10:00') : club ? club.ms : NaN, starts: week ? WEEK_STARTS : club ? club.starts : [],
    eleven: month === 11 && date === remembranceDay(year) ? local(year, 11, date, '11:00') : null,
    // The lit yew in Northney stays until 6 January (Tree of Light, https://www.alanmak.org.uk/, 17 December 2025). The lights of Mengham came on on Saturday 6 December 2025 (https://content.govdelivery.com/accounts/UKHAVANT/bulletins/3f9caeb). The first Saturday of December for every year is an estimate.
    lights: (month === 12 && date >= nth(year, 12, 1, 6)) || (month === 1 && date <= 6),
  };
}

let known: Day | null = null, from = Infinity, to = -Infinity;

/** What is on at the island at this moment. */
export function island(ms: number): Island {
  // The dates change at midnight only, and every midnight of local time is a full hour of the world clock.
  const hour = Math.floor(ms / 3_600_000);
  if (!known || hour < from || hour > to) {
    known = dayOf(ms);
    from = to = hour;
  }
  const { key, kind, first, starts, eleven, lights } = known;
  const t = (ms - first) / 1000, s = eleven === null ? NaN : (ms - eleven) / 1000;
  return {
    racing: t >= -LAUNCH && t < starts[starts.length - 1]! + PACKED ? { kind, day: key, t, starts } : null,
    parade: s >= PARADE_FROM && s < PARADE_TO ? s : null,
    wreaths: s >= PARADE_FROM,
    lights,
  };
}

/** What the races need to know of the weather. */
export interface Sea { daylight: number; visibilityM: number; rain: number; wind: { x: number; z: number }; weather: WeatherKind }

/** Dinghies race by day, in good sight and in a wind that fills the sails and does not break them: 1.5 to 12.5 m/s. */
export function racingWeather({ daylight, visibilityM, rain, wind, weather }: Sea): boolean {
  const force = Math.hypot(wind.x, wind.z);
  return daylight >= 0.45 && visibilityM >= 1500 && rain <= 2 && force >= 1.5 && force <= 12.5 && weather !== 'thunder';
}
