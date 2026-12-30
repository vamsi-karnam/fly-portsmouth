/** Sea, rain, thunder, birds, and the metal of the yacht masts. */
import { Rng } from '../../core/rng';
import { bump, echoes, finish, grains, level, ping, pluck, ramp, seamless, silence, tone, wash, type Samples } from './dsp';

/**
 * One wave on the shingle of Southsea. It falls over, runs up with a hiss, and pulls thousands of pebbles back down the
 * beach: the long rattle is the voice of this shore. Less `stones` gives a wave on sand.
 */
export function beachWave(rate: number, seed: number, stones: number): Samples {
  const rng = new Rng(seed * 131 + 7);
  const rise = rng.range(0.45, 0.75), fall = rise + rng.range(0.1, 0.25), top = fall + rng.range(0.7, 1), back = top + rng.range(0.15, 0.4);
  const drag = rng.range(1.9, 2.7);
  const seconds = back + drag + 0.7;
  const out = silence(rate, seconds);
  // The wave comes and falls over.
  wash(out, rate, rng, 0, seconds, (t) => 160 + 420 * bump(t, fall, 0.3), 0.6, (t) => 1.5 * (0.35 * ramp(0, fall, t) * bump(t, fall, 0.5) + bump(t, fall, 0.16)) + 0.5 * bump(t, fall + 0.4, 0.45), 'low');
  wash(out, rate, rng, 0, seconds, (t) => 700 + 1100 * bump(t, fall + 0.1, 0.35), 0.5, (t) => 0.9 * bump(t, fall + 0.06, 0.17) + 0.42 * (t > fall ? Math.exp(-(t - fall) / 0.7) : 0));
  // Foam runs up the beach.
  wash(out, rate, rng, 0, seconds, (t) => 2000 + 1300 * ramp(fall, top, t) - 900 * ramp(top, back + drag, t), 0.45, (t) => 0.5 * ramp(fall - 0.05, fall + 0.3, t) * (t < top ? 1 : Math.exp(-(t - top) / 0.55)));
  // The water pulls back. First many stones, then fewer and fewer.
  const pull = (t: number) => ramp(-0.15, 0.95, t) * (1 - ramp(drag * 0.45, drag, t));
  wash(out, rate, rng, back, drag, (t) => 3100 - 900 * (t / drag), 0.55, (t) => (0.3 + 0.14 * stones) * pull(t));
  if (stones > 0) {
    // Thousands of small knocks each second melt into a rattle. Only the last ones can be heard one by one.
    grains(out, rate, rng, back, drag + 0.5, (t) => stones * (2800 * pull(t) + 70 * (1 - ramp(drag * 0.7, drag + 0.5, t))), () => {
      const big = rng.next() ** 2;
      return { hertz: 6800 - 4900 * big + rng.range(-700, 700), tau: 0.00045 + 0.0013 * big, gain: (0.2 + 0.4 * rng.next() ** 3) * (0.7 + 0.7 * big) };
    });
  }
  return finish(out, rate, 0.8, 0.15, 0.5);
}

/** Small harbour waves against a stone wall: a hollow slap, some bubbles, drops that fall back. */
export function wallSlap(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 57 + 5);
  const out = silence(rate, 1.3);
  const hits = 1 + rng.int(2);
  for (let h = 0; h < hits; h++) {
    const at = 0.03 + h * rng.range(0.16, 0.34);
    const g = h ? 0.6 : 1;
    const hertz = rng.range(150, 290);
    wash(out, rate, rng, at, 0.4, (t) => hertz * (1 + 0.8 * Math.exp(-t / 0.03)), 1.8, (t) => 2.2 * g * pluck(t, 0.012, 0.06));
    wash(out, rate, rng, at, 0.6, (t) => 1900 - 900 * t, 0.6, (t) => 0.3 * g * pluck(t, 0.02, 0.12));
    for (let b = 0; b < 4; b++) ping(out, rate, at + rng.range(0.05, 0.45), rng.range(280, 760), rng.range(0.018, 0.045), rng.range(0.15, 0.5) * g, rng.range(2, 7));
  }
  grains(out, rate, rng, 0.25, 0.8, (t) => 45 * Math.exp(-t / 0.3), () => ({ hertz: rng.range(900, 3200), tau: rng.range(0.003, 0.009), gain: rng.range(0.03, 0.14), rise: 6 }));
  return finish(out, rate, 0.8, 0.004, 0.3);
}

/** The far, even sound of the sea. It changes only a little here: the slow swell comes from the engine and never repeats. */
export function seaBed(rate: number, channel: number): Samples {
  const rng = new Rng(61 + channel);
  const seconds = 9.5;
  const out = silence(rate, seconds);
  const p = rng.range(0, 6);
  const swell = (t: number) => 0.8 + 0.09 * Math.sin(t * 1.33 + p) + 0.08 * Math.sin(t * 2.1 + p * 2.2);
  wash(out, rate, rng, 0, seconds, (t) => 300 + 260 * swell(t), 0.5, swell);
  wash(out, rate, rng, 0, seconds, (t) => 1500 + 900 * swell(t), 0.45, (t) => 0.4 * swell(t) ** 2);
  return level(seamless(out, rate, 1.5), -22);
}

/** Light rain is single drops; heavy rain is a hiss with drops inside. */
export function rain(rate: number, channel: number, heavy: boolean): Samples {
  const rng = new Rng((heavy ? 71 : 81) + channel);
  const seconds = 5.4;
  const out = silence(rate, seconds);
  const drop = () => ({ hertz: 1400 + 6500 * rng.next() ** 1.3, tau: rng.range(0.0003, 0.0014), gain: 0.15 + 0.85 * rng.next() ** 4 });
  grains(out, rate, rng, 0, seconds - 0.05, () => (heavy ? 1500 : 240), drop);
  // Now and then a drop hits a puddle.
  grains(out, rate, rng, 0, seconds - 0.1, () => (heavy ? 14 : 5), () => ({ hertz: rng.range(700, 1900), tau: rng.range(0.006, 0.016), gain: rng.range(0.1, 0.3), rise: 9 }));
  wash(out, rate, rng, 0, seconds, () => 4600, 0.4, () => (heavy ? 0.55 : 0.1));
  wash(out, rate, rng, 0, seconds, () => 1200, 0.5, () => (heavy ? 0.3 : 0.03));
  return level(seamless(out, rate, 0.4), heavy ? -21 : -25);
}

/** Near lightning cracks first; far lightning only rolls. variant 0 = near, 1 = middle, 2 = far. */
export function thunder(rate: number, variant: number): Samples {
  const rng = new Rng(91 + variant);
  const seconds = 7.5;
  const out = silence(rate, seconds);
  if (variant < 2) {
    const strength = variant ? 0.35 : 1;
    for (let i = 0; i < 9; i++) {
      const at = i === 0 ? 0.02 : rng.range(0.02, 0.42);
      wash(out, rate, rng, at, 0.25, (t) => 900 + 2600 * Math.exp(-t / 0.02), 0.5, (t) => strength * rng.range(0.6, 1) * (i ? 0.7 : 1.5) * pluck(t, 0.002, 0.03));
    }
  }
  // The rumble comes in rolls: sound from other parts of the long channel arrives later.
  const rolls = Array.from({ length: 7 }, (_, i) => ({ at: i * 0.75 + rng.range(0.1, 0.8), width: rng.range(0.25, 0.8), gain: rng.range(0.4, 1) * Math.exp(-i * 0.28) }));
  const env = (t: number) => rolls.reduce((s, r) => s + r.gain * bump(t, r.at, r.width), 0.25 * Math.exp(-t / 2.5)) * ramp(0, variant === 2 ? 0.8 : 0.08, t);
  wash(out, rate, rng, 0, seconds, (t) => 130 + 260 * Math.exp(-t / 1.6), 0.7, (t) => 2.6 * env(t), 'low');
  wash(out, rate, rng, 0, seconds, (t) => 260 + 500 * Math.exp(-t / 1.1), 0.7, (t) => 0.9 * env(t) * Math.exp(-t / 3));
  return finish(out, rate, 0.85, 0.004, 1.6);
}

/** A rope of steel or rope hits a hollow aluminium mast. */
export function halyard(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 17 + 3);
  const out = silence(rate, 1);
  const base = rng.range(900, 1500);
  const hits = 1 + rng.int(3);
  for (let h = 0; h < hits; h++) {
    const at = h * rng.range(0.11, 0.24);
    const g = rng.range(0.5, 1);
    for (const [k, tau, gain] of [[1, 0.16, 0.8], [2.71, 0.1, 0.7], [5.15, 0.05, 0.45], [7.9, 0.025, 0.25]] as const) ping(out, rate, at, base * k * rng.range(0.99, 1.01), tau, gain * g);
    ping(out, rate, at, 3900, 0.0012, 0.6 * g);
  }
  return finish(out, rate, 0.6, 0.0005, 0.2);
}

/** A whistled note that slides through the given pitches, Hz. */
function whistle(out: Samples, rate: number, at: number, seconds: number, path: readonly number[], gain: number, flutter = 0): void {
  const base = path[0]!;
  const bend = (t: number) => {
    const p = Math.min(0.9999, Math.max(0, t / seconds)) * (path.length - 1);
    const k = Math.floor(p);
    const s = p - k;
    return ((path[k]! + (path[k + 1]! - path[k]!) * s * s * (3 - 2 * s)) / base) * (1 + flutter * Math.sin(t * 240));
  };
  tone(out, rate, at, seconds, base, [{ k: 1, gain: 1 }, { k: 2, gain: 0.09 }, { k: 3, gain: 0.03 }], gain, Math.min(0.03, seconds * 0.3), Math.min(0.05, seconds * 0.4), bend);
}

const GARDEN: [number, number, number][] = [[0.07, 0.12, 3500], [0.16, 0.08, 2500], [0.3, 0.04, 1800]];

/** Slow, rich, flute-like phrases with a scratchy end. */
export function blackbird(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 101 + 1);
  const out = silence(rate, 2.9);
  let t = 0.02;
  const notes = 4 + rng.int(3);
  for (let i = 0; i < notes; i++) {
    const f = rng.range(1650, 2750);
    const length = rng.range(0.13, 0.32);
    whistle(out, rate, t, length, [f, f * rng.range(0.86, 1.22), f * rng.range(0.9, 1.12)], rng.range(0.6, 1), rng.chance(0.3) ? 0.02 : 0);
    t += length + rng.range(0.03, 0.12);
  }
  for (let i = 0; i < 6; i++, t += rng.range(0.035, 0.06)) whistle(out, rate, t, 0.04, [rng.range(3600, 5200), rng.range(4800, 7200), rng.range(3400, 5600)], 0.22);
  return finish(echoes(out, rate, GARDEN), rate, 0.6, 0.004, 0.2);
}

/** Thin, silver, quick rows of notes. Robins sing in winter and under street lamps too. */
export function robin(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 103 + 2);
  const out = silence(rate, 2.7);
  for (let t = 0.02; t < 2.2; ) {
    if (rng.chance(0.4)) {
      const f = rng.range(3200, 5600), g = f * rng.range(0.7, 1.4);
      for (let i = 0, n = 4 + rng.int(6); i < n; i++, t += 0.052) whistle(out, rate, t, 0.042, [f, g], 0.5 + 0.05 * i);
    } else {
      const length = rng.range(0.09, 0.26), f = rng.range(2600, 6500);
      whistle(out, rate, t, length, [f, f * rng.range(0.75, 1.3), f * rng.range(0.6, 1.1)], rng.range(0.4, 1));
      t += length;
    }
    t += rng.range(0.02, 0.09);
  }
  return finish(echoes(out, rate, GARDEN), rate, 0.5, 0.004, 0.2);
}

/** "Tea-cher, tea-cher": the great tit, the first song of the year. */
export function greatTit(rate: number): Samples {
  const out = silence(rate, 2.3);
  for (let i = 0; i < 5; i++) {
    whistle(out, rate, i * 0.4 + 0.02, 0.12, [5300, 5050], 1);
    whistle(out, rate, i * 0.4 + 0.18, 0.15, [3900, 3750], 0.8);
  }
  return finish(echoes(out, rate, GARDEN), rate, 0.5, 0.004, 0.2);
}

/** House sparrows chatter in hedges and under the roofs of the terraces. */
export function sparrows(rate: number, seed: number): Samples {
  const rng = new Rng(seed * 107 + 4);
  const out = silence(rate, 2.4);
  for (let t = 0.02; t < 2.1; t += rng.range(0.12, 0.42)) {
    const f = rng.range(2700, 3600);
    const g = rng.range(0.4, 1);
    tone(out, rate, t, 0.085, f, [{ k: 1, gain: 1 }, { k: 2, gain: 0.35 }, { k: 3, gain: 0.12 }], g, 0.008, 0.03, (s) => 1 + 0.5 * Math.sin(Math.min(1, s / 0.085) * Math.PI) - 0.2 * (s / 0.085));
  }
  return finish(out, rate, 0.5, 0.004, 0.1);
}

/** The wood pigeon: "coo COO coo, coo-coo". */
export function woodPigeon(rate: number): Samples {
  const rng = new Rng(113);
  const out = silence(rate, 6.2);
  for (const start of [0.05, 3]) {
    for (const [at, length, hertz, g] of [[0, 0.3, 455, 0.6], [0.4, 0.62, 520, 1], [1.12, 0.5, 480, 0.8], [1.78, 0.24, 470, 0.65], [2.1, 0.3, 455, 0.6]] as const) {
      tone(out, rate, start + at, length, hertz, [{ k: 1, gain: 1 }, { k: 2, gain: 0.12 }, { k: 3, gain: 0.05 }], g, 0.05, 0.09, (t) => 1 + 0.05 * Math.sin((t / length) * Math.PI) + 0.006 * Math.sin(t * 150));
      wash(out, rate, rng, start + at, length, () => hertz * 1.1, 4, (t) => 0.25 * g * Math.sin((t / length) * Math.PI));
    }
  }
  return finish(out, rate, 0.5, 0.01, 0.2);
}

/** A dog that has seen a gull. */
export function dogBark(rate: number): Samples {
  const rng = new Rng(117);
  const out = silence(rate, 1.5);
  for (const [at, pitch, g] of [[0.01, 1, 1], [0.3, 1.06, 0.85], [0.78, 0.97, 0.95]] as const) {
    const hertz = 330 * pitch;
    const partials = Array.from({ length: 22 }, (_, i) => {
      const f = hertz * (i + 1);
      return { k: i + 1, gain: 0.3 / (i + 1) ** 0.4 * (bump(f, 720, 330) + 0.8 * bump(f, 1500, 420) + 0.25 * bump(f, 2900, 600) + 0.1) };
    });
    tone(out, rate, at, 0.16, hertz, partials, g, 0.012, 0.07, (t) => 0.75 + 0.5 * Math.sin(Math.min(1, t / 0.14) * Math.PI));
    wash(out, rate, rng, at, 0.17, () => 1100, 0.8, (t) => 0.35 * g * bump(t, 0.05, 0.04));
  }
  return finish(echoes(out, rate, [[0.06, 0.2, 2200], [0.15, 0.13, 1500], [0.28, 0.06, 1000]]), rate, 0.75, 0.002, 0.2);
}
