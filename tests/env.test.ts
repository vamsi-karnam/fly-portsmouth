import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/contracts';
import type { GameOptions } from '../src/core/options';
import { averageWeather } from '../src/env/climate';
import { Environment } from '../src/env/environment';
import { fetchLive } from '../src/env/live';
import { localTime, moonDirection, parseLocal, sunDirection, tideAt } from '../src/env/sky-maths';

const elevation = (v: Vector3) => (Math.asin(v.y) * 180) / Math.PI;
const azimuth = (v: Vector3) => ((Math.atan2(v.x, -v.z) * 180) / Math.PI + 360) % 360;

describe('sun', () => {
  it('stands due south at local noon in midwinter at about 15.8 degrees', () => {
    // Solar noon in Portsmouth on 21 December is about 12:02:30 GMT. Height = 90 - 50.80 - 23.44 = 15.76.
    const v = sunDirection(Date.UTC(2026, 11, 21, 12, 2, 30), new Vector3());
    expect(elevation(v)).toBeCloseTo(15.8, 0);
    expect(Math.abs(azimuth(v) - 180)).toBeLessThan(1);
  });
  it('reaches about 62.6 degrees at midsummer noon', () => {
    expect(elevation(sunDirection(Date.UTC(2026, 5, 21, 12, 6), new Vector3()))).toBeCloseTo(62.6, 0);
  });
  it('rises in the north-east and sets in the north-west in summer', () => {
    expect(azimuth(sunDirection(Date.UTC(2026, 5, 21, 4, 0), new Vector3()))).toBeGreaterThan(45);
    expect(azimuth(sunDirection(Date.UTC(2026, 5, 21, 4, 0), new Vector3()))).toBeLessThan(65);
    expect(azimuth(sunDirection(Date.UTC(2026, 5, 21, 20, 15), new Vector3()))).toBeGreaterThan(300);
  });
});

describe('moon', () => {
  it('is almost full on 24 December 2026 and new on 9 December 2026', () => {
    expect(moonDirection(Date.UTC(2026, 11, 24, 1, 0), new Vector3())).toBeGreaterThan(0.98);
    expect(moonDirection(Date.UTC(2026, 11, 9, 1, 0), new Vector3())).toBeLessThan(0.03);
  });
});

describe('Portsmouth clock', () => {
  it('handles winter and summer time', () => {
    expect(localTime(Date.UTC(2026, 0, 10, 15, 30)).hours).toBeCloseTo(15.5, 5);
    expect(localTime(Date.UTC(2026, 6, 10, 15, 30)).hours).toBeCloseTo(16.5, 5);
  });
  it('parses local time in both seasons', () => {
    expect(parseLocal('2026-07-01T14:00')).toBe(Date.UTC(2026, 6, 1, 13, 0));
    expect(parseLocal('2026-12-30T14:00')).toBe(Date.UTC(2026, 11, 30, 14, 0));
  });
});

describe('the clock of the player', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** The local date and time after each choice, and the largest step back of the sun on the way. */
  function choose(start: string, hours: readonly number[], options: Partial<GameOptions> = {}): string[] {
    vi.useFakeTimers({ now: parseLocal(start), toFake: ['Date'] });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const env = new Environment({ time: null, tide: null, weather: null, wind: null, ...options } as GameOptions), ctx = {} as GameContext;
    env.init();
    return hours.map((h) => {
      if (h < 0) env.clock.goLive();
      else env.clock.fastForwardTo(h);
      let last = env.hours, gone = 0;
      for (let i = 0; i < 200 && env.clock.warping; i++) {
        env.update(1 / 20, ctx);
        // Always forward: the way round the clock is never more than one day in all.
        gone += (env.hours - last + 24) % 24;
        last = env.hours;
      }
      expect(gone).toBeLessThan(24.1);
      const ms = env.now.getTime();
      return new Date(ms + localTime(ms).offset + 500).toISOString().slice(0, 16);
    });
  }

  it('keeps the date of today, for an earlier hour too', () => {
    expect(choose('2026-12-31T14:00', [12, 11, 23.5, 10, 14, 9, -1])).toEqual(
      ['2026-12-31T12:00', '2026-12-31T11:00', '2026-12-31T23:30', '2026-12-31T10:00', '2026-12-31T14:00', '2026-12-31T09:00', '2026-12-31T14:00'],
    );
    expect(choose('2027-01-05T21:00', [8, 20])).toEqual(['2027-01-05T08:00', '2027-01-05T20:00']);
    expect(choose('2026-07-04T00:30', [23, 0.25])).toEqual(['2026-07-04T23:00', '2026-07-04T00:15']);
  });
  it('keeps the day of a test, and comes back to the real time', () => {
    expect(choose('2026-12-31T14:00', [19, 12, -1], { time: '2026-11-04T20:30' })).toEqual(['2026-11-04T19:00', '2026-11-04T12:00', '2026-12-31T14:00']);
  });

  const BONFIRE = parseLocal('2026-11-04T19:00');
  function visitor(start = '2026-12-31T14:00') {
    vi.useFakeTimers({ now: parseLocal(start), toFake: ['Date'] });
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const env = new Environment({ time: null, tide: null, weather: null, wind: null } as GameOptions);
    env.init();
    /** Real time goes on, and the game with it, or it is paused. */
    const run = (seconds: number, paused = false) => {
      for (let i = 0; i < seconds * 10; i++) {
        vi.advanceTimersByTime(100);
        env.update(paused ? 0 : 0.1, {} as GameContext);
      }
    };
    return { env, run, off: () => Math.round((env.now.getTime() - Date.now()) / 1000) };
  }

  it('visits another evening at once, stands still there while the game does, and comes back to now', () => {
    const { env, run, off } = visitor();
    run(1);
    env.clock.visit(BONFIRE);
    expect([env.now.getTime(), env.clock.visiting, env.clock.live, env.weather, env.rain]).toEqual([BONFIRE, true, false, 'clear', 0]);
    expect(env.sunElevation).toBeLessThan(-12);
    run(5);
    expect(env.now.getTime() - BONFIRE).toBeCloseTo(5000, -1);
    run(60, true);
    expect(env.now.getTime() - BONFIRE).toBeCloseTo(5000, -1);
    // The same place in time again, or the next event: the way back stays the same.
    env.clock.visit(BONFIRE);
    env.clock.leave();
    expect([env.clock.visiting, env.clock.live, off()]).toEqual([false, true, 0]);
    env.clock.leave();
    expect(off()).toBe(0);
  });
  it('comes back from a visit to the time that the player had chosen', () => {
    const { env, run, off } = visitor();
    env.clock.fastForwardTo(20);
    run(2);
    // The run to 20:00 is not over yet.
    env.clock.visit(BONFIRE);
    run(3);
    env.clock.leave();
    expect(off()).toBe(6 * 3600);
  });
  it('ends a visit when the player moves the clock, on the date of today', () => {
    const { env, run, off } = visitor();
    env.clock.visit(BONFIRE);
    run(1);
    env.clock.goLive();
    expect(env.clock.visiting).toBe(false);
    run(7);
    expect([env.clock.live, off()]).toEqual([true, 0]);
    env.clock.visit(BONFIRE);
    env.clock.fastForwardTo(22);
    run(7);
    expect(env.now.toISOString().slice(0, 13)).toBe('2026-12-31T22');
  });
});

describe('tide', () => {
  it('matches the gauge reading of 30 December 2026 09:00 within the weather error', () => {
    expect(Math.abs(tideAt(Date.UTC(2026, 11, 30, 9, 0)) - -1.179)).toBeLessThan(0.5);
  });
  it('stays inside the real range', () => {
    for (let h = 0; h < 700; h += 0.5) {
      const level = tideAt(Date.UTC(2026, 11, 1) + h * 3_600_000);
      expect(level).toBeGreaterThan(-3);
      expect(level).toBeLessThan(3.2);
    }
  });
});

describe('average weather', () => {
  const sample = (month: number) => {
    const hours = [];
    for (let year = 2020; year < 2050; year++) {
      for (let h = 0; h < 28 * 24; h++) hours.push(averageWeather(Date.UTC(year, month, 1, h)));
    }
    return hours;
  };
  it('has occasional rain near the measured share of hours', () => {
    for (const [month, share] of [[0, 0.132], [6, 0.104], [11, 0.155]] as const) {
      const hours = sample(month);
      const wet = hours.filter((w) => w.rain >= 0.2).length / hours.length;
      expect(wet).toBeGreaterThan(share * 0.6);
      expect(wet).toBeLessThan(share * 1.6);
    }
  });
  it('keeps the seasonal temperature and never jumps between hours', () => {
    const july = sample(6);
    expect(july.reduce((sum, w) => sum + w.temperature, 0) / july.length).toBeCloseTo(18.1, 0);
    for (let i = 1; i < 2000; i++) {
      const a = averageWeather(i * 600_000);
      const b = averageWeather((i + 1) * 600_000);
      expect(Math.abs(a.cloud - b.cloud)).toBeLessThan(0.25);
      expect(Math.abs(a.temperature - b.temperature)).toBeLessThan(0.8);
    }
  });
});

describe('live tide gauge', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reading = { dateTime: '2026-12-31T10:30:00Z', value: -0.866 };
  const tide = { t: Date.UTC(2026, 11, 31, 10, 30), level: -0.866 };
  /** Answers the gauge questions in turn. A number is an HTTP error code. */
  const service = (...answers: (number | object)[]) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.includes('environment.data.gov.uk')) throw new Error('no weather in this test');
      asked.push(url.split('?')[1]!);
      const answer = answers[asked.length - 1] ?? 500;
      return typeof answer === 'number' ? { ok: false, status: answer } : { ok: true, json: async () => answer };
    });
    return asked;
  };

  it('asks once when the first question is answered, as a list or as one item', async () => {
    let asked = service({ items: [reading] });
    expect((await fetchLive(null)).tide).toEqual(tide);
    expect(asked).toEqual(['latest']);
    asked = service({ items: reading });
    expect((await fetchLive(null)).tide).toEqual(tide);
    expect(asked).toHaveLength(1);
  });

  it('asks in the other form when the service refuses the first, and every question has a value or needs none', async () => {
    const asked = service(400, { items: [reading] });
    expect((await fetchLive(null)).tide).toEqual(tide);
    expect(asked).toEqual(['latest', '_sorted=true&_limit=1']);
  });

  it('keeps the last level when both fail or make no sense', async () => {
    const before = { fetched: 1, now: null, hours: [], tide: { t: 5, level: 1.2 } };
    for (const answers of [[400, 400], [{ items: [] }, { items: [{ ...reading, value: 99 }] }]]) {
      service(...answers);
      expect((await fetchLive(before)).tide).toEqual(before.tide);
    }
  });
});
