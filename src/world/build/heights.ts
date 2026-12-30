/** Height lookups on the terrain grid. They follow the drawn triangles exactly, so feet, wheels and kerbs touch the ground. */

export interface HeightGrid {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  h: Float32Array;
}

/** Height on the triangle mesh. Each cell is cut from its north-east to its south-west corner. */
export function triangleHeight(g: HeightGrid, x: number, z: number): number {
  const fx = Math.min(g.nx - 1.0001, Math.max(0, (x - g.x0) / g.step));
  const fz = Math.min(g.nz - 1.0001, Math.max(0, (z - g.z0) / g.step));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const k = iz * g.nx + ix;
  const ne = g.h[k + 1]!;
  const sw = g.h[k + g.nx]!;
  if (tx + tz <= 1) {
    const nw = g.h[k]!;
    return nw + tx * (ne - nw) + tz * (sw - nw);
  }
  const se = g.h[k + g.nx + 1]!;
  return se + (1 - tx) * (sw - se) + (1 - tz) * (ne - se);
}

export const inGrid = (g: HeightGrid, x: number, z: number): boolean =>
  x >= g.x0 && z >= g.z0 && x < g.x0 + (g.nx - 1) * g.step && z < g.z0 + (g.nz - 1) * g.step;

/** Smooth lookup for fields such as the distance to the coast. */
export function bilinear(values: ArrayLike<number>, nx: number, nz: number, fx: number, fz: number): number {
  const x = Math.min(nx - 1.0001, Math.max(0, fx));
  const z = Math.min(nz - 1.0001, Math.max(0, fz));
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const tx = x - ix;
  const tz = z - iz;
  const k = iz * nx + ix;
  return (values[k]! * (1 - tx) + values[k + 1]! * tx) * (1 - tz) + (values[k + nx]! * (1 - tx) + values[k + nx + 1]! * tx) * tz;
}

/** The same for a whole row of points: out[i] = value at (fx + i * step, fz). Much faster than single lookups. */
export function bilinearRow(values: ArrayLike<number>, nx: number, nz: number, fx: number, step: number, fz: number, out: Float32Array, count: number): void {
  const z = Math.min(nz - 1.0001, Math.max(0, fz));
  const iz = Math.floor(z);
  const tz = z - iz;
  const row = iz * nx;
  let cell = -1;
  let a = 0, b = 0;
  for (let i = 0; i < count; i++) {
    const x = Math.min(nx - 1.0001, Math.max(0, fx + i * step));
    const ix = Math.floor(x);
    if (ix !== cell) {
      cell = ix;
      const k = row + ix;
      a = values[k]! * (1 - tz) + values[k + nx]! * tz;
      b = values[k + 1]! * (1 - tz) + values[k + nx + 1]! * tz;
    }
    out[i] = a + (b - a) * (x - ix);
  }
}
