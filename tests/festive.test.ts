import { describe, expect, it } from 'vitest';
import type { GameContext } from '../src/core/contracts';
import { parseLocal } from '../src/env/sky-maths';
import { Festive, festive, type FestivePart } from '../src/festive';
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

describe('decor and events: a paused game', () => {
  /** The real system with two shows that only write down what they get. */
  function evening(start: string) {
    const now = new Date(parseLocal(start)), system = new Festive(), seen: { shown: boolean; display: number | null }[] = [];
    const slots = (system as unknown as { slots: { state: string; part: FestivePart }[] }).slots;
    for (const slot of slots) {
      const mine = { shown: false, display: null as number | null };
      seen.push(mine);
      Object.assign(slot, { state: 'ready', part: { init: async () => {}, show: (on: boolean) => void (mine.shown = on), update: (_: number, __: unknown, p: { display: number | null }) => void (mine.display = p.display) } });
    }
    const ctx = { env: { now }, world: { ready: true }, paused: false } as unknown as GameContext;
    /** The clock runs on by itself, paused or not. "to" moves it. */
    const run = (seconds: number, paused = false, to = 0) => {
      now.setTime(now.getTime() + to * 1000);
      for (let i = 0; i < seconds * 60; i++) {
        now.setTime(now.getTime() + 1000 / 60);
        system.update(paused ? 0 : 1 / 60, ctx);
      }
    };
    return { run, christmas: seen[0]!, fire: seen[1]! };
  }

  it('holds the fireworks still for a photograph, and goes on with the clock', () => {
    const { run, fire } = evening('2026-11-04T19:05');
    run(3);
    expect(fire.display).toBeCloseTo(303, 0);
    const held = fire.display;
    run(20, true);
    expect(fire.display).toBe(held);
    run(3);
    // The calendar counts whole seconds.
    expect(Math.abs(fire.display! - 325.5)).toBeLessThan(0.6);
  });
  it('follows the time slider of the photo mode and the switch, also while paused', () => {
    const { run, fire, christmas } = evening('2026-11-04T18:59');
    run(1);
    run(1, true, 600);
    expect(fire.display).toBeCloseTo(541, 0);
    festive.on = false;
    run(1, true);
    expect(fire.shown).toBe(false);
    festive.on = true;
    run(1, true);
    expect(fire.shown).toBe(true);
    expect(christmas.shown).toBe(false);
    run(1, true, 14 * 86_400);
    expect([fire.shown, christmas.shown]).toEqual([false, true]);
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
