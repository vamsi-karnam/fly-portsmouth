/**
 * Moored boats at the pontoons of the marinas. layBerths() finds the places from the ground areas of the type "pontoon":
 * it needs no graphics, so the tests can check it. Berths draws the boats in two levels, and the small finger pontoons
 * between them, with at most five draw calls for the whole city.
 */
import {
  DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, BufferAttribute, Color, Mesh, MeshLambertMaterial, Sphere, SRGBColorSpace,
} from 'three';
import { GROUND, type GroundData } from '../../core/city';
import type { GameContext, SurfaceKind } from '../../core/contracts';
import type { QualityLevel } from '../../core/quality';
import { Rng } from '../../core/rng';
import { LAMP_MAP_GLSL, shared } from '../atmosphere';
import { bilinear } from '../build/heights';
import { insideRing, ringOf } from '../build/polygon';
import { SolidBuffer } from '../build/solid-buffer';
import type { CityQuery, Solid } from '../query';
import { blunt } from './decks';
import { COMMON_GLSL } from './facade-glsl';

// ---------------------------------------------------------------- Places

/** Distance to the coast (positive on land) and height of the sea bed on the terrain grid. */
export interface SeaGrid { x0: number; z0: number; step: number; nx: number; nz: number; coast: ArrayLike<number>; bed: ArrayLike<number> }

export interface Berth {
  x: number; z: number;
  /** Heading of the bow, 0 = north, clockwise, radians. */
  yaw: number;
  length: number;
  motor: boolean;
  hull: number;
  cover: number;
  /** The boat never lies lower than this: at low water it stands on the mud. */
  floor: number;
  /** Lights on board at night. */
  lit: boolean;
}
/** Narrow pontoon between two boats. */
export interface Finger { x: number; z: number; yaw: number; length: number; floor: number }
export interface Fleet { boats: Berth[]; fingers: Finger[] }

/** Largest width of a boat, metres. */
export const beamOf = (length: number): number => 0.85 + 0.24 * length;
const FINGER_WIDTH = 0.9;
/** Marinas with their frame, the share of berths in use, and the share of motor boats. Other places are like the first one. */
export const MARINAS = [
  { name: 'Haslar Marina', x0: -1060, x1: -500, z0: 340, z1: 930, use: 0.75, motor: 0.2 },
  { name: 'Gosport Marina', x0: -1010, x1: -590, z0: -470, z1: 60, use: 0.75, motor: 0.2 },
  { name: 'Royal Clarence Marina', x0: -1180, x1: -1030, z0: -880, z1: -520, use: 0.75, motor: 0.2 },
  { name: 'Port Solent', x0: 230, x1: 820, z0: -5340, z1: -4980, use: 0.82, motor: 0.45 },
  { name: 'Southsea Marina', x0: 4940, x1: 5260, z0: 340, z1: 620, use: 0.75, motor: 0.25 },
  { name: 'Northney Marina', x0: 9500, x1: 10000, z0: -4450, z1: -3950, use: 0.78, motor: 0.3 },
  { name: 'Mill Rythe', x0: 9500, x1: 9900, z0: -1300, z1: -950, use: 0.7, motor: 0.2 },
  { name: 'Sparkes Marina', x0: 11450, x1: 11850, z0: 850, z1: 1200, use: 0.78, motor: 0.25 },
] as const;
const marinaAt = (x: number, z: number) => MARINAS.find((m) => x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1) ?? MARINAS[0];

/**
 * Port Solent: the houses round the basin have berths at the quay. No map shows their small jetties, so these are the
 * lines of the quay wall, at the water side.
 */
const QUAYS: readonly (readonly [number, number, number, number])[] = [
  [410, -5288, 345, -5310], [560, -5314, 600, -5292], [600, -5292, 630, -5250], [630, -5250, 668, -5232], [682, -5117, 737, -5089], [658, -5010, 683, -5060], [750, -5203, 722, -5210], [712, -5167, 750, -5182],
];
/** Water that stays free: the way from the lock of Port Solent (at 270, -5287) through the basin. Line and width. */
const WAYS: readonly (readonly [number, number, number, number, number])[] = [
  [268, -5287, 332, -5272, 20], [332, -5272, 430, -5236, 24], [430, -5236, 650, -5130, 26],
];
/** The sea comes higher than this on every day, metres above datum. */
const FLOATS = 1.4;
/** Boats keep this distance from the coast line, which is only known to a few metres. */
const SHORE = 2.5;

/**
 * No berths here: the marina of Gunwharf Quays, where the landmark brings its own boats, and the pontoons of the
 * ferries (The Hard, Gosport, Hayling). x, z, radius.
 */
const TAKEN: readonly (readonly [number, number, number])[] = [[-38, 146, 92], [-113, -101, 45], [-605, 161, 60], [5463, -116, 50], [5790, -93, 40]];
const taken = (x: number, z: number): boolean => TAKEN.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r);

/** Colours of the hulls and of the covers: numbers in PAINTS. White comes several times, as in a real marina. */
const HULLS = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 3, 4, 5], COVERS = [6, 6, 6, 6, 7, 7, 8, 9, 10, 11];
const PAINTS = [0xf1f2ee, 0x20365c, 0xf0e6cf, 0x702f38, 0x3a6856, 0x8f999e, 0x34507c, 0x3b6152, 0x8a3a38, 0xe4dcc4, 0x2a3036, 0x4a7299];

/** Rectangle: middle, direction of the long side, half length, half width. */
interface Rect { x: number; z: number; ux: number; uz: number; hl: number; hw: number }

const CELL = 24;
interface Cell { walls: number[]; rings: number[][]; berths: Rect[]; lanes: Rect[] }

function overlap(a: Rect, b: Rect): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const same = Math.abs(a.ux * b.ux + a.uz * b.uz), across = Math.abs(a.ux * b.uz - a.uz * b.ux);
  return Math.abs(dx * a.ux + dz * a.uz) < a.hl + b.hl * same + b.hw * across
    && Math.abs(dx * a.uz - dz * a.ux) < a.hw + b.hl * across + b.hw * same
    && Math.abs(dx * b.ux + dz * b.uz) < b.hl + a.hl * same + a.hw * across
    && Math.abs(dx * b.uz - dz * b.ux) < b.hw + a.hl * across + a.hw * same;
}

/** All that a boat can hit, in a grid. */
class Field {
  private readonly cells = new Map<number, Cell>();

  constructor(private readonly sea: SeaGrid) {}

  /** Reads the pontoons and piers, a few in each step. */
  *load(ground: GroundData): Generator<void> {
    const { start, xs, zs } = ground.rings;
    for (let i = 0; i < ground.type.length; i++) {
      if (ground.type[i] !== GROUND.pontoon && ground.type[i] !== GROUND.pier) continue;
      const ring = blunt(ringOf(xs, zs, start[i]!, start[i + 1]!));
      const n = ring.length;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < n; k += 2) {
        const ax = ring[k]!, az = ring[k + 1]!, bx = ring[(k + 2) % n]!, bz = ring[(k + 3) % n]!;
        this.each(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), (c) => void c.walls.push(ax, az, bx, bz));
        x0 = Math.min(x0, ax); x1 = Math.max(x1, ax);
        z0 = Math.min(z0, az); z1 = Math.max(z1, az);
      }
      this.each(x0, x1, z0, z1, (c) => void c.rings.push(ring));
      yield;
    }
  }

  private each(x0: number, x1: number, z0: number, z1: number, use: (c: Cell) => void): void {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const key = (i + 4096) * 8192 + j + 4096;
        let c = this.cells.get(key);
        if (!c) this.cells.set(key, (c = { walls: [], rings: [], berths: [], lanes: [] }));
        use(c);
      }
    }
  }

  private near(r: Rect, use: (c: Cell) => void): void {
    const ex = Math.abs(r.ux) * r.hl + Math.abs(r.uz) * r.hw, ez = Math.abs(r.uz) * r.hl + Math.abs(r.ux) * r.hw;
    this.each(r.x - ex, r.x + ex, r.z - ez, r.z + ez, use);
  }

  add(r: Rect | null, lane: Rect | null): void {
    if (r) this.near(r, (c) => void c.berths.push(r));
    if (lane) this.near(lane, (c) => void c.lanes.push(lane));
  }

  coast(x: number, z: number): number {
    const { sea } = this;
    return bilinear(sea.coast, sea.nx, sea.nz, (x - sea.x0) / sea.step, (z - sea.z0) / sea.step);
  }

  bed(x: number, z: number): number {
    const { sea } = this;
    return bilinear(sea.bed, sea.nx, sea.nz, (x - sea.x0) / sea.step, (z - sea.z0) / sea.step);
  }

  /** Open water without pontoons, piers and land, for a boat or for the water that it needs to go out. */
  open(r: Rect): boolean {
    for (let i = -1; i <= 1; i += 0.5) {
      for (let j = -1; j <= 1; j++) {
        const x = r.x + r.ux * r.hl * i - r.uz * r.hw * j, z = r.z + r.uz * r.hl * i + r.ux * r.hw * j;
        if (this.coast(x, z) > -SHORE) return false;
      }
    }
    let free = true;
    this.near(r, (c) => {
      if (!free) return;
      const { walls } = c;
      for (let k = 0; free && k < walls.length; k += 4) {
        // The wall in the frame of the rectangle, cut at its four sides.
        const ax = walls[k]! - r.x, az = walls[k + 1]! - r.z, bx = walls[k + 2]! - r.x, bz = walls[k + 3]! - r.z;
        const p = ax * r.ux + az * r.uz, q = az * r.ux - ax * r.uz;
        const dp = bx * r.ux + bz * r.uz - p, dq = bz * r.ux - bx * r.uz - q;
        let t0 = 0, t1 = 1;
        for (const [d, from, half] of [[dp, p, r.hl], [dq, q, r.hw]] as const) {
          if (Math.abs(d) < 1e-9) {
            if (Math.abs(from) >= half) t1 = -1;
            continue;
          }
          const u = (-half - from) / d, v = (half - from) / d;
          t0 = Math.max(t0, Math.min(u, v));
          t1 = Math.min(t1, Math.max(u, v));
        }
        if (t0 < t1) free = false;
      }
      if (free && c.rings.some((ring) => insideRing(ring, r.x, r.z))) free = false;
    });
    return free;
  }

  /** True when no other berth, and no water that another berth needs, is in the rectangle. */
  empty(r: Rect, lanes: boolean): boolean {
    let free = true;
    this.near(r, (c) => {
      if (free && (c.berths.some((b) => overlap(b, r)) || (lanes && c.lanes.some((b) => overlap(b, r))))) free = false;
    });
    return free;
  }

  /** Metres of open water from a point in a direction, up to a limit. */
  reach(x: number, z: number, nx: number, nz: number, limit: number): number {
    const probe: Rect = { x: 0, z: 0, ux: nx, uz: nz, hl: 1, hw: 0.3 };
    for (let d = 1.6; d < limit; d += 2) {
      probe.x = x + nx * d;
      probe.z = z + nz * d;
      if (!this.open(probe)) return d - 1;
    }
    return limit;
  }
}

/** One straight side of a pontoon with water in front of it. */
interface Side {
  ax: number; az: number;
  /** Along the side, and away from the pontoon. */
  ux: number; uz: number; nx: number; nz: number;
  length: number;
  /** Open water in front, metres. */
  room: number;
  /** Boats lie along the pontoon and not across it. */
  along: boolean;
  rank: number;
  /** Metres from the line back to the wall, for the fingers at a quay. */
  back: number;
}

/** Finds the berths. The generator stops often, so the caller can share the time with the game. */
export function* layBerths(ground: GroundData, sea: SeaGrid, seed = 1906): Generator<void, Fleet> {
  const field = new Field(sea);
  yield* field.load(ground);
  const rng = new Rng(seed);
  const fleet: Fleet = { boats: [], fingers: [] };
  for (const [ax, az, bx, bz, width] of WAYS) {
    const l = Math.hypot(bx - ax, bz - az);
    field.add(null, { x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / l, uz: (bz - az) / l, hl: l / 2, hw: width / 2 });
  }
  const sides: Side[] = [];
  const { start, xs, zs } = ground.rings;
  for (let i = 0; i < ground.type.length; i++) {
    if (ground.type[i] !== GROUND.pontoon || ground.ring[i]) continue;
    const ring = blunt(ringOf(xs, zs, start[i]!, start[i + 1]!));
    const n = ring.length;
    for (let k = 0; k < n; k += 2) {
      const ax = ring[k]!, az = ring[k + 1]!, dx = ring[(k + 2) % n]! - ax, dz = ring[(k + 3) % n]! - az;
      const length = Math.hypot(dx, dz);
      if (length < 8) continue;
      const ux = dx / length, uz = dz / length;
      const mx = ax + dx / 2, mz = az + dz / 2;
      const out = insideRing(ring, mx - uz * 0.3, mz + ux * 0.3) ? -1 : 1;
      const nx = -uz * out, nz = ux * out;
      if (taken(mx, mz)) continue;
      // One walkway of a large marina alone is more than a picture can wait for.
      yield;
      const depth: number[] = [];
      for (let s = Math.min(5, length / 2); s < length; s += 10) depth.push(field.reach(ax + ux * s, az + uz * s, nx, nz, 130));
      depth.sort((a, b) => a - b);
      const room = depth[depth.length >> 1]!;
      if (room < 4.2) continue;
      // The ends of a jetty and the lines beside the main channel are for large boats and visitors.
      const along = room > 120 || (length < 46 && room > 42) || room < 15;
      sides.push({ ax, az, ux, uz, nx, nz, length, room, along, rank: along ? 2 : field.coast(mx, mz) > -15 ? 3 : length < 26 ? 1 : 0, back: 0 });
    }
    yield;
  }
  for (const [ax, az, bx, bz] of QUAYS) {
    const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, out = field.coast(mx - uz * 3, mz + ux * 3) < field.coast(mx + uz * 3, mz - ux * 3) ? 1 : -1;
    const nx = -uz * out, nz = ux * out;
    // A little further out, because the corners of the coast line are not exactly on these lines.
    sides.push({ ax: ax + nx, az: az + nz, ux, uz, nx, nz, length, room: 60, along: false, rank: 4, back: SHORE + 1 });
  }
  // Long jetties first. The walkway beside the shore gets what is left.
  sides.sort((a, b) => a.rank - b.rank || b.length - a.length);
  for (const side of sides) {
    yield;
    if (side.along) layAlong(side, field, rng, fleet);
    else layAcross(side, field, rng, fleet);
  }
  // At the head of a creek the mud can lie so high that no tide lifts a boat.
  fleet.boats = fleet.boats.filter((b) => b.floor <= FLOATS);
  return fleet;
}

function board(rng: Rng, field: Field, x: number, z: number, dx: number, dz: number, length: number): Berth {
  const share = marinaAt(x, z).motor;
  const motor = rng.chance(length > 13.5 ? share * 1.6 : share);
  return {
    x, z, yaw: Math.atan2(dx, -dz) + rng.range(-0.012, 0.012), length, motor,
    hull: motor && rng.chance(0.6) ? 0 : rng.pick(HULLS), cover: rng.pick(COVERS), floor: field.bed(x, z) + 0.3, lit: rng.chance(0.06),
  };
}

/** Boats across the side, two between two fingers, with the bow or the stern to the walkway. */
function layAcross(side: Side, field: Field, rng: Rng, fleet: Fleet): void {
  const { ax, az, ux, uz, nx, nz, length, room, back } = side;
  // Between two jetties each side gets the same share, with water to turn in the middle.
  let size = rng.range(8.8, 12.8);
  if (room < 48) size = Math.min(size, (room - 1) / 2.7);
  if (size < 6.8) size = Math.min(9, room / 1.75);
  if (size < 6.8) return;
  const width = beamOf(size) + 0.55;
  const pair = width * 2 + FINGER_WIDTH + 0.1;
  const pairs = Math.max(1, Math.floor((length - 1.2) / pair));
  const first = (length - pairs * pair) / 2;
  const lane = size * 0.6;
  let before = false;
  for (let k = 0; k <= pairs; k++) {
    const at = first + k * pair;
    let after = false;
    if (k < pairs) {
      for (let j = 0; j < 2; j++) {
        const s = at + FINGER_WIDTH / 2 + 0.05 + width * (j + 0.5);
        const place = (from: number, to: number, w: number): Rect => {
          const d = (from + to) / 2;
          return { x: ax + ux * s + nx * d, z: az + uz * s + nz * d, ux: nx, uz: nz, hl: (to - from) / 2, hw: w / 2 };
        };
        const slot = place(0.45, 0.45 + size, width - 0.02), way = place(0.45 + size, 0.45 + size + lane, width - 0.4);
        if (taken(slot.x, slot.z) || !field.open(slot) || !field.open(way) || !field.empty(slot, true) || !field.empty(way, false)) continue;
        field.add(slot, way);
        after = true;
        const long = size * rng.range(0.8, 1);
        const bow = rng.chance(0.65) ? -1 : 1, d = 0.5 + long / 2 + rng.range(0, Math.min(0.3, size - long));
        const boat = board(rng, field, ax + ux * s + nx * d, az + uz * s + nz * d, nx * bow, nz * bow, long);
        if (rng.chance(marinaAt(boat.x, boat.z).use)) fleet.boats.push(boat);
      }
    }
    if (before || after) {
      const long = size * 0.82 + back, d = long / 2 - 0.1 - back;
      const x = ax + ux * at + nx * d, z = az + uz * at + nz * d;
      const free: Rect = { x: x + nx * 0.3, z: z + nz * 0.3, ux: nx, uz: nz, hl: long / 2 - 0.1, hw: FINGER_WIDTH / 2 };
      if (back) {
        free.x += nx * back * 0.5;
        free.z += nz * back * 0.5;
        free.hl -= back * 0.5;
      }
      if (field.open(free) && field.empty(free, true)) {
        field.add(free, null);
        fleet.fingers.push({ x, z, yaw: Math.atan2(nx, -nz), length: long, floor: field.bed(x, z) + 0.1 });
      }
    }
    before = after;
  }
}

/** Boats along the side: the large ones at the ends of the jetties. */
function layAlong(side: Side, field: Field, rng: Rng, fleet: Fleet): void {
  const { ax, az, ux, uz, nx, nz, length, room } = side;
  const large = room > 30;
  for (let s = -0.8, tries = 0; s < length - 5 && tries < 40; tries++) {
    const rest = length + 0.8 - s;
    const long = Math.min(rest, large && rest > 14 && rng.chance(0.6) ? rng.range(14, 19.5) : rng.range(8.5, 13));
    if (long < 7.5) break;
    const w = beamOf(long), d = 0.35 + w / 2;
    const slot: Rect = { x: ax + ux * (s + long / 2) + nx * d, z: az + uz * (s + long / 2) + nz * d, ux, uz, hl: long / 2 + 0.4, hw: w / 2 + 0.15 };
    if (taken(slot.x, slot.z) || !field.open({ ...slot, hw: w / 2 + 0.05 }) || !field.empty(slot, true)) {
      s += 3;
      continue;
    }
    field.add(slot, null);
    const bow = rng.chance(0.5) ? 1 : -1;
    const boat = board(rng, field, slot.x, slot.z, ux * bow, uz * bow, long);
    if (rng.chance(marinaAt(boat.x, boat.z).use)) fleet.boats.push(boat);
    s += long + rng.range(1.2, 2.4);
  }
}

// ---------------------------------------------------------------- Shapes

/** What the shader does with a part. The number travels in the alpha of the colour. */
const PART = { plain: 0, hull: 1, cover: 2, window: 3, finger: 4, light: 5, spar: 8, stay: 10, roll: 12 } as const;
type V = readonly [number, number, number];

/** Boats are drawn for this length and then stretched. */
const MODEL = 10;
const DECK = 0xd6ccb0, WINDOW = 0x1d262c, KEEL = 0x22303f, METAL = 0xdfe3e3, TEAK = 0x9a7448, BRIGHT = 0xf3f3ef;

/** Shapes of one boat. It lies with the bow to -z and the water at y = 0. */
class Shape {
  readonly out = new SolidBuffer();

  ink(rgb: number, part: number = PART.plain): this {
    this.out.paint(rgb, part / 255);
    return this;
  }

  /** The same corner list on both sides of the boat. The first call is the right-hand side. */
  both(a: V, b: V, c: V, d: V): this {
    const m = (v: V): V => [-v[0], v[1], v[2]];
    this.out.quad(a, b, c, d);
    this.out.quad(m(b), m(a), m(d), m(c));
    return this;
  }

  /**
   * A line that always turns its broad side to the eye, so two triangles look like a round pole. The shader keeps it at
   * least a part of a pixel wide. "part" is a spar, a stay or a rolled sail.
   */
  wire(a: V, b: V, part: number): this {
    const { out } = this;
    const n = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const [r, g, bl] = this.tone;
    const left = this.ink((r << 16) | (g << 8) | bl, part).out.vertex(...a, ...n);
    out.vertex(...b, ...n);
    this.ink((r << 16) | (g << 8) | bl, part + 1).out.vertex(...a, ...n);
    out.vertex(...b, ...n);
    out.triangle(left, left + 2, left + 1);
    out.triangle(left + 2, left + 3, left + 1);
    return this;
  }
  /** Length of the index list at mark(). The low level draws only this part. */
  basic = 0;
  mark(): this {
    this.basic = this.out.build().index.length;
    return this;
  }

  private tone: readonly [number, number, number] = [0, 0, 0];
  line(rgb: number): this {
    this.tone = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
    return this;
  }

  /** Anchor light: a square that turns to the eye. Boats without light get size 0 in the shader. */
  lamp(at: V): this {
    const { out } = this.ink(0xffffff, PART.light);
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => out.vertex(...at, x!, y!, 0));
    out.triangle(k[0]!, k[1]!, k[2]!);
    out.triangle(k[0]!, k[2]!, k[3]!);
    return this;
  }

  /** Hull from sections: z, half width at the deck and at the water, height of the deck. "bands": height share from and to, colour, part. */
  hull(sections: readonly (readonly [z: number, deck: number, water: number, top: number])[], bands: readonly (readonly [number, number, number, number])[]): this {
    const at = (s: readonly [number, number, number, number], f: number): V => [s[2] + (s[1] - s[2]) * f ** 0.7, -0.3 + (s[3] + 0.3) * f, s[0] + (s[0] < -4 ? (1 - f) * 0.7 : 0)];
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = sections[i]!, b = sections[i + 1]!;
      for (const [f0, f1, rgb, part] of bands) this.ink(rgb, part).both(at(b, f0), at(a, f0), at(a, f1), at(b, f1));
      this.ink(DECK).out.quad([-b[1], b[3], b[0]], [b[1], b[3], b[0]], [a[1], a[3], a[0]], [-a[1], a[3], a[0]]);
    }
    const s = sections[sections.length - 1]!, low = at(s, 0), high = at(s, 1);
    const [, , rgb, part] = bands[bands.length - 1]!;
    this.ink(rgb, part).out.quad([-low[0], low[1], low[2]], low, high, [-high[0], high[1], high[2]]);
    return this;
  }

  /** House from sections: z, half width at the foot and at the roof, foot, roof. Closed at both ends. */
  house(sections: readonly (readonly [z: number, foot: number, roof: number, y0: number, y1: number])[], ends = true): this {
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = sections[i]!, b = sections[i + 1]!;
      this.both([b[1], b[3], b[0]], [a[1], a[3], a[0]], [a[2], a[4], a[0]], [b[2], b[4], b[0]]);
      this.out.quad([-b[2], b[4], b[0]], [b[2], b[4], b[0]], [a[2], a[4], a[0]], [-a[2], a[4], a[0]]);
    }
    if (!ends) return this;
    const a = sections[0]!, b = sections[sections.length - 1]!;
    this.out.quad([a[1], a[3], a[0]], [-a[1], a[3], a[0]], [-a[2], a[4], a[0]], [a[2], a[4], a[0]]);
    this.out.quad([-b[1], b[3], b[0]], [b[1], b[3], b[0]], [b[2], b[4], b[0]], [-b[2], b[4], b[0]]);
    return this;
  }
}

const HULL_BANDS = [[0, 0.3, KEEL, PART.plain], [0.3, 0.36, BRIGHT, PART.plain], [0.36, 1, BRIGHT, PART.hull]] as const;

function sailNear(): Shape {
  const s = new Shape();
  s.hull([[-5, 0.05, 0.02, 1.28], [-4.1, 0.6, 0.3, 1.18], [-2.4, 1.24, 0.82, 1.06], [0.2, 1.6, 1.25, 0.98], [2.8, 1.5, 1.12, 0.96], [4.9, 1.16, 0.7, 1]], HULL_BANDS);
  s.ink(BRIGHT).house([[-2.9, 0.3, 0.25, 1.02, 1.2], [-2, 0.8, 0.68, 1, 1.42], [1.2, 1.02, 0.86, 0.96, 1.52]]);
  s.ink(WINDOW, PART.window).both([1.0, 1.12, 0.9], [0.83, 1.14, -1.8], [0.76, 1.32, -1.8], [0.93, 1.38, 0.9]);
  s.ink(TEAK).out.quad([-0.72, 1.01, 4.5], [0.72, 1.01, 4.5], [0.72, 1.01, 1.5], [-0.72, 1.01, 1.5]);
  // Spray hood in front of the cockpit, and the rolled sail under its cover.
  s.ink(0, PART.cover).house([[0.7, 0.85, 0.75, 1.48, 1.52], [1.1, 0.95, 0.7, 1.3, 2.02], [1.9, 1, 0.75, 1.2, 2.06]], false);
  s.house([[-0.75, 0.13, 0.1, 1.95, 2.5], [0.4, 0.17, 0.06, 1.95, 2.35], [3.1, 0.1, 0.05, 1.98, 2.16]]);
  s.line(METAL).wire([0, 1.3, -0.8], [0, 12.6, -0.75], PART.spar).wire([0, 1.94, -0.8], [0, 1.96, 3.2], PART.spar);
  s.wire([-0.95, 7.6, -0.78], [0.95, 7.6, -0.78], PART.stay);
  // The head sail is rolled on the forestay.
  s.line(0xe9e7de).wire([0, 1.7, -4.7], [0, 11.6, -1.05], PART.roll);
  s.line(0x8f9698).wire([0, 12.5, -0.7], [0, 1.1, 4.85], PART.stay);
  for (const k of [-1, 1]) {
    s.wire([k * 0.95, 7.6, -0.78], [k * 1.42, 1, -0.6], PART.stay).wire([0, 12.5, -0.78], [k * 0.95, 7.6, -0.78], PART.stay);
    s.wire([k * 0.18, 1.9, -4.9], [k * 1.3, 1.62, -2.2], PART.stay).wire([k * 1.3, 1.62, -2.2], [k * 1.42, 1.58, 2.6], PART.stay).wire([k * 1.42, 1.58, 2.6], [k * 1.05, 1.62, 4.85], PART.stay);
    for (const [x, z] of [[0.18, -4.8], [1.3, -2.2], [1.52, 0.2], [1.42, 2.6], [1.05, 4.8]] as const) s.wire([k * x, 1, z], [k * x, 1.62, z], PART.stay);
  }
  return s.lamp([0, 12.8, -0.75]);
}

function sailFar(): Shape {
  const s = new Shape();
  s.hull([[-5, 0.05, 0.02, 1.28], [-2.2, 1.28, 0.86, 1.05], [4.9, 1.3, 0.8, 1]], [[0.24, 1, BRIGHT, PART.hull]]);
  s.line(METAL).wire([0, 1.4, -0.8], [0, 12.6, -0.75], PART.spar).lamp([0, 12.8, -0.75]).mark();
  s.ink(BRIGHT).house([[-2.6, 0.6, 0.5, 1, 1.36], [1.3, 1, 0.85, 0.96, 1.5]], false);
  return s.ink(0, PART.cover).house([[-0.7, 0.2, 0.06, 1.95, 2.42], [3.1, 0.16, 0.05, 1.95, 2.2]], false);
}

function motorNear(): Shape {
  const s = new Shape();
  s.hull([[-5, 0.12, 0.04, 1.75], [-4, 0.95, 0.4, 1.66], [-2.2, 1.5, 0.98, 1.5], [0.4, 1.64, 1.3, 1.34], [4.7, 1.56, 1.26, 1.2]], [[0, 0.24, KEEL, PART.plain], [0.24, 0.74, BRIGHT, PART.hull], [0.74, 0.8, KEEL, PART.plain], [0.8, 1, BRIGHT, PART.plain]]);
  // Deck house: white foot, dark band of glass, white roof.
  s.ink(BRIGHT).house([[-2.7, 0.7, 0.68, 1.5, 1.62], [-1.9, 1.22, 1.2, 1.44, 1.9], [2.2, 1.34, 1.3, 1.26, 1.86]]);
  s.ink(WINDOW, PART.window).house([[-1.95, 1.16, 1, 1.88, 1.94], [-0.95, 1.2, 1.02, 1.88, 2.62], [2.1, 1.28, 1.12, 1.84, 2.62]]);
  s.ink(BRIGHT).house([[-1.2, 0.95, 0.9, 2.6, 2.7], [-0.7, 1.2, 1.16, 2.6, 2.74], [3.2, 1.3, 1.26, 2.6, 2.74]]);
  // Open bridge on the roof with its cover, and the arch for the aerials.
  s.house([[-0.5, 0.86, 0.8, 2.74, 3.2], [0.1, 1.02, 0.98, 2.74, 3.3], [2.4, 1.08, 1.04, 2.74, 3.16]]);
  s.ink(0, PART.cover).house([[-0.35, 0.78, 0.6, 3.2, 3.42], [1.9, 0.98, 0.8, 3.2, 3.5]]);
  s.ink(BRIGHT).house([[2.35, 1.16, 1.02, 3.72, 3.92], [2.8, 1.16, 1.02, 3.76, 3.96]]);
  for (const x of [-1.14, 1.14]) s.out.box(x, 3.22, 2.5, 0.1, 1.04, 0.5);
  s.ink(TEAK).out.quad([-1.3, 1.24, 4.6], [1.3, 1.24, 4.6], [1.3, 1.28, 2.2], [-1.3, 1.28, 2.2]);
  s.line(METAL).wire([0, 4, 2.5], [0, 5.3, 2.6], PART.spar).wire([0.7, 4, 2.5], [0.75, 6.2, 2.9], PART.stay);
  for (const k of [-1, 1]) {
    s.wire([k * 0.15, 2.35, -4.9], [k * 1.42, 2.1, -2.3], PART.stay).wire([k * 1.42, 2.1, -2.3], [k * 1.58, 1.95, 0.6], PART.stay);
    for (const [x, y, z] of [[0.15, 1.7, -4.9], [0.92, 1.6, -3.9], [1.42, 1.45, -2.3], [1.58, 1.32, 0.6]] as const) s.wire([k * x, y, z], [k * x, y + 0.64, z], PART.stay);
  }
  return s.lamp([0, 5.4, 2.6]);
}

function motorFar(): Shape {
  const s = new Shape();
  s.hull([[-5, 0.12, 0.04, 1.75], [-2.4, 1.48, 0.95, 1.5], [4.7, 1.58, 1.28, 1.2]], [[0.2, 1, BRIGHT, PART.hull]]);
  s.lamp([0, 5.4, 2.6]).ink(WINDOW, PART.window).house([[-2.1, 1.05, 0.95, 1.5, 1.7], [2.1, 1.32, 1.2, 1.26, 2.66]], false).mark();
  s.ink(BRIGHT).house([[-0.7, 1.1, 1.05, 2.3, 3.2], [2.6, 1.2, 1.1, 2.6, 3.2]]);
  s.ink(0, PART.cover).out.quad([-0.98, 3.3, 2.2], [0.98, 3.3, 2.2], [0.85, 3.3, -0.4], [-0.85, 3.3, -0.4]);
  return s;
}

/** One metre of a finger pontoon. */
function fingerShape(): Shape {
  const s = new Shape();
  s.ink(0x8d8474, PART.finger).out.quad([-0.45, 0.46, 0.5], [0.45, 0.46, 0.5], [0.45, 0.46, -0.5], [-0.45, 0.46, -0.5]);
  s.ink(0x5c5f60, PART.finger).both([0.45, -0.1, 0.5], [0.45, -0.1, -0.5], [0.45, 0.46, -0.5], [0.45, 0.46, 0.5]);
  s.out.quad([0.45, -0.1, -0.5], [-0.45, -0.1, -0.5], [-0.45, 0.46, -0.5], [0.45, 0.46, -0.5]);
  return s;
}

// ---------------------------------------------------------------- Drawing

/** Night lights are on when the number for the movement is above this. */
const LIT = 10;

/** One material for the boats and the fingers, so the graphics card needs one program only. */
function berthMaterial(tide: { value: number }, pixel: { value: number }): MeshLambertMaterial {
  const material = new MeshLambertMaterial();
  const paints = { value: PAINTS.map((c) => new Color().setHex(c, SRGBColorSpace)) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uTide: tide, uPixel: pixel, uPaints: paints });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 tint; attribute vec4 aBerth; attribute vec4 aLook;
        uniform float uTime; uniform float uTide; uniform float uPixel; uniform vec3 uPaints[ ${PAINTS.length} ];
        varying vec3 vPaint; varying float vShine; varying vec3 vWorld;`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec3 spot; vec3 objectNormal;
        {
          float part = floor( tint.a * 255.0 + 0.5 );
          bool finger = part == ${PART.finger}.0;
          float size = aBerth.w * ${1 / MODEL};
          vec3 grow = finger ? vec3( 1.0, 1.0, aBerth.w ) : vec3( ( 0.85 + 0.24 * aBerth.w ) / ${beamOf(MODEL)}, size, size );
          bool lit = aLook.w > ${LIT}.0;
          float phase = lit ? aLook.w - ${LIT}.0 : aLook.w;
          // The water in a marina is calm: a very small roll, and up and down by a few centimetres.
          float roll = finger ? 0.0 : 0.009 * sin( uTime * 0.83 + phase ) + 0.006 * sin( uTime * 0.31 + phase * 2.3 );
          float bob = finger ? 0.0 : 0.025 * sin( uTime * 0.7 + phase * 1.7 );
          mat2 turn = mat2( cos( aBerth.z ), sin( aBerth.z ), - sin( aBerth.z ), cos( aBerth.z ) );
          spot = position * grow;
          spot.xy += vec2( - spot.y, spot.x ) * roll;
          spot.xz = turn * spot.xz;
          spot += vec3( aBerth.x, max( uTide, aLook.z ) + bob, aBerth.y );
          objectNormal = normal.xyz;
          vPaint = pow( tint.rgb, vec3( 2.2 ) );
          vShine = 0.0;
          if ( part == ${PART.hull}.0 ) vPaint = uPaints[ int( aLook.x ) ];
          else if ( part == ${PART.cover}.0 ) vPaint = uPaints[ int( aLook.y ) ];
          else if ( part == ${PART.window}.0 && lit ) vShine = 0.55;
          if ( part >= ${PART.light}.0 ) {
            vec3 look = cameraPosition - spot;
            float far = length( look );
            look /= far;
            if ( part == ${PART.light}.0 ) {
              vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), look ) );
              float half_ = lit ? max( 0.07, far * uPixel * 0.9 ) * min( 1.0, uLamps * 4.0 ) : 0.0;
              spot += ( side * sign( normal.x ) + cross( look, side ) * sign( normal.y ) ) * half_;
              objectNormal = look;
              vShine = 3.0;
            } else {
              vec3 way = objectNormal * grow;
              way.xz = turn * way.xz;
              vec3 side = cross( normalize( way ), look );
              side /= max( length( side ), 0.001 );
              float half_ = part < ${PART.stay}.0 ? 0.052 * size : part < ${PART.roll}.0 ? 0.01 : 0.03 * size;
              side *= mod( part, 2.0 ) < 0.5 ? - 1.0 : 1.0;
              spot += side * max( half_, far * uPixel * ( part < ${PART.stay}.0 ? 0.34 : 0.22 ) );
              objectNormal = normalize( look * 0.7 + side );
            }
          } else objectNormal.xz = turn * objectNormal.xz;
        }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = spot; vWorld = spot;')
      .replace('uniform float uTime;', 'uniform float uTime; uniform float uLamps;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nvarying vec3 vPaint; varying float vShine; varying vec3 vWorld; ${LAMP_MAP_GLSL}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint * ( 0.93 + 0.1 * texture2D( uNoise, ( vWorld.xz + vWorld.y ) * 0.21 ).g ) * ( 1.0 - 0.15 * uWet );')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3( 1.0, 0.82, 0.55 ) * vShine * uLamps + diffuseColor.rgb * uLamps * LAMP_LIGHT * ( 0.05 + 0.6 * lampAt( vWorld.xz ) );');
  };
  material.customProgramCacheKey = () => 'fp-berth';
  return material;
}

/** Numbers for each boat: x, z, heading, length, hull colour, cover colour, lowest level, movement and light. */
const STRIDE = 8;

/** Copies of one shape. */
class Copies {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private buffer!: InstancedInterleavedBuffer;
  private readonly box = { x0: 0, x1: 0, z0: 0, z1: 0 };
  count = 0;

  constructor(private readonly shape: Shape, material: MeshLambertMaterial, name: string) {
    const g = new InstancedBufferGeometry(), m = shape.out.build();
    g.setAttribute('position', new BufferAttribute(m.position, 3));
    g.setAttribute('normal', new BufferAttribute(m.normal, 4, true));
    g.setAttribute('tint', new BufferAttribute(m.colour, 4, true));
    g.setIndex(new BufferAttribute(new Uint16Array(m.index), 1));
    g.boundingSphere = new Sphere();
    this.mesh = new Mesh(g, material);
    this.mesh.name = name;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.room(1);
  }

  room(n: number): void {
    this.buffer = new InstancedInterleavedBuffer(new Float32Array(n * STRIDE), STRIDE);
    this.buffer.setUsage(DynamicDrawUsage);
    this.mesh.geometry.setAttribute('aBerth', new InterleavedBufferAttribute(this.buffer, 4, 0));
    this.mesh.geometry.setAttribute('aLook', new InterleavedBufferAttribute(this.buffer, 4, 4));
  }

  begin(): void {
    this.count = 0;
    this.box.x0 = this.box.z0 = Infinity;
    this.box.x1 = this.box.z1 = -Infinity;
  }

  put(all: Float32Array, at: number): void {
    const { array } = this.buffer, { box } = this;
    for (let k = 0, to = this.count * STRIDE; k < STRIDE; k++) array[to + k] = all[at + k]!;
    this.count++;
    const x = all[at]!, z = all[at + 1]!;
    if (x < box.x0) box.x0 = x;
    if (x > box.x1) box.x1 = x;
    if (z < box.z0) box.z0 = z;
    if (z > box.z1) box.z1 = z;
  }

  /** "simple" leaves out the small parts. */
  end(simple: boolean): void {
    const { mesh, box, count } = this;
    mesh.visible = count > 0;
    if (!count) return;
    mesh.geometry.instanceCount = count;
    mesh.geometry.setDrawRange(0, (simple && this.shape.basic) || Infinity);
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, count * STRIDE);
    this.buffer.needsUpdate = true;
    const ball = mesh.geometry.boundingSphere!;
    ball.center.set((box.x0 + box.x1) / 2, 5, (box.z0 + box.z1) / 2);
    ball.radius = Math.hypot(box.x1 - box.x0, box.z1 - box.z0) / 2 + 30;
  }
}

/** Metres from the eye: full shape, simple shape, fingers. */
const REACH: Record<QualityLevel, readonly [near: number, far: number, finger: number]> = {
  low: [70, 1500, 350], medium: [140, 2600, 1000], high: [190, 4200, 1600],
};
/** The lists are made again after the eye has moved this far, metres. */
const STEP = 10;

/** A deck where the bird can stand. It goes up and down with the tide. */
class Afloat implements Solid {
  constructor(private readonly world: CityQuery, readonly xs: number[], readonly zs: number[], private readonly floor: number, private readonly height: number, readonly kind: SurfaceKind) {}
  get top(): number { return Math.max(this.world.seaLevel, this.floor) + this.height; }
  get bottom(): number { return this.top - this.height - 0.4; }
}

export class Berths {
  readonly group = new Group();
  private readonly pixel = { value: 0.001 };
  private readonly sail: readonly [Copies, Copies];
  private readonly motor: readonly [Copies, Copies];
  private readonly finger: Copies;
  private sails = new Float32Array(0) as Float32Array;
  private motors = new Float32Array(0) as Float32Array;
  private fingers = new Float32Array(0) as Float32Array;
  private level: QualityLevel | null = null;
  private readonly from = { x: 0, y: 0, z: 0 };

  constructor(tide: { value: number }) {
    const material = berthMaterial(tide, this.pixel);
    this.sail = [new Copies(sailNear(), material, 'yachts near'), new Copies(sailFar(), material, 'yachts far')];
    this.motor = [new Copies(motorNear(), material, 'motor boats near'), new Copies(motorFar(), material, 'motor boats far')];
    this.finger = new Copies(fingerShape(), material, 'finger pontoons');
    this.group.name = 'berths';
    this.group.add(...[...this.sail, ...this.motor, this.finger].map((c) => c.mesh));
  }

  /** Another area brings its own boats for these places. */
  drop(gone: (x: number, z: number) => boolean): void {
    const keep = (all: Float32Array): Float32Array => {
      const out: number[] = [];
      for (let i = 0; i < all.length; i += STRIDE) if (!gone(all[i]!, all[i + 1]!)) out.push(...all.subarray(i, i + STRIDE));
      return Float32Array.from(out);
    };
    this.sails = keep(this.sails);
    this.motors = keep(this.motors);
    this.fingers = keep(this.fingers);
    this.level = null;
  }

  /** Finds the places in small steps between the frames, then shows the boats beside those of the other area. */
  async fill(ground: GroundData, sea: SeaGrid, world: CityQuery, owns: (x: number, z: number) => boolean = () => true): Promise<void> {
    let since = performance.now();
    const pause = async () => {
      if (performance.now() - since < 4) return;
      await new Promise((resolve) => setTimeout(resolve, 16));
      since = performance.now();
    };
    const work = layBerths(ground, sea);
    let step = work.next();
    while (!step.done) {
      await pause();
      step = work.next();
    }
    const boats = step.value.boats.filter((b) => owns(b.x, b.z)), fingers = step.value.fingers.filter((f) => owns(f.x, f.z));
    const pack = (list: readonly Berth[]): Float32Array => {
      const out = new Float32Array(list.length * STRIDE);
      list.forEach((b, i) => out.set([b.x, b.z, b.yaw, b.length, b.hull, b.cover, b.floor, ((i * 2.399) % 6.283) + (b.lit ? LIT : 0)], i * STRIDE));
      return out;
    };
    const sails = pack(boats.filter((b) => !b.motor)), motors = pack(boats.filter((b) => b.motor));
    const small = new Float32Array(fingers.length * STRIDE);
    fingers.forEach((f, i) => small.set([f.x, f.z, f.yaw, f.length, 0, 0, f.floor, 0], i * STRIDE));
    for (const b of boats) {
      await pause();
      const k = b.length / MODEL, w = beamOf(b.length) / beamOf(MODEL);
      const deck = (corners: readonly (readonly [number, number])[], height: number): void => {
        const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
        const xs = corners.map(([x, z]) => b.x + x * w * cos - z * k * sin), zs = corners.map(([x, z]) => b.z + x * w * sin + z * k * cos);
        world.addSolid(new Afloat(world, xs, zs, b.floor, height * k, 'boat'));
      };
      deck([[0.3, -4.7], [1.3, -2.4], [1.5, 0.4], [1.2, 4.8], [-1.2, 4.8], [-1.5, 0.4], [-1.3, -2.4], [-0.3, -4.7]], b.motor ? 1.3 : 1);
      if (b.motor) deck([[0.95, -1.1], [1.2, 3.1], [-1.2, 3.1], [-0.95, -1.1]], 2.74);
      else deck([[0.68, -2.1], [0.9, 1.2], [-0.9, 1.2], [-0.68, -2.1]], 1.48);
    }
    for (const f of fingers) {
      await pause();
      const ux = Math.sin(f.yaw) * f.length * 0.5, uz = -Math.cos(f.yaw) * f.length * 0.5, sx = Math.cos(f.yaw) * 0.45, sz = Math.sin(f.yaw) * 0.45;
      world.addSolid(new Afloat(world, [f.x - ux - sx, f.x + ux - sx, f.x + ux + sx, f.x - ux + sx], [f.z - uz - sz, f.z + uz - sz, f.z + uz + sz, f.z - uz + sz], f.floor, 0.46, 'ground'));
    }
    const both = (old: Float32Array, more: Float32Array): Float32Array => {
      const out = new Float32Array(old.length + more.length);
      out.set(old);
      out.set(more, old.length);
      return out;
    };
    this.sails = both(this.sails, sails);
    this.motors = both(this.motors, motors);
    this.fingers = both(this.fingers, small);
    for (const c of this.sail) c.room(this.sails.length / STRIDE);
    for (const c of this.motor) c.room(this.motors.length / STRIDE);
    this.finger.room(this.fingers.length / STRIDE);
    this.level = null;
  }

  update({ camera, quality, renderer }: GameContext): void {
    this.pixel.value = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, renderer.domElement.height));
    if (!this.sails.length) return;
    const { x, y, z } = camera.position, { from } = this;
    if (this.level === quality.level && (x - from.x) ** 2 + (y - from.y) ** 2 + (z - from.z) ** 2 < STEP * STEP) return;
    this.level = quality.level;
    from.x = x;
    from.y = y;
    from.z = z;
    const [near, far, finger] = REACH[quality.level];
    this.sort(this.sails, this.sail[0], this.sail[1], near, far);
    this.sort(this.motors, this.motor[0], this.motor[1], near, far);
    this.sort(this.fingers, this.finger, null, finger, 0);
  }

  private sort(all: Float32Array, close: Copies, distant: Copies | null, near: number, far: number): void {
    const { x, y, z } = this.from;
    close.begin();
    distant?.begin();
    for (let i = 0; i < all.length; i += STRIDE) {
      const d = (all[i]! - x) ** 2 + (all[i + 1]! - z) ** 2 + y * y;
      if (d < near * near) close.put(all, i);
      else if (distant && d < far * far) distant.put(all, i);
    }
    close.end(false);
    distant?.end(this.level === 'low');
  }
}
