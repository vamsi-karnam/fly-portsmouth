/** Models of a windsurf board, its sail, and the people in wetsuits. */
import { bodyShape, type BodyKind } from '../draw/people-shapes';
import { BONE, ROLE, Shape } from '../draw/shape';
import { BOARD } from './boards';

type V = readonly [number, number, number];
const WHITE = 0xffffff;

/** Half width of the board at a place from the nose (-1) to the tail (1). */
const outline = (k: number): number => (BOARD.width / 2) * Math.max(0.12, k < 0 ? (1 - Math.abs(k) ** 2.6) ** 0.62 : (1 - (0.86 * k) ** 3) ** 0.8);

/** The nose points to -z. The deck is BOARD.deck above the origin. First colour: stripes on the nose. */
function board(): Shape {
  const s = new Shape(), half = BOARD.length / 2, rings: V[][] = [];
  for (const k of [-1, -0.94, -0.82, -0.62, -0.35, 0, 0.35, 0.65, 0.88, 1]) {
    // The nose bends up a little.
    const w = outline(k), z = k * half, rise = k < -0.3 ? 0.09 * ((-k - 0.3) / 0.7) ** 2 : 0, top = BOARD.deck + rise * 0.5, low = -0.02 + rise;
    rings.push([[w, (top + low) / 2, z], [w * 0.86, top - 0.008, z], [w * 0.4, top, z], [-w * 0.4, top, z], [-w * 0.86, top - 0.008, z], [-w, (top + low) / 2, z], [-w * 0.8, low, z], [w * 0.8, low, z]]);
  }
  s.ink(0xf4f5f3, ROLE.paint).loft(rings);
  const deck = (z0: number, z1: number, up: number, share: number): void => {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, p = outline(a / half) * share, q = outline(b / half) * share;
      const y = (z: number) => BOARD.deck + up + (z / half < -0.3 ? 0.045 * ((-z / half - 0.3) / 0.7) ** 2 : 0);
      s.quad([-q, y(b), b], [q, y(b), b], [p, y(a), a], [-p, y(a), a]);
    }
  };
  s.ink(WHITE, ROLE.cloth);
  deck(-1.1, -0.98, 0.004, 0.8);
  deck(-0.34, -0.22, 0.004, 0.84);
  // Grip for the feet, straps, the track of the mast and the fin.
  s.ink(0x4b5156);
  deck(0.02, 1.02, 0.005, 0.82);
  s.ink(0x1c1f22).box(0, BOARD.deck + 0.01, -0.02, 0.05, 0.02, 0.3).both((t) => {
    for (const z of [0.24, 0.42]) t.bar([0.08, BOARD.deck, z], [0.14, BOARD.deck + 0.07, z + 0.02], 0.016, 0.016, 4).bar([0.14, BOARD.deck + 0.07, z + 0.02], [0.22, BOARD.deck, z + 0.05], 0.016, 0.016, 4);
  });
  s.ink(0x24282b).box(0, -0.2, 1.05, 0.014, 0.36, 0.14, 0.7);
  return s;
}

/** Height of the boom above the foot of the mast, its length, and the height of the lowest edge of the sail. */
export const RIG = { boom: 1.38, long: 1.95 } as const;
/** The mast stands on the origin and the boom points to +z. "belly": the sail bulges to the left (-1), to the right (1), or lies flat. */
function sail(belly: number): Shape {
  const s = new Shape(), rows = 8, cols = 5, { mast } = BOARD;
  // The mast bends back at the top.
  const luff = (t: number): V => [0, 0.2 + t * (mast - 0.2), 0.28 * t ** 2.4];
  const leech = (t: number): number => (t < 0.27 ? 1.55 + (t / 0.27) * (RIG.long - 1.6) : 0.28 * t ** 2.4 + 0.2 + (RIG.long - 0.33) * (1 - ((t - 0.27) / 0.73) ** 1.25));
  const at = (t: number, u: number): V => {
    const [, y, z] = luff(t), chord = leech(t) - z;
    return [belly * chord * 0.13 * Math.sin(Math.PI * Math.min(1, u * 1.18) ** 0.72) * (1 - 0.45 * t), y + u * (t < 0.02 ? 0.16 : 0), z + chord * u];
  };
  s.ink(0x1d2023).bar([0, 0.02, 0], [0, mast * 0.5, 0.02], 0.024, 0.022, 5).bar([0, mast * 0.5, 0.05], [0, mast, 0.28], 0.021, 0.012, 5);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t0 = r / rows, t1 = (r + 1) / rows, u0 = c / cols, u1 = (c + 1) / cols;
      // A clear window in the middle, a sleeve round the mast, and coloured cloth above and below.
      const window = r >= 2 && r <= 4 && c >= 1 && c < 4;
      if (c === 0) s.ink(0xe9ecec, ROLE.cloth);
      else if (window) s.ink(0xb9cdd2, ROLE.plain);
      else if (r >= 6 || r === 1) s.ink(WHITE, ROLE.second);
      else s.ink(0xffffff, r % 2 ? ROLE.cloth : ROLE.second);
      const a = at(t0, u0), b = at(t0, u1), d = at(t1, u1), e = at(t1, u0);
      s.quad(a, b, d, e).quad(b, a, e, d);
    }
  }
  // Battens, and the boom on both sides of the sail.
  s.ink(0x2b3033);
  for (const t of [0.25, 0.5, 0.75]) for (let c = 0; c < cols; c++) for (const side of [0.006, -0.006]) {
    const a = at(t, c / cols), b = at(t, (c + 1) / cols);
    s.bar([a[0] + side, a[1], a[2]], [b[0] + side, b[1], b[2]], 0.007, 0.007, 3);
  }
  s.ink(0x15171a).both((t) => void t.bar([0.03, RIG.boom, -0.05], [0.17, RIG.boom, 0.45], 0.016, 0.016, 5).bar([0.17, RIG.boom, 0.45], [0.15, RIG.boom + 0.01, 1.3], 0.016, 0.016, 5).bar([0.15, RIG.boom + 0.01, 1.3], [0.02, RIG.boom + 0.03, RIG.long + 0.08], 0.016, 0.016, 5));
  return s;
}

/** Somebody in a wetsuit: a suit in one piece, dark boots, and a bright stripe on the arms. */
function sailor(kind: BodyKind): Shape {
  const s = bodyShape(kind, true);
  for (let i = 0; i < s.count; i++) {
    const bone = s.part[i * 4 + 1]!, role = s.part[i * 4]!;
    if ((bone === BONE.shinL || bone === BONE.shinR) && role === ROLE.plain) for (let c = 0; c < 3; c++) s.tint[i * 4 + c] = 26 + c * 2;
  }
  // The belt of the harness with its hook.
  s.bone(BONE.torso).ink(0x3a3f45).box(0, 1.0, 0.0, 0.34, 0.15, 0.25, 0.95).ink(0xc9cdd0, ROLE.chrome).box(0, 1.0, -0.14, 0.07, 0.05, 0.03).bone(BONE.none);
  return s;
}

export const GEAR = ['board', 'sailLeft', 'sailRight', 'sailFlat', 'man', 'woman'] as const;
export type Gear = (typeof GEAR)[number];
export function gearShape(kind: Gear): Shape {
  switch (kind) {
    case 'board': return board();
    case 'sailLeft': return sail(-1);
    case 'sailRight': return sail(1);
    case 'sailFlat': return sail(0.04);
    case 'man': return sailor('lad');
    case 'woman': return sailor('runnerCold');
  }
}
