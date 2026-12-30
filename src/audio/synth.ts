/** Sounds made by code. Pure functions without Web Audio, so the tests can check them. */
import { Rng } from '../core/rng';

/** State variable filter with a centre that can move at each sample (trapezoidal form, stable at any speed). */
export class MovingFilter {
  private a = 0;
  private b = 0;
  low = 0;
  band = 0;
  high = 0;
  constructor(private readonly rate: number) {}

  run(x: number, hertz: number, q: number): this {
    const g = Math.tan(Math.PI * Math.min(0.45, hertz / this.rate));
    const k = 1 / q;
    const h = 1 / (1 + g * (g + k));
    const band = (this.a + g * (x - this.b)) * h;
    const low = this.b + g * band;
    this.a = 2 * band - this.a;
    this.b = 2 * low - this.b;
    this.low = low;
    this.band = band * k;
    this.high = x - k * band - low;
    return this;
  }
}

/** White noise, about -9 dB RMS. */
export function noise(rate: number, seconds: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < out.length; i++) out[i] = rng.next() * 1.2 - 0.6;
  return out;
}

const bump = (t: number, centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));

/**
 * One wing beat of a large gull: a soft "whoomp" of pushed air on the down stroke, a low thump in the body, and the
 * rustle of the feathers, which comes back quietly when the wing goes up. Each seed gives a slightly different beat.
 */
export function flap(rate: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed * 7919 + 13);
  const seconds = 0.4;
  const out = new Float32Array(Math.round(rate * seconds));
  const air = new MovingFilter(rate);
  const feathers = new MovingFilter(rate);
  const peak = rng.range(0.07, 0.085);
  const top = rng.range(430, 570);
  const body = rng.range(74, 92);
  const rustle = rng.range(2600, 3400);
  let phase = 0;
  let grain = 1;
  let next = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = rng.next() * 2 - 1;
    // The air moves fastest in the middle of the stroke, so the pitch and the level rise and fall together.
    const stroke = t < peak ? Math.sin((Math.PI / 2) * (t / peak)) ** 2 : Math.exp(-(t - peak) / 0.052);
    const push = air.run(white, 170 + (top - 170) * stroke, 0.85).band * stroke;
    phase += (2 * Math.PI * (body * (1 - 0.45 * Math.min(1, t / 0.2)))) / rate;
    const thump = Math.sin(phase) * bump(t, peak * 0.9, 0.036);
    // Feathers do not hiss evenly: they brush in small grains of 2 to 7 ms.
    if (t >= next) {
      grain = rng.range(0.25, 1);
      next = t + rng.range(0.002, 0.007);
    }
    const brush = feathers.run(white, rustle, 0.7).band * grain * (bump(t, peak * 1.15, 0.045) + 0.34 * bump(t, 0.27, 0.04));
    // The thump stays small: phone and laptop speakers cannot play it, and on headphones it would sound like a drum.
    out[i] = push * 1.6 + thump * 0.1 + brush * 0.17;
  }
  // Level, and silence at both ends.
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const edge = Math.round(rate * 0.004);
  const tail = Math.round(rate * 0.05);
  for (let i = 0; i < out.length; i++) out[i]! *= (0.9 / max) * Math.min(1, i / edge, (out.length - 1 - i) / tail);
  return out;
}
