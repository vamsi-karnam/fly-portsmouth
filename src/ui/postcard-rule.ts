/** When a landmark counts as seen: near enough, well inside the picture, nothing in the way, for a moment. No screen code here. */
export const LOOK_SECONDS = 1.5;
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
  /** Checked last, because it costs the most. */
  clear: () => boolean;
}

export const inFrame = (s: Sight): boolean => s.ahead && s.distance <= s.radius && Math.abs(s.sx) < FRAME && Math.abs(s.sy) < FRAME;

export class Look {
  private readonly seconds = new Map<string, number>();

  /** Call this a few times each second. Returns the landmark that was in view long enough, the one nearest to the middle first. */
  step(dt: number, sights: readonly Sight[]): string | null {
    const seen = new Set<string>();
    let best: string | null = null;
    let least = Infinity;
    for (const s of sights) {
      if (!inFrame(s) || !s.clear()) continue;
      seen.add(s.id);
      const time = (this.seconds.get(s.id) ?? 0) + dt;
      this.seconds.set(s.id, time);
      const middle = Math.hypot(s.sx, s.sy);
      if (time >= LOOK_SECONDS && middle < least) {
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
