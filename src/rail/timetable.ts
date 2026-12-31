/**
 * Which trains run now, and where. Everything is a pure function of the clock, so a jump in time or the time lapse is
 * always right. The data is in tables/trains.ts. No drawing here.
 *
 * Exact: the trains, their calls and the minutes. Between two calls a train speeds up, runs at the speed that fits the
 * minutes, and brakes; so the running speed is worked out, not measured.
 */
import { CROSSING } from '../world/build/railway';
import { DAYS, RUNS } from './tables/trains';
import { lines, unpack, type Route } from './line';

const DAY = 86_400, TEN = 10;
/** Speeding up and braking, m/s2. The same numbers are in tools/rail/timetable.py. */
const ACCELERATE = 0.6, BRAKE = 0.65, K = 1 / (2 * ACCELERATE) + 1 / (2 * BRAKE);
/** Space between the train and the buffers, metres. */
const BUFFER = 4;

export type StationId = 'h' | 's' | 'f' | 'l' | 'c' | 'p';
/** Middle of the platforms: Harbour, Portsmouth & Southsea, Fratton, Hilsea, Cosham, Portchester. The same as in the tool. */
export const STATIONS: Readonly<Record<StationId, readonly [number, number]>> = {
  h: [-94, -62], s: [1180, -244], f: [2412, -72], l: [3368, -3560], c: [2822, -5107], p: [-1307, -5847],
};
/** Havant and Fareham lie outside the map: metres from the edge of the map to the station, in a straight line. */
const BEYOND = { E: [8780.9, -6593.4], W: [-6027.3, -6254.7] } as const;

/** 0 long cars with end doors, 1 and 2 suburban electric units, 3 diesel. */
export type UnitKind = 0 | 1 | 2 | 3;
/** Length of a car in the timetable, metres, and cars in one unit. */
export const CAR_LENGTH = [23, 20, 20, 23] as const, UNIT_CARS = [5, 4, 4, 3] as const;

export interface Run {
  route: Route;
  unit: UnitKind;
  cars: number;
  length: number;
  /** An empty train: it carries nobody, and its doors stay closed. */
  empty: boolean;
  calls: readonly string[];
  /** Position of the front at each call, metres along the route. */
  front: readonly number[];
  /** Seconds from the start to the arrival and to the departure at each call. */
  arrive: readonly number[];
  depart: readonly number[];
}

export interface Train {
  /** The same for the whole life of the train: date and number. */
  id: number;
  run: Run;
  /** Seconds of the clock of its day. */
  start: number;
  before: number;
  /** False when no other train goes on from its last place: then it fades out there. */
  handed: boolean;
}

/** What a train does at a moment. */
export interface State {
  front: number;
  v: number;
  a: number;
  /** Number of the call where it stands, or -1. */
  call: number;
  /** 0 closed to 1 open. */
  doors: number;
  /** 0 to 1: a train without a train before or after it at a terminal platform comes and goes softly. */
  there: number;
}

export type Service = 'wk' | 'sa' | 'su' | 'late' | 'none';
/** The first train of the "late" service, seconds of the day. */
const FIRST = 6.33 * 3600;

/**
 * Service of a date. Published: Saturday trains from 29 to 31 December, and the usual trains on 1 January from about 06:20.
 * Assumed: no trains on 25 and 26 December, the Saturday service on 28 December, Sunday trains on other bank holidays.
 */
export function serviceOf(date: Date): Service {
  const [y, m, d, w] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCDay()];
  if (m === 12 && (d === 25 || d === 26)) return 'none';
  if (w === 0) return 'su';
  if (m === 1 && d === 1) return w === 6 ? 'sa' : 'late';
  if (m === 12 && d >= 27) return 'sa';
  if (w === 6) return 'sa';
  // First and last Monday in May; last Monday in August.
  if (w === 1 && ((m === 5 && (d <= 7 || d >= 25)) || (m === 8 && d >= 25))) return 'su';
  // Good Friday and Easter Monday.
  const e = easter(y), day = Date.UTC(y, m - 1, d);
  if (day === e - 2 * 864e5 || day === e + 864e5) return 'su';
  return 'wk';
}

function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

let runs: Run[] | null = null;
type Row = { run: number; start: number; before: number; handed: boolean };
const tables = new Map<Service, Row[]>([['none', []]]);

/** Unpacks the tables in small steps, for the trains of one day and the day before. */
export function* unpackInSteps(clock: number): Generator<void> {
  yield* runsInSteps();
  for (const day of [0, 1]) {
    yield;
    table(serviceOf(new Date((Math.floor(clock / DAY) - day) * DAY * 1000)));
  }
}

function allRuns(): Run[] {
  if (!runs) for (const _ of runsInSteps());
  return runs!;
}

function* runsInSteps(): Generator<void> {
  if (runs) return;
  const { routes } = lines();
  const places = new Map<string, number>();
  const place = (route: Route, call: string): number => {
    const key = route.name + call;
    let s = places.get(key);
    if (s === undefined) {
      if (call === 'E' || call === 'W') {
        const [x, z] = BEYOND[call], a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
        route.at(0, a);
        route.at(route.length, b);
        const da = Math.hypot(a.x - x, a.z - z), db = Math.hypot(b.x - x, b.z - z);
        s = da < db ? -da : route.length + db;
      } else s = route.nearest(...STATIONS[call as StationId]);
      places.set(key, s);
    }
    return s;
  };
  const list: Run[] = [];
  for (const text of RUNS.split('|')) {
    if (list.length % 4 === 3) yield;
    const [line, stock, times] = text.split(' ') as [string, string, string];
    const name = /^(?:[HL]\d[EW]|[EW][HL]\d|EW|WE)/.exec(line)![0], calls = [...line.slice(name.length)];
    const route = routes.get(name)!, unit = Number(stock[0]) as UnitKind, cars = parseInt(stock[1]!, 36);
    const length = cars * CAR_LENGTH[unit];
    const front = calls.map((c) => place(route, c) + length / 2), last = calls.length - 1;
    if (calls[0] === 'h' || calls[0] === 's') front[0] = length + BUFFER;
    if (calls[last] === 'h' || calls[last] === 's') front[last] = route.length - BUFFER;
    // At Cosham the train stops clear of the level crossing beside the platforms.
    const k = calls.indexOf('c');
    if (k >= 0) {
      const x = route.nearest(...CROSSING);
      front[k] = x > front[k]! - length / 2 ? Math.min(front[k]!, x - 12) : Math.max(front[k]!, x + 10 + length);
    }
    const arrive = [0], depart = [0];
    unpack(times).forEach((n, i) => {
      if (i % 2) depart.push(arrive[arrive.length - 1]! + n * TEN);
      else arrive.push(depart[depart.length - 1]! + n * TEN);
    });
    depart.push(arrive[last]!);
    list.push({ route, unit, cars, length, empty: stock[2] === 'e', calls, front, arrive, depart });
  }
  runs = list;
}

function table(service: Service): readonly Row[] {
  let t = tables.get(service);
  if (!t) {
    const n = unpack(DAYS[service === 'late' ? 'wk' : (service as 'wk')]);
    t = [];
    for (let i = 0, start = 0; i < n.length; i += 3) {
      start += n[i + 1]! * TEN;
      if (service !== 'late' || start >= FIRST) t.push({ run: n[i]!, start, before: n[i + 2]! * TEN, handed: false });
    }
    // The end of one train is the start of the next: the same platform and the same second.
    const all = allRuns(), place = (r: Run, last: boolean) => (last ? r.route.name.slice(1) : r.route.name.slice(0, 2));
    const end = (q: Row): string => `${place(all[q.run]!, true)} ${q.start + all[q.run]!.arrive[all[q.run]!.arrive.length - 1]!}`;
    if (service === 'late') {
      // Some trains come out of one that does not run: they begin on their own.
      const ends = new Set(t.map(end));
      for (const q of t) if (!ends.has(`${place(all[q.run]!, false)} ${q.start - q.before}`)) q.before = 0;
    }
    const from = new Set(t.filter((q) => q.before > 0).map((q) => `${place(all[q.run]!, false)} ${q.start - q.before}`));
    for (const q of t) q.handed = from.has(end(q));
    tables.set(service, t);
  }
  return t;
}

/** All trains of one day, days since 1970 on the local clock. */
export function trainsOf(day: number): Train[] {
  const all = allRuns();
  return table(serviceOf(new Date(day * DAY * 1000))).map((t, i) => ({ id: day * 1000 + i, run: all[t.run]!, start: t.start, before: t.before, handed: t.handed }));
}

/** Trains that exist at a moment of the local clock (seconds since 1970, see wallClock). Trains after midnight belong to the day before. */
export function* trainsAt(clock: number): Generator<Train> {
  const all = allRuns(), today = Math.floor(clock / DAY);
  for (const day of [today - 1, today]) {
    const t = clock - day * DAY;
    if (t > 27 * 3600) continue;
    const list = table(serviceOf(new Date(day * DAY * 1000)));
    for (let i = 0; i < list.length; i++) {
      const { run, start, before, handed } = list[i]!;
      if (t < start - before) {
        // The list follows the departures. No train stands longer than two hours.
        if (start - t > 7200) break;
        continue;
      }
      const r = all[run]!;
      if (t < start + r.arrive[r.arrive.length - 1]!) yield { id: day * 1000 + i, run: r, start, before, handed };
    }
  }
}

/** Speed between the two ramps, for d metres in t seconds. */
export const cruise = (d: number, t: number): number => (t - Math.sqrt(Math.max(0, t * t - 4 * K * d))) / (2 * K);

/** Where the front of a train is at a moment, and what it does. */
export function stateOf(train: Train, clock: number, out: State): State {
  const { run } = train;
  const t = clock - Math.floor(train.id / 1000) * DAY - train.start;
  const { arrive, depart, front } = run, last = arrive.length - 1;
  out.v = out.a = 0;
  out.doors = 0;
  out.call = -1;
  const end = arrive[last]!, edge = (call: string) => call === 'E' || call === 'W';
  out.there = Math.max(0, Math.min(1, train.before || edge(run.calls[0]!) ? 1 : t / 3, train.handed || edge(run.calls[last]!) ? 1 : (end - t) / 3));
  const stand = (call: number, from: number, to: number): State => {
    out.front = front[call]!;
    out.call = call;
    // Doors open five seconds after the stop and close twelve seconds before the start.
    if (!run.empty) out.doors = Math.max(0, Math.min(1, (t - from - 5) / 2, (to - 10 - t) / 2));
    return out;
  };
  if (t < 0) return stand(0, -train.before, 0);
  for (let i = 1; i <= last; i++) {
    if (t < arrive[i]!) {
      const now = t - depart[i - 1]!, whole = arrive[i]! - depart[i - 1]!, d = front[i]! - front[i - 1]!, v = cruise(d, whole);
      const up = v / ACCELERATE, down = v / BRAKE;
      let s: number;
      if (now < up) {
        s = (ACCELERATE * now * now) / 2;
        out.v = ACCELERATE * now;
        out.a = ACCELERATE;
      } else if (now > whole - down) {
        const left = whole - now;
        s = d - (BRAKE * left * left) / 2;
        out.v = BRAKE * left;
        out.a = -BRAKE;
      } else {
        s = (v * up) / 2 + v * (now - up);
        out.v = v;
      }
      out.front = front[i - 1]! + s;
      return out;
    }
    if (t < depart[i]!) return stand(i, arrive[i]!, depart[i]!);
  }
  return stand(last, arrive[last]!, Infinity);
}
