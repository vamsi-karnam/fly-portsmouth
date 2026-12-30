/**
 * Small software rasteriser for the ground textures. Plain arrays instead of a canvas: the result is the same on
 * every device, it runs in every worker, and distance fields (for crisp kerbs) are not possible with a canvas.
 */
export interface Grid {
  /** World position of the corner of the first pixel. */
  x0: number;
  z0: number;
  /** Metres per pixel. */
  mpp: number;
  w: number;
  h: number;
}

/** Polygons with holes: flat rings, the first is the outer ring. */
export type Rings = ArrayLike<number>[];

/**
 * Fills a polygon (even-odd) and calls "row" for each touched pixel row. cover[x] is the covered share of a pixel,
 * valid from xa to xb. "sub" is the number of sample lines per pixel row.
 */
export function fillPolygon(g: Grid, rings: Rings, sub: number, row: (y: number, xa: number, xb: number, cover: Float32Array) => void): void {
  let z0 = Infinity, z1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!);
      z0 = Math.min(z0, r[i + 1]!); z1 = Math.max(z1, r[i + 1]!);
    }
  }
  const y0 = Math.max(0, Math.floor((z0 - g.z0) / g.mpp));
  const y1 = Math.min(g.h - 1, Math.floor((z1 - g.z0) / g.mpp));
  if (y1 < y0 || x1 < g.x0 || x0 > g.x0 + g.w * g.mpp) return;
  // Edge list in pixel units, sorted by the first line that each edge touches.
  const edges: number[][] = [];
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      let ax = (r[j]! - g.x0) / g.mpp, ay = (r[j + 1]! - g.z0) / g.mpp;
      let bx = (r[i]! - g.x0) / g.mpp, by = (r[i + 1]! - g.z0) / g.mpp;
      if (ay === by) continue;
      if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
      if (by <= y0 || ay >= y1 + 1) continue;
      edges.push([ay, by, ax, (bx - ax) / (by - ay)]);
    }
  }
  edges.sort((a, b) => a[0]! - b[0]!);
  const cover = new Float32Array(g.w + 2);
  const hits: number[] = [];
  let active: number[][] = [];
  let next = 0;
  const weight = 1 / sub;
  for (let y = y0; y <= y1; y++) {
    let xa = g.w, xb = -1;
    while (next < edges.length && edges[next]![0]! < y + 1) active.push(edges[next++]!);
    for (let s = 0; s < sub; s++) {
      const line = y + (s + 0.5) * weight;
      hits.length = 0;
      for (const e of active) if (e[0]! <= line && e[1]! > line) hits.push(e[2]! + (line - e[0]!) * e[3]!);
      hits.sort((a, b) => a - b);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const a = Math.max(0, hits[k]!);
        const b = Math.min(g.w, hits[k + 1]!);
        if (b <= a) continue;
        const ia = Math.floor(a);
        const ib = Math.min(g.w - 1, Math.floor(b));
        if (ia < xa) xa = ia;
        if (ib > xb) xb = ib;
        if (ia === ib) cover[ia]! += (b - a) * weight;
        else {
          cover[ia]! += (ia + 1 - a) * weight;
          for (let x = ia + 1; x < ib; x++) cover[x]! += weight;
          cover[ib]! += (b - ib) * weight;
        }
      }
    }
    if (xb >= xa) {
      row(y, xa, xb, cover);
      cover.fill(0, xa, xb + 1);
    }
    if (active.length > 24 || y % 16 === 0) active = active.filter((e) => e[1]! > y + 1);
  }
}

/** Lowers field values to the distance from a line segment, minus half its width. Negative = inside the line. */
export function stampSegment(field: Float32Array, g: Grid, ax: number, az: number, bx: number, bz: number, half: number, reach: number): void {
  const r = half + reach;
  const xa = Math.max(0, Math.floor((Math.min(ax, bx) - r - g.x0) / g.mpp));
  const xb = Math.min(g.w - 1, Math.floor((Math.max(ax, bx) + r - g.x0) / g.mpp));
  const ya = Math.max(0, Math.floor((Math.min(az, bz) - r - g.z0) / g.mpp));
  const yb = Math.min(g.h - 1, Math.floor((Math.max(az, bz) + r - g.z0) / g.mpp));
  if (xb < xa || yb < ya) return;
  const ex = bx - ax;
  const ez = bz - az;
  const inv = 1 / (ex * ex + ez * ez || 1);
  for (let y = ya; y <= yb; y++) {
    const pz = g.z0 + (y + 0.5) * g.mpp - az;
    const k = y * g.w;
    for (let x = xa; x <= xb; x++) {
      const px = g.x0 + (x + 0.5) * g.mpp - ax;
      let t = (px * ex + pz * ez) * inv;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - ex * t;
      const dz = pz - ez * t;
      const d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;
      const d = Math.sqrt(d2) - half;
      if (d < field[k + x]!) field[k + x] = d;
    }
  }
}

/**
 * Same as stampSegment, but signed by the side of the line: positive on the left of a to b when seen from above.
 * Each cell keeps the value of the nearest segment. "facing" belongs to the field and has the same size: it holds how far
 * each cell is from the endless line through its segment, which settles the side beyond a corner.
 */
export function stampSigned(field: Float32Array, facing: Float32Array, g: Grid, ax: number, az: number, bx: number, bz: number, reach: number): void {
  const xa = Math.max(0, Math.floor((Math.min(ax, bx) - reach - g.x0) / g.mpp));
  const xb = Math.min(g.w - 1, Math.floor((Math.max(ax, bx) + reach - g.x0) / g.mpp));
  const ya = Math.max(0, Math.floor((Math.min(az, bz) - reach - g.z0) / g.mpp));
  const yb = Math.min(g.h - 1, Math.floor((Math.max(az, bz) + reach - g.z0) / g.mpp));
  if (xb < xa || yb < ya) return;
  const ex = bx - ax;
  const ez = bz - az;
  const length2 = ex * ex + ez * ez || 1;
  const inverse = 1 / Math.sqrt(length2);
  for (let y = ya; y <= yb; y++) {
    const pz = g.z0 + (y + 0.5) * g.mpp - az;
    const k = y * g.w;
    for (let x = xa; x <= xb; x++) {
      const px = g.x0 + (x + 0.5) * g.mpp - ax;
      let t = (px * ex + pz * ez) / length2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(px - ex * t, pz - ez * t);
      const old = Math.abs(field[k + x]!);
      if (d > reach || d > old + 1e-3) continue;
      // z points south, so the left side seen from above has a negative cross product here.
      const cross = (ex * pz - ez * px) * inverse;
      const face = Math.abs(cross);
      // Beyond a shared corner two segments are equally near. The one that faces the point more squarely knows its side.
      if (d > old - 1e-3 && face <= facing[k + x]!) continue;
      field[k + x] = (cross < 0 ? 1 : -1) * Math.max(d, 1e-3);
      facing[k + x] = face;
    }
  }
}

/** Adds a soft round pool of light. */
export function stampLight(field: Float32Array, g: Grid, x: number, z: number, radius: number, strength: number): void {
  const xa = Math.max(0, Math.floor((x - radius - g.x0) / g.mpp));
  const xb = Math.min(g.w - 1, Math.floor((x + radius - g.x0) / g.mpp));
  const ya = Math.max(0, Math.floor((z - radius - g.z0) / g.mpp));
  const yb = Math.min(g.h - 1, Math.floor((z + radius - g.z0) / g.mpp));
  const inv = 1 / (radius * radius);
  for (let py = ya; py <= yb; py++) {
    const dz = g.z0 + (py + 0.5) * g.mpp - z;
    for (let px = xa; px <= xb; px++) {
      const dx = g.x0 + (px + 0.5) * g.mpp - x;
      const q = 1 - (dx * dx + dz * dz) * inv;
      if (q > 0) field[py * g.w + px]! += strength * q * q * q;
    }
  }
}
