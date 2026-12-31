/**
 * Trains and barriers as shapes for the batch of living things. Units of three general kinds, without names or signs of
 * an operator. Frame of a car: middle of the car, rail head at y = 0, -z = forwards.
 */
import { BONE, ROLE, Shape } from '../life/draw/shape';

/** Doors near the ends and long windows, or double doors at the thirds; electric or diesel. */
export type Body = 'express' | 'suburban' | 'diesel';
export type End = 'middle' | 'front' | 'rear' | 'joined';

/** Real length of a car with its coupling, metres. */
export const CAR = { express: 23.6, suburban: 20.4, diesel: 23.1 } as const;
export const HALF_WIDTH = 1.38, ROOF = 3.74;

type V = readonly [number, number, number];

const RING: readonly (readonly [number, number])[] = [
  [1.3, 0.42], [1.38, 1.1], [1.38, 2.62], [1.22, 3.24], [0.82, 3.58], [0, ROOF], [-0.82, 3.58], [-1.22, 3.24], [-1.38, 2.62], [-1.38, 1.1], [-1.3, 0.42],
];
const ring = (z: number, w = 1, top = 1, lean = 0): V[] => RING.map(([x, y]) => [x * w, 0.42 + (y - 0.42) * top, z + lean * Math.max(0, y - 1.1)]);

/** Middle and width of the doors of a body type, metres from the middle of the car. */
const doors = (body: Body): readonly (readonly [number, number])[] =>
  body === 'express' ? [[-CAR.express * 0.345, 1.1], [CAR.express * 0.345, 1.1]] : body === 'suburban' ? [[-3.7, 1.5], [3.7, 1.5]] : [[-4.6, 1.5], [4.6, 1.5]];

/** A panel on both sides of the body, a little in front of the skin. */
const panel = (s: Shape, z0: number, z1: number, y0: number, y1: number, out = 0.012): Shape =>
  s.both((q) => q.quad([1.38 + out, y0, z1], [1.38 + out, y0, z0], [1.38 + out, y1, z0], [1.38 + out, y1, z1]));

function bogie(s: Shape, z: number, fine: boolean): void {
  s.ink(0x24211f).box(0, 0.55, z, 2.3, 0.42, 3.3);
  if (!fine) return;
  s.both((q) => {
    q.ink(0x1c1a18).box(1.12, 0.62, z, 0.2, 0.3, 3.5).ink(0x3a3530).box(1.2, 0.78, z, 0.16, 0.24, 0.8);
    for (const a of [-1.3, 1.3]) q.ink(0x4e463f).bone(BONE.wheel, 0.44, z + a).disc(1.02, 0.44, z + a, 0.44, 0, 12).ink(0x1a1816).box(1.03, 0.44, z + a, 0.02, 0.62, 0.1).bone(BONE.none);
  });
}

export function car(body: Body, end: End): Shape {
  const s = new Shape();
  const l = CAR[body], half = l / 2 - 0.32, cab = end !== 'middle';
  const nose = cab ? -half + 1.1 : -half;
  s.ink(0xffffff, ROLE.paint);
  if (cab) s.loft([ring(-half - 0.1, 0.9, 0.9, 0.2), ring(-half + 0.35, 0.97, 0.965, 0.13), ring(nose, 1, 1), ring(half)], [true, true], false);
  else s.loft([ring(-half), ring(half)], [true, true], false);
  s.ink(0x1c1a19).quad([-1.3, 0.42, half], [-1.3, 0.42, -half], [1.3, 0.42, -half], [1.3, 0.42, half]);

  // Sides: a darker lower band, doors in the second colour, windows between the doors.
  const open = doors(body);
  const z0 = nose + (cab ? 1.5 : 0.7), z1 = half - 0.7;
  s.ink(0xffffff, ROLE.second);
  panel(s, nose + 0.1, half - 0.02, 0.62, 1.08, 0.006);
  for (const [z, w] of open) panel(s, z - w / 2, z + w / 2, 1.08, 3.02);
  s.ink(0x26292c);
  for (const [z, w] of open) for (const e of [-1, 1]) panel(s, z + (e * w) / 2 - 0.03, z + (e * w) / 2 + 0.03, 1.08, 3.02, 0.016);
  if (body !== 'express') for (const [z] of open) panel(s, z - 0.02, z + 0.02, 1.08, 3.02, 0.016);
  const light = 0xffe9c4;
  s.ink(light, ROLE.cabin);
  for (const [z, w] of open) for (const e of w > 1.2 ? [-1, 1] : [0]) panel(s, z + (e * w) / 4 - 0.24, z + (e * w) / 4 + 0.24, 1.9, 2.75, 0.018);
  const edges = [z0, ...open.flatMap(([z, w]) => [z - w / 2 - 0.35, z + w / 2 + 0.35]), z1];
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i]!, b = edges[i + 1]!;
    const n = Math.max(1, Math.round((b - a) / (body === 'express' ? 2.05 : 1.75)));
    if (b - a < 0.7) continue;
    for (let k = 0; k < n; k++) panel(s, a + ((b - a) * k) / n + 0.09, a + ((b - a) * (k + 1)) / n - 0.09, 1.92, 2.78);
  }
  if (cab) panel(s, nose + 0.35, nose + 0.95, 1.95, 2.7);

  // Roof: air conditioning, and pipes for the exhaust of a diesel.
  s.ink(0x8e9294);
  for (const z of [-l * 0.2, l * 0.2]) s.box(0, ROOF + 0.02, z, 1.5, 0.22, 2.6, 0.9);
  if (body === 'diesel') s.ink(0x3a3836).box(0.5, ROOF - 0.02, half - 0.7, 0.3, 0.3, 0.3);
  s.ink(0x2b2927).box(0, 0.62, -1.6, 2.3, 0.55, 3.2).ink(0x35322f).box(0, 0.6, 2.2, 2.2, 0.5, 2.6);
  for (const z of [-l * 0.345, l * 0.345]) bogie(s, z, true);
  // Rubber gangway and coupling.
  s.ink(0x17181a).box(0, 2.0, half + 0.12, 1.25, 2.15, 0.36);
  if (!cab) s.box(0, 2.0, -half - 0.12, 1.25, 2.15, 0.36);
  else {
    front(s, -half - 0.1, body, end);
    s.ink(0x1d1c1b).box(0, 0.78, -half - 0.12, 0.34, 0.3, 0.6);
  }
  return s.soil(0.2, 1.5, 0.62);
}

/** Yellow end with two windscreens, a gangway door (not on the diesel) and the lamps. */
function front(s: Shape, z: number, body: Body, end: End): void {
  // The end leans back by 0.2 m for each metre above y = 1.1.
  const at = (x: number, y: number, out: number): V => [x, y, z + 0.2 * Math.max(0, (y - 0.42) / 0.9 + 0.42 - 1.1) - out];
  const face = (x0: number, x1: number, y0: number, y1: number, out: number) => s.quad(at(x1, y0, out), at(x0, y0, out), at(x0, y1, out), at(x1, y1, out));
  s.ink(0xe3b21c);
  face(-1.14, 1.14, 0.62, 1.86, 0.02);
  s.ink(0x15181b, ROLE.chrome);
  if (body === 'diesel') face(-1.06, 1.06, 1.94, 2.78, 0.02);
  else for (const x of [-1, 1]) face(x > 0 ? 0.42 : -1.06, x > 0 ? 1.06 : -0.42, 1.94, 2.8, 0.02);
  if (body !== 'diesel') {
    s.ink(0x1a1b1d);
    face(-0.4, 0.4, 0.95, 2.98, 0.1);
    s.ink(0xd9a91b);
    face(-0.33, 0.33, 1.1, 2.1, 0.115);
  }
  s.ink(0xffb347, ROLE.sign);
  face(-0.36, 0.36, 2.86, 3.02, body === 'diesel' ? 0.03 : 0.115);
  for (const x of [-0.88, 0.88]) {
    s.ink(0x222426);
    face(x - 0.24, x + 0.24, 1.2, 1.5, 0.03);
    if (end === 'front') s.ink(0xffffff, ROLE.head);
    else if (end === 'rear') s.ink(0xb01810, ROLE.tail);
    else s.ink(0x55595c);
    face(x - 0.13, x + 0.13, 1.26, 1.45, 0.045);
  }
}

/** Far away: a box with lit windows and the lamps. One metre long; the batch stretches it. */
export function farCar(end: End): Shape {
  const s = new Shape();
  s.ink(0xffffff, ROLE.paint).loft([[...ring(-0.49)], [...ring(0.49)]].map((r) => r.filter((_, i) => i !== 1 && i !== 9)), [true, true], false);
  s.ink(0xffffff, ROLE.second);
  panel(s, -0.49, 0.49, 0.42, 1.05, 0.03);
  s.ink(0xffe9c4, ROLE.cabin);
  for (const [a, b] of [[-0.45, -0.24], [-0.17, 0.17], [0.24, 0.45]] as const) panel(s, a, b, 1.92, 2.78, 0.03);
  s.ink(0x23211f).box(0, 0.4, 0, 2.2, 0.6, 0.8);
  if (end !== 'middle') {
    s.ink(0xe3b21c).quad([1.1, 0.6, -0.5], [-1.1, 0.6, -0.5], [-1.1, 1.85, -0.5], [1.1, 1.85, -0.5]);
    s.ink(0x15181b, ROLE.chrome).quad([1.06, 1.94, -0.5], [-1.06, 1.94, -0.5], [-1.06, 2.8, -0.5], [1.06, 2.8, -0.5]);
    s.ink(end === 'front' ? 0xffffff : 0xb01810, end === 'front' ? ROLE.head : ROLE.tail);
    for (const x of [-0.88, 0.88]) s.quad([x + 0.16, 1.2, -0.505], [x - 0.16, 1.2, -0.505], [x - 0.16, 1.5, -0.505], [x + 0.16, 1.5, -0.505]);
  }
  return s;
}

/** Open doors on the right side: the lit inside, the two leaves beside it, and the lamp above. */
export function openDoors(body: Body): Shape {
  const s = new Shape();
  const face = (z0: number, z1: number, y0: number, y1: number, out: number) => s.quad([1.38 + out, y0, z1], [1.38 + out, y0, z0], [1.38 + out, y1, z0], [1.38 + out, y1, z1]);
  for (const [z, w] of doors(body)) {
    s.ink(0xb9a98a, ROLE.sign);
    face(z - w / 2, z + w / 2, 1.1, 2.98, 0.02);
    s.ink(0x8f8877, ROLE.sign);
    face(z - 0.05, z + 0.05, 1.1, 2.98, 0.024);
    s.ink(0xffffff, ROLE.second);
    const leaf = w > 1.2 ? w / 2 : w;
    for (const e of w > 1.2 ? [-1, 1] : [1]) {
      const a = z + (e * w) / 2, b = a + e * leaf;
      face(Math.min(a, b), Math.max(a, b), 1.08, 3.02, 0.06);
      s.ink(0x1b2024, ROLE.chrome);
      face((a + b) / 2 - 0.24, (a + b) / 2 + 0.24, 1.9, 2.75, 0.065);
      s.ink(0xffffff, ROLE.second);
    }
    s.ink(0xffa23a, ROLE.sign);
    face(z - 0.09, z + 0.09, 3.08, 3.16, 0.04);
  }
  return s;
}

/** Arm of a level crossing: red and white, one metre long along +x; the batch stretches it. Turns about its left end. */
export function barrierArm(): Shape {
  const s = new Shape();
  for (let i = 0; i < 8; i++) s.ink(i % 2 ? 0xf2f2ee : 0xc8281e, i % 2 ? ROLE.plain : ROLE.plain).box((i + 0.5) / 8, 0, 0, 1 / 8, 0.13, 0.06);
  // Skirt that hangs below a full barrier.
  s.ink(0xb9bdbb);
  for (let i = 0; i < 12; i++) s.box((i + 0.5) / 12, -0.42, 0, 0.004, 0.75, 0.02);
  return s;
}

/** Post with the lamps of the crossing. The shapes "left" and "right" are off; the drawing adds the red light as points. */
export function barrierPost(): Shape {
  const s = new Shape();
  s.ink(0xd8dad8).box(0, 0.6, 0, 0.5, 1.2, 0.6).ink(0x9aa09f).bar([0.55, 0, 0], [0.55, 2.7, 0], 0.06, 0.06, 6);
  s.ink(0x111213).box(0.55, 2.35, -0.08, 1.05, 0.5, 0.08).box(0.55, 1.95, -0.08, 0.3, 0.3, 0.08);
  s.ink(0xf4f4f0).box(0.55, 2.35, -0.06, 1.15, 0.6, 0.04);
  s.ink(0xc8281e).box(0.55, 2.95, 0, 1.0, 0.1, 0.03, 1);
  s.ink(0x4a1210);
  for (const x of [0.25, 0.85]) s.quad([x + 0.13, 2.24, -0.125], [x - 0.13, 2.24, -0.125], [x - 0.13, 2.5, -0.125], [x + 0.13, 2.5, -0.125]);
  return s;
}
