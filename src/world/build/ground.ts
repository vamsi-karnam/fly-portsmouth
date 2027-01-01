/**
 * Ground of one chunk: the terrain mesh and two textures.
 *   paint  RGB = base colour, A = 0 where the ground is cut (past a quay wall, inside a lake), else 128 + naturalness
 *   field  R = distance to the carriageway edge, G = distance to the pavement or path edge (+-4 m),
 *          B = shade beside buildings, A = light of the street lamps
 * Distances stay sharp when the texture is enlarged, so kerbs are crisp at eye level with half-metre pixels.
 */
import { CHUNK_SIZE, GROUND, REGION_SIZE, ROAD, ROAD_FLAG, type RoadData } from '../../core/city';
import type { Building } from './city-index';
import { isMotor } from './city-index';
import { BLOCK } from './far-buildings';
import { areaColour, groundColour, NATURAL } from './ground-colours';
import { bilinearRow, triangleHeight, type HeightGrid } from './heights';
import { paintPlots, paintEdges } from './plot-paint';
import { pavementWidth, type Plot } from './plots';
import { CUT, LAMP_STRIDE, type Area, type LampList } from './prepare';
import { fillPolygon, stampLight, stampSegment, stampSigned, type Grid } from './raster';

/** Metres covered by the distance channels on each side of an edge. */
export const FIELD_RANGE = 4;
/** Side of the ground class raster that goes back to the game, metres per cell. */
export const TYPE_CELL = 2;

export interface GroundChunk {
  position: Float32Array;
  normal: Int8Array;
  index: Uint32Array;
  yMin: number;
  yMax: number;
  grid: Grid;
  paint: Uint8Array;
  field: Uint8Array;
  types: Uint8Array;
}

export interface ChunkSources {
  height: HeightGrid;
  coast: Float32Array;
  areas: readonly Area[];
  walls: readonly Float32Array[];
  /** Coast without a wall. See openCoast() in prepare.ts. */
  open: readonly Float32Array[];
  roads: RoadData;
  /** Edge numbers that touch the chunk. */
  edges: readonly number[];
  lamps: LampList;
  lampList: readonly number[];
  buildings: readonly Building[];
  /** The gardens that touch the chunk. */
  plots: readonly Plot[];
}

export function groundChunk(cx: number, cz: number, size: number, step: number, s: ChunkSources): GroundChunk {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  // Two extra pixels on each side keep the filter clean at the chunk border.
  const mpp = CHUNK_SIZE / (size - 4);
  const grid: Grid = { x0: x0 - 2 * mpp, z0: z0 - 2 * mpp, mpp, w: size, h: size };
  const painted = paint(grid, s);
  return { ...terrainMesh(x0, z0, CHUNK_SIZE, step, s.height), grid, ...painted };
}

function paint(g: Grid, s: ChunkSources): { paint: Uint8Array; field: Uint8Array; types: Uint8Array } {
  const { w, h, mpp } = g;
  const n = w * h;
  const pixels = new Uint8Array(n * 4);
  const kinds = new Uint8Array(n);
  const x1 = g.x0 + w * mpp;
  const z1 = g.z0 + h * mpp;
  const t = s.height;
  const sea = groundColour(GROUND.sea);
  const town = groundColour(GROUND.urban);
  const wall = new Float32Array(n).fill(Infinity);
  const facing = new Float32Array(n);
  let hasWall = false;
  for (const line of s.walls) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const ax = line[i]!, az = line[i + 1]!, bx = line[i + 2]!, bz = line[i + 3]!;
      if (Math.max(ax, bx) < g.x0 - CUT || Math.min(ax, bx) > x1 + CUT || Math.max(az, bz) < g.z0 - CUT || Math.min(az, bz) > z1 + CUT) continue;
      hasWall = true;
      stampSigned(wall, facing, g, ax, az, bx, bz, CUT);
    }
  }

  if (hasWall) {
    const beach = new Float32Array(n).fill(Infinity);
    for (const line of s.open) {
      for (let i = 0; i + 3 < line.length; i += 2) {
        const ax = line[i]!, az = line[i + 1]!, bx = line[i + 2]!, bz = line[i + 3]!;
        if (Math.max(ax, bx) < g.x0 - CUT || Math.min(ax, bx) > x1 + CUT || Math.max(az, bz) < g.z0 - CUT || Math.min(az, bz) > z1 + CUT) continue;
        stampSegment(beach, g, ax, az, bx, bz, 0, CUT);
      }
    }
    for (let p = 0; p < n; p++) if (beach[p]! < Infinity && wall[p]! < Infinity) wall[p] = Math.max(wall[p]!, Math.abs(wall[p]!) - beach[p]! + 0.5 * mpp);
  }

  const row = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    bilinearRow(s.coast, t.nx, t.nz, (g.x0 + 0.5 * mpp - t.x0) / t.step, mpp / t.step, (g.z0 + (y + 0.5) * mpp - t.z0) / t.step, row, w);
    for (let x = 0; x < w; x++) {
      const c = row[x]!;
      const p = y * w + x;
      // The coast distance has a point every 10 m only. On top of a quay the exact line of the wall knows better, so no
      // sand of the sea bed shows at its corners.
      const quay = wall[p]! > 0 && wall[p]! < Infinity;
      const k = quay ? 1 : Math.min(1, Math.max(0, 0.5 + c / 4));
      kinds[p] = c < 0 && !quay ? GROUND.sea : GROUND.urban;
      const q = p * 4;
      pixels[q] = sea[0] + (town[0] - sea[0]) * k;
      pixels[q + 1] = sea[1] + (town[1] - sea[1]) * k;
      pixels[q + 2] = sea[2] + (town[2] - sea[2]) * k;
      pixels[q + 3] = 128 + 127 * (NATURAL[GROUND.sea]! + (NATURAL[GROUND.urban]! - NATURAL[GROUND.sea]!) * k);
    }
  }
  // Share of each pixel that is open water of a lake or dock.
  const cut = new Float32Array(n);
  for (const a of s.areas) {
    if (a.x1 < g.x0 || a.x0 > x1 || a.z1 < g.z0 || a.z0 > z1) continue;
    const [r, gr, b] = areaColour(a);
    const natural = 128 + 127 * (NATURAL[a.type] ?? 0.2);
    const allotment = a.type === GROUND.allotment;
    const rows = a.type === GROUND.field ? along(a.rings[0]!) : null;
    const lake = a.type === GROUND.lake;
    fillPolygon(g, a.rings, mpp > 1 ? 2 : 3, (y, xa, xb, cover) => {
      for (let x = xa; x <= xb; x++) {
        const k = Math.min(1, cover[x]!);
        const p = y * w + x;
        const q = p * 4;
        let cr = r, cg = gr, cb = b, cn = natural;
        if (allotment) {
          // Beds of soil, grass and vegetables.
          const v = patch(g.x0 + x * mpp, g.z0 + y * mpp);
          if (v > 0.74) [cr, cg, cb, cn] = [130, 130, 108, 175];
          else if (v > 0.68) [cr, cg, cb, cn] = [116, 113, 82, 230];
          else if (v < 0.3) [cr, cg, cb, cn] = [110, 124, 76, 250];
        }
        if (rows) {
          // Rows of the crop, and the tracks of the tractor every 24 metres.
          const across = (g.x0 + (x + 0.5) * mpp) * rows[1] - (g.z0 + (y + 0.5) * mpp) * rows[0], lane = Math.abs(across - Math.round(across / 24) * 24);
          const shade = Math.abs(lane - 0.9) < Math.max(0.3, mpp / 2) ? 1 - 0.16 * Math.min(1, 0.6 / mpp) : mpp < 1 ? 1 + 0.045 * Math.sin(across * 2.6) : 1;
          cr *= shade;
          cg *= shade;
          cb *= shade;
        }
        pixels[q]! += (cr - pixels[q]!) * k;
        pixels[q + 1]! += (cg - pixels[q + 1]!) * k;
        pixels[q + 2]! += (cb - pixels[q + 2]!) * k;
        pixels[q + 3]! += (cn - pixels[q + 3]!) * k;
        if (k > 0.5) kinds[p] = a.type;
        cut[p] = lake ? Math.max(cut[p]!, k) : cut[p]! * (1 - k);
      }
    });
  }

  paintPlots(g, pixels, kinds, s.plots);

  const road = new Float32Array(n).fill(FIELD_RANGE);
  const path = new Float32Array(n).fill(FIELD_RANGE);
  const dirt = new Float32Array(n).fill(2);
  let hasDirt = false;
  const { start, xs, zs } = s.roads.lines;
  for (const e of s.edges) {
    const flags = s.roads.flags[e]!;
    const cls = s.roads.cls[e]!;
    if (flags & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel) || cls === ROAD.rail) continue;
    const half = s.roads.width[e]! / 2;
    const motor = isMotor(cls);
    const soft = cls === ROAD.path || cls === ROAD.track;
    const pave = pavementWidth(cls);
    const left = motor && flags & ROAD_FLAG.pavementLeft ? pave : 0;
    const right = motor && flags & ROAD_FLAG.pavementRight ? pave : 0;
    // A pavement on one side only: move the stamp towards that side.
    const shift = (right - left) / 2;
    const pavedHalf = half + (left + right) / 2;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const ax = xs[k]!, az = zs[k]!, bx = xs[k + 1]!, bz = zs[k + 1]!;
      if (soft) {
        hasDirt = true;
        stampSegment(dirt, g, ax, az, bx, bz, half * 0.8, 1.5);
        continue;
      }
      if (motor) stampSegment(road, g, ax, az, bx, bz, half, FIELD_RANGE);
      if (!motor) stampSegment(path, g, ax, az, bx, bz, half, FIELD_RANGE);
      else if (left || right) {
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const ox = (-(bz - az) / l) * shift, oz = ((bx - ax) / l) * shift;
        stampSegment(path, g, ax + ox, az + oz, bx + ox, bz + oz, pavedHalf, FIELD_RANGE);
      }
    }
  }
  if (hasDirt) {
    for (let p = 0; p < n; p++) {
      const k = Math.min(0.85, Math.max(0, 0.5 - dirt[p]! / 0.9));
      if (k <= 0) continue;
      const q = p * 4;
      pixels[q]! += (138 - pixels[q]!) * k;
      pixels[q + 1]! += (123 - pixels[q + 1]!) * k;
      pixels[q + 2]! += (98 - pixels[q + 2]!) * k;
      pixels[q + 3]! += (190 - pixels[q + 3]!) * k;
    }
  }

  // Shade where the ground meets a building. It holds the houses on the ground where no shadow map reaches.
  const shade = new Float32Array(n).fill(5);
  for (const b of s.buildings) {
    const r = b.ring;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) stampSegment(shade, g, r[j]!, r[j + 1]!, r[i]!, r[i + 1]!, 0, 5);
  }
  paintEdges(g, pixels, shade, s.plots);
  const light = new Float32Array(n);
  for (const i of s.lampList) {
    const q = i * LAMP_STRIDE;
    const kind = s.lamps.kind[i]!;
    // The lamp head hangs over the road, so the pool of light sits in front of the post.
    const reach = kind === 1 ? 1.6 : kind === 0 ? 0.9 : 0;
    const yaw = s.lamps.data[q + 4]!;
    stampLight(light, g, s.lamps.data[q]! + Math.sin(yaw) * reach, s.lamps.data[q + 2]! - Math.cos(yaw) * reach, kind === 1 ? 26 : kind === 0 ? 17 : 13, kind === 1 ? 0.85 : 0.72);
  }

  const field = new Uint8Array(n * 4);
  const scale = 127 / FIELD_RANGE;
  for (let p = 0; p < n; p++) {
    const q = p * 4;
    field[q] = 128 + clamp(road[p]!) * scale;
    field[q + 1] = 128 + clamp(path[p]!) * scale;
    const d = shade[p]!;
    field[q + 2] = 255 * (1 - 0.55 * Math.exp(-d * 0.75));
    field[q + 3] = Math.min(255, light[p]! * 170);
    // The shader cuts the ground where alpha is below 0.25. A slope of alpha over the border gives a straight cut.
    if (cut[p]! > 0) pixels[q + 3] = Math.min(pixels[q + 3]!, (1 - cut[p]!) * 128);
    if (hasWall && wall[p]! < mpp) pixels[q + 3] = Math.min(pixels[q + 3]!, Math.max(0, 0.25 + wall[p]! / (4 * mpp)) * 255);
    if (road[p]! < 0) kinds[p] = GROUND.asphalt;
    else if (path[p]! < 0) kinds[p] = GROUND.paved;
  }

  const cells = Math.round(CHUNK_SIZE / TYPE_CELL);
  const types = new Uint8Array(cells * cells);
  for (let y = 0; y < cells; y++) {
    const py = Math.min(h - 1, Math.floor(((y + 0.5) * TYPE_CELL) / mpp + 2));
    for (let x = 0; x < cells; x++) {
      const p = py * w + Math.min(w - 1, Math.floor(((x + 0.5) * TYPE_CELL) / mpp + 2));
      types[y * cells + x] = hasWall && wall[p]! < 0 ? GROUND.dock : kinds[p]!;
    }
  }
  return { paint: pixels, field, types };
}

const clamp = (d: number) => (d < -FIELD_RANGE ? -FIELD_RANGE : d > FIELD_RANGE ? FIELD_RANGE : d);

/** Direction of the longest side of a field. The farmer works along it. */
function along(ring: ArrayLike<number>): readonly [number, number] {
  let best = 0, ux = 1, uz = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i]! - ring[j]!, dz = ring[i + 1]! - ring[j + 1]!, l = Math.hypot(dx, dz);
    if (l > best) [best, ux, uz] = [l, dx / l, dz / l];
  }
  return [ux, uz];
}

/** Beds of an allotment: small blocks with a stable random value. */
function patch(east: number, south: number): number {
  // Turned and bent a little, because no street of the city runs exactly north.
  const x = east * 0.94 + south * 0.34 + 1.6 * Math.sin(south * 0.11);
  const z = south * 0.94 - east * 0.34 + 1.6 * Math.sin(east * 0.13);
  const row = Math.floor(z / 7.3);
  const col = Math.floor((x + (row & 1) * 2.4) / 5.1);
  let h = Math.imul(col, 0x27d4eb2d) ^ Math.imul(row + 77, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Regular grid with skirts at the border, so different detail levels never show a gap. */
export function terrainMesh(x0: number, z0: number, side: number, step: number, g: HeightGrid): Pick<GroundChunk, 'position' | 'normal' | 'index' | 'yMin' | 'yMax'> {
  const n = Math.round(side / step);
  const row = n + 1;
  const total = row * row + row * 4;
  const position = new Float32Array(total * 3);
  const normal = new Int8Array(total * 4);
  let yMin = Infinity, yMax = -Infinity;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const k = j * row + i;
      const y = triangleHeight(g, x, z);
      position[k * 3] = x;
      position[k * 3 + 1] = y;
      position[k * 3 + 2] = z;
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
      const d = Math.max(step, g.step);
      const sx = (triangleHeight(g, x + d, z) - triangleHeight(g, x - d, z)) / (2 * d);
      const sz = (triangleHeight(g, x, z + d) - triangleHeight(g, x, z - d)) / (2 * d);
      const l = 127 / Math.hypot(sx, 1, sz);
      normal[k * 4] = -sx * l;
      normal[k * 4 + 1] = l;
      normal[k * 4 + 2] = -sz * l;
    }
  }
  const index = new Uint32Array(n * n * 6 + n * 4 * 6);
  let q = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * row + i;
      index[q++] = k; index[q++] = k + row; index[q++] = k + 1;
      index[q++] = k + 1; index[q++] = k + row; index[q++] = k + row + 1;
    }
  }
  const drop = Math.max(2, step * 0.12);
  let v = row * row;
  const skirt = (at: (i: number) => number, flip: boolean) => {
    for (let i = 0; i <= n; i++) {
      const k = at(i);
      position.set([position[k * 3]!, position[k * 3 + 1]! - drop, position[k * 3 + 2]!], (v + i) * 3);
      normal.set(normal.subarray(k * 4, k * 4 + 4), (v + i) * 4);
      if (i === n) continue;
      const [a, b, c, d] = [k, at(i + 1), v + i, v + i + 1];
      if (flip) index.set([a, c, b, b, c, d], q);
      else index.set([a, b, c, b, d, c], q);
      q += 6;
    }
    v += row;
  };
  skirt((i) => i, false);
  skirt((i) => n * row + i, true);
  skirt((i) => i * row, true);
  skirt((i) => i * row + n, false);
  return { position, normal, index, yMin: yMin - drop, yMax };
}

/** Land of a 2 km square for the distance. The triangles are grouped by chunk, so near chunks can leave the mesh. */
export interface FarGround {
  position: Float32Array;
  normal: Int8Array;
  index: Uint32Array;
  /** The same list as for the far buildings. The land has one shape for all distances. */
  blocks: Int32Array;
  yMin: number;
  yMax: number;
}

/** Whole chunks that lie inside the fine terrain grid. The outer land starts where they end. */
export function chunkRange(g: HeightGrid): { x0: number; x1: number; z0: number; z1: number } {
  return {
    x0: Math.ceil(g.x0 / CHUNK_SIZE), x1: Math.floor((g.x0 + (g.nx - 1) * g.step) / CHUNK_SIZE) - 1,
    z0: Math.ceil(g.z0 / CHUNK_SIZE), z1: Math.floor((g.z0 + (g.nz - 1) * g.step) / CHUNK_SIZE) - 1,
  };
}

const FAR_STEP = 50;

export function farGround(i: number, j: number, g: HeightGrid, coast: Float32Array): FarGround {
  const range = chunkRange(g);
  const parts: { cx: number; cz: number; mesh: ReturnType<typeof terrainMesh> }[] = [];
  const side = REGION_SIZE / CHUNK_SIZE;
  for (let cx = Math.max(range.x0, i * side); cx <= Math.min(range.x1, i * side + side - 1); cx++) {
    for (let cz = Math.max(range.z0, j * side); cz <= Math.min(range.z1, j * side + side - 1); cz++) {
      parts.push({ cx, cz, mesh: terrainMesh(cx * CHUNK_SIZE, cz * CHUNK_SIZE, CHUNK_SIZE, FAR_STEP, g) });
    }
  }
  const vertices = parts.reduce((n, p) => n + p.mesh.position.length / 3, 0);
  const indices = parts.reduce((n, p) => n + p.mesh.index.length, 0);
  const out: FarGround = {
    position: new Float32Array(vertices * 3), normal: new Int8Array(vertices * 4), index: new Uint32Array(indices), blocks: new Int32Array(parts.length * BLOCK), yMin: Infinity, yMax: -Infinity,
  };
  let v = 0, q = 0;
  for (const [k, { cx, cz, mesh }] of parts.entries()) {
    out.position.set(mesh.position, v * 3);
    out.normal.set(mesh.normal, v * 4);
    for (let n = 0; n < mesh.index.length; n++) out.index[q + n] = mesh.index[n]! + v;
    out.blocks.set([cx, cz, q, mesh.index.length, q, mesh.index.length, q, mesh.index.length], k * BLOCK);
    // At this step the slope from the quay into the sea would start on the land. Keep the level of the land up to
    // the coast; the shader cuts the ground there.
    for (let n = 0; n < mesh.position.length / 3; n++) {
      const x = out.position[(v + n) * 3]!, z = out.position[(v + n) * 3 + 2]!;
      const c = Math.round((x - g.x0) / g.step), r = Math.round((z - g.z0) / g.step);
      const at = r * g.nx + c;
      // Beaches and mud slope down in a natural way, only deep water beside a wall needs this.
      if (coast[at]! >= 0 || coast[at]! < -FAR_STEP || g.h[at]! > -2.5) continue;
      let best = -Infinity;
      for (let dz = -5; dz <= 5; dz++) {
        for (let dx = -5; dx <= 5; dx++) {
          if (c + dx < 0 || c + dx >= g.nx || r + dz < 0 || r + dz >= g.nz) continue;
          const o = at + dz * g.nx + dx;
          if (coast[o]! >= 0) best = Math.max(best, g.h[o]!);
        }
      }
      if (best > -Infinity) out.position[(v + n) * 3 + 1] = Math.max(out.position[(v + n) * 3 + 1]!, Math.min(best, 4) - 0.2);
    }
    v += mesh.position.length / 3;
    q += mesh.index.length;
    out.yMin = Math.min(out.yMin, mesh.yMin);
    out.yMax = Math.max(out.yMax, mesh.yMax);
  }
  return out;
}
