/// <reference types="node" />
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeRegion, decodeRoads } from '../src/core/city';
import { clearWays } from '../src/core/misread';
import { RegionIndex } from '../src/world/build/city-index';
import { gateways } from '../src/world/build/gateways';
import { SolidBuffer } from '../src/world/build/solid-buffer';
import { readCity } from './city-file';

const CITY = resolve(import.meta.dirname, '../city');

describe.runIf(existsSync(resolve(CITY, 'manifest.json')))('gateways where a street runs through a building', () => {
  const roads = decodeRoads(readCity(resolve(CITY, 'roads.fpb')));
  const all = Array.from({ length: roads.count }, (_, e) => e);
  const open = (name: string) => {
    const out = new SolidBuffer(), index = new RegionIndex(clearWays(decodeRegion(readCity(resolve(CITY, `region_${name}.fpb`)))));
    return { made: gateways(out, roads, all, index, () => 3), mesh: out.build() };
  };

  it('opens the student halls in the city centre at both ends of each street', () => {
    const { made, mesh } = open('0_-1');
    expect(made).toBeGreaterThanOrEqual(6);
    expect(made).toBeLessThanOrEqual(12);
    // They are as high as a double-decker bus needs, and no higher than a ground floor with a shop.
    expect(mesh.yMax).toBeGreaterThan(3 + 4.6);
    expect(mesh.yMax).toBeLessThan(3 + 5.6);
  });

  it('leaves the terraces of the island alone', () => {
    expect(open('1_-2').made).toBe(0);
    expect(open('1_0').made).toBeLessThanOrEqual(2);
  });
});
