import { describe, expect, it } from 'vitest';
import { parseLocal } from '../src/env/sky-maths';
import { DISPLAY_SECONDS, displayDay, programme } from '../src/festive/calendar';
import { defaultSettings, readSave } from '../src/ui/store';

const at = (text: string) => programme(parseLocal(text));

describe('decor and events: the calendar', () => {
  it('shows Christmas from 18 November to 5 January, in every year', () => {
    for (const year of [2025, 2026, 2027, 2031]) {
      expect(at(`${year}-11-17T23:59`).christmas).toBe(false);
      expect(at(`${year}-11-18T00:00`).christmas).toBe(true);
      expect(at(`${year}-12-31T23:59`).christmas).toBe(true);
      expect(at(`${year}-01-05T23:59`).christmas).toBe(true);
      expect(at(`${year}-01-06T00:00`).christmas).toBe(false);
      expect(at(`${year}-07-01T12:00`)).toEqual({ christmas: false, display: null });
    }
  });

  it('uses the real display dates, then the first Wednesday of November', () => {
    expect([2022, 2023, 2024, 2025, 2026].map(displayDay)).toEqual([9, 1, 5, 4, 4]);
    expect([2027, 2028, 2029, 2030].map(displayDay)).toEqual([3, 1, 7, 6]);
    for (let year = 2027; year < 2060; year++) {
      const day = displayDay(year);
      expect(day).toBeGreaterThan(0);
      expect(day).toBeLessThan(8);
      expect(new Date(Date.UTC(year, 10, day)).getUTCDay()).toBe(3);
    }
  });

  it('starts the display at 19:00 and closes the site at 20:00', () => {
    expect(at('2026-11-04T15:59').display).toBeNull();
    expect(at('2026-11-04T16:00').display).toBe(-3 * 3600);
    expect(at('2026-11-04T19:00').display).toBe(0);
    expect(at('2026-11-04T19:20').display).toBe(DISPLAY_SECONDS);
    expect(at('2026-11-04T20:00').display).toBeNull();
    expect(at('2026-11-05T19:00').display).toBeNull();
    expect(at('2026-10-04T19:00').display).toBeNull();
  });

  it('has no fireworks at New Year', () => {
    expect(at('2026-12-31T23:59').display).toBeNull();
    expect(at('2027-01-01T00:00').display).toBeNull();
  });
});

describe('decor and events: the setting', () => {
  it('is on for new players and for older saves, and keeps the choice', () => {
    expect(defaultSettings().decor).toBe(true);
    expect(readSave('{"v":1,"settings":{"volume":0.5}}').settings.decor).toBe(true);
    expect(readSave('{"settings":{"decor":false}}').settings.decor).toBe(false);
    expect(readSave('{"settings":{"decor":"no"}}').settings.decor).toBe(true);
  });
});
