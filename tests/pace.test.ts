import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../src/core/pace';
import { applyLevel, chooseLevel, type Quality, type QualityLevel } from '../src/core/quality';

afterEach(() => vi.unstubAllGlobals());

describe('level for the start', () => {
  const level = (touch: boolean, memory: number | undefined, cores: number, ratio: number, short: number) => chooseLevel({ touch, memory, cores, ratio, short });
  it('fits the devices that people use', () => {
    // Safari hides the memory and says 4 cores at most.
    expect(level(true, undefined, 4, 3, 393).level).toBe('medium'); // iPhone 16
    expect(level(true, undefined, 2, 2, 375).level).toBe('low'); // iPhone SE
    expect(level(true, undefined, 4, 2, 820).level).toBe('medium'); // iPad
    expect(level(true, 8, 9, 2.625, 412).level).toBe('medium'); // Pixel 8
    expect(level(true, 8, 8, 2.8, 384).level).toBe('medium'); // Galaxy A with 8 GB
    expect(level(true, 4, 8, 2.8, 384)).toEqual({ level: 'low', mayRise: true }); // Galaxy A with 6 GB
    expect(level(true, 2, 8, 2, 360)).toEqual({ level: 'low', mayRise: false });
    expect(level(false, 8, 12, 1, 1080).level).toBe('high'); // laptop
    expect(level(false, 8, 4, 1, 768).level).toBe('medium');
    expect(level(false, undefined, 8, 2, 900).level).toBe('high'); // Safari and Firefox on a computer
  });
});

interface Machine {
  /** Millions of pixels on the page at ratio 1, and the ratio of the screen. */
  page: number; screen: number;
  /** Graphics time: fixed, and for a million pixels. Time of the game code. All in milliseconds. */
  fixed: number; pixel: number; code: number;
  /** Shortest time between two pictures. */
  refresh: number;
  level?: QualityLevel;
  fixedLevel?: boolean;
  mayRise?: boolean;
  /** Share of the work that each lower level needs. */
  relief?: number;
}

/** Runs the controller on a simulated computer. Pictures wait for the screen, as in a browser. */
function run(m: Machine, seconds: number, change?: (t: number) => Partial<Machine>) {
  vi.stubGlobal('devicePixelRatio', m.screen);
  const q = { touch: false } as Quality;
  applyLevel(q, m.level ?? 'high');
  q.mayRise = m.mayRise ?? false;
  const pace = new Pace(q, m.fixedLevel);
  const log: { t: number; ratio: number; level: string }[] = [];
  let t = 0, late = 0, shown = 0;
  let recent: number[] = [];
  while (t < seconds * 1000) {
    const now = { ...m, ...change?.(t) };
    const relief = (now.relief ?? 0.7) ** ({ high: 0, medium: 1, low: 2 }[q.level]);
    const need = Math.max((now.fixed + now.pixel * now.page * q.pixelRatio ** 2) * relief, now.code);
    // The time over the grid of the screen adds up, so 20 ms of work gives a mix of short and long waits.
    late += need;
    const ticks = Math.max(1, Math.ceil((late - now.refresh * 0.5) / now.refresh));
    const time = ticks * now.refresh;
    late = Math.max(0, late - time);
    t += time;
    shown++;
    recent = [...recent.slice(-119), time];
    if (pace.frame(time, now.code)) log.push({ t: t / 1000, ratio: q.pixelRatio, level: q.level });
  }
  return { q, log, fps: 1000 / (recent.reduce((a, b) => a + b, 0) / recent.length), shown };
}

describe('the pace of the pictures', () => {
  it('leaves a fast computer alone', () => {
    const r = run({ page: 2.07, screen: 1, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 120);
    expect(r.log).toEqual([]);
    expect(r.q).toMatchObject({ level: 'high', pixelRatio: 1 });
  });

  it('makes a laptop with a 4K screen smooth in seconds and keeps the high level', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 60);
    expect(r.q.level).toBe('high');
    expect(r.fps).toBeGreaterThan(54);
    expect(r.q.pixelRatio).toBeGreaterThanOrEqual(1);
    // The first step comes within two seconds, and the largest part is done after four.
    expect(r.log[0]!.t).toBeLessThan(2);
    expect(r.log.filter((x) => x.t > 6).length).toBeLessThanOrEqual(6);
  });

  it('does not swing between two sizes', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 600);
    // Each failed try up waits twice as long as the one before.
    expect(r.log.filter((x) => x.t > 120).length).toBeLessThanOrEqual(8);
  });

  it('gives the pixels back when the scene becomes easier', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 120, (t) => (t > 20_000 ? { pixel: 1.2 } : {}));
    expect(r.q.pixelRatio).toBeGreaterThan(1.9);
  });

  it('lowers the level of a slow computer within seconds', () => {
    const r = run({ page: 2.07, screen: 1, fixed: 25, pixel: 20, code: 9, refresh: 16.7 }, 30);
    expect(r.q.level).not.toBe('high');
    expect(r.log.find((x) => x.level !== 'high')!.t).toBeLessThan(7);
  });

  it('reacts to a computer without graphics chip after three pictures', () => {
    const r = run({ page: 0.9, screen: 1, fixed: 200, pixel: 800, code: 12, refresh: 16.7 }, 12);
    expect(r.log[0]).toMatchObject({ level: 'low', ratio: 0.6 });
    expect(r.log[0]!.t).toBeLessThan(5);
  });

  it('takes back a smaller picture that does not help, and does not try again at once', () => {
    // A phone in its battery mode: 30 pictures per second, whatever the game does.
    const r = run({ page: 0.33, screen: 3, fixed: 1, pixel: 4, code: 5, refresh: 33.4, level: 'medium' }, 40);
    expect(r.q).toMatchObject({ level: 'medium', pixelRatio: 1.5 });
    expect(r.log.length).toBeLessThanOrEqual(2);
  });

  it('keeps the pixels when the processor is the limit', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 1, pixel: 1, code: 24, refresh: 16.7 }, 40);
    expect(r.q).toMatchObject({ level: 'high', pixelRatio: 2 });
    // One short try and back.
    expect(r.log.length).toBeLessThanOrEqual(2);
  });

  it('never changes a level that the player chose', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 20, pixel: 15, code: 6, refresh: 16.7, fixedLevel: true }, 40);
    expect(r.q.level).toBe('high');
    expect(r.q.pixelRatio).toBe(1);
  });

  it('saves work on moving shadows when the processor is slow, and only then', () => {
    const phone = { page: 0.38, screen: 2.6, refresh: 16.7, level: 'medium' as const };
    const slow = run({ ...phone, fixed: 2, pixel: 4, code: 24 }, 40);
    expect(slow.q).toMatchObject({ level: 'medium', sparing: true });
    expect(run({ ...phone, fixed: 2, pixel: 4, code: 9 }, 40).q.sparing).toBe(false);
    // Here the pixels take the time, so fewer pixels are the answer.
    expect(run({ ...phone, fixed: 2, pixel: 28, code: 9 }, 40).q.sparing).toBe(false);
  });

  it('gives a level back once after a hard moment, for example while the computer was busy', () => {
    const r = run({ page: 2.07, screen: 1, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 180, (t) => (t < 15_000 ? { fixed: 40 } : {}));
    expect(r.log.some((x) => x.level !== 'high')).toBe(true);
    expect(r.q.pixelRatio).toBe(1);
    expect(r.log.filter((x) => x.t > 15).length).toBeGreaterThan(0);
  });

  it('leaves the level alone when the computer is busy for a second, and gets over three seconds', () => {
    const good = { page: 2.07, screen: 1, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 };
    for (let from = 5000; from < 6500; from += 100) {
      expect(run(good, 60, (t) => (t > from && t < from + 900 ? { fixed: 150 } : {})).log).toEqual([]);
      // Back to the level that this computer had, with one level at a time.
      const r = run(good, 180, (t) => (t > from && t < from + 3000 ? { fixed: 260 } : {}));
      expect(r.q).toMatchObject({ level: 'high', pixelRatio: 1 });
      expect(r.log.length).toBeLessThanOrEqual(8);
    }
  });

  it('does not climb again and again on a computer that is too slow for the next level', () => {
    // Without a graphics chip: smooth on the lowest level only.
    const r = run({ page: 0.9, screen: 1, fixed: 60, pixel: 90, code: 12, refresh: 16.7, relief: 0.29 }, 900);
    expect(r.q.level).toBe('low');
    expect(r.log.filter((x) => x.level !== 'low' && x.t > 10).length).toBeLessThanOrEqual(6);
  });

  it('is sharp again soon after a long hard scene', () => {
    const r = run({ page: 2.07, screen: 2, fixed: 2.4, pixel: 5.3, code: 6, refresh: 16.7 }, 700, (t) => (t > 300_000 ? { pixel: 1.2 } : {}));
    expect(r.log.find((x) => x.ratio === 2 && x.t > 300)!.t).toBeLessThan(300 + 240);
  });

  it('does not take the time in a hidden tab for smooth flight', () => {
    vi.stubGlobal('devicePixelRatio', 2.6);
    const q = { touch: true } as Quality;
    applyLevel(q, 'low');
    q.mayRise = true;
    const pace = new Pace(q);
    for (let i = 0; i < 120; i++) expect(pace.frame(i === 60 ? 60_000 : 16.7, 5)).toBeNull();
  });

  it('goes one level up on a phone that began carefully, and only once when that is too much', () => {
    const phone = { page: 0.38, screen: 2.6, refresh: 16.7, level: 'low' as const, code: 6 };
    expect(run({ ...phone, fixed: 1, pixel: 6, mayRise: true }, 120).log.map((x) => x.level)).toEqual(['medium']);
    expect(run({ ...phone, fixed: 1, pixel: 6 }, 120).log).toEqual([]);
    const weak = run({ ...phone, fixed: 1, pixel: 6, mayRise: true }, 400, (t) => (t > 60_000 ? { fixed: 45 } : {}));
    expect(weak.q.level).toBe('low');
    expect(weak.log.filter((x) => x.level === 'medium' && x.t > 100)).toEqual([]);
  });

  it('ignores single long stops', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const q = { touch: false } as Quality;
    applyLevel(q, 'high');
    const pace = new Pace(q);
    for (let i = 0; i < 3000; i++) expect(pace.frame(i % 50 === 25 ? 180 : 16.7, 5)).toBeNull();
  });
});
