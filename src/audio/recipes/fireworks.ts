/** The sounds of a fireworks display: the thump of the mortar, the bang of a shell, and crackle. Distance and delay come later, in the mix. */
import { Rng } from '../../core/rng';
import { echoes, finish, grains, peakOf, ping, pluck, silence, wash, type Samples } from './dsp';

const TAU = Math.PI * 2;

/** A short push of air: a low tone that falls quickly. */
function push(out: Samples, rate: number, at: number, high: number, low: number, tau: number, gain: number): void {
  let phase = 0;
  for (let i = Math.round(at * rate), n = 0; i < out.length && n < tau * 8 * rate; i++, n++) {
    const t = n / rate;
    phase += (TAU * (low + (high - low) * Math.exp(-t / 0.05))) / rate;
    out[i] = out[i]! + Math.sin(phase) * pluck(t, 0.003, tau) * gain;
  }
}

/** A bang is too loud for the air and for every ear: its top is round. This keeps the body and the roll audible. */
function press(out: Samples, drive: number): Samples {
  const top = peakOf(out) || 1;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i]! / top) * drive);
  return out;
}

/** The shell leaves its mortar: a dull thump, gas, and a breath of the rising shell. */
export function lift(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 401 + 3);
  const out = silence(rate, 1.3);
  push(out, rate, 0.002, rng.range(150, 185), rng.range(52, 62), 0.075, 1);
  wash(out, rate, rng, 0, 0.35, (t) => 240 + 1100 * Math.exp(-t / 0.02), 0.7, (t) => 0.95 * pluck(t, 0.002, 0.04));
  wash(out, rate, rng, 0.05, 1.1, (t) => 700 + 500 * t, 1.1, (t) => 0.09 * pluck(t, 0.12, 0.3));
  echoes(out, rate, [[0.19, 0.2, 700], [0.41, 0.12, 450]]);
  return finish(press(out, 1.8), rate, 0.75, 0.001, 0.3);
}

/** A shell opens. The houses along the common send the bang back three times. "deep" is a large shell. */
export function burst(rate: number, seed: number, deep: boolean): Samples {
  const rng = new Rng(seed * 409 + (deep ? 71 : 11));
  const k = deep ? 0.72 : 1;
  const out = silence(rate, deep ? 3.4 : 2.7);
  // The edge of the shock wave, then the body, then the roll.
  wash(out, rate, rng, 0, 0.09, () => 2600 * k, 0.6, (t) => (deep ? 0.9 : 1.5) * pluck(t, 0.0006, 0.009), 'high');
  wash(out, rate, rng, 0, 0.5, (t) => 210 * k + 1500 * k * Math.exp(-t / 0.018), 0.7, (t) => 1.9 * pluck(t, 0.0015, deep ? 0.085 : 0.055));
  push(out, rate, 0.001, 170 * k, rng.range(44, 54) * k, deep ? 0.17 : 0.11, 1.15);
  const uneven = rng.range(4, 7), phase = rng.range(0, 6);
  wash(out, rate, rng, 0.06, deep ? 3.2 : 2.5, (t) => 95 + 210 * Math.exp(-t / 0.35), 0.8, (t) => 1.15 * pluck(t, 0.05, deep ? 0.8 : 0.55) * (0.75 + 0.35 * Math.sin(t * uneven + phase)));
  const j = () => rng.range(0.9, 1.12);
  echoes(out, rate, [[0.27 * j(), 0.26, 1100], [0.58 * j(), 0.17, 700], [1.02 * j(), 0.11, 420]]);
  return finish(press(out, 2.6), rate, 0.9, 0.0005, 0.6);
}

/** Hundreds of small dry bangs, most of them in the first second. */
export function crackle(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 419 + 29);
  const seconds = 2.3;
  const out = silence(rate, seconds);
  grains(out, rate, rng, 0.02, seconds - 0.4, (t) => 170 * Math.min(1, t / 0.18) * Math.exp(-Math.max(0, t - 0.5) / 0.42), () => ({ hertz: rng.range(1300, 6800), tau: rng.range(0.0007, 0.0032), gain: 0.12 + 0.88 * rng.next() ** 3 }));
  // Each louder one has a little body.
  for (let i = 0; i < 26; i++) ping(out, rate, 0.08 + 1.3 * rng.next() ** 1.3, rng.range(380, 900), 0.004, rng.range(0.15, 0.5), -8);
  echoes(out, rate, [[0.16, 0.24, 2400], [0.37, 0.13, 1300]]);
  return finish(press(out, 1.8), rate, 0.6, 0.004, 0.4);
}
