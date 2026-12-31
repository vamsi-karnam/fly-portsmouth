/**
 * Engines and wheels as loops. The game changes the speed of the loop, so the pitch follows the engine. Each loop holds a
 * whole number of engine cycles, and the filters run twice around it, so the seam cannot be heard.
 */
import { Rng } from '../../core/rng';
import { MovingFilter } from '../synth';
import { level, ping, pluck, type Samples, seamless, silence, TAU, wash } from './dsp';

interface Motor {
  /** Explosions per second at the normal speed of the loop, and how many cylinders give their own colour. */
  readonly fire: number;
  readonly cylinders: number;
  /** Difference from one explosion to the next, 0 to 1. */
  readonly rough: number;
  /** Sharpness of the push into the exhaust, seconds. */
  readonly push: number;
  /** Tones of the exhaust and the body: Hz, sharpness, strength. */
  readonly body: readonly [hertz: number, q: number, gain: number][];
  /** Knock of the injectors: Hz, sharpness, strength. */
  readonly knock?: readonly [hertz: number, q: number, gain: number];
  readonly hiss?: number;
  /** Turning parts that whine: multiple of the firing rate, strength. */
  readonly whine?: readonly [multiple: number, gain: number][];
}

const LOOP = 2;

function motor(rate: number, seed: number, m: Motor): Samples {
  const rng = new Rng(seed);
  const cycles = Math.round((m.fire * LOOP) / m.cylinders);
  const shots = cycles * m.cylinders;
  const n = Math.round(rate * LOOP);
  const push = new Float64Array(n), knock = new Float64Array(n);
  const own = Array.from({ length: m.cylinders }, () => rng.range(1 - m.rough * 0.5, 1));
  const late = Array.from({ length: m.cylinders }, () => rng.range(-0.06, 0.06) * m.rough);
  for (let s = 0; s < shots; s++) {
    const c = s % m.cylinders;
    const at = Math.round(((s + late[c]! + 1) / shots) * n) % n;
    const strength = own[c]! * rng.range(1 - m.rough * 0.35, 1);
    const length = Math.round(m.push * 7 * rate);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const k = (at + i) % n;
      // The gas needs a moment to leave the valve; without it each explosion would be a click.
      push[k] = push[k]! + strength * (1 - Math.exp(-t / (m.push * 0.3))) * (Math.exp(-t / m.push) - 0.55 * Math.exp(-t / (m.push * 2.2)) + (rng.next() - 0.5) * 0.5 * Math.exp(-t / (m.push * 1.6)));
      if (m.knock) knock[k] = knock[k]! + strength * (rng.next() * 2 - 1) * Math.exp(-t / 0.0016);
    }
  }
  const out = silence(rate, LOOP);
  const run = (input: Float64Array, hertz: number, q: number, gain: number) => {
    const f = new MovingFilter(rate);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      const y = f.run(input[i]!, hertz, q).band * gain;
      if (pass) out[i] = out[i]! + y;
    }
  };
  for (const [hertz, q, gain] of m.body) run(push, hertz, q, gain);
  if (m.knock) run(knock, ...m.knock);
  if (m.hiss) {
    const air = Float64Array.from({ length: n }, () => (rng.next() * 2 - 1));
    run(air, 1100, 0.5, m.hiss);
  }
  // Walls, road and body throw each explosion back many times: a rumble, not a row of beats.
  const dry = out.slice();
  for (let k = 0; k < 6; k++) {
    const late = Math.round((0.0031 + 0.0034 * k + rng.range(0, 0.0028)) * rate);
    const gain = (k % 2 ? -0.3 : 0.36) * Math.exp(-k * 0.2);
    for (let i = 0; i < n; i++) out[i] = out[i]! + gain * dry[(i - late + n) % n]!;
  }
  const mean = Math.sqrt(out.reduce((s, v) => s + v * v, 0) / n) || 1;
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i]! / (3.4 * mean)) * 3.4 * mean;
  for (const [multiple, gain] of m.whine ?? []) {
    // A whole number of waves in the loop.
    const waves = Math.round(multiple * m.fire * LOOP);
    for (let i = 0; i < n; i++) out[i] = out[i]! + Math.sin((TAU * waves * i) / n) * gain * (1 + 0.25 * Math.sin((TAU * 7 * i) / n));
  }
  return level(out, -20);
}

export const ENGINES = {
  /** Small petrol engine at 1,300 turns a minute. */
  petrol: (rate: number) => motor(rate, 21, { fire: 44, cylinders: 4, rough: 0.35, push: 0.0022, body: [[95, 1.6, 0.7], [205, 2, 0.9], [420, 2, 1.1], [820, 1.4, 0.7]], hiss: 0.03 }),
  /** Diesel of a van or a taxi: the same rhythm with a dry knock. */
  diesel: (rate: number) => motor(rate, 22, { fire: 40, cylinders: 4, rough: 0.5, push: 0.003, body: [[88, 1.8, 0.7], [215, 2.2, 1], [450, 2.2, 1], [900, 1.5, 0.5]], knock: [1900, 1.2, 0.42], hiss: 0.03 }),
  /** Six slow cylinders at the back of a bus. */
  bus: (rate: number) => motor(rate, 23, { fire: 45, cylinders: 6, rough: 0.4, push: 0.0042, body: [[72, 2, 0.8], [150, 2.2, 1], [320, 2, 1.1], [640, 1.6, 0.8]], knock: [1300, 1.1, 0.4], hiss: 0.04, whine: [[17.5, 0.012]] }),
  lorry: (rate: number) => motor(rate, 24, { fire: 42, cylinders: 6, rough: 0.55, push: 0.0045, body: [[66, 2, 0.8], [135, 2.2, 1], [285, 2.2, 1.2], [560, 1.8, 0.9]], knock: [1500, 1.1, 0.5], hiss: 0.05 }),
  /** Two cylinders and a short exhaust. */
  motorbike: (rate: number) => motor(rate, 25, { fire: 60, cylinders: 2, rough: 0.6, push: 0.0018, body: [[120, 1.6, 0.7], [270, 2, 1], [580, 2, 1.1], [1200, 1.4, 0.9]], hiss: 0.03 }),
  /** Marine diesel under a deck. */
  boat: (rate: number) => motor(rate, 26, { fire: 26, cylinders: 4, rough: 0.6, push: 0.005, body: [[70, 2.2, 0.9], [155, 2.4, 1.1], [340, 2, 1], [680, 1.6, 0.4]], knock: [900, 1.2, 0.35], hiss: 0.02 }),
} as const;

/** Electric motor of a scooter: a thin whine of the magnets. */
export function scooter(rate: number): Samples {
  const out = silence(rate, 1);
  const n = out.length;
  const rng = new Rng(27);
  for (const [hertz, gain] of [[620, 1], [1240, 0.5], [1860, 0.32], [3720, 0.1], [310, 0.2]] as const) for (let i = 0; i < n; i++) out[i] = out[i]! + Math.sin((TAU * hertz * i) / n) * gain * (1 + 0.2 * Math.sin((TAU * 23 * i) / n));
  const hum = silence(rate, 1.2);
  wash(hum, rate, rng, 0, 1.2, () => 900, 0.7, () => 1.2);
  const wheels = seamless(hum, rate, 0.2);
  for (let i = 0; i < n; i++) out[i] = out[i]! + wheels[i]!;
  return level(out, -20);
}

/** The free wheel of a bicycle ticks when the rider rolls. */
export function bicycle(rate: number): Samples {
  const out = silence(rate, 1);
  const rng = new Rng(28);
  const f = new MovingFilter(rate);
  for (let k = 0; k < 16; k++) {
    const at = Math.round((k / 16) * out.length);
    const gain = rng.range(0.7, 1);
    for (let i = 0; i < rate * 0.012; i++) {
      const v = f.run((rng.next() * 2 - 1) * Math.exp(-i / (rate * 0.0016)), 3600, 2.2).band;
      out[(at + i) % out.length] = out[(at + i) % out.length]! + v * gain;
    }
  }
  const roll = silence(rate, 1.2);
  wash(roll, rate, rng, 0, 1.2, () => 1500, 0.6, () => 0.035);
  const tyres = seamless(roll, rate, 0.2);
  for (let i = 0; i < out.length; i++) out[i] = out[i]! + tyres[i]!;
  return level(out, -24);
}

/** Tyres on asphalt: a broad noise with its top near 900 Hz. Wet roads add the hiss of the spray. */
export function tyres(rate: number, wet: boolean): Samples {
  const rng = new Rng(wet ? 30 : 29);
  const out = silence(rate, 3.4);
  if (wet) {
    wash(out, rate, rng, 0, 3.4, () => 4200, 0.45, (t) => 1 + 0.15 * Math.sin(t * 9));
    wash(out, rate, rng, 0, 3.4, () => 1500, 0.6, () => 0.5);
  } else {
    wash(out, rate, rng, 0, 3.4, () => 880, 0.75, (t) => 1 + 0.12 * Math.sin(t * 11));
    wash(out, rate, rng, 0, 3.4, () => 230, 0.8, () => 0.7);
    wash(out, rate, rng, 0, 3.4, () => 2600, 0.6, () => 0.18);
  }
  return level(seamless(out, rate, 0.4), -20);
}

/** Steel wheels: a low roll with a light ring, and the two axles of each bogie over a joint. */
export function rails(rate: number): Samples {
  const rng = new Rng(33);
  const long = 3.2, out = silence(rate, long + 0.4);
  wash(out, rate, rng, 0, long + 0.4, () => 190, 0.7, (t) => 1 + 0.15 * Math.sin(t * 7));
  wash(out, rate, rng, 0, long + 0.4, () => 1250, 1.4, () => 0.22);
  for (let t = 0.05; t < long; t += 0.8) for (const [late, gain] of [[0, 1], [0.12, 0.85], [0.33, 0.7], [0.45, 0.6]] as const) {
    wash(out, rate, rng, t + late, 0.09, () => 330, 1.1, (u) => 2.6 * gain * pluck(u, 0.002, 0.02));
    ping(out, rate, t + late, 980, 0.012, 0.35 * gain);
  }
  return level(seamless(out, rate, 0.4), -20);
}

/** Hovercraft: lift fans and two big propellers. The blades beat about 85 times a second. */
export function hovercraft(rate: number): Samples {
  const rng = new Rng(31);
  const raw = silence(rate, LOOP + 0.4);
  wash(raw, rate, rng, 0, LOOP + 0.4, () => 420, 0.45, () => 1);
  wash(raw, rate, rng, 0, LOOP + 0.4, () => 1900, 0.5, () => 0.4);
  const out = seamless(raw, rate, 0.4);
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const p = (TAU * i) / n;
    const blades = Math.sin(p * 170) * 0.5 + Math.sin(p * 340) * 0.34 + Math.sin(p * 510) * 0.24 + Math.sin(p * 680) * 0.16 + Math.sin(p * 1020) * 0.08 + Math.sin(p * 174) * 0.3;
    out[i] = out[i]! * (1 + 0.35 * Math.sin(p * 170)) + blades * 0.5;
  }
  return level(out, -20);
}

/** Water along a hull. */
export function wake(rate: number): Samples {
  const rng = new Rng(32);
  const out = silence(rate, 3.5);
  wash(out, rate, rng, 0, 3.5, (t) => 700 + 180 * Math.sin(t * 3.1), 0.6, (t) => 0.8 + 0.3 * Math.sin(t * 5.3) + 0.2 * Math.sin(t * 8.9));
  wash(out, rate, rng, 0, 3.5, () => 2900, 0.6, (t) => 0.3 + 0.12 * Math.sin(t * 6.7));
  return level(seamless(out, rate, 0.5), -20);
}
