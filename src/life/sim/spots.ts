/**
 * Places where people stay: bus stops, benches, queues for chips, cafe tables, pubs, viewpoints, playgrounds, beach
 * huts, sea walls with anglers, and groups on the beach and the grass. A stable random value decides about each one, so
 * the same bench has the same mood until the hour changes. No rendering here.
 */
import { GROUND, PLACE, ROAD, type GroundData, type PlaceData } from '../../core/city';
import { LOWEST_STREET } from '../../core/geo';
import { hash2 } from '../../core/rng';
import { footLevel, ramp, type Conditions, type Place } from './demand';
import { kitchenAt, mealAt, SHUT, type Kitchen } from './kitchens';
import { ALONE, onCommon, onShore, type Part } from './part';
import type { Arms, Food, Held, Person, Stance } from './person';
import type { Walkways } from './walkways';

export type Role = 'any' | 'child' | 'parent' | 'angler' | 'old' | 'young' | 'tourist';

export interface Slot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: Stance;
  seat: number;
  arms: readonly Arms[];
  role: Role;
  /** Probability to have food, and which kinds. */
  food: number;
  foods: readonly Food[];
  held: Held;
  /** This person moves around in a circle with this radius. */
  roam: number;
  /** A guest of this pub: there is a plate on the table while it serves. */
  kitchen?: Kitchen;
  person: Person | null;
}
export type Furniture = 'table' | 'chair' | 'towel' | 'deckchair' | 'suitcase' | 'net';
export interface Thing {
  kind: Furniture;
  x: number;
  y: number;
  z: number;
  yaw: number;
  colour: number;
}
export type SpotKind = 'bus' | 'bench' | 'queue' | 'cafe' | 'pub' | 'sight' | 'play' | 'hut' | 'travel' | 'angler' | 'beach' | 'grass';
export interface Spot {
  readonly key: number;
  readonly kind: SpotKind;
  readonly place: number;
  readonly x: number;
  readonly z: number;
  readonly slots: Slot[];
  readonly things: Thing[];
  /** People that should be here now. */
  want: number;
  have: number;
  readonly kitchen?: Kitchen | null;
}

export interface GroundInfo {
  height(x: number, z: number): number;
  type(x: number, z: number): number;
  /** False where a building stands, or closer than "room" to it. */
  free(x: number, z: number, room?: number): boolean;
  /** Sea level now. */
  tide(): number;
}

const NIGHT_FOOD: readonly Food[] = ['kebab', 'chips', 'burger'];
const SHOP_FOOD: readonly Food[] = ['chips', 'pasty', 'burger', 'sandwich', 'fish and chips'];
const SHORE_FOOD: readonly Food[] = ['chips', 'ice cream', 'fish and chips', 'ice cream', 'doughnut', 'chips'];
const CLOTH = [0xc8553d, 0x2f6f8f, 0xe2b64a, 0x5f8f6a, 0xd98aa6, 0x3d4f86, 0xe9e2c9] as const;
/** Outside a pub that serves: a place for tables, and nobody sits in a car park or on a flower bed. */
const TERRACE: readonly number[] = [GROUND.urban, GROUND.paved, GROUND.grass, GROUND.garden, GROUND.promenade, GROUND.shingle, GROUND.sand];
/** Points that must be free for it: right and back of the middle. */
const AROUND = [[0, 0], [-3.4, 0.4], [-1.7, 0.4], [1.7, 0.4], [3.4, 0.4], [-2.4, -1.5], [0, -1.5], [2.4, -1.5]] as const;
const CELL = 120;
/** Side of the squares on the beach and the grass: one group at most in each. */
const PATCH = 19;
const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

/** Sea walls and piers where people fish: middle and radius. */
const FISHING: readonly [number, number, number][] = [[-110, 690, 190], [1990, 2010, 170], [4480, 1120, 260], [1290, 1720, 90], [-60, 420, 60]];

const INTEREST: Record<number, SpotKind> = {
  [PLACE.busStop]: 'bus', [PLACE.busShelter]: 'bus', [PLACE.bench]: 'bench', [PLACE.fastFood]: 'queue', [PLACE.iceCream]: 'queue', [PLACE.cafe]: 'cafe',
  [PLACE.restaurant]: 'cafe', [PLACE.pub]: 'pub', [PLACE.statue]: 'sight', [PLACE.viewpoint]: 'sight', [PLACE.attraction]: 'sight', [PLACE.museum]: 'sight',
  [PLACE.playground]: 'play', [PLACE.beachHut]: 'hut', [PLACE.station]: 'travel', [PLACE.ferryTerminal]: 'travel',
};
const FOOTFALL: Record<SpotKind, Place> = {
  bus: 'homes', bench: 'shore', queue: 'shops', cafe: 'shops', pub: 'evening', sight: 'shore', play: 'homes', hut: 'shore', travel: 'station', angler: 'shore', beach: 'shore', grass: 'shore',
};

export class Spots {
  private readonly cells = new Map<number, number[]>();
  private readonly anglers: { x: number; z: number; yaw: number }[] = [];
  /** Spots that exist now. */
  readonly open = new Map<number, Spot>();
  onClose: ((s: Spot) => void) | null = null;
  private readonly closed = new Set<number>();

  constructor(private readonly ways: Walkways, private readonly places: PlaceData, private readonly ground: GroundInfo) {}

  *prepare(areas: GroundData): Generator<void> {
    const { places } = this;
    for (let i = 0; i < places.count; i++) {
      if (!INTEREST[places.type[i]!]) continue;
      const key = cellOf(places.x[i]!, places.z[i]!);
      const list = this.cells.get(key);
      if (list) list.push(i);
      else this.cells.set(key, [i]);
    }
    yield;
    const { start, xs, zs } = areas.coast;
    for (let c = 0; c + 1 < start.length; c++) {
      if ((c & 63) === 0) yield;
      // Not on natural beaches.
      if (areas.coastKind[c] === 0) continue;
      let left = 4;
      for (let k = start[c]!; k + 1 < start[c + 1]!; k++) {
        const ax = xs[k]!, az = zs[k]!, dx = xs[k + 1]! - ax, dz = zs[k + 1]! - az;
        const l = Math.hypot(dx, dz);
        if (l < 0.01) continue;
        if (!FISHING.some(([x, z, r]) => Math.hypot(ax - x, az - z) < r + l)) continue;
        for (; left < l; left += 7) {
          const x = ax + (dx * left) / l, z = az + (dz * left) / l;
          if (!FISHING.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r)) continue;
          // The land is on the left of a coast line, so the water is on the right: (-dz, dx).
          const wx = -dz / l, wz = dx / l;
          this.anglers.push({ x: x - wx * 0.75, z: z - wz * 0.75, yaw: Math.atan2(wx, -wz) });
        }
        left -= l;
      }
    }
  }

  /** Opens the spots around a point and closes the others. */
  gather(x: number, z: number, radius: number, c: Conditions, part: Part = ALONE): void {
    const hour = Math.floor(c.hours * 2);
    const visit = (key: number, sx: number, sz: number, make: () => Spot | null) => {
      if (Math.hypot(sx - x, sz - z) > radius || !part.owns(sx, sz)) return;
      let s = this.open.get(key);
      if (!s) {
        // Nobody stands inside a house. Closed places are remembered, so they are not tried again and again.
        if (this.closed.has(key)) return;
        const made = make();
        if (made) {
          for (const list of [made.slots, made.things]) for (let k = list.length - 1; k >= 0; k--) if (!this.ground.free(list[k]!.x, list[k]!.z, 0.24)) list.splice(k, 1);
        }
        if (!made?.slots.length) {
          this.closed.add(key);
          return;
        }
        this.open.set(key, (s = made));
      }
      s.want = this.wish(s, c, hash2(key, hour + 7));
    };
    for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++) {
      for (let cz = Math.floor((z - radius) / CELL); cz <= Math.floor((z + radius) / CELL); cz++) {
        const list = this.cells.get(cellOf(cx * CELL, cz * CELL));
        if (list) for (const i of list) visit(i, this.places.x[i]!, this.places.z[i]!, () => this.atPlace(i));
      }
    }
    for (let i = 0; i < this.anglers.length; i++) {
      const a = this.anglers[i]!;
      if (hash2(i, 77) < 0.42) visit(100_000 + i, a.x, a.z, () => this.angler(i));
    }
    if (footLevel('shore', c) > 0.12 && c.rain < 0.5) {
      for (let px = Math.floor((x - radius) / PATCH); px <= Math.floor((x + radius) / PATCH); px++) {
        for (let pz = Math.floor((z - radius) / PATCH); pz <= Math.floor((z + radius) / PATCH); pz++) {
          const r = hash2(px, pz * 3 + 1);
          if (r > 0.3) continue;
          const sx = (px + 0.25 + 0.5 * hash2(px, pz + 900)) * PATCH, sz = (pz + 0.25 + 0.5 * hash2(px + 900, pz)) * PATCH;
          visit(1_000_000 + (px + 2000) * 5000 + pz + 2000, sx, sz, () => this.patch(1_000_000 + (px + 2000) * 5000 + pz + 2000, sx, sz));
        }
      }
    }
    for (const [key, s] of this.open) {
      if (Math.hypot(s.x - x, s.z - z) < radius * 1.12 + 6 && part.owns(s.x, s.z)) continue;
      this.open.delete(key);
      this.onClose?.(s);
    }
  }

  private wish(s: Spot, c: Conditions, r: number): number {
    const level = footLevel(FOOTFALL[s.kind], c);
    const warm = ramp(10, 19, c.temperature) * (c.rain > 0.2 ? 0 : 1);
    let share: number;
    switch (s.kind) {
      case 'bus': share = 0.15 + level * 0.75; break;
      case 'bench': share = (0.1 + 0.8 * level) * (c.rain > 0.2 ? 0 : 0.35 + 0.65 * warm) * (c.daylight > 0.2 ? 1 : 0.25); break;
      case 'queue': share = Math.max(level * 0.75, footLevel('evening', c) * 0.65); break;
      case 'cafe': share = level * (0.12 + 0.88 * warm); break;
      case 'pub':
        share = level * (0.25 + 0.75 * warm) * (c.hours > 11 && c.hours < 23.4 ? 1 : 0);
        // Somebody eats outside at every meal, also in January, but not in the rain.
        if (s.kitchen && mealAt(s.kitchen, c.hours, c.weekday)) share = Math.max(share, c.rain > 0.2 ? 0 : 0.3 + 0.4 * warm);
        break;
      case 'sight': share = level * 0.8; break;
      case 'play': share = c.daylight > 0.3 ? footLevel('homes', c) * (0.4 + 0.6 * warm) : 0; break;
      case 'hut': share = warm * level * (c.daylight > 0.3 ? 1 : 0); break;
      case 'travel': share = 0.1 + 0.75 * level; break;
      case 'angler': share = c.wind > 14 ? 0.1 : 0.45 + 0.35 * level; break;
      case 'beach': share = ramp(13, 21, c.temperature) * level * (c.daylight > 0.3 ? 1 : 0); break;
      case 'grass': share = ramp(12, 20, c.temperature) * level * (c.daylight > 0.3 ? 0.8 : 0); break;
    }
    // Some places are full and some are empty: the random value moves the share.
    const n = s.slots.length * share * (0.45 + 1.1 * r);
    const all = Math.min(s.slots.length, Math.floor(n + r));
    return s.kitchen && c.rain <= 0.2 && mealAt(s.kitchen, c.hours, c.weekday) ? Math.max(3, all) : all;
  }

  private make(key: number, kind: SpotKind, place: number, x: number, z: number): Spot {
    return { key, kind, place, x, z, slots: [], things: [], want: 0, have: 0 };
  }

  /** Adds a slot at local coordinates: right and back of a point that looks along yaw. */
  private slot(s: Spot, x: number, z: number, yaw: number, right: number, back: number, turn: number, more: Partial<Slot> = {}): Slot {
    const px = x + Math.cos(yaw) * right - Math.sin(yaw) * back, pz = z + Math.sin(yaw) * right + Math.cos(yaw) * back;
    const slot: Slot = { x: px, y: this.ground.height(px, pz), z: pz, yaw: yaw + turn, stance: 'stand', seat: 0, arms: ['free'], role: 'any', food: 0, foods: SHOP_FOOD, held: null, roam: 0, person: null, ...more };
    s.slots.push(slot);
    return slot;
  }
  private thing(s: Spot, kind: Furniture, x: number, z: number, yaw: number, right: number, back: number, turn: number, colour = 0xffffff): void {
    const px = x + Math.cos(yaw) * right - Math.sin(yaw) * back, pz = z + Math.sin(yaw) * right + Math.cos(yaw) * back;
    s.things.push({ kind, x: px, y: this.ground.height(px, pz), z: pz, yaw: yaw + turn, colour });
  }

  private atPlace(i: number): Spot | null {
    const { places, ways } = this;
    const type = places.type[i]!;
    let x = places.x[i]!, z = places.z[i]!, yaw = places.yaw[i]!;
    // At the stations of the little train on the beach people look at the train, and nobody has a suitcase.
    const kind = type === PLACE.station && onShore(x, z) ? 'sight' : INTEREST[type]!;
    const r = hash2(i, 17), q = hash2(i, 23);
    const shore = onShore(x, z);
    const foods = shore ? SHORE_FOOD : SHOP_FOOD;
    if (['bus', 'bench', 'hut', 'play', 'sight'].includes(kind) && this.ground.height(x, z) < LOWEST_STREET) return null;
    if (kind === 'bus') {
      const s = this.make(i, kind, i, x, z);
      const shelter = type === PLACE.busShelter || r < 0.45;
      const arms: Arms[] = ['phone', 'free', 'phone', 'talk', 'free'];
      if (shelter) for (const at of [2.9, 1.7, 2.3]) this.slot(s, x, z, yaw, at, 0.86, 0, { stance: 'sit', seat: 0.52, arms });
      this.slot(s, x, z, yaw, -0.8, 0.35, 0.3, { arms, food: 0.12, foods });
      this.slot(s, x, z, yaw, -1.7, 0.6, 0.5, { arms });
      this.slot(s, x, z, yaw, 0.7, -0.05, -0.2, { arms });
      this.slot(s, x, z, yaw, -2.5, 0.3, 0.7, { arms, role: 'young' });
      return s;
    }
    if (kind === 'bench') {
      const s = this.make(i, kind, i, x, z);
      const chat = r < 0.5;
      this.slot(s, x, z, yaw, -0.4, 0.02, chat ? 0.3 : 0, { stance: 'sit', seat: 0.47, arms: chat ? ['talk', 'free'] : ['free', 'phone'], food: 0.4, foods, role: r < 0.45 ? 'old' : 'any' });
      this.slot(s, x, z, yaw, 0.4, 0.02, chat ? -0.3 : 0, { stance: 'sit', seat: 0.47, arms: chat ? ['talk', 'free'] : ['phone', 'free'], food: 0.3, foods, role: r < 0.45 ? 'old' : 'any' });
      return s;
    }
    if (kind === 'hut') {
      if (r > 0.5) return null;
      const s = this.make(i, kind, i, x, z);
      const colour = CLOTH[i % CLOTH.length]!;
      for (const at of [-0.5, 0.5]) {
        this.thing(s, 'deckchair', x, z, yaw, at, -2.3, 0, colour);
        this.slot(s, x, z, yaw, at, -2.15, 0, { stance: 'sit', seat: 0.36, arms: ['free', 'phone'], food: 0.35, foods: SHORE_FOOD, role: r < 0.3 ? 'old' : 'any' });
      }
      return s;
    }
    if (kind === 'play') {
      const s = this.make(i, kind, i, x, z);
      for (let k = 0; k < 5; k++) this.slot(s, x, z, yaw, Math.sin(k * 2.4) * 4, Math.cos(k * 2.4) * 4, k, { role: 'child', roam: 7 });
      this.slot(s, x, z, yaw, 7.5, 1, -1.6, { role: 'parent', arms: ['phone', 'free', 'talk'] });
      this.slot(s, x, z, yaw, 7.6, 2.1, -1.4, { role: 'parent', arms: ['talk', 'drink'], held: 'cup' });
      return s;
    }
    if (kind === 'sight') {
      const s = this.make(i, kind, i, x, z);
      const far = type === PLACE.statue ? 3.2 : 1.2;
      for (let k = 0; k < 4; k++) {
        const a = (k - 1.5) * 0.45;
        this.slot(s, x, z, yaw, Math.sin(a) * far * 1.5 + (k - 1.5) * 0.4, -Math.cos(a) * far, type === PLACE.statue ? Math.PI + a * 0.8 : a, { role: 'tourist', arms: k & 1 ? ['photo', 'free', 'point'] : ['talk', 'free', 'photo'], food: 0.3, foods });
      }
      return s;
    }
    if (kind === 'pub') {
      const kitchen = kitchenAt(x, z, 40);
      if (kitchen) return this.terrace(i, x, z, kitchen);
      if (SHUT.some(([a, b]) => Math.hypot(a - x, b - z) < 40)) return null;
    }
    // The others stand at the front of a building: find the pavement there.
    const at = ways.nearest(x, z, kind === 'travel' ? 45 : 26);
    if (!at) return null;
    const e = at.edge;
    const foot = ways.isFoot(e);
    const cls = ways.roads.cls[e]!;
    const wide = foot ? ways.roads.width[e]! / 2 : cls <= ROAD.secondary ? 2.6 : cls === ROAD.tertiary ? 2.2 : 1.9;
    if (!foot && cls === ROAD.service && kind !== 'travel') return null;
    const line: number[] = [];
    // The wall of the building, or the nearest free place in front of it.
    const inner = foot ? at.side * Math.max(0.5, wide - 0.5) : ways.offset(e, at.side, 1), outer = foot ? 0 : ways.offset(e, at.side, 0);
    let open = false;
    for (let k = 0; k <= 2 && !open; k++) {
      line.length = 0;
      ways.trace(e, inner + ((outer - inner) * k) / 2, at.at, at.at, line);
      x = line[0]!;
      z = line[1]!;
      open = this.ground.free(x, z);
    }
    if (!open) return null;
    const p = this.along(e, at.at);
    // Look at the road.
    const out = Math.atan2(p.tz * at.side, -(-p.tx * at.side));
    yaw = Math.atan2(Math.sin(out), Math.cos(out));
    const s = this.make(i, kind, i, x, z);
    if (kind === 'queue') {
      const ice = type === PLACE.iceCream;
      const list = ice ? (['ice cream'] as const) : foods;
      // The queue stands along the wall, one behind the other.
      for (let k = 0; k < 3; k++) this.slot(s, x, z, yaw, 0.6 + k * 0.85, 0.08 * Math.sin(k * 3), -Math.PI / 2, { arms: ['phone', 'free', 'talk'] });
      for (let k = 0; k < 2; k++) this.slot(s, x, z, yaw, -1.1 - k * 0.8, -0.35 + k * 0.1, k ? -1.4 : 1.5, { arms: ['free'], food: 1, foods: list, role: q < 0.4 ? 'young' : 'any' });
      return s;
    }
    if (kind === 'cafe') {
      if (wide < 2.3 || (type === PLACE.restaurant && r > 0.45)) return null;
      for (let k = 0; k < 2; k++) {
        const c = -1.3 + k * 2.6;
        this.thing(s, 'table', x, z, yaw, c, 0.05, 0);
        for (const side of [-1, 1]) {
          this.thing(s, 'chair', x, z, yaw, c + side * 0.68, 0.05, -side * Math.PI / 2);
          this.slot(s, x, z, yaw, c + side * 0.66, 0.05, -side * Math.PI / 2, { stance: 'sit', seat: 0.46, arms: ['talk', 'drink', 'free'], held: 'cup', food: 0.34, foods: ['sandwich', 'burger', 'chips', 'doughnut'] });
        }
      }
      return s;
    }
    if (kind === 'pub') {
      for (let k = 0; k < 5; k++) {
        const a = k * 1.35;
        this.slot(s, x, z, yaw, -1.4 + Math.sin(a) * 0.75 + (k > 2 ? 2.6 : 0), Math.cos(a) * 0.5 - 0.3, Math.PI + Math.atan2(Math.sin(a), Math.cos(a)), { arms: ['talk', 'drink', 'laugh'], held: 'pint', food: 0.14, foods: NIGHT_FOOD });
      }
      return s;
    }
    for (let k = 0; k < 6; k++) this.slot(s, x, z, yaw, -3.5 + k * 1.35 + hash2(i, k) * 0.4, hash2(i, k + 9) * 0.5 - 0.3, (hash2(i, k + 5) - 0.5) * 2, { arms: ['phone', 'free', 'talk'], food: 0.16, foods });
    for (let k = 0; k < 3; k++) if (hash2(i, k + 40) < 0.7) this.thing(s, 'suitcase', x, z, yaw, -3.1 + k * 2.7, 0.2, 0, CLOTH[(i + k) % CLOTH.length]);
    return s;
  }

  /** Tables outside a pub with a kitchen, on the nearest free and level ground that is no street. */
  private terrace(i: number, x: number, z: number, kitchen: Kitchen): Spot | null {
    const { ground, ways } = this;
    for (let far = 6; far <= 46; far += 2) {
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12, px = x + Math.sin(a) * far, pz = z - Math.cos(a) * far;
        // The long side looks at the pub.
        const yaw = a + Math.PI, y = ground.height(px, pz), cos = Math.cos(yaw), sin = Math.sin(yaw);
        if (!AROUND.every(([right, back]) => {
          const qx = px + cos * right - sin * back, qz = pz + sin * right + cos * back;
          if (!TERRACE.includes(ground.type(qx, qz)) || !ground.free(qx, qz, 0.9) || Math.abs(ground.height(qx, qz) - y) > 0.3) return false;
          // Not on a road or its pavement, and no footpath leads through the chairs.
          const way = ways.nearest(qx, qz, 9);
          return !way || way.distance > ways.roads.width[way.edge]! / 2 + (ways.isFoot(way.edge) ? 1 : 2.6);
        })) continue;
        const s: Spot = { ...this.make(i, 'pub', i, px, pz), kitchen };
        for (let t = -1; t <= 1; t++) {
          const c = t * 2.6;
          this.thing(s, 'table', px, pz, yaw, c, 0, 0);
          for (const side of [-1, 1]) {
            this.thing(s, 'chair', px, pz, yaw, c + side * 0.68, 0, -side * Math.PI / 2);
            this.slot(s, px, pz, yaw, c + side * 0.66, 0, -side * Math.PI / 2, { stance: 'sit', seat: 0.46, arms: ['talk', 'drink', 'laugh'], held: 'pint', kitchen });
          }
        }
        for (let t = 0; t < 2; t++) this.slot(s, px, pz, yaw, -1.3 + t * 2.6 + (t - 0.5) * 0.5, -1.5, Math.PI + (t - 0.5), { arms: ['talk', 'laugh', 'drink'], held: 'pint', kitchen });
        return s;
      }
    }
    return null;
  }

  private along(e: number, at: number): { tx: number; tz: number } {
    const line: number[] = [];
    const l = this.ways.lengthOf(e);
    const a = Math.max(0, at - 1), b = Math.min(l, at + 1);
    this.ways.trace(e, 0, a, b, line);
    const n = line.length - 3;
    const dx = line[n]! - line[0]!, dz = line[n + 1]! - line[1]!, d = Math.hypot(dx, dz) || 1;
    return { tx: dx / d, tz: dz / d };
  }

  private angler(i: number): Spot | null {
    const a = this.anglers[i]!;
    const s = this.make(100_000 + i, 'angler', -1, a.x, a.z);
    this.slot(s, a.x, a.z, a.yaw, 0, 0, 0, { arms: ['fish'], held: 'rod', role: 'angler' });
    if (hash2(i, 5) < 0.3) this.slot(s, a.x, a.z, a.yaw, 1.1, 0.3, -0.2, { arms: ['free', 'drink'], held: 'cup', role: 'any', food: 0.4, foods: SHORE_FOOD });
    return s;
  }

  /** A group on the beach or on the grass. */
  private patch(key: number, x: number, z: number): Spot | null {
    const { ground } = this;
    const type = ground.type(x, z);
    const beach = type === GROUND.shingle || type === GROUND.sand;
    if (!beach && type !== GROUND.grass) return null;
    const y = ground.height(x, z);
    if (beach ? y < ground.tide() + 0.7 : !onCommon(x, z) || y < 1) return null;
    // Not on a slope.
    if (Math.abs(ground.height(x + 2, z) - y) > 0.35 || Math.abs(ground.height(x, z + 2) - y) > 0.35) return null;
    if (ground.type(x + 2.5, z) !== type || ground.type(x - 2.5, z) !== type || ground.type(x, z + 2.5) !== type) return null;
    const s = this.make(key, beach ? 'beach' : 'grass', -1, x, z);
    const r = hash2(key, 3), yaw = beach ? Math.PI + (hash2(key, 4) - 0.5) * 0.9 : hash2(key, 4) * 6.28;
    const colour = CLOTH[Math.floor(hash2(key, 6) * CLOTH.length)]!;
    if (r < 0.2) {
      // Children play, a parent watches.
      for (let k = 0; k < 3; k++) this.slot(s, x, z, yaw, k * 1.4 - 1.4, -2, k, { role: 'child', roam: 4.5 });
      this.thing(s, 'towel', x, z, yaw, 0, 2.2, 0, colour);
      this.slot(s, x, z, yaw, 0, 2.0, 0, { stance: 'floor', arms: ['free', 'phone'], role: 'parent', food: 0.5, foods: SHORE_FOOD });
      return s;
    }
    for (let k = 0; k < (r < 0.75 ? 2 : 3); k++) {
      const at = k * 1.05 - 0.6;
      this.thing(s, 'towel', x, z, yaw, at, 0, 0, k ? CLOTH[(key + k) % CLOTH.length] : colour);
      const lies = beach && hash2(key, k + 20) < 0.35;
      this.slot(s, x, z, yaw, at, lies ? 0.1 : 0.3, 0, { stance: lies ? 'lie' : 'floor', arms: lies ? ['free'] : ['talk', 'free', 'phone'], food: lies ? 0 : 0.45, foods: SHORE_FOOD });
    }
    return s;
  }
}
