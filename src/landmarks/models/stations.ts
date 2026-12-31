/**
 * The railway stations of Fratton, Hilsea, Cosham and Portchester, and the platforms of Portsmouth & Southsea.
 *
 * Place and length of the platforms: (c) OpenStreetMap contributors, ODbL. They follow the running lines of src/rail, so
 * the edge is always 1.5 m from the middle of the track and 0.915 m above the rail, as in the British standard.
 */
import { lines, type Spot } from '../../rail/line';
import { BOARDS, BRICK, GLASS, Kit, METAL, type Model, type P2, type P3 } from '../kit';
import { COOL, WARM, WHITE } from '../parts';

const EDGE = 1.5, TOP = 0.915;
const BLUE = 0x23395d, POST = 0x3b4a55;

interface Platform {
  /** Running line beside the platform, and the way along it: +1 = the platform is on the right. */
  route: string; side: 1 | -1;
  /** Place of both ends. */
  from: P2; to: P2;
  /** Depth in metres, or the running line on the other face of an island. */
  depth: number | string;
  /** Roof over a part of the length, 0 to 1. */
  roof?: [number, number];
  /** Glass shelters at these places, 0 to 1. */
  shelters?: readonly number[];
  fence?: boolean;
  /** A model stands here already: only the surface and the edge are drawn. */
  bare?: boolean;
}

/** Letters as lines on a grid of 4 by 6. */
const LETTERS: Record<string, string> = {
  A: '00 26 40|12 32', C: '41 30 10 01 05 16 36 45', E: '40 00 06 46|03 33', F: '00 06 46|03 33', H: '00 06|40 46|03 43', I: '20 26', L: '06 00 40',
  M: '00 06 23 46 40', N: '00 06 40 46', O: '10 01 05 16 36 45 41 30 10', P: '00 06 36 45 44 33 03', R: '00 06 36 45 44 33 03|23 40',
  S: '01 10 30 41 42 33 13 04 05 16 36 45', T: '20 26|06 46', U: '06 01 10 30 41 46',
};

/** The name in plain letters on the -z side of a board. h = height of the letters. */
function letters(b: Kit, text: string, x: number, y: number, z: number, h: number): void {
  const u = h / 6, step = u * 5.7, t = u * 0.42;
  let left = x + (text.length * step - (step - 4 * u)) / 2;
  for (const ch of text) {
    for (const stroke of LETTERS[ch]!.split('|')) {
      const p = stroke.split(' ').map((q): P2 => [left - Number(q[0]) * u, y + Number(q[1]) * u]);
      for (let i = 0; i + 1 < p.length; i++) {
        const [a, c] = [p[i]!, p[i + 1]!], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        const [dx, dy] = [((c[0] - a[0]) / l) * t, ((c[1] - a[1]) / l) * t];
        const q: P3[] = [[a[0] - dx - dy, a[1] - dy + dx, z], [a[0] - dx + dy, a[1] - dy - dx, z], [c[0] + dx + dy, c[1] + dy - dx, z], [c[0] + dx - dy, c[1] + dy + dx, z]];
        b.quad(q[3]!, q[2]!, q[1]!, q[0]!);
      }
    }
    left -= step;
  }
}

/** Board on two posts. */
function sign(b: Kit, name: string, x: number, y: number, z: number, yaw: number, both: boolean): void {
  const w = name.length * 0.29 + 0.5;
  b.at(x, y, z, yaw, () => {
    b.paint(POST);
    for (const e of [-1, 1]) b.box(e * (w / 2 - 0.15), 0, 0, 0.07, 2.5, 0.07);
    b.light(0xffffff, 0.35).paint(WHITE).box(0, 1.85, 0, w, 0.62, 0.09).paint(BLUE).box(0, 1.79, 0, w, 0.07, 0.1);
    letters(b, name, 0, 2.02, -0.055, 0.29);
    if (both) b.at(0, 0, 0, 180, () => letters(b, name, 0, 2.02, -0.055, 0.29));
    b.dark();
  });
}

function bench(b: Kit): void {
  b.paint(0x6b7479).box(0, 0.42, 0, 1.8, 0.06, 0.45).box(0, 0.6, 0.24, 1.8, 0.4, 0.05);
  for (const e of [-0.7, 0.7]) b.box(e, 0, 0.05, 0.06, 0.44, 0.4);
}

/** One platform with everything on it. Anchor of the model = x0, z0. */
function platform(b: Kit, name: string, label: string, x0: number, z0: number, q: Platform): void {
  const { hi } = b, { routes } = lines(), route = routes.get(q.route)!, other = typeof q.depth === 'string' ? routes.get(q.depth)! : null;
  const s0 = route.nearest(...q.from), s1 = route.nearest(...q.to), long = s1 - s0;
  const a: Spot = { x: 0, y: 0, z: 0 }, c: Spot = { x: 0, y: 0, z: 0 };
  /** Cross section: point of the edge, height of the top, and unit vector from the edge to the back. */
  const cut = (s: number) => {
    route.at(s - 2, a);
    route.at(s + 2, c);
    const l = Math.hypot(c.x - a.x, c.z - a.z), nx = (-(c.z - a.z) / l) * q.side, nz = ((c.x - a.x) / l) * q.side;
    route.at(s, a);
    let deep = typeof q.depth === 'number' ? q.depth : 6;
    if (other) {
      other.at(other.nearest(a.x + nx * 8, a.z + nz * 8), c);
      // The nearest point is only known to 5 m, so take the distance across.
      const o = other.nearest(a.x + nx * 8, a.z + nz * 8), p = { x: 0, y: 0, z: 0 };
      other.at(o + 3, p);
      const ex = p.x - c.x, ez = p.z - c.z, d = nx * ez - nz * ex;
      deep = Math.max(2, ((c.x - a.x) * ez - (c.z - a.z) * ex) / (d || 1) - 2 * EDGE);
    }
    return { x: a.x - x0 + nx * EDGE, z: a.z - z0 + nz * EDGE, y: a.y + TOP, nx, nz, deep, yaw: (Math.atan2(nx, -nz) * 180) / Math.PI };
  };
  type Cut = ReturnType<typeof cut>;
  const at = (k: Cut, d: number): P2 => [k.x + k.nx * d, k.z + k.nz * d];
  const n = Math.max(2, Math.round(long / 9));
  const cuts = Array.from({ length: n + 1 }, (_, i) => cut(s0 + (long * i) / n));
  /** Flat band along the platform. Distances from the edge; "back" measures from the other edge. */
  const strip = (d0: number, d1: number, up: number, back = false) => {
    for (let i = 0; i < n; i++) {
      const [k, m] = [cuts[i]!, cuts[i + 1]!], f = (o: Cut, d: number): P3 => {
        const p = at(o, back ? o.deep - d : d);
        return [p[0], o.y + up, p[1]];
      };
      const four: [P3, P3, P3, P3] = [f(k, d0), f(m, d0), f(m, d1), f(k, d1)];
      if (q.side > 0 !== back) b.quad(four[3], four[2], four[1], four[0]);
      else b.quad(...four);
    }
  };
  for (let i = 0; i < n; i++) {
    const [k, m] = [cuts[i]!, cuts[i + 1]!];
    b.solid(label).light(0xfff0d8, 0.16).paint(0x8a7a6c, BRICK).prism([at(k, 0), at(m, 0), at(m, m.deep), at(k, k.deep)], Math.min(k.y, m.y) - (q.bare ? 1.15 : 1.9), (k.y + m.y) / 2, null).solid(null);
  }
  b.paint(0x7f7c77);
  for (let i = 0; i < n; i++) {
    const [k, m] = [cuts[i]!, cuts[i + 1]!], f = (o: P2, y: number): P3 => [o[0], y, o[1]];
    const four: [P3, P3, P3, P3] = [f(at(k, 0), k.y), f(at(m, 0), m.y), f(at(m, m.deep), m.y), f(at(k, k.deep), k.y)];
    if (q.side > 0) b.quad(four[3], four[2], four[1], four[0]);
    else b.quad(...four);
  }
  for (const back of other ? [false, true] : [false]) {
    b.paint(0xb9b5ab);
    strip(-0.06, 0.5, 0.012, back);
    if (!hi) continue;
    b.paint(WHITE);
    strip(0, 0.1, 0.02, back);
    b.paint(0xd8b23a);
    strip(0.85, 1.15, 0.014, back);
  }
  // A ramp down at each end.
  for (const [k, e] of [[cuts[0]!, -1], [cuts[n]!, 1]] as const) {
    const [tx, tz] = [k.nz * q.side * e, -k.nx * q.side * e], end = (o: P2): P3 => [o[0] + tx * 6, k.y - 0.9, o[1] + tz * 6], p = at(k, 0), r = at(k, k.deep);
    const up = (o: P2): P3 => [o[0], k.y, o[1]], foot = (o: P2): P3 => [o[0], k.y - 0.95, o[1]];
    b.paint(0x7f7c77);
    const four: [P3, P3, P3, P3] = [up(p), end(p), end(r), up(r)];
    if (q.side * e > 0) b.quad(four[3], four[2], four[1], four[0]);
    else b.quad(...four);
    b.paint(0x8a7a6c, BRICK).tri(foot(p), end(p), up(p)).tri(end(p), foot(p), up(p)).tri(foot(r), end(r), up(r)).tri(end(r), foot(r), up(r));
  }
  b.dark();
  if (q.bare) return;

  const spot = (t: number) => cut(s0 + long * t);
  /** Runs fn in a frame with x along the platform, z = 0 at the edge, and the track at -z. */
  const place = (k: Cut, d: number, fn: () => void) => b.at(k.x + k.nx * d, k.y, k.z + k.nz * d, k.yaw + 180, fn);
  const under = (t: number) => q.roof && t > q.roof[0] - 0.02 && t < q.roof[1] + 0.02;

  if (q.roof) {
    const [r0, r1] = q.roof, m = Math.max(2, Math.round((long * (r1 - r0)) / 8));
    for (let i = 0; i < m; i++) {
      const t = r0 + ((r1 - r0) * (i + 0.5)) / m, k = spot(t), w = (long * (r1 - r0)) / m, d = k.deep;
      const wide = other ? d - 0.9 : Math.min(d - 0.3, 5.2), mid = other ? d / 2 : 0.45 + wide / 2;
      place(k, mid, () => {
        b.solid(label).paint(WHITE, BOARDS, 0.3, 1).light(WARM, 0.35);
        b.box(0, 3.35, wide / 2, w + 0.1, 0.55, 0.08, WHITE).box(0, 3.35, -wide / 2, w + 0.1, 0.55, 0.08, WHITE);
        b.solid(null).dark().at(0, 0, 0, 90, () => b.solid(label).paint(WHITE).gable(0, 3.9, 0, wide, 0.75, w + 0.1, 0x68747b, 0, METAL).solid(null));
        b.light(WARM, 0.5).paint(0xe8e6dd).quad([-w / 2, 3.89, -wide / 2], [w / 2, 3.89, -wide / 2], [w / 2, 3.89, wide / 2], [-w / 2, 3.89, wide / 2]).dark();
        for (const e of [i === 0 ? -1 : 0, i === m - 1 ? 1 : 0]) if (e) b.paint(WHITE).box((e * w) / 2, 3.35, 0, 0.08, 0.6, wide);
        b.paint(0x2f5140);
        for (const z of other && wide > 5 ? [-wide * 0.22, wide * 0.22] : [other ? 0 : wide * 0.3]) {
          b.cyl(0, 0, z, 0.1, 3.85, hi ? 8 : 4);
          if (hi) b.bar([0, 3.1, z], [0, 3.8, z - 0.8], 0.07).bar([0, 3.1, z], [0, 3.8, z + 0.8], 0.07);
        }
        if (i % 2 === 0) b.lamp(0, 3.65, 0, 4.5, WARM);
      });
    }
  }
  // Lamps on posts, in the open part.
  const posts = Math.max(2, Math.round(long / 24));
  for (let i = 0; i < posts; i++) {
    const t = (i + 0.5) / posts, k = spot(t);
    if (under(t)) continue;
    place(k, other ? k.deep / 2 : Math.min(k.deep - 0.5, 3.4), () => {
      if (hi) b.paint(POST).cyl(0, 0, 0, 0.07, 5, 6).box(0, 4.95, other ? 0 : -0.45, 0.24, 0.1, other ? 2.2 : 1.2);
      for (const z of other ? [-0.9, 0.9] : [-0.9]) b.lamp(0, 4.85, z, 5, COOL);
    });
  }
  for (const t of q.shelters ?? []) {
    const k = spot(t);
    place(k, k.deep - 1.2, () => {
      b.solid(label).paint(0x55646d).box(0, 2.35, 0, 5.4, 0.12, 1.9).solid(null);
      b.light(COOL, 0.5).paint(0x9db4bc, GLASS, 1.3, 2.2).box(0, 0.1, 0.75, 5, 2.2, 0.06).box(-2.5, 0.1, 0.1, 0.06, 2.2, 1.3).box(2.5, 0.1, 0.1, 0.06, 2.2, 1.3).dark();
      if (hi) b.at(0, 0, 0.35, 0, () => bench(b));
    });
  }
  if (!hi) return;
  const signs = Math.max(2, Math.round(long / 45));
  for (let i = 0; i < signs; i++) {
    const k = spot((i + 0.5) / signs + 0.02);
    const d = other ? k.deep / 2 : k.deep - 0.35;
    sign(b, name, k.x + k.nx * d, k.y, k.z + k.nz * d, k.yaw + 180, !!other);
    const m = spot((i + 0.5) / signs - 0.05);
    place(m, other ? m.deep / 2 : m.deep - 0.6, () => bench(b));
  }
  if (q.fence) {
    const path = Array.from({ length: n + 1 }, (_, i): P3 => {
      const k = cuts[i]!, p = at(k, k.deep - 0.08);
      return [p[0], k.y, p[1]];
    });
    b.paint(0x54636b).rail(path, 1.35, 2.4);
  }
}

/** Steps from the deck of a footbridge down to a platform: flat stone steps between two handrails. */
export function steps(b: Kit, label: string, x: number, z: number, yaw: number, y0: number, y1: number, w = 2): void {
  const run = (y1 - y0) * 1.75, n = b.hi ? Math.round((y1 - y0) / 0.17) : 6;
  b.at(x, 0, z, yaw, () => {
    b.solid(label).paint(0x9c978d);
    for (let i = 0; i < n; i++) b.box(0, y0 + ((y1 - y0) * i) / n - 0.25, run - (run * (i + 0.5)) / n, w, (y1 - y0) / n + 0.25, run / n + 0.02);
    b.solid(null).paint(0x4c5f6b);
    for (const e of [-w / 2, w / 2]) {
      b.bar([e, y0 + 1, run], [e, y1 + 1, 0], 0.07);
      if (b.hi) for (let i = 0; i <= 6; i++) b.bar([e, y0 + ((y1 - y0) * i) / 6 - 0.2, run - (run * i) / 6], [e, y0 + ((y1 - y0) * i) / 6 + 1, run - (run * i) / 6], 0.05);
    }
  });
}

const FTN = { x: 2412, z: -72 }, HLS = { x: 3368, z: -3560 }, CSA = { x: 2822, z: -5107 }, PTC = { x: -1307, z: -5847 }, PMS = { x: 1290, z: -245 }, PMH = { x: 20, z: -85 };

function fratton(b: Kit): void {
  const name = 'FRATTON', label = 'Fratton station';
  platform(b, name, label, FTN.x, FTN.z, { route: 'H1E', side: -1, from: [2324, -48], to: [2503, -124], depth: 5, roof: [0.18, 0.55], fence: true });
  platform(b, name, label, FTN.x, FTN.z, { route: 'EH1', side: -1, from: [2503, -113], to: [2334, -42], depth: 'EL3', roof: [0.38, 0.8] });
}

function hilsea(b: Kit): void {
  const name = 'HILSEA', label = 'Hilsea station';
  platform(b, name, label, HLS.x, HLS.z, { route: 'H1E', side: -1, from: [3345, -3482], to: [3385, -3635], depth: 3.4, shelters: [0.42], fence: true });
  platform(b, name, label, HLS.x, HLS.z, { route: 'EH1', side: -1, from: [3395, -3632], to: [3351, -3480], depth: 3.4, shelters: [0.5], fence: true });
}

function cosham(b: Kit): void {
  const name = 'COSHAM', label = 'Cosham station';
  platform(b, name, label, CSA.x, CSA.z, { route: 'EW', side: -1, from: [2910, -5088], to: [2742, -5117], depth: 3.6, shelters: [0.35], fence: true });
  platform(b, name, label, CSA.x, CSA.z, { route: 'WE', side: -1, from: [2742, -5130], to: [2906, -5098], depth: 4, roof: [0.1, 0.3], shelters: [0.6], fence: true });
}

function portchester(b: Kit): void {
  const name = 'PORTCHESTER', label = 'Portchester station', { routes } = lines(), a: Spot = { x: 0, y: 0, z: 0 };
  for (const r of ['EW', 'WE']) {
    const route = routes.get(r)!, s = route.nearest(PTC.x, PTC.z), end = (d: number): P2 => (route.at(s + d, a), [a.x, a.z]);
    platform(b, name, label, PTC.x, PTC.z, { route: r, side: -1, from: end(-80), to: end(80), depth: 3.6, shelters: [0.5], fence: true });
  }
}

/** Only the platforms: the building and the roof over the high level are in city.ts. */
function southsea(b: Kit): void {
  const label = 'Portsmouth & Southsea station', name = 'PORTSMOUTH';
  platform(b, name, label, PMS.x, PMS.z, { route: 'H1E', side: 1, from: [1016, -248], to: [1262, -245], depth: 'EH1', bare: true });
  platform(b, name, label, PMS.x, PMS.z, { route: 'L3E', side: 1, from: [1212, -263], to: [1402, -228], depth: 5.2 });
  platform(b, name, label, PMS.x, PMS.z, { route: 'L4E', side: -1, from: [1214, -271], to: [1440, -226], depth: 5 });
}

/** The surfaces of the harbour platforms. The pier, the roofs and the hall are in dockyard.ts. */
function harbour(b: Kit): void {
  const label = 'Portsmouth Harbour station', name = '';
  platform(b, name, label, PMH.x, PMH.z, { route: 'H1E', side: -1, from: [-103, -76], to: [66, -124], depth: 6, bare: true });
  platform(b, name, label, PMH.x, PMH.z, { route: 'H3E', side: -1, from: [-104, -68], to: [146, -96], depth: 4.6, bare: true });
  platform(b, name, label, PMH.x, PMH.z, { route: 'H4E', side: 1, from: [-101, -56], to: [147, -84], depth: 'H5E', bare: true });
}

export const models: Model[] = [
  { id: 'harbour-platforms', ...PMH, size: 125, build: harbour },
  { id: 'fratton-station', ...FTN, size: 100, build: fratton },
  { id: 'southsea-platforms', ...PMS, size: 120, build: southsea },
  { id: 'hilsea-station', ...HLS, size: 80, build: hilsea },
  { id: 'cosham-station', ...CSA, size: 90, build: cosham },
  { id: 'portchester-station', ...PTC, size: 80, build: portchester },
];
