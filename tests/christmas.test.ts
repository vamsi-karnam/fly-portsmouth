/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeGround, decodeRegion, decodeRoads, decodeTerrain, decodePlaces, ROAD, ROAD_FLAG, type Manifest, type RegionData } from '../src/core/city';
import { parseContainer } from '../src/core/container';
import { centre } from '../src/festive/christmas/centre';
import { Decor } from '../src/festive/christmas/decor';
import { awake, homeBulbs } from '../src/festive/christmas/homes';
import { showAmount } from '../src/festive/christmas/show';
import { streets } from '../src/festive/christmas/streets';
import { CityFooting } from '../src/life/sim/footing';
import { CHALLENGES } from '../src/ui/challenge-rules';
import { openView, POSTERS, readable } from '../src/ui/poster-rule';
import { insideRing } from '../src/world/build/polygon';
import { groundAreas, prepare, typeRaster } from '../src/world/build/prepare';
import { CityQuery } from '../src/world/query';

const CITY = resolve(import.meta.dirname, '../city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));
const read = <M>(name: string) => {
  const raw = gunzipSync(readFileSync(resolve(CITY, name)));
  return parseContainer<M>(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
};

const PLACES = [...centre, ...streets];
/** Ground of 4 m everywhere, or the real one. */
type Floor = (x: number, z: number) => number;
const make = (place: (typeof PLACES)[number], hi: boolean, floor: Floor = () => 4): Decor => {
  const kit = new Decor(hi, place.x, place.z, (x, z) => floor(x + place.x, z + place.z));
  for (const part of place.parts) part(kit);
  while (!kit.done) kit.work(1000);
  return kit;
};
const lights = (kit: Decor): number => kit.bulbs.length / 10 + [...kit.tags.values(), ...kit.turning.map((t) => t.kit)].reduce((n, k) => n + lights(k), 0);

interface Block { id: string; ring: number[]; bottom: number; top: number; label: string }
const blocks = (floor?: Floor): Block[] => PLACES.flatMap((place) => make(place, false, floor).solids.map((s) => ({
  id: place.id, ring: Array.from(s.xs).flatMap((x, i) => [x, s.zs[i]!]), bottom: s.bottom, top: s.top, label: s.label ?? '',
})));

/** Metres from a point to an outline in plan. 0 inside of it. */
function gap(ring: readonly number[], x: number, z: number): number {
  if (insideRing(ring, x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az, ex, ez] = [ring[j]!, ring[j + 1]!, ring[i]! - ring[j]!, ring[i + 1]! - ring[j + 1]!];
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

describe('Christmas decorations: the shapes', () => {
  it.each(PLACES.map((p) => [p.id, p] as const))('%s has sound shapes, and its lights are in the far version only', (_, place) => {
    const far = make(place, false), near = make(place, true);
    expect(lights(far)).toBeGreaterThan(20);
    expect(lights(far)).toBeLessThan(9000);
    expect(lights(near)).toBe(0);
    for (const kit of [far, near]) {
      expect(kit.pos.every(Number.isFinite)).toBe(true);
      expect(kit.bulbs.every(Number.isFinite)).toBe(true);
      expect(kit.idx.length / 3).toBeLessThan(kit.hi ? 90000 : 9000);
    }
    // Everything is inside the circle that the distance rules use, with some room for strings.
    for (let i = 0; i < far.bulbs.length; i += 10) expect(Math.hypot(far.bulbs[i]!, far.bulbs[i + 2]!)).toBeLessThan(place.size * 1.35);
  });

  it('puts about 1,000 lights on HMS Warrior', () => {
    const n = lights(make(centre.find((p) => p.id === 'hms-warrior')!, false));
    expect(n).toBeGreaterThan(900);
    expect(n).toBeLessThan(1100);
  });

  it('keeps the way of every challenge free', () => {
    const all = blocks();
    for (const c of CHALLENGES) for (const [x, z, y, radius] of [c.start, ...(c.kind === 'rings' ? c.rings : [])]) {
      for (const b of all) if (gap(b.ring, x, z) < radius + 6) expect(`${b.id} ${b.label} ${b.top.toFixed(1)}`).toBe(`nothing below ${c.id} at ${y} m`);
    }
  });

  it('leaves the statues and their visitors in Guildhall Square alone', () => {
    const tent = blocks().filter((b) => b.id === 'guildhall-square');
    expect(tent.length).toBeGreaterThan(0);
    for (const [x, z] of [[1055.8, -139.2], [1099.7, -151]] as const) for (const b of tent) expect(gap(b.ring, x, z)).toBeGreaterThan(5);
  });
});

describe('Christmas decorations: the hours', () => {
  it('plays the light show for some minutes in each full hour of the evening', () => {
    expect(showAmount(15.99)).toBe(0);
    expect(showAmount(16.05)).toBe(1);
    expect(showAmount(16.5)).toBe(0);
    expect(showAmount(20.05)).toBe(1);
    expect(showAmount(23.05)).toBe(0);
    // It fades: no jump between two seconds.
    for (let h = 15.9; h < 22; h += 1 / 3600) expect(Math.abs(showAmount(h + 1 / 3600) - showAmount(h))).toBeLessThan(0.12);
  });

  it('lets the houses go dark one by one late in the evening', () => {
    expect(awake(18)).toBe(1);
    expect(awake(21.9)).toBe(1);
    expect(awake(3)).toBeCloseTo(0.15);
    expect(awake(8)).toBe(1);
    for (let h = 12; h < 36; h += 0.05) expect(Math.abs(awake((h + 0.05) % 24) - awake(h % 24))).toBeLessThan(0.03);
  });
});

describe.skipIf(!hasCity)('Christmas decorations in the real city', () => {
  const manifest = JSON.parse(readFileSync(resolve(CITY, 'manifest.json'), 'utf8')) as Manifest;
  const terrain = decodeTerrain(read('terrain.fpb')), roads = decodeRoads(read('roads.fpb')), ground = decodeGround(read('ground.fpb')), places = decodePlaces(read('places.fpb'));
  const base = { manifest, terrain, roads, ground, places } as unknown as Parameters<typeof prepare>[0];
  const p = prepare(base), query = new CityQuery(base as unknown as ConstructorParameters<typeof CityQuery>[0]);
  query.useGround({ land: { ...terrain, h: p.land }, bed: p.bed, coast: p.coast, types: typeRaster(base, groundAreas(ground), p.coast), lakes: new Float32Array(0), deck: p.deck } as unknown as Parameters<CityQuery['useGround']>[0]);
  query.seaLevel = 0.5;
  const regions: RegionData[] = readdirSync(CITY).filter((f) => /^region_.*\.fpb$/.test(f)).map((f) => decodeRegion(read(f)));
  for (const region of regions) query.addRegion(region);
  const floor: Floor = (x, z) => query.groundHeight(x, z);
  const all = blocks(floor);
  /** The things that stand on the ground, not the wheel in the air or the top of a mast. */
  const low = all.filter((b) => b.id !== 'hms-warrior' && b.bottom < floor(b.ring[0]!, b.ring[1]!) + 2.2);

  /** The ones that a line of some length from this point can touch. */
  const around = (x: number, z: number, reach: number) => low.filter((b) => Math.hypot(b.ring[0]! - x, b.ring[1]! - z) < reach + 50);

  it('stands on no road with traffic', () => {
    const { start, xs, zs } = roads.lines;
    const foot = new Set<number>([ROAD.pedestrian, ROAD.footway, ROAD.cycleway, ROAD.path, ROAD.steps, ROAD.track, ROAD.rail]);
    const bad: string[] = [];
    for (let e = 0; e < roads.count; e++) {
      if (foot.has(roads.cls[e]!) || roads.flags[e]! & (ROAD_FLAG.noMotor | ROAD_FLAG.tunnel)) continue;
      for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
        const [ax, az, dx, dz] = [xs[k]!, zs[k]!, xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!], long = Math.hypot(dx, dz);
        const near = around(ax, az, long);
        for (let s = 0; near.length && s <= long; s += 1) {
          const [x, z] = [ax + (dx * s) / long, az + (dz * s) / long];
          for (const b of near) if (gap(b.ring, x, z) < roads.width[e]! / 2) bad.push(`${b.id} ${b.label} on ${e} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('stands in no building', () => {
    const bad: string[] = [];
    for (const b of low) for (let i = 0; i < b.ring.length; i += 2) {
      const [x, z] = [b.ring[i]!, b.ring[i + 1]!];
      if (query.surface(x, z).kind === 'roof') bad.push(`${b.id} ${b.label} ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });

  it('lets nobody walk through a hut or the marquee', () => {
    const footing = new CityFooting(roads, query), { start, xs, zs } = roads.lines;
    const crossed = new Map<number, string>();
    for (let e = 0; e < roads.count; e++) {
      const lane = Math.max(0, roads.width[e]! / 2 - 0.45);
      for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
        const [ax, az, dx, dz] = [xs[k]!, zs[k]!, xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!], long = Math.hypot(dx, dz);
        const near = around(ax, az, long);
        for (let s = 0; near.length && s <= long; s += 0.7) for (const b of near) {
          if (gap(b.ring, ax + (dx * s) / long, az + (dz * s) / long) < lane && footing.firm(e)) crossed.set(e, `${b.id} ${b.label} at ${(ax + (dx * s) / long).toFixed(1)}, ${(az + (dz * s) / long).toFixed(1)}, lane ${lane.toFixed(1)}`);
        }
      }
    }
    const rink = [...crossed].filter(([, text]) => text.startsWith('guildhall'));
    expect(rink.length).toBeGreaterThan(0);
    footing.close(PLACES.flatMap((q) => (q.shut ? [q.shut] : [])));
    expect([...crossed].filter(([e]) => footing.firm(e)).map(([, text]) => text)).toEqual([]);
    // Without the decorations each way is open again.
    footing.close([]);
    for (const [e] of crossed) expect(footing.firm(e)).toBe(true);
  });

  it('leaves every poster readable', () => {
    for (const poster of POSTERS) {
      const height = 3;
      const y = floor(poster.x, poster.z) + height;
      const near = all.filter((b) => gap(b.ring, poster.x, poster.z) < 30);
      const bare = (x: number, z: number) => query.surface(x, z).y;
      const dressed = (x: number, z: number) => Math.max(bare(x, z), ...near.filter((b) => insideRing(b.ring, x, z)).map((b) => b.top));
      let before = 0, after = 0;
      for (let a = 0; a < 48; a++) for (const d of [5, 8, 12, 16, 20, 24]) for (const up of [0, 3, 7]) {
        const [x, z] = [poster.x + Math.sin((a / 48) * Math.PI * 2) * d, poster.z + Math.cos((a / 48) * Math.PI * 2) * d];
        if (!readable(poster, x, z, up) || bare(x, z) > y + up || !openView([x, y + up, z], [poster.x, y, poster.z], bare)) continue;
        before++;
        if (dressed(x, z) < y + up && openView([x, y + up, z], [poster.x, y, poster.z], dressed)) after++;
      }
      expect(before, poster.id).toBeGreaterThan(5);
      expect(after / before, poster.id).toBeGreaterThan(0.7);
    }
  });

  it('puts the lights of the houses on their fronts', () => {
    let homes = 0;
    const bad: string[] = [];
    for (const data of regions.filter((r) => r.count > 2000).slice(0, 3)) for (let index = 0; index < data.count; index += 37) {
      for (const pick of [0, 5, 37, 180]) {
        const bulbs = homeBulbs(data, { index, unit: 0, pick });
        if (!bulbs.length) continue;
        homes++;
        const { start, xs, zs } = data.rings;
        const ring: number[] = [];
        for (let k = start[index]!; k < start[index + 1]!; k++) ring.push(xs[k]!, zs[k]!);
        for (let i = 0; i < bulbs.length; i += 5) {
          const [x, y, z] = [bulbs[i]!, bulbs[i + 1]!, bulbs[i + 2]!];
          const up = y - data.base[index]!;
          const good = !insideRing(ring, x, z) && gap(ring, x, z) < 0.75 && up > 0.5 && up < Math.max(1.8, data.eaves[index]!) + 0.7;
          if (!good) bad.push(`house ${index} of ${data.i}_${data.j}, look ${pick}, ${up.toFixed(2)} m up`);
        }
      }
    }
    expect(homes).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
