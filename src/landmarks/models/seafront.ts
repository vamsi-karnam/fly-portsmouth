/** Southsea sea front, from Clarence Pier to Canoe Lake. */
import { BRICK, BULBS, GLASS, Kit, METAL, PANE, PLATES, RIBBON, SASH, STONE, TILES, mix, type Model, type P2, type P3 } from '../kit';
import {
  arch, barrel, battlements, cannon, columns, COOL, COPPER, digits, figure, flagpole, GOLD, jetty, lampPost, lion, NAVY, shift, tent, unionFlag, WARM, WHITE,
} from '../parts';
import { wedge } from '../ships';

const YELLOW = 0xf3c62f, BLUE = 0x2468b8, RED = 0xc8322b;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- Clarence Pier
const CP = { x: 504.5, z: 1173 };
function clarencePier(b: Kit): void {
  const { hi } = b;
  const label = 'Clarence Pier';
  // Local -z points to the street, +x to the hovercraft terminal.
  b.at(0, 0, 0, 49.2, () => {
    const front = (x0: number, x1: number, z: number, upper: number) => {
      const [m, w] = [(x0 + x1) / 2, x1 - x0];
      b.solid(null).light(0xfff0d0, 0.9).paint(0x3b4a52, GLASS, 1.8, 2.8).box(m, 3.5, z - 0.12, w - 1, 2.9, 0.3);
      for (let i = 0, n = Math.round(w / 1.2); i < n; i++) b.paint(i % 2 ? YELLOW : BLUE).box(x0 + ((i + 0.5) * w) / n, 6.2, z - 0.9, w / n, 0.35, 1.6);
      b.light(0xffd25a, 1.6).paint(0x26307c).box(m, 6.6, z - 0.7, w - 0.6, 1.6, 1.2).paint(YELLOW, BULBS, 0.7, 0.35).box(m, 6.55, z - 1.34, w - 0.6, 0.35, 0.1).box(m, 7.95, z - 1.34, w - 0.6, 0.35, 0.1);
      // Raised yellow letters, read as a sign from the air.
      if (hi) for (let i = 0, n = Math.round(w / 1.3) - 3; i < n; i++) b.paint(0xffe45c).box(m - w * 0.36 + ((i + 0.5) * w * 0.72) / n, 7, z - 1.36, 0.62, 0.8, 0.12);
      b.light(WARM, 0.35).paint(upper, SASH, 2.3, 2.2).box(m, 8.3, z - 0.1, w - 0.4, 2.1, 0.3).dark();
    };
    b.solid(label).paint(0xe9e7e0, RIBBON, 3, 3.4);
    b.box(14.2, 3, 12.3, 19.8, 7.9, 31.8, 0x9fa3a3).box(-11.6, 3, 6.6, 32.1, 7.9, 20.2, 0x9fa3a3);
    b.paint(0xe39a78, RIBBON, 2.4, 3.6).box(-31, 3, 11, 6.4, 11, 9, 0x8a8f90);
    front(4.8, 24.1, -3.6, 0x8d9599);
    front(-27.7, -4.8, -3.6, 0xf0d766);
    b.paint(WHITE).box(14.2, 10.7, -3.4, 20.2, 0.5, 1).box(-11.6, 10.7, -3.4, 32.4, 0.5, 1);
    if (hi) for (let i = 0; i < 5; i++) b.paint(0xb9bfc0, METAL).gable(7 + i * 3.8, 10.9, 14, 2.6, 0.7, 26, 0xc4c9c9, 0, METAL);
    // Folded white star roof over the arcade.
    for (let i = 0; i < 6; i++) {
      const [p, q, m] = [i, i + 1, i + 0.5].map((k): P2 => [Math.sin((k / 6) * TAU), Math.cos((k / 6) * TAU)]) as [P2, P2, P2];
      b.paint(i % 2 ? 0xf4f2ea : YELLOW).tri([-19 + p[0] * 3.6, 11, 1 + p[1] * 3.6], [-19 + q[0] * 3.6, 11, 1 + q[1] * 3.6], [-19 - m[0] * 0.2, 14.2, 1 - m[1] * 0.2]);
    }

    // The tower: white grid with yellow and blue panels, glass look-out, flared round roof with red letters.
    b.solid(label).paint(0xf4e08e).box(0, 3, 0.5, 9.2, 12.9, 8.4, 0xb9bdbd).solid(null).light(0xfff0d0, 0.55, 3, 20, 0.35);
    const panels: [number, number, number, number, number][] = [[0, -3.72, 0, 5, 8.6], [-4.62, 0.5, -90, 4, 7.8], [4.62, 0.5, 90, 4, 7.8], [0, 4.72, 180, 5, 8.6]];
    for (const [x, z, yaw, n, w] of panels) b.at(x, 0, z, yaw, () => {
      const cw = w / n;
      for (let r = 0; r < 5; r++) for (let c = 0; c < n; c++) {
        const k = (c * 2 + r) % 3;
        const [x0, y0] = [w / 2 - c * cw, 8.4 + r * 1.46];
        b.paint(k === 0 ? YELLOW : k === 1 ? BLUE : 0x7d9099, k === 2 ? GLASS : 0, cw / 2, 1.2).quad([x0, y0, -0.02], [x0 - cw, y0, -0.02], [x0 - cw, y0 + 1.46, -0.02], [x0, y0 + 1.46, -0.02]);
      }
      if (!hi) return;
      b.paint(WHITE);
      for (let c = 0; c <= n; c++) b.box(w / 2 - c * cw, 6.4, -0.06, 0.24, 9.4, 0.24);
      for (let r = 0; r <= 5; r++) b.box(0, 8.3 + r * 1.46, -0.04, w, 0.16, 0.16);
    });
    b.light(0x7a1f24, 0.8).paint(0x7a2a33).box(0, 5.8, -4, 8.6, 2.2, 0.8).dark();
    b.solid(label).light(0xfff0d0, 0.9).paint(0x6f8794, GLASS, 0.9, 2.4).cyl(0, 15.9, 0.4, 3.1, 2.6, hi ? 20 : 10, 3.3).light(0xffd25a, 0.7);
    if (hi) { b.paint(WHITE).solid(null); columns(b, 0, 15.9, 0.4, 3.5, 12, 2.6, 0.12); }
    b.solid(label).paint(WHITE).cyl(0, 18.4, 0.4, 3.2, 0.7, hi ? 28 : 12, 5.2).paint(YELLOW).cyl(0, 19.1, 0.4, 5.3, 0.55, hi ? 28 : 12, 5.3, 0xd9d6ca).solid(null);
    b.light(0xff3020, 2);
    if (hi) for (let i = 0; i < 16; i++) b.at(0, 19.75, 0.4, i * 22.5, () => b.paint(RED).box(0, 0, -4.9, 0.85, 1.05, 0.16));
    b.dark();
    b.lamp(0, 20.6, 0.4, 7, 0xff4030);
    for (let i = 0; i < 10; i++) b.lamp(-26 + i * 5.4, 7.3, -5.4, 4.5, i % 2 ? 0xffd25a : 0xfff0c8);
  });

  // White building with the arcade next door.
  b.at(492 - CP.x, 0, 1129 - CP.z, 49.1, () => {
    b.solid('Amusements').paint(0xf0ece2, RIBBON, 2.6, 3.4).box(0, 3, 0, 15, 9, 27, null).solid(null).paint(BLUE).box(0, 6.4, 0, 15.4, 0.9, 27.4, null);
    b.solid('Amusements');
    for (const z of [-9, 0, 9]) b.at(0, 0, z, 90, () => b.paint(z ? YELLOW : 0xe39a78).gable(0, 12, 0, 9, 1.7, 15, 0x8a9194, 0.1, METAL));
    b.solid(null);
    b.paint(0xe8e4d8, RIBBON, 2.6, 2.6).solid('Amusements').box(-0.5, 3, -20.5, 14, 3.1, 14, 0x9aa09f).solid(null);
  });

  // ------------------------------------------------ rides on the pier
  // Big wheel: LiDAR shows it edge-on, 27 m high.
  b.at(461 - CP.x, 0, 1140.5 - CP.z, 139.5, () => {
    const [hub, r] = [15.6, 11.4];
    b.solid('Big wheel').paint(0xe8ecee).box(0, 3.2, 0, 9, 0.7, 14, 0xb9bdbd).solid(null);
    for (const x of [-2.1, 2.1]) for (const z of [-5.4, 5.4]) b.bar([x * 1.5, 3.9, z], [x * 0.7, hub, 0], 0.42);
    b.block([[-1.6, 0.8], [1.6, 0.8], [1.6, -0.8], [-1.6, -0.8]], hub - 0.6, hub + 0.7, 'Big wheel');
    b.mover(0, hub, 0, (k) => {
      const n = 18;
      const at = (i: number, q: number, x: number): P3 => [x, Math.cos((i / n) * TAU) * q, -Math.sin((i / n) * TAU) * q];
      k.light(0xffffff, 1.6).paint(0xf2f4f5).at(0, 0, 0, 90, () => k.cyl(0, -1.7, 0, 0.8, 3.4, 10), 0, 90);
      for (let i = 0; i < n; i++) {
        for (const x of [-1.15, 1.15]) {
          k.light([0x3f8cff, 0xff4fa0, 0xffc940][i % 3]!, 2.2);
          k.paint(0xf2f4f5, BULBS, 0.6, 0.3).bar(at(i, r, x), at(i + 1, r, x), 0.22);
          if (k.hi || i % 3 === 0) k.bar([x * 1.3, 0, 0], at(i, r, x), 0.09);
          if (k.hi) k.bar(at(i, r * 0.6, x), at(i + 1, r * 0.6, x), 0.08);
        }
        // Round cabins look the same at every angle, so they need no motor of their own.
        k.light(0xfff0d0, 0.8);
        const c = at(i, r + 0.3, 0);
        k.paint(WHITE).at(c[0], c[1], c[2], 90, () => k.lathe(0, 0, [[0.02, -1], [0.85, -0.8], [1.05, 0], [0.85, 0.8], [0.02, 1]], k.hi ? 9 : 5), 0, 90);
        k.paint(0x33505f).at(c[0], c[1], c[2], 90, () => k.lathe(0, 0, [[1.08, -0.35], [1.08, 0.35]], k.hi ? 9 : 5), 0, 90);
        k.lamp(...at(i, r, 0), 4, [0x3f8cff, 0xff4fa0, 0xffc940][i % 3]!);
      }
    }, (o, t) => { o.rotation.x = t * 0.11; });
  });
  // Carousel with horses.
  b.at(443 - CP.x, 0, 1148.5 - CP.z, 0, () => {
    b.solid('Carousel').paint(0x8c3030).cyl(0, 3.2, 0, 5.6, 0.5, hi ? 20 : 10).solid(null);
    b.block(Kit.ring(0, 0, 5.3, 10), 7.2, 8.3, 'Carousel');
    b.mover(0, 3.7, 0, (k) => {
      k.light(WARM, 1.5);
      tent(k, 0, 4, 0, 5.8, 1.9, 16, [RED, 0xf6efdc], 0.6);
      k.paint(GOLD).cyl(0, 0, 0, 1.3, 4, 10).ball(0, 6.1, 0, 0.4, 8);
      if (k.hi) for (let i = 0; i < 12; i++) k.at(0, 0, 0, i * 30, () => {
        const y = 1 + (i % 3) * 0.3;
        k.paint(GOLD).bar([0, 0, -4], [0, 4, -4], 0.07);
        k.paint([0xf4f0e6, 0x5a3a28, 0xd9b48a][i % 3]!).box(0, y, -4, 1.3, 0.5, 0.4).box(0.65, y + 0.35, -4, 0.35, 0.75, 0.25).box(-0.45, y - 0.6, -4, 0.12, 0.6, 0.3).box(0.45, y - 0.6, -4, 0.12, 0.6, 0.3);
      });
      for (let i = 0; i < 8; i++) k.lamp(Math.sin((i / 8) * TAU) * 5.7, 3.6, Math.cos((i / 8) * TAU) * 5.7, 4, WARM);
    }, (o, t) => { o.rotation.y = -t * 0.5; });
  });
  // Two round rides with bright domes.
  for (const [x, z, r, colours] of [[429.5, 1107, 8.6, [0x7a3fa0, 0xd8408c, 0x2f8fd0]], [442.5, 1126, 7.3, [BLUE, YELLOW]]] as [number, number, number, number[]][]) b.at(x - CP.x, 0, z - CP.z, 0, () => {
    b.solid('Ride').light(0xff60c0, 1.1).paint(0x343a48).cyl(0, 3.1, 0, r, 0.6, hi ? 20 : 10, r, 0x7c4a52).solid(null);
    tent(b, 0, 7, 0, r + 0.3, 1.3, 18, colours, 0.9);
    b.paint(0xd8dce0).cyl(0, 3.7, 0, 1.2, 4, 8);
    if (hi) for (const [px, pz] of Kit.ring(0, 0, r - 0.2, 9)) b.cyl(px, 3.7, pz, 0.12, 2.8, 5);
    if (hi) for (const [px, pz] of Kit.ring(0, 0, r * 0.62, 8)) b.paint(RED).box(px, 3.9, pz, 1.7, 1.1, 1.7);
    b.block(Kit.ring(0, 0, r, 10), 6.2, 7.5, 'Ride');
    for (const [px, pz] of Kit.ring(0, 0, r + 0.3, 8)) b.lamp(px, 6.6, pz, 4.5, colours[0] === BLUE ? 0xffd040 : 0xff50b0);
  });
  // Small roller coaster.
  b.at(441.5 - CP.x, 0, 1175.5 - CP.z, 139, () => {
    const n = 48;
    const track = Array.from({ length: n }, (_, i): P3 => {
      const a = (i / n) * TAU;
      return [Math.cos(a) * 8.6 + Math.sin(2 * a) * 1.2, 5 + 2.1 * (1 + Math.cos(2 * a + 0.5)) + 1.5 * Math.max(0, Math.cos(a - 0.4)), Math.sin(a) * 13];
    });
    const loop = (dx: number) => [...track, track[0]!].map((p, i): P3 => {
      const q = track[(i + 1) % n]!, o = track[(i - 1 + n) % n]!;
      const l = Math.hypot(q[0] - o[0], q[2] - o[2]);
      return [p[0] + ((q[2] - o[2]) / l) * dx, p[1], p[2] - ((q[0] - o[0]) / l) * dx];
    });
    b.light(0xff7040, 0.8).paint(RED);
    for (const dx of hi ? [-0.5, 0.5] : [0]) b.tube(loop(dx), hi ? 0.11 : 0.4, hi ? 5 : 3);
    for (let i = 0; i < n; i += hi ? 3 : 6) {
      const p = track[i]!;
      b.paint(0x3f6fb0).bar([p[0], 3, p[2]], [p[0], p[1] - 0.15, p[2]], 0.26);
      if (hi) b.bar([p[0] - 0.5, p[1] - 0.1, p[2]], [p[0] + 0.5, p[1] - 0.1, p[2]], 0.12);
    }
    b.solid('Coaster station').paint(YELLOW).box(track[36]![0], 3.1, track[36]![2] - 1, 9, 0.9, 3.4, 0x8a8f90).solid(null);
    const path = track.map((p) => b.world(...p));
    const far = path.map((p, i) => { const q = path[(i + 1) % n]!; return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); });
    const total = far.reduce((s, v) => s + v, 0);
    for (let c = 0; c < 3; c++) b.mover(0, 0, 0, (k) => {
      k.paint([YELLOW, BLUE, YELLOW][c]!).box(0, 0.15, 0, 1.2, 0.7, 2.1).paint(0x2a2d33).box(0, 0.6, 0.2, 0.9, 0.55, 0.4).box(0, 0.6, -0.6, 0.9, 0.4, 0.3);
    }, (o, t, env) => {
      // The ride stops when the pier closes.
      let d = env.hours > 10 && env.hours < 22 ? (t * 6.5 - c * 2.4 + total) % total : total * 0.75 - c * 2.4;
      let i = 0;
      while (d > far[i]!) { d -= far[i]!; i = (i + 1) % n; }
      const p = path[i]!, q = path[(i + 1) % n]!, f = d / far[i]!;
      o.position.x = mix(p[0], q[0], f); o.position.y = mix(p[1], q[1], f); o.position.z = mix(p[2], q[2], f);
      o.rotation.y = Math.atan2(p[0] - q[0], p[2] - q[2]);
      o.rotation.x = Math.asin((q[1] - p[1]) / far[i]!);
    });
  });
}

// ---------------------------------------------------------------- Hovercraft terminal
const HOV = { x: 531.3, z: 1210.7 };
/** Sister of the craft that sails: src/life/draw/boat-shapes.ts has the same shapes and colours. */
function hovercraft(b: Kit): void {
  const { hi } = b;
  const label = 'Hovercraft', hull = 0xf1f2ee, blue = 0x23509c, grey = 0xb9bfc0;
  // Bow along -z. The rubber skirt is fat and black, the cabin is white with a blue line.
  const oval = (w: number, l: number, y: number): P3[] => Kit.ring(0, 0, 1, hi ? 24 : 12).map(([x, z]) => {
    const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6;
    return [e(x) * w, y, e(z) * l];
  });
  const deck = oval(5.45, 11.25, 2.7);
  b.paint(0x17191c).loft([oval(5.1, 11, 0), oval(6.1, 11.9, 0.6), oval(6.15, 12, 1.35), oval(5.6, 11.5, 1.9)], { smooth: true });
  b.paint(blue).loft([oval(5.6, 11.5, 1.9), oval(5.8, 11.7, 2.35)]).paint(hull).loft([oval(5.8, 11.7, 2.35), deck]);
  // The deck must have the points of its rim. A plain ellipse leaves holes at the corners.
  b.cap(deck.map(([x, , z]): P2 => [x, z]), 2.7);
  b.block([[-5.4, 11], [5.4, 11], [5.4, -9.6], [-5.4, -9.6]], 0, 2.7, label);

  const cut = (z: number, w: number, top: number): P3[] => [[w, 2.7, z], [w * 0.96, top - 0.4, z], [w * 0.82, top, z], [-w * 0.82, top, z], [-w * 0.96, top - 0.4, z], [-w, 2.7, z]];
  b.light(0xfff0d0, 0.35).loft([cut(-9.4, 3, 2.9), cut(-7.4, 4.1, 4.5), cut(-5.6, 4.4, 5), cut(6.8, 4.4, 5)], { closed: false, caps: true });
  b.block([[-4.2, 6.8], [4.2, 6.8], [4.2, -5.6], [-4.2, -5.6]], 2.7, 5, label).block([[-4, -5.6], [4, -5.6], [4, -7.6], [-4, -7.6]], 2.7, 4.5, label);
  b.solid(label);
  wedge(b, 0, -4.4, 5, 6.8, [1.85, 1.8], [1.55, 1.5]);
  b.solid(null);
  // The same face on the right and on the left.
  const both = (x0: number, y0: number, x1: number, y1: number, aft: number, fore: number, uv?: [number, number, number, number]) => {
    b.quad([x0, y0, aft], [x0, y0, fore], [x1, y1, fore], [x1, y1, aft], uv).quad([-x0, y0, fore], [-x0, y0, aft], [-x1, y1, aft], [-x1, y1, fore], uv);
  };
  b.paint(blue);
  both(4.44, 2.8, 4.44, 3.15, 6.6, -5.5);
  // Each window stays inside one pattern cell, so it has one light.
  const glass = (i: number): [number, number, number, number] => [i + 0.1, 0.1, i + 0.9, 0.9];
  b.dark().paint(0x1b2024, PANE);
  const n = hi ? 8 : 1;
  for (let i = 0; i < n; i++) both(4.43, 3.35, 4.35, 4.3, 6.2 - (i * 11.6) / n - (hi ? 0.12 : 0), 6.2 - ((i + 1) * 11.6) / n + (hi ? 0.12 : 0), glass(i));
  b.quad([3.25, 3.35, -9.02], [-3.25, 3.35, -9.02], [-3.75, 4.32, -7.8], [3.75, 4.32, -7.8], glass(9));
  const m = hi ? 3 : 1;
  for (let i = 0; i < m; i++) {
    const right = 1.55 - (i * 3.1) / m - 0.05, left = 1.55 - ((i + 1) * 3.1) / m + 0.05;
    b.quad([right, 5.85, -6.16], [left, 5.85, -6.16], [left * 0.95, 6.6, -6.03], [right * 0.95, 6.6, -6.03], glass(10 + i));
  }
  for (let i = 0; i < 2; i++) both(1.8, 5.85, 1.68, 6.6, -3.1 - i * 1.4, -4.4 - i * 1.4, glass(14 + i));
  b.paint(grey).cyl(0, 6.8, -4, 0.07, 2.4, 5).box(0, 8.45, -4, 1.7, 0.12, 0.25).paint(0xffa020).ball(0, 9.35, -4, 0.15, 6).lamp(0, 9.4, -4, 5, 0xffa020);

  // Two ducted propellers and rudders at the stern.
  for (const x of [-2.5, 2.5]) {
    b.paint(grey).box(x, 2.7, 7.9, 1.2, 1.1, 2);
    b.paint(hull).at(x, 5.3, 7.9, 0, () => b.lathe(0, 0, [[2, -0.8], [2.12, 0], [1.96, 0.8]], hi ? 18 : 9).lathe(0, 0, [[1.9, 0.8], [1.86, -0.8]], hi ? 18 : 9), 90);
    b.block([[x - 2, 8.7], [x + 2, 8.7], [x + 2, 7.1], [x - 2, 7.1]], 3, 7.4, label);
    b.paint(0x2f3337).ball(x, 5.3, 7.9, 0.35, 6);
    if (hi) for (let i = 0; i < 4; i++) b.at(x, 5.3, 7.9, 0, () => b.box(0, 0.2, 0, 0.26, 1.6, 0.08), 0, 20 + i * 90);
    b.paint(blue).box(x - 0.8, 3.6, 9.2, 0.12, 3.4, 0.9).box(x + 0.8, 3.6, 9.2, 0.12, 3.4, 0.9);
  }
}
function hoverport(b: Kit): void {
  const label = 'Hovercraft terminal';
  // Hall with a big gable to the street, brown brick at the corners.
  b.at(537.4 - HOV.x, 0, 1218.4 - HOV.z, 48.7, () => {
    b.solid(label).paint(0x8d6646, BRICK).box(0, 3, 0, 16.6, 2.9, 16, null).gable(0, 5.9, 0, 16.6, 3.3, 16, 0x6b5a50, 0.9);
    b.solid(null).paint(WHITE);
    for (const s of [-1, 1]) b.bar([s * 9.4, 5.6, -9], [0, 9.35, -9], 0.3, 0.5);
    b.light(0xdfeaff, 0.9).paint(0x3b5f86, GLASS, 1.7, 2.2).quad([7, 3.2, -8.15], [-7, 3.2, -8.15], [-7, 5.5, -8.15], [7, 5.5, -8.15]).tri([6.2, 6.8, -8.15], [-6.2, 6.8, -8.15], [0, 9.1, -8.15]);
    b.paint(WHITE).box(0, 5.5, -8.3, 15, 1.35, 0.4).paint(NAVY).box(-4.4, 5.9, -8.55, 4.4, 0.6, 0.1).box(4.9, 5.9, -8.55, 3, 0.6, 0.1).dark();
    for (const x of [-3.4, 3.4]) b.paint(NAVY).bar([x, 5.6, -8.2], [x * 0.9, 7.6, -8.9], 0.2);
    for (const x of [-5, 0, 5]) b.lamp(x, 5.2, -9, 5, COOL);
  });
  b.solid(label).paint(0xe6e2d6, RIBBON, 2.4, 2.4).at(526 - HOV.x, 0, 1205 - HOV.z, 138.7, () => b.box(0, 3, 0, 13, 2.7, 17, 0xa7abaa)).solid(null);
  b.at(516 - HOV.x, 1.9, 1238 - HOV.z, 222, () => hovercraft(b));
}

// ---------------------------------------------------------------- Portsmouth Naval Memorial
function memorial(b: Kit): void {
  const { hi } = b;
  const label = 'Naval Memorial';
  const stone = 0xdcd6c6, bronze = 0x2c2a27;
  // Local -z points inland.
  b.at(0, 0, 0, 48.9, () => {
    b.light(0xcfe0ff, 0.25).solid(label).paint(stone, STONE, 1.6, 0.6).box(0, 1.5, 0.5, 58, 3.1, 17, 0xc7c0b0).box(-19, 4.6, -1, 18, 0.5, 13, 0xcfc8b8).box(19, 4.6, -1, 18, 0.5, 13, 0xcfc8b8);
    b.light(0xcfe0ff, 1.3, 4, 34, 0.75);
    b.box(0, 4.6, 0, 14.6, 0.35, 14.6).box(0, 4.95, 0, 13, 0.35, 13);
    // Base with bronze name panels, and corner blocks that carry the lions.
    b.box(0, 5.3, 0, 9.4, 4.3, 9.4);
    for (let i = 0; i < 4; i++) {
      b.at(0, 0, 0, i * 90 + 45, () => {
        b.solid(label).paint(stone, STONE, 1.4, 0.6).box(0, 5.3, -5.9, 2.7, 3.4, 3.4).solid(null);
        lion(b, 0, 8.7, -5.7, 0, 1.15, 0xd3ccbb);
        b.block([[-0.7, -4.2], [0.7, -4.2], [0.7, -7.2], [-0.7, -7.2]], 8.7, 9.7, label);
      });
      b.at(0, 0, 0, i * 90, () => {
        b.solid(null).paint(bronze);
        for (const x of [-2.25, -0.75, 0.75, 2.25]) b.box(x, 5.9, -4.72, 1.2, 2.9, 0.1);
        b.solid(label).paint(stone, STONE, 1.4, 0.6).box(0, 9.6, -3.5, 6.2, 1.7, 1.8).solid(null).paint(bronze).box(0, 9.85, -4.44, 4.6, 1.15, 0.1);
        b.paint(0xc4bca9).cyl(0, 16, 0, 0.01, 0.01, 4);
        if (hi) b.paint(0xbfb7a5).at(0, 16.6, -2.28, 0, () => b.lathe(0, 0, [[0.95, 0], [0.7, 0.14], [0.45, 0]], 14).box(0, -0.05, -1.15, 0.9, 0.18, 0.5), -90);
      });
    }
    b.solid(label).paint(stone, STONE, 1.4, 0.7).box(0, 9.6, 0, 7.2, 1.6, 7.2).box(0, 11.2, 0, 6.2, 0.7, 6.2).box(0, 11.9, 0, 5.4, 0.7, 5.4);
    const sq = (h: number, y: number): P3[] => [[-h, y, h], [h, y, h], [h, y, -h], [-h, y, -h]];
    b.loft([sq(2.35, 12.6), sq(1.85, 26.4)]).block([[-2.1, 2.1], [2.1, 2.1], [2.1, -2.1], [-2.1, -2.1]], 12.6, 26.4);
    b.box(0, 26.4, 0, 3.9, 0.5, 3.9).box(0, 26.9, 0, 3.3, 1.1, 3.3).box(0, 28, 0, 2.8, 1.3, 2.8).box(0, 29.3, 0, 2.1, 1.2, 2.1).solid(null);
    // Ship prows and dark bronze figures hold the green globe.
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90 + 45, () => {
      b.paint(stone).loft([[[-0.3, 28.6, -1.2], [0.3, 28.6, -1.2], [0.3, 30, -1.2], [-0.3, 30, -1.2]], [[-0.05, 29.2, -2.5], [0.05, 29.2, -2.5], [0.05, 30.2, -2.7], [-0.05, 30.2, -2.7]]].map((q) => q.reverse()) as P3[][], { caps: true });
      if (hi) figure(b, 0, 30.4, -0.95, 0, 1.9, 0x33352f);
    });
    b.paint(0x3b4a42).cyl(0, 30.5, 0, 0.7, 1.5, 8, 1).solid(label).paint(COPPER).ball(0, 32.9, 0, 1.05, hi ? 14 : 8).block([[-0.8, 0.8], [0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]], 31.5, 33.9);

    // Garden wall with the names of the Second World War, two pavilions with rounded roofs.
    b.light(WARM, 0.6);
    const wall: P2[] = [[-42, -24.5], [-41, -30], [-37, -34], [-31, -35.6], [-11, -35.6]];
    for (const s of [-1, 1]) {
      const pts = wall.map(([x, z]): P2 => [x * s, z]);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [p, q] = [pts[i]!, pts[i + 1]!];
        const [d, yaw] = [Math.hypot(q[0] - p[0], q[1] - p[1]), (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI];
        b.at((p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2, yaw, () => {
          b.solid(label).paint(stone, STONE, 1.4, 0.6).box(0, 1.8, 0, 0.8, 2.3, d + 0.5).solid(null).paint(0xcfc8b8).box(0, 4.1, 0, 1.1, 0.2, d + 0.6);
          if (hi) for (let k = 0; k < Math.floor(d / 2); k++) b.paint(bronze).box(s * 0.43, 2.4, (k + 0.5) * 2 - d / 2, 0.08, 1.4, 1.5);
        });
      }
      b.solid(label).paint(stone, STONE, 1.2, 0.6).box(s * 42, 1.8, -21.6, 5, 3.4, 5.4, null);
      b.at(s * 42, 0, -21.6, 90, () => barrel(b, 0, 5.2, 0, 5.8, 1.9, 5.4, 0xcfc8b8, STONE));
      b.solid(null);
      arch(b, s * 39.45, 2, -21.6, -s * 90, 1.7, 3, 0x3a3f42, { rim: [0.3, 0xc4bca9] });
      arch(b, s * 42, 3, -24.32, 0, 1.2, 1.8, 0x3a3f42, { rim: [0.25, 0xc4bca9] });
      arch(b, s * 42, 3, -18.88, 180, 1.2, 1.8, 0x3a3f42, { rim: [0.25, 0xc4bca9] });
      b.solid(label).paint(stone, STONE, 1.4, 0.6).box(s * 35, 1.8, -8, 0.8, 2.6, 22).solid(null);
    }
    b.dark();
    for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]] as P2[]) b.lamp(x, 5.6, z, 7, 0xdfe9ff);
  });
}

// ---------------------------------------------------------------- Southsea Castle and lighthouse
const CAS = { x: 1341.6, z: 1990.6 };
function castle(b: Kit): void {
  const { hi } = b;
  const label = 'Southsea Castle';
  const stone = 0xaba596, brick = 0x8e4f3c, floor = 0x9a9384;
  const s = (r: P2[]) => shift(r, CAS.x, CAS.z);
  const north: P2[] = [[1317.6, 1983.3], [1307.6, 1979], [1315.5, 1960.7], [1323.8, 1964.2], [1331.6, 1967.6], [1335, 1959.6], [1359, 1950.1], [1368.5, 1974], [1365.1, 1981.9], [1381.7, 1989.1], [1373.8, 2007.4], [1363.5, 2003], [1369, 1990.2], [1363.3, 1987.8], [1358.2, 1981.3], [1356.9, 1980.7], [1359.2, 1975.3], [1354, 1962.2], [1340.6, 1967.5], [1338.3, 1972.7], [1333.1, 1973.2], [1323.1, 1970.5]];
  const south: P2[] = [[1303.9, 1987.5], [1307.6, 1979], [1327.4, 1987.5], [1326.3, 1992], [1328, 1994.6], [1346.5, 2002.7], [1351, 2002.4], [1354, 1998.9], [1373.8, 2007.4], [1370.1, 2015.9], [1353.4, 2008.7], [1341.2, 2014.2], [1334.6, 2015], [1328.5, 2012.4], [1326.2, 2010], [1320.1, 1994.4]];
  b.light(WARM, 0.6, 2, 10, 0.25).solid(label);
  b.paint(stone, STONE, 1.2, 0.5).prism(s(north), 1, 5.6, floor).prism(s(south), 1, 7, floor);
  b.paint(brick, BRICK).prism(s(north), 5.6, 7.3, floor).prism(s(south), 7, 8.3, floor);
  // Brick breastwork along the outer edge, with gaps for the guns.
  b.solid(null).paint(brick, BRICK);
  battlements(b, s([[1307.2, 1979.4], [1315.7, 1961.2], [1331.8, 1968], [1335.4, 1960], [1358.8, 1950.8]]), 7.3, 1, 6.2, 0.9);
  battlements(b, s([[1358.8, 1950.8], [1368, 1974], [1364.7, 1982.2], [1381.2, 1989.4], [1373.6, 2007]]), 7.3, 1.2, 6.2, 0.9);
  battlements(b, s([[1369.9, 2015.4], [1353.4, 2008.2], [1341.2, 2013.7], [1334.7, 2014.5], [1328.8, 2012], [1326.6, 2009.8], [1320.6, 1994.2], [1304.4, 1987.3]]), 8.3, 1.6, 6.2, 0.9);
  for (const [x, z, yaw, y] of [[1322, 1992, 235, 8.3], [1331, 2009.5, 215, 8.3], [1346, 2009, 170, 8.3], [1363, 2009.5, 150, 8.3], [1362, 1960, 60, 7.3], [1313, 1972, 295, 7.3], [1374, 1995, 65, 7.3]] as const) cannon(b, x - CAS.x, y, z - CAS.z, yaw, 0x8fa1b0, 1.25);
  // Keep of 1544.
  b.at(0, 0, 0, 113.3, () => {
    b.solid(label).paint(stone, STONE, 1.2, 0.5).box(0, 1, 0, 18.4, 11.5, 18.6, floor);
    for (const [x, z, w, d] of [[8.7, 0, 1, 18.6], [-8.7, 0, 1, 18.6], [0, 8.8, 18.4, 1], [0, -8.8, 18.4, 1]] as const) b.box(x, 12.5, z, w, 1.3, d);
    b.box(5, 12.5, 5, 5, 2.4, 5, floor).solid(null);
    if (hi) for (let i = 0; i < 4; i++) for (const x of [-5.5, 0, 5.5]) b.at(0, 0, 0, i * 90, () => arch(b, x, i % 2 ? 8.4 : 5, -9.3 - (i % 2 ? -0.1 : 0), 0, 1, 1.6, 0x25282a, { rim: [0.3, 0xc0b9a8] }));
    flagpole(b, -4, 12.5, -3, 9, 60, unionFlag, 3.4);
  });
  // Gate on the land side, with a small bridge over the moat.
  b.at(1326.2 - CAS.x, 0, 1965.4 - CAS.z, 336.8, () => {
    arch(b, 3.4, 2.6, -0.4, 0, 2.6, 3.3, 0x1e2022, { rim: [0.4, 0xc0b9a8] });
    b.solid('Bridge').paint(0x7d6d58).box(3.4, 2.4, -8, 3, 0.35, 15).solid(null).paint(0x3c4246).rail([[2, 2.75, -0.6], [2, 2.75, -15]], 1, 2.4).rail([[4.8, 2.75, -0.6], [4.8, 2.75, -15]], 1, 2.4);
  });

  // The black and white lighthouse on the rampart.
  b.at(1325.3 - CAS.x, 0, 1965.6 - CAS.z, 0, () => {
    const light = 'Southsea lighthouse';
    const n = hi ? 20 : 10;
    const [black, white] = [0x202326, 0xf1f0ea];
    b.light(0xfff3da, 0.7).solid(null).paint(stone, STONE).cyl(0, 1, 0, 2.6, 6.4, n);
    for (const [y0, y1, hex] of [[7.3, 9.3, black], [9.3, 11.4, white], [11.4, 13.2, black], [13.2, 15, white]] as const) b.paint(hex).lathe(0, 0, [[mix(2, 1.7, (y0 - 7.3) / 7.7), y0], [mix(2, 1.7, (y1 - 7.3) / 7.7), y1]], n);
    b.block(Kit.ring(0, 0, 1.8, 8), 7, 15, light);
    b.solid(light).paint(black).cyl(0, 14.7, 0, 1.8, 0.4, n, 2.6).solid(null);
    if (hi) for (let i = 0; i < 12; i++) b.at(0, 0, 0, i * 30, () => b.bar([0, 15.1, -2.5], [0, 16.2, -2.5], 0.06).bar([-0.66, 16.2, -2.5], [0.66, 16.2, -2.5], 0.06).bar([-0.66, 15.65, -2.5], [0.66, 15.65, -2.5], 0.05));
    b.solid(light).paint(white).cyl(0, 15.1, 0, 1.6, 1.9, n).solid(null).paint(0x8fb0b8, GLASS, 0.6, 1).light(0xfff0b0, 1.6).lathe(0, 0, [[1.64, 15.6], [1.64, 16.6]], n, { from: 100, to: 290 });
    b.light(0xfff3da, 0.5).paint(0xd9d0bd).lathe(0, 0, [[1.95, 17], [1.1, 17.6], [0.6, 18.3], [0.35, 18.7]], n).block(Kit.ring(0, 0, 0.8, 6), 17, 18.6, light);
    b.paint(COPPER).ball(0, 18.95, 0, 0.38, 8).cyl(0, 19.2, 0, 0.05, 1.1, 4).box(0, 19.9, 0, 0.9, 0.25, 0.05);
    b.lamp(0, 16.2, 0, 16, 0xfff0c0);
  });
  b.dark();
  // Bandstand on the west lawn.
  b.at(1226.5 - CAS.x, 0, 1908 - CAS.z, 0, () => {
    b.solid('Bandstand').paint(0xd8d3c6).cyl(0, 2.6, 0, 4.6, 0.9, 8).solid(null).paint(WHITE);
    columns(b, 0, 3.5, 0, 4, 8, 2.6, 0.09);
    b.solid('Bandstand').paint(0x5f7f86, METAL).cyl(0, 6.1, 0, 4.7, 1.7, 8, 0.4).solid(null).paint(WHITE).ball(0, 8, 0, 0.25, 6);
    b.lamp(0, 5.9, 0, 6, WARM);
  });
}

// ---------------------------------------------------------------- The D-Day Story and LCT 7074
const DDAY = { x: 1240, z: 1795 };
function dday(b: Kit): void {
  const { hi } = b;
  const label = 'The D-Day Story';
  const wall = 0xd8d2c3, roof = 0x5b6468;
  const at = (x: number, z: number): P2 => [x - DDAY.x, z - DDAY.z];
  const n = hi ? 32 : 16;
  // Two round halls, a long bar and a low middle part with small pyramid roofs.
  for (const [x, z, r, h, top] of [[1313.5, 1824.5, 11.4, 8.4, 11.6], [1296, 1844.5, 6.8, 7, 7.9]] as const) {
    const [cx, cz] = at(x, z);
    b.solid(label).light(COOL, 0.35).paint(wall, STONE, 1.2, 0.5).cyl(cx, 2.6, cz, r, h - 2.6, n, r, roof).solid(null).paint(0x3f6e96).lathe(cx, cz, [[r + 0.05, h - 1.4], [r + 0.05, h - 0.7]], n);
    b.paint(roof, METAL, 1.2).lathe(cx, cz, [[r * 0.96, h], [r * 0.35, mix(h, top, 0.8)], [0.01, top]], n);
    b.block(Kit.ring(cx, cz, r * 0.42, 8), h, top, label);
  }
  b.solid(label).paint(wall, STONE, 1.2, 0.5);
  b.at(...([at(1278, 1804)[0], 0, at(1278, 1804)[1]] as P3), 104.9, () => b.box(0, 2.6, 0, 12.5, 5.2, 32, null).hip(0, 7.8, 0, 12.5, 1.9, 32, roof, 0.5, METAL));
  b.at(...([at(1294, 1821)[0], 0, at(1294, 1821)[1]] as P3), 14.9, () => {
    b.box(0, 2.6, 0, 24, 3.6, 26, 0x8f9596);
    for (const [x, z] of [[-10, 0], [-10, 7.5], [-2.5, 7.5], [-2.5, 0]] as P2[]) b.hip(x, 6.2, z + 1, 7, 2, 7, roof, 0, METAL);
    b.solid(null).paint(0x36505c, GLASS, 1.8, 3.2).light(WARM, 0.5).box(-12.2, 2.8, -6, 0.3, 3.2, 8).dark();
  });
  b.solid(null);
  // Two tanks in front of the museum.
  for (const [x, z, yaw] of [[1295, 1786.5, 20], [1277.7, 1781.3, 15]] as const) b.at(x - DDAY.x, 2.9, z - DDAY.z, yaw, () => {
    const olive = 0x5a5c3c;
    b.solid('Tank').paint(0x2e2f2a);
    for (const s of [-1, 1]) b.box(s * 1.2, 0, 0, 0.55, 0.95, 5.6);
    b.paint(olive);
    wedge(b, 0, 0, 0.5, 1.6, [1.25, 2.9], [1.1, 2.3]);
    b.cyl(0, 1.6, 0.1, 1.05, 0.8, 8, 0.85).solid(null).bar([0, 2, -0.8], [0, 2.1, -4], 0.16);
  });

  // LCT 7074: landing craft in pale camouflage, bow doors to the west, under a waving dark roof.
  b.at(1196 - DDAY.x, 0, 1765.6 - DDAY.z, 284.9, () => {
    // Local -z points west, along the bow. +x is the north side with the columns.
    const ship = 'LCT 7074';
    const L = 27.6;
    const [pale, blue] = [0xdfe4e2, 0x7f9fae];
    b.solid(null);
    const side = (z0: number, z1: number, y0: number, hex: number, slant = 0) => {
      for (const s of [-1, 1]) {
        const [p, q] = s < 0 ? [z0, z1] : [z1, z0];
        const d = (y: number, z: number): P3 => [s * 4.7, y, z + (y > 5 ? slant : 0)];
        b.paint(hex, PLATES, 3, 1.4).quad(d(y0, p), d(y0, q), d(7.1, q), d(7.1, p));
      }
    };
    b.light(COOL, 0.5);
    for (const [z0, z1, hex] of [[-L + 3, -L + 13, pale], [-L + 13, -L + 20, blue], [-L + 20, -L + 31, pale], [-L + 31, -L + 40, blue], [-L + 40, -L + 48, pale], [-L + 48, L, blue]] as const) side(z0, z1, 4, hex, z0 > -L + 4 && z1 < L ? 1.6 : 0);
    b.paint(0x1d2023).box(0, 3, 2, 9.3, 1.05, L * 2 - 4).paint(0x9fb0b4).box(0, 4, 2, 9.2, 0.5, L * 2 - 3, 0x6d7a7e).block([[-4.7, L], [4.7, L], [4.7, -L + 3], [-4.7, -L + 3]], 3, 4.5, ship);
    for (const s of [-1, 1]) {
      // Side decks, raised bow cheeks, ramp doors.
      b.solid(ship).paint(blue).box(s * 4, 6.9, 1, 1.5, 0.25, L * 2 - 4).solid(null);
      b.paint(pale, PLATES, 3, 1.4);
      const cheek: P3[] = [[s * 4.7, 4, -L + 3], [s * 4.7, 7.1, -L + 3], [s * 4.4, 8.3, -L - 1.6], [s * 4.4, 5.8, -L - 2.4]];
      b.quad(cheek[0]!, cheek[1]!, cheek[2]!, cheek[3]!).quad(cheek[3]!, cheek[2]!, cheek[1]!, cheek[0]!);
    }
    b.paint(0x6f8e9c).loft([[[-3.6, 4.6, -L + 2.6], [3.6, 4.6, -L + 2.6], [3.6, 4.9, -L + 2.6], [-3.6, 4.9, -L + 2.6]], [[-3.4, 7.6, -L - 2.6], [3.4, 7.6, -L - 2.6], [3.4, 7.9, -L - 2.5], [-3.4, 7.9, -L - 2.5]]].map((q) => q.reverse()) as P3[][], { caps: true });
    b.paint(blue).quad([4.7, 4, L], [-4.7, 4, L], [-4.7, 7.1, L], [4.7, 7.1, L]).quad([-4.7, 4, L], [4.7, 4, L], [4.7, 7.1, L], [-4.7, 7.1, L]);
    digits(b, -4.74, 5.1, -L + 6.4, -90, '7074', 0.26, 0x7c2430);
    digits(b, 4.74, 5.1, -L + 10.4, 90, '7074', 0.26, 0x7c2430);
    // Bridge and gun tubs at the stern.
    b.solid(ship).paint(pale, PLATES, 2, 1.4).box(0, 6.9, L - 5.5, 7.4, 1.6, 7).paint(pale, RIBBON, 1.2, 1.2).box(0, 8.5, L - 6, 4.2, 1.3, 3.4).paint(0xd98a2e).box(0, 8.8, L - 7.8, 3.4, 0.5, 0.2).solid(null);
    for (const s of [-1, 1]) b.paint(blue).cyl(s * 2.8, 8.5, L - 3, 1.1, 1, hi ? 12 : 6, 1.1, 0x55666c).paint(0x23272a).bar([s * 2.8, 9.7, L - 3], [s * 2.8, 10.4, L - 5.2], 0.12);
    // Canopy: the height along the ship comes from the laser survey.
    const line: P2[] = [[-31.2, 12.6], [-24, 14], [-16, 15.3], [-10, 14.4], [-4, 12.6], [3, 11], [11, 10], [18, 10], [24, 10.9], [28, 11.1], [31.2, 9.8]];
    b.light(0xe8f0ff, 0.45).paint(0x6d7377, METAL, 2).loft(line.map(([z, y]): P3[] => [[-8.2, y - 0.4, z], [8.2, y - 0.75, z], [8.2, y - 0.3, z], [-8.2, y, z]]), { caps: true, smooth: false });
    for (let i = 0; i + 1 < line.length; i++) {
      const [p, q] = [line[i]!, line[i + 1]!];
      b.block([[-8.2, q[0]], [8.2, q[0]], [8.2, p[0]], [-8.2, p[0]]], Math.min(p[1], q[1]) - 0.8, (p[1] + q[1]) / 2, 'LCT canopy');
    }
    b.paint(0x565d61);
    for (let i = 0; i < 9; i++) {
      const z = -20 + i * 5.6;
      const k = line.findIndex(([v]) => v > z);
      const [p, q] = [line[k - 1]!, line[k]!];
      b.bar([7.4, 2.6, z], [6.6, mix(p[1], q[1], (z - p[0]) / (q[0] - p[0])) - 0.6, z], 0.5, 0.9);
    }
    // Two tall fins stand up through the high end.
    for (const z of [-27.5, -21]) b.solid('LCT canopy').box(6.6, 2.6, z, 1, 14.6, 1.4).solid(null);
    b.dark();
    for (let i = 0; i < 6; i++) b.lamp(0, 9.4, -22 + i * 9, 6, COOL);
  });
}

// ---------------------------------------------------------------- Blue Reef Aquarium
const REEF = { x: 1055.5, z: 1767.4 };
function blueReef(b: Kit): void {
  const { hi } = b;
  const label = 'Blue Reef Aquarium';
  const [white, shingle, blue] = [0xf1efe8, 0x5d4f45, 0x24427e];
  b.at(0, 0, 0, 13.4, () => {
    b.light(COOL, 0.4).solid(label).paint(white).box(5, 2.6, 0, 21, 3.6, 46, 0x9a9a92).box(-3, 2.6, 1, 11, 4.3, 47, null).gable(-3, 6.9, 1, 11, 3, 47, shingle, 0.5);
    b.box(8.6, 2.6, -16, 11, 3.4, 11, null).hip(8.6, 6, -16, 11, 2.6, 11, shingle);
    // Entrance: navy gable with glass doors, facing the road.
    b.at(15.4, 0, 6, 90, () => {
      b.paint(blue).box(0, 2.6, 0, 9, 3.4, 4, null).gable(0, 6, 0, 9, 2.6, 4, 0x8b8f92, 0.5, METAL).solid(null);
      b.light(COOL, 1.2).paint(0x3f6076, GLASS, 1.4, 2.6).quad([3.4, 2.8, -2.05], [-3.4, 2.8, -2.05], [-3.4, 5.2, -2.05], [3.4, 5.2, -2.05]);
      b.paint(0xe9f3fa).box(0, 6.1, -2.1, 4.6, 0.8, 0.1).light(COOL, 0.4);
    });
    b.solid(null).paint(blue).light(0x3fa0ff, 1.2);
    for (const z of [-10, -4, 16, 21]) b.at(15.56, 4.4, z, 90, () => b.lathe(0, 0, [[0.75, 0], [0.01, 0.06]], hi ? 14 : 8), -90);
    b.dark();
  });
  // Row of round halls with shingled pyramid roofs. The cafe at the north end has blue glass and a glass top.
  ([[1038.5, 1735.5, 6.6], [1033.5, 1744.5, 5.4], [1036.5, 1753.5, 5.4], [1037.5, 1762, 5.2], [1041.5, 1770.5, 5.2], [1046, 1778.5, 4.8]] as const).forEach(([x, z, r], i) => {
    const [cx, cz] = [x - REEF.x, z - REEF.z];
    b.solid(label).light(COOL, i ? 0.4 : 1);
    if (i) b.paint(white);
    else b.paint(blue, GLASS, 1.6, 3.2);
    b.cyl(cx, 2.6, cz, r, 3.4, 8, r, null).paint(shingle, TILES).cyl(cx, 6, cz, r + 0.5, 2.6, 8, i ? 0.4 : 2);
    if (!i) b.paint(0xe5dcc0, METAL).cyl(cx, 8.6, cz, 2.1, 1.1, 8, 0.1);
    b.solid(null).paint(0x2b2623).lathe(cx, cz, [[r + 0.52, 5.7], [r + 0.52, 6]], 8);
  });
  b.dark();
  for (const [x, z] of [[1030, 1730], [1072, 1755], [1074, 1772]] as P2[]) b.lamp(x - REEF.x, 5.2, z - REEF.z, 6, 0x9cc8ff);
}

// ---------------------------------------------------------------- Pyramids Centre
const PYR = { x: 1603, z: 1899 };
function pyramids(b: Kit): void {
  const { hi } = b;
  const label = 'Pyramids Centre';
  const [glass, block, cream] = [0x4d93a6, 0x8f8f88, 0xe4e0d2];
  b.at(0, 0, 0, 16.8, () => {
    // Local -z points north-north-east. Everything stands on terraces of grey stone.
    const [e0, e1]: P2[] = [[Math.sin(0.2932), -Math.cos(0.2932)], [Math.cos(0.2932), Math.sin(0.2932)]];
    const local = (x: number, z: number): P2 => [(x - PYR.x) * e1![0] + (z - PYR.z) * e1![1], -((x - PYR.x) * e0![0] + (z - PYR.z) * e0![1])];
    const part = (x: number, z: number, w: number, d: number, fn: (cx: number, cz: number) => void) => { const [cx, cz] = local(x, z); b.solid(label).paint(block, STONE, 1.2, 0.5).box(cx, 2.8, cz, w, 4.6, d, null).paint(cream).box(cx, 7.4, cz, w + 0.8, 3.4, d + 0.8, 0xc9c6ba); fn(cx, cz); };
    const pyramid = (cx: number, cz: number, r: number, y: number, h: number) => {
      b.light(0x7fd0e8, 0.9).paint(glass, GLASS, 1.7, 1.5).hip(cx, y, cz, r * 2, h, r * 2, glass, 0, GLASS).dark().solid(null).paint(0x2f5f70);
      for (const [x, z] of [[r, r], [r, -r], [-r, r], [-r, -r]] as P2[]) b.bar([cx + x, y, cz + z], [cx, y + h, cz], 0.3);
      b.lamp(cx, y + h * 0.4, cz, 14, 0x6fd0f0);
    };
    part(1573, 1884, 36, 39, (cx, cz) => pyramid(cx + 1.6, cz + 1, 12.2, 10.8, 7.2));
    part(1637, 1928, 26, 28, (cx, cz) => pyramid(cx + 1, cz - 1, 8.2, 10.8, 7));
    // Long glass hall between them: a wide low roof with a steep ridge, glass walls at both ends.
    const [hx, hz] = local(1610.5, 1899.5);
    b.solid(label).paint(block, STONE, 1.2, 0.5).box(hx, 2.8, hz, 40, 5, 67, null).light(0x7fd0e8, 0.7).paint(glass, GLASS, 1.7, 2.4).box(hx, 7.8, hz, 39, 3.4, 66, null);
    const hall: P2[] = [[-19.8, 11.2], [-6, 14], [0, 17.4], [6, 14], [19.8, 11.2]];
    for (const s of [1, -1]) for (let i = 0; i + 1 < hall.length; i++) {
      const [p, q] = [hall[i]!, hall[i + 1]!];
      const z = hz + s * 33;
      if (s > 0) b.quad([hx + p[0], 11.2, z], [hx + q[0], 11.2, z], [hx + q[0], q[1], z], [hx + p[0], p[1], z]);
      else b.quad([hx + q[0], 11.2, z], [hx + p[0], 11.2, z], [hx + p[0], p[1], z], [hx + q[0], q[1], z]);
    }
    b.keep(() => {
      for (let i = 0; i + 1 < hall.length; i++) {
        const [p, q] = [hall[i]!, hall[i + 1]!];
        b.paint(i === 1 || i === 2 ? glass : 0x9fc7c8, i === 1 || i === 2 ? GLASS : METAL, 1.8, 1.6);
        b.quad([hx + p[0], p[1], hz + 33.4], [hx + q[0], q[1], hz + 33.4], [hx + q[0], q[1], hz - 33.4], [hx + p[0], p[1], hz - 33.4]);
        b.block([[hx + Math.min(p[0], q[0]), hz + 33], [hx + Math.max(p[0], q[0]), hz + 33], [hx + Math.max(p[0], q[0]), hz - 33], [hx + Math.min(p[0], q[0]), hz - 33]], 11, (p[1] + q[1]) / 2, label);
      }
    });
    b.solid(null).paint(0x2f5f70).bar([hx, 17.5, hz + 33.4], [hx, 17.5, hz - 33.4], 0.35);
    // Terraces and stairs on the sea side.
    b.dark().solid('Terrace').paint(block, STONE, 1.2, 0.5).box(hx - 2, 2, hz + 38, 46, 3.6, 10, 0xb4b1a6).box(hx - 14, 2, hz + 46, 26, 2, 7, 0xb4b1a6).solid(null);
    b.paint(0xe8e8e2).rail([[hx - 25, 5.6, hz + 43], [hx + 21, 5.6, hz + 43]], 1.1, 2.4);
    if (hi) for (let i = 0; i < 9; i++) b.paint(0xa19e93).box(hx + 14, 2.4 + i * 0.36, hz + 47.5 - i * 0.5, 6, 0.36, 0.5);
    for (let i = 0; i < 6; i++) b.lamp(hx - 16 + i * 6.4, 9.4, hz + 33.6, 5, 0x9fe0f4);
  });
}

// ---------------------------------------------------------------- South Parade Pier
const SPP = { x: 2240, z: 1925 };
function southParade(b: Kit): void {
  const { hi } = b;
  const label = 'South Parade Pier';
  const [white, grey] = [0xf4f3ee, 0xaab3b6];
  const s = (r: P2[]) => shift(r, SPP.x, SPP.z);
  const deck: P2[] = [[2270.1, 1939.8], [2255.6, 1888.7], [2248.4, 1884.5], [2240.3, 1854], [2207.7, 1862.7], [2217.4, 1894], [2213.5, 1900.5], [2228, 1951.9], [2235.4, 1955.5], [2240.1, 1954], [2248.4, 1987.1], [2240.9, 1999.6], [2246.2, 2016.9], [2261.6, 2025.6], [2274.8, 2022.4], [2288.8, 2004.3], [2284.4, 1987.3], [2270.2, 1980.4], [2260.8, 1949.1], [2265.2, 1947.9]];
  b.solid(label);
  jetty(b, s(deck), 5.8, 0x9b9384);
  b.paint(0xe9ebe8, PLATES, 1.6, 1.2).prism(s(deck).map(([x, z]) => [x * 1.004, z * 1.004] as P2), 4.7, 5.6, null);
  // Handrails in white iron, open at the entrance.
  b.paint(0xf0f1ee).rail(s([[2240.3, 1884], [2248.4, 1884.9], [2255.2, 1889.2], [2269.6, 1939.6], [2264.8, 1947.4], [2260.4, 1949.3], [2269.9, 1980.8], [2284, 1987.7], [2288.3, 2004.2], [2274.5, 2021.9], [2261.7, 2025.1], [2246.6, 2016.6], [2241.4, 1999.7], [2248.9, 1987.2], [2240.5, 1953.5], [2235.4, 1955], [2228.4, 1951.6], [2214, 1900.6], [2217.8, 1894.2], [2214, 1882]]).map(([x, z]): P3 => [x, 5.8, z]), 1.15, 2.6, 0.045);
  b.at(0, 0, 0, 164.2, () => {
    // Local -z points out to sea, +x to the west. Iron columns with crossed braces.
    b.solid(null).paint(0x4c4540);
    for (let d = -34; d < 100; d += hi ? 6.5 : 13) {
      const w = d < 27 ? 18 : d < 58 ? 9 : 19;
      const mid = d < 27 ? -3 : -4;
      const xs = [-1, -0.5, 0, 0.5, 1].map((k) => mid + k * w);
      for (const x of xs) b.cyl(x, -5, -d, 0.32, 10, hi ? 6 : 3, 0.32, null);
      if (hi) for (let i = 0; i < 4; i++) b.bar([xs[i]!, 0.2, -d], [xs[i + 1]!, 4.4, -d], 0.14).bar([xs[i]!, 4.4, -d], [xs[i + 1]!, 0.2, -d], 0.14);
      if (hi) b.bar([xs[0]!, 4.7, -d], [xs[4]!, 4.7, -d], 0.4, 0.5);
    }
    b.light(0xfff0d8, 0.55).solid(label);
    // Entrance building on the beach, with a curved white gable.
    b.paint(white, SASH, 2.6, 3.4).box(-3.4, 3.4, 67, 22.6, 7, 27, null).hip(-3.4, 10.4, 67, 22.6, 1.4, 27, grey, 0.2, METAL).box(10, 3.4, 65, 6, 5.8, 10, grey);
    b.at(-3.4, 0, 80.6, 180, () => {
      b.paint(white).box(0, 3.4, 0, 15, 7.6, 0.8);
      b.at(0, 0, 0, 0, () => barrel(b, 0, 11, 0, 9, 2.4, 0.8, white, 0));
      b.solid(null).paint(0x2e4d74).box(0, 7.4, -0.5, 12.4, 1.3, 0.2).light(0xffd890, 1.6).paint(0xf6efda, BULBS, 0.6, 0.3).box(0, 8.8, -0.5, 12.4, 0.25, 0.25).box(0, 7.1, -0.5, 12.4, 0.25, 0.25).light(0xfff0d8, 0.8);
      b.paint(0x2c3a44, GLASS, 1.6, 3).box(0, 3.5, -0.45, 9, 3.2, 0.2);
      arch(b, 0, 9.2, -0.42, 0, 4.4, 3.2, 0x5b7f96, { rim: [0.3, 0xe2ded2] });
      b.light(0xfff0d8, 0.55).solid(label);
    });
    // Hall with the round roof, then the big flat hall with four small towers.
    b.paint(white, SASH, 2.4, 3.6).box(-3, 5.8, 43.6, 19, 4.8, 21, null);
    barrel(b, -3, 10.6, 43.6, 19, 3.6, 21, 0xdfe4e5);
    b.paint(white, SASH, 2.6, 3.4).box(-3.1, 5.8, 5, 29, 5.8, 55, 0xb9bfc0);
    b.solid(null).paint(white).box(-3.1, 11.5, 5, 29.6, 0.45, 55.6, null);
    b.solid(label).paint(white, SASH, 2.4, 3.4).prism([[-10, -22.4], [3.6, -22.4], [1.4, -25.8], [-3.2, -27.4], [-7.8, -25.8]], 5.8, 11.4, 0xb9bfc0);
    for (const [d, y] of [[-24.5, 15.4], [6.5, 17]] as P2[]) for (const x of [8.8, -15]) {
      b.solid(label).paint(white, SASH, 1.5, 2.5).box(x, 5.8, -d, 5, y - 5.8, 5.4).paint(0xe6e4dc).box(x, y, -d, 5.8, 0.4, 6.2).solid(null);
      b.solid(label).paint(0x9fb2b8, METAL).cyl(x, y + 0.4, -d, 2.3, 1.5, hi ? 10 : 6, 0.15).solid(null).paint(GOLD).ball(x, y + 2.1, -d, 0.22, 6);
      b.lamp(x, y + 0.2, -d - 3, 5, WARM);
    }
    if (hi) flagpole(b, -3.4, 13.4, 80.4, 5, 60, unionFlag);
    // Rides, stalls and lamps on the round pier head.
    b.solid('Ride').light(0xffd25a, 0.8).paint(BLUE).cyl(-9, 5.8, -72, 4, 0.5, 14).solid(null);
    tent(b, -9, 9, -72, 4.4, 1.7, 12, [RED, 0xf6efdc]);
    b.paint(GOLD).cyl(-9, 6.3, -72, 0.5, 2.8, 6);
    for (const [x, d, c] of [[2, 66, YELLOW], [4, 78, RED], [-16, 84, 0x3aa58c]] as const) b.solid('Stall').paint(0xf0ece0).box(x, 5.8, -d, 3.4, 2.4, 3.4, null).paint(c).hip(x, 8.2, -d, 3.4, 1.3, 3.4, c, 0.4, 0).solid(null);
    b.dark();
    for (let d = 30; d < 98; d += 11) for (const x of d < 58 ? [-11, 5] : [-19, 11]) lampPost(b, x, 5.8, -d, 4.4, WARM, 0xe9ebe8);
    for (let i = 0; i < 12; i++) b.lamp(-3, 5, -26 + i * 9, 5, 0xffd890);
  });
  // The old lower landing stage: only beams are left.
  b.paint(0x5b5248);
  const arc: P2[] = s([[2238, 2019], [2248, 2029], [2261, 2034], [2275, 2032], [2288, 2024], [2298, 2010]]);
  for (let i = 0; i + 1 < arc.length; i++) for (const k of hi ? [0, 3.5, 7] : [3]) {
    const [p, q] = [arc[i]!, arc[i + 1]!];
    const out = (v: P2): P3 => { const [dx, dz] = [v[0] - 26, v[1] - 80]; const l = Math.hypot(dx, dz); return [v[0] + (dx / l) * k, 2.9, v[1] + (dz / l) * k]; };
    b.bar(out(p), out(q), 0.4);
    b.bar(out(p), [out(p)[0], -5, out(p)[2]], 0.45);
    if (hi && !k) b.bar(out(p), [out(p)[0] + (p[0] - 26) * 0.28, 2.9, out(p)[2] + (p[1] - 80) * 0.28], 0.3);
  }
}

// ---------------------------------------------------------------- Canoe Lake: swan pedalos
function swan(b: Kit, tint = WHITE): void {
  const w = [0.35, 0.95, 1, 0.8, 0.3];
  b.paint(tint).loft([1.5, 0.9, 0, -0.9, -1.5].map((z, i): P3[] => [1, 0.7, -0.7, -1].map((k, j) => [k * w[i]! * 0.85, j % 3 ? -0.1 : i ? 0.75 : 1.1, z])), { closed: false, caps: true });
  b.paint(0x5a6a74).box(0, 0.35, 0.1, 1.2, 0.2, 1.5).paint(0xe8e6de).box(0, 0.5, 0.75, 1.3, 0.75, 0.2);
  const neck: P3[] = [[0, 0.4, -1.1], [0, 1, -1.55], [0, 1.6, -1.45], [0, 2.1, -1.1], [0, 2.5, -1.15], [0, 2.62, -1.45]];
  b.paint(tint).tube(neck, (t) => mix(0.24, 0.15, t), b.hi ? 8 : 4, { closed: true }).ball(0, 2.58, -1.5, 0.23, b.hi ? 8 : 5);
  b.paint(0xe88a1e).bar([0, 2.52, -1.62], [0, 2.4, -2.05], 0.14).paint(0x15171a).box(0, 2.55, -1.72, 0.2, 0.12, 0.1);
}
function canoeLake(b: Kit): void {
  // A row at the moorings, two boats out on the water.
  const [mx, mz] = [2574 - 2492, 1634 - 1662];
  b.solid('Swan pedalo');
  for (let i = 0; i < 9; i++) b.at(mx - 2 - (i % 3) * 2.8 - i * 0.3, 0, mz + 3 + i * 1.5, 250 + ((i * 37) % 30), () => {
    swan(b, i % 4 === 3 ? 0xd8efe0 : WHITE);
    b.block([[-0.9, 1.4], [0.9, 1.4], [0.9, -1.4], [-0.9, -1.4]], -0.2, 0.9);
  });
  b.solid(null);
  for (const [r, v, p] of [[17, 0.035, 0], [26, -0.022, 2]] as const) b.mover(0, 0, 0, (k) => {
    swan(k);
    k.paint(0x35507a).cyl(0.3, 0.55, 0.2, 0.2, 0.6, 6, 0.15).paint(0xb5423a).cyl(-0.3, 0.55, 0.2, 0.2, 0.6, 6, 0.15).paint(0xd9a988).ball(0.3, 1.3, 0.2, 0.14, 6).ball(-0.3, 1.3, 0.2, 0.14, 6);
  }, (o, t) => {
    const a = p + t * v;
    o.position.x = Math.sin(a) * r * 1.5;
    o.position.z = Math.cos(a) * r - 4;
    o.rotation.y = Math.atan2(-Math.cos(a) * 1.5 * v, Math.sin(a) * v);
  });
}

export const models: Model[] = [
  { id: 'clarence-pier', ...CP, size: 75, build: clarencePier },
  { id: 'hoverport', ...HOV, size: 35, build: hoverport },
  { id: 'naval-memorial', x: 840.5, z: 1515.5, size: 50, build: memorial },
  { id: 'southsea-castle', ...CAS, size: 75, build: castle },
  { id: 'd-day-story', ...DDAY, size: 85, build: dday },
  { id: 'blue-reef', ...REEF, size: 35, build: blueReef },
  { id: 'pyramids', ...PYR, size: 60, build: pyramids },
  { id: 'south-parade-pier', ...SPP, size: 110, build: southParade },
  { id: 'canoe-lake', x: 2492, z: 1662, size: 60, floats: 'lake', build: canoeLake },
];
