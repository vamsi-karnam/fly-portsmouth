/// <reference types="node" />
/** The edges between land and water in the real city: lakes with a level of their own, their banks, and the way to the sea front. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeControls } from '../src/bird/flight';
import { SWIM } from '../src/bird/gull/rest';
import { BirdSim, type SimContext } from '../src/bird/sim';
import { inHayling } from '../src/core/areas';
import { CHUNK_SIZE, decodeGround, decodePlaces, decodeRoads, decodeTerrain } from '../src/core/city';
import { EventBus } from '../src/core/events';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { drawnGrid, triangleHeight } from '../src/world/build/heights';
import { findLakes, lakeMesh, shoresOf } from '../src/world/build/lakes';
import { groundAreas, prepare, typeRaster } from '../src/world/build/prepare';
import { SolidBuffer } from '../src/world/build/solid-buffer';
import { lakeBanks } from '../src/world/build/structures';
import { CityQuery } from '../src/world/query';
import { ownTriangles } from '../src/world/water';
import { readCity } from './city-file';

const CITY = resolve(import.meta.dirname, '../city');
const TIDE = -0.5;

describe.skipIf(!existsSync(resolve(CITY, 'manifest.json')))('land and water', () => {
  const read = (name: string) => readCity<never>(resolve(CITY, name));
  const terrain = decodeTerrain(read('terrain.fpb')), roads = decodeRoads(read('roads.fpb')), ground = decodeGround(read('ground.fpb')), places = decodePlaces(read('places.fpb'));
  const base = { terrain, roads, ground, places } as unknown as Parameters<typeof prepare>[0];
  const p = prepare(base), areas = groundAreas(ground), land = { ...terrain, h: p.land };
  const lakes = findLakes(areas, p.coast, terrain), mesh = lakeMesh(lakes), shores = shoresOf(lakes, areas);
  const world = new CityQuery(base as unknown as ConstructorParameters<typeof CityQuery>[0]);
  world.useGround({ land, bed: p.bed, coast: p.coast, types: typeRaster(base, areas, p.coast), lakes: mesh.rings, deck: p.deck } as unknown as Parameters<CityQuery['useGround']>[0]);
  world.seaLevel = TIDE;

  const gull = () => {
    const events = new EventBus(), log: string[] = [];
    events.on('player:boundary', () => log.push('wind'));
    const sim = new BirdSim({
      world, events, city: null, env: { wind: new Vector3(), gust: 0, cloudCover: 1, sunElevation: 20, rain: 0, tide: TIDE, now: new Date(0) },
      quality: { touch: false }, options: { at: null, yaw: null, debug: false },
      life: { targets: () => [], surfaces: { surfaceAt: () => null }, stats: { people: 0, vehicles: 0, boats: 0 }, bustle: 0, wanted: 0 },
    } as unknown as SimContext);
    sim.update(0, makeControls());
    return { sim, log };
  };

  it('has water on the whole of a lake, also where the survey says that the ground is higher', () => {
    expect(lakes.length).toBeGreaterThan(50);
    // Canoe Lake, and three places in the canal at Gunwharf Quays: the last ones had "ground" above the water.
    for (const [x, z, level] of [[2492, 1690, 2.53], [90, 138, 3.19], [131.7, 131.9, 3.19], [112, 139, 3.19]] as const) {
      const s = world.surface(x, z);
      expect([s.kind, s.y], `${x},${z}`).toEqual(['water', expect.closeTo(level, 1)]);
      const at = new Vector3(x, 0, z), n = new Vector3();
      expect(world.collide(at, 0.4, n)).toBe(true);
      expect(at.y).toBeCloseTo(s.y + 0.4, 3);
    }
  });

  it('has one surface on each lake when Hayling Island joins, although both files know the lakes near the border', () => {
    const there = (name: string) => readCity<never>(resolve(CITY, 'hayling', name));
    const other = { terrain: decodeTerrain(there('terrain.fpb')), roads: decodeRoads(there('roads.fpb')), ground: decodeGround(there('ground.fpb')), places: decodePlaces(there('places.fpb')) } as unknown as Parameters<typeof prepare>[0];
    const more = lakeMesh(findLakes(groundAreas(other.ground), prepare(other).coast, other.terrain));
    /** Levels of all surfaces over a place. */
    const levels = (parts: readonly (readonly [Float32Array, ArrayLike<number>])[], x: number, z: number) => parts.flatMap(([q, index]) => {
      const out: number[] = [];
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
        const d = (m: number, n: number) => (q[n]! - q[m]!) * (z - q[m + 2]!) - (q[n + 2]! - q[m + 2]!) * (x - q[m]!);
        const s = [d(a, b), d(b, c), d(c, a)];
        if (s.every((v) => v > 0) || s.every((v) => v < 0)) out.push(q[a + 1]!);
      }
      return out;
    });
    const raw = [[mesh.position, mesh.index], [more.position, more.index]] as const;
    const joined = [[mesh.position, ownTriangles(mesh, (x, z) => !inHayling(x, z))], [more.position, ownTriangles(more, inHayling)]] as const;
    // The large lake on Sinah Common: with both files there were two surfaces, and the higher one covered the bank.
    expect(levels(raw, 6903.1, 700.7).length).toBe(2);
    expect(levels(joined, 6903.1, 700.7)).toEqual([expect.closeTo(2.54, 1)]);
    let wet = 0;
    for (let x = 4800.3; x < 7600; x += 23) for (let z = -6800.7; z < 1400; z += 29) {
      const n = levels(joined, x, z).length;
      expect(n, `${x},${z}`).toBeLessThan(2);
      wet += n;
    }
    expect(wet).toBeGreaterThan(50);
  });

  it('lets the sea into the broken caisson in Langstone Harbour: the map has a coast line around it', () => {
    const there = (name: string) => readCity<never>(resolve(CITY, 'hayling', name));
    const base = { terrain: decodeTerrain(there('terrain.fpb')), roads: decodeRoads(there('roads.fpb')), ground: decodeGround(there('ground.fpb')), places: decodePlaces(there('places.fpb')) } as unknown as Parameters<typeof prepare>[0];
    const { coast } = prepare(base), { x0, z0, step, nx } = base.terrain;
    for (let x = 5780; x <= 5840; x += step) for (let z = -430; z <= -360; z += step) expect(coast[Math.round((z - z0) / step) * nx + Math.round((x - x0) / step)], `${x},${z}`).toBeLessThan(0);
  });

  it('floats at the level of the lake and not at the level of the sea', () => {
    for (const [x, z] of [[2492, 1690], [112, 139]] as const) {
      const { sim } = gull(), { y } = world.surface(x, z);
      sim.teleport(x, y, z, 0);
      for (let t = 0; t < 5; t += 1 / 60) {
        sim.update(1 / 60, makeControls());
        expect(sim.mode).toBe('floating');
        expect(Math.abs(sim.position.y - y - SWIM)).toBeLessThan(0.05);
      }
    }
    const { sim } = gull();
    sim.teleport(-150, TIDE, 150, 0);
    for (let t = 0; t < 3; t += 1 / 60) sim.update(1 / 60, makeControls());
    expect(sim.mode).toBe('floating');
    expect(Math.abs(sim.position.y - TIDE - SWIM)).toBeLessThan(0.05);
  });

  it('closes the gap between the ground and the water of each lake, at each size of the triangles', () => {
    for (const step of [10, 20]) for (const [k, shore] of shores.entries()) {
      const { area } = lakes[k]!;
      // The highest and the lowest point of the bank in each cell of 2 m.
      let lowest = Infinity;
      const top = new Map<number, number>(), key = (x: number, z: number) => Math.round(x / 2) * 65536 + Math.round(z / 2);
      const ground = new Map<number, ReturnType<typeof drawnGrid>>();
      for (let cx = Math.floor((area.x0 - 9) / CHUNK_SIZE); cx <= Math.floor((area.x1 + 9) / CHUNK_SIZE); cx++) for (let cz = Math.floor((area.z0 - 9) / CHUNK_SIZE); cz <= Math.floor((area.z1 + 9) / CHUNK_SIZE); cz++) {
        const g = drawnGrid(land, cx * CHUNK_SIZE, cz * CHUNK_SIZE, CHUNK_SIZE, step), out = new SolidBuffer();
        ground.set(cx * 65536 + cz, g);
        lakeBanks(out, [shore], cx, cz, (x, z) => triangleHeight(g, x, z));
        const { position, index } = out.build();
        for (let t = 0; t < index.length; t += 3) for (let a = 0; a <= 8; a++) for (let b = 0; a + b <= 8; b++) {
          const c = 8 - a - b, at = (o: number) => (position[index[t]! * 3 + o]! * a + position[index[t + 1]! * 3 + o]! * b + position[index[t + 2]! * 3 + o]! * c) / 8;
          const q = key(at(0), at(2)), y = at(1);
          // Millions of points: one check at the end.
          lowest = Math.min(lowest, y);
          if (y > (top.get(q) ?? -Infinity)) top.set(q, y);
        }
      }
      expect(lowest).toBeGreaterThan(shore.level - 0.36);
      let open = 0, seen = 0;
      for (const line of shore.lines) for (let i = 0; i + 3 < line.length; i += 2) {
        const x = (line[i]! + line[i + 2]!) / 2, z = (line[i + 1]! + line[i + 3]!) / 2;
        const g = ground.get(Math.floor(x / CHUNK_SIZE) * 65536 + Math.floor(z / CHUNK_SIZE))!, y = triangleHeight(g, x, z);
        if (y < shore.level + 0.05) continue;
        seen++;
        let best = -Infinity;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) best = Math.max(best, top.get(key(x + dx * 2, z + dz * 2)) ?? -Infinity);
        // Between two points of the bank the ground can bulge a little.
        if (best < y - 0.2) open++;
      }
      expect(open, `lake ${k} at ${area.x0},${area.z0}, step ${step}, of ${seen}`).toBe(0);
    }
  });

  it('gives the canal between the pavements a stone edge, and the lakes in parks a slope of earth', () => {
    const near = (x: number, z: number) => shores[lakes.findIndex(({ area: a }) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1)]!;
    expect(near(112, 139).stone).toBe(true);
    expect(near(3573, -1288).stone).toBe(false);
  });

  it('lets the gull fly from the city over the sea front and the piers, without a word from the wind', () => {
    for (const x of [600, 900, 1200, 1420, 1700, 2000, 2250, 2700, 3400, 4200]) {
      const { sim, log } = gull();
      sim.teleport(x, 25, x > 3000 ? 1000 : 1500, Math.PI);
      for (let t = 0; t < 60; t += 1 / 30) sim.update(1 / 30, { ...makeControls(), forward: 1 });
      expect(sim.position.z, `from ${x}`).toBeGreaterThan(2200);
      expect(log, `from ${x}`).toEqual([]);
    }
  });

  const FORTS = CATALOGUE.filter((l) => ['spitbank-fort', 'horse-sand-fort', 'no-mans-fort'].includes(l.id));
  const course = (sim: BirdSim, x: number, z: number) => Math.atan2(x - sim.position.x, sim.position.z - z);

  it.each(FORTS.map((l) => [l.id, l] as const))('lets the gull fly to %s from every part of the sea front, and round it', (_, l) => {
    // Old Portsmouth, Clarence Pier, South Parade Pier, Eastney.
    for (const [x, z] of [[-60, 700], [560, 1200], [2250, 1850], [4500, 1100]] as const) {
      const { sim, log } = gull();
      sim.teleport(x, 40, z, Math.atan2(l.x - x, z - l.z));
      const steer = (tx: number, tz: number) => {
        const off = Math.atan2(Math.sin(course(sim, tx, tz) - sim.yaw), Math.cos(course(sim, tx, tz) - sim.yaw));
        sim.update(1 / 30, { ...makeControls(), forward: 1, turn: Math.max(-1, Math.min(1, off * 2)) });
      };
      let t = 0;
      for (; t < 400 && Math.hypot(sim.position.x - l.x, sim.position.z - l.z) > 150; t += 1 / 30) steer(l.x, l.z);
      expect(t, `from ${x},${z}`).toBeLessThan(400);
      for (let k = 1; k <= 12; k++) {
        const a = Math.atan2(x - l.x, l.z - z) + (k * Math.PI) / 6, px = l.x + Math.sin(a) * 200, pz = l.z - Math.cos(a) * 200;
        for (let s = 0; s < 30 && Math.hypot(sim.position.x - px, sim.position.z - pz) > 50; s += 1 / 30) steer(px, pz);
      }
      expect(log, `from ${x},${z}`).toEqual([]);
    }
  });

  it('turns the gull back behind the forts, long before the Isle of Wight and Hayling Island', () => {
    for (const l of FORTS) for (const degrees of [90, 135, 180, 225, 270]) {
      const { sim, log } = gull();
      sim.teleport(l.x, 60, l.z, (degrees * Math.PI) / 180);
      let most = 0;
      for (let t = 0; t < 400 && !log.length; t += 1 / 30) sim.update(1 / 30, { ...makeControls(), forward: 1 });
      expect(log, `${l.id}, ${degrees}`).toEqual(['wind']);
      for (let t = 0; t < 40; t += 1 / 30) {
        sim.update(1 / 30, { ...makeControls(), forward: 1, burst: true });
        const { x, z } = sim.position;
        most = Math.max(most, -world.boundaryDistance(x, z));
        for (let a = 0; a < 8; a++) expect(world.isWater(x + Math.sin(a * 0.785) * 400, z + Math.cos(a * 0.785) * 400) || z < 2600, `${l.id}, ${degrees}: land near ${Math.round(x)},${Math.round(z)}`).toBe(true);
      }
      expect(most, `${l.id}, ${degrees}`).toBeLessThan(330);
    }
  });

  it('has no wind at any landmark of the sea front, and none at the forts', () => {
    const front = CATALOGUE.filter((l) => l.z > 900);
    expect(front.length).toBeGreaterThan(5);
    for (const l of front) {
      const { sim, log } = gull();
      sim.teleport(l.x, 60, l.z, 0);
      for (let t = 0; t < 2; t += 1 / 30) sim.update(1 / 30, makeControls());
      expect(log, l.id).toEqual([]);
    }
  });

  it('still turns the gull back where the city ends on land', () => {
    for (const [x, z] of [[1500, -5600], [3000, -5600]] as const) {
      const { sim, log } = gull();
      sim.teleport(x, 160, z, 0);
      let nearest = Infinity;
      for (let t = 0; t < 60; t += 1 / 30) {
        sim.update(1 / 30, { ...makeControls(), forward: 1 });
        nearest = Math.min(nearest, world.boundaryDistance(sim.position.x, sim.position.z));
      }
      expect(log.length, `from ${x}`).toBeGreaterThan(0);
      expect(nearest).toBeGreaterThan(-15);
    }
  });
});
