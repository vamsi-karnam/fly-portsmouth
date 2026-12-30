/** Small things that several landmarks use: yachts, statues, guns, flags, lamp posts. */
import { CLOCK, Kit, type P2, type P3, BOARDS, GLASS, PLAIN, SASH, TILES, mix } from './kit';

export const WHITE = 0xf2f1ec, STEEL = 0xe9ecee, DARK = 0x24282c, BRONZE = 0x3f4a42, PORTLAND = 0xd8d2c2, SLATE = 0x4f545a,
  RED_BRICK = 0x96523f, STOCK_BRICK = 0xa58a5f, GOLD = 0xd9a62e, COPPER = 0x74a08f, NAVY = 0x1d2b52, WOOD = 0x7a5a3a,
  WARM = 0xffc27a, COOL = 0xcfe0ff;

/** Union flag in 14 by 10 cells. */
export const unionFlag = (u: number, v: number): number => {
  // The official drawing has 60 x 30 units: red cross 6 wide, its white edge 2, white diagonals 6, red diagonals 2.
  const x = (u - 0.5) * 60, y = (v - 0.5) * 30;
  if (Math.abs(x) < 3 || Math.abs(y) < 3) return 0xc8102e;
  if (Math.abs(x) < 5 || Math.abs(y) < 5) return 0xf4f4f0;
  // Distance from the diagonal, outwards. The red stripes lie on one side of it, and change the side at the middle.
  const d = ((Math.abs(y) - Math.abs(x) / 2) * 2) / Math.sqrt(5);
  if (x * y < 0 ? d > -2 && d < 0 : d > 0 && d < 2) return 0xc8102e;
  return Math.abs(d) < 3 ? 0xf4f4f0 : 0x1b2f73;
};
export const whiteEnsign = (u: number, v: number): number =>
  u < 0.5 && v > 0.5 ? unionFlag(u * 2, v * 2 - 1) : Math.abs(u - 0.5) < 0.06 || Math.abs(v - 0.5) < 0.08 ? 0xc8102e : 0xf4f4f0;

export function mast(b: Kit, x: number, y: number, z: number, h: number, r = 0.09, hex = WHITE): void {
  b.paint(hex).cyl(x, y, z, r, h, b.hi ? 6 : 3, r * 0.6);
}

/** Moored yacht, heights from the water line. */
export function yacht(b: Kit, x: number, z: number, yaw: number, length: number, hull = WHITE): void {
  const w = length * 0.15;
  b.at(x, 0, z, yaw, () => {
    const section = (t: number, half: number, deck: number): P3[] => [[half, deck, t], [half * 0.55, -0.25, t], [-half * 0.55, -0.25, t], [-half, deck, t]];
    b.paint(hull).loft([section(length * 0.5, w * 0.72, 0.95), section(length * 0.1, w, 0.95), section(-length * 0.3, w * 0.62, 1.1), section(-length * 0.5, 0.03, 1.25)], { closed: false, caps: b.hi });
    b.paint(0xc9b896, PLAIN).cap([[-w * 0.7, length * 0.5], [w * 0.7, length * 0.5], [w, length * 0.1], [w * 0.62, -length * 0.3], [0, -length * 0.5], [-w * 0.62, -length * 0.3], [-w, length * 0.1]], 1);
    if (b.hi) b.paint(hull).box(0, 1, -length * 0.02, w * 1.1, 0.5, length * 0.36).paint(0x202a33).box(0, 1.15, -length * 0.02, w * 1.14, 0.22, length * 0.3);
    mast(b, 0, 1, -length * 0.08, length * 1.2, 0.09, 0xd5d9dc);
    if (!b.hi) return;
    b.paint(0x2f4a78).bar([0, 2.2, -length * 0.06], [0, 2.2, length * 0.34], 0.34);
    const top: P3 = [0, length * 1.18, -length * 0.08];
    b.line(top, [0, 1.2, -length * 0.49], 0x8a9096).line(top, [0, 1, length * 0.48], 0x8a9096).line(top, [w * 0.9, 1, 0], 0x8a9096).line(top, [-w * 0.9, 1, 0], 0x8a9096);
  });
}

/** Standing or seated figure, about h metres tall, facing yaw. */
export function figure(b: Kit, x: number, y: number, z: number, yaw: number, h: number, hex = BRONZE, seated = false): void {
  const s = h / 1.8;
  b.at(x, y, z, yaw, () => {
    b.paint(hex);
    if (seated) {
      b.box(0, 0, 0.1 * s, 0.7 * s, 0.5 * s, 0.7 * s).box(0, 0.5 * s, 0.38 * s, 0.7 * s, 0.75 * s, 0.14 * s);
      for (const k of [-1, 1]) b.bar([k * 0.14 * s, 0.6 * s, 0.1 * s], [k * 0.15 * s, 0.58 * s, -0.42 * s], 0.2 * s).bar([k * 0.15 * s, 0.6 * s, -0.42 * s], [k * 0.15 * s, 0, -0.42 * s], 0.17 * s);
      b.cyl(0, 0.5 * s, 0.12 * s, 0.24 * s, 0.6 * s, 8, 0.2 * s).ball(0, 1.28 * s, 0.1 * s, 0.14 * s, 8);
      return;
    }
    // Coat, legs, arms and head: enough to read as a person from a gull's distance.
    b.lathe(0, 0, [[0.2 * s, 0], [0.17 * s, 0.35 * s], [0.27 * s, 0.7 * s], [0.2 * s, 1.0 * s], [0.25 * s, 1.38 * s], [0.1 * s, 1.48 * s]], b.hi ? 9 : 5);
    b.ball(0, 1.62 * s, 0, 0.13 * s, b.hi ? 8 : 5);
    for (const k of [-1, 1]) b.bar([k * 0.25 * s, 1.36 * s, 0], [k * 0.33 * s, 0.85 * s, -0.08 * s], 0.11 * s);
  });
}

/** Old gun on a carriage, pointing along yaw. */
export function cannon(b: Kit, x: number, y: number, z: number, yaw: number, carriage = 0x9b3b2e, s = 1): void {
  if (!b.hi) return;
  b.at(x, y, z, yaw, () => {
    b.paint(carriage).box(0, 0.25 * s, 0.5 * s, 0.7 * s, 0.5 * s, 1.5 * s);
    for (const [i, k] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as P2[]) b.at(i * 0.45 * s, 0.25 * s, k * s, 90, () => b.cyl(0, -0.12 * s, 0, 0.25 * s, 0.24 * s, 8), 0, 90);
    b.paint(0x1b1d1f).tube([[0, 0.95 * s, 1.3 * s], [0, 0.98 * s, 0.6 * s], [0, 1.0 * s, -0.4 * s], [0, 1.06 * s, -1.6 * s]], (t) => mix(0.24, 0.15, t) * s, 8, { closed: true });
  });
}

/** Lamp post with one or more round lights. */
export function lampPost(b: Kit, x: number, y: number, z: number, h = 6, hex = WARM, pole = 0x3c4246): void {
  if (b.hi) b.paint(pole).cyl(x, y, z, 0.11, h, 6, 0.07).paint(0xf5efe0).light(0xffffff, 3).ball(x, y + h + 0.2, z, 0.24, 6).dark();
  b.lamp(x, y + h + 0.2, z, 5.5, hex);
}

/** Glass drum or bay with white floor bands. */
export function glassDrum(b: Kit, x: number, y: number, z: number, r: number, h: number, floors: number, tint = 0x6d8c9a, n = 24): void {
  const step = h / floors;
  for (let i = 0; i < floors; i++) {
    b.paint(tint, GLASS, 1.6, step).lathe(x, z, [[r, y + i * step + 0.35], [r, y + (i + 1) * step]], n);
    b.paint(WHITE).lathe(x, z, [[r + 0.15, y + i * step], [r + 0.15, y + i * step + 0.35]], n);
  }
  b.paint(WHITE).cap(Kit.ring(x, z, r + 0.3, n), y + h);
}

/** Timber jetty: deck on piles. */
export function jetty(b: Kit, ring: readonly P2[], deck: number, hex = 0x7b6c58, piles: readonly P2[] = [], bottom = -4): void {
  b.solid(b.hard ?? 'Jetty').paint(hex, BOARDS, 1, 0.3).prism(ring, deck - 0.6, deck).solid(null);
  b.paint(0x4a4238);
  for (const [x, z] of piles) b.cyl(x, bottom, z, 0.28, deck - bottom - 0.4, b.hi ? 6 : 3, 0.28, null);
}

/** Points along a closed or open line at an even gap. */
export function along(path: readonly P2[], gap: number, closed = false): P2[] {
  const out: P2[] = [];
  const n = closed ? path.length : path.length - 1;
  for (let i = 0; i < n; i++) {
    const [a, c] = [path[i]!, path[(i + 1) % path.length]!];
    const k = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / gap));
    for (let j = 0; j < k; j++) out.push([mix(a[0], c[0], j / k), mix(a[1], c[1], j / k)]);
  }
  if (!closed) out.push(path[path.length - 1]!);
  return out;
}

/** Shifts a ring from the game frame to the frame of a landmark. */
export const shift = (ring: readonly P2[], x: number, z: number): P2[] => ring.map((p) => [p[0] - x, p[1] - z]);

/**
 * Plain building with a rectangular plan. The present paint covers the walls, l runs along yaw.
 * windows = [bottom, top, cell width]: a strip of sash windows on the long sides, over walls that have another pattern.
 */
export function house(b: Kit, x: number, z: number, yaw: number, w: number, l: number, y0: number, y1: number, roof: { h?: number; hex: number; kind?: 'gable' | 'hip'; over?: number; pat?: number; ridges?: number }, windows?: [number, number, number]): void {
  b.at(x, 0, z, yaw, () => {
    b.box(0, y0, 0, w, y1 - y0, l, roof.h ? null : roof.hex);
    const n = roof.ridges ?? 1;
    const { h, hex, kind = 'gable', over = 0.4, pat = TILES } = roof;
    if (h) for (let i = 0; i < n; i++) b[kind](((i + 0.5) / n - 0.5) * w, y1, 0, w / n, h, l, hex, n > 1 ? 0 : over, pat);
    if (!windows) return;
    const [a, c, cell] = windows;
    b.keep(() => {
      b.paint(b.colour, SASH, cell, c - a);
      b.wall([w / 2 + 0.03, l / 2], [w / 2 + 0.03, -l / 2], a, c).wall([-w / 2 - 0.03, -l / 2], [-w / 2 - 0.03, l / 2], a, c);
    });
  });
}

/** Clock faces with real game time on the four sides of a square tower. */
export function clocks(b: Kit, x: number, y: number, z: number, half: number, r: number, hex = 0xdedbd0, yaw = 0): void {
  b.at(x, y, z, yaw, () => {
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => b.paint(hex, CLOCK).quad([-r, -r, half + 0.05], [r, -r, half + 0.05], [r, r, half + 0.05], [-r, r, half + 0.05], [-1, -1, 1, 1]));
  });
}

/** Ring of slim columns under a dome or a lantern. */
export function columns(b: Kit, x: number, y: number, z: number, r: number, n: number, h: number, thick: number): void {
  for (const [px, pz] of Kit.ring(x, z, r, n)) b.cyl(px, y, pz, thick, h, b.hi ? 7 : 4, thick * 0.85, null);
}

/** Flat round or pointed arch on a wall that faces yaw: doors, windows, openings. rim = width and colour of the frame. */
export function arch(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, hex: number, opts: { pointed?: boolean; rim?: [number, number] } = {}): void {
  const { pointed, rim } = opts;
  b.at(x, y, z, yaw, () => {
    const draw = (r: number, top: number, out: number) => {
      const n = b.hi ? 10 : 4;
      const spring = top - (pointed ? r * 1.73 : r);
      const p = (i: number): P3 => {
        const t = i / n;
        if (!pointed) return [Math.cos(t * Math.PI) * r, spring + Math.sin(t * Math.PI) * r, -out];
        const s = t > 0.5 ? -1 : 1;
        const a = ((s > 0 ? t : 1 - t) * 2 * Math.PI) / 3;
        return [s * (Math.cos(a) * 2 - 1) * r, spring + Math.sin(a) * 2 * r, -out];
      };
      for (let i = 0; i < n; i++) b.tri([0, spring, -out], p(i + 1), p(i));
      b.quad([r, 0, -out], [-r, 0, -out], [-r, spring, -out], [r, spring, -out]);
    };
    if (rim) b.paint(rim[1]).keep(() => draw(w / 2 + rim[0], h + rim[0], 0.04));
    b.paint(hex);
    draw(w / 2, h, 0.08);
  });
}

/** Roof with one slope along z, from the outer edge x0 at height y0 up to x1 at height y1, on a low side building. */
export function leanTo(b: Kit, x0: number, x1: number, base: number, y0: number, y1: number, z0: number, z1: number, roof: number, pat = TILES): void {
  const label = b.hard;
  const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0];
  b.box((l + r) / 2, base, (z0 + z1) / 2, r - l, y0 - base, z1 - z0, null);
  const [yl, yr] = x0 < x1 ? [y0, y1] : [y1, y0];
  b.quad([l, y0, z1], [r, y0, z1], [r, yr, z1], [l, yl, z1]).quad([r, y0, z0], [l, y0, z0], [l, yl, z0], [r, yr, z0]);
  b.keep(() => {
    b.paint(roof, pat);
    if (x0 < x1) b.quad([x0 - 0.3, y0 - 0.1, z0], [x0 - 0.3, y0 - 0.1, z1], [x1, y1, z1], [x1, y1, z0]);
    else b.quad([x0 + 0.3, y0 - 0.1, z1], [x0 + 0.3, y0 - 0.1, z0], [x1, y1, z0], [x1, y1, z1]);
  });
  if (label !== null) b.block([[l, z1], [r, z1], [r, z0], [l, z0]], y0 - 0.5, (y0 + y1) / 2, label);
}

/** Flag on a white pole. */
export function flagpole(b: Kit, x: number, y: number, z: number, h: number, yaw: number, colour: (u: number, v: number) => number, w = 2.7): void {
  mast(b, x, y, z, h, 0.08);
  b.flag(x + 0.08, y + h - w * 0.56, z, w, w * 0.55, yaw, colour);
}

/** Blocks with gaps along a wall top, for castle walls and parapets. */
export function battlements(b: Kit, path: readonly P2[], y: number, h: number, gap: number, thick: number): void {
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i]!, path[i + 1]!];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(d / gap));
    const yaw = (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI;
    for (let k = 0; k < n; k++) b.at(mix(p[0], q[0], (k + 0.5) / n), y, mix(p[1], q[1], (k + 0.5) / n), yaw, () => b.box(0, 0, 0, thick, h, (d / n) * 0.62));
  }
}

/** Rounded roof along z over a w by d rectangle, with closed ends in the present paint. */
export function barrel(b: Kit, x: number, y: number, z: number, w: number, h: number, d: number, roof: number, pat = 10): void {
  const n = b.hi ? 10 : 5;
  const p = (i: number, e: number): P3 => [x - Math.cos((i / n) * Math.PI) * (w / 2), y + Math.sin((i / n) * Math.PI) * h, z + (e * d) / 2];
  b.keep(() => {
    b.paint(b.colour);
    for (let i = 0; i < n; i++) b.tri([x, y, z + d / 2], p(i + 1, 1), p(i, 1)).tri([x, y, z - d / 2], p(i, -1), p(i + 1, -1));
    b.paint(roof, pat, 1.4);
    for (let i = 0; i < n; i++) b.quad(p(i, -1), p(i, 1), p(i + 1, 1), p(i + 1, -1));
  });
  if (b.hard !== null) for (const [f, t] of [[0.95, 0.4], [0.75, 0.75], [0.4, 0.97]] as P2[]) b.block([[x - (w / 2) * f, z + d / 2], [x + (w / 2) * f, z + d / 2], [x + (w / 2) * f, z - d / 2], [x - (w / 2) * f, z - d / 2]], y, y + h * t);
}

/** Cone roof with stripes, for fairground rides and tents. */
export function tent(b: Kit, x: number, y: number, z: number, r: number, h: number, n: number, colours: readonly number[], fringe = 0.7): void {
  const ring = Kit.ring(x, z, r, n);
  for (let i = 0; i < n; i++) {
    const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
    b.paint(colours[i % colours.length]!).tri([p[0], y, p[1]], [q[0], y, q[1]], [x, y + h, z]).wall(p, q, y - fringe, y);
    b.quad([q[0], y - fringe, q[1]], [p[0], y - fringe, p[1]], [p[0], y, p[1]], [q[0], y, q[1]]).tri([q[0], y - 0.05, q[1]], [p[0], y - 0.05, p[1]], [x, y + h - 0.05, z]);
  }
}

/** Resting lion, about 2.8 s metres long, looking along yaw. */
export function lion(b: Kit, x: number, y: number, z: number, yaw: number, s: number, hex: number): void {
  b.at(x, y, z, yaw, () => {
    b.paint(hex);
    const slice = (d: number, w: number, h: number): P3[] => [[-w * s, 0, d * s], [-w * s, h * 0.7 * s, d * s], [0, h * s, d * s], [w * s, h * 0.7 * s, d * s], [w * s, 0, d * s]];
    b.loft([slice(1.4, 0.4, 0.7), slice(0.8, 0.52, 0.95), slice(0, 0.42, 0.8), slice(-0.7, 0.45, 1.15), slice(-1, 0.3, 1)], { closed: false, caps: true });
    b.ball(0, 1.2 * s, -0.8 * s, 0.5 * s, b.hi ? 12 : 6).ball(0, 1.22 * s, -1.1 * s, 0.34 * s, b.hi ? 9 : 5).box(0, 0.94 * s, -1.42 * s, 0.3 * s, 0.26 * s, 0.26 * s);
    if (b.hi) {
      // Locks of the mane round the face, brow, nose and eyes: without them the head is only a ball.
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2, r = (i % 2 ? 0.5 : 0.44) * s;
        b.ball(Math.sin(a) * r, 1.17 * s + Math.cos(a) * r, (i % 2 ? -0.86 : -0.98) * s, 0.2 * s, 6);
      }
      for (const k of [-1, 1]) b.bar([k * 0.05 * s, 1.36 * s, -1.42 * s], [k * 0.24 * s, 1.4 * s, -1.32 * s], 0.09 * s).keep(() => b.paint(0x4a463e).box(k * 0.13 * s, 1.26 * s, -1.4 * s, 0.09 * s, 0.06 * s, 0.05 * s));
      b.bar([0, 1.36 * s, -1.42 * s], [0, 1.14 * s, -1.54 * s], 0.13 * s).keep(() => b.paint(0x4a463e).box(0, 1.12 * s, -1.545 * s, 0.16 * s, 0.08 * s, 0.05 * s));
    }
    for (const k of [-1, 1]) b.bar([k * 0.3 * s, 0.16 * s, -0.5 * s], [k * 0.3 * s, 0.14 * s, -1.75 * s], 0.28 * s).ball(k * 0.42 * s, 0.35 * s, 0.9 * s, 0.42 * s, 6);
  });
}

const DIGITS: Record<string, number> = { 0: 0b111101101101111, 1: 0b010110010010111, 4: 0b101101111001001, 7: 0b111001001001001 };
/** Painted number on a wall that faces yaw. cell = size of one dot, 5 dots high. */
export function digits(b: Kit, x: number, y: number, z: number, yaw: number, text: string, cell: number, hex: number): void {
  if (!b.hi) return;
  b.paint(hex).at(x, y, z, yaw, () => {
    [...text].forEach((ch, i) => {
      for (let k = 0; k < 15; k++) {
        if (!(DIGITS[ch]! & (1 << (14 - k)))) continue;
        const [l, t] = [-(i * 4 + (k % 3)) * cell, (5 - Math.floor(k / 3)) * cell];
        b.quad([l, t - cell, 0], [l - cell, t - cell, 0], [l - cell, t, 0], [l, t, 0]);
      }
    });
  });
}
