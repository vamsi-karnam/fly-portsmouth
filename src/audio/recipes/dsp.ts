/** Building blocks for the sounds that are made by code. Plain arithmetic on arrays: works in a worker and in the tests. */
import type { Rng } from '../../core/rng';
import { MovingFilter } from '../synth';

export type Samples = Float32Array<ArrayBuffer>;

export const TAU = Math.PI * 2;
export const silence = (rate: number, seconds: number): Samples => new Float32Array(Math.round(rate * seconds));
/** Bell curve around `centre`. */
export const bump = (t: number, centre: number, width: number): number => Math.exp(-(((t - centre) / width) ** 2));
/** Quick rise, then a natural decay. */
export const pluck = (t: number, rise: number, tau: number): number => (t < 0 ? 0 : t < rise ? t / rise : Math.exp(-(t - rise) / tau));
export const ramp = (a: number, b: number, t: number): number => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Frequency of a note: 69 is the A of 440 Hz. */
export const note = (n: number): number => 440 * 2 ** ((n - 69) / 12);

export interface Partial {
  /** Multiple of the base frequency. */
  readonly k: number;
  readonly gain: number;
  /** Decay in seconds. Without it the partial lasts as long as the tone. */
  readonly tau?: number;
}

/** Adds a tone made of partials. `bend` changes the pitch over the time of the tone. */
export function tone(out: Samples, rate: number, at: number, seconds: number, hertz: number, partials: readonly Partial[], gain: number, attack = 0.006, release = 0.03, bend?: (t: number) => number): void {
  const from = Math.max(0, Math.round(at * rate));
  const to = Math.min(out.length, Math.round((at + seconds) * rate));
  const live = partials.filter((p) => p.k * hertz < rate * 0.46);
  const phase = new Float64Array(live.length);
  const keep = Float64Array.from(live, (p) => (p.tau ? Math.exp(-1 / (p.tau * rate)) : 1));
  const level = Float64Array.from(live, (p) => p.gain * gain);
  for (let i = from; i < to; i++) {
    const t = (i - from) / rate;
    const f = (TAU * hertz * (bend ? bend(t) : 1)) / rate;
    const env = Math.min(1, t / attack, (seconds - t) / release);
    let sum = 0;
    for (let p = 0; p < live.length; p++) {
      phase[p] = phase[p]! + f * live[p]!.k;
      sum += Math.sin(phase[p]!) * level[p]!;
      level[p] = level[p]! * keep[p]!;
    }
    out[i] = out[i]! + sum * env;
  }
}

/** Partials of a pipe, a horn or a string: 1, 2, 3 ... with a falling strength and a bright region. */
export function harmonics(count: number, fall: number, hertz: number, bright = 0, width = 1): Partial[] {
  return Array.from({ length: count }, (_, i) => {
    const k = i + 1;
    const near = bright ? 0.25 + 1.6 * Math.exp(-((Math.log2((k * hertz) / bright) / width) ** 2)) : 1;
    return { k, gain: near / k ** fall };
  });
}

/** Adds filtered noise. hertz, q and level are functions of the time since `at`. `kind` picks the output of the filter. */
export function wash(out: Samples, rate: number, rng: Rng, at: number, seconds: number, hertz: (t: number) => number, q: number, level: (t: number) => number, kind: 'low' | 'band' | 'high' = 'band'): void {
  const filter = new MovingFilter(rate);
  const from = Math.max(0, Math.round(at * rate));
  const to = Math.min(out.length, Math.round((at + seconds) * rate));
  for (let i = from; i < to; i++) {
    const t = (i - from) / rate;
    out[i] = out[i]! + filter.run(rng.next() * 2 - 1, hertz(t), q)[kind] * level(t);
  }
}

/** One short ring of a small hard thing: a pebble, a drop, a switch. `rise` bends the pitch up, as in a bubble. */
export function ping(out: Samples, rate: number, at: number, hertz: number, tau: number, gain: number, rise = 0): void {
  const from = Math.round(at * rate);
  const n = Math.min(out.length - from, Math.round(tau * 6 * rate));
  if (from < 0 || hertz > rate * 0.46) return;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (TAU * hertz * (1 + rise * t)) / rate;
    out[from + i] = out[from + i]! + Math.sin(phase) * Math.exp(-t / tau) * gain * Math.min(1, i / 4);
  }
}

/** Many random pings. `density` is their number per second at each time. */
export function grains(out: Samples, rate: number, rng: Rng, at: number, seconds: number, density: (t: number) => number, make: (t: number) => { hertz: number; tau: number; gain: number; rise?: number }): void {
  for (let t = 0; t < seconds; ) {
    const d = density(t);
    if (d < 0.5) {
      t += 0.02;
      continue;
    }
    t += -Math.log(1 - rng.next()) / d;
    const g = make(t);
    ping(out, rate, at + t, g.hertz, g.tau, g.gain, g.rise);
  }
}

/** Echoes from the houses across the street: delay in seconds, strength, and what is left of the high tones, Hz. */
export function echoes(out: Samples, rate: number, taps: readonly [delay: number, gain: number, hertz: number][]): Samples {
  const dry = out.slice();
  for (const [delay, gain, hertz] of taps) {
    const shift = Math.round(delay * rate);
    const a = 1 - Math.exp((-TAU * hertz) / rate);
    let low = 0;
    for (let i = shift; i < out.length; i++) {
      low += a * (dry[i - shift]! - low);
      out[i] = out[i]! + low * gain;
    }
  }
  return out;
}

/** One-pole filters over the whole sound. */
export function shape(out: Samples, rate: number, highpass: number, lowpass: number): Samples {
  const a = 1 - Math.exp((-TAU * lowpass) / rate);
  const b = Math.exp((-TAU * highpass) / rate);
  let low = 0, high = 0, last = 0;
  for (let i = 0; i < out.length; i++) {
    low += a * (out[i]! - low);
    high = b * (high + low - last);
    last = low;
    out[i] = high;
  }
  return out;
}

export const peakOf = (x: Samples): number => {
  let max = 0;
  for (const v of x) max = Math.max(max, Math.abs(v));
  return max;
};
export const rmsOf = (x: Samples): number => {
  let sum = 0;
  for (const v of x) sum += v * v;
  return Math.sqrt(sum / x.length);
};

/** Sets the peak and makes both ends silent. */
export function finish(out: Samples, rate: number, peak = 0.8, fadeIn = 0.002, fadeOut = 0.03): Samples {
  const max = peakOf(out) || 1;
  const a = Math.max(1, Math.round(rate * fadeIn)), b = Math.max(1, Math.round(rate * fadeOut));
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * (peak / max) * Math.min(1, i / a, (out.length - 1 - i) / b);
  return out;
}

/** Sets the mean level of a sound without pauses, dB. */
export function level(out: Samples, db: number): Samples {
  const k = Math.min(10 ** (db / 20) / (rmsOf(out) || 1), 0.98 / (peakOf(out) || 1));
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * k;
  return out;
}

/** Folds the last part over the start, so that the sound repeats without a seam. The result is shorter by `cross`. */
export function seamless(x: Samples, rate: number, cross: number): Samples {
  const c = Math.round(cross * rate);
  const n = x.length - c;
  const out = x.slice(0, n);
  for (let i = 0; i < c; i++) {
    const k = ((i + 0.5) / c) * (Math.PI / 2);
    out[i] = x[i]! * Math.sin(k) + x[n + i]! * Math.cos(k);
  }
  return out;
}
