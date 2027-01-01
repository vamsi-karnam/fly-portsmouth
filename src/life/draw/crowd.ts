/**
 * Draws people with everything they hold, push and sit on, and all small animals: one batch, so one draw call and one
 * for the shadows. It also knows where each portion of food is now, for the bird.
 */
import { Mesh, Vector3, type BufferGeometry, type Camera, type Object3D } from 'three';
import type { SnatchTarget } from '../../core/contracts';
import type { People, Scrap } from '../sim/people';
import { wrapAngle } from '../sim/path';
import type { Food, Person } from '../sim/person';
import { Batch } from './batch';
import type { Decals } from './decals';
import { BODY_KINDS, bodyShape } from './people-shapes';
import { Figure } from './pose';
import { carried, plainGeometry, plainMaterial, THINGS, thingShape, type Thing } from './thing-shapes';

const MOST = 900;
const NEAR = 26;
const point = { x: 0, y: 0, z: 0 };

const meshes = new Map<Food, BufferGeometry>();
/** A small copy of the food for the beak. All copies share one geometry and one material. */
export function beakMesh(food: Food): Object3D {
  let g = meshes.get(food);
  if (!g) meshes.set(food, (g = plainGeometry(carried(food))));
  const mesh = new Mesh(g, plainMaterial);
  mesh.name = food;
  return mesh;
}

class PersonView {
  readonly figure = new Figure();
  id = -1;
  shape = -1;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  walked = 0;
  look = 0;
  waiting = 0;
  food: FoodTarget | null = null;
  // The dog runs after its own nose.
  dogX = NaN;
  dogZ = 0;
  dogYaw = 0;
  dogRun = 0;
}

/** Food in a hand or on the ground. */
export class FoodTarget implements SnatchTarget {
  readonly kind = 'food' as const;
  readonly label: string;
  gone = false;
  x = 0;
  y = 0;
  z = 0;
  constructor(readonly id: number, readonly food: Food, readonly person: Person | null, readonly scrap: Scrap | null, private readonly take: (t: FoodTarget) => boolean) {
    this.label = food;
  }
  position(out: Vector3): boolean {
    if (this.gone) return false;
    out.set(this.x, this.y, this.z);
    return true;
  }
  grab(): boolean {
    if (this.gone) return false;
    return this.take(this);
  }
  carryMesh(): Object3D {
    return beakMesh(this.food);
  }
}

export class Crowd {
  readonly views = new Map<Person, PersonView>();
  readonly targets: FoodTarget[] = [];
  /** Decides whether a snatch works, and what happens then. */
  onTake: (t: FoodTarget) => boolean = () => true;
  private readonly things: number;
  private readonly kinds = new Map<Thing, number>();
  private readonly shown = new Map<number, { id: number; stamp: number; kind: number }>();
  private readonly scraps = new Map<Scrap, FoodTarget>();
  private stamp = 0;
  private time = 0;

  static *make(): Generator<void, Crowd> {
    return new Crowd(yield* Batch.make('people', MOST, [
      ...BODY_KINDS.map((k) => () => bodyShape(k, true)), ...BODY_KINDS.map((k) => () => bodyShape(k, false)), ...THINGS.map((k) => () => thingShape(k)),
    ]));
  }

  private constructor(readonly batch: Batch) {
    this.things = BODY_KINDS.length * 2;
    THINGS.forEach((k, i) => this.kinds.set(k, this.things + i));
  }

  /** Starts a frame. Everything that is not shown again until end() disappears. */
  begin(dt: number): void {
    this.stamp++;
    this.time += dt;
  }

  /** Shows a thing in this frame. The same key keeps the same place in the batch. */
  show(key: number, kind: Thing, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0, scale = 1, colour = 0xffffff, visible = 1): number {
    const shape = this.kinds.get(kind)!;
    let e = this.shown.get(key);
    if (!e) {
      const id = this.batch.add(shape);
      if (id < 0) return -1;
      this.shown.set(key, (e = { id, stamp: 0, kind: shape }));
      this.batch.put(id, 0, 0, 0, 0, (key * 0.317) % 1);
      this.batch.put(id, 3, 0, 0, 0, 0);
    } else if (e.kind !== shape) {
      this.batch.shape(e.id, shape);
      e.kind = shape;
    }
    e.stamp = this.stamp;
    this.batch.place(e.id, x, y, z, yaw, pitch, roll, scale);
    this.batch.colour(e.id, 1, colour, visible);
    this.batch.colour(e.id, 2, colour, 0);
    return e.id;
  }

  end(): void {
    for (const [key, e] of this.shown) {
      if (e.stamp === this.stamp) continue;
      this.batch.remove(e.id);
      this.shown.delete(key);
    }
    this.batch.flush();
  }

  drop(p: Person): void {
    const v = this.views.get(p);
    if (!v) return;
    if (v.id >= 0) this.batch.remove(v.id);
    if (v.food) this.lose(v.food);
    this.views.delete(p);
  }

  private lose(t: FoodTarget): void {
    t.gone = true;
    const i = this.targets.indexOf(t);
    if (i >= 0) this.targets.splice(i, 1);
  }

  /** k = position between the last two steps of the simulation. */
  people(crowds: readonly People[], k: number, dt: number, camera: Camera, shadows: Decals): void {
    const eye = camera.position;
    let scraps = 0;
    for (const people of crowds) {
      scraps += people.scraps.length;
      this.some(people, k, dt, eye, shadows);
    }
    if (this.scraps.size <= scraps) return;
    for (const [s, t] of this.scraps) {
      if (crowds.some((people) => people.scraps.includes(s))) continue;
      this.lose(t);
      this.scraps.delete(s);
    }
  }

  private some(people: People, k: number, dt: number, eye: Vector3, shadows: Decals): void {
    for (const p of people.people) {
      let v = this.views.get(p);
      if (!v) this.views.set(p, (v = new PersonView()));
      const x = p.lastX + (p.x - p.lastX) * k, y = p.lastY + (p.y - p.lastY) * k, z = p.lastZ + (p.z - p.lastZ) * k;
      const yaw = p.lastYaw + wrapAngle(p.yaw - p.lastYaw) * k;
      v.x = x;
      v.y = y;
      v.z = z;
      v.yaw = yaw;
      const far = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      const shape = BODY_KINDS.indexOf(p.look.body) + (far < NEAR * (v.shape >= 0 && v.shape < BODY_KINDS.length ? 1.12 : 1) ? 0 : BODY_KINDS.length);
      if (v.id < 0) {
        v.id = this.batch.add(shape);
        if (v.id < 0) continue;
        v.walked = p.walked;
        this.batch.colour(v.id, 2, p.look.upper, p.look.tone);
      } else if (shape !== v.shape) this.batch.shape(v.id, shape);
      v.shape = shape;
      this.pose(p, v, dt, far);
      this.batch.colour(v.id, 1, p.look.lower, p.shown);
      if (p.splat > 0) this.batch.colour(v.id, 2, mix(p.look.upper, 0xeef0e8, Math.min(0.75, p.splat)), p.look.tone);
      if (far < 90) shadows.add(x, y, z, yaw, p.stance === 'lie' ? 0.4 : 0.34, p.stance === 'lie' ? 0.95 : 0.34, (p.stance === 'sit' ? 0.3 : 0.5) * p.shown, 0);
      if (far < 170) this.belongings(p, v, dt);
      this.portion(p, v);
    }
    for (const s of people.scraps) {
      this.show(4e9 + s.id, 'chipOnGround', s.x, s.y, s.z, s.id, 0, 0, s.food === 'chips' ? 1.3 : 1.1, 0xffffff, Math.min(1, s.left));
      if (this.scraps.has(s)) continue;
      const t = new FoodTarget(s.id, s.food, null, s, this.onTake);
      t.x = s.x;
      t.y = s.y + 0.04;
      t.z = s.z;
      this.scraps.set(s, t);
      this.targets.push(t);
    }
    people.things((t, key) => void this.show(5e9 + key, t.kind, t.x, t.y, t.z, t.yaw, 0, 0, 1, t.colour));
  }

  private pose(p: Person, v: PersonView, dt: number, far: number): void {
    // Far figures move in larger steps.
    v.waiting += dt;
    const every = far < 60 ? 1 : far < 120 ? 2 : 4;
    const { batch } = this;
    const scale = p.look.scale;
    if ((this.stamp + p.id) % every === 0 || v.waiting > 0.2) {
      let look = 0;
      if (p.gaze > 0 && p.stance !== 'lie') look = Math.max(-1.25, Math.min(1.25, wrapAngle(Math.atan2(p.gazeX - v.x, -(p.gazeZ - v.z)) - v.yaw)));
      else if (p.mode === 'wait') look = Math.sin(this.time * 1.7 + p.seed * 6) * 0.95;
      v.look += (look - v.look) * Math.min(1, v.waiting * 6);
      v.figure.update(v.waiting, p.stance, p.arms, p.v, p.walked - v.walked, this.time, scale, p.seat, v.look, p.seed);
      v.walked = p.walked;
      v.waiting = 0;
      v.figure.write(batch, v.id);
      batch.put(v.id, 0, v.figure.head, 0, 0, p.seed);
    }
    if (p.stance === 'lie') batch.place(v.id, v.x + Math.sin(v.yaw) * 0.85, v.y + 0.15, v.z - Math.cos(v.yaw) * 0.85, v.yaw, Math.PI / 2, 0, scale);
    else batch.place(v.id, v.x, v.y + v.figure.sink + p.hop, v.z, v.yaw, 0, 0, scale);
  }

  /** World position of a hand. */
  hand(p: Person, v: PersonView, side: 1 | -1): typeof point {
    v.figure.hand(side, point);
    const s = p.look.scale, cos = Math.cos(v.yaw), sin = Math.sin(v.yaw);
    const x = point.x * s, z = point.z * s;
    point.y = v.y + v.figure.sink + p.hop + point.y * s;
    point.x = v.x + cos * x - sin * z;
    point.z = v.z + sin * x + cos * z;
    return point;
  }

  private belongings(p: Person, v: PersonView, dt: number): void {
    const key = p.id * 8;
    const cos = Math.cos(v.yaw), sin = Math.sin(v.yaw);
    const both = p.act === 'shock' || p.act === 'shoo' || p.act === 'fist';
    if (p.food) {
      const h = this.hand(p, v, p.arms === 'tray' ? -1 : 1);
      this.show(key + 1, p.food, h.x + sin * 0.03, h.y + 0.02, h.z - cos * 0.03, v.yaw, 0, 0, p.food === 'fish and chips' ? 1.05 : 1.15, 0xffffff, p.shown);
    } else if (p.held && !(both && p.held !== 'umbrella')) {
      const phone = p.arms === 'phone' || p.arms === 'photo' || p.arms === 'call';
      if (p.held !== 'phone' || phone) {
        const h = this.hand(p, v, 1);
        const tilt = p.held === 'phone' ? (p.arms === 'photo' ? 0 : -0.65) : p.held === 'rod' ? 0.1 * Math.sin(this.time * 0.8 + p.seed * 6) : 0;
        this.show(key, p.held, h.x, h.y, h.z, v.yaw, tilt, 0, 1, p.held === 'umbrella' ? BROLLIES[p.id % BROLLIES.length]! : p.held === 'bags' ? BAGS[p.id % BAGS.length]! : 0xffffff, p.shown);
      }
    }
    if (p.cart) {
      if (p.cart === 'suitcase') {
        const h = this.hand(p, v, 1);
        this.show(key + 2, 'suitcase', h.x, v.y + 0.87, h.z, v.yaw, 0, 0, 1, p.cartColour, p.shown);
      } else {
        const ahead = p.cart === 'pushchair' ? 0.44 : p.cart === 'mobility' ? 0.3 : 0;
        this.show(key + 2, p.cart, v.x + sin * ahead, v.y, v.z - cos * ahead, v.yaw, 0, 0, 1, p.cartColour, p.shown);
      }
    }
    if (p.dog) this.dog(p, v, dt, key + 3);
  }

  private dog(p: Person, v: PersonView, dt: number, key: number): void {
    const cos = Math.cos(v.yaw), sin = Math.sin(v.yaw);
    const wander = Math.sin(this.time * 0.6 + p.seed * 20) * 0.35;
    const x = v.x + sin * (0.95 + wander) + cos * (0.5 + wander * 0.4), z = v.z - cos * (0.95 + wander) + sin * (0.5 + wander * 0.4);
    if (Number.isNaN(v.dogX)) {
      v.dogX = x;
      v.dogZ = z;
      v.dogYaw = v.yaw;
    }
    const dx = x - v.dogX, dz = z - v.dogZ, d = Math.hypot(dx, dz);
    const step = Math.min(d, Math.max(0, d - 0.12) * 4 * dt);
    if (d > 0.01) {
      v.dogX += (dx / d) * step;
      v.dogZ += (dz / d) * step;
      v.dogRun += step;
      if (step > 0.15 * dt) v.dogYaw += wrapAngle(Math.atan2(dx, -dz) - v.dogYaw) * Math.min(1, dt * 7);
    }
    const id = this.show(key, 'dog', v.dogX, v.y, v.dogZ, v.dogYaw, 0, 0, 0.72 + 0.5 * p.seed, DOGS[p.id % DOGS.length]!, p.shown);
    if (id < 0) return;
    const s = Math.sin(v.dogRun * 9) * Math.min(1, step / Math.max(1e-4, dt)) * 0.55;
    this.batch.put(id, 3, s, -s, Math.sin(this.time * 11) * 0.12 - 0.1, 0);
  }

  /** Keeps the target of the food in step with the hand. */
  private portion(p: Person, v: PersonView): void {
    if (v.food && (!p.food || v.food.id !== p.foodId || p.leaving)) {
      this.lose(v.food);
      v.food = null;
    }
    if (!p.food || p.leaving || p.shown < 0.8) return;
    if (!v.food) {
      v.food = new FoodTarget(p.foodId, p.food, p, null, this.onTake);
      this.targets.push(v.food);
    }
    const h = this.hand(p, v, p.arms === 'tray' ? -1 : 1);
    v.food.x = h.x + Math.sin(v.yaw) * 0.03;
    v.food.y = h.y + 0.1;
    v.food.z = h.z - Math.cos(v.yaw) * 0.03;
  }
}

const BROLLIES = [0x23272c, 0x23272c, 0x2f4d77, 0xb8342b, 0x3f6b4a, 0xe2b64a, 0x7a3f6b, 0xdadde0] as const;
const BAGS = [0xe9e6dc, 0xc46b2a, 0x2f6f8f, 0x4a7a3f, 0xc23b2a, 0x8a6b4a] as const;
const DOGS = [0x6b4a2f, 0x1e1c1b, 0xd9c7a3, 0xf0ece2, 0x8a5a34, 0x3b3733, 0xb98a55] as const;

function mix(a: number, b: number, t: number): number {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
  return out;
}
