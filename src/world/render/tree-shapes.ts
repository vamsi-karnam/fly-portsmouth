/** Tree models and their leaf pictures, all made by code. A model is one unit high; each tree scales it. */
import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { Rng } from '../../core/rng';

/** Squares of the picture: leaves, bare twigs, needles, palm leaf. Bark uses a plain corner of the twig square. */
export const CELL = { leaf: 0, twig: 1, needle: 2, palm: 3 } as const;
const SIZE = 256;

/** Red holds the brightness, alpha the shape. The shader gives the colour, so one picture serves all seasons. */
export function leafPicture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE * 4;
  canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  const rng = new Rng(77);
  const grey = (v: number) => `rgb(${v | 0},${v | 0},${v | 0})`;

  // Leaves: small pointed ovals, dark ones first, bright ones on top.
  for (let i = 0; i < 230; i++) {
    const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 104 * (0.75 + 0.25 * Math.sin(a * 5 + 1));
    c.save();
    c.translate(SIZE / 2 + Math.cos(a) * r, SIZE / 2 + Math.sin(a) * r);
    c.rotate(rng.next() * Math.PI * 2);
    c.fillStyle = grey(95 + (i / 230) * 120 + rng.next() * 40);
    const l = 9 + rng.next() * 9;
    c.beginPath();
    c.moveTo(-l, 0);
    c.quadraticCurveTo(0, -l * 0.62, l, 0);
    c.quadraticCurveTo(0, l * 0.62, -l, 0);
    c.fill();
    c.restore();
  }

  const twig = (x: number, y: number, angle: number, length: number, width: number, depth: number): void => {
    const steps = 4;
    c.lineWidth = width;
    c.strokeStyle = grey(120 + rng.next() * 60);
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 0; i < steps; i++) {
      angle += (rng.next() - 0.5) * 0.5;
      x += (Math.cos(angle) * length) / steps;
      y += (Math.sin(angle) * length) / steps;
      c.lineTo(x, y);
      if (depth > 0) {
        c.stroke();
        twig(x, y, angle + (rng.next() < 0.5 ? -1 : 1) * (0.4 + rng.next() * 0.6), length * (0.5 + rng.next() * 0.25), width * 0.62, depth - 1);
        c.lineWidth = width * (1 - i / steps / 2);
        c.beginPath();
        c.moveTo(x, y);
      }
    }
    c.stroke();
  };
  c.save();
  c.beginPath();
  c.rect(SIZE + 1, 1, SIZE - 2, SIZE - 2);
  c.clip();
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) twig(SIZE * 1.5 + (i - 1) * 26, SIZE - 8, -Math.PI / 2 + (i - 1) * 0.42, 150, 5.5, 3);
  c.fillStyle = grey(150);
  c.fillRect(SIZE + 2, SIZE - 14, 12, 12);
  c.restore();

  // Needles: a drooping branch with short strokes.
  c.save();
  c.beginPath();
  c.rect(SIZE * 2, 0, SIZE, SIZE);
  c.clip();
  for (let i = 0; i < 620; i++) {
    const t = Math.pow(rng.next(), 0.8);
    const x = SIZE * 2.5 + (rng.next() - 0.5) * SIZE * (0.94 - t * 0.55), y = 12 + t * 226;
    c.strokeStyle = grey(80 + (i / 620) * 130 + rng.next() * 30);
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rng.next() - 0.5) * 12, y + 12 + rng.next() * 12);
    c.stroke();
  }
  c.restore();

  // Palm leaf: a rib with long narrow leaflets.
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const y = 6 + t * 244;
    const l = 112 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.95)) + 6;
    for (const side of [-1, 1]) {
      c.fillStyle = grey(130 + rng.next() * 90);
      c.beginPath();
      c.moveTo(SIZE * 3.5, y - 3);
      c.lineTo(SIZE * 3.5 + side * l, y + 22 + rng.next() * 6);
      c.lineTo(SIZE * 3.5, y + 3);
      c.fill();
    }
  }
  c.fillStyle = grey(170);
  c.fillRect(SIZE * 3.5 - 2.5, 4, 5, SIZE - 8);

  const texture = new CanvasTexture(canvas);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

type Point = [number, number, number];

class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  /** cell (-1 = bark), random number, sway. */
  readonly leaf: number[] = [];
  readonly index: number[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, cell: number, random: number, sway: number): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.position.push(x, y, z);
    this.normal.push(nx / l, ny / l, nz / l);
    this.uv.push(cell < 0 ? (1.03 + u * 0.02) / 4 : (cell + 0.02 + u * 0.96) / 4, cell < 0 ? 0.03 : 0.01 + v * 0.98);
    this.leaf.push(cell, random, sway);
    return this.position.length / 3 - 1;
  }

  /** Tapered round branch between two points. */
  branch(a: Point, b: Point, ra: number, rb: number, sides: number): void {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(dx, dy, dz) || 1;
    const [tx, ty, tz] = [dx / l, dy / l, dz / l];
    let [ux, uy, uz] = Math.abs(ty) > 0.9 ? [1, 0, 0] : [-tz, 0, tx];
    const d = ux * tx + uy * ty + uz * tz;
    ux -= d * tx; uy -= d * ty; uz -= d * tz;
    const ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    const [vx, vy, vz] = [ty * uz - tz * uy, tz * ux - tx * uz, tx * uy - ty * ux];
    const first = this.position.length / 3;
    for (let i = 0; i <= sides; i++) {
      const p = (i / sides) * Math.PI * 2;
      const c = Math.cos(p), s = Math.sin(p);
      const [nx, ny, nz] = [ux * c + vx * s, uy * c + vy * s, uz * c + vz * s];
      this.vertex(a[0] + nx * ra, a[1] + ny * ra, a[2] + nz * ra, nx, ny, nz, i / sides, 0, -1, 0, a[1] * a[1] * 0.5);
      this.vertex(b[0] + nx * rb, b[1] + ny * rb, b[2] + nz * rb, nx, ny, nz, i / sides, 1, -1, 0, b[1] * b[1] * 0.5);
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2;
      this.index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }

  /** Flat card with a leaf picture. Its light comes from the shape of the crown, not from the card. */
  card(p: Point, right: Point, up: Point, half: number, shade: Point, cell: number, random: number): void {
    const at = (s: number, t: number, u: number, v: number) => this.vertex(
      p[0] + (right[0] * s + up[0] * t) * half, p[1] + (right[1] * s + up[1] * t) * half, p[2] + (right[2] * s + up[2] * t) * half,
      p[0] - shade[0] + right[0] * s * half * 0.7, p[1] - shade[1] + up[1] * t * half * 0.7 + 0.06, p[2] - shade[2] + right[2] * s * half * 0.7, u, v, cell, random, 0.35 + p[1] * 0.65,
    );
    const a = at(-1, -1, 0, 0), b = at(1, -1, 1, 0), c = at(1, 1, 1, 1), d = at(-1, 1, 0, 1);
    this.index.push(a, b, c, a, c, d);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aLeaf', new BufferAttribute(new Float32Array(this.leaf), 3));
    g.setIndex(this.index);
    return g;
  }
}

const unit = (p: Point): Point => {
  const l = Math.hypot(...p) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
};
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Round crown on branches. "low" is where the crown starts, "wide" its half width. */
export function broadleaf(seed: number, low: number, wide: number, cards: number): BufferGeometry {
  const rng = new Rng(seed);
  const b = new Builder();
  const lean: Point = [(rng.next() - 0.5) * 0.05, low + 0.12, (rng.next() - 0.5) * 0.05];
  b.branch([0, -0.02, 0], [lean[0] * 0.4, low * 0.5, lean[2] * 0.4], 0.028, 0.02, 7);
  b.branch([lean[0] * 0.4, low * 0.5, lean[2] * 0.4], lean, 0.02, 0.014, 6);
  const middle = (1 + low) / 2;
  const tall = (1 - low) / 2;
  const centre: Point = [0, middle - tall * 0.25, 0];
  const limbs = 7;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + rng.next() * 0.7;
    const up = 0.25 + rng.next() * 0.75;
    const from: Point = [lean[0] * 0.8, low * (0.72 + rng.next() * 0.4) + 0.05, lean[2] * 0.8];
    const reach = wide * (0.5 + rng.next() * 0.3) * (1.15 - up * 0.6);
    const to: Point = [Math.cos(a) * reach, low + (1 - low) * up * 0.78, Math.sin(a) * reach];
    b.branch(from, to, 0.012, 0.004, 4);
    for (let k = 0; k < 2; k++) {
      const t = 0.45 + rng.next() * 0.4;
      const m: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
      const a2 = a + (k ? 0.9 : -0.9) + (rng.next() - 0.5) * 0.5;
      b.branch(m, [m[0] + Math.cos(a2) * wide * 0.34, m[1] + 0.08 + rng.next() * 0.1, m[2] + Math.sin(a2) * wide * 0.34], 0.006, 0.0025, 3);
    }
  }
  // Cards on a lumpy shell, with some inside so the crown is not hollow. Golden angle steps spread them evenly.
  for (let i = 0; i < cards; i++) {
    const y = 1 - (2 * (i + 0.5)) / cards;
    const a = i * 2.39996 + rng.next() * 0.5;
    const r = Math.sqrt(1 - y * y);
    const lump = 0.72 + 0.28 * Math.sin(a * 3 + seed) * Math.sin(y * 4 + seed * 2);
    const deep = i % 5 === 0 ? 0.45 : 0.8;
    const p: Point = [Math.cos(a) * r * wide * lump * deep, middle + y * tall * 0.86 * (deep < 0.5 ? 0.6 : 1) * (0.86 + lump * 0.14), Math.sin(a) * r * wide * lump * deep];
    // Twigs grow up and out, so the card stands up and turns its face at random around that direction.
    const out = unit([p[0] - centre[0], p[1] - centre[1] + 0.12, p[2] - centre[2]]);
    const turn = rng.next() * Math.PI;
    const side = unit(cross(out, [Math.cos(turn), 0.3, Math.sin(turn)]));
    b.card(p, side, out, wide * (0.42 + rng.next() * 0.16), centre, CELL.leaf, rng.next());
  }
  return b.build();
}

export function conifer(seed: number): BufferGeometry {
  const rng = new Rng(seed);
  const b = new Builder();
  b.branch([0, -0.02, 0], [0, 0.95, 0], 0.024, 0.004, 6);
  const tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = 0.16 + f * 0.78;
    const reach = 0.24 * (1 - f) + 0.035;
    const n = Math.round(8 - f * 4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * 0.7 + rng.next() * 0.3;
      const d: Point = [Math.cos(a), 0, Math.sin(a)];
      const down = unit([d[0] * 0.8, -0.6, d[2] * 0.8]);
      const p: Point = [d[0] * reach * 0.55, y - reach * 0.2, d[2] * reach * 0.55];
      const side = unit(cross(down, [0, 1, 0]));
      b.card(p, side, [-down[0], -down[1], -down[2]], reach * 0.78, [0, y - 0.15, 0], CELL.needle, rng.next());
    }
  }
  return b.build();
}

export function palm(seed: number): BufferGeometry {
  const rng = new Rng(seed);
  const b = new Builder();
  const top: Point = [0.05, 0.74, 0.02];
  b.branch([0, -0.02, 0], [0.01, 0.35, 0], 0.036, 0.026, 8);
  b.branch([0.01, 0.35, 0], top, 0.026, 0.03, 8);
  const leaves = 17;
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.39996;
    const d: Point = [Math.cos(a), 0, Math.sin(a)];
    const side: Point = [-d[2], 0, d[0]];
    const length = 0.36 + rng.next() * 0.07;
    let p: Point = [top[0], top[1], top[2]];
    let angle = 0.95 - (i / leaves) * 1.5;
    const parts = 4;
    let last: [number, number] | null = null;
    for (let k = 0; k <= parts; k++) {
      const w = 0.075;
      const v = 1 - k / parts;
      const n: Point = [-Math.sin(angle) * d[0] * 0.5, 1, -Math.sin(angle) * d[2] * 0.5];
      const l = b.vertex(p[0] - side[0] * w, p[1] - 0.02, p[2] - side[2] * w, n[0] - side[0] * 0.4, n[1], n[2] - side[2] * 0.4, 0, v, CELL.palm, 0.5, 0.6 + k * 0.25);
      const r = b.vertex(p[0] + side[0] * w, p[1] - 0.02, p[2] + side[2] * w, n[0] + side[0] * 0.4, n[1], n[2] + side[2] * 0.4, 1, v, CELL.palm, 0.5, 0.6 + k * 0.25);
      if (last) b.index.push(last[0], last[1], r, last[0], r, l);
      last = [l, r];
      angle -= 0.38;
      p = [p[0] + (d[0] * Math.cos(angle) * length) / parts, p[1] + (Math.sin(angle) * length) / parts, p[2] + (d[2] * Math.cos(angle) * length) / parts];
    }
  }
  return b.build();
}
