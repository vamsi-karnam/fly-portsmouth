/// <reference types="node" />
/** The gull on foot in the real city: from many places it walks, turns and runs with the arrow keys for a while. */
import { describe, expect, it } from 'vitest';
import { makeControls } from '../src/bird/flight';
import { STAND } from '../src/bird/gull/rest';
import { BirdSim, type SimContext } from '../src/bird/sim';
import { BUILDING, BUILDING_FLAG } from '../src/core/city';
import { EventBus } from '../src/core/events';
import { Rng } from '../src/core/rng';
import type { GameContext } from '../src/core/contracts';
import { Bed } from '../src/rail/bed';
import { lines } from '../src/rail/line';
import { insideRing } from '../src/world/build/polygon';
import { inCrossing } from '../src/world/build/railway';
import type { Solid } from '../src/world/query';
import { hasCity, streets, type Streets } from './town';

const PLACES = [
  ['The Hard', 100, -120], ['Gunwharf Quays', 20, 80], ['Old Portsmouth', 120, 700], ['Commercial Road', 1331, -737], ['Southsea terraces', 1900, 1050],
  ['South Parade', 2255, 1800], ['Clarence Pier', 480, 1150], ['Fratton station', 2412, -72], ['Hilsea station', 2700, -4000], ['Cosham', 2721, -5127], ['Port Solent', 200, -5400], ['Milton', 3500, 500],
] as const;

describe.runIf(hasCity)('the gull on foot', () => {
  const city: Streets = hasCity ? streets(PLACES) : (null as unknown as Streets);
  if (hasCity) {
    const { query } = city;
    const world = { groundHeight: (x: number, z: number) => query.groundHeight(x, z), surface: (x: number, z: number, y: number) => query.surface(x, z, y), addSolid: (s: Solid) => query.addSolid(s) };
    for (const _ of new Bed(lines(), inCrossing).build({ world } as unknown as GameContext));
  }

  /** The houses by squares of 25 m: this list is its own, so it does not trust the code that it checks. */
  const houses = new Map<string, { ring: number[]; top: number; name: string }[]>();
  if (hasCity) {
    for (const r of city.regions) {
      const { start, xs, zs } = r.rings;
      for (let k = 0; k < r.count; k++) {
        if (r.flags[k]! & BUILDING_FLAG.landmark || r.type[k] === BUILDING.canopy) continue;
        const ring: number[] = [], squares = new Set<string>();
        let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (let n = start[k]!; n < start[k + 1]!; n++) {
          ring.push(xs[n]!, zs[n]!);
          [x0, x1, z0, z1] = [Math.min(x0, xs[n]!), Math.max(x1, xs[n]!), Math.min(z0, zs[n]!), Math.max(z1, zs[n]!)];
        }
        for (let a = Math.floor(x0 / 25); a <= x1 / 25; a++) for (let b = Math.floor(z0 / 25); b <= z1 / 25; b++) squares.add(`${a},${b}`);
        const house = { ring, top: r.base[k]! + Math.max(1.8, r.eaves[k]!), name: `${r.i},${r.j},${k}` };
        for (const key of squares) houses.set(key, [...(houses.get(key) ?? []), house]);
      }
    }
  }
  /** The house whose walls are around a point at this height. */
  const within = (x: number, y: number, z: number): string | undefined =>
    houses.get(`${Math.floor(x / 25)},${Math.floor(z / 25)}`)?.find((h) => y < h.top - 0.4 && insideRing(h.ring, x, z))?.name;

  it.each(PLACES)('%s: walks on everything, into no wall, and never falls or sinks', (_, x0, z0) => {
    const { query } = city, rng = new Rng(9), faults: string[] = [], modes = new Set<string>();
    let far = 0, birds = 0, stuck = 0;
    for (let n = 0; n < 40; n++) {
      const x = x0 + rng.range(-160, 160), z = z0 + rng.range(-160, 160), top = query.surface(x, z);
      if (query.boundaryDistance(x, z) < 60) continue;
      const context = {
        world: query, city: null, events: new EventBus(), quality: { touch: false }, options: { at: [x, top.y, z], yaw: rng.range(0, 360), debug: false },
        env: { wind: { x: 0, y: 0, z: 0 }, gust: 0, cloudCover: 1, sunElevation: 20, rain: 0, tide: query.seaLevel, now: new Date(0) },
        life: { targets: () => [], vehicles: [], boats: [], surfaces: { surfaceAt: () => null }, stats: {}, bustle: 0, wanted: 0 },
      } as unknown as SimContext;
      const sim = new BirdSim(context), c = makeControls(), p = sim.position;
      sim.update(0, c);
      // A few of them stand in a gap where the body does not fit. The rest is a fair start.
      if (within(p.x, p.y, p.z)) continue;
      birds++;
      let way = 0;
      for (let i = 0; i < 60 * 14; i++) {
        if (i % 90 === 0) {
          c.walk = i < 30 ? 0 : rng.chance(0.85) ? 1 : -1;
          c.turn = rng.pick([0, 0, 0, 1, -1]);
          c.burst = rng.chance(0.3);
        }
        const [ax, ay, az] = [p.x, p.y, p.z];
        sim.update(1 / 60, c);
        way += Math.hypot(p.x - ax, p.z - az);
        modes.add(sim.mode);
        const at = `${n} after ${(i / 60).toFixed(1)} s at ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} from ${x.toFixed(1)}, ${z.toFixed(1)}`;
        if (Math.hypot(p.x - ax, p.z - az) > 0.2 || Math.abs(p.y - ay) > 0.45) faults.push(`jumps ${at}`);
        if (sim.mode === 'perched') {
          const { y } = query.surface(p.x, p.z, p.y - STAND + 0.36);
          if (p.y - STAND - y > 0.52 || y - (p.y - STAND) > 0.37) faults.push(`off the ground by ${(p.y - STAND - y).toFixed(2)} ${at}`);
        } else if (sim.mode === 'flying' && !(sim.landing > 0)) faults.push(`flies ${at}`);
        if (i % 20 === 0) {
          const house = within(p.x, p.y, p.z);
          if (house) faults.push(`inside ${house} ${at}`);
        }
        if (faults.length > 3) break;
      }
      far += way;
      if (way < 2) stuck++;
    }
    expect(faults).toEqual([]);
    expect(birds).toBeGreaterThan(15);
    expect(far / birds).toBeGreaterThan(6);
    expect(stuck / birds).toBeLessThan(0.15);
    expect(modes).toContain('perched');
  }, 60_000);
});
