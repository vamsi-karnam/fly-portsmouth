/** The hourly light show at Gunwharf Quays: the tree and the wheel go slowly through colours. */
import type { Color } from 'three';

/** Full hours with a show, and its length in hours. */
export const FIRST_SHOW = 16, LAST_SHOW = 21, SHOW_LENGTH = 7 / 60;
const FADE = 25 / 3600;

/** 0 to 1: how much of the show is seen at this hour of the day. */
export function showAmount(hours: number): number {
  const start = Math.floor(hours);
  if (start < FIRST_SHOW || start > LAST_SHOW) return 0;
  const t = hours - start;
  return Math.max(0, Math.min(1, t / FADE, (SHOW_LENGTH - t) / FADE));
}

/** Seconds of one colour. */
const STEP = 9;
/** Deep, clear colours as linear light. The order makes every change pass through a clear colour too. */
const HUES = [[1, 0.1, 0.06], [1, 0.42, 0.04], [0.16, 0.9, 0.16], [0.05, 0.62, 0.8], [0.12, 0.2, 1], [0.6, 0.1, 1], [1, 0.12, 0.55]] as const;

function hue(t: number, out: Color): void {
  const k = Math.floor(t);
  const u = t - k, s = u * u * (3 - 2 * u);
  const [a, b] = [HUES[k % HUES.length]!, HUES[(k + 1) % HUES.length]!];
  out.setRGB(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
}

/** The two colours that run over the lights now. */
export function showColours(seconds: number, a: Color, b: Color): void {
  hue(seconds / STEP, a);
  hue(seconds / STEP + 2.3, b);
}
