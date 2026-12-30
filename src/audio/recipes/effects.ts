/** Small noises of mischief, and of the screens. */
import { Rng } from '../../core/rng';
import { bump, finish, grains, ping, pluck, ramp, silence, wash, type Samples } from './dsp';

/** From above: a wet slap with a squelch and two late drops. */
export function splat(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 311 + 1);
  const out = silence(rate, 0.75);
  wash(out, rate, rng, 0.004, 0.3, (t) => 320 + 1500 * Math.exp(-t / 0.018), 0.9, (t) => 1.7 * pluck(t, 0.003, 0.045));
  wash(out, rate, rng, 0.004, 0.3, (t) => 3200 - 5000 * t, 0.6, (t) => 0.5 * pluck(t, 0.002, 0.03));
  for (let i = 0; i < 6; i++) ping(out, rate, 0.02 + i * rng.range(0.018, 0.034), rng.range(260, 620), rng.range(0.012, 0.03), rng.range(0.3, 0.7), rng.range(4, 14));
  for (const at of [0.34, 0.47]) ping(out, rate, at + rng.range(0, 0.05), rng.range(800, 1300), 0.012, 0.22, 10);
  return finish(out, rate, 0.8, 0.001, 0.1);
}

/** Two quick swallows of a happy gull. */
export function gulp(rate: number): Samples {
  const rng = new Rng(317);
  const out = silence(rate, 0.62);
  for (const [at, f] of [[0.02, 1], [0.27, 0.86]] as const) {
    ping(out, rate, at, 190 * f, 0.045, 0.9, 7);
    ping(out, rate, at + 0.055, 430 * f, 0.03, 0.7, -4);
    ping(out, rate, at + 0.09, 560 * f, 0.016, 0.35, 5);
    wash(out, rate, rng, at, 0.14, () => 750 * f, 2, (t) => 0.5 * bump(t, 0.05, 0.025));
  }
  return finish(out, rate, 0.75, 0.002, 0.08);
}

/** Chips: crisp outside. Three bites, and the paper. */
export function crunch(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 331 + 5);
  const out = silence(rate, 0.95);
  for (const [at, g] of [[0.02, 1], [0.27, 0.8], [0.52, 0.6]] as const) {
    grains(out, rate, rng, at, 0.13, (t) => 900 * pluck(t, 0.006, 0.05), () => ({ hertz: 900 + 5200 * rng.next(), tau: rng.range(0.0004, 0.0022), gain: g * (0.2 + 0.9 * rng.next() ** 3) }));
    wash(out, rate, rng, at, 0.14, () => 650, 1.2, (t) => 0.8 * g * pluck(t, 0.008, 0.035));
  }
  grains(out, rate, rng, 0.05, 0.8, () => 90, () => ({ hertz: rng.range(3500, 8000), tau: 0.0008, gain: rng.range(0.02, 0.16) }));
  return finish(out, rate, 0.7, 0.002, 0.08);
}

/** A gull meets the sea. */
export function splash(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 337 + 7);
  const out = silence(rate, 1.5);
  wash(out, rate, rng, 0, 0.5, (t) => 380 + 900 * Math.exp(-t / 0.04), 0.8, (t) => 1.6 * pluck(t, 0.008, 0.07));
  wash(out, rate, rng, 0.02, 1.1, (t) => 3600 - 1700 * t, 0.5, (t) => 0.75 * pluck(t, 0.05, 0.2));
  for (let i = 0; i < 9; i++) ping(out, rate, 0.06 + rng.range(0, 0.45), rng.range(260, 900), rng.range(0.015, 0.04), rng.range(0.2, 0.5), rng.range(3, 9));
  grains(out, rate, rng, 0.2, 1.1, (t) => 160 * Math.exp(-t / 0.35), () => ({ hertz: rng.range(1100, 4200), tau: rng.range(0.002, 0.008), gain: rng.range(0.03, 0.2), rise: 7 }));
  return finish(out, rate, 0.8, 0.003, 0.3);
}

/** A mechanical camera: mirror up, curtain, mirror down. */
export function shutter(rate: number): Samples {
  const rng = new Rng(347);
  const out = silence(rate, 0.32);
  for (const [at, g] of [[0.004, 1], [0.062, 0.55], [0.115, 0.9]] as const) {
    for (const hertz of [1450, 2700, 4300, 6900]) ping(out, rate, at + rng.range(0, 0.002), hertz * rng.range(0.94, 1.06), rng.range(0.0015, 0.005), 0.45 * g);
    wash(out, rate, rng, at, 0.05, () => 480, 1.2, (t) => 1.4 * g * pluck(t, 0.001, 0.008));
  }
  wash(out, rate, rng, 0.01, 0.12, () => 5200, 0.8, (t) => 0.16 * bump(t, 0.05, 0.035));
  return finish(out, rate, 0.6, 0.0005, 0.06);
}

/** The world runs forward: air that turns faster and slower again, and a clock that hurries. Six seconds, as the clock needs. */
export function clockSwish(rate: number): Samples {
  const rng = new Rng(349);
  const seconds = 6.2;
  const out = silence(rate, seconds);
  const speed = (t: number) => ramp(0, 2.6, t) * (1 - ramp(3.6, 6.1, t));
  for (const [low, span, turn, g] of [[380, 900, 2.6, 1], [900, 2100, 3.7, 0.5]] as const) {
    let phase = 0;
    wash(out, rate, rng, 0, seconds, (t) => {
      phase += ((turn + 10 * speed(t)) / rate) * Math.PI;
      return low + span * speed(t) * (0.75 + 0.35 * Math.sin(phase));
    }, 1.6, (t) => g * speed(t) * (0.7 + 0.3 * Math.sin(phase + 1)));
  }
  for (let t = 0.05, k = 0; t < seconds - 0.1; k++, t += 0.3 - 0.245 * speed(t)) {
    const g = 0.5 - 0.25 * speed(t);
    ping(out, rate, t, k % 2 ? 2300 : 2900, 0.0035, g);
    ping(out, rate, t, 5200, 0.001, g * 0.6);
  }
  return finish(out, rate, 0.55, 0.05, 0.4);
}

/** Distant traffic of a city: no single car, only the hum of many. Two channels with their own slow waves. */
export function cityHum(rate: number, channel: number): Samples {
  const rng = new Rng(353 + channel);
  const seconds = 13;
  const raw = silence(rate, seconds);
  const waves = Array.from({ length: 9 }, () => ({ at: rng.range(1, seconds - 1), width: rng.range(0.8, 1.8), gain: rng.range(0.2, 0.7), hertz: rng.range(420, 900) }));
  const near = (t: number) => waves.reduce((s, w) => s + w.gain * bump(t, w.at, w.width), 0);
  wash(raw, rate, rng, 0, seconds, () => 170, 0.6, (t) => 1 + 0.35 * near(t));
  wash(raw, rate, rng, 0, seconds, (t) => 480 + 160 * Math.sin(t * 0.9 + channel), 0.6, (t) => 0.3 + 0.32 * near(t));
  wash(raw, rate, rng, 0, seconds, () => 1100, 0.6, (t) => 0.05 + 0.1 * near(t));
  return raw;
}
