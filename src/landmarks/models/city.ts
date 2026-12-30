/** The city centre and Southsea inland: Guildhall, Civic Offices, St John's, the main station, the Kings Theatre, Fratton Park. */
import { BOARDS, BRICK, CLOCK, GLASS, Kit, METAL, PLAIN, SASH, STONE, TILES, mix, type Model, type P2, type P3 } from '../kit';
import { arch, barrel, clocks, columns, COOL, DARK, figure, flagpole, GOLD, leanTo, lion, shift, unionFlag, WARM, WHITE } from '../parts';
import { dickens } from './dickens';

/** Section of a square or rectangular tower at one height, for loft. */
const plan = (x: number, y: number, z: number, w: number, d: number): P3[] => [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]];

/** Steep French roof with a flat top and iron cresting. */
function mansard(b: Kit, x: number, y: number, z: number, w: number, h: number, d: number, take: number, hex: number): void {
  b.paint(hex, TILES).loft([plan(x, y, z, w, d), plan(x, y + h, z, w - take * 2, d - take * 2)]);
  b.paint(0x30343a).box(x, y + h, z, w - take * 2 + 0.4, 0.25, d - take * 2 + 0.4);
  if (b.hi) for (const s of [-1, 1]) b.box(x + s * (w / 2 - take), y + h, z, 0.08, 0.9, d - take * 2).box(x, y + h, z + s * (d / 2 - take), w - take * 2, 0.9, 0.08);
  if (b.hard !== null) for (const f of [0.35, 0.7]) b.block(plan(x, 0, z, w - take * 2 * f, d - take * 2 * f).map((p): P2 => [p[0], p[2]]), y, y + h * f);
}

// ---------------------------------------------------------------- Guildhall
const HALL = { x: 1025, z: -178 };
const DICKENS = { x: 1055.8, z: -139.2 };
const HALL_STONE = 0xd2cab8, HALL_DARK = 0x272c30;

/** Old gilded lamp post with two crowned lanterns. One stands at each end of the great steps. */
function lantern(b: Kit, x: number, y: number, z: number): void {
  const n = b.hi ? 10 : 5;
  b.light(WARM, 0.3, y, y + 5, 1).paint(0x7d6238).lathe(x, z, [[0.34, y], [0.34, y + 0.25], [0.24, y + 0.35], [0.24, y + 1.15], [0.3, y + 1.25], [0.13, y + 1.7], [0.08, y + 1.9], [0.07, y + 3.9], [0.16, y + 4]], n);
  b.paint(0x2c2a26).box(x, y + 3.95, z, 1.2, 0.09, 0.12);
  for (const s of [-1, 1]) {
    const at = x + s * 0.55;
    b.dark().paint(0x2c2a26).lathe(at, z, [[0.03, y + 3.7], [0.17, y + 4]], 6).lathe(at, z, [[0.27, y + 4.62], [0.3, y + 4.68], [0.05, y + 4.95], [0.02, y + 5.5]], 6);
    if (b.hi) for (const [px, pz] of Kit.ring(at, z, 0.27, 6)) b.bar([px, y + 4.6, pz], [px * 1.5 - at * 0.5, y + 5.15, pz * 1.5 - z * 0.5], 0.03).bar([at + (px - at) * 0.63, y + 4, z + (pz - z) * 0.63], [px, y + 4.65, pz], 0.035);
    b.light(0xffd27a, 3.4).paint(0xf0d060).lathe(at, z, [[0.16, y + 4], [0.255, y + 4.62]], 6).lamp(at, y + 4.35, z, 2.1, 0xffc46a);
  }
  b.dark();
}

function guildhall(b: Kit): void {
  const { hi } = b;
  // Local -z is the front with the columns, on the square. +x points south-west.
  b.at(0, 0, 0, 110, () => {
    const stone = (cu = 1.6, cv = 0.75) => b.paint(HALL_STONE, STONE, cu, cv);
    b.solid('Guildhall').light(WARM, 0.85, 8, 27, 0.3);
    // Rough base storey, main storey, four roof wings around a lower middle.
    stone(2.4, 1).box(0, 3, 0, 54.6, 6.5, 50.4, null);
    for (const [x, z, w, d] of [[0, -20, 54, 10], [0, 20, 54, 10], [-22, 0, 10, 30], [22, 0, 10, 30]] as const) stone().box(x, 9.5, z, w, 15.5, d, 0x9a968a);
    b.solid(null).paint(0x7c7b75).quad([-17, 22, 15], [17, 22, 15], [17, 22, -15], [-17, 22, -15]).block([[-17, 15], [17, 15], [17, -15], [-17, -15]], 9, 22, 'Guildhall');
    b.solid('Guildhall');
    for (const s of [-1, 1]) stone().box(s * 23, 25, 19, 8, 2.6, 9, 0x9a968a);
    b.solid(null);
    b.paint(HALL_STONE).box(0, 9.3, 0, 55, 0.5, 51).box(0, 21, 0, 55, 0.5, 51);
    for (const s of [-1, 1]) b.box(0, 23, s * 25, 56, 0.6, 2).box(s * 27, 23, 0, 2, 0.6, 48);
    // Tall windows on the other three sides.
    b.paint(HALL_STONE, SASH, 4.2, 5.4);
    for (const s of [-1, 1]) {
      b.at(s * 27.04, 0, 0, s * 90, () => b.quad([23, 10, 0], [-23, 10, 0], [-23, 20.6, 0], [23, 20.6, 0]));
      b.at(s * 27.34, 0, 0, s * 90, () => b.quad([23, 4.6, 0], [-23, 4.6, 0], [-23, 8.8, 0], [23, 8.8, 0]));
    }
    b.at(0, 0, 25.04, 180, () => b.quad([25, 10, 0], [-25, 10, 0], [-25, 20.6, 0], [25, 20.6, 0]));

    // Small pavilions on the front corners.
    b.solid('Guildhall').light(WARM, 0.2);
    for (const s of [-1, 1]) stone().box(s * 23, 25, -19.6, 4.2, 3.4, 5, 0x9a968a).box(s * 23, 28.4, -19.6, 4.9, 0.35, 5.7, 0x9a968a);
    b.solid(null);
    // Front wings: half columns with dark windows between them. Sizes from the LiDAR and from photographs.
    for (const s of [-1, 1]) {
      b.dark().paint(HALL_DARK).at(s * 18.4, 0, -25.06, 0, () => b.quad([6.6, 10.2, 0], [-6.6, 10.2, 0], [-6.6, 19.8, 0], [6.6, 19.8, 0]));
      b.light(WARM, 1, 8, 24, 0.45).paint(HALL_STONE);
      for (let i = 0; i < 5; i++) {
        const x = s * (12.6 + i * 3);
        b.box(x, 9.8, -25.3, 1.4, 0.8, 1).cyl(x, 10.6, -25.4, 0.54, 9.2, hi ? 10 : 5, 0.46, null).lathe(x, -25.4, [[0.46, 19.8], [0.8, 20.5]], hi ? 8 : 4).box(x, 20.5, -25.4, 1.5, 0.5, 1.2);
      }
      // Balustrade on the attic. In the base, doors and tall windows take turns.
      if (hi) for (let i = 0; i < 12; i++) b.box(s * (10.6 + i * 1.35), 25, -24.7, 0.28, 0.9, 0.28);
      b.box(s * 18, 25.9, -24.7, 16.4, 0.25, 0.5);
      for (let i = 0; i < 4; i++) {
        const x = s * (14.1 + i * 3);
        b.paint(HALL_STONE).box(x, 4.2, -25.3, 1.9, 4.4, 0.3).paint(i % 2 ? HALL_DARK : 0x5c2226).at(x, 0, -25.48, 0, () => b.quad([0.68, 4.3, 0], [-0.68, 4.3, 0], [-0.68, 8.2, 0], [0.68, 8.2, 0]));
        b.paint(HALL_DARK).at(x, 0, -25.5, 0, () => b.quad([0.6, i % 2 ? 4.9 : 7.1, 0], [-0.6, i % 2 ? 4.9 : 7.1, 0], [-0.6, 8.1, 0], [0.6, 8.1, 0]));
      }
    }

    // Portico: six great columns, pediment with carved figures.
    b.solid('Guildhall').light(WARM, 1.15, 8, 27, 0.6);
    stone(2.4, 1).box(0, 3, -28.6, 18.6, 5.4, 7.2, 0xb9b4a7).solid(null);
    b.paint(0xc6bda9).quad([9.2, 8.4, -25.1], [-9.2, 8.4, -25.1], [-9.2, 21.2, -25.1], [9.2, 21.2, -25.1]);
    for (const x of [-6.1, -3.05, 0, 3.05, 6.1]) {
      const h = x === 0 ? 6.4 : 4.6;
      b.paint(HALL_STONE).box(x, 8.4, -25.2, 2, h + 0.35, 0.25).paint(x === 0 ? HALL_DARK : 0x5d574c).at(x, 8.4, -25.34, 0, () => b.quad([0.8, 0, 0], [-0.8, 0, 0], [-0.8, h, 0], [0.8, h, 0]));
    }
    b.paint(HALL_STONE);
    b.solid('Guildhall');
    for (let i = 0; i < 6; i++) {
      const x = -7.6 + i * 3.04;
      b.box(x, 8.4, -30.4, 1.7, 1.1, 1.7).cyl(x, 9.5, -30.4, 0.64, 10.2, hi ? 16 : 6, 0.54, null);
      b.keep(() => b.solid(null).lathe(x, -30.4, [[0.7, 9.5], [0.7, 9.7], [0.64, 9.8]], hi ? 12 : 5).lathe(x, -30.4, [[0.54, 19.7], [0.68, 20], [0.66, 20.3], [0.98, 20.95]], hi ? 12 : 5)).solid('Guildhall').box(x, 20.9, -30.4, 1.9, 0.3, 1.9);
    }
    b.box(0, 21.2, -28.2, 17.8, 2, 6.4).box(0, 23.2, -28.4, 19, 0.5, 7.2);
    b.gable(0, 23.7, -28.2, 18.2, 4.3, 6.4, 0x9a968a, 0.5, PLAIN);
    b.solid(null).paint(0xe0d9c8);
    for (const s of [-1, 1]) b.bar([s * 9.5, 23.8, -31.6], [0, 28.3, -31.6], 0.7, 0.5);
    if (hi) {
      // Small blocks under the cornice.
      for (let i = 0; i < 24; i++) b.box((i - 11.5) * 0.78, 22.95, -31.55, 0.34, 0.25, 0.4);
      for (let i = 0; i < 15; i++) {
        const x = (i - 7) * 1.02;
        const h = (1 - Math.abs(x) / 8.6) * 3.6;
        if (h > 0.5) b.paint(i % 2 ? 0xbdb5a3 : 0xd8d0be).lathe(x, -31.5, [[0.32, 23.8], [0.41, 23.8 + h * 0.5], [0.27, 23.8 + h * 0.72], [0.22, 23.8 + h * 0.9], [0.02, 23.8 + h]], 6);
      }
    }

    // The great steps fall to the front and to both sides, with a small round platform in the middle. They reach 3 m
    // further than the real ones, because the ground of the city has the slope of the steps in it and must stay below.
    const n = hi ? 16 : 6;
    b.light(WARM, 0.36, 3, 10, 0.7).solid('Guildhall steps');
    for (let i = 0; i < n; i++) {
      const z0 = mix(-48.2, -34.4, i / n), top = mix(4.82, 8.4, (i + 1) / n);
      b.paint(i % 2 ? 0xb9b4a7 : 0xc7c2b5).box(0, 3, (z0 - 32.2) / 2, 41.6 - 5.4 * (top - 4.6), top - 3, -32.2 - z0);
    }
    const m = hi ? 7 : 3;
    for (let i = 0; i < m; i++) b.paint(i % 2 ? 0xc7c2b5 : 0xb9b4a7).cyl(0, 3, -43.6, mix(6, 2.8, i / (m - 1)), mix(1.72, 3.1, i / (m - 1)), hi ? 24 : 12);
    for (const s of [-1, 1]) {
      stone().box(s * 10.6, 3, -33.4, 2.7, 6, 5.4);
      b.solid(null);
      lion(b, s * 10.6, 9, -33.4, 0, 1.12, 0xd8d1c1);
      b.solid('Guildhall steps').block([[s * 10.6 - 0.7, -31.6], [s * 10.6 + 0.7, -31.6], [s * 10.6 + 0.7, -35], [s * 10.6 - 0.7, -35]], 9, 10.6);
    }

    // Clock tower, 1948 to 1959: square stages that step back to a small cap, with urns on every corner.
    const z = -19.6;
    b.solid('Guildhall').light(WARM, 1.05, 24, 57, 0.75);
    stone(1.2, 0.6).box(0, 25, z, 7.4, 8.2, 7.4);
    for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]) {
      stone(1.2, 0.6).box(i * 4.5, 25, z + k * 4.5, 2.9, 6.2, 2.9);
      b.solid(null).paint(HALL_STONE).box(i * 4.5, 31.2, z + k * 4.5, 3.3, 0.4, 3.3).dome(i * 4.5, 31.6, z + k * 4.5, 1.3, 1.4, hi ? 10 : 5, 3).cyl(i * 4.5, 32.9, z + k * 4.5, 0.2, 1.1, 5, 0.05);
      for (const [dx, dz, yaw] of [[0, k * 1.47, k > 0 ? 180 : 0], [i * 1.47, 0, i > 0 ? 90 : 270]] as const) arch(b, i * 4.5 + dx, 25.8, z + k * 4.5 + dz, yaw, 1.4, 4, HALL_DARK, { rim: [0.2, 0xe0d9c8] });
      b.solid('Guildhall');
    }
    stone(1.2, 0.6).box(0, 33.2, z, 7.8, 7.4, 7.8);
    b.paint(0xe0d9c8).box(0, 33, z, 8.6, 0.5, 8.6).box(0, 40.4, z, 8.7, 0.6, 8.7);
    b.solid(null);
    for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]) b.cyl(i * 3.9, 33.5, z + k * 3.9, 0.42, 6.9, hi ? 8 : 4, 0.38, null);
    clocks(b, 0, 37, z, 3.92, 2, 0xe9e5d8);
    // Each stage: a band with tall slots, a cornice, urns.
    const stages: [number, number, number][] = [[41, 6.9, 3.2], [44.2, 6.1, 3], [47.2, 5.3, 2.8], [50, 4.4, 2.5]];
    for (const [y, w, h] of stages) {
      b.solid('Guildhall');
      stone(0.9, 0.5).box(0, y, z, w, h, w);
      b.solid(null).paint(0xe0d9c8).box(0, y + h - 0.35, z, w + 0.7, 0.35, w + 0.7);
      for (let i = 0; i < 4; i++) b.at(0, 0, z, i * 90, () => {
        for (const x of hi ? [-0.3, -0.1, 0.1, 0.3] : [0]) b.paint(HALL_DARK).at(x * w * 0.8, y + 0.35, -w / 2 - 0.04, 0, () => b.quad([w * 0.055, 0, 0], [-w * 0.055, 0, 0], [-w * 0.055, h - 1.1, 0], [w * 0.055, h - 1.1, 0]));
        b.paint(0xe0d9c8).lathe(w / 2, -w / 2, [[0.16, y - 0.05], [0.34, y + 0.6], [0.12, y + 1], [0.01, y + 1.5]], hi ? 7 : 4);
      });
    }
    b.solid('Guildhall').paint(HALL_STONE).cyl(0, 52.5, z, 1.75, 1.7, 8, 1.6).solid(null).paint(0xb9b29f).dome(0, 54.2, z, 1.7, 1.5, hi ? 14 : 8, 4);
    b.paint(GOLD).cyl(0, 55.6, z, 0.07, 1.9, 5).ball(0, 56.2, z, 0.28, 6);
    b.lamp(0, 53.4, z, 7, WARM).dark();
    for (const s of [-1, 1]) lantern(b, s * 22.3, 4.38, -39.6);
  });

  // The LiDAR shows the pale stone beside the foot of the steps, square to the front. He looks across to Queen Victoria.
  dickens(b, DICKENS.x - HALL.x, 4.38, DICKENS.z - HALL.z, 110, 58);
  // Queen Victoria looks across the square to the Guildhall.
  b.at(74.7, 3.8, 27, 290, () => {
    b.light(WARM, 0.7).solid('Queen Victoria').paint(0xb7b2a6, STONE, 1, 0.4).box(0, 0, 0, 3.4, 0.5, 3.4).box(0, 0.5, 0, 2.5, 2.9, 2.5).solid(null).paint(0xcac5b8).box(0, 3.4, 0, 2.9, 0.3, 2.9);
    b.paint(0x4d6a5c).lathe(0, 0, [[1.15, 3.7], [1, 4.3], [0.72, 5.3], [0.6, 6], [0.62, 6.35], [0.22, 6.6]], hi ? 12 : 6).ball(0, 6.85, 0, 0.27, hi ? 8 : 5).cyl(0, 7.05, 0, 0.14, 0.2, 6, 0.18);
    if (hi) b.bar([0.5, 6.2, 0], [0.75, 5.2, -0.7], 0.24).bar([-0.5, 6.2, 0], [-0.7, 5.3, -0.6], 0.24).bar([0.75, 4.9, -0.8], [0.8, 6.4, -0.8], 0.07);
    b.block([[-0.7, 0.7], [0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]], 3.7, 7.1, 'Queen Victoria').dark();
  });
}

// ---------------------------------------------------------------- Civic Offices
const CIVIC = { x: 1143, z: -155 };
const CIVIC_RING: P2[] = [[1079, -187.6], [1134.7, -167.5], [1110.5, -103], [1129.3, -98.1], [1139.2, -127.8], [1202.8, -106], [1206.6, -107.2], [1210.7, -119], [1209.2, -122.6], [1145.9, -145.3], [1158.4, -180.9], [1157.2, -184.1], [1145, -188.5], [1140.2, -185.8], [1085.3, -205.3], [1081.3, -203.8], [1076.6, -191.2]];
function civic(b: Kit): void {
  const { hi } = b;
  const ring = shift(CIVIC_RING, CIVIC.x, CIVIC.z);
  const tile = 0xc9c4b5;
  // White tiled ground floor and terrace, then five floors of bronze glass that seem to float.
  b.solid('Civic Offices').paint(0x8f8b80, STONE, 0.6, 0.6).prism(ring, 3, 7.2, null);
  b.paint(0x3c4a55, GLASS, 1.55, 3.4).prism(ring, 7.4, 27.8, 0x6a6f70);
  b.solid(null).paint(tile, STONE, 0.6, 0.6).prism(ring, 6.8, 7.4, null).paint(0x23272b).prism(ring, 27.8, 28.5, 0x6a6f70);
  b.solid('Civic Offices terrace').paint(tile, STONE, 0.6, 0.6)
    .prism(shift([[1114, -177.4], [1136, -168], [1111, -101], [1083, -97]], CIVIC.x, CIVIC.z), 3, 6.2, 0xb0a99a)
    .prism(shift([[1147, -124.6], [1203, -105.6], [1197, -92], [1141, -109]], CIVIC.x, CIVIC.z), 3, 6.2, 0xb0a99a).solid(null);
  // Dark posts between the bays, the thing you see first when you stand below it.
  const n = ring.length;
  // ring is clockwise on the map, so the outside is on the left of each edge
  for (let i = 0; i < n; i++) {
    const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < 6) continue;
    const k = Math.round(d / (hi ? 3.1 : 12));
    const yaw = (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI;
    b.paint(0x16191c);
    for (let j = 0; j <= k; j++) b.at(mix(p[0], q[0], j / k), 7.4, mix(p[1], q[1], j / k), yaw, () => b.box(0, 0, 0, 0.55, 20.6, 0.22, null));
  }
  b.solid('Civic Offices');
  for (const [x, z, w, d, h] of [[1142, -174, 10, 12, 40], [1141, -138, 8, 13, 40], [1169, -130, 8, 11, 38], [1095, -192, 9, 7, 34], [1123, -111, 6, 9, 34.5], [1195, -116, 7, 5, 35]] as const) {
    b.at(x - CIVIC.x, 28.4, z - CIVIC.z, 20, () => b.paint(0x5b5650, METAL, 1.2).box(0, 0, 0, w, h - 28.4, d, 0x4b4d4e));
  }
  b.solid(null);
  // Flags in the square and flower boxes on the terrace.
  for (let i = 0; i < 4; i++) flagpole(b, 1092 + i * 4 - CIVIC.x, 6.2, -106 - i * 11 - CIVIC.z, 9, 60, i % 2 ? unionFlag : (u, v) => (Math.hypot((u - 0.5) * 1.6, v - 0.62) < 0.13 ? GOLD : 0x1c3f94), 2.2);
  if (hi) for (let i = 0; i < 9; i++) b.paint([0xc23b57, 0xe8b437, 0xd8d4e8][i % 3]!).at(1112 + i * 1.2 - CIVIC.x, 6.2, -106 - i * 6 - CIVIC.z, 20, () => b.box(-14, 0, 0, 1.2, 0.8, 3));
}

// ---------------------------------------------------------------- Cathedral of St John the Evangelist
const RED = 0x9d5443, STJ_ROOF = 0x6b5a48, STJ_STONE = 0xe3dccb;
function stJohns(b: Kit): void {
  const { hi } = b;
  const label = "St John's Cathedral";
  // Local -z points east to the altar, +x south.
  b.at(0, 0, 0, 82.5, () => {
    const brick = () => b.paint(RED, BRICK);
    b.solid(label).light(WARM, 0.75, 4, 24, 0.25);
    // Nave, then lower aisles with one roof slope.
    brick().box(0, 3.5, 11, 12.4, 14.5, 35, null).gable(0, 18, 11, 12.4, 8, 35, STJ_ROOF, 0.2);
    for (const s of [-1, 1]) {
      brick();
      leanTo(b, s * 11.8, s * 6.2, 3.5, 10, 13.2, -1, 27, STJ_ROOF);
      for (let i = 0; i < 6; i++) {
        const z = 24.4 - i * 4.6;
        arch(b, s * 11.83, 5.4, z, s * 90, 1.5, 3.8, 0x2b3236, { pointed: true, rim: [0.3, STJ_STONE] });
        arch(b, s * 6.23, 13.8, z, s * 90, 1.7, 3.4, 0x2b3236, { pointed: true, rim: [0.25, STJ_STONE] });
        if (hi) brick().box(s * 12.2, 3.5, z - 2.3, 1, 5.6, 0.7, STJ_STONE);
      }
    }
    // Transepts with a round window in each gable.
    b.at(0, 0, -7, 90, () => { brick().box(0, 3.5, 0, 11, 14.5, 25.4, null).gable(0, 18, 0, 11, 8, 25.4, STJ_ROOF, 0.2); });
    for (const s of [-1, 1]) b.at(s * 12.72, 0, -7, s * 90, () => {
      b.paint(STJ_STONE).at(0, 15.6, 0, 0, () => b.lathe(0, 0, [[2.5, 0], [2.4, 0.16], [1.95, 0.18]], hi ? 24 : 10).paint(0x2b3236).lathe(0, 0, [[1.95, 0.12], [0.01, 0.12]], hi ? 24 : 10), -90);
      if (hi) for (let i = 0; i < 4; i++) b.paint(STJ_STONE).at(0, 15.6, -0.16, 0, () => b.box(0, -1.9, 0, 0.14, 3.8, 0.08), 0, i * 45);
      for (const x of [-2.9, 0, 2.9]) arch(b, x, 5.6, 0, 0, 1.5, 6, 0x2b3236, { pointed: true, rim: [0.28, STJ_STONE] });
      for (const x of [-5.2, 5.2]) b.paint(RED, BRICK).box(x, 3.5, -0.2, 1.3, 15.5, 1.2, STJ_STONE).paint(STJ_STONE).cyl(x, 19, -0.2, 0.55, 2.4, 4, 0.02);
      b.paint(STJ_STONE).bar([-5.7, 18, -0.1], [0, 26.3, -0.1], 0.35).bar([5.7, 18, -0.1], [0, 26.3, -0.1], 0.35);
    });
    // Choir with many sides at the east end: tall windows in white stone, a white parapet, pinnacles on every corner.
    const apse: P2[] = [[-6.4, -12], [6.4, -12], [6.4, -22.5], [3.6, -27.4], [-3.6, -27.4], [-6.4, -22.5]];
    brick().prism(apse, 3.5, 18.4, null);
    b.solid(null).paint(STJ_STONE);
    for (const y of [9.4, 18]) b.prism(apse.map((p): P2 => [p[0] * 1.03, p[1] < -20 ? p[1] - 0.2 : p[1]]), y, y + (y > 10 ? 0.9 : 0.35), null);
    b.solid(label).keep(() => b.paint(STJ_ROOF, TILES).quad([6.6, 18.4, -7], [6.6, 18.4, -22.5], [0, 26, -21.5], [0, 26, -7]).quad([-6.6, 18.4, -22.5], [-6.6, 18.4, -7], [0, 26, -7], [0, 26, -21.5])
      .tri([6.6, 18.4, -22.5], [3.7, 18.4, -27.6], [0, 26, -21.5]).tri([3.7, 18.4, -27.6], [-3.7, 18.4, -27.6], [0, 26, -21.5]).tri([-3.7, 18.4, -27.6], [-6.6, 18.4, -22.5], [0, 26, -21.5]));
    b.block([[-3, -12], [3, -12], [3, -23], [-3, -23]], 18, 22.5).block([[-0.4, -12], [0.4, -12], [0.4, -21.5], [-0.4, -21.5]], 22, 26);
    const window = (x: number, z: number, yaw: number) => b.at(x, 10, z, yaw, () => {
      arch(b, 0, 0, 0, 0, 2.5, 7.6, 0x2b3236, { pointed: true, rim: [0.42, STJ_STONE] });
      if (hi) b.paint(STJ_STONE).box(-0.42, 0, -0.12, 0.16, 5.9, 0.12).box(0.42, 0, -0.12, 0.16, 5.9, 0.12).box(0, 5.4, -0.12, 2, 0.16, 0.12);
    });
    window(0, -27.42, 0);
    for (const s of [-1, 1]) {
      window(s * 6.43, -19.6, s * 90);
      window(s * 6.43, -15.4, s * 90);
      window(s * 5.03, -24.95, s * 60);
      b.solid(null);
      for (const [x, z] of [[6.8, -13.4], [6.8, -17.5], [6.9, -22.3], [3.9, -27.9]] as P2[]) {
        b.paint(RED, BRICK).box(s * x, 3.5, z, 1.2, 7, 1.2).paint(STJ_STONE).box(s * x, 10.5, z, 0.9, 9, 0.9).box(s * x, 19.5, z, 1.2, 0.3, 1.2).cyl(s * x, 19.8, z, 0.5, 2.9, 4, 0.02);
      }
      // Side chapel with its own gable.
      b.solid(label).at(s * 9.4, 0, -15.6, s * 90, () => {
        brick().box(0, 3.5, 0, 6.4, 5.4, 6.4, null).gable(0, 8.9, 0, 6.4, 3.8, 6.4, STJ_ROOF, 0.15);
        arch(b, 0, 5.2, -3.22, 0, 2.2, 5.2, 0x2b3236, { pointed: true, rim: [0.36, STJ_STONE] });
      });
    }
    // West front: high gable between two eight-sided turrets, and a low wide front with the deep white door.
    for (const s of [-1, 1]) {
      brick().cyl(s * 5.6, 3.5, 27.6, 1.75, 18.9, 8);
      b.paint(STJ_STONE).cyl(s * 5.6, 17.2, 27.6, 1.84, 0.3, 8).cyl(s * 5.6, 22.2, 27.6, 1.95, 0.4, 8);
      b.solid(null);
      for (const y of [12.6, 18.4]) arch(b, s * 5.6, y, 29.32, 180, 0.7, 2.6, 0xb9b3a4, { pointed: true, rim: [0.18, STJ_STONE] });
      columns(b, s * 5.6, 22.6, 27.6, 1.4, 8, 2.5, 0.2);
      b.paint(0x2b3236).cyl(s * 5.6, 22.6, 27.6, 0.8, 2.5, 8).paint(STJ_STONE).cyl(s * 5.6, 25.1, 27.6, 1.75, 0.35, 8).paint(0xaca79b).cyl(s * 5.6, 25.4, 27.6, 1.5, 4, 8, 0.03).paint(DARK).box(s * 5.6, 29.3, 27.6, 0.1, 1, 0.1).box(s * 5.6, 29.8, 27.6, 0.55, 0.1, 0.1);
      b.solid(label).paint(STJ_STONE).bar([s * 5.4, 19.4, 28.4], [0, 26.4, 28.4], 0.45);
      // Low front, with three small windows on each side.
      brick().box(s * 8.2, 3.5, 29.4, 7.6, 5.6, 4.6, 0x8f897c);
      for (let i = 0; i < 3; i++) arch(b, s * (6.6 + i * 1.5), 5.4, 31.72, 180, 0.9, 2.4, 0x2b3236, { pointed: true, rim: [0.22, STJ_STONE] });
      for (const y of [4.6, 8.7]) b.solid(null).paint(STJ_STONE).box(s * 8.2, y, 29.5, 7.8, 0.28, 4.7);
      b.solid(label);
    }
    b.solid(null);
    // The great window: five lights under one arch of white stone.
    arch(b, 0, 11.6, 28.52, 180, 6.6, 9.4, STJ_STONE, { pointed: true, rim: [0.35, RED] });
    b.at(0, 0, 28.62, 180, () => {
      for (const [x, h] of [[-2.5, 4.4], [-1.25, 6.2], [0, 7.6], [1.25, 6.2], [2.5, 4.4]] as P2[]) arch(b, x, 11.9, 0, 0, 0.95, h, 0x2b3236, { pointed: true });
      arch(b, 0, 21.6, 0.05, 0, 1.1, 2.4, 0xb9b3a4, { pointed: true, rim: [0.2, STJ_STONE] });
    });
    b.solid(label);
    brick().box(0, 3.5, 29.5, 8.8, 5.8, 5, null).gable(0, 9.3, 29.5, 8.8, 4.6, 5, STJ_ROOF, 0.1).solid(null).paint(STJ_STONE);
    for (const s of [-1, 1]) b.bar([s * 4.6, 9.2, 31.95], [0, 14, 31.95], 0.35);
    for (const [r, hex, d] of [[2.6, STJ_STONE, 0], [2.05, 0xb9b3a4, 0.06], [1.5, 0x33302a, 0.12]] as const) arch(b, 0, 3.6, 32.02 + d, 180, r * 2, 2.6 + r * 1.75, hex, { pointed: true });
    arch(b, 0, 10.2, 32.02, 180, 0.8, 1.9, 0xb9b3a4, { pointed: true, rim: [0.18, STJ_STONE] });
    b.paint(STJ_STONE).box(0, 26.2, 28.3, 0.2, 1.8, 0.2).box(0, 27.1, 28.3, 1, 0.2, 0.2);
    b.dark();
  });
  // Bishop's House and hall next to the church stay as plain city buildings.
}

// ---------------------------------------------------------------- Portsmouth & Southsea station
const PSS = { x: 1166.2, z: -276.7 };
function mainStation(b: Kit): void {
  const { hi } = b;
  const label = 'Portsmouth & Southsea station';
  const brick = 0x87493b, trim = 0xd9cdb4, roof = 0x4c4d55, glass = 0x9fb3b8;
  // Local -x is the street front, -z points north.
  b.at(0, 0, 0, 12.8, () => {
    b.solid(label).light(WARM, 0.7, 4, 16, 0.25);
    const wall = () => b.paint(brick, BRICK);
    wall().box(0, 4.6, 0, 11.4, 9.4, 47, null);
    b.paint(trim).box(0, 9.3, 0, 11.7, 0.35, 47.3).box(0, 13.9, 0, 12.1, 0.5, 47.7);
    b.solid(null).paint(roof, TILES).loft([plan(0, 14.4, 0, 12, 47.4), plan(0, 16, 0, 7, 42)]).cap([[-3.5, 21], [3.5, 21], [3.5, -21], [-3.5, -21]], 16).block([[-4.5, 22], [4.5, 22], [4.5, -22], [-4.5, -22]], 14, 16, label);
    b.solid(label);
    // Middle pavilion with the clock, and one at each end.
    wall().box(-0.7, 4.6, 0, 12.8, 10.4, 12.6, null);
    b.paint(trim).box(-0.7, 15, 0, 13.4, 0.5, 13.2);
    mansard(b, -0.7, 15.5, 0, 12.6, 6.2, 12.4, 3, roof);
    for (const s of [-1, 1]) {
      wall().box(-0.4, 4.6, s * 20, 12.2, 9.6, 7.4, null);
      b.paint(trim).box(-0.4, 14.2, s * 20, 12.8, 0.4, 8);
      mansard(b, -0.4, 14.6, s * 20, 11.8, 4, 7, 2.2, roof);
    }
    b.solid(null);
    // Round-headed windows on both floors.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) for (const y of [5.4, 9.9]) arch(b, -5.72, y, s * (7.7 + i * 2.1), -90, 1.15, 3.1, 0x2e3840, { rim: [0.22, trim] });
      for (const x of [-1.9, 0, 1.9]) for (const y of [5.4, 9.9]) arch(b, -6.52, y, s * 20 + x, -90, 1.15, 3.1, 0x2e3840, { rim: [0.22, trim] });
      if (hi) for (const z of [9, 14.5]) b.paint(brick, BRICK).box(2, 15.4, s * z, 1, 3.4, 2, trim);
    }
    for (let i = 0; i < 5; i++) arch(b, -7.12, 9.7, (i - 2) * 2.3, -90, 1.6, 4.4, 0x4a5a64, { rim: [0.28, 0xf0ece0] });
    // Clock in the steep roof.
    b.at(-6.1, 17.3, 0, -90, () => b.paint(trim).box(0, -1.4, 0, 3.2, 3, 1.2).gable(0, 1.6, 0, 3.2, 1.1, 1.2, trim, 0.2, PLAIN).paint(0xf2efe4, CLOCK).quad([1.15, -1.1, -0.63], [-1.15, -1.1, -0.63], [-1.15, 1.2, -0.63], [1.15, 1.2, -0.63], [-1, -1, 1, 1]));
    // Iron canopy over the pavement with a white edge.
    b.solid(label).paint(0x6d7d82, METAL, 1).box(-9.1, 8.7, 0, 4.4, 0.25, 40).solid(null).paint(WHITE).box(-11.3, 8.2, 0, 0.12, 0.9, 40).box(-9.1, 8.2, 20, 4.4, 0.9, 0.12).box(-9.1, 8.2, -20, 4.4, 0.9, 0.12);
    if (hi) for (let i = 0; i < 9; i++) b.paint(0x3a4a50).cyl(-10.9, 4.8, -19 + i * 4.75, 0.11, 3.6, 6).lamp(-9, 8.3, -19 + i * 4.75, 3, WARM);

    // Concourse: five glazed roofs side by side with white fan-shaped gables.
    b.solid(label);
    const [near, far] = [6.2, 37];
    b.paint(0xd9d5c8, BOARDS, 1, 0.4).box((near + far) / 2, 4.6, 0, far - near, 3.6, 42, null).solid(null);
    for (let i = 0; i < 5; i++) {
      const z = -16.8 + i * 8.4;
      b.at((near + far) / 2, 0, z, 90, () => {
        b.solid(label).paint(0xeeebe0).gable(0, 8.2, 0, 8.4, 3.2, far - near, 0x8d979a, 0.1, METAL).solid(null);
        for (const e of [-1, 1]) b.at(0, 8.3, (e * (far - near)) / 2 + e * 0.06, e > 0 ? 180 : 0, () => {
          b.light(WARM, 0.9).paint(glass, GLASS, 0.7, 2.6).tri([3.5, 0, 0], [-3.5, 0, 0], [0, 2.6, 0]).light(WARM, 0.7, 4, 16, 0.25).paint(WHITE);
          if (hi) b.bar([3.9, 0, -0.05], [0, 3, -0.05], 0.2).bar([-3.9, 0, -0.05], [0, 3, -0.05], 0.2);
        });
      });
    }
    b.dark();
  });
  // High-level platforms: a viaduct with a pair of round brown roofs in a red frame.
  b.at(1170.9 - PSS.x, 0, -245.6 - PSS.z, 92, () => {
    b.solid(label).light(WARM, 0.5, 8, 16, 0.2).paint(brick, BRICK).box(0, 4, 0, 18, 5.6, 72, 0x8b8880);
    for (const x of [-4.4, 4.4]) b.paint(0x5b4a3e).solid(label).keep(() => barrel(b, x, 12.2, 0, 8.8, 3.9, 68, 0x6a5648, METAL)).solid(null);
    b.paint(0xb23b30);
    for (const x of [-8.8, 0, 8.8]) {
      b.box(x, 11.8, 0, 0.35, 0.5, 68);
      for (let i = 0; i < (hi ? 12 : 4); i++) b.cyl(x, 9.6, -33 + (i * 66) / (hi ? 11 : 3), 0.18, 2.4, hi ? 6 : 3);
    }
    if (hi) for (const x of [-8.9, 8.9]) for (let i = 0; i < 22; i++) b.bar([x, 11.8, -33 + i * 3], [x, 13.2, -31.5 + i * 3], 0.1).bar([x, 13.2, -31.5 + i * 3], [x, 11.8, -30 + i * 3], 0.1);
    b.box(-8.9, 13.2, 0, 0.16, 0.16, 66).box(8.9, 13.2, 0, 0.16, 0.16, 66);
    for (let i = 0; i < 6; i++) b.lamp(0, 11.4, -28 + i * 11, 5, WARM);
    b.dark();
  });
  b.at(1190.6 - PSS.x, 0, -306.8 - PSS.z, 12.8, () => b.solid(label).paint(brick, BRICK).box(0, 4.6, 0, 22, 4.6, 11, 0x5e6062).box(-4, 9.2, 0, 9, 4.4, 9, 0x5e6062).solid(null));
}

// ---------------------------------------------------------------- Kings Theatre
const KINGS = { x: 1860, z: 990 };
function kings(b: Kit): void {
  const { hi } = b;
  const label = 'Kings Theatre';
  const brick = 0x9b5a48, cream = 0xe6ddc8;
  // Auditorium and stage: big plain brick walls. x and z are offsets on the map here.
  b.solid(label).light(WARM, 0.5, 2, 22, 0.15);
  b.paint(brick, BRICK).box(3.5, 1.5, 13, 23, 18.5, 40, null).gable(3.5, 20, 13, 23, 3.4, 40, 0x6f7479, 0.2, METAL);
  b.paint(brick, BRICK).box(3.5, 19, 23, 19, 4.6, 11, 0x5d6064);
  if (hi) for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.paint(brick, BRICK).box(3.5 + s * 11.7, 1.5, -5 + i * 5.1, 0.5, 16.4, 0.9);
  b.paint(cream).box(3.5, 18, 13, 23.5, 0.5, 40.5);
  // Foyer range behind the tower: brick above, white below, with a lead roof.
  b.paint(brick, BRICK).box(-4.6, 1.5, -12.4, 7, 14, 12, null).hip(-4.6, 15.5, -12.4, 7, 1.6, 12, 0xa4a9aa, 0.2, METAL);
  b.solid(null).paint(cream).box(-4.6, 1.5, -12.4, 7.2, 4.4, 12.1, null).box(-4.6, 5.9, -12.4, 7.5, 0.4, 12.2).box(-4.6, 14.9, -12.4, 7.5, 0.7, 12.2);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    for (const [y, h] of [[6.8, 3.8], [11.8, 2.4]] as P2[]) arch(b, -4.6 + s * 3.53, y, -16.4 + i * 3.6, s * 90, 1.4, h, 0x2c3338, { rim: [0.28, cream] });
    b.paint(0x3a4148).at(-4.6 + s * 3.64, 2.2, -16.4 + i * 3.6, s * 90, () => b.quad([1.1, 0, 0], [-1.1, 0, 0], [-1.1, 2.6, 0], [1.1, 2.6, 0]));
  }

  // Corner tower of 1907: six white sides, dark red entrance, steep slate roof, red lantern, golden statue.
  const [tx, tz] = [-4.5, -21.6];
  const six = (r: number, turn = 0): P2[] => Kit.ring(tx, tz, r, 6, r, turn, 360 + turn);
  const white = 0xf0ebdf;
  b.light(WARM, 1, 2, 27, 0.6).solid(label).paint(0xe4dfd2, STONE, 1.1, 0.55).prism(six(5.3, 30), 1.5, 16.8, null);
  b.solid(null).paint(white);
  for (const [y, h, r] of [[5.8, 0.5, 5.6], [12.6, 0.3, 5.45], [15.9, 0.9, 6]] as const) b.prism(six(r, 30), y, y + h);
  b.solid(label).prism(six(5.5, 30), 16.8, 17.9, 0x9a9c98).solid(null);
  for (let i = 0; i < 6; i++) {
    b.at(tx, 0, tz, i * 60, () => {
      // One side: a tall window with its own small pediment, three little windows below the cornice.
      b.at(0, 0, -4.62, 0, () => {
        const pane = (x: number, y: number, w: number, h: number, hex = 0x2c3338) => b.paint(hex).quad([x + w / 2, y, 0], [x - w / 2, y, 0], [x - w / 2, y + h, 0], [x + w / 2, y + h, 0]);
        b.paint(white).box(0, 7, 0.02, 3, 4.6, 0.1).box(0, 11.5, -0.1, 3.3, 0.3, 0.5).tri([1.7, 11.8, -0.3], [-1.7, 11.8, -0.3], [0, 12.6, -0.3]);
        b.at(0, 0, -0.05, 0, () => pane(0, 7.4, 2.1, 3.7));
        if (hi) b.paint(white).box(0, 7.4, -0.06, 0.12, 3.7, 0.06).box(0, 9.6, -0.06, 2.1, 0.12, 0.06);
        for (const x of [-1.2, 0, 1.2]) pane(x, 13.4, 0.85, 1.7);
        // Curved crown of the parapet.
        b.paint(white).box(0, 17.9, 0.1, 2.6, 0.6, 0.4).box(0, 18.5, 0.1, 1.3, 0.5, 0.4);
        if (i === 0 || i === 5) pane(0, 2, 2, 3.4, 0x3a2420);
      });
    });
    // Slim columns and ball finials on the corners.
    b.at(tx, 0, tz, i * 60 + 30, () => b.paint(white).cyl(0, 6.3, -5.35, 0.36, 9.6, hi ? 7 : 3, 0.32).box(0, 17.8, -5.3, 0.8, 0.9, 0.8).ball(0, 19.1, -5.3, 0.42, hi ? 8 : 4));
    // Concave slate roof with pale ribs.
    const [p, q] = [i * 60 - 30, i * 60 + 30].map((a): P2 => [Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)]) as [P2, P2];
    const at = (d: P2, r: number, y: number): P3 => [tx + d[0] * r, y, tz + d[1] * r];
    const curve: P2[] = [[4.9, 17.9], [3.2, 19.8], [2.1, 21.7], [1.35, 23.8]];
    for (let k = 0; k < 3; k++) {
      const [a, c] = [curve[k]!, curve[k + 1]!];
      b.paint(0x66756f, TILES).quad(at(q, a[0], a[1]), at(p, a[0], a[1]), at(p, c[0], c[1]), at(q, c[0], c[1]));
      if (hi) b.paint(0xc8cfc9).bar(at(q, a[0], a[1]), at(q, c[0], c[1]), 0.18);
    }
  }
  b.block(six(3.4), 17, 20, label).block(six(1.8), 20, 23.8, label);
  // Entrance: dark tiles in a curve, with a balcony on top.
  b.at(tx, 0, tz, 330, () => {
    b.solid(label).paint(0x4a2a24, STONE, 0.5, 0.25).cyl(0, 1.5, -3.6, 2.5, 4.4, hi ? 14 : 7).solid(null).paint(0x6e3a30).cyl(0, 5.5, -3.6, 2.75, 1.2, hi ? 14 : 7);
    b.light(WARM, 2.2).paint(0xffe9c0).at(0, 0, -3.6, 0, () => b.lathe(0, 0, [[2.78, 5.2], [2.78, 5.5]], hi ? 14 : 7)).light(WARM, 1, 2, 27, 0.6);
    arch(b, 0, 1.7, -6.1, 0, 1.6, 2.9, 0x120c0a);
    b.lamp(0, 5, -6.8, 7, WARM);
  });
  // Red lantern in two steps.
  b.paint(0xa33a36).prism(six(1.7), 23.7, 24.1);
  columns(b, tx, 24.1, tz, 1.15, 6, 1.7, 0.2);
  b.paint(0xa33a36).prism(six(1.45), 25.8, 26.1).paint(0xb9b4a4).cyl(tx, 26.1, tz, 0.75, 0.7, 8, 0.6).paint(0xa33a36).cyl(tx, 26.8, tz, 0.8, 0.2, 8);
  figure(b, tx, 27, tz, 330, 1.35, GOLD);
  b.bar([tx + 0.2, 28, tz], [tx + 0.4, 28.7, tz - 0.3], 0.09).block([[tx - 0.6, tz + 0.6], [tx + 0.6, tz + 0.6], [tx + 0.6, tz - 0.6], [tx - 0.6, tz - 0.6]], 23, 28.3, label);
  b.lamp(tx, 25, tz, 6, WARM).dark();
}

// ---------------------------------------------------------------- Fratton Park
const FRAT = { x: 3074, z: -66 };
const BLUE = 0x1f4fa3, G = 5.4;
/** One stand. Local -z looks at the pitch. front and back: heights of the roof edges. */
function stand(b: Kit, x: number, z: number, yaw: number, l: number, d: number, front: number, back: number, posts: boolean, roof: number): void {
  const { hi } = b;
  const label = 'Fratton Park';
  b.at(x - FRAT.x, 0, z - FRAT.z, yaw, () => {
    const [hl, hd] = [l / 2, d / 2];
    const top = Math.min(back, front) - 4.2;
    b.light(COOL, 0.5, 4, 22, 0.3).solid(null);
    // Rows of blue seats, then walls at the back and the ends.
    b.paint(BLUE, BOARDS, 1.6, 0.8).quad([hl, G + 1.1, -hd + 1.6], [-hl, G + 1.1, -hd + 1.6], [-hl, top, hd - 1.4], [hl, top, hd - 1.4]);
    b.paint(0xe4e6e4).wall([hl, -hd + 1.6], [-hl, -hd + 1.6], G - 0.6, G + 1.1);
    b.paint(BLUE).box(0, G - 0.8, hd - 0.7, l, 4.4, 1.4).paint(0xc9ced0, METAL, 1.2).box(0, G + 3.6, hd - 0.7, l, back - G - 4, 1.4);
    for (const s of [-1, 1]) {
      const e: P3[] = ([[G - 0.8, hd], [G - 0.8, -hd + 1.6], [G + 1.1, -hd + 1.6], [mix(back, front, 0.62) - 0.4, -hd * 0.24], [back - 0.4, hd]] as P2[]).map(([y, zz]): P3 => [s * (hl + 0.08), y, zz]);
      b.paint(0xc9ced0, METAL, 1.2);
      for (let i = 1; i + 1 < e.length; i++) if (s > 0) b.tri(e[0]!, e[i]!, e[i + 1]!).tri(e[0]!, e[i + 1]!, e[i]!); else b.tri(e[0]!, e[i + 1]!, e[i]!).tri(e[0]!, e[i]!, e[i + 1]!);
    }
    for (let i = 0; i < 4; i++) b.block([[-hl, hd], [hl, hd], [hl, mix(-hd + 1.6, hd - 1.4, i / 4)], [-hl, mix(-hd + 1.6, hd - 1.4, i / 4)]], G - 0.8, mix(G + 1.1, top, (i + 0.5) / 4), label);
    // Roof plate with a pale edge, lamps along the front edge as in the present ground.
    const edge = (zz: number, y: number): P3[] => [[-hl - 0.4, y, zz], [hl + 0.4, y, zz], [hl + 0.4, y - 0.5, zz], [-hl - 0.4, y - 0.5, zz]];
    b.paint(roof, METAL, 1.4).loft([edge(hd + 0.4, back).reverse() as P3[], edge(-hd, front).reverse() as P3[]].reverse(), { caps: true });
    b.paint(0x9fc4b8).box(0, front - 0.9, -hd - 0.1, l + 0.8, 1, 0.2);
    for (let i = 0; i < 4; i++) {
      const [z0, z1] = [mix(-hd, hd + 0.4, i / 4), mix(-hd, hd + 0.4, (i + 1) / 4)];
      const y = mix(front, back, (i + 0.5) / 4);
      b.block([[-hl, z1], [hl, z1], [hl, z0], [-hl, z0]], y - 0.6, y, label);
    }
    b.paint(0x5a666e);
    if (posts) for (let i = 0; i < Math.round(l / 9); i++) if (hi) b.cyl(-hl + 4 + (i * (l - 8)) / (Math.round(l / 9) - 1), G + 1.6, -hd + 4.4, 0.16, front - G - 2.2, 6);
    const n = Math.round(l / 7);
    for (let i = 0; i < n; i++) {
      const lx = -hl + 3 + (i * (l - 6)) / (n - 1);
      if (hi) b.light(0xffffff, 2.4).paint(0xf4f7fa).box(lx, front - 0.1, -hd + 0.1, 1.8, 0.7, 0.3).light(COOL, 0.5, 4, 22, 0.3);
      if (i % 2 === 0) b.lamp(lx, front + 0.3, -hd - 0.3, 8, COOL);
    }
    b.dark();
  });
}
/** White wall with dark timbers, facing yaw. */
function timbered(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, gable = 0): void {
  b.at(x, y, z, yaw, () => {
    b.paint(0xf0ece0).quad([w / 2, 0, -0.05], [-w / 2, 0, -0.05], [-w / 2, h, -0.05], [w / 2, h, -0.05]);
    b.paint(0x231f1c);
    const n = Math.max(3, Math.round(w / 1.3));
    if (b.hi) for (let i = 0; i <= n; i++) {
      const px = -w / 2 + (i * w) / n;
      b.box(px, 0, -0.08, 0.2, h + Math.max(0, gable * (1 - Math.abs(px) / (w / 2)) - 0.2), 0.08);
      if (i < n && i % 2) b.bar([px, h * 0.5, -0.08], [px + w / n, h, -0.08], 0.16, 0.08);
    }
    for (const f of [0, 0.5, 1]) b.box(0, h * f - 0.1, -0.08, w, 0.22, 0.1);
  });
}
function fratton(b: Kit): void {
  const { hi } = b;
  stand(b, 3009.3, -65.9, 96.4, 71.9, 27.1, 24, 21, false, 0xb9c2c4);
  stand(b, 3081.7, -112.9, 185.3, 126.9, 30, 18.2, 19.8, true, 0xa7b0b1);
  stand(b, 3141.1, -64.3, 277.7, 95.7, 18, 16, 13.4, true, 0xb9c2c4);
  stand(b, 3066.7, -13.4, 5.4, 117.5, 17.9, 18, 20.8, true, 0x9fa9aa);
  // Pitch with mown stripes and white lines, 100 by 66 metres.
  b.at(3077.5 - FRAT.x, 0, -60.8 - FRAT.z, 95.4, () => {
    b.light(COOL, 0.35);
    b.paint(0x3f7a35).box(0, G - 1, 0, 72, 1.3, 106, 0x3f7a35);
    const y = G + 0.34;
    for (let i = 0; i < 16; i++) b.paint(i % 2 ? 0x4f9240 : 0x458437).quad([-33, y, -50 + (i + 1) * 6.25], [33, y, -50 + (i + 1) * 6.25], [33, y, -50 + i * 6.25], [-33, y, -50 + i * 6.25]);
    b.paint(0xf2f5ee);
    const t = 0.24, ly = y + 0.04;
    const mark = (x0: number, z0: number, x1: number, z1: number) => b.quad([Math.min(x0, x1) - t / 2, ly, Math.max(z0, z1) + t / 2], [Math.max(x0, x1) + t / 2, ly, Math.max(z0, z1) + t / 2], [Math.max(x0, x1) + t / 2, ly, Math.min(z0, z1) - t / 2], [Math.min(x0, x1) - t / 2, ly, Math.min(z0, z1) - t / 2]);
    for (const s of [-1, 1]) {
      mark(-33, s * 50, 33, s * 50); mark(s * 33, -50, s * 33, 50);
      if (!hi) continue;
      for (const [w, d] of [[20.15, 16.5], [9.15, 5.5]] as P2[]) { mark(-w, s * (50 - d), w, s * (50 - d)); mark(-w, s * 50, -w, s * (50 - d)); mark(w, s * 50, w, s * (50 - d)); }
      // Goals
      b.bar([-3.66, y, s * 50.1], [-3.66, y + 2.44, s * 50.1], 0.14).bar([3.66, y, s * 50.1], [3.66, y + 2.44, s * 50.1], 0.14).bar([-3.66, y + 2.44, s * 50.1], [3.66, y + 2.44, s * 50.1], 0.14);
      for (let i = 0; i <= 6; i++) b.line([-3.66 + i * 1.22, y + 2.44, s * 50.1], [-3.66 + i * 1.22, y, s * 52.4], 0xc8ccc8);
    }
    mark(-33, 0, 33, 0);
    if (hi) for (let i = 0; i < 32; i++) {
      const [a, c] = [(i / 32) * Math.PI * 2, ((i + 1) / 32) * Math.PI * 2];
      const [r0, r1] = [9, 9.24];
      b.quad([Math.cos(c) * r0, ly, Math.sin(c) * r0], [Math.cos(c) * r1, ly, Math.sin(c) * r1], [Math.cos(a) * r1, ly, Math.sin(a) * r1], [Math.cos(a) * r0, ly, Math.sin(a) * r0]);
    }
    b.dark();
  });

  // The mock-Tudor entrance of 1905 at the end of Frogmore Road.
  const label = 'Fratton Park';
  const [px, pz] = [3021 - FRAT.x, 6 - FRAT.z];
  const tile = 0x8e4a38;
  b.light(WARM, 0.6, 4, 18, 0.3).solid(label).paint(0x9a5140, BRICK).box(px, G - 1, pz, 12, 5.4, 18, null);
  b.paint(0xf0ece0).box(px, G + 4.4, pz, 12.4, 5.2, 18.4, null).gable(px, G + 9.6, pz, 12.4, 5.4, 18.4, tile, 0.6);
  b.solid(null).paint(BLUE).box(px, G - 1, pz, 12.2, 2.2, 18.2, null);
  for (const [yaw, z] of [[0, -9.2], [180, 9.2]] as P2[]) timbered(b, px, G + 4.4, pz + z, yaw, 12.4, 5.2, 5.2);
  for (const s of [-1, 1]) timbered(b, px + s * 6.2, G + 4.4, pz, s * 90, 18.4, 5.2);
  b.solid(label).at(px - 3.4, 0, pz + 3.4, -90, () => b.paint(0xf0ece0).gable(0, G + 9.6, 0, 8, 4.8, 6.4, tile, 0.5)).solid(null);
  b.at(px, 0, pz + 3.4, -90, () => timbered(b, 0, G + 4.4, -6.6, 0, 8, 5.2, 4.6));
  for (const z of [-5, 0, 5]) b.paint(0xd8dde0, SASH, 1.1, 1.6).at(px - 6.32, G + 5, pz + z, -90, () => b.quad([1.5, 0, 0], [-1.5, 0, 0], [-1.5, 1.7, 0], [1.5, 1.7, 0]));
  // Gate wing with the wide opening below.
  const [wx, wz] = [3006 - FRAT.x, -12.4 - FRAT.z];
  b.solid(label).paint(0xf0ece0).box(wx, G + 3.6, wz, 12.6, 3.8, 8, null).gable(wx, G + 7.4, wz, 12.6, 3.6, 8, tile, 0.5);
  b.paint(0x9a5140, BRICK).box(wx - 5.4, G - 1, wz, 1.6, 4.6, 8).box(wx + 5.4, G - 1, wz, 1.6, 4.6, 8).solid(null);
  timbered(b, wx, G + 3.6, wz + 4, 180, 12.6, 3.8, 3.4);
  timbered(b, wx, G + 3.6, wz - 4, 0, 12.6, 3.8, 3.4);
  b.paint(BLUE).box(wx, G + 3.1, wz + 4.1, 9, 0.6, 0.2).lamp(wx, G + 2.8, wz + 4.6, 5, WARM);
  flagpole(b, px, G + 15, pz, 5, 60, (_u, v) => (v > 0.36 && v < 0.64 ? WHITE : BLUE), 2.4);
  b.dark();
}

export const models: Model[] = [
  { id: 'guildhall', ...HALL, size: 50, build: guildhall },
  { id: 'civic-offices', ...CIVIC, size: 75, build: civic },
  { id: 'st-johns-cathedral', x: 921, z: -475.8, size: 35, build: stJohns },
  { id: 'portsmouth-southsea-station', ...PSS, size: 50, build: mainStation },
  { id: 'kings-theatre', ...KINGS, size: 30, build: kings },
  { id: 'fratton-park', ...FRAT, size: 95, build: fratton },
];
