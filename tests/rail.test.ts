import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILDING_FLAG, decodeRegion } from '../src/core/city';
import { clearWays, ON_TRACK } from '../src/core/misread';
import { closedAt, meeting } from '../src/rail/crossing';
import { lines } from '../src/rail/line';
import { CAR_LENGTH, serviceOf, stateOf, trainsAt, trainsOf, type State, type Train } from '../src/rail/timetable';
import { insideRing } from '../src/world/build/polygon';
import { readCity } from './city-file';

const DAY = 86_400;
/** Seconds of the local clock, as wallClock() gives them. */
const clock = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => Date.UTC(y, m - 1, d, h, min, s) / 1000;
const WEEKDAY = clock(2026, 12, 16), SATURDAY = clock(2026, 12, 19), SUNDAY = clock(2026, 12, 20);
const fresh = (): State => ({ front: 0, v: 0, a: 0, call: -1, doors: 0, there: 1 });
const minute = (t: number) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;

/** Minutes at which passenger trains leave a station of a line, or arrive at its end. */
function times(day: number, station: string, line: RegExp, what: 'arrive' | 'depart'): string[] {
  const out: string[] = [];
  for (const { run, start } of trainsOf(day / DAY)) {
    const i = run.calls.indexOf(station);
    if (i >= 0 && !run.empty && line.test(run.route.name)) out.push(minute(start + run[what][i]!));
  }
  return out;
}

describe('timetable', () => {
  // Read from the published table 18 (13 December 2026 to 15 May 2027), not from the packed data.
  it('has every published train of the Harbour station, on the minute', () => {
    const PRINTED = [
      [WEEKDAY, 110, ['04:30', '04:54', '05:12', '05:23', '05:28', '05:46'], ['22:28', '22:33', '22:52', '23:19', '23:45'], 113, ['05:03', '05:38', '05:57', '06:21', '06:41', '06:47'], ['23:48', '23:53', '24:08', '24:25', '25:25']],
      [SATURDAY, 106, ['04:41', '05:15', '05:33', '05:40', '05:55', '06:04'], ['22:33', '22:53', '23:19', '23:24', '23:45'], 109, ['05:00', '05:54', '06:22', '06:54', '07:15', '07:20'], ['23:54', '24:08', '24:19', '24:35', '24:54']],
      [SUNDAY, 95, ['06:37', '06:43', '07:14', '07:17', '07:32', '07:43'], ['22:17', '22:32', '22:48', '23:01', '23:17'], 96, ['07:31', '08:11', '08:34', '08:57', '09:08', '09:12'], ['23:59', '24:04', '24:14', '24:58', '25:09']],
    ] as const;
    for (const [day, away, firstAway, lastAway, home, firstHome, lastHome] of PRINTED) {
      const d = times(day, 'h', /^H/, 'depart').sort(), a = times(day, 'h', /H\d$/, 'arrive').sort();
      expect(d).toHaveLength(away);
      expect(d.slice(0, 6)).toEqual(firstAway);
      expect(d.slice(-5)).toEqual(lastAway);
      expect(a).toHaveLength(home);
      expect(a.slice(0, 6)).toEqual(firstHome);
      expect(a.slice(-5)).toEqual(lastHome);
    }
  });

  it('has the 12:55 to Fareham and the 12:29 to Havant at each of their calls', () => {
    const calls = (leaves: string, line: RegExp) => {
      const t = trainsOf(WEEKDAY / DAY).find((q) => !q.run.empty && line.test(q.run.route.name) && minute(q.start + q.run.depart[0]!) === leaves)!;
      return t.run.calls.map((c, i) => `${c} ${minute(t.start + (i === t.run.calls.length - 1 ? t.run.arrive : t.run.depart)[i]!)}`);
    };
    expect(calls('12:55', /^H/)).toEqual(['h 12:55', 's 13:00', 'f 13:04', 'l 13:08', 'c 13:13', 'p 13:18', 'W 13:23']);
    expect(calls('12:29', /^H/)).toEqual(['h 12:29', 's 12:33', 'f 12:37', 'l 12:41', 'E 12:46']);
  });

  it('knows the days', () => {
    const on = (m: number, d: number, y = 2026) => serviceOf(new Date(Date.UTC(y, m - 1, d)));
    expect(on(12, 16)).toBe('wk');
    expect(on(12, 19)).toBe('sa');
    expect(on(12, 20)).toBe('su');
    expect(on(12, 25)).toBe('none');
    expect(on(12, 26)).toBe('none');
    expect(on(12, 29)).toBe('sa');
    expect(on(12, 31)).toBe('sa');
    // The usual trains, but the first one runs after 06:20.
    expect(on(1, 1, 2027)).toBe('late');
    expect(on(1, 1, 2028)).toBe('sa');
    expect(on(1, 1, 2034)).toBe('su');
    const first = trainsOf(clock(2027, 1, 1, 0) / DAY), usual = trainsOf(WEEKDAY / DAY);
    expect(Math.min(...first.map((t) => t.start - t.before))).toBeGreaterThan(6 * 3600);
    expect(first.length).toBeGreaterThan(usual.length - 45);
    expect(first.length).toBeLessThan(usual.length);
    expect(on(3, 26, 2027)).toBe('su');
    expect(on(3, 25, 2027)).toBe('wk');
    expect(on(3, 29, 2027)).toBe('su');
    expect(on(5, 3, 2027)).toBe('su');
    expect([...trainsAt(clock(2026, 12, 25, 12))]).toHaveLength(0);
  });

  it('keeps each train on the minute at every call', () => {
    for (const day of [WEEKDAY, SATURDAY, SUNDAY]) {
      for (const t of trainsOf(day / DAY)) {
        const s = fresh();
        t.run.front.forEach((front, i) => {
          stateOf(t, day + t.start + t.run.depart[i]! - (i === t.run.front.length - 1 ? 0 : 1), s);
          expect(Math.abs(s.front - front)).toBeLessThan(0.01);
        });
      }
    }
  });
});

describe('trains', () => {
  it('stand at a place that only the clock decides', () => {
    const now = WEEKDAY + 8.4 * 3600;
    const look = () => [...trainsAt(now)].map((t) => [t.id, stateOf(t, now, fresh()).front]);
    const first = look();
    [...trainsAt(now + 9000)].forEach((t) => stateOf(t, now + 9000, fresh()));
    expect(look()).toEqual(first);
    expect(first.length).toBeGreaterThan(8);
  });

  it('never jump, and never run faster than the line allows', () => {
    let fastest = 0, push = 0, worst = 0;
    for (const t of trainsOf(WEEKDAY / DAY)) {
      const s = fresh(), end = t.start + t.run.arrive[t.run.arrive.length - 1]!;
      let front = NaN, v = 0;
      for (let at = t.start - 2; at < end; at++) {
        stateOf(t, WEEKDAY + at, s);
        if (!Number.isNaN(front)) {
          worst = Math.max(worst, Math.abs(s.front - front) - Math.max(v, s.v));
          push = Math.max(push, Math.abs(s.v - v));
        }
        fastest = Math.max(fastest, s.v);
        [front, v] = [s.front, s.v];
      }
    }
    expect(worst).toBeLessThan(0.7);
    expect(push).toBeLessThan(0.8);
    // 90 mph is the highest line speed near the city: 40.2 m/s.
    expect(fastest).toBeLessThan(38);
  });

  it('never touch each other', () => {
    const p = { x: 0, y: 0, z: 0 };
    const hits: string[] = [];
    for (const [name, day] of [['weekday', WEEKDAY], ['Saturday', SATURDAY], ['Sunday', SUNDAY]] as const) {
      for (let at = 4 * 3600; at < 25.5 * 3600; at += 20) {
        const cells = new Map<number, { id: number; x: number; z: number }[]>();
        for (const t of trainsAt(day + at)) {
          const { front } = stateOf(t, day + at, fresh()), { route, length } = t.run;
          for (let s = front - 1; s > front - length; s -= 6) {
            if (s < 0 || s > route.length) continue;
            route.at(s, p);
            const key = Math.round(p.x / 6) * 10000 + Math.round(p.z / 6);
            for (const a of [-10000, 0, 10000]) for (const b of [-1, 0, 1]) for (const q of cells.get(key + a + b) ?? []) {
              if (q.id !== t.id && Math.hypot(q.x - p.x, q.z - p.z) < 2.4) hits.push(`${name} ${minute(at)} ${Math.round(p.x)},${Math.round(p.z)} ${q.id % 1000}/${t.id % 1000}`);
            }
            const list = cells.get(key) ?? [];
            list.push({ id: t.id, x: p.x, z: p.z });
            cells.set(key, list);
          }
        }
      }
    }
    expect([...new Set(hits.map((h) => h.split(' ').slice(0, 1).concat(h.split(' ')[3]!).join(' ')))].map((k) => hits.find((h) => h.startsWith(k.split(' ')[0]!) && h.endsWith(k.split(' ')[1]!)))).toEqual([]);
  }, 60_000);

  it('are as long as real units', () => {
    for (const { run } of trainsOf(WEEKDAY / DAY)) {
      expect(run.length).toBe(run.cars * CAR_LENGTH[run.unit]);
      expect(run.cars).toBeGreaterThanOrEqual(2);
      expect(run.cars).toBeLessThanOrEqual(12);
    }
  });
});

describe('running lines', () => {
  it('are smooth: no gap, no kink, no steep place', () => {
    const { routes } = lines(), a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, c = { x: 0, y: 0, z: 0 };
    for (const route of routes.values()) {
      let kink = 0, steep = 0, gap = 0;
      for (let s = 0; s + 20 < route.length; s += 5) {
        route.at(s, a);
        route.at(s + 10, b);
        route.at(s + 20, c);
        gap = Math.max(gap, Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 10));
        steep = Math.max(steep, Math.abs(b.y - a.y) / 10);
        const turn = Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x);
        kink = Math.max(kink, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
      }
      expect(gap, route.name).toBeLessThan(0.4);
      expect(steep, route.name).toBeLessThan(0.08);
      expect(kink, route.name).toBeLessThan(0.14);
    }
  });
});

describe('level crossing', () => {
  const on = meeting(lines());
  it('meets the lines to and from Fareham only', () => {
    expect(on.has('EW')).toBe(true);
    expect(on.has('WE')).toBe(true);
    expect(on.has('H1E')).toBe(false);
  });

  it('is closed for 20 seconds before each train and while the train passes, and opens in between', () => {
    let shut = 0, passed = 0;
    for (let at = 6 * 3600; at < 10 * 3600; at += 5) {
      const now = WEEKDAY + at;
      const closed = closedAt(now, on);
      if (closed) shut++;
      for (const t of trainsAt(now) as Iterable<Train>) {
        const x = on.get(t.run.route.name);
        if (x === undefined) continue;
        const front = stateOf(t, now, fresh()).front, soon = stateOf(t, now + 20, fresh()).front;
        if (soon > x - 5 && front - t.run.length < x + 5) {
          passed++;
          expect(closed).toBe(true);
        }
      }
    }
    expect(passed).toBeGreaterThan(20);
    expect(shut / (4 * 720)).toBeLessThan(0.5);
  });
});

describe('outlines on the tracks', () => {
  it('are hidden, and each of them really stands on a track', () => {
    const points: number[] = [];
    for (const { p, count } of lines().pieces) {
      for (let i = 0; i + 1 < count; i++) {
        const o = i * 3, dx = p[o + 3]! - p[o]!, dz = p[o + 5]! - p[o + 2]!, l = Math.hypot(dx, dz) || 1;
        for (const t of [0, 0.25, 0.5, 0.75]) for (const s of [-1.55, 0, 1.55]) points.push(p[o]! + dx * t - (dz / l) * s, p[o + 2]! + dz * t + (dx / l) * s);
      }
    }
    for (const [name, list] of Object.entries(ON_TRACK)) {
      const region = decodeRegion(readCity(`city/region_${name}.fpb`)), { start, xs, zs } = region.rings;
      const hidden = clearWays(decodeRegion(readCity(`city/region_${name}.fpb`)));
      for (const k of list) {
        expect(hidden.flags[k]! & BUILDING_FLAG.landmark).toBeTruthy();
        expect(region.flags[k]! & (BUILDING_FLAG.estimated | BUILDING_FLAG.outline), `${name} ${k}`).toBeTruthy();
        const ring: number[] = [];
        for (let n = start[k]!; n < start[k + 1]!; n++) ring.push(xs[n]!, zs[n]!);
        let on = false;
        for (let i = 0; i < points.length && !on; i += 2) on = insideRing(ring, points[i]!, points[i + 1]!);
        expect(on, `${name} ${k}`).toBe(true);
      }
    }
  });
});

describe('size and names', () => {
  it('keeps the tables small and free of company names', () => {
    let bytes = 0;
    for (const f of readdirSync('src/rail/tables')) bytes += readFileSync(`src/rail/tables/${f}`).length;
    expect(bytes).toBeLessThan(26_000);
    for (const f of readdirSync('src/rail').filter((q) => q.endsWith('.ts'))) expect(readFileSync(`src/rail/${f}`, 'utf8')).not.toMatch(/Southern|Great Western|Siemens|Bombardier|Network Rail/);
  });
});
