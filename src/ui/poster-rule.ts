/**
 * The challenge "Find yourself": where the posters of Pompey Billy hang, and when the gull has found one. It has no clock
 * and is always open. The places are chosen by hand and are not real posters. No screen code here.
 */
import { MEDALS, type Medal } from './store';

export interface Poster {
  id: string;
  /** Middle of the poster on the ground plan, metres in the game frame. For a wall this is a point on the wall itself. */
  x: number;
  z: number;
  /** Where the poster faces, radians, 0 = north, clockwise. */
  yaw: number;
  /** A board stands free on two posts and has a poster on both sides. */
  kind: 'wall' | 'board';
  /** Lower edge above the ground, metres. */
  foot: number;
  /** For the card: "Found ...". */
  place: string;
}

/** Size of one poster, metres. A gull reads while it flies, so they are larger than a poster for people. */
export const WIDTH = 2.4;
export const HEIGHT = 3.394;

export const POSTERS: readonly Poster[] = [
  { id: 'gunwharf', x: 12, z: 128, yaw: -0.9, kind: 'board', foot: 0.9, place: 'By the water at Gunwharf Quays' },
  { id: 'dockyard', x: -69.3, z: -427.5, yaw: -2.1588, kind: 'wall', foot: 1.2, place: 'On a brick gable in the Dockyard' },
  { id: 'old-portsmouth', x: 71.53, z: 617.44, yaw: -1.3156, kind: 'wall', foot: 1.2, place: 'On a quiet corner of Old Portsmouth' },
  { id: 'guildhall-square', x: 1074, z: -141, yaw: 0.515, kind: 'board', foot: 0.9, place: 'In Guildhall Square, not far from Mr Dickens' },
  { id: 'commercial-road', x: 1219.65, z: -483.75, yaw: -1.8853, kind: 'wall', foot: 1.2, place: 'Between the shops on Commercial Road' },
  { id: 'albert-road', x: 1819.9, z: 959.85, yaw: -2.2291, kind: 'wall', foot: 0.15, place: 'Behind the Kings Theatre, off Albert Road' },
  { id: 'palmerston-road', x: 1349.65, z: 1231.2, yaw: -2.0757, kind: 'wall', foot: 1.2, place: 'By the zebra crossing near Palmerston Road' },
  { id: 'clarence-pier', x: 571, z: 1092, yaw: -2.138, kind: 'board', foot: 0.9, place: 'On the grass by Clarence Pier' },
  { id: 'canoe-lake', x: 2410, z: 1745, yaw: 0.727, kind: 'board', foot: 0.9, place: 'Beside Canoe Lake, in front of the swans' },
  { id: 'fratton', x: 2961.49, z: -49.6, yaw: -3.0419, kind: 'wall', foot: 1.4, place: 'A goal kick away from Fratton Park' },
  { id: 'cosham', x: 2702.52, z: -5336.14, yaw: -3.0315, kind: 'wall', foot: 1.3, place: 'On a white gable in Cosham' },
  { id: 'port-solent', x: 545.05, z: -5027.75, yaw: -0.3139, kind: 'wall', foot: 1, place: 'Near the yachts of Port Solent' },
];

export const HUNT = {
  id: 'find-yourself',
  name: 'Find yourself',
  text: 'Somebody has put up posters of you all over the city. Fly up to each one and look yourself in the eye.',
  /** Posters for bronze, silver and gold. */
  need: [3, 6, 12] as const,
};

/** The medal for a number of posters. */
export const huntMedal = (count: number): Medal | null => MEDALS[HUNT.need.filter((n) => count >= n).length - 1] ?? null;

/** What is missing for the next medal, or null with gold. */
export function nextMedal(count: number): { medal: Medal; more: number } | null {
  const i = HUNT.need.findIndex((n) => count < n);
  return i < 0 ? null : { medal: MEDALS[i]!, more: HUNT.need[i]! - count };
}

/** Only posters that exist count. A save from another version, or one edited by hand, can hold other words. */
export const foundPosters = (ids: readonly string[]): Poster[] => POSTERS.filter((p) => ids.includes(p.id));

export function nearestPoster(x: number, z: number, ids: readonly string[]): Poster | null {
  let best: Poster | null = null;
  let least = Infinity;
  for (const p of POSTERS) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d >= least || ids.includes(p.id)) continue;
    best = p;
    least = d;
  }
  return best;
}

/** A place in the air in front of a poster. */
export const before = (p: Poster, metres: number): { x: number; z: number } => ({ x: p.x + Math.sin(p.yaw) * metres, z: p.z - Math.cos(p.yaw) * metres });

/** The gull must be this near, metres. From here the name on the poster can be read. */
export const NEAR = 25;
/** Seconds of looking. A gull at full speed passes in about one. */
export const LOOK = 0.3;
/** Share of the half screen that counts as "in the picture". */
const FRAME = 0.92;

/** Can somebody at this place read the poster? Not from behind a wall, and not from along the wall. `up` = height above its middle. */
export function readable(p: Poster, x: number, z: number, up: number): boolean {
  const dx = x - p.x;
  const dz = z - p.z;
  const d = Math.hypot(dx, dz, up);
  if (d > NEAR) return false;
  const front = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
  return (p.kind === 'board' ? Math.abs(front) : front) > d * 0.25;
}

export const inPicture = (sx: number, sy: number, ahead: boolean): boolean => ahead && Math.abs(sx) < FRAME && Math.abs(sy) < FRAME;

type Point = readonly [x: number, y: number, z: number];

/** Nothing stands between the camera and the poster. The last metre belongs to the poster and its wall. */
export function openView(from: Point, to: Point, surface: (x: number, z: number) => number): boolean {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  for (let d = 1; d < length - 1; d++) {
    const s = d / length;
    if (surface(from[0] + (to[0] - from[0]) * s, from[2] + (to[2] - from[2]) * s) > from[1] + (to[1] - from[1]) * s) return false;
  }
  return true;
}
