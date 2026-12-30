/** Old Portsmouth: the Anglican cathedral, the towers and walls at the harbour mouth, the garrison church, the promenade lanterns. */
import { BOARDS, BRICK, Kit, LANCET, METAL, SASH, STONE, mix, type Model, type P2, type P3 } from '../kit';
import { along, arch, battlements, columns, COPPER, figure, flagpole, GOLD, jetty, leanTo, shift, unionFlag, WARM, WHITE } from '../parts';

const PALE = 0xcbc2ad, RUBBLE = 0xb1a792, CLAY = 0x8a5a48;

// ---------------------------------------------------------------- Cathedral of St Thomas
function stThomas(b: Kit): void {
  const { hi } = b;
  const label = 'Portsmouth Cathedral';
  // Local -z points east, to the altar.
  b.at(0, 0, 0, 71.7, () => {
    b.solid(label).light(WARM, 0.75, 4, 20, 0.3);
    /** One body of the church: walls, then a pitched roof. */
    const body = (x: number, z: number, w: number, l: number, eaves: number, ridge: number, hex: number, turn = 0) => b.at(x, 0, z, turn, () => {
      b.paint(hex, STONE, 1.1, 0.7).box(0, 3, 0, w, eaves - 3, l, null).gable(0, eaves, 0, w, ridge - eaves, l, CLAY, 0.25);
      b.paint(hex, LANCET, 3.2, (eaves - 5) * 0.95);
      for (const s of [-1, 1]) b.at(s * (w / 2 + 0.03), 0, 0, s * 90, () => b.quad([l / 2 - 0.6, 5, 0], [0.6 - l / 2, 5, 0], [0.6 - l / 2, eaves - 0.6, 0], [l / 2 - 0.6, eaves - 0.6, 0]));
    });
    // Nave of 1991 with its walk-ways, two short west towers and a bronze door.
    body(0, 16.6, 14, 25, 13, 18.4, PALE);
    b.paint(PALE, STONE, 1.1, 0.7);
    leanTo(b, 11.2, 7, 3, 8.4, 11.4, 4.6, 29, CLAY);
    leanTo(b, -11.2, -7, 3, 8.4, 11.4, 4.6, 29, CLAY);
    for (const s of [-1, 1]) {
      b.paint(PALE, STONE, 1.1, 0.7).box(s * 4.7, 3, 29.6, 3.4, 16.4, 3.4).hip(s * 4.7, 19.4, 29.6, 3.4, 2.2, 3.4, COPPER, 0.3, METAL);
      for (const y of [7.6, 13.6]) arch(b, s * 4.7, y, 31.32, 180, 0.8, 3, 0x2a3036);
      if (hi) for (let i = 0; i < 6; i++) arch(b, s * 11.22, 4.6, 8 + i * 3.8, s * 90, 0.9, 2.6, 0x2a3036, { rim: [0.25, 0xddd5c2] });
    }
    arch(b, 0, 3.2, 29.14, 180, 3.8, 6.2, 0x33463f, { rim: [0.7, 0xddd5c2] });
    b.paint(0x2a3036).at(0, 14, 29.16, 0, () => b.lathe(0, 0, [[0.01, 0], [1.3, 0.05]], 16), 90);

    // Central tower with the white timber lantern of 1703 and the golden ship.
    b.paint(PALE, STONE, 1.1, 0.7).light(WARM, 0.9, 14, 40, 0.5).box(0, 3, 0, 9.4, 21.6, 9.4).paint(0xddd5c2).box(0, 16.6, 0, 9.8, 0.45, 9.8).box(0, 24.6, 0, 10, 0.6, 10);
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => {
      for (const x of [-1.7, 1.7]) arch(b, x, 18.2, -4.72, 0, 1.6, 4.2, 0x33393d, { rim: [0.3, 0xddd5c2] });
    });
    b.paint(0xddd5c2);
    if (hi) for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => { for (let k = 0; k < 11; k++) b.box(-4.4 + k * 0.88, 25.2, -4.7, 0.24, 1, 0.24); b.box(0, 26.2, -4.7, 9.9, 0.25, 0.5); for (const x of [-4.7]) b.box(x, 25.2, -4.7, 0.7, 1.9, 0.7); });
    b.paint(WHITE).light(WARM, 1.1).cyl(0, 25.2, 0, 3.5, 2.6, 8, 3.3);
    b.paint(0x4a5257, BOARDS, 1, 0.3).cyl(0, 27.8, 0, 2.6, 3.8, 8, 2.6);
    b.paint(WHITE);
    columns(b, 0, 27.8, 0, 3, 8, 3.8, 0.36);
    b.cyl(0, 31.6, 0, 3.5, 0.6, 8).paint(COPPER).dome(0, 32.2, 0, 3.05, 2.7, hi ? 16 : 8, 5);
    b.paint(WHITE).cyl(0, 34.7, 0, 0.95, 1.9, 8).paint(COPPER).dome(0, 36.6, 0, 1.15, 0.9, 8, 3).solid(null);
    // Weather vane: a small ship under full sail.
    b.paint(GOLD).cyl(0, 37.4, 0, 0.07, 1.7, 5).ball(0, 38, 0, 0.26, 6);
    b.loft([[[0.1, 39.4, 0.9], [-0.1, 39.4, 0.9], [-0.04, 38.9, 0.7], [0.04, 38.9, 0.7]], [[0.16, 39.2, 0], [-0.16, 39.2, 0], [-0.05, 38.8, 0], [0.05, 38.8, 0]], [[0.04, 39.4, -1], [-0.04, 39.4, -1], [-0.02, 39, -0.7], [0.02, 39, -0.7]]] as P3[][], { caps: true });
    for (const z of [-0.45, 0.1, 0.6]) b.box(0, 39.4, z, 0.05, 1.1, 0.42);
    b.lamp(0, 29.6, 0, 9, WARM).lamp(0, 35.6, 0, 5, WARM);
    b.block([[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], 36, 37.8, label);

    // Transepts, classical quire of the 1690s, medieval crossing and chancel.
    b.solid(label).light(WARM, 0.75, 4, 20, 0.3);
    body(-10.9, 0, 9, 12.6, 14, 17.6, PALE, 90);
    body(10.9, 0, 9, 12.6, 14, 17.6, PALE, 90);
    body(0, -12.6, 9.4, 17, 13, 17.4, PALE);
    b.paint(PALE, STONE, 1.1, 0.7);
    leanTo(b, 9, 4.7, 3, 9.4, 12.2, -17.5, -4.6, 0x7f8584, METAL);
    leanTo(b, -9, -4.7, 3, 9.4, 12.2, -17.5, -4.6, 0x7f8584, METAL);
    for (const s of [-1, 1]) for (const z of [-7.6, -11, -14.4]) arch(b, s * 9.02, 4.8, z, s * 90, 1.6, 3.7, 0x2d3439, { rim: [0.28, 0xddd5c2] });
    body(0, -21.4, 9, 25, 13, 16.8, RUBBLE, 90);
    body(0, -31.4, 8.4, 16, 13, 18, RUBBLE);
    b.paint(RUBBLE, STONE, 0.8, 0.5);
    leanTo(b, 8.6, 4.2, 3, 7, 10.4, -37.5, -25.8, CLAY);
    leanTo(b, -8.6, -4.2, 3, 7, 10.4, -37.5, -25.8, CLAY);
    b.solid(null);
    // East wall: three lancets under a round window, buttresses, cross.
    for (const [x, h] of [[-1.9, 4.6], [0, 6.2], [1.9, 4.6]] as P2[]) arch(b, x, 7.6, -39.42, 0, 0.95, h, 0x2d3439, { pointed: true, rim: [0.2, PALE] });
    for (const s of [-1, 1]) {
      b.paint(PALE, STONE, 1, 0.6).box(s * 4.3, 3, -39.8, 1.2, 9, 1.4);
      for (const x of [5.6, 7]) arch(b, s * x, 5, -37.52, 0, 0.8, 2.6, 0x2d3439, { pointed: true });
      for (const e of [-1, 1]) arch(b, s * 12.52, 6.4, -21.4 + e * 1.6, s * 90, 1, 4.6, 0x2d3439, { pointed: true, rim: [0.2, PALE] });
      for (const e of [-1, 0, 1]) arch(b, s * 17.22, 6.4, e * 2.2, s * 90, 1, 5, 0x2d3439, { rim: [0.2, 0xddd5c2] });
    }
    b.paint(PALE).box(0, 18.2, -39.3, 0.18, 1.4, 0.18).box(0, 18.9, -39.3, 0.8, 0.18, 0.18);
    b.dark();
  });
}

// ---------------------------------------------------------------- Lanterns of the Millennium Promenade
/** Curved column with a bell-shaped lantern. The blue point makes the "blue necklace" at night. */
function lantern(b: Kit, x: number, y: number, z: number, yaw: number): void {
  b.at(x, y, z, yaw, () => {
    if (b.hi) {
      b.paint(0x2f3a42).tube([[0, 0, 0], [0, 2.4, 0], [0, 3.4, 0.2], [0, 4.4, 0.62], [0, 5.4, 0.62], [0, 6.2, 0.15], [0, 6.5, -0.6], [0, 6.2, -1.1]], (t) => mix(0.11, 0.06, t), 6);
      b.bar([0, 1, 0], [0, 6.9, 0], 0.07).cyl(0, 5.75, -1.1, 0.34, 0.42, 8, 0.1).paint(0xeef4ff).light(0x9fc0ff, 2).cyl(0, 5.3, -1.1, 0.26, 0.45, 8, 0.32).dark();
    }
    b.lamp(0, 5.5, -1.1, 6, 0x4d78ff);
  });
}

const yawOf = (p: P2, q: P2) => (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI;

// ---------------------------------------------------------------- Round Tower, Point Battery and Hot Walls
const ROUND = { x: -40, z: 650 };
const SEA_STONE = 0xc1b8a4;
function hotWalls(b: Kit): void {
  const { hi } = b;
  const s = (r: P2[]) => shift(r, ROUND.x, ROUND.z);
  const [tx, tz] = [-89.8 - ROUND.x, 627.6 - ROUND.z];
  const label = 'Round Tower';
  b.light(WARM, 0.7, 2, 14, 0.2).paint(SEA_STONE, STONE, 1.3, 0.55);
  const n = hi ? 28 : 14;
  b.lathe(tx, tz, [[10.2, -1], [9.7, 5], [9.5, 9.4]], n).paint(0xd8cfbb).lathe(tx, tz, [[9.75, 9.4], [9.75, 9.75]], n).paint(SEA_STONE, STONE, 1.3, 0.55).lathe(tx, tz, [[9.5, 9.75], [9.35, 13.8]], n);
  b.paint(0xb4ab98).lathe(tx, tz, [[9.35, 13.8], [8.2, 13.85]], n).lathe(tx, tz, [[8.2, 13.85], [8.19, 12.8]], n).cap(Kit.ring(tx, tz, 8.3, n), 12.8);
  b.block(Kit.ring(tx, tz, 8.2, 10), -1, 12.8, label);
  for (let i = 0; i < 10; i++) b.block(Kit.ring(tx, tz, 9.4, 1, 9.4, i * 36, i * 36 + 36).concat(Kit.ring(tx, tz, 8.2, 1, 8.2, i * 36, i * 36 + 36).reverse()), 12, 13.9, label);
  // Gun openings in two rows, low hut and flag on the roof.
  for (let i = 0; i < 7; i++) {
    const a = 170 + i * 30;
    const [px, pz] = [Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)];
    arch(b, tx + px * 9.46, 11, tz + pz * 9.46, a, 1.5, 1.3, 0x1c1d1e);
    if (i % 2 === 0) arch(b, tx + px * 9.72, 4.6, tz + pz * 9.72, a, 1.2, 1.2, 0x1c1d1e);
  }
  b.solid(label).paint(0xb4ab98, STONE).cyl(tx + 1.5, 12.8, tz + 1, 2.4, 1.6, hi ? 14 : 7).solid(null);
  flagpole(b, tx - 2.5, 12.8, tz - 2, 8, 60, unionFlag);

  // Point Battery: a thick stone block with two rows of openings to the sea.
  b.solid('Point Battery').paint(SEA_STONE, STONE, 1.4, 0.6).prism(s([[-81, 646], [-77.4, 651.8], [-57, 640.6], [-61, 633.2]]), 0, 12.2, 0xaaa28f).prism(s([[-85.4, 636.4], [-81, 646], [-77, 643.4], [-81, 634]]), 1, 9, 0xaaa28f);
  b.paint(SEA_STONE, STONE, 1.4, 0.6);
  b.solid(null);
  battlements(b, s([[-77.2, 651.2], [-57.6, 640.4]]), 12.2, 0.9, 5, 1.4);
  const sea = yawOf([-77.4, 651.8], [-57, 640.6]) + 90;
  for (let i = 0; i < 4; i++) for (const y of [4.6, 8.8]) {
    const [px, pz] = s([[mix(-77.4, -57, (i + 0.5) / 4), mix(651.8, 640.6, (i + 0.5) / 4)]])[0]!;
    arch(b, px, y, pz, sea, 1.7, 1.5, 0x1c1d1e, { rim: [0.3, 0xd4cbb7] });
  }

  // Hot Walls: sea wall with a walk on top. On the town side, brick arches with studios.
  const studios = 'Hot Walls';
  const [a, c, d, e] = s([[-59, 642], [24.8, 701], [30.5, 697], [-57, 635.6]]) as [P2, P2, P2, P2];
  b.solid(studios).paint(SEA_STONE, STONE, 1.4, 0.6).prism([a, c, d, e], 1, 8.9, 0xa8a294);
  const yaw = yawOf(a, c);
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, yaw, () => {
    // Local +x is the sea side, -z runs to the Square Tower.
    b.paint(SEA_STONE, STONE, 1.4, 0.6).box(-0.7, 8.9, 0, 1.4, 1.1, L, 0xcfc6b2).solid(null);
    b.at(-6.95, 0, 0, 0, () => {
      b.paint(0x8c4a37, BRICK).quad([0, 2.8, -L / 2 + 4], [0, 2.8, L / 2 - 4], [0, 9.9, L / 2 - 4], [0, 9.9, -L / 2 + 4]).box(0.5, 8.9, 0, 0.9, 0.9, L - 8);
      const n = 13;
      for (let i = 0; i < n; i++) {
        const z = -L / 2 + 7.5 + (i * (L - 15)) / (n - 1);
        b.light(WARM, 1.1);
        arch(b, 0, 2.9, z, -90, 4.6, 4.1, 0x37474e, { rim: [0.45, 0xb26a50] });
        b.light(WARM, 0.7, 2, 14, 0.2);
        if (hi) b.paint(0xe6e4dc).bar([-0.15, 2.9, z], [-0.15, 6.9, z], 0.14).bar([-0.15, 5.4, z - 2.2], [-0.15, 5.4, z + 2.2], 0.14);
        // Brick merlons with stone caps.
        b.paint(0x8c4a37, BRICK).box(0.5, 9.8, z, 0.9, 1, 3.8).paint(0xd8d0bf).box(0.5, 10.8, z, 1.1, 0.18, 4);
        b.lamp(-1.2, 5.9, z, 4, WARM);
      }
      b.paint(0x6a7277, METAL).box(-1.3, 7.3, 0, 2.6, 0.16, L - 9);
      if (hi) for (let i = 0; i < n + 1; i++) b.paint(0x7a8387).bar([-2.4, 2.8, -L / 2 + 5 + (i * (L - 10)) / n], [-2.4, 7.3, -L / 2 + 5 + (i * (L - 10)) / n], 0.14);
    });
    // Curved benches and the lanterns of the promenade.
    for (let i = 0; i < 7; i++) lantern(b, -4.6, 8.9, -L / 2 + 8 + i * 14, 90);
    if (hi) for (let i = 0; i < 9; i++) b.paint(0x9a7a56, BOARDS, 1, 0.2).box(-2, 9.35, -L / 2 + 10 + i * 10, 0.7, 0.12, 2.6).paint(0x7a8387).box(-2, 8.9, -L / 2 + 10 + i * 10, 0.4, 0.45, 0.3);
  });
  // Lower walk to the Square Tower.
  const [f, g, h, k] = s([[24.8, 701], [31, 697], [66.4, 748], [61.6, 751.4]]) as [P2, P2, P2, P2];
  b.solid(studios).paint(SEA_STONE, STONE, 1.4, 0.6).prism([f, k, h, g], 0.5, 6.2, 0xa8a294).solid(null);
  b.paint(0x59656c).rail([[f[0] + 0.7, 6.2, f[1] + 0.3], [k[0] + 0.7, 6.2, k[1] - 0.6]], 1.2, 1.8, 0.05);
  for (const [lx, lz] of along([[mix(f[0], g[0], 0.6), mix(f[1], g[1], 0.6) + 8], [mix(k[0], h[0], 0.6), mix(k[1], h[1], 0.6) - 6]], 14)) lantern(b, lx, 6.2, lz, yawOf(f, k) + 90);
  // Old timber pier below the Square Tower.
  jetty(b, s([[62, 768.2], [64.2, 765.4], [47, 774.2], [46, 771.5], [38.5, 776], [42, 782], [49, 778]]), 4.2, 0x6f6350, s([[60, 767], [55, 769.5], [50, 772], [45, 775], [41, 776], [43, 780], [47, 777.5]]));
  b.dark();
}

// ---------------------------------------------------------------- Square Tower
function squareTower(b: Kit): void {
  const { hi } = b;
  const label = 'Square Tower';
  b.at(0, 0, 0, 146.5, () => {
    // Local -z points south-east, +x to the south-west and the sea.
    b.light(WARM, 0.8, 3, 14, 0.25).solid(label).paint(0xb5b1a6, STONE, 1.5, 0.6).box(0, 1.5, 0, 20, 10.7, 21.4, 0x9c988c);
    for (const [x, z, w, d, h] of [[9.4, 0, 1.2, 21.4, 2], [0, -10.1, 20, 1.2, 2], [-9.4, 2, 1.2, 17.4, 0.8], [0, 10.1, 20, 1.2, 0.8]] as const) b.box(x, 12.2, z, w, h, d);
    b.solid(null);
    // High Street side: door, windows, the round window and the niche with the gilded king.
    arch(b, -10.02, 9.3, -4, -90, 1.5, 1.5, 0x2c3134);
    arch(b, -10.02, 6.2, -4, -90, 1.4, 2.2, 0x55524a, { rim: [0.35, 0xd8d3c4] });
    if (hi) b.paint(GOLD).light(WARM, 1.4).lathe(-10.3, -4, [[0.42, 6.5], [0.5, 7], [0.18, 7.35], [0.25, 7.6], [0.02, 7.95]], 8).light(WARM, 0.8, 3, 14, 0.25);
    arch(b, 0, 2.8, 10.72, 180, 2, 3.4, 0xc9c5ba, { rim: [0.25, 0x8f8b80] });
    arch(b, 5.6, 7.2, 10.72, 180, 1.8, 2.6, 0x6c7276, { rim: [0.25, 0xd8d3c4] });
    b.paint(0xb5b1a6, SASH, 1.6, 2.4).quad([-5, 7, 10.74], [-3.4, 7, 10.74], [-3.4, 9.2, 10.74], [-5, 9.2, 10.74]);
    arch(b, -10.02, 2.8, 4, -90, 1.4, 3, 0x4b4640, { rim: [0.25, 0xd8d3c4] });
    arch(b, -10.02, 2.8, -8, -90, 1.4, 3, 0x4b4640, { rim: [0.25, 0xd8d3c4] });
    b.paint(0x59656c).rail([[-8.7, 12.2, -9], [-8.7, 12.2, 9.2], [8.6, 12.2, 9.2]], 1.1, 2);
    flagpole(b, 6.4, 12.2, -7.6, 8.5, 60, unionFlag);
    // City flag: gold star and crescent on blue.
    flagpole(b, -7, 12.2, 7, 7, 60, (u, v) => {
      const m = Math.hypot((u - 0.5) * 1.6, v - 0.4);
      return (m < 0.28 && Math.hypot((u - 0.5) * 1.6, v - 0.52) > 0.22) || Math.hypot((u - 0.5) * 1.6, v - 0.66) < 0.11 ? GOLD : 0x1c3f94;
    });
    b.dark();
  });
}

// ---------------------------------------------------------------- Royal Garrison Church and Nelson
const GARR = { x: 262, z: 793 };
function garrison(b: Kit): void {
  const { hi } = b;
  const label = 'Royal Garrison Church';
  const stone = 0x958b7b, trim = 0xc3b89f, tile = 0x7c5643, void_ = 0x25282a;
  const wall = () => b.paint(stone, STONE, 0.9, 0.5);
  b.at(0, 0, 0, 97.6, () => {
    // Local -z points east, +x south. The nave has had no roof since 1941.
    b.light(WARM, 0.6, 3, 15, 0.2).solid(label);
    const cx = 1.1, west = 21, east = -6.6;
    for (const s of [-1, 1]) {
      // Tall inner walls with arches, and low side aisles with new pale roofs.
      wall().box(cx + s * 4.8, 3, (west + east) / 2, 0.8, 8.4, west - east, trim);
      leanTo(b, cx + s * 9, cx + s * 5.2, 3, 6.6, 9.4, east, west, 0xa8adab, METAL);
      for (let i = 0; i < 5; i++) {
        const z = west - 3 - i * 5.2;
        arch(b, cx + s * 4.35, 3.2, z, s * -90, 3.4, 5.6, void_, { pointed: true, rim: [0.3, trim] });
        arch(b, cx + s * 5.22, 9.6, z, s * 90, 2, 1.5, void_, { pointed: true, rim: [0.2, trim] });
        arch(b, cx + s * 9.02, 4.4, z, s * 90, 0.9, 2, void_, { pointed: true, rim: [0.25, trim] });
        if (hi) wall().box(cx + s * 9.3, 3, z + 2.6, 0.9, 3.2, 0.7);
      }
    }
    // Floor inside the ruin.
    b.solid(null).paint(0xa39d90, STONE, 1, 1).quad([cx - 4.4, 3.35, west], [cx + 4.4, 3.35, west], [cx + 4.4, 3.35, east], [cx - 4.4, 3.35, east]);
    // West front: steep gable, five lancets under a pointed arch, door in its own small gable.
    b.solid(label);
    wall().box(cx, 3, west + 0.3, 10.6, 8.4, 1, null).gable(cx, 11.4, west + 0.3, 10.6, 6.6, 1, trim, 0.12, 0);
    for (const s of [-1, 1]) wall().box(cx + s * 5.6, 3, west + 0.9, 1.3, 7.4, 2, trim).box(cx + s * 9, 3, west + 0.6, 1.2, 4, 1.6, trim);
    b.solid(null);
    for (const [f, yaw] of [[west + 0.82, 180], [west - 0.22, 0]] as P2[]) {
      arch(b, cx, 7.2, f, yaw, 4.8, 7.4, 0xb9c6cc, { pointed: true, rim: [0.45, trim] });
      b.at(cx, 0, f, yaw, () => {
        for (const x of [-1.4, -0.5, 0.5, 1.4]) b.paint(trim).box(x, 7.2, -0.12, 0.26, 4.6, 0.14);
        b.box(0, 11.6, -0.12, 3.8, 0.24, 0.14);
      });
      for (const x of [-0.45, 0.45]) arch(b, cx + x, 15.2, f, yaw, 0.45, 1.1, 0xb9c6cc);
    }
    wall().box(cx, 3, west + 1.6, 4, 3, 2, null).gable(cx, 6, west + 1.6, 4, 2.6, 2, trim, 0.2, 0);
    arch(b, cx, 3.1, west + 2.62, 180, 1.8, 3.2, 0x3a2c22, { pointed: true, rim: [0.45, trim] });
    // Chancel with its red-brown roof, buttresses, vestry and the small bell turret.
    b.solid(label);
    wall().box(cx + 0.6, 3, -15.4, 9.4, 8, 17.4, null).gable(cx + 0.6, 11, -15.4, 9.4, 6.4, 17.4, tile, 0.1);
    wall().box(cx - 7.6, 3, -17.4, 7, 5, 10, null).gable(cx - 7.6, 8, -17.4, 7, 3.4, 10, tile, 0.2);
    for (const s of [-1, 1]) wall().at(cx + 0.6, 0, -6.6, 0, () => b.box(s * 2.3, 11, 0, 4.6, 3, 0.9, null));
    wall().gable(cx + 0.6, 11, -6.6, 9.6, 7.1, 0.9, trim, 0.1, 0);
    b.paint(stone, STONE, 0.9, 0.5).cyl(cx + 5, 3, -7, 1.1, 12, 6).paint(trim).cyl(cx + 5, 15, -7, 1.2, 2.6, 6, 1.15).paint(0x7b7468).cyl(cx + 5, 17.6, -7, 1.35, 5.2, 6, 0.06).solid(null);
    if (hi) for (let i = 0; i < 6; i++) b.at(cx + 5, 0, -7, i * 60 + 30, () => arch(b, 0, 15.3, -1.03, 0, 0.55, 1.9, void_, { pointed: true }));
    b.paint(GOLD).cyl(cx + 5, 22.7, -7, 0.05, 1.2, 4).box(cx + 5, 23.4, -7, 0.7, 0.35, 0.05);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const z = -9.4 - i * 4;
      if (s > 0 || i === 0) arch(b, cx + 0.6 + s * 4.72, 5.6, z, s * 90, 1.3, 4.4, void_, { pointed: true, rim: [0.25, trim] });
      if (hi && s > 0) wall().box(cx + 5.7, 3, z - 2, 1.2, 6, 0.8, trim);
    }
    for (const [x, h] of [[-2, 5.6], [0, 6.6], [2, 5.6]] as P2[]) arch(b, cx + 0.6 + x, 5.6, -24.12, 0, 1.1, h, void_, { pointed: true, rim: [0.25, trim] });
    b.dark();
  });
  // Lord Nelson on his stone plinth in Grand Parade.
  b.at(153.1 - GARR.x, 3, 796.9 - GARR.z, 215, () => {
    b.light(WARM, 0.9).solid('Nelson').paint(0xb3aea2, STONE, 1, 0.3).box(0, 0, 0, 4.6, 0.35, 4.6).box(0, 0.35, 0, 3.6, 0.3, 3.6);
    b.paint(0xcdc8bc).box(0, 0.65, 0, 2.1, 0.9, 2.1, null);
    b.loft([[[-1.05, 1.55, 1.05], [1.05, 1.55, 1.05], [1.05, 1.55, -1.05], [-1.05, 1.55, -1.05]], [[-0.72, 2.2, 0.72], [0.72, 2.2, 0.72], [0.72, 2.2, -0.72], [-0.72, 2.2, -0.72]]]).box(0, 2.2, 0, 1.44, 1.9, 1.44).box(0, 4.1, 0, 1.6, 0.22, 1.6);
    b.paint(0x3a3430).box(0, 2.5, -0.74, 0.8, 1.2, 0.05);
    b.solid(null);
    figure(b, 0, 4.32, 0, 0, 2.5, 0x33302f);
    if (hi) b.paint(0x33302f).loft([[[-0.34, 5.5, 0.2], [0.34, 5.5, 0.2], [0.34, 5.5, 0.02], [-0.34, 5.5, 0.02]], [[-0.3, 4.7, 0.34], [0.3, 4.7, 0.34], [0.3, 4.7, 0.2], [-0.3, 4.7, 0.2]]].reverse() as P3[][], { caps: true }).bar([0.36, 5.5, 0.1], [0.42, 4.5, 0.4], 0.07);
    b.block([[-0.35, 0.35], [0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]], 4.3, 6.75, 'Nelson');
    b.dark();
  });
}

// ---------------------------------------------------------------- Lanterns along the Long Curtain and the sea wall
const PROM = { x: 280, z: 930 };
/** x, z, height of the ground, heading of the arm. */
const LANTERNS: [number, number, number, number][] = [
  [106, 797, 6.1, 215], [122, 812, 6.1, 215], [172, 820, 6.3, 200], [200, 832, 8, 200], [226, 843, 8.3, 200], [252, 854, 8.4, 200], [278, 864, 8, 200],
  [304, 875, 7.8, 200], [330, 888, 7.6, 200], [345, 915, 7.7, 235], [372, 934, 8, 215], [318, 966, 3.9, 225], [336, 985, 3.7, 225], [354, 1003, 4.2, 225], [372, 1021, 4.6, 225],
];
function promenade(b: Kit): void {
  for (const [x, z, y, yaw] of LANTERNS) lantern(b, x - PROM.x, y, z - PROM.z, yaw);
  // Far away there is nothing to see but the lights, so a small pole keeps the mesh from being empty.
  if (!b.hi) b.paint(0x2f3a42).box(LANTERNS[0]![0] - PROM.x, LANTERNS[0]![2], LANTERNS[0]![1] - PROM.z, 0.12, 6, 0.12);
}

export const models: Model[] = [
  { id: 'portsmouth-cathedral', x: 229, z: 627.3, size: 45, build: stThomas },
  { id: 'round-tower', ...ROUND, size: 90, build: hotWalls },
  { id: 'square-tower', x: 76, z: 753.4, size: 18, build: squareTower },
  { id: 'garrison-church', ...GARR, size: 60, build: garrison },
  { id: 'promenade', ...PROM, size: 150, build: promenade },
];
