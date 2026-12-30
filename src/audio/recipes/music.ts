/** Bells, the fairground organ, and the small signals of the screens. All tunes are written for this game. */
import { Rng } from '../../core/rng';
import { echoes, finish, note, ping, silence, tone, type Partial, type Samples } from './dsp';

/**
 * A tuned church bell. The partials are the ones of the English bell founders: hum, prime, minor third, fifth, octave.
 * Each partial is a close pair, because no bell is perfectly round: this gives the slow beating.
 */
export function bell(rate: number, seed: number, hertz: number, seconds: number, bright: number): Samples {
  const rng = new Rng(seed * 211 + 9);
  const out = silence(rate, seconds);
  const table: [k: number, gain: number, tau: number][] = [
    [0.5, 0.42, 0.55], [1, 0.75, 0.33], [1.19, 0.6, 0.29], [1.5, 0.22, 0.2], [2, 1, 0.22], [2.52, 0.34, 0.12], [2.67, 0.26, 0.11],
    [3.01, 0.42, 0.12], [4.16, 0.3, 0.085], [5.43, 0.2, 0.06], [6.79, 0.13, 0.045], [8.21, 0.08, 0.03],
  ];
  const partials: Partial[] = table.flatMap(([k, gain, tau]) => {
    const g = gain * (k > 2 ? bright : 1);
    const split = 1 + rng.range(0.0006, 0.0022);
    return [{ k, gain: g * 0.6, tau: tau * seconds }, { k: k * split, gain: g * 0.4, tau: tau * seconds * 0.9 }];
  });
  tone(out, rate, 0, seconds, hertz, partials, 0.4, 0.0015, seconds * 0.4);
  // The hammer.
  ping(out, rate, 0, Math.min(5200, hertz * 7.3), 0.004, 0.5 * bright);
  ping(out, rate, 0, 900, 0.006, 0.3);
  return finish(out, rate, 0.8, 0.0008, seconds * 0.35);
}

const PIPE: Partial[] = [{ k: 1, gain: 1 }, { k: 2, gain: 0.55 }, { k: 3, gain: 0.2 }, { k: 4, gain: 0.32 }, { k: 6, gain: 0.12 }, { k: 8, gain: 0.08 }];
const REED: Partial[] = [{ k: 1, gain: 0.6 }, { k: 2, gain: 0.5 }, { k: 3, gain: 0.42 }, { k: 4, gain: 0.3 }, { k: 5, gain: 0.22 }, { k: 6, gain: 0.15 }, { k: 7, gain: 0.1 }];
const GLOCK: Partial[] = [{ k: 1, gain: 1, tau: 0.45 }, { k: 2.76, gain: 0.35, tau: 0.16 }, { k: 5.4, gain: 0.16, tau: 0.06 }];

type Bar = readonly [chord: string, melody: readonly [midi: number, beats: number][]];
/** A short waltz, written for this game. */
const PART_A: readonly Bar[] = [
  ['C', [[76, 1], [79, 1], [84, 1]]], ['C', [[83, 0.5], [81, 0.5], [79, 1], [76, 1]]], ['G', [[77, 1], [81, 0.5], [79, 0.5], [77, 1]]], ['C', [[76, 2], [72, 1]]],
  ['F', [[81, 1], [84, 0.5], [81, 0.5], [77, 1]]], ['C', [[79, 1], [76, 0.5], [77, 0.5], [79, 1]]], ['G', [[74, 0.5], [76, 0.5], [77, 1], [71, 1]]], ['C', [[72, 2.6]]],
];
const PART_B: readonly Bar[] = [
  ['F', [[81, 0.5], [83, 0.5], [84, 1], [81, 1]]], ['F', [[77, 1], [81, 1], [84, 1]]], ['C', [[79, 0.5], [81, 0.5], [79, 1], [76, 1]]], ['C', [[72, 1], [76, 1], [79, 1]]],
  ['D', [[78, 0.5], [79, 0.5], [81, 1], [74, 1]]], ['D', [[78, 1], [81, 1], [84, 1]]], ['G', [[83, 1], [79, 0.5], [81, 0.5], [83, 1]]], ['G', [[86, 1.8], [79, 1]]],
];
const CHORDS: Record<string, readonly [bass: number, a: number, b: number, c: number]> = { C: [48, 64, 67, 72], F: [41, 65, 69, 72], G: [43, 62, 65, 71], D: [50, 66, 69, 72] };

/** The fairground organ of Clarence Pier, for a loop. */
export function fairground(rate: number): Samples {
  const beat = 60 / 172;
  const bars = [...PART_A, ...PART_B, ...PART_A];
  const seconds = bars.length * 3 * beat;
  // The tail of the last notes wraps around to the start.
  const long = silence(rate, seconds + 0.6);
  bars.forEach(([chord, melody], b) => {
    const start = b * 3 * beat;
    const [bass, ...upper] = CHORDS[chord]!;
    const again = b >= 16;
    tone(long, rate, start, beat * 0.9, note(bass), REED, 0.3, 0.012, 0.05);
    for (const at of [1, 2]) for (const n of upper) tone(long, rate, start + at * beat, beat * 0.45, note(n), PIPE, 0.1, 0.008, 0.04);
    let t = start;
    for (const [n, beats] of melody) {
      const length = beats * beat;
      tone(long, rate, t, length * 0.92, note(n), PIPE, 0.26, 0.01, 0.03, (s) => 1 + 0.004 * Math.sin(s * 39));
      tone(long, rate, t, length * 0.92, note(n - 12), REED, 0.08, 0.01, 0.03);
      if (again) tone(long, rate, t, 0.7, note(n + 12), GLOCK, 0.16, 0.001, 0.2);
      // The valve of the pipe.
      ping(long, rate, t, 2600, 0.0015, 0.05);
      t += length;
    }
  });
  const out = long.slice(0, Math.round(seconds * rate));
  for (let i = 0; i < long.length - out.length; i++) out[i] = out[i]! + long[out.length + i]!;
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] = (out[i]! * 0.75) / max;
  return out;
}

/** A postcard: four glass notes and a small sparkle. */
export function postcard(rate: number): Samples {
  const out = silence(rate, 1.9);
  [74, 79, 83, 86].forEach((n, i) => tone(out, rate, i * 0.085, 1.6, note(n), GLOCK, 0.5, 0.002, 0.5));
  [91, 95, 98].forEach((n, i) => tone(out, rate, 0.42 + i * 0.06, 1.2, note(n), GLOCK, 0.16, 0.002, 0.4));
  return finish(echoes(out, rate, [[0.11, 0.2, 4000], [0.23, 0.12, 3000]]), rate, 0.6, 0.001, 0.4);
}

/** Two double strokes of a ship's bell. */
export function challengeStart(rate: number): Samples {
  const out = silence(rate, 2.6);
  const one = bell(rate, 4, 988, 1.7, 1.2);
  for (const at of [0, 0.2, 0.75, 0.95]) {
    const from = Math.round(at * rate);
    for (let i = 0; i < one.length && from + i < out.length; i++) out[from + i] = out[from + i]! + one[i]!;
  }
  return finish(out, rate, 0.65, 0.001, 0.5);
}

/** A small brass flourish on organ pipes. */
export function challengeWin(rate: number): Samples {
  const out = silence(rate, 2.6);
  for (const [n, at, length] of [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.26], [76, 0.74, 0.13], [79, 0.88, 1.1]] as const) {
    tone(out, rate, at, length, note(n), REED, 0.4, 0.014, 0.06, (t) => 1 + 0.004 * Math.sin(t * 34));
    tone(out, rate, at, length, note(n + 12), GLOCK, 0.2, 0.002, 0.05);
  }
  for (const n of [60, 64, 72]) tone(out, rate, 0.88, 1.15, note(n), REED, 0.2, 0.02, 0.3);
  [84, 88, 91, 96].forEach((n, i) => tone(out, rate, 1 + i * 0.07, 1.2, note(n), GLOCK, 0.22, 0.002, 0.4));
  return finish(echoes(out, rate, [[0.12, 0.2, 3500], [0.26, 0.12, 2500]]), rate, 0.65, 0.002, 0.4);
}

/** The end of a challenge without a win: friendly, not sad. */
export function challengeEnd(rate: number): Samples {
  const out = silence(rate, 1.5);
  for (const [n, at, length] of [[72, 0, 0.2], [67, 0.22, 0.2], [69, 0.44, 0.2], [64, 0.66, 0.55]] as const) tone(out, rate, at, length, note(n), PIPE, 0.4, 0.012, 0.08, (t) => 1 + 0.004 * Math.sin(t * 36));
  return finish(out, rate, 0.5, 0.002, 0.2);
}
