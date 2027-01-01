/** The outings on Hayling Island: what counts, what does not, and what the list says about today. */
import { describe, expect, it } from 'vitest';
import { livesInHayling } from '../src/core/areas';
import { BOARDS, STOPS } from '../src/landmarks/hayling-places';
import { dayOf } from '../src/life/shore/almanac';
import { PLACES as SEALS } from '../src/life/shore/seals';
import { KITCHENS, mealAt } from '../src/life/sim/kitchens';
import {
  boardsToday, boatsAgain, doneParts, LANDINGS, mealOfSnatch, medalFor, missingMeals, nextBoats, nextFins, nextFor, nextPlace, outing, OUTINGS, pubNow, SEAL_BANKS, TRAIL_PLACES, Watcher,
  type Done, type Scene,
} from '../src/ui/outing-rules';
import { defaultProgress, readSave } from '../src/ui/store';

const billy = outing('hayling-billy'), war = outing('ww2-trail'), watch = outing('mammal-watch'), pubs = outing('pub-chips'), board = outing('windsurf');
const scene = (change: Partial<Scene> = {}): Scene => ({ x: 7000, z: -500, above: 5, sits: false, carrier: null, sights: [], ...change });
/** Runs the rules for some seconds and returns what was found as "outing part". */
function run(watcher: Watcher, seconds: number, now: Scene, done: Done = {}): string[] {
  const found: string[] = [];
  for (let t = 0; t < seconds - 1e-6; t += 0.1) found.push(...watcher.step(0.1, now, done).map((f) => `${f.outing} ${f.part}`));
  return found;
}

describe('outings on Hayling Island', () => {
  it('has two trails, one watch and three deeds, with words that fit on a card', () => {
    expect(OUTINGS.map((o) => o.id)).toEqual(['hayling-billy', 'ww2-trail', 'mammal-watch', 'pub-chips', 'windsurf', 'ferry-crossing']);
    for (const o of OUTINGS) {
      expect(o.text.length, o.id).toBeLessThan(140);
      for (const p of o.parts) expect(p.text.length, p.id).toBeLessThan(230);
    }
    for (const p of TRAIL_PLACES) expect(livesInHayling(p.x, p.z), p.id).toBe(true);
    expect(TRAIL_PLACES.length).toBe(BOARDS.length + STOPS.length);
  });

  it('gives no medal and so no points on the war trail', () => {
    expect(war.need).toBeNull();
    expect(medalFor(war, 6)).toBeNull();
    expect(nextFor(war, 3)).toBeNull();
    // No joke stands near the boards either.
    for (const b of BOARDS) expect(b.text).not.toMatch(/!|gull|chips/);
  });

  it('gives bronze, silver and gold at the numbers that the list shows', () => {
    expect([0, 1, 2, 3, 4].map((n) => medalFor(billy, n))).toEqual([null, null, 'bronze', 'silver', 'gold']);
    expect([0, 1, 2, 3, 4].map((n) => medalFor(watch, n))).toEqual([null, 'bronze', 'silver', 'silver', 'gold']);
    expect([1, 2, 3].map((n) => medalFor(pubs, n))).toEqual(['bronze', 'silver', 'gold']);
    expect([19.9, 20, 60, 119, 120].map((n) => medalFor(board, n))).toEqual([null, 'bronze', 'silver', 'silver', 'gold']);
    expect(nextFor(board, 47.3)).toEqual({ medal: 'silver', more: 13 });
    expect(nextFor(billy, 4)).toBeNull();
  });
});

describe('the trails', () => {
  it('counts a stop for a gull that comes near and low, in any order, and only once', () => {
    const w = new Watcher(), shore = STOPS[2]!;
    expect(run(w, 2, scene({ x: shore.x + 40, z: shore.z }))).toEqual([]);
    expect(run(w, 2, scene({ x: shore.x + 10, z: shore.z, above: 60 }))).toEqual([]);
    expect(run(w, 0.2, scene({ x: shore.x + 10, z: shore.z }))).toEqual([]);
    expect(run(w, 5, scene({ x: shore.x + 10, z: shore.z }))).toEqual(['hayling-billy shore']);
  });

  it('shows an old stop again only when the gull goes away, comes back and sits down', () => {
    const w = new Watcher(), b = BOARDS[1]!, done = { 'ww2-trail': ['sinah'] };
    const at = scene({ x: b.x + 5, z: b.z });
    expect(run(w, 3, at, done)).toEqual([]);
    expect(run(w, 3, { ...at, sits: true }, done)).toEqual(['ww2-trail sinah']);
    expect(run(w, 3, { ...at, sits: true }, done)).toEqual([]);
    run(w, 1, scene(), done);
    expect(run(w, 3, { ...at, sits: true }, done)).toEqual(['ww2-trail sinah']);
  });

  it('finds the board and the stop at the last station, which stand together', () => {
    const last = STOPS[3]!;
    expect(run(new Watcher(), 1, scene({ x: last.x + 2, z: last.z + 8 })).sort()).toEqual(['hayling-billy last-station', 'ww2-trail station']);
  });

  it('leads from north to south along the line, and back to a stop that was left out', () => {
    expect(nextPlace(billy, {})?.id).toBe('signal');
    expect(nextPlace(billy, { 'hayling-billy': ['halt'] }, 'halt')?.id).toBe('shore');
    expect(nextPlace(billy, { 'hayling-billy': ['halt', 'shore', 'last-station'] }, 'last-station')?.id).toBe('signal');
    expect(nextPlace(billy, { 'hayling-billy': STOPS.map((s) => s.id) })).toBeNull();
  });
});

describe('the watch for sea mammals', () => {
  it('counts an animal that is in view for a moment, and no birds', () => {
    const w = new Watcher();
    expect(run(w, 2, scene({ sights: [{ kind: 'curlew' }, { kind: 'windsurfer' }] }))).toEqual([]);
    expect(run(w, 0.2, scene({ sights: [{ kind: 'harbour seal' }] }))).toEqual([]);
    expect(run(w, 0.3, scene({ sights: [{ kind: 'harbour seal' }] }))).toEqual(['mammal-watch harbour seal']);
    expect(run(w, 3, scene({ sights: [{ kind: 'harbour seal' }] }), { 'mammal-watch': ['harbour seal'] })).toEqual([]);
  });

  it('sends the gull to the real places of the seals in the game', () => {
    for (const site of ['langstone', 'chichester'] as const) expect(SEAL_BANKS[site]).toMatchObject({ x: SEALS[site].x, z: SEALS[site].z });
  });

  it('knows the next fins of the day, and only of the kinds that are still missing', () => {
    let porpoises = 0, dolphins = 0;
    for (let day = 0; day < 60; day++) {
      const ms = Date.UTC(2027, 6, 1 + day, 8);
      for (const [kind, id] of [['porpoise', 'harbour porpoise'], ['dolphin', 'bottlenose dolphin']] as const) {
        const v = nextFins(ms, 15, 1, [id]);
        if (!v) continue;
        expect(v.kind).toBe(kind);
        expect(v.to).toBeGreaterThan(ms);
        expect(v.from).toBeLessThan(ms + 15 * 3_600_000);
        kind === 'porpoise' ? porpoises++ : dolphins++;
      }
    }
    // On most days of summer there is a porpoise somewhere, and a dolphin is not rare enough to give up.
    expect(porpoises).toBeGreaterThan(40);
    expect(dolphins).toBeGreaterThan(30);
    expect(nextFins(Date.UTC(2027, 6, 1, 8), 15, 1, [])).toBeNull();
  });
});

describe('pub chips', () => {
  const [ferry, west] = KITCHENS;
  it('counts chips at a pub that serves now, as the meal of the hour', () => {
    expect(mealOfSnatch('chips', west!.x + 12, west!.z, 9.5, 2)?.part).toBe('breakfast');
    expect(mealOfSnatch('fish and chips', west!.x, west!.z + 12, 13, 2)?.part).toBe('lunch');
    expect(mealOfSnatch('chips', ferry!.x, ferry!.z, 19, 2)?.part).toBe('dinner');
  });

  it('counts nothing when the kitchen is closed, far from a pub, or for other food', () => {
    expect(mealOfSnatch('chips', ferry!.x, ferry!.z, 9.5, 2)).toBeNull();
    expect(mealOfSnatch('chips', ferry!.x, ferry!.z, 23, 2)).toBeNull();
    expect(mealOfSnatch('chips', ferry!.x + 120, ferry!.z, 13, 2)).toBeNull();
    expect(mealOfSnatch('ice cream', ferry!.x, ferry!.z, 13, 2)).toBeNull();
    // Between lunch and dinner is no meal.
    expect(mealOfSnatch('chips', ferry!.x, ferry!.z, 16, 2)).toBeNull();
  });

  it('leads to a pub where a missing meal is served now, on every day of the week', () => {
    for (let weekday = 0; weekday < 7; weekday++) for (const [hours, meal] of [[10.5, 'breakfast'], [13, 'lunch'], [18.5, 'dinner']] as const) {
      const k = pubNow(5800, 0, hours, weekday, {});
      if (missingMeals(weekday, {}).find((m) => m.meal === meal)!.hours) expect(mealAt(k, hours, weekday), `${weekday} ${meal}`).toBe(meal);
    }
    expect(missingMeals(2, { 'pub-chips': ['lunch'] }).map((m) => m.meal)).toEqual(['breakfast', 'dinner']);
  });
});

describe('the small ferry', () => {
  const [eastney, island] = LANDINGS;
  const on = (carrier: number | null, [x, z]: readonly [number, number]) => scene({ carrier, x, z });
  it('counts a crossing from one side to the other on the same boat', () => {
    const w = new Watcher();
    expect(run(w, 1, on(7, eastney))).toEqual([]);
    expect(run(w, 1, on(7, [5635, -110]))).toEqual([]);
    expect(run(w, 1, on(7, island))).toEqual(['ferry-crossing crossing']);
  });

  it('does not count a start on the water, a change of boats, or a flight', () => {
    for (const way of [[on(7, [5635, -110]), on(7, island)], [on(7, eastney), on(null, [5635, -110]), on(7, island)], [on(7, eastney), on(8, island)], [on(null, eastney), on(null, island)], [on(7, eastney), on(7, [5600, -115]), on(7, eastney)]]) {
      const w = new Watcher();
      expect(way.flatMap((s) => run(w, 1, s))).toEqual([]);
    }
  });

  it('knows the next boats from the published timetable', () => {
    const day = (text: string) => Date.parse(`${text}T00:00Z`) / 86_400_000;
    // Tuesday 15 June 2027: the first boats are 7:40 from the island and 7:55 from Eastney.
    expect(nextBoats(day('2027-06-15'), 6)).toEqual({ out: 7 + 55 / 60, back: 7 + 40 / 60 });
    expect(nextBoats(day('2027-06-15'), 23)).toEqual({ out: null, back: null });
    // Sundays and public holidays begin later. On Christmas Day there is no boat.
    expect(nextBoats(day('2027-06-20'), 6).back).toBe(8.75);
    expect(nextBoats(day('2027-08-30'), 6).back).toBe(8.75);
    expect(nextBoats(day('2026-12-25'), 6)).toEqual({ out: null, back: null });
  });

  // The notice of the operator for Christmas 2026.
  it('rests from Christmas Day to 3 January, and stops early on Christmas Eve', () => {
    const day = (text: string) => Date.parse(`${text}T00:00Z`) / 86_400_000;
    const last = (text: string) => {
      let out = 0, back = 0;
      for (let h = 0; h < 24; h += 1 / 12) ({ out, back } = { out: nextBoats(day(text), h).out ?? out, back: nextBoats(day(text), h).back ?? back });
      return [back, out];
    };
    expect(last('2026-12-23')).toEqual([17 + 40 / 60, 18]);
    expect(last('2026-12-24')).toEqual([16 + 40 / 60, 17]);
    for (let d = day('2026-12-25'); d <= day('2027-01-03'); d++) {
      expect(nextBoats(d, 0), new Date(d * 864e5).toISOString()).toEqual({ out: null, back: null });
      expect(boatsAgain(d)).toBe(day('2027-01-04'));
    }
    // Monday 4 January: the normal times of a working day.
    expect(nextBoats(day('2027-01-04'), 0)).toEqual({ out: 7 + 55 / 60, back: 7 + 40 / 60 });
    expect(last('2027-01-04')).toEqual([17 + 40 / 60, 18]);
    expect(boatsAgain(day('2027-01-04'))).toBeNull();
    expect(boatsAgain(day('2026-12-24'))).toBeNull();
  });
});

describe('windsurfers of the day', () => {
  const good = { wind: { x: 5, y: 0, z: -5 }, gust: 9, daylight: 1, sunElevation: 40, visibilityM: 20000, weather: 'clear', rain: 0, temperatureC: 20 } as unknown as Parameters<typeof boardsToday>[5];
  it('says when somebody is out, and that nobody goes out in a storm or in the evening', () => {
    const said = new Set<string>();
    for (let d = 0; d < 20; d++) for (let hours = 8; hours < 20; hours += 0.5) {
      const now = new Date(Date.UTC(2027, 6, 1 + d, hours - 1)), day = dayOf(now, hours);
      const s = boardsToday(day, 6, now.getUTCDay(), hours, 1, good);
      said.add(typeof s === 'string' ? s : 'later');
      if (typeof s !== 'string') expect(s.later).toBeGreaterThan(hours);
      expect(boardsToday(day, 6, now.getUTCDay(), hours, 1, { ...good, weather: 'thunder' } as typeof good)).not.toBe('now');
      if (hours >= 18.5) expect(s).toBe('none');
    }
    expect([...said].sort()).toEqual(['later', 'none', 'now']);
  });
});

describe('the saved outings', () => {
  it('start empty, survive a round trip, and throw away what is no list of words', () => {
    expect(readSave(null).progress.outings).toEqual({});
    const save = (outings: unknown) => readSave(JSON.stringify({ progress: { ...defaultProgress(), outings } })).progress.outings;
    expect(save({ 'hayling-billy': ['signal', 'halt'] })).toEqual({ 'hayling-billy': ['signal', 'halt'] });
    expect(save({ a: 7, b: null, c: [3, 'x', 'x'], d: [] })).toEqual({ c: ['x'] });
    expect(save('no')).toEqual({});
    // A save from before the island keeps everything else.
    expect(readSave(JSON.stringify({ progress: { posters: ['gunwharf'] } })).progress).toMatchObject({ posters: ['gunwharf'], outings: {} });
  });

  it('count only parts that exist', () => {
    expect(doneParts(billy, { 'hayling-billy': ['signal', 'nowhere'] }).map((p) => p.id)).toEqual(['signal']);
  });
});
