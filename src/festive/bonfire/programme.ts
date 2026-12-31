/**
 * What the crew of the display fires, and when. The whole show is a list that is worked out once from a fixed seed, so
 * everybody who looks up at 19:07 sees the same shells, also after a jump of the clock. No screen code here.
 *
 * The order of the scenes, the shell types and the colours are an estimate: no source describes the real show.
 */
import { Rng } from '../../core/rng';
import { DISPLAY_SECONDS } from '../calendar';

export type Hue = readonly [r: number, g: number, b: number];

/** How the stars leave the point of the burst. The numbers are used in the shader. */
export const FORM = { ball: 0, ring: 1, cone: 2, fan: 3, palm: 4, one: 5 } as const;
/** What the stars do on their way. The numbers are used in the shader. */
export const TRICK = { none: 0, strobe: 1, crackle: 2, split: 3 } as const;
export type SoundOf = 'lift' | 'burst' | 'boom' | 'none';

/** One effect: a rising shell, a burst, a mine or a fan of comets. All its stars start at one point. */
export interface Fire {
  /** Seconds since the first rocket. */
  t: number;
  x: number; y: number; z: number;
  form: number;
  stars: number;
  /** m/s at the start, drag per second, pull of the ground in m/s2, and the share of the wind that they feel. */
  speed: number; drag: number; fall: number; windage: number;
  /** Seconds that a star burns, and seconds that its tail glows. */
  life: number; trail: number;
  /** Strength of the tail next to the star, 0 to 1. */
  ember: number;
  /** Half width of a star with its shine, metres. */
  size: number;
  a: Hue; b: Hue;
  /** Share of the life at which colour a becomes b. Above 1 = never. */
  turn: number;
  /** How much the tail breaks up into single sparks, 0 to 1. */
  grain: number;
  axis: readonly [number, number, number];
  /** Ball, palm: spread of the speeds. Cone, fan: half angle, radians. */
  spread: number;
  /** Seconds between one star and the next. */
  step: number;
  trick: number;
  /** Start of the trick, seconds after t. */
  tricked: number;
  seed: number;
  /** Light on the sky, the sea and the ground, and how slowly it dies, seconds. */
  light: number; dim: number;
  /** Radius of the smoke that stays, metres. 0 = none. */
  smoke: number;
  sound: SoundOf;
}

export const HUES = {
  red: [1, 0.13, 0.08], rose: [1, 0.3, 0.42], orange: [1, 0.42, 0.08], gold: [1, 0.62, 0.22], amber: [1, 0.5, 0.13], lemon: [1, 0.86, 0.3],
  green: [0.2, 1, 0.3], lime: [0.62, 1, 0.2], aqua: [0.15, 0.95, 0.85], blue: [0.26, 0.46, 1], violet: [0.6, 0.26, 1], pink: [1, 0.28, 0.78],
  white: [0.95, 0.96, 1], silver: [0.8, 0.87, 1],
} as const satisfies Record<string, Hue>;
const H = HUES;

/** Middle of the firing site on the wide part of the promenade. The real place is known to about 300 m. */
export const SITE = { x: 856, y: 3.8, z: 1590 } as const;
/** Along the promenade to the south-east, and from the sea to the common. */
export const ALONG = { x: 0.6393, z: 0.769 } as const;
export const INLAND = { x: 0.769, z: -0.6393 } as const;
/** The racks and the pots stand here, metres along the promenade from the middle. */
export const PADS = [-29, -14.5, 0, 14.5, 29] as const;
/** The sea wall is not quite straight, so the row of racks bends a little. Metres inland. */
export const padInland = (a: number): number => (a < -20 ? -2.6 : a > 20 ? -1.6 : -4.6);

export const place = (along: number, inland = 0): { x: number; z: number } => ({
  x: SITE.x + ALONG.x * along + INLAND.x * inland, z: SITE.z + ALONG.z * along + INLAND.z * inland,
});

const G = 9.81;
/** Drag of a whole shell on its way up, per second. */
const HEAVY = 0.25;

/** Start speed and time for a shell that stops at this height above the rack. */
export function climb(height: number): { speed: number; seconds: number } {
  let low = 0, high = 200;
  for (let i = 0; i < 30; i++) {
    const v = (low + high) / 2;
    if (v / HEAVY - (G / HEAVY ** 2) * Math.log(1 + (HEAVY * v) / G) < height) low = v;
    else high = v;
  }
  return { speed: high, seconds: Math.log(1 + (HEAVY * high) / G) / HEAVY };
}

export type Kind = 'peony' | 'dahlia' | 'chrys' | 'willow' | 'kamuro' | 'palm' | 'ring' | 'crossette' | 'crackle' | 'strobe';

const BASE: Omit<Fire, 't' | 'x' | 'y' | 'z' | 'a' | 'b' | 'seed'> = {
  form: FORM.ball, stars: 160, speed: 66, drag: 1.65, fall: G, windage: 1, life: 2.5, trail: 0.27, ember: 0.8, size: 1.15, turn: 2, grain: 0, axis: [0, 1, 0],
  spread: 0.05, step: 0, trick: TRICK.none, tricked: 0, light: 1, dim: 1.15, smoke: 1, sound: 'burst',
};

/** Shells of 75 to 100 mm: they open to about 60 to 90 m. */
const SHELLS: Record<Kind, Partial<Fire>> = {
  peony: {},
  dahlia: { stars: 60, size: 1.75, speed: 60, drag: 1.4, life: 2.8, trail: 0.34, spread: 0.12, light: 0.9 },
  chrys: { stars: 132, speed: 66, drag: 1.5, life: 2.7, trail: 1.15, ember: 0.8, grain: 0.5, size: 1, spread: 0.08 },
  willow: { stars: 100, speed: 47, drag: 1.1, life: 5.4, trail: 3.1, ember: 0.95, grain: 0.55, size: 0.85, spread: 0.18, light: 0.7, dim: 2.4 },
  kamuro: { stars: 196, speed: 66, drag: 1.4, life: 5.6, trail: 2.9, ember: 0.9, grain: 0.6, size: 0.88, spread: 0.12, light: 0.85, dim: 2.6, sound: 'boom' },
  palm: { form: FORM.palm, stars: 16, speed: 54, drag: 0.95, life: 3.3, trail: 2, ember: 1, grain: 0.45, size: 2.1, spread: 0.14, light: 0.75, dim: 1.7, sound: 'boom' },
  ring: { form: FORM.ring, stars: 52, speed: 64, drag: 1.6, life: 2.4, trail: 0.22, size: 1.35, spread: 0.02, light: 0.55 },
  crossette: { stars: 48, speed: 50, drag: 1.1, life: 2.4, trail: 0.85, ember: 0.8, grain: 0.35, size: 1.3, spread: 0.06, trick: TRICK.split, tricked: 0.95, light: 0.7 },
  crackle: { stars: 120, speed: 56, drag: 1.6, life: 1.7, trail: 0.9, ember: 0.7, grain: 0.7, size: 0.85, spread: 0.16, trick: TRICK.crackle, tricked: 1.35, light: 0.75, dim: 1.6 },
  strobe: { stars: 96, speed: 52, drag: 1.9, life: 5, trail: 0.12, size: 1.3, spread: 0.3, trick: TRICK.strobe, light: 0.4, dim: 2.2 },
};

type Point = { x: number; y: number; z: number };

/** One shell without its seeds: the star that rises from the rack, the burst at time t, and a small heart of another colour. */
export function shellOf(t: number, kind: Kind, from: Point, at: Point, a: Hue, more: Partial<Fire> & { scale?: number; heart?: Hue; tail?: boolean } = {}): Omit<Fire, 'seed'>[] {
  const { scale = 1, heart, tail = kind === 'willow' || kind === 'kamuro' || kind === 'palm', ...rest } = more;
  const { speed, seconds } = climb(at.y - from.y);
  const drift = HEAVY / (1 - Math.exp(-HEAVY * seconds));
  const v = [(at.x - from.x) * drift, speed, (at.z - from.z) * drift] as const;
  const total = Math.hypot(...v);
  const form = { ...BASE, ...SHELLS[kind] };
  const rise: Omit<Fire, 'seed'> = {
    ...BASE, ...from, t: t - seconds, a: tail ? H.gold : H.silver, b: tail ? H.gold : H.silver, form: FORM.one, stars: 1, speed: total, drag: HEAVY, windage: 0, life: seconds, trail: tail ? 0.9 : 0.4,
    ember: tail ? 0.7 : 0.3, grain: 0.8, size: tail ? 0.85 : 0.42, axis: [v[0] / total, v[1] / total, v[2] / total], light: 0, smoke: 0, sound: 'lift',
  };
  const burst = { ...form, ...at, t, a, b: a, speed: form.speed * scale, light: form.light * scale, smoke: 17 * scale, ...rest };
  return heart ? [rise, burst, { ...BASE, ...at, t, a: heart, b: heart, stars: 48, speed: 29 * scale, life: 2.1, size: 1.1, light: 0, smoke: 0, sound: 'none' }] : [rise, burst];
}

/** Writes the list. "calm" is for players who want little movement: fewer and slower effects, and nothing that blinks. */
export function writeProgramme(calm = false): Fire[] {
  const work = writing(calm);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** The same work scene by scene, so that a picture can be drawn between two of them. */
export function* writing(calm: boolean): Generator<void, Fire[], void> {
  const list: Fire[] = [];
  const rng = new Rng(20261104);
  const add = (fire: Partial<Fire> & Pick<Fire, 't' | 'x' | 'y' | 'z' | 'a'>): void => {
    list.push({ ...BASE, b: fire.a, seed: rng.next(), ...fire });
  };

  /** A shell that opens at time t, "along" metres from the middle and "height" metres above the site. */
  const shell = (t: number, kind: Kind, along: number, height: number, a: Hue, more: Partial<Fire> & { scale?: number; heart?: Hue; tail?: boolean } = {}): void => {
    // The shells lean a little out to sea.
    const inland = rng.range(-46, -14);
    const at = { ...place(along, inland), y: SITE.y + 1 + height };
    const pad = PADS.reduce((best, p) => (Math.abs(p - along * 0.4) < Math.abs(best - along * 0.4) ? p : best));
    const from = { ...place(pad + rng.range(-3, 3), padInland(pad)), y: SITE.y + 1 };
    const [rise, burst, core] = shellOf(t, kind, from, at, a, more);
    add(rise!);
    add(kind === 'ring' ? { ...burst!, axis: tilt() } : burst!);
    if (core) add(core);
  };
  /** The axis of a ring. Never edge on for the crowd. */
  const tilt = (): [number, number, number] => {
    const a = rng.range(-0.9, 0.9), up = rng.range(0.25, 0.8);
    const x = INLAND.x * Math.cos(a) + ALONG.x * Math.sin(a), z = INLAND.z * Math.cos(a) + ALONG.z * Math.sin(a);
    const l = Math.hypot(1, up);
    return [x / l, up / l, z / l];
  };
  const pot = (index: number) => ({ ...place(PADS[index]!, padInland(PADS[index]!)), y: SITE.y + 1 });
  /** Stars that jump out of a pot on the ground. */
  const mine = (t: number, index: number, a: Hue, more: Partial<Fire> = {}): void =>
    add({ t, ...pot(index), a, form: FORM.cone, stars: 84, speed: 56, drag: 1.2, life: 2, trail: 0.6, ember: 0.8, grain: 0.3, spread: 0.22, size: 1, light: 0.55, dim: 0.8, smoke: 9, sound: 'lift', ...more });
  /** Comets side by side, like the ribs of a fan. "lean" turns the whole fan along the front. */
  const fan = (t: number, index: number, a: Hue, more: Partial<Fire> & { lean?: number } = {}): void => {
    const { lean = 0, ...rest } = more;
    add({
      t, ...pot(index), a, form: FORM.fan, stars: 9, speed: 46, drag: 0.55, life: 2.3, trail: 0.95, ember: 0.95, grain: 0.45, spread: 0.62, size: 1.35, light: 0.5, dim: 1.5, smoke: 8, sound: 'lift',
      axis: [ALONG.x * Math.sin(lean), Math.cos(lean), ALONG.z * Math.sin(lean)], ...rest,
    });
  };
  /** Roman candles: single stars, one after the other, that swing from side to side. */
  const candles = (t: number, seconds: number, index: number, hues: readonly Hue[], lean: number, gap = 0.55): void => {
    for (let s = 0, k = 0; s < seconds; s += gap, k++) {
      const swing = lean + 0.16 * Math.sin(s * 1.9 + index);
      add({
        t: t + s, ...pot(index), a: hues[k % hues.length]!, form: FORM.one, stars: 1, speed: 47, drag: 0.6, life: 2, trail: 0.6, ember: 0.9, grain: 0.4, size: 1.5, light: 0.16, dim: 1.3,
        axis: [ALONG.x * Math.sin(swing), Math.cos(swing), ALONG.z * Math.sin(swing)], smoke: k % 8 ? 0 : 7, sound: k % 3 ? 'none' : 'lift',
      });
    }
  };
  const high = () => rng.range(96, 118);
  const low = () => rng.range(76, 92);

  // 1. Quiet opening: golden comets, then single willows with a lot of dark sky between them.
  fan(0, 2, H.gold, { stars: 3, spread: 0.3, speed: 50 });
  for (const [t, along, height] of [[6, 0, 104], [13, -42, 96], [19.5, 44, 98]] as const) shell(t, 'willow', along, height, H.gold);
  fan(25, 1, H.silver, { stars: 5, spread: 0.4, step: 0.12 });
  fan(26.6, 3, H.silver, { stars: 5, spread: 0.4, step: 0.12 });
  shell(31, 'willow', -20, 112, H.silver, { b: H.gold, turn: 0.4 });
  shell(37.5, 'willow', 26, 104, H.silver, { b: H.gold, turn: 0.4 });
  for (const i of [0, 4]) mine(43, i, H.gold, { grain: 0.7, trail: 0.7 });
  mine(44.6, 2, H.gold, { grain: 0.7, trail: 0.7, speed: 58 });
  shell(50, 'chrys', 0, 108, H.gold, { heart: H.white });
  shell(57, 'willow', -56, 98, H.gold);
  shell(57.1, 'willow', 56, 98, H.gold);
  shell(63.5, 'kamuro', 0, 116, H.gold);

  yield;
  // 2. Red and white, one by one and then in pairs.
  for (let t = 77, k = 0; t < 140; t += rng.range(2.1, 3.1), k++) {
    const side = (k % 2 ? 1 : -1) * rng.range(12, 62);
    if (k % 4 === 3) {
      shell(t, 'peony', -side, high(), H.red);
      shell(t + 0.07, 'peony', side, high(), H.white);
    } else if (k % 4 === 1) shell(t, 'chrys', side, low(), H.silver, { heart: H.red });
    else shell(t, 'peony', side, rng.range(84, 116), H.red, { heart: k % 4 ? H.white : undefined });
    if (k % 5 === 2) mine(t + 1, k % 3 === 0 ? 0 : 4, H.red);
  }
  for (const i of [0, 2, 4]) mine(142, i, i === 2 ? H.white : H.red, { speed: 56 });
  shell(144.5, 'peony', 0, 112, H.red, { heart: H.white, scale: 1.18 });

  yield;
  // 3. The sea: blue and aqua, silver rings, and low fans that run along the front.
  for (let t = 155, k = 0; t < 214; t += rng.range(2.3, 3.3), k++) {
    const side = rng.range(-66, 66);
    shell(t, k % 3 === 1 ? 'dahlia' : 'peony', side, high(), k % 2 ? H.aqua : H.blue, { heart: k % 3 === 2 ? H.silver : undefined });
    if (k % 3 === 0) shell(t + 0.05, 'ring', side, 104, H.silver);
    if (k % 4 === 2) for (let i = 0; i < 5; i++) fan(t + 1 + i * 0.16, i, i % 2 ? H.aqua : H.blue, { stars: 5, spread: 0.36, light: 0.2 });
  }
  for (const along of [-50, 0, 50]) shell(218, 'chrys', along, 104 - Math.abs(along) * 0.12, H.silver, { b: H.blue, turn: 0.45 });

  yield;
  // 4. Palms of gold, some with green tips.
  for (let t = 230, k = 0; t < 286; t += rng.range(3.1, 4.2), k++) {
    const side = [0, -48, 40, -22, 60, -64][k % 6]!;
    shell(t, 'palm', side, rng.range(84, 104), H.gold, k % 2 ? { b: H.green, turn: 0.55 } : {});
    if (k % 3 === 2) shell(t + 1.4, 'crackle', -side * 0.7, low(), H.gold);
    if (k % 3 === 0) for (const i of [1, 3]) mine(t + 1.7, i, H.green, { stars: 40 });
  }
  for (const along of [-58, 0, 58]) shell(290.5, 'palm', along, 98, H.gold, { b: H.green, turn: 0.6 });

  yield;
  // 5. Everything stays low: roman candles that cross, fans and mines.
  candles(302, 24, 0, [H.lemon, H.pink], 0.38);
  candles(302, 24, 4, [H.lemon, H.pink], -0.38);
  for (let k = 0; k < 6; k++) fan(306 + k * 3.6, 2, k % 2 ? H.violet : H.lemon, { stars: 7, spread: 0.5, step: k % 2 ? 0.07 : 0 });
  candles(330, 26, 1, [H.aqua, H.lime], -0.3);
  candles(330, 26, 3, [H.aqua, H.lime], 0.3);
  for (let k = 0; k < 7; k++) mine(331 + k * 3.4, [2, 0, 4][k % 3]!, [H.violet, H.pink, H.aqua][k % 3]!, { speed: 56 });
  for (let i = 0; i < 5; i++) fan(358, i, H.gold, { stars: 5, spread: 0.42, light: 0.25 });

  yield;
  // 6. Rings and hearts of another colour.
  for (let t = 370, k = 0; t < 424; t += rng.range(2.6, 3.5), k++) {
    const side = (k % 2 ? 1 : -1) * rng.range(8, 58), h = high();
    const [a, b] = [[H.violet, H.lemon], [H.green, H.pink], [H.orange, H.aqua]][k % 3]! as [Hue, Hue];
    shell(t, 'ring', side, h, a);
    if (k % 2) shell(t + 0.04, 'ring', -side, h - 10, b);
    else shell(t + 0.04, 'peony', side + 3, h, b, { scale: 0.62, stars: 70 });
  }
  for (const along of [-46, 0, 46]) shell(428, 'ring', along, 106, along ? H.violet : H.lemon, { heart: H.white });

  yield;
  // 7. Crossettes: each star breaks into a cross.
  for (let t = 440, k = 0; t < 494; t += rng.range(2.4, 3.4), k++) {
    shell(t, 'crossette', rng.range(-60, 60), rng.range(84, 112), [H.silver, H.lemon, H.rose, H.lime][k % 4]!);
    if (k % 3 === 1) fan(t + 1.2, k % 2 ? 1 : 3, H.silver, { stars: 5, spread: 0.45, lean: k % 2 ? 0.2 : -0.2, trick: TRICK.none });
  }
  for (const along of [-40, 40]) shell(497.5, 'crossette', along, 108, H.white, { stars: 56 });

  yield;
  // 8. Golden rain. The longest and slowest scene.
  for (const [t, along, height] of [[509, 0, 118], [516, -52, 108], [522.5, 50, 110], [529, -18, 118], [535.5, 24, 104]] as const) shell(t, 'kamuro', along, height, H.gold);
  for (const [t, gap] of [[543, 40], [551, 62], [559, 30], [567, 56]] as const) for (const s of [-1, 1]) shell(t + s * 0.06, 'kamuro', s * gap, 112, H.gold, { stars: 168, light: 0.6 });
  for (const along of [-66, 0, 66]) shell(576, 'kamuro', along, along ? 106 : 120, H.gold, { light: 0.55 });
  for (let i = 0; i < 5; i++) mine(579.5, i, H.amber, { grain: 0.8, trail: 0.9, light: 0.15 });

  yield;
  // 9. A slow garden of white strobes above violet comets.
  for (let t = 598, k = 0; t < 648; t += rng.range(3.4, 4.6), k++) {
    shell(t, calm ? 'dahlia' : 'strobe', rng.range(-60, 60), high(), k % 3 === 1 ? H.lime : H.white);
    if (k % 2) for (const i of [0, 4]) fan(t + 1.6, i, H.violet, { stars: 5, spread: 0.36, lean: i ? -0.24 : 0.24, step: 0.1, light: 0.25 });
  }

  yield;
  // 10. Dahlias that change their colour.
  const change: readonly (readonly [Hue, Hue])[] = [[H.pink, H.green], [H.blue, H.gold], [H.red, H.aqua], [H.lemon, H.violet]];
  for (let t = 660, k = 0; t < 722; t += rng.range(2.3, 3.2), k++) {
    const [a, b] = change[k % 4]!;
    shell(t, k % 3 === 2 ? 'peony' : 'dahlia', (k % 2 ? 1 : -1) * rng.range(5, 66), rng.range(88, 116), a, { b, turn: 0.42, scale: k % 3 ? 1 : 1.15 });
    if (k % 6 === 5) mine(t + 1.2, 2, b, { spread: 0.34, stars: 80 });
  }
  for (const along of [-54, 0, 54]) shell(726, 'dahlia', along, 108, H.violet, { b: H.lemon, turn: 0.4 });

  yield;
  // 11. Fans that run from one end to the other and back.
  for (let k = 0; k < 9; k++) {
    const hue = [H.gold, H.red, H.aqua, H.lemon, H.violet][k % 5]!;
    for (let i = 0; i < 5; i++) fan(739 + k * 5.4 + i * 0.3, k % 2 ? 4 - i : i, hue, { stars: 5, spread: 0.3, lean: k % 2 ? -0.18 : 0.18, light: 0.22, speed: 50 });
    shell(739 + k * 5.4 + 3.6, k % 3 === 2 ? 'crackle' : 'peony', k % 2 ? -34 : 34, high(), hue, { heart: H.white });
  }

  yield;
  // 12. Crackle.
  for (let t = 800, k = 0; t < 858; t += rng.range(2.6, 3.8), k++) {
    shell(t, 'crackle', rng.range(-58, 58), rng.range(84, 114), k % 3 === 1 ? H.silver : H.gold);
    if (k % 4 === 2) for (const i of [1, 3]) mine(t + 1.3, i, H.silver, { trick: TRICK.crackle, tricked: 0.8, life: 1.2, grain: 0.7 });
    if (k % 4 === 0) shell(t + 1.4, 'peony', rng.range(-50, 50), low(), H.green, { scale: 0.85 });
  }
  for (const along of [-48, 48]) shell(862, 'crackle', along, 110, H.gold, { stars: 120 });

  yield;
  // 13. Deep breath: large silver willows, one at a time.
  for (const [t, along] of [[878, 0], [886, -44], [894, 46], [902, -10]] as const) shell(t, 'willow', along, 118, H.silver, { b: H.gold, turn: 0.55, scale: 1.2, stars: 128 });
  for (const along of [-60, 60]) shell(911, 'willow', along, 112, H.silver, { b: H.gold, turn: 0.5, scale: 1.1 });

  yield;
  // 14. The colours come back, a little faster each time.
  const all = [H.red, H.blue, H.green, H.lemon, H.pink, H.aqua, H.orange, H.violet];
  for (let t = 926, k = 0; t < 1062; k++) {
    const kind = (['peony', 'chrys', 'dahlia', 'ring', 'peony', 'crackle', 'palm', 'crossette'] as const)[k % 8]!;
    const hue = kind === 'palm' || kind === 'crackle' ? H.gold : all[(k * 3) % 8]!;
    const side = rng.range(16, 70) * (k % 2 ? 1 : -1);
    shell(t, kind, side, rng.range(80, 118), hue, { heart: k % 4 === 0 ? H.white : undefined });
    if (k % 3 === 2) shell(t + 0.06, 'peony', -side, rng.range(80, 110), all[(k * 3 + 1) % 8]!);
    if (k % 6 === 1) for (const i of [0, 4]) mine(t + 0.9, i, all[(k + 2) % 8]!);
    if (k % 6 === 4) fan(t + 1, 2, hue, { stars: 11, spread: 0.75 });
    t += 3 - 1.3 * ((t - 926) / 136);
  }
  for (const along of [-62, -22, 22, 62]) shell(1066, 'chrys', along, 108, H.silver, { heart: H.red, light: 0.45 });

  yield* finale(calm);
  // Fewer and slower: every second effect, with the light and the sound of what is left.
  const kept = calm ? list.filter((f, i) => f.sound === 'boom' || f.t < 70 || hashed(i) < 0.5) : list;
  if (calm) for (const f of kept) if (f.form !== FORM.one) Object.assign(f, { speed: f.speed * 0.8, drag: f.drag * 0.8, fall: f.fall * 0.8, trick: f.trick === TRICK.split ? f.trick : TRICK.none });
  kept.sort((p, q) => p.t - q.t);
  thinSmoke(kept);
  return kept;

  /** Three waves in the last two minutes. Everything overlaps, so the light stays steady and does not flash. */
  function* finale(quiet: boolean): Generator<void, void, void> {
    yield;
    const pace = quiet ? 2 : 1;
    const soft = { light: 0.34, dim: 2.8 };
    // First wave: colour from the ground to the top.
    for (let t = 1081, k = 0; t < 1114; t += rng.range(0.36, 0.62) * pace, k++) {
      shell(t, k % 5 === 3 ? 'chrys' : 'peony', rng.range(-74, 74), rng.range(80, 118), all[(k * 5) % 8]!, { ...soft, heart: k % 4 === 1 ? H.white : undefined });
      if (k % 6 === 4) for (const s of [-1, 1]) shell(t + 0.12, 'peony', s * rng.range(40, 84), rng.range(78, 100), all[(k + 1) % 8]!, soft);
      if (k % 5 === 0) for (let i = 0; i < 5; i++) fan(t + i * 0.12, i, all[(k + 3) % 8]!, { stars: 5, spread: 0.42, light: 0.12, dim: 2 });
    }
    yield;
    // Second wave: palms, crackle and rings above crossing candles.
    for (const [i, lean] of [[0, 0.4], [1, 0.16], [3, -0.16], [4, -0.4]] as const) candles(1114, 42, i, [H.lemon, H.red, H.aqua], lean, 0.7 * pace);
    for (let t = 1116, k = 0; t < 1154; t += rng.range(0.34, 0.58) * pace, k++) {
      const kind = (['palm', 'crackle', 'peony', 'crackle', 'ring', 'dahlia'] as const)[k % 6]!;
      shell(t, kind, rng.range(-78, 78), rng.range(78, 120), kind === 'palm' || kind === 'crackle' ? H.gold : all[(k * 3) % 8]!, soft);
      if (k % 5 === 2) for (const s of [-1, 1]) shell(t + 0.1, 'chrys', s * rng.range(36, 84), rng.range(84, 112), all[(k + 4) % 8]!, soft);
      if (k % 7 === 5) for (const i of [0, 2, 4]) mine(t, i, all[k % 8]!, { light: 0.15, dim: 2 });
    }
    yield;
    // Third wave: a wall of gold that hangs over the sea, with the last colours in front of it.
    for (let t = 1157, k = 0; t < 1188.5; t += rng.range(0.85, 1.2) * pace, k++) {
      shell(t, 'kamuro', [0, -62, 60, -30, 34, -84, 82][k % 7]!, rng.range(100, 124), H.gold, { ...soft, stars: 152 });
      if (k % 2) shell(t + 0.3, 'kamuro', [40, -40, 72, -72][(k >> 1) % 4]!, rng.range(88, 104), H.amber, { ...soft, stars: 120, scale: 0.85, light: 0.2 });
      if (k % 2) shell(t + 0.5, k % 4 === 1 ? 'crackle' : 'peony', rng.range(-70, 70), rng.range(80, 100), k % 4 === 1 ? H.silver : all[(k * 3) % 8]!, soft);
      if (k % 4 === 0) for (let i = 0; i < 5; i++) fan(t + 0.3, i, H.gold, { stars: 5, spread: 0.46, light: 0.12, dim: 2 });
    }
    for (const along of [-80, -40, 0, 40, 80]) shell(1190.2 + Math.abs(along) * 0.002, 'kamuro', along, 118 - Math.abs(along) * 0.12, H.gold, { ...soft, scale: 1.08, stars: 180 });
    yield;
  }
}

const hashed = (i: number): number => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;

/** Seconds that a cloud of smoke can be seen, and the time between two clouds. The other shells add none, so the number stays small. The finale smokes more. */
export const SMOKE_LIFE = 34;
const SMOKE_GAP = 1.5;
function thinSmoke(list: Fire[]): void {
  let last = -Infinity;
  for (const f of list) {
    if (!f.smoke) continue;
    if (f.t - last < (f.t > 1080 ? SMOKE_GAP * 0.8 : SMOKE_GAP)) f.smoke = 0;
    else last = f.t;
  }
}

/** Seconds after its start when the last spark of an effect is dark. */
export const span = (f: Fire): number => (f.stars - 1) * f.step + f.life * 1.14 + f.trail * 1.1 + (f.trick === TRICK.crackle ? 1.2 : 0);
/** The longest effect. A search back from "now" can stop there. */
export const LONGEST = 10;

/** Index of the first effect that starts at or after t. */
export function firstAfter(list: readonly Fire[], t: number): number {
  let low = 0, high = list.length;
  while (low < high) {
    const m = (low + high) >> 1;
    if (list[m]!.t < t) low = m + 1;
    else high = m;
  }
  return low;
}

export { DISPLAY_SECONDS };
