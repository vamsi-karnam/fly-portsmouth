/** Height, surface and collision queries on the static city. No rendering here. */
import { Vector3 } from 'three';
import { BUILDING, BUILDING_FLAG, GROUND, REGION_SIZE, ROAD, ROAD_FLAG, ROOF, type CityStore, type RegionData } from '../core/city';
import type { SurfaceHit, SurfaceKind, WorldQuery } from '../core/contracts';
import { edgeWall } from './build/facade';
import { bilinear as smoothAt, inGrid, triangleHeight, type HeightGrid } from './build/heights';
import { insideRing as insideFlat, ringOf, signedArea } from './build/polygon';
import { LAMP_STRIDE, type LampList } from './build/prepare';
import { TRACK_HALF, trackSize, trackUp } from './build/markings';
import { inCrossing } from './build/railway';
import type { Grid } from './build/raster';
import { leanOf, roofHeight, roofParts, type RoofPart } from './build/roofs';
import { deckHalf } from './build/structures';

const CELL = 25;

/**
 * The part of the Solent that belongs to the game, metres: from the sea front between Old Portsmouth and Eastney out to the
 * three forts, with room to fly round them. It begins well inside the city, so there is no line between the two.
 */
const SOLENT = {
  xs: [-300, -900, 170, 1800, 3100, 4700, 4700],
  zs: [600, 1500, 6650, 6650, 5500, 1300, 600],
} as const;

interface Footprint {
  region: RegionData;
  index: number;
  /** The same roof pieces that the near mesh shows. Made at the first query. */
  parts: RoofPart[] | null;
  /** Height of the wall along the edge of the roof, once it is known. */
  wall?: number;
}

/** The land as it is drawn: level behind the quay walls, with a deep sea bed in front of them. */
export interface GroundModel {
  land: HeightGrid;
  bed: Float32Array;
  /** Signed distance to the coast on the same grid. */
  coast: Float32Array;
  types: { grid: Grid; values: Uint8Array };
  /** Number of points, water level, points; one lake after the other. */
  lakes: Float32Array;
  /** Height of the road points on bridges, NaN on the ground. */
  deck: Float32Array;
}

interface Lake {
  ring: Float32Array;
  level: number;
  x0: number; x1: number; z0: number; z1: number;
}

/** A straight piece of a railway line: the number of its first point in the road data, and its painted bed. */
interface Track {
  from: number;
  half: number;
  up: number;
}

interface DeckPart {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  half: number;
  /** Height of the railway line painted on it. */
  up: number;
}

/** A solid added by hand-made landmarks: a vertical prism with a flat or sloped top. */
export interface Solid {
  /** Closed outline, game frame. */
  xs: ArrayLike<number>;
  zs: ArrayLike<number>;
  readonly bottom: number;
  /** Top of the walls. */
  readonly top: number;
  /** Height at a position, for a top that is not level or has more on it. */
  heightAt?(x: number, z: number): number;
  /** Only something to stand on: people do not take it for a wall. */
  underfoot?: boolean;
  label?: string;
  /** Kind for surface(). Default: "roof". */
  kind?: SurfaceKind;
}

/** A flat place on a street lamp where a bird can sit. */
interface Seat {
  x: number; y: number; z: number;
  radius: number;
}

interface Lamp {
  x: number; z: number;
  /** Height of the light. */
  y: number;
  seats: Seat[];
  /** Lamps inside a building are not drawn. Checked at the first query. */
  drawn: boolean | null;
}

const insideRing = (xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number, x: number, z: number): boolean => {
  let inside = false;
  for (let i = from, j = to - 1; i < to; j = i++) {
    const zi = zs[i]!;
    const zj = zs[j]!;
    if (zi > z !== zj > z && x < ((xs[j]! - xs[i]!) * (z - zi)) / (zj - zi) + xs[i]!) inside = !inside;
  }
  return inside;
};

const cellKey = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);

export class CityQuery implements WorldQuery {
  ready = false;
  private readonly cells = new Map<number, Footprint[]>();
  private readonly solids = new Map<number, Solid[]>();
  private readonly edges = new Map<Solid, number>();
  private readonly decks = new Map<number, DeckPart[]>();
  /** Railway lines on the ground. */
  private readonly tracks = new Map<number, Track[]>();
  private readonly lakes: Lake[] = [];
  private readonly lamps = new Map<number, Lamp[]>();
  private model: GroundModel | null = null;
  private readonly hit: SurfaceHit = { y: 0, kind: 'ground' };
  /** After deckAt(): the height of the railway line on the deck, a part of the result. */
  private up = 0;
  /** Sea level now, set by the world system each frame. */
  seaLevel = 0;
  /** Set by the ground painter when it has a land-use raster. */
  groundTypeAt: ((x: number, z: number) => number) | null = null;
  isWaterAt: ((x: number, z: number) => boolean) | null = null;
  /** Ground class from the fine raster of the loaded chunks, or -1. */
  protected nearTypeAt: ((x: number, z: number) => number) | null = null;

  constructor(protected readonly city: CityStore) {}

  /** Switches the queries from the raw terrain to the land that is drawn. */
  useGround(model: GroundModel): void {
    this.model = model;
    for (let i = 0; i < model.lakes.length; ) {
      const n = model.lakes[i]!;
      const level = model.lakes[i + 1]!;
      const ring = model.lakes.subarray(i + 2, i + 2 + n * 2);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < ring.length; k += 2) {
        x0 = Math.min(x0, ring[k]!); x1 = Math.max(x1, ring[k]!);
        z0 = Math.min(z0, ring[k + 1]!); z1 = Math.max(z1, ring[k + 1]!);
      }
      this.lakes.push({ ring, level, x0, x1, z0, z1 });
      i += 2 + n * 2;
    }
    const { roads } = this.city;
    const { start, xs, zs } = roads.lines;
    for (let e = 0; e < roads.count; e++) {
      const rail = roads.cls[e] === ROAD.rail;
      if (Number.isNaN(model.deck[start[e]!]!)) {
        if (!rail || roads.flags[e]! & ROAD_FLAG.tunnel) continue;
        const half = TRACK_HALF * trackSize(roads.width[e]!), up = trackUp(roads.width[e]!) + 0.02;
        for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
          this.spread(this.tracks, Math.min(xs[k]!, xs[k + 1]!) - half, Math.max(xs[k]!, xs[k + 1]!) + half, Math.min(zs[k]!, zs[k + 1]!) - half, Math.max(zs[k]!, zs[k + 1]!) + half, { from: k, half, up });
        }
        continue;
      }
      const half = deckHalf(roads, e), up = rail ? trackUp(roads.width[e]!) : 0;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        const part: DeckPart = { ax: xs[k]!, ay: model.deck[k]!, az: zs[k]!, bx: xs[k + 1]!, by: model.deck[k + 1]!, bz: zs[k + 1]!, half, up };
        // Most of a ramp road lies on the ground.
        if (roads.flags[e]! & ROAD_FLAG.ramp && part.ay < this.groundHeight(part.ax, part.az) + 0.12 && part.by < this.groundHeight(part.bx, part.bz) + 0.12) continue;
        this.spread(this.decks, Math.min(part.ax, part.bx) - half, Math.max(part.ax, part.bx) + half, Math.min(part.az, part.bz) - half, Math.max(part.az, part.bz) + half, part);
      }
    }
  }

  /** Highest bridge deck at or below maxY, or -Infinity. */
  private deckAt(x: number, z: number, maxY: number): number {
    const list = this.decks.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    let best = -Infinity;
    if (!list) return best;
    for (const d of list) {
      const ex = d.bx - d.ax, ez = d.bz - d.az;
      const t = Math.min(1, Math.max(0, ((x - d.ax) * ex + (z - d.az) * ez) / (ex * ex + ez * ez || 1)));
      if ((x - d.ax - ex * t) ** 2 + (z - d.az - ez * t) ** 2 > d.half * d.half) continue;
      const y = d.ay + (d.by - d.ay) * t + 0.04;
      if (y > maxY || y + d.up <= best) continue;
      best = y + d.up;
      this.up = d.up;
    }
    return best;
  }

  /** Height of the stone bed of a railway line that is painted on the ground here, or 0. In the road of a level crossing there is none. */
  private onTrack(x: number, z: number): number {
    const list = this.tracks.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list || inCrossing(x, z)) return 0;
    const { xs, zs } = this.city.roads.lines;
    let best = 0;
    for (const { from: k, half, up } of list) {
      const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!;
      const t = Math.min(1, Math.max(0, ((x - xs[k]!) * ex + (z - zs[k]!) * ez) / (ex * ex + ez * ez || 1)));
      if ((x - xs[k]! - ex * t) ** 2 + (z - zs[k]! - ez * t) ** 2 <= half * half) best = Math.max(best, up);
    }
    return best;
  }

  /**
   * Height of a road at a distance (metres) from its first node, on the ground or on a bridge. For wheels and feet
   * that follow the road graph: surface() cannot know whether a car is on a bridge or below it.
   */
  roadHeight(edge: number, at: number): number {
    const { start, xs, zs } = this.city.roads.lines;
    const last = start[edge + 1]! - 1;
    let k = start[edge]!;
    let left = Math.max(0, at);
    let length = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    while (k < last - 1 && left > length) {
      left -= length;
      k++;
      length = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    }
    const t = Math.min(1, left / (length || 1));
    const deck = this.model?.deck;
    if (deck && !Number.isNaN(deck[k]!)) return deck[k]! + (deck[k + 1]! - deck[k]!) * t + 0.04;
    return this.groundHeight(xs[k]! + (xs[k + 1]! - xs[k]!) * t, zs[k]! + (zs[k + 1]! - zs[k]!) * t);
  }

  /** Goes up with every new building and solid. */
  built = 0;

  /**
   * The walls near the line from a to b, for people on foot: all outlines within one metre, and some more. One outline can come twice.
   * A roof on posts has no walls. The last number tells how far bay windows stand out from the first wall (bays() in build/buildings.ts).
   */
  outlines(ax: number, az: number, bx: number, bz: number, visit: (xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number, bottom: number, top: number, bay: number) => void): void {
    const i1 = Math.floor(Math.max(ax, bx) / CELL), j0 = Math.floor(Math.min(az, bz) / CELL), j1 = Math.floor(Math.max(az, bz) / CELL);
    for (let i = Math.floor(Math.min(ax, bx) / CELL); i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = cellKey(i, j);
        for (const { region: r, index: k } of this.cells.get(key) ?? []) {
          if (r.type[k] === BUILDING.canopy) continue;
          visit(r.rings.xs, r.rings.zs, r.rings.start[k]!, r.rings.start[k + 1]!, r.base[k]! - 2, r.base[k]! + Math.max(1.8, r.eaves[k]!), r.flags[k]! & BUILDING_FLAG.bay ? 0.62 : 0);
        }
        for (const s of this.solids.get(key) ?? []) if (!s.underfoot) visit(s.xs, s.zs, 0, s.xs.length, s.bottom, s.top, 0);
      }
    }
  }

  /** "some" chooses the buildings, by the frame of each. */
  addRegion(region: RegionData, some: ((x0: number, x1: number, z0: number, z1: number) => boolean) | null = null): void {
    this.built++;
    const { start, xs, zs } = region.rings;
    for (let index = 0; index < region.count; index++) {
      // The hand-made models bring their own solids.
      if (region.flags[index]! & BUILDING_FLAG.landmark) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = start[index]!; k < start[index + 1]!; k++) {
        x0 = Math.min(x0, xs[k]!); x1 = Math.max(x1, xs[k]!);
        z0 = Math.min(z0, zs[k]!); z1 = Math.max(z1, zs[k]!);
      }
      if (some && !some(x0, x1, z0, z1)) continue;
      this.spread(this.cells, x0 - 1, x1 + 1, z0 - 1, z1 + 1, { region, index, parts: null });
    }
  }

  addSolid(solid: Solid): void {
    this.built++;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < solid.xs.length; k++) {
      x0 = Math.min(x0, solid.xs[k]!); x1 = Math.max(x1, solid.xs[k]!);
      z0 = Math.min(z0, solid.zs[k]!); z1 = Math.max(z1, solid.zs[k]!);
    }
    this.spread(this.solids, x0 - 1, x1 + 1, z0 - 1, z1 + 1, solid);
  }

  /** Street lamps, for perches and for the light that they throw on the bird. */
  protected useLamps(list: LampList): void {
    for (let i = 0; i < list.count; i++) {
      const q = i * LAMP_STRIDE;
      const x = list.data[q]!, z = list.data[q + 2]!, y = list.data[q + 1]! + list.data[q + 3]!, yaw = list.data[q + 4]!;
      const kind = list.kind[i]!;
      const reach = kind === 1 ? 1.7 : kind === 0 ? 0.95 : 0;
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      // The same shapes as lampPost() in build/props.ts.
      const seats: Seat[] = kind === 3
        ? [-0.95, 0.95].map((d) => ({ x: x + sin * d, y: y - 0.1, z: z - cos * d, radius: 0.3 }))
        : [{ x: x + sin * reach, y: y + (reach ? 0.085 : 0.12), z: z - cos * reach, radius: reach ? 0.34 : 0.26 }];
      const lamp: Lamp = { x: x + sin * reach, y, z: z - cos * reach, seats, drawn: null };
      this.spread(this.lamps, lamp.x - 1.4, lamp.x + 1.4, lamp.z - 1.4, lamp.z + 1.4, lamp);
    }
  }

  /** Another area brings its own lamps for these places. */
  protected loseLamps(gone: (x: number, z: number) => boolean): void {
    for (const [key, list] of this.lamps) this.lamps.set(key, list.filter((l) => !gone(l.x, l.z)));
  }

  private isDrawn(l: Lamp): boolean {
    if (l.drawn === null) {
      l.drawn = !(this.cells.get(cellKey(Math.floor(l.x / CELL), Math.floor(l.z / CELL))) ?? []).some(({ region: { rings }, index }) =>
        insideRing(rings.xs, rings.zs, rings.start[index]!, rings.start[index + 1]!, l.x, l.z));
    }
    return l.drawn;
  }

  /**
   * The nearest lamp top within "reach" metres of a point and not above maxY. Writes the seat to "out". A lamp head is
   * small, so a search with surface() at some points can miss it.
   */
  nearestPerch(x: number, z: number, reach: number, maxY: number, out: Vector3): boolean {
    let best = reach * reach;
    let found = false;
    for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
      for (let cz = Math.floor((z - reach) / CELL); cz <= Math.floor((z + reach) / CELL); cz++) {
        const list = this.lamps.get(cellKey(cx, cz));
        if (!list) continue;
        for (const l of list) {
          for (const s of l.seats) {
            const d = (s.x - x) ** 2 + (s.z - z) ** 2;
            if (d >= best || s.y > maxY || !this.isDrawn(l)) continue;
            best = d;
            found = true;
            out.set(s.x, s.y, s.z);
          }
        }
      }
    }
    return found;
  }

  /** Light of the street lamps at a point in the air, 0 to about 1. Multiply it with shared.uLamps for the time of day. */
  lampLight(x: number, y: number, z: number): number {
    let sum = 0;
    const R = 17;
    for (let cx = Math.floor((x - R) / CELL); cx <= Math.floor((x + R) / CELL); cx++) {
      for (let cz = Math.floor((z - R) / CELL); cz <= Math.floor((z + R) / CELL); cz++) {
        const list = this.lamps.get(cellKey(cx, cz));
        if (!list) continue;
        for (const l of list) {
          // A lamp near a cell border is in two lists. Only the list of its own cell counts.
          if (Math.floor(l.x / CELL) !== cx || Math.floor(l.z / CELL) !== cz) continue;
          const d = ((l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2) / (R * R);
          if (d < 1) sum += (1 - d) ** 2 * (y > l.y ? 0.35 : 1);
        }
      }
    }
    return Math.min(1.2, sum);
  }

  private spread<T>(map: Map<number, T[]>, x0: number, x1: number, z0: number, z1: number, item: T): void {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const key = cellKey(cx, cz);
        const list = map.get(key);
        if (list) list.push(item);
        else map.set(key, [item]);
      }
    }
  }

  groundHeight(x: number, z: number): number {
    const m = this.model;
    const t = m ? m.land : this.city.terrain;
    if (!inGrid(t, x, z)) return this.farHeight(x, z);
    if (m) {
      // Beside a quay wall the level land goes on under the drawn edge. Past the wall there is only the sea bed.
      const k = Math.floor((z - t.z0) / t.step) * t.nx + Math.floor((x - t.x0) / t.step);
      const corners = [k, k + 1, k + t.nx, k + t.nx + 1] as const;
      if (corners.some((c) => t.h[c] !== m.bed[c]) && this.pastWall(m, x, z)) return Math.min(...corners.map((c) => m.bed[c]!));
    }
    return triangleHeight(t, x, z);
  }

  private pastWall(m: GroundModel, x: number, z: number): boolean {
    const type = this.nearTypeAt?.(x, z) ?? -1;
    if (type >= 0) return type === GROUND.dock;
    const t = m.land;
    return smoothAt(m.coast, t.nx, t.nz, (x - t.x0) / t.step, (z - t.z0) / t.step) < 0;
  }

  private farHeight(x: number, z: number): number {
    const t = this.city.terrain.far;
    const fx = Math.min(t.nx - 1.001, Math.max(0, (x - t.x0) / t.step));
    const fz = Math.min(t.nz - 1.001, Math.max(0, (z - t.z0) / t.step));
    return bilinear(t.h, t.nx, fx, fz);
  }

  isWater(x: number, z: number): boolean {
    return this.waterLevel(x, z) > -Infinity;
  }

  /** Height of the calm water at a position: the tide, the level of a lake, or -Infinity on dry ground. */
  waterLevel(x: number, z: number): number {
    const lake = this.lakeLevel(x, z);
    return lake > -Infinity ? lake : this.tideLevel(x, z);
  }

  /** The level of the lake at a position, or -Infinity. The ground of the survey is the water itself there, so its height does not count. */
  private lakeLevel(x: number, z: number): number {
    if (this.isWaterAt || !this.model || !this.lakes.length || this.groundType(x, z) !== GROUND.lake) return -Infinity;
    for (const l of this.lakes) if (x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1 && insideFlat(l.ring, x, z)) return l.level;
    return -Infinity;
  }

  /** The level of the sea where it covers the ground, or -Infinity. */
  private tideLevel(x: number, z: number): number {
    if (this.isWaterAt) return this.isWaterAt(x, z) ? this.seaLevel : -Infinity;
    const m = this.model;
    if (this.groundHeight(x, z) >= this.seaLevel) return -Infinity;
    // Low land behind the sea defences stays dry.
    if (m && inGrid(m.land, x, z)) {
      const t = m.land;
      if (smoothAt(m.coast, t.nx, t.nz, (x - t.x0) / t.step, (z - t.z0) / t.step) > 3) return -Infinity;
    }
    return this.seaLevel;
  }

  groundType(x: number, z: number): number {
    const near = this.nearTypeAt?.(x, z) ?? -1;
    if (near >= 0) return near;
    if (this.groundTypeAt) return this.groundTypeAt(x, z);
    if (!this.model) return GROUND.urban;
    const { grid, values } = this.model.types;
    const c = Math.floor((x - grid.x0) / grid.mpp), r = Math.floor((z - grid.z0) / grid.mpp);
    return c < 0 || r < 0 || c >= grid.w || r >= grid.h ? GROUND.sea : values[r * grid.w + c]!;
  }

  /** The models of the landmarks do not tell their walls. Large roofs mostly have one, small high places never. */
  private landmarkEdge(s: Solid): number {
    let wall = this.edges.get(s);
    if (wall === undefined) this.edges.set(s, (wall = Math.abs(signedArea(ringOf(s.xs, s.zs, 0, s.xs.length))) > 60 ? 0.8 : 0));
    return wall;
  }

  private edgeOf(f: Footprint): number {
    const { region: r, index: i } = f;
    const { start, xs, zs } = r.rings;
    return (f.wall ??= edgeWall({
      roof: r.roof[i]!, type: r.type[i]!, flags: r.flags[i]!, eaves: r.eaves[i]!, area: Math.abs(signedArea(ringOf(xs, zs, start[i]!, start[i + 1]!))),
    }));
  }

  /** Roof height above a point inside a footprint. It follows the drawn roof. */
  private roofHeight(f: Footprint, x: number, z: number): number {
    const { region, index } = f;
    const walls = region.base[index]! + Math.max(1.8, region.eaves[index]!);
    const rise = region.rise[index]!;
    const kind = region.roof[index]!;
    if (rise < 0.25 || kind === ROOF.flat) return walls;
    const { start, xs, zs } = region.rings;
    f.parts ??= roofParts(ringOf(xs, zs, start[index]!, start[index + 1]!), kind, region.ridge[index]!, rise, leanOf(region.flags[index]!));
    if (f.parts.length === 1) return walls + roofHeight(f.parts[0]!, x, z);
    let best = 0;
    for (const p of f.parts) if (insideFlat(p.poly, x, z)) best = Math.max(best, roofHeight(p, x, z));
    return walls + best;
  }

  surface(x: number, z: number, maxY = Infinity): SurfaceHit {
    const hit = this.hit;
    const ground = this.groundHeight(x, z);
    hit.label = undefined;
    hit.wall = 0;
    hit.line = 0;
    const lake = this.lakeLevel(x, z);
    const water = lake > -Infinity ? lake : this.tideLevel(x, z);
    if (lake > -Infinity || water > ground) {
      hit.y = water;
      hit.kind = 'water';
    } else {
      hit.line = this.onTrack(x, z);
      hit.y = ground + hit.line;
      hit.kind = 'ground';
    }
    const deck = this.deckAt(x, z, maxY);
    if (deck > hit.y) {
      hit.y = deck;
      hit.kind = 'ground';
      hit.line = this.up;
    }
    const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    for (const f of this.cells.get(key) ?? []) {
      const { start, xs, zs } = f.region.rings;
      if (!insideRing(xs, zs, start[f.index]!, start[f.index + 1]!, x, z)) continue;
      const y = this.roofHeight(f, x, z);
      if (y <= maxY && y > hit.y) {
        hit.y = y;
        hit.kind = 'roof';
        hit.wall = this.edgeOf(f);
        hit.line = 0;
      }
    }
    for (const s of this.solids.get(key) ?? []) {
      if ((!s.heightAt && (s.top <= hit.y || s.top > maxY)) || !insideRing(s.xs, s.zs, 0, s.xs.length, x, z)) continue;
      const y = s.heightAt ? s.heightAt(x, z) : s.top;
      if (y <= maxY && y > hit.y) {
        hit.y = y;
        hit.kind = s.kind ?? 'roof';
        hit.label = s.label;
        hit.wall = hit.kind === 'roof' ? this.landmarkEdge(s) : 0;
        hit.line = 0;
      }
    }
    const lamps = this.lamps.get(key);
    if (lamps) {
      for (const l of lamps) {
        for (const s of l.seats) {
          if (s.y > maxY || s.y <= hit.y || (s.x - x) ** 2 + (s.z - z) ** 2 > s.radius * s.radius || !this.isDrawn(l)) continue;
          hit.y = s.y;
          hit.kind = 'prop';
          hit.label = undefined;
          hit.wall = 0;
          hit.line = 0;
        }
      }
    }
    return hit;
  }

  collide(pos: Vector3, radius: number, outNormal: Vector3): boolean {
    let contact = false;
    outNormal.set(0, 0, 0);
    const key = cellKey(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL));
    for (const f of this.cells.get(key) ?? []) {
      const base = f.region.base[f.index]!;
      const { start, xs, zs } = f.region.rings;
      const from = start[f.index]!;
      const to = start[f.index + 1]!;
      const top = base + f.region.eaves[f.index]! + f.region.rise[f.index]!;
      if (pos.y - radius > top || pos.y + radius < base - 2) continue;
      if (this.pushOut(pos, radius, xs, zs, from, to, () => this.roofHeight(f, pos.x, pos.z), outNormal)) contact = true;
    }
    for (const s of this.solids.get(key) ?? []) {
      if (pos.y - radius > s.top || pos.y + radius < s.bottom) continue;
      if (this.pushOut(pos, radius, s.xs, s.zs, 0, s.xs.length, () => (s.heightAt ? s.heightAt(pos.x, pos.z) : s.top), outNormal)) contact = true;
    }
    // A deck counts as the floor only when the bird is above it or just at its edge.
    const lake = this.lakeLevel(pos.x, pos.z);
    const flat = lake > -Infinity ? lake : Math.max(this.groundHeight(pos.x, pos.z), this.tideLevel(pos.x, pos.z));
    const floor = Math.max(flat, this.deckAt(pos.x, pos.z, pos.y + 0.5)) + radius;
    if (pos.y < floor) {
      pos.y = floor;
      outNormal.y += 1;
      contact = true;
    }
    if (contact && outNormal.lengthSq() > 0) outNormal.normalize();
    return contact;
  }

  private pushOut(
    pos: Vector3, radius: number, xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number,
    roof: () => number, outNormal: Vector3,
  ): boolean {
    let best = Infinity;
    let bx = 0;
    let bz = 0;
    for (let i = from, j = to - 1; i < to; j = i++) {
      const ax = xs[j]!, az = zs[j]!;
      const ex = xs[i]! - ax, ez = zs[i]! - az;
      const t = Math.min(1, Math.max(0, ((pos.x - ax) * ex + (pos.z - az) * ez) / (ex * ex + ez * ez || 1)));
      const dx = pos.x - (ax + ex * t);
      const dz = pos.z - (az + ez * t);
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bx = dx;
        bz = dz;
      }
    }
    const distance = Math.sqrt(best);
    const inside = insideRing(xs, zs, from, to, pos.x, pos.z);
    if (!inside && distance >= radius) return false;
    const y = inside ? roof() : Infinity;
    // Near the top of the roof, stand on it. Otherwise slide along the wall.
    const below = y + radius - pos.y;
    if (inside && below <= 0) return false;
    if (inside && below < distance + radius) {
      pos.y = y + radius;
      outNormal.y += 1;
      return true;
    }
    if (!inside) {
      const top = this.solidTop(xs, from, to, roof);
      if (pos.y > top) return false;
    }
    const push = inside ? distance + radius : radius - distance;
    const scale = (inside ? -1 : 1) / (distance || 1);
    pos.x += bx * scale * push;
    pos.z += bz * scale * push;
    outNormal.x += bx * scale;
    outNormal.z += bz * scale;
    return true;
  }

  private solidTop(_xs: ArrayLike<number>, _from: number, _to: number, roof: () => number): number {
    return roof();
  }

  boundaryDistance(x: number, z: number): number {
    const { xs, zs } = this.city.ground.boundary;
    return Math.max(ringDistance(xs, zs, x, z), ringDistance(SOLENT.xs, SOLENT.zs, x, z));
  }
}

/** Distance to a closed ring: positive inside, negative outside. */
export function ringDistance(xs: ArrayLike<number>, zs: ArrayLike<number>, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    const ax = xs[j]!, az = zs[j]!;
    const ex = xs[i]! - ax, ez = zs[i]! - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
  }
  const distance = Math.sqrt(best);
  return insideRing(xs, zs, 0, xs.length, x, z) ? distance : -distance;
}

function bilinear(h: Float32Array, nx: number, fx: number, fz: number): number {
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const k = iz * nx + ix;
  return (h[k]! * (1 - tx) + h[k + 1]! * tx) * (1 - tz) + (h[k + nx]! * (1 - tx) + h[k + nx + 1]! * tx) * tz;
}

export const regionOf = (v: number) => Math.floor(v / REGION_SIZE);
