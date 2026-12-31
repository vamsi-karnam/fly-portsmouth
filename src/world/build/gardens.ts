/** Garden walls, fences, hedges, sheds and bushes of one chunk as solid geometry. The places come from plots.ts. */
import { CHUNK_SIZE } from '../../core/city';
import { EDGE, THING, type Edge, type Plot, type Thing } from './plots';
import { PATTERN, type SolidBuffer } from './solid-buffer';

type Height = (x: number, z: number) => number;

/** The most triangles of small things in a chunk. The terraces of Southsea have 1500 houses in one square. */
const MOST_FINE = 12000;

export function gardenWalls(out: SolidBuffer, cx: number, cz: number, plots: readonly Plot[], height: Height): void {
  out.at(0, 0, 0);
  for (const p of plots) for (const e of p.edges) if (inside(e.ax + e.bx, e.az + e.bz, cx, cz, 2)) wall(out, e, height);
}

/** Tops of the walls, gate posts, sheds and bushes: only for the closest range. */
export function gardenThings(out: SolidBuffer, cx: number, cz: number, plots: readonly Plot[], height: Height): void {
  const first = out.triangles;
  const own = plots.filter((p) => inside(p.x, p.z, cx, cz, 1) || p.edges.length > 0 || p.things.length > 0);
  // Sheds first: they are the largest. When the room is gone the rest is left out, evenly over the chunk.
  for (const p of own) for (const t of p.things) if (t.kind !== THING.bush && inside(t.x, t.z, cx, cz, 1)) thing(out, t, height);
  const share = Math.min(1, Math.max(0, (MOST_FINE - (out.triangles - first)) / Math.max(1, own.length * 14)));
  for (const p of own) {
    if ((p.seed % 1009) / 1009 > share) continue;
    for (const t of p.things) if (t.kind === THING.bush && inside(t.x, t.z, cx, cz, 1)) thing(out, t, height);
    out.at(0, 0, 0);
    for (const e of p.edges) if (inside(e.ax + e.bx, e.az + e.bz, cx, cz, 2)) trim(out, e, height);
  }
}

const inside = (x: number, z: number, cx: number, cz: number, k: number) => Math.floor(x / k / CHUNK_SIZE) === cx && Math.floor(z / k / CHUNK_SIZE) === cz;

/** Half thickness at the foot and at the top. A fence is one sheet. */
const HALF: Record<number, readonly [number, number]> = {
  [EDGE.brick]: [0.11, 0.11], [EDGE.fence]: [0, 0], [EDGE.hedge]: [0.38, 0.28], [EDGE.low]: [0.1, 0.1], [EDGE.rail]: [0.09, 0.09], [EDGE.mesh]: [0, 0],
};
const SURFACE: Record<number, number> = {
  [EDGE.brick]: PATTERN.brick, [EDGE.fence]: PATTERN.boards, [EDGE.hedge]: PATTERN.leaves, [EDGE.low]: PATTERN.brick, [EDGE.rail]: PATTERN.brick, [EDGE.mesh]: PATTERN.none,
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

function wall(out: SolidBuffer, whole: Edge, height: Height): void {
  const l = Math.hypot(whole.bx - whole.ax, whole.bz - whole.az);
  const nx = -(whole.bz - whole.az) / l, nz = (whole.bx - whole.ax) / l;
  const [foot, top] = HALF[whole.kind]!;
  const tone = 0.94 + ((whole.ax * 7 + whole.az * 3) & 7) * 0.02;
  pieces(whole, height, (e, ya, yb) => {
    out.paint(e.rgb, 0, tone).pattern(SURFACE[e.kind]!);
    const high = e.kind === EDGE.rail ? 0.35 : e.height;
    if (!foot) sheet(out, e, nx, nz, 0, 0, ya, yb, FOOT, high);
    else {
      sheet(out, e, nx, nz, foot, top, ya, yb, FOOT, high);
      sheet(out, e, nx, nz, -foot, -top, ya, yb, FOOT, high);
    }
    if (e.kind === EDGE.hedge) {
      out.paint(e.rgb, 0, tone * 1.18).pattern(PATTERN.leaves);
      lid(out, e, nx, nz, top, ya + high, yb + high);
    }
    if (e.kind === EDGE.rail) {
      out.paint(0x25292c);
      sheet(out, e, nx, nz, 0, 0, ya, yb, e.height - 0.05, e.height);
    }
  });
}

function trim(out: SolidBuffer, whole: Edge, height: Height): void {
  const l = Math.hypot(whole.bx - whole.ax, whole.bz - whole.az);
  const tx = (whole.bx - whole.ax) / l, tz = (whole.bz - whole.az) / l, nx = -tz, nz = tx;
  const { kind } = whole;
  if (kind === EDGE.brick || kind === EDGE.low || kind === EDGE.fence || kind === EDGE.rail) {
    // Coping stones, or the capping rail of a fence.
    pieces(whole, height, (e, ya, yb) => {
      const high = kind === EDGE.rail ? 0.35 : e.height;
      out.paint(kind === EDGE.fence ? e.rgb : 0xb4ab9c, 0, kind === EDGE.fence ? 0.85 : 0.95);
      const o = kind === EDGE.fence ? 0.045 : 0.15;
      lid(out, e, nx, nz, o, ya + high + 0.02, yb + high + 0.02);
      if (kind === EDGE.low) {
        sheet(out, e, nx, nz, o, o, ya, yb, high - 0.05, high + 0.02);
        sheet(out, e, nx, nz, -o, -o, ya, yb, high - 0.05, high + 0.02);
      }
    });
  }
  const post = (s: number, half: number, high: number) => {
    const x = whole.ax + tx * s, z = whole.az + tz * s, y = height(x, z);
    out.at(x, y, z, Math.atan2(tz, tx));
    out.box(0, (high + FOOT) / 2, 0, half * 2, high - FOOT, half * 2);
    out.at(0, 0, 0);
  };
  if (kind === EDGE.low || kind === EDGE.brick) {
    // A thicker end where the gate hangs.
    out.paint(whole.rgb, 0, 0.92).pattern(PATTERN.brick);
    if (kind === EDGE.low) for (const s of [0.16, l - 0.16]) post(s, 0.16, whole.height + 0.12);
  } else if (kind === EDGE.rail) {
    out.paint(0x25292c);
    const n = Math.min(12, Math.round(l / 0.5));
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * l, x = whole.ax + tx * s, z = whole.az + tz * s, y = height(x, z);
      const e = { ...whole, ax: x - tx * 0.02, az: z - tz * 0.02, bx: x + tx * 0.02, bz: z + tz * 0.02 };
      sheet(out, e, nx, nz, 0, 0, y, y, 0.3, whole.height);
    }
  } else if (kind === EDGE.fence && whole.height > 1.2) {
    // Posts about every two metres, a little higher than the boards.
    out.paint(whole.rgb, 0, 0.72);
    const n = Math.max(1, Math.round(l / 2.4));
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * l, x = whole.ax + tx * s, z = whole.az + tz * s, y = height(x, z);
      const e = { ...whole, ax: x - tx * 0.05, az: z - tz * 0.05, bx: x + tx * 0.05, bz: z + tz * 0.05 };
      sheet(out, e, nx, nz, 0.05, 0.05, y, y, 0, whole.height + 0.07);
      sheet(out, e, nx, nz, -0.05, -0.05, y, y, 0, whole.height + 0.07);
    }
  } else if (kind === EDGE.hedge) {
    // Closed ends.
    out.paint(whole.rgb, 0, 0.95).pattern(PATTERN.leaves);
    const [foot, top] = HALF[EDGE.hedge]!;
    for (const [x, z, s] of [[whole.ax, whole.az, -1], [whole.bx, whole.bz, 1]] as const) {
      const y = height(x, z);
      out.quad([x + nx * foot, y + FOOT, z + nz * foot], [x - nx * foot * s, y + FOOT, z - nz * foot * s], [x - nx * top * s, y + whole.height, z - nz * top * s], [x + nx * top, y + whole.height, z + nz * top]);
    }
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
  } else {
    // A wheelie bin.
    out.paint(t.rgb).box(0, h * 0.46, 0, 0.48, h * 0.92, 0.56).box(0, h * 0.96, 0.02, 0.54, 0.07, 0.64);
  }
}
