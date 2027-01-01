/** Small things that the models of Hayling Island share: notice boards, lettering, broken concrete, church spires, a yew. */
import { BOARDS, Kit, TILES, type P2, type P3 } from './kit';
import { arch } from './parts';
import { BATH, PANE_DARK } from './town-parts';

export const CONCRETE = 0xb5ac9b, WEED = 0x4a5138, SHINGLE = 0xa8977c, TURF = 0x72894a, GREY_METAL = 0x5d666b, TARRED = 0x23262a;

/** Capital letters, five dots high. The boards of the trail are too small for a picture, and the kit has no text. */
const LETTERS: Record<string, string> = {
  A: '010 101 111 101 101', B: '110 101 110 101 110', C: '011 100 100 100 011', D: '110 101 101 101 110', E: '111 100 110 100 111',
  F: '111 100 110 100 100', G: '0111 1000 1011 1001 0111', H: '101 101 111 101 101', I: '1 1 1 1 1', L: '100 100 100 100 111',
  M: '10001 11011 10101 10001 10001', N: '1001 1101 1011 1001 1001', O: '010 101 101 101 010', R: '110 101 110 101 101', S: '011 100 010 001 110',
  T: '111 010 010 010 010', U: '101 101 101 101 111', W: '10001 10001 10101 11011 10001', Y: '101 101 010 010 010', ' ': '00 00 00 00 00',
};
const glyph = (ch: string): string[] => (LETTERS[ch] ?? LETTERS[' ']!).split(' ');

/** Width of a line of text, in dots. */
const measure = (text: string): number => [...text].reduce((n, ch) => n + glyph(ch)[0]!.length + 1, -1);

/** One line of capitals on a wall that faces yaw, centred on x. cell = size of one dot. Near version only. */
export function letters(b: Kit, x: number, y: number, z: number, text: string, cell: number, hex: number): void {
  if (!b.hi) return;
  b.paint(hex);
  let left = x + (measure(text) * cell) / 2;
  for (const ch of text) {
    const rows = glyph(ch);
    rows.forEach((row, k) => {
      // Dots side by side become one bar.
      for (const run of row.matchAll(/1+/g)) {
        const l = left - run.index * cell, r = l - run[0].length * cell, top = y + (5 - k) * cell;
        b.quad([l, top - cell, z], [r, top - cell, z], [r, top, z], [l, top, z]);
      }
    });
    left -= (rows[0]!.length + 1) * cell;
  }
}

/**
 * Board of the Second World War trail: two glazed cases on two posts with a white title strip. Form after the photograph
 * in the leaflet of the trail, https://www.discoverhayling.co.uk/heritage-trail . The pages inside are only bars and blocks.
 */
export function trailBoard(b: Kit, x: number, ground: number, z: number, yaw: number): void {
  b.at(x, ground, z, yaw, () => {
    b.solid('Notice board').paint(GREY_METAL);
    for (const s of [-1, 1]) b.box(s * 1.05, -0.3, 0, 0.1, 2.3, 0.1);
    b.box(0, 0.85, 0, 2, 1.02, 0.12).paint(0xf1f0ea).box(0, 1.92, 0, 2, 0.24, 0.08).solid(null);
    letters(b, 0, 1.97, -0.046, 'HERITAGE TRAIL', 0.027, 0x27313a);
    for (const s of [-0.5, 0.5]) {
      const face = (x0: number, x1: number, y0: number, y1: number, out: number): void => void b.quad([s + x1, y0, -out], [s + x0, y0, -out], [s + x0, y1, -out], [s + x1, y1, -out]);
      b.paint(0xe9e3d0);
      face(-0.44, 0.44, 0.92, 1.8, 0.065);
      if (!b.hi) continue;
      b.paint(s < 0 ? 0x8d9a78 : 0x7f95a3);
      face(-0.38, s < 0 ? 0.38 : 0.02, 1.34, 1.64, 0.069);
      b.paint(0x54504a);
      face(-0.38, 0.3, 1.69, 1.74, 0.069);
      for (let i = 0; i < 6; i++) face(-0.38, i === 5 ? 0.12 : 0.38, 0.97 + i * 0.055, 0.99 + i * 0.055, 0.069);
      if (s > 0) for (let i = 0; i < 5; i++) face(0.07, 0.38, 1.36 + i * 0.055, 1.38 + i * 0.055, 0.069);
    }
  });
}

/** Station sign on two posts, as the railway had them at small halts. */
export function stationSign(b: Kit, x: number, ground: number, z: number, yaw: number, lines: readonly string[], back: number, ink: number): void {
  b.at(x, ground, z, yaw, () => {
    const h = 0.12 + lines.length * 0.3, w = Math.max(...lines.map(measure)) * 0.04 + 0.35;
    b.solid('Sign').paint(0xe8e6dd);
    for (const s of [-1, 1]) b.box(s * (w / 2 + 0.05), -0.3, 0, 0.1, 1.95 + h / 2, 0.1);
    b.paint(back).box(0, 1.2, 0, w, h, 0.07).solid(null);
    lines.forEach((line, i) => {
      letters(b, 0, 1.2 + h - 0.26 - i * 0.3, -0.045, line, 0.04, ink);
      b.at(0, 0, 0, 180, () => letters(b, 0, 1.2 + h - 0.26 - i * 0.3, -0.045, line, 0.04, ink));
    });
  });
}

/** Wall of old concrete from p to q with a broken top. tops = heights along the wall, and every step between two parts is a clean break. */
export function brokenWall(b: Kit, p: P2, q: P2, y0: number, tops: readonly number[], thick: number, label: string): void {
  const n = tops.length >> 1, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  b.at(p[0], 0, p[1], (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI, () => {
    const t = thick / 2;
    for (let i = 0; i < n; i++) {
      const [a, c] = [-(i * l) / n, -((i + 1) * l) / n], [ta, tc] = [tops[i * 2]!, tops[i * 2 + 1]!];
      const band = (low: number, high: (top: number) => number): void => {
        const [ha, hc] = [high(ta), high(tc)];
        if (Math.max(ha, hc) <= low) return;
        b.quad([t, low, a], [t, low, c], [t, hc, c], [t, ha, a]).quad([-t, low, c], [-t, low, a], [-t, ha, a], [-t, hc, c]);
        b.quad([-t, low, a], [t, low, a], [t, ha, a], [-t, ha, a]).quad([t, low, c], [-t, low, c], [-t, hc, c], [t, hc, c]);
      };
      // Weed grows as far up as most high tides reach, and the wall above it is stained and then bleached.
      b.paint(WEED);
      band(y0, (top) => Math.min(top, 0.7));
      b.paint(0x8a8470);
      band(0.7, (top) => Math.min(top, 1.7));
      b.paint(CONCRETE);
      band(1.7, (top) => top);
      b.quad([t, ta, a], [t, tc, c], [-t, tc, c], [-t, ta, a]);
      const mid = Math.max(0.3, Math.min(ta, tc) + Math.abs(ta - tc) * 0.4);
      b.block([[-t, a], [t, a], [t, c], [-t, c]], y0, mid, label);
    }
  });
}

/** Shingled spire that leaves a square tower with four broaches and then curves up to a point, with a weather vane. */
export function broachSpire(b: Kit, x: number, y: number, z: number, half: number, h: number, hex: number, label: string): void {
  const corner = half * Math.SQRT2, turn = Math.PI / 8;
  const ring = (r: number, at: number, square = false): P3[] => Array.from({ length: 8 }, (_, i) => {
    // Two corners of the eight-sided spire stand on each corner of the tower.
    const a = -(square ? (i >> 1) * 4 * turn + 2 * turn : turn + i * 2 * turn), k = square ? corner : r / Math.cos(turn);
    return [x + Math.sin(a) * k, y + at * h, z - Math.cos(a) * k];
  });
  b.paint(hex, TILES, 0.5, 0.3).loft([ring(0, 0, true), ring(half * 0.6, 0.2), ring(half * 0.4, 0.42), ring(half * 0.2, 0.72), ring(0.05, 1)]);
  for (const [r, f, t] of [[0.8, 0, 0.12], [0.5, 0.12, 0.3], [0.3, 0.3, 0.6], [0.08, 0.6, 1]] as const) b.block(Kit.ring(x, z, half * r, 8), y + f * h, y + t * h, label);
  if (!b.hi) return;
  b.paint(0x2b2b28).bar([x, y + h - 0.2, z], [x, y + h + 1.3, z], 0.07).bar([x - 0.6, y + h + 1.1, z], [x + 0.35, y + h + 1.1, z], 0.04, 0.05).bar([x - 0.65, y + h + 1.14, z], [x - 0.25, y + h + 1.14, z], 0.03, 0.3).ball(x, y + h + 0.4, z, 0.13, 6);
}

/** Narrow pointed window in a flat stone frame. The large church windows of the kit have a thick rim, too heavy for this size. */
export function lancet(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number): void {
  arch(b, x, y, z, yaw, w, h, PANE_DARK, { pointed: true, rim: [0.16, BATH] });
  if (b.hi) b.at(x, y, z, yaw, () => b.paint(BATH).box(0, -0.2, -0.1, w + 0.4, 0.2, 0.3));
}

/** Row of weathered headstones, a little out of line. */
export function headstones(b: Kit, places: readonly P2[], ground: (x: number, z: number) => number): void {
  if (!b.hi) return;
  places.forEach(([x, z], i) => {
    const h = 0.75 + ((i * 37) % 10) * 0.05, w = 0.55 + ((i * 53) % 10) * 0.025;
    b.at(x, ground(x, z), z, 88 + ((i * 29) % 9), () => {
      b.paint([0x9c988b, 0xb0a993, 0x8b8a80][i % 3]!).box(0, -0.25, 0, w, h + 0.05, 0.11).box(0, h - 0.2, 0, w * 0.72, 0.13, 0.11);
    }, ((i * 17) % 7) - 3);
  });
}

/** Boarded belfry or store wall. */
export const boarded = (b: Kit, hex: number): Kit => b.paint(hex, BOARDS, 1, 0.22);
