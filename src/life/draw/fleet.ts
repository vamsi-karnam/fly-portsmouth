/** Draws all vehicles: moving and parked. It also knows where every roof is now, for the bird. */
import { Group, Vector3, type Camera } from 'three';
import type { Carrier } from '../../core/contracts';
import { KINDS, type VehicleKind } from '../sim/kinds';
import { hash2 } from '../../core/rng';
import type { Parked, Parking, Row } from '../sim/parking';
import { wrapAngle } from '../sim/path';
import type { Pose, Vehicle } from '../sim/traffic';
import { Batch } from './batch';
import { Blinds } from './blinds';
import { beamDecals, shadowDecals, type Decals } from './decals';
import { LampGlow } from './glow';
import { LAMP } from './material';
import { apply, box, pushOut } from './solid';
import { lampPlaces, parkedScooter, vehicleModel, type Detail, type ModelKind } from './vehicle-shapes';

const MOST_PARKED = 860;
/** So many of them in car parks. Large ones would leave no car for the streets around them. */
const MOST_IN_PARKS = 300;
const MODELS: ModelKind[] = ['hatch', 'saloon', 'suv', 'estate', 'taxi', 'van', 'ambulance', 'lorry', 'artic', 'trailer', 'bus', 'doubledecker', 'motorcycle', 'bicycle', 'escooter', 'ebike'];
const DETAILS = [0, 1, 2] as const;
const PARKED: ModelKind[] = ['hatch', 'saloon', 'suv', 'estate', 'van', 'bus', 'doubledecker'];
export const CLOTHES = [0x2b4a6b, 0x7a2f2f, 0x33513f, 0x23262b, 0x8a8378, 0xc9b79a, 0x4d4a66, 0xb8432f, 0xd8d8d2, 0x1f5f74, 0xc79a2e, 0x5b3a55];
/** Plain colours of the buses, close to those of the city: white with lilac or purple, and a dark blue one. */
const LIVERY: [number, number][] = [[0xe8e6e4, 0x5b2f7c], [0xe4e3e6, 0x8d6bb0], [0x23356f, 0xdfe3ea]];

/** Where a vehicle is drawn now. */
export interface Drawn extends Pose {
  roll: number;
  readonly half: { x: number; z: number };
}

export class View implements Drawn, Carrier {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  speed = 0;
  gone = false;
  solid = -1;
  tail = -1;
  glass = -1;
  level: Detail = 0;
  dive = 0;
  readonly id: number;
  readonly kind: Carrier['kind'];
  readonly half: { x: number; z: number };

  constructor(public vehicle: Vehicle | null, readonly parked: Parked | null, readonly model: VehicleKind) {
    const info = KINDS[model];
    this.id = vehicle ? vehicle.id : parked!.id;
    this.kind = info.carrier ?? 'car';
    this.half = info.roof ? { x: info.roof[1], z: info.roof[2] } : { x: 0.2, z: 0.2 };
    if (parked) {
      this.x = parked.x;
      this.y = parked.y;
      this.z = parked.z;
      this.yaw = parked.yaw;
      this.pitch = parked.pitch;
    }
  }

  /** Middle of the roof, with the pitch and the lean of the body. */
  roof(out: Vector3): { yaw: number; speed: number } | false {
    const roof = KINDS[this.model].roof;
    if (this.gone || !roof) return false;
    roofPoint(this, roof[0], roof[3] - KINDS[this.model].length / 2, out);
    answer.yaw = this.yaw;
    answer.speed = this.speed;
    return answer;
  }
}
const answer = { yaw: 0, speed: 0 };

/** World position of a point on the middle line of a body: "up" above and "back" behind its origin. */
export function roofPoint(v: Drawn, up: number, back: number, out: Vector3): void {
  // Local (0, up, back) turned by lean, pitch and yaw.
  const x = Math.sin(v.roll) * up, y = Math.cos(v.roll) * up;
  const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const y2 = y * cp - back * sp, z2 = y * sp + back * cp;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  out.set(v.x + x * c - z2 * s, v.y + y2, v.z + x * s + z2 * c);
}

export class Fleet {
  readonly group = new Group();
  readonly shadows: Decals;
  readonly glow: LampGlow;
  private readonly blinds = new Blinds();
  readonly views = new Map<Vehicle, View>();
  readonly standing: View[] = [];
  private readonly beams: Decals;
  private readonly rows = new Map<Row, View[]>();
  private readonly list: Row[] = [];
  private readonly solidOf = new Map<ModelKind, number>();
  private readonly glassOf = new Map<ModelKind, number>();
  private readonly stillOf = new Map<ModelKind, number>();
  private readonly lamps = new Map<ModelKind, ReturnType<typeof lampPlaces>>();
  private rowsAt = new Vector3(Infinity, 0, 0);
  private frame = 0;

  /** For up to "most" moving vehicles. Makes one model after the other. */
  static *make(most: number): Generator<void, Fleet> {
    const models: ReturnType<typeof vehicleModel>[][] = [];
    for (const k of MODELS) {
      const details: ReturnType<typeof vehicleModel>[] = [];
      for (const d of DETAILS) {
        details.push(vehicleModel(k, d));
        yield;
      }
      models.push(details);
    }
    const windows = MODELS.filter((_, i) => models[i]![2]!.glass);
    const solid = yield* Batch.make('vehicles', most * 2 + 8, models.flatMap((m) => m.map((d) => () => d.solid)));
    const glass = yield* Batch.make('vehicle windows', 72, windows.map((k) => () => models[MODELS.indexOf(k)]![2]!.glass!), true);
    const still = yield* Batch.make('parked vehicles', MOST_PARKED + 220, [
      ...PARKED.flatMap((k) => models[MODELS.indexOf(k)]!.map((d) => () => d.solid)), ...DETAILS.map((d) => () => parkedScooter(d)),
    ]);
    return new Fleet(most, windows, solid, glass, still);
  }

  private constructor(most: number, windows: readonly ModelKind[], private readonly solid: Batch, private readonly glass: Batch, private readonly still: Batch) {
    MODELS.forEach((k, i) => {
      this.solidOf.set(k, i * 3);
      this.lamps.set(k, lampPlaces(k));
    });
    windows.forEach((k, n) => this.glassOf.set(k, n));
    PARKED.forEach((k, i) => this.stillOf.set(k, i * 3));
    this.stillOf.set('escooter', PARKED.length * 3);
    this.shadows = shadowDecals(700);
    this.beams = beamDecals(most + 4);
    this.glow = new LampGlow(most * 6 + 160);
    this.group.add(this.solid.mesh, this.still.mesh, this.glass.mesh, this.shadows.mesh, this.beams.mesh, this.glow.points, this.blinds.mesh);
  }

  view(v: Vehicle): View | undefined {
    return this.views.get(v);
  }

  /** The vehicle goes on in the streets of another area with another number. Its picture stays. */
  hand(v: Vehicle, to: Vehicle): void {
    const view = this.views.get(v);
    if (!view) return;
    this.views.delete(v);
    view.vehicle = to;
    this.views.set(to, view);
  }

  drop(v: Vehicle): void {
    const view = this.views.get(v);
    if (!view) return;
    view.gone = true;
    this.solid.remove(view.solid);
    if (view.tail >= 0) this.solid.remove(view.tail);
    if (view.glass >= 0) this.glass.remove(view.glass);
    this.views.delete(v);
  }

  private make(v: Vehicle): View {
    const view = new View(v, null, v.kind);
    const { solid } = this;
    const skin = tone(v.driver);
    view.solid = solid.add(this.solidOf.get(v.kind)!);
    const bus = v.info.carrier === 'bus';
    const livery = LIVERY[v.driver % LIVERY.length]!;
    const work = v.kind === 'lorry' || v.kind === 'artic';
    const paint = bus ? livery[0] : v.kind === 'taxi' ? (v.driver % 4 ? 0xeceded : 0xb9bdc0) : v.kind === 'van' && v.driver % 5 < 3 ? 0xe9eae8 : v.paint;
    const cloth = bus ? livery[1] : work ? [0xb5382a, 0x24456f, 0x2f6b4a, 0xd98a26][v.driver % 4]! : CLOTHES[v.driver % CLOTHES.length]!;
    solid.colour(view.solid, 1, paint, 0);
    solid.colour(view.solid, 2, cloth, skin);
    if (v.info.trailer) {
      view.tail = solid.add(this.solidOf.get('trailer')!);
      solid.colour(view.tail, 1, 0xffffff, 0);
      solid.colour(view.tail, 2, [0x24456f, 0x8a2020, 0x2f5a45, 0x3c4146][(v.driver >> 3) % 4]!, 0);
    }
    this.views.set(v, view);
    return view;
  }

  /** k = position between the last two steps of the simulation, 0 to 1. */
  update(vehicles: readonly Vehicle[], k: number, dt: number, camera: Camera, lit: boolean, beam: number, near: number): void {
    const { solid, glass, shadows, beams, glow } = this;
    this.frame++;
    shadows.begin();
    beams.begin();
    glow.begin();
    this.blinds.begin();
    const eye = camera.position;
    for (const v of vehicles) {
      const view = this.views.get(v) ?? this.make(v);
      const p = v.pose, q = v.last;
      view.x = q.x + (p.x - q.x) * k;
      view.y = q.y + (p.y - q.y) * k;
      view.z = q.z + (p.z - q.z) * k;
      const turn = wrapAngle(p.yaw - q.yaw);
      view.yaw = q.yaw + turn * k;
      view.speed = v.v;
      // The nose goes down when the brakes work, and two-wheelers lean into the bend.
      const ease = 1 - Math.exp(-dt * 6);
      view.dive += (Math.max(-1, Math.min(1, v.a * 0.18)) * 0.02 - view.dive) * ease;
      const force = (turn * 30 * v.v) / 9.8;
      const lean = v.info.carrier ? -force * 0.05 : Math.max(-0.6, Math.min(0.6, force));
      view.roll += (lean - view.roll) * ease;
      view.pitch = q.pitch + (p.pitch - q.pitch) * k + (v.info.carrier ? view.dive : 0);
      const far = Math.hypot(view.x - eye.x, view.y - eye.y, view.z - eye.z);
      view.level = level(view.level, far, near);
      solid.shape(view.solid, this.solidOf.get(v.kind)! + view.level);
      solid.place(view.solid, view.x, view.y, view.z, view.yaw, view.pitch, view.roll);
      const bits = (lit ? LAMP.on : 0) | (v.braking ? LAMP.brake : 0) | (v.indicator === -1 || v.indicator === 2 ? LAMP.left : 0) | (v.indicator >= 1 ? LAMP.right : 0);
      const seed = (v.driver % 997) / 997;
      solid.put(view.solid, 0, v.rolled - v.v * (1 - k) / 30, v.steer * 0.75, bits, seed);
      const o = (view.solid * 6 + 1) * 4 + 3;
      solid.data[o] = v.shown;
      if (view.tail >= 0) {
        const a = v.tail, b = v.tailLast;
        solid.shape(view.tail, this.solidOf.get('trailer')! + view.level);
        solid.place(view.tail, b.x + (a.x - b.x) * k, b.y + (a.y - b.y) * k, b.z + (a.z - b.z) * k, b.yaw + wrapAngle(a.yaw - b.yaw) * k, a.pitch, 0);
        solid.put(view.tail, 0, v.rolled, 0, bits, seed);
        solid.data[(view.tail * 6 + 1) * 4 + 3] = v.shown;
        shadows.add(a.x, a.y, a.z, a.yaw, 1.45, 6.5, 0.6 * v.shown, 1);
      }
      this.window(view, v.kind, seed, v.shown);
      const { width, length } = v.info;
      if (far < 220) shadows.add(view.x, view.y, view.z, view.yaw, width / 2 + 0.2, length / 2 + 0.16, (width < 1 ? 0.4 : 0.66) * v.shown, width < 1 ? 0 : 1);
      if (v.line && far < 110) this.blinds.put(v, (out, up, back) => roofPoint(view, up, back, out), view.yaw);
      if (beam > 0.02 && far < 900) this.light(view, v, seed, beam, far);
    }
    this.levels(eye, near);
    for (const view of this.standing) {
      const d = Math.hypot(view.x - eye.x, view.z - eye.z);
      if (d < 130 && view.model !== 'escooter') shadows.add(view.x, view.y, view.z, view.yaw, KINDS[view.model].width / 2 + 0.2, KINDS[view.model].length / 2 + 0.16, 0.66, 1);
    }
    solid.flush();
    glass.flush();
    this.still.flush();
    beams.end();
    this.blinds.end();
  }

  /** The caller adds the shadows of people and the lamps of boats between update() and this. */
  finish(): void {
    this.shadows.end();
    this.glow.end();
  }

  private window(view: View, kind: VehicleKind, seed: number, shown: number): void {
    const { glass } = this;
    const shape = this.glassOf.get(kind);
    const want = view.level === 2 && shape !== undefined;
    if (want && view.glass < 0) {
      view.glass = glass.add(shape);
      if (view.glass >= 0) glass.colour(view.glass, 1, 0xffffff, shown);
    } else if (!want && view.glass >= 0) {
      glass.remove(view.glass);
      view.glass = -1;
    }
    if (view.glass < 0) return;
    glass.place(view.glass, view.x, view.y, view.z, view.yaw, view.pitch, view.roll);
    glass.put(view.glass, 0, 0, 0, 0, seed);
    glass.data[(view.glass * 6 + 1) * 4 + 3] = shown;
  }

  private light(view: View, v: Vehicle, seed: number, beam: number, far: number): void {
    const l = this.lamps.get(v.kind)!;
    const sin = Math.sin(view.yaw), cos = Math.cos(view.yaw);
    const { glow, beams } = this;
    const at = (x: number, z: number, y: number, yaw: number, r: number, g: number, b: number, size: number) => glow.add(view.x + cos * x - sin * z, view.y + y, view.z + sin * x + cos * z, yaw, r, g, b, size);
    const power = beam * v.shown;
    const slim = v.info.width < 1;
    // Some drivers have the blue-white lamps of new cars.
    const cool = seed > 0.55 ? 1 : 0;
    const h = slim ? 0.5 : 1.35;
    for (const side of l.x ? [-1, 1] : [0]) at(l.x * side, l.front - 0.06, l.y, view.yaw, power, power * (0.88 + 0.08 * cool), power * (0.68 + 0.28 * cool), h);
    const red = (v.braking ? 1 : 0.42) * power;
    if (view.tail < 0) for (const side of l.rearX ? [-1, 1] : [0]) at(l.rearX * side, l.back + 0.06, l.rearY, view.yaw + Math.PI, red, red * 0.05, red * 0.03, (slim ? 0.35 : 0.7) * (v.braking ? 1.35 : 1));
    if (far > 260) return;
    const reach = slim ? 4 : 8.5;
    beams.add(view.x + sin * (-l.front + reach), view.y, view.z - cos * (-l.front + reach), view.yaw, slim ? 1.6 : 4.4, reach, power * (slim ? 0.5 : 1), l.x * 2);
  }

  // ---------------------------------------------------------------- parked

  /**
   * Brings the rows near a place, a few in each call: the nearest rows first, until the batch is full. Returns true
   * when all are there.
   */
  park(parkings: readonly Parking[], x: number, z: number, radius: number, streets: number, parks: number): boolean {
    let news = this.parkings !== parkings.length;
    if ((this.frame & 31) === 0) for (const p of parkings) news = p.news() || news;
    if (Math.hypot(x - this.rowsAt.x, z - this.rowsAt.z) > 30 || this.rowsAt.y !== radius || news) {
      this.parkings = parkings.length;
      this.rowsAt.set(x, radius, z);
      this.list.length = 0;
      for (const p of parkings) if (p.ready) p.near(x, z, radius, this.list);
      const far = (r: Row) => Math.hypot(r.x - x, r.z - z) - r.radius;
      this.list.sort((p, q) => far(p) - far(q));
      this.wanted.clear();
      this.next = 0;
      this.sum = this.inParks = 0;
    }
    for (let made = 0; made < 3 && this.next < this.list.length; ) {
      const row = this.list[this.next++]!;
      if (!row.cars) made++;
      const cars = row.of.fill(row, streets, parks);
      if (this.sum + cars.length > MOST_PARKED) {
        this.next = this.list.length;
        break;
      }
      if (!row.ring || this.inParks < MOST_IN_PARKS) {
        this.sum += cars.length;
        if (row.ring) this.inParks += cars.length;
        this.wanted.add(row);
      }
      if (this.next === this.list.length || (this.next & 15) === 0) this.fit();
    }
    if (this.next < this.list.length) return false;
    this.fit();
    return true;
  }
  private parkings = 0;
  private readonly wanted = new Set<Row>();
  private next = 0;
  private sum = 0;
  private inParks = 0;

  /** Removes the rows that are not wanted now, then shows the new ones. */
  private fit(): void {
    const complete = this.next >= this.list.length;
    if (complete) {
      for (const [row, views] of this.rows) {
        if (this.wanted.has(row) || (this.keep && views.includes(this.keep))) continue;
        for (const view of views) {
          view.gone = true;
          this.still.remove(view.solid);
          if (view.glass >= 0) this.glass.remove(view.glass);
          this.standing.splice(this.standing.indexOf(view), 1);
        }
        this.rows.delete(row);
      }
    }
    for (const row of this.wanted) {
      if (this.rows.has(row)) continue;
      const views: View[] = [];
      for (const car of row.cars!) {
        const view = this.stand(car);
        if (view) views.push(view);
      }
      this.rows.set(row, views);
    }
  }

  /** The parked car below the bird: it stays while the bird is on it. */
  keep: View | null = null;

  stand(car: Parked): View | null {
    const { still } = this;
    const view = new View(null, car, car.kind);
    view.solid = still.add(this.stillOf.get(car.kind)!);
    if (view.solid < 0) return null;
    still.place(view.solid, car.x, car.y, car.z, car.yaw, car.pitch, 0);
    still.put(view.solid, 0, car.seed * 5, (hash2(car.id, 4) - 0.5) * (car.seed > 0.7 ? 0.7 : 0), LAMP.parked, car.seed);
    const bus = KINDS[car.kind].carrier === 'bus' ? LIVERY[car.id % LIVERY.length]! : null;
    still.colour(view.solid, 1, bus?.[0] ?? car.paint, 1);
    still.colour(view.solid, 2, bus?.[1] ?? 0xffffff, 0);
    this.standing.push(view);
    return view;
  }

  /** Detail of the parked cars. A part of the list in each frame is enough. */
  private levels(eye: Vector3, near: number): void {
    const { standing, still } = this;
    const parts = 6;
    for (let i = this.frame % parts; i < standing.length; i += parts) {
      const view = standing[i]!;
      const far = Math.hypot(view.x - eye.x, view.y - eye.y, view.z - eye.z);
      view.level = level(view.level, far, near);
      still.shape(view.solid, this.stillOf.get(view.model)! + view.level);
      if (view.model !== 'escooter') this.window(view, view.model, 0.5, 1);
    }
  }

  // ---------------------------------------------------------------- roofs

  /** The vehicle with its roof at this place, at or below maxY, and the height of the roof there. */
  roofAt(x: number, z: number, maxY: number): View | null {
    let best: View | null = null;
    let top = -Infinity;
    const test = (v: View) => {
      const dx = x - v.x, dz = z - v.z;
      if (dx * dx + dz * dz > 110) return;
      const roof = KINDS[v.model].roof;
      if (!roof) return;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      const side = dx * c + dz * s, back = -dx * s + dz * c - (roof[3] - KINDS[v.model].length / 2);
      if (Math.abs(side) > roof[1] + 0.12 || Math.abs(back) > roof[2] + 0.12) return;
      const y = v.y + roof[0] - Math.sin(v.pitch) * (dx * -s + dz * c);
      if (y > maxY || y <= top) return;
      top = y;
      best = v;
    };
    for (const v of this.views.values()) if (v.vehicle!.shown > 0.4) test(v);
    for (const v of this.standing) test(v);
    this.roofY = top;
    return best;
  }
  roofY = 0;

  /** Walls of buses, lorries and vans. A car is so low that the bird always passes above it. */
  collide(at: Vector3, radius: number, normal: Vector3): boolean {
    let contact = false;
    const test = (v: View) => {
      const { height, width, length } = KINDS[v.model];
      if (height < 2 || width < 1 || (v.vehicle && v.vehicle.shown < 0.4)) return;
      const dx = at.x - v.x, dz = at.z - v.z, reach = length / 2 + 1 + radius;
      if (dx * dx + dz * dz > reach * reach) return;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      box.side = dx * c + dz * s;
      box.along = -dx * s + dz * c;
      box.up = at.y - v.y + Math.sin(v.pitch) * box.along;
      if (pushOut(box, radius, width / 2, -length / 2, length / 2, -0.5, height)) contact = apply(at, normal, box, s, c);
    };
    for (const v of this.views.values()) test(v);
    for (const v of this.standing) test(v);
    return contact;
  }

  /** Is a vehicle, high or low, in the way of feet at the height y? A roof or a kerb that they can step on is not. */
  touches(x: number, z: number, y: number, room: number): boolean {
    const test = (v: View): boolean => {
      const { height, width, length } = KINDS[v.model], dx = x - v.x, dz = z - v.z;
      if (width < 1 || (v.vehicle && v.vehicle.shown < 0.4) || Math.abs(dx) + Math.abs(dz) > length + 3) return false;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      return Math.abs(dx * c + dz * s) < width / 2 + room && Math.abs(-dx * s + dz * c) < length / 2 + room && y > v.y - 1 && y < v.y + height - 0.4;
    };
    for (const v of this.views.values()) if (test(v)) return true;
    return this.standing.some(test);
  }
}

const level = (now: Detail, far: number, near: number): Detail => {
  const a = near * (now === 2 ? 1.1 : 1), b = near * 4 * (now === 0 ? 1 : 1.1);
  return far < a ? 2 : far < b ? 1 : 0;
};
/** Skin tones by the 2021 census of the city: about 85 % light. */
export const tone = (seed: number): number => {
  const h = hash2(seed, 91);
  return h < 0.84 ? h * 0.22 : 0.35 + (h - 0.84) * 3.9;
};
