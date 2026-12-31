/** Lakes and ponds: flat water that keeps its own level, whatever the tide does, and the shore around it. */
import { GROUND } from '../../core/city';
import { NATURAL } from './ground-colours';
import { triangleHeight, type HeightGrid } from './heights';
import { insideRing, offsetRing, reversed, signedArea, triangulate, type Ring } from './polygon';
import { waterLines, type Area } from './prepare';

export interface Lake {
  area: Area;
  /** The outer edge, water inside, counter-clockwise from above. */
  ring: Ring;
  level: number;
}

export interface LakeMesh {
  position: Float32Array;
  index: Uint32Array;
  /** For the queries: number of points, level, then the ring. One after the other. */
  rings: Float32Array;
}

/** The edge of one lake, for the bank between the ground and the water. */
export interface Shore {
  /** Closed lines with the land on the left. */
  lines: Float32Array[];
  level: number;
  /** A canal between pavements has a stone edge, a pond in a park has a slope of earth. */
  stone: boolean;
}

export function findLakes(areas: readonly Area[], coast: Float32Array, grid: HeightGrid): Lake[] {
  const out: Lake[] = [];
  for (const area of areas) {
    if (area.type !== GROUND.lake) continue;
    let ring: Ring = Array.from(area.rings[0]!);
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
    out.push({ area, ring, level: heights[Math.floor(heights.length * 0.2)]! - 0.12 });
  }
  return out;
}

export function lakeMesh(lakes: readonly Lake[]): LakeMesh {
  const position: number[] = [];
  const index: number[] = [];
  const rings: number[] = [];
  for (const { ring, level } of lakes) {
    rings.push(ring.length / 2, level, ...ring);
    // The surface goes a little under the shore, so the cut edge of the ground never shows a gap.
    const wide = offsetRing(ring, () => 0.8);
    const base = position.length / 3;
    for (let i = 0; i < wide.length; i += 2) position.push(wide[i]!, level, wide[i + 1]!);
    for (const t of triangulate(wide)) index.push(base + t);
  }
  return { position: new Float32Array(position), index: new Uint32Array(index), rings: new Float32Array(rings) };
}

/** How far outside the edge the ground tells what kind of place this is, metres. */
const BESIDE = 2.5;

export function shoresOf(lakes: readonly Lake[], areas: readonly Area[]): Shore[] {
  return lakes.map(({ area, ring, level }) => {
    const near = areas.filter((a) => a !== area && a.x1 > area.x0 - BESIDE && a.x0 < area.x1 + BESIDE && a.z1 > area.z0 - BESIDE && a.z0 < area.z1 + BESIDE);
    const beside = offsetRing(ring, () => BESIDE);
    let natural = 0;
    for (let i = 0; i < beside.length; i += 2) {
      // The last area that covers a point is the one that is painted.
      let type: number = GROUND.urban;
      for (const a of near) if (insideRing(a.rings[0]!, beside[i]!, beside[i + 1]!)) type = a.type;
      natural += NATURAL[type] ?? 0.2;
    }
    return { lines: waterLines(area), level, stone: natural < beside.length * 0.2 };
  });
}
