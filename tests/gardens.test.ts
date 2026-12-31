/// <reference types="node" />
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHUNK_SIZE, decodeGround, decodePlaces, decodeRegion, decodeRoads, decodeTerrain, GROUND, REGION_SIZE, ROAD_FLAG, type GroundData, type RoadData } from '../src/core/city';
import { GROUPS } from '../src/landmarks/index';
import { Kit } from '../src/landmarks/kit';
import { Network } from '../src/life/sim/network';
import { Parking } from '../src/life/sim/parking';
import { lines } from '../src/rail/line';
import { chunkKey, RegionIndex, StreetIndex, type Building } from '../src/world/build/city-index';
import { driveways, gardenThings, gardenWalls } from '../src/world/build/gardens';
import { paintEdges, paintPlots } from '../src/world/build/plot-paint';
import { cutSpan, EDGE, makePlots, wayHalf, type Plot } from '../src/world/build/plots';
import { insideRing } from '../src/world/build/polygon';
import { roadTopology } from '../src/world/build/markings';
import { groundAreas, type Area } from '../src/world/build/prepare';
import type { Grid } from '../src/world/build/raster';
import { markRamps } from '../src/world/build/railway';
import { SolidBuffer } from '../src/world/build/solid-buffer';
import { deckHalf } from '../src/world/build/structures';
import { readCity } from './city-file';

const CITY = resolve(import.meta.dirname, '../city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));
const read = <M>(name: string) => readCity<M>(resolve(CITY, name));

/** Squares of the city, by their corner: dense terraces, council estates and semi-detached houses on the hill. */
const SQUARES: readonly (readonly [string, number, number])[] = [
  ['Southsea', 4, 1], ['Eastney', 6, 2], ['Milton', 6, 0], ['Copnor', 6, -5], ['North End', 3, -4], ['Fratton', 5, -1], ['Hilsea', 5, -8], ['Cosham', 5, -11], ['Drayton', 9, -12], ['Paulsgrove', 0, -13],
];

/** Squares with a station, a level crossing, a bridge over the railway or a landmark between gardens. */
const BUSY: readonly (readonly [number, number])[] = [
  [4, -1], [5, -1], [5, 0], [6, -1], [4, -2], [5, -2], [2, -1], [3, -1], [1, -1], [-1, -1], [0, -1], [-1, 1], [0, 2], [3, 3], [5, -10], [5, -11], [6, -10], [6, -11], [4, -9], [4, -10], [0, -10], [0, -11], [1, -11], [3, -11], [3, -7], [5, -13],
];

/** What nothing of a garden, a yard or a parked car may touch: tracks, bridges with their ramps, and the feet of the landmark models. */
interface Obstacle { name: string; xs: number[]; zs: number[]; half: number }
class Obstacles {
  private readonly cells = new Map<string, Set<Obstacle>>();

  add(o: Obstacle): void {
    for (let i = Math.floor((Math.min(...o.xs) - o.half) / 20); i <= (Math.max(...o.xs) + o.half) / 20; i++) {
      for (let j = Math.floor((Math.min(...o.zs) - o.half) / 20); j <= (Math.max(...o.zs) + o.half) / 20; j++) {
        const key = `${i}_${j}`;
        this.cells.set(key, (this.cells.get(key) ?? new Set()).add(o));
      }
    }
  }

  at(x: number, z: number): Obstacle | null {
    for (const o of this.cells.get(`${Math.floor(x / 20)}_${Math.floor(z / 20)}`) ?? []) {
      let inside = false, best = Infinity;
      for (let i = 0, j = o.xs.length - 1; i < o.xs.length; j = i++) {
        const [ax, az, bx, bz] = [o.xs[j]!, o.zs[j]!, o.xs[i]!, o.zs[i]!];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2;
        // Tracks and decks end flat: half a metre of overlap closes the joints between two pieces.
        if (o.half && Math.max(-along, along - 1) * Math.sqrt(l2) > 0.5) continue;
        const t = Math.min(1, Math.max(0, along));
        best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
      }
      if (o.xs.length > 2 ? inside && best > 0.1 : best < o.half - 0.05) return o;
    }
    return null;
  }
}

async function obstacles(roads: RoadData): Promise<Obstacles> {
  const out = new Obstacles();
  for (const { p, count } of lines().pieces) for (let k = 0; k < count - 1; k++) out.add({ name: 'track', xs: [p[k * 3]!, p[k * 3 + 3]!], zs: [p[k * 3 + 2]!, p[k * 3 + 5]!], half: 2 });
  const { start, xs, zs } = roads.lines;
  for (let e = 0; e < roads.count; e++) {
    if (!(roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp)) || roads.flags[e]! & ROAD_FLAG.tunnel) continue;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) out.add({ name: 'bridge', xs: [xs[k]!, xs[k + 1]!], zs: [zs[k]!, zs[k + 1]!], half: deckHalf(roads, e) });
  }
  for (const model of (await Promise.all(GROUPS.map((g) => g.load()))).flatMap((g) => g.models)) {
    if (model.floats) continue;
    const kit = new Kit(false, model.x, model.z);
    model.build(kit);
    const low = Math.min(...kit.solids.map((s) => s.bottom)) + 4;
    for (const s of kit.solids) if (s.bottom < low && s.top > low - 3.6) out.add({ name: model.id, xs: Array.from(s.xs), zs: Array.from(s.zs), half: 0 });
  }
  return out;
}

describe('garden plots', () => {
  it('cuts a line', () => {
    expect(cutSpan([0, 1], 0.2, 0.4)).toEqual([0, 0.2, 0.4, 1]);
    expect(cutSpan([0, 0.2, 0.4, 1], -1, 0.5)).toEqual([0.5, 1]);
    expect(cutSpan([0, 1], 0, 1)).toEqual([]);
  });
});

describe.skipIf(!hasCity)('garden plots in the real city', () => {
  let roads: RoadData, ground: GroundData, areas: Area[], streets: StreetIndex, blocked: Obstacles;
  const regions = new Map<string, RegionIndex>();
  const made = new Map<string, Plot[]>();
  const buildings = (cx: number, cz: number): Building[] => {
    const out: Building[] = [];
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const x = ((cx + i) * CHUNK_SIZE) / REGION_SIZE, z = ((cz + j) * CHUNK_SIZE) / REGION_SIZE;
        out.push(...(regions.get(`${Math.floor(x)}_${Math.floor(z)}`)?.byChunk.get(chunkKey(cx + i, cz + j)) ?? []));
      }
    }
    return out;
  };
  const edges = (cx: number, cz: number): number[] => {
    const { start, xs, zs } = roads.lines, out: number[] = [];
    const x0 = (cx - 1) * CHUNK_SIZE, z0 = (cz - 1) * CHUNK_SIZE, side = CHUNK_SIZE * 3;
    for (let e = 0; e < roads.count; e++) {
      let xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
      for (let k = start[e]!; k < start[e + 1]!; k++) {
        xa = Math.min(xa, xs[k]!); xb = Math.max(xb, xs[k]!);
        za = Math.min(za, zs[k]!); zb = Math.max(zb, zs[k]!);
      }
      if (xb > x0 && xa < x0 + side && zb > z0 && za < z0 + side) out.push(e);
    }
    return out;
  };
  const make = (cx: number, cz: number): Plot[] => makePlots(cx, cz, { roads, areas, streets, edges: edges(cx, cz), buildings: buildings(cx, cz), indexOf: (b) => regions.get(`${b.region.i}_${b.region.j}`) });
  const plotsAt = (cx: number, cz: number): Plot[] => {
    const key = `${cx}_${cz}`;
    if (!made.has(key)) made.set(key, make(cx, cz));
    return made.get(key)!;
  };

  beforeAll(async () => {
    roads = decodeRoads(read('roads.fpb'));
    markRamps(roads, decodeTerrain(read('terrain.fpb')));
    ground = decodeGround(read('ground.fpb'));
    areas = groundAreas(ground);
    blocked = await obstacles(roads);
    streets = new StreetIndex(roads);
    const wanted = new Set([...SQUARES.map(([, cx, cz]) => [cx, cz] as const), ...BUSY].flatMap(([cx, cz]) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `region_${Math.floor((cx + i) / 4)}_${Math.floor((cz + j) / 4)}.fpb`))));
    for (const f of readdirSync(CITY)) if (wanted.has(f)) {
      const region = decodeRegion(read(f));
      regions.set(`${region.i}_${region.j}`, new RegionIndex(region));
    }
  });

  it.each(SQUARES)('%s: no wall stands on a way, in a building or on water', (_, cx, cz) => {
    const plots = plotsAt(cx, cz);
    const { start, xs, zs } = roads.lines;
    const near = edges(cx, cz).filter((e) => !(roads.flags[e]! & ROAD_FLAG.tunnel));
    const houses = buildings(cx, cz).map((b) => {
      const x = b.ring.filter((_, i) => i % 2 === 0), z = b.ring.filter((_, i) => i % 2 === 1);
      return { b, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) };
    });
    // Cells of 25 m, so a point is compared only with what is near.
    const cells = new Map<string, { ways: Set<string>; houses: Set<(typeof houses)[number]> }>();
    const each = (x0: number, z0: number, x1: number, z1: number, add: (c: { ways: Set<string>; houses: Set<(typeof houses)[number]> }) => void) => {
      for (let i = Math.floor(x0 / 25); i <= Math.floor(x1 / 25); i++) for (let j = Math.floor(z0 / 25); j <= Math.floor(z1 / 25); j++) {
        const c = cells.get(`${i}_${j}`) ?? { ways: new Set(), houses: new Set() };
        cells.set(`${i}_${j}`, c);
        add(c);
      }
    };
    for (const h of houses) each(h.x0, h.z0, h.x1, h.z1, (c) => c.houses.add(h));
    for (const e of near) for (let k = start[e]!; k < start[e + 1]! - 1; k++) each(Math.min(xs[k]!, xs[k + 1]!) - 6, Math.min(zs[k]!, zs[k + 1]!) - 6, Math.max(xs[k]!, xs[k + 1]!) + 6, Math.max(zs[k]!, zs[k + 1]!) + 6, (c) => c.ways.add(`${e}_${k}`));
    const never: number[] = [GROUND.lake, GROUND.dock, GROUND.sea, GROUND.pitch, GROUND.rail, GROUND.mud, GROUND.asphalt];
    const closed = areas.filter((a) => never.includes(a.type) && a.x1 > cx * CHUNK_SIZE && a.x0 < (cx + 1) * CHUNK_SIZE && a.z1 > cz * CHUNK_SIZE && a.z0 < (cz + 1) * CHUNK_SIZE);
    let points = 0, onWay = 0, inHouse = 0, onOther = 0;
    const check = (x: number, z: number, own: number) => {
      points++;
      const cell = cells.get(`${Math.floor(x / 25)}_${Math.floor(z / 25)}`);
      for (const way of cell?.ways ?? []) {
        const [e, k] = way.split('_').map(Number) as [number, number];
        const ax = xs[k]!, az = zs[k]!, ex = xs[k + 1]! - ax, ez = zs[k + 1]! - az;
        const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(x - ax - ex * t, z - az - ez * t) < wayHalf(roads, e)) onWay++;
      }
      for (const h of cell?.houses ?? []) if (x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1 && insideRing(h.b.ring, x, z)) inHouse++;
      // The wire fence of a court stands on the court.
      if (own < 0) return;
      for (const a of closed) if (a.type !== own && x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1 && insideRing(a.rings[0]!, x, z) && !a.rings.slice(1).some((h) => insideRing(h, x, z))) onOther++;
    };
    for (const p of plots) {
      for (const e of p.edges) {
        const n = Math.max(2, Math.ceil(Math.hypot(e.bx - e.ax, e.bz - e.az) / 0.8));
        // The ends may touch a wall, so the points stand between them.
        for (let k = 0.5; k < n; k++) check(e.ax + ((e.bx - e.ax) * k) / n, e.az + ((e.bz - e.az) * k) / n, e.kind === EDGE.mesh ? -1 : p.own);
      }
      for (const t of p.things) check(t.x, t.z, p.own);
      if (p.car) check(p.car[0], p.car[1], p.own);
    }
    expect(points).toBeGreaterThan(2000);
    expect(onWay).toBe(0);
    expect(inHouse).toBe(0);
    // The ground classes come from a raster of one metre.
    expect(onOther / points).toBeLessThan(0.004);
  });

  it('keeps gardens and yards away from tracks, bridges and landmarks', () => {
    const bad = new Set<string>();
    const check = (what: string, x: number, z: number) => {
      const o = blocked.at(x, z);
      // A new ring for src/world/build/occupied.ts, in tenths of a metre.
      if (o) bad.add(`${what} in ${o.name}: [${o.xs.map((v, i) => `${Math.round(v * 10)}, ${Math.round(o.zs[i]! * 10)}`).join(', ')}]`);
    };
    for (const [cx, cz] of BUSY) {
      for (const p of plotsAt(cx, cz)) {
        for (const e of p.edges) {
          const n = Math.max(2, Math.ceil(Math.hypot(e.bx - e.ax, e.bz - e.az) / 0.8));
          for (let k = 0.5; k < n; k++) check('wall', e.ax + ((e.bx - e.ax) * k) / n, e.az + ((e.bz - e.az) * k) / n);
        }
        for (const t of p.things) check('thing', t.x, t.z);
        if (p.car) for (const d of [-2, 0, 2]) check('car', p.car[0] + p.nx * d, p.car[1] + p.nz * d);
      }
    }
    expect([...bad]).toEqual([]);
  });

  it('parks no car on a track, a platform, a bridge or a ramp', () => {
    const flat = { height: () => 0, road: () => 0 };
    const net = new Network(roads, roadTopology(roads), decodePlaces(read('places.fpb')), flat);
    for (const _ of net.prepare());
    const parking = new Parking(net, flat);
    for (const _ of parking.prepare(ground));
    const bad = new Set<string>();
    let cars = 0;
    for (const row of parking.near(0, 0, 60_000, [])) for (const c of parking.fill(row, 1, 1)) {
      cars++;
      for (const d of [-1.8, 0, 1.8]) {
        const o = blocked.at(c.x + Math.sin(c.yaw) * d, c.z - Math.cos(c.yaw) * d);
        // The superstore at Fratton stands on legs above its car park.
        if (o && o.name !== 'fratton-superstore') bad.add(`${o.name} at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
      }
    }
    expect(cars).toBeGreaterThan(50_000);
    expect([...bad]).toEqual([]);
  });

  it('gives the same gardens each time, and two squares agree about their border', () => {
    expect(JSON.stringify(make(6, 0))).toBe(JSON.stringify(plotsAt(6, 0)));
    const line = 7 * CHUNK_SIZE;
    const walls = (plots: Plot[]) => plots.flatMap((p) => p.edges).filter((e) => Math.abs((e.ax + e.bx) / 2 - line) < 12 && e.az > 20 && e.az < CHUNK_SIZE - 20).map((e) => [e.ax, e.az, e.bx, e.bz, e.kind].map((v) => v.toFixed(2)).join()).sort();
    const west = walls(plotsAt(6, 0)), east = walls(plotsAt(7, 0));
    expect(west.length).toBeGreaterThan(20);
    expect(west).toEqual(east);
  });

  it.each(SQUARES)('%s: stays in the budget of triangles', (_, cx, cz) => {
    const out = new SolidBuffer();
    gardenWalls(out, cx, cz, plotsAt(cx, cz), () => 3);
    const far = out.triangles;
    gardenThings(out, cx, cz, plotsAt(cx, cz), () => 3, 0);
    expect(far).toBeGreaterThan(100);
    expect(far).toBeLessThan(12_000);
    expect(out.triangles).toBeLessThan(25_000);
    const m = out.build();
    expect(m.position.every(Number.isFinite)).toBe(true);
    expect(m.index.every((v) => v < m.position.length / 3)).toBe(true);
    expect(driveways(cx, cz, plotsAt(cx, cz)).every(Number.isFinite)).toBe(true);
  });

  it('paints only on garden ground and stays inside the picture', () => {
    const size = 256, grid: Grid = { x0: 3000, z0: 0, mpp: 500 / 252, w: size, h: size };
    const pixels = new Uint8Array(size * size * 4).fill(77), kinds = new Uint8Array(size * size).fill(GROUND.garden);
    kinds.fill(GROUND.pitch, 0, (size * size) / 2);
    paintPlots(grid, pixels, kinds, plotsAt(6, 0));
    expect(pixels.subarray(0, size * size * 2).every((v) => v === 77)).toBe(true);
    expect(pixels.subarray(size * size * 2).filter((v) => v !== 77).length).toBeGreaterThan(size * size * 0.8);
    const shade = new Float32Array(size * size).fill(5);
    paintEdges(grid, pixels, shade, plotsAt(6, 0));
    expect(shade.every((v) => v > 0 && v <= 5)).toBe(true);
  });
});
