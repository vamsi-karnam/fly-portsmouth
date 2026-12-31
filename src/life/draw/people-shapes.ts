/**
 * Bodies of people. All share one skeleton (JOINT in material.ts), so one shader moves them all. Colours come from the
 * instance: "cloth" is the lower half, "second" the upper half. Heads are a little too large: that reads better from the air.
 * A person of 1.75 m stands on the origin and looks to -z.
 */
import { JOINT } from './material';
import { BONE, ROLE, Shape } from './shape';

type V = readonly [number, number, number];

export interface BodySpec {
  legs: 'trousers' | 'shorts' | 'skirt' | 'dress';
  sleeves: 'long' | 'short' | 'none';
  hair: 'short' | 'long' | 'bun' | 'bald' | 'cap' | 'hood' | 'beanie' | 'sailor' | 'sunhat' | 'curly';
  build: 'slim' | 'medium' | 'wide';
  bag?: 'pack' | 'tote';
  coat?: boolean;
  child?: boolean;
  vest?: boolean;
  shirt?: 'stripe' | 'plain';
}

export const BODIES = {
  man: { legs: 'trousers', sleeves: 'long', hair: 'short', build: 'medium' },
  manTee: { legs: 'shorts', sleeves: 'short', hair: 'short', build: 'medium' },
  manWide: { legs: 'trousers', sleeves: 'short', hair: 'bald', build: 'wide' },
  manCap: { legs: 'trousers', sleeves: 'long', hair: 'cap', build: 'medium', bag: 'pack' },
  oldMan: { legs: 'trousers', sleeves: 'long', hair: 'cap', build: 'wide', coat: true },
  lad: { legs: 'trousers', sleeves: 'long', hair: 'curly', build: 'slim' },
  ladSummer: { legs: 'shorts', sleeves: 'short', hair: 'curly', build: 'slim', bag: 'pack' },
  woman: { legs: 'trousers', sleeves: 'long', hair: 'long', build: 'slim', bag: 'tote' },
  womanTee: { legs: 'shorts', sleeves: 'none', hair: 'bun', build: 'slim' },
  womanDress: { legs: 'dress', sleeves: 'none', hair: 'long', build: 'slim' },
  womanCoat: { legs: 'trousers', sleeves: 'long', hair: 'beanie', build: 'medium', coat: true },
  nan: { legs: 'skirt', sleeves: 'long', hair: 'bun', build: 'wide', bag: 'tote' },
  lady: { legs: 'dress', sleeves: 'short', hair: 'sunhat', build: 'medium' },
  girl: { legs: 'skirt', sleeves: 'short', hair: 'long', build: 'slim', bag: 'pack' },
  child: { legs: 'shorts', sleeves: 'short', hair: 'short', build: 'slim', child: true },
  childCoat: { legs: 'trousers', sleeves: 'long', hair: 'beanie', build: 'slim', child: true, coat: true },
  hooded: { legs: 'trousers', sleeves: 'long', hair: 'hood', build: 'medium', coat: true },
  runner: { legs: 'shorts', sleeves: 'none', hair: 'short', build: 'slim' },
  runnerCold: { legs: 'trousers', sleeves: 'long', hair: 'bun', build: 'slim' },
  sailor: { legs: 'trousers', sleeves: 'long', hair: 'sailor', build: 'medium' },
  warden: { legs: 'trousers', sleeves: 'long', hair: 'cap', build: 'wide', vest: true },
  manCoat: { legs: 'trousers', sleeves: 'long', hair: 'short', build: 'medium', coat: true },
  manBeanie: { legs: 'trousers', sleeves: 'long', hair: 'beanie', build: 'medium', coat: true },
  womanMac: { legs: 'trousers', sleeves: 'long', hair: 'long', build: 'slim', coat: true, bag: 'tote' },
} as const satisfies Record<string, BodySpec>;
export type BodyKind = keyof typeof BODIES;
export const BODY_KINDS = Object.keys(BODIES) as BodyKind[];

const WHITE = 0xffffff;
const { hip, hipX, knee, shoulder, shoulderX, elbow, neck } = JOINT;

/** Horizontal ring for a loft from top to bottom. */
function oval(y: number, rx: number, rz: number, n: number, z = 0): V[] {
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    out.push([Math.cos(a) * rx, y, z + Math.sin(a) * rz]);
  }
  return out;
}

export function bodyShape(kind: BodyKind, near: boolean): Shape {
  const b: BodySpec = BODIES[kind];
  const s = new Shape();
  const n = near ? 9 : 5;
  const limb = near ? 6 : 4;
  const k = b.build === 'wide' ? 1.2 : b.build === 'slim' ? 0.9 : 1;
  const woman = b.hair === 'long' || b.hair === 'bun' || b.legs === 'skirt' || b.legs === 'dress';
  const chest = (woman ? 0.158 : 0.182) * k, waist = (woman ? 0.128 : 0.156) * k, hips = (woman ? 0.172 : 0.158) * k;
  const belly = b.build === 'wide' ? 0.15 : 0.1;

  // Upper body.
  s.bone(BONE.torso).ink(WHITE, ROLE.second);
  const low = b.coat ? 0.78 : 0.93;
  s.loft([oval(neck - 0.005, 0.066, 0.062, n), oval(shoulder + 0.026, Math.max(chest * 0.72, 0.118), 0.074, n), oval(shoulder - 0.004, Math.max(chest * 0.98, 0.172), 0.088, n), oval(shoulder - 0.04, Math.max(chest * 1.02, 0.184), 0.1, n), oval(1.33, chest, 0.112 * k, n), oval(1.1, waist, belly, n, b.build === 'wide' ? -0.03 : 0), ...(b.coat ? [oval(0.95, hips * 1.02, 0.115 * k, n)] : []), oval(low, hips * (b.coat ? 1.12 : 1), 0.112 * k, n)], [true, true]);
  if (b.vest) {
    s.ink(0xf4e21e).loft([oval(1.44, chest * 0.86, 0.1, n), oval(1.33, chest * 1.06, 0.124 * k, n), oval(1.1, waist * 1.08, belly * 1.1, n, -0.03), oval(0.92, hips * 1.08, 0.125 * k, n)], [false, false]);
    s.ink(0xdfe6e6).loft([oval(1.17, waist * 1.13, belly * 1.16, n, -0.025), oval(1.1, waist * 1.11, belly * 1.16, n, -0.032)], [false, false]);
  }
  if (b.bag === 'pack') s.ink(0x3b4654).box(0, 1.24, 0.17, 0.27, 0.4, 0.14, 0.86).ink(0x55606e).box(0, 1.14, 0.25, 0.2, 0.17, 0.05, 0.9);
  if (kind === 'sailor') s.ink(0x18233f).box(0, 1.38, 0.1, 0.3, 0.2, 0.03).ink(0xf4f4f0).box(0, 1.33, -0.1, 0.09, 0.16, 0.05);

  // Head.
  const h = b.child ? 1.24 : 1.1;
  const at = (y: number) => neck + (y - neck) * h;
  s.bone(BONE.neck).ink(WHITE, ROLE.skin);
  s.bar([0, neck - 0.04, 0], [0, at(1.56), -0.008], 0.048, 0.044, limb);
  const hy = at(1.637), hr = 0.088 * h, ht = 0.118 * h, hd = 0.101 * h;
  s.ball(0, hy, -0.012, hr, ht, hd, near ? 9 : 6, near ? 6 : 4);
  if (near) {
    s.box(0, hy - 0.012 * h, -0.012 - hd * 1.0, 0.026 * h, 0.034 * h, 0.03 * h, 0.7);
    s.ink(0x1a1614).both((t) => void t.box(0.034 * h, hy + 0.012 * h, -0.012 - hd * 0.925, 0.014 * h, 0.02 * h, 0.012));
    s.ink(0x9a5148).box(0, hy - 0.052 * h, -0.012 - hd * 0.87, 0.036 * h, 0.009 * h, 0.014);
  }
  headwear(s, b.hair, hy, hr, ht, hd, h, near);

  // Arms.
  for (const [side, upper, fore] of [[1, BONE.armR, BONE.foreR], [-1, BONE.armL, BONE.foreL]] as const) {
    const x = shoulderX * side;
    const sleeve = b.sleeves !== 'none', long = b.sleeves === 'long';
    s.bone(upper).ink(WHITE, sleeve ? ROLE.second : ROLE.skin);
    // The round end of the arm lies below the line of the shoulders, so that it does not look like a puffed sleeve.
    s.ball(x * 0.95, shoulder - 0.05, 0, 0.05 * k, 0.05, 0.052, limb, 3);
    s.bar([x * 0.975, shoulder - 0.05, 0], [x, elbow, 0], 0.046 * k, 0.041, limb);
    if (sleeve && !long) s.ink(WHITE, ROLE.skin).bar([x, elbow + 0.09, 0], [x, elbow, 0], 0.0435, 0.041, limb);
    s.bone(fore).ink(WHITE, long ? ROLE.second : ROLE.skin).bar([x, elbow + 0.02, 0], [x, 0.905, 0], 0.043, 0.031, limb);
    s.ink(WHITE, ROLE.skin).ball(x, 0.872, -0.008, 0.032, 0.052, 0.04, limb, 3);
    if (b.bag === 'tote' && side < 0) s.ink(0xb9a27c).box(x - 0.045, 0.72, 0, 0.09, 0.27, 0.3, 0.92).bar([x - 0.03, 0.85, -0.1], [x, 0.91, 0], 0.008).bar([x - 0.03, 0.85, 0.1], [x, 0.91, 0], 0.008);
  }

  // Hips and legs.
  s.bone(BONE.none);
  const skirt = b.legs === 'skirt' || b.legs === 'dress';
  const lower = b.legs === 'dress' ? ROLE.second : ROLE.cloth;
  s.ink(WHITE, lower);
  if (skirt) s.loft([oval(0.99, waist * 1.08, 0.106 * k, n), oval(0.88, hips * 1.05, 0.13 * k, n), oval(0.54, hips * 1.32, 0.2 * k, n)], [false, true]);
  else s.loft([oval(0.985, waist * 1.04, 0.104 * k, n), oval(0.9, hips * 1.01, 0.113 * k, n), oval(0.82, hips * 0.9, 0.1 * k, n)], [false, true]);
  for (const [side, thigh, shin] of [[1, BONE.thighR, BONE.shinR], [-1, BONE.thighL, BONE.shinL]] as const) {
    const x = hipX * side;
    const bare = skirt || b.legs === 'shorts';
    s.bone(thigh).ink(WHITE, skirt ? ROLE.skin : ROLE.cloth);
    s.bar([x, hip - 0.02, 0], [x * 0.96, knee, 0], 0.083 * k, 0.057, limb);
    if (b.legs === 'shorts') s.bar([x, 0.72, 0], [x, 0.58, 0], 0.084 * k, 0.082 * k, limb).ink(WHITE, ROLE.skin).bar([x, 0.6, 0], [x * 0.96, knee - 0.01, 0], 0.06, 0.056, limb);
    s.bone(shin).ink(WHITE, bare ? ROLE.skin : ROLE.cloth);
    s.bar([x * 0.96, knee + 0.025, 0], [x * 0.96, 0.075, 0.012], 0.056, bare ? 0.036 : 0.046, limb);
    s.ink(woman ? 0x4a3a34 : kind === 'runner' || kind === 'runnerCold' ? 0xe8e8e8 : 0x26272a).box(x * 0.96, 0.042, -0.035, 0.088, 0.084, 0.25, 0.8);
  }
  s.bone(BONE.none);
  return s;
}

function headwear(s: Shape, kind: BodySpec['hair'], y: number, rx: number, ry: number, rz: number, h: number, near: boolean): void {
  const a = near ? 9 : 6, r = near ? 4 : 3;
  const cap = (k: number, to: number, dy = 0.01, dz = 0.012) => s.ball(0, y + dy * h, -0.012 + dz * h, rx * k, ry * k, rz * k, a, r, 0, to);
  s.ink(WHITE, ROLE.hair);
  switch (kind) {
    case 'bald':
      s.loft([oval(y + 0.02 * h, rx * 1.05, rz * 1.02, a, 0.006), oval(y - 0.035 * h, rx * 1.05, rz * 0.98, a, 0.014)], [false, false]);
      break;
    case 'short': cap(1.09, 0.5, 0.014, 0.014); break;
    case 'curly': cap(1.27, 0.56, 0.024, 0.02); break;
    case 'long':
      cap(1.1, 0.52, 0.014, 0.014);
      s.loft([oval(y + 0.03 * h, rx * 1.13, rz * 0.86, a, 0.03), oval(y - 0.1 * h, rx * 1.16, rz * 0.62, a, 0.052), oval(y - 0.21 * h, rx * 0.95, rz * 0.4, a, 0.07)], [false, true]);
      break;
    case 'bun':
      cap(1.08, 0.52, 0.012, 0.014);
      s.ball(0, y + 0.07 * h, 0.1 * h, 0.045 * h, 0.045 * h, 0.045 * h, 6, 4);
      break;
    case 'cap':
      cap(1.05, 0.56, 0.0, 0.016);
      s.ink(0x2f4258);
      cap(1.12, 0.42, 0.022, 0.008);
      s.box(0, y + 0.036 * h, -0.012 - rz * 1.25, 0.13 * h, 0.014, 0.1 * h);
      break;
    case 'beanie':
      cap(1.06, 0.58, 0.0, 0.016);
      s.ink(0x8f3b36);
      cap(1.14, 0.45, 0.02, 0.008);
      s.ball(0, y + ry * 1.2, 0, 0.03 * h, 0.03 * h, 0.03 * h, 5, 3);
      break;
    case 'hood':
      s.ink(WHITE, ROLE.second).ball(0, y + 0.004, 0.016 * h, rx * 1.24, ry * 1.16, rz * 1.12, a, near ? 6 : 4, 0, 0.42);
      s.loft([oval(y + 0.03 * h, rx * 1.2, rz * 0.9, a, 0.052), oval(y - 0.13 * h, rx * 1.1, rz * 0.75, a, 0.05)], [false, false]);
      break;
    case 'sailor':
      cap(1.04, 0.52, 0.0, 0.014);
      s.ink(0x16203a).loft([oval(y + 0.1 * h, rx * 1.1, rz * 1.12, a), oval(y + 0.06 * h, rx * 1.1, rz * 1.12, a)], [false, false]);
      s.ink(0xf6f6f2).loft([oval(y + 0.15 * h, rx * 1.05, rz * 1.05, a), oval(y + 0.125 * h, rx * 1.36, rz * 1.32, a), oval(y + 0.098 * h, rx * 1.1, rz * 1.12, a)], [true, false]);
      break;
    case 'sunhat':
      cap(1.06, 0.6, 0.0, 0.016);
      s.ink(0xe6d3a3);
      cap(1.12, 0.42, 0.03, 0.006);
      s.loft([oval(y + 0.052 * h, rx * 1.1, rz * 1.1, a), oval(y + 0.03 * h, rx * 2.05, rz * 1.95, a), oval(y + 0.022 * h, rx * 1.1, rz * 1.1, a)], [false, false]);
      break;
  }
}
