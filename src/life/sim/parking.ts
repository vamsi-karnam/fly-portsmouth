/**
 * Parked cars: rows along the residential streets and in the car parks. A stable random value decides about each
 * space, so the same car stands at the same place after a flight around the city. No rendering here.
 */
import { GROUND, ROAD, ROAD_FLAG, type GroundData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { tightBox } from '../../world/build/markings';
import { KINDS, PAINTS, type VehicleKind } from './kinds';
import { PARK, type Chain, type Ground, type Network } from './network';
import { ALONE, type Part } from './part';

export interface Parked {
  readonly id: number;
  readonly kind: VehicleKind;
  readonly paint: number;
  readonly seed: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

const CELL = 120;
/** Half a car on each side. */
const LINE = [[-2.6, 0], [2.6, 0], [0, -2.6], [0, 2.6]] as const;
const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

/** Buses that wait at The Hard Interchange, in some of its ten bays (OpenStreetMap), with the front to the hall. */
const HARD = { x: 62, z: -158, radius: 30 };
const BAYS = [[49.8, -168.8], [55.3, -159.4], [58.4, -155.1], [65, -145.8], [69.2, -141.3]] as const;
const BAY_YAW = Math.atan2(-33.8, 8);

/** A row of cars that appears and disappears together. */
export interface Row {
  /** The streets that it belongs to. */
  readonly of: Parking;
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  cars: Parked[] | null;
  readonly chain: Chain | null;
  readonly ring: Float32Array | null;
  readonly holes: Float32Array[];
  /** Places on the drives of houses: x, z and heading of each. */
  readonly drives?: readonly number[];
}

/** A square of the city, with the drives beside its houses once its gardens are there. See src/world/build/plots.ts. */
export interface Yards {
  readonly detail: { readonly drives: Float32Array } | null;
}

export class Parking {
  yards: readonly Yards[] = [];
  private readonly yardRows = new WeakMap<Float32Array, Row[]>();
  private known = 0;

  private readonly cells = new Map<number, Row[]>();
  private readonly joints: Uint8Array;
  /** Squares of 4 m with a railway, a bridge or a ramp. Nobody parks on, below or against them. */
  private readonly closed = new Set<number>();
  private ids = 1_000_000;
  ready = false;

  constructor(private readonly net: Network, private readonly ground: Ground, private readonly part: Part = ALONE) {
    this.ids += part.first;
    this.joints = new Uint8Array(net.roads.nodeX.length);
  }

  *prepare(areas: GroundData): Generator<void> {
    const { roads, chains } = this.net;
    // Nodes with a driveway or an alley: keep them free.
    for (let e = 0; e < roads.count; e++) {
      this.joints[roads.a[e]!]!++;
      this.joints[roads.b[e]!]!++;
    }
    yield;
    const at = roads.lines;
    let done = 0;
    for (let e = 0; e < roads.count; e++) {
      if (roads.flags[e]! & ROAD_FLAG.tunnel || !(roads.cls[e] === ROAD.rail || roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp))) continue;
      if ((++done & 31) === 0) yield;
      const room = roads.width[e]! / 2 + 3;
      for (let k = at.start[e]!; k < at.start[e + 1]! - 1; k++) {
        const dx = at.xs[k + 1]! - at.xs[k]!, dz = at.zs[k + 1]! - at.zs[k]!, l = Math.hypot(dx, dz) || 1;
        for (let s = -2; s < l + 5; s += 3) {
          for (let o = -room; o <= room; o += 2) this.closed.add(squareOf(at.xs[k]! + (dx * Math.min(s, l + 2) - dz * o) / l, at.zs[k]! + (dz * Math.min(s, l + 2) + dx * o) / l));
        }
      }
    }
    yield;
    let n = 0;
    for (const chain of chains) {
      if ((++n & 511) === 0) yield;
      if (chain.inner || (!chain.parkLeft && !chain.parkRight)) continue;
      const a = chain.pieces[0]!, b = chain.pieces[chain.pieces.length - 1]!;
      const p = this.net.edgePoint(a.edge, a.reversed ? a.length : 0), q = this.net.edgePoint(b.edge, b.reversed ? 0 : b.length);
      this.put({ of: this, id: chain.id, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, radius: chain.length / 2, cars: null, chain, ring: null, holes: [] });
    }
    yield;
    // Asphalt areas, each with its holes: those rings follow the outer one.
    const { type, ring: hole, rings: { start, xs, zs } } = areas;
    const flat = (r: number): Float32Array => {
      const out = new Float32Array((start[r + 1]! - start[r]!) * 2);
      for (let k = start[r]!, i = 0; k < start[r + 1]!; k++) {
        out[i++] = xs[k]!;
        out[i++] = zs[k]!;
      }
      return out;
    };
    for (let r = 0, seen = 0; r < type.length; r++) {
      if ((r & 2047) === 0) yield;
      if (hole[r] || type[r] !== GROUND.asphalt) continue;
      const ring = flat(r), size = ringArea(ring);
      if (size < 260 || size > 30000) continue;
      const box = tightBox(ring), holes: Float32Array[] = [];
      for (let h = r + 1; h < type.length && hole[h]; h++) holes.push(flat(h));
      this.put({ of: this, id: -1 - this.cells.size * 7 - n++, x: box.x, z: box.z, radius: Math.hypot(box.hl, box.hw), cars: null, chain: null, ring, holes });
      if ((++seen & 31) === 0) yield;
    }
    this.put({ ...HARD, of: this, id: -1, cars: null, chain: null, ring: null, holes: [] });
    this.ready = true;
  }

  private put(row: Row): void {
    const key = cellOf(row.x, row.z);
    const list = this.cells.get(key);
    if (list) list.push(row);
    else this.cells.set(key, [row]);
  }

  /** Adds the rows with some part inside the circle. */
  near(x: number, z: number, radius: number, out: Row[]): Row[] {
    const r = radius + 260;
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        for (const row of this.cells.get((cx + 512) * 1024 + cz + 512) ?? []) if (Math.hypot(row.x - x, row.z - z) < radius + row.radius) out.push(row);
      }
    }
    // The gardens with drives come and go with the squares of the area.
    for (const { detail } of this.yards) {
      if (!detail) continue;
      let rows = this.yardRows.get(detail.drives);
      if (!rows) this.yardRows.set(detail.drives, (rows = this.split(detail.drives)));
      for (const row of rows) if (Math.hypot(row.x - x, row.z - z) < radius + row.radius) out.push(row);
    }
    return out;
  }

  /** True once after the drives near the player have changed. */
  news(): boolean {
    let n = 0;
    for (const y of this.yards) if (y.detail) n += y.detail.drives.length + 1;
    const changed = n !== this.known;
    this.known = n;
    return changed;
  }

  /** The drives of a square as rows of one small area each. */
  private split(drives: Float32Array): Row[] {
    const cells = new Map<number, number[]>();
    for (let i = 0; i < drives.length; i += 3) {
      const key = cellOf(drives[i]!, drives[i + 1]!);
      const list = cells.get(key);
      if (list) list.push(drives[i]!, drives[i + 1]!, drives[i + 2]!);
      else cells.set(key, [drives[i]!, drives[i + 1]!, drives[i + 2]!]);
    }
    return Array.from(cells, ([key, list]) => ({
      of: this, id: -key, x: ((key >> 10) - 511.5) * CELL, z: ((key & 1023) - 511.5) * CELL, radius: CELL * 0.7, cars: null, chain: null, ring: null, holes: [], drives: list,
    }));
  }

  /** Cars of a row. "full" is the share of the spaces that are taken now. */
  fill(row: Row, streets: number, parks: number): Parked[] {
    if (row.cars) return row.cars;
    const cars: Parked[] = (row.cars = []);
    if (row.chain) this.street(row.chain, streets, cars);
    else if (row.drives) this.drive(row.drives, cars);
    else if (row.ring) this.park(row, parks, cars);
    // More of them by day than at night.
    else for (const [k, [x, z]] of BAYS.entries()) if (parks > 0.3 || k % 3 === 0) this.car(cars, k % 2 ? 'bus' : 'doubledecker', x, z, BAY_YAW, k);
    // The drives come with the squares of an area, which are never there twice.
    if (!row.drives) row.cars = cars.filter((c) => this.owns(c));
    return row.cars;
  }

  /** A street can cross the line between two areas. Each has its own cars there, with room for one between them. */
  private owns({ x, z }: Parked): boolean {
    return LINE.every(([dx, dz]) => this.part.owns(x + dx, z + dz));
  }

  /** Another area looks after a part of the streets from now on. New rows, because the old ones may stand in the picture. */
  share(): void {
    for (const rows of this.cells.values()) for (const [i, row] of rows.entries()) if (row.cars?.some((c) => !this.owns(c))) rows[i] = { ...row, cars: row.cars.filter((c) => this.owns(c)) };
  }

  private street(chain: Chain, full: number, out: Parked[]): void {
    const { net } = this;
    const { roads } = net;
    // Places to keep free, as distances from A.
    const free: [number, number][] = [];
    for (const c of net.crossings) {
      const p = chain.pieces.find((q) => q.edge === c.edge);
      if (!p) continue;
      const at = p.from + (p.reversed ? p.length - c.at : c.at);
      free.push([at - 13, at + 13]);
    }
    for (const link of [chain.forward, chain.backward]) {
      for (const b of link?.busStops ?? []) {
        const at = link!.along ? link!.start + b.s : chain.length - link!.start - b.s;
        free.push([at - 16, at + 16]);
      }
    }
    for (const p of chain.pieces.slice(1)) {
      const node = p.reversed ? roads.b[p.edge]! : roads.a[p.edge]!;
      if (this.joints[node]! > 2) free.push([p.from - 3.6, p.from + 3.6]);
    }
    for (const side of [-1, 1] as const) {
      if (!(side < 0 ? chain.parkLeft : chain.parkRight)) continue;
      let s = PARK.clear + 1.5 + hash2(chain.id, side + 40) * 2;
      for (let k = 0; ; k++) {
        const r = hash2(chain.id * 2 + (side > 0 ? 1 : 0), k + 100);
        const kind: VehicleKind = r < 0.42 ? 'hatch' : r < 0.66 ? 'suv' : r < 0.77 ? 'saloon' : r < 0.87 ? 'estate' : 'van';
        const length = KINDS[kind].length;
        const mid = s + length / 2;
        if (s + length > chain.length - PARK.clear - 1.5) break;
        s += length + 0.55 + hash2(chain.id, k * 2 + side + 300) * 0.9;
        const stop = free.find(([a, b]) => mid + length / 2 > a && mid - length / 2 < b);
        if (stop) {
          s = Math.max(s, stop[1] + 0.3);
          continue;
        }
        if (hash2(chain.id * 3 + side, k + 500) > full) continue;
        const piece = net.piece(chain, mid);
        const p = net.edgePoint(piece.edge, piece.reversed ? piece.length - (mid - piece.from) : mid - piece.from);
        const tx = piece.reversed ? -p.tx : p.tx, tz = piece.reversed ? -p.tz : p.tz;
        const off = (roads.width[piece.edge]! / 2 - PARK.centre) * side;
        const x = p.x - tz * off, z = p.z + tx * off;
        // Most drivers park in the direction of travel, some do not.
        const back = chain.backward ? side > 0 : !chain.forward;
        const turned = back !== hash2(chain.id, k * 5 + side + 900) < 0.14;
        this.car(out, kind, x, z, Math.atan2(turned ? -tx : tx, turned ? tz : -tz) + (r - 0.5) * 0.03, chain.id * 64 + k + (side > 0 ? 32 : 0));
      }
    }
  }

  /** At most drives stands one car, day and night. */
  private drive(at: readonly number[], out: Parked[]): void {
    for (let i = 0; i < at.length; i += 3) {
      const [x, z, yaw] = [at[i]!, at[i + 1]!, at[i + 2]!];
      const seed = Math.round(x * 8) * 31 + Math.round(z * 8), r = hash2(seed, 1);
      if (r > 0.68) continue;
      this.car(out, r < 0.32 ? 'hatch' : r < 0.5 ? 'suv' : r < 0.58 ? 'saloon' : r < 0.65 ? 'estate' : 'van', x, z, yaw + (hash2(seed, 2) < 0.6 ? Math.PI : 0) + (hash2(seed, 3) - 0.5) * 0.05, seed);
    }
  }

  private park(row: Row, full: number, out: Parked[]): void {
    // The same bays that the world paints: see parkingBays() in src/world/build/markings.ts.
    const ring = row.ring!;
    const b = tightBox(ring);
    const px = (u: number, v: number) => b.x + b.ax * u - b.az * v;
    const pz = (u: number, v: number) => b.z + b.az * u + b.ax * v;
    const rows = Math.max(1, Math.floor((b.hw * 2 - 1) / 15.6));
    const start = -((rows * 15.6) / 2) + 2.4;
    const inside = (u: number, v: number) => within(ring, px(u, v), pz(u, v));
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (const [side, v] of [start + r * 15.6, start + r * 15.6 + 10.8].entries()) {
        for (let u = -b.hl + 1.5; u + 2.5 < b.hl; u += 2.5) {
          k++;
          const c = u + 1.25;
          if (!inside(u, v - 2.4) || !inside(u, v + 2.4) || !inside(u + 2.5, v - 2.4) || !inside(u + 2.5, v + 2.4) || row.holes.some((h) => within(h, px(c, v), pz(c, v)))) continue;
          const h = hash2(row.id, k);
          if (h > full || out.length > 90) continue;
          const q = hash2(row.id, k + 5000);
          const kind: VehicleKind = q < 0.44 ? 'hatch' : q < 0.72 ? 'suv' : q < 0.84 ? 'saloon' : q < 0.96 ? 'estate' : 'van';
          const out2 = (side === 0) !== hash2(row.id, k + 9000) < 0.7;
          const yaw = Math.atan2(-b.az * (out2 ? 1 : -1), -b.ax * (out2 ? 1 : -1));
          this.car(out, kind, px(c, v), pz(c, v), yaw + (q - 0.5) * 0.05, row.id * 131 + k);
        }
      }
    }
  }

  private car(out: Parked[], kind: VehicleKind, x: number, z: number, yaw: number, seed: number): void {
    const half = KINDS[kind].wheelbase / 2;
    const dx = Math.sin(yaw) * half, dz = -Math.cos(yaw) * half;
    if ([-1.4, 0, 1.4].some((o) => this.closed.has(squareOf(x + dx * o, z + dz * o)))) return;
    const front = this.ground.height(x + dx, z + dz), back = this.ground.height(x - dx, z - dz);
    if (Math.abs(front - back) > 0.6) return;
    let pick = hash2(seed, 77) * 100;
    let paint = 0;
    for (const [colour, share] of PAINTS) {
      paint = colour;
      if ((pick -= share) <= 0) break;
    }
    if (kind === 'van' && hash2(seed, 5) < 0.6) paint = 0xe9eae8;
    out.push({ id: this.ids++, kind, paint, seed: hash2(seed, 3), x, y: (front + back) / 2, z, yaw, pitch: Math.atan2(front - back, half * 2) });
  }
}

const squareOf = (x: number, z: number): number => (Math.floor(x / 4) + 8192) * 16384 + Math.floor(z / 4) + 8192;

function ringArea(r: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return Math.abs(sum) / 2;
}

function within(p: ArrayLike<number>, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const zi = p[i + 1]!, zj = p[j + 1]!;
    if (zi > z !== zj > z && x < ((p[j]! - p[i]!) * (z - zi)) / (zj - zi) + p[i]!) inside = !inside;
  }
  return inside;
}
