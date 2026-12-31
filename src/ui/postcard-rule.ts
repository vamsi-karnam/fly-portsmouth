/** When a landmark counts as seen: near enough, well inside the picture, nothing in the way, for a moment. No screen code here. */
export const LOOK_SECONDS = 1.5;
/** The player follows an arrow to the place, so a short look is enough: it is no chance find. */
export const WANTED_SECONDS = 0.75;
/** Share of the half screen that counts as "in the picture". */
export const FRAME = 0.88;

export interface Sight {
  id: string;
  /** Distance from the gull and the distance that counts as near, metres. */
  distance: number;
  radius: number;
  /** Place on the screen, -1 to 1. */
  sx: number;
  sy: number;
  /** False when the place is behind the camera. */
  ahead: boolean;
  /** Checked last, because it costs more. */
  clear: () => boolean;
  /** True when a good picture is possible from here. Costs the most, so it is checked only when the time is over. */
  picture: () => boolean;
}

/** Who came along the arrow and is this near has arrived, metres. A statue below the bill is out of the picture again in a moment. */
export const ARRIVED = 40;

export const inFrame = (s: Sight): boolean => s.ahead && s.distance <= s.radius && Math.abs(s.sx) < FRAME && Math.abs(s.sy) < FRAME;

export class Look {
  private readonly seconds = new Map<string, number>();

  /**
   * Call this a few times each second. Returns the landmark that was in view long enough, the one nearest to the middle first.
   * "arrived": the gull is at the place that it looked for, so it need not be in the picture.
   */
  step(dt: number, sights: readonly Sight[], needed = LOOK_SECONDS, arrived = false): string | null {
    const seen = new Set<string>();
    let best: string | null = null;
    let least = Infinity;
    for (const s of sights) {
      if (!(arrived || inFrame(s)) || !s.clear()) continue;
      seen.add(s.id);
      const time = (this.seconds.get(s.id) ?? 0) + dt;
      this.seconds.set(s.id, time);
      const middle = Math.hypot(s.sx, s.sy);
      if (time >= needed && middle < least && s.picture()) {
        best = s.id;
        least = middle;
      }
    }
    // A wing or a lamp post in the way for a moment does not start the count again.
    for (const [id, time] of this.seconds) {
      if (seen.has(id)) continue;
      if (time - dt <= 0) this.seconds.delete(id);
      else this.seconds.set(id, time - dt);
    }
    if (best) this.seconds.delete(best);
    return best;
  }
}

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** True when the cut shows the point near its middle and most of the wanted height. The card itself hides the left and right end. */
export const fits = (c: Crop, cx: number, cy: number, size: number): boolean =>
  c.h > size * 0.75 && Math.abs(cx - c.x - c.w / 2) < c.w * 0.14 && Math.abs(cy - c.y - c.h / 2) < c.h * 0.2;

/** Part of a picture (width x height) around a point, with sides of 3 to 2, moved so that it stays inside. */
export function cropAround(width: number, height: number, cx: number, cy: number, size: number): Crop {
  const h = Math.min(size, height, (width * 2) / 3);
  const w = h * 1.5;
  return { x: Math.min(width - w, Math.max(0, cx - w / 2)), y: Math.min(height - h, Math.max(0, cy - h / 2)), w, h };
}

/** Seconds that a new card stays: at least 8, and long enough to read the longest fact without haste. */
export const staySeconds = (text: string): number => Math.max(8, text.length / 15);

type Point = readonly [x: number, y: number, z: number];
/** The highest roof or ground at a place. */
type Surface = (x: number, z: number) => number;

/** Walks from the camera to a point and looks for roofs and ground above the line. The landmark itself is not in its own way. */
export function lineFree(from: Point, to: Point, surface: Surface): boolean {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]) || 1;
  const end = (length - Math.min(length * 0.4, 45)) / length;
  const steps = Math.min(48, Math.max(4, Math.ceil((end * length) / 7)));
  for (let i = 1; i <= steps; i++) {
    const s = (i / steps) * end;
    if (surface(from[0] + (to[0] - from[0]) * s, from[2] + (to[2] - from[2]) * s) > from[1] + (to[1] - from[1]) * s + 0.5) return false;
  }
  return true;
}

/** What a picture shows: its middle in the world, its height, and the foot of the landmark. The sides are 3 to 2. */
export interface Picture {
  middle: Point;
  metres: number;
  low: number;
}

/** Places in the picture that must be free: across (share of the width) and up (share of the height), from the middle. */
const ACROSS = [0, -0.2, 0.2];
const UP = [-0.1, 0.15, -0.26, 0.36];
/** Share of these places that makes a good picture. The two in the middle always count. */
const FREE = 0.7;

/** The camera of a postcard stands this far away, as a share of the height of the picture. Nearer, a wide lens would bend the place. */
const NEAREST = 1.2, STEP_BACK = 1.7;
/** Steeper than this the picture shows roofs and no fronts, degrees. */
const STEEP = 36;
/** Where else the photographer looks: round the place, the side of the player first, from low to high, degrees. */
const ROUND = [0, 20, -20, 40, -40, 60, -60, 85, -85, 110, -110, 140, -140, 180], HEIGHTS = [14, 22, 32];

/** Middle of the picture and a little above and below it. */
const core = (p: Picture): Point[] => [0, 0.15, -0.1].map((up) => [p.middle[0], Math.max(p.low + 1.5, p.middle[1] + up * p.metres), p.middle[2]]);

/** True when the eye of the player is a good place for the picture: not too near, not too steep, no tree in front. */
export function goodEye(p: Picture, eye: Point, tree: (a: Point, b: Point) => boolean): boolean {
  const flat = Math.hypot(eye[0] - p.middle[0], eye[2] - p.middle[2]), up = eye[1] - p.middle[1];
  return Math.hypot(flat, up) >= p.metres * NEAREST && Math.atan2(up, flat) < (STEEP * Math.PI) / 180 && !core(p).some((q) => tree(eye, q));
}

/** The nearest good place for the camera when the eye of the player is none, or null when there is no better one. */
export function betterEye(p: Picture, eye: Point, surface: Surface, tree: (a: Point, b: Point) => boolean, solid = surface): Point | null {
  const side = Math.atan2(eye[0] - p.middle[0], eye[2] - p.middle[2]);
  const back = p.metres * STEP_BACK;
  for (const turn of ROUND) {
    const a = side + (turn * Math.PI) / 180;
    for (const height of HEIGHTS) {
      const e = (height * Math.PI) / 180;
      const from: Point = [p.middle[0] + Math.sin(a) * Math.cos(e) * back, p.middle[1] + Math.sin(e) * back, p.middle[2] + Math.cos(a) * Math.cos(e) * back];
      if (solid(from[0], from[2]) > from[1] - 2.5) continue;
      if (!core(p).some((q) => tree(from, q)) && shows(p, from, surface)) return from;
    }
  }
  return null;
}

/** True when most of a picture from this place shows the landmark and not a wall in front of it. */
export function shows(p: Picture, from: Point, surface: Surface): boolean {
  const [x, y, z] = p.middle;
  const dx = x - from[0];
  const dz = z - from[2];
  const length = Math.hypot(dx, dz) || 1;
  const all = ACROSS.length * UP.length;
  let left = all;
  let good = 0;
  for (const across of ACROSS) {
    const side = (across * p.metres * 1.5) / length;
    for (const up of UP) {
      left--;
      // Below the foot there is only ground, and nobody needs a free view of that.
      if (lineFree(from, [x - dz * side, Math.max(p.low + 1.5, y + up * p.metres), z + dx * side], surface)) good++;
      else if (across === 0 && Math.abs(up) < 0.2) return false;
      if (good + left < all * FREE) return false;
    }
  }
  return true;
}
