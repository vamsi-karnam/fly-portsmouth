/**
 * The end of "The lost passport": the gull sits down on the planter before the police station, an officer takes the passport,
 * says thank you and throws a chip. It plays by itself in seven to eight seconds. The bird asks this scene for its place
 * and for the camera (see SceneLead in core/contracts.ts).
 */
import { Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, type BufferGeometry, type Object3D, type PerspectiveCamera } from 'three';
import type { GameContext, SceneLead } from '../core/contracts';
import { beforeDoor, STATION } from '../landmarks/police-place';
import { beakMesh } from '../life/draw/crowd';
import { HEAD, LEAN, NOD, Officer, SEED } from '../life/draw/officer';
import { VOICE } from '../life/sim/person';
import { PERCH } from './passport-rule';
import { openView } from './poster-rule';

/** What the officer says. The voice has the same words. */
export const THANKS = 'Good work, Billy!';
/** Above the ground on which the gull stands, metres. The body is measured from its middle. */
const STAND = 0.172;
/** Height of the step before the door. */
const STEP = 0.12;
/** The officer comes out of the door, takes the passport here, and goes a step back for the throw: to the right and out, metres. */
const DOOR = { right: 0.1, out: 0.45 }, STOP = { right: 1.36, out: 1.86 }, BACK = { right: 0.9, out: 1.68 };

/** The moments of the scene, seconds after the gull has sat down. */
export const BEATS = { ask: 0.1, take: 0.75, thanks: 1.05, pocket: 2.35, chip: 2.75, swing: 3.0, throw: 3.35, catch: 4.1, gulp: 4.75, back: 5.35, end: 6.3 } as const;
/** The way of the camera to its place, and the shortest time for the way of the gull. */
const ARRIVE = 1.3;
/** The camera: place and point of view, to the right, out and up from the door. */
const EYE = { right: 0.45, out: 4.8, up: 1.4 }, VIEW = { right: 1.8, out: 2.04, up: 1.39 };
/** On a tall screen the officer must fit beside the gull. */
const TALL = { right: 1.56, wide: 1.16 };
/** Half of what must fit into the picture at the place of the two, metres. */
const HALF = { wide: 1.02, high: 0.92 };

const smooth = (a: number, b: number, t: number): number => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Up, there, and down again. */
const pulse = (t: number, a: number, b: number, c: number, d: number): number => smooth(a, b, t) * (1 - smooth(c, d, t));
const turnTo = (a: number, b: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
const heading = (from: { x: number; z: number }, to: { x: number; z: number }): number => Math.atan2(to.x - from.x, -(to.z - from.z));

export interface SceneProps {
  /** The booklet in the beak now, and the one for the hand of the officer. */
  given: Object3D;
  /** Cuts instead of movements of the camera. */
  still: boolean;
  /** Runs once, at the end or when the player skips it. */
  done(): void;
}

export class HandoverScene implements SceneLead {
  readonly body = { air: true, power: 0.7, flare: 0, walk: 0, height: 1, gazeYaw: 0, gazePitch: 0 };
  act: SceneLead['act'] = null;
  time = 0;
  /** Seconds until the gull sits. */
  private readonly landing: number;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly speed = new Vector3();
  private readonly yaw0: number;
  private readonly yaw1: number;
  /** At the end the gull looks along the street, so that the way for the next flight is free. */
  private readonly yaw2: number;
  private readonly wide: number;
  private readonly eye = new Vector3();
  private readonly view1 = new Vector3();
  private readonly turn = new Quaternion();
  /** The camera of the player when the scene began. */
  private start: { at: Vector3; turn: Quaternion } | null = null;
  private cut: boolean;
  private readonly chip: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly chipFrom = new Vector3();
  private readonly mouth = new Vector3();
  private readonly hand = new Vector3();
  private readonly above = new Vector3();
  private readonly aim = new Vector3();
  private readonly look = new Matrix4();
  private readonly goal = new Vector3();
  private readonly turned = new Quaternion();
  private stage = 0;
  private over = false;

  constructor(private readonly ctx: GameContext, private readonly officer: Officer, private readonly props: SceneProps) {
    const { player, world } = ctx;
    const at = (p: { right: number; out: number; up: number }, out: Vector3) => {
      const { x, z } = beforeDoor(p.right, p.out);
      return out.set(x, STATION.ground + p.up, z);
    };
    this.from.copy(player.position);
    this.to.set(PERCH.x, STATION.ground + PERCH.up + STAND, PERCH.z);
    const way = this.from.distanceTo(this.to);
    this.landing = Math.max(0.7, Math.min(1.7, 0.45 + way / 7));
    // It leaves with the speed that it has. From inside the porch it first goes out to the street.
    if (player.mode === 'perched') this.speed.set(this.to.x - this.from.x, 2.2, this.to.z - this.from.z).multiplyScalar(0.8);
    else this.speed.copy(player.velocity).multiplyScalar(this.landing).clampLength(0, way * 1.6);
    const out = (player.position.x - STATION.x) * Math.sin(STATION.yaw) - (player.position.z - STATION.z) * Math.cos(STATION.yaw);
    if (out < 1.7) {
      const street = beforeDoor(0, 3);
      this.speed.set(street.x - STATION.x, 1, street.z - STATION.z);
    }
    this.yaw0 = player.yaw;
    const stop = beforeDoor(STOP.right, STOP.out);
    this.yaw1 = turnTo(this.yaw0, heading(this.to, stop));
    this.yaw2 = turnTo(this.yaw1, STATION.yaw - Math.PI / 2 - 0.15);
    at(EYE, this.eye);
    this.wide = ctx.camera.aspect < 1 ? TALL.wide : HALF.wide;
    at(ctx.camera.aspect < 1 ? { ...VIEW, right: TALL.right } : VIEW, this.view1);
    this.cut = props.still || player.view === 'first';
    const { x, y, z } = ctx.camera.position;
    // Never through a wall.
    if (!openView([x, y, z], [this.eye.x, this.eye.y, this.eye.z], (a, b) => world.surface(a, b, Math.max(y, this.eye.y) + 1).y)) this.cut = true;

    officer.shown = 0.01;
    officer.figure.a.fill(0);
    officer.yaw = STATION.yaw;
    officer.write();
    // A generous one, that can be seen in the air also in the light of the lamps.
    this.chip = new Mesh((beakMesh('chips') as Mesh).geometry, new MeshLambertMaterial({ vertexColors: true, emissive: 0x9a7430, emissiveIntensity: ctx.env.lamps * 0.8 }));
    this.chip.visible = false;
    this.chip.scale.setScalar(1.45);
    props.given.visible = false;
    ctx.scene.add(officer.batch.mesh, this.chip, props.given);
  }

  /** Everything is as at the end of the scene, at once. */
  skip(): void {
    this.finish();
  }

  /** Seconds since the gull has sat down. */
  private get beat(): number {
    return this.time - Math.max(ARRIVE, this.landing);
  }

  move(dt: number): void {
    if (this.over) return;
    this.time += dt;
    this.gull();
    this.people(dt);
    this.things();
    this.ctx.life.makeRoom?.(this.view1.x, this.view1.z, 6);
    if (this.beat >= BEATS.end) this.finish();
  }

  // ------------------------------------------------------------------ the gull

  private gull(): void {
    const { player } = this.ctx;
    const { body, beat } = this;
    const s = Math.min(1, this.time / this.landing);
    body.air = s < 0.97;
    const p = player.position;
    const s2 = s * s, s3 = s2 * s;
    // A curve from the place and the speed at the start, that comes down on the planter from above.
    const a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = 3 * s2 - 2 * s3, d = s3 - s2;
    p.set(a * this.from.x + b * this.speed.x + c * this.to.x, a * this.from.y + b * this.speed.y + c * this.to.y + d * -1.1, a * this.from.z + b * this.speed.z + c * this.to.z);
    p.y = Math.max(p.y, this.ctx.world.surface(p.x, p.z, p.y + 0.4).y + STAND);
    body.height = Math.max(0, p.y - this.to.y) + (s < 1 ? 0.2 : 0);
    body.flare = smooth(0.35, 0.8, s);
    body.power = 0.6 + 0.4 * smooth(0.3, 0.7, s);
    const away = smooth(BEATS.back - 0.2, BEATS.back + 0.5, beat);
    player.yaw = this.yaw0 + (this.yaw1 - this.yaw0) * smooth(0.2, 1, s) + (this.yaw2 - this.yaw1) * away;
    body.walk = 0.25 * pulse(beat, BEATS.back - 0.2, BEATS.back, BEATS.back + 0.3, BEATS.back + 0.5);
    player.pitch = 0.45 * smooth(0.3, 0.75, s) * (1 - smooth(0.85, 1, s));

    // It looks up to the face, down at its present, and then never takes its eyes off the chip.
    const face = this.officer.point(0, 1.62, -0.1, this.aim);
    const target = beat > BEATS.pocket + 0.1 && beat < BEATS.catch ? this.chipPlace(this.aim) : face;
    const flat = Math.hypot(target.x - p.x, target.z - p.z);
    const watch = smooth(-0.3, 0.3, beat) * (1 - smooth(BEATS.catch - 0.05, BEATS.catch + 0.1, beat));
    const offering = pulse(beat, 0, BEATS.ask + 0.2, BEATS.take, BEATS.take + 0.3);
    body.gazeYaw = Math.max(-1, Math.min(1, turnTo(0, heading(p, target) - player.yaw))) * watch;
    body.gazePitch = Math.max(-0.4, Math.min(1.1, Math.atan2(target.y - p.y - 0.2, flat))) * watch * (1 - 0.75 * offering);
  }

  // ------------------------------------------------------------------ the officer

  private people(dt: number): void {
    const { officer, beat, ctx } = this;
    const { figure } = officer;
    const from = beforeDoor(DOOR.right, DOOR.out), to = beforeDoor(STOP.right, STOP.out), rest = beforeDoor(BACK.right, BACK.out);
    const start = Math.max(ARRIVE, this.landing) - 1.35;
    const s = Math.min(1, Math.max(0, (this.time - start) / 1.4));
    // An even walk with a soft stop.
    const k = s < 0.7 ? s / 0.85 : 1 - (1 - s) ** 2 / 0.51;
    const old = this.walked;
    const off = smooth(BEATS.take + 0.35, BEATS.pocket - 0.2, beat);
    officer.at.set(from.x + (to.x - from.x) * k + (rest.x - to.x) * off, STATION.ground + STEP, from.z + (to.z - from.z) * k + (rest.z - to.z) * off);
    this.walked = k * Math.hypot(to.x - from.x, to.z - from.z) - off * Math.hypot(rest.x - to.x, rest.z - to.z);
    const step = this.walked - old;
    const along = heading(from, to);
    officer.yaw = along + (turnTo(along, heading(to, this.to)) - along) * smooth(0.55, 1, s);
    officer.shown = Math.max(0.01, smooth(0, 0.35, s));
    figure.update(dt, 'stand', 'free', dt > 0 ? Math.abs(step) / dt : 0, step, this.time, 1, 0, 0, SEED);
    const { a } = figure;
    // Bends down a little to take the passport, and nods with the words.
    const take = pulse(beat, BEATS.ask, BEATS.take - 0.12, BEATS.take + 0.05, BEATS.take + 0.6);
    a[LEAN] = 0.02 + 0.2 * take;
    const say = beat - BEATS.thanks;
    a[NOD] = 0.26 * (1 - smooth(BEATS.end - 0.6, BEATS.end, beat)) * smooth(-0.8, 0, beat) + (say > 0 && say < 1.4 ? 0.09 * Math.sin(say * 9) * Math.exp(-say) : 0);
    a[HEAD] = 0;
    const mouth = ctx.player.bill(this.mouth);
    if (beat < BEATS.take) officer.reach(1, mouth, take);
    else {
      // The passport goes to the chest and stays there.
      officer.point(0.06, 1.17, -0.27, this.hand);
      const home = smooth(BEATS.take, BEATS.take + 0.55, beat);
      this.hand.lerpVectors(mouth, this.hand, home);
      officer.reach(1, this.hand, 1);
    }
    this.throwing(beat);
    officer.write();
  }
  private walked = 0;

  /** The left hand takes a chip out of a pocket and throws it from below. */
  private throwing(beat: number): void {
    const { officer } = this;
    const pocket = officer.point(-0.2, 0.93, -0.06, this.aim);
    officer.reach(-1, pocket, smooth(BEATS.pocket, BEATS.pocket + 0.3, beat) * (1 - smooth(BEATS.chip, BEATS.swing, beat)));
    if (beat < BEATS.chip) return;
    const t = beat - BEATS.swing, long = BEATS.throw - BEATS.swing;
    // Back, then forwards and up, then slowly down.
    const swing = -0.55 * pulse(t, -0.2, 0.02, 0.05, long) + 1.02 * pulse(t, 0.05, long + 0.12, long + 0.45, long + 1.2);
    const { a } = officer.figure;
    const share = smooth(BEATS.chip, BEATS.swing - 0.02, beat);
    a[4] = a[4]! + (swing - a[4]!) * share;
    a[6] = a[6]! + (0.3 + 0.35 * smooth(0, long + 0.1, t) - a[6]!) * share;
    a[8] = a[8]! * (1 - share) + 0.05 * share;
  }

  // ------------------------------------------------------------------ passport and chip

  /** Where the chip is now: in the hand, or on its way. */
  private chipPlace(out: Vector3): Vector3 {
    const { beat } = this;
    if (beat < BEATS.throw) return this.officer.hand(-1, out);
    const s = Math.min(1, (beat - BEATS.throw) / (BEATS.catch - BEATS.throw));
    return out.lerpVectors(this.chipFrom, this.mouth, s).setY(this.chipFrom.y + (this.mouth.y - this.chipFrom.y) * s + 4 * 0.42 * s * (1 - s));
  }

  private things(): void {
    const { ctx, officer, beat, chip, props } = this;
    const { player, audio, events } = ctx;
    /** True once, when this moment comes. */
    const now = (n: number, at: number): boolean => this.stage === n && beat >= at && ++this.stage > 0;
    if (now(0, BEATS.take)) {
      player.load = null;
      props.given.visible = true;
    }
    // The words follow the officer.
    officer.point(0, 1.98, 0, this.above);
    if (now(1, BEATS.thanks)) {
      audio.say('praise', this.above, VOICE.busdriver);
      events.emit('speech', { text: THANKS, at: this.above, who: 'person', by: this.officer });
    }
    if (now(2, BEATS.chip)) chip.visible = true;
    if (now(3, BEATS.throw)) {
      officer.hand(-1, this.chipFrom);
      audio.play('flap', player.position, 0.25);
    }
    if (now(4, BEATS.catch - 0.1)) this.act = 'snap';
    if (now(5, BEATS.catch)) {
      chip.rotation.set(0, 0, 0);
      chip.position.set(0, 0, 0);
      chip.scale.setScalar(1.15);
      player.load = chip;
    }
    if (now(6, BEATS.catch + 0.25)) this.act = 'eat';
    if (now(7, BEATS.gulp)) {
      player.load = null;
      audio.play('gulp', player.position);
    }
    if (props.given.visible) {
      officer.hand(1, props.given.position);
      props.given.position.addScaledVector(this.goal.set(Math.sin(officer.yaw), 0.3, -Math.cos(officer.yaw)), 0.05);
      props.given.rotation.set(0.9 * smooth(BEATS.take, BEATS.take + 0.5, beat), -officer.yaw - 1.2, 0, 'YXZ');
    }
    if (beat >= BEATS.chip && beat < BEATS.catch) {
      this.chipPlace(chip.position);
      const t = Math.max(0, beat - BEATS.throw);
      chip.rotation.set(t * 9, t * 5, -officer.yaw);
      if (!t) chip.position.y -= 0.03;
    }
  }

  // ------------------------------------------------------------------ the camera

  view(camera: PerspectiveCamera): void {
    if (this.over) return;
    this.start ??= { at: camera.position.clone(), turn: camera.quaternion.clone() };
    const { beat } = this;
    const into = this.cut ? 1 : smooth(0, ARRIVE, this.time);
    const back = this.cut ? 0 : smooth(BEATS.back, BEATS.end, beat);
    // Closer in the few seconds of the scene, so little that nobody notices it.
    const near = this.props.still ? 0 : 0.22 * smooth(0, BEATS.back, beat);
    this.goal.copy(this.eye).lerp(this.view1, near / this.eye.distanceTo(this.view1));
    this.turn.setFromRotationMatrix(this.look.lookAt(this.goal, this.view1, camera.up));
    const far = this.goal.distanceTo(this.view1);
    const tan = Math.max(HALF.high / far, this.wide / far / camera.aspect);
    const zoom = Math.tan((camera.fov * Math.PI) / 360) / tan;
    // At the end the bird has already put its own camera behind the gull.
    const home = back > 0 ? this.aim.copy(camera.position) : this.start.at;
    const homeTurn = back > 0 ? this.turned.copy(camera.quaternion) : this.start.turn;
    const k = back > 0 ? 1 - back : into;
    camera.position.lerpVectors(home, this.goal, k);
    camera.quaternion.copy(homeTurn).slerp(this.turn, k);
    this.zoom(camera, 1 + (zoom - 1) * k);
  }

  private zoom(camera: PerspectiveCamera, zoom: number): void {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private finish(): void {
    if (this.over) return;
    this.over = true;
    const { ctx, officer, props, chip } = this;
    const { player, camera } = ctx;
    if (player.load) player.load = null;
    chip.removeFromParent();
    this.zoom(camera, 1);
    player.position.copy(this.to);
    player.yaw = this.yaw2;
    player.pitch = 0;
    // The officer stands there and waves until the gull has gone.
    const to = beforeDoor(BACK.right, BACK.out);
    officer.at.set(to.x, STATION.ground + STEP, to.z);
    officer.yaw = heading(to, this.to);
    officer.shown = 1;
    props.given.visible = false;
    props.done();
  }
}
