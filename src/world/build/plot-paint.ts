/**
 * Gardens in the ground picture: lawns, patios, paths and drives with straight borders, and a thin line with a soft shade
 * under each wall, fence and hedge. From the height where the gull flies most, this picture is the garden.
 */
import { GROUND } from '../../core/city';
import { hash2 } from '../../core/rng';
import { COVER, EDGE, THING, type Edge, type Plot } from './plots';
import type { Grid } from './raster';

/** Red, green, blue (sRGB) and how natural the ground is: 0 = slabs, 0.55 = pebbles, 1 = grass. See groundMaterial(). */
type Tone = readonly [number, number, number, number];

const TONES: Record<number, readonly Tone[]> = {
  [COVER.lawn]: [[106, 129, 69, 1], [114, 135, 75, 1], [97, 118, 62, 1], [122, 131, 80, 1], [107, 123, 73, 0.95]],
  [COVER.slabs]: [[158, 151, 139, 0], [146, 143, 138, 0], [168, 156, 138, 0], [134, 130, 124, 0]],
  [COVER.gravel]: [[164, 151, 128, 0.55], [148, 145, 140, 0.55], [176, 158, 126, 0.55]],
  [COVER.soil]: [[104, 88, 66, 0.92], [112, 98, 74, 0.9], [98, 96, 62, 0.95]],
  [COVER.concrete]: [[132, 129, 122, 0.12], [122, 119, 113, 0.12], [142, 137, 127, 0.12]],
  [COVER.tiles]: [[124, 74, 60, 0], [104, 92, 86, 0], [138, 96, 78, 0], [94, 90, 90, 0]],
  [COVER.drive]: [[134, 104, 90, 0], [122, 116, 110, 0], [142, 122, 104, 0], [104, 102, 102, 0.1]],
  [COVER.deck]: [[136, 110, 80, 0.12], [120, 104, 84, 0.12]],
};
const BED: Tone = [96, 88, 62, 0.92];
const tone = (cover: number, r: number): Tone => {
  const list = TONES[cover]!;
  return list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
};

/** The pixel in work. */
const now = new Float64Array(4);
const start = (t: Tone) => {
  now[0] = t[0]; now[1] = t[1]; now[2] = t[2]; now[3] = t[3];
};
/** Lays another ground over it. "q" is the distance to its border in pixels plus one half, positive inside. */
const lay = (t: Tone, q: number) => {
  if (q <= 0) return;
  const m = q > 1 ? 1 : q;
  now[0]! += (t[0] - now[0]!) * m; now[1]! += (t[1] - now[1]!) * m; now[2]! += (t[2] - now[2]!) * m; now[3]! += (t[3] - now[3]!) * m;
};

export function paintPlots(g: Grid, pixels: Uint8Array, kinds: Uint8Array, plots: readonly Plot[]): void {
  const { mpp, w } = g;
  const xe = g.x0 + w * mpp, ze = g.z0 + g.h * mpp;
  const soft = 1 / mpp;
  // The winner of shared ground comes last.
  const order = plots.filter((p) => {
    const reach = Math.max(p.front0, p.front1, -p.back0, -p.back1) + p.u1 - p.u0;
    return p.x + reach > g.x0 && p.x - reach < xe && p.z + reach > g.z0 && p.z - reach < ze;
  }).sort((a, b) => a.rank - b.rank);
  for (const p of order) {
    const h = (k: number) => hash2(p.seed, k);
    const back = tone(p.back, h(100)), patio = tone(h(101) < 0.75 ? COVER.slabs : COVER.concrete, h(102)), front = tone(p.front, h(103));
    const drive = tone(h(104) < 0.7 ? COVER.drive : COVER.concrete, h(105)), walk = tone(COVER.slabs, h(106));
    const beds = p.back === COVER.lawn && h(107) < 0.6 ? 0.35 + h(108) * 0.5 : 0;
    const lawn = p.front === COVER.lawn;
    const door = p.w0 + (h(56) < 0.5 ? 0.45 : p.w1 - p.w0 - 1.45);
    const wide = p.u1 - p.u0;
    // The patio goes along the side of the rear wing.
    const patioEnd = p.rear - p.patio, sideEnd = Math.min(patioEnd, p.wing);
    const pathAt = p.path < 0 ? p.u0 + 0.25 + beds : p.u1 - 1.05 - beds;
    const lo = Math.min(p.back0, p.back1), hi = Math.max(p.front0, p.front1);
    // Corners, to find the rows of pixels.
    let za = Infinity, zb = -Infinity;
    for (let c = 0; c < 4; c++) {
      const z = p.z + p.tz * (c & 1 ? p.u1 : p.u0) + p.nz * (c & 2 ? hi : lo);
      za = Math.min(za, z); zb = Math.max(zb, z);
    }
    const ya = Math.max(0, Math.floor((za - g.z0) / mpp - 0.5)), yb = Math.min(g.h - 1, Math.ceil((zb - g.z0) / mpp));
    const margin = mpp * 0.5;
    for (let y = ya; y <= yb; y++) {
      const dz = g.z0 + (y + 0.5) * mpp - p.z;
      // Part of the row inside the frame: |u| and |v| are straight lines along the row.
      let from = -Infinity, to = Infinity;
      const cu = dz * p.tz, cv = dz * p.nz;
      if (Math.abs(p.tx) > 1e-6) {
        const a = (p.u0 - margin - cu) / p.tx, b = (p.u1 + margin - cu) / p.tx;
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
      } else if (cu < p.u0 - margin || cu > p.u1 + margin) continue;
      if (Math.abs(p.nx) > 1e-6) {
        const a = (lo - margin - cv) / p.nx, b = (hi + margin - cv) / p.nx;
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
      } else if (cv < lo - margin || cv > hi + margin) continue;
      const xa = Math.max(0, Math.ceil((from + p.x - g.x0) / mpp - 0.5)), xb = Math.min(w - 1, Math.floor((to + p.x - g.x0) / mpp - 0.5));
      for (let x = xa; x <= xb; x++) {
        const i = y * w + x, kind = kinds[i]!;
        if (kind !== GROUND.garden && kind !== GROUND.urban && kind !== GROUND.grass) continue;
        const dx = g.x0 + (x + 0.5) * mpp - p.x;
        const u = dx * p.tx + cu, v = dx * p.nx + cv;
        // Under the house nobody sees the ground.
        if (v < -mpp && v > p.rear + mpp && u > p.w0 + mpp && u < p.w1 - mpp) continue;
        const share = (u - p.u0) / wide;
        const end = p.back0 + (p.back1 - p.back0) * share;
        const k = Math.min(1, Math.min(u - p.u0, p.u1 - u, v - end, p.front0 + (p.front1 - p.front0) * share - v) * soft + 0.5);
        if (k <= 0) continue;
        if (v > 0) {
          start(front);
          if (lawn) lay(walk, Math.min(u - door, door + 1 - u) * soft + 0.5);
        } else if (v > p.rear - 0.1 && u > p.w0 && u < p.w1) {
          start(patio);
        } else {
          start(back);
          if (beds) lay(BED, (beds - Math.min(u - p.u0, p.u1 - u, v - end)) * soft + 0.5);
          if (p.path) lay(walk, Math.min(u - pathAt, pathAt + 0.8 - u, v - end - 1) * soft + 0.5);
          lay(patio, Math.max(v - patioEnd, Math.min(v - sideEnd, Math.max(p.w0 - 0.3 - u, 0) + 0.5)) * soft + 0.5);
        }
        if (p.drive0 < p.drive1 && v > p.rear - 1) lay(drive, Math.min(u - p.drive0, p.drive1 - u) * soft + 0.5);
        const q = i * 4;
        pixels[q]! += (now[0]! - pixels[q]!) * k;
        pixels[q + 1]! += (now[1]! - pixels[q + 1]!) * k;
        pixels[q + 2]! += (now[2]! - pixels[q + 2]!) * k;
        pixels[q + 3]! += (128 + 127 * now[3]! - pixels[q + 3]!) * k;
      }
    }
  }
}

/** Half width seen from above, and how far the soft shade starts from the line: high things have a darker foot. */
const LOOK: Record<number, readonly [number, number]> = {
  [EDGE.brick]: [0.13, 0.7], [EDGE.fence]: [0.07, 0.8], [EDGE.hedge]: [0.36, 0.7], [EDGE.low]: [0.12, 1.9], [EDGE.rail]: [0.06, 2.6], [EDGE.mesh]: [0.05, 2.4],
};
const SHADE = 1.7;

export function paintEdges(g: Grid, pixels: Uint8Array, shade: Float32Array, plots: readonly Plot[]): void {
  const { mpp, w } = g;
  const stamp = (e: Pick<Edge, 'ax' | 'az' | 'bx' | 'bz' | 'rgb'>, half: number, foot: number) => {
    const reach = half + SHADE;
    const xa = Math.max(0, Math.floor((Math.min(e.ax, e.bx) - reach - g.x0) / mpp)), xb = Math.min(w - 1, Math.floor((Math.max(e.ax, e.bx) + reach - g.x0) / mpp));
    const ya = Math.max(0, Math.floor((Math.min(e.az, e.bz) - reach - g.z0) / mpp)), yb = Math.min(g.h - 1, Math.floor((Math.max(e.az, e.bz) + reach - g.z0) / mpp));
    if (xb < xa || yb < ya) return;
    const ex = e.bx - e.ax, ez = e.bz - e.az, inv = 1 / (ex * ex + ez * ez || 1);
    const cr = (e.rgb >> 16) * 0.8, cg = ((e.rgb >> 8) & 255) * 0.8, cb = (e.rgb & 255) * 0.8;
    // A wall that is thinner than a pixel gives the pixel only its share of colour, so it stays calm in small pictures.
    const most = Math.min(1, (half * 2) / mpp);
    const most2 = reach * reach;
    for (let y = ya; y <= yb; y++) {
      const pz = g.z0 + (y + 0.5) * mpp - e.az;
      for (let x = xa; x <= xb; x++) {
        const px = g.x0 + (x + 0.5) * mpp - e.ax;
        let t = (px * ex + pz * ez) * inv;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - ex * t, dz = pz - ez * t, d2 = dx * dx + dz * dz;
        if (d2 > most2) continue;
        const d = Math.sqrt(d2), i = y * w + x;
        if (d + foot < shade[i]!) shade[i] = d + foot;
        if (d > half + mpp) continue;
        const k = Math.min(1, (half + mpp * 0.5 - d) / mpp) * most;
        if (k <= 0) continue;
        const q = i * 4;
        pixels[q]! += (cr - pixels[q]!) * k;
        pixels[q + 1]! += (cg - pixels[q + 1]!) * k;
        pixels[q + 2]! += (cb - pixels[q + 2]!) * k;
      }
    }
  };
  for (const p of plots) {
    for (const e of p.edges) stamp(e, ...LOOK[e.kind]!);
    // Sheds, bushes and containers from above. Their shapes come only when the gull is near. A bush has
    // only its shade, because in the densest squares there is no room for its shape.
    for (const t of p.things) {
      if (t.kind > THING.bush && t.kind < THING.container) continue;
      const lx = -Math.sin(t.yaw) * (t.a - t.b), lz = Math.cos(t.yaw) * (t.a - t.b);
      stamp({ ax: t.x - lx, az: t.z - lz, bx: t.x + lx, bz: t.z + lz, rgb: t.kind === THING.shed ? 0x55585a : t.rgb }, t.kind === THING.bush ? 0.05 : t.b, 0.9);
    }
  }
}
