/** How busy the city is: by hour, weekday and weather. No rendering here. */

/**
 * Share of the daily traffic in each hour, in per cent: a typical working day in a UK city with the peaks at
 * 07:30 to 09:00 and 16:00 to 18:30, and a weekend day with one long peak around midday.
 */
const WORKDAY = [0.55, 0.4, 0.35, 0.4, 0.8, 2.0, 4.6, 7.4, 7.6, 5.7, 5.1, 5.3, 5.5, 5.5, 6.0, 7.0, 7.9, 8.0, 6.2, 4.3, 3.0, 2.2, 1.6, 0.95];
const WEEKEND = [1.0, 0.7, 0.5, 0.45, 0.5, 0.9, 1.7, 2.7, 4.0, 5.6, 6.9, 7.6, 7.9, 7.6, 7.2, 7.0, 6.9, 6.4, 5.7, 4.6, 3.4, 2.5, 1.9, 1.3];

/** People on foot, 0 to 1, by the kind of place. */
const FEET: Record<Place, { work: number[]; rest: number[] }> = {
  shops: {
    work: [2, 1, 1, 1, 1, 2, 6, 22, 40, 52, 66, 78, 96, 92, 74, 72, 68, 56, 34, 20, 13, 9, 6, 4],
    rest: [3, 2, 1, 1, 1, 1, 3, 10, 24, 52, 78, 96, 100, 100, 94, 82, 62, 40, 26, 18, 13, 10, 8, 5],
  },
  evening: {
    work: [18, 8, 3, 2, 1, 2, 5, 14, 22, 24, 28, 36, 54, 50, 34, 34, 42, 62, 76, 80, 74, 62, 46, 30],
    rest: [62, 44, 22, 7, 3, 2, 3, 8, 16, 26, 36, 52, 66, 66, 56, 50, 54, 66, 84, 96, 98, 94, 88, 76],
  },
  shore: {
    work: [2, 1, 1, 1, 2, 7, 18, 28, 32, 38, 46, 54, 64, 64, 60, 62, 64, 64, 54, 38, 24, 14, 8, 4],
    rest: [3, 2, 1, 1, 2, 5, 12, 24, 42, 62, 80, 92, 100, 100, 100, 94, 82, 66, 48, 32, 20, 13, 8, 5],
  },
  station: {
    work: [4, 1, 1, 1, 4, 18, 48, 92, 96, 50, 36, 36, 42, 42, 44, 58, 84, 100, 72, 42, 28, 24, 20, 12],
    rest: [6, 2, 1, 1, 2, 5, 12, 22, 36, 52, 60, 60, 60, 60, 60, 60, 60, 58, 48, 36, 28, 26, 24, 16],
  },
  homes: {
    work: [3, 1, 1, 1, 2, 8, 24, 62, 80, 40, 34, 34, 38, 38, 48, 84, 66, 62, 46, 32, 20, 13, 8, 5],
    rest: [5, 3, 2, 1, 1, 3, 9, 20, 36, 50, 56, 58, 58, 56, 54, 52, 50, 44, 36, 26, 18, 13, 10, 7],
  },
};
export type Place = 'shops' | 'evening' | 'shore' | 'station' | 'homes';

const at = (table: readonly number[], hours: number): number => {
  const h = ((hours % 24) + 24) % 24;
  const i = Math.floor(h);
  return table[i]! + (table[(i + 1) % 24]! - table[i]!) * (h - i);
};

/** Traffic now as a share of the busiest hour of a working day, 0 to 1. Middle of each hour = table value. */
export function trafficLevel(hours: number, weekday: number): number {
  return at(weekday === 0 || weekday === 6 ? WEEKEND : WORKDAY, hours - 0.5) / 8;
}

/** Share of the daily flow that passes in one second. */
export const flowPerSecond = (hours: number, weekday: number): number => (trafficLevel(hours, weekday) * 0.08) / 3600;

export interface Conditions {
  hours: number;
  weekday: number;
  /** 0 = January. */
  month?: number;
  /** mm/h */
  rain: number;
  temperature: number;
  cloud: number;
  wind: number;
  daylight: number;
}

/** People on foot in a kind of place, 0 to 1. */
export function footLevel(place: Place, c: Conditions): number {
  const table = FEET[place];
  const day = at(c.weekday === 0 || c.weekday === 6 ? table.rest : table.work, c.hours - 0.5) / 100;
  // Everybody goes in when it rains; the sea front depends most on the weather.
  const wet = 1 - Math.min(0.72, c.rain * 0.3) * (place === 'shore' ? 1.15 : place === 'shops' ? 0.7 : 0.85);
  const warm = place === 'shore' ? 0.42 + 0.58 * ramp(4, 21, c.temperature) : 0.8 + 0.2 * ramp(0, 14, c.temperature);
  const sun = place === 'shore' ? 0.7 + 0.3 * (1 - c.cloud) : 1;
  const calm = place === 'shore' ? 1 - 0.4 * ramp(9, 18, c.wind) : 1;
  return day * wet * warm * sun * calm;
}

/** People who are out for a run, 0 to 1: before work, later on a free day, and a smaller round after work. */
const JOG = {
  work: [0, 0, 0, 0, 2, 22, 74, 100, 80, 46, 28, 20, 18, 16, 12, 12, 20, 40, 44, 30, 14, 6, 2, 0],
  rest: [0, 0, 0, 0, 1, 8, 34, 70, 100, 98, 74, 44, 26, 18, 16, 18, 22, 24, 18, 10, 5, 2, 1, 0],
};
/** On Saturdays at nine some hundred people run five kilometres together along the sea front in Southsea. */
const SATURDAY = 1.7;

/** People who run in a kind of place, 0 to 1 and more on a Saturday at the shore. Rain and heat keep them at home sooner than cold does. */
export function jogLevel(place: 'shore' | 'streets', c: Conditions): number {
  const free = c.weekday === 0 || c.weekday === 6;
  const together = place === 'shore' && c.weekday === 6 ? 1 + (SATURDAY - 1) * ramp(8.6, 9, c.hours) * (1 - ramp(9.8, 10.3, c.hours)) : 1;
  const weather = (1 - Math.min(0.75, c.rain * 0.28)) * (0.6 + 0.4 * ramp(-3, 7, c.temperature)) * (1 - 0.5 * ramp(23, 31, c.temperature)) * (1 - 0.4 * ramp(10, 19, c.wind));
  return (at(free ? JOG.rest : JOG.work, c.hours - 0.5) / 100) * together * weather * (0.6 + 0.4 * c.daylight);
}

/** Cycles and scooters compared with a dry mild day. */
export const cycleLevel = (c: Conditions): number => (1 - Math.min(0.8, c.rain * 0.35)) * (0.45 + 0.55 * ramp(1, 14, c.temperature)) * (0.35 + 0.65 * c.daylight);

export const ramp = (a: number, b: number, v: number): number => Math.min(1, Math.max(0, (v - a) / (b - a)));
