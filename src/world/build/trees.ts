/** Tree positions of a region: the mapped trees, and woods that are filled by code. */
import { GROUND, REGION_SIZE, type RegionData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { triangleHeight, type HeightGrid } from './heights';
import type { RegionIndex } from './city-index';
import type { Area } from './prepare';
import { insideRing } from './polygon';

/** x, ground height, z, tree height. */
export const TREE_STRIDE = 4;
export const TREE = { broadleaf: 0, conifer: 1, palm: 2, small: 3 } as const;

export interface TreeList {
  data: Float32Array;
  kind: Uint8Array;
}

export function regionTrees(region: RegionData, index: RegionIndex, areas: readonly Area[], height: HeightGrid): TreeList {
  const data: number[] = [];
  const kind: number[] = [];
  const add = (x: number, z: number, h: number, k: number) => {
    data.push(x, triangleHeight(height, x, z) - 0.1, z, h);
    kind.push(k);
  };
  const t = region.trees;
  for (let i = 0; i < t.count; i++) add(t.x[i]!, t.z[i]!, Math.max(1.5, t.height[i]!), t.kind[i]!);

  const x0 = region.i * REGION_SIZE, z0 = region.j * REGION_SIZE;
  const x1 = x0 + REGION_SIZE, z1 = z0 + REGION_SIZE;
  const mapped = new Set<number>();
  const cell = (x: number, z: number) => (Math.floor(x / 9) + 4096) * 8192 + Math.floor(z / 9) + 4096;
  for (let i = 0; i < t.count; i++) mapped.add(cell(t.x[i]!, t.z[i]!));
  for (const a of areas) {
    const wood = a.type === GROUND.wood;
    if (!wood && a.type !== GROUND.cemetery) continue;
    if (a.x1 < x0 || a.x0 > x1 || a.z1 < z0 || a.z0 > z1) continue;
    const step = wood ? 9 : 26;
    for (let gx = Math.floor(Math.max(a.x0, x0) / step); gx * step < Math.min(a.x1, x1); gx++) {
      for (let gz = Math.floor(Math.max(a.z0, z0) / step); gz * step < Math.min(a.z1, z1); gz++) {
        const r = hash2(gx, gz), r2 = hash2(gz, gx + 991);
        const x = (gx + 0.15 + r * 0.7) * step, z = (gz + 0.15 + r2 * 0.7) * step;
        if (x < x0 || x >= x1 || z < z0 || z >= z1 || mapped.has(cell(x, z))) continue;
        if (!insideRing(a.rings[0]!, x, z) || a.rings.slice(1).some((h) => insideRing(h, x, z)) || index.cover(x, z, null)) continue;
        const r3 = hash2(gx * 3 + 1, gz * 5 + 2);
        add(x, z, wood ? 6 + r3 * 8 : 4 + r3 * 6, r3 > 0.93 ? TREE.conifer : r3 < 0.18 ? TREE.small : TREE.broadleaf);
      }
    }
  }
  return { data: new Float32Array(data), kind: new Uint8Array(kind) };
}
