/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { BoatView } from '../src/life/draw/boats';
import { Boats, meets, wallClock, type Boat } from '../src/life/sim/boats';
import { footLevel, jogLevel, trafficLevel, type Conditions, type Place } from '../src/life/sim/demand';
import { Network } from '../src/life/sim/network';
import { CAR_FERRY, CATAMARAN, DAY, HARBOUR_FERRY, HAYLING, HOVERCRAFT, SHIPS, list, rotate, season, week, type Table } from '../src/life/sim/timetable';
import type { Vehicle } from '../src/life/sim/traffic';
import { hasCity, streets, town, type Streets } from './town';

/** Seconds of the local clock since 1970, for a local date and time. */
const at = (date: string, time: string): number => Date.parse(`${date}T${time}:00Z`) / 1000;

/** The whole plan without any land: the lines of the boats themselves are checked against the map in the game. */
function fleet(now: number): Boats {
  const boats = new Boats(() => true);
  for (const _ of boats.prepare(now));
  return boats;
}
const only = (boats: Boats, model: string): Boat[] => boats.all.filter((b) => b.model === model && b.moves);
const HARD = { x: -129, z: -106.3 }, GOSPORT = { x: -594, z: 161 };
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Lets the clock of the game run from its present time, at normal speed. */
function run(boats: Boats, from: number, seconds: number, each?: (now: number) => void, dt = 0.25): void {
  for (let t = 0; t <= seconds; t += dt) {
    boats.update(dt, from + t, 0, 1);
    each?.(from + t);
  }
}

const services: [string, Table, number, number, number, readonly [number, number]][] = [
  ['harbour ferry', HARBOUR_FERRY, 1, 4, 55, [1, 1]], ['hovercraft', HOVERCRAFT, 1, 9.7, 120, [1, 1]],
  ['catamaran', CATAMARAN, 2, 21, 150, [2, 2]], ['car ferry', CAR_FERRY, 3, 44, 480, [2, 3]], ['Hayling ferry', HAYLING, 1, 3, 60, [1, 1]],
];

describe('timetables', () => {
  it.each(services)('%s: every departure has a boat and no boat waits for a berth', (_, table, boats, minutes, turn, berths) => {
    for (let which = 0; which <= (table.seasons?.length ?? 0); which++) {
      const plan = week(table, which), rota = rotate(plan, boats, [minutes * 60, minutes * 60], turn, berths);
      expect(rota.missed).toBe(0);
      expect(rota.late).toBe(0);
      expect(rota.runs).toHaveLength(plan.length);
      // At the change of the week each boat goes on as the one whose place it takes.
      expect([...rota.swap].sort()).toEqual([...Array(boats).keys()]);
      for (let b = 0; b < boats; b++) {
        const last = rota.runs.filter((r) => r.boat === b).at(-1), next = rota.runs.find((r) => rota.swap[r.boat] === b);
        if (last && next) expect(next.side).toBe(last.side ? 0 : 1);
      }
      // Nobody is at two places at the same time.
      for (let b = 0; b < boats; b++) {
        const own = rota.runs.filter((r) => r.boat === b);
        own.forEach((r, i) => { if (i) expect(r.at - own[i - 1]!.at).toBeGreaterThanOrEqual((minutes * 60 + turn) - 1e-6); });
      }
    }
  });

  it('reads the times and the seasons', () => {
    expect(list([[537, 622, 15], 2415])).toEqual([20220, 21120, 22020, 22920, 87300]);
    expect(season(CATAMARAN, 1230)).toBe(2);
    expect(season(CATAMARAN, 102)).toBe(2);
    expect(season(CATAMARAN, 801)).toBe(1);
    expect(season(CATAMARAN, 1225)).toBe(-1);
    expect(season(HARBOUR_FERRY, 401)).toBe(0);
  });
});

describe('boats by the clock', () => {
  it('knows the local clock from the instant and the local hour', () => {
    // Ten past one in the night in summer time is ten past midnight in universal time.
    expect(wallClock(new Date('2026-07-08T00:10:00Z'), 1 + 10 / 60)).toBeCloseTo(at('2026-07-08', '01:10'), 3);
    expect(wallClock(new Date('2026-07-07T23:10:00Z'), 10 / 60)).toBeCloseTo(at('2026-07-08', '00:10'), 3);
    // The hours of the game have whole seconds only. The boats need the part between them.
    expect(wallClock(new Date('2026-12-30T23:59:59.750Z'), (DAY - 1) / 3600)).toBeCloseTo(at('2026-12-30', '23:59') + 59.75, 3);
    expect(wallClock(new Date('2026-07-07T22:59:59.250Z'), (DAY - 1) / 3600)).toBeCloseTo(at('2026-07-07', '23:59') + 59.25, 3);
  });

  it.each([['a weekday', '2026-12-30'], ['a Sunday', '2026-07-05'], ['a summer Saturday', '2027-07-31']])('the harbour ferry keeps the timetable on %s', (_, date) => {
    const boats = fleet(at(date, '12:00'));
    const [ferry] = only(boats, 'harbourferry');
    const middle = { x: (HARD.x + GOSPORT.x) / 2, z: (HARD.z + GOSPORT.z) / 2 };
    // The quarter past boat from Gosport and the 22 minutes past boat from The Hard.
    for (const [leaves, from, to] of [['12:15', GOSPORT, HARD], ['12:22', HARD, GOSPORT]] as const) {
      const t = at(date, leaves);
      run(boats, t - 1, 0.5);
      boats.update(0.02, t, 0, 1);
      expect(far(ferry!.pose, from)).toBeLessThan(12);
      const start = ferry!.trip(t + 60)!.start;
      // It may wait up to a minute for a ship.
      expect(start - t).toBeGreaterThanOrEqual(0);
      expect(start - t).toBeLessThanOrEqual(60);
      run(boats, t, start - t + 120);
      expect(far(ferry!.pose, middle)).toBeLessThan(180);
      expect(ferry!.v).toBeGreaterThan(1.5);
      run(boats, start + 120, 122);
      expect(far(ferry!.pose, to)).toBeLessThan(12);
      expect(ferry!.v).toBe(0);
    }
  });

  it('the ferry to Hayling Island stays at its berth from Christmas Day to 3 January, and sails again on the 4th', () => {
    const EASTNEY = { x: 5486, z: -128 }, ISLAND = { x: 5784, z: -93 };
    const near = (boats: Boats) => only(boats, 'launch').reduce((a, b) => (far(a.pose, ISLAND) < far(b.pose, ISLAND) ? a : b));
    for (const date of ['2026-12-25', '2026-12-28', '2027-01-01', '2027-01-03']) for (const clock of ['09:56', '16:01']) {
      const boats = fleet(at(date, clock));
      run(boats, at(date, clock), 2);
      expect(far(near(boats).pose, ISLAND), `${date} ${clock}`).toBeLessThan(12);
      expect(near(boats).v).toBe(0);
    }
    // 9:55 from Eastney on the first day after the break.
    const t = at('2027-01-04', '09:54'), boats = fleet(t), ferry = near(boats);
    run(boats, t, 2);
    expect(far(ferry.pose, EASTNEY)).toBeLessThan(12);
    run(boats, t + 2, 150);
    expect(ferry.v).toBeGreaterThan(1);
  });

  it('the harbour ferry lies at Gosport after the last boat, with nobody on board', () => {
    const boats = fleet(at('2026-12-31', '00:30'));
    const [ferry] = only(boats, 'harbourferry');
    run(boats, at('2026-12-31', '00:30'), 2);
    expect(far(ferry!.pose, GOSPORT)).toBeLessThan(12);
    expect(ferry!.laid).toBe(true);
  });

  it('two players with the same clock see the same boats, whenever they started', () => {
    const t = at('2026-07-09', '17:43');
    const early = fleet(at('2026-07-09', '08:00')), late = fleet(at('2026-07-09', '17:40')), eve = fleet(at('2026-07-08', '21:00'));
    for (const boats of [early, late, eve]) run(boats, t, 6);
    early.all.forEach((b, i) => {
      if (!b.moves) return;
      for (const other of [late, eve]) expect(far(b.pose, other.all[i]!.pose)).toBeLessThan(0.5);
    });
  });

  it('after a move of the clock the boats fade and stand at their right places, they never race', () => {
    const boats = fleet(at('2026-12-30', '10:00'));
    const views = boats.all.map((b) => new BoatView(b));
    const all = (now: number, warping: boolean) => {
      const before = boats.all.map((b) => ({ x: b.pose.x, z: b.pose.z }));
      boats.update(1 / 30, now, 0, 1, warping);
      views.forEach((v, i) => {
        v.show(1, 1 / 30, 800, false);
        // A step that is too long for a boat is only made when nobody sees it.
        if (boats.all[i]!.moves && far(before[i]!, boats.all[i]!.pose) > 2) expect(v.shown).toBeLessThan(0.05);
      });
    };
    let now = at('2026-12-30', '10:00');
    for (let i = 0; i < 60; i++) all((now += 1 / 30), false);
    expect(views.every((v) => v.shown > 0.7)).toBe(true);
    // Six seconds of fast time to the evening of the next day.
    const goal = at('2026-12-31', '18:03'), step = (goal - now) / 180;
    for (let i = 0; i < 180; i++) all((now += step), true);
    for (let i = 0; i < 120; i++) all((now += 1 / 30), false);
    const fresh = fleet(now);
    fresh.update(1 / 30, now, 0, 1);
    boats.all.forEach((b, i) => { if (b.moves) expect(far(b.pose, fresh.all[i]!.pose)).toBeLessThan(0.5); });
    for (let i = 0; i < 90; i++) all((now += 1 / 30), false);
    expect(views.every((v) => v.shown > 0.9)).toBe(true);
  });

  it('a small error of the clock is made up without a jump', () => {
    const start = at('2026-07-08', '12:16'), boats = fleet(start);
    const [ferry] = only(boats, 'harbourferry');
    run(boats, start, 5);
    let last = { x: ferry!.pose.x, z: ferry!.pose.z }, longest = 0;
    // The tab slept for three seconds.
    run(boats, start + 8, 60, () => {
      longest = Math.max(longest, far(last, ferry!.pose));
      last = { x: ferry!.pose.x, z: ferry!.pose.z };
    });
    expect(longest).toBeLessThan(5.1 * 0.5 * 1.1);
  });

  /** Boats that touch between two times. Looks at the plan itself. */
  function contacts(boats: Boats, from: number, to: number, step: number): string[] {
    const live = boats.all.filter((b) => b.moves && !b.loop), hits = new Set<string>();
    for (let t = from; t < to; t += step) {
      for (const b of live) b.placeAt(t, b.pose);
      // The ends of the lines far out in the haze are the same for all ships.
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i]!, b = live[j]!, dx = a.pose.x - b.pose.x, dz = a.pose.z - b.pose.z;
        if (dx * dx + dz * dz < 26000 && Math.hypot(a.pose.x, a.pose.z) < 9000 && meets(a.pose, a.info, b.pose, b.info, 0)) hits.add(`${a.model} ${b.model} ${new Date(t * 1000).toISOString().slice(0, 13)}`);
      }
    }
    return [...hits];
  }

  it.each(['2026-07-08', '2026-07-05', '2026-12-28', '2027-07-30'])('no boats touch on %s', (date) => {
    const boats = fleet(at(date, '12:00')), dawn = at(date, '03:00');
    expect(boats.forced).toBe(0);
    expect(contacts(boats, dawn + 5, dawn + DAY, 10)).toEqual([]);
  });

  it('no boats touch and no boat jumps in sight when another timetable begins, for every service in two years', () => {
    const tables = services.map(([, table]) => table).concat(SHIPS), first = at('2026-07-01', '00:00') / DAY;
    const date = (day: number) => { const d = new Date(day * DAY * 1000); return (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
    const days = Array.from({ length: 731 }, (_, i) => first + i).filter((d) => tables.some((t) => season(t, date(d)) !== season(t, date(d - 1))));
    // The change of the week inside of the short Christmas timetable had two car ferries at one berth.
    days.push(at('2028-01-03', '00:00') / DAY);
    expect(days.length).toBeGreaterThan(15);
    for (const day of days) {
      const dawn = day * DAY + 3 * 3600, boats = fleet(dawn - 20), live = boats.all.filter((b) => b.moves && !b.loop), views = live.map((b) => new BoatView(b));
      const before = live.map((b) => ({ ...b.pose }));
      for (let i = 0; i < 24 * 30; i++) {
        live.forEach((b, k) => Object.assign(before[k]!, b.pose));
        boats.update(1 / 30, dawn - 20 + i / 30, 0, 1);
        live.forEach((b, k) => {
          const near = Math.hypot(b.pose.x, b.pose.z) < 12000 || Math.hypot(before[k]!.x, before[k]!.z) < 12000;
          if (i > 60 && near && far(before[k]!, b.pose) > 2) expect(views[k]!.shown).toBeLessThan(0.05);
          views[k]!.show(1, 1 / 30, 500, false);
        });
      }
      expect(boats.forced).toBe(0);
      expect(contacts(fleet(dawn + 9 * 3600), dawn - 2 * 3600, dawn + DAY, 30)).toEqual([]);
    }
  }, 60_000);

  it('large ships come and go in both directions, a few in a day, and never two in the entrance', () => {
    let out = 0, back = 0;
    for (const date of ['2026-07-06', '2026-07-08', '2026-07-10']) {
      const boats = fleet(at(date, '12:00')), day = Math.floor(at(date, '12:00') / DAY);
      const trips = boats.all.filter((b) => b.kind === 'ship').flatMap((b) => b.trips).filter((t) => t.day === day && !t.gone);
      out += trips.filter((t) => !t.side).length;
      back += trips.filter((t) => t.side).length;
      expect(trips.length).toBeGreaterThan(5);
      expect(trips.length).toBeLessThan(18);
      const gates = trips.map((t) => [t.start + t.line.gate[0], t.start + t.line.gate[1]] as const).sort((a, b) => a[0] - b[0]);
      gates.forEach((g, i) => { if (i) expect(g[0]).toBeGreaterThan(gates[i - 1]![1]); });
    }
    expect(out).toBeGreaterThan(8);
    expect(back).toBeGreaterThan(8);
  });

  it('no boat appears or disappears suddenly near the player', () => {
    const boats = fleet(at('2026-07-08', '12:00'));
    const view = new BoatView(only(boats, 'ship')[0]!);
    view.shown = 1;
    let before = 1;
    for (const wanted of [0, 1]) for (let i = 0; i < 300; i++) {
      view.show(wanted, 1 / 60, 1200, false);
      expect(Math.abs(view.shown - before)).toBeLessThan(0.02);
      before = view.shown;
    }
    expect(view.shown).toBe(1);
    // Far out it takes several seconds.
    for (let i = 0; i < 60 * 5; i++) view.show(0, 1 / 60, 6000, false);
    expect(view.shown).toBeGreaterThan(0.2);
  });
});

// ---------------------------------------------------------------- how busy the city is

const FAIR: Conditions = { hours: 13, weekday: 6, rain: 0, temperature: 19, cloud: 0.3, wind: 3, daylight: 1 };
const PLACES: readonly Place[] = ['shops', 'evening', 'shore', 'station', 'homes'];

describe('how busy the city is', () => {
  const people = (c: Partial<Conditions>) => PLACES.reduce((sum, p) => sum + footLevel(p, { ...FAIR, ...c }), 0) / PLACES.length;
  const [weekday, saturday] = [3, 6];

  it.each([weekday, saturday])('fewer cars and people in the evening, very few at night (day %i)', (day) => {
    const cars = trafficLevel(13, day), feet = people({ weekday: day });
    expect(trafficLevel(21.5, day) / cars).toBeGreaterThan(0.2);
    expect(trafficLevel(21.5, day) / cars).toBeLessThan(0.45);
    expect(trafficLevel(2.5, day) / cars).toBeLessThan(0.1);
    expect(people({ weekday: day, hours: 21.5 }) / feet).toBeGreaterThan(0.2);
    expect(people({ weekday: day, hours: 21.5 }) / feet).toBeLessThan(0.55);
    expect(people({ weekday: day, hours: 3 }) / feet).toBeLessThan(0.1);
    // Somebody is always out.
    for (let hours = 0; hours < 24; hours += 0.5) expect(people({ weekday: day, hours })).toBeGreaterThan(0.005);
  });

  it('rain and cold keep people in, most of all at the sea', () => {
    for (const place of PLACES) {
      const fair = footLevel(place, FAIR);
      expect(footLevel(place, { ...FAIR, rain: 3 })).toBeLessThan(fair * 0.6);
      expect(footLevel(place, { ...FAIR, temperature: 1 })).toBeLessThan(fair * 0.9);
      expect(footLevel(place, { ...FAIR, rain: 3 })).toBeGreaterThan(0);
    }
    const share = (place: Place, c: Partial<Conditions>) => footLevel(place, { ...FAIR, ...c }) / footLevel(place, FAIR);
    expect(share('shore', { temperature: 3 })).toBeLessThan(share('shops', { temperature: 3 }));
  });

  it('people run before work, later on a free day, and stay in when it pours', () => {
    const run = (hours: number, c: Partial<Conditions> = {}, place: 'shore' | 'streets' = 'shore') => jogLevel(place, { ...FAIR, temperature: 12, weekday: weekday, ...c, hours });
    const morning = run(7.5);
    expect(morning).toBeGreaterThan(0.8);
    expect(run(13)).toBeLessThan(morning * 0.3);
    expect(run(18)).toBeGreaterThan(run(13));
    expect(run(18)).toBeLessThan(morning * 0.7);
    expect(run(2.5, { daylight: 0 })).toBeLessThan(0.01);
    expect(run(7.5, { rain: 2 })).toBeLessThan(morning * 0.6);
    expect(run(7.5, { daylight: 0, temperature: 4 })).toBeGreaterThan(morning * 0.35);
    expect(run(9.25, { weekday: 0 })).toBeGreaterThan(run(7, { weekday: 0 }));
    // On Saturday at nine they run together along the sea front, and only there.
    expect(run(9.4, { weekday: saturday })).toBeGreaterThan(run(9.4, { weekday: 0 }) * 1.4);
    expect(run(9.4, { weekday: saturday }, 'streets')).toBeCloseTo(run(9.4, { weekday: 0 }, 'streets'));
  });
});

// ---------------------------------------------------------------- traffic and people on the real streets

const AREAS: readonly (readonly [string, number, number])[] = [
  ['Guildhall', 1005, -26], ['Commercial Road', 1331, -737], ['Southsea', 1255, 1330], ['Fratton', 2250, 200], ['Hilsea', 2381, -4613],
];
const FRAME = 1 / 30;
/** Minutes of game time for each area. LIFE_MINUTES=10 is the full check before a release. */
const MINUTES = Number(process.env.LIFE_MINUTES ?? 10);

type Quad = readonly (readonly [number, number])[];
function outline(p: { x: number; z: number; yaw: number }, length: number, width: number): Quad {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([a, b]) => [p.x + (s * a * length + c * b * width) / 2, p.z + (-c * a * length + s * b * width) / 2] as const);
}
const bodies = (v: Vehicle): Quad[] => [outline(v.pose, v.info.length * 0.97, v.info.width * 0.96), ...(v.info.trailer ? [outline(v.tail, v.info.trailer.length, v.info.width * 0.96)] : [])];
function touch(a: Quad, b: Quad): boolean {
  for (const p of [a, b]) for (let i = 0; i < 4; i++) {
    const [ax, az] = p[i]!, [bx, bz] = p[(i + 1) % 4]!, nx = az - bz, nz = bx - ax;
    const span = (q: Quad) => { const d = q.map(([x, z]) => x * nx + z * nz); return [Math.min(...d), Math.max(...d)] as const; };
    const [a0, a1] = span(a), [b0, b1] = span(b);
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}

describe.runIf(hasCity)('streets', () => {
  const city = hasCity ? streets(AREAS) : (null as unknown as Streets);

  it.each([['South Parade', 2255, 1800], ['Old Portsmouth', 60, 720], ['Victoria Park', 950, -350], ['Guildhall', 1005, -26]] as const)('%s: people jog in the morning, and hardly anybody at noon or at night', (_, x, z) => {
    const viewer = { x, z, sees: () => false }, dry = { ...FAIR, weekday: 3, temperature: 12 };
    const joggers = (c: Conditions) => {
      const { people } = town(city, 5), list = () => people.people.filter((p) => p.jogs);
      people.populate(viewer, 176, 80, c, 0, Infinity);
      const speeds: number[] = [];
      let sum = 0;
      for (let i = 0; i < 600; i++) {
        people.populate(viewer, 176, 80, c, FRAME);
        people.step(FRAME);
        sum += list().length / 600;
        if (i > 90 && i % 30 === 0) for (const p of list()) if (p.mode === 'walk') speeds.push(Math.hypot(p.x - p.lastX, p.z - p.lastZ) / FRAME);
      }
      return { n: sum, all: people.people.length, pace: speeds.sort((a, b) => a - b)[speeds.length >> 1] ?? 0 };
    };
    const morning = joggers({ ...dry, hours: 7.5 });
    expect(morning.n).toBeGreaterThan(3.5);
    expect(morning.n).toBeLessThan(morning.all * 0.5);
    expect(morning.pace).toBeGreaterThan(2.2);
    expect(morning.pace).toBeLessThan(4);
    expect(joggers({ ...dry, hours: 13 }).n).toBeLessThan(morning.n * 0.6);
    expect(joggers({ ...dry, hours: 3, daylight: 0 }).n).toBeLessThan(0.5);
  }, 60_000);

  it('nobody sits below the deck of Harbour Station', () => {
    const { spots } = town(city, 1), low: string[] = [];
    let benches = 0;
    spots.gather(-50, -60, 160, FAIR);
    for (const s of spots.open.values()) {
      if (s.kind === 'bench') benches++;
      for (const p of s.slots) if (p.y < 1.9) low.push(`${s.kind} ${p.x.toFixed()}, ${p.z.toFixed()}`);
    }
    expect(benches).toBeGreaterThan(5);
    expect(low).toEqual([]);
  });

  it.each(AREAS)('%s: nobody passes a red light, nothing touches and nobody is stuck', (_, x, z) => {
    const { traffic, people } = town(city, 1), viewer = { x, z, sees: () => false };
    traffic.populate(viewer, 320, 52, FAIR, 0, Infinity);
    people.populate(viewer, 160, 80, FAIR, 0, Infinity);
    expect(traffic.vehicles.length).toBeGreaterThan(8);
    const faults: string[] = [];
    let still = 0, wrong = 0, seen = 0, moved = 0;
    for (let i = 0; i < MINUTES * 60 * 30; i++) {
      traffic.populate(viewer, 320, 52, FAIR, FRAME);
      const before = traffic.vehicles.map((v) => ({ v, track: v.track, s: v.s }));
      const waiting = people.people.filter((p) => p.mode === 'wait' && p.crossing?.kind === 'signal');
      traffic.step(FRAME);
      people.populate(viewer, 160, 80, FAIR, FRAME);
      people.step(FRAME);
      for (const { v, track, s } of before) for (const stop of track.link?.stops ?? []) {
        if (stop.kind !== 'signal' && stop.crossing?.kind !== 'signal') continue;
        const line = Network.on(track, stop.s) + 0.35;
        if (s > line || (v.track.link && v.track.link === track.link ? v.s : 1e9) <= line) continue;
        const light = stop.crossing ? stop.crossing.light : traffic.signals.light[stop.control]!;
        if (light === 'red' || light === 'redAmber') faults.push(`${v.kind} ${v.id} at ${light}`);
      }
      for (const p of waiting) if (p.mode === 'cross' && p.crossing!.people !== 'go') faults.push(`person ${p.id} crosses at ${p.crossing!.people}`);
      for (const v of traffic.vehicles) {
        still = Math.max(still, v.still);
        moved += v.v * FRAME;
      }
      if (i % 6) continue;
      const { vehicles } = traffic;
      for (let a = 0; a < vehicles.length; a++) {
        const u = vehicles[a]!;
        for (let b = a + 1; b < vehicles.length; b++) {
          const w = vehicles[b]!;
          if (Math.hypot(u.pose.x - w.pose.x, u.pose.z - w.pose.z) > (u.length + w.length) / 2 + 1.5 || Math.abs(u.pose.y - w.pose.y) > 2) continue;
          if (bodies(u).some((p) => bodies(w).some((q) => touch(p, q)))) faults.push(`${u.kind} ${u.id} touches ${w.kind} ${w.id}`);
        }
        const s = Math.sin(u.pose.yaw), c = Math.cos(u.pose.yaw);
        for (const p of people.people) {
          const dx = p.x - u.pose.x, dz = p.z - u.pose.z;
          if (Math.abs(dx * s - dz * c) < u.info.length / 2 && Math.abs(dx * c + dz * s) < u.info.width / 2 && Math.abs(p.y - u.pose.y) < 2) faults.push(`${u.kind} ${u.id} hits person ${p.id} (${p.mode})`);
        }
        // On a street with both directions the middle of the road is on the right side of the driver.
        const chain = u.track.link?.chain;
        if (!chain?.forward || !chain.backward || chain.single || u.v < 1) continue;
        const side = middle(city, chain.pieces.map((p) => p.edge), u.pose.x, u.pose.z);
        if (side.far > 9) continue;
        seen++;
        if ((side.x - u.pose.x) * c + (side.z - u.pose.z) * s < -0.3) wrong++;
      }
    }
    expect([...new Set(faults)]).toEqual([]);
    expect(still).toBeLessThan(90);
    expect(moved / traffic.vehicles.length / (MINUTES * 60)).toBeGreaterThan(1);
    expect(seen).toBeGreaterThan(100);
    // Around a parked car or a cyclist a driver may use the other half for a moment.
    expect(wrong / seen).toBeLessThan(0.06);
    // The streets stay as full as the hour asks for.
    expect(traffic.vehicles.length).toBeGreaterThan(traffic.wanted * 0.6);
    expect(traffic.vehicles.length).toBeLessThan(traffic.wanted * 1.4 + 4);
    expect(people.people.length).toBeGreaterThan(people.wantedCount * 0.6);
    expect(people.people.length).toBeLessThan(people.wantedCount * 1.4 + 6);
  }, 120_000);
});

/** Nearest place on the middle line of some roads. */
function middle({ roads }: Streets, edges: readonly number[], x: number, z: number): { x: number; z: number; far: number } {
  const { start, xs, zs } = roads.lines, best = { x: 0, z: 0, far: Infinity };
  for (const e of edges) for (let i = start[e]!; i + 1 < start[e + 1]!; i++) {
    const dx = xs[i + 1]! - xs[i]!, dz = zs[i + 1]! - zs[i]!;
    const t = Math.max(0, Math.min(1, ((x - xs[i]!) * dx + (z - zs[i]!) * dz) / (dx * dx + dz * dz || 1)));
    const px = xs[i]! + dx * t, pz = zs[i]! + dz * t, far = Math.hypot(px - x, pz - z);
    if (far < best.far) Object.assign(best, { x: px, z: pz, far });
  }
  return best;
}
