/** Fast lookups on the city data for the builders: buildings by place, roads by place, street fronts. */
import { BUILDING_FLAG, CHUNK_SIZE, REGION_SIZE, ROAD, ROAD_FLAG, ROOF, type RegionData, type RoadData } from '../../core/city';
import { insideRing, signedArea, type Ring, ringOf } from './polygon';
import { leanOf, makePart, roofHeight, type RoofPart } from './roofs';

const CELL = 20;

export interface Building {
  region: RegionData;
  index: number;
  ring: Ring;
  area: number;
  base: number;
  eaves: number;
  rise: number;
  roof: number;
  type: number;
  flags: number;
  wall: number;
  roofColour: number;
  /** Whole footprint as one roof part, for quick height tests. */
  part: RoofPart;
  /** Stable value for random choices, 0 to 255. */
  seed: number;
  /** Chunk that draws the building, a chunkKey. */
  chunk: number;
  /** Edge that faces the street, or -1. Found on demand. */
  front: number;
  /** The house of a rear wing. It stands before its wings in the list. */
  main: Building | null;
}

const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
export const chunkKey = (cx: number, cz: number): number => key(cx, cz);
/** The two numbers of a chunkKey. */
export const chunkAt = (k: number): [cx: number, cz: number] => [Math.floor(k / 8192) - 4096, (k % 8192) - 4096];

const ACROSS = REGION_SIZE / CHUNK_SIZE;
/**
 * The chunk of a point, always one of the region. A row of houses can start in one region and end in the next, and the
 * file keeps such a row together. A chunk asks only its own region, so it would never hear of the houses past the border.
 */
export const chunkIn = (region: number, v: number): number => Math.max(region * ACROSS, Math.min(region * ACROSS + ACROSS - 1, Math.floor(v / CHUNK_SIZE)));

/** Buildings of one region with a cell grid for "which building covers this point". */
export class RegionIndex {
  readonly buildings: Building[] = [];
  readonly byChunk = new Map<number, Building[]>();
  private readonly cells = new Map<number, Building[]>();

  constructor(readonly region: RegionData) {
    const { start, xs, zs } = region.rings;
    let main: Building | null = null;
    for (let index = 0; index < region.count; index++) {
      const ring = ringOf(xs, zs, start[index]!, start[index + 1]!);
      const area = Math.abs(signedArea(ring));
      if (ring.length < 6 || area < 1) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        x0 = Math.min(x0, ring[i]!); x1 = Math.max(x1, ring[i]!);
        z0 = Math.min(z0, ring[i + 1]!); z1 = Math.max(z1, ring[i + 1]!);
      }
      const rise = region.rise[index]!;
      const roof = rise < 0.25 ? ROOF.flat : region.roof[index]!;
      const cx = chunkIn(region.i, (x0 + x1) / 2);
      const cz = chunkIn(region.j, (z0 + z1) / 2);
      const b: Building = {
        region, index, ring, area, base: region.base[index]!, eaves: Math.max(1.8, region.eaves[index]!), rise: roof === ROOF.flat ? 0 : rise, roof,
        type: region.type[index]!, flags: region.flags[index]!, wall: region.wall[index]!, roofColour: region.roofColour[index]!,
        part: makePart(ring, roof, region.ridge[index]!, roof === ROOF.flat ? 0 : rise, leanOf(region.flags[index]!)),
        seed: Math.imul(Math.round(ring[0]! * 7 + ring[1]! * 13), 2654435761) >>> 24, chunk: key(cx, cz), front: -2, main: null,
      };
      if (b.flags & BUILDING_FLAG.wing) b.main = main;
      else main = b;
      this.buildings.push(b);
      const list = this.byChunk.get(b.chunk);
      if (list) list.push(b);
      else this.byChunk.set(b.chunk, [b]);
      for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
        for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          const k = key(gx, gz);
          const cell = this.cells.get(k);
          if (cell) cell.push(b);
          else this.cells.set(k, [b]);
        }
      }
    }
  }

  /** The building that covers a point, without the given one. The highest wins. */
  cover(x: number, z: number, self: Building | null): Building | null {
    let best: Building | null = null;
    for (const b of this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (b === self || b.flags & BUILDING_FLAG.landmark) continue;
      if (best && best.base + best.eaves >= b.base + b.eaves) continue;
      if (insideRing(b.ring, x, z)) best = b;
    }
    return best;
  }
}

export const topAt = (b: Building, x: number, z: number): number => b.base + b.eaves + (b.rise ? roofHeight(b.part, x, z) : 0);

/** Road segments in a cell grid. Only streets that a house front can face. */
export class StreetIndex {
  private readonly cells = new Map<number, number[]>();
  private static readonly SIZE = 40;

  constructor(private readonly roads: RoadData) {
    const { start, xs, zs } = roads.lines;
    for (let e = 0; e < roads.count; e++) {
      const cls = roads.cls[e]!;
      if (!isStreet(cls) || roads.flags[e]! & ROAD_FLAG.tunnel) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const s = StreetIndex.SIZE;
        const xa = Math.floor((Math.min(xs[k]!, xs[k + 1]!) - 22) / s), xb = Math.floor((Math.max(xs[k]!, xs[k + 1]!) + 22) / s);
        const za = Math.floor((Math.min(zs[k]!, zs[k + 1]!) - 22) / s), zb = Math.floor((Math.max(zs[k]!, zs[k + 1]!) + 22) / s);
        for (let gx = xa; gx <= xb; gx++) {
          for (let gz = za; gz <= zb; gz++) {
            const id = key(gx, gz);
            const list = this.cells.get(id);
            if (list) list.push(e, k);
            else this.cells.set(id, [e, k]);
          }
        }
      }
    }
  }

  /** Nearest street: distance from its edge, and the direction to it. */
  nearest(x: number, z: number, out: { distance: number; dx: number; dz: number; edge: number }): boolean {
    const { xs, zs } = this.roads.lines;
    out.distance = Infinity;
    out.edge = -1;
    const list = this.cells.get(key(Math.floor(x / StreetIndex.SIZE), Math.floor(z / StreetIndex.SIZE)));
    if (!list) return false;
    for (let i = 0; i < list.length; i += 2) {
      const e = list[i]!;
      const k = list[i + 1]!;
      const ax = xs[k]!, az = zs[k]!;
      const ex = xs[k + 1]! - ax, ez = zs[k + 1]! - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const dx = ax + ex * t - x;
      const dz = az + ez * t - z;
      // Service roads are often back lanes, so a real street wins when it is nearly as close.
      const d = Math.hypot(dx, dz) - this.roads.width[e]! / 2 + (this.roads.cls[e] === ROAD.service ? 7 : 0);
      if (d < out.distance) {
        out.distance = d;
        out.dx = dx;
        out.dz = dz;
        out.edge = e;
      }
    }
    return out.edge >= 0;
  }
}

export const isStreet = (cls: number): boolean => (cls >= ROAD.trunk && cls <= ROAD.pedestrian) || cls === ROAD.motorway;
export const isMotor = (cls: number): boolean => cls <= ROAD.livingStreet;

const near = { distance: 0, dx: 0, dz: 0, edge: -1 };

/**
 * The wall with the front door. The data puts it first. When a neighbour covers that wall, or when it clearly looks away
 * from the nearest street, the best free wall takes its place. Rear wings have no front.
 */
export function findFront(b: Building, index: RegionIndex, streets: StreetIndex): number {
  if (b.front > -2) return b.front;
  const p = b.ring;
  const n = p.length / 2;
  let best = 0.2;
  b.front = -1;
  if (b.flags & BUILDING_FLAG.wing) return -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = p[j * 2]! - p[i * 2]!;
    const ez = p[j * 2 + 1]! - p[i * 2 + 1]!;
    const length = Math.hypot(ex, ez);
    if (length < 2) continue;
    const nx = -ez / length;
    const nz = ex / length;
    const mx = (p[i * 2]! + p[j * 2]!) / 2 + nx * 0.4;
    const mz = (p[i * 2 + 1]! + p[j * 2 + 1]!) / 2 + nz * 0.4;
    const known = streets.nearest(mx, mz, near);
    if (i === 0 && (!known || near.dx * nx + near.dz * nz > -0.2 * Math.hypot(near.dx, near.dz)) && !index.cover(mx, mz, b)) return (b.front = 0);
    if (!known) continue;
    const reach = Math.hypot(near.dx, near.dz) || 1;
    const facing = (near.dx * nx + near.dz * nz) / reach;
    if (facing < 0.35) continue;
    const score = facing * Math.min(1.4, 0.5 + length / 9) * (1 / (1 + Math.max(0, near.distance) / 14));
    if (score > best && !index.cover(mx, mz, b)) {
      best = score;
      b.front = i;
    }
  }
  return b.front;
}
