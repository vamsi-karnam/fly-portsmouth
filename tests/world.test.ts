/// <reference types="node" />
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { ShaderChunk, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDING, BUILDING_FLAG, decodeGround, decodeRegion, decodeRoads, decodeTerrain, GROUND, ROAD, ROAD_FLAG, ROOF, type GroundData, type Manifest, type RegionData, type RoadData } from '../src/core/city';
import type { EnvironmentState } from '../src/core/contracts';
import { readCity } from './city-file';
import { SPAWN } from '../src/core/geo';
import { Rng } from '../src/core/rng';
import { atmosphere, updateAtmosphere } from '../src/world/atmosphere';
import { nearBuildings } from '../src/world/build/buildings';
import { levelTracks } from '../src/world/build/railway';
import { chunkAt, chunkKey, RegionIndex, StreetIndex } from '../src/world/build/city-index';
import { divideFacade, houseWindow, STYLE } from '../src/world/build/facade';
import { BLOCK, coarse, FAR_EDGE, FAR_XZ, FAR_Y, FAR_Y0, farBuildings, plain, quarter } from '../src/world/build/far-buildings';
import { bilinear, bilinearRow, type HeightGrid } from '../src/world/build/heights';
import { clipHalfPlane, insideRing, offsetRing, signedArea, triangulate, type Ring } from '../src/world/build/polygon';
import { groundAreas, LAMP_STRIDE, lampStations, openCoast, placeLamps, prepare, wallLines } from '../src/world/build/prepare';
import { fillPolygon, stampSigned, type Grid } from '../src/world/build/raster';
import { makePart, roofHeight, roofParts, roofPlanes } from '../src/world/build/roofs';
import { blunt } from '../src/world/render/decks';
import { crownBetween, plots, reachOf } from '../src/world/render/trees';

const CITY = resolve(import.meta.dirname, '../city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));
const read = <M>(name: string) => {
  return readCity<M>(resolve(CITY, name));
};

/** Footprints with the south side on z > 0, counter-clockwise when seen from above. */
const RINGS: Record<string, Ring> = {
  house: [0, 0, 0, 9, 5, 9, 5, 0],
  turned: turn([0, 0, 0, 9, 5, 9, 5, 0], 0.6),
  L: [0, 0, 0, 12, 6, 12, 6, 5, 13, 5, 13, 0],
  T: [0, 0, 0, 5, 4, 5, 4, 14, 9, 14, 9, 5, 14, 5, 14, 0],
  U: [0, 0, 0, 12, 4, 12, 4, 4, 10, 4, 10, 12, 14, 12, 14, 0],
  wedge: [0, 0, 1, 11, 7, 9, 5, 0],
  round: Array.from({ length: 24 }, (_, i) => [6 * Math.cos((-i / 12) * Math.PI), 6 * Math.sin((-i / 12) * Math.PI)]).flat(),
};
const KINDS = Object.entries(ROOF);

function turn(p: Ring, a: number): Ring {
  return p.map((_, i) => (i % 2 ? p[i - 1]! * Math.sin(a) + p[i]! * Math.cos(a) : p[i]! * Math.cos(a) - p[i + 1]! * Math.sin(a)));
}

/** Points inside a ring on a net that does not hit its edges exactly. */
function pointsIn(ring: Ring, step = 0.83): [number, number][] {
  const xs = ring.filter((_, i) => i % 2 === 0), zs = ring.filter((_, i) => i % 2 === 1);
  const out: [number, number][] = [];
  for (let x = Math.min(...xs) + 0.217; x < Math.max(...xs); x += step) for (let z = Math.min(...zs) + 0.193; z < Math.max(...zs); z += step) if (insideRing(ring, x, z)) out.push([x, z]);
  return out;
}

const NO_ROADS = {
  count: 0, cls: [], width: [], flags: [], a: [], b: [], nodeX: [], nodeZ: [], lines: { start: new Uint32Array(1), xs: new Float32Array(0), zs: new Float32Array(0) },
} as unknown as RoadData;

function regionWith(rings: Ring[], kind: number, more: Partial<Record<'type' | 'flags' | 'eaves' | 'rise' | 'ridge', number>> = {}): RegionData {
  const start = [0];
  for (const r of rings) start.push(start.at(-1)! + r.length / 2);
  const flat = rings.flat();
  const all = (v: number) => new Float32Array(rings.length).fill(v);
  return {
    i: 0, j: 0, count: rings.length, rings: { start: Uint32Array.from(start), xs: Float32Array.from(flat.filter((_, i) => i % 2 === 0)), zs: Float32Array.from(flat.filter((_, i) => i % 2 === 1)) },
    base: all(3), eaves: all(more.eaves ?? 5.6), rise: all(more.rise ?? 2.4), ridge: all(more.ridge ?? 0), roof: all(kind), type: all(more.type ?? BUILDING.terrace), flags: all(more.flags ?? 0), wall: all(0), roofColour: all(0),
  } as unknown as RegionData;
}

/** Nearest hit of a ray with a triangle list, or Infinity. */
function cast(position: ArrayLike<number>, index: ArrayLike<number>, o: number[], d: number[]): number {
  let best = Infinity;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k]! * 3, index[k + 1]! * 3, index[k + 2]! * 3];
    const e1 = [0, 1, 2].map((i) => position[b + i]! - position[a + i]!), e2 = [0, 1, 2].map((i) => position[c + i]! - position[a + i]!);
    const h = [d[1]! * e2[2]! - d[2]! * e2[1]!, d[2]! * e2[0]! - d[0]! * e2[2]!, d[0]! * e2[1]! - d[1]! * e2[0]!];
    const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
    if (Math.abs(det) < 1e-9) continue;
    const s = [0, 1, 2].map((i) => o[i]! - position[a + i]!);
    const u = (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!) / det;
    const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
    const v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det;
    const t = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
    if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001 && t > 1e-4) best = Math.min(best, t);
  }
  return best;
}

describe('roof shapes', () => {
  for (const [name, ring] of Object.entries(RINGS)) {
    for (const [kindName, kind] of KINDS) {
      it(`${kindName} on ${name} covers the footprint, without NaN and without a step`, () => {
        for (const ridge of [0, 0.6, Math.PI / 2]) {
          const parts = roofParts(ring, kind, ridge, 2.4);
          expect(parts.reduce((sum, p) => sum + Math.abs(signedArea(p.poly)), 0)).toBeCloseTo(Math.abs(signedArea(ring)), 1);
          for (const part of parts) {
            const planes = roofPlanes(part);
            const area = planes.reduce((sum, p) => sum + Math.abs(signedArea(p.poly)), 0);
            expect(area / Math.abs(signedArea(part.poly))).toBeGreaterThan(0.985);
            // A dome stands on a flat roof, so it covers its place twice.
            if (kind !== ROOF.dome) expect(area / Math.abs(signedArea(part.poly))).toBeLessThan(1.015);
            for (const p of planes) {
              for (let i = 0; i < p.poly.length; i += 2) {
                const h = p.a * p.poly[i]! + p.b * p.poly[i + 1]! + p.c;
                expect(Number.isFinite(h)).toBe(true);
                // The planes of a dome are chords of it, so they lie a little below.
                if (kind !== ROOF.dome) expect(Math.abs(h - roofHeight(part, p.poly[i]!, p.poly[i + 1]!))).toBeLessThan(0.02);
                expect(h).toBeLessThanOrEqual(part.rise + 0.02);
                expect(h).toBeGreaterThanOrEqual(-0.02);
              }
            }
          }
        }
      });
    }
  }

  it('turns the high side of a lean-to roof with the flag', () => {
    const a = makePart(RINGS.house!, ROOF.lean, 0, 2, 1), b = makePart(RINGS.house!, ROOF.lean, 0, 2, -1);
    expect(roofHeight(a, 4.9, 4)).toBeGreaterThan(1.8);
    expect(roofHeight(b, 4.9, 4)).toBeLessThan(0.2);
  });
});

describe('near buildings', () => {
  for (const [name, ring] of Object.entries(RINGS)) {
    for (const [kindName, kind] of KINDS) {
      it(`a ${kindName} building on ${name} is closed from above and from the side`, () => {
        const index = new RegionIndex(regionWith([ring], kind));
        const b = index.buildings[0]!;
        const m = nearBuildings(index.buildings, index, new StreetIndex(NO_ROADS), 0);
        expect(m.position.every(Number.isFinite)).toBe(true);
        expect(Math.max(...m.index)).toBeLessThan(m.position.length / 3);
        const points = pointsIn(ring);
        expect(points.length).toBeGreaterThan(20);
        for (const [x, z] of points) {
          const down = cast(m.position, m.index, [x, 60, z], [0, -1, 0]);
          expect(60 - down, `roof over ${x}, ${z}`).toBeGreaterThan(b.base + b.eaves - 0.4);
          // From below the eaves no way leads out: the walls have no gap.
          for (const [dx, dz] of [[1, 0.013], [-1, 0.017], [0.011, 1], [0.019, -1]] as const) expect(cast(m.position, m.index, [x, b.base + b.eaves * 0.6, z], [dx, 0, dz])).toBeLessThan(40);
        }
      });
    }
  }

  it('closes the gables up to the roof', () => {
    const index = new RegionIndex(regionWith([RINGS.house!], ROOF.gabled));
    const m = nearBuildings(index.buildings, index, new StreetIndex(NO_ROADS), 0);
    // Under the ridge, halfway up the gable, towards both gable walls.
    for (const dz of [1, -1]) expect(cast(m.position, m.index, [2.4, 3 + 5.6 + 1.1, 4.5], [0.003, 0, dz])).toBeLessThan(5.2);
  });

  it('leaves buildings with a landmark model out', () => {
    const index = new RegionIndex(regionWith([RINGS.house!], ROOF.gabled, { flags: BUILDING_FLAG.landmark }));
    expect(nearBuildings(index.buildings, index, new StreetIndex(NO_ROADS), 0).index.length).toBe(0);
  });
});

describe('what the camera may leave out', () => {
  /** True when a box (six numbers from the place k) holds a point. */
  const holds = (boxes: readonly number[], k: number, x: number, y: number, z: number) =>
    [x, y, z].every((v, a) => v >= boxes[k * 6 + a]! - 0.03 && v <= boxes[k * 6 + a + 3]! + 0.03);

  it('puts a building into the quarter of its middle, also when it starts in the next chunk', () => {
    // The first corner is 3 m past the chunk border at x = 500. Once this block of flats went to the quarter at x = 0.
    const block: Ring = [503, 330, 503, 310, 440, 310, 440, 330];
    const index = new RegionIndex(regionWith([block], ROOF.flat));
    const m = nearBuildings(index.buildings, index, new StreetIndex(NO_ROADS), 0);
    expect(m.parts.length / 3).toBe(4);
    const used = [0, 1, 2, 3].filter((k) => m.parts[k * 3 + 2]! > m.parts[k * 3]!);
    expect(used).toEqual([3]);
    for (let k = 0; k < m.position.length; k += 3) expect(holds(m.boxes, 3, m.position[k]!, m.position[k + 1]!, m.position[k + 2]!)).toBe(true);
    expect(m.boxes[3 * 6]).toBeCloseTo(440, 0);
    expect(m.boxes[3 * 6 + 3]).toBeCloseTo(503, 0);
  });

  it('gives a row that runs over the border of its region to the last chunk inside, near and far', () => {
    const row = Array.from({ length: 6 }, (_, i): Ring => [-(i * 5), 9, 5 - i * 5, 9, 5 - i * 5, 0, -(i * 5), 0]);
    const index = new RegionIndex(regionWith(row, ROOF.gabled, { ridge: Math.PI / 2 }));
    expect(index.byChunk.size).toBe(1);
    expect(index.byChunk.get(chunkKey(0, 0))!.length).toBe(6);
    // The far city keeps the houses past the border where they are, once they lay flat on it.
    const m = farBuildings(index, 0, 0);
    let west = Infinity;
    for (let k = 0; k < m.position.length; k += 4) west = Math.min(west, m.position[k]! * FAR_XZ - FAR_EDGE);
    expect(west).toBeCloseTo(-25, 0);
    expect(m.boxes[quarter(0, 0) * 6]).toBeCloseTo(-25, 0);
  });
});

describe('far buildings', () => {
  const row = Array.from({ length: 10 }, (_, i): Ring => [i * 5, 9, i * 5 + 5, 9, i * 5 + 5, 0, i * 5, 0]);

  it('joins rows of equal houses and keeps their ground', () => {
    const index = new RegionIndex(regionWith(row, ROOF.gabled, { ridge: Math.PI / 2 }));
    const merged = coarse(index.buildings);
    expect(merged.length).toBeLessThan(4);
    expect(merged.reduce((n, b) => n + Math.abs(signedArea(b.ring)), 0)).toBeCloseTo(450, 0);
    for (const b of plain(merged)) {
      expect(b.roof).toBe(ROOF.flat);
      expect(signedArea(b.ring)).toBeLessThan(0);
    }
  });

  it('lists the largest blocks first, because far away only the first half is drawn', () => {
    const small: Ring = [0, 40, 8, 40, 8, 32, 0, 32], large: Ring = [20, 60, 60, 60, 60, 30, 20, 30];
    const m = farBuildings(new RegionIndex(regionWith([small, large], ROOF.flat)), 0, 0);
    const corner = m.index[m.blocks[6]!]!;
    expect(m.position[corner * 4]! * FAR_XZ - FAR_EDGE).toBeGreaterThan(15);
  });

  it('lists the triangles of each chunk in three detail levels', () => {
    const index = new RegionIndex(regionWith(row, ROOF.gabled, { ridge: Math.PI / 2 }));
    const m = farBuildings(index, 0, 0);
    expect(m.blocks.length % BLOCK).toBe(0);
    const [, , a, an, b, bn, c, cn] = m.blocks;
    expect(an).toBeGreaterThan(bn!);
    expect(bn).toBeGreaterThan(cn!);
    expect(Math.max(a! + an!, b! + bn!, c! + cn!)).toBeLessThanOrEqual(m.index.length);
    for (let k = 0; k < m.position.length; k += 4) {
      expect(m.position[k]! * FAR_XZ - FAR_EDGE).toBeLessThanOrEqual(50.01);
      const y = m.position[k + 1]! * FAR_Y + FAR_Y0;
      expect(y).toBeGreaterThan(-1);
      expect(y).toBeLessThan(3 + 5.6 + 2.5);
    }
  });
});

describe('facades', () => {
  it('divides long terraces into houses of 4.5 to 5.5 m', () => {
    for (let width = 23; width < 300; width += 0.7) {
      const { units } = divideFacade(STYLE.house, BUILDING.terrace, width, 5.6);
      expect(Number.isInteger(units)).toBe(true);
      expect(width / units).toBeGreaterThan(4.45);
      expect(width / units).toBeLessThan(5.55);
    }
  });

  it('gives narrow walls no window, and every other wall whole units', () => {
    for (const style of Object.values(STYLE)) {
      expect(divideFacade(style, BUILDING.generic, 0.9, 6).units).toBe(0);
      const d = divideFacade(style, BUILDING.generic, 18, 6);
      expect(d.units).toBeGreaterThan(0);
      expect(d.floors).toBeGreaterThan(0);
    }
  });

  it('keeps the front window inside its house', () => {
    for (let w = 4.4; w < 7.4; w += 0.1) {
      const { x, width } = houseWindow(w);
      expect(x - width / 2).toBeGreaterThan(1.5);
      expect(x + width / 2).toBeLessThan(w);
    }
  });
});

describe('street lamps', () => {
  it('stand 28 to 35 m apart and never at the junction', () => {
    for (let length = 60; length < 900; length += 13) {
      const at = lampStations(length, 32);
      expect(at[0]).toBeGreaterThan(5);
      expect(length - at.at(-1)!).toBeGreaterThan(5);
      for (let i = 1; i < at.length; i++) {
        expect(at[i]! - at[i - 1]!).toBeGreaterThan(24);
        expect(at[i]! - at[i - 1]!).toBeLessThan(42);
      }
    }
    expect(lampStations(12, 32)).toEqual([]);
  });

  it('stand beside a lit road, look at it, and leave dark roads alone', () => {
    const grid: HeightGrid = { x0: -100, z0: -100, step: 10, nx: 41, nz: 41, h: new Float32Array(41 * 41).fill(4) };
    const road = (cls: number, flags: number): RoadData => ({
      ...NO_ROADS, count: 1, cls: Uint8Array.of(cls), flags: Uint16Array.of(flags), width: Float32Array.of(7), a: Uint16Array.of(0), b: Uint16Array.of(1),
      lines: { start: Uint32Array.of(0, 2), xs: Float32Array.of(0, 200), zs: Float32Array.of(0, 0) },
    }) as unknown as RoadData;
    const none = new Float32Array(2).fill(NaN);
    const land = new Float32Array(41 * 41).fill(64);
    const l = placeLamps(road(ROAD.primary, ROAD_FLAG.lit), grid, land, none);
    expect(l.count).toBeGreaterThan(8);
    for (let i = 0; i < l.count; i++) {
      const [, y, z, height, yaw] = l.data.subarray(i * LAMP_STRIDE, (i + 1) * LAMP_STRIDE);
      expect(Math.abs(z!)).toBeGreaterThan(3.5);
      expect(Math.abs(z!)).toBeLessThan(5);
      expect(y).toBeCloseTo(4, 3);
      expect(height).toBeGreaterThan(7);
      // Heading 0 is north (-z): the arm points at the middle of the road.
      expect(Math.sign(-Math.cos(yaw!))).toBe(-Math.sign(z!));
    }
    expect(placeLamps(road(ROAD.primary, 0), grid, land, none).count).toBe(0);
    expect(placeLamps(road(ROAD.primary, ROAD_FLAG.lit), grid, land.fill(-64), none).count).toBe(0);
  });
});

describe('polygons and pictures', () => {
  it('cuts, triangulates and widens rings without losing area', () => {
    for (const ring of Object.values(RINGS)) {
      const area = Math.abs(signedArea(ring));
      const t = triangulate(ring);
      let sum = 0;
      for (let k = 0; k < t.length; k += 3) sum += Math.abs(signedArea([0, 1, 2].flatMap((i) => [ring[t[k + i]! * 2]!, ring[t[k + i]! * 2 + 1]!])));
      expect(sum).toBeCloseTo(area, 2);
      const halves = [1, -1].map((s) => Math.abs(signedArea(clipHalfPlane(ring, s, 0, s * 3.1))));
      expect(halves[0]! + halves[1]!).toBeCloseTo(area, 2);
      expect(Math.abs(signedArea(offsetRing(ring, () => 0.26)))).toBeGreaterThan(area);
    }
  });

  it('fills a ring with its exact area', () => {
    const g: Grid = { x0: -2, z0: -2, mpp: 0.5, w: 40, h: 40 };
    let sum = 0;
    fillPolygon(g, [RINGS.L!], 4, (_y, xa, xb, cover) => {
      for (let x = xa; x <= xb; x++) sum += cover[x]!;
    });
    expect(sum * 0.25).toBeCloseTo(Math.abs(signedArea(RINGS.L!)), 0);
  });

  it('knows the two sides of a line', () => {
    const g: Grid = { x0: 0, z0: 0, mpp: 1, w: 20, h: 20 };
    const f = new Float32Array(400).fill(Infinity);
    stampSigned(f, new Float32Array(400), g, 0, 10, 20, 10, 8);
    // Walking east, the left side is the north, where z is smaller.
    expect(f[6 * 20 + 10]).toBeCloseTo(3.5);
    expect(f[13 * 20 + 10]).toBeCloseTo(-3.5);
  });

  it('knows the side beyond sharp corners', () => {
    const g: Grid = { x0: -10, z0: -10, mpp: 0.5, w: 80, h: 80 };
    // Two very sharp corners and one that points inwards.
    const ring: Ring = [0, 0, 1, 12, 14, 20, 6, 10, 16, 1];
    const f = new Float32Array(6400).fill(Infinity), facing = new Float32Array(6400);
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) stampSigned(f, facing, g, ring[j]!, ring[j + 1]!, ring[i]!, ring[i + 1]!, 30);
    const left = signedArea(ring) < 0 ? 1 : -1;
    for (let k = 0; k < f.length; k++) {
      const x = -10 + ((k % 80) + 0.5) * 0.5, z = -10 + (Math.floor(k / 80) + 0.5) * 0.5;
      if (Math.abs(f[k]!) > 0.01) expect(f[k]! > 0, `${x},${z}`).toBe(insideRing(ring, x, z) === left > 0);
    }
  });

  it('gives the same row as single lookups', () => {
    const values = Float32Array.from({ length: 63 }, (_, i) => Math.sin(i * 1.7) * 9);
    const out = new Float32Array(40);
    for (const fz of [-1, 0.3, 4.99, 9]) {
      bilinearRow(values, 9, 7, -0.6, 0.27, fz, out, 40);
      out.forEach((v, i) => expect(v).toBeCloseTo(bilinear(values, 9, 7, -0.6 + i * 0.27, fz), 4));
    }
  });

  it('gives the needles of narrow decks a square end', () => {
    const needle = blunt([0, 0, -1, 30, 1, 30]);
    expect(needle.length).toBe(8);
    expect(Math.hypot(needle[0]! - needle[2]!, needle[1]! - needle[3]!)).toBeCloseTo(1.7, 1);
    expect(blunt(RINGS.house!)).toEqual(RINGS.house);
  });
});

describe('sky and light', () => {
  const env = (elevation: number, more: Partial<EnvironmentState> = {}): EnvironmentState => {
    const e = (elevation * Math.PI) / 180;
    const smooth = (a: number, b: number) => Math.min(1, Math.max(0, (elevation - a) / (b - a)));
    return {
      sunElevation: elevation, sunDir: new Vector3(Math.cos(e), Math.sin(e), 0), moonDir: new Vector3(-0.5, 0.6, 0.62).normalize(), moonPhase: 0.7, hours: 12, daylight: smooth(-6, 4), lamps: 1 - smooth(-4, 2),
      cloudCover: 0.2, visibilityM: 30000, rain: 0, snow: 0, wetness: 0, wind: new Vector3(3, 0, 1), weather: 'clear', tide: 0, ...more,
    } as unknown as EnvironmentState;
  };
  const values = () => {
    const a = atmosphere;
    return [a.zenith, a.middle, a.horizon, a.horizonSun, a.belt, a.glow, a.cloudLit, a.cloudShade].flatMap((v) => [v.x, v.y, v.z])
      .concat([a.skyLight, a.groundLight].flatMap((c) => [c.r, c.g, c.b].map((v) => v * a.ambient * 0.2)), a.keyIntensity * 0.2, a.exposure);
  };

  it('change without a jump from midnight to noon', () => {
    for (const more of [{}, { cloudCover: 1, visibilityM: 4000, rain: 3 }]) {
      updateAtmosphere(env(-40, more), 0, 9000);
      let last = values();
      // One step is a tenth of a degree: about half a frame when a day runs in six seconds.
      for (let e = -40; e < 62; e += 0.1) {
        updateAtmosphere(env(e, more), 0, 9000);
        const now = values();
        now.forEach((v, i) => {
          expect(Number.isFinite(v)).toBe(true);
          expect(Math.abs(v - last[i]!), `value ${i} at ${e.toFixed(1)} degrees`).toBeLessThan(0.03);
        });
        last = now;
      }
    }
  });

  it('has a red horizon at sunset, and enough light at night to see the ground', () => {
    updateAtmosphere(env(-1), 0, 9000);
    expect(atmosphere.horizonSun.x).toBeGreaterThan(atmosphere.horizonSun.z * 1.6);
    updateAtmosphere(env(-30), 0, 9000);
    expect(atmosphere.skyLight.g * atmosphere.ambient).toBeGreaterThan(0.1);
    updateAtmosphere(env(40), 0, 9000);
    expect(atmosphere.zenith.z).toBeGreaterThan(atmosphere.zenith.x * 1.8);
  });

  it('changes the shadow filter of Three.js: no noise per pixel, and a soft border', () => {
    // Both are text replacements in the library code, so a new version of the library could drop them without a sign.
    expect(ShaderChunk.shadowmap_pars_fragment).not.toContain('interleavedGradientNoise( gl_FragCoord.xy )');
    expect(ShaderChunk.shadowmap_pars_fragment).toContain('wRim');
  });

  it('tells the thunder when it flashes, and stops after that', () => {
    const storm = env(20, { weather: 'thunder' } as Partial<EnvironmentState>);
    let most = 0;
    for (let t = 0; t < 60; t += 0.02) {
      updateAtmosphere(storm, t, 9000);
      most = Math.max(most, storm.flash!);
    }
    expect(most).toBeGreaterThan(0.6);
    const calm = env(20);
    updateAtmosphere(calm, 3, 9000);
    expect(calm.flash).toBe(0);
  });
});

describe.skipIf(!hasCity)('the real city', () => {
  const manifest = JSON.parse(hasCity ? readFileSync(resolve(CITY, 'manifest.json'), 'utf8') : '{}') as Manifest;
  const files = hasCity ? readdirSync(CITY).filter((f) => f.endsWith('.fpb')) : [];
  const roads = hasCity ? decodeRoads(read('roads.fpb')) : NO_ROADS;
  const ground = (hasCity ? decodeGround(read('ground.fpb')) : null) as GroundData;
  const regions = files.filter((f) => f.startsWith('region_'));

  // The two largest files hold the regions with the most buildings.
  const largest = regions.map((f) => ({ f, size: statSync(resolve(CITY, f)).size })).sort((a, b) => b.size - a.size).slice(0, 2).map(({ f }) => f);
  const streets = new StreetIndex(roads);
  it.each(largest)('gives finite meshes for all buildings of %s', (file) => {
    expect(manifest).toBeTruthy();
    const region = decodeRegion(read(file));
    const index = new RegionIndex(region);
    const far = farBuildings(index, region.i * 2000, region.j * 2000);
    expect(far.yMin).toBeGreaterThan(-12);
    expect(far.yMax).toBeLessThan(260);
    // Every building has a chunk that asks for it, and stands inside the room of the far city.
    for (const [chunk, list] of index.byChunk) {
      expect(chunkAt(chunk).map((c) => Math.floor(c / 4))).toEqual([region.i, region.j]);
      for (const b of list) for (let i = 0; i < b.ring.length; i++) if (b.ring[i]! < (i & 1 ? region.j : region.i) * 2000 - FAR_EDGE) throw new Error(`building ${b.index} is too far outside`);
    }
    let checked = 0, broken = 0, wide = 0;
    for (const list of index.byChunk.values()) {
      const { position, index: corners, boxes } = nearBuildings(list, index, streets, 0);
      for (let k = 0; k < boxes.length; k += 6) wide = Math.max(wide, boxes[k + 3]! - boxes[k]!, boxes[k + 5]! - boxes[k + 2]!);
      const count = position.length / 3;
      // Millions of values: plain loops, one check at the end.
      for (let i = 0; i < position.length; i++) if (!Number.isFinite(position[i])) broken++;
      for (let i = 0; i < corners.length; i++) if (corners[i]! >= count) broken++;
      checked += list.length;
    }
    expect(broken).toBe(0);
    expect(checked).toBe(index.buildings.length);
    // One building in the wrong quarter makes a part of 500 m.
    expect(wide).toBeLessThan(400);
  });

  it('cuts no hole into the beaches, and keeps the sea deep at quay walls', () => {
    const terrain = decodeTerrain(read('terrain.fpb'));
    const p = prepare({ terrain, roads, ground, places: { count: 0, names: [] } } as unknown as Parameters<typeof prepare>[0]);
    const at = (values: Float32Array, x: number, z: number) => bilinear(values, terrain.nx, terrain.nz, (x - terrain.x0) / terrain.step, (z - terrain.z0) / terrain.step);
    // The beach at South Parade Pier, once a pit of 3 m.
    for (const [x, z] of [[2230, 1840], [2260, 1850]] as const) expect(at(p.land, x, z)).toBeCloseTo(at(terrain.h, x, z), 3);
    // The end of the quay at Clarence Pier: the level of the quay (3.3 m) stops at its corner, once a tongue of sand.
    expect(at(p.land, 470, 1220)).toBeGreaterThan(3);
    for (const [x, z] of [[480, 1230], [485, 1232], [490, 1240]] as const) expect(at(p.land, x, z)).toBeLessThan(1);
    expect(at(p.land, 490, 1240)).toBeCloseTo(at(terrain.h, 490, 1240), 0);
    // The quays between the docks at HMS Victory, once a part of the sea with sand on it.
    for (const [x, z] of [[-200, -640], [-240, -645], [-140, -670]] as const) expect(at(p.coast, x, z)).toBeGreaterThan(0);
    let dry = 0;
    for (let k = 0; k < terrain.h.length; k++) if (p.coast[k]! <= -60 && terrain.h[k]! > 2.2) dry++;
    expect(dry, 'dry land that counts as open sea').toBe(0);
    // Land keeps its measured height everywhere, apart from the strip right behind the walls and the humps on the railway.
    levelTracks(roads, terrain);
    let lower = 0;
    for (let k = 0; k < terrain.h.length; k++) if (p.coast[k]! > 0 && p.land[k]! < terrain.h[k]! - 0.01) lower++;
    expect(lower).toBe(0);
    expect(at(p.coast, SPAWN.x, SPAWN.z)).toBeGreaterThan(-20);
    expect(p.lamps.count).toBeGreaterThan(5000);
    expect(p.lamps.data.every(Number.isFinite)).toBe(true);
  });

  it('knows walls and open coast', () => {
    const areas = groundAreas(ground);
    const docks = areas.filter((a) => a.type === GROUND.dock).reduce((n, a) => n + a.rings.length, 0);
    const kinds = Array.from(ground.coastKind);
    expect(wallLines(ground, areas).length).toBe(kinds.filter((k) => k === 1).length + docks);
    expect(openCoast(ground).length).toBe(kinds.filter((k) => k !== 1 && k !== 2).length);
  });
});

describe('trees in squares', () => {
  const random = new Rng(5);
  const rng = () => random.next();
  const count = 4000;
  const list = { data: new Float32Array(count * 4), kind: new Uint8Array(count) };
  for (let i = 0; i < count; i++) {
    list.data.set([rng() * 2000 - 1000, rng() * 20, rng() * 2000 - 1000, 1 + rng() * 14], i * 4);
    list.kind[i] = Math.floor(rng() * 4);
  }
  const squares = plots(list);

  it('keeps each tree once, with the model and tone that belong to its place', () => {
    const seen = new Map<string, [number, number]>();
    for (const p of squares) for (let i = 0; i < p.more.length / 2; i++) {
      const [x, y, z, h] = p.tree.subarray(i * 4, i * 4 + 4);
      expect(x! >= p.x0 && x! <= p.x1 && z! >= p.z0 && z! <= p.z1).toBe(true);
      seen.set([x, y, z, h].join(), [p.more[i * 2]!, p.more[i * 2 + 1]!]);
    }
    expect(seen.size).toBe(count);
    for (let i = 0; i < count; i++) {
      const [x, y, z, h] = list.data.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const kind = list.kind[i];
      const model = kind === 1 ? 4 : kind === 2 ? 5 : kind === 3 || h < 3 ? 3 : h > 11 ? 2 : r < 0.5 ? 0 : 1;
      const got = seen.get([x, y, z, h].join())!;
      expect(got[0]).toBe(model);
      expect(got[1]).toBeCloseTo(r, 5);
    }
  });

  it('finds the same reach as a count of all trees', () => {
    for (const [x, z] of [[0, 0], [700, -300], [-1500, 900], [5000, 0]] as const) {
      const all = Array.from({ length: count }, (_, i) => Math.hypot(list.data[i * 4]! - x, list.data[i * 4 + 2]! - z)).sort((a, b) => a - b);
      for (const p of squares) p.distance = Math.hypot(Math.max(0, p.x0 - x, x - p.x1), Math.max(0, p.z0 - z, z - p.z1));
      const sorted = [...squares].sort((a, b) => a.distance - b.distance);
      for (const limit of [1, 60, 500, 1500, count, count + 1]) {
        const within = (r: number) => all.filter((d) => d < r).length;
        const reach = reachOf(sorted, x, z, limit);
        if (reach > 40) expect(within(reach)).toBeLessThan(limit);
        if (reach < 255 * 40) expect(within(reach + 40)).toBeGreaterThanOrEqual(limit);
      }
    }
  });

  it('makes squares that are small enough to choose quickly', () => {
    expect(squares.length).toBeLessThanOrEqual(17 * 17);
    for (const p of squares) expect(Math.max(p.x1 - p.x0, p.z1 - p.z0)).toBeLessThanOrEqual(125);
  });

  it('knows when a crown stands between two points', () => {
    const one = plots({ data: Float32Array.of(50, 3, 50, 10), kind: Uint8Array.of(0) } as never);
    // The crown reaches from about 5 m to 13 m, and 3.6 m to each side.
    expect(crownBetween(one, [0, 8, 50], [100, 8, 50])).toBe(true);
    expect(crownBetween(one, [0, 8, 52], [100, 8, 52])).toBe(true);
    expect(crownBetween(one, [0, 8, 55], [100, 8, 55])).toBe(false);
    expect(crownBetween(one, [0, 14, 50], [100, 14, 50])).toBe(false);
    expect(crownBetween(one, [0, 4, 50], [100, 4, 50])).toBe(false);
    expect(crownBetween(one, [0, 8, 50], [40, 8, 50])).toBe(false);
  });
});
