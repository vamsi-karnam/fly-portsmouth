/** Where the sea meets the land: the nearest piece of shore, what it is made of, and how strong the waves are there. */
import { GROUND, type GroundData } from '../core/city';

const CELL = 100;
const STEP = 25;

export type Shore = 'shingle' | 'sand' | 'wall' | 'mud';

export class CoastMap {
  readonly count: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  /** Unit vector towards the sea. */
  readonly seaX: Float32Array;
  readonly seaZ: Float32Array;
  /** 0 beach or natural, 1 wall or quay, 2 pier, 3 rocks. */
  readonly kind: Uint8Array;
  private readonly line: Uint16Array;
  private readonly open: Float32Array;
  private readonly cells = new Map<number, number[]>();

  constructor(ground: Pick<GroundData, 'coast' | 'coastKind'>) {
    const { start, xs, zs } = ground.coast;
    const px: number[] = [], pz: number[] = [], nx: number[] = [], nz: number[] = [], kind: number[] = [], line: number[] = [];
    for (let i = 0; i < start.length - 1; i++) {
      let left = STEP / 2;
      for (let k = start[i]!; k < start[i + 1]! - 1; k++) {
        const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!;
        const d = Math.hypot(dx, dz);
        if (d === 0) continue;
        for (; left <= d; left += STEP) {
          px.push(xs[k]! + (dx * left) / d);
          pz.push(zs[k]! + (dz * left) / d);
          // The land is on the left of the line, so the sea is on the right.
          nx.push(-dz / d);
          nz.push(dx / d);
          kind.push(ground.coastKind[i]!);
          line.push(i);
        }
        left -= d;
      }
    }
    this.count = px.length;
    this.x = Float32Array.from(px);
    this.z = Float32Array.from(pz);
    this.seaX = Float32Array.from(nx);
    this.seaZ = Float32Array.from(nz);
    this.kind = Uint8Array.from(kind);
    this.line = Uint16Array.from(line);
    this.open = new Float32Array(this.count).fill(-1);
    for (let i = 0; i < this.count; i++) {
      const key = this.key(Math.floor(this.x[i]! / CELL), Math.floor(this.z[i]! / CELL));
      const list = this.cells.get(key);
      if (list) list.push(i);
      else this.cells.set(key, [i]);
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 2048) * 4096 + cz + 2048;
  }

  /** Index of the nearest shore point within `reach`, or -1. */
  nearest(x: number, z: number, reach: number): number {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const rings = Math.ceil(reach / CELL);
    let best = -1;
    let least = reach * reach;
    for (let r = 0; r <= rings; r++) {
      // Everything in the next ring is further away than this.
      if (best >= 0 && least <= ((r - 1) * CELL) ** 2) break;
      for (let i = -r; i <= r; i++) {
        for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : Math.max(1, 2 * r)) {
          const list = this.cells.get(this.key(cx + i, cz + j));
          if (!list) continue;
          for (const k of list) {
            const d = (this.x[k]! - x) ** 2 + (this.z[k]! - z) ** 2;
            if (d < least) {
              least = d;
              best = k;
            }
          }
        }
      }
    }
    return best;
  }

  /** A shore point some metres further along the same line. */
  along(k: number, metres: number): number {
    const n = k + Math.round(metres / STEP);
    return n >= 0 && n < this.count && this.line[n] === this.line[k] ? n : k;
  }

  /** 0 to 1: how much open water lies in front of this shore. Long open water makes big waves. */
  exposure(k: number, isWater: (x: number, z: number) => boolean): number {
    const known = this.open[k]!;
    if (known >= 0) return known;
    let sum = 0;
    for (const turn of [-0.6, 0, 0.6]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      const dx = this.seaX[k]! * c - this.seaZ[k]! * s, dz = this.seaX[k]! * s + this.seaZ[k]! * c;
      let d = 60;
      while (d < 2400 && isWater(this.x[k]! + dx * d, this.z[k]! + dz * d)) d += 120;
      sum += d / 2400;
    }
    return (this.open[k] = Math.min(1, sum / 3));
  }

  shore(k: number, groundType: (x: number, z: number) => number): Shore {
    const kind = this.kind[k]!;
    if (kind === 1 || kind === 2) return 'wall';
    for (const d of [-8, 6, -20, 18]) {
      const type = groundType(this.x[k]! + this.seaX[k]! * d, this.z[k]! + this.seaZ[k]! * d);
      if (type === GROUND.shingle) return 'shingle';
      if (type === GROUND.sand) return 'sand';
      if (type === GROUND.mud || type === GROUND.saltmarsh) return 'mud';
    }
    return kind === 3 ? 'wall' : 'shingle';
  }
}
