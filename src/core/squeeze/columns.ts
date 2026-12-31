/**
 * What the coder knows about each column of the city files: which earlier numbers are a hint for the next one. The packer runs
 * the same functions, so a value goes in as v and comes out again: `v[i] = coder.number(v[i])` packs and unpacks.
 */
import type { Coder } from './coder.ts';

/** Columns by name. Byte columns ("dxl", "dxh") are joined here. */
export type Columns = Record<string, Int32Array>;
/** bits: a column of codes with so many bits. */
type Bits = (name: string) => number;

/** Length of a number in bits, with its sign: a rough size. */
const size = (v: number): number => (v < 0 ? Math.clz32(-v) - 32 : 32 - Math.clz32(v));
const clip = (v: number, most: number): number => (v > most ? most : v < -most ? -most : v);
const NONE = new Int32Array(0);

/** Gives each column its own number, in the order of the first use. */
class Walk {
  private readonly kinds = new Map<string, number>();
  readonly coder: Coder;
  private readonly columns: Columns;
  private readonly bits: Bits;

  constructor(coder: Coder, columns: Columns, bits: Bits) {
    this.coder = coder;
    this.columns = columns;
    this.bits = bits;
  }

  kind(name: string): number {
    let k = this.kinds.get(name);
    if (k === undefined) this.kinds.set(name, (k = this.kinds.size));
    return k;
  }

  col(name: string): Int32Array {
    return this.columns[name] ?? NONE;
  }

  /** One column from its first to its last entry. hint: calls coder.look() with p and q, the two entries before. */
  numbers(name: string, hint: (kind: number, i: number, p: number, q: number) => void): Int32Array {
    const v = this.col(name), kind = this.kind(name), { coder } = this;
    for (let i = 0, p = 0, q = 0; i < v.length; i++) {
      hint(kind, i, p, q);
      q = p;
      p = v[i] = coder.number(v[i]!);
    }
    return v;
  }

  codes(name: string, hint: (kind: number, i: number, p: number, q: number) => void): Int32Array {
    const v = this.col(name), kind = this.kind(name), { coder } = this, bits = this.bits(name);
    for (let i = 0, p = 0, q = 0; i < v.length; i++) {
      hint(kind, i, p, q);
      q = p;
      p = v[i] = coder.symbol(v[i]!, bits);
    }
    return v;
  }
}

// ---------------------------------------------------------------- terrain

/** The file has steps from the mean of the left and the upper neighbour. The slopes around tell more than that mean. */
function grid(w: Walk, name: string, nx: number, nz: number): void {
  const { coder } = w;
  const steps = w.col(name), kind = w.kind(name);
  const value = new Int32Array(nx * nz);
  for (let row = 0, at = 0; row < nz; row++) {
    for (let k = 0; k < nx; k++, at++) {
      const up = row ? value[at - nx]! : 0, left = k ? value[at - 1]! : up;
      const corner = row && k ? value[at - nx - 1]! : up, next = row && k < nx - 1 ? value[at - nx + 1]! : up;
      const guess = (left + up) >> 1;
      const zone = guess >= 20 ? 2 : guess > -35 ? 1 : 0;
      const unit = zone === 2 ? 3 : zone === 1 ? 5 : 9;
      const a = k ? steps[at - 1]! : 0, b = row ? steps[at - nx]! : 0;
      const c = row && k ? steps[at - nx - 1]! : 0, d = row && k < nx - 1 ? steps[at - nx + 1]! : 0;
      const slope = left + up - corner - guess, turn = left + ((next - corner) >> 1) - guess;
      let v = steps[at]!;
      // Water and level ground: nothing changes around, so nearly always nothing changes here.
      if (!(a | b | c | d | slope | turn) && !coder.flag(v ? 1 : 0, kind * 3 + zone)) v = 0;
      else {
        const farUp = row > 1 ? value[at - 2 * nx]! : up, farLeft = k > 1 ? value[at - 2]! : left;
        const e1 = clip(Math.round((slope * 2) / unit), 40), e2 = clip(Math.round((turn * 2) / unit), 40);
        const e3 = clip(Math.round((2 * left - farLeft + 2 * up - farUp - 2 * guess) / unit), 40);
        const rough = Math.min(15, Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d)) * 4 + zone;
        coder.look(kind, 5, e1 * 64 + rough, e2 * 64 + rough, clip(a, 6) * 1024 + clip(b, 6) * 64 + clip(c, 3) * 8 + zone, e3 * 128 + e2, clip(e1, 12) * 1024 + clip(e2, 12) * 32 + clip(d, 7));
        v = coder.number(v);
      }
      steps[at] = v;
      value[at] = guess + v * unit;
    }
  }
}

// ---------------------------------------------------------------- lines

/**
 * Outlines of buildings. Walls meet at right angles, so each wall runs along the one two places before it, and the last stored
 * wall ends where the closing wall can reach the start. The longer coordinate comes first; the shorter one follows from the direction.
 */
function outlines(w: Walk): void {
  const { coder } = w;
  const n = w.col('n'), dx = w.col('dx'), dz = w.col('dz'), along = w.kind('along'), across = w.kind('across');
  // The walls themselves: from the third one on the file has the sum with the wall two places before.
  const wx = new Int32Array(dx.length), wz = new Int32Array(dx.length);
  let px = 0, pz = 1;
  for (let i = 0, d = 0; i < n.length; i++) {
    const walls = n[i]! - 1, corners = Math.min(n[i]!, 9);
    let miss = 0, sx = 0, sz = 0;
    for (let k = 0; k < walls; k++, d++) {
      const paired = k > 1;
      const ax = paired ? wx[d - 2]! : k ? -wz[d - 1]! : px, az = paired ? wz[d - 2]! : k ? wx[d - 1]! : pz;
      const xFirst = Math.abs(ax) >= Math.abs(az);
      const main = xFirst ? ax : az, side = xFirst ? az : ax, one = xFirst ? dx : dz, two = xFirst ? dz : dx;
      let end = 0;
      if (k === walls - 1 && k > 2) end = Math.round((1 - (sx * ax + sz * az) / (ax * ax + az * az || 1)) * main);
      const turn = Math.min(k, 5), left = Math.min(walls - k, 4), large = size(Math.abs(main));
      const lastOne = k > 2 ? size(one[d - 1]!) : 0, lastTwo = k > 2 ? size(two[d - 1]!) : 0;
      coder.look(along, 5, turn * 100 + corners, k * 1000 + n[i]!, turn * 10000 + lastOne * 100 + lastTwo, turn * 1000 + left * 100 + large, (paired ? 100000 : 0) + clip(k > 3 ? one[d - 2]! : 99, 100) * 10 + left);
      const a = (one[d] = coder.number(one[d]! - end) + end);
      const short = main ? Math.round((a * side) / main) : 0;
      const share = main ? Math.min(20, Math.round((4 * Math.abs(a)) / Math.abs(main))) : 21, long = size(Math.abs(a - end));
      coder.look(across, 5, turn * 100 + long, turn * 1000 + share * 10, turn * 100 + large, turn * 10000 + clip(miss, 9) * 100 + long, Math.min(3, k) * 100000 + clip(a, 30) * 100 + clip(short, 30));
      miss = coder.number(two[d]! - short);
      two[d] = miss + short;
      wx[d] = dx[d]! - (paired ? ax : 0);
      wz[d] = dz[d]! - (paired ? az : 0);
      sx += wx[d]!;
      sz += wz[d]!;
    }
    if (walls > 0) {
      px = wx[d - walls]!;
      pz = wz[d - walls]!;
    }
  }
}

/** Coast lines and borders of the ground: each step is a little like the one before. */
function borders(w: Walk, prefix: string, type: Int32Array): void {
  const { coder } = w;
  const n = w.col(`${prefix}n`), dx = w.col(`${prefix}dx`), dz = w.col(`${prefix}dz`), along = w.kind('along'), across = w.kind('across');
  for (let i = 0, d = 0; i < n.length; i++) {
    let ax = 0, az = 0, bx = 0, bz = 0;
    const t = type[i]!;
    for (let k = 1; k < n[i]!; k++, d++) {
      const xFirst = Math.abs(ax) >= Math.abs(az);
      const main = xFirst ? ax : az, side = xFirst ? az : ax, main2 = xFirst ? bx : bz, side2 = xFirst ? bz : bx, one = xFirst ? dx : dz, two = xFirst ? dz : dx;
      const turn = Math.min(k, 3), before = size(main) * 100 + size(side);
      coder.look(along, 5, turn * 100 + t, before, before * 1000 + size(main2) * 30 + size(side2), clip(main, 60) * 200 + turn, t * 1000 + size(main));
      const a = (one[d] = coder.number(one[d]!));
      const straight = main ? clip(Math.round((a * side) / main), 3000) : 0;
      const bent = main2 && main ? clip(Math.round(a * ((2 * side) / main - side2 / main2)), 3000) : straight;
      const long = size(a);
      coder.look(across, 5, long * 100 + t, long * 100 + size(straight), clip(a, 40) * 100 + clip(straight, 40), long * 10000 + before, clip(straight, 60) * 200 + clip(bent, 60));
      two[d] = coder.number(two[d]!);
      bx = ax;
      bz = az;
      ax = dx[d]!;
      az = dz[d]!;
    }
  }
}

/** Points in the order of a walk through the city. */
function points(w: Walk, x: string, z: string, hint: (i: number) => number): void {
  const { coder } = w;
  const xs = w.numbers(x, (kind, i, p, q) => coder.look(kind, 4, 0, size(p), size(p) * 100 + size(q), hint(i)));
  w.numbers(z, (kind, i, p) => coder.look(kind, 4, size(xs[i]!), size(p), size(xs[i]!) * 100 + size(p), hint(i) * 100 + size(xs[i]!)));
}

// ---------------------------------------------------------------- files

const terrain = (w: Walk, meta: { fine: number[]; far: number[] }): void => {
  grid(w, 'h', meta.fine[3]!, meta.fine[4]!);
  grid(w, 'far', meta.far[3]!, meta.far[4]!);
};

const ground = (w: Walk): void => {
  const { coder } = w;
  const type = w.codes('type', (kind, _, p, q) => coder.look(kind, 3, p, p * 256 + q, 0));
  w.codes('ring', (kind, i, p) => coder.look(kind, 3, type[i]!, type[i]! * 2 + p, type[i]! * 256 + (type[i - 1] ?? 0)));
  w.numbers('n', (kind, i, p) => coder.look(kind, 4, type[i]!, size(p), type[i]! * 100 + size(p), 0));
  points(w, 'x', 'z', (i) => type[i]!);
  borders(w, '', type);
  const kinds = w.codes('ckind', (kind, _, p) => coder.look(kind, 1, p));
  w.numbers('cn', (kind) => coder.look(kind, 1, 0));
  points(w, 'cx', 'cz', () => 0);
  borders(w, 'c', kinds);
  for (const name of ['bx', 'bz']) {
    const v = w.col(name), kind = w.kind(name);
    for (let i = 0, p = 0, step = 0; i < v.length; i++, p = v[i - 1]!) {
      coder.look(kind, 2, 0, size(step));
      step = coder.number(v[i]! - p);
      v[i] = p + step;
    }
  }
};

const roads = (w: Walk): void => {
  const { coder } = w;
  const cls = w.codes('cls', (kind, _, p, q) => coder.look(kind, 3, p, p * 256 + q, 0));
  const name = w.numbers('name', (kind, i, p, q) => coder.look(kind, 4, p, cls[i]!, cls[i]! * 65536 + p, q));
  // 1 when the edge before belongs to the same street.
  const same = (i: number) => (i && name[i] && name[i] === name[i - 1] ? 1 : 0);
  const flags = w.numbers('flags', (kind, i, p) => coder.look(kind, 4, cls[i]!, cls[i]! * 65536 + p, name[i]! * 16 + cls[i]!, (p * 2 + same(i)) * 16 + cls[i]!));
  w.numbers('layer', (kind, i, p) => coder.look(kind, 2, flags[i]!, cls[i]! * 16 + p));
  const width = w.codes('width', (kind, i, p) => coder.look(kind, 4, cls[i]!, cls[i]! * 512 + p * 2 + same(i), flags[i]! * 16 + cls[i]!, name[i]! * 16 + cls[i]!));
  w.codes('speed', (kind, i, p) => coder.look(kind, 3, cls[i]!, cls[i]! * 512 + p * 2 + same(i), name[i]! * 16 + cls[i]!));
  const there = w.codes('lanesF', (kind, i) => coder.look(kind, 3, cls[i]! * 256 + width[i]!, flags[i]! * 16 + cls[i]!, width[i]! * 2048 + flags[i]!));
  w.codes('lanesB', (kind, i) => coder.look(kind, 3, there[i]! * 4096 + (flags[i]! & 1) * 256 + width[i]!, flags[i]! * 16 + there[i]!, cls[i]! * 256 + width[i]!));
  w.numbers('flow', (kind, i, p) => coder.look(kind, 4, cls[i]!, same(i) * 65536 + p, name[i]!, name[i]! * 65536 + p));
  points(w, 'nodeX', 'nodeZ', () => 0);
  const a = w.numbers('a', (kind, i, p, q) => coder.look(kind, 3, p, p * 256 + q, cls[i]!));
  const b = w.numbers('b', (kind, i, p, q) => {
    const fresh = Math.min(a[i]!, 3);
    coder.look(kind, 5, clip(p, 200) * 16 + fresh, cls[i]!, size(p), fresh * 256 + same(i), fresh * 1024 + clip(p, 9) * 16 + clip(q, 7));
  });

  // The ends of an edge are known now, and its points lie between them.
  const nodeX = Int32Array.from(w.col('nodeX')), nodeZ = Int32Array.from(w.col('nodeZ')), from = new Int32Array(a.length);
  for (let i = 1; i < nodeX.length; i++) {
    nodeX[i] = nodeX[i]! + nodeX[i - 1]!;
    nodeZ[i] = nodeZ[i]! + nodeZ[i - 1]!;
  }
  for (let i = 0, at = 0; i < a.length; i++) from[i] = at += a[i]!;
  const n = w.numbers('n', (kind, i, p) => {
    const to = from[i]! + b[i]!;
    const far = size((Math.abs(nodeX[to]! - nodeX[from[i]!]!) + Math.abs(nodeZ[to]! - nodeZ[from[i]!]!)) >> 2);
    coder.look(kind, 4, cls[i]! * 32 + far, far, cls[i]! * 256 + p, (flags[i]! & 15) * 32 + far);
  });
  const dx = w.col('dx'), dz = w.col('dz'), along = w.kind('along'), across = w.kind('across');
  for (let i = 0, d = 0; i < n.length; i++) {
    const to = from[i]! + b[i]!;
    let restX = nodeX[to]! - nodeX[from[i]!]!, restZ = nodeZ[to]! - nodeZ[from[i]!]!, px = 0, pz = 0;
    for (let k = 0; k < n[i]!; k++, d++) {
      const left = n[i]! - k + 1, few = Math.min(left, 9);
      const xFirst = Math.abs(restX) >= Math.abs(restZ);
      const rest = xFirst ? restX : restZ, other = xFirst ? restZ : restX, main = xFirst ? px : pz, side = xFirst ? pz : px, one = xFirst ? dx : dz, two = xFirst ? dz : dx;
      // Seen in the direction of the end, so most steps are positive.
      const way = rest < 0 ? -1 : 1, mean = Math.round((rest * way) / left), about = size(mean);
      coder.look(along, 5, about * 16 + few, size(main * way) * 100 + about, clip(mean, 100), (size(main * way) * 100 + size(side)) * 7 + 1, (Math.min(k, 1) * 16 + few) * 100 + about);
      const s = (one[d] = coder.number(one[d]! * way) * way);
      const straight = rest ? clip(Math.round((s * other) / rest), 2000) : 0;
      const bent = (main ? clip(Math.round((s * side) / main), 2000) : straight) - straight, long = size(s);
      coder.look(across, 5, long * 16 + few, clip(bent, 40), long * 100 + size(bent), long * 1000 + size(straight) * 30 + Math.min(k, 2), few * 100 + size(other));
      two[d] = coder.number(two[d]! - straight) + straight;
      restX -= px = dx[d]!;
      restZ -= pz = dz[d]!;
    }
  }

  const edge = w.numbers('cEdge', (kind, _, p, q) => coder.look(kind, 3, 0, p, size(q) * 100 + p));
  const type = w.codes('cType', (kind, i, p, q) => coder.look(kind, 4, p, edge[i]!, p * 256 + Math.min(edge[i]!, 5), p * 256 + q));
  const way = w.numbers('cDir', (kind, i, p) => coder.look(kind, 2, type[i]!, type[i]! * 256 + p * 16 + Math.min(edge[i]!, 3)));
  w.numbers('cAt', (kind, i, p) => coder.look(kind, 3, type[i]!, type[i]! * 10 + way[i]!, Math.min(3, edge[i]!) * 1000 + clip(p, 400)));
  w.numbers('cGroup', (kind, i, p, q) => coder.look(kind, 4, type[i]!, p, type[i]! * 65536 + p, q));
};

const places = (w: Walk): void => {
  const { coder } = w;
  const type = w.codes('type', (kind, _, p, q) => coder.look(kind, 2, p, p * 256 + q));
  points(w, 'x', 'z', (i) => type[i]!);
  w.codes('yaw', (kind, i, p) => coder.look(kind, 3, type[i]!, type[i]! * 256 + p, p));
  w.numbers('name', (kind, i, p) => coder.look(kind, 2, type[i]!, type[i]! * 65536 + p));
};

const region = (w: Walk): void => {
  const { coder } = w;
  const type = w.codes('type', (kind, _, p, q) => coder.look(kind, 3, p, p * 256 + q, 0));
  const flags = w.codes('flags', (kind, i, p, q) => coder.look(kind, 3, type[i]!, type[i]! * 256 + p, p * 256 + q));
  const n = w.codes('n', (kind, i, p) => coder.look(kind, 4, type[i]!, p, type[i]! * 256 + flags[i]!, type[i]! * 256 + p));
  points(w, 'x', 'z', (i) => type[i]!);
  outlines(w);
  const x = w.col('x'), z = w.col('z'), dx = w.col('dx'), dz = w.col('dz');
  // The longer of the first two walls, roughly: how large the building is.
  const large = new Int32Array(n.length);
  for (let i = 0, d = 0; i < n.length; d += n[i++]! - 1) {
    const one = Math.abs(dx[d]!) + Math.abs(dz[d]!), two = n[i]! > 2 ? Math.abs(dx[d + 1]!) + Math.abs(dz[d + 1]!) : 0;
    const most = Math.max(one, two), long = size(most);
    large[i] = long * 2 + (long > 1 ? (most >> (long - 2)) & 1 : 0);
  }
  w.numbers('base', (kind, i, p, q) => coder.look(kind, 4, 0, clip(p, 40), size(x[i]!) * 100 + size(z[i]!), size(p) * 100 + size(q)));
  const roof = w.codes('roof', (kind, i, p) => coder.look(kind, 4, type[i]!, type[i]! * 256 + p, flags[i]! * 256 + n[i]!, type[i]! * 4096 + Math.min(n[i]!, 9) * 100 + large[i]!));
  const eaves = w.numbers('eaves', (kind, i, p) => coder.look(kind, 5, type[i]!, type[i]! * 1000 + p, p, type[i]! * 256 + large[i]!, roof[i]! * 64 + (flags[i]! >> 4)));
  w.numbers('rise', (kind, i, p) => coder.look(kind, 5, roof[i]! * 256 + large[i]!, type[i]! * 256 + roof[i]!, roof[i]! * 1000 + p, roof[i]! * 256 + size(eaves[i]!), (roof[i]! * 128 + type[i]!) * 4096 + eaves[i]!));
  w.codes('ridge', (kind, i, p) => coder.look(kind, 4, roof[i]!, roof[i]! * 256 + p, roof[i]! * 256 + n[i]!, roof[i]! * 256 + type[i]!));
  const wall = w.codes('wall', (kind, i, p, q) => coder.look(kind, 4, type[i]!, type[i]! * 256 + p, p * 256 + q, flags[i]! * 256 + p));
  w.codes('roofColour', (kind, i, p, q) => coder.look(kind, 4, roof[i]! * 256 + type[i]!, wall[i]! * 256 + roof[i]!, roof[i]! * 256 + p, p * 256 + q));

  // Rows of joined houses.
  const count = w.codes('rN', (kind, _, p, q) => coder.look(kind, 3, 0, p, p * 256 + q));
  const rowType = w.codes('rT', (kind, i, p) => coder.look(kind, 3, count[i]!, p, Math.min(3, count[i]!) * 256 + p));
  w.codes('rL', (kind, i, p) => coder.look(kind, 3, rowType[i]!, rowType[i]! * 256 + p, count[i]!));
  points(w, 'rX', 'rZ', (i) => Math.min(count[i]!, 30));
  const u = w.col('rU'), v = w.col('rV'), along = w.kind('rU'), across = w.kind('rV');
  for (let i = 0, au = 1, av = 0; i < count.length; i++) {
    // Streets run side by side, so a row often has the direction of the one before.
    const uFirst = Math.abs(au) >= Math.abs(av);
    const main = uFirst ? au : av, side = uFirst ? av : au, one = uFirst ? u : v, two = uFirst ? v : u, houses = Math.min(40, count[i]!);
    const about = size(Math.round((main / Math.max(1, count[i - 1] ?? 0)) * count[i]!));
    coder.look(along, 4, houses, houses * 2 + (main > 0 ? 1 : 0), rowType[i]! * 256 + houses, about * 100 + (houses > 1 ? 1 : 0));
    const a = (one[i] = coder.number(one[i]!));
    const level = main ? Math.round((a * side) / main) : 0, long = size(a);
    coder.look(across, 4, long * 100 + houses, size(level) * 100 + long, houses, clip(level, 60) * 256 + clip(a, 60));
    two[i] = coder.number(two[i]! - level) + level;
    au = u[i]!;
    av = v[i]!;
  }
  // Width of one house, in steps of about 0.4 m. No square root of floats: it must be the same everywhere.
  const wide = new Int32Array(count.length);
  for (let i = 0; i < wide.length; i++) {
    const a = Math.abs(u[i]!), b = Math.abs(v[i]!), long = Math.max(a, b) + ((Math.min(a, b) * 3) >> 3);
    wide[i] = Math.round(long / Math.max(1, count[i]!) / 4);
  }
  const deep = w.numbers('rD', (kind, i, p, q) => coder.look(kind, 5, p, wide[i]! * 256 + Math.min(3, count[i]!), rowType[i]! * 1000 + wide[i]!, p * 1000 + q, 0));
  const rx = w.col('rX'), rz = w.col('rZ');
  const low = w.numbers('rB', (kind, i, p) => coder.look(kind, 3, 0, clip(p, 40), size(rx[i]!) * 100 + size(rz[i]!)));
  w.numbers('rS', (kind, i, p) => coder.look(kind, 4, Math.min(40, count[i]!), p, size(u[i]!) * 100 + size(v[i]!), size(low[i]!)));
  const rowRoof = w.codes('rF', (kind, i, p) => coder.look(kind, 4, rowType[i]!, p, rowType[i]! * 256 + p, count[i]!));
  const high = w.numbers('rE', (kind, i, p, q) => coder.look(kind, 5, p, rowType[i]! * 256 + rowRoof[i]!, p * 1000 + q, rowType[i]! * 256 + wide[i]!, 0));
  w.numbers('rR', (kind, i, p, q) => coder.look(kind, 5, rowRoof[i]! * 1000 + deep[i]!, rowRoof[i]! * 1000 + p, rowRoof[i]! * 1000 + high[i]!, rowRoof[i]!, (rowRoof[i]! * 512 + p) * 1024 + q));
  const reach = w.numbers('rG', (kind, i, p, q) => coder.look(kind, 5, p, rowType[i]! * 256 + wide[i]!, deep[i]!, p * 1000 + q, 0));
  w.numbers('rH', (kind, i, p) => coder.look(kind, 4, high[i]!, reach[i] ? 1 : 0, p * 1000 + high[i]!, (reach[i] ? 1000 : 0) + p));

  // Each house: which row, and which place in it.
  const houses = w.col('hw').length, row = new Int32Array(houses), place = new Int32Array(houses);
  for (let i = 0, k = 0; i < count.length; i++) for (let j = 0; j < count[i]!; j++, k++) {
    row[k] = i;
    place[k] = Math.min(j, 3);
  }
  const rowWall = w.codes('hw', (kind, k, p, q) => coder.look(kind, 4, place[k]! * 256 + p, (place[k]! * 256 + p) * 256 + q, rowType[row[k]!]! * 256 + p, ((rowThird(k) * 256) + p) * 256 + q));
  function rowThird(k: number): number {
    return k > 2 ? w.col('hw')[k - 3]! : 0;
  }
  const tiles = w.col('hc');
  w.codes('hc', (kind, k, p, q) => coder.look(kind, 5, place[k]! * 256 + p, (place[k]! * 256 + p) * 256 + q, rowWall[k]! * 256 + p, rowType[row[k]!]!, ((k > 2 ? tiles[k - 3]! : 0) * 256 + p) * 256 + q));
  w.codes('hs', (kind, k, p, q) => {
    const last = k + 1 === houses || row[k + 1] !== row[k] ? 1000 : 0, r = row[k]!;
    coder.look(kind, 5, place[k]! * 256 + p, (place[k]! * 256 + p) * 256 + q, last + p, (rowType[r]! * 2 + (reach[r] ? 1 : 0)) * 256 + p, q);
  });

  const kinds = w.codes('tk', (kind, _, p, q) => coder.look(kind, 2, p, p * 256 + q));
  points(w, 'tx', 'tz', () => 0);
  const tx = w.col('tx'), tz = w.col('tz');
  w.codes('th', (kind, i, p, q) => coder.look(kind, 4, kinds[i]!, kinds[i]! * 256 + p, p * 256 + q, size(tx[i]!) * 100 + size(tz[i]!)));
};

const FILES: Record<string, (w: Walk, meta: never) => void> = { terrain, ground, roads, places, region };

/** Packs or unpacks all columns of a file. */
export function columns(coder: Coder, kind: string, meta: unknown, cols: Columns, bits: Bits): void {
  FILES[kind]!(new Walk(coder, cols, bits), meta as never);
}

/** Text, one byte after the other: the names of streets and places. */
export function text(coder: Coder, bytes: Uint8Array): void {
  const KIND = 70;
  for (let i = 0, a = 0, b = 0, c = 0, d = 0, word = 0; i < bytes.length; i++) {
    const pair = a * 256 + b, three = pair * 256 + c;
    coder.look(KIND, 5, a, pair, three, Math.imul(three, 31) + d * 77777, word);
    const v = (bytes[i] = coder.symbol(bytes[i]!, 8));
    d = c;
    c = b;
    b = a;
    a = v;
    word = v < 65 ? 0 : Math.imul(word + v, 0x2f0b4c47);
  }
}
