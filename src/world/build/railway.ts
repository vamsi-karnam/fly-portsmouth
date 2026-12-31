/**
 * Railway and roads at different heights. The terrain grid is too coarse for the cutting below a road bridge, and the map
 * gives only the short span over the tracks. So: the ground below the tracks is made even, and a bridge over the railway
 * gets enough room below it, with ramps on both sides.
 */
import { ROAD, ROAD_FLAG, type RoadData } from '../../core/city';
import { isMotor } from './city-index';
import { triangleHeight, type HeightGrid } from './heights';

/** Room from the ground at the track to the road surface above it, metres. */
const ROOM = 5.3;
/** Path crossings that are bridges in reality, but have no bridge tag in the map. */
const FOOTBRIDGES = [[2344, -46], [3591, -4083]] as const;

const isBridge = (r: RoadData, e: number): boolean => (r.flags[e]! & ROAD_FLAG.bridge) !== 0 && !(r.flags[e]! & ROAD_FLAG.tunnel);
const slope = (r: RoadData, e: number): number => (isMotor(r.cls[e]!) ? 0.075 : r.cls[e] === ROAD.cycleway ? 0.12 : 0.5);

function lengthOf(r: RoadData, e: number): number {
  const { start, xs, zs } = r.lines;
  let l = 0;
  for (let k = start[e]!; k < start[e + 1]! - 1; k++) l += Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
  return l;
}

interface Crossing { edge: number; at: number; y: number }

/** Bridges over a railway line that lies on the ground. y = height that the bridge needs there. */
function crossings(r: RoadData, ground: HeightGrid): Crossing[] {
  const { start, xs, zs } = r.lines;
  const cells = new Map<number, number[]>();
  const id = (x: number, z: number) => (Math.floor(x / 40) + 1024) * 4096 + Math.floor(z / 40) + 1024;
  for (let e = 0; e < r.count; e++) {
    if (r.cls[e] !== ROAD.rail || r.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel)) continue;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const n = Math.max(1, Math.ceil(Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) / 20));
      for (let i = 0; i <= n; i++) {
        const c = id(xs[k]! + ((xs[k + 1]! - xs[k]!) * i) / n, zs[k]! + ((zs[k + 1]! - zs[k]!) * i) / n);
        const list = cells.get(c);
        if (!list) cells.set(c, [k]);
        else if (list.at(-1) !== k) list.push(k);
      }
    }
  }
  const out: Crossing[] = [];
  for (let e = 0; e < r.count; e++) {
    if (r.cls[e] === ROAD.rail || !isBridge(r, e)) continue;
    let s = 0;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const ax = xs[k]!, az = zs[k]!, ex = xs[k + 1]! - ax, ez = zs[k + 1]! - az, l = Math.hypot(ex, ez);
      const seen = new Set<number>();
      for (let d = 0; d <= l; d += 8) {
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(id(ax + (ex * d) / (l || 1) + i * 20, az + (ez * d) / (l || 1) + j * 20)) ?? []) seen.add(q);
      }
      for (const q of seen) {
        const fx = xs[q + 1]! - xs[q]!, fz = zs[q + 1]! - zs[q]!, det = ex * fz - ez * fx;
        if (!det) continue;
        const u = ((xs[q]! - ax) * fz - (zs[q]! - az) * fx) / det, w = ((xs[q]! - ax) * ez - (zs[q]! - az) * ex) / det;
        if (u < 0 || u > 1 || w < 0 || w > 1) continue;
        out.push({ edge: e, at: s + l * u, y: triangleHeight(ground, ax + ex * u, az + ez * u) + ROOM });
      }
      s += l;
    }
  }
  return out;
}

/** Calls back for each road edge that belongs to a crossing or its ramps, with the way to walk along it. */
function ramps(r: RoadData, ground: HeightGrid, visit: (e: number, y: number, from: number, side: number) => void): void {
  const at = new Map<number, number[]>();
  for (let e = 0; e < r.count; e++) {
    if (r.cls[e] === ROAD.rail || r.flags[e]! & ROAD_FLAG.tunnel) continue;
    for (const n of [r.a[e]!, r.b[e]!]) {
      const list = at.get(n);
      if (list) list.push(e);
      else at.set(n, [e]);
    }
  }
  for (const c of crossings(r, ground)) {
    const length = lengthOf(r, c.edge);
    const best = new Map<number, number>();
    const queue: [node: number, y: number][] = [];
    const flat = 6, m = slope(r, c.edge);
    visit(c.edge, c.y, c.at, 0);
    queue.push([r.a[c.edge]!, c.y - m * Math.max(0, c.at - flat)], [r.b[c.edge]!, c.y - m * Math.max(0, length - c.at - flat)]);
    while (queue.length) {
      const [n, y] = queue.shift()!;
      if (y < triangleHeight(ground, r.nodeX[n]!, r.nodeZ[n]!) + 0.4 || (best.get(n) ?? -Infinity) >= y) continue;
      best.set(n, y);
      for (const e of at.get(n)!) {
        if (e === c.edge) continue;
        const side = r.a[e] === n ? 1 : -1;
        visit(e, y, side > 0 ? 0 : lengthOf(r, e), side);
        queue.push([side > 0 ? r.b[e]! : r.a[e]!, y - slope(r, e) * lengthOf(r, e)]);
      }
    }
  }
}

/** Before all other work: marks the roads that climb to a bridge, and gives bridge and ramps enough points for a curve. */
export function markRamps(roads: RoadData, ground: HeightGrid): void {
  const { start, xs, zs } = roads.lines;
  for (const [x, z] of FOOTBRIDGES) {
    for (let e = 0; e < roads.count; e++) {
      if (isMotor(roads.cls[e]!) || roads.cls[e] === ROAD.rail) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!;
        const t = Math.min(1, Math.max(0, ((x - xs[k]!) * ex + (z - zs[k]!) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(x - xs[k]! - ex * t, z - zs[k]! - ez * t) < 5) roads.flags[e]! |= ROAD_FLAG.bridge;
      }
    }
  }
  const parts = new Set<number>();
  ramps(roads, ground, (e) => parts.add(e));
  const next = new Uint32Array(roads.count + 1);
  const nx: number[] = [], nz: number[] = [];
  for (let e = 0; e < roads.count; e++) {
    if (parts.has(e) && !isBridge(roads, e)) roads.flags[e]! |= ROAD_FLAG.ramp;
    for (let k = start[e]!; k < start[e + 1]!; k++) {
      nx.push(xs[k]!);
      nz.push(zs[k]!);
      if (!parts.has(e) || k + 1 === start[e + 1]) continue;
      const n = Math.ceil(Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) / 6);
      for (let i = 1; i < n; i++) {
        nx.push(xs[k]! + ((xs[k + 1]! - xs[k]!) * i) / n);
        nz.push(zs[k]! + ((zs[k + 1]! - zs[k]!) * i) / n);
      }
    }
    next[e + 1] = nx.length;
  }
  roads.lines = { start: next, xs: Float32Array.from(nx), zs: Float32Array.from(nz) };
}

/** Lifts the bridges over the railway. The ramps follow the ground where it is higher. */
export function liftRamps(roads: RoadData, ground: HeightGrid, deck: Float32Array): void {
  const { start, xs, zs } = roads.lines;
  for (let e = 0; e < roads.count; e++) {
    if (roads.flags[e]! & ROAD_FLAG.ramp) for (let k = start[e]!; k < start[e + 1]!; k++) deck[k] = triangleHeight(ground, xs[k]!, zs[k]!);
  }
  ramps(roads, ground, (e, y, from, side) => {
    let s = 0;
    for (let k = start[e]!; k < start[e + 1]!; k++) {
      if (k > start[e]!) s += Math.hypot(xs[k]! - xs[k - 1]!, zs[k]! - zs[k - 1]!);
      if (Number.isNaN(deck[k]!)) continue;
      deck[k] = Math.max(deck[k]!, y - slope(roads, e) * Math.max(0, Math.abs(s - from) - (side ? 0 : 6)), triangleHeight(ground, xs[k]!, zs[k]!));
    }
  });
}

/** Middle of the level crossing of Cosham, High Street. It is the only one in the city: the others are bridges now. */
export const CROSSING: readonly [number, number] = [2721, -5127];
/** On the road at the level crossing: the rails lie in the asphalt, without ballast. */
export const inCrossing = (x: number, z: number): boolean => Math.hypot(x - CROSSING[0], z - CROSSING[1]) < 9;

/** Takes the short humps out of the ground below the tracks: ends of road embankments, bushes, parked wagons. */
export function levelTracks(roads: RoadData, grid: HeightGrid): void {
  const { start, xs, zs } = roads.lines;
  const { nx, nz, step, h } = grid;
  const reach = 34, side = step + 1;
  const at: number[] = [], raw: number[] = [];
  const cells = new Map<number, number[]>();
  const id = (x: number, z: number) => (Math.floor(x / reach) + 1024) * 4096 + Math.floor(z / reach) + 1024;
  for (let e = 0; e < roads.count; e++) {
    if (roads.cls[e] !== ROAD.rail || roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel)) continue;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const n = Math.max(1, Math.ceil(Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) / 6));
      for (let i = 0; i <= n; i++) {
        const x = xs[k]! + ((xs[k + 1]! - xs[k]!) * i) / n, z = zs[k]! + ((zs[k + 1]! - zs[k]!) * i) / n;
        const list = cells.get(id(x, z));
        if (list) list.push(raw.length);
        else cells.set(id(x, z), [raw.length]);
        at.push(x, z);
        raw.push(triangleHeight(grid, x, z));
      }
    }
  }
  const filter = (v: number[], pick: (a: number, b: number) => number): number[] => v.map((own, q) => {
    const x = at[q * 2]!, z = at[q * 2 + 1]!;
    let best = own;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get(id(x + i * reach, z + j * reach)) ?? []) {
      if ((at[p * 2]! - x) ** 2 + (at[p * 2 + 1]! - z) ** 2 < reach * reach) best = pick(best, v[p]!);
    }
    return best;
  });
  // First the lowest, then the highest of the surroundings: that removes humps and keeps slopes.
  const open = filter(filter(raw, Math.min), Math.max);
  const top = new Map<number, number>();
  for (let q = 0; q < open.length; q++) {
    const x = (at[q * 2]! - grid.x0) / step, z = (at[q * 2 + 1]! - grid.z0) / step, r = side / step;
    for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(nz - 1, z + r); j++) {
      for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(nx - 1, x + r); i++) top.set(j * nx + i, Math.max(top.get(j * nx + i) ?? -Infinity, open[q]!));
    }
  }
  for (const [k, v] of top) if (h[k]! > v) h[k] = v;
}
