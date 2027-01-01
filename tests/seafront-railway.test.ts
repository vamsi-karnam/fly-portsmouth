import { beforeAll, describe, expect, it } from 'vitest';
import { decodePlaces, decodeRoads, ROAD, type RoadData } from '../src/core/city';
import { findLine, HALF_GAUGE, RAIL_UP, type SeafrontLine } from '../src/rail/seafront-line';
import { CAR, carriage, CARS, engine, TRAIN } from '../src/rail/seafront-shapes';
import { departures, LOOK, runsOn, schoolHoliday, Timetable, TRIP, tripKey, type TrainState } from '../src/rail/seafront-times';
import { MARK, markings, roadTopology } from '../src/world/build/markings';
import type { CityQuery } from '../src/world/query';
import { readCity } from './city-file';
import { hasHayling, haylingWorld } from './shore-world';

const DAY = 86_400;
const date = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
/** Seconds of the local clock, as wallClock() gives them. */
const clock = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => Date.UTC(y, m - 1, d, h, min, s) / 1000;
const minute = (t: number) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;
const fresh = (): TrainState => ({ out: false, shed: false, s: 0, v: 0, a: 0, party: -1, seated: 0, left: 0 });
const fine = () => true;

describe('days of the seafront railway', () => {
  it('runs on Wednesdays, Saturdays and Sundays, and daily in the school holidays', () => {
    expect(runsOn(date(2027, 1, 13))).toBe(true);
    expect(runsOn(date(2027, 1, 16))).toBe(true);
    expect(runsOn(date(2027, 1, 17))).toBe(true);
    // A Monday, a Tuesday, a Thursday and a Friday of the term.
    for (const d of [11, 12, 14, 15]) expect(runsOn(date(2027, 1, d)), `${d} January`).toBe(false);
    expect(runsOn(date(2027, 8, 2))).toBe(true);
    expect(runsOn(date(2026, 12, 21))).toBe(true);
    expect(runsOn(date(2027, 2, 15))).toBe(true);
  });

  it('rests on Christmas Day and Boxing Day, also on a Saturday', () => {
    for (const y of [2026, 2027, 2028]) for (const d of [25, 26]) expect(runsOn(date(y, 12, d))).toBe(false);
    expect(runsOn(date(2026, 12, 27))).toBe(true);
  });

  it('knows each day of the published school year', () => {
    // hants.gov.uk/educationandlearning/schoolholidays: first and last days of the free times, 2026/27.
    const FREE = [['2026-08-01', '2026-08-31'], ['2026-10-26', '2026-11-01'], ['2026-12-19', '2027-01-03'], ['2027-02-15', '2027-02-21'], ['2027-03-26', '2027-04-11'], ['2027-05-31', '2027-06-06'], ['2027-07-22', '2027-08-31']] as const;
    for (let t = Date.UTC(2026, 7, 1); t < Date.UTC(2027, 8, 1); t += DAY * 1000) {
      const day = new Date(t).toISOString().slice(0, 10), weekend = [0, 6].includes(new Date(t).getUTCDay());
      // A weekend beside a holiday has trains in any case.
      if (!weekend) expect(schoolHoliday(new Date(t)), day).toBe(FREE.some(([a, b]) => day >= a && day <= b));
    }
  });

  it('has the printed times', () => {
    const winter = departures(date(2027, 1, 16)).map((q) => q.map(minute)), summer = departures(date(2027, 7, 3)).map((q) => q.map(minute));
    expect(winter[0]).toEqual(['10:00', '10:20']);
    expect(winter.at(-1)).toEqual(['15:15', '15:30']);
    expect(winter).toHaveLength(8);
    expect(summer.slice(0, 8)).toEqual(winter);
    expect(summer.at(-1)).toEqual(['16:45', '17:05']);
    for (let i = 1; i < summer.length; i++) expect(departures(date(2027, 7, 3))[i]![0] - departures(date(2027, 7, 3))[i - 1]![0]).toBe(45 * 60);
    expect(departures(date(2027, 3, 31)).length).toBe(8);
    expect(departures(date(2027, 4, 1)).length).toBe(10);
    expect(departures(date(2027, 9, 29)).length).toBe(10);
    expect(departures(date(2027, 10, 2)).length).toBe(8);
    expect(departures(date(2027, 1, 11))).toHaveLength(0);
  });
});

describe.runIf(hasHayling)('the train of the seafront railway', () => {
  let world: CityQuery, net: SeafrontLine, times: Timetable, roads: RoadData;
  const height = (x: number, z: number) => world.groundHeight(x, z);
  const where = (s: TrainState) => (s.shed ? net.shed : net.line).at(s.s, { x: 0, y: 0, z: 0 });
  beforeAll(() => {
    world = haylingWorld();
    roads = decodeRoads(readCity<never>('city/hayling/roads.fpb') as never);
    net = findLine(roads, decodePlaces(readCity<never>('city/hayling/places.fpb') as never), height)!;
    times = new Timetable(net, TRAIN / 2);
  });

  it('has a track of about a mile with its three stops, and room in the shed', () => {
    expect(net.line.length).toBeGreaterThan(1450);
    expect(net.line.length).toBeLessThan(1620);
    const [a, b, c] = net.stops.map((s) => net.line.at(s, { x: 0, y: 0, z: 0 }));
    expect(Math.hypot(a!.x - 8532, a!.z - 1220)).toBeLessThan(6);
    expect(Math.hypot(b!.x - 9100, b!.z - 1241)).toBeLessThan(1.5);
    expect(Math.hypot(c!.x - 9925, c!.z - 1498)).toBeLessThan(1.5);
    // The whole train stands on the track at both ends, and the map shows a shed of 18 m.
    expect(net.stops[0]).toBeGreaterThan(TRAIN / 2);
    expect(net.stops[2] + TRAIN / 2).toBeLessThan(net.line.length);
    expect(TRAIN).toBeLessThan(17.9);
  });

  it('leaves and arrives on time, both ways', () => {
    const day = clock(2027, 7, 3), s = fresh(), [west, middle, east] = net.stops;
    for (const [there, back] of departures(date(2027, 7, 3))) {
      for (const [start, from, to, way] of [[there, east, west, -1], [back, west, east, 1]] as const) {
        expect(times.state(day + start, fine, s).s).toBeCloseTo(from, 3);
        expect(s.v).toBeCloseTo(0, 9);
        expect(Math.sign(times.state(day + start + 5, fine, s).v)).toBe(way);
        expect(times.state(day + start + TRIP, fine, s).s, minute(start)).toBeCloseTo(to, 3);
        let stood = 0;
        for (let t = 0; t < TRIP; t++) if (Math.abs(times.state(day + start + t, fine, s).s - middle) < 0.01) stood++;
        expect(stood).toBeGreaterThan(30);
        expect(stood).toBeLessThan(60);
      }
    }
    expect(times.speed).toBeGreaterThan(1.8);
    expect(times.speed).toBeLessThan(3);
  });

  it('never jumps and never brakes hard, from the shed in the morning to the shed in the evening', () => {
    for (const day of [clock(2027, 7, 3), clock(2027, 1, 16)]) {
      const s = fresh(), last = { x: 0, y: 0, z: 0, v: 0 };
      let out = 0, moved = 0, push = 0, turns = 0, way = 0;
      for (let t = 0; t < DAY; t++) {
        times.state(day + t, fine, s);
        if (!s.out) {
          // It may only be away when it stands in the shed.
          if (out) expect(net.shed.length - s.s).toBeLessThan(TRAIN / 2 + 0.5);
          continue;
        }
        const q = where(s);
        if (out++) {
          moved = Math.max(moved, Math.hypot(q.x - last.x, q.z - last.z));
          push = Math.max(push, Math.abs(s.v - last.v));
        } else expect(net.shed.length - s.s).toBeLessThan(TRAIN / 2 + 0.5);
        if (s.v && Math.sign(s.v) !== way) {
          turns++;
          way = Math.sign(s.v);
        }
        Object.assign(last, q, { v: s.v });
      }
      expect(moved).toBeLessThan(times.speed + 0.05);
      expect(push).toBeLessThan(0.5);
      // It never goes backwards at an end: one turn for each way, and two at the shed on both sides of the day.
      expect(turns).toBe(departures(new Date(day * 1000)).length * 2 + 4);
      expect(times.state(day + 9 * 3600, fine, s).out).toBe(false);
      expect(times.state(day + 20 * 3600, fine, s).out).toBe(false);
    }
  });

  it('depends on the clock only', () => {
    const now = clock(2027, 7, 3, 12, 20), look = () => ({ ...times.state(now, fine, fresh()) });
    const first = look();
    times.state(now + 9000, fine, fresh());
    times.state(now - 40 * DAY, fine, fresh());
    expect(look()).toEqual(first);
    expect(first.v).toBeLessThan(0);
  });

  it('stays away on a Monday in the term', () => {
    for (let t = 0; t < DAY; t += 60) expect(times.state(clock(2027, 1, 11) + t, fine, fresh()).out).toBe(false);
  });

  it('waits out a gale at the platform, and decides before a trip and not on the way', () => {
    const day = clock(2027, 7, 3), number = day / DAY, asked: number[] = [], s = fresh();
    // The third trip, 11:30, does not run.
    const runs = (t: number) => (key: number) => (asked.push(t), key !== tripKey(number, 2));
    for (let t = 11 * 3600 + 18 * 60; t < 12 * 3600 + 14 * 60; t += 7) expect(times.state(day + t, runs(t), s), minute(t)).toMatchObject({ out: true, v: 0, s: net.stops[2] });
    expect(times.state(day + 12 * 3600 + 20 * 60, runs(0), s).v).toBeLessThan(0);
    const first = new Map<number, number>();
    for (let t = 0; t < DAY; t += 5) times.state(day + t, (key) => (first.has(key) || first.set(key, t), true), s);
    for (const [i, [there]] of departures(date(2027, 7, 3)).entries()) if (i) expect(there - first.get(tripKey(number, i))!).toBeGreaterThan(LOOK - 6);
    // In a storm in the morning the train does not leave the shed.
    for (let t = 0; t < DAY; t += 300) expect(times.state(day + t, () => false, s).out).toBe(false);
  });

  it('lets people get on and off only at the ends of the line', () => {
    const day = clock(2027, 7, 3), s = fresh();
    let party = -1, seated = 0;
    for (let t = 9 * 3600; t < 18 * 3600; t++) {
      times.state(day + t, fine, s);
      if (s.out && s.v) expect(s.party < 0 || s.seated === 1, minute(t)).toBe(true);
      if (s.party !== party) expect(seated, minute(t)).toBeLessThan(0.05);
      [party, seated] = [s.party, s.party < 0 ? 0 : s.seated];
    }
  });

  it('runs on the track of the map, just above the ground', () => {
    const q = { x: 0, y: 0, z: 0 }, last = { x: 0, y: 0, z: 0 }, { start, xs, zs } = roads.lines;
    const pieces: number[] = [];
    for (let e = 0; e < roads.count; e++) if (roads.cls[e] === ROAD.rail && roads.width[e]! < 2) for (let k = start[e]!; k + 1 < start[e + 1]!; k++) pieces.push(k);
    for (const way of [net.line, net.shed]) {
      for (let s = 0; s <= way.length; s += 2) {
        way.at(s, q);
        const off = Math.min(...pieces.map((k) => {
          const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!, t = Math.min(1, Math.max(0, ((q.x - xs[k]!) * ex + (q.z - zs[k]!) * ez) / (ex * ex + ez * ez)));
          return Math.hypot(q.x - xs[k]! - ex * t, q.z - zs[k]! - ez * t);
        }));
        expect(off).toBeLessThan(0.02);
        expect(q.y - height(q.x, q.z)).toBeCloseTo(RAIL_UP, 5);
        expect(world.isWater(q.x, q.z)).toBe(false);
        if (s) expect(Math.abs(q.y - last.y) / 2, `slope at ${s}`).toBeLessThan(0.09);
        Object.assign(last, q);
      }
    }
  });

  it('has the same way for both lines as far as the points', () => {
    for (let s = 0; s < net.points; s += 20) expect(net.shed.at(s, { x: 0, y: 0, z: 0 })).toEqual(net.line.at(s, { x: 0, y: 0, z: 0 }));
  });

  it('gives the gull the painted bed under its feet, and the ground beside it', () => {
    const a = net.line.at(300, { x: 0, y: 0, z: 0 }), b = net.line.at(301, { x: 0, y: 0, z: 0 }), nx = -(b.z - a.z), nz = b.x - a.x;
    expect(world.surface(a.x, a.z).y - height(a.x, a.z)).toBeCloseTo(0.08, 3);
    for (const d of [0.8, 1.5]) expect(world.surface(a.x + nx * d, a.z + nz * d).y).toBeCloseTo(height(a.x + nx * d, a.z + nz * d), 5);
  });
});

describe('the painted track', () => {
  /** A straight railway line of 100 m to the east, as the map gives it. */
  const painted = (width: number) => {
    const roads = {
      count: 1, lines: { start: Uint32Array.of(0, 2), xs: Float32Array.of(0, 100), zs: Float32Array.of(0, 0) }, cls: Uint8Array.of(ROAD.rail), width: Float32Array.of(width),
      lanesF: Uint8Array.of(0), lanesB: Uint8Array.of(0), speed: Uint8Array.of(0), flags: Uint16Array.of(0), layer: Int8Array.of(0), name: Uint16Array.of(0), a: Uint16Array.of(0), b: Uint16Array.of(1), flow: Uint16Array.of(0),
      nodeX: Float32Array.of(0, 100), nodeZ: Float32Array.of(0, 0),
      controls: { edge: new Uint16Array(0), at: new Float32Array(0), type: new Uint8Array(0), dir: new Uint8Array(0), group: new Uint16Array(0) },
    } as unknown as RoadData;
    const m = markings([0], new Map(), [], [], { roads, topology: roadTopology(roads), places: null as never, areas: [], height: () => 5, deckHeight: () => null });
    let half = 0;
    for (let i = 2; i < m.position.length; i += 3) half = Math.max(half, Math.abs(m.position[i]!));
    return { half, y: m.position[1]!, mark: Array.from(m.mark.slice(0, 8)), last: m.mark[m.mark.length - 3]! };
  };

  it('of the main line keeps its size', () => {
    const { half, y, mark, last } = painted(2.6);
    expect(half).toBeCloseTo(1.6, 5);
    expect(y).toBeCloseTo(5.18, 5);
    expect(mark).toEqual([-1.6, 0, 1.6, MARK.rail, 1.6, 0, 1.6, MARK.rail].map((v) => Math.fround(v)));
    expect(last).toBe(100);
  });

  it('of the seafront railway has a gauge of two feet', () => {
    const { half, y, mark } = painted(1.5);
    expect(half).toBeLessThan(0.75);
    expect(y).toBeCloseTo(5.08, 5);
    // The picture has its rails between 0.70 and 0.785 m from the middle, in the size of the strip.
    const size = half / mark[2]!;
    expect(0.74 * size).toBeCloseTo(HALF_GAUGE, 1);
    expect(0.7 * size * 2).toBeGreaterThan(0.59);
    expect(0.7 * size * 2).toBeLessThan(0.63);
  });
});

describe('the shapes of the small train', () => {
  it('are small and light', () => {
    const near = engine(true).triangles + 3 * carriage(true).triangles, far = engine(false).triangles + 3 * carriage(false).triangles;
    expect(near).toBeLessThan(5000);
    expect(far).toBeLessThan(near / 2);
    for (const [shape, length] of [[engine(true), CAR.engine], [carriage(true), CAR.carriage]] as const) {
      const z = shape.position.filter((_, i) => i % 3 === 2), x = shape.position.filter((_, i) => i % 3 === 0), y = shape.position.filter((_, i) => i % 3 === 1);
      expect(Math.max(...z) - Math.min(...z)).toBeLessThan(length + 0.15);
      expect(Math.max(...x)).toBeLessThan(0.85);
      expect(Math.min(...y)).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...y)).toBeLessThan(2.3);
    }
    expect(CARS).toHaveLength(4);
  });
});
