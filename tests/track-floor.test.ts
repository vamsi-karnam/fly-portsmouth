import type { Mesh } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROAD, ROAD_FLAG } from '../src/core/city';
import type { GameContext } from '../src/core/contracts';
import { Bed } from '../src/rail/bed';
import { lines } from '../src/rail/line';
import { TRACK_UP } from '../src/world/build/markings';
import { inCrossing } from '../src/world/build/railway';
import type { Solid } from '../src/world/query';
import { hasCity, streets, type Streets } from './town';

/** Calls visit for the middle of each drawn triangle that looks up. */
function tops(mesh: Mesh, visit: (x: number, y: number, z: number) => void): void {
  const at = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const ux = at.getX(b) - at.getX(a), uy = at.getY(b) - at.getY(a), uz = at.getZ(b) - at.getZ(a);
    const vx = at.getX(c) - at.getX(a), vy = at.getY(c) - at.getY(a), vz = at.getZ(c) - at.getZ(a);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(ny) < 0.6 * Math.hypot(nx, ny, nz)) continue;
    visit((at.getX(a) + at.getX(b) + at.getX(c)) / 3, (at.getY(a) + at.getY(b) + at.getY(c)) / 3, (at.getZ(a) + at.getZ(b) + at.getZ(c)) / 3);
  }
}

describe.runIf(hasCity)('the gull on the railway', () => {
  let city: Streets, bed: Bed;
  const solids: Solid[] = [];
  beforeAll(() => {
    city = streets([]);
    bed = new Bed(lines(), inCrossing);
    const { query } = city;
    const world = {
      groundHeight: (x: number, z: number) => query.groundHeight(x, z), surface: (x: number, z: number, y: number) => query.surface(x, z, y),
      addSolid: (s: Solid) => (solids.push(s), query.addSolid(s)),
    };
    for (const _ of bed.build({ world } as unknown as GameContext));
  });

  it('stands on top of the drawn stones and rails, not in them or below them', () => {
    let seen = 0, deep = 0;
    const low: string[] = [];
    const look = (mesh: Mesh) => tops(mesh, (x, y, z) => {
      const { y: top } = city.query.surface(x, z, y + 0.3);
      seen++;
      if (top < y - 0.06) (deep++, low.length < 12 && low.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${(y - top).toFixed(2)} m below`));
    });
    for (const { group } of (bed as unknown as { squares: { group: Mesh }[] }).squares) look(group.children[0] as Mesh);
    expect(seen).toBeGreaterThan(15_000);
    expect({ share: +(deep / seen).toFixed(3), low: deep / seen < 0.02 ? [] : low }).toEqual({ share: expect.closeTo(0, 1), low: [] });
  });

  it('stands on the rails where they are drawn, and on the painted ones at the low level', () => {
    const [x, z] = [470, -16];
    for (let i = 0; i < 4000; i++) bed.update(x, z, 'medium');
    const { rails } = (bed as unknown as { squares: { x: number; z: number; rails: Mesh | null }[] }).squares.find((q) => Math.abs(q.x - x) <= 500 && Math.abs(q.z - z) <= 500)!;
    let seen = 0, off = 0;
    const heights: number[] = [];
    tops(rails!, (rx, ry, rz) => {
      seen++;
      const { y } = city.query.surface(rx, rz, ry + 0.2);
      if (Math.abs(y - ry) > 0.05) off++;
      heights.push(rx, rz, y);
    });
    expect(seen).toBeGreaterThan(500);
    expect(off / seen).toBeLessThan(0.02);
    bed.update(x, z, 'low');
    let lower = 0;
    for (let i = 0; i < heights.length; i += 3) if (city.query.surface(heights[i]!, heights[i + 1]!, heights[i + 2]! + 0.2).y < heights[i + 2]! - 0.1) lower++;
    expect(lower / seen).toBeGreaterThan(0.95);
  });

  it('stands on the painted ballast of the sidings', () => {
    const { roads, query } = city, { start, xs, zs } = roads.lines;
    let seen = 0;
    for (let e = 0; e < roads.count; e++) {
      if (roads.cls[e] !== ROAD.rail || roads.flags[e]! & (ROAD_FLAG.tunnel | ROAD_FLAG.bridge)) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const x = (xs[k]! + xs[k + 1]!) / 2, z = (zs[k]! + zs[k + 1]!) / 2;
        if (inCrossing(x, z) || query.isWater(x, z)) continue;
        seen++;
        expect(query.surface(x, z).y - query.groundHeight(x, z), `${x}, ${z}`).toBeGreaterThanOrEqual(TRACK_UP);
      }
    }
    expect(seen).toBeGreaterThan(500);
  });

  it('leaves people a way over a low bed: its stones are no wall', () => {
    const stones = new Set(solids.filter((s) => s.underfoot).map((s) => s.xs)), walls = solids.filter((s) => !s.underfoot);
    expect(stones.size).toBeGreaterThan(2000);
    expect(walls.length).toBeGreaterThan(100);
    let met = 0;
    for (const { xs, zs } of solids) {
      const x = (xs[0]! + xs[2]!) / 2, z = (zs[0]! + zs[2]!) / 2;
      city.query.outlines(x, z, x, z, (ring) => { if (stones.has(ring)) met++; });
    }
    expect(met).toBe(0);
  });
});
