/**
 * The Remembrance parade of Hayling Island, on the second Sunday of November. Quiet and short: dark coats, some plain
 * uniforms, two flags, five wreaths, and two minutes in which nobody moves. It is no game: nobody here looks at the gull,
 * says anything or has anything to take. The cars wait, and the other people keep away from the stone.
 */
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, TorusGeometry, Vector3 } from 'three';
import type { FestivePart } from '.';
import type { GameContext } from '../core/contracts';
import { hash2 } from '../core/rng';
import { Batch } from '../life/draw/batch';
import { shadowDecals } from '../life/draw/decals';
import { TEXELS } from '../life/draw/material';
import { bodyShape, type BodyKind } from '../life/draw/people-shapes';
import { Figure } from '../life/draw/pose';
import type { Walker } from '../life/sim/traffic';
import { calm } from '../ui/dom';
import type { World } from '../world';
import type { Programme } from './calendar';
import { GOES_ON, marcher, STONE, Parade, SILENCE } from './parade/way';

const PEOPLE = { low: 20, medium: 28, high: 36 } as const;
/** Place of the nod of the head among the numbers of a person, see life/draw/material.ts. */
const NOD = 5 * 4 + 3;
/** From here on a person has the simple shape, and from there on nobody sees them, metres. */
const NEAR = 55, REACH = 700;
/** Who walks here: old and young, in dark winter clothes, with nothing colourful on the head. */
const KINDS = ['manCoat', 'womanMac', 'nan', 'runnerCold', 'man', 'sailor'] as const satisfies readonly BodyKind[];
const UNIFORM = [4, 5] as const;
const COATS = [0x1b1e25, 0x23262b, 0x1e2a3a, 0x2b2622, 0x30343a, 0x262b26] as const, TROUSERS = [0x17191d, 0x202328, 0x24262e] as const, TONES = [0.05, 0.12, 0.2, 0.3, 0.55, 0.8] as const;
/** Plain uniforms without badges: navy blue, and dark green. */
const NAVY = 0x141c2e, GREEN = 0x3a4030;
/** The people of the town do not walk between the stone and the parade. */
const KEPT_FREE = [[9195.5, 148], [9212, 148], [9212, 163], [9195.5, 163]].flat();
/** So far from the stone, and from those who march, the people of the town are elsewhere: they chat, and the gull makes them laugh. Metres. */
const QUIET = 28, ASIDE = 9;

const pause = () => new Promise((done) => setTimeout(done, 12));
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Streets { towns?: readonly { traffic: { walkers: readonly Walker[] }; people: { onRoad: readonly Walker[]; makeRoom(x: number, z: number, radius: number): void } }[]; closeWays?(outlines: readonly (readonly number[])[], owner: string): void }

export class Remembrance implements FestivePart {
  private readonly root = new Group();
  private batch!: Batch;
  private parade = new Parade(PEOPLE.high);
  private readonly figures = Array.from({ length: PEOPLE.high }, () => ({ figure: new Figure(), at: marcher(), yaw: NaN, walked: 0, y: 0, bow: 0 }));
  private readonly shadows = shadowDecals(PEOPLE.high);
  private readonly flags: { pole: Group; cloth: Mesh<PlaneGeometry> }[] = [];
  private readonly wreaths = new InstancedMesh(new TorusGeometry(0.17, 0.062, 6, 14), new MeshLambertMaterial({ color: 0xa3161b }), 5);
  private readonly matrix = new Matrix4();
  private readonly walkers: Walker[] = [];
  /** Steps of the marchers as the cars see them. */
  private readonly marchers: Walker[] = Array.from({ length: PEOPLE.high }, () => ({ x: 0, z: 0, vx: 0, vz: 0 }));
  private readonly hand = new Vector3();
  /** Height of the ground at the stone. */
  private foot = 0;
  private clock = NaN;
  private time = 0;
  private holds = false;
  /** Seconds until the town makes room again. */
  private roomIn = 0;

  async init(ctx: GameContext): Promise<void> {
    this.root.name = 'Remembrance parade';
    const shapes = [true, false].flatMap((near) => KINDS.map((kind) => () => bodyShape(kind, near)));
    const steps = Batch.make('parade', PEOPLE.high, shapes);
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done) {
        this.batch = step.value;
        break;
      }
      await pause();
    }
    for (let i = 0; i < PEOPLE.high; i++) {
      this.batch.add(this.kind(i));
      const serves = this.uniform(i), coat = COATS[Math.floor(hash2(i, 5) * COATS.length)]!;
      this.batch.colour(i, 2, serves ? (i % 3 ? NAVY : GREEN) : coat, TONES[Math.floor(hash2(i, 6) * TONES.length)]!);
    }
    this.root.add(this.batch.mesh, this.shadows.mesh, this.wreaths);
    this.foot = ctx.world.groundHeight(STONE.x, STONE.z);
    const wood = new MeshLambertMaterial({ color: 0x6b4a2c }), blue = new MeshLambertMaterial({ color: 0x1d2c5a, side: DoubleSide }), gold = new MeshLambertMaterial({ color: 0xc89b3c, side: DoubleSide });
    for (let i = 0; i < 2; i++) {
      const pole = new Group(), cloth = new Mesh(new PlaneGeometry(0.95, 0.75, 6, 3).translate(0.475, 0, 0), blue), fringe = new Mesh(new PlaneGeometry(0.95, 0.09).translate(0.475, -0.42, 0.004), gold);
      cloth.position.y = 1.75;
      cloth.add(fringe);
      pole.add(new Mesh(new CylinderGeometry(0.017, 0.02, 2.5, 6).translate(0, 0.95, 0), wood), new Mesh(new BoxGeometry(0.06, 0.12, 0.06).translate(0, 2.25, 0), gold), cloth);
      pole.rotation.order = 'YXZ';
      this.flags.push({ pole, cloth });
      this.root.add(pole);
    }
    this.wreaths.frustumCulled = false;
    await pause();
    await (ctx.world as World).prepareToDraw(ctx, this.root);
  }

  private uniform(i: number): boolean {
    return i < 2 || i % 4 === 3;
  }
  private kind(i: number): number {
    return this.uniform(i) ? UNIFORM[i % 3 ? 1 : 0] : Math.floor(hash2(i, 4) * 4);
  }

  show(on: boolean, ctx: GameContext): void {
    if (on) ctx.scene.add(this.root);
    else this.root.removeFromParent();
    this.clock = NaN;
    this.hold(ctx, on);
  }

  /** The cars see the parade, and the footway at the stone closes, or both go back to normal. */
  private hold({ life }: GameContext, on: boolean): void {
    const streets = life as unknown as Streets, town = streets.towns?.[1];
    if (on === this.holds || (on && !town)) return;
    this.holds = on;
    streets.closeWays?.(on ? [KEPT_FREE] : [], 'parade');
    if (!on && town) town.traffic.walkers = town.people.onRoad;
  }

  update(dt: number, ctx: GameContext, now: Programme): void {
    const { camera: { position: p }, quality: { level }, world } = ctx, { batch, shadows } = this;
    const parade = now.island?.parade ?? null, count = PEOPLE[level];
    if (this.parade.count !== count) this.parade = new Parade(count);
    // Small differences to the calendar melt away, large ones are a jump of the clock.
    const s = parade ?? Infinity, off = s - this.clock;
    if (!(Math.abs(off) < 0.6)) this.clock = s;
    else if (dt) this.clock += dt + off * Math.min(1, dt * 0.5);
    this.time += dt;
    const t = this.clock, on = parade !== null && !ctx.env.clock.warping;
    this.hold(ctx, on);

    shadows.begin();
    let marching = 0;
    for (const [i, one] of this.figures.entries()) {
      const { at, figure } = one, shown = on && i < count;
      if (shown) this.parade.at(i, t, at);
      const far = Math.hypot(at.x - p.x, at.z - p.z), seen = shown && at.here > 0 && far < REACH;
      batch.show(i, seen);
      if (shown && at.here > 0) {
        const w = this.marchers[marching++]!;
        w.x = at.x;
        w.z = at.z;
        w.vx = Math.sin(at.yaw) * at.speed;
        w.vz = -Math.cos(at.yaw) * at.speed;
      }
      if (!seen) {
        one.yaw = NaN;
        continue;
      }
      const fresh = Number.isNaN(one.yaw), y = world.surface(at.x, at.z, world.groundHeight(at.x, at.z) + 0.6).y;
      one.yaw = fresh ? at.yaw : one.yaw + turn(at.yaw - one.yaw) * Math.min(1, dt * 4);
      one.y = fresh ? y : one.y + (y - one.y) * Math.min(1, dt * 8);
      const size = 0.94 + 0.1 * hash2(i, 9), walked = fresh ? 0 : Math.max(0, Math.min(0.5, at.walked - one.walked));
      one.walked = at.walked;
      batch.shape(i, this.kind(i) + (far < NEAR ? 0 : KINDS.length));
      const quiet = t > SILENCE[0] - 3 && t < SILENCE[1];
      if (dt || fresh) {
        // Both hands hold the wreath, and one of them the flag.
        figure.update(Math.max(dt, 0.001), 'stand', at.wreath ? 'push' : i < 2 ? 'umbrella' : 'free', at.speed, walked, quiet ? 0 : this.time * 0.6, size, 0, 0, hash2(i, 8));
        figure.write(batch, i);
        // The head goes down and comes up slowly, each in its own time.
        one.bow += ((at.bowed ? 0.55 : 0) - one.bow) * (fresh ? 1 : Math.min(1, dt * (1.2 + hash2(i, 10))));
        batch.data[i * TEXELS * 4 + NOD]! += one.bow;
        batch.put(i, 0, quiet || at.bowed ? 0 : figure.head * 0.5, 0, 0, hash2(i, 8));
      }
      batch.colour(i, 1, this.uniform(i) ? (i % 3 ? NAVY : GREEN) : TROUSERS[i % 3]!, at.here);
      batch.place(i, at.x, one.y + figure.sink, at.z, one.yaw, 0, 0, size);
      if (far < 90) shadows.add(at.x, one.y, at.z, one.yaw, 0.34, 0.34, 0.5 * at.here, 0);
      if (i < 2) this.flag(i, one.y, one.yaw, at.x, at.z, t, at.here);
    }
    shadows.end();
    batch.flush();
    for (const [i, { pole }] of this.flags.entries()) pole.visible = on && !Number.isNaN(this.figures[i]!.yaw);
    this.lay(t, on, p);
    if (!this.holds) return;
    const town = (ctx.life as unknown as Streets).towns![1]!, { walkers } = this;
    walkers.length = 0;
    for (const w of town.people.onRoad) walkers.push(w);
    for (let i = 0; i < marching; i++) walkers.push(this.marchers[i]!);
    town.traffic.walkers = walkers;
    if (!dt || (this.roomIn -= dt) > 0) return;
    this.roomIn = 0.5;
    town.people.makeRoom(STONE.x, STONE.z, QUIET);
    for (let i = 0; i < marching; i += 5) town.people.makeRoom(this.marchers[i]!.x, this.marchers[i]!.z, ASIDE);
  }

  /** The flag in the right hand, upright. In the silence it goes down to the front. */
  private flag(i: number, y: number, yaw: number, x: number, z: number, t: number, here: number): void {
    const { pole, cloth } = this.flags[i]!, { hand } = this;
    this.figures[i]!.figure.hand(1, hand);
    const c = Math.cos(yaw), s = Math.sin(yaw), side = hand.x, back = hand.z - 0.05;
    const down = Math.min(1, Math.max(0, (t - SILENCE[0] + 5) / 4)) * Math.min(1, Math.max(0, (SILENCE[1] + 3 - t) / 4)), low = down * down * (3 - 2 * down);
    pole.position.set(x + side * c - back * s, y + hand.y - 0.1, z + side * s + back * c);
    pole.rotation.set(-0.06 - 1.15 * low, -yaw, 0);
    pole.scale.setScalar(Math.max(0.001, here));
    // Soft folds. In the silence the cloth hangs.
    const wind = calm.matches ? 0 : 0.05 * (1 - low), v = cloth.geometry.attributes.position!;
    for (let k = 0; k < v.count; k++) v.setZ(k, v.getX(k) * (0.1 * Math.sin(v.getX(k) * 7) + wind * Math.sin(this.time * 3 - v.getX(k) * 6 + i)));
    v.needsUpdate = true;
    cloth.rotation.y = -1.9 - 0.15 * Math.sin(this.time * 0.9 + i);
  }

  /** Wreaths of red paper flowers: in the hands on the way, then at the foot of the stone, until the end of the day. */
  private lay(t: number, on: boolean, p: Vector3): void {
    const { wreaths, matrix, parade } = this, all = t > GOES_ON || !on;
    wreaths.visible = Math.hypot(STONE.x - p.x, STONE.z - p.z) < 900;
    let n = 0;
    for (const [k, who] of parade.layers.entries()) {
      const place = parade.wreath(k), one = this.figures[who]!;
      if (all || t >= place.from) {
        // It leans on the lowest step.
        matrix.makeRotationX(-0.35).setPosition(place.x, this.foot + 0.2, place.z);
      } else if (!Number.isNaN(one.yaw)) {
        matrix.makeRotationY(-one.yaw).setPosition(one.at.x + Math.sin(one.yaw) * 0.36, one.y + 1.08, one.at.z - Math.cos(one.yaw) * 0.36);
      } else continue;
      wreaths.setMatrixAt(n++, matrix);
    }
    wreaths.count = n;
    wreaths.instanceMatrix.needsUpdate = true;
  }
}
