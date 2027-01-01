/** Geometry for the map: the view, the land shapes from the coast lines, and the streets as long lines for their names. */
import { clamp } from './numbers';

interface LineSet {
  start: ArrayLike<number>;
  xs: ArrayLike<number>;
  zs: ArrayLike<number>;
}

// ---------------------------------------------------------------- the view

/** The part of the world that the map shows, metres. It reaches south to the forts in the Solent. */
export const SHEET = { x0: -5300, z0: -7500, x1: 6500, z1: 6900 };

/** With the data of Hayling Island the sheet grows to the east. */
export const widen = (): void => void (SHEET.x1 = 13300);

/** x, z = place in the middle, k = pixels for one metre, w, h = size in pixels. */
export interface View {
  x: number;
  z: number;
  k: number;
  w: number;
  h: number;
}

export const toScreen = (v: View, x: number, z: number): [number, number] => [v.w / 2 + (x - v.x) * v.k, v.h / 2 + (z - v.z) * v.k];
export const toWorld = (v: View, px: number, py: number): [number, number] => [v.x + (px - v.w / 2) / v.k, v.z + (py - v.h / 2) / v.k];

/** The whole sheet fits at the smallest scale. At the largest one a terraced house is about 15 pixels wide. */
export const scaleRange = (w: number, h: number): [number, number] => [Math.min(w / (SHEET.x1 - SHEET.x0), h / (SHEET.z1 - SHEET.z0)) * 0.94, 3];

/** The middle of the screen stays on the sheet. When the whole sheet has room, no side of it leaves the screen. */
function hold(at: number, from: number, to: number, half: number): number {
  return to - from < half * 2 ? clamp(at, to - half, from + half) : clamp(at, from, to);
}

/** Keeps the scale in its range and the view on the sheet. */
export function settle(v: View): View {
  const [low, high] = scaleRange(v.w, v.h);
  v.k = clamp(v.k, low, high);
  v.x = hold(v.x, SHEET.x0, SHEET.x1, v.w / 2 / v.k);
  v.z = hold(v.z, SHEET.z0, SHEET.z1, v.h / 2 / v.k);
  return v;
}

/** Changes the scale and keeps the place under the pointer where it is. */
export function zoomAt(v: View, factor: number, px: number, py: number): View {
  const [x, z] = toWorld(v, px, py);
  const [low, high] = scaleRange(v.w, v.h);
  v.k = clamp(v.k * factor, low, high);
  v.x = x - (px - v.w / 2) / v.k;
  v.z = z - (py - v.h / 2) / v.k;
  return settle(v);
}

// ---------------------------------------------------------------- land

export type Ring = number[];

/**
 * Closed land shapes from the coast lines. The land is on the left of each line. Lines join where their ends meet; a chain
 * that ends at the border of the data goes on along that border, with the land still on the left, to the next chain.
 */
export function landRings(coast: LineSet, west: number, east: number): Ring[] {
  const north = -9000;
  const south = 9000;
  const key = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;
  const from = new Map<string, number>();
  const count = coast.start.length - 1;
  const first = (i: number) => coast.start[i]!;
  const last = (i: number) => coast.start[i + 1]! - 1;
  const ends = new Set<string>();
  for (let i = 0; i < count; i++) {
    from.set(key(coast.xs[first(i)]!, coast.zs[first(i)]!), i);
    ends.add(key(coast.xs[last(i)]!, coast.zs[last(i)]!));
  }
  const used = new Set<number>();
  const chain = (i: number | undefined): Ring => {
    const out: Ring = [];
    while (i !== undefined && !used.has(i)) {
      used.add(i);
      for (let p = first(i) + (out.length ? 1 : 0); p <= last(i); p++) out.push(coast.xs[p]!, coast.zs[p]!);
      i = from.get(key(out[out.length - 2]!, out[out.length - 1]!));
    }
    return out;
  };
  const open: Ring[] = [];
  for (let i = 0; i < count; i++) if (!ends.has(key(coast.xs[first(i)]!, coast.zs[first(i)]!))) open.push(chain(i));
  const rings: Ring[] = [];
  for (let i = 0; i < count; i++) if (!used.has(i)) rings.push(chain(i));

  // Way along the border from the south-east corner: north, west, south, then east. The land stays on the left.
  const wide = east - west;
  const tall = south - north;
  const along = (x: number, z: number) => (Math.abs(x - east) < 1 ? south - z : Math.abs(x - west) < 1 ? tall + wide + (z - north) : z < 0 ? tall + (east - x) : 2 * tall + wide + (x - west));
  const corners: [number, number, number][] = [[tall, east, north], [tall + wide, west, north], [2 * tall + wide, west, south], [2 * (tall + wide), east, south]];
  const round = 2 * (tall + wide);
  const left = new Set(open);
  for (const begin of open) {
    if (!left.delete(begin)) continue;
    const ring = [...begin];
    for (;;) {
      const at = along(ring[ring.length - 2]!, ring[ring.length - 1]!);
      const ahead = (t: number) => (t - at + round) % round;
      // The way to the next chain, or back to the start of this shape.
      let next = begin;
      let way = ahead(along(begin[0]!, begin[1]!));
      for (const c of left) {
        const d = ahead(along(c[0]!, c[1]!));
        if (d < way) [next, way] = [c, d];
      }
      for (const [t, x, z] of [...corners].sort((a, b) => ahead(a[0]) - ahead(b[0]))) if (ahead(t) < way) ring.push(x, z);
      if (next === begin) break;
      left.delete(next);
      ring.push(...next);
    }
    rings.push(ring);
  }
  return rings;
}

/** Twice the area with a sign: it tells in which direction the ring runs. */
export function turn(xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number): number {
  let sum = 0;
  for (let i = from, j = to - 1; i < to; j = i++) sum += xs[j]! * zs[i]! - xs[i]! * zs[j]!;
  return sum;
}

// ---------------------------------------------------------------- streets

export interface Street {
  /** Index into places.names. */
  name: number;
  cls: number;
  /** x, z pairs. */
  line: number[];
  length: number;
}

interface Roads {
  count: number;
  lines: LineSet;
  cls: ArrayLike<number>;
  name: ArrayLike<number>;
  a: ArrayLike<number>;
  b: ArrayLike<number>;
}

/** Joins the pieces of each street between the junctions to lines that are long enough for a name. Longest first. */
export function streets(roads: Roads, highest: number): Street[] {
  const at = new Map<string, number[]>();
  const add = (k: string, e: number) => (at.get(k)?.push(e), at.has(k) || at.set(k, [e]));
  for (let e = 0; e < roads.count; e++) {
    if (!roads.name[e] || roads.cls[e]! > highest) continue;
    add(`${roads.name[e]},${roads.a[e]}`, e);
    add(`${roads.name[e]},${roads.b[e]}`, e);
  }
  const used = new Uint8Array(roads.count);
  const { start, xs, zs } = roads.lines;
  const points = (e: number, backwards: boolean): number[] => {
    const out: number[] = [];
    if (backwards) for (let p = start[e + 1]! - 1; p >= start[e]!; p--) out.push(xs[p]!, zs[p]!);
    else for (let p = start[e]!; p < start[e + 1]!; p++) out.push(xs[p]!, zs[p]!);
    return out;
  };
  /** Follows the street from a node in the direction (dx, dz), as long as it does not bend much. */
  const follow = (name: number, node: number, dx: number, dz: number): number[] => {
    const out: number[] = [];
    for (;;) {
      let best = -1;
      let most = 0.8;
      let line: number[] = [];
      for (const e of at.get(`${name},${node}`) ?? []) {
        if (used[e]) continue;
        const p = points(e, roads.a[e] !== node);
        const ux = p[2]! - p[0]!;
        const uz = p[3]! - p[1]!;
        const same = (ux * dx + uz * dz) / (Math.hypot(ux, uz) * Math.hypot(dx, dz) || 1);
        if (same > most) [best, most, line] = [e, same, p];
      }
      if (best < 0) return out;
      used[best] = 1;
      node = roads.a[best] === node ? roads.b[best]! : roads.a[best]!;
      out.push(...line.slice(2));
      const n = line.length;
      dx = line[n - 2]! - line[n - 4]!;
      dz = line[n - 1]! - line[n - 3]!;
    }
  };
  const out: Street[] = [];
  for (let e = 0; e < roads.count; e++) {
    const name = roads.name[e]!;
    if (!name || used[e] || roads.cls[e]! > highest) continue;
    used[e] = 1;
    const mid = points(e, false);
    const n = mid.length;
    const after = follow(name, roads.b[e]!, mid[n - 2]! - mid[n - 4]!, mid[n - 1]! - mid[n - 3]!);
    const before = follow(name, roads.a[e]!, mid[0]! - mid[2]!, mid[1]! - mid[3]!);
    const line: number[] = [];
    for (let i = before.length - 2; i >= 0; i -= 2) line.push(before[i]!, before[i + 1]!);
    line.push(...mid, ...after);
    let length = 0;
    for (let i = 2; i < line.length; i += 2) length += Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!);
    out.push({ name, cls: roads.cls[e]!, line, length });
  }
  return out.sort((p, q) => q.length - p.length);
}

/** The point at a distance along a line, metres. */
export function pointAt(line: readonly number[], distance: number): [number, number] {
  for (let i = 2; i < line.length; i += 2) {
    const dx = line[i]! - line[i - 2]!;
    const dz = line[i + 1]! - line[i - 1]!;
    const d = Math.hypot(dx, dz);
    if (distance <= d) return [line[i - 2]! + (dx * distance) / (d || 1), line[i - 1]! + (dz * distance) / (d || 1)];
    distance -= d;
  }
  return [line[line.length - 2]!, line[line.length - 1]!];
}
