/// <reference types="node" />
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDING_FLAG, decodeRegion, decodeRoads, ROAD, ROAD_FLAG } from '../src/core/city';
import { clearWays, ON_STREET } from '../src/core/misread';
import { insideRing } from '../src/world/build/polygon';
import { readCity } from './city-file';

const CITY = resolve(import.meta.dirname, '../city');

describe.runIf(existsSync(resolve(CITY, 'manifest.json')))('outlines that the survey misread', () => {
  /**
   * After a new build of the city this test fails and shows the numbers that belong into ON_STREET. An outline is in the way when
   * it is an estimate or has walls lower than a van, and a fifth of its ground lies on a carriageway, with two square metres in its middle part.
   */
  it('none of them stands on a street, and the list names no others', () => {
    const roads = decodeRoads(readCity(resolve(CITY, 'roads.fpb'))), { start, xs, zs } = roads.lines;
    const CELL = 25, cells = new Map<string, number[]>(), segments: [number, number, number, number, number][] = [];
    const span = (a: number, b: number, more: number) => [Math.floor((Math.min(a, b) - more) / CELL), Math.floor((Math.max(a, b) + more) / CELL)] as const;
    for (let e = 0; e < roads.count; e++) {
      const cls = roads.cls[e]!, half = roads.width[e]! / 2;
      if (!(cls <= ROAD.residential || cls === ROAD.livingStreet) || roads.flags[e]! & (ROAD_FLAG.tunnel | ROAD_FLAG.noMotor)) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const id = segments.push([xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, half]) - 1;
        const [i0, i1] = span(xs[k]!, xs[k + 1]!, half), [j0, j1] = span(zs[k]!, zs[k + 1]!, half);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells.set(`${i}_${j}`, [...(cells.get(`${i}_${j}`) ?? []), id]);
      }
    }
    /** Distance to the middle of the nearest street: 0 in the middle, 1 at the kerb. */
    const across = (x: number, z: number): number => {
      let best = Infinity;
      for (const id of cells.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []) {
        const [ax, az, bx, bz, half] = segments[id]!, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
        const t = ((x - ax) * dx + (z - az) * dz) / (l * l);
        if (t >= 0 && t <= 1) best = Math.min(best, Math.abs((x - ax) * dz - (z - az) * dx) / l / half);
      }
      return best;
    };
    const found: Record<string, number[]> = {};
    for (const file of readdirSync(CITY).filter((f) => /^region_.*\.fpb$/.test(f))) {
      const region = decodeRegion(readCity(resolve(CITY, file))), { rings } = region, name = `${region.i}_${region.j}`;
      for (let k = 0; k < region.count; k++) {
        const flags = region.flags[k]!;
        if (flags & (BUILDING_FLAG.landmark | BUILDING_FLAG.outline) || !(flags & BUILDING_FLAG.estimated || region.eaves[k]! < 2.5)) continue;
        const ring: number[] = [];
        let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity;
        for (let n = rings.start[k]!; n < rings.start[k + 1]!; n++) {
          const x = rings.xs[n]!, z = rings.zs[n]!;
          ring.push(x, z);
          west = Math.min(west, x); east = Math.max(east, x); north = Math.min(north, z); south = Math.max(south, z);
        }
        const [i0, i1] = span(west, east, 0), [j0, j1] = span(north, south, 0);
        let near = false;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) near ||= cells.has(`${i}_${j}`);
        if (!near) continue;
        let all = 0, on = 0, middle = 0;
        for (let x = west + 0.25; x < east; x += 0.5) for (let z = north + 0.25; z < south; z += 0.5) {
          if (!insideRing(ring, x, z)) continue;
          const d = across(x, z);
          all++;
          if (d < 1) on++;
          if (d < 0.75) middle++;
        }
        if (on >= all * 0.2 && middle >= 8) (found[name] ??= []).push(k);
      }
    }
    // Two pieces of the railway stand in the way of a street as well. One list is enough for them.
    const missing: Record<string, number[]> = {}, needless: Record<string, number[]> = {};
    for (const [name, list] of Object.entries(found)) {
      const { flags } = clearWays(decodeRegion(readCity(resolve(CITY, `region_${name}.fpb`))));
      const left = list.filter((k) => !(flags[k]! & BUILDING_FLAG.landmark));
      if (left.length) missing[name] = left;
    }
    for (const [name, list] of Object.entries(ON_STREET)) {
      const more = list.filter((k) => !found[name]?.includes(k));
      if (more.length) needless[name] = more;
    }
    expect({ missing, needless }).toEqual({ missing: {}, needless: {} });
  });
});
