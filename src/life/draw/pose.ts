/**
 * Movements of people. Each activity gives target angles for the limbs, and the figure moves smoothly towards them, so
 * any activity can follow any other. Angles as in material.ts: positive swings a limb forward, knees are negative.
 */
import type { Arms, Stance } from '../sim/person';
import type { Batch } from './batch';
import { JOINT } from './material';

/** Places in the list of angles. */
const TL = 0, TR = 1, KL = 2, KR = 3, SL = 4, SR = 5, EL = 6, ER = 7, OL = 8, OR = 9, LEAN = 10, NOD = 11, HEAD = 12;
const COUNT = 13;
const want = new Float32Array(COUNT);
const wave = Math.sin;

const both = (shoulder: number, elbow: number, out: number) => {
  want[SL] = want[SR] = shoulder;
  want[EL] = want[ER] = elbow;
  want[OL] = want[OR] = out;
};
const right = (shoulder: number, elbow: number, out: number) => {
  want[SR] = shoulder;
  want[ER] = elbow;
  want[OR] = out;
};
const left = (shoulder: number, elbow: number, out: number) => {
  want[SL] = shoulder;
  want[EL] = elbow;
  want[OL] = out;
};
/** 0 to 1 and back: a slow repeated action such as a bite. */
const beat = (t: number, every: number, share: number): number => {
  const f = (t / every) % 1;
  return f < share ? Math.sin((f / share) * Math.PI) : 0;
};

export class Figure {
  readonly a = new Float32Array(COUNT);
  /** Height of the body above the feet because of the pose: negative when seated. */
  sink = 0;
  private phase = 0;
  private fresh = true;

  /**
   * One frame. "walked" is the distance since the last frame, "t" runs for each person with an own offset, "seat" is the
   * height of the seat, "look" where the head turns (radians, right is positive).
   */
  update(dt: number, stance: Stance, arms: Arms, speed: number, walked: number, t: number, scale: number, seat: number, look: number, seed: number): void {
    want.fill(0);
    let bob = 0;
    const pace = Math.min(1, speed / 0.7);
    const run = Math.min(1, Math.max(0, (speed / scale - 2.1) / 0.9));
    if (stance === 'sit' || stance === 'wheel') {
      const cross = seed % 1 > 0.7 && stance === 'sit';
      want[TL] = 1.5;
      want[TR] = cross ? 1.75 : 1.5;
      want[KL] = -1.45;
      want[KR] = cross ? -1.1 : -1.4;
      want[LEAN] = stance === 'sit' ? -0.06 : 0;
      both(0.42, 0.75, 0.05);
      bob = seat + 0.09 - JOINT.hip * scale;
    } else if (stance === 'floor') {
      // On a towel: legs out in front, hands behind the back.
      const up = seed % 1 > 0.45;
      want[TL] = up ? 2.15 : 1.5;
      want[KL] = up ? -1.75 : -0.12;
      want[TR] = 1.5;
      want[KR] = -0.16;
      both(-0.5, 0.05, 0.16);
      want[LEAN] = -0.2;
      bob = 0.14 - JOINT.hip * scale;
    } else if (stance === 'lie') {
      want[TL] = seed % 1 > 0.5 ? 0.9 : 0.08;
      want[KL] = seed % 1 > 0.5 ? -1.5 : -0.06;
      want[TR] = 0.03;
      both(0.12, 0.1, 0.28);
    } else {
      const swing = (0.3 + 0.09 * Math.min(2, speed)) * (1 - run) + 0.72 * run;
      const stride = 3.6 * Math.sin(swing) * scale * (1 + 0.5 * run);
      this.phase = (this.phase + (walked / stride) * Math.PI * 2) % (Math.PI * 2);
      const s = Math.sin(this.phase), c = Math.cos(this.phase);
      const amount = swing * pace;
      want[TL] = s * amount + 0.02 + 0.16 * run;
      want[TR] = -s * amount + 0.02 + 0.16 * run;
      want[KL] = -(0.06 + pace * ((0.72 + 0.8 * run) * Math.max(0, c) ** 1.4 + 0.12));
      want[KR] = -(0.06 + pace * ((0.72 + 0.8 * run) * Math.max(0, -c) ** 1.4 + 0.12));
      want[SL] = -s * amount * 0.75;
      want[SR] = s * amount * 0.75;
      want[EL] = want[ER] = 0.16 + 0.18 * pace + 1.25 * run;
      want[OL] = want[OR] = 0.07;
      want[LEAN] = 0.03 * pace + 0.13 * run;
      bob = -(1 - Math.abs(c)) * 0.035 * pace * scale;
      if (pace < 0.2) {
        // Nobody stands like a post: the weight goes from one leg to the other.
        const shift = wave(t * 0.35 + seed * 9) * 0.05;
        want[TL] += shift;
        want[TR] -= shift;
        want[KL] -= Math.max(0, shift) * 2;
        want[KR] -= Math.max(0, -shift) * 2;
        want[HEAD] = wave(t * 0.23 + seed * 20) * 0.35;
      }
    }
    const s = t + seed * 11;
    switch (arms) {
      case 'free': break;
      case 'phone': right(0.72, 1.75, -0.12); want[NOD] = 0.42; want[HEAD] = 0; break;
      case 'call': right(0.9, 2.5, 0.32); want[HEAD] = 0.1; break;
      // Everybody has an own rhythm. Between two bites the food rests in front of the chest.
      case 'eat': {
        const b = beat(s, 4.6 + (seed % 1) * 4.2, 0.3);
        right(0.3 + 0.66 * b, 1.18 + 0.94 * b, -0.06 - 0.1 * b);
        want[NOD] = 0.08 + 0.14 * b;
        break;
      }
      case 'tray': {
        const b = beat(s, 2.9 + (seed % 1) * 2.6, 0.55);
        left(0.34, 1.26, -0.18);
        right(0.32 + 0.64 * b, 1.24 + 0.88 * b, -0.14);
        want[NOD] = 0.3 - 0.14 * b;
        break;
      }
      case 'guard': both(0.62, 2.0, -0.3); want[LEAN] += 0.2; want[NOD] = -0.1; break;
      case 'photo': both(1.22, 1.3, -0.26); want[NOD] = -0.05; break;
      case 'point': right(1.9 + 0.06 * wave(t * 7), 0.06, 0.05); want[NOD] = -0.3; break;
      case 'shoo': {
        const k = wave(t * 9);
        both(1.75 + 0.55 * k, 0.45 - 0.25 * k, 0.45);
        want[SL] = 1.75 - 0.55 * k;
        want[LEAN] += 0.1;
        break;
      }
      case 'shock': both(2.75, 0.35, 0.34); want[NOD] = -0.35; want[LEAN] -= 0.12; break;
      case 'empty': right(0.75, 1.35, -0.05); left(0.35, 0.9, 0.15); want[NOD] = 0.5; break;
      case 'fist': right(2.15 + 0.25 * wave(t * 15), 1.25 - 0.45 * wave(t * 15), 0.1); left(0.1, 0.5, 0.35); want[NOD] = -0.3; want[LEAN] += 0.05; break;
      case 'laugh': {
        const k = Math.abs(wave(t * 8));
        both(0.45, 1.7, -0.22);
        want[LEAN] += -0.1 + 0.09 * k;
        want[NOD] = -0.28 + 0.12 * k;
        break;
      }
      case 'wave': right(2.7, 0.35, 0.2 + 0.35 * wave(t * 7)); want[NOD] = -0.1; break;
      case 'talk': {
        const k = wave(t * 2.3 + seed * 5), on = wave(t * 0.7 + seed * 14) > -0.2 ? 1 : 0;
        right(0.35 + 0.2 * k * on, 1.1 + 0.4 * wave(t * 3.1) * on, 0.12);
        want[NOD] = 0.06 * wave(t * 1.7);
        break;
      }
      case 'push': both(0.62, 0.62, -0.02); break;
      case 'pull': right(-0.42, 0.12, 0.12); break;
      case 'umbrella': right(0.5, 1.95, 0.02); break;
      case 'fish': both(0.62, 0.95, -0.2); want[NOD] = 0.1; break;
      case 'lead': right(0.42, 0.5, 0.12); break;
      case 'drink': {
        const b = beat(s, 6 + (seed % 1) * 6, 0.24);
        right(0.32 + 0.7 * b, 1.25 + 0.9 * b, -0.04);
        want[NOD] = -0.12 * b;
        break;
      }
      case 'handlebar': both(0.95, 0.45, -0.05); break;
      case 'up': want[NOD] = -0.55; break;
    }
    want[HEAD] = want[HEAD]! * (look ? 0.2 : 1) + look;

    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 9);
    this.fresh = false;
    // Legs follow the ground exactly while walking, otherwise the feet slide.
    const legs = stance === 'stand' && pace > 0.5 ? Math.min(1, k * 2.4) : k;
    for (let i = 0; i < COUNT; i++) this.a[i] = this.a[i]! + (want[i]! - this.a[i]!) * (i < 4 ? legs : k);
    this.sink += (bob - this.sink) * k;
  }

  write(batch: Batch, id: number): void {
    const { a } = this;
    batch.put(id, 3, a[TL]!, a[TR]!, a[KL]!, a[KR]!);
    batch.put(id, 4, a[SL]!, a[SR]!, a[EL]!, a[ER]!);
    batch.put(id, 5, a[OL]!, a[OR]!, a[LEAN]!, a[NOD]!);
  }
  get head(): number {
    return this.a[HEAD]!;
  }

  /** Place of a hand in the frame of a standing body of size 1: x right, y up, z back. The same steps as in the shader. */
  hand(side: 1 | -1, out: { x: number; y: number; z: number }): void {
    const { a } = this;
    const shoulder = a[side > 0 ? SR : SL]!, elbow = a[side > 0 ? ER : EL]!, wide = a[side > 0 ? OR : OL]! * side;
    // Fore arm around the elbow, arm around the shoulder.
    let y = -0.29 * Math.cos(elbow), z = -0.29 * Math.sin(elbow);
    y += JOINT.elbow - JOINT.shoulder;
    const c = Math.cos(shoulder), s = Math.sin(shoulder);
    [y, z] = [c * y - s * z, s * y + c * z];
    // Outwards.
    const x = JOINT.shoulderX * side - Math.sin(wide) * y;
    y = Math.cos(wide) * y + JOINT.shoulder - JOINT.waist;
    const lc = Math.cos(a[LEAN]!), ls = Math.sin(a[LEAN]!);
    out.x = x;
    out.y = lc * y + ls * z + JOINT.waist;
    out.z = -ls * y + lc * z;
  }
}
