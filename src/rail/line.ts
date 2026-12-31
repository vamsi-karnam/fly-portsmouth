/** The running lines: smooth curves with heights, made from the knots in tables/track.ts. No drawing here. */
import { PIECES, ROUTES } from './tables/track';

const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/** Reads the signed numbers of a packed text: five bits for each character, the lowest first; the sixth bit says "more". */
export function unpack(text: string): number[] {
  const out: number[] = [];
  let v = 0, shift = 0;
  for (let i = 0; i < text.length; i++) {
    const c = ABC.indexOf(text[i]!);
    v += (c & 31) * 2 ** shift;
    shift += 5;
    if (c & 32) continue;
    out.push(v % 2 ? -(v + 1) / 2 : v / 2);
    v = shift = 0;
  }
  return out;
}

/** Distance between two points of the finished curves, metres. */
const STEP = 5;

/** One piece of track between two switches or ends. */
export interface Piece {
  length: number;
  /** x, y (rail head), z of points at equal distances. */
  p: Float32Array;
  count: number;
}

export interface Spot { x: number; y: number; z: number }

export class Route {
  readonly length: number;
  private readonly from: number[] = [];

  constructor(readonly name: string, readonly parts: readonly { piece: Piece; id: number; back: boolean }[]) {
    let s = 0;
    for (const { piece } of parts) {
      this.from.push(s);
      s += piece.length;
    }
    this.length = s;
  }

  /** Point at a distance from the start. Before the start and behind the end the line goes on straight. */
  at(s: number, out: Spot): Spot {
    let i = this.parts.length - 1;
    while (i > 0 && s < this.from[i]!) i--;
    const { piece, back } = this.parts[i]!;
    const { p, count, length } = piece;
    let u = (s - this.from[i]!) / length;
    if (back) u = 1 - u;
    const f = u * (count - 1), k = Math.min(count - 2, Math.max(0, Math.floor(f))), t = f - k, o = k * 3;
    out.x = p[o]! + (p[o + 3]! - p[o]!) * t;
    out.y = p[o + 1]! + (p[o + 4]! - p[o + 1]!) * t;
    out.z = p[o + 2]! + (p[o + 5]! - p[o + 2]!) * t;
    return out;
  }

  /** Distance from the start to the point nearest to a place. */
  nearest(x: number, z: number): number {
    const q = { x: 0, y: 0, z: 0 };
    let best = Infinity, s = 0;
    const search = (from: number, to: number, step: number) => {
      best = Infinity;
      for (let a = from; a <= to; a += step) {
        this.at(a, q);
        const d = (q.x - x) ** 2 + (q.z - z) ** 2;
        if (d < best) [best, s] = [d, a];
      }
    };
    // First in long steps, then in short ones around the best place.
    search(0, this.length, STEP * 12);
    search(Math.max(0, s - STEP * 12), Math.min(this.length, s + STEP * 12), STEP);
    return s;
  }
}

export interface Lines {
  pieces: Piece[];
  routes: Map<string, Route>;
}

let made: Lines | null = null;

/** All pieces and routes. The first call makes them, if linesInSteps() did not. */
export function lines(): Lines {
  if (!made) for (const _ of linesInSteps());
  return made!;
}

/** Makes the lines piece by piece, so the game can spread the work over some frames. */
export function* linesInSteps(): Generator<void> {
  if (made) return;
  const knots: number[][][] = [];
  for (const text of PIECES.split('|')) {
    const [x, z, y] = text.split(' ').map((part, axis) => {
      let last = 0, step = 0;
      return unpack(part).map((n, i) => {
        step = axis < 2 && i > 1 ? step + n : n;
        last += step;
        return last / 20;
      });
    }) as [number[], number[], number[]];
    knots.push(x.map((_, i) => [x[i]!, y[i]!, z[i]!]));
    yield;
  }
  const plans = ROUTES.split(' ').map((r) => {
    const [name, list] = r.split(':') as [string, string];
    return { name, parts: list.split(',').map(Number).map((n) => (n < 0 ? { id: ~n, back: true } : { id: n, back: false })) };
  });
  // The knot next door in a neighbour piece gives the direction at a joint, so trains do not jerk there.
  const before = new Map<number, number[]>(), after = new Map<number, number[]>();
  const knot = (part: { id: number; back: boolean }, n: number) => {
    const k = knots[part.id]!;
    return part.back ? k[k.length - 1 - n] ?? k[0]! : k[n] ?? k[k.length - 1]!;
  };
  for (const { parts } of plans) {
    parts.forEach((part, i) => {
      const last = parts[i - 1], next = parts[i + 1];
      const a = last && knot({ ...last, back: !last.back }, 1), b = next && knot(next, 1);
      if (a) (part.back ? after : before).set(part.id, a);
      if (b) (part.back ? before : after).set(part.id, b);
    });
  }
  yield;
  const smooth = function* (k: number[][], id: number): Generator<void, Piece> {
    const list = [before.get(id) ?? null, ...k, after.get(id) ?? null];
    const gap = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) || 1;
    const slope = k.map((p, i) => {
      const a = list[i], b = list[i + 2];
      if (!a || !b) {
        const q = (a ?? b)!, d = gap(p, q);
        return p.map((v, c) => (a ? v - q[c]! : q[c]! - v) / d);
      }
      const da = gap(a, p), db = gap(p, b);
      return p.map((v, c) => ((v - a[c]!) / da) * (db / (da + db)) + ((b[c]! - v) / db) * (da / (da + db)));
    });
    // Fine points first, then points at equal distances.
    let room = 1;
    for (let i = 0; i + 1 < k.length; i++) room += Math.ceil(gap(k[i]!, k[i + 1]!) / 2.5) + 1;
    const fine = new Float64Array(room * 3), s = new Float64Array(room);
    let many = 0;
    for (let i = 0; i + 1 < k.length; i++) {
      if (i % 16 === 0) yield;
      const a = k[i]!, b = k[i + 1]!, u = slope[i]!, w = slope[i + 1]!, d = gap(a, b), n = Math.max(1, Math.ceil(d / 2.5));
      for (let j = i ? 1 : 0; j <= n; j++, many++) {
        const t = j / n, t2 = t * t, t3 = t2 * t, o = many * 3;
        for (let c = 0; c < 3; c++) fine[o + c] = a[c]! * (2 * t3 - 3 * t2 + 1) + u[c]! * d * (t3 - 2 * t2 + t) + b[c]! * (3 * t2 - 2 * t3) + w[c]! * d * (t3 - t2);
        if (many) s[many] = s[many - 1]! + (Math.hypot(fine[o]! - fine[o - 3]!, fine[o + 2]! - fine[o - 1]!) || 1);
      }
    }
    const length = s[many - 1]!, count = Math.max(2, Math.round(length / STEP) + 1);
    const p = new Float32Array(count * 3);
    yield;
    for (let i = 0, j = 0; i < count; i++) {
      const d = (length * i) / (count - 1);
      while (j < many - 2 && s[j + 1]! < d) j++;
      const t = Math.min(1, Math.max(0, (d - s[j]!) / (s[j + 1]! - s[j]! || 1)));
      for (let c = 0; c < 3; c++) p[i * 3 + c] = fine[j * 3 + c]! + (fine[j * 3 + 3 + c]! - fine[j * 3 + c]!) * t;
    }
    return { length, p, count };
  };
  const pieces: Piece[] = [];
  for (const [id, k] of knots.entries()) {
    pieces.push(yield* smooth(k, id));
    yield;
  }
  const routes = new Map(plans.map(({ name, parts }) => [name, new Route(name, parts.map((q) => ({ ...q, piece: pieces[q.id]! })))]));
  made = { pieces, routes };
}

/** Milliseconds of one step of the work at the start. */
const SLICE = 3;

/** Runs a generator between the pictures. */
export async function inSteps<T>(work: Generator<void, T>): Promise<T> {
  for (;;) {
    const until = performance.now() + SLICE;
    do {
      const step = work.next();
      if (step.done) return step.value;
    } while (performance.now() < until);
    await new Promise((done) => setTimeout(done, 12));
  }
}
