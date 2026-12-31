/// <reference types="node" />
/**
 * Checks the built city files in /city: every file decodes, the counts and the known heights are right, and the
 * download stays small. Set FP_CITY_OUT to test a trial build in another folder.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BUILDING, BUILDING_FLAG, decodeGround, decodePlaces, decodeRegion, decodeRoads, decodeTerrain, GROUND, PLACE, REGION_SIZE, ROAD, ROAD_FLAG, ROOF,
  type GroundData, type Manifest, type PlaceData, type RegionData, type RoadData, type TerrainData,
} from '../src/core/city';
import type { Container } from '../src/core/container';
import { readCity } from './city-file';

const folder = resolve(process.env.FP_CITY_OUT ?? 'city');

function open<M>(name: string): Container<M> {
  return readCity<M>(resolve(folder, `${name}.fpb`));
}

let manifest: Manifest;
let terrain: TerrainData;
let roads: RoadData;
let ground: GroundData;
let places: PlaceData;
let regions: RegionData[];

beforeAll(() => {
  manifest = JSON.parse(readFileSync(resolve(folder, 'manifest.json'), 'utf8')) as Manifest;
  terrain = decodeTerrain(open('terrain'));
  roads = decodeRoads(open('roads'));
  ground = decodeGround(open('ground'));
  places = decodePlaces(open('places'));
  regions = manifest.regions.map((r) => decodeRegion(open(`region_${r.i}_${r.j}`)));
});

const area = (xs: Float32Array, zs: Float32Array, from: number, to: number): number => {
  let sum = 0;
  for (let k = from; k < to; k++) {
    const n = k + 1 < to ? k + 1 : from;
    sum += xs[k]! * zs[n]! - xs[n]! * zs[k]!;
  }
  return sum / 2;
};

function heightAt(x: number, z: number): number {
  const { x0, z0, step, nx, h } = terrain;
  const fx = (x - x0) / step, fz = (z - z0) / step;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * nx + i;
  return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + nx]! * (1 - u) + h[k + nx + 1]! * u) * v;
}

/** Highest roof above the ground among the buildings with their middle near a point. */
function tallest(x: number, z: number, reach = 30): number {
  let top = 0;
  for (const r of regions) {
    for (let b = 0; b < r.count; b++) {
      const s = r.rings.start[b]!, e = r.rings.start[b + 1]!;
      let cx = 0, cz = 0;
      for (let k = s; k < e; k++) { cx += r.rings.xs[k]! / (e - s); cz += r.rings.zs[k]! / (e - s); }
      if (Math.hypot(cx - x, cz - z) < reach) top = Math.max(top, r.eaves[b]! + r.rise[b]!);
    }
  }
  return top;
}

describe('files', () => {
  it('fits the download budget', () => {
    const files = readdirSync(folder).filter((f: string) => f.endsWith('.fpb') || f === 'manifest.json');
    const size: Record<string, number> = Object.fromEntries(files.map((f: string) => [f, statSync(resolve(folder, f)).size]));
    const total = Object.values(size).reduce((a: number, b: number) => a + b, 0);
    const region = files.filter((f: string) => f.startsWith('region')).reduce((a: number, f: string) => a + size[f]!, 0);
    console.log(`terrain ${size['terrain.fpb']}, roads ${size['roads.fpb']}, ground ${size['ground.fpb']}, places ${size['places.fpb']}, `
      + `${regions.length} regions ${region}, total ${total} bytes`);
    // The build writes gzip files. The game gets them from the coder in src/core/squeeze.
    expect(total).toBeLessThan(process.env.FP_CITY_OUT ? 2_000_000 : 1_120_000);
    expect(size['roads.fpb']).toBeLessThan(process.env.FP_CITY_OUT ? 330_000 : 170_000);
  });

  it('lists every region once with the right count', () => {
    const listed = manifest.regions.map((r) => `region_${r.i}_${r.j}.fpb`).sort();
    expect(new Set(listed).size).toBe(listed.length);
    manifest.regions.forEach((r, k) => expect(regions[k]!.count).toBe(r.buildings));
    expect(manifest.attribution.join(' ')).toMatch(/OpenStreetMap[\s\S]*Environment Agency[\s\S]*Department for Transport/);
  });
});

describe('buildings', () => {
  const each = (check: (r: RegionData, b: number) => void) => regions.forEach((r) => { for (let b = 0; b < r.count; b++) check(r, b); });

  it('has plausible counts', () => {
    const types = new Map<number, number>();
    let houses = 0, wings = 0, landmarks = 0, shops = 0;
    each((r, b) => {
      types.set(r.type[b]!, (types.get(r.type[b]!) ?? 0) + 1);
      if (r.flags[b]! & BUILDING_FLAG.wing) wings++; else houses++;
      if (r.flags[b]! & BUILDING_FLAG.landmark) landmarks++;
      if (r.flags[b]! & BUILDING_FLAG.shopfront) shops++;
    });
    const name = (code: number) => Object.entries(BUILDING).find(([, v]) => v === code)![0];
    console.log(`${houses} buildings, ${wings} rear wings, ${shops} shop fronts, ${landmarks} landmark parts; `
      + [...types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${name(t)} ${n}`).join(', '));
    // The 2021 census counts 88,000 homes. A house is one building, a block of flats too.
    expect(houses).toBeGreaterThan(60_000);
    expect(houses).toBeLessThan(110_000);
    expect(types.get(BUILDING.terrace)!).toBeGreaterThan(30_000);
    expect(landmarks).toBeGreaterThan(10);
    expect(shops).toBeGreaterThan(800);
  });

  it('stays inside the frame, with real sizes and codes', () => {
    const bad: string[] = [];
    each((r, b) => {
      const s = r.rings.start[b]!, e = r.rings.start[b + 1]!;
      const x = r.rings.xs.subarray(s, e), z = r.rings.zs.subarray(s, e);
      const fault = (what: string) => bad.push(`${what}: type ${r.type[b]} flags ${r.flags[b]} at ${x[0]}, ${z[0]} base ${r.base[b]} eaves ${r.eaves[b]} rise ${r.rise[b]}`);
      if (e - s < 3) fault('ring');
      // The fine terrain, and one sea fort south of it.
      if (Math.min(...x) < -5200 || Math.max(...x) > 6400 || Math.min(...z) < -7600 || Math.max(...z) > 5600) fault('frame');
      if (Math.abs(x[0]! - (r.i + 0.5) * REGION_SIZE) > REGION_SIZE || Math.abs(z[0]! - (r.j + 0.5) * REGION_SIZE) > REGION_SIZE) fault('region');
      // Only the Spinnaker Tower, a landmark, is higher than 100 m.
      if (!(r.eaves[b]! >= 1.5 && r.eaves[b]! < (r.flags[b]! & BUILDING_FLAG.landmark ? 172 : 100))) fault('eaves');
      if (!(r.rise[b]! >= 0 && r.rise[b]! < 26) || (r.roof[b] === ROOF.flat && r.rise[b]! > 0)) fault('rise');
      if (!(r.ridge[b]! >= 0 && r.ridge[b]! < Math.PI + 1e-6)) fault('ridge');
      if (!(r.base[b]! >= 0 && r.base[b]! < 135)) fault('base');
      if (r.wall[b]! > 15 || r.roofColour[b]! > 9 || r.roof[b]! > 6 || r.type[b]! > 26) fault('code');
    });
    expect(bad).toEqual([]);
  });

  it('has counter-clockwise rings when seen from above', () => {
    let wrong = 0, total = 0;
    each((r, b) => {
      total++;
      if (area(r.rings.xs, r.rings.zs, r.rings.start[b]!, r.rings.start[b + 1]!) >= 0) wrong++;
    });
    expect(wrong / total).toBeLessThan(0.0005);
  });

  it('stands on the ground', () => {
    const gap: number[] = [];
    each((r, b) => {
      if (r.flags[b]! & BUILDING_FLAG.wing || r.type[b] === BUILDING.pier) return;
      const s = r.rings.start[b]!, e = r.rings.start[b + 1]!;
      let cx = 0, cz = 0;
      for (let k = s; k < e; k++) { cx += r.rings.xs[k]! / (e - s); cz += r.rings.zs[k]! / (e - s); }
      gap.push(heightAt(cx, cz) - r.base[b]!);
    });
    gap.sort((a, b) => a - b);
    expect(Math.abs(gap[gap.length >> 1]!)).toBeLessThan(0.3);
    expect(gap[Math.floor(gap.length * 0.995)]!).toBeLessThan(6);
    expect(gap[Math.floor(gap.length * 0.005)]!).toBeGreaterThan(-1);
  });

  it.each([
    ['tallest residential tower at Gunwharf Quays', 281, 74, 90, 105],
    ['Admiralty Tower, Queen Street', 216, -415, 58, 68],
    ['Stanhope House', 1126, -346, 54, 62],
    ['Leamington House', 1052, 165, 48, 56],
    ['Handsworth House', 1580, 39, 42, 50],
    ['Rose Tower, Southsea', 1658, 1693, 31, 40],
    ['Brunel House, The Hard', 167, -139, 38, 45],
    ['Guildhall, tower', 1018, -174, 40, 70],
    ['cathedral of St Thomas, tower', 228, 622, 24, 42],
  ])('%s has its real height', (_, x, z, low, high) => {
    const top = tallest(x, z);
    expect(top).toBeGreaterThan(low);
    expect(top).toBeLessThan(high);
  });

  it('gives the usual height to terraced houses', () => {
    const tops: number[] = [];
    let pitched = 0;
    each((r, b) => {
      if (r.type[b] !== BUILDING.terrace || r.flags[b]! & BUILDING_FLAG.wing) return;
      tops.push(r.eaves[b]! + r.rise[b]!);
      if (r.roof[b] !== ROOF.flat) pitched++;
    });
    tops.sort((a, b) => a - b);
    expect(tops[tops.length >> 1]!).toBeGreaterThan(7);
    expect(tops[tops.length >> 1]!).toBeLessThan(9.5);
    expect(pitched / tops.length).toBeGreaterThan(0.75);
  });
});

describe('trees', () => {
  it('has real trees inside their square and below the limit', () => {
    let total = 0;
    for (const { trees, i, j } of regions) {
      total += trees.count;
      for (let k = 0; k < trees.count; k++) {
        expect(Math.floor((trees.x[k]! + 0.01) / REGION_SIZE) === i || Math.abs(trees.x[k]! % REGION_SIZE) < 1).toBe(true);
        expect(Math.floor((trees.z[k]! + 0.01) / REGION_SIZE) === j || Math.abs(trees.z[k]! % REGION_SIZE) < 1).toBe(true);
        if (!(trees.height[k]! >= 2 && trees.height[k]! < 40)) throw new Error(`tree height ${trees.height[k]}`);
      }
    }
    console.log(`${total} trees`);
    expect(total).toBeGreaterThan(1_000);
    expect(total).toBeLessThanOrEqual(26_000);
  });
});

describe('roads', () => {
  const MOTOR = ROAD.livingStreet;

  it('starts and ends each edge at its nodes', () => {
    const { start, xs, zs } = roads.lines;
    for (let e = 0; e < roads.count; e++) {
      const s = start[e]!, t = start[e + 1]! - 1;
      expect(t).toBeGreaterThan(s);
      if (Math.hypot(xs[s]! - roads.nodeX[roads.a[e]!]!, zs[s]! - roads.nodeZ[roads.a[e]!]!) > 0.01) throw new Error(`edge ${e} start`);
      if (Math.hypot(xs[t]! - roads.nodeX[roads.b[e]!]!, zs[t]! - roads.nodeZ[roads.b[e]!]!) > 0.01) throw new Error(`edge ${e} end`);
    }
  });

  it('has one connected network for motor traffic', () => {
    const parent = Array.from(roads.nodeX, (_, k) => k);
    const root = (k: number): number => { while (parent[k] !== k) k = parent[k] = parent[parent[k]!]!; return k; };
    const drive: number[] = [];
    for (let e = 0; e < roads.count; e++) {
      if (roads.cls[e]! > MOTOR || roads.flags[e]! & ROAD_FLAG.noMotor) continue;
      drive.push(e);
      parent[root(roads.a[e]!)] = root(roads.b[e]!);
    }
    const size = new Map<number, number>();
    for (const e of drive) size.set(root(roads.a[e]!), (size.get(root(roads.a[e]!)) ?? 0) + 1);
    console.log(`${roads.count} edges, ${roads.nodeX.length} nodes, ${drive.length} for motor traffic, ${roads.controls.edge.length} controls`);
    expect(drive.length).toBeGreaterThan(6_000);
    expect(Math.max(...size.values()) / drive.length).toBeGreaterThan(0.99);
  });

  it('lets a car drive between nearly all streets and back (one-way directions)', () => {
    const next = new Map<number, number[]>(), before = new Map<number, number[]>();
    const add = (m: Map<number, number[]>, a: number, b: number) => { const l = m.get(a); if (l) l.push(b); else m.set(a, [b]); };
    const nodes = new Set<number>();
    let guildhall = -1, best = Infinity;
    for (let e = 0; e < roads.count; e++) {
      if (roads.cls[e]! > MOTOR || roads.flags[e]! & ROAD_FLAG.noMotor) continue;
      const a = roads.a[e]!, b = roads.b[e]!;
      nodes.add(a).add(b);
      add(next, a, b); add(before, b, a);
      if (!(roads.flags[e]! & ROAD_FLAG.oneway)) { add(next, b, a); add(before, a, b); }
      const d = Math.hypot(roads.nodeX[a]! - 1800, roads.nodeZ[a]! + 300);
      if (roads.cls[e]! <= ROAD.residential && d < best) { best = d; guildhall = a; }
    }
    const reach = (m: Map<number, number[]>) => {
      const seen = new Set([guildhall]), queue = [guildhall];
      while (queue.length) for (const n of m.get(queue.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
      return seen;
    };
    const to = reach(next), from = reach(before);
    let both = 0;
    for (const n of nodes) if (to.has(n) && from.has(n)) both++;
    console.log(`${both} of ${nodes.size} nodes are reachable in both directions`);
    expect(both / nodes.size).toBeGreaterThan(0.9);
  });

  it('turns clockwise on roundabouts, as in the United Kingdom', () => {
    // Follow the ring edges from node to node until they close.
    const next = new Map<number, number>();
    for (let e = 0; e < roads.count; e++) if (roads.flags[e]! & ROAD_FLAG.roundabout) next.set(roads.a[e]!, e);
    const seen = new Set<number>();
    let clockwise = 0, wrong = 0;
    for (const first of next.keys()) {
      if (seen.has(first)) continue;
      const px: number[] = [], pz: number[] = [];
      let node = first, steps = 0;
      while (next.has(node) && steps++ < 60) {
        seen.add(node);
        const e = next.get(node)!;
        for (let k = roads.lines.start[e]!; k < roads.lines.start[e + 1]! - 1; k++) { px.push(roads.lines.xs[k]!); pz.push(roads.lines.zs[k]!); }
        node = roads.b[e]!;
        if (node === first) break;
      }
      if (node !== first || px.length < 3) continue;
      // z points south, so a positive area is clockwise when seen from above.
      if (area(Float32Array.from(px), Float32Array.from(pz), 0, px.length) > 0) clockwise++; else wrong++;
    }
    console.log(`${clockwise} roundabouts`);
    expect(wrong).toBe(0);
    expect(clockwise).toBeGreaterThan(25);
  });

  it('knows the busy roads', () => {
    let main = 0, side = 0, mains = 0, sides = 0;
    for (let e = 0; e < roads.count; e++) {
      if (roads.flags[e]! & ROAD_FLAG.noMotor) continue;
      if (roads.cls[e] === ROAD.primary) { main += roads.flow[e]!; mains++; }
      if (roads.cls[e] === ROAD.residential) { side += roads.flow[e]!; sides++; }
    }
    expect(main / mains).toBeGreaterThan(5 * (side / sides));
    expect(Array.from(roads.flags).filter((f) => f & ROAD_FLAG.seafront).length).toBeGreaterThan(20);
  });

  it('groups the signals of one junction', () => {
    const c = roads.controls;
    const spread = new Map<number, [number, number, number, number]>();
    for (let k = 0; k < c.edge.length; k++) {
      const e = c.edge[k]!;
      expect(e).toBeLessThan(roads.count);
      if (!c.group[k]) continue;
      const x = roads.nodeX[roads.a[e]!]!, z = roads.nodeZ[roads.a[e]!]!;
      const box = spread.get(c.group[k]!) ?? [x, z, x, z];
      spread.set(c.group[k]!, [Math.min(box[0], x), Math.min(box[1], z), Math.max(box[2], x), Math.max(box[3], z)]);
    }
    console.log(`${spread.size} signal junctions`);
    expect(spread.size).toBeGreaterThan(60);
    expect(spread.size).toBeLessThan(220);
  });
});

describe('ground, coast and terrain', () => {
  it('has the main green areas, the beaches and the docks', () => {
    const sum = new Map<number, number>();
    for (let r = 0; r < ground.type.length; r++) {
      const a = Math.abs(area(ground.rings.xs, ground.rings.zs, ground.rings.start[r]!, ground.rings.start[r + 1]!)) / 10_000;
      sum.set(ground.type[r]!, (sum.get(ground.type[r]!) ?? 0) + (ground.ring[r] ? -a : a));
    }
    expect(sum.get(GROUND.grass)!).toBeGreaterThan(400);
    expect(sum.get(GROUND.shingle)!).toBeGreaterThan(30);
    expect(sum.get(GROUND.dock)!).toBeGreaterThan(15);
    expect(ground.ring[0]).toBe(0);
  });

  it('keeps the land on the left of the coast', () => {
    const { start, xs, zs } = ground.coast;
    let left = 0, right = 0;
    for (let c = 0; c < ground.coastKind.length; c++) {
      for (let k = start[c]!; k < start[c + 1]! - 1; k++) {
        const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!, l = Math.hypot(dx, dz);
        const x = (xs[k]! + xs[k + 1]!) / 2, z = (zs[k]! + zs[k + 1]!) / 2;
        if (l < 20 || x < -4800 || x > 6000 || z < -7200 || z > 3000) continue;
        // Left of the direction, seen from above, is (dz, -dx). One terrain cell is far enough: a longer probe
        // jumps over moles and creek islands into the water behind them.
        const inland = heightAt(x + (dz / l) * 10, z - (dx / l) * 10), sea = heightAt(x - (dz / l) * 10, z + (dx / l) * 10);
        if (inland > sea) left++; else right++;
      }
    }
    expect(left / (left + right)).toBeGreaterThan(0.95);
    for (const kind of [0, 1, 2, 3]) expect(Array.from(ground.coastKind)).toContain(kind);
  });

  it('has the right heights at known places', () => {
    let top = 0;
    for (let k = 0; k < terrain.h.length; k++) top = Math.max(top, terrain.h[k]!);
    expect(top).toBeGreaterThan(110); // Portsdown Hill
    expect(top).toBeLessThan(135);
    expect(heightAt(960, -60)).toBeGreaterThan(3); // Guildhall Square
    expect(heightAt(960, -60)).toBeLessThan(8);
    expect(heightAt(-250, 300)).toBeLessThan(-5); // the harbour mouth
    expect(heightAt(2400, 2600)).toBeLessThan(-5); // the Solent
  });

  it('keeps the streets of the city dry at the highest tide', () => {
    const { start, xs, zs } = roads.lines;
    let low = 0, total = 0;
    for (let e = 0; e < roads.count; e++) {
      if (roads.cls[e]! > ROAD.residential || roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel)) continue;
      for (let k = start[e]!; k < start[e + 1]!; k++) {
        if (xs[k]! < -4800 || xs[k]! > 6200 || zs[k]! < -7200 || zs[k]! > 2400) continue;
        total++;
        if (heightAt(xs[k]!, zs[k]!) < 2.65) low++;
      }
    }
    console.log(`${low} of ${total} street points are below the highest tide`);
    expect(low / total).toBeLessThan(0.004);
  });

  it('has the Isle of Wight on the horizon', () => {
    const { x0, z0, step, nx, nz, h } = terrain.far;
    let top = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (z0 + j * step > 9000 && x0 + i * step < 1000) top = Math.max(top, h[j * nx + i]!);
    expect(top).toBeGreaterThan(110);
    expect(top).toBeLessThan(150);
  });
});

describe('places', () => {
  it('has names and codes that exist', () => {
    const known = new Set<number>(Object.values(PLACE));
    const count = new Map<number, number>();
    for (let k = 0; k < places.count; k++) {
      expect(known.has(places.type[k]!)).toBe(true);
      expect(places.name[k]!).toBeLessThan(places.names.length);
      count.set(places.type[k]!, (count.get(places.type[k]!) ?? 0) + 1);
    }
    const name = (code: number) => Object.entries(PLACE).find(([, v]) => v === code)![0];
    console.log(`${places.count} places: ` + [...count].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${name(t)} ${n}`).join(', '));
    expect(count.get(PLACE.busStop)! + (count.get(PLACE.busShelter) ?? 0)).toBeGreaterThan(400);
    expect(count.get(PLACE.fastFood)!).toBeGreaterThan(80);
    expect(places.names[0]).toBe('');
  });
});
