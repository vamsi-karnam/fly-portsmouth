import { describe, expect, it } from 'vitest';
import type { WorldQuery } from '../src/core/contracts';
import { attendance, Crowd, CROWD, standing } from '../src/festive/bonfire/crowd';
import { BARRIER, pathAt, STAGE, STALLS } from '../src/festive/bonfire/ground';
import { glowOf, lightAt, makeLamps } from '../src/festive/bonfire/light';
import { climb, DISPLAY_SECONDS, firstAfter, LONGEST, SMOKE_LIFE, span, TRICK, writeProgramme } from '../src/festive/bonfire/programme';
import { MAX_PUFFS } from '../src/festive/bonfire/puffs';
import { Rhythm, soundsBetween } from '../src/festive/bonfire/sounds';
import { blocksOf, fill, MAX_BLOCKS } from '../src/festive/bonfire/sparks';

const show = writeProgramme(), quiet = writeProgramme(true);

describe('Bonfire Night: the programme', () => {
  it('is the same for everybody', () => {
    expect(writeProgramme()).toEqual(show);
    expect(writeProgramme(true)).toEqual(quiet);
  });

  it('starts at 19:00, ends after 20 minutes and leaves pauses between the scenes', () => {
    expect(show[0]!.t).toBeGreaterThanOrEqual(0);
    expect(Math.max(...show.map((f) => f.t + span(f)))).toBeLessThanOrEqual(DISPLAY_SECONDS + 2);
    expect(show.every((f, i) => !i || f.t >= show[i - 1]!.t)).toBe(true);
    const bursts = show.filter((f) => f.light > 0).map((f) => f.t);
    expect(bursts.filter((t, i) => i && t - bursts[i - 1]! > 4).length).toBeGreaterThan(8);
    // The finale is the densest part.
    const rate = (a: number, b: number) => bursts.filter((t) => t >= a && t < b).length / (b - a);
    expect(rate(1080, 1194)).toBeGreaterThan(2.5 * rate(0, 1000));
  });

  it('opens the shells at 75 to 125 metres, where the rising star stops', () => {
    for (const height of [75, 100, 125]) {
      const { speed, seconds } = climb(height);
      const slow = 1 - Math.exp(-0.25 * seconds);
      expect(((speed + 9.81 / 0.25) * slow) / 0.25 - (9.81 / 0.25) * seconds).toBeCloseTo(height, 1);
      expect(seconds).toBeGreaterThan(3);
      expect(seconds).toBeLessThan(5);
    }
  });

  it('finds everything that burns with a short search', () => {
    expect(Math.max(...show.map(span), ...quiet.map(span))).toBeLessThan(LONGEST);
    expect(firstAfter(show, -1)).toBe(0);
    expect(firstAfter(show, 1e9)).toBe(show.length);
  });
});

describe('Bonfire Night: fixed buffers', () => {
  it('never needs more blocks of stars or clouds than there are', () => {
    const data = new Float32Array(MAX_BLOCKS * 32);
    let most = 0, soft = 0;
    for (let t = 0; t < DISPLAY_SECONDS + 5; t += 0.1) {
      const alive = show.filter((f) => f.t <= t && t - f.t <= span(f));
      const need = alive.reduce((n, f) => n + blocksOf(f, 1), 0);
      expect(fill(data, show, t, 1)).toBe(need);
      most = Math.max(most, need);
      soft = Math.max(soft, 4 + 2 * alive.filter((f) => f.light).length + show.filter((f) => f.smoke && f.t <= t && t - f.t < SMOKE_LIFE).length);
    }
    expect(most).toBeLessThan(MAX_BLOCKS);
    expect(soft).toBeLessThan(MAX_PUFFS);
  });

  it('has fewer stars on lower levels', () => {
    const total = (share: number) => show.reduce((n, f) => n + blocksOf(f, share), 0);
    expect(total(0.34)).toBeLessThan(0.55 * total(1));
  });

  it('draws nothing before the first rocket and after the last one', () => {
    const data = new Float32Array(MAX_BLOCKS * 32), lamps = makeLamps();
    for (const t of [-3600, -1, -0.01, DISPLAY_SECONDS + 2, DISPLAY_SECONDS + 600]) {
      expect(fill(data, show, t, 1)).toBe(0);
      expect(lightAt(show, t, lamps)).toBeLessThan(0.05);
    }
    expect(lightAt(show, DISPLAY_SECONDS + 15, lamps)).toBe(0);
  });
});

/** Pairs of opposite changes of at least a tenth of the full range, per second, as in WCAG 2.3.1. */
function flashes(list: typeof show): number {
  const lamps = makeLamps(), turns: number[] = [];
  let low = Infinity, high = -Infinity, up = true;
  for (let t = 0; t < DISPLAY_SECONDS + 5; t += 1 / 60) {
    const v = lightAt(list, t, lamps);
    if (up) {
      high = Math.max(high, v);
      if (v < high - 0.1) { turns.push(t); up = false; low = v; }
    } else {
      low = Math.min(low, v);
      if (v > low + 0.1) { turns.push(t); up = true; high = v; }
    }
  }
  let most = 0;
  for (let i = 0; i < turns.length; i++) most = Math.max(most, turns.filter((t) => t >= turns[i]! && t < turns[i]! + 1).length / 2);
  return most;
}

describe('Bonfire Night: soft light', () => {
  it('never flashes more than three times per second', () => {
    expect(flashes(show)).toBeLessThanOrEqual(3);
    expect(flashes(quiet)).toBeLessThanOrEqual(2);
  });

  it('rises in a tenth of a second or more and has a ceiling', () => {
    for (const f of show) if (f.light) expect(glowOf(f, 0.1)).toBeLessThan(0.6 * f.light);
    const lamps = makeLamps();
    for (let t = 0; t < DISPLAY_SECONDS; t += 0.25) expect(lightAt(show, t, lamps)).toBeLessThan(1);
  });

  it('stays steady in the finale', () => {
    const lamps = makeLamps(), level: number[] = [];
    for (let t = 1085; t < 1192; t += 0.05) level.push(lightAt(show, t, lamps));
    expect(Math.min(...level)).toBeGreaterThan(0.45 * Math.max(...level));
  });

  it('has no strobe for players who want little movement', () => {
    expect(quiet.some((f) => f.trick === TRICK.strobe || f.trick === TRICK.crackle)).toBe(false);
    expect(quiet.length).toBeLessThan(0.75 * show.length);
  });
});

describe('Bonfire Night: what is heard', () => {
  /** Plays the show in frames of a sixtieth of a second. */
  const play = (from: number, to: number, distance: number, voices: number) => {
    const rhythm = new Rhythm(), out: { t: number; id: string }[] = [];
    for (let t = from; t < to; t += 1 / 60) for (const c of rhythm.take(soundsBetween(show, t, t + 1 / 60), t, distance, voices)) out.push({ t, id: c.id });
    return out;
  };

  it('gives every burst its sound one time, whatever the frame rate', () => {
    const count = (step: number) => {
      let n = 0;
      for (let i = 0; i < 300 / step; i++) n += soundsBetween(show, i * step, (i + 1) * step).filter((c) => c.id !== 'firework-lift').length;
      return n;
    };
    expect(count(1 / 128)).toBe(count(1 / 32));
    expect(count(1 / 32)).toBeGreaterThan(60);
  });

  it('is silent before the first rocket and after the last', () => {
    expect(soundsBetween(show, -7200, -0.001)).toEqual([]);
    expect(soundsBetween(show, DISPLAY_SECONDS + 2, 9000)).toEqual([]);
  });

  it('starts only a few sounds after a jump, and never needs more voices than there are', () => {
    expect(soundsBetween(show, 0, DISPLAY_SECONDS).length).toBeLessThanOrEqual(4);
    for (const distance of [80, 700, 1700, 4000]) for (const voices of [10, 20]) {
      const list = play(1080, 1192, distance, voices);
      // A voice is taken from the start until the sound is heard and over.
      const most = Math.max(...list.map((a) => list.filter((b) => b.t <= a.t && a.t < b.t + distance / 343 + 2.6).length));
      expect(most, `${distance} m, ${voices} voices`).toBeLessThanOrEqual(voices);
      expect(list.length).toBeGreaterThan(20);
      expect(list.filter((c) => c.id === 'firework-lift').length).toBeLessThan(0.55 * list.length);
    }
  });
});

describe('Bonfire Night: the evening on the common', () => {
  it('has a crowd on the grass, clear of the path, the stage and the road', () => {
    const crowd = standing(CROWD.high);
    expect(crowd).toHaveLength(600);
    for (const { along, inland } of crowd) {
      expect(inland).toBeGreaterThan(BARRIER);
      expect(Math.abs(inland - pathAt(along))).toBeGreaterThan(2);
      expect(Math.hypot(along - STAGE.along, inland - STAGE.inland)).toBeGreaterThan(9);
      expect(STALLS.every((s) => Math.abs(along - s.along) > 2.4 || inland < s.inland - 1.5 || inland > s.inland + 3)).toBe(true);
    }
  });

  it('comes before the show, leaves after it, and is smaller on small machines', async () => {
    expect(attendance(-7200)).toBeLessThan(0.1);
    expect(attendance(0)).toBe(1);
    expect(attendance(DISPLAY_SECONDS)).toBe(1);
    expect(attendance(3600)).toBeLessThan(0.2);
    expect(CROWD.low).toBeLessThan(CROWD.medium);
    const crowd = new Crowd();
    await crowd.gather({ groundHeight: () => 3 } as unknown as WorldQuery, standing(CROWD.high), async () => undefined);
    expect(crowd.mesh.geometry.instanceCount).toBe(0);
    expect(crowd.mesh.geometry.getAttribute('iAt').getY(CROWD.high - 1)).toBe(3);
  });
});
