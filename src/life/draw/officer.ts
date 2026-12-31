/**
 * The officer at the door of the police station, for the end of "The lost passport". The body is one of the people of the city
 * with a white shirt, a dark vest and a cap: a plain uniform without any badge. The scene in src/ui/passport-scene.ts moves it.
 */
import { Vector3 } from 'three';
import { Batch } from './batch';
import { JOINT } from './material';
import { bodyShape } from './people-shapes';
import { Figure } from './pose';
import { BONE, type Shape } from './shape';

type V = readonly [number, number, number];

/** Navy black of the uniform, the white shirt, and the skin as in the other people: 0 light to 1 dark. */
const CLOTH = 0x1a2130, SHIRT = 0xf1f4f6, SKIN = 0.42;
const DARK = 0x171d2a, BAND = 0x2b3447, SHINE = 0x0b0d12;
/** Places in the list of angles, see pose.ts. */
export const LEAN = 10, NOD = 11, HEAD = 12;
/** Decides the colour of the hair: dark brown. */
export const SEED = 0.055;
/** A little taller than the rest. */
export const SIZE = 1.03;

const ring = (y: number, rx: number, rz: number, z = 0, n = 12): V[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return [Math.cos(a) * rx, y, z + Math.sin(a) * rz] as const;
  });

/** The body under the uniform. */
export const officerBody = (): Shape => bodyShape('man', true);

/** Puts the uniform on it. */
export function officerShape(s: Shape): Shape {
  // Vest over the shirt, open at the neck, with a tie, two pockets and a radio on the shoulder.
  s.bone(BONE.torso).ink(DARK).loft([ring(1.415, 0.172, 0.101), ring(1.33, 0.196, 0.126), ring(1.12, 0.171, 0.114), ring(0.985, 0.17, 0.12)], [false, false]);
  s.both((t, side) => void t.bar([0.1 * side, 1.455, 0.05], [0.1 * side, 1.4, -0.105], 0.036, 0.034, 4));
  s.ink(SHIRT).both((t) => void t.quad([0.006, 1.36, -0.13], [0.05, 1.44, -0.105], [0.02, 1.475, -0.09], [0.002, 1.44, -0.115]));
  s.ink(SHINE).box(0, 1.4, -0.122, 0.034, 0.1, 0.014, 0.8);
  s.ink(BAND).both((t) => void t.box(0.095, 1.22, -0.122, 0.09, 0.1, 0.03, 0.9));
  s.ink(SHINE).box(0.118, 1.385, -0.122, 0.035, 0.07, 0.03).box(0.118, 1.44, -0.118, 0.008, 0.06, 0.008);
  // Belt with pouches.
  s.bone(BONE.none).ink(SHINE).loft([ring(0.985, 0.176, 0.122), ring(0.935, 0.178, 0.125)], [false, false]).both((t) => void t.box(0.15, 0.94, -0.07, 0.05, 0.09, 0.06).box(0.17, 0.92, 0.04, 0.05, 0.12, 0.07));
  // Dark patches on the shoulders of the shirt.
  s.ink(DARK).bone(BONE.armR).box(0.178, 1.437, 0, 0.075, 0.012, 0.07).bone(BONE.armL).box(-0.178, 1.437, 0, 0.075, 0.012, 0.07);

  // The cap: a band, a flat wide crown that rises to the front, and a shiny peak.
  const y = JOINT.neck + 0.151 + 0.05, z = -0.01;
  s.bone(BONE.neck).ink(BAND).loft([ring(y + 0.052, 0.112, 0.127, z), ring(y, 0.107, 0.122, z)], [false, false]);
  s.ink(DARK).at(0, 0, 0, 0).loft([ring(y + 0.115, 0.115, 0.125, z), ring(y + 0.108, 0.15, 0.163, z - 0.008), ring(y + 0.088, 0.152, 0.166, z - 0.01), ring(y + 0.05, 0.112, 0.127, z)], [true, false]);
  const peak = (r: number, out: number, down: number): V[] => [-1, -0.62, -0.2, 0.2, 0.62, 1].map((k) => [Math.sin(k * 1.15) * r, y + 0.006 - down, z - 0.02 - Math.cos(k * 1.15) * out] as const);
  const near = peak(0.106, 0.1, 0), far = peak(0.118, 0.182, 0.034);
  s.ink(SHINE);
  for (let i = 0; i < 5; i++) {
    s.quad(near[i]!, near[i + 1]!, far[i + 1]!, far[i]!).quad(far[i]!, far[i + 1]!, near[i + 1]!, near[i]!);
  }
  s.bone(BONE.none);
  return s;
}

export class Officer {
  readonly batch: Batch;
  readonly figure = new Figure();
  readonly at = new Vector3();
  yaw = 0;
  /** 0 to 1: fades in and out like all people. */
  shown = 0;
  private readonly id: number;
  private readonly place = { x: 0, y: 0, z: 0 };

  /** "shape" is the finished officerShape(), which the caller makes in steps of its own. */
  constructor(shape: ReturnType<Shape['build']>) {
    this.batch = new Batch('officer', 1, [shape]);
    this.id = this.batch.add(0);
    this.batch.colour(this.id, 2, SHIRT, SKIN);
    this.batch.put(this.id, 0, 0, 0, 0, SEED);
    this.write();
  }

  /** World place of a hand, or of the air above the head with side 0. */
  hand(side: 1 | -1, out: Vector3): Vector3 {
    const { place } = this;
    this.figure.hand(side, place);
    return this.point(place.x, place.y, place.z, out);
  }

  /** A point of the body in the world: to the right, up and to the back. */
  point(x: number, y: number, z: number, out: Vector3): Vector3 {
    const c = Math.cos(this.yaw) * SIZE, s = Math.sin(this.yaw) * SIZE;
    return out.set(this.at.x + c * x - s * z, this.at.y + y * SIZE, this.at.z + s * x + c * z);
  }

  /** Bends an arm so that the hand comes to a place in the world, or as near as it can. "share" 0 to 1 mixes it with the present pose. */
  reach(side: 1 | -1, to: Vector3, share: number): void {
    if (share <= 0) return;
    const { a } = this.figure;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = to.x - this.at.x, dz = to.z - this.at.z;
    const x = (c * dx + s * dz) / SIZE, up = (to.y - this.at.y) / SIZE - JOINT.waist, back = (c * dz - s * dx) / SIZE;
    // Into the frame of the leaning chest, from the shoulder.
    const lc = Math.cos(a[LEAN]!), ls = Math.sin(a[LEAN]!);
    const y = lc * up - ls * back + JOINT.waist - JOINT.shoulder, z = ls * up + lc * back;
    const wide = Math.atan2(x - JOINT.shoulderX * side, -y);
    const down = Math.hypot(x - JOINT.shoulderX * side, y);
    const upper = JOINT.shoulder - JOINT.elbow, fore = 0.29;
    const far = Math.min(upper + fore - 0.01, Math.max(0.12, Math.hypot(down, z)));
    const elbow = Math.acos(Math.min(1, Math.max(-1, (far * far - upper * upper - fore * fore) / (2 * upper * fore))));
    const shoulder = Math.atan2(-z, down) - Math.atan2(fore * Math.sin(elbow), upper + fore * Math.cos(elbow));
    const [S, E, O] = side > 0 ? [5, 7, 9] : [4, 6, 8];
    a[S!] = a[S!]! + (shoulder - a[S!]!) * share;
    a[E!] = a[E!]! + (elbow - a[E!]!) * share;
    a[O!] = a[O!]! + (wide * side - a[O!]!) * share;
  }

  /** After a change of the angles, the place or the fade. */
  write(): void {
    const { batch, id, figure, at } = this;
    batch.mesh.visible = this.shown > 0;
    if (!batch.mesh.visible) return;
    batch.colour(id, 1, CLOTH, this.shown);
    figure.write(batch, id);
    batch.put(id, 0, figure.head, 0, 0, SEED);
    batch.place(id, at.x, at.y + figure.sink, at.z, this.yaw, 0, 0, SIZE);
    batch.flush();
  }
}
