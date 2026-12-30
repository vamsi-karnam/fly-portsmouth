/** Height, surface and collision queries on the static city. No rendering here. */
import { Vector3 } from 'three';
import { REGION_SIZE, type CityStore, type RegionData } from '../core/city';
import type { SurfaceHit, WorldQuery } from '../core/contracts';

const CELL = 25;

interface Footprint {
  region: RegionData;
  index: number;
}

/** A solid added by hand-made landmarks: a vertical prism with a flat or sloped top. */
export interface Solid {
  /** Closed outline, game frame. */
  xs: ArrayLike<number>;
  zs: ArrayLike<number>;
  bottom: number;
  top: number;
  label?: string;
}

const insideRing = (xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number, x: number, z: number): boolean => {
  let inside = false;
  for (let i = from, j = to - 1; i < to; j = i++) {
    const zi = zs[i]!;
    const zj = zs[j]!;
    if (zi > z !== zj > z && x < ((xs[j]! - xs[i]!) * (z - zi)) / (zj - zi) + xs[i]!) inside = !inside;
  }
  return inside;
};

const cellKey = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);

export class CityQuery implements WorldQuery {
  ready = false;
  private readonly cells = new Map<number, Footprint[]>();
  private readonly solids = new Map<number, Solid[]>();
  private readonly hit: SurfaceHit = { y: 0, kind: 'ground' };
  /** Sea level now, set by the world system each frame. */
  seaLevel = 0;
  /** Set by the ground painter when it has a land-use raster. */
  groundTypeAt: ((x: number, z: number) => number) | null = null;
  isWaterAt: ((x: number, z: number) => boolean) | null = null;

  constructor(private readonly city: CityStore) {}

  addRegion(region: RegionData): void {
    const { start, xs, zs } = region.rings;
    for (let index = 0; index < region.count; index++) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = start[index]!; k < start[index + 1]!; k++) {
        x0 = Math.min(x0, xs[k]!); x1 = Math.max(x1, xs[k]!);
        z0 = Math.min(z0, zs[k]!); z1 = Math.max(z1, zs[k]!);
      }
      this.spread(this.cells, x0 - 1, x1 + 1, z0 - 1, z1 + 1, { region, index });
    }
  }

  addSolid(solid: Solid): void {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < solid.xs.length; k++) {
      x0 = Math.min(x0, solid.xs[k]!); x1 = Math.max(x1, solid.xs[k]!);
      z0 = Math.min(z0, solid.zs[k]!); z1 = Math.max(z1, solid.zs[k]!);
    }
    this.spread(this.solids, x0 - 1, x1 + 1, z0 - 1, z1 + 1, solid);
  }

  private spread<T>(map: Map<number, T[]>, x0: number, x1: number, z0: number, z1: number, item: T): void {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const key = cellKey(cx, cz);
        const list = map.get(key);
        if (list) list.push(item);
        else map.set(key, [item]);
      }
    }
  }

  groundHeight(x: number, z: number): number {
    const t = this.city.terrain;
    const fx = (x - t.x0) / t.step;
    const fz = (z - t.z0) / t.step;
    if (fx < 0 || fz < 0 || fx >= t.nx - 1 || fz >= t.nz - 1) return this.farHeight(x, z);
    return bilinear(t.h, t.nx, fx, fz);
  }

  private farHeight(x: number, z: number): number {
    const t = this.city.terrain.far;
    const fx = Math.min(t.nx - 1.001, Math.max(0, (x - t.x0) / t.step));
    const fz = Math.min(t.nz - 1.001, Math.max(0, (z - t.z0) / t.step));
    return bilinear(t.h, t.nx, fx, fz);
  }

  isWater(x: number, z: number): boolean {
    return this.isWaterAt ? this.isWaterAt(x, z) : this.groundHeight(x, z) < this.seaLevel;
  }

  groundType(x: number, z: number): number {
    return this.groundTypeAt?.(x, z) ?? 1;
  }

  /** Roof height above a point inside a footprint, including the slope of simple roofs. */
  private roofHeight(region: RegionData, index: number, x: number, z: number): number {
    const walls = region.base[index]! + region.eaves[index]!;
    const rise = region.rise[index]!;
    if (rise < 0.2) return walls;
    const { start, xs, zs } = region.rings;
    const angle = region.ridge[index]!;
    // Distance across the ridge, relative to the half width of the building.
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    let min = Infinity;
    let max = -Infinity;
    for (let k = start[index]!; k < start[index + 1]!; k++) {
      const d = xs[k]! * nx + zs[k]! * nz;
      min = Math.min(min, d);
      max = Math.max(max, d);
    }
    const half = (max - min) / 2 || 1;
    const off = Math.abs(x * nx + z * nz - (min + max) / 2) / half;
    return walls + rise * Math.max(0, 1 - off);
  }

  surface(x: number, z: number, maxY = Infinity): SurfaceHit {
    const hit = this.hit;
    const ground = this.groundHeight(x, z);
    hit.label = undefined;
    if (ground < this.seaLevel && this.isWater(x, z)) {
      hit.y = this.seaLevel;
      hit.kind = 'water';
    } else {
      hit.y = ground;
      hit.kind = 'ground';
    }
    const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    for (const f of this.cells.get(key) ?? []) {
      const { start, xs, zs } = f.region.rings;
      if (!insideRing(xs, zs, start[f.index]!, start[f.index + 1]!, x, z)) continue;
      const y = this.roofHeight(f.region, f.index, x, z);
      if (y <= maxY && y > hit.y) {
        hit.y = y;
        hit.kind = 'roof';
      }
    }
    for (const s of this.solids.get(key) ?? []) {
      if (s.top <= maxY && s.top > hit.y && insideRing(s.xs, s.zs, 0, s.xs.length, x, z)) {
        hit.y = s.top;
        hit.kind = 'roof';
        hit.label = s.label;
      }
    }
    return hit;
  }

  collide(pos: Vector3, radius: number, outNormal: Vector3): boolean {
    let contact = false;
    outNormal.set(0, 0, 0);
    const key = cellKey(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL));
    for (const f of this.cells.get(key) ?? []) {
      const base = f.region.base[f.index]!;
      const { start, xs, zs } = f.region.rings;
      const from = start[f.index]!;
      const to = start[f.index + 1]!;
      const top = base + f.region.eaves[f.index]! + f.region.rise[f.index]!;
      if (pos.y - radius > top || pos.y + radius < base - 2) continue;
      if (this.pushOut(pos, radius, xs, zs, from, to, () => this.roofHeight(f.region, f.index, pos.x, pos.z), outNormal)) contact = true;
    }
    for (const s of this.solids.get(key) ?? []) {
      if (pos.y - radius > s.top || pos.y + radius < s.bottom) continue;
      if (this.pushOut(pos, radius, s.xs, s.zs, 0, s.xs.length, () => s.top, outNormal)) contact = true;
    }
    const floor = Math.max(this.groundHeight(pos.x, pos.z), this.isWater(pos.x, pos.z) ? this.seaLevel : -Infinity) + radius;
    if (pos.y < floor) {
      pos.y = floor;
      outNormal.y += 1;
      contact = true;
    }
    if (contact && outNormal.lengthSq() > 0) outNormal.normalize();
    return contact;
  }

  private pushOut(
    pos: Vector3, radius: number, xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number,
    roof: () => number, outNormal: Vector3,
  ): boolean {
    let best = Infinity;
    let bx = 0;
    let bz = 0;
    for (let i = from, j = to - 1; i < to; j = i++) {
      const ax = xs[j]!, az = zs[j]!;
      const ex = xs[i]! - ax, ez = zs[i]! - az;
      const t = Math.min(1, Math.max(0, ((pos.x - ax) * ex + (pos.z - az) * ez) / (ex * ex + ez * ez || 1)));
      const dx = pos.x - (ax + ex * t);
      const dz = pos.z - (az + ez * t);
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bx = dx;
        bz = dz;
      }
    }
    const distance = Math.sqrt(best);
    const inside = insideRing(xs, zs, from, to, pos.x, pos.z);
    if (!inside && distance >= radius) return false;
    const y = inside ? roof() : Infinity;
    // Near the top of the roof, stand on it. Otherwise slide along the wall.
    const below = y + radius - pos.y;
    if (inside && below <= 0) return false;
    if (inside && below < distance + radius) {
      pos.y = y + radius;
      outNormal.y += 1;
      return true;
    }
    if (!inside) {
      const top = this.solidTop(xs, from, to, roof);
      if (pos.y > top) return false;
    }
    const push = inside ? distance + radius : radius - distance;
    const scale = (inside ? -1 : 1) / (distance || 1);
    pos.x += bx * scale * push;
    pos.z += bz * scale * push;
    outNormal.x += bx * scale;
    outNormal.z += bz * scale;
    return true;
  }

  private solidTop(_xs: ArrayLike<number>, _from: number, _to: number, roof: () => number): number {
    return roof();
  }

  boundaryDistance(x: number, z: number): number {
    const { xs, zs } = this.city.ground.boundary;
    let best = Infinity;
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
      const ax = xs[j]!, az = zs[j]!;
      const ex = xs[i]! - ax, ez = zs[i]! - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      best = Math.min(best, (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
    }
    const distance = Math.sqrt(best);
    return insideRing(xs, zs, 0, xs.length, x, z) ? distance : -distance;
  }
}

function bilinear(h: Float32Array, nx: number, fx: number, fz: number): number {
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const k = iz * nx + ix;
  return (h[k]! * (1 - tx) + h[k + 1]! * tx) * (1 - tz) + (h[k + nx]! * (1 - tx) + h[k + nx + 1]! * tx) * tz;
}

export const regionOf = (v: number) => Math.floor(v / REGION_SIZE);
