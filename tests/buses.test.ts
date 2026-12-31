import { beforeAll, describe, expect, it } from 'vitest';
import { busRate, ROUTES } from '../src/life/sim/routes';
import type { Conditions } from '../src/life/sim/demand';
import type { Vehicle } from '../src/life/sim/traffic';
import { hasCity, streets, town, type Streets } from './town';

const PLACES: [string, number, number][] = [['Commercial Road', 1331, -737], ['The Hard', 60, -190], ['Guildhall', 1060, -110], ['Fratton', 2130, -300], ['Cosham', 2700, -5500], ['North End', 2000, -2400], ['Albert Road', 2200, 1000]];
const at = (hours: number): Conditions => ({ hours, weekday: 3, rain: 0, temperature: 12, cloud: 0.3, wind: 3, daylight: hours > 6 && hours < 19 ? 1 : 0 });
const isBus = (v: Vehicle) => v.info.carrier === 'bus';

describe.skipIf(!hasCity)('buses', () => {
  let city: Streets;
  beforeAll(() => {
    city = streets(PLACES);
    town(city, 1);
  }, 60000);

  it('every route is a closed round of streets that a bus can drive', () => {
    const { net } = city, faults: string[] = [];
    for (const r of ROUTES) {
      expect(r.round.length, `${r.number}`).toBeGreaterThan(60);
      expect(r.turn).toBeGreaterThan(20);
      expect(r.turn).toBeLessThan(r.round.length - 10);
      r.round.forEach((id, i) => {
        const link = net.links[id]!, next = r.round[(i + 1) % r.round.length]!;
        net.build(net.junctions[link.junctionOut]!);
        const lanes = Array.from({ length: link.lanes }, (_, k) => net.lane(link, k));
        if (!lanes.some((l) => l.next.some((c) => c.to!.link!.id === next))) faults.push(`${r.number}: ${id} to ${next}`);
      });
    }
    expect(faults).toEqual([]);
  });

  it('follows the hours of the timetable', () => {
    for (const r of ROUTES) {
      expect(busRate(r, 3)).toBe(0);
      expect(busRate(r, 23.9)).toBe(0);
      expect(busRate(r, 12)).toBeGreaterThan(busRate(r, 21));
      expect(busRate(r, 21)).toBeGreaterThan(0);
    }
  });

  it('a player meets one soon on every main road by day, fewer in the evening and none at night', () => {
    const report: string[] = [];
    for (const [name, x, z] of PLACES) {
      const count = [12, 21, 3].map((hours) => {
        const { traffic } = town(city, 7), c = at(hours), viewer = { x, z, sees: (a: number, b: number) => Math.hypot(a - x, b - z) < 90 && b < z };
        traffic.populate(viewer, 320, 52, c, 0, Infinity);
        let first = Infinity, sum = 0;
        for (let i = 0; i < 30 * 60; i++) {
          traffic.populate(viewer, 320, 52, c, 1 / 30);
          traffic.step(1 / 30);
          const buses = traffic.vehicles.filter(isBus);
          sum += buses.length / 1800;
          if (first > i && buses.some((v) => Math.hypot(v.pose.x - x, v.pose.z - z) < 130)) first = i;
        }
        return { first: first / 30, sum };
      });
      const [day, evening, night] = count as [(typeof count)[0], (typeof count)[0], (typeof count)[0]];
      if (day.first > 40 || day.sum > 4.5 || evening.sum > 2.2 || night.sum > 0) report.push(`${name}: ${JSON.stringify(count)}`);
    }
    expect(report).toEqual([]);
  }, 60000);

  it('keep to their round, stop at the stops, let people on and off, and touch no wall', () => {
    let stops = 0, longest = 0;
    const all = new Set<string>(), astray = new Set<string>();
    const faults = new Set<string>();
    for (const [name, x, z] of PLACES) {
      const { traffic, people, footing } = town(city, 3), c = at(12), viewer = { x, z, sees: () => false };
      traffic.onBus = (v, stop, open) => {
        if (open) stops++;
        if (v.v > 0.35) faults.add(`${name}: open doors at speed`);
        if (v.track.lane > 0) faults.add(`${name}: open doors in the middle of the road`);
        people.bus(v, stop);
      };
      traffic.populate(viewer, 320, 52, c, 0, Infinity);
      for (let i = 0; i < 30 * 60; i++) {
        traffic.populate(viewer, 320, 52, c, 1 / 30);
        traffic.step(1 / 30);
        for (const v of traffic.vehicles) if (isBus(v) && Math.hypot(v.pose.x - v.last.x, v.pose.z - v.last.z) > v.v / 30 + 0.12) faults.add(`${name}: ${v.line!.number} jumps`);
        if (i % 3) continue;
        for (const v of traffic.vehicles) {
          if (!isBus(v)) continue;
          longest = Math.max(longest, v.dwell > 0 || v.why === 'signal' ? 0 : v.still);
          const { round } = v.line!;
          all.add(name + v.id);
          if (v.astray) astray.add(name + v.id);
          else if (v.track.link && !round.includes(v.track.link.id)) faults.add(`${name}: ${v.line!.number} off its round`);
          const { x: px, y, z: pz, yaw } = v.pose, s = Math.sin(yaw), k = Math.cos(yaw);
          // The map has some houses that stand on the road itself. There no vehicle can keep away from them.
          const free = (a: number) => footing.walls.gap(px + (s * a * v.info.length) / 2, y + 1, pz - (k * a * v.info.length) / 2) > 0.95;
          if (free(-1) && free(0) && free(1)) for (const a of [-1, 0, 1]) for (const b of [-1, 1]) {
            const f = (a * v.info.length) / 2, w = (b * v.info.width) / 2;
            if (footing.walls.gap(px + s * f + k * w, y + 1, pz - k * f + s * w) < -0.35) faults.add(`${name}: ${v.line!.number} in a wall at ${px.toFixed(0)},${pz.toFixed(0)}`);
          }
        }
      }
    }
    expect([...faults]).toEqual([]);
    // In the wrong lane a bus may take another street. That is rare.
    expect(all.size).toBeGreaterThan(12);
    expect(astray.size).toBeLessThan(2);
    expect(stops).toBeGreaterThan(10);
    expect(longest).toBeLessThan(60);
  }, 60000);
});
