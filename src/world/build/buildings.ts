/**
 * Near building meshes. They carry wall coordinates and style numbers for the facade shader. In the closest range
 * (lod 0) they also have small geometry: chimney pots, bays, parapets, awnings, balconies and dormers.
 */
import { BUILDING, BUILDING_FLAG, CHUNK_SIZE, ROOF } from '../../core/city';
import { ROOF_COLOURS, WALL_COLOURS } from '../../core/palette';
import { hash2 } from '../../core/rng';
import { chunkAt, findFront, topAt, type Building, type RegionIndex, type StreetIndex } from './city-index';
import { divideFacade, edgeWall, finishOf, FINISH, hasBalcony, houseWindow, isHouse, roofStyle, STYLE, styleOf, WALL } from './facade';
import { FacadeBuffer, type FacadeMesh } from './facade-buffer';
import { insideRing, offsetRing, triangulate, type Ring } from './polygon';
import { creaseShares, leanOf, roofHeight, roofParts, roofPlanes, type Plane, type RoofPart } from './roofs';

const near = { distance: 0, dx: 0, dz: 0, edge: -1 };
/** Middle of a footprint on one axis: 0 is x, 1 is z. */
function middle(ring: Ring, axis: 0 | 1): number {
  let low = Infinity, high = -Infinity;
  for (let i = axis; i < ring.length; i += 2) {
    low = Math.min(low, ring[i]!);
    high = Math.max(high, ring[i]!);
  }
  return (low + high) / 2;
}

export const secondSeed = (b: Building): number => (b.seed * 73 + b.index * 31) & 255;
/** Small brightness change for each building, so rows of equal houses do not look printed. */
export const toneOf = (b: Building): number => 0.93 + ((b.seed ^ secondSeed(b)) / 255) * 0.13;

export function nearBuildings(list: readonly Building[], index: RegionIndex, streets: StreetIndex, lod: 0 | 1): FacadeMesh {
  const out = new FacadeBuffer();
  // Close chunks are divided in quarters, so the shadow map and the camera can leave out what they do not see.
  const quarter = (b: Building) => {
    const [cx, cz] = chunkAt(b.chunk);
    return (middle(b.ring, 0) < (cx + 0.5) * CHUNK_SIZE ? 0 : 1) + (middle(b.ring, 1) < (cz + 0.5) * CHUNK_SIZE ? 0 : 2);
  };
  for (let q = 0; q < (lod === 0 ? 4 : 1); q++) {
    for (const b of list) if (!(b.flags & BUILDING_FLAG.landmark) && (lod === 1 || quarter(b) === q)) building(out, b, index, streets, lod);
    out.part();
  }
  return out.build();
}

function building(out: FacadeBuffer, b: Building, index: RegionIndex, streets: StreetIndex, lod: 0 | 1): void {
  const p = b.ring;
  const n = p.length / 2;
  const simple = (b.flags & BUILDING_FLAG.outline) !== 0 || b.type === BUILDING.outline;
  const style = simple ? STYLE.blind : styleOf(b.type, b.flags, b.eaves, b.area);
  if (style === STYLE.canopy) return canopy(out, b);
  const front = simple ? -1 : findFront(b, index, streets);
  const rgb = WALL_COLOURS[b.wall] ?? WALL_COLOURS[0];
  const finish = finishOf(b.wall);
  const seed2 = secondSeed(b);
  const tone = toneOf(b);
  const house = isHouse(b.type, b.flags);
  const pitched = b.roof !== ROOF.flat;
  const parapet = edgeWall(b);
  const bottom = b.base - 1.4;
  const eaves = b.base + b.eaves;
  const hidden: boolean[] = [];
  const frontNormal: [number, number] = front >= 0 ? edgeNormal(p, front) : [0, 0];

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
    const length = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = edgeNormal(p, i);
    const cover = coverHeight(index, b, ax, az, bx, bz, nx, nz, length);
    const top = eaves + parapet;
    hidden[i] = cover > eaves - 0.4;
    if (cover > top - 0.35) continue;
    const blind = cover > b.base + 1.2;
    const y0 = blind ? cover - 0.4 : bottom;
    const facing = nx * frontNormal[0] + nz * frontNormal[1];
    let flags = pitched ? WALL.pitched : 0;
    let lamp = 40;
    if (!simple && streets.nearest((ax + bx) / 2 + nx, (az + bz) / 2 + nz, near)) {
      const toStreet = (near.dx * nx + near.dz * nz) / (Math.hypot(near.dx, near.dz) || 1);
      lamp = Math.round(230 * Math.max(0.12, Math.min(1, 1.15 - near.distance / 22)) * Math.max(0.3, toStreet));
    }
    if (i === front || (facing > 0.95 && length > 2.6 && !house)) flags |= WALL.front;
    else if (facing < -0.8) flags |= WALL.rear;
    if (flags & WALL.front && (style === STYLE.shop || b.flags & BUILDING_FLAG.shopfront)) flags |= WALL.shopfront;
    if (i === front && b.flags & BUILDING_FLAG.bay) flags |= WALL.bay;
    if (b.type === BUILDING.terrace) flags |= WALL.terrace;
    // A rear wing has the kitchen door and its windows on the yard side and at the end, and none to the garden next door.
    const party = b.main !== null && house && overlooks(b.main, ax, az, nx, nz);
    if (b.main && house && !party) flags |= WALL.rear;
    const division = blind || party ? { units: 0, floors: 1 } : divideFacade(style, b.type, length, b.eaves);
    out.face(nx, 0, nz).size(length, b.eaves);
    out.look(blind ? STYLE.blind : style, b.seed, division.units, division.floors, flags, lamp, finish, seed2, rgb, tone);
    out.quad(
      out.vertex(ax, y0, az, 0, y0 - b.base), out.vertex(bx, y0, bz, length, y0 - b.base),
      out.vertex(bx, top, bz, length, top - b.base), out.vertex(ax, top, az, 0, top - b.base),
    );
    if (lod === 0 && !blind && division.units > 0 && !simple) {
      const wall: WallFrame = { ax, az, tx: (bx - ax) / length, tz: (bz - az) / length, nx, nz, length, units: division.units, floors: division.floors };
      if (flags & WALL.bay && house) bays(out, b, wall, rgb, finish, tone, lamp, seed2);
      if (flags & WALL.shopfront) awnings(out, b, wall, seed2);
      if ((style === STYLE.flats || style === STYLE.tower) && b.seed % 5 < 3) balconies(out, b, wall, seed2, rgb, tone);
    }
  }

  const roofRgb = ROOF_COLOURS[b.roofColour] ?? ROOF_COLOURS[0];
  const look = simple ? STYLE.trim : roofStyle(b.roof, b.roofColour, b.area);
  if (!pitched) {
    flatRoof(out, b, eaves, parapet, lod, roofRgb, tone, rgb, finish, seed2, look);
    return;
  }
  const parts = roofParts(p, b.roof, b.region.ridge[b.index]!, b.rise, leanOf(b.flags));
  const overhang = parts.length === 1 && b.roof !== ROOF.dome && !simple;
  for (const part of parts) {
    gables(out, b, part, eaves, index, rgb, finish, tone, seed2);
    const planes = roofPlanes(overhang ? { ...part, poly: offsetRing(part.poly, (e) => (hidden[e] ? 0 : 0.26)) } : part);
    out.look(look, b.seed, Math.max(1, Math.round((part.hv * 2) / 5)), 1, house ? WALL.terrace : 0, 0, 0, seed2, roofRgb, tone);
    for (const plane of planes) roofPlane(out, plane, eaves, part);
  }
  const wing = (b.flags & BUILDING_FLAG.wing) !== 0;
  if (!simple && house && !wing && b.area > 28) chimneys(out, b, parts[0]!, eaves, lod, rgb, tone, seed2);
  if (lod === 0 && house && b.rise > 1.9 && seed2 % 9 === 0 && front >= 0) dormer(out, b, parts[0]!, eaves, frontNormal, rgb, tone, seed2);
}

/** True when a wall of a rear wing stands on the border of the plot. */
function overlooks(main: Building, ax: number, az: number, nx: number, nz: number): boolean {
  const p = main.ring;
  let far = -Infinity, near = Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const d = (p[i]! - ax) * nx + (p[i + 1]! - az) * nz;
    far = Math.max(far, d);
    near = Math.min(near, d);
  }
  return far > -0.1 && far < 0.7 && near < -2;
}

interface WallFrame {
  ax: number;
  az: number;
  /** Along the wall and out of the wall. */
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  length: number;
  units: number;
  floors: number;
}

export function edgeNormal(p: Ring, i: number): [number, number] {
  const j = (i + 1) % (p.length / 2);
  const ex = p[j * 2]! - p[i * 2]!;
  const ez = p[j * 2 + 1]! - p[i * 2 + 1]!;
  const l = Math.hypot(ex, ez) || 1;
  return [-ez / l, ex / l];
}

/** Lowest wall top of the neighbours that stand against an edge, or -Infinity when a part of the edge is free. */
export function coverHeight(index: RegionIndex, b: Building, ax: number, az: number, bx: number, bz: number, nx: number, nz: number, length: number): number {
  let low = Infinity;
  const steps = length > 2.4 ? 3 : 1;
  for (let s = 0; s < steps; s++) {
    const t = steps === 1 ? 0.5 : 0.12 + 0.38 * s;
    const other = index.cover(ax + (bx - ax) * t + nx * 0.3, az + (bz - az) * t + nz * 0.3, b);
    if (!other) return -Infinity;
    low = Math.min(low, other.base + other.eaves);
  }
  return low;
}

function roofPlane(out: FacadeBuffer, plane: Plane, eaves: number, part: RoofPart): void {
  const { poly, a, b, c } = plane;
  // The normal of y = a x + b z + c, and texture axes along the eaves and up the slope.
  out.face(-a, 1, -b);
  const slope = Math.hypot(a, b);
  const gx = slope > 1e-4 ? a / slope : part.nx;
  const gz = slope > 1e-4 ? b / slope : part.nz;
  const stretch = Math.sqrt(1 + slope * slope);
  let u0 = Infinity, v0 = Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    u0 = Math.min(u0, -poly[i]! * gz + poly[i + 1]! * gx);
    v0 = Math.min(v0, poly[i]! * gx + poly[i + 1]! * gz);
  }
  out.size(part.hv * 2, part.hu * stretch);
  const base = out.count;
  for (let i = 0; i < poly.length; i += 2) {
    const x = poly[i]!, z = poly[i + 1]!;
    out.vertex(x, eaves + a * x + b * z + c, z, -x * gz + z * gx - u0, (x * gx + z * gz - v0) * stretch);
  }
  const t = triangulate(poly);
  for (let i = 0; i < t.length; i += 3) out.triangle(base + t[i]!, base + t[i + 1]!, base + t[i + 2]!);
}

/** The wall pieces between the eaves and the roof line. The roof line is never hollow, so a fan always fits. */
function gables(out: FacadeBuffer, b: Building, part: RoofPart, eaves: number, index: RegionIndex, rgb: number, finish: number, tone: number, seed2: number): void {
  const p = part.poly;
  const n = p.length / 2;
  if (part.kind === ROOF.dome) return;
  for (let i = 0; i < n; i++) {
    const g = gableOutline(b, part, i, eaves, index, 0.08, 0.35);
    if (!g) continue;
    const j = (i + 1) % n;
    const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
    const [nx, nz] = edgeNormal(p, i);
    const length = Math.hypot(bx - ax, bz - az);
    out.face(nx, 0, nz).size(length, b.eaves).look(STYLE.blind, b.seed, 0, 1, WALL.pitched | WALL.corner, 40, finish, seed2, rgb, tone);
    const first = out.count;
    for (let k = 0; k < g.length; k += 2) out.vertex(ax + (bx - ax) * g[k]!, eaves + g[k + 1]!, az + (bz - az) * g[k]!, length * g[k]!, b.eaves + g[k + 1]!);
    for (let k = first + 1; k + 1 < out.count; k++) out.triangle(first, k, k + 1);
  }
}

/**
 * Outline of the wall above the eaves for one edge: share along the edge and height, bottom first, then the roof
 * line from the far end back to the start. Returns null when there is nothing to see.
 */
export function gableOutline(b: Building, part: RoofPart, edge: number, eaves: number, index: RegionIndex | null, least: number, slack: number): number[] | null {
  const p = part.poly;
  const j = (edge + 1) % (p.length / 2);
  const ax = p[edge * 2]!, az = p[edge * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
  const shares = creaseShares(part, ax, az, bx, bz);
  let peak = 0;
  let at = 0;
  const heights = shares.map((t) => {
    const h = roofHeight(part, ax + (bx - ax) * t, az + (bz - az) * t);
    if (h > peak) {
      peak = h;
      at = t;
    }
    return h;
  });
  if (peak < least) return null;
  if (index) {
    const [nx, nz] = edgeNormal(p, edge);
    const px = ax + (bx - ax) * at + nx * 0.3;
    const pz = az + (bz - az) * at + nz * 0.3;
    const other = index.cover(px, pz, b);
    if (other && topAt(other, px, pz) > eaves + peak - slack) return null;
  }
  const out = [0, 0, 1, 0];
  for (let k = shares.length - 1; k >= 0; k--) if (heights[k]! > 0.01) out.push(shares[k]!, heights[k]!);
  return out.length >= 6 ? out : null;
}

function flatRoof(
  out: FacadeBuffer, b: Building, y: number, parapet: number, lod: 0 | 1, roofRgb: number, tone: number, wallRgb: number, finish: number, seed2: number, look: number,
): void {
  const p = b.ring;
  const n = p.length / 2;
  if (lod === 0 && parapet > 0.2) {
    // The parapet has a coping stone on top and an inner face.
    const inner = offsetRing(p, () => -0.28);
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, finish, seed2, wallRgb, tone * 0.98);
    const top = y + parapet;
    out.fine = true;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [nx, nz] = edgeNormal(p, i);
      const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
      const cx = inner[j * 2]!, cz = inner[j * 2 + 1]!, dx = inner[i * 2]!, dz = inner[i * 2 + 1]!;
      const length = Math.hypot(bx - ax, bz - az);
      out.face(0, 1, 0).size(length, 0.3);
      out.quad(out.vertex(ax, top, az, 0, 0), out.vertex(bx, top, bz, length, 0), out.vertex(cx, top, cz, length, 0.28), out.vertex(dx, top, dz, 0, 0.28));
      out.face(-nx, 0, -nz).size(length, parapet);
      out.quad(out.vertex(cx, y, cz, 0, 0), out.vertex(dx, y, dz, length, 0), out.vertex(dx, top, dz, length, parapet), out.vertex(cx, top, cz, 0, parapet));
    }
    out.fine = false;
  }
  out.look(look, b.seed, 1, 1, 0, 0, 0, seed2, roofRgb, tone);
  roofPlane(out, { poly: p, a: 0, b: 0, c: 0 }, y, b.part);
  if (b.area < 140 || b.type === BUILDING.carPark || b.type === BUILDING.outline) return;
  // Plant rooms, lift housings and vents. They stay clear of the edge.
  const count = Math.min(lod === 0 ? 9 : 4, 1 + Math.floor(b.area / 260));
  const { nx, nz, hu, hv, u, v } = b.part;
  for (let k = 0; k < count; k++) {
    const r1 = hash2(b.seed + 7, k * 3 + 1), r2 = hash2(b.seed + 5, k * 3 + 2), r3 = hash2(seed2, k * 3 + 3);
    const big = k === 0 && b.eaves > 9;
    const du = (r1 * 1.5 - 0.75) * hu, dv = (r2 * 1.5 - 0.75) * hv;
    const x = (u + du) * nx - (v + dv) * nz;
    const z = (u + du) * nz + (v + dv) * nx;
    const length = big ? 2.6 : 0.6 + r3 * 1.2;
    const width = big ? 1.9 : 0.5 + r2 * 0.7;
    const reach = Math.hypot(length, width) + 0.6;
    if (!insideRing(p, x + reach, z) || !insideRing(p, x - reach, z) || !insideRing(p, x, z + reach) || !insideRing(p, x, z - reach)) continue;
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, big ? finish : FINISH.metal, seed2, big ? wallRgb : 0xa9adb0, big ? tone * 0.96 : 0.85 + r1 * 0.25);
    out.fine = lod === 0 && !big;
    out.box(x, z, -nz, nx, length, width, y - 0.1, y + (big ? 2.7 : 0.7 + r3 * 0.9));
  }
  out.fine = false;
}

function chimneys(out: FacadeBuffer, b: Building, part: RoofPart, eaves: number, lod: 0 | 1, rgb: number, tone: number, seed2: number): void {
  if (part.rise < 0.8 || part.hu < 1.6) return;
  const length = part.hv * 2;
  const units = length > 7.4 ? Math.max(1, Math.round(length / 5)) : 1;
  const u = part.u + (b.seed & 2 ? 0 : (seed2 % 3 ? 0.5 : -0.5) * Math.min(1.2, part.hu * 0.25));
  const brick = finishOf(b.wall) === FINISH.brick ? rgb : 0x9c5a45;
  const far = b.seed & 1;
  for (let k = 0; k < units; k++) {
    // One stack for each house, against the wall that it shares with the next house.
    const v = part.v - part.hv + (length / units) * (k + far) + (far ? -0.42 : 0.42);
    const x = u * part.nx - v * part.nz;
    const z = u * part.nz + v * part.nx;
    if (!insideRing(b.ring, x, z)) continue;
    const h = roofHeight(part, x, z);
    const top = eaves + Math.max(h, part.rise * 0.8) + 0.95 + (seed2 % 4) * 0.12;
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.brick, seed2, brick, tone * 0.92);
    out.box(x, z, part.nx, part.nz, 0.62, 0.3, eaves + h - 0.7, top);
    if (lod === 1) continue;
    out.fine = true;
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.concrete, seed2, 0xa9a093, 0.9);
    out.box(x, z, part.nx, part.nz, 0.7, 0.38, top, top + 0.12);
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.render, seed2, seed2 & 4 ? 0xb5694a : 0xc9a06f, 0.95);
    const pots = 2 + (seed2 & 1);
    for (let q = 0; q < pots; q++) {
      const o = (q - (pots - 1) / 2) * 0.42;
      out.box(x + part.nx * o, z + part.nz * o, part.nx, part.nz, 0.1, 0.1, top + 0.12, top + 0.48);
    }
    out.fine = false;
  }
}

/** Projecting bay windows of Southsea and North End terraces: three glazed sides and a small lead roof. */
function bays(out: FacadeBuffer, b: Building, w: WallFrame, rgb: number, finish: number, tone: number, lamp: number, seed2: number): void {
  const uw = w.length / w.units;
  if (uw < 3.9) return;
  const window = houseWindow(uw);
  const two = w.floors >= 2 && (b.seed & 6) !== 0;
  const floorHeight = b.eaves / w.floors;
  const height = two ? floorHeight * 2 - 0.35 : floorHeight + 0.05;
  const half = Math.min(1.25, window.width / 2 + 0.3);
  const depth = 0.62;
  const splay = 0.42;
  const painted = seed2 % 3 > 0;
  for (let k = 0; k < w.units; k++) {
    const mirrored = (k + (b.seed & 1)) & 1;
    const u = k * uw + (mirrored ? uw - window.x : window.x);
    const px = (s: number, d: number) => w.ax + w.tx * (u + s) + w.nx * d;
    const pz = (s: number, d: number) => w.az + w.tz * (u + s) + w.nz * d;
    const S = [-half, -half + splay, half - splay, half];
    const D = [0, depth, depth, 0];
    // The same room number as the window that the bay replaces.
    out.look(STYLE.bay, b.seed, k, two ? 2 : 1, WALL.front, lamp, finish, seed2, painted ? 0xf0ede4 : rgb, painted ? 1 : tone);
    for (let i = 0; i < 3; i++) {
      const x0 = px(S[i]!, D[i]!), z0 = pz(S[i]!, D[i]!), x1 = px(S[i + 1]!, D[i + 1]!), z1 = pz(S[i + 1]!, D[i + 1]!);
      const l = Math.hypot(x1 - x0, z1 - z0);
      out.face(-(z1 - z0), 0, x1 - x0).size(l, height);
      out.quad(out.vertex(x0, b.base - 1, z0, 0, -1), out.vertex(x1, b.base - 1, z1, l, -1), out.vertex(x1, b.base + height, z1, l, height), out.vertex(x0, b.base + height, z0, 0, height));
    }
    // Small lead roof: front slope and two side slopes.
    out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.metal, seed2, 0x70757a, 1).size(1, 1);
    const y = b.base + height;
    const rise = y + 0.35;
    const inner = half - 0.35;
    const v = [
      out.face(w.nx * 0.5, 0.85, w.nz * 0.5).vertex(px(S[1]!, depth), y, pz(S[1]!, depth), 0, 0), out.vertex(px(S[2]!, depth), y, pz(S[2]!, depth), 1, 0),
      out.vertex(px(inner, 0), rise, pz(inner, 0), 1, 1), out.vertex(px(-inner, 0), rise, pz(-inner, 0), 0, 1),
    ];
    out.quad(v[0]!, v[1]!, v[2]!, v[3]!);
    out.face(w.nx * 0.3 - w.tx * 0.4, 0.85, w.nz * 0.3 - w.tz * 0.4);
    out.triangle(out.vertex(px(-half, 0), y, pz(-half, 0), 0, 0), out.vertex(px(S[1]!, depth), y, pz(S[1]!, depth), 1, 0), out.vertex(px(-inner, 0), rise, pz(-inner, 0), 0, 1));
    out.face(w.nx * 0.3 + w.tx * 0.4, 0.85, w.nz * 0.3 + w.tz * 0.4);
    out.triangle(out.vertex(px(S[2]!, depth), y, pz(S[2]!, depth), 0, 0), out.vertex(px(half, 0), y, pz(half, 0), 1, 0), out.vertex(px(inner, 0), rise, pz(inner, 0), 0, 1));
  }
}

const AWNING = [0x7f2f2c, 0x2f5a48, 0x2e4d6e, 0xd8c79a, 0x8c4a2b, 0x4a4a52, 0xb65b3a, 0x3f7a78];

function awnings(out: FacadeBuffer, b: Building, w: WallFrame, seed2: number): void {
  const uw = w.length / w.units;
  if (uw < 2.4) return;
  for (let k = 0; k < w.units; k++) {
    const r = hash2(b.seed + k * 11, seed2);
    if (r > 0.34) continue;
    const colour = AWNING[Math.floor(r * 100) % AWNING.length]!;
    const u0 = k * uw + 0.3, u1 = (k + 1) * uw - 0.3, width = u1 - u0;
    const y1 = b.base + 2.75, y0 = b.base + 2.25, depth = 1.35;
    const x = (u: number, d: number) => w.ax + w.tx * u + w.nx * d;
    const z = (u: number, d: number) => w.az + w.tz * u + w.nz * d;
    out.look(STYLE.awning, b.seed, 1, 1, 0, 90, FINISH.render, (seed2 + k) & 255, colour);
    out.face(w.nx * 0.35, 0.94, w.nz * 0.35).size(width, depth);
    out.quad(out.vertex(x(u0, depth), y0, z(u0, depth), 0, 0), out.vertex(x(u1, depth), y0, z(u1, depth), width, 0), out.vertex(x(u1, 0.02), y1, z(u1, 0.02), width, depth), out.vertex(x(u0, 0.02), y1, z(u0, 0.02), 0, depth));
    out.face(w.nx * 0.2, -0.97, w.nz * 0.2);
    out.quad(out.vertex(x(u0, 0.02), y1 - 0.03, z(u0, 0.02), 0, 0), out.vertex(x(u1, 0.02), y1 - 0.03, z(u1, 0.02), width, 0), out.vertex(x(u1, depth), y0 - 0.03, z(u1, depth), width, depth), out.vertex(x(u0, depth), y0 - 0.03, z(u0, depth), 0, depth));
    out.face(w.nx, 0, w.nz).size(width, 0.24);
    out.quad(out.vertex(x(u0, depth), y0 - 0.22, z(u0, depth), 0, 0), out.vertex(x(u1, depth), y0 - 0.22, z(u1, depth), width, 0), out.vertex(x(u1, depth), y0, z(u1, depth), width, 0.24), out.vertex(x(u0, depth), y0, z(u0, depth), 0, 0.24));
  }
}

const BALCONY = [0xdfe3e4, 0x7f9aa6, 0xc9c2b2, 0x5b6469];

function balconies(out: FacadeBuffer, b: Building, w: WallFrame, seed2: number, rgb: number, tone: number): void {
  if (w.units < 2 || w.units * w.floors > 420) return;
  const uw = w.length / w.units;
  const fh = b.eaves / w.floors;
  const half = uw * 0.46;
  const depth = 1.15;
  const panel = seed2 & 8 ? BALCONY[seed2 & 3]! : rgb;
  for (let k = 0; k < w.units; k++) {
    if (!hasBalcony(k, b.seed)) continue;
    const u = (k + 0.5) * uw;
    const x = (s: number, d: number) => w.ax + w.tx * (u + s) + w.nx * d;
    const z = (s: number, d: number) => w.az + w.tz * (u + s) + w.nz * d;
    const p0x = x(-half, 0), p0z = z(-half, 0), p1x = x(half, 0), p1z = z(half, 0);
    const f0x = x(-half, depth), f0z = z(-half, depth), f1x = x(half, depth), f1z = z(half, depth);
    for (let f = 1; f < w.floors; f++) {
      const y = b.base + f * fh;
      out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.concrete, seed2, 0xb9b6ae, tone).size(1, 1);
      out.face(0, 1, 0);
      out.quad(out.vertex(f0x, y, f0z, 0, 0), out.vertex(f1x, y, f1z, 1, 0), out.vertex(p1x, y, p1z, 1, 1), out.vertex(p0x, y, p0z, 0, 1));
      out.face(0, -1, 0);
      out.quad(out.vertex(p0x, y - 0.16, p0z, 0, 0), out.vertex(p1x, y - 0.16, p1z, 1, 0), out.vertex(f1x, y - 0.16, f1z, 1, 1), out.vertex(f0x, y - 0.16, f0z, 0, 1));
      out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.metal, seed2, panel, tone);
      const side = (qx: number, qz: number, rx: number, rz: number, mx: number, mz: number) => {
        const l = Math.hypot(rx - qx, rz - qz);
        out.face(mx, 0, mz).size(l, 1.2);
        out.quad(out.vertex(qx, y - 0.16, qz, 0, 0), out.vertex(rx, y - 0.16, rz, l, 0), out.vertex(rx, y + 1.02, rz, l, 1.2), out.vertex(qx, y + 1.02, qz, 0, 1.2));
      };
      side(f0x, f0z, f1x, f1z, w.nx, w.nz);
      side(p0x, p0z, f0x, f0z, -w.tx, -w.tz);
      side(f1x, f1z, p1x, p1z, w.tx, w.tz);
      // Inner face of the front panel, seen from above.
      out.fine = true;
      side(f1x, f1z, f0x, f0z, -w.nx, -w.nz);
      out.fine = false;
    }
  }
}

function dormer(out: FacadeBuffer, b: Building, part: RoofPart, eaves: number, front: [number, number], rgb: number, tone: number, seed2: number): void {
  const facing = front[0] * part.nx + front[1] * part.nz;
  if (Math.abs(facing) < 0.8 || part.hu < 2.8) return;
  const s = Math.sign(facing);
  const nx = part.nx * s;
  const nz = part.nz * s;
  const u = part.u + s * part.hu * 0.62;
  const x = u * part.nx - part.v * part.nz;
  const z = u * part.nz + part.v * part.nx;
  const h = roofHeight(part, x, z);
  const height = Math.min(1.35, part.rise - h + 0.2);
  if (height < 0.8) return;
  const depth = Math.min(part.hu * 0.6, (height / part.rise) * part.hu);
  const cx = x - (nx * depth) / 2;
  const cz = z - (nz * depth) / 2;
  out.look(STYLE.dormer, b.seed, 1, 1, WALL.front, 0, FINISH.render, seed2, seed2 & 16 ? 0xeeeae0 : rgb, tone);
  out.box(cx, cz, nz, -nx, 0.85, depth / 2, eaves + h - 0.3, eaves + h + height, false);
  out.look(STYLE.trim, b.seed, 0, 1, 0, 0, FINISH.metal, seed2, 0x5b6066, 1);
  const y = eaves + h + height;
  out.box(cx + nx * 0.08, cz + nz * 0.08, nz, -nx, 0.95, depth / 2 + 0.1, y - 0.02, y + 0.1);
}

/** Open roofs on posts: petrol stations, bus stations, market covers. */
function canopy(out: FacadeBuffer, b: Building): void {
  const p = b.ring;
  const n = p.length / 2;
  const y = b.base + Math.max(2.6, b.eaves);
  out.look(STYLE.trim, b.seed, 0, 1, 0, 60, FINISH.metal, b.seed, 0xd9dcdc, 0.95);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [nx, nz] = edgeNormal(p, i);
    const ax = p[i * 2]!, az = p[i * 2 + 1]!, bx = p[j * 2]!, bz = p[j * 2 + 1]!;
    const l = Math.hypot(bx - ax, bz - az);
    out.face(nx, 0, nz).size(l, 0.4);
    out.quad(out.vertex(ax, y - 0.4, az, 0, 0), out.vertex(bx, y - 0.4, bz, l, 0), out.vertex(bx, y, bz, l, 0.4), out.vertex(ax, y, az, 0, 0.4));
  }
  roofPlane(out, { poly: p, a: 0, b: 0, c: 0 }, y, b.part);
  // Underside, turned over.
  out.face(0, -1, 0);
  const base = out.count;
  for (let i = 0; i < p.length; i += 2) out.vertex(p[i]!, y - 0.4, p[i + 1]!, 0, 0);
  const t = triangulate(p);
  for (let i = 0; i < t.length; i += 3) out.triangle(base + t[i]!, base + t[i + 2]!, base + t[i + 1]!);
  const inner = offsetRing(p, () => -0.5);
  for (let i = 0; i < inner.length; i += 2) {
    if (insideRing(p, inner[i]!, inner[i + 1]!)) out.box(inner[i]!, inner[i + 1]!, 1, 0, 0.09, 0.09, b.base - 0.5, y - 0.38, false);
  }
}
