/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeControls } from '../src/bird/flight';
import { BirdSim, type SimContext } from '../src/bird/sim';
import { chunkInHayling, inHayling, livesInHayling, toHayling } from '../src/core/areas';
import { CHUNK_SIZE } from '../src/core/city';
import { EventBus } from '../src/core/events';
import { join, lampsOf, seaMask, type SeaPart } from '../src/world/build/join';
import { LAMP_STRIDE, type LampList } from '../src/world/build/prepare';
import { World } from '../src/world';
import { areaAt } from '../src/ui/areas';
import { CITY, hasCity, streets, type Streets } from './town';

/** Files of a folder with their path below /city. */
const files = (folder = ''): string[] => readdirSync(resolve(CITY, folder), { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? files(`${folder}${f.name}/`) : f.name.endsWith('.tmp') ? [] : [`${folder}${f.name}`]);

describe('the squares of the two areas', () => {
  it('gives each square to one area, and the whole square', () => {
    for (let cx = -12; cx < 28; cx++) for (let cz = -16; cz < 12; cz++) {
      const owner = chunkInHayling(cx, cz);
      for (const [u, v] of [[0.001, 0.001], [0.999, 0.001], [0.001, 0.999], [0.999, 0.999], [0.5, 0.5]] as const) {
        expect(inHayling((cx + u) * CHUNK_SIZE, (cz + v) * CHUNK_SIZE)).toBe(owner);
      }
    }
  });

  it('knows the way to the island', () => {
    expect(toHayling(9000, 0)).toBe(0);
    expect(toHayling(5500, 0)).toBe(0);
    expect(toHayling(4500, 0)).toBe(1000);
    expect(toHayling(5900, -4000)).toBe(100);
    for (let x = -4000; x < 8000; x += 370) for (let z = -7000; z < 6000; z += 410) expect(toHayling(x, z) === 0).toBe(inHayling(x, z));
  });

  it('has Eastney with its people in Portsmouth and the ferry on the other side in Hayling', () => {
    expect(livesInHayling(5440, -100)).toBe(false);
    expect(livesInHayling(5560, 300)).toBe(false);
    expect(livesInHayling(5800, -90)).toBe(true);
    for (let x = 4000; x < 9000; x += 130) for (let z = -7000; z < 3000; z += 170) if (livesInHayling(x, z)) expect(inHayling(x, z)).toBe(true);
  });

  it('has a name for the places on both sides', () => {
    expect(areaAt(5000, 560, false)).toBe('Eastney Point');
    expect(areaAt(5900, 0, false)).toBe('Ferry Point');
    expect(areaAt(9771, 778, false)).toBe('Mengham');
    expect(areaAt(9128, -4885, false)).toBe('Langstone');
    expect(areaAt(6755, -2491, true)).toBe('Langstone Harbour');
    expect(areaAt(11600, -1200, true)).toBe('Chichester Harbour');
    expect(areaAt(7834, 1751, true)).toBe('Hayling Bay');
    expect(areaAt(4300, 1500, true)).toBe('The Solent');
  });
});

describe('one picture for the sea of both areas', () => {
  const part = (x0: number, nx: number, coast: number, bed: number): SeaPart => {
    const nz = 61;
    return { x0, z0: -3200, step: 10, nx, nz, coast: new Float32Array(nx * nz).fill(coast), bed: new Float32Array(nx * nz).fill(bed) };
  };
  const lamp = (...at: [number, number][]): LampList => {
    const data = new Float32Array(at.length * LAMP_STRIDE);
    at.forEach(([x, z], i) => data.set([x, 5, z], i * LAMP_STRIDE));
    return { count: at.length, data, kind: new Uint8Array(at.length) };
  };
  const grid = { x0: 5000, z0: -3100, mpp: 5, w: 240, h: 60 };

  it('takes each place from the area that owns it', () => {
    const a = part(5200, 120, -20, -3), b = part(5300, 150, 12, 1);
    const { mask } = join({ sea: [a, b], lamps: [lamp(), lamp()], grid });
    expect([mask.x0, mask.z0, mask.nx, mask.nz]).toEqual([5200, -3200, 160, 61]);
    const at = (x: number, z: number) => [...mask.data.subarray(((z - mask.z0) / 10 * mask.nx + (x - mask.x0) / 10) * 2).subarray(0, 2)];
    const [one, two] = [a, b].map((s) => [...seaMask(s.coast.subarray(0, 1), s.bed.subarray(0, 1))]);
    expect(at(5490, -2900)).toEqual(one);
    expect(at(5500, -2900)).toEqual(two);
    expect(at(5500, -3100)).toEqual(one);
    expect(at(6000, -3100)).toEqual(two);
  });

  it('lights each lamp once', () => {
    const both = lamp([5450, -3000], [5520, -2950], [5900, -2900]);
    expect(lampsOf(both, false).count).toBe(1);
    expect(lampsOf(both, true).count).toBe(2);
    const sea = [part(5200, 120, 5, 1), part(5300, 150, 5, 1)] as const;
    const twice = join({ sea, lamps: [both, both], grid }).lamps, once = join({ sea, lamps: [lampsOf(both, false), lampsOf(both, true)], grid }).lamps;
    expect(Math.max(...twice)).toBeGreaterThan(0);
    expect(twice).toEqual(once);
  });
});

describe.runIf(hasCity)('the map data', () => {
  it('is small: all areas together', () => {
    const bytes = files().reduce((sum, f) => sum + statSync(resolve(CITY, f)).size, 0);
    // The limit of the project is 1.8 MB. tools/citydata/publish.py stops at the same number.
    expect(bytes).toBeLessThan(1_800_000);
  });

  it('has the same Portsmouth as before Hayling Island', () => {
    const sum = createHash('sha256');
    for (const f of files().filter((name) => !name.includes('/') && name.endsWith('.fpb')).sort()) sum.update(f).update(readFileSync(resolve(CITY, f)));
    // Somebody who builds Portsmouth again on purpose writes the new number here, and looks at src/core/misread.ts too.
    expect(sum.digest('hex')).toBe('8d13518153e2ec605142145af25c0595be86658fca50fb8c0dbebf50f64f7f22');
  });
});

describe.runIf(hasCity)('from Eastney to Hayling Island', () => {
  let city!: Streets, island!: Streets, world!: World;
  beforeAll(() => {
    city = streets([['Eastney', 5300, 200]], undefined, '', World);
    island = streets([['Ferry Point', 5900, 0], ['Sandy Point', 12000, 1300]], undefined, 'hayling');
    world = city.query as World;
  });
  // Without the island the world answers from the files of Portsmouth, as before Hayling Island has loaded.
  const open = (yes: boolean) => void (world.annex = yes ? (island.query as unknown as World['annex']) : null);

  it('has no step in the ground at the line between the files', () => {
    const line: [number, number][] = [];
    for (let z = -3000; z < 3000; z += 10) line.push([5500, z]);
    for (let x = 5500; x < 6000; x += 10) line.push([x, -3000]);
    for (let z = -6000; z < -3000; z += 10) line.push([6000, z]);
    let most = 0, deep = 0;
    open(false);
    for (const [x, z] of line) {
      const a = city.query.groundHeight(x, z), b = island.query.groundHeight(x, z);
      if (a < -5) deep = Math.max(deep, Math.abs(a - b));
      else most = Math.max(most, Math.abs(a - b));
    }
    expect(most).toBeLessThan(0.3);
    // The chart of the deep sea bed is coarse, and nobody sees it.
    expect(deep).toBeLessThan(0.6);
  });

  it('agrees about land and water along the line', () => {
    let other = 0, all = 0;
    open(false);
    for (let z = -2990; z < 2500; z += 10) {
      all++;
      if (city.query.isWater(5500, z) !== island.query.isWater(5500, z)) other++;
    }
    expect(other / all).toBeLessThan(0.01);
  });

  it('has one border round both areas', () => {
    open(true);
    const inside = [[5300, 300], [5500, -100], [5650, -93], [5800, -93], [7000, 800], [9770, 780], [12000, 1300], [10150, -3500], [9000, -4300], [8900, -4800], [6755, -2491], [6000, 1800]] as const;
    for (const [x, z] of inside) expect(world.boundaryDistance(x, z), `${x},${z}`).toBeGreaterThan(0);
    // Thorney Island, Havant, and the open sea stay outside.
    for (const [x, z] of [[13300, -2700], [8757, -6271], [9000, 3600], [13200, 1500]] as const) expect(world.boundaryDistance(x, z), `${x},${z}`).toBeLessThan(0);
  });

  it('lets the gull fly over the harbour mouth and along the island without any wind against it, and back', () => {
    open(true);
    for (const [from, to] of [[[4700, 500], [12000, 1300]], [[12000, 1500], [4700, 500]], [[5200, 300], [9900, -3700]]] as const) {
      const events = new EventBus(), log: string[] = [];
      events.on('player:boundary', () => log.push('wind'));
      const sim = new BirdSim({
        world, events, city: null, env: { wind: new Vector3(), gust: 0, cloudCover: 1, sunElevation: 20, rain: 0, tide: 0.5, now: new Date(0) },
        quality: { touch: false }, options: { at: null, yaw: null, debug: false },
        life: { targets: () => [], surfaces: { surfaceAt: () => null }, stats: { people: 0, vehicles: 0, boats: 0 }, bustle: 0, wanted: 0 },
      } as unknown as SimContext);
      sim.update(0, makeControls());
      const yaw = Math.atan2(to[0] - from[0], -(to[1] - from[1]));
      sim.teleport(from[0], 90, from[1], yaw);
      const before = sim.position.clone();
      let left = Infinity;
      for (let t = 0; t < 700 && left > 250; t += 1 / 30) {
        const { x, z } = sim.position;
        sim.yaw = Math.atan2(to[0] - x, -(to[1] - z));
        sim.update(1 / 30, { ...makeControls(), forward: 1 });
        expect(sim.position.distanceTo(before)).toBeLessThan(3);
        // No need to beat the wings in this test: the way counts, not the height.
        sim.position.y = 90;
        before.copy(sim.position);
        left = Math.hypot(to[0] - sim.position.x, to[1] - sim.position.z);
      }
      expect(left, `to ${to.join()}`).toBeLessThan(250);
      expect(log).toEqual([]);
    }
  });
});
