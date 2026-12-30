/**
 * Roof shapes. A roof is a height function over the footprint plus the lines where its slope changes. The footprint
 * is cut along these lines, so each piece is one flat plane. Walls then grow up to the same function. This works
 * for every footprint, also concave ones: there are no holes and no missing gables.
 */
import { BUILDING_FLAG, ROOF } from '../../core/city';
import { clipHalfPlane, signedArea, triangulate, type Ring } from './polygon';

/** One roof part: a polygon with its own shape. A simple house has one part, an L-shaped house has two or more. */
export interface RoofPart {
  poly: Ring;
  kind: number;
  /** Unit vector across the ridge, and along it. */
  nx: number;
  nz: number;
  /** Middle and half size across and along the ridge. */
  u: number;
  v: number;
  hu: number;
  hv: number;
  rise: number;
  /** For lean-to roofs: +1 when the high side is at +n, -1 when it is at -n. */
  lean: number;
}

export interface Plane {
  poly: Ring;
  /** Height above the eaves: h = a * x + b * z + c. */
  a: number;
  b: number;
  c: number;
}

/** For lean roofs: the high side, from the flags of a building. */
export const leanOf = (flags: number): number => (flags & BUILDING_FLAG.leanFlip ? -1 : 1);

export function makePart(poly: Ring, kind: number, ridge: number, rise: number, lean = 1): RoofPart {
  const nx = Math.cos(ridge);
  const nz = Math.sin(ridge);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const u = poly[i]! * nx + poly[i + 1]! * nz;
    const v = -poly[i]! * nz + poly[i + 1]! * nx;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return {
    poly, kind, nx, nz, u: (u0 + u1) / 2, v: (v0 + v1) / 2,
    hu: Math.max(0.1, (u1 - u0) / 2), hv: Math.max(0.1, (v1 - v0) / 2), rise, lean,
  };
}

/** Height of the roof above the eaves at a point. Used for the meshes and for the perch and collision queries. */
export function roofHeight(p: RoofPart, x: number, z: number): number {
  const u = x * p.nx + z * p.nz - p.u;
  const v = -x * p.nz + z * p.nx - p.v;
  const du = p.hu - Math.abs(u);
  const dv = p.hv - Math.abs(v);
  let h: number;
  switch (p.kind) {
    case ROOF.gabled: h = du / p.hu; break;
    case ROOF.hipped: h = Math.min(du, dv) / Math.min(p.hu, p.hv); break;
    case ROOF.pyramid: h = Math.min(du / p.hu, dv / p.hv); break;
    case ROOF.lean: h = (u * p.lean + p.hu) / (2 * p.hu); break;
    case ROOF.mansard: h = Math.min(1, Math.min(du, dv) / mansardInset(p)); break;
    case ROOF.dome: {
      const r = Math.min(1, Math.hypot(u / p.hu, v / p.hv));
      h = Math.sqrt(1 - r * r);
      break;
    }
    default: return 0;
  }
  return p.rise * Math.max(0, h);
}

const mansardInset = (p: RoofPart) => Math.min(p.hu * 0.6, p.hv * 0.6, Math.max(0.6, p.rise * 0.45));

/** Cuts the part along its ridge, hip and valley lines. Each piece is one plane. */
export function roofPlanes(p: RoofPart): Plane[] {
  const { nx, nz } = p;
  const out: Plane[] = [];
  /** du, dv: slope across and along; c0: height at the middle. */
  const add = (poly: Ring, du: number, dv: number, c0: number) => {
    if (poly.length < 6 || Math.abs(signedArea(poly)) < 0.02) return;
    const a = du * nx - dv * nz;
    const b = du * nz + dv * nx;
    out.push({ poly, a, b, c: c0 - du * p.u - dv * p.v });
  };
  /** Keeps cu * (u - middle) + cv * (v - middle) <= d. */
  const cut = (poly: Ring, cu: number, cv: number, d: number): Ring =>
    clipHalfPlane(poly, cu * nx - cv * nz, cu * nz + cv * nx, d + cu * p.u + cv * p.v);

  if (p.rise < 0.05 || p.kind === ROOF.flat) add(p.poly, 0, 0, 0);
  else if (p.kind === ROOF.gabled) {
    const s = p.rise / p.hu;
    add(cut(p.poly, 1, 0, 0), s, 0, p.rise);
    add(cut(p.poly, -1, 0, 0), -s, 0, p.rise);
  } else if (p.kind === ROOF.lean) add(p.poly, (p.lean * p.rise) / (2 * p.hu), 0, p.rise / 2);
  else if (p.kind === ROOF.dome) domePlanes(p, out);
  else {
    // Hipped, pyramid and mansard: four slopes, and a flat top for the mansard.
    let su: number, sv: number, top: number;
    if (p.kind === ROOF.pyramid) [su, sv, top] = [p.rise / p.hu, p.rise / p.hv, Infinity];
    else if (p.kind === ROOF.mansard) [su, sv, top] = [p.rise / mansardInset(p), p.rise / mansardInset(p), p.rise];
    else [su, sv, top] = [p.rise / Math.min(p.hu, p.hv), p.rise / Math.min(p.hu, p.hv), Infinity];
    for (const sign of [1, -1]) {
      // Side slope: height su * (hu - s * u), lower than both end slopes sv * (hv -+ v) and lower than the top.
      let side = cut(p.poly, -sign, 0, 0);
      side = cut(side, -sign * su, sv, sv * p.hv - su * p.hu);
      side = cut(side, -sign * su, -sv, sv * p.hv - su * p.hu);
      if (top < Infinity) side = cut(side, -sign, 0, -(p.hu - top / su));
      add(side, -sign * su, 0, su * p.hu);
      let end = cut(p.poly, 0, -sign, 0);
      end = cut(end, su, -sign * sv, su * p.hu - sv * p.hv);
      end = cut(end, -su, -sign * sv, su * p.hu - sv * p.hv);
      if (top < Infinity) end = cut(end, 0, -sign, -(p.hv - top / sv));
      add(end, 0, -sign * sv, sv * p.hv);
    }
    if (top < Infinity) {
      let flat = cut(p.poly, 1, 0, p.hu - top / su);
      flat = cut(flat, -1, 0, p.hu - top / su);
      flat = cut(flat, 0, 1, p.hv - top / sv);
      flat = cut(flat, 0, -1, p.hv - top / sv);
      add(flat, 0, 0, top);
    }
  }
  return out;
}

/** A dome is a stack of flat facets: the footprint is cut in sectors and rings around the middle. */
function domePlanes(p: RoofPart, out: Plane[]): void {
  const sectors = 12;
  const rings = 4;
  const cx = p.u * p.nx - p.v * p.nz;
  const cz = p.u * p.nz + p.v * p.nx;
  const point = (k: number, r: number): [number, number, number] => {
    const angle = (k / sectors) * Math.PI * 2;
    const u = Math.cos(angle) * p.hu * r;
    const v = Math.sin(angle) * p.hv * r;
    return [cx + u * p.nx - v * p.nz, cz + u * p.nz + v * p.nx, p.rise * Math.sqrt(Math.max(0, 1 - r * r))];
  };
  const facet = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(det) < 1e-6) return;
    const A = ((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / det;
    const B = ((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / det;
    const poly = [a[0], a[1], b[0], b[1], c[0], c[1]];
    out.push({ poly: signedArea(poly) > 0 ? [a[0], a[1], c[0], c[1], b[0], b[1]] : poly, a: A, b: B, c: a[2] - A * a[0] - B * a[1] });
  };
  for (let k = 0; k < sectors; k++) {
    for (let r = 0; r < rings; r++) {
      const r0 = Math.sin((r / rings) * (Math.PI / 2));
      const r1 = Math.sin(((r + 1) / rings) * (Math.PI / 2));
      facet(point(k, r0), point(k, r1), point(k + 1, r1));
      if (r) facet(point(k, r0), point(k + 1, r1), point(k + 1, r0));
    }
  }
  // The flat ledge around the dome closes the corners of a square footprint.
  out.push({ poly: p.poly, a: 0, b: 0, c: 0 });
}

/**
 * Splits a footprint into a main block and wings, for pitched roofs on L, T and U shapes. The main block is the
 * largest rectangle along the ridge direction. The pieces always add up to the full footprint.
 */
export function roofParts(ring: Ring, kind: number, ridge: number, rise: number, lean = 1): RoofPart[] {
  const whole = makePart(ring, kind, ridge, rise, lean);
  const area = Math.abs(signedArea(ring));
  if (kind === ROOF.flat || kind === ROOF.dome || kind === ROOF.lean || kind === ROOF.mansard || rise < 0.3 || ring.length <= 8) return [whole];
  if (area > 0.86 * 4 * whole.hu * whole.hv || ring.length > 40) return [whole];
  const box = largestRectangle(ring, whole.nx, whole.nz);
  if (!box) return [whole];
  const [u0, u1, v0, v1] = box;
  if ((u1 - u0) * (v1 - v0) < 0.35 * area) return [whole];
  const { nx, nz } = whole;
  const cut = (poly: Ring, cu: number, cv: number, d: number) => clipHalfPlane(poly, cu * nx - cv * nz, cu * nz + cv * nx, d);
  const parts: RoofPart[] = [];
  const middle = cut(cut(ring, 1, 0, u1), -1, 0, -u0);
  const main = makePart(cut(cut(middle, 0, 1, v1), 0, -1, -v0), kind, ridge, 1);
  // Keep the measured height for the main block.
  main.rise = rise;
  if (main.poly.length < 6) return [whole];
  parts.push(main);
  const slope = rise / Math.min(main.hu, kind === ROOF.gabled ? main.hu : main.hv);
  const wing = (poly: Ring, side: 'u' | 'v', direction: number) => {
    if (poly.length < 6 || Math.abs(signedArea(poly)) < 1.2) {
      if (poly.length >= 6) parts.push(makePart(poly, ROOF.flat, ridge, 0));
      return;
    }
    // Along "u" the wing leaves the main block across the ridge, so its own ridge turns by 90 degrees.
    const turned = side === 'u' ? (ridge + Math.PI / 2) % Math.PI : ridge;
    const p = makePart(poly, ROOF.gabled, turned, 0);
    const reach = side === 'u' ? p.hv * 2 : p.hv * 2;
    if (reach < 3.2) {
      // A shallow piece gets a lean-to roof that falls away from the main block.
      const q = makePart(poly, ROOF.lean, side === 'u' ? ridge : (ridge + Math.PI / 2) % Math.PI, 0);
      q.rise = Math.min(rise * 0.55, reach * 0.4);
      const px = side === 'u' ? nx * direction : -nz * direction;
      const pz = side === 'u' ? nz * direction : nx * direction;
      q.lean = px * q.nx + pz * q.nz > 0 ? -1 : 1;
      parts.push(q);
      return;
    }
    p.kind = kind === ROOF.gabled ? ROOF.gabled : ROOF.hipped;
    p.rise = Math.min(rise * 0.85, slope * Math.min(p.hu, p.hv * 1.2));
    parts.push(p);
  };
  wing(cut(ring, 1, 0, u0), 'u', -1);
  wing(cut(ring, -1, 0, -u1), 'u', 1);
  wing(cut(middle, 0, 1, v0), 'v', -1);
  wing(cut(middle, 0, -1, -v1), 'v', 1);
  return parts;
}

/** The largest axis-aligned rectangle (in ridge axes) inside a mostly right-angled ring. */
export function largestRectangle(ring: Ring, nx: number, nz: number): [number, number, number, number] | null {
  const local: number[] = [];
  const us: number[] = [];
  const vs: number[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const u = ring[i]! * nx + ring[i + 1]! * nz;
    const v = -ring[i]! * nz + ring[i + 1]! * nx;
    local.push(u, v);
    us.push(u);
    vs.push(v);
  }
  const lines = (values: number[]): number[] => {
    values.sort((a, b) => a - b);
    const out = [values[0]!];
    for (const v of values) if (v - out[out.length - 1]! > 0.5) out.push(v);
    return out;
  };
  const U = lines(us);
  const V = lines(vs);
  const cu = U.length - 1;
  const cv = V.length - 1;
  if (cu < 1 || cv < 1 || cu * cv > 260) return null;
  // Summed table of the filled cells, so each candidate needs four reads only.
  const sum = new Uint16Array((cu + 1) * (cv + 1));
  for (let j = 0; j < cv; j++) {
    for (let i = 0; i < cu; i++) {
      const full = insideLocal(local, (U[i]! + U[i + 1]!) / 2, (V[j]! + V[j + 1]!) / 2) ? 1 : 0;
      const k = (j + 1) * (cu + 1) + i + 1;
      sum[k] = full + sum[k - 1]! + sum[k - cu - 1]! - sum[k - cu - 2]!;
    }
  }
  let best = 0;
  let found: [number, number, number, number] | null = null;
  for (let j0 = 0; j0 < cv; j0++) {
    for (let j1 = j0 + 1; j1 <= cv; j1++) {
      for (let i0 = 0; i0 < cu; i0++) {
        for (let i1 = i0 + 1; i1 <= cu; i1++) {
          const w = cu + 1;
          const count = sum[j1 * w + i1]! - sum[j0 * w + i1]! - sum[j1 * w + i0]! + sum[j0 * w + i0]!;
          if (count !== (i1 - i0) * (j1 - j0)) break;
          const area = (U[i1]! - U[i0]!) * (V[j1]! - V[j0]!);
          if (area > best) {
            best = area;
            found = [U[i0]!, U[i1]!, V[j0]!, V[j1]!];
          }
        }
      }
    }
  }
  return found;
}

function insideLocal(p: number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const zi = p[i + 1]!;
    const zj = p[j + 1]!;
    if (zi > z !== zj > z && x < ((p[j]! - p[i]!) * (z - zi)) / (zj - zi) + p[i]!) inside = !inside;
  }
  return inside;
}

/** Triangles of a plane, lifted to world heights. */
export function planeTriangles(plane: Plane): number[] {
  return triangulate(plane.poly);
}

/**
 * Points along an edge where the roof line bends: the crossings with ridge and hip lines. Returns sorted shares
 * from 0 to 1, with both ends.
 */
export function creaseShares(p: RoofPart, ax: number, az: number, bx: number, bz: number): number[] {
  const out = [0, 1];
  if (p.kind === ROOF.flat || p.kind === ROOF.lean || p.kind === ROOF.dome || p.rise < 0.05) return out;
  const ua = ax * p.nx + az * p.nz - p.u;
  const ub = bx * p.nx + bz * p.nz - p.u;
  const va = -ax * p.nz + az * p.nx - p.v;
  const vb = -bx * p.nz + bz * p.nx - p.v;
  const cross = (fa: number, fb: number) => {
    if (fa < 0 !== fb < 0 && Math.abs(fa - fb) > 1e-6) {
      const t = fa / (fa - fb);
      if (t > 0.001 && t < 0.999) out.push(t);
    }
  };
  cross(ua, ub);
  if (p.kind !== ROOF.gabled) {
    cross(va, vb);
    const inset = p.kind === ROOF.mansard ? mansardInset(p) : 0;
    const ku = p.kind === ROOF.pyramid ? 1 / p.hu : 1;
    const kv = p.kind === ROOF.pyramid ? 1 / p.hv : 1;
    for (const su of [1, -1]) {
      for (const sv of [1, -1]) cross(ku * (p.hu - su * ua) - kv * (p.hv - sv * va), ku * (p.hu - su * ub) - kv * (p.hv - sv * vb));
      if (inset) {
        cross(p.hu - su * ua - inset, p.hu - su * ub - inset);
        cross(p.hv - su * va - inset, p.hv - su * vb - inset);
      }
    }
  }
  return out.sort((a, b) => a - b);
}
