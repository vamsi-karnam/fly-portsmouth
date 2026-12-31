/**
 * Models of all vehicles, made from their measured sizes in sim/kinds.ts. No real makes: common shapes only.
 * The origin is on the road below the middle of the vehicle, -z is forward. British cars: the driver sits on the right,
 * white number plate in front, yellow plate behind.
 *
 * Three levels of detail: 2 = seen from a few metres, with an inside and glass; 1 = across the street; 0 = far away.
 */
import { KINDS, type VehicleKind } from '../sim/kinds';
import { BONE, ROLE, Shape } from './shape';

type V = readonly [number, number, number];
export type Detail = 0 | 1 | 2;
export interface Model {
  solid: Shape;
  /** Clear glass, only in the closest models. */
  glass: Shape | null;
}

const TYRE = 0x17181a;
const TRIM = 0x1b1c1f;
const DARK = 0x0c0d0f;
const GLASS = 0x1a2126;
const LAMP = 0xdfe6ea;
const RED = 0x9c1414;
const AMBER = 0xd0791a;

// ---------------------------------------------------------------- parts that all vehicles use

function wheel(s: Shape, side: 1 | -1, x: number, z: number, r: number, wide: number, detail: Detail, steered: boolean, rim = 0xa9adb0): void {
  void side;
  s.bone(steered ? BONE.steered : BONE.wheel, r, z, x - wide / 2);
  const sides = detail === 2 ? 14 : detail === 1 ? 8 : 6;
  s.ink(TYRE).tread(x - wide, x, r, z, r, sides).disc(x, r, z, r, r * 0.66, sides);
  if (detail === 0) {
    s.ink(0x70757a).disc(x, r, z, r * 0.66, 0, sides);
  } else {
    s.ink(0x24272a).disc(x - 0.02, r, z, r * 0.68, 0, sides);
    s.ink(rim, ROLE.chrome);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, w = detail === 2 ? 0.27 : 0.36;
      const p = (q: number, l: number): V => [x - 0.004, r + Math.cos(q) * r * l, z + Math.sin(q) * r * l];
      s.quad(p(a - w, 0.66), p(a - 0.6, 0.14), p(a + 0.6, 0.14), p(a + w, 0.66));
    }
    if (detail === 2) s.disc(x + 0.004, r, z, r * 0.7, r * 0.6, sides).disc(x + 0.004, r, z, r * 0.2, 0, 6);
  }
  s.bone(BONE.none);
}

/** Dark space around a wheel. It lies on the side of the body, so no hole is needed. */
function arch(s: Shape, x: number, z: number, r: number, low: number, sides = 8): void {
  s.ink(DARK);
  const points: V[] = [[x, low, z + r]];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI;
    points.push([x, 0.32 + Math.sin(a) * r, z + Math.cos(a) * r]);
  }
  points.push([x, low, z - r]);
  s.poly(points);
}

/** Number plate: 520 mm x 111 mm, with dark blocks in the place of letters. */
function plate(s: Shape, y: number, z: number, look: 1 | -1, detail: Detail, x = 0): void {
  const q = (cx: number, w: number, h: number, dz: number) => {
    const a: V = [cx - (w / 2) * look, y - h / 2, z + dz * look], b: V = [cx + (w / 2) * look, y - h / 2, z + dz * look];
    s.quad(a, b, [b[0], y + h / 2, b[2]], [a[0], y + h / 2, a[2]]);
  };
  s.ink(look < 0 ? 0xf2f2ec : 0xf0c81e);
  q(x, 0.52, 0.112, 0.012);
  if (detail < 2) return;
  s.ink(0x101010);
  // Seven plain blocks of the size of the letters: two, two, a space, three. No registration can be read.
  for (const k of [-0.206, -0.145, -0.084, -0.023, 0.084, 0.145, 0.206]) q(x + k * look, 0.044, 0.074, 0.016);
}

/** Upper body of a driver behind the wheel. It is hidden in parked cars. */
function driver(s: Shape, x: number, y: number, z: number, scale = 1): void {
  s.bone(BONE.driver);
  s.ink(0xffffff, ROLE.second).loft([
    ring(x, z - 0.1, 0.1, 0.06, y + 0.5 * scale), ring(x, z, 0.21, 0.13, y + 0.42 * scale), ring(x, z + 0.02, 0.2, 0.13, y),
  ].map(flat), [true, false]);
  s.both((t, side) => void t.at(0, 0, 0).bar([x * side + 0.2, y + 0.38 * scale, z - 0.02], [x * side + 0.17, y + 0.12 * scale, z - 0.26], 0.05, 0.045));
  s.ink(0xffffff, ROLE.skin).both((t, side) => void t.bar([x * side + 0.17, y + 0.12 * scale, z - 0.26], [x * side + 0.1, y + 0.2 * scale, z - 0.46], 0.04, 0.035));
  s.bar([x, y + 0.42 * scale, z - 0.02], [x, y + 0.56 * scale, z - 0.03], 0.055).ball(x, y + 0.655 * scale, z - 0.05, 0.085, 0.115, 0.1, 8, 5);
  s.ink(0xffffff, ROLE.hair).ball(x, y + 0.675 * scale, z - 0.035, 0.094, 0.118, 0.108, 8, 4, 0, 0.52);
  s.bone(BONE.none);
}

const ring = (x: number, z: number, rx: number, rz: number, y: number): [number, number, number, number, number] => [x, z, rx, rz, y];
/** Horizontal oval, in the direction that loft() wants for shapes from top to bottom. */
function flat([x, z, rx, rz, y]: [number, number, number, number, number]): V[] {
  const out: V[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    out.push([x + Math.cos(a) * rx, y, z + Math.sin(a) * rz]);
  }
  return out;
}

function seat(s: Shape, x: number, y: number, z: number, wide = 0.46): void {
  s.ink(0x1d1f22).box(x, y + 0.02, z + 0.18, wide, 0.62, 0.13, 0.86).box(x, y + 0.4, z + 0.21, 0.24, 0.14, 0.09, 0.9);
}

// ---------------------------------------------------------------- cars

interface CarSpec {
  kind: VehicleKind;
  /** Height of the body behind the bumper, at the windscreen, and at the tail. */
  nose: number;
  cowl: number;
  tail: number;
  /** Distances behind the front bumper: foot and head of the windscreen, head and foot of the rear window. */
  screen: [number, number];
  back: [number, number];
  clear: number;
  wheel: number;
  /** Side windows: ends of the panes behind the front bumper. */
  posts: number[];
  rails?: boolean;
  /** Boot lid behind the rear window (saloon). */
  boot?: boolean;
}

const CARS: CarSpec[] = [
  { kind: 'hatch', nose: 0.72, cowl: 0.99, tail: 1.0, screen: [0.98, 1.62], back: [3.42, 3.86], clear: 0.2, wheel: 0.31, posts: [1.2, 2.32, 3.2] },
  { kind: 'saloon', nose: 0.7, cowl: 0.96, tail: 1.02, screen: [1.2, 1.92], back: [3.22, 4.02], clear: 0.18, wheel: 0.325, posts: [1.45, 2.5, 3.42], boot: true },
  { kind: 'suv', nose: 0.86, cowl: 1.12, tail: 1.12, screen: [1.14, 1.72], back: [3.86, 4.32], clear: 0.26, wheel: 0.36, posts: [1.36, 2.42, 3.38, 4.02], rails: true },
  { kind: 'estate', nose: 0.7, cowl: 0.96, tail: 1.0, screen: [1.2, 1.9], back: [4.12, 4.52], clear: 0.18, wheel: 0.325, posts: [1.45, 2.48, 3.4, 4.2], rails: true },
  { kind: 'taxi', nose: 0.7, cowl: 0.96, tail: 1.02, screen: [1.2, 1.92], back: [3.22, 4.02], clear: 0.18, wheel: 0.325, posts: [1.45, 2.5, 3.42], boot: true },
];

/** One cross section of the lower body, from the right side over the top to the left side. */
function section(z: number, top: number, w: number, low: number, crown: number, detail: Detail): V[] {
  const h = top - low;
  const half: [number, number][] = detail === 0
    ? [[w * 0.94, low], [w, low + h * 0.5], [w * 0.92, top]]
    : [[w * 0.86, low], [w * 0.97, low + 0.1], [w, low + h * 0.48], [w * 0.975, low + h * 0.8], [w * 0.91, top - 0.012], [w * 0.5, top + crown]];
  return [...half.map(([x, y]): V => [x, y, z]), ...half.reverse().map(([x, y]): V => [-x, y, z])];
}

function car(spec: CarSpec, detail: Detail): Model {
  const { length: L, width: W, height: H, overhang, wheelbase } = KINDS[spec.kind];
  const s = new Shape();
  const glass = detail === 2 ? new Shape() : null;
  const w = W / 2;
  const z = (d: number) => d - L / 2;
  const low = spec.clear;
  const frontAxle = z(overhang), rearAxle = z(overhang + wheelbase);
  const top = (d: number): number => {
    // Height of the bonnet, the waist line and the boot along the car.
    const line: [number, number][] = [[0, spec.nose - 0.12], [0.07, spec.nose - 0.02], [0.3, spec.nose + 0.05], [spec.screen[0], spec.cowl], [spec.back[1], spec.tail], [L - 0.12, spec.tail - 0.02], [L, spec.tail - 0.1]];
    for (let i = 1; i < line.length; i++) {
      const [a, ya] = line[i - 1]!, [b, yb] = line[i]!;
      if (d <= b) return ya + ((yb - ya) * (d - a)) / (b - a);
    }
    return spec.tail;
  };
  const wide = (d: number): number => w * Math.min(1, 0.8 + 0.2 * Math.min(1, d / 0.5) ** 0.6, 0.86 + 0.14 * Math.min(1, (L - d) / 0.45) ** 0.6);
  const stations = detail === 0 ? [0, 0.35, spec.screen[0], L - 0.35, L] : detail === 1 ? [0, 0.12, 0.5, spec.screen[0], L / 2, L - 0.5, L - 0.08, L] : [0, 0.05, 0.16, 0.34, 0.6, spec.screen[0] * 0.85, spec.screen[0], spec.screen[0] + 0.1, L * 0.45, L * 0.65, ...(spec.back[1] - 0.1 < L - 0.45 ? [spec.back[1] - 0.1, spec.back[1]] : [L - 0.7]), L - 0.4, L - 0.16, L - 0.04, L];
  s.ink(0xffffff, ROLE.paint);
  s.loft(stations.map((d) => section(z(d), top(d), wide(d), d < 0.05 || d > L - 0.04 ? low + 0.09 : low, d < spec.screen[0] - 0.01 ? 0.03 : detail === 2 && d > spec.screen[0] + 0.05 && d < spec.back[1] - 0.05 ? -0.12 : 0.012, detail)));
  s.soil(low, 0.62, 0.45);

  // Cabin: waist line (b) and edge of the roof (t).
  const [f0, f1] = spec.screen, [r1, r0] = spec.back;
  const wb = w * 0.905, wt = w * 0.73, edge = H - 0.075;
  const yb = (d: number) => top(d) - 0.015;
  /** Point on the side of the cabin: distance behind the bumper at the waist, share of the height. */
  const lean = (d: number) => f1 + ((d - f0) * (r1 - f1)) / (r0 - f0);
  const at = (d: number, k: number, inside = 0): V => [wb + (wt - wb) * k - inside, yb(d) + (edge - yb(d)) * k, z(d + (lean(d) - d) * k)];
  const paneRole = glass ?? s;
  const first = spec.posts[0]!, last = spec.posts[spec.posts.length - 1]!;

  // Windscreen and rear window.
  const g = (q: Shape) => q.ink(GLASS, ROLE.glass);
  g(paneRole).quad([wb * 0.93, yb(f0), z(f0)], [-wb * 0.93, yb(f0), z(f0)], [-wt * 0.95, edge, z(f1)], [wt * 0.95, edge, z(f1)]);
  g(paneRole).quad([-wb * 0.9, yb(r0), z(r0)], [wb * 0.9, yb(r0), z(r0)], [wt * 0.93, edge, z(r1)], [-wt * 0.93, edge, z(r1)]);
  // Side windows with posts between them.
  for (const q of new Set([paneRole])) {
    g(q).both((t) => {
      for (let i = 0; i + 1 < spec.posts.length; i++) t.quad(at(spec.posts[i]! + 0.03, 0.05), at(spec.posts[i]! + 0.03, 0.96), at(spec.posts[i + 1]! - 0.03, 0.96), at(spec.posts[i + 1]! - 0.03, 0.05));
    });
  }
  const out = 0.004;
  s.both((t) => {
    // Front corner, middle posts, and the wide panel at the back.
    t.ink(0xffffff, ROLE.paint);
    t.quad([wb * 0.93, yb(f0), z(f0)], [wt * 0.95, edge, z(f1)], at(first + 0.03, 1, -out), at(first + 0.03, 0, -out));
    t.quad(at(last - 0.03, 0, -out), at(last - 0.03, 1, -out), [wt * 0.93, edge, z(r1)], [wb * 0.9, yb(r0), z(r0)]);
    if (detail === 2) {
      // The same corners from the inside, seen through the glass.
      t.ink(0x26282b);
      t.quad(at(first + 0.03, 0, 0.01), at(first + 0.03, 1, 0.01), [wt * 0.94, edge, z(f1)], [wb * 0.92, yb(f0), z(f0)]);
      t.quad([wb * 0.89, yb(r0), z(r0)], [wt * 0.92, edge, z(r1)], at(last - 0.03, 1, 0.01), at(last - 0.03, 0, 0.01));
      for (const p of spec.posts.slice(1, -1)) t.quad(at(p + 0.045, 0, 0.01), at(p + 0.045, 1, 0.01), at(p - 0.045, 1, 0.01), at(p - 0.045, 0, 0.01));
    }
    if (detail > 0) {
      t.ink(TRIM);
      for (const p of spec.posts.slice(1, -1)) t.quad(at(p - 0.045, 0, -out), at(p - 0.045, 1, -out), at(p + 0.045, 1, -out), at(p + 0.045, 0, -out));
      t.quad(at(first, 0, -out), at(first, 0.06, -out), at(last, 0.06, -out), at(last, 0, -out));
    }
  });

  // Roof.
  const roof = (d: number, drop: number): V[] => {
    const half: [number, number][] = detail === 0 ? [[wt + 0.02, edge - 0.02], [wt * 0.8, H - 0.01]] : [[wt + 0.022, edge - 0.035], [wt + 0.004, edge + 0.025], [wt * 0.72, H - 0.012], [wt * 0.3, H]];
    return [...half.map(([x, y]): V => [x, y - drop, z(d)]), ...half.reverse().map(([x, y]): V => [-x, y - drop, z(d)])];
  };
  s.ink(0xffffff, ROLE.paint);
  const mid = (f1 + r1) / 2;
  s.loft(detail === 0 ? [roof(f1, 0.02), roof(r1, 0.02)] : [roof(f1 - 0.05, 0.05), roof(f1 + 0.12, 0.012), roof(mid, 0), roof(r1 - 0.12, 0.012), roof(r1 + 0.05, 0.05)], [false, false], false);

  // Wheels and lamps.
  const r = spec.wheel;
  s.both((t, side) => {
    if (detail > 0) {
      arch(t, w * 0.997 + 0.004, frontAxle, r + 0.055, low + 0.01, detail === 2 ? 9 : 6);
      arch(t, w * 0.997 + 0.004, rearAxle, r + 0.055, low + 0.01, detail === 2 ? 9 : 6);
    }
    wheel(t, side, w + 0.012, frontAxle, r, 0.2, detail, true);
    wheel(t, side, w + 0.012, rearAxle, r, 0.2, detail, false);
    const lampY = spec.nose - 0.075;
    t.ink(LAMP, ROLE.head).box(w * 0.655, lampY, z(0.13), 0.34, 0.115, 0.16, 0.94);
    const rearY = spec.boot ? spec.tail - 0.14 : spec.tail - 0.06;
    if (spec.boot) t.ink(RED, ROLE.tail).box(w * 0.66, rearY, z(L - 0.062), 0.38, 0.12, 0.13, 0.94);
    else t.ink(RED, ROLE.tail).box(w * 0.735, rearY - 0.03, z(L - 0.105), 0.15, 0.27, 0.16, 0.92);
    if (detail > 0) {
      t.ink(AMBER, side > 0 ? ROLE.right : ROLE.left).box(w * 0.74, lampY - 0.072, z(0.13), 0.13, 0.03, 0.16);
      t.box(w * (spec.boot ? 0.7 : 0.735), rearY - (spec.boot ? 0.08 : 0.19), z(L - 0.075), 0.14, 0.045, 0.13);
    }
  });
  if (detail > 0) {
    s.ink(TRIM).box(0, spec.nose - 0.11, z(0.02), W * 0.44, 0.1, 0.05).box(0, low + 0.17, z(0.012), W * 0.62, 0.15, 0.06).box(0, low + 0.13, z(L - 0.012), W * 0.66, 0.15, 0.06);
    plate(s, spec.nose - 0.24, z(-0.012), -1, detail);
    plate(s, spec.boot ? spec.tail - 0.3 : spec.tail - 0.2, z(L + 0.004), 1, detail);
    s.both((t) => {
      if (detail === 2) t.ink(TRIM).bar([w * 0.86, spec.cowl + 0.03, z(first + 0.1)], [w + 0.05, spec.cowl + 0.06, z(first + 0.12)], 0.022, 0.018, 4);
      t.ink(0xffffff, ROLE.paint).box(w + 0.075, spec.cowl + 0.07, z(first + 0.12), 0.17, 0.12, 0.1, 0.9);
      if (spec.rails) t.ink(0x55595c, ROLE.chrome).bar([wt - 0.03, H + 0.03, z(f1 + 0.25)], [wt - 0.03, H + 0.03, z(r1 - 0.15)], 0.016, 0.016, 4);
    });
  }
  if (detail === 2) details(s, spec, { L, W, H, w, wb, wt, edge, z, yb, at, top, low });
  if (spec.kind === 'taxi') s.ink(0xf4efe0).box(0, H + 0.07, z(f1 + 0.6), 0.72, 0.15, 0.18, 0.86).ink(0xffb52e, ROLE.sign).box(0, H + 0.07, z(f1 + 0.6), 0.5, 0.08, 0.186);
  return { solid: s, glass };
}

interface Frame {
  L: number; W: number; H: number; w: number; wb: number; wt: number; edge: number; low: number;
  z: (d: number) => number; yb: (d: number) => number; at: (d: number, k: number, inside?: number) => V; top: (d: number) => number;
}

/** What only a gull at arm's length can see: the inside, door lines, handles, wipers. */
function details(s: Shape, spec: CarSpec, f: Frame): void {
  const { z, w, wb, wt, edge, L } = f;
  const [f0, f1] = spec.screen, [r1, r0] = spec.back;
  // Inside: a dark tub below the windows, dashboard, seats.
  s.ink(0x15171a).quad([-wb * 0.95, f.yb(L / 2) + 0.012, z(r0 - 0.05)], [wb * 0.95, f.yb(L / 2) + 0.012, z(r0 - 0.05)], [wb * 0.95, f.yb(f0) + 0.012, z(f0 + 0.05)], [-wb * 0.95, f.yb(f0) + 0.012, z(f0 + 0.05)]);
  s.ink(0x2c2e31).quad([wt * 0.97, edge + 0.02, z(f1 + 0.02)], [wt * 0.97, edge + 0.02, z(r1 - 0.02)], [-wt * 0.97, edge + 0.02, z(r1 - 0.02)], [-wt * 0.97, edge + 0.02, z(f1 + 0.02)]);
  s.ink(0x1c1e21).box(0, spec.cowl + 0.05, z(f0 + 0.42), wb * 1.8, 0.1, 0.3, 0.8);
  const row = f1 + 0.42, base = spec.cowl - 0.12;
  seat(s, 0.37, base, z(row));
  seat(s, -0.37, base, z(row));
  if (r1 - row > 0.9) {
    seat(s, 0.36, base - 0.06, z(row + 0.86));
    seat(s, -0.36, base - 0.06, z(row + 0.86));
  }
  driver(s, 0.37, H0(spec) - 0.27, z(row + 0.05), 0.86);
  s.ink(0x111214);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, b = ((i + 1) / 10) * Math.PI * 2;
    s.bar([0.37 + Math.cos(a) * 0.17, spec.cowl + 0.08 + Math.sin(a) * 0.15, z(row - 0.42) + Math.sin(a) * -0.06], [0.37 + Math.cos(b) * 0.17, spec.cowl + 0.08 + Math.sin(b) * 0.15, z(row - 0.42) + Math.sin(b) * -0.06], 0.013, 0.013, 3);
  }
  s.both((t) => {
    // Door lines follow the curve of the side.
    const side = (d: number, k: number): V => {
      const h = f.top(d) - f.low;
      const x = k < 0.48 ? 0.97 + (0.03 * (k - 0.1)) / 0.38 : k < 0.8 ? 1 - (0.025 * (k - 0.48)) / 0.32 : 0.975 - (0.065 * (k - 0.8)) / 0.2;
      return [w * x + 0.0035, f.low + h * k, z(d)];
    };
    t.ink(0x0e0f10);
    const lines = [spec.posts[0]! + 0.05, ...spec.posts.slice(1, 3)];
    for (const d of lines) for (const [a, b] of [[0.12, 0.48], [0.48, 0.8], [0.8, 0.97]] as const) t.quad(side(d + 0.006, a), side(d - 0.006, a), side(d - 0.006, b), side(d + 0.006, b));
    t.quad(side(lines[lines.length - 1]!, 0.12), side(lines[0]!, 0.12), side(lines[0]!, 0.134), side(lines[lines.length - 1]!, 0.134));
    t.ink(0xffffff, ROLE.paint);
    for (const d of spec.posts.slice(1, 3)) {
      const p = side(d - 0.16, 0.83);
      t.box(p[0] + 0.012, p[1], p[2], 0.03, 0.03, 0.2, 0.9);
    }
    t.ink(DARK).bar([0.06, spec.cowl + 0.012, z(f0 - 0.02)], [wb * 0.72, spec.cowl + 0.09, z(f0 + 0.1)], 0.011, 0.007, 3);
  });
  // Edges of the bonnet and of the rear door.
  s.ink(0x0e0f10);
  s.both((t) => void t.quad([w * 0.8, f.top(0.4) + 0.012, z(0.4)], [w * 0.788, f.top(0.4) + 0.014, z(0.4)], [w * 0.8, spec.cowl + 0.006, z(f0 - 0.06)], [w * 0.812, spec.cowl + 0.004, z(f0 - 0.06)]));
  s.ink(0x2a2c2e).bar([0.1, f.H - 0.01, z(r1 - 0.08)], [0.1, f.H + 0.1, z(r1 + 0.08)], 0.012, 0.006, 4);
  s.ink(0x8d9194, ROLE.chrome).disc(0, spec.nose - 0.1, z(-0.012), 0.001, 0, 3).box(0, spec.nose - 0.075, z(-0.006), 0.09, 0.05, 0.012);
}
const H0 = (spec: CarSpec): number => spec.cowl + (spec.kind === 'suv' ? 0.02 : 0);

// ---------------------------------------------------------------- boxes with round edges

/** Long box with round edges, from the front to the back. "taper" narrows the roof. */
function hull(s: Shape, x: number, y0: number, y1: number, front: number, back: number, half: number, round = 0.12, taper = 1, slope = 0): void {
  const cut = (z: number, inset: number, lift: number): V[] => {
    const w = half - inset, t = half * taper - inset, r = Math.max(0.01, round - inset * 0.5);
    const right: [number, number][] = [[w - r * 0.4, y0 + inset], [w, y0 + inset + r * 0.6], [t, y1 - lift - r], [t - r * 0.35, y1 - lift - r * 0.3], [t - r, y1 - lift]];
    return [...right.map(([a, b]): V => [x + a, b, z + slope * Math.max(0, b - y0)]), ...right.reverse().map(([a, b]): V => [x - a, b, z + slope * Math.max(0, b - y0)])];
  };
  s.loft([cut(front, round * 0.8, round * 0.8), cut(front + round * 0.35, round * 0.2, round * 0.2), cut(front + round, 0, 0), cut(back - round, 0, 0), cut(back - round * 0.35, round * 0.2, round * 0.2), cut(back, round * 0.8, round * 0.8)]);
}

/** Flat panel on the right side of a vehicle (use with both()). */
function pane(s: Shape, x: number, y0: number, y1: number, z0: number, z1: number, lean = 0): void {
  s.quad([x, y0, z1], [x, y0, z0], [x - lean, y1, z0], [x - lean, y1, z1]);
}
function face(s: Shape, x0: number, x1: number, y0: number, y1: number, z: number, look: 1 | -1, lean = 0): void {
  if (look > 0) s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z - lean], [x0, y1, z - lean]);
  else s.quad([x1, y0, z], [x0, y0, z], [x0, y1, z + lean], [x1, y1, z + lean]);
}

function ends(s: Shape, w: number, front: number, back: number, headY: number, tailY: number, detail: Detail): void {
  s.both((t, side) => {
    t.ink(LAMP, ROLE.head).box(w - 0.24, headY, front + 0.03, 0.3, 0.17, 0.12, 0.95);
    t.ink(RED, ROLE.tail).box(w - 0.11, tailY, back - 0.03, 0.13, 0.26, 0.1);
    if (detail === 0) return;
    t.ink(AMBER, side > 0 ? ROLE.right : ROLE.left).box(w - 0.09, headY, front + 0.05, 0.08, 0.15, 0.13).box(w - 0.11, tailY + 0.18, back - 0.03, 0.13, 0.1, 0.1);
  });
}

function mirrors(s: Shape, w: number, y: number, z: number, big: boolean): void {
  s.ink(TRIM).both((t) => {
    t.bar([w - 0.02, y, z], [w + 0.14, y + 0.03, z - 0.02], 0.02);
    t.box(w + 0.17, y + (big ? -0.05 : 0.02), z - 0.02, 0.16, big ? 0.36 : 0.24, 0.1, 0.92);
  });
}

// ---------------------------------------------------------------- vans and lorries

function van(detail: Detail, ambulance = false): Model {
  const k = KINDS[ambulance ? 'ambulance' : 'van'];
  const s = new Shape();
  const glass = detail === 2 ? new Shape() : null;
  const L = k.length, w = k.width / 2, H = k.height;
  const f = -L / 2, b = L / 2;
  const paint = () => s.ink(ambulance ? 0xf2d21a : 0xffffff, ambulance ? ROLE.plain : ROLE.paint);
  const low = 0.24;
  // Bonnet, sloping windscreen, then the tall body.
  const cut = (d: number, top: number, half: number, floor = low): V[] => {
    const right: [number, number][] = [[half - 0.08, floor], [half, floor + 0.14], [half, Math.min(top - 0.12, 1.12)], [half - Math.max(0, top - 1.3) * 0.07, top - 0.1], [half - 0.12 - Math.max(0, top - 1.3) * 0.07, top]];
    return [...right.map(([x, y]): V => [x, y, f + d]), ...right.reverse().map(([x, y]): V => [-x, y, f + d])];
  };
  paint();
  const cab = ambulance ? 2.35 : L;
  const roof = ambulance ? 2.2 : H;
  s.loft([cut(0, 0.78, w * 0.84, low + 0.1), cut(0.1, 0.92, w * 0.94), cut(0.45, 1.06, w), cut(0.8, 1.16, w), cut(1.62, roof - 0.1, w), cut(1.95, roof, w), cut(Math.min(cab, L - 0.12), roof, w), cut(cab, roof - 0.06, w * 0.985)]);
  s.soil(low, 0.8, 0.5);
  const target = glass ?? s;
  const lean = (y: number) => 0.8 + ((y - 1.16) * 0.82) / (roof - 0.1 - 1.16);
  const gx = (y: number) => w - Math.max(0, y - 1.3) * 0.07;
  target.ink(GLASS, ROLE.glass).quad([w * 0.86, 1.2, f + lean(1.2) - 0.015], [-w * 0.86, 1.2, f + lean(1.2) - 0.015], [-w * 0.8, roof - 0.2, f + lean(roof - 0.2) - 0.015], [w * 0.8, roof - 0.2, f + lean(roof - 0.2) - 0.015]);
  target.both((t) => void t.quad([gx(1.2) + 0.006, 1.2, f + 1.98], [gx(1.2) + 0.006, 1.2, f + lean(1.2) + 0.14], [gx(1.95) - 0.01, 1.95, f + lean(1.95) + 0.12], [gx(1.95) - 0.01, 1.95, f + 1.98]));
  if (detail === 2) {
    // The windows lie on the painted body, so the inside is a dark lining with the driver just behind the glass.
    s.ink(0x111417).quad([w * 0.86, 1.2, f + lean(1.2) - 0.006], [-w * 0.86, 1.2, f + lean(1.2) - 0.006], [-w * 0.8, roof - 0.2, f + lean(roof - 0.2) - 0.006], [w * 0.8, roof - 0.2, f + lean(roof - 0.2) - 0.006]);
    s.both((t) => void t.quad([gx(1.2) + 0.003, 1.2, f + 1.98], [gx(1.2) + 0.003, 1.2, f + lean(1.2) + 0.14], [gx(1.95) - 0.013, 1.95, f + lean(1.95) + 0.12], [gx(1.95) - 0.013, 1.95, f + 1.98]));
    portrait(s, 0.42, 1.24, (y) => f + lean(y) - 0.011, 0.98);
  }
  const r = 0.34;
  s.both((t, side) => {
    if (detail > 0) {
      arch(t, w + 0.004, f + k.overhang, r + 0.06, low + 0.01, 8);
      arch(t, w + 0.004, f + k.overhang + k.wheelbase, r + 0.06, low + 0.01, 8);
      t.ink(TRIM);
      pane(t, w + 0.012, 0.52, 0.64, f + k.overhang + 0.5, f + k.overhang + k.wheelbase - 0.5);
      t.ink(0x101112);
      for (const d of ambulance ? [2.1] : [2.1, 3.25]) pane(t, w + 0.004, 0.4, 1.2, f + d - 0.007, f + d + 0.007);
      if (!ambulance) pane(t, w - 0.035, 1.42, 1.44, f + 2.1, f + 3.9);
    }
    wheel(t, side, w + 0.012, f + k.overhang, r, 0.22, detail, true, 0x8b8f92);
    wheel(t, side, w + 0.012, f + k.overhang + k.wheelbase, r, 0.22, detail, false, 0x8b8f92);
  });
  if (ambulance) {
    // Box body with green and yellow squares.
    s.ink(0xf2f0e6);
    hull(s, 0, 0.42, H, f + 2.15, b, w, 0.1);
    s.both((t) => {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
        t.ink((i + j) % 2 ? 0x0c7a3c : 0xf2d21a);
        pane(t, w + 0.004, 0.72 + j * 0.42, 1.14 + j * 0.42, f + 2.35 + i * 0.48, f + 2.83 + i * 0.48);
      }
      t.ink(GLASS, ROLE.glass);
      pane(t, w + 0.006, 1.7, 2.15, f + 3.2, f + 4.0);
    });
    s.ink(0x2d62d8, ROLE.beacon).box(0, roof + 0.1, f + 1.95, 1.5, 0.15, 0.24, 0.94);
    s.both((t) => void t.box(w - 0.12, H - 0.12, b + 0.01, 0.18, 0.12, 0.05));
    for (let i = 0; i < 5; i++) {
      s.ink(i % 2 ? 0xd9322a : 0xf2d21a);
      face(s, -w * 0.9 + i * w * 0.36, -w * 0.9 + (i + 1) * w * 0.36, 0.6, 1.4, b + 0.004, 1);
    }
  }
  ends(s, w, f, b, 0.8, ambulance ? 0.62 : 1.02, detail);
  if (detail > 0) {
    s.ink(TRIM).box(0, 0.42, f + 0.02, k.width * 0.86, 0.26, 0.1).box(0, 0.38, b, k.width * 0.94, 0.16, 0.12);
    s.ink(0x202224).box(0, 0.72, f + 0.0, k.width * 0.4, 0.14, 0.05);
    if (!ambulance) {
      s.ink(0x101112);
      face(s, -0.008, 0.008, 0.5, H - 0.25, b + 0.004, 1);
      s.ink(GLASS, ROLE.glass).both((t) => face(t, 0.1, w * 0.78, 1.42, 1.98, b + 0.006, 1));
    }
    mirrors(s, w, 1.28, f + 1.12, true);
    plate(s, 0.46, f - 0.045, -1, detail);
    plate(s, 0.62, b + 0.012, 1, detail, ambulance ? 0 : -0.45);
  }
  return { solid: s, glass };
}

/** Driver behind a flat window: head and shoulders as thin shapes just inside the glass. */
function portrait(s: Shape, x: number, y: number, z: (y: number) => number, size: number): void {
  const oval = (cx: number, cy: number, rx: number, ry: number) => {
    const p: V[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const py = Math.max(y, cy + Math.sin(a) * ry);
      p.push([cx - Math.cos(a) * rx, py, z(py)]);
    }
    s.poly(p);
  };
  s.bone(BONE.driver);
  s.ink(0x9a9a9a, ROLE.second);
  oval(x, y + 0.02, 0.26 * size, 0.24 * size);
  const step = z;
  z = (v) => step(v) - 0.001;
  s.ink(0xb0b0b0, ROLE.skin);
  oval(x, y + 0.36 * size, 0.082 * size, 0.115 * size);
  z = (v) => step(v) - 0.002;
  s.ink(0xb0b0b0, ROLE.hair);
  oval(x, y + 0.44 * size, 0.088 * size, 0.05 * size);
  s.bone(BONE.none);
}

/** Cab of a lorry with an upright front. */
function cab(s: Shape, f: number, deep: number, w: number, H: number, detail: Detail): void {
  s.ink(0xffffff, ROLE.paint);
  hull(s, 0, 0.55, H, f, f + deep, w, 0.2, 0.95, 0.03);
  s.soil(0.5, 1.2, 0.6);
  s.ink(TRIM).box(0, 0.55, f + 0.14, w * 1.98, 0.42, 0.34, 0.97);
  const slope = (y: number) => f + 0.03 * (y - 0.55) - 0.006;
  const low = H * 0.53, high = Math.min(H - 0.35, low + 0.92);
  s.ink(GLASS, ROLE.glass).quad([w * 0.88, low, slope(low)], [-w * 0.88, low, slope(low)], [-w * 0.84, high, slope(high)], [w * 0.84, high, slope(high)]);
  s.both((t) => {
    t.quad([w + 0.004, low, f + deep * 0.62], [w + 0.004, low, f + 0.26], [w * 0.958, high, f + 0.32], [w * 0.958, high, f + deep * 0.62]);
  });
  if (detail === 0) return;
  portrait(s, 0.62, low + 0.03, (y) => slope(y) - 0.004, 1.05);
  s.ink(0x1e2022);
  face(s, -w * 0.72, w * 0.72, 0.86, low - 0.24, slope(1), -1);
  s.ink(0x8b8f92, ROLE.chrome);
  for (let i = 0; i < 3; i++) face(s, -w * 0.68, w * 0.68, 0.95 + i * 0.16, 0.98 + i * 0.16, slope(1) - 0.004, -1);
  s.ink(0x101112).both((t) => {
    pane(t, w + 0.003, 0.95, low, f + 0.36, f + 0.374);
    pane(t, w + 0.003, 0.95, low, f + deep * 0.66, f + deep * 0.66 + 0.014);
  });
  mirrors(s, w, low + 0.35, f + 0.18, true);
}

function lorry(detail: Detail): Model {
  const k = KINDS.lorry;
  const s = new Shape();
  const L = k.length, w = k.width / 2, H = k.height, f = -L / 2, b = L / 2;
  cab(s, f, 1.95, w * 0.97, 2.75, detail);
  s.ink(0x2a2c2f).box(0, 0.72, f + 5, 0.9, 0.22, L - 2.6);
  // Box body: white sides with a band in the second colour.
  s.ink(0xe8e8e4);
  hull(s, 0, 0.98, H, f + 2.12, b, w, 0.05);
  s.soil(0.9, 1.7, 0.75);
  s.ink(0xffffff, ROLE.second).both((t) => pane(t, w + 0.006, 1.6, 2.35, f + 2.5, b - 0.4));
  if (detail > 0) {
    s.ink(0xe8e8e4).both((t) => {
      // A simple mark on the band: a fish, for a fish merchant that does not exist.
      const z = f + 5.1, y = 1.97;
      t.quad([w + 0.01, y, z + 0.55], [w + 0.01, y - 0.2, z], [w + 0.01, y, z - 0.55], [w + 0.01, y + 0.2, z]);
      t.quad([w + 0.01, y, z + 0.45], [w + 0.01, y - 0.17, z + 0.45], [w + 0.01, y - 0.17, z + 0.8], [w + 0.01, y + 0.17, z + 0.8]);
    });
    s.ink(0x55595c).box(0, 0.86, b - 0.02, w * 1.96, 0.16, 0.1);
    s.ink(0x9a9c9e);
    face(s, -0.01, 0.01, 1.05, H - 0.12, b + 0.004, 1);
    s.both((t) => {
      t.ink(0x9a9c9e);
      face(t, 0.35, 0.38, 1.05, H - 0.12, b + 0.006, 1);
      t.ink(0x303336);
      pane(t, w - 0.05, 0.5, 0.92, f + 3.1, f + 5.1);
    });
  }
  s.both((t, side) => {
    wheel(t, side, w - 0.02, f + k.overhang, 0.48, 0.3, detail, true, 0x7c8083);
    wheel(t, side, w - 0.02, f + k.overhang + k.wheelbase, 0.48, 0.5, detail, false, 0x7c8083);
  });
  ends(s, w, f - 0.03, b + 0.02, 0.66, 0.74, detail);
  if (detail > 0) {
    plate(s, 0.42, f - 0.035, -1, detail);
    plate(s, 0.66, b + 0.035, 1, detail);
  }
  return { solid: s, glass: null };
}

function tractor(detail: Detail): Model {
  const k = KINDS.artic;
  const s = new Shape();
  const L = k.length, w = k.width / 2, f = -L / 2;
  cab(s, f, 2.25, w, 3.55, detail);
  s.ink(0x2a2c2f).box(0, 0.82, f + 4, 0.9, 0.24, L - 2);
  s.ink(0x43474a).box(0, 1.05, f + 4.6, 1.1, 0.16, 1.1);
  if (detail > 0) s.ink(0x8b8f92, ROLE.chrome).both((t) => void t.bar([w - 0.42, 0.72, f + 2.6], [w - 0.42, 0.72, f + 3.6], 0.3, 0.3, 8));
  s.both((t, side) => {
    wheel(t, side, w - 0.02, f + k.overhang, 0.5, 0.3, detail, true, 0x7c8083);
    wheel(t, side, w - 0.02, f + k.overhang + k.wheelbase, 0.5, 0.56, detail, false, 0x7c8083);
  });
  ends(s, w, f - 0.03, L / 2, 0.66, 0.82, detail);
  if (detail > 0) plate(s, 0.42, f - 0.035, -1, detail);
  return { solid: s, glass: null };
}

/** Trailer; the origin is below its middle. */
function trailer(detail: Detail): Model {
  const t = KINDS.artic.trailer!;
  const s = new Shape();
  const w = 1.25, f = -t.length / 2, b = t.length / 2, H = 3.95;
  s.ink(0xffffff, ROLE.second);
  hull(s, 0, 1.16, H, f, b, w, 0.05);
  s.soil(1.1, 1.9, 0.78);
  s.ink(0xf0f0ec).both((q) => {
    // Wide white waves for a make-believe shipping line.
    for (let i = 0; i < 12; i++) {
      const z0 = f + 1.2 + i * 0.85, y0 = 2.1 + Math.sin(i * 0.9) * 0.28, y1 = 2.1 + Math.sin((i + 1) * 0.9) * 0.28;
      q.quad([w + 0.006, y1 - 0.2, z0 + 0.85], [w + 0.006, y0 - 0.2, z0], [w + 0.006, y0 + 0.2, z0], [w + 0.006, y1 + 0.2, z0 + 0.85]);
    }
  });
  s.ink(0x2f3235).box(0, 1.02, 0, 1.0, 0.26, t.length - 0.4);
  s.both((q, side) => {
    q.ink(0x3a3e41);
    pane(q, w - 0.05, 0.45, 1.0, f + 3.6, b - 4.4);
    q.box(w - 0.35, 0.62, f + 2.6, 0.12, 0.9, 0.12);
    for (const z of [-1.3, 0, 1.3]) wheel(q, side, w - 0.02, f + 0.3 + t.axle + z, 0.5, 0.42, detail, false, 0x7c8083);
    q.ink(RED, ROLE.tail).box(w - 0.2, 0.9, b - 0.02, 0.32, 0.14, 0.1);
    q.ink(AMBER, side > 0 ? ROLE.right : ROLE.left).box(w - 0.44, 0.9, b - 0.02, 0.14, 0.14, 0.1);
    q.ink(AMBER);
    if (detail > 0) for (let i = 0; i < 5; i++) pane(q, w + 0.004, 1.2, 1.26, f + 1 + i * 2.6, f + 1.12 + i * 2.6);
  });
  s.ink(0x9a9c9e);
  face(s, -0.012, 0.012, 1.2, H - 0.1, b + 0.004, 1);
  if (detail > 0) plate(s, 0.9, b + 0.02, 1, detail);
  return { solid: s, glass: null };
}

// ---------------------------------------------------------------- buses

function bus(detail: Detail, decks: 1 | 2): Model {
  const k = KINDS[decks === 2 ? 'doubledecker' : 'bus'];
  const s = new Shape();
  const L = k.length, w = k.width / 2, H = k.height, f = -L / 2, b = L / 2;
  s.ink(0xffffff, ROLE.paint);
  hull(s, 0, 0.3, H, f, b, w, 0.2, 0.985);
  s.soil(0.25, 1.0, 0.6);
  // Lower part in the second colour, with a wave towards the back.
  s.ink(0xffffff, ROLE.second).both((t) => {
    for (let i = 0; i < 10; i++) {
      const y = (u: number) => 0.62 + 0.42 * Math.max(0, u - 0.35) ** 1.5 * 1.9;
      const u0 = i / 10, u1 = (i + 1) / 10, len = L - 0.5;
      t.quad([w + 0.004, 0.36, f + 0.25 + u1 * len], [w + 0.004, 0.36, f + 0.25 + u0 * len], [w + 0.004, y(u0), f + 0.25 + u0 * len], [w + 0.004, y(u1), f + 0.25 + u1 * len]);
    }
  });
  const doorZ = f + 0.55;
  const windows = (y0: number, y1: number, from: number, to: number, seed: number) => {
    const n = Math.round((to - from) / 1.42);
    s.both((t, side) => {
      t.ink(0x10151a);
      pane(t, w + 0.004, y0 - 0.05, y1 + 0.05, from - 0.05, to + 0.05, 0.004);
      for (let i = 0; i < n; i++) {
        const z0 = from + ((to - from) * i) / n + 0.035, z1 = from + ((to - from) * (i + 1)) / n - 0.035;
        // The door is on the left side, at the front.
        if (side < 0 && y0 < 2 && z0 < f + 1.8) continue;
        t.ink(0xffe9c0, ROLE.cabin);
        pane(t, w + 0.008, y0, y1, z0, z1, 0.006);
        if (detail < 2) continue;
        // People on the seats, as shapes against the light.
        for (let j = 0; j < 2; j++) {
          const h = Math.abs(Math.sin((i * 7 + j * 3 + seed) * (side > 0 ? 12.9 : 78.2)) * 43758.5) % 1;
          if (h > 0.55) continue;
          const z = z0 + (0.28 + j * 0.44) * (z1 - z0), y = y0 + 0.2 + h * 0.12;
          t.ink(0x1b1d22);
          t.poly([[w + 0.0095, y0, z + 0.24], [w + 0.0095, y0, z - 0.24], [w + 0.0095, y0 + 0.12, z - 0.22], [w + 0.0095, y - 0.02, z - 0.08], [w + 0.0095, y - 0.02, z + 0.08], [w + 0.0095, y0 + 0.12, z + 0.22]]);
          const head: V[] = [];
          for (let q = 0; q < 7; q++) head.push([w + 0.01, y + 0.1 + Math.sin((q / 7) * 6.283) * 0.12, z - Math.cos((q / 7) * 6.283) * 0.095]);
          t.poly(head);
        }
      }
    });
  };
  const wide = f + 0.35;
  windows(1.32, 2.18, wide + 0.35, b - 1.3, 1);
  if (decks === 2) windows(2.86, 3.66, wide + 0.1, b - 0.55, 9);
  // Front: large windscreen, sign with the destination.
  const glassZ = f - 0.006;
  s.ink(0x10151a);
  face(s, -w * 0.86, w * 0.86, 1.05, 2.26, glassZ, -1);
  s.ink(GLASS, ROLE.glass);
  face(s, -w * 0.83, w * 0.83, 1.1, 2.24, glassZ - 0.004, -1);
  if (detail > 0) portrait(s, 0.72, 1.2, () => glassZ - 0.007, 1.05);
  s.ink(0x0b0c0d);
  face(s, -w * 0.72, w * 0.72, 2.3, 2.6, glassZ, -1);
  s.ink(0xff9d1f, ROLE.sign);
  for (const [x0, x1] of [[-0.72, -0.46], [-0.36, -0.08], [-0.02, 0.2], [0.26, 0.6], [0.66, 0.74]] as const) face(s, -x1, -x0, 2.38, 2.52, glassZ - 0.004, -1);
  if (decks === 2) {
    s.ink(0x10151a);
    face(s, -w * 0.86, w * 0.86, 2.82, 3.72, glassZ, -1);
    s.ink(0xffe9c0, ROLE.cabin);
    face(s, -w * 0.82, w * 0.82, 2.88, 3.66, glassZ - 0.004, -1);
  }
  s.ink(GLASS, ROLE.glass);
  face(s, -w * 0.7, w * 0.7, decks === 2 ? 2.9 : 1.6, decks === 2 ? 3.6 : 2.2, b + 0.006, 1);
  // Door on the left.
  s.ink(GLASS, ROLE.glass).quad([-w - 0.008, 0.42, doorZ], [-w - 0.008, 0.42, doorZ + 1.15], [-w - 0.004, 2.2, doorZ + 1.15], [-w - 0.004, 2.2, doorZ]);
  if (detail > 0) {
    s.ink(0x1b1c1f).quad([-w - 0.011, 0.42, doorZ + 0.55], [-w - 0.011, 0.42, doorZ + 0.61], [-w - 0.007, 2.2, doorZ + 0.61], [-w - 0.007, 2.2, doorZ + 0.55]);
    s.ink(0x24272a).box(0, 0.42, f + 0.02, w * 1.9, 0.24, 0.12);
    // Roof: hatch and air unit, as flat as the roof for the feet of a gull, and the grilles of the engine.
    s.ink(0xd9dadb).box(0, H - 0.01, f + 3, 1.1, 0.07, 1.4, 0.96).box(0, H - 0.01, b - 2.4, 0.8, 0.07, 0.8, 0.95);
    s.ink(0x1d1f21);
    face(s, -w * 0.75, w * 0.75, 0.62, 1.2, b + 0.004, 1);
    mirrors(s, w, 2.2, f - 0.02, true);
    plate(s, 0.42, f - 0.06, -1, detail);
    plate(s, 1.34, b + 0.012, 1, detail);
  }
  const r = 0.48;
  s.both((t, side) => {
    if (detail > 0) for (const z of [f + k.overhang, f + k.overhang + k.wheelbase]) {
      t.ink(DARK);
      const p: V[] = [[w + 0.006, 0.31, z + r + 0.07]];
      for (let i = 0; i <= 8; i++) p.push([w + 0.006, 0.48 + Math.sin((i / 8) * Math.PI) * (r + 0.07), z + Math.cos((i / 8) * Math.PI) * (r + 0.07)]);
      p.push([w + 0.006, 0.31, z - r - 0.07]);
      t.poly(p.reverse());
    }
    wheel(t, side, w + 0.014, f + k.overhang, r, 0.3, detail, true, 0x8b8f92);
    wheel(t, side, w + 0.014, f + k.overhang + k.wheelbase, r, 0.3, detail, false, 0x8b8f92);
  });
  ends(s, w, f, b, 0.72, 0.95, detail);
  return { solid: s, glass: null };
}

// ---------------------------------------------------------------- two wheels

function thinWheel(s: Shape, z: number, r: number, wide: number, steered: boolean, detail: Detail, spokes: boolean): void {
  s.bone(steered ? BONE.steered : BONE.wheel, r, z);
  const n = detail === 2 ? 16 : 9;
  s.ink(TYRE).tread(-wide, wide, r, z, r, n);
  for (const look of [1, -1] as const) {
    s.ink(TYRE).disc(wide * look, r, z, r, r * (spokes ? 0.9 : 0.74), n, look);
    if (!spokes) s.ink(0x55595c).disc(wide * 0.8 * look, r, z, r * 0.74, 0, n, look);
  }
  if (spokes && detail > 0) {
    s.ink(0x9a9ea2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      s.bar([0, r + Math.cos(a) * r * 0.9, z + Math.sin(a) * r * 0.9], [0, r - Math.cos(a) * r * 0.9, z - Math.sin(a) * r * 0.9], 0.004, 0.004, 3);
    }
  }
  s.bone(BONE.none);
}

interface Rider {
  seat: V;
  /** Middle between the hands, and half the distance. */
  bars: V;
  grip: number;
  /** Middle between the feet. */
  foot: V;
  shoulder: V;
  pedals: boolean;
  helmet: number;
  detail: Detail;
}

/** A person on two wheels. The legs follow the pedals. */
function rider(s: Shape, r: Rider): void {
  const n = r.detail === 2 ? 7 : 4;
  s.bone(BONE.driver);
  const hip = r.seat, sh = r.shoulder;
  s.ink(0xffffff, ROLE.second).bar([hip[0], hip[1] - 0.04, hip[2]], [sh[0], sh[1] - 0.03, sh[2]], 0.145, 0.175, n + 1).bar([sh[0], sh[1] - 0.03, sh[2]], [sh[0], sh[1] + 0.06, sh[2] - 0.02], 0.175, 0.06, n + 1);
  s.both((t) => {
    const elbow: V = [r.grip + 0.06, (sh[1] + r.bars[1]) / 2 - 0.08, (sh[2] + r.bars[2]) / 2 + 0.05];
    t.ink(0xffffff, ROLE.second).bar([0.165, sh[1] - 0.02, sh[2]], elbow, 0.062, 0.05, n);
    t.ink(0xffffff, ROLE.second).bar([elbow[0], elbow[1] + 0.01, elbow[2] + 0.02], [r.grip, r.bars[1] + 0.02, r.bars[2]], 0.05, 0.035, n);
    t.ink(0x2a2c30).ball(r.grip, r.bars[1] + 0.02, r.bars[2], 0.045, 0.04, 0.05, 6, 4);
  });
  s.ink(0xffffff, ROLE.skin).bar([0, sh[1] + 0.04, sh[2] - 0.01], [0, sh[1] + 0.14, sh[2] - 0.05], 0.052).ball(0, sh[1] + 0.21, sh[2] - 0.07, 0.084, 0.115, 0.1, 8, 5);
  s.ink(r.helmet, r.helmet === 0xffffff ? ROLE.paint : ROLE.plain).ball(0, sh[1] + 0.245, sh[2] - 0.062, 0.108, 0.115, 0.13, 8, 5, 0, r.helmet === 0xffffff ? 0.75 : 0.5);
  for (const [side, bone] of [[1, BONE.pedalR], [-1, BONE.pedalL]] as const) {
    const foot: V = [0.1 * side, r.foot[1], r.foot[2]];
    const h: V = [0.1 * side, hip[1], hip[2]];
    // The knee is where a leg of 0.86 m bends between hip and foot.
    const dy = h[1] - foot[1], dz = h[2] - foot[2], d = Math.hypot(dy, dz);
    const bend = Math.sqrt(Math.max(0.0025, 0.45 ** 2 - (d / 2) ** 2));
    const knee: V = [0.12 * side, (h[1] + foot[1]) / 2 + (dz / d) * bend, (h[2] + foot[2]) / 2 - (dy / d) * bend];
    const weigh = (k: number) => s.bone(r.pedals ? bone : BONE.driver, k);
    // The weight of a corner: 0 at the hip, 1 at the foot.
    const from = s.count;
    s.ink(0x2c3340).bar(h, knee, 0.085, 0.06, n).bar(knee, [foot[0], foot[1] + 0.05, foot[2]], 0.058, 0.042, n);
    s.ink(0x1a1a1c).box(foot[0], foot[1] + 0.015, foot[2] - 0.04, 0.09, 0.07, 0.25);
    for (let i = from; i < s.count; i++) {
      const y = s.position[i * 3 + 1]!, z = s.position[i * 3 + 2]!;
      const a = Math.hypot(y - h[1], z - h[2]), b = Math.hypot(y - foot[1], z - foot[2]);
      s.part[i * 4 + 1] = r.pedals ? bone : BONE.driver;
      s.part[i * 4 + 2] = Math.min(1, Math.max(0, a / (a + b)));
    }
    weigh(0);
  }
  s.bone(BONE.none);
}

function bicycle(detail: Detail, electric: boolean): Model {
  const s = new Shape();
  const L = KINDS.bicycle.length, f = -L / 2 + 0.34, b = f + KINDS.bicycle.wheelbase, r = 0.34;
  thinWheel(s, f, r, 0.018, true, detail, true);
  thinWheel(s, b, r, 0.018, false, detail, true);
  const crank: V = [0, 0.29, f + 0.62], seatTop: V = [0, 0.9, b - 0.24], head: V = [0, 0.86, f + 0.2];
  s.ink(electric ? 0xff5a4e : 0xffffff, electric ? ROLE.plain : ROLE.paint);
  const t = electric ? 0.032 : 0.018;
  s.bar(crank, head, t, t, 5).bar(crank, seatTop, t * 0.9, t * 0.9, 5).bar([0, 0.82, b - 0.26], head, t * 0.8, t * 0.8, 5).bar(crank, [0, r, b], 0.013, 0.013, 4).bar(seatTop, [0, r, b], 0.012, 0.012, 4).bar(head, [0, r, f], 0.018, 0.014, 5);
  s.ink(0x1b1c1f).box(0, 0.94, b - 0.24, 0.14, 0.05, 0.26, 0.8).bar([-0.27, 1.02, f + 0.24], [0.27, 1.02, f + 0.24], 0.013, 0.013, 4).bar(head, [0, 1.02, f + 0.22], 0.014, 0.014, 4);
  s.ink(LAMP, ROLE.head).box(0, 0.94, f + 0.13, 0.06, 0.06, 0.05).ink(RED, ROLE.tail).box(0, 0.76, b - 0.12, 0.05, 0.06, 0.03);
  if (electric) s.ink(0x1b1c1f).box(0, 0.8, f + 0.06, 0.34, 0.22, 0.26, 1.1);
  rider(s, { seat: [0, 0.98, b - 0.2], bars: [0, 1.02, f + 0.24], grip: 0.26, foot: [0, crank[1], crank[2]], shoulder: [0, 1.42, b - 0.42], pedals: true, helmet: 0x2e6fb0, detail });
  return { solid: s, glass: null };
}

function escooter(detail: Detail): Model {
  const s = new Shape();
  const L = KINDS.escooter.length, f = -L / 2 + 0.12, b = f + KINDS.escooter.wheelbase;
  // Coral red, like the hire scooters of the city, without a name on them.
  scooterBody(s, f, b, detail);
  rider(s, { seat: [0, 0.98, b - 0.3], bars: [0, 1.12, f + 0.14], grip: 0.22, foot: [0, 0.2, b - 0.4], shoulder: [0, 1.5, b - 0.36], pedals: false, helmet: 0x3a3d42, detail });
  return { solid: s, glass: null };
}

function scooterBody(s: Shape, f: number, b: number, detail: Detail): void {
  for (const [z, steered] of [[f, true], [b, false]] as const) thinWheel(s, z, 0.13, 0.03, steered, detail, false);
  s.ink(0xff5a4e).bar([0, 0.16, f + 0.02], [0, 1.1, f + 0.15], 0.028, 0.024, 6).box(0, 0.17, (f + b) / 2 + 0.02, 0.2, 0.07, b - f - 0.2, 0.96);
  s.ink(0x1b1c1f).box(0, 0.21, (f + b) / 2 + 0.02, 0.17, 0.02, b - f - 0.26).bar([-0.24, 1.12, f + 0.15], [0.24, 1.12, f + 0.15], 0.015, 0.015, 5);
  s.ink(LAMP, ROLE.head).box(0, 1.0, f + 0.09, 0.05, 0.06, 0.04).ink(RED, ROLE.tail).box(0, 0.26, b + 0.12, 0.08, 0.04, 0.02);
}

/** Hire scooter without a rider, for the parking bays. */
export function parkedScooter(detail: Detail): Shape {
  const s = new Shape();
  scooterBody(s, -0.45, 0.45, detail);
  s.ink(0x1b1c1f).bar([0.05, 0.17, 0.02], [0.2, 0.0, 0.06], 0.012, 0.012, 4);
  return s;
}

function motorcycle(detail: Detail): Model {
  const s = new Shape();
  const L = KINDS.motorcycle.length, f = -L / 2 + 0.32, b = f + KINDS.motorcycle.wheelbase, r = 0.31;
  thinWheel(s, f, r, 0.06, true, detail, false);
  thinWheel(s, b, r, 0.085, false, detail, false);
  s.ink(0x8b8f92, ROLE.chrome).both((t) => void t.bar([0.09, r, f], [0.08, 0.92, f + 0.28], 0.025, 0.025, 5));
  s.ink(0x2a2c2f).box(0, 0.46, f + 0.72, 0.34, 0.34, 0.46, 0.8).bar([0, 0.36, f + 0.9], [0, r, b], 0.05, 0.04, 5);
  s.ink(0xffffff, ROLE.paint).ball(0, 0.82, f + 0.62, 0.17, 0.16, 0.32, 10, 6).box(0, 0.86, f + 0.16, 0.36, 0.34, 0.2, 0.7);
  s.ink(0x18191b).box(0, 0.8, f + 1.14, 0.28, 0.1, 0.62, 0.86).bar([-0.36, 1.02, f + 0.34], [0.36, 1.02, f + 0.34], 0.018, 0.018, 5);
  s.ink(0xffffff, ROLE.paint).box(0, 0.86, b + 0.06, 0.2, 0.12, 0.34, 0.7);
  s.ink(0x8b8f92, ROLE.chrome).bar([0.17, 0.34, f + 0.8], [0.2, 0.46, b + 0.22], 0.05, 0.06, 7);
  s.ink(LAMP, ROLE.head).box(0, 0.84, f + 0.045, 0.2, 0.13, 0.05).ink(RED, ROLE.tail).box(0, 0.86, b + 0.24, 0.16, 0.07, 0.04);
  s.both((t, side) => void t.ink(AMBER, side > 0 ? ROLE.right : ROLE.left).box(0.2, 0.8, b + 0.2, 0.05, 0.05, 0.05).box(0.24, 0.92, f + 0.12, 0.05, 0.05, 0.05));
  if (detail > 0) plate(s, 0.68, b + 0.26, 1, 1);
  rider(s, { seat: [0, 0.9, f + 1.05], bars: [0, 1.02, f + 0.36], grip: 0.33, foot: [0, 0.36, f + 0.92], shoulder: [0, 1.36, f + 0.86], pedals: false, helmet: 0xffffff, detail });
  return { solid: s, glass: null };
}

// ---------------------------------------------------------------- all of them

export type ModelKind = VehicleKind | 'trailer';

export function vehicleModel(kind: ModelKind, detail: Detail): Model {
  switch (kind) {
    case 'van': return van(detail);
    case 'ambulance': return van(detail, true);
    case 'lorry': return lorry(detail);
    case 'artic': return tractor(detail);
    case 'trailer': return trailer(detail);
    case 'bus': return bus(detail, 1);
    case 'doubledecker': return bus(detail, 2);
    case 'motorcycle': return motorcycle(detail);
    case 'bicycle': return bicycle(detail, false);
    case 'ebike': return bicycle(detail, true);
    case 'escooter': return escooter(detail);
    default: return car(CARS.find((c) => c.kind === kind)!, detail);
  }
}

/** Places of the lamps for the glow in the dark: half distance, height, and z of front and back. */
export function lampPlaces(kind: ModelKind): { x: number; y: number; front: number; rearX: number; rearY: number; back: number } {
  if (kind === 'trailer') return { x: 0, y: 0, front: 0, rearX: 1.05, rearY: 0.9, back: KINDS.artic.trailer!.length / 2 };
  const k = KINDS[kind];
  const spec = CARS.find((c) => c.kind === kind);
  const f = -k.length / 2, b = k.length / 2;
  if (spec) return { x: (k.width / 2) * 0.68, y: spec.nose - 0.075, front: f, rearX: (k.width / 2) * 0.74, rearY: spec.tail - 0.1, back: b };
  if (kind === 'motorcycle') return { x: 0, y: 0.84, front: f, rearX: 0, rearY: 0.86, back: b };
  if (k.width < 1) return { x: 0, y: 0.95, front: f + 0.35, rearX: 0, rearY: kind === 'escooter' ? 0.26 : 0.76, back: b - 0.3 };
  const y = kind === 'bus' || kind === 'doubledecker' ? 0.72 : kind === 'van' || kind === 'ambulance' ? 0.8 : 0.66;
  return { x: k.width / 2 - 0.24, y, front: f, rearX: k.width / 2 - 0.11, rearY: y + 0.2, back: b };
}
