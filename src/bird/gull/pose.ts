/**
 * Poses of the gull. A pose is a list of numbers (joint angles in radians, offsets in metres). The functions
 * below write a full pose for the air, the ground and the water. The gull blends them.
 */
import { clamp, clamp01, lerp, smooth } from './shape';

const NAMES = [
  'bodyPitch', 'bodyYaw', 'bodyRoll', 'bodyY', 'bodyZ',
  'neck1P', 'neck1Y', 'neck2P', 'neck2Y', 'neckOut', 'headP', 'headY', 'headR', 'jaw', 'lid',
  'tailP', 'tailY', 'tailR', 'tailSpread',
  'flapL', 'twistL', 'sweepL', 'foldL', 'handL', 'bendL',
  'flapR', 'twistR', 'sweepR', 'foldR', 'handR', 'bendR',
  'hipL', 'ankleL', 'footL', 'hipR', 'ankleR', 'footR', 'web', 'legUp',
] as const;
export type Channel = (typeof NAMES)[number];
export const CHANNELS = NAMES.length;
export const C = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Channel, number>;
export type Pose = Float32Array;
export const makePose = (): Pose => new Float32Array(CHANNELS);

/** What the flight and the game tell the model. */
export interface GullDrive {
  mode: 'air' | 'ground' | 'water';
  /** Speed through the air, m/s, and vertical speed, m/s. */
  speed: number;
  climb: number;
  pitch: number;
  roll: number;
  /** rad/s, positive to the right. */
  yawRate: number;
  /** Wing work, 0 to 1. */
  power: number;
  /** 0 = wings open, 1 = wings pulled in for a dive. */
  tuck: number;
  /** 0 to 1: feet forward, tail open, wings high, just before the touchdown. */
  flare: number;
  /** 0 to 1: circling in rising air. */
  soar: number;
  /** 0 to 1: roughness of the air. */
  gust: number;
  /** Walking speed, m/s, and turning on the spot, rad/s. */
  walk: number;
  turn: number;
  /** Air that blows against a standing bird, m/s. The bird leans into it on a moving car. */
  headwind: number;
}

export const makeDrive = (): GullDrive => ({
  mode: 'ground', speed: 0, climb: 0, pitch: 0, roll: 0, yawRate: 0, power: 0, tuck: 0, flare: 0, soar: 0, gust: 0, walk: 0, turn: 0, headwind: 0,
});

/** Share of the wing beat that is the down stroke. */
const DOWN = 0.56;

/** Slow smooth noise, -1 to 1. */
export const sway = (t: number, seed: number) =>
  Math.sin(t * 1.13 + seed * 7.1) * 0.5 + Math.sin(t * 2.31 + seed * 3.7) * 0.3 + Math.sin(t * 4.07 + seed * 11.3) * 0.2;

/**
 * Wing beat. Down stroke: the wing is long, the leading edge points down, the feathers bend up.
 * Up stroke: wrist and elbow fold, the leading edge points up, the hand hangs and follows late.
 */
export function airPose(p: Pose, d: GullDrive, phase: number, time: number): void {
  p.fill(0);
  const down = phase < DOWN;
  const q = down ? phase / DOWN : (phase - DOWN) / (1 - DOWN);
  const height = down ? Math.cos(Math.PI * q) : -Math.cos(Math.PI * q);
  const push = Math.sin(Math.PI * q);
  const w = clamp01(d.power);
  const beat = smooth(0, 0.35, w);
  const amplitude = lerp(0.34, 0.80, w) * beat;
  const fast = smooth(17, 32, d.speed);
  const calm = 1 - beat;

  const arm = lerp(0.13, 0.09, fast) * (1 - d.tuck * 0.3) + 0.05 * d.soar;
  const rough = (0.02 + 0.05 * d.gust) * calm;
  for (const side of [0, 1] as const) {
    const s = side ? 1 : -1;
    const o = side ? C.flapR : C.flapL;
    // Wing towards the inside of the turn: a little more folded and lower.
    const inner = clamp(d.roll * s * 1.1, -1, 1);
    const ripple = sway(time * 1.4, 3 + side * 5) * rough;
    p[o] = arm + amplitude * (height > 0 ? height : height * 0.68) + 0.08 * beat + ripple + d.flare * 0.34;
    p[o + 1] = (down ? -0.20 : 0.34) * push * w + d.flare * 0.40 - 0.06 * inner * calm + ripple * 1.6 - d.tuck * 0.04;
    p[o + 2] = (down ? -0.13 : 0.14) * push * w - d.flare * 0.26 + fast * 0.05;
    const rest = 0.09 + 0.10 * fast - 0.07 * d.soar + 0.07 * Math.max(0, inner);
    p[o + 3] = Math.max(rest * calm + (down ? 0.02 : 0.02 + 0.44 * push) * w * (1 - 0.4 * d.flare), d.tuck * 0.60);
    p[o + 4] = -0.13 * calm + (down ? 0.26 * push : -0.46 * push) * w + 0.06 * d.soar + ripple;
    p[o + 5] = 0.055 * calm + (down ? 0.20 : -0.10) * push * w + 0.05 * Math.abs(d.roll) + 0.03 * d.soar + 0.1 * d.flare;
  }

  p[C.bodyY] = -0.020 * amplitude * height * 1.4;
  p[C.bodyPitch] = (down ? -0.02 : 0.05) * push * w + d.flare * 0.25;
  // The head stays level in a bank and looks into the turn, as real gulls do.
  p[C.headR] = -d.roll * 0.62;
  p[C.neck2Y] = clamp(d.yawRate * 0.12, -0.25, 0.25);
  p[C.headY] = clamp(d.yawRate * 0.20, -0.4, 0.4);
  p[C.neck1P] = 0.03 + d.flare * -0.16 - 0.05 * d.tuck;
  p[C.neck2P] = 0.05 - d.flare * 0.22;
  p[C.headP] = -0.10 - clamp(d.pitch, -0.6, 0.6) * 0.45 - d.flare * 0.36 - p[C.bodyPitch]! * 0.6;
  p[C.neckOut] = 0.004 + 0.006 * fast + 0.006 * d.tuck;

  p[C.tailSpread] = 0.10 + 0.55 * d.soar + 0.35 * Math.abs(clamp(d.roll, -1, 1)) + 0.9 * d.flare + 0.12 * w - 0.1 * d.tuck;
  p[C.tailP] = 0.02 + d.flare * 0.62 - clamp(d.climb * 0.012, -0.12, 0.10) + sway(time, 1) * 0.03 * (1 + d.gust);
  p[C.tailR] = d.roll * 0.30 + clamp(d.yawRate * 0.12, -0.3, 0.3) + sway(time, 2) * 0.05;
  p[C.tailY] = clamp(-d.yawRate * 0.06, -0.12, 0.12);

  const feet = clamp01(d.flare * 1.3);
  for (const o of [C.hipL, C.hipR]) {
    p[o] = lerp(-1.66, 0.42, feet);
    p[o + 1] = lerp(0.06, 0.16, feet);
    p[o + 2] = lerp(-1.42, 0.10, feet);
  }
  p[C.web] = lerp(0.30, 1.1, feet);
  p[C.legUp] = 0.018 * (1 - feet);
}

/** How far two steps go, metres: short and slow by itself, long when the player hurries it. */
export const strideOf = (walk: number): number => lerp(0.17, 0.44, clamp01((Math.abs(walk) - 0.34) / 1.7));

/** Standing or walking. `alert` 0 = relaxed with a short neck, 1 = tall. `stride` is the walk cycle, 0 to 1. */
export function groundPose(p: Pose, d: GullDrive, alert: number, stride: number, time: number): void {
  p.fill(0);
  const lean = clamp01(d.headwind / 16);
  const breath = Math.sin(time * 2.1) * 0.006;
  p[C.bodyPitch] = 0.16 + 0.05 * alert - 0.20 * lean + breath;
  p[C.bodyY] = -0.004 - 0.022 * lean;
  p[C.neck1P] = lerp(0.62, 0.66, alert) - 0.34 * lean;
  p[C.neck2P] = lerp(0.42, 0.56, alert) - 0.22 * lean;
  p[C.neckOut] = lerp(-0.010, 0.022, alert);
  p[C.headP] = -(p[C.bodyPitch]! + p[C.neck1P]! + p[C.neck2P]!) + 0.02;
  p[C.tailP] = 0.02 + 0.10 * lean;
  p[C.tailSpread] = 0.02 + 0.10 * lean;
  p[C.tailY] = sway(time * 0.5, 9) * 0.03;
  for (const o of [C.flapL, C.flapR]) {
    p[o] = 0.10;
    p[o + 3] = 1;
  }
  const level = -p[C.bodyPitch]!;
  const step = clamp01((Math.abs(d.walk) + Math.abs(d.turn) * 0.12) / 0.16);
  const hurry = clamp01((Math.abs(d.walk) - 0.34) / 1.1);
  const swing = (0.42 * clamp01(Math.abs(d.walk) / 0.3) + 0.4 * hurry) * Math.sign(d.walk || 1);
  for (const [i, o] of [C.hipL, C.hipR].entries()) {
    const q = (stride + i * 0.5) % 1;
    // The foot stays on the ground for 60 % of the cycle, then lifts and swings forward.
    const stance = q < 0.6;
    const k = stance ? 1 - (q / 0.6) * 2 : -Math.cos(((q - 0.6) / 0.4) * Math.PI);
    const lift = stance ? 0 : Math.sin(((q - 0.6) / 0.4) * Math.PI);
    p[o] = level + swing * k + lift * 0.45 * step;
    p[o + 1] = -lift * 0.95 * step;
    p[o + 2] = -swing * k + lift * 0.2 * step - 0;
  }
  p[C.bodyRoll] = Math.sin(stride * Math.PI * 2) * 0.055 * step;
  p[C.bodyYaw] = Math.cos(stride * Math.PI * 2) * 0.05 * step;
  p[C.headR] = -p[C.bodyRoll]!;
  p[C.headY] = -p[C.bodyYaw]!;
  // Long steps bring the hips nearer to the ground.
  p[C.bodyY]! -= 0.006 * step + 0.016 * hurry;
  p[C.web] = 1;
}

/** Swimming: the body sits on the water, the legs paddle below it. */
export function waterPose(p: Pose, d: GullDrive, alert: number, time: number): void {
  groundPose(p, d, alert, 0, time);
  p[C.bodyPitch] = 0.10 + Math.sin(time * 1.3) * 0.03;
  p[C.bodyRoll] = Math.sin(time * 0.9 + 1) * 0.035;
  p[C.neck1P] = lerp(0.72, 0.80, alert);
  p[C.headP] = -(p[C.bodyPitch]! + p[C.neck1P]! + p[C.neck2P]!) + 0.02;
  p[C.headR] = -p[C.bodyRoll]!;
  p[C.tailP] = -0.14;
  p[C.hipL] = -0.5 + Math.sin(time * 3) * 0.35;
  p[C.hipR] = -0.5 - Math.sin(time * 3) * 0.35;
  p[C.footL] = p[C.footR] = -0.6;
}

export type Action = 'call' | 'squawk' | 'eat' | 'preen' | 'ruffle' | 'stretch' | 'snap';
export const ACTION_SECONDS: Record<Action, number> = { call: 2.3, squawk: 0.62, eat: 1.25, preen: 4.2, ruffle: 1.15, stretch: 2.4, snap: 0.42 };

const pulse = (t: number, a: number, b: number, edge: number) => smooth(a, a + edge, t) * (1 - smooth(b - edge, b, t));

/**
 * Changes a finished pose for one action. t is in seconds from the start of the action.
 * `side` is 1 or -1 for actions that turn to one side. Returns how far the wings must open, 0 to 1.
 */
export function applyAction(p: Pose, action: Action, t: number, side: number, grounded: number): number {
  const total = ACTION_SECONDS[action];
  switch (action) {
    case 'call': {
      // The long call: the head goes down first, then up with the bill wide open, and pumps with each note.
      const low = pulse(t, 0, 0.62, 0.2);
      const high = pulse(t, 0.45, total, 0.24);
      const note = high * (0.5 + 0.5 * Math.sin(t * 26));
      p[C.neck1P]! += -0.62 * low * grounded + (0.10 * high + 0.05 * note) * grounded;
      p[C.neck2P]! += -0.42 * low * grounded + 0.10 * high;
      p[C.headP]! += 0.32 * low + (0.62 + 0.14 * note) * high;
      p[C.neckOut]! += 0.022 * high;
      p[C.jaw]! += 0.16 * low + high * (0.34 + 0.24 * note);
      p[C.bodyPitch]! += (0.05 * high - 0.06 * low) * grounded;
      return 0;
    }
    case 'squawk': {
      const k = pulse(t, 0, total, 0.13);
      p[C.headP]! += 0.20 * k;
      p[C.neckOut]! += 0.012 * k;
      p[C.jaw]! += k * (0.46 + 0.12 * Math.sin(t * 40));
      return 0;
    }
    case 'eat': {
      // Toss the head back and gulp the food down.
      const up = pulse(t, 0.05, total, 0.22);
      const gulp = Math.max(0, Math.sin((t - 0.15) * 15)) * pulse(t, 0.1, 0.95, 0.1);
      p[C.neck2P]! += 0.22 * up;
      p[C.headP]! += 0.62 * up + 0.10 * gulp;
      p[C.jaw]! += 0.42 * gulp;
      p[C.neckOut]! += 0.008 * up + 0.006 * gulp;
      p[C.lid]! += pulse(t, 0.55, 0.95, 0.1) * 0.8;
      return 0;
    }
    case 'snap': {
      const k = pulse(t, 0, total, 0.12);
      p[C.neck1P]! -= 0.24 * k;
      p[C.neck2P]! -= 0.18 * k;
      p[C.neckOut]! += 0.014 * k;
      p[C.jaw]! += 0.55 * pulse(t, 0, 0.3, 0.1);
      return 0;
    }
    case 'preen': {
      const k = pulse(t, 0, total, 0.45);
      const nibble = Math.sin(t * 21) * 0.05 * pulse(t, 0.6, total - 0.6, 0.2);
      const work = Math.sin(t * 2.6) * 0.14;
      p[C.neck1Y]! += side * 0.80 * k;
      p[C.neck2Y]! += side * (1.00 + work) * k;
      p[C.headY]! += side * (0.92 + nibble) * k;
      p[C.headP]! += (-0.42 + nibble) * k;
      p[C.neck1P]! += 0.20 * k;
      p[C.headR]! += side * 0.55 * k;
      p[C.jaw]! += Math.max(0, nibble * 3) * k;
      p[C.lid]! += 0.45 * k;
      p[side > 0 ? C.flapR : C.flapL]! += 0.02 * k;
      return 0;
    }
    case 'ruffle': {
      const k = pulse(t, 0, total, 0.2);
      const shake = Math.sin(t * 52) * k;
      p[C.bodyRoll]! += shake * 0.075;
      p[C.headR]! -= shake * 0.24;
      p[C.tailY]! += Math.sin(t * 44) * 0.16 * k;
      p[C.tailSpread]! += 0.3 * k;
      p[C.lid]! += 0.6 * k;
      return 0.10 * k;
    }
    case 'stretch': {
      const k = pulse(t, 0, total, 0.62);
      for (const o of [C.flapL, C.flapR]) {
        p[o] = lerp(p[o]!, 0.98, k);
        p[o + 1]! += 0.12 * k;
        p[o + 2]! -= 0.16 * k;
        p[o + 3] = lerp(p[o + 3]!, 0.30, k);
      }
      p[C.neckOut]! += 0.01 * k;
      p[C.bodyPitch]! -= 0.10 * k;
      p[C.hipL]! += 0.10 * k;
      p[C.hipR]! += 0.10 * k;
      return k;
    }
  }
}
