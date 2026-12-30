/** The coloured bulb strings between the columns of the sea front. */
import { LAMP_STRIDE, type LampList } from './prepare';

/** x, y, z and colour number of each bulb. */
export function bulbStrings(lamps: LampList, own: readonly number[], near: readonly number[]): Float32Array {
  const out: number[] = [];
  for (const i of own) {
    if (lamps.kind[i] !== 3) continue;
    const q = i * LAMP_STRIDE;
    const x = lamps.data[q]!, z = lamps.data[q + 2]!, y = lamps.data[q + 1]! + lamps.data[q + 3]! - 0.3;
    // Each column holds the string to its nearest later neighbour, so every gap gets one string.
    let best = 46;
    let next = -1;
    for (const j of near) {
      if (j <= i || lamps.kind[j] !== 3) continue;
      const d = Math.hypot(lamps.data[j * LAMP_STRIDE]! - x, lamps.data[j * LAMP_STRIDE + 2]! - z);
      if (d > 8 && d < best) {
        best = d;
        next = j;
      }
    }
    if (next < 0) continue;
    const n = next * LAMP_STRIDE;
    const bx = lamps.data[n]!, bz = lamps.data[n + 2]!, by = lamps.data[n + 1]! + lamps.data[n + 3]! - 0.3;
    const count = Math.floor(best / 0.75);
    for (let k = 1; k < count; k++) {
      const t = k / count;
      out.push(x + (bx - x) * t, y + (by - y) * t - Math.sin(t * Math.PI) * best * 0.055, z + (bz - z) * t, (k + i) % 5);
    }
  }
  return new Float32Array(out);
}
