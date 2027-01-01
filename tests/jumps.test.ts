/// <reference types="node" />
/**
 * "Fly there" for every landmark, in the real city with all models: the gull jumps, flies on without a key, and the postcard
 * must come. With JUMPS=<file> this file also searches good places and writes src/ui/jumps.json.
 * Here are the landmarks of Portsmouth. Those of Hayling Island fly in tests/hayling-landmarks-jumps.test.ts, with the files of the island.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BirdCamera } from '../src/bird/camera';
import { makeControls } from '../src/bird/flight';
import { BirdSim, type SimContext } from '../src/bird/sim';
import { decodeGround, decodePlaces, decodeRegion, decodeRoads, decodeTerrain, type Manifest } from '../src/core/city';
import type { SurfaceHit } from '../src/core/contracts';
import { EventBus } from '../src/core/events';
import { inHayling } from '../src/core/areas';
import { CATALOGUE, type LandmarkInfo } from '../src/landmarks/catalogue';
import { GROUPS } from '../src/landmarks/index';
import { Kit } from '../src/landmarks/kit';
import JUMPS from '../src/ui/jumps.json';
import { Look } from '../src/ui/postcard-rule';
import { Target } from '../src/ui/sight';
import { knownJump, placeAt, type Jump } from '../src/ui/travel';
import { groundAreas, prepare, typeRaster } from '../src/world/build/prepare';
import { CityQuery } from '../src/world/query';
import { readCity } from './city-file';

const CITY = resolve('city');
const TIDE = 0.5;
/** Width to height of the window and its field of view, as src/main.ts sets it: a desk, a phone on its side, a phone upright. */
const SCREENS = [[16 / 9, 62], [844 / 390, 54], [390 / 844, 82]] as const;
/** Time for the card after the jump, seconds. */
const PATIENCE = 3.5;

const read = (name: string) => readCity<never>(resolve(CITY, name));

/** The city with its trees: they stop no bird, but nobody sees a landmark through a crown. */
class Leafy extends CityQuery {
  private readonly trees = new Map<number, number[]>();
  /** Set while somebody looks, and not while somebody flies. */
  leaves = false;

  plant(x: number, z: number, height: number): void {
    const key = Math.floor(x / 16) * 4096 + Math.floor(z / 16), top = this.groundHeight(x, z) + height * 0.95;
    (this.trees.get(key) ?? this.trees.set(key, []).get(key)!).push(x, z, (height * 0.3) ** 2, top);
  }

  override surface(x: number, z: number, maxY = Infinity): SurfaceHit {
    const hit = super.surface(x, z, maxY);
    if (this.leaves) for (let i = Math.floor(x / 16) - 1; i <= x / 16 + 1; i++) for (let j = Math.floor(z / 16) - 1; j <= z / 16 + 1; j++) {
      const list = this.trees.get(i * 4096 + j);
      if (list) for (let k = 0; k < list.length; k += 4) {
        if ((list[k]! - x) ** 2 + (list[k + 1]! - z) ** 2 < list[k + 2]! && list[k + 3]! > hit.y && list[k + 3]! <= maxY) hit.y = list[k + 3]!;
      }
    }
    return hit;
  }
}

async function wholeCity(): Promise<Leafy> {
  const manifest = JSON.parse(readFileSync(resolve(CITY, 'manifest.json'), 'utf8')) as Manifest;
  const terrain = decodeTerrain(read('terrain.fpb')), roads = decodeRoads(read('roads.fpb')), ground = decodeGround(read('ground.fpb')), places = decodePlaces(read('places.fpb'));
  const base = { manifest, terrain, roads, ground, places } as unknown as Parameters<typeof prepare>[0];
  const p = prepare(base), query = new Leafy(base as unknown as ConstructorParameters<typeof CityQuery>[0]);
  query.useGround({ land: { ...terrain, h: p.land }, bed: p.bed, coast: p.coast, types: typeRaster(base, groundAreas(ground), p.coast), lakes: new Float32Array(0), deck: p.deck } as unknown as Parameters<CityQuery['useGround']>[0]);
  query.seaLevel = TIDE;
  for (const file of readdirSync(CITY)) {
    if (!/^region_.*\.fpb$/.test(file)) continue;
    const region = decodeRegion(read(file)), { trees } = region;
    query.addRegion(region);
    for (let k = 0; k < trees.count; k++) query.plant(trees.x[k]!, trees.z[k]!, trees.height[k]!);
  }
  for (const { models } of await Promise.all(GROUPS.map((g) => g.load()))) for (const model of models) {
    const kit = new Kit(false, model.x, model.z);
    model.build(kit);
    for (const solid of kit.solids) query.addSolid(solid);
  }
  return query;
}

interface Result {
  /** Seconds to the card, or null when none came. */
  card: number | null;
  /** Why the flight was bad, or null. */
  trouble: string | null;
  /** Height of the middle of the landmark on the screen, and share of the screen that it fills. */
  sy: number;
  size: number;
}

/** One jump and the flight after it, without a key. */
function fly(world: Leafy, l: LandmarkInfo, jump: Jump, [aspect, fov]: readonly [number, number], whole = true): Result {
  const events = new EventBus();
  const ctx = {
    world, events, city: null, env: { wind: new Vector3(), gust: 0, cloudCover: 1, sunElevation: 20, rain: 0, tide: TIDE, now: new Date(0) },
    quality: { touch: false }, options: { at: null, yaw: null, debug: false },
    life: { targets: () => [], surfaces: { surfaceAt: () => null }, stats: { people: 0, vehicles: 0, boats: 0 }, bustle: 0, wanted: 0 },
  } as unknown as SimContext;
  const result: Result = { card: null, trouble: null, sy: 0, size: 0 };
  if (world.surface(jump.x, jump.z).y > jump.y - 3) return { ...result, trouble: 'starts in or on a building' };
  events.on('player:boundary', () => (result.trouble ??= 'the wind turns the gull away'));
  const sim = new BirdSim(ctx), camera = new PerspectiveCamera(fov, aspect, 0.1, 9000), rig = new BirdCamera(camera), look = new Look(), target = new Target(l, world);
  const still = makeControls(), free = { yaw: 0, pitch: 0, zoom: 1 };
  sim.update(0, still);
  sim.teleport(jump.x, jump.y, jump.z, jump.yaw);
  rig.cut();
  const dt = 1 / 30;
  for (let frame = 1; frame <= PATIENCE / dt; frame++) {
    sim.update(dt, still);
    rig.update(dt, sim, 'third', world, free, true, false);
    if (sim.mode !== 'flying') result.trouble ??= `the gull is ${sim.mode}`;
    if (result.trouble) break;
    if (frame % 8) continue;
    const sight = target.look(sim.position, camera, TIDE);
    world.leaves = true;
    const seen = result.card === null && look.step(8 * dt, sight ? [sight] : []);
    world.leaves = false;
    if (seen) {
      result.card = frame * dt;
      result.sy = sight!.sy;
      result.size = target.metres / (2 * camera.position.distanceTo(new Vector3(l.x, target.y0, l.z)) * Math.tan((camera.fov * Math.PI) / 360));
      if (!whole) break;
    }
  }
  return result;
}

const good = (r: Result): boolean => r.card !== null && r.trouble === null;

const HERE = CATALOGUE.filter((l) => !inHayling(l.x, l.z));

describe.skipIf(!existsSync(resolve(CITY, 'manifest.json')))('fly there', async () => {
  const world = await wholeCity();

  it.runIf(process.env.JUMPS)('searches a good place for each landmark', () => {
    const rows: string[] = [];
    const only = process.env.ONLY?.split(',');
    for (const l of HERE.filter((c) => !only || only.includes(c.id))) {
      const target = new Target(l, world), { x, z } = l;
      target.look(l, new PerspectiveCamera(), TIDE);
      const outside = Math.max(0, -world.boundaryDistance(x, z));
      const aways = [24, 30, 37, 45, 60, 80, 105, 135, 170, 210, 260, 320, 400].filter((a) => a < target.radius && a > outside * 0.7 && a < Math.max(200, target.y1 * 2.4) + outside * 1.3);
      let best = { score: -Infinity, away: 0, y: 0, free: 0 };
      for (const away of aways) for (const y of new Set([6, 14, 24, 36, 50, 66].flatMap((up) => [target.y0 + up, target.y1 + up, target.y1 * 0.6 + up].map(Math.round)))) {
        if (y > 175 || y - target.y0 > away * 0.9 + 10) continue;
        let free = 0, count = 0, sum = 0;
        for (let d = 0; d < 16; d++) {
          const jump = placeAt(l, away, y, d), r = fly(world, l, jump, SCREENS[0], false);
          if (!good(r)) continue;
          free |= 1 << d;
          count++;
          // A picture that is well filled, with the landmark near the middle of the screen.
          sum += -2 * Math.abs(r.sy + 0.1) - Math.abs(Math.log(r.size / 0.55));
        }
        const score = count ? sum / count + Math.min(count, 8) * 0.3 : -Infinity;
        if (score > best.score) best = { score, away, y, free };
      }
      // The two kinds of phone take away a few directions more.
      for (let d = 0; d < 16; d++) {
        if ((best.free >> d) & 1 && !SCREENS.every((s) => good(fly(world, l, placeAt(l, best.away, best.y, d), s)))) best.free &= ~(1 << d);
      }
      rows.push(`  "${l.id}": [${best.away}, ${best.y}, ${best.free}]`);
      console.log(l.id, best.away, best.y, best.free.toString(2).padStart(16, '0'), best.score.toFixed(2));
    }
    // The search does not touch the rows of the island.
    if (!only) for (const l of CATALOGUE) if (!HERE.includes(l)) rows.push(`  "${l.id}": [${(JUMPS as Record<string, number[]>)[l.id]!.join(', ')}]`);
    writeFileSync(process.env.JUMPS!, `{\n${rows.join(',\n')}\n}\n`);
  }, 3_600_000);

  it('has a place for each landmark, and no place too many', () => {
    expect(Object.keys(JUMPS).sort()).toEqual(CATALOGUE.map((l) => l.id).sort());
  });

  it.each(HERE.map((l) => [l.id, l] as const))('brings the postcard of %s, from every free side', (_, l) => {
    const seen = new Set<string>();
    for (let d = 0; d < 16; d++) {
      const { x, z } = placeAt(l, 5000, 0, d), jump = knownJump(l, { x, z })!;
      expect(jump, 'no free side').not.toBeNull();
      const key = `${jump.x.toFixed(1)} ${jump.z.toFixed(1)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // The search proves each side on each screen. Here each side has its turn on one of the phones too.
      for (const screen of [SCREENS[0], SCREENS[1 + (seen.size % 2)]!]) {
        const r = fly(world, l, jump, screen);
        expect(r.trouble, `from ${key}`).toBeNull();
        expect(r.card, `no card from ${key} on a screen of ${screen[0].toFixed(2)}`).not.toBeNull();
      }
    }
  });

  // The arrow on the map leads the player here from any side. The long hull of the carrier must not hide its own islands.
  it.each(['naval-base', 'hms-warrior', 'storehouses', 'lakeside'])('shows %s on the way in, low over the roofs, from each side', (id) => {
    const l = CATALOGUE.find((c) => c.id === id)!, no: string[] = [];
    for (const [name, d] of [['north', 0], ['east', 4], ['south', 8], ['west', 12]] as const) {
      const found = [340, 280, 220, 160].filter((away) => away < l.radius).some((away) => fly(world, l, placeAt(l, away, 35, d), SCREENS[0], false).card !== null);
      if (!found) no.push(name);
    }
    expect(no).toEqual([]);
  });
});
