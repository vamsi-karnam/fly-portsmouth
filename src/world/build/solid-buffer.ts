/** Growing vertex store for plain coloured geometry: street furniture, walls, bridges. The alpha of the colour is glow at night. */
import { boxOf } from './box';

export interface SolidMesh {
  position: Float32Array;
  normal: Int8Array;
  colour: Uint8Array;
  index: Uint32Array;
  /** From here on the list holds the smallest things. They are drawn only from close by. */
  fine: number;
  /** See boxOf(). */
  box: number[];
  yMin: number;
  yMax: number;
}

/** Surfaces that the material draws by itself, as small values in the place of the glow. No lamp is that weak. */
export const PATTERN = { none: 0, brick: 1, boards: 2, leaves: 3, felt: 4 } as const;

export class SolidBuffer {
  count = 0;
  private position = new Float32Array(3 * 2048);
  private normal = new Int8Array(4 * 2048);
  private colour = new Uint8Array(4 * 2048);
  private index = new Uint32Array(3 * 4096);
  private used = 0;
  private yMin = Infinity;
  private yMax = -Infinity;
  private readonly c = new Uint8Array(4);
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;
  private scale = 1;

  /** Local frame of the next shapes: x = right, y = up, -z = forward (heading "yaw", 0 = north, clockwise). */
  at(x: number, y: number, z: number, yaw = 0, scale = 1): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.scale = scale;
    return this;
  }

  /** Colour, and light that it gives at night (0 to 1). */
  paint(rgb: number, glow = 0, tone = 1): this {
    this.c[0] = Math.min(255, (rgb >> 16) * tone);
    this.c[1] = Math.min(255, ((rgb >> 8) & 255) * tone);
    this.c[2] = Math.min(255, (rgb & 255) * tone);
    this.c[3] = Math.round(glow * 255);
    return this;
  }

  /** Bricks, boards or leaves on the next shapes. */
  pattern(kind: number): this {
    this.c[3] = kind;
    return this;
  }

  get triangles(): number {
    return this.used / 3;
  }

  /** The shapes from here on are small things for the closest range. */
  startFine(): void {
    this.fine = this.used;
  }
  private fine = -1;

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const k = this.count++;
    if (k * 3 >= this.position.length) this.grow();
    const px = this.ox + (x * this.cos - z * this.sin) * this.scale;
    const pz = this.oz + (x * this.sin + z * this.cos) * this.scale;
    const py = this.oy + y * this.scale;
    this.position[k * 3] = px;
    this.position[k * 3 + 1] = py;
    this.position[k * 3 + 2] = pz;
    const l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    this.normal[k * 4] = (nx * this.cos - nz * this.sin) * l;
    this.normal[k * 4 + 1] = ny * l;
    this.normal[k * 4 + 2] = (nx * this.sin + nz * this.cos) * l;
    for (let i = 0; i < 4; i++) this.colour[k * 4 + i] = this.c[i]!;
    if (py < this.yMin) this.yMin = py;
    if (py > this.yMax) this.yMax = py;
    return k;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.used + 3 > this.index.length) {
      const next = new Uint32Array(this.index.length * 2);
      next.set(this.index);
      this.index = next;
    }
    this.index[this.used++] = a;
    this.index[this.used++] = b;
    this.index[this.used++] = c;
  }

  /** Flat quad, corners counter-clockwise when seen from the front. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]): void {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!;
    const vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
    const i = this.vertex(a[0]!, a[1]!, a[2]!, ...n);
    this.vertex(b[0]!, b[1]!, b[2]!, ...n);
    this.vertex(c[0]!, c[1]!, c[2]!, ...n);
    this.vertex(d[0]!, d[1]!, d[2]!, ...n);
    this.triangle(i, i + 1, i + 2);
    this.triangle(i, i + 2, i + 3);
  }

  /** Box from its middle and full size. The bottom is left out unless asked for. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false): this {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }

  /** Upright prism or cone with smooth sides. */
  tube(x: number, z: number, y0: number, y1: number, r0: number, r1: number, sides = 6, cap = true): this {
    const first = this.count;
    const slope = (r0 - r1) / (y1 - y0 || 1);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      this.vertex(x + c * r0, y0, z + s * r0, c, slope, s);
      this.vertex(x + c * r1, y1, z + s * r1, c, slope, s);
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      this.triangle(k, k + 1, k + 2);
      this.triangle(k + 1, k + 3, k + 2);
    }
    if (cap && r1 > 0.01) {
      const top = this.count;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        this.vertex(x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1, 0, 1, 0);
      }
      for (let i = 1; i + 1 < sides; i++) this.triangle(top, top + i + 1, top + i);
    }
    return this;
  }

  /** Thin bar between two points, with a square section. */
  bar(ax: number, ay: number, az: number, bx: number, by: number, bz: number, half: number): this {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    // Any direction that is not parallel to the bar gives a frame.
    const [ux, uy, uz] = Math.abs(dy / l) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let px = dy * uz - dz * uy, py = dz * ux - dx * uz, pz = dx * uy - dy * ux;
    const pl = half / (Math.hypot(px, py, pz) || 1);
    px *= pl; py *= pl; pz *= pl;
    const qx = (dy * pz - dz * py) / l, qy = (dz * px - dx * pz) / l, qz = (dx * py - dy * px) / l;
    const corner = (s: number, t: number, end: boolean) => [(end ? bx : ax) + px * s + qx * t, (end ? by : ay) + py * s + qy * t, (end ? bz : az) + pz * s + qz * t];
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
    for (let i = 0; i < 4; i++) {
      const [s0, t0] = ring[i]!;
      const [s1, t1] = ring[(i + 1) % 4]!;
      this.quad(corner(s0, t0, false), corner(s0, t0, true), corner(s1, t1, true), corner(s1, t1, false));
    }
    return this;
  }

  private grow(): void {
    const p = new Float32Array(this.position.length * 2);
    p.set(this.position);
    this.position = p;
    const n = new Int8Array(this.normal.length * 2);
    n.set(this.normal);
    this.normal = n;
    const c = new Uint8Array(this.colour.length * 2);
    c.set(this.colour);
    this.colour = c;
  }

  build(): SolidMesh {
    const n = this.count;
    return {
      position: this.position.slice(0, n * 3), normal: this.normal.slice(0, n * 4), colour: this.colour.slice(0, n * 4),
      index: this.index.slice(0, this.used), fine: this.fine < 0 ? this.used : this.fine, box: boxOf(this.position, 0, n),
      yMin: n ? this.yMin : 0, yMax: n ? this.yMax : 0,
    };
  }
}
