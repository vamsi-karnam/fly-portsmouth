/** Keeps the direction arrow and its text out of the cards, boxes and buttons. No browser needed. */
export interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

const overlaps = (a: Rect, b: Rect, dx: number, dy: number): boolean => a.l + dx < b.r && a.r + dx > b.l && a.t + dy < b.b && a.b + dy > b.t;

export const isFree = (box: Rect, blocked: readonly Rect[]): boolean => !blocked.some((b) => overlaps(box, b, 0, 0));

/** The shortest move that brings a box into the screen and out of everything that blocks it. Null when there is no such place. */
export function moveOut(box: Rect, blocked: readonly Rect[], screen: Rect): { dx: number; dy: number } | null {
  const xs = [0, screen.l - box.l, screen.r - box.r];
  const ys = [0, screen.t - box.t, screen.b - box.b];
  for (const b of blocked) {
    xs.push(b.l - box.r, b.r - box.l);
    ys.push(b.t - box.b, b.b - box.t);
  }
  let best: { dx: number; dy: number } | null = null;
  let least = Infinity;
  for (const dx of xs) {
    if (box.l + dx < screen.l - 0.01 || box.r + dx > screen.r + 0.01) continue;
    for (const dy of ys) {
      const way = Math.hypot(dx, dy);
      if (way >= least || box.t + dy < screen.t - 0.01 || box.b + dy > screen.b + 0.01) continue;
      if (blocked.some((b) => overlaps(box, b, dx, dy))) continue;
      best = { dx, dy };
      least = way;
    }
  }
  return best;
}
