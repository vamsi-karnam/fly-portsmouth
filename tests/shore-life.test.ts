/** Seals, porpoises, dolphins, the birds of the mud and the windsurfers of Hayling Island: when they are there, where, and how they move. */
import { beforeAll, describe, expect, it } from 'vitest';
import { GROUND } from '../src/core/city';
import { tideAt } from '../src/env/sky-maths';
import { ashore, calm, CHANCE, dayOf, fair, hoursFromLow, moults, nextLowWater, outings, pupsAmong, SEALS, sealsOn, visits, windFrom, type Visit } from '../src/life/shore/almanac';
import { Boards, CLOSEST, AREA, intoWind, pace, type Surfer } from '../src/life/shore/boards';
import { HABIT, Whales } from '../src/life/shore/cetaceans';
import { dryFrom, PLACES, SealGroup, type Gull, type Sea, type SealTime } from '../src/life/shore/seals';
import { HABITS, present, Waders, type Beach } from '../src/life/shore/waders';
import type { CityQuery } from '../src/world/query';
import { hasHayling, haylingWorld } from './shore-world';

const HOUR = 3_600_000, NOBODY: Gull = { x: 0, y: 300, z: 0, speed: 0, sits: false };
const days = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Wind of a strength in m/s from a compass direction. */
const from = (deg: number, v: number) => ({ x: -Math.sin((deg * Math.PI) / 180) * v, z: Math.cos((deg * Math.PI) / 180) * v });
const good = (deg = 230, v = 8) => ({ wind: from(deg, v), gust: v * 1.3, daylight: 1, sunElevation: 40, visibilityM: 20000, weather: 'clear', rain: 0, temperatureC: 17 }) as unknown as Parameters<typeof fair>[0];

describe('the calendar', () => {
  it('has as many seals as the counts, by month', () => {
    for (const site of ['chichester', 'langstone'] as const) {
      for (const kind of ['harbour', 'grey'] as const) {
        for (let month = 0; month < 12; month++) {
          const n = days(1500).map((d) => sealsOn(site, kind, month, d, 1)), mean = n.reduce((a, b) => a + b) / n.length, want = SEALS[site][kind][month]!;
          expect(Math.abs(mean - want), `${site} ${kind} ${month}`).toBeLessThan(0.25);
          if (!want) expect(Math.max(...n)).toBe(0);
        }
      }
    }
    expect(Math.max(...days(300).map((d) => sealsOn('chichester', 'harbour', 6, d, 1)))).toBeLessThan(36);
  });
  it('has pups only in June and July and only in Chichester Harbour', () => {
    for (let m = 0; m < 12; m++) {
      expect(pupsAmong('chichester', m, 29) > 0).toBe(m === 5 || m === 6);
      expect(pupsAmong('langstone', m, 29)).toBe(0);
      expect(moults(m)).toBe(m === 7);
    }
  });
  it('knows the low water and the hours from it', () => {
    const start = Date.UTC(2026, 6, 1);
    for (let h = 0; h < 24 * 14; h += 3.7) {
      const now = start + h * HOUR, low = nextLowWater(now);
      expect(low - now).toBeGreaterThan(0);
      expect(low - now).toBeLessThan(13.6 * HOUR);
      for (const d of [-1, -0.3, 0.3, 1]) expect(tideAt(low + d * HOUR)).toBeGreaterThan(tideAt(low) - 1e-4);
      expect(hoursFromLow(low + 1.5 * HOUR)).toBeCloseTo(1.5, 1);
      expect(hoursFromLow(low - 1.5 * HOUR)).toBeCloseTo(-1.5, 1);
    }
  });
  it('sends the seals to the mud from two hours before low water to three hours after it', () => {
    expect(ashore(-2.2)).toBe(0);
    expect(ashore(-1.5)).toBe(1);
    expect(ashore(0)).toBe(1);
    expect(ashore(2)).toBe(1);
    expect(ashore(3)).toBe(0);
    expect(ashore(6)).toBe(0);
  });
  it('brings porpoises and dolphins seldom, and the same ones for the same hour and seed', () => {
    const start = Date.UTC(2026, 3, 1), all = { porpoise: 0, dolphin: 0 }, hours = 24 * 30;
    for (let h = 0; h < hours; h++) {
      const v = visits(start + h * HOUR, 5);
      expect(visits(start + (h + 0.9) * HOUR, 5)).toEqual(v);
      for (const o of v) {
        all[o.kind]++;
        expect(o.to).toBeLessThanOrEqual(start + (h + 1) * HOUR);
        if (o.kind === 'porpoise') expect(o.number).toBeLessThan(3);
        else expect(o.number).toBeGreaterThan(2);
      }
    }
    expect(all.porpoise / hours).toBeCloseTo(CHANCE.porpoise[3]!, 1);
    expect(all.dolphin / hours).toBeCloseTo(CHANCE.dolphin[3]!, 1);
    expect(JSON.stringify(days(200).map((h) => visits(start + h * HOUR, 6)))).not.toBe(JSON.stringify(days(200).map((h) => visits(start + h * HOUR, 5))));
  });
  it('wants calm water and daylight for them', () => {
    const env = (v: number, daylight = 1) => ({ wind: from(200, v), daylight, visibilityM: 9000, weather: 'cloudy' }) as unknown as Parameters<typeof calm>[0];
    expect(calm(env(4))).toBe(true);
    expect(calm(env(7))).toBe(false);
    expect(calm(env(4, 0.1))).toBe(false);
  });
  it('lets windsurfers out only in the right wind, by day and in fair weather', () => {
    expect(windFrom(from(235, 7))).toBeCloseTo(235);
    expect(fair(good())).toBe(true);
    for (const v of [2, 16]) expect(fair(good(230, v)), `${v} m/s`).toBe(false);
    for (const d of [0, 45, 330]) expect(fair(good(d)), `from ${d}`).toBe(false);
    for (const d of [110, 180, 225, 260]) expect(fair(good(d)), `from ${d}`).toBe(true);
    for (const bad of [{ weather: 'fog' }, { weather: 'thunder' }, { rain: 4 }, { visibilityM: 500 }, { daylight: 0.2, sunElevation: -3 }, { gust: 26 }]) expect(fair({ ...good(), ...bad } as never), JSON.stringify(bad)).toBe(false);
  });
  it('plans some mornings and afternoons, and not every day', () => {
    let mornings = 0, afternoons = 0, empty = 0, most = 0;
    for (const d of days(700)) {
      const o = outings(d, 6, d % 7, 3);
      expect(outings(d, 6, d % 7, 3)).toEqual(o);
      const early = o.filter((p) => p.from < 12).length;
      mornings += Number(early > 0);
      afternoons += Number(o.length > early);
      empty += Number(!o.length);
      most = Math.max(most, early, o.length - early);
      for (const p of o) {
        expect(p.from).toBeGreaterThanOrEqual(9);
        expect(p.to).toBeLessThan(19);
        expect(p.to - p.from).toBeGreaterThan(1);
      }
    }
    expect(mornings).toBeGreaterThan(300);
    expect(afternoons).toBeGreaterThan(300);
    expect(empty).toBeGreaterThan(20);
    expect(most).toBe(3);
    const now = new Date(Date.UTC(2026, 6, 1, 13));
    expect(dayOf(now, 14)).toBe(dayOf(new Date(now.getTime() + 5 * HOUR), 19));
  });
});

describe.runIf(hasHayling)('on the shore', () => {
  let world: CityQuery, sea: Sea, beach: Beach;
  const tide = (y: number) => (world.seaLevel = y);
  beforeAll(() => {
    world = haylingWorld();
    sea = { groundHeight: (x, z) => world.groundHeight(x, z), isWater: (x, z) => world.isWater(x, z), tide: () => world.seaLevel, wave: () => 0 };
    beach = { ...sea, groundType: (x, z) => world.groundType(x, z), free: () => true };
  }, 60_000);

  const settled = (site: 'langstone' | 'chichester', time: SealTime, gull = NOBODY): SealGroup => {
    const g = new SealGroup(site, sea, 1);
    for (let i = 0; i < 400 && !g.survey(200); i++);
    g.update(1 / 60, gull, time);
    return g;
  };
  const JULY: SealTime = { month: 6, day: 20640, hours: 0 };

  it('finds room for every seal of the best month', () => {
    tide(-1.1);
    const c = settled('chichester', JULY), l = settled('langstone', JULY);
    const want = sealsOn('chichester', 'harbour', 6, JULY.day, 1) + sealsOn('chichester', 'grey', 6, JULY.day, 1);
    expect(c.all.length).toBe(want);
    expect(l.all.length).toBe(sealsOn('langstone', 'harbour', 6, JULY.day, 1) + sealsOn('langstone', 'grey', 6, JULY.day, 1));
    expect(c.all.some((s) => s.kind === 'grey')).toBe(true);
    expect(c.all.filter((s) => s.pup).length).toBeGreaterThan(3);
    for (const s of c.all) if (s.mother) expect(Math.hypot(s.x - s.mother.x, s.z - s.mother.z)).toBeLessThan(2);
  });
  it.each([-1.8, -1.1, -0.7, -0.3])('lays them on dry mud near the water at %f m', (level) => {
    tide(level);
    for (const site of ['chichester', 'langstone'] as const) {
      const g = settled(site, JULY), on = g.all.filter((s) => s.ashore);
      expect(on.length, site).toBeGreaterThan(g.all.length * 0.6);
      for (const s of on) {
        expect(world.groundHeight(s.x, s.z), 'dry').toBeGreaterThan(level);
        expect(world.isWater(s.x, s.z)).toBe(false);
        expect([GROUND.mud, GROUND.saltmarsh, GROUND.sand, GROUND.sea] as number[]).toContain(world.groundType(s.x, s.z));
        expect(s.at - dryFrom(s.line, level), 'metres from the water').toBeLessThan(12);
        expect(Math.hypot(s.x - PLACES[site].x, s.z - PLACES[site].z)).toBeLessThan(150);
      }
      const apart = on.filter((s) => !s.pup).flatMap((s, i, all) => all.slice(i + 1).map((o) => Math.hypot(o.x - s.x, o.z - s.z)));
      expect(Math.min(...apart)).toBeGreaterThan(0.9);
    }
  });
  it('leaves the mud empty at high water, with a few heads in deep water', () => {
    tide(1.9);
    const g = settled('chichester', { ...JULY, hours: 6 });
    expect(g.all.filter((s) => s.ashore)).toHaveLength(0);
    let heads = 0;
    for (let t = 0; t < 120; t += 0.1) {
      g.update(0.1, NOBODY, { ...JULY, hours: 6 });
      for (const s of g.all) if (s.mode === 'swim') {
        heads = Math.max(heads, g.all.filter((o) => o.mode === 'swim').length);
        expect(1.9 - world.groundHeight(s.x, s.z)).toBeGreaterThan(0.7);
      }
    }
    expect(heads).toBeGreaterThan(1);
    expect(heads).toBeLessThan(g.all.length);
  });
  it('follows the edge of the water when the tide falls and rises', () => {
    tide(-0.6);
    const g = settled('langstone', { ...JULY, hours: -1.4 }), before = g.all.filter((s) => s.ashore).map((s) => [s, s.at] as const);
    for (let t = 0; t < 900; t += 0.1) {
      tide(-0.6 - 0.6 * Math.min(1, t / 800));
      g.update(0.1, NOBODY, { ...JULY, hours: 0 });
    }
    expect(before.some(([s, at]) => s.at < at - 2)).toBe(true);
    for (let t = 0; t < 900; t += 0.1) {
      tide(-1.2 + 0.8 * Math.min(1, t / 800));
      g.update(0.1, NOBODY, { ...JULY, hours: 1 });
      for (const s of g.all) if (s.mode === 'mud') expect(world.groundHeight(s.x, s.z)).toBeGreaterThan(world.seaLevel - 0.15);
    }
  });
  it('lifts heads for a low gull, goes for one that is too near, and comes back later', () => {
    tide(-1.1);
    const g = settled('chichester', JULY), on = g.all.filter((s) => s.ashore && !s.pup), s = on[0]!;
    const run = (gull: Gull, seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 30) g.update(1 / 30, gull, JULY);
    };
    run({ x: s.x, y: s.y + 60, z: s.z, speed: 12, sits: false }, 4);
    expect(g.all.filter((o) => o.ashore).length, 'high above').toBe(on.length + g.all.filter((o) => o.pup).length);
    run({ x: s.x, y: s.y + 14, z: s.z, speed: 12, sits: false }, 3);
    expect(s.look, 'looks').toBeGreaterThan(0.8);
    expect(s.mode).toBe('mud');
    run({ x: s.x + 1, y: s.y + 2, z: s.z, speed: 12, sits: false }, 0.5);
    expect(s).toMatchObject({ mode: 'crawl', panic: true });
    run({ ...NOBODY }, 45);
    expect(s.ashore).toBe(false);
    expect(world.seaLevel - world.groundHeight(s.x, s.z), 'in the water').toBeGreaterThan(0.4);
    const gone = g.all.filter((o) => !o.ashore).length;
    expect(gone, 'the neighbours follow').toBeGreaterThan(1);
    expect(gone, 'but not all of them').toBeLessThan(g.all.length);
    run({ ...NOBODY }, 420);
    expect(s.ashore).toBe(true);
  });
  it('lets a gull stand quietly between them', () => {
    tide(-1.1);
    const g = settled('chichester', JULY), s = g.all.find((o) => o.ashore)!;
    for (let t = 0; t < 20; t += 1 / 30) g.update(1 / 30, { x: s.x + 5, y: s.y, z: s.z, speed: 0, sits: true }, JULY);
    expect(s.mode).toBe('mud');
  });

  const visit = (kind: 'porpoise' | 'dolphin', waters: Visit['waters'], seed: number): Visit => ({ kind, waters, from: 0, to: 30 * 60_000, number: kind === 'porpoise' ? 2 : 5, seed });
  it.each(['langstone', 'chichester', 'bay'] as const)('keeps porpoises and dolphins in deep water (%s)', (waters) => {
    tide(-1.3);
    for (const kind of ['porpoise', 'dolphin'] as const) for (const seed of [1, 2, 3]) {
      const w = new Whales(sea, 1), pod = w.come(visit(kind, waters, seed));
      let up = 0, leaps = 0, highest = -9;
      for (let t = 0; t < 1500; t += 0.1) {
        pod.update(0.1, true, null);
        for (const o of pod.whales) if (o.up) {
          up += 0.1 / pod.whales.length;
          leaps += Number(o.leaps) * 0.1;
          highest = Math.max(highest, o.y - world.seaLevel);
          expect(world.seaLevel - world.groundHeight(o.x, o.z), `${kind} ${waters} ${seed} at ${t}`).toBeGreaterThan(1.6);
          expect(world.boundaryDistance(o.x, o.z)).toBeGreaterThan(60);
        }
      }
      // A short look and a long dive.
      expect(up / 1500).toBeGreaterThan(0.03);
      expect(up / 1500).toBeLessThan(0.35);
      if (kind === 'porpoise') {
        expect(leaps).toBe(0);
        expect(highest, 'only the back').toBeLessThan(0);
      } else expect(highest).toBeLessThan(1.9);
    }
    expect(HABIT.porpoise.length).toBeLessThan(HABIT.dolphin.length);
  });
  it('sends them away when the wind comes up', () => {
    tide(0);
    const w = new Whales(sea, 5), start = Date.UTC(2026, 3, 1);
    let ms = start;
    while (visits(ms, 5).length !== 1) ms += HOUR;
    const [v] = visits(ms, 5);
    w.update(0.1, v!.from + 300_000, true);
    expect(w.pods.length).toBe(1);
    for (let t = 0; t < 10; t += 0.1) w.update(0.1, v!.from + 300_000 + t * 1000, false);
    expect(w.pods.length).toBe(0);
  });

  const watcher = (x: number, z: number, more = {}) => ({ x, y: world.groundHeight(x, z) + 30, z, vx: 0, vy: 0, vz: 0, speed: 8, above: 30, sits: false, ...more });
  const season = (month: number, more = {}) => ({ daylight: 1, hours: 12, month, windX: 3, windZ: -3, tide: world.seaLevel, rain: 0, ...more });
  const fill = (x: number, z: number, month: number, more = {}): Waders => {
    const w = new Waders(beach, 1);
    for (let t = 0; t < 90; t += 0.1) w.update(0.1, watcher(x, z), season(month, more), 1);
    return w;
  };
  it('has geese in winter and terns in summer, all on the right ground', () => {
    tide(-0.8);
    const winter = fill(6300, -1500, 0), summer = fill(6300, -1500, 5);
    expect(winter.groups.some((g) => g.kind === 'goose')).toBe(true);
    expect(winter.groups.some((g) => g.kind === 'oystercatcher')).toBe(true);
    expect(winter.groups.some((g) => g.kind === 'curlew')).toBe(true);
    expect(winter.terns).toHaveLength(0);
    expect(summer.groups.some((g) => g.kind === 'goose')).toBe(false);
    expect(summer.terns.length).toBeGreaterThan(2);
    for (const w of [winter, summer]) for (const g of w.groups) for (const b of g.birds) if (!b.air) {
      expect(world.isWater(b.x, b.z)).toBe(false);
      expect(b.y).toBeCloseTo(world.groundHeight(b.x, b.z), 2);
    }
    expect(present('goose', 9)).toBe(true);
    expect(present('goose', 5)).toBe(false);
    expect(present('tern', 1)).toBe(false);
  });
  it('has none of them at night or on the side of Portsmouth', () => {
    tide(-0.8);
    expect(fill(6300, -1500, 0, { daylight: 0 }).groups).toHaveLength(0);
    expect(fill(4300, -1500, 0).groups).toHaveLength(0);
  });
  it('moves the birds up when the tide comes, and away from a gull that dives at them', () => {
    tide(-0.8);
    const w = fill(6300, -1500, 0);
    let flew = 0;
    for (let t = 0; t < 400; t += 0.1) {
      tide(-0.8 + Math.min(1.1, t / 300));
      w.update(0.1, watcher(6300, -1500), season(0), 1);
      for (const g of w.groups) {
        flew += Number(g.birds.some((b) => b.air));
        if (g.calm < -1) for (const b of g.birds) if (!b.air) expect(world.seaLevel - world.groundHeight(b.x, b.z)).toBeLessThan(0.05);
      }
    }
    expect(flew).toBeGreaterThan(0);
    tide(-0.8);
    const calmOne = fill(6300, -1500, 0), g = calmOne.groups.find((o) => o.kind === 'curlew')!, b = g.birds[0]!;
    g.calm = 0;
    calmOne.update(0.1, watcher(b.x + HABITS.curlew.shy * 0.5, b.z, { y: b.y + 3 }), season(0), 1);
    expect(g.birds.every((o) => o.air)).toBe(true);
  });
  it('lets a tern plunge', () => {
    tide(0.5);
    const w = new Waders(beach, 1);
    let splashes = 0;
    w.onSplash = (x, z) => {
      splashes++;
      expect(world.isWater(x, z)).toBe(true);
    };
    for (let t = 0; t < 240; t += 1 / 30) w.update(1 / 30, watcher(6900, 1400), season(6), 1);
    expect(splashes).toBeGreaterThan(4);
  });

  describe('windsurfers', () => {
    const clock = (hours: number, day = 20640) => ({ day, month: 6, weekday: 6, hours });
    const relative = (s: Surfer, wind: { x: number; z: number }) => Math.abs(Math.atan2(Math.sin(intoWind(wind) - s.yaw), Math.cos(intoWind(wind) - s.yaw)));
    it('sails faster across the wind than before it, and not at all into it', () => {
      expect(pace(8, 0.3)).toBe(0);
      expect(pace(8, 1.7)).toBeGreaterThan(pace(8, 1));
      expect(pace(8, 1.7)).toBeGreaterThan(pace(8, Math.PI));
      expect(pace(4, 1.7)).toBeLessThan(3.5);
      expect(pace(9, 1.7)).toBeGreaterThan(8);
      expect(pace(13, 1.7)).toBeLessThan(10.5);
    });
    it.each([[235, 7.5], [200, 5], [180, 10], [150, 8], [110, 6], [265, 12], [225, 3.6]])('goes to and fro in the wind from %d at %f m/s', (deg, v) => {
      tide(-1);
      const b = new Boards(sea, 1), env = good(deg, v), [s] = b.sailNow(1, env);
      let gybes = 0, nearest = 9, left = Infinity, right = -Infinity, falls = 0, was = s!.phase;
      b.onGybe = () => gybes++;
      for (let t = 0; t < 1500; t += 0.05) {
        b.update(0.05, env, clock(12), 0);
        if (s!.phase !== was && s!.phase === 'fall') falls++;
        was = s!.phase;
        if (s!.speed > 1) nearest = Math.min(nearest, relative(s!, env.wind));
        left = Math.min(left, s!.x);
        right = Math.max(right, s!.x);
        expect(world.isWater(s!.x, s!.z), `on land at ${s!.x}, ${s!.z} (${t} s)`).toBe(true);
        expect(world.seaLevel - world.groundHeight(s!.x, s!.z), `depth at ${t}`).toBeGreaterThan(0.9);
        expect(world.boundaryDistance(s!.x, s!.z)).toBeGreaterThan(150);
        // The sail stands on the side away from the wind, and the sailor on the other one.
        if (s!.phase === 'sail' && s!.t > 4) {
          expect(Math.sign(Math.sin(intoWind(env.wind) - s!.yaw))).toBe(s!.side);
          expect(Math.sign(s!.boom)).toBe(s!.side);
        }
      }
      expect(gybes, 'gybes').toBeGreaterThan(2);
      expect(nearest, 'never into the wind').toBeGreaterThan(CLOSEST);
      expect(right - left + Math.abs(s!.z)).toBeGreaterThan(150);
      expect(falls).toBeLessThan(gybes + 8);
    });
    it('falls sometimes and gets up again', () => {
      tide(0);
      const b = new Boards(sea, 1), env = good(), [s] = b.sailNow(1, env), seen = new Set<string>();
      for (let t = 0; t < 3600; t += 0.05) {
        b.update(0.05, env, clock(12), 0);
        seen.add(s!.phase);
      }
      expect([...seen].sort()).toEqual(['fall', 'float', 'gybe', 'lift', 'sail', 'start'].sort());
    });
    /** The first day with somebody in the morning. */
    const day = days(60).find((d) => outings(20640 + d, 6, 6, 1).some((o) => o.from < 12))! + 20640;
    const plan = outings(day, 6, 6, 1)[0]!;
    it('starts from the beach at its hour, and comes home when the weather turns', () => {
      tide(0.3);
      const b = new Boards(sea, 1), env = good();
      b.update(0.05, env, clock(plan.from - 0.1, day), 0);
      expect(b.all).toHaveLength(0);
      b.update(1.1, env, clock(plan.from + 0.01, day), 0);
      const [s] = b.all;
      expect(s!.phase).toBe('ready');
      const start = { x: s!.x, z: s!.z };
      expect(0.3 - world.groundHeight(s!.x, s!.z)).toBeGreaterThan(0.7);
      expect(0.3 - world.groundHeight(s!.x, s!.z)).toBeLessThan(1.5);
      for (let t = 0; t < 240; t += 0.05) b.update(0.05, env, clock(plan.from + 0.02, day), 0);
      expect(Math.hypot(s!.x - start.x, s!.z - start.z)).toBeGreaterThan(60);
      const storm = { ...good(230, 8), weather: 'thunder' } as ReturnType<typeof good>;
      let t = 0;
      for (; t < 900 && b.all.includes(s!); t += 0.05) b.update(0.05, storm, clock(plan.from + 0.1, day), 0);
      expect(b.all.includes(s!), 'home').toBe(false);
      expect(Math.hypot(s!.x - start.x, s!.z - start.z)).toBeLessThan(75);
    });
    it('comes home from every place and in every wind', () => {
      tide(-0.5);
      for (const deg of [100, 180, 235, 275, 330, 20]) for (const x of [AREA.x0 + 100, AREA.x1 - 150]) {
        const b = new Boards(sea, 1), env = good(), [s] = b.sailNow(1, env, x, 1800);
        s!.leaving = true;
        const wind = good(deg, 7);
        let t = 0;
        for (; t < 1800 && b.all.includes(s!); t += 0.05) b.update(0.05, wind, clock(12), 0);
        expect(b.all.includes(s!), `wind from ${deg}, start at ${x}`).toBe(false);
      }
    });
    it('is out on the water for somebody who comes later, and never at night or in a storm', () => {
      const at = (env: ReturnType<typeof good>, hours: number) => {
        const b = new Boards(sea, 1);
        b.update(0.05, env, clock(hours, day), 0);
        return b.all.map((s) => s.phase);
      };
      const noon = (plan.from + plan.to) / 2;
      expect(at(good(), noon)).toContain('sail');
      expect(at({ ...good(), daylight: 0, sunElevation: -10 }, noon)).toEqual([]);
      expect(at(good(230, 17), noon)).toEqual([]);
      expect(at(good(), 22)).toEqual([]);
    });
  });
});
