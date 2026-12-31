/** The shopping streets outside the centre, and the square behind the Hot Walls. */
import { mix, type P2, type P3 } from '../../landmarks/kit';
import { COLD, Decor, GOLD, PARTY, RED, WARM, WHITE } from './decor';
import { MARKET } from './light';
import { from, stand, type Place } from './place';

/** Both ends of each row were measured on the walls of the city model. */
type Row = readonly [x0: number, z0: number, x1: number, z1: number];

/** Tree with a star, a ring of bulbs and a pool of light, on the ground. */
function townTree(b: Decor, x: number, z: number, h: number, r: number, seed: number, hex: number, n: number, opts: { size?: number; baubles?: readonly number[]; label: string }): void {
  const y = b.floor(x, z);
  b.light(hex, 0.45).fir(x, y, z, h, r, seed, { label: opts.label }).firLights(x, y, z, h, r, n, hex, { size: opts.size ?? 0.36, day: 0.25 });
  if (opts.baubles) b.baubles(x, y, z, h, r, 60, opts.baubles, 0.12);
  for (const turn of [0, 90]) b.star(x, y + h + 0.35, z, 0.42, 0xf6e6bc, seed * 40 + turn);
  b.bulb(x, y + h + 0.35, z, hex, { size: 1.6, day: 0.1 }).pool(x, z, h * 0.85, hex, 0.24).dark();
  b.paint(0x5a3d28).light(hex, 0.3);
  // Low timber box round the foot.
  for (let i = 0; i < 4; i++) b.at(x, y, z, i * 90, () => b.box(0, 0, -r * 0.62, r * 1.24 + 0.08, 0.55, 0.08));
  b.dark();
}

// ---------------------------------------------------------------- Palmerston Road

const PALM = { x: 1362, z: 1125 };
/** Bare trees of the city along the west and the middle of the street, with their heights. */
const BARE: readonly (readonly [number, number, number])[] = [
  [1376.5, 1071, 6], [1373, 1081, 7], [1372, 1086, 7], [1371.5, 1091, 7], [1370.5, 1097, 6], [1367.5, 1108.5, 6], [1366.5, 1114, 6], [1365.5, 1119, 6],
  [1363.5, 1128, 7], [1362.5, 1133, 6], [1359, 1151, 6], [1358, 1156.5, 6], [1356.5, 1161.5, 6], [1353.5, 1179, 6], [1352, 1183, 6], [1351.5, 1187, 6],
];

function palmerTree(b: Decor): void {
  b.foot = 3;
  const [[tx, tz]] = from(PALM, [1360, 1175.2]) as [P2];
  townTree(b, tx, tz, 7, 1.75, 31, COLD, 300, { baubles: [0xc9ced2, 0x9fc0e8], label: 'Palmerston Road Christmas tree' });
}

function palmerBalls(b: Decor): void {
  // Balls of wire with gold lights, about 0.4 m wide, hang in the bare trees.
  BARE.forEach(([x, z, h], k) => {
    const y = b.floor(x - PALM.x, z - PALM.z);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + k, d = h * (0.13 + (i % 4) * 0.05), up = h * (0.46 + ((i * 7 + k) % 10) * 0.042);
      const p: P3 = [x - PALM.x + Math.cos(a) * d, y + up, z - PALM.z + Math.sin(a) * d];
      if (b.hi) b.line([p[0], p[1] + 0.2, p[2]], [p[0], p[1] + 0.75, p[2]], 0x40382c).paint(0xa87a2a).light(GOLD, 0.9).ball(...p, 0.19, 12).dark();
      else {
        b.bulb(...p, GOLD, { size: 1.5, day: 0.1 });
        // Even points on a sphere.
        for (let j = 0; j < 18; j++) {
          const up = 1 - (j + 0.5) / 9, out = Math.sqrt(1 - up * up) * 0.21;
          b.bulb(p[0] + Math.cos(j * 2.4) * out, p[1] + up * 0.21, p[2] + Math.sin(j * 2.4) * out, 0xffc268, { size: 0.17 });
        }
      }
    }
  });
}

// ---------------------------------------------------------------- Cosham High Street

const COSHAM = { x: 2768, z: -5390 };
const COSHAM_ROWS: readonly Row[] = [
  [2766.2, -5425.8, 2784.9, -5422.8], [2761.9, -5405.2, 2778.8, -5402.5], [2758.6, -5389.6, 2777.1, -5386.7], [2755.8, -5373.4, 2773.6, -5370.6],
  [2753.7, -5349.8, 2772.8, -5346.8], [2750.7, -5331.8, 2769.7, -5328.8],
];

/** Warm-gold garland across a street: three shallow curves with a thick row of bulbs and short drops. */
function swag(b: Decor, [x0, z0, x1, z1]: Row, high: number): void {
  const y0 = b.floor(x0, z0) + high, y1 = b.floor(x1, z1) + high;
  const at = (t: number): P3 => [mix(x0, x1, t), mix(y0, y1, t), mix(z0, z1, t)];
  b.string(at(0), at(1), 0.1, 1, WHITE, { size: 0.01, wire: 0x2c2f33 });
  const n = 3;
  for (let i = 0; i < n; i++) {
    const path = Decor.sag(at(i / n), at((i + 1) / n), 0.85, b.hi ? 8 : 4);
    b.light(GOLD, 0.9).garland(path, 0.11, i * 7 + 3, [0xd9a62e, RED], 0x3a4f2a).dark();
    for (const drop of [0, 0.13]) b.string(at(i / n).map((v, k) => (k === 1 ? v - drop : v)) as P3, at((i + 1) / n).map((v, k) => (k === 1 ? v - drop : v)) as P3, 0.88, 0.17, GOLD, { size: 0.34, wire: null });
    for (let k = 1; k < 9; k++) {
      const p = Decor.sag(at(i / n), at((i + 1) / n), 0.85, 9)[k]!;
      for (let j = 1; j < (k & 1 ? 6 : 4); j++) b.bulb(p[0], p[1] - 0.14 - j * 0.15, p[2], 0xffcf85, { size: 0.24 });
      if (b.hi) b.line(p, [p[0], p[1] - (k & 1 ? 0.95 : 0.65), p[2]], 0x40382c);
    }
  }
  for (let i = 0; i <= n; i++) b.star(at(i / n)[0], at(i / n)[1] - 0.05, at(i / n)[2], 0.3, 0xf2b63a, 98, 2.4);
}

function coshamTree(b: Decor): void {
  b.foot = 5.8;
  const [[x, z]] = from(COSHAM, [2768.4, -5415.4]) as [P2];
  townTree(b, x, z, 6, 1.5, 37, 0xfff0d8, 230, { baubles: [RED, 0xd9a62e], label: 'Cosham Christmas tree' });
}

// ---------------------------------------------------------------- London Road and Fratton Road (shapes are an estimate)

/** Plain string of lights over a road: one deep curve and coloured lamps on it. */
function crossing(b: Decor, [x0, z0, x1, z1]: Row, high: number, k: number): void {
  const a: P3 = [x0, b.floor(x0, z0) + high, z0], c: P3 = [x1, b.floor(x1, z1) + high, z1];
  const colours = k & 1 ? [WHITE] : PARTY;
  b.string(a, c, 0.7, 0.42, colours, { size: 0.42, wire: 0x22262a }).string(a, c, 0.25, 0.3, WHITE, { size: 0.26, wire: 0x22262a });
  const yaw = (Math.atan2(x1 - x0, z0 - z1) * 180) / Math.PI + 90;
  for (const t of [0.25, 0.5, 0.75]) {
    const p = Decor.sag(a, c, 0.7, 4)[t * 4]!;
    b.star(p[0], p[1] - 0.55, p[2], 0.42, k & 1 ? 0xf4ead0 : 0xf2c04a, yaw, 2.4).bulb(p[0], p[1] - 0.55, p[2], WARM, { size: 1.3 });
  }
}

const roads = (id: string, x: number, z: number, size: number, rows: readonly Row[]): Place => ({
  id, x, z, size,
  parts: [(b) => {
    b.foot = b.floor(0, 0);
    rows.forEach(([x0, z0, x1, z1], k) => crossing(b, [x0 - x, z0 - z, x1 - x, z1 - z], 6.6, k));
  }],
});

const LONDON_ROWS: readonly Row[] = [
  [2008.2, -2555.4, 2031.5, -2544.6], [1998.4, -2529.4, 2017.2, -2520.6], [1983.8, -2486.6, 1999.3, -2479.4], [1959.3, -2437.7, 1977.1, -2430.1], [1947.5, -2408.3, 1965.9, -2401.2],
];
const FRATTON_ROWS: readonly Row[] = [
  [2108.9, -690.2, 2124.2, -689.6], [2107.7, -629.9, 2131.7, -630.3], [2109.7, -607.9, 2126, -608.2], [2111.5, -560, 2126, -560],
];

// ---------------------------------------------------------------- the square behind the Hot Walls

const HOT = { x: -18, z: 654 };

/** Market stall with a striped awning, its counter along -z. */
function stall(b: Decor, hex: number, seed: number): void {
  const [w, d] = [1.5, 1.1];
  b.light(WARM, 0.5, 0, 2.6, 0.9).paint(0xe9e6dc);
  for (const x of [-w, w]) for (const z of [-d, d]) b.bar([x, 0, z], [x, z < 0 ? 2.1 : 2.45, z], 0.07);
  b.paint(0x8a6844).box(0, 0.86, -d + 0.35, w * 2, 0.06, 0.8).paint(hex).quad([w, 0.05, -d - 0.06], [-w, 0.05, -d - 0.06], [-w, 0.88, -d - 0.06], [w, 0.88, -d - 0.06]);
  const n = 10;
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [-w - 0.15 + (i / n) * (w * 2 + 0.3), -w - 0.15 + ((i + 1) / n) * (w * 2 + 0.3)];
    b.paint(i & 1 ? hex : 0xf4f2ea);
    // Roof, the hanging edge with its round ends, and the back wall.
    b.quad([x1, 2.1, -d - 0.35], [x0, 2.1, -d - 0.35], [x0, 2.62, 0.2], [x1, 2.62, 0.2]).quad([x0, 2.42, d + 0.1], [x1, 2.42, d + 0.1], [x1, 2.62, 0.2], [x0, 2.62, 0.2]);
    b.quad([x0, 2.08, -d - 0.35], [x1, 2.08, -d - 0.35], [x1, 2.6, 0.2], [x0, 2.6, 0.2]).quad([x1, 2.4, d + 0.1], [x0, 2.4, d + 0.1], [x0, 2.6, 0.2], [x1, 2.6, 0.2]);
    b.quad([x1, 1.9, -d - 0.36], [x0, 1.9, -d - 0.36], [x0, 2.12, -d - 0.36], [x1, 2.12, -d - 0.36]).tri([x1, 1.9, -d - 0.36], [(x0 + x1) / 2, 1.78, -d - 0.36], [x0, 1.9, -d - 0.36]);
    b.quad([x0, 0.1, d], [x1, 0.1, d], [x1, 2.4, d], [x0, 2.4, d]).quad([x1, 0.1, d - 0.03], [x0, 0.1, d - 0.03], [x0, 2.4, d - 0.03], [x1, 2.4, d - 0.03]);
  }
  b.block([[-w, d], [w, d], [w, -d - 0.3], [-w, -d - 0.3]], -0.3, 2.3, 'Market stall').block([[-w, 0.6], [w, 0.6], [w, -0.5], [-w, -0.5]], 1.5, 2.58, 'Market stall');
  for (let i = 0; i < 9; i++) b.bulb(-w + (i / 8) * w * 2, 1.98, -d - 0.25, WARM, { size: 0.42, group: MARKET, day: 0.35 });
  b.bulb(0, 1.8, -0.2, WARM, { size: 1.5, group: MARKET, day: 0.1 }).pool(0, -2.2, 3, WARM, 0.24);
  b.tag('rich', (k) => {
    k.light(WARM, 1.1);
    for (let i = 0; i < 18; i++) {
      const x = -1.35 + (i % 9) * 0.335, z = -d + 0.15 + (i > 8 ? 0.32 : 0);
      k.paint([0x4f86b8, 0xe9dfc8, 0xc9763a, 0x7fae8e, 0xd9c04a][(i * 7 + seed) % 5]!);
      if ((i + seed) % 3) k.cyl(x, 0.92, z, 0.08, 0.12 + (i % 4) * 0.05, 8, 0.06);
      else k.box(x, 0.92, z, 0.2, 0.26, 0.05);
    }
    k.dark();
  });
  b.tag('open', (k) => k.light(WARM, 0.8).seller(0.4 - (seed % 3) * 0.4, 0.05, 0.35, [0x2d5f7a, 0x5a3a2a, 0x3a4a3a][seed % 3]!, [0xd9c04a, RED, 0xe9e2d0][seed % 3]!).dark());
}

function hotTree(b: Decor): void {
  b.foot = 3.2;
  // The trees of the square stand near Broad Street. Stalls and the tree have the free strip before the studios.
  const [[tx, tz]] = from(HOT, [-14.5, 653.4]) as [P2];
  townTree(b, tx, tz, 6.5, 1.65, 43, WARM, 110, { size: 0.62, baubles: [RED, 0x3f74b0, 0xd9a62e], label: 'Hotwalls Christmas tree' });
}

const STALLS = ([[-27.5, 645.8], [-23, 649], [-6.4, 660.7], [-1.9, 663.9]] as const).map(([x, z], i) => (b: Decor) => stand(b, x - HOT.x, z - HOT.z, 215, () => stall(b, i & 1 ? 0x2f6fae : 0x27598f, i)));

/** Bulb strings from masts beside the trees to the roof of the studios. */
function hotStrings(b: Decor): void {
  const masts = from(HOT, [-29.5, 636.8], [-21.5, 646.2], [-13.2, 656.4], [-4.6, 665.6], [4, 676]);
  const roof = from(HOT, [-44, 645], [-33, 652.7], [-22, 660.4], [-11, 668.1], [0, 675.8]);
  masts.forEach(([x, z], i) => {
    const y = b.floor(x, z);
    b.solid('Mast').paint(0x2f3a44).cyl(x, y, z, 0.08, 5.2, b.hi ? 7 : 4, 0.06).solid(null);
    const top: P3 = [x, y + 5.1, z];
    const next = masts[i + 1];
    if (next) b.string(top, [next[0], b.floor(...next) + 5.1, next[1]], 0.5, 0.55, WARM, { size: 0.5, day: 0.1 });
    for (const k of [i, i + 1]) {
      const r = roof[k];
      if (r) b.string(top, [r[0], y + 4.6, r[1]], 0.6, 0.55, WARM, { size: 0.5, day: 0.1 });
    }
  });
}

// ---------------------------------------------------------------- Southsea Castle

const CASTLE = { x: 1341.6, z: 1990.6 };
/** Outer edge of the walls, clockwise on a north-up map, and the top of each part. It follows models/seafront.ts. */
const EDGE: readonly (readonly [x: number, z: number, top: number])[] = [
  [1303.9, 1987.5, 8.2], [1307.6, 1979, 7.2], [1315.5, 1960.7, 7.2], [1323.8, 1964.2, 7.2], [1331.6, 1967.6, 7.2], [1335, 1959.6, 7.2], [1359, 1950.1, 7.2], [1368.5, 1974, 7.2],
  [1365.1, 1981.9, 7.2], [1381.7, 1989.1, 7.2], [1373.8, 2007.4, 8.2], [1370.1, 2015.9, 8.2], [1353.4, 2008.7, 8.2], [1341.2, 2014.2, 8.2], [1334.6, 2015, 8.2], [1328.5, 2012.4, 8.2],
  [1326.2, 2010, 8.2], [1320.1, 1994.4, 8.2],
];

function castle(b: Decor): void {
  EDGE.forEach(([x, z, top], i) => {
    const [x1, z1] = EDGE[(i + 1) % EDGE.length]!;
    const [p, q] = from(CASTLE, [x, z], [x1, z1]) as [P2, P2];
    b.wash(q, p, b.floor(p[0], p[1]) - 0.3, top + 0.02, 0x2f6bff, 0.6, 0.26, 0.14);
    // Small floodlights on the grass, one for each light patch.
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ox, oz] = [((q[1] - p[1]) / l) * 1.3, (-(q[0] - p[0]) / l) * 1.3];
    const n = Math.max(1, Math.round(l / 5));
    for (let k = 0; k < n; k++) {
      const [lx, lz] = [mix(p[0], q[0], (k + 0.5) / n) + ox, mix(p[1], q[1], (k + 0.5) / n) + oz];
      const y = b.floor(lx, lz);
      if (y > top - 1) continue;
      if (b.hi) b.paint(0x23272b).box(lx, y, lz, 0.4, 0.22, 0.26);
      b.bulb(lx, y + 0.3, lz, 0x6a9cff, { size: 0.55 });
    }
  });
  // The keep behind the walls takes some of the light too.
  b.at(0, 0, 0, 113.3, () => {
    const c: P2[] = [[-9.4, -9.5], [9.4, -9.5], [9.4, 9.5], [-9.4, 9.5]];
    c.forEach((p, i) => b.wash(c[(i + 1) % 4]!, p, 8.3, 13.6, 0x4a7dff, 0.3, 0.12, 0.1));
  });
}

export const streets: readonly Place[] = [
  { id: 'palmerston-road', ...PALM, size: 60, parts: [palmerTree, palmerBalls] },
  { id: 'cosham', ...COSHAM, size: 50, parts: [coshamTree, ...COSHAM_ROWS.map(([x0, z0, x1, z1]) => (b: Decor) => swag(b, [x0 - COSHAM.x, z0 - COSHAM.z, x1 - COSHAM.x, z1 - COSHAM.z], 6.4))] },
  { id: 'hotwalls', ...HOT, size: 30, parts: [hotTree, ...STALLS, hotStrings] },
  { id: 'southsea-castle', ...CASTLE, size: 40, parts: [castle] },
  roads('london-road', 1984, -2478, 80, LONDON_ROWS),
  roads('fratton-road', 2116, -625, 65, FRATTON_ROWS),
];
