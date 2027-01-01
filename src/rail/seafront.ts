/**
 * The small seafront railway of Hayling Island: one train that runs along the beach on the days and at the times of its timetable.
 * Loaded when the gull comes near the island. See seafront-times.ts (when), seafront-line.ts (where) and seafront-track.ts (the ground).
 *
 * Real: the track, the stops, the shed, the gauge, the days and the departures. Modelled: a trip of 12 minutes, from which the speed
 * follows, 40 seconds at the stop on the way, and the movements from and to the shed. Invented: the look of the train, who is on board,
 * and that the engine stays at the eastern end. It pulls to Eastoke and pushes to Beachlands, where the map shows no track around a train.
 */
import { Group, Vector3 } from 'three';
import type { CityStore } from '../core/city';
import type { Carrier, GameContext, SoundSource, SurfaceHit } from '../core/contracts';
import { hash2 } from '../core/rng';
import { Batch } from '../life/draw/batch';
import { bodyShape, type BodyKind } from '../life/draw/people-shapes';
import { Figure } from '../life/draw/pose';
import { apply, box, pushOut } from '../life/draw/solid';
import { wallClock } from '../life/sim/boats';
import type { World } from '../world';
import { inSteps } from './line';
import { findLine, type Way } from './seafront-line';
import { BENCHES, CAR, carriage, CARS, DRIVER, engine, FLOOR, HALF_WIDTH, ROOF, SEAT, TRAIN } from './seafront-shapes';
import { Timetable, type TrainState } from './seafront-times';
import { Track } from './seafront-track';

/** Nothing is drawn or calculated further away than this, metres. */
const SEEN = { high: 1150, medium: 900, low: 600 } as const, FADE = 120, FINE = 130, PEOPLE = 220;
/** "Weather permitting": no train starts in a gale. Force 7 begins at 13.9 m/s and force 8 at 17.2 m/s. The limit is an estimate, m/s. */
export const GALE = 15;
/** Colours of the engine, the carriages, their bands and the roofs. They belong to nobody. */
const ENGINE = 0x2f6f93, CARRIAGE = 0x3f7c74, BAND = 0xe9e4d2;
const SUMMER: readonly BodyKind[] = ['manTee', 'womanTee', 'child', 'womanDress', 'lady', 'nan', 'girl', 'manWide', 'ladSummer', 'child'];
const WINTER: readonly BodyKind[] = ['manCoat', 'womanCoat', 'childCoat', 'manBeanie', 'nan', 'oldMan', 'womanMac', 'hooded', 'childCoat'];
const KINDS = [...new Set<BodyKind>([...SUMMER, ...WINTER, 'oldMan', 'warden'])];
const CLOTHES = [0x2b4a6b, 0xb8432f, 0x4b7a5a, 0xe2b64a, 0xd8d8d2, 0x7b4a75, 0x2f7f94, 0xa63f4f, 0xe48fa0, 0x6a7ea8] as const, TROUSERS = [0x2c3443, 0x6b6152, 0x3d4f66, 0x8a8377, 0x4a3d38] as const;
/** Numbers of the shapes in the batch. */
const shapeOf = (car: number, near: boolean) => (car ? 2 : 0) + (near ? 0 : 1), PERSON = 4;
const SEATS = BENCHES.length * 2;
/** The guard sits in the last carriage and looks to the west, because the engine pushes the train on the way to Beachlands. */
const GUARD = { car: CARS.length - 1, seat: SEATS - 1 } as const;

interface Car { x: number; y: number; z: number; yaw: number; pitch: number; half: number }
interface Guest { id: number; car: number; side: number; z: number; look: 1 | -1; kind: BodyKind; scale: number; figure: Figure; seed: number }

export class Seafront {
  readonly group = new Group();
  private batch!: Batch;
  private track!: Track;
  private times!: Timetable;
  private line!: Way;
  private shed!: Way;
  private readonly state: TrainState = { out: false, shed: false, s: 0, v: 0, a: 0, party: -1, seated: 0, left: 0 };
  private readonly cars: Car[] = CARS.map((kind) => ({ x: 0, y: -1000, z: 0, yaw: 0, pitch: 0, half: CAR[kind] / 2 }));
  private readonly slots: number[] = [];
  private readonly guests: Guest[] = [];
  private readonly driver = new Figure();
  private driverSlot = -1;
  private readonly guard = new Figure();
  private guardSlot = -1;
  private party = NaN;
  /** Is the train near enough for the bird? */
  private near = false;
  private clock = NaN;
  /** What the crew decided about the weather of each trip. */
  private readonly decided = new Map<number, boolean>();
  private wind = 0;
  private readonly carriers: Carrier[];
  private readonly hit: SurfaceHit = { y: 0, kind: 'vehicle' };
  private readonly sound = { id: 9_060_000, kind: 'van', pose: { x: 0, y: 0, z: 0 }, v: 0, a: 0 };
  private readonly bell = new Vector3();
  private birds = 0;
  private readonly a = { x: 0, y: 0, z: 0 };
  private readonly b = { x: 0, y: 0, z: 0 };

  constructor() {
    this.group.name = 'seafront train';
    this.group.visible = false;
    this.carriers = this.cars.map((car, k) => ({
      id: 9_060_001 + k, kind: 'bus' as const, half: { x: 0.5, z: car.half - 0.3 },
      roof: (out: Vector3) => {
        if (!this.near) return false;
        out.set(car.x, car.y + ROOF - 0.03, car.z);
        // The engine always looks to the east, so the speed is negative on the way to the west.
        return { yaw: car.yaw, speed: this.state.v };
      },
    }));
  }

  async init(ctx: GameContext, city: CityStore): Promise<boolean> {
    const { world } = ctx, height = (x: number, z: number) => world.groundHeight(x, z), net = findLine(city.roads, city.places, height);
    if (!net) return false;
    this.line = net.line;
    this.shed = net.shed;
    this.times = new Timetable(net, TRAIN / 2);
    this.track = new Track(net, height);
    await inSteps(this.track.build((s) => (world as World).addSolid(s)));
    this.batch = await inSteps(Batch.make('seafront train', CARS.length + 2 + SEATS * (CARS.length - 1), [
      () => engine(true), () => engine(false), () => carriage(true), () => carriage(false), ...KINDS.map((k) => () => bodyShape(k, false)),
    ]));
    for (const [k] of CARS.entries()) this.slots.push(this.batch.add(shapeOf(k, true)));
    this.driverSlot = this.batch.add(PERSON + KINDS.indexOf('oldMan'));
    this.guardSlot = this.batch.add(PERSON + KINDS.indexOf('warden'));
    this.group.add(this.batch.mesh);
    this.makeSolid(ctx.life);
    await (world as World).prepareToDraw(ctx, this.group);
    await (world as World).prepareToDraw(ctx, this.track.group);
    ctx.scene.add(this.track.group, this.group);
    return true;
  }

  /** A crew decides once for each trip and keeps to it, so no train disappears on its way. */
  private readonly runs = (key: number): boolean => {
    let yes = this.decided.get(key);
    if (yes === undefined) this.decided.set(key, (yes = this.wind < GALE));
    return yes;
  };

  /** Metres from a place to the line. It lies almost from the west to the east. */
  static distance(x: number, z: number): number {
    return Math.hypot(Math.max(0, 8485 - x, x - 9950), Math.max(0, 1189 - z, z - 1517));
  }

  update(dt: number, ctx: GameContext): void {
    const { env, camera, quality } = ctx, eye = camera.position, seen = SEEN[quality.level], far = Seafront.distance(eye.x, eye.z) > seen;
    this.track.group.visible = !far;
    const clock = wallClock(env.now, env.hours), last = this.clock;
    this.clock = clock;
    // The player moved the clock: the crew looks at the weather again.
    if (Math.abs(clock - last) > 60) this.decided.clear();
    this.near = false;
    if (far) {
      this.group.visible = false;
      return;
    }
    this.track.update(eye.x, eye.z, quality.level === 'low');
    this.wind = env.wind.length();
    const s = this.times.state(clock, this.runs, this.state);
    let shown = 0;
    if (s.out) {
      this.place(s);
      const c = this.cars[1]!;
      shown = Math.min(1, (seen - Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z)) / FADE);
    }
    this.group.visible = shown > 0;
    if (shown <= 0) return;
    this.near = true;
    this.draw(dt, ctx, s, shown, last);
    this.noise(ctx, s, last);
    this.birds -= dt;
    if (this.birds > 0 || Math.abs(s.v) < 1) return;
    // Birds on the ground fly up before the train, as on the main line.
    this.birds = 0.4;
    const { nature } = ctx.life as { nature?: { wild: { scare(x: number, z: number, radius: number): void } } | null };
    const ahead = this.cars[s.v > 0 ? 0 : CARS.length - 1]!;
    nature?.wild.scare(ahead.x, ahead.z, 5);
  }

  private place(s: TrainState): void {
    const way = s.shed ? this.shed : this.line, { a, b } = this;
    let front = s.s + TRAIN / 2;
    for (const c of this.cars) {
      const middle = front - c.half, wheel = c.half * 0.62;
      way.at(middle + wheel, a);
      way.at(middle - wheel, b);
      c.x = (a.x + b.x) / 2;
      c.y = (a.y + b.y) / 2;
      c.z = (a.z + b.z) / 2;
      c.yaw = Math.atan2(a.x - b.x, b.z - a.z);
      c.pitch = Math.atan2(a.y - b.y, wheel * 2);
      front -= c.half * 2;
    }
  }

  private draw(dt: number, ctx: GameContext, s: TrainState, shown: number, last: number): void {
    const { batch, cars } = this, eye = ctx.camera.position, low = ctx.quality.level === 'low';
    let least = Infinity;
    cars.forEach((c, k) => {
      const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z), id = this.slots[k]!;
      least = Math.min(least, d);
      batch.shape(id, shapeOf(k, d < (low ? 40 : FINE)));
      batch.place(id, c.x, c.y, c.z, c.yaw, c.pitch);
      batch.put(id, 0, s.s % 1000, 0, 0, 0);
      batch.colour(id, 1, k ? CARRIAGE : ENGINE, shown);
      batch.colour(id, 2, BAND, 0);
    });
    if (s.party !== this.party) this.board(s.party, ctx.env.temperatureC);
    const people = least < (low ? 90 : PEOPLE) ? 1 : 0, t = ctx.env.now.getTime() / 1000 % 10_000;
    // After a jump of the clock nobody swings into the new pose.
    const step = Math.abs(this.clock - last) < 5 ? dt : 1;
    this.sit(this.driverSlot, this.driver, cars[0]!, 0, DRIVER.z, 1, DRIVER.floor, DRIVER.seat, 1, 0.4, step, t, people * shown, 0x2f4a66, 0x2c3443, 'handlebar');
    const [z, look] = BENCHES[GUARD.seat >> 1]!;
    this.sit(this.guardSlot, this.guard, cars[GUARD.car]!, 0.32, z, look, FLOOR, SEAT, 1, 0.2, step, t, people * shown, 0x2f4a66, 0x2c3443, 'free');
    for (const [i, g] of this.guests.entries()) {
      // One after the other takes a seat.
      const here = Math.min(1, Math.max(0, s.seated * (this.guests.length + 2) - i));
      this.sit(g.id, g.figure, cars[g.car]!, g.side, g.z, g.look, FLOOR, SEAT, g.scale, g.seed, step, t, people * shown * here, CLOTHES[Math.floor(g.seed * 97) % CLOTHES.length]!, TROUSERS[Math.floor(g.seed * 53) % TROUSERS.length]!, g.seed > 0.93 ? 'photo' : g.seed > 0.8 ? 'point' : g.seed > 0.55 ? 'talk' : 'free');
    }
    batch.flush();
  }

  private sit(id: number, figure: Figure, c: Car, side: number, along: number, look: 1 | -1, floor: number, seat: number, scale: number, seed: number, dt: number, t: number, visible: number, upper: number, lower: number, arms: Parameters<Figure['update']>[2]): void {
    const { batch } = this;
    batch.show(id, visible > 0);
    if (visible <= 0) return;
    figure.update(dt, 'sit', arms, 0, 0, t, scale, seat, Math.sin(t * 0.21 + seed * 30) * 0.5, seed);
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    batch.place(id, c.x + cos * side - sin * along, c.y + floor + figure.sink - along * Math.tan(c.pitch), c.z + sin * side + cos * along, look > 0 ? c.yaw : c.yaw + Math.PI, 0, 0, scale);
    batch.put(id, 0, figure.head, 0, 0, seed);
    batch.colour(id, 1, lower, visible);
    batch.colour(id, 2, upper, seed * 7 % 1 > 0.85 ? 0.7 : (seed * 5) % 0.3);
    figure.write(batch, id);
  }

  /** New people for a trip. The number of the trip decides who they are, so all players see the same. */
  private board(party: number, warmth: number): void {
    const { batch, guests } = this;
    this.party = party;
    for (const g of guests) batch.remove(g.id);
    guests.length = 0;
    if (party < 0) return;
    const day = Math.floor(this.clock / 86_400), kinds = warmth > 15 ? SUMMER : WINTER, busy = (0.35 + 0.45 * hash2(day, party + 40)) * (warmth > 15 ? 1 : 0.6);
    for (let car = 1; car < CARS.length; car++) {
      for (let k = 0; k < SEATS; k++) {
        const luck = hash2(day * 64 + party, car * 100 + k);
        if (luck > busy || (car === GUARD.car && k === GUARD.seat)) continue;
        const seed = hash2(car * 100 + k, day * 64 + party), kind = kinds[Math.floor(seed * 89) % kinds.length]!, [z, look] = BENCHES[k >> 1]!;
        const id = batch.add(PERSON + KINDS.indexOf(kind));
        if (id < 0) return;
        guests.push({ id, car, side: k % 2 ? 0.32 : -0.32, z, look, kind, scale: /child/.test(kind) ? 0.72 : 0.94 + seed * 0.08, figure: new Figure(), seed });
      }
    }
  }

  /** The engine sounds like a small diesel van. Before it starts, its bell rings. */
  private noise(ctx: GameContext, s: TrainState, last: number): void {
    const { sound } = this, c = this.cars[0]!;
    Object.assign(sound.pose, { x: c.x, y: c.y, z: c.z });
    sound.v = Math.abs(s.v);
    sound.a = s.v < 0 ? -s.a : s.a;
    // The main line empties this list in each frame, just before.
    (ctx.life.trains as SoundSource[] | undefined)?.push(sound);
    if (last < s.left && this.clock >= s.left && this.clock - last < 5) ctx.audio.play('bike-bell', this.bell.set(c.x, c.y + 1.3, c.z), 0.9);
  }

  // ---------------------------------------------------------------- the bird

  private find(x: number, z: number, room: number): number {
    if (!this.near) return -1;
    for (let k = 0; k < this.cars.length; k++) {
      const c = this.cars[k]!, dx = x - c.x, dz = z - c.z, s = Math.sin(c.yaw), q = Math.cos(c.yaw);
      box.along = -(dx * s - dz * q);
      box.side = dx * q + dz * s;
      if (Math.abs(box.along) < c.half + room && Math.abs(box.side) < HALF_WIDTH + 0.05 + room) return k;
    }
    return -1;
  }

  surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null {
    const k = this.find(x, z, 0);
    // The low bonnet of the engine is too warm for feet.
    if (k < 0 || (!k && box.along < 0)) return null;
    const c = this.cars[k]!, y = c.y + ROOF - 0.03 - box.along * Math.tan(c.pitch) - Math.max(0, Math.abs(box.side) - 0.35) * 0.25;
    if (y > maxY) return null;
    this.hit.y = y;
    this.hit.carrier = this.carriers[k]!;
    return this.hit;
  }

  collide(at: Vector3, radius: number, normal: Vector3): boolean {
    const k = this.find(at.x, at.z, radius);
    if (k < 0) return false;
    const c = this.cars[k]!, bonnet = !k && box.along < -radius;
    box.up = at.y - c.y;
    // Cars stand close together, so there is no face between two of them.
    if (!pushOut(box, radius, HALF_WIDTH, -c.half, c.half, 0.1, bonnet ? 1.3 : ROOF - 0.03)) return false;
    return apply(at, normal, box, Math.sin(c.yaw), Math.cos(c.yaw));
  }

  /** The bird meets the train in the same way as a train of the main line. */
  private makeSolid({ surfaces }: GameContext['life']): void {
    if (!surfaces) return;
    const { surfaceAt, collide } = surfaces;
    surfaces.surfaceAt = (x: number, z: number, maxY: number): SurfaceHit | null => {
      const a = surfaceAt(x, z, maxY), b = this.surfaceAt(x, z, maxY);
      return !a || (b && b.y > a.y) ? b : a;
    };
    surfaces.collide = (at: Vector3, radius: number, normal: Vector3): boolean => this.collide(at, radius, normal) || (collide?.(at, radius, normal) ?? false);
  }

  /** For the tests and the debug panel: is there a train now, and where? */
  get now(): Readonly<TrainState> {
    return this.state;
  }
}
