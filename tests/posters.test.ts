/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeRegion } from '../src/core/city';
import { parseContainer } from '../src/core/container';
import { PHONE } from '../src/ui/poster-art';
import { before, foundPosters, HUNT, huntMedal, inPicture, nearestPoster, nextMedal, openView, POSTERS, readable, WIDTH } from '../src/ui/poster-rule';
import { defaultProgress, readSave } from '../src/ui/store';
import { insideRing } from '../src/world/build/polygon';

const CITY = resolve(import.meta.dirname, '../city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));
const wall = POSTERS.find((p) => p.kind === 'wall')!;
const board = POSTERS.find((p) => p.kind === 'board')!;
const all = POSTERS.map((p) => p.id);

describe('posters of Pompey Billy', () => {
  it('has twelve of them, spread over the city', () => {
    expect(POSTERS.length).toBe(12);
    expect(new Set(all).size).toBe(12);
    for (const p of POSTERS) for (const q of POSTERS) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(250);
    for (const p of POSTERS) expect(p.place).toMatch(/^[A-Z][^.]{12,50}$/);
  });

  it('has a telephone number that Ofcom keeps for drama, so nobody gets a call', () => {
    // https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama
    const digits = PHONE.replaceAll(' ', '');
    expect(digits).toMatch(/^01632960\d{3}$/);
  });

  it('gives bronze for 3, silver for 6 and gold for all 12', () => {
    expect([0, 1, 2, 3, 5, 6, 11, 12].map(huntMedal)).toEqual([null, null, null, 'bronze', 'bronze', 'silver', 'silver', 'gold']);
    expect(nextMedal(0)).toEqual({ medal: 'bronze', more: 3 });
    expect(nextMedal(3)).toEqual({ medal: 'silver', more: 3 });
    expect(nextMedal(11)).toEqual({ medal: 'gold', more: 1 });
    expect(nextMedal(12)).toBeNull();
    expect(HUNT.need[2]).toBe(POSTERS.length);
  });

  it('counts a poster only for a gull that can read it', () => {
    const at = (p: typeof wall, metres: number, up = 3) => {
      const { x, z } = before(p, metres);
      return readable(p, x, z, up);
    };
    expect(at(wall, 15)).toBe(true);
    expect(at(wall, 40)).toBe(false);
    expect(at(wall, 5, 30)).toBe(false);
    // Through the wall nobody can read, but a board has a poster on both sides.
    expect(at(wall, -10)).toBe(false);
    expect(at(board, -10)).toBe(true);
    // From along the wall it is only a line.
    expect(readable(wall, wall.x + Math.cos(wall.yaw) * 10, wall.z + Math.sin(wall.yaw) * 10, 0)).toBe(false);
    expect(inPicture(0.2, -0.5, true)).toBe(true);
    expect(inPicture(0.2, -0.5, false)).toBe(false);
    expect(inPicture(1.1, 0, true)).toBe(false);
  });

  it('sees nothing through a house, and the wall of the poster is not in the way', () => {
    const house = (from: number, to: number) => (x: number) => (x > from && x < to ? 9 : 0);
    expect(openView([0, 6, 0], [20, 3, 0], house(20.1, 40))).toBe(true);
    expect(openView([0, 6, 0], [20, 3, 0], house(8, 12))).toBe(false);
    expect(openView([0, 30, 0], [20, 3, 0], house(3, 6))).toBe(true);
  });

  it('leads to the nearest one that is missing, until there is none', () => {
    const { x, z } = before(wall, 5);
    expect(nearestPoster(x, z, [])).toBe(wall);
    expect(nearestPoster(x, z, [wall.id])).not.toBe(wall);
    expect(nearestPoster(x, z, all)).toBeNull();
  });

  it('keeps the finds in the save, and an older save has none', () => {
    expect(defaultProgress().posters).toEqual([]);
    expect(readSave('{"progress":{"photos":["tower-sunset"]}}').progress.posters).toEqual([]);
    expect(readSave('{"progress":{"posters":"all of them"}}').progress.posters).toEqual([]);
    const { posters } = readSave('{"progress":{"posters":["fratton","fratton",7,"moon"]}}').progress;
    expect(posters).toEqual(['fratton', 'moon']);
    // A word from somewhere else is not a find.
    expect(foundPosters(posters).map((p) => p.id)).toEqual(['fratton']);
  });

  it.skipIf(!hasCity)('hangs on real walls, and the boards stand in the open', () => {
    const regions = readdirSync(CITY).filter((f) => /^region_.*\.fpb$/.test(f)).map((f) => {
      const raw = gunzipSync(readFileSync(resolve(CITY, f)));
      return decodeRegion(parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));
    });
    /** Distance to the nearest wall of any building, and whether the point is inside of one. */
    const nearest = (x: number, z: number) => {
      let distance = Infinity;
      let inside = false;
      for (const r of regions) {
        const { start, xs, zs } = r.rings;
        for (let b = 0; b < r.count; b++) {
          const s = start[b]!;
          const e = start[b + 1]!;
          if (Math.hypot(xs[s]! - x, zs[s]! - z) > 200) continue;
          const ring: number[] = [];
          for (let k = s, j = e - 1; k < e; j = k++) {
            ring.push(xs[k]!, zs[k]!);
            const dx = xs[k]! - xs[j]!;
            const dz = zs[k]! - zs[j]!;
            const t = Math.min(1, Math.max(0, ((x - xs[j]!) * dx + (z - zs[j]!) * dz) / (dx * dx + dz * dz || 1)));
            distance = Math.min(distance, Math.hypot(xs[j]! + dx * t - x, zs[j]! + dz * t - z));
          }
          inside ||= insideRing(ring, x, z);
        }
      }
      return { distance, inside };
    };
    for (const p of POSTERS) {
      const side = (across: number, out: number) => nearest(p.x + Math.cos(p.yaw) * across + Math.sin(p.yaw) * out, p.z + Math.sin(p.yaw) * across - Math.cos(p.yaw) * out);
      // In front of both ends there is air.
      for (const end of [-WIDTH / 2, WIDTH / 2]) {
        expect(side(end, 0.5).inside, p.id).toBe(false);
        if (p.kind === 'wall') {
          expect(side(end, 0).distance, p.id).toBeLessThan(0.05);
          expect(side(end, -0.4).inside, p.id).toBe(true);
        } else expect(side(end, 0).distance, p.id).toBeGreaterThan(3);
      }
    }
  });
});
