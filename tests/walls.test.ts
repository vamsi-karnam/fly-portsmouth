/// <reference types="node" />
/**
 * Nobody walks through a wall. The test runs the real simulation with all houses and landmarks at places in the whole
 * city, by day, in the evening and at some places in the morning, when people jog, with a gull that makes people run after it. It has its own list of outlines, so it does not
 * trust the code that it checks. The railway is there too: its embankments, its closed level crossing and its tracks, where
 * nobody may stand.
 *
 * WALLS_MINUTES=5 is the long check. WALLS_REPORT=file.json writes the numbers of each place and the first faults.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILDING, BUILDING_FLAG } from '../src/core/city';
import { centre } from '../src/festive/christmas/centre';
import { Decor } from '../src/festive/christmas/decor';
import { streets as decorated } from '../src/festive/christmas/streets';
import { GROUPS } from '../src/landmarks/index';
import { Kit } from '../src/landmarks/kit';
import type { Conditions } from '../src/life/sim/demand';
import type { Person } from '../src/life/sim/person';
import { Bed } from '../src/rail/bed';
import { LevelCrossing } from '../src/rail/crossing';
import { lines } from '../src/rail/line';
import { shutWays } from '../src/rail/railway';
import { CityFooting } from '../src/life/sim/footing';
import { inCrossing } from '../src/world/build/railway';
import type { GameContext } from '../src/core/contracts';
import type { Solid } from '../src/world/query';
import { hasCity, streets, town, type Streets } from './town';

const only = process.env.WALLS_PLACE;
const PLACES: readonly (readonly [string, number, number])[] = ([
  ['Commercial Road', 1331, -737], ['Guildhall', 1060, -110], ['Gunwharf Quays', 0, 60], ['The Hard', -30, -150], ['Dockyard', 60, -420],
  ['Old Portsmouth', 60, 720], ['High Street, Old Portsmouth', 330, 560], ['University', 800, 60], ['Kings Road', 1000, 660], ['Palmerston Road', 1395, 1180],
  ['Southsea terraces', 1900, 1050], ['Albert Road', 2100, 760], ['Clarence Pier', 480, 1150], ['South Parade', 2255, 1800], ['Castle Road', 1000, 900],
  ['Fratton', 2250, 200], ['Fratton Road', 2300, -400], ['Kingston Road', 2250, -1300], ['North End', 2100, -2300], ['Copnor', 3150, -1500], ['Milton', 3500, 500],
  ['Hilsea', 2381, -4613], ['Cosham High Street', 2700, -5600], ['Port Solent', 200, -5400], ['Drayton', 4400, -5500], ['Anchorage Park', 3700, -3600],
  ['Stamshaw', 1700, -2400], ['Eastney', 3700, 1500],
  ['Harbour Station', -30, -70], ['Portsmouth & Southsea Station', 1166, -262], ['Fratton Station', 2412, -72], ['Hilsea Station', 2700, -4000], ['Cosham level crossing', 2721, -5127],
] as [string, number, number][]).filter(([name]) => !only || name === only);
const DAY: Conditions = { hours: 13, weekday: 6, rain: 0, temperature: 19, cloud: 0.2, wind: 3, daylight: 1 };
const EVENING: Conditions = { hours: 18.7, weekday: 5, rain: 0, temperature: 9, cloud: 0.4, wind: 4, daylight: 0.1 };
/** Early on a working day, when many people run. */
const MORNING: Conditions = { hours: 7.5, weekday: 3, rain: 0, temperature: 12, cloud: 0.4, wind: 3, daylight: 1 };
const JOGGED = new Set(['Old Portsmouth', 'High Street, Old Portsmouth', 'Clarence Pier', 'South Parade', 'Eastney', 'Guildhall', 'The Hard', 'Hilsea', 'Port Solent', 'Harbour Station', 'Cosham level crossing']);
const FRAME = 1 / 30;
const MINUTES = Number(process.env.WALLS_MINUTES ?? 0.5);

/** Running lines, as short pieces on a grid. */
class Tracks {
  private readonly cells = new Map<string, [ax: number, ay: number, az: number, bx: number, by: number, bz: number][]>();
  constructor() {
    for (const { p, count } of lines().pieces) {
      for (let i = 0; i + 1 < count; i++) {
        const o = i * 3, key = `${Math.floor(p[o]! / 20)},${Math.floor(p[o + 2]! / 20)}`;
        this.cells.set(key, [...(this.cells.get(key) ?? []), [p[o]!, p[o + 1]!, p[o + 2]!, p[o + 3]!, p[o + 4]!, p[o + 5]!]]);
      }
    }
  }
  /** True for feet between the rails or right beside them, where a train would touch somebody. */
  has(x: number, y: number, z: number): boolean {
    const i = Math.floor(x / 20), j = Math.floor(z / 20);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [ax, ay, az, bx, by, bz] of this.cells.get(`${a},${b}`) ?? []) {
      const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - ax - ex * t, z - az - ez * t) < 1.45 && Math.abs(y - ay - (by - ay) * t) < 2) return true;
    }
    return false;
  }
}

interface Block { xs: ArrayLike<number>; zs: ArrayLike<number>; bottom: number; top: number; name: string }

/** All outlines that a person cannot walk through, on a grid of their own. */
class Blocks {
  private readonly cells = new Map<string, Block[]>();
  constructor(list: readonly Block[]) {
    for (const b of list) {
      const xs = Array.from(b.xs), zs = Array.from(b.zs);
      for (let i = Math.floor((Math.min(...xs) - 1) / 20); i <= Math.floor((Math.max(...xs) + 1) / 20); i++) {
        for (let j = Math.floor((Math.min(...zs) - 1) / 20); j <= Math.floor((Math.max(...zs) + 1) / 20); j++) {
          const key = `${i},${j}`;
          this.cells.set(key, [...(this.cells.get(key) ?? []), b]);
        }
      }
    }
  }
  near(x: number, y: number, z: number): Block[] {
    return (this.cells.get(`${Math.floor(x / 20)},${Math.floor(z / 20)}`) ?? []).filter((b) => b.bottom < y + 1.7 && b.top > y + 0.6);
  }
  /** The outline around a point, or null. */
  inside(x: number, y: number, z: number): Block | null {
    return this.near(x, y, z).find((b) => holds(b, x, z)) ?? null;
  }
  /** The outline that a straight step touches, or null. */
  crossed(ax: number, az: number, bx: number, bz: number, y: number): Block | null {
    for (const b of this.near(bx, y, bz)) {
      for (let i = 0, j = b.xs.length - 1; i < b.xs.length; j = i++) {
        const px = b.xs[j]!, pz = b.zs[j]!, qx = b.xs[i]!, qz = b.zs[i]!;
        const s = (x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
        const t = (x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
        if (s(ax, az) * s(bx, bz) < 0 && t(px, pz) * t(qx, qz) < 0) return b;
      }
    }
    return null;
  }
}
function holds({ xs, zs }: Block, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) if (zs[i]! > z !== zs[j]! > z && x < ((xs[j]! - xs[i]!) * (z - zs[i]!)) / (zs[j]! - zs[i]!) + xs[i]!) inside = !inside;
  return inside;
}

function blocksOf({ regions, solids }: Streets): Blocks {
  const list: Block[] = solids.map((s) => ({ xs: s.xs, zs: s.zs, bottom: s.bottom, top: s.top, name: s.label ?? 'landmark' }));
  for (const r of regions) {
    for (let i = 0; i < r.count; i++) {
      // Landmarks bring their own solids, and a roof on posts has no walls.
      if (r.flags[i]! & BUILDING_FLAG.landmark || r.type[i] === BUILDING.canopy) continue;
      const a = r.rings.start[i]!, b = r.rings.start[i + 1]!;
      list.push({ xs: r.rings.xs.subarray(a, b), zs: r.rings.zs.subarray(a, b), bottom: r.base[i]! - 2, top: r.base[i]! + Math.max(1.8, r.eaves[i]!), name: `building ${r.i},${r.j},${i}` });
    }
  }
  return new Blocks(list);
}

/** Why somebody went into a wall: what they did, and whether the planned way was wrong or something pushed them. */
function cause(p: Person, blocks: Blocks, city: Streets): string {
  if (p.mode !== 'walk') return p.mode;
  const at = p.corner * 3, [ax, az, , bx, bz] = p.path.slice(at, at + 5);
  const planned = bx !== undefined && (blocks.crossed(ax!, az!, bx, bz!, p.y) ?? blocks.inside(ax!, p.y, az!) ?? blocks.inside(bx, p.y, bz!));
  if (!planned) return 'walk, pushed or cut';
  return at + 6 >= p.path.length && p.next ? 'walk, corner' : city.ways.isFoot(p.edge) ? 'walk, footway' : 'walk, pavement';
}

export interface Result { place: string; when: string; people: number; wanted: number; inside: number; crossings: number; onTrack: number; stuck: number; trembling: number; ms: number; causes: Record<string, number>; faults: string[]; odd: string[] }

function watch(city: Streets, blocks: Blocks, tracks: Tracks, closed: readonly (readonly number[])[], [place, x, z]: readonly [string, number, number], c: Conditions, minutes: number): Result {
  const { traffic, people, footing } = town(city, 3), viewer = { x, z, sees: () => false };
  footing.close(closed);
  traffic.populate(viewer, 320, 52, c, 0, Infinity);
  people.populate(viewer, 176, 80, c, 0, Infinity);
  const causes: Record<string, number> = {}, faults: string[] = [];
  const out: Result = { place, when: c === DAY ? 'day' : c === MORNING ? 'morning' : 'evening', people: 0, wanted: 0, inside: 0, crossings: 0, onTrack: 0, stuck: 0, trembling: 0, ms: 0, causes, faults, odd: [] };
  const was = new Map<Person, { x: number; z: number; walked: number; far: number }>();
  const stuck = new Set<Person>(), trembling = new Set<Person>(), within = new Set<Person>();
  let gull: Person | null = null, warden: Person | null = null;
  const steps = Math.round(minutes * 60 * 30);
  for (let i = 0; i < steps; i++) {
    traffic.populate(viewer, 320, 52, c, FRAME);
    traffic.step(FRAME);
    const from = performance.now();
    people.populate(viewer, 176, 80, c, FRAME);
    people.step(FRAME);
    people.chat(FRAME);
    out.ms += performance.now() - from;
    // Every ten seconds the gull sits down near somebody, who runs after it and then goes back.
    if (i % 300 === 60) {
      const free = people.people.filter((p) => p.stance === 'stand' && (p.mode === 'walk' || p.mode === 'stay' || p.mode === 'follow'));
      gull = free[(i * 7) % Math.max(1, free.length)] ?? null;
      if (gull) people.chase(gull, gull.x + Math.sin(i) * 5.5, gull.z + Math.cos(i) * 5.5);
    } else if (gull && i % 300 === 240) {
      if (people.people.includes(gull)) people.calm(gull);
      gull = null;
    }
    if (i % 1800 === 90) warden = people.warden(x + Math.sin(i) * 20, z + Math.cos(i) * 20);
    if (warden && i % 1800 === 1500) {
      warden.goal = null;
      people.calm(warden);
      warden = null;
    }
    for (const p of people.people) {
      const hit = blocks.crossed(p.lastX, p.lastZ, p.x, p.z, p.y), inside = blocks.inside(p.x, p.y, p.z);
      if (inside) out.inside++;
      if (tracks.has(p.x, p.y, p.z) && !out.onTrack++) faults.push(`on the track, ${p.mode}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} edge ${p.edge} at ${p.at.toFixed(1)}`);
      if (hit) {
        out.crossings++;
        const why = cause(p, blocks, city);
        causes[why] = (causes[why] ?? 0) + 1;
        if (faults.length < 12) faults.push(`${why}: ${p.lastX.toFixed(2)}, ${p.lastY.toFixed(2)}, ${p.lastZ.toFixed(2)} to ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} ${hit.name} ${hit.bottom} to ${hit.top} edge ${p.edge} at ${p.at.toFixed(1)}`);
      } else if (inside && !within.has(p)) {
        within.add(p);
        causes['appears inside'] = (causes['appears inside'] ?? 0) + 1;
        faults.push(`appears inside, ${p.mode}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} ${inside.name} ${inside.bottom} to ${inside.top} edge ${p.edge}`);
      }
      if (p.idle > 25 && !p.goal && !stuck.has(p)) {
        stuck.add(p);
        out.odd.push(`stuck ${p.mode} ${p.stance} ${p.goal ? 'warden ' : ''}${p.x.toFixed(1)}, ${p.z.toFixed(1)} edge ${p.edge}`);
      }
    }
    out.people += people.people.length / steps;
    out.wanted += people.wantedCount / steps;
    if (i % 15 === 0) for (const [p, o] of was) o.far = Math.max(o.far, Math.hypot(p.x - o.x, p.z - o.z));
    if (i % 300) continue;
    for (const p of people.people) {
      const o = was.get(p);
      // Ten seconds of steps without a way made.
      if (o && p.mode === 'walk' && p.walked - o.walked > 5 && o.far < 1.6 && !trembling.has(p)) {
        trembling.add(p);
        out.odd.push(`trembling ${p.x.toFixed(1)}, ${p.z.toFixed(1)} edge ${p.edge} pace ${p.pace.toFixed(1)} walked ${(p.walked - o.walked).toFixed(1)} side ${p.side} dir ${p.dir} at ${p.at.toFixed(1)} of ${city.ways.lengthOf(p.edge).toFixed(1)} path ${p.path.map((v) => v.toFixed(1)).join(' ')}`);
      }
      was.set(p, { x: p.x, z: p.z, walked: p.walked, far: 0 });
    }
  }
  out.stuck = stuck.size;
  out.trembling = trembling.size;
  out.ms /= steps;
  return out;
}

const models = hasCity ? (await Promise.all(GROUPS.map((g) => g.load()))).flatMap((g) => g.models) : [];

describe.runIf(hasCity)('walls', () => {
  const city = hasCity ? streets(null, (query) => {
    const solids: Solid[] = [];
    for (const m of models) {
      if (m.floats) continue;
      const kit = new Kit(false, m.x, m.z);
      m.build(kit);
      solids.push(...kit.solids);
    }
    for (const place of [...centre, ...decorated]) {
      const kit = new Decor(false, place.x, place.z, (x, z) => query.groundHeight(x + place.x, z + place.z));
      for (const part of place.parts) part(kit);
      while (!kit.done) kit.work(1000);
      if (!place.water) solids.push(...kit.solids);
    }
    return solids;
  }) : (null as unknown as Streets);
  const closed: (readonly number[])[] = [], tracks = new Tracks();
  if (hasCity) {
    globalThis.matchMedia ??= (() => ({ matches: false })) as unknown as typeof matchMedia;
    const { query, roads, solids } = city;
    const world = { groundHeight: query.groundHeight.bind(query), surface: query.surface.bind(query), addSolid: (s: Solid) => void ((solids as Solid[]).push(s), query.addSolid(s)) };
    const ctx = { city: { roads }, world } as unknown as GameContext;
    for (const _ of new Bed(lines(), inCrossing).build(ctx));
    closed.push(...shutWays(new LevelCrossing(lines(), ctx)));
  }
  const blocks = hasCity ? blocksOf(city) : (null as unknown as Blocks);
  const results: Result[] = [];

  it.each(PLACES)('%s: nobody walks through a wall', (...place) => {
    const times = JOGGED.has(place[0]) ? [DAY, EVENING, MORNING] : [DAY, EVENING];
    for (const c of times) results.push(watch(city, blocks, tracks, closed, place, c, MINUTES));
    if (process.env.WALLS_REPORT) writeFileSync(process.env.WALLS_REPORT, JSON.stringify(results, null, 1));
    else for (const r of results.slice(-times.length)) expect(r).toMatchObject({ inside: 0, crossings: 0, onTrack: 0, stuck: 0, trembling: 0, faults: [], odd: [] });
  }, 600_000);

  // Last, because it makes the footways of the whole city.
  it('no open way leads over a running line', () => {
    const { ways, roads, query } = city, footing = new CityFooting(roads, query), faults: string[] = [];
    footing.close(closed);
    for (let e = 0; e < roads.count; e++) {
      if (!ways.usable(e) || !footing.firm(e)) continue;
      for (const side of [-1, 1] as const) {
        if (!ways.hasSide(e, side)) continue;
        for (let at = 0; at <= ways.lengthOf(e); at++) {
          const { x, z } = ways.spot(e, side, 0.5, at);
          if (Number.isNaN(x) || !tracks.has(x, footing.height(e, at, x, z, 1e3), z)) continue;
          faults.push(`${e} at ${at}: ${x.toFixed(0)}, ${z.toFixed(0)}`);
          break;
        }
      }
    }
    expect(faults).toEqual([]);
  }, 120_000);
});
