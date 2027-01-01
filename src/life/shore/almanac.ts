/**
 * When something is to be seen on the shores of Hayling Island: seals by month and tide, dolphins and porpoises on calm
 * days, windsurfers in the right wind. Everything depends only on the date, the weather and the seed, so two players with
 * the same time see the same. No rendering here.
 */
import type { EnvironmentState } from '../../core/contracts';
import { hash2 } from '../../core/rng';
import { tideAt } from '../../env/sky-maths';

const HOUR = 3_600_000, DAY = 24 * HOUR;

// ---------------------------------------------------------------- seals

export type SealKind = 'harbour' | 'grey';
export type SealSite = 'chichester' | 'langstone';

/**
 * Mean number of seals on the mud, January to December: our own means of 270 open counts from 2009 to 2019.
 * https://github.com/samarley86/SolentSealCounts (also https://doi.org/10.5061/dryad.5tb2rbp4v). The winter months have few
 * counts, and there are more seals today: https://www.conservancy.co.uk/nature-recovery/mudflats/seals/
 */
export const SEALS: Record<SealSite, Record<SealKind, readonly number[]>> = {
  chichester: {
    harbour: [8, 9.8, 16.4, 16, 18, 19.9, 29, 28.4, 18.9, 13, 11.3, 11.3],
    grey: [0, 0, 1, 0, 2.5, 5.2, 4.4, 6.7, 4.1, 0, 0, 0],
  },
  langstone: {
    harbour: [4.2, 4.2, 5.8, 5.3, 3.9, 4.7, 4.3, 3.8, 4.7, 3.7, 3.2, 3],
    grey: [0, 0, 0, 0, 0, 0.3, 0.7, 0.3, 0.1, 0, 0, 0],
  },
};
/** In June and July this share of the harbour seals in Chichester Harbour are pups: 12 to 14 of 62 in July 2022 (Chichester Harbour Conservancy, Annual Review 2022-23). None are born in Langstone Harbour. */
const PUPS = 0.21;
const ODD = { chichester: 11, langstone: 29, harbour: 3, grey: 7 } as const;

/** Seals that use a place on one day. A few more or less from day to day. "day" counts from 1970. */
export function sealsOn(site: SealSite, kind: SealKind, month: number, day: number, seed: number): number {
  const mean = SEALS[site][kind][month]!, salt = ODD[site] * 31 + ODD[kind] + seed * 101;
  return Math.floor(mean * (0.88 + 0.24 * hash2(day, salt)) + hash2(day, salt + 1));
}
export const pupsAmong = (site: SealSite, month: number, harbour: number): number => (site === 'chichester' && (month === 5 || month === 6) ? Math.round(harbour * PUPS) : 0);
/** Harbour seals change their coat in August (Special Committee on Seals, SCOS 2025, https://www.smru.st-andrews.ac.uk/scos/). */
export const moults = (month: number): boolean => month === 7;

// ---------------------------------------------------------------- low water

/** A dip on the long stand of high water in the Solent is no low water, metres above datum. */
const MIDDLE = 0.3;
const isLow = (ms: number): boolean => {
  const y = tideAt(ms);
  if (y > MIDDLE) return false;
  for (let d = 0.5; d <= 3; d += 0.5) if (tideAt(ms - d * HOUR) < y || tideAt(ms + d * HOUR) < y) return false;
  return true;
};
/** The lowest moment between two times, to the minute. */
function bottom(from: number, to: number): number {
  while (to - from > 60_000) {
    const a = from + (to - from) / 3, b = to - (to - from) / 3;
    if (tideAt(a) < tideAt(b)) to = b;
    else from = a;
  }
  return (from + to) / 2;
}
function scan(ms: number, way: 1 | -1): number {
  const step = HOUR / 4;
  for (let i = 0; i < 70; i++) {
    const t = ms + way * i * step;
    if (tideAt(t) <= tideAt(t - step) && tideAt(t) <= tideAt(t + step)) {
      const low = bottom(t - step, t + step);
      if (isLow(low)) return low;
    }
  }
  return ms;
}
/** The next low water after a moment, as a time in milliseconds. */
export function nextLowWater(ms: number): number {
  const low = scan(ms, 1);
  return low > ms ? low : scan(ms + HOUR, 1);
}
/** Hours since the nearest low water, negative before it. */
export function hoursFromLow(ms: number): number {
  const before = scan(ms, -1), after = scan(ms, 1);
  return (ms - (ms - before < after - ms ? before : after)) / HOUR;
}

/**
 * Share of the seals on the mud, 0 to 1, by the hours from low water. Nobody has published the hours for these two harbours. The
 * counts there are all made near low water, and numbers on the Tees fall more than two hours away from it
 * (INCA, Teesmouth Seals Report 2019, https://www.inca.uk.com). So they come two hours before it and go between two and three after it.
 */
export function ashore(hours: number): number {
  if (hours < 0) return Math.min(1, Math.max(0, (hours + 2.1) / 0.6));
  return Math.min(1, Math.max(0, 3 - hours));
}

// ---------------------------------------------------------------- dolphins and porpoises

export type WhaleKind = 'porpoise' | 'dolphin';
export type Waters = 'langstone' | 'chichester' | 'bay';
export interface Visit {
  readonly kind: WhaleKind;
  readonly waters: Waters;
  /** Times in milliseconds. */
  readonly from: number;
  readonly to: number;
  readonly number: number;
  readonly seed: number;
}

/**
 * Chance that a group comes in one hour. In real life both are rare here, a few reports in a year
 * (https://www.langstoneharbour.org.uk/wildlife, https://www.conservancy.co.uk/dolphins-spotted-in-chichester-harbour/). In the game
 * they come much more often, else nobody would ever meet one. Months: small groups of porpoises near the shore in April and from August to
 * October, dolphins more in the warm half of the year (Sea Watch Foundation, Southern England, https://www.seawatchfoundation.org.uk).
 */
export const CHANCE: Record<WhaleKind, readonly number[]> = {
  porpoise: [0.1, 0.1, 0.12, 0.2, 0.14, 0.14, 0.14, 0.2, 0.2, 0.2, 0.12, 0.1],
  dolphin: [0.03, 0.03, 0.05, 0.08, 0.12, 0.12, 0.12, 0.12, 0.1, 0.05, 0.03, 0.03],
};
/** Wind below this makes waves under 1.25 m, sea state 3. Above it nobody finds a fin between the waves (https://www.hiwwt.org.uk). m/s. */
export const CALM = 5.5;
export const calm = (env: Pick<EnvironmentState, 'wind' | 'daylight' | 'visibilityM' | 'weather'>): boolean =>
  Math.hypot(env.wind.x, env.wind.z) <= CALM && env.daylight > 0.5 && env.visibilityM > 1500 && env.weather !== 'thunder';

/** The groups that come in the hour of this moment. Who looks at another time of the same day finds the same answer again. */
export function visits(ms: number, seed: number): Visit[] {
  const hour = Math.floor(ms / HOUR), month = new Date(ms).getUTCMonth(), found: Visit[] = [];
  for (const [i, kind] of (['porpoise', 'dolphin'] as const).entries()) {
    const roll = (k: number) => hash2(hour, seed * 977 + i * 53 + k);
    if (roll(1) >= CHANCE[kind][month]!) continue;
    const from = (hour + roll(2) * 0.5) * HOUR, where = roll(3);
    // Porpoises are alone or two. Bottlenose dolphins come in small groups, seldom more than ten.
    const number = kind === 'porpoise' ? (roll(4) < 0.6 ? 1 : 2) : 3 + Math.floor(roll(4) * 4);
    found.push({ kind, waters: where < 0.45 ? 'langstone' : where < 0.9 ? 'chichester' : 'bay', from, to: from + (16 + roll(5) * 12) * 60_000, number, seed: Math.floor(roll(6) * 1e6) });
  }
  return found;
}

// ---------------------------------------------------------------- windsurfers

export type Weather = Pick<EnvironmentState, 'wind' | 'gust' | 'daylight' | 'sunElevation' | 'visibilityM' | 'weather' | 'rain' | 'temperatureC'>;

/** Force 3 to force 6 on the Beaufort scale, m/s. */
export const FORCE = [3.4, 13.8] as const;
/** The beach looks to the south. The wind may come from these directions, degrees: from the sea or along the beach. The best is south-west (https://www.windsurf.co.uk/hayling-island-west-town-beach-guide). */
export const FROM = [95, 280] as const;

/** Compass direction that the wind comes from, degrees. */
export const windFrom = (wind: { x: number; z: number }): number => ((Math.atan2(-wind.x, wind.z) * 180) / Math.PI + 360) % 360;

/** Would somebody go out in this weather? "out" = they are on the water already, and a little less is good enough. */
export function fair(env: Weather, out = false): boolean {
  const wind = Math.hypot(env.wind.x, env.wind.z), from = windFrom(env.wind), more = out ? 0.6 : 0, wide = out ? 8 : 0;
  return env.sunElevation > (out ? 1.5 : 4) && env.daylight > 0.5
    && wind >= FORCE[0] - more && wind <= FORCE[1] + more && env.gust < 21 + more * 2
    && from >= FROM[0] - wide && from <= FROM[1] + wide
    && env.weather !== 'fog' && env.weather !== 'thunder' && env.weather !== 'snow'
    && env.visibilityM > (out ? 1200 : 2000) && env.rain < (out ? 3 : 2) && env.temperatureC > 2;
}

export interface Outing {
  /** Local hours. */
  readonly from: number;
  readonly to: number;
  readonly seed: number;
}
/** How many people think of the beach at all, by month. Most go in the warm half of the year, and some go out all year. */
const KEEN = [0.45, 0.45, 0.55, 0.75, 0.9, 1, 1, 1, 0.95, 0.75, 0.55, 0.45] as const;

/** Who wants to go out on one day. The weather has its own word. "day" counts from 1970. */
export function outings(day: number, month: number, weekday: number, seed: number): Outing[] {
  const list: Outing[] = [], weekend = weekday === 0 || weekday === 6;
  for (const [half, from, late] of [[0, 9, 11.2], [1, 13, 15.6]] as const) {
    const roll = (k: number) => hash2(day, seed * 613 + half * 47 + k);
    if (roll(0) >= (weekend ? 0.9 : 0.72) * KEEN[month]!) continue;
    const number = roll(1) < 0.3 ? 1 : roll(1) < 0.85 ? 2 : 3;
    for (let i = 0; i < number; i++) {
      const start = from + roll(2) * (late - from) + i * (0.03 + 0.15 * roll(3 + i));
      list.push({ from: start, to: start + 1.1 + roll(8 + i) * 1.1, seed: Math.floor(roll(13 + i) * 1e6) });
    }
  }
  return list;
}

/** Days since 1970 on the local calendar. */
export const dayOf = (now: Date, hours: number): number => Math.round((now.getTime() - hours * HOUR) / DAY);
