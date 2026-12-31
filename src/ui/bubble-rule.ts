/** Where a speech bubble has room. */

/** A bubble on the screen: the middle of its lower edge, and its size. Pixels. */
export interface Box { x: number; y: number; w: number; h: number }

/** Free space between two bubbles, with the small tip of the upper one. */
const GAP = 12;

/** The lowest y at or above the place of the box where it covers none of the others. */
export function above(box: Box, others: readonly Box[]): number {
  let { y } = box;
  // Each step clears one bubble and can meet the next one, so the lowest bubbles come first.
  for (const o of [...others].sort((a, b) => b.y - a.y)) {
    if (Math.abs(o.x - box.x) < (o.w + box.w) / 2 && y > o.y - o.h - GAP && y - box.h < o.y + GAP) y = o.y - o.h - GAP;
  }
  return y;
}
