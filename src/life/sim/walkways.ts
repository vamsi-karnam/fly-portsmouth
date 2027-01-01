/**
 * Where people walk: pavements on both sides of the streets, footways, squares, the promenade and the piers. The graph
 * of the city is the base. Around each junction the pavements join the neighbouring streets without a step on the road,
 * so a person who only turns corners never crosses. Crossing a road is always a separate, careful act.
 *
 * "side" is +1 on the right of an edge and -1 on the left, seen from node a to node b. No rendering here.
 */
import { PLACE, ROAD, ROAD_FLAG, type PlaceData, type RoadData } from '../../core/city';
import { Bends, ROOM, type Site } from './bends';
import type { Place } from './demand';
import type { Crossing, Network } from './network';
import { clamp } from './path';

export const CATEGORIES: readonly Place[] = ['shops', 'evening', 'shore', 'station', 'homes'];
const C = CATEGORIES.length;
/** Distance between the places on an edge where people can appear, metres. */
export const SAMPLE = 20;
const CELL = 80;

/** Pavement width as the world paints it (pavementWidth in src/world/build/markings.ts). */
export const pavement = (cls: number): number => (cls <= ROAD.secondary ? 2.6 : cls === ROAD.tertiary ? 2.2 : 1.9);

/** Everyday footfall of an edge without any special place: shops, evening, shore, station, homes. */
const BASE: Record<number, readonly number[]> = {
  [ROAD.primary]: [0.12, 0.1, 0, 0, 0.4], [ROAD.secondary]: [0.12, 0.1, 0, 0, 0.45], [ROAD.tertiary]: [0.12, 0.1, 0, 0, 0.5],
  [ROAD.residential]: [0, 0, 0, 0, 0.4], [ROAD.livingStreet]: [0, 0, 0, 0, 0.35], [ROAD.service]: [0, 0, 0, 0, 0.05],
  [ROAD.pedestrian]: [2.2, 0.8, 0.1, 0, 0.2], [ROAD.footway]: [0.05, 0.05, 0.05, 0, 0.22], [ROAD.cycleway]: [0, 0, 0.05, 0, 0.18],
  [ROAD.path]: [0, 0, 0.05, 0, 0.1], [ROAD.steps]: [0, 0, 0, 0, 0.1], [ROAD.track]: [0, 0, 0.04, 0, 0.04],
};

/** What a place adds to the streets near it, and how far it reaches. */
const PULL: Record<number, { reach: number; add: readonly number[] }> = {
  [PLACE.shop]: { reach: 34, add: [0.6, 0.04, 0, 0, 0] },
  [PLACE.fastFood]: { reach: 36, add: [0.5, 0.6, 0.05, 0, 0] },
  [PLACE.cafe]: { reach: 36, add: [0.6, 0.2, 0.05, 0, 0] },
  [PLACE.restaurant]: { reach: 36, add: [0.3, 0.7, 0.05, 0, 0] },
  [PLACE.pub]: { reach: 40, add: [0.1, 1.1, 0, 0, 0] },
  [PLACE.iceCream]: { reach: 60, add: [0.2, 0, 1.2, 0, 0] },
  [PLACE.statue]: { reach: 40, add: [0.3, 0, 0.3, 0, 0] },
  [PLACE.viewpoint]: { reach: 50, add: [0, 0, 0.8, 0, 0] },
  [PLACE.attraction]: { reach: 70, add: [0.2, 0.1, 1.4, 0, 0] },
  [PLACE.museum]: { reach: 60, add: [0.3, 0, 0.6, 0, 0] },
  [PLACE.station]: { reach: 120, add: [0.2, 0.2, 0, 2.2, 0] },
  [PLACE.ferryTerminal]: { reach: 120, add: [0.1, 0.2, 0.3, 1.8, 0] },
  [PLACE.busStop]: { reach: 30, add: [0, 0, 0, 0.2, 0.1] },
  [PLACE.busShelter]: { reach: 30, add: [0, 0, 0, 0.3, 0.1] },
  [PLACE.playground]: { reach: 60, add: [0, 0, 0.2, 0, 0.3] },
  [PLACE.beachHut]: { reach: 50, add: [0, 0, 0.12, 0, 0] },
  [PLACE.bandstand]: { reach: 80, add: [0, 0, 1, 0, 0] },
};

export interface Exit {
  /** Edge * 2 + the end where it starts: 0 = node a, 1 = node b. */
  end: number;
  side: 1 | -1;
  /** The person must cross this edge near the junction, to reach the next corner. */
  cross: boolean;
  weight: number;
}

const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024;

export class Walkways {
  readonly roads: RoadData;
  /** Way ends of each node in clockwise order: list[start[n]] ... */
  private readonly start: Uint32Array;
  private readonly ends: Uint32Array;
  /** Compass bearing at each way end, away from the node. */
  private readonly bearing: Float32Array;
  private readonly length: Float32Array;
  /** Crossings on each edge. */
  private readonly crossings = new Map<number, { crossing: Crossing; at: number }[]>();
  /** Footfall of the edges: C numbers each. */
  readonly pull: Float32Array;
  private readonly cells = new Map<number, number[]>();
  readonly sampleEdge: Uint16Array;
  readonly sampleAt: Float32Array;
  readonly sampleX: Float32Array;
  readonly sampleZ: Float32Array;
  readonly samplePull: Float32Array;
  /** How much food there is around a sample, 0 to 1. */
  readonly sampleFood: Float32Array;
  readonly exits: Exit[] = [];
  private site: Site | null = null;
  private bends: Bends | null = null;
  private used = 0;

  constructor(private readonly net: Network, private readonly places: PlaceData, private readonly seaside?: (x: number, z: number) => boolean) {
    const r = (this.roads = net.roads);
    this.length = net.topology.length;
    this.pull = new Float32Array(r.count * C);
    this.bearing = new Float32Array(r.count * 2);
    const nodes = r.nodeX.length;
    this.start = new Uint32Array(nodes + 1);
    this.ends = new Uint32Array(r.count * 2);
    let n = 0;
    for (let e = 0; e < r.count; e++) if (this.usable(e)) n += Math.max(1, Math.round(this.length[e]! / SAMPLE));
    this.sampleEdge = new Uint16Array(n);
    this.sampleAt = new Float32Array(n);
    this.sampleX = new Float32Array(n);
    this.sampleZ = new Float32Array(n);
    this.samplePull = new Float32Array(n * C);
    this.sampleFood = new Float32Array(n);
  }

  usable(e: number): boolean {
    const { cls, flags } = this.roads;
    if (flags[e]! & ROAD_FLAG.tunnel) return false;
    const c = cls[e]!;
    if (c === ROAD.rail || c === ROAD.motorway) return false;
    return c !== ROAD.trunk || (flags[e]! & (ROAD_FLAG.pavementLeft | ROAD_FLAG.pavementRight)) !== 0;
  }

  /** A way without cars: people use its whole width. */
  isFoot(e: number): boolean {
    return this.roads.cls[e]! >= ROAD.pedestrian;
  }

  /** People may cross here at any place, after a good look. */
  isQuiet(e: number): boolean {
    const c = this.roads.cls[e]!;
    return c === ROAD.residential || c === ROAD.service || c === ROAD.livingStreet || (c === ROAD.tertiary && this.roads.flow[e]! < 60 && this.roads.width[e]! < 8);
  }

  hasSide(e: number, side: 1 | -1): boolean {
    if (this.isFoot(e)) return true;
    if (this.roads.flags[e]! & (side > 0 ? ROAD_FLAG.pavementRight : ROAD_FLAG.pavementLeft)) return true;
    const c = this.roads.cls[e]!;
    return c === ROAD.service || c === ROAD.livingStreet || c === ROAD.residential;
  }

  /** Distance from the middle line. "lane" is the personal place on the pavement, 0 at the kerb to 1 at the houses. */
  offset(e: number, side: 1 | -1, lane: number): number {
    const half = this.roads.width[e]! / 2;
    if (this.isFoot(e)) return side * lane * Math.max(0.15, half - 0.45);
    const paved = (this.roads.flags[e]! & (side > 0 ? ROAD_FLAG.pavementRight : ROAD_FLAG.pavementLeft)) !== 0;
    if (!paved) return side * (half - 0.45);
    // A bridge has less room, with a parapet at its side (deckHalf in src/world/build/structures.ts).
    return side * (half + Math.min(pavement(this.roads.cls[e]!) * (0.42 + 0.34 * lane), this.roads.flags[e]! & ROAD_FLAG.bridge ? 1.2 : 9));
  }

  // ---------------------------------------------------------------- walls

  /** From now on nobody plans a way through a wall. Without it all ways are open. */
  use(site: Site): void {
    this.site = site;
    this.bends = new Bends(this, site);
  }

  /** Looks at the ways again now and then, and soon after the world has got new walls. */
  refresh(dt: number): void {
    this.bends?.refresh(dt);
  }

  /** The offset of a lane at one place, or NaN where nobody gets through. */
  offsetAt(e: number, side: 1 | -1, lane: number, at: number): number {
    const way = this.bends?.of(e, side, lane);
    if (!way) return this.offset(e, side, lane);
    const s = clamp(at / (this.length[e]! || 1), 0, 1) * (way.length - 1), k = Math.min(way.length - 2, Math.floor(s));
    return s - k < 0.01 ? way[k]! : way[k]! + (way[k + 1]! - way[k]!) * (s - k);
  }

  /** Where a person stands on a way. NaN where nobody can. */
  spot(e: number, side: 1 | -1, lane: number, at: number): { x: number; z: number } {
    const p = this.point(e, clamp(at, 0, this.length[e]!)), o = this.offsetAt(e, side, lane, at);
    return { x: p.x - p.tz * o, z: p.z + p.tx * o };
  }

  point(e: number, at: number): { x: number; z: number; tx: number; tz: number } {
    return this.net.edgePoint(e, at);
  }

  /** Appends the line of a lane between two distances, past all walls. Returns the distance where it ends: before "to" when nobody gets through. */
  walk(e: number, side: 1 | -1, lane: number, from: number, to: number, out: number[]): number {
    const way = this.bends?.of(e, side, lane);
    if (!way) {
      this.trace(e, this.offset(e, side, lane), from, to, out);
      return to;
    }
    const n = way.length - 1, step = this.length[e]! / n, up = to >= from ? 1 : -1;
    let end = from;
    const add = (at: number): boolean => {
      const p = this.spot(e, side, lane, at);
      if (Number.isNaN(p.x)) return false;
      out.push(p.x, p.z, at);
      end = at;
      return true;
    };
    if (!add(from)) return from;
    for (let k = up > 0 ? Math.ceil(from / step + 0.2) : Math.floor(from / step - 0.2); k >= 0 && k <= n && (to - k * step) * up > 0.3; k += up) if (!add(k * step)) return end;
    add(to);
    return end;
  }

  /** True when a person can walk over the road here, from pavement to pavement. */
  canCross(e: number, side: 1 | -1, lane: number, at: number): boolean {
    if (!this.site) return true;
    const a = this.spot(e, side, lane, at), b = this.spot(e, -side as 1 | -1, lane, at);
    return !Number.isNaN(a.x + b.x) && this.site.walls.clear(a.x, a.z, b.x, b.z, this.site.height(e, at, a.x, a.z), ROOM * 0.8);
  }

  /**
   * The corner from one way to the next one for a person: see corner(). Where a wall stands in the way, the person goes closer
   * to the middle of the junction. Returns false when that does not help.
   */
  turn(from: number, side: 1 | -1, to: number, toSide: 1 | -1, lane: number, out: { x: number; z: number; leave: number; join: number }): boolean {
    const e = from >> 1, w = to >> 1, first = from & 1 ? this.length[e]! : 0, last = to & 1 ? this.length[w]! : 0;
    const a = this.offsetAt(e, side, lane, first), b = this.offsetAt(w, toSide, lane, last);
    if (Number.isNaN(a + b)) return false;
    this.corner(from, from & 1 ? -a : a, to, to & 1 ? -b : b, out);
    const { site } = this;
    if (!site) return true;
    const node = from & 1 ? this.roads.b[e]! : this.roads.a[e]!, nx = this.roads.nodeX[node]!, nz = this.roads.nodeZ[node]!;
    const { x, z } = out;
    const p = this.spot(e, side, lane, Math.abs(first - out.leave)), q = this.spot(w, toSide, lane, Math.abs(last - out.join));
    const y = site.height(e, first, nx, nz);
    // Only people on footways go right through the middle.
    for (const k of this.isFoot(e) && this.isFoot(w) ? [0, 0.3, 0.6, 1] : [0, 0.25, 0.5]) {
      out.x = x + (nx - x) * k;
      out.z = z + (nz - z) * k;
      if (site.walls.clear(p.x, p.z, out.x, out.z, y, ROOM * 0.8) && site.walls.clear(out.x, out.z, q.x, q.z, y, ROOM * 0.8)) return true;
    }
    return false;
  }

  *prepare(): Generator<void> {
    const { roads } = this;
    const { controls } = roads;
    // Way ends around the nodes, in clockwise order.
    const count = new Uint32Array(this.start.length);
    for (let e = 0; e < roads.count; e++) {
      if (!this.usable(e)) continue;
      count[roads.a[e]!]!++;
      count[roads.b[e]!]!++;
      const p = this.net.edgePoint(e, Math.min(4, this.length[e]! / 2)), q = this.net.edgePoint(e, Math.max(this.length[e]! - 4, this.length[e]! / 2));
      const a = roads.a[e]!, b = roads.b[e]!;
      this.bearing[e * 2] = Math.atan2(p.x - roads.nodeX[a]!, -(p.z - roads.nodeZ[a]!));
      this.bearing[e * 2 + 1] = Math.atan2(q.x - roads.nodeX[b]!, -(q.z - roads.nodeZ[b]!));
      if ((e & 511) === 0) yield;
    }
    for (let n = 0, sum = 0; n < this.start.length; n++) {
      this.start[n] = sum;
      sum += count[n]!;
    }
    yield;
    const fill = this.start.slice();
    for (let e = 0; e < roads.count; e++) {
      if (!this.usable(e)) continue;
      this.ends[fill[roads.a[e]!]!++] = e * 2;
      this.ends[fill[roads.b[e]!]!++] = e * 2 + 1;
    }
    yield;
    for (let n = 0; n < this.start.length - 1; n++) {
      if (this.start[n + 1]! - this.start[n]! > 2) this.ends.subarray(this.start[n], this.start[n + 1]).sort((p, q) => this.bearing[p]! - this.bearing[q]!);
      if ((n & 1023) === 0) yield;
    }
    for (let c = 0; c < controls.edge.length; c++) {
      const id = this.net.crossingOf[c]!;
      if (id < 0) continue;
      const edge = controls.edge[c]!;
      let list = this.crossings.get(edge);
      if (!list) this.crossings.set(edge, (list = []));
      if (!list.some((o) => o.crossing.id === id)) list.push({ crossing: this.net.crossings[id]!, at: clamp(controls.at[c]!, 0, this.length[edge]!) });
    }
    yield;
    // Footfall.
    for (let e = 0; e < roads.count; e++) {
      if (!this.usable(e)) continue;
      const sea = roads.flags[e]! & ROAD_FLAG.seafront;
      const n = Math.max(1, Math.round(this.length[e]! / SAMPLE));
      const base = BASE[roads.cls[e]!];
      for (let k = 0; k < n; k++) {
        const i = this.used++;
        const at = ((k + 0.5) * this.length[e]!) / n;
        const p = this.net.edgePoint(e, at);
        this.sampleEdge[i] = e;
        this.sampleAt[i] = at;
        this.sampleX[i] = p.x;
        this.sampleZ[i] = p.z;
        if (base) for (let c = 0; c < C; c++) this.samplePull[i * C + c] = base[c]!;
        if (sea) this.samplePull[i * C + 2]! += this.isFoot(e) ? 4.4 : 1.5;
        else if (this.seaside?.(p.x, p.z)) this.samplePull[i * C + 2]! += this.isFoot(e) ? 3 : roads.cls[e]! <= ROAD.tertiary ? 1 : 0;
        const key = cellOf(p.x, p.z);
        const list = this.cells.get(key);
        if (list) list.push(i);
        else this.cells.set(key, [i]);
      }
      if ((e & 255) === 0) yield;
    }
    for (let p = 0; p < this.places.count; p++) {
      const type = this.places.type[p]!;
      const x = this.places.x[p]!, z = this.places.z[p]!;
      // The stations of the little train at the beach are for a day out and not for the way to work.
      const pull = PULL[type === PLACE.station && this.seaside?.(x, z) ? PLACE.attraction : type];
      if (!pull) continue;
      const food = type === PLACE.fastFood || type === PLACE.iceCream ? 0.6 : type === PLACE.cafe ? 0.25 : type === PLACE.attraction ? 0.2 : 0;
      this.around(x, z, pull.reach, (i, d) => {
        const e = this.sampleEdge[i]!;
        const k = (1 - d / pull.reach) * (roads.cls[e] === ROAD.service ? 0.2 : 1.4);
        for (let c = 0; c < C; c++) this.samplePull[i * C + c]! += pull.add[c]! * k;
        this.sampleFood[i] = Math.min(1, this.sampleFood[i]! + food * k);
      });
      if ((p & 63) === 0) yield;
    }
    const share = new Uint16Array(roads.count);
    for (let i = 0; i < this.used; i++) {
      if ((i & 4095) === 0) yield;
      const e = this.sampleEdge[i]!;
      share[e]!++;
      for (let c = 0; c < C; c++) {
        // A narrow street with fifty shops is busy, but not fifty times as busy.
        const v = this.samplePull[i * C + c]!;
        this.samplePull[i * C + c] = v > 2.4 ? 2.4 + (v - 2.4) * 0.45 : v;
        this.pull[e * C + c]! += this.samplePull[i * C + c]!;
      }
    }
    yield;
    for (let e = 0; e < roads.count; e++) if (share[e]) for (let c = 0; c < C; c++) this.pull[e * C + c]! /= share[e]!;
  }

  /** Calls "visit" for all samples near a point. */
  around(x: number, z: number, radius: number, visit: (sample: number, distance: number) => void): void {
    for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++) {
      for (let cz = Math.floor((z - radius) / CELL); cz <= Math.floor((z + radius) / CELL); cz++) {
        const list = this.cells.get(cellOf(cx * CELL, cz * CELL));
        if (!list) continue;
        for (const i of list) {
          const d = Math.hypot(this.sampleX[i]! - x, this.sampleZ[i]! - z);
          if (d < radius) visit(i, d);
        }
      }
    }
  }

  busy(e: number, levels: ArrayLike<number>): number {
    let sum = 0;
    for (let c = 0; c < C; c++) sum += this.pull[e * C + c]! * levels[c]!;
    return sum;
  }

  /** The nearest crossing on an edge within some metres of its end, or null. */
  crossingNear(end: number, reach: number): { crossing: Crossing; at: number } | null {
    const e = end >> 1;
    const list = this.crossings.get(e);
    if (!list) return null;
    let best: { crossing: Crossing; at: number } | null = null, least = reach;
    for (const o of list) {
      const d = end & 1 ? this.length[e]! - o.at : o.at;
      if (d < least) {
        least = d;
        best = o;
      }
    }
    return best;
  }
  crossingsOn(e: number): readonly { crossing: Crossing; at: number }[] {
    return this.crossings.get(e) ?? NONE;
  }
  lengthOf(e: number): number {
    return this.length[e]!;
  }

  /** Walking distance from the nodes around a point to that point, for somebody who looks for it. */
  distances(x: number, z: number, reach: number): Map<number, number> {
    const found = new Map<number, number>(), { roads } = this;
    const near = this.nearest(x, z, 40);
    if (!near) return found;
    const open: [number, number][] = [[roads.a[near.edge]!, near.at + near.distance], [roads.b[near.edge]!, this.length[near.edge]! - near.at + near.distance]];
    while (open.length) {
      let least = 0;
      for (let i = 1; i < open.length; i++) if (open[i]![1] < open[least]![1]) least = i;
      const [node, d] = open.splice(least, 1)[0]!;
      if (found.has(node)) continue;
      found.set(node, d);
      for (let k = this.start[node]!; k < this.start[node + 1]!; k++) {
        const end = this.ends[k]!, e = end >> 1, far = end & 1 ? roads.a[e]! : roads.b[e]!;
        if (d + this.length[e]! < reach && !found.has(far)) open.push([far, d + this.length[e]!]);
      }
    }
    return found;
  }

  /**
   * Ways on from a node for a person who comes along "from" (the way end at this node) on the given side of the edge.
   * The result is in this.exits.
   */
  waysOn(from: number, side: 1 | -1, levels: ArrayLike<number>): readonly Exit[] {
    const { exits } = this;
    exits.length = 0;
    const e = from >> 1;
    const node = from & 1 ? this.roads.b[e]! : this.roads.a[e]!;
    const s0 = this.start[node]!, n = this.start[node + 1]! - s0;
    let me = 0;
    while (me < n && this.ends[s0 + me] !== from) me++;
    // Side of the edge when one looks away from the node.
    const outward = (from & 1 ? -side : side) as 1 | -1;
    const both = this.isFoot(e);
    for (const turn of [1, -1] as const) {
      if (!both && outward !== turn) continue;
      for (let k = 1; k < n; k++) {
        const end = this.ends[s0 + ((me + turn * k + n * k) % n)]!;
        const way = end >> 1;
        if (way === e) break;
        // The corner is on this side of the way when one looks away from the node.
        const near = -turn as 1 | -1;
        const wayside = (end & 1 ? -near : near) as 1 | -1;
        const ahead = Math.cos(this.bearing[end]! - this.bearing[from]!);
        const straight = 0.35 + (1 - ahead) * 0.8;
        const busy = 0.03 + this.busy(way, levels);
        const foot = this.isFoot(way);
        if (this.hasSide(way, wayside) && !exits.some((x) => x.end === end)) exits.push({ end, side: wayside, cross: false, weight: Math.sqrt(busy) * straight });
        if (foot) continue;
        // To the next corner across this street.
        const cross = this.crossingNear(end, 22);
        if ((cross || this.isQuiet(way)) && this.hasSide(way, -wayside as 1 | -1)) exits.push({ end, side: wayside, cross: true, weight: (cross ? 0.9 : 0.55) * (0.25 + 0.75 * Math.abs(Math.sin(this.bearing[end]! - this.bearing[from]!))) });
        break;
      }
    }
    return exits;
  }

  /**
   * The corner between two way ends of one node for a person at the given offsets (positive = right of the direction
   * away from the node). Writes the point, and the distances along the ways where the person leaves and joins them.
   */
  corner(from: number, offFrom: number, to: number, offTo: number, out: { x: number; z: number; leave: number; join: number }): void {
    const e = from >> 1;
    const node = from & 1 ? this.roads.b[e]! : this.roads.a[e]!;
    const nx = this.roads.nodeX[node]!, nz = this.roads.nodeZ[node]!;
    const a = this.bearing[from]!, b = this.bearing[to]!;
    const ax = Math.sin(a), az = -Math.cos(a), bx = Math.sin(b), bz = -Math.cos(b);
    // Right of a direction (tx, tz) is (-tz, tx).
    const px = nx - az * offFrom, pz = nz + ax * offFrom, qx = nx - bz * offTo, qz = nz + bx * offTo;
    const det = ax * bz - az * bx;
    const dx = qx - px, dz = qz - pz;
    let t = 0, u = 0;
    if (Math.abs(det) > 0.22) {
      t = (dx * bz - dz * bx) / det;
      u = (dx * az - dz * ax) / det;
    }
    const most = Math.min(16, this.length[e]! * 0.48), far = Math.min(16, this.length[to >> 1]! * 0.48);
    out.leave = clamp(t, -14, most);
    out.join = clamp(u, -14, far);
    out.x = (px + ax * out.leave + qx + bx * out.join) / 2;
    out.z = (pz + az * out.leave + qz + bz * out.join) / 2;
    out.leave = Math.max(0, out.leave);
    out.join = Math.max(0, out.join);
  }

  /** Appends the line beside an edge between two distances to "out" as x, z, distance along the edge. */
  trace(e: number, offset: number, from: number, to: number, out: number[]): void {
    const { start, xs, zs } = this.roads.lines;
    const first = start[e]!, last = start[e + 1]! - 1;
    const up = to >= from;
    const point = (at: number) => {
      const p = this.net.edgePoint(e, clamp(at, 0, this.length[e]!));
      out.push(p.x - p.tz * offset, p.z + p.tx * offset, at);
    };
    point(from);
    const mark = out.length;
    let passed = 0;
    const lo = Math.min(from, to) + 0.6, hi = Math.max(from, to) - 0.6;
    for (let k = first + 1; k < last; k++) {
      const ux = xs[k]! - xs[k - 1]!, uz = zs[k]! - zs[k - 1]!;
      const l = Math.hypot(ux, uz) || 1;
      passed += l;
      if (passed <= lo) continue;
      if (passed >= hi) break;
      const vx = xs[k + 1]! - xs[k]!, vz = zs[k + 1]! - zs[k]!;
      const m = Math.hypot(vx, vz) || 1;
      // The corner point of the shifted line.
      let nx = -(uz / l + vz / m), nz = ux / l + vx / m;
      const q = Math.hypot(nx, nz) || 1;
      nx /= q;
      nz /= q;
      const c = Math.max(0.6, (-uz / l) * nx + (ux / l) * nz);
      const item = [xs[k]! + (nx * offset) / c, zs[k]! + (nz * offset) / c, passed];
      if (up) out.push(...item);
      else out.splice(mark, 0, ...item);
    }
    point(to);
  }

  /** The road with cars on which a point lies, or -1. Quiet lanes without a pavement do not count. */
  roadAt(x: number, z: number, margin = 0): number {
    const { cls, width, lines } = this.roads;
    for (let cx = -1; cx <= 1; cx++) {
      for (let cz = -1; cz <= 1; cz++) {
        const list = this.cells.get(cellOf(x + (cx * CELL) / 2, z + (cz * CELL) / 2));
        if (!list || (cx && Math.floor((x + (cx * CELL) / 2) / CELL) === Math.floor(x / CELL)) || (cz && Math.floor((z + (cz * CELL) / 2) / CELL) === Math.floor(z / CELL))) continue;
        for (const i of list) {
          const e = this.sampleEdge[i]!;
          if (cls[e]! > ROAD.residential || (this.sampleX[i]! - x) ** 2 + (this.sampleZ[i]! - z) ** 2 > 22 * 22) continue;
          const half = width[e]! / 2 + margin;
          for (let k = lines.start[e]!; k < lines.start[e + 1]! - 1; k++) {
            const ax = lines.xs[k]!, az = lines.zs[k]!, ex = lines.xs[k + 1]! - ax, ez = lines.zs[k + 1]! - az;
            const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
            if ((ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2 < half * half) return e;
          }
        }
      }
    }
    return -1;
  }

  /** The place on a pavement or footway that is nearest to a point. */
  nearest(x: number, z: number, reach: number): { edge: number; at: number; side: 1 | -1; distance: number } | null {
    let sample = -1, least = Infinity;
    this.around(x, z, reach + SAMPLE, (i, d) => {
      // Shops are on streets, not on the lane behind them.
      const w = d * (this.roads.cls[this.sampleEdge[i]!] === ROAD.service ? 1.7 : 1);
      if (w < least) {
        least = w;
        sample = i;
      }
    });
    if (sample < 0) return null;
    const edge = this.sampleEdge[sample]!;
    let best = { edge, at: this.sampleAt[sample]!, side: 1 as 1 | -1, distance: Infinity };
    const length = this.length[edge]!;
    for (let at = 0; at <= length; at += Math.min(2.5, Math.max(0.5, length / 8))) {
      const p = this.net.edgePoint(edge, at);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best.distance) best = { edge, at, side: -(x - p.x) * p.tz + (z - p.z) * p.tx >= 0 ? 1 : -1, distance: d };
    }
    if (best.distance > reach) return null;
    if (!this.hasSide(edge, best.side)) best.side = -best.side as 1 | -1;
    return best;
  }
}

const NONE: readonly { crossing: Crossing; at: number }[] = [];
