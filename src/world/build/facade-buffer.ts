/** Growing vertex store for meshes with the facade shader. */
import { boxOf } from './box';

/** Wall coordinates are stored in steps of 2 cm. */
export const UV_SCALE = 50;

export interface FacadeMesh {
  position: Float32Array;
  normal: Int8Array;
  /** u, v along the wall, wall width, wall height (2 cm steps). */
  place: Int16Array;
  /** style, seed, units, floors. */
  style: Uint8Array;
  /** wall flags, street light, finish, second seed. */
  option: Uint8Array;
  colour: Uint8Array;
  index: Uint32Array;
  /** Three numbers for each part of the mesh: first index, first index of its smallest shapes, and end. */
  parts: number[];
  /** Six numbers for each part, see boxOf(). */
  boxes: number[];
}

type Store = Float32Array | Int8Array | Int16Array | Uint8Array | Uint32Array;

const twice = <T extends Store>(old: T): T => {
  const next = new (old.constructor as new (n: number) => T)(old.length * 2);
  next.set(old as never);
  return next;
};

export class FacadeBuffer {
  count = 0;
  private position = new Float32Array(3 * 4096);
  private normal = new Int8Array(4 * 4096);
  private place = new Int16Array(4 * 4096);
  private style = new Uint8Array(4 * 4096);
  private option = new Uint8Array(4 * 4096);
  private colour = new Uint8Array(4 * 4096);
  private index = new Uint32Array(3 * 4096);
  private used = 0;
  /** True while shapes are added that can be seen only from close by: chimney pots, copings, small vents. */
  fine = false;
  private readonly small: number[] = [];
  private readonly parts: number[] = [];
  private readonly boxes: number[] = [];
  /** Points before this one belong to a part that has ended. */
  private boxed = 0;
  private readonly n = new Int8Array(4);
  private readonly s = new Uint8Array(4);
  private readonly o = new Uint8Array(4);
  private readonly c = new Uint8Array(4);
  private w = 0;
  private h = 0;

  /** Sets the normal of the next vertices. */
  face(nx: number, ny: number, nz: number): this {
    const l = 127 / (Math.hypot(nx, ny, nz) || 1);
    this.n[0] = Math.round(nx * l);
    this.n[1] = Math.round(ny * l);
    this.n[2] = Math.round(nz * l);
    return this;
  }

  /** Sets the drawing style of the next vertices. */
  look(style: number, seed: number, units: number, floors: number, flags: number, lamp: number, finish: number, seed2: number, rgb: number, tone = 1): this {
    this.s.set([style, seed, units, floors]);
    this.o.set([flags, lamp, finish, seed2]);
    this.c.set([Math.min(255, (rgb >> 16) * tone), Math.min(255, ((rgb >> 8) & 255) * tone), Math.min(255, (rgb & 255) * tone), 255]);
    return this;
  }

  size(width: number, height: number): this {
    this.w = Math.min(32767, Math.round(width * UV_SCALE));
    this.h = Math.min(32767, Math.round(height * UV_SCALE));
    return this;
  }

  vertex(x: number, y: number, z: number, u: number, v: number): number {
    const k = this.count++;
    if (k * 3 >= this.position.length) this.grow();
    this.position[k * 3] = x;
    this.position[k * 3 + 1] = y;
    this.position[k * 3 + 2] = z;
    const q = k * 4;
    this.place[q] = Math.max(-32768, Math.min(32767, Math.round(u * UV_SCALE)));
    this.place[q + 1] = Math.max(-32768, Math.min(32767, Math.round(v * UV_SCALE)));
    this.place[q + 2] = this.w;
    this.place[q + 3] = this.h;
    this.normal.set(this.n, q);
    this.style.set(this.s, q);
    this.option.set(this.o, q);
    this.colour.set(this.c, q);
    return k;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.fine) {
      this.small.push(a, b, c);
      return;
    }
    this.add(a, b, c);
  }

  private add(a: number, b: number, c: number): void {
    if (this.used + 3 > this.index.length) this.index = twice(this.index);
    this.index[this.used++] = a;
    this.index[this.used++] = b;
    this.index[this.used++] = c;
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.triangle(a, b, c);
    this.triangle(a, c, d);
  }

  /** Ends a part of the mesh. The next triangles belong to a new one. */
  part(): void {
    const { small } = this;
    this.parts.push(this.parts[this.parts.length - 1] ?? 0, this.used);
    for (let k = 0; k < small.length; k += 3) this.add(small[k]!, small[k + 1]!, small[k + 2]!);
    small.length = 0;
    this.parts.push(this.used);
    this.boxes.push(...boxOf(this.position, this.boxed, this.count));
    this.boxed = this.count;
  }

  private grow(): void {
    this.position = twice(this.position);
    this.normal = twice(this.normal);
    this.place = twice(this.place);
    this.style = twice(this.style);
    this.option = twice(this.option);
    this.colour = twice(this.colour);
  }

  /** Box that stands at (x, z). (ax, az) is its length direction. There is no bottom face. */
  box(x: number, z: number, ax: number, az: number, halfLength: number, halfWidth: number, y0: number, y1: number, top = true): void {
    const bx = -az;
    const bz = ax;
    const px: number[] = [];
    const pz: number[] = [];
    for (const [s, t] of CORNERS) {
      px.push(x + ax * halfLength * s + bx * halfWidth * t);
      pz.push(z + az * halfLength * s + bz * halfWidth * t);
    }
    const height = y1 - y0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      const length = i & 1 ? halfWidth * 2 : halfLength * 2;
      const s = i < 2 ? 1 : -1;
      if (i & 1) this.face(ax * s, 0, az * s);
      else this.face(bx * s, 0, bz * s);
      this.size(length, height);
      this.quad(
        this.vertex(px[i]!, y0, pz[i]!, 0, 0), this.vertex(px[j]!, y0, pz[j]!, length, 0),
        this.vertex(px[j]!, y1, pz[j]!, length, height), this.vertex(px[i]!, y1, pz[i]!, 0, height),
      );
    }
    if (!top) return;
    this.face(0, 1, 0).size(halfLength * 2, halfWidth * 2);
    this.quad(
      this.vertex(px[0]!, y1, pz[0]!, 0, 0), this.vertex(px[1]!, y1, pz[1]!, halfLength * 2, 0),
      this.vertex(px[2]!, y1, pz[2]!, halfLength * 2, halfWidth * 2), this.vertex(px[3]!, y1, pz[3]!, 0, halfWidth * 2),
    );
  }

  build(): FacadeMesh {
    if ((this.parts[this.parts.length - 1] ?? 0) < this.used || this.small.length || !this.parts.length) this.part();
    const n = this.count;
    return {
      position: this.position.slice(0, n * 3), normal: this.normal.slice(0, n * 4), place: this.place.slice(0, n * 4),
      style: this.style.slice(0, n * 4), option: this.option.slice(0, n * 4), colour: this.colour.slice(0, n * 4),
      index: this.index.slice(0, this.used), parts: this.parts, boxes: this.boxes,
    };
  }
}

const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
