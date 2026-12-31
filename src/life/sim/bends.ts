/**
 * Ways past walls. The map draws a footway as one line and a pavement as a strip of one width, but houses stand on some
 * of them. This finds, for each side of a street, the line that keeps away from all walls, and the places where nobody
 * gets through at all. Most streets are free: they are looked at once and cost nothing after that. No rendering here.
 */
import { ROAD_FLAG } from '../../core/city';
import { clamp } from './path';
import type { Walls } from './walls';
import type { Walkways } from './walkways';

/** What stands on the ground and how high the ground is. */
export interface Site {
  walls: Walls;
  /** Height of the walking surface of an edge. */
  height(edge: number, at: number, x: number, z: number): number;
  /** False over open water. */
  dry(x: number, z: number): boolean;
}

/** Room between the middle of a person and a wall: on a planned way, and at the least. */
export const ROOM = 0.36, TOUCH = 0.24;
/** Distance between the places where a way can bend, and between the lanes that are tried there, metres. */
const STEP = 1.5, LANE = 0.35;
/** Seconds until all is looked at again: a tide, a market or a marquee can change the ways. */
const FRESH = 45;
/** Price of a place where nobody gets through, in metres of a longer way. */
const CUT = 60;
const NOBODY: readonly number[] = [];

export class Bends {
  /** Each side of an edge: 0 = not looked at yet, 1 = no wall in the way, 2 = there is one. */
  private readonly plain: Uint8Array;
  /** Offsets from the middle line at even distances, NaN where nobody gets through. */
  private readonly ways = new Map<number, Float32Array>();
  /** Sides that somebody has asked for since the last look at all, and those that wait for a new look. */
  private readonly used = new Set<number>();
  private again: number[] = [];
  private job: Generator<void> | null = null;
  private seen = -1;
  private age = 0;

  constructor(private readonly on: Walkways, private readonly site: Site) {
    this.plain = new Uint8Array(on.roads.count * 2);
  }

  /** Call it in each step. The new look takes many steps, and the old answers are good until then. */
  refresh(dt: number): void {
    if (this.job?.next().done) this.job = null;
    this.job ??= this.again.length ? this.renew(this.again.pop()!) : null;
    this.age += dt;
    const { built } = this.site.walls;
    if (this.job || this.age < (built === this.seen ? FRESH : 2)) return;
    this.age = 0;
    this.seen = built;
    this.again = [...this.used];
    const kept = this.again.map((i) => this.plain[i]!);
    this.plain.fill(0);
    this.again.forEach((i, k) => (this.plain[i] = kept[k]!));
    for (const key of this.ways.keys()) if (!this.used.has(key >> 2)) this.ways.delete(key);
    this.used.clear();
  }

  private *renew(i: number): Generator<void> {
    const e = i >> 1, side = i & 1 ? 1 : -1;
    this.plain[i] = this.isPlain(e, side) ? 1 : 2;
    for (let part = 0; part < 4; part++) {
      if (!this.ways.has(i * 4 + part)) continue;
      if (this.plain[i] === 1) this.ways.delete(i * 4 + part);
      else this.ways.set(i * 4 + part, yield* this.find(e, side, this.on.offset(e, side, (part + 0.5) / 4)));
    }
  }

  /** The offsets for a lane that has walls in its way, or null when nothing is in the way. */
  of(e: number, side: 1 | -1, lane: number): Float32Array | null {
    const i = e * 2 + (side > 0 ? 1 : 0);
    this.used.add(i);
    if ((this.plain[i] ||= this.isPlain(e, side) ? 1 : 2) === 1) return null;
    const part = clamp(Math.floor(lane * 4), 0, 3), key = i * 4 + part;
    let way = this.ways.get(key);
    if (!way) {
      const work = this.find(e, side, this.on.offset(e, side, (part + 0.5) / 4));
      let r = work.next();
      while (!r.done) r = work.next();
      this.ways.set(key, (way = r.value));
    }
    return way;
  }

  private isPlain(e: number, side: 1 | -1): boolean {
    const { walls, height } = this.site, line: number[] = [];
    const inner = this.on.offset(e, side, 0), outer = this.on.offset(e, side, 1), lines = Math.ceil(Math.abs(outer - inner) / 0.65);
    for (let k = 0; k <= lines; k++) {
      let last = NaN;
      line.length = 0;
      this.on.trace(e, inner + ((outer - inner) * k) / (lines || 1), 0, this.on.lengthOf(e), line);
      for (let q = 3; q < line.length; q += 3) {
        const x = line[q - 3]!, z = line[q - 2]!, dx = line[q]! - x, dz = line[q + 1]! - z, n = Math.ceil(Math.hypot(dx, dz) / 20) || 1;
        for (let j = 0; j < n; j++) {
          const px = x + (dx * j) / n, pz = z + (dz * j) / n, at = line[q - 1]! + ((line[q + 2]! - line[q - 1]!) * j) / n;
          const y = height(e, at, px, pz);
          // Up a step, or past walls: a closer look is needed.
          if (Math.abs(y - last) > 1.5 || !walls.clear(px, pz, px + dx / n, pz + dz / n, y, ROOM)) return false;
          last = y;
        }
      }
    }
    return true;
  }

  /** The cheapest line along an edge: near the wanted offset, without sharp bends, and off the road when there is room. */
  private *find(e: number, side: 1 | -1, wish: number): Generator<void, Float32Array> {
    const { on, site: { walls, height, dry } } = this;
    const { width, flags } = on.roads;
    const length = on.lengthOf(e), n = clamp(Math.ceil(length / STEP), 1, 250), half = width[e]! / 2, foot = on.isFoot(e);
    const lanes = [wish];
    if (!foot) for (let o = half - 0.45; o < half + (flags[e]! & ROAD_FLAG.bridge ? 1.3 : 2.4); o += LANE) lanes.push(o * side);
    else for (let o = 0; o < half + (flags[e]! & ROAD_FLAG.bridge ? 0 : 3); o += LANE) lanes.push(o, -o);
    const m = lanes.length;
    const spots = Array.from({ length: n + 1 }, (_, k) => {
      const at = (length * k) / n, p = on.point(e, at), y = height(e, at, p.x, p.z);
      return { ...p, y, open: walls.gap(p.x - p.tz * wish, y, p.z + p.tx * wish) > 0.9 };
    });
    // For each place and lane: the lane before it, or -1 where a new way must start.
    const from = new Int16Array((n + 1) * m).fill(-1), top = new Int16Array(n + 1).fill(-1);
    let cost = new Float64Array(m).fill(Infinity), next = new Float64Array(m), gaps = new Float32Array(m), before = new Float32Array(m), base = 0;
    for (let k = 0; k <= n; k++) {
      if (k % 12 === 11) yield;
      const p = spots[k]!, q = spots[k - 1];
      let easy = true;
      for (let j = Math.max(0, k - 3); j < Math.min(n + 1, k + 4); j++) easy &&= spots[j]!.open;
      next.fill(Infinity);
      for (let i = 0; i < (easy ? 1 : m); i++) {
        const o = lanes[i]!, x = p.x - p.tz * o, z = p.z + p.tx * o, beyond = Math.abs(o) > half;
        gaps[i] = walls.gap(x, p.y, z);
        if (gaps[i]! < ROOM || (foot && beyond && !dry(x, z))) continue;
        const here = Math.abs(o - wish) + (foot === beyond ? (foot ? 0.4 : 1.6) : 0);
        next[i] = base + here + CUT * Math.sign(k);
        for (let tried = NOBODY; q; ) {
          let best = -1, least = Infinity;
          for (let j = 0; j < m; j++) {
            const c = cost[j]! + Math.abs(lanes[j]! - o) * 1.4;
            if (c < least && !tried.includes(j)) {
              least = c;
              best = j;
            }
          }
          if (best < 0) break;
          const b = lanes[best]!;
          if (Math.min(gaps[i]!, before[best]!) < 0.95 && !walls.clear(q.x - q.tz * b, q.z + q.tx * b, x, z, Math.min(p.y, q.y), ROOM * 0.8)) {
            tried = [...tried, best];
            continue;
          }
          next[i] = least + here;
          from[k * m + i] = best;
          break;
        }
        if (top[k]! < 0 || next[i]! < next[top[k]!]!) top[k] = i;
      }
      if (top[k]! >= 0) base = next[top[k]!]!;
      [cost, next] = [next, cost];
      [gaps, before] = [before, gaps];
    }
    const way = new Float32Array(n + 1).fill(NaN);
    for (let k = n, i = top[n]!; k >= 0; k--) {
      const before = i < 0 ? -1 : from[k * m + i]!;
      // Two ways that do not meet: leave a gap between them.
      if (i >= 0 && (before >= 0 || k === 0 || top[k - 1]! < 0)) way[k] = lanes[i]!;
      i = before >= 0 ? before : k > 0 ? top[k - 1]! : -1;
    }
    return way;
  }
}
