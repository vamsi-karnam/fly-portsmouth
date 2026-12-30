/** Draws the boats on the waves, with their lights and their foam. The bird can stand on every one of them. */
import { Group, Vector3, type Camera } from 'three';
import type { Carrier, EnvironmentState } from '../../core/contracts';
import { waterTime, waveHeight } from '../../world';
import { BLOCKS, BOATS, type Boat, type BoatModel, type Boats } from '../sim/boats';
import { wrapAngle } from '../sim/path';
import { Batch } from './batch';
import { boatShape, shipLights, type ShipLights } from './boat-shapes';
import { roofPoint, type Drawn } from './fleet';
import type { LampGlow } from './glow';
import { LAMP } from './material';
import { apply, box, pushOut } from './solid';
import { SECTIONS, WAVES_NEAR, Wakes } from './wake';

const MODELS = Object.keys(BOATS) as BoatModel[];
const MOST_BOATS = 110;
/** The hovercraft floats this high on its cushion. Without air the skirt is flat. */
const CUSHION = 0.95;

export interface Sea {
  isWater(x: number, z: number): boolean;
  groundHeight(x: number, z: number): number;
}

export class BoatView implements Drawn, Carrier {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  speed = 0;
  id: number;
  readonly kind: 'boat' | 'ferry';
  readonly half: { x: number; z: number };
  /** Place in the batch, or -1 while the boat is too far away. */
  slot = -1;
  shown = 0;
  spin = 0;
  sail = 0;
  heel = 0;
  cushion = 0;
  turning = 0;
  /** For the horn at the departure. */
  waited = 0;

  constructor(readonly boat: Boat) {
    this.id = boat.id;
    this.kind = boat.info.length > 20 ? 'ferry' : 'boat';
    this.half = { x: boat.info.deck[1], z: boat.info.deck[2] };
  }

  /** Fades in and out: at once after a jump of the camera, fast when the clock is moved, and very slowly far out at sea. */
  show(visible: number, dt: number, far: number, jump: boolean): void {
    const { boat } = this;
    if (boat.fresh) {
      this.shown = 0;
      boat.fresh = false;
    } else if (jump && !boat.veil) this.shown = visible;
    const rate = boat.veil ? 1.6 : !boat.moves ? 1 : far > 1500 && boat.info.length > 20 ? 0.12 : 0.4;
    // Boats that came back after a move of the clock are there soon, wherever they are.
    const back = this.hurry > 0 ? 0.8 : rate;
    this.hurry = boat.veil ? 2 : Math.max(0, this.hurry - dt);
    this.shown += Math.max(-dt * rate, Math.min(dt * back, (boat.veil ? 0 : visible) - this.shown));
  }
  private hurry = 0;

  roof(out: Vector3): { yaw: number; speed: number } | false {
    if (this.boat.away || this.boat.veil) return false;
    const [up, , , back] = this.boat.info.deck;
    roofPoint(this, up, back, out);
    answer.yaw = this.yaw;
    answer.speed = this.speed;
    return answer;
  }
}
const answer = { yaw: 0, speed: 0 };
const past = { x: 0, z: 0, yaw: 0 };
const look = new Vector3();

export class Flotilla {
  readonly group = new Group();
  readonly views: BoatView[];
  /** A boat leaves its berth. */
  onHorn: ((v: BoatView) => void) | null = null;
  private readonly wakes: Wakes;
  private readonly lamps: ShipLights[];
  private readonly eye = new Vector3(Infinity, 0, 0);

  /** All models, one after the other. */
  static models(): Generator<void, Batch> {
    return Batch.make('boats', MOST_BOATS, MODELS.flatMap((m) => [() => boatShape(m, false), () => boatShape(m, true)]));
  }

  /** "most" = boats with a wake at the same time. */
  constructor(readonly boats: Boats, private readonly sea: Sea, most: number, private readonly batch: Batch) {
    this.views = boats.all.map((b) => new BoatView(b));
    this.lamps = MODELS.map(shipLights);
    this.wakes = new Wakes(most);
    this.group.add(this.batch.mesh, this.wakes.mesh);
  }

  update(dt: number, camera: Camera, env: EnvironmentState, lit: boolean, glow: LampGlow, reachShare: number): void {
    const { batch, wakes } = this;
    const eye = camera.position, time = waterTime();
    const wind = Math.hypot(env.wind.x, env.wind.z), windYaw = Math.atan2(env.wind.x, -env.wind.z);
    // After a jump everything is there at once. In flight the boats come out of the haze.
    const jump = Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) > 60;
    this.eye.copy(eye);
    wakes.begin();
    for (const v of this.views) {
      const { boat } = v, { info, pose } = boat;
      const far = Math.hypot(pose.x - eye.x, pose.z - eye.z);
      // The large boats give the harbour its life, so they stay in sight on every quality level.
      const reach = info.reach * (info.length > 20 ? Math.max(0.8, reachShare) : reachShare);
      const turned = wrapAngle(pose.yaw - v.yaw);
      v.x = pose.x;
      v.z = pose.z;
      v.yaw = pose.yaw;
      v.speed = boat.v;
      this.float(v, dt, far, time, env.tide, wind, windYaw, Math.abs(turned) < 0.3 && dt > 0 ? turned / dt : 0);
      pose.y = v.y;
      // A yacht goes home or comes out while nobody looks at it.
      if (boat.wants === boat.away && (v.shown <= 0 || jump || !this.seen(camera, v, far))) boat.away = !boat.wants;
      v.show(boat.away ? 0 : Math.max(0, Math.min(1, (reach - far) / (reach * 0.08))), dt, far, jump);
      if (v.shown <= 0) {
        if (v.slot >= 0) batch.remove(v.slot);
        v.slot = -1;
        continue;
      }
      const m = MODELS.indexOf(boat.model);
      const near = far < (60 + info.length * 2.2) * Math.min(1, reachShare * 1.4);
      const shape = m * 2 + (near ? 1 : 0);
      if (v.slot < 0) {
        v.slot = batch.add(shape);
        batch.colour(v.slot, 2, boat.second, 0);
      } else batch.shape(v.slot, shape);
      batch.place(v.slot, v.x, v.y, v.z, v.yaw, v.pitch, v.roll);
      batch.colour(v.slot, 1, boat.hull, v.shown);
      batch.put(v.slot, 0, 0, boat.model === 'yacht' ? v.sail : v.spin, LAMP.sea | (lit && !boat.laid ? LAMP.on : 0), (boat.id % 97) / 97);
      if (boat.model === 'hovercraft') batch.put(v.slot, 3, v.spin * 6, 0, 0, 0);
      if (lit && far < 5200) this.lights(v, this.lamps[m]!, glow, env.lamps * v.shown);
      if (boat.v > 0.5 && far < 1500 * reachShare && !wakes.full) this.wake(v, env.tide, time, far);
      // A long blast when a ship leaves its berth.
      if (boat.v < 0.02) v.waited += dt;
      else {
        if (v.waited > 20 && info.length > 30) this.onHorn?.(v);
        v.waited = 0;
      }
    }
    wakes.end();
    batch.flush();
  }

  /** True when the player can see this boat, or could see it soon. */
  private seen(camera: Camera, v: BoatView, far: number): boolean {
    if (far > v.boat.info.reach) return false;
    if (far < 150) return true;
    camera.getWorldDirection(look);
    const flat = Math.hypot(look.x, look.z) || 1;
    return ((v.x - camera.position.x) * look.x + (v.z - camera.position.z) * look.z) / (far * flat) > 0.2;
  }

  /** Height, pitch and lean from the waves at four places of the hull. */
  private float(v: BoatView, dt: number, far: number, time: number, tide: number, wind: number, windYaw: number, rate: number): void {
    const { boat } = v, { info, model } = boat;
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
    const l = info.length * 0.36, w = info.width * 0.42;
    let bow = 0, stern = 0, left = 0, right = 0;
    if (far < 700) {
      bow = waveHeight(v.x + sin * l, v.z - cos * l, time);
      stern = waveHeight(v.x - sin * l, v.z + cos * l, time);
      left = waveHeight(v.x - cos * w, v.z - sin * w, time);
      right = waveHeight(v.x + cos * w, v.z + sin * w, time);
    }
    v.spin += dt * (model === 'hovercraft' ? 1 + v.cushion * 4 : 2.2);
    if (v.spin > 6283) v.spin = 0;
    v.turning += (rate - v.turning) * Math.min(1, dt * 1.5);
    let y = tide + ((bow + stern + left + right) / 4) * Math.min(1, info.lively * 1.3);
    let pitch = Math.atan((bow - stern) / (2 * l)) * info.lively, roll = Math.atan((left - right) / (2 * w)) * info.lively * 0.7;
    if (model === 'hovercraft') {
      // Air comes a few seconds before it leaves, and it can stand on the beach.
      const starts = boat.v > 0.05 || boat.place(8, past) > 0.3 || boat.rest(boat.time).since === 0;
      v.cushion += (Number(starts) - v.cushion) * Math.min(1, dt * 0.7);
      const ground = (d: number) => this.sea.groundHeight(v.x + sin * d, v.z - cos * d);
      if (far < 1500) {
        const front = Math.max(ground(8), tide), back = Math.max(ground(-8), tide), middle = Math.max(ground(0), tide);
        y = Math.max(middle, (front + back) / 2) + (y - tide) * 0.6;
        pitch = pitch * 0.5 + Math.atan((front - back) / 16);
      }
      y += (v.cushion - 1) * CUSHION + 0.18 + 0.03 * v.cushion * Math.sin(time * 5.1);
      roll += v.turning * 0.25;
    } else if (model === 'yacht') {
      // Sails stand on the side away from the wind, and the boat leans to that side.
      const from = wrapAngle(windYaw + Math.PI - v.yaw), side = from > 0 ? 1 : -1;
      const ease = Math.min(1, dt * 0.8);
      const boom = side * Math.max(0.12, Math.min(1.25, Math.abs(from) * 0.5 - 0.1));
      const lean = -side * Math.sin(Math.abs(from)) * Math.min(0.38, wind * 0.032) * (Math.abs(from) < 0.55 ? 0.4 : 1);
      if (!v.sail) {
        v.sail = boom;
        v.heel = lean;
      }
      v.sail += (boom - v.sail) * ease;
      v.heel += (lean - v.heel) * ease;
      roll += v.heel;
    } else if (boat.v > 1) {
      pitch += info.lively > 0.2 ? 0.022 * Math.min(1, boat.v / info.speed) : 0;
      roll -= Math.max(-0.05, Math.min(0.05, v.turning * boat.v * 0.05));
    }
    const ease = v.slot < 0 ? 1 : Math.min(1, dt * 5);
    v.y = y;
    v.pitch += (pitch - v.pitch) * ease;
    v.roll += (roll - v.roll) * ease;
  }

  /** Red on the left, green on the right, white on the mast and at the stern: the rule for boats that move at night. */
  private lights(v: BoatView, l: ShipLights, glow: LampGlow, power: number): void {
    const { boat } = v, sin = Math.sin(v.yaw), cos = Math.cos(v.yaw), s = Math.sin(v.roll), size = 0.8 + boat.info.length * 0.012;
    const at = (x: number, y: number, z: number, yaw: number, r: number, g: number, b: number, k: number) =>
      glow.add(v.x + cos * (x + s * y) - sin * z, v.y + y, v.z + sin * (x + s * y) + cos * z, yaw, r * power, g * power, b * power, size * k);
    if (!boat.moves || boat.laid) {
      // Moored boats: some have a small white light all round.
      if (boat.id % 5 === 0 || boat.info.length > 20) at(0, l.mast, l.mastZ, 9, 0.5, 0.48, 0.42, 0.6);
      return;
    }
    if (boat.v > 0.05 || boat.info.length > 30) {
      at(-l.side, l.y, l.z, v.yaw - 0.9, 1, 0.06, 0.04, 1);
      at(l.side, l.y, l.z, v.yaw + 0.9, 0.05, 0.9, 0.35, 1);
    }
    at(0, l.mast, l.mastZ, v.yaw, 1, 0.96, 0.85, 1.2);
    at(0, 2, l.stern, v.yaw + Math.PI, 0.9, 0.86, 0.75, 0.9);
  }

  /** The way of the last seconds as a strip that becomes wider and weaker. */
  private wake(v: BoatView, tide: number, time: number, far: number): void {
    const { boat } = v, { info } = boat;
    const hover = boat.model === 'hovercraft', cat = boat.model === 'fastcat';
    const half = info.width / 2, long = info.length / 2;
    const power = Math.min(1, (boat.v - 0.5) / 3.5) * v.shown, near = far < WAVES_NEAR + long;
    const total = Math.min(55, (hover ? 230 : 150 + info.length * 3) / boat.v), first = long / boat.v;
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
    // Ahead or astern?
    boat.place(-0.5, past);
    const ahead = (v.x - past.x) * sin - (v.z - past.z) * cos >= 0 ? 1 : -1;
    this.wakes.open();
    const { wakes } = this;
    // Beside the hull there is only foam at the edges.
    for (let i = 0; i < 3; i++) {
      if (hover) {
        // The spray blows out all round the skirt. It starts from nothing at the bow, so that it has no straight front.
        const d = long * (i ? 0.95 - i * 0.37 : 1.12) * ahead;
        wakes.section(v.x + sin * d, tide, v.z - cos * d, v.yaw, i ? half + 0.6 + i * 0.7 : half * 0.6, i ? power : 0, i ? power * 0.8 : 0, -0.8, time, near);
        continue;
      }
      const d = long * (0.94 - i * 0.94) * ahead;
      wakes.section(v.x + sin * d, tide, v.z - cos * d, v.yaw, half * (i ? 1.12 : 0.35) + 0.35 + i * 0.25, power * 0.95, 0, -0.8, time, near);
    }
    for (let i = 3; i < SECTIONS; i++) {
      const f = (i - 3) / (SECTIONS - 4), t = first + f ** 1.5 * total;
      const speed = boat.place(-t, past), age = t - first;
      const wet = !hover || this.sea.isWater(past.x, past.z) ? 1 : 0;
      const strong = Math.min(1, Math.max(0, speed - 0.5) / 3.5) * v.shown * wet * (1 - f) ** 0.8;
      const wide = half + 0.8 + Math.min(half * 1.5 + 12, age * speed * (hover ? 0.05 : 0.17));
      wakes.section(past.x, tide, past.z, past.yaw, wide, strong * Math.exp(-age / (hover ? 5 : 11)) * 0.9, strong * Math.exp(-age / (hover ? 8 : 20)) * (cat || hover ? 1.15 : 0.95), (half * (hover ? 1.5 : 0.95) + age * 0.12) / wide, time, near);
    }
  }

  /** The boat with its deck at this place, at or below maxY. "deckY" is the height. */
  deckAt(x: number, z: number, maxY: number): BoatView | null {
    let best: BoatView | null = null;
    let top = -Infinity;
    for (const v of this.views) {
      const dx = x - v.x, dz = z - v.z, { info } = v.boat;
      if (v.boat.away || dx * dx + dz * dz > info.length * info.length) continue;
      const [up, halfX, halfZ, back] = info.deck;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      const side = dx * c + dz * s, along = -dx * s + dz * c;
      if (Math.abs(side) > halfX + 0.15 || Math.abs(along - back) > halfZ + 0.15) continue;
      const y = v.y + up - Math.sin(v.pitch) * along - Math.sin(v.roll) * side;
      if (y > maxY || y <= top) continue;
      top = y;
      best = v;
    }
    this.deckY = top;
    return best;
  }
  deckY = 0;

  /** Moves a ball out of hulls and cabins. The rules are those of WorldQuery.collide(). */
  collide(at: Vector3, radius: number, normal: Vector3): boolean {
    let contact = false;
    for (const v of this.views) {
      const { info, model, away } = v.boat;
      const dx = at.x - v.x, dz = at.z - v.z, reach = info.length / 2 + 2 + radius;
      if (away || dx * dx + dz * dz > reach * reach) continue;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      box.side = dx * c + dz * s;
      box.along = -dx * s + dz * c;
      box.up = at.y - v.y + Math.sin(v.pitch) * box.along + Math.sin(v.roll) * box.side;
      const blocks = BLOCKS[model];
      for (let i = 0; i < blocks.length; i++) {
        const [half, from, to, bottom, top] = blocks[i]!;
        let wide = half;
        if (!i) {
          const bow = (box.along - from) / (to - from), end = model === 'carferry' ? Math.min(bow, 1 - bow) / 0.17 : bow / (model === 'fastcat' ? 0.12 : 0.32);
          if (end < 1) wide *= Math.max(0, end) ** 0.6;
        }
        if (pushOut(box, radius, wide, from, to, bottom, top)) contact = apply(at, normal, box, s, c);
      }
    }
    return contact;
  }
}
