/** Horns, bells of bicycles, crossing signals, bus doors. */
import { Rng } from '../../core/rng';
import { echoes, finish, harmonics, ping, pluck, silence, tone, wash, type Samples } from './dsp';

const STREET: [number, number, number][] = [[0.055, 0.22, 2600], [0.13, 0.16, 1900], [0.24, 0.1, 1300], [0.41, 0.05, 900]];

/**
 * Car horns are two steel plates that sound together, about a third apart, with strong harmonics around 2 to 3 kHz.
 * `beats` = start and length of each push of the button, seconds.
 */
function plates(rate: number, seed: number, low: number, high: number, bright: number, beats: readonly [number, number][]): Samples {
  const rng = new Rng(seed);
  const end = beats[beats.length - 1]!;
  const out = silence(rate, end[0] + end[1] + 0.6);
  for (const [at, length] of beats) {
    for (const hertz of [low * rng.range(0.99, 1.01), high * rng.range(0.99, 1.01)]) {
      // The plate needs a moment to reach its pitch.
      const bend = (t: number) => 1 - 0.035 * Math.exp(-t / 0.014) + 0.0012 * Math.sin(t * 190);
      tone(out, rate, at, length, hertz, harmonics(22, 0.75, hertz, bright, 0.95), 0.5, 0.009, 0.035, bend);
    }
  }
  return finish(echoes(out, rate, STREET), rate, 0.8, 0.002, 0.1);
}

export const carHorn = (rate: number, variant: number): Samples =>
  variant === 0 ? plates(rate, 1, 415, 512, 2500, [[0, 0.42]])
  : variant === 1 ? plates(rate, 2, 436, 545, 2900, [[0, 0.13], [0.24, 0.3]])
  : plates(rate, 3, 392, 494, 2300, [[0, 0.95]]);

export const vanHorn = (rate: number): Samples => plates(rate, 4, 335, 422, 2000, [[0, 0.55]]);
export const busHorn = (rate: number): Samples => plates(rate, 5, 262, 330, 1500, [[0, 0.75]]);

/** Air horns: trumpets with a slower start, a chord and a rough breath of air. */
function trumpets(rate: number, seed: number, notes: readonly number[], length: number, tail: number, attack: number, fall: number, bright: number, taps: [number, number, number][]): Samples {
  const rng = new Rng(seed);
  const out = silence(rate, length + tail);
  for (const hertz of notes) {
    const wobble = rng.range(4, 6);
    const bend = (t: number) => 1 - 0.05 * Math.exp(-t / (attack * 0.8)) + 0.0016 * Math.sin(t * wobble * 6) - (t > length - 0.12 ? (t - length + 0.12) * 0.25 : 0);
    tone(out, rate, 0, length, hertz * rng.range(0.997, 1.003), harmonics(26, fall, hertz, bright, 1.2), 0.5, attack, 0.14, bend);
  }
  wash(out, rate, rng, 0, length, () => 1700, 0.6, (t) => 0.05 * Math.min(1, t / attack, (length - t) / 0.14));
  return finish(echoes(out, rate, taps), rate, 0.8, 0.004, tail * 0.6);
}

export const lorryHorn = (rate: number): Samples => trumpets(rate, 6, [174, 220], 1.05, 0.8, 0.05, 0.6, 900, [[0.08, 0.25, 1800], [0.19, 0.18, 1200], [0.36, 0.1, 800], [0.55, 0.05, 600]]);
/** Rule 33 of the collision regulations: small ships sound high, large ships low. */
export const ferryHorn = (rate: number): Samples => trumpets(rate, 7, [247, 311], 1.9, 1.6, 0.09, 0.75, 800, [[0.17, 0.24, 1500], [0.42, 0.17, 1000], [0.78, 0.1, 700], [1.2, 0.05, 500]]);
export const shipHorn = (rate: number): Samples =>
  trumpets(rate, 8, [92, 116, 138], 4.6, 3.6, 0.35, 0.72, 420, [[0.31, 0.3, 900], [0.74, 0.24, 650], [1.35, 0.16, 450], [2.1, 0.1, 350], [2.9, 0.05, 280]]);

/** The thumb turns two small wheels against the bell: a fast row of strikes on thin steel, twice. */
export function bikeBell(rate: number): Samples {
  const rng = new Rng(9);
  const out = silence(rate, 1.5);
  for (const start of [0, 0.21]) {
    for (let i = 0; i < 9; i++) {
      const at = start + i * 0.0115 + rng.range(0, 0.002);
      const hit = 0.4 + 0.6 * Math.sin(((i + 1) / 10) * Math.PI);
      for (const [hertz, tau, gain] of [[2230, 0.24, 0.6], [2262, 0.2, 0.4], [5150, 0.13, 0.5], [5210, 0.1, 0.3], [8700, 0.05, 0.28]] as const) ping(out, rate, at, hertz, tau * rng.range(0.9, 1.1), gain * hit);
      ping(out, rate, at, 6400, 0.001, 0.6 * hit);
    }
  }
  return finish(out, rate, 0.7, 0.001, 0.2);
}

/** The quick pips of a British signal crossing while the green figure shows. */
export function crossingBeep(rate: number): Samples {
  const out = silence(rate, 5);
  for (let i = 0; i < 25; i++) tone(out, rate, i * 0.2, 0.095, 1980, [{ k: 1, gain: 1 }, { k: 2, gain: 0.22 }, { k: 3, gain: 0.3 }, { k: 5, gain: 0.08 }], 0.5, 0.003, 0.006);
  return finish(out, rate, 0.6);
}

/** Air out of the cylinders, the doors fold, a soft knock at the end. */
export function busDoors(rate: number): Samples {
  const rng = new Rng(11);
  const out = silence(rate, 1.75);
  wash(out, rate, rng, 0, 0.62, (t) => 5200 - 2600 * t, 0.7, (t) => 0.8 * pluck(t, 0.012, 0.16));
  wash(out, rate, rng, 0.28, 0.9, (t) => 900 + 500 * Math.sin(t * 5), 1.2, (t) => 0.22 * Math.sin(Math.min(1, t / 0.9) * Math.PI));
  for (const [at, gain] of [[1.12, 1], [1.19, 0.45]] as const) {
    wash(out, rate, rng, at, 0.2, () => 210, 1.4, (t) => 2.4 * gain * pluck(t, 0.003, 0.035));
    ping(out, rate, at, 640, 0.02, 0.35 * gain);
  }
  return finish(out, rate, 0.75, 0.002, 0.1);
}

/** The short sneeze of the air brakes when a bus or a lorry stands. */
export function airBrake(rate: number): Samples {
  const rng = new Rng(12);
  const out = silence(rate, 0.7);
  wash(out, rate, rng, 0, 0.7, (t) => 3800 + 2600 * Math.exp(-t / 0.05), 0.6, (t) => pluck(t, 0.004, 0.11));
  wash(out, rate, rng, 0, 0.2, () => 420, 1, (t) => 0.7 * pluck(t, 0.004, 0.03));
  return finish(out, rate, 0.7, 0.001, 0.15);
}
