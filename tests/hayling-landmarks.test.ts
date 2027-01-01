/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { chunkInHayling, inHayling } from '../src/core/areas';
import { CHUNK_SIZE } from '../src/core/city';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { BOARDS, place, STOPS, WAR_MEMORIAL } from '../src/landmarks/hayling-places';
import { GROUPS, HAYLING, Landmarks } from '../src/landmarks/index';
import { Kit } from '../src/landmarks/kit';
import { clue, districtOf } from '../src/ui/clues';
import { IDEAS } from '../src/ui/photo-ideas';
import type { Solid } from '../src/world/query';
import { haylingWorld } from './shore-world';

const models = (await Promise.all(HAYLING.map((g) => g.load()))).flatMap((g) => g.models);
const built = new Map(models.map((model) => {
  const [lo, hi] = [false, true].map((fine) => new Kit(fine, model.x, model.z)) as [Kit, Kit];
  model.build(lo);
  model.build(hi);
  return [model.id, { model, lo, hi }] as const;
}));
const get = (id: string) => built.get(id)!;
const world = haylingWorld();

/** Models with a part that people can walk under. */
const OPEN = ['langstone-bridge', 'langstone-mill', 'northney-yew', 'st-marys-hayling', 'st-peters-northney'];

const inside = (s: Solid, x: number, z: number): boolean => {
  let hit = false;
  for (let i = 0, j = s.xs.length - 1; i < s.xs.length; j = i++) {
    if (s.zs[i]! > z !== s.zs[j]! > z && x < ((s.xs[j]! - s.xs[i]!) * (z - s.zs[i]!)) / (s.zs[j]! - s.zs[i]!) + s.xs[i]!) hit = !hit;
  }
  return hit;
};
const topAt = (solids: readonly Solid[], x: number, z: number): number => solids.reduce((y, s) => (inside(s, x, z) ? Math.max(y, s.top) : y), -Infinity);

describe('the models of Hayling Island', () => {
  it('stand in the squares of the island, and no other model does', async () => {
    for (const m of models) expect(inHayling(m.x, m.z), m.id).toBe(true);
    for (const g of HAYLING) expect(chunkInHayling(Math.floor(g.x / CHUNK_SIZE), Math.floor(g.z / CHUNK_SIZE))).toBe(true);
    const others = (await Promise.all(GROUPS.map((g) => g.load()))).flatMap((g) => g.models);
    for (const m of others) expect(inHayling(m.x, m.z), m.id).toBe(false);
  });

  // A player in Portsmouth must not download them, and before the island is there its ground heights are wrong.
  it('wait until the world shows the island', async () => {
    let show = (): void => {};
    const shown = new Promise<void>((done) => (show = done));
    const system = new Landmarks();
    const waiting = (system as unknown as { waiting: unknown[] }).waiting;
    (system as unknown as { loadNext: () => Promise<void> }).loadNext = vi.fn(async () => {});
    const ctx = { scene: { add: () => {} }, options: { at: null }, player: { position: { x: 0, z: 0 } }, areas: { shown } };
    await system.init(ctx as never);
    for (const g of HAYLING) expect(waiting).not.toContain(g);
    expect(waiting.length).toBe(GROUPS.length);
    show();
    await shown;
    await Promise.resolve();
    for (const g of HAYLING) expect(waiting).toContain(g);
  });

  it('reach into the ground everywhere, and no foot hangs in the air', () => {
    for (const { model, lo } of built.values()) {
      const ground = new Map<string, number>();
      for (const s of lo.solids) {
        for (let i = 0; i < s.xs.length; i++) {
          const key = `${s.xs[i]!.toFixed(1)},${s.zs[i]!.toFixed(1)}`;
          ground.set(key, Math.min(ground.get(key) ?? Infinity, s.bottom));
        }
      }
      // The lowest solid over each corner of the ground plan starts below the ground. Roofs, decks and crowns lie over others.
      const low = lo.solids.filter((s) => {
        const [x, z] = [Array.from(s.xs).reduce((a, v) => a + v, 0) / s.xs.length, Array.from(s.zs).reduce((a, v) => a + v, 0) / s.zs.length];
        return !lo.solids.some((o) => o !== s && o.bottom < s.bottom - 0.01 && inside(o, x, z));
      });
      for (const s of low) {
        const [x, z] = [Array.from(s.xs).reduce((a, v) => a + v, 0) / s.xs.length, Array.from(s.zs).reduce((a, v) => a + v, 0) / s.zs.length];
        // The case of a board hangs between its posts.
        if (s.label === 'Notice board' || s.label === 'Sign') continue;
        // Roofs of the porches, the beams of the bridge, the mill store and the crown of the yew lie on posts and trunks, well above the ground.
        if (OPEN.includes(model.id) && s.bottom > world.groundHeight(x, z) + 0.6) continue;
        expect(s.bottom, `${model.id} "${s.label}" at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(world.groundHeight(x, z) + 0.05);
      }
    }
  });

  it('cost no more than the models of Portsmouth', () => {
    for (const { model, lo, hi } of built.values()) {
      expect(hi.triangles, model.id).toBeLessThan(16000);
      expect(lo.triangles, model.id).toBeLessThan(5000);
    }
    expect([...built.values()].reduce((n, b) => n + b.lo.triangles, 0)).toBeLessThan(16000);
  });
});

describe('Sinah Common battery', () => {
  const { lo } = get('sinah-battery');
  it('has two rings that a visitor and a gull can walk into', () => {
    for (const [x, z, gap] of [[6930.5, 573.5, 97], [6921, 606, 36]] as const) {
      const floor = topAt(lo.solids, x, z);
      expect(floor - world.groundHeight(x, z)).toBeGreaterThan(-0.1);
      expect(floor - world.groundHeight(x, z)).toBeLessThan(0.4);
      // Walls all round, and one gap: the angle counts anticlockwise from north. The shelter stands beside the gap.
      let high = 0;
      for (let a = 0; a < 360; a += 5) {
        const t = (-a * Math.PI) / 180;
        let wall = -Infinity;
        for (let r = 5.7; r < 7; r += 0.1) wall = Math.max(wall, topAt(lo.solids, x + Math.sin(t) * r, z - Math.cos(t) * r));
        if (wall > floor + 1) high++;
        if (Math.abs(a - gap) < 15) expect(wall, `way in at ${a}`).toBeLessThan(floor + 0.1);
      }
      expect(high / 72).toBeGreaterThan(0.68);
    }
  });
});

describe('the caisson', () => {
  const { lo, model } = get('mulberry-caisson');
  const along = (v: number, u: number): [number, number] => {
    const a = (-13 * Math.PI) / 180;
    return [model.x + u * Math.cos(a) - v * Math.sin(a), model.z + u * Math.sin(a) + v * Math.cos(a)];
  };

  it('is about 60 m long, 18 m wide at its foot, and lies along 347 degrees', () => {
    const [vs, us]: [number[], number[]] = [[], []];
    for (const s of lo.solids) for (let i = 0; i < s.xs.length; i++) {
      const [dx, dz] = [s.xs[i]! - model.x, s.zs[i]! - model.z], a = (-13 * Math.PI) / 180;
      us.push(dx * Math.cos(a) + dz * Math.sin(a));
      vs.push(-dx * Math.sin(a) + dz * Math.cos(a));
    }
    expect(Math.max(...vs) - Math.min(...vs)).toBeGreaterThan(58);
    expect(Math.max(...vs) - Math.min(...vs)).toBeLessThan(66);
    expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(16);
    expect(Math.max(...us) - Math.min(...us)).toBeLessThan(20);
  });

  it('stands on the sea bed and shows above the water at every tide', () => {
    for (let v = -30; v <= 33; v += 3) for (const u of [-4, 2.2, 8.5]) {
      const [x, z] = along(v, u);
      const foot = Math.min(...lo.solids.filter((s) => inside(s, x, z)).map((s) => s.bottom));
      if (foot < Infinity) expect(foot, `${u}, ${v}`).toBeLessThan(world.groundHeight(x, z));
    }
    // The highest tides here reach about 2.4 m above datum.
    const tops = lo.solids.map((s) => s.top);
    expect(Math.max(...tops)).toBeGreaterThan(4.5);
    expect(Math.max(...tops)).toBeLessThan(6);
    for (const [from, to] of [[-30, -7], [-5, 18], [21, 33]] as const) {
      const [x, z] = along((from + to) / 2, 2.2);
      expect(Math.max(...lo.solids.filter((s) => Math.hypot(s.xs[0]! - x, s.zs[0]! - z) < 14).map((s) => s.top)), `piece from ${from}`).toBeGreaterThan(2.4);
    }
  });
});

describe('the bridges at Langstone', () => {
  const { lo } = get('langstone-bridge');
  const road = lo.solids.filter((s) => s.label === 'Langstone Bridge');
  it('carry the road on 28 rows of columns, for 29 spans, and nothing stands in the way of the cars', () => {
    const beams = road.filter((s) => s.top - s.bottom < 0.7);
    expect(beams.length).toBe(28);
    for (const s of road) {
      // The road rises from 4.3 m in the south to 4.9 m in the north, and its deck is 0.9 m deep.
      const t = (-4226.7 - s.zs[0]!) / 271.2;
      expect(s.top).toBeLessThan(4.3 + 0.6 * t - 0.85);
    }
  });

  it('show the feet of the railway bridge at low tide, and high tide covers nearly all of them', () => {
    const feet = lo.solids.filter((s) => s.label === 'Feet of the old railway bridge');
    const up = (tide: number): number => feet.filter((s) => s.top > tide).length / feet.length;
    expect(feet.length).toBeGreaterThanOrEqual(90);
    expect(up(-1.8)).toBe(1);
    expect(up(2)).toBeGreaterThan(0);
    expect(up(2)).toBeLessThan(0.05);
    const zs = feet.flatMap((s) => Array.from(s.zs));
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(300);
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(345);
  });
});

describe('cards, boards and stops', () => {
  const cards = CATALOGUE.filter((l) => inHayling(l.x, l.z));

  it('gives four places a card, each with a model and a clue that does not say its name', () => {
    expect(cards.map((l) => l.id)).toEqual(['sinah-battery', 'mulberry-caisson', 'chichester-harbour', 'langstone-bridge']);
    for (const l of cards) {
      expect(built.has(l.model!), l.id).toBe(true);
      expect(districtOf(l)).toBe('Hayling Island');
      expect(clue(l)).toMatch(/ near [A-Z].*, Hayling Island$/);
      expect(clue(l)).not.toContain(l.name);
    }
    expect(IDEAS.filter((i) => cards.some((l) => l.id === i.place)).length).toBe(2);
  });

  it('has six boards and four stops with short, plain texts', () => {
    expect(BOARDS.length).toBe(6);
    expect(STOPS.map((s) => s.id)).toEqual(['signal', 'halt', 'shore', 'last-station']);
    const all = [...BOARDS, ...STOPS];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of all) {
      expect(p.text.length, p.id).toBeGreaterThan(40);
      expect(p.text.length, p.id).toBeLessThanOrEqual(220);
      expect(p.text, p.id).toMatch(/[.!?]$/);
      expect(p.text, p.id).not.toMatch(/[‐-―]|\p{Extended_Pictographic}/u);
      expect(inHayling(p.x, p.z), p.id).toBe(true);
      expect(world.groundHeight(p.x, p.z), `${p.id} stands on dry land`).toBeGreaterThan(2.5);
    }
    expect(() => place(BOARDS, 'nowhere')).toThrow();
  });

  it('puts a board with the right height at each place', () => {
    const solids = [...built.values()].flatMap((b) => b.lo.solids).filter((s) => s.label === 'Notice board');
    for (const p of BOARDS) {
      const here = solids.filter((s) => Math.hypot(s.xs[0]! - p.x, s.zs[0]! - p.z) < 1.6);
      expect(here.length, p.id).toBeGreaterThanOrEqual(3);
      const ground = world.groundHeight(p.x, p.z);
      expect(Math.max(...here.map((s) => s.top)) - ground, p.id).toBeGreaterThan(1.9);
      expect(Math.max(...here.map((s) => s.top)) - ground, p.id).toBeLessThan(2.4);
    }
  });

  it('has the war memorial all year, on free ground beside the road', () => {
    const { lo, hi } = get('hayling-war-memorial'), { x, z } = WAR_MEMORIAL;
    for (const kit of [lo, hi]) expect(topAt(kit.solids, x, z) - world.groundHeight(x, z)).toBeCloseTo(2.5, 1);
    for (const [dx, dz] of [[0, 0], [-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]] as const) expect(world.surface(x + dx, z + dz, 60).kind).toBe('ground');
  });

  it('follows the line of the old railway from north to south', () => {
    for (let i = 1; i < STOPS.length; i++) expect(STOPS[i]!.z).toBeGreaterThan(STOPS[i - 1]!.z);
  });
});

describe('footprints of Hayling Island', () => {
  it('name real map buildings and only models that exist', () => {
    const list = JSON.parse(readFileSync(resolve('src/landmarks/footprints-hayling.json'), 'utf8')) as { id: string; osm: string[]; area?: [number, number][][] }[];
    for (const f of list) {
      expect(built.has(f.id), f.id).toBe(true);
      for (const id of f.osm) expect(id).toMatch(/^(way|relation)\/\d+$/);
      for (const ring of f.area ?? []) for (const [x, z] of ring) expect(Math.hypot(x - get(f.id).model.x, z - get(f.id).model.z), f.id).toBeLessThan(70);
    }
    expect(new Set(list.flatMap((f) => f.osm)).size).toBe(list.flatMap((f) => f.osm).length);
  });
});
