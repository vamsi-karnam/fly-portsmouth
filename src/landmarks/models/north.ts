/** The north of the city: Lakeside North Harbour, Cosham and its hospital, Wymering, two supermarkets without a name and a hotel. */
import { BRICK, GLASS, Kit, METAL, PLAIN, RIBBON, SASH, STONE, TILES, type Model, type P2, type P3 } from '../kit';
import { arch, COOL, DARK, figure, lampPost, shift, tent, WARM, WHITE } from '../parts';
import { buttress, gothic, pane, parapet, pinnacle, plant, shopfront, stack, trolleys } from '../town-parts';

/** Box given by its edges. */
function slab(b: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, top?: number | null): void {
  b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, top);
}

// ---------------------------------------------------------------- Lakeside North Harbour
/**
 * Outlines: OpenStreetMap ways 1560310953 and 1540371918 (Lakeside 1000), 1540374847 to 1540374851 (2000), 1540375660,
 * 1540378227, 1540378693 (3000 to 5000), 1509647330 (hall between them), 1560304097 (canopy). Heights: LiDAR surface model.
 */
const LAKE = { x: 1575, z: -5060 };
const CONCRETE = 0xd8d4c8, LAKE_GLASS = 0x44565e, SOFFIT = 0x8f8f89;

/** Office block with white concrete bands and dark window bands. */
function office(b: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, floors: number, top = 0xb3b2ab): void {
  const h = (y1 - y0) / floors;
  b.paint(CONCRETE, RIBBON, 3.2, h);
  slab(b, x0, x1, z0, z1, y0, y1, top);
  if (!b.hi) return;
  // The concrete bands stand proud of the glass.
  b.paint(CONCRETE);
  for (let i = 0; i <= floors; i++) {
    const [lo, hi] = [i ? y0 + i * h - 0.18 * h : y0, i < floors ? y0 + i * h + 0.3 * h : y1 + 0.5];
    b.keep(() => { b.solid(null); for (const s of [0, 1]) { const z = s ? z1 + 0.18 : z0 - 0.18, x = s ? x1 + 0.18 : x0 - 0.18; b.box((x0 + x1) / 2, lo, z, x1 - x0 + 0.7, hi - lo, 0.36).box(x, lo, (z0 + z1) / 2, 0.36, hi - lo, z1 - z0); } });
  }
  b.solid('Lakeside North Harbour');
}

/** One of the four younger blocks: three terraces that go down to the lake. */
function terraces(b: Kit, x: number, z: number, yaw: number): void {
  b.at(x - LAKE.x, 0, z - LAKE.z, yaw, () => {
    office(b, 11, 19.6, -28, 28, 2.5, 8.4, 1, 0x9aa28c);
    office(b, 4.4, 11, -28, 28, 2.5, 12.5, 2, 0x9aa28c);
    office(b, -19.6, 4.4, -28, 28, 2.5, 16.4, 3);
    b.paint(CONCRETE, STONE, 2);
    for (const c of [-28.6, 28.6]) slab(b, -23.4, -17, c - 2.4, c + 2.4, 2, 17.6);
    slab(b, -27.5, -19.6, -4, 6, 2, 17.8);
    plant(b, -12, 16.4, -10, 7, 2, 11);
    plant(b, -12, 16.4, 13, 7, 2, 9);
  });
}

function lakeside(b: Kit): void {
  b.solid('Lakeside North Harbour');
  // Lakeside 1000: a long bar with two cross bars, glass hall in the middle of the north side.
  b.at(1690 - LAKE.x, 0, -4977 - LAKE.z, 121.5, () => {
    office(b, -10.6, 25.3, -73.3, 97.4, 2.6, 20.7, 4);
    for (const [z0, z1] of [[-41, -21.5], [45.2, 65]] as P2[]) {
      office(b, -28.6, -10.6, z0, z1, 2.6, 20.7, 4);
      office(b, 25.3, 43.2, z0, z1, 2.6, 20.7, 4);
    }
    b.paint(CONCRETE, STONE, 2);
    for (const [x, z, w, d] of [[7.3, -74.4, 9, 3.4], [7.3, 98.6, 9, 3.4], [44.2, -31.2, 3, 8], [44.2, 55.1, 3, 8], [-29.6, -31.2, 3, 8], [-29.6, 55.1, 3, 8]] as [number, number, number, number][]) b.box(x, 2, z, w, 19.8, d);
    // Plant rooms: two brown boxes set back on the roof.
    b.paint(0x8a7466, METAL, 1.5);
    slab(b, -2.7, 17.9, -58.5, -4.3, 20.7, 25.2, 0x9b9a94);
    slab(b, -2.7, 17.9, 28, 82.2, 20.7, 25.2, 0x9b9a94);
    // Glass hall with a sloping glass roof and white ribs.
    b.paint(0x7d98a0, GLASS, 2.6, 3.4);
    slab(b, -25, -10.6, -21.6, 45.2, 2.6, 22.4, null);
    b.paint(0x9db4ba, GLASS, 2.6, 3).quad([-25.6, 22.2, -21.8], [-25.6, 22.2, 45.4], [-10.6, 24.2, 45.4], [-10.6, 24.2, -21.8]);
    b.paint(WHITE);
    const ribs = b.hi ? 9 : 4;
    for (let i = 0; i < ribs; i++) b.box(-25.3, 2.6, -21 + (i * 65.6) / (ribs - 1), 0.4, 19.8, 0.4);
    b.box(-25.3, 21.9, 11.8, 0.7, 0.7, 67.6).box(-28, 6.4, 11.8, 6, 0.35, 14);
    // White canopy over the way to the door, with low shops on both sides.
    b.solid(null);
    for (const [x, r] of [[-38, 8.4], [-52, 8.6], [-66, 8.4]] as P2[]) {
      tent(b, x, 7, 12, r, 6, b.hi ? 10 : 6, [0xf4f3ee, 0xe9e8e2], 0.25);
      b.block(Kit.ring(x, 12, r * 0.5, 6), 9, 10.4, 'White canopy');
      if (b.hi) for (const [px, pz] of Kit.ring(x, 12, r * 0.98, 5)) b.paint(0xd2d6d8).cyl(px, 2.6, pz, 0.12, 4.4, 6);
      b.paint(0xd2d6d8).cyl(x, 2.6, 12, 0.18, 10.8, b.hi ? 8 : 4, 0.1);
      b.lamp(x, 6.4, 12, 4, WARM);
    }
    b.solid('Lakeside North Harbour');
    for (const [z0, z1] of [[-3.6, 7.2], [17.3, 27.5]] as P2[]) {
      b.paint(0x55666d, GLASS, 1.8, 3.4).light(WARM, 0.35);
      slab(b, -88.4, -48.9, z0, z1, 2.4, 5.8, 0x4d4f4e);
      b.dark().paint(0x3f4342);
      slab(b, -89.2, -48.1, z0 - 0.6, z1 + 0.6, 5.8, 6.2);
    }
    b.solid(null);
    for (const z of [-46, 76]) lampPost(b, -26, 2.6, z, 5, COOL);
    b.solid('Lakeside North Harbour');
  });
  // Lakeside 2000: terraces to the lake over a tall glass ground floor.
  b.at(1543.5 - LAKE.x, 0, -5002 - LAKE.z, 121.5, () => {
    b.paint(LAKE_GLASS, GLASS, 3, 4.4);
    slab(b, 9.8, 29.6, -38.8, 38.7, 2, 7.2, 0x9aa28c);
    b.paint(CONCRETE);
    slab(b, 9.8, 30.2, -39.3, 39.2, 6.9, 7.5, 0x9aa28c);
    office(b, 2.6, 9.8, -19.2, 36.9, 2.5, 12.4, 2, 0x9aa28c);
    office(b, -4.7, 2.6, -19.2, 36.9, 2.5, 16.4, 3, 0x9aa28c);
    office(b, -28.3, -4.7, -19.2, 36.9, 2.5, 20.2, 4);
    b.paint(CONCRETE, STONE, 2);
    slab(b, -35.5, -28.3, 4.5, 14.5, 2, 22.2);
    slab(b, -29.6, -23, -22, -18, 2, 21.6);
    slab(b, -29.6, -23, 35.8, 39.6, 2, 21.6);
    plant(b, -16, 20.2, -4, 9, 2.4, 14);
    plant(b, -16, 20.2, 22, 9, 2.4, 14);
    // Outer stairs that cross the terraces in a V.
    if (b.hi) {
      b.solid(null).paint(0xebe8df);
      for (const s of [-1, 1]) b.bar([-4.2, 20.6, 8.8 + s * 1.5], [10, 7.6, 8.8 + s * 9], 1.2, 0.35).bar([-4.2, 21.6, 8.8 + s * 1.5], [10, 8.6, 8.8 + s * 9], 0.1, 0.1);
      b.solid('Lakeside North Harbour');
    }
  });
  terraces(b, 1465, -5069.9, 121.5);
  terraces(b, 1422.3, -5129.2, 166.5);
  terraces(b, 1472.4, -5181, 31.6);
  // Hall between the blocks and the low service buildings.
  b.at(1527.8 - LAKE.x, 0, -5088.2 - LAKE.z, 31.6, () => {
    b.paint(LAKE_GLASS, GLASS, 3, 3.1);
    slab(b, -9.2, 9.2, -24, 24, 2.4, 11.8, SOFFIT);
    b.paint(0x9db4ba, GLASS, 2.6, 2.6).gable(0, 11.8, 0, 9, 2.4, 44, 0x9db4ba, 0, GLASS);
    b.paint(CONCRETE);
    slab(b, -9.8, 9.8, -24.6, 24.6, 11.4, 12);
  });
  const low = (ring: P2[], top: number): void => void b.paint(CONCRETE, RIBBON, 3.2, top - 2.4).prism(shift(ring, LAKE.x, LAKE.z), 2.4, top, SOFFIT);
  low([[1604.1, -5067.2], [1559.1, -5094.8], [1567.9, -5109.1], [1612.9, -5081.6]], 7.2);
  low([[1615.7, -5086.2], [1570.7, -5113.7], [1576.4, -5122.9], [1621.4, -5095.3]], 9);
  low([[1579, -5020], [1562, -5030.5], [1575.7, -5039.9], [1588.9, -5033.1]], 7);
  low([[1562, -5030.5], [1526.6, -5052.1], [1553.9, -5096.5], [1572, -5085.4], [1551, -5051]], 7);
  low([[1607.7, -5063.6], [1603.6, -5056.9], [1591.4, -5065.5], [1562, -5079], [1566, -5089]], 7);
  b.solid(null);
}

// ---------------------------------------------------------------- Queen Alexandra Hospital
/** Outline: OpenStreetMap relation 7328259, ways 484901377 and 484901378. Heights: LiDAR surface model. Local -z looks east, +x south. */
const QA = { x: 2571, z: -6052 };
const DARK_BRICK = 0x6a5247, CREAM = 0xd9d2c1, SILVER = 0xb9bec1, TERRA = 0x9d5a44;
const PANELS = [0x2f6ea5, 0x3f9a58, 0xd98a2b, 0x2f6ea5, 0xb23b3b, 0x55a0c4];

/** Coloured panels between the windows of a wall. Seen from outside, p is left and q is right. */
function strips(b: Kit, p: P2, q: P2, y0: number, floors: number, h: number, seed: number): void {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.floor(l / (b.hi ? 3.2 : 9));
  const [nx, nz] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
    const k = (i * 7 + f * 5 + seed) % 11;
    if (k > 5) continue;
    const a = (i + 0.25 + (k % 3) * 0.2) / n, c = a + 0.85 / l;
    const at = (t: number): P2 => [p[0] + (q[0] - p[0]) * t + nx * 0.12, p[1] + (q[1] - p[1]) * t + nz * 0.12];
    b.paint(PANELS[k]!).wall(at(a), at(c), y0 + (f + 0.32) * h, y0 + (f + 0.82) * h);
  }
}

/** Air ambulance, without marks. */
function helicopter(b: Kit, x: number, y: number, z: number, yaw: number): void {
  b.at(x, y, z, yaw, () => {
    const ring = (d: number, w: number, lo: number, hi: number): P3[] => Array.from({ length: 8 }, (_, i): P3 => {
      const a = (-(i + 0.5) / 8) * Math.PI * 2;
      return [Math.sin(a) * w, (lo + hi) / 2 + (Math.cos(a) * (hi - lo)) / 2, d];
    });
    b.paint(0xe3c72a).loft([ring(2, 0.3, 1.5, 2.2), ring(1.2, 0.85, 0.7, 2.5), ring(-0.8, 0.95, 0.55, 2.6), ring(-2, 0.75, 0.6, 2.3), ring(-2.9, 0.2, 0.9, 1.5)], { smooth: true, caps: true });
    b.paint(0x1d272d).loft([ring(-1.1, 0.97, 1.4, 2.5), ring(-2, 0.79, 1.4, 2.25), ring(-2.7, 0.35, 1.3, 1.75)], { smooth: true });
    b.paint(0x2c7a45).tube([[0, 1.95, 1.7], [0, 2.1, 4], [0, 2.2, 5.6]], (t) => 0.28 - t * 0.14, 6).bar([0, 1.6, 5.4], [0, 3.4, 6.1], 0.16, 0.9);
    b.paint(0x2b3034).cyl(0, 2.5, -0.2, 0.2, 0.7, 6);
    for (let i = 0; i < 4; i++) b.at(0, 3.15, -0.2, i * 90 + 25, () => b.bar([0, 0, 0], [0, -0.05, -5], 0.28, 0.05));
    for (const s of [-1, 1]) b.bar([s * 0.95, 0.1, 1.6], [s * 0.95, 0.1, -1.9], 0.1).bar([s * 0.95, 0.1, 0.8], [s * 0.6, 0.7, 0.7], 0.08).bar([s * 0.95, 0.1, -1], [s * 0.6, 0.7, -0.9], 0.08);
  });
}

function hospital(b: Kit): void {
  const label = 'Queen Alexandra Hospital';
  b.solid(label);
  b.at(0, 0, 0, 87.6, () => {
    /** Older wards: cream bands, dark brick ends, brown boxes on the roof. */
    const ward = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): void => {
      const floors = Math.max(1, Math.round((y1 - y0) / 4));
      b.paint(CREAM, RIBBON, 2.8, (y1 - y0) / floors);
      slab(b, x0, x1, z0, z1, y0, y1, 0x9c9a94);
      b.paint(DARK_BRICK, BRICK).solid(null);
      for (const x of [x0, x1]) for (const z of [z0, z1]) b.box(x, y0, z, 2.6, y1 - y0 + 0.4, 2.6);
      b.solid(label);
    };
    // The large old block with its light wells.
    ward(-37, -21, -110, -63, 36, 56);
    ward(-10, 10, -110, -63, 34, 56);
    ward(27, 43, -110, -63, 33, 56);
    ward(-21, 27, -110, -97, 34, 56);
    ward(-21, 27, -73, -63, 34, 56);
    ward(-37, 43, -44, -36, 33, 48);
    ward(-37, -12, -34, 38, 33, 56);
    ward(-12, 9, -34, 38, 33, 52);
    ward(9, 43, -34, -20, 33, 56);
    ward(9, 43, -11, 6, 33, 57);
    ward(9, 43, 14, 44, 33, 56.4);
    b.paint(DARK_BRICK, BRICK);
    slab(b, 1, 12, -6, 5, 33, 63.2);
    slab(b, 2, 10, 24, 44, 33, 58.4);
    slab(b, -30, -20, -8, 14, 56, 60);
    slab(b, 14, 32, -8, 3, 56, 59.4, 0x7f7c76);
    b.paint(0x7d8385, METAL, 1.4);
    slab(b, 14, 34, 18, 32, 56, 58.6);
    for (const z of [-104, -88, -72]) plant(b, 35, 56, z, 7, 2.2, 7);
    // Wards in the south-west, white with dark bands.
    ward(43, 62, 12, 56, 30, 49);
    ward(-21, 8, 48, 116, 36, 50.4);
    ward(8, 70, 62, 82, 33, 54.6);
    ward(8, 70, 86, 116, 32, 53.6);
    ward(68, 100, 46, 92, 28.5, 49.4);
    ward(43, 86, -38, 8, 31, 56);
    ward(60, 74, 0, 46, 30, 57);
    b.paint(DARK_BRICK, BRICK);
    slab(b, 66, 74, 36, 46, 30, 64);
    // New front block of 2009: silver panels, coloured strips, a gently hollow south face and a dark roof with wide edges.
    const S = (t: number): P2 => [128.6 - Math.sin(t * Math.PI) * 3.4, 14 - t * 52];
    const n = b.hi ? 10 : 4;
    const south = Array.from({ length: n + 1 }, (_, i) => S(i / n));
    const [y0, floors, h] = [30.4, 6, 4.35];
    const ringTop: P2[] = [...south, [86, -38], [86, 14]];
    const face = (p: P2, q: P2, seed: number): void => {
      b.paint(SILVER, RIBBON, 2.6, h).wall(p, q, y0, y0 + floors * h);
      strips(b, p, q, y0, floors, h, seed);
    };
    for (let i = 0; i < n; i++) face(south[i]!, south[i + 1]!, i * 3);
    face(south[n]!, [86, -38], 4);
    face([86, -38], [86, 14], 1);
    b.paint(TERRA, BRICK).wall([86, 14], south[0]!, y0, y0 + floors * h);
    b.paint(0xa7acad).cap(ringTop, y0 + floors * h).cap(ringTop, y0, true);
    b.block(ringTop, y0, y0 + floors * h, label);
    parapet(b, ringTop, y0 + floors * h, 1, 0xd3d7d9, 0.4);
    b.paint(0x4b5257, METAL, 1.1);
    slab(b, 91, 121, -32, 8, y0 + floors * h, 60.6, null);
    b.paint(0x3e454a);
    slab(b, 88.5, 125.6, -34.5, 10.5, 60.6, 61.4);
    // Glass ground floor, set back, with slanting white legs.
    b.paint(0x5f7680, GLASS, 2.4, 3.6).light(WARM, 0.5);
    slab(b, 89, 122, -34, 11, 26, y0, null);
    b.dark().solid(null).paint(0xe7e9e8);
    for (let i = 0; i < 6; i++) b.bar([124, 26, 8 - i * 8], [126, y0, 4 - i * 8], 0.45).bar([124, 26, 8 - i * 8], [126, y0, 11 - i * 8], 0.45);
    b.solid(label);
    // South-west wing: terracotta tiles in two tones, a glass stair and silver panels.
    b.paint(TERRA, BRICK);
    slab(b, 100, 127, 60, 110, 28, 55.4, 0xa7acad);
    slab(b, 90, 127, 15, 34, 28, 53.6, 0xa7acad);
    b.paint(0xb9714f);
    const patch = b.hi ? 90 : 16;
    for (let i = 0; i < patch; i++) {
      const [u, v] = [(i * 0.618034) % 1, (i * 0.381966 * 1.7) % 1];
      b.box(127.03, 29.5 + v * 24, 61.5 + u * 46, 0.08, 0.5, 2.4);
    }
    b.paint(0x4f666f, GLASS, 1.6, 3.6);
    slab(b, 126, 127.8, 80, 84, 28, 56.4);
    for (let f = 0; f < 5; f++) pane(b, 127, 31 + f * 4.4, 24.5, 90, 7, 2, [4, 1], 0x4b5257);
    b.solid(label).paint(SILVER, RIBBON, 2.8, 4.4);
    slab(b, 100, 126, 34, 60, 28, 50, 0xa7acad);
    strips(b, [126, 60], [126, 34], 28, 5, 4.4, 2);
    b.paint(0x3e454a);
    slab(b, 102, 121, 64, 100, 57.4, 58.2);
    b.paint(0x4b5257, METAL, 1.1);
    slab(b, 104, 119, 66, 98, 55.4, 57.4, null);
    // Helipad: five-sided deck on a steel frame, bridge to the wards.
    const pad: P2[] = [[-61.7, -56.8], [-91, -110.4], [-119, -81.5], [-126.7, -49.2], [-84.2, -48.7]].map(([x, z]) => [x!, z!]);
    b.paint(0x33594a).prism(pad, 58.6, 59.4);
    b.solid(null);
    b.paint(0x7c868b).cap(pad, 58.6, true);
    for (const [x, z] of [...pad, [-90, -78], [-75, -78], [-104, -66], [-90, -58]] as P2[]) b.cyl(x * 0.985, 36, z * 0.985 - 1, 0.45, 22.7, b.hi ? 7 : 4, 0.45, null);
    if (b.hi) pad.forEach((p, i) => {
      const q = pad[(i + 1) % pad.length]!;
      b.bar([p[0] * 0.985, 57.6, p[1] * 0.985 - 1], [q[0] * 0.985, 57.6, q[1] * 0.985 - 1], 0.5, 1.2).bar([p[0] * 0.985, 48, p[1] * 0.985 - 1], [q[0] * 0.985, 57, q[1] * 0.985 - 1], 0.25);
    });
    b.solid(label).paint(0x8f979a);
    slab(b, -62, -37, -66, -62, 55.4, 56.2);
    slab(b, -66, -58, -70, -62, 36, 57.4);
    b.solid(null);
    const c: P2 = [-96, -72];
    b.paint(WHITE);
    pad.forEach((p, i) => {
      const q = pad[(i + 1) % pad.length]!, inside = (v: P2): P3 => [c[0] + (v[0] - c[0]) * 0.9, 59.43, c[1] + (v[1] - c[1]) * 0.9];
      b.bar(inside(p), inside(q), 0.5, 0.06);
    });
    b.box(c[0], 59.4, c[1], 9, 0.07, 3).box(c[0], 59.4, c[1], 3, 0.075, 9);
    b.paint(0xe0bd2e);
    const ringOut = Kit.ring(c[0], c[1], 8.2, b.hi ? 24 : 10);
    ringOut.forEach((p, i) => b.bar([p[0], 59.44, p[1]], [ringOut[(i + 1) % ringOut.length]![0], 59.44, ringOut[(i + 1) % ringOut.length]![1]], 0.8, 0.06));
    if (b.hi) {
      b.paint(0x4a5257).rail(pad.map((p): P3 => [p[0], 58.6, p[1]]), 0.7, 5, 0.04);
      helicopter(b, c[0], 59.5, c[1], 40);
    }
    for (const p of pad) b.lamp(p[0] * 0.99, 59.8, p[1] * 0.99, 2.2, 0x7dffa0);
  });
  // Two pale towers on an H plan for staff and offices.
  for (const [x, z] of [[2643.2, -5893.6], [2717, -5896.9]] as P2[]) {
    b.solid(label).at(x - QA.x, 0, z - QA.z, -2.6, () => {
      b.paint(0xd6bfae, SASH, 2.3, 2.85);
      slab(b, -9.6, -2.1, -13.8, 13.8, 25.4, 48.2, 0x9c9a94);
      slab(b, 2.1, 9.6, -13.8, 13.8, 25.4, 48.2, 0x9c9a94);
      slab(b, -2.1, 2.1, -4, 4, 25.4, 49, 0x9c9a94);
      b.paint(DARK_BRICK, BRICK);
      slab(b, -3.6, 3.6, -5, 5, 48.2, 51.4);
      b.paint(0xc3ab9a);
      for (const s of [-1, 1]) slab(b, s * 5.85 - 0.5, s * 5.85 + 0.5, -14, 14, 25.4, 48.6);
    });
  }
  b.solid(null);
}

// ---------------------------------------------------------------- St Philip's Church, Cosham
/** Outline: OpenStreetMap way 866713607. Heights: LiDAR surface model. Local -z looks south-east. */
const PHILIP = { x: 3594, z: -4797 };
function stPhilip(b: Kit): void {
  const g = 2.6, brick = 0x96553f, stone = 0xbdb29b, slate = 0x545a60;
  b.at(0, 0, 0, 123, () => {
    b.solid("St Philip's Church");
    b.paint(brick, BRICK).box(0, g, -0.1, 18.4, 10.8, 23.2, null).gable(0, g + 10.8, -0.1, 18.4, 3.8, 23.2, slate, 0.2);
    b.paint(brick, BRICK).box(-0.4, g, -15.1, 8.2, 10.6, 7, null).gable(-0.4, g + 10.6, -15.1, 8.2, 3.4, 7, slate, 0.2);
    b.paint(stone).box(9.3, g + 10.5, -0.1, 0.3, 0.45, 23.4).box(-9.3, g + 10.5, -0.1, 0.3, 0.45, 23.4).box(0, g, -0.1, 18.8, 0.7, 23.6);
    // Tall windows in pairs, brick piers with stone pinnacles between them.
    for (const s of [-1, 1]) {
      for (const z of [8.4, 3.2, -3.4, -8.6]) gothic(b, s * 9.2, g + 3, z, s * 90, 2.1, 6.2, 3, stone);
      for (const z of [11.4, -0.1, -11.6]) {
        b.paint(brick, BRICK);
        buttress(b, s * 9.2, g, z, s * 90, 1.1, 1, 12.6);
        b.box(s * 9.2, g + 10.8, z, 1.1, 1.6, 1.1);
        pinnacle(b, s * 9.2, g + 12.4, z, 0.45, 2.6, stone);
      }
      for (const e of [-1, 1]) gothic(b, s * 6.4, g + 3.2, e * 11.6 - 0.1, e > 0 ? 180 : 0, 2, 5.4, 3, stone);
    }
    gothic(b, -0.4, g + 4, -18.6, 0, 3.4, 7, 4, stone);
    // West front: tall stepped middle part with the door, a stone niche and the bell-cote.
    b.paint(brick, BRICK).box(0, g, 11.9, 6.6, 13, 1.5).box(0, g + 13, 11.9, 4.4, 1.5, 1.5).box(0, g + 14.5, 11.9, 3, 0.9, 1.5);
    b.paint(stone).box(0, g + 13, 11.9, 6.9, 0.25, 1.8).box(0, g + 14.5, 11.9, 4.7, 0.25, 1.8).box(0, g + 15.4, 11.9, 3.2, 0.3, 1.8);
    b.solid(null);
    for (const x of [-0.95, 0.95]) for (const z of [11.4, 12.4]) b.paint(stone).box(x, g + 15.7, z, 0.42, 2.1, 0.42);
    b.paint(stone).box(0, g + 17.8, 11.9, 2.7, 0.35, 1.7).at(0, 0, 11.9, 0, () => b.gable(0, g + 18.15, 0, 2.7, 0.9, 1.7, stone, 0.1, PLAIN));
    b.paint(0x8a6f3a).cyl(0, g + 16.3, 11.9, 0.5, 0.9, b.hi ? 9 : 5, 0.25);
    b.solid("St Philip's Church");
    arch(b, 0, g, 12.68, 180, 1.8, 3.6, 0x2d2119, { pointed: true, rim: [0.4, stone] });
    if (b.hi) b.paint(stone).box(0, g + 8.4, 12.7, 1.4, 2.6, 0.2).keep(() => figure(b, 0, g + 8.7, 12.9, 180, 1.8, 0xa89d86));
    // Low halls on the north-east side.
    b.paint(brick, SASH, 2.4, 3.4).box(-11.8, g, -8.6, 5, 5.4, 9.6, null);
    b.paint(brick, BRICK).hip(-11.8, g + 5.4, -8.6, 5, 2, 9.6, slate, 0.4);
    b.paint(brick, SASH, 2.4, 3).box(-7, g, 13.2, 6, 3.6, 3.4, 0x8b8882);
    b.solid(null);
    lampPost(b, 4.6, g, 15, 3.6);
  });
}

// ---------------------------------------------------------------- Wymering Manor
/** Outline: OpenStreetMap way 491692048. Heights: LiDAR surface model. */
const WYM = { x: 1988, z: -5586 };
function wymering(b: Kit): void {
  const g = 7.4, wall = 0xe9e6db, roof = 0x84543b, old = 0x67473a, trim = 0x2b2725, brick = 0x8d4b38;
  b.at(0, 0, 0, 9, () => {
    b.solid('Wymering Manor');
    /** Two-storey wing with its ridge along yaw and a tall gable at both ends. */
    const range = (x: number, z: number, yaw: number, w: number, l: number, eaves: number, ridge: number, hex: number): void => {
      b.at(x, 0, z, yaw, () => {
        b.paint(wall).box(0, g - 0.4, 0, w, eaves - g + 0.4, l, null).gable(0, eaves, 0, w, ridge - eaves, l, hex, 0.12);
        b.paint(0xf3f0e6);
        for (const s of [-1, 1]) for (const e of [-1, 1]) b.bar([e * (w / 2 + 0.25), eaves - 0.15, s * (l / 2 + 0.08)], [0, ridge + 0.1, s * (l / 2 + 0.08)], 0.32, 0.3);
      });
    };
    range(7, -12.2, 90, 5.4, 12.8, 13.4, 17.2, roof);
    range(7.4, 1.4, 90, 6, 11.6, 13, 17.2, old);
    range(4.2, -5.6, 0, 6, 11, 13, 17, old);
    // Flat part between the two east gables.
    b.paint(wall).box(9.6, g - 0.4, -5.4, 6.4, 6.6, 8, 0x8d9698);
    b.paint(0xf3f0e6).box(9.6, g + 6, -5.4, 6.8, 0.3, 8.3, 0x8d9698);
    range(-5.4, 2.3, 90, 6.6, 14, 11.6, 15.2, roof);
    range(-5.4, 10, 0, 6.2, 11.6, 11, 14.2, old);
    // Rounded west end.
    b.paint(wall).lathe(-12.4, 2.3, [[3.3, g - 0.4], [3.3, 11.6]], b.hi ? 14 : 7, { from: 180, to: 360 }).paint(roof, TILES).lathe(-12.4, 2.3, [[3.6, 11.4], [0.05, 15.2]], b.hi ? 14 : 7, { from: 180, to: 360 });
    b.block(Kit.ring(-12.4, 2.3, 3.2, 8), g, 11.8, 'Wymering Manor');
    // Round bay with a balustrade on the garden side.
    b.paint(wall).cyl(0.8, g - 0.4, -11.9, 2.6, 7, b.hi ? 16 : 8, 2.6, 0x9a9688);
    b.paint(0xf3f0e6).cyl(0.8, g + 2.9, -11.9, 2.72, 0.25, b.hi ? 16 : 8).cyl(0.8, g + 6.4, -11.9, 2.75, 0.25, b.hi ? 16 : 8);
    b.solid(null);
    if (b.hi) {
      const ring = Kit.ring(0.8, -11.9, 2.5, 26);
      b.paint(0x7d6a5c);
      for (const [x, z] of ring) b.box(x, g + 6.6, z, 0.16, 0.6, 0.16);
      ring.forEach((p, i) => b.bar([p[0], g + 7.3, p[1]], [ring[(i + 1) % ring.length]![0], g + 7.3, ring[(i + 1) % ring.length]![1]], 0.26, 0.16));
    }
    for (const a of [-90, -40, -140]) for (const y of [0.5, 3.6]) b.at(0.8, g + y, -11.9, a, () => pane(b, 0, 0, -2.56, 0, 1.1, 2, [3, 4]));
    // Windows, shutters and doors of the east front.
    for (const z of [-12.2, 1.4]) {
      pane(b, 13.45, g + 0.7, z, 90, 2, 1.6, [4, 2]);
      pane(b, 13.45, g + 3.7, z, 90, 1.5, 1.9, [3, 3]);
      pane(b, 13.45, g + 6.9, z, 90, 0.8, 1.2, [2, 2]);
      b.paint(trim);
      if (b.hi) for (const s of [-1, 1]) b.box(13.5, g + 3.7, z + s * 1.15, 0.1, 1.9, 0.6);
    }
    for (const z of [-7.6, -3.2]) for (const y of [0.8, 3.7]) pane(b, 12.82, g + y, z, 90, 1.8, 1.7, [4, 3]);
    b.paint(trim).box(13.1, g + 2.5, -5.4, 0.9, 0.16, 1.6);
    arch(b, 12.8, g, -5.4, 90, 1.1, 2.3, trim);
    // South and west windows.
    for (const x of [4.4, 10]) for (const y of [0.8, 3.6]) pane(b, x, g + y, 4.42, 180, 1.5, 1.6, [3, 3]);
    for (const x of [3.4, 9.6]) for (const y of [0.8, 3.6]) pane(b, x, g + y, -14.92, 0, 1.5, 1.6, [3, 3]);
    for (const z of [7.4, 10.4, 13.4]) for (const s of [-1, 1]) pane(b, -5.4 + s * 3.12, g + 0.9, z, s * 90, 1.6, 1.3, [4, 2]);
    pane(b, -5.4, g + 0.9, 15.82, 180, 1.8, 1.4, [4, 2]);
    pane(b, -5.4, g + 3.9, 15.82, 180, 1, 1.1, [2, 2]);
    for (const x of [-10, -6, -2.6]) pane(b, x, g + 0.9, -1.02, 0, 1.4, 1.4, [3, 2]);
    // Dormer and the tall brick chimneys.
    b.paint(wall).box(-3.6, 12.6, 0.4, 2.6, 1.5, 2, 0x6b4a3c);
    pane(b, -3.6, 12.8, -0.62, 0, 2.2, 1, [4, 2]);
    b.solid('Wymering Manor').paint(brick, BRICK);
    stack(b, 1, 11, -6, 1.2, 1.9, 9.6, 3);
    stack(b, 8.4, 14, 1.4, 1.9, 1.1, 5.2, 4);
    stack(b, 6, 14, -12.2, 1.6, 1.1, 5, 3);
    stack(b, -7.6, 11, 4.4, 1.7, 1, 6.6, 3);
    b.solid(null).lamp(13.4, g + 2.6, -5.4, 2.4, WARM);
  });
}

// ---------------------------------------------------------------- Two supermarkets, without a name
/** Very large single-storey supermarket. Outline: OpenStreetMap ways 502158996 and 502158995. Heights: LiDAR surface model. */
const MART = { x: 848, z: -5447 };
function mart(b: Kit): void {
  const g = 2.9, wall = 0xd9d9d3, dark = 0x59636a;
  b.at(0, 0, 0, 8, () => {
    b.solid('Supermarket');
    b.paint(wall, METAL, 1.4);
    slab(b, -48, 31.2, -70.8, 27.2, g, 9.9, 0xbabdbb);
    b.paint(0xa9684a, BRICK);
    slab(b, -11.3, 53, -3, 35.5, g - 0.2, 8.6, 0xb0b3b1);
    slab(b, 11.3, 43, 35.5, 50.8, g - 0.2, 7.4, 0xb0b3b1);
    slab(b, 31, 37.2, -58.6, -5, g, 8.9, 0xb0b3b1);
    // Brick foot and a raised edge.
    b.solid(null).paint(0xa9684a, BRICK);
    for (const [x0, x1, z0, z1] of [[-48.1, 31.3, -70.95, -70.8], [-48.1, -11.3, 27.2, 27.35]] as [number, number, number, number][]) slab(b, x0, x1, z0, z1, g - 0.2, g + 1.4);
    parapet(b, [[-48, 27.2], [31.2, 27.2], [31.2, -70.8], [-48, -70.8]], 9.8, 1, 0xe8e9e6, 0.4);
    // Skylights, plant and a low glass ridge on the roof.
    b.paint(0xdbe5e8);
    for (let i = 0; i < 5; i++) for (let k = 0; k < (b.hi ? 6 : 3); k++) b.box(-34 + i * 14, 9.9, -60 + k * (b.hi ? 15 : 32), 7, 0.35, 1.5);
    for (const [x, z] of [[10, 12], [24, 12], [40, 10], [24, 28], [36, 24]] as P2[]) plant(b, x, 8.6, z, 6, 1.8, 5);
    // Front to the car park in the west: deep canopy on round posts, glass, a higher entrance hall.
    b.solid('Supermarket').paint(0xe3e5e3);
    slab(b, -55, -47.8, -74.2, 27.3, 7.4, 8.2, 0xc9cccb);
    b.solid(null).paint(wall, METAL, 1.4).wall([-48.02, -70.8], [-48.02, 27.2], 8.2, 10.8);
    for (let i = 0; i < (b.hi ? 14 : 5); i++) b.paint(0xb9bfc1).cyl(-54, g - 0.2, -72 + (i * 97) / (b.hi ? 13 : 4), 0.2, 4.8, b.hi ? 8 : 4, 0.2, null);
    for (const [z, w] of [[-54, 26], [-2, 30]] as P2[]) shopfront(b, -48.02, g, z, 270, w, 4.2, 2);
    b.solid('Supermarket').paint(0x7d98a0, GLASS, 2.2, 4).light(WARM, 0.45);
    slab(b, -56.5, -44, -36, -22, g, 11.4, null);
    b.dark();
    b.at(-50.2, 0, -29, 90, () => b.paint(0x7d98a0, GLASS, 2.2, 3).gable(0, 11.4, 0, 14, 2.8, 12.6, 0xc4c9ca, 0.8, METAL));
    b.solid(null).paint(dark).box(-56.6, g + 3, -29, 0.4, 0.4, 14.2);
    // Delivery side.
    b.paint(dark, METAL, 0.5);
    for (const z of [-50, -42, -34, -26]) b.wall([37.3, z + 2.2], [37.3, z - 2.2], g, g + 4.2);
    b.solid('Yard wall').paint(0xa9684a, BRICK);
    slab(b, 53.4, 54, -39.2, -5.2, g - 0.3, 5.6);
    slab(b, 48, 54, -39.4, -38.9, g - 0.3, 5.6);
    b.solid(null);
    trolleys(b, -51.5, g - 0.1, 33, 90, 8);
    trolleys(b, -51.5, g - 0.1, -82, 90, 8);
    for (const z of [-60, -29, 4]) b.lamp(-52, 6.9, z, 3, 0xfff0d8);
  });
}

/** Discount supermarket: one low hall with a roof that rises to the car park. Outline: OpenStreetMap way 578665412. */
const DISCOUNT = { x: 788, z: -5710 };
function discount(b: Kit): void {
  const g = 6;
  b.at(0, 0, 0, 8, () => {
    b.solid('Supermarket').paint(0xd9dcdb, METAL, 1.5);
    slab(b, -17, 14.4, -27.3, 31.8, g, 10.4, null);
    slab(b, -17, -5.6, -32.7, -27.3, g, 10.6, 0x8a9092);
    b.solid(null).paint(0x4d565b, METAL, 1.4);
    // Roof with one slope and a deep dark edge.
    b.quad([-17.6, 10.5, -28], [-17.6, 10.5, 32.5], [15.4, 11.6, 32.5], [15.4, 11.6, -28]);
    b.block([[-17, 31.8], [14.4, 31.8], [14.4, -27.3], [-17, -27.3]], 10.3, 11.3, 'Supermarket');
    b.paint(0x3b444a);
    slab(b, 15, 15.5, -28.1, 32.6, 10.3, 11.7);
    for (const [z, s] of [[32.4, 1], [-27.9, -1]] as P2[]) {
      const p: [P3, P3, P3, P3] = [[-17.6, 9.8, z], [15.5, 10.3, z], [15.5, 11.7, z], [-17.6, 10.6, z]];
      if (s > 0) b.quad(...p);
      else b.quad(p[1], p[0], p[3], p[2]);
    }
    // Grey foot, a long glass front to the east and a corner entrance under a canopy.
    b.paint(0x7c8488, BRICK);
    slab(b, -17.1, 14.5, 31.8, 31.95, g, g + 1);
    slab(b, -17.15, -17, -27.3, 31.8, g, g + 1);
    shopfront(b, 14.42, g, 16, 90, 29, 3.7, 1.9);
    shopfront(b, 14.42, g + 1.9, -13, 90, 24, 1.6, 2.4);
    shopfront(b, 6.6, g, 31.84, 180, 14, 3.7, 1.9);
    b.solid('Shop canopy').paint(0xe3e5e3);
    slab(b, 14.4, 18, 0.6, 32.4, 9.7, 10.1);
    b.solid(null);
    for (const z of [2, 12, 22, 31.6]) b.paint(0x8b9194).box(17.6, g, z, 0.18, 3.7, 0.18);
    b.paint(0x2f4858).box(14.7, g + 3.9, 24, 0.2, 0.5, 14);
    for (const [x, z] of [[-8, -14], [-8, 8], [4, -20]] as P2[]) plant(b, x, 10.9, z, 4, 1.3, 4);
    // Solar panels, as most new shops have.
    b.paint(0x27384a);
    if (b.hi) for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) b.box(1 + k * 6, 11.3 + k * 0.2, -8 + i * 5.4, 4.8, 0.12, 3.4);
    trolleys(b, 16.6, g, -4.4, 0, 7);
    for (const z of [6, 16, 26]) b.lamp(16.4, 9.5, z, 2.8, 0xfff0d8);
  });
}

// ---------------------------------------------------------------- Hotel at the motorway
/** Outline: OpenStreetMap way 92032208, moved to the LiDAR surface model. No name on the building. */
const HOTEL = { x: 1125, z: -5537 };
function hotel(b: Kit): void {
  const g = 5.6;
  b.solid('Hotel');
  b.paint(0xc8ccd0, RIBBON, 3, 3.6);
  slab(b, 8.4, 24.8, -26.4, 27, g, 28.6, 0x8f9496);
  b.paint(0x2e3c4e, METAL, 1.2);
  slab(b, 8.8, 24.4, -21.6, -6, 28.6, 33, 0x70777c);
  b.solid(null);
  // Panels in three tones, like a chessboard.
  const rows = 6, cols = b.hi ? 17 : 8;
  const step = 53.4 / cols;
  for (let f = 0; f < rows; f++) for (let i = 0; i < cols; i++) {
    const k = (i * 3 + f * 5 + ((i * f) % 4)) % 5;
    if (k > 2) continue;
    b.paint([0x3d5878, 0x8795a3, 0x5b6f86][k]!);
    const [z0, z1] = [27 - i * step, 27 - (i + 0.52) * step], y = g + 1.6 + f * 3.6 + 0.9;
    b.wall([24.88, z0], [24.88, z1], y, y + 1.7).wall([8.32, z1], [8.32, z0], y, y + 1.7);
  }
  b.paint(0xe5e7e7);
  slab(b, 8, 25.2, -26.8, 27.4, 28.3, 29);
  // Glass hall with a sloping roof, low wing, entrance roof.
  b.solid('Hotel').paint(0x7d98a0, GLASS, 2.4, 3.2);
  slab(b, -8, 8.4, -22, 22, g, 14.6, null);
  b.quad([-8, 14.6, 22], [8.4, 14.6, 22], [8.4, 18.4, 22], [-8, 14.7, 22]).quad([8.4, 14.6, -22], [-8, 14.6, -22], [-8, 14.7, -22], [8.4, 18.4, -22]);
  b.paint(0x9db4ba, GLASS, 2.4, 2.4).quad([-8.4, 14.6, -22.3], [-8.4, 14.6, 22.3], [8.4, 18.4, 22.3], [8.4, 18.4, -22.3]);
  b.block([[0, 22], [8.4, 22], [8.4, -22], [0, -22]], 14.6, 16.8, 'Hotel');
  b.paint(0xc9b59a, SASH, 2.8, 3);
  slab(b, -28, -8, -33, 34, g, 11.8, 0x9b9a94);
  b.paint(0xd7dadb);
  slab(b, 0, 22, 30, 44, 9.4, 10);
  b.solid(null).paint(0xb9bfc1);
  for (const x of [2, 20]) for (const z of [32, 42]) b.cyl(x, g, z, 0.25, 3.9, b.hi ? 8 : 4, 0.25, null);
  for (const x of [6, 16]) b.lamp(x, 9.1, 37, 3, WARM);
  if (b.hi) b.paint(DARK).cyl(12, 33, -14, 0.08, 4, 5);
}

export const models: Model[] = [
  { id: 'lakeside', ...LAKE, size: 190, build: lakeside },
  { id: 'queen-alexandra-hospital', ...QA, size: 170, build: hospital },
  { id: 'st-philips', ...PHILIP, size: 24, build: stPhilip },
  { id: 'wymering-manor', ...WYM, size: 22, build: wymering },
  { id: 'north-superstore', ...MART, size: 75, build: mart },
  { id: 'north-discount', ...DISCOUNT, size: 38, build: discount },
  { id: 'motorway-hotel', ...HOTEL, size: 45, build: hotel },
];

