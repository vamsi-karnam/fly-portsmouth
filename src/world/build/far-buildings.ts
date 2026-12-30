/**
 * The far city: walls and roof with plain colours, one mesh for each region. The triangles are grouped by chunk, so
 * a chunk can leave the far mesh when its near mesh is on the screen.
 */
import { BUILDING, BUILDING_FLAG, ROOF } from '../../core/city';
import { ROOF_COLOURS, WALL_COLOURS } from '../../core/palette';
import { coverHeight, edgeNormal, gableOutline, toneOf } from './buildings';
import type { Building, RegionIndex } from './city-index';
import { triangulate } from './polygon';
import { leanOf, makePart, roofPlanes } from './roofs';

export interface FarMesh {
  /** x and z in 5 cm steps from the region corner, y in 2 cm steps above -20 m. The fourth value is padding. */
  position: Uint16Array;
  colour: Uint8Array;
  index: Uint32Array;
  /** Six numbers for each chunk with buildings: chunk x, chunk z, first index and index count, and the same for the coarse shapes. */
  blocks: Int32Array;
  yMin: number;
  yMax: number;
}

export const FAR_XZ = 0.05;
export const FAR_Y = 0.02;
export const FAR_Y0 = -20;

export function farBuildings(index: RegionIndex, originX: number, originZ: number): FarMesh {
  let position = new Uint16Array(4 * 8192);
  let colour = new Uint8Array(4 * 8192);
  const triangles: number[] = [];
  const blocks: number[] = [];
  let count = 0;
  let yMin = Infinity;
  let yMax = -Infinity;
  const c = new Uint8Array(4).fill(255);

  /** Average of the wall and its dark windows, so the far city has the same tone as the near one. */
  const tint = (rgb: number, glass: number, tone: number) => {
    c[0] = Math.min(255, ((rgb >> 16) * (1 - glass) + 72 * glass) * tone);
    c[1] = Math.min(255, (((rgb >> 8) & 255) * (1 - glass) + 82 * glass) * tone);
    c[2] = Math.min(255, ((rgb & 255) * (1 - glass) + 94 * glass) * tone);
  };
  const quantise = (v: number, step: number, origin: number) => Math.max(0, Math.min(65535, Math.round((v - origin) / step)));
  const vertex = (x: number, y: number, z: number): number => {
    const q = count * 4;
    if (q >= position.length) {
      const p2 = new Uint16Array(position.length * 2);
      p2.set(position);
      position = p2;
      const c2 = new Uint8Array(colour.length * 2);
      c2.set(colour);
      colour = c2;
    }
    position[q] = quantise(x, FAR_XZ, originX);
    position[q + 1] = quantise(y, FAR_Y, FAR_Y0);
    position[q + 2] = quantise(z, FAR_XZ, originZ);
    colour.set(c, q);
    if (y > yMax) yMax = y;
    if (y < yMin) yMin = y;
    return count++;
  };

  const draw = (b: Building) => {
    const p = b.ring;
    const n = p.length / 2;
    const tone = toneOf(b);
    const eaves = b.base + b.eaves;
    const plain = b.type === BUILDING.industrial || b.type === BUILDING.garage || b.type === BUILDING.warehouse || b.type === BUILDING.outline;
    tint(WALL_COLOURS[b.wall] ?? 0x999999, b.wall === 9 || b.type === BUILDING.office ? 0.45 : plain ? 0.03 : 0.2, tone);
    // The shader draws rows of windows on walls with this mark.
    c[3] = plain ? 0 : 255;
    const low = new Int32Array(n).fill(-1);
    const high = new Int32Array(n).fill(-1);
    const corner = (i: number) => {
      if (low[i]! >= 0) return;
      low[i] = vertex(p[i * 2]!, b.base - 1.4, p[i * 2 + 1]!);
      high[i] = vertex(p[i * 2]!, eaves, p[i * 2 + 1]!);
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
      const [nx, nz] = edgeNormal(p, i);
      if (coverHeight(index, b, ax, az, bx, bz, nx, nz, Math.hypot(bx - ax, bz - az)) > eaves - 0.6) continue;
      // Neighbouring walls share their corner points, which halves the vertex count.
      corner(i);
      corner(j);
      triangles.push(low[i]!, low[j]!, high[j]!, low[i]!, high[j]!, high[i]!);
    }
    c[3] = 0;
    if (b.rise > 0.3 && b.roof !== ROOF.dome) {
      for (let i = 0; i < n; i++) {
        const g = gableOutline(b, b.part, i, eaves, index, 0.3, 0.5);
        if (!g) continue;
        const j = (i + 1) % n;
        const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
        const start = count;
        for (let k = 0; k < g.length; k += 2) vertex(ax + (bx - ax) * g[k]!, eaves + g[k + 1]!, az + (bz - az) * g[k]!);
        for (let k = start + 1; k + 1 < count; k++) triangles.push(start, k, k + 1);
      }
    }
    tint(ROOF_COLOURS[b.roofColour] ?? 0x777777, 0, tone);
    for (const plane of roofPlanes(b.part)) {
      const start = count;
      for (let i = 0; i < plane.poly.length; i += 2) {
        const x = plane.poly[i]!, z = plane.poly[i + 1]!;
        vertex(x, eaves + plane.a * x + plane.b * z + plane.c, z);
      }
      for (const t of triangulate(plane.poly)) triangles.push(start + t);
    }
  };

  for (const [chunk, list] of index.byChunk) {
    const shown = list.filter((b) => !(b.flags & BUILDING_FLAG.landmark));
    if (!shown.length) continue;
    const first = triangles.length;
    for (const b of shown) draw(b);
    const second = triangles.length;
    for (const b of coarse(shown)) draw(b);
    blocks.push(Math.floor(chunk / 8192) - 4096, (chunk % 8192) - 4096, first, second - first, second, triangles.length - second);
  }
  return {
    position: position.slice(0, count * 4), colour: colour.slice(0, count * 4), index: new Uint32Array(triangles),
    blocks: new Int32Array(blocks), yMin: count ? yMin : 0, yMax: count ? yMax : 0,
  };
}

/** Houses in one block of a row, for the view from more than about 2 km. */
const ROW = 5;

/** Fewer and larger shapes for the horizon: rows of houses become one block, rear wings and sheds go away. */
export function coarse(list: readonly Building[]): Building[] {
  const out: Building[] = [];
  let last: Building | null = null;
  let length = 0;
  const same = (a: number, b: number, d: number) => Math.abs(a - b) < d;
  for (const b of list) {
    if (b.flags & BUILDING_FLAG.wing || (b.area < 32 && b.eaves < 4)) continue;
    const p = b.ring;
    const q = last?.ring;
    if (
      last && q && length < ROW && p.length === 8 && q.length === 8 && b.roof === last.roof && b.type === last.type && same(b.eaves, last.eaves, 0.3) && same(b.rise, last.rise, 0.3) &&
      same(b.base, last.base, 0.6) && same(p[0]!, q[2]!, 0.15) && same(p[1]!, q[3]!, 0.15) && same(p[6]!, q[4]!, 0.15) && same(p[7]!, q[5]!, 0.15)
    ) {
      const ring = [q[0]!, q[1]!, p[2]!, p[3]!, p[4]!, p[5]!, q[6]!, q[7]!];
      last = { ...last, ring, part: makePart(ring, last.roof, last.region.ridge[last.index]!, last.rise, leanOf(last.flags)) };
      out[out.length - 1] = last;
      length++;
      continue;
    }
    last = b;
    length = 1;
    out.push(b);
  }
  return out;
}
