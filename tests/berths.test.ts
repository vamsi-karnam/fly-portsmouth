/// <reference types="node" />
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeGround, decodeRoads, decodeTerrain, GROUND, type GroundData, type PlaceData } from '../src/core/city';
import { readCity } from './city-file';
import { bilinear } from '../src/world/build/heights';
import { insideRing, ringOf } from '../src/world/build/polygon';
import { prepare } from '../src/world/build/prepare';
import { beamOf, layBerths, MARINAS, type Berth, type Fleet, type SeaGrid } from '../src/world/render/berths';
import { blunt, restLevel } from '../src/world/render/decks';

const CITY = resolve(import.meta.dirname, '../city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));
const read = <M>(name: string) => {
  return readCity<M>(resolve(CITY, name));
};
const lay = (ground: GroundData, sea: SeaGrid, seed?: number): Fleet => {
  const work = layBerths(ground, sea, seed);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
};

/** Points along the edge of the hull, about every half metre. */
function outline(b: Berth): [number, number][] {
  const w = beamOf(b.length) / 2, l = b.length / 2;
  const corners = [[0, -l], [w, -l * 0.4], [w, l], [-w, l], [-w, -l * 0.4]] as const;
  const out: [number, number][] = [];
  const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
  corners.forEach(([x, z], i) => {
    const [u, v] = corners[(i + 1) % corners.length]!;
    const n = Math.ceil(Math.hypot(u - x, v - z) / 0.5);
    for (let k = 0; k < n; k++) {
      const px = x + ((u - x) * k) / n, pz = z + ((v - z) * k) / n;
      out.push([b.x + px * cos - pz * sin, b.z + px * sin + pz * cos]);
    }
  });
  return out;
}
const covers = (b: Berth, x: number, z: number): boolean => {
  const dx = x - b.x, dz = z - b.z, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
  return Math.abs(dx * cos + dz * sin) < beamOf(b.length) / 2 && Math.abs(-dx * sin + dz * cos) < b.length / 2;
};

/** Everything that is wrong with the places of the boats: a hull on land, in a pontoon or in another boat, or a berth that is always dry. */
function faults(ground: GroundData, sea: SeaGrid, fleet: Fleet): string[] {
  const cell = (x: number, z: number) => `${Math.floor(x / 25)}_${Math.floor(z / 25)}`;
  const near = new Map<string, Berth[]>();
  for (const b of fleet.boats) for (const i of [-25, 0, 25]) for (const j of [-25, 0, 25]) {
    const key = cell(b.x + i, b.z + j);
    near.set(key, [...(near.get(key) ?? []), b]);
  }
  const rings: { ring: number[]; x0: number; x1: number; z0: number; z1: number }[] = [];
  for (let i = 0; i < ground.type.length; i++) {
    if (ground.type[i] !== GROUND.pontoon && ground.type[i] !== GROUND.pier) continue;
    const ring = blunt(ringOf(ground.rings.xs, ground.rings.zs, ground.rings.start[i]!, ground.rings.start[i + 1]!));
    const xs = ring.filter((_, k) => !(k & 1)), zs = ring.filter((_, k) => k & 1);
    rings.push({ ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
  }
  const wrong: string[] = [];
  for (const b of fleet.boats) {
    const name = `boat at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`;
    const close = rings.filter((r) => b.x > r.x0 - 12 && b.x < r.x1 + 12 && b.z > r.z0 - 12 && b.z < r.z1 + 12);
    for (const [x, z] of outline(b)) {
      if (bilinear(sea.coast, sea.nx, sea.nz, (x - sea.x0) / sea.step, (z - sea.z0) / sea.step) > -2) wrong.push(`${name} on land`);
      if (close.some((r) => insideRing(r.ring, x, z))) wrong.push(`${name} in a pontoon`);
      if (near.get(cell(x, z))?.some((o) => o !== b && covers(o, x, z))) wrong.push(`${name} in another boat`);
    }
    // The sea bed is below the high water of every day, so each boat floats.
    if (b.floor > 1.4) wrong.push(`${name} never floats`);
  }
  for (const f of fleet.fingers) for (const o of near.get(cell(f.x, f.z)) ?? []) {
    for (let k = -0.45; k <= 0.45; k += 0.05) {
      if (covers(o, f.x + Math.sin(f.yaw) * f.length * k, f.z - Math.cos(f.yaw) * f.length * k)) wrong.push(`finger at ${f.x.toFixed(0)}, ${f.z.toFixed(0)} in a boat`);
    }
  }
  return [...new Set(wrong)];
}

/** The ground and the sea bed of one area, as the game prepares them. */
function area(folder: string): { ground: GroundData; sea: SeaGrid } {
  const ground = decodeGround(read(`${folder}ground.fpb`)), terrain = decodeTerrain(read(`${folder}terrain.fpb`));
  const p = prepare({ terrain, roads: decodeRoads(read(`${folder}roads.fpb`)), ground, places: { count: 0, names: [] } as unknown as PlaceData });
  return { ground, sea: { ...terrain, coast: p.coast, bed: p.bed } };
}

describe.runIf(hasCity)('berths in the marinas', () => {
  let ground!: GroundData, sea!: SeaGrid, fleet!: Fleet;
  beforeAll(() => {
    ({ ground, sea } = area(''));
    fleet = lay(ground, sea);
  });

  it('fills every marina', () => {
    const count = (m: (typeof MARINAS)[number]) => fleet.boats.filter((b) => b.x > m.x0 && b.x < m.x1 && b.z > m.z0 && b.z < m.z1);
    const least: Partial<Record<string, number>> = { 'Haslar Marina': 700, 'Gosport Marina': 400, 'Royal Clarence Marina': 220, 'Port Solent': 380, 'Southsea Marina': 180 };
    for (const m of MARINAS) if (m.x0 < 5500) expect(count(m).length, m.name).toBeGreaterThan(least[m.name]!);
    expect(fleet.boats.length).toBeLessThan(2500);
    const share = (m: (typeof MARINAS)[number]) => count(m).filter((b) => b.motor).length / count(m).length;
    expect(share(MARINAS[3])).toBeGreaterThan(0.35);
    expect(share(MARINAS[0])).toBeLessThan(0.3);
  });

  it('has boats of real sizes, a few with light', () => {
    for (const b of fleet.boats) {
      expect(b.length).toBeGreaterThan(5.4);
      expect(b.length).toBeLessThan(20);
    }
    const large = fleet.boats.filter((b) => b.length > 14).length / fleet.boats.length;
    expect(large).toBeGreaterThan(0.01);
    expect(large).toBeLessThan(0.06);
    const lit = fleet.boats.filter((b) => b.lit).length / fleet.boats.length;
    expect(lit).toBeGreaterThan(0.03);
    expect(lit).toBeLessThan(0.1);
  });

  it('puts the same boats at the same places each time', () => {
    expect(lay(ground, sea)).toEqual(fleet);
  });

  it('keeps the hulls apart, off the land and off all pontoons, piers and breakwaters', () => {
    expect(faults(ground, sea, fleet)).toEqual([]);
  });

  it('leaves the way from the lock of Port Solent and the ferry pontoons free', () => {
    const free = (ax: number, az: number, bx: number, bz: number, r: number) => {
      const l = Math.hypot(bx - ax, bz - az);
      for (const b of fleet.boats) for (const [x, z] of outline(b)) {
        const t = Math.min(l, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l || 1)));
        const d = Math.hypot(x - ax - ((bx - ax) * t) / (l || 1), z - az - ((bz - az) * t) / (l || 1));
        if (d < r) return false;
      }
      return true;
    };
    expect(free(272, -5286, 332, -5272, 9)).toBe(true);
    expect(free(332, -5272, 430, -5236, 11)).toBe(true);
    expect(free(430, -5236, 650, -5130, 11)).toBe(true);
    expect(free(-605, 161, -605, 161, 40)).toBe(true);
    expect(free(-113, -101, -113, -101, 40)).toBe(true);
    expect(free(5463, -116, 5463, -116, 40)).toBe(true);
  });
});

describe.runIf(existsSync(resolve(CITY, 'hayling/manifest.json')))('berths in the marinas of Hayling Island', () => {
  let ground!: GroundData, sea!: SeaGrid, fleet!: Fleet;
  beforeAll(() => {
    ({ ground, sea } = area('hayling/'));
    fleet = lay(ground, sea);
  });

  it('fills every marina', () => {
    const least: Partial<Record<string, number>> = { 'Northney Marina': 130, 'Mill Rythe': 70, 'Sparkes Marina': 60 }, island = MARINAS.filter((m) => m.x0 > 5500);
    expect(island.map((m) => m.name).sort()).toEqual(Object.keys(least).sort());
    for (const m of island) expect(fleet.boats.filter((b) => b.x > m.x0 && b.x < m.x1 && b.z > m.z0 && b.z < m.z1).length, m.name).toBeGreaterThan(least[m.name]!);
  });

  it('keeps the hulls apart, off the land and off all pontoons', () => {
    expect(faults(ground, sea, fleet)).toEqual([]);
  });
});

describe('pontoons at low water', () => {
  const ring = [0, 0, 0, 20, 2, 20, 2, 0];
  const over = (bed: (x: number, z: number) => number): number => restLevel(ring, { groundHeight: bed });
  it('rest on mud, and follow the tide over a deep bed', () => {
    expect(over(() => -6)).toBeLessThan(-2.5);
    const mud = over(() => -0.4);
    expect(mud).toBeGreaterThanOrEqual(-0.4);
    expect(mud).toBeLessThan(0.2);
  });
  it('do not climb the quay that they touch', () => {
    expect(over((_, z) => (z > 10 ? 3.5 : -6))).toBeLessThan(-2.5);
  });
});
