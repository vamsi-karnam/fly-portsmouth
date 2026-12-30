/** Far places: the sea forts, Eastney Barracks, Fort Widley on Portsdown Hill, Port Solent, the ferry port. */
import { BOARDS, BRICK, GLASS, Kit, METAL, PLAIN, RIBBON, SASH, STONE, TILES, mix, type Model, type P2, type P3 } from '../kit';
import { arch, BRONZE, clocks, COOL, DARK, flagpole, lampPost, mast, shift, SLATE, unionFlag, WARM, WHITE, yacht } from '../parts';
import { hull, hullSolids, patch, shape } from '../ships';

// ---------------------------------------------------------------- Sea forts
/** Landing stage: timber frame from the sea to the gallery. */
function landing(b: Kit, r: number, yaw: number, deck: number, w: number): void {
  b.at(0, 0, 0, yaw, () => {
    b.solid('Landing stage').paint(0x5d564c, BOARDS, 1, 0.3).box(0, deck - 0.4, -r - 2.6, w, 0.4, 6).box(0, 2.6, -r - 3.4, w, 0.35, 5).solid(null).paint(0x3c3a36);
    for (let i = 0; i < 6; i++) for (const d of [1.4, 5]) b.box(-w / 2 + 0.4 + (i * (w - 0.8)) / 5, -7, -r - d, 0.45, deck + 7, 0.45);
    if (b.hi) for (let i = 0; i < 5; i++) b.bar([-w / 2 + 0.4 + (i * (w - 0.8)) / 5, 0.5, -r - 5.2], [-w / 2 + 0.4 + ((i + 1) * (w - 0.8)) / 5, deck - 0.6, -r - 5.2], 0.2);
    b.paint(0xc8ccca).rail([[-w / 2, deck, -r - 5.4], [w / 2, deck, -r - 5.4]], 1.1, 2, 0.04);
  });
}
/** Hand crane on the edge of a fort. */
function crane(b: Kit, r: number, yaw: number, y: number): void {
  b.at(0, 0, 0, yaw, () => {
    b.paint(0x3a4248).cyl(0, y, -r + 2, 0.5, 2.2, 6).bar([0, y + 1.6, -r + 2.6], [0, y + 4.6, -r - 6], 0.5, 0.4).bar([0, y + 3.4, -r + 3], [0, y + 4.6, -r - 6], 0.12);
    b.line([0, y + 4.5, -r - 5.8], [0, y - 1, -r - 5.8]);
  });
}
/** Granite base, iron or stone upper wall and a rounded roof edge. profile: from the top of the base upwards. */
function drum(b: Kit, label: string, r: number, base: number, top: number, wall: { hex: number; pat: number; cell: number }, stone: number): void {
  const n = b.hi ? 48 : 20;
  b.light(WARM, 0.25, 2, top, 0.12).paint(0x5a4a38, STONE, 2.4, 0.9).lathe(0, 0, [[r + 1.1, -8], [r + 0.9, 1.6]], n).cap(Kit.ring(0, 0, r + 0.9, n), 1.6);
  b.paint(stone, STONE, 2.4, 0.9).lathe(0, 0, [[r + 0.2, 1.5], [r, base]], n).cap(Kit.ring(0, 0, r, n), base);
  b.paint(wall.hex, wall.pat, wall.cell, 1.8).lathe(0, 0, [[r - 1.6, base], [r - 1.8, top - 1.4], [r - 2.6, top - 0.4], [r - 4.6, top]], n).dark();
  b.block(Kit.ring(0, 0, r, 14), -8, base, label).block(Kit.ring(0, 0, r - 2.2, 14), base, top, label);
}

function spitbank(b: Kit): void {
  const { hi } = b;
  const label = 'Spitbank Fort', r = 22, base = 6.8, top = 12.2;
  drum(b, label, r, base, top, { hex: 0x6d6658, pat: STONE, cell: 2 }, 0xa9987a);
  // Armoured part on the sea side is darker than the rest.
  const n = hi ? 20 : 8;
  b.paint(0x3d3b38, METAL, 2.6).lathe(0, 0, [[r - 1.45, base + 0.1], [r - 1.65, top - 1.4]], n, { from: 100, to: 260 });
  // Cream roof in flat facets around the open court.
  const sides = hi ? 18 : 12;
  b.paint(0xd9d0b8).lathe(0, 0, [[r - 2.6, top - 0.3], [r - 6.2, 15.1]], sides, { flat: true }).paint(0xcdc4ac).lathe(0, 0, [[r - 6.2, 15.1], [7.4, 15.4]], sides, { flat: true });
  b.paint(0x8a7f6b, BRICK).lathe(0, 0, [[7.4, 15.4], [7.39, 8]], sides).paint(0x8b8878).cap(Kit.ring(0, 0, 7.4, sides), 8.05);
  for (let i = 0; i < 8; i++) b.block([...Kit.ring(0, 0, r - 5, 1, r - 5, i * 45, i * 45 + 45), ...Kit.ring(0, 0, 7.4, 1, 7.4, i * 45, i * 45 + 45).reverse()], top, 15.3, label);
  // Windows in the wall, white frames.
  for (let i = 0; i < 24; i++) {
    const a = i * 15 + 5;
    b.at(0, 0, 0, a, () => arch(b, 0, 9, -r + 1.55, 0, 1.1, 1.5, 0x1c2226, { rim: [0.2, 0xd9d6cc] }));
  }
  b.paint(0xc9cdca).rail([...Kit.ring(0, 0, r - 0.4, 36), Kit.ring(0, 0, r - 0.4, 36)[0]!].map((p): P3 => [p[0], base, p[1]]), 1.1, 2.6, 0.04);
  // Control building with the red and white light, on the north-west side.
  b.at(0, 0, 0, 335, () => {
    b.solid(label).paint(0x5f6a70, RIBBON, 2, 2.4).box(0, 14.6, -13.4, 14, 2.4, 7, 0x8a8d88).solid(null).paint(0xd6d9d6).rail([[-7, 17, -10], [-7, 17, -16.8], [7, 17, -16.8], [7, 17, -10], [-7, 17, -10]], 1.1, 1.8, 0.04);
    b.solid(label);
    for (let i = 0; i < 4; i++) b.paint(i % 2 ? WHITE : 0xc4302b).light(WARM, 0.6).cyl(1.6, 17 + i * 1.05, -15, 0.95, 1.05, hi ? 14 : 7);
    b.solid(null).dark().paint(0x9fc3c9, GLASS, 0.6, 1).cyl(1.6, 21.2, -15, 0.7, 0.9, 8).paint(0xc4302b).cyl(1.6, 22.1, -15, 0.95, 0.7, 10, 0.1);
    b.lamp(1.6, 21.7, -15, 12, 0xff5030);
  });
  b.solid(label).paint(0x6b5a48, BOARDS, 1, 0.3).box(-9, 15.2, 6, 7, 2.2, 5).solid(null);
  flagpole(b, -6, 15.2, 1.5, 7.5, 70, unionFlag, 3);
  flagpole(b, -9.5, 15.2, -0.5, 7.5, 70, (u, v) => (Math.abs(u - 0.5) < 0.09 || Math.abs(v - 0.5) < 0.13 ? 0xc8102e : 0xf4f4f0), 3);
  landing(b, r, 352, base, 17);
  crane(b, r, 20, 13.6);
  for (let i = 0; i < 10; i++) b.lamp(Math.sin(i * 0.628) * (r - 1), base + 2.4, Math.cos(i * 0.628) * (r - 1), 4, WARM);
}

function horseSand(b: Kit): void {
  const { hi } = b;
  const label = 'Horse Sand Fort', r = 30.5, base = 8.6, top = 18.6;
  drum(b, label, r, base, top, { hex: 0x35332f, pat: METAL, cell: 3 }, 0xa8946c);
  // Lower gallery: a row of dark openings under a shelf.
  b.paint(0x4a4640).lathe(0, 0, [[r - 1.2, base + 4.2], [r - 0.4, base + 4.3], [r - 0.4, base + 4.7], [r - 1.4, base + 4.8]], hi ? 48 : 20);
  const n = hi ? 40 : 14;
  for (let i = 0; i < n; i++) b.at(0, 0, 0, (i * 360) / n, () => {
    b.paint(0x121314).quad([1.3, base + 0.6, -r + 1.55], [-1.3, base + 0.6, -r + 1.55], [-1.3, base + 3.6, -r + 1.55], [1.3, base + 3.6, -r + 1.55]);
    if (hi && i % 2) b.quad([0.5, base + 6.2, -r + 1.68], [-0.5, base + 6.2, -r + 1.68], [-0.5, base + 7.4, -r + 1.68], [0.5, base + 7.4, -r + 1.68]);
  });
  // Weathered roof with the look-out post, huts and gun bases.
  b.paint(0x8c8676, STONE, 3, 2).lathe(0, 0, [[r - 4.4, top], [r - 9, top + 1.4], [0.02, top + 1.9]], hi ? 48 : 20);
  b.block(Kit.ring(0, 0, r - 7, 12), top, top + 1.4, label);
  b.solid(label).paint(0x6a655a, STONE, 1.6, 0.8).box(1, top + 1.5, -1, 7.4, 2.6, 6.4).box(1, top + 4.1, -1, 5, 2.6, 4.6).solid(null);
  b.paint(0x23272a, RIBBON, 1.2, 1.4).box(1, top + 4.9, -1, 5.1, 1.2, 4.7).paint(0x55524a).box(1, top + 6.7, -1, 6, 0.35, 5.6);
  b.solid(label);
  for (const [x, z, w, h] of [[-14, 6, 5, 2], [13, 9, 6, 1.8], [-8, -14, 4, 1.6], [10, -15, 5, 2.2], [-19, -6, 3.4, 2]] as const) b.paint(0x5d5a50, STONE, 1.6, 0.8).box(x, top + 0.9, z, w, h, w * 0.8);
  b.solid(null);
  mast(b, -3, top + 1.8, 2, 11, 0.12, 0x55595a);
  b.paint(0x5b5f5f).rail([...Kit.ring(1, -1, 3.6, 8), Kit.ring(1, -1, 3.6, 8)[0]!].map((p): P3 => [p[0], top + 7, p[1]]), 1, 2, 0.05);
  landing(b, r, 250, base, 9);
  b.lamp(-3, top + 13, 2, 14, 0xffe9b0);
}

function noMans(b: Kit): void {
  const { hi } = b;
  const label = 'No Man’s Land Fort', r = 30.5, base = 9, top = 18.6;
  drum(b, label, r, base, top, { hex: 0x26282b, pat: METAL, cell: 7 }, 0xc9bca2);
  // Rust runs over the pale stone.
  if (hi) for (let i = 0; i < 34; i++) {
    const a = (i * 137.5) % 360, h = 1.5 + ((i * 53) % 40) / 8;
    b.at(0, 0, 0, a, () => b.paint(i % 3 ? 0xb08a5e : 0x94623a).tri([(i % 2) - 0.5, base - h * 1.3, -r - 0.26], [-0.35 - (i % 4) * 0.12, base - 0.1, -r - 0.1], [0.35 + (i % 3) * 0.15, base - 0.1, -r - 0.1]));
  }
  // Two rows of small windows with white frames, two white galleries.
  const n = hi ? 34 : 12;
  for (let i = 0; i < n; i++) b.at(0, 0, 0, (i * 360) / n, () => {
    for (const y of [base + 1.1, base + 5.2]) b.paint(0xe9e6dc).quad([0.75, y, -r + 1.5], [-0.75, y, -r + 1.5], [-0.75, y + 1.7, -r + 1.6], [0.75, y + 1.7, -r + 1.6]).paint(0x1b2024).light(WARM, 0.8).quad([0.55, y + 0.2, -r + 1.45], [-0.55, y + 0.2, -r + 1.45], [-0.55, y + 1.5, -r + 1.55], [0.55, y + 1.5, -r + 1.55]).dark();
  });
  const loop = (q: number, y: number): P3[] => [...Kit.ring(0, 0, q, 44), Kit.ring(0, 0, q, 44)[0]!].map((p) => [p[0], y, p[1]]);
  b.paint(0xc6c9c6).lathe(0, 0, [[r - 1.5, base + 4], [r - 0.6, base + 4.05], [r - 0.6, base + 4.2], [r - 1.6, base + 4.25]], hi ? 48 : 20);
  b.paint(0xf0f1ee).rail(loop(r - 0.3, base), 1.15, 2.6, 0.05).rail(loop(r - 0.8, base + 4.2), 1.05, 2.6, 0.04);
  // Roof garden, parapet, white house with a grey roof.
  b.paint(0x6f8f4c).lathe(0, 0, [[r - 4.5, top], [0.02, top + 0.3]], hi ? 40 : 16).paint(0xa89a80, STONE, 1, 0.4).lathe(0, 0, [[r - 4.2, top - 0.1], [r - 4.2, top + 1], [r - 4.8, top + 1], [r - 4.8, top]], hi ? 40 : 16);
  b.solid(label).light(WARM, 0.8, top, top + 8, 0.4);
  b.at(12, 0, -8, 55, () => {
    b.paint(0xf2efe6, SASH, 2.6, 3.4).box(0, top, 0, 10, 4, 17, null).hip(0, top + 4, 0, 10, 4, 17, 0x7d776f, 0.8);
    // Eight-sided light tower in white and red.
    for (const [y, h, q, hex] of [[top, 4.6, 3.6, 0xf2efe6], [top + 4.6, 1, 3.55, 0xc4302b], [top + 5.6, 2.6, 3.4, 0xf2efe6], [top + 8.2, 0.9, 3.35, 0xc4302b], [top + 9.1, 2.5, 3.2, 0xf2efe6], [top + 11.6, 0.8, 3.5, 0xc4302b]] as const) b.paint(hex).cyl(0, y, -10.5, q, h, 8, q * 0.97);
    b.solid(null);
    for (let i = 0; i < 8; i++) for (const y of [top + 6, top + 9.5]) b.at(0, 0, -10.5, i * 45 + 22.5, () => b.paint(0x2a3238).quad([0.6, y, -3.18], [-0.6, y, -3.18], [-0.6, y + 1.5, -3.1], [0.6, y + 1.5, -3.1]));
    b.paint(0xdfe3e2).rail([...Kit.ring(0, -10.5, 3.2, 8), Kit.ring(0, -10.5, 3.2, 8)[0]!].map((p): P3 => [p[0], top + 12.4, p[1]]), 1.2, 1.4, 0.05).paint(0xc4302b).cyl(0, top + 12.4, -10.5, 0.5, 2.2, 8, 0.25);
    b.lamp(0, top + 15, -10.5, 16, 0xff4030).lamp(0, top + 10, -10.5, 7, WARM);
  });
  b.paint(0x33363a, METAL, 1.4).light(WARM, 0.3).solid(label).box(-9, top, 8, 16, 2.6, 9).box(-14, top, -8, 7, 2.2, 7).solid(null).dark();
  landing(b, r, 80, base, 12);
  crane(b, r, 95, top);
  for (let i = 0; i < 12; i++) b.lamp(Math.sin(i * 0.5236) * (r - 0.8), base + 2.2, Math.cos(i * 0.5236) * (r - 0.8), 4.5, WARM);
}

// ---------------------------------------------------------------- Eastney Barracks
const EAST = { x: 3740, z: 1160 };
const EB = 0x9b5743, BAND = 0xd9ceb4, YELLOW = 0xb59a63;
/** Brick range with three rows of sash windows, pale bands and chimneys. l runs along yaw. */
function range(b: Kit, x: number, z: number, yaw: number, w: number, l: number, eaves: number, ridge: number, chimneys: number): void {
  b.at(x - EAST.x, 0, z - EAST.z, yaw, () => {
    const floor = (eaves - 7) / 3;
    b.solid('Eastney Barracks').light(WARM, 0.3, 6, 22, 0.1).paint(EB, SASH, 3.3, floor);
    for (const s of [-1, 1]) b.at((s * w) / 2, 0, 0, s * 90, () => b.quad([l / 2, 7, 0], [-l / 2, 7, 0], [-l / 2, eaves, 0], [l / 2, eaves, 0]));
    b.paint(EB, BRICK).solid(null).at(0, 0, 0, 0, () => { for (const s of [-1, 1]) b.at(0, 0, (s * l) / 2, s > 0 ? 180 : 0, () => b.quad([w / 2, 6, 0], [-w / 2, 6, 0], [-w / 2, eaves, 0], [w / 2, eaves, 0])); });
    b.box(0, 6, 0, w + 0.1, 1.05, l + 0.1, null).solid('Eastney Barracks').block([[-w / 2, l / 2], [w / 2, l / 2], [w / 2, -l / 2], [-w / 2, -l / 2]], 5, eaves).paint(EB).hip(0, eaves + 0.3, 0, w, ridge - eaves, l, SLATE, 0.25);
    b.solid(null).paint(BAND).box(0, eaves - 0.25, 0, w + 0.7, 0.55, l + 0.7).box(0, 7 + floor - 0.15, 0, w + 0.16, 0.3, l + 0.16, null);
    for (let i = 0; i < chimneys; i++) b.paint(EB, BRICK).box(0, ridge - 1.6, -l / 2 + ((i + 0.5) * l) / chimneys, 2.2, 3.4, 1.1).paint(BAND).box(0, ridge + 1.8, -l / 2 + ((i + 0.5) * l) / chimneys, 2.5, 0.25, 1.4);
    b.dark();
  });
}
function eastney(b: Kit): void {
  const { hi } = b;
  // The long range on the parade ground: seven equal blocks, each with a wider middle.
  const [A, B]: [P2, P2] = [[3610.9, 1186.8], [3857.7, 1093.3]];
  for (let i = 0; i < 7; i++) {
    const [x, z] = [mix(A[0], B[0], i / 6), mix(A[1], B[1], i / 6)];
    range(b, x, z, 69.2, 8.8, 43.8, 20.6, 22.4, 2);
    range(b, x, z, 69.2, 12.4, 22, 20.9, 23, 0);
  }
  // Older blocks round the clock tower at the west end.
  range(b, 3564, 1204.6, 69.6, 8.8, 32, 17.6, 19.4, 3);
  range(b, 3555.1, 1194.6, 69.6, 8, 36, 17.2, 18.8, 3);
  range(b, 3580.2, 1215.8, 159.3, 10.6, 26, 19.4, 21.4, 2);
  range(b, 3590, 1247.6, 159.3, 14.6, 34, 20, 22.4, 3);
  b.at(3543.9 - EAST.x, 0, 1212.1 - EAST.z, 69.6, () => {
    // Water tower with clocks: brick, pale corners, tall arches at the top.
    b.solid('Eastney clock tower').light(WARM, 0.5, 6, 33, 0.9).paint(EB, BRICK).box(0, 5.5, 0, 10.4, 25, 10.4, null).solid(null);
    b.paint(YELLOW, STONE, 0.8, 0.5);
    for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]) b.box(i * 4.75, 5.5, k * 4.75, 1.2, 25, 1.2);
    b.paint(BAND);
    for (const y of [10.4, 15.6, 20.8, 30.2]) b.box(0, y, 0, 11.1, y > 30 ? 0.7 : 0.4, 11.1);
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => {
      for (const x of [-2.6, 0, 2.6]) { for (const y of [6.6, 11.6, 16.8]) arch(b, x, y, -5.22, 0, 1.2, 2.8, 0x2b3236, { rim: [0.2, BAND] }); if (hi) for (const e of [-0.7, 0.7]) arch(b, x + e, 21.8, -5.22, 0, 0.8, 1.6, 0x2b3236); }
    });
    clocks(b, 0, 27, 0, 5.24, 1.7, 0xf0ecdf);
    b.solid('Eastney clock tower').paint(BAND).box(0, 30.9, 0, 10, 0.9, 10).paint(EB, BRICK).box(-2.6, 31.8, 2.6, 1.6, 2.6, 1.6).box(2.6, 31.8, 2.6, 1.6, 2, 1.6).solid(null).paint(WHITE).cyl(0, 31.8, -2, 0.9, 1.4, 8).dome(0, 33.2, -2, 1, 0.9, 8, 3);
    b.dark();
  });

  // Officers' mess, later the museum: pale stone centre with arches and grand steps, brick wings. Local +x is the front.
  b.at(3912 - EAST.x, 0, 1126 - EAST.z, 159.3, () => {
    const label = 'Officers’ Mess';
    b.solid(label).light(WARM, 0.7, 6, 24, 0.35);
    for (const [z, l] of [[-29.5, 32], [28, 30]] as P2[]) {
      b.paint(EB, BRICK).box(0, 6, z, 12.4, 15, l, null).hip(0, 21.3, z, 12.4, 1.8, l, SLATE, 0.2);
      b.solid(null).paint(BAND).box(0, 20.9, z, 13.1, 0.5, l + 0.6).box(0, 11, z, 12.7, 0.4, l + 0.3).box(0, 15.8, z, 12.7, 0.3, l + 0.3);
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) for (const [y, h] of [[7.2, 2.6], [11.8, 3.4], [16.6, 2.8]] as P2[]) if (hi || i % 2 === 0) arch(b, s * 6.22, y, z - l / 2 + 2 + (i * (l - 4)) / 8, s * 90, 1.3, h, 0x2b3236, { rim: [0.25, BAND] });
      b.solid(label);
      for (const e of [-1, 1]) b.paint(YELLOW, STONE, 0.8, 0.5).box(5.8, 6, z + (e * l) / 2 - e * 0.7, 1.1, 15, 1.5, null);
      for (let i = 0; i < 3; i++) b.paint(EB, BRICK).box(-1, 21.5, z - l / 3 + (i * l) / 3, 1.4, 4, 2.4, BAND);
    }
    // Centre block.
    b.paint(0xd8c9a4, STONE, 1.4, 0.7).box(-1.6, 6, 0, 16.8, 16, 27, 0x7c7f7e).paint(EB, BRICK).box(-7.6, 22, 0, 5, 3, 24, 0x6a6d6e).box(-16.4, 6, -1, 13, 14.2, 20, 0x8a8d8a);
    b.solid(null).paint(0xe6dcc0).box(-1.6, 21.6, 0, 17.6, 0.6, 27.8);
    if (hi) for (let i = 0; i < 19; i++) b.box(6.6, 22.2, -12.6 + i * 1.4, 0.3, 1, 0.3);
    b.box(6.6, 23.2, 0, 0.6, 0.3, 27);
    b.solid(label).box(8.4, 6, 0, 3, 5.2, 25).box(8.4, 16.6, 0, 3.2, 0.7, 25.4).solid(null);
    for (let i = 0; i < 7; i++) {
      const z = -10.2 + i * 3.4;
      arch(b, 6.86, 11.4, z, 90, 2.2, 4.8, 0x32393c, { rim: [0.3, 0xe6dcc0] });
      arch(b, 6.86, 17.8, z, 90, 1.5, 2.8, 0x32393c, { rim: [0.25, 0xe6dcc0] });
      arch(b, 9.96, 6.6, z, 90, 1.8, 3.6, 0x2a3033, { rim: [0.25, 0xbfb08c] });
    }
    b.paint(0xe6dcc0);
    for (let i = 0; i < 8; i++) b.cyl(9.3, 11.2, -11.9 + i * 3.4, 0.36, 5.4, hi ? 8 : 4, 0.32, null);
    b.solid(label);
    for (let i = 0; i < (hi ? 9 : 4); i++) b.paint(i % 2 ? 0xc3b795 : 0xcfc4a4).box(9.6 + (9 - (i * 9) / (hi ? 9 : 4)) / 2, 6, 0, 9 - (i * 9) / (hi ? 9 : 4), 1 + (i * 4.2) / (hi ? 8 : 3), 6.4);
    b.solid(null);
    flagpole(b, -4, 22, 0, 8, 60, marineFlag);
    for (const z of [-3.8, 3.8]) lampPost(b, 19, 7, z, 4.2);
    b.dark();
  });

  // The Yomper: a marine of 1982 with a heavy pack and a radio aerial, on a rock.
  b.at(3807.9 - EAST.x, 0, 1290.2 - EAST.z, 340, () => {
    b.light(WARM, 0.7).solid('The Yomper').paint(0x8d8880, STONE, 0.9, 0.6);
    b.loft([[[-2, 4, 2.2], [2.1, 4, 2], [2, 4, -2.3], [-1.9, 4, -2]], [[-1.2, 6.9, 1.3], [1.2, 6.9, 1.2], [1.1, 6.9, -1.4], [-1.1, 6.9, -1.2]]]).cap([[-1.2, 1.3], [1.2, 1.2], [1.1, -1.4], [-1.1, -1.2]], 6.9).block([[-1.5, 1.6], [1.5, 1.6], [1.5, -1.7], [-1.5, -1.7]], 4, 6.9);
    b.solid(null).paint(BRONZE);
    const y = 6.9, s = 2.3;
    for (const [k, front] of [[-1, -0.32], [1, 0.34]] as P2[]) b.bar([k * 0.13 * s, y + 0.85 * s, 0], [k * 0.14 * s, y + 0.45 * s, front * 0.7 * s], 0.2 * s).bar([k * 0.14 * s, y + 0.48 * s, front * 0.7 * s], [k * 0.14 * s, y, front * s], 0.17 * s);
    b.loft([[[-0.24 * s, y + 0.82 * s, 0.12 * s], [0.24 * s, y + 0.82 * s, 0.12 * s], [0.24 * s, y + 0.82 * s, -0.12 * s], [-0.24 * s, y + 0.82 * s, -0.12 * s]], [[-0.27 * s, y + 1.42 * s, 0.05 * s], [0.27 * s, y + 1.42 * s, 0.05 * s], [0.27 * s, y + 1.42 * s, -0.24 * s], [-0.27 * s, y + 1.42 * s, -0.24 * s]]], { caps: true });
    b.box(0, y + 0.85 * s, 0.3 * s, 0.56 * s, 0.72 * s, 0.42 * s).box(0, y + 1.5 * s, 0.24 * s, 0.6 * s, 0.2 * s, 0.24 * s).ball(0, y + 1.6 * s, -0.14 * s, 0.14 * s, 8).cyl(0, y + 1.62 * s, -0.14 * s, 0.17 * s, 0.1 * s, 8, 0.1 * s);
    b.bar([-0.3 * s, y + 1.35 * s, -0.1 * s], [-0.2 * s, y + 0.95 * s, -0.4 * s], 0.13 * s).bar([0.3 * s, y + 1.35 * s, -0.1 * s], [0.22 * s, y + 1.05 * s, -0.42 * s], 0.13 * s).bar([-0.42 * s, y + 0.86 * s, -0.46 * s], [0.42 * s, y + 1.12 * s, -0.42 * s], 0.07 * s);
    b.bar([0.2 * s, y + 1.5 * s, 0.4 * s], [0.24 * s, y + 2.5 * s, 0.6 * s], 0.03 * s).block([[-0.7, 0.9], [0.7, 0.9], [0.7, -0.7], [-0.7, -0.7]], 6.9, 10.8, 'The Yomper').dark();
  });
}
/** Blue, yellow, green and red bands with the Union flag in the corner. */
const marineFlag = (u: number, v: number): number => (u < 0.5 && v > 0.5 ? unionFlag(u * 2, v * 2 - 1) : v < 0.34 ? 0x2b5c3a : v < 0.42 ? 0xc8302b : v < 0.5 ? 0xd8b53a : 0x1d2b52);

// ---------------------------------------------------------------- Fort Widley
const WID = { x: 2680, z: -6500 };
function widley(b: Kit): void {
  const { hi } = b;
  const label = 'Fort Widley', brick = 0x9a5844, turf = 0x6f8349, stone = 0xd1c4a6;
  const s = (r: P2[]) => shift(r, WID.x, WID.z);
  // Barracks: a tall brick front to the south, a grass roof at the level of the parade ground.
  b.solid(label).light(WARM, 0.55, 90, 104, 0.2).paint(brick, BRICK).prism(s([[2717.5, -6407.1], [2705.8, -6410.6], [2703.1, -6424.3], [2651.4, -6427.9], [2646.8, -6415.1], [2635.1, -6412.7], [2637.4, -6443.2], [2719, -6437.5]]), 86, 103.8, turf);
  b.solid(null);
  const row = (p: P2, q: P2, n: number, skip = -1) => {
    const [a, c] = s([p, q]) as [P2, P2];
    const yaw = (Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI + 180;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, yaw, () => {
      b.paint(stone).box(0, 103.4, 0, l + 0.4, 0.7, 0.8).box(0, 97.4, 0, l, 0.35, 0.25);
      for (let i = 0; i < n; i++) {
        const x = -l / 2 + ((i + 0.5) * l) / n;
        if (Math.abs(i - skip) < 1.2) continue;
        for (const [y, h] of [[92, 2.4], [94.8, 2], [98.6, 3]] as P2[]) if (hi || y > 94) arch(b, x, y, -0.05, 0, 1.3, h, 0x23282b, { rim: [0.28, stone] });
      }
    });
  };
  row([2651.4, -6427.9], [2703.1, -6424.3], 15, 7);
  row([2635.1, -6412.7], [2646.8, -6415.1], 3);
  row([2705.8, -6410.6], [2717.5, -6407.1], 3);
  // Gate with a round stone arch, small columns and two low towers.
  b.at(2677.2 - WID.x, 0, -6426.1 - WID.z, 176, () => {
    b.solid(label).paint(stone, STONE, 1, 0.5).box(0, 88, -1, 9, 13.4, 2.2).solid(null);
    for (const [r, hex, d] of [[3, 0xb5a685, 0], [2.5, brick, 0.05], [2, 0x15171a, 0.1]] as const) arch(b, 0, 90.4, -2.12 - d, 0, r * 2, 3.4 + r, hex);
    for (const x of [-1.9, 0, 1.9]) arch(b, x, 98, -2.12, 0, 1.1, 2.4, 0x23282b, { rim: [0.2, 0xb5a685] });
    b.paint(brick, BRICK);
    for (const k of [-1, 1]) b.solid(label).cyl(k * 5.6, 88, -1.4, 1.6, 15.2, 8).solid(null).paint(stone).cyl(k * 5.6, 103.2, -1.4, 1.85, 0.8, 8).paint(brick, BRICK);
    // Bridge over the front ditch.
    b.solid(label).paint(0x9b9384, STONE, 1, 0.5).box(0, 88, -9, 5.4, 2.6, 14).solid(null).paint(0x55595a).rail([[-2.6, 90.6, -2.4], [-2.6, 90.6, -16]], 1.2, 2, 0.05).rail([[2.6, 90.6, -2.4], [2.6, 90.6, -16]], 1.2, 2, 0.05);
    b.lamp(-3.4, 95.6, -2.6, 5, WARM).lamp(3.4, 95.6, -2.6, 5, WARM);
  });
  // Brick and flint gun galleries in the north ditch.
  b.solid(label).paint(0x8c7b6c, STONE, 0.5, 0.35);
  b.prism(s([[2586.1, -6566.5], [2567, -6575.2], [2573.9, -6587.8], [2564.9, -6592.9], [2562.6, -6600.2], [2618.2, -6600.5], [2618.2, -6580.5], [2600.9, -6580.7], [2587.7, -6572.7]]), 86, 99.4, turf);
  b.prism(s([[2787.1, -6548], [2806.1, -6555.8], [2801.1, -6569.1], [2810.4, -6572.9], [2813.6, -6579.5], [2762.6, -6588.4], [2760.1, -6566.7], [2773.7, -6566.1], [2784.8, -6556.4]]), 86, 99.6, turf);
  b.prism(s([[2682.7, -6600.9], [2696, -6600], [2697, -6614.3], [2683.7, -6615.2]]), 86, 97.4, turf);
  b.prism(s([[2618.2, -6600.5], [2682.7, -6601], [2696, -6600], [2762.6, -6588.4], [2762.4, -6586.8], [2696, -6598.4], [2682.7, -6599.4], [2618.2, -6598.9]]), 86, 99.4, 0xb0a78f);
  b.solid(null);
  for (let i = 0; i < 18; i++) {
    const x = 2622 + i * 3.4;
    if (hi) b.paint(0x191b1c).at(x - WID.x, 0, -6600.8 - WID.z, 0, () => b.quad([0.25, 91, -0.15], [-0.25, 91, -0.15], [-0.25, 93, -0.15], [0.25, 93, -0.15]));
  }
  // Riding school on the parade ground, with a long pale roof.
  b.at(2605.2 - WID.x, 0, -6486.6 - WID.z, 113.2, () => {
    b.solid(label).paint(brick, BRICK).box(0, 102.6, 0, 21.6, 5.6, 41, null).gable(0, 108.2, 0, 21.6, 2.8, 41, 0xc9a59a, 0.5, METAL).solid(null).paint(0x3b4248).box(0, 102.8, -20.6, 5, 4.2, 0.2);
  });
  // The old fire basket on the hill, lit for national days.
  b.at(2800.9 - WID.x, 107, -6465.6 - WID.z, 0, () => {
    b.paint(0x35312c).cyl(0, 0, 0, 0.22, 6.4, 6, 0.16).lathe(0, 0, [[0.2, 6.2], [0.7, 6.8], [0.85, 7.8]], 8);
    if (hi) for (const [x, z] of Kit.ring(0, 0, 0.85, 8)) b.bar([x * 0.8, 6.7, z * 0.8], [x * 1.05, 8.3, z * 1.05], 0.06);
    b.lamp(0, 7.8, 0, 9, 0xff8a30);
  });
  flagpole(b, 2692 - WID.x, 103.8, -6434 - WID.z, 10, 60, unionFlag, 3.4);
  b.dark();
}

// ---------------------------------------------------------------- Port Solent
const SOL = { x: 600, z: -5030 };
function portSolent(b: Kit): void {
  const { hi } = b;
  const label = 'Port Solent';
  const wall = [0xcfdde0, 0xe8dcc2, 0xc9d8cf, 0xe5cfc0];
  /** Shops below with an arcade on the water side, flats above, pitched slate roofs. l runs along yaw, front = side of the water. */
  const block = (x: number, z: number, yaw: number, w: number, l: number, eaves: number, ridge: number, front: number, parts: number) => b.at(x - SOL.x, 0, z - SOL.z, yaw, () => {
    for (let i = 0; i < parts; i++) {
      const dz = -l / 2 + ((i + 0.5) * l) / parts, pl = l / parts, h = i % 2 ? 0.7 : 0;
      b.solid(label).light(WARM, 0.5, 3, 12, 0.15).paint(wall[(i + parts) % 4]!, BOARDS, 1, 0.4).box(0, 2.6, dz, w, eaves + h - 2.6, pl - 0.2, null).gable(0, eaves + h, dz, w, ridge - eaves, pl - 0.2, 0x5f6468, 0.4).solid(null);
      for (const s of [-1, 1]) b.paint(wall[(i + parts) % 4]!, SASH, 2.8, 2.8).at(s * (w / 2 + 0.04), 0, dz, s * 90, () => b.quad([pl / 2 - 1, 6.8, 0], [1 - pl / 2, 6.8, 0], [1 - pl / 2, eaves - 0.3, 0], [pl / 2 - 1, eaves - 0.3, 0]));
      // Small gable towards the water above each second shop.
      if (i % 2 === 0) b.at((front * w) / 4, 0, dz, front * 90, () => b.paint(0xf3efe4).box(0, eaves - 2.6, 0, 5, 3.4, w / 2 + 1, null).gable(0, eaves + 0.8, 0, 5, 2.4, w / 2 + 1, 0x5f6468, 0.3).paint(0x33434c, GLASS, 1, 1.2).quad([1.6, eaves - 2, -w / 4 - 0.55], [-1.6, eaves - 2, -w / 4 - 0.55], [-1.6, eaves + 0.6, -w / 4 - 0.55], [1.6, eaves + 0.6, -w / 4 - 0.55]));
    }
    b.light(WARM, 1.3).paint(0x35474f, GLASS, 1.8, 3).at(front * (w / 2 + 0.06), 0, 0, front * 90, () => b.quad([l / 2 - 0.6, 3.4, 0], [0.6 - l / 2, 3.4, 0], [0.6 - l / 2, 6.2, 0], [l / 2 - 0.6, 6.2, 0]));
    b.dark().solid(label).paint(0x6d7f86, METAL, 1).box(front * (w / 2 + 2), 6.3, 0, 4, 0.25, l).solid(null).paint(WHITE);
    const n = Math.round(l / 5);
    for (let i = 0; i <= n; i++) { if (hi) b.cyl(front * (w / 2 + 3.8), 3, -l / 2 + (i * l) / n, 0.12, 3.3, 6); if (i % 2 === 0) b.lamp(front * (w / 2 + 3), 5.6, -l / 2 + (i * l) / n, 5, WARM); }
  });
  block(624, -4984, 115.5, 13.5, 72, 10, 14, -1, 6);
  block(686, -5000, 25.2, 14, 66, 10.4, 15.4, -1, 5);
  block(725, -5031, 114, 12, 38, 9.4, 12.4, -1, 3);
  b.solid(label).light(WARM, 0.5, 3, 12, 0.15).paint(0xe8dcc2, SASH, 3, 3).box(575 - SOL.x, 2.6, -4993 - SOL.z, 20, 7.6, 19, null).hip(575 - SOL.x, 10.2, -4993 - SOL.z, 20, 4, 19, 0x5f6468, 0.5);
  // Round corner building with a pointed roof and a lantern.
  const [cx, cz] = [692.4 - SOL.x, -5056 - SOL.z];
  b.paint(0xcfdde0, SASH, 2.8, 3.2).cyl(cx, 2.6, cz, 8.2, 8.4, 8, 8.2, null).paint(0x5f6468, TILES).cyl(cx, 11, cz, 9, 4, 8, 1.2).solid(null).paint(WHITE).cyl(cx, 15, cz, 1.1, 1.6, 8).paint(0x4f8f86).cyl(cx, 16.6, cz, 1.5, 1.8, 8, 0.03);
  b.lamp(cx, 15.8, cz, 7, WARM).dark();
  // Promenade along the basin.
  b.solid(label).paint(0xa89c88, BRICK).prism(shift([[566, -5014], [660, -4968], [672, -4972], [700, -5030], [686, -5042], [660, -4992], [592, -5024]], SOL.x, SOL.z), 1.5, 3.4, 0xb5a994).solid(null);
  // Blue travelling hoist that lifts yachts, over its dock.
  b.at(424 - SOL.x, 2.8, -5088 - SOL.z, 28, () => {
    b.paint(0x2d5aa0);
    for (const x of [-4, 4]) { for (const z of [-5, 5]) b.box(x, 0.9, z, 0.7, 8.6, 0.7); b.box(x, 1, 0, 0.7, 0.6, 11).box(x, 9.2, 0, 0.8, 0.8, 11.4); }
    b.box(0, 9.2, 5, 8, 0.9, 0.8).paint(DARK);
    for (const x of [-4, 4]) for (const z of [-5, 5]) b.at(x, 0.75, z, 90, () => b.cyl(0, -0.35, 0, 0.75, 0.7, 10), 0, 90);
    if (hi) for (const z of [-2.4, 2.4]) b.paint(0xd8c24a).tube([[-3.7, 9.2, z], [-2, 2.2, z], [0, 1.4, z], [2, 2.2, z], [3.7, 9.2, z]], 0.09, 4);
    b.block([[-4.6, 5.8], [4.6, 5.8], [4.6, 4.2], [-4.6, 4.2]], 9, 10.2, label).block([[-4.5, 5.6], [-3.5, 5.6], [-3.5, -5.6], [-4.5, -5.6]], 9, 10, label).block([[3.5, 5.6], [4.5, 5.6], [4.5, -5.6], [3.5, -5.6]], 9, 10, label);
  });
}
/** Pontoons in the basin: south end and north end of each, from laser data. */
const PONTOONS: [number, number, number, number][] = [
  [406.5, -5126, 444, -5196], [442, -5117, 481.7, -5183], [479.5, -5080, 523.7, -5161], [521, -5075, 561, -5139], [559, -5056, 596.6, -5121], [589, -5046, 625, -5108], [628, -5032, 658, -5097],
];
const POND = { x: 545, z: -5110 };
function solentBoats(b: Kit): void {
  const hulls = [WHITE, WHITE, 0x22375c, WHITE, 0xe8e0cc, WHITE, 0x7a2e2e];
  let k = 0;
  for (const [x0, z0, x1, z1] of PONTOONS) {
    const l = Math.hypot(x1 - x0, z1 - z0);
    b.at((x0 + x1) / 2 - POND.x, 0, (z0 + z1) / 2 - POND.z, (Math.atan2(x1 - x0, z0 - z1) * 180) / Math.PI, () => {
      b.solid('Pontoon').paint(0x9a8f7c, BOARDS, 1, 0.3).box(0, -0.3, 0, 2.2, 0.8, l).solid(null);
      const n = Math.floor(l / 9);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        k++;
        if ((k * 7) % 11 === 0) continue;
        const size = 8.5 + ((k * 5) % 7) * 0.7;
        const z = -l / 2 + 4 + (i * (l - 8)) / (n - 1);
        yacht(b, s * (1.6 + size / 2), z, s * 90 + (k % 3 ? 0 : 180), size, hulls[k % 7]!);
        if (b.hi) b.paint(0x9a8f7c).box(s * (1.1 + size * 0.35), -0.1, z + 2.4, size * 0.7, 0.35, 0.7);
      }
      if (b.hi) for (let i = 0; i < 3; i++) b.paint(0x4a4a48).cyl(1.3, -4, -l / 2 + 6 + i * (l / 2 - 6), 0.22, 7, 6);
      b.lamp(0, 1.4, -l / 3, 3, COOL).lamp(0, 1.4, l / 3, 3, COOL);
    });
  }
}

// ---------------------------------------------------------------- International Port
const PORT = { x: 1300, z: -1785 };
function port(b: Kit): void {
  const label = 'International Port';
  // Terminal of 2011: glass front, one long roof plane that rises to the south, wind scoops on top. +x is south-south-west.
  b.at(1320.5 - PORT.x, 0, -1780.5 - PORT.z, 102.9, () => {
    const [w, l] = [34, 87];
    b.solid(label).light(COOL, 0.5, 4, 18, 0.3).paint(0xe7e9e8, METAL, 1.6).box(0, 4, 0, w - 1.6, 12.4, l - 1.6, null).solid(null);
    b.light(WARM, 1).paint(0x4d6c7c, GLASS, 2, 3.6);
    for (const s of [-1, 1]) b.at(s * (w / 2 - 0.7), 0, 0, s * 90, () => b.quad([l / 2 - 5, 5, 0], [5 - l / 2, 5, 0], [5 - l / 2, 15.6, 0], [l / 2 - 5, 15.6, 0]));
    b.at(0, 0, l / 2 - 0.7, 180, () => b.quad([w / 2 - 2, 5, 0], [2 - w / 2, 5, 0], [2 - w / 2, 15.8, 0], [w / 2 - 2, 15.8, 0]));
    // Gold panels between the glass, the colour that people remember.
    b.light(WARM, 0.5, 4, 18, 0.3);
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) b.paint(i % 2 ? 0xc79a3f : 0xd9b765).box(s * (w / 2 - 0.65), 4.6, -34 + i * 11.3, 0.3, 11.4, 2.6);
    const edge = (x: number, y: number): P3[] => [[x, y - 0.9, l / 2], [x, y, l / 2], [x, y, -l / 2], [x, y - 0.9, -l / 2]];
    b.dark().paint(0xc3c9cb, METAL, 1.8).loft([edge(-w / 2, 17), edge(w / 2, 19)], { caps: true });
    b.block([[-w / 2, l / 2], [0, l / 2], [0, -l / 2], [-w / 2, -l / 2]], 16, 17.5, label).block([[0, l / 2], [w / 2, l / 2], [w / 2, -l / 2], [0, -l / 2]], 17, 18.6, label);
    b.paint(0x223247);
    for (let i = 0; i < 9; i++) b.quad([-10, 17.55, -34 + i * 7 + 5], [-1, 18.1, -34 + i * 7 + 5], [-1, 18.1, -34 + i * 7], [-10, 17.55, -34 + i * 7]);
    b.solid(label);
    for (let i = 0; i < 5; i++) b.paint(WHITE).box(6, 18, -30 + i * 15, 2.4, 3.2, 2.4).paint(0x8f999d).gable(6, 21.2, -30 + i * 15, 3, 0.9, 3, 0x8f999d, 0, PLAIN);
    b.solid(null);
    for (let i = 0; i < 9; i++) lampPost(b, w / 2 + 14, 4.5, -40 + i * 10, 8, COOL);
  });
  b.solid(label).light(COOL, 0.5, 4, 11, 0.4).paint(0x55727f, GLASS, 2, 5).prism(shift([[1281, -1808], [1274, -1772], [1250, -1785], [1270, -1815]], PORT.x, PORT.z), 3.5, 9.8, null).paint(0xd9dcda).prism(shift([[1282, -1810], [1275, -1770], [1247.6, -1785], [1269.6, -1817.6]], PORT.x, PORT.z), 9.8, 10.6).dark();
  // Cruise terminal of 2023: timber, glass and a roof of solar panels.
  b.at(1217.8 - PORT.x, 0, -1796.4 - PORT.z, 90, () => {
    b.light(WARM, 0.8, 3, 12, 0.4).paint(0xa8825a, BOARDS, 1, 0.35).box(0, 2.6, 0, 24.4, 9, 45.6, null).paint(0x4d6c7c, GLASS, 2.4, 3.6);
    b.solid(null).light(WARM, 1);
    for (const s of [-1, 1]) b.at(s * 12.26, 0, 0, s * 90, () => b.quad([17, 3.4, 0], [-17, 3.4, 0], [-17, 10, 0], [17, 10, 0]));
    b.dark().solid(label).paint(0xe4e7e6).box(0, 11.6, 0, 27, 0.8, 49).solid(null).paint(0x1d2c44);
    for (let i = 0; i < 6; i++) for (const x of [-6, 6]) b.box(x, 12.4, -20 + i * 8, 10.6, 0.25, 6.6);
  });
  // Ramps to the ships with their lift towers.
  for (const [x, z, yaw] of [[963, -1915, 217], [1000, -1692, 253]] as const) b.at(x - PORT.x, 0, z - PORT.z, yaw, () => {
    b.solid('Ramp').paint(0x7c8488, METAL, 1.4).box(0, 3.4, 3, 9, 0.8, 26).solid(null).paint(0xdfe2e0);
    for (const s of [-1, 1]) b.box(s * 6, -4, -9, 1.6, 19, 1.6).box(s * 4.6, 4.2, 3, 0.2, 1.1, 26);
    b.box(0, 14, -9, 13.6, 1.4, 1.6).lamp(-6, 15.6, -9, 8, COOL).lamp(6, 15.6, -9, 8, COOL);
  });
}

/** A large white ferry at the berth, without the colours of any company. Heights from the water line, bow along -z. */
const BERTH = { x: 908, z: -1857 };
function ferry(b: Kit): void {
  const { hi } = b;
  const label = 'Ferry';
  b.at(0, 0, 0, 217, () => {
    const s = shape({ length: 142, beam: 23, keel: -5, rail: 11, water: 0, sheer: [0, 1.6], rake: [11, 1], bow: 0.34, stern: 0.12, transom: 0.96, lean: 1.02 });
    b.light(COOL, 0.3);
    hull(b, s, [[0, 0.36, 0x7d2f2b], [0.36, 0.62, 0x1f3a63], [0.62, 0.66, 0xd3b04a], [0.66, 1, 0xf3f3ee]], { deck: 0x4f6f62, deckAt: 0.96 });
    hullSolids(b, s, label, 0.96);
    b.paint(0x1b2024);
    for (const side of [1, -1]) for (let i = 0; i < (hi ? 26 : 0); i++) patch(b, s, side, 0.16 + i * 0.025, 0.17 + i * 0.025, 0.76, 0.84);
    // Decks with rows of windows.
    const decks: [number, number, number, number][] = [[10.6, -48, 62, 21.4], [13.6, -47, 60, 21], [16.6, -44, 54, 20], [19.6, -40, 34, 19]];
    for (const [y, z0, z1, w] of decks) {
      b.solid(label).light(WARM, 0.7).paint(0xf3f3ee, RIBBON, 2.6, 3).box(0, y, (z0 + z1) / 2, w, 3, z1 - z0, 0xb9c0bd).solid(null).light(COOL, 0.3);
      b.paint(0xf7f7f3).box(0, y + 2.75, (z0 + z1) / 2, w + 0.7, 0.25, z1 - z0 + 0.7, null);
    }
    // Bridge with wings, mast, funnel, boats.
    b.solid(label).paint(0xf3f3ee).box(0, 22.6, -36, 20, 3, 8).solid(null).paint(0x182026).box(0, 23.8, -36, 20.1, 1.2, 8.1, null).paint(0xf3f3ee).box(0, 23.4, -38, 26, 1.7, 3.4);
    b.paint(0xe6e9e6).cyl(0, 25.6, -33, 0.9, 7, 6, 0.35).box(0, 29, -33, 6, 0.3, 0.4).box(0, 31, -33, 4, 0.3, 0.4).ball(0, 33.2, -33, 0.8, 8);
    b.solid(label).paint(0x1f3a63).loft([[[-4.4, 19.6, 32], [4.4, 19.6, 32], [4.4, 19.6, 20], [-4.4, 19.6, 20]], [[-3.4, 31, 33.4], [3.4, 31, 33.4], [3.4, 31, 24], [-3.4, 31, 24]]]).cap([[-3.4, 33.4], [3.4, 33.4], [3.4, 24], [-3.4, 24]], 31).block([[-4, 33], [4, 33], [4, 21], [-4, 21]], 19.6, 31).solid(null);
    b.paint(0xf3f3ee).loft([[[-4.1, 25, 32.9], [4.1, 25, 32.9], [4.1, 25, 21.7], [-4.1, 25, 21.7]], [[-3.85, 27.4, 33.2], [3.85, 27.4, 33.2], [3.85, 27.4, 22.6], [-3.85, 27.4, 22.6]]]).paint(DARK);
    for (const [x, z] of [[-1.4, 27], [1.4, 27], [-1.4, 30], [1.4, 30]] as P2[]) b.cyl(x, 31, z, 0.7, 1.6, 8);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) b.at(side * 10.9, 17.4, -28 + i * 11, 0, () => {
      b.paint(0xe2622a).loft([[[0.05, 0.2, 4], [-0.05, 0.2, 4], [-0.05, 0, 4], [0.05, 0, 4]], [[1.3, 0.6, 2.6], [-1.3, 0.6, 2.6], [-0.8, -0.8, 2.6], [0.8, -0.8, 2.6]], [[1.3, 0.6, -2.6], [-1.3, 0.6, -2.6], [-0.8, -0.8, -2.6], [0.8, -0.8, -2.6]], [[0.05, 0.2, -4], [-0.05, 0.2, -4], [-0.05, 0, -4], [0.05, 0, -4]]]).paint(0xf6f6f2).box(0, 0.5, 0, 2.2, 0.9, 5);
    });
    // Stern door and rails.
    b.paint(0x3a4650).box(0, 1.6, 71, 14, 7, 0.4);
    b.paint(0xe6e9e6).rail([[-10, 22.6, -30], [-9.6, 22.6, 34], [9.6, 22.6, 34], [10, 22.6, -30]], 1.1, 3, 0.05);
    for (let i = 0; i < 9; i++) for (const side of [-1, 1]) b.lamp(side * 10.8, 15.8, -42 + i * 11.5, 5, WARM);
    b.lamp(0, 33.8, -33, 7, 0xffffff).lamp(0, 32, 28.6, 9, WARM).dark();
  });
}

export const models: Model[] = [
  { id: 'spitbank-fort', x: 640, z: 2840, size: 30, build: spitbank },
  { id: 'horse-sand-fort', x: 2537.6, z: 5087.2, size: 40, build: horseSand },
  { id: 'no-mans-fort', x: 974.8, z: 6293.4, size: 40, build: noMans },
  { id: 'eastney-barracks', ...EAST, size: 230, build: eastney },
  { id: 'fort-widley', ...WID, size: 140, build: widley },
  { id: 'port-solent', ...SOL, size: 130, build: portSolent },
  { id: 'port-solent-marina', ...POND, size: 150, floats: true, build: solentBoats },
  { id: 'international-port', ...PORT, size: 120, build: port },
  { id: 'port-ferry', ...BERTH, size: 90, floats: true, build: ferry },
];
