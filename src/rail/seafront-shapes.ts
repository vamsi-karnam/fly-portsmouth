/**
 * The small train of the seafront railway as shapes for the batch of living things: a diesel engine with a bonnet, and carriages with a
 * roof and open sides. Its form follows photographs of trains of this gauge. It has no name, no number and no real colours.
 * Frame of a car: middle of the car, rail head at y = 0, -z = to the east, where the engine is.
 */
import { BONE, ROLE, Shape } from '../life/draw/shape';
import { HALF_GAUGE } from './seafront-line';

/** Length with the coupling, metres. Three carriages and the engine fit into the shed of the map, which is 18 m long. */
export const CAR = { engine: 3.1, carriage: 4.8 } as const;
export const CARS = ['engine', 'carriage', 'carriage', 'carriage'] as const;
export const TRAIN = CARS.reduce((n, k) => n + CAR[k], 0);
export const HALF_WIDTH = 0.72, ROOF = 2.2;
/** Floor of a carriage, and the top of its seats above the floor. */
export const FLOOR = 0.5, SEAT = 0.4;
/** Two benches look at each other in each of the three parts of a carriage: z of a bench, and the way that its people look (1 = to the east). */
export const BENCHES: readonly (readonly [z: number, look: 1 | -1])[] = [-1.5, 0, 1.5].flatMap((m) => [[m + 0.5, 1], [m - 0.5, -1]] as const);
/** Place of the driver in the engine. */
export const DRIVER = { z: 0.95, floor: 0.34, seat: 0.5 } as const;

const WHITE = 0xffffff, IRON = 0x25262a, TIMBER = 0x8a6b4a;

function axle(s: Shape, z: number, r: number, near: boolean): void {
  s.bone(BONE.wheel, r, z).ink(IRON).both((q) => {
    const x = HALF_GAUGE + 0.04;
    q.tread(x - 0.08, x, r, z, r, near ? 10 : 6).disc(x, r, z, r, 0, near ? 10 : 6);
    if (near) q.ink(0x5a5552).box(x + 0.005, r, z, 0.012, r * 1.5, 0.05).ink(IRON);
  }).bone(BONE.none);
}

/** Arched roof from side to side. */
function roof(s: Shape, half: number, z0: number, z1: number, edge: number): void {
  const ring = (z: number) => ([[half, edge - 0.05], [half, edge], [half * 0.55, ROOF - 0.03], [0, ROOF], [-half * 0.55, ROOF - 0.03], [-half, edge], [-half, edge - 0.05]] as const).map(([x, y]) => [x, y, z] as const);
  s.loft([ring(z0), ring(z1)], [true, true]);
}

export function engine(near: boolean): Shape {
  const s = new Shape(), front = -1.5, back = 1.5;
  s.ink(IRON).box(0, 0.36, 0, 1.16, 0.24, 2.86).box(0, 0.25, -0.1, 0.5, 0.2, 1.5);
  for (const z of [-0.72, 0.72]) axle(s, z, 0.23, near);
  // Bonnet with its grille, and the cab behind it.
  s.ink(WHITE, ROLE.paint).box(0, 0.86, -0.68, 0.92, 0.76, 1.5, 0.94);
  s.box(0, 0.86, 0.2, 1.3, 0.78, 0.08).box(0, 0.86, 1.4, 1.3, 0.78, 0.08).both((q) => void q.box(0.63, 0.76, 1.08, 0.05, 0.58, 0.6));
  s.ink(0x9aa3a6).box(0, 0.47, 0.8, 1.22, 0.04, 1.24);
  s.ink(IRON).both((q) => q.bar([0.61, 1.2, 0.2], [0.61, 2.08, 0.2], 0.03).bar([0.61, 1.2, 1.4], [0.61, 2.08, 1.4], 0.03));
  s.ink(WHITE, ROLE.second);
  roof(s, 0.72, 0.08, back, 2.07);
  // Buffer beams in yellow and black.
  for (const z of [front + 0.05, back - 0.05]) {
    s.ink(0xe3b62f).box(0, 0.42, z, 1.2, 0.3, 0.08);
    if (near) s.ink(IRON).both((q) => void q.box(0.16, 0.42, z, 0.11, 0.302, 0.084).box(0.48, 0.42, z, 0.11, 0.302, 0.084));
    s.ink(IRON).box(0, 0.4, z + Math.sign(z) * 0.05, 0.3, 0.14, 0.1);
  }
  if (!near) return s;
  s.ink(0x1b1d1f).box(0, 0.88, -1.44, 0.62, 0.5, 0.03).both((q) => {
    for (let i = 0; i < 4; i++) q.box(0.462, 0.98, -1.1 + i * 0.22, 0.02, 0.26, 0.12);
  });
  s.ink(0xc9c4b2, ROLE.head).ball(0, 1.27, -1.36, 0.09, 0.09, 0.06, 8, 4).ink(IRON).bar([0, 1.18, -1.33], [0, 1.27, -1.33], 0.03);
  // Exhaust, a brass bell, the windscreen, and the desk and the seat of the driver.
  s.ink(0x3a3633).bar([0.3, 1.2, -0.35], [0.3, 1.72, -0.35], 0.045, 0.04, 6);
  s.ink(0xc79a3a, ROLE.chrome).ball(-0.28, 1.33, -0.3, 0.075, 0.08, 0.075, 8, 4, 0, 0.6).ink(IRON).bar([-0.28, 1.2, -0.3], [-0.28, 1.28, -0.3], 0.02);
  s.ink(0x2d3236).box(0, 1.12, 0.33, 0.8, 0.2, 0.18).ink(TIMBER).box(0, DRIVER.floor + DRIVER.seat - 0.04, DRIVER.z + 0.06, 1, 0.08, 0.36);
  s.ink(0x9fb4bb, ROLE.glass).box(0, 1.62, 0.2, 1.14, 0.72, 0.015);
  return s;
}

export function carriage(near: boolean): Shape {
  const s = new Shape(), end = CAR.carriage / 2 - 0.06;
  s.ink(IRON).box(0, FLOOR - 0.09, 0, 1.2, 0.14, end * 2);
  for (const z of [-1.55, 1.55]) {
    if (near) s.ink(0x2b2a29).box(0, 0.24, z, 0.5, 0.14, 1).both((q) => void q.box(0.46, 0.22, z, 0.06, 0.16, 0.95));
    for (const d of [-0.3, 0.3]) axle(s, z + d, 0.18, near);
  }
  s.ink(TIMBER).box(0, FLOOR - 0.01, 0, 1.36, 0.03, end * 2);
  // Low side walls with a light band, and end walls with a window.
  s.ink(WHITE, ROLE.paint).both((q) => void q.box(0.69, 0.82, 0, 0.05, 0.68, end * 2)).box(0, 1.28, -end, 1.42, 1.6, 0.05).box(0, 1.28, end, 1.42, 1.6, 0.05);
  s.ink(WHITE, ROLE.second).both((q) => void q.box(0.695, 1.1, 0, 0.055, 0.14, end * 2 + 0.01));
  roof(s, 0.77, -end - 0.05, end + 0.05, 2.08);
  // Posts at the doors and between them.
  s.ink(WHITE, ROLE.paint).both((q) => {
    for (const z of near ? [-end + 0.03, -1.8, -1.2, -0.75, -0.3, 0.3, 0.75, 1.2, 1.8, end - 0.03] : [-end + 0.03, -0.75, 0.75, end - 0.03]) q.box(0.69, 1.6, z, 0.045, 0.94, 0.06);
  });
  s.ink(TIMBER);
  for (const [z, look] of BENCHES) {
    s.box(0, FLOOR + SEAT - 0.03, z, 1.26, 0.05, 0.36);
    if (near) s.box(0, FLOOR + 0.62, z + look * 0.19, 1.26, 0.5, 0.04);
  }
  if (!near) return s;
  s.ink(0x24303a).both((q) => {
    for (const z of [-end - 0.027, end + 0.027]) q.box(0.34, 1.6, z, 0.42, 0.52, 0.006);
  });
  // Lines and handles of the three doors on each side, and the long step below them.
  s.ink(0x1d2a31).both((q) => {
    for (const m of [-1.5, 0, 1.5]) q.box(0.7165, 0.8, m - 0.3, 0.005, 0.6, 0.02).box(0.7165, 0.8, m + 0.3, 0.005, 0.6, 0.02);
  }).ink(0xc79a3a, ROLE.chrome).both((q) => {
    for (const m of [-1.5, 0, 1.5]) q.box(0.73, 0.98, m + 0.22, 0.03, 0.025, 0.1);
  });
  s.ink(0x4a4038).both((q) => void q.box(0.72, 0.3, 0, 0.16, 0.035, 3.9));
  s.ink(IRON).box(0, 0.42, -end - 0.05, 0.24, 0.12, 0.1).box(0, 0.42, end + 0.05, 0.24, 0.12, 0.1);
  return s;
}
