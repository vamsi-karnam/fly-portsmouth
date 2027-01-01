/** West end of Hayling Island: the gun battery on Sinah Common, the Mulberry caisson and the trail board at the ferry. */
import { BRICK, Kit, type Model, type P2, type P3, mix } from '../kit';
import { BOARDS, place } from '../hayling-places';
import { brokenWall, CONCRETE, SHINGLE, trailBoard, TURF, WEED } from '../hayling-parts';
import { DARK, shift } from '../parts';
import { wallLine } from '../town-parts';

// ---------------------------------------------------------------- Sinah Common battery
/**
 * Two of the four gun rings stand. Centres, openings and heights: LiDAR surface model of the Environment Agency; outlines
 * OpenStreetMap ways 506178940 and 506178943, shelters 506178941 and 506178942, control building 506178944 with its walls 506178945 to 506178947.
 * Shingle concrete and earth bank after the trail leaflet: https://www.discoverhayling.co.uk/heritage-trail
 */
const SINAH = { x: 6926, z: 590 };
const SINAH_LABEL = 'Sinah Common battery';

interface Ring {
  x: number; z: number; floor: number; top: number;
  /** The wall runs from one angle to the other, anticlockwise from north. The gap is the way in. */
  from: number; to: number;
  /** Bank of earth outside: its two ends, its foot radius and the ground there. */
  bank: readonly [from: number, to: number, foot: (angle: number) => number, ground: number];
}

const polar = (r: Ring, angle: number, radius: number): P2 => {
  const a = (-angle * Math.PI) / 180;
  return [r.x - SINAH.x + Math.sin(a) * radius, r.z - SINAH.z - Math.cos(a) * radius];
};

function gunRing(b: Kit, r: Ring): void {
  const radius = 6.45, sides = 6;
  const corners = Array.from({ length: sides + 1 }, (_, i) => polar(r, mix(r.from, r.to, i / sides), radius));
  b.paint(0x9d9789).cap(corners, r.floor);
  b.wall(corners[sides]!, corners[0]!, r.floor - 0.8, r.floor).wall(corners[0]!, corners[sides]!, r.floor - 0.8, r.floor);
  b.block(Kit.ring(r.x - SINAH.x, r.z - SINAH.z, radius, 8), r.floor - 1, r.floor, SINAH_LABEL);
  b.paint(SHINGLE);
  wallLine(b, corners, r.floor - 0.7, r.top, 0.45, SINAH_LABEL);
  // Coping, lighter than the wall.
  b.paint(CONCRETE);
  wallLine(b, corners, r.top, r.top + 0.09, 0.56, null);
  // The bank lies against the outside and gets thin at both ends.
  const [from, to, foot, ground] = r.bank;
  const steps = b.hi ? 18 : 8, inner = radius + 0.1;
  const thin = (i: number): number => Math.min(1, Math.sin((i / steps) * Math.PI) * 1.9);
  const sections = Array.from({ length: steps + 1 }, (_, i): P3[] => {
    const a = mix(from, to, i / steps), k = thin(i), high = mix(ground + 0.1, r.top - 0.08, k);
    const at = (radiusAt: number, y: number): P3 => {
      const [x, z] = polar(r, a, radiusAt);
      return [x, y, z];
    };
    return [at(inner - 0.25, high), at(inner + 0.75 * k, high), at(mix(inner + 0.3, foot(a), 0.45 * k), mix(ground, high, 0.62)), at(mix(inner + 0.4, foot(a), 0.2 + 0.8 * k), ground - 0.35)];
  });
  b.paint(TURF).loft(sections, { closed: false, smooth: true });
  for (let i = 0; i < 6; i++) {
    const [p, q, k] = [mix(from, to, i / 6), mix(from, to, (i + 1) / 6), thin(((i + 0.5) / 6) * steps)];
    const far = mix(inner, foot((p + q) / 2), 0.45 * k);
    b.block([polar(r, p, inner), polar(r, q, inner), polar(r, q, inner + 0.9 * k), polar(r, p, inner + 0.9 * k)], ground - 1, mix(ground, r.top - 0.08, k), SINAH_LABEL);
    b.block([polar(r, p, inner), polar(r, q, inner), polar(r, q, far), polar(r, p, far)], ground - 1, mix(ground, r.top - 0.08, k * 0.6), SINAH_LABEL);
  }
}

/** Flat-roofed concrete shelter beside the way in. The door looks along yaw. */
function shelter(b: Kit, x: number, z: number, yaw: number, w: number, d: number, ground: number, top: number): void {
  b.at(x - SINAH.x, 0, z - SINAH.z, yaw, () => {
    b.solid(SINAH_LABEL).paint(SHINGLE).box(0, ground - 0.5, 0, w, top - ground + 0.28, d, null).paint(CONCRETE).box(0, top - 0.22, 0, w + 0.3, 0.22, d + 0.3).solid(null);
    b.paint(DARK).quad([0.5, ground, -d / 2 - 0.03], [-0.5, ground, -d / 2 - 0.03], [-0.5, top - 0.35, -d / 2 - 0.03], [0.5, top - 0.35, -d / 2 - 0.03]);
  });
}

/** Plain bench: two concrete feet and timber. */
function bench(b: Kit, x: number, y: number, z: number, yaw: number): void {
  if (!b.hi) return;
  b.at(x, y, z, yaw, () => {
    b.paint(0x8d8778);
    for (const s of [-0.7, 0.7]) b.box(s, -0.1, 0, 0.14, 0.52, 0.42);
    b.paint(0x7a5f43);
    for (const d of [-0.15, 0, 0.15]) b.box(0, 0.42, d, 1.8, 0.05, 0.12);
    for (const h of [0.66, 0.84]) b.box(0, h, 0.24, 1.8, 0.12, 0.04);
  });
}

/** Plaque for the six gunners of 219 Battery. Place on the wall: modelled. Form after a photograph: white plate in a dark red frame. */
function plaque(b: Kit, r: Ring, angle: number): void {
  const [x, z] = polar(r, angle, 5.62);
  b.at(x, r.floor + 0.42, z, 180 - angle, () => {
    b.paint(0x5e2c28).box(0, 0, 0.04, 0.98, 0.72, 0.06);
    b.paint(0xe9e8e2).quad([0.44, 0.05, -0.01], [-0.44, 0.05, -0.01], [-0.44, 0.67, -0.01], [0.44, 0.67, -0.01]);
    if (!b.hi) return;
    b.paint(0x4a4a4c);
    const line = (w: number, y: number, x0 = 0): void => void b.quad([x0 + w / 2, y, -0.014], [x0 - w / 2, y, -0.014], [x0 - w / 2, y + 0.022, -0.014], [x0 + w / 2, y + 0.022, -0.014]);
    line(0.34, 0.6);
    for (const [i, w] of [0.62, 0.74, 0.7, 0.5].entries()) line(w, 0.52 - i * 0.045);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) line(0.24, 0.24 - i * 0.045, s * 0.2);
    // A small wooden cross with a poppy, as visitors leave them.
    b.paint(0xb58f60).box(0.3, 0.72, 0.03, 0.05, 0.24, 0.02).box(0.3, 0.84, 0.03, 0.17, 0.045, 0.02);
    b.paint(0xb3202a).cyl(0.3, 0.845, 0.012, 0.035, 0.02, 7).paint(0xb3202a).ball(0, 0.75, 0.03, 0.045, 6);
  });
}

function battery(b: Kit): void {
  const north: Ring = { x: 6930.5, z: 573.5, floor: 3.36, top: 4.85, from: 167, to: 435, bank: [188, 425, (a) => (a < 235 ? 8.7 : 10), 3.25] };
  const south: Ring = { x: 6921, z: 606, floor: 3.95, top: 5.2, from: 97, to: 374, bank: [140, 345, (a) => (a > 300 ? 8.6 : 10.4), 3.75] };
  gunRing(b, north);
  gunRing(b, south);
  shelter(b, 6926.3, 579.6, 27, 4.6, 3.1, 3.2, 4.95);
  shelter(b, 6913.2, 604.6, 93, 4.3, 3.4, 3.6, 5.35);
  plaque(b, south, 212);
  bench(b, 6923 - SINAH.x, south.floor, 602.5 - SINAH.z, 200);
  bench(b, 6933 - SINAH.x, north.floor, 575.5 - SINAH.z, 300);
  // Control building of brick, and the walls that kept splinters away from its doors.
  const control = shift([[6952.8, 538.1], [6964.5, 541.6], [6962.9, 547.2], [6951.1, 543.7]], SINAH.x, SINAH.z);
  b.solid(SINAH_LABEL).paint(0x8c6353, BRICK, 0.5).prism(control, 2.9, 6.55, null).paint(CONCRETE).prism(control.map(([x, z]): P2 => [mix(x, 31.8, -0.05), mix(z, -47.4, -0.05)]), 6.55, 6.8).solid(null);
  b.paint(0x8c6353, BRICK, 0.5);
  const screen = (path: readonly P2[]): void => wallLine(b, shift(path, SINAH.x, SINAH.z), 2.9, 5.5, 0.4, SINAH_LABEL);
  screen([[6950, 543.4], [6951.5, 538.3], [6948.4, 537.3], [6949.2, 534.8]]);
  screen([[6964.1, 547.6], [6965.5, 542.5], [6968.6, 543.4], [6969.3, 541]]);
  screen([[6967, 540.5], [6951.5, 535.7]]);
  const board = place(BOARDS, 'sinah');
  trailBoard(b, board.x - SINAH.x, 4.04, board.z - SINAH.z, board.yaw);
}

// ---------------------------------------------------------------- Mulberry caisson
/**
 * A concrete caisson of the Mulberry Harbour that broke and stayed here in 1944. Centre, direction (347 degrees), width, cross
 * walls, cracks and heights: LiDAR surface model of the Environment Agency. Outline: OpenStreetMap way 398575158. Type A1 of
 * 60 by 18 m, broken into three: dive survey in the report Mulberry 70. Single broken edges and the lean of each piece are modelled.
 */
const CAISSON = { x: 5809, z: -397 };
const CAISSON_LABEL = 'Mulberry Harbour caisson';
/** Deeper than the deepest sea bed along the hull, so that no piece hangs in the water. */
const KEEL = -8;

type Slab = readonly [u0: number, v0: number, u1: number, v1: number, tops: readonly number[], thick?: number];
interface Piece { v0: number; v1: number; pitch: number; roll: number; slabs: readonly Slab[] }

const PIECES: readonly Piece[] = [
  {
    v0: -30, v1: -7.2, pitch: -0.8, roll: 1.2,
    slabs: [
      [-4, -7.2, -4, -30, [3.7, 3.4, 2.9, 2.7, 2.7, 2.2, 1.6, 1.3], 0.5],
      [8.5, -7.2, 8.5, -30, [4, 4.3, 4.3, 3.4, 2.7, 2.5, 2.2, 1.5], 0.5],
      [2.6, -7.2, 2.6, -25, [4.7, 4.2, 3.3, 3.1, 2.4, 2.2], 0.35],
      [-4, -30, 8.5, -30, [1.3, 1.4, 1.5, 1.5], 0.5],
      [-4, -25, 8.5, -25, [1.8, 2.3, 2.6, 2.2], 0.35],
      [-4, -20, 8.5, -20, [2.5, 3.2, 3.1, 2.9], 0.35],
      [-4, -14.4, 8.5, -14.4, [3, 4.1, 4.4, 4.6, 2.9, 3.6], 0.35],
      [-4, -7.2, 8.5, -7.2, [3.7, 4.2, 4.7, 4.5, 2.1, 4], 0.45],
    ],
  },
  {
    v0: -5, v1: 17.6, pitch: 0.6, roll: -1,
    slabs: [
      [-4, 17.6, -4, -5, [3.1, 3.4, 3.5, 3.3, 2.3, 2.8, 3.4, 3.6], 0.5],
      [8.5, 17.6, 8.5, -5, [3.5, 3.7, 3.6, 3.6, 4.2, 3.9, 3.3, 2.5], 0.5],
      [2.6, 17.6, 2.6, -5, [3.3, 4.1, 4, 4.5, 3, 3.7], 0.35],
      [-4, -5, 8.5, -5, [3.6, 3.2, 1.9, 2.7, 2.9, 2.5], 0.45],
      [-4, 0.4, 8.5, 0.4, [2.8, 4.7, 5.3, 4.9, 4.5, 3.4], 0.35],
      [-4, 6, 8.5, 6, [2.3, 3.8, 4.9, 4.4], 0.35],
      [-4, 11.8, 8.5, 11.8, [3.4, 5.2, 4.6, 4.3, 4.2, 3.6], 0.35],
      [-4, 17.6, 8.5, 17.6, [3.1, 4, 2.6, 3.9, 3.8, 3.5], 0.45],
    ],
  },
  {
    v0: 21.2, v1: 33, pitch: -1.6, roll: 1.8,
    slabs: [
      [-4, 33, -4, 21.2, [1.4, 1.9, 2.1, 2.7], 0.5],
      [8.5, 33, 8.5, 21.2, [1.5, 1.8, 2.4, 2.9], 0.5],
      [2.6, 33, 2.6, 21.2, [1.5, 2, 2, 2.8], 0.35],
      [-4, 21.2, 8.5, 21.2, [2.7, 3.1, 2.2, 2.9], 0.45],
      [-4, 27, 8.5, 27, [2, 2.5, 2.7, 2.2], 0.35],
      [-4, 33, 8.5, 33, [1.4, 1.5, 1.6, 1.5], 0.5],
    ],
  },
];

function caisson(b: Kit): void {
  b.at(0, 0, 0, -13, () => {
    // Silt and rubble fill the hull up to the middle of the tide, and lie against its east side.
    b.solid(CAISSON_LABEL).paint(0x464b40).box(2.25, KEEL, 1.5, 12.1, 0.08 - KEEL, 62).box(9.8, KEEL, 14.5, 3, -0.7 - KEEL, 19).solid(null);
    PIECES.forEach((piece, n) => {
      const middle = (piece.v0 + piece.v1) / 2, half = (piece.v1 - piece.v0) / 2 + 0.5;
      b.at(2.2, 0, middle, 0, () => {
        // The wide foot of the hull stays below the lowest tides.
        b.solid(CAISSON_LABEL).paint(WEED).prism([[-8.6, half], [8.8, half], [8.8, -half], [-8.6, -half]], KEEL, -2.4).solid(null);
        for (const [u0, v0, u1, v1, tops, thick = 0.35] of piece.slabs) brokenWall(b, [u0 - 2.2, v0 - middle], [u1 - 2.2, v1 - middle], -3, tops, thick, CAISSON_LABEL);
        if (!b.hi) return;
        // Rusty bars stick out where the concrete tore.
        b.paint(0x7c4a30);
        for (let i = 0; i < 9; i++) {
          const v = i % 2 ? piece.v0 : piece.v1, u = -5.6 + i * 1.45 + n * 0.3, s = i % 2 ? -1 : 1;
          b.bar([u, 1.1 + (i % 3) * 0.55, v - middle], [u + 0.15, 1.3 + (i % 4) * 0.5, v - middle + s * (0.6 + (i % 3) * 0.25)], 0.05);
        }
        // Slabs of the lost deck lie inside.
        b.paint(CONCRETE).at(-2.6, 0.6, -2.5, 12 + n * 30, () => b.box(0, 0, 0, 3.4, 0.3, 2.6), 24, 9).at(3, 0.2, 3, 70 - n * 25, () => b.box(0, 0, 0, 2.8, 0.3, 2.2), -18, 14);
      }, piece.pitch, piece.roll);
    });
  });
}

// ---------------------------------------------------------------- trail board at the ferry
const FERRY = place(BOARDS, 'ferry');

export const models: Model[] = [
  { id: 'sinah-battery', ...SINAH, size: 30, build: battery },
  { id: 'mulberry-caisson', ...CAISSON, size: 35, build: caisson },
  { id: 'trail-board-ferry', x: FERRY.x, z: FERRY.z, size: 3, build: (b) => trailBoard(b, 0, 3.53, 0, FERRY.yaw) },
];
