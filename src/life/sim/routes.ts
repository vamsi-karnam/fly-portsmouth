/**
 * Bus routes of the city: the streets that each one takes, and how often it runs. No rendering here.
 *
 * The streets, the numbers and the minutes between two buses follow the timetables of December 2026 on bustimes.org
 * (services 1, 2, 7, 8 and 21 of Portsmouth) and a notice of the operator for route 3. The way between the points comes
 * from the road network of the game, so it can differ from the real one by a street. The minutes in the evening of 3 and
 * 7 are estimates. The game has no names or signs of companies.
 *
 * Routes 30 and 31 are one round over Hayling Island in both directions. Their streets come from OpenStreetMap (relations
 * 1955488 and 1960102), their times from the same site for January 2027.
 */
import type { Link, Network } from './network';
import { wrapAngle } from './path';

export interface Route {
  readonly number: number;
  /** Shown on the front of the bus, on the way there and on the way back. */
  readonly ends: readonly [string, string];
  /** Minutes between two buses in one direction, by day and in the evening, and all day on a Sunday when that is known. */
  readonly every: readonly [day: number, evening: number, sunday?: number];
  readonly decks: 1 | 2;
  /** Points on the way there, and on the way back. */
  readonly out: readonly P[];
  readonly back: readonly P[];
  /** Links of the whole round, and the place in this list where the way back begins. */
  round: number[];
  turn: number;
  /** Middle of each link of the round. */
  xs: Float32Array;
  zs: Float32Array;
}

const HARD = [110, -155], QUEEN = [570, -420], GUILDHALL = [1200, 90], CITY = [1420, -900], NORTH_END = [2000, -2400], HILSEA = [2400, -4500], COSHAM = [2680, -5470], SOUTHSEA = [1700, 1500];
type P = [number, number];
const NONE = new Float32Array(0);
const route = (number: number, ends: [string, string], every: [day: number, evening: number, sunday?: number], decks: 1 | 2, out: number[][], back: number[][]): Route => ({ number, ends, every, decks, out: out as P[], back: back as P[], round: [], turn: 0, xs: NONE, zs: NONE });
export const ROUTES: readonly Route[] = [
  route(1, ['Eastney', 'City Centre'], [12, 20], 1, [HARD, QUEEN, GUILDHALL, [2650, 40], [3400, 50], [3680, 560], [4300, 790], [3000, 1600], [2380, 1710]], [[3000, 1600], [4300, 790], [3680, 560], [3400, 50], [2650, 40], GUILDHALL]),
  route(2, ['Paulsgrove', 'The Hard'], [15, 20], 1, [HARD, QUEEN, GUILDHALL, [2200, 1000], [2600, 1000], [3680, 560], [2850, -2700], HILSEA, COSHAM, [700, -5950]], [COSHAM, HILSEA, [2850, -2700], [3680, 560], [2600, 1000], [2200, 1000], GUILDHALL]),
  route(3, ['Southsea', 'Fareham'], [10, 20], 2, [[-400, -5760], [1500, -5720], COSHAM, HILSEA, NORTH_END, CITY, GUILDHALL, HARD, SOUTHSEA, [2380, 1710]], [SOUTHSEA, HARD, QUEEN, GUILDHALL, CITY, NORTH_END, HILSEA, COSHAM, [1500, -5720]]),
  route(7, ['Farlington', 'The Hard'], [20, 30], 2, [HARD, QUEEN, CITY, NORTH_END, HILSEA, COSHAM, [4300, -5700]], [COSHAM, HILSEA, NORTH_END, CITY, GUILDHALL]),
  route(8, ['Clanfield', 'The Hard'], [15, 25], 2, [HARD, QUEEN, CITY, [1440, -1500], [1580, -2500], [2100, -3600], HILSEA, COSHAM, [3500, -6500]], [COSHAM, HILSEA, [2100, -3600], [1440, -1500], CITY, GUILDHALL]),
  route(21, ['Anchorage Park', 'The Hard'], [15, 30], 1, [HARD, QUEEN, [1700, -430], [2130, -700], [2750, -790], [2850, -2700], [3200, -3720], [3742, -3502]], [[3200, -3720], [2850, -2700], [2750, -790], [1700, -430]]),
];

/** From the bridge to the sea front by West Town, and back by Mengham. The other bus goes round the other way. */
const BRIDGE = [9093, -4067], STOKE = [9475, -760], MANOR = [8440, 484], BEACHLANDS = [8190, 1002], FRONT = [9247, 1256], SOUTHWOOD = [10111, 1451], SANDY = [11487, 1717], CREEK = [10966, 1720], RAILS = [9875, 933], GABLE = [9217, 151];
const ROUNDABOUT = [8620, -5805], STATION = [7934, 277];
export const HAYLING_ROUTES: readonly Route[] = [
  route(30, ['Hayling Island', 'Havant'], [30, 50, 60], 1, [ROUNDABOUT, BRIDGE, STOKE, MANOR, STATION, BEACHLANDS, FRONT, SOUTHWOOD, SANDY], [CREEK, RAILS, GABLE, STOKE, BRIDGE]),
  route(31, ['Hayling Island', 'Havant'], [30, 55, 60], 1, [ROUNDABOUT, BRIDGE, STOKE, GABLE, RAILS, SOUTHWOOD, SANDY], [CREEK, FRONT, BEACHLANDS, STATION, MANOR, STOKE, BRIDGE]),
];

/** Buses in a minute in one direction. The first ones leave at about 04:30, the last ones are home before midnight. */
export const busRate = (r: Route, hours: number, weekday = 1): number => (hours < 4.5 || hours > 23.7 ? 0 : 1 / ((weekday === 0 && r.every[2]) || r.every[isBusDay(hours) ? 0 : 1]));
export const isBusDay = (hours: number): boolean => hours > 6 && hours < 19;

/** The network in which the streets of a list were found last. */
const done = new WeakMap<readonly Route[], Network>();

/** Finds the streets of all routes, one piece in each step. */
export function* findRoutes(net: Network, routes: readonly Route[] = ROUTES): Generator<void> {
  if (net === done.get(routes)) return;
  done.set(routes, net);
  const { links } = net, xs = new Float32Array(links.length), zs = new Float32Array(links.length);
  for (const l of links) {
    const p = net.piece(l.chain, l.chain.length / 2), at = net.edgePoint(p.edge, p.length / 2);
    xs[l.id] = at.x;
    zs[l.id] = at.z;
    if ((l.id & 1023) === 0) yield;
  }
  /** Compass direction of a link at its start or its end. */
  const heading = (l: Link, end: boolean): number => {
    const { pieces } = l.chain, p = l.along === end ? pieces[pieces.length - 1]! : pieces[0]!, at = net.edgePoint(p.edge, (l.along === end) === p.reversed ? 0 : p.length);
    return Math.atan2(at.tx, -at.tz) + (l.along === p.reversed ? Math.PI : 0);
  };
  const slow = (l: Link) => ((l.length + 12) / l.speed) * (l.major ? 1 : l.chain.single ? 5 : 2.2) * (l.busStops.length ? 0.6 : 1) + 2;
  for (const r of routes) {
    const all = [...r.out, ...r.back, r.out[0]!];
    const round: number[] = [];
    r.turn = 0;
    // The last piece leads back to the first link.
    for (let k = 0; k <= all.length; k++) {
      yield;
      const [x, z] = all[Math.min(k, all.length - 1)]!, cost = new Float64Array(links.length).fill(Infinity), from = new Int32Array(links.length).fill(-1);
      const good = (i: number) => links[i]!.junctionOut >= 0 && !links[i]!.dead && !links[i]!.busOnly;
      const near = (i: number) => (k === all.length ? i === round[0] : links[i]!.cls < 5 && Math.hypot(xs[i]! - x, zs[i]! - z) < 130);
      if (!k) {
        let best = -1, least = Infinity;
        for (let i = 0; i < links.length; i++) {
          const d = Math.hypot(xs[i]! - x, zs[i]! - z);
          if (d < least && good(i) && links[i]!.major) {
            least = d;
            best = i;
          }
        }
        round.push(best);
        continue;
      }
      const start = round[round.length - 1]!, wait: number[][] = [[start]];
      let end = -1;
      cost[start] = 0;
      let work = 0;
      for (let c = 0; c < wait.length && end < 0; c++) {
        for (const i of wait[c] ?? []) {
          if ((++work & 511) === 0) yield;
          if (cost[i]! < c) continue;
          if (i !== start && near(i)) {
            end = i;
            break;
          }
          for (const n of links[i]!.exits) {
            const bend = Math.abs(wrapAngle(heading(n, false) - heading(links[i]!, true))), sum = cost[i]! + slow(n) + (bend > 0.7 ? 6 : 0);
            // No bus turns round on the spot.
            if (!good(n.id) || bend > 2.3 || sum >= cost[n.id]!) continue;
            cost[n.id] = sum;
            from[n.id] = i;
            (wait[Math.floor(sum)] ??= []).push(n.id);
          }
        }
      }
      const piece: number[] = [];
      for (let i = end; i >= 0 && i !== start; i = from[i]!) piece.unshift(i);
      round.push(...piece);
      if (k === r.out.length - 1) r.turn = round.length;
      if (k === all.length) round.pop();
    }
    r.xs = Float32Array.from(round, (i) => xs[i]!);
    r.zs = Float32Array.from(round, (i) => zs[i]!);
    r.round = round;
  }
}
