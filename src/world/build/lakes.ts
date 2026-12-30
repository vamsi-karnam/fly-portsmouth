/** Flat water surfaces of lakes and ponds. Each keeps its own level, the tide does not change them. */
import { GROUND } from '../../core/city';
import { triangleHeight, type HeightGrid } from './heights';
import { offsetRing, reversed, signedArea, triangulate } from './polygon';
import type { Area } from './prepare';

export interface LakeMesh {
  position: Float32Array;
  index: Uint32Array;
  /** For the queries: number of points, level, then the ring. One after the other. */
  rings: Float32Array;
}

export function lakes(areas: readonly Area[], coast: Float32Array, grid: HeightGrid): LakeMesh {
  const position: number[] = [];
  const index: number[] = [];
  const rings: number[] = [];
  for (const a of areas) {
    if (a.type !== GROUND.lake) continue;
    let ring = Array.from(a.rings[0]!);
    if (ring.length < 6) continue;
    if (signedArea(ring) > 0) ring = reversed(ring);
    const heights: number[] = [];
    let sea = 0;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i]!, z = ring[i + 1]!;
      heights.push(triangleHeight(grid, x, z));
      const k = Math.round((z - grid.z0) / grid.step) * grid.nx + Math.round((x - grid.x0) / grid.step);
      if ((coast[k] ?? 1) < 0) sea++;
    }
    // Water that is part of the sea follows the tide, it is not a lake.
    if (sea > heights.length / 2) continue;
    heights.sort((p, q) => p - q);
    const level = heights[Math.floor(heights.length * 0.2)]! - 0.12;
    rings.push(ring.length / 2, level, ...ring);
    // The surface goes a little under the shore, so the cut edge of the ground never shows a gap.
    const wide = offsetRing(ring, () => 0.8);
    const base = position.length / 3;
    for (let i = 0; i < wide.length; i += 2) position.push(wide[i]!, level, wide[i + 1]!);
    for (const t of triangulate(wide)) index.push(base + t);
  }
  return { position: new Float32Array(position), index: new Uint32Array(index), rings: new Float32Array(rings) };
}
