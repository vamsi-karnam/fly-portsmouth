import { describe, expect, it } from 'vitest';
import { gustiness, nextBeat, windMix, type FlightState } from '../src/audio/flight';
import { flap, noise } from '../src/audio/synth';
import { Rng } from '../src/core/rng';

const RATE = 44100;
const rms = (x: Float32Array, from = 0, to = x.length) => Math.sqrt(x.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
/** Share of the energy below a frequency, by a plain Fourier sum on a coarse grid. */
function shareBelow(x: Float32Array, hertz: number): number {
  let low = 0;
  let all = 0;
  for (let f = 40; f < 8000; f *= 1.06) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < x.length; i++) {
      re += x[i]! * Math.cos((2 * Math.PI * f * i) / RATE);
      im += x[i]! * Math.sin((2 * Math.PI * f * i) / RATE);
    }
    const e = (re * re + im * im) * f;
    all += e;
    if (f < hertz) low += e;
  }
  return low / all;
}

describe('wing beat', () => {
  const beats = [1, 2, 3, 4, 5, 6].map((s) => flap(RATE, s));

  it('is loud enough, never clips and starts and ends in silence', () => {
    for (const b of beats) {
      const peak = b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.6);
      expect(peak).toBeLessThanOrEqual(0.91);
      expect(Math.abs(b[0]!)).toBeLessThan(0.001);
      expect(Math.abs(b.at(-1)!)).toBeLessThan(0.001);
      expect(b.every(Number.isFinite)).toBe(true);
    }
  });

  it('is a soft whoosh: most energy is below 1 kHz and in the first 0.2 s, but a phone speaker can play it', () => {
    for (const b of beats) {
      expect(shareBelow(b, 170)).toBeLessThan(0.35);
      expect(shareBelow(b, 1000)).toBeGreaterThan(0.6);
      expect(rms(b, 0, RATE * 0.2)).toBeGreaterThan(3 * rms(b, RATE * 0.24));
    }
  });

  it('gives different beats, and the same beat for the same seed', () => {
    expect(beats[0]).not.toEqual(beats[1]);
    expect(flap(RATE, 3)).toEqual(beats[2]);
  });

  it('uses all beats and never the same one twice in a row', () => {
    const rng = new Rng(1);
    const seen = new Set<number>();
    for (let i = 0, last = 0; i < 200; i++) {
      const next = nextBeat(last, rng);
      expect(next).not.toBe(last);
      seen.add((last = next));
    }
    expect(seen.size).toBe(6);
  });
});

describe('wind', () => {
  const air = (v: Partial<FlightState>): FlightState => ({ airspeed: 0, wind: 5, gust: 8, height: 60, wet: 0, first: false, ...v });

  it('has no rush of air when the bird sits, only the weather wind', () => {
    const m = windMix(air({}), 3);
    expect(m.rush + m.roar + m.whistle).toBe(0);
    expect(m.weather).toBeGreaterThan(0.05);
  });

  it('gets louder and brighter with the speed', () => {
    const steps = [4, 10, 16, 28, 38].map((airspeed) => windMix(air({ airspeed }), 3));
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.rush).toBeGreaterThan(steps[i - 1]!.rush);
      expect(steps[i]!.rushHertz).toBeGreaterThan(steps[i - 1]!.rushHertz);
    }
    expect(steps[4]!.rush / steps[2]!.rush).toBeGreaterThan(3);
    expect(steps[2]!.whistle).toBe(0);
    expect(steps[4]!.whistle).toBeGreaterThan(0);
  });

  it('follows the real wind, the gusts and the height', () => {
    expect(windMix(air({ wind: 14, gust: 22 }), 3).weather).toBeGreaterThan(2 * windMix(air({ wind: 3, gust: 4 }), 3).weather);
    expect(windMix(air({ height: 170 }), 3).weather).toBeGreaterThan(windMix(air({ height: 2 }), 3).weather);
    const g = Array.from({ length: 600 }, (_, i) => gustiness(i / 10));
    expect(Math.min(...g)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...g) - Math.min(...g)).toBeGreaterThan(0.6);
  });

  it('has even noise', () => {
    const n = noise(RATE, 1, 3);
    expect(Math.abs(n.reduce((s, v) => s + v, 0) / n.length)).toBeLessThan(0.01);
    expect(rms(n)).toBeGreaterThan(0.3);
  });
});
