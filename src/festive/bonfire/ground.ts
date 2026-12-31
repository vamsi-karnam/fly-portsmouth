/**
 * What stands on the ground for one evening: the firing site on the promenade, and on the common a barrier, food stalls,
 * a small stage and a big wheel. The council announced a funfair, a night market and a stage; their places and shapes are
 * made up. All of it is one model of the landmark kit, so its light and its materials are the same as in the rest of the city.
 */
import type { WorldQuery } from '../../core/contracts';
import { BOARDS, BULBS, METAL, type Kit, type Model, type P3 } from '../../landmarks/kit';
import { PADS, padInland, place } from './programme';

const AT = place(40, 100);
/** Compass heading of the line from the site to the common, degrees. In this frame x runs along the promenade and -z inland. */
const HEADING = 50.26;

/** The crowd stands between this barrier and the path that crosses the common. Metres inland from the site. */
export const BARRIER = 64;
export const pathAt = (along: number): number => 183 - 0.39 * along;
/** Places of the stalls: metres along and inland. They look over the path to the sea. */
export const STALLS: readonly { along: number; inland: number }[] = Array.from({ length: 8 }, (_, i) => ({ along: -24 + i * 13.5, inland: pathAt(-24 + i * 13.5) + 15 + (i % 3) }));
export const STAGE = { along: 134, inland: 88 } as const;
const WHEEL = { along: 28, inland: 242 } as const;

const AWNINGS = [0xc23b2e, 0x2f6fb0, 0xe0a52a, 0x2f8a56, 0xb0407f, 0xe7e2d6] as const;
const PARTY = [0xff5a4a, 0xffc04a, 0x54e08a, 0x5aa8ff, 0xd07aff] as const;

/** A steel rack with a row of mortar tubes. */
function rack(b: Kit, tubes: number): void {
  const long = tubes * 0.26 + 0.2;
  b.paint(0x6d6f70, METAL, 0.3).box(0, 0, 0, long, 0.12, 0.55).box(0, 0.46, -0.24, long, 0.09, 0.06).box(0, 0.46, 0.24, long, 0.09, 0.06);
  b.paint(0x2c3136);
  for (let i = 0; i < tubes; i++) b.cyl((i - (tubes - 1) / 2) * 0.26, 0.06, 0, 0.085, 0.72, 7, 0.085, 0x0b0c0d);
}

/** One panel of a crowd barrier, 2.3 m long, along x. */
function panel(b: Kit): void {
  b.paint(0xa9afb3, METAL, 0.4).bar([-1.1, 1.08, 0], [1.1, 1.08, 0], 0.045).bar([-1.1, 0.2, 0], [1.1, 0.2, 0], 0.035);
  for (let i = 0; i < 6; i++) b.bar([-1.1 + i * 0.44, 0.2, 0], [-1.1 + i * 0.44, 1.08, 0], i % 5 ? 0.02 : 0.045);
  for (const x of [-0.9, 0.9]) b.bar([x, 0.04, -0.28], [x, 0.04, 0.28], 0.05);
}

function stall(b: Kit, i: number): void {
  const awning = AWNINGS[i % AWNINGS.length]!, warm = i % 2 ? 0xffd9a0 : 0xfff0d0;
  // A trailer with an open side, a counter and a striped roof edge. The open side looks along +z, to the sea.
  b.solid('Food stall').light(warm, 0.5).paint(awning, BOARDS, 0.6).box(0, 0.5, -1.2, 4.6, 0.75, 2.2).solid(null);
  b.paint(0x23262a).box(-1.4, 0, -1.2, 0.7, 0.5, 1.9).box(1.4, 0, -1.2, 0.7, 0.5, 1.9);
  b.light(warm, 1.2).paint(0xe6d3b0).wall([-2.2, -2.2], [2.2, -2.2], 1.25, 2.7);
  b.light(warm, 0.9).paint(0xd8cdb8).wall([-2.24, -0.2], [-2.24, -2.2], 1.25, 2.7).wall([2.24, -2.2], [2.24, -0.2], 1.25, 2.7);
  // The outside of the walls, a little lit by the lamps next door.
  b.light(warm, 0.12).paint(0xd9d4c6, BOARDS, 0.5).wall([2.28, -2.28], [-2.28, -2.28], 1.25, 2.7).wall([-2.28, -2.28], [-2.28, -0.2], 1.25, 2.7).wall([2.28, -0.2], [2.28, -2.28], 1.25, 2.7).dark();
  b.paint(0xc8ccd0, METAL).box(0, 1.25, -0.15, 4.6, 0.07, 0.5);
  // Boxes and pots on the counter, and a person who sells.
  for (let k = 0; k < 4; k++) b.paint([0xd9b36a, 0xc9463a, 0xe8e2d2, 0x8a5a32][(k + i) % 4]!).box(-1.7 + k * 1.05, 1.32, -0.2, 0.34, 0.16 + 0.1 * ((k + i) % 2), 0.28);
  b.paint(0xf4f4f0).cyl(0.4 - (i % 3) * 0.5, 0.6, -1.1, 0.24, 1.2, 7, 0.17).paint(0xb98463).ball(0.4 - (i % 3) * 0.5, 1.98, -1.1, 0.13, 7);
  b.solid('Food stall').light(warm, 0.35).paint(0xeeeae0).box(0, 2.7, -1.2, 4.7, 0.14, 2.3).solid(null);
  // Awning in stripes.
  for (let k = 0; k < 10; k++) {
    const x = -2.3 + k * 0.46;
    b.light(warm, 1.1).paint(k % 2 ? awning : 0xf4efe4);
    b.quad([x, 2.42, 1.2], [x + 0.46, 2.42, 1.2], [x + 0.46, 2.82, -0.05], [x, 2.82, -0.05]);
    b.quad([x + 0.46, 2.4, 1.2], [x, 2.4, 1.2], [x, 2.8, -0.05], [x + 0.46, 2.8, -0.05]);
    b.quad([x, 2.2, 1.21], [x + 0.46, 2.2, 1.21], [x + 0.46, 2.42, 1.2], [x, 2.42, 1.2]);
  }
  b.light(0xffffff, 1.6).paint(0xffffff, BULBS, 0.28, 0.3).box(0, 2.95, -0.1, 4.4, 0.3, 0.06);
  b.dark();
  for (const x of [-1.5, 0, 1.5]) b.lamp(x, 2.45, -0.5, 1.1, warm);
  b.lamp(0, 1.6, 1.6, 4.5, i % 2 ? 0x42301a : 0x3a3020);
}

function stage(b: Kit): void {
  // The open side looks along +z. Deck, back cloth, roof on four towers and a band of lamps.
  b.solid('Stage').paint(0x24272b).box(0, 0, 0, 11, 1.2, 7, 0x3a342e).solid(null);
  b.light(0x8a4dff, 1.7, 1, 6, 0.5).paint(0x3a3f55).wall([-5.3, -3.3], [5.3, -3.3], 1.2, 6);
  b.light(0xff5aa8, 1.1, 1, 6, 0.3).wall([-5.3, 3.3], [-5.3, -3.3], 1.2, 6).light(0x4aa0ff, 1.1, 1, 6, 0.3).wall([5.3, -3.3], [5.3, 3.3], 1.2, 6);
  b.dark().paint(0x1d2024).wall([5.36, -3.36], [-5.36, -3.36], 1.2, 6).wall([-5.36, -3.36], [-5.36, 3.3], 1.2, 6).wall([5.36, 3.3], [5.36, -3.36], 1.2, 6);
  b.paint(0x8d9297, METAL, 0.4);
  for (const x of [-5.4, 5.4]) for (const z of [-3.4, 3.4]) b.box(x, 0, z, 0.32, 6.4, 0.32);
  b.solid('Stage').paint(0x16181b).box(0, 6.4, 0, 11.6, 0.35, 7.6).solid(null);
  b.paint(0x9aa0a5, METAL, 0.3).bar([-5.4, 5.9, 3.5], [5.4, 5.9, 3.5], 0.3);
  for (let i = 0; i < 9; i++) b.lamp(-4.8 + i * 1.2, 5.65, 3.7, 1.5, PARTY[i % 5]!);
  // Loudspeakers, and a band: drums, keys and two at the front.
  for (const x of [-6.6, 6.6]) b.solid('Loudspeaker').paint(0x121416).box(x, 0, 2.6, 1.4, 4.2, 1.2).solid(null);
  b.light(0xffd0a0, 0.7);
  for (const [x, z, hex] of [[-2.2, 1.2, 0xb8352c], [1.6, 1.4, 0x2b5f9a], [0.2, -1.6, 0xd9d4c8], [-4, -0.6, 0x3b7a52]] as const) {
    b.paint(0x1b1d22).box(x, 1.2, z, 0.34, 0.85, 0.24).paint(hex).cyl(x, 2.0, z, 0.2, 0.62, 7, 0.17).paint(0xb98463).ball(x, 2.78, z, 0.13, 7);
  }
  b.paint(0xc0392b).cyl(0.2, 1.2, -0.9, 0.42, 0.6, 9).paint(0xd8c06a, METAL).cyl(-0.6, 2.05, -1, 0.3, 0.02, 9).cyl(1, 2.05, -1, 0.3, 0.02, 9);
  b.paint(0x17191c).box(-3.6, 2.05, -0.1, 1.3, 0.12, 0.4).bar([-2.2, 1.2, 1.65], [-2.2, 2.65, 1.65], 0.03).bar([1.6, 1.2, 1.85], [1.6, 2.65, 1.85], 0.03);
  b.dark().lamp(0, 3.6, 1, 9, 0x5a3078);
}

function wheel(b: Kit): void {
  const R = 10.5, hub = 12.4, seats = 12;
  b.light(0xffffff, 0.35).paint(0xdfe3e6, METAL, 0.6);
  for (const z of [-1.7, 1.7]) for (const x of [-5, 5]) b.bar([x, 0, z * 1.5], [0, hub, z], 0.34);
  b.solid('Big wheel').paint(0x31506e, BOARDS, 0.5).box(0, 0, 0, 11, 0.7, 5.4).solid(null);
  b.solid('Ticket office').light(0xffe0a8, 1.6).paint(0xd9a441).box(7.6, 0, 1.4, 1.8, 2.4, 1.8, 0xb03a30).solid(null).dark();
  b.lamp(7.6, 2.8, 2.4, 2.4, 0xffd9a0);
  b.solid('Big wheel').block([[-2, 1], [2, 1], [2, -1], [-2, -1]], hub - 9, hub + 9).solid(null);
  b.mover(0, hub, 0, (k) => {
    k.light(0xffffff, 0.5).paint(0xe9edf0, METAL, 0.5).cyl(0, -0.6, 0, 0.7, 1.2, 10);
    for (const z of [-1.1, 1.1]) for (let i = 0; i < 24; i++) {
      const p = (n: number, r: number): P3 => [Math.sin((n / 24) * Math.PI * 2) * r, Math.cos((n / 24) * Math.PI * 2) * r, z];
      k.light(PARTY[(i >> 1) % 5]!, 1.3).bar(p(i, R), p(i + 1, R), 0.14);
      if (i % 2 === 0) k.light(0xffffff, 0.8).bar([0, 0, z], p(i, R), 0.1);
      k.lamp(...p(i, R), 1.15, PARTY[(i >> 1) % 5]!);
      if (i % 2 === 0) k.lamp(...p(i, R * 0.62), 0.8, 0xfff2d8);
    }
    // Closed round cabins look the same from below, so they can turn with the wheel.
    for (let i = 0; i < seats; i++) {
      const a = ((i + 0.5) / seats) * Math.PI * 2, x = Math.sin(a) * R, y = Math.cos(a) * R;
      k.light(0xffe6c0, 0.55).paint([0xc8372d, 0xe0a52a, 0x2f6fb0, 0x2f8a56][i % 4]!).ball(x, y, 0, 0.98, 10).light(0xfff0d0, 2).paint(0xf4ecd8).bar([x, y, -1.02], [x, y, 1.02], 0.9);
    }
    k.dark();
  }, (target, t) => void (target.rotation.z = -t * 0.16));
}

/** All of it, as three models: small parts can be joined between two pictures. The ground of the city gives the heights. */
export function fair(world: WorldQuery): Model[] {
  type Put = (along: number, inland: number, turn: number, draw: () => void) => void;
  const model = (id: string, build: (b: Kit, on: Put) => void): Model => ({
    id, ...AT, size: 170,
    build: (b) => build(b, (along, inland, turn, draw) => {
      const p = place(along, inland);
      b.at(p.x - AT.x, world.groundHeight(p.x, p.z), p.z - AT.z, HEADING + turn, draw);
    }),
  });
  return [
    model('firing-site', (b, on) => {
      for (const pad of PADS) {
        const inland = padInland(pad);
        for (const [dx, dz, tubes] of [[-1.7, -0.9, 6], [1.2, -0.9, 5], [-1.2, 0.6, 5], [1.6, 0.6, 6]] as const) on(pad + dx, inland + dz, 0, () => rack(b, tubes));
        on(pad, inland - 2, 0, () => void b.paint(0x7a5b34, BOARDS, 0.3).box(0, 0, 0, 1.1, 0.7, 0.7));
      }
      // The control desk of the crew, with one small work lamp.
      on(33, 1.4, 0, () => void b.paint(0x2b2f33).box(0, 0, 0, 1.5, 0.85, 0.7).light(0xff8a3a, 0.8).paint(0x40464c).box(0, 0.85, 0, 0.7, 0.35, 0.3).dark().lamp(0, 1.5, 0, 1.6, 0xff9a50));
      for (let a = -36; a <= 36.1; a += 2.4) on(a, 3.2, 0, () => panel(b));
      for (const [a, from] of [[-37.4, -5], [37.4, -3.6]] as const) for (let d = from; d < 3; d += 2.4) on(a, d, 90, () => panel(b));
      for (let a = -26; a <= 122; a += 2.4) on(a, BARRIER, 0, () => panel(b));
    }),
    model('night-market', (b, on) => {
      // The stalls, and before them a string of lamps on poles.
      STALLS.forEach((p, i) => {
        on(p.along, p.inland, 0, () => stall(b, i));
        on(p.along, p.inland - 5, 0, () => void b.paint(0x55504a).cyl(0, 0, 0, 0.06, 4.7, 5));
        const q = STALLS[i + 1];
        if (!q) return;
        const turn = (Math.atan2(q.inland - p.inland, q.along - p.along) * 180) / Math.PI, long = Math.hypot(q.along - p.along, q.inland - p.inland) / 8;
        const y = (u: number): number => 4.6 - 1.1 * Math.sin(Math.PI * u);
        for (let k = 0; k < 8; k++) {
          const u = k / 8;
          on(p.along + (q.along - p.along) * u, p.inland + (q.inland - p.inland) * u - 5, -turn, () => void b.paint(0x1c1c1e).bar([0, y(u) + 0.08, 0], [long, y(u + 0.125) + 0.08, 0], 0.025).lamp(0, y(u), 0, 0.6, PARTY[(i + k) % 5]!));
        }
      });
    }),
    model('funfair', (b, on) => {
      on(STAGE.along, STAGE.inland, 90, () => stage(b));
      on(WHEEL.along, WHEEL.inland, 0, () => wheel(b));
    }),
  ];
}
