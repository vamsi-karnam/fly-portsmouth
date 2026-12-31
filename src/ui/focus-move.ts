/** Arrow keys and the gamepad move the focus to the next thing in that direction, as the eye expects it. No browser needed. */
import type { Rect } from './screen-room';

export type Way = 'up' | 'down' | 'left' | 'right';

/** Boxes may touch or overlap by this much and still count as "beside", pixels. */
const TOUCHING = 6;

/** The index of the nearest box in this direction, or -1. A box in the same row or column wins over one that is nearer but off to the side. */
export function nextIn(boxes: readonly Rect[], from: Rect, way: Way): number {
  const along = way === 'left' || way === 'right';
  const back = way === 'left' || way === 'up';
  let best = -1;
  let least = Infinity;
  boxes.forEach((b, i) => {
    const ahead = along ? (back ? from.l - b.r : b.l - from.r) : back ? from.t - b.b : b.t - from.b;
    if (b === from || ahead < -TOUCHING) return;
    const aside = along ? Math.max(0, b.t - from.b, from.t - b.b) : Math.max(0, b.l - from.r, from.l - b.r);
    const middle = along ? Math.abs(b.t + b.b - from.t - from.b) : Math.abs(b.l + b.r - from.l - from.r);
    // Sideways only what stands beside it: from the end of a row the focus must not fall into the next one.
    if (along && aside > 0) return;
    const cost = Math.max(0, ahead) + aside * 3 + middle * 0.05;
    if (cost < least) {
      least = cost;
      best = i;
    }
  });
  return best;
}
