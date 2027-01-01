/** Two towns beside each other: Portsmouth and Hayling Island share a few roads, but no vehicle and no person is there twice. */
import { beforeAll, describe, expect, it } from 'vitest';
import { livesInHayling } from '../src/core/areas';
import { isBankHoliday } from '../src/core/holidays';
import type { Conditions } from '../src/life/sim/demand';
import { KITCHENS, mealAt, mealHours, MEALS, mealOf, serves, SHUT } from '../src/life/sim/kitchens';
import type { Link } from '../src/life/sim/network';
import { onShore, type Part } from '../src/life/sim/part';
import { Parking } from '../src/life/sim/parking';
import { busRate, HAYLING_ROUTES, ROUTES } from '../src/life/sim/routes';
import { HAYLING, season, SHIPS, week } from '../src/life/sim/timetable';
import type { Vehicle } from '../src/life/sim/traffic';
import { hasCity, streets, town, type Streets } from './town';

const at = (hours: number, weekday = 3): Conditions => ({ hours, weekday, rain: 0, temperature: 18, cloud: 0.3, wind: 3, daylight: hours > 6 && hours < 19 ? 1 : 0 });
const inCity = (x: number, z: number): boolean => !livesInHayling(x, z);
const ISLAND: Part = { first: 50_000_000, owns: livesInHayling, beyond: inCity, routes: HAYLING_ROUTES, seaside: onShore };
const CITY: Part = { first: 0, owns: inCity, beyond: livesInHayling, routes: ROUTES };
const nobody = { sees: () => false };

describe('public holidays', () => {
  it('knows the bank holidays of England with their substitute days', () => {
    // https://www.gov.uk/bank-holidays
    const days = (y: number) => Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(y, 0, 1 + i))).filter((d) => d.getUTCFullYear() === y && isBankHoliday(d)).map((d) => d.toISOString().slice(5, 10));
    expect(days(2026)).toEqual(['01-01', '04-03', '04-06', '05-04', '05-25', '08-31', '12-25', '12-26', '12-28']);
    expect(days(2027)).toEqual(['01-01', '03-26', '03-29', '05-03', '05-31', '08-30', '12-25', '12-26', '12-27', '12-28']);
    expect(days(2022).filter((d) => d < '05' || d > '09')).toEqual(['01-01', '01-03', '04-15', '04-18', '12-25', '12-26', '12-27']);
  });

  it('gives the Hayling ferry its Sunday times then, and no other boat a change', () => {
    const DAY = 86400, of = (which: number, day: number) => week(HAYLING, which).filter((d) => Math.floor(d.at / DAY) === day).map((d) => `${d.side} ${d.at - day * DAY}`);
    const monday = season(HAYLING, 830, false, true);
    expect(of(monday, 0)).toEqual(of(0, 6));
    expect(of(monday, 0)).not.toEqual(of(0, 0));
    expect(season(HAYLING, 1225, false, true)).toBe(-1);
    expect(season(SHIPS, 830, false, true)).toBe(0);
  });
});

it('the sea front lies further north on the island', () => {
  expect(onShore(8578, 1184)).toBe(true);
  expect(onShore(9771, 778)).toBe(false);
  // The same line in Portsmouth as before.
  expect(onShore(1700, 1451)).toBe(true);
  expect(onShore(1700, 1449)).toBe(false);
});

describe('the kitchens of the pubs', () => {
  const at = (place: string) => KITCHENS.find((k) => k.place.includes(place))!;

  it('serve at the published hours of the day', () => {
    // By the ferry: food from noon to 21:00, on Friday and Saturday to 22:00, on Sunday to 19:00.
    expect([11.9, 12, 20.9, 21, 21.5].map((h) => serves(at('ferry'), h, 3))).toEqual([false, true, true, false, false]);
    expect([5, 6].map((day) => serves(at('ferry'), 21.5, day))).toEqual([true, true]);
    expect([18.9, 19].map((h) => serves(at('ferry'), h, 0))).toEqual([true, false]);
    // A break in the afternoon.
    expect([14, 16, 19].map((h) => mealAt(at('Stoke'), h, 2))).toEqual(['lunch', null, 'dinner']);
    // The afternoon is nobody's dinner, also where the kitchen stays open.
    expect(serves(at('Manor Road'), 16, 2)).toBe(true);
    expect(mealAt(at('Manor Road'), 16, 2)).toBeNull();
  });

  it('have each of the three meals on each day of the week', () => {
    for (let day = 0; day < 7; day++) for (const meal of MEALS) {
      const hours = mealHours(meal, day)!;
      expect(hours, `${meal} on day ${day}`).not.toBeNull();
      expect(hours.to - hours.from).toBeGreaterThan(1);
      expect([mealOf(hours.from), mealOf(hours.to - 0.01)]).toEqual([meal, meal]);
    }
    expect(mealHours('breakfast', 3)).toEqual({ from: 9, to: 11.5 });
    expect(mealHours('dinner', 0)).toEqual({ from: 17, to: 21 });
  });
});

describe.skipIf(!hasCity)('Hayling Island', () => {
  let island: Streets, city: Streets;
  beforeAll(() => {
    island = streets([['Ferry Point', 5900, -40], ['West Town', 8257, 932], ['Mengham', 9771, 778], ['Eastoke', 10698, 1521], ['Stoke', 9500, -1600], ['the beach', 8578, 1230], ...KITCHENS.map((k) => [k.place, k.x, k.z] as const)], undefined, 'hayling', undefined, ISLAND);
    city = streets([['Farlington', 5950, -5900]], undefined, '', undefined, CITY);
    town(island, 1, ISLAND);
    town(city, 1, CITY);
  }, 60000);

  it('both bus rounds are closed, and go over the bridge, along the front and through Mengham', () => {
    const { net } = island, faults: string[] = [];
    for (const r of HAYLING_ROUTES) {
      let length = 0;
      r.round.forEach((id, i) => {
        const link = net.links[id]!, next = r.round[(i + 1) % r.round.length]!;
        length += link.length;
        net.build(net.junctions[link.junctionOut]!);
        if (!Array.from({ length: link.lanes }, (_, k) => net.lane(link, k)).some((l) => l.next.some((c) => c.to!.link!.id === next))) faults.push(`${r.number}: ${id} to ${next}`);
      });
      // The published round from Havant takes some 50 minutes.
      expect(length, `${r.number}`).toBeGreaterThan(19_000);
      expect(length, `${r.number}`).toBeLessThan(29_000);
      for (const [name, x, z] of [['bridge', 9093, -4400], ['West Town', 8257, 394], ['sea front', 9247, 1256], ['Mengham', 9209, 842], ['Eastoke', 10698, 1480]] as const) {
        expect(Math.min(...Array.from(r.xs, (_, i) => Math.hypot(r.xs[i]! - x, r.zs[i]! - z))), `${r.number} ${name}`).toBeLessThan(260);
      }
    }
    expect(faults).toEqual([]);
  });

  it('has fewer buses on a Sunday, as the timetable says', () => {
    for (const r of HAYLING_ROUTES) {
      expect(busRate(r, 12, 3)).toBeCloseTo(1 / 30);
      expect(busRate(r, 12, 0)).toBeCloseTo(1 / 60);
    }
    expect(busRate(ROUTES[0]!, 12, 0)).toBe(busRate(ROUTES[0]!, 12, 3));
  });

  it('has traffic and people of its own on its streets, and nobody of it stands at Eastney', () => {
    for (const [name, x, z, least] of [['West Town', 8257, 932, 8], ['Mengham', 9500, 800, 8], ['Ferry Point', 5900, -40, 1], ['Eastney', 5440, 60, 0]] as const) {
      const { traffic, people } = town(island, 3, ISLAND), c = at(12), viewer = { x, z, ...nobody };
      let cars = 0, walkers = 0;
      for (let i = 0; i < 30 * 40; i++) {
        traffic.populate(viewer, 300, 50, c, 1 / 30);
        people.populate(viewer, 200, 60, c, 1 / 30);
        traffic.step(1 / 30);
        people.step(1 / 30);
        if (i % 300 === 299) {
          cars = Math.max(cars, traffic.vehicles.length);
          walkers = Math.max(walkers, people.people.length);
        }
      }
      for (const p of people.people) expect(livesInHayling(p.x, p.z), `${name}: somebody at ${p.x}, ${p.z}`).toBe(true);
      for (const v of traffic.vehicles) expect(v.id).toBeGreaterThan(50_000_000);
      if (least) {
        expect(cars, name).toBeGreaterThanOrEqual(least);
        expect(walkers, name).toBeGreaterThanOrEqual(least);
      }
    }
  });

  /** Everybody at a place after a few seconds. */
  const crowd = (x: number, z: number, c: Conditions, seconds = 5) => {
    const { people, spots } = town(island, 5, ISLAND), viewer = { x, z, ...nobody };
    for (let i = 0; i < 30 * seconds; i++) {
      people.populate(viewer, 165, 110, c, 1 / 30, i < 60 ? 6 : 0);
      people.step(1 / 30);
    }
    return { people: people.people, spots: [...spots.open.values()] };
  };

  it('guests eat chips outside a pub at each meal, and only while the kitchen serves', () => {
    for (const hours of [10, 13, 19]) {
      const plates = KITCHENS.filter((k) => serves(k, hours, 3)).map((k) => crowd(k.x, k.z, at(hours)).people.filter((p) => p.spot?.kitchen === k && p.food?.includes('chips')).length);
      expect(plates.reduce((a, b) => a + b, 0), `chips at ${hours}:00`).toBeGreaterThan(1);
    }
    for (const k of KITCHENS) {
      const open = crowd(k.x, k.z, at(19, 2)), spot = open.spots.find((s) => s.kitchen === k);
      expect(spot, k.place).toBeDefined();
      expect(spot!.want, k.place).toBeGreaterThanOrEqual(mealAt(k, 19, 2) ? 3 : 0);
      // In the night nobody sits there, and in the rain nobody eats there.
      expect(crowd(k.x, k.z, at(3)).people.some((p) => p.spot?.kitchen)).toBe(false);
      expect(crowd(k.x, k.z, { ...at(13), rain: 3 }).people.filter((p) => p.spot?.kitchen && p.food).length).toBeLessThan(3);
    }
  });

  it('no table of a pub stands on a street', () => {
    for (const k of KITCHENS) {
      const spot = crowd(k.x, k.z, at(13), 0.2).spots.find((s) => s.kitchen === k)!;
      for (const t of spot.things) {
        const way = island.ways.nearest(t.x, t.z, 12);
        if (way) expect(way.distance, `${k.place}: ${t.kind}`).toBeGreaterThan(island.roads.width[way.edge]! / 2 + (island.ways.isFoot(way.edge) ? 0.3 : 2));
      }
    }
  });

  it('nobody waits outside the pub that is shut', () => {
    for (const [x, z] of SHUT) expect(crowd(x, z, at(19)).people.some((p) => p.spot?.kind === 'pub')).toBe(false);
  });

  it('a warm Saturday brings people to the beach, a cold one does not', () => {
    const on = (temperature: number) => crowd(8578, 1330, { ...at(14, 6), temperature }, 8).people.filter((p) => p.spot?.kind === 'beach').length;
    expect(on(23)).toBeGreaterThan(12);
    expect(on(8)).toBe(0);
  });

  it('no dog walks along the main beach from May to September', () => {
    const dogs = (month: number) => {
      const { people } = town(island, 11, ISLAND), c = { ...at(12, 6), temperature: 14, month }, viewer = { x: 7890, z: 1130, ...nobody };
      let n = 0;
      for (let i = 0; i < 30 * 90; i++) {
        // New people come all the time, so many have the chance to bring a dog.
        if (i % 450 === 0) people.clear();
        people.populate(viewer, 200, 90, c, 1 / 30, i % 450 < 60 ? 6 : 0);
        people.step(1 / 30);
        if (i % 90 === 0) for (const p of people.people) if (p.dog && p.x > 7600 && p.x < 8150 && p.z > 1115 && !p.spot) n++;
      }
      return n;
    };
    expect(dogs(3)).toBeGreaterThan(0);
    for (const month of [4, 8]) expect(dogs(month), `month ${month}`).toBe(0);
    expect(dogs(9)).toBeGreaterThan(0);
  });

  it('parked cars of both towns never share a place', () => {
    const height = { height: () => 2, road: () => 2 }, all: { x: number; z: number; part: number }[] = [];
    for (const [k, [s, part]] of ([[city, CITY], [island, ISLAND]] as const).entries()) {
      const parking = new Parking(s.net, height, part);
      for (const _ of parking.prepare(s.ground));
      for (const row of parking.near(5950, -4500, 2600, [])) for (const c of row.of.fill(row, 1, 1)) all.push({ x: c.x, z: c.z, part: k });
      for (const row of parking.near(5735, 0, 500, [])) for (const c of row.of.fill(row, 1, 1)) all.push({ x: c.x, z: c.z, part: k });
    }
    expect(all.filter((c) => c.part === 0).length).toBeGreaterThan(5);
    expect(all.filter((c) => c.part === 1).length).toBeGreaterThan(5);
    const ours = all.filter((c) => !c.part && c.x > 5000), theirs = all.filter((c) => c.part && c.x < 7000);
    let least = Infinity;
    for (const a of ours) for (const b of theirs) least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z));
    expect(least).toBeGreaterThan(4.5);
  });

  it('the cars of Portsmouth behind the line go when the island opens', () => {
    let open = false;
    const parking = new Parking(city.net, { height: () => 2, road: () => 2 }, { ...CITY, owns: (x, z) => !open || inCity(x, z) });
    for (const _ of parking.prepare(city.ground));
    const cars = () => parking.near(6000, -5900, 400, []).flatMap((row) => parking.fill(row, 1, 1)), before = cars(), rows = parking.near(6000, -5900, 400, []);
    expect(before.some((c) => c.x > 6010)).toBe(true);
    open = true;
    parking.share();
    const after = cars();
    expect(after.some((c) => c.x > 6000)).toBe(false);
    expect(after).toEqual(before.filter((c) => c.x < 5997.4));
    // The rows in the picture stay as they are until they are looked up again.
    for (const row of rows) expect(row.cars).not.toBeNull();
  });

  it('the A27 has traffic up to the line on both sides, and only main roads are gates', () => {
    for (const [s, part, x, z] of [[city, CITY, 5700, -5060], [island, ISLAND, 6300, -5480]] as const) {
      const { traffic } = town(s, 3, part), viewer = { x, z, ...nobody };
      for (let i = 0; i < 30 * 30; i++) {
        traffic.populate(viewer, 320, 60, at(12), 1 / 30, i < 60 ? 6 : 0);
        traffic.step(1 / 30);
      }
      const fast = traffic.vehicles.filter((v) => v.track.link && v.track.link.cls <= 1 && part.owns(v.pose.x, v.pose.z));
      // Both directions.
      for (const way of [1, -1]) expect(fast.filter((v) => Math.sign(Math.sin(v.pose.yaw)) === way).length, `${x}: way ${way}`).toBeGreaterThan(1);
      for (const l of s.net.links) if (l.gate) expect(l.cls).toBeLessThanOrEqual(4);
      expect(s.net.links.filter((l) => l.gate).length).toBeGreaterThan(0);
    }
  });

  it('a car on a road of both towns goes over the line without a jump, in both directions', () => {
    const report: string[] = [];
    let faults = 0;
    for (const [from, to, side] of [[city, island, 1], [island, city, -1]] as const) {
      const here = town(from, 5, side > 0 ? CITY : ISLAND).traffic, there = town(to, 5, side > 0 ? ISLAND : CITY).traffic;
      /** Streets that cross the line and go on for some way behind it. */
      const over = from.net.links.filter((l: Link) => {
        if (l.dead || l.junctionOut < 0) return false;
        const path = from.net.lane(l, 0).path, a = livesInHayling(path.xs[0]!, path.zs[0]!), b = livesInHayling(path.xs[path.count - 1]!, path.zs[path.count - 1]!);
        return side > 0 ? !a && b : a && !b;
      });
      expect(over.length).toBeGreaterThan(1);
      let passed = 0;
      for (const link of over) {
        let v: Vehicle | null = here.spawnOn(link, Math.min(link.length * 0.4, 60), at(12), 'hatch');
        if (!v) continue;
        let old = here, now: Vehicle | null = null;
        for (let i = 0; i < 30 * 40 && !now; i++) {
          old.step(1 / 30);
          if (livesInHayling(v.pose.x, v.pose.z) === side > 0) now = there.adopt(v);
        }
        if (!now) continue;
        passed++;
        const { x, z, yaw } = v.pose, gap = Math.hypot(now.pose.x - x, now.pose.z - z), turn = Math.abs(Math.atan2(Math.sin(now.pose.yaw - yaw), Math.cos(now.pose.yaw - yaw)));
        report.push(`${side > 0 ? 'east' : 'west'} ${x.toFixed(0)},${z.toFixed(0)}: ${gap.toFixed(2)} m, ${turn.toFixed(3)} rad, ${now.v.toFixed(1)} m/s`);
        faults += gap > 0.5 || turn > 0.06 ? 1 : 0;
        expect(now.v).toBe(v.v);
        expect([now.kind, now.paint, now.driver]).toEqual([v.kind, v.paint, v.driver]);
        // And it drives on.
        here.clear();
        const start = { ...now.pose };
        for (let i = 0; i < 30 * 4; i++) there.step(1 / 30);
        expect(Math.hypot(now.pose.x - start.x, now.pose.z - start.z)).toBeGreaterThan(8);
        v = null;
        there.clear();
        old = here;
      }
      expect(passed, report.join('\n')).toBeGreaterThan(1);
    }
    expect(faults, report.join('\n')).toBe(0);
  });

  it('a car does not pass into a place where another one stands', () => {
    const here = town(city, 5, CITY).traffic, there = town(island, 5, ISLAND).traffic;
    const link = city.net.links.find((l) => {
      if (l.dead || l.junctionOut < 0 || l.length < 120 || l.length > 400) return false;
      const { xs, zs, count } = city.net.lane(l, 0).path;
      return !livesInHayling(xs[0]!, zs[0]!) && livesInHayling(xs[count - 1]!, zs[count - 1]!);
    })!;
    const v = here.spawnOn(link, 40, at(12), 'hatch')!;
    let first: Vehicle | null = null;
    for (let i = 0; i < 1200 && !first; i++) {
      here.step(1 / 30);
      if (livesInHayling(v.pose.x, v.pose.z)) first = there.adopt(v);
    }
    expect(first).not.toBeNull();
    // The same place again: there is somebody now.
    expect(there.adopt(v)).toBeNull();
    there.clear();
    expect(there.adopt(v)).not.toBeNull();
  });
});
