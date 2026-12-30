/**
 * Historic Dockyard, naval base, Portsmouth Harbour station and the Gosport ferry pier.
 *
 * HMS Victory has been under scaffold since 2021, and her masts came down in 2026 for repair until 2033. The model shows
 * the classic view with full rigging. The grey ships are not real ones: only the general shape of their kind.
 */
import { ARCH, BOARDS, BRICK, GLASS, Kit, METAL, PLATES, RIBBON, SASH, STONE, mix, type Model, type P2, type P3 } from '../kit';
import { along, cannon, clocks, columns, COOL, figure, house, jetty, lampPost, mast, PORTLAND, RED_BRICK, shift, SLATE, STOCK_BRICK, WARM, WHITE, whiteEnsign } from '../parts';
import { gunPorts, hull, hullSolids, patch, rig, shape, wedge } from '../ships';

const OCHRE = 0xd6a066, TAR = 0x17181a;

// ---------------------------------------------------------------- HMS Victory
function victory(b: Kit): void {
  const { hi } = b;
  const label = 'HMS Victory';
  b.at(0, 0, 0, 159.3, () => {
    const s = shape({ length: 62.5, beam: 15.7, keel: -3.9, rail: 11, water: 3.4, sheer: [1.4, 1], rake: [4.5, 5], bow: 0.27, stern: 0.3, transom: 0.72, lean: 0.8 });
    b.light(WARM, 0.55, 2, 14, 0.25);
    hull(b, s, [
      [0, 0.47, 0x5b4638, PLATES, 1.4, 0.8], [0.47, 0.565, TAR], [0.565, 0.65, OCHRE], [0.65, 0.7, TAR], [0.7, 0.785, OCHRE], [0.785, 0.83, TAR],
      [0.83, 0.905, OCHRE], [0.905, 0.985, TAR], [0.985, 1, OCHRE],
    ], { deckAt: 0.9 });
    hullSolids(b, s, label, 0.92);
    // Quarterdeck, poop and forecastle: raised sides that step down to the waist.
    const step = (t0: number, t1: number, h: number, deck: boolean) => {
      for (let i = 0, n = 4; i < n; i++) {
        const [a, c] = [mix(t0, t1, i / n), mix(t0, t1, (i + 1) / n)];
        const p = (t: number, side: number, y: number): P3 => [side * s.half(t, 1), s.y(t, 1) + y, s.z(t, 1)];
        b.paint(TAR).quad(p(a, 1, 0), p(c, 1, 0), p(c, 1, h), p(a, 1, h)).quad(p(c, -1, 0), p(a, -1, 0), p(a, -1, h), p(c, -1, h));
        b.quad(p(c, 1, 0), p(a, 1, 0), p(a, 1, h), p(c, 1, h)).quad(p(a, -1, 0), p(c, -1, 0), p(c, -1, h), p(a, -1, h));
        // Pale netting for the hammocks on top.
        for (const side of [1, -1]) b.paint(0xa9a08c).bar(p(a, side, h + 0.12), p(c, side, h + 0.12), 0.5, 0.28);
        if (deck) b.paint(0xb39a72, BOARDS, 1, 0.35).quad(p(a, -1, h - 1), p(a, 1, h - 1), p(c, 1, h - 1), p(c, -1, h - 1));
      }
      const m = s.y((t0 + t1) / 2, 1) + h - 1;
      if (deck) b.block([[-6, s.z(t0, 1)], [6, s.z(t0, 1)], [6, s.z(t1, 1)], [-6, s.z(t1, 1)]], 9, m, label);
    };
    step(0, 0.2, 2.1, true);
    step(0.2, 0.44, 1.1, true);
    step(0.74, 0.93, 1.1, true);
    b.paint(TAR).quad([-5.2, s.y(0, 1), s.z(0, 1)], [5.2, s.y(0, 1), s.z(0, 1)], [5, s.y(0, 1) + 2.4, s.z(0, 1) + 0.3], [-5, s.y(0, 1) + 2.4, s.z(0, 1) + 0.3]);
    gunPorts(b, s, 15, 0.09, 0.93, 0.607, 0.031, 0.0085, OCHRE);
    gunPorts(b, s, 14, 0.12, 0.9, 0.742, 0.03, 0.0085, OCHRE);
    gunPorts(b, s, 13, 0.15, 0.87, 0.867, 0.028, 0.008, OCHRE);

    // Stern: three rows of cabin windows, rounded galleries at the corners, three lanterns.
    for (const [f, w] of [[0.6, 5], [0.735, 5.6], [0.865, 5.6]] as P2[]) {
      const [y, z] = [s.y(0, f), s.z(0, f)];
      b.paint(OCHRE, SASH, 1.15, 1.7).quad([-w, y - 0.75, z + 0.35], [w, y - 0.75, z + 0.35], [w, y + 0.95, z + 0.5], [-w, y + 0.95, z + 0.5]);
      b.paint(0xc99a3a).bar([-w - 0.4, y + 1.05, z + 0.55], [w + 0.4, y + 1.05, z + 0.55], 0.5, 0.22);
      for (const side of [-1, 1]) b.paint(OCHRE, SASH, 1.1, 1.7).lathe(side * (w + 0.2), z - 2, [[0.7, y - 0.8], [1.15, y - 0.75], [1.15, y + 0.95], [0.6, y + 1.2]], hi ? 8 : 5);
    }
    for (const x of [-3.4, 0, 3.4]) {
      b.paint(0x20201c).cyl(x, 15.4, 31.8, 0.3, 0.9, 6, 0.45).paint(0xffe0a0).light(0xffd080, 2).cyl(x, 16.3, 31.8, 0.34, 0.6, 6).paint(0x20201c).cyl(x, 16.9, 31.8, 0.42, 0.4, 6, 0.05).light(WARM, 0.55, 2, 14, 0.25);
      b.lamp(x, 16.6, 31.8, 3, WARM);
    }

    // Beakhead: the knee, curved rails and the figurehead with the royal arms.
    b.paint(TAR).loft([[[0.35, 1.5, -26.5], [-0.35, 1.5, -26.5], [-0.35, 4.5, -29.6], [0.35, 4.5, -29.6]], [[0.3, 5.6, -31.6], [-0.3, 5.6, -31.6], [-0.3, 9.6, -30.4], [0.3, 9.6, -30.4]], [[0.25, 9, -35], [-0.25, 9, -35], [-0.25, 10.6, -34.4], [0.25, 10.6, -34.4]]] as P3[][], { caps: true });
    for (const side of [-1, 1]) {
      for (const k of hi ? [0, 1, 2] : [1]) b.paint([OCHRE, 0x35538c, OCHRE][k]!).tube([[side * (4.6 - k * 0.6), 11.2 - k * 1.5, -26.6 - k * 0.5], [side * (2.9 - k * 0.3), 8.9 - k * 0.9, -30], [side * 1.3, 8.6 - k * 0.7, -32.8], [side * 0.35, 10.2 - k * 0.8, -34.8]], 0.17, 5);
    }
    if (hi) {
      figure(b, -0.7, 9.4, -34.8, 0, 2, 0xe8d3c0);
      figure(b, 0.7, 9.4, -34.8, 0, 2, 0xe8d3c0);
      b.paint(0x2c4a90).box(0, 9.4, -35.3, 1, 1.4, 0.4).paint(0xc8302a).box(0, 9.7, -35.52, 0.5, 0.8, 0.1).paint(0xd9a62e).cyl(0, 10.9, -35.3, 0.5, 0.45, 8, 0.6);
    }

    rig(b, [
      { z: -19.5, y: [9.5, 28, 44.5, 58], r: 0.48, half: 7.1, rail: 10.4, yards: [[25.5, 27], [38, 20], [49, 13.5], [55, 9]], shrouds: 9 },
      { z: 2.5, y: [9.5, 31.5, 50, 66], r: 0.52, half: 7.3, rail: 10.2, yards: [[28.5, 31], [43, 22.5], [55.5, 15], [62, 10]], shrouds: 10 },
      { z: 18.5, y: [11, 25.5, 38.5, 49], r: 0.36, half: 6.9, rail: 12.2, yards: [[22.5, 22], [33, 15.5], [42.5, 10.5]], shrouds: 7, gaff: [23.5, 13] },
    ], { lower: 0xd8a24a, upper: 0x4c3524, yard: 0x231d18, top: 0x1b1a19 }, { from: [0, 10, -27], to: [0, 25.5, -58], r: 0.5, hex: 0xd8a24a }, label);
    b.flag(0, 19.4, 33.5, 5.4, 3, 150, whiteEnsign);
    mast(b, 0, 14, 33.4, 9, 0.09, 0xd8a24a);

    // Boats on the beams, belfry, hatches and gangways.
    if (hi) {
      for (const [x, z] of [[-1.7, -4], [1.7, -5]] as P2[]) {
        b.paint(WHITE).loft([-1, -0.5, 0.4, 1].map((k): P3[] => {
          const w = 1.15 * (1 - k ** 4 * 0.86);
          return [[x - w, 12.6, z - k * 4.6], [x - w * 0.5, 11.5, z - k * 4.4], [x + w * 0.5, 11.5, z - k * 4.4], [x + w, 12.6, z - k * 4.6]].reverse() as P3[];
        }), { closed: false, caps: true });
      }
      b.paint(OCHRE).box(0, 11.6, -13.4, 2.2, 1.8, 0.3).paint(0x26282a).gable(0, 13.4, -13.4, 2.4, 0.7, 0.9, 0x26282a, 0.1);
      b.paint(0x5a4a36, BOARDS, 0.4, 0.4).box(0, 10.5, 10.5, 2.6, 0.25, 3.4).box(0, 10.5, -9.5, 2.6, 0.25, 3.6);
    }
    // Stone sides of the dry dock with steps, and black guns on the quay.
    b.light(WARM, 0.3);
    const dock = (w: number, y: number): P3[] => Kit.ring(0, 0, 1, 20).map(([x, z]) => {
      const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
      return [e(x) * w, y, e(z) * (w + 25.5) + 1] as P3;
    }).reverse();
    b.paint(0xa39c8c, STONE, 1.4, 1).loft([dock(11.4, 4.9), dock(11.3, 2.4), dock(10.3, 2.3), dock(10.2, 0), dock(9.2, -0.1), dock(9.1, -3.9)]);
    b.dark();
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) cannon(b, side * 15, 5, -21 + i * 9, side * 90, 0xc98a3c, 1.3);
    for (const [x, z] of [[-15, -30], [15, -30], [15, 8], [-15, 8]] as P2[]) lampPost(b, x, 5, z, 4.6, WARM, 0x15171a);
  });
}

// ---------------------------------------------------------------- HMS Warrior
function warrior(b: Kit): void {
  const { hi } = b;
  const label = 'HMS Warrior';
  b.at(0, 0, 0, 63.8, () => {
    const s = shape({ length: 119, beam: 17.8, keel: -3, rail: 7.2, water: 0.4, sheer: [0.7, 1.7], rake: [8, 7], bow: 0.42, stern: 0.34, transom: 0.3, lean: 0.98 });
    b.light(WARM, 0.5, 0, 9, 0.2);
    hull(b, s, [[0, 0.385, 0x8f2f26], [0.385, 0.4, WHITE], [0.4, 0.93, 0x121316], [0.93, 0.955, 0xcaa24a], [0.955, 1, 0x121316]], { deckAt: 0.86, steps: 34 });
    hullSolids(b, s, label, 0.88, 12);
    gunPorts(b, s, 19, 0.16, 0.8, 0.64, 0.05, 0.006, null, 0, false);
    // White canvas over the hammock nettings.
    for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
      const p = (t: number): P3 => [side * (s.half(t, 1) - 0.1), s.y(t, 1) + 0.1, s.z(t, 1)];
      b.paint(0xd9d4c6).bar(p(0.1 + i * 0.068), p(0.1 + (i + 1) * 0.068), 0.6, 0.36);
    }
    // Clipper bow with the white and gold warrior.
    b.paint(0x121316).loft([[[0.3, 1, -53.5], [-0.3, 1, -53.5], [-0.3, 5.4, -56.5], [0.3, 5.4, -56.5]], [[0.28, 3.9, -58.8], [-0.28, 3.9, -58.8], [-0.28, 8.6, -58.6], [0.28, 8.6, -58.6]], [[0.2, 7, -63], [-0.2, 7, -63], [-0.2, 8.8, -62.2], [0.2, 8.8, -62.2]]] as P3[][], { caps: true });
    figure(b, 0, 5.6, -62.8, 0, 3.7, WHITE);
    b.paint(0xd9a62e).ball(0.85, 7.6, -63.2, 0.55, 8).cyl(0, 9.05, -62.8, 0.3, 0.35, 6, 0.1);
    for (const side of [-1, 1]) b.paint(0xd9a62e).tube([[side * 2.6, 7.4, -52], [side * 1.1, 6.8, -57], [side * 0.3, 7.2, -61.5]], 0.13, 5);

    // Two telescopic funnels, a flying bridge between them, deck houses and boats.
    b.light(WARM, 0.8);
    for (const z of [-9.5, 3]) {
      b.solid(label).paint(0xb9743c, PLATES, 1.6, 2.4).cyl(0, 5.5, z, 2.05, 10, hi ? 18 : 9, 2.05, 0x1b1b1b).solid(null);
      if (hi) b.paint(0x8d5327).cyl(0, 15.2, z, 2.2, 0.35, 18).cyl(0, 6, z, 2.5, 1, 18).paint(0xcaa24a).cyl(2.4, 6, z + 1.5, 0.22, 9.4, 6).cyl(-2.4, 6, z - 1.5, 0.22, 9.4, 6);
    }
    for (const x of [-7, -2.4, 2.4, 7]) b.paint(0xd6cdb8).box(x, 5.8, 12.5, 0.22, 3.6, 0.22);
    b.paint(0xd6cdb8).solid(label).box(0, 9.3, 12.5, 15, 0.25, 2.2).solid(null).rail([[-7.5, 9.55, 11.4], [7.5, 9.55, 11.4]], 1, 1.5).rail([[-7.5, 9.55, 13.6], [7.5, 9.55, 13.6]], 1, 1.5);
    b.paint(0xb9925c, BOARDS, 1, 0.3).box(0, 5.8, 24, 3.4, 2.2, 5, 0xd9d4c6).box(0, 5.8, -22, 3, 2, 4, 0xd9d4c6).box(0, 5.8, 36, 3.6, 1.8, 6, 0xd9d4c6);
    if (hi) for (const side of [-1, 1]) for (const z of [-15, 17, 31]) {
      b.paint(WHITE).loft([-1, -0.5, 0.4, 1].map((k): P3[] => {
        const w = 1.1 * (1 - k ** 4 * 0.86);
        const x = side * 9.7;
        return [[x + w, 9.1, z - k * 4.4], [x + w * 0.5, 8.1, z - k * 4.2], [x - w * 0.5, 8.1, z - k * 4.2], [x - w, 9.1, z - k * 4.4]] as P3[];
      }), { closed: false, caps: true });
      for (const d of [-3.4, 3.4]) b.paint(0x26282a).tube([[side * 8.6, 6.4, z + d], [side * 8.8, 10.8, z + d], [side * 9.7, 11.3, z + d]], 0.1, 5);
    }
    const spar = 0xb5703a;
    rig(b, [
      { z: -33, y: [5.6, 25, 39, 51.5], r: 0.52, half: 8.4, rail: 7.4, yards: [[22.5, 31], [33.5, 23], [43.5, 15.5], [48.5, 10.5]], shrouds: 9 },
      { z: 17.5, y: [5.6, 26, 40.5, 53.5], r: 0.54, half: 9, rail: 7.2, yards: [[23.5, 32], [35, 24], [45, 16], [50.5, 11]], shrouds: 9 },
      { z: 43.5, y: [5.6, 20, 31.5, 41.5], r: 0.4, half: 7, rail: 7.5, yards: [[18, 23], [27, 17], [35.5, 11]], shrouds: 6, gaff: [17.5, 14] },
    ], { lower: spar, upper: spar, yard: 0x3b2c20, top: 0x1b1a19 }, { from: [0, 8, -53], to: [0, 17.5, -88], r: 0.55, hex: 0xc98848 }, label);
    mast(b, 0, 7.5, 58.6, 8, 0.1, spar);
    b.flag(0, 12, 58.7, 6, 3.4, 130, whiteEnsign);
    b.dark();
    for (let i = 0; i < 9; i++) b.lamp(0, 9.5, 46 - i * 11, 5, WARM);
  });
}

// ---------------------------------------------------------------- Mary Rose Museum
function maryRose(b: Kit): void {
  const { hi } = b;
  const label = 'Mary Rose Museum';
  b.at(0, 0, 0, 11.5, () => {
    const [rx, rz, n] = [38.95, 19.15, hi ? 56 : 24];
    const oval = (k: number) => Kit.ring(0, 0, rx * k, n, rz * k);
    // Timber boards stained black, laid along the wall like the planks of a hull.
    b.paint(0x33302f, BOARDS, 4, 0.55).lathe(0, 0, [[rx * 0.985, 3.6], [rx, 7], [rx * 0.985, 12.2]], n, { rz: rz / rx });
    b.paint(0x8b9195, METAL, 1.1).lathe(0, 0, [[rx * 1.01, 12.1], [rx * 0.98, 12.5], [rx * 0.8, 13.9], [rx * 0.55, 15.2], [rx * 0.28, 16], [0.01, 16.25]], n, { rz: rz / rx });
    b.block(oval(0.99), 3.6, 12.3, label);
    for (const [k, y] of [[0.88, 13.2], [0.66, 14.6], [0.4, 15.7], [0.2, 16.1]] as P2[]) b.block(oval(k), 12, y, label);
    if (hi) {
      // Small openings like gun ports, and thin letters in the wood are left out: only the ports.
      b.paint(0x0f0f10);
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * rx * 1.003, -Math.cos(a) * rz * 1.003];
        b.at(x, 8.8 + (i % 3) * 0.7, z, (Math.atan2(Math.sin(a) / rx, Math.cos(a) / rz) * 180) / Math.PI + 180, () => b.quad([-0.5, -0.3, 0.1], [0.5, -0.3, 0.1], [0.5, 0.3, 0.1], [-0.5, 0.3, 0.1]));
      }
    }
    // Entrance and learning wings on the two long sides.
    b.solid(label).paint(0x31474f, GLASS, 2.2, 4.4).light(WARM, 0.3).box(1, 3.6, 24, 35, 4.6, 12, 0x5b6063).box(-3, 3.6, -25, 31, 5.2, 12, 0x5b6063);
    b.dark().paint(0x5a2b24, BOARDS, 3, 0.5).box(10, 3.6, 25.2, 15, 5.2, 12.4, 0x4a4442).solid(null);
    for (let i = 0; i < 6; i++) b.lamp(-14 + i * 6, 7.2, 30.6, 4.5, WARM);
  });
}

// ---------------------------------------------------------------- Victory Gate, Porter's Lodge, visitor centre, jetty
const GATE = { x: 10, z: -305 };
function gate(b: Kit): void {
  const { hi } = b;
  const label = 'Porter’s Lodge';
  b.at(19.5 - GATE.x, 0, -324.5 - GATE.z, 42.4, () => {
    // Local -z points north-east. White front part, brick part behind.
    b.solid(label).paint(0xeeece4, SASH, 2.4, 3).box(0, 3.4, 5.2, 13.6, 8.6, 11.6, null).hip(0, 12, 5.2, 13.6, 3, 11.6, 0x8a4a38, 0.4);
    b.paint(RED_BRICK, SASH, 2.5, 3).box(0.6, 3.6, -5.8, 11.4, 9.6, 10.4, null).hip(0.6, 13.2, -5.8, 11.4, 3.2, 10.4, 0x54504e, 0.4);
    b.paint(0xf1efe9).box(-2.4, 11, 0.6, 1.2, 6.4, 1.6).box(2.6, 11, 0.4, 1.2, 6.4, 1.6).box(5.6, 3.6, -0.5, 2.6, 5, 2.4, 0x55595c);
    b.solid(null);
    for (const x of [-3.8, 0, 3.8]) b.paint(0xeeece4, SASH, 1.3, 1.5).box(x, 12.3, 9.4, 1.3, 1.5, 1.8, 0x6b6f72);
  });
  // Two stone piers with golden balls, open iron gates between them.
  const [p, q]: P2[] = [[13 - GATE.x, -307.6 - GATE.z], [6.4 - GATE.x, -301.6 - GATE.z]];
  for (const [x, z] of [p!, q!]) {
    b.at(x, 0, z, 42.4, () => {
      b.solid('Victory Gate').paint(0xc9c0aa, STONE, 1, 0.8).box(0, 3, 0, 1.5, 5.6, 1.5).box(0, 8.6, 0, 2, 0.45, 2).box(0, 9.05, 0, 1.3, 0.5, 1.3);
      b.paint(0xe0ac2c).light(0xffd070, 1.2).ball(0, 10.35, 0, 0.82, hi ? 14 : 8).block([[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], 9.5, 11.1);
      b.solid(null).dark();
    });
  }
  if (hi) for (const [x, z, a] of [[p![0], p![1], 10], [q![0], q![1], 80]] as const) b.at(x, 3.2, z, a, () => {
    for (let i = 0; i < 11; i++) b.paint(0x3f2a22).bar([0, 0, -0.9 - i * 0.28], [0, 3.6, -0.9 - i * 0.28], 0.07);
    b.bar([0, 0.5, -0.8], [0, 0.5, -3.9], 0.12).bar([0, 3.2, -0.8], [0, 3.2, -3.9], 0.12);
  });
  // Dockyard wall of 1711, brick with a sloping cap, along Queen Street.
  const wall = shift([[13.7, -308.4], [17, -311.3], [30.5, -329.6], [38, -343], [48, -358.5], [61, -377]], GATE.x, GATE.z);
  for (let i = 0; i + 1 < wall.length; i++) {
    const [a, c] = [wall[i]!, wall[i + 1]!];
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]);
    b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, (Math.atan2(c[0] - a[0], a[1] - c[1]) * 180) / Math.PI, () => {
      b.solid('Dockyard wall').paint(0x85503f, BRICK).box(0, 3, 0, 0.7, 4.2, d + 0.5, null).paint(0x6f6a62).gable(0, 7.2, 0, 1, 0.45, d + 0.5, 0x77695c, 0).solid(null);
    });
  }
  // Visitor centre: brick shed with metal roofs, and a glass hall.
  const vis = 'Visitor Centre';
  b.solid(vis).paint(0x8d4f3c, SASH, 3, 3);
  house(b, -21.8 - GATE.x, -308.4 - GATE.z, 49.7, 9.6, 30, 3, 6.6, { h: 2, hex: 0x59605f, pat: METAL });
  house(b, -14.4 - GATE.x, -301.4 - GATE.z, 49.7, 9.6, 28, 3, 6.6, { h: 2, hex: 0x59605f, pat: METAL });
  b.paint(0x8d4f3c, SASH, 2.6, 3.2);
  house(b, -9.8 - GATE.x, -293.6 - GATE.z, 41, 5.4, 34, 3, 10, { h: 0.7, hex: 0x50555a, kind: 'hip' });
  b.paint(0x4f7f86, GLASS, 1.6, 3.4).prism(shift([[-3.8, -279.4], [-16.3, -282.8], [-2.2, -294.6], [4.6, -286.5]], GATE.x, GATE.z), 3, 6.6, 0xb9c4c6).solid(null);
  // Jetty of HMS Warrior, with lamps in the balustrade.
  const jet = shift([[-48.0, -274.9], [-57.6, -270.1], [-61.1, -277.9], [-64.5, -279.2], [-100.9, -261.4], [-99.6, -258.7], [-108.4, -254.2], [-109.6, -256.7], [-141.2, -241.6], [-140.0, -239.2], [-149.1, -234.8], [-150.3, -237.3], [-198.1, -214.0], [-201.1, -219.9], [-49.8, -293.8], [-45.3, -297.4], [-39.6, -291.8], [-52.7, -285.3]], GATE.x, GATE.z);
  const line = shift([[-196, -219], [-64, -283]], GATE.x, GATE.z);
  jetty(b, jet, 3.4, 0x8b7d68, along([[line[0]![0], line[0]![1] + 2.4], [line[1]![0], line[1]![1] + 2.4]], 9).concat(along([[line[0]![0] - 1, line[0]![1] - 1.4], [line[1]![0] - 1, line[1]![1] - 1.4]], 9)));
  b.paint(0x2b2f33).rail([[line[0]![0] - 1.6, 3.4, line[0]![1] - 2.6], [line[1]![0], 3.4, line[1]![1] - 4]], 1.1, 2.2);
  for (const [x, z] of along([[line[0]![0] - 1, line[0]![1] - 2], [line[1]![0], line[1]![1] - 3.4]], 14)) lampPost(b, x, 3.4, z, 3.2, WARM);
  // Statue of Captain Scott in his sledging clothes.
  if (hi) {
    b.paint(0x8e8b84, STONE).box(13.5 - GATE.x, 3.5, -337.5 - GATE.z, 1.4, 1.8, 1.4);
    figure(b, 13.5 - GATE.x, 5.3, -337.5 - GATE.z, 200, 2.1);
  }
}

// ---------------------------------------------------------------- Boathouses
const BOAT = { x: 5, z: -400 };
function boathouses(b: Kit): void {
  const { hi } = b;
  const sage = 0xc9d2c3, roof = 0xdfe3df;
  const at = (x: number, z: number): P2 => [x - BOAT.x, z - BOAT.z];
  const five = 'Boathouse 5', seven = 'Boathouse 7';
  const [x5, z5] = at(4.6, -370.6);
  b.solid(five).paint(sage, BOARDS, 3, 0.26);
  house(b, x5, z5, 54.4, 21.6, 59.6, 3.5, 8.3, { h: 3.1, hex: roof, ridges: 2, pat: METAL }, [4.6, 6.8, 4.2]);
  house(b, ...at(8.6, -354.3), 54.4, 10, 17.4, 3.5, 8, { h: 3.2, hex: roof, pat: METAL }, [4.6, 6.8, 4]);
  b.solid(seven).paint(0xd7dbd2, BOARDS, 3, 0.26);
  house(b, ...at(-34.5, -425.3), 54.8, 38, 60, 3.3, 8.4, { h: 3.2, hex: 0xaab0ae, ridges: 4, pat: METAL }, [4.6, 7, 4.2]);
  // Piles under the two timber boathouses, in the mast pond.
  b.solid(null).paint(0x5b5146);
  for (const [px, pz] of [...along([at(-27, -362), at(21, -396.5)], 6), ...along([at(-1, -424), at(-13, -450)], 7), ...along([at(-1, -424), at(-22, -394)], 6)]) b.cyl(px, -3, pz, 0.35, 6.6, hi ? 6 : 3, 0.35, null);

  // Boathouse 6: yellow brick, three storeys, tall arches on the pond, blue glass stairs at the back.
  b.at(...([48.1 - BOAT.x, 0, -419.6 - BOAT.z] as P3), 73.2 - 90, () => {
    const six = 'Boathouse 6';
    b.solid(six).paint(STOCK_BRICK, SASH, 4.4, 4.4).box(0, 8, 0, 53, 11, 48, null).paint(STOCK_BRICK, ARCH, 5.9, 5.4).box(0, 2.5, 0, 53, 5.5, 48, null);
    b.paint(0xc8b48a).box(0, 18.4, 0, 53.8, 0.7, 48.8, 0x8f9391);
    for (const x of [-17.6, 0, 17.6]) b.hip(x, 19.1, 0, 17, 2.7, 46, 0x747b7d, 0, METAL);
    b.paint(0x3f7fb0, GLASS, 1.4, 3.6).light(0x7fc4ff, 0.7).cyl(20, 3.5, 26, 3.6, 17.5, hi ? 16 : 8, 3.6, 0xd5dadd).dark().solid(null);
    // Three great doors with green frames, towards the pond.
    for (const x of [-15, 0, 15]) {
      const g = (r: number, o: number, hex: number) => b.at(x, 2.6, -24.1 - o, 180, () => {
        const ring = Array.from({ length: 11 }, (_, i): P3 => [Math.cos((i / 10) * Math.PI) * r, 2.4 + Math.sin((i / 10) * Math.PI) * r, 0]);
        b.paint(hex);
        for (let i = 0; i + 1 < ring.length; i++) b.tri([0, 2.4, 0], ring[i]!, ring[i + 1]!);
        b.quad([-r, 0, 0], [r, 0, 0], [r, 2.4, 0], [-r, 2.4, 0]);
      });
      g(3.3, 0.05, 0xd8caa6);
      g(2.8, 0.1, 0x2f5a4a);
      g(2.3, 0.14, 0x1c2a2c);
    }
  });

  // Boathouse 4: white, large windows, a row of eight pointed roofs.
  const [x4, z4] = at(-76, -356.9);
  b.solid('Boathouse 4').paint(0xe9e9e4, GLASS, 3.4, 5.6).light(COOL, 0.15);
  b.paint(0x8fa0a6, GLASS, 3.4, 5.4);
  house(b, x4, z4, 51.2, 49.4, 55, 9, 20, { h: 3.7, hex: 0xc9cdcb, ridges: 8, pat: METAL });
  b.paint(0xecece6, SASH, 6, 5.6);
  house(b, x4, z4, 51.2, 49.8, 55.4, 1, 9.4, { hex: 0xecece6 });
  b.solid(null).dark();
  b.at(x4, 0, z4, 51.2, () => {
    b.paint(0xecece6);
    for (const y of [9.2, 14.4, 19.8]) for (const s of [-1, 1]) b.box(s * 24.8, y, 0, 0.5, 0.7, 55.6).box(0, y, s * 27.6, 49.8, 0.7, 0.5);
    // The gable ends are closed and white.
    for (const s of [-1, 1]) b.at(0, 0, 0, s > 0 ? 0 : 180, () => b.wall([-24.7, 27.66], [24.7, 27.66], 9, 20).paint(0x2a3338, GLASS, 3, 2.6).wall([-20, 27.7], [20, 27.7], 11, 13.6).paint(0xecece6));
  });
}

// ---------------------------------------------------------------- Semaphore Tower
const SEMA = { x: -201.7, z: -400 };
function semaphore(b: Kit): void {
  const { hi } = b;
  const label = 'Semaphore Tower';
  b.solid(label).paint(0x8f4a38, SASH, 3.2, 4);
  house(b, -180.6 - SEMA.x, -367.6 - SEMA.z, 148.8, 12.4, 56, 3, 23.4, { hex: 0x8c8f8d });
  house(b, -170 - SEMA.x, -361.4 - SEMA.z, 148.8, 12, 26, 3, 20, { hex: 0x8c8f8d });
  b.at(0, 0, 0, 148.8, () => {
    b.paint(0x8f4a38, SASH, 3.2, 4).box(0, 7.5, 0, 15.6, 18.4, 17.2, 0x8c8f8d).paint(PORTLAND, STONE, 1.4, 0.9).box(0, 3, 0, 16, 4.8, 17.6);
    for (const y of [7.6, 25.6]) b.paint(PORTLAND).box(0, y, 0, 16.6, 0.8, 18.2);
    // Tower: brick shaft, stone crown, look-out room with windows on all sides.
    b.paint(0x8f4a38, SASH, 3.8, 4.6).box(0, 26, 0, 7.6, 9.4, 7.6);
    b.light(COOL, 0.8).paint(PORTLAND, STONE).box(0, 35.2, 0, 8.6, 1.1, 8.6).paint(0x8fb4bf, GLASS, 1.4, 2.8).cyl(0, 36.3, 0, 3.5, 2.8, 8, 3.5).paint(WHITE).cyl(0, 39.1, 0, 3.9, 0.7, 8).cyl(0, 39.8, 0, 2.4, 1.2, 8, 1.2);
    b.solid(null).dark();
    b.rail([...Kit.ring(0, 0, 4.1, 8), Kit.ring(0, 0, 4.1, 8)[0]!].map(([x, z]): P3 => [x, 36.3, z]), 1.1, 1.6);
    mast(b, 0, 41, 0, 13, 0.16);
    b.paint(WHITE).bar([-3.4, 47, 0], [3.4, 47, 0], 0.16).bar([-2.2, 50, 0], [2.2, 50, 0], 0.13);
    if (hi) for (const s of [-1, 1]) b.line([s * 3.4, 47, 0], [0, 54, 0], 0xb0b4b6).line([s * 3.4, 47, 0], [0, 41, 0], 0xb0b4b6);
    b.flag(0.1, 51, 0, 3.8, 2.1, 120, whiteEnsign);
    b.lamp(0, 54.2, 0, 5, 0xff3020).lamp(0, 37.8, 0, 9, COOL);
    // Lion Gate: round arch of white stone through the block.
    for (const yaw of [90, -90]) b.at(0, 3, 0, yaw, () => {
      const arc = (r: number, i: number): P3 => [Math.cos((i / 10) * Math.PI) * r, 2.6 + Math.sin((i / 10) * Math.PI) * r, 8.15];
      b.paint(0x101214).quad([-2.2, 0, 8.12], [2.2, 0, 8.12], [2.2, 2.6, 8.12], [-2.2, 2.6, 8.12]);
      for (let i = 0; i < 10; i++) b.paint(0x101214).tri([0, 2.6, 8.12], arc(2.2, i), arc(2.2, i + 1)).paint(i % 2 ? 0xe6e0d0 : 0xcfc8b6).quad(arc(2.2, i), arc(3, i), arc(3, i + 1), arc(2.2, i + 1));
    });
  });
  if (hi) for (let i = 0; i < 7; i++) b.at(-180.6 - SEMA.x, 23.4, -367.6 - SEMA.z, 148.8, () => b.paint(0xa9adab).box(-2 + (i % 2) * 3, 0, -20 + i * 7, 2.6, 1.6, 3));
}

// ---------------------------------------------------------------- Great Storehouses
const STORE = { x: -153.9, z: -477.9 };
function storehouses(b: Kit): void {
  const { hi } = b;
  const brick = 0x8a4d3b;
  for (const [x, z, yaw, l, w, no] of [[-112.8, -413.8, 147.8, 59.4, 16.6, 11], [-153.9, -477.9, 147.4, 64.3, 16.1, 10], [-194.2, -542.5, 146.8, 58.5, 16.1, 9]] as const) {
    b.at(x - STORE.x, 0, z - STORE.z, yaw, () => {
      b.solid(`Storehouse ${no}`).dark();
      b.paint(brick, ARCH, 3.7, 4.4).box(0, 4.4, 0, w, 4.6, l, null).paint(brick, SASH, 3.7, 3.7).box(0, 9, 0, w, 7.6, l, null);
      b.hip(0, 16.6, 0, w, 3.6, l, SLATE, 0.4);
      b.solid(null).paint(0xd9d2c0).box(0, 8.9, 0, w + 0.3, 0.3, l + 0.3, null).box(0, 16.3, 0, w + 0.5, 0.45, l + 0.5, null);
      // Shallow pediments in the middle of the two long sides.
      for (const s of [-1, 1]) b.at(s * (w / 2 - 1), 0, 0, 90, () => b.paint(brick, SASH, 3.7, 3.7).box(0, 4.4, 0, 14.8, 12.4, 2.6, null).paint(0xd9d2c0).gable(0, 16.8, 0, 15.6, 2.7, 3, SLATE, 0.2));
      if (hi) for (const z0 of [-l / 2 + 6, l / 2 - 6]) b.paint(brick, BRICK).box(-2.5, 17.6, z0, 1.4, 4, 1).box(2.5, 17.6, z0, 1.4, 4, 1);
    });
  }
  // White timber clock tower of Storehouse 10.
  b.at(0, 0, 0, 147.4, () => {
    const label = 'Storehouse 10 clock tower';
    b.solid(label).light(0xfff0d8, 1).paint(WHITE, BOARDS, 1, 0.4).box(0, 17.5, 0, 5.2, 8.1, 5.2).paint(WHITE).box(0, 20.2, 0, 5.8, 0.35, 5.8).box(0, 25.6, 0, 6.3, 0.5, 6.3);
    clocks(b, 0, 23.1, 0, 2.6, 1.75, 0x2c4a7c);
    b.paint(WHITE).cyl(0, 26.1, 0, 2.3, 0.6, 8);
    columns(b, 0, 26.7, 0, 1.9, 8, 2.5, 0.32);
    b.cyl(0, 29.2, 0, 2.5, 0.45, 8);
    b.paint(0x7e8a93).dome(0, 29.65, 0, 2.15, 2, hi ? 14 : 8, 5);
    b.solid(null).paint(0xe0ac2c).cyl(0, 31.6, 0, 0.09, 3.4, 5).ball(0, 32.4, 0, 0.42, 8).bar([0, 34.3, -1.2], [0, 34.3, 1.1], 0.08, 0.5);
    b.lamp(0, 27.9, 0, 8, WARM);
  });
}

// ---------------------------------------------------------------- Portsmouth Harbour station
const HARD = { x: -30, z: -70 };
function station(b: Kit): void {
  const { hi } = b;
  const label = 'Portsmouth Harbour station';
  const s = (r: P2[]) => shift(r, HARD.x, HARD.z);
  // Pier deck on iron columns over the mud.
  const deck: P2[] = [[-123.6, -81.8], [-107.5, -90], [24, -129], [60, -125], [104, -112], [120, -82], [80, -78], [40, -80], [0, -74], [-60, -57], [-98.3, -41.8], [-88, 50], [-98.2, 51.7], [-113, 6.6], [-120, -30.6], [-114.9, -37.9]];
  jetty(b, s(deck), 4.9, 0x86817a, [], -3);
  const piles: P2[] = [];
  for (let x = -120; x < 30; x += 9) for (let k = 0; k < 5; k++) {
    const mid = -62 - (x + 111) * 0.3;
    if (x > -100 || k > 0) piles.push([x, mid - 20 + k * 10]);
  }
  for (let z = -30; z < 50; z += 9) piles.push([-117 + (z + 30) * 0.22, z], [-103 + (z + 30) * 0.2, z]);
  b.paint(0x4b4a46);
  for (const [x, z] of s(piles)) b.cyl(x, -4, z, 0.4, 8.6, hi ? 7 : 3, 0.4, null);
  // Ticket hall: white walls, red window frames, blue band with the name of the station.
  b.at(-111.1 - HARD.x, 0, -62.3 - HARD.z, 168.6, () => {
    b.solid(label).paint(0xe8e6de, SASH, 2.8, 3.6).box(0, 4.9, 0, 16.8, 5.2, 46.2, 0x9a9d9b).paint(0xd9dcda, RIBBON, 2.4, 2.4).box(0, 10.1, 0, 12, 2.5, 44, 0x8f9391).solid(null);
    b.paint(0x1c2c55).box(0, 9.4, 0, 17.4, 0.9, 46.8);
    b.at(0, 0, 0, 180, () => {
      b.paint(0x9c2b26).box(0, 4.9, 23.2, 9, 3, 0.3).paint(0x2a3338, GLASS, 1.5, 2.6).box(0, 5.1, 23.3, 8.2, 2.6, 0.3).paint(0xc9ccca).box(0, 8, 24.6, 11, 0.4, 3.4);
      b.paint(0x1c2c55).light(COOL, 1).box(0, 9.6, 23.8, 13, 2.3, 0.4).dark();
    });
    for (let i = 0; i < 5; i++) b.lamp(8.8, 8.4, -18 + i * 9, 5, COOL);
  });
  // Three curved platforms with canopies.
  const canopy = (path: P2[], w: number, train: number | null) => {
    const p = s(path);
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, c] = [p[i]!, p[i + 1]!];
      const d = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const yaw = (Math.atan2(c[0] - a[0], a[1] - c[1]) * 180) / Math.PI;
      b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, yaw, () => {
        b.solid(label).paint(0xb7b2a6).box(0, 4.6, 0, w * 0.8, 1.3, d + 1).solid(null);
        b.solid(label).paint(0xd8dad6).gable(0, 9.4, 0, w, 1.4, d + 0.4, 0x7f8886, 0, METAL).solid(null).paint(0xe3e4e0).box(0, 9.1, 0, w, 0.35, d + 0.4);
        if (hi) for (let k = -d / 2 + 3; k < d / 2; k += 8) b.paint(0x35563f).cyl(0, 5.9, k, 0.14, 3.4, 6).bar([-w * 0.42, 9, k], [0, 7.8, k], 0.12).bar([w * 0.42, 9, k], [0, 7.8, k], 0.12);
        for (let k = -d / 2 + 6; k < d / 2; k += 14) b.lamp(0, 8.7, k, 5, 0xfff2d6);
        if (train !== null && i < p.length - 1) {
          // Plain train, no operator colours.
          b.solid('Train').paint(0xd6d9da, RIBBON, 2, 3.4).box(train, 5, 0, 2.7, 3.3, d - 0.6, 0x767c80).solid(null).paint(0x34507a).box(train, 5, 0, 2.76, 0.9, d - 0.6);
        }
      });
    }
  };
  canopy([[-103, -82.5], [-62, -95.5], [-20, -108.5], [22, -121.5]], 11, null);
  canopy([[-103, -66], [-76, -74], [-49, -82], [-22, -90], [4, -97.5], [30, -103], [56, -106], [80, -105.5], [104, -102.5]], 7.4, -6.4);
  canopy([[-100, -52], [-50, -68.5], [0, -85], [40, -93], [80, -92.5], [115, -86.5]], 9, null);
  // Hall for the Isle of Wight boats, and floating pontoons.
  b.solid('Ferry terminal').paint(0xd3d6d4, RIBBON, 3, 2.6);
  house(b, -105 - HARD.x, -13 - HARD.z, 168.4, 13.5, 52, 4.9, 7.8, { h: 0.6, hex: 0xa9adab, kind: 'hip' });
  house(b, -94.6 - HARD.x, 30 - HARD.z, 168.4, 7.6, 42, 4.9, 9.6, { h: 1, hex: 0xa9adab, pat: METAL });
  b.solid(null);
}

/** Pontoons that rise and fall with the tide. */
function harbourPontoons(b: Kit): void {
  b.at(0, 0, 0, 80, () => {
    b.solid('Ferry pontoon').paint(0x4b4f52).box(0, -0.6, 0, 9.5, 1.7, 42, 0x8d8a80).paint(0xd6d8d5, RIBBON, 2.4, 2.4).box(1, 1.1, 4, 5, 2.6, 18, 0xb9bdba).solid(null);
    b.paint(0xc8b23a).rail([[-4.6, 1.1, -20.6], [-4.6, 1.1, 20.6]], 1, 2.4);
    b.paint(0x3e3a35);
    for (const z of [-22, 22]) b.cyl(4, -5, z, 0.7, 11, 8);
    for (const z of [-16, 0, 16]) b.lamp(0, 5, z, 5, COOL);
  });
}

// ---------------------------------------------------------------- Gosport ferry pier
const GOS = { x: -627, z: 160 };
function gosportPier(b: Kit): void {
  const s = (r: P2[]) => shift(r, GOS.x, GOS.z);
  jetty(b, s([[-653, 155], [-613.2, 158.6], [-614.3, 166.8], [-653, 163]]), 4.4, 0x8d8a80, s(along([[-650, 157], [-616, 160]], 8).concat(along([[-650, 162], [-616, 165]], 8))));
  // Covered walkway with a pale rounded roof.
  b.at(-634 - GOS.x, 0, 160.7 - GOS.z, 95, () => {
    b.solid('Gosport ferry pier').paint(0x3b6f5c, RIBBON, 3, 2.6).box(0, 4.4, 0, 5, 2.4, 37, null).paint(0xdfe5e2).gable(0, 6.8, 0, 6, 1.1, 38, 0xd6dedb, 0.1, METAL).solid(null);
    for (let i = 0; i < 5; i++) b.lamp(0, 6.4, -16 + i * 8, 5, COOL);
  });
}
function gosportPontoon(b: Kit): void {
  b.at(0, 0, 0, 5.6, () => {
    b.solid('Gosport ferry pontoon').paint(0x45494c).box(0, -0.6, 0, 10.6, 1.8, 59, 0x8d8a80).paint(0x2f7a5e, RIBBON, 2.4, 2.4).box(-1, 1.2, -4, 5.6, 2.5, 20, 0xe6ebe8).solid(null);
    b.paint(0xe6ebe8).box(-1, 3.7, -4, 7.2, 0.3, 22).paint(0x3e3a35);
    for (const [x, z] of [[-5.5, -27], [-5.5, 27], [5.6, -29.5], [5.6, 29.5]] as P2[]) b.cyl(x, -5, z, 0.75, 12, 8).paint(0xe6ebe8).cyl(x, 7, z, 0.8, 0.8, 8, 0.05).paint(0x3e3a35);
    b.paint(0xc8b23a).rail([[4.9, 1.2, -28], [4.9, 1.2, -9]], 1, 2.4).rail([[4.9, 1.2, 9], [4.9, 1.2, 28]], 1, 2.4);
    for (const z of [-24, -8, 8, 24]) b.lamp(2, 4.6, z, 5.5, COOL);
  });
}

// ---------------------------------------------------------------- Naval base: general shapes only
const GREY = 0xa6b0b4, DECK_GREY = 0x62696d;

/** Large flat-top with a ski jump and two islands. */
function carrier(b: Kit): void {
  const { hi } = b;
  const label = 'Warship';
  b.dark();
  const s = shape({ length: 272, beam: 39, keel: -3, rail: 13.5, water: 0.6, rake: [16, 6], bow: 0.34, stern: 0.14, transom: 0.86, lean: 1.06 });
  hull(b, s, [[0, 0.24, 0x5c3230], [0.24, 0.27, 0x202326], [0.27, 1, GREY, PLATES, 9, 4]], { deck: null, steps: 24 });
  hullSolids(b, s, label, 0.99, 8);
  // Overhanging flight deck, wider on the port side.
  const plan: P2[] = [[-17, -78], [-35, -58], [-37, 40], [-37, 118], [-29, 138], [31, 138], [37, 128], [37, -76], [18, -82]];
  b.solid(label).paint(GREY, PLATES, 8, 3).prism(plan, 14, 18, DECK_GREY).solid(null).paint(0x6e777b).cap(plan, 14, true);
  // Ramp: rises six metres over the last sixty.
  const ramp = [0, 0.25, 0.5, 0.75, 1].map((t): P3[] => {
    const [z, y, w] = [mix(-78, -139, t), 18 + 6 * t * t, mix(17.6, 14.5, t)];
    return [[w, y, z], [w * 0.86, mix(13, 17.5, t), z], [-w * 0.86, mix(13, 17.5, t), z], [-w, y, z]];
  });
  b.paint(GREY, PLATES, 8, 3).loft(ramp, { closed: false }).paint(DECK_GREY);
  for (let i = 0; i < 4; i++) b.quad(ramp[i]![3]!, ramp[i]![0]!, ramp[i + 1]![0]!, ramp[i + 1]![3]!);
  b.paint(GREY).quad(ramp[4]![1]!, ramp[4]![2]!, ramp[4]![3]!, ramp[4]![0]!);
  for (let i = 0; i < 4; i++) b.block([[-16, ramp[i]![0]![2]], [16, ramp[i]![0]![2]], [16, ramp[i + 1]![0]![2]], [-16, ramp[i + 1]![0]![2]]], 12, (ramp[i]![0]![1] + ramp[i + 1]![0]![1]) / 2, label);
  // Deck markings.
  b.paint(0xd9dcd8);
  b.quad([-6.4, 18.08, 130], [-5.6, 18.08, 130], [-5.6, 18.08, -76], [-6.4, 18.08, -76]);
  if (hi) for (let i = 0; i < 6; i++) b.lathe(-20, 100 - i * 30, [[5, 18.08], [4.4, 18.081]], 20);
  // Two islands: bridge forward, flying control aft, slim masts with radar.
  b.solid(label);
  for (const [z, first] of [[-49, true], [26, false]] as const) {
    b.paint(GREY, RIBBON, 3, 3.2);
    wedge(b, 26, z, 18, 27, [6.4, 13], [5.6, 11.5]);
    wedge(b, 26, z - (first ? 2 : 0), 27, 32.5, [5.4, 8.5], [4.8, 7.4]);
    b.paint(GREY, PLATES, 3, 3);
    wedge(b, 26, z + 2, 32.5, 47, [2.6, 3.4], [0.9, 1.2]);
    wedge(b, 26, z + 9.5, 27, 35.5, [2.9, 2.8], [2.4, 2]);
    b.paint(0x22262a).box(26, 35.5, z + 9.5, 4, 0.5, 3.4);
    b.paint(first ? 0x2f3437 : WHITE);
    if (first) b.box(26, 47, z + 2, 8, 3.4, 3).paint(0x8f999e);
    else b.ball(26, 48.6, z + 2, 2.1, 10);
    for (const [dx, y] of [[-4.6, 34], [4.4, 35]] as P2[]) b.paint(0xd8dcdc).ball(26 + dx, y, z - 4, 1.3, 8);
    mast(b, 26, 47, z + 4, 12, 0.22, GREY);
    b.lamp(26, 59, z + 4, 6, 0xff3020);
  }
  b.solid(null);
  // Aircraft lifts and boats in the side.
  for (const z of [-22, 62]) b.paint(0x747d81).box(37.4, 12, z, 0.8, 5, 24);
  for (let i = 0; i < 10; i++) for (const x of [-37.6, 37.6]) b.lamp(x, 14, 120 - i * 22, 5, 0xffe2b0);
  b.flag(26.4, 53, 32, 5, 2.8, 100, whiteEnsign);
}

/** Escort ship. The taller kind has a pyramid mast with a white ball on it. */
const escort = (length: number, beam: number, tall: boolean) => (b: Kit): void => {
  const label = 'Warship';
  const L = length / 2;
  b.dark();
  const s = shape({ length, beam, keel: -2.5, rail: 7.5, water: 0.5, sheer: [0, 3], rake: [11, 3], bow: 0.5, stern: 0.2, transom: 0.86, lean: 1.12 });
  hull(b, s, [[0, 0.29, 0x5c3230], [0.29, 0.33, 0x202326], [0.33, 1, GREY, PLATES, 6, 3]], { deck: DECK_GREY, deckAt: 0.97 });
  hullSolids(b, s, label, 0.98, 8);
  const w = beam / 2 - 0.9;
  b.solid(label).light(0xffe2b0, 0.12).paint(GREY, PLATES, 4, 3);
  wedge(b, 0, -L * 0.18, 7.2, 13.5, [w, L * 0.24], [w - 1.2, L * 0.215]);
  b.paint(GREY, RIBBON, 2, 3);
  wedge(b, 0, -L * 0.27, 13.5, 17.5, [w - 1.4, L * 0.1], [w - 2.4, L * 0.08]);
  b.paint(GREY, PLATES, 3, 3);
  if (tall) {
    wedge(b, 0, -L * 0.2, 17.3, 33, [4, 4.6], [1.6, 1.8]);
    b.paint(0xdfe3e2).ball(0, 35.6, -L * 0.2, 2.9, b.hi ? 14 : 8).block([[-2, -L * 0.2 + 2], [2, -L * 0.2 + 2], [2, -L * 0.2 - 2], [-2, -L * 0.2 - 2]], 33, 38.4);
    b.paint(GREY);
    wedge(b, 0, L * 0.24, 13, 24, [2.4, 2.8], [1.2, 1.4]);
    b.paint(0x2f3437).box(0, 24, L * 0.24, 7.5, 2.4, 2.2);
  } else {
    wedge(b, 0, -L * 0.17, 17.3, 28, [2.4, 2.8], [1.1, 1.3]);
    b.paint(0x2f3437).box(0, 28, -L * 0.17, 5, 1.6, 1.6).paint(GREY);
    wedge(b, 0, L * 0.16, 13, 20, [2, 2.4], [1.1, 1.2]);
    b.paint(0xdfe3e2).ball(0, 21.3, L * 0.16, 1.6, 8);
  }
  b.paint(GREY, PLATES, 3, 3);
  wedge(b, 0, L * 0.05, 12, 20, [3, 5], [2.4, 3.8]);
  b.paint(0x23272a).box(0, 20, L * 0.05, 3.6, 0.6, 5.6).paint(GREY, PLATES, 4, 3);
  wedge(b, 0, L * 0.4, 7.2, 13, [w, L * 0.17], [w - 1, L * 0.16]);
  // Landing deck and the gun on the bow.
  b.solid(null).paint(0xd9dcd8).lathe(0, L * 0.78, [[5.2, 7.62], [4.6, 7.63]], 20);
  b.paint(GREY).cyl(0, 8, -L * 0.62, 1.9, 1, 8, 1.7);
  wedge(b, 0, -L * 0.62, 9, 11.4, [1.6, 2.2], [0.9, 1.4]);
  b.bar([0, 10.3, -L * 0.64], [0, 11, -L * 0.64 - 7], 0.24);
  mast(b, 0, tall ? 38 : 29.5, -L * (tall ? 0.2 : 0.17), 6, 0.12, GREY);
  b.lamp(0, tall ? 44 : 35.6, -L * 0.19, 5, 0xff3020);
  for (let i = 0; i < 8; i++) for (const x of [-w, w]) b.lamp(x, 12, L * 0.5 - i * L * 0.13, 4, 0xffe2b0);
  mast(b, 0, 7.4, L - 1.6, 5, 0.07, GREY);
  b.flag(0.1, 10.4, L - 1.6, 3.4, 1.9, 60, whiteEnsign);
};

/** The small monitor from 1915 next to HMS Victory, in her black, white and blue disguise paint. */
function monitor(b: Kit): void {
  const label = 'HMS M33';
  // The dock is not cut out of the ground in the game, so the ship stands higher than the real one.
  b.at(0, 3.6, 0, 91, () => {
    const s = shape({ length: 53, beam: 9.4, keel: -4, rail: 1.2, water: -1.6, sheer: [0.2, 1], rake: [2, 1.5], bow: 0.35, stern: 0.25, transom: 0.4 });
    hull(b, s, [[0, 0.45, 0x5a3230], [0.45, 1, 0xd7dcdc]], { deck: 0x8c8574, deckAt: 0.97, steps: 18 });
    hullSolids(b, s, label, 0.97, 5);
    for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
      b.paint([0x1d2226, 0x4a6f8f, 0x1d2226][i % 3]!);
      const t = 0.08 + i * 0.1;
      patch(b, s, side, t, t + (i % 2 ? 0.045 : 0.06), 0.46, i % 2 ? 0.99 : 0.8, 0.04);
    }
    b.solid(label).paint(0x4a6f8f).box(0, 1, -5, 4.4, 5, 5, 0xc4c9c8).paint(0xd7dcdc, RIBBON, 1.4, 2.4).box(0, 6, -5, 5.4, 2.4, 4.4, 0x8b9091);
    b.paint(0x1d2226).cyl(0, 1, 3, 1, 8, 10, 0.95).solid(null);
    for (const [z, dir] of [[-16, -1], [15, 1]] as P2[]) b.paint(0xd7dcdc).box(0, 1.2, z, 3, 1.9, 2.4).paint(0x1d2226).bar([0, 2.6, z], [0, 3.3, z + dir * 5.6], 0.36);
    mast(b, 0, 8, -3, 14, 0.13, 0xc4c9c8);
  });
}

export const models: Model[] = [
  { id: 'hms-victory', x: -154.5, z: -621.5, size: 60, build: victory },
  { id: 'hms-warrior', x: -128.5, z: -230.6, size: 75, floats: true, build: warrior },
  { id: 'mary-rose', x: -111.6, z: -673.2, size: 45, build: maryRose },
  { id: 'victory-gate', ...GATE, size: 60, build: gate },
  { id: 'boathouses', ...BOAT, size: 80, build: boathouses },
  { id: 'semaphore-tower', ...SEMA, size: 60, build: semaphore },
  { id: 'storehouses', ...STORE, size: 90, build: storehouses },
  { id: 'harbour-station', ...HARD, size: 110, build: station },
  { id: 'harbour-pontoon', x: -127, z: -96, size: 30, floats: true, build: harbourPontoons },
  { id: 'gosport-ferry', ...GOS, size: 40, build: gosportPier },
  { id: 'gosport-pontoon', x: -605.3, z: 161, size: 35, floats: true, build: gosportPontoon },
  { id: 'carrier', x: -341, z: -1001, size: 150, floats: true, build: carrier },
  { id: 'destroyer', x: -322, z: -640, size: 80, floats: true, build: escort(150, 21, true) },
  { id: 'frigate', x: -95, z: -1212, size: 75, floats: true, build: (b) => void b.at(0, 0, 0, 90, () => escort(133, 16.5, false)(b)) },
  { id: 'hms-m33', x: -233.6, z: -625.9, size: 30, build: monitor },
];
