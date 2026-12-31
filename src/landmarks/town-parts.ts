/** Small things that the landmarks of Fratton and the north of the city share: windows, church parts, walls, shop yards. */
import { GLASS, Kit, METAL, PLAIN, STONE, type P2, type P3, mix } from './kit';
import { arch, battlements } from './parts';

export const FLINT = 0x8b877e, BATH = 0xcbbd9e, PANE_DARK = 0x222a31, FRAME = 0xe6e3da, LEAD = 0x8e9598;

/** Flat window on a wall that faces yaw, with a frame, bars and a soft light at night. x is its middle, y its sill. */
export function pane(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, bars: readonly [number, number] = [2, 2], frame = FRAME, lit = 0.35): void {
  b.at(x, y, z, yaw, () => {
    const face = (r: number, t: number, bottom: number, out: number): void => void b.quad([r, bottom, -out], [-r, bottom, -out], [-r, t, -out], [r, t, -out]);
    b.paint(frame);
    face(w / 2 + 0.12, h + 0.12, -0.14, 0.03);
    b.paint(PANE_DARK).light(0xffc27a, lit);
    face(w / 2, h, 0, 0.07);
    b.dark();
    if (!b.hi) return;
    b.paint(frame);
    for (let i = 1; i < bars[0]; i++) b.box(-w / 2 + (i * w) / bars[0], 0, -0.09, 0.08, h, 0.04);
    for (let i = 1; i < bars[1]; i++) b.box(0, (i * h) / bars[1] - 0.04, -0.09, w, 0.08, 0.04);
  });
}

/** Pointed church window with stone rim and mullions. lights = number of tall panes. */
export function gothic(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, lights = 3, rim = BATH, glass = PANE_DARK, lit = 0.5): void {
  b.light(0xffb865, lit);
  arch(b, x, y, z, yaw, w, h, glass, { pointed: true });
  b.dark();
  b.at(x, y, z, yaw, () => {
    b.paint(rim);
    // Rim as a real stone band, so that it catches the light.
    const r = w / 2 + 0.14, spring = h - (w / 2) * 1.73, n = b.hi ? 7 : 3;
    for (const s of [-1, 1]) {
      const path: P3[] = [[s * r, -0.1, -0.14], [s * r, spring, -0.14]];
      for (let i = 1; i <= n; i++) path.push([s * (Math.cos((i / n) * (Math.PI / 3)) * 2 - 1) * r, spring + Math.sin((i / n) * (Math.PI / 3)) * 2 * r, -0.14]);
      for (let i = 0; i + 1 < path.length; i++) b.bar(path[i]!, path[i + 1]!, 0.3, 0.3);
    }
    b.box(0, -0.35, -0.14, w + 0.7, 0.3, 0.4);
    if (!b.hi) return;
    const gap = w / lights;
    for (let i = 1; i < lights; i++) b.box(-w / 2 + i * gap, 0, -0.12, 0.13, spring + 0.1, 0.1);
    // Tracery: a small pointed head over each pane and one ring in the top.
    for (let i = 0; i < lights; i++) {
      const c = -w / 2 + (i + 0.5) * gap;
      for (const s of [-1, 1]) b.bar([c + (s * gap) / 2, spring, -0.12], [c, spring + gap * 0.85, -0.12], 0.11);
    }
    const c = spring + gap * 0.85 + (h - spring - gap * 0.85) * 0.36, q = w * 0.13;
    for (let i = 0; i < 6; i++) b.bar([Math.cos(i * 1.047) * q, c + Math.sin(i * 1.047) * q, -0.12], [Math.cos((i + 1) * 1.047) * q, c + Math.sin((i + 1) * 1.047) * q, -0.12], 0.1);
  });
}

/** Buttress in steps against a wall that faces yaw. */
export function buttress(b: Kit, x: number, y: number, z: number, yaw: number, w: number, d: number, h: number): void {
  b.at(x, y, z, yaw, () => {
    b.box(0, 0, -d / 2, w, h * 0.55, d);
    b.box(0, h * 0.55, -d * 0.32, w, h * 0.45, d * 0.64);
  });
}

/** Tall pointed stone top of a tower corner. */
export function pinnacle(b: Kit, x: number, y: number, z: number, r: number, h: number, hex = BATH): void {
  const n = b.hi ? 8 : 4;
  b.paint(hex).cyl(x, y, z, r, h * 0.4, n).cyl(x, y + h * 0.4, z, r * 1.25, h * 0.05, n).cyl(x, y + h * 0.45, z, r * 0.95, h * 0.55, n, 0.05, null);
  if (b.hi) b.ball(x, y + h, z, r * 0.3, 6);
}

/** Tower wall top: string course and battlements round a rectangle. */
export function crown(b: Kit, x: number, y: number, z: number, w: number, d: number, h: number, stone: number, gap = 1.5): void {
  b.paint(stone).box(x, y - 0.45, z, w + 0.5, 0.4, d + 0.5);
  const ring: P2[] = [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
  const t = 0.35;
  for (let i = 0; i < 4; i++) {
    const [p, q] = [ring[i]!, ring[(i + 1) % 4]!];
    b.at((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2, i % 2 ? 0 : 90, () => b.box(0, 0, 0, t, h * 0.5, Math.hypot(q[0] - p[0], q[1] - p[1]) + t));
  }
  battlements(b, [...ring, ring[0]!], y + h * 0.5, h * 0.5, gap, t);
}

/** Brick or stone chimney with pots. */
export function stack(b: Kit, x: number, y: number, z: number, w: number, d: number, h: number, pots = 2, pot = 0xb0613f): void {
  b.box(x, y, z, w, h, d);
  b.box(x, y + h - 0.35, z, w + 0.24, 0.22, d + 0.24);
  if (b.hi) b.keep(() => { b.paint(pot); for (let i = 0; i < pots; i++) b.cyl(x + (w > d ? (i + 0.5) / pots - 0.5 : 0) * w * 0.8, y + h, z + (w > d ? 0 : (i + 0.5) / pots - 0.5) * d * 0.8, 0.16, 0.6, 6, 0.13); });
}

/** Wall along a path. Seen from above it is a band with the given thickness. */
export function wallLine(b: Kit, path: readonly P2[], y0: number, y1: number, thick: number, label = b.hard): void {
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i]!, path[i + 1]!];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    b.at((p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2, (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI, () => {
      const old = b.hard;
      b.solid(label).box(0, y0, 0, thick, y1 - y0, l + thick * 0.9).solid(old);
    });
  }
}

/** Flat roof with a raised edge. */
export function parapet(b: Kit, ring: readonly P2[], y: number, h: number, hex: number, thick = 0.3): void {
  b.paint(hex);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    b.bar([p[0], y + h / 2, p[1]], [q[0], y + h / 2, q[1]], thick, h);
  });
}

/** Open shelter for shopping trolleys: curved clear roof on hoops, with rows of trolleys below. */
export function trolleys(b: Kit, x: number, y: number, z: number, yaw: number, length = 7, rail = 0x7d858a): void {
  b.at(x, y, z, yaw, () => {
    const w = 2.6, h = 2.35;
    const curve = (t: number): P2 => [mix(-w / 2, w / 2, t), h + Math.sin(t * Math.PI) * 0.45];
    b.paint(0xb9ccd2, METAL, 1.2);
    const n = b.hi ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const [p, q] = [curve(i / n), curve((i + 1) / n)];
      b.quad([p[0], p[1], -length / 2], [p[0], p[1], length / 2], [q[0], q[1], length / 2], [q[0], q[1], -length / 2]);
      b.quad([q[0], q[1] - 0.03, -length / 2], [q[0], q[1] - 0.03, length / 2], [p[0], p[1] - 0.03, length / 2], [p[0], p[1] - 0.03, -length / 2]);
    }
    b.block([[-w / 2, length / 2], [w / 2, length / 2], [w / 2, -length / 2], [-w / 2, -length / 2]], h, h + 0.4, 'Trolley shelter');
    if (!b.hi) return;
    b.paint(rail);
    for (const s of [-1, 1]) {
      for (const d of [-1, 0, 1]) b.box((s * w) / 2, 0, (d * length) / 2.05, 0.09, h, 0.09);
      b.bar([(s * w) / 2, 0.7, -length / 2], [(s * w) / 2, 0.7, length / 2], 0.07);
    }
    for (const s of [-0.62, 0.62]) {
      const m = Math.floor(length / 0.75);
      for (let i = 0; i < m; i++) {
        const c = length / 2 - 0.6 - i * 0.62;
        b.paint(0xaab1b5).loft([[[s + 0.27, 0.95, c + 0.4], [s + 0.2, 0.45, c + 0.36], [s - 0.2, 0.45, c + 0.36], [s - 0.27, 0.95, c + 0.4]], [[s + 0.24, 0.85, c - 0.4], [s + 0.18, 0.5, c - 0.36], [s - 0.18, 0.5, c - 0.36], [s - 0.24, 0.85, c - 0.4]]], { closed: false, caps: true });
        if (i % 3 === 0) b.paint(0x5b6468).box(s, 0.95, c + 0.42, 0.52, 0.06, 0.06).box(s, 0, c, 0.4, 0.1, 0.6);
      }
    }
  });
}

/** Shop front of glass panels with a band of light inside. Faces yaw, x is its middle. */
export function shopfront(b: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, cell = 1.8, tint = 0x5f7680): void {
  b.at(x, y, z, yaw, () => {
    b.paint(tint, GLASS, cell, h / 2).light(0xffe2b0, 0.9);
    b.quad([w / 2, 0, -0.1], [-w / 2, 0, -0.1], [-w / 2, h, -0.1], [w / 2, h, -0.1]);
    b.dark().paint(0xe8eaea, PLAIN).box(0, h, -0.12, w + 0.3, 0.25, 0.3);
    for (const s of [-1, 1]) b.box((s * w) / 2, 0, -0.12, 0.2, h, 0.3);
  });
}

/** Curved band over a door or a gable: half an ellipse across x, w wide and h high, d deep along z. */
export function hoop(b: Kit, x: number, y: number, z: number, w: number, h: number, d: number, thick: number): void {
  const n = b.hi ? 10 : 4;
  b.loft(Array.from({ length: n + 1 }, (_, i): P3[] => {
    const a = (i / n) * Math.PI, at = (k: number, e: number): P3 => [x - Math.cos(a) * (w / 2 + k), y + Math.sin(a) * (h + k), z + e * d];
    return [at(0, -0.5), at(thick, -0.5), at(thick, 0.5), at(0, 0.5)];
  }), { caps: true });
}

/** Low roof boxes for fans and cooling. */
export function plant(b: Kit, x: number, y: number, z: number, w: number, h: number, d: number, hex = 0xb4b9ba): void {
  b.paint(hex, METAL, 0.5).box(x, y, z, w, h, d, 0x9aa0a2);
  if (b.hi) b.paint(0x5a6166).cyl(x, y + h, z, Math.min(w, d) * 0.3, 0.18, 10);
}

/** Rough stone for old walls. */
export const ROUGH = [STONE, 1.3, 1.1] as const;
