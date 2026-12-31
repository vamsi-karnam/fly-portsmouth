/** Sport and leisure at the edge of the island: Hilsea Lido, the Mountbatten Centre and Great Salterns Mansion. */
import { BOARDS, BRICK, GLASS, Kit, METAL, RIBBON, SASH, type Model, type P2, type P3 } from '../kit';
import { arch, lampPost, tent, WARM } from '../parts';
import { pane, parapet, plant, stack } from '../town-parts';

function slab(b: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, top?: number | null): void {
  b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, top);
}

// ---------------------------------------------------------------- Hilsea Lido
/**
 * Outlines: OpenStreetMap ways 226358649 (pool), 484819670, 484819673 and 226358656. Heights: LiDAR surface model.
 * Local -z looks along the pool to the east, -x to the north.
 */
const LIDO = { x: 2134, z: -4481 };
function lido(b: Kit): void {
  const g = 2.65, white = 0xeceae2, blue = 0x4f9fc4, pale = 0xcfe3ea, apricot = 0xd9a878;
  b.at(0, 0, 0, 98, () => {
    // Pool: a rim that stands above the paving, water inside it and lanes on the bottom.
    const pool: P2[] = [[-4.5, -34], [-23.5, -34], [-23.5, -27.7], [-18.9, -27.7], [-18.8, 26.3], [-23.6, 26.3], [-23.6, 33.5], [-4.5, 33.5]];
    b.solid('Hilsea Lido').paint(0x3f93ab).light(0x4fd0ff, 0.5).prism(pool, 2.3, g + 0.2).dark().solid(null);
    // Three shades from the deep middle to the shallow ends.
    for (const [z0, z1, hex] of [[-34, -16, 0x5fb3c6], [15, 33.5, 0x5fb3c6]] as [number, number, number][]) b.paint(hex).light(0x4fd0ff, 0.6).quad([-18.8, g + 0.22, z1], [-4.6, g + 0.22, z1], [-4.6, g + 0.22, z0], [-18.8, g + 0.22, z0]).dark();
    b.paint(0x2f6f86);
    for (let i = 0; i < 6; i++) b.quad([-17 + i * 2.1, g + 0.24, 32], [-16.75 + i * 2.1, g + 0.24, 32], [-16.75 + i * 2.1, g + 0.24, -32], [-17 + i * 2.1, g + 0.24, -32]);
    b.paint(white);
    pool.forEach((p, i) => {
      const q = pool[(i + 1) % pool.length]!;
      b.bar([p[0], g + 0.24, p[1]], [q[0], g + 0.24, q[1]], 0.9, 0.42);
    });
    // Dark paving round the pool, with painted drops on the sunny side.
    b.paint(0x6f6b67, BRICK);
    for (const [x0, x1, z0, z1] of [[-4, 0.8, -40, 40], [-34, -24.1, -40, 40], [-24.1, -4, -41, -34.5], [-24.1, -4, 34, 41], [-24.1, -19.4, -27.2, 25.8]] as [number, number, number, number][]) b.box((x0 + x1) / 2, g - 0.3, (z0 + z1) / 2, x1 - x0, 0.36, z1 - z0);
    if (b.hi) for (let i = 0; i < 16; i++) {
      const [x, z] = [-26 - ((i * 37) % 11) * 0.6, -30 + i * 3.9], s = 0.5 + ((i * 7) % 5) * 0.14;
      b.paint(i % 3 ? 0x79c3dc : 0xe9f3f6).at(x, g + 0.085, z, i * 47, () => b.cap([...Kit.ring(0, 0, s, 8, s, 90, 270), [0, -s * 2.2]], 0));
    }
    // Springboard stage in the middle of the north side.
    b.solid('Diving stage').paint(0xc9c5ba).box(-21.4, g, 0, 4.4, 0.9, 6);
    b.paint(white).box(-20.6, g + 3, 0, 4, 0.2, 2).solid(null);
    for (const x of [-22.2, -19]) for (const z of [-0.9, 0.9]) b.box(x, g + 0.9, z, 0.18, 2.2, 0.18);
    b.paint(0x8b9297).rail([[-18.7, g + 3.2, -1], [-22.6, g + 3.2, -1], [-22.6, g + 3.2, 1], [-18.7, g + 3.2, 1]], 1, 1.3, 0.03);
    if (b.hi) for (let i = 0; i < 6; i++) b.paint([0xd24b45, 0xe08a35, 0xe5c840, 0x58a85c, 0x4a7fc0, 0x8a5aa6][i]!).box(-24.2 + i * 0.12, g + 0.92, -2.5 + i, 0.5, 0.03, 0.9);

    // The long building with a sun terrace on its roof. It bends at both ends round the pool.
    const long: P2[] = [[0.8, -38.8], [1.3, 37.3], [-7.2, 46], [-2.3, 51.4], [8.4, 40.8], [8.1, -42], [-1.9, -52.2], [-7.2, -46.5]];
    b.solid('Hilsea Lido').paint(white).prism(long, 2.3, g + 2.75, 0x9b958c).solid(null);
    parapet(b, long, g + 2.6, 0.35, white, 0.5);
    b.paint(0x8b9297).rail([...long, long[0]!].map((p): P3 => [p[0], g + 2.95, p[1]]), 0.95, 2.2, 0.03);
    // Blue foot and a band of windows on the pool side.
    for (const [z0, z1] of [[-38.8, -7], [7.4, 37.2]] as P2[]) {
      b.paint(blue).quad([0.72, g, z0], [0.95, g, z1], [0.95, g + 1.05, z1], [0.72, g + 1.05, z0]);
      b.paint(pale, SASH, 1.6, 1.4).quad([0.74, g + 1.05, z0], [0.97, g + 1.05, z1], [0.97, g + 2.2, z1], [0.74, g + 2.2, z0]);
    }
    for (const [p, q] of [[long[1]!, long[2]!], [long[7]!, long[0]!]] as [P2, P2][]) b.paint(blue).bar([p[0] - 0.05, g + 0.5, p[1]], [q[0] - 0.05, g + 0.5, q[1]], 0.12, 1);
    b.paint(pale, SASH, 2.4, 2).wall([8.45, 40.6], [8.15, -41.8], g + 0.4, g + 2.3);
    // Middle: doors between apricot pillars, upper room with a wide roof.
    b.solid('Hilsea Lido').paint(white);
    slab(b, -1.2, 8.6, -6.6, 7, 2.3, g + 3, 0x9b958c);
    b.paint(blue, SASH, 2.7, 2.6);
    slab(b, 2.6, 8.2, -5.6, 5.8, g + 3, g + 5.6);
    b.paint(white);
    slab(b, 1.8, 9, -6.5, 6.7, g + 5.6, g + 5.95);
    b.solid(null);
    for (const z of [-2.2, -0.7, 0.8, 2.3]) b.paint(apricot).box(-1.3, g, z, 0.4, 2.5, 0.45);
    b.paint(0x2a2f33).quad([-1.24, g, -2], [-1.24, g, 2.1], [-1.24, g + 2.3, 2.1], [-1.24, g + 2.3, -2]).paint(apricot).box(-1.4, g + 2.3, 0.05, 0.6, 0.3, 5.2);
    for (const z of [-5, 5.2]) pane(b, -1.25, g + 1, z, 270, 1.6, 1.1, [3, 2]);

    // Changing rooms on the north side, and the bar at the car park with its white upper floor.
    b.solid('Hilsea Lido').paint(white, SASH, 2.6, 2.6);
    slab(b, -55.4, -47.2, -9.4, 8.2, 2.3, g + 2.9);
    b.paint(white);
    slab(b, -56, -46.6, -10, 8.8, g + 2.9, g + 3.2, 0x8f8b84);
    b.paint(0x3f7fa8, BRICK);
    slab(b, -33.6, -14.4, -92, -71.8, 2.3, g + 1);
    b.paint(white, SASH, 3.2, 2.4);
    slab(b, -33.5, -14.5, -91.9, -71.9, g + 1, g + 3.3, 0x6d6b68);
    b.paint(white, RIBBON, 2.2, 2);
    slab(b, -30, -18, -89, -75, g + 3.3, g + 5.3);
    b.paint(white);
    slab(b, -30.7, -17.3, -89.7, -74.3, g + 5.3, g + 5.6, 0x5f5d5a);
    parapet(b, [[-33.5, -71.9], [-14.5, -71.9], [-14.5, -91.9], [-33.5, -91.9]], g + 3.3, 0.7, white, 0.25);
    b.solid(null);
    // Loungers and parasols on the deck.
    if (b.hi) for (let i = 0; i < 7; i++) {
      const z = -33 + i * 10.6;
      if (Math.abs(z) < 5) continue;
      tent(b, -31.5, g + 2.3, z, 1.5, 0.6, 8, [0xe9ddc2, 0x4f9fc4], 0.15);
      b.paint(0xd8d4c8).box(-31.5, g, z, 0.07, 2.6, 0.07);
      for (const s of [-1, 1]) b.paint(0xf0efe9).box(-31.8, g + 0.3, z + s * 1.4, 1.7, 0.1, 0.6).bar([-31, g + 0.35, z + s * 1.4], [-30.5, g + 0.8, z + s * 1.4], 0.6, 0.08);
    }
    for (const z of [-36, -14, 14, 36]) lampPost(b, -33.6, g, z, 4.5);
    b.lamp(-2, g + 2.7, 0, 3.4, WARM);
  });
}

// ---------------------------------------------------------------- Mountbatten Centre
/** Outline: OpenStreetMap way 114823562. Heights: LiDAR surface model. Local -z looks east (81 degrees), +x south. */
const MOUNT = { x: 1706, z: -3187 };
function mountbatten(b: Kit): void {
  const label = 'Mountbatten Centre', silver = 0xa3a9ab, brick = 0x8e4a3a, timber = 0x75685c, white = 0xe6e4db;
  b.at(0, 0, 0, 81, () => {
    // Silver tube with an open mouth to the west, on a foot of yellow brick.
    const n = b.hi ? 24 : 12, r = 6.9, [cx, cy] = [-2, 12];
    const ring = (z: number, lean: number, k: number): P3[] => Array.from({ length: n }, (_, i): P3 => {
      const a = (i / n) * Math.PI * 2;
      return [cx - Math.sin(a) * k, cy + Math.cos(a) * k, z + Math.cos(a) * lean];
    });
    b.paint(silver, METAL, 1.1).loft([ring(3, 0, r), ring(79.6, 4, r)].map((s) => [...s].reverse()).reverse(), { smooth: true });
    b.paint(0x3b444a, METAL, 1.6).loft([ring(79.6, 4, r - 0.45), ring(70, 0, r - 0.45)], { smooth: true });
    b.paint(0xc6cbcc).loft([ring(79.7, 4, r + 0.12), ring(79.7, 4, r - 0.5)], { smooth: false });
    b.paint(0xc6cbcc).loft([ring(79.7, 4, r - 0.5), ring(79.7, 4, r + 0.12)], { smooth: false });
    // Glass wall and a balcony inside the mouth.
    b.paint(0x4e626b, GLASS, 1.7, 2.3).light(WARM, 0.7).quad([cx - 5.6, cy - 3.4, 71], [cx + 5.6, cy - 3.4, 71], [cx + 5.6, cy + 3.6, 71], [cx - 5.6, cy + 3.6, 71]).dark();
    b.paint(0x5b666c).box(cx, cy - 1, 74.6, 12.6, 0.3, 7);
    b.paint(0xc9ced0).rail([[cx - 6, cy - 0.7, 77.6], [cx + 6, cy - 0.7, 77.6]], 1, 1.5, 0.04);
    b.paint(silver).loft([ring(3, 0, r), ring(2.9, 0, 0.1)]);
    for (const f of [0.55, 0.85, 1]) b.block([[cx - r * f, 79], [cx + r * f, 79], [cx + r * f, 3], [cx - r * f, 3]], 7, cy + Math.sqrt(1 - f * f * 0.98) * r, label);
    b.solid(label).paint(0xc9a35c, BRICK);
    slab(b, -7.2, 3.4, 1, 74, 3, 7.2, null);
    b.solid(null).paint(0x4e626b, GLASS, 2.2, 1.7).light(WARM, 0.4).wall([-7.26, 14], [-7.26, 60], 5.2, 7).dark();

    // Pool hall: roof like a wave, from 19 m beside the tube down to 8 m.
    const wave: P2[] = b.hi
      ? [[4.2, 19.6], [6.5, 18.7], [9, 17.3], [12, 15.7], [15, 14.5], [18, 13.6], [21, 12.9], [24, 12.1], [27, 11.1], [30, 9.9], [33, 8.7], [35.4, 7.8]]
      : [[4.2, 19.6], [9, 17.3], [15, 14.5], [24, 12.1], [35.4, 7.8]];
    const [z0, z1] = [16.3, 75.7], side = 0.8;
    for (let i = 0; i + 1 < wave.length; i++) {
      const [p, q] = [wave[i]!, wave[i + 1]!];
      b.paint(silver, METAL, 1.3).quad([p[0], p[1], z1 + side], [q[0], q[1], z1 + side], [q[0], q[1], z0 - side], [p[0], p[1], z0 - side]);
      b.paint(0xc6cbcc);
      for (const z of [z0 - side, z1 + side]) b.bar([p[0], p[1] - 0.15, z], [q[0], q[1] - 0.15, z], 0.35, 0.6);
      if (p[0] < 34) {
        const x1 = Math.min(q[0], 34.4);
        b.paint(timber, METAL, 0.5).quad([p[0], 5.2, z1], [x1, 5.2, z1], [x1, q[1] - 0.2, z1], [p[0], p[1] - 0.2, z1]).quad([x1, 5.2, z0], [p[0], 5.2, z0], [p[0], p[1] - 0.2, z0], [x1, q[1] - 0.2, z0]);
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = 4.4 + i * 6, y = [18.6, 15.4, 13.3, 11.5, 9.2][i]!;
      b.block([[x, z1], [x + 6, z1], [x + 6, z0], [x, z0]], 3, y, label);
    }
    b.paint(0x5a5653, BRICK);
    slab(b, 4.4, 34.4, z0 + 0.05, z1 - 0.05, 3, 5.2, null);
    b.paint(0x4e626b, GLASS, 2.4, 2.3).light(WARM, 0.55).wall([34.5, z1], [34.5, z0], 5.2, 7.7).dark();
    if (b.hi) for (const x of [9, 19]) b.paint(0x3c4347).quad([x, 3.4, z1 + 0.06], [x + 2.4, 3.4, z1 + 0.06], [x + 2.4, 5.9, z1 + 0.06], [x, 5.9, z1 + 0.06]);

    // Sports hall of 1979: red brick below a deep white roof edge on white columns.
    b.solid(label).paint(brick, BRICK);
    slab(b, -5.6, 34.4, -50.4, -18, 3, 12, null);
    b.paint(white, METAL, 2.4);
    slab(b, -7.3, 35.9, -51.9, -16.5, 12, 15.4, 0xa7a59d);
    b.solid(null).paint(0xf0eee6);
    for (const z of [-51, -40, -28.5, -17.5]) b.box(35.4, 4, z, 0.8, 8, 0.8);
    for (const x of [6, 20]) b.box(x, 4, -51.5, 0.8, 8, 0.8);
    b.paint(0x26364a);
    for (let i = 0; i < 4; i++) for (let k = 0; k < (b.hi ? 6 : 2); k++) b.box(-0.5 + i * 9.6, 15.5, -46 + k * (b.hi ? 5 : 20), 7.6, 0.16, b.hi ? 3.6 : 16);
    // Middle building with the entrance, north wing.
    b.solid(label).paint(brick, SASH, 3, 3.6);
    slab(b, -9.4, 26.5, -16.5, 16.3, 3, 10.4, 0xa7a59d);
    slab(b, -35.8, -9.4, -30, 0.2, 3, 10.8, 0xa7a59d);
    slab(b, -16.9, -7.3, -48.3, -30, 3, 12.6, 0xa7a59d);
    b.paint(white);
    slab(b, -36, 26.9, -30.2, 0.4, 10.4, 11.2, 0xa7a59d);
    plant(b, 4, 11.2, -8, 8, 1.8, 6);
    plant(b, -22, 11.2, -14, 6, 1.6, 8);
    // Grandstand for the running track in the north: steps, brick back wall, roof on raking beams.
    b.solid('Grandstand').paint(brick, SASH, 3, 4);
    slab(b, -30.5, -27.2, -83.9, -30.8, 3, 11.4, null);
    for (let i = 0; i < 5; i++) {
      b.paint([0xb7b2a6, 0xaaa599][i % 2]!);
      slab(b, -36 + i * 1.1, -30.5, -82, -32, 3 + (i ? 1.8 + i * 0.7 : 0), 5.5 + i * 0.7);
    }
    b.paint(0x4e5a60, METAL, 1.4);
    b.quad([-37.6, 13.9, -84.2], [-37.6, 13.9, -30.4], [-26.8, 12, -30.4], [-26.8, 12, -84.2]).quad([-26.8, 11.8, -84.2], [-26.8, 11.8, -30.4], [-37.6, 13.6, -30.4], [-37.6, 13.6, -84.2]);
    b.block([[-37.4, -30.4], [-26.8, -30.4], [-26.8, -84.2], [-37.4, -84.2]], 12, 13.4, 'Grandstand');
    b.solid(null).paint(0xd9c66a).box(-37.7, 13.4, -57.3, 0.3, 0.6, 54);
    if (b.hi) for (let i = 0; i < 9; i++) b.paint(0xe2ded2).bar([-28.4, 8.6, -83 + i * 6.4], [-37.2, 13.5, -83 + i * 6.4], 0.22);
    for (const z of [-10, 6]) lampPost(b, 29.5, 4, z, 4.5);
  });
}

// ---------------------------------------------------------------- Great Salterns Mansion
/** Outline: OpenStreetMap way 422875900. Heights: LiDAR surface model. Local -z looks 9 degrees east of north, +x to the sea. */
const SALT = { x: 4533, z: -2147 };
function salterns(b: Kit): void {
  const g = 2.4, stucco = 0xe9e4d6, trim = 0xf4f1e8, dark = 0x3a2f28;
  b.at(0, 0, 0, 9, () => {
    b.solid('Great Salterns Mansion');
    const part = (x0: number, x1: number, z0: number, z1: number, y1: number, rows: number, cell: number): void => {
      b.paint(stucco, SASH, cell, (y1 - g) / rows);
      slab(b, x0, x1, z0, z1, g - 0.5, y1, 0x9a958a);
      b.solid(null).paint(trim);
      const ring: P2[] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
      parapet(b, ring, y1, 0.85, stucco, 0.35);
      for (const [y, h, o] of [[y1 - 0.25, 0.28, 0.5], [g + (y1 - g) / rows - 0.12, 0.2, 0.2]] as [number, number, number][]) b.box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0 + o, h, z1 - z0 + o, null);
      for (const [x, z] of ring) {
        b.box(x, g - 0.5, z, 0.7, y1 - g + 1.5, 0.7);
        if (b.hi) b.ball(x, y1 + 1.35, z, 0.36, 8);
      }
      b.solid('Great Salterns Mansion');
    };
    part(-11.6, 4.4, -8.8, 9, 11.2, 3, 2.7);
    part(4.4, 11, -6.9, 8.8, 7.8, 2, 2.6);
    part(-5.3, 13, -18.9, -6.9, 7.8, 2, 3);
    part(-4.6, 12.9, 8.8, 19.4, 7.6, 2, 3);
    b.paint(stucco);
    for (const [x, z] of [[-8.6, -7.6], [-1, -7.8], [2.6, -1], [-10, 6], [-1.6, 7.8]] as P2[]) stack(b, x, 11.2, z, 1.9, 0.9, 3, 4, 0xc99a68);
    for (const [x, z] of [[2, -17.6], [10.8, 9.8]] as P2[]) stack(b, x, 7.7, z, 1.6, 0.8, 2.4, 3, 0xc99a68);
    // Entrance to the road in the west.
    b.solid(null).paint(trim);
    for (const z of [-1.5, 1.7]) b.cyl(-13.4, g, z, 0.26, 3, b.hi ? 10 : 6, 0.22);
    b.box(-12.8, g + 3, 0.1, 2.6, 0.45, 4.6);
    arch(b, -11.62, g, 0.1, 270, 1.5, 2.8, dark, { rim: [0.2, trim] });
    // Dark timber terrace to the sea, with parasols.
    b.solid('Terrace').paint(dark, BOARDS, 1, 0.25);
    slab(b, 11, 17.4, -13.6, 17.4, g - 0.6, g + 1.5, 0x6a5746);
    b.solid(null).paint(dark).rail([[11.2, g + 1.5, -13.4], [17.2, g + 1.5, -13.4], [17.2, g + 1.5, 17.2], [13, g + 1.5, 17.2]], 1.05, 1.4, 0.05);
    for (const z of [-11, -6.6, -2.2, 5, 9.6, 14]) {
      tent(b, 14.6, g + 3.7, z, 1.6, 0.6, b.hi ? 8 : 5, [0xefe9da, 0xe4dcc8], 0.18);
      if (b.hi) b.paint(0x6a5746).box(14.6, g + 1.5, z, 0.08, 2.6, 0.08).box(14.6, g + 2.2, z, 1.1, 0.07, 1.1);
    }
    if (b.hi) {
      // Outer stairs to the garden and picnic tables on the grass.
      for (let i = 0; i < 7; i++) b.paint(dark).box(14.8, g + 1.2 - i * 0.22, 17.6 + i * 0.3, 2, 0.1, 0.32);
      for (const z of [-9, 0, 9]) b.paint(0x8a6d4a).box(20.6, g + 0.65, z, 1.7, 0.08, 0.8).box(20.6, g + 0.35, z - 0.75, 1.7, 0.06, 0.28).box(20.6, g + 0.35, z + 0.75, 1.7, 0.06, 0.28).box(20.6, g, z, 0.2, 0.65, 0.7);
    }
    for (const z of [-12, 2, 16]) b.lamp(16.8, g + 3, z, 3, WARM);
    b.lamp(-13.6, g + 2.8, 0.1, 2.6, WARM);
  });
}

export const models: Model[] = [
  { id: 'hilsea-lido', ...LIDO, size: 62, build: lido },
  { id: 'mountbatten-centre', ...MOUNT, size: 80, build: mountbatten },
  { id: 'great-salterns', ...SALT, size: 28, build: salterns },
];

