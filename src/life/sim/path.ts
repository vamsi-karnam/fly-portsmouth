/** Curves that vehicles and people follow. No rendering here. */

export interface PathPoint {
  x: number;
  y: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
}

/** A line with points at equal distances, so a lookup needs no search. */
export class Path {
  readonly step: number;
  readonly length: number;
  readonly count: number;
  readonly ys: Float32Array;

  constructor(readonly xs: Float32Array, readonly zs: Float32Array, length: number) {
    this.count = xs.length;
    this.length = length;
    this.step = length / Math.max(1, this.count - 1);
    this.ys = new Float32Array(this.count);
  }

  at(s: number, out: PathPoint): PathPoint {
    const f = Math.min(this.count - 1.0001, Math.max(0, s / this.step));
    const i = Math.floor(f);
    const t = f - i;
    const { xs, ys, zs } = this;
    const dx = xs[i + 1]! - xs[i]!, dz = zs[i + 1]! - zs[i]!;
    const l = Math.hypot(dx, dz) || 1;
    out.x = xs[i]! + dx * t;
    out.z = zs[i]! + dz * t;
    out.y = ys[i]! + (ys[i + 1]! - ys[i]!) * t;
    out.tx = dx / l;
    out.tz = dz / l;
    // Past the ends the line goes straight on, so the back of a vehicle that has just appeared has a place.
    const over = s < 0 ? s : s > this.length ? s - this.length : 0;
    if (over) {
      out.x += out.tx * over;
      out.z += out.tz * over;
    }
    return out;
  }
}

/** Makes a path with equal steps from any line (x, z, x, z ...). */
export function resample(line: readonly number[], spacing: number): Path {
  const n = line.length / 2;
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(line[i * 2]! - line[i * 2 - 2]!, line[i * 2 + 1]! - line[i * 2 - 1]!);
  total = Math.max(total, 0.01);
  const count = Math.max(2, Math.ceil(total / spacing) + 1);
  const xs = new Float32Array(count), zs = new Float32Array(count);
  let i = 0;
  let passed = 0;
  let l = n > 1 ? Math.hypot(line[2]! - line[0]!, line[3]! - line[1]!) : 0;
  for (let k = 0; k < count; k++) {
    const s = (total * k) / (count - 1);
    while (i < n - 2 && s > passed + l) {
      passed += l;
      i++;
      l = Math.hypot(line[i * 2 + 2]! - line[i * 2]!, line[i * 2 + 3]! - line[i * 2 + 1]!);
    }
    const t = l > 1e-6 ? Math.min(1, (s - passed) / l) : 0;
    xs[k] = line[i * 2]! + (line[i * 2 + 2]! - line[i * 2]!) * t;
    zs[k] = line[i * 2 + 1]! + (line[i * 2 + 3]! - line[i * 2 + 1]!) * t;
  }
  return new Path(xs, zs, total);
}

/** Sine of half the turn at a point of a line. */
function sharpness(p: readonly number[], i: number): number {
  const ax = p[i * 2]! - p[i * 2 - 2]!, az = p[i * 2 + 1]! - p[i * 2 - 1]!, bx = p[i * 2 + 2]! - p[i * 2]!, bz = p[i * 2 + 3]! - p[i * 2 + 1]!;
  const cos = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
  return Math.sqrt(Math.max(1e-6, (1 - cos) / 2));
}

/**
 * Cuts the corners of a line. The two end points stay. "stray" is the largest distance from the old line: at a sharp corner
 * a long cut would lead over the pavement.
 */
export function roundCorners(line: readonly number[], passes: number, most = 6, stray = Infinity): number[] {
  let p = line as number[];
  for (let pass = 0; pass < passes; pass++) {
    const n = p.length / 2;
    if (n < 3) return p;
    const out = [p[0]!, p[1]!];
    for (let i = 0; i < n - 1; i++) {
      const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[i * 2 + 2]!, bz = p[i * 2 + 3]!;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      const cut = Math.min(0.25, most / (1 << pass) / l);
      if (i > 0) {
        const c = pass ? cut : Math.min(cut, stray / sharpness(p, i) / l);
        out.push(ax + (bx - ax) * c, az + (bz - az) * c);
      }
      if (i < n - 2) {
        const c = pass ? cut : Math.min(cut, stray / sharpness(p, i + 1) / l);
        out.push(bx - (bx - ax) * c, bz - (bz - az) * c);
      }
    }
    out.push(p[n * 2 - 2]!, p[n * 2 - 1]!);
    p = out;
  }
  return p;
}

/** Cubic curve between two points with given directions. */
export function bezier(ax: number, az: number, adx: number, adz: number, bx: number, bz: number, bdx: number, bdz: number, reach: number): number[] {
  const out: number[] = [];
  const n = 14;
  const cx = ax + adx * reach, cz = az + adz * reach, ex = bx - bdx * reach, ez = bz - bdz * reach;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
    out.push(k0 * ax + k1 * cx + k2 * ex + k3 * bx, k0 * az + k1 * cz + k2 * ez + k3 * bz);
  }
  return out;
}

export const wrapAngle = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
