/**
 * Strings of lights on the fronts of some houses near the gull. The share of houses and the shapes are an estimate.
 *
 * Only points are drawn, so there is nothing to see by day. The list is made again each time the gull has gone some
 * metres, in small pieces, and it goes into buffers that keep their size.
 */
import { BufferAttribute, BufferGeometry, Points } from 'three';
import { inHayling } from '../../core/areas';
import { BUILDING_FLAG, REGION_SIZE, ROOF, type CityStore, type RegionData } from '../../core/city';
import type { GameContext } from '../../core/contracts';
import { hash2 } from '../../core/rng';
import { divideFacade, houseWindow, isHouse, STYLE } from '../../world/build/facade';
import { ringOf } from '../../world/build/polygon';
import { bulbMaterial, STEADY } from './light';
import { COLD, GOLD, PARTY, WARM } from './decor';

/** One house in so many has lights. */
const SHARE = 1 / 11;
/** Metres from the gull to the last house, and the way after which the list is made again. */
const REACH = 250, STEP = 45;
const MOST = 7000;
/** Numbers of one bulb: x, y, z, size, colour. */
const WIDTH = 5;

const LOOKS: readonly (readonly number[])[] = [[WARM], PARTY, [COLD], [GOLD, WARM], [WARM], PARTY];

interface Home { x: number; z: number; index: number; unit: number; pick: number; bulbs: number[] | null }
interface Street { data: RegionData; homes: Home[] }

/** The bulbs of one house: a frame round the ground floor window, or a row under the eaves with short drops. */
export function homeBulbs(data: RegionData, { index, unit, pick }: Pick<Home, 'index' | 'unit' | 'pick'>): number[] {
  const out: number[] = [];
  const { start, xs, zs } = data.rings;
  const p = ringOf(xs, zs, start[index]!, start[index + 1]!);
  const [ax, az] = [p[0]!, p[1]!], long = Math.hypot(p[2]! - ax, p[3]! - az);
  const [tx, tz] = [(p[2]! - ax) / long, (p[3]! - az) / long];
  const base = data.base[index]!, eaves = Math.max(1.8, data.eaves[index]!);
  const { units, floors } = divideFacade(STYLE.house, data.type[index]!, long, eaves);
  if (unit >= units) return out;
  const wide = long / units, look = LOOKS[pick % LOOKS.length]!;
  let n = 0;
  const put = (u: number, y: number, off: number, size: number) => out.push(ax + tx * u - tz * off, base + y, az + tz * u + tx * off, size, look[n++ % look.length]!);
  if (wide < 3.9 || wide > 7.6 || (pick >> 4) % 5 < 2) {
    // The roof hangs over by 0.26 m.
    const [from, to] = [unit * wide + 0.15, (unit + 1) * wide - 0.15], count = Math.round((to - from) / 0.24);
    const icy = (pick >> 7) & 1;
    for (let i = 0; i <= count; i++) {
      const u = from + ((to - from) * i) / count;
      put(u, eaves - 0.12, 0.3, 0.3);
      if (icy) for (let k = 1; k < 2 + ((i * 7) % 4); k++) put(u, eaves - 0.12 - k * 0.16, 0.3, 0.24);
    }
    return out;
  }
  // The window has the place that the wall shader and the bays give it.
  const window = houseWindow(wide), seed = Math.imul(Math.round(ax * 7 + az * 13), 2654435761) >>> 24;
  const middle = unit * wide + ((unit + (seed & 1)) & 1 ? wide - window.x : window.x);
  const bay = (data.flags[index]! & BUILDING_FLAG.bay) !== 0;
  const half = bay ? 0.92 : Math.min(1.02, wide / 2 - 1), off = bay ? 0.68 : 0.07;
  const top = Math.min(eaves / floors - 0.35, 2.32) + 0.08, low = 0.74;
  const rows = Math.round((top - low) / 0.17), cols = Math.round((half * 2) / 0.17);
  for (let i = 0; i < rows; i++) put(middle - half, low + ((top - low) * i) / rows, off, 0.28);
  for (let i = 0; i < cols; i++) put(middle - half + (half * 2 * i) / cols, top, off, 0.28);
  for (let i = 0; i < rows; i++) put(middle + half, top - ((top - low) * i) / rows, off, 0.28);
  return out;
}

/** Families go to bed: the share of the houses that still has its lights on. */
export const awake = (hours: number): number => {
  const h = hours < 12 ? hours + 24 : hours;
  return h < 22 ? 1 : h < 25 ? 1 - ((h - 22) / 3) * 0.85 : h < 29.5 ? 0.15 : Math.min(1, 0.15 + (h - 29.5) * 0.4);
};

export class Homes {
  readonly points: Points;
  private readonly at = new BufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly hue = new BufferAttribute(new Uint8Array(MOST * 4), 4, true);
  private readonly bulb = new BufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly regions = new Map<string, Street | null>();
  private job: Generator<void> | null = null;
  private x = Infinity;
  private z = Infinity;
  private count = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', this.at).setAttribute('aHue', this.hue).setAttribute('aBulb', this.bulb);
    g.setDrawRange(0, 0);
    this.points = new Points(g, bulbMaterial);
    this.points.renderOrder = 32;
    this.points.frustumCulled = false;
  }

  update(ctx: GameContext): void {
    const { env, camera: { position: p }, quality: { level } } = ctx;
    const dark = env.lamps > 0 && p.y < 260;
    this.points.visible = dark && this.count > 0;
    if (!dark) return;
    if (!this.job && Math.hypot(p.x - this.x, p.z - this.z) > STEP) {
      this.x = p.x;
      this.z = p.z;
      this.job = this.gather(ctx);
    }
    const end = performance.now() + 0.7;
    while (this.job && performance.now() < end) if (this.job.next().done) this.job = null;
    // The list is in the order of the houses, so whole houses go dark.
    this.points.geometry.setDrawRange(0, Math.floor(this.count * awake(env.hours) * (level === 'low' ? 0.5 : 1)));
  }

  /** Finds the houses with lights once for each square of the city. */
  private *find(data: RegionData): Generator<void, Home[]> {
    const homes: Home[] = [];
    const { start, xs, zs } = data.rings;
    for (let index = 0; index < data.count; index++) {
      if (index % 250 === 0) yield;
      const flags = data.flags[index]!;
      if (!isHouse(data.type[index]!, flags) || flags & (BUILDING_FLAG.landmark | BUILDING_FLAG.outline | BUILDING_FLAG.wing) || data.roof[index] === ROOF.dome) continue;
      const s = start[index]!, [ax, az, bx, bz] = [xs[s]!, zs[s]!, xs[s + 1]!, zs[s + 1]!];
      const long = Math.hypot(bx - ax, bz - az);
      if (long < 3.4) continue;
      const { units } = divideFacade(STYLE.house, data.type[index]!, long, Math.max(1.8, data.eaves[index]!));
      for (let unit = 0; unit < units; unit++) {
        if (hash2(index, unit + data.i * 97 + data.j * 1009) > SHARE) continue;
        const t = (unit + 0.5) / units;
        homes.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, index, unit, pick: Math.floor(hash2(index + 7, unit * 31) * 4096), bulbs: null });
      }
    }
    return homes;
  }

  /** The houses with lights of one area near this place. */
  private *around(city: CityStore, { x, z }: { x: number; z: number }, near: { home: Home; data: RegionData }[], owns: (x: number, z: number) => boolean): Generator<void> {
    for (let i = Math.floor((x - REACH) / REGION_SIZE); i <= Math.floor((x + REACH) / REGION_SIZE); i++) {
      for (let j = Math.floor((z - REACH) / REGION_SIZE); j <= Math.floor((z + REACH) / REGION_SIZE); j++) {
        const key = `${city.folder}${i}_${j}`;
        if (!city.hasRegion(i, j)) continue;
        if (!this.regions.has(key)) {
          this.regions.set(key, null);
          // The world has asked for this square already, so nothing new is fetched.
          void city.region(i, j).then((data) => this.regions.set(key, { data, homes: [] })).catch(() => this.regions.delete(key)).finally(() => (this.x = Infinity));
        }
        const street = this.regions.get(key);
        if (!street) continue;
        if (!street.homes.length) street.homes = yield* this.find(street.data);
        for (const home of street.homes) if (Math.hypot(home.x - x, home.z - z) < REACH && owns(home.x, home.z)) near.push({ home, data: street.data });
      }
    }
  }

  private *gather({ city, areas, world }: GameContext): Generator<void> {
    // A square that arrives during this job moves this.x away, so the job keeps its own place. Without it the loop for the island never ends.
    const near: { home: Home; data: RegionData }[] = [], here = { x: this.x, z: this.z };
    yield* this.around(city, here, near, (px, pz) => !areas.open || !inHayling(px, pz));
    if (areas.open) yield* this.around(areas.hayling!, here, near, inHayling);
    near.sort((a, b) => a.home.pick - b.home.pick);
    const at = this.at.array, hue = this.hue.array, bulb = this.bulb.array;
    let n = 0;
    for (const { home, data } of near) {
      yield;
      if (!home.bulbs) {
        home.bulbs = homeBulbs(data, home);
        // A wall that touches the next building has no free front.
        if (world.surface(home.x + this.out(data, home, 0), home.z + this.out(data, home, 1)).kind === 'roof') home.bulbs = [];
      }
      const list = home.bulbs, many = list.length / WIDTH;
      if (n + many > MOST) break;
      for (let k = 0; k < many; k++, n++) {
        const q = k * WIDTH, colour = list[q + 4]!;
        at[n * 3] = list[q]!;
        at[n * 3 + 1] = list[q + 1]!;
        at[n * 3 + 2] = list[q + 2]!;
        hue[n * 4] = colour >> 16;
        hue[n * 4 + 1] = (colour >> 8) & 255;
        hue[n * 4 + 2] = colour & 255;
        hue[n * 4 + 3] = 0;
        bulb[n * 4] = list[q + 3]!;
        bulb[n * 4 + 1] = (k * 0.618) % 1;
        bulb[n * 4 + 2] = STEADY;
      }
    }
    this.count = n;
    for (const a of [this.at, this.hue, this.bulb]) a.needsUpdate = true;
  }

  /** One coordinate of a step of 0.6 m from the front into the street. */
  private out(data: RegionData, { index }: Home, axis: 0 | 1): number {
    const { start, xs, zs } = data.rings, s = start[index]!;
    const [ex, ez] = [xs[s + 1]! - xs[s]!, zs[s + 1]! - zs[s]!], l = Math.hypot(ex, ez) || 1;
    return ((axis ? ex : -ez) / l) * 0.6;
  }
}
