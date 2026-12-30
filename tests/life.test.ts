import { describe, expect, it } from 'vitest';
import { BoatView } from '../src/life/draw/boats';
import { Boats, meets, wallClock, type Boat } from '../src/life/sim/boats';
import { CAR_FERRY, CATAMARAN, DAY, HARBOUR_FERRY, HAYLING, HOVERCRAFT, list, rotate, season, week, type Table } from '../src/life/sim/timetable';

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

describe('timetables', () => {
  const services: [string, Table, number, number, number, readonly [number, number]][] = [
    ['harbour ferry', HARBOUR_FERRY, 1, 4, 55, [1, 1]], ['hovercraft', HOVERCRAFT, 1, 9.7, 120, [1, 1]],
    ['catamaran', CATAMARAN, 2, 21, 150, [2, 2]], ['car ferry', CAR_FERRY, 3, 44, 480, [2, 3]], ['Hayling ferry', HAYLING, 1, 3, 60, [1, 1]],
  ];
  it.each(services)('%s: every departure has a boat and no boat waits for a berth', (_, table, boats, minutes, turn, berths) => {
    for (let which = 0; which <= (table.seasons?.length ?? 0); which++) {
      const plan = week(table, which), rota = rotate(plan, boats, [minutes * 60, minutes * 60], turn, berths);
      expect(rota.missed).toBe(0);
      expect(rota.late).toBe(0);
      expect(rota.runs).toHaveLength(plan.length);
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

  it.each(['2026-07-08', '2026-07-05', '2026-12-30', '2027-07-30'])('no boats touch on %s', (date) => {
    const boats = fleet(at(date, '12:00'));
    const first = Math.floor((at(date, '12:00') - 3 * 3600) / DAY);
    expect(boats.forced).toBe(0);
    // Look at the plan itself, every ten seconds of a day.
    const live = boats.all.filter((b) => b.moves && !b.loop), hits: string[] = [];
    for (let t = first * DAY + 3 * 3600 + 5; t < (first + 1) * DAY + 3 * 3600; t += 10) {
      for (const b of live) b.placeAt(t, b.pose);
      // The ends of the lines far out in the haze are the same for all ships.
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i]!, b = live[j]!, dx = a.pose.x - b.pose.x, dz = a.pose.z - b.pose.z;
        if (dx * dx + dz * dz < 26000 && Math.hypot(a.pose.x, a.pose.z) < 9000 && meets(a.pose, a.info, b.pose, b.info, 0)) hits.push(`${a.model} ${b.model} ${new Date(t * 1000).toISOString()}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('large ships come and go in both directions, a few in a day, and never two in the entrance', () => {
    let out = 0, back = 0;
    for (const date of ['2026-07-06', '2026-07-08', '2026-07-10']) {
      const boats = fleet(at(date, '12:00')), day = Math.floor(at(date, '12:00') / DAY);
      const trips = boats.all.filter((b) => b.kind === 'ship').flatMap((b) => b.trips).filter((t) => t.day === day);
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
