/**
 * Outings on Hayling Island: two trails with a true story at each stop, the watch for sea mammals, and three small deeds.
 * None of them has a clock. What counts, and when, is here without any screen code, so that the tests can play them.
 */
import { isBankHoliday } from '../core/holidays';
import { BOARDS, STOPS } from '../landmarks/hayling-places';
import { fair, outings as boardTimes, visits, type Waters, type Weather } from '../life/shore/almanac';
import { kitchenAt, KITCHENS, mealAt, mealHours, MEALS, serves, type Kitchen } from '../life/sim/kitchens';
import { HAYLING as FERRY, season, week } from '../life/sim/timetable';
import { MEDALS, type Medal } from './store';

export interface Part {
  id: string;
  /** Title of the card. */
  name: string;
  text: string;
  /** Where it is, when it has one place. */
  x?: number;
  z?: number;
}
export type OutingId = 'hayling-billy' | 'ww2-trail' | 'mammal-watch' | 'pub-chips' | 'windsurf' | 'ferry-crossing';
export interface Outing {
  id: OutingId;
  name: string;
  text: string;
  /** What the parts are called: "stop 2 of 4". */
  word: string;
  parts: readonly Part[];
  /** Parts for bronze, silver and gold, or seconds on the board. Null = no medal, only a list of what you have seen. */
  need: readonly [number, number, number] | null;
}

const part = (id: string, name: string, text: string): Part => ({ id, name, text });

export const OUTINGS: readonly Outing[] = [
  {
    id: 'hayling-billy', name: 'The Hayling Billy Trail', word: 'Stop', parts: STOPS, need: [2, 3, 4],
    text: 'Follow the old railway from Langstone Bridge to the last station. There is no clock, just like on a branch line.',
  },
  {
    // The boards remember people who died here. No medal, no points, no jokes.
    id: 'ww2-trail', name: 'Second World War trail', word: 'Board', parts: BOARDS, need: null,
    text: 'Six boards on the island tell what happened here in the war. Read them in any order, and take your time.',
  },
  {
    id: 'mammal-watch', name: 'Sea mammal watch', word: 'Animal', need: [1, 2, 4],
    text: 'Seals rest on the mud at low tide. Porpoises and dolphins come when they like. Look, but stay well away.',
    parts: [
      part('harbour seal', 'A harbour seal', 'It rests on the mud to get warm and to digest its fish. Boats and walkers should stay 100 metres away, so that it does not hurry into the cold water.'),
      part('grey seal', 'A grey seal', 'It is larger than a harbour seal and has a long, straight nose. A few of them rest among the others, mostly in summer.'),
      part('harbour porpoise', 'A harbour porpoise', 'You see a small dark fin, a short breath, and then only water. It is the smallest member of the whale family in British waters, and it is shy.'),
      part('bottlenose dolphin', 'A bottlenose dolphin', 'A rare guest in these harbours. In real life you can wait for years, so this was a lucky day.'),
    ],
  },
  {
    id: 'pub-chips', name: 'Pub chips', word: 'Meal', need: [1, 2, 3],
    text: 'Take chips from the guests outside a pub on the island: at breakfast, at lunch and at dinner.',
    parts: [
      part('breakfast', 'Chips for breakfast', 'Somebody wanted to start the day slowly. You did not.'),
      part('lunch', 'Chips for lunch', 'The view was theirs. The chips were yours.'),
      part('dinner', 'Chips for dinner', 'Best served warm, with a little vinegar and a lot of surprise.'),
    ],
  },
  {
    id: 'windsurf', name: 'Board with a gull', word: 'Ride', parts: [], need: [20, 60, 120],
    text: 'Land on the board of a windsurfer off West Beach, and stay on it while it sails. The longest ride counts.',
  },
  {
    id: 'ferry-crossing', name: 'Ferry passenger', word: 'Crossing', need: null,
    text: 'Stand on the small ferry from one side of Langstone Harbour to the other.',
    parts: [part('crossing', 'Across the harbour', 'Three hundred metres by boat. By road it is a long way round through Havant. Gulls travel free, and so does your appetite.')],
  },
];
export const outing = (id: OutingId): Outing => OUTINGS.find((o) => o.id === id)!;

/** Progress of the player: which parts of each outing are done. */
export type Done = Readonly<Record<string, readonly string[]>>;
/** Only parts that exist count. A save from another version, or one edited by hand, can hold other words. */
export const doneParts = (o: Outing, done: Done): Part[] => o.parts.filter((p) => done[o.id]?.includes(p.id));

export function medalFor(o: Outing, value: number): Medal | null {
  return o.need ? MEDALS[o.need.filter((n) => value >= n).length - 1] ?? null : null;
}
/** The stops of both trails, for the map and its search. */
export const TRAIL_PLACES = OUTINGS.slice(0, 2).flatMap((o) => o.parts.map((p) => ({ outing: o.id, id: p.id, name: p.name, x: p.x!, z: p.z!, note: o.name })));

/** What is missing for the next medal, or null with gold and for an outing without medals. */
export function nextFor(o: Outing, value: number): { medal: Medal; more: number } | null {
  const i = o.need?.findIndex((n) => value < n) ?? -1;
  return i < 0 ? null : { medal: MEDALS[i]!, more: Math.ceil(o.need![i]! - value) };
}

/** The next place of a trail that the player has not visited: along the line from the last one, and then from the start again. */
export function nextPlace(o: Outing, done: Done, after?: string): (Part & { x: number; z: number }) | null {
  const from = after === undefined ? 0 : o.parts.findIndex((p) => p.id === after) + 1;
  for (let i = 0; i < o.parts.length; i++) {
    const p = o.parts[(from + i) % o.parts.length]!;
    if (p.x !== undefined && p.z !== undefined && !done[o.id]?.includes(p.id)) return p as Part & { x: number; z: number };
  }
  return null;
}

// ------------------------------------------------------------------ what counts

/** What the rules need to know about the gull and the world. */
export interface Scene {
  x: number;
  z: number;
  /** Height above the ground, metres. */
  above: number;
  sits: boolean;
  /** The number of the moving thing that the gull stands on. */
  carrier: number | null;
  /** Animals and others that the player can see now. */
  sights: readonly { readonly kind: string }[];
}
export interface Find {
  outing: OutingId;
  part: string;
}

/** How near the gull must be to a place, and how low, metres. A board has small letters, and a stop of the line is a whole place. */
export const NEAR = { 'hayling-billy': { flat: 24, high: 30 }, 'ww2-trail': { flat: 14, high: 14 } } as const;
/** Seconds at the place or with the animal in view. */
export const LOOK = 0.3;
/** The two landings of the small ferry, and how near "there" is. */
export const LANDINGS = [[5486, -128], [5784, -93]] as const;
const AT_LANDING = 60;

/** Watches the gull and says when a part of an outing is done. The same place counts again only for a gull that left it, and then only when it sits down. */
export class Watcher {
  private readonly time = new Map<string, number>();
  private readonly here = new Set<string>();
  private boat: number | null = null;
  private from: number | null = null;

  step(dt: number, now: Scene, done: Done): Find[] {
    const found: Find[] = [];
    for (const id of ['hayling-billy', 'ww2-trail'] as const) {
      const { flat, high } = NEAR[id];
      for (const p of outing(id).parts) {
        const key = `${id} ${p.id}`, away = Math.hypot(p.x! - now.x, p.z! - now.z);
        if (away > flat * 2) this.here.delete(key);
        const old = done[id]?.includes(p.id) ?? false;
        if (this.looks(key, dt, away < flat && now.above < high && !this.here.has(key) && (!old || now.sits))) {
          this.here.add(key);
          found.push({ outing: id, part: p.id });
        }
      }
    }
    for (const p of outing('mammal-watch').parts) {
      const wanted = !done['mammal-watch']?.includes(p.id) && now.sights.some((s) => s.kind === p.id);
      if (this.looks(p.id, dt, wanted)) found.push({ outing: 'mammal-watch', part: p.id });
    }
    if (this.crosses(now) && !done['ferry-crossing']?.length) found.push({ outing: 'ferry-crossing', part: 'crossing' });
    return found;
  }

  private looks(key: string, dt: number, yes: boolean): boolean {
    if (!yes) {
      this.time.delete(key);
      return false;
    }
    const time = (this.time.get(key) ?? 0) + dt;
    this.time.set(key, time);
    if (time < LOOK) return false;
    this.time.delete(key);
    return true;
  }

  /** From one landing to the other on the same boat, without a break. */
  private crosses({ carrier, x, z }: Scene): boolean {
    if (carrier !== this.boat) {
      this.boat = carrier;
      this.from = null;
    }
    if (carrier === null) return false;
    const at = LANDINGS.findIndex(([a, b]) => Math.hypot(a - x, b - z) < AT_LANDING);
    if (at < 0) return false;
    const over = this.from !== null && this.from !== at;
    this.from = at;
    return over;
  }
}

/** The gull reaches the tables from here, metres from the middle of the pub. */
const TABLES = 45;
/** The meal that a snatch outside a pub counts for, or null. */
export function mealOfSnatch(label: string, x: number, z: number, hours: number, weekday: number): Find | null {
  if (label !== 'chips' && label !== 'fish and chips') return null;
  const pub = kitchenAt(x, z, TABLES), meal = pub && mealAt(pub, hours, weekday);
  return meal ? { outing: 'pub-chips', part: meal } : null;
}

// ------------------------------------------------------------------ where and when

/** The pub to fly to now: one that serves a meal that is still missing, else any that serves, else the nearest. */
export function pubNow(x: number, z: number, hours: number, weekday: number, done: Done): Kitchen {
  const worth = (k: Kitchen) => {
    const meal = mealAt(k, hours, weekday);
    return meal && !done['pub-chips']?.includes(meal) ? 2 : serves(k, hours, weekday) ? 1 : 0;
  };
  return [...KITCHENS].sort((a, b) => worth(b) - worth(a) || Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]!;
}

export const missingMeals = (weekday: number, done: Done) => MEALS.filter((m) => !done['pub-chips']?.includes(m)).map((meal) => ({ meal, hours: mealHours(meal, weekday) }));

/** Where to look for each animal: the two places of the seals, and the waters where fins were seen. */
export const SEAL_BANKS = { langstone: { x: 6455, z: -1640 }, chichester: { x: 11900, z: -1750 } } as const;
export const WATERS: Record<Waters, { x: number; z: number; name: string }> = {
  langstone: { x: 5680, z: 700, name: 'the mouth of Langstone Harbour' },
  chichester: { x: 12250, z: 600, name: 'the mouth of Chichester Harbour' },
  bay: { x: 8300, z: 1740, name: 'Hayling Bay' },
};
/** Grey seals rest among the others in these months, 0 = January. */
export const greyMonth = (month: number): boolean => month >= 4 && month <= 8;

const HOUR = 3_600_000;
/** The next group of porpoises or dolphins of this day, or the one that is here now. "left" = hours until the day ends. */
export function nextFins(ms: number, left: number, seed: number, wanted: readonly string[]) {
  for (let h = -1; h <= left; h++) {
    const found = visits(ms + h * HOUR, seed).filter((v) => v.to > ms && v.from < ms + left * HOUR && wanted.includes(v.kind === 'porpoise' ? 'harbour porpoise' : 'bottlenose dolphin'));
    if (found.length) return found.sort((a, b) => a.from - b.from)[0]!;
  }
  return null;
}

/** The windsurfers of this day. "now" = somebody is out, "later" = the hour of the next one, "weather" = nobody goes out in this, "none" = no more today. */
export function boardsToday(day: number, month: number, weekday: number, hours: number, seed: number, env: Weather): 'now' | 'weather' | 'none' | { later: number } {
  const list = boardTimes(day, month, weekday, seed).filter((o) => o.to > hours).sort((a, b) => a.from - b.from);
  if (!list.length) return 'none';
  if (list[0]!.from > hours) return { later: list[0]!.from };
  return fair(env, true) ? 'now' : 'weather';
}

/** Which week of its timetable the ferry uses on a day, or -1 without any boat. */
function ferryDay(day: number): number {
  const date = new Date(day * 24 * HOUR);
  return season(FERRY, (date.getUTCMonth() + 1) * 100 + date.getUTCDate(), false, isBankHoliday(date));
}

/** The first day with boats again, when none sails on this day. Null = boats sail today. */
export function boatsAgain(day: number): number | null {
  let next = day;
  while (ferryDay(next) < 0) next++;
  return next === day ? null : next;
}

/** The next boats of this day from Eastney and from the island, local hours. "day" counts from 1970. */
export function nextBoats(day: number, hours: number): { out: number | null; back: number | null } {
  const weekday = new Date(day * 24 * HOUR).getUTCDay(), kind = ferryDay(day);
  if (kind < 0) return { out: null, back: null };
  const start = ((weekday + 6) % 7) * 86400, today = week(FERRY, kind).filter((d) => !d.empty && d.at >= start && d.at < start + 86400);
  const next = (side: 0 | 1) => {
    const found = today.find((d) => d.side === side && d.at - start >= hours * 3600);
    return found ? (found.at - start) / 3600 : null;
  };
  return { out: next(0), back: next(1) };
}
