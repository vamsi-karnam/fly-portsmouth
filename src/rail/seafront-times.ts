/**
 * When the small seafront railway runs, and where its train is. Everything follows from the local clock, so two players see the same.
 *
 * The times are those of the printed timetable: https://haylinglightrailway.wixsite.com/ehlr/times-n-fares (read on 1 January 2027).
 * "Wednesdays, Saturdays and Sundays, and daily during Hampshire's school holidays, weather and volunteers permitting."
 */
import { easter } from '../core/holidays';
import type { SeafrontLine } from './seafront-line';

const DAY = 86_400, MINUTE = 60;
const at = (time: number): number => (Math.floor(time / 100) * 60 + (time % 100)) * MINUTE;
/** Departures from Eastoke Corner and from Beachlands. From October to March the last two are left out. */
const LEAVES = [[1000, 1020], [1045, 1105], [1130, 1150], [1215, 1235], [1300, 1320], [1345, 1405], [1430, 1450], [1515, 1530], [1600, 1620], [1645, 1705]] as const;
const WINTER = 8;

// The timetable has no arrivals. The train that leaves Eastoke at 15:15 goes back at 15:30, so a trip takes less than a quarter of an hour.
/** One way with the stop on the way, and the stop itself, seconds. Estimates. */
export const TRIP = 12 * MINUTE, CALL = 40;
/** A soft start and a soft stop, seconds. */
const RAMP = 8;
/** The train comes out of its shed before the first trip, and goes back after the last one. Estimates. */
const OUT = at(940), HOME = 8 * MINUTE;
/** Speed between shed and platform, m/s, and the rest before the train turns back there. */
const SHUNT = 1.5, TURN = 12;
/** Metres from the middle of the train to the points when it turns back: the whole train is behind them. */
const CLEAR = 11;
/** The crew looks at the weather this long before a trip, seconds. After that the trip runs. */
export const LOOK = 75;

/**
 * The days without school in Hampshire. The rule gives exactly the published dates of the school year 2026/27:
 * https://www.hants.gov.uk/educationandlearning/schoolholidays. For other years it is an estimate. Days of a single school are not in it.
 */
export function schoolHoliday(date: Date): boolean {
  const y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate(), day = Date.UTC(y, m - 1, d) / 864e5;
  // Summer, and Christmas to the first Sunday of January or the day before.
  if (m === 8 || (m === 7 && d >= 22) || (m === 12 && d >= 19) || (m === 1 && d <= 3)) return true;
  // From Good Friday to the second Sunday after Easter.
  const e = easter(y) / 864e5;
  if (day >= e - 2 && day <= e + 14) return true;
  // Half terms: Monday to Sunday, in the middle of February, with the last Monday of May, and at the end of October.
  const monday = new Date((day - ((date.getUTCDay() + 6) % 7)) * 864e5), mm = monday.getUTCMonth() + 1, md = monday.getUTCDate();
  return (mm === 2 && md >= 12 && md <= 18) || (mm === 5 && md >= 25) || (mm === 10 && md >= 24 && md <= 30);
}

export function runsOn(date: Date): boolean {
  const m = date.getUTCMonth() + 1, d = date.getUTCDate(), w = date.getUTCDay();
  if (m === 12 && (d === 25 || d === 26)) return false;
  return w === 0 || w === 3 || w === 6 || schoolHoliday(date);
}

/** Departures of a day, seconds after midnight: from Eastoke Corner and from Beachlands. */
export function departures(date: Date): readonly (readonly [eastoke: number, beachlands: number])[] {
  if (!runsOn(date)) return [];
  const m = date.getUTCMonth() + 1;
  return (m >= 4 && m <= 9 ? LEAVES : LEAVES.slice(0, WINTER)).map(([a, b]) => [at(a), at(b)] as const);
}

/** One movement without a stop. */
interface Leg {
  /** On the way to the shed, or on the line. */
  shed: boolean;
  from: number;
  to: number;
  /** Seconds after midnight. */
  start: number;
  end: number;
  /** Number of the round trip in the day. */
  trip: number;
  /** Who is on board: a new number after each end of the line, -1 = nobody. */
  party: number;
}

/** What the train does now. */
export interface TrainState {
  /** False in the shed. */
  out: boolean;
  shed: boolean;
  /** Middle of the train: metres from the western end of its way. */
  s: number;
  /** To the east is positive. m/s and m/s2. */
  v: number;
  a: number;
  party: number;
  /** 0 to 1: how many of the party have taken their seats. */
  seated: number;
  /** Start of the movement now or the last one: for the bell. Seconds of the clock. */
  left: number;
}

/** Does a round trip run? "key" is a number for the day and the trip. Asked only from LOOK seconds before its start on. */
export type Runs = (key: number) => boolean;
export const tripKey = (day: number, trip: number): number => day * 16 + trip;

export class Timetable {
  /** Speed on the line, m/s: it follows from the length of the track and the time of a trip. */
  readonly speed: number;
  private day = NaN;
  private legs: Leg[] = [];

  constructor(private readonly line: Pick<SeafrontLine, 'stops' | 'points' | 'shed'>, private readonly half: number) {
    const [west, , east] = line.stops;
    this.speed = (east - west) / (TRIP - CALL - RAMP * 2);
  }

  /** All movements of a day in their order. */
  private plan(day: number): readonly Leg[] {
    if (day === this.day) return this.legs;
    this.day = day;
    this.legs = [];
    const { stops: [west, middle, east], points, shed } = this.line, trips = departures(new Date(day * DAY * 1000));
    if (!trips.length) return this.legs;
    const add = (onShed: boolean, from: number, to: number, start: number, speed: number, trip: number, party: number): number => {
      const end = start + Math.abs(to - from) / speed + RAMP;
      this.legs.push({ shed: onShed, from, to, start, end, trip, party });
      return end;
    };
    // The end of the train stays a little before the end of the track.
    const home = shed.length - this.half - 0.3, neck = points - CLEAR;
    add(false, neck, east, add(true, home, neck, OUT, SHUNT, 0, -1) + TURN, SHUNT, 0, -1);
    trips.forEach(([there, back], i) => {
      add(false, middle, west, add(false, east, middle, there, this.speed, i, i * 2) + CALL, this.speed, i, i * 2);
      add(false, middle, east, add(false, west, middle, back, this.speed, i, i * 2 + 1) + CALL, this.speed, i, i * 2 + 1);
    });
    const last = this.legs.at(-1)!.end + HOME;
    add(true, neck, home, add(false, east, neck, last, SHUNT, trips.length, -1) + TURN, SHUNT, trips.length, -1);
    return this.legs;
  }

  /** The state at a second of the local clock, see wallClock(). Writes and returns "out". */
  state(clock: number, runs: Runs, out: TrainState): TrainState {
    const day = Math.floor(clock / DAY), t = clock - day * DAY, legs = this.plan(day);
    let now: Leg | null = null, next: Leg | null = null;
    for (const leg of legs) {
      if (leg.start - LOOK > t) break;
      // When the first trip does not run, the train stays in its shed that day. Before the evening it always goes home.
      if (!runs(tripKey(day, 0))) break;
      if (leg.party >= 0 && !runs(tripKey(day, leg.trip))) continue;
      if (leg.start <= t) now = leg;
      else next ??= leg;
    }
    out.out = !!now && !(now.shed && now.to > now.from && t >= now.end);
    out.v = out.a = 0;
    out.party = -1;
    out.seated = 0;
    if (!now) return out;
    out.shed = now.shed;
    out.left = day * DAY + now.start;
    this.move(now, t - now.start, out);
    if (now.party < 0 && !next) return out;
    out.party = now.party;
    out.seated = 1;
    if (t <= now.end || now.to === this.line.stops[1]) return out;
    // At the ends of the line everybody gets off, and later the next party gets on.
    if (next && next.party >= 0 && next.party !== now.party) {
      out.party = next.party;
      out.seated = Math.min(1, (t - next.start + LOOK) / 40);
    } else out.seated = Math.max(0, 1 - (t - now.end - 5) / 30);
    return out;
  }

  private move(leg: Leg, u: number, out: TrainState): void {
    const time = leg.end - leg.start, way = leg.to - leg.from, v = way / (time - RAMP);
    const k = Math.min(1, Math.max(0, u / RAMP)), q = Math.min(1, Math.max(0, (time - u) / RAMP));
    const gone = (x: number) => v * RAMP * (x ** 3 - x ** 4 / 2), rate = (x: number) => x * x * (3 - 2 * x), push = (x: number) => (v / RAMP) * 6 * x * (1 - x);
    if (k < 1) Object.assign(out, { s: leg.from + gone(k), v: v * rate(k), a: push(k) });
    else if (q < 1) Object.assign(out, { s: leg.to - gone(q), v: v * rate(q), a: -push(q) });
    else Object.assign(out, { s: leg.from + v * (u - RAMP / 2), v, a: 0 });
  }
}
