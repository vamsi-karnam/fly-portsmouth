/** Small things: food, what people carry, furniture, dogs and birds. Held things have their origin in the hand. */
import { BufferAttribute, BufferGeometry, Color, MeshLambertMaterial } from 'three';
import type { Food } from '../sim/person';
import { BONE, ROLE, Shape } from './shape';

type V = readonly [number, number, number];

function ring(y: number, rx: number, rz: number, n: number, x = 0, z = 0): V[] {
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([x + Math.cos(a) * rx, y, z + Math.sin(a) * rz]);
  }
  return out;
}
/** Cross section in the x-y plane for bodies that lie along z, from front to back. */
function slice(z: number, rx: number, ry: number, y: number, n = 7): V[] {
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([Math.cos(a) * rx, y + Math.sin(a) * ry, z]);
  }
  return out;
}

// ---------------------------------------------------------------- food

export const FOODS: readonly Food[] = ['chips', 'fish and chips', 'ice cream', 'pasty', 'burger', 'doughnut', 'sandwich', 'kebab'];

const CHIP = [0xf2c24a, 0xe8b23c, 0xf6cf62] as const;

function chip(s: Shape, x: number, y: number, z: number, dx: number, dy: number, dz: number, i: number, long = 0.075): void {
  const l = Math.hypot(dx, dy, dz);
  s.ink(CHIP[i % 3]!).bar([x, y, z], [x + (dx / l) * long, y + (dy / l) * long, z + (dz / l) * long], 0.0085, 0.0085, 4);
}

/** Food in the hand. The upright axis is up; the eater is behind (+z). */
function food(kind: Food): Shape {
  const s = new Shape();
  switch (kind) {
    case 'chips':
      // Paper cone with chips on top.
      s.ink(0xf4f1e6).loft([ring(0.1, 0.06, 0.045, 8), ring(-0.03, 0.04, 0.03, 8)], [false, true]);
      s.ink(0xc6463a).loft([ring(0.075, 0.0585, 0.0445, 8), ring(0.05, 0.0555, 0.042, 8)], [false, false]);
      for (let i = 0; i < 11; i++) chip(s, Math.sin(i * 2.4) * 0.036, 0.055, Math.cos(i * 2.4) * 0.026, Math.sin(i * 2.4) * 0.35, 1, Math.cos(i * 1.7) * 0.4, i, 0.085 + 0.02 * Math.sin(i * 5));
      break;
    case 'fish and chips':
      s.ink(0xf4f1e6).loft([ring(0.055, 0.15, 0.1, 8), ring(0.0, 0.11, 0.07, 8)], [false, true]);
      s.ink(0xd59a3f).loft([slice(-0.09, 0.008, 0.008, 0.07), slice(-0.05, 0.035, 0.022, 0.07), slice(0.03, 0.045, 0.026, 0.072), slice(0.1, 0.02, 0.012, 0.07)]);
      for (let i = 0; i < 12; i++) chip(s, (i % 2 ? 0.09 : -0.09) + Math.sin(i * 3) * 0.02, 0.05 + (i % 3) * 0.01, Math.cos(i * 2.1) * 0.05, Math.sin(i * 1.3), 0.25, Math.cos(i * 2.7), i);
      break;
    case 'ice cream':
      s.ink(0xd9a25c).loft([ring(0.07, 0.036, 0.036, 8), ring(0.045, 0.03, 0.03, 8), ring(-0.07, 0.008, 0.008, 8)]);
      s.ink(0xfdf8ea).loft([ring(0.17, 0.004, 0.004, 8, 0.004), ring(0.145, 0.018, 0.018, 8), ring(0.12, 0.034, 0.034, 8), ring(0.095, 0.042, 0.042, 8), ring(0.068, 0.036, 0.036, 8)]);
      s.ink(0x5b3520).bar([0.012, 0.1, 0], [0.045, 0.19, 0.01], 0.011, 0.011, 5);
      break;
    case 'pasty':
      s.ink(0xf4f1e6).box(0, 0.0, 0.03, 0.09, 0.05, 0.08);
      s.ink(0xc98a35).loft([slice(-0.11, 0.008, 0.01, 0.015), slice(-0.06, 0.036, 0.036, 0.025), slice(0.02, 0.043, 0.045, 0.03), slice(0.08, 0.03, 0.03, 0.02), slice(0.11, 0.008, 0.008, 0.015)]);
      break;
    case 'burger':
      s.ink(0xcd8b3d).ball(0, 0.04, 0, 0.06, 0.045, 0.06, 9, 3, 0, 0.5).loft([ring(0.01, 0.058, 0.058, 9), ring(-0.015, 0.05, 0.05, 9)]);
      s.ink(0x54331e).loft([ring(0.026, 0.062, 0.062, 9), ring(0.01, 0.062, 0.062, 9)]);
      s.ink(0x6fae3a).loft([ring(0.04, 0.066, 0.066, 9), ring(0.028, 0.068, 0.068, 9)]);
      break;
    case 'doughnut': {
      const n = 10;
      for (const [half, colour] of [[1, 0xe58aa8], [-1, 0xd59a4a]] as const) {
        s.ink(colour);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
          const p = (q: number, r: number, y: number): V => [Math.cos(q) * r, 0.03 + y * half, Math.sin(q) * r];
          const strip = (r0: number, y0: number, r1: number, y1: number) => (half > 0 ? s.quad(p(a, r0, y0), p(a, r1, y1), p(b, r1, y1), p(b, r0, y0)) : s.quad(p(b, r0, y0), p(b, r1, y1), p(a, r1, y1), p(a, r0, y0)));
          strip(0.055, 0, 0.045, 0.02);
          strip(0.045, 0.02, 0.025, 0.02);
          strip(0.025, 0.02, 0.015, 0);
        }
      }
      break;
    }
    case 'sandwich':
      s.ink(0xf4f1e6).box(0, -0.005, 0.03, 0.12, 0.07, 0.06);
      s.ink(0xe4c48c).box(0, 0.05, -0.02, 0.12, 0.022, 0.11).box(0, 0.012, -0.02, 0.12, 0.022, 0.11);
      s.ink(0x6fae3a).box(0, 0.035, -0.022, 0.128, 0.008, 0.118).ink(0xe9a0a0).box(0, 0.027, -0.02, 0.124, 0.009, 0.113);
      break;
    case 'kebab':
      s.ink(0xf4f1e6).loft([ring(0.06, 0.055, 0.055, 7), ring(-0.08, 0.03, 0.03, 7)], [false, true]);
      s.ink(0xe2bd84).loft([ring(0.12, 0.055, 0.05, 7), ring(0.03, 0.05, 0.048, 7)], [false, false]);
      s.ink(0x8a4b27).ball(0.01, 0.11, 0, 0.045, 0.03, 0.04, 6, 3).ink(0x79b343).ball(-0.02, 0.125, 0.012, 0.028, 0.02, 0.03, 5, 3).ink(0xc23b2a).ball(0.025, 0.128, -0.012, 0.018, 0.014, 0.018, 5, 3);
      break;
  }
  return s;
}

/** What the gull gets: one chip, or the whole thing. The long side lies along x, the middle is the origin. */
export function carried(kind: Food): Shape {
  const s = new Shape();
  if (kind === 'chips') s.ink(CHIP[0]).box(0, 0, 0, 0.095, 0.014, 0.014);
  else if (kind === 'fish and chips') {
    s.ink(0xd59a3f).bar([-0.08, 0, 0], [0, 0.004, 0], 0.008, 0.024, 7).bar([0, 0.004, 0], [0.09, 0, 0], 0.024, 0.012, 7);
  } else s.add(food(kind), 0, -0.03, 0, 0.85);
  return s;
}

export type FishKind = 'mackerel' | 'bass' | 'mullet' | 'sand eel';
export function fish(kind: FishKind): Shape {
  const s = new Shape();
  const [long, deep, back, belly] = { mackerel: [0.3, 0.032, 0x2f6a70, 0xdfe7e6], bass: [0.36, 0.045, 0x5f7076, 0xe4e8e6], mullet: [0.33, 0.04, 0x6f7a72, 0xd9ddd6], 'sand eel': [0.2, 0.011, 0x5b8a78, 0xe6efe9] }[kind] as [number, number, number, number];
  const l = long / 2;
  // Upper and lower half in two colours, along x.
  for (const [half, colour] of [[1, back], [-1, belly]] as const) {
    s.ink(colour, ROLE.chrome);
    const rings: V[][] = [];
    for (const [x, r] of [[-1, 0.12], [-0.72, 0.62], [-0.3, 1], [0.2, 0.86], [0.62, 0.42], [0.84, 0.2]] as const) {
      const line: V[] = [];
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI;
        line.push([x * l, Math.sin(a) * deep * r * half, Math.cos(a) * deep * 0.55 * r * -half]);
      }
      rings.push(line);
    }
    s.loft(rings, [false, false], false);
  }
  s.ink(back);
  for (const look of [1, -1]) s.quad([l * 0.8, 0, 0.002 * look], [l * (look > 0 ? 1.1 : 1.1), look > 0 ? -deep * 1.1 : deep * 1.1, 0.002 * look], [l * 0.98, 0, 0.002 * look], [l * 1.1, look > 0 ? deep * 1.1 : -deep * 1.1, 0.002 * look]);
  s.ink(0x111111).box(-l * 0.84, deep * 0.12, 0, 0.012, 0.012, deep * 0.72);
  if (kind === 'mackerel') {
    s.ink(0x173d42);
    for (let i = 0; i < 6; i++) s.box(-l * 0.5 + i * l * 0.18, deep * 0.72, 0, 0.007, deep * 0.4, deep * 0.72);
  }
  return s;
}

// ---------------------------------------------------------------- things in the hand and on the street

export const THINGS = [
  'chips', 'fish and chips', 'ice cream', 'pasty', 'burger', 'doughnut', 'sandwich', 'kebab',
  'phone', 'cup', 'pint', 'umbrella', 'suitcase', 'pushchair', 'rod', 'table', 'chair', 'deckchair', 'towel', 'wheelchair', 'mobility', 'ball', 'net', 'bags', 'chipOnGround',
  'dog', 'gullStand', 'gullFly', 'pigeonStand', 'pigeonFly', 'starling', 'cormorant', 'goose', 'gooseFly', 'swan', 'hawk', 'post',
  'mackerel', 'bass', 'mullet', 'sand eel', 'dropping', 'splashDrop',
] as const;
export type Thing = (typeof THINGS)[number];

export function thingShape(kind: Thing): Shape {
  if ((FOODS as readonly string[]).includes(kind)) return food(kind as Food);
  const s = new Shape();
  switch (kind) {
    case 'phone': return s.ink(0x15171a).box(0, 0.05, -0.02, 0.072, 0.145, 0.009).ink(0x9fd0e8, ROLE.sign).box(0, 0.05, -0.0145, 0.064, 0.13, 0.002);
    case 'cup': return s.ink(0xf3f0e8).loft([ring(0.075, 0.036, 0.036, 8), ring(-0.035, 0.026, 0.026, 8)]).ink(0x3c2a20).loft([ring(0.085, 0.034, 0.034, 8), ring(0.074, 0.038, 0.038, 8)]).ink(0x8b5a3a).loft([ring(0.045, 0.0345, 0.0345, 8), ring(0.0, 0.031, 0.031, 8)], [false, false]);
    case 'pint': return s.ink(0xfaf4e2).loft([ring(0.1, 0.041, 0.041, 8), ring(0.08, 0.04, 0.04, 8)]).ink(0xd08a22, ROLE.chrome).loft([ring(0.08, 0.04, 0.04, 8), ring(-0.05, 0.031, 0.031, 8)], [false, true]);
    case 'umbrella': {
      s.ink(0x2a2c2f).bar([0, -0.05, 0], [0, 0.92, 0], 0.008, 0.008, 4);
      const n = 8;
      for (const inside of [false, true]) {
        s.ink(inside ? 0xb8b8b8 : 0xffffff, ROLE.second);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
          const p = (q: number, r: number, y: number): V => [Math.cos(q) * r, y - (inside ? 0.004 : 0), Math.sin(q) * r];
          if (inside) s.quad(p(a, 0.03, 0.9), p(b, 0.03, 0.9), p(b, 0.32, 0.83), p(a, 0.32, 0.83)).quad(p(a, 0.32, 0.83), p(b, 0.32, 0.83), p(b, 0.52, 0.66), p(a, 0.52, 0.66));
          else s.quad(p(b, 0.02, 0.9), p(a, 0.02, 0.9), p(a, 0.32, 0.83), p(b, 0.32, 0.83)).quad(p(b, 0.32, 0.83), p(a, 0.32, 0.83), p(a, 0.52, 0.66), p(b, 0.52, 0.66));
        }
      }
      return s;
    }
    case 'suitcase': return s.ink(0xffffff, ROLE.second).box(0.05, -0.5, 0.18, 0.38, 0.56, 0.24, 0.96).ink(0x2a2c2f).bar([-0.03, -0.24, 0.16], [0, -0.01, 0], 0.01).bar([0.1, -0.24, 0.16], [0.03, -0.01, 0], 0.01).both((t) => void t.box(0.14, -0.81, 0.18, 0.04, 0.07, 0.1));
    case 'pushchair':
      // The origin is on the ground below the handle.
      s.ink(0x2a2c2f).both((t) => {
        t.bar([0.22, 1.0, -0.02], [0.2, 0.55, -0.42], 0.013).bar([0.2, 0.55, -0.42], [0.2, 0.14, -0.86], 0.013).bar([0.2, 0.62, -0.36], [0.2, 0.12, -0.16], 0.013);
        t.disc(0.235, 0.12, -0.16, 0.12, 0, 9).disc(0.205, 0.12, -0.16, 0.12, 0, 9, -1).disc(0.235, 0.09, -0.88, 0.09, 0, 9).disc(0.205, 0.09, -0.88, 0.09, 0, 9, -1);
      }).bar([-0.22, 1.0, -0.02], [0.22, 1.0, -0.02], 0.016);
      s.ink(0xffffff, ROLE.second).box(0, 0.44, -0.6, 0.36, 0.08, 0.36).box(0, 0.68, -0.42, 0.36, 0.5, 0.07).ball(0, 0.74, -0.55, 0.21, 0.26, 0.3, 8, 4, 0, 0.42);
      s.ink(0xffffff, ROLE.skin).ball(0, 0.68, -0.52, 0.075, 0.085, 0.08, 7, 4).ink(0xd8dfe8).box(0, 0.55, -0.62, 0.26, 0.16, 0.3, 0.8);
      return s;
    case 'rod': return s.ink(0x2b2622).bar([0, -0.02, 0.35], [0, 0.35, -0.7], 0.013, 0.009, 4).bar([0, 0.35, -0.7], [0, 1.45, -3.0], 0.008, 0.003, 4).ink(0x55595c).box(0, -0.01, 0.12, 0.05, 0.07, 0.07);
    case 'table':
      return s.ink(0xd8d4c8).loft([ring(0.74, 0.36, 0.36, 12), ring(0.71, 0.36, 0.36, 12)]).ink(0x3a3d40).bar([0, 0, 0], [0, 0.72, 0], 0.03, 0.03, 6).loft([ring(0.03, 0.2, 0.2, 8), ring(0, 0.23, 0.23, 8)], [true, false]).ink(0xf3f0e8).loft([ring(0.83, 0.036, 0.036, 7, 0.12, 0.08), ring(0.75, 0.028, 0.028, 7, 0.12, 0.08)]).loft([ring(0.755, 0.1, 0.1, 9, -0.12, -0.08), ring(0.745, 0.07, 0.07, 9, -0.12, -0.08)]);
    case 'chair':
      s.ink(0x8d9296).box(0, 0.44, 0, 0.42, 0.03, 0.42).box(0, 0.76, 0.21, 0.42, 0.22, 0.025);
      return s.both((t) => void t.bar([0.19, 0, -0.19], [0.18, 0.44, -0.18], 0.012).bar([0.19, 0, 0.21], [0.19, 0.87, 0.21], 0.012));
    case 'deckchair':
      s.ink(0x9a7a4e).both((t) => void t.bar([0.29, 0.03, -0.55], [0.29, 1.0, 0.45], 0.017).bar([0.27, 0.03, 0.5], [0.27, 0.62, -0.2], 0.017)).bar([-0.29, 1.0, 0.45], [0.29, 1.0, 0.45], 0.015).bar([-0.27, 0.42, -0.4], [0.27, 0.42, -0.4], 0.015);
      for (let i = 0; i < 5; i++) {
        s.ink(i % 2 ? 0xf5f2e6 : 0xffffff, i % 2 ? ROLE.plain : ROLE.second);
        const x0 = -0.25 + i * 0.1, x1 = x0 + 0.1;
        for (const d of [0, 0.006]) {
          const flip = d > 0;
          const q = (a: V, b: V, c: V, e: V) => (flip ? s.quad(b, a, e, c) : s.quad(a, b, c, e));
          q([x0, 0.36 - d, -0.02], [x1, 0.36 - d, -0.02], [x1, 0.42 - d, -0.4], [x0, 0.42 - d, -0.4]);
          q([x0, 0.98 - d, 0.44], [x1, 0.98 - d, 0.44], [x1, 0.36 - d, -0.02], [x0, 0.36 - d, -0.02]);
        }
      }
      return s;
    case 'towel': return s.ink(0xffffff, ROLE.second).box(0, 0.012, 0, 0.8, 0.02, 1.8).ink(0xf5f2e6).box(0, 0.014, -0.6, 0.8, 0.021, 0.12).box(0, 0.014, 0.6, 0.8, 0.021, 0.12);
    case 'wheelchair':
      s.ink(0x23262a).box(0, 0.47, 0, 0.44, 0.06, 0.42).box(0, 0.74, 0.22, 0.44, 0.44, 0.04).box(0, 0.1, -0.52, 0.32, 0.02, 0.16);
      s.both((t) => {
        t.ink(0x1b1c1e).disc(0.3, 0.3, 0.08, 0.3, 0.27, 16).disc(0.27, 0.3, 0.08, 0.3, 0.27, 16, -1).tread(0.27, 0.3, 0.3, 0.08, 0.3, 16);
        t.ink(0x9a9ea2).disc(0.29, 0.3, 0.08, 0.26, 0.245, 16).bar([0.285, 0.05, 0.08], [0.285, 0.55, 0.08], 0.006).bar([0.285, 0.3, -0.17], [0.285, 0.3, 0.33], 0.006);
        t.ink(0x1b1c1e).disc(0.24, 0.09, -0.36, 0.09, 0, 8).disc(0.21, 0.09, -0.36, 0.09, 0, 8, -1).ink(0x8d9296).bar([0.22, 0.47, -0.2], [0.22, 0.12, -0.5], 0.014).bar([0.22, 0.95, 0.22], [0.22, 0.98, 0.36], 0.014);
      });
      return s;
    case 'mobility':
      s.ink(0xffffff, ROLE.paint).box(0, 0.24, 0.05, 0.5, 0.12, 1.1, 0.95).box(0, 0.42, 0.42, 0.46, 0.3, 0.4, 0.9).bar([0, 0.28, -0.44], [0, 0.98, -0.3], 0.05, 0.035, 6);
      s.ink(0x202225).box(0, 0.62, 0.32, 0.46, 0.08, 0.42).box(0, 0.88, 0.52, 0.42, 0.46, 0.08, 0.92).bar([-0.24, 1.0, -0.26], [0.24, 1.0, -0.26], 0.015).box(0, 0.86, -0.47, 0.32, 0.2, 0.2, 1.08);
      s.both((t) => void t.ink(0x1b1c1e).disc(0.28, 0.13, -0.42, 0.13, 0, 9).disc(0.18, 0.13, -0.42, 0.13, 0, 9, -1).tread(0.18, 0.28, 0.13, -0.42, 0.13, 9).disc(0.3, 0.13, 0.48, 0.13, 0, 9).disc(0.19, 0.13, 0.48, 0.13, 0, 9, -1).tread(0.19, 0.3, 0.13, 0.48, 0.13, 9));
      return s.ink(0xdfe6ea, ROLE.head).box(0, 0.8, -0.36, 0.08, 0.06, 0.05);
    case 'ball': return s.ink(0xf2f2ee).ball(0, 0.11, 0, 0.11, 0.11, 0.11, 8, 6).ink(0x1c1d1f).box(0, 0.2, 0, 0.07, 0.045, 0.07).box(0.09, 0.09, 0, 0.045, 0.07, 0.07).box(-0.09, 0.09, 0.02, 0.045, 0.07, 0.07).box(0, 0.1, 0.09, 0.07, 0.07, 0.045);
    case 'net': {
      s.ink(0x8a6b42).bar([0, -0.5, 0.1], [0, 1.15, -0.1], 0.014, 0.012, 5);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, b = ((i + 1) / 10) * Math.PI * 2;
        const p = (q: number, r: number, z: number): V => [Math.cos(q) * r, 1.4 + Math.sin(q) * r, -0.12 + z];
        s.ink(0xc9ccce).bar(p(a, 0.25, 0), p(b, 0.25, 0), 0.011, 0.011, 3);
        s.ink(0xeef0ec).bar(p(a, 0.25, 0), p(a, 0.06, 0.42), 0.004, 0.004, 3).bar(p(a, 0.17, 0.2), p(b, 0.17, 0.2), 0.004, 0.004, 3);
      }
      return s;
    }
    case 'bags': return s.ink(0xffffff, ROLE.second).box(0, -0.24, 0, 0.12, 0.34, 0.3, 0.94).ink(0xeceae2).bar([0, -0.07, -0.08], [0, 0, 0], 0.006).bar([0, -0.07, 0.08], [0, 0, 0], 0.006);
    case 'chipOnGround': return s.ink(CHIP[0]).box(0, 0.01, 0, 0.1, 0.018, 0.018).ink(CHIP[1]).box(0.05, 0.012, 0.05, 0.018, 0.018, 0.09).ink(CHIP[2]).box(-0.05, 0.012, 0.04, 0.07, 0.018, 0.018);
    case 'dog':
      // Legs swing in two pairs, the tail wags with the third joint.
      s.ink(0xffffff, ROLE.second);
      s.loft([slice(-0.3, 0.05, 0.055, 0.44), slice(-0.24, 0.085, 0.1, 0.4), slice(-0.02, 0.095, 0.11, 0.37), slice(0.2, 0.08, 0.09, 0.39), slice(0.28, 0.04, 0.05, 0.42)]);
      s.bar([0, 0.44, -0.24], [0, 0.57, -0.34], 0.06, 0.05, 6).ball(0, 0.6, -0.38, 0.065, 0.065, 0.085, 7, 5).bar([0, 0.585, -0.42], [0, 0.57, -0.53], 0.042, 0.03, 6);
      s.ink(0x15130f).box(0, 0.585, -0.54, 0.03, 0.025, 0.02).both((t) => void t.box(0.038, 0.625, -0.445, 0.014, 0.016, 0.012));
      s.ink(0xb5b5b5, ROLE.second).both((t) => void t.box(0.066, 0.6, -0.35, 0.022, 0.1, 0.05, 0.8));
      for (const [x, z, bone] of [[0.055, -0.2, BONE.swing0], [-0.055, -0.2, BONE.swing1], [0.055, 0.2, BONE.swing1], [-0.055, 0.2, BONE.swing0]] as const) s.bone(bone, 0.36, z).ink(0xe8e8e8, ROLE.second).bar([x, 0.36, z], [x, 0.0, z - 0.01], 0.032, 0.022, 5);
      s.bone(BONE.swing2, 0.45, 0.27).ink(0xffffff, ROLE.second).bar([0, 0.44, 0.26], [0, 0.62, 0.42], 0.022, 0.01, 5);
      s.bone(BONE.none).ink(0xb8322a).loft([[-0.255, 0.075], [-0.285, 0.072]].map(([z, r]) => slice(z!, r!, r!, 0.51)), [false, false]);
      return s;
    case 'gullStand': return bird(s, 0xf4f5f3, 0xa9b1b8, 0x15171a, 0xe8c332, 0.56, false, 0xd9a0a0);
    case 'gullFly': return bird(s, 0xf4f5f3, 0xa9b1b8, 0x15171a, 0xe8c332, 0.56, true, 0);
    case 'pigeonStand': return bird(s, 0x767f8a, 0x8f98a3, 0x3a4048, 0x55524e, 0.32, false, 0xb0524a);
    case 'pigeonFly': return bird(s, 0x767f8a, 0x8f98a3, 0x3a4048, 0x55524e, 0.32, true, 0);
    case 'starling': return bird(s, 0x1d1b22, 0x25222b, 0x15131a, 0x4a4036, 0.21, true, 0);
    case 'hawk': return bird(s, 0xc7a37c, 0x7a5236, 0x5a3a26, 0x3a3a34, 0.55, true, 0);
    case 'gooseFly': return bird(s, 0x3c3a38, 0x4a4744, 0x151517, 0x141416, 0.6, true, 0);
    case 'post': return s.ink(0x4a3f33).bar([0, -5, 0], [0, -0.03, 0], 0.17, 0.15, 8).ink(0x6b5d4a).loft([ring(0, 0.15, 0.15, 8), ring(-0.04, 0.155, 0.155, 8)]).ink(0x2d3a2c).bar([0, -5, 0], [0, -1.6, 0], 0.18, 0.165, 8);
    case 'cormorant':
      s.ink(0x16191a).loft([slice(-0.1, 0.05, 0.06, 0.42), slice(0, 0.095, 0.12, 0.32), slice(0.14, 0.09, 0.12, 0.22), slice(0.3, 0.02, 0.03, 0.08)]);
      s.bar([0, 0.42, -0.08], [0, 0.62, -0.1], 0.05, 0.032, 6).ball(0, 0.66, -0.12, 0.035, 0.035, 0.05, 6, 4).ink(0x6b6146).bar([0, 0.66, -0.16], [0, 0.65, -0.27], 0.012, 0.006, 4).ink(0xe9e4cf).box(0, 0.63, -0.135, 0.05, 0.03, 0.03);
      // It dries its wings.
      return s.both((t) => {
        // Arm, hand and the ragged edge of the feathers, seen from the front and from behind.
        const q = (a: V, b: V, c: V, d: V) => t.quad(a, b, c, d).quad(d, c, b, a);
        t.ink(0x23292a);
        q([0.05, 0.44, 0.02], [0.05, 0.2, 0.07], [0.27, 0.2, 0.1], [0.27, 0.55, 0.0]);
        t.ink(0x161a1b);
        q([0.27, 0.55, 0.0], [0.27, 0.2, 0.1], [0.42, 0.23, 0.1], [0.45, 0.47, 0.03]);
        q([0.45, 0.47, 0.03], [0.42, 0.23, 0.1], [0.5, 0.2, 0.11], [0.55, 0.33, 0.07]);
        q([0.06, 0.2, 0.07], [0.12, 0.14, 0.09], [0.2, 0.15, 0.1], [0.24, 0.2, 0.1]);
      });
    case 'goose': {
      s.ink(0x3c3a38).loft([slice(-0.22, 0.05, 0.06, 0.36), slice(-0.08, 0.12, 0.12, 0.33), slice(0.12, 0.12, 0.11, 0.33), slice(0.28, 0.05, 0.05, 0.36)]);
      s.ink(0xf0efea).ball(0, 0.31, 0.2, 0.09, 0.07, 0.1, 7, 4).ink(0x141416).bar([0, 0.38, -0.2], [0, 0.6, -0.26], 0.05, 0.03, 6).ball(0, 0.63, -0.285, 0.035, 0.038, 0.05, 6, 4).bar([0, 0.62, -0.32], [0, 0.61, -0.37], 0.014, 0.008, 4);
      return s.ink(0xf0efea).box(0, 0.54, -0.245, 0.072, 0.02, 0.04).ink(0x1a1a1a).both((t) => void t.bar([0.05, 0.24, 0.03], [0.05, 0, 0.02], 0.012).box(0.05, 0.01, -0.02, 0.05, 0.015, 0.09));
    }
    case 'swan':
      s.ink(0xf8f8f4).loft([slice(-0.42, 0.05, 0.06, 0.18), slice(-0.25, 0.2, 0.17, 0.15), slice(0.1, 0.25, 0.22, 0.17), slice(0.42, 0.14, 0.12, 0.24), slice(0.6, 0.02, 0.03, 0.34)]);
      s.both((t) => void t.ball(0.13, 0.27, 0.14, 0.12, 0.16, 0.38, 7, 4));
      s.bar([0, 0.2, -0.36], [0, 0.5, -0.5], 0.06, 0.045, 7).bar([0, 0.5, -0.5], [0, 0.74, -0.42], 0.045, 0.038, 7).ball(0, 0.78, -0.46, 0.045, 0.048, 0.075, 7, 4);
      return s.ink(0xe0762c).bar([0, 0.775, -0.52], [0, 0.745, -0.62], 0.024, 0.014, 5).ink(0x15130f).box(0, 0.79, -0.53, 0.05, 0.03, 0.03);
    case 'mackerel': case 'bass': case 'mullet': case 'sand eel': return fish(kind);
    case 'dropping': return s.ink(0xf4f5f0).ball(0, 0, 0, 0.022, 0.035, 0.022, 6, 4);
    case 'splashDrop': return s.ink(0xe8f2f4, ROLE.chrome).ball(0, 0, 0, 0.03, 0.045, 0.03, 5, 3);
    default: return s;
  }
}

/** Gull, pigeon, starling or hawk; "long" is the length from beak to tail. */
function bird(s: Shape, body: number, back: number, tip: number, beak: number, long: number, flies: boolean, legs: number): Shape {
  const k = long / 0.56;
  const y0 = flies ? 0 : 0.2 * k;
  const up = flies ? 0 : 0.35;
  const sl = (z: number, rx: number, ry: number, y: number) => slice(z * k, rx * k, ry * k, y0 + y * k - z * up * k, 7);
  s.ink(body).loft([sl(-0.2, 0.03, 0.03, 0.03), sl(-0.14, 0.06, 0.06, 0.02), sl(-0.02, 0.078, 0.075, 0), sl(0.12, 0.05, 0.045, 0), sl(0.2, 0.025, 0.02, 0)]);
  const hy = y0 + (flies ? 0.04 : 0.17) * k, hz = (flies ? -0.215 : -0.15) * k;
  if (!flies) s.bar([0, y0 + 0.05 * k, -0.12 * k], [0, hy, hz], 0.05 * k, 0.04 * k, 6);
  s.ball(0, hy, hz, 0.042 * k, 0.042 * k, 0.052 * k, 7, 5);
  s.ink(beak).bar([0, hy - 0.004 * k, hz - 0.045 * k], [0, hy - 0.012 * k, hz - 0.105 * k], 0.013 * k, 0.006 * k, 4);
  s.ink(0x111111).both((t) => void t.box(0.036 * k, hy + 0.01 * k, hz - 0.024 * k, 0.012 * k, 0.012 * k, 0.012 * k));
  // Tail.
  const ty = y0 - 0.19 * up * k, q = (a: V, b: V, c: V, d: V) => s.quad(a, b, c, d).quad(b, a, d, c);
  s.ink(body === 0xf4f5f3 ? 0xf4f5f3 : tip);
  q([-0.024 * k, ty + 0.012 * k, 0.17 * k], [-0.07 * k, ty - 0.03 * k, 0.33 * k], [0.07 * k, ty - 0.03 * k, 0.33 * k], [0.024 * k, ty + 0.012 * k, 0.17 * k]);
  if (flies) {
    const root = 0.045 * k, wrist = 0.3 * k, end = 0.68 * k, wy = 0.03 * k;
    s.both((t, side) => {
      const both = (a: V, b: V, c: V, d: V) => t.quad(a, b, c, d).quad(d, c, b, a);
      t.bone(side > 0 ? BONE.wingR : BONE.wingL, 0, wy, root).ink(back);
      both([root, wy, 0.1 * k], [wrist, wy, 0.1 * k], [wrist, wy, -0.12 * k], [root, wy, -0.1 * k]);
      t.bone(side > 0 ? BONE.tipR : BONE.tipL, wrist, wy, root);
      both([wrist, wy, 0.1 * k], [end * 0.82, wy, 0.1 * k], [end * 0.82, wy, -0.03 * k], [wrist, wy, -0.12 * k]);
      t.ink(tip);
      both([end * 0.82, wy, 0.1 * k], [end, wy, 0.13 * k], [end, wy, 0.1 * k], [end * 0.82, wy, -0.03 * k]);
    });
    s.bone(BONE.none);
  } else {
    // Folded wings with dark tips over the tail.
    s.both((t) => {
      t.ink(back).loft([slice(-0.1 * k, 0.02 * k, 0.03 * k, y0 + 0.06 * k), slice(0.02 * k, 0.04 * k, 0.07 * k, y0 + 0.015 * k), slice(0.16 * k, 0.026 * k, 0.045 * k, y0 - 0.035 * k)].map((r) => r.map(([x, y, z]): V => [x + 0.05 * k, y, z])));
      t.ink(tip).bar([0.045 * k, y0 - 0.03 * k, 0.15 * k], [0.02 * k, y0 - 0.09 * k, 0.36 * k], 0.026 * k, 0.006 * k, 5);
      t.ink(legs).bar([0.032 * k, y0 - 0.05 * k, 0.01 * k], [0.032 * k, 0, 0.0], 0.007 * k, 0.007 * k, 4).box(0.032 * k, 0.004, -0.02 * k, 0.045 * k, 0.008, 0.055 * k);
    });
  }
  return s;
}

/** Geometry with normal vertex colours, for the thing in the beak of the player. */
export function plainGeometry(s: Shape): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(s.position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(s.normal), 3));
  const colour = new Float32Array(s.count * 3);
  const c = new Color();
  for (let i = 0; i < s.count; i++) c.setRGB(s.tint[i * 4]! / 255, s.tint[i * 4 + 1]! / 255, s.tint[i * 4 + 2]! / 255, 'srgb').toArray(colour, i * 3);
  g.setAttribute('color', new BufferAttribute(colour, 3));
  g.setIndex(s.index);
  return g;
}
export const plainMaterial = new MeshLambertMaterial({ vertexColors: true });
