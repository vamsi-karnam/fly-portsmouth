/// <reference types="node" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDING_FLAG, decodeRegion, decodeRoads, ROAD, ROAD_FLAG, type CityStore, type Manifest, type RegionData } from '../src/core/city';
import { readCity } from './city-file';
import { SPAWN } from '../src/core/geo';
import { CATALOGUE } from '../src/landmarks/catalogue';
import footprints from '../src/landmarks/footprints.json';
import haylingFootprints from '../src/landmarks/footprints-hayling.json';
import { CHANGE, frontColour, LAG, LEVEL, levelOf, ROUND } from '../src/landmarks/hues';
import { GROUPS, HAYLING } from '../src/landmarks/index';
import { Kit } from '../src/landmarks/kit';
import { MAX_FAR } from '../src/landmarks/material';
import { TOWER_TOP } from '../src/landmarks/models/gunwharf';
import { StepKit } from '../src/landmarks/step-kit';
import { CityQuery, type Solid } from '../src/world/query';

/** The far forts stand 6.3 km south of the origin, the ridge of Portsdown Hill 6.5 km north, and Black Point on Hayling Island 12 km east. */
const FRAME = { west: -2500, east: 12500, north: -7500, south: 7000 };
const inFrame = (x: number, z: number) => x > FRAME.west && x < FRAME.east && z > FRAME.north && z < FRAME.south;

const groups = await Promise.all([...GROUPS, ...HAYLING].map((g) => g.load()));
const models = groups.flatMap((g) => g.models);
const built = models.map((model) => {
  const lo = new Kit(false, model.x, model.z);
  const hi = new Kit(true, model.x, model.z);
  model.build(lo);
  model.build(hi);
  return { model, lo, hi };
});

// Input for src/landmarks/build_footprints.py.
if (process.env.LANDMARK_SOLIDS) {
  const round = (list: ArrayLike<number>) => Array.from(list, (v) => Math.round(v * 100) / 100);
  writeFileSync(process.env.LANDMARK_SOLIDS, JSON.stringify(built.map(({ model, lo }) => ({
    id: model.id, solids: lo.solids.map((s) => [round(s.xs), round(s.zs), s.bottom, s.top]),
  }))));
}

interface Footprint { id: string; osm: string[]; area?: [number, number][][] }
const replaced = [...footprints, ...haylingFootprints] as unknown as Footprint[];

/** Metres from a point to a solid on the map; 0 inside it. */
function gap(s: Solid, x: number, z: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = s.xs.length - 1; i < s.xs.length; j = i++) {
    const [ax, az, bx, bz] = [s.xs[j]!, s.zs[j]!, s.xs[i]!, s.zs[i]!];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return inside ? 0 : best;
}

describe('catalogue of landmarks', () => {
  it('shows each place with a model, or says why not', () => {
    const ids = new Set(models.map((m) => m.id));
    for (const l of CATALOGUE) {
      if (l.model === null) expect(l.reason, l.id).toBeTruthy();
      else expect(ids.has(l.model), `${l.id} needs the model ${l.model}`).toBe(true);
    }
  });

  it('has each id one time', () => {
    expect(new Set(CATALOGUE.map((l) => l.id)).size).toBe(CATALOGUE.length);
    expect(new Set(models.map((m) => m.id)).size).toBe(models.length);
  });

  it('keeps texts short, links safe and places inside the frame', () => {
    for (const l of CATALOGUE) {
      expect(l.text.length, l.id).toBeGreaterThan(20);
      expect(l.text.length, l.id).toBeLessThanOrEqual(220);
      expect(l.link, l.id).toMatch(/^https:\/\/[^\s]+$/);
      expect(inFrame(l.x, l.z), l.id).toBe(true);
      expect(l.radius, l.id).toBeGreaterThan(20);
    }
  });

  it('puts each place at its model', () => {
    for (const l of CATALOGUE) {
      const hit = built.find((b) => b.model.id === l.model);
      if (!hit) continue;
      const away = Math.hypot(hit.model.x - l.x, hit.model.z - l.z);
      expect(away, l.id).toBeLessThan(Math.max(60, hit.model.size * 2));
    }
  });
});

describe('models of landmarks', () => {
  it('fit in the far mesh', () => {
    expect(models.length).toBeLessThanOrEqual(MAX_FAR);
  });

  it.each(built.map((b) => [b.model.id, b] as const))('%s has sound geometry', (_, { model, lo, hi }) => {
    expect(inFrame(model.x, model.z)).toBe(true);
    for (const kit of [lo, hi, ...hi.movers.map((m) => m.kit)]) {
      expect(kit.pos.every(Number.isFinite)).toBe(true);
      expect(kit.srf.every(Number.isFinite)).toBe(true);
      expect(kit.lamps.every(Number.isFinite)).toBe(true);
      expect(kit.rope.every(Number.isFinite)).toBe(true);
      expect(kit.idx.every((i) => i >= 0 && i < kit.pos.length / 3)).toBe(true);
    }
    const near = hi.triangles + hi.movers.reduce((n, m) => n + m.kit.triangles, 0);
    expect(near).toBeGreaterThan(20);
    expect(near).toBeLessThan(25000);
    expect(lo.triangles).toBeLessThanOrEqual(near);
  });

  it.each(built.map((b) => [b.model.id, b] as const))('%s has solids that the bird can use', (_, { model, lo }) => {
    for (const s of lo.solids) {
      expect(s.xs.length).toBeGreaterThanOrEqual(3);
      expect(s.xs.length).toBe(s.zs.length);
      expect([...Array.from(s.xs), ...Array.from(s.zs), s.bottom, s.top].every(Number.isFinite)).toBe(true);
      expect(s.top).toBeGreaterThan(s.bottom);
      for (let i = 0; i < s.xs.length; i++) expect(Math.hypot(s.xs[i]! - model.x, s.zs[i]! - model.z)).toBeLessThan(400);
    }
  });
});

describe('footprints', () => {
  const city = resolve(process.env.FP_CITY_OUT ?? 'city');

  /** Buildings of the city files that would be drawn although a model stands there. */
  function doubles(): { id: string; x: number; z: number; text: string }[] {
    const land = built.filter((b) => !b.model.floats);
    const found: { id: string; x: number; z: number; text: string }[] = [];
    const files = [city, resolve(city, 'hayling')].filter((dir) => existsSync(resolve(dir, 'manifest.json'))).flatMap((dir) =>
      (JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')) as Manifest).regions.map(({ i, j }) => resolve(dir, `region_${i}_${j}.fpb`)));
    for (const file of files) {
      const r = decodeRegion(readCity(file));
      for (let b = 0; b < r.count; b++) {
        if (r.flags[b]! & BUILDING_FLAG.landmark) continue;
        const from = r.rings.start[b]!, to = r.rings.start[b + 1]!;
        let x = 0, z = 0;
        for (let k = from; k < to; k++) {
          x += r.rings.xs[k]! / (to - from);
          z += r.rings.zs[k]! / (to - from);
        }
        const middle = r.base[b]! + r.eaves[b]! / 2;
        const hit = land.find(({ model, lo }) => Math.hypot(model.x - x, model.z - z) < 400 && lo.solids.some((s) => s.top > middle && s.bottom < middle && gap(s, x, z) === 0));
        if (hit) found.push({ id: hit.model.id, x, z, text: `${hit.model.id}: a building ${r.eaves[b]!.toFixed(1)} m high at ${x.toFixed(0)}, ${z.toFixed(0)}` });
      }
    }
    return found;
  }

  it.runIf(existsSync(resolve(city, 'manifest.json')))('cover every city building that stands in a model', () => {
    const rings = replaced.flatMap((f) => f.area ?? []).map((ring) => ({ xs: ring.map((p) => p[0]), zs: ring.map((p) => p[1]), bottom: 0, top: 1 }));
    expect(doubles().filter(({ x, z }) => !rings.some((ring) => gap(ring, x, z) === 0)).map((d) => d.text)).toEqual([]);
  });

  // tools/citydata/regions.py must leave out what the survey finds inside the "area" outlines.
  it.runIf(existsSync(resolve(city, 'manifest.json')))('leave no second building in the city files', () => {
    expect(doubles().map((d) => d.text)).toEqual([]);
  });

  // The map outline of the Spinnaker Tower is a block of 170 m. As a wall it would close the way between the legs.
  it('take the map building out of the collision too', () => {
    const flat = { terrain: { x0: 0, z0: 0, step: 1, nx: 0, nz: 0, h: [], far: { x0: -9e3, z0: -9e3, step: 9e3, nx: 3, nz: 3, h: new Float32Array(9) } } };
    const world = new CityQuery(flat as unknown as CityStore);
    const one = (flags: number, x: number) => world.addRegion({
      count: 1, rings: { start: [0, 4], xs: [x - 9, x + 9, x + 9, x - 9], zs: [509, 509, 491, 491] },
      base: [1], eaves: [170], rise: [0], roof: [0], ridge: [0], type: [0], flags: [flags],
    } as unknown as RegionData);
    one(0, 500);
    one(BUILDING_FLAG.landmark, 600);
    expect(world.surface(500, 500)).toMatchObject({ y: 171, wall: 0.8 });
    expect(world.surface(700, 500).wall).toBe(0);
    expect(world.surface(600, 500).y, 'src/world/query.ts, addRegion: skip buildings with BUILDING_FLAG.landmark').toBe(0);
  });

  it('lists real OpenStreetMap features, each one time', () => {
    const all = replaced.flatMap((f) => f.osm);
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(id).toMatch(/^(way|relation)\/\d+$/);
  });

  it('belongs to landmarks that have a model', () => {
    const known = new Set([...models.map((m) => m.id), ...CATALOGUE.map((l) => l.id)]);
    for (const f of replaced) expect(known.has(f.id), f.id).toBe(true);
  });
});

describe('Spinnaker Tower', () => {
  const tower = built.find((b) => b.model.id === 'spinnaker-tower')!;
  const near = (x: number, y: number, z: number) =>
    tower.lo.solids.reduce((d, s) => (y > s.bottom - 0.5 && y < s.top + 0.5 ? Math.min(d, gap(s, x, z)) : d), Infinity);

  it('holds the gull at the start', () => {
    const under = tower.lo.solids.filter((s) => gap(s, SPAWN.x, SPAWN.z) === 0).map((s) => s.top);
    expect(Math.max(...under)).toBeCloseTo(TOWER_TOP, 3);
    expect(SPAWN.y).toBeCloseTo(TOWER_TOP, 2);
  });

  it('leaves room to fly between the two shafts', () => {
    // The shafts stand on a line with heading 108.7 degrees; the way through is at right angles to it.
    const way = (18.7 * Math.PI) / 180;
    // The bows cross this gap above 26 m.
    for (const y of [14, 18, 22]) for (let d = -14; d <= 14; d += 0.5) {
      expect(near(tower.model.x + Math.sin(way) * d, y, tower.model.z - Math.cos(way) * d), `height ${y}, ${d} m`).toBeGreaterThan(1);
    }
  });

  it('leaves room to fly through the sail, between the shaft and the bows', () => {
    let widest = 0;
    for (let y = 60; y < 96; y += 0.5) {
      // From the west to the east, at a few distances south of the shaft.
      for (let s = 4; s < 18; s += 0.5) {
        const heading = (199.5 * Math.PI) / 180;
        const [cx, cz] = [tower.model.x + Math.sin(heading) * s, tower.model.z - Math.cos(heading) * s];
        let least = Infinity;
        for (let d = -30; d <= 30; d += 0.5) least = Math.min(least, near(cx - Math.cos(heading) * d, y, cz - Math.sin(heading) * d));
        widest = Math.max(widest, least);
      }
    }
    // The bird needs 0.42 m on each side.
    expect(widest).toBeGreaterThan(1.5);
  });
});

describe('Guildhall Square after dark', () => {
  const at = (t: number) => {
    let rgb: [number, number, number] = [0, 0, 0];
    frontColour(t, { set: (r, g, b) => (rgb = [r, g, b]) });
    return rgb;
  };
  const purple = at(0);
  const seconds = Array.from({ length: Math.ceil(ROUND * 2) }, (_, i) => i / 2);
  const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

  it('starts with purple, and gives purple more time than any other colour', () => {
    expect(purple[2]).toBeGreaterThan(purple[0]);
    expect(purple[0]).toBeGreaterThan(purple[1] * 4);
    expect(at(39)).toEqual(purple);
    expect(at(-LAG)).toEqual(purple);
    // It comes back between the others, and the round closes without a jump.
    for (const t of [120, 220, 320, ROUND, ROUND + 20]) expect(apart(at(t), purple), `second ${t}`).toBeLessThan(1e-9);
    const still = seconds.filter((t) => apart(at(t), purple) < 1e-6).length / 2;
    expect(still / ROUND).toBeGreaterThan(0.38);
  });

  it('changes slowly, with the same amount of light all the time', () => {
    let fastest = 0;
    for (const t of seconds) {
      const now = at(t);
      expect(levelOf(...now), `second ${t}`).toBeCloseTo(LEVEL, 6);
      fastest = Math.max(fastest, apart(at(t + 1 / 60), now) * 60);
    }
    expect(CHANGE).toBeGreaterThanOrEqual(12);
    // Part of full light per second, in the quickest moment.
    expect(fastest).toBeLessThan(0.2);
  });

  it('is never grey, and never plain red or plain green', () => {
    for (const t of seconds) {
      const [r, g, b] = at(t);
      const most = Math.max(r, g, b);
      expect(Math.min(r, g, b) / most, `grey at second ${t}`).toBeLessThan(0.3);
      // Linear light: five times as much red as green and blue is a coral. More than that is an alarm.
      expect(r > 5 * g && r > 5 * b, `red at second ${t}`).toBe(false);
      expect(g > 1.6 * r && g > 1.6 * b, `green at second ${t}`).toBe(false);
    }
  });
});

describe('Charles Dickens', () => {
  const place = CATALOGUE.find((l) => l.id === 'dickens-statue')!;
  const parts = built.find((b) => b.model.id === 'guildhall')!.lo.solids.filter((s) => s.label === 'Charles Dickens');

  it('sits where the postcard says, and is as large as the real statue', () => {
    expect(parts.length).toBeGreaterThan(2);
    const here = parts.filter((s) => gap(s, place.x, place.z) < 0.6);
    expect(here.length).toBe(parts.length);
    const top = Math.max(...parts.map((s) => s.top)), foot = Math.min(...parts.map((s) => s.bottom));
    expect(top - foot).toBeGreaterThan(2.2);
    expect(top - foot).toBeLessThan(2.8);
  });
});

describe('building in small steps', () => {
  const parts = ['pos', 'nor', 'col', 'glo', 'srf', 'idx', 'rope', 'ropeCol', 'lamps'] as const;

  it.each(built.map((b) => [b.model.id, b] as const))('gives the same shapes as in one go: %s', (_, { model, lo, hi }) => {
    for (const whole of [lo, hi]) {
      const kit = new StepKit(whole.hi, model.x, model.z);
      model.build(kit);
      expect(kit.idx.length).toBe(0);
      // No time at all: one call for each step.
      while (!kit.work(0));
      for (const key of parts) expect(kit[key].length === whole[key].length && kit[key].every((v, i) => v === whole[key][i]), key).toBe(true);
      expect(kit.solids).toEqual(whole.solids);
      expect(kit.movers.map(({ x, y, z, yaw, kit: k }) => [x, y, z, yaw, k.idx.length])).toEqual(whole.movers.map(({ x, y, z, yaw, kit: k }) => [x, y, z, yaw, k.idx.length]));
    }
  });
});

describe('streets around the landmarks', () => {
  const cities = [resolve('city'), resolve('city/hayling')].filter((dir) => existsSync(resolve(dir, 'manifest.json')));
  it.each(cities)('no model stands on a road with traffic: %s', (city) => {
    const roads = decodeRoads(readCity(resolve(city, 'roads.fpb')));
    const { start, xs, zs } = roads.lines;
    const foot = new Set<number>([ROAD.pedestrian, ROAD.footway, ROAD.cycleway, ROAD.path, ROAD.steps, ROAD.track, ROAD.rail]);
    // Known since the first models: berths and forecourts with a private drive that ends in them. The superstore stands on legs.
    // The road at Portchester station goes below the railway in reality. It is 437 m outside the area of the game.
    const known = new Set(['port-ferry', 'portsmouth-southsea-station', 'civic-offices', 'fratton-park', 'fratton-superstore', 'portchester-station']);
    // Its columns stand below the road. tests/hayling-landmarks.test.ts measures that they end under the deck.
    known.add('langstone-bridge');
    const others = built.filter((b) => !known.has(b.model.id));
    const bad = new Set<string>();
    for (let e = 0; e < roads.count; e++) {
      if (foot.has(roads.cls[e]!) || roads.flags[e]! & (ROAD_FLAG.noMotor | ROAD_FLAG.tunnel)) continue;
      for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
        const [ax, az, dx, dz] = [xs[k]!, zs[k]!, xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!], long = Math.hypot(dx, dz);
        for (const { model, lo } of others) {
          if (Math.hypot(model.x - ax, model.z - az) > long + 420) continue;
          // The foot of a model: the lowest solids. Roofs and bridges above the road are no obstacle.
          const low = Math.min(...lo.solids.map((s) => s.bottom)) + 4;
          for (const s of lo.solids) if (s.bottom < low && s.top > low - 2) for (let d = 0; d <= long; d += 1.5) {
            const [x, z] = [ax + (dx * d) / long, az + (dz * d) / long];
            if (gap(s, x, z) < roads.width[e]! / 2 - 0.3) bad.add(`${model.id} "${s.label}" on road ${e} at ${x.toFixed(0)}, ${z.toFixed(0)}, ${s.bottom.toFixed(1)} to ${s.top.toFixed(1)}`);
          }
        }
      }
    }
    expect([...bad]).toEqual([]);
  });
});
