/** Hulls, masts and rigging. The bow always points along local -z, starboard is +x. */
import { Kit, type P2, type P3, BOARDS, PLAIN, mix } from './kit';

const { max, min } = Math;
const clamp = (v: number) => min(1, max(0, v));

/** t runs from the stern (0) to the bow (1), f from the keel (0) to the rail (1). */
export interface HullShape {
  z(t: number, f: number): number;
  y(t: number, f: number): number;
  half(t: number, f: number): number;
}

/** Common shape: full middle, sharp bow, stern that closes towards the keel. */
export function shape(o: {
  length: number; beam: number; keel: number; rail: number; water: number;
  /** Extra height of the rail at the stern and at the bow. */
  sheer?: P2;
  /** Overhang of the bow and of the stern at the rail, metres. */
  rake?: P2;
  /** Start of the bow curve and of the stern curve, and how wide the stern stays at the rail. */
  bow?: number; stern?: number; transom?: number;
  /** Width of the rail compared with the water line: below 1 leans in, above 1 flares out. */
  lean?: number;
}): HullShape {
  const { length: L, beam, keel, rail, water, sheer = [0, 0], rake = [L * 0.05, L * 0.03], bow = 0.35, stern = 0.25, transom = 0.7, lean = 1 } = o;
  const fw = (water - keel) / (rail - keel);
  return {
    z: (t, f) => mix(L / 2 - rake[1] * (1 - f), -L / 2 + rake[0] * (1 - f) ** 1.4, t),
    y: (t, f) => keel + f * (rail - keel + sheer[0] * clamp(1 - t * 2.2) ** 2 + sheer[1] * clamp(t * 2.2 - 1.2) ** 2),
    half: (t, f) => {
      const u = clamp((t - 1 + bow) / bow), w = clamp((stern - t) / stern);
      const fore = (1 - u ** mix(1.5, 2.4, f)) ** mix(1, 0.72, f);
      const s = clamp((f - fw * 0.6) / 0.35);
      const aft = 1 - w ** 1.7 * mix(0.96, 1 - transom, s * s * (3 - 2 * s));
      const v = f < fw ? Math.sqrt(1 - 0.92 * (1 - f / fw) ** 2.4) : mix(1, lean, (f - fw) / (1 - fw));
      return max(0.22, (beam / 2) * fore * aft * v);
    },
  };
}

const at = (s: HullShape, t: number, f: number, side: number, out = 0): P3 => [side * (s.half(t, f) + out), s.y(t, f), s.z(t, f)];

/** Bands of colour from the keel to the rail, the deck and a flat stern. */
export function hull(b: Kit, s: HullShape, bands: readonly [f0: number, f1: number, hex: number, pat?: number, cu?: number, cv?: number][], opts: { deck?: number | null; deckAt?: number; steps?: number } = {}): void {
  const { deck = 0xb39a72, deckAt = 0.93 } = opts;
  const n = b.hi ? (opts.steps ?? 26) : 10;
  // More sections where the hull bends.
  const ts = Array.from({ length: n + 1 }, (_, i) => 0.5 - 0.5 * Math.cos((i / n) * Math.PI));
  for (const [f0, f1, hex, pat = PLAIN, cu, cv] of bands) {
    b.paint(hex, pat, cu, cv);
    for (let i = 0; i < n; i++) {
      const [a, c] = [ts[i]!, ts[i + 1]!];
      b.quad(at(s, a, f0, 1), at(s, c, f0, 1), at(s, c, f1, 1), at(s, a, f1, 1));
      b.quad(at(s, c, f0, -1), at(s, a, f0, -1), at(s, a, f1, -1), at(s, c, f1, -1));
      // Inside of the bulwark.
      if (b.hi && deck !== null && f1 > deckAt) {
        b.quad(at(s, c, deckAt, 1, -0.2), at(s, a, deckAt, 1, -0.2), at(s, a, f1, 1), at(s, c, f1, 1));
        b.quad(at(s, a, deckAt, -1, -0.2), at(s, c, deckAt, -1, -0.2), at(s, c, f1, -1), at(s, a, f1, -1));
      }
    }
    b.quad(at(s, 0, f0, -1), at(s, 0, f0, 1), at(s, 0, f1, 1), at(s, 0, f1, -1));
  }
  if (deck === null) return;
  b.paint(deck, BOARDS, 1, 0.35);
  for (let i = 0; i < n; i++) {
    const [a, c] = [ts[i]!, ts[i + 1]!];
    b.quad(at(s, a, deckAt, -1), at(s, a, deckAt, 1), at(s, c, deckAt, 1), at(s, c, deckAt, -1));
  }
}

/** Solid slices of a hull, so that the bird can stand on the deck. */
export function hullSolids(b: Kit, s: HullShape, label: string, top = 0.93, slices = 8, bottom = 0.2): void {
  for (let i = 0; i < slices; i++) {
    const [a, c] = [i / slices, (i + 1) / slices];
    const f = 0.8;
    b.block([at(s, a, f, -1), at(s, a, f, 1), at(s, c, f, 1), at(s, c, f, -1)].map((p): P2 => [p[0], p[2]]), s.y((a + c) / 2, bottom), s.y((a + c) / 2, top), label);
  }
}

/** Rectangle that lies on the side of the hull. */
export function patch(b: Kit, s: HullShape, side: number, t0: number, t1: number, f0: number, f1: number, out = 0.05): void {
  const [p, q] = side > 0 ? [t0, t1] : [t1, t0];
  b.quad(at(s, p, f0, side, out), at(s, q, f0, side, out), at(s, q, f1, side, out), at(s, p, f1, side, out));
}

/** Row of gun ports with raised lids and gun barrels. */
export function gunPorts(b: Kit, s: HullShape, n: number, from: number, to: number, f: number, df: number, dt: number, lid: number | null, inner = 0x7c1d18, guns = true): void {
  for (let i = 0; i < n; i++) {
    const t = mix(from, to, n > 1 ? i / (n - 1) : 0.5);
    for (const side of [1, -1]) {
      b.paint(0x0e0f10);
      patch(b, s, side, t - dt, t + dt, f - df, f + df, 0.04);
      if (!b.hi) continue;
      const m = at(s, t, f, side);
      if (guns) b.paint(0x1c1d1f).bar([m[0] - side * 0.2, m[1] - 0.12, m[2]], [m[0] + side * 0.95, m[1] - 0.05, m[2]], 0.34);
      if (lid === null) continue;
      const [p, q] = [at(s, t - dt, f + df, side, 0.03), at(s, t + dt, f + df, side, 0.03)];
      const [u, v]: P3[] = [[p[0] + side * 0.75, p[1] + 0.35, p[2]], [q[0] + side * 0.75, q[1] + 0.35, q[2]]];
      if (side > 0) b.paint(lid).quad(p, u!, v!, q).paint(inner).quad(u!, p, q, v!);
      else b.paint(lid).quad(q, v!, u!, p).paint(inner).quad(v!, q, p, u!);
    }
  }
}

export interface MastSpec {
  z: number;
  /** Deck, lower mast head, topmast head, truck. */
  y: [number, number, number, number];
  r: number;
  /** Half breadth and height of the rail where the shrouds start. */
  half: number; rail: number;
  /** Yards: height and length. */
  yards: P2[];
  shrouds: number;
  /** Fore-and-aft spar behind the mast: height at the mast, length. */
  gaff?: P2;
}

export interface RigColours { lower: number; upper: number; yard: number; top: number }

export function rig(b: Kit, masts: readonly MastSpec[], c: RigColours, bowsprit: { from: P3; to: P3; r: number; hex: number }, label: string): void {
  const { hi } = b;
  const n = hi ? 7 : 3;
  const { from, to } = bowsprit;
  b.paint(bowsprit.hex).tube([from, to], (t) => bowsprit.r * mix(1, 0.35, t), n);
  const along = (t: number): P3 => [0, mix(from[1], to[1], t), mix(from[2], to[2], t)];
  for (let i = 0; i < 4; i++) {
    const [p, q] = [along(i / 4), along((i + 1) / 4)];
    b.block([[-0.3, p[2]], [0.3, p[2]], [0.3, q[2]], [-0.3, q[2]]], min(p[1], q[1]) - 0.3, max(p[1], q[1]) + 0.2, label);
  }
  // Bobstay and spreaders under the bowsprit.
  if (hi) {
    const dolphin: P3 = [0, along(0.55)[1] - 4.5, along(0.55)[2] + 0.4];
    b.paint(c.yard).bar(along(0.55), dolphin, 0.22);
    b.line(dolphin, to).line(dolphin, along(0.8)).line(dolphin, [0, from[1] - 4, from[2] + 1.5]).line(along(0.55), [0, from[1] - 5, from[2] + 1]);
  }

  masts.forEach((m, i) => {
    const [y0, y1, y2, y3] = m.y;
    const over = (y2 - y1) * 0.16;
    b.paint(c.lower).cyl(0, y0, m.z, m.r, y1 + over - y0, n, m.r * 0.72);
    b.paint(c.upper).cyl(0, y1 - 0.5, m.z - m.r * 1.6, m.r * 0.6, y2 + over - y1, n, m.r * 0.42);
    b.cyl(0, y2 - 0.3, m.z - m.r * 2.5, m.r * 0.38, y3 - y2, hi ? 5 : 3, m.r * 0.14);
    b.block([[-0.45, m.z + 0.45], [0.45, m.z + 0.45], [0.45, m.z - 0.8], [-0.45, m.z - 0.8]], y0, y2, label);
    b.block([[-0.3, m.z - 0.5], [0.3, m.z - 0.5], [0.3, m.z - 1.3], [-0.3, m.z - 1.3]], y2, y3, label);
    // Fighting top and cross-trees.
    b.solid(label).paint(c.top).box(0, y1 - 0.35, m.z - 0.4, m.r * 6.4, 0.35, m.r * 4.6).solid(null);
    if (hi) b.paint(c.top).box(0, y2 - 0.2, m.z - m.r * 1.8, m.r * 4, 0.16, 0.4).box(0, y1 + over - 0.3, m.z - 0.5, m.r * 2.4, 0.5, m.r * 3.4);

    m.yards.forEach(([y, length], k) => {
      const z = m.z - m.r * (k ? 2.4 : 1.9) - 0.35;
      const r = max(0.12, length * 0.0105);
      b.paint(c.yard);
      if (hi) b.tube([[-length / 2, y, z], [-length / 5, y, z], [length / 5, y, z], [length / 2, y, z]], (t) => r * (t > 0.2 && t < 0.8 ? 1 : 0.5), 6);
      else b.bar([-length / 2, y, z], [length / 2, y, z], r * 1.7);
      b.block([[-length / 2, z + 0.3], [length / 2, z + 0.3], [length / 2, z - 0.3], [-length / 2, z - 0.3]], y - r, y + r + 0.05, label);
      if (!hi) return;
      const lift = min(y3, y + length * 0.2);
      const next = masts[i ? i - 1 : 1];
      for (const s of [-1, 1]) {
        const tip: P3 = [(s * length) / 2.05, y, z];
        b.line(tip, [0, lift, m.z - m.r * 1.5]);
        // Foot rope, slack in the middle.
        b.line(tip, [s * length * 0.27, y - 1, z + 0.15]).line([s * length * 0.27, y - 1, z + 0.15], [s * m.r, y - 0.7, z + 0.15]);
        // Braces lead aft to the next mast, or to the stern.
        const aft = masts[i + 1];
        b.line(tip, aft ? [s * 0.4, min(y - 1.5, aft.y[2]), aft.z] : [s * (next ? next.half * 0.7 : 4), m.rail, m.z + 15]);
      }
    });

    if (m.gaff) {
      const [gy, gl] = m.gaff;
      const [peak, end]: P3[] = [[0, gy + gl * 0.62, m.z + gl * 0.78], [0, y0 + 3.6, m.z + gl * 1.12]];
      b.paint(c.yard).tube([[0, gy, m.z + m.r], peak!], 0.16, hi ? 6 : 3).tube([[0, y0 + 3, m.z + m.r], end!], 0.2, hi ? 6 : 3);
      b.line(peak!, [0, y2, m.z]).line(peak!, end!).line(end!, [0, y1, m.z]);
    }

    if (!hi) return;
    // Shrouds with ratlines. The dead-eyes sit on a narrow shelf outside the hull.
    const span = m.shrouds * 0.95;
    for (const s of [-1, 1]) {
      const foot = (k: number): P3 => [s * m.half, m.rail, m.z + 0.2 + k * 0.95];
      const head: P3 = [s * m.r * 1.1, y1 + 0.3, m.z];
      for (let k = 0; k < m.shrouds; k++) b.line(foot(k), head, 0x16140f);
      const rungs = Math.floor((y1 - m.rail) / 1.05);
      for (let k = 1; k < rungs; k++) {
        const t = k / rungs;
        const [p, q] = [foot(0), foot(m.shrouds - 1)];
        b.line([mix(p[0], head[0], t), mix(p[1], head[1], t), mix(p[2], head[2], t)], [mix(q[0], head[0], t), mix(q[1], head[1], t), mix(q[2], head[2], t)], 0x3a342b);
      }
      b.paint(0x17181a).box(s * m.half, m.rail - 0.25, m.z + 0.2 + span / 2, 0.7, 0.2, span + 0.6);
      // Topmast shrouds and backstays.
      const side = m.r * 3.1;
      for (let k = 0; k < 3; k++) b.line([s * side, y1, m.z - 0.9 + k * 0.9], [s * m.r * 0.5, y2, m.z - m.r * 1.5], 0x16140f);
      for (let k = 1; k < 7; k++) {
        const t = k / 7;
        b.line([s * mix(side, m.r * 0.5, t), mix(y1, y2, t), m.z - 0.9], [s * mix(side, m.r * 0.5, t), mix(y1, y2, t), mix(m.z + 0.9, m.z - m.r * 1.5, t)], 0x3a342b);
      }
      for (let k = 0; k < 3; k++) b.line([s * m.half, m.rail, m.z + span + 1.5 + k * 1.1], [s * 0.15, k < 2 ? y2 : y3 - 1, m.z - m.r * 2]);
      b.line([s * 0.8, y2, m.z - m.r * 2], [0, y3 - 0.8, m.z - m.r * 2.5]);
    }
    // Stays lead forward and down to the next mast or to the bowsprit.
    const fore = i ? masts[i - 1]! : null;
    for (const [h, k] of [[y1, 0], [y2, 1], [y3 - 1, 2]] as P2[]) {
      const end: P3 = fore ? [0, k ? fore.y[k]! : fore.y[0] + 2, fore.z + 1] : along([0.35, 0.68, 0.98][k]!);
      b.line([0, h, m.z - m.r], end, 0x16140f);
    }
  });
}

/** Truncated pyramid for ship superstructures: [half width, half length] at the bottom and at the top. */
export function wedge(b: Kit, x: number, z: number, y0: number, y1: number, bottom: P2, top: P2, shift = 0): void {
  const ring = ([w, d]: P2, y: number, dz: number): P3[] => [[x - w, y, z + d + dz], [x + w, y, z + d + dz], [x + w, y, z - d + dz], [x - w, y, z - d + dz]];
  const r = ring(top, y1, shift);
  b.loft([ring(bottom, y0, 0), r]).quad(r[0]!, r[1]!, r[2]!, r[3]!);
  if (b.hard !== null) b.block([[x - (bottom[0] + top[0]) / 2, z + (bottom[1] + top[1]) / 2], [x + (bottom[0] + top[0]) / 2, z + (bottom[1] + top[1]) / 2], [x + (bottom[0] + top[0]) / 2, z - (bottom[1] + top[1]) / 2], [x - (bottom[0] + top[0]) / 2, z - (bottom[1] + top[1]) / 2]], y0, y1);
}
