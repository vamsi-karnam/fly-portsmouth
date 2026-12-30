/**
 * Geometry kit for the landmarks. A model is a function that draws into a Kit.
 *
 * Frame: x and z are offsets from the anchor of the landmark, y is metres above Ordnance Datum.
 * Angles are in degrees, 0 = north, clockwise. Inside at(...) the local -z axis points along the angle.
 * One Kit becomes one draw call, plus one for the ropes. Models run twice: hi = true for the near
 * version, hi = false for the cheap version that the whole city can see.
 */
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix4, Int8BufferAttribute, ShapeUtils, Uint8BufferAttribute, Vector2 } from 'three';
import type { EnvironmentState } from '../core/contracts';
import type { Solid } from '../world/query';

export type P3 = [number, number, number];
export type P2 = [number, number];

/** Surface patterns, drawn by the shared shader in material.ts. */
export const PLAIN = 0, BRICK = 1, STONE = 2, SASH = 3, GLASS = 4, RIBBON = 5, BOARDS = 6, CLOCK = 7, TILES = 8,
  LANCET = 9, METAL = 10, PORTHOLE = 11, WAVE = 12, ARCH = 13, BULBS = 14, PLATES = 15, PANE = 16;

export interface Mover {
  x: number; y: number; z: number;
  /** Turn of the frame about the vertical axis, radians. The part is drawn without it. */
  yaw: number;
  kit: Kit;
  /** Sets the rotation or offset. Rotation x and z are about the axes of the frame. t = seconds of play. */
  move(target: { rotation: { x: number; y: number; z: number }; position: { x: number; y: number; z: number } }, t: number, env: EnvironmentState): void;
}

export interface Model {
  id: string;
  /** Anchor in the game frame. */
  x: number; z: number;
  /** Rough radius, metres. Sets the distance of the detailed version. */
  size: number;
  /** The model rises and falls with the tide, or sits on a lake. Heights are then relative to the water line. */
  floats?: true | 'lake';
  build(b: Kit): void;
}

const RAD = Math.PI / 180;
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: P3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: P3): P3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const signed = (r: readonly P2[]) => r.reduce((s, p, i) => {
  const q = r[(i + 1) % r.length]!;
  return s + p[0] * q[1] - q[0] * p[1];
}, 0);
/** Rings run anticlockwise on a north-up map, so that walls face outwards. */
const outward = (r: readonly P2[]): P2[] => (signed(r) > 0 ? [...r].reverse() : [...r]);

/** The stripes of a flag along one vertical line: colour, lower and upper end. */
function bands(colour: (u: number, v: number) => number, u: number): [hex: number, v0: number, v1: number][] {
  const steps = 90;
  const out: [number, number, number][] = [[colour(u, 0.5 / steps), 0, 1]];
  for (let k = 1; k < steps; k++) {
    const hex = colour(u, (k + 0.5) / steps);
    if (hex === out[out.length - 1]![0]) continue;
    let low = (k - 0.5) / steps, high = (k + 0.5) / steps;
    for (let n = 0; n < 12; n++) {
      const middle = (low + high) / 2;
      if (colour(u, middle) === hex) high = middle;
      else low = middle;
    }
    out[out.length - 1]![2] = high;
    out.push([hex, high, 1]);
  }
  return out;
}

export class Kit {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly glo: number[] = [];
  readonly srf: number[] = [];
  readonly idx: number[] = [];
  readonly rope: number[] = [];
  readonly ropeCol: number[] = [];
  /** x y z, size, r g b */
  readonly lamps: number[] = [];
  readonly solids: Solid[] = [];
  readonly movers: Mover[] = [];

  private m = new Matrix4();
  private c: P3 = [255, 255, 255];
  private pat = 0;
  private cu = 1;
  private cv = 1;
  private g: { c: P3; y0: number; k0: number; y1: number; k1: number } | null = null;
  /** While this is a string, boxes, prisms and cylinders also become solids with this label. */
  hard: string | null = null;

  constructor(readonly hi: boolean, readonly anchorX = 0, readonly anchorZ = 0) {}

  // ---------------------------------------------------------------- state

  /** Colour, pattern and the size of one pattern cell in metres. */
  paint(hex: number, pat = 0, cu = 1, cv = cu): this {
    this.c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    this.pat = pat;
    this.cu = cu;
    this.cv = cv;
    return this;
  }

  /** Present colour, to change only the pattern. */
  get colour(): number {
    return (this.c[0] << 16) | (this.c[1] << 8) | this.c[2];
  }

  /** Runs fn and then puts the paint back. */
  keep(fn: () => void): this {
    const { c, pat, cu, cv } = this;
    fn();
    Object.assign(this, { c, pat, cu, cv });
    return this;
  }

  /** Night light that falls on the next parts: strength k0 at height y0, k1 at height y1. */
  light(hex: number, k0 = 1, y0 = 0, y1 = 1, k1 = k0): this {
    this.g = { c: [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255], y0, k0, y1, k1 };
    return this;
  }

  dark(): this {
    this.g = null;
    return this;
  }

  solid(label: string | null): this {
    this.hard = label;
    return this;
  }

  /** Runs fn in a moved and turned frame. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void, pitch = 0, roll = 0): this {
    const old = this.m.clone();
    this.m.multiply(new Matrix4().makeTranslation(x, y, z));
    if (yaw) this.m.multiply(new Matrix4().makeRotationY(-yaw * RAD));
    if (pitch) this.m.multiply(new Matrix4().makeRotationX(pitch * RAD));
    if (roll) this.m.multiply(new Matrix4().makeRotationZ(roll * RAD));
    fn();
    this.m = old;
    return this;
  }

  /** The same thing at several places along a line, both ends included. */
  row(n: number, from: P3, to: P3, fn: (i: number) => void, yaw = 0): this {
    for (let i = 0; i < n; i++) {
      const t = n < 2 ? 0.5 : i / (n - 1);
      this.at(mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t), yaw, () => fn(i));
    }
    return this;
  }

  private put(x: number, y: number, z: number): P3 {
    const e = this.m.elements;
    return [e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!];
  }

  private turn(n: P3): P3 {
    const e = this.m.elements;
    return [e[0]! * n[0] + e[4]! * n[1] + e[8]! * n[2], e[1]! * n[0] + e[5]! * n[1] + e[9]! * n[2], e[2]! * n[0] + e[6]! * n[1] + e[10]! * n[2]];
  }

  /** Position of a local point in the frame of the landmark. */
  world(x: number, y: number, z: number): P3 {
    return this.put(x, y, z);
  }

  // ---------------------------------------------------------------- raw faces

  private vertex(p: P3, n: P3, u: number, v: number): number {
    const w = this.put(p[0], p[1], p[2]);
    const m = this.turn(n);
    this.pos.push(w[0], w[1], w[2]);
    this.nor.push(m[0] * 127, m[1] * 127, m[2] * 127, 0);
    this.col.push(this.c[0], this.c[1], this.c[2], 255);
    this.srf.push(u, v, this.pat);
    const g = this.g;
    if (g) {
      const t = Math.min(1, Math.max(0, (w[1] - g.y0) / (g.y1 - g.y0 || 1)));
      // The shader squares this value and multiplies it by 4, so strengths from 0 to 4 fit in one byte.
      const k = Math.sqrt(Math.max(0, mix(g.k0, g.k1, t))) / 2;
      this.glo.push(Math.min(255, g.c[0] * k), Math.min(255, g.c[1] * k), Math.min(255, g.c[2] * k), 255);
    } else this.glo.push(0, 0, 0, 255);
    return this.pos.length / 3 - 1;
  }

  /** Four corners anticlockwise when seen from outside, starting bottom left. n: one normal or one for each corner. */
  quad(a: P3, b: P3, c: P3, d: P3, uv?: [number, number, number, number], n?: P3 | [P3, P3, P3, P3]): this {
    const face = n && !Array.isArray(n[0]) ? (n as P3) : unit(cross(sub(c, a), sub(d, b)));
    const [u0, v0, u1, v1] = uv ?? [0, 0, this.fit(len(sub(b, a)), this.cu), this.fit(len(sub(d, a)), this.cv)];
    const ns = n && Array.isArray(n[0]) ? (n as [P3, P3, P3, P3]) : [face, face, face, face];
    const i = this.vertex(a, ns[0]!, u0, v0);
    this.vertex(b, ns[1]!, u1, v0);
    this.vertex(c, ns[2]!, u1, v1);
    this.vertex(d, ns[3]!, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }

  tri(a: P3, b: P3, c: P3): this {
    const n = unit(cross(sub(b, a), sub(c, a)));
    const i = this.vertex(a, n, 0, 0);
    this.vertex(b, n, len(sub(b, a)) / this.cu, 0);
    this.vertex(c, n, 0.5, len(sub(c, a)) / this.cv);
    this.idx.push(i, i + 1, i + 2);
    return this;
  }

  /** A whole number of cells for windows, so that a wall never cuts one in half. */
  private fit(size: number, cell: number): number {
    const n = size / cell;
    return this.pat === SASH || this.pat === GLASS || this.pat === RIBBON || this.pat === LANCET || this.pat === ARCH || this.pat === PORTHOLE
      ? Math.max(1, Math.round(n)) : n;
  }

  /** Vertical wall. Seen from outside, p is left and q is right. */
  wall(p: P2, q: P2, y0: number, y1: number): this {
    return this.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]);
  }

  /** Flat top of a ring. */
  cap(ring: readonly P2[], y: number, down = false): this {
    const r = outward(ring);
    const i = r.map((p) => this.vertex([p[0], y, p[1]], [0, down ? -1 : 1, 0], p[0] / this.cu, p[1] / this.cv));
    for (const [a, b, c] of ShapeUtils.triangulateShape(r.map((p) => new Vector2(p[0], p[1])), []) as [number, number, number][]) {
      const flip = (r[b]![0] - r[a]![0]) * (r[c]![1] - r[a]![1]) - (r[c]![0] - r[a]![0]) * (r[b]![1] - r[a]![1]) > 0;
      if (flip !== down) this.idx.push(i[a]!, i[c]!, i[b]!);
      else this.idx.push(i[a]!, i[b]!, i[c]!);
    }
    return this;
  }

  // ---------------------------------------------------------------- volumes

  /** Vertical prism on a ring. top = colour of the roof, or null for an open top. */
  prism(ring: readonly P2[], y0: number, y1: number, top?: number | null): this {
    const r = outward(ring);
    r.forEach((p, i) => this.wall(p, r[(i + 1) % r.length]!, y0, y1));
    this.topped(top, () => this.cap(r, y1));
    if (this.hard !== null) this.block(r, y0, y1);
    return this;
  }

  private topped(top: number | null | undefined, fn: () => void): void {
    if (top === null) return;
    this.keep(() => {
      const { pat } = this;
      if (top !== undefined) this.paint(top);
      else this.pat = pat === METAL || pat === BOARDS || pat === TILES ? pat : 0;
      fn();
    });
  }

  /** Box with its base centre at x, y, z. w along x, d along z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, top?: number | null): this {
    return this.prism([[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]], y, y + h, top);
  }

  /** Points of a circle or ellipse, anticlockwise on the map. */
  static ring(x: number, z: number, rx: number, n: number, rz = rx, from = 0, to = 360): P2[] {
    const full = to - from >= 360;
    return Array.from({ length: full ? n : n + 1 }, (_, i) => {
      const a = -(from + ((to - from) * i) / n) * RAD;
      return [x + Math.sin(a) * rx, z - Math.cos(a) * rz] as P2;
    });
  }

  /** Surface of revolution with smooth sides. profile = [radius, height] from the bottom to the top. */
  lathe(x: number, z: number, profile: readonly P2[], n = 12, opts: { rz?: number; from?: number; to?: number; flat?: boolean } = {}): this {
    const { rz = 1, from = 0, to = 360, flat = false } = opts;
    const sides = n;
    let v = 0;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]!;
      const [r1, y1] = profile[k + 1]!;
      const step = Math.hypot(r1 - r0, y1 - y0);
      const slope = (r0 - r1) / (step || 1);
      const rise = (y1 - y0) / (step || 1);
      const around = this.fit(((to - from) * RAD) * Math.max(r0, r1), this.cu);
      const v1 = v + this.fit(step, this.cv);
      for (let i = 0; i < sides; i++) {
        const p = (t: number, r: number, y: number): P3 => {
          const a = -(from + (to - from) * t) * RAD;
          return [x + Math.sin(a) * r, y, z - Math.cos(a) * r * rz];
        };
        const nrm = (t: number): P3 => {
          const a = -(from + (to - from) * t) * RAD;
          return unit([Math.sin(a) * rise, slope, (-Math.cos(a) * rise) / rz]);
        };
        const t0 = i / sides, t1 = (i + 1) / sides, tm = (t0 + t1) / 2;
        const ns: [P3, P3, P3, P3] = flat ? [nrm(tm), nrm(tm), nrm(tm), nrm(tm)] : [nrm(t0), nrm(t1), nrm(t1), nrm(t0)];
        this.quad(p(t0, r0, y0), p(t1, r0, y0), p(t1, r1, y1), p(t0, r1, y1), [t0 * around, v, t1 * around, v1], ns);
      }
      v = v1;
    }
    return this;
  }

  /** Upright cylinder or cone. */
  cyl(x: number, y: number, z: number, r0: number, h: number, n = 10, r1 = r0, top?: number | null): this {
    this.lathe(x, z, [[r0, y], [r1, y + h]], n);
    if (r1 > 0.01) this.topped(top, () => this.cap(Kit.ring(x, z, r1, n), y + h));
    if (this.hard !== null) this.block(Kit.ring(x, z, (r0 + r1) / 2, 8), y, y + h);
    return this;
  }

  /** Joins cross sections that have the same number of points. Sections run clockwise when seen along the path. */
  loft(sections: readonly P3[][], opts: { closed?: boolean; smooth?: boolean; caps?: boolean } = {}): this {
    const { closed = true, smooth = false, caps = false } = opts;
    const n = sections[0]!.length;
    const m = closed ? n : n - 1;
    const at = (s: number, i: number) => sections[Math.min(sections.length - 1, Math.max(0, s))]![closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]!;
    const nrm = (s: number, i: number) => unit(cross(sub(at(s, i + 1), at(s, i - 1)), sub(at(s + 1, i), at(s - 1, i))));
    for (let s = 0; s + 1 < sections.length; s++) {
      for (let i = 0; i < m; i++) {
        const [a, b, c, d] = [at(s, i), at(s, i + 1), at(s + 1, i + 1), at(s + 1, i)];
        if (len(sub(a, b)) + len(sub(c, d)) < 1e-4) continue;
        this.quad(a, b, c, d, undefined, smooth ? [nrm(s, i), nrm(s, i + 1), nrm(s + 1, i + 1), nrm(s + 1, i)] : undefined);
      }
    }
    if (caps) {
      const first = sections[0]!, last = sections[sections.length - 1]!;
      for (let i = 1; i + 1 < n; i++) this.tri(first[0]!, first[i + 1]!, first[i]!).tri(last[0]!, last[i]!, last[i + 1]!);
    }
    return this;
  }

  /** Round pipe along a path. */
  tube(path: readonly P3[], r: number | ((t: number) => number), n = 6, opts: { closed?: boolean } = {}): this {
    const last = path.length - 1;
    const rings = path.map((p, i) => {
      const dir = unit(sub(path[Math.min(last, i + 1)]!, path[Math.max(0, i - 1)]!));
      const side = unit(Math.abs(dir[1]) > 0.98 ? cross([1, 0, 0], dir) : cross([0, 1, 0], dir));
      const up = cross(dir, side);
      const radius = typeof r === 'number' ? r : r(i / last);
      return Array.from({ length: n }, (_, k): P3 => {
        const a = (k / n) * Math.PI * 2;
        const [cs, sn] = [Math.cos(a) * radius, Math.sin(a) * radius];
        return [p[0] + side[0] * cs + up[0] * sn, p[1] + side[1] * cs + up[1] * sn, p[2] + side[2] * cs + up[2] * sn];
      });
    });
    return this.loft(rings, { smooth: n > 4, caps: opts.closed ?? false });
  }

  /** Straight square beam between two points. w = width, h = height of the section. */
  bar(a: P3, b: P3, w: number, h = w): this {
    const dir = unit(sub(b, a));
    const side = unit(Math.abs(dir[1]) > 0.98 ? [1, 0, 0] : cross(dir, [0, 1, 0]));
    const up = cross(side, dir);
    const corner = (p: P3, i: number): P3 => {
      const s = (i === 0 || i === 3 ? 1 : -1) * (w / 2);
      const t = (i < 2 ? 1 : -1) * (h / 2);
      return [p[0] + side[0] * s + up[0] * t, p[1] + side[1] * s + up[1] * t, p[2] + side[2] * s + up[2] * t];
    };
    const ends = [a, b].map((p) => [0, 1, 2, 3].map((i) => corner(p, i)));
    return this.loft(ends, { caps: true });
  }

  /** Pitched roof on a w by d rectangle, ridge along z. The gable walls use the current paint. */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, roof: number, over = 0.4, pat = TILES): this {
    const hw = w / 2, hd = d / 2;
    this.tri([x - hw, y, z + hd], [x + hw, y, z + hd], [x, y + h, z + hd]);
    this.tri([x + hw, y, z - hd], [x - hw, y, z - hd], [x, y + h, z - hd]);
    const drop = (h / hw) * over;
    this.topped(roof, () => {
      this.pat = pat;
      const e = hd + over;
      for (const s of [1, -1]) {
        this.quad([x + s * (hw + over), y - drop, z + s * e], [x + s * (hw + over), y - drop, z - s * e], [x, y + h, z - s * e], [x, y + h, z + s * e]);
      }
      // The underside keeps the roof from looking like paper.
      if (this.hi && over > 0) {
        for (const s of [1, -1]) this.quad([x + s * (hw + over), y - drop, z - s * e], [x + s * (hw + over), y - drop, z + s * e], [x, y + h - 0.15, z + s * e], [x, y + h - 0.15, z - s * e]);
      }
    });
    if (this.hard !== null) {
      for (const [f, t] of [[0.62, 0.4], [0.3, 0.72], [0.06, 1]] as P2[]) this.block([[x - hw * f, z + hd], [x + hw * f, z + hd], [x + hw * f, z - hd], [x - hw * f, z - hd]], y, y + h * t);
    }
    return this;
  }

  /** Hipped roof, ridge along the longer side. A square plan gives a pyramid. */
  hip(x: number, y: number, z: number, w: number, h: number, d: number, roof: number, over = 0.4, pat = TILES): this {
    const [hw, hd] = [w / 2 + over, d / 2 + over];
    const [rx, rz] = w > d ? [hw - hd, 0] : [0, hd - hw];
    const c: P3[] = [[x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y, z - hd], [x - hw, y, z - hd]];
    const r: P3[] = [[x - rx, y + h, z + rz], [x + rx, y + h, z + rz], [x + rx, y + h, z - rz], [x - rx, y + h, z - rz]];
    this.topped(roof, () => {
      this.pat = pat;
      for (let i = 0; i < 4; i++) {
        const [a, b] = [r[i]!, r[(i + 1) % 4]!];
        if (len(sub(a, b)) < 0.01) this.tri(c[i]!, c[(i + 1) % 4]!, a);
        else this.quad(c[i]!, c[(i + 1) % 4]!, b, a);
      }
    });
    if (this.hard !== null) {
      for (const f of [0.35, 0.7, 1]) {
        const [bw, bd] = [mix(hw, rx, f), mix(hd, rz, f)].map((s) => Math.max(0.4, s)) as P2;
        this.block([[x - bw, z + bd], [x + bw, z + bd], [x + bw, z - bd], [x - bw, z - bd]], y, y + h * f);
      }
    }
    return this;
  }

  /** Half dome or onion: radius r, height h. */
  dome(x: number, y: number, z: number, r: number, h: number, n = 14, steps = 5): this {
    const profile = Array.from({ length: steps + 1 }, (_, i): P2 => {
      const a = (i / steps) * (Math.PI / 2);
      return [Math.cos(a) * r, y + Math.sin(a) * h];
    });
    this.lathe(x, z, profile, n);
    if (this.hard !== null) for (const [f, t] of [[0.95, 0.4], [0.6, 0.8], [0.25, 1]] as P2[]) this.block(Kit.ring(x, z, r * f, 8), y, y + h * t);
    return this;
  }

  ball(x: number, y: number, z: number, r: number, n = 10): this {
    const steps = Math.max(4, n >> 1);
    return this.lathe(x, z, Array.from({ length: steps + 1 }, (_, i): P2 => {
      const a = (i / steps) * Math.PI;
      return [Math.sin(a) * r, y - Math.cos(a) * r];
    }), n);
  }

  /** Handrail with posts along a path. Near version only. */
  rail(path: readonly P3[], h = 1.1, gap = 2.4, r = 0.035): this {
    if (!this.hi) return this;
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      for (const f of [1, 0.55]) this.bar([a[0], a[1] + h * f, a[2]], [b[0], b[1] + h * f, b[2]], r * 2);
      const n = Math.max(1, Math.round(len(sub(b, a)) / gap));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const p: P3 = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
        this.bar(p, [p[0], p[1] + h, p[2]], r * 2.2);
      }
    }
    return this;
  }

  /** Waving flag. colour(u, v) gives the colour, u from the mast, v from the bottom, both 0 to 1. */
  flag(x: number, y: number, z: number, w: number, h: number, yaw: number, colour: (u: number, v: number) => number): this {
    if (!this.hi) return this;
    const columns = 12;
    return this.at(x, y, z, yaw, () => {
      const strip = (u0: number, u1: number, split: number): void => {
        const inside = (u1 - u0) * 1e-3;
        const left = bands(colour, u0 + inside), right = bands(colour, u1 - inside);
        const same = left.length === right.length && left.every(([hex], k) => hex === right[k]![0]);
        if (!same && split) {
          strip(u0, (u0 + u1) / 2, split - 1);
          return strip((u0 + u1) / 2, u1, split - 1);
        }
        // Too small to see: the left edge decides.
        const other = same ? right : left;
        left.forEach(([hex, v0, v1], k) => {
          const [, r0, r1] = other[k]!;
          this.paint(hex, WAVE);
          for (const s of [1, -1]) {
            const at = (u: number, v: number) => this.vertex([u * w, v * h, 0], [0, 0, s], u, v);
            const i = s > 0 ? at(u0, v0) : at(u1, r0);
            if (s > 0) at(u1, r0), at(u1, r1), at(u0, v1);
            else at(u0, v0), at(u0, v1), at(u1, r1);
            this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
          }
        });
      };
      for (let i = 0; i < columns; i++) strip(i / columns, (i + 1) / columns, 4);
    });
  }

  // ---------------------------------------------------------------- ropes, lamps, solids, moving parts

  line(a: P3, b: P3, hex = 0x2a2622): this {
    if (!this.hi) return this;
    this.rope.push(...this.put(...a), ...this.put(...b));
    for (let i = 0; i < 2; i++) this.ropeCol.push(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
    return this;
  }

  /** A point of light with a soft halo. size in metres. */
  lamp(x: number, y: number, z: number, size: number, hex: number): this {
    this.lamps.push(...this.put(x, y, z), size, ((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
    return this;
  }

  /** Solid without a visible shape. The bird stands on it and cannot fly through it. */
  block(ring: readonly P2[], y0: number, y1: number, label = this.hard ?? undefined): this {
    const pts = ring.map((p) => this.put(p[0], y0, p[1]));
    const bottom = pts[0]![1];
    this.solids.push({
      xs: pts.map((p) => p[0] + this.anchorX), zs: pts.map((p) => p[2] + this.anchorZ), bottom, top: this.put(ring[0]![0], y1, ring[0]![1])[1],
      label: label || undefined,
    });
    return this;
  }

  /** Part that moves on its own. It is drawn around its pivot. The far version shows it at rest. */
  mover(x: number, y: number, z: number, draw: (k: Kit) => void, move: Mover['move']): this {
    if (!this.hi) {
      return this.at(x, y, z, 0, () => draw(this));
    }
    const kit = new Kit(true);
    draw(kit);
    const p = this.put(x, y, z);
    const e = this.m.elements;
    this.movers.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(e[8]!, e[0]!), kit, move });
    return this;
  }

  // ---------------------------------------------------------------- output

  get triangles(): number {
    return this.idx.length / 3;
  }

  /** id: number of the landmark in a merged far mesh. */
  static merge(kits: readonly { kit: Kit; id: number; x: number; z: number }[]): BufferGeometry {
    const total = kits.reduce((n, k) => n + k.kit.pos.length / 3, 0);
    const pos = new Float32Array(total * 3);
    const nor = new Int8Array(total * 4);
    const col = new Uint8Array(total * 4);
    const glo = new Uint8Array(total * 4);
    const srf = new Float32Array(total * 3);
    const idx = new Uint32Array(kits.reduce((n, k) => n + k.kit.idx.length, 0));
    let v = 0, i = 0;
    for (const { kit, id, x, z } of kits) {
      const n = kit.pos.length / 3;
      for (let k = 0; k < n; k++) {
        pos[(v + k) * 3] = kit.pos[k * 3]! + x;
        pos[(v + k) * 3 + 1] = kit.pos[k * 3 + 1]!;
        pos[(v + k) * 3 + 2] = kit.pos[k * 3 + 2]! + z;
        glo[(v + k) * 4 + 3] = id;
      }
      nor.set(kit.nor, v * 4);
      col.set(kit.col, v * 4);
      for (let k = 0; k < n * 4; k++) if (k % 4 < 3) glo[v * 4 + k] = kit.glo[k]!;
      srf.set(kit.srf, v * 3);
      for (let k = 0; k < kit.idx.length; k++) idx[i + k] = kit.idx[k]! + v;
      v += n;
      i += kit.idx.length;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Int8BufferAttribute(nor, 4, true));
    g.setAttribute('color', new Uint8BufferAttribute(col, 4, true));
    g.setAttribute('glow', new Uint8BufferAttribute(glo, 4, true));
    g.setAttribute('surf', new Float32BufferAttribute(srf, 3));
    g.setIndex(new BufferAttribute(total > 65535 ? idx : new Uint16Array(idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}
