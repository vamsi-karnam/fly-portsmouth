/**
 * Small modelling kit for vehicles, people, birds and boats. Everything is made from a few hundred triangles with
 * colours in the corners. Two numbers in each corner tell the shader more: the ROLE says where the colour comes from
 * and whether it shines, the BONE says how the corner moves.
 *
 * Local axes: x = right, y = up, -z = forward.
 */
import { BufferAttribute, BufferGeometry } from 'three';

export const ROLE = {
  plain: 0, paint: 1, second: 2, skin: 3, hair: 4, glass: 5, head: 6, tail: 7, left: 8, right: 9, cabin: 10, beacon: 11, sign: 12, chrome: 13, cloth: 14,
} as const;

export const BONE = {
  none: 0, wheel: 1, steered: 2, pedalL: 3, pedalR: 4, driver: 5,
  torso: 6, neck: 7, armL: 8, foreL: 9, armR: 10, foreR: 11, thighL: 12, shinL: 13, thighR: 14, shinR: 15,
  swing0: 16, swing1: 17, swing2: 18, swing3: 19, wingL: 20, tipL: 21, wingR: 22, tipR: 23,
} as const;

type V = readonly [number, number, number];

export class Shape {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly tint: number[] = [];
  /** role, bone, pivot y, pivot z */
  readonly part: number[] = [];
  readonly index: number[] = [];
  /** Corners that are drawn after all others: glass over the inside of a car. */
  private readonly late: number[] = [];
  private r = 1;
  private g = 1;
  private b = 1;
  private p = 0;
  private bo = 0;
  private py = 0;
  private pz = 0;
  /** Distance of a steered wheel or a wing root from the middle, 0 to 2.55 m. It travels in the alpha of the colour. */
  private px = 0;
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private rx = 0;
  private flip = 1;

  /** Colour of the next shapes, and what they are. */
  ink(rgb: number, role: number = ROLE.plain): this {
    this.r = (rgb >> 16) & 255;
    this.g = (rgb >> 8) & 255;
    this.b = rgb & 255;
    this.p = role;
    return this;
  }
  /** How the next shapes move, and the turning point for wheels, wings and tails. */
  bone(id: number, y = 0, z = 0, x = 0): this {
    this.bo = id;
    this.px = x;
    this.py = y;
    this.pz = z;
    return this;
  }
  /** Moves and tilts (around x) the next shapes. */
  at(x: number, y: number, z: number, tilt = 0): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.rx = tilt;
    return this;
  }
  /** Draws a part twice, on the right and on the left side. */
  both(draw: (s: Shape, side: 1 | -1) => void): this {
    draw(this, 1);
    this.flip = -1;
    draw(this, -1);
    this.flip = 1;
    return this;
  }

  get count(): number {
    return this.position.length / 3;
  }

  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const c = Math.cos(this.rx), s = Math.sin(this.rx);
    this.position.push((x + this.ox) * this.flip, y * c - z * s + this.oy, y * s + z * c + this.oz);
    const l = Math.hypot(nx, ny, nz) || 1;
    this.normal.push((nx / l) * this.flip, (ny * c - nz * s) / l, (ny * s + nz * c) / l);
    this.tint.push(this.r, this.g, this.b, Math.round(this.px * 100));
    this.part.push(this.p, this.bo, this.py, this.pz);
    return this.count - 1;
  }

  triangle(a: number, b: number, c: number): void {
    const list = this.p === ROLE.glass ? this.late : this.index;
    if (this.flip > 0) list.push(a, b, c);
    else list.push(a, c, b);
  }

  /** Flat quad, corners counter-clockwise when seen from outside. */
  quad(a: V, b: V, c: V, d: V): this {
    const n = cross(a, b, d);
    const i = this.corner(...a, ...n);
    this.corner(...b, ...n);
    this.corner(...c, ...n);
    this.corner(...d, ...n);
    this.triangle(i, i + 1, i + 2);
    this.triangle(i, i + 2, i + 3);
    return this;
  }

  poly(points: readonly V[]): this {
    const n = cross(points[0]!, points[1]!, points[points.length - 1]!);
    const i = this.count;
    for (const p of points) this.corner(...p, ...n);
    for (let k = 1; k + 1 < points.length; k++) this.triangle(i, i + k, i + k + 1);
    return this;
  }

  /** Box from its middle and its size. "taper" makes the top smaller. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, taper = 1): this {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    const [u0, u1, v0, v1] = [x - (w / 2) * taper, x + (w / 2) * taper, z - (d / 2) * taper, z + (d / 2) * taper];
    this.quad([x0, y0, z1], [x1, y0, z1], [u1, y1, v1], [u0, y1, v1]);
    this.quad([x1, y0, z0], [x0, y0, z0], [u0, y1, v0], [u1, y1, v0]);
    this.quad([x1, y0, z1], [x1, y0, z0], [u1, y1, v0], [u1, y1, v1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [u0, y1, v1], [u0, y1, v0]);
    this.quad([u0, y1, v1], [u1, y1, v1], [u1, y1, v0], [u0, y1, v0]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }

  /** Bar with a square or round section between two points. */
  bar(a: V, b: V, r0: number, r1 = r0, sides = 4): this {
    const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d) || 1;
    const up: V = Math.abs(d[1] / l) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = unit([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]);
    const v = unit([d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]);
    const first = this.count;
    for (let i = 0; i <= sides; i++) {
      const t = ((i + 0.5) / sides) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const n: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      this.corner(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, ...n);
      this.corner(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, ...n);
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      this.triangle(k, k + 3, k + 1);
      this.triangle(k, k + 2, k + 3);
    }
    // Close thick ends; nobody sees the ends of thin bars.
    for (const [p, r, look] of [[a, r0, -1], [b, r1, 1]] as const) {
      if (r < 0.03) continue;
      const c = this.count;
      for (let i = 0; i < sides; i++) {
        const t = ((i + 0.5) / sides) * Math.PI * 2, co = Math.cos(t) * r, si = Math.sin(t) * r;
        this.corner(p[0] + u[0] * co + v[0] * si, p[1] + u[1] * co + v[1] * si, p[2] + u[2] * co + v[2] * si, (d[0] / l) * look, (d[1] / l) * look, (d[2] / l) * look);
      }
      for (let i = 1; i + 1 < sides; i++) {
        if (look < 0) this.triangle(c, c + i + 1, c + i);
        else this.triangle(c, c + i, c + i + 1);
      }
    }
    return this;
  }

  /**
   * Skin over cross sections: rings with the same number of points, front to back, each ring clockwise when seen from
   * the front (from the right side over the top to the left). Normals are smooth, with a crease where the angle is large.
   */
  loft(rings: readonly (readonly V[])[], caps: [boolean, boolean] = [true, true], closed = true): this {
    const n = rings[0]!.length;
    const m = rings.length;
    const faces: V[][] = [];
    const span = closed ? n : n - 1;
    for (let j = 0; j + 1 < m; j++) {
      const row: V[] = [];
      for (let i = 0; i < span; i++) {
        const a = rings[j]![i]!, b = rings[j]![(i + 1) % n]!, c = rings[j + 1]![(i + 1) % n]!, d = rings[j + 1]![i]!;
        const e: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f: V = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
        row.push(unit([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]));
      }
      faces.push(row);
    }
    const mean = (face: V, j: number, i: number): V => {
      // Average of the faces around a point that look nearly the same way.
      const sum = [0, 0, 0];
      for (const dj of [-1, 0]) {
        for (const di of [-1, 0]) {
          const row = faces[j + dj];
          const k = closed ? (i + di + span) % span : i + di;
          const o = row?.[k];
          if (!o || o[0] * face[0] + o[1] * face[1] + o[2] * face[2] < 0.55) continue;
          sum[0]! += o[0];
          sum[1]! += o[1];
          sum[2]! += o[2];
        }
      }
      return unit(sum as unknown as V);
    };
    for (let j = 0; j + 1 < m; j++) {
      for (let i = 0; i < span; i++) {
        const f = faces[j]![i]!;
        const i1 = (i + 1) % n;
        const k = this.corner(...rings[j]![i]!, ...mean(f, j, i));
        this.corner(...rings[j]![i1]!, ...mean(f, j, i + 1));
        this.corner(...rings[j + 1]![i1]!, ...mean(f, j + 1, i + 1));
        this.corner(...rings[j + 1]![i]!, ...mean(f, j + 1, i));
        this.triangle(k, k + 1, k + 2);
        this.triangle(k, k + 2, k + 3);
      }
    }
    if (caps[0]) this.poly([...rings[0]!].reverse());
    if (caps[1]) this.poly(rings[m - 1]!);
    return this;
  }

  /** Disc or ring that looks along x. */
  disc(x: number, y: number, z: number, r: number, inner = 0, sides = 12, look: 1 | -1 = 1): this {
    const first = this.count;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2;
      this.corner(x, y + Math.cos(t) * r, z + Math.sin(t) * r, look, 0, 0);
      this.corner(x, y + Math.cos(t) * inner, z + Math.sin(t) * inner, look, 0, 0);
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      if (look > 0) {
        this.triangle(k, k + 2, k + 1);
        if (inner) this.triangle(k + 1, k + 2, k + 3);
      } else {
        this.triangle(k, k + 1, k + 2);
        if (inner) this.triangle(k + 1, k + 3, k + 2);
      }
    }
    return this;
  }

  /** Tyre tread: the running surface of a wheel with its axle along x. */
  tread(x0: number, x1: number, y: number, z: number, r: number, sides = 12): this {
    const first = this.count;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      this.corner(x0, y + c * r, z + s * r, 0, c, s);
      this.corner(x1, y + c * r, z + s * r, 0, c, s);
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      this.triangle(k, k + 3, k + 1);
      this.triangle(k, k + 2, k + 3);
    }
    return this;
  }

  /** Low ball, stretched. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, around = 8, rows = 5, from = 0, to = 1): this {
    const first = this.count;
    for (let j = 0; j <= rows; j++) {
      const a = (from + ((to - from) * j) / rows) * Math.PI;
      const sy = Math.cos(a), sr = Math.sin(a);
      for (let i = 0; i <= around; i++) {
        const t = (i / around) * Math.PI * 2;
        const c = Math.cos(t) * sr, s = Math.sin(t) * sr;
        this.corner(x + c * rx, y + sy * ry, z + s * rz, c / rx, sy / ry, s / rz);
      }
    }
    const row = around + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < around; i++) {
        const k = first + j * row + i;
        if (j > 0 || from > 0) this.triangle(k, k + 1, k + row);
        if (j < rows - 1 || to < 1) this.triangle(k + 1, k + row + 1, k + row);
      }
    }
    return this;
  }

  /** Darker towards the ground: dirt, and less light from the sky. */
  soil(low: number, high: number, least: number, from = 0): this {
    for (let i = from; i < this.count; i++) {
      const k = Math.min(1, Math.max(0, (this.position[i * 3 + 1]! - low) / (high - low)));
      for (let c = 0; c < 3; c++) this.tint[i * 4 + c]! *= least + (1 - least) * k;
    }
    return this;
  }

  /** Takes over another shape, moved to a place. */
  add(o: Shape, x = 0, y = 0, z = 0, scale = 1): this {
    const base = this.count;
    for (let i = 0; i < o.count; i++) {
      this.position.push(o.position[i * 3]! * scale + x, o.position[i * 3 + 1]! * scale + y, o.position[i * 3 + 2]! * scale + z);
      this.normal.push(o.normal[i * 3]!, o.normal[i * 3 + 1]!, o.normal[i * 3 + 2]!);
      this.tint.push(o.tint[i * 4]!, o.tint[i * 4 + 1]!, o.tint[i * 4 + 2]!, o.tint[i * 4 + 3]! * scale);
      this.part.push(o.part[i * 4]!, o.part[i * 4 + 1]!, o.part[i * 4 + 2]! * scale + y, o.part[i * 4 + 3]! * scale + z);
    }
    for (const k of o.index) this.index.push(k + base);
    for (const k of o.late) this.late.push(k + base);
    return this;
  }

  get triangles(): number {
    return (this.index.length + this.late.length) / 3;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    const n = new Int8Array(this.count * 4);
    for (let i = 0; i < this.count; i++) for (let c = 0; c < 3; c++) n[i * 4 + c] = Math.round(this.normal[i * 3 + c]! * 127);
    g.setAttribute('normal', new BufferAttribute(n, 4, true));
    g.setAttribute('aTint', new BufferAttribute(new Uint8Array(this.tint), 4, true));
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 4));
    const all = [...this.index, ...this.late];
    g.setIndex(new BufferAttribute(this.count > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1));
    return g;
  }
}

function unit(v: V): V {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross(a: V, b: V, d: V): V {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  return unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
}
