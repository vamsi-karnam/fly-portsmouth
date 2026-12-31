/** Walls that stop people on foot: houses and the solids of the landmarks. No rendering here. */

/** One outline from xs[from], zs[from] to xs[to - 1], zs[to - 1]. "bay" = metres that its first wall stands out with bay windows. */
export type Outline = (xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number, bottom: number, top: number, bay: number) => void;

/** The part of the world that this needs. */
export interface Outlines {
  /** All outlines within one metre of the line from a to b, and perhaps some more. */
  outlines(ax: number, az: number, bx: number, bz: number, visit: Outline): void;
  /** Goes up when the world gets more of them. */
  readonly built: number;
}

/** Feet can step over this, and a head fits below that, metres. */
const STEP = 0.6, HEAD = 1.8;

export class Walls {
  /** After gap(): the direction away from the nearest wall. */
  nx = 0;
  nz = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private bx = 0;
  private bz = 0;
  private room = 0;
  private best = 0;
  private hit = false;

  constructor(private readonly world: Outlines) {}

  get built(): number {
    return this.world.built;
  }

  /** Distance to the nearest wall for feet at height y, at most 1. Negative inside a building. */
  gap(x: number, y: number, z: number): number {
    this.x = x;
    this.y = y;
    this.z = z;
    this.best = 1;
    this.nx = this.nz = 0;
    this.world.outlines(x, z, x, z, this.measure);
    return this.best;
  }

  private readonly measure: Outline = (xs, zs, from, to, bottom, top, bay) => {
    const { x, y, z } = this;
    if (top <= y + STEP || bottom >= y + HEAD) return;
    let ax = xs[to - 1]!, az = zs[to - 1]!, inside = false, least = Infinity, nx = 0, nz = 0;
    const [sx, sz] = bay ? shift(xs, zs, from, bay) : NONE;
    for (let i = from; i < to; i++) {
      const front = i < from + 2;
      const bx = xs[i]! + (front ? sx : 0), bz = zs[i]! + (front ? sz : 0), ex = bx - ax, ez = bz - az;
      if (bz > z !== az > z && x < (ex * (z - bz)) / ez + bx) inside = !inside;
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      const dx = x - ax - ex * t, dz = z - az - ez * t, d = dx * dx + dz * dz;
      if (d < least) {
        least = d;
        // On the line itself the way out is to the right of it: outlines run counter-clockwise.
        nx = d > 1e-8 ? dx : -ez;
        nz = d > 1e-8 ? dz : ex;
      }
      ax = bx;
      az = bz;
    }
    const gap = inside ? -Math.sqrt(least) : Math.sqrt(least);
    if (gap >= this.best) return;
    this.best = gap;
    const l = Math.hypot(nx, nz) * (inside && least > 1e-8 ? -1 : 1) || 1;
    this.nx = nx / l;
    this.nz = nz / l;
  };

  /** True when somebody can walk straight from a to b and keeps "room" metres from every wall. */
  clear(ax: number, az: number, bx: number, bz: number, y: number, room: number): boolean {
    this.hit = false;
    this.x = ax;
    this.y = y;
    this.z = az;
    this.bx = bx;
    this.bz = bz;
    this.room = room * room;
    this.world.outlines(ax, az, bx, bz, this.touch);
    return !this.hit;
  }

  private readonly touch: Outline = (xs, zs, from, to, bottom, top, bay) => {
    const { x, y, z, room } = this;
    if (this.hit || top <= y + STEP || bottom >= y + HEAD) return;
    const dx = this.bx - x, dz = this.bz - z, ll = dx * dx + dz * dz || 1;
    let ax = xs[to - 1]!, az = zs[to - 1]!, inside = false;
    const [sx, sz] = bay ? shift(xs, zs, from, bay) : NONE;
    for (let i = from; i < to; i++) {
      const front = i < from + 2;
      const cx = xs[i]! + (front ? sx : 0), cz = zs[i]! + (front ? sz : 0), ex = cx - ax, ez = cz - az, l2 = ex * ex + ez * ez || 1;
      if (cz > z !== az > z && x < (ex * (z - cz)) / ez + cx) inside = !inside;
      // The two lines cross, or an end of one is too close to the other.
      const det = dx * ez - dz * ex, u = ((ax - x) * ez - (az - z) * ex) / det, v = ((ax - x) * dz - (az - z) * dx) / det;
      if ((det && u >= 0 && u <= 1 && v >= 0 && v <= 1)
        || near(x - ax, z - az, ex, ez, l2) < room || near(this.bx - ax, this.bz - az, ex, ez, l2) < room || near(ax - x, az - z, dx, dz, ll) < room) {
        this.hit = true;
        return;
      }
      ax = cx;
      az = cz;
    }
    this.hit = inside;
  };
}

const NONE = [0, 0] as const;

/** Squared distance from a point to a line from the origin along e. */
function near(px: number, pz: number, ex: number, ez: number, l2: number): number {
  const t = Math.min(1, Math.max(0, (px * ex + pz * ez) / l2));
  return (px - ex * t) ** 2 + (pz - ez * t) ** 2;
}

function shift(xs: ArrayLike<number>, zs: ArrayLike<number>, i: number, by: number): readonly [number, number] {
  const ex = xs[i + 1]! - xs[i]!, ez = zs[i + 1]! - zs[i]!, l = Math.hypot(ex, ez) || 1;
  return [(-ez / l) * by, (ex / l) * by];
}
