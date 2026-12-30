import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { averageWeather } from '../src/env/climate';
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
