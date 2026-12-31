/** Quay walls, sea walls, piers and bridges as plain coloured geometry. */
import { CHUNK_SIZE, ROAD, ROAD_FLAG, type GroundData, type RoadData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { isMotor } from './city-index';
import type { Shore } from './lakes';
import type { SolidBuffer } from './solid-buffer';

type Height = (x: number, z: number) => number;

const STONE = 0x9a9488;
const COPING = 0xb8b2a5;
const CONCRETE = 0xa7a59f;
const RAIL = 0x5d6a72;
const TIMBER = 0x6d5a45;
const EARTH = 0x5f5a45;

/** Vertical wall with a coping stone along each wall line inside the chunk. Land is on the left of the line. */
export function quayWalls(out: SolidBuffer, walls: readonly Float32Array[], cx: number, cz: number, land: Height): void {
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  out.at(0, 0, 0);
  for (const line of walls) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const ax = line[i]!, az = line[i + 1]!, bx = line[i + 2]!, bz = line[i + 3]!;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (mx < x0 || mz < z0 || mx >= x0 + CHUNK_SIZE || mz >= z0 + CHUNK_SIZE) continue;
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      const tx = (bx - ax) / l, tz = (bz - az) / l;
      // The sea is on the right.
      const nx = -tz, nz = tx;
      const n = Math.max(1, Math.ceil(l / 12));
      for (let k = 0; k < n; k++) {
        const s0 = (l * k) / n, s1 = (l * (k + 1)) / n;
        const px = ax + tx * s0, pz = az + tz * s0, qx = ax + tx * s1, qz = az + tz * s1;
        // Take the land level a little behind the wall, where the ground is level.
        const h0 = land(px - nx * 2, pz - nz * 2) + 0.12, h1 = land(qx - nx * 2, qz - nz * 2) + 0.12;
        const tone = 0.92 + hash2(i + k, Math.round(ax)) * 0.14;
        const o = 0.12;
        out.paint(STONE, 0, tone);
        out.quad([qx + nx * o, -6, qz + nz * o], [px + nx * o, -6, pz + nz * o], [px + nx * o, h0 - 0.35, pz + nz * o], [qx + nx * o, h1 - 0.35, qz + nz * o]);
        out.paint(COPING, 0, tone);
        const e = 0.22, b = 0.75;
        out.quad([qx + nx * e, h1 - 0.38, qz + nz * e], [px + nx * e, h0 - 0.38, pz + nz * e], [px + nx * e, h0, pz + nz * e], [qx + nx * e, h1, qz + nz * e]);
        out.quad([qx + nx * e, h1, qz + nz * e], [px + nx * e, h0, pz + nz * e], [px - nx * b, h0, pz - nz * b], [qx - nx * b, h1, qz - nz * b]);
        out.quad([px - nx * b, h0 - 0.5, pz - nz * b], [qx - nx * b, h1 - 0.5, qz - nz * b], [qx - nx * b, h1, qz - nz * b], [px - nx * b, h0, pz - nz * b]);
      }
    }
  }
}

/**
 * The bank between the ground and the water of a lake. The ground is cut along the edge of the lake and the water lies
 * lower, so without a bank the sky shows between them.
 */
export function lakeBanks(out: SolidBuffer, shores: readonly Shore[], cx: number, cz: number, land: Height): void {
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  out.at(0, 0, 0);
  for (const { lines, level, stone } of shores) {
    const low = level - 0.35;
    for (const line of lines) {
      const across = corners(line);
      for (let i = 0; i + 3 < line.length; i += 2) {
        const ax = line[i]!, az = line[i + 1]!, bx = line[i + 2]!, bz = line[i + 3]!;
        const l = Math.hypot(bx - ax, bz - az);
        if (l < 0.05) continue;
        const n = Math.max(1, Math.ceil(l / 3.5));
        for (let k = 0; k < n; k++) {
          const s0 = k / n, s1 = (k + 1) / n;
          const px = ax + (bx - ax) * s0, pz = az + (bz - az) * s0, qx = ax + (bx - ax) * s1, qz = az + (bz - az) * s1;
          const mx = (px + qx) / 2, mz = (pz + qz) / 2;
          if (mx < x0 || mz < z0 || mx >= x0 + CHUNK_SIZE || mz >= z0 + CHUNK_SIZE) continue;
          const h0 = Math.max(low + 0.2, land(px, pz) + 0.05), h1 = Math.max(low + 0.2, land(qx, qz) + 0.05);
          if (Math.max(h0, h1) < level - 0.1) continue;
          // Towards the water, which is on the right. At a corner both sides share one direction, so no gap opens there.
          const nx = (bz - az) / -l, nz = (bx - ax) / l;
          const [ux, uz] = k ? [nx, nz] : [across[i]!, across[i + 1]!];
          const [vx, vz] = k < n - 1 ? [nx, nz] : [across[i + 2]!, across[i + 3]!];
          const p = (d: number, y: number): [number, number, number] => [px + ux * d, y, pz + uz * d];
          const q = (d: number, y: number): [number, number, number] => [qx + vx * d, y, qz + vz * d];
          const tone = 0.92 + hash2(i + k, Math.round(ax)) * 0.14;
          if (stone) {
            out.paint(STONE, 0, tone);
            out.quad(q(0.12, low), p(0.12, low), p(0.12, h0 - 0.1), q(0.12, h1 - 0.1));
            out.paint(COPING, 0, tone);
            out.quad(q(0.2, h1 - 0.14), p(0.2, h0 - 0.14), p(0.2, h0), q(0.2, h1));
            out.quad(q(0.2, h1), p(0.2, h0), p(-0.5, h0), q(-0.5, h1));
          } else {
            // The slope begins well under the ground, which is cut up to half a metre beside the line.
            out.paint(EARTH, 0, tone);
            out.quad(q(0.2 + Math.max(0, h1 - level) * 0.8, low), p(0.2 + Math.max(0, h0 - level) * 0.8, low), p(-0.9, Math.max(h0, land(px - ux * 0.9, pz - uz * 0.9)) - 0.02), q(-0.9, Math.max(h1, land(qx - vx * 0.9, qz - vz * 0.9)) - 0.02));
          }
        }
      }
    }
  }
}

/** For each point of a closed line: the direction to its right, as long as both sides of the corner need it. */
function corners(line: ArrayLike<number>): Float32Array {
  const n = line.length / 2 - 1, out = new Float32Array(line.length), side = new Float32Array(line.length);
  for (let i = 0; i < n; i++) {
    const ex = line[i * 2 + 2]! - line[i * 2]!, ez = line[i * 2 + 3]! - line[i * 2 + 1]!, l = Math.hypot(ex, ez) || 1;
    side[i * 2] = -ez / l;
    side[i * 2 + 1] = ex / l;
  }
  for (let i = 0; i <= n; i++) {
    const a = ((i + n - 1) % n) * 2, b = (i % n) * 2;
    const x = side[a]! + side[b]!, z = side[a + 1]! + side[b + 1]!;
    // A sharp corner would throw its point far away.
    const k = 1 / Math.max(0.6, 1 + side[a]! * side[b]! + side[a + 1]! * side[b + 1]!);
    out[i * 2] = x * k;
    out[i * 2 + 1] = z * k;
  }
  return out;
}

/** Armour stones along rocky shores (coast kind 3). */
export function rocks(out: SolidBuffer, ground: GroundData, cx: number, cz: number, land: Height): void {
  const { start, xs, zs } = ground.coast;
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  for (let c = 0; c < ground.coastKind.length; c++) {
    if (ground.coastKind[c] !== 3) continue;
    for (let k = start[c]!; k < start[c + 1]! - 1; k++) {
      const l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) || 1;
      for (let d = 0; d < l; d += 1.7) {
        for (let r = 0; r < 3; r++) {
          const h = hash2(k * 7 + r, Math.round(d * 10)), h2 = hash2(k * 3 + r, Math.round(d * 7) + 9);
          const off = -1 + r * 1.9 + h;
          const x = xs[k]! + ((xs[k + 1]! - xs[k]!) / l) * d - ((zs[k + 1]! - zs[k]!) / l) * off;
          const z = zs[k]! + ((zs[k + 1]! - zs[k]!) / l) * d + ((xs[k + 1]! - xs[k]!) / l) * off;
          if (x < x0 || z < z0 || x >= x0 + CHUNK_SIZE || z >= z0 + CHUNK_SIZE) continue;
          boulder(out, x, land(x, z) + 0.1, z, 0.7 + h2 * 0.7, h);
        }
      }
    }
  }
}

function boulder(out: SolidBuffer, x: number, y: number, z: number, size: number, r: number): void {
  out.at(x, y, z, r * 6.28, size).paint(0x8b8880, 0, 0.8 + r * 0.3);
  const a = 0.6 + r * 0.4, b = 0.9 - r * 0.3;
  const top = [[-a * 0.6, 0.7, b * 0.5], [a * 0.7, 0.62 + r * 0.2, b * 0.4], [a * 0.5, 0.75, -b * 0.6], [-a * 0.5, 0.6, -b * 0.5]] as const;
  const low = [[-a, -0.4, b], [a, -0.4, b * 0.9], [a * 0.9, -0.4, -b], [-a, -0.4, -b * 0.8]] as const;
  out.quad(top[0], top[1], top[2], top[3]);
  for (let i = 0; i < 4; i++) out.quad(low[i]!, low[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!);
}

/** Half width of a bridge deck with its pavements. */
export function deckHalf(roads: RoadData, e: number): number {
  const cls = roads.cls[e]!;
  return roads.width[e]! / 2 + (isMotor(cls) && cls !== ROAD.service ? 1.8 : 0.35);
}

/** Decks, sides, parapets and columns of the bridges whose first point is inside the chunk. */
export function bridges(out: SolidBuffer, roads: RoadData, edges: readonly number[], deck: Float32Array, ground: Height): void {
  const { start, xs, zs } = roads.lines;
  out.at(0, 0, 0);
  for (const e of edges) {
    if (!(roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp)) || Number.isNaN(deck[start[e]!]!)) continue;
    const cls = roads.cls[e]!;
    const motor = isMotor(cls);
    const timber = !motor && cls !== ROAD.rail && hash2(e, 3) < 0.35;
    const half = deckHalf(roads, e);
    const ramp = (roads.flags[e]! & ROAD_FLAG.ramp) !== 0;
    const depth = motor || cls === ROAD.rail ? 0.9 : 0.35;
    const surface = motor ? 0x5e5f62 : timber ? 0x8a7458 : 0x9d978b;
    // One list of cross sections with mitred sides.
    const L: number[][] = [];
    const R: number[][] = [];
    const from = start[e]!, to = start[e + 1]!;
    const sections: [number, number, number, number, number][] = [];
    for (let k = from; k < to; k++) {
      const p = Math.max(from, k - 1), q = Math.min(to - 1, k + 1);
      const dx = xs[q]! - xs[p]!, dz = zs[q]! - zs[p]!;
      const l = Math.hypot(dx, dz) || 1;
      sections.push([xs[k]!, deck[k]!, zs[k]!, -dz / l, dx / l]);
      if (k + 1 < to) {
        // Extra sections keep a raised middle smooth.
        const m = Math.floor(Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!) / 14);
        const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!, el = Math.hypot(ex, ez) || 1;
        for (let i = 1; i <= m; i++) {
          const t = i / (m + 1);
          sections.push([xs[k]! + ex * t, deck[k]! + (deck[k + 1]! - deck[k]!) * t, zs[k]! + ez * t, -ez / el, ex / el]);
        }
      }
    }
    for (const [x, y, z, nx, nz] of sections) {
      L.push([x - nx * half, y + 0.04, z - nz * half]);
      R.push([x + nx * half, y + 0.04, z + nz * half]);
    }
    const above = (k: number) => Math.max(...[k, k + 1].map((i) => sections[i]![1] - ground(sections[i]![0], sections[i]![2])));
    let s = 0;
    for (let k = 0; k + 1 < sections.length; k++) {
      // Most of a ramp road lies on the ground.
      if (ramp && above(k) < 0.12) continue;
      const l0 = L[k]!, l1 = L[k + 1]!, r0 = R[k]!, r1 = R[k + 1]!;
      const low = (p: number[], d: number) => [p[0]!, p[1]! - d, p[2]!];
      const up = (p: number[], d: number) => [p[0]!, p[1]! + d, p[2]!];
      out.paint(surface).quad(l0, r0, r1, l1);
      out.paint(timber ? TIMBER : CONCRETE, 0, 0.92);
      out.quad(low(l1, depth), low(r1, depth), low(r0, depth), low(l0, depth));
      out.quad(r0, low(r0, depth), low(r1, depth), r1);
      out.quad(l1, low(l1, depth), low(l0, depth), l0);
      const length = Math.hypot(l1[0]! - l0[0]!, l1[2]! - l0[2]!);
      if (ramp && above(k) < 0.5) {
        // No railing at the foot of a ramp.
      } else if (cls === ROAD.rail) {
        // The railway draws its own walls (src/rail/bed.ts): one here would stand in the way of the trains.
      } else if (motor) {
        // Solid parapet, seen from both sides.
        const h = 0.95;
        out.paint(CONCRETE, 0, 1.02);
        for (const [a, b] of [[l0, l1], [r1, r0]] as const) {
          const [nx, nz] = inward(a, b);
          const a2 = [a[0]! + nx * 0.25, a[1]!, a[2]! + nz * 0.25], b2 = [b[0]! + nx * 0.25, b[1]!, b[2]! + nz * 0.25];
          out.quad(b, a, up(a, h), up(b, h));
          out.quad(a2, b2, up(b2, h), up(a2, h));
          out.quad(up(b, h), up(a, h), up(a2, h), up(b2, h));
        }
      } else {
        out.paint(timber ? TIMBER : RAIL);
        for (const [a, b] of [[l0, l1], [r0, r1]] as const) {
          out.bar(a[0]!, a[1]! + 1.05, a[2]!, b[0]!, b[1]! + 1.05, b[2]!, 0.04);
          out.bar(a[0]!, a[1]! + 0.55, a[2]!, b[0]!, b[1]! + 0.55, b[2]!, 0.025);
          for (let d = 0; d < length; d += 2.2) {
            const t = d / length;
            const x = a[0]! + (b[0]! - a[0]!) * t, y = a[1]! + (b[1]! - a[1]!) * t, z = a[2]! + (b[2]! - a[2]!) * t;
            out.bar(x, y, z, x, y + 1.05, z, 0.03);
          }
        }
      }
      // Columns where the ground is well below the deck.
      s += length;
      if (s > (motor ? 22 : 12)) {
        s = 0;
        const [x, y, z, nx, nz] = sections[k + 1]!;
        const g = ground(x, z);
        if (y - depth - g > 2.2) {
          out.paint(timber ? TIMBER : CONCRETE, 0, 0.88);
          const r = motor ? 0.55 : 0.18;
          const spread = motor ? [-half * 0.55, half * 0.55] : [-half * 0.7, half * 0.7];
          for (const d of spread) out.tube(x + nx * d, z + nz * d, g - 1, y - depth + 0.05, r, r, 8, false);
          if (motor) out.bar(x - nx * half * 0.8, y - depth - 0.3, z - nz * half * 0.8, x + nx * half * 0.8, y - depth - 0.3, z + nz * half * 0.8, 0.4);
        }
      }
    }
  }
}

/** Unit vector to the right of a to b on the map, which is the inside for the left side of the deck. */
function inward(a: readonly number[], b: readonly number[]): [number, number] {
  const dx = b[0]! - a[0]!, dz = b[2]! - a[2]!;
  const l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
}
