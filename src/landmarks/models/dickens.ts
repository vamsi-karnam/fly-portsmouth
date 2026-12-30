/**
 * Charles Dickens by Martin Jennings, 2014: larger than life, legs crossed, one hand on his hip, an open novel in the
 * other hand, and a cloth that falls from the seat across the stone like a stage curtain. A leaning pile of books stands
 * beside him. Pose: https://martinjennings.com/projects/charlesdickens
 *
 * The frame of the figure: -z is the way he looks, +x is his right hand, y = 0 is the top of the stone.
 */
import { Kit, mix, type P3 } from '../kit';
import { WARM } from '../parts';

const COAT = 0x716d65, VEST = 0x87827a, TROUSERS = 0x7c776e, CLOTH = 0x615d55, SKIN = 0x9c9080, HAIR = 0x67625a, BOOTS = 0x524e48;

type Ring = [x: number, y: number, z: number, rx: number, rz: number];

/** Stacked ellipses from the bottom to the top. */
function stack(b: Kit, rings: readonly Ring[], n: number): void {
  b.loft(rings.map(([x, y, z, rx, rz]) => Array.from({ length: n }, (_, i): P3 => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * rx, y, z - Math.sin(a) * rz];
  })), { smooth: true, caps: true });
}

function blob(b: Kit, x: number, y: number, z: number, rx: number, ry: number, rz: number, n: number): void {
  const rows = Math.max(3, n >> 1);
  stack(b, Array.from({ length: rows + 1 }, (_, i): Ring => {
    const a = (i / rows) * Math.PI;
    const s = Math.max(0.02, Math.sin(a));
    return [x, y - Math.cos(a) * ry, z, rx * s, rz * s];
  }), n);
}

/** Cloth with two sides. */
function cloth(b: Kit, rows: readonly P3[][]): void {
  b.loft(rows, { closed: false, smooth: true }).loft(rows.map((r) => [...r].reverse()), { closed: false, smooth: true });
}

function figure(b: Kit): void {
  const { hi } = b;
  const limb = (path: readonly P3[], r: readonly number[]) => b.tube(path, (t) => {
    const k = t * (r.length - 1);
    const i = Math.min(r.length - 2, Math.floor(k));
    return mix(r[i]!, r[i + 1]!, k - i);
  }, hi ? 8 : 4, { closed: true });

  // Seat under the cloth, then the cloth: from the shoulders and the seat out to the stone, in folds.
  b.paint(CLOTH).box(0, 0, 0.16, 0.72, 0.84, 0.66);
  const [cols, rows] = hi ? [34, 7] : [8, 3];
  cloth(b, Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i): P3 => {
    const u = i / cols, v = Math.min(1, j / (rows - (hi ? 1 : 0)));
    const a = ((62 + 246 * u) * Math.PI) / 180;
    const back = Math.sin(Math.PI * Math.min(1, u * 1.15));
    const top = 0.86 + 0.56 * Math.pow(Math.max(0, back), 0.6);
    const fold = v * (0.085 * Math.sin(u * 37) + 0.05 * Math.sin(u * 61 + 1));
    const skirt = j === rows && hi ? 0.16 : 0;
    const r = mix(0.36, 0.86 + 0.14 * Math.cos(u * 6.283), Math.pow(v, 1.5)) + fold + skirt;
    return [Math.sin(a) * r, mix(top, skirt ? 0.015 : hi ? 0.05 : 0.015, Math.pow(v, 0.85)), 0.22 - Math.cos(a) * r];
  })));
  // The long end that runs forward on his left, below the book.
  const tail: [x: number, y: number, z: number, w: number][] = [[-0.5, 0.88, -0.2, 0.26], [-0.57, 0.62, -0.55, 0.36], [-0.63, 0.32, -0.95, 0.42], [-0.62, 0.11, -1.35, 0.42], [-0.52, 0.05, -1.75, 0.34], [-0.42, 0.03, -2.02, 0.18]];
  b.loft(tail.map(([x, y, z, w]): P3[] => [[x - w, 0.01, z + 0.08], [x - w * 0.72, y * 0.3 + 0.03, z], [x - w * 0.5, y * 0.36, z], [x - w * 0.25, y * 0.82, z], [x, y, z], [x + w * 0.2, y * 0.74, z], [x + w * 0.42, y * 0.42, z], [x + w * 0.6, y * 0.4 + 0.03, z], [x + w, 0.01, z + 0.1]]), { closed: false, smooth: true });
  // And a short end on his right.
  b.loft(([[0.72, 0.16, 0.25, 0.32], [0.86, 0.07, -0.2, 0.3], [0.84, 0.045, -0.6, 0.24], [0.72, 0.02, -0.95, 0.1]] as const).map(([x, y, z, w]): P3[] => [[x - w, 0.01, z], [x - w * 0.3, y, z], [x + w * 0.3, y * 0.8, z], [x + w, 0.01, z]]), { closed: false, smooth: true });

  // Eleven books that lean back to his hand. In the far version they are one block.
  const count = hi ? 11 : 1;
  for (let i = 0; i < count; i++) {
    const t = i / 10;
    const h = hi ? 0.088 : 0.97;
    b.at(0.5 - 0.06 * t + 0.02 * Math.sin(i * 2.3), 0.02 + i * 0.09, mix(-0.24, 0.12, hi ? t : 0.5), 6 * Math.sin(i * 1.9), () => {
      const w = 0.27 - 0.02 * ((i * 7) % 3), d = 0.44 - 0.03 * ((i * 5) % 3);
      if (!hi) return void b.paint(0x5d5850).box(0, 0, 0, w, h, d);
      b.paint(0xa39c8e).box(0, 0.012, 0, w - 0.03, h - 0.024, d - 0.03);
      b.paint([0x68625a, 0x7a6b58, 0x5f615c][i % 3]!).box(0, 0, 0, w, 0.014, d).box(0, h - 0.014, 0, w, 0.014, d).box(w / 2 - 0.01, 0, 0, 0.022, h, d);
    });
  }

  // Legs: the right one lies across the left knee.
  b.paint(TROUSERS);
  limb([[0.13, 0.98, 0.12], [0.08, 1.06, -0.3], [-0.01, 1.1, -0.64], [-0.07, 1.02, -0.77], [-0.14, 0.76, -0.88], [-0.2, 0.52, -0.99]], [0.14, 0.135, 0.12, 0.115, 0.1, 0.1]);
  limb([[-0.13, 0.92, 0.12], [-0.08, 0.92, -0.34], [0, 0.9, -0.62], [0.05, 0.78, -0.74], [0.1, 0.45, -0.83], [0.14, 0.15, -0.9]], [0.14, 0.13, 0.115, 0.115, 0.1, 0.105]);
  // Children climb on his knees, so the bronze shines there.
  if (hi) {
    b.paint(0x978767);
    blob(b, -0.015, 1.105, -0.66, 0.105, 0.115, 0.135, 12);
  }
  b.paint(BOOTS);
  limb([[-0.2, 0.55, -0.98], [-0.225, 0.44, -1.03], [-0.26, 0.4, -1.17], [-0.29, 0.41, -1.3], [-0.3, 0.42, -1.35]], [0.075, 0.08, 0.065, 0.055, 0.025]);
  limb([[0.14, 0.18, -0.89], [0.15, 0.08, -0.94], [0.17, 0.06, -1.1], [0.18, 0.055, -1.23], [0.18, 0.05, -1.28]], [0.075, 0.08, 0.065, 0.055, 0.025]);

  // Body, leaning back a little: coat, then the waistcoat between the lapels.
  b.paint(COAT);
  const body: Ring[] = [[0, 0.84, 0.16, 0.26, 0.25], [0, 1.02, 0.2, 0.265, 0.22], [0, 1.24, 0.25, 0.285, 0.195], [0, 1.42, 0.28, 0.35, 0.2], [0, 1.53, 0.29, 0.345, 0.17], [0, 1.6, 0.285, 0.22, 0.14], [0, 1.69, 0.27, 0.125, 0.115]];
  stack(b, body, hi ? 14 : 6);
  if (hi) {
    b.paint(VEST).loft(body.slice(1, 5).map(([, y, z, , rz], i): P3[] => {
      const w = [0.1, 0.09, 0.1, 0.05][i]!;
      return [[w, y, z - rz * 0.95 - 0.012], [0, y, z - rz - 0.028], [-w, y, z - rz * 0.95 - 0.012]];
    }), { closed: false, smooth: true });
    // Broad lapels, and a dark gap to the waistcoat.
    for (const s of [-1, 1]) {
      const lapel: P3[][] = [[[s * 0.1, 1.04, -0.045], [s * 0.17, 1.04, -0.02]], [[s * 0.1, 1.24, 0.02], [s * 0.2, 1.26, 0.055]], [[s * 0.105, 1.42, 0.06], [s * 0.23, 1.45, 0.1]], [[s * 0.06, 1.58, 0.13], [s * 0.19, 1.57, 0.155]], [[s * 0.075, 1.68, 0.16], [s * 0.12, 1.69, 0.2]]];
      b.paint(0x8c867c);
      cloth(b, s > 0 ? lapel.map((row) => row.reverse()) : lapel);
      b.paint(0x2c2b29).bar([s * 0.098, 1.04, -0.04], [s * 0.098, 1.24, 0.022], 0.012, 0.03).bar([s * 0.098, 1.24, 0.022], [s * 0.1, 1.42, 0.062], 0.012, 0.03);
    }
    for (let i = 0; i < 5; i++) b.ball(0, 1.1 + i * 0.075, -0.045 + i * 0.026, 0.013, 4);
    b.paint(COAT);
  }
  // Long tails of the coat, before the books and on the other side.
  for (const s of hi ? [1, -1] : [1]) {
    cloth(b, ([[1.12, 0.29, 0.1, 0.17, -0.06], [0.8, 0.38, 0.0, 0.22, -0.24], [0.5, 0.41, -0.16, 0.24, -0.4], [0.24, 0.36, -0.36, 0.22, -0.52]] as const).map(([y, x0, z0, x1, z1]): P3[] => {
      const row: P3[] = [[s * x0, y, z0 + 0.12], [s * (x0 + 0.02), y, z0], [s * ((x0 + x1) / 2 + 0.05), y, (z0 + z1) / 2 - 0.03], [s * x1, y, z1]];
      return s > 0 ? row : row.reverse();
    }));
  }
  limb([[0.22, 1.5, 0.29], [0.36, 1.46, 0.32], [0.49, 1.34, 0.41], [0.6, 1.2, 0.46], [0.52, 1.12, 0.38], [0.4, 1.06, 0.26]], [0.1, 0.125, 0.105, 0.095, 0.085, 0.07]);
  limb([[-0.22, 1.5, 0.29], [-0.36, 1.46, 0.29], [-0.48, 1.32, 0.25], [-0.56, 1.17, 0.14], [-0.54, 1.07, -0.04], [-0.51, 1.03, -0.2]], [0.1, 0.125, 0.105, 0.095, 0.085, 0.07]);

  // Head: high forehead, hair swept to the sides, and the long beard that everybody knows.
  b.paint(SKIN);
  stack(b, [[0, 1.62, 0.25, 0.1, 0.09], [0, 1.72, 0.2, 0.105, 0.11], [0, 1.78, 0.165, 0.118, 0.13], [0, 1.88, 0.17, 0.135, 0.15], [0, 1.96, 0.18, 0.13, 0.145], [0, 2.02, 0.2, 0.095, 0.11], [0, 2.045, 0.21, 0.01, 0.01]], hi ? 12 : 5);
  b.paint(HAIR);
  stack(b, [[0, 1.575, 0.055, 0.02, 0.015], [0, 1.62, 0.05, 0.065, 0.04], [0, 1.69, 0.06, 0.092, 0.06], [0, 1.755, 0.08, 0.105, 0.065], [0, 1.79, 0.09, 0.085, 0.055]], hi ? 9 : 4);
  blob(b, 0, 1.915, 0.265, 0.155, 0.15, 0.115, hi ? 12 : 5);
  if (!hi) return;
  // Swept back from a parting on one side.
  blob(b, 0.02, 2.02, 0.21, 0.125, 0.052, 0.13, 10);
  blob(b, -0.05, 2.035, 0.15, 0.085, 0.04, 0.085, 8);
  for (const s of [-1, 1]) {
    blob(b, s * 0.133, 1.905, 0.195, 0.045, 0.1, 0.085, 7);
    blob(b, s * 0.118, 1.8, 0.15, 0.035, 0.075, 0.05, 6);
    b.bar([s * 0.008, 1.803, 0.018], [s * 0.088, 1.76, 0.07], 0.042, 0.036);
    b.paint(0x2a2826).box(s * 0.05, 1.868, 0.036, 0.04, 0.02, 0.03);
    b.paint(SKIN).bar([s * 0.01, 1.903, 0.018], [s * 0.1, 1.896, 0.06], 0.026, 0.034);
    b.paint(HAIR);
  }
  b.paint(SKIN).bar([0, 1.892, 0.025], [0, 1.815, -0.012], 0.04, 0.045);
  blob(b, 0.37, 1.05, 0.22, 0.055, 0.05, 0.085, 6);
  blob(b, -0.505, 1.01, -0.26, 0.05, 0.042, 0.085, 6);
  // The open novel hangs from his fingers with its covers out.
  b.paint(0x8a7358).at(-0.5, 0.9, -0.33, 0, () => {
    for (const s of [-1, 1]) b.at(s * 0.095, 0, 0, s * -20, () => b.box(0, -0.14, 0, 0.2, 0.28, 0.022));
  }, 28);
}

/** x, z: middle of the stone. square: angle of the paving. yaw: the way he looks. */
export function dickens(b: Kit, x: number, y: number, z: number, square: number, yaw: number): void {
  b.light(WARM, 0.6, y, y + 3, 0.55);
  b.at(x, y, z, square, () => {
    // A dark joint at the foot, because the coloured light on the paving would shine on a pale edge there.
    b.keep(() => b.dark().solid(null).paint(0x3a372f).box(0, -0.2, 0, 3.02, 0.34, 2.82));
    b.solid('Charles Dickens').paint(0xd3cbb8).box(0, 0.13, 0, 3.1, 0.25, 2.9).solid(null);
  });
  b.light(WARM, 1.25, y, y + 3, 1.05).at(x, y + 0.38, z, yaw, () => b.at(0, 0, 0.38, 0, () => {
    figure(b);
    b.block([[-0.45, 0.6], [0.6, 0.6], [0.6, -0.1], [-0.45, -0.1]], 0, 1.6, 'Charles Dickens');
    b.block([[-0.3, -0.1], [0.3, -0.1], [0.3, -1], [-0.3, -1]], 0, 1.15, 'Charles Dickens');
    b.block([[-0.16, 0.36], [0.16, 0.36], [0.16, 0.04], [-0.16, 0.04]], 1.6, 2.05, 'Charles Dickens');
  }));
  b.dark();
}
