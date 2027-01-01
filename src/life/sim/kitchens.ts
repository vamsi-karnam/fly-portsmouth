/**
 * When the pubs on Hayling Island serve food. Guests outside have a plate only at these hours, and the deed "Pub chips" needs
 * the three meals of the day. The hours come from the public pub listings of CAMRA (https://camra.org.uk/pubs, read on 1 January
 * 2027; the number is the page of the pub there). The game shows no names of pubs.
 */
export type Meal = 'breakfast' | 'lunch' | 'dinner';
export const MEALS: readonly Meal[] = ['breakfast', 'lunch', 'dinner'];

type Hours = readonly (readonly [from: number, to: number])[];

export interface Kitchen {
  /** For the screen: where it is, without its name. */
  place: string;
  x: number;
  z: number;
  /** Food on a day from Monday to Thursday, on Friday, on Saturday and on Sunday. */
  week: Hours;
  friday?: Hours;
  saturday: Hours;
  sunday: Hours;
}

export const KITCHENS: readonly Kitchen[] = [
  // 190301
  { place: 'the pub by the ferry', x: 5821, z: 11, week: [[12, 21]], friday: [[12, 22]], saturday: [[12, 22]], sunday: [[12, 19]] },
  // 190303. The local tourist page has other hours, but it is older.
  { place: 'the pub at the west end of the sea front', x: 7533, z: 1152, week: [[9, 18]], saturday: [[9, 22]], sunday: [[10, 19]] },
  // 190315
  { place: 'the pub at the east end of the sea front', x: 9784, z: 1423, week: [[12, 15], [18, 21]], saturday: [[10, 21]], sunday: [[12, 18]] },
  // 190292
  { place: 'the pub on Manor Road', x: 8638, z: -138, week: [[9, 21]], saturday: [[9, 21]], sunday: [[9, 21]] },
  // 190319
  { place: 'the pub in West Town', x: 8161, z: 353, week: [[12, 14.75], [17, 20.5]], saturday: [[12, 20.5]], sunday: [[12, 17.5]] },
  // 190321
  { place: 'the old pub in Stoke', x: 9179, z: -1687, week: [[12, 14.5], [18, 21]], saturday: [[12, 21]], sunday: [[12, 21]] },
  // 191017
  { place: 'the hotel in West Town', x: 8457, z: 205, week: [[18, 20]], saturday: [[12, 20]], sunday: [[12, 16]] },
];

/** A pub that has been shut for a long time (190313), so nobody stands outside. */
export const SHUT: readonly (readonly [x: number, z: number])[] = [[9225, -1326]];

/** Which meal an hour belongs to. In the afternoon the kitchen can be open, but that is no dinner yet. */
export const mealOf = (hours: number): Meal | null => (hours < 11.5 ? 'breakfast' : hours < 15.5 ? 'lunch' : hours >= 17 ? 'dinner' : null);

export const servedOn = (k: Kitchen, weekday: number): Hours => (weekday === 0 ? k.sunday : weekday === 6 ? k.saturday : (weekday === 5 && k.friday) || k.week);

/** Does the kitchen serve at this moment? */
export const serves = (k: Kitchen, hours: number, weekday: number): boolean => servedOn(k, weekday).some(([from, to]) => hours >= from && hours < to);

/** The meal that guests have outside this pub now, or null. */
export const mealAt = (k: Kitchen, hours: number, weekday: number): Meal | null => (serves(k, hours, weekday) ? mealOf(hours) : null);

/** The pub at a place, no farther than "reach" metres. */
export function kitchenAt(x: number, z: number, reach: number): Kitchen | null {
  let best: Kitchen | null = null, least = reach;
  for (const k of KITCHENS) {
    const d = Math.hypot(k.x - x, k.z - z);
    if (d > least) continue;
    least = d;
    best = k;
  }
  return best;
}

/** From when to when a meal is served on a day: from the first kitchen that opens for it to the last one that closes. Null = not on this day. */
export function mealHours(meal: Meal, weekday: number): { from: number; to: number } | null {
  let from = Infinity, to = -Infinity;
  for (const k of KITCHENS) for (const [a, b] of servedOn(k, weekday)) {
    for (let h = a; h < b; h += 0.25) {
      if (mealOf(h) !== meal) continue;
      from = Math.min(from, h);
      to = Math.max(to, h + 0.25);
    }
  }
  return from < to ? { from, to } : null;
}
