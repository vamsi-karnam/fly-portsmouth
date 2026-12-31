/** Garden walls, fences, hedges, sheds and bushes of one chunk as solid geometry. The places come from plots.ts. */
import { CHUNK_SIZE } from '../../core/city';
import { EDGE, THING, type Edge, type Plot, type Thing } from './plots';
import { PATTERN, type SolidBuffer } from './solid-buffer';

type Height = (x: number, z: number) => number;

/** The most triangles of gardens in a chunk, with the small things. The terraces of Southsea have 1500 houses in one square. */
const MOST = 24000;

export function gardenWalls(out: SolidBuffer, cx: number, cz: number, plots: readonly Plot[], height: Height): void {
  out.at(0, 0, 0);
  for (const p of plots) for (const e of p.edges) if (!short(e) && inside(e.ax + e.bx, e.az + e.bz, cx, cz, 2)) wall(out, e, height);
}

/** Pieces beside a gate or between two small front yards. Nobody sees them from far. */
const short = (e: Edge): boolean => (e.bx - e.ax) ** 2 + (e.bz - e.az) ** 2 < 3.6;

/** Tops of the walls, gate posts, sheds and bushes: only for the closest range. "first": triangles before the garden walls. */
export function gardenThings(out: SolidBuffer, cx: number, cz: number, plots: readonly Plot[], height: Height, first: number): void {
  // In a mixed order, so when the room is gone the rest is left out evenly over the chunk.
  const own = plots.filter((p) => p.edges.length > 0 || p.things.length > 0).sort((p, q) => (p.seed % 1009) - (q.seed % 1009));
  const end = first + MOST;
  // First what shows the most: sheds and short walls, then the tops of the walls, then bushes, bins and gate posts.
  for (const step of [0, 1, 2]) {
    for (const p of own) {
      if (out.triangles > end - 100) return;
      if (step !== 1) for (const t of p.things) if ((t.kind === THING.bush || t.kind === THING.post || t.kind === THING.bins) === (step === 2) && inside(t.x, t.z, cx, cz, 1)) thing(out, t, height);
      if (step === 2) continue;
      out.at(0, 0, 0);
      for (const e of p.edges) {
        if (!inside(e.ax + e.bx, e.az + e.bz, cx, cz, 2)) continue;
        if (step === 1) trim(out, e, height);
        else if (short(e)) wall(out, e, height);
      }
    }
  }
}

/** Normal and length of a line. */
function normalOf(e: Edge): [number, number, number] {
  const l = Math.hypot(e.bx - e.ax, e.bz - e.az);
  return [-(e.bz - e.az) / l, (e.bx - e.ax) / l, l];
}

/** Room for a car before the houses with a drive: x, z and heading. */
export function driveways(cx: number, cz: number, plots: readonly Plot[]): Float32Array {
  const out: number[] = [];
  for (const p of plots) if (p.car && inside(p.car[0], p.car[1], cx, cz, 1)) out.push(...p.car);
  return new Float32Array(out);
}

const inside = (x: number, z: number, cx: number, cz: number, k: number) => Math.floor(x / k / CHUNK_SIZE) === cx && Math.floor(z / k / CHUNK_SIZE) === cz;

const SURFACE: Record<number, number> = {
  [EDGE.brick]: PATTERN.brick, [EDGE.fence]: PATTERN.boards, [EDGE.hedge]: PATTERN.leaves, [EDGE.low]: PATTERN.brick, [EDGE.rail]: PATTERN.brick,
};

/** One upright quad between two points, "o" metres to the side at the foot and "p" at the top. */
function sheet(out: SolidBuffer, e: Edge, nx: number, nz: number, o: number, p: number, ya: number, yb: number, low: number, high: number): void {
  const s = o < 0 ? -1 : 1;
  const lean = o === p ? 0 : 0.12;
  const i = out.vertex(e.ax + nx * o, ya + low, e.az + nz * o, nx * s, lean, nz * s);
  out.vertex(e.bx + nx * o, yb + low, e.bz + nz * o, nx * s, lean, nz * s);
  out.vertex(e.bx + nx * p, yb + high, e.bz + nz * p, nx * s, lean, nz * s);
  out.vertex(e.ax + nx * p, ya + high, e.az + nz * p, nx * s, lean, nz * s);
  if (s > 0) {
    out.triangle(i, i + 1, i + 2);
    out.triangle(i, i + 2, i + 3);
  } else {
    out.triangle(i, i + 2, i + 1);
    out.triangle(i, i + 3, i + 2);
  }
}

function lid(out: SolidBuffer, e: Edge, nx: number, nz: number, o: number, ya: number, yb: number): void {
  const i = out.vertex(e.ax + nx * o, ya, e.az + nz * o, 0, 1, 0);
  out.vertex(e.bx + nx * o, yb, e.bz + nz * o, 0, 1, 0);
  out.vertex(e.bx - nx * o, yb, e.bz - nz * o, 0, 1, 0);
  out.vertex(e.ax - nx * o, ya, e.az - nz * o, 0, 1, 0);
  out.triangle(i, i + 1, i + 2);
  out.triangle(i, i + 2, i + 3);
}

/** Calls "each" for pieces that follow the slope of the ground. */
function pieces(e: Edge, height: Height, each: (e: Edge, ya: number, yb: number) => void, ya = height(e.ax, e.az), yb = height(e.bx, e.bz), deep = 0): void {
  const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
  if (deep < 3 && Math.hypot(e.bx - e.ax, e.bz - e.az) > 4) {
    const ym = height(mx, mz);
    if (Math.abs(ym - (ya + yb) / 2) > 0.12) {
      pieces({ ...e, bx: mx, bz: mz }, height, each, ya, ym, deep + 1);
      pieces({ ...e, ax: mx, az: mz }, height, each, ym, yb, deep + 1);
      return;
    }
  }
  each(e, ya, yb);
}

const FOOT = -0.3;
const RAILING = 0x25292c;
const COPING = 0xb4ab9c;
/** Height of the solid part: a railing stands on a low wall. */
const solidTop = (e: Edge): number => (e.kind === EDGE.rail ? 0.35 : e.height);
const toneOf = (e: Edge): number => 0.94 + ((e.ax * 7 + e.az * 3) & 7) * 0.02;

/** From some distance a wall is one sheet: two triangles. Only hedges are thick enough to show a body. */
function wall(out: SolidBuffer, whole: Edge, height: Height): void {
  const [nx, nz] = normalOf(whole);
  pieces(whole, height, (e, ya, yb) => {
    if (e.kind === EDGE.mesh) {
      // Wire is too thin to draw: the rails show the fence, and the posts come from close by.
      out.paint(e.rgb);
      for (const y of [0.12, e.height - 0.05]) sheet(out, e, nx, nz, 0, 0, ya, yb, y, y + 0.05);
      return;
    }
    out.paint(e.rgb, 0, toneOf(whole)).pattern(SURFACE[e.kind]!);
    if (e.kind === EDGE.hedge) {
      for (const s of [1, -1]) sheet(out, e, nx, nz, 0.38 * s, 0.28 * s, ya, yb, FOOT, e.height);
      out.paint(e.rgb, 0, toneOf(whole) * 1.18).pattern(PATTERN.leaves);
      lid(out, e, nx, nz, 0.28, ya + e.height, yb + e.height);
      return;
    }
    sheet(out, e, nx, nz, 0, 0, ya, yb, FOOT, solidTop(e));
    if (e.kind !== EDGE.rail) return;
    out.paint(RAILING);
    sheet(out, e, nx, nz, 0, 0, ya, yb, e.height - 0.05, e.height);
  });
}

/** From close by a wall has coping stones, a fence its rail, and a railing its bars. */
function trim(out: SolidBuffer, whole: Edge, height: Height): void {
  const [nx, nz, l] = normalOf(whole);
  const { kind } = whole;
  if (kind === EDGE.hedge) return;
  if (kind !== EDGE.mesh) pieces(whole, height, (e, ya, yb) => {
    const top = solidTop(e), fence = kind === EDGE.fence;
    out.paint(fence ? e.rgb : COPING, 0, 0.88);
    lid(out, e, nx, nz, fence ? 0.045 : 0.15, ya + top + 0.02, yb + top + 0.02);
  });
  // Bars of a railing, or the posts of a wire fence.
  const wire = kind === EDGE.mesh && whole.height > 1.5;
  if (kind !== EDGE.rail && kind !== EDGE.mesh) return;
  out.paint(kind === EDGE.rail ? RAILING : whole.rgb);
  const half = wire ? 0.035 : 0.02;
  for (let k = 0, n = wire ? Math.ceil(l / 3) : Math.min(kind === EDGE.rail ? 10 : 80, Math.round(l / (kind === EDGE.rail ? 0.4 : 0.3))); k <= n; k++) {
    const s = (k / n) * l, x = whole.ax + nz * s, z = whole.az - nx * s, y = height(x, z);
    sheet(out, { ...whole, ax: x - nz * half, az: z + nx * half, bx: x + nz * half, bz: z - nx * half }, nx, nz, 0, 0, y, y, kind === EDGE.rail ? 0.3 : 0, whole.height);
    if (wire) sheet(out, { ...whole, ax: x - nx * half, az: z - nz * half, bx: x + nx * half, bz: z + nz * half }, nz, -nx, 0, 0, y, y, 0, whole.height);
  }
}

function thing(out: SolidBuffer, t: Thing, height: Height): void {
  const y = height(t.x, t.z);
  out.at(t.x, y, t.z, t.yaw);
  const { a, b, height: h } = t;
  if (t.kind === THING.shed) {
    out.paint(t.rgb).pattern(PATTERN.boards);
    const eaves = h - 0.35;
    // The long side runs along the garden, the door looks to the house.
    out.quad([-b, FOOT, a], [b, FOOT, a], [b, eaves, a], [-b, eaves, a]);
    out.quad([b, FOOT, -a], [-b, FOOT, -a], [-b, eaves, -a], [b, eaves, -a]);
    out.quad([b, FOOT, a], [b, FOOT, -a], [b, eaves, -a], [b, eaves, a]);
    out.quad([-b, FOOT, -a], [-b, FOOT, a], [-b, eaves, a], [-b, eaves, -a]);
    for (const s of [-1, 1]) out.triangle(out.vertex(-b, eaves, s * a, 0, 0, s), out.vertex(b, eaves, s * a, 0, 0, s), out.vertex(0, h, s * a, 0, 0, s));
    out.paint(0x3e4144).pattern(PATTERN.felt);
    const o = 0.1;
    out.quad([-b - o, eaves - 0.05, a + o], [0, h + 0.02, a + o], [0, h + 0.02, -a - o], [-b - o, eaves - 0.05, -a - o]);
    out.quad([0, h + 0.02, a + o], [b + o, eaves - 0.05, a + o], [b + o, eaves - 0.05, -a - o], [0, h + 0.02, -a - o]);
    out.paint(t.rgb, 0, 0.7);
    out.quad([-0.36, 0.05, a + 0.02], [0.36, 0.05, a + 0.02], [0.36, 1.65, a + 0.02], [-0.36, 1.65, a + 0.02]);
  } else if (t.kind === THING.bush) {
    out.paint(t.rgb).pattern(PATTERN.leaves);
    const n = 5, first = out.count;
    for (const [r, v] of [[a * 0.75, -0.1], [a, h * 0.45]] as const) for (let k = 0; k < n; k++) out.vertex(Math.cos((k / n) * 6.2832) * r, v, Math.sin((k / n) * 6.2832) * r, Math.cos((k / n) * 6.2832), v > 0 ? 0.5 : 0, Math.sin((k / n) * 6.2832));
    const top = out.vertex(0, h, 0, 0, 1, 0);
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n;
      out.triangle(first + k, first + n + k, first + q);
      out.triangle(first + q, first + n + k, first + n + q);
      out.triangle(first + n + k, top, first + n + q);
    }
  } else if (t.kind === THING.trampoline) {
    out.paint(t.rgb).tube(0, 0, h - 0.12, h, a, a, 10, false).tube(0, 0, h - 0.03, h - 0.02, a, a, 10, true);
    out.paint(0x16181b).tube(0, 0, h - 0.02, h, a * 0.82, a * 0.82, 10, true);
    out.paint(0x4a4f54);
    for (let k = 0; k < 3; k++) out.bar(Math.cos(k * 2.1) * a * 0.9, 0, Math.sin(k * 2.1) * a * 0.9, Math.cos(k * 2.1) * a * 0.9, h - 0.05, Math.sin(k * 2.1) * a * 0.9, 0.03);
  } else if (t.kind === THING.container) {
    // A steel box, or an open skip when it is low.
    const skip = h < 2;
    out.paint(t.rgb).pattern(PATTERN.boards).box(0, h / 2 + 0.05, 0, b * 2, h - 0.1, a * 2);
    if (skip) out.paint(0x6d6459).box(0, h + 0.02, 0, b * 1.7, 0.1, a * 1.8);
  } else if (t.kind === THING.pallets) {
    out.paint(t.rgb).pattern(PATTERN.boards);
    for (const [s, k] of [[-1, 1], [1, 0.6]] as const) out.box(0, (h * k) / 2, s * a * 0.5, b * 1.8, h * k, a * 0.86);
  } else if (t.kind === THING.post) {
    out.paint(t.rgb, 0, 0.92).pattern(PATTERN.brick).box(0, h / 2 - 0.1, 0, a * 2, h + 0.2, a * 2);
  } else {
    // A wheelie bin.
    out.paint(t.rgb).box(0, h * 0.46, 0, 0.48, h * 0.92, 0.56);
    out.quad([-0.28, h * 0.9, 0.35], [0.28, h * 0.9, 0.35], [0.28, h, -0.3], [-0.28, h, -0.3]);
  }
}
