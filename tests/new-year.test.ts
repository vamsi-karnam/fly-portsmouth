import { describe, expect, it } from 'vitest';
import { glowOf, lightAt, makeLamps } from '../src/festive/bonfire/light';
import { FORM, LONGEST, SMOKE_LIFE, span, TRICK } from '../src/festive/bonfire/programme';
import { MAX_PUFFS } from '../src/festive/bonfire/puffs';
import { blocksOf, fill } from '../src/festive/bonfire/sparks';
import { CITY_BLOCKS, lastSpark, NEW_YEAR_SECONDS, PLACES, richness, shines, writeNewYear, type CityFire } from '../src/festive/new-year/programme';

const show = writeNewYear(), quiet = writeNewYear(true);
/** Over the Guildhall, the Common, the harbour, Cosham, the hill, Hayling Island and the middle of Portsea Island. */
const EYES = [[200, -700], [900, 1500], [-900, -900], [1700, -5400], [0, -7000], [6000, -1500], [2500, -2300]] as const;
const far = (f: CityFire, [x, z]: readonly [number, number]) => Math.hypot(PLACES[f.place]!.x - x, PLACES[f.place]!.z - z);

describe('New Year: the programme', () => {
  it('is the same for everybody, and in order', () => {
    expect(writeNewYear()).toEqual(show);
    expect(show.every((f, i) => !i || f.t >= show[i - 1]!.t)).toBe(true);
  });

  it('opens a shell over every place exactly at midnight and is dark two minutes later', () => {
    const bursts = show.filter((f) => f.form !== FORM.one);
    expect(Math.min(...bursts.map((f) => f.t))).toBe(0);
    expect(new Set(bursts.filter((f) => f.t === 0).map((f) => f.place)).size).toBe(PLACES.filter((p) => !p.between).length);
    for (const list of [show, quiet]) {
      expect(Math.max(...list.map((f) => f.t))).toBeLessThan(NEW_YEAR_SECONDS - 3);
      expect(lastSpark(list)).toBeLessThanOrEqual(NEW_YEAR_SECONDS + 2);
      expect(Math.max(...list.map(span))).toBeLessThan(LONGEST);
      // The rockets start only when the show is loaded and on.
      expect(list[0]!.t).toBeGreaterThan(-8);
    }
  });

  it('is all over the sky: wherever the gull is, something opens near it every few seconds', () => {
    for (const eye of EYES) {
      const near = show.filter((f) => f.form !== FORM.one && far(f, eye) < 1200).map((f) => f.t).sort((a, b) => a - b);
      const pause = Math.max(...near.slice(1).map((t, i) => t - near[i]!));
      expect(pause, String(eye)).toBeLessThan(5);
      expect(near.length, String(eye)).toBeGreaterThan(120);
    }
  });

  it('has no strobe for players who want little movement', () => {
    expect(quiet.some((f) => f.trick === TRICK.strobe || f.trick === TRICK.crackle)).toBe(false);
    expect(quiet.length).toBeLessThan(0.65 * show.length);
  });
});

describe('New Year: what a computer has to draw', () => {
  it.each(EYES)('fits into the fixed buffers at %d, %d', (x, z) => {
    const data = new Float32Array(CITY_BLOCKS * 32);
    const share = (f: CityFire) => richness(f, far(f, [x, z]));
    let most = 0, soft = 0;
    for (let t = -8; t < NEW_YEAR_SECONDS + 5; t += 0.2) {
      const alive = show.filter((f) => f.t <= t && t - f.t <= span(f) && share(f) > 0);
      const need = alive.reduce((n, f) => n + blocksOf(f, share(f)), 0);
      expect(fill(data, show, t, share)).toBe(need);
      most = Math.max(most, need);
      soft = Math.max(soft, 4 + 2 * alive.filter((f) => f.light && shines(f, far(f, [x, z]))).length + show.filter((f) => f.smoke && shines(f, far(f, [x, z])) && far(f, [x, z]) < 1500 && f.t <= t && t - f.t < SMOKE_LIFE).length);
    }
    expect(most).toBeLessThan(CITY_BLOCKS);
    expect(soft).toBeLessThan(MAX_PUFFS);
  });
});

/** Pairs of opposite changes of at least a tenth of the full range, per second, as in WCAG 2.3.1. */
function flashes(list: readonly CityFire[], eye: readonly [number, number]): number {
  const lamps = makeLamps(), turns: number[] = [];
  const near = list.filter((f) => f.light && shines(f, far(f, eye)));
  let low = Infinity, high = -Infinity, up = true;
  for (let t = -1; t < NEW_YEAR_SECONDS + 5; t += 1 / 30) {
    const v = lightAt(near, t, lamps, (f) => 1 / (1 + (far(f, eye) / 900) ** 3));
    if (up) {
      high = Math.max(high, v);
      if (v < high - 0.1) { turns.push(t); up = false; low = v; }
    } else {
      low = Math.min(low, v);
      if (v > low + 0.1) { turns.push(t); up = true; high = v; }
    }
  }
  return Math.max(0, ...turns.map((a) => turns.filter((t) => t >= a && t < a + 1).length / 2));
}

describe('New Year: soft light', () => {
  it.each(EYES)('never flashes more than three times per second at %d, %d', (...eye) => {
    expect(flashes(show, eye)).toBeLessThanOrEqual(3);
    expect(flashes(quiet, eye)).toBeLessThanOrEqual(2);
  });

  it('never jumps to full light', () => {
    for (const f of show) if (f.light) expect(glowOf(f, 0.1)).toBeLessThan(0.6 * f.light);
  });
});
