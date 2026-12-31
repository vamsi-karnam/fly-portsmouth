/** The head of Portsmouth Harbour: the marina village of Port Solent and Portchester Castle. */
import { ARCH, BOARDS, BRICK, GLASS, Kit, METAL, SASH, STONE, TILES, type Model, type P2, type P3, mix } from '../kit';
import { arch, battlements, DARK, flagpole, tent, WARM, WHITE } from '../parts';
import { FLINT, gothic, pane, plant, shopfront, wallLine } from '../town-parts';

// ---------------------------------------------------------------- Port Solent
/**
 * Outlines: OpenStreetMap ways 27072975 (boardwalk), 42734643, 42734637, 29889433, 1251685780, 411495770, 32536497,
 * 486662772, 154063377. Heights: LiDAR surface model. Colours after photographs: brown tiles, red brick, cream walls, black timber.
 */
const SOL = { x: 490, z: -5070 };
const TILE = 0x6c4a3a, BLACK = 0x2a2523, CREAM = 0xe9e1cc, RED = 0x8f4e3c;

/** White box with louvres and a small roof on a ridge. */
function lantern(b: Kit, x: number, y: number, z: number, s = 1): void {
  b.paint(WHITE, b.hi ? BOARDS : 0, 1, 0.3).box(x, y, z, 1.5 * s, 1.7 * s, 1.5 * s, null).paint(0xd9d7cf).hip(x, y + 1.7 * s, z, 1.5 * s, 1 * s, 1.5 * s, 0x8a8d8c, 0.3, 0);
}

/** Lamp with a round white globe on a black post. */
function globe(b: Kit, x: number, y: number, z: number): void {
  if (b.hi) b.paint(BLACK).cyl(x, y, z, 0.09, 3.2, 6, 0.06).paint(0xf6f3ea).light(0xffffff, 2.4).ball(x, y + 3.45, z, 0.32, 8).dark();
  b.lamp(x, y + 3.45, z, 4.6, WARM);
}

/** Boardwalk row: brick shops, a black timber gallery in front of the upper floor, one long brown roof over both. The front looks along local -x. */
function boardwalk(b: Kit, x: number, z: number, yaw: number, w: number, l: number, eaves: number, ridge: number, parts: number): void {
  const label = 'Port Solent', g = 3.1, deck = 6.5, out = 3.2, hw = w / 2;
  b.at(x - SOL.x, 0, z - SOL.z, yaw, () => {
    b.solid(label).paint(RED, BRICK).box(0, g - 0.5, 0, w, deck - g + 0.5, l, null).paint(CREAM).box(0, deck, 0, w, eaves - deck, l, null).solid(null);
    // Main roof. On the front side it runs on over the gallery.
    const front = eaves - 1.5, e = l / 2 + 0.5;
    b.paint(TILE, TILES).quad([-hw - out - 0.5, front, -e], [-hw - out - 0.5, front, e], [0, ridge, e], [0, ridge, -e]).quad([hw + 0.6, eaves - 0.3, e], [hw + 0.6, eaves - 0.3, -e], [0, ridge, -e], [0, ridge, e]);
    if (b.hi) b.paint(0x3a2f29).quad([0, ridge - 0.25, -e], [0, ridge - 0.25, e], [-hw - out - 0.5, front - 0.2, e], [-hw - out - 0.5, front - 0.2, -e]);
    for (const s of [-1, 1]) {
      const p: [P3, P3, P3] = [[-hw, eaves, (s * l) / 2], [hw, eaves, (s * l) / 2], [0, ridge, (s * l) / 2]];
      b.paint(CREAM);
      if (s > 0) b.tri(...p);
      else b.tri(p[1], p[0], p[2]);
      b.paint(BLACK).bar([-hw - out, front, s * e], [0, ridge, s * e], 0.18, 0.4).bar([hw + 0.5, eaves - 0.3, s * e], [0, ridge, s * e], 0.18, 0.4);
    }
    for (const [f, t] of [[0.75, 0.35], [0.45, 0.65], [0.12, 1]] as P2[]) b.block([[-(hw + 1.5) * f, l / 2], [hw * f, l / 2], [hw * f, -l / 2], [-(hw + 1.5) * f, -l / 2]], eaves - 1, mix(eaves, ridge, t), label);
    // Shops below, windows and black posts above.
    b.light(WARM, 1.1).paint(0x2f4048, GLASS, 1.7, 2.9).wall([-hw - 0.05, -l / 2 + 0.6], [-hw - 0.05, l / 2 - 0.6], g + 0.1, g + 2.9).dark();
    b.light(WARM, 0.5).paint(CREAM, SASH, 2.3, 2.6).wall([-hw - 0.05, -l / 2 + 0.4], [-hw - 0.05, l / 2 - 0.4], deck + 0.2, eaves - 0.2).dark();
    b.paint(CREAM, SASH, 3, 2.7).wall([hw + 0.05, l / 2 - 0.4], [hw + 0.05, -l / 2 + 0.4], deck, eaves - 0.3).paint(RED, SASH, 3, 2.6).wall([hw + 0.05, l / 2 - 0.4], [hw + 0.05, -l / 2 + 0.4], g + 0.2, g + 2.9);
    b.solid(label).paint(BLACK, BOARDS, 1, 0.25).box(-hw - out / 2, deck - 0.3, 0, out, 0.3, l, 0x5b4638).solid(null);
    const n = Math.round(l / 4.4);
    b.paint(BLACK);
    for (let i = 0; i <= n; i++) {
      const c = -l / 2 + (i * l) / n, px = -hw - out + 0.2;
      b.box(px, g - 0.3, c, 0.26, front - g + 0.6, 0.26);
      if (!b.hi) continue;
      b.box(-hw - 0.08, deck, c, 0.1, eaves - deck, 0.24).bar([px, front - 0.9, c], [px + 1, front + 0.1, c], 0.16);
      if (i < n) {
        // Crossed rails between the posts.
        const d = c + l / n;
        b.bar([px, deck + 1.05, c], [px, deck + 1.05, d], 0.12).bar([px, deck + 0.15, c], [px, deck + 0.15, d], 0.1).bar([px, deck + 0.15, c], [px, deck + 1.05, d], 0.07).bar([px, deck + 1.05, c], [px, deck + 0.15, d], 0.07);
        if (i % 3 === 1) b.paint(i % 2 ? 0xd2608a : 0xc8443f).ball(px - 0.15, deck + 0.95, c + 1.4, 0.34, 6).ball(px - 0.15, deck + 0.9, c + 2.1, 0.3, 6).paint(BLACK);
      }
    }
    for (let i = 0; i < n; i += 2) b.lamp(-hw - 1.4, deck - 0.6, -l / 2 + ((i + 0.5) * l) / n, 3.6, WARM);
    // Gables to the water, one of them all glass, red awnings and white parasols, lanterns on the ridge.
    const pl = l / parts;
    for (let i = 0; i < parts; i++) {
      const c = -l / 2 + (i + 0.5) * pl;
      if (i % 2 === 0) {
        const glass = i === 2;
        b.at(-hw - 0.4, 0, c, -90, () => {
          b.paint(glass ? 0x3e5866 : CREAM, glass ? GLASS : 0, 1.3).box(0, eaves - 1.4, 3.4, 6, 2.2, 7.4, null).gable(0, eaves + 0.8, 3.4, 6, 3, 7.4, glass ? 0x3e5866 : TILE, 0.45, glass ? GLASS : TILES);
          if (glass) return;
          pane(b, 0, eaves - 0.7, -0.3, 0, 2.6, 1.7, [4, 2], BLACK);
          b.paint(BLACK);
          for (const s of [-1, 1]) b.bar([s * 3.4, eaves + 0.5, -0.45], [0, eaves + 3.9, -0.45], 0.16, 0.36).box(s * 2.9, eaves - 1.4, -0.33, 0.2, 2.2, 0.1);
          b.box(0, eaves + 1.1, -0.33, 5.4, 0.2, 0.1);
        });
      } else lantern(b, 0, ridge - 0.5, c);
      const fx = -hw - out;
      if (i % 3 === 1) {
        b.paint(0xa3282c);
        for (const d of [-0.24, 0.24]) b.quad([fx - 2.6, 5, c + d * pl - pl * 0.21], [fx - 2.6, 5, c + d * pl + pl * 0.21], [fx, 5.9, c + d * pl + pl * 0.21], [fx, 5.9, c + d * pl - pl * 0.21]).quad([fx - 2.6, 4.7, c + d * pl - pl * 0.21], [fx - 2.6, 4.7, c + d * pl + pl * 0.21], [fx - 2.6, 5, c + d * pl + pl * 0.21], [fx - 2.6, 5, c + d * pl - pl * 0.21]);
      } else {
        for (const d of [-0.28, 0, 0.28]) {
          tent(b, fx - 1.9, g + 2.35, c + d * pl, 1.55, 0.7, b.hi ? 8 : 4, [0xf3f0e6, 0xe9e5d8], 0.2);
          if (b.hi) {
            b.paint(0x6a5746).box(fx - 1.9, g, c + d * pl, 0.07, 2.6, 0.07).cyl(fx - 1.9, g + 0.7, c + d * pl, 0.5, 0.05, 8);
            for (const s of [-1, 1]) b.box(fx - 1.9, g + 0.4, c + d * pl + s * 0.95, 0.42, 0.06, 0.42).box(fx - 1.9, g + 0.4, c + d * pl + s * 1.15, 0.42, 0.5, 0.05);
          }
        }
      }
    }
  });
}

/** Restaurant with a big hipped roof on a black timber arcade. */
function pavilion(b: Kit, x: number, z: number, yaw: number, w: number, l: number, g: number, eaves: number, top: number): void {
  b.at(x - SOL.x, 0, z - SOL.z, yaw, () => {
    b.solid('Port Solent').paint(RED, BRICK).box(0, g - 0.5, 0, w, 1.7, l, null).paint(CREAM).box(0, g + 1.2, 0, w, eaves - g - 1.2, l, null);
    b.paint(BLACK).hip(0, eaves - 0.4, 0, w, top - eaves, l, TILE, 2.2);
    b.solid(null).light(WARM, 0.9);
    for (let i = 0; i < 4; i++) {
      const [side, depth] = i % 2 ? [l, w / 2] : [w, l / 2];
      b.at(0, 0, 0, i * 90, () => {
        const n = Math.round(side / 3.6);
        b.light(WARM, 0.9).paint(CREAM, ARCH, side / n, eaves - g - 0.6).quad([side / 2 - 0.2, g + 0.4, -depth - 0.05], [0.2 - side / 2, g + 0.4, -depth - 0.05], [0.2 - side / 2, eaves - 0.2, -depth - 0.05], [side / 2 - 0.2, eaves - 0.2, -depth - 0.05]).dark();
        b.paint(BLACK);
        for (let k = 0; k <= n; k++) b.box(-side / 2 + (k * side) / n, g - 0.3, -depth - 1.7, 0.24, eaves - g - 0.2, 0.24);
        // Small white gable in each roof side.
        b.paint(CREAM).at(0, 0, -depth * 0.62, 0, () => b.gable(0, eaves + (top - eaves) * 0.3, 0, 3.6, 1.9, 3.4, TILE, 0.3));
      });
    }
    b.dark();
    lantern(b, 0, top - 0.7, 0, 1.15);
    b.lamp(0, eaves - 0.8, -l / 2 - 1.4, 3.6, WARM).lamp(0, eaves - 0.8, l / 2 + 1.4, 3.6, WARM);
  });
}

/** Plain shed with metal walls. */
function shed(b: Kit, x: number, z: number, yaw: number, w: number, l: number, g: number, eaves: number, ridge: number, hex: number, roof = 0x8a9194): void {
  b.at(x - SOL.x, 0, z - SOL.z, yaw, () => {
    b.solid('Boatyard').paint(hex, METAL, 1.1).box(0, g - 0.5, 0, w, eaves - g + 0.5, l, null).gable(0, eaves, 0, w, ridge - eaves, l, roof, 0.4, METAL).solid(null);
    for (const s of [-1, 1]) b.paint(0x4a5358, METAL, 0.6).at(0, 0, (s * l) / 2, s > 0 ? 180 : 0, () => b.quad([w * 0.28, g, -0.06], [-w * 0.28, g, -0.06], [-w * 0.28, eaves - 0.8, -0.06], [w * 0.28, eaves - 0.8, -0.06]));
  });
}

function portSolent(b: Kit): void {
  const { hi } = b, label = 'Port Solent';
  const at = (x: number, z: number): P2 => [x - SOL.x, z - SOL.z];
  boardwalk(b, 624, -4984, 115.5, 12.4, 72, 10.2, 15, 7);
  boardwalk(b, 686, -5000, 25.2, 12.6, 62, 10.4, 15.6, 6);
  boardwalk(b, 726, -5032, 114, 11, 38, 9.6, 13.4, 4);
  // Corner hall at the west end and the eight-sided corner house with its lantern.
  pavilion(b, 575, -4993, 115.5, 17, 18, 3.4, 8.8, 13.4);
  pavilion(b, 548, -5020, 72, 17, 22, 3.4, 7.6, 14.2);
  const [cx, cz] = at(692.4, -5056);
  b.solid(label).paint(RED, BRICK).cyl(cx, 2.6, cz, 7.6, 3.6, 8, 7.6, null).light(WARM, 0.8).paint(CREAM, SASH, 2.6, 4.2).cyl(cx, 6.2, cz, 7.6, 4.2, 8, 7.6, null).dark();
  b.paint(TILE, TILES).cyl(cx, 10, cz, 9.6, 5.4, 8, 1.5).solid(null).paint(WHITE, SASH, 1.2, 1.7).light(WARM, 1.2).cyl(cx, 15.4, cz, 1.4, 1.8, 8).dark().paint(TILE).cyl(cx, 17.2, cz, 1.9, 1.3, 8, 0.05, null);
  b.paint(BLACK);
  for (const [px, pz] of Kit.ring(cx, cz, 9, 8, 9, 22.5, 382.5)) b.box(px, 2.8, pz, 0.26, 7.3, 0.26);
  b.solid(label).paint(BLACK, BOARDS, 1, 0.25).cyl(cx, 6.1, cz, 9.2, 0.3, 8, 9.2, 0x5b4638).solid(null);
  b.rail([...Kit.ring(cx, cz, 9.1, 8), Kit.ring(cx, cz, 9.1, 8)[0]!].map((p): P3 => [p[0], 6.4, p[1]]), 1.05, 1.2, 0.045);
  b.lamp(cx, 16.2, cz, 6, WARM);

  // Promenade along the basin: red paving, a pale stone edge, black rail, globe lamps, flags.
  const edge = [[540, -5038.5], [566, -5031], [592, -5024.5], [662, -4992], [673, -5000], [684, -5024]].map(([x, z]) => at(x!, z!));
  if (hi) {
    b.paint(BLACK).rail(edge.map((p): P3 => [p[0], 3.5, p[1]]), 1.05, 1.6, 0.03);
    for (let i = 0; i + 1 < edge.length; i++) b.paint(0xb9b1a0).bar([edge[i]![0], 3.4, edge[i]![1]], [edge[i + 1]![0], 3.4, edge[i + 1]![1]], 0.7, 0.36);
  }
  for (const [x, z] of [[556, -5032], [579, -5025.6], [602, -5017.6], [624, -5007.4], [646, -4997.2], [668.5, -5000], [676, -5016]] as P2[]) globe(b, ...([at(x, z)[0], 3.3, at(x, z)[1]] as P3));
  for (const [i, x] of [598, 603, 608].entries()) flagpole(b, x - SOL.x, 3.2, -5015.4 - SOL.z + i * -2.2, 9, 60, (_, v) => [0x2b5f9e, 0xf2efe6, 0xb23a3a][(Math.floor(v * 3) + i) % 3]!, 2.2);

  // Cinema block, sports club and shop behind the boardwalk, without names.
  b.at(704 - SOL.x, 0, -4947 - SOL.z, 26, () => {
    b.solid('Cinema').paint(0x9a5a45, BRICK).prism([[-20.2, -12], [-20.2, 23], [23.8, 23], [23.8, -16.9], [14.1, -16.9], [14.1, -31], [-16.1, -31], [-16.1, -12]], 3, 8, null);
    b.paint(0xd6d2c4, METAL, 2.2).prism([[-20.2, -12], [-20.2, 23], [23.8, 23], [23.8, -16.9], [14.1, -16.9], [14.1, -31], [-16.1, -31], [-16.1, -12]], 8, 16.3, 0xa9aaa5);
    b.paint(0x34566a);
    b.box(-1, 14.9, -31.2, 30.4, 1.2, 0.4);
    // Glass entrance with a round canopy.
    b.paint(0x5f7f8c, GLASS, 1.9, 3).light(WARM, 0.9);
    slab(b, -2.4, 14.1, -38.4, -31, 3, 12.6, 0x8d9698);
    b.dark().paint(0xe6e4da).cyl(5.8, 6.6, -38.6, 9.4, 0.5, hi ? 20 : 8).solid(null);
    b.paint(0x2b3338);
    for (const x of [-1, 5.8, 12.6]) b.cyl(x, 3, -45.6, 0.2, 3.7, 6);
    for (const x of [0, 6, 12]) b.lamp(x, 6.2, -43, 3.4, WARM);
    for (const [x, z] of [[-10, -4], [-10, 10], [6, -4], [6, 10]] as P2[]) plant(b, x, 16.3, z, 6, 1.7, 5);
  });
  b.at(609.7 - SOL.x, 0, -4943 - SOL.z, 26, () => {
    b.solid('Sports club').paint(0x8c4b3a, BRICK).box(0.5, 6.4, 0, 64, 4, 41, null).paint(0xd9d6ca, METAL, 1.6).box(0.5, 10.4, 0, 64, 7.4, 41, null);
    b.paint(0x7f8a8d, METAL, 1.2).hip(0.5, 17.8, 0, 64, 1.7, 41, 0x7f8a8d, 0.8, METAL).solid(null);
    b.paint(0xe9e7de).box(0.5, 17.4, 0, 65, 0.6, 42);
    shopfront(b, -12, 7.6, 20.6, 180, 24, 5.4, 2.2);
    shopfront(b, 0, 7, -20.6, 0, 40, 4.4, 2.2);
    b.paint(0x34566a).box(-12, 13.8, 20.8, 26, 1.4, 0.4);
  });
  b.at(650.4 - SOL.x, 0, -4926.8 - SOL.z, 25, () => {
    b.solid('Shop').paint(0xcfd1cb, METAL, 1.5).box(0, 6.2, 0, 19.4, 7.6, 39, 0x9da2a2).solid(null);
    b.paint(0x4a5358).box(0, 12.6, 0, 19.8, 0.9, 39.4);
    shopfront(b, 0, 7.4, 19.5, 180, 13, 3.8, 1.9);
  });

  // Boatyard: sheds and the blue hoist that lifts yachts, over its dock.
  shed(b, 336, -5100, 116, 17, 46, 3.6, 12.4, 18, 0xb8c0c2);
  shed(b, 350, -5086, 26, 15, 15, 3.6, 7.4, 9.6, 0xb8c0c2);
  shed(b, 332, -5013, 26, 19, 38, 4.8, 11.6, 14, 0x6f8894);
  shed(b, 337, -4983, 116, 20, 50, 5.4, 13.6, 16.4, 0x9fb0b5);
  shed(b, 406, -5030, 26, 15, 46, 4.2, 10.4, 14, 0x5f7f94);
  b.at(424 - SOL.x, 2.8, -5088 - SOL.z, 28, () => {
    b.paint(0x2d5aa0);
    for (const x of [-4, 4]) { for (const z of [-5, 5]) b.box(x, 0.9, z, 0.7, 8.6, 0.7); b.box(x, 1, 0, 0.7, 0.6, 11).box(x, 9.2, 0, 0.8, 0.8, 11.4); }
    b.box(0, 9.2, 5, 8, 0.9, 0.8).paint(DARK);
    for (const x of [-4, 4]) for (const z of [-5, 5]) b.at(x, 0.75, z, 90, () => b.cyl(0, -0.35, 0, 0.75, 0.7, 10), 0, 90);
    if (hi) for (const z of [-2.4, 2.4]) b.paint(0xd8c24a).tube([[-3.7, 9.2, z], [-2, 2.2, z], [0, 1.4, z], [2, 2.2, z], [3.7, 9.2, z]], 0.09, 4);
    b.block([[-4.6, 5.8], [4.6, 5.8], [4.6, 4.2], [-4.6, 4.2]], 9, 10.2, label).block([[-4.5, 5.6], [-3.5, 5.6], [-3.5, -5.6], [-4.5, -5.6]], 9, 10, label).block([[3.5, 5.6], [4.5, 5.6], [4.5, -5.6], [3.5, -5.6]], 9, 10, label);
  });

  // Sea lock: control house, gates that stand open in their recesses, signal lights.
  b.at(235.5 - SOL.x, 0, -5283 - SOL.z, 108, () => {
    b.solid('Lock control').paint(RED, BRICK).box(0, 3.4, 0, 10, 3.4, 10, null).paint(CREAM, SASH, 2.5, 2.8).box(0, 6.8, 0, 10, 2.4, 10, null);
    b.paint(BLACK).hip(0, 9.2, 0, 10, 2.8, 10, TILE, 0.9).paint(CREAM, SASH, 2.7, 3).box(-0.4, 3.4, -13.4, 8.4, 3, 15.6, null).hip(-0.4, 6.4, -13.4, 8.4, 2.4, 15.6, TILE, 0.6);
    b.solid(null).paint(0x4e626b, GLASS, 1.4, 1.5).light(WARM, 0.8).box(0, 7.2, 0, 10.3, 1.5, 10.3, null).dark();
  });
  for (const [x, z] of [[227, -5302], [268.4, -5290]] as P2[]) {
    b.at(x - SOL.x, 0, z - SOL.z, 107.6, () => {
      for (const s of [-1, 1]) {
        b.paint(0x2d5aa0, METAL, 0.8).box(s * 6.4, -2.5, 0, 0.6, 6.6, 7).paint(0xc9ced0);
        b.rail([[s * 6.4, 4.1, -3.4], [s * 6.4, 4.1, 3.4]], 1, 1.7, 0.03);
        b.paint(BLACK).box(s * 8.2, 3.4, 5, 0.2, 3, 0.2).box(s * 8.2, 6.2, 5, 0.5, 1.5, 0.3);
        for (let k = 0; k < 3; k++) b.lamp(s * 8.2, 7.4 - k * 0.45, 5.3, 1.1, s > 0 ? 0xff4030 : 0x40ff70);
      }
    });
  }
}

function slab(b: Kit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, top?: number | null): void {
  b.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, top);
}

// ---------------------------------------------------------------- Portchester Castle
/**
 * All walls follow the LiDAR surface model. Outlines: OpenStreetMap ways 978196088 (keep), 485508417 (Land Gate),
 * 259067193 (church). The keep has lost its roof; the walls are ruins, so their tops are uneven.
 */
const CASTLE = { x: -525, z: -4570 };
const GREY = 0x98938a, PALE = 0xaca595, TURN = 12.6;

/** Old wall: thick, with a broken top. */
function ruin(b: Kit, path: readonly P2[], y0: number, y1: number, thick: number, seed: number, rough = 0.9): void {
  b.paint(GREY, STONE, 1.1);
  wallLine(b, path, y0, y1, thick, 'Portchester Castle');
  if (!b.hi) return;
  let k = seed;
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i]!, path[i + 1]!], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / 2.6));
    const yaw = (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI;
    for (let j = 0; j < n; j++) {
      k = (k * 37 + 11) % 101;
      if (k % 4 === 0) continue;
      b.paint(k % 3 ? GREY : PALE, STONE, 1.1).at(mix(p[0], q[0], (j + 0.5) / n), y1 - 0.1, mix(p[1], q[1], (j + 0.5) / n), yaw, () => b.box(0, 0, 0, thick * (k % 2 ? 0.45 : 0.8), rough * (0.35 + (k % 7) / 7), (l / n) * 0.96));
    }
  }
}

function castle(b: Kit): void {
  const off = (r: number[][]): P2[] => r.map(([x, z]) => [x! - CASTLE.x, z! - CASTLE.z]);
  const label = 'Portchester Castle';
  // Roman fort: four walls with hollow round towers.
  ruin(b, off([[-606.5, -4591], [-604, -4612], [-600.2, -4636]]), 4.4, 11.4, 2.8, 3);
  ruin(b, off([[-635.6, -4489.5], [-626, -4533], [-612.4, -4579.4]]), 4.4, 11.4, 2.8, 5);
  ruin(b, off([[-635.6, -4489.5], [-597.5, -4480], [-560, -4471.5], [-520, -4465], [-485.5, -4457], [-447.5, -4450]]), 3.4, 11, 2.6, 7);
  ruin(b, off([[-447.5, -4450], [-438, -4482], [-431.5, -4514], [-429, -4530.6]]), 2.6, 9.6, 2.6, 9);
  ruin(b, off([[-424.4, -4541], [-419, -4562], [-412, -4600], [-406.5, -4631]]), 2.6, 8.8, 2.6, 13);
  ruin(b, off([[-405.5, -4631.5], [-440, -4640], [-481, -4648], [-539, -4659.5]]), 2.6, 9, 2.6, 17);
  for (const [x, z, y, o] of [[-613, -4602, 12, 282], [-622.5, -4560.5, 12.2, 282], [-629.6, -4525, 12.2, 282], [-636.6, -4488.6, 12.2, 236], [-596.6, -4477, 12.2, 192], [-559.4, -4468.6, 11.8, 192], [-522.6, -4461.4, 11.8, 192], [-485, -4453.8, 11.6, 192], [-453.6, -4450.4, 11.4, 170], [-444.6, -4466, 11, 102], [-427.6, -4518, 10.2, 102], [-418.4, -4559, 10.4, 102], [-403.4, -4631.4, 10, 60], [-481.6, -4651.4, 9.6, 12]] as [number, number, number, number][]) {
    b.at(x - CASTLE.x, 0, z - CASTLE.z, o, () => {
      const n = b.hi ? 12 : 6;
      b.solid(label).paint(GREY, STONE, 1.1).lathe(0, 0, [[3.6, 2], [3.4, y]], n, { from: -100, to: 100 }).paint(0x716c63).cap(Kit.ring(0, 0, 3.4, n), y - 1).solid(null);
      b.block(Kit.ring(0, 0, 3.3, 8), 2, y, label);
      if (b.hi) for (let i = 0; i < 9; i++) if (i % 4 !== 2) b.at(0, y - 0.1, 0, -92 + i * 23, () => b.paint(i % 2 ? GREY : PALE, STONE, 1.1).box(0, -0.9, -2.95, 1.35, 1.3 + ((i * 5) % 4) * 0.25, 0.9));
    });
  }

  // Norman keep: about 30 m of grey stone with flat buttresses and small paired windows.
  b.at(-589.3 - CASTLE.x, 0, -4667.2 - CASTLE.z, TURN, () => {
    b.solid(label).paint(GREY, STONE, 1.2).box(0, 4, 0, 17.2, 13, 17).box(0, 17, 0, 16.6, 15.6, 16.4, null);
    b.paint(PALE, STONE, 1.2).box(0, 16.8, 0, 17.5, 0.4, 17.3, null).box(0, 25.4, 0, 16.9, 0.3, 16.7, null);
    b.paint(0x5d5a54).box(0, 30, 0, 16, 0.4, 15.8);
    b.solid(null);
    for (const sx of [-1, 0, 1]) for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => {
      const half = i % 2 ? 8.6 : 8.5;
      b.paint(sx ? GREY : 0x8f8a80, STONE, 1.2).box(sx * 7.4, 4, -half, sx ? 2.6 : 1.8, sx ? 27.6 : 21, 0.8);
    });
    b.paint(GREY, STONE, 1.2);
    battlements(b, [[-8.1, 8], [8.1, 8], [8.1, -8], [-8.1, -8], [-8.1, 8]], 32.4, 1.9, 2.3, 0.9);
    // Taller remains at two corners.
    b.box(-7.4, 32, 7.3, 2.2, 3, 2.2).box(7.4, 32, 7.3, 2, 2.6, 2);
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => {
      const half = i % 2 ? 8.35 : 8.25;
      for (const x of [-4.3, 3.4]) for (const s of [-0.5, 0.5]) arch(b, x + s, 26.4, -half, 0, 0.75, 1.9, 0x1f2020, { rim: [0.18, PALE] });
      for (const x of [-3.2, 3.6]) arch(b, x, 18.6, -half, 0, 0.9, 2.1, 0x1f2020, { rim: [0.2, PALE] });
      for (const x of [-4, 4.2]) arch(b, x, 9.4, -half - 0.3, 0, 0.55, 2, 0x1f2020, { rim: [0.2, PALE] });
    });
    flagpole(b, 5.6, 30.4, -5.6, 8, 75, (u, v) => (Math.abs(u - 0.5) < 0.07 || Math.abs(v - 0.5) < 0.12 ? 0xc22a30 : 0xf3f2ec), 3);
    // Lower building in front of the keep.
    b.solid(label).paint(GREY, STONE, 1.1).box(12.4, 4, -1, 7.6, 7, 13.4, 0x77726a).box(9.6, 11, 2.6, 2.2, 2.4, 6).solid(null);
    arch(b, 16.25, 4.6, 1, 90, 1.6, 3.2, 0x26241f, { rim: [0.25, PALE] });
    b.light(WARM, 0);
  });
  b.dark();

  // Inner castle: high curtain wall, palace walls without roofs, gatehouse, corner towers.
  const inner = (r: number[][], y1: number, t = 1.8, s = 3, rough = 1.5) => ruin(b, off(r), 3.6, y1, t, s, rough);
  inner([[-597.4, -4659], [-600.4, -4635]], 13, 2.4, 21);
  inner([[-600.4, -4635], [-569.6, -4626.4]], 13, 2.2, 23);
  inner([[-597.6, -4642.2], [-566.4, -4634.6], [-567.4, -4627]], 12, 1.6, 27);
  inner([[-589.6, -4657.8], [-592.4, -4641]], 11.6, 1.5, 31);
  inner([[-584.4, -4639.2], [-586, -4631.4]], 11.4, 1.2, 33);
  inner([[-574.6, -4667], [-543, -4660]], 13, 2.4, 35);
  inner([[-539.4, -4650.4], [-543.4, -4622]], 12.6, 2.2, 37);
  inner([[-545.6, -4649], [-548.8, -4631]], 9, 1.2, 39);
  inner([[-561, -4625.6], [-547, -4621.6]], 12, 2, 41);
  // Windows of the hall in the south range.
  for (const t of [0.2, 0.42, 0.64, 0.86]) {
    const [x, z] = [mix(-600.4, -569.6, t) - CASTLE.x, mix(-4635, -4626.4, t) - CASTLE.z];
    b.at(x, 0, z, 195.6, () => { arch(b, 0, 8.2, -1.15, 0, 1.4, 3, 0x2a2823, { pointed: true, rim: [0.3, PALE] }); arch(b, 0, 8.2, 1.15, 180, 1.4, 3, 0x2a2823, { pointed: true, rim: [0.3, PALE] }); });
  }
  b.solid(label);
  // Tower at the north-east corner: taller, open at the top.
  b.at(-539.6 - CASTLE.x, 0, -4655 - CASTLE.z, TURN, () => {
    b.paint(GREY, STONE, 1.1).box(0, 3.6, 0, 7.6, 13.4, 9.2, 0x5f5b54);
    b.solid(null);
    for (const y of [8, 12.6]) for (const a of [0, 90, 180, 270]) b.at(0, y, 0, a, () => arch(b, 0, 0, a % 180 ? -3.8 : -4.6, 0, 1, 1.9, 0x24231f, { rim: [0.22, PALE] }));
    b.paint(GREY, STONE, 1.1);
    battlements(b, [[-3.6, 4.4], [3.6, 4.4], [3.6, -4.4], [-3.6, -4.4], [-3.6, 4.4]], 16.9, 1.3, 2, 0.8);
    b.solid(label);
  });
  b.at(-543.8 - CASTLE.x, 0, -4617.6 - CASTLE.z, 40, () => b.paint(GREY, STONE, 1.1).box(0, 3, 0, 6.4, 9.6, 6.4, 0x716c63));
  // Gatehouse: a long passage between two walls, a wooden bridge over the moat.
  b.at(-564.6 - CASTLE.x, 0, -4615.6 - CASTLE.z, TURN, () => {
    b.paint(GREY, STONE, 1.1).box(-3.4, 3, 0, 1.8, 9.6, 22).box(3.4, 3, 0, 1.8, 9.2, 22).box(0, 9, 7, 5, 3.4, 6, 0x716c63);
    b.solid(null);
    for (const [z, a] of [[10.06, 180], [3.94, 0]] as P2[]) b.at(0, 0, z, a, () => b.paint(PALE, STONE, 1.1).box(0, 8.4, 0.1, 5, 0.9, 0.5));
    arch(b, 0, 4.6, -11.02, 0, 2.2, 3.8, 0x26241f, { pointed: true, rim: [0.3, PALE] });
    b.solid('Castle bridge').paint(0x7d6a52, BOARDS, 1, 0.3).box(0, 4.5, 15.6, 3, 0.35, 10).solid(null);
    b.paint(0x8b775c);
    for (const s of [-1, 1]) b.rail([[s * 1.4, 4.85, 10.8], [s * 1.4, 4.85, 20.4]], 1.1, 1.9, 0.06);
    for (const z of [13, 17.6]) b.paint(0x8f887a, STONE, 1).box(0, 1, z, 2.6, 3.6, 0.9);
  });
  // Visitor centre.
  b.at(-555 - CASTLE.x, 0, -4627 - CASTLE.z, TURN + 90, () => b.solid('Visitor centre').paint(0x9a8f7c, SASH, 2.4, 2.6).box(0, 4, 0, 6.2, 3, 8.8, null).gable(0, 7, 0, 6.2, 2.2, 8.8, 0x6b4a3a, 0.4).solid(null));

  // Land Gate with its brown pointed roof, Water Gate on the sea side.
  b.at(-607.7 - CASTLE.x, 0, -4584.4 - CASTLE.z, TURN + 0.4, () => {
    b.solid(label).paint(PALE, STONE, 1.1).box(0, 4.4, 0, 10.2, 12.4, 10, null).paint(GREY).hip(0, 16.8, 0, 10.2, 4.2, 10, 0x74503c, 0.35).solid(null);
    b.paint(GREY, STONE, 1.1).box(0, 12.6, 0, 10.5, 0.35, 10.3, null);
    for (const a of [90, 270]) b.at(0, 0, 0, a, () => {
      arch(b, 0, 5.4, -5.12, 0, 3.4, 4.4, 0x24221e, { rim: [0.5, 0xb9b09c] });
      pane(b, 0, 11.4, -5.12, 0, 1.1, 1.6, [2, 2], 0xb9b09c, 0.2);
    });
    for (const x of [-2.4, 2.4]) for (const a of [0, 180]) b.at(0, 0, 0, a, () => pane(b, x, 11.4, -5.02, 0, 0.7, 1.5, [1, 1], 0xb9b09c, 0));
  });
  b.at(-428.6 - CASTLE.x, 0, -4535.8 - CASTLE.z, TURN, () => {
    b.solid(label).paint(GREY, STONE, 1.1).box(0, 2.2, 4, 11.6, 7.2, 1.6).box(0, 2.2, -4, 11.6, 6.6, 1.6).box(4.8, 6.8, 0, 1.8, 2.2, 6.6).box(-4.8, 6.4, 0, 1.8, 2, 6.6).solid(null);
    for (const [x, a] of [[5.72, 90], [-5.72, 270]] as P2[]) b.paint(PALE, STONE, 1.1).at(x, 0, 0, a, () => { for (const s of [-1, 1]) b.bar([s * 3, 4.6, 0], [0, 7, 0], 0.4, 0.5); });
  });

  // Priory church of St Mary inside the south-east corner.
  b.at(-469 - CASTLE.x, 0, -4496.3 - CASTLE.z, 101.4, () => {
    const roof = 0x7a5c48;
    b.solid("St Mary's Church").paint(FLINT, STONE, 1).box(0, 2.8, 6.4, 9.4, 6.2, 30, null).gable(0, 9, 6.4, 9.4, 4.8, 30, roof, 0.3);
    b.paint(FLINT, STONE, 1).box(0, 2.8, -15.4, 7.4, 6, 9, null).gable(0, 8.8, -15.4, 7.4, 4.2, 9, roof, 0.3);
    b.at(-8, 0, -9.6, 90, () => b.paint(FLINT, STONE, 1).box(0, 2.8, 0, 8, 6.2, 9, null).gable(0, 9, 0, 8, 4.6, 9, roof, 0.3));
    b.paint(FLINT, STONE, 1).box(0, 2.8, -9.6, 7.6, 14.6, 7.6, null).paint(PALE).box(0, 17, -9.6, 8, 0.4, 8, null).hip(0, 17.4, -9.6, 7.6, 3, 7.6, 0x6f6a62, 0.4);
    b.paint(0x9a8f7c, SASH, 2.4, 2.4).box(8.6, 2.8, 14, 8, 3, 9.6, 0x6d6a63).solid(null);
    for (const z of [17.4, 11, 4.6, -1.4]) for (const s of [-1, 1]) if (s < 0 || z < 8) arch(b, s * 4.72, 5, z, s * 90, 0.9, 2.4, 0x24292d, { rim: [0.2, PALE] });
    arch(b, 0, 3, 21.45, 180, 1.6, 3, 0x2d2119, { rim: [0.5, PALE] });
    for (const x of [-1.5, 0, 1.5]) arch(b, x, 7.2, 21.45, 180, 0.8, 1.9, 0x24292d, { rim: [0.2, PALE] });
    gothic(b, 0, 4.6, -19.95, 0, 2.4, 4.6, 3, PALE);
    for (let i = 0; i < 4; i++) b.at(0, 13.6, -9.6, i * 90, () => arch(b, 0, 0, -3.82, 0, 1.1, 2, 0x24231f, { rim: [0.2, PALE] }));
    // Old graves in the churchyard.
    if (b.hi) for (let i = 0; i < 22; i++) b.paint(i % 3 ? 0x8c887c : 0xa19c8e).at(-9 - ((i * 17) % 13), 3.4, 20 - ((i * 29) % 26), 90 + ((i * 7) % 11), () => b.box(0, 0, 0, 0.7, 1 + (i % 4) * 0.12, 0.14));
  });
}

export const models: Model[] = [
  { id: 'port-solent', ...SOL, size: 170, build: portSolent },
  { id: 'portchester-castle', ...CASTLE, size: 130, build: castle },
];

