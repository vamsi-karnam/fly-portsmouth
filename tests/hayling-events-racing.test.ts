/** The races in Chichester Harbour on the ground of the map: deep water at the lowest tide, distance, marks, and wind. */
import { beforeAll, describe, expect, it } from 'vitest';
import { LAUNCH, PACKED, type Racing } from '../src/festive/island';
import { BOATS, CLOSE, Fleet, LENGTH, pace, turn, type Boat, type Wind } from '../src/festive/racing/fleet';
import { COMMITTEE, Course, PEN, WIDE } from '../src/festive/racing/course';
import { BUOYS, Water } from '../src/festive/racing/water';
import { atOnce } from '../src/life/draw/batch';
import type { CityQuery } from '../src/world/query';
import { hasHayling, haylingWorld } from './shore-world';

/** The lowest and the highest water that the tables of Chichester Harbour have, about, metres above datum. */
const LOW = -2.4, HIGH = 2.3;
const degrees = (d: number): number => (d * Math.PI) / 180;
const day = (starts: readonly number[], t = -LAUNCH): Racing => ({ kind: 'week', day: 20260810, t, starts });

describe.runIf(hasHayling)('the races of Hayling Island', () => {
  let world: CityQuery, water: Water;
  beforeAll(() => {
    world = haylingWorld();
    water = atOnce(Water.survey(world));
  });

  /** Sails from one time to another, and looks at the boats after each step of "every" seconds. */
  function sail(fleet: Fleet, wind: Wind, now: Racing, to: number, look?: (t: number) => void, every = 0.5): void {
    for (; now.t <= to; now.t += every) {
      fleet.sail({ ...now }, wind, 0);
      look?.(now.t);
    }
  }

  it('has room for the whole course in every wind', () => {
    for (let d = 0; d < 360; d += 10) for (const force of [3, 12]) {
      const c = new Course(degrees(d), force);
      for (const m of c.marks) expect(water.room(m.x, m.z), `${d}`).toBeGreaterThan(40);
      for (const u of [c.windward.u + 15, 150, 0, -150, PEN[1]]) for (const v of [-WIDE, 0, WIDE]) expect(water.room(c.x(u, v), c.z(u, v)), `${d}: ${u} ${v}`).toBeGreaterThan(10);
      // Nothing of the course lies on a buoy.
      for (const m of c.marks) for (const [x, z] of BUOYS) expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(8);
    }
    expect(world.groundHeight(COMMITTEE.x, COMMITTEE.z)).toBeLessThan(LOW - 1);
  });

  it.each([[235, 5, 70], [20, 3.5, 24], [100, 9, 30]] as const)('sails a day at low water in a wind from %i degrees, %f m/s, with %i boats', (from, force, count) => {
    world.seaLevel = LOW;
    const wind = { from: degrees(from), force }, fleet = new Fleet(water, count, wind), { boats } = fleet;
    fleet.sea = LOW;
    const stuck = new Float32Array(count), was = boats.map(() => ({ u: 0, v: 0, mode: 'ashore' as Boat['mode'] })), trips = boats.map(() => '');
    // The worst case of each mode and its place, because a check of each boat in each half second takes too long.
    const worst = new Map<string, [number, string]>();
    const most = (what: string, value: number, where: string) => { if (!(value <= (worst.get(what)?.[0] ?? -Infinity))) worst.set(what, [value, where]); };
    let nearest = Infinity, gone = 0;
    sail(fleet, wind, day([0]), PACKED, (t) => {
      const c = fleet.course;
      for (const b of boats) {
        const old = was[b.id]!;
        if (b.mode !== 'ashore') {
          const depth = LOW - world.groundHeight(b.x, b.z);
          most('ground over the limit', (b.shore ? 0.25 : 1) - depth, `${b.mode} ${b.id} at ${t}`);
          // Head to wind: only for the seconds of a tack, and a slow boat needs more of them.
          stuck[b.id] = !b.shore && Math.abs(turn(b.yaw - fleet.wind.from)) < CLOSE - 0.1 ? stuck[b.id]! + 0.5 : 0;
          most('head to wind over the limit', stuck[b.id]! - (b.mode === 'race' ? 6 : 9), `${b.mode} ${b.id} at ${t}`);
        }
        const u = c.u(b.x, b.z), v = c.v(b.x, b.z);
        if (b.mode === 'line') most('over the line before the gun', u, `${b.id} at ${t}`);
        if (b.mode === 'race' && old.mode === 'race') {
          // Which side of each mark the boat crosses, whatever it thinks itself: "W" and "L" are the way with the mark on the left, small letters the other way.
          const { windward: w, leeward: l } = c;
          if (old.v >= w.v && v < w.v && u > w.u) trips[b.id] += 'W';
          if (old.v < w.v && v >= w.v && u > w.u) trips[b.id] += 'w';
          // Before the first mark they start from below the other one, and that is no rounding.
          if (trips[b.id] && old.v <= l.v && v > l.v && u < l.u) trips[b.id] += 'L';
          if (trips[b.id] && old.v > l.v && v <= l.v && u < l.u) trips[b.id] += 'l';
        }
        if (old.mode === 'race' && b.mode !== 'race') {
          gone++;
          expect(c.v(b.x, b.z), 'the finish line').toBeGreaterThan(0);
        }
        Object.assign(old, { u, v, mode: b.mode });
      }
      if (t % 2 === 0) for (const a of boats) for (const b of boats) if (a.id < b.id && a.mode !== 'ashore' && b.mode !== 'ashore') nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.z - b.z));
    });
    expect([...worst.keys()].sort()).toEqual(['ground over the limit', 'head to wind over the limit', 'over the line before the gun']);
    for (const [what, [value, where]] of worst) expect(value, `${what}: ${where}`).toBeLessThan(0);
    // Two boats of this length cannot touch at this distance.
    expect(nearest).toBeGreaterThan(LENGTH);
    expect(gone).toBe(count);
    // Up, down and up again. Somebody whom the others push may swing back over the line of a mark and round it again, so each pair of letters for that goes out first.
    const rounds = trips.map((t) => t.replace(/wW|Ww|lL|Ll/g, ''));
    expect(rounds, JSON.stringify(trips)).toEqual(rounds.map(() => 'WLW'));
    expect(boats.every((b) => b.mode === 'ashore')).toBe(true);
  }, 120_000);

  it('starts nobody before the gun, and the first boat is over the line in some seconds', () => {
    const wind = { from: degrees(235), force: 5 }, fleet = new Fleet(water, 60, wind), over = new Map<number, number>();
    sail(fleet, wind, day([0], -150), 200, (t) => {
      for (const b of fleet.boats) if (b.mode === 'race' && fleet.course.u(b.x, b.z) > 0 && !over.has(b.id)) over.set(b.id, t - b.fleet * fleet.between);
    });
    expect(over.size).toBeGreaterThan(40);
    expect(Math.min(...over.values())).toBeGreaterThan(0);
    expect(Math.min(...over.values())).toBeLessThan(8);
    expect([...over.values()].filter((t) => t < 30).length / over.size).toBeGreaterThan(0.9);
  });

  it('is at the same place after a jump of the clock as the day before it, and needs little time for it', () => {
    const wind = { from: degrees(200), force: 6 }, a = new Fleet(water, 40, wind), b = new Fleet(water, 40, wind);
    a.sail(day([0, 2400], 700), wind, 0);
    b.sail(day([0, 2400], 2900), wind, 0);
    b.sail(day([0, 2400], 700), wind, 0);
    a.boats.forEach((boat, i) => expect([b.boats[i]!.x, b.boats[i]!.z]).toEqual([boat.x, boat.z]));
    // In small pieces it hides until it is there.
    const c = new Fleet(water, 40, wind), now = day([0, 2400], 700);
    c.sail(now, wind, 0.01);
    expect(c.late).toBe(true);
    for (let i = 0; i < 1e5 && c.late; i++) c.sail(now, wind, 0.5);
    expect(c.late).toBe(false);
    a.boats.forEach((boat, i) => expect([c.boats[i]!.x, c.boats[i]!.z]).toEqual([boat.x, boat.z]));
  }, 60_000);

  it('goes home when the weather turns, and no boat comes out in bad weather', () => {
    const wind = { from: degrees(235), force: 6 }, fleet = new Fleet(water, 30, wind), now = day([0, 2400], 300);
    fleet.sail({ ...now }, wind, 0);
    expect(fleet.boats.some((b) => b.mode === 'race')).toBe(true);
    fleet.fair = false;
    sail(fleet, wind, now, 1800);
    expect(fleet.boats.every((b) => b.mode === 'ashore')).toBe(true);
    const wet = new Fleet(water, 30, wind);
    wet.fair = false;
    sail(wet, wind, day([0]), 0);
    expect(wet.boats.every((b) => b.mode === 'ashore')).toBe(true);
  }, 60_000);

  it('goes on when the wind turns in the middle of a race', () => {
    const wind = { from: degrees(235), force: 6 }, fleet = new Fleet(water, 30, wind), now = day([0], -150);
    sail(fleet, wind, now, 300);
    wind.from = degrees(290);
    let room = Infinity;
    sail(fleet, wind, now, 2000, () => {
      for (const b of fleet.boats) if (b.mode !== 'ashore' && !b.shore) room = Math.min(room, water.room(b.x, b.z));
    });
    expect(room).toBeGreaterThan(8);
    expect(fleet.boats.every((b) => b.mode === 'home' || b.mode === 'ashore')).toBe(true);
  }, 60_000);

  it('finds the edge of the beach at every tide', () => {
    for (const sea of [LOW, 0, HIGH]) {
      const places = water.landings(sea);
      expect(places.length).toBeGreaterThan(10);
      for (const p of places) {
        expect(sea - world.groundHeight(p.x, p.z)).toBeGreaterThan(0.3);
        expect(sea - world.groundHeight(p.x, p.z)).toBeLessThan(2.5);
      }
    }
  });

  it('is slow into the wind, quick across it, and quicker in more wind', () => {
    expect(pace(0, 6)).toBeLessThan(pace(CLOSE, 6) / 5);
    expect(pace(1.8, 6)).toBeGreaterThan(pace(CLOSE, 6));
    expect(pace(1.8, 6)).toBeGreaterThan(pace(Math.PI, 6));
    expect(pace(1.8, 9)).toBeGreaterThan(pace(1.8, 4));
    expect(BOATS.week.high).toBe(270);
    expect(BOATS.club.high).toBeLessThan(20);
  });
});
