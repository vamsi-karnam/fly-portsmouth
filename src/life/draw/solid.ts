/** Boxes that move: the walls of boats and large vehicles for the bird. */
import type { Vector3 } from 'three';

/** A ball in the frame of a moving thing, and the way that it was pushed. Shared, so read it at once. */
export const box = { side: 0, up: 0, along: 0, bySide: 0, byUp: 0, byAlong: 0 };

/** Moves the ball out of a box over the nearest face. The floor of a box counts too, so nothing gets stuck below a roof. */
export function pushOut(b: typeof box, radius: number, half: number, from: number, to: number, bottom: number, top: number): boolean {
  const right = half + radius - Math.abs(b.side), back = to + radius - b.along, front = b.along - from + radius, over = top + radius - b.up, below = b.up - bottom + radius;
  if (half <= 0 || right <= 0 || back <= 0 || front <= 0 || over <= 0 || below <= 0) return false;
  b.bySide = b.byUp = b.byAlong = 0;
  const least = Math.min(right, back, front, over, below);
  if (least === over) b.byUp = over;
  else if (least === right) b.bySide = right * (b.side < 0 ? -1 : 1);
  else if (least === back) b.byAlong = back;
  else if (least === front) b.byAlong = -front;
  else b.byUp = -below;
  b.side += b.bySide;
  b.up += b.byUp;
  b.along += b.byAlong;
  return true;
}

/** Turns the last push into the world: s and c belong to the heading of the thing. */
export function apply(at: Vector3, normal: Vector3, b: typeof box, s: number, c: number): true {
  at.x += b.bySide * c - b.byAlong * s;
  at.y += b.byUp;
  at.z += b.bySide * s + b.byAlong * c;
  normal.set(b.bySide * c - b.byAlong * s, b.byUp, b.bySide * s + b.byAlong * c).normalize();
  return true;
}
