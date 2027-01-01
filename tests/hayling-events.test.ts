/** The dates of Hayling Island, the way of the Remembrance parade, and Race Week in the list of events. */
import { describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import type { GameContext } from '../src/core/contracts';
import { inHayling } from '../src/core/areas';
import { decodePlaces, decodeRoads } from '../src/core/city';
import { parseLocal, tideAt } from '../src/env/sky-maths';
import { Festive, festive, type FestivePart } from '../src/festive';
import type { Homes as LitHomes } from '../src/festive/christmas/homes';
import { MOMENTS, nearest, programme } from '../src/festive/calendar';
import { island, PACKED, RACE_WEEKS, racingWeather, remembranceDay, type Sea } from '../src/festive/island';
import { GOES_ON, LEAVES, marcher, MEMORIAL, Parade, SILENCE, STONE } from '../src/festive/parade/way';
import { readCity } from './city-file';
import { hasHayling } from './shore-world';

/** As much of a page as the curtain of the events asks for. */
const element = () => ({ append() {}, setAttribute() {}, addEventListener() {}, blur() {}, hidden: false, textContent: '', classList: { add() {}, remove() {} } });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
vi.stubGlobal('document', { createElement: element });
const { EVENTS, EventShows } = await import('../src/ui/events');
const { Homes } = await import('../src/festive/christmas/homes');

const at = (text: string) => island(parseLocal(text));
const DAY = 86_400_000;

describe('Hayling Island: the calendar', () => {
  it('has a Race Week in the years with a known date only, Monday to Friday', () => {
    for (const [year, monday] of [[2026, 10], [2027, 16]] as const) {
      expect(new Date(Date.UTC(year, 7, monday)).getUTCDay()).toBe(1);
      for (let d = -1; d <= 5; d++) {
        const racing = at(`${year}-08-${String(monday + d).padStart(2, '0')}T10:00`).racing;
        if (d < 0 || d > 4) expect(racing?.kind).not.toBe('week');
        else expect(racing).toMatchObject({ kind: 'week', t: 0, day: year * 10_000 + 800 + monday + d });
      }
    }
    expect(Object.keys(RACE_WEEKS)).toEqual(['2026', '2027']);
    for (const year of [2025, 2028, 2031]) for (let d = 1; d <= 31; d++) expect(at(`${year}-08-${String(d).padStart(2, '0')}T10:00`).racing?.kind).not.toBe('week');
  });

  it('opens the water at 09:25 and clears it in the afternoon, and never races at night', () => {
    expect(at('2026-08-10T09:24').racing).toBeNull();
    expect(at('2026-08-10T09:25').racing?.t).toBe(-2100);
    expect(at('2026-08-10T15:59').racing).not.toBeNull();
    expect(at('2026-08-10T16:00').racing).toBeNull();
    expect(at('2026-08-10T23:59').racing).toBeNull();
    expect(at('2026-08-11T00:00').racing).toBeNull();
  });

  it('has club races on most Wednesday evenings and most Sundays of the season, and on no other day', () => {
    let evenings = 0, wednesdays = 0, sundays = 0, all = 0;
    for (let ms = Date.UTC(2027, 0, 1, 12); ms < Date.UTC(2028, 0, 1); ms += DAY) {
      const date = new Date(ms), iso = date.toISOString().slice(0, 10), of = date.getUTCDay(), md = iso.slice(5);
      const hours = Array.from({ length: 24 }, (_, h) => at(`${iso}T${String(h).padStart(2, '0')}:59`).racing).filter((r) => r?.kind === 'club');
      const season = (of === 3 && md >= '04-07' && md <= '09-01') || (of === 0 && md >= '03-21' && md <= '12-19');
      if (!season || (md >= '08-16' && md <= '08-20')) {
        expect(hours, iso).toEqual([]);
        continue;
      }
      if (of === 3) wednesdays++;
      else all++;
      if (!hours.length) continue;
      const racing = hours[0]!, start = parseLocal(`${iso}T00:59`);
      let begins = 0;
      for (let h = 0; h < 24; h++) {
        const r = island(start + h * 3_600_000).racing;
        if (r) begins = start + h * 3_600_000 - r.t * 1000;
      }
      const hour = 12 + (begins - parseLocal(`${iso}T12:00`)) / 3_600_000;
      if (of === 3) {
        evenings++;
        expect(hour).toBe(18.5);
      } else {
        sundays++;
        expect(hour).toBeGreaterThanOrEqual(11);
        expect(hour).toBeLessThanOrEqual(13.5);
        // No other quarter of an hour in this time has more water.
        for (let k = 0; k <= 10; k++) expect(tideAt(parseLocal(`${iso}T11:00`) + k * 900_000)).toBeLessThanOrEqual(tideAt(begins) + 1e-6);
      }
      expect(racing.starts.length).toBeGreaterThan(1);
    }
    expect(evenings / wednesdays).toBeGreaterThan(0.6);
    expect(sundays / all).toBeGreaterThan(0.6);
    expect(evenings + sundays).toBeLessThan(wednesdays + all);
  });

  it('keeps Remembrance Sunday on the second Sunday of November', () => {
    expect([2024, 2025, 2026, 2027].map(remembranceDay)).toEqual([10, 9, 8, 14]);
    for (let year = 2026; year < 2050; year++) {
      const d = remembranceDay(year);
      expect(new Date(Date.UTC(year, 10, d)).getUTCDay()).toBe(0);
      expect(d).toBeGreaterThan(7);
      expect(d).toBeLessThan(15);
    }
    expect(at('2026-11-08T10:29').parade).toBeNull();
    expect(at('2026-11-08T10:40').parade).toBe(LEAVES);
    expect(at('2026-11-08T11:00').parade).toBe(0);
    expect(at('2026-11-08T11:45').parade).toBeNull();
    expect([at('2026-11-08T10:29').wreaths, at('2026-11-08T23:59').wreaths, at('2026-11-09T00:00').wreaths]).toEqual([false, true, false]);
    expect(at('2026-11-01T11:00').parade).toBeNull();
    expect(at('2026-11-15T11:00').parade).toBeNull();
  });

  it('lights Mengham and Northney from the first Saturday of December to 6 January', () => {
    for (const [year, saturday] of [[2025, 6], [2026, 5], [2027, 4], [2029, 1]] as const) {
      if (saturday > 1) expect(at(`${year}-12-0${saturday - 1}T23:59`).lights).toBe(false);
      else expect(at(`${year}-11-30T23:59`).lights).toBe(false);
      expect(at(`${year}-12-0${saturday}T00:00`).lights).toBe(true);
      expect(at(`${year}-12-31T23:59`).lights).toBe(true);
      expect(at(`${year + 1}-01-01T00:00`).lights).toBe(true);
      expect(at(`${year + 1}-01-06T23:59`).lights).toBe(true);
      expect(at(`${year + 1}-01-07T00:00`).lights).toBe(false);
    }
  });

  it('leaves the calendar of Portsmouth as it was', () => {
    expect(programme(parseLocal('2026-08-10T10:00'))).toEqual({ christmas: false, display: null, newYear: null });
    expect('island' in programme(parseLocal('2026-08-10T10:00'))).toBe(false);
  });

  it('asks for day, sight and a wind that fills the sails', () => {
    const good: Sea = { daylight: 1, visibilityM: 20_000, rain: 0, wind: { x: 4, z: -3 }, weather: 'clear' };
    expect(racingWeather(good)).toBe(true);
    for (const bad of [{ daylight: 0.3 }, { visibilityM: 800 }, { rain: 3 }, { wind: { x: 0.5, z: 0.5 } }, { wind: { x: 10, z: 10 } }, { weather: 'thunder' as const }]) expect(racingWeather({ ...good, ...bad }), JSON.stringify(bad)).toBe(false);
  });
});

describe('Hayling Island: shows', () => {
  /** The real system, with parts that only write down what they get. */
  function around(start: string) {
    const now = new Date(parseLocal(start)), system = new Festive();
    const slots = (system as unknown as { slots: { state: string; part: FestivePart }[] }).slots;
    const shown = slots.map(() => false);
    let got = NaN;
    slots.forEach((slot, i) => Object.assign(slot, {
      state: 'ready', shown: false, part: { init: async () => {}, show: (on: boolean) => void (shown[i] = on), update: (_: number, __: unknown, p: { island?: { racing: { t: number } | null } }) => void (got = p.island?.racing?.t ?? NaN) },
    }));
    const ctx = {
      env: { now, daylight: 1, visibilityM: 20_000, rain: 0, wind: { x: 4, z: -3 }, weather: 'clear' }, world: { ready: true }, paused: false, areas: { open: true }, camera: { position: { x: 12_250, y: 20, z: 390 } },
    };
    const run = (seconds: number, paused = false) => {
      for (let i = 0; i < seconds * 30; i++) {
        now.setTime(now.getTime() + 1000 / 30);
        system.update(paused ? 0 : 1 / 30, ctx as unknown as GameContext);
      }
    };
    return { ctx, run, shown, t: () => got };
  }
  const RACING = 3, PARADE = 4, LIGHTS = 5;

  it('races only near the gull, with the island there, in the right weather and with the switch on', () => {
    const { ctx, run, shown } = around('2026-08-10T10:10');
    run(1);
    expect(shown).toEqual([false, false, false, true, false, false]);
    ctx.camera.position.x = 1000;
    run(1);
    expect(shown[RACING]).toBe(false);
    ctx.camera.position.x = 12_250;
    ctx.areas.open = false;
    run(1);
    expect(shown[RACING]).toBe(false);
    ctx.areas.open = true;
    ctx.env.rain = 5;
    run(1);
    expect(shown[RACING]).toBe(false);
    festive.replay = true;
    run(1);
    expect(shown[RACING]).toBe(true);
    festive.replay = false;
    ctx.env.rain = 0;
    festive.on = false;
    run(1);
    expect(shown[RACING]).toBe(false);
    festive.on = true;
  });

  it('stands still while the game is paused', () => {
    const { run, t } = around('2026-08-10T10:10');
    run(2);
    const held = t();
    run(10, true);
    expect(t()).toBe(held);
    run(2);
    expect(t()).toBeGreaterThan(held + 10);
  });

  it('shows the parade and the lights at their place and time', () => {
    const parade = around('2026-11-08T10:50');
    parade.ctx.camera.position = { x: 9200, y: 20, z: 300 };
    parade.run(1);
    expect([parade.shown[PARADE], parade.shown[LIGHTS]]).toEqual([true, false]);
    const winter = around('2027-01-06T18:00');
    winter.ctx.camera.position = { x: 9200, y: 20, z: 700 };
    winter.run(1);
    expect(winter.shown).toEqual([false, false, false, false, false, true]);
  });
});

describe('Hayling Island: the lights in the windows', () => {
  it('ends its search for houses when a square of the city arrives in the middle of it', async () => {
    const square = { i: 0, j: 0, count: 1, type: [0], flags: [0], roof: [0], rings: { start: [0, 0], xs: [], zs: [] } };
    let late = (_: unknown) => {};
    const isle: number[] = [];
    const city = { folder: '', hasRegion: (i: number, j: number) => j === 0 && (i === 0 || i === -1), region: (i: number) => (i ? Promise.resolve(square) : new Promise((done) => (late = done))) };
    // A search without an end comes here with a place that is no number, and stops with an error instead of a frozen test.
    const hayling = { folder: 'hayling/', hasRegion: (i: number) => { isle.push(i); if (!Number.isFinite(i)) throw new Error('The search never ends'); return false; } };
    const ctx = { city, areas: { open: true, hayling }, world: {}, env: { lamps: 1, hours: 18 }, camera: { position: { x: 0, y: 10, z: 10 } }, quality: { level: 'medium' } } as unknown as GameContext;
    const homes: LitHomes = new Homes();
    // Each look at the watch costs a millisecond, so each frame does one step of the search.
    let ms = 0;
    const watch = vi.spyOn(performance, 'now').mockImplementation(() => (ms += 0.5));
    homes.update(ctx);
    await new Promise((done) => setTimeout(done));
    isle.length = 0;
    homes.update(ctx);
    expect(isle).toEqual([]);
    late(square);
    await new Promise((done) => setTimeout(done));
    for (let k = 0; k < 9; k++) homes.update(ctx);
    watch.mockRestore();
    expect(isle.length).toBeGreaterThan(0);
  });
});

describe.runIf(hasHayling)('Hayling Island: the Remembrance parade', () => {
  const file = (name: string) => readCity<never>(resolve(import.meta.dirname, '../city/hayling', name));
  const parade = new Parade(36), one = marcher();

  it('walks on Hollow Lane and Elm Grove, and stops at the memorial of the map', () => {
    const roads = decodeRoads(file('roads.fpb')), places = decodePlaces(file('places.fpb')), { start, xs, zs } = roads.lines;
    const streets = new Map<string, number[][]>();
    for (let e = 0; e < roads.count; e++) {
      const name = places.names[roads.name[e]!]!, lines = streets.get(name) ?? [];
      for (let i = start[e]! + 1; i < start[e + 1]!; i++) lines.push([xs[i - 1]!, zs[i - 1]!, xs[i]!, zs[i]!]);
      streets.set(name, lines);
    }
    const away = (name: string, x: number, z: number) => Math.min(...streets.get(name)!.map(([a, b, c, d]) => {
      const k = Math.min(1, Math.max(0, ((x - a!) * (c! - a!) + (z - b!) * (d! - b!)) / ((c! - a!) ** 2 + (d! - b!) ** 2)));
      return Math.hypot(a! + (c! - a!) * k - x, b! + (d! - b!) * k - z);
    }));
    const seen = new Set<string>();
    let worst = 0, where = '';
    for (let i = 0; i < 36; i++) for (let s = LEAVES; s < LEAVES + 730; s += 5) {
      parade.at(i, s, one);
      if (one.z < 168) continue;
      const near = (['Hollow Lane', 'Elm Grove'] as const).map((name) => [away(name, one.x, one.z), name] as const).sort((a, b) => a[0] - b[0])[0]!;
      // Half the width of the road is 3.5 m, and the footway begins there.
      if (!(near[0] <= worst)) [worst, where] = [near[0], `${i} at ${s}`];
      seen.add(near[1]);
    }
    expect(worst, where).toBeLessThan(2.6);
    expect([...seen]).toEqual(['Hollow Lane', 'Elm Grove']);
    const n = places.names.indexOf('Hayling Island War Memorial'), k = Array.from(places.name).indexOf(n);
    expect(Math.hypot(places.x[k]! - MEMORIAL.x, places.z[k]! - MEMORIAL.z)).toBeLessThan(0.2);
    expect(Math.hypot(STONE.x - MEMORIAL.x, STONE.z - MEMORIAL.z)).toBeLessThan(4);
  });

  it('is at the memorial some minutes before eleven, and keeps the two minutes without a step', () => {
    for (let i = 0; i < 36; i++) {
      parade.at(i, -4 * 60, one);
      expect(one.speed).toBe(0);
      expect(Math.hypot(one.x - STONE.x, one.z - STONE.z)).toBeLessThan(14);
      const { x, z } = one;
      for (const s of [SILENCE[0], 60, SILENCE[1] - 1]) {
        parade.at(i, s, one);
        expect([one.x, one.z, one.speed, one.bowed]).toEqual([x, z, 0, true]);
      }
    }
  });

  it.each([20, 28, 36])('waits in Hollow Lane until 10:40, then walks without a jump, and nobody walks through another: %i people', (count) => {
    const parade = new Parade(count);
    const before = Array.from({ length: count }, marcher), now = Array.from({ length: count }, marcher);
    for (let i = 0; i < count; i++) {
      parade.at(i, LEAVES - 5, before[i]!);
      expect(before[i]!.speed).toBe(0);
      expect(before[i]!.z).toBeGreaterThan(825);
    }
    // The worst case and its place, because a check of each pair in each second takes too long.
    let step = 0, stepAt = '', gap = Infinity, gapAt = '';
    for (let s = LEAVES; s < GOES_ON + 300; s++) {
      for (let i = 0; i < count; i++) {
        parade.at(i, s, now[i]!);
        const a = now[i]!, b = before[i]!;
        // The curve in the outer lane is a little longer.
        const d = b.here > 0 && a.here > 0 ? Math.hypot(a.x - b.x, a.z - b.z) : 0;
        if (!(d <= step)) [step, stepAt] = [d, `${i} at ${s}`];
        Object.assign(b, a);
      }
      for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
        const a = now[i]!, b = now[j]!;
        const d = a.here > 0.5 && b.here > 0.5 ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
        if (!(d >= gap)) [gap, gapAt] = [d, `${i} and ${j} at ${s}`];
      }
    }
    expect(step, stepAt).toBeGreaterThan(0.5);
    expect(step, stepAt).toBeLessThan(2.1);
    expect(gap, gapAt).toBeGreaterThan(0.38);
    for (const m of now) expect(m.here).toBe(0);
  });

  it('lays every wreath after the silence, and then goes to the church', () => {
    expect(parade.layers.length).toBe(5);
    parade.layers.forEach((who, n) => {
      const { from, x, z } = parade.wreath(n);
      expect(from).toBeGreaterThan(SILENCE[1]);
      expect(from).toBeLessThan(GOES_ON - 60);
      parade.at(who, from, one);
      expect(Math.hypot(one.x - x, one.z - z)).toBeLessThan(1.2);
      parade.at(who, from + 30, one);
      expect(one.speed).toBe(0);
    });
    parade.at(0, GOES_ON + 260, one);
    // The church of St Mary in the map.
    expect(Math.hypot(one.x - 9205, one.z + 45)).toBeLessThan(45);
  });
});

/** As much of the screens as the events use. */
function screens(open: boolean) {
  const log: string[] = [];
  const cleared = vi.fn();
  let arrive = () => {}, fail = () => {};
  const areas = { open, wake: () => new Promise<void>((done, lost) => ([arrive, fail] = [() => { areas.open = true; done(); }, () => lost(new Error('away'))])) };
  const player = { position: { x: 700, y: 30, z: 200 }, yaw: 1, mode: 'flying', gaze: 0, teleport: (x: number, y: number, z: number, yaw: number) => void (Object.assign(player.position, { x, y, z }), (player.yaw = yaw)) };
  const clock = { visiting: false, visit: (ms: number) => void ((clock.visiting = true), log.push(new Date(ms).toISOString())), leave: () => void (clock.visiting = false) };
  const ui = {
    root: { append: () => {} }, started: true, passport: { cancel() {}, busy: false }, challenges: { stop() {}, hideCard() {} }, posters: { hide() {} }, outings: { clear: cleared }, postcards: { hide() {} }, clock: { toggle() {} }, photo: { active: false }, panels: { current: null },
    hud: { toast: (text: string) => void log.push(text) }, ctx: { areas, player, paused: false, env: { clock }, world: { surface: () => ({ y: 7 }) } },
  };
  return { ui, log, player, clock, cleared, arrive: () => arrive(), fail: () => fail() };
}

describe('Race Week in the list of events', () => {
  const event = EVENTS.find((e) => e.id === 'raceWeek')!;

  it('is the last entry, after the three of Portsmouth, and its seat lies on the island', () => {
    expect(EVENTS.map((e) => e.id)).toEqual(['newYear', 'bonfire', 'christmas', 'raceWeek']);
    expect(inHayling(event.seat.x, event.seat.z)).toBe(true);
    expect(event.seconds).toBeGreaterThan(5 * 60);
  });

  it('plays a moment before the first start of the nearest known week, in every year', () => {
    for (const [now, want] of [['2026-01-01', 2026], ['2027-01-01', 2026], ['2027-05-01', 2027], ['2031-07-01', 2027], ['2020-02-02', 2026]] as const) {
      const ms = nearest('raceWeek', Date.parse(now));
      expect(ms).toBe(MOMENTS.raceWeek(want));
      const { racing } = island(ms);
      expect(racing).toMatchObject({ kind: 'week', t: -25 });
      expect(racing!.t + event.seconds).toBeLessThan(racing!.starts[racing!.starts.length - 1]! + PACKED);
    }
  });

  const wait = () => new Promise((done) => setTimeout(done, 0));
  const shows = (ui: unknown) => new EventShows(ui as never);
  const run = (e: InstanceType<typeof EventShows>, seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) e.update(0.1);
  };

  it('waits behind the curtain until the island is there, and then goes', async () => {
    const { ui, log, player, clock, arrive, cleared } = screens(false), e = shows(ui);
    e.play(event);
    // A card of a trail would lie over the curtain.
    expect(cleared).toHaveBeenCalledOnce();
    run(e, 12);
    expect([e.busy, clock.visiting, player.position.x]).toEqual([true, false, 700]);
    arrive();
    await wait();
    run(e, 3);
    expect([e.busy, clock.visiting, player.position.x]).toEqual([false, true, event.seat.x]);
    expect(log.length).toBe(2);
    e.stop();
    run(e, 4);
    expect([e.now, clock.visiting, player.position.x, festive.replay]).toEqual([null, false, 700, false]);
  });

  it('opens the curtain again when the island does not come, and nothing has changed', async () => {
    for (const silent of [false, true]) {
      const { ui, log, player, clock, fail } = screens(false), e = shows(ui);
      e.play(event);
      run(e, 2);
      if (!silent) fail();
      await wait();
      run(e, silent ? 31 : 1);
      expect([e.busy, e.now, clock.visiting, player.position.x, festive.replay]).toEqual([false, null, false, 700, false]);
      expect(log).toEqual(['Hayling Island did not load. Check your connection and try again.']);
      run(e, 5);
      expect(player.position.x).toBe(700);
    }
  });
});
