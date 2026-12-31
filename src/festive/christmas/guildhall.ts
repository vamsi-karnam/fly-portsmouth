/**
 * The ice rink in Guildhall Square: a clear marquee between the steps of the Guildhall and Queen Victoria, its ridge
 * parallel to the front. The real one covers about 45 x 25 m. Here 34 x 22 m fit between the steps, the Civic Offices,
 * the two statues and the poster, so the ice has about 530 m2 instead of 646 m2.
 */
import { METAL, mix, type P3 } from '../../landmarks/kit';
import { Rng } from '../../core/rng';
import { type Decor, WHITE } from './decor';
import { ICE } from './light';
import type { Place } from './place';

const O = { x: 1025, z: -178 };
/** In the frame of the Guildhall (looking along 110 degrees): middle of the tent, metres to its right and before it. */
const TENT = { right: -8, front: 62.3, w: 34, d: 22 };
export const EAVES = 3, RIDGE = 6.6;
const BAYS = 7;
/** Opening hours of the rink. */
const FIRST = 9, LAST = 21.25;

const PURPLE = 0x8a3cff, PINK = 0xff3fae, BLUE = 0x3a6cff;

/** Person on skates who leans forward a little. s = size. */
function skater(k: Decor, coat: number, legs: number, hat: number, s: number): void {
  k.at(0, 0, 0, 0, () => {
    k.paint(legs).bar([-0.12 * s, 0.1, 0.12 * s], [-0.06 * s, 0.85 * s, 0], 0.15 * s).bar([0.16 * s, 0.1, -0.24 * s], [0.06 * s, 0.85 * s, 0], 0.15 * s);
    k.paint(0x2f6fe0).box(-0.12 * s, 0.02, 0.1 * s, 0.11, 0.12, 0.28).box(0.16 * s, 0.02, -0.26 * s, 0.11, 0.12, 0.28);
    k.paint(coat).lathe(0, 0, [[0.17 * s, 0.76 * s], [0.22 * s, 1.05 * s], [0.21 * s, 1.36 * s], [0.07 * s, 1.47 * s]], 8);
    k.bar([-0.22 * s, 1.34 * s, 0], [-0.5 * s, 1.05 * s, -0.2 * s], 0.1 * s).bar([0.22 * s, 1.34 * s, 0], [0.42 * s, 1.02 * s, 0.16 * s], 0.1 * s);
    k.paint(0xd9a07e).ball(0, 1.6 * s, 0, 0.12 * s, 8).paint(hat).lathe(0, 0, [[0.135 * s, 1.62 * s], [0.1 * s, 1.77 * s], [0.01, 1.82 * s]], 8);
  }, -7);
}

/** Black and white penguin that children hold. */
function penguin(k: Decor): void {
  k.paint(0x17191c).lathe(0, 0, [[0.2, 0.02], [0.26, 0.25], [0.2, 0.62], [0.17, 0.8], [0.1, 0.95], [0.01, 1]], 10);
  k.paint(0xf2f2ee).at(0, 0, -0.06, 0, () => k.lathe(0, 0, [[0.1, 0.06], [0.215, 0.26], [0.15, 0.6]], 8, { from: -60, to: 60 }));
  k.paint(0xf0a020).bar([0, 0.82, -0.15], [0, 0.8, -0.26], 0.06).paint(0x17191c).bar([-0.3, 0.72, 0.12], [0.3, 0.72, 0.12], 0.05);
}

const { w, d } = TENT, hw = w / 2, hd = d / 2;
/** Size of the ice and its middle along the tent. */
const iw = w - 4.6, id = d - 3.8, ix = 1.4;
const hues = [PURPLE, BLUE, PINK];

/** Runs fn in the frame of the tent: its middle, on its floor. */
function inside(b: Decor, fn: () => void): void {
  b.at(O.x - 1080, 0, O.z + 165, 110, () => {
    const mid = b.world(TENT.right, 0, -TENT.front);
    // The floor is level. The square falls 0.6 m across it, and the base plate hides the gap.
    b.foot = b.floor(mid[0], mid[2]) + 0.28;
    b.at(TENT.right, b.foot, -TENT.front, 0, fn);
  });
}

function marquee(b: Decor): void {
  b.paint(0xd4d6d8).box(0, -0.9, 0, w + 0.3, 0.9, d + 0.3, 0x8a8078);
  // Ice, with the boards round it.
  const cols = 6, rows = 4;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const [x0, x1] = [ix - iw / 2 + (i / cols) * iw, ix - iw / 2 + ((i + 1) / cols) * iw];
    const [z0, z1] = [-id / 2 + (j / rows) * id, -id / 2 + ((j + 1) / rows) * id];
    b.paint(0xe4eef4, ICE, 1).light(PURPLE, 0.8).quad([x0, 0.05, z1], [x1, 0.05, z1], [x1, 0.05, z0], [x0, 0.05, z0], [x0, z1, x1, z0]);
  }
  b.light(PURPLE, 0.7).paint(0xf4f6f7);
  for (const s of [-1, 1]) {
    b.box(ix, 0, (s * id) / 2, iw + 0.2, 1.05, 0.1, 0xc58a4c).box(ix + (s * iw) / 2, 0, 0, 0.1, 1.05, id, 0xc58a4c);
  }
  // White frame: posts, rafters, purlins.
  b.light(0xb48cff, 0.75, 0, 7, 0.55).paint(0xeef0f1);
  const thick = b.hi ? 0.16 : 0.24;
  for (let i = 0; i <= BAYS; i++) {
    const x = -hw + (i / BAYS) * w;
    for (const s of [-1, 1]) b.bar([x, 0, s * hd], [x, EAVES, s * hd], thick).bar([x, EAVES, s * hd], [x, RIDGE, 0], thick * 0.9, thick * 1.2);
    if (b.hi && i && i < BAYS) b.bar([x, EAVES + 1.6, -hd * 0.55], [x, EAVES + 1.6, hd * 0.55], 0.07);
  }
  for (const [z, h] of [[-hd, EAVES], [hd, EAVES], [0, RIDGE], [-hd / 2, (EAVES + RIDGE) / 2], [hd / 2, (EAVES + RIDGE) / 2]] as const) b.bar([-hw, h, z], [hw, h, z], thick * 0.7);
  if (b.hi) for (const s of [-1, 1]) b.bar([-hw, 1.1, s * hd], [hw, 1.1, s * hd], 0.06);
  // Clear skin: roof and long walls. The ends are solid white, one with the way in.
  for (let i = 0; i < BAYS; i++) {
    const [x0, x1] = [-hw + (i / BAYS) * w, -hw + ((i + 1) / BAYS) * w];
    for (const s of [-1, 1]) {
      b.pane([x0, 0, s * hd], [x1, 0, s * hd], [x1, EAVES, s * hd], [x0, EAVES, s * hd]);
      b.pane([x0, EAVES, s * hd], [x1, EAVES, s * hd], [x1, RIDGE, 0], [x0, RIDGE, 0]);
    }
  }
  b.light(0x9a6cff, 0.55, 0, 7, 0.3).paint(0xf0f1f2, METAL, 2.2);
  const end = (x: number, s: number): void => {
    const p = (z: number, h: number): P3 => [x, h, z];
    const [l, r] = [s * hd, -s * hd];
    b.quad(p(l, 0), p(r, 0), p(r, EAVES), p(l, EAVES)).tri(p(l, EAVES), p(r, EAVES), p(0, RIDGE));
  };
  end(-hw - 0.02, -1); end(-hw + 0.03, 1); end(hw + 0.02, 1); end(hw - 0.03, -1);
  b.light(WHITE, 1.4).paint(0x3a4a5c).box(hw + 0.02, 0, 0, 0.12, 2.5, 4.2).paint(0xeef0f1).box(hw + 0.9, 2.55, 0, 2, 0.14, 5);
  for (const z of [-2.3, 2.3]) b.bar([hw + 1.8, 0, z], [hw + 1.8, 2.6, z], 0.12);
  if (b.hi) b.paint(0x7a4bd0).box(hw + 1.85, 2.7, 0, 0.08, 0.7, 4.6);
  b.dark();
  // Solids: walls, and the roof in steps. The gull can sit on the ridge.
  const label = 'Ice rink';
  b.block([[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]], -1, EAVES, label);
  for (const f of [0.78, 0.55, 0.33, 0.12]) b.block([[-hw, hd * f], [hw, hd * f], [hw, -hd * f], [-hw, -hd * f]], EAVES - 0.5, mix(RIDGE, EAVES, f) + 0.05, label);
  b.block([[hw, 2.5], [hw + 1.9, 2.5], [hw + 1.9, -2.5], [hw, -2.5]], -1, 2.7, label);
  // White strings under the roof, and coloured light on the ice.
  for (let i = 0; i < BAYS; i++) {
    const x = -hw + ((i + 0.5) / BAYS) * w;
    for (const s of [-1, 1]) b.string([x, RIDGE - 0.25, 0], [x, EAVES + 0.15, s * (hd - 0.3)], 0.45, 0.36, 0xf4f0ff, { size: 0.3, day: 0.3 });
  }
  for (const s of [-1, 1]) for (const h of [0, 0.5]) b.string([-hw, mix(EAVES, RIDGE, h) - 0.1, s * hd * (1 - h)], [hw, mix(EAVES, RIDGE, h) - 0.1, s * hd * (1 - h)], 0.05, 0.6, WHITE, { size: 0.3, wire: null });
  const rng = new Rng(9);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const hex = hues[(i + (s > 0 ? 1 : 0)) % 3]!;
    b.disc(ix - iw * 0.4 + i * iw * 0.2, 0.09, s * id * 0.25, 5.2, hex, 0.5 + rng.next() * 0.15);
    b.bulb(ix - iw * 0.4 + i * iw * 0.2, EAVES + 0.2, s * (hd - 0.6), hex, { size: 1.5 }).bulb(ix - iw * 0.4 + i * iw * 0.2, 1.6, s * id * 0.3, hex, { size: 7 });
  }
  b.pool(hw + 4, 0, 5, WHITE, 0.25);
}

function skaters(b: Decor): void {
  if (!b.hi) return;
  // Skaters go round in two rings. The outer one is slow.
  const coats = [0xb3202a, 0x2d5fa8, 0xe0a020, 0x3a7a4a, 0x6a3a8a, 0xd8d2c4, 0x1f6a78, 0xc85a8a];
  const ring = (name: string, r: number, n: number, seed: number): void => void b.turns(name, ix, 0.07, 0, (k) => {
    const own = new Rng(seed);
    for (let i = 0; i < n; i++) {
      const a = ((i + own.next() * 0.5) / n) * Math.PI * 2, o = r + own.next() * 1.4 - 0.7;
      const child = own.next() < 0.3;
      // They look along the ring, clockwise from above.
      k.at(Math.sin(a) * o, 0, -Math.cos(a) * o, (a * 180) / Math.PI + 90, () => {
        k.light(hues[i % 3]!, 0.7);
        skater(k, coats[(i * 3 + seed) % 8]!, [0x24324a, 0x1b1d20, 0x4a5a70][i % 3]!, coats[(i * 5 + 2) % 8]!, child ? 0.7 : 0.97);
        if (child) k.at(0, 0, -0.62, 0, () => penguin(k));
      });
    }
  });
  ring('outer', 7.4, 11, 3);
  ring('inner', 4.4, 6, 5);
  for (const [x, z] of [[ix + 11.5, 4], [ix - 11.8, -5.5]] as const) b.at(x, 0.05, z, 200, () => penguin(b));
  b.paint(0x8a5a34);
  for (const s of [-1, 1]) b.box(ix, 0, s * (id / 2 + 0.75), iw * 0.8, 0.45, 0.35);
  for (let i = 0; i < 2; i++) b.dark().light(0x9a6cff, 0.4).fir(-hw + 1.1, 0, (i ? 1 : -1) * 7.5, 2.3, 0.6, 60 + i, { rows: 9, label: 'Ice rink' });
}

/** Ground of the marquee with room for a person beside it, as x, z of the game frame. */
const ground = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).flatMap(([i, j]) => {
  const a = (110 * Math.PI) / 180, side = TENT.right + i * (TENT.w / 2 + 0.6), ahead = TENT.front + j * (TENT.d / 2 + 0.6);
  return [O.x + Math.cos(a) * side + Math.sin(a) * ahead, O.z + Math.sin(a) * side - Math.cos(a) * ahead];
});

/** Seconds of skating. */
let turn = 0;

export const guildhall: Place = {
  id: 'guildhall-square', x: 1080, z: -165, size: 30, shut: ground,
  parts: [(b) => inside(b, () => marquee(b)), (b) => inside(b, () => skaters(b))],
  move(_far, near, dt, { env, quality }) {
    if (!near) return;
    turn += dt;
    const open = env.hours >= FIRST && env.hours < LAST && quality.level !== 'low';
    for (const [name, seconds] of [['outer', 21], ['inner', 13]] as const) {
      const ring = near.turners.get(name);
      if (!ring) continue;
      ring.visible = open;
      ring.rotation.y = (ring.userData.yaw ??= ring.rotation.y) - (turn * Math.PI * 2) / seconds;
    }
  },
};
