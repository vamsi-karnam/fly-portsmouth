import { describe, expect, it } from 'vitest';
import { glowOf, lightAt, makeLamps } from '../src/festive/bonfire/light';
import { climb, DISPLAY_SECONDS, firstAfter, LONGEST, SMOKE_LIFE, span, TRICK, writeProgramme } from '../src/festive/bonfire/programme';
import { MAX_PUFFS } from '../src/festive/bonfire/puffs';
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
