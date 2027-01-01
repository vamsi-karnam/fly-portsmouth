/** The land and the sea of Hayling Island for the tests of the shore: the survey as the game knows it, without any drawing. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeGround, decodePlaces, decodeRoads, decodeTerrain } from '../src/core/city';
import { findLakes, lakeMesh } from '../src/world/build/lakes';
import { groundAreas, prepare, typeRaster } from '../src/world/build/prepare';
import { CityQuery } from '../src/world/query';
import { readCity } from './city-file';

const CITY = resolve(import.meta.dirname, '../city/hayling');
export const hasHayling = existsSync(resolve(CITY, 'manifest.json'));

export function haylingWorld(): CityQuery {
  const read = (name: string) => readCity<never>(resolve(CITY, name));
  const terrain = decodeTerrain(read('terrain.fpb')), roads = decodeRoads(read('roads.fpb')), ground = decodeGround(read('ground.fpb')), places = decodePlaces(read('places.fpb'));
  const base = { terrain, roads, ground, places } as unknown as Parameters<typeof prepare>[0];
  const p = prepare(base), areas = groundAreas(ground);
  const world = new CityQuery(base as unknown as ConstructorParameters<typeof CityQuery>[0]);
  world.useGround({ land: { ...terrain, h: p.land }, bed: p.bed, coast: p.coast, types: typeRaster(base, areas, p.coast), lakes: lakeMesh(findLakes(areas, p.coast, terrain)).rings, deck: p.deck } as unknown as Parameters<CityQuery['useGround']>[0]);
  return world;
}
