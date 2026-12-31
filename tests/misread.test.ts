/// <reference types="node" />
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDING_FLAG, decodeRegion, decodeRoads, ROAD, ROAD_FLAG } from '../src/core/city';
import { clearWays, CROWNS, ON_STREET, ON_TREE } from '../src/core/misread';
import { lines } from '../src/rail/line';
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

  const middle = ({ rings: { start, xs, zs } }: ReturnType<typeof decodeRegion>, k: number) => {
    let x = 0, z = 0;
    const from = start[k]!, to = start[k + 1]!;
    for (let n = from; n < to; n++) (x += xs[n]! / (to - from)), (z += zs[n]! / (to - from));
    return [x, z] as const;
  };

  it('a tree is no house: each of these outlines is an estimate, goes away, and has a tree beside it', () => {
    // The tree of a house can stand in the next tile.
    const wood: number[][] = [];
    for (const name of new Set([...Object.keys(ON_TREE), ...Object.keys(CROWNS)])) {
      const { trees: { x, z } } = clearWays(decodeRegion(readCity(resolve(CITY, `region_${name}.fpb`))));
      x.forEach((v, i) => wood.push([v, z[i]!]));
    }
    let houses = 0;
    for (const [name, list] of Object.entries(ON_TREE)) {
      const load = () => decodeRegion(readCity(resolve(CITY, `region_${name}.fpb`)));
      const before = load(), { flags, trees } = clearWays(load());
      expect(trees.count).toBe(before.trees.count + (CROWNS[name]?.length ?? 0) / 3);
      expect([trees.x.length, trees.z.length, trees.height.length, trees.kind.length]).toEqual(Array(4).fill(trees.count));
      for (const k of list) {
        houses++;
        const what = `${name} ${k}`, [x, z] = middle(before, k);
        expect(before.flags[k]! & BUILDING_FLAG.estimated, what).toBeTruthy();
        expect(flags[k]! & BUILDING_FLAG.landmark, what).toBeTruthy();
        let near = Infinity;
        for (const [tx, tz] of wood) near = Math.min(near, Math.hypot(tx! - x, tz! - z));
        expect(near, what).toBeLessThan(12);
      }
    }
    expect(houses).toBe(179);
  });

  it('the forecourt of Brunel House has its mapped tree and no building', () => {
    const region = clearWays(decodeRegion(readCity(resolve(CITY, 'region_0_-1.fpb')))), { trees, rings } = region;
    for (let k = 0; k < region.count; k++) {
      if (region.flags[k]! & BUILDING_FLAG.landmark) continue;
      const ring: number[] = [];
      for (let n = rings.start[k]!; n < rings.start[k + 1]!; n++) ring.push(rings.xs[n]!, rings.zs[n]!);
      expect(insideRing(ring, 145.4, -130.8) || insideRing(ring, 147, -129.7) || insideRing(ring, 143.7, -132)).toBe(false);
    }
    // OpenStreetMap, node 11955280248: natural = tree.
    expect([...trees.x].some((x, i) => Math.hypot(x - 145, trees.z[i]! + 129) < 1.5 && trees.height[i]! > 9)).toBe(true);
  });

  it('no planted tree stands on a carriageway or in the way of the trains', () => {
    const roads = decodeRoads(readCity(resolve(CITY, 'roads.fpb'))), { start, xs, zs } = roads.lines, segments: number[][] = [];
    for (let e = 0; e < roads.count; e++) {
      const cls = roads.cls[e]!, rail = cls === ROAD.rail;
      if (!(rail || cls <= ROAD.residential || cls === ROAD.livingStreet) || roads.flags[e]! & ROAD_FLAG.tunnel) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) segments.push([xs[k]!, zs[k]!, xs[k + 1]!, zs[k + 1]!, rail ? 5 : roads.width[e]! / 2]);
    }
    for (const { p, count } of lines().pieces) for (let k = 0; k + 1 < count; k++) segments.push([p[k * 3]!, p[k * 3 + 2]!, p[k * 3 + 3]!, p[k * 3 + 5]!, 5]);
    const bad: string[] = [];
    for (const list of Object.values(CROWNS)) {
      for (let i = 0; i < list.length; i += 3) {
        const x = list[i]!, z = list[i + 1]!;
        expect(list[i + 2]!).toBeGreaterThan(4);
        for (const [ax, az, bx, bz, half] of segments as [number, number, number, number, number][]) {
          const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
          if (Math.hypot(x - ax - ex * t, z - az - ez * t) < half) bad.push(`${x}, ${z}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
