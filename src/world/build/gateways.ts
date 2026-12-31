import { BUILDING, ROAD, ROAD_FLAG, type RoadData } from '../../core/city';
import type { Building, RegionIndex } from './city-index';
import { insideRing } from './polygon';
import type { SolidBuffer } from './solid-buffer';

const FRAME = 0x8d8a84;
/** The passage is a flat picture: road, two walls and ceiling run back to the far end. */
const INSIDE = { road: 0x3d3e41, wall: 0x2b2c30, ceiling: 0x1b1c1f, end: 0x474b51 } as const;
const LAMP = 0xffe0b0;
/** A double-decker bus is 4.3 m high. */
const CLEAR = 4.9;
/** Shorter pieces are corners of houses that the street only touches. */
const LEAST = 3;
const STEP = 1.5;

/**
 * A few streets run through a building: below the student halls at Isambard Brunel Road, for example. The outlines of the map have
 * no opening there. This sets a frame with a dark passage on the wall wherever a street goes in or comes out.
 */
export function gateways(out: SolidBuffer, roads: RoadData, edges: readonly number[], index: RegionIndex, height: (x: number, z: number) => number): number {
  const { start, xs, zs } = roads.lines;
  /** x and z of all openings. The outlines of a hall and of its tower can share a wall. */
  const made: number[] = [];
  for (const e of edges) {
    const cls = roads.cls[e]!;
    if (!(cls <= ROAD.residential || cls === ROAD.livingStreet) || roads.flags[e]! & (ROAD_FLAG.tunnel | ROAD_FLAG.bridge | ROAD_FLAG.noMotor)) continue;
    let inside = 0;
    const covered = new Set<Building>();
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!, l = Math.hypot(dx, dz);
      for (let s = STEP / 2; s < l; s += STEP) {
        const b = index.cover(xs[k]! + (dx * s) / l, zs[k]! + (dz * s) / l, null);
        if (!b || b.type === BUILDING.canopy) continue;
        inside += STEP;
        covered.add(b);
      }
    }
    if (inside < LEAST) continue;
    for (const b of covered) {
      const p = b.ring;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const ax = xs[k]!, az = zs[k]!, dx = xs[k + 1]! - ax, dz = zs[k + 1]! - az, l = Math.hypot(dx, dz) || 1;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const px = p[j]!, pz = p[j + 1]!, ex = p[i]! - px, ez = p[i + 1]! - pz, long = Math.hypot(ex, ez);
          const d = dx * ez - dz * ex;
          if (Math.abs(d) < 1e-6 || long < 2.6) continue;
          const t = ((px - ax) * ez - (pz - az) * ex) / d, u = ((px - ax) * dz - (pz - az) * dx) / d;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const x = ax + dx * t, z = az + dz * t;
          let nx = -ez / long, nz = ex / long;
          if (insideRing(p, x + nx * 0.05, z + nz * 0.05)) {
            nx = -nx;
            nz = -nz;
          }
          // Another building in front of this wall: the opening goes into that one.
          const front = index.cover(x + nx * 0.5, z + nz * 0.5, b);
          if (front) {
            if (front.type !== BUILDING.canopy) covered.add(front);
            continue;
          }
          // The opening is as wide as the street, also when the street meets the wall at an angle, but it ends before the corner.
          const straight = Math.max(0.5, Math.abs(dx * nx + dz * nz) / l), half = (roads.width[e]! / 2 + 0.5) / straight;
          const sign = -nz * ex + nx * ez > 0 ? 1 : -1, at = u * long;
          const [near, far] = sign > 0 ? [at, long - at] : [long - at, at];
          const x0 = -Math.min(half, near - 0.2), x1 = Math.min(half, far - 0.2), top = Math.min(CLEAR, b.eaves + b.base - height(x, z) - 0.5);
          if (x1 - x0 < 2.4 || top < 2.5) continue;
          if (made.some((v, q) => q % 2 === 0 && Math.hypot(v - x, made[q + 1]! - z) < 1.5)) continue;
          frame(out.at(x, height(x, z), z, Math.atan2(nx, -nz)), x0, x1, top);
          made.push(x, z);
        }
      }
    }
  }
  return made.length / 2;
}

/** Local frame: the wall is at z = 0, and the street comes from -z. */
function frame(out: SolidBuffer, x0: number, x1: number, top: number): void {
  const mid = (x0 + x1) / 2, wide = x1 - x0, deep = 0.55;
  const low = -0.3, a = mid - wide * 0.2, b = mid + wide * 0.2, y0 = top * 0.22, y1 = top * 0.62, z = -0.1;
  out.paint(INSIDE.road).quad([x1, low, z], [x0, low, z], [a, y0, z], [b, y0, z]);
  out.paint(INSIDE.wall).quad([x0, low, z], [x0, top, z], [a, y1, z], [a, y0, z]);
  out.quad([x1, top, z], [x1, low, z], [b, y0, z], [b, y1, z]);
  out.paint(INSIDE.ceiling).quad([x0, top, z], [x1, top, z], [b, y1, z], [a, y1, z]);
  out.paint(INSIDE.end).quad([b, y0, z], [a, y0, z], [a, y1, z], [b, y1, z]);
  out.paint(FRAME);
  for (const x of [x0 - 0.15, x1 + 0.15]) out.box(x, top / 2 - 0.15, -deep / 2, 0.3, top + 0.3, deep);
  out.box(mid, top + 0.2, -deep / 2, wide + 0.6, 0.4, deep, true);
  out.paint(LAMP, 0.75);
  out.box(mid, top - 0.06, -0.3, wide * 0.55, 0.08, 0.14, true);
}
