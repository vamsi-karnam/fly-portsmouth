/** Commercial Road: the Christmas market with log huts, the round grill, a tree, and rope lights over the street. */
import { BOARDS, Kit, mix, SASH, type P2, type P3 } from '../../landmarks/kit';
import { Rng } from '../../core/rng';
import { type Decor, RED, WARM, WHITE } from './decor';
import { table } from './gunwharf';
import { MARKET } from './light';
import { from, stand, street, type Place } from './place';

const O = { x: 1232, z: -528 };
/**
 * People walk within 2.6 m of these two lines, and the market stands beside them. East is to the right of the upper
 * street and to the left of the lower one.
 */
const [corner, north, south] = from(O, [1221, -527], [1287, -597], [1198, -482]) as [P2, P2, P2];
export const UPPER = street(corner, north), LOWER = street(corner, south);

/** Huts along the upper street, metres from the corner. A tree and three telephone boxes stand in the gaps. */
const UPPER_HUTS = [14.8, 19.8, 24.8, 29.8, 48, 53, 58, 63, 68];

/** Round grill with a counter all round and a low roof of dark cloth. */
function grill(b: Decor): void {
  const n = b.hi ? 14 : 8, r = 2.75;
  b.solid('Grill').light(WARM, 0.35, 0, 1.2, 0.8).paint(0x8a4f26, BOARDS, 0.4, 3).cyl(0, 0, 0, r, 1.02, n, r, null).solid(null);
  b.paint(0xb9773a).lathe(0, 0, [[r + 0.3, 1.02], [r + 0.3, 1.1], [r - 0.35, 1.1]], n).lathe(0, 0, [[r - 0.35, 1.02], [r + 0.3, 1.02]], n);
  if (b.hi) b.light(WARM, 1.1).paint(0x5a3a22).lathe(0, 0, [[r - 0.1, 0.1], [r - 0.1, 1.02]].reverse() as P2[], n).paint(0x6f6258, BOARDS, 1, 0.2).cap(Kit.ring(0, 0, r, n), 0.12);
  b.paint(0x5b3a20).light(WARM, 0.7);
  for (const [x, z] of Kit.ring(0, 0, r - 0.2, 7)) b.bar([x, 1, z], [x, 2.5, z], 0.13);
  // Grey-brown roof, its warm underside and the finial.
  b.dark().paint(0x6d6058).lathe(0, 0, [[r + 0.95, 2.34], [r * 0.55, 3.16], [0.12, 3.95]], n, { flat: true }).cyl(0, 3.9, 0, 0.06, 0.5, 5, 0.01);
  b.paint(0xc98f4a).light(WARM, 1.5).lathe(0, 0, [[0.05, 3.5], [r + 0.9, 2.3]], n, { flat: true }).dark();
  b.block(Kit.ring(0, 0, r + 0.8, 8), 2.2, 2.75, 'Grill').block(Kit.ring(0, 0, 1.6, 8), 2.4, 3.35, 'Grill').block(Kit.ring(0, 0, 0.5, 6), 3, 3.95, 'Grill');
  const edge = Kit.ring(0, 0, r + 0.98, b.hi ? 28 : 8).map((p): P3 => [p[0], 2.32, p[1]]);
  b.garland([...edge, edge[0]!], b.hi ? 0.17 : 0.13, 3, [RED, 0xc9ced2, RED]);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    b.bulb(Math.sin(a) * (r + 0.78), 2.1 - (i & 1) * 0.05, Math.cos(a) * (r + 0.78), WARM, { size: 0.36, group: MARKET, day: 0.45 });
  }
  b.bulb(0, 2.3, 0, WARM, { size: 3, group: MARKET, day: 0.15 }).pool(0, 0, 6.5, WARM, 0.34);
  b.tag('open', (k) => {
    k.light(WARM, 1.2).paint(0x2b2d2f).cyl(0, 0.1, 0, 0.35, 0.75, 9).cyl(0, 0.85, 0, 1.05, 0.08, 16).paint(0xd8622a).cyl(0, 0.94, 0, 0.7, 0.03, 12);
    k.at(0, 0, 0, 60, () => k.seller(0, 0.12, 1.7, 0x23262b, 0xe9e2d0)).at(0, 0, 0, 230, () => k.seller(0, 0.12, 1.7, 0x44302a, RED)).dark();
  });
  b.tag('rich', (k) => {
    k.light(WARM, 1.2);
    for (let i = 0; i < 16; i++) k.paint(0xa3522a).bar([Math.sin(i * 0.4) * 0.9, 0.99, Math.cos(i * 0.4) * 0.9], [Math.sin(i * 0.4 + 0.25) * 0.8, 0.99, Math.cos(i * 0.4 + 0.25) * 0.8], 0.05);
    for (let i = 0; i < 7; i++) for (const [d, hex] of [[0, RED], [0.05, 0xf0c02a]] as const) k.paint(hex).cyl(Math.sin(i * 0.9 + d) * r, 1.1, Math.cos(i * 0.9 + d) * r, 0.035, 0.22, 6, 0.02);
    for (let i = 0; i < 4; i++) k.at(0, 0, 0, i * 90 + 20, () => k.paint(0xf0e8d4).box(0, 1.1, -r + 0.05, 0.5, 0.95, 0.03).paint(0x3a5a9a).box(0, 1.8, -r + 0.03, 0.5, 0.2, 0.03));
  });
}

/** Dark timber bar with a higher rear part and lamps on its wall. */
function bar(b: Decor): void {
  const wood = 0x6a4a34;
  b.solid('Bar').light(WARM, 0.3, 0, 3, 0.6).paint(wood, BOARDS, 1, 0.22);
  b.box(0, 0, 1.1, 5.6, 3.5, 1.7, 0x3a3f44).box(-2.1, 0, -0.75, 1.4, 2.5, 2).solid(null);
  b.box(0.7, 0, -1.68, 4.2, 1.05, 0.14).box(2.73, 0, -0.75, 0.14, 1.05, 2);
  b.paint(0x7a5230).box(0.7, 1.05, -1.72, 4.3, 0.07, 0.5).paint(0x2f3438).solid('Bar').box(0, 2.5, -0.95, 6, 0.14, 2.6).solid(null);
  b.paint(wood).bar([2.72, 1, -1.68], [2.72, 2.5, -1.68], 0.14);
  b.light(WARM, 1.4).paint(0x9a5a3c).quad([2.7, 1.05, 0.2], [-1.4, 1.05, 0.2], [-1.4, 2.5, 0.2], [2.7, 2.5, 0.2]);
  if (b.hi) {
    b.paint(0x8a6a4a, SASH, 1.1, 0.8).quad([2.4, 2.6, 0.22], [-1.6, 2.6, 0.22], [-1.6, 3.35, 0.22], [2.4, 3.35, 0.22]);
    // Bottles on two shelves.
    const rng = new Rng(4);
    for (const y of [1.45, 1.95]) {
      b.paint(0x6a4a2c).box(0.65, y - 0.04, 0.1, 4, 0.04, 0.2);
      for (let i = 0; i < 26; i++) b.paint([0x3a6b35, 0xc98f2a, 0x7a2a22, 0xcfd8d2][Math.floor(rng.next() * 4)]!).cyl(-1.25 + i * 0.152, y, 0.08, 0.035, 0.26, 5, 0.02);
    }
    b.garland([[-3, 2.6, -2.25], [-1, 2.52, -2.27], [1, 2.52, -2.27], [3, 2.6, -2.25]], 0.13, 9, [0xd9a62e, RED]);
  }
  for (let i = 0; i < 16; i++) b.bulb(-2.8 + i * 0.373, 2.42, -2.2, WARM, { size: 0.36, group: MARKET, day: 0.4 });
  for (const x of [-1.8, 0, 1.8]) b.bulb(x, 3.1, 0.1, WARM, { size: 0.9, group: MARKET, day: 0.3 });
  b.bulb(0.7, 2, -0.6, WARM, { size: 2, group: MARKET, day: 0.12 }).pool(0.5, -3.4, 5, WARM, 0.28).dark();
  b.tag('open', (k) => k.light(WARM, 1).seller(1.4, 0.1, -0.7, 0x1d2126, 0x2d3b52).dark());
  b.tag('shut', (k) => k.paint(wood, BOARDS, 1, 0.22).box(0.7, 1.12, -1.6, 4, 1.38, 0.06));
}

/** White rope light on a wire over the street: a wave with loops. */
function ribbon(b: Decor, a: P3, c: P3): void {
  const long = Math.hypot(c[0] - a[0], c[2] - a[2]);
  const at = (t: number, drop: number): P3 => [mix(a[0], c[0], t), mix(a[1], c[1], t) + drop - 1.1 * t * (1 - t), mix(a[2], c[2], t)];
  const loops = Math.round(long / 1.7), steps = loops * (b.hi ? 14 : 10);
  const path = Array.from({ length: steps + 1 }, (_, i): P3 => {
    const u = (i / steps) * loops * Math.PI * 2;
    // A point on a rolling wheel, with its arm longer than its radius: that makes the loops.
    const t = (u - 1.9 * Math.sin(u)) / (loops * Math.PI * 2);
    return at(Math.min(1.01, Math.max(-0.01, t)), 0.36 * Math.cos(u) - 0.42);
  });
  b.string(at(0, 0), at(1, 0), 0, 1, WHITE, { wire: 0x30343a, size: 0.01 });
  if (b.hi) b.paint(0xdfe6ea).light(0xeaf2ff, 2.6).tube(path, 0.03, 4).dark();
  else for (const p of path) b.bulb(...p, 0xe6efff, { size: 0.3 });
}

/** Frames with a star and two swirls on a wire. */
function frames(b: Decor, a: P3, c: P3): void {
  const yaw = (Math.atan2(c[0] - a[0], a[2] - c[2]) * 180) / Math.PI + 90;
  b.string(a, c, 0.25, 1, WHITE, { wire: 0x30343a, size: 0.01 });
  for (const t of [0.2, 0.5, 0.8]) b.at(mix(a[0], c[0], t), a[1] - 1.1, mix(a[2], c[2], t), yaw, () => {
    const outline = (path: P3[]): void => {
      if (b.hi) return void b.paint(0xdfe6ea).light(0xeaf2ff, 2.4).tube(path, 0.022, 4).dark();
      for (let i = 0; i + 1 < path.length; i++) {
        const [p, q] = [path[i]!, path[i + 1]!];
        const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.13));
        for (let k = 0; k < n; k++) b.bulb(mix(p[0], q[0], k / n), mix(p[1], q[1], k / n), 0, 0xe6efff, { size: 0.24 });
      }
    };
    b.paint(0x4a5056);
    for (const y of [-0.05, 1]) b.bar([-1.5, y, 0], [1.5, y, 0], 0.03);
    for (const x of [-1.5, 1.5]) b.bar([x, -0.05, 0], [x, 1, 0], 0.03);
    const star = (x: number, y: number, r: number): P3[] => Array.from({ length: 11 }, (_, i) => [x + Math.sin(i * 0.6283) * (i & 1 ? r * 0.42 : r), y + Math.cos(i * 0.6283) * (i & 1 ? r * 0.42 : r), 0]);
    outline(star(0, 0.47, 0.46));
    for (const s of [-1, 1]) outline(Array.from({ length: 13 }, (_, i): P3 => [s * (0.95 + Math.cos(i * 0.55) * (0.38 - i * 0.022)), 0.47 + Math.sin(i * 0.55) * (0.38 - i * 0.022), 0]));
  });
}

/** Small white bulbs in a bare tree of the city: round the trunk and along the boughs. */
export function wrapped(b: Decor, x: number, z: number, h: number, hex: number, count: number): void {
  if (b.hi) return;
  const y = b.floor(x, z);
  const rng = new Rng(Math.round(h * 100 + x));
  const thick = h * 0.024;
  for (let i = 0; i < count * 0.18; i++) {
    const t = i / (count * 0.18);
    b.bulb(x + Math.cos(i * 0.9) * thick * (1.25 - t * 0.5), y + 0.4 + t * h * 0.36, z + Math.sin(i * 0.9) * thick * (1.25 - t * 0.5), hex, { size: 0.28 });
  }
  const boughs = 13, n = Math.round((count * 0.82) / boughs);
  for (let k = 0; k < boughs; k++) {
    const a = k * 2.4 + rng.next() * 0.5, up = 0.25 + (k / boughs) * 0.75;
    const wide = h * 0.33 * (1.2 - up * 0.7), turn = rng.next() - 0.5;
    for (let i = 0; i < n; i++) {
      // Every third bulb sits on one of two side twigs in the outer part.
      const t = 0.12 + (0.88 * (i + 0.5)) / n, twig = i % 3 ? 0 : (i & 1 ? 1 : -1) * Math.max(0, t - 0.4) * 0.75;
      const b1 = a + turn * t * 0.7 + twig, r = wide * t;
      b.bulb(x + Math.cos(b1) * r, y + h * (0.34 + up * 0.52 * t ** 1.15) - Math.abs(twig) * 0.4, z + Math.sin(b1) * r, hex, { size: 0.28 });
    }
  }
  b.bulb(x, y + h * 0.6, z, hex, { size: h * 0.35, day: 0 });
}

const over = (b: Decor, s: number, l: typeof UPPER, n0: number, n1: number): [P3, P3] => [n0, n1].map((n): P3 => {
  const p = l.at(s, n);
  return [p[0], b.floor(p[0], p[1]) + 7, p[1]];
}) as [P3, P3];

function conifer(b: Decor): void {
  const [x, z] = LOWER.at(37.5, 6.8), y = b.floor(x, z);
  b.light(0xe8f0ff, 0.35).fir(x, y, z, 8.2, 2.1, 17).firLights(x, y, z, 8.2, 2.1, 330, 0xf4f3ff, { size: 0.36, day: 0.25 });
  b.star(x, y + 8.6, z, 0.42, 0xf4efe0, 60).star(x, y + 8.6, z, 0.42, 0xf4efe0, 150).bulb(x, y + 8.6, z, 0xf4f3ff, { size: 1.7, day: 0.1 }).dark();
  b.fence(x, z, y, 2.5, 0xeeece6, 1).pool(x, z, 7, 0xdfe8ff, 0.22);
}

export const precinct: Place = {
  id: 'commercial-road', ...O, size: 60,
  parts: [
    (b) => void (b.foot = 5),
    ...UPPER_HUTS.map((s, i) => (b: Decor) => stand(b, ...UPPER.at(s, 7.7), UPPER.yaw - 90, () => b.hut(i % 4, i, { roof: [0xa84640, 0xb4524a, 0x9a3c3a][i % 3]! }).pool(0, -3, 3.4, WARM, 0.26))),
    // Two huts on the west side of the lower street, then the tree, with the grill and the bar opposite.
    ...[23.5, 28.5].map((s, i) => (b: Decor) => stand(b, ...LOWER.at(s, 6.6), LOWER.yaw - 90, () => b.hut((i + 1) % 4, i + 20).pool(0, -3, 3.4, WARM, 0.26))),
    (b) => stand(b, ...LOWER.at(15.5, -8.6), 0, () => grill(b)),
    (b) => stand(b, ...LOWER.at(29, -9), LOWER.yaw + 90, () => {
      bar(b);
      for (const x of [4.6, 7]) b.block([[x - 0.9, 0.9], [x + 0.9, 0.9], [x + 0.9, -0.9], [x - 0.9, -0.9]], -0.3, 0.75, 'Table');
      if (b.hi) for (const x of [4.6, 7]) table(b, x, 0);
    }),
    conifer,
    (b) => {
      ribbon(b, ...over(b, 22, UPPER, -5.2, 13));
      ribbon(b, ...over(b, 55, UPPER, -5.6, 13));
      ribbon(b, ...over(b, 20, LOWER, -13, 9.5));
      ribbon(b, ...over(b, 43, LOWER, -12, 14));
    },
    (b) => {
      frames(b, ...over(b, 38.5, UPPER, -5.4, 13));
      frames(b, ...over(b, 70, UPPER, -5.8, 13));
    },
    (b) => {
      for (const [x, z, h] of [[1230.5, -529.5, 15], [1227.5, -523.5, 13]] as const) wrapped(b, x - O.x, z - O.z, h, 0xf0f2ff, 520);
    },
  ],
};
