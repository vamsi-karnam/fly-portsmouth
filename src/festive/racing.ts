/**
 * Dinghy racing in Chichester Harbour, off Sandy Point: Race Week in August and the races of the club. The race itself is
 * in racing/fleet.ts, and this file gives it the weather, the marks, the committee boat and the sound of the starts.
 * When Race Week is watched again in calm air, in rain or at night, the boats sail all the same.
 */
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshLambertMaterial, PlaneGeometry, Vector2, Vector3 } from 'three';
import { festive, type FestivePart } from '.';
import type { GameContext } from '../core/contracts';
import { Batch } from '../life/draw/batch';
import { boatShape } from '../life/draw/boat-shapes';
import { calm } from '../ui/dom';
import { waterTime, waveHeight, type World } from '../world';
import type { Programme } from './calendar';
import { racingWeather, type Racing } from './island';
import { COMMITTEE } from './racing/course';
import { Dinghies } from './racing/dinghies';
import { BOATS, Fleet, turn, type Wind } from './racing/fleet';
import { Water } from './racing/water';

/** Milliseconds of each picture for a fleet that has to catch up, and behind the curtain of an event. */
const SLICE = 3, SLICE_SHUT = 12;
/** In calm air a race that is watched again gets this wind: m/s, and from the south-west, where most of the wind here comes from. */
const LEAST = 3.4, USUAL = (225 * Math.PI) / 180;
/** The weather must be bad for so long before they go home, and good for so long before they come out again, seconds. */
const WORSE = 20, BETTER = 90;
/**
 * What a gull can stand on, as frames on the committee boat: half width, front, back, and height above the water, metres.
 * The roof, and the lookout on the mast, from where one sees over the sails.
 */
const ROOF = { half: 1.15, front: -1.4, back: 2.8, top: 2.61 }, LOOKOUT = { half: 0.42, front: 1.28, back: 2.12, top: 7.2 };
/** Waves are drawn only near the camera. */
const WAVES = 165;

const pause = () => new Promise((done) => setTimeout(done, 12));

/** Half an outline of an inflatable mark: a fat cylinder that floats. Radius and height, metres. */
const MARK = [[0, -0.2], [0.7, -0.15], [0.75, 0.1], [0.72, 1.2], [0.64, 1.42], [0.4, 1.58], [0, 1.64]] as const;

export class Racers implements FestivePart {
  private readonly root = new Group();
  private water!: Water;
  private fleet: Fleet | null = null;
  private dinghies: Dinghies | null = null;
  private readonly marks: Mesh[] = [];
  private committee!: Batch;
  private readonly flag = new Group();
  private readonly lookout = new Group();
  private readonly cloth = new Mesh(new PlaneGeometry(0.9, 0.62, 6, 1).translate(0.45, 0, 0), new MeshLambertMaterial({ color: 0x1f5fb4, side: DoubleSide }));
  private readonly solids = [ROOF, LOOKOUT].map((place) => ({
    place,
    // The world files a solid by its first outline, so that one holds the boat in every wind.
    solid: { xs: [-5, 5, 5, -5].map((d) => COMMITTEE.x + d), zs: [-5, -5, 5, 5].map((d) => COMMITTEE.z + d), bottom: -999, top: -998, label: 'Committee boat' },
  }));
  private yaw = NaN;
  private clock = NaN;
  private heard = NaN;
  private shown = 0;
  private foul = 0;
  private good = true;
  private readonly wind: Wind = { from: USUAL, force: 5 };
  private readonly at = new Vector3();

  /** The fleet sails to the present: nothing is there to see yet. */
  get busy(): boolean {
    return !this.fleet || this.fleet.late;
  }

  async init(ctx: GameContext): Promise<void> {
    this.root.name = 'Racing';
    const survey = Water.survey(ctx.world);
    for (let step = survey.next(); ; step = survey.next()) {
      if (step.done) {
        this.water = step.value;
        break;
      }
      await pause();
    }
    const steps = Batch.make('committee boat', 1, [() => boatShape('launch', true)]);
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done) {
        this.committee = step.value;
        break;
      }
      await pause();
    }
    this.committee.add(0);
    this.committee.colour(0, 1, 0xf4f4f0, 1);
    this.committee.colour(0, 2, 0xf4f4f0, 0);
    const shape = new LatheGeometry(MARK.map(([r, y]) => new Vector2(r, y)), 16);
    for (const hex of [0xff6a13, 0xff6a13, 0xf7c81e, 0xf7c81e]) this.marks.push(new Mesh(shape, new MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.12 })));
    const pole = new Mesh(new CylinderGeometry(0.03, 0.04, 4.2, 6).translate(0, 2.1, 0), new MeshLambertMaterial({ color: 0xd8dcdc }));
    const yard = new Mesh(new BoxGeometry(1.1, 0.04, 0.04).translate(0, 3.2, 0), pole.material);
    this.cloth.position.y = 3.75;
    this.flag.add(pole, yard, this.cloth);
    const wood = new MeshLambertMaterial({ color: 0x8a6a45 }), { half, top } = LOOKOUT, middle = (LOOKOUT.front + LOOKOUT.back) / 2;
    this.lookout.add(
      new Mesh(new CylinderGeometry(0.05, 0.07, top - 2.6, 8).translate(0, (top + 2.5) / 2, middle), pole.material),
      new Mesh(new BoxGeometry(half * 2, 0.07, half * 2).translate(0, top - 0.035, middle), wood),
      new Mesh(new BoxGeometry(0.06, 0.5, 0.06).translate(0, top - 0.3, middle), wood),
    );
    this.root.add(this.committee.mesh, ...this.marks, this.flag, this.lookout);
    await pause();
    this.people(ctx, 'week');
    for (const { solid } of this.solids) (ctx.world as World).addSolid(solid);
    await (ctx.world as World).prepareToDraw(ctx, this.root);
  }

  /** As many boats as the level and the day ask for. */
  private people({ quality }: GameContext, kind: Racing['kind']): void {
    const count = BOATS[kind][quality.level];
    if (this.fleet?.boats.length === count) return;
    for (const m of this.dinghies?.meshes ?? []) m.removeFromParent();
    this.dinghies?.dispose();
    this.fleet = new Fleet(this.water, count, this.wind);
    this.dinghies = new Dinghies(count);
    this.root.add(...this.dinghies.meshes);
    this.shown = 0;
  }

  show(on: boolean, ctx: GameContext): void {
    if (on) ctx.scene.add(this.root);
    else {
      // The gull must not sit on air when the boat is gone.
      const { player } = ctx, p = player.position;
      if (player.mode === 'perched' && Math.hypot(p.x - COMMITTEE.x, p.z - COMMITTEE.z) < 6) player.launch('shaken');
      this.root.removeFromParent();
      for (const { solid } of this.solids) [solid.bottom, solid.top] = [-999, -998];
    }
    this.clock = this.heard = NaN;
    this.shown = 0;
    this.good = true;
    this.foul = 0;
  }

  update(dt: number, ctx: GameContext, now: Programme): void {
    const racing = now.island?.racing;
    if (!racing) return;
    const { env, quality, camera } = ctx;
    this.people(ctx, racing.kind);
    const fleet = this.fleet!, dinghies = this.dinghies!;
    // Small differences to the calendar melt away, large ones are a jump of the clock.
    const off = racing.t - this.clock;
    if (!(Math.abs(off) < 0.6)) this.clock = racing.t;
    else if (dt) this.clock += dt + off * Math.min(1, dt * 0.5);

    const force = Math.hypot(env.wind.x, env.wind.z);
    if (force > 0.7) this.wind.from = Math.atan2(-env.wind.x, env.wind.z);
    this.wind.force = Math.max(LEAST, force);
    const fine = festive.replay || racingWeather(env);
    this.foul = fine === this.good ? 0 : this.foul + dt;
    // A day that begins in bad weather has no race at all.
    if (this.foul > (this.good ? WORSE : BETTER) || (Number.isNaN(this.heard) && !fine)) this.good = fine;
    fleet.fair = this.good;
    fleet.sea = env.tide;

    const { warping } = env.clock;
    const open = warping ? 0 : fleet.sail({ ...racing, t: this.clock }, this.wind, festive.replay && !this.shown ? SLICE_SHUT : SLICE);
    const ready = !warping && !fleet.late;
    if (!ready) dinghies.reset();
    this.shown = ready ? Math.min(1, this.shown + (calm.matches ? 1 : dt * 1.2) + (festive.replay ? 1 : 0)) : 0;

    const time = waterTime();
    const sea = (x: number, z: number, near: boolean): number => env.tide + (near ? waveHeight(x, z, time) : 0);
    dinghies.draw(fleet.boats, open, fleet.wind, dt, camera, quality.level, this.shown, sea);
    this.furniture(dt, ctx, fleet, sea, racing);
    this.horn(ctx, fleet, racing, ready);
  }

  /** The marks and the committee boat, which points into the wind. */
  private furniture(dt: number, ctx: GameContext, fleet: Fleet, sea: (x: number, z: number, near: boolean) => number, { starts }: Racing): void {
    const { camera: { position: p }, env } = ctx, { course } = fleet, time = waterTime();
    // They stay in the harbour as long as somebody is on the water.
    const there = this.good || fleet.boats.some((b) => b.mode !== 'ashore');
    for (const [i, m] of course.marks.entries()) {
      const mesh = this.marks[i]!, near = Math.hypot(m.x - p.x, m.z - p.z) < WAVES;
      mesh.visible = there;
      mesh.position.set(m.x, sea(m.x, m.z, near), m.z);
      mesh.rotation.set(0.05 * Math.sin(time * 1.1 + i), 0, 0.06 * Math.sin(time * 0.9 + i * 2));
    }
    this.yaw = Number.isNaN(this.yaw) || !this.shown ? fleet.wind.from : this.yaw + turn(fleet.wind.from - this.yaw) * Math.min(1, dt * 0.05);
    const { yaw } = this, { x, z } = COMMITTEE, near = Math.hypot(x - p.x, z - p.z) < WAVES;
    const y = env.tide + (sea(x, z, near) - env.tide) * 0.5, s = Math.sin(yaw), c = Math.cos(yaw);
    this.committee.mesh.visible = this.flag.visible = this.lookout.visible = there;
    this.committee.place(0, x, y, z, yaw, 0.008 * Math.sin(time * 0.8), 0.012 * Math.sin(time * 0.6));
    this.committee.flush();
    this.lookout.position.set(x, y, z);
    this.lookout.rotation.y = -yaw;
    for (const { place: { half, front, back, top }, solid } of this.solids) {
      for (let i = 0; i < 4; i++) {
        const a = i === 1 || i === 2 ? half : -half, b = i < 2 ? front : back;
        solid.xs[i] = x + a * c - b * s;
        solid.zs[i] = z + a * s + b * c;
      }
      solid.bottom = there ? y + top - 0.15 : -999;
      solid.top = there ? y + top : -998;
    }
    // From the boat: the start line on the left of the wind, and the fleets that wait behind it. An upright screen is narrow, so there the view turns to them.
    festive.look = { yaw: turn(fleet.course.from - (ctx.camera.aspect < 1 ? 2.17 : 1.85)), x: x - 1.7 * s, z: z + 1.7 * c };
    // The flag of the fleet goes up before its start, and comes down with the gun.
    this.flag.position.set(x - s * -3.9, y + 0.9, z + c * 3.9);
    const t = this.clock, race = starts.filter((g) => t > g - 110).pop() ?? NaN, last = race + (fleet.groups - 1) * fleet.between;
    this.cloth.visible = this.good && t < last && (last - t) % fleet.between < 110;
    if (!this.cloth.visible) return;
    this.cloth.rotation.y = Math.PI / 2 - (fleet.wind.from + Math.PI) + 0.12 * Math.sin(time * 2.3);
    const v = this.cloth.geometry.attributes.position!;
    for (let i = 0; i < v.count; i++) v.setZ(i, v.getX(i) * 0.14 * Math.sin(time * 9 - v.getX(i) * 7));
    v.needsUpdate = true;
  }

  /** A short horn for each start. */
  private horn({ audio, camera }: GameContext, fleet: Fleet, { starts }: Racing, ready: boolean): void {
    const from = this.heard, t = this.clock;
    this.heard = t;
    if (!ready || !this.good || !(t - from < 1) || t <= from) return;
    for (const start of starts) for (let g = 0; g < fleet.groups; g++) {
      const gun = start + g * fleet.between;
      if (gun > from && gun <= t && Math.hypot(camera.position.x - COMMITTEE.x, camera.position.z - COMMITTEE.z) < 1500) audio.play('horn-ferry', this.at.set(COMMITTEE.x, 4, COMMITTEE.z), 0.45);
    }
  }
}
