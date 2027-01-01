/**
 * Work that needs the whole city and runs once at the start, in a worker: sea and land, terrain that fits the quay
 * walls, bridge heights, street lamps and the overview texture.
 */
import { GROUND, ROAD, ROAD_FLAG, type GroundData, type PlaceData, type RoadData, type TerrainData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { isMotor, StreetIndex } from './city-index';
import { bilinear, bilinearRow, triangleHeight, type HeightGrid } from './heights';
import { levelTracks, liftRamps } from './railway';
import { fillPolygon, stampLight, stampSegment, stampSigned, type Grid, type Rings } from './raster';
import { areaColour, groundColour, NATURAL, roadTone } from './ground-colours';

export interface BaseData {
  terrain: TerrainData;
  roads: RoadData;
  ground: GroundData;
  places: PlaceData;
}

/** Ground polygon with its holes and its bounds. */
export interface Area {
  type: number;
  rings: Rings;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Prepared {
  /** Land surface. Beside a quay wall it stays level past the wall; the drawn ground is cut at the wall. */
  land: Float32Array;
  /** Sea bed. Deep right up to the quay walls. */
  bed: Float32Array;
  /** Signed distance to the coast on the terrain grid, metres. Positive on land. */
  coast: Float32Array;
  /** Height of each road shape point on bridges, NaN for roads on the ground. */
  deck: Float32Array;
  lamps: LampList;
}

/** A strip of the picture of the whole city. */
export interface Overview {
  grid: Grid;
  pixels: Uint8Array;
}

export interface TypeRaster {
  grid: Grid;
  values: Uint8Array;
}

export interface LampList {
  count: number;
  /** x, ground height, z, lamp height, heading towards the road. */
  data: Float32Array;
  /** 0 street, 1 main road, 2 path, 3 sea front with bulbs. */
  kind: Uint8Array;
}
export const LAMP_STRIDE = 5;

/** Pool of light of a street lamp on the ground: radius in metres and strength. */
export const lampPool = (kind: number, mpp: number): [radius: number, strength: number] => [Math.max(mpp * 1.6, kind === 1 ? 24 : 16), kind === 1 ? 0.75 : 0.5];
export const lampByte = (light: number): number => Math.min(255, light * 150);

/** How far from a quay wall the land level continues, and how far the drawn ground is cut. */
export const SHELF = 14.5;
export const CUT = 30;
/**
 * At the end of a quay the ground goes over to the beach within this distance. With a sudden change the level of the
 * quay goes on past its corner, as a tongue of sand in the sea.
 */
const QUAY_END = 4;

export function groundAreas(ground: GroundData): Area[] {
  const { start, xs, zs } = ground.rings;
  const out: Area[] = [];
  for (let r = 0; r < ground.type.length; r++) {
    const flat = new Float32Array((start[r + 1]! - start[r]!) * 2);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = start[r]!, i = 0; k < start[r + 1]!; k++, i += 2) {
      flat[i] = xs[k]!;
      flat[i + 1] = zs[k]!;
      x0 = Math.min(x0, xs[k]!); x1 = Math.max(x1, xs[k]!);
      z0 = Math.min(z0, zs[k]!); z1 = Math.max(z1, zs[k]!);
    }
    if (ground.ring[r] && out.length) (out[out.length - 1]!.rings as Rings).push(flat);
    else out.push({ type: ground.type[r]!, rings: [flat], x0, x1, z0, z1 });
  }
  return out;
}

/**
 * Quay and sea walls: coast lines of kind 1, and the edges of docks. Each item is a flat line; land is on the left.
 * Piers (kind 2) are no walls: they stand on piles, and the beach or the sea bed runs on below them.
 */
export function wallLines(ground: GroundData, areas: readonly Area[]): Float32Array[] {
  const out: Float32Array[] = [];
  const { start, xs, zs } = ground.coast;
  for (let c = 0; c < ground.coastKind.length; c++) {
    if (ground.coastKind[c] !== 1) continue;
    const flat = new Float32Array((start[c + 1]! - start[c]!) * 2);
    for (let k = start[c]!, i = 0; k < start[c + 1]!; k++, i += 2) {
      flat[i] = xs[k]!;
      flat[i + 1] = zs[k]!;
    }
    out.push(flat);
  }
  return out.concat(dockLines(areas));
}

const dockLines = (areas: readonly Area[]): Float32Array[] => areas.filter((a) => a.type === GROUND.dock).flatMap(waterLines);

/** The edges of a dock or a lake as closed lines, islands included, with the land on the left. */
export function waterLines(a: Area): Float32Array[] {
  return a.rings.map((ring, n) => {
    // Close the ring, and turn it so that the land (outside the water) is on the left.
    let area = 0;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) area += ring[j]! * ring[i + 1]! - ring[i]! * ring[j + 1]!;
    const flat = new Float32Array(ring.length + 2);
    const forward = area < 0 === n > 0;
    for (let i = 0; i <= ring.length; i += 2) {
      const s = (forward ? i : ring.length * 2 - i) % ring.length;
      flat[i] = ring[s]!;
      flat[i + 1] = ring[s + 1]!;
    }
    return flat;
  });
}

/**
 * Coast without a wall: beaches, mud and rocks. Past the end of a quay the side of the wall is not defined, so a wall
 * only counts where no such line is nearer. Without this the quay cuts a hole into the beach beside it.
 */
export function openCoast(ground: GroundData): Float32Array[] {
  const out: Float32Array[] = [];
  const { start, xs, zs } = ground.coast;
  for (let c = 0; c < ground.coastKind.length; c++) {
    if (ground.coastKind[c] === 1 || ground.coastKind[c] === 2) continue;
    const flat = new Float32Array((start[c + 1]! - start[c]!) * 2);
    for (let k = start[c]!, i = 0; k < start[c + 1]!; k++, i += 2) {
      flat[i] = xs[k]!;
      flat[i + 1] = zs[k]!;
    }
    out.push(flat);
  }
  return out;
}

export function prepare(base: BaseData): Prepared {
  const { terrain } = base;
  const areas = groundAreas(base.ground);
  const walls = wallLines(base.ground, areas);
  const { coast, land, bed } = shapeCoast(base, areas, walls, openCoast(base.ground));
  const grid: HeightGrid = { ...terrain, h: land };
  levelTracks(base.roads, grid);
  const deck = deckHeights(base.roads, grid);
  liftRamps(base.roads, grid, deck);
  const lamps = placeLamps(base.roads, grid, coast, deck);
  return { land, bed, coast, deck, lamps };
}

function shapeCoast(base: BaseData, areas: Area[], walls: Float32Array[], open: Float32Array[]): { coast: Float32Array; land: Float32Array; bed: Float32Array } {
  const { terrain, ground } = base;
  const { nx, nz, h } = terrain;
  // Samples sit on the grid points, so the raster is moved by half a cell.
  const g: Grid = { x0: terrain.x0 - terrain.step / 2, z0: terrain.z0 - terrain.step / 2, mpp: terrain.step, w: nx, h: nz };
  const coast = new Float32Array(nx * nz).fill(Infinity);
  const facing = new Float32Array(nx * nz);
  const { start, xs, zs } = ground.coast;
  for (let c = 0; c + 1 < start.length; c++) {
    for (let k = start[c]!; k < start[c + 1]! - 1; k++) stampSigned(coast, facing, g, xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, 60);
  }
  // Spread the side of the coast to all cells, breadth first. Clear heights win over the lines, and each side stops at
  // heights that speak against it: the deep basin of a dock must not turn the quays around it into sea.
  const queue = new Int32Array(coast.length);
  let end = 0;
  for (let k = 0; k < coast.length; k++) {
    if (coast[k] === Infinity) continue;
    if (h[k]! > 7 && coast[k]! < -12) coast[k] = 12;
    else if (h[k]! < -3 && coast[k]! > 12) coast[k] = -12;
    queue[end++] = k;
  }
  const visit = (k: number, side: number) => {
    if (coast[k] !== Infinity || (side < 0 ? h[k]! > 2.2 : h[k]! < -2.5)) return;
    coast[k] = side;
    queue[end++] = k;
  };
  for (let q = 0; q < end; q++) {
    const k = queue[q]!;
    const x = k % nx;
    const side = coast[k]! > 0 ? 64 : -64;
    if (x > 0) visit(k - 1, side);
    if (x < nx - 1) visit(k + 1, side);
    if (k >= nx) visit(k - nx, side);
    if (k < coast.length - nx) visit(k + nx, side);
  }
  for (let k = 0; k < coast.length; k++) {
    if (coast[k] === Infinity) coast[k] = h[k]! > 0.5 ? 64 : -64;
    else if (Math.abs(coast[k]!) >= 60) coast[k] = h[k]! < -2.5 ? -64 : h[k]! > 5 ? 64 : coast[k]!;
  }
  // Docks lie inside the coast line. Their own edges give the distance on both sides, so the water ends at the wall and
  // not between two grid points. Where the edge of a dock is a gate to the sea, the outside stays sea.
  const dock = new Float32Array(nx * nz).fill(Infinity);
  facing.fill(0);
  for (const line of dockLines(areas)) for (let i = 0; i + 3 < line.length; i += 2) stampSigned(dock, facing, g, line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, 60);
  for (let k = 0; k < coast.length; k++) {
    const d = dock[k]!;
    if (d === Infinity) continue;
    if (d < 0) coast[k] = coast[k]! > 0 ? d : Math.max(coast[k]!, d);
    else if (coast[k]! > 0) coast[k] = Math.min(coast[k]!, d);
  }

  const wall = new Float32Array(nx * nz).fill(Infinity);
  for (const line of walls) for (let i = 0; i + 3 < line.length; i += 2) stampSegment(wall, g, line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, 0, CUT);
  const beach = new Float32Array(nx * nz).fill(Infinity);
  for (const line of open) for (let i = 0; i + 3 < line.length; i += 2) stampSegment(beach, g, line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, 0, CUT);
  const land = h.slice();
  const bed = h.slice();
  for (let k = 0; k < land.length; k++) {
    const share = Math.min(1, (beach[k]! - wall[k]!) / QUAY_END);
    if (wall[k]! > CUT || share <= 0) continue;
    const deep = h[k]! + (Math.min(h[k]!, -3.2) - h[k]!) * share;
    if (coast[k]! >= 0) {
      // The water is drawn right up to the wall, so the bed must be deep below the edge of the quay too.
      if (wall[k]! < SHELF) bed[k] = deep;
      continue;
    }
    bed[k] = deep;
    if (wall[k]! > SHELF) {
      land[k] = bed[k]!;
      continue;
    }
    let sum = 0;
    let count = 0;
    const x = k % nx;
    for (let r = 1; r <= 2 && !count; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const q = k + dz * nx + dx;
          if (x + dx < 0 || x + dx >= nx || q < 0 || q >= land.length || coast[q]! < 0) continue;
          sum += h[q]!;
          count++;
        }
      }
    }
    if (count) land[k] = h[k]! + (sum / count - h[k]!) * share;
  }
  // Land right behind a wall can be measured too low when the grid point lies on the edge. Lift it to its surroundings.
  for (let k = nx + 1; k < land.length - nx - 1; k++) {
    if (coast[k]! < 0 || wall[k]! > 7) continue;
    let best = -Infinity;
    for (const q of [k - 1, k + 1, k - nx, k + nx]) if (coast[q]! > 0 && wall[q]! > 7) best = Math.max(best, h[q]!);
    if (best > -Infinity && land[k]! < best - 0.7) land[k] = best - 0.1;
  }
  return { coast, land, bed };
}

/** Bridge decks: both ends stay on the ground, the middle follows a smooth line with room for the road below. */
export function deckHeights(roads: RoadData, ground: HeightGrid): Float32Array {
  const { start, xs, zs } = roads.lines;
  const deck = new Float32Array(xs.length).fill(NaN);
  const isDeck = (e: number) => (roads.flags[e]! & ROAD_FLAG.bridge) !== 0 && !(roads.flags[e]! & ROAD_FLAG.tunnel);
  const bridges: number[] = [];
  const height = new Map<number, number>();
  const fixed = new Set<number>();
  for (let e = 0; e < roads.count; e++) if (isDeck(e)) bridges.push(e);
  const onBridge = new Set<number>();
  for (const e of bridges) onBridge.add(roads.a[e]!).add(roads.b[e]!);
  for (let e = 0; e < roads.count; e++) {
    if (isDeck(e)) continue;
    if (onBridge.has(roads.a[e]!)) fixed.add(roads.a[e]!);
    if (onBridge.has(roads.b[e]!)) fixed.add(roads.b[e]!);
  }
  const uses = new Map<number, number>();
  for (const e of bridges) for (const n of [roads.a[e]!, roads.b[e]!]) uses.set(n, (uses.get(n) ?? 0) + 1);
  for (const n of onBridge) {
    const g = triangleHeight(ground, roads.nodeX[n]!, roads.nodeZ[n]!);
    if (uses.get(n) === 1) fixed.add(n);
    height.set(n, Math.max(g, 1.5));
  }
  const lengthOf = (e: number) => {
    let l = 0;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) l += Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    return Math.max(1, l);
  };
  const lengths = new Map(bridges.map((e) => [e, lengthOf(e)]));
  // Free nodes in the middle of a bridge settle on the weighted mean of their neighbours.
  for (let pass = 0; pass < 120; pass++) {
    const sum = new Map<number, [number, number]>();
    for (const e of bridges) {
      const w = 1 / lengths.get(e)!;
      for (const [n, m] of [[roads.a[e]!, roads.b[e]!], [roads.b[e]!, roads.a[e]!]] as const) {
        const s = sum.get(n) ?? [0, 0];
        s[0] += w * height.get(m)!;
        s[1] += w;
        sum.set(n, s);
      }
    }
    for (const [n, [s, w]] of sum) if (!fixed.has(n)) height.set(n, s / w);
  }
  // Roads that pass below, on a coarse grid. Railways: see liftRamps().
  const below = new Map<number, number[]>();
  const cell = (x: number, z: number) => (Math.floor(x / 20) + 4096) * 8192 + Math.floor(z / 20) + 4096;
  for (let e = 0; e < roads.count; e++) {
    if (isDeck(e) || !isMotor(roads.cls[e]!)) continue;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
      const n = Math.max(1, Math.ceil(l / 6));
      for (let i = 0; i <= n; i++) {
        const x = xs[k]! + ((xs[k + 1]! - xs[k]!) * i) / n, z = zs[k]! + ((zs[k + 1]! - zs[k]!) * i) / n;
        const id = cell(x, z);
        const list = below.get(id);
        if (list) list.push(x, z);
        else below.set(id, [x, z]);
      }
    }
  }
  for (const e of bridges) {
    const from = start[e]!, to = start[e + 1]!;
    const ha = height.get(roads.a[e]!)!, hb = height.get(roads.b[e]!)!;
    const total = lengths.get(e)!;
    let lift = 0;
    let s = 0;
    for (let k = from; k < to; k++) {
      if (k > from) s += Math.hypot(xs[k]! - xs[k - 1]!, zs[k]! - zs[k - 1]!);
      deck[k] = ha + ((hb - ha) * s) / total;
      if (s < 4 || s > total - 4) continue;
    }
    // Look for traffic below at close steps, not only at the shape points.
    s = 0;
    for (let k = from; k < to - 1; k++) {
      const l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
      for (let d = 0; d < l; d += 5) {
        const at = s + d;
        if (at < total * 0.2 || at > total * 0.8) continue;
        const x = xs[k]! + ((xs[k + 1]! - xs[k]!) * d) / l, z = zs[k]! + ((zs[k + 1]! - zs[k]!) * d) / l;
        for (let q = 0, list = below.get(cell(x, z)) ?? []; q < list.length; q += 2) {
          if (Math.hypot(list[q]! - x, list[q + 1]! - z) > 5) continue;
          lift = Math.max(lift, triangleHeight(ground, x, z) + 5.4 - (ha + ((hb - ha) * at) / total));
        }
      }
      s += l;
    }
    if (lift <= 0) continue;
    s = 0;
    for (let k = from; k < to; k++) {
      if (k > from) s += Math.hypot(xs[k]! - xs[k - 1]!, zs[k]! - zs[k - 1]!);
      const t = Math.min(s, total - s) / (total * 0.3);
      deck[k]! += lift * (t >= 1 ? 1 : t * t * (3 - 2 * t));
    }
  }
  return deck;
}

/** Lamp height, spacing and sides for each road class. */
function lampPlan(cls: number, flags: number): { height: number; spacing: number; both: boolean; kind: number } | null {
  if (flags & ROAD_FLAG.tunnel) return null;
  if (flags & ROAD_FLAG.seafront) return { height: 6, spacing: 28, both: isMotor(cls), kind: 3 };
  if (!(flags & ROAD_FLAG.lit)) return null;
  switch (cls) {
    case ROAD.motorway: case ROAD.trunk: return { height: 12, spacing: 35, both: false, kind: 1 };
    case ROAD.primary: case ROAD.secondary: return { height: 9, spacing: 32, both: true, kind: 1 };
    case ROAD.tertiary: return { height: 8, spacing: 32, both: true, kind: 1 };
    case ROAD.residential: case ROAD.livingStreet: return { height: 5.5, spacing: 30, both: false, kind: 0 };
    case ROAD.service: return { height: 5.5, spacing: 34, both: false, kind: 0 };
    case ROAD.pedestrian: return { height: 5, spacing: 28, both: false, kind: 2 };
    default: return { height: 4.5, spacing: 32, both: false, kind: 2 };
  }
}

/** Positions along an edge: evenly spaced, never at the junction itself. */
export function lampStations(length: number, spacing: number): number[] {
  if (length < spacing * 0.55) return [];
  const n = Math.max(1, Math.round(length / spacing));
  return Array.from({ length: n }, (_, k) => ((k + 0.5) * length) / n);
}

export function placeLamps(roads: RoadData, ground: HeightGrid, coast: Float32Array, deck: Float32Array): LampList {
  const { start, xs, zs } = roads.lines;
  const data: number[] = [];
  const kinds: number[] = [];
  const taken = new Map<number, number[]>();
  const cell = (x: number, z: number) => (Math.floor(x / 16) + 4096) * 8192 + Math.floor(z / 16) + 4096;
  const isFree = (x: number, z: number): boolean => {
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const list = taken.get(cell(x + gx * 16, z + gz * 16));
        if (list) for (let i = 0; i < list.length; i += 2) if ((list[i]! - x) ** 2 + (list[i + 1]! - z) ** 2 < 150) return false;
      }
    }
    return true;
  };
  const streets = new StreetIndex(roads);
  const near = { distance: 0, dx: 0, dz: 0, edge: -1 };
  // Main roads first, so they keep their rhythm and the side streets fit in.
  const order = Array.from({ length: roads.count }, (_, e) => e).sort((a, b) => roads.cls[a]! - roads.cls[b]!);
  for (const e of order) {
    const plan = lampPlan(roads.cls[e]!, roads.flags[e]!);
    if (!plan) continue;
    let length = 0;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) length += Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    const offset = roads.width[e]! / 2 + (isMotor(roads.cls[e]!) ? 0.55 : 0.4);
    // The two halves of a dual carriageway are lit from their outer (left) side.
    const oneWay = plan.both && (roads.flags[e]! & ROAD_FLAG.oneway) !== 0;
    // Two rows stand staggered: opposite each other the lamps would be too close on a normal road.
    const step = length / Math.max(1, lampStations(length, plan.spacing).length);
    const stations = lampStations(length, plan.spacing).flatMap((s, n): [number, number][] =>
      oneWay ? [[s, -1]] : plan.both ? [[s - step / 4, 1], [s + step / 4, -1]] : [[s, (n + e) & 1 ? 1 : -1]]);
    let k = start[e]!;
    let passed = 0;
    for (const [n, [s, side]] of stations.entries()) {
      while (k < start[e + 1]! - 2 && passed + Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) < s) {
        passed += Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
        k++;
      }
      const l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) || 1;
      const tx = (xs[k + 1]! - xs[k]!) / l, tz = (zs[k + 1]! - zs[k]!) / l;
      const t = Math.min(l, s - passed);
      // Right-hand side of the direction of travel, seen from above: (-tz, tx).
      const x = xs[k]! + tx * t - tz * offset * side;
      const z = zs[k]! + tz * t + tx * offset * side;
      if (!isFree(x, z)) continue;
      if (streets.nearest(x, z, near) && near.edge !== e && near.distance < 0.1) continue;
      const fx = (x - ground.x0) / ground.step, fz = (z - ground.z0) / ground.step;
      if (fx < 0 || fz < 0 || fx >= ground.nx - 1 || fz >= ground.nz - 1) continue;
      const onDeck = !Number.isNaN(deck[k]!);
      if (!onDeck && bilinear(coast, ground.nx, ground.nz, fx, fz) < -1) continue;
      const y = onDeck ? deck[k]! + ((deck[k + 1]! - deck[k]!) * t) / l : triangleHeight(ground, x, z);
      data.push(x, y, z, plan.height * (0.97 + hash2(e, n) * 0.06), Math.atan2(tz * side, tx * side));
      kinds.push(plan.kind);
      const id = cell(x, z);
      const list = taken.get(id);
      if (list) list.push(x, z);
      else taken.set(id, [x, z]);
    }
  }
  return { count: kinds.length, data: new Float32Array(data), kind: new Uint8Array(kinds) };
}

/** Frame of the picture of the whole city. */
export function overviewGrid(t: HeightGrid, size: number): Grid {
  const mpp = ((t.nx - 1) * t.step) / size;
  return { x0: t.x0, z0: t.z0, mpp, w: size, h: Math.ceil(((t.nz - 1) * t.step) / mpp) };
}

/**
 * One strip of the picture of the whole city for the far ground: colours in RGB and the light of the street lamps in
 * A. The workers share the strips.
 */
export function paintOverview(base: BaseData, areas: readonly Area[], coast: Float32Array, lamps: LampList, size: number, part: number, parts: number): Overview {
  const t = base.terrain;
  const all = overviewGrid(t, size);
  const { mpp } = all;
  const from = Math.floor((all.h * part) / parts), to = Math.floor((all.h * (part + 1)) / parts);
  const grid: Grid = { ...all, z0: all.z0 + from * mpp, h: to - from };
  const zEnd = grid.z0 + grid.h * mpp;
  const pixels = new Uint8Array(grid.w * grid.h * 4);
  const sea = groundColour(GROUND.sea), town = groundColour(GROUND.urban);
  const row = new Float32Array(grid.w);
  for (let y = 0; y < grid.h; y++) {
    bilinearRow(coast, t.nx, t.nz, (0.5 * mpp) / t.step, mpp / t.step, ((from + y + 0.5) * mpp) / t.step, row, grid.w);
    for (let x = 0; x < grid.w; x++) {
      const k = Math.min(1, Math.max(0, 0.5 + row[x]! / 8));
      const q = (y * grid.w + x) * 4;
      for (let c = 0; c < 3; c++) pixels[q + c] = sea[c]! + (town[c]! - sea[c]!) * k;
    }
  }
  for (const a of areas) {
    if (a.z1 < grid.z0 || a.z0 > zEnd) continue;
    const colour = areaColour(a);
    fillPolygon(grid, a.rings, 2, (y, xa, xb, cover) => {
      for (let x = xa; x <= xb; x++) {
        const q = (y * grid.w + x) * 4;
        const k = Math.min(1, cover[x]!);
        for (let c = 0; c < 3; c++) pixels[q + c]! += (colour[c]! - pixels[q + c]!) * k;
      }
    });
  }
  const field = new Float32Array(grid.w * grid.h).fill(Infinity);
  const { start, xs, zs } = base.roads.lines;
  for (const main of [false, true]) {
    field.fill(Infinity);
    for (let e = 0; e < base.roads.count; e++) {
      const cls = base.roads.cls[e]!;
      if (isMotor(cls) !== main || base.roads.flags[e]! & ROAD_FLAG.tunnel || (cls >= ROAD.footway && cls !== ROAD.rail)) continue;
      const half = base.roads.width[e]! / 2 + (main && cls !== ROAD.service ? 0.8 : 0);
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) stampSegment(field, grid, xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, half, mpp);
    }
    const colour = roadTone(main);
    for (let k = 0; k < field.length; k++) {
      const share = Math.min(1, Math.max(0, 0.5 - field[k]! / mpp));
      if (share > 0) for (let c = 0; c < 3; c++) pixels[k * 4 + c]! += (colour[c]! - pixels[k * 4 + c]!) * share;
    }
  }
  const light = new Float32Array(grid.w * grid.h);
  for (let i = 0; i < lamps.count; i++) {
    stampLight(light, grid, lamps.data[i * LAMP_STRIDE]!, lamps.data[i * LAMP_STRIDE + 2]!, ...lampPool(lamps.kind[i]!, mpp));
  }
  for (let k = 0; k < light.length; k++) pixels[k * 4 + 3] = lampByte(light[k]!);
  return { grid, pixels };
}

/** Ground class of the whole city on a 5 m raster, for the queries far from the player. */
export function typeRaster(base: BaseData, areas: readonly Area[], coast: Float32Array): TypeRaster {
  const t = base.terrain;
  const mpp = 5;
  const grid: Grid = { x0: t.x0, z0: t.z0, mpp, w: Math.floor(((t.nx - 1) * t.step) / mpp), h: Math.floor(((t.nz - 1) * t.step) / mpp) };
  const values = new Uint8Array(grid.w * grid.h);
  const ratio = mpp / t.step;
  const row = new Float32Array(grid.w);
  for (let y = 0; y < grid.h; y++) {
    bilinearRow(coast, t.nx, t.nz, 0.5 * ratio, ratio, (y + 0.5) * ratio, row, grid.w);
    for (let x = 0, k = y * grid.w; x < grid.w; x++) values[k + x] = row[x]! < 0 ? GROUND.sea : GROUND.urban;
  }
  for (const a of areas) {
    fillPolygon(grid, a.rings, 1, (y, xa, xb, cover) => {
      for (let x = xa; x <= xb; x++) if (cover[x]! > 0.5) values[y * grid.w + x] = a.type;
    });
  }
  return { grid, values };
}

export { NATURAL };
