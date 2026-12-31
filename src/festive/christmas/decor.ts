/**
 * Building kit for the decorations: a StepKit with bulbs, light on the ground, trees, garlands, stars and huts.
 *
 * Each place runs its builder twice. The far version (hi = false) comes first and also makes all bulbs and all solids.
 * The near version has only shapes. Parts with a tag become their own mesh, so that they can be shown, hidden or turned.
 */
import type { Matrix4 } from 'three';
import { Rng } from '../../core/rng';
import { BOARDS, Kit, mix, type P2, type P3 } from '../../landmarks/kit';
import { StepKit } from '../../landmarks/step-kit';
import { GINGHAM, MARKET, NEEDLES, SCALLOP, STEADY } from './light';

export const WARM = 0xffab5c, WHITE = 0xffe9cc, COLD = 0xcfe2ff, GOLD = 0xffa638, LEAF = 0x3a6a3e, FIR = 0x416b42, RED = 0xb3202a, TIMBER = 0x7a4a2a;
/** Baubles and lights of many colours. */
export const PARTY = [0xff4a3a, 0xffc040, 0x46d86a, 0x4a8cff, 0xff6fd0] as const;

/** open and shut follow the hours of the market, rich is left out on slow computers. */
export type Tag = 'open' | 'shut' | 'rich';

export interface Bulb {
  /** Width of the soft light in metres. */
  size?: number;
  group?: number;
  /** Part of the light that is seen by day. */
  day?: number;
}

export interface Turning { x: number; y: number; z: number; yaw: number; kit: Decor; name: string }

type Inner = { m: Matrix4 };

export class Decor extends StepKit {
  /** x y z, size, r g b, day, group, water or ground level */
  readonly bulbs: number[] = [];
  /** x y z, r g b of soft light on the ground and on walls. Three corners each. */
  readonly glow: number[] = [];
  readonly tags = new Map<Tag, Decor>();
  readonly turning: Turning[] = [];
  /** Corners of the clear skin. */
  readonly skin: number[] = [];
  /** Level of the wet street or the water, for the mirror images. */
  foot = 0;

  /** floor = height of the ground in the frame of the place. */
  constructor(hi: boolean, x: number, z: number, readonly floor: (x: number, z: number) => number) {
    super(hi, x, z);
  }

  /** Draws into the mesh with this tag, in the present frame. The far version has no such parts. */
  tag(tag: Tag, fn: (k: Decor) => void): this {
    if (!this.hi) return this;
    let kit = this.tags.get(tag);
    if (!kit) this.tags.set(tag, (kit = new Decor(true, this.anchorX, this.anchorZ, this.floor)));
    (kit as unknown as Inner).m = (this as unknown as Inner).m.clone();
    fn(kit);
    return this;
  }

  /** A part that the game turns about its own z axis. It keeps its own bulbs. */
  turns(name: string, x: number, y: number, z: number, fn: (k: Decor) => void): this {
    const kit = new Decor(this.hi, this.anchorX, this.anchorZ, this.floor);
    kit.foot = this.foot;
    fn(kit);
    const p = this.world(x, y, z), q = this.world(x, y, z - 1);
    this.turning.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(q[0] - p[0], p[2] - q[2]), kit, name });
    return this;
  }

  // ---------------------------------------------------------------- light

  /** Here the heights belong to the present frame, because most decorations stand on ground of any height. */
  override light(hex: number, k0 = 1, y0 = 0, y1 = 1, k1 = k0): this {
    const base = this.world(0, 0, 0)[1];
    return super.light(hex, k0, y0 + base, y1 + base, k1);
  }

  bulb(x: number, y: number, z: number, hex: number, { size = 0.42, group = STEADY, day = 0 }: Bulb = {}): this {
    if (this.hi) return this;
    this.bulbs.push(...this.world(x, y, z), size, (hex >> 16) & 255, (hex >> 8) & 255, hex & 255, day * 255, group, this.foot);
    return this;
  }

  /** Points of a string that hangs between a and b. */
  static sag(a: P3, b: P3, dip: number, n: number): P3[] {
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return [mix(a[0], b[0], t), mix(a[1], b[1], t) - 4 * dip * t * (1 - t), mix(a[2], b[2], t)] as P3;
    });
  }

  /** A string of bulbs with its wire. gap = metres between two bulbs. */
  string(a: P3, b: P3, dip: number, gap: number, hex: number | readonly number[], opts: Bulb & { wire?: number | null } = {}): this {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.round(long / gap));
    const { wire = 0x20261f } = opts;
    if (this.hi) {
      if (wire !== null) {
        const path = Decor.sag(a, b, dip, Math.min(12, Math.max(dip > 0.05 ? 4 : 1, n >> 1)));
        for (let i = 0; i + 1 < path.length; i++) this.line(path[i]!, path[i + 1]!, wire);
      }
      return this;
    }
    // Each string starts at another place, so that many of them from one point make no rings.
    const shift = Math.abs(Math.sin(b[0] * 12.9 + b[2] * 78.2) * 43758.5) % 1;
    for (let i = 0; i < n; i++) {
      const t = (i + shift) / n;
      this.bulb(mix(a[0], b[0], t), mix(a[1], b[1], t) - 4 * dip * t * (1 - t) - 0.05, mix(a[2], b[2], t), typeof hex === 'number' ? hex : hex[i % hex.length]!, opts);
    }
    return this;
  }

  /** Round pool of light on the ground. k = strength in the middle. */
  pool(x: number, z: number, r: number, hex: number, k: number): this {
    return this.round(x, z, r, hex, k, (px, pz) => this.floor(px, pz) + 0.05);
  }

  /** The same on a level floor at the height y. */
  disc(x: number, y: number, z: number, r: number, hex: number, k: number): this {
    const level = this.world(x, y, z)[1];
    return this.round(x, z, r, hex, k, () => level);
  }

  private round(x: number, z: number, r: number, hex: number, k: number, height: (x: number, z: number) => number): this {
    if (this.hi) return this;
    const sides = 20, rings = [0, 0.25, 0.5, 0.75, 1];
    const put = (i: number, j: number) => {
      const a = (i / sides) * Math.PI * 2, d = rings[j]! * r;
      const p = this.world(x + Math.sin(a) * d, 0, z - Math.cos(a) * d);
      const f = (1 - rings[j]!) ** 1.7 * k;
      this.glow.push(p[0], height(p[0], p[2]), p[2], (((hex >> 16) & 255) / 255) * f, (((hex >> 8) & 255) / 255) * f, ((hex & 255) / 255) * f);
    };
    for (let i = 0; i < sides; i++) for (let j = 0; j + 1 < rings.length; j++) {
      put(i, j); put(i, j + 1); put(i + 1, j + 1);
      if (j) put(i, j), put(i + 1, j + 1), put(i + 1, j);
    }
    return this;
  }

  /** Light on a wall that faces outwards from p to q: k0 at the foot, k1 at the top. */
  wash(p: P2, q: P2, y0: number, y1: number, hex: number, k0: number, k1: number, out = 0.12): this {
    if (this.hi) return this;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [ox, oz] = [(-(q[1] - p[1]) / l) * out, ((q[0] - p[0]) / l) * out];
    const n = Math.max(1, Math.round(l / 2.5));
    // Each lamp stands at the foot, so the light is in scallops along the wall.
    const at = (i: number, high: number) => {
      const t = i / n;
      const f = high ? k1 : k0 * (i & 1 ? 1 : 0.55);
      this.glow.push(...this.world(mix(p[0], q[0], t) + ox, high ? y1 : y0, mix(p[1], q[1], t) + oz), (((hex >> 16) & 255) / 255) * f, (((hex >> 8) & 255) / 255) * f, ((hex & 255) / 255) * f);
    };
    for (let i = 0; i < n; i++) at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 0), at(i + 1, 1), at(i, 1);
    return this;
  }

  /** One pane of the clear skin. */
  pane(a: P3, b: P3, c: P3, d: P3): this {
    const [p, q, r, s] = [a, b, c, d].map((v) => this.world(...v)) as [P3, P3, P3, P3];
    this.skin.push(...p, ...q, ...r, ...p, ...r, ...s);
    return this;
  }

  // ---------------------------------------------------------------- shapes

  /** Multiplies the colour of the last corners, the newest last. */
  private tint(...shades: number[]): void {
    const { col } = this;
    let k = col.length - shades.length * 4;
    for (const s of shades) {
      for (let c = 0; c < 3; c++) col[k + c] = Math.min(255, col[k + c]! * s);
      k += 4;
    }
  }

  /** A folded green spray from the root to the tip, dark inside and light at the tip. Seen from above and below. */
  private spray(p: P3, q: P3, wide: number, hex: number): void {
    const [dx, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const flat = Math.hypot(dx, dz) || 1e-3;
    const [sx, sz] = [(-dz / flat) * wide, (dx / flat) * wide];
    const m: P3 = [p[0] + dx * 0.42, p[1] + dy * 0.42 - wide * 0.32, p[2] + dz * 0.42];
    const l: P3 = [m[0] - sx, m[1], m[2] - sz], r: P3 = [m[0] + sx, m[1], m[2] + sz];
    this.paint(hex, NEEDLES, 0.5);
    this.tri(p, r, q); this.tint(0.55, 0.95, 1.4);
    this.tri(p, q, l); this.tint(0.55, 1.4, 0.95);
    this.tri(p, q, r); this.tint(0.4, 0.85, 0.65);
    this.tri(p, l, q); this.tint(0.4, 0.65, 0.85);
  }

  /** Half width of a tree at the part t of its height: rows of branches, not a smooth cone. */
  private static reach(t: number, r: number): number {
    return r * ((1 - t) ** 0.92 + 0.02);
  }

  /** Conifer with its foot at y. bare = height of the trunk below the first branches. */
  fir(x: number, y: number, z: number, h: number, r: number, seed: number, opts: { hex?: number; bare?: number; label?: string; rows?: number } = {}): this {
    const { hex = FIR, bare = h * 0.06, label = 'Christmas tree', rows = Math.round(h * 2.6) } = opts;
    const low = y + bare, tall = h - bare;
    this.paint(0x5a4330).cyl(x, y - 0.3, z, 0.05 + h * 0.012, bare + 0.6 + (this.hi ? 0 : 0.2), this.hi ? 7 : 4);
    for (const [f, t] of [[0.72, 0.22], [0.45, 0.5], [0.2, 0.8], [0.05, 1]] as P2[]) this.block(Kit.ring(x, z, r * f + 0.12, 8), low, low + tall * t, label);
    if (!this.hi) {
      this.paint(hex);
      for (let i = 0; i < 5; i++) {
        const t0 = i / 5, t1 = Math.min(1, (i + 1.35) / 5);
        this.lathe(x, z, [[Decor.reach(t0, r) * 0.96, low + tall * t0 - r * 0.1], [Decor.reach(t1, r) * 0.55, low + tall * t1]], 9);
      }
      return this;
    }
    // A dark core, so that nobody looks through the tree.
    this.keep(() => this.paint(0x14241a).lathe(x, z, [[0.02, low - r * 0.02], [r * 0.6, low + tall * 0.03], [0.02, low + tall * 0.93]], 9));
    const rng = new Rng(seed);
    for (let k = 0; k < rows; k++) {
      const t = (k / rows) ** 1.06;
      const [turn, random] = [rng.next() * 6.3, rng.next() * 1e6];
      this.call(() => {
        const own = new Rng(random);
        const reach = Decor.reach(t, r);
        const n = Math.max(5, Math.round((reach / 0.34) ** 0.85 * 5));
        for (let i = 0; i < n; i++) {
          const a = turn + ((i + own.next() * 0.6) / n) * Math.PI * 2;
          const l = reach * (0.86 + own.next() * 0.22);
          const drop = l * (0.3 - t * 0.35) + own.next() * 0.06;
          const from = reach * 0.22;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          // No two branches leave the trunk at the same height: level rows look like a pagoda.
          const top = low + tall * Math.min(0.99, t + ((own.next() - 0.5) * 1.5) / rows) + reach * 0.1;
          const p: P3 = [x + c * from, top, z + s * from], q: P3 = [x + c * l, top - drop, z + s * l];
          const wide = Math.min(0.42, 0.1 + l * 0.17);
          this.spray(p, q, wide, hex);
          // Two side twigs give the ragged outline.
          for (const side of [-1, 1]) {
            const b = a + side * (0.34 + own.next() * 0.2) / Math.max(0.6, l * 0.8);
            const f = 0.45;
            const root: P3 = [mix(p[0], q[0], f), mix(p[1], q[1], f), mix(p[2], q[2], f)];
            const e = l * (0.88 + own.next() * 0.12);
            this.spray(root, [x + Math.cos(b) * e, top - drop * (0.8 + own.next() * 0.3), z + Math.sin(b) * e], wide * 0.66, hex);
          }
        }
      });
    }
    this.call(() => {
      for (let i = 0; i < 5; i++) this.spray([x, low + tall * 0.9, z], [x + Math.cos(i * 1.26) * 0.12, low + tall * 1.02, z + Math.sin(i * 1.26) * 0.12], 0.08, hex);
    });
    return this;
  }

  /** Bulbs on a tree with the same size as fir(). rings: level rows, else a loose spiral. */
  firLights(x: number, y: number, z: number, h: number, r: number, n: number, hex: number | readonly number[], opts: Bulb & { bare?: number; rings?: number } = {}): this {
    if (this.hi) return this;
    const { bare = h * 0.06, rings = 0 } = opts;
    const low = y + bare, tall = h - bare;
    const rng = new Rng(n);
    for (let i = 0; i < n; i++) {
      // Even over the surface: a cone has most of it near the ground.
      let t = 1 - Math.sqrt(1 - ((i + 0.5) / n) * 0.985);
      let a = i * 2.39996;
      if (rings) {
        t = Math.round(t * rings) / rings + 0.02;
        a = rng.next() * Math.PI * 2;
      }
      const d = Decor.reach(t, r) * (0.96 + rng.next() * 0.1);
      this.bulb(x + Math.cos(a) * d, low + tall * t - d * 0.16 + (rings ? 0 : rng.next() * 0.1), z + Math.sin(a) * d, typeof hex === 'number' ? hex : hex[i % hex.length]!, opts);
    }
    return this;
  }

  baubles(x: number, y: number, z: number, h: number, r: number, n: number, colours: readonly number[], size = 0.12, bare = h * 0.06): this {
    if (!this.hi) return this;
    const low = y + bare, tall = h - bare;
    for (let i = 0; i < n; i++) {
      const t = 0.02 + 0.92 * (1 - Math.sqrt(1 - ((i + 0.5) / n) * 0.97));
      const a = i * 2.39996 + 0.7, d = Decor.reach(t, r) * 0.95;
      this.paint(colours[i % colours.length]!).ball(x + Math.cos(a) * d, low + tall * t - d * 0.2, z + Math.sin(a) * d, size * (0.8 + (i % 3) * 0.2), 8);
    }
    return this;
  }

  /** Star with five points and a raised middle, from both sides. y = its middle. */
  star(x: number, y: number, z: number, r: number, hex: number, yaw = 0, glow = 2.6, thick = r * 0.22): this {
    return this.at(x, y, z, yaw, () => {
      this.paint(hex).light(hex, glow);
      const p = (i: number): P3 => {
        const a = (i / 10) * Math.PI * 2, d = i & 1 ? r * 0.42 : r;
        return [Math.sin(a) * d, Math.cos(a) * d, 0];
      };
      for (let i = 0; i < 10; i++) this.tri(p(i + 1), p(i), [0, 0, thick]).tri(p(i), p(i + 1), [0, 0, -thick]);
      this.dark();
    });
  }

  /** Thick green garland along a path, with baubles. */
  garland(path: readonly P3[], r: number, seed: number, baubles: readonly number[] = [], hex = LEAF): this {
    if (!this.hi) {
      this.paint(hex);
      for (let i = 0; i + 1 < path.length; i++) this.bar(path[i]!, path[i + 1]!, r * 1.7);
      return this;
    }
    this.paint(0x1a2f1e).tube(path, r * 0.6, 5);
    const rng = new Rng(seed);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      const n = Math.max(2, Math.round((Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / r) * 5));
      const random = rng.next() * 1e6;
      this.call(() => {
        const own = new Rng(random);
        for (let k = 0; k < n; k++) {
          const t = (k + own.next()) / n;
          const c: P3 = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
          const [u, v] = [own.next() * 6.28, own.next() * 1.8 - 0.9];
          const s = Math.sqrt(1 - v * v) * r * 1.5;
          // Some tips are pale, as if they had frost on them.
          this.spray(c, [c[0] + Math.cos(u) * s, c[1] + v * r * 1.3, c[2] + Math.sin(u) * s], r * 0.46, k % 6 ? hex : 0x8fa88f);
        }
      });
      if (baubles.length) this.keep(() => this.paint(baubles[i % baubles.length]!).ball(b[0], b[1] - r * 0.8, b[2] - r * 0.7, r * 0.5, 7));
    }
    return this;
  }

  /** Low fence of flat pickets round a square of 2 r. */
  fence(x: number, z: number, y: number, r: number, hex: number, h = 0.9): this {
    this.paint(hex);
    for (let s = 0; s < 4; s++) this.at(x, y, z, s * 90, () => {
      this.box(0, h * 0.28, -r, r * 2, 0.08, 0.04).box(0, h * 0.68, -r, r * 2, 0.08, 0.04);
      if (!this.hi) return void this.box(0, 0.1, -r, r * 2, h * 0.75, 0.03);
      const n = Math.round(r * 2 / 0.22);
      for (let i = 0; i < n; i++) {
        const c = -r + ((i + 0.5) / n) * r * 2;
        this.quad([c + 0.06, 0.04, -r - 0.03], [c - 0.06, 0.04, -r - 0.03], [c - 0.06, h * 0.9, -r - 0.03], [c + 0.06, h * 0.9, -r - 0.03]).tri([c + 0.06, h * 0.9, -r - 0.03], [c - 0.06, h * 0.9, -r - 0.03], [c, h, -r - 0.03]);
        this.quad([c - 0.06, 0.04, -r + 0.03], [c + 0.06, 0.04, -r + 0.03], [c + 0.06, h * 0.9, -r + 0.03], [c - 0.06, h * 0.9, -r + 0.03]).tri([c - 0.06, h * 0.9, -r + 0.03], [c + 0.06, h * 0.9, -r + 0.03], [c, h, -r + 0.03]);
      }
    });
    return this;
  }

  /** Wall of round logs. Seen from outside, p is left and q is right. */
  logs(p: P2, q: P2, y0: number, y1: number, hex: number): this {
    const n = Math.round((y1 - y0) / 0.19);
    if (!this.hi) return this.paint(hex).wall(p, q, y0, y1) as this;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [ox, oz] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    return this.call(() => {
      const step = (y1 - y0) / n;
      for (let i = 0; i < n; i++) {
        this.paint(hex, BOARDS, 1, 9);
        const row = (f: number, out: number): [P3, P3] => [[p[0] + ox * out, y0 + (i + f) * step, p[1] + oz * out], [q[0] + ox * out, y0 + (i + f) * step, q[1] + oz * out]];
        const cut = [row(0, 0), row(0.28, 0.06), row(0.72, 0.06), row(1, 0)];
        for (let k = 0; k < 3; k++) {
          this.quad(cut[k]![0], cut[k]![1], cut[k + 1]![1], cut[k + 1]![0]);
          const [low, high] = [[0.5, 0.9], [1, 1.08], [1.12, 0.8]][k]!;
          this.tint(low!, low!, high!, high!);
        }
      }
    });
  }

  /** Person behind a counter: coat, head and hat. */
  seller(x: number, y: number, z: number, coat: number, hat: number): this {
    this.paint(coat).lathe(x, z, [[0.2, y], [0.24, y + 0.9], [0.22, y + 1.28], [0.08, y + 1.42]], 8);
    for (const s of [-1, 1]) this.bar([x + s * 0.24, y + 1.26, z], [x + s * 0.2, y + 0.98, z - 0.34], 0.1);
    this.paint(0xd9a07e).ball(x, y + 1.56, z, 0.12, 8);
    return this.paint(hat).lathe(x, z, [[0.135, y + 1.6], [0.1, y + 1.74], [0.02, y + 1.8]], 8);
  }

  /** Log hut of a market, 4 x 2.5 m, its counter along -z. trade = what lies on the counter. */
  hut(trade: number, seed: number, opts: { roof?: number; wall?: number; group?: number } = {}): this {
    const { roof = 0xa84640, wall = TIMBER, group = MARKET } = opts;
    const [w, d, eaves, ridge] = [2, 1.25, 2.12, 2.92];
    const { hi } = this;
    this.dark().paint(0x3a2a1e).box(0, 0, 0, w * 2 - 0.1, 0.16, d * 2 - 0.1);
    this.light(WARM, 0.12, 0, 2.4, 0.5);
    this.logs([-w, -d], [-w, d], 0.12, eaves, wall).logs([w, d], [w, -d], 0.12, eaves, wall).logs([-w, d], [w, d], 0.12, eaves, wall);
    this.paint(wall).tri([-w, eaves, -d], [-w, eaves, d], [-w, ridge - 0.08, 0]).tri([w, eaves, d], [w, eaves, -d], [w, ridge - 0.08, 0]);
    for (const x of [-w, w]) for (const z of [-d, d]) this.box(x, 0.12, z, 0.17, eaves - 0.12, 0.17);
    // Front: painted board below the counter, posts, a beam over the opening.
    const board = [0x1f4a30, 0x8f1f25, 0x6e3f22, 0x1f4a30][seed % 4]!;
    this.logs([w, -d], [w - 0.28, -d], 0.12, eaves, wall).logs([-w + 0.28, -d], [-w, -d], 0.12, eaves, wall);
    this.paint(board).box(0, 0.12, -d + 0.05, w * 2 - 0.5, 0.86, 0.1).paint(wall).box(0, 1.95, -d + 0.06, w * 2 - 0.3, 0.2, 0.12);
    this.paint(0x9c6a3c, BOARDS, 1, 0.12).box(0, 0.96, -d - 0.05, w * 2 - 0.4, 0.06, 0.55);
    if (hi) {
      this.paint(0xe9dcc0).box(0, 0.72, -d - 0.012, w * 1.5, 0.05, 0.02).box(0, 0.28, -d - 0.012, w * 1.5, 0.05, 0.02);
      for (let i = -1; i <= 1; i++) this.keep(() => this.paint(PARTY[(seed + i + 5) % 5]!).box(i * 0.95, 0.4, -d - 0.014, 0.34, 0.24, 0.02));
    }
    // Inside: red cloth on the walls, lit by warm bulbs.
    this.light(WARM, 1.1, 0.9, 2.4, 1.5).paint(0x8f2a2c);
    this.quad([w - 0.05, 0.9, d - 0.1], [-w + 0.05, 0.9, d - 0.1], [-w + 0.05, eaves, d - 0.1], [w - 0.05, eaves, d - 0.1]);
    this.quad([-w + 0.06, 0.9, d], [-w + 0.06, 0.9, -d], [-w + 0.06, eaves, -d], [-w + 0.06, eaves, d]).quad([w - 0.06, 0.9, -d], [w - 0.06, 0.9, d], [w - 0.06, eaves, d], [w - 0.06, eaves, -d]);
    this.light(WARM, 0.3, 0, 3, 0.1);
    // Roof with a low cross gable over the front.
    const [ox, oz] = [w + 0.32, d + 0.42];
    const drop = ((ridge - eaves) / d) * 0.42;
    const slope = (s: number, from: number, to: number, up = 0) => {
      const pts: [P3, P3, P3, P3] = [[from, eaves - drop + up, s * oz], [to, eaves - drop + up, s * oz], [to, ridge + up, 0], [from, ridge + up, 0]];
      return s > 0 ? pts : ([pts[1], pts[0], pts[3], pts[2]] as [P3, P3, P3, P3]);
    };
    this.paint(roof, SCALLOP, 0.3, 0.26).quad(...slope(1, -ox, ox)).quad(...slope(-1, -ox, ox));
    this.paint(0x5c3a22);
    for (const s of [1, -1]) {
      const [a, b, c, e] = slope(s, -ox, ox, -0.06);
      this.quad(b, a, e, c);
    }
    if (hi) {
      // Pale round edge of the last row of shingles.
      this.paint(0xd98a8a);
      for (const s of [1, -1]) for (let i = 0; i < 16; i++) {
        const [c, r] = [-ox + ((i + 0.5) / 16) * ox * 2, ox / 16];
        const y = eaves - drop, z = s * (oz + 0.005);
        this.tri([c + s * -r, y + 0.03, z], [c + s * -r * 0.6, y - 0.1, z], [c + s * r * 0.6, y - 0.1, z]).tri([c + s * -r, y + 0.03, z], [c + s * r * 0.6, y - 0.1, z], [c + s * r, y + 0.03, z]);
      }
    }
    const [gw, gh] = [1.35, 0.78], front = -oz - 0.1, back = -0.2;
    this.paint(roof, SCALLOP, 0.3, 0.26);
    const foot = eaves - drop + 0.02;
    this.quad([gw, foot, back], [gw, foot, front], [0, foot + gh, front], [0, foot + gh, 0.3]);
    this.quad([-gw, foot, front], [-gw, foot, back], [0, foot + gh, 0.3], [0, foot + gh, front]);
    this.paint(0x842628).light(WARM, 1.2, 1.8, 2.8, 0.5).tri([gw, foot, front + 0.12], [-gw, foot, front + 0.12], [0, foot + gh, front + 0.12]).dark();
    this.garland(Decor.arc([gw + 0.12, foot - 0.02, front - 0.02], [0, foot + gh + 0.12, front - 0.02], [-gw - 0.12, foot - 0.02, front - 0.02], hi ? 5 : 1), hi ? 0.19 : 0.13, seed, [RED, 0xd9a62e, RED]);
    this.solid('Market hut').block([[-ox, oz], [ox, oz], [ox, -oz], [-ox, -oz]], 1.7, eaves + 0.1).block([[-ox, 0.8], [ox, 0.8], [ox, -0.8], [-ox, -0.8]], 1.9, mix(eaves, ridge, 0.62)).block([[-ox, 0.25], [ox, 0.25], [ox, -0.25], [-ox, -0.25]], 1.9, ridge).block([[-w, d], [w, d], [w, -d], [-w, -d]], -0.5, 1.8).solid(null);
    // Bulbs below the eaves and along the garland.
    for (let i = 0; i < 13; i++) this.bulb(-w + 0.1 + (i / 12) * (w * 2 - 0.2), 1.9 - (i & 1) * 0.05, -oz + 0.08, WARM, { size: 0.34, group, day: 0.4 });
    for (let i = 0; i < 9; i++) {
      const t = i / 4 - 1;
      this.bulb(t * (gw + 0.05), foot + gh * (1 - Math.abs(t)) + 0.05, front - 0.2, WHITE, { size: 0.3, group, day: 0.25 });
    }
    this.bulb(0, 1.75, 0.1, WARM, { size: 1.7, group, day: 0.12 });
    this.tag('shut', (k) => k.paint(wall, BOARDS, 1, 0.16).box(0, 1.02, -d + 0.03, w * 2 - 0.56, 0.95, 0.06));
    this.tag('open', (k) => k.light(WARM, 1).seller(((seed * 7) % 5) * 0.4 - 0.8, 0.16, 0.25, [0x2d3b52, 0x44302a, 0x24463a][seed % 3]!, [RED, 0x2f5f3c, 0xe9e2d0][seed % 3]!).dark());
    this.tag('rich', (k) => k.goods(trade, seed));
    return this;
  }

  /** Path over a gable: from a up to the top and down to b. */
  static arc(a: P3, top: P3, b: P3, n: number): P3[] {
    const out: P3[] = [];
    for (let i = 0; i <= n * 2; i++) {
      const [p, q, t] = i <= n ? [a, top, i / n] : [top, b, i / n - 1];
      out.push([mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)]);
    }
    return out;
  }

  /** Goods on the counter of a hut, on a table cloth. */
  private goods(trade: number, seed: number): void {
    const rng = new Rng(seed * 77 + trade);
    this.light(WARM, 1.3, 0.8, 2, 1.6);
    this.paint(trade % 2 ? 0xb3202a : 0x2a6a3c, GINGHAM, 0.16).box(0, 1.02, -1.27, 3.3, 0.02, 0.5).quad([1.65, 0.8, -1.53], [-1.65, 0.8, -1.53], [-1.65, 1.03, -1.53], [1.65, 1.03, -1.53]);
    const y = 1.04;
    if (trade === 0) {
      // Cheese and fudge in round stacks.
      for (let i = 0; i < 22; i++) this.paint([0xd8872a, 0xa3222a, 0xe8d9a0, 0x3a6b35, 0x552040][i % 5]!).cyl(-1.5 + i * 0.142, y, -1.38 + (i % 3) * 0.13, 0.06, 0.09 + rng.next() * 0.2, 7);
    } else if (trade === 1) {
      // Wooden toys and stockings on the back wall.
      for (let i = 0; i < 12; i++) this.paint([RED, 0xe8dcc0, 0x2f5f3c][i % 3]!).box(-1.6 + i * 0.29, 1.4 + (i & 1) * 0.14, 1.06, 0.16, 0.36, 0.05).box(-1.55 + i * 0.29, 1.36 + (i & 1) * 0.14, 1.05, 0.24, 0.12, 0.05);
      for (let i = 0; i < 12; i++) this.paint([0xc98f4a, 0xb3202a, 0x3d6fa8][i % 3]!).box(-1.5 + i * 0.27, y, -1.3, 0.13, 0.1 + rng.next() * 0.14, 0.13);
    } else if (trade === 2) {
      // Glass baubles that hang in the opening.
      for (let i = 0; i < 16; i++) {
        const [x, h] = [-1.6 + i * 0.213, 1.5 + rng.next() * 0.32];
        this.line([x, 1.95, -1.1], [x, h, -1.1], 0xc8b890).paint(PARTY[i % 5]!).ball(x, h - 0.06, -1.1, 0.065, 7);
      }
      for (let i = 0; i < 10; i++) this.paint(0xe9e2d0).ball(-1.4 + i * 0.31, y + 0.07, -1.32, 0.07, 7);
    } else {
      // Warm drinks and food: pots, cups and a tray.
      for (const x of [-1.1, -0.5]) this.paint(0x9aa0a4).cyl(x, y, -1.2, 0.17, 0.3, 10).paint(0x3a3d40).cyl(x, y + 0.3, -1.2, 0.18, 0.03, 10);
      for (let i = 0; i < 12; i++) this.paint(i & 1 ? 0xb3202a : 0xeee6d6).cyl(0.1 + (i % 6) * 0.13, y, -1.4 + (i > 5 ? 0.14 : 0), 0.045, 0.11, 6, 0.055);
      this.paint(0xc98f4a).box(1.25, y, -1.3, 0.6, 0.09, 0.36);
    }
    this.dark();
  }
}
