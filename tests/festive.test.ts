import { describe, expect, it } from 'vitest';
import type { GameContext } from '../src/core/contracts';
import { parseLocal } from '../src/env/sky-maths';
import { Festive, festive, type FestivePart } from '../src/festive';
import { DISPLAY_SECONDS, displayDay, nearest, NEW_YEAR_SECONDS, programme } from '../src/festive/calendar';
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
      expect(at(`${year}-07-01T12:00`)).toEqual({ christmas: false, display: null, newYear: null });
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

  it('starts the New Year fireworks at midnight GMT, in every year', () => {
    for (const year of [2027, 2028, 2035]) {
      const midnight = Date.UTC(year, 0, 1);
      expect(programme(midnight - 601_000).newYear).toBeNull();
      expect(programme(midnight - 4500)).toEqual({ christmas: true, display: null, newYear: -4.5 });
      expect(programme(midnight).newYear).toBe(0);
      expect(programme(midnight + 119_500).newYear).toBe(119.5);
      expect(programme(midnight + 161_000).newYear).toBeNull();
      expect(programme(midnight - 86_400_000).newYear).toBeNull();
      expect(programme(midnight + 86_400_000).newYear).toBeNull();
    }
  });
});

/** The real system with shows that only write down what they get. */
function evening(start: string) {
  const now = new Date(parseLocal(start)), system = new Festive(), seen: { shown: boolean; display: number | null }[] = [];
  const slots = (system as unknown as { slots: { state: string; part: FestivePart }[] }).slots;
  for (const slot of slots) {
    const mine = { shown: false, display: null as number | null };
    seen.push(mine);
    Object.assign(slot, { state: 'ready', shown: false, part: { init: async () => {}, show: (on: boolean) => void (mine.shown = on), update: (_: number, __: unknown, p: { display: number | null }) => void (mine.display = p.display) } });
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
  return { run, christmas: seen[0]!, fire: seen[1]!, newYear: seen[2]! };
}

describe('decor and events: a paused game', () => {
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

describe('decor and events: New Year', () => {
  it('greets for two minutes, ends when the player skips it, and comes back a year later', () => {
    const { run, newYear, christmas } = evening('2026-12-31T23:59');
    run(1, false, 50);
    expect([newYear.shown, christmas.shown, festive.newYear]).toEqual([true, true, null]);
    run(1, false, 8.5);
    expect(festive.newYear).toBeGreaterThan(0);
    expect(festive.newYear).toBeLessThan(1);
    run(1, false, 117);
    expect(festive.newYear).toBeGreaterThan(117);
    run(1, false, 3);
    expect(festive.newYear).toBeNull();
    // The smoke may still hang there.
    expect(newYear.shown).toBe(true);
    run(1, false, 40);
    expect(newYear.shown).toBe(false);
    run(1, false, 365 * 86_400 - 160);
    expect(festive.newYear).toBeGreaterThan(0);
    festive.skipped = true;
    run(1);
    expect([newYear.shown, christmas.shown, festive.newYear]).toEqual([false, true, null]);
    run(1, false, 86_400);
    expect(festive.skipped).toBe(false);
    run(1, false, 365 * 86_400);
    expect(festive.newYear).toBeGreaterThan(0);
    festive.on = false;
    run(1);
    expect([newYear.shown, festive.newYear]).toEqual([false, null]);
    festive.on = true;
  });
});

describe('decor and events: an event again', () => {
  const days = (a: number, b: number) => Math.abs(a - b) / 86_400_000;

  it('goes to the nearest one, a few seconds before it begins', () => {
    const now = parseLocal('2026-12-31T17:00');
    expect(new Date(nearest('newYear', now)).toISOString()).toBe('2026-12-31T23:59:53.000Z');
    expect(new Date(nearest('bonfire', now)).toISOString()).toBe('2026-11-04T18:59:56.000Z');
    expect(new Date(nearest('christmas', now)).toISOString()).toBe('2026-12-12T16:59:54.000Z');
    for (const month of ['01', '04', '07', '10']) {
      const then = parseLocal(`2027-${month}-15T12:00`);
      for (const event of ['newYear', 'bonfire', 'christmas'] as const) expect(days(nearest(event, then), then)).toBeLessThan(190);
    }
  });

  it('finds the show of the event there', () => {
    const now = parseLocal('2027-06-20T12:00');
    expect(programme(nearest('newYear', now)).newYear).toBe(-7);
    expect(programme(nearest('newYear', now) + 60_000).newYear).toBeLessThan(NEW_YEAR_SECONDS);
    expect(programme(nearest('bonfire', now)).display).toBe(-4);
    expect(programme(nearest('christmas', now)).christmas).toBe(true);
  });

  it('plays also with the setting off, and leaves the setting alone', () => {
    const { run, fire, newYear, christmas } = evening('2026-12-31T17:00');
    festive.on = false;
    run(1);
    expect([fire.shown, newYear.shown, christmas.shown]).toEqual([false, false, false]);
    festive.replay = true;
    run(1, false, 7 * 3600 + 5);
    expect([newYear.shown, festive.newYear !== null, festive.waits]).toEqual([true, true, false]);
    festive.replay = false;
    run(1, false, -7 * 3600);
    expect([newYear.shown, christmas.shown, festive.newYear, festive.on]).toEqual([false, false, null, false]);
    festive.on = true;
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
