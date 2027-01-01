/** The real streets for the tests of traffic and people: the city as the game knows it, without any drawing. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeGround, decodePlaces, decodeRegion, decodeRoads, decodeTerrain, type Manifest, type RegionData } from '../src/core/city';
import { clearWays } from '../src/core/misread';
import { CityFooting } from '../src/life/sim/footing';
import { Network } from '../src/life/sim/network';
import { ALONE, type Part } from '../src/life/sim/part';
import { People } from '../src/life/sim/people';
import { Spots } from '../src/life/sim/spots';
import { Traffic } from '../src/life/sim/traffic';
import { Walkways } from '../src/life/sim/walkways';
import { roadTopology } from '../src/world/build/markings';
import { groundAreas, prepare, typeRaster } from '../src/world/build/prepare';
import { markRamps } from '../src/world/build/railway';
import { CityQuery, type Solid } from '../src/world/query';
import { readCity } from './city-file';

export const CITY = resolve(import.meta.dirname, '../city');
export const hasCity = existsSync(resolve(CITY, 'manifest.json'));

/**
 * The streets, and the houses near some places [name, x, z], or all houses. "solids" are the walls of the landmarks.
 * "folder" is the place of the files below /city: 'hayling' for Hayling Island. "Query" is the class that answers.
 * The last one is the part of the world that it belongs to.
 */
export function streets(near: readonly (readonly [string, number, number])[] | null, solids: (query: CityQuery) => readonly Solid[] = () => [], folder = '', Query: new (...args: ConstructorParameters<typeof CityQuery>) => CityQuery = CityQuery, { beyond, seaside }: Partial<Part> = {}) {
  const files = resolve(CITY, folder);
  const read = <M>(name: string) => readCity<M>(resolve(files, name));
  const manifest = JSON.parse(readFileSync(resolve(files, 'manifest.json'), 'utf8')) as Manifest;
  const terrain = decodeTerrain(read('terrain.fpb')), roads = decodeRoads(read('roads.fpb')), ground = decodeGround(read('ground.fpb')), places = decodePlaces(read('places.fpb'));
  markRamps(roads, terrain);
  const base = { manifest, terrain, roads, ground, places } as unknown as Parameters<typeof prepare>[0];
  const p = prepare(base), query = new Query(base as unknown as ConstructorParameters<typeof CityQuery>[0]);
  query.useGround({ land: { ...terrain, h: p.land }, bed: p.bed, coast: p.coast, types: typeRaster(base, groundAreas(ground), p.coast), lakes: new Float32Array(0), deck: p.deck } as unknown as Parameters<CityQuery['useGround']>[0]);
  query.seaLevel = 0.5;
  const regions: RegionData[] = [];
  for (const file of readdirSync(files)) {
    if (!/^region_-?\d+_-?\d+\.fpb$/.test(file)) continue;
    const region: RegionData = clearWays(decodeRegion(read(file)));
    const { start, xs, zs } = region.rings;
    let close = !near;
    for (let i = 0; i < region.count && !close; i += 5) close = near!.some(([, x, z]) => Math.hypot(xs[start[i]!]! - x, zs[start[i]!]! - z) < 420);
    if (!close) continue;
    query.addRegion(region);
    regions.push(region);
  }
  const extra = solids(query);
  for (const s of extra) query.addSolid(s);
  const net = new Network(roads, roadTopology(roads), places, { height: (x, z) => query.groundHeight(x, z), road: (e, a) => query.roadHeight(e, a) }, beyond);
  for (const _ of net.prepare());
  const footing = new CityFooting(roads, query), ways = new Walkways(net, places, seaside);
  for (const _ of ways.prepare());
  ways.use({ walls: footing.walls, height: (e, at, x, z) => footing.height(e, at, x, z, 1e3), dry: (x, z) => !query.isWater(x, z) });
  return { roads, ground, places, query, net, ways, regions, solids: extra };
}
export type Streets = ReturnType<typeof streets>;

const last = new WeakMap<Network, Traffic>();

/** Traffic and people of one place, as the game runs them. The vehicles of the last town leave the streets first. */
export function town({ roads, ground, places, query, net, ways }: Streets, seed: number, part: Part = ALONE) {
  last.get(net)?.clear();
  const traffic = new Traffic(net, seed, part), footing = new CityFooting(roads, query);
  last.set(net, traffic);
  for (const _ of traffic.prepare());
  const spots = new Spots(ways, places, { height: (x, z) => query.groundHeight(x, z), type: (x, z) => query.groundType(x, z), tide: () => query.seaLevel, free: (x, z, room) => footing.free(x, z, room) });
  for (const _ of spots.prepare(ground));
  const people = new People(ways, spots, traffic, footing, seed, part);
  traffic.walkers = people.onRoad;
  traffic.onBus = (v, stop) => people.bus(v, stop);
  return { traffic, people, footing, spots };
}
