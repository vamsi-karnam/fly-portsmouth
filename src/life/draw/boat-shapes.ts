/**
 * Boats. The origin is on the water line in the middle of the boat, -z is the bow. They are made of a shell with
 * coloured bands, boxes, and window panes that light up after dusk. No boat has the colours or the name of a company.
 *
 * Movements: the wing bones turn the propellers of the hovercraft, the "steered" bone turns the radar and the sails.
 */
import { BOATS, type BoatModel } from '../sim/boats';
import { BONE, ROLE, Shape } from './shape';

type V = readonly [number, number, number];
const WHITE = 0xf1f2ee, GREY = 0xb9bfc0, DECK = 0x8f978f, DARK = 0x1b2024, BLACK = 0x141618, WOOD = 0x9a7448, ORANGE = 0xe2622a, WARM = 0xffd9a0, RED = 0x7d2f2b;

/** One cross section of a hull: z at the deck and at the water, half width at the water and at the deck, height of the deck. */
type Station = readonly [zTop: number, zLow: number, low: number, deck: number, top: number];
/** Coloured band of the shell between two shares of its height. */
type Band = readonly [from: number, to: number, ink: number, role?: number];
const KEEL = -0.5;

function shell(s: Shape, x: number, st: readonly Station[], bands: readonly Band[], deckInk: number, deckDrop = 0.02, keel = KEEL): void {
  const at = ([zt, zl, low, deck, top]: Station, k: number): V => {
    // The side bends outwards above the water.
    const y = keel + (top - keel) * k, e = k ** 1.4;
    return [low + (deck - low) * e, y, zl + (zt - zl) * k];
  };
  for (const [a, b, ink, role] of bands) {
    s.ink(ink, role ?? ROLE.plain);
    // Right and left side of the shell. "x" moves a whole hull of a catamaran.
    for (const side of [1, -1] as const) {
      const rings = st.map((p) => [at(p, a), at(p, (a + b) / 2), at(p, b)].map(([px, y, z]): V => [x + px * side, y, z]));
      s.loft(side > 0 ? rings : rings.map((r) => [...r].reverse()), [false, false], false);
    }
    for (const [p, look] of [[st[0]!, -1], [st[st.length - 1]!, 1]] as const) {
      const [l, u] = [at(p, a), at(p, b)];
      if (u[0] < 0.1) continue;
      if (look > 0) s.quad([x - l[0], l[1], l[2]], [x + l[0], l[1], l[2]], [x + u[0], u[1], u[2]], [x - u[0], u[1], u[2]]);
      else s.quad([x + l[0], l[1], l[2]], [x - l[0], l[1], l[2]], [x - u[0], u[1], u[2]], [x + u[0], u[1], u[2]]);
    }
  }
  s.ink(deckInk);
  for (let i = 0; i + 1 < st.length; i++) {
    const p = st[i]!, q = st[i + 1]!;
    s.quad([x - q[3] * 0.97, q[4] - deckDrop, q[0]], [x + q[3] * 0.97, q[4] - deckDrop, q[0]], [x + p[3] * 0.97, p[4] - deckDrop, p[0]], [x - p[3] * 0.97, p[4] - deckDrop, p[0]]);
  }
}

/** Stations for a normal bow and a flat stern. */
function plan(length: number, width: number, top: [bow: number, middle: number, stern: number], rake: number, sharp: number, stern: number, n: number): Station[] {
  const out: Station[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, z = (f - 0.5) * length;
    const fore = Math.min(1, f / sharp), aft = Math.min(1, (1 - f) / 0.3);
    const wide = Math.sin((fore * Math.PI) / 2) ** 0.8 * (stern + (1 - stern) * Math.sin((aft * Math.PI) / 2));
    const h = f < 0.5 ? top[1] + (top[0] - top[1]) * (1 - f * 2) ** 1.7 : top[1] + (top[2] - top[1]) * (f * 2 - 1);
    out.push([z, z + rake * (1 - f) ** 3, (width / 2) * wide * (0.62 + 0.32 * Math.min(1, f * 1.8)), Math.max(0.03, (width / 2) * wide ** 0.75), h]);
  }
  return out;
}

/** Row of panes on both sides, a little outside the wall. */
function panes(s: Shape, x: number, y0: number, y1: number, z0: number, z1: number, n: number, gap: number, ink = WARM, lean = 0): void {
  s.ink(ink, ROLE.cabin);
  const w = (z1 - z0) / n;
  s.both((t) => {
    for (let i = 0; i < n; i++) t.quad([x, y0, z0 + (i + 1) * w - gap], [x, y0, z0 + i * w + gap], [x - lean, y1, z0 + i * w + gap], [x - lean, y1, z0 + (i + 1) * w - gap]);
  });
}
/** Panes that look forward (-1) or aft (1). */
function front(s: Shape, x: number, y0: number, y1: number, z: number, look: 1 | -1, n: number, gap: number, lean = 0, ink = WARM): void {
  s.ink(ink, ROLE.cabin);
  const w = (x * 2) / n;
  for (let i = 0; i < n; i++) {
    const a = -x + i * w + gap, b = -x + (i + 1) * w - gap;
    if (look > 0) s.quad([a, y0, z], [b, y0, z], [b, y1, z - lean], [a, y1, z - lean]);
    else s.quad([b, y0, z], [a, y0, z], [a, y1, z + lean], [b, y1, z + lean]);
  }
}
function rail(s: Shape, x: number, y: number, z0: number, z1: number, n: number, ink = 0xe6e9e6, high = 1): void {
  s.ink(ink).both((t) => {
    t.bar([x, y + high, z0], [x, y + high, z1], 0.028, 0.028, 3).bar([x, y + high * 0.5, z0], [x, y + high * 0.5, z1], 0.016, 0.016, 3);
    for (let i = 0; i <= n; i++) t.bar([x, y, z0 + ((z1 - z0) * i) / n], [x, y + high, z0 + ((z1 - z0) * i) / n], 0.022, 0.022, 3);
  });
}
/** Simple passenger, for people who only sit or stand on a boat. */
const CLOTH = [0x2b4a6b, 0xb8432f, 0x33513f, 0xe2b64a, 0xd8d8d2, 0x5b3a55, 0x1f5f74, 0x8a2f3f];
function passenger(s: Shape, x: number, y: number, z: number, i: number, seated = false): void {
  const h = seated ? 0.42 : 0.84;
  s.ink(0x24303f);
  if (seated) s.box(x, y + 0.45, z, 0.34, 0.16, 0.46);
  else s.box(x, y + 0.42, z, 0.28, 0.84, 0.2, 0.9);
  s.ink(CLOTH[i % CLOTH.length]!).box(x, y + h + 0.3, z, 0.42, 0.6, 0.24, 0.82);
  s.ink([0xd9a586, 0x8a5a3c, 0xe6b899][i % 3]!).ball(x, y + h + 0.74, z, 0.11, 0.14, 0.12, 6, 4);
  s.ink([0x3a2a1c, 0x1c1a19, 0xb08a4a, 0x9a9a98][i % 4]!).ball(x, y + h + 0.79, z + 0.015, 0.12, 0.12, 0.125, 6, 3, 0, 0.55);
}
const radar = (s: Shape, y: number, z: number, wide: number) => void s.bone(BONE.steered, 1, z).ink(WHITE).box(0, y, z, wide, 0.14, 0.16).bone(BONE.none);

export function boatShape(model: BoatModel, near: boolean): Shape {
  const s = new Shape();
  BUILD[model](s, near);
  return s;
}

const BUILD: Record<BoatModel, (s: Shape, near: boolean) => void> = {
  harbourferry(s, near) {
    const { length: L, width: W } = BOATS.harbourferry;
    shell(s, 0, plan(L, W, [2.5, 1.95, 1.9], 1.6, 0.3, 0.86, near ? 9 : 5), [[0, 0.24, RED], [0.24, 0.9, WHITE, ROLE.paint], [0.9, 1, WHITE, ROLE.second]], 0x6f8a7a);
    // Saloon, open top deck with a roof, and the wheelhouse in front.
    s.ink(WHITE, ROLE.second).box(0, 3.15, 1.2, 8.2, 2.5, 22, 0.985);
    s.ink(DECK).box(0, 4.44, 1.2, 8.5, 0.12, 22.4);
    panes(s, 4.1, 2.6, 3.9, -9.2, 11.4, near ? 11 : 1, near ? 0.16 : 0);
    front(s, 3.6, 2.6, 3.9, -9.84, -1, near ? 5 : 1, 0.14);
    s.ink(WHITE, ROLE.paint).box(0, 2.1, 1.2, 8.26, 0.3, 22.06);
    s.ink(WHITE, ROLE.second).box(0, 5.4, -7.6, 4.6, 1.9, 3.2, 0.92);
    front(s, 2, 5.3, 6.15, -9.17, -1, near ? 5 : 1, 0.06, -0.02);
    panes(s, 2.27, 5.3, 6.1, -9, -6.3, near ? 2 : 1, 0.08);
    s.ink(WHITE, ROLE.paint).box(0, 6.42, -7.6, 4.9, 0.14, 3.6);
    s.ink(0xe9ece8).box(0, 6.49, 2.5, 7.6, 0.12, 19.2);
    s.ink(WHITE, ROLE.paint).box(0, 6.36, 2.5, 7.7, 0.16, 19.4);
    s.ink(GREY).both((t) => {
      for (let i = 0; i < (near ? 6 : 3); i++) t.bar([3.6, 4.5, -6.4 + (i * 17.6) / (near ? 5 : 2)], [3.6, 6.4, -6.4 + (i * 17.6) / (near ? 5 : 2)], 0.05, 0.05, 4);
    });
    if (near) {
      rail(s, 4.05, 4.5, -5.8, 12, 9);
      s.ink(0x2f6f57);
      for (let i = 0; i < 6; i++) s.box(-1.9, 4.8, -4 + i * 2.6, 2.4, 0.5, 0.5).box(1.9, 4.8, -4 + i * 2.6, 2.4, 0.5, 0.5);
      for (const [i, [x, z]] of ([[-2.4, -3.9], [-1.5, -3.9], [1.6, -1.3], [2.5, 1.3], [-2, 3.9], [1.2, 3.9], [2.1, 6.5], [-1.2, 9.1]] as const).entries()) passenger(s, x, 4.55, z, i, true);
      for (const [i, [x, z]] of ([[-3.4, 10.6], [3.3, 11.2], [0.4, 11.4]] as const).entries()) passenger(s, x, 4.5, z, i + 3);
      // Tyres as fenders, life rings.
      s.ink(BLACK).both((t) => {
        for (let i = 0; i < 5; i++) t.tread(4.72, 4.95, 1.35, -7 + i * 4.6, 0.42, 8).disc(4.95, 1.35, -7 + i * 4.6, 0.42, 0.2, 8);
      });
      s.ink(ORANGE).both((t) => void t.disc(4.14, 5.05, -5.2, 0.38, 0.22, 10).disc(4.14, 5.05, 11.4, 0.38, 0.22, 10));
    }
    s.ink(GREY).bar([0, 6.5, -6.6], [0, 9.4, -6.4], 0.07, 0.04, 4).bar([-0.8, 8.5, -6.45], [0.8, 8.5, -6.45], 0.03, 0.03, 3);
    radar(s, 7.6, -6.5, 1.3);
  },

  carferry(s, near) {
    const { length: L, width: W } = BOATS.carferry;
    // The same at both ends.
    const st: Station[] = [];
    const n = near ? 12 : 6;
    for (let i = 0; i <= n; i++) {
      const f = i / n, z = (f - 0.5) * L, e = Math.min(f, 1 - f);
      const w = (W / 2) * Math.min(1, 0.5 + 0.5 * Math.sin(Math.min(1, e / 0.17) * Math.PI * 0.5)), end = Math.max(0, 1 - e / 0.12) * Math.sign(f - 0.5);
      st.push([z, z - end * 4.5, w * 0.8, w, 4.2]);
    }
    shell(s, 0, st, [[0, 0.22, RED], [0.22, 0.58, WHITE, ROLE.second], [0.58, 1, WHITE, ROLE.paint]], 0x70757a);
    // Car deck: walls with openings, dark inside.
    s.ink(0x2b3034).box(0, 5.9, 0, 13.6, 3.4, 50);
    s.both((t) => {
      t.ink(WHITE, ROLE.paint).box(7.7, 7.1, 0, 0.9, 1.6, 58).box(7.7, 4.6, 0, 0.9, 0.9, 58);
      for (let i = 0; i < (near ? 11 : 6); i++) t.box(7.7, 5.7, -27.5 + (i * 55) / (near ? 10 : 5), 0.9, 1.6, 2.4);
    });
    s.ink(WHITE, ROLE.paint).box(0, 7.95, 0, 16.4, 0.3, 58.4);
    // Two passenger decks, bridge on top.
    s.ink(WHITE).box(0, 9.5, 0, 15, 2.9, 54).box(0, 12.3, 0, 13.2, 2.8, 48).ink(DECK).box(0, 10.98, 0, 15.4, 0.1, 55).ink(WHITE).box(0, 14.6, 0, 13.4, 1.8, 48);
    s.ink(0x7f8b86).box(0, 15.54, 0, 13.2, 0.12, 48);
    panes(s, 7.52, 9.1, 10.4, -25.5, 25.5, near ? 21 : 1, near ? 0.3 : 0);
    panes(s, 6.62, 11.9, 13.2, -22.5, 22.5, near ? 18 : 1, near ? 0.32 : 0);
    front(s, 6.4, 9.1, 10.4, -27.02, -1, near ? 7 : 1, 0.2);
    front(s, 6.4, 9.1, 10.4, 27.02, 1, near ? 7 : 1, 0.2);
    s.ink(WHITE, ROLE.second).box(0, 13.75, 0, 13.46, 0.5, 48.2);
    for (const k of [-1, 1] as const) {
      s.ink(WHITE).box(0, 17, k * 15, 15.6, 2.4, 5, 0.95);
      front(s, 7.3, 16.7, 17.8, k * 17.46, k, near ? 9 : 1, 0.1, 0.02);
      s.ink(WHITE, ROLE.second).box(0, 18.3, k * 15, 15.9, 0.2, 5.4);
    }
    // Funnels beside the middle line.
    s.both((t) => void t.ink(WHITE, ROLE.second).box(4.6, 17.6, 0, 2, 4.2, 5, 0.86).ink(DARK).box(4.6, 19.85, 0, 1.4, 0.5, 3.6));
    s.ink(GREY).bar([0, 18.4, -15], [0, 24, -14.6], 0.16, 0.08, 5).bar([0, 18.4, 15], [0, 22, 14.8], 0.14, 0.08, 5).bar([-1.6, 21.6, -14.8], [1.6, 21.6, -14.8], 0.05, 0.05, 4);
    radar(s, 20.4, -14.9, 3);
    // Ramps at the ends.
    s.ink(0x4b5358).box(0, 4.6, -L / 2 + 3.4, 7.2, 0.35, 6.4).box(0, 4.6, L / 2 - 3.4, 7.2, 0.35, 6.4);
    if (!near) return;
    rail(s, 7.55, 11.02, -27, 27, 18);
    rail(s, 5, 4.25, -36, -30, 3);
    rail(s, 5, 4.25, 30, 36, 3);
    // Cars at the open ends, and people on the open deck.
    const cars = [0x33506b, 0xc8ccd0, 0x8a2f2b, 0x2b2f33, 0xe4e4de, 0x4d6b57];
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = -4.4 + i * 4.4, z = k * 27.6;
      s.ink(cars[(i + (k > 0 ? 3 : 0)) % 6]!).box(x, 4.85, z, 1.8, 0.7, 4.2, 0.95).ink(BLACK).box(x, 5.45, z, 1.6, 0.6, 2.4, 0.8);
    }
    for (let i = 0; i < 12; i++) passenger(s, (i % 2 ? 1 : -1) * 7.15, 11.02, -22.6 + i * 4.1, i);
    for (let i = 0; i < 6; i++) passenger(s, -5 + i * 2, 11.02, (i % 2 ? 1 : -1) * 25.6, i + 4);
    s.both((t) => {
      for (const z of [-20, -8, 8, 20]) t.ink(ORANGE).box(7.35, 14.1, z, 1.5, 1.2, 5.6, 0.75);
    });
  },

  fastcat(s, near) {
    const { length: L } = BOATS.fastcat;
    for (const x of [-4.4, 4.4]) shell(s, x, plan(L, 2.7, [2.7, 2.2, 1.9], 2.6, 0.42, 0.9, near ? 8 : 5), [[0, 0.24, RED], [0.24, 0.78, WHITE, ROLE.second], [0.78, 1, WHITE, ROLE.paint]], GREY);
    // Bridge deck and the long cabin with round shoulders.
    s.ink(WHITE, ROLE.paint).box(0, 2.1, 2, 9.4, 0.7, 34);
    const ring = (z: number, w: number, y0: number, y1: number): V[] => [[w, y0, z], [w, y0 + (y1 - y0) * 0.72, z], [w - 0.7, y1, z], [-w + 0.7, y1, z], [-w, y0 + (y1 - y0) * 0.72, z], [-w, y0, z]];
    s.ink(WHITE, ROLE.paint).loft([ring(-15.6, 3.6, 2.4, 2.9), ring(-13.4, 5, 2.4, 4.7), ring(-11, 5.35, 2.4, 5.4), ring(17.4, 5.35, 2.4, 5.4)], [true, true], false);
    s.loft([ring(-9.6, 3.2, 5.38, 5.6), ring(-8, 4.3, 5.38, 7), ring(-6.6, 4.5, 5.38, 7.3), ring(13, 4.5, 5.38, 7.3)], [true, true], false);
    panes(s, 5.37, 3.3, 4.4, -10.4, 16, near ? 12 : 1, near ? 0.14 : 0);
    panes(s, 4.52, 5.8, 6.6, -6, 6, near ? 6 : 1, near ? 0.12 : 0);
    s.ink(WARM, ROLE.cabin).quad([4.2, 3.4, -15.12], [-4.2, 3.4, -15.12], [-4.75, 4.62, -13.56], [4.75, 4.62, -13.56]);
    s.quad([3.55, 5.9, -9.38], [-3.55, 5.9, -9.38], [-4.05, 6.9, -8.18], [4.05, 6.9, -8.18]);
    s.ink(WHITE, ROLE.second).both((t) => void t.quad([5.38, 2.7, 17], [5.38, 2.7, -11], [5.38, 3.05, -11], [5.38, 3.05, 17]));
    s.ink(DECK).box(0, 5.44, 15.2, 9, 0.08, 4.2);
    s.ink(GREY).bar([0, 7.3, -3], [0, 11, -2], 0.1, 0.05, 4).bar([-1, 9.6, -2.4], [1, 9.6, -2.4], 0.04, 0.04, 3);
    radar(s, 8.7, -2.6, 1.8);
    s.ink(DARK).box(-3.4, 2.6, 18.4, 1.8, 0.8, 1.6).box(3.4, 2.6, 18.4, 1.8, 0.8, 1.6);
    if (near) {
      rail(s, 4.3, 5.5, 13.2, 17.2, 3);
      for (const [i, [x, z]] of ([[-3.2, 14.6], [-1.4, 16.4], [0.9, 14.2], [2.8, 15.8]] as const).entries()) passenger(s, x, 5.48, z, i);
    }
  },

  hovercraft(s, near) {
    const n = near ? 20 : 10;
    const oval = (w: number, l: number, y: number): V[] => Array.from({ length: n }, (_, i): V => {
      const a = ((i + 0.5) / n) * Math.PI * 2, e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6;
      return [e(Math.cos(a)) * w, y, e(Math.sin(a)) * l];
    });
    // Fat black skirt, blue line, white deck. The origin is the water under the air cushion.
    s.ink(0x1b1d20).loft([oval(5.6, 11.4, 1.9), oval(6.15, 12, 1.35), oval(6.1, 11.9, 0.6), oval(5.1, 11, -0.15)], [false, false]);
    s.ink(WHITE, ROLE.second).loft([oval(5.8, 11.7, 2.35), oval(5.6, 11.5, 1.9)], [false, false]);
    s.ink(WHITE).loft([oval(5.4, 11.2, 2.7), oval(5.8, 11.7, 2.35)], [true, false]);
    const cut = (z: number, w: number, y1: number): V[] => [[w, 2.7, z], [w * 0.96, y1 - 0.4, z], [w * 0.82, y1, z], [-w * 0.82, y1, z], [-w * 0.96, y1 - 0.4, z], [-w, 2.7, z]];
    s.ink(WHITE).loft([cut(-9.4, 3, 2.9), cut(-7.4, 4.1, 4.5), cut(-5.6, 4.4, 5), cut(6.8, 4.4, 5)], [true, true], false);
    panes(s, 4.42, 3.35, 4.3, -5.4, 6.2, near ? 8 : 1, near ? 0.12 : 0, WARM, 0.08);
    s.ink(WARM, ROLE.cabin).quad([3.25, 3.35, -9.0], [-3.25, 3.35, -9.0], [-3.75, 4.3, -7.78], [3.75, 4.3, -7.78]);
    s.ink(WHITE, ROLE.second).both((t) => void t.quad([4.44, 2.8, 6.6], [4.44, 2.8, -5.5], [4.44, 3.15, -5.5], [4.44, 3.15, 6.6]));
    s.ink(WHITE).box(0, 5.9, -4.4, 3.7, 1.8, 3.6, 0.84);
    front(s, 1.55, 5.85, 6.6, -6.16, -1, near ? 3 : 1, 0.05, 0.13);
    panes(s, 1.8, 5.85, 6.6, -5.9, -3, near ? 2 : 1, 0.08, WARM, 0.12);
    s.ink(GREY).bar([0, 6.8, -4], [0, 9.2, -4], 0.07, 0.05, 4);
    radar(s, 8.5, -4, 1.7);
    s.ink(0xffa020, ROLE.sign).ball(0, 9.35, -4, 0.14, 0.18, 0.14, 6, 4);
    // Two propellers in rings, with rudders.
    const around = near ? 16 : 9;
    for (const side of [1, -1] as const) {
      const x = 2.5 * side;
      s.ink(GREY).box(x, 3.2, 7.9, 1.2, 1.1, 2);
      const ring = (r: number, z: number): V[] => Array.from({ length: around }, (_, i): V => {
        const a = ((i + 0.5) / around) * Math.PI * 2;
        return [x + Math.cos(a) * r, 5.3 + Math.sin(a) * r, z];
      });
      s.ink(WHITE).loft([ring(2, 7.1), ring(2.12, 7.9), ring(1.96, 8.7)], [false, false]);
      s.loft([ring(1.9, 8.7), ring(1.86, 7.1)], [false, false]);
      // Wing bones turn round a point (x, second number).
      s.bone(side > 0 ? BONE.wingR : BONE.wingL, 0, 5.3, 2.5).ink(0x2f3337).ball(x, 5.3, 7.9, 0.32, 0.32, 0.5, 6, 4);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        s.bar([x + Math.cos(a) * 0.2, 5.3 + Math.sin(a) * 0.2, 7.9], [x + Math.cos(a) * 1.75, 5.3 + Math.sin(a) * 1.75, 7.9], 0.16, 0.09, 4);
      }
      s.bone(BONE.none).ink(WHITE, ROLE.second).box(x - 0.8, 5.3, 9.2, 0.12, 3.4, 0.9).box(x + 0.8, 5.3, 9.2, 0.12, 3.4, 0.9);
    }
  },

  ship(s, near) {
    const { length: L, width: W } = BOATS.ship;
    const st = plan(L, W, [13.4, 11, 11], 9, 0.3, 0.92, near ? 12 : 7);
    shell(s, 0, st, [[0, 0.16, RED], [0.16, 0.6, WHITE, ROLE.paint], [0.6, 0.64, 0xd3b04a], [0.64, 1, WHITE, ROLE.second]], 0x4f6f62, 0.05, -1);
    const decks: [number, number, number, number][] = [[12.4, -47, 64, 21.4], [15.3, -46, 62, 21], [18.2, -43, 56, 20], [21.1, -38, 42, 18.6]];
    for (const [i, [y, z0, z1, w]] of decks.entries()) {
      s.ink(WHITE, ROLE.second).box(0, y, (z0 + z1) / 2, w, 2.8, z1 - z0, 1).ink(0xb9c0bd).box(0, y + 1.45, (z0 + z1) / 2, w + 0.7, 0.16, z1 - z0 + 0.7);
      panes(s, w / 2 + 0.02, y - 0.5, y + 0.6, z0 + 2, z1 - 2, near ? Math.round((z1 - z0) / 3.4) : 1, near ? 0.7 : 0);
      front(s, w / 2 - 1, y - 0.4, y + 0.7, z0 - 0.02, -1, near ? 6 : 1, 0.4);
      if (i === 0) front(s, w / 2 - 1, y - 0.4, y + 0.7, z1 + 0.02, 1, near ? 6 : 1, 0.4);
    }
    // Bridge with wings, funnel, mast, life boats.
    s.ink(WHITE, ROLE.second).box(0, 24, -33, 25.4, 2.6, 6.4, 0.97);
    front(s, 12, 23.9, 25, -36.24, -1, near ? 13 : 1, 0.1, 0.04);
    s.ink(WHITE, ROLE.paint).box(0, 27.6, 28, 8.4, 10, 12, 0.8).ink(DARK).box(0, 33, 28, 5, 1.2, 7).ink(0xd3b04a).box(0, 30.4, 28, 7.2, 0.9, 10.4);
    s.ink(WHITE).bar([0, 25, -31], [0, 34, -30], 0.7, 0.25, 5).bar([-3, 30, -30.4], [3, 30, -30.4], 0.14, 0.14, 4);
    radar(s, 32, -30.2, 5);
    if (near) {
      s.both((t) => {
        for (let i = 0; i < 6; i++) t.ink(ORANGE).box(11.3, 17.8, -28 + i * 13, 2.4, 1.6, 8, 0.7).ink(WHITE).box(11.3, 18.8, -28 + i * 13, 2.2, 0.6, 6.6, 0.8);
      });
    }
    s.ink(0x3a4650).box(0, 5, L / 2 - 0.15, 14, 7.4, 0.5);
  },

  frigate(s, near) {
    const { length: L, width: W } = BOATS.frigate;
    shell(s, 0, plan(L, W, [9.6, 6.5, 6.4], 7, 0.36, 0.86, near ? 12 : 7), [[0, 0.1, RED], [0.1, 0.17, BLACK], [0.17, 1, WHITE, ROLE.paint]], 0x5b6468, 0.05, -1);
    const block = (y: number, z: number, w: number, h: number, l: number, taper = 0.94) => void s.ink(WHITE, ROLE.paint).box(0, y, z, w, h, l, taper);
    // Long deck house with sloping sides, bridge, hangar, and the flight deck behind it.
    block(9.4, 1, 13.2, 6, 78);
    block(14.9, -27.5, 10.8, 5.2, 13, 0.9);
    front(s, 4.9, 14.6, 15.8, -34.1, -1, near ? 9 : 1, 0.12, 0.35);
    panes(s, 5.24, 14.6, 15.8, -33.4, -28, near ? 4 : 1, 0.15, WARM, 0.12);
    block(13.6, 33, 11.6, 2.6, 13);
    s.ink(0x4b5458).box(0, 9.4, 40.1, 7, 5, 0.3).ink(0x4f585c).box(0, 6.52, 53.5, 12.6, 0.05, 24);
    s.ink(0xe4e6e2).box(0, 6.56, 53, 0.35, 0.03, 15).box(0, 6.56, 53, 8, 0.03, 0.35);
    // Closed mast with radar, funnels, lattice mast, gun.
    s.ink(WHITE, ROLE.paint).box(0, 20.6, -18.5, 5.2, 16.4, 6, 0.42).ball(0, 29.6, -18.5, 1.7, 1.7, 1.7, 9, 6);
    block(16, 12.5, 6.8, 7.2, 9, 0.8);
    s.ink(DARK).box(0, 19.8, 12.5, 4.6, 0.8, 6);
    s.ink(WHITE, ROLE.paint).bar([0, 12, 2], [0, 25, 2.6], 0.55, 0.2, 5).bar([-3, 20.5, 2.4], [3, 20.5, 2.4], 0.13, 0.13, 4).bar([-2, 23, 2.5], [2, 23, 2.5], 0.1, 0.1, 4);
    block(8.6, -47.5, 3.4, 2.4, 4.4, 0.7);
    s.bar([0, 9, -49.4], [0, 9.9, -55], 0.16, 0.12, 5);
    radar(s, 17.9, -29, 3.4);
    s.ink(0x3866c8, ROLE.plain).ball(0, 14.9, 28, 1.1, 1.3, 1.1, 8, 6);
    if (!near) return;
    rail(s, 7.1, 6.5, 42, 65, 12, 0xc3cacc);
    s.both((t) => {
      t.ink(ORANGE).box(6.9, 8.4, -8, 1.6, 1.1, 6.4, 0.7).ink(0x565f63).box(6.8, 7.2, 16, 1.2, 1.6, 7);
      t.ink(WHITE, ROLE.paint).bar([5.4, 12.4, 20], [6.2, 15.4, 20], 0.2, 0.2, 4).ball(6.2, 15.8, 20, 0.8, 0.9, 0.8, 7, 5);
    });
    s.ink(0xdadfdf).bar([0, 6.4, 65.6], [0, 9.6, 66.2], 0.06, 0.04, 4);
    for (let i = 0; i < 6; i++) passenger(s, (i % 2 ? 1 : -1) * 6.6, 6.5, 43.5 + i * 3.6, 0);
  },

  coaster(s, near) {
    const { length: L, width: W } = BOATS.coaster;
    shell(s, 0, plan(L, W, [8.4, 5.2, 5.4], 5, 0.26, 0.9, near ? 10 : 6), [[0, 0.24, RED], [0.24, 0.9, WHITE, ROLE.paint], [0.9, 1, WHITE, ROLE.second]], 0x6f5148, 0.04, -1);
    // Hatches in a row, house and funnel aft, two cranes.
    s.ink(0x8d958f).box(0, 6, -7, 10.4, 2, 43.4, 0.99);
    for (let i = 0; i < 6; i++) s.ink(i % 2 ? 0xb9b39e : 0xc6c0ab).box(0, 7.2, -25 + i * 7.2, 10, 0.4, 6.9);
    s.ink(WHITE, ROLE.second).box(0, 8, 31, 12, 5.4, 14.4).box(0, 12, 30.6, 10.6, 2.8, 12).box(0, 14.8, 29.4, 11.8, 2.8, 7.6, 0.96);
    front(s, 5.2, 14.6, 15.8, 25.54, -1, near ? 8 : 1, 0.12);
    panes(s, 5.88, 14.6, 15.8, 26, 32, near ? 4 : 1, 0.14);
    panes(s, 6.03, 7.4, 8.4, 25, 37, near ? 6 : 1, near ? 0.6 : 0);
    panes(s, 5.33, 11.6, 12.6, 25.6, 36, near ? 5 : 1, near ? 0.6 : 0);
    s.ink(WHITE, ROLE.paint).box(0, 15.6, 35.4, 3.6, 5, 3.6, 0.85).ink(DARK).box(0, 18.3, 35.4, 2.6, 0.6, 2.6);
    s.ink(WHITE).bar([0, 16.2, 28.6], [0, 22, 28.8], 0.2, 0.09, 5).bar([-1.6, 19.6, 28.7], [1.6, 19.6, 28.7], 0.06, 0.06, 4).bar([0, 8, -37.6], [0, 15, -37.4], 0.2, 0.1, 5);
    radar(s, 18, 28.4, 2.6);
    s.ink(0xd8a63a);
    for (const z of [-28.4, 14.8]) s.bar([5.6, 5.2, z], [5.6, 13.4, z], 0.6, 0.45, 6).bar([5.6, 12.8, z], [1.2, 12, z + (z < 0 ? 17 : -17)], 0.4, 0.22, 5);
    s.ink(ORANGE).box(-6.2, 10.6, 37.4, 1.8, 1.7, 5, 0.7);
    if (near) rail(s, 6.4, 5.3, -24, 22, 14, 0xd9dcd6);
  },

  tug(s, near) {
    const { length: L, width: W } = BOATS.tug;
    shell(s, 0, plan(L, W, [4.6, 2.7, 2.6], 1.4, 0.44, 0.88, near ? 9 : 5), [[0, 0.2, RED], [0.2, 0.86, WHITE, ROLE.paint], [0.86, 1, BLACK]], 0x51605a, 0.5);
    s.ink(WHITE).box(0, 3.7, -2.1, 6.8, 2.6, 10.6, 0.96).box(0, 6.2, -2.7, 4.5, 2.4, 4.7, 0.88);
    front(s, 1.95, 6, 7.1, -5.02, -1, near ? 4 : 1, 0.06, 0.12);
    front(s, 1.95, 6, 7.1, -0.36, 1, near ? 4 : 1, 0.06, 0.12);
    panes(s, 2.19, 6, 7.1, -4.8, -0.6, near ? 3 : 1, 0.08, WARM, 0.12);
    panes(s, 3.4, 3.5, 4.3, -6.6, 2.4, near ? 5 : 1, near ? 0.3 : 0);
    s.ink(WHITE, ROLE.second).box(0, 7.5, -2.7, 4.6, 0.2, 5).both((t) => void t.box(2.3, 6.2, 1.8, 1.3, 2.8, 1.8, 0.86));
    s.ink(DARK).both((t) => void t.box(2.3, 7.75, 1.8, 0.9, 0.3, 1.3));
    s.ink(GREY).bar([0, 7.6, -2.4], [0, 12.4, -2.2], 0.13, 0.07, 5).bar([-0.9, 10.6, -2.3], [0.9, 10.6, -2.3], 0.05, 0.05, 4);
    radar(s, 9.2, -2.6, 1.6);
    s.ink(0x4c5559).box(0, 2.9, 7, 1.8, 1.5, 1.7).bar([-1.4, 2.4, 9.6], [-1.4, 4, 9.6], 0.16, 0.16, 5).bar([1.4, 2.4, 9.6], [1.4, 4, 9.6], 0.16, 0.16, 5).bar([-1.4, 3.9, 9.6], [1.4, 3.9, 9.6], 0.14, 0.14, 5);
    if (!near) return;
    s.ink(BLACK).both((t) => {
      for (let i = 0; i < 6; i++) t.tread(4.92, 5.2, 1.7, -5.6 + i * 3.1, 0.55, 8).disc(5.2, 1.7, -5.6 + i * 3.1, 0.55, 0.24, 8);
    });
    rail(s, 3.2, 5, -7, 3, 5, 0xe6e9e6, 0.9);
    passenger(s, -2.2, 2.15, 8.6, 5);
    passenger(s, 2, 2.15, 5.4, 1);
  },

  trawler(s, near) {
    const { length: L, width: W } = BOATS.trawler;
    shell(s, 0, plan(L, W, [2.2, 1.25, 1.15], 1.1, 0.42, 0.8, near ? 8 : 5), [[0, 0.3, 0x5a2a28], [0.3, 0.84, WHITE, ROLE.paint], [0.84, 1, 0xe9e2cf]], 0x8a8268, 0.35);
    s.ink(0xf4f1e6).box(0, 2.1, -1.9, 2.05, 2.3, 2.3, 0.94).ink(WHITE, ROLE.second).box(0, 3.29, -1.9, 2.2, 0.1, 2.6);
    front(s, 0.86, 2.4, 3.05, -3.05, -1, near ? 3 : 1, 0.05, 0.02);
    panes(s, 1.01, 2.4, 3.05, -2.85, -1, near ? 2 : 1, 0.07);
    // Mast, gallows at the stern, net on its drum.
    s.ink(0xd8d3c4).bar([0, 3.3, -1.4], [0, 6.2, -1.3], 0.06, 0.04, 4).bar([0, 4, -1.3], [0, 4.4, 2.6], 0.04, 0.03, 4);
    s.ink(0x3f5f7a).both((t) => void t.bar([1.45, 0.9, 4.5], [1.2, 3.5, 4.8], 0.07, 0.07, 4));
    s.bar([-1.25, 3.5, 4.8], [1.25, 3.5, 4.8], 0.07, 0.07, 4);
    s.ink(WHITE, ROLE.second).box(0, 1.5, 3.4, 1.9, 0.75, 0.8, 0.8);
    if (!near) return;
    s.ink(0x2f6f57).box(-0.9, 1.2, 1.5, 0.8, 0.5, 1).ink(0xc9c9c4).box(0.7, 1.12, 1.2, 0.8, 0.34, 0.6).box(0.7, 1.46, 1.25, 0.8, 0.34, 0.6).ink(0x3d6fae).box(0.75, 1.12, 2.1, 0.8, 0.34, 0.6);
    s.ink(ORANGE).ball(-1.3, 1.25, -0.2, 0.24, 0.24, 0.24, 7, 5).ball(-1.35, 1.2, 0.35, 0.22, 0.22, 0.22, 7, 5).ink(0xe9c840).ball(1.35, 1.25, 0.2, 0.22, 0.22, 0.22, 7, 5);
    s.ink(BLACK).both((t) => {
      for (const z of [-1.5, 0.8, 3]) t.tread(1.95, 2.08, 0.75, z, 0.28, 7).disc(2.08, 0.75, z, 0.28, 0.12, 7);
    });
    passenger(s, 0.4, 0.9, 0.15, 3);
    s.ink(0xe2b52e).box(0.4, 1.35, 0.15, 0.34, 0.92, 0.26);
  },

  patrol(s, near) {
    const { length: L, width: W } = BOATS.patrol;
    shell(s, 0, plan(L, W, [2.2, 1.6, 1.45], 1.9, 0.45, 0.9, near ? 8 : 5), [[0, 0.24, BLACK], [0.24, 1, WHITE, ROLE.paint]], 0x5d6669);
    s.ink(WHITE).box(0, 2.6, -0.7, 3, 2.1, 5, 0.86);
    front(s, 1.2, 2.65, 3.4, -3.14, -1, near ? 3 : 1, 0.05, 0.16);
    panes(s, 1.42, 2.65, 3.4, -2.9, 1.4, near ? 4 : 1, near ? 0.08 : 0, WARM, 0.08);
    s.ink(0x37506b).both((t) => void t.quad([1.52, 1.75, 1.7], [1.52, 1.75, -3.1], [1.48, 2.1, -3.1], [1.48, 2.1, 1.7]));
    s.ink(GREY).bar([0, 3.6, 0.8], [0, 6.4, 1], 0.09, 0.05, 4).bar([-0.9, 5, 0.9], [0.9, 5, 0.9], 0.04, 0.04, 3);
    radar(s, 5.7, 0.95, 1.2);
    s.ink(0x3866c8, ROLE.beacon).ball(0, 6.5, 1, 0.12, 0.16, 0.12, 6, 4);
    s.ink(0x3a4146).box(0, 1.9, 5, 2.4, 0.7, 2.2, 0.9);
    if (!near) return;
    rail(s, 1.8, 1.55, -4.6, 6.8, 7, 0xdfe3e4, 0.8);
    passenger(s, 0.9, 1.5, 3.2, 0);
    passenger(s, -0.7, 1.5, 3.6, 6);
  },

  yacht(s, near) {
    yachtHull(s, BOATS.yacht.length, BOATS.yacht.width, near);
    const mast = -0.9;
    s.ink(0xe3e6e6, ROLE.chrome).bar([0, 1.2, mast], [0, 14.4, mast + 0.15], 0.075, 0.05, 5);
    // Sails: seen from both sides. The boom turns around the mast, the front sail around the stay.
    s.bone(BONE.steered, 1, mast).ink(0xf4f2ea);
    sail(s, [0, 2.5, mast + 0.12], [0, 2.4, mast + 4.7], [0, 14, mast + 0.35], 0.35, near ? 6 : 3);
    s.ink(0x55595c).bar([0, 2.35, mast], [0, 2.3, mast + 4.8], 0.06, 0.05, 4);
    s.bone(BONE.steered, 1, -5.2).ink(WHITE, ROLE.second);
    sail(s, [0, 1.75, -5.15], [0, 1.7, -1.1], [0, 12.6, -1.5], 0.3, near ? 6 : 3);
    s.bone(BONE.none);
    if (!near) return;
    passenger(s, 0.75, 1.02, 3.1, 1, true);
    passenger(s, -0.75, 1.02, 2.3, 4, true);
    passenger(s, 0.6, 1.02, 1.9, 2, true);
  },

  launch(s, near) {
    const { length: L, width: W } = BOATS.launch;
    shell(s, 0, plan(L, W, [1.35, 0.95, 0.9], 0.9, 0.42, 0.85, near ? 7 : 4), [[0, 0.32, WHITE, ROLE.second], [0.32, 1, WHITE, ROLE.paint]], WOOD, 0.3);
    s.ink(WHITE, ROLE.second).box(0, 2.56, 0.7, 2.6, 0.1, 4.4);
    s.ink(GREY).both((t) => {
      for (const z of [-1.3, 0.7, 2.7]) t.bar([1.2, 0.8, z], [1.2, 2.55, z], 0.035, 0.035, 4);
    });
    s.ink(WHITE).box(0, 1.15, -1.7, 1.5, 0.9, 0.9, 0.85);
    front(s, 0.62, 1.6, 2.35, -1.5, -1, 1, 0.02);
    if (!near) return;
    s.ink(WOOD).both((t) => void t.box(1.1, 0.95, 1, 0.4, 0.1, 3.2));
    for (const [i, [x, z]] of ([[1.05, 0.1], [-1.05, 0.9], [1.05, 1.8], [-1.05, 2.2]] as const).entries()) passenger(s, x, 0.52, z, i, true);
    passenger(s, 0, 0.65, -0.7, 5);
  },

  moored(s, near) {
    yachtHull(s, BOATS.moored.length, BOATS.moored.width, near, 0.86);
    s.ink(0xe3e6e6, ROLE.chrome).bar([0, 1.1, -0.8], [0, 11.6, -0.7], 0.065, 0.045, near ? 5 : 3);
    s.ink(WHITE, ROLE.second).box(0, 2.02, 1.15, 0.3, 0.32, 3.8, 0.7);
    s.ink(0x8f9698).bar([0, 11.5, -0.7], [0, 1.4, -4.3], 0.018, 0.018, 3).bar([0, 11.5, -0.7], [0, 1.2, 4.3], 0.018, 0.018, 3);
    if (near) s.bar([-0.9, 7.2, -0.75], [0.9, 7.2, -0.75], 0.025, 0.025, 3);
    s.ink(0xd8502a).ball(0.5, 0.15, -5.7, 0.28, 0.28, 0.28, 7, 5);
  },
};

/** Triangle between the foot of the luff (a), the outer end of the foot (b) and the head (c), with a belly. */
function sail(s: Shape, a: V, b: V, c: V, bulge: number, rows: number): void {
  // k = share of the height, g = share from the luff to the leech.
  const p = (k: number, g: number): V => [
    Math.sin(g * Math.PI * 0.9 + 0.15) * Math.sin((1 - k) * 2.6 + 0.3) * bulge,
    a[1] + (c[1] - a[1]) * k + (b[1] - a[1]) * g * (1 - k),
    a[2] + (c[2] - a[2]) * k + (b[2] - a[2]) * g * (1 - k),
  ];
  for (let i = 0; i < rows; i++) {
    const f0 = i / rows, f1 = (i + 1) / rows;
    for (let j = 0; j < 2; j++) {
      const q = [p(f0, j / 2), p(f0, (j + 1) / 2), p(f1, (j + 1) / 2), p(f1, j / 2)] as const;
      s.quad(...q);
      s.quad(q[1], q[0], q[3], q[2]);
    }
  }
}

function yachtHull(s: Shape, L: number, W: number, near: boolean, k = 1): void {
  shell(s, 0, plan(L, W, [1.35 * k, 1.02 * k, 0.98 * k], 1.2, 0.5, 0.72, near ? 8 : 5), [[0, 0.36, 0x22365c], [0.36, 0.42, WHITE], [0.42, 1, WHITE, ROLE.paint]], 0xd9cfb4);
  s.ink(0xf2f1ea).loft([-2.7, -2, 0.2, 1.3].map((z, i): V[] => {
    const w = [0.35, 0.75, 1.05, 1.05][i]! * k, y = (1 + [0.18, 0.42, 0.62, 0.6][i]!) * k;
    return [[w, 0.95 * k, z * k], [w * 0.88, y, z * k], [-w * 0.88, y, z * k], [-w, 0.95 * k, z * k]];
  }), [true, true], false);
  s.ink(0x20262b).both((t) => void t.quad([1.04 * k, 1.2 * k, 0.9 * k], [0.88 * k, 1.18 * k, -1.7 * k], [0.8 * k, 1.38 * k, -1.7 * k], [0.99 * k, 1.46 * k, 0.9 * k]));
  // Cockpit and guard rails.
  s.ink(WOOD).box(0, 1.03 * k, 2.9 * k, 1.5 * k, 0.05, 2.6 * k);
  if (!near) return;
  s.ink(0xb9bfc0).both((t) => {
    t.bar([W * 0.4, 1 * k, -2 * k], [W * 0.4, 1.6 * k, -2 * k], 0.02, 0.02, 3).bar([W * 0.44, 1 * k, 1.5 * k], [W * 0.44, 1.6 * k, 1.5 * k], 0.02, 0.02, 3);
    t.bar([W * 0.4, 1.6 * k, -2 * k], [W * 0.44, 1.6 * k, 1.5 * k], 0.012, 0.012, 3).bar([W * 0.44, 1.6 * k, 1.5 * k], [W * 0.36, 1.6 * k, 4.6 * k], 0.012, 0.012, 3);
  });
}

/** Lights that boats must show at night: side lamps, mast head and stern. */
export interface ShipLights { side: number; y: number; z: number; mast: number; mastZ: number; stern: number }
export function shipLights(model: BoatModel): ShipLights {
  const stern = BOATS[model].length / 2;
  switch (model) {
    case 'harbourferry': return { side: 2.5, y: 6.3, z: -8, mast: 9.4, mastZ: -6.4, stern };
    case 'carferry': return { side: 8, y: 17.6, z: -15, mast: 24, mastZ: -14.6, stern };
    case 'fastcat': return { side: 4.6, y: 6.6, z: -6, mast: 11, mastZ: -2, stern };
    case 'hovercraft': return { side: 5.6, y: 3, z: -5, mast: 9.2, mastZ: -4, stern: 9.6 };
    case 'ship': return { side: 12.7, y: 25, z: -33, mast: 34, mastZ: -30, stern };
    case 'frigate': return { side: 5.5, y: 14, z: -31, mast: 31.5, mastZ: -18.5, stern };
    case 'coaster': return { side: 6, y: 16, z: 27, mast: 22, mastZ: 28.8, stern };
    case 'tug': return { side: 2.4, y: 7, z: -3, mast: 12.4, mastZ: -2.2, stern };
    case 'trawler': return { side: 1.1, y: 3.4, z: -2, mast: 6.2, mastZ: -1.3, stern: 4.9 };
    case 'patrol': return { side: 1.5, y: 3.5, z: -2, mast: 6.3, mastZ: 1, stern };
    case 'yacht': return { side: 0.5, y: 1.5, z: -5, mast: 14.5, mastZ: -0.75, stern: 5.2 };
    default: return { side: 1.1, y: 2.4, z: -1.4, mast: 2.8, mastZ: 0, stern };
  }
}
