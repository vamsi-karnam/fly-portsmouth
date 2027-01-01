/**
 * The track of the small seafront railway of Hayling Island, taken from the map data: gauge 0.61 m, from Beachlands over Mengham Road
 * to Eastoke Corner, with a shed there. Map: https://www.openstreetmap.org (ODbL). No drawing here.
 */
import { PLACE, ROAD, type PlaceData, type RoadData } from '../core/city';
import { SMALL_UP } from '../world/build/markings';
import type { Spot } from './line';

/** Rail head above the painted stones, and above the ground. Metres. */
const RAIL = 0.06;
export const RAIL_UP = SMALL_UP + 0.02 + RAIL;
/** Half of the gauge of 2 ft (0.61 m), and half a rail more: https://en.wikipedia.org/wiki/Hayling_Seaside_Railway */
export const HALF_GAUGE = 0.327;
/** The map gives the main line a width of 2.6 m, and this one 1.5 m. */
const SMALL = 2;
/** The three stops, from the west to the east, and the end of the track in the middle of the shed. Game frame. */
const STOPS = [[8532, 1220], [9100, 1241], [9925, 1498]] as const, SHED_END = [9939, 1512] as const;
/** A track this close to a stop is the one where the train stops. */
const BESIDE = 1.4;

export type Height = (x: number, z: number) => number;

/** A way over the tracks. It always begins at the western end. */
export class Way {
  readonly length: number;
  private readonly s: number[] = [0];

  constructor(private readonly xs: readonly number[], private readonly zs: readonly number[], private readonly height: Height) {
    for (let i = 1; i < xs.length; i++) this.s.push(this.s[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!));
    this.length = this.s.at(-1)!;
  }

  /** Point on the rail head at a distance from the western end. Outside of the ends the way goes on straight. */
  at(s: number, out: Spot): Spot {
    let a = 0, b = this.s.length - 2;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.s[m]! <= s) a = m;
      else b = m - 1;
    }
    const t = (s - this.s[a]!) / (this.s[a + 1]! - this.s[a]!);
    out.x = this.xs[a]! + (this.xs[a + 1]! - this.xs[a]!) * t;
    out.z = this.zs[a]! + (this.zs[a + 1]! - this.zs[a]!) * t;
    out.y = this.height(out.x, out.z) + RAIL_UP;
    return out;
  }

  /** Distance from the western end to the point nearest to a place. */
  nearest(x: number, z: number): number {
    let best = Infinity, s = 0;
    for (let i = 0; i + 1 < this.xs.length; i++) {
      const ex = this.xs[i + 1]! - this.xs[i]!, ez = this.zs[i + 1]! - this.zs[i]!;
      const t = Math.min(1, Math.max(0, ((x - this.xs[i]!) * ex + (z - this.zs[i]!) * ez) / (ex * ex + ez * ez)));
      const d = Math.hypot(x - this.xs[i]! - ex * t, z - this.zs[i]! - ez * t);
      if (d < best) [best, s] = [d, this.s[i]! + Math.hypot(ex, ez) * t];
    }
    return s;
  }
}

/** A place where a path or a beach road goes over the track, and half of its width along the track. */
export interface Boards { x: number; z: number; yaw: number; half: number }

export interface SeafrontLine {
  /** From the western end to the end behind the platform in Eastoke, and to the end in the shed. Both are the same as far as the points. */
  line: Way;
  shed: Way;
  /** Where the middle of the train stops on the line, and the points to the shed. At Beachlands all of it stands before the first points. */
  stops: readonly [beachlands: number, mengham: number, eastoke: number];
  points: number;
  /** All pieces of track with their sidings: x, z of the corners. */
  tracks: readonly (readonly number[])[];
  /** Ends without another track. */
  ends: readonly { x: number; z: number; yaw: number }[];
  boards: readonly Boards[];
}

const turned = (dx: number, dz: number): number => Math.atan2(dx, -dz);

/** Finds the line in the road data. Returns null when it is not there. */
export function findLine(roads: RoadData, places: PlaceData, height: Height): SeafrontLine | null {
  const { start, xs, zs } = roads.lines;
  const edges: number[] = [];
  for (let e = 0; e < roads.count; e++) if (roads.cls[e] === ROAD.rail && roads.width[e]! < SMALL) edges.push(e);
  if (!edges.length) return null;
  const stops = STOPS.map(([x, z]) => {
    for (let i = 0; i < places.count; i++) if (places.type[i] === PLACE.station && Math.hypot(places.x[i]! - x, places.z[i]! - z) < 30) return [places.x[i]!, places.z[i]!] as const;
    return [x, z] as const;
  });
  // A passing loop has two ways. The train takes the one with the stop beside it.
  const called = new Set<number>();
  const cost = new Map(edges.map((e) => {
    let length = 0, stop = false;
    for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
      const way = new Way([xs[k]!, xs[k + 1]!], [zs[k]!, zs[k + 1]!], () => 0), q = { x: 0, y: 0, z: 0 };
      length += way.length;
      for (const [x, z] of stops) {
        way.at(way.nearest(x, z), q);
        stop ||= Math.hypot(q.x - x, q.z - z) < BESIDE;
      }
    }
    if (stop) called.add(e);
    return [e, stop ? length * 0.3 : length] as const;
  }));
  const nodes = [...new Set(edges.flatMap((e) => [roads.a[e]!, roads.b[e]!]))];
  const near = (x: number, z: number) => nodes.reduce((p, n) => (Math.hypot(roads.nodeX[n]! - x, roads.nodeZ[n]! - z) < Math.hypot(roads.nodeX[p]! - x, roads.nodeZ[p]! - z) ? n : p));
  const at = (n: number) => edges.filter((e) => roads.a[e] === n || roads.b[e] === n);
  // The western end belongs to the track that has the stop of Beachlands beside it.
  const west = nodes.filter((n) => at(n).length === 1 && called.has(at(n)[0]!)).reduce((p, n) => (roads.nodeX[n]! < roads.nodeX[p]! ? n : p));

  /** The shortest way from the western end to a node. */
  const reach = new Map<number, { cost: number; by: number; from: number }>([[west, { cost: 0, by: -1, from: -1 }]]);
  for (const open = new Set([west]); open.size; ) {
    const n = [...open].reduce((p, q) => (reach.get(q)!.cost < reach.get(p)!.cost ? q : p));
    open.delete(n);
    for (const e of at(n)) {
      const to = roads.a[e] === n ? roads.b[e]! : roads.a[e]!, c = reach.get(n)!.cost + cost.get(e)!;
      if (c >= (reach.get(to)?.cost ?? Infinity)) continue;
      reach.set(to, { cost: c, by: e, from: n });
      open.add(to);
    }
  }
  const wayTo = (end: number): { way: Way; nodes: number[] } => {
    const x: number[] = [], z: number[] = [], passed = [end];
    for (let n = end; n !== west; n = reach.get(n)!.from) {
      const { by, from } = reach.get(n)!, turn = roads.b[by] === n;
      for (let i = 0, many = start[by + 1]! - start[by]!; i < many; i++) {
        const k = turn ? start[by + 1]! - 1 - i : start[by]! + i;
        if (x.length && Math.hypot(x.at(-1)! - xs[k]!, z.at(-1)! - zs[k]!) < 0.05) continue;
        x.push(xs[k]!);
        z.push(zs[k]!);
      }
      passed.push(from);
    }
    return { way: new Way(x.reverse(), z.reverse(), height), nodes: passed.reverse() };
  };
  const line = wayTo(nodes.reduce((p, n) => (roads.nodeX[n]! > roads.nodeX[p]! ? n : p))), shed = wayTo(near(...SHED_END));
  const last = line.nodes.filter((n) => shed.nodes.includes(n)).at(-1)!;

  const ends: { x: number; z: number; yaw: number }[] = [];
  const boards = new Map<number, Boards>();
  for (const n of nodes) {
    const [e] = at(n) as [number];
    const k = roads.a[e] === n ? start[e]! : start[e + 1]! - 1, next = roads.a[e] === n ? k + 1 : k - 1;
    const yaw = turned(xs[k]! - xs[next]!, zs[k]! - zs[next]!);
    if (at(n).length === 1) ends.push({ x: xs[k]!, z: zs[k]!, yaw });
    boards.set(n, { x: xs[k]!, z: zs[k]!, yaw, half: 0 });
  }
  for (let e = 0; e < roads.count; e++) {
    if (roads.cls[e] === ROAD.rail) continue;
    for (const n of [roads.a[e]!, roads.b[e]!]) {
      const b = boards.get(n);
      if (b) b.half = Math.max(b.half, roads.width[e]! / 2 + 0.2);
    }
  }
  return {
    line: line.way, shed: shed.way,
    stops: stops.map(([x, z], i) => line.way.nearest(x, z) - (i ? 0 : 5)) as [number, number, number],
    points: line.way.nearest(roads.nodeX[last]!, roads.nodeZ[last]!),
    tracks: edges.map((e) => Array.from({ length: (start[e + 1]! - start[e]!) * 2 }, (_, i) => (i % 2 ? zs : xs)[start[e]! + (i >> 1)]!)),
    ends, boards: [...boards.values()].filter((b) => b.half > 0),
  };
}
