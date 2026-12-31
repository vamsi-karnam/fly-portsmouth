/** Draws the trains near the camera, and makes them solid for the bird. */
import { Group, type Vector3 } from 'three';
import type { Carrier, GameContext, SoundSource, SurfaceHit } from '../core/contracts';
import { Batch } from '../life/draw/batch';
import { LampGlow } from '../life/draw/glow';
import { LAMP } from '../life/draw/material';
import { apply, box, pushOut } from '../life/draw/solid';
import { barrierArm, barrierPost, CAR, car, farCar, HALF_WIDTH, openDoors, ROOF, type Body, type End } from './shapes';
import { CAR_LENGTH, UNIT_CARS, stateOf, trainsAt, type State, type Train, type UnitKind } from './timetable';

const BODIES: readonly Body[] = ['express', 'suburban', 'diesel'];
const ENDS: readonly End[] = ['middle', 'front', 'rear', 'joined'];
const FAR_ENDS: readonly End[] = ['middle', 'front', 'rear'];
/** Numbers of the shapes in the batch. */
const near = (body: number, end: number) => body * 4 + end, FAR = 12, DOORS = 15;
export const ARM = 18, POST = 19;

/** Body, its colour, and the colour of the doors and the lower band. General colours, no operator. */
const LOOK: Record<UnitKind, readonly [body: number, first: number, second: number]> = {
  0: [0, 0xe6e9ea, 0x4c6076], 1: [1, 0xdfe3e5, 0x5d7488], 2: [1, 0xeceeea, 0x5f7a66], 3: [2, 0x2f4b3f, 0x9aa39f],
};

/** The nearest car of the train to the camera decides its detail. Metres. */
const FINE = 170, SEEN = 1150, FADE = 170;
const MOST = 190;
/** Outside these places the ground of the game is too rough for the tracks, and far from every station. */
const WEST = -5000, EAST = 6300;
const blank: State = { front: 0, v: 0, a: 0, call: -1, doors: 0, there: 1 };

export interface Car {
  train: Train;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  half: number;
  v: number;
  id: number;
}

interface View {
  slots: number[];
  doors: number[];
  touched: number;
  sound: SoundSource & { pose: { x: number; y: number; z: number }; v: number; a: number };
}

export class Trains {
  readonly group = new Group();
  readonly glow = new LampGlow(32);
  /** Cars near the camera, for the bird and the sounds. */
  readonly cars: Car[] = [];
  /** Trains near the camera with their state now. */
  readonly near: { train: Train; state: State; distance: number; x: number; y: number; z: number }[] = [];
  /** For the ears of the player: each train at its nearest point. */
  readonly sounds: SoundSource[] = [];
  private readonly views = new Map<number, View>();
  private count = 0;
  private frame = 0;
  private readonly a = { x: 0, y: 0, z: 0 };
  private readonly b = { x: 0, y: 0, z: 0 };
  private readonly hit: SurfaceHit = { y: 0, kind: 'vehicle' };
  private readonly carriers = new Map<number, Carrier>();

  static *make(): Generator<void, Trains> {
    const models = [
      ...BODIES.flatMap((body) => ENDS.map((end) => () => car(body, end))),
      ...FAR_ENDS.map((end) => () => farCar(end)),
      ...BODIES.map((body) => () => openDoors(body)),
      barrierArm, barrierPost,
    ];
    return new Trains(yield* Batch.make('trains', MOST, models));
  }

  private constructor(readonly batch: Batch) {
    this.group.name = 'trains';
    this.group.add(batch.mesh, this.glow.points);
  }

  /** Trains that can come into view before the next look at the timetable. */
  private readonly around: Train[] = [];
  private looked = NaN;

  /** Once in a second all trains of the hour, in the other frames only those near the camera. */
  private look(clock: number, x: number, z: number, seen: number): void {
    this.looked = clock;
    this.around.length = 0;
    const { a } = this;
    for (const train of trainsAt(clock)) {
      const { run } = train;
      run.route.at(stateOf(train, clock, blank).front - run.length / 2, a);
      if (Math.hypot(a.x - x, a.z - z) < seen + run.length / 2 + 200) this.around.push(train);
    }
  }

  update(clock: number, ctx: GameContext, side: (route: string, call: string) => number): void {
    const { batch, a, b } = this;
    const eye = ctx.camera.position, low = ctx.quality.level === 'low';
    const seen = low ? 650 : ctx.quality.level === 'medium' ? 900 : SEEN, fine = low ? 45 : FINE;
    this.frame++;
    this.count = 0;
    this.near.length = 0;
    this.sounds.length = 0;
    this.glow.begin();
    if (!(Math.abs(clock - this.looked) < 1)) this.look(clock, eye.x, eye.z, seen);
    for (const train of this.around) {
      const { run } = train, { route, unit, cars } = run;
      const state = stateOf(train, clock, { ...blank });
      // A quick look first: most trains are far away.
      route.at(state.front - run.length / 2, a);
      if (Math.hypot(a.x - eye.x, a.z - eye.z) > seen + run.length / 2 + 30) continue;
      const step = CAR_LENGTH[unit], look = LOOK[unit], group = UNIT_CARS[unit];
      let view = this.views.get(train.id);
      if (!view) this.views.set(train.id, (view = { slots: new Array<number>(cars).fill(-1), doors: new Array<number>(cars).fill(-1), touched: 0, sound: { id: train.id, kind: unit === 3 ? 'dieseltrain' : 'train', pose: { x: 0, y: 0, z: 0 }, v: 0, a: 0 } }));
      view.touched = this.frame;
      const entry = { train, state, distance: Infinity, x: 0, y: 0, z: 0 };
      const door = state.doors > 0 && state.call >= 0 ? side(route.name, run.calls[state.call]!) : 0;
      for (let k = 0; k < cars; k++) {
        const middle = state.front - (k + 0.5) * step;
        const on = middle > -5 && middle < route.length + 5;
        route.at(middle + step * 0.35, a);
        route.at(middle - step * 0.35, b);
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2;
        const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        const shown = on ? Math.min(1, (seen - d) / FADE, (x - WEST) / 80, (EAST - x) / 80, state.there) : 0;
        if (shown <= 0) {
          this.drop(view.slots, k);
          this.drop(view.doors, k);
          continue;
        }
        const yaw = Math.atan2(a.x - b.x, b.z - a.z), pitch = Math.atan2(a.y - b.y, step * 0.7);
        if (d < entry.distance) {
          entry.distance = d;
          entry.x = x;
          entry.y = y;
          entry.z = z;
        }
        // Each unit has a cab at both ends. Only the first and the last cab of the train show lamps.
        const inUnit = k % group, first = inUnit === 0, last = inUnit === group - 1 || k === cars - 1;
        const end = k === 0 ? 1 : k === cars - 1 ? 2 : first || last ? 3 : 0;
        const back = last && !first;
        const sharp = d < fine;
        const shape = sharp ? near(look[0], end) : FAR + (end === 3 ? 0 : end);
        let slot = view.slots[k]!;
        if (slot < 0) slot = view.slots[k] = batch.add(shape);
        if (slot < 0) continue;
        batch.shape(slot, shape);
        const turned = back ? yaw + Math.PI : yaw, scale = sharp ? (step - 0.04) / (CAR[BODIES[look[0]]!] - 0.04) : step - 0.5;
        batch.place(slot, x, y, z, turned, back ? -pitch : pitch, 0, 1, 1, scale);
        batch.put(slot, 0, back ? -(state.front % 1000) : state.front % 1000, 0, end === 3 ? 0 : LAMP.on, k * 0.37);
        batch.colour(slot, 1, look[1], shown);
        batch.colour(slot, 2, look[2], 0);
        if (door && sharp && d < fine * 0.9) {
          let q = view.doors[k]!;
          if (q < 0) q = view.doors[k] = batch.add(DOORS + look[0]);
          if (q >= 0) {
            const flip = door < 0;
            batch.place(q, x, y, z, flip ? yaw + Math.PI : yaw, flip ? -pitch : pitch, 0, 1, 1, scale);
            batch.put(q, 0, 0, 0, LAMP.on, 0);
            batch.colour(q, 1, look[1], state.doors >= 0.5 ? 1 : 0);
            batch.colour(q, 2, look[2], 0);
          }
        } else this.drop(view.doors, k);
        if (d < 260) this.keep(train, k, x, y, z, yaw, pitch, step / 2, state.v);
        if (end === 1 || end === 2) this.lamps(ctx, x, y, z, yaw, step, end === 1, shown);
      }
      if (entry.distance === Infinity) continue;
      this.near.push(entry);
      const { sound } = view;
      Object.assign(sound.pose, { x: entry.x, y: entry.y, z: entry.z });
      sound.v = state.v;
      sound.a = state.a;
      this.sounds.push(sound);
    }
    for (const [id, view] of this.views) {
      if (view.touched === this.frame) continue;
      for (let k = 0; k < view.slots.length; k++) {
        this.drop(view.slots, k);
        this.drop(view.doors, k);
      }
      this.views.delete(id);
    }
    this.cars.length = this.count;
  }

  /** Sends the frame to the graphics chip. "more": the level crossing uses the same batch. */
  finish(more: boolean): void {
    const { batch, glow } = this, on = more || this.near.length > 0;
    if (on || batch.mesh.visible) {
      glow.end();
      batch.flush();
    }
    batch.mesh.visible = on;
  }

  private drop(list: number[], k: number): void {
    if (list[k]! < 0) return;
    this.batch.remove(list[k]!);
    list[k] = -1;
  }

  private keep(train: Train, k: number, x: number, y: number, z: number, yaw: number, pitch: number, half: number, v: number): void {
    const id = train.id * 16 + k;
    const c = this.cars[this.count];
    if (c) Object.assign(c, { train, x, y, z, yaw, pitch, half, v, id });
    else this.cars[this.count] = { train, x, y, z, yaw, pitch, half, v, id };
    this.count++;
  }

  private lamps(ctx: GameContext, x: number, y: number, z: number, yaw: number, step: number, front: boolean, shown: number): void {
    const dark = 0.25 + 0.75 * (1 - ctx.env.daylight), sin = Math.sin(yaw), cos = Math.cos(yaw), s = front ? 1 : -1;
    for (const o of [-0.88, 0.88]) {
      const px = x + sin * (step / 2) * s + cos * o, pz = z - cos * (step / 2) * s + sin * o;
      if (front) this.glow.add(px, y + 1.36, pz, yaw, 1.6 * dark * shown, 1.5 * dark * shown, 1.3 * dark * shown, 1.5);
      else this.glow.add(px, y + 1.36, pz, yaw + Math.PI, 1.2 * dark * shown, 0.05 * dark * shown, 0.03 * dark * shown, 0.8);
    }
  }

  // ---------------------------------------------------------------- the bird

  private find(x: number, z: number, room: number): Car | null {
    for (const c of this.cars) {
      const dx = x - c.x, dz = z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
      box.along = -(dx * s - dz * k);
      box.side = dx * k + dz * s;
      if (Math.abs(box.along) < c.half + room && Math.abs(box.side) < HALF_WIDTH + room) return c;
    }
    return null;
  }

  surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null {
    const c = this.find(x, z, 0);
    if (!c) return null;
    const y = c.y + ROOF - 0.1 - box.along * Math.tan(c.pitch);
    if (y > maxY) return null;
    let carrier = this.carriers.get(c.id);
    if (!carrier) {
      if (this.carriers.size > 200) this.carriers.clear();
      const { id } = c;
      carrier = {
        id: 5_000_000 + (id % 1_000_000), kind: 'bus', half: { x: 0.8, z: c.half - 0.6 },
        roof: (out: Vector3) => {
          const now = this.cars.find((q) => q.id === id);
          if (!now) return false;
          out.set(now.x, now.y + ROOF - 0.1, now.z);
          return { yaw: now.yaw, speed: now.v };
        },
      };
      this.carriers.set(id, carrier);
    }
    this.hit.y = y;
    this.hit.carrier = carrier;
    return this.hit;
  }

  collide(at: Vector3, radius: number, normal: Vector3): boolean {
    const c = this.find(at.x, at.z, radius);
    if (!c) return false;
    box.up = at.y - c.y;
    // The front of one car touches the next one, so there is no face between two cars.
    if (!pushOut(box, radius, HALF_WIDTH, -c.half, c.half, 0.2, ROOF - 0.1)) return false;
    return apply(at, normal, box, Math.sin(c.yaw), Math.cos(c.yaw));
  }
}

/**
 * Side of the platform: 1 = right of the direction of travel, -1 = left. Trains run on the left, and platforms are on the
 * left of them, but not at the terminal platforms and at the outer face of the island in Fratton.
 */
export function doorSide(route: string, call: string): number {
  const out = /^[HL]/.test(route), track = route[out ? 1 : 2];
  if (call === 'h') return (track === '4') === out ? 1 : -1;
  if (call === 's') return track === '3' && /L/.test(route) ? (out ? 1 : -1) : /L/.test(route) ? (out ? -1 : 1) : 1;
  return call === 'f' && !out && /L3/.test(route) ? 1 : -1;
}
