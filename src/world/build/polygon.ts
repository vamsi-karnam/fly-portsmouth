/** Small 2D polygon tools for the city builders. Pure code: no Three.js, no DOM, so workers and tests can use it. */

/** Flat list x0, z0, x1, z1, ... of an open ring. */
export type Ring = number[];

/** Shoelace area in the x-z plane. Negative = counter-clockwise when seen from above (the city data order). */
export function signedArea(p: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) sum += p[j]! * p[i + 1]! - p[i]! * p[j + 1]!;
  return sum / 2;
}

/** Copies one ring out of the packed columns, drops repeated points and makes it counter-clockwise from above. */
export function ringOf(xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number): Ring {
  const out: Ring = [];
  for (let i = from; i < to; i++) {
    const n = out.length;
    if (n && Math.abs(xs[i]! - out[n - 2]!) + Math.abs(zs[i]! - out[n - 1]!) < 0.02) continue;
    out.push(xs[i]!, zs[i]!);
  }
  while (out.length > 6 && Math.abs(out[0]! - out[out.length - 2]!) + Math.abs(out[1]! - out[out.length - 1]!) < 0.02) out.length -= 2;
  return signedArea(out) > 0 ? reversed(out) : out;
}

export function reversed(p: Ring): Ring {
  const out: Ring = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i]!, p[i + 1]!);
  return out;
}

export function insideRing(p: ArrayLike<number>, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const zi = p[i + 1]!;
    const zj = p[j + 1]!;
    if (zi > z !== zj > z && x < ((p[j]! - p[i]!) * (z - zi)) / (zj - zi) + p[i]!) inside = !inside;
  }
  return inside;
}

/** Keeps the part of the polygon where nx * x + nz * z <= d. Works for concave rings (joins may be zero wide). */
export function clipHalfPlane(p: Ring, nx: number, nz: number, d: number): Ring {
  const out: Ring = [];
  const n = p.length;
  if (!n) return out;
  let ax = p[n - 2]!;
  let az = p[n - 1]!;
  let da = nx * ax + nz * az - d;
  for (let i = 0; i < n; i += 2) {
    const bx = p[i]!;
    const bz = p[i + 1]!;
    const db = nx * bx + nz * bz - d;
    if (da < 0 !== db < 0 && Math.abs(da - db) > 1e-9) {
      const t = da / (da - db);
      push(out, ax + (bx - ax) * t, az + (bz - az) * t);
    }
    if (db <= 0) push(out, bx, bz);
    ax = bx;
    az = bz;
    da = db;
  }
  while (out.length >= 4 && same(out[0]!, out[1]!, out[out.length - 2]!, out[out.length - 1]!)) out.length -= 2;
  return out.length >= 6 ? out : [];
}

const same = (ax: number, az: number, bx: number, bz: number) => Math.abs(ax - bx) < 1e-4 && Math.abs(az - bz) < 1e-4;

function push(out: Ring, x: number, z: number): void {
  const n = out.length;
  if (n && same(out[n - 2]!, out[n - 1]!, x, z)) return;
  out.push(x, z);
}

/**
 * Ear clipping for a simple ring. Returns vertex index triples in ring order. When a ring crosses itself the
 * method still returns n - 2 triangles, so a roof never has a missing part.
 */
export function triangulate(p: ArrayLike<number>): number[] {
  const n = p.length / 2;
  const out: number[] = [];
  if (n < 3) return out;
  const sign = signedArea(p) > 0 ? 1 : -1;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(i);
  const cross = (a: number, b: number, c: number) =>
    sign * ((p[b * 2]! - p[a * 2]!) * (p[c * 2 + 1]! - p[a * 2 + 1]!) - (p[b * 2 + 1]! - p[a * 2 + 1]!) * (p[c * 2]! - p[a * 2]!));
  let guard = 0;
  let i = 0;
  while (idx.length > 3) {
    const m = idx.length;
    const a = idx[(i + m - 1) % m]!;
    const b = idx[i % m]!;
    const c = idx[(i + 1) % m]!;
    const area = cross(a, b, c);
    let ear = area > 0;
    if (ear) {
      for (let k = 0; k < m; k++) {
        const v = idx[k]!;
        if (v === a || v === b || v === c) continue;
        const [x, z] = [p[v * 2]!, p[v * 2 + 1]!];
        // A point that repeats a corner (a zero-wide join) does not block the ear.
        if (same(x, z, p[a * 2]!, p[a * 2 + 1]!) || same(x, z, p[b * 2]!, p[b * 2 + 1]!) || same(x, z, p[c * 2]!, p[c * 2 + 1]!)) continue;
        if (cross(a, b, v) > 0 && cross(b, c, v) > 0 && cross(c, a, v) > 0) {
          ear = false;
          break;
        }
      }
    }
    // After a full round without an ear, take the corner as it is: a small overlap is better than a hole.
    if (ear || guard > m) {
      if (area !== 0) out.push(a, b, c);
      idx.splice(i % m, 1);
      guard = 0;
      if (i >= idx.length) i = 0;
    } else {
      i = (i + 1) % m;
      guard++;
    }
  }
  if (cross(idx[0]!, idx[1]!, idx[2]!) !== 0) out.push(idx[0]!, idx[1]!, idx[2]!);
  return out;
}

/**
 * Moves each edge outwards by its own distance (negative = inwards) and joins the moved edges with mitres.
 * Edge i runs from point i to point i + 1. The mitre length is limited so sharp corners cannot shoot out.
 */
export function offsetRing(p: Ring, distance: (edge: number) => number): Ring {
  const n = p.length / 2;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n;
    const j = (i + 1) % n;
    const [px, pz] = [p[i * 2]!, p[i * 2 + 1]!];
    const [e0x, e0z] = unit(px - p[h * 2]!, pz - p[h * 2 + 1]!);
    const [e1x, e1z] = unit(p[j * 2]! - px, p[j * 2 + 1]! - pz);
    // Outward normal of a ring that is counter-clockwise from above, in x-z with z to the south.
    const [n0x, n0z, n1x, n1z] = [-e0z, e0x, -e1z, e1x];
    const d0 = distance(h);
    const d1 = distance(i);
    const det = n0x * n1z - n0z * n1x;
    if (Math.abs(det) < 0.2) {
      const d = (d0 + d1) / 2;
      out.push(px + ((n0x + n1x) / 2) * d, pz + ((n0z + n1z) / 2) * d);
      continue;
    }
    let mx = (d0 * n1z - d1 * n0z) / det;
    let mz = (d1 * n0x - d0 * n1x) / det;
    const length = Math.hypot(mx, mz);
    const limit = 2.2 * Math.max(Math.abs(d0), Math.abs(d1));
    if (length > limit && length > 0) {
      mx *= limit / length;
      mz *= limit / length;
    }
    out.push(px + mx, pz + mz);
  }
  return out;
}

export function unit(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
