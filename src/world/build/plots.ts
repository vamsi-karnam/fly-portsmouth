/**
 * Garden plots: which piece of ground belongs to which house, and what stands on its edges.
 *
 * No open data has the garden walls of the city, so this is an estimate by rule from the outlines of the houses and the
 * streets. The party lines of each house are followed to the back until they meet a way, a building, another kind of
 * ground or the middle line to the house opposite, and to the front until the pavement. Every plot depends only on what
 * stands around it, never on the order of the work: two squares of the city that share a plot get the same one.
 */
import { BUILDING, BUILDING_FLAG, CHUNK_SIZE, GROUND, ROAD, ROAD_FLAG, type RoadData } from '../../core/city';
import { WALL_COLOURS } from '../../core/palette';
import { hash2 } from '../../core/rng';
import { findFront, isMotor, type Building, type RegionIndex, type StreetIndex } from './city-index';
import { FINISH, finishOf, isHouse, STYLE, styleOf } from './facade';
import type { Area } from './prepare';
import { OCCUPIED } from './occupied';
import { insideRing } from './polygon';
import { fillPolygon } from './raster';
import { deckHalf } from './structures';

export const EDGE = { brick: 0, fence: 1, hedge: 2, low: 3, rail: 4, mesh: 5 } as const;

/** Something that stands on the ground along a line. */
export interface Edge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  kind: number;
  height: number;
  rgb: number;
}

export const COVER = { lawn: 0, slabs: 1, gravel: 2, soil: 3, concrete: 4, tiles: 5, drive: 6, deck: 7 } as const;

/** A shed, a bush or a trampoline: middle, half size, height, heading of the long side. */
export interface Thing {
  x: number;
  z: number;
  kind: number;
  /** Half size along and across the garden. */
  a: number;
  b: number;
  height: number;
  rgb: number;
  /** Turn of the shape, as in SolidBuffer.at(). */
  yaw: number;
}
export const THING = { shed: 0, bush: 1, trampoline: 2, bins: 3, post: 4, container: 5, pallets: 6 } as const;

/**
 * Local frame: u along the front of the house (0 = first corner), v out to the street (0 = front wall). The plot is a
 * four-sided figure: at u0 it reaches from back0 to front0, at u1 from back1 to front1.
 */
export interface Plot {
  x: number;
  z: number;
  /** Along the front, and out to the street. */
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  u0: number;
  u1: number;
  back0: number;
  back1: number;
  front0: number;
  front1: number;
  /** The house in the frame of the plot. */
  w0: number;
  w1: number;
  rear: number;
  /** The end of the rear wing. */
  wing: number;
  seed: number;
  /** Where two plots cover the same ground, the larger number wins. */
  rank: number;
  /** Ground class behind the house. */
  own: number;
  back: number;
  front: number;
  /** Depth of the patio, and the side of the garden path: -1, 1, or 0 without a path. */
  patio: number;
  path: number;
  /** Drive beside or before the house: from, to. Empty when from is not less than to. */
  drive0: number;
  drive1: number;
  /** Place for a car on the drive: x, z, heading. */
  car: [number, number, number] | null;
  edges: Edge[];
  things: Thing[];
}

/** How far a plot can reach out of the square that owns its house. */
const REACH = 48;
/** Metres around a house in which its neighbours count. Less than REACH, so each square finds the same ones. */
const COMPANY = 45;
/** Room between a wall and the edge of the pavement or path. */
const ROOM = 0.14;

/** Pavement beside a road. The ground picture uses the same rule. */
export const pavementWidth = (cls: number): number => (cls <= ROAD.secondary ? 2.6 : cls === ROAD.tertiary ? 2.2 : 1.9);

/** Half width of a way with its pavement. The free space of people and vehicles. */
export function wayHalf(roads: RoadData, e: number): number {
  const cls = roads.cls[e]!, flags = roads.flags[e]!;
  const paved = isMotor(cls) && flags & (ROAD_FLAG.pavementLeft | ROAD_FLAG.pavementRight);
  const half = roads.width[e]! / 2 + (paved ? pavementWidth(cls) : cls === ROAD.rail ? 2.4 : 0.1);
  return flags & (ROAD_FLAG.bridge | ROAD_FLAG.ramp) ? Math.max(half, deckHalf(roads, e) + 0.2) : half;
}

/** Lines and shapes of the square in small cells. Each item is tested once for each question. */
class Cells {
  private readonly head: Int32Array;
  private readonly next: number[] = [];
  private readonly item: number[] = [];
  /** Four numbers for each item: its box. */
  private readonly box: number[] = [];
  private readonly n: number;
  static readonly SIZE = 8;

  constructor(private readonly x0: number, private readonly z0: number, side: number) {
    this.n = Math.ceil(side / Cells.SIZE);
    this.head = new Int32Array(this.n * this.n).fill(-1);
  }

  add(id: number, xa: number, za: number, xb: number, zb: number): void {
    const S = Cells.SIZE, m = this.n - 1;
    this.box.push(xa, za, xb, zb);
    const i0 = Math.max(0, Math.floor((xa - this.x0) / S)), i1 = Math.min(m, Math.floor((xb - this.x0) / S));
    const j0 = Math.max(0, Math.floor((za - this.z0) / S)), j1 = Math.min(m, Math.floor((zb - this.z0) / S));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        this.next.push(this.head[j * this.n + i]!);
        this.head[j * this.n + i] = this.item.length;
        this.item.push(id);
      }
    }
  }

  /** Items whose box touches the box of a segment. "mark" remembers what this question has seen. */
  along(ax: number, az: number, bx: number, bz: number, mark: Int32Array, stamp: number, out: number[]): number {
    const S = Cells.SIZE, m = this.n - 1;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(bz - az)) / S));
    const { head, next, item, box, n } = this;
    const xa = Math.min(ax, bx), xb = Math.max(ax, bx), za = Math.min(az, bz), zb = Math.max(az, bz);
    let count = 0;
    let pi = -9, pj = -9;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const i = Math.floor((ax + (bx - ax) * t - this.x0) / S), j = Math.floor((az + (bz - az) * t - this.z0) / S);
      // A slanting step can cut through the corner of a third cell.
      for (let c = i !== pi && j !== pj && pi > -9 ? 0 : 2; c < 3; c++) {
        const ci = c === 0 ? pi : i, cj = c === 1 ? pj : j;
        if (ci < 0 || cj < 0 || ci > m || cj > m) continue;
        for (let q = head[cj * n + ci]!; q >= 0; q = next[q]!) {
          const id = item[q]!;
          if (mark[id] === stamp) continue;
          mark[id] = stamp;
          if (box[id * 4]! < xb && box[id * 4 + 2]! > xa && box[id * 4 + 1]! < zb && box[id * 4 + 3]! > za) out[count++] = id;
        }
      }
      pi = i;
      pj = j;
    }
    return count;
  }
}

/** Parts of a line, as pairs from 0 to 1. */
type Spans = number[];

/** Part of a segment inside a convex capsule around another segment. Fills hit.from and hit.to. */
function capsule(ax: number, az: number, dx: number, dz: number, px: number, pz: number, qx: number, qz: number, r: number): boolean {
  hit.from = Infinity;
  hit.to = -Infinity;
  const take = (a: number, b: number) => {
    if (a > 1 || b < 0 || a > b) return;
    hit.from = Math.min(hit.from, Math.max(0, a));
    hit.to = Math.max(hit.to, Math.min(1, b));
  };
  const l2 = dx * dx + dz * dz || 1e-9;
  for (let k = 0; k < 2; k++) {
    const ox = ax - (k ? qx : px), oz = az - (k ? qz : pz);
    const b = (ox * dx + oz * dz) / l2, c = (ox * ox + oz * oz - r * r) / l2;
    const d = b * b - c;
    if (d > 0) take(-b - Math.sqrt(d), -b + Math.sqrt(d));
  }
  const ex = qx - px, ez = qz - pz, l = Math.hypot(ex, ez);
  if (l > 1e-3) {
    // Inside the rectangle: two pairs of parallel lines.
    let from = 0, to = 1;
    const ux = ex / l, uz = ez / l;
    const s0 = (ax - px) * ux + (az - pz) * uz, ds = dx * ux + dz * uz;
    const t0 = (az - pz) * ux - (ax - px) * uz, dt = dz * ux - dx * uz;
    if (Math.abs(ds) < 1e-9) {
      if (s0 < 0 || s0 > l) to = -1;
    } else {
      from = Math.max(from, Math.min(-s0 / ds, (l - s0) / ds));
      to = Math.min(to, Math.max(-s0 / ds, (l - s0) / ds));
    }
    if (Math.abs(dt) < 1e-9) {
      if (Math.abs(t0) > r) to = -1;
    } else {
      from = Math.max(from, Math.min((-r - t0) / dt, (r - t0) / dt));
      to = Math.min(to, Math.max((-r - t0) / dt, (r - t0) / dt));
    }
    take(from, to);
  }
  return hit.from < hit.to;
}
const hit = { from: 0, to: 0 };

/** Takes a span out of a list of spans. */
export function cutSpan(spans: Spans, from: number, to: number): Spans {
  const out: Spans = [];
  for (let i = 0; i < spans.length; i += 2) {
    const a = spans[i]!, b = spans[i + 1]!;
    if (to <= a || from >= b) out.push(a, b);
    else {
      if (from > a) out.push(a, from);
      if (to < b) out.push(to, b);
    }
  }
  return out;
}

export interface PlotSources {
  roads: RoadData;
  areas: readonly Area[];
  streets: StreetIndex;
  /** Edges and buildings of this square and of the eight around it. */
  edges: Iterable<number>;
  buildings: readonly Building[];
  indexOf: (b: Building) => RegionIndex | undefined;
}

/** Ground that can be a garden: what the data calls garden, and town ground without another use. */
const isYard = (type: number): boolean => type === GROUND.garden || type === GROUND.urban;

/** The gardens that touch a square of the city. */
export function makePlots(cx: number, cz: number, { roads, areas, streets, edges, buildings, indexOf }: PlotSources): Plot[] {
  const plots: Plot[] = [];
  const list: Building[] = [];
  const wayOf: number[] = [];
  let stamp = 0;
  const found: number[] = [];
  const crossings: number[] = [];
  const occupied = OCCUPIED.map((ring) => ({ ring: ring.map((v) => v / 10), flags: BUILDING_FLAG.landmark as number, type: BUILDING.outline as number, main: null }) as unknown as Building);
  const wingOf = new Map<Building, Building[]>();
  /** The houses with a plot, for the question who is next door. */
  const planned = new Set<Building>();
  const street = new Map<Building, number>();
  const x0 = cx * CHUNK_SIZE - REACH * 2, z0 = cz * CHUNK_SIZE - REACH * 2, side = CHUNK_SIZE + REACH * 4;
  const x1 = x0 + side, z1 = z0 + side;
  // Ground classes, one cell for each metre.
  const grid = { x0, z0, mpp: 1, w: side, h: side };
  const kinds = new Uint8Array(side * side).fill(GROUND.urban);
  for (const a of areas) {
    if (a.x1 < x0 || a.x0 > x1 || a.z1 < z0 || a.z0 > z1) continue;
    fillPolygon(grid, a.rings, 1, (y, xa, xb, cover) => {
      for (let x = xa; x <= xb; x++) if (cover[x]! > 0.5) kinds[y * side + x] = a.type;
    });
  }
  const walls = new Cells(x0, z0, side);
  for (const b of [...buildings, ...occupied]) {
    const p = b.ring;
    // No building is longer than this. Most of the squares around are out of reach.
    if (p[0]! < x0 - 250 || p[0]! > x1 + 250 || p[1]! < z0 - 250 || p[1]! > z1 + 250) continue;
    let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      xa = Math.min(xa, p[i]!); xb = Math.max(xb, p[i]!);
      za = Math.min(za, p[i + 1]!); zb = Math.max(zb, p[i + 1]!);
    }
    if (b.main) wingOf.set(b.main, [...(wingOf.get(b.main) ?? []), b]);
    if (xb < x0 || xa > x1 || zb < z0 || za > z1) continue;
    // A small margin, so a line right beside a wall finds it.
    walls.add(list.length, xa - 0.4, za - 0.4, xb + 0.4, zb + 0.4);
    list.push(b);
  }
  const markB = new Int32Array(list.length);
  const ways = new Cells(x0, z0, side);
  const { start, xs, zs } = roads.lines;
  for (const e of edges) {
    if (roads.flags[e]! & ROAD_FLAG.tunnel) continue;
    const r = wayHalf(roads, e) + ROOM;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const xa = Math.min(xs[k]!, xs[k + 1]!) - r, xb = Math.max(xs[k]!, xs[k + 1]!) + r;
      const za = Math.min(zs[k]!, zs[k + 1]!) - r, zb = Math.max(zs[k]!, zs[k + 1]!) + r;
      if (xb < x0 || xa > x1 || zb < z0 || za > z1) continue;
      ways.add(wayOf.length / 2, xa, za, xb, zb);
      wayOf.push(k, r);
    }
  }
  const markW = new Int32Array(wayOf.length / 2);

  // ---------------------------------------------------------------- questions

  function kindAt(x: number, z: number): number {
    const i = Math.floor(x - grid.x0), j = Math.floor(z - grid.z0);
    return i < 0 || j < 0 || i >= grid.w || j >= grid.h ? GROUND.sea : kinds[j * grid.w + i]!;
  }

  /** Metres from the start to the first way, or Infinity. */
  function toWay(ax: number, az: number, bx: number, bz: number, length: number): number {
    const n = ways.along(ax, az, bx, bz, markW, ++stamp, found);
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const id = found[i]!, k = wayOf[id * 2]!;
      if (capsule(ax, az, bx - ax, bz - az, xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, wayOf[id * 2 + 1]!)) best = Math.min(best, hit.from);
    }
    return best * length;
  }

  const wall: { at: number; b: Building | null } = { at: Infinity, b: null };
  /** Metres from the start to the first wall that is not part of a rear wing or of the house itself. */
  function toWall(ax: number, az: number, bx: number, bz: number, length: number, self: Building, wings: boolean): number {
    wall.at = Infinity;
    wall.b = null;
    const n = walls.along(ax, az, bx, bz, markB, ++stamp, found);
    const dx = bx - ax, dz = bz - az;
    for (let i = 0; i < n; i++) {
      const b = list[found[i]!]!;
      if (b === self || (!wings && b.flags & BUILDING_FLAG.wing)) continue;
      const p = b.ring;
      for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) {
        const px = p[j]!, pz = p[j + 1]!, ex = p[k]! - px, ez = p[k + 1]! - pz;
        const d = dx * ez - dz * ex;
        if (d > -1e-9 && d < 1e-9) continue;
        const t = ((px - ax) * ez - (pz - az) * ex) / d;
        if (t < 0 || t > 1 || t * length >= wall.at) continue;
        const u = ((px - ax) * dz - (pz - az) * dx) / d;
        if (u < 0 || u > 1) continue;
        wall.at = t * length;
        wall.b = b;
      }
    }
    return wall.at;
  }

  /** Metres from the start to ground that cannot be a garden. */
  function toOther(ax: number, az: number, dx: number, dz: number, length: number, own: number): number {
    for (let s = 0.5; s < length; s++) {
      const k = kindAt(ax + dx * s, az + dz * s);
      if (!isYard(k) && k !== own) return s - 0.5;
    }
    return Infinity;
  }

  /** The parts of a line that stand free: outside of ways, of buildings and of plots that win. */
  function freeParts(ax: number, az: number, bx: number, bz: number, { rank, own }: Pick<Plot, 'rank' | 'own'>): Spans {
    let spans: Spans = [0, 1];
    const dx = bx - ax, dz = bz - az;
    let n = ways.along(ax, az, bx, bz, markW, ++stamp, found);
    for (let i = 0; i < n && spans.length; i++) {
      const id = found[i]!, k = wayOf[id * 2]!;
      if (capsule(ax, az, dx, dz, xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, wayOf[id * 2 + 1]! - ROOM * 0.5)) spans = cutSpan(spans, hit.from, hit.to);
    }
    if (!spans.length) return spans;
    // Where the line runs through a building or along its wall. Two lines side by side find both cases.
    const l = Math.hypot(dx, dz) || 1;
    for (let s = 0; s < l; s++) {
      const k = kindAt(ax + (dx * (s + 0.5)) / l, az + (dz * (s + 0.5)) / l);
      if (!isYard(k) && k !== own) spans = cutSpan(spans, s / l, (s + 1) / l);
    }
    const ox = (-dz / l) * 0.16, oz = (dx / l) * 0.16;
    n = walls.along(ax, az, bx, bz, markB, ++stamp, found);
    for (let i = 0; i < n && spans.length; i++) {
      const p = list[found[i]!]!.ring;
      for (const side of SIDES) {
        const sx = ax + ox * side, sz = az + oz * side;
        crossings.length = 0;
        for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) {
          const px = p[j]!, pz = p[j + 1]!, qx = p[k]!, qz = p[k + 1]!;
          const c0 = dx * (pz - sz) - dz * (px - sx), c1 = dx * (qz - sz) - dz * (qx - sx);
          if (c0 > 0 === c1 > 0) continue;
          const f = c0 / (c0 - c1);
          crossings.push(((px + (qx - px) * f - sx) * dx + (pz + (qz - pz) * f - sz) * dz) / (l * l));
        }
        crossings.sort(ascending);
        for (let k = 0; k + 1 < crossings.length; k += 2) if (crossings[k + 1]! > 0 && crossings[k]! < 1) spans = cutSpan(spans, crossings[k]!, crossings[k + 1]!);
      }
    }
    if (!spans.length) return spans;
    n = fields.along(ax, az, bx, bz, markP, ++stamp, found);
    for (let i = 0; i < n && spans.length; i++) {
      const q = plots[found[i]!]!;
      if (q.rank <= rank) continue;
      let from = 0, to = 1;
      const a0 = (ax - q.x) * q.tx + (az - q.z) * q.tz, au = dx * q.tx + dz * q.tz;
      const b0 = (ax - q.x) * q.nx + (az - q.z) * q.nz, bv = dx * q.nx + dz * q.nz;
      const slab = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-6) {
          if (o < lo || o > hi) to = -1;
          return;
        }
        from = Math.max(from, Math.min((lo - o) / d, (hi - o) / d));
        to = Math.min(to, Math.max((lo - o) / d, (hi - o) / d));
      };
      // A little smaller than the plot, so its own edge line stays.
      slab(a0, au, q.u0 + 0.3, q.u1 - 0.3);
      slab(b0, bv, Math.max(q.back0, q.back1) + 0.3, Math.min(q.front0, q.front1) - 0.05);
      if (from < to) spans = cutSpan(spans, from, to);
    }
    return spans;
  }

  // ---------------------------------------------------------------- plots

  function build(x0: number, z0: number): void {
    const near: Building[] = [];
    for (const b of list) {
      const x = b.ring[0]!, z = b.ring[1]!;
      if (x < x0 - REACH || x > x0 + CHUNK_SIZE + REACH || z < z0 - REACH || z > z0 + CHUNK_SIZE + REACH) continue;
      if (hasPlot(b)) near.push(b);
    }
    for (const b of near) planned.add(b);
    const done: { b: Building; p: Plot; sides: Sides }[] = [];
    for (const b of near) {
      const front = frontOf(b);
      if (front < 0) continue;
      const made = plan(b, front);
      if (!made) continue;
      done.push({ b, ...made });
      plots.push(made.p);
    }
    fields = new Cells(grid.x0, grid.z0, grid.w);
    markP = new Int32Array(plots.length);
    for (const [i, p] of plots.entries()) {
      let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
      for (const [u, v] of [[p.u0, p.back0], [p.u1, p.back1], [p.u0, p.front0], [p.u1, p.front1]] as const) {
        const x = p.x + p.tx * u + p.nx * v, z = p.z + p.tz * u + p.nz * v;
        xa = Math.min(xa, x); xb = Math.max(xb, x);
        za = Math.min(za, z); zb = Math.max(zb, z);
      }
      fields.add(i, xa, za, xb, zb);
    }
    for (const { b, p, sides } of done) furnish(b, p, sides);
  }

  function frontOf(b: Building): number {
    // Shared with the facades, so the door and the front garden are always on the same side.
    if (b.front > -2) return b.front;
    const index = indexOf(b);
    return index ? findFront(b, index, streets) : 0;
  }

  /** Fewer than four other houses around it. */
  function isLonely(b: Building): boolean {
    const x = b.ring[0]!, z = b.ring[1]!;
    let others = -1;
    for (const o of list) if (Math.abs(o.ring[0]! - x) < COMPANY && Math.abs(o.ring[1]! - z) < COMPANY && hasPlot(o) && ++others > 3) return false;
    return true;
  }

  function plan(b: Building, front: number): { p: Plot; sides: Sides } | null {
    const r = b.ring, n = r.length / 2;
    const ax = r[front * 2]!, az = r[front * 2 + 1]!, j = (front + 1) % n;
    const ex = r[j * 2]! - ax, ez = r[j * 2 + 1]! - az, l = Math.hypot(ex, ez);
    if (l < 2.4) return null;
    const tx = ex / l, tz = ez / l, nx = -tz, nz = tx;
    let w0 = Infinity, w1 = -Infinity, rear = 0;
    for (let i = 0; i < r.length; i += 2) {
      const u = (r[i]! - ax) * tx + (r[i + 1]! - az) * tz, v = (r[i]! - ax) * nx + (r[i + 1]! - az) * nz;
      w0 = Math.min(w0, u); w1 = Math.max(w1, u);
      rear = Math.min(rear, v);
    }
    if (rear > -2.5) return null;
    let wing = rear;
    for (const w of wingOf.get(b) ?? []) for (let i = 0; i < w.ring.length; i += 2) wing = Math.min(wing, (w.ring[i]! - ax) * nx + (w.ring[i + 1]! - az) * nz);
    wing = Math.max(wing, rear - 9);
    const shop = !isHouse(b.type, b.flags);
    const seed = b.seed * 7919 + b.index;
    const terrace = b.type === BUILDING.terrace || shop;
    const X = (u: number, v: number) => ax + tx * u + nx * v, Z = (u: number, v: number) => az + tz * u + nz * v;
    const own = kindAt(X((w0 + w1) / 2, rear - 1.2), Z((w0 + w1) / 2, rear - 1.2));
    // A single house in the middle of town or in a park stands on ground that belongs to everybody.
    if (own !== GROUND.garden && isLonely(b)) return null;
    // A hut in a railway yard has no garden.
    if (own === GROUND.rail && kindAt(X((w0 + w1) / 2, 1.5), Z((w0 + w1) / 2, 1.5)) === GROUND.rail) return null;

    // Side to side. Houses of one row share the line between them; the house on the right side of it draws it.
    const mid = rear / 2;
    const side = (right: boolean): { at: number; draw: boolean; open: boolean; way: boolean } => {
      const s = right ? 1 : -1, u = right ? w1 : w0, reach = terrace ? 5 : 7;
      const x = X(u - s * 0.3, mid), z = Z(u - s * 0.3, mid), qx = X(u + s * reach, mid), qz = Z(u + s * reach, mid);
      const gap = toWall(x, z, qx, qz, reach + 0.3, b, false) - 0.3;
      const other = wall.b;
      const way = toWay(x, z, qx, qz, reach + 0.3) - 0.3;
      if (way < gap) return { at: u + s * Math.max(0, way), draw: true, open: way > 1.7, way: true };
      if (gap === Infinity) return { at: u + s * (terrace ? 1.3 : 2.7), draw: true, open: !terrace, way: false };
      const same = other !== null && planned.has(other) && faces(other, nx, nz) > 0.9;
      if (gap < 0.45) return { at: u, draw: !same || !right, open: false, way: false };
      if (same) return { at: u + (s * gap) / 2, draw: !right, open: gap > 3.6, way: false };
      return { at: u + s * Math.min(gap * 0.5, 2.7), draw: true, open: gap > 4.4, way: false };
    };
    const left = side(false), right = side(true);
    const u0 = left.at, u1 = right.at;

    // To the back.
    const longest = shop ? 9 : terrace ? 22 : 27;
    const usual = shop ? 7 : terrace ? 12 + hash2(streetOf(b), 3) * 4 : 19;
    let opposite = 0;
    let shy = false;
    const back = (u: number): number => {
      const x = X(u, rear + 0.2), z = Z(u, rear + 0.2), reach = longest * 2;
      const qx = X(u, rear - reach), qz = Z(u, rear - reach);
      let d = toWall(x, z, qx, qz, reach + 0.2, b, false) - 0.2;
      const other = wall.b;
      let deep = Infinity;
      if (other && d > 1) {
        // Two gardens back to back share the ground between the houses. Anything else stands at the end of the garden.
        if (planned.has(other) && faces(other, nx, nz) < -0.75) {
          deep = d / 2;
          if (deep < longest) opposite = 1;
          if (hash2(Math.min(streetOf(b), streetOf(other)), Math.max(streetOf(b), streetOf(other)) + 7) < 0.4 && deep > 6) {
            // An alley between the two rows.
            shy = true;
            deep -= 0.65;
          }
        } else deep = d - 0.1;
      }
      d = Math.min(toWay(x, z, qx, qz, reach + 0.2), toOther(x, z, -nx, -nz, Math.min(reach, deep), own)) - 0.2;
      if (d < deep) opposite = 0;
      deep = Math.min(deep, d);
      return deep > longest ? usual : Math.max(0, deep);
    };
    const inset = 0.25;
    const backs = [back(u0 + inset), back((w0 + w1) / 2), back(u1 - inset)];
    // One ray can slip through a gap or hit a shed. The middle one decides then.
    const settle = (v: number) => (v < 1 && backs[1]! > 3 ? backs[1]! : v > backs[1]! + 5 ? backs[1]! : v);
    const back0 = rear - settle(backs[0]!), back1 = rear - settle(backs[2]!);

    // To the front.
    const deepest = terrace ? 7.5 : 12;
    const ahead = (u: number): number => {
      const x = X(u, -0.2), z = Z(u, -0.2), qx = X(u, 15), qz = Z(u, 15);
      return Math.min(toWay(x, z, qx, qz, 15.2), toWall(x, z, qx, qz, 15.2, b, true) - 1.5, toOther(x, z, nx, nz, 15, own)) - 0.2;
    };
    let front0 = 0, front1 = 0;
    let free = false;
    if (!shop) {
      const f = [ahead(u0 + inset), ahead((w0 + w1) / 2), ahead(u1 - inset)];
      free = f[1]! > deepest;
      const lawn = terrace ? 3.2 : 5.5;
      front0 = free || f[0]! > deepest + 2 ? (free ? lawn : Math.min(f[1]!, f[0]!)) : f[0]!;
      front1 = free || f[2]! > deepest + 2 ? (free ? lawn : Math.min(f[1]!, f[2]!)) : f[2]!;
      front0 = Math.max(0, Math.min(front0, f[0]!, f[1]! + 3));
      front1 = Math.max(0, Math.min(front1, f[2]!, f[1]! + 3));
      if (Math.min(front0, front1) < 0.35) front0 = front1 = 0;
    }

    const h = (k: number) => hash2(seed, k);
    const depth = rear - Math.max(back0, back1);
    if (depth < 1.2 && Math.max(front0, front1) < 0.4) return null;
    const p: Plot = {
      x: ax, z: az, tx, tz, nx, nz, u0, u1, back0, back1, front0, front1, w0, w1, rear, wing, seed,
      rank: (Math.abs(nx * 0.29 + nz * 0.957) > 0.707 ? 1e6 : 0) + (seed % 999983), own, back: COVER.lawn, front: COVER.slabs,
      patio: Math.min(depth * 0.5, 1.4 + h(1) * 1.8), path: h(2) < 0.55 ? (h(3) < 0.5 ? -1 : 1) : 0, drive0: 1, drive1: 0, car: null, edges: [], things: [],
    };
    const k = h(4);
    p.back = shop ? COVER.concrete : depth < 4.5 ? (k < 0.55 ? COVER.slabs : k < 0.75 ? COVER.gravel : COVER.concrete)
      : terrace ? (k < 0.56 ? COVER.lawn : k < 0.75 ? COVER.slabs : k < 0.83 ? COVER.gravel : k < 0.93 ? COVER.concrete : k < 0.97 ? COVER.deck : COVER.soil)
        : k < 0.88 ? COVER.lawn : k < 0.93 ? COVER.slabs : k < 0.97 ? COVER.gravel : COVER.soil;
    const deep = Math.min(front0, front1), q = h(5);
    p.front = deep < 2.6 ? (q < 0.34 ? COVER.tiles : q < 0.68 ? COVER.slabs : q < 0.84 ? COVER.gravel : COVER.concrete)
      : q < 0.5 ? COVER.lawn : q < 0.64 ? COVER.slabs : q < 0.8 ? COVER.gravel : COVER.drive;
    // A drive beside the house, or a paved front that takes a car.
    if (!shop && !free && deep > 4.6) {
      const wide = w1 - w0;
      if (right.open && u1 - w1 > 1.7) [p.drive0, p.drive1] = [u1 - 2.7, u1 - 0.1];
      else if (left.open && w0 - u0 > 1.7) [p.drive0, p.drive1] = [u0 + 0.1, u0 + 2.7];
      else if (h(6) < (terrace ? 0.4 : 0.7)) [p.drive0, p.drive1] = h(7) < 0.5 ? [u0 + 0.1, u0 + Math.min(2.8, wide * 0.55)] : [u1 - Math.min(2.8, wide * 0.55), u1 - 0.1];
    }
    return { p, sides: { left: left.draw, right: right.draw, leftWay: left.way, rightWay: right.way, opposite: opposite > 0 && !shy, free, shop } };
  }

  /** Cosine between the front of a building and a direction. */
  function faces(b: Building, nx: number, nz: number): number {
    const i = frontOf(b);
    if (i < 0) return 0;
    const p = b.ring, j = (i + 1) % (p.length / 2);
    const ex = p[j * 2]! - p[i * 2]!, ez = p[j * 2 + 1]! - p[i * 2 + 1]!;
    return (-ez * nx + ex * nz) / (Math.hypot(ex, ez) || 1);
  }

  /** One number for all houses of a street, so a street has a style. */
  function streetOf(b: Building): number {
    const known = street.get(b);
    if (known !== undefined) return known;
    const i = Math.max(0, frontOf(b)), p = b.ring, j = (i + 1) % (p.length / 2);
    const found = streets.nearest((p[i * 2]! + p[j * 2]!) / 2, (p[i * 2 + 1]! + p[j * 2 + 1]!) / 2, near);
    const name = found ? roads.name[near.edge]! || near.edge + 5000 : 1;
    street.set(b, name);
    return name;
  }

  // ---------------------------------------------------------------- walls, fences, sheds

  function line(p: Plot, u0: number, v0: number, u1: number, v1: number, kind: number, height: number, rgb: number, least = 1.3): void {
    const ax = p.x + p.tx * u0 + p.nx * v0, az = p.z + p.tz * u0 + p.nz * v0;
    const bx = p.x + p.tx * u1 + p.nx * v1, bz = p.z + p.tz * u1 + p.nz * v1;
    const l = Math.hypot(bx - ax, bz - az);
    if (l < least) return;
    const free = freeParts(ax, az, bx, bz, p);
    for (let i = 0; i < free.length; i += 2) {
      let s = free[i]!, t = free[i + 1]!;
      if ((t - s) * l < least) continue;
      if (kind === EDGE.hedge) {
        // A hedge is thick: it ends before the wall that it meets.
        if ((t - s) * l < 2.4) continue;
        s += 0.42 / l;
        t -= 0.42 / l;
      }
      p.edges.push({ ax: ax + (bx - ax) * s, az: az + (bz - az) * s, bx: ax + (bx - ax) * t, bz: az + (bz - az) * t, kind, height, rgb });
    }
  }

  function furnish(b: Building, p: Plot, sides: Sides): void {
    const street = streetOf(b);
    const h = (k: number) => hash2(p.seed, k);
    // Half of the streets have old brick walls between the gardens, the others mostly fences.
    const old = b.type === BUILDING.terrace ? (hash2(street, 11) < 0.5 ? 0.62 : 0.2) : 0.12;
    const brick = finishOf(b.wall) === FINISH.brick ? WALL_COLOURS[b.wall]! : BRICKS[street % BRICKS.length]!;
    const pick = (k: number): [number, number, number] => {
      const r = h(k);
      if (sides.shop || r < old) return [EDGE.brick, 1.55 + h(k + 1) * 0.45, brick];
      if (r > 0.93) return [EDGE.hedge, 1.5 + h(k + 1) * 0.6, HEDGES[Math.floor(h(k + 2) * HEDGES.length)]!];
      return [EDGE.fence, 1.6 + Math.floor(h(k + 1) * 3) * 0.12, FENCES[Math.floor(h(k + 2) * FENCES.length)]!];
    };
    const depth = p.rear - Math.max(p.back0, p.back1);
    if (depth > 2) {
      // At a street corner the garden has a brick wall to the pavement.
      const corner = (way: boolean, k: number): [number, number, number] => (way && h(21) < 0.8 ? [EDGE.brick, 1.85, brick] : pick(k));
      if (sides.left) line(p, p.u0, p.rear, p.u0, p.back0, ...corner(sides.leftWay, 30));
      if (sides.right) line(p, p.u1, p.rear, p.u1, p.back1, ...corner(sides.rightWay, 33));
      // Two gardens back to back have one fence. The direction of the front decides who draws it.
      if (!sides.opposite || p.nx * 0.29 + p.nz * 0.957 > 0) line(p, p.u0, p.back0, p.u1, p.back1, ...pick(36));
      // Beside the house: a wall with a gate in line with the rear wall.
      if (p.w0 - p.u0 > 0.8 && p.drive0 !== p.u0 + 0.1) line(p, p.u0, p.rear + 1, p.w0, p.rear + 1, ...pick(39));
      if (p.u1 - p.w1 > 0.8 && p.drive1 !== p.u1 - 0.1) line(p, p.w1, p.rear + 1, p.u1, p.rear + 1, ...pick(42));
    }
    if (p.w0 - p.u0 > 0.8 && sides.left) line(p, p.u0, -0.6, p.u0, p.rear, ...pick(30));
    if (p.u1 - p.w1 > 0.8 && sides.right) line(p, p.u1, -0.6, p.u1, p.rear, ...pick(33));

    const deep = Math.min(p.front0, p.front1);
    if (deep >= 0.6) {
      // The front yards of a street are of one kind, with some that went their own way.
      const r = h(50) < 0.6 ? hash2(street, 13) : h(51);
      const wide = p.u1 - p.u0;
      let [kind, height, rgb]: [number, number, number] = r < 0.56 ? [EDGE.low, 0.55 + h(52) * 0.35, h(53) < 0.8 ? brick : 0xd8d2c4]
        : r < 0.74 ? [EDGE.hedge, 0.9 + h(52) * 0.4, HEDGES[Math.floor(h(54) * HEDGES.length)]!] : r < 0.84 ? [EDGE.rail, 0.95, brick]
          : r < 0.92 ? [EDGE.fence, 0.9, FENCES[Math.floor(h(54) * FENCES.length)]!] : [-1, 0, 0];
      if (sides.free && h(55) < 0.45) kind = -1;
      if (kind >= 0) {
        const v = (u: number) => p.front0 + ((p.front1 - p.front0) * (u - p.u0)) / wide;
        // The gate is before the door, or the front is open for the car.
        const drive = p.drive0 < p.drive1;
        const door = h(56) < 0.5 ? p.w0 + 0.45 : p.w1 - 1.45;
        const [g0, g1] = drive ? [p.drive0, p.drive1] : [door, door + 1];
        line(p, p.u0, v(p.u0), Math.max(p.u0, g0), v(g0), kind, height, rgb, 0.4);
        line(p, Math.min(p.u1, g1), v(g1), p.u1, v(p.u1), kind, height, rgb, 0.4);
        if (kind === EDGE.low) for (const g of [g0 - 0.17, g1 + 0.17]) if (g > p.u0 + 0.3 && g < p.u1 - 0.3) thing(p, g, v(g), THING.post, 0.16, 0.16, height + 0.14, rgb);
        if (drive && door + 1 < g0) p.path = p.path || 1;
        if (sides.left) line(p, p.u0, 0, p.u0, p.front0, kind, height, rgb, 0.9);
        if (sides.right) line(p, p.u1, 0, p.u1, p.front1, kind, height, rgb, 0.9);
      } else if (!sides.free && sides.left) line(p, p.u0, 0, p.u0, p.front0, EDGE.low, 0.5, brick, 0.9);
      if (deep > 1.1 && h(57) < 0.4) thing(p, h(58) < 0.5 ? p.w0 + 0.55 : p.w1 - 0.55, 0.6, THING.bins, 0.3, 0.3, 1.05, h(59) < 0.6 ? 0x23282b : 0x2d4f38);
    }
    if (p.drive0 < p.drive1) {
      // The car stands before the house, or beside it when the front yard is short.
      const u = (p.drive0 + p.drive1) / 2, beside = u < p.w0 || u > p.w1;
      const v = Math.min(deep - 2.5, beside ? deep - 2.5 : 9);
      const x = p.x + p.tx * u + p.nx * v, z = p.z + p.tz * u + p.nz * v;
      const free = v > (beside ? p.rear : 2.2) ? freeParts(x - p.nx * 2.3, z - p.nz * 2.3, x + p.nx * 2.3, z + p.nz * 2.3, p) : [];
      if (free.length === 2 && free[1]! - free[0]! === 1) p.car = [x, z, Math.atan2(p.nx, -p.nz)];
    }
    if (sides.shop || depth < 3.4) return;
    const side = h(60) < 0.5 ? -1 : 1;
    const inner = Math.max(p.back0, p.back1);
    if (h(61) < 0.5 && depth > 5) {
      const b2 = 0.75 + h(62) * 0.45, a = 0.95 + h(63) * 0.6;
      thing(p, side < 0 ? p.u0 + 0.35 + b2 : p.u1 - 0.35 - b2, inner + 0.4 + a, THING.shed, a, b2, 1.95 + h(64) * 0.3, SHEDS[Math.floor(h(65) * SHEDS.length)]!);
    }
    if (depth > 7 && h(66) < 0.03 && p.u1 - p.u0 > 4) thing(p, (p.u0 + p.u1) / 2 - side * 0.5, p.rear - depth * 0.55, THING.trampoline, 1.3, 1.3, 0.75, 0x2456a0);
    for (let k = 0; k < 2; k++) {
      if (h(70 + k) > (p.back === COVER.lawn || p.back === COVER.soil ? 0.36 : 0.12)) continue;
      const size = 0.4 + h(72 + k) * 0.55;
      const far = p.rear - 2 - (depth - 3) * h(74 + k);
      thing(p, side > 0 ? p.u0 + 0.3 + size : p.u1 - 0.3 - size, far, THING.bush, size, size, size * (1.5 + h(76 + k)), HEDGES[Math.floor(h(78 + k) * HEDGES.length)]!);
    }
  }

  function thing(p: Plot, u: number, v: number, kind: number, a: number, b: number, height: number, rgb: number): void {
    const x = p.x + p.tx * u + p.nx * v, z = p.z + p.tz * u + p.nz * v;
    const r = Math.hypot(a, b);
    // Free when no line through its middle meets anything.
    for (const [dx, dz] of [[r, 0], [0, r]] as const) {
      const free = freeParts(x - dx, z - dz, x + dx, z + dz, p);
      if (free.length !== 2 || free[0]! > 0 || free[1]! < 1) return;
    }
    p.things.push({ x, z, kind, a, b, height, rgb, yaw: Math.atan2(p.tz, p.tx) });
  }

  // ---------------------------------------------------------------- yards

  /** Fences around works yards, playgrounds and small courts, and what stands beside the walls of works. Not a garden: nothing is painted. */
  function grounds(): void {
    const p: Plot = {
      x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, u0: 0, u1: 0, back0: 0, back1: 0, front0: 0, front1: 0, w0: 0, w1: 0, rear: 0, wing: 0, seed: 0,
      rank: 0, own: GROUND.yard, back: COVER.concrete, front: COVER.concrete, patio: 0, path: 0, drive0: 1, drive1: 0, car: null, edges: [], things: [],
    };
    const inner = (x: number, z: number, room: number) => x > x0 + room && z > z0 + room && x < x1 - room && z < z1 - room;
    for (const a of areas) {
      if (a.x1 < x0 || a.x0 > x1 || a.z1 < z0 || a.z0 > z1) continue;
      const r = a.rings[0]!, size = ringSize(r), play = a.type === GROUND.playground;
      if (!(play || (a.type === GROUND.pitch && size < 1500) || (a.type === GROUND.yard && size < 90_000))) continue;
      p.own = a.type;
      let gate = play;
      for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) {
        const ex = r[k]! - r[j]!, ez = r[k + 1]! - r[j + 1]!, l = Math.hypot(ex, ez);
        if (l < 1) continue;
        // Half a metre inside, so the fence stands on its own ground.
        let nx = (-ez / l) * 0.5, nz = (ex / l) * 0.5;
        if (!insideRing(r, r[j]! + ex / 2 + nx, r[j + 1]! + ez / 2 + nz)) nx = -nx, nz = -nz;
        const parts = Math.ceil(l / 24);
        for (let s = 0; s < parts; s++) {
          const ax = r[j]! + (ex * s) / parts + nx, az = r[j + 1]! + (ez * s) / parts + nz, bx = ax + ex / parts, bz = az + ez / parts;
          if (!inner((ax + bx) / 2, (az + bz) / 2, REACH)) continue;
          const open = gate && l / parts > 4 ? 1.4 / (l / parts) : 0;
          if (open) gate = false;
          line(p, ax + (bx - ax) * open, az + (bz - az) * open, bx, bz, EDGE.mesh, play ? 1 : a.type === GROUND.pitch ? 2.8 : 2.2, play ? 0x2c5a48 : 0x59645c);
        }
      }
    }
    p.own = GROUND.yard;
    for (const b of list) {
      if ((b.type !== BUILDING.industrial && b.type !== BUILDING.warehouse) || b.area < 250) continue;
      const r = b.ring, h = (k: number) => hash2(b.seed * 7919 + b.index, k);
      for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) {
        const ex = r[k]! - r[j]!, ez = r[k + 1]! - r[j + 1]!, l = Math.hypot(ex, ez);
        if (l < 13 || h(k) < 0.45) continue;
        const u = h(k + 100) < 0.5 ? 0.3 : 0.7, q = h(k + 200);
        const box = q < 0.4, skip = q > 0.8;
        const [half, deep] = box ? [3.03, 1.22] : skip ? [1.75, 0.85] : [1.25, 0.6];
        let nx = -ez / l, nz = ex / l;
        if (insideRing(r, r[j]! + ex * u + nx * 0.5, r[j + 1]! + ez * u + nz * 0.5)) nx = -nx, nz = -nz;
        const out = deep + 0.6, x = r[j]! + ex * u + nx * out, z = r[j + 1]! + ez * u + nz * out;
        if (!inner(x, z, REACH) || kindAt(x, z) === GROUND.garden) continue;
        // Free along its middle and along its outer side.
        const dx = (ex / l) * half, dz = (ez / l) * half;
        if ([0, deep].some((o) => freeParts(x + nx * o - dx, z + nz * o - dz, x + nx * o + dx, z + nz * o + dz, p).join() !== '0,1')) continue;
        p.things.push({
          x, z, kind: box || skip ? THING.container : THING.pallets, a: half, b: deep, height: box ? 2.59 : skip ? 1.3 : 0.6 + h(k + 300) * 1.1,
          rgb: box ? BOXES[Math.floor(h(k + 400) * BOXES.length)]! : skip ? 0xc79a2b : 0x9b7f5a, yaw: Math.atan2(nz, nx),
        });
      }
    }
    if (p.edges.length || p.things.length) plots.push(p);
  }

  let fields: Cells;
  let markP: Int32Array;
  build(cx * CHUNK_SIZE, cz * CHUNK_SIZE);
  grounds();
  return plots;
}

function ringSize(r: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return Math.abs(sum / 2);
}

interface Sides {
  left: boolean;
  right: boolean;
  leftWay: boolean;
  rightWay: boolean;
  opposite: boolean;
  free: boolean;
  shop: boolean;
}

const SIDES = [-1, 1] as const;
const ascending = (a: number, b: number) => a - b;
const near = { distance: 0, dx: 0, dz: 0, edge: -1 };

const BRICKS = [0x8f5140, 0x9a5b45, 0x7d4a3c, 0xa87a5c, 0x8a5a48] as const;
const FENCES = [0x8b6b4a, 0x7c7468, 0x6d5039, 0x9b7a55, 0x5f5a50, 0x57684f, 0x84705a] as const;
const HEDGES = [0x3f5a2c, 0x4a6632, 0x35502b, 0x566b34] as const;
const BOXES = [0x7d3a2c, 0x2f5674, 0x3f6650, 0x8a8f90, 0x9a5b2a] as const;
const SHEDS = [0x86694b, 0x6f5a45, 0x9a8264, 0x5d6f5a, 0x7d7a72, 0x6b7f8c] as const;

/** Houses, and small shops with a yard behind them. */
export function hasPlot(b: Building): boolean {
  if (b.flags & (BUILDING_FLAG.wing | BUILDING_FLAG.outline | BUILDING_FLAG.landmark)) return false;
  if (isHouse(b.type)) return b.area > 18 && b.area < 420;
  return b.area > 30 && b.area < 320 && (b.type === BUILDING.pub || styleOf(b.type, b.flags, b.eaves, b.area) === STYLE.shop);
}
