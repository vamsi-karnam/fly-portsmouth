/** The gull model: one skinned mesh with its rig. Call `update` each frame with the state of the flight. */
import { Bone, Euler, Group, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector2, Vector3 } from 'three';
import { Rng } from '../../core/rng';
import { buildBones, buildGeometry } from './geometry';
import { gullMaterials, type GullUniforms } from './material';
import { paintPlumage } from './plumage';
import {
  ACTION_SECONDS, airPose, applyAction, C, CHANNELS, groundPose, makeDrive, makePose, waterPose, type Action, type GullDrive, type Pose, strideOf,
} from './pose';
import { clamp, clamp01, lerp, smooth, wingFeathers } from './shape';

export type { Action, GullDrive } from './pose';

export { STAND, SWIM } from './rest';

const FOLDED = { shoulder: 1.08, elbow: -2.11, hand: 2.36 } as const;

interface LegBones {
  /** First channel of the leg in the pose. */
  channel: number;
  hip: Bone;
  hipAt: Vector3;
  ankle: Bone;
  foot: Bone;
}

interface WingBones {
  sign: number;
  shoulder: Bone;
  shoulderAt: Vector3;
  elbow: Bone;
  hand: Bone;
  feathers: { bone: Bone; folded: number; order: number; primary: boolean }[];
}

export class Gull {
  /** Put this in the scene. It carries the position and the attitude of the bird. */
  readonly root = new Group();
  readonly drive: GullDrive = makeDrive();
  readonly mesh: SkinnedMesh;
  /** Hold small objects in the bill: add them to this node. */
  readonly billTip = new Group();
  /** Called at the start of each down stroke. */
  onFlap: ((power: number) => void) | null = null;
  readonly triangles: number;

  private readonly uniforms: GullUniforms = { uFold: { value: new Vector2(1, 1) }, uBend: { value: new Vector2() }, uFirst: { value: 0 }, uLamp: { value: 0 } };
  private readonly bones: Bone[] = [];
  private readonly named = new Map<string, Bone>();
  private readonly skeletonRoot = new Object3D();
  private readonly wings: WingBones[] = [];
  private readonly tail: { bone: Bone; order: number; sign: number }[] = [];
  private readonly legs: LegBones[] = [];
  private readonly lids: { bone: Bone; sign: number }[] = [];
  private readonly body: Bone;
  private readonly neck1: Bone;
  private readonly neck2: Bone;
  private readonly head: Bone;
  private readonly jaw: Bone;
  private readonly tailBase: Bone;

  private readonly pose: Pose = makePose();
  private readonly air: Pose = makePose();
  private readonly ground: Pose = makePose();
  private readonly water: Pose = makePose();
  private weightGround = 1;
  private weightWater = 0;
  /** 1 = wings closed on the back. */
  private closed = 1;
  private phase = 0;
  private stride = 0;
  private time = 0;
  private alert = 0.4;
  private readonly rng = new Rng(5);

  private action: Action | null = null;
  private actionTime = 0;
  private actionSide = 1;
  private nextIdle = 5;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookRoll = 0;
  private lookYawTo = 0;
  private lookPitchTo = 0;
  private lookRollTo = 0;
  private nextLook = 1;
  private blink = 0;
  private nextBlink = 2;
  /** Direction that the player looks at, relative to the body. Used in the first-person view and while perched. */
  gazeYaw = 0;
  gazePitch = 0;
  private firstShift = 0;
  private readonly foodScale = new Vector3();
  private readonly eye = new Vector3();
  private readonly foodFirst = new Matrix4();
  /** Size of the food in first person, 0 to 1. A whole fish at the tip of the bill would hide the way ahead. */
  foodFit = 1;
  /** Gap between the primaries, radians per feather. A gull keeps the hand closed and pointed in fast flight. */
  private fingers = 0;

  constructor(options: { winter: boolean; detail: 'low' | 'high'; seed?: number }) {
    const list = buildBones();
    for (const spec of list.specs) {
      const bone = new Bone();
      bone.name = spec.name;
      const parent = spec.parent >= 0 ? list.specs[spec.parent]!.at : { x: 0, y: 0, z: 0 };
      bone.position.set(spec.at.x - parent.x, spec.at.y - parent.y, spec.at.z - parent.z);
      (spec.parent >= 0 ? this.bones[spec.parent]! : this.skeletonRoot).add(bone);
      this.bones.push(bone);
      this.named.set(spec.name, bone);
    }
    const geometry = buildGeometry(list);
    this.triangles = geometry.index!.count / 3;
    const plumage = paintPlumage(options.winter, options.detail === 'low' ? 0.5 : 1, options.detail !== 'low');
    const { colour, depth } = gullMaterials(plumage, this.uniforms);
    this.mesh = new SkinnedMesh(geometry, colour);
    this.mesh.name = 'gull';
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // The skeleton stays at the origin of the model. World positions of several kilometres would make
    // the bone matrices imprecise in 32-bit floats and the feathers would shiver.
    this.mesh.bindMode = 'detached';
    const inverses = list.specs.map((s) => new Matrix4().makeTranslation(-s.at.x, -s.at.y, -s.at.z));
    this.mesh.bind(new Skeleton(this.bones, inverses), new Matrix4());
    this.root.add(this.mesh, this.billTip);
    this.billTip.matrixAutoUpdate = false;

    this.body = this.bone('body');
    this.neck1 = this.bone('neck1');
    this.neck2 = this.bone('neck2');
    this.head = this.bone('head');
    this.jaw = this.bone('jaw');
    this.tailBase = this.bone('tail');
    for (const [side, sign, channel] of [['L', -1, C.hipL], ['R', 1, C.hipR]] as const) {
      const hip = this.bone(`hip${side}`);
      this.legs.push({ channel, hip, hipAt: hip.position.clone(), ankle: this.bone(`ankle${side}`), foot: this.bone(`foot${side}`) });
      this.lids.push({ bone: this.bone(`lid${side}`), sign });
    }
    const specs = wingFeathers();
    for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
      const shoulder = this.bone(`shoulder${side}`);
      this.wings.push({
        sign, shoulder, shoulderAt: shoulder.position.clone(), elbow: this.bone(`elbow${side}`), hand: this.bone(`hand${side}`),
        feathers: specs.map((f, i) => {
          // In the folded wing all feathers point backwards, whatever the bone that carries them does.
          const turned = f.parent === 'shoulder' ? FOLDED.shoulder : f.parent === 'elbow' ? FOLDED.shoulder + FOLDED.elbow : FOLDED.shoulder + FOLDED.elbow + FOLDED.hand;
          return { bone: this.bone(`feather${side}${i}`), folded: 1.53 - turned - f.angle, order: i, primary: f.parent === 'hand' };
        }),
      });
      for (let i = 0; i < 6; i++) this.tail.push({ bone: this.bone(`tail${side}${i}`), order: i, sign });
    }
    this.update(0);
  }

  private bone(name: string): Bone {
    return this.named.get(name)!;
  }

  get busy(): boolean {
    return this.action !== null;
  }

  act(action: Action): void {
    this.action = action;
    this.actionTime = 0;
    this.actionSide = this.rng.chance(0.5) ? 1 : -1;
    this.nextIdle = this.time + this.rng.range(6, 14);
  }

  /** The bird sees something: tall neck and a quick look. */
  startle(): void {
    this.alert = 1.25;
    this.nextLook = 0;
  }

  /**
   * First-person view: only the bill and the wings are drawn. A gull sees far to the sides, a screen does not. So the
   * wings are drawn through a lens that is `wide` times wider, and they move forward by `shift` metres. Then the
   * leading edges come into the picture at the sides during the beat and the wing roots stay outside. `rise` lifts the
   * eye above the bill, metres, so the bill stays small in a tall picture.
   */
  setFirstPerson(on: boolean, wide = 1, shift = 0, rise = 0): void {
    this.uniforms.uFirst.value = on ? wide : 0;
    this.firstShift = on ? shift : 0;
    this.eye.copy(EYE).y += rise;
    // The food has its real place nearer than the near plane. This is the same place in the picture, but larger and
    // further away.
    const k = FOOD_SCALE;
    this.foodFirst.makeScale(k, k, k).setPosition(0, this.eye.y + (-0.006 - this.eye.y) * k, this.eye.z + (-0.106 - this.eye.z) * k);
    // From above, the lower bill is only a view into the open mouth.
    this.jaw.scale.setScalar(on ? 0.001 : 1);
  }

  /** Light of the street lamps, 0 to about 1. It follows slowly, so a row of lamps does not flicker. */
  lamplight(now: number, dt: number): void {
    const u = this.uniforms.uLamp;
    u.value += (now - u.value) * (1 - Math.exp(-dt * 6));
  }

  /** Takes the pose of the current drive at once, without a blend. For the start in the air and after a teleport. */
  snap(): void {
    const { mode } = this.drive;
    this.weightGround = mode === 'ground' ? 1 : 0;
    this.weightWater = mode === 'water' ? 1 : 0;
    this.closed = mode === 'air' ? 0 : 1;
    this.phase = 0;
    this.action = null;
    this.update(0);
  }

  /** `idle` turns the small habits (looking, preening, calling) of a standing bird on. */
  update(dt: number, idle = true): void {
    const d = this.drive;
    this.time += dt;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    const still = d.mode !== 'air';
    this.weightGround += ((d.mode === 'ground' ? 1 : 0) - this.weightGround) * ease(still ? 11 : 16);
    this.weightWater += ((d.mode === 'water' ? 1 : 0) - this.weightWater) * ease(9);

    // Wing beat: slow and deep in cruise, quick when the bird brakes or starts.
    const power = clamp01(d.power);
    if (!still && power > 0.02) {
      const rate = lerp(2.5, 3.5, power) + d.flare * 1.1;
      const before = this.phase;
      this.phase += dt * rate;
      if (this.phase >= 1) {
        this.phase -= 1;
        this.onFlap?.(power);
      }
      if (before === 0 && this.phase > 0) this.onFlap?.(power);
    } else if (this.phase !== 0) {
      // Finish the beat, then glide.
      this.phase = Math.min(1, this.phase + dt * 2.6);
      if (this.phase >= 1) this.phase = 0;
    }
    this.stride = (this.stride + dt * (Math.abs(d.walk) / strideOf(d.walk) + Math.abs(d.turn) * 0.55)) % 1;
    if (d.walk === 0 && d.turn === 0) this.stride *= 1 - ease(8);

    this.habits(dt, still && idle, d);

    airPose(this.air, d, this.phase, this.time);
    if (this.weightGround > 0.001) groundPose(this.ground, d, clamp01(this.alert), this.stride, this.time);
    if (this.weightWater > 0.001) waterPose(this.water, d, clamp01(this.alert), this.time);
    const wg = this.weightGround;
    const ww = this.weightWater;
    const wa = Math.max(0, 1 - wg - ww);
    const p = this.pose;
    for (let i = 0; i < CHANNELS; i++) p[i] = this.air[i]! * wa + this.ground[i]! * wg + this.water[i]! * ww;

    // Looking around moves the head in quick steps with holds, as birds do.
    const free = this.action === 'preen' || this.action === 'eat' ? 0 : 1;
    const range = this.firstShift > 0 ? 0 : still ? 1 : 0.35;
    p[C.neck2Y]! += (this.lookYaw * 0.4 * range + this.gazeYaw * 0.35) * free;
    p[C.headY]! += (this.lookYaw * 0.6 * range + this.gazeYaw * 0.45) * free;
    p[C.headP]! += (this.lookPitch * range + this.gazePitch * 0.6) * free;
    p[C.headR]! += this.lookRoll * range * free;
    p[C.lid] = Math.max(p[C.lid]!, this.blink);

    let open = 0;
    if (this.action) {
      this.actionTime += dt;
      if (this.actionTime >= ACTION_SECONDS[this.action]) this.action = null;
      else open = applyAction(p, this.action, this.actionTime, this.actionSide, clamp01(wg + ww));
    }
    const target = still ? 1 - open : 0;
    // Opening is faster than closing: a take-off cannot wait for the wings.
    const rate = target < this.closed ? (still ? 3.2 : 8.5) : 2.7;
    this.closed += clamp(target - this.closed, -rate * dt, rate * dt);
    this.fingers = 0.001 + 0.007 * d.soar + 0.011 * d.flare;
    this.apply();
  }

  private habits(dt: number, idle: boolean, d: GullDrive): void {
    this.alert += ((d.headwind > 3 ? 0.15 : 0.38) - this.alert) * (1 - Math.exp(-dt * 0.5));
    if (this.time > this.nextLook) {
      this.nextLook = this.time + this.rng.range(0.5, idle ? 2.6 : 3.4);
      const big = this.rng.chance(0.3);
      this.lookYawTo = this.rng.range(-1, 1) * (big ? 1.25 : 0.55);
      this.lookPitchTo = this.rng.range(-0.28, 0.12);
      this.lookRollTo = this.rng.range(-1, 1) * (this.rng.chance(0.3) ? 0.35 : 0.08);
    }
    const snap = 1 - Math.exp(-dt * 17);
    this.lookYaw += (this.lookYawTo - this.lookYaw) * snap;
    this.lookPitch += (this.lookPitchTo - this.lookPitch) * snap;
    this.lookRoll += (this.lookRollTo - this.lookRoll) * snap;
    if (this.time > this.nextBlink) this.nextBlink = this.time + this.rng.range(1.4, 5);
    const until = this.nextBlink - this.time;
    this.blink = until < 0.16 ? Math.sin((until / 0.16) * Math.PI) : 0;

    if (idle && !this.action && this.time > this.nextIdle && d.walk === 0 && d.turn === 0 && d.headwind < 4) {
      const k = this.rng.next();
      this.act(k < 0.42 ? 'preen' : k < 0.66 ? 'ruffle' : k < 0.86 ? 'stretch' : 'call');
    }
    if (!idle) this.nextIdle = Math.max(this.nextIdle, this.time + 4);
  }

  private apply(): void {
    const p = this.pose;
    this.body.position.set(0, p[C.bodyY]!, 0.02 + p[C.bodyZ]!);
    this.body.rotation.set(p[C.bodyPitch]!, -p[C.bodyYaw]!, -p[C.bodyRoll]!, 'YXZ');

    const out = p[C.neckOut]!;
    this.neck1.rotation.set(p[C.neck1P]!, -p[C.neck1Y]!, 0, 'YXZ');
    this.neck2.rotation.set(p[C.neck2P]!, -p[C.neck2Y]!, 0, 'YXZ');
    this.head.rotation.set(p[C.headP]!, -p[C.headY]!, -p[C.headR]!, 'YXZ');
    this.neck2.position.copy(NECK2).z -= out * 0.5;
    this.head.position.copy(HEAD).z -= out * 0.5;
    this.jaw.rotation.x = -p[C.jaw]!;
    const lid = p[C.lid]!;
    for (const l of this.lids) l.bone.rotation.set(-0.20 * (1 - lid), 0, l.sign * lerp(0.66, -0.75, clamp01(lid)));

    this.tailBase.rotation.set(p[C.tailP]!, -p[C.tailY]!, -p[C.tailR]!, 'YXZ');
    const spread = clamp(p[C.tailSpread]!, 0, 1.15);
    for (const t of this.tail) t.bone.rotation.y = t.sign * (0.012 + 0.135 * spread) * (t.order + 0.35);

    const bend = this.uniforms.uBend.value;
    const fold = this.uniforms.uFold.value;
    const lie = smooth(0.52, 1, this.closed);
    fold.set(lie, lie);
    const shut = smooth(0, 0.72, this.closed);
    for (let side = 0; side < 2; side++) {
      const w = this.wings[side]!;
      const o = side ? C.flapR : C.flapL;
      const s = w.sign;
      const f = clamp01(Math.max(p[o + 3]! * (1 - this.closed), 0) + shut * this.closed);
      const loose = 1 - shut;
      w.shoulder.rotation.set(p[o + 1]! * loose, -s * (p[o + 2]! * loose + FOLDED.shoulder * f), s * lerp(p[o]!, 0.02, shut * 0.9), 'ZXY');
      w.shoulder.position.copy(w.shoulderAt).z -= this.firstShift;
      if (this.firstShift > 0) w.shoulder.position.y -= 0.022;
      w.elbow.rotation.set(0, -s * FOLDED.elbow * f, 0);
      w.hand.rotation.set(p[o + 1]! * 0.35 * loose, -s * FOLDED.hand * f, s * p[o + 4]! * loose, 'ZXY');
      for (const feather of w.feathers) {
        const finger = feather.primary ? (feather.order - 18) * this.fingers * loose * (1 - f) : 0;
        feather.bone.rotation.y = -s * (feather.folded * f - finger);
      }
      if (side) bend.y = p[o + 5]! * loose;
      else bend.x = p[o + 5]! * loose;
    }

    for (const l of this.legs) {
      const o = l.channel;
      l.hip.rotation.x = p[o]!;
      l.hip.position.copy(l.hipAt).y += p[C.legUp]!;
      // The thigh disappears in the belly feathers when the leg is tucked. Only the shank and the foot stay visible.
      const thigh = 1 - 0.42 * smooth(-0.4, -1.4, p[o]!);
      l.hip.scale.setScalar(thigh);
      l.ankle.scale.setScalar(1 / thigh);
      l.ankle.rotation.x = p[o + 1]!;
      l.foot.rotation.x = p[o + 2]!;
      l.foot.scale.x = p[C.web]!;
    }

    this.skeletonRoot.updateMatrixWorld(true);
    this.mesh.skeleton.update();
    // The holder of the food follows the head bone.
    this.billTip.matrix.copy(this.head.matrixWorld).multiply(this.firstShift > 0 ? this.foodFirst : BILL_TIP);
    if (this.firstShift > 0) this.billTip.matrix.scale(this.foodScale.setScalar(this.foodFit));
    this.billTip.matrixWorldNeedsUpdate = true;
  }

  /**
   * Places the model for the first-person view: the head looks exactly like the camera, and the body and the wings
   * follow from the pose. So the bill keeps its place in the picture during each manoeuvre.
   */
  hangOn(camera: Vector3, turn: Quaternion): void {
    this.root.quaternion.setFromRotationMatrix(this.head.matrixWorld).invert().premultiply(turn);
    this.root.position.copy(this.eye).applyMatrix4(this.head.matrixWorld).applyQuaternion(this.root.quaternion).negate().add(camera);
  }
}

const NECK2 = new Vector3(0, 0.006, -0.05);
const HEAD = new Vector3(0, 0.007, -0.043);
const EYE = new Vector3(0, 0.034, -0.045);
/** Holder of the food in the bill. */
const BILL_TIP = new Matrix4().compose(new Vector3(0, -0.008, -0.106), new Quaternion().setFromEuler(new Euler(0, 0, 0)), new Vector3(1, 1, 1));
const FOOD_SCALE = 2.6;
