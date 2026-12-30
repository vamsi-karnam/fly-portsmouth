/** Land outside the city map: hills and coast from the coarse height grid, with soft colours for the haze. */
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { CHUNK_SIZE, type TerrainData } from '../core/city';
import { chunkRange } from './build/ground';
import { outerLandMaterial } from './materials';

const STEP = 200;

export function outerLand(terrain: TerrainData): Group {
  const group = new Group();
  group.name = 'outer land';
  const material = outerLandMaterial();
  const f = terrain.far;
  const skip = Math.max(1, Math.round(STEP / f.step));
  const step = f.step * skip;
  const nx = Math.floor((f.nx - 1) / skip) + 1;
  const nz = Math.floor((f.nz - 1) / skip) + 1;
  const r = chunkRange(terrain);
  const inner = { x0: r.x0 * CHUNK_SIZE, x1: (r.x1 + 1) * CHUNK_SIZE, z0: r.z0 * CHUNK_SIZE, z1: (r.z1 + 1) * CHUNK_SIZE };
  const inside = (x: number, z: number) => x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1;
  const height = (i: number, j: number) => {
    const x = f.x0 + i * step, z = f.z0 + j * step;
    const h = f.h[j * skip * f.nx + i * skip]!;
    // The land sinks a little below the city map where both overlap, and slopes into the haze at the outer edge.
    const edge = Math.min(i, j, nx - 1 - i, nz - 1 - j);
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
