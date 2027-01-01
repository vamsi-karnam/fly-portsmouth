/** Land outside the city map: hills and coast from the coarse height grid, with soft colours for the haze. */
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type Points } from 'three';
import { CHUNK_SIZE, type TerrainData } from '../core/city';
import { Rng } from '../core/rng';
import { shared } from './atmosphere';
import { chunkRange } from './build/ground';
import { outerLandMaterial } from './materials';
import { LAMP_STRIDE } from './build/prepare';
import { lampGlow } from './render/glow';

const STEP = 200;

type Place = (x: number, z: number) => boolean;

/** The part of an area that its own fine map covers. */
function mapped(terrain: TerrainData): Place & { x0: number; x1: number; z0: number; z1: number } {
  const r = chunkRange(terrain);
  const inner = { x0: r.x0 * CHUNK_SIZE, x1: (r.x1 + 1) * CHUNK_SIZE, z0: r.z0 * CHUNK_SIZE, z1: (r.z1 + 1) * CHUNK_SIZE };
  return Object.assign((x: number, z: number) => x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1, inner);
}

/** Ground that the coarse grid of Hayling Island shows instead of the one of Portsmouth. Its west side joins on, see tools/citydata/far.py. */
const beyond = (far: TerrainData['far']): Place => (x, z) => x >= far.x0 && z < far.z0 + (far.nz - 1) * far.step;

/**
 * "other" is the terrain of the second area. Portsmouth leaves its ground out. With "joins" this is the second area itself: it
 * goes on at its west side, where it meets Portsmouth.
 */
export function outerLand(terrain: TerrainData, other: TerrainData | null = null, joins = false): Group {
  const group = new Group();
  group.name = 'outer land';
  const material = (look ??= outerLandMaterial());
  const f = terrain.far;
  const skip = Math.max(1, Math.round(STEP / f.step));
  const step = f.step * skip;
  const nx = Math.floor((f.nx - 1) / skip) + 1;
  const nz = Math.floor((f.nz - 1) / skip) + 1;
  const inside = mapped(terrain), inner = inside;
  const gone = other && beyond(other.far);
  const height = (i: number, j: number) => {
    const x = f.x0 + i * step, z = f.z0 + j * step;
    const h = f.h[j * skip * f.nx + i * skip]!;
    // The land sinks a little below the city map where both overlap, and slopes into the haze at the outer edge.
    const edge = Math.min(joins ? nx : i, j, nx - 1 - i, nz - 1 - j);
    return inside(x, z) ? h - 6 : edge === 0 ? -30 : h < 0.4 ? h - 1.5 : h;
  };
  // Tiles, so the parts behind the camera cost nothing.
  const tile = 20;
  for (let tj = 0; tj < nz - 1; tj += tile) {
    for (let ti = 0; ti < nx - 1; ti += tile) {
      const w = Math.min(tile, nx - 1 - ti), h = Math.min(tile, nz - 1 - tj);
      const position = new Float32Array((w + 1) * (h + 1) * 3);
      const index: number[] = [];
      let top = -Infinity;
      for (let j = 0; j <= h; j++) {
        for (let i = 0; i <= w; i++) {
          const y = height(ti + i, tj + j);
          position.set([f.x0 + (ti + i) * step, y, f.z0 + (tj + j) * step], (j * (w + 1) + i) * 3);
          top = Math.max(top, y);
        }
      }
      if (top < -0.5) continue;
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const x = f.x0 + (ti + i) * step, z = f.z0 + (tj + j) * step;
          if (gone?.(x, z)) continue;
          // Cells that lie fully under the city map are left out.
          if (inside(x, z) && inside(x + step, z + step) && x - step > inner.x0 && z - step > inner.z0 && x + 2 * step < inner.x1 && z + 2 * step < inner.z1) continue;
          const k = j * (w + 1) + i;
          index.push(k, k + w + 1, k + 1, k + 1, k + w + 1, k + w + 2);
        }
      }
      if (!index.length) continue;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(position, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new Mesh(g, material);
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 72;
      group.add(mesh);
    }
  }
  return group;
}

let look: Material | null = null;

/**
 * Street lamps of the towns across the water, where the shader of the land paints a town. The second area adds only those that lie
 * further away than the land of the first one, so no light jumps when it comes.
 */
export function townLights(terrain: TerrainData, first: TerrainData | null = null): Points {
  const inside = mapped(terrain), limit = first ? first.far.x0 + (first.far.nx - 1) * first.far.step : -Infinity;
  const f = terrain.far;
  const rng = new Rng(2207);
  const { data, width } = shared.uNoise.value!.image as { data: Uint8Array; width: number };
  const lamps: number[] = [];
  for (let k = 0; k < 16_000 && lamps.length < 4200 * LAMP_STRIDE; k++) {
    const i = rng.next() * (f.nx - 1), j = rng.next() * (f.nz - 1);
    const x = f.x0 + i * f.step, z = f.z0 + j * f.step;
    const h = f.h[Math.round(j) * f.nx + Math.round(i)]!;
    if (h < 1 || h > 50 || x < limit || inside(x, z)) continue;
    const u = Math.floor(wrap(x * 0.00041 + 0.2) * width), v = Math.floor(wrap(z * 0.00041 + 0.2) * width);
    if (data[(v * width + u) * 4]! / 255 < 0.53) continue;
    const at = lamps.length;
    for (let s = 0; s < LAMP_STRIDE; s++) lamps.push(0);
    lamps[at] = x;
    lamps[at + 1] = h + 2;
    lamps[at + 2] = z;
    lamps[at + 3] = 7;
  }
  const count = lamps.length / LAMP_STRIDE;
  return lampGlow({ count, data: new Float32Array(lamps), kind: new Uint8Array(count) });
}

/** True for the place of a lamp that now lies in the fine map of an area. */
export const underMap = (terrain: TerrainData): Place => mapped(terrain);

const wrap = (t: number) => t - Math.floor(t);
